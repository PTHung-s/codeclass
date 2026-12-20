import prisma from "../utils/prisma";
import { vnDayKey, vnStartOfDay } from "../utils/vnTime";
import { getLevelInfo } from "../utils/xp";
import { getStreak, getStreakByUser } from "../utils/xpLedger";
import { SKILL_SEEDS } from "../utils/skillGraph";
import { getSkillStates, type SkillState } from "./skillMastery";
import { collectStudentReportMetrics } from "./weeklyReportService";
import {
  analyzeStudentCodeStyle,
  type CodeExampleExcerpt,
  type CodeStyleAnalysis,
  type DetectedMisconception,
} from "./codeStyleAnalyzer";
import { callLlmJson, canCallLlmSafely } from "./llmJson";
import {
  scanStudentAuthorshipHistory,
  type AuthorshipReason,
  type AuthorshipComparison,
  type ForensicLlmReport,
  type StudentBaselineFingerprint,
} from "./codeAuthorship";

const VALID_SKILL_IDS = new Set(SKILL_SEEDS.map((s) => s.skillId));
const SKILL_TOPIC_MAP = new Map(SKILL_SEEDS.map((s) => [s.skillId, s.topicName]));
const STALE_PROFILE_MS = 12 * 60 * 60 * 1000;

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

export interface KnowledgeSummary {
  overallMastery: number; // 0..100
  evidencedSkillCount: number;
  totalSkillCount: number;
  strongCount: number;
  developingCount: number;
  weakCount: number;
  dueForReviewCount: number;
  strongestSkills: Array<{ skillId: string; name: string; topicName: string; masteryPct: number }>;
  weakestSkills: Array<{ skillId: string; name: string; topicName: string; masteryPct: number; trend: string; dueForReview: boolean }>;
  dueSkills: Array<{ skillId: string; name: string; topicName: string; retentionPct: number }>;
  planAdherence14d: {
    completedPlans: number;
    totalPlans: number;
    completedItems: number;
    totalItems: number;
    ratePct: number;
  };
  overdueAssignments: number;
  pendingAssignments: number;
  videosCompleted: number;
  lessonsCompleted: number;
  projectStagesPassed: number;
  lastActiveAt: string | null;
  daysSinceActive: number | null;
}

export interface StudentProfileDTO {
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
}

function safeParseJson<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function determineArchetype(
  style: CodeStyleAnalysis,
  knowledge: KnowledgeSummary,
  flaggedSubmissionCount = 0,
  authenticityScore = 100,
): { archetype: string; summary: string; nextFocus: string } {
  if (flaggedSubmissionCount >= 2 || authenticityScore < 65) {
    return {
      archetype: "Cần kiểm chứng thực lực tự code",
      summary: `Phát hiện ${flaggedSubmissionCount} bài nộp có dấu hiệu nghi vấn AI hoặc copy code (độ tin cậy ${authenticityScore}%). Cần trao đổi vấn đáp trước khi kết luận năng lực.`,
      nextFocus: "Dùng bộ câu hỏi vấn đáp trong mục Kiểm tra tính xác thực code để xác nhận các bài bị đánh dấu.",
    };
  }
  if (knowledge.daysSinceActive !== null && knowledge.daysSinceActive >= 7) {
    return {
      archetype: "Cần kéo lại nhịp học",
      summary: `Đã ${knowledge.daysSinceActive} ngày chưa có hoạt động mới. Cần một lộ trình khởi động nhẹ (15–20 phút) để nối lại mạch học.`,
      nextFocus: "Bắt đầu bằng 1 video ngắn và 1 bài khởi động dễ để lấy lại tự tin và streak.",
    };
  }
  if (knowledge.evidencedSkillCount === 0 && style.sampleCount === 0) {
    return {
      archetype: "Người mới khởi hành",
      summary: "Chưa có dữ liệu làm bài và code mẫu. Hệ thống đang sẵn sàng theo dõi tiến độ từ buổi học đầu tiên.",
      nextFocus: "Hoàn thành 1 bài học mở đầu, xem 1 video nền tảng và giải bài tập dễ đầu tiên.",
    };
  }
  if (style.debuggingHabit === "trial_and_error_submitter") {
    return {
      archetype: "Coder nhanh tay, cần chậm lại kiểm thử",
      summary: `Nộp bài khá nhanh (${style.telemetry.quickResubmitRate}% lần nộp lại dưới 45s, TB ${style.telemetry.avgAttemptsToAc.toFixed(1)} lần/AC). Nắm ý tưởng được nhưng dễ mất điểm do biên và thiếu dry-run.`,
      nextFocus: "Rèn thói quen chạy tay 2 test biên trước khi nộp và xử lý dứt điểm lỗi lặp lại.",
    };
  }
  if (style.debuggingHabit === "hint_reliant") {
    return {
      archetype: "Học chắc nhưng còn phụ thuộc gợi ý",
      summary: `Thường mở gợi ý sớm (${style.telemetry.hintRevealRate}% bài). Hiểu lý thuyết tốt khi có khung sẵn nhưng cần tự phân tích đề độc lập hơn.`,
      nextFocus: "Thử tự viết ý tưởng/giả mã 5 phút trước khi xem gợi ý hoặc chuyển sang bài tự luyện tương đương.",
    };
  }
  if (knowledge.overallMastery >= 75 && style.structureStyle === "clean_modular") {
    return {
      archetype: "Tư duy hệ thống, code sạch",
      summary: `Làm chủ kiến thức tốt (${knowledge.overallMastery}%), tách hàm rõ ràng (${style.helperFunctionRate}% bài) và ít lỗi vặt. Sẵn sàng cho thử thách khó hơn.`,
      nextFocus: "Nâng độ khó lên bài medium/hard, tối ưu độ phức tạp và mở rộng sang chủ đề kế tiếp.",
    };
  }
  if (knowledge.overallMastery >= 70) {
    return {
      archetype: "Tiến bộ vững, có thể tối ưu style code",
      summary: `Nắm kiến thức nền khá ổn (${knowledge.overallMastery}% trên ${knowledge.evidencedSkillCount} kỹ năng). ${style.styleHeadline}.`,
      nextFocus:
        style.detectedMisconceptions.length > 0
          ? `Khắc phục "${style.detectedMisconceptions[0].label}" và duy trì tách hàm gọn.`
          : "Ôn lại các kỹ năng sắp quên và làm thêm 1–2 bài ứng dụng trung cấp.",
    };
  }
  if (knowledge.dueForReviewCount >= 3) {
    return {
      archetype: "Học nhanh nhưng dễ quên",
      summary: `Có ${knowledge.dueForReviewCount} kỹ năng đến hạn ôn lại theo đường cong quên. Cần củng cố lặp lại ngắt quãng trước khi học bài mới.`,
      nextFocus: "Ưu tiên 1 lượt quiz/ôn tập các kỹ năng sắp quên rồi giải lại 1 bài áp dụng.",
    };
  }
  if (knowledge.weakCount >= 3) {
    return {
      archetype: "Cần củng cố nền tảng cốt lõi",
      summary: `Hiện có ${knowledge.weakCount} kỹ năng dưới 50% (điểm làm chủ TB ${knowledge.overallMastery}%). Nên giảm nhịp bài khó và quay lại nắm chắc khái niệm gốc.`,
      nextFocus:
        knowledge.weakestSkills[0]
          ? `Tập trung củng cố "${knowledge.weakestSkills[0].name}" bằng video trực quan → bài dễ.`
          : "Hoàn thành chuỗi bài tập nền tảng ngắn mỗi ngày.",
    };
  }
  return {
    archetype: "Đang xây nhịp học ổn định",
    summary: `Điểm làm chủ TB ${knowledge.overallMastery}% trên ${knowledge.evidencedSkillCount} kỹ năng. ${style.styleHeadline}.`,
    nextFocus:
      knowledge.weakestSkills[0]
        ? `Củng cố "${knowledge.weakestSkills[0].name}" và hoàn thành đều lộ trình ngày.`
        : "Duy trì nhịp học mỗi ngày với video, bài học, quiz và bài tập code.",
  };
}

function computeRisk(
  knowledge: KnowledgeSummary,
  style: CodeStyleAnalysis,
  streak: number,
  activeWeaknessCount: number,
  flaggedSubmissionCount = 0,
  authenticityScore = 100,
): { riskScore: number; riskLevel: RiskLevel; riskReasons: string[] } {
  let score = 0;
  const reasons: string[] = [];

  if (knowledge.daysSinceActive !== null && knowledge.daysSinceActive >= 7) {
    score += 45;
    reasons.push(`Ngừng hoạt động ${knowledge.daysSinceActive} ngày`);
  } else if (knowledge.daysSinceActive !== null && knowledge.daysSinceActive >= 4) {
    score += 22;
    reasons.push(`${knowledge.daysSinceActive} ngày chưa học`);
  } else if (knowledge.daysSinceActive === null && knowledge.evidencedSkillCount === 0) {
    score += 18;
    reasons.push("Chưa bắt đầu làm bài");
  }

  if (knowledge.overdueAssignments > 0) {
    score += Math.min(25, knowledge.overdueAssignments * 12);
    reasons.push(`${knowledge.overdueAssignments} bài tập quá hạn`);
  }

  if (knowledge.evidencedSkillCount > 0 && knowledge.overallMastery < 45) {
    score += 25;
    reasons.push(`Điểm làm chủ thấp (${knowledge.overallMastery}%)`);
  } else if (knowledge.evidencedSkillCount > 0 && knowledge.overallMastery < 60) {
    score += 12;
    reasons.push(`Nền tảng chưa vững (${knowledge.overallMastery}%)`);
  }

  if (knowledge.weakCount >= 3) {
    score += 12;
    reasons.push(`${knowledge.weakCount} kỹ năng yếu (<50%)`);
  }

  if (knowledge.planAdherence14d.totalPlans >= 3 && knowledge.planAdherence14d.ratePct < 35) {
    score += 15;
    reasons.push(`Tỉ lệ hoàn thành lộ trình thấp (${knowledge.planAdherence14d.ratePct}%)`);
  }

  const highSeverityMistakes = style.detectedMisconceptions.filter((m) => m.severity >= 4).length;
  if (highSeverityMistakes >= 2) {
    score += 12;
    reasons.push(`${highSeverityMistakes} lỗi style/code mức cao`);
  } else if (activeWeaknessCount >= 4) {
    score += 8;
    reasons.push(`${activeWeaknessCount} thẻ điểm yếu đang mở`);
  }

  if (flaggedSubmissionCount >= 1) {
    score += Math.min(35, 18 + (flaggedSubmissionCount - 1) * 8);
    reasons.push(`${flaggedSubmissionCount} bài nộp nghi vấn AI/copy cần kiểm tra`);
  }

  if (streak === 0 && knowledge.daysSinceActive !== null && knowledge.daysSinceActive >= 2) {
    score += 6;
  }

  score = Math.max(0, Math.min(100, score));

  let riskLevel: RiskLevel = "on_track";
  if (knowledge.daysSinceActive !== null && knowledge.daysSinceActive >= 7) {
    riskLevel = "inactive";
  } else if (score >= 48 || flaggedSubmissionCount >= 2 || authenticityScore < 65) {
    riskLevel = "at_risk";
  } else if (score >= 22 || flaggedSubmissionCount >= 1) {
    riskLevel = "watch";
  }

  if (reasons.length === 0) {
    reasons.push("Nhịp học và mức nắm kiến thức ổn định");
  }
  return { riskScore: score, riskLevel, riskReasons: reasons.slice(0, 4) };
}

function buildKnowledgeSummary(
  skillStates: SkillState[],
  planRows: Array<{ status: string; items: Array<{ status: string }> }>,
  overdueAssignments: number,
  pendingAssignments: number,
  videosCompleted: number,
  lessonsCompleted: number,
  projectStagesPassed: number,
  lastActiveDate: Date | null,
): KnowledgeSummary {
  const evidenced = skillStates.filter((s) => s.hasEvidence);
  const overallMastery =
    evidenced.length > 0
      ? Math.round((evidenced.reduce((acc, s) => acc + s.mastery, 0) / evidenced.length) * 100)
      : 0;
  const strongCount = evidenced.filter((s) => s.mastery >= 0.75).length;
  const weakCount = evidenced.filter((s) => s.mastery < 0.5).length;
  const developingCount = evidenced.length - strongCount - weakCount;
  const due = evidenced.filter((s) => s.dueForReview);

  const strongestSkills = [...evidenced]
    .sort((a, b) => b.mastery - a.mastery)
    .slice(0, 4)
    .map((s) => ({
      skillId: s.skillId,
      name: s.name,
      topicName: SKILL_TOPIC_MAP.get(s.skillId) || "Tổng hợp",
      masteryPct: Math.round(s.mastery * 100),
    }));

  const weakestSkills = [...evidenced]
    .sort((a, b) => a.mastery - b.mastery)
    .slice(0, 5)
    .map((s) => ({
      skillId: s.skillId,
      name: s.name,
      topicName: SKILL_TOPIC_MAP.get(s.skillId) || "Tổng hợp",
      masteryPct: Math.round(s.mastery * 100),
      trend: s.trend,
      dueForReview: Boolean(s.dueForReview),
    }));

  const dueSkills = [...due]
    .sort((a, b) => (a.retentionRate ?? 1) - (b.retentionRate ?? 1))
    .slice(0, 4)
    .map((s) => ({
      skillId: s.skillId,
      name: s.name,
      topicName: SKILL_TOPIC_MAP.get(s.skillId) || "Tổng hợp",
      retentionPct: Math.round((s.retentionRate ?? 1) * 100),
    }));

  let completedPlans = 0;
  let completedItems = 0;
  let totalItems = 0;
  for (const p of planRows) {
    if (p.status === "completed") completedPlans += 1;
    for (const item of p.items) {
      if (item.status === "skipped") continue;
      totalItems += 1;
      if (item.status === "completed") completedItems += 1;
    }
  }

  const daysSinceActive = lastActiveDate
    ? Math.max(0, Math.floor((Date.now() - lastActiveDate.getTime()) / (24 * 60 * 60 * 1000)))
    : null;

  return {
    overallMastery,
    evidencedSkillCount: evidenced.length,
    totalSkillCount: skillStates.length || SKILL_SEEDS.length,
    strongCount,
    developingCount,
    weakCount,
    dueForReviewCount: due.length,
    strongestSkills,
    weakestSkills,
    dueSkills,
    planAdherence14d: {
      completedPlans,
      totalPlans: planRows.length,
      completedItems,
      totalItems,
      ratePct: totalItems > 0 ? Math.round((completedItems / totalItems) * 100) : 0,
    },
    overdueAssignments,
    pendingAssignments,
    videosCompleted,
    lessonsCompleted,
    projectStagesPassed,
    lastActiveAt: lastActiveDate ? lastActiveDate.toISOString() : null,
    daysSinceActive,
  };
}

function getLatestDate(dates: Array<Date | null | undefined>): Date | null {
  let latest: Date | null = null;
  for (const d of dates) {
    if (!d) continue;
    if (!latest || d.getTime() > latest.getTime()) latest = d;
  }
  return latest;
}

async function getStudentQuizMisconceptions(studentId: string): Promise<DetectedMisconception[]> {
  const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  const [wrongResponses, skillRows] = await Promise.all([
    prisma.quizQuestionResponse.findMany({
      where: { userId: studentId, isCorrect: false, createdAt: { gte: since } },
      select: { skillId: true, selectedIndex: true, responseTimeMs: true },
      orderBy: { createdAt: "desc" },
      take: 60,
    }),
    prisma.skill.findMany({ select: { skillId: true, name: true } }),
  ]);

  if (wrongResponses.length === 0) return [];
  const skillNameMap = new Map(skillRows.map((s) => [s.skillId, s.name]));
  const bySkill = new Map<string, { count: number; fastWrong: number }>();

  for (const r of wrongResponses) {
    if (!r.skillId) continue;
    const entry = bySkill.get(r.skillId) || { count: 0, fastWrong: 0 };
    entry.count += 1;
    if (r.responseTimeMs !== null && r.responseTimeMs > 0 && r.responseTimeMs < 5000) {
      entry.fastWrong += 1;
    }
    bySkill.set(r.skillId, entry);
  }

  const out: DetectedMisconception[] = [];
  for (const [skillId, stats] of bySkill.entries()) {
    if (stats.count < 2) continue;
    const name = skillNameMap.get(skillId) || skillId;
    out.push({
      code: `quiz_gap_${skillId.replace(/\./g, "_")}`,
      label: `Sai lặp lại: ${name}`,
      category: "concept",
      severity: stats.count >= 4 ? 4 : stats.count >= 3 ? 3 : 2,
      occurrences: stats.count,
      skillId,
      evidenceSummary: `Sai ${stats.count} câu quiz trong 30 ngày ở kỹ năng "${name}"${stats.fastWrong >= 2 ? ` (${stats.fastWrong} câu trả lời vội <5s)` : ""}.`,
      coachingFix: `Ôn lại phần mô hình/video của "${name}" và làm chậm lại từng lựa chọn trắc nghiệm.`,
    });
  }
  return out.sort((a, b) => b.occurrences - a.occurrences).slice(0, 4);
}

async function syncDetectedWeaknessTags(
  studentId: string,
  misconceptions: DetectedMisconception[],
): Promise<void> {
  const top = misconceptions.filter((m) => m.severity >= 2).slice(0, 6);
  if (top.length === 0) return;

  for (const m of top) {
    const tag = m.label.slice(0, 64).trim();
    if (!tag) continue;
    const existing = await prisma.studentWeaknessTag.findUnique({
      where: { userId_tag: { userId: studentId, tag } },
    });
    if (existing) {
      if (existing.source === "manual") continue;
      await prisma.studentWeaknessTag
        .update({
          where: { id: existing.id },
          data: {
            status: "active",
            severity: Math.max(existing.severity, Math.min(5, m.severity)),
            skillId: m.skillId && VALID_SKILL_IDS.has(m.skillId) ? m.skillId : existing.skillId,
            category: m.category,
            evidenceSummary: m.evidenceSummary,
            remediationHint: m.coachingFix,
            lastSeenAt: new Date(),
          },
        })
        .catch(() => {});
    } else {
      await prisma.studentWeaknessTag
        .create({
          data: {
            userId: studentId,
            tag,
            severity: Math.min(5, m.severity),
            status: "active",
            source: "ai",
            skillId: m.skillId && VALID_SKILL_IDS.has(m.skillId) ? m.skillId : null,
            category: m.category,
            evidenceSummary: m.evidenceSummary,
            remediationHint: m.coachingFix,
          },
        })
        .catch(() => {});
    }
  }
}

export async function analyzeStudentProfile(
  studentId: string,
  options: { forceLlm?: boolean; trigger?: string; authorshipLimit?: number } = {},
) {
  const now = new Date();
  const fourteenDaysAgo = new Date(now.getTime() - 14 * 24 * 60 * 60 * 1000);
  const fourteenDayKey = vnDayKey(fourteenDaysAgo);

  const [
    user,
    existingProfile,
    codeStyle,
    skillStates,
    quizMisconceptions,
    existingTags,
    recentPlans,
    assignmentLinks,
    catalogVideosDone,
    ytVideosDone,
    lessonsDone,
    projectsPassed,
    streak,
    latestSub,
    latestQuiz,
    latestLesson,
    latestVideo,
    latestProject,
  ] = await Promise.all([
    prisma.user.findUnique({
      where: { id: studentId },
      select: { id: true, fullName: true, nickname: true, xp: true, lastLoginAt: true },
    }),
    prisma.studentLearningProfile.findUnique({ where: { userId: studentId } }),
    analyzeStudentCodeStyle(studentId),
    getSkillStates(studentId),
    getStudentQuizMisconceptions(studentId),
    prisma.studentWeaknessTag.findMany({
      where: { userId: studentId },
      orderBy: [{ status: "asc" }, { severity: "desc" }],
    }),
    prisma.dailyStudyPlan.findMany({
      where: { userId: studentId, day: { gte: fourteenDayKey } },
      include: { items: { select: { status: true } } },
      orderBy: { day: "desc" },
    }),
    prisma.assignmentStudent.findMany({
      where: { studentId },
      include: { assignment: { select: { deadline: true } } },
    }),
    prisma.catalogVideoProgress.count({ where: { userId: studentId, completed: true } }),
    prisma.learningVideoProgress.count({ where: { userId: studentId, completed: true } }),
    prisma.lessonProgress.count({ where: { userId: studentId } }),
    prisma.projectProgress.count({ where: { userId: studentId, passed: true } }),
    getStreak(studentId),
    prisma.problemSubmission.findFirst({
      where: { studentId },
      orderBy: { createdAt: "desc" },
      select: { createdAt: true },
    }),
    prisma.quizAttempt.findFirst({
      where: { userId: studentId },
      orderBy: { createdAt: "desc" },
      select: { createdAt: true },
    }),
    prisma.lessonProgress.findFirst({
      where: { userId: studentId },
      orderBy: { completedAt: "desc" },
      select: { completedAt: true },
    }),
    prisma.catalogVideoProgress.findFirst({
      where: { userId: studentId },
      orderBy: { updatedAt: "desc" },
      select: { updatedAt: true },
    }),
    prisma.projectProgress.findFirst({
      where: { userId: studentId },
      orderBy: { updatedAt: "desc" },
      select: { updatedAt: true },
    }),
  ]);

  if (!user) throw new Error("Student not found");

  let overdueAssignments = 0;
  let pendingAssignments = 0;
  for (const link of assignmentLinks) {
    if (link.completedAt) continue;
    pendingAssignments += 1;
    if (link.assignment.deadline && link.assignment.deadline.getTime() < now.getTime()) {
      overdueAssignments += 1;
    }
  }

  const lastActiveDate = getLatestDate([
    latestSub?.createdAt,
    latestQuiz?.createdAt,
    latestLesson?.completedAt,
    latestVideo?.updatedAt,
    latestProject?.updatedAt,
    user.lastLoginAt,
  ]);

  const knowledge = buildKnowledgeSummary(
    skillStates,
    recentPlans,
    overdueAssignments,
    pendingAssignments,
    catalogVideosDone + ytVideosDone,
    lessonsDone,
    projectsPassed,
    lastActiveDate,
  );

  // Merge code misconceptions + quiz misconceptions
  const mergedMisconceptions = [...codeStyle.detectedMisconceptions, ...quizMisconceptions]
    .sort((a, b) => b.severity - a.severity || b.occurrences - a.occurrences)
    .slice(0, 10);

  await syncDetectedWeaknessTags(studentId, mergedMisconceptions);

  const authorshipLimit = Math.max(5, Math.min(50, options.authorshipLimit ?? 25));
  const authorshipResult = await scanStudentAuthorshipHistory(studentId, authorshipLimit).catch(() => ({
    authenticityScore: existingProfile?.authenticityScore ?? 100,
    flaggedSubmissionCount: existingProfile?.flaggedSubmissionCount ?? 0,
    baseline: null as StudentBaselineFingerprint | null,
    trueCapabilitySummary: existingProfile?.trueCapabilitySummary ?? null,
    audits: [],
  }));

  const activeTagCount = existingTags.filter((t) => t.status === "active").length;
  const { riskScore, riskLevel, riskReasons } = computeRisk(
    knowledge,
    codeStyle,
    streak,
    activeTagCount,
    authorshipResult.flaggedSubmissionCount,
    authorshipResult.authenticityScore,
  );
  const heuristicPersona = determineArchetype(
    codeStyle,
    knowledge,
    authorshipResult.flaggedSubmissionCount,
    authorshipResult.authenticityScore,
  );

  let archetype = heuristicPersona.archetype;
  let aiPersonaSummary = heuristicPersona.summary;
  let aiNextFocus = heuristicPersona.nextFocus;
  let analysisSource: "ai" | "heuristic" = "heuristic";

  const shouldTryLlm =
    Boolean(options.forceLlm) &&
    (codeStyle.sampleCount > 0 || knowledge.evidencedSkillCount > 0) &&
    (await canCallLlmSafely());

  if (shouldTryLlm) {
    const excerptText = codeStyle.codeExamples
      .slice(0, 2)
      .map((ex, i) => `Mẫu ${i + 1} (${ex.language}, ${ex.verdict} - ${ex.title}):\n${ex.snippet}`)
      .join("\n\n");

    const promptPayload = {
      student: { name: user.nickname || user.fullName, level: getLevelInfo(user.xp).level, streak },
      teacherDirective: existingProfile?.teacherDirective || null,
      targetTrack: existingProfile?.targetTrack || "auto",
      knowledge: {
        overallMastery: knowledge.overallMastery,
        weakestSkills: knowledge.weakestSkills.map((s) => `${s.name} (${s.masteryPct}%)`),
        dueSkills: knowledge.dueSkills.map((s) => `${s.name} (giữ ${s.retentionPct}%)`),
        overdueAssignments: knowledge.overdueAssignments,
        planAdherence14dPct: knowledge.planAdherence14d.ratePct,
      },
      codeStyle: {
        preferredLanguage: codeStyle.preferredLanguage,
        namingStyle: codeStyle.namingStyle,
        structureStyle: codeStyle.structureStyle,
        debuggingHabit: codeStyle.debuggingHabit,
        verdicts: codeStyle.verdictCounts,
        habits: codeStyle.signatureHabits,
      },
      misconceptions: mergedMisconceptions.slice(0, 5).map((m) => `${m.label}: ${m.evidenceSummary}`),
      excerpts: excerptText || "Chưa có",
      activeTags: existingTags.filter((t) => t.status === "active").map((t) => t.tag),
    };

    const llmRes = await callLlmJson<{
      archetype?: string;
      personaSummary?: string;
      nextFocus?: string;
      improvedTags?: string[];
      extraTags?: Array<{ tag?: string; category?: string; hint?: string }>;
    }>({
      userId: studentId,
      mode: "student_intelligence",
      temperature: 0.25,
      maxTokens: 700,
      timeoutMs: 22_000,
      messages: [
        {
          role: "system",
          content: `Bạn là cố vấn sư phạm lập trình (C++/Python). Hãy đọc dữ liệu thật (điểm kỹ năng, thói quen code, mẫu code, lỗi lặp lại, chỉ đạo giáo viên) và trả về JSON ngắn gọn, thực tế, KHÔNG bịa dữ liệu:
{
  "archetype": "3-6 từ mô tả chân dung học sinh",
  "personaSummary": "2-3 câu tiếng Việt súc tích về kiến thức + style code + thói quen debug",
  "nextFocus": "1-2 câu hành động cụ thể nhất cho 3 ngày tới",
  "improvedTags": ["tên tag cũ đã hết lỗi nếu dữ liệu chứng minh rõ, hoặc rỗng"],
  "extraTags": [{"tag": "lỗi cụ thể 2-5 từ", "category": "syntax|logic|edge_case|complexity|style|concept", "hint": "cách sửa 1 câu"}]
}`,
        },
        { role: "user", content: JSON.stringify(promptPayload) },
      ],
    });

    if (llmRes?.data) {
      if (typeof llmRes.data.archetype === "string" && llmRes.data.archetype.trim().length >= 4) {
        archetype = llmRes.data.archetype.trim().slice(0, 60);
      }
      if (typeof llmRes.data.personaSummary === "string" && llmRes.data.personaSummary.trim().length >= 12) {
        aiPersonaSummary = llmRes.data.personaSummary.trim().slice(0, 500);
      }
      if (typeof llmRes.data.nextFocus === "string" && llmRes.data.nextFocus.trim().length >= 8) {
        aiNextFocus = llmRes.data.nextFocus.trim().slice(0, 320);
      }
      analysisSource = "ai";

      if (Array.isArray(llmRes.data.improvedTags)) {
        for (const t of llmRes.data.improvedTags.slice(0, 3)) {
          if (typeof t !== "string" || !t.trim()) continue;
          await prisma.studentWeaknessTag
            .updateMany({
              where: { userId: studentId, tag: t.trim(), status: "active", source: "ai" },
              data: { status: "improved", lastSeenAt: new Date() },
            })
            .catch(() => {});
        }
      }
      if (Array.isArray(llmRes.data.extraTags)) {
        for (const item of llmRes.data.extraTags.slice(0, 3)) {
          if (!item || typeof item.tag !== "string" || item.tag.trim().length < 3) continue;
          const cleanTag = item.tag.trim().slice(0, 64);
          const cat = ["syntax", "logic", "edge_case", "complexity", "style", "concept"].includes(
            String(item.category || ""),
          )
            ? String(item.category)
            : "concept";
          await prisma.studentWeaknessTag
            .upsert({
              where: { userId_tag: { userId: studentId, tag: cleanTag } },
              update: {
                status: "active",
                category: cat,
                remediationHint: typeof item.hint === "string" ? item.hint.slice(0, 240) : undefined,
                lastSeenAt: new Date(),
              },
              create: {
                userId: studentId,
                tag: cleanTag,
                severity: 2,
                status: "active",
                source: "ai",
                category: cat,
                remediationHint: typeof item.hint === "string" ? item.hint.slice(0, 240) : null,
              },
            })
            .catch(() => {});
        }
      }
    }
  }

  const saved = await prisma.studentLearningProfile.upsert({
    where: { userId: studentId },
    update: {
      archetype,
      preferredLanguage: codeStyle.preferredLanguage,
      codeStyleJson: JSON.stringify(codeStyle),
      codeExamplesJson: JSON.stringify(codeStyle.codeExamples),
      misconceptionsJson: JSON.stringify(mergedMisconceptions),
      knowledgeSummaryJson: JSON.stringify(knowledge),
      aiPersonaSummary,
      aiNextFocus,
      riskLevel,
      riskScore,
      riskReasonsJson: JSON.stringify(riskReasons),
      authenticityScore: authorshipResult.authenticityScore,
      flaggedSubmissionCount: authorshipResult.flaggedSubmissionCount,
      ...(authorshipResult.baseline ? { baselineFingerprintJson: JSON.stringify(authorshipResult.baseline) } : {}),
      trueCapabilitySummary: authorshipResult.trueCapabilitySummary,
      analysisSource,
      lastAnalyzedAt: now,
    },
    create: {
      userId: studentId,
      archetype,
      preferredLanguage: codeStyle.preferredLanguage,
      codeStyleJson: JSON.stringify(codeStyle),
      codeExamplesJson: JSON.stringify(codeStyle.codeExamples),
      misconceptionsJson: JSON.stringify(mergedMisconceptions),
      knowledgeSummaryJson: JSON.stringify(knowledge),
      aiPersonaSummary,
      aiNextFocus,
      riskLevel,
      riskScore,
      riskReasonsJson: JSON.stringify(riskReasons),
      authenticityScore: authorshipResult.authenticityScore,
      flaggedSubmissionCount: authorshipResult.flaggedSubmissionCount,
      baselineFingerprintJson: authorshipResult.baseline ? JSON.stringify(authorshipResult.baseline) : "{}",
      trueCapabilitySummary: authorshipResult.trueCapabilitySummary,
      analysisSource,
      lastAnalyzedAt: now,
    },
  });

  return {
    profile: mapProfileRow(saved),
    codeStyle,
    codeExamples: codeStyle.codeExamples,
    misconceptions: mergedMisconceptions,
    knowledgeSummary: knowledge,
  };
}

function mapProfileRow(row: {
  userId: string;
  targetTrack: string;
  dailyMinutesBudget: number;
  focusSkillIdsJson: string;
  coachingTone: string;
  teacherDirective: string | null;
  autoDailyPlanEnabled: boolean;
  archetype: string | null;
  preferredLanguage: string;
  aiPersonaSummary: string | null;
  aiNextFocus: string | null;
  riskLevel: string;
  riskScore: number;
  riskReasonsJson: string;
  authenticityScore: number;
  flaggedSubmissionCount: number;
  trueCapabilitySummary: string | null;
  analysisSource: string;
  lastAnalyzedAt: Date | null;
}): StudentProfileDTO {
  return {
    userId: row.userId,
    targetTrack: (row.targetTrack || "auto") as TargetTrack,
    dailyMinutesBudget: row.dailyMinutesBudget || 35,
    focusSkillIds: safeParseJson<string[]>(row.focusSkillIdsJson, []),
    coachingTone: (row.coachingTone || "encouraging") as CoachingTone,
    teacherDirective: row.teacherDirective ?? null,
    autoDailyPlanEnabled: row.autoDailyPlanEnabled,
    archetype: row.archetype || "Đang phân tích",
    preferredLanguage: (row.preferredLanguage || "cpp") as "cpp" | "python" | "mixed",
    aiPersonaSummary: row.aiPersonaSummary || "",
    aiNextFocus: row.aiNextFocus || "",
    riskLevel: (row.riskLevel || "on_track") as RiskLevel,
    riskScore: row.riskScore || 0,
    riskReasons: safeParseJson<string[]>(row.riskReasonsJson, []),
    authenticityScore: row.authenticityScore ?? 100,
    flaggedSubmissionCount: row.flaggedSubmissionCount ?? 0,
    trueCapabilitySummary: row.trueCapabilitySummary ?? null,
    analysisSource: (row.analysisSource === "ai" ? "ai" : "heuristic"),
    lastAnalyzedAt: row.lastAnalyzedAt ? row.lastAnalyzedAt.toISOString() : null,
  };
}

export async function ensureFreshStudentProfile(studentId: string) {
  const existing = await prisma.studentLearningProfile.findUnique({ where: { userId: studentId } });
  const stale =
    !existing ||
    !existing.lastAnalyzedAt ||
    Date.now() - existing.lastAnalyzedAt.getTime() > STALE_PROFILE_MS;

  if (stale) {
    await analyzeStudentProfile(studentId, { forceLlm: false, trigger: "auto_refresh" });
    return prisma.studentLearningProfile.findUnique({ where: { userId: studentId } });
  }
  return existing;
}

const TEACHER_ONLY_TEXT_RE =
  /kiểm chứng|nghi vấn|copy code|dùng ai|độ tin cậy|vấn đáp|gian lận|chép bài|suspected_ai|suspected_copy/i;

export async function getStudentSafeAiInsight(studentId: string) {
  const row = await ensureFreshStudentProfile(studentId);
  if (!row) return null;
  const codeStyle = safeParseJson<Partial<CodeStyleAnalysis>>(row.codeStyleJson, {});
  const misconceptions = safeParseJson<DetectedMisconception[]>(row.misconceptionsJson, []);
  const hasTeacherFlag = (row.flaggedSubmissionCount ?? 0) > 0 || (row.authenticityScore ?? 100) < 65;

  const safeArchetype =
    !hasTeacherFlag && row.archetype && !TEACHER_ONLY_TEXT_RE.test(row.archetype)
      ? row.archetype
      : "Đang rèn phong cách lập trình";
  const safePersonaSummary =
    !hasTeacherFlag && row.aiPersonaSummary && !TEACHER_ONLY_TEXT_RE.test(row.aiPersonaSummary)
      ? row.aiPersonaSummary
      : "Hệ thống đang theo dõi tiến độ và thói quen viết code của bạn qua từng bài tập để gợi ý lộ trình sát nhất.";
  const safeNextFocus =
    !hasTeacherFlag && row.aiNextFocus && !TEACHER_ONLY_TEXT_RE.test(row.aiNextFocus)
      ? row.aiNextFocus
      : "Hoàn thành đều các video, bài học, quiz và bài tập code trong lộ trình mỗi ngày.";

  return {
    archetype: safeArchetype,
    preferredLanguage: (row.preferredLanguage || "cpp") as "cpp" | "python" | "mixed",
    aiPersonaSummary: safePersonaSummary,
    aiNextFocus: safeNextFocus,
    dailyMinutesBudget: row.dailyMinutesBudget,
    targetTrack: row.targetTrack,
    styleHeadline: codeStyle.styleHeadline || "",
    signatureHabits: Array.isArray(codeStyle.signatureHabits) ? codeStyle.signatureHabits.slice(0, 4) : [],
    debuggingHabit: codeStyle.debuggingHabit || "new_learner",
    topFocusTips: misconceptions.slice(0, 3).map((m) => ({
      label: m.label,
      category: m.category,
      fix: m.coachingFix,
    })),
    analysisSource: row.analysisSource === "ai" ? "ai" : "heuristic",
    lastAnalyzedAt: row.lastAnalyzedAt ? row.lastAnalyzedAt.toISOString() : null,
  };
}

export async function getStudentDossier(studentId: string) {
  const row = await ensureFreshStudentProfile(studentId);
  if (!row) return null;

  const today = vnDayKey();
  const fourteenDaysAgo = vnDayKey(new Date(Date.now() - 13 * 24 * 60 * 60 * 1000));
  const weekFrom = vnStartOfDay(new Date(Date.now() - 6 * 24 * 60 * 60 * 1000));

  const [student, weaknessTags, planHistory, coachingNotes, recentMetrics, skills, authorshipAudits] = await Promise.all([
    prisma.user.findUnique({
      where: { id: studentId },
      select: {
        id: true,
        fullName: true,
        nickname: true,
        email: true,
        avatarUrl: true,
        xp: true,
        tokenBalance: true,
        status: true,
        lastLoginAt: true,
      },
    }),
    prisma.studentWeaknessTag.findMany({
      where: { userId: studentId },
      orderBy: [{ status: "asc" }, { severity: "desc" }, { lastSeenAt: "desc" }],
    }),
    prisma.dailyStudyPlan.findMany({
      where: { userId: studentId, day: { gte: fourteenDaysAgo } },
      include: { items: { orderBy: { position: "asc" } } },
      orderBy: { day: "desc" },
    }),
    prisma.studentCoachingNote.findMany({
      where: { studentId },
      include: { author: { select: { id: true, fullName: true, nickname: true, role: true } } },
      orderBy: { createdAt: "desc" },
      take: 30,
    }),
    collectStudentReportMetrics(studentId, new Date(), weekFrom).catch(() => null),
    prisma.skill.findMany({ select: { skillId: true, name: true, topicName: true }, orderBy: [{ topicName: "asc" }, { orderIndex: "asc" }] }),
    prisma.codeAuthorshipAudit.findMany({
      where: { studentId },
      orderBy: [{ submittedAt: "desc" }],
      take: 25,
    }),
  ]);

  if (!student) return null;

  const todayPlan = planHistory.find((p) => p.day === today) || null;
  const codeStyle = safeParseJson<CodeStyleAnalysis | null>(row.codeStyleJson, null);
  const codeExamples = safeParseJson<CodeExampleExcerpt[]>(row.codeExamplesJson, []);
  const misconceptions = safeParseJson<DetectedMisconception[]>(row.misconceptionsJson, []);
  const knowledgeSummary = safeParseJson<KnowledgeSummary | null>(row.knowledgeSummaryJson, null);
  const baseline = safeParseJson<StudentBaselineFingerprint | null>(row.baselineFingerprintJson, null);

  const mappedAudits = authorshipAudits.map((a) => ({
    id: a.id,
    sourceType: a.sourceType,
    sourceId: a.sourceId,
    problemId: a.problemId,
    problemTitle: a.problemTitle,
    language: a.language,
    verdict: a.verdict,
    suspicionScore: a.suspicionScore,
    styleDriftScore: a.styleDriftScore,
    aiSignalScore: a.aiSignalScore,
    telemetryScore: a.telemetryScore,
    peerSimilarity: a.peerSimilarity,
    matchedStudentId: a.matchedStudentId,
    matchedStudentName: a.matchedStudentName,
    reasons: safeParseJson<AuthorshipReason[]>(a.reasonsJson, []),
    metrics: safeParseJson<AuthorshipComparison | null>(a.metricsJson, null),
    codeSnapshot: a.codeSnapshot,
    forensic: safeParseJson<ForensicLlmReport | null>(a.aiForensicJson, null),
    teacherStatus: a.teacherStatus,
    teacherNote: a.teacherNote,
    reviewedAt: a.reviewedAt ? a.reviewedAt.toISOString() : null,
    submittedAt: a.submittedAt.toISOString(),
  }));

  const flaggedCount = mappedAudits.filter(
    (a) =>
      a.teacherStatus === "confirmed_cheating" ||
      ((a.verdict === "suspected_ai" || a.verdict === "suspected_copy") &&
        a.teacherStatus !== "confirmed_authentic" &&
        a.teacherStatus !== "dismissed"),
  ).length;

  return {
    student: {
      ...student,
      levelInfo: getLevelInfo(student.xp),
    },
    profile: mapProfileRow(row),
    codeStyle,
    codeExamples,
    misconceptions,
    knowledgeSummary,
    weaknessTags,
    todayPlan,
    planHistory,
    coachingNotes,
    recentMetrics,
    availableSkills: skills,
    authorship: {
      authenticityScore: row.authenticityScore ?? 100,
      flaggedCount: row.flaggedSubmissionCount ?? flaggedCount,
      baseline: baseline && baseline.overall ? baseline : null,
      trueCapabilitySummary: row.trueCapabilitySummary ?? null,
      audits: mappedAudits,
    },
  };
}

export interface SupervisionFilters {
  courseId?: string;
  classGroupId?: string;
  riskLevel?: string;
  search?: string;
  sortBy?: "risk" | "mastery_asc" | "mastery_desc" | "plan" | "name" | "inactive" | "authenticity_asc";
}

export async function getTeacherSupervisionOverview(filters: SupervisionFilters = {}) {
  const today = vnDayKey();
  const [exclusions, courses, classGroups, examsNeedsReview, openBugReports, pendingRedemptions, pendingHackTests] =
    await Promise.all([
      prisma.studentRosterExclusion.findMany({ select: { studentId: true } }),
      prisma.course.findMany({ select: { id: true, title: true, status: true, kind: true }, orderBy: { title: "asc" } }),
      prisma.classGroup.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
      prisma.examAttempt.count({ where: { gradeStatus: "needs_review" } }),
      prisma.bugReport.count({ where: { status: { in: ["open", "in_progress"] } } }),
      prisma.rewardRedemption.count({ where: { status: "pending" } }),
      prisma.hackTest.count({ where: { status: "pending" } }),
    ]);

  const excludedSet = new Set(exclusions.map((e) => e.studentId));
  let allowedIds: Set<string> | null = null;

  if (filters.courseId) {
    const members = await prisma.courseMember.findMany({
      where: { courseId: filters.courseId, status: "active" },
      select: { userId: true },
    });
    allowedIds = new Set(members.map((m) => m.userId));
  }
  if (filters.classGroupId) {
    const members = await prisma.classGroupMember.findMany({
      where: { classGroupId: filters.classGroupId, status: "active" },
      select: { userId: true },
    });
    const groupSet = new Set(members.map((m) => m.userId));
    allowedIds = allowedIds ? new Set([...allowedIds].filter((id) => groupSet.has(id))) : groupSet;
  }

  const rawStudents = await prisma.user.findMany({
    where: {
      role: "student",
      status: "active",
      ...(allowedIds ? { id: { in: [...allowedIds] } } : {}),
    },
    select: {
      id: true,
      fullName: true,
      nickname: true,
      email: true,
      avatarUrl: true,
      xp: true,
      lastLoginAt: true,
      learningProfile: true,
      dailyStudyPlans: {
        where: { day: today },
        include: { items: { orderBy: { position: "asc" } } },
        take: 1,
      },
      studentWeaknessTags: {
        where: { status: "active" },
        orderBy: { severity: "desc" },
        take: 3,
      },
    },
    orderBy: { fullName: "asc" },
  });

  const activeStudents = rawStudents.filter((s) => !excludedSet.has(s.id));

  // Refresh missing/stale profiles in bounded batches (heuristic only, fast!)
  const staleIds = activeStudents
    .filter((s) => {
      const p = s.learningProfile;
      return !p || !p.lastAnalyzedAt || Date.now() - p.lastAnalyzedAt.getTime() > STALE_PROFILE_MS;
    })
    .map((s) => s.id);

  if (staleIds.length > 0) {
    const BATCH = 6;
    for (let i = 0; i < staleIds.length; i += BATCH) {
      await Promise.all(
        staleIds.slice(i, i + BATCH).map((id) =>
          analyzeStudentProfile(id, { forceLlm: false, trigger: "overview_refresh" }).catch(() => null),
        ),
      );
    }
  }

  const [freshProfiles, streaksMap, flaggedAuditRows] = await Promise.all([
    prisma.studentLearningProfile.findMany({
      where: { userId: { in: activeStudents.map((s) => s.id) } },
    }),
    getStreakByUser().catch(() => new Map<string, number>()),
    prisma.codeAuthorshipAudit.findMany({
      where: {
        studentId: { in: activeStudents.map((s) => s.id) },
        verdict: { in: ["suspected_ai", "suspected_copy"] },
        teacherStatus: "pending",
      },
      include: {
        student: { select: { id: true, fullName: true, nickname: true, avatarUrl: true } },
      },
      orderBy: [{ suspicionScore: "desc" }, { submittedAt: "desc" }],
      take: 10,
    }),
  ]);
  const profileMap = new Map(freshProfiles.map((p) => [p.userId, p]));

  // Aggregate class bottlenecks & misconceptions
  const skillAgg = new Map<string, { skillId: string; name: string; topicName: string; affectedCount: number; sumMastery: number }>();
  const miscAgg = new Map<string, { code: string; label: string; category: string; affectedCount: number }>();

  let onTrackCount = 0;
  let watchCount = 0;
  let atRiskCount = 0;
  let inactiveCount = 0;
  let todayPlansTotal = 0;
  let todayPlansCompleted = 0;
  let todayItemsCompleted = 0;
  let todayItemsTotal = 0;
  let masterySum = 0;
  let masteryCount = 0;
  let totalActiveMisconceptions = 0;
  let flaggedSubmissionsTotal = 0;
  let studentsWithFlagsCount = 0;

  const roster = activeStudents.map((s) => {
    const profRow = profileMap.get(s.id);
    const ks = safeParseJson<KnowledgeSummary | null>(profRow?.knowledgeSummaryJson, null);
    const style = safeParseJson<Partial<CodeStyleAnalysis>>(profRow?.codeStyleJson, {});
    const misconceptions = safeParseJson<DetectedMisconception[]>(profRow?.misconceptionsJson, []);
    const riskReasons = safeParseJson<string[]>(profRow?.riskReasonsJson, []);
    const riskLevel = (profRow?.riskLevel || "on_track") as RiskLevel;
    const riskScore = profRow?.riskScore || 0;
    const authenticityScore = profRow?.authenticityScore ?? 100;
    const flaggedSubmissionCount = profRow?.flaggedSubmissionCount ?? 0;

    if (flaggedSubmissionCount > 0) {
      flaggedSubmissionsTotal += flaggedSubmissionCount;
      studentsWithFlagsCount += 1;
    }

    if (riskLevel === "on_track") onTrackCount += 1;
    else if (riskLevel === "watch") watchCount += 1;
    else if (riskLevel === "at_risk") atRiskCount += 1;
    else if (riskLevel === "inactive") inactiveCount += 1;

    if (ks && ks.evidencedSkillCount > 0) {
      masterySum += ks.overallMastery;
      masteryCount += 1;
    }
    totalActiveMisconceptions += misconceptions.length;

    for (const ws of ks?.weakestSkills || []) {
      if (ws.masteryPct >= 65) continue;
      const cur = skillAgg.get(ws.skillId) || {
        skillId: ws.skillId,
        name: ws.name,
        topicName: ws.topicName,
        affectedCount: 0,
        sumMastery: 0,
      };
      cur.affectedCount += 1;
      cur.sumMastery += ws.masteryPct;
      skillAgg.set(ws.skillId, cur);
    }

    for (const m of misconceptions.slice(0, 4)) {
      const cur = miscAgg.get(m.code) || {
        code: m.code,
        label: m.label,
        category: m.category,
        affectedCount: 0,
      };
      cur.affectedCount += 1;
      miscAgg.set(m.code, cur);
    }

    const plan = s.dailyStudyPlans[0] || null;
    const planItems = plan?.items || [];
    const activeItems = planItems.filter((it) => it.status !== "skipped");
    const doneItems = activeItems.filter((it) => it.status === "completed");
    if (plan) {
      todayPlansTotal += 1;
      if (plan.status === "completed" || (activeItems.length > 0 && doneItems.length === activeItems.length)) {
        todayPlansCompleted += 1;
      }
      todayItemsCompleted += doneItems.length;
      todayItemsTotal += activeItems.length;
    }

    return {
      id: s.id,
      fullName: s.fullName,
      nickname: s.nickname,
      avatarUrl: s.avatarUrl,
      level: getLevelInfo(s.xp).level,
      xp: s.xp,
      streak: streaksMap.get(s.id) || 0,
      lastActiveAt: ks?.lastActiveAt ?? (s.lastLoginAt ? s.lastLoginAt.toISOString() : null),
      daysSinceActive: ks?.daysSinceActive ?? null,
      riskLevel,
      riskScore,
      riskReasons,
      authenticityScore,
      flaggedSubmissionCount,
      trueCapabilitySummary: profRow?.trueCapabilitySummary ?? null,
      archetype: profRow?.archetype || "Người mới khởi hành",
      preferredLanguage: (profRow?.preferredLanguage || "cpp") as "cpp" | "python" | "mixed",
      styleHeadline: style.styleHeadline || "Chưa có mẫu code",
      debuggingHabit: style.debuggingHabit || "new_learner",
      overallMastery: ks?.overallMastery ?? 0,
      evidencedSkillCount: ks?.evidencedSkillCount ?? 0,
      dueForReviewCount: ks?.dueForReviewCount ?? 0,
      overdueAssignments: ks?.overdueAssignments ?? 0,
      topWeaknesses:
        s.studentWeaknessTags.length > 0
          ? s.studentWeaknessTags.map((t) => ({ tag: t.tag, severity: t.severity, category: t.category }))
          : misconceptions.slice(0, 2).map((m) => ({ tag: m.label, severity: m.severity, category: m.category })),
      teacherDirective: profRow?.teacherDirective ?? null,
      todayPlan: plan
        ? {
            id: plan.id,
            day: plan.day,
            status: plan.status,
            focusTitle: plan.focusTitle,
            generatedBy: plan.generatedBy,
            completedCount: doneItems.length,
            totalCount: activeItems.length,
            hasTeacherNote: Boolean(plan.teacherNote),
            items: planItems.map((it) => ({
              id: it.id,
              status: it.status,
              category: it.category,
              title: it.title,
              verifiedByActivity: it.verifiedByActivity,
              pinnedByTeacher: it.pinnedByTeacher,
            })),
          }
        : null,
    };
  });

  const topSkillBottlenecks = [...skillAgg.values()]
    .sort((a, b) => b.affectedCount - a.affectedCount || a.sumMastery - b.sumMastery)
    .slice(0, 6)
    .map((x) => ({
      skillId: x.skillId,
      name: x.name,
      topicName: x.topicName,
      affectedCount: x.affectedCount,
      avgMastery: Math.round(x.sumMastery / x.affectedCount),
    }));

  const topMisconceptions = [...miscAgg.values()]
    .sort((a, b) => b.affectedCount - a.affectedCount)
    .slice(0, 6);

  const urgentStudents = [...roster]
    .filter((s) => s.riskLevel !== "on_track" || s.overdueAssignments > 0)
    .sort((a, b) => b.riskScore - a.riskScore)
    .slice(0, 6);

  // Filter & sort roster for table
  let filtered = roster;
  if (filters.riskLevel && filters.riskLevel !== "all") {
    if (filters.riskLevel === "attention") {
      filtered = filtered.filter((s) => s.riskLevel !== "on_track");
    } else if (filters.riskLevel === "flagged") {
      filtered = filtered.filter((s) => s.flaggedSubmissionCount > 0 || s.authenticityScore < 75);
    } else {
      filtered = filtered.filter((s) => s.riskLevel === filters.riskLevel);
    }
  }
  if (filters.search?.trim()) {
    const q = filters.search.trim().toLowerCase();
    filtered = filtered.filter(
      (s) =>
        s.fullName.toLowerCase().includes(q) ||
        (s.nickname || "").toLowerCase().includes(q) ||
        s.archetype.toLowerCase().includes(q) ||
        s.topWeaknesses.some((w) => w.tag.toLowerCase().includes(q)),
    );
  }

  const sortBy = filters.sortBy || "risk";
  filtered = [...filtered].sort((a, b) => {
    if (sortBy === "mastery_asc") return a.overallMastery - b.overallMastery;
    if (sortBy === "mastery_desc") return b.overallMastery - a.overallMastery;
    if (sortBy === "plan") {
      const ra = a.todayPlan && a.todayPlan.totalCount > 0 ? a.todayPlan.completedCount / a.todayPlan.totalCount : -1;
      const rb = b.todayPlan && b.todayPlan.totalCount > 0 ? b.todayPlan.completedCount / b.todayPlan.totalCount : -1;
      return ra - rb;
    }
    if (sortBy === "inactive") return (b.daysSinceActive ?? -1) - (a.daysSinceActive ?? -1);
    if (sortBy === "authenticity_asc") return a.authenticityScore - b.authenticityScore || b.flaggedSubmissionCount - a.flaggedSubmissionCount;
    if (sortBy === "name") return a.fullName.localeCompare(b.fullName, "vi");
    return b.riskScore - a.riskScore || a.overallMastery - b.overallMastery;
  });

  return {
    day: today,
    summary: {
      totalStudents: activeStudents.length,
      onTrackCount,
      watchCount,
      atRiskCount,
      inactiveCount,
      activeCourses: courses.filter((c) => c.status === "active").length,
      totalCourses: courses.length,
      todayPlansTotal,
      todayPlansCompleted,
      todayItemsCompleted,
      todayItemsTotal,
      avgMastery: masteryCount > 0 ? Math.round(masterySum / masteryCount) : 0,
      totalActiveMisconceptions,
      flaggedSubmissionsTotal,
      studentsWithFlagsCount,
    },
    actionItems: { examsNeedsReview, openBugReports, pendingRedemptions, pendingHackTests },
    topSkillBottlenecks,
    topMisconceptions,
    recentFlaggedAudits: flaggedAuditRows.map((a) => ({
      id: a.id,
      studentId: a.studentId,
      studentName: a.student.nickname || a.student.fullName,
      avatarUrl: a.student.avatarUrl,
      problemTitle: a.problemTitle,
      language: a.language,
      verdict: a.verdict,
      suspicionScore: a.suspicionScore,
      peerSimilarity: a.peerSimilarity,
      matchedStudentName: a.matchedStudentName,
      reasons: safeParseJson<AuthorshipReason[]>(a.reasonsJson, []).slice(0, 2),
      submittedAt: a.submittedAt.toISOString(),
    })),
    urgentStudents,
    students: filtered,
    courses,
    classGroups,
  };
}
