/**
 * Data-driven Daily/Weekly Quests, Streak, Bestiary, NPC Affinity & External Activity
 * reward hooks for Project Studio (Chặng 2A–2C).
 *
 * - Every quest template is tagged with `tier: "basic" | "intermediate" | "advanced"`
 *   and filtered against `ENABLED_CONTENT_TIERS` (only basic & intermediate enabled!).
 * - Zero hardcoded topic coupling: adding new quest mechanics or connecting future
 *   worlds / topics only requires adding a template entry here.
 * - All token rewards pass an idempotent `refId` into `awardTokens`.
 */

import prisma from "../../utils/prisma";
import { awardTokens } from "../../utils/tokens";
import {
  clampTier,
  computeSpecialtyType,
  getTodayKey,
  getWeekKey,
  parseStringList,
  SEED_TIERS,
} from "./island";
import { parseModulesState } from "./machines";
import { NPC_CATALOG, pointsToHearts, type NpcId } from "./npcs";
import { ENABLED_CONTENT_TIERS, type ContentTier } from "./types";
import { normalizeMutation } from "./weather";

const SPECIES_NAMES: Record<number, string> = {
  1: "Lúa vàng",
  2: "Dâu đỏ",
  3: "Bí ngô",
  4: "Việt quất",
  5: "Nấm sao",
};

interface QuestTemplate {
  id: string;
  slot: 1 | 2 | 3;
  tier: ContentTier;
  questType: string;
  title: string;
  desc: string;
  target: (ctx: { plotLevel: number; bestScore: number; variants: number[] }) => number;
  meta?: (ctx: { variants: number[]; hash: number }) => Record<string, unknown>;
  formatTitle?: (target: number, meta: Record<string, unknown>) => string;
  rewardCoins: number;
  rewardTokens: number;
  rewardNpcId: NpcId;
  rewardNpcPts: number;
}

export const QUEST_TEMPLATES: QuestTemplate[] = [
  // Slot 1 — Warmup (1–2 min, keeps streak joyful without busywork trap)
  {
    id: "warmup-shift",
    slot: 1,
    tier: "basic",
    questType: "run_shift",
    title: "Khởi động ca đầu",
    desc: "Cử Mochi/Bot chạy thành công 1 ca trên đảo mới (bằng code).",
    target: () => 1,
    rewardCoins: 25,
    rewardTokens: 0,
    rewardNpcId: "co-may",
    rewardNpcPts: 6,
  },
  {
    id: "warmup-talk",
    slot: 1,
    tier: "basic",
    questType: "talk_npc",
    title: "Chào hỏi dân làng",
    desc: "Trò chuyện với 1 NPC bất kỳ trên đảo.",
    target: () => 1,
    rewardCoins: 25,
    rewardTokens: 0,
    rewardNpcId: "bac-bo",
    rewardNpcPts: 6,
  },
  {
    id: "warmup-friend-water",
    slot: 1,
    tier: "basic",
    questType: "friend_water",
    title: "Hàng xóm tốt bụng",
    desc: "Ghé Làng bạn bè và tưới phụ 1 ô cây đang lớn.",
    target: () => 1,
    rewardCoins: 30,
    rewardTokens: 0,
    rewardNpcId: "bac-bo",
    rewardNpcPts: 8,
  },

  // Slot 2 — Code Improvement (basic & intermediate — main Token driver!)
  {
    id: "code-score",
    slot: 2,
    tier: "basic",
    questType: "shift_score",
    title: "Ca thu hoạch chuẩn",
    desc: "Đạt mốc điểm chỉ tiêu trong 1 ca triển khai (không hardcode).",
    target: ({ plotLevel, bestScore }) => Math.max(25, Math.min(260, Math.round(Math.max(plotLevel * 22, bestScore * 0.65)))),
    formatTitle: (t) => `Đạt ${t}+ điểm trong 1 ca`,
    rewardCoins: 60,
    rewardTokens: 6,
    rewardNpcId: "co-may",
    rewardNpcPts: 12,
  },
  {
    id: "code-care",
    slot: 2,
    tier: "basic",
    questType: "care_actions",
    title: "Chăm vườn khéo léo",
    desc: "Dùng code tưới cây khô/đóng băng hoặc nhổ cỏ (water / clear).",
    target: ({ plotLevel }) => (plotLevel >= 2 ? 3 : 2),
    formatTitle: (t) => `Tưới hoặc nhổ ${t} ô bằng code`,
    rewardCoins: 65,
    rewardTokens: 6,
    rewardNpcId: "bac-bo",
    rewardNpcPts: 12,
  },
  {
    id: "code-harvest-many",
    slot: 2,
    tier: "intermediate",
    questType: "harvest_total",
    title: "Gặt sạch bằng vòng lặp",
    desc: "Thu hoạch đủ số nông sản bằng code trong ngày.",
    target: ({ plotLevel }) => Math.max(5, plotLevel * 3 + 1),
    formatTitle: (t) => `Thu ${t} nông sản bằng code`,
    rewardCoins: 60,
    rewardTokens: 6,
    rewardNpcId: "co-may",
    rewardNpcPts: 12,
  },
  {
    id: "code-use-machine",
    slot: 2,
    tier: "intermediate",
    questType: "use_machine",
    title: "Bật dây chuyền máy",
    desc: "Gọi may_tuoi(), may_gieo() hoặc may_gat() trong 1 ca chạy Bot bằng code.",
    target: () => 1,
    rewardCoins: 65,
    rewardTokens: 6,
    rewardNpcId: "cu-long-den",
    rewardNpcPts: 12,
  },
  {
    id: "code-daily-sprint",
    slot: 2,
    tier: "basic",
    questType: "daily_sprint",
    title: "Thử Thách Hằng Ngày",
    desc: "Nộp bài vượt qua 1 lượt Thử Thách Hằng Ngày hôm nay.",
    target: () => 1,
    rewardCoins: 70,
    rewardTokens: 8,
    rewardNpcId: "doi-truong-soi",
    rewardNpcPts: 14,
  },

  // Slot 3 — Bé Bắp Contract (array / marking / frequency / filtering / crafting)
  {
    id: "contract-mill-craft",
    slot: 3,
    tier: "basic",
    questType: "mill_craft",
    title: "Mẻ bột thơm lừng",
    desc: "Xay chế biến nông sản trong Cối Xay tại Xưởng Máy.",
    target: () => 1,
    formatTitle: (t) => `Xay ${t} mẻ ở Cối Xay`,
    rewardCoins: 85,
    rewardTokens: 8,
    rewardNpcId: "be-bap",
    rewardNpcPts: 14,
  },
  {
    id: "contract-distinct",
    slot: 3,
    tier: "intermediate",
    questType: "distinct_in_shift",
    title: "Giỏ hàng đa sắc",
    desc: "Thu hoạch nhiều loại nông sản khác nhau trong cùng 1 ca (mảng đánh dấu!).",
    target: ({ variants }) => Math.min(variants.length, variants.length >= 4 ? 3 : 2),
    formatTitle: (t) => `Gom ${t} loại cây trong 1 ca`,
    rewardCoins: 90,
    rewardTokens: 10,
    rewardNpcId: "be-bap",
    rewardNpcPts: 15,
  },
  {
    id: "contract-species",
    slot: 3,
    tier: "basic",
    questType: "harvest_species",
    title: "Đơn đặt hàng của Bé Bắp",
    desc: "Thu đủ số lượng loại cây Bé Bắp đang cần bằng code.",
    target: ({ plotLevel }) => Math.max(2, Math.min(6, plotLevel + 1)),
    meta: ({ variants, hash }) => {
      const sp = variants[hash % variants.length] ?? 1;
      return { speciesId: sp, speciesName: SPECIES_NAMES[sp] ?? `#${sp}` };
    },
    formatTitle: (t, m) => `Thu ${t} ${String(m.speciesName || "cây")} cho Bé Bắp`,
    rewardCoins: 90,
    rewardTokens: 10,
    rewardNpcId: "be-bap",
    rewardNpcPts: 15,
  },
  {
    id: "contract-mutation",
    slot: 3,
    tier: "intermediate",
    questType: "harvest_mutated",
    title: "Săn nông sản đột biến",
    desc: "Thu nông sản có đột biến thời tiết (hoặc bật Phân Bón Ánh Sao).",
    target: () => 1,
    formatTitle: (t) => `Thu ${t} cây đột biến`,
    rewardCoins: 95,
    rewardTokens: 10,
    rewardNpcId: "cu-long-den",
    rewardNpcPts: 15,
  },
];

const STREAK_MILESTONES = [
  { days: 3, tokens: 10, shields: 0 },
  { days: 7, tokens: 20, shields: 1 },
  { days: 14, tokens: 30, shields: 1 },
  { days: 30, tokens: 50, shields: 1 },
] as const;

function hashStr(s: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h;
}

function dayDiff(prevKey: string, nextKey: string): number {
  if (!prevKey || !nextKey) return 999;
  const a = Date.parse(`${prevKey}T00:00:00Z`);
  const b = Date.parse(`${nextKey}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 999;
  return Math.round((b - a) / 86400000);
}

export async function ensureDailyAndWeeklyQuests(
  userId: string,
  projectId: string,
  island: { plotLevel: number; seedLevel: number; deployedScore: number },
  dayKey = getTodayKey(),
  weekKey = getWeekKey(),
) {
  const existing = await prisma.projectDailyQuest.findMany({
    where: { userId, projectId, dayKey: { in: [dayKey, weekKey] } },
    orderBy: [{ slot: "asc" }],
  });

  const existingDailySlots = new Set(existing.filter((q) => q.dayKey === dayKey).map((q) => q.slot));
  const existingWeeklySlots = new Set(existing.filter((q) => q.dayKey === weekKey).map((q) => q.slot));
  const seedTier = clampTier(SEED_TIERS, island.seedLevel);
  const ctx = { plotLevel: island.plotLevel, bestScore: island.deployedScore, variants: seedTier.variants };
  const toCreate: Array<{
    userId: string;
    projectId: string;
    dayKey: string;
    slot: number;
    questType: string;
    title: string;
    desc: string;
    target: number;
    metaJson: string;
    rewardCoins: number;
    rewardTokens: number;
    rewardNpcId: string | null;
    rewardNpcPts: number;
  }> = [];

  for (const slot of [1, 2, 3] as const) {
    if (existingDailySlots.has(slot)) continue;
    const pool = QUEST_TEMPLATES.filter((t) => t.slot === slot && ENABLED_CONTENT_TIERS.has(t.tier));
    const h = hashStr(`${userId}:${dayKey}:${slot}`);
    const tpl = pool[h % pool.length] ?? pool[0];
    if (!tpl) continue;
    const target = tpl.target(ctx);
    const meta = tpl.meta ? tpl.meta({ variants: seedTier.variants, hash: h >>> 3 }) : {};
    toCreate.push({
      userId,
      projectId,
      dayKey,
      slot,
      questType: tpl.questType,
      title: tpl.formatTitle ? tpl.formatTitle(target, meta) : tpl.title,
      desc: tpl.desc,
      target,
      metaJson: JSON.stringify(meta),
      rewardCoins: tpl.rewardCoins,
      rewardTokens: tpl.rewardTokens,
      rewardNpcId: tpl.rewardNpcId,
      rewardNpcPts: tpl.rewardNpcPts,
    });
  }

  if (!existingDailySlots.has(4)) {
    toCreate.push({
      userId,
      projectId,
      dayKey,
      slot: 4,
      questType: "daily_chest",
      title: "Rương đủ 3/3 hôm nay",
      desc: "Hoàn thành cả 3 nhiệm vụ trong ngày để nhận thưởng thêm & Phân Bón!",
      target: 3,
      metaJson: JSON.stringify({ bonusFertilizer: 1 }),
      rewardCoins: 40,
      rewardTokens: 6,
      rewardNpcId: "bac-bo",
      rewardNpcPts: 10,
    });
  }

  if (!existingWeeklySlots.has(11)) {
    toCreate.push({
      userId,
      projectId,
      dayKey: weekKey,
      slot: 11,
      questType: "run_shift",
      title: "Chuyên gia Mùa Vụ (Tuần)",
      desc: "Cử Mochi/Bot chạy thành công 5 ca khác nhau trong tuần.",
      target: 5,
      metaJson: "{}",
      rewardCoins: 240,
      rewardTokens: 15,
      rewardNpcId: "doi-truong-soi",
      rewardNpcPts: 20,
    });
  }

  if (!existingWeeklySlots.has(12)) {
    toCreate.push({
      userId,
      projectId,
      dayKey: weekKey,
      slot: 12,
      questType: "harvest_mutated",
      title: "Nhà Sưu Tầm Đột Biến (Tuần)",
      desc: "Thu hoạch 6 nông sản đột biến trong tuần (dùng thời tiết hoặc Phân Bón).",
      target: 6,
      metaJson: "{}",
      rewardCoins: 200,
      rewardTokens: 15,
      rewardNpcId: "cu-long-den",
      rewardNpcPts: 20,
    });
  }

  if (toCreate.length > 0) {
    for (const row of toCreate) {
      await prisma.projectDailyQuest
        .upsert({
          where: { userId_projectId_dayKey_slot: { userId: row.userId, projectId: row.projectId, dayKey: row.dayKey, slot: row.slot } },
          create: row,
          update: {},
        })
        .catch(() => {});
    }
    return prisma.projectDailyQuest.findMany({
      where: { userId, projectId, dayKey: { in: [dayKey, weekKey] } },
      orderBy: [{ slot: "asc" }],
    });
  }
  return existing;
}

export async function addNpcPoints(userId: string, projectId: string, npcId: string, delta: number) {
  if (!(npcId in NPC_CATALOG) || delta <= 0) return null;
  return prisma.$transaction(async (tx) => {
    await tx.projectNpcRelation.upsert({
      where: { userId_projectId_npcId: { userId, projectId, npcId } },
      create: { userId, projectId, npcId, points: 0, hearts: 0 },
      update: {},
    });
    const updated = await tx.projectNpcRelation.update({
      where: { userId_projectId_npcId: { userId, projectId, npcId } },
      data: { points: { increment: delta } },
    });
    const nextHearts = pointsToHearts(updated.points);
    if (nextHearts !== updated.hearts) {
      return tx.projectNpcRelation.update({
        where: { userId_projectId_npcId: { userId, projectId, npcId } },
        data: { hearts: nextHearts },
      });
    }
    return updated;
  });
}

export async function touchIslandStreak(
  userId: string,
  islandId: string,
  projectId: string,
  dayKey = getTodayKey(),
): Promise<{ streakDays: number; usedShield: boolean; milestoneTokens: number }> {
  const row = await prisma.projectIsland.findUnique({
    where: { id: islandId },
    select: { streakDays: true, bestStreakDays: true, streakShields: true, lastStreakDay: true },
  });
  if (!row || row.lastStreakDay === dayKey) {
    return { streakDays: row?.streakDays ?? 0, usedShield: false, milestoneTokens: 0 };
  }
  const diff = dayDiff(row.lastStreakDay, dayKey);
  let nextDays = 1;
  let usedShield = false;
  let shields = row.streakShields;
  if (diff === 1) {
    nextDays = row.streakDays + 1;
  } else if (diff === 2 && shields > 0 && row.streakDays > 0) {
    nextDays = row.streakDays + 1;
    shields -= 1;
    usedShield = true;
  }
  const best = Math.max(row.bestStreakDays, nextDays);

  let nextShields = shields;
  const matchedMilestones = STREAK_MILESTONES.filter((ms) => nextDays === ms.days);
  for (const ms of matchedMilestones) {
    nextShields = Math.min(2, nextShields + ms.shields);
  }

  const claimed = await prisma.projectIsland.updateMany({
    where: { id: islandId, lastStreakDay: { not: dayKey } },
    data: { streakDays: nextDays, bestStreakDays: best, streakShields: nextShields, lastStreakDay: dayKey },
  });
  if (claimed.count === 0) {
    return { streakDays: row.streakDays, usedShield: false, milestoneTokens: 0 };
  }

  let milestoneTokens = 0;
  for (const ms of matchedMilestones) {
    const res = await awardTokens(userId, ms.tokens, {
      reason: "project_island_streak",
      description: `Chuỗi Đảo ${ms.days} ngày liên tiếp`,
      refType: "project_streak",
      refId: `${projectId}:${ms.days}`,
    });
    if (res.awarded) milestoneTokens += ms.tokens;
  }
  return { streakDays: nextDays, usedShield, milestoneTokens };
}

export async function recordBestiaryEntries(
  userId: string,
  projectId: string,
  harvested: Array<{ variant: number; mutation: string; value: number }>,
): Promise<Array<{ speciesId: number; mutation: string; value: number }>> {
  const newlyFound: Array<{ speciesId: number; mutation: string; value: number }> = [];
  if (harvested.length === 0) return newlyFound;

  const grouped = new Map<string, { speciesId: number; mutation: string; count: number; maxVal: number }>();
  for (const item of harvested) {
    if (item.variant < 1 || item.variant > 5) continue;
    const mut = normalizeMutation(item.mutation);
    const k = `${item.variant}:${mut}`;
    const g = grouped.get(k);
    if (g) {
      g.count += 1;
      if (item.value > g.maxVal) g.maxVal = item.value;
    } else {
      grouped.set(k, { speciesId: item.variant, mutation: mut, count: 1, maxVal: item.value });
    }
  }

  for (const g of grouped.values()) {
    const existing = await prisma.projectBestiaryEntry.findUnique({
      where: { userId_projectId_speciesId_mutation: { userId, projectId, speciesId: g.speciesId, mutation: g.mutation } },
    });
    if (!existing) {
      await prisma.projectBestiaryEntry.create({
        data: { userId, projectId, speciesId: g.speciesId, mutation: g.mutation, count: g.count, bestValue: g.maxVal },
      });
      newlyFound.push({ speciesId: g.speciesId, mutation: g.mutation, value: g.maxVal });
    } else {
      await prisma.projectBestiaryEntry.update({
        where: { id: existing.id },
        data: { count: { increment: g.count }, bestValue: Math.max(existing.bestValue, g.maxVal) },
      });
    }
  }
  return newlyFound;
}

export async function advanceQuests(
  userId: string,
  projectId: string,
  island: { plotLevel: number; seedLevel: number; deployedScore: number },
  event:
    | { kind: "talk_npc" }
    | { kind: "friend_water" }
    | { kind: "daily_sprint" }
    | { kind: "mill_craft"; batches?: number }
    | {
        kind: "deploy_shift";
        score: number;
        hardcodePenalty: boolean;
        harvestedCount: number;
        careCount: number;
        distinctCount: number;
        speciesCounts: Record<number, number>;
        mutatedCount: number;
        usedMachine?: boolean;
      },
) {
  const dayKey = getTodayKey();
  const weekKey = getWeekKey();
  const quests = await ensureDailyAndWeeklyQuests(userId, projectId, island, dayKey, weekKey);
  const completedNow: string[] = [];

  for (const q of quests) {
    if (q.claimed || q.slot === 4 || q.progress >= q.target) continue;
    let next = q.progress;
    let meta: Record<string, unknown> = {};
    try { meta = JSON.parse(q.metaJson || "{}"); } catch {}

    if (event.kind === "talk_npc" && q.questType === "talk_npc") {
      next = q.progress + 1;
    } else if (event.kind === "friend_water" && q.questType === "friend_water") {
      next = q.progress + 1;
    } else if (event.kind === "daily_sprint" && q.questType === "daily_sprint") {
      next = q.progress + 1;
    } else if (event.kind === "mill_craft" && q.questType === "mill_craft") {
      next = q.progress + Math.max(1, Math.trunc(event.batches ?? 1));
    } else if (event.kind === "deploy_shift") {
      if (q.questType === "run_shift" && event.score > 0) next = q.progress + 1;
      else if (q.questType === "shift_score" && !event.hardcodePenalty) next = Math.max(q.progress, event.score);
      else if (q.questType === "care_actions") next = q.progress + event.careCount;
      else if (q.questType === "harvest_total") next = q.progress + event.harvestedCount;
      else if (q.questType === "distinct_in_shift") next = Math.max(q.progress, event.distinctCount);
      else if (q.questType === "harvest_species") {
        const sp = Number(meta.speciesId || 1);
        next = q.progress + (event.speciesCounts[sp] ?? 0);
      } else if (q.questType === "harvest_mutated") {
        next = q.progress + event.mutatedCount;
      } else if (q.questType === "use_machine" && event.usedMachine) {
        next = q.progress + 1;
      }
    }

    const clamped = Math.min(q.target, next);
    if (clamped !== q.progress) {
      await prisma.projectDailyQuest.update({ where: { id: q.id }, data: { progress: clamped } });
      if (clamped >= q.target && q.progress < q.target) completedNow.push(q.title);
    }
  }

  // Sync slot 4 daily chest progress (count of completed slots 1..3)
  const freshDaily = await prisma.projectDailyQuest.findMany({
    where: { userId, projectId, dayKey },
  });
  const doneCore = freshDaily.filter((q) => q.slot >= 1 && q.slot <= 3 && q.progress >= q.target).length;
  const chest = freshDaily.find((q) => q.slot === 4);
  if (chest && !chest.claimed && chest.progress !== doneCore) {
    await prisma.projectDailyQuest.update({ where: { id: chest.id }, data: { progress: Math.min(3, doneCore) } });
  }
  return completedNow;
}

export interface IslandMilestoneDef {
  id:
    | "ms-bot-shifts"
    | "ms-machine-eng"
    | "ms-daily-sprint"
    | "ms-kind-neighbor"
    | "ms-master-miller"
    | "ms-all-stages";
  title: string;
  desc: string;
  emoji: string;
  target: number;
  rewardCoins: number;
  rewardTokens: number;
}

export interface IslandMasteryMilestone extends IslandMilestoneDef {
  progress: number;
  claimed: boolean;
  canClaim: boolean;
}

export const ISLAND_MILESTONES: IslandMilestoneDef[] = [
  {
    id: "ms-bot-shifts",
    title: "Kỹ Sư Tự Động",
    desc: "Chạy Bot trên đảo đạt kỷ lục từ 150 điểm trở lên.",
    emoji: "🤖",
    target: 150,
    rewardCoins: 120,
    rewardTokens: 10,
  },
  {
    id: "ms-machine-eng",
    title: "Thợ Máy Tài Ba",
    desc: "Nâng cấp thành công 2 module máy bằng code unit test.",
    emoji: "⚙️",
    target: 2,
    rewardCoins: 160,
    rewardTokens: 15,
  },
  {
    id: "ms-daily-sprint",
    title: "Chiến Binh Đấu Ngày",
    desc: "Hoàn thành 2 lượt Thử Thách Hằng Ngày.",
    emoji: "⚡",
    target: 2,
    rewardCoins: 150,
    rewardTokens: 15,
  },
  {
    id: "ms-kind-neighbor",
    title: "Hàng Xóm Thân Thiện",
    desc: "Ghé Làng bạn bè và tưới phụ vườn bạn 5 lần.",
    emoji: "💧",
    target: 5,
    rewardCoins: 120,
    rewardTokens: 10,
  },
  {
    id: "ms-master-miller",
    title: "Nghệ Nhân Cối Xay",
    desc: "Xay chế biến 3 mẻ nông sản tại Xưởng Máy.",
    emoji: "🌾",
    target: 3,
    rewardCoins: 140,
    rewardTokens: 12,
  },
  {
    id: "ms-all-stages",
    title: "Chinh Phục Chiến Dịch",
    desc: "Vượt qua ít nhất 6 màn chơi Chiến Dịch.",
    emoji: "🏆",
    target: 6,
    rewardCoins: 200,
    rewardTokens: 20,
  },
];

export interface MilestoneIslandSnapshot {
  deployedScore?: number;
  modulesJson?: string | null;
  claimedMilestonesJson?: string | null;
  totalMachineUpgrades?: number;
  totalDailySprints?: number;
  totalFriendWaters?: number;
  totalMillCrafts?: number;
}

function countUpgradedModulesFromJson(modulesJson: string | null | undefined): number {
  const mods = parseModulesState(modulesJson);
  let total = 0;
  for (const m of Object.values(mods)) {
    if (m.level > 1) total += m.level - 1;
  }
  return total;
}

export function buildMasteryMilestones(
  islandRow: MilestoneIslandSnapshot,
  clearedStages: number,
): IslandMasteryMilestone[] {
  const claimed = new Set(parseStringList(islandRow.claimedMilestonesJson, 20));
  const machineUpgrades = Math.max(
    islandRow.totalMachineUpgrades ?? 0,
    countUpgradedModulesFromJson(islandRow.modulesJson),
  );
  const progressById: Record<IslandMilestoneDef["id"], number> = {
    "ms-bot-shifts": Math.max(0, islandRow.deployedScore ?? 0),
    "ms-machine-eng": machineUpgrades,
    "ms-daily-sprint": Math.max(0, islandRow.totalDailySprints ?? 0),
    "ms-kind-neighbor": Math.max(0, islandRow.totalFriendWaters ?? 0),
    "ms-master-miller": Math.max(0, islandRow.totalMillCrafts ?? 0),
    "ms-all-stages": Math.max(0, clearedStages || 0),
  };

  return ISLAND_MILESTONES.map((def) => {
    const raw = progressById[def.id] ?? 0;
    const isClaimed = claimed.has(def.id);
    return {
      ...def,
      progress: Math.min(def.target, raw),
      claimed: isClaimed,
      canClaim: raw >= def.target && !isClaimed,
    };
  });
}

export async function claimMasteryMilestone(
  userId: string,
  projectId: string,
  milestoneId: string,
): Promise<
  | { ok: true; coinsAwarded: number; tokensAwarded: number; milestone: IslandMilestoneDef }
  | { ok: false; status: number; error: string }
> {
  const def = ISLAND_MILESTONES.find((m) => m.id === milestoneId);
  if (!def) {
    return { ok: false, status: 400, error: "Mốc thành tựu không hợp lệ." };
  }

  const [island, clearedStages] = await Promise.all([
    prisma.projectIsland.findUnique({ where: { userId_projectId: { userId, projectId } } }),
    prisma.projectProgress.count({ where: { userId, projectId, passed: true } }),
  ]);
  if (!island) {
    return { ok: false, status: 404, error: "Chưa tìm thấy đảo của bạn." };
  }

  const list = buildMasteryMilestones(island, clearedStages);
  const item = list.find((m) => m.id === def.id);
  if (!item) {
    return { ok: false, status: 404, error: "Không tìm thấy mốc thành tựu." };
  }
  if (item.claimed) {
    return { ok: false, status: 400, error: "Bạn đã nhận thưởng mốc thành tựu này rồi." };
  }
  if (!item.canClaim) {
    return { ok: false, status: 400, error: `Chưa đạt mục tiêu (${item.progress}/${item.target}).` };
  }

  const existingClaimed = parseStringList(island.claimedMilestonesJson, 20);
  const nextClaimedJson = JSON.stringify([...existingClaimed, def.id]);
  const upd = await prisma.projectIsland.updateMany({
    where: { id: island.id, claimedMilestonesJson: island.claimedMilestonesJson },
    data: {
      claimedMilestonesJson: nextClaimedJson,
      coins: { increment: def.rewardCoins },
      totalCoinsEarned: { increment: def.rewardCoins },
    },
  });
  if (upd.count === 0) {
    return { ok: false, status: 409, error: "Mốc thành tựu vừa được nhận trước đó." };
  }

  let tokensAwarded = 0;
  if (def.rewardTokens > 0) {
    const res = await awardTokens(userId, def.rewardTokens, {
      reason: "project_island_milestone",
      description: `Thành tựu Đảo: ${def.title}`,
      refType: "project_milestone",
      refId: `${projectId}:ms:${def.id}`,
    });
    if (res.awarded) tokensAwarded = def.rewardTokens;
  }

  return {
    ok: true,
    coinsAwarded: def.rewardCoins,
    tokensAwarded,
    milestone: def,
  };
}

export async function grantRelic(islandId: string, relicId: string) {
  const row = await prisma.projectIsland.findUnique({
    where: { id: islandId },
    select: { unlockedRelicsJson: true },
  });
  if (!row) return;
  const cur = parseStringList(row.unlockedRelicsJson, 10);
  if (cur.includes(relicId)) return;
  await prisma.projectIsland.update({
    where: { id: islandId },
    data: { unlockedRelicsJson: JSON.stringify([...cur, relicId]) },
  });
}

/**
 * Non-blocking 2-way reward hook from real CodeClass study activities
 * (attendance check-in & first-time Problem AC). Never touches Mastery Rank AC.
 */
export async function grantIslandActivityBonus(
  userId: string,
  source: "attendance" | "ac",
  projectId = "sunlit-harvest",
): Promise<void> {
  try {
    const today = getTodayKey();
    const island = await prisma.projectIsland.upsert({
      where: { userId_projectId: { userId, projectId } },
      create: {
        userId,
        projectId,
        islandName: "Thung Lũng Mùa Màng",
        specialtyType: computeSpecialtyType(userId),
        nextSeed: 1,
        deployedSeed: 1,
      },
      update: {},
    });

    if (source === "attendance") {
      if (island.attBonusDayKey === today) return;
      await prisma.projectIsland.updateMany({
        where: { id: island.id, attBonusDayKey: { not: today } },
        data: { coins: { increment: 20 }, totalCoinsEarned: { increment: 20 }, attBonusDayKey: today },
      });
      return;
    }

    if (source === "ac") {
      await prisma.$transaction(async (tx) => {
        const fresh = await tx.projectIsland.findUnique({ where: { id: island.id }, select: { acBonusDayKey: true, acBonusToday: true } });
        if (!fresh) return;
        if (fresh.acBonusDayKey !== today) {
          await tx.projectIsland.updateMany({
            where: { id: island.id, acBonusDayKey: { not: today } },
            data: {
              coins: { increment: 30 },
              totalCoinsEarned: { increment: 30 },
              fertilizer: { increment: 1 },
              acBonusDayKey: today,
              acBonusToday: 1,
            },
          });
        } else if (fresh.acBonusToday < 5) {
          await tx.projectIsland.updateMany({
            where: { id: island.id, acBonusDayKey: today, acBonusToday: { lt: 5 } },
            data: {
              coins: { increment: 30 },
              totalCoinsEarned: { increment: 30 },
              fertilizer: { increment: 1 },
              acBonusToday: { increment: 1 },
            },
          });
        }
      });
    }
  } catch (err) {
    console.error("[projectIsland] external activity bonus failed:", err);
  }
}
