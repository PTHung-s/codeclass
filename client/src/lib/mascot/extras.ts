/**
 * Client-side catalog & helpers for Mochi snacks, affection levels, and preset peer cheers.
 * Mirrors `server/src/utils/mascotExtras.ts` (server remains authoritative for all balances & costs).
 */

export type SnackId = "cookie" | "matcha" | "coffee";

export interface SnackDef {
  id: SnackId;
  name: string;
  emoji: string;
  cost: number;
  energyGain: number;
  affectionGain: number;
  calmNightMin: number;
  desc: string;
}

export const MASCOT_SNACKS: readonly SnackDef[] = [
  { id: "cookie", name: "Bánh quy", emoji: "🍪", cost: 3, energyGain: 30, affectionGain: 12, calmNightMin: 0, desc: "+30 pin · +12 thân thiết" },
  { id: "matcha", name: "Trà sữa matcha", emoji: "🍵", cost: 6, energyGain: 60, affectionGain: 25, calmNightMin: 0, desc: "+60 pin · +25 thân thiết" },
  { id: "coffee", name: "Cà phê code", emoji: "☕", cost: 5, energyGain: 40, affectionGain: 18, calmNightMin: 30, desc: "+40 pin · tỉnh táo 30p" },
];

export type SnackInventory = Record<SnackId, number>;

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
  progress: number;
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
  return { level: idx + 1, title: cur.title, points, currentFloor: cur.min, nextTarget: next ? next.min : null, progress };
}
