import { useQuery } from "@tanstack/react-query";
import { useAuthContext } from "../contexts/AuthContext";
import api from "../lib/api";

export type ProgressVerdict =
  | "AC"
  | "PARTIAL"
  | "WA"
  | "TLE"
  | "MLE"
  | "RE"
  | "CE"
  | "JUDGING"
  | "SUBMITTED";

export interface ProblemProgressStatus {
  status: "solved" | "judging" | "attempted";
  attempts: number;
  lastVerdict: ProgressVerdict;
  lastPassedTests: number | null;
  lastTotalTests: number | null;
  bestPassedTests: number | null;
  bestTotalTests: number | null;
  bestPercent: number | null;
  lastLanguage: string | null;
  lastSubmittedAt: string;
  firstSolvedAt: string | null;
}

export type ProblemStatusMap = Record<string, ProblemProgressStatus>;

export const EMPTY_STATUS_MAP: ProblemStatusMap = {};

export function useProblemStatuses(enabled = true) {
  const { user } = useAuthContext();
  return useQuery({
    queryKey: ["problemProgress", "statuses", user?.id],
    queryFn: () =>
      api
        .get<{ statuses: ProblemStatusMap }>("/problems/progress/statuses")
        .then(({ data }) => data.statuses ?? {}),
    enabled: Boolean(user) && enabled,
    staleTime: 0,
  });
}

export function formatProblemStatusBadge(entry?: ProblemProgressStatus): {
  label: string;
  shortLabel: string;
  tone: "solved" | "judging" | "partial" | "failed";
  title: string;
} | null {
  if (!entry) return null;

  const bestRatio =
    entry.bestPassedTests !== null && entry.bestTotalTests !== null && entry.bestTotalTests > 0
      ? `${entry.bestPassedTests}/${entry.bestTotalTests}`
      : null;
  const lastRatio =
    entry.lastPassedTests !== null && entry.lastTotalTests !== null && entry.lastTotalTests > 0
      ? `${entry.lastPassedTests}/${entry.lastTotalTests}`
      : null;

  if (entry.status === "solved") {
    return {
      label: "Hoàn thành",
      shortLabel: "Đạt",
      tone: "solved",
      title: `Đã hoàn thành (AC) · ${entry.attempts} lần nộp${entry.lastLanguage ? ` · ${entry.lastLanguage.toUpperCase()}` : ""}`,
    };
  }

  if (entry.status === "judging") {
    return {
      label: "Đang chấm…",
      shortLabel: "Đang chấm",
      tone: "judging",
      title: `Đang chấm bài nộp lần ${entry.attempts}`,
    };
  }

  const verdictText: Record<ProgressVerdict, string> = {
    AC: "Đạt",
    PARTIAL: bestRatio ? `Đúng ${bestRatio}` : "Đang làm",
    WA: lastRatio && entry.lastPassedTests ? `Sai · ${lastRatio}` : "Chưa đạt",
    TLE: "Quá thời gian",
    MLE: "Quá bộ nhớ",
    RE: "Lỗi chạy",
    CE: "Lỗi biên dịch",
    JUDGING: "Đang chấm",
    SUBMITTED: "Đã nộp",
  };

  const verdictShort: Record<ProgressVerdict, string> = {
    AC: "AC",
    PARTIAL: bestRatio ?? `${entry.bestPercent ?? 0}%`,
    WA: bestRatio && (entry.bestPassedTests ?? 0) > 0 ? bestRatio : "WA",
    TLE: "TLE",
    MLE: "MLE",
    RE: "RE",
    CE: "CE",
    JUDGING: "…",
    SUBMITTED: "Đã nộp",
  };

  const hasPartial = (entry.bestPassedTests ?? 0) > 0;
  const displayLabel =
    entry.lastVerdict === "WA" && hasPartial && bestRatio
      ? `Đúng ${bestRatio}`
      : verdictText[entry.lastVerdict];

  return {
    label: displayLabel,
    shortLabel: verdictShort[entry.lastVerdict],
    tone: hasPartial ? "partial" : "failed",
    title: [
      `Trạng thái gần nhất: ${entry.lastVerdict}`,
      bestRatio ? `Cao nhất: ${bestRatio} test (${entry.bestPercent ?? 0}%)` : null,
      `${entry.attempts} lần nộp`,
    ]
      .filter(Boolean)
      .join(" · "),
  };
}

function openedPapersKey(userId?: string | null) {
  return `codeclass:papers-opened:v1:${userId || "anon"}`;
}

export function readOpenedPapers(userId?: string | null): Set<string> {
  if (!userId) return new Set();
  try {
    const raw = localStorage.getItem(openedPapersKey(userId));
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.filter((v) => typeof v === "string")) : new Set();
  } catch {
    return new Set();
  }
}

export function markPaperOpened(userId: string | null | undefined, paperKey: string): void {
  if (!userId || !paperKey) return;
  try {
    const set = readOpenedPapers(userId);
    if (set.has(paperKey)) return;
    set.add(paperKey);
    const trimmed = Array.from(set).slice(-300);
    localStorage.setItem(openedPapersKey(userId), JSON.stringify(trimmed));
  } catch {
    // ignore storage errors
  }
}
