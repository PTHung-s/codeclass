/**
 * Weekly Class Co-op World Events / Festivals for Project Studio.
 *
 * - 4 rotating weekly festivals with a featured `bonusSpeciesId` (2× event points + extra Xu on donation).
 * - Staff override stored in `SystemSetting` (`projectStudio.eventOverride`), mirroring `weather.ts`.
 * - Shared class contribution bar across 3 milestones (`300 / 900 / 1800` pts).
 * - Every contributor name is masked via `presentUserForViewer`; zero code/email/coins leaked.
 */

import prisma from "../../utils/prisma";
import { presentUserForViewer } from "../../utils/userPresentation";
import { getWeekKey, parseInventory } from "./island";

const SETTING_KEY = "projectStudio.eventOverride";
const ICT_OFFSET_MS = 7 * 60 * 60 * 1000;
const CACHE_MS = 5_000;

export type WorldFestivalId =
  | "sun-bread-fest"
  | "starlight-lanterns"
  | "giant-pumpkin-fair"
  | "island-greening";

export interface WorldFestivalDef {
  id: WorldFestivalId;
  name: string;
  emoji: string;
  tagline: string;
  accent: string;
  bonusSpeciesId: number;
}

export const WORLD_FESTIVAL_CATALOG: Record<WorldFestivalId, WorldFestivalDef> = {
  "sun-bread-fest": {
    id: "sun-bread-fest",
    name: "Lễ Hội Bánh Mì Nắng",
    emoji: "🥖",
    tagline: "Cả lớp cùng góp Lúa Vàng & nông sản để nướng ổ bánh mì khổng lồ thơm lừng!",
    accent: "#f59e0b",
    bonusSpeciesId: 1,
  },
  "starlight-lanterns": {
    id: "starlight-lanterns",
    name: "Đêm Đèn Lồng Sao Băng",
    emoji: "🏮",
    tagline: "Thắp sáng hàng trăm chiếc đèn lồng sao cùng Nấm Sao rực rỡ khắp thung lũng!",
    accent: "#8b5cf6",
    bonusSpeciesId: 5,
  },
  "giant-pumpkin-fair": {
    id: "giant-pumpkin-fair",
    name: "Hội Chợ Bí Ngô Khổng Lồ",
    emoji: "🎃",
    tagline: "Sưu tầm Bí Ngô & nông sản mùa thu để dựng lâu đài bí ngô rực lửa cho cả lớp!",
    accent: "#ea580c",
    bonusSpeciesId: 3,
  },
  "island-greening": {
    id: "island-greening",
    name: "Chiến Dịch Phủ Xanh Đảo",
    emoji: "🌿",
    tagline: "Chăm vườn, tưới giúp bạn bè và góp Dâu Đỏ để phủ xanh rực rỡ Đảo Mùa Màng!",
    accent: "#10b981",
    bonusSpeciesId: 2,
  },
};

export const WORLD_FESTIVAL_ORDER: WorldFestivalId[] = [
  "sun-bread-fest",
  "starlight-lanterns",
  "giant-pumpkin-fair",
  "island-greening",
];

export interface WorldEventMilestoneDef {
  tier: 1 | 2 | 3;
  title: string;
  targetPoints: number;
  coins: number;
  tokens: number;
  fertilizer: number;
}

export const WORLD_EVENT_MILESTONES: WorldEventMilestoneDef[] = [
  { tier: 1, title: "Khởi Động Lễ Hội", targetPoints: 300, coins: 50, tokens: 4, fertilizer: 0 },
  { tier: 2, title: "Thung Lũng Rực Sáng", targetPoints: 900, coins: 100, tokens: 8, fertilizer: 1 },
  { tier: 3, title: "Đại Tiệc Toàn Lớp", targetPoints: 1800, coins: 180, tokens: 12, fertilizer: 2 },
];

const BASE_DONATION_SPECIES: Array<{ speciesId: number; name: string; basePoints: number; baseCoins: number }> = [
  { speciesId: 1, name: "Lúa vàng", basePoints: 10, baseCoins: 8 },
  { speciesId: 2, name: "Dâu đỏ", basePoints: 18, baseCoins: 18 },
  { speciesId: 3, name: "Bí ngô", basePoints: 35, baseCoins: 45 },
  { speciesId: 4, name: "Việt quất", basePoints: 65, baseCoins: 95 },
  { speciesId: 5, name: "Nấm sao", basePoints: 120, baseCoins: 200 },
];

export interface EventDonationRate {
  speciesId: number;
  name: string;
  pointsPerUnit: number;
  coinsPerUnit: number;
  isBonus: boolean;
}

export interface WorldEventMilestoneView {
  tier: 1 | 2 | 3;
  title: string;
  targetPoints: number;
  coins: number;
  tokens: number;
  fertilizer: number;
  reached: boolean;
  claimed: boolean;
  canClaim: boolean;
}

export interface WorldEventContributor {
  rank: number;
  userId: string;
  displayName: string;
  avatarUrl: string | null;
  selectedMascot: string | null;
  points: number;
  donatedCrops: number;
}

export interface WorldEventData {
  eventKey: string;
  id: WorldFestivalId;
  name: string;
  emoji: string;
  tagline: string;
  accent: string;
  bonusSpeciesId: number;
  endsAt: string;
  source: "schedule" | "teacher";
  triggeredByName?: string;
  totalClassPoints: number;
  participantCount: number;
  myPoints: number;
  myDonatedCrops: number;
  milestones: WorldEventMilestoneView[];
  topContributors: WorldEventContributor[];
  donationRates: EventDonationRate[];
  catalog: WorldFestivalDef[];
  inventory: Record<string, number>;
}

export interface ActiveEventSummary {
  eventKey: string;
  id: WorldFestivalId;
  name: string;
  emoji: string;
  tagline: string;
  accent: string;
  bonusSpeciesId: number;
  endsAt: string;
  source: "schedule" | "teacher";
  totalClassPoints: number;
  nextTargetPoints: number;
  maxTargetPoints: number;
  participantCount: number;
  myPoints: number;
  claimableMilestones: number;
}

interface StoredEventOverride {
  id: WorldFestivalId;
  expiresAt: number;
  triggeredByName: string;
}

let overrideCache: { value: StoredEventOverride | null; loadedAt: number } | null = null;

export const MIN_PERSONAL_POINTS: Record<number, number> = {
  1: 20,
  2: 60,
  3: 120,
};

export function isValidFestivalId(raw: unknown): raw is WorldFestivalId {
  return typeof raw === "string" && Object.prototype.hasOwnProperty.call(WORLD_FESTIVAL_CATALOG, raw);
}

export function parseClaimedTiers(raw: string | null | undefined): number[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((x): x is number => typeof x === "number" && (x === 1 || x === 2 || x === 3))
      .filter((v, i, arr) => arr.indexOf(v) === i);
  } catch {
    return [];
  }
}

function getWeekEndsAtMs(nowMs = Date.now()): number {
  const ict = new Date(nowMs + ICT_OFFSET_MS);
  const dow = ict.getUTCDay(); // 0=Sun, 1=Mon..6=Sat
  const daysUntilNextMonday = dow === 0 ? 1 : 8 - dow;
  return Date.UTC(ict.getUTCFullYear(), ict.getUTCMonth(), ict.getUTCDate() + daysUntilNextMonday) - ICT_OFFSET_MS;
}

function scheduledFestivalAt(nowMs = Date.now()): { def: WorldFestivalDef; weekKey: string; endsAtMs: number } {
  const weekKey = getWeekKey(nowMs);
  const m = /^W-(\d{4})-(\d{2})$/.exec(weekKey);
  const year = m ? Number(m[1]) : 2026;
  const wk = m ? Number(m[2]) : 1;
  const idx = (year * 53 + wk) % WORLD_FESTIVAL_ORDER.length;
  const id = WORLD_FESTIVAL_ORDER[idx] ?? "sun-bread-fest";
  return {
    def: WORLD_FESTIVAL_CATALOG[id],
    weekKey,
    endsAtMs: getWeekEndsAtMs(nowMs),
  };
}

async function readEventOverride(nowMs: number): Promise<StoredEventOverride | null> {
  if (overrideCache && nowMs - overrideCache.loadedAt < CACHE_MS) {
    return overrideCache.value && overrideCache.value.expiresAt > nowMs ? overrideCache.value : null;
  }
  try {
    const row = await prisma.systemSetting.findUnique({ where: { key: SETTING_KEY } });
    let parsed: StoredEventOverride | null = null;
    if (row?.value) {
      const obj = JSON.parse(row.value) as Partial<StoredEventOverride>;
      if (isValidFestivalId(obj.id) && typeof obj.expiresAt === "number" && obj.expiresAt > nowMs) {
        parsed = {
          id: obj.id,
          expiresAt: obj.expiresAt,
          triggeredByName: String(obj.triggeredByName || "Giáo viên"),
        };
      }
    }
    overrideCache = { value: parsed, loadedAt: nowMs };
    return parsed;
  } catch {
    return null;
  }
}

export async function resolveActiveEvent(nowMs = Date.now()): Promise<{
  eventKey: string;
  def: WorldFestivalDef;
  endsAt: string;
  source: "schedule" | "teacher";
  triggeredByName?: string;
}> {
  const weekKey = getWeekKey(nowMs);
  const ov = await readEventOverride(nowMs);
  if (ov) {
    const def = WORLD_FESTIVAL_CATALOG[ov.id];
    return {
      eventKey: `${weekKey}:${def.id}`,
      def,
      endsAt: new Date(ov.expiresAt).toISOString(),
      source: "teacher",
      triggeredByName: ov.triggeredByName,
    };
  }
  const sched = scheduledFestivalAt(nowMs);
  return {
    eventKey: `${sched.weekKey}:${sched.def.id}`,
    def: sched.def,
    endsAt: new Date(sched.endsAtMs).toISOString(),
    source: "schedule",
  };
}

export async function triggerEventOverride(
  festivalId: WorldFestivalId,
  triggeredById: string,
  triggeredByName: string,
  durationHours = 72,
) {
  const hrs = Math.max(1, Math.min(168, Math.round(durationHours || 72)));
  const expiresAt = Date.now() + hrs * 60 * 60 * 1000;
  const payload: StoredEventOverride = { id: festivalId, expiresAt, triggeredByName };
  await prisma.systemSetting.upsert({
    where: { key: SETTING_KEY },
    create: { key: SETTING_KEY, value: JSON.stringify(payload), updatedBy: triggeredById },
    update: { value: JSON.stringify(payload), updatedBy: triggeredById },
  });
  overrideCache = { value: payload, loadedAt: Date.now() };
  return resolveActiveEvent();
}

export function getDonationRatesForFestival(bonusSpeciesId: number): EventDonationRate[] {
  return BASE_DONATION_SPECIES.map((s) => {
    const isBonus = s.speciesId === bonusSpeciesId;
    return {
      speciesId: s.speciesId,
      name: s.name,
      pointsPerUnit: isBonus ? s.basePoints * 2 : s.basePoints,
      coinsPerUnit: isBonus ? Math.round(s.baseCoins * 1.5) : s.baseCoins,
      isBonus,
    };
  });
}

export function getDonationRateForSpecies(bonusSpeciesId: number, speciesId: number): EventDonationRate | null {
  return getDonationRatesForFestival(bonusSpeciesId).find((r) => r.speciesId === speciesId) ?? null;
}

/** Add event points (and optional donated crop count) for the active class festival. */
export async function recordEventContribution(
  userId: string,
  projectId: string,
  points: number,
  donatedCrops = 0,
): Promise<{ eventKey: string; pointsAdded: number } | null> {
  const pts = Math.max(0, Math.trunc(points || 0));
  const crops = Math.max(0, Math.trunc(donatedCrops || 0));
  if (pts <= 0 && crops <= 0) return null;
  try {
    const active = await resolveActiveEvent();
    await prisma.projectEventContribution.upsert({
      where: { projectId_eventKey_userId: { projectId, eventKey: active.eventKey, userId } },
      create: { projectId, eventKey: active.eventKey, userId, points: pts, donatedCrops: crops },
      update: {
        ...(pts > 0 ? { points: { increment: pts } } : {}),
        ...(crops > 0 ? { donatedCrops: { increment: crops } } : {}),
      },
    });
    return { eventKey: active.eventKey, pointsAdded: pts };
  } catch (err) {
    console.error("[projectStudio] recordEventContribution failed:", err);
    return null;
  }
}

/** Full festival modal state (`WorldEventData`) with privacy-masked contributor leaderboard. */
export async function getWorldEventState(
  userId: string,
  projectId: string,
  viewerRole: string,
  inventoryJson: string | null | undefined,
): Promise<WorldEventData> {
  const active = await resolveActiveEvent();
  const [agg, participantCount, myRow, topRows] = await Promise.all([
    prisma.projectEventContribution.aggregate({
      where: { projectId, eventKey: active.eventKey, user: { status: "active", role: "student" } },
      _sum: { points: true },
    }),
    prisma.projectEventContribution.count({
      where: { projectId, eventKey: active.eventKey, points: { gt: 0 }, user: { status: "active", role: "student" } },
    }),
    prisma.projectEventContribution.findUnique({
      where: { projectId_eventKey_userId: { projectId, eventKey: active.eventKey, userId } },
    }),
    prisma.projectEventContribution.findMany({
      where: { projectId, eventKey: active.eventKey, points: { gt: 0 }, user: { status: "active", role: "student" } },
      orderBy: [{ points: "desc" }, { updatedAt: "asc" }],
      take: 12,
      select: {
        userId: true,
        points: true,
        donatedCrops: true,
        user: {
          select: {
            fullName: true,
            nickname: true,
            role: true,
            avatarUrl: true,
            selectedMascot: true,
          },
        },
      },
    }),
  ]);

  const totalClassPoints = agg._sum.points ?? 0;
  const myPoints = myRow?.points ?? 0;
  const myDonatedCrops = myRow?.donatedCrops ?? 0;
  const claimedTiers = parseClaimedTiers(myRow?.claimedTiersJson);

  const milestones: WorldEventMilestoneView[] = WORLD_EVENT_MILESTONES.map((m) => {
    const reached = totalClassPoints >= m.targetPoints;
    const claimed = claimedTiers.includes(m.tier);
    return {
      tier: m.tier,
      title: m.title,
      targetPoints: m.targetPoints,
      coins: m.coins,
      tokens: m.tokens,
      fertilizer: m.fertilizer,
      reached,
      claimed,
      canClaim: reached && myPoints > 0 && !claimed,
    };
  });

  const topContributors: WorldEventContributor[] = topRows.map((r, idx) => {
    const safeUser = presentUserForViewer(r.user, viewerRole);
    return {
      rank: idx + 1,
      userId: r.userId,
      displayName: safeUser?.fullName ?? "Học viên",
      avatarUrl: r.user.avatarUrl,
      selectedMascot: r.user.selectedMascot || null,
      points: r.points,
      donatedCrops: r.donatedCrops,
    };
  });

  return {
    eventKey: active.eventKey,
    id: active.def.id,
    name: active.def.name,
    emoji: active.def.emoji,
    tagline: active.def.tagline,
    accent: active.def.accent,
    bonusSpeciesId: active.def.bonusSpeciesId,
    endsAt: active.endsAt,
    source: active.source,
    ...(active.triggeredByName ? { triggeredByName: active.triggeredByName } : {}),
    totalClassPoints,
    participantCount,
    myPoints,
    myDonatedCrops,
    milestones,
    topContributors,
    donationRates: getDonationRatesForFestival(active.def.bonusSpeciesId),
    catalog: WORLD_FESTIVAL_ORDER.map((id) => WORLD_FESTIVAL_CATALOG[id]),
    inventory: parseInventory(inventoryJson),
  };
}

/** Lightweight HUD / Hub summary of the currently active Class Co-op Festival. */
export async function getActiveEventSummary(
  userId: string,
  projectId: string,
): Promise<ActiveEventSummary> {
  const active = await resolveActiveEvent();
  const [agg, participantCount, myRow] = await Promise.all([
    prisma.projectEventContribution.aggregate({
      where: { projectId, eventKey: active.eventKey },
      _sum: { points: true },
    }),
    prisma.projectEventContribution.count({
      where: { projectId, eventKey: active.eventKey, points: { gt: 0 } },
    }),
    prisma.projectEventContribution.findUnique({
      where: { projectId_eventKey_userId: { projectId, eventKey: active.eventKey, userId } },
      select: { points: true, claimedTiersJson: true },
    }),
  ]);

  const totalClassPoints = agg._sum.points ?? 0;
  const myPoints = myRow?.points ?? 0;
  const claimedTiers = parseClaimedTiers(myRow?.claimedTiersJson);
  const maxTargetPoints = WORLD_EVENT_MILESTONES[WORLD_EVENT_MILESTONES.length - 1].targetPoints;
  const nextMilestone = WORLD_EVENT_MILESTONES.find((m) => totalClassPoints < m.targetPoints);
  const nextTargetPoints = nextMilestone ? nextMilestone.targetPoints : maxTargetPoints;
  const claimableMilestones = WORLD_EVENT_MILESTONES.filter(
    (m) => totalClassPoints >= m.targetPoints && myPoints > 0 && !claimedTiers.includes(m.tier),
  ).length;

  return {
    eventKey: active.eventKey,
    id: active.def.id,
    name: active.def.name,
    emoji: active.def.emoji,
    tagline: active.def.tagline,
    accent: active.def.accent,
    bonusSpeciesId: active.def.bonusSpeciesId,
    endsAt: active.endsAt,
    source: active.source,
    totalClassPoints,
    nextTargetPoints,
    maxTargetPoints,
    participantCount,
    myPoints,
    claimableMilestones,
  };
}
