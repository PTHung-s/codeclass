import { vnDayKey } from "./vnTime";

export const FINALIZED_ATTENDANCE_STATUSES = ["present", "late", "absent", "excused"] as const;
export type FinalizedAttendanceStatus = (typeof FINALIZED_ATTENDANCE_STATUSES)[number];

const LEGACY_STATUS_PRIORITY: readonly string[] = ["present", "late", "excused", "absent"];

export function isAttendanceWeekday(day: unknown): day is number {
  return typeof day === "number" && Number.isInteger(day) && day >= 1 && day <= 7;
}

export function readJsonList(value: string | null | undefined): unknown[] {
  if (!value) return [];
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function parseWeekdays(value: string | null | undefined): number[] {
  return [...new Set(readJsonList(value).filter(isAttendanceWeekday))].sort((a, b) => a - b);
}

export function parseRosterIds(value: string | null | undefined): string[] {
  return [...new Set(readJsonList(value).filter((id): id is string => typeof id === "string" && id.length > 0))];
}

export interface MergedAttendanceEntry {
  dayKey: string;
  date: Date;
  status: FinalizedAttendanceStatus;
  note: string | null;
  courseTitle: string | null;
  source: "daily" | "legacy";
}

function isFinalizedStatus(status: string): status is FinalizedAttendanceStatus {
  return (FINALIZED_ATTENDANCE_STATUSES as readonly string[]).includes(status);
}

/**
 * Merge legacy `AttendanceRecord` rows with current `DailyCheckIn` rows keyed by
 * Vietnam calendar day. Current `DailyCheckIn` always wins over legacy records
 * for the same day; when multiple legacy rows share a day, the best attendance
 * status wins (`present` > `late` > `excused` > `absent`).
 */
export function mergeAttendanceRecords(
  legacyRows: Array<{ date: Date; status: string; note?: string | null; courseTitle?: string | null }>,
  dailyRows: Array<{ date: Date; status: string; note?: string | null }>,
): MergedAttendanceEntry[] {
  const byDay = new Map<string, MergedAttendanceEntry>();

  for (const row of legacyRows) {
    if (!isFinalizedStatus(row.status)) continue;
    const dayKey = vnDayKey(row.date);
    const existing = byDay.get(dayKey);
    if (!existing || LEGACY_STATUS_PRIORITY.indexOf(row.status) < LEGACY_STATUS_PRIORITY.indexOf(existing.status)) {
      byDay.set(dayKey, {
        dayKey,
        date: row.date,
        status: row.status,
        note: row.note ?? null,
        courseTitle: row.courseTitle ?? null,
        source: "legacy",
      });
    }
  }

  for (const row of dailyRows) {
    if (!isFinalizedStatus(row.status)) continue;
    const dayKey = vnDayKey(row.date);
    byDay.set(dayKey, {
      dayKey,
      date: row.date,
      status: row.status,
      note: row.note ?? null,
      courseTitle: null,
      source: "daily",
    });
  }

  return [...byDay.values()].sort((a, b) => b.dayKey.localeCompare(a.dayKey));
}

export interface AttendanceSummary {
  held: number;
  present: number;
  late: number;
  absent: number;
  excused: number;
  attended: number;
  /** Sessions counted in the rate denominator (excludes approved `excused` absences). */
  counted: number;
  /** Percentage of `attended / counted`, or `null` when `counted === 0`. */
  rate: number | null;
}

export function summarizeAttendance(statuses: Iterable<string>): AttendanceSummary {
  let present = 0;
  let late = 0;
  let absent = 0;
  let excused = 0;

  for (const status of statuses) {
    if (status === "present") present++;
    else if (status === "late") late++;
    else if (status === "absent") absent++;
    else if (status === "excused") excused++;
  }

  const held = present + late + absent + excused;
  const attended = present + late;
  const counted = attended + absent;
  const rate = counted > 0 ? Math.round((attended / counted) * 100) : null;

  return { held, present, late, absent, excused, attended, counted, rate };
}

/** Sort attendance stats highest rate first; keep `null` (no counted sessions) strictly below `0%`. */
export function sortAttendanceStats<T extends { rate: number | null; fullName: string }>(stats: T[]): T[] {
  return stats.sort((a, b) => {
    const rateDiff = (b.rate ?? -1) - (a.rate ?? -1);
    if (rateDiff !== 0) return rateDiff;
    return a.fullName.localeCompare(b.fullName, "vi");
  });
}

/** Merge active class-group weekday schedules for one student (1=Mon..7=Sun). */
export function mergeGroupWeekdays(groupScheduleWeekdays: Iterable<string | null | undefined>): number[] {
  const days = new Set<number>();
  for (const raw of groupScheduleWeekdays) {
    for (const day of parseWeekdays(raw)) days.add(day);
  }
  return [...days].sort((a, b) => a - b);
}
