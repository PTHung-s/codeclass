import prisma from "./prisma";
import { vnStartOfDay } from "./vnTime";
import { notifyNotificationChanged } from "../services/notificationEvents";
import { getCpPackTitleTierMap } from "../services/cpRoadmapService";
import { computeLongestStreakFromDates } from "./xp";

export type BadgeTier = "bronze" | "silver" | "gold" | "diamond";
export type BadgeCategory = "solving" | "roadmap" | "streak" | "community";

export interface BadgeDef {
  id: string;
  /** Stored DB `name` (kept stable for legacy IDs). */
  name: string;
  /** Vietnamese display title shown in the achievements cabinet. */
  label: string;
  description: string;
  icon: string;
  category: BadgeCategory;
  tier: BadgeTier;
  target: number;
  unit: string;
}

/**
 * 24-badge catalog.
 * The first 10 preserve exact legacy IDs so all previously awarded `UserBadge`
 * rows remain valid.
 */
export const BADGE_CATALOG: readonly BadgeDef[] = [
  // ── Giải bài & Độ khó ──
  { id: "first-blood", name: "First Blood", label: "Khai bút AC", description: "Giải đúng (AC) bài tập đầu tiên", icon: "⚡", category: "solving", tier: "bronze", target: 1, unit: "bài AC" },
  { id: "solver-10", name: "Solver 10", label: "Mười bài đầu tay", description: "Giải đúng 10 bài tập khác nhau", icon: "🌱", category: "solving", tier: "bronze", target: 10, unit: "bài AC" },
  { id: "solver-25", name: "Solver 25", label: "Quen tay thuật toán", description: "Giải đúng 25 bài tập khác nhau", icon: "🌿", category: "solving", tier: "silver", target: 25, unit: "bài AC" },
  { id: "problem-solver", name: "Problem Solver", label: "Người giải đố", description: "Giải đúng 50 bài tập khác nhau", icon: "🧩", category: "solving", tier: "silver", target: 50, unit: "bài AC" },
  { id: "solver-100", name: "Solver 100", label: "Trăm trận trăm thắng", description: "Giải đúng 100 bài tập khác nhau", icon: "🔥", category: "solving", tier: "gold", target: 100, unit: "bài AC" },
  { id: "solver-200", name: "Solver 200", label: "Kho báu thuật toán", description: "Giải đúng 200 bài tập khác nhau", icon: "💎", category: "solving", tier: "diamond", target: 200, unit: "bài AC" },
  { id: "perfect-score", name: "Perfect Score", label: "Chuẩn xác", description: "AC 5 lần nộp chấm tự động liên tiếp", icon: "💯", category: "solving", tier: "silver", target: 5, unit: "AC liên tiếp" },
  { id: "speed-demon", name: "Speed Demon", label: "Bứt tốc trong ngày", description: "Giải đúng 10 bài khác nhau trong 1 ngày", icon: "🚀", category: "solving", tier: "gold", target: 10, unit: "bài/ngày" },
  { id: "sharpshooter", name: "Sharpshooter", label: "Xạ thủ bài Khó", description: "Giải đúng bài Khó đầu tiên", icon: "🎯", category: "solving", tier: "silver", target: 1, unit: "bài Khó" },
  { id: "hard-5", name: "Hard Hunter 5", label: "Thợ săn bài Khó", description: "Giải đúng 5 bài Khó khác nhau", icon: "🏹", category: "solving", tier: "gold", target: 5, unit: "bài Khó" },
  { id: "hard-15", name: "Hard Master 15", label: "Chinh phục đỉnh Khó", description: "Giải đúng 15 bài Khó khác nhau", icon: "⚔️", category: "solving", tier: "diamond", target: 15, unit: "bài Khó" },

  // ── Chinh phục Lộ trình CP ──
  { id: "roadmap-t1", name: "Roadmap Tier 1", label: "Bước vào Đấu trường", description: "Giải đúng 15 bài CP Tầng 1–4", icon: "🛡️", category: "roadmap", tier: "bronze", target: 15, unit: "bài T1+" },
  { id: "roadmap-t2", name: "Roadmap Tier 2", label: "Chạm lõi Thuật toán", description: "Giải đúng 20 bài CP Tầng 2–4", icon: "🧭", category: "roadmap", tier: "silver", target: 20, unit: "bài T2+" },
  { id: "roadmap-t3", name: "Roadmap Tier 3", label: "Bậc thầy DP & Đồ thị", description: "Giải đúng 15 bài CP Tầng 3–4", icon: "🗺️", category: "roadmap", tier: "gold", target: 15, unit: "bài T3+" },
  { id: "roadmap-t4", name: "Roadmap Tier 4", label: "Thực chiến HSG QG", description: "Giải đúng 15 bài CP Tầng 4", icon: "👑", category: "roadmap", tier: "diamond", target: 15, unit: "bài T4" },

  // ── Bền bỉ & Học tập ──
  { id: "7-day-streak", name: "7-Day Streak", label: "Kiên trì 7 ngày", description: "Duy trì chuỗi học 7 ngày liên tiếp", icon: "🔥", category: "streak", tier: "bronze", target: 7, unit: "ngày" },
  { id: "streak-14", name: "14-Day Streak", label: "Nhịp học 2 tuần", description: "Duy trì chuỗi học 14 ngày liên tiếp", icon: "🌟", category: "streak", tier: "silver", target: 14, unit: "ngày" },
  { id: "30-day-veteran", name: "30-Day Veteran", label: "Chiến binh 30 ngày", description: "Duy trì chuỗi học 30 ngày liên tiếp", icon: "🏅", category: "streak", tier: "gold", target: 30, unit: "ngày" },
  { id: "streak-60", name: "60-Day Legend", label: "Bền bỉ 60 ngày", description: "Duy trì chuỗi học 60 ngày liên tiếp", icon: "💠", category: "streak", tier: "diamond", target: 60, unit: "ngày" },
  { id: "scholar", name: "Scholar", label: "Học giả", description: "Hoàn thành 10 bài học", icon: "📚", category: "streak", tier: "bronze", target: 10, unit: "bài học" },

  // ── Thi đấu & Cạnh tranh ──
  { id: "exam-veteran", name: "Exam Veteran", label: "Dạn dày Phòng thi", description: "Hoàn thành 3 phòng thi đã chấm điểm", icon: "📝", category: "community", tier: "silver", target: 3, unit: "phòng thi" },
  { id: "duel-top3", name: "Code Duel Top 3", label: "Đấu sĩ Code Duel", description: "Vào Top 3 một trận Code Duel", icon: "⚔️", category: "community", tier: "gold", target: 1, unit: "lần" },
  { id: "top-10", name: "Top 10", label: "Top 10 chăm chỉ", description: "Lọt Top 10 bảng xếp hạng XP", icon: "🏆", category: "community", tier: "silver", target: 1, unit: "lần" },
  { id: "grandmaster", name: "Grandmaster", label: "Cấp độ 31+", description: "Đạt cấp độ chăm chỉ 31 (XP)", icon: "⚡", category: "community", tier: "diamond", target: 31, unit: "level" },
];

export const BADGE_BY_ID = new Map<string, BadgeDef>(BADGE_CATALOG.map((b) => [b.id, b]));

export interface BadgeProgressSnapshot {
  acTotal: number;
  hardAc: number;
  bestAcStreak: number;
  bestDayAc: number;
  tier1PlusAc: number;
  tier2PlusAc: number;
  tier3PlusAc: number;
  tier4Ac: number;
  longestStreak: number;
  lessonCount: number;
  gradedExams: number;
  duelTop3: number;
  inTop10: number;
  xpLevel: number;
}

function normalizeTitle(title: string): string {
  return title.normalize("NFC").trim().toLowerCase().replace(/\s+/g, " ");
}

function isPassedSubmission(sub: { passed: boolean; note: string | null }): boolean {
  if (sub.passed) return true;
  if (sub.note && sub.note.includes("Auto-judge")) {
    const match = sub.note.match(/Auto-judge\s*\((\d+)\/(\d+)\)/);
    if (match && Number(match[2]) > 0 && Number(match[1]) === Number(match[2])) return true;
  }
  return false;
}

export function badgeProgressValue(def: BadgeDef, snap: BadgeProgressSnapshot): number {
  switch (def.id) {
    case "first-blood":
    case "solver-10":
    case "solver-25":
    case "problem-solver":
    case "solver-100":
    case "solver-200":
      return snap.acTotal;
    case "perfect-score":
      return snap.bestAcStreak;
    case "speed-demon":
      return snap.bestDayAc;
    case "sharpshooter":
    case "hard-5":
    case "hard-15":
      return snap.hardAc;
    case "roadmap-t1":
      return snap.tier1PlusAc;
    case "roadmap-t2":
      return snap.tier2PlusAc;
    case "roadmap-t3":
      return snap.tier3PlusAc;
    case "roadmap-t4":
      return snap.tier4Ac;
    case "7-day-streak":
    case "streak-14":
    case "30-day-veteran":
    case "streak-60":
      return snap.longestStreak;
    case "scholar":
      return snap.lessonCount;
    case "exam-veteran":
      return snap.gradedExams;
    case "duel-top3":
      return snap.duelTop3;
    case "top-10":
      return snap.inTop10;
    case "grandmaster":
      return snap.xpLevel;
    default:
      return 0;
  }
}

let badgesEnsured = false;

/** Seed badge definitions once per process. */
export async function ensureBadges() {
  if (badgesEnsured) return;
  for (const def of BADGE_CATALOG) {
    await prisma.badge.upsert({
      where: { id: def.id },
      update: { description: def.description, icon: def.icon, category: def.category },
      create: {
        id: def.id,
        name: def.name,
        description: def.description,
        icon: def.icon,
        category: def.category,
      },
    });
  }
  badgesEnsured = true;
}

/** Award a badge by exact catalog ID if the user doesn't already have it. */
async function awardBadge(userId: string, def: BadgeDef): Promise<boolean> {
  const existing = await prisma.userBadge.findUnique({
    where: { userId_badgeId: { userId, badgeId: def.id } },
    select: { id: true },
  });
  if (existing) return false;

  try {
    await prisma.userBadge.create({ data: { userId, badgeId: def.id } });
  } catch (err: any) {
    if (err?.code === "P2002") return false;
    throw err;
  }

  await prisma.notification.create({
    data: {
      userId,
      title: "🏆 Huy hiệu mới!",
      message: `Bạn vừa nhận huy hiệu "${def.label}" — ${def.description}`,
      type: "achievement",
      relatedEntityType: "badge",
      relatedEntityId: def.id,
    },
  });
  notifyNotificationChanged(userId);
  return true;
}

/** Compute lightweight progress snapshot for a single user (no code/statement blobs). */
export async function computeBadgeProgress(userId: string): Promise<BadgeProgressSnapshot> {
  const [submissions, lessonCount, gradedExams, duelTop3, userRow, higherXpCount] = await Promise.all([
    prisma.problemSubmission.findMany({
      where: { studentId: userId },
      select: { problemId: true, passed: true, note: true, createdAt: true },
      orderBy: { createdAt: "asc" },
    }),
    prisma.lessonProgress.count({ where: { userId } }),
    prisma.examAttempt.count({ where: { studentId: userId, gradeStatus: "graded" } }),
    prisma.codeDuelPlayer.count({ where: { userId, finalRank: { gte: 1, lte: 3 } } }),
    prisma.user.findUnique({ where: { id: userId }, select: { xp: true } }),
    prisma.user.findUnique({ where: { id: userId }, select: { xp: true, role: true } }).then(async (u) => {
      if (!u || u.role !== "student") return 999;
      return prisma.user.count({ where: { role: "student", status: "active", xp: { gt: u.xp } } });
    }),
  ]);

  const acProblemIds = new Set<string>();
  let bestAcStreak = 0;
  let currentAcStreak = 0;
  const todayStart = vnStartOfDay();
  const todayAcProblems = new Set<string>();
  const acDates: Date[] = [];

  for (const sub of submissions) {
    const passed = isPassedSubmission(sub);
    if (passed) {
      acProblemIds.add(sub.problemId);
      acDates.push(sub.createdAt);
      if (sub.createdAt >= todayStart) todayAcProblems.add(sub.problemId);
    }
    if (sub.note && sub.note.includes("Auto-judge")) {
      if (passed) {
        currentAcStreak += 1;
        if (currentAcStreak > bestAcStreak) bestAcStreak = currentAcStreak;
      } else {
        currentAcStreak = 0;
      }
    }
  }

  let hardAc = 0;
  let tier1Ac = 0;
  let tier2Ac = 0;
  let tier3Ac = 0;
  let tier4Ac = 0;

  if (acProblemIds.size > 0) {
    const problems = await prisma.problem.findMany({
      where: { id: { in: [...acProblemIds] } },
      select: { id: true, title: true, difficulty: true },
    });
    const tierMap = getCpPackTitleTierMap();
    for (const p of problems) {
      if (p.difficulty === "hard") hardAc += 1;
      const meta = tierMap.get(normalizeTitle(p.title));
      if (meta?.tierKey === "tier1") tier1Ac += 1;
      else if (meta?.tierKey === "tier2") tier2Ac += 1;
      else if (meta?.tierKey === "tier3") tier3Ac += 1;
      else if (meta?.tierKey === "tier4") tier4Ac += 1;
    }
  }

  // Also include submission dates for longest streak (matching prior behavior while using VN days).
  const longestStreak = computeLongestStreakFromDates(
    acDates.length > 0 ? acDates : submissions.map((s) => s.createdAt),
  );
  const xp = userRow?.xp ?? 0;
  const xpLevel = Math.floor(Math.sqrt(Math.max(0, xp) / 10)) + 1;

  return {
    acTotal: acProblemIds.size,
    hardAc,
    bestAcStreak,
    bestDayAc: todayAcProblems.size,
    tier1PlusAc: tier1Ac + tier2Ac + tier3Ac + tier4Ac,
    tier2PlusAc: tier2Ac + tier3Ac + tier4Ac,
    tier3PlusAc: tier3Ac + tier4Ac,
    tier4Ac,
    longestStreak,
    lessonCount,
    gradedExams,
    duelTop3,
    inTop10: higherXpCount < 10 ? 1 : 0,
    xpLevel,
  };
}

/** Check and award all applicable badges for a user. */
export async function checkBadges(userId: string) {
  await ensureBadges();
  const snap = await computeBadgeProgress(userId);
  for (const def of BADGE_CATALOG) {
    if (badgeProgressValue(def, snap) >= def.target) {
      await awardBadge(userId, def);
    }
  }
}
