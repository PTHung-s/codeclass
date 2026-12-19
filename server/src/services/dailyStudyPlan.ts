import prisma from "../utils/prisma";
import { vnDayKey } from "../utils/vnTime";
import { awardStreakDay, awardXp } from "../utils/xpLedger";
import { awardTokens } from "../utils/tokens";
import { SKILL_SEEDS, getSkillDependents } from "../utils/skillGraph";
import { getCourseVideoCatalog, normalizeViSearch, searchCourseCatalogVideos } from "./courseVideoCatalog";
import { PROJECT_CATALOG } from "./projectStudio/catalog";
import { getSkillStates } from "./skillMastery";
import { ensureFreshStudentProfile } from "./studentIntelligence";
import { callLlmJson, canCallLlmSafely } from "./llmJson";
import type { DetectedMisconception } from "./codeStyleAnalyzer";

const VALID_SKILL_IDS = new Set(SKILL_SEEDS.map((s) => s.skillId));
const XP_ITEM_VERIFIED = 15;
const XP_ITEM_MANUAL = 10;
const XP_PLAN_COMPLETE_BONUS = 25;
const TOKENS_PLAN_COMPLETE_BONUS = 5;

export function vietnamDateKey(date = new Date()): string {
  return vnDayKey(date);
}

export function sanitizeActionUrl(url?: string | null): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  if (!trimmed) return null;
  if (!trimmed.startsWith("/") || trimmed.startsWith("//")) return null;
  if (/javascript:|data:|vbscript:/i.test(trimmed)) return null;
  return trimmed.slice(0, 300);
}

const planInclude = {
  items: {
    orderBy: { position: "asc" as const },
    include: { skill: { select: { name: true, topicName: true } } },
  },
};

interface CandidateMission {
  key: string;
  category: "warmup" | "video" | "lesson" | "practice" | "style_drill" | "quiz" | "project" | "review" | "custom";
  type: "lesson" | "quiz" | "practice" | "review";
  title: string;
  reason: string;
  coachingTip: string;
  evidence?: string | null;
  actionUrl: string | null;
  lessonId?: string | null;
  moduleId?: string | null;
  courseId?: string | null;
  quizId?: string | null;
  problemId?: string | null;
  skillId?: string | null;
  videoKey?: string | null;
  projectId?: string | null;
  projectStageId?: string | null;
  sessionLessonId?: string | null;
  targetLanguage?: string | null;
  difficulty?: string | null;
  estimatedMinutes: number;
  priority: number;
  masterySnapshot?: number | null;
}

function safeParseJson<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export async function getTodayDailyStudyPlan(userId: string) {
  return prisma.dailyStudyPlan.findUnique({
    where: { userId_day: { userId, day: vietnamDateKey() } },
    include: planInclude,
  });
}

export async function getStudentDailyPlanHistory(userId: string, days = 14) {
  const safeDays = Math.max(1, Math.min(30, Math.round(days)));
  const startDay = vnDayKey(new Date(Date.now() - (safeDays - 1) * 24 * 60 * 60 * 1000));
  return prisma.dailyStudyPlan.findMany({
    where: { userId, day: { gte: startDay } },
    include: planInclude,
    orderBy: { day: "desc" },
  });
}

function matchStyleTip(
  category: CandidateMission["category"],
  misconceptions: DetectedMisconception[],
  preferredLanguage: string,
  fallback: string,
): string {
  if (category === "practice" || category === "style_drill" || category === "project") {
    const top = misconceptions.find((m) =>
      ["int_overflow_risk", "missing_fast_io", "endl_in_loop", "uninitialized_local_var", "off_by_one_boundary", "rushed_submissions", "monolithic_unreadable_code", "python_slow_input"].includes(
        m.code,
      ),
    );
    if (top) return top.coachingFix;
    if (preferredLanguage === "cpp") {
      return "Kiểm tra kiểu long long cho biến tổng/tích và chạy tay 1 test biên nhỏ trước khi nộp.";
    }
    return "Đặt tên biến rõ nghĩa, kiểm tra kỹ biên vòng lặp và chạy thử input nhỏ trước khi nộp.";
  }
  return fallback;
}

function allowedDifficulties(mastery: number | null, track: string): string[] {
  if (track === "hsg_national" || track === "hsg_city") {
    if (mastery !== null && mastery >= 0.72) return ["hard", "medium"];
    return ["medium", "easy"];
  }
  if (track === "cpp_basic" || track === "python_basic" || track === "review") {
    return ["easy", "medium"];
  }
  if (mastery === null || mastery < 0.45) return ["easy"];
  if (mastery < 0.72) return ["easy", "medium"];
  return ["medium", "hard"];
}

function skillMatchesVideoKeywords(queryTokens: string[], videoText: string): number {
  let score = 0;
  for (const tok of queryTokens) {
    if (tok.length >= 2 && videoText.includes(tok)) score += 1;
  }
  return score;
}

function buildHeuristicMeta(
  selected: CandidateMission[],
  weakestName: string | null,
  topMisconception: DetectedMisconception | null,
  preferredLanguage: string,
): { focusTitle: string; coachMessage: string } {
  if (topMisconception && weakestName) {
    return {
      focusTitle: `Khắc phục ${weakestName} & lỗi hay mắc`,
      coachMessage: `Hôm nay tập trung củng cố "${weakestName}" và tránh lỗi "${topMisconception.label}". Hoàn thành lần lượt từng bước để giữ vững nhịp học!`,
    };
  }
  if (weakestName) {
    return {
      focusTitle: `Củng cố: ${weakestName}`,
      coachMessage: `Lộ trình ${selected.length} bước xoay quanh "${weakestName}" (${preferredLanguage === "python" ? "Python" : "C++"}), kết hợp lý thuyết ngắn → thực hành ngay.`,
    };
  }
  if (selected.some((s) => s.category === "warmup")) {
    return {
      focusTitle: "Khởi động hành trình lập trình",
      coachMessage: `Bắt đầu nhẹ nhàng với ${selected.length} nhiệm vụ ngắn giúp bạn làm quen nhanh và nhận thưởng XP + Token đầu tiên!`,
    };
  }
  return {
    focusTitle: "Lộ trình rèn luyện hôm nay",
    coachMessage: `Hoàn thành ${selected.length} nhiệm vụ hôm nay để mở rộng kỹ năng và nhận thưởng +${XP_PLAN_COMPLETE_BONUS} XP, +${TOKENS_PLAN_COMPLETE_BONUS} Token!`,
  };
}

function selectWithinBudget(
  candidates: CandidateMission[],
  budgetMinutes: number,
  maxNewItems: number,
): CandidateMission[] {
  if (maxNewItems <= 0) return [];
  const sorted = [...candidates].sort((a, b) => b.priority - a.priority);
  const picked: CandidateMission[] = [];
  const usedCategories = new Map<string, number>();
  const usedProblemIds = new Set<string>();
  const usedVideoKeys = new Set<string>();
  const usedLessonIds = new Set<string>();
  let totalMin = 0;

  // Prefer variety across video/lesson/practice/project/quiz while honoring priority
  for (const c of sorted) {
    if (picked.length >= maxNewItems) break;
    if (c.problemId && usedProblemIds.has(c.problemId)) continue;
    if (c.videoKey && usedVideoKeys.has(c.videoKey)) continue;
    if (c.lessonId && usedLessonIds.has(c.lessonId)) continue;
    const catCount = usedCategories.get(c.category) || 0;
    if (catCount >= 2) continue;
    if (picked.length >= 2 && totalMin + c.estimatedMinutes > budgetMinutes + 10) continue;

    picked.push(c);
    usedCategories.set(c.category, catCount + 1);
    if (c.problemId) usedProblemIds.add(c.problemId);
    if (c.videoKey) usedVideoKeys.add(c.videoKey);
    if (c.lessonId) usedLessonIds.add(c.lessonId);
    totalMin += c.estimatedMinutes;
  }

  // Fill up to min 3 if budget skipped too aggressively
  if (picked.length < Math.min(3, maxNewItems)) {
    for (const c of sorted) {
      if (picked.length >= Math.min(3, maxNewItems)) break;
      if (picked.some((p) => p.key === c.key)) continue;
      if (c.problemId && usedProblemIds.has(c.problemId)) continue;
      if (c.videoKey && usedVideoKeys.has(c.videoKey)) continue;
      picked.push(c);
      if (c.problemId) usedProblemIds.add(c.problemId);
      if (c.videoKey) usedVideoKeys.add(c.videoKey);
    }
  }

  // Pedagogical ordering: warmup/video/lesson -> practice/style_drill/project -> quiz/review
  const orderWeight: Record<string, number> = {
    warmup: 1,
    video: 2,
    lesson: 2,
    practice: 3,
    style_drill: 4,
    project: 4,
    quiz: 5,
    review: 5,
    custom: 3,
  };
  return picked.sort((a, b) => (orderWeight[a.category] || 3) - (orderWeight[b.category] || 3));
}

export async function generateDailyStudyPlanForStudent(
  userId: string,
  options: {
    day?: string;
    forceRegenerate?: boolean;
    useAi?: boolean;
    assignedById?: string;
  } = {},
) {
  const dateKey = options.day || vietnamDateKey();
  const existing = await prisma.dailyStudyPlan.findUnique({
    where: { userId_day: { userId, day: dateKey } },
    include: planInclude,
  });

  if (existing && !options.forceRegenerate && existing.status !== "empty" && existing.items.length > 0) {
    return existing;
  }

  const profileRow = await ensureFreshStudentProfile(userId);
  const preferredLanguage = (profileRow?.preferredLanguage || "cpp") as "cpp" | "python" | "mixed";
  const targetTrack = profileRow?.targetTrack || "auto";
  const budgetMinutes = Math.max(15, Math.min(120, profileRow?.dailyMinutesBudget || 35));
  const focusSkillIds = new Set(safeParseJson<string[]>(profileRow?.focusSkillIdsJson, []));
  const misconceptions = safeParseJson<DetectedMisconception[]>(profileRow?.misconceptionsJson, []);
  const teacherDirective = profileRow?.teacherDirective || null;

  const [
    skillStates,
    solvedSubs,
    watchedCatalogVideos,
    watchedYtVideos,
    completedLessons,
    completedProjects,
    pendingAssignments,
    publishedProblems,
    availableQuizzes,
    nextLessons,
  ] = await Promise.all([
    getSkillStates(userId),
    prisma.problemSubmission.findMany({
      where: { studentId: userId, passed: true },
      select: { problemId: true },
      distinct: ["problemId"],
    }),
    prisma.catalogVideoProgress.findMany({
      where: { userId, completed: true },
      select: { videoKey: true },
    }),
    prisma.learningVideoProgress.findMany({
      where: { userId, completed: true },
      select: { videoId: true },
    }),
    prisma.lessonProgress.findMany({
      where: { userId },
      select: { lessonId: true },
    }),
    prisma.projectProgress.findMany({
      where: { userId, passed: true },
      select: { projectId: true, stageId: true },
    }),
    prisma.assignmentStudent.findMany({
      where: {
        studentId: userId,
        completedAt: null,
        assignment: { publishDate: { not: null } },
      },
      include: {
        assignment: {
          select: {
            id: true,
            title: true,
            deadline: true,
            problemId: true,
            lessonId: true,
          },
        },
      },
      orderBy: { assignment: { deadline: "asc" } },
      take: 4,
    }),
    prisma.problem.findMany({
      where: { status: "published" },
      select: {
        id: true,
        title: true,
        difficulty: true,
        estimatedTime: true,
        skillId: true,
        skillTagStatus: true,
        tags: { select: { tag: true } },
      },
      take: 220,
    }),
    prisma.quiz.findMany({
      include: {
        lesson: { select: { id: true, title: true, moduleId: true, courseId: true } },
        questions: {
          where: { skillTagStatus: "approved", skillId: { not: null } },
          select: { skillId: true },
          take: 5,
        },
      },
      take: 40,
    }),
    prisma.lesson.findMany({
      where: { status: "published" },
      select: {
        id: true,
        title: true,
        moduleId: true,
        courseId: true,
        orderIndex: true,
        estimatedDuration: true,
      },
      orderBy: [{ courseId: "asc" }, { orderIndex: "asc" }],
      take: 50,
    }),
  ]);

  // Preserve pinned & completed items if regenerating an existing plan
  const preservedItems = existing
    ? existing.items.filter((it) => it.pinnedByTeacher || it.status === "completed")
    : [];
  const preservedProblemIds = new Set(preservedItems.map((it) => it.problemId).filter(Boolean) as string[]);
  const preservedVideoKeys = new Set(preservedItems.map((it) => it.videoKey).filter(Boolean) as string[]);
  const preservedLessonIds = new Set(preservedItems.map((it) => it.lessonId).filter(Boolean) as string[]);
  const preservedQuizIds = new Set(preservedItems.map((it) => it.quizId).filter(Boolean) as string[]);

  const solvedProblemIds = new Set(solvedSubs.map((s) => s.problemId));
  const watchedVideoKeys = new Set(watchedCatalogVideos.map((v) => v.videoKey));
  const watchedYtIds = new Set(watchedYtVideos.map((v) => v.videoId));
  const completedLessonIds = new Set(completedLessons.map((l) => l.lessonId));
  const passedStageKeys = new Set(completedProjects.map((p) => `${p.projectId}:${p.stageId}`));

  // Rank target skills (focusSkillIds from teacher > weak/due skills)
  const evidenced = skillStates.filter((s) => s.hasEvidence);
  const wrongSkills = new Map<string, number>();
  const since30d = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  const recentEvidence = await prisma.skillEvidence.findMany({
    where: { userId, occurredAt: { gte: since30d } },
    select: { skillId: true, isCorrect: true },
    take: 200,
  });
  for (const ev of recentEvidence) {
    if (!ev.isCorrect) wrongSkills.set(ev.skillId, (wrongSkills.get(ev.skillId) || 0) + 1);
  }

  const rankedSkills = [...skillStates]
    .filter((s) => focusSkillIds.has(s.skillId) || (s.hasEvidence && (s.mastery < 0.72 || s.trend === "down" || s.dueForReview)))
    .map((s) => {
      const blocking = getSkillDependents(s.skillId).length > 0 ? 1 : 0;
      const teacherBoost = focusSkillIds.has(s.skillId) ? 0.5 : 0;
      const wrongBoost = Math.min(0.25, (wrongSkills.get(s.skillId) || 0) * 0.06);
      const score =
        teacherBoost +
        0.4 * (1 - s.mastery) +
        wrongBoost +
        0.2 * (1 - (s.retentionRate ?? 1)) +
        (s.trend === "down" ? 0.1 : 0) +
        blocking * 0.08;
      return { state: s, score };
    })
    .sort((a, b) => b.score - a.score);

  const candidates: CandidateMission[] = [];
  const usedKeys = new Set<string>();
  const pushCandidate = (c: CandidateMission) => {
    if (usedKeys.has(c.key)) return;
    if (c.problemId && preservedProblemIds.has(c.problemId)) return;
    if (c.videoKey && preservedVideoKeys.has(c.videoKey)) return;
    if (c.lessonId && preservedLessonIds.has(c.lessonId)) return;
    if (c.quizId && preservedQuizIds.has(c.quizId)) return;
    usedKeys.add(c.key);
    candidates.push(c);
  };

  // 1) Urgent published assignments due soon / overdue
  const nowMs = Date.now();
  for (const link of pendingAssignments) {
    const a = link.assignment;
    const dueMs = a.deadline ? a.deadline.getTime() : null;
    const isOverdue = dueMs !== null && dueMs < nowMs;
    const dueSoon = dueMs !== null && dueMs - nowMs < 72 * 60 * 60 * 1000;
    if (!isOverdue && !dueSoon) continue;
    const url = a.problemId
      ? `/problems/${a.problemId}`
      : a.lessonId
        ? `/lessons/${a.lessonId}`
        : `/my-assignments`;
    pushCandidate({
      key: `assign:${a.id}`,
      category: a.problemId ? "practice" : "lesson",
      type: a.problemId ? "practice" : "lesson",
      title: a.title,
      reason: isOverdue ? "Bài tập đã quá hạn — ưu tiên hoàn thành hôm nay." : "Bài tập sắp đến hạn trong 3 ngày tới.",
      coachingTip: matchStyleTip("practice", misconceptions, preferredLanguage, "Làm kỹ yêu cầu đề và kiểm tra test mẫu trước khi nộp."),
      actionUrl: url,
      problemId: a.problemId,
      lessonId: a.lessonId,
      estimatedMinutes: a.problemId ? 15 : 10,
      priority: isOverdue ? 1.4 : 1.15,
    });
  }

  // 2) Skill-matched Problems (difficulty-aware!)
  for (const ranked of rankedSkills.slice(0, 4)) {
    const st = ranked.state;
    const diffs = allowedDifficulties(st.hasEvidence ? st.mastery : null, targetTrack);
    const matchingProblems = publishedProblems
      .filter((p) => !solvedProblemIds.has(p.id) && p.skillId === st.skillId)
      .sort((a, b) => {
        const ai = diffs.indexOf(a.difficulty);
        const bi = diffs.indexOf(b.difficulty);
        return (ai === -1 ? 9 : ai) - (bi === -1 ? 9 : bi);
      });
    const prob = matchingProblems[0];
    if (prob) {
      pushCandidate({
        key: `prob:${prob.id}`,
        category: "practice",
        type: "practice",
        title: prob.title,
        reason: `Rèn kỹ năng "${st.name}" (${Math.round(st.mastery * 100)}% làm chủ${st.dueForReview ? ", sắp quên" : ""}).`,
        coachingTip: matchStyleTip(
          "practice",
          misconceptions,
          preferredLanguage,
          "Phác thảo thuật toán ra nháp trước khi gõ code để giảm lỗi biên.",
        ),
        evidence: st.dueForReview ? "Đến hạn ôn theo đường cong quên" : `Mức làm chủ hiện tại ${Math.round(st.mastery * 100)}%`,
        actionUrl: `/problems/${prob.id}`,
        problemId: prob.id,
        skillId: st.skillId,
        targetLanguage: preferredLanguage === "mixed" ? "cpp" : preferredLanguage,
        difficulty: prob.difficulty,
        estimatedMinutes: Math.max(8, Math.min(20, prob.estimatedTime || 12)),
        priority: ranked.score + 0.35,
        masterySnapshot: st.mastery,
      });
    }
  }

  // 3) Style Drill (when student has a clear coding style/code misconception)
  const topStyleMistake = misconceptions.find((m) =>
    ["int_overflow_risk", "missing_fast_io", "endl_in_loop", "uninitialized_local_var", "off_by_one_boundary", "rushed_submissions", "monolithic_unreadable_code"].includes(
      m.code,
    ),
  );
  if (topStyleMistake) {
    const easyUnsolved = publishedProblems
      .filter(
        (p) =>
          !solvedProblemIds.has(p.id) &&
          !usedKeys.has(`prob:${p.id}`) &&
          (p.difficulty === "easy" || p.difficulty === "medium"),
      )
      .sort((a, b) => (a.difficulty === "easy" ? 0 : 1) - (b.difficulty === "easy" ? 0 : 1))[0];
    if (easyUnsolved) {
      pushCandidate({
        key: `style:${easyUnsolved.id}`,
        category: "style_drill",
        type: "practice",
        title: `Luyện chuẩn code: ${easyUnsolved.title}`,
        reason: `Bài ngắn để sửa thói quen "${topStyleMistake.label}".`,
        coachingTip: topStyleMistake.coachingFix,
        evidence: topStyleMistake.evidenceSummary,
        actionUrl: `/problems/${easyUnsolved.id}`,
        problemId: easyUnsolved.id,
        skillId: topStyleMistake.skillId && VALID_SKILL_IDS.has(topStyleMistake.skillId) ? topStyleMistake.skillId : null,
        targetLanguage: preferredLanguage === "mixed" ? "cpp" : preferredLanguage,
        difficulty: easyUnsolved.difficulty,
        estimatedMinutes: 10,
        priority: 0.92,
      });
    }
  }

  // 4) Real R2 Course Videos matching weakest skill / misconception / track!
  const catalog = getCourseVideoCatalog();
  const targetCourseSlug =
    targetTrack === "python_basic" || preferredLanguage === "python"
      ? "cpp-co-ban" // R2 catalog currently hosts C++/CP courses; search across all cleanly
      : targetTrack === "hsg_national"
        ? "thuat-toan-nang-cao"
        : targetTrack === "hsg_city"
          ? "cau-truc-du-lieu-va-do-thi"
          : targetTrack === "cp_foundation"
            ? "lap-trinh-thi-dau-nhap-mon"
            : "cpp-co-ban";

  const skillTopicMap = new Map(SKILL_SEEDS.map((s) => [s.skillId, s.topicName]));
  const videoQueryTokens: string[] = [];
  for (const r of rankedSkills.slice(0, 2)) {
    const topicName = skillTopicMap.get(r.state.skillId) || "";
    videoQueryTokens.push(...normalizeViSearch(`${r.state.name} ${topicName}`).split(/\s+/));
  }
  if (topStyleMistake) {
    videoQueryTokens.push(...normalizeViSearch(topStyleMistake.label).split(/\s+/));
  }
  const uniqueTokens = [...new Set(videoQueryTokens.filter((t) => t.length >= 2))];

  const unwatchedVideos = catalog.videos.filter((v) => !watchedVideoKeys.has(v.id) && !preservedVideoKeys.has(v.id));
  if (unwatchedVideos.length > 0) {
    const scoredVideos = unwatchedVideos
      .map((v) => {
        const hay = normalizeViSearch(`${v.title} ${v.chapter} ${v.description} ${v.topic}`);
        const matchScore = skillMatchesVideoKeywords(uniqueTokens, hay);
        const courseBoost = v.courseSlug === targetCourseSlug ? 0.5 : 0;
        const earlyBoost = v.lessonOrder <= 5 ? 0.2 : 0;
        return { v, score: matchScore * 0.4 + courseBoost + earlyBoost };
      })
      .sort((a, b) => b.score - a.score);

    const bestVideo = scoredVideos[0]?.v;
    if (bestVideo) {
      const estMin = bestVideo.durationSeconds ? Math.max(4, Math.min(12, Math.round(bestVideo.durationSeconds / 60))) : 6;
      pushCandidate({
        key: `video:${bestVideo.id}`,
        category: evidenced.length === 0 ? "warmup" : "video",
        type: "lesson",
        title: `Xem video: ${bestVideo.title}`,
        reason:
          rankedSkills[0]
            ? `Video trực quan giúp hiểu sâu trước khi làm bài về ${rankedSkills[0].state.name}.`
            : `Bài giảng nền tảng mở đầu trong khóa ${bestVideo.topic}.`,
        coachingTip: "Xem tập trung, tạm dừng ở đoạn minh họa code và tự gõ lại ví dụ.",
        actionUrl: `/materials/videos/${bestVideo.id}${bestVideo.collectionId ? `?bo=${bestVideo.collectionId}` : ""}`,
        videoKey: bestVideo.id,
        skillId: rankedSkills[0]?.state.skillId || null,
        estimatedMinutes: estMin,
        priority: evidenced.length === 0 ? 1.0 : 0.85,
      });
    }
  }

  // Fallback YouTube learning video if no R2 video available
  if (!candidates.some((c) => c.category === "video" || c.category === "warmup")) {
    const yt = await prisma.learningVideo.findFirst({
      where: { status: "published", id: { notIn: [...watchedYtIds] } },
      select: { id: true, title: true, topic: true },
    });
    if (yt) {
      pushCandidate({
        key: `yt:${yt.id}`,
        category: "video",
        type: "lesson",
        title: `Xem video: ${yt.title}`,
        reason: `Bổ trợ trực quan cho chủ đề ${yt.topic}.`,
        coachingTip: "Ghi lại 1 ý chính quan trọng nhất sau khi xem xong.",
        actionUrl: `/materials/videos/${yt.id}`,
        videoKey: yt.id,
        estimatedMinutes: 6,
        priority: 0.72,
      });
    }
  }

  // 5) Quiz / Spaced review
  for (const ranked of rankedSkills.slice(0, 3)) {
    const st = ranked.state;
    const quiz = availableQuizzes.find((q) => q.questions.some((qq) => qq.skillId === st.skillId));
    if (quiz) {
      pushCandidate({
        key: `quiz:${quiz.id}`,
        category: st.dueForReview ? "review" : "quiz",
        type: "quiz",
        title: quiz.title,
        reason: st.dueForReview
          ? `Ôn lặp lại ngắt quãng kỹ năng "${st.name}" (độ nhớ còn ${Math.round((st.retentionRate ?? 1) * 100)}%).`
          : `Kiểm tra nhanh mức hiểu khái niệm "${st.name}".`,
        coachingTip: "Đọc kỹ từng phương án và tự giải thích vì sao 3 đáp án còn lại sai.",
        actionUrl: `/quizzes/${quiz.id}`,
        quizId: quiz.id,
        lessonId: quiz.lesson?.id || null,
        moduleId: quiz.lesson?.moduleId || null,
        courseId: quiz.lesson?.courseId || null,
        skillId: st.skillId,
        estimatedMinutes: 5,
        priority: st.dueForReview ? 0.9 : 0.76,
        masterySnapshot: st.mastery,
      });
      break;
    }
  }

  // 6) Next uncompleted Course Lesson (if courses exist in DB)
  const nextLesson = nextLessons.find((l) => !completedLessonIds.has(l.id) && !preservedLessonIds.has(l.id));
  if (nextLesson) {
    pushCandidate({
      key: `lesson:${nextLesson.id}`,
      category: "lesson",
      type: "lesson",
      title: `Học bài: ${nextLesson.title}`,
      reason: "Tiếp tục bài học kế tiếp theo tiến độ khóa học.",
      coachingTip: "Chạy thử toàn bộ ví dụ tương tác trong bài trước khi qua bài sau.",
      actionUrl: `/lessons/${nextLesson.id}`,
      lessonId: nextLesson.id,
      moduleId: nextLesson.moduleId,
      courseId: nextLesson.courseId,
      estimatedMinutes: Math.max(6, Math.min(15, nextLesson.estimatedDuration || 10)),
      priority: evidenced.length === 0 ? 0.94 : 0.7,
    });
  }

  // 7) Project Studio interactive stage (gamified coding!)
  const project = PROJECT_CATALOG[0];
  if (project) {
    const nextStage = project.stages.find((st) => !passedStageKeys.has(`${project.id}:${st.id}`));
    if (nextStage) {
      pushCandidate({
        key: `project:${project.id}:${nextStage.id}`,
        category: "project",
        type: "practice",
        title: `Xưởng dự án · Màn ${nextStage.index}: ${nextStage.title}`,
        reason: `Luyện trực quan ${nextStage.concepts.slice(0, 3).join(", ")} qua màn chơi ${project.title}.`,
        coachingTip: `Viết code rõ ràng để bot Mochi chạy đúng màn ${nextStage.index} và rinh thưởng!`,
        actionUrl: `/projects/${project.id}?stage=${nextStage.index}`,
        projectId: project.id,
        projectStageId: nextStage.id,
        targetLanguage: preferredLanguage === "mixed" ? "cpp" : preferredLanguage,
        difficulty: nextStage.difficultyTier === "basic" ? "easy" : "medium",
        estimatedMinutes: 10,
        priority: evidenced.length === 0 ? 0.88 : 0.68,
      });
    }
  }

  // 8) Cold-start / Fallback easy warmup problems so plan is NEVER empty!
  if (candidates.length < 3) {
    const easyProbs = publishedProblems
      .filter((p) => !solvedProblemIds.has(p.id) && !usedKeys.has(`prob:${p.id}`) && !preservedProblemIds.has(p.id))
      .sort((a, b) => {
        const ord: Record<string, number> = { easy: 0, medium: 1, hard: 2 };
        return (ord[a.difficulty] ?? 2) - (ord[b.difficulty] ?? 2);
      })
      .slice(0, 3);
    for (let i = 0; i < easyProbs.length; i += 1) {
      const p = easyProbs[i];
      pushCandidate({
        key: `warmup:${p.id}`,
        category: i === 0 && evidenced.length === 0 ? "warmup" : "practice",
        type: "practice",
        title: p.title,
        reason: evidenced.length === 0 ? "Bài khởi động dễ giúp AI bắt đầu hiểu tốc độ và style code của bạn." : "Bài thực hành bổ trợ giữ vững phong độ hôm nay.",
        coachingTip: "Đọc kỹ ví dụ input/output rồi mới bắt đầu viết code.",
        actionUrl: `/problems/${p.id}`,
        problemId: p.id,
        skillId: p.skillId && VALID_SKILL_IDS.has(p.skillId) ? p.skillId : null,
        targetLanguage: preferredLanguage === "mixed" ? "cpp" : preferredLanguage,
        difficulty: p.difficulty,
        estimatedMinutes: Math.max(6, Math.min(15, p.estimatedTime || 10)),
        priority: 0.65 - i * 0.05,
      });
    }
  }

  // Limit how many new items to add alongside preserved teacher/completed items
  const desiredTotal = budgetMinutes >= 50 ? 4 : 3;
  const maxNewItems = Math.max(preservedItems.length === 0 ? 3 : 1, Math.min(5 - preservedItems.length, desiredTotal - preservedItems.length + 1));

  let selected = selectWithinBudget(candidates, budgetMinutes, Math.max(0, maxNewItems));
  let meta = buildHeuristicMeta(selected, rankedSkills[0]?.state.name || null, topStyleMistake || null, preferredLanguage);
  let generatedBy: "ai" | "heuristic" | "hybrid" | "teacher" = preservedItems.some((i) => i.pinnedByTeacher) ? "hybrid" : "heuristic";

  // Hybrid LLM selection + personalized coaching narrative (strictly whitelist-validated!)
  if (options.useAi !== false && selected.length > 0 && candidates.length >= 2 && (await canCallLlmSafely())) {
    const candidateMap = new Map(candidates.map((c) => [c.key, c]));
    const llmRes = await callLlmJson<{
      focusTitle?: string;
      coachMessage?: string;
      selected?: Array<{ key: string; reason?: string; coachingTip?: string }>;
    }>({
      userId,
      mode: "daily_plan_coach",
      temperature: 0.3,
      maxTokens: 750,
      timeoutMs: 20_000,
      messages: [
        {
          role: "system",
          content: `Bạn là huấn luyện viên lập trình AI thiết kế lộ trình HỌC HÔM NAY cá nhân hóa cho học sinh.
Chỉ được chọn key từ danh sách candidates được cung cấp (KHÔNG bịa key mới).
Trả về JSON:
{
  "focusTitle": "Tiêu đề mục tiêu ngắn 3-7 từ tiếng Việt",
  "coachMessage": "1-2 câu động viên sát đúng điểm yếu/style code và chỉ đạo giáo viên",
  "selected": [{"key": "...", "reason": "1 câu vì sao chọn mục này", "coachingTip": "1 mẹo cụ thể theo style code"}]
}`,
        },
        {
          role: "user",
          content: JSON.stringify({
            budgetMinutes,
            preferredLanguage,
            teacherDirective,
            weakSkills: rankedSkills.slice(0, 3).map((r) => `${r.state.name} (${Math.round(r.state.mastery * 100)}%)`),
            misconceptions: misconceptions.slice(0, 3).map((m) => m.label),
            candidates: candidates.slice(0, 10).map((c) => ({
              key: c.key,
              category: c.category,
              title: c.title,
              minutes: c.estimatedMinutes,
              difficulty: c.difficulty,
            })),
          }),
        },
      ],
    });

    if (llmRes?.data) {
      if (Array.isArray(llmRes.data.selected) && llmRes.data.selected.length > 0) {
        const aiPicked: CandidateMission[] = [];
        const seen = new Set<string>();
        for (const entry of llmRes.data.selected.slice(0, Math.max(1, maxNewItems))) {
          const orig = candidateMap.get(entry.key);
          if (!orig || seen.has(orig.key)) continue;
          seen.add(orig.key);
          aiPicked.push({
            ...orig,
            reason: typeof entry.reason === "string" && entry.reason.trim() ? entry.reason.trim().slice(0, 220) : orig.reason,
            coachingTip:
              typeof entry.coachingTip === "string" && entry.coachingTip.trim()
                ? entry.coachingTip.trim().slice(0, 220)
                : orig.coachingTip,
          });
        }
        if (aiPicked.length >= 2) {
          selected = aiPicked;
        }
      }
      if (typeof llmRes.data.focusTitle === "string" && llmRes.data.focusTitle.trim().length >= 3) {
        meta.focusTitle = llmRes.data.focusTitle.trim().slice(0, 90);
      }
      if (typeof llmRes.data.coachMessage === "string" && llmRes.data.coachMessage.trim().length >= 10) {
        meta.coachMessage = llmRes.data.coachMessage.trim().slice(0, 320);
      }
      generatedBy = preservedItems.some((i) => i.pinnedByTeacher) ? "hybrid" : "ai";
    }
  }

  const newItemsData = selected.map((c, idx) => ({
    userId,
    day: dateKey,
    position: preservedItems.length + idx,
    type: c.type,
    itemType: c.type,
    category: c.category,
    title: c.title,
    reason: c.reason,
    coachingTip: c.coachingTip,
    evidence: c.evidence ?? null,
    actionUrl: sanitizeActionUrl(c.actionUrl),
    lessonId: c.lessonId ?? null,
    moduleId: c.moduleId ?? null,
    courseId: c.courseId ?? null,
    quizId: c.quizId ?? null,
    problemId: c.problemId ?? null,
    skillId: c.skillId && VALID_SKILL_IDS.has(c.skillId) ? c.skillId : null,
    videoKey: c.videoKey ?? null,
    projectId: c.projectId ?? null,
    projectStageId: c.projectStageId ?? null,
    sessionLessonId: c.sessionLessonId ?? null,
    targetLanguage: c.targetLanguage ?? null,
    difficulty: c.difficulty ?? null,
    priority: c.priority,
    masterySnapshot: c.masterySnapshot ?? null,
    estimatedMinutes: c.estimatedMinutes,
    source: generatedBy === "ai" || generatedBy === "hybrid" ? "ai" : "heuristic",
    pinnedByTeacher: false,
    assignedById: options.assignedById ?? null,
    status: "pending",
  }));

  const estimatedMinutes =
    preservedItems.reduce((sum, it) => sum + (it.estimatedMinutes || 5), 0) +
    newItemsData.reduce((sum, it) => sum + it.estimatedMinutes, 0);

  const totalCount = preservedItems.length + newItemsData.length;
  const completedCount = preservedItems.filter((it) => it.status === "completed").length;
  const planStatus =
    totalCount === 0 ? "empty" : completedCount === totalCount ? "completed" : completedCount > 0 ? "in_progress" : "pending";

  if (existing) {
    // Delete only unpinned incomplete items, preserve pinned & completed!
    await prisma.dailyStudyItem.deleteMany({
      where: {
        planId: existing.id,
        pinnedByTeacher: false,
        status: { not: "completed" },
      },
    });
    if (newItemsData.length > 0) {
      await prisma.dailyStudyItem.createMany({
        data: newItemsData.map((d) => ({ ...d, planId: existing.id })),
      });
    }
    return prisma.dailyStudyPlan.update({
      where: { id: existing.id },
      data: {
        status: planStatus,
        estimatedMinutes,
        targetMinutes: budgetMinutes,
        generatedBy,
        focusTitle: meta.focusTitle,
        coachMessage: meta.coachMessage,
      },
      include: planInclude,
    });
  }

  try {
    return await prisma.dailyStudyPlan.create({
      data: {
        userId,
        day: dateKey,
        status: planStatus,
        estimatedMinutes,
        targetMinutes: budgetMinutes,
        generatedBy,
        focusTitle: meta.focusTitle,
        coachMessage: meta.coachMessage,
        items: { create: newItemsData },
      },
      include: planInclude,
    });
  } catch (error: any) {
    if (error?.code === "P2002") return prisma.dailyStudyPlan.findUnique({ where: { userId_day: { userId, day: dateKey } }, include: planInclude });
    throw error;
  }
}

export async function createTodayDailyStudyPlan(userId: string) {
  return generateDailyStudyPlanForStudent(userId, { useAi: true });
}

async function settleItemAndPlanRewards(
  userId: string,
  planId: string,
  itemId: string,
  verifiedByActivity: boolean,
) {
  const itemRewardXp = verifiedByActivity ? XP_ITEM_VERIFIED : XP_ITEM_MANUAL;
  const item = await prisma.dailyStudyItem.findUnique({ where: { id: itemId } });
  if (!item || item.userId !== userId) return;

  if (item.xpAwarded === 0) {
    const awarded = await awardXp(userId, itemRewardXp, {
      reason: "daily_plan_item",
      description: `Hoàn thành nhiệm vụ ngày: ${item.title}`,
      refType: "daily_plan_item",
      refId: item.id,
    }).catch(() => false);
    if (awarded) {
      await prisma.dailyStudyItem.update({
        where: { id: item.id },
        data: { xpAwarded: itemRewardXp },
      });
    }
  }

  // Recompute plan completion state
  const allItems = await prisma.dailyStudyItem.findMany({ where: { planId }, select: { status: true } });
  const activeItems = allItems.filter((it) => it.status !== "skipped");
  const allDone = activeItems.length > 0 && activeItems.every((it) => it.status === "completed");

  const plan = await prisma.dailyStudyPlan.findUnique({ where: { id: planId } });
  if (!plan) return;

  if (allDone) {
    await prisma.dailyStudyPlan.update({
      where: { id: planId },
      data: {
        status: "completed",
        completedAt: plan.completedAt ?? new Date(),
        xpRewarded: true,
      },
    });
    if (!plan.xpRewarded) {
      await awardXp(userId, XP_PLAN_COMPLETE_BONUS, {
        reason: "daily_plan_complete",
        description: `Hoàn thành toàn bộ lộ trình ngày ${plan.day}`,
        refType: "daily_plan_complete",
        refId: plan.id,
      }).catch(() => {});
      await awardTokens(userId, TOKENS_PLAN_COMPLETE_BONUS, {
        reason: "daily_plan_complete",
        description: `Hoàn thành lộ trình ngày ${plan.day}`,
        refType: "daily_plan_complete",
        refId: plan.id,
      }).catch(() => {});
      await awardStreakDay(userId).catch(() => {});
    }
  } else {
    const anyDone = activeItems.some((it) => it.status === "completed");
    await prisma.dailyStudyPlan.update({
      where: { id: planId },
      data: { status: anyDone ? "in_progress" : "pending" },
    });
  }
}

export async function completeDailyStudyItem(
  userId: string,
  itemId: string,
  opts: { verifiedByActivity?: boolean } = {},
) {
  const item = await prisma.dailyStudyItem.findUnique({
    where: { id: itemId },
    include: { plan: { select: { id: true, userId: true } } },
  });
  if (!item || item.userId !== userId) {
    throw new Error("Không tìm thấy mục ôn tập.");
  }

  const shouldMarkCompleted = item.status !== "completed" || (Boolean(opts.verifiedByActivity) && !item.verifiedByActivity);
  if (shouldMarkCompleted) {
    await prisma.dailyStudyItem.update({
      where: { id: itemId },
      data: {
        status: "completed",
        completedAt: item.completedAt ?? new Date(),
        verifiedByActivity: item.verifiedByActivity || Boolean(opts.verifiedByActivity),
      },
    });
  }

  const planId = item.planId ?? item.plan?.id;
  if (planId) {
    await settleItemAndPlanRewards(userId, planId, itemId, Boolean(opts.verifiedByActivity));
    return prisma.dailyStudyPlan.findUnique({ where: { id: planId }, include: planInclude });
  }
  return getTodayDailyStudyPlan(userId);
}

export async function skipDailyStudyItem(userId: string, itemId: string) {
  const item = await prisma.dailyStudyItem.findUnique({
    where: { id: itemId },
    include: { plan: { select: { id: true, userId: true } } },
  });
  if (!item || item.userId !== userId) {
    throw new Error("Không tìm thấy mục ôn tập.");
  }
  if (item.status === "completed") {
    return item.planId ? prisma.dailyStudyPlan.findUnique({ where: { id: item.planId }, include: planInclude }) : null;
  }
  await prisma.dailyStudyItem.update({
    where: { id: itemId },
    data: { status: "skipped" },
  });
  if (item.planId) {
    const allItems = await prisma.dailyStudyItem.findMany({ where: { planId: item.planId }, select: { status: true } });
    const activeItems = allItems.filter((it) => it.status !== "skipped");
    const allDone = activeItems.length > 0 && activeItems.every((it) => it.status === "completed");
    await prisma.dailyStudyPlan.update({
      where: { id: item.planId },
      data: {
        status: activeItems.length === 0 ? "completed" : allDone ? "completed" : activeItems.some((i) => i.status === "completed") ? "in_progress" : "pending",
      },
    });
    return prisma.dailyStudyPlan.findUnique({ where: { id: item.planId }, include: planInclude });
  }
  return getTodayDailyStudyPlan(userId);
}

export async function autoCompleteDailyStudyItems(
  userId: string,
  match: {
    problemId?: string;
    lessonId?: string;
    quizId?: string;
    videoKey?: string;
    sessionLessonId?: string;
    projectId?: string;
    projectStageId?: string;
    skillId?: string;
  },
) {
  const today = vietnamDateKey();
  const orConds: Array<Record<string, unknown>> = [];
  if (match.problemId) orConds.push({ problemId: match.problemId });
  if (match.lessonId) orConds.push({ lessonId: match.lessonId });
  if (match.quizId) orConds.push({ quizId: match.quizId });
  if (match.videoKey) orConds.push({ videoKey: match.videoKey });
  if (match.sessionLessonId) orConds.push({ sessionLessonId: match.sessionLessonId });
  if (match.projectId && match.projectStageId) {
    orConds.push({ projectId: match.projectId, projectStageId: match.projectStageId });
  }
  if (orConds.length === 0) return 0;

  const matching = await prisma.dailyStudyItem.findMany({
    where: {
      userId,
      day: today,
      status: { in: ["pending", "active"] },
      OR: orConds,
    },
    select: { id: true },
  });

  for (const row of matching) {
    await completeDailyStudyItem(userId, row.id, { verifiedByActivity: true }).catch(() => {});
  }
  return matching.length;
}

async function ensurePlanRowForDay(studentId: string, day: string) {
  const existing = await prisma.dailyStudyPlan.findUnique({
    where: { userId_day: { userId: studentId, day } },
    include: planInclude,
  });
  if (existing) return existing;
  return prisma.dailyStudyPlan.create({
    data: {
      userId: studentId,
      day,
      status: "pending",
      generatedBy: "teacher",
      estimatedMinutes: 0,
      targetMinutes: 35,
      focusTitle: "Lộ trình do giáo viên thiết kế",
    },
    include: planInclude,
  });
}

export async function addTeacherDailyStudyItem(
  studentId: string,
  teacherId: string,
  payload: {
    day?: string;
    category: string;
    title: string;
    reason?: string;
    coachingTip?: string;
    actionUrl?: string | null;
    estimatedMinutes?: number;
    problemId?: string | null;
    lessonId?: string | null;
    quizId?: string | null;
    videoKey?: string | null;
    projectId?: string | null;
    projectStageId?: string | null;
    sessionLessonId?: string | null;
    skillId?: string | null;
    difficulty?: string | null;
    pinnedByTeacher?: boolean;
  },
) {
  const day = payload.day || vietnamDateKey();
  const plan = await ensurePlanRowForDay(studentId, day);
  const type = payload.category === "quiz" || payload.category === "review" ? "quiz" : payload.category === "video" || payload.category === "lesson" ? "lesson" : "practice";

  const nextPos = plan.items.reduce((m, it) => Math.max(m, it.position), -1) + 1;
  const est = Math.max(2, Math.min(120, Math.round(payload.estimatedMinutes || 10)));

  await prisma.dailyStudyItem.create({
    data: {
      planId: plan.id,
      userId: studentId,
      day,
      position: nextPos,
      type,
      itemType: type,
      category: payload.category || "custom",
      title: payload.title.trim().slice(0, 160),
      reason: payload.reason?.trim().slice(0, 300) || "Nhiệm vụ giáo viên giao riêng hôm nay.",
      coachingTip: payload.coachingTip?.trim().slice(0, 260) || null,
      actionUrl: sanitizeActionUrl(payload.actionUrl),
      estimatedMinutes: est,
      problemId: payload.problemId || null,
      lessonId: payload.lessonId || null,
      quizId: payload.quizId || null,
      videoKey: payload.videoKey || null,
      projectId: payload.projectId || null,
      projectStageId: payload.projectStageId || null,
      sessionLessonId: payload.sessionLessonId || null,
      skillId: payload.skillId && VALID_SKILL_IDS.has(payload.skillId) ? payload.skillId : null,
      difficulty: payload.difficulty || null,
      source: "teacher",
      pinnedByTeacher: payload.pinnedByTeacher !== false,
      assignedById: teacherId,
      status: "pending",
    },
  });

  const allItems = await prisma.dailyStudyItem.findMany({ where: { planId: plan.id }, select: { estimatedMinutes: true, status: true } });
  const totalMin = allItems.reduce((s, i) => s + (i.estimatedMinutes || 5), 0);
  const doneCount = allItems.filter((i) => i.status === "completed").length;

  return prisma.dailyStudyPlan.update({
    where: { id: plan.id },
    data: {
      estimatedMinutes: totalMin,
      status: doneCount > 0 ? "in_progress" : "pending",
      generatedBy: plan.generatedBy === "ai" ? "hybrid" : "teacher",
    },
    include: planInclude,
  });
}

export async function updateTeacherDailyStudyItem(
  studentId: string,
  itemId: string,
  payload: {
    title?: string;
    reason?: string | null;
    coachingTip?: string | null;
    estimatedMinutes?: number;
    pinnedByTeacher?: boolean;
    status?: "pending" | "completed" | "skipped";
    position?: number;
  },
) {
  const existing = await prisma.dailyStudyItem.findUnique({ where: { id: itemId } });
  if (!existing || existing.userId !== studentId) return null;

  await prisma.dailyStudyItem.update({
    where: { id: itemId },
    data: {
      ...(payload.title !== undefined ? { title: payload.title.trim().slice(0, 160) } : {}),
      ...(payload.reason !== undefined ? { reason: payload.reason?.trim().slice(0, 300) || null } : {}),
      ...(payload.coachingTip !== undefined ? { coachingTip: payload.coachingTip?.trim().slice(0, 260) || null } : {}),
      ...(payload.estimatedMinutes !== undefined ? { estimatedMinutes: Math.max(2, Math.min(120, Math.round(payload.estimatedMinutes))) } : {}),
      ...(payload.pinnedByTeacher !== undefined ? { pinnedByTeacher: payload.pinnedByTeacher } : {}),
      ...(payload.position !== undefined ? { position: Math.max(0, Math.round(payload.position)) } : {}),
      ...(payload.status !== undefined
        ? {
            status: payload.status,
            completedAt: payload.status === "completed" ? existing.completedAt ?? new Date() : null,
          }
        : {}),
    },
  });

  if (!existing.planId) return null;
  const allItems = await prisma.dailyStudyItem.findMany({ where: { planId: existing.planId }, select: { estimatedMinutes: true, status: true } });
  const active = allItems.filter((i) => i.status !== "skipped");
  const done = active.filter((i) => i.status === "completed").length;
  const status = active.length === 0 ? "empty" : done === active.length ? "completed" : done > 0 ? "in_progress" : "pending";
  return prisma.dailyStudyPlan.update({
    where: { id: existing.planId },
    data: {
      estimatedMinutes: allItems.reduce((s, i) => s + (i.estimatedMinutes || 5), 0),
      status,
    },
    include: planInclude,
  });
}

export async function deleteTeacherDailyStudyItem(studentId: string, itemId: string) {
  const existing = await prisma.dailyStudyItem.findUnique({ where: { id: itemId } });
  if (!existing || existing.userId !== studentId) return null;
  await prisma.dailyStudyItem.delete({ where: { id: itemId } });
  if (!existing.planId) return null;
  const allItems = await prisma.dailyStudyItem.findMany({ where: { planId: existing.planId }, select: { estimatedMinutes: true, status: true } });
  const active = allItems.filter((i) => i.status !== "skipped");
  const done = active.filter((i) => i.status === "completed").length;
  const status = active.length === 0 ? "empty" : done === active.length ? "completed" : done > 0 ? "in_progress" : "pending";
  return prisma.dailyStudyPlan.update({
    where: { id: existing.planId },
    data: {
      estimatedMinutes: allItems.reduce((s, i) => s + (i.estimatedMinutes || 5), 0),
      status,
    },
    include: planInclude,
  });
}

export async function setDailyPlanTeacherNote(studentId: string, teacherId: string, day: string, note: string) {
  const plan = await ensurePlanRowForDay(studentId, day);
  return prisma.dailyStudyPlan.update({
    where: { id: plan.id },
    data: {
      teacherNote: note.trim() ? note.trim().slice(0, 600) : null,
      teacherNoteBy: teacherId,
      teacherNoteAt: note.trim() ? new Date() : null,
    },
    include: planInclude,
  });
}

export async function searchAssignableCatalog(query: string, type = "all") {
  const q = query.trim();
  const normQ = normalizeViSearch(q);

  const results: Array<{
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
  }> = [];

  if (type === "all" || type === "problem") {
    const problems = await prisma.problem.findMany({
      where: {
        status: "published",
        ...(q ? { title: { contains: q } } : {}),
      },
      select: { id: true, title: true, difficulty: true, estimatedTime: true, skillId: true },
      orderBy: { createdAt: "desc" },
      take: type === "problem" ? 30 : 12,
    });
    for (const p of problems) {
      results.push({
        key: `problem:${p.id}`,
        category: "practice",
        title: p.title,
        subtitle: `Bài tập · ${p.difficulty} · ~${p.estimatedTime || 12} phút`,
        actionUrl: `/problems/${p.id}`,
        estimatedMinutes: Math.max(6, Math.min(30, p.estimatedTime || 12)),
        difficulty: p.difficulty,
        problemId: p.id,
        skillId: p.skillId,
      });
    }
  }

  if (type === "all" || type === "video") {
    const videos = q
      ? searchCourseCatalogVideos(q, type === "video" ? 30 : 12)
      : getCourseVideoCatalog().videos.slice(0, type === "video" ? 30 : 12);
    for (const v of videos) {
      const mins = v.durationSeconds ? Math.max(3, Math.round(v.durationSeconds / 60)) : 6;
      results.push({
        key: `video:${v.id}`,
        category: "video",
        title: v.title,
        subtitle: `Video · ${v.topic} · ${mins} phút`,
        actionUrl: `/materials/videos/${v.id}${v.collectionId ? `?bo=${v.collectionId}` : ""}`,
        estimatedMinutes: mins,
        videoKey: v.id,
      });
    }
  }

  if (type === "all" || type === "lesson") {
    const lessons = await prisma.lesson.findMany({
      where: { status: "published", ...(q ? { title: { contains: q } } : {}) },
      select: { id: true, title: true, estimatedDuration: true, course: { select: { title: true } } },
      take: type === "lesson" ? 30 : 10,
    });
    for (const l of lessons) {
      results.push({
        key: `lesson:${l.id}`,
        category: "lesson",
        title: l.title,
        subtitle: `Bài học · ${l.course.title}`,
        actionUrl: `/lessons/${l.id}`,
        estimatedMinutes: Math.max(5, Math.min(20, l.estimatedDuration || 10)),
        lessonId: l.id,
      });
    }
  }

  if (type === "all" || type === "quiz") {
    const quizzes = await prisma.quiz.findMany({
      where: q ? { title: { contains: q } } : undefined,
      select: { id: true, title: true, lesson: { select: { title: true } } },
      take: type === "quiz" ? 25 : 8,
    });
    for (const quiz of quizzes) {
      results.push({
        key: `quiz:${quiz.id}`,
        category: "quiz",
        title: quiz.title,
        subtitle: `Quiz · ${quiz.lesson?.title || "Kiểm tra nhanh"}`,
        actionUrl: `/quizzes/${quiz.id}`,
        estimatedMinutes: 5,
        quizId: quiz.id,
      });
    }
  }

  if (type === "all" || type === "project") {
    for (const proj of PROJECT_CATALOG) {
      for (const st of proj.stages) {
        const hay = normalizeViSearch(`${proj.title} ${st.title} ${st.concepts.join(" ")}`);
        if (normQ && !hay.includes(normQ)) continue;
        results.push({
          key: `project:${proj.id}:${st.id}`,
          category: "project",
          title: `${proj.title} · Màn ${st.index}: ${st.title}`,
          subtitle: `Xưởng dự án · ${st.concepts.slice(0, 3).join(", ")}`,
          actionUrl: `/projects/${proj.id}?stage=${st.index}`,
          estimatedMinutes: 10,
          difficulty: st.difficultyTier === "basic" ? "easy" : "medium",
          projectId: proj.id,
          projectStageId: st.id,
        });
      }
    }
  }

  return results;
}
