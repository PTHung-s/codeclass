import prisma from "../utils/prisma";
import { getLevelInfo } from "../utils/xp";
import { getStreakHistory, getStreakOverview } from "../utils/xpLedger";
import { mergeAttendanceRecords, summarizeAttendance } from "../utils/attendanceSummary";
import { vnDayKey } from "../utils/vnTime";
import { getStudentRankSummary } from "./achievementsService";

export type JourneyPeriod = "all" | "30d" | "90d" | "year";
export type SubmissionVerdict = "ac" | "wa" | "re" | "tle" | "ce" | "mle";
export type JourneyRiskLevel = "on_track" | "watch" | "at_risk" | "inactive";

export interface JourneyPillars {
  attendance: number;
  solving: number;
  discipline: number;
  focus: number;
  authenticity: number;
  mastery: number;
}

export interface VerdictBreakdown {
  ac: number;
  wa: number;
  re: number;
  tle: number;
  ce: number;
  mle: number;
  total: number;
}

export interface AuthorshipBreakdown {
  total: number;
  authentic: number;
  watch: number;
  suspectedCopy: number;
  suspectedAi: number;
  cleanRate: number;
  authenticityScore: number;
}

export interface CoderPersona {
  key:
    | "night_owl"
    | "perfectionist_sniper"
    | "unstoppable_grinder"
    | "comeback_fighter"
    | "arena_gladiator"
    | "lucky_collector"
    | "steady_scholar"
    | "fresh_explorer";
  title: string;
  subtitle: string;
  tagline: string;
  accent: string;
  mochiExpr: "idle" | "happy" | "excited" | "coding" | "dance" | "wave" | "thinking" | "love";
}

export interface JourneyTrophy {
  id: string;
  icon: string;
  category: "coding" | "streak" | "learning" | "rank" | "arena" | "gacha" | "exam";
  title: string;
  metricLabel: string;
  detail: string;
  rarity: "common" | "rare" | "epic" | "legendary" | "mythic";
}

export interface JourneyReflection {
  id: string;
  icon: string;
  severity: "high" | "medium" | "info";
  title: string;
  metricLabel: string;
  detail: string;
  advice: string;
}

export interface JourneyMilestone {
  date: string;
  kind: "joined" | "first_ac" | "badge" | "exam" | "gacha" | "arena" | "lesson";
  title: string;
  detail: string;
  tone: "good" | "milestone" | "challenge";
}

export interface StudentJourneyPayload {
  period: JourneyPeriod;
  generatedAt: string;
  profile: {
    id: string;
    fullName: string;
    nickname: string | null;
    avatarUrl: string | null;
    joinedAt: string;
    daysOnPlatform: number;
    xp: number;
    level: number;
    nextLevelXp: number;
    levelProgress: number;
    tokens: number;
    gems: number;
    selectedMascot: string;
    selectedFrame: string;
    unlockedMascotsCount: number;
    unlockedFramesCount: number;
    mascotAffection: number;
    rankTier: number;
    rankTitle: string;
    classRank: number | null;
    totalClassStudents: number;
    classPercentile: number | null;
    worldPercentile: number | null;
  };
  persona: CoderPersona & {
    peakHour: number | null;
    peakHourLabel: string;
  };
  highlights: {
    activeDays: number;
    totalActiveMinutes: number;
    totalActiveHours: number;
    currentStreak: number;
    longestStreak: number;
    shieldsUsed: number;
    rescuedDays: number;
    streakBreaks: number;
    lessonsCompleted: number;
    problemsSolved: number;
    totalSubmissions: number;
    acRate: number;
    firstTryAcCount: number;
    firstTryAcRate: number;
    totalLinesOfCode: number;
    preferredLanguage: "cpp" | "python" | "balanced";
    cppSubmissions: number;
    pythonSubmissions: number;
    quizzesTaken: number;
    quizzesPassed: number;
    avgQuizPct: number;
    perfectQuizCount: number;
    adaptivePassed: number;
    examsTaken: number;
    bestExamPct: number | null;
    examViolationsCount: number;
    arenaMatches: number;
    arenaWins: number;
    duelMatches: number;
    duelWins: number;
    duelTabOuts: number;
    totalTabOuts: number;
    avgTabOutsPerSession: number;
    badgesUnlocked: number;
    gachaPulls: number;
    mythicPulls: number;
    legendaryPulls: number;
    tokensEarned: number;
    tokensSpent: number;
    xpEarned: number;
    dailyPlansCompleted: number;
    dailyItemsCompleted: number;
    dailyItemsSkipped: number;
    dailyItemsTotal: number;
    dailyPlanRate: number;
    attendanceRate: number | null;
    attendancePresent: number;
    attendanceLate: number;
    attendanceAbsent: number;
    attendanceExcused: number;
    challengeAttempts: number;
    challengePassed: number;
    codeLabSnippets: number;
    videosCompleted: number;
    islandLevel: number;
    islandCoins: number;
  };
  verdictBreakdown: VerdictBreakdown;
  bossProblem: {
    problemId: string;
    title: string;
    difficulty: string;
    attempts: number;
    failedAttempts: number;
    solved: boolean;
  } | null;
  goodAchievements: JourneyTrophy[];
  honestReflections: JourneyReflection[];
  skillsSnapshot: {
    strongest: Array<{ skillId: string; name: string; topic: string; value: number; trend: string }>;
    weakest: Array<{ skillId: string; name: string; topic: string; value: number; trend: string }>;
    masteredCount: number;
    inProgressCount: number;
    avgMastery: number;
  };
  activityPatterns: {
    byHour: number[];
    byMonth: Array<{
      month: string;
      label: string;
      xp: number;
      submissions: number;
      acCount: number;
      lessons: number;
      quizzes: number;
      activeMinutes: number;
    }>;
    bestDay: { date: string; xp: number; submissions: number } | null;
    milestones: JourneyMilestone[];
  };
  gachaSummary: {
    totalPulls: number;
    tokensSpent: number;
    byRarity: { common: number; rare: number; epic: number; legendary: number; mythic: number };
    rarestItemName: string | null;
    rarestRarity: string | null;
    luckyPct: number;
  };
  authorshipSummary: AuthorshipBreakdown & {
    flaggedItems: Array<{
      problemTitle: string;
      verdict: "suspected_copy" | "suspected_ai";
      suspicionScore: number;
      peerSimilarity: number | null;
      reason: string;
      submittedAt: string;
    }>;
  };
  examViolationTypes: Array<{ type: string; count: number }>;
  pillars: JourneyPillars;
  balancedScore: number;
  nextGoal: string;
}

export interface TeacherStudentJourneyRow {
  id: string;
  fullName: string;
  nickname: string | null;
  avatarUrl: string | null;
  selectedMascot: string;
  classGroupNames: string[];
  joinedAt: string;
  activeDays: number;
  activeHours: number;
  currentStreak: number;
  longestStreak: number;
  problemsSolved: number;
  totalSubmissions: number;
  acRate: number;
  firstTryAcRate: number;
  lessonsCompleted: number;
  quizzesTaken: number;
  avgQuizPct: number;
  attendanceRate: number | null;
  lateCount: number;
  absentCount: number;
  dailyPlanRate: number;
  avgMastery: number;
  authenticityScore: number;
  flaggedCount: number;
  tabOutsPerSession: number;
  examViolations: number;
  arenaWins: number;
  duelWins: number;
  gachaPulls: number;
  badgesCount: number;
  xp: number;
  level: number;
  rankTier: number;
  rankTitle: string;
  personaKey: CoderPersona["key"];
  personaTitle: string;
  balancedScore: number;
  pillars: JourneyPillars;
  riskLevel: JourneyRiskLevel;
  riskReasons: string[];
}

export interface TeacherJourneyOverviewPayload {
  period: JourneyPeriod;
  generatedAt: string;
  filters: {
    classGroups: Array<{ id: string; name: string; memberCount: number }>;
    courses: Array<{ id: string; title: string; memberCount: number }>;
  };
  cohortKpis: {
    totalStudents: number;
    activeStudents: number;
    activeRate: number;
    totalActiveHours: number;
    avgHoursPerStudent: number;
    totalSubmissions: number;
    totalAc: number;
    classAcRate: number;
    avgFirstTryAcRate: number;
    totalLessonsCompleted: number;
    avgLessonsPerStudent: number;
    totalQuizzes: number;
    classQuizPassRate: number;
    avgQuizScorePct: number;
    avgMasteryPct: number;
    avgStreak: number;
    maxStreak: number;
    streakRetentionRate: number;
    classAttendanceRate: number | null;
    attendanceBreakdown: { present: number; late: number; absent: number; excused: number };
    dailyPlanCompletionRate: number;
    dailyItemsCompleted: number;
    dailyItemsTotal: number;
    authorshipBreakdown: AuthorshipBreakdown;
    totalExamViolations: number;
    avgTabOutsPerSession: number;
    totalArenaMatches: number;
    totalDuelMatches: number;
    totalGachaPulls: number;
    totalBadges: number;
  };
  verdictBreakdown: VerdictBreakdown;
  archetypeDistribution: Array<{
    key: CoderPersona["key"];
    label: string;
    count: number;
    pct: number;
    accent: string;
  }>;
  masteryBands: Array<{
    label: string;
    min: number;
    max: number;
    count: number;
    pct: number;
    color: string;
  }>;
  monthlyTrend: Array<{
    month: string;
    label: string;
    activeStudents: number;
    submissions: number;
    acCount: number;
    acRate: number;
    lessons: number;
    quizzes: number;
    activeHours: number;
  }>;
  classHighlights: {
    topPerformers: TeacherStudentJourneyRow[];
    mostImproved: TeacherStudentJourneyRow[];
    mostConsistent: TeacherStudentJourneyRow[];
    needsAttention: TeacherStudentJourneyRow[];
    hardestProblems: Array<{
      problemId: string;
      title: string;
      difficulty: string;
      totalSubmissions: number;
      uniqueStudents: number;
      acCount: number;
      acRate: number;
    }>;
    weakestSkills: Array<{ skillId: string; name: string; topic: string; avgMastery: number; studentCount: number }>;
    strongestSkills: Array<{ skillId: string; name: string; topic: string; avgMastery: number; studentCount: number }>;
    examViolationTypes: Array<{ type: string; count: number; pct: number }>;
  };
  classAveragePillars: JourneyPillars;
  students: TeacherStudentJourneyRow[];
}

const VALID_PERIODS = new Set<JourneyPeriod>(["all", "30d", "90d", "year"]);
const RARITY_ORDER: Record<string, number> = { common: 1, rare: 2, epic: 3, legendary: 4, mythic: 5 };
const VERDICT_LABELS: Record<Exclude<SubmissionVerdict, "ac">, { label: string; advice: string }> = {
  wa: {
    label: "Sai kết quả (WA)",
    advice: "Đọc kỹ ràng buộc, tự tạo 2–3 test biên (n=0, n=1, số âm, trùng nhau) trước khi nộp.",
  },
  re: {
    label: "Lỗi chạy (RE)",
    advice: "Kiểm tra tràn chỉ số mảng, chia cho 0, ép kiểu hoặc đệ quy quá sâu.",
  },
  tle: {
    label: "Quá thời gian (TLE)",
    advice: "Đánh giá độ phức tạp Big-O từ giới hạn N trước khi code; tránh vòng lặp lồng thừa.",
  },
  ce: {
    label: "Lỗi biên dịch (CE)",
    advice: "Chạy thử test mẫu cục bộ và rà kỹ dấu chấm phẩy, ngoặc và kiểu biến trước khi nộp.",
  },
  mle: {
    label: "Quá bộ nhớ (MLE)",
    advice: "Kiểm tra kích thước mảng toàn cục/DP và giải phóng cấu trúc không cần thiết.",
  },
};

export function normalizeJourneyPeriod(raw?: string | null): JourneyPeriod {
  if (raw && VALID_PERIODS.has(raw as JourneyPeriod)) return raw as JourneyPeriod;
  return "all";
}

function clamp(n: number, min = 0, max = 100): number {
  if (!Number.isFinite(n)) return min;
  return Math.max(min, Math.min(max, Math.round(n)));
}

function safePct(num: number, den: number): number {
  if (!den || den <= 0 || !Number.isFinite(num)) return 0;
  return Math.round((num / den) * 100);
}

function parseJsonStringArray(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

function vnHourOf(date: Date): number {
  const vnMs = date.getTime() + 7 * 3600 * 1000;
  return new Date(vnMs).getUTCHours();
}

function vnMonthKey(date: Date): string {
  const vnMs = date.getTime() + 7 * 3600 * 1000;
  const d = new Date(vnMs);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

function formatMonthLabel(monthKey: string): string {
  const [y, m] = monthKey.split("-");
  if (!y || !m) return monthKey;
  return `T${Number(m)}/${y.slice(-2)}`;
}

function monthBucketsLastN(now: Date, count = 6): string[] {
  const vnNow = new Date(now.getTime() + 7 * 3600 * 1000);
  const year = vnNow.getUTCFullYear();
  const month = vnNow.getUTCMonth();
  const out: string[] = [];
  for (let i = count - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(year, month - i, 1));
    out.push(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`);
  }
  return out;
}

/**
 * Resolve the UTC Date boundary corresponding to a Vietnam (UTC+7) period window.
 */
export function resolvePeriodStart(period: JourneyPeriod, now: Date = new Date()): Date | null {
  if (period === "all") return null;
  if (period === "30d") return new Date(now.getTime() - 30 * 24 * 3600 * 1000);
  if (period === "90d") return new Date(now.getTime() - 90 * 24 * 3600 * 1000);
  // Start of current calendar year in Vietnam UTC+7
  const vnNow = new Date(now.getTime() + 7 * 3600 * 1000);
  const vnYear = vnNow.getUTCFullYear();
  return new Date(Date.UTC(vnYear, 0, 1, -7, 0, 0, 0));
}

/**
 * Classify a ProblemSubmission verdict using `passed` + `note` text.
 */
export function classifySubmissionVerdict(passed: boolean, note?: string | null): SubmissionVerdict {
  if (passed) return "ac";
  const text = (note || "").toLowerCase();
  if (/time limit|\btle\b|quá thời gian/.test(text)) return "tle";
  if (/memory limit|\bmle\b|quá bộ nhớ/.test(text)) return "mle";
  if (/compile|biên dịch|syntaxerror|syntax error/.test(text)) return "ce";
  if (/runtime error|lỗi chạy code|segmentation|zerodivision|traceback|exception/.test(text)) return "re";
  return "wa";
}

export interface PillarComputeInput {
  attendanceRate: number | null;
  acRate: number;
  problemsSolved: number;
  totalSubmissions: number;
  dailyPlanRate: number;
  dailyItemsTotal: number;
  longestStreak: number;
  avgTabOutsPerSession: number;
  examViolations: number;
  hasSessions: boolean;
  authenticityScore: number;
  hasAuthorshipAudits: boolean;
  avgMastery: number;
  hasSkills: boolean;
}

/**
 * Compute 6 normalized (0..100) student journey pillars and weighted balancedScore.
 */
export function computeJourneyPillars(input: PillarComputeInput): {
  pillars: JourneyPillars;
  balancedScore: number;
} {
  const attendance = input.attendanceRate !== null ? clamp(input.attendanceRate) : 0;

  // Blend AC efficiency (55%) with volume credit (45%, capped at 60 solved problems).
  const volumeScore = Math.min(100, (input.problemsSolved / 60) * 100);
  const solving =
    input.totalSubmissions > 0
      ? clamp(input.acRate * 0.55 + volumeScore * 0.45)
      : input.problemsSolved > 0
        ? clamp(volumeScore)
        : 0;

  // Discipline blends daily roadmap completion (60%) with streak endurance (40%, capped at 30 days).
  const streakScore = Math.min(100, (input.longestStreak / 30) * 100);
  const discipline =
    input.dailyItemsTotal > 0
      ? clamp(input.dailyPlanRate * 0.6 + streakScore * 0.4)
      : clamp(streakScore * 0.85);

  // Focus starts at 100 when sessions exist and penalizes excessive tab-outs & exam violations.
  const tabPenalty = Math.min(70, Math.max(0, input.avgTabOutsPerSession) * 9);
  const examPenalty = Math.min(50, Math.max(0, input.examViolations) * 8);
  const focus =
    input.hasSessions || input.examViolations > 0
      ? clamp(100 - tabPenalty - examPenalty)
      : input.totalSubmissions > 0 || input.problemsSolved > 0
        ? 75
        : 0;

  const authenticity = input.hasAuthorshipAudits
    ? clamp(input.authenticityScore)
    : input.problemsSolved > 0
      ? 85
      : 0;

  const mastery = input.hasSkills ? clamp(input.avgMastery) : 0;

  const pillars: JourneyPillars = {
    attendance,
    solving,
    discipline,
    focus,
    authenticity,
    mastery,
  };

  // Weighted average over active dimensions (never NaN for brand-new students).
  const weighted: Array<[number, number, boolean]> = [
    [attendance, 0.16, input.attendanceRate !== null],
    [solving, 0.24, input.totalSubmissions > 0 || input.problemsSolved > 0],
    [discipline, 0.18, input.dailyItemsTotal > 0 || input.longestStreak > 0],
    [focus, 0.12, input.hasSessions || input.examViolations > 0],
    [authenticity, 0.14, input.hasAuthorshipAudits],
    [mastery, 0.16, input.hasSkills],
  ];
  let sum = 0;
  let weight = 0;
  for (const [val, w, active] of weighted) {
    if (active) {
      sum += val * w;
      weight += w;
    }
  }
  const balancedScore = weight > 0 ? clamp(sum / weight) : 0;
  return { pillars, balancedScore };
}

export interface PersonaInput {
  totalSubmissions: number;
  problemsSolved: number;
  acRate: number;
  firstTryAcRate: number;
  lessonsCompleted: number;
  longestStreak: number;
  activeDays: number;
  peakHour: number | null;
  failedAttempts: number;
  bossSolved: boolean;
  arenaMatches: number;
  duelMatches: number;
  arenaWins: number;
  duelWins: number;
  gachaPulls: number;
  mythicPulls: number;
  legendaryPulls: number;
  attendanceRate: number | null;
}

/**
 * Determine the student's memorable game-like coder archetype.
 */
export function classifyCoderPersona(stats: PersonaInput): CoderPersona {
  if (stats.totalSubmissions === 0 && stats.lessonsCompleted === 0 && stats.activeDays <= 1) {
    return {
      key: "fresh_explorer",
      title: "Nhà Thám Hiểm Mới",
      subtitle: "Hành trình CodeClass vừa mở màn",
      tagline: "Mỗi dòng code đầu tiên đều là viên gạch đặt nền cho hành trình lớn!",
      accent: "sky",
      mochiExpr: "wave",
    };
  }
  if (stats.problemsSolved >= 8 && (stats.firstTryAcRate >= 72 || stats.acRate >= 85)) {
    return {
      key: "perfectionist_sniper",
      title: "Xạ Thủ Chuẩn Xác",
      subtitle: "Bắn đâu trúng đó, ít nộp sai",
      tagline: "Suy nghĩ kỹ trước khi gõ phím — tỷ lệ AC khiến cả lớp ngưỡng mộ!",
      accent: "emerald",
      mochiExpr: "coding",
    };
  }
  if (stats.arenaMatches + stats.duelMatches >= 6 && stats.arenaWins + stats.duelWins >= 2) {
    return {
      key: "arena_gladiator",
      title: "Chiến Binh Đấu Trường",
      subtitle: "Bùng nổ dưới áp lực thời gian",
      tagline: "Đấu trường Debug & Code Duel luôn nóng lên mỗi khi bạn xuất hiện!",
      accent: "orange",
      mochiExpr: "excited",
    };
  }
  if (stats.longestStreak >= 14 || stats.problemsSolved >= 35) {
    return {
      key: "unstoppable_grinder",
      title: "Chiến Thần Bền Bỉ",
      subtitle: "Kỷ luật thép & chuỗi ngày ấn tượng",
      tagline: "Không gì ngăn nổi người code đều đặn mỗi ngày!",
      accent: "amber",
      mochiExpr: "happy",
    };
  }
  if (stats.bossSolved && stats.failedAttempts >= 8) {
    return {
      key: "comeback_fighter",
      title: "Chiến Binh Lội Ngược Dòng",
      subtitle: "Sai càng nhiều, sửa càng mạnh",
      tagline: "Rơi vào WA/RE bao lần vẫn đứng dậy đánh bại bài Boss đến cùng!",
      accent: "rose",
      mochiExpr: "excited",
    };
  }
  if (stats.peakHour !== null && (stats.peakHour >= 22 || stats.peakHour <= 4) && stats.totalSubmissions >= 5) {
    return {
      key: "night_owl",
      title: "Cú Đêm Lập Trình",
      subtitle: "Càng khuya bug càng dễ chịu thua",
      tagline: "Khi cả thế giới đi ngủ, code của bạn mới thực sự thăng hoa!",
      accent: "indigo",
      mochiExpr: "thinking",
    };
  }
  if (stats.mythicPulls > 0 || (stats.gachaPulls >= 25 && stats.legendaryPulls >= 2)) {
    return {
      key: "lucky_collector",
      title: "Nhà Sưu Tầm May Mắn",
      subtitle: "Nhân phẩm rực sáng tại Gacha",
      tagline: "Vừa chăm chỉ học code vừa sở hữu bộ sưu tập khiến bạn bè ghen tị!",
      accent: "violet",
      mochiExpr: "dance",
    };
  }
  return {
    key: "steady_scholar",
    title: "Học Giả Điềm Tĩnh",
    subtitle: "Vững chắc từng bước trên lộ trình",
    tagline: "Kết hợp đều đặn giữa bài học, luyện tập và điểm danh mỗi tuần!",
    accent: "teal",
    mochiExpr: "happy",
  };
}

function parseMisconceptions(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((item) => {
        if (typeof item === "string") return item;
        if (item && typeof item === "object") {
          return String((item as any).label || (item as any).title || (item as any).pattern || "").trim();
        }
        return "";
      })
      .filter(Boolean)
      .slice(0, 3);
  } catch {
    return [];
  }
}

function formatHourRange(hour: number | null): string {
  if (hour === null) return "Chưa rõ khung giờ";
  const next = (hour + 1) % 24;
  return `${String(hour).padStart(2, "0")}:00–${String(next).padStart(2, "0")}:00`;
}

export function buildAuthorshipBreakdown(
  audits: Array<{ verdict: string; suspicionScore: number; teacherStatus?: string | null }>,
  fallbackScore = 100,
): AuthorshipBreakdown {
  let authentic = 0;
  let watch = 0;
  let suspectedCopy = 0;
  let suspectedAi = 0;
  for (const a of audits) {
    if (a.verdict === "authentic") authentic += 1;
    else if (a.verdict === "watch") watch += 1;
    else if (a.verdict === "suspected_copy") suspectedCopy += 1;
    else if (a.verdict === "suspected_ai") suspectedAi += 1;
  }

  // Exact same penalty-weighted authenticity formula as codeAuthorship.ts (over the latest 50 audits)
  let penaltySum = 0;
  for (const a of audits.slice(0, 50)) {
    const teacherStatus = a.teacherStatus || "pending";
    const isResolvedClean = teacherStatus === "confirmed_authentic" || teacherStatus === "dismissed";
    const isFlagged =
      teacherStatus === "confirmed_cheating" ||
      ((a.verdict === "suspected_ai" || a.verdict === "suspected_copy") && !isResolvedClean);
    if (isFlagged) {
      penaltySum += teacherStatus === "confirmed_cheating" ? 18 : Math.round((a.suspicionScore || 0) * 0.22);
    } else if (a.verdict === "watch" && !isResolvedClean) {
      penaltySum += 4;
    }
  }

  const total = audits.length;
  return {
    total,
    authentic,
    watch,
    suspectedCopy,
    suspectedAi,
    cleanRate: total > 0 ? safePct(authentic + watch, total) : 100,
    authenticityScore: total > 0 ? clamp(100 - Math.min(85, penaltySum)) : clamp(fallbackScore),
  };
}

function parseBestExamPct(attempts: Array<{ totalScore: number | null; maxScore: number | null }>): number | null {
  let best: number | null = null;
  for (const a of attempts) {
    if (typeof a.totalScore === "number" && typeof a.maxScore === "number" && a.maxScore > 0) {
      const pct = Math.round((a.totalScore / a.maxScore) * 100);
      if (best === null || pct > best) best = pct;
    }
  }
  return best;
}

/**
 * Full single-student Journey Recap & Honest Analytics payload.
 */
export async function getStudentJourney(
  studentId: string,
  period: JourneyPeriod = "all",
): Promise<StudentJourneyPayload | null> {
  const now = new Date();
  const since = resolvePeriodStart(period, now);
  const sinceDayKey = since ? vnDayKey(since) : null;
  const createdAtFilter = since ? { gte: since } : undefined;

  const user = await prisma.user.findUnique({
    where: { id: studentId },
    select: {
      id: true,
      fullName: true,
      nickname: true,
      avatarUrl: true,
      role: true,
      createdAt: true,
      xp: true,
      tokenBalance: true,
      gemBalance: true,
      selectedMascot: true,
      selectedFrame: true,
      unlockedMascots: true,
      unlockedFrames: true,
      mascotAffection: true,
      streakFreezes: true,
      streakBridgedDays: true,
      streakRescuedDays: true,
      learningProfile: {
        select: {
          authenticityScore: true,
          riskLevel: true,
          misconceptionsJson: true,
        },
      },
    },
  });
  if (!user) return null;

  const [
    submissions,
    lessonProgress,
    quizAttempts,
    adaptiveAttempts,
    examAttempts,
    examViolations,
    sessionLogs,
    attendanceRecords,
    dailyCheckIns,
    dailyPlans,
    dailyItems,
    skillMasteries,
    weaknessTags,
    authorshipAudits,
    arenaPlayers,
    duelPlayers,
    gachaPulls,
    userBadges,
    xpTransactions,
    tokenTransactions,
    challengeAttempts,
    codeLabCount,
    projectIsland,
    learningVideoDone,
    catalogVideoDone,
    streakHistory,
    rankSummary,
  ] = await Promise.all([
    prisma.problemSubmission.findMany({
      where: { studentId, ...(createdAtFilter ? { createdAt: createdAtFilter } : {}) },
      select: {
        id: true,
        problemId: true,
        code: true,
        language: true,
        note: true,
        passed: true,
        createdAt: true,
        problem: { select: { id: true, title: true, difficulty: true } },
      },
      orderBy: { createdAt: "asc" },
    }),
    prisma.lessonProgress.findMany({
      where: { userId: studentId, ...(createdAtFilter ? { completedAt: createdAtFilter } : {}) },
      select: { lessonId: true, completedAt: true, lesson: { select: { title: true } } },
      orderBy: { completedAt: "asc" },
    }),
    prisma.quizAttempt.findMany({
      where: { userId: studentId, ...(createdAtFilter ? { createdAt: createdAtFilter } : {}) },
      select: { score: true, totalQuestions: true, passed: true, createdAt: true },
    }),
    prisma.adaptiveTestAttempt.findMany({
      where: { userId: studentId, ...(createdAtFilter ? { createdAt: createdAtFilter } : {}) },
      select: { accuracyPercent: true, passed: true, partialPass: true, createdAt: true },
    }),
    prisma.examAttempt.findMany({
      where: { studentId, ...(createdAtFilter ? { createdAt: createdAtFilter } : {}) },
      select: {
        status: true,
        totalScore: true,
        maxScore: true,
        submittedAt: true,
        createdAt: true,
        exam: { select: { title: true } },
      },
    }),
    prisma.examViolation.findMany({
      where: { studentId, ...(createdAtFilter ? { createdAt: createdAtFilter } : {}) },
      select: { type: true, createdAt: true },
    }),
    prisma.sessionLog.findMany({
      where: { userId: studentId, ...(createdAtFilter ? { date: createdAtFilter } : {}) },
      select: { date: true, activeSeconds: true, tabOuts: true },
    }),
    prisma.attendanceRecord.findMany({
      where: { studentId, ...(createdAtFilter ? { session: { sessionDate: createdAtFilter } } : {}) },
      select: {
        status: true,
        note: true,
        session: { select: { sessionDate: true, classGroup: { select: { name: true } } } },
      },
    }),
    prisma.dailyCheckIn.findMany({
      where: { studentId, ...(createdAtFilter ? { date: createdAtFilter } : {}) },
      select: { date: true, status: true, note: true },
    }),
    prisma.dailyStudyPlan.findMany({
      where: { userId: studentId, ...(sinceDayKey ? { day: { gte: sinceDayKey } } : {}) },
      select: { day: true, status: true },
    }),
    prisma.dailyStudyItem.findMany({
      where: { userId: studentId, ...(sinceDayKey ? { day: { gte: sinceDayKey } } : {}) },
      select: { day: true, status: true, category: true },
    }),
    prisma.studentSkillMastery.findMany({
      where: { userId: studentId },
      select: {
        skillId: true,
        value: true,
        trend: true,
        skill: { select: { name: true, topicId: true } },
      },
    }),
    prisma.studentWeaknessTag.findMany({
      where: { userId: studentId, status: "active" },
      select: { tag: true, severity: true, category: true },
      orderBy: { severity: "desc" },
      take: 6,
    }),
    prisma.codeAuthorshipAudit.findMany({
      where: { studentId, ...(createdAtFilter ? { submittedAt: createdAtFilter } : {}) },
      select: {
        problemTitle: true,
        verdict: true,
        suspicionScore: true,
        peerSimilarity: true,
        reasonsJson: true,
        teacherStatus: true,
        submittedAt: true,
      },
      orderBy: { submittedAt: "desc" },
    }),
    prisma.debugArenaPlayer.findMany({
      where: { userId: studentId, ...(createdAtFilter ? { joinedAt: createdAtFilter } : {}) },
      select: { totalScore: true, finalRank: true, joinedAt: true },
    }),
    prisma.codeDuelPlayer.findMany({
      where: { userId: studentId, ...(createdAtFilter ? { joinedAt: createdAtFilter } : {}) },
      select: { totalScore: true, finalRank: true, outTabCount: true, kicked: true, joinedAt: true },
    }),
    prisma.gachaPull.findMany({
      where: { userId: studentId, ...(createdAtFilter ? { createdAt: createdAtFilter } : {}) },
      select: { name: true, rarity: true, costTokens: true, createdAt: true },
      orderBy: { createdAt: "asc" },
    }),
    prisma.userBadge.findMany({
      where: { userId: studentId, ...(createdAtFilter ? { earnedAt: createdAtFilter } : {}) },
      select: { badgeId: true, earnedAt: true, badge: { select: { name: true, icon: true, description: true } } },
      orderBy: { earnedAt: "asc" },
    }),
    prisma.xpTransaction.findMany({
      where: { userId: studentId, ...(createdAtFilter ? { createdAt: createdAtFilter } : {}) },
      select: { amount: true, reason: true, createdAt: true },
    }),
    prisma.tokenTransaction.findMany({
      where: { userId: studentId, ...(createdAtFilter ? { createdAt: createdAtFilter } : {}) },
      select: { amount: true, type: true, createdAt: true },
    }),
    prisma.challengeAttempt.findMany({
      where: { userId: studentId, ...(createdAtFilter ? { createdAt: createdAtFilter } : {}) },
      select: { passed: true, runCount: true, failCount: true },
    }),
    prisma.codeLabSnippet.count({
      where: { userId: studentId, ...(createdAtFilter ? { createdAt: createdAtFilter } : {}) },
    }),
    prisma.projectIsland.findFirst({
      where: { userId: studentId },
      select: { plotLevel: true, totalCoinsEarned: true, coins: true, ascensionLevel: true },
    }),
    prisma.learningVideoProgress.count({
      where: { userId: studentId, completed: true, ...(createdAtFilter ? { updatedAt: createdAtFilter } : {}) },
    }),
    prisma.catalogVideoProgress.count({
      where: { userId: studentId, completed: true, ...(createdAtFilter ? { updatedAt: createdAtFilter } : {}) },
    }),
    getStreakHistory(studentId, 365).catch(() => ({
      days: [],
      currentStreak: 0,
      longestStreak: 0,
      freezes: 0,
      bridgesUsed: 0,
      rescuedCount: 0,
      breakDates: [] as string[],
      lastStudyDate: null as string | null,
    })),
    getStudentRankSummary(studentId).catch(() => null),
  ]);

  const levelInfo = getLevelInfo(user.xp);
  const daysOnPlatform = Math.max(1, Math.floor((now.getTime() - user.createdAt.getTime()) / (24 * 3600 * 1000)) + 1);

  // ── Problem submissions & Boss problem ──
  const verdictBreakdown: VerdictBreakdown = { ac: 0, wa: 0, re: 0, tle: 0, ce: 0, mle: 0, total: 0 };
  const solvedSet = new Set<string>();
  const problemStats = new Map<
    string,
    { title: string; difficulty: string; attempts: number; fails: number; solved: boolean; firstAttemptPassed: boolean | null }
  >();
  const byHour = new Array<number>(24).fill(0);
  let totalLinesOfCode = 0;
  let cppSubmissions = 0;
  let pythonSubmissions = 0;
  let firstAcDate: Date | null = null;
  let firstAcTitle = "";

  for (const s of submissions) {
    const verdict = classifySubmissionVerdict(s.passed, s.note);
    verdictBreakdown[verdict] += 1;
    verdictBreakdown.total += 1;

    const lang = (s.language || "").toLowerCase();
    if (lang.includes("cpp") || lang.includes("c++") || lang === "c") cppSubmissions += 1;
    else if (lang.includes("py")) pythonSubmissions += 1;

    if (s.code) {
      totalLinesOfCode += s.code.split("\n").length;
    }

    byHour[vnHourOf(s.createdAt)] += 1;

    let ps = problemStats.get(s.problemId);
    if (!ps) {
      ps = {
        title: s.problem?.title || "Bài tập",
        difficulty: s.problem?.difficulty || "medium",
        attempts: 0,
        fails: 0,
        solved: false,
        firstAttemptPassed: s.passed,
      };
      problemStats.set(s.problemId, ps);
    }
    ps.attempts += 1;
    if (s.passed) {
      ps.solved = true;
      solvedSet.add(s.problemId);
      if (!firstAcDate) {
        firstAcDate = s.createdAt;
        firstAcTitle = s.problem?.title || "Bài tập đầu tiên";
      }
    } else {
      ps.fails += 1;
    }
  }

  let firstTryAcCount = 0;
  let bossProblem: StudentJourneyPayload["bossProblem"] = null;
  for (const [pid, ps] of problemStats) {
    if (ps.firstAttemptPassed) firstTryAcCount += 1;
    if (ps.fails > 0) {
      if (
        !bossProblem ||
        ps.fails > bossProblem.failedAttempts ||
        (ps.fails === bossProblem.failedAttempts && ps.attempts > bossProblem.attempts)
      ) {
        bossProblem = {
          problemId: pid,
          title: ps.title,
          difficulty: ps.difficulty,
          attempts: ps.attempts,
          failedAttempts: ps.fails,
          solved: ps.solved,
        };
      }
    }
  }

  const problemsSolved = solvedSet.size;
  const totalSubmissions = verdictBreakdown.total;
  const acRate = safePct(verdictBreakdown.ac, totalSubmissions);
  const firstTryAcRate = safePct(firstTryAcCount, problemStats.size);
  const preferredLanguage: "cpp" | "python" | "balanced" =
    cppSubmissions > pythonSubmissions * 1.25
      ? "cpp"
      : pythonSubmissions > cppSubmissions * 1.25
        ? "python"
        : cppSubmissions >= pythonSubmissions && cppSubmissions > 0
          ? "cpp"
          : pythonSubmissions > 0
            ? "python"
            : "balanced";

  // ── Peak hour ──
  let peakHour: number | null = null;
  let peakHourCount = 0;
  for (let h = 0; h < 24; h++) {
    if (byHour[h] > peakHourCount) {
      peakHourCount = byHour[h];
      peakHour = h;
    }
  }

  // ── Quizzes, Adaptive, Exams ──
  const quizzesTaken = quizAttempts.length;
  const quizzesPassed = quizAttempts.filter((q) => q.passed).length;
  let quizPctSum = 0;
  let perfectQuizCount = 0;
  for (const q of quizAttempts) {
    const pct = q.totalQuestions > 0 ? Math.round((q.score / q.totalQuestions) * 100) : q.passed ? 100 : 0;
    quizPctSum += pct;
    if (q.totalQuestions > 0 && q.score >= q.totalQuestions) perfectQuizCount += 1;
  }
  const avgQuizPct = quizzesTaken > 0 ? Math.round(quizPctSum / quizzesTaken) : 0;
  const adaptivePassed = adaptiveAttempts.filter((a) => a.passed).length;
  const examsTaken = examAttempts.filter((e) => e.status !== "in_progress").length;
  const bestExamPct = parseBestExamPct(examAttempts);
  const examViolationsCount = examViolations.length;
  const violationByType = new Map<string, number>();
  for (const v of examViolations) {
    const key = v.type || "Vi phạm khác";
    violationByType.set(key, (violationByType.get(key) ?? 0) + 1);
  }
  const examViolationTypes = [...violationByType.entries()]
    .map(([type, count]) => ({ type, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 4);

  // ── Attendance ──
  const mergedAtt = mergeAttendanceRecords(
    attendanceRecords.map((r) => ({
      date: r.session.sessionDate,
      status: r.status,
      note: r.note,
      courseTitle: r.session.classGroup?.name || null,
    })),
    dailyCheckIns.map((d) => ({
      date: d.date,
      status: d.status,
      note: d.note,
    })),
  );
  const attSummary = summarizeAttendance(mergedAtt.map((e) => e.status));

  // ── Sessions & Focus ──
  const activeDaySet = new Set<string>();
  let totalActiveSeconds = 0;
  let totalTabOuts = 0;
  for (const s of sessionLogs) {
    if (s.activeSeconds > 0) activeDaySet.add(vnDayKey(s.date));
    totalActiveSeconds += Math.max(0, s.activeSeconds || 0);
    totalTabOuts += Math.max(0, s.tabOuts || 0);
  }
  for (const s of submissions) activeDaySet.add(vnDayKey(s.createdAt));
  for (const l of lessonProgress) activeDaySet.add(vnDayKey(l.completedAt));
  for (const q of quizAttempts) activeDaySet.add(vnDayKey(q.createdAt));

  const totalActiveMinutes = Math.round(totalActiveSeconds / 60);
  const totalActiveHours = Math.round((totalActiveSeconds / 3600) * 10) / 10;
  const avgTabOutsPerSession =
    sessionLogs.length > 0 ? Math.round((totalTabOuts / sessionLogs.length) * 10) / 10 : 0;

  // ── Daily Plans ──
  const dailyPlansCompleted = dailyPlans.filter((p) => p.status === "completed").length;
  const dailyItemsTotal = dailyItems.length;
  const dailyItemsCompleted = dailyItems.filter((i) => i.status === "completed").length;
  const dailyItemsSkipped = dailyItems.filter((i) => i.status === "skipped").length;
  const dailyPlanRate = safePct(dailyItemsCompleted, dailyItemsTotal);

  // Lightweight class XP rank snapshot
  const [totalClassStudents, higherXpCount] = await Promise.all([
    prisma.user.count({ where: { role: "student", status: "active" } }),
    user.role === "student"
      ? prisma.user.count({ where: { role: "student", status: "active", xp: { gt: user.xp } } })
      : Promise.resolve(0),
  ]);
  const classRank = user.role === "student" && totalClassStudents > 0 ? higherXpCount + 1 : null;
  const classPercentile =
    classRank !== null && totalClassStudents > 1
      ? Math.max(1, Math.min(99, Math.round(((totalClassStudents - classRank) / (totalClassStudents - 1)) * 100)))
      : classRank === 1
        ? 99
        : null;

  // ── Skills ──
  const normalizedSkills = skillMasteries.map((sm) => ({
    skillId: sm.skillId,
    name: sm.skill?.name || sm.skillId,
    topic: sm.skill?.topicId || "Chung",
    value: clamp(sm.value <= 1 ? sm.value * 100 : sm.value),
    trend: sm.trend || "stable",
  }));
  normalizedSkills.sort((a, b) => b.value - a.value);
  const masteredCount = normalizedSkills.filter((s) => s.value >= 80).length;
  const inProgressCount = normalizedSkills.filter((s) => s.value >= 30 && s.value < 80).length;
  const avgMastery =
    normalizedSkills.length > 0
      ? Math.round(normalizedSkills.reduce((acc, s) => acc + s.value, 0) / normalizedSkills.length)
      : 0;

  // ── Authorship + concrete flagged Copy/AI evidence ──
  const authorshipSummaryBase = buildAuthorshipBreakdown(
    authorshipAudits,
    user.learningProfile?.authenticityScore ?? 100,
  );
  const flaggedItems = authorshipAudits
    .filter((a) => a.verdict === "suspected_copy" || a.verdict === "suspected_ai")
    .sort((a, b) => (b.suspicionScore || 0) - (a.suspicionScore || 0) || b.submittedAt.getTime() - a.submittedAt.getTime())
    .slice(0, 4)
    .map((a) => {
      let reason = a.verdict === "suspected_copy" ? "Giống code bạn khác" : "Dấu hiệu dán code / AI";
      try {
        const parsed = JSON.parse(a.reasonsJson || "[]");
        if (Array.isArray(parsed) && parsed.length > 0) {
          const first = parsed[0];
          const text = typeof first === "string" ? first : String(first?.label || first?.reason || first?.detail || "").trim();
          if (text) reason = text.slice(0, 120);
        }
      } catch {
        // fallback already set
      }
      return {
        problemTitle: a.problemTitle || "Bài nộp",
        verdict: a.verdict as "suspected_copy" | "suspected_ai",
        suspicionScore: Math.round(a.suspicionScore || 0),
        peerSimilarity: typeof a.peerSimilarity === "number" ? Math.round(a.peerSimilarity * (a.peerSimilarity <= 1 ? 100 : 1)) : null,
        reason,
        submittedAt: a.submittedAt.toISOString(),
      };
    });
  const authorshipSummary = { ...authorshipSummaryBase, flaggedItems };

  // ── Arena, Duel, Gacha, Economy ──
  const arenaMatches = arenaPlayers.length;
  const arenaWins = arenaPlayers.filter((a) => a.finalRank === 1).length;
  const duelMatches = duelPlayers.length;
  const duelWins = duelPlayers.filter((d) => d.finalRank === 1).length;
  const duelTabOuts = duelPlayers.reduce((acc, d) => acc + (d.outTabCount || 0), 0);

  const byRarity = { common: 0, rare: 0, epic: 0, legendary: 0, mythic: 0 };
  let gachaTokensSpent = 0;
  let rarestItemName: string | null = null;
  let rarestRarity: string | null = null;
  for (const g of gachaPulls) {
    const r = g.rarity as keyof typeof byRarity;
    if (r in byRarity) byRarity[r] += 1;
    gachaTokensSpent += g.costTokens || 0;
    if (!rarestRarity || (RARITY_ORDER[g.rarity] || 0) >= (RARITY_ORDER[rarestRarity] || 0)) {
      rarestRarity = g.rarity;
      rarestItemName = g.name;
    }
  }
  const luckyPct = safePct(byRarity.epic + byRarity.legendary + byRarity.mythic, gachaPulls.length);

  let tokensEarned = 0;
  let tokensSpent = 0;
  for (const tx of tokenTransactions) {
    if (tx.amount > 0) tokensEarned += tx.amount;
    else if (tx.amount < 0) tokensSpent += Math.abs(tx.amount);
  }
  const xpEarned = xpTransactions.reduce((acc, tx) => acc + Math.max(0, tx.amount), 0);

  const challengePassed = challengeAttempts.filter((c) => c.passed === true).length;

  // ── Monthly trend & Best day ──
  const monthKeys = monthBucketsLastN(now, 6);
  const monthMap = new Map(
    monthKeys.map((m) => [
      m,
      { month: m, label: formatMonthLabel(m), xp: 0, submissions: 0, acCount: 0, lessons: 0, quizzes: 0, activeMinutes: 0 },
    ]),
  );
  const dayAgg = new Map<string, { xp: number; submissions: number }>();
  for (const tx of xpTransactions) {
    const m = monthMap.get(vnMonthKey(tx.createdAt));
    if (m && tx.amount > 0) m.xp += tx.amount;
    const dk = vnDayKey(tx.createdAt);
    const cur = dayAgg.get(dk) || { xp: 0, submissions: 0 };
    cur.xp += Math.max(0, tx.amount);
    dayAgg.set(dk, cur);
  }
  for (const s of submissions) {
    const m = monthMap.get(vnMonthKey(s.createdAt));
    if (m) {
      m.submissions += 1;
      if (s.passed) m.acCount += 1;
    }
    const dk = vnDayKey(s.createdAt);
    const cur = dayAgg.get(dk) || { xp: 0, submissions: 0 };
    cur.submissions += 1;
    dayAgg.set(dk, cur);
  }
  for (const l of lessonProgress) {
    const m = monthMap.get(vnMonthKey(l.completedAt));
    if (m) m.lessons += 1;
  }
  for (const q of quizAttempts) {
    const m = monthMap.get(vnMonthKey(q.createdAt));
    if (m) m.quizzes += 1;
  }
  for (const s of sessionLogs) {
    const m = monthMap.get(vnMonthKey(s.date));
    if (m) m.activeMinutes += Math.round((s.activeSeconds || 0) / 60);
  }

  let bestDay: StudentJourneyPayload["activityPatterns"]["bestDay"] = null;
  for (const [date, val] of dayAgg) {
    if (!bestDay || val.xp > bestDay.xp || (val.xp === bestDay.xp && val.submissions > bestDay.submissions)) {
      bestDay = { date, xp: val.xp, submissions: val.submissions };
    }
  }

  // ── Milestones Timeline ──
  const milestones: JourneyMilestone[] = [
    {
      date: vnDayKey(user.createdAt),
      kind: "joined",
      title: "Gia nhập CodeClass",
      detail: "Bắt đầu hành trình chinh phục lập trình",
      tone: "milestone",
    },
  ];
  if (firstAcDate) {
    milestones.push({
      date: vnDayKey(firstAcDate),
      kind: "first_ac",
      title: "Bài AC đầu tiên!",
      detail: firstAcTitle,
      tone: "good",
    });
  }
  if (lessonProgress.length > 0) {
    milestones.push({
      date: vnDayKey(lessonProgress[0].completedAt),
      kind: "lesson",
      title: "Hoàn thành bài học đầu tiên",
      detail: lessonProgress[0].lesson?.title || "Bài học khởi đầu",
      tone: "milestone",
    });
  }
  for (const b of userBadges.slice(-3)) {
    milestones.push({
      date: vnDayKey(b.earnedAt),
      kind: "badge",
      title: `Huy hiệu: ${b.badge?.name || "Thành tích"}`,
      detail: b.badge?.description || "Mở khóa cột mốc mới",
      tone: "good",
    });
  }
  const bestGacha = [...gachaPulls].sort((a, b) => (RARITY_ORDER[b.rarity] || 0) - (RARITY_ORDER[a.rarity] || 0))[0];
  if (bestGacha && (bestGacha.rarity === "mythic" || bestGacha.rarity === "legendary")) {
    milestones.push({
      date: vnDayKey(bestGacha.createdAt),
      kind: "gacha",
      title: `Nổ ${bestGacha.rarity.toUpperCase()}: ${bestGacha.name}`,
      detail: "Khoảnh khắc nhân phẩm đỉnh cao!",
      tone: "good",
    });
  }
  const bestExam = examAttempts
    .filter((e) => typeof e.totalScore === "number" && typeof e.maxScore === "number" && e.maxScore > 0)
    .sort((a, b) => (b.totalScore! / b.maxScore!) - (a.totalScore! / a.maxScore!))[0];
  if (bestExam) {
    const pct = Math.round((bestExam.totalScore! / bestExam.maxScore!) * 100);
    milestones.push({
      date: vnDayKey(bestExam.submittedAt || bestExam.createdAt),
      kind: "exam",
      title: `Kỳ thi cao nhất: ${pct}%`,
      detail: bestExam.exam?.title || "Kỳ thi đánh giá",
      tone: pct >= 70 ? "good" : "challenge",
    });
  }
  milestones.sort((a, b) => a.date.localeCompare(b.date));

  // ── Pillars & Persona ──
  const { pillars, balancedScore } = computeJourneyPillars({
    attendanceRate: attSummary.rate,
    acRate,
    problemsSolved,
    totalSubmissions,
    dailyPlanRate,
    dailyItemsTotal,
    longestStreak: streakHistory.longestStreak,
    avgTabOutsPerSession,
    examViolations: examViolationsCount,
    hasSessions: sessionLogs.length > 0,
    authenticityScore: authorshipSummary.authenticityScore,
    hasAuthorshipAudits: authorshipSummary.total > 0,
    avgMastery,
    hasSkills: normalizedSkills.length > 0,
  });

  const persona = classifyCoderPersona({
    totalSubmissions,
    problemsSolved,
    acRate,
    firstTryAcRate,
    lessonsCompleted: lessonProgress.length,
    longestStreak: streakHistory.longestStreak,
    activeDays: activeDaySet.size,
    peakHour,
    failedAttempts: totalSubmissions - verdictBreakdown.ac,
    bossSolved: Boolean(bossProblem?.solved),
    arenaMatches,
    duelMatches,
    arenaWins,
    duelWins,
    gachaPulls: gachaPulls.length,
    mythicPulls: byRarity.mythic,
    legendaryPulls: byRarity.legendary,
    attendanceRate: attSummary.rate,
  });

  // ── Curated Good Achievements (only real >0 achievements) ──
  const goodAchievements: JourneyTrophy[] = [];
  if (problemsSolved > 0) {
    goodAchievements.push({
      id: "solved",
      icon: "code",
      category: "coding",
      title: "Thợ Săn AC",
      metricLabel: `${problemsSolved} bài AC`,
      detail: `Nộp tổng cộng ${totalSubmissions} lần, tỉ lệ đúng ${acRate}% (${firstTryAcCount} bài AC ngay lần đầu).`,
      rarity: problemsSolved >= 50 ? "mythic" : problemsSolved >= 25 ? "legendary" : problemsSolved >= 10 ? "epic" : "rare",
    });
  }
  if (streakHistory.longestStreak >= 3) {
    goodAchievements.push({
      id: "streak",
      icon: "flame",
      category: "streak",
      title: "Ngọn Lửa Bền Bỉ",
      metricLabel: `Chuỗi ${streakHistory.longestStreak} ngày`,
      detail: `Chuỗi hiện tại ${streakHistory.currentStreak} ngày, dùng ${streakHistory.bridgesUsed} khiên bảo vệ.`,
      rarity: streakHistory.longestStreak >= 30 ? "mythic" : streakHistory.longestStreak >= 14 ? "legendary" : "epic",
    });
  }
  if (lessonProgress.length > 0) {
    goodAchievements.push({
      id: "lessons",
      icon: "book",
      category: "learning",
      title: "Người Học Chăm Chỉ",
      metricLabel: `${lessonProgress.length} bài học`,
      detail: `Đã hoàn thành ${quizzesPassed}/${quizzesTaken} bài quiz (${perfectQuizCount} bài điểm tuyệt đối).`,
      rarity: lessonProgress.length >= 40 ? "legendary" : lessonProgress.length >= 20 ? "epic" : "rare",
    });
  }
  if (classRank !== null && classPercentile !== null && classPercentile >= 50) {
    goodAchievements.push({
      id: "rank",
      icon: "trophy",
      category: "rank",
      title: "Đỉnh Cây Đậu Thần",
      metricLabel: `Hạng #${classRank} (Top ${Math.max(1, 100 - classPercentile)}%)`,
      detail: `Bậc hiện tại: ${rankSummary?.rankTitle ?? "Người Mới"} · Đã làm chủ ${masteredCount} kỹ năng.`,
      rarity: classRank <= 3 ? "mythic" : classPercentile >= 80 ? "legendary" : "epic",
    });
  }
  if (attSummary.rate !== null && attSummary.rate >= 85 && attSummary.counted >= 3) {
    goodAchievements.push({
      id: "attendance",
      icon: "calendar",
      category: "learning",
      title: "Gương Mẫu Đúng Giờ",
      metricLabel: `${attSummary.rate}% chuyên cần`,
      detail: `Có mặt ${attSummary.present} buổi đúng giờ trên tổng ${attSummary.counted} buổi tính điểm.`,
      rarity: attSummary.rate >= 95 ? "legendary" : "rare",
    });
  }
  if (bestExamPct !== null && bestExamPct >= 75) {
    goodAchievements.push({
      id: "exam",
      icon: "award",
      category: "exam",
      title: "Bản Lĩnh Phòng Thi",
      metricLabel: `Cao nhất ${bestExamPct}%`,
      detail: `Hoàn thành ${examsTaken} kỳ thi đánh giá chính thức.`,
      rarity: bestExamPct >= 95 ? "mythic" : bestExamPct >= 85 ? "legendary" : "epic",
    });
  }
  if (arenaWins + duelWins > 0) {
    goodAchievements.push({
      id: "arena",
      icon: "swords",
      category: "arena",
      title: "Võ Sĩ Đấu Trường",
      metricLabel: `${arenaWins + duelWins} lần Top 1`,
      detail: `Tham gia ${arenaMatches} trận Debug Arena và ${duelMatches} trận Code Duel.`,
      rarity: arenaWins + duelWins >= 5 ? "legendary" : "epic",
    });
  }
  if (byRarity.mythic + byRarity.legendary > 0) {
    goodAchievements.push({
      id: "gacha",
      icon: "sparkles",
      category: "gacha",
      title: "Bàn Tay Vàng",
      metricLabel: `${byRarity.mythic} Mythic · ${byRarity.legendary} Legendary`,
      detail: rarestItemName ? `Vật phẩm hiếm nhất: ${rarestItemName}` : `Tổng ${gachaPulls.length} lượt quay.`,
      rarity: byRarity.mythic > 0 ? "mythic" : "legendary",
    });
  }

  // ── Honest Constructive Reflections (the "bad" / struggle side) ──
  const honestReflections: JourneyReflection[] = [];
  if (bossProblem) {
    honestReflections.push({
      id: "boss_problem",
      icon: "skull",
      severity: bossProblem.solved ? "medium" : "high",
      title: bossProblem.solved ? "Trận Boss gian nan nhất đã qua" : "Bài Boss vẫn đang chờ phục thù",
      metricLabel: `${bossProblem.failedAttempts} lần trượt / ${bossProblem.attempts} lần nộp`,
      detail: `“${bossProblem.title}” (${bossProblem.difficulty}) là bài làm bạn tốn nhiều lần thử nhất.`,
      advice: bossProblem.solved
        ? "Bạn đã kiên trì đến khi AC — hãy mở lại code cũ sau 1 tuần để kiểm tra còn nhớ cách tối ưu không."
        : "Hãy tách bài thành các bước nhỏ, vẽ ví dụ tay và thử nộp subtask dễ trước khi tối ưu.",
    });
  }

  const errorEntries: Array<[Exclude<SubmissionVerdict, "ac">, number]> = [
    ["wa", verdictBreakdown.wa],
    ["re", verdictBreakdown.re],
    ["tle", verdictBreakdown.tle],
    ["ce", verdictBreakdown.ce],
    ["mle", verdictBreakdown.mle],
  ];
  errorEntries.sort((a, b) => b[1] - a[1]);
  const [topErrKey, topErrCount] = errorEntries[0];
  if (topErrCount > 0) {
    const meta = VERDICT_LABELS[topErrKey];
    honestReflections.push({
      id: "top_error",
      icon: "bug",
      severity: topErrCount >= 15 ? "high" : "medium",
      title: `Lỗi gặp nhiều nhất: ${meta.label}`,
      metricLabel: `${topErrCount} lần (${safePct(topErrCount, totalSubmissions)}%)`,
      detail: `Trong ${totalSubmissions} lần nộp, bạn có ${totalSubmissions - verdictBreakdown.ac} lần chưa AC.`,
      advice: meta.advice,
    });
  }

  if (avgTabOutsPerSession >= 2.5 || examViolationsCount > 0) {
    honestReflections.push({
      id: "focus",
      icon: "eye_off",
      severity: examViolationsCount >= 3 || avgTabOutsPerSession >= 5 ? "high" : "medium",
      title: "Mất tập trung & rời tab",
      metricLabel: examViolationsCount > 0 ? `${examViolationsCount} cảnh báo thi · ${totalTabOuts} rời tab` : `${avgTabOutsPerSession} lần rời tab/buổi`,
      detail:
        examViolationsCount > 0
          ? `Hệ thống ghi nhận ${examViolationsCount} lần rời màn hình/chuyển tab trong phòng thi và ${totalTabOuts} lần rời tab khi học.`
          : `Trung bình mỗi buổi bạn rời tab ${avgTabOutsPerSession} lần, dễ làm đứt mạch tư duy thuật toán.`,
      advice: "Thử bật chế độ toàn màn hình và học theo nhịp Pomodoro 25 phút không chuyển tab.",
    });
  }

  if (attSummary.absent > 0 || attSummary.late > 0) {
    honestReflections.push({
      id: "attendance",
      icon: "clock",
      severity: attSummary.absent >= 3 ? "high" : "medium",
      title: "Buổi vắng & đi muộn",
      metricLabel: `${attSummary.absent} vắng · ${attSummary.late} muộn`,
      detail: `Chuyên cần hiện đạt ${attSummary.rate ?? 0}% trên ${attSummary.counted} buổi tính điểm.`,
      advice: "Vào lớp đúng giờ giúp không bỏ lỡ phần đặt vấn đề & hướng dẫn giải mẫu quan trọng nhất.",
    });
  }

  if (streakHistory.breakDates.length > 0) {
    honestReflections.push({
      id: "streak_break",
      icon: "heart_crack",
      severity: streakHistory.breakDates.length >= 3 ? "medium" : "info",
      title: "Những lần đứt chuỗi học",
      metricLabel: `${streakHistory.breakDates.length} lần gãy chuỗi`,
      detail: `Bạn đã giữ được kỷ lục ${streakHistory.longestStreak} ngày nhưng cũng có lúc chững lại.`,
      advice: "Những ngày bận chỉ cần hoàn thành 1 quiz ngắn hoặc 1 bài dễ là giữ được nhịp học đều.",
    });
  }

  if (dailyItemsTotal >= 3 && dailyPlanRate < 60) {
    honestReflections.push({
      id: "daily_plan",
      icon: "list_x",
      severity: dailyPlanRate < 35 ? "high" : "medium",
      title: "Lộ trình mỗi ngày còn dở dang",
      metricLabel: `${dailyItemsCompleted}/${dailyItemsTotal} việc (${dailyPlanRate}%)`,
      detail: `Có ${dailyItemsSkipped} mục bị bỏ qua và ${Math.max(0, dailyItemsTotal - dailyItemsCompleted - dailyItemsSkipped)} mục chưa kịp làm.`,
      advice: "Chia nhỏ thời lượng 20–30 phút cố định mỗi tối để hoàn thành trọn vẹn lộ trình cá nhân.",
    });
  }

  const flaggedCount = authorshipSummary.suspectedCopy + authorshipSummary.suspectedAi;
  if (flaggedCount > 0) {
    honestReflections.push({
      id: "authorship",
      icon: "shield_alert",
      severity: flaggedCount >= 3 ? "high" : "medium",
      title: "Cảnh báo tự lập khi nộp code",
      metricLabel: `${flaggedCount}/${authorshipSummary.total} bài cần rà soát`,
      detail: `Phát hiện dấu hiệu sao chép (${authorshipSummary.suspectedCopy}) hoặc nghi vấn AI (${authorshipSummary.suspectedAi}) ở một số bài nộp.`,
      advice: "Tự suy nghĩ và viết lại theo cách của mình — phòng thi thật không có gợi ý từ bên ngoài đâu!",
    });
  }

  const misconceptions = parseMisconceptions(user.learningProfile?.misconceptionsJson);
  if (weaknessTags.length > 0 || misconceptions.length > 0) {
    const tagList = [
      ...weaknessTags.slice(0, 2).map((t) => t.tag),
      ...misconceptions.slice(0, 1),
    ].slice(0, 3);
    honestReflections.push({
      id: "weakness",
      icon: "alert",
      severity: "info",
      title: "Thói quen / lỗ hổng cần vá sớm",
      metricLabel: `${weaknessTags.length || misconceptions.length} điểm lưu ý`,
      detail: `Hệ thống ghi nhận cần cải thiện: ${tagList.join(", ")}.`,
      advice: "Ôn lại kỹ năng yếu nhất ngay trong phần Bản đồ Năng lực để tăng tốc trước kỳ thi tới.",
    });
  }

  const weakestSkills = [...normalizedSkills].reverse().slice(0, 4);
  const strongestSkills = normalizedSkills.slice(0, 5);

  // Pick lowest active pillar for clear Next Goal
  const pillarList: Array<[keyof JourneyPillars, number, string]> = [
    ["solving", pillars.solving, "Chinh phục thêm 5 bài luyện tập mới và giảm tỉ lệ nộp sai (WA/RE)."],
    ["discipline", pillars.discipline, "Hoàn thành trọn vẹn Lộ trình mỗi ngày liên tiếp trong 7 ngày tới."],
    ["attendance", pillars.attendance, "Duy trì đi học đúng giờ 100% trong tháng tiếp theo."],
    ["focus", pillars.focus, "Thử bật chế độ Toàn màn hình, giữ dưới 1 lần rời tab mỗi buổi học."],
    ["authenticity", pillars.authenticity, "Tự tay code & giải thích lại thuật toán để nâng điểm Tự lập lên trên 90%."],
    ["mastery", pillars.mastery, weakestSkills[0] ? `Tập trung nâng kỹ năng “${weakestSkills[0].name}” lên mốc 70%+.` : "Hoàn thành thêm các bài kiểm tra kỹ năng để mở khóa bản đồ năng lực."],
  ];
  pillarList.sort((a, b) => a[1] - b[1]);
  const nextGoal = pillarList[0][2];

  const unlockedMascots = parseJsonStringArray(user.unlockedMascots);
  const unlockedFrames = parseJsonStringArray(user.unlockedFrames);

  return {
    period,
    generatedAt: now.toISOString(),
    profile: {
      id: user.id,
      fullName: user.fullName,
      nickname: user.nickname,
      avatarUrl: user.avatarUrl,
      joinedAt: user.createdAt.toISOString(),
      daysOnPlatform,
      xp: user.xp,
      level: levelInfo.level,
      nextLevelXp: levelInfo.nextLevelXp,
      levelProgress: levelInfo.levelProgress,
      tokens: user.tokenBalance,
      gems: user.gemBalance,
      selectedMascot: user.selectedMascot || "classic",
      selectedFrame: user.selectedFrame || "classic",
      unlockedMascotsCount: unlockedMascots.length,
      unlockedFramesCount: unlockedFrames.length,
      mascotAffection: user.mascotAffection || 0,
      rankTier: rankSummary?.currentTier ?? 1,
      rankTitle: rankSummary?.rankTitle ?? "Người Mới",
      classRank,
      totalClassStudents,
      classPercentile,
      worldPercentile: rankSummary?.worldPercentile ?? null,
    },
    persona: {
      ...persona,
      peakHour,
      peakHourLabel: formatHourRange(peakHour),
    },
    highlights: {
      activeDays: activeDaySet.size,
      totalActiveMinutes,
      totalActiveHours,
      currentStreak: streakHistory.currentStreak,
      longestStreak: streakHistory.longestStreak,
      shieldsUsed: streakHistory.bridgesUsed,
      rescuedDays: streakHistory.rescuedCount,
      streakBreaks: streakHistory.breakDates.length,
      lessonsCompleted: lessonProgress.length,
      problemsSolved,
      totalSubmissions,
      acRate,
      firstTryAcCount,
      firstTryAcRate,
      totalLinesOfCode,
      preferredLanguage,
      cppSubmissions,
      pythonSubmissions,
      quizzesTaken,
      quizzesPassed,
      avgQuizPct,
      perfectQuizCount,
      adaptivePassed,
      examsTaken,
      bestExamPct,
      examViolationsCount,
      arenaMatches,
      arenaWins,
      duelMatches,
      duelWins,
      duelTabOuts,
      totalTabOuts,
      avgTabOutsPerSession,
      badgesUnlocked: userBadges.length,
      gachaPulls: gachaPulls.length,
      mythicPulls: byRarity.mythic,
      legendaryPulls: byRarity.legendary,
      tokensEarned,
      tokensSpent,
      xpEarned,
      dailyPlansCompleted,
      dailyItemsCompleted,
      dailyItemsSkipped,
      dailyItemsTotal,
      dailyPlanRate,
      attendanceRate: attSummary.rate,
      attendancePresent: attSummary.present,
      attendanceLate: attSummary.late,
      attendanceAbsent: attSummary.absent,
      attendanceExcused: attSummary.excused,
      challengeAttempts: challengeAttempts.length,
      challengePassed,
      codeLabSnippets: codeLabCount,
      videosCompleted: learningVideoDone + catalogVideoDone,
      islandLevel: projectIsland?.plotLevel ?? 0,
      islandCoins: projectIsland?.totalCoinsEarned ?? 0,
    },
    verdictBreakdown,
    bossProblem,
    goodAchievements,
    honestReflections,
    skillsSnapshot: {
      strongest: strongestSkills,
      weakest: weakestSkills,
      masteredCount,
      inProgressCount,
      avgMastery,
    },
    activityPatterns: {
      byHour,
      byMonth: monthKeys.map((k) => monthMap.get(k)!),
      bestDay,
      milestones,
    },
    gachaSummary: {
      totalPulls: gachaPulls.length,
      tokensSpent: gachaTokensSpent,
      byRarity,
      rarestItemName,
      rarestRarity,
      luckyPct,
    },
    authorshipSummary,
    examViolationTypes,
    pillars,
    balancedScore,
    nextGoal,
  };
}

/**
 * Bulk teacher/admin cohort Journey Overview & Student Comparison payload (zero N+1 queries).
 */
export async function getTeacherJourneyOverview(opts: {
  period?: JourneyPeriod;
  classGroupId?: string;
  courseId?: string;
}): Promise<TeacherJourneyOverviewPayload> {
  const period = normalizeJourneyPeriod(opts.period);
  const now = new Date();
  const since = resolvePeriodStart(period, now);
  const sinceDayKey = since ? vnDayKey(since) : null;
  const createdAtFilter = since ? { gte: since } : undefined;

  const [exclusions, classGroups, courses, rawStudents] = await Promise.all([
    prisma.studentRosterExclusion.findMany({ select: { studentId: true } }),
    prisma.classGroup.findMany({
      select: {
        id: true,
        name: true,
        members: { where: { status: "active" }, select: { userId: true } },
      },
      orderBy: { name: "asc" },
    }),
    prisma.course.findMany({
      select: {
        id: true,
        title: true,
        members: { where: { status: "active", roleInCourse: "student" }, select: { userId: true } },
      },
      orderBy: { title: "asc" },
    }),
    prisma.user.findMany({
      where: { role: "student", status: "active" },
      select: {
        id: true,
        fullName: true,
        nickname: true,
        avatarUrl: true,
        selectedMascot: true,
        xp: true,
        createdAt: true,
        verifiedRankTier: true,
        learningProfile: { select: { authenticityScore: true, riskLevel: true } },
      },
      orderBy: { fullName: "asc" },
    }),
  ]);

  const excludedIds = new Set(exclusions.map((e) => e.studentId));
  const activeRoster = rawStudents.filter((s) => !excludedIds.has(s.id));

  const groupNamesByUser = new Map<string, string[]>();
  const groupMemberSets = new Map<string, Set<string>>();
  for (const g of classGroups) {
    const memberSet = new Set<string>();
    for (const m of g.members) {
      if (excludedIds.has(m.userId)) continue;
      memberSet.add(m.userId);
      const list = groupNamesByUser.get(m.userId) ?? [];
      list.push(g.name);
      groupNamesByUser.set(m.userId, list);
    }
    groupMemberSets.set(g.id, memberSet);
  }

  const courseMemberSets = new Map<string, Set<string>>();
  for (const c of courses) {
    const memberSet = new Set<string>();
    for (const m of c.members) {
      if (!excludedIds.has(m.userId)) memberSet.add(m.userId);
    }
    courseMemberSets.set(c.id, memberSet);
  }

  let filteredStudents = activeRoster;
  if (opts.classGroupId && groupMemberSets.has(opts.classGroupId)) {
    const set = groupMemberSets.get(opts.classGroupId)!;
    filteredStudents = filteredStudents.filter((s) => set.has(s.id));
  }
  if (opts.courseId && courseMemberSets.has(opts.courseId)) {
    const set = courseMemberSets.get(opts.courseId)!;
    filteredStudents = filteredStudents.filter((s) => set.has(s.id));
  }

  const studentIds = filteredStudents.map((s) => s.id);
  const monthKeys = monthBucketsLastN(now, 6);

  if (studentIds.length === 0) {
    return {
      period,
      generatedAt: now.toISOString(),
      filters: {
        classGroups: classGroups.map((g) => ({ id: g.id, name: g.name, memberCount: groupMemberSets.get(g.id)?.size ?? 0 })),
        courses: courses.map((c) => ({ id: c.id, title: c.title, memberCount: courseMemberSets.get(c.id)?.size ?? 0 })),
      },
      cohortKpis: {
        totalStudents: 0,
        activeStudents: 0,
        activeRate: 0,
        totalActiveHours: 0,
        avgHoursPerStudent: 0,
        totalSubmissions: 0,
        totalAc: 0,
        classAcRate: 0,
        avgFirstTryAcRate: 0,
        totalLessonsCompleted: 0,
        avgLessonsPerStudent: 0,
        totalQuizzes: 0,
        classQuizPassRate: 0,
        avgQuizScorePct: 0,
        avgMasteryPct: 0,
        avgStreak: 0,
        maxStreak: 0,
        streakRetentionRate: 0,
        classAttendanceRate: null,
        attendanceBreakdown: { present: 0, late: 0, absent: 0, excused: 0 },
        dailyPlanCompletionRate: 0,
        dailyItemsCompleted: 0,
        dailyItemsTotal: 0,
        authorshipBreakdown: buildAuthorshipBreakdown([]),
        totalExamViolations: 0,
        avgTabOutsPerSession: 0,
        totalArenaMatches: 0,
        totalDuelMatches: 0,
        totalGachaPulls: 0,
        totalBadges: 0,
      },
      verdictBreakdown: { ac: 0, wa: 0, re: 0, tle: 0, ce: 0, mle: 0, total: 0 },
      archetypeDistribution: [],
      masteryBands: [
        { label: "Xuất sắc (≥80%)", min: 80, max: 100, count: 0, pct: 0, color: "#10b981" },
        { label: "Khá (60–79%)", min: 60, max: 79, count: 0, pct: 0, color: "#0ea5e9" },
        { label: "Trung bình (40–59%)", min: 40, max: 59, count: 0, pct: 0, color: "#f59e0b" },
        { label: "Cần kèm (<40%)", min: 0, max: 39, count: 0, pct: 0, color: "#f43f5e" },
      ],
      monthlyTrend: monthKeys.map((m) => ({
        month: m,
        label: formatMonthLabel(m),
        activeStudents: 0,
        submissions: 0,
        acCount: 0,
        acRate: 0,
        lessons: 0,
        quizzes: 0,
        activeHours: 0,
      })),
      classHighlights: {
        topPerformers: [],
        mostImproved: [],
        mostConsistent: [],
        needsAttention: [],
        hardestProblems: [],
        weakestSkills: [],
        strongestSkills: [],
        examViolationTypes: [],
      },
      classAveragePillars: { attendance: 0, solving: 0, discipline: 0, focus: 0, authenticity: 0, mastery: 0 },
      students: [],
    };
  }

  const [
    submissions,
    lessonProgress,
    quizAttempts,
    examViolations,
    sessionLogs,
    attendanceRecords,
    dailyCheckIns,
    dailyItems,
    skillMasteries,
    authorshipAudits,
    arenaPlayers,
    duelPlayers,
    gachaPulls,
    userBadges,
    streakOverview,
  ] = await Promise.all([
    prisma.problemSubmission.findMany({
      where: { studentId: { in: studentIds }, ...(createdAtFilter ? { createdAt: createdAtFilter } : {}) },
      select: {
        studentId: true,
        problemId: true,
        passed: true,
        note: true,
        createdAt: true,
        problem: { select: { id: true, title: true, difficulty: true } },
      },
      orderBy: { createdAt: "asc" },
    }),
    prisma.lessonProgress.findMany({
      where: { userId: { in: studentIds }, ...(createdAtFilter ? { completedAt: createdAtFilter } : {}) },
      select: { userId: true, completedAt: true },
    }),
    prisma.quizAttempt.findMany({
      where: { userId: { in: studentIds }, ...(createdAtFilter ? { createdAt: createdAtFilter } : {}) },
      select: { userId: true, score: true, totalQuestions: true, passed: true, createdAt: true },
    }),
    prisma.examViolation.findMany({
      where: { studentId: { in: studentIds }, ...(createdAtFilter ? { createdAt: createdAtFilter } : {}) },
      select: { studentId: true, type: true },
    }),
    prisma.sessionLog.findMany({
      where: { userId: { in: studentIds }, ...(createdAtFilter ? { date: createdAtFilter } : {}) },
      select: { userId: true, date: true, activeSeconds: true, tabOuts: true },
    }),
    prisma.attendanceRecord.findMany({
      where: { studentId: { in: studentIds }, ...(createdAtFilter ? { session: { sessionDate: createdAtFilter } } : {}) },
      select: { studentId: true, status: true, note: true, session: { select: { sessionDate: true } } },
    }),
    prisma.dailyCheckIn.findMany({
      where: { studentId: { in: studentIds }, ...(createdAtFilter ? { date: createdAtFilter } : {}) },
      select: { studentId: true, date: true, status: true, note: true },
    }),
    prisma.dailyStudyItem.findMany({
      where: { userId: { in: studentIds }, ...(sinceDayKey ? { day: { gte: sinceDayKey } } : {}) },
      select: { userId: true, status: true },
    }),
    prisma.studentSkillMastery.findMany({
      where: { userId: { in: studentIds } },
      select: { userId: true, skillId: true, value: true, skill: { select: { name: true, topicId: true } } },
    }),
    prisma.codeAuthorshipAudit.findMany({
      where: { studentId: { in: studentIds }, ...(createdAtFilter ? { submittedAt: createdAtFilter } : {}) },
      select: { studentId: true, verdict: true, suspicionScore: true, teacherStatus: true },
      orderBy: { submittedAt: "desc" },
    }),
    prisma.debugArenaPlayer.findMany({
      where: { userId: { in: studentIds }, ...(createdAtFilter ? { joinedAt: createdAtFilter } : {}) },
      select: { userId: true, finalRank: true },
    }),
    prisma.codeDuelPlayer.findMany({
      where: { userId: { in: studentIds }, ...(createdAtFilter ? { joinedAt: createdAtFilter } : {}) },
      select: { userId: true, finalRank: true },
    }),
    prisma.gachaPull.findMany({
      where: { userId: { in: studentIds }, ...(createdAtFilter ? { createdAt: createdAtFilter } : {}) },
      select: { userId: true, rarity: true },
    }),
    prisma.userBadge.findMany({
      where: { userId: { in: studentIds }, ...(createdAtFilter ? { earnedAt: createdAtFilter } : {}) },
      select: { userId: true },
    }),
    getStreakOverview().catch(() => []),
  ]);

  const streakByUser = new Map(streakOverview.map((s) => [s.userId, s]));

  // Buckets per student
  const subsByUser = new Map<string, typeof submissions>();
  const problemAgg = new Map<
    string,
    { title: string; difficulty: string; total: number; ac: number; students: Set<string> }
  >();
  const verdictBreakdown: VerdictBreakdown = { ac: 0, wa: 0, re: 0, tle: 0, ce: 0, mle: 0, total: 0 };
  const monthlyMap = new Map(
    monthKeys.map((m) => [
      m,
      { month: m, label: formatMonthLabel(m), activeSet: new Set<string>(), submissions: 0, acCount: 0, lessons: 0, quizzes: 0, activeSeconds: 0 },
    ]),
  );

  for (const s of submissions) {
    const arr = subsByUser.get(s.studentId) ?? [];
    arr.push(s);
    subsByUser.set(s.studentId, arr);

    const v = classifySubmissionVerdict(s.passed, s.note);
    verdictBreakdown[v] += 1;
    verdictBreakdown.total += 1;

    let pa = problemAgg.get(s.problemId);
    if (!pa) {
      pa = { title: s.problem?.title || "Bài tập", difficulty: s.problem?.difficulty || "medium", total: 0, ac: 0, students: new Set() };
      problemAgg.set(s.problemId, pa);
    }
    pa.total += 1;
    if (s.passed) pa.ac += 1;
    pa.students.add(s.studentId);

    const mm = monthlyMap.get(vnMonthKey(s.createdAt));
    if (mm) {
      mm.activeSet.add(s.studentId);
      mm.submissions += 1;
      if (s.passed) mm.acCount += 1;
    }
  }

  const lessonsByUser = new Map<string, number>();
  for (const l of lessonProgress) {
    lessonsByUser.set(l.userId, (lessonsByUser.get(l.userId) ?? 0) + 1);
    const mm = monthlyMap.get(vnMonthKey(l.completedAt));
    if (mm) {
      mm.activeSet.add(l.userId);
      mm.lessons += 1;
    }
  }

  const quizByUser = new Map<string, { taken: number; passed: number; pctSum: number }>();
  let totalQuizPctSum = 0;
  let totalQuizPassed = 0;
  for (const q of quizAttempts) {
    const pct = q.totalQuestions > 0 ? Math.round((q.score / q.totalQuestions) * 100) : q.passed ? 100 : 0;
    const cur = quizByUser.get(q.userId) ?? { taken: 0, passed: 0, pctSum: 0 };
    cur.taken += 1;
    if (q.passed) {
      cur.passed += 1;
      totalQuizPassed += 1;
    }
    cur.pctSum += pct;
    totalQuizPctSum += pct;
    quizByUser.set(q.userId, cur);

    const mm = monthlyMap.get(vnMonthKey(q.createdAt));
    if (mm) {
      mm.activeSet.add(q.userId);
      mm.quizzes += 1;
    }
  }

  const violationsByUser = new Map<string, number>();
  const violationTypeCount = new Map<string, number>();
  for (const v of examViolations) {
    violationsByUser.set(v.studentId, (violationsByUser.get(v.studentId) ?? 0) + 1);
    const label = v.type || "Khác";
    violationTypeCount.set(label, (violationTypeCount.get(label) ?? 0) + 1);
  }

  const sessionsByUser = new Map<string, { count: number; seconds: number; tabOuts: number; days: Set<string> }>();
  let cohortActiveSeconds = 0;
  let cohortTabOuts = 0;
  for (const s of sessionLogs) {
    const cur = sessionsByUser.get(s.userId) ?? { count: 0, seconds: 0, tabOuts: 0, days: new Set<string>() };
    cur.count += 1;
    cur.seconds += Math.max(0, s.activeSeconds || 0);
    cur.tabOuts += Math.max(0, s.tabOuts || 0);
    if (s.activeSeconds > 0) cur.days.add(vnDayKey(s.date));
    sessionsByUser.set(s.userId, cur);
    cohortActiveSeconds += Math.max(0, s.activeSeconds || 0);
    cohortTabOuts += Math.max(0, s.tabOuts || 0);

    const mm = monthlyMap.get(vnMonthKey(s.date));
    if (mm) {
      mm.activeSet.add(s.userId);
      mm.activeSeconds += Math.max(0, s.activeSeconds || 0);
    }
  }

  const legacyAttByUser = new Map<string, Array<{ date: Date; status: string; note?: string | null }>>();
  for (const r of attendanceRecords) {
    const arr = legacyAttByUser.get(r.studentId) ?? [];
    arr.push({ date: r.session.sessionDate, status: r.status, note: r.note });
    legacyAttByUser.set(r.studentId, arr);
  }
  const dailyAttByUser = new Map<string, Array<{ date: Date; status: string; note?: string | null }>>();
  for (const d of dailyCheckIns) {
    const arr = dailyAttByUser.get(d.studentId) ?? [];
    arr.push({ date: d.date, status: d.status, note: d.note });
    dailyAttByUser.set(d.studentId, arr);
  }

  const planByUser = new Map<string, { total: number; done: number }>();
  let cohortPlanTotal = 0;
  let cohortPlanDone = 0;
  for (const i of dailyItems) {
    const cur = planByUser.get(i.userId) ?? { total: 0, done: 0 };
    cur.total += 1;
    cohortPlanTotal += 1;
    if (i.status === "completed") {
      cur.done += 1;
      cohortPlanDone += 1;
    }
    planByUser.set(i.userId, cur);
  }

  const skillsByUser = new Map<string, number[]>();
  const skillAgg = new Map<string, { name: string; topic: string; sum: number; count: number }>();
  for (const sm of skillMasteries) {
    const pct = clamp(sm.value <= 1 ? sm.value * 100 : sm.value);
    const arr = skillsByUser.get(sm.userId) ?? [];
    arr.push(pct);
    skillsByUser.set(sm.userId, arr);

    let sa = skillAgg.get(sm.skillId);
    if (!sa) {
      sa = { name: sm.skill?.name || sm.skillId, topic: sm.skill?.topicId || "Chung", sum: 0, count: 0 };
      skillAgg.set(sm.skillId, sa);
    }
    sa.sum += pct;
    sa.count += 1;
  }

  const auditsByUser = new Map<string, Array<{ verdict: string; suspicionScore: number }>>();
  for (const a of authorshipAudits) {
    const arr = auditsByUser.get(a.studentId) ?? [];
    arr.push({ verdict: a.verdict, suspicionScore: a.suspicionScore });
    auditsByUser.set(a.studentId, arr);
  }

  const arenaByUser = new Map<string, { played: number; wins: number }>();
  for (const a of arenaPlayers) {
    const cur = arenaByUser.get(a.userId) ?? { played: 0, wins: 0 };
    cur.played += 1;
    if (a.finalRank === 1) cur.wins += 1;
    arenaByUser.set(a.userId, cur);
  }
  const duelByUser = new Map<string, { played: number; wins: number }>();
  for (const d of duelPlayers) {
    const cur = duelByUser.get(d.userId) ?? { played: 0, wins: 0 };
    cur.played += 1;
    if (d.finalRank === 1) cur.wins += 1;
    duelByUser.set(d.userId, cur);
  }
  const gachaByUser = new Map<string, { total: number; mythic: number; legendary: number }>();
  for (const g of gachaPulls) {
    const cur = gachaByUser.get(g.userId) ?? { total: 0, mythic: 0, legendary: 0 };
    cur.total += 1;
    if (g.rarity === "mythic") cur.mythic += 1;
    if (g.rarity === "legendary") cur.legendary += 1;
    gachaByUser.set(g.userId, cur);
  }
  const badgesByUser = new Map<string, number>();
  for (const b of userBadges) {
    badgesByUser.set(b.userId, (badgesByUser.get(b.userId) ?? 0) + 1);
  }

  // Assemble student rows
  const cohortAtt = { present: 0, late: 0, absent: 0, excused: 0 };
  const personaCount = new Map<CoderPersona["key"], { label: string; count: number; accent: string }>();
  const masteryBands = [
    { label: "Xuất sắc (≥80%)", min: 80, max: 100, count: 0, pct: 0, color: "#10b981" },
    { label: "Khá (60–79%)", min: 60, max: 79, count: 0, pct: 0, color: "#0ea5e9" },
    { label: "Trung bình (40–59%)", min: 40, max: 59, count: 0, pct: 0, color: "#f59e0b" },
    { label: "Cần kèm (<40%)", min: 0, max: 39, count: 0, pct: 0, color: "#f43f5e" },
  ];
  const pillarSum: JourneyPillars = { attendance: 0, solving: 0, discipline: 0, focus: 0, authenticity: 0, mastery: 0 };

  let activeStudents = 0;
  let firstTrySum = 0;
  let firstTryUsers = 0;
  let masteryUserSum = 0;
  let masteryUsers = 0;
  let streakSum = 0;
  let maxStreak = 0;
  let streakRetained = 0;

  const recentCut = now.getTime() - 14 * 24 * 3600 * 1000;
  const recentMomentumByUser = new Map<string, number>();

  const rows: TeacherStudentJourneyRow[] = filteredStudents.map((stu) => {
    const subs = subsByUser.get(stu.id) ?? [];
    const solved = new Set<string>();
    const firstAttemptMap = new Map<string, boolean>();
    const hours = new Array<number>(24).fill(0);
    let acCount = 0;
    let recentAc = 0;
    for (const s of subs) {
      if (s.passed) {
        acCount += 1;
        solved.add(s.problemId);
        if (s.createdAt.getTime() >= recentCut) recentAc += 1;
      }
      if (!firstAttemptMap.has(s.problemId)) firstAttemptMap.set(s.problemId, s.passed);
      hours[vnHourOf(s.createdAt)] += 1;
    }
    let firstTryCount = 0;
    for (const passed of firstAttemptMap.values()) if (passed) firstTryCount += 1;
    const acRate = safePct(acCount, subs.length);
    const firstTryAcRate = safePct(firstTryCount, firstAttemptMap.size);
    if (firstAttemptMap.size > 0) {
      firstTrySum += firstTryAcRate;
      firstTryUsers += 1;
    }

    let peakHour: number | null = null;
    let peakVal = 0;
    for (let h = 0; h < 24; h++) {
      if (hours[h] > peakVal) {
        peakVal = hours[h];
        peakHour = h;
      }
    }

    const lessonsCompleted = lessonsByUser.get(stu.id) ?? 0;
    const qInfo = quizByUser.get(stu.id) ?? { taken: 0, passed: 0, pctSum: 0 };
    const avgQuizPct = qInfo.taken > 0 ? Math.round(qInfo.pctSum / qInfo.taken) : 0;

    const mergedAtt = mergeAttendanceRecords(legacyAttByUser.get(stu.id) ?? [], dailyAttByUser.get(stu.id) ?? []);
    const attSum = summarizeAttendance(mergedAtt.map((e) => e.status));
    cohortAtt.present += attSum.present;
    cohortAtt.late += attSum.late;
    cohortAtt.absent += attSum.absent;
    cohortAtt.excused += attSum.excused;

    const sess = sessionsByUser.get(stu.id) ?? { count: 0, seconds: 0, tabOuts: 0, days: new Set<string>() };
    const activeDaySet = new Set<string>(sess.days);
    for (const s of subs) activeDaySet.add(vnDayKey(s.createdAt));
    const activeDays = activeDaySet.size;
    if (activeDays > 0 || lessonsCompleted > 0 || qInfo.taken > 0) activeStudents += 1;

    const activeHours = Math.round((sess.seconds / 3600) * 10) / 10;
    const tabOutsPerSession = sess.count > 0 ? Math.round((sess.tabOuts / sess.count) * 10) / 10 : 0;
    const examViolationsCount = violationsByUser.get(stu.id) ?? 0;

    const pInfo = planByUser.get(stu.id) ?? { total: 0, done: 0 };
    const dailyPlanRate = safePct(pInfo.done, pInfo.total);

    const skVals = skillsByUser.get(stu.id) ?? [];
    const avgMastery = skVals.length > 0 ? Math.round(skVals.reduce((a, b) => a + b, 0) / skVals.length) : 0;
    if (skVals.length > 0) {
      masteryUserSum += avgMastery;
      masteryUsers += 1;
    }

    const audits = auditsByUser.get(stu.id) ?? [];
    const auth = buildAuthorshipBreakdown(audits, stu.learningProfile?.authenticityScore ?? 100);
    const flaggedCount = auth.suspectedCopy + auth.suspectedAi;

    const streak = streakByUser.get(stu.id);
    const currentStreak = streak?.currentStreak ?? 0;
    const longestStreak = streak?.longestStreak ?? 0;
    streakSum += currentStreak;
    if (currentStreak > maxStreak) maxStreak = currentStreak;
    if (currentStreak >= 3) streakRetained += 1;

    const arena = arenaByUser.get(stu.id) ?? { played: 0, wins: 0 };
    const duel = duelByUser.get(stu.id) ?? { played: 0, wins: 0 };
    const gacha = gachaByUser.get(stu.id) ?? { total: 0, mythic: 0, legendary: 0 };
    const badgesCount = badgesByUser.get(stu.id) ?? 0;

    const { pillars, balancedScore } = computeJourneyPillars({
      attendanceRate: attSum.rate,
      acRate,
      problemsSolved: solved.size,
      totalSubmissions: subs.length,
      dailyPlanRate,
      dailyItemsTotal: pInfo.total,
      longestStreak,
      avgTabOutsPerSession: tabOutsPerSession,
      examViolations: examViolationsCount,
      hasSessions: sess.count > 0,
      authenticityScore: auth.authenticityScore,
      hasAuthorshipAudits: auth.total > 0,
      avgMastery,
      hasSkills: skVals.length > 0,
    });

    const persona = classifyCoderPersona({
      totalSubmissions: subs.length,
      problemsSolved: solved.size,
      acRate,
      firstTryAcRate,
      lessonsCompleted,
      longestStreak,
      activeDays,
      peakHour,
      failedAttempts: subs.length - acCount,
      bossSolved: solved.size > 0 && subs.length - acCount >= 8,
      arenaMatches: arena.played,
      duelMatches: duel.played,
      arenaWins: arena.wins,
      duelWins: duel.wins,
      gachaPulls: gacha.total,
      mythicPulls: gacha.mythic,
      legendaryPulls: gacha.legendary,
      attendanceRate: attSum.rate,
    });

    const pc = personaCount.get(persona.key) ?? { label: persona.title, count: 0, accent: persona.accent };
    pc.count += 1;
    personaCount.set(persona.key, pc);

    if (balancedScore >= 80) masteryBands[0].count += 1;
    else if (balancedScore >= 60) masteryBands[1].count += 1;
    else if (balancedScore >= 40) masteryBands[2].count += 1;
    else masteryBands[3].count += 1;

    pillarSum.attendance += pillars.attendance;
    pillarSum.solving += pillars.solving;
    pillarSum.discipline += pillars.discipline;
    pillarSum.focus += pillars.focus;
    pillarSum.authenticity += pillars.authenticity;
    pillarSum.mastery += pillars.mastery;

    const riskReasons: string[] = [];
    if (activeDays === 0 && lessonsCompleted === 0) riskReasons.push("Chưa hoạt động trong kỳ");
    if (flaggedCount >= 2) riskReasons.push(`${flaggedCount} bài nghi vấn copy/AI`);
    if (attSum.rate !== null && attSum.counted >= 3 && attSum.rate < 65) riskReasons.push(`Chuyên cần thấp (${attSum.rate}%)`);
    if (subs.length >= 5 && acRate < 40) riskReasons.push(`Tỉ lệ AC thấp (${acRate}%)`);
    if (examViolationsCount >= 3) riskReasons.push(`${examViolationsCount} cảnh báo phòng thi`);
    if (pInfo.total >= 4 && dailyPlanRate < 35) riskReasons.push(`Lộ trình dở dang (${dailyPlanRate}%)`);

    let riskLevel: JourneyRiskLevel = "on_track";
    if (activeDays === 0 && lessonsCompleted === 0 && qInfo.taken === 0) riskLevel = "inactive";
    else if (riskReasons.length >= 2 || flaggedCount >= 3 || (balancedScore < 40 && activeDays > 0)) riskLevel = "at_risk";
    else if (riskReasons.length === 1 || balancedScore < 60) riskLevel = "watch";

    recentMomentumByUser.set(stu.id, recentAc * 12 + currentStreak * 5 + balancedScore * 0.4);

    const levelInfo = getLevelInfo(stu.xp);
    return {
      id: stu.id,
      fullName: stu.fullName,
      nickname: stu.nickname,
      avatarUrl: stu.avatarUrl,
      selectedMascot: stu.selectedMascot || "classic",
      classGroupNames: groupNamesByUser.get(stu.id) ?? [],
      joinedAt: stu.createdAt.toISOString(),
      activeDays,
      activeHours,
      currentStreak,
      longestStreak,
      problemsSolved: solved.size,
      totalSubmissions: subs.length,
      acRate,
      firstTryAcRate,
      lessonsCompleted,
      quizzesTaken: qInfo.taken,
      avgQuizPct,
      attendanceRate: attSum.rate,
      lateCount: attSum.late,
      absentCount: attSum.absent,
      dailyPlanRate,
      avgMastery,
      authenticityScore: auth.authenticityScore,
      flaggedCount,
      tabOutsPerSession,
      examViolations: examViolationsCount,
      arenaWins: arena.wins,
      duelWins: duel.wins,
      gachaPulls: gacha.total,
      badgesCount,
      xp: stu.xp,
      level: levelInfo.level,
      rankTier: stu.verifiedRankTier || 1,
      rankTitle: `Bậc ${stu.verifiedRankTier || 1}`,
      personaKey: persona.key,
      personaTitle: persona.title,
      balancedScore,
      pillars,
      riskLevel,
      riskReasons,
    };
  });

  const n = rows.length;
  for (const b of masteryBands) b.pct = safePct(b.count, n);

  const cohortAttCounted = cohortAtt.present + cohortAtt.late + cohortAtt.absent;
  const classAttendanceRate = cohortAttCounted > 0 ? safePct(cohortAtt.present + cohortAtt.late, cohortAttCounted) : null;
  const cohortAuthBase = buildAuthorshipBreakdown(authorshipAudits);
  const auditedRows = rows.filter((r) => (auditsByUser.get(r.id)?.length ?? 0) > 0);
  const cohortAuth: AuthorshipBreakdown = {
    ...cohortAuthBase,
    authenticityScore:
      auditedRows.length > 0
        ? Math.round(auditedRows.reduce((acc, r) => acc + r.authenticityScore, 0) / auditedRows.length)
        : 100,
  };

  const hardestProblems = [...problemAgg.entries()]
    .filter(([, p]) => p.total >= 2)
    .map(([problemId, p]) => ({
      problemId,
      title: p.title,
      difficulty: p.difficulty,
      totalSubmissions: p.total,
      uniqueStudents: p.students.size,
      acCount: p.ac,
      acRate: safePct(p.ac, p.total),
    }))
    .sort((a, b) => a.acRate - b.acRate || b.totalSubmissions - a.totalSubmissions)
    .slice(0, 6);

  const skillList = [...skillAgg.entries()].map(([skillId, s]) => ({
    skillId,
    name: s.name,
    topic: s.topic,
    avgMastery: Math.round(s.sum / Math.max(1, s.count)),
    studentCount: s.count,
  }));
  const weakestSkills = [...skillList].sort((a, b) => a.avgMastery - b.avgMastery).slice(0, 6);
  const strongestSkills = [...skillList].sort((a, b) => b.avgMastery - a.avgMastery).slice(0, 5);

  const examViolationTypes = [...violationTypeCount.entries()]
    .map(([type, count]) => ({ type, count, pct: safePct(count, examViolations.length) }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 6);

  const archetypeDistribution = [...personaCount.entries()]
    .map(([key, info]) => ({ key, label: info.label, count: info.count, pct: safePct(info.count, n), accent: info.accent }))
    .sort((a, b) => b.count - a.count);

  const topPerformers = [...rows].sort((a, b) => b.balancedScore - a.balancedScore || b.problemsSolved - a.problemsSolved).slice(0, 5);
  const mostImproved = [...rows]
    .sort((a, b) => (recentMomentumByUser.get(b.id) ?? 0) - (recentMomentumByUser.get(a.id) ?? 0))
    .slice(0, 5);
  const mostConsistent = [...rows]
    .sort((a, b) => (b.attendanceRate ?? 0) + b.currentStreak * 2 - ((a.attendanceRate ?? 0) + a.currentStreak * 2))
    .slice(0, 5);
  const needsAttention = [...rows]
    .filter((r) => r.riskLevel === "at_risk" || r.riskLevel === "watch" || r.riskLevel === "inactive")
    .sort((a, b) => {
      const rank = { at_risk: 0, watch: 1, inactive: 2, on_track: 3 };
      return rank[a.riskLevel] - rank[b.riskLevel] || b.riskReasons.length - a.riskReasons.length || a.balancedScore - b.balancedScore;
    })
    .slice(0, 8);

  return {
    period,
    generatedAt: now.toISOString(),
    filters: {
      classGroups: classGroups.map((g) => ({ id: g.id, name: g.name, memberCount: groupMemberSets.get(g.id)?.size ?? 0 })),
      courses: courses.map((c) => ({ id: c.id, title: c.title, memberCount: courseMemberSets.get(c.id)?.size ?? 0 })),
    },
    cohortKpis: {
      totalStudents: n,
      activeStudents,
      activeRate: safePct(activeStudents, n),
      totalActiveHours: Math.round((cohortActiveSeconds / 3600) * 10) / 10,
      avgHoursPerStudent: n > 0 ? Math.round((cohortActiveSeconds / 3600 / n) * 10) / 10 : 0,
      totalSubmissions: verdictBreakdown.total,
      totalAc: verdictBreakdown.ac,
      classAcRate: safePct(verdictBreakdown.ac, verdictBreakdown.total),
      avgFirstTryAcRate: firstTryUsers > 0 ? Math.round(firstTrySum / firstTryUsers) : 0,
      totalLessonsCompleted: lessonProgress.length,
      avgLessonsPerStudent: n > 0 ? Math.round((lessonProgress.length / n) * 10) / 10 : 0,
      totalQuizzes: quizAttempts.length,
      classQuizPassRate: safePct(totalQuizPassed, quizAttempts.length),
      avgQuizScorePct: quizAttempts.length > 0 ? Math.round(totalQuizPctSum / quizAttempts.length) : 0,
      avgMasteryPct: masteryUsers > 0 ? Math.round(masteryUserSum / masteryUsers) : 0,
      avgStreak: n > 0 ? Math.round((streakSum / n) * 10) / 10 : 0,
      maxStreak,
      streakRetentionRate: safePct(streakRetained, n),
      classAttendanceRate,
      attendanceBreakdown: cohortAtt,
      dailyPlanCompletionRate: safePct(cohortPlanDone, cohortPlanTotal),
      dailyItemsCompleted: cohortPlanDone,
      dailyItemsTotal: cohortPlanTotal,
      authorshipBreakdown: cohortAuth,
      totalExamViolations: examViolations.length,
      avgTabOutsPerSession: sessionLogs.length > 0 ? Math.round((cohortTabOuts / sessionLogs.length) * 10) / 10 : 0,
      totalArenaMatches: arenaPlayers.length,
      totalDuelMatches: duelPlayers.length,
      totalGachaPulls: gachaPulls.length,
      totalBadges: userBadges.length,
    },
    verdictBreakdown,
    archetypeDistribution,
    masteryBands,
    monthlyTrend: monthKeys.map((m) => {
      const mm = monthlyMap.get(m)!;
      return {
        month: mm.month,
        label: mm.label,
        activeStudents: mm.activeSet.size,
        submissions: mm.submissions,
        acCount: mm.acCount,
        acRate: safePct(mm.acCount, mm.submissions),
        lessons: mm.lessons,
        quizzes: mm.quizzes,
        activeHours: Math.round((mm.activeSeconds / 3600) * 10) / 10,
      };
    }),
    classHighlights: {
      topPerformers,
      mostImproved,
      mostConsistent,
      needsAttention,
      hardestProblems,
      weakestSkills,
      strongestSkills,
      examViolationTypes,
    },
    classAveragePillars: {
      attendance: Math.round(pillarSum.attendance / n),
      solving: Math.round(pillarSum.solving / n),
      discipline: Math.round(pillarSum.discipline / n),
      focus: Math.round(pillarSum.focus / n),
      authenticity: Math.round(pillarSum.authenticity / n),
      mastery: Math.round(pillarSum.mastery / n),
    },
    students: rows.sort((a, b) => b.balancedScore - a.balancedScore || b.xp - a.xp),
  };
}
