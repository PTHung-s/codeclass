import api from "./api";

export type JourneyPeriod = "all" | "30d" | "90d" | "year";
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
  persona: {
    key: string;
    title: string;
    subtitle: string;
    tagline: string;
    accent: string;
    mochiExpr: "idle" | "happy" | "excited" | "coding" | "dance" | "wave" | "thinking" | "love";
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
    flaggedItems?: Array<{
      problemTitle: string;
      verdict: "suspected_copy" | "suspected_ai";
      suspicionScore: number;
      peerSimilarity: number | null;
      reason: string;
      submittedAt: string;
    }>;
  };
  examViolationTypes?: Array<{ type: string; count: number }>;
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
  personaKey: string;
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
  archetypeDistribution: Array<{ key: string; label: string; count: number; pct: number; accent: string }>;
  masteryBands: Array<{ label: string; min: number; max: number; count: number; pct: number; color: string }>;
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

export const JOURNEY_PERIOD_OPTIONS: Array<{ id: JourneyPeriod; label: string }> = [
  { id: "all", label: "Toàn hành trình" },
  { id: "year", label: "Năm nay" },
  { id: "90d", label: "90 ngày" },
  { id: "30d", label: "30 ngày" },
];

export const PILLAR_LABELS: Array<{ key: keyof JourneyPillars; label: string }> = [
  { key: "attendance", label: "Chuyên cần" },
  { key: "solving", label: "Giải bài" },
  { key: "discipline", label: "Kỷ luật" },
  { key: "focus", label: "Tập trung" },
  { key: "authenticity", label: "Tự lập" },
  { key: "mastery", label: "Năng lực" },
];

export async function fetchMyJourney(period: JourneyPeriod = "all"): Promise<StudentJourneyPayload> {
  const { data } = await api.get<StudentJourneyPayload>("/journey/me", { params: { period } });
  return data;
}

export async function fetchStudentJourney(studentId: string, period: JourneyPeriod = "all"): Promise<StudentJourneyPayload> {
  const { data } = await api.get<StudentJourneyPayload>(`/journey/student/${encodeURIComponent(studentId)}`, {
    params: { period },
  });
  return data;
}

export async function fetchTeacherJourneyOverview(params: {
  period?: JourneyPeriod;
  classGroupId?: string;
  courseId?: string;
}): Promise<TeacherJourneyOverviewPayload> {
  const { data } = await api.get<TeacherJourneyOverviewPayload>("/journey/teacher/overview", {
    params: {
      period: params.period || "all",
      ...(params.classGroupId ? { classGroupId: params.classGroupId } : {}),
      ...(params.courseId ? { courseId: params.courseId } : {}),
    },
  });
  return data;
}
