/**
 * Server-authoritative catalog & helpers for Mochi snacks, affection levels, and cheer presets.
 * All snack balances and purchases execute inside Prisma transactions so clients cannot forge items.
 */
import prisma from "./prisma";
import { notifyWalletChanged } from "./realtimeEvents";

export type SnackId = "cookie" | "matcha" | "coffee";

export interface SnackDef {
  id: SnackId;
  name: string;
  emoji: string;
  cost: number; // Tokens
  energyGain: number;
  affectionGain: number;
  calmNightMin: number; // disables 1.25x late-night drain for N minutes
  desc: string;
}

export const MASCOT_SNACKS: readonly SnackDef[] = [
  {
    id: "cookie",
    name: "Bánh quy",
    emoji: "🍪",
    cost: 3,
    energyGain: 30,
    affectionGain: 12,
    calmNightMin: 0,
    desc: "+30 pin · +12 thân thiết",
  },
  {
    id: "matcha",
    name: "Trà sữa matcha",
    emoji: "🍵",
    cost: 6,
    energyGain: 60,
    affectionGain: 25,
    calmNightMin: 0,
    desc: "+60 pin · +25 thân thiết",
  },
  {
    id: "coffee",
    name: "Cà phê code",
    emoji: "☕",
    cost: 5,
    energyGain: 40,
    affectionGain: 18,
    calmNightMin: 30,
    desc: "+40 pin · tỉnh táo 30p",
  },
];

export const SNACK_BY_ID = new Map<string, SnackDef>(MASCOT_SNACKS.map((s) => [s.id, s]));
export const MAX_SNACK_STACK = 99;

export interface CheerPreset {
  id: string;
  label: string;
  message: string;
  scene: "highfive" | "gift" | "greet" | "dance" | "hug";
}

export const MASCOT_CHEER_PRESETS: readonly CheerPreset[] = [
  { id: "cheer", label: "Cố lên!", message: "Cố lên cậu ơi!!", scene: "highfive" },
  { id: "ac", label: "Chúc AC!", message: "Chúc cậu AC phát ăn ngay!", scene: "gift" },
  { id: "hi", label: "Vẫy chào", message: "Ghé thăm vẫy chào nè~", scene: "greet" },
  { id: "race", label: "Đua top", message: "Hôm nay đua top không?", scene: "dance" },
  { id: "hug", label: "Gửi ôm", message: "Gửi cậu cái ôm nạp pin!", scene: "hug" },
];

export const CHEER_BY_ID = new Map<string, CheerPreset>(MASCOT_CHEER_PRESETS.map((p) => [p.id, p]));

const AFFECTION_LEVELS: ReadonlyArray<{ min: number; title: string }> = [
  { min: 0, title: "Mới quen" },
  { min: 30, title: "Bạn nhỏ" },
  { min: 80, title: "Thân quen" },
  { min: 160, title: "Bạn thân" },
  { min: 280, title: "Tri kỷ code" },
  { min: 440, title: "Đồng đội ruột" },
  { min: 650, title: "Cặp bài trùng" },
  { min: 920, title: "Siêu gắn bó" },
  { min: 1260, title: "Báu vật" },
  { min: 1700, title: "Huyền thoại" },
];

export interface AffectionInfo {
  level: number;
  title: string;
  points: number;
  currentFloor: number;
  nextTarget: number | null;
  progress: number; // 0..100
}

export function getAffectionInfo(rawPoints: number): AffectionInfo {
  const points = Math.max(0, Math.round(Number.isFinite(rawPoints) ? rawPoints : 0));
  let idx = 0;
  for (let i = AFFECTION_LEVELS.length - 1; i >= 0; i--) {
    if (points >= AFFECTION_LEVELS[i].min) {
      idx = i;
      break;
    }
  }
  const cur = AFFECTION_LEVELS[idx];
  const next = AFFECTION_LEVELS[idx + 1] ?? null;
  const progress = next ? Math.min(100, Math.round(((points - cur.min) / Math.max(1, next.min - cur.min)) * 100)) : 100;
  return {
    level: idx + 1,
    title: cur.title,
    points,
    currentFloor: cur.min,
    nextTarget: next ? next.min : null,
    progress,
  };
}

export type SnackInventory = Record<SnackId, number>;

export function parseSnacks(raw: string | null | undefined): SnackInventory {
  const inv: SnackInventory = { cookie: 0, matcha: 0, coffee: 0 };
  if (!raw || typeof raw !== "string") return inv;
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return inv;
    for (const def of MASCOT_SNACKS) {
      const v = (parsed as Record<string, unknown>)[def.id];
      if (typeof v === "number" && Number.isFinite(v) && v > 0) {
        inv[def.id] = Math.min(MAX_SNACK_STACK, Math.floor(v));
      }
    }
  } catch {
    /* ignore malformed JSON */
  }
  return inv;
}

/**
 * Atomically grants free mascot snacks & optional affection (called only after idempotent AC / attendance awards).
 */
export async function grantMascotSnack(
  userId: string,
  snackId: SnackId,
  qty: number,
  affectionBonus: number,
  source: "ac_problem" | "attendance",
): Promise<{ snacks: SnackInventory; affection: number } | null> {
  const def = SNACK_BY_ID.get(snackId);
  if (!def || qty <= 0) return null;
  const safeQty = Math.min(10, Math.floor(qty));
  const safeAff = Math.max(0, Math.min(100, Math.floor(affectionBonus)));

  const updated = await prisma.$transaction(async (tx) => {
    const user = await tx.user.findUnique({
      where: { id: userId },
      select: { mascotSnacks: true, mascotAffection: true },
    });
    if (!user) return null;
    const inv = parseSnacks(user.mascotSnacks);
    inv[snackId] = Math.min(MAX_SNACK_STACK, inv[snackId] + safeQty);
    const nextAff = Math.max(0, (user.mascotAffection ?? 0) + safeAff);
    await tx.user.update({
      where: { id: userId },
      data: { mascotSnacks: JSON.stringify(inv), mascotAffection: nextAff },
    });
    return { snacks: inv, affection: nextAff };
  });

  if (updated) {
    notifyWalletChanged(userId);
    import("../services/gameWebSocket")
      .then(({ sendToUser }) =>
        sendToUser(userId, {
          type: "mascot_snack_granted",
          payload: { snackId, emoji: def.emoji, name: def.name, qty: safeQty, snacks: updated.snacks, affection: updated.affection, source },
        }),
      )
      .catch(() => {});
  }
  return updated;
}
