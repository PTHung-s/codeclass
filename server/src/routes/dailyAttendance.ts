import { Router, Request, Response } from "express";
import { rateLimit } from "express-rate-limit";
import { Prisma } from "@prisma/client";
import { authenticate } from "../middleware/auth";
import { requireRole } from "../middleware/rbac";
import prisma from "../utils/prisma";
import { countDbError } from "../utils/metrics";
import { vnDayKey as vnDateKey, vnStartOfDay } from "../utils/vnTime";
import { awardAttendanceTokens } from "../utils/tokens";
import { query } from "../utils/routeHelpers";
import {
  FINALIZED_ATTENDANCE_STATUSES,
  isAttendanceWeekday,
  mergeGroupWeekdays,
  parseRosterIds,
  parseWeekdays,
  sortAttendanceStats,
  summarizeAttendance,
} from "../utils/attendanceSummary";
import {
  broadcastToStaff,
  onlineStudentIds,
  sendToUser,
  sendToUsers,
} from "../services/gameWebSocket";

const router = Router();

const eligibleStudent = { role: "student", status: "active", studentRosterExclusions: { none: {} } } as const;
const DAY_MS = 86_400_000;
const MAX_ADVANCE_LEAVE_DAYS = 14;
const AUTO_SESSION_CACHE_TTL_MS = 15_000;
const ONLINE_PRESENCE_FRESH_MS = 35_000;
const automaticDurations = [15, 30, 60, 120];
const staffOnly = requireRole("admin", "teacher", "teaching_assistant");

const publicSheetLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Quá nhiều lượt truy cập. Vui lòng thử lại sau 1 phút." },
});

const sessionSelect = {
  id: true,
  sessionDate: true,
  startedAt: true,
  endsAt: true,
  status: true,
  dailyRoster: true,
  automatic: true,
} as const;
type Session = Prisma.AttendanceSessionGetPayload<{ select: typeof sessionSelect }>;

interface CachedAutoSession {
  id: string;
  sessionDate: Date;
  startedAt: Date;
  endsAt: Date;
  roster: Set<string>;
  /** Students already checked in (or with an explicit record) during this session; avoids repeated DB hits on heartbeats. */
  marked: Set<string>;
}

let activeAutoCache: { checkedAt: number; session: CachedAutoSession | null } | null = null;
const autoRecordedInFlight = new Set<string>();

function invalidateAutoCache() {
  activeAutoCache = null;
}

function setAutoCacheFromSession(session: Session | null, initialMarked: Iterable<string> = []) {
  if (!session || !session.automatic || session.status !== "active" || !session.endsAt) {
    activeAutoCache = { checkedAt: Date.now(), session: null };
    return;
  }
  activeAutoCache = {
    checkedAt: Date.now(),
    session: {
      id: session.id,
      sessionDate: session.sessionDate,
      startedAt: session.startedAt,
      endsAt: session.endsAt,
      roster: new Set(parseRosterIds(session.dailyRoster)),
      marked: new Set(initialMarked),
    },
  };
}

function markAutoCacheStudent(date: Date, studentId: string) {
  const cached = activeAutoCache?.session;
  if (!cached) return;
  if (vnDateKey(cached.sessionDate) === vnDateKey(date)) {
    cached.marked.add(studentId);
  }
}

async function getCachedAutoSession(now: Date): Promise<CachedAutoSession | null> {
  const nowMs = now.getTime();
  if (activeAutoCache && nowMs - activeAutoCache.checkedAt < AUTO_SESSION_CACHE_TTL_MS) {
    const cached = activeAutoCache.session;
    if (!cached) return null;
    if (cached.endsAt.getTime() > nowMs) return cached;
    activeAutoCache = null;
  }
  const session = await prisma.attendanceSession.findFirst({
    where: { automatic: true, status: "active", startedAt: { lte: now }, endsAt: { gt: now } },
    select: sessionSelect,
    orderBy: { startedAt: "desc" },
  });
  setAutoCacheFromSession(session);
  return activeAutoCache?.session ?? null;
}

function notifyStaff(event: string, payload: Record<string, unknown> = {}) {
  broadcastToStaff({ type: `attendance.${event}`, payload });
}

function notifyStaffAndUsers(event: string, payload: Record<string, unknown>, userIds: Iterable<string>) {
  notifyStaff(event, payload);
  sendToUsers(userIds, { type: `attendance.${event}`, payload });
}

function notifyStaffAndUser(event: string, payload: Record<string, unknown>, userId: string) {
  notifyStaff(event, payload);
  sendToUser(userId, { type: `attendance.${event}`, payload });
}

function startOfVnDay(value: Date | string): Date {
  return typeof value === "string" ? new Date(`${value}T00:00:00+07:00`) : vnStartOfDay(value);
}

function isValidDateKey(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = startOfVnDay(value);
  return Number.isFinite(parsed.getTime()) && vnDateKey(parsed) === value;
}

function weekdayOf(date: Date): number {
  return new Date(`${vnDateKey(date)}T12:00:00Z`).getUTCDay() || 7;
}

function isUniqueViolation(err: unknown): boolean {
  return (
    (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") ||
    (typeof err === "object" && err !== null && (err as { code?: unknown }).code === "P2002")
  );
}

function classifyDbError(err: unknown): string {
  if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2024") return "timeout";
  const msg = err instanceof Error ? err.message : String(err ?? "");
  return /timeout|timed out|SQLITE_BUSY/i.test(msg) ? "timeout" : "query";
}

function sessionInfo(session: Session) {
  const { dailyRoster: _dailyRoster, ...info } = session;
  return info;
}

async function eligibleStudentIdSet(db: Prisma.TransactionClient, ids?: string[]): Promise<Set<string>> {
  if (ids && ids.length === 0) return new Set();
  const rows = await db.user.findMany({
    where: { ...eligibleStudent, ...(ids ? { id: { in: ids } } : {}) },
    select: { id: true },
  });
  return new Set(rows.map((row) => row.id));
}

async function filterEligibleIds(db: Prisma.TransactionClient, ids: string[]): Promise<string[]> {
  if (!ids.length) return [];
  const allowed = await eligibleStudentIdSet(db, ids);
  return ids.filter((id) => allowed.has(id));
}

async function scheduledStudentIds(db: Prisma.TransactionClient, date: Date): Promise<string[]> {
  const weekday = weekdayOf(date);
  const students = await db.user.findMany({
    where: eligibleStudent,
    select: { id: true, attendanceWeekdays: true },
  });
  return students
    .filter((student) => parseWeekdays(student.attendanceWeekdays).includes(weekday))
    .map((student) => student.id);
}

async function allEligibleStudentIds(db: Prisma.TransactionClient): Promise<string[]> {
  const students = await db.user.findMany({ where: eligibleStudent, select: { id: true } });
  return students.map((student) => student.id);
}

async function realRecordedStudentIdsForDate(db: Prisma.TransactionClient, date: Date): Promise<string[]> {
  const rows = await db.dailyCheckIn.findMany({
    where: {
      date,
      student: eligibleStudent,
      NOT: { status: "absent", approvedBy: null, checkInAt: null },
    },
    select: { studentId: true },
  });
  return rows.map((row) => row.studentId);
}

function monthRange(month: string) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return null;
  const [year, number] = month.split("-").map(Number);
  const daysInMonth = new Date(Date.UTC(year, number, 0)).getUTCDate();
  const startDate = startOfVnDay(`${month}-01`);
  return {
    startDate,
    nextMonth: new Date(startDate.getTime() + daysInMonth * DAY_MS),
    dates: Array.from({ length: daysInMonth }, (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`),
  };
}

/**
 * A daily attendance session is system-wide, but `AttendanceSession.classGroupId`
 * is a required FK. Anchor the row to a real ClassGroup (creating a placeholder
 * only if the database has no groups yet).
 */
async function resolveSessionClassGroupId(requestedId: unknown, teacherId: string, tx: Prisma.TransactionClient): Promise<string> {
  if (typeof requestedId === "string" && requestedId.length > 0) {
    const requested = await tx.classGroup.findUnique({ where: { id: requestedId }, select: { id: true } });
    if (requested) return requested.id;
  }

  const owned = await tx.classGroup.findFirst({
    where: { createdById: teacherId },
    orderBy: { createdAt: "asc" },
    select: { id: true },
  });
  if (owned) return owned.id;

  const anyGroup = await tx.classGroup.findFirst({
    orderBy: { createdAt: "asc" },
    select: { id: true },
  });
  if (anyGroup) return anyGroup.id;

  const placeholder = await tx.classGroup.create({
    data: { name: "Điểm danh chung", createdById: teacherId },
    select: { id: true },
  });
  return placeholder.id;
}

async function markMissingStudentsAbsent(tx: Prisma.TransactionClient, date: Date, ids: string[]) {
  if (!ids.length) return;
  const students = await tx.user.findMany({
    where: { ...eligibleStudent, id: { in: ids }, dailyCheckIns: { none: { date } } },
    select: { id: true },
  });
  for (let offset = 0; offset < students.length; offset += 100) {
    const chunk = students.slice(offset, offset + 100);
    try {
      await tx.dailyCheckIn.createMany({
        data: chunk.map(({ id }) => ({ studentId: id, date, status: "absent" })),
      });
    } catch (err) {
      if (!isUniqueViolation(err)) throw err;
      for (const { id } of chunk) {
        try {
          await tx.dailyCheckIn.create({ data: { studentId: id, date, status: "absent" } });
        } catch (inner) {
          if (!isUniqueViolation(inner)) throw inner;
        }
      }
    }
  }
}

/**
 * Undo system-written absences (`status: "absent"` with `approvedBy: null`) when
 * reopening a day's session:
 *   - rows without `checkInAt` (student never checked in) are deleted so they can check in.
 *   - legacy rows with `checkInAt` (from older sessions before pending rows were preserved)
 *     are restored to `"pending"` while keeping their row id for token deduplication.
 * Teacher decisions (`approvedBy` set) and approved leave (`excused`) are untouched.
 */
async function clearAutoAbsencesForDate(
  tx: Prisma.TransactionClient,
  date: Date,
  ids: string[],
): Promise<{ restored: number; removed: number }> {
  if (!ids.length) return { restored: 0, removed: 0 };
  const autoAbsent = await tx.dailyCheckIn.findMany({
    where: { date, status: "absent", approvedBy: null, studentId: { in: ids } },
    select: { id: true, checkInAt: true },
  });
  if (autoAbsent.length === 0) return { restored: 0, removed: 0 };

  const toRestore = autoAbsent.filter((record) => record.checkInAt !== null).map((record) => record.id);
  const toRemove = autoAbsent.filter((record) => record.checkInAt === null).map((record) => record.id);

  if (toRestore.length > 0) {
    await tx.dailyCheckIn.updateMany({
      where: { id: { in: toRestore } },
      data: { status: "pending", note: null, approvedAt: null },
    });
  }
  if (toRemove.length > 0) {
    await tx.dailyCheckIn.deleteMany({ where: { id: { in: toRemove } } });
  }

  return { restored: toRestore.length, removed: toRemove.length };
}

async function markStudentsPresent(
  tx: Prisma.TransactionClient,
  date: Date,
  studentIds: string[],
  seenAt: Date,
): Promise<{ records: { id: string; studentId: string }[]; settledIds: string[] }> {
  if (!studentIds.length) return { records: [], settledIds: [] };
  const students = await tx.user.findMany({
    where: { ...eligibleStudent, id: { in: studentIds } },
    select: {
      id: true,
      dailyCheckIns: {
        where: { date },
        select: { id: true, status: true, checkInAt: true, approvedBy: true },
      },
    },
  });
  const newCheckIns = students.filter((student) => !student.dailyCheckIns.length);
  const pendingCheckIns = students.flatMap(({ dailyCheckIns: [record] }) =>
    record?.status === "pending" && record.checkInAt && !record.approvedBy ? [record.id] : [],
  );
  const alreadySettled = students
    .filter(({ dailyCheckIns: [record] }) => Boolean(record) && !(record?.status === "pending" && record.checkInAt && !record.approvedBy))
    .map((student) => student.id);

  const created: { id: string; studentId: string }[] = [];
  for (const { id: studentId } of newCheckIns) {
    try {
      const row = await tx.dailyCheckIn.create({
        data: { studentId, date, status: "present", checkInAt: seenAt, approvedAt: seenAt },
        select: { id: true, studentId: true },
      });
      created.push(row);
    } catch (err) {
      if (!isUniqueViolation(err)) throw err;
      alreadySettled.push(studentId);
    }
  }

  const confirmed = pendingCheckIns.length
    ? await tx.dailyCheckIn.updateManyAndReturn({
        where: { id: { in: pendingCheckIns }, status: "pending", checkInAt: { not: null }, approvedBy: null },
        data: { status: "present", approvedAt: seenAt },
        select: { id: true, studentId: true },
      })
    : [];

  const records = [...created, ...confirmed];
  const settledIds = [...new Set([...alreadySettled, ...records.map((r) => r.studentId)])];
  return { records, settledIds };
}

function notifyAutomaticAttendance(date: Date, records: { id: string; studentId: string }[]) {
  if (!records.length) return;
  const dateKey = vnDateKey(date);
  notifyStaff("auto_recorded", {
    date: dateKey,
    count: records.length,
    studentIds: records.map((r) => r.studentId),
  });
  for (const record of records) {
    sendToUser(record.studentId, {
      type: "attendance.auto_recorded",
      payload: { date: dateKey, studentId: record.studentId },
    });
    void awardAttendanceTokens(record.studentId, record.id).catch(console.error);
  }
}

export async function recordAutomaticAttendance(studentId: string) {
  const seenAt = new Date();
  const cached = await getCachedAutoSession(seenAt);
  if (!cached || !cached.roster.has(studentId) || cached.marked.has(studentId)) return;

  const lockKey = `${cached.id}:${studentId}`;
  if (autoRecordedInFlight.has(lockKey)) return;
  autoRecordedInFlight.add(lockKey);

  try {
    const activeWindow = { automatic: true, status: "active", startedAt: { lte: seenAt }, endsAt: { gt: seenAt } };
    const result = await prisma.$transaction(async (tx) => {
      const open = await tx.attendanceSession.findFirst({
        where: { ...activeWindow, id: cached.id, startedAt: cached.startedAt },
        select: { id: true, dailyRoster: true, sessionDate: true },
      });
      if (!open || !parseRosterIds(open.dailyRoster).includes(studentId)) {
        return { open: false, records: [] as { id: string; studentId: string }[], settledIds: [] as string[] };
      }
      const marked = await markStudentsPresent(tx, open.sessionDate, [studentId], seenAt);
      return { open: true, ...marked };
    });

    if (!result.open) {
      invalidateAutoCache();
      return;
    }
    for (const id of result.settledIds) markAutoCacheStudent(cached.sessionDate, id);
    if (!result.settledIds.includes(studentId)) {
      // Ineligible (e.g., excluded after session started): stop retrying on heartbeats until cache refreshes.
      markAutoCacheStudent(cached.sessionDate, studentId);
    }
    notifyAutomaticAttendance(cached.sessionDate, result.records);
  } finally {
    autoRecordedInFlight.delete(lockKey);
  }
}

async function closeSession(session: Session, expiredOnly = false): Promise<boolean> {
  const closed = await prisma.$transaction(async (tx) => {
    const result = await tx.attendanceSession.updateMany({
      where: {
        id: session.id,
        startedAt: session.startedAt,
        status: "active",
        ...(expiredOnly ? { endsAt: { lte: new Date() } } : {}),
      },
      data: { status: "ended", endsAt: expiredOnly ? session.endsAt : new Date() },
    });
    if (!result.count) return false;
    await markMissingStudentsAbsent(tx, session.sessionDate, parseRosterIds(session.dailyRoster));
    return true;
  });
  if (closed) {
    invalidateAutoCache();
    notifyStaffAndUsers(
      "session_ended",
      { sessionId: session.id, date: vnDateKey(session.sessionDate) },
      parseRosterIds(session.dailyRoster),
    );
  }
  return closed;
}

export async function expireExpiredAttendanceSessions(): Promise<void> {
  const expired = await prisma.attendanceSession.findMany({
    where: { status: "active", endsAt: { lte: new Date() } },
    select: sessionSelect,
  });
  for (const session of expired) await closeSession(session, true);
}

async function getActiveSession(): Promise<Session | null> {
  await expireExpiredAttendanceSessions();
  return prisma.attendanceSession.findFirst({
    where: { status: "active", endsAt: { gt: new Date() } },
    select: sessionSelect,
    orderBy: { startedAt: "desc" },
  });
}

// ─── GET /api/attendance/schedule ───
router.get("/schedule", authenticate, staffOnly, async (_req, res) => {
  try {
    const [students, classGroups] = await Promise.all([
      prisma.user.findMany({
        where: eligibleStudent,
        select: {
          id: true,
          fullName: true,
          nickname: true,
          attendanceWeekdays: true,
          classGroupMemberships: {
            where: { status: "active" },
            select: { group: { select: { id: true, name: true, scheduleWeekdays: true } } },
          },
        },
        orderBy: { fullName: "asc" },
      }),
      prisma.classGroup.findMany({
        select: { id: true, name: true, scheduleWeekdays: true },
        orderBy: { name: "asc" },
      }),
    ]);

    let syncableCount = 0;
    let unscheduledCount = 0;
    const formatted = students.map(({ attendanceWeekdays, classGroupMemberships, ...student }) => {
      const weekdays = parseWeekdays(attendanceWeekdays);
      const groupNames = classGroupMemberships.map((m) => m.group.name);
      const groupWeekdays = mergeGroupWeekdays(classGroupMemberships.map((m) => m.group.scheduleWeekdays));
      if (weekdays.length === 0) {
        unscheduledCount++;
        if (groupWeekdays.length > 0) syncableCount++;
      }
      return { ...student, weekdays, groupNames, groupWeekdays };
    });

    res.json({
      students: formatted,
      classGroups: classGroups.map((g) => ({
        id: g.id,
        name: g.name,
        weekdays: parseWeekdays(g.scheduleWeekdays),
      })),
      syncableCount,
      unscheduledCount,
    });
  } catch (error) {
    console.error("attendance schedule error:", error);
    res.status(500).json({ error: "Không tải được lịch học." });
  }
});

// ─── PUT /api/attendance/schedule ───
router.put("/schedule", authenticate, staffOnly, async (req, res) => {
  const { studentId, weekdays } = req.body ?? {};
  if (typeof studentId !== "string" || !Array.isArray(weekdays) || weekdays.length > 7 || !weekdays.every(isAttendanceWeekday)) {
    res.status(400).json({ error: "Lịch học không hợp lệ." });
    return;
  }
  try {
    const normalized = [...new Set<number>(weekdays)].sort((a, b) => a - b);
    const updated = await prisma.user.updateMany({
      where: { ...eligibleStudent, id: studentId },
      data: { attendanceWeekdays: JSON.stringify(normalized) },
    });
    if (!updated.count) {
      res.status(404).json({ error: "Học sinh không có trong danh sách điểm danh." });
      return;
    }
    notifyStaffAndUser("schedule_updated", { studentIds: [studentId] }, studentId);
    res.json({ ok: true, weekdays: normalized });
  } catch (error) {
    console.error("save attendance schedule error:", error);
    res.status(500).json({ error: "Không lưu được lịch học." });
  }
});

// ─── PUT /api/attendance/schedule/bulk ───
router.put("/schedule/bulk", authenticate, staffOnly, async (req, res) => {
  const { studentIds, weekdays } = req.body ?? {};
  if (
    !Array.isArray(studentIds) ||
    studentIds.length === 0 ||
    studentIds.length > 200 ||
    !studentIds.every((id): id is string => typeof id === "string" && id.length > 0) ||
    !Array.isArray(weekdays) ||
    weekdays.length > 7 ||
    !weekdays.every(isAttendanceWeekday)
  ) {
    res.status(400).json({ error: "Danh sách học sinh hoặc lịch học không hợp lệ." });
    return;
  }
  try {
    const uniqueIds = [...new Set(studentIds)];
    const normalized = [...new Set<number>(weekdays)].sort((a, b) => a - b);
    const eligibleIds = await filterEligibleIds(prisma, uniqueIds);
    if (!eligibleIds.length) {
      res.status(404).json({ error: "Không tìm thấy học sinh hợp lệ." });
      return;
    }
    const updated = await prisma.user.updateMany({
      where: { id: { in: eligibleIds } },
      data: { attendanceWeekdays: JSON.stringify(normalized) },
    });
    notifyStaffAndUsers("schedule_updated", { studentIds: eligibleIds }, eligibleIds);
    res.json({ ok: true, updatedCount: updated.count, weekdays: normalized });
  } catch (error) {
    console.error("bulk attendance schedule error:", error);
    res.status(500).json({ error: "Không lưu được lịch học hàng loạt." });
  }
});

// ─── POST /api/attendance/schedule/sync-from-groups ───
router.post("/schedule/sync-from-groups", authenticate, staffOnly, async (req, res) => {
  const overwrite = req.body?.overwrite === true;
  try {
    const students = await prisma.user.findMany({
      where: eligibleStudent,
      select: {
        id: true,
        attendanceWeekdays: true,
        classGroupMemberships: {
          where: { status: "active" },
          select: { group: { select: { scheduleWeekdays: true } } },
        },
      },
    });

    const updates: Array<{ id: string; weekdays: number[] }> = [];
    let skippedAlreadySet = 0;
    let ungroupedCount = 0;

    for (const student of students) {
      const current = parseWeekdays(student.attendanceWeekdays);
      const fromGroups = mergeGroupWeekdays(student.classGroupMemberships.map((m) => m.group.scheduleWeekdays));
      if (fromGroups.length === 0) {
        if (current.length === 0) ungroupedCount++;
        continue;
      }
      if (!overwrite && current.length > 0) {
        skippedAlreadySet++;
        continue;
      }
      if (JSON.stringify(current) === JSON.stringify(fromGroups)) continue;
      updates.push({ id: student.id, weekdays: fromGroups });
    }

    if (updates.length > 0) {
      await prisma.$transaction(
        updates.map((u) =>
          prisma.user.update({
            where: { id: u.id },
            data: { attendanceWeekdays: JSON.stringify(u.weekdays) },
            select: { id: true },
          }),
        ),
      );
      const updatedIds = updates.map((u) => u.id);
      notifyStaffAndUsers("schedule_updated", { studentIds: updatedIds }, updatedIds);
    }

    res.json({
      ok: true,
      updatedCount: updates.length,
      skippedAlreadySet,
      ungroupedCount,
    });
  } catch (error) {
    console.error("sync schedule from groups error:", error);
    res.status(500).json({ error: "Không đồng bộ được lịch từ nhóm lớp." });
  }
});

// ─── POST /api/attendance/start ───
router.post("/start", authenticate, staffOnly, async (req: Request, res: Response) => {
  try {
    const automatic = req.body?.automatic === true;
    const refreshRoster = req.body?.refreshRoster === true;
    const scope = req.body?.scope === "all" ? "all" : "schedule";
    const minutes = Number(req.body?.durationMinutes ?? (automatic ? 120 : 30));
    const validDuration = automatic
      ? automaticDurations.includes(minutes)
      : Number.isInteger(minutes) && minutes >= 1 && minutes <= 120;
    if (!validDuration) {
      res.status(400).json({
        error: automatic ? "Chọn phiên tự động 15, 30, 60 hoặc 120 phút." : "Thời lượng phải từ 1 đến 120 phút.",
      });
      return;
    }

    await expireExpiredAttendanceSessions();
    const opened = await prisma.$transaction(async (tx) => {
      if (await tx.attendanceSession.findFirst({ where: { status: "active" }, select: { id: true } })) return null;
      const now = new Date();
      const sessionDate = startOfVnDay(now);
      const deadline = now.getTime() + minutes * 60_000;
      const endsAt = new Date(automatic ? deadline : Math.min(deadline, sessionDate.getTime() + DAY_MS));
      const previous = await tx.attendanceSession.findFirst({
        where: { sessionDate, status: "ended" },
        orderBy: { startedAt: "desc" },
        select: { classGroupId: true, dailyRoster: true },
      });

      let ids: string[];
      if (scope === "all") {
        ids = await allEligibleStudentIds(tx);
      } else if (previous?.dailyRoster != null && !refreshRoster) {
        ids = await filterEligibleIds(tx, parseRosterIds(previous.dailyRoster));
        if (!ids.length) ids = await scheduledStudentIds(tx, sessionDate);
      } else {
        const [scheduled, recorded] = await Promise.all([
          scheduledStudentIds(tx, sessionDate),
          previous ? realRecordedStudentIdsForDate(tx, sessionDate) : Promise.resolve([]),
        ]);
        ids = [...new Set([...scheduled, ...recorded])];
      }

      if (!ids.length) return "empty" as const;

      const dailyRoster = JSON.stringify(ids);
      const classGroupId =
        previous?.classGroupId ?? (await resolveSessionClassGroupId(req.body?.classGroupId, req.user!.userId, tx));
      const session = await tx.attendanceSession.upsert({
        where: { classGroupId_sessionDate: { classGroupId, sessionDate } },
        create: { classGroupId, sessionDate, startedById: req.user!.userId, startedAt: now, endsAt, status: "active", dailyRoster, automatic },
        update: { startedById: req.user!.userId, startedAt: now, endsAt, status: "active", dailyRoster, automatic },
      });
      const reopened = await clearAutoAbsencesForDate(tx, sessionDate, ids);

      // Include both live native sockets and fresh Centrifugo presence heartbeats (<= 35s)
      // so currently-active students are marked immediately without waiting for an RPC round-trip.
      const online = automatic ? onlineStudentIds(ONLINE_PRESENCE_FRESH_MS) : new Set<string>();
      const marked = await markStudentsPresent(tx, sessionDate, ids.filter((id) => online.has(id)), now);
      return { session, ids, reopened, records: marked.records, settledIds: marked.settledIds };
    });

    if (!opened) {
      res.status(409).json({ error: "Đã có phiên điểm danh đang mở." });
      return;
    }
    if (opened === "empty") {
      res.status(409).json({ error: "Chưa có học sinh được xếp lịch hôm nay." });
      return;
    }

    const { session, ids, reopened, records, settledIds } = opened;
    setAutoCacheFromSession(session.automatic ? session : null, settledIds);

    notifyStaffAndUsers(
      "session_started",
      {
        sessionId: session.id,
        startedAt: session.startedAt.toISOString(),
        endsAt: session.endsAt ? session.endsAt.toISOString() : null,
        automatic: session.automatic,
      },
      ids,
    );
    notifyAutomaticAttendance(session.sessionDate, records);

    res.json({
      ok: true,
      reopened,
      rosterCount: ids.length,
      session: sessionInfo(session),
      serverTime: new Date().toISOString(),
    });
  } catch (err) {
    countDbError(classifyDbError(err));
    console.error("start session error:", err);
    res.status(500).json({ error: "Không mở được phiên điểm danh." });
  }
});

// ─── POST /api/attendance/sync-roster ───
// Updates today's (active or ended) session roster to match current schedule (or all eligible students),
// keeping anyone who already has a non-auto-absent record.
router.post("/sync-roster", authenticate, staffOnly, async (req: Request, res: Response) => {
  try {
    const mode = req.body?.mode === "all" ? "all" : "schedule";
    await expireExpiredAttendanceSessions();
    const now = new Date();
    const today = startOfVnDay(now);

    const outcome = await prisma.$transaction(async (tx) => {
      const target =
        (await tx.attendanceSession.findFirst({
          where: { status: "active", endsAt: { gt: now } },
          select: sessionSelect,
          orderBy: { startedAt: "desc" },
        })) ??
        (await tx.attendanceSession.findFirst({
          where: { sessionDate: today, status: "ended" },
          select: sessionSelect,
          orderBy: { startedAt: "desc" },
        }));

      if (!target) return null;

      const oldIds = parseRosterIds(target.dailyRoster);
      const oldSet = new Set(oldIds);
      const [baseIds, recordedIds] = await Promise.all([
        mode === "all" ? allEligibleStudentIds(tx) : scheduledStudentIds(tx, target.sessionDate),
        realRecordedStudentIdsForDate(tx, target.sessionDate),
      ]);
      const newIds = [...new Set([...baseIds, ...recordedIds])];
      if (!newIds.length) return "empty" as const;

      const newSet = new Set(newIds);
      const addedIds = newIds.filter((id) => !oldSet.has(id));
      const removedIds = oldIds.filter((id) => !newSet.has(id));

      const updated = await tx.attendanceSession.update({
        where: { id: target.id },
        data: { dailyRoster: JSON.stringify(newIds) },
        select: sessionSelect,
      });

      // Remove stale auto-absent rows for students who were dropped from today's roster.
      if (removedIds.length > 0) {
        await tx.dailyCheckIn.deleteMany({
          where: {
            date: target.sessionDate,
            studentId: { in: removedIds },
            status: "absent",
            approvedBy: null,
            checkInAt: null,
          },
        });
      }

      let records: { id: string; studentId: string }[] = [];
      if (updated.status === "active" && addedIds.length > 0) {
        await clearAutoAbsencesForDate(tx, updated.sessionDate, addedIds);
        if (updated.automatic) {
          const online = onlineStudentIds(ONLINE_PRESENCE_FRESH_MS);
          const marked = await markStudentsPresent(tx, updated.sessionDate, addedIds.filter((id) => online.has(id)), now);
          records = marked.records;
        }
      }

      return { updated, oldIds, newIds, addedIds, removedIds, records };
    });

    if (!outcome) {
      res.status(404).json({ error: "Hôm nay chưa có phiên điểm danh để đồng bộ." });
      return;
    }
    if (outcome === "empty") {
      res.status(409).json({ error: "Không có học sinh nào có lịch hôm nay." });
      return;
    }

    const { updated, newIds, addedIds, removedIds, records } = outcome;
    invalidateAutoCache();

    const affected = [...new Set([...addedIds, ...removedIds])];
    notifyStaffAndUsers(
      "roster_updated",
      { sessionId: updated.id, date: vnDateKey(updated.sessionDate), rosterCount: newIds.length },
      affected,
    );
    if (updated.status === "active" && addedIds.length > 0) {
      sendToUsers(addedIds, {
        type: "attendance.session_started",
        payload: {
          sessionId: updated.id,
          startedAt: updated.startedAt.toISOString(),
          endsAt: updated.endsAt ? updated.endsAt.toISOString() : null,
          automatic: updated.automatic,
        },
      });
    }
    notifyAutomaticAttendance(updated.sessionDate, records);

    res.json({
      ok: true,
      sessionStatus: updated.status,
      rosterCount: newIds.length,
      addedCount: addedIds.length,
      removedCount: removedIds.length,
      autoMarkedCount: records.length,
    });
  } catch (err) {
    console.error("sync roster error:", err);
    res.status(500).json({ error: "Không đồng bộ được danh sách phiên." });
  }
});

// ─── POST /api/attendance/end ───
router.post("/end", authenticate, staffOnly, async (req: Request, res: Response) => {
  try {
    const session = await getActiveSession();

    if (!session) {
      res.status(409).json({ error: "Phiên điểm danh đã đóng." });
      return;
    }
    const { sessionId, startedAt } = req.body ?? {};
    if ((sessionId && sessionId !== session.id) || (startedAt && startedAt !== session.startedAt.toISOString())) {
      res.status(409).json({ error: "Phiên điểm danh đã thay đổi. Vui lòng kiểm tra lại." });
      return;
    }

    const closed = await closeSession(session);
    if (!closed) {
      res.status(409).json({ error: "Phiên điểm danh đã đóng." });
      return;
    }

    res.json({ ok: true });
  } catch (err) {
    console.error("end session error:", err);
    res.status(500).json({ error: "Failed to end session" });
  }
});

// ─── GET /api/attendance/active-session ───
router.get("/active-session", authenticate, async (req: Request, res: Response) => {
  try {
    const session = await getActiveSession();
    const now = new Date();
    const serverTime = now.toISOString();

    const isStaff = ["admin", "teacher", "teaching_assistant"].includes(req.user!.role);
    if (!isStaff) {
      const canSeeSession = session && parseRosterIds(session.dailyRoster).includes(req.user!.userId);
      res.json({ session: canSeeSession ? sessionInfo(session) : null, serverTime });
      return;
    }

    const today = startOfVnDay(now);
    const [previous, scheduledToday] = await Promise.all([
      session
        ? Promise.resolve(session)
        : prisma.attendanceSession.findFirst({
            where: { sessionDate: today, status: "ended" },
            orderBy: { startedAt: "desc" },
            select: { dailyRoster: true, sessionDate: true },
          }),
      scheduledStudentIds(prisma, today),
    ]);

    const rawIds = session || previous?.dailyRoster != null
      ? parseRosterIds(previous?.dailyRoster ?? null)
      : scheduledToday;
    const ids = await filterEligibleIds(prisma, rawIds);

    const targetDate = session?.sessionDate ?? previous?.sessionDate ?? today;
    const [presentCount, pendingCount] =
      ids.length > 0 && (session || previous)
        ? await Promise.all([
            prisma.dailyCheckIn.count({
              where: { date: targetDate, studentId: { in: ids }, status: { in: ["present", "late"] } },
            }),
            prisma.dailyCheckIn.count({
              where: { date: targetDate, studentId: { in: ids }, status: "pending" },
            }),
          ])
        : [0, 0];

    res.json({
      session: session ? sessionInfo(session) : null,
      rosterCount: ids.length,
      presentCount,
      pendingCount,
      scheduledCount: scheduledToday.length,
      rosterLocked: previous?.dailyRoster != null,
      hasEndedToday: Boolean(!session && previous),
      serverTime,
    });
  } catch (err) {
    console.error("active session error:", err);
    res.status(500).json({ error: "Failed to get session" });
  }
});

// ─── GET /api/attendance/pending-count ───
router.get("/pending-count", authenticate, staffOnly, async (_req: Request, res: Response) => {
  try {
    const count = await prisma.dailyCheckIn.count({
      where: { status: "pending", student: eligibleStudent },
    });
    res.json({ count });
  } catch (err) {
    console.error("pending count error:", err);
    res.status(500).json({ error: "Failed to load pending count" });
  }
});

// ─── GET /api/attendance/sheet?month=YYYY-MM&search= ───
router.get("/sheet", authenticate, staffOnly, async (req: Request, res: Response) => {
  try {
    await expireExpiredAttendanceSessions();
    const month = query(req, "month") || vnDateKey(new Date()).slice(0, 7);
    const search = query(req, "search") || "";
    const range = monthRange(month);
    if (!range) {
      res.status(400).json({ error: "Tháng không hợp lệ." });
      return;
    }
    const { startDate, nextMonth, dates } = range;

    const where: Prisma.UserWhereInput = { ...eligibleStudent };
    if (search.trim()) {
      const q = search.trim();
      where.OR = [
        { fullName: { contains: q } },
        { nickname: { contains: q } },
        { email: { contains: q } },
      ];
    }

    const students = await prisma.user.findMany({
      where,
      select: { id: true, fullName: true, nickname: true, avatarUrl: true },
      orderBy: { fullName: "asc" },
    });

    const checkIns = students.length
      ? await prisma.dailyCheckIn.findMany({
          where: {
            studentId: { in: students.map((s) => s.id) },
            date: { gte: startDate, lt: nextMonth },
          },
          select: { studentId: true, date: true, status: true, note: true },
        })
      : [];

    const checkInMap = new Map<string, { status: string; note: string | null }>();
    for (const c of checkIns) {
      checkInMap.set(`${c.studentId}:${vnDateKey(c.date)}`, { status: c.status, note: c.note ?? null });
    }

    const result = students.map((s) => ({
      id: s.id,
      fullName: s.fullName,
      nickname: s.nickname,
      avatarUrl: s.avatarUrl,
      days: dates.map((dateKey) => {
        const entry = checkInMap.get(`${s.id}:${dateKey}`);
        return { date: dateKey, status: entry?.status ?? null, note: entry?.note ?? null };
      }),
    }));

    const pendingCount = await prisma.dailyCheckIn.count({
      where: { status: "pending", date: { gte: startDate, lt: nextMonth }, student: eligibleStudent },
    });

    res.json({ month, dates, students: result, pendingCount });
  } catch (err) {
    console.error("attendance sheet error:", err);
    res.status(500).json({ error: "Failed to load attendance sheet" });
  }
});

// Read-only public sheet for parent viewing. Rate-limited and omits pending rows, notes, and user UUIDs.
router.get("/public-sheet", publicSheetLimiter, async (req: Request, res: Response) => {
  try {
    await expireExpiredAttendanceSessions();
    const month = query(req, "month") || vnDateKey(new Date()).slice(0, 7);
    const range = monthRange(month);
    if (!range) {
      res.status(400).json({ error: "Tháng không hợp lệ." });
      return;
    }
    const { startDate, nextMonth, dates } = range;
    const students = await prisma.user.findMany({
      where: eligibleStudent,
      select: { id: true, fullName: true, nickname: true },
      orderBy: { fullName: "asc" },
    });
    const checkIns = students.length
      ? await prisma.dailyCheckIn.findMany({
          where: {
            studentId: { in: students.map((s) => s.id) },
            date: { gte: startDate, lt: nextMonth },
            status: { in: [...FINALIZED_ATTENDANCE_STATUSES] },
          },
          select: { studentId: true, date: true, status: true },
        })
      : [];
    const map = new Map(checkIns.map((c) => [`${c.studentId}:${vnDateKey(c.date)}`, c.status]));
    res.json({
      month,
      dates,
      students: students.map((s, idx) => ({
        id: String(idx + 1),
        fullName: s.nickname?.trim() || s.fullName,
        days: dates.map((d) => ({ date: d, status: map.get(`${s.id}:${d}`) || null })),
      })),
    });
  } catch (err) {
    console.error("public attendance error:", err);
    res.status(500).json({ error: "Failed to load public attendance" });
  }
});

// ─── GET /api/attendance/pending ───
router.get("/pending", authenticate, staffOnly, async (_req: Request, res: Response) => {
  try {
    const pending = await prisma.dailyCheckIn.findMany({
      where: { status: "pending", student: eligibleStudent },
      include: { student: { select: { id: true, fullName: true, nickname: true, avatarUrl: true } } },
      orderBy: [{ date: "asc" }, { createdAt: "asc" }],
    });

    res.json({
      pending: pending.map((c) => ({
        id: c.id,
        studentId: c.studentId,
        fullName: c.student.fullName,
        nickname: c.student.nickname,
        avatarUrl: c.student.avatarUrl,
        date: vnDateKey(c.date),
        checkInAt: c.checkInAt,
        note: c.note,
      })),
    });
  } catch (err) {
    console.error("pending error:", err);
    res.status(500).json({ error: "Failed to load pending" });
  }
});

// ─── POST /api/attendance/approve ───
router.post("/approve", authenticate, staffOnly, async (req: Request, res: Response) => {
  try {
    const checkInIds: unknown[] = Array.isArray(req.body?.checkInIds) ? req.body.checkInIds : [];
    const action = req.body?.action; // "approve" | "reject"

    if (!checkInIds.length || !["approve", "reject"].includes(action)) {
      res.status(400).json({ error: "checkInIds and action required" });
      return;
    }

    if (!checkInIds.every((id): id is string => typeof id === "string" && id.length > 0)) {
      res.status(400).json({ error: "Yêu cầu duyệt không hợp lệ." });
      return;
    }

    const now = new Date();
    const reviewed = await prisma.$transaction(async (tx) => {
      const records = await tx.dailyCheckIn.findMany({
        where: { id: { in: checkInIds }, status: "pending", student: eligibleStudent },
        select: { id: true, studentId: true, checkInAt: true, date: true },
      });
      for (const record of records) {
        const status = action === "reject" ? "absent" : record.checkInAt ? "present" : "excused";
        await tx.dailyCheckIn.update({
          where: { id: record.id },
          data: { status, approvedBy: req.user!.userId, approvedAt: now },
        });
      }
      return records;
    });

    if (!reviewed.length) {
      res.status(409).json({ error: "Các yêu cầu này đã được xử lý." });
      return;
    }

    for (const record of reviewed) {
      markAutoCacheStudent(record.date, record.studentId);
      if (action === "approve" && record.checkInAt) {
        void awardAttendanceTokens(record.studentId, record.id).catch(console.error);
      }
    }

    const dates = new Set(reviewed.map((record) => vnDateKey(record.date)));
    for (const date of dates) {
      notifyStaff("reviewed", { date, action, count: reviewed.length });
    }
    const notified = new Set<string>();
    for (const record of reviewed) {
      const date = vnDateKey(record.date);
      const key = `${record.studentId}:${date}`;
      if (notified.has(key)) continue;
      notified.add(key);
      sendToUser(record.studentId, {
        type: "attendance.reviewed",
        payload: { date, action, studentId: record.studentId },
      });
    }

    res.json({ ok: true, reviewedCount: reviewed.length });
  } catch (err) {
    console.error("approve error:", err);
    res.status(500).json({ error: "Failed to approve" });
  }
});

// ─── PUT /api/attendance/override ───
router.put("/override", authenticate, staffOnly, async (req: Request, res: Response) => {
  try {
    const { studentId, date, status, note } = req.body ?? {};
    const todayKey = vnDateKey(new Date());

    if (
      typeof studentId !== "string" ||
      !isValidDateKey(date) ||
      date > todayKey ||
      !FINALIZED_ATTENDANCE_STATUSES.includes(status)
    ) {
      res.status(400).json({ error: "studentId, date, status required" });
      return;
    }

    let normalizedNote: string | null | undefined;
    if (note !== undefined) {
      if (note !== null && typeof note !== "string") {
        res.status(400).json({ error: "Ghi chú không hợp lệ." });
        return;
      }
      const trimmed = typeof note === "string" ? note.trim() : "";
      if (trimmed.length > 500) {
        res.status(400).json({ error: "Ghi chú tối đa 500 ký tự." });
        return;
      }
      normalizedNote = trimmed || null;
    }

    const student = await prisma.user.findFirst({ where: { ...eligibleStudent, id: studentId }, select: { id: true } });
    if (!student) {
      res.status(404).json({ error: "Học sinh không có trong danh sách điểm danh." });
      return;
    }

    const dayDate = startOfVnDay(date);
    const now = new Date();
    const isAttended = status === "present" || status === "late";
    const existing = await prisma.dailyCheckIn.findUnique({
      where: { studentId_date: { studentId, date: dayDate } },
      select: { id: true, checkInAt: true },
    });

    const row = await prisma.dailyCheckIn.upsert({
      where: { studentId_date: { studentId, date: dayDate } },
      create: {
        studentId,
        date: dayDate,
        status,
        checkInAt: isAttended ? now : null,
        approvedBy: req.user!.userId,
        approvedAt: now,
        ...(normalizedNote !== undefined ? { note: normalizedNote } : {}),
      },
      update: {
        status,
        checkInAt: isAttended ? (existing?.checkInAt ?? now) : null,
        approvedBy: req.user!.userId,
        approvedAt: now,
        ...(normalizedNote !== undefined ? { note: normalizedNote } : {}),
      },
      select: { id: true, status: true, note: true },
    });

    markAutoCacheStudent(dayDate, studentId);
    if (isAttended) {
      void awardAttendanceTokens(studentId, row.id).catch(console.error);
    }

    notifyStaffAndUser(
      "updated",
      { studentId, date, status: row.status, note: row.note, source: "override" },
      studentId,
    );

    res.json({ ok: true, id: row.id });
  } catch (err) {
    console.error("override error:", err);
    res.status(500).json({ error: "Failed to override" });
  }
});

// ─── DELETE /api/attendance/override ───
// Removes a single DailyCheckIn row so staff can undo an accidental mark.
router.delete("/override", authenticate, staffOnly, async (req: Request, res: Response) => {
  try {
    const studentId = typeof req.body?.studentId === "string" ? req.body.studentId : query(req, "studentId");
    const date = typeof req.body?.date === "string" ? req.body.date : query(req, "date");

    if (!studentId || !isValidDateKey(date)) {
      res.status(400).json({ error: "studentId and date required" });
      return;
    }

    const dayDate = startOfVnDay(date);
    const deleted = await prisma.dailyCheckIn.deleteMany({
      where: { studentId, date: dayDate },
    });

    if (deleted.count > 0) {
      // Keep the student marked in the in-memory automatic cache for the rest of the open session
      // so the next heartbeat does not immediately re-create a row the teacher just cleared.
      markAutoCacheStudent(dayDate, studentId);
      notifyStaffAndUser(
        "updated",
        { studentId, date, status: null, note: null, source: "clear" },
        studentId,
      );
    }

    res.json({ ok: true, deletedCount: deleted.count });
  } catch (err) {
    console.error("clear override error:", err);
    res.status(500).json({ error: "Không xóa được trạng thái điểm danh." });
  }
});

// ─── GET /api/attendance/stats?month=YYYY-MM ───
router.get("/stats", authenticate, staffOnly, async (req: Request, res: Response) => {
  try {
    const month = query(req, "month") || vnDateKey(new Date()).slice(0, 7);
    const range = monthRange(month);
    if (!range) {
      res.status(400).json({ error: "Tháng không hợp lệ." });
      return;
    }
    const { startDate, nextMonth } = range;
    const students = await prisma.user.findMany({
      where: eligibleStudent,
      select: { id: true, fullName: true, nickname: true },
    });

    const checkIns = students.length
      ? await prisma.dailyCheckIn.findMany({
          where: { studentId: { in: students.map((s) => s.id) }, date: { gte: startDate, lt: nextMonth } },
          select: { studentId: true, status: true },
        })
      : [];

    const byStudent = new Map<string, string[]>();
    for (const checkIn of checkIns) {
      const statuses = byStudent.get(checkIn.studentId) || [];
      statuses.push(checkIn.status);
      byStudent.set(checkIn.studentId, statuses);
    }

    const stats = sortAttendanceStats(
      students.map((s) => {
        const summary = summarizeAttendance(byStudent.get(s.id) || []);
        return {
          studentId: s.id,
          fullName: s.fullName,
          nickname: s.nickname,
          present: summary.present,
          late: summary.late,
          absent: summary.absent,
          excused: summary.excused,
          total: summary.held,
          counted: summary.counted,
          rate: summary.rate,
        };
      }),
    );

    const recorded = stats.filter((student) => student.rate !== null);
    const avgRate =
      recorded.length > 0
        ? Math.round(recorded.reduce((sum, s) => sum + (s.rate ?? 0), 0) / recorded.length)
        : null;

    res.json({ totalStudents: students.length, avgRate, rateExcludesExcused: true, stats });
  } catch (err) {
    console.error("stats error:", err);
    res.status(500).json({ error: "Failed to load stats" });
  }
});

// ─── GET /api/attendance/my-status ───
router.get("/my-status", authenticate, async (req: Request, res: Response) => {
  try {
    const activeSession = await getActiveSession();
    const now = new Date();
    const today = startOfVnDay(now);
    const date = activeSession?.sessionDate ?? today;

    const [session, checkIn, student, upcomingLeaves] = await Promise.all([
      activeSession
        ? Promise.resolve(activeSession)
        : prisma.attendanceSession.findFirst({ where: { sessionDate: date }, orderBy: { startedAt: "desc" }, select: sessionSelect }),
      prisma.dailyCheckIn.findUnique({ where: { studentId_date: { studentId: req.user!.userId, date } } }),
      prisma.user.findFirst({ where: { ...eligibleStudent, id: req.user!.userId }, select: { attendanceWeekdays: true } }),
      prisma.dailyCheckIn.findMany({
        where: {
          studentId: req.user!.userId,
          date: { gt: today },
          status: { in: ["pending", "excused"] },
        },
        orderBy: { date: "asc" },
        take: 5,
        select: { date: true, status: true, note: true },
      }),
    ]);

    const scheduledWeekdays = student ? parseWeekdays(student.attendanceWeekdays) : [];
    const inRoster = Boolean(student && session && parseRosterIds(session.dailyRoster).includes(req.user!.userId));
    const scheduledToday = Boolean(
      student && (session?.dailyRoster != null ? inRoster : scheduledWeekdays.includes(weekdayOf(date))),
    );
    const autoRecorded = Boolean(
      checkIn && checkIn.status === "present" && checkIn.checkInAt && !checkIn.approvedBy,
    );
    const canCheckIn = Boolean(activeSession && inRoster && !checkIn && !activeSession.automatic);
    const canRequestLeave = Boolean(
      student &&
        (activeSession
          ? inRoster && (!checkIn || (activeSession.automatic && autoRecorded))
          : scheduledToday && !session && !checkIn),
    );

    res.json({
      session: session && (inRoster || checkIn) ? sessionInfo(session) : null,
      checkIn: checkIn ? { status: checkIn.status, checkInAt: checkIn.checkInAt, note: checkIn.note } : null,
      autoRecorded,
      scheduledToday,
      scheduledWeekdays,
      canCheckIn,
      canRequestLeave,
      canRequestFutureLeave: Boolean(student && scheduledWeekdays.length > 0),
      upcomingLeaves: upcomingLeaves.map((row) => ({
        date: vnDateKey(row.date),
        status: row.status,
        note: row.note,
      })),
      today: vnDateKey(today),
      serverTime: now.toISOString(),
    });
  } catch (err) {
    console.error("my-status error:", err);
    res.status(500).json({ error: "Failed to load status" });
  }
});

// ─── POST /api/attendance/check-in ───
router.post("/check-in", authenticate, requireRole("student"), async (req: Request, res: Response) => {
  try {
    const studentId = req.user!.userId;
    const now = new Date();
    const checkIn = await prisma.$transaction(async (tx) => {
      const session = await tx.attendanceSession.findFirst({
        where: { status: "active", endsAt: { gt: now } },
        select: sessionSelect,
      });
      if (!session) return null;
      if (!parseRosterIds(session.dailyRoster).includes(studentId)) return "ineligible" as const;
      if (session.automatic) return "automatic" as const;
      const eligible = await tx.user.findFirst({ where: { ...eligibleStudent, id: studentId }, select: { id: true } });
      if (!eligible) return "ineligible" as const;
      return tx.dailyCheckIn.create({
        data: { studentId, date: session.sessionDate, status: "pending", checkInAt: now, note: null },
      });
    });

    if (!checkIn) {
      res.status(409).json({ error: "Phiên điểm danh đã đóng." });
      return;
    }
    if (checkIn === "ineligible") {
      res.status(403).json({ error: "Bạn không có trong danh sách của buổi học này." });
      return;
    }
    if (checkIn === "automatic") {
      res.status(409).json({ error: "Phiên này điểm danh tự động khi bạn online." });
      return;
    }

    notifyStaffAndUser(
      "updated",
      { date: vnDateKey(checkIn.date), studentId, status: checkIn.status, source: "check_in" },
      studentId,
    );
    import("../services/projectStudio/islandProgress")
      .then(({ grantIslandActivityBonus }) => grantIslandActivityBonus(studentId, "attendance"))
      .catch(() => {});
    res.json({ ok: true, checkInAt: checkIn.checkInAt, status: checkIn.status });
  } catch (err) {
    if (isUniqueViolation(err)) {
      res.status(409).json({ error: "Bạn đã gửi điểm danh hoặc đơn xin nghỉ cho buổi này." });
      return;
    }
    console.error("attendance check-in error:", err);
    res.status(500).json({ error: "Không gửi được yêu cầu." });
  }
});

// ─── POST /api/attendance/request-leave ───
// Supports:
//   1. Active session (manual or automatic) — including converting an auto-recorded `present`
//      when a student opened the site during an automatic session specifically to request leave.
//   2. Before today's session starts (for a scheduled student).
//   3. Advance leave for a future scheduled weekday (up to 14 days ahead).
router.post("/request-leave", authenticate, requireRole("student"), async (req: Request, res: Response) => {
  const reason = typeof req.body?.reason === "string" ? req.body.reason.trim() : "";
  if (!reason || reason.length > 500) {
    res.status(400).json({ error: "Nhập lý do nghỉ từ 1 đến 500 ký tự." });
    return;
  }

  const rawDate = req.body?.date;
  if (rawDate !== undefined && rawDate !== null && !isValidDateKey(rawDate)) {
    res.status(400).json({ error: "Ngày xin nghỉ không hợp lệ." });
    return;
  }

  try {
    await expireExpiredAttendanceSessions();
    const studentId = req.user!.userId;
    const now = new Date();
    const today = startOfVnDay(now);
    const todayKey = vnDateKey(today);
    const maxFutureKey = vnDateKey(new Date(today.getTime() + MAX_ADVANCE_LEAVE_DAYS * DAY_MS));

    const outcome = await prisma.$transaction(async (tx) => {
      const student = await tx.user.findFirst({
        where: { ...eligibleStudent, id: studentId },
        select: { id: true, attendanceWeekdays: true },
      });
      if (!student) return { error: 403 as const, message: "Tài khoản không nằm trong danh sách điểm danh." };

      const activeSession = await tx.attendanceSession.findFirst({
        where: { status: "active", endsAt: { gt: now } },
        select: sessionSelect,
      });

      const activeDayKey = activeSession ? vnDateKey(activeSession.sessionDate) : null;
      const targetKey = typeof rawDate === "string" ? rawDate : activeDayKey ?? todayKey;

      const isActiveTarget = Boolean(activeSession && targetKey === activeDayKey);
      if (!isActiveTarget) {
        if (targetKey < todayKey) {
          return { error: 400 as const, message: "Không thể gửi đơn xin nghỉ cho ngày đã qua." };
        }
        if (targetKey > maxFutureKey) {
          return { error: 400 as const, message: `Chỉ có thể xin nghỉ trước tối đa ${MAX_ADVANCE_LEAVE_DAYS} ngày.` };
        }
      }

      const targetDate = startOfVnDay(targetKey);
      const existing = await tx.dailyCheckIn.findUnique({
        where: { studentId_date: { studentId, date: targetDate } },
        select: { id: true, status: true, checkInAt: true, approvedBy: true },
      });

      if (isActiveTarget && activeSession) {
        if (!parseRosterIds(activeSession.dailyRoster).includes(studentId)) {
          return { error: 403 as const, message: "Bạn không có trong danh sách của buổi học này." };
        }
        if (existing) {
          const isAutoPresent =
            activeSession.automatic && existing.status === "present" && Boolean(existing.checkInAt) && !existing.approvedBy;
          if (isAutoPresent) {
            const converted = await tx.dailyCheckIn.update({
              where: { id: existing.id },
              data: { status: "pending", checkInAt: null, approvedAt: null, note: reason },
            });
            return { record: converted, converted: true };
          }
          return { error: 409 as const, message: "Bạn đã gửi điểm danh hoặc đơn xin nghỉ cho buổi này." };
        }
        const created = await tx.dailyCheckIn.create({
          data: { studentId, date: targetDate, status: "pending", checkInAt: null, note: reason },
        });
        return { record: created, converted: false };
      }

      // Pre-session or future date leave
      if (!parseWeekdays(student.attendanceWeekdays).includes(weekdayOf(targetDate))) {
        return { error: 400 as const, message: "Bạn không có lịch học vào ngày này." };
      }
      if (targetKey === todayKey) {
        const endedToday = await tx.attendanceSession.findFirst({
          where: { sessionDate: targetDate, status: "ended" },
          select: { id: true },
        });
        if (endedToday) {
          return { error: 409 as const, message: "Phiên điểm danh hôm nay đã đóng." };
        }
      }
      if (existing) {
        return { error: 409 as const, message: "Bạn đã có trạng thái hoặc đơn xin nghỉ cho ngày này." };
      }
      const created = await tx.dailyCheckIn.create({
        data: { studentId, date: targetDate, status: "pending", checkInAt: null, note: reason },
      });
      return { record: created, converted: false };
    });

    if ("error" in outcome && typeof outcome.error === "number") {
      res.status(outcome.error).json({ error: outcome.message });
      return;
    }

    const { record, converted } = outcome;
    markAutoCacheStudent(record.date, studentId);
    notifyStaffAndUser(
      "updated",
      { date: vnDateKey(record.date), studentId, status: record.status, source: "leave_request" },
      studentId,
    );
    res.json({ ok: true, date: vnDateKey(record.date), status: record.status, converted });
  } catch (err) {
    if (isUniqueViolation(err)) {
      res.status(409).json({ error: "Bạn đã gửi điểm danh hoặc đơn xin nghỉ cho buổi này." });
      return;
    }
    console.error("attendance leave request error:", err);
    res.status(500).json({ error: "Không gửi được đơn xin nghỉ." });
  }
});

// ─── GET /api/attendance/my-history?months=3 ───
router.get("/my-history", authenticate, async (req: Request, res: Response) => {
  try {
    const months = Math.min(6, Math.max(1, Math.trunc(Number(req.query.months)) || 3));
    const today = startOfVnDay(new Date());
    const since = new Date(today.getTime() - (months * 30 - 1) * DAY_MS);

    const checkIns = await prisma.dailyCheckIn.findMany({
      where: { studentId: req.user!.userId, date: { gte: since, lte: today } },
      orderBy: { date: "asc" },
      select: { date: true, status: true },
    });

    const totalDays = months * 30;
    const dayKeys: string[] = [];
    for (let i = totalDays - 1; i >= 0; i--) {
      dayKeys.push(vnDateKey(new Date(today.getTime() - i * DAY_MS)));
    }

    const checkInMap = new Map<string, string>();
    for (const c of checkIns) {
      checkInMap.set(vnDateKey(c.date), c.status);
    }

    const days = dayKeys.map((key) => ({ date: key, status: checkInMap.get(key) || null }));
    const summary = summarizeAttendance(checkIns.map((c) => c.status));

    res.json({
      days,
      stats: {
        present: summary.present,
        late: summary.late,
        absent: summary.absent,
        excused: summary.excused,
        counted: summary.counted,
        rate: summary.rate,
      },
      rateExcludesExcused: true,
    });
  } catch (err) {
    console.error("my-history error:", err);
    res.status(500).json({ error: "Failed to load history" });
  }
});

export default router;
