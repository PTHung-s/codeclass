import api, { type DailyStudyPlan } from "./api";

export type RiskLevel = "on_track" | "watch" | "at_risk" | "inactive";
export type TargetTrack =
  | "auto"
  | "cpp_basic"
  | "python_basic"
  | "cp_foundation"
  | "hsg_city"
  | "hsg_national"
  | "review";
export type CoachingTone = "encouraging" | "direct" | "socratic" | "challenge";

export interface DetectedMisconceptionDTO {
  code: string;
  label: string;
  category: "syntax" | "logic" | "edge_case" | "complexity" | "style" | "concept";
  severity: number;
  occurrences: number;
  skillId?: string | null;
  evidenceSummary: string;
  coachingFix: string;
}

export interface CodeExampleDTO {
  source: string;
  title: string;
  language: "cpp" | "python";
  verdict: string;
  snippet: string;
  observation: string;
}

export interface CodeStyleDTO {
  sampleCount: number;
  languages: { cpp: number; python: number };
  preferredLanguage: "cpp" | "python" | "mixed";
  namingStyle: string;
  avgIdentifierLen: number;
  meaningfulNameRatio: number;
  structureStyle: string;
  helperFunctionRate: number;
  avgLinesPerSolution: number;
  indentationConsistency: number;
  commentRate: number;
  cppHabits: {
    usesBitsStdcppRate: number;
    usesFastIoRate: number;
    usesLongLongRate: number;
    usesUsingNamespaceStdRate: number;
    usesCinCoutRate: number;
    usesScanfPrintfRate: number;
    usesEndlInLoopCount: number;
    usesGlobalArraysRate: number;
    recursionRate: number;
    stlUsageRate: number;
    uninitializedVarCount: number;
  };
  pythonHabits: {
    usesSysStdinRate: number;
    usesListCompRate: number;
    usesFunctionsRate: number;
    usesTypeHintsRate: number;
    usesInputInLoopCount: number;
  };
  debuggingHabit: string;
  telemetry: {
    avgAttemptsToAc: number;
    firstTryAcRate: number;
    quickResubmitRate: number;
    hintRevealRate: number;
    avgActiveSeconds: number;
    totalAttempts: number;
    solvedProblems: number;
  };
  verdictCounts: { ac: number; wa: number; tle: number; re: number; ce: number; mle: number };
  signatureHabits: string[];
  styleHeadline: string;
}

export type AuthorshipVerdict = "authentic" | "watch" | "suspected_ai" | "suspected_copy";
export type AuthorshipTeacherStatus = "pending" | "confirmed_cheating" | "confirmed_authentic" | "dismissed";

export interface AuthorshipReasonDTO {
  code: string;
  category: "ai_signal" | "style_drift" | "telemetry" | "peer_copy" | "context";
  label: string;
  detail: string;
  weight: number;
}

export interface JevAuthorshipDecisionDTO {
  model: string;
  authorshipChoice: "authentic" | "local_ide_paste" | "ai_generated" | "peer_copied" | "uncertain";
  authorshipProb: number;
  peerChoice?: "textbook_convergence" | "peer_copy" | "shared_external_source" | "independent" | null;
  peerProb?: number | null;
  copiedFromPeerProb?: number | null;
  rubricScore: number;
  costUsd?: number | null;
  latencyMs?: number;
  decidedAt: string;
}

export interface AuthorshipComparisonDTO {
  baselineSampleCount: number;
  baselineConfidence: "none" | "low" | "medium" | "high";
  baselineAvgIdLen: number;
  submissionAvgIdLen: number;
  baselineCommentPct: number;
  submissionCommentPct: number;
  baselineAvgLines: number;
  submissionLines: number;
  baselineHelperOrClass: string;
  submissionHelperOrClass: string;
  baselineAvgTypingSpeed: number | null;
  submissionTypingSpeed: number | null;
  pastedChars: number | null;
  activeTimeSeconds: number | null;
  pasteCount: number | null;
  editCount: number | null;
  jevDecision?: JevAuthorshipDecisionDTO | null;
}

export interface ForensicReportDTO {
  source: "ai" | "heuristic";
  verdictSummary: string;
  confidenceLabel: string;
  keyDifferences: string[];
  oralCheckQuestions: string[];
  generatedAt: string;
}

export interface CodeAuthorshipAuditDTO {
  id: string;
  sourceType: string;
  sourceId: string;
  problemId: string | null;
  problemTitle: string;
  language: string;
  verdict: AuthorshipVerdict;
  suspicionScore: number;
  styleDriftScore: number;
  aiSignalScore: number;
  telemetryScore: number;
  peerSimilarity: number | null;
  matchedStudentId: string | null;
  matchedStudentName: string | null;
  reasons: AuthorshipReasonDTO[];
  metrics: AuthorshipComparisonDTO | null;
  codeSnapshot: string | null;
  forensic: ForensicReportDTO | null;
  teacherStatus: AuthorshipTeacherStatus;
  teacherNote: string | null;
  reviewedAt: string | null;
  submittedAt: string;
}

export interface StudentBaselineStatsDTO {
  sampleCount: number;
  confidence: "none" | "low" | "medium" | "high";
  avgIdentifierLen: number;
  singleLetterRatio: number;
  commentLineRatio: number;
  helperFuncRate: number;
  classRate: number;
  avgLines: number;
  fastIoRate: number;
  usingNsRate: number;
  mainGuardRate: number;
  sysStdinBufferRate: number;
  advancedDsRate: number;
  operatorSpacingRatio: number;
  indentationConsistency: number;
  avgTypingSpeed: number | null;
  maxVerifiedDifficulty: "easy" | "medium" | "hard" | "unknown";
}

export interface StudentAuthorshipSectionDTO {
  authenticityScore: number;
  flaggedCount: number;
  baseline: {
    overall: StudentBaselineStatsDTO;
    cpp: StudentBaselineStatsDTO;
    python: StudentBaselineStatsDTO;
    excludedSampleCount: number;
    typicalTraits: string[];
    updatedAt: string;
  } | null;
  trueCapabilitySummary: string | null;
  audits: CodeAuthorshipAuditDTO[];
}

export interface RecentFlaggedAuditDTO {
  id: string;
  studentId: string;
  studentName: string;
  avatarUrl: string | null;
  problemTitle: string;
  language: string;
  verdict: AuthorshipVerdict;
  suspicionScore: number;
  peerSimilarity: number | null;
  matchedStudentName: string | null;
  reasons: AuthorshipReasonDTO[];
  submittedAt: string;
}

export interface SupervisionStudentRow {
  id: string;
  fullName: string;
  nickname: string | null;
  avatarUrl: string | null;
  level: number;
  xp: number;
  streak: number;
  lastActiveAt: string | null;
  daysSinceActive: number | null;
  riskLevel: RiskLevel;
  riskScore: number;
  riskReasons: string[];
  authenticityScore: number;
  flaggedSubmissionCount: number;
  trueCapabilitySummary: string | null;
  archetype: string;
  preferredLanguage: "cpp" | "python" | "mixed";
  styleHeadline: string;
  debuggingHabit: string;
  overallMastery: number;
  evidencedSkillCount: number;
  dueForReviewCount: number;
  overdueAssignments: number;
  topWeaknesses: Array<{ tag: string; severity: number; category: string }>;
  teacherDirective: string | null;
  todayPlan: {
    id: string;
    day: string;
    status: string;
    focusTitle: string | null;
    generatedBy: string;
    completedCount: number;
    totalCount: number;
    hasTeacherNote: boolean;
    items: Array<{
      id: string;
      status: string;
      category: string;
      title: string;
      verifiedByActivity: boolean;
      pinnedByTeacher: boolean;
    }>;
  } | null;
}

export interface SupervisionOverviewResponse {
  day: string;
  summary: {
    totalStudents: number;
    onTrackCount: number;
    watchCount: number;
    atRiskCount: number;
    inactiveCount: number;
    activeCourses: number;
    totalCourses: number;
    todayPlansTotal: number;
    todayPlansCompleted: number;
    todayItemsCompleted: number;
    todayItemsTotal: number;
    avgMastery: number;
    totalActiveMisconceptions: number;
    flaggedSubmissionsTotal: number;
    studentsWithFlagsCount: number;
  };
  actionItems: {
    examsNeedsReview: number;
    openBugReports: number;
    pendingRedemptions: number;
    pendingHackTests: number;
  };
  topSkillBottlenecks: Array<{
    skillId: string;
    name: string;
    topicName: string;
    affectedCount: number;
    avgMastery: number;
  }>;
  topMisconceptions: Array<{
    code: string;
    label: string;
    category: string;
    affectedCount: number;
  }>;
  recentFlaggedAudits: RecentFlaggedAuditDTO[];
  urgentStudents: SupervisionStudentRow[];
  students: SupervisionStudentRow[];
  courses: Array<{ id: string; title: string; status: string; kind: string }>;
  classGroups: Array<{ id: string; name: string }>;
}

export interface StudentDossierResponse {
  student: {
    id: string;
    fullName: string;
    nickname: string | null;
    email: string;
    avatarUrl: string | null;
    xp: number;
    tokenBalance: number;
    status: string;
    lastLoginAt: string | null;
    levelInfo: { level: number; title?: string; progressPct?: number };
  };
  profile: {
    userId: string;
    targetTrack: TargetTrack;
    dailyMinutesBudget: number;
    focusSkillIds: string[];
    coachingTone: CoachingTone;
    teacherDirective: string | null;
    autoDailyPlanEnabled: boolean;
    archetype: string;
    preferredLanguage: "cpp" | "python" | "mixed";
    aiPersonaSummary: string;
    aiNextFocus: string;
    riskLevel: RiskLevel;
    riskScore: number;
    riskReasons: string[];
    authenticityScore: number;
    flaggedSubmissionCount: number;
    trueCapabilitySummary: string | null;
    analysisSource: "ai" | "heuristic";
    lastAnalyzedAt: string | null;
  };
  codeStyle: CodeStyleDTO | null;
  codeExamples: CodeExampleDTO[];
  misconceptions: DetectedMisconceptionDTO[];
  knowledgeSummary: {
    overallMastery: number;
    evidencedSkillCount: number;
    totalSkillCount: number;
    strongCount: number;
    developingCount: number;
    weakCount: number;
    dueForReviewCount: number;
    strongestSkills: Array<{ skillId: string; name: string; topicName: string; masteryPct: number }>;
    weakestSkills: Array<{ skillId: string; name: string; topicName: string; masteryPct: number; trend: string; dueForReview: boolean }>;
    dueSkills: Array<{ skillId: string; name: string; topicName: string; retentionPct: number }>;
    planAdherence14d: { completedPlans: number; totalPlans: number; completedItems: number; totalItems: number; ratePct: number };
    overdueAssignments: number;
    pendingAssignments: number;
    videosCompleted: number;
    lessonsCompleted: number;
    projectStagesPassed: number;
    lastActiveAt: string | null;
    daysSinceActive: number | null;
  } | null;
  weaknessTags: Array<{
    id: string;
    tag: string;
    severity: number;
    status: string;
    source: string;
    skillId: string | null;
    category: string;
    evidenceSummary: string | null;
    remediationHint: string | null;
    lastSeenAt: string;
  }>;
  todayPlan: DailyStudyPlan | null;
  planHistory: DailyStudyPlan[];
  coachingNotes: Array<{
    id: string;
    type: string;
    message: string;
    visibleToStudent: boolean;
    planDay: string | null;
    createdAt: string;
    author: { id: string; fullName: string; nickname: string | null; role: string };
  }>;
  availableSkills: Array<{ skillId: string; name: string; topicName: string }>;
  authorship?: StudentAuthorshipSectionDTO;
}

export interface CatalogMissionItem {
  key: string;
  category: string;
  title: string;
  subtitle: string;
  actionUrl: string;
  estimatedMinutes: number;
  difficulty?: string | null;
  problemId?: string;
  lessonId?: string;
  quizId?: string;
  videoKey?: string;
  projectId?: string;
  projectStageId?: string;
  skillId?: string | null;
}

export interface StudentSelfAiProfile {
  archetype: string;
  preferredLanguage: "cpp" | "python" | "mixed";
  aiPersonaSummary: string;
  aiNextFocus: string;
  dailyMinutesBudget: number;
  targetTrack: string;
  styleHeadline: string;
  signatureHabits: string[];
  debuggingHabit: string;
  topFocusTips: Array<{ label: string; category: string; fix: string }>;
  analysisSource: "ai" | "heuristic";
  lastAnalyzedAt: string | null;
}

export const TRACK_LABELS: Record<TargetTrack, string> = {
  auto: "Tự động theo năng lực",
  cpp_basic: "C++ Cơ bản",
  python_basic: "Python Cơ bản",
  cp_foundation: "Lập trình thi đấu nhập môn",
  hsg_city: "HSG Tỉnh / Thành phố",
  hsg_national: "HSG Quốc gia",
  review: "Ôn tập củng cố nền tảng",
};

export const TONE_LABELS: Record<CoachingTone, string> = {
  encouraging: "Động viên nhẹ nhàng",
  direct: "Thẳng thắn, súc tích",
  socratic: "Gợi mở tư duy",
  challenge: "Thử thách bứt phá",
};

export const RISK_META: Record<RiskLevel, { label: string; badgeClass: string; dotClass: string }> = {
  at_risk: {
    label: "Nguy cơ cao",
    badgeClass: "border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-300",
    dotClass: "bg-red-500",
  },
  watch: {
    label: "Cần chú ý",
    badgeClass: "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300",
    dotClass: "bg-amber-500",
  },
  inactive: {
    label: "Ngừng học",
    badgeClass: "border-slate-500/30 bg-slate-500/10 text-slate-700 dark:text-slate-300",
    dotClass: "bg-slate-400",
  },
  on_track: {
    label: "Ổn định",
    badgeClass: "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
    dotClass: "bg-emerald-500",
  },
};

export const CATEGORY_LABELS: Record<string, string> = {
  warmup: "Khởi động",
  video: "Video",
  lesson: "Bài học",
  practice: "Bài tập",
  style_drill: "Luyện style",
  quiz: "Quiz",
  project: "Xưởng dự án",
  review: "Ôn tập",
  custom: "Giao riêng",
};

export const MISCONCEPTION_CATEGORY_LABELS: Record<string, string> = {
  syntax: "Cú pháp",
  logic: "Logic",
  edge_case: "Biên / Tràn số",
  complexity: "Hiệu năng",
  style: "Style code",
  concept: "Khái niệm",
};

export async function fetchSupervisionOverview(params: {
  courseId?: string;
  classGroupId?: string;
  riskLevel?: string;
  search?: string;
  sortBy?: string;
} = {}) {
  const { data } = await api.get<SupervisionOverviewResponse>("/supervision/overview", { params });
  return data;
}

export async function fetchAssignableCatalog(q: string, type = "all") {
  const { data } = await api.get<{ items: CatalogMissionItem[] }>("/supervision/catalog", { params: { q, type } });
  return data.items;
}

export async function batchGenerateDailyPlans(body: {
  courseId?: string;
  classGroupId?: string;
  forceRegenerate?: boolean;
  useAi?: boolean;
} = {}) {
  const { data } = await api.post<{ generated: number; failed: number; total: number; day: string }>(
    "/supervision/batch-generate-plans",
    body,
  );
  return data;
}

export async function fetchStudentDossier(studentId: string) {
  const { data } = await api.get<StudentDossierResponse>(`/supervision/students/${studentId}/dossier`);
  return data;
}

export async function triggerStudentAnalyze(studentId: string, forceLlm = true) {
  const { data } = await api.post<StudentDossierResponse>(`/supervision/students/${studentId}/analyze`, { forceLlm });
  return data;
}

export async function updateStudentAiProfile(
  studentId: string,
  payload: Partial<{
    targetTrack: TargetTrack;
    dailyMinutesBudget: number;
    focusSkillIds: string[];
    coachingTone: CoachingTone;
    teacherDirective: string | null;
    autoDailyPlanEnabled: boolean;
  }>,
) {
  const { data } = await api.patch<StudentDossierResponse>(`/supervision/students/${studentId}/profile`, payload);
  return data;
}

export async function generateStudentDailyPlan(
  studentId: string,
  opts: { day?: string; forceRegenerate?: boolean; useAi?: boolean } = {},
) {
  const { data } = await api.post<{ plan: DailyStudyPlan }>(
    `/supervision/students/${studentId}/daily-plan/generate`,
    opts,
  );
  return data.plan;
}

export async function addStudentDailyPlanItem(studentId: string, payload: Record<string, unknown>) {
  const { data } = await api.post<{ plan: DailyStudyPlan }>(
    `/supervision/students/${studentId}/daily-plan/items`,
    payload,
  );
  return data.plan;
}

export async function updateStudentDailyPlanItem(
  studentId: string,
  itemId: string,
  payload: Partial<{
    title: string;
    reason: string | null;
    coachingTip: string | null;
    estimatedMinutes: number;
    pinnedByTeacher: boolean;
    status: "pending" | "completed" | "skipped";
    position: number;
  }>,
) {
  const { data } = await api.patch<{ plan: DailyStudyPlan }>(
    `/supervision/students/${studentId}/daily-plan/items/${itemId}`,
    payload,
  );
  return data.plan;
}

export async function deleteStudentDailyPlanItem(studentId: string, itemId: string) {
  const { data } = await api.delete<{ plan: DailyStudyPlan }>(
    `/supervision/students/${studentId}/daily-plan/items/${itemId}`,
  );
  return data.plan;
}

export async function saveStudentPlanNote(studentId: string, note: string, day?: string) {
  const { data } = await api.put<{ plan: DailyStudyPlan }>(
    `/supervision/students/${studentId}/daily-plan/note`,
    { note, day },
  );
  return data.plan;
}

export async function addStudentCoachingNote(
  studentId: string,
  payload: { type: string; message: string; visibleToStudent: boolean; planDay?: string },
) {
  const { data } = await api.post(`/supervision/students/${studentId}/notes`, payload);
  return data.note;
}

export async function deleteStudentCoachingNote(studentId: string, noteId: string) {
  const { data } = await api.delete(`/supervision/students/${studentId}/notes/${noteId}`);
  return data;
}

export async function fetchMyAiProfile() {
  const { data } = await api.get<StudentSelfAiProfile | null>("/skills/my-ai-profile");
  return data;
}

export async function scanStudentAuthorship(studentId: string) {
  const { data } = await api.post<StudentDossierResponse>(`/supervision/students/${studentId}/authorship/scan`);
  return data;
}

export async function batchScanClassAuthorship(payload?: {
  courseId?: string;
  classGroupId?: string;
  limit?: number;
}) {
  const { data } = await api.post<{
    scanned: number;
    failed: number;
    total: number;
    flaggedTotal: number;
    jevAvailable: boolean;
  }>("/supervision/batch-scan-authorship", payload || {});
  return data;
}

export async function runAuthorshipForensic(auditId: string) {
  const { data } = await api.post<{ audit: CodeAuthorshipAuditDTO; forensic: ForensicReportDTO }>(
    `/supervision/authorship/${auditId}/forensic`,
  );
  return data;
}

export async function reviewAuthorshipAudit(
  auditId: string,
  payload: { decision: "confirmed_cheating" | "confirmed_authentic" | "dismissed"; teacherNote?: string },
) {
  const { data } = await api.patch<{
    audit: CodeAuthorshipAuditDTO;
    authenticityScore: number;
    flaggedSubmissionCount: number;
    trueCapabilitySummary: string;
  }>(`/supervision/authorship/${auditId}/review`, payload);
  return data;
}
