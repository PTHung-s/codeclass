import prisma from "../utils/prisma";
import {
  MASTERY_RANKS,
  MAX_AUTO_RANK_TIER,
  MAX_RANK_TIER,
  MIN_VERIFIED_RANK_TIER,
  type StudentAcMetrics,
  compareStudentClimb,
  computeClassPercentile,
  evaluateMasteryRank,
  getMasteryRank,
} from "../data/masteryRanks";
import { getCpPackTitleTierMap, loadPackMetadataIndex } from "./cpRoadmapService";
import { USER_MASCOT_SELECT } from "../utils/mascotCatalog";
import { getLevelInfo } from "../utils/xp";
import { awardTokens } from "../utils/tokens";
import { notifyNotificationChanged } from "./notificationEvents";
import { BADGE_CATALOG, badgeProgressValue, checkBadges, computeBadgeProgress, ensureBadges } from "../utils/badgeEngine";
import { onlineStudentIds } from "./gameWebSocket";

function normalizeTitle(title: string): string {
  return title.normalize("NFC").trim().toLowerCase().replace(/\s+/g, " ");
}

function parseStringArray(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

function getPackSizeMap(): Map<string, number> {
  const map = new Map<string, number>();
  for (const pack of loadPackMetadataIndex()) {
    map.set(pack.packId, pack.problems.length);
  }
  return map;
}

export interface ClimberNode {
  userId: string;
  displayName: string;
  realName?: string;
  avatarUrl: string | null;
  selectedMascot: string;
  selectedFrame: string;
  selectedFrameRim: string;
  selectedFrameMood: string;
  online: boolean;
  isViewer: boolean;
  xp: number;
  xpLevel: number;
  currentTier: number;
  eligibleTier: number;
  verifiedTier: number;
  verifiedNote: string;
  verifiedAt: string | null;
  pendingPromotionTier: number | null;
  isCurrentVerified: boolean;
  progressToNext: number;
  treeAltitude: number;
  classRank: number;
  classPercentile: number;
  worldPercentile: number | null;
  rankTitle: string;
  pinnedTitle: string;
  pinnedBadges: Array<{ id: string; label: string; icon: string }>;
  badgeCount: number;
  metrics: StudentAcMetrics;
  gradedExams: number;
  bestExamPct: number | null;
  masteredSkills: number;
}

function isStaffRole(role: string): boolean {
  return role === "admin" || role === "teacher" || role === "teaching_assistant";
}

function buildMetricsForStudent(
  problemIds: Set<string>,
  problemMeta: Map<string, { difficulty: string; tierKey: "tier1" | "tier2" | "tier3" | "tier4" | null; packId: string | null }>,
  packSizes: Map<string, number>,
): StudentAcMetrics {
  let foundationAc = 0;
  let tier1Ac = 0;
  let tier2Ac = 0;
  let tier3Ac = 0;
  let tier4Ac = 0;
  let hardAc = 0;
  const packSolved = new Map<string, number>();

  for (const pid of problemIds) {
    const meta = problemMeta.get(pid);
    if (!meta) continue;
    if (meta.difficulty === "hard") hardAc += 1;
    if (meta.tierKey === "tier1") tier1Ac += 1;
    else if (meta.tierKey === "tier2") tier2Ac += 1;
    else if (meta.tierKey === "tier3") tier3Ac += 1;
    else if (meta.tierKey === "tier4") tier4Ac += 1;
    else foundationAc += 1;
    if (meta.packId) {
      packSolved.set(meta.packId, (packSolved.get(meta.packId) ?? 0) + 1);
    }
  }

  let completedPacks = 0;
  for (const [packId, solved] of packSolved.entries()) {
    const total = packSizes.get(packId) ?? 0;
    if (total > 0 && solved >= total) completedPacks += 1;
  }

  return {
    totalAc: problemIds.size,
    foundationAc,
    tier1Ac,
    tier2Ac,
    tier3Ac,
    tier4Ac,
    hardAc,
    completedPacks,
  };
}

/** Idempotently award one-time tokens for newly unlocked auto tiers (2..4). */
async function syncAutoRankRewards(userId: string, currentTier: number): Promise<void> {
  const maxAuto = Math.min(MAX_AUTO_RANK_TIER, currentTier);
  let highestAwardedTier = 0;
  let totalTokensAwarded = 0;

  for (let tier = 2; tier <= maxAuto; tier++) {
    const rank = getMasteryRank(tier);
    if (rank.rewardTokens <= 0) continue;
    const res = await awardTokens(userId, rank.rewardTokens, {
      reason: "rank_promotion",
      description: `Đạt bậc năng lực: ${rank.title}`,
      refType: "RankTier",
      refId: String(tier),
    });
    if (res.awarded) {
      highestAwardedTier = tier;
      totalTokensAwarded += rank.rewardTokens;
    }
  }

  if (highestAwardedTier > 0) {
    const rank = getMasteryRank(highestAwardedTier);
    await prisma.notification.create({
      data: {
        userId,
        title: `🌳 Đạt Bậc ${rank.tier}: ${rank.title}!`,
        message: `Chúc mừng bạn đã leo lên bậc ${rank.title} và nhận thưởng +${totalTokensAwarded} token.`,
        type: "achievement",
        relatedEntityType: "rank_tier",
        relatedEntityId: String(rank.tier),
      },
    });
    notifyNotificationChanged(userId);
  }
}

export async function buildClimbingTree(viewerId: string, viewerRole: string) {
  const staff = isStaffRole(viewerRole);
  const online = onlineStudentIds();

  const [students, passedSubs, gradedAttempts, masteredRows, allUserBadges, promotionExams] = await Promise.all([
    prisma.user.findMany({
      where: { role: "student", status: "active" },
      select: {
        id: true,
        fullName: true,
        nickname: true,
        avatarUrl: true,
        ...USER_MASCOT_SELECT,
        xp: true,
        verifiedRankTier: true,
        verifiedRankNote: true,
        verifiedRankAt: true,
        pinnedTitle: true,
        pinnedBadges: true,
      },
    }),
    prisma.problemSubmission.findMany({
      where: { passed: true, student: { role: "student", status: "active" } },
      select: { studentId: true, problemId: true },
    }),
    prisma.examAttempt.findMany({
      where: { gradeStatus: "graded", student: { role: "student", status: "active" } },
      select: { studentId: true, totalScore: true, maxScore: true },
    }),
    prisma.studentSkillMastery.findMany({
      where: { value: { gte: 0.8 }, user: { role: "student", status: "active" } },
      select: { userId: true },
    }),
    prisma.userBadge.findMany({
      where: { user: { role: "student", status: "active" } },
      select: { userId: true, badgeId: true, earnedAt: true },
    }),
    prisma.exam.findMany({
      where: { promotionTier: { not: null }, status: { in: ["published", "ready"] } },
      select: { id: true, title: true, promotionTier: true, durationMinutes: true, status: true },
      orderBy: [{ promotionTier: "asc" }, { createdAt: "desc" }],
    }),
  ]);

  const subsByStudent = new Map<string, Set<string>>();
  const allProblemIds = new Set<string>();
  for (const s of passedSubs) {
    let set = subsByStudent.get(s.studentId);
    if (!set) {
      set = new Set<string>();
      subsByStudent.set(s.studentId, set);
    }
    set.add(s.problemId);
    allProblemIds.add(s.problemId);
  }

  const problemMeta = new Map<string, { difficulty: string; tierKey: "tier1" | "tier2" | "tier3" | "tier4" | null; packId: string | null }>();
  if (allProblemIds.size > 0) {
    const problems = await prisma.problem.findMany({
      where: { id: { in: [...allProblemIds] } },
      select: { id: true, title: true, difficulty: true },
    });
    const tierMap = getCpPackTitleTierMap();
    for (const p of problems) {
      const cp = tierMap.get(normalizeTitle(p.title));
      problemMeta.set(p.id, {
        difficulty: p.difficulty,
        tierKey: cp?.tierKey ?? null,
        packId: cp?.packId ?? null,
      });
    }
  }

  const examStatsByStudent = new Map<string, { count: number; bestPct: number | null }>();
  for (const a of gradedAttempts) {
    const cur = examStatsByStudent.get(a.studentId) ?? { count: 0, bestPct: null };
    cur.count += 1;
    if (a.maxScore && a.maxScore > 0 && typeof a.totalScore === "number") {
      const pct = Math.round((a.totalScore / a.maxScore) * 100);
      cur.bestPct = cur.bestPct === null ? pct : Math.max(cur.bestPct, pct);
    }
    examStatsByStudent.set(a.studentId, cur);
  }

  const masteredByStudent = new Map<string, number>();
  for (const r of masteredRows) {
    masteredByStudent.set(r.userId, (masteredByStudent.get(r.userId) ?? 0) + 1);
  }

  const badgesByStudent = new Map<string, Map<string, Date>>();
  for (const ub of allUserBadges) {
    let map = badgesByStudent.get(ub.userId);
    if (!map) {
      map = new Map<string, Date>();
      badgesByStudent.set(ub.userId, map);
    }
    map.set(ub.badgeId, ub.earnedAt);
  }

  const badgeCatalogById = new Map(BADGE_CATALOG.map((b) => [b.id, b]));
  const packSizes = getPackSizeMap();

  const evaluated = students.map((u) => {
    const acSet = subsByStudent.get(u.id) ?? new Set<string>();
    const metrics = buildMetricsForStudent(acSet, problemMeta, packSizes);
    const evalRes = evaluateMasteryRank(metrics, u.verifiedRankTier);
    const ownedMap = badgesByStudent.get(u.id) ?? new Map<string, Date>();
    const pinnedIds = parseStringArray(u.pinnedBadges)
      .filter((id) => ownedMap.has(id) && badgeCatalogById.has(id))
      .slice(0, 3);
    const pinnedBadges = pinnedIds.map((id) => {
      const def = badgeCatalogById.get(id)!;
      return { id: def.id, label: def.label, icon: def.icon };
    });

    const validPinnedTitle =
      u.pinnedTitle && MASTERY_RANKS.some((r) => r.id === u.pinnedTitle && r.tier <= evalRes.currentTier)
        ? u.pinnedTitle
        : "";
    const examStats = examStatsByStudent.get(u.id) ?? { count: 0, bestPct: null };
    const xpLevel = getLevelInfo(u.xp).level;

    return {
      user: u,
      metrics,
      evalRes,
      ownedMap,
      pinnedBadges,
      validPinnedTitle,
      examStats,
      xpLevel,
    };
  });

  evaluated.sort((a, b) =>
    compareStudentClimb(
      {
        currentTier: a.evalRes.currentTier,
        progressToNext: a.evalRes.progressToNext,
        totalAc: a.metrics.totalAc,
        tier4Ac: a.metrics.tier4Ac,
        tier3Ac: a.metrics.tier3Ac,
        userId: a.user.id,
      },
      {
        currentTier: b.evalRes.currentTier,
        progressToNext: b.evalRes.progressToNext,
        totalAc: b.metrics.totalAc,
        tier4Ac: b.metrics.tier4Ac,
        tier3Ac: b.metrics.tier3Ac,
        userId: b.user.id,
      },
    ),
  );

  const totalStudents = evaluated.length;
  const climbScore = (item: (typeof evaluated)[number]) =>
    `${item.evalRes.currentTier}|${item.evalRes.progressToNext}|${item.metrics.totalAc}|${item.metrics.tier4Ac}|${item.metrics.tier3Ac}`;

  const climbers: ClimberNode[] = evaluated.map((item, idx) => {
    const key = climbScore(item);
    let firstSame = idx;
    while (firstSame > 0 && climbScore(evaluated[firstSame - 1]) === key) firstSame -= 1;
    let lastSame = idx;
    while (lastSame + 1 < totalStudents && climbScore(evaluated[lastSame + 1]) === key) lastSame += 1;
    const strictlyBelow = totalStudents - 1 - lastSame;

    return {
      userId: item.user.id,
      displayName: item.user.nickname || item.user.fullName,
      ...(staff ? { realName: item.user.fullName } : {}),
      avatarUrl: item.user.avatarUrl,
      selectedMascot: item.user.selectedMascot,
      selectedFrame: item.user.selectedFrame,
      selectedFrameRim: item.user.selectedFrameRim,
      selectedFrameMood: item.user.selectedFrameMood,
      online: online.has(item.user.id),
      isViewer: item.user.id === viewerId,
      xp: item.user.xp,
      xpLevel: item.xpLevel,
      currentTier: item.evalRes.currentTier,
      eligibleTier: item.evalRes.eligibleTier,
      verifiedTier: item.evalRes.verifiedTier,
      verifiedNote: item.user.verifiedRankNote || "",
      verifiedAt: item.user.verifiedRankAt ? item.user.verifiedRankAt.toISOString() : null,
      pendingPromotionTier: item.evalRes.pendingPromotionTier,
      isCurrentVerified: item.evalRes.isCurrentVerified,
      progressToNext: item.evalRes.progressToNext,
      treeAltitude: item.evalRes.treeAltitude,
      classRank: firstSame + 1,
      classPercentile: computeClassPercentile(strictlyBelow, totalStudents),
      worldPercentile: item.evalRes.currentRank.worldPercentile,
      rankTitle: item.evalRes.currentRank.title,
      pinnedTitle: item.validPinnedTitle,
      pinnedBadges: item.pinnedBadges,
      badgeCount: item.ownedMap.size,
      metrics: item.metrics,
      gradedExams: item.examStats.count,
      bestExamPct: item.examStats.bestPct,
      masteredSkills: masteredByStudent.get(item.user.id) ?? 0,
    };
  });

  const climbersByTier = new Map<number, ClimberNode[]>();
  for (const r of MASTERY_RANKS) climbersByTier.set(r.tier, []);
  for (const c of climbers) {
    climbersByTier.get(c.currentTier)?.push(c);
  }

  const examsByTier = new Map<number, typeof promotionExams>();
  for (const ex of promotionExams) {
    if (!ex.promotionTier) continue;
    const arr = examsByTier.get(ex.promotionTier) ?? [];
    arr.push(ex);
    examsByTier.set(ex.promotionTier, arr);
  }

  const branches = MASTERY_RANKS.map((rank) => ({
    ...rank,
    climbers: climbersByTier.get(rank.tier) ?? [],
    exams: examsByTier.get(rank.tier) ?? [],
  }));

  const viewerItem = evaluated.find((e) => e.user.id === viewerId) ?? null;
  const viewerNode = climbers.find((c) => c.userId === viewerId) ?? null;

  let viewerBadges: Array<{
    id: string;
    label: string;
    description: string;
    icon: string;
    category: string;
    tier: string;
    target: number;
    unit: string;
    current: number;
    unlocked: boolean;
    earnedAt: string | null;
    pinned: boolean;
  }> = [];

  if (viewerItem) {
    // Lazily award any newly earned auto-tier tokens & badges without blocking the read.
    void syncAutoRankRewards(viewerId, viewerItem.evalRes.currentTier).catch(() => {});
    void checkBadges(viewerId).catch(() => {});
    const snap = await computeBadgeProgress(viewerId);
    const pinnedSet = new Set(viewerItem.pinnedBadges.map((b) => b.id));
    viewerBadges = BADGE_CATALOG.map((def) => {
      const current = badgeProgressValue(def, snap);
      const earnedAt = viewerItem.ownedMap.get(def.id) ?? null;
      const unlocked = Boolean(earnedAt) || current >= def.target;
      return {
        id: def.id,
        label: def.label,
        description: def.description,
        icon: def.icon,
        category: def.category,
        tier: def.tier,
        target: def.target,
        unit: def.unit,
        current,
        unlocked,
        earnedAt: earnedAt ? earnedAt.toISOString() : null,
        pinned: pinnedSet.has(def.id),
      };
    });
  } else {
    // Staff viewer still gets the catalog definition so they can preview the cabinet cleanly.
    await ensureBadges();
    viewerBadges = BADGE_CATALOG.map((def) => ({
      id: def.id,
      label: def.label,
      description: def.description,
      icon: def.icon,
      category: def.category,
      tier: def.tier,
      target: def.target,
      unit: def.unit,
      current: 0,
      unlocked: false,
      earnedAt: null,
      pinned: false,
    }));
  }

  return {
    totalStudents,
    maxAutoTier: MAX_AUTO_RANK_TIER,
    viewer: viewerNode && viewerItem
      ? {
          ...viewerNode,
          nextRank: viewerItem.evalRes.nextRank,
          nextRequirements: viewerItem.evalRes.nextRequirements,
          pendingWorldPercentile: viewerItem.evalRes.pendingPromotionTier
            ? getMasteryRank(viewerItem.evalRes.pendingPromotionTier).worldPercentile
            : null,
        }
      : null,
    branches,
    badges: viewerBadges,
    pendingPromotions: staff ? climbers.filter((c) => c.pendingPromotionTier !== null) : [],
    allClimbers: staff ? climbers : [],
  };
}

export async function getStudentRankSummary(studentId: string) {
  const [user, passedSubs, userBadges] = await Promise.all([
    prisma.user.findUnique({
      where: { id: studentId },
      select: {
        id: true,
        role: true,
        xp: true,
        verifiedRankTier: true,
        verifiedRankNote: true,
        pinnedTitle: true,
        pinnedBadges: true,
      },
    }),
    prisma.problemSubmission.findMany({
      where: { studentId, passed: true },
      select: { problemId: true },
    }),
    prisma.userBadge.findMany({
      where: { userId: studentId },
      select: { badgeId: true, earnedAt: true },
      orderBy: { earnedAt: "desc" },
    }),
  ]);
  if (!user || user.role !== "student") return null;

  const acIds = new Set(passedSubs.map((s) => s.problemId));
  const problemMeta = new Map<string, { difficulty: string; tierKey: "tier1" | "tier2" | "tier3" | "tier4" | null; packId: string | null }>();
  if (acIds.size > 0) {
    const problems = await prisma.problem.findMany({
      where: { id: { in: [...acIds] } },
      select: { id: true, title: true, difficulty: true },
    });
    const tierMap = getCpPackTitleTierMap();
    for (const p of problems) {
      const cp = tierMap.get(normalizeTitle(p.title));
      problemMeta.set(p.id, { difficulty: p.difficulty, tierKey: cp?.tierKey ?? null, packId: cp?.packId ?? null });
    }
  }

  const metrics = buildMetricsForStudent(acIds, problemMeta, getPackSizeMap());
  const evaluation = evaluateMasteryRank(metrics, user.verifiedRankTier);
  const ownedSet = new Set(userBadges.map((b) => b.badgeId));
  const badgeCatalogById = new Map(BADGE_CATALOG.map((b) => [b.id, b]));
  const pinnedBadges = parseStringArray(user.pinnedBadges)
    .filter((id) => ownedSet.has(id) && badgeCatalogById.has(id))
    .slice(0, 3)
    .map((id) => {
      const def = badgeCatalogById.get(id)!;
      return { id: def.id, label: def.label, icon: def.icon };
    });

  return {
    currentTier: evaluation.currentTier,
    rankTitle: evaluation.currentRank.title,
    accent: evaluation.currentRank.accent,
    benchmark: evaluation.currentRank.benchmark,
    worldPercentile: evaluation.currentRank.worldPercentile,
    isCurrentVerified: evaluation.isCurrentVerified,
    pendingPromotionTier: evaluation.pendingPromotionTier,
    progressToNext: evaluation.progressToNext,
    totalAc: metrics.totalAc,
    badgeCount: ownedSet.size,
    totalBadges: BADGE_CATALOG.length,
    pinnedBadges,
    xpLevel: getLevelInfo(user.xp).level,
  };
}

export async function promoteStudentVerifiedTier(opts: {
  studentId: string;
  targetTier: number;
  note?: string;
  allowDowngrade?: boolean;
}): Promise<{ changed: boolean; verifiedRankTier: number; rewardAwarded: number }> {
  const { studentId, note = "", allowDowngrade = false } = opts;
  const targetTier = Math.floor(opts.targetTier);
  if (targetTier !== 0 && (targetTier < MIN_VERIFIED_RANK_TIER || targetTier > MAX_RANK_TIER)) {
    throw new Error("Bậc xác thực phải là 0 (gỡ) hoặc từ 5 đến 8.");
  }

  const student = await prisma.user.findFirst({
    where: { id: studentId, role: "student", status: "active" },
    select: { id: true, verifiedRankTier: true },
  });
  if (!student) {
    throw new Error("Không tìm thấy học sinh.");
  }

  const prevTier = student.verifiedRankTier ?? 0;
  if (!allowDowngrade && targetTier <= prevTier) {
    return { changed: false, verifiedRankTier: prevTier, rewardAwarded: 0 };
  }

  const cleanNote = note.trim().slice(0, 200);
  await prisma.user.update({
    where: { id: studentId },
    data: {
      verifiedRankTier: targetTier,
      verifiedRankNote: targetTier === 0 ? "" : cleanNote,
      verifiedRankAt: targetTier === 0 ? null : new Date(),
    },
  });

  let rewardAwarded = 0;
  if (targetTier > prevTier && targetTier >= MIN_VERIFIED_RANK_TIER) {
    const startTier = Math.max(MIN_VERIFIED_RANK_TIER, prevTier + 1);
    for (let t = startTier; t <= targetTier; t++) {
      const rank = getMasteryRank(t);
      if (rank.rewardTokens > 0) {
        const res = await awardTokens(studentId, rank.rewardTokens, {
          reason: "rank_promotion",
          description: `Xác thực bậc ${rank.title}`,
          refType: "RankTier",
          refId: String(t),
        });
        if (res.awarded) rewardAwarded += rank.rewardTokens;
      }
    }
    const rank = getMasteryRank(targetTier);
    await prisma.notification.create({
      data: {
        userId: studentId,
        title: `🏆 Thăng hạng ${rank.title}!`,
        message: `${cleanNote ? `${cleanNote} — ` : ""}Bạn đã chính thức được xác thực Bậc ${rank.tier} (${rank.title})${rewardAwarded > 0 ? ` và nhận +${rewardAwarded} token` : ""}.`,
        type: "achievement",
        relatedEntityType: "rank_tier",
        relatedEntityId: String(targetTier),
      },
    });
    notifyNotificationChanged(studentId);
  }

  return { changed: targetTier !== prevTier, verifiedRankTier: targetTier, rewardAwarded };
}

export async function updateStudentPins(opts: {
  userId: string;
  pinnedBadges?: string[];
  pinnedTitle?: string;
}) {
  const { userId } = opts;
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, role: true, verifiedRankTier: true, pinnedBadges: true, pinnedTitle: true },
  });
  if (!user) throw new Error("Không tìm thấy tài khoản.");

  const data: { pinnedBadges?: string; pinnedTitle?: string } = {};

  if (Array.isArray(opts.pinnedBadges)) {
    // Run checkBadges first so a student who just unlocked a badge can pin it immediately.
    await checkBadges(userId);
    const owned = await prisma.userBadge.findMany({
      where: { userId },
      select: { badgeId: true },
    });
    const ownedSet = new Set(owned.map((b) => b.badgeId));
    const uniqueValid: string[] = [];
    for (const id of opts.pinnedBadges) {
      if (typeof id === "string" && ownedSet.has(id) && !uniqueValid.includes(id)) {
        uniqueValid.push(id);
        if (uniqueValid.length >= 3) break;
      }
    }
    data.pinnedBadges = JSON.stringify(uniqueValid);
  }

  if (typeof opts.pinnedTitle === "string") {
    const requested = opts.pinnedTitle.trim();
    if (!requested) {
      data.pinnedTitle = "";
    } else {
      const rankDef = MASTERY_RANKS.find((r) => r.id === requested);
      if (!rankDef) throw new Error("Danh hiệu không hợp lệ.");
      const summary = await getStudentRankSummary(userId);
      if (!summary || rankDef.tier > summary.currentTier) {
        throw new Error("Bạn chưa mở khóa danh hiệu này.");
      }
      data.pinnedTitle = rankDef.id;
    }
  }

  await prisma.user.update({ where: { id: userId }, data });
  return {
    pinnedBadges: parseStringArray(data.pinnedBadges ?? user.pinnedBadges),
    pinnedTitle: data.pinnedTitle ?? user.pinnedTitle,
  };
}
