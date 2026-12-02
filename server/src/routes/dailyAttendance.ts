import { Router, Request, Response } from "express";
import { authenticate } from "../middleware/auth";
import { requireRole } from "../middleware/rbac";
import { Prisma } from "@prisma/client";
import prisma from "../utils/prisma";
import { countDbError } from "../utils/metrics";
import { vnDayKey as vnDateKey, vnStartOfDay } from "../utils/vnTime";
import { awardAttendanceTokens } from "../utils/tokens";
import { query } from "../utils/routeHelpers";
import { broadcastToAll } from "../services/gameWebSocket";

const router = Router();

const eligibleStudent = { role: "student", status: "active", studentRosterExclusions: { none: {} } } as const;
const DAY_MS = 86_400_000;
const staffOnly = requireRole("admin", "teacher", "teaching_assistant");

function broadcastAttendanceEvent(event: string, payload: Record<string, unknown> = {}) {
  broadcastToAll({ type: `attendance.${event}`, payload });
}

function startOfVnDay(value: Date | string): Date {
  return typeof value === "string" ? new Date(`${value}T00:00:00+07:00`) : vnStartOfDay(value);
}

function weekdayOf(date: Date) {
  return new Date(`${vnDateKey(date)}T12:00:00Z`).getUTCDay() || 7;
}

function readList(value: string | null): unknown[] {
  if (value === null) return [];
  try {
    const list: unknown = JSON.parse(value);
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

function isWeekday(day: unknown): day is number {
  return typeof day === "number" && Number.isInteger(day) && day >= 1 && day <= 7;
}

function rosterIds(value: string | null) {
  return readList(value).filter((id): id is string => typeof id === "string");
}

async function scheduledStudentIds(db: Prisma.TransactionClient, date: Date) {
  const weekday = weekdayOf(date);
  const students = await db.user.findMany({
    where: eligibleStudent,
    select: { id: true, attendanceWeekdays: true },
  });
  return students.filter((student) => readList(student.attendanceWeekdays).includes(weekday)).map((student) => student.id);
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
 * A daily attendance session is system-wide (see getActiveSession: it queries by
 * status only, never by class), but AttendanceSession.classGroupId is a required
 * foreign key. So we anchor the row to a real ClassGroup instead of the literal
 * string "default", which violated the FK and made /attendance/start return 500.
 *
 * Prefers a class the caller owns, then any class, and creates a placeholder as a
 * last resort so a fresh install can still start attendance.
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
    await tx.dailyCheckIn.createMany({
      data: students.slice(offset, offset + 100).map(({ id }) => ({ studentId: id, date, status: "absent" })),
    });
  }
}

/**
 * Undo the automatic absences that closing a session produced, so a day can be
 * reopened. Closing marks scheduled students who sent no request as absent;
 * without this, reopening the same day left those rows in place and /check-in
 * rejected the students with "Bạn đã điểm danh rồi" — the session was open but
 * nobody could use it.
 *
 * Only rows the system wrote are touched (status "absent" with approvedBy null):
 *   - student had checked in but was never reviewed → back to "pending" so the
 *     teacher can approve them in the reopened session. The row id is kept, so
 *     the token dedupKey still prevents a second attendance award.
 *   - student never checked in → row removed, because canCheckIn requires the
 *     absence of a record.
 * Teacher decisions (approvedBy set) and leave requests ("excused") are left
 * alone: reopening a session must not erase a mark somebody made on purpose.
 */
async function clearAutoAbsencesForDate(tx: Prisma.TransactionClient, date: Date, ids: string[]): Promise<{ restored: number; removed: number }> {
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

const sessionSelect = { id: true, sessionDate: true, startedAt: true, endsAt: true, status: true, dailyRoster: true } as const;
type Session = Prisma.AttendanceSessionGetPayload<{ select: typeof sessionSelect }>;

function sessionInfo(session: Session) {
  const { dailyRoster, ...info } = session;
  return info;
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
    await markMissingStudentsAbsent(tx, session.sessionDate, rosterIds(session.dailyRoster));
    return true;
  });
  if (closed) broadcastAttendanceEvent("session_ended", { sessionId: session.id, date: vnDateKey(session.sessionDate) });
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

router.get("/schedule", authenticate, staffOnly, async (_req, res) => {
  try {
    const students = await prisma.user.findMany({
      where: eligibleStudent,
      select: { id: true, fullName: true, nickname: true, attendanceWeekdays: true },
      orderBy: { fullName: "asc" },
    });
    res.json({ students: students.map(({ attendanceWeekdays, ...student }) => ({
      ...student,
      weekdays: readList(attendanceWeekdays).filter(isWeekday),
    })) });
  } catch (error) {
    console.error("attendance schedule error:", error);
    res.status(500).json({ error: "Không tải được lịch học." });
  }
});

router.put("/schedule", authenticate, staffOnly, async (req, res) => {
  const { studentId, weekdays } = req.body ?? {};
  if (typeof studentId !== "string" || !Array.isArray(weekdays) || weekdays.length > 7 || !weekdays.every(isWeekday)) {
    res.status(400).json({ error: "Lịch học không hợp lệ." });
    return;
  }
  try {
    const updated = await prisma.user.updateMany({
      where: { ...eligibleStudent, id: studentId },
      data: { attendanceWeekdays: JSON.stringify([...new Set<number>(weekdays)].sort((a, b) => a - b)) },
    });
    if (!updated.count) {
      res.status(404).json({ error: "Học sinh không có trong danh sách điểm danh." });
      return;
    }
    broadcastAttendanceEvent("schedule_updated");
    res.json({ ok: true });
  } catch (error) {
    console.error("save attendance schedule error:", error);
    res.status(500).json({ error: "Không lưu được lịch học." });
  }
});

// ─── POST /api/attendance/start ───
// Teacher starts an attendance session with countdown (default 30 min)
router.post("/start", authenticate, requireRole("admin", "teacher", "teaching_assistant"), async (req: Request, res: Response) => {
  try {
    await expireExpiredAttendanceSessions();
    const minutes = Number(req.body?.durationMinutes ?? 30);
    if (!Number.isInteger(minutes) || minutes < 1 || minutes > 120) {
      res.status(400).json({ error: "Thời lượng phải từ 1 đến 120 phút." });
      return;
    }
    const opened = await prisma.$transaction(async (tx) => {
      if (await tx.attendanceSession.findFirst({ where: { status: "active" }, select: { id: true } })) return null;
      const now = new Date();
      const sessionDate = startOfVnDay(now);
      const endsAt = new Date(Math.min(now.getTime() + minutes * 60_000, sessionDate.getTime() + DAY_MS));
      const previous = await tx.attendanceSession.findFirst({
        where: { sessionDate, status: "ended" },
        orderBy: { startedAt: "desc" },
        select: { classGroupId: true, dailyRoster: true },
      });
      const ids = previous?.dailyRoster != null ? rosterIds(previous.dailyRoster) : await scheduledStudentIds(tx, sessionDate);
      if (!ids.length) return "empty" as const;
      const dailyRoster = JSON.stringify(ids);
      const classGroupId = previous?.classGroupId ?? await resolveSessionClassGroupId(req.body?.classGroupId, req.user!.userId, tx);
      const session = await tx.attendanceSession.upsert({
        where: { classGroupId_sessionDate: { classGroupId, sessionDate } },
        create: { classGroupId, sessionDate, startedById: req.user!.userId, startedAt: now, endsAt, status: "active", dailyRoster },
        update: { startedById: req.user!.userId, startedAt: now, endsAt, status: "active", dailyRoster },
      });
      const reopened = await clearAutoAbsencesForDate(tx, sessionDate, ids);
      return { session, reopened };
    });
    if (!opened) {
      res.status(409).json({ error: "Đã có phiên điểm danh đang mở." });
      return;
    }
    if (opened === "empty") {
      res.status(409).json({ error: "Chưa có học sinh được xếp lịch hôm nay." });
      return;
    }
    const { session, reopened } = opened;

    broadcastAttendanceEvent("session_started", {
      sessionId: session.id,
      startedAt: session.startedAt.toISOString(),
      endsAt: session.endsAt ? session.endsAt.toISOString() : null,
    });

    res.json({
      ok: true,
      reopened,
      session: {
        id: session.id,
        startedAt: session.startedAt,
        endsAt: session.endsAt,
        status: session.status,
      },
    });
  } catch (err) {
    countDbError("timeout");
    console.error("start session error:", err);
    res.status(500).json({ error: "Failed to start session" });
  }
});

// ─── POST /api/attendance/end ───
// Teacher ends the active session early
router.post("/end", authenticate, requireRole("admin", "teacher", "teaching_assistant"), async (req: Request, res: Response) => {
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
// Public: Get current active session info
router.get("/active-session", authenticate, async (req: Request, res: Response) => {
  try {
    const session = await getActiveSession();

    const isStaff = ["admin", "teacher", "teaching_assistant"].includes(req.user!.role);
    if (!isStaff) {
      const canSeeSession = session && rosterIds(session.dailyRoster).includes(req.user!.userId);
      res.json({ session: canSeeSession ? sessionInfo(session) : null });
      return;
    }
    const today = startOfVnDay(new Date());
    const previous = session ?? await prisma.attendanceSession.findFirst({
      where: { sessionDate: today, status: "ended" },
      orderBy: { startedAt: "desc" },
      select: { dailyRoster: true },
    });
    const rosterCount = session || previous?.dailyRoster != null
      ? rosterIds(previous?.dailyRoster ?? null).length
      : (await scheduledStudentIds(prisma, today)).length;
    res.json({ session: session ? sessionInfo(session) : null, rosterCount, rosterLocked: previous?.dailyRoster != null });
  } catch (err) {
    console.error("active session error:", err);
    res.status(500).json({ error: "Failed to get session" });
  }
});

// ─── GET /api/attendance/sheet?month=YYYY-MM&search= ───
// Public: anyone can view the attendance sheet
router.get("/sheet", authenticate, requireRole("admin", "teacher", "teaching_assistant"), async (req: Request, res: Response) => {
  try {
    const month = query(req, "month") || vnDateKey(new Date()).slice(0, 7);
    const search = query(req, "search") || "";
    const range = monthRange(month);
    if (!range) { res.status(400).json({ error: "Tháng không hợp lệ." }); return; }
    const { startDate, nextMonth, dates } = range;

    const where: any = { role: "student", status: "active", studentRosterExclusions: { none: {} } };
    if (search.trim()) {
      where.OR = [
        { fullName: { contains: search.trim() } },
        { nickname: { contains: search.trim() } },
        { email: { contains: search.trim() } },
      ];
    }

    const students = await prisma.user.findMany({
      where,
      select: { id: true, fullName: true, nickname: true, avatarUrl: true },
      orderBy: { fullName: "asc" },
    });

    const checkIns = await prisma.dailyCheckIn.findMany({
      where: {
        studentId: { in: students.map(s => s.id) },
        date: { gte: startDate, lt: nextMonth },
      },
    });

    const checkInMap = new Map<string, string>();
    for (const c of checkIns) {
      checkInMap.set(`${c.studentId}:${vnDateKey(c.date)}`, c.status);
    }

    const result = students.map(s => ({
      id: s.id,
      fullName: s.fullName,
      nickname: s.nickname,
      avatarUrl: s.avatarUrl,
      days: dates.map(dateKey => ({
        date: dateKey,
        status: checkInMap.get(`${s.id}:${dateKey}`) || null,
      })),
    }));

    const pendingCount = await prisma.dailyCheckIn.count({
      where: { status: "pending", date: { gte: startDate, lt: nextMonth }, student: eligibleStudent },
    });

    res.json({ students: result, pendingCount });
  } catch (err) {
    console.error("attendance sheet error:", err);
    res.status(500).json({ error: "Failed to load attendance sheet" });
  }
});

// Read-only public sheet for parent viewing. Deliberately omits pending counts and controls.
router.get("/public-sheet", async (req: Request, res: Response) => {
  try {
    const month = query(req, "month") || vnDateKey(new Date()).slice(0, 7);
    const range = monthRange(month);
    if (!range) { res.status(400).json({ error: "Tháng không hợp lệ." }); return; }
    const { startDate, nextMonth, dates } = range;
    const students = await prisma.user.findMany({ where: { role: "student", status: "active", studentRosterExclusions: { none: {} } }, select: { id: true, fullName: true }, orderBy: { fullName: "asc" } });
    const checkIns = await prisma.dailyCheckIn.findMany({ where: { studentId: { in: students.map(s => s.id) }, date: { gte: startDate, lt: nextMonth }, status: { not: "pending" } } });
    const map = new Map(checkIns.map(c => [`${c.studentId}:${vnDateKey(c.date)}`, c.status]));
    res.json({ month, dates, students: students.map(s => ({ id: s.id, fullName: s.fullName, days: dates.map(d => ({ date: d, status: map.get(`${s.id}:${d}`) || null })) })) });
  } catch (err) { console.error("public attendance error:", err); res.status(500).json({ error: "Failed to load public attendance" }); }
});

// ─── GET /api/attendance/pending ───
router.get("/pending", authenticate, requireRole("admin", "teacher", "teaching_assistant"), async (req: Request, res: Response) => {
  try {
    const pending = await prisma.dailyCheckIn.findMany({
      where: { status: "pending", student: eligibleStudent },
      include: { student: { select: { id: true, fullName: true, nickname: true, avatarUrl: true } } },
      orderBy: [{ date: "asc" }, { createdAt: "asc" }],
    });

    res.json({
      pending: pending.map(c => ({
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
router.post("/approve", authenticate, requireRole("admin", "teacher", "teaching_assistant"), async (req: Request, res: Response) => {
  try {
    const checkInIds: string[] = Array.isArray(req.body?.checkInIds) ? req.body.checkInIds : [];
    const action = req.body?.action; // "approve" | "reject"

    if (!checkInIds.length || !["approve", "reject"].includes(action)) {
      res.status(400).json({ error: "checkInIds and action required" });
      return;
    }

    if (!checkInIds.every((id) => typeof id === "string")) {
      res.status(400).json({ error: "Yêu cầu duyệt không hợp lệ." });
      return;
    }
    const reviewed = await prisma.$transaction(async (tx) => {
      const records = await tx.dailyCheckIn.findMany({
        where: { id: { in: checkInIds }, status: "pending", student: eligibleStudent },
        select: { id: true, studentId: true, checkInAt: true, date: true },
      });
      for (const record of records) {
        const status = action === "reject" ? "absent" : record.checkInAt ? "present" : "excused";
        await tx.dailyCheckIn.update({
          where: { id: record.id },
          data: { status, approvedBy: req.user!.userId, approvedAt: new Date() },
        });
      }
      return records;
    });
    if (!reviewed.length) {
      res.status(409).json({ error: "Các yêu cầu này đã được xử lý." });
      return;
    }
    if (action === "approve") {
      for (const record of reviewed) {
        if (record.checkInAt) void awardAttendanceTokens(record.studentId, record.id).catch(console.error);
      }
    }
    for (const date of new Set(reviewed.map((record) => vnDateKey(record.date)))) {
      broadcastAttendanceEvent("reviewed", { date, action });
    }
    res.json({ ok: true, reviewedCount: reviewed.length });
  } catch (err) {
    console.error("approve error:", err);
    res.status(500).json({ error: "Failed to approve" });
  }
});

// ─── PUT /api/attendance/override ───
router.put("/override", authenticate, requireRole("admin", "teacher", "teaching_assistant"), async (req: Request, res: Response) => {
  try {
    const { studentId, date, status } = req.body;

    if (typeof studentId !== "string" || typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
      !Number.isFinite(startOfVnDay(date).getTime()) || vnDateKey(startOfVnDay(date)) !== date || date > vnDateKey(new Date()) ||
      !["present", "late", "absent", "excused"].includes(status)) {
      res.status(400).json({ error: "studentId, date, status required" });
      return;
    }

    const student = await prisma.user.findFirst({ where: { ...eligibleStudent, id: studentId }, select: { id: true } });
    if (!student) { res.status(404).json({ error: "Học sinh không có trong danh sách điểm danh." }); return; }

    await prisma.dailyCheckIn.upsert({
      where: { studentId_date: { studentId, date: startOfVnDay(date) } },
      create: {
        studentId,
        date: startOfVnDay(date),
        status,
        approvedBy: req.user!.userId,
        approvedAt: new Date(),
      },
      update: {
        status,
        approvedBy: req.user!.userId,
        approvedAt: new Date(),
      },
    });

    broadcastAttendanceEvent("updated", {
      studentId,
      date: vnDateKey(startOfVnDay(date)),
      status,
      source: "override",
    });

    res.json({ ok: true });
  } catch (err) {
    console.error("override error:", err);
    res.status(500).json({ error: "Failed to override" });
  }
});

// ─── GET /api/attendance/stats?month=YYYY-MM ───
router.get("/stats", authenticate, requireRole("admin", "teacher", "teaching_assistant"), async (req: Request, res: Response) => {
  try {
    const month = query(req, "month") || vnDateKey(new Date()).slice(0, 7);
    const range = monthRange(month);
    if (!range) { res.status(400).json({ error: "Tháng không hợp lệ." }); return; }
    const { startDate, nextMonth } = range;
    const students = await prisma.user.findMany({
      where: { role: "student", status: "active", studentRosterExclusions: { none: {} } },
      select: { id: true, fullName: true, nickname: true },
    });

    const checkIns = await prisma.dailyCheckIn.findMany({
      where: { studentId: { in: students.map(s => s.id) }, date: { gte: startDate, lt: nextMonth } },
      select: { studentId: true, status: true },
    });
    const byStudent = new Map<string, typeof checkIns>();
    for (const checkIn of checkIns) {
      const records = byStudent.get(checkIn.studentId) || [];
      records.push(checkIn);
      byStudent.set(checkIn.studentId, records);
    }

    const stats = students.map(s => {
      const records = byStudent.get(s.id) || [];
      const present = records.filter(c => c.status === "present").length;
      const late = records.filter(c => c.status === "late").length;
      const absent = records.filter(c => c.status === "absent").length;
      const excused = records.filter(c => c.status === "excused").length;
      const total = present + late + absent + excused;
      const rate = total > 0 ? Math.round(((present + late) / total) * 100) : null;
      return { studentId: s.id, fullName: s.fullName, nickname: s.nickname, present, late, absent, excused, total, rate };
    });

    stats.sort((a, b) => (b.rate || 0) - (a.rate || 0));
    const recorded = stats.filter((student) => student.rate !== null);
    const avgRate = recorded.length > 0
      ? Math.round(recorded.reduce((sum, s) => sum + (s.rate ?? 0), 0) / recorded.length)
      : null;

    res.json({ totalStudents: students.length, avgRate, stats });
  } catch (err) {
    console.error("stats error:", err);
    res.status(500).json({ error: "Failed to load stats" });
  }
});

// ─── GET /api/attendance/my-status ───
router.get("/my-status", authenticate, async (req: Request, res: Response) => {
  try {
    const activeSession = await getActiveSession();
    const date = activeSession?.sessionDate ?? startOfVnDay(new Date());
    const [session, checkIn, student] = await Promise.all([
      activeSession ?? prisma.attendanceSession.findFirst({ where: { sessionDate: date }, orderBy: { startedAt: "desc" }, select: sessionSelect }),
      prisma.dailyCheckIn.findUnique({ where: { studentId_date: { studentId: req.user!.userId, date } } }),
      prisma.user.findFirst({ where: { ...eligibleStudent, id: req.user!.userId }, select: { attendanceWeekdays: true } }),
    ]);
    const inRoster = Boolean(student && session && rosterIds(session.dailyRoster).includes(req.user!.userId));
    const scheduledToday = Boolean(student && (session?.dailyRoster != null
      ? inRoster
      : readList(student.attendanceWeekdays).includes(weekdayOf(date))));
    const canSubmit = Boolean(activeSession && inRoster && !checkIn);
    res.json({
      session: session && (inRoster || checkIn) ? sessionInfo(session) : null,
      checkIn: checkIn ? { status: checkIn.status, checkInAt: checkIn.checkInAt, note: checkIn.note } : null,
      scheduledToday,
      canCheckIn: canSubmit,
      canRequestLeave: canSubmit,
    });
  } catch (err) {
    console.error("my-status error:", err);
    res.status(500).json({ error: "Failed to load status" });
  }
});

async function submitAttendance(req: Request, res: Response, note: string | null) {
  try {
    const studentId = req.user!.userId;
    const checkIn = await prisma.$transaction(async (tx) => {
      const session = await tx.attendanceSession.findFirst({
        where: { status: "active", endsAt: { gt: new Date() } }, select: sessionSelect,
      });
      if (!session) return null;
      if (!rosterIds(session.dailyRoster).includes(studentId)) return "ineligible" as const;
      const eligible = await tx.user.findFirst({ where: { ...eligibleStudent, id: studentId }, select: { id: true } });
      if (!eligible) return "ineligible" as const;
      return tx.dailyCheckIn.create({
        data: { studentId, date: session.sessionDate, status: "pending", checkInAt: note ? null : new Date(), note },
      });
    });
    if (!checkIn) { res.status(409).json({ error: "Phiên điểm danh đã đóng." }); return; }
    if (checkIn === "ineligible") { res.status(403).json({ error: "Bạn không có trong danh sách của buổi học này." }); return; }
    broadcastAttendanceEvent("updated", { date: vnDateKey(checkIn.date), studentId, status: checkIn.status, source: note ? "leave_request" : "check_in" });
    res.json({ ok: true, checkInAt: checkIn.checkInAt, status: checkIn.status });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      res.status(409).json({ error: "Bạn đã gửi điểm danh hoặc đơn xin nghỉ cho buổi này." });
      return;
    }
    console.error("attendance submission error:", err);
    res.status(500).json({ error: "Không gửi được yêu cầu." });
  }
}

router.post("/check-in", authenticate, requireRole("student"), (req, res) => submitAttendance(req, res, null));

router.post("/request-leave", authenticate, requireRole("student"), (req, res) => {
  const reason = typeof req.body?.reason === "string" ? req.body.reason.trim() : "";
  if (!reason || reason.length > 500) {
    res.status(400).json({ error: "Nhập lý do nghỉ từ 1 đến 500 ký tự." });
    return;
  }
  return submitAttendance(req, res, reason);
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

    const days = dayKeys.map(key => ({ date: key, status: checkInMap.get(key) || null }));

    const present = checkIns.filter(c => c.status === "present").length;
    const late = checkIns.filter(c => c.status === "late").length;
    const absent = checkIns.filter(c => c.status === "absent").length;
    const excused = checkIns.filter(c => c.status === "excused").length;
    const total = present + late + absent + excused;
    const rate = total > 0 ? Math.round(((present + late) / total) * 100) : null;

    res.json({ days, stats: { present, late, absent, excused, rate } });
  } catch (err) {
    console.error("my-history error:", err);
    res.status(500).json({ error: "Failed to load history" });
  }
});

export default router;
