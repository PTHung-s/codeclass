/**
 * Daily Hot Crop (+30% harvest Xu), 3 Daily NPC Merchant Standing Orders,
 * and Visitor Guestbook helpers for CodeClass Project Studio (Wave 3B).
 *
 * - Deterministic per ICT dayKey (`YYYY-MM-DD`) so every student sees the same
 *   daily Hot Crop and merchant demand rhythm.
 * - Zero PII/email stored in visitor logs (names are pre-masked via `presentUserForViewer`).
 */

import { getCropDef } from "./islandFarm";

export interface HotCropInfo {
  dayKey: string;
  speciesId: number;
  name: string;
  bonusPct: number;
  headline: string;
}

export interface MerchantOrderItem {
  id: string;
  title: string;
  npcName: string;
  emoji: string;
  items: Array<{ speciesId: number; qty: number }>;
  rewardCoins: number;
  festivalPoints: number;
  bonusFertilizer: number;
  claimed: boolean;
  canFulfill: boolean;
}

export interface VisitorLogEntry {
  userId: string;
  displayName: string;
  avatarUrl: string | null;
  selectedMascot: string | null;
  x: number;
  y: number;
  speciesId: number;
  wasFrozen: boolean;
  at: string;
}

const MAX_VISITOR_LOG_ENTRIES = 15;

function fnv1a(str: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

/** Deterministic daily Hot Crop (species 1..5) awarding +30% Xu on Free Island harvests. */
export function getDailyHotCrop(dayKey: string): HotCropInfo {
  const h = fnv1a(`projectStudio:hotCrop:${dayKey}`);
  const speciesId = (h % 5) + 1;
  const crop = getCropDef(speciesId);
  return {
    dayKey,
    speciesId,
    name: crop.name,
    bonusPct: 30,
    headline: `🔥 Thương lái săn ${crop.name} +30% Xu hôm nay!`,
  };
}

/** Parse persisted merchant order claims, auto-resetting whenever `dayKey` changes. */
export function parseMerchantOrdersState(
  raw: string | null | undefined,
  dayKey: string,
): { dayKey: string; claimedIds: string[] } {
  if (!raw) return { dayKey, claimedIds: [] };
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return { dayKey, claimedIds: [] };
    }
    const rec = parsed as Record<string, unknown>;
    if (rec.dayKey !== dayKey) return { dayKey, claimedIds: [] };
    const list = Array.isArray(rec.claimedIds)
      ? rec.claimedIds
          .filter((x): x is string => typeof x === "string" && x.length > 0 && x.length <= 64)
          .filter((v, i, arr) => arr.indexOf(v) === i)
          .slice(0, 10)
      : [];
    return { dayKey, claimedIds: list };
  } catch {
    return { dayKey, claimedIds: [] };
  }
}

/** Generate 3 deterministic daily NPC Merchant Standing Orders scaled to student's unlocked seeds. */
export function getDailyMerchantOrders(
  dayKey: string,
  unlockedVariants: number[],
  inventory: Record<string, number>,
  claimedIds: string[],
): MerchantOrderItem[] {
  const unlocked = unlockedVariants
    .map((v) => Math.trunc(v))
    .filter((v, i, arr) => v >= 1 && v <= 5 && arr.indexOf(v) === i)
    .sort((a, b) => a - b);
  const safeUnlocked = unlocked.length > 0 ? unlocked : [1, 2];
  const claimedSet = new Set(claimedIds);
  const hot = getDailyHotCrop(dayKey);

  const h1 = fnv1a(`projectStudio:ord1:${dayKey}`);
  const h2 = fnv1a(`projectStudio:ord2:${dayKey}`);
  const h3 = fnv1a(`projectStudio:ord3:${dayKey}`);

  // Order 1 (Bé Bắp): Easy starter order of species 1 or 2 (+30% reward, 25 festival pts)
  const easyPool = safeUnlocked.filter((v) => v <= 2);
  const sp1 = easyPool[h1 % easyPool.length] ?? safeUnlocked[0] ?? 1;
  const qty1 = sp1 === 1 ? 4 : 3;
  const def1 = getCropDef(sp1);
  const items1 = [{ speciesId: sp1, qty: qty1 }];
  const reward1 = Math.max(20, Math.round(def1.defaultValue * qty1 * 1.3));

  // Order 2 (Bác Bơ): Mid order of highest unlocked species (or top 2 unlocked, +35% reward, 35 festival pts)
  const highest = safeUnlocked[safeUnlocked.length - 1] ?? 2;
  const midPool =
    safeUnlocked.length >= 4
      ? [safeUnlocked[safeUnlocked.length - 2], highest]
      : [highest];
  const sp2 = midPool[h2 % midPool.length] ?? highest;
  const qty2 = sp2 >= 4 ? 2 : h2 % 2 === 0 ? 2 : 3;
  const def2 = getCropDef(sp2);
  const items2 = [{ speciesId: sp2, qty: qty2 }];
  const reward2 = Math.max(40, Math.round(def2.defaultValue * qty2 * 1.35));

  // Order 3 (Chú Cáo Sao): Combo of 2 distinct unlocked species (hot crop if unlocked + partner, +40% reward, 50 pts, +1 fert!)
  const sp3a = safeUnlocked.includes(hot.speciesId) ? hot.speciesId : highest;
  const partners = safeUnlocked.filter((v) => v !== sp3a);
  const sp3b = partners.length > 0 ? partners[h3 % partners.length] : sp3a;
  const qty3a = sp3a >= 4 ? 1 : 2;
  const qty3b = sp3b >= 4 ? 1 : 2;
  const items3 =
    sp3a === sp3b
      ? [{ speciesId: sp3a, qty: 3 }]
      : [
          { speciesId: sp3a, qty: qty3a },
          { speciesId: sp3b, qty: qty3b },
        ];
  const baseSum3 = items3.reduce((acc, it) => acc + getCropDef(it.speciesId).defaultValue * it.qty, 0);
  const reward3 = Math.max(60, Math.round(baseSum3 * 1.4));
  const def3a = getCropDef(sp3a);

  const specs: Array<{
    id: string;
    title: string;
    npcName: string;
    emoji: string;
    items: Array<{ speciesId: number; qty: number }>;
    rewardCoins: number;
    festivalPoints: number;
    bonusFertilizer: number;
  }> = [
    {
      id: `ord-${dayKey}-1`,
      title: `Giỏ ${def1.name} tươi`,
      npcName: "Bé Bắp",
      emoji: "🧺",
      items: items1,
      rewardCoins: reward1,
      festivalPoints: 25,
      bonusFertilizer: 0,
    },
    {
      id: `ord-${dayKey}-2`,
      title: `Đơn ${def2.name} chọn lọc`,
      npcName: "Bác Bơ",
      emoji: "🛒",
      items: items2,
      rewardCoins: reward2,
      festivalPoints: 35,
      bonusFertilizer: 0,
    },
    {
      id: `ord-${dayKey}-3`,
      title: `Gói Đặc Sản ${def3a.name}`,
      npcName: "Chú Cáo Sao",
      emoji: "🦊",
      items: items3,
      rewardCoins: reward3,
      festivalPoints: 50,
      bonusFertilizer: 1,
    },
  ];

  return specs.map((o) => {
    const claimed = claimedSet.has(o.id);
    const canFulfill = !claimed && o.items.every((it) => (inventory[String(it.speciesId)] ?? 0) >= it.qty);
    return { ...o, claimed, canFulfill };
  });
}

function sanitizeVisitorEntry(raw: unknown): VisitorLogEntry | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const rec = raw as Record<string, unknown>;
  const userId = typeof rec.userId === "string" ? rec.userId.trim() : "";
  const displayName = typeof rec.displayName === "string" ? rec.displayName.trim() : "";
  if (!userId || !displayName) return null;
  return {
    userId: userId.slice(0, 80),
    displayName: displayName.slice(0, 80),
    avatarUrl: typeof rec.avatarUrl === "string" && rec.avatarUrl.length > 0 ? rec.avatarUrl.slice(0, 300) : null,
    selectedMascot:
      typeof rec.selectedMascot === "string" && rec.selectedMascot.length > 0 ? rec.selectedMascot.slice(0, 64) : null,
    x: Number.isFinite(Number(rec.x)) ? Math.trunc(Number(rec.x)) : 0,
    y: Number.isFinite(Number(rec.y)) ? Math.trunc(Number(rec.y)) : 0,
    speciesId: Number.isFinite(Number(rec.speciesId)) ? Math.max(1, Math.min(5, Math.trunc(Number(rec.speciesId)))) : 1,
    wasFrozen: Boolean(rec.wasFrozen),
    at: typeof rec.at === "string" && rec.at.length > 0 ? rec.at.slice(0, 40) : new Date().toISOString(),
  };
}

/** Parse up to 15 newest visitor guestbook entries (zero PII/email). */
export function parseVisitorLog(raw: string | null | undefined): VisitorLogEntry[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const out: VisitorLogEntry[] = [];
    for (const item of parsed) {
      const clean = sanitizeVisitorEntry(item);
      if (clean) out.push(clean);
      if (out.length >= MAX_VISITOR_LOG_ENTRIES) break;
    }
    return out;
  } catch {
    return [];
  }
}

/** Prepend a new visitor guestbook entry and cap at 15 entries. */
export function appendVisitorLog(raw: string | null | undefined, entry: VisitorLogEntry): string {
  const clean = sanitizeVisitorEntry(entry);
  const existing = parseVisitorLog(raw);
  if (!clean) return JSON.stringify(existing);
  return JSON.stringify([clean, ...existing].slice(0, MAX_VISITOR_LOG_ENTRIES));
}
