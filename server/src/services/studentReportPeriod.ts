import { vnDayKey, vnParts, vnStartOfMonth, vnStartOfNextWeek, vnStartOfWeek } from "../utils/vnTime";

export const REPORT_PERIODS = ["week", "month", "overall"] as const;
export type ReportPeriod = typeof REPORT_PERIODS[number];

export function studentReportPeriod(period: ReportPeriod, anchor?: string, now = new Date()) {
  const today = vnDayKey(now);
  if (period === "overall") {
    return { period, key: "overall", from: null, until: now, startDay: null, endDay: today, previousAnchor: null, nextAnchor: null };
  }

  const day = anchor ?? today;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || day < "1900-01-01" || day > today) return null;
  const reference = new Date(`${day}T12:00:00+07:00`);
  if (!Number.isFinite(reference.getTime()) || vnDayKey(reference) !== day) return null;
  const from = period === "week" ? vnStartOfWeek(reference) : vnStartOfMonth(reference);
  const { year, month } = vnParts(reference);
  const end = period === "week" ? vnStartOfNextWeek(reference) : vnStartOfMonth(new Date(Date.UTC(year, month, 1, 12)));
  const key = vnDayKey(from);

  return {
    period,
    key,
    from,
    until: new Date(Math.min(end.getTime(), now.getTime())),
    startDay: key,
    endDay: vnDayKey(new Date(end.getTime() - 1)),
    previousAnchor: vnDayKey(new Date(from.getTime() - 1)),
    nextAnchor: end <= now ? vnDayKey(end) : null,
  };
}
