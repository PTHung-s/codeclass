/**
 * Reusable Free Island service for Project Studio (Chặng 1 foundation).
 *
 * - Generates deterministic seeded `GridHarvestCaseConfig` maps from a student's
 *   upgraded island state (`plotLevel`, `energyLevel`, `seedLevel`, `specialtyType`).
 * - Reuses the exact same `gridHarvestRuleSet` + `runProjectStage` sandbox so zero
 *   simulation logic is duplicated between campaign stages and the persistent island.
 * - Soft currency (`coins` = Xu Mùa Màng) stays strictly separate from CodeClass web
 *   Tokens (`tokens.ts`), keeping Chặng 1 inflation-proof and Chặng 2/3-ready.
 */

import {
  CROP_CATALOG,
  getCropDef,
  persistedFarmToCaseConfig,
  persistedFarmToWorldState,
  type CropCatalogItem,
  type PersistedFarmState,
} from "./islandFarm";
import {
  FRIEND_WATER_DAILY_LIMIT,
  FRIEND_WATER_REWARD_COINS,
  getMachineLevels,
  MACHINE_CATALOG,
  MILL_RECIPES,
  parseModulesState,
} from "./machines";
import { getDailyHotCrop, parseVisitorLog } from "./marketOrders";
import type { GridHarvestCaseConfig, GridHarvestCellSpec } from "./rules/gridHarvest";
import { gridHarvestRuleSet } from "./rules/gridHarvest";
import type { ApiDocItem, ProjectDef, ReplayEvent, StageCaseDef, StageDef, StudioLanguage, WorldState } from "./types";
import { MUTATION_CATALOG, WEATHER_CATALOG, type ActiveWeather, type MutationId, type WeatherId } from "./weather";

export { CROP_CATALOG, getCropDef };
export type { CropCatalogItem, PersistedFarmState };

export const HAND_HARVEST_COOLDOWN_MS = 450;
export const HAND_HARVEST_DAILY_LIMIT = 30;
export const HAND_HARVEST_COINS = 3;
export const DEPLOY_SHIFT_COOLDOWN_MS = 3000;
export const MAX_ISLAND_REPLAY_BYTES = 140_000;
export const MAX_OFFLINE_HOURS = 8;
export const OFFLINE_RATE_PER_HOUR = 0.35;
export const STREAK_SHIELD_COST = 120;
export const MAX_STREAK_SHIELDS = 2;
export const MAX_SCRIPT_SLOTS = 3;
export const MAX_SCRIPT_CODE_CHARS = 20_000;
export const MAX_SCRIPT_NAME_CHARS = 40;

export interface ScriptSlot {
  id: string;
  name: string;
  language: StudioLanguage;
  code: string;
  updatedAt?: string;
}

export interface AscensionTier {
  level: number;
  name: string;
  workerSlots: number;
  yieldMult: number;
  reqStages: number;
  reqScore: number;
  reqPlotLevel: number;
  reqBestiary: number;
  rewardCoins: number;
  rewardTokens: number;
  relicId?: string;
  perkLabel: string;
}

export const ASCENSION_TIERS: AscensionTier[] = [
  { level: 1, name: "Mầm Non", workerSlots: 1, yieldMult: 1.0, reqStages: 0, reqScore: 0, reqPlotLevel: 1, reqBestiary: 0, rewardCoins: 0, rewardTokens: 0, perkLabel: "1 Mochi/Bot đứng vườn" },
  { level: 2, name: "Đón Nắng", workerSlots: 1, yieldMult: 1.2, reqStages: 3, reqScore: 60, reqPlotLevel: 2, reqBestiary: 0, rewardCoins: 100, rewardTokens: 15, perkLabel: "Xu ×1.2 vĩnh viễn" },
  { level: 3, name: "Rực Rỡ", workerSlots: 2, yieldMult: 1.45, reqStages: 4, reqScore: 140, reqPlotLevel: 3, reqBestiary: 5, rewardCoins: 200, rewardTokens: 25, relicId: "relic-5", perkLabel: "Mở Slot Mochi #2 · Xu ×1.45 · Mảnh Cổng Mây" },
  { level: 4, name: "Mùa Sao", workerSlots: 3, yieldMult: 1.8, reqStages: 5, reqScore: 240, reqPlotLevel: 4, reqBestiary: 10, rewardCoins: 350, rewardTokens: 40, perkLabel: "Mở Slot Mochi #3 · Xu ×1.8" },
  { level: 5, name: "Huyền Thoại", workerSlots: 3, yieldMult: 2.2, reqStages: 6, reqScore: 360, reqPlotLevel: 5, reqBestiary: 18, rewardCoins: 500, rewardTokens: 60, perkLabel: "Hào quang đảo · Xu ×2.2 vĩnh viễn" },
];

export const SQUAD_BONUS = [
  { count: 1, bonusEnergy: 0, yieldMult: 1.0 },
  { count: 2, bonusEnergy: 4, yieldMult: 1.08 },
  { count: 3, bonusEnergy: 8, yieldMult: 1.15 },
] as const;

export function getSquadBonus(workerCount: number) {
  const c = Math.max(1, Math.min(3, Math.trunc(workerCount || 1)));
  return SQUAD_BONUS[c - 1];
}

export interface PlotTier {
  level: number;
  size: number;
  label: string;
  cost: number;
}

export interface EnergyTier {
  level: number;
  energy: number;
  label: string;
  cost: number;
}

export interface SeedTier {
  level: number;
  variants: number[];
  label: string;
  cost: number;
}

export interface BotSpeedTier {
  level: number;
  speedMult: number;
  yieldMult: number;
  beatMs: number;
  label: string;
  cost: number;
}

export type DecorId =
  | "lantern-row"
  | "flower-beds"
  | "torii-arch"
  | "windmill"
  | "greenhouse"
  | "star-fountain";

export interface DecorItem {
  id: DecorId;
  name: string;
  desc: string;
  cost: number;
  emoji: string;
}

export const PLOT_TIERS: PlotTier[] = [
  { level: 1, size: 3, label: "3×3", cost: 0 },
  { level: 2, size: 4, label: "4×4", cost: 55 },
  { level: 3, size: 5, label: "5×5", cost: 150 },
  { level: 4, size: 6, label: "6×6", cost: 340 },
  { level: 5, size: 7, label: "7×7", cost: 720 },
];

export const ENERGY_TIERS: EnergyTier[] = [
  { level: 1, energy: 18, label: "18 sức", cost: 0 },
  { level: 2, energy: 32, label: "32 sức", cost: 45 },
  { level: 3, energy: 52, label: "52 sức", cost: 120 },
  { level: 4, energy: 80, label: "80 sức", cost: 280 },
  { level: 5, energy: 120, label: "120 sức", cost: 620 },
];

export const SEED_TIERS: SeedTier[] = [
  { level: 1, variants: [1, 2], label: "Lúa 30s · Dâu 3p", cost: 0 },
  { level: 2, variants: [1, 2, 3], label: "+ Bí ngô 15p", cost: 65 },
  { level: 3, variants: [1, 2, 3, 4], label: "+ Việt quất 1g", cost: 170 },
  { level: 4, variants: [1, 2, 3, 4, 5], label: "+ Nấm sao 4g", cost: 400 },
];

export const BOT_SPEED_TIERS: BotSpeedTier[] = [
  { level: 1, speedMult: 1.0, yieldMult: 1.0, beatMs: 260, label: "1.0×", cost: 0 },
  { level: 2, speedMult: 1.45, yieldMult: 1.15, beatMs: 185, label: "1.45×", cost: 75 },
  { level: 3, speedMult: 2.0, yieldMult: 1.3, beatMs: 130, label: "2.0×", cost: 200 },
  { level: 4, speedMult: 2.8, yieldMult: 1.5, beatMs: 92, label: "2.8×", cost: 480 },
];

export const DECOR_CATALOG: DecorItem[] = [
  { id: "lantern-row", name: "Hàng đèn lồng", desc: "6 trụ đèn ấm áp dọc lối đi và góc vườn", cost: 40, emoji: "🏮" },
  { id: "flower-beds", name: "Vườn hoa rực rỡ", desc: "4 luống hoa rực màu quanh thảm cỏ đảo", cost: 60, emoji: "🌷" },
  { id: "torii-arch", name: "Cổng hoa gỗ", desc: "Cổng vòm gỗ quấn dây leo phía lối vào", cost: 105, emoji: "🪵" },
  { id: "windmill", name: "Cối xay gió", desc: "Cối xay gió quay chậm trên đồi Tây Bắc", cost: 135, emoji: "🌬️" },
  { id: "greenhouse", name: "Nhà kính pha lê", desc: "Nhà kính nhỏ lung linh phía Đông Bắc", cost: 260, emoji: "🌿" },
  { id: "star-fountain", name: "Đài phun nước sao", desc: "Đài phun nước lấp lánh ở sân trước", cost: 420, emoji: "⛲" },
];

const VALID_DECOR_IDS = new Set<string>(DECOR_CATALOG.map((d) => d.id));

const VARIANT_VALUE_RANGE: Record<number, [number, number]> = {
  1: [10, 14], // Lúa vàng
  2: [14, 19], // Dâu đỏ
  3: [18, 25], // Bí ngô
  4: [22, 30], // Việt quất
  5: [28, 38], // Nấm sao
};

export const ISLAND_STARTER_PYTHON = `# Bot Tự Động — Đảo Mùa Màng (cây lớn theo thời gian thực!)
# - "ripe"    -> harvest() thu hoạch 100% giá trị
# - "dry"     -> water() tưới nước tăng tốc ×2!
# - "" (trống)-> plant(1) gieo Lúa vàng (miễn phí, 30s chín; 15s nếu tưới)

say("Chăm vườn thôi!")
w = grid_w()
for x in range(w):
    k = cell_kind(x, 0)
    s = cell_state(x, 0)
    if k == "crop" and s == "ripe":
        harvest()
    elif k == "crop" and s == "dry":
        water()
    elif k == "":
        # Bỏ comment dòng dưới để tự gieo Lúa vàng vào ô trống:
        # plant(1)
        pass
    elif k == "weed":
        clear()
    if x + 1 < w:
        move_right()
`;

export const ISLAND_STARTER_CPP = `// Bot Tu Dong — Dao Mua Mang (cay lon theo thoi gian thuc!)
// - "ripe"    -> harvest() thu hoach 100% gia tri
// - "dry"     -> water() tuoi nuoc tang toc x2!
// - "" (trong)-> plant(1) gieo Lua vang (mien phi, 30s chin; 15s neu tuoi)
using namespace std;

int main() {
    say("Cham vuon thoi!");
    int w = grid_w();
    for (int x = 0; x < w; x++) {
        string k = cell_kind(x, 0);
        string s = cell_state(x, 0);
        if (k == "crop" && s == "ripe") {
            harvest();
        } else if (k == "crop" && s == "dry") {
            water();
        } else if (k == "") {
            // Bo comment dong duoi de tu gieo Lua vang vao o trong:
            // plant(1);
        } else if (k == "weed") {
            clear();
        }
        if (x + 1 < w) move_right();
    }
    return 0;
}
`;

export const ISLAND_API_DOCS: ApiDocItem[] = [
  { sigPy: "grid_w(), grid_h()", sigCpp: "grid_w(), grid_h()", desc: "Kích thước ruộng hiện tại (3×3 → 7×7)", category: "read" },
  { sigPy: "my_x(), my_y()", sigCpp: "my_x(), my_y()", desc: "Tọa độ (x, y) hiện tại của Bot", category: "read" },
  { sigPy: "get_energy()", sigCpp: "get_energy()", desc: "Năng lượng còn lại trong ca", category: "read" },
  { sigPy: "get_coins()", sigCpp: "get_coins()", desc: "Số Xu Mùa Màng hiện có (cập nhật ngay khi hái/gieo)", category: "read" },
  { sigPy: "cell_kind(x, y)", sigCpp: "cell_kind(x, y)", desc: "\"crop\", \"weed\", \"rock\" hoặc \"\" (đất trống)", category: "read" },
  { sigPy: "cell_state(x, y)", sigCpp: "cell_state(x, y)", desc: "\"ripe\" (chín), \"dry\" (chưa tưới), \"growing\" (đã tưới ×2), \"frozen\"", category: "read" },
  { sigPy: "cell_remaining(x, y)", sigCpp: "cell_remaining(x, y)", desc: "Số giây còn lại tới khi cây chín (0 nếu đã chín)", category: "read" },
  { sigPy: "cell_watered(x, y)", sigCpp: "cell_watered(x, y)", desc: "True nếu cây đang lớn đã được tưới tăng tốc ×2", category: "read" },
  { sigPy: "cell_type(x, y)", sigCpp: "cell_type(x, y)", desc: "Mã giống cây 1..5 (gom đủ 5 loại +60 Xu!)", category: "read" },
  { sigPy: "cell_value(x, y)", sigCpp: "cell_value(x, y)", desc: "Giá trị Xu khi thu hoạch ô (x, y)", category: "read" },
  { sigPy: "seed_cost(t), has_seed(t)", sigCpp: "seed_cost(t), has_seed(t)", desc: "Giá Xu hạt giống & kiểm tra đã mở khóa loại t (1..5)", category: "read" },
  { sigPy: "cell_blocked(x, y)", sigCpp: "cell_blocked(x, y)", desc: "True nếu ô có đá chắn đường", category: "read" },
  { sigPy: "cell_cost(x, y)", sigCpp: "cell_cost(x, y)", desc: "Sức tốn để bước vào ô (bùn = 2 khi trời mưa)", category: "read" },
  { sigPy: "cell_mutation(x, y)", sigCpp: "cell_mutation(x, y)", desc: "Đột biến: \"\", \"wet\", \"shocked\", \"frozen\", \"starlight\"", category: "read" },
  { sigPy: "cell_fertilized(x, y)", sigCpp: "cell_fertilized(x, y)", desc: "True nếu cây đang lớn ở ô (x, y) đã được bón phân", category: "read" },
  { sigPy: "inv_count(t)", sigCpp: "inv_count(t)", desc: "Số nông sản loại t (1..5) hiện có trong kho (cập nhật ngay khi hái/xay)", category: "read" },
  { sigPy: "hot_crop()", sigCpp: "hot_crop()", desc: "Mã giống cây (1..5) đang sốt giá +30% Xu hôm nay", category: "read" },
  { sigPy: "get_fertilizer()", sigCpp: "get_fertilizer()", desc: "Số gói Phân Bón Ánh Sao hiện có trong túi", category: "read" },
  { sigPy: "get_weather()", sigCpp: "get_weather()", desc: "Thời tiết: \"sunny\", \"rain\", \"storm\", \"frost\", \"starfall\"", category: "read" },
  { sigPy: "move_right()/left/up/down()", sigCpp: "move_right()/left/up/down();", desc: "Di chuyển 1 ô theo 4 hướng (tốn 1 sức)", category: "move" },
  { sigPy: "harvest()", sigCpp: "harvest();", desc: "Thu hoạch cây chín (100% giá trị Xu!)", category: "act" },
  { sigPy: "water()", sigCpp: "water();", desc: "Tưới cây khô tăng tốc ×2 (+2 điểm) hoặc rã đông cây băng (+5)", category: "act" },
  { sigPy: "plant(t)", sigCpp: "plant(t);", desc: "Gieo hạt loại t (1=Lúa miễn phí 30s, 2=Dâu 3p, 3=Bí 15p, 4=VQ 1g, 5=Nấm 4g)", category: "act" },
  { sigPy: "clear()", sigCpp: "clear();", desc: "Nhổ cỏ dại (+5 điểm)", category: "act" },
  { sigPy: "may_tuoi()", sigCpp: "may_tuoi();", desc: "Máy Phun Sương: Lv.1 1 ô · Lv.2 chữ thập 5 ô · Lv.3 3×3 (1 sức!)", category: "act" },
  { sigPy: "may_gieo(t)", sigCpp: "may_gieo(t);", desc: "Máy Gieo Hạt: Lv.2 -15% giá · Lv.3 -25% + 2 ô ngang", category: "act" },
  { sigPy: "may_gat()", sigCpp: "may_gat();", desc: "Máy Gặt: Lv.2 +20% Xu · Lv.3 +35% + 2 ô ngang (hỗ trợ cụm 2×2!)", category: "act" },
  { sigPy: "may_xay(t)", sigCpp: "may_xay(t);", desc: "Cối Xay Bột: xay ngay 1 mẻ loại t từ kho thành Xu cao hơn (1 sức!)", category: "act" },
  { sigPy: "bon_phan() / fertilize()", sigCpp: "bon_phan(); // hoac fertilize();", desc: "Bón 1 gói Phân Bón vào cây đang lớn ở ô hiện tại (0 sức, đảm bảo đột biến!)", category: "act" },
  { sigPy: 'machine_level("...")', sigCpp: 'machine_level("...");', desc: "Đọc cấp máy (scanner/sprinkler/planter/harvester/mill)", category: "read" },
  { sigPy: 'say("...")', sigCpp: 'say("...");', desc: "Hiện bóng thoại ngắn trên đầu Bot", category: "visual" },
];

export function clampTier<T extends { level: number }>(tiers: T[], level: number): T {
  const safe = Math.max(1, Math.min(tiers.length, Math.trunc(level || 1)));
  return tiers[safe - 1];
}

export function computeSpecialtyType(userId: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < userId.length; i++) {
    h ^= userId.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return (h % 5) + 1;
}

export function getTodayKey(): string {
  const now = new Date(Date.now() + 7 * 60 * 60 * 1000);
  return now.toISOString().slice(0, 10);
}

export function parseDecorList(raw: string | null | undefined): DecorId[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((x): x is DecorId => typeof x === "string" && VALID_DECOR_IDS.has(x));
  } catch {
    return [];
  }
}

export function parseInventory(raw: string | null | undefined): Record<string, number> {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const out: Record<string, number> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === "number" && Number.isFinite(v) && v > 0) out[k] = Math.trunc(v);
    }
    return out;
  } catch {
    return {};
  }
}

export const DEFAULT_SCRIPT_SLOTS: ScriptSlot[] = [
  {
    id: "slot-1",
    name: "Chăm 1 hàng cơ bản",
    language: "python",
    code: ISLAND_STARTER_PYTHON,
  },
  {
    id: "slot-2",
    name: "Quét 2D zích-zắc",
    language: "python",
    code: `# Quét 2D zích-zắc toàn bộ ruộng W×H
w = grid_w()
h = grid_h()
for y in range(h):
    cols = range(w) if y % 2 == 0 else range(w - 1, -1, -1)
    for x in cols:
        if cell_blocked(x, y) or get_energy() <= 0:
            continue
        while my_x() < x and not cell_blocked(my_x() + 1, my_y()) and get_energy() > 0:
            if not move_right(): break
        while my_x() > x and not cell_blocked(my_x() - 1, my_y()) and get_energy() > 0:
            if not move_left(): break
        while my_y() < y and not cell_blocked(my_x(), my_y() + 1) and get_energy() > 0:
            if not move_down(): break
        while my_y() > y and not cell_blocked(my_x(), my_y() - 1) and get_energy() > 0:
            if not move_up(): break
        cx, cy = my_x(), my_y()
        k = cell_kind(cx, cy)
        s = cell_state(cx, cy)
        if k == "crop" and s == "ripe":
            harvest()
        elif k == "crop" and s in ("dry", "frozen"):
            water()
        elif k == "weed":
            clear()
        elif k == "":
            plant(1)
`,
  },
  {
    id: "slot-3",
    name: "Dây chuyền Máy tự động",
    language: "python",
    code: `# Dây chuyền 5 Máy + Sốt Giá hôm nay!
hot = hot_crop()
w = grid_w()
h = grid_h()
for y in range(h):
    cols = range(w) if y % 2 == 0 else range(w - 1, -1, -1)
    for x in cols:
        if cell_blocked(x, y) or get_energy() <= 0:
            continue
        while my_x() < x and not cell_blocked(my_x() + 1, my_y()) and get_energy() > 0:
            if not move_right(): break
        while my_x() > x and not cell_blocked(my_x() - 1, my_y()) and get_energy() > 0:
            if not move_left(): break
        while my_y() < y and not cell_blocked(my_x(), my_y() + 1) and get_energy() > 0:
            if not move_down(): break
        while my_y() > y and not cell_blocked(my_x(), my_y() - 1) and get_energy() > 0:
            if not move_up(): break
        cx, cy = my_x(), my_y()
        k = cell_kind(cx, cy)
        s = cell_state(cx, cy)
        if k == "crop" and s == "ripe":
            may_gat()
        elif k == "crop" and s in ("dry", "frozen"):
            may_tuoi()
        elif k == "weed":
            clear()
        elif k == "":
            pick = hot if (has_seed(hot) and get_coins() >= seed_cost(hot)) else 1
            may_gieo(pick)
        if cell_kind(cx, cy) == "crop" and cell_state(cx, cy) in ("dry", "growing") and not cell_fertilized(cx, cy) and get_fertilizer() > 0:
            bon_phan()

# Cuối ca còn sức thì xay ngay nông sản trong kho bằng Cối Xay!
if get_energy() > 0 and inv_count(1) >= 3:
    may_xay(1)
`,
  },
];

export function parseScriptSlots(raw: string | null | undefined): ScriptSlot[] {
  if (raw === null || raw === undefined) {
    return DEFAULT_SCRIPT_SLOTS.map((s) => ({ ...s }));
  }
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return DEFAULT_SCRIPT_SLOTS.map((s) => ({ ...s }));
    const out: ScriptSlot[] = [];
    for (let i = 0; i < parsed.length && out.length < MAX_SCRIPT_SLOTS; i++) {
      const item = parsed[i];
      if (!item || typeof item !== "object") continue;
      const rec = item as Record<string, unknown>;
      const id =
        typeof rec.id === "string" && rec.id.trim().length > 0
          ? rec.id.trim().slice(0, 32)
          : `slot-${out.length + 1}`;
      const nameRaw = typeof rec.name === "string" ? rec.name.trim() : "";
      const name = (nameRaw || `Kịch bản #${out.length + 1}`).slice(0, MAX_SCRIPT_NAME_CHARS);
      const language: StudioLanguage = rec.language === "cpp" ? "cpp" : "python";
      const code = typeof rec.code === "string" ? rec.code.slice(0, MAX_SCRIPT_CODE_CHARS) : "";
      const updatedAt = typeof rec.updatedAt === "string" ? rec.updatedAt : undefined;
      out.push({ id, name, language, code, ...(updatedAt ? { updatedAt } : {}) });
    }
    return out;
  } catch {
    return DEFAULT_SCRIPT_SLOTS.map((s) => ({ ...s }));
  }
}

export function parseStringList(raw: string | null | undefined, max = 12): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((x): x is string => typeof x === "string" && x.length > 0).slice(0, max);
  } catch {
    return [];
  }
}

export function getWeekKey(nowMs = Date.now()): string {
  const d = new Date(nowMs + 7 * 60 * 60 * 1000);
  const utc = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const day = utc.getUTCDay() || 7;
  utc.setUTCDate(utc.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(utc.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil((((utc.getTime() - yearStart.getTime()) / 86400000) + 1) / 7);
  return `W-${utc.getUTCFullYear()}-${String(weekNo).padStart(2, "0")}`;
}

export function computeOfflinePending(row: {
  deployedScore: number;
  deployedAt: Date | null;
  lastOfflineClaimAt: Date | null;
  ascensionLevel?: number;
  sprinklerLevel?: number;
}, nowMs = Date.now()): { coins: number; hours: number; ratePerHour: number; minClaimSecondsLeft: number } {
  const score = Math.max(0, row.deployedScore || 0);
  const anchor = row.lastOfflineClaimAt ?? row.deployedAt;
  if (score <= 0 || !anchor) {
    return { coins: 0, hours: 0, ratePerHour: 0, minClaimSecondsLeft: 0 };
  }
  const asc = clampTier(ASCENSION_TIERS, row.ascensionLevel ?? 1);
  const spBonus = (row.sprinklerLevel ?? 1) >= 3 ? 1.1 : 1.0;
  const ratePerHour = score * OFFLINE_RATE_PER_HOUR * asc.yieldMult * spBonus;
  const elapsedMs = Math.max(0, nowMs - anchor.getTime());
  const minMs = 15 * 60 * 1000; // Wait at least 15 min so students don't spam-click offline claim
  const hours = Math.min(MAX_OFFLINE_HOURS, elapsedMs / (60 * 60 * 1000));
  const coins = elapsedMs >= minMs ? Math.max(1, Math.floor(ratePerHour * hours)) : 0;
  return {
    coins,
    hours: Math.round(hours * 10) / 10,
    ratePerHour: Math.round(ratePerHour * 10) / 10,
    minClaimSecondsLeft: elapsedMs < minMs ? Math.ceil((minMs - elapsedMs) / 1000) : 0,
  };
}

export function parseReplayEvents(raw: string | null | undefined): ReplayEvent[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as ReplayEvent[]) : [];
  } catch {
    return [];
  }
}

function mulberry32(seed: number): () => number {
  let a = (seed >>> 0) || 1;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pickWeightedVariant(rng: () => number, variants: number[], specialtyType: number): number {
  const pool: number[] = [];
  for (const v of variants) {
    pool.push(v);
    if (v === specialtyType) pool.push(v, v);
  }
  return pool[Math.floor(rng() * pool.length)] ?? variants[0] ?? 1;
}

export interface IslandFarmParams {
  plotLevel: number;
  energyLevel: number;
  seedLevel: number;
  specialtyType: number;
  seed: number;
  weatherId?: WeatherId;
  useFertilizer?: boolean;
  useBoost?: boolean;
  bonusEnergy?: number;
}

export function buildIslandFarmConfig(params: IslandFarmParams): GridHarvestCaseConfig {
  const plot = clampTier(PLOT_TIERS, params.plotLevel);
  const energy = clampTier(ENERGY_TIERS, params.energyLevel);
  const seedTier = clampTier(SEED_TIERS, params.seedLevel);
  const weatherId: WeatherId = params.weatherId && params.weatherId in WEATHER_CATALOG ? params.weatherId : "sunny";
  const wDef = WEATHER_CATALOG[weatherId];
  const size = plot.size;
  const rng = mulberry32(
    Math.imul(Math.max(1, params.seed), 2654435761) ^
      (plot.level << 8) ^
      (seedTier.level << 4) ^
      (params.specialtyType & 0x7),
  );

  const mutChance = params.useFertilizer
    ? Math.min(0.7, (wDef.mutationChance || 0.25) + 0.3)
    : wDef.mutationChance;
  const activeMut: MutationId | null = wDef.mutation ?? (params.useFertilizer ? "wet" : null);

  const cells: GridHarvestCellSpec[][] = [];
  let mutatedPlaced = 0;
  for (let y = 0; y < size; y++) {
    const row: GridCellSpecSafe[] = [];
    for (let x = 0; x < size; x++) {
      if (x === 0 && y === 0) {
        row.push({ terrain: "path", kind: "" });
        continue;
      }
      const r = rng();
      const canRock = plot.level >= 3 && !(x <= 1 && y <= 1);
      const rockChance = y === 0 ? 0 : canRock ? 0.08 : 0;
      const dryChance = wDef.autoWaterDry ? 0 : plot.level >= 2 ? 0.16 : 0.08;
      const weedChance = plot.level >= 2 ? 0.12 : 0.06;
      const emptyChance = 0.05;
      const isMud = wDef.mudChance > 0 && rng() < wDef.mudChance;
      const terrain = isMud ? "wet" : wDef.autoWaterDry ? "wet" : "soil";
      const cost = isMud ? 2 : 1;

      if (r < rockChance) {
        row.push({ terrain: "grass", kind: "rock", blocked: true });
      } else if (r < rockChance + weedChance) {
        row.push({ terrain, kind: "weed", value: 4, cost });
      } else if (r < rockChance + weedChance + emptyChance) {
        row.push({ terrain, kind: "", cost });
      } else {
        const variant = pickWeightedVariant(rng, seedTier.variants, params.specialtyType);
        const [lo, hi] = VARIANT_VALUE_RANGE[variant] ?? [10, 14];
        let value = lo + Math.floor(rng() * (hi - lo + 1));
        const isDry = r < rockChance + weedChance + emptyChance + dryChance;
        let state: "ripe" | "dry" | "frozen" = isDry ? "dry" : "ripe";
        let mutation = "";

        if (!isDry && activeMut && rng() < mutChance) {
          const mDef = MUTATION_CATALOG[activeMut];
          mutation = mDef.id;
          value = Math.round(value * mDef.mult);
          if (mDef.requiresThaw) state = "frozen";
          mutatedPlaced++;
        }
        row.push({
          terrain,
          kind: "crop",
          variant,
          state,
          value,
          cost,
          ...(mutation ? { mutation } : {}),
        });
      }
    }
    cells.push(row);
  }

  // Ensure (1, 0) is always a ripe crop so the very first starter run feels rewarding!
  if (size >= 2) {
    const v = seedTier.variants[0] ?? 1;
    cells[0][1] = {
      terrain: wDef.autoWaterDry ? "wet" : "soil",
      kind: "crop",
      variant: v,
      state: "ripe",
      value: (VARIANT_VALUE_RANGE[v]?.[0] ?? 10) + 2,
      cost: 1,
    };
  }

  // Guarantee at least 1 mutated crop during special weather or when fertilizer is enabled
  if (activeMut && mutatedPlaced === 0 && size >= 2) {
    const tx = size - 1;
    const ty = size - 1;
    const mDef = MUTATION_CATALOG[activeMut];
    const v = seedTier.variants[seedTier.variants.length - 1] ?? 1;
    const [lo] = VARIANT_VALUE_RANGE[v] ?? [12];
    cells[ty][tx] = {
      terrain: wDef.autoWaterDry ? "wet" : "soil",
      kind: "crop",
      variant: v,
      state: mDef.requiresThaw ? "frozen" : "ripe",
      value: Math.round((lo + 2) * mDef.mult),
      mutation: mDef.id,
      cost: 1,
    };
  }

  // When all 5 species are unlocked, guarantee at least 1 of each appears (as ripe or dry)
  if (seedTier.variants.length >= 5) {
    const present = new Set<number>();
    for (const row of cells) {
      for (const c of row) {
        if (c.kind === "crop" && c.variant) present.add(c.variant);
      }
    }
    const missing = [1, 2, 3, 4, 5].filter((v) => !present.has(v));
    let cursor = size * size - 1;
    for (const mv of missing) {
      while (cursor > 1) {
        const cy = Math.floor(cursor / size);
        const cx = cursor % size;
        cursor--;
        if (cells[cy][cx].kind !== "rock") {
          const [lo] = VARIANT_VALUE_RANGE[mv] ?? [14];
          cells[cy][cx] = { terrain: "soil", kind: "crop", variant: mv, state: "ripe", value: lo + 2 };
          break;
        }
      }
    }
  }

  const totalEnergy = Math.round((energy.energy + (params.bonusEnergy ?? 0)) * (params.useBoost ? 1.15 : 1));

  return {
    width: size,
    height: size,
    startX: 0,
    startY: 0,
    energy: totalEnergy,
    paramK: 0,
    cells,
    weather: weatherId,
    display: {
      showCoords: true,
      showValues: true,
      showSpecies: seedTier.variants.length >= 3,
      showEnergy: true,
      showCollection: seedTier.variants.length >= 5,
      collectionTargetTypes: [1, 2, 3, 4, 5],
    },
    objectives: {
      minScore: 1,
      collectionBonus: seedTier.variants.length >= 5 ? { types: [1, 2, 3, 4, 5], bonus: 60 } : undefined,
      clusterBonus: seedTier.variants.includes(3)
        ? { size: 2, variant: 3, mult: 3, label: "Bí Khổng Lồ" }
        : undefined,
      starThresholds: {
        two: Math.round(size * size * 7),
        three: Math.round(size * size * 13),
      },
    },
  };
}

type GridCellSpecSafe = GridHarvestCellSpec;

export function buildIslandWorldState(params: IslandFarmParams): WorldState {
  const cfg = buildIslandFarmConfig(params);
  const cDef: StageCaseDef<GridHarvestCaseConfig> = {
    id: `island-${params.seed}`,
    label: "Đảo hiện tại",
    hidden: false,
    config: cfg,
  };
  return gridHarvestRuleSet.createInitialState(cDef, {
    id: "free-island",
    index: 0,
    title: "Đảo Tự Do",
    subtitle: "",
    concepts: [],
    goalText: "",
    rules: [],
    hints: [],
    apiDocs: [],
    maxCommands: 500,
    rewardXp: 0,
    rewardTokens: 0,
    starterPython: "",
    starterCpp: "",
    cases: [cDef],
  });
}

export function buildIslandStageDef(params: IslandFarmParams): StageDef<GridHarvestCaseConfig> {
  const visibleCfg = buildIslandFarmConfig(params);
  const hiddenCfg = buildIslandFarmConfig({ ...params, seed: params.seed + 9973 });
  return {
    id: "free-island",
    index: 0,
    title: "Đảo Tự Do",
    subtitle: "Viết code để Bot tự động thu hoạch vườn và nâng cấp đảo",
    concepts: ["for", "if / else", "Mảng 2D", "Tối ưu"],
    goalText: "Gom thật nhiều **Xu Mùa Màng** trong giới hạn năng lượng để mở rộng đảo.",
    rules: [
      "Mỗi lần triển khai, đảo sinh bố cục cây mới — hãy viết code tổng quát thay vì hardcode.",
      "Đi 1 ô tốn 1 sức; hái cây chín, tưới cây khô hoặc nhổ cỏ đều cho Xu.",
    ],
    hints: [
      "Dùng hai vòng lặp lồng nhau `for y in range(grid_h())` và đi zích-zắc để khỏi quay đầu.",
      "Gặp `cell_state == 'dry'` thì gọi `water()` rồi `harvest()` ngay ô đó!",
    ],
    apiDocs: ISLAND_API_DOCS,
    allowTeleport: false,
    maxCommands: 500,
    rewardXp: 0,
    rewardTokens: 0,
    ranked: false,
    starterPython: ISLAND_STARTER_PYTHON,
    starterCpp: ISLAND_STARTER_CPP,
    cases: [
      { id: `island-vis-${params.seed}`, label: "Bản đồ hiện tại", hidden: false, config: visibleCfg },
      { id: `island-hid-${params.seed}`, label: "Kiểm tra tổng quát", hidden: true, config: hiddenCfg },
    ],
  };
}

export function buildIslandStageDefFromFarm(
  farm: PersistedFarmState,
  opts: {
    energy: number;
    weatherId: WeatherId;
    unlockedVariants: number[];
    availableCoins: number;
    nowMs: number;
    machineLevels?: Record<string, number>;
    inventory?: Record<string, number>;
    fertilizer?: number;
    hotCrop?: number;
  },
): StageDef<GridHarvestCaseConfig> {
  const cfg = persistedFarmToCaseConfig(farm, opts);
  return {
    id: "free-island",
    index: 0,
    title: "Đảo Tự Do",
    subtitle: "Viết code để Bot tự gieo hạt, tưới ×2 và thu hoạch ruộng thật!",
    concepts: ["for", "if / else", "Mảng 2D", "Tự động hóa"],
    goalText: "Gieo hạt, tưới nước tăng tốc ×2 và gặt cây chín để gom Xu Mùa Màng.",
    rules: [
      "Ruộng thật lưu lại mọi thao tác gieo/tưới/gặt của bạn và Bot.",
      "Tưới cây đang lớn giúp rút ngắn một nửa thời gian chờ chín (×2).",
    ],
    hints: [
      "Dùng hai vòng lặp lồng nhau duyệt từng ô (x, y) theo kiểu zích-zắc.",
      "Gặp cell_state == \"dry\" gọi water(); gặp cell_state == \"ripe\" gọi harvest(); gặp cell_kind == \"\" gọi plant(1).",
    ],
    apiDocs: ISLAND_API_DOCS,
    allowTeleport: false,
    maxCommands: 500,
    rewardXp: 0,
    rewardTokens: 0,
    ranked: false,
    starterPython: ISLAND_STARTER_PYTHON,
    starterCpp: ISLAND_STARTER_CPP,
    cases: [
      { id: "island-live", label: "Ruộng hiện tại", hidden: false, config: cfg },
    ],
  };
}

export function buildIslandProjectShim(project: ProjectDef<any>, stage: StageDef<GridHarvestCaseConfig>): ProjectDef<GridHarvestCaseConfig> {
  return {
    ...project,
    stages: [stage],
  };
}

function parseDeployedReplay(
  raw: string | null | undefined,
): { initialState: WorldState; events: ReplayEvent[] } | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (
      parsed &&
      typeof parsed === "object" &&
      !Array.isArray(parsed) &&
      parsed.initialState &&
      Array.isArray(parsed.events)
    ) {
      return {
        initialState: parsed.initialState as WorldState,
        events: parsed.events as ReplayEvent[],
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function serializeIslandPayload(row: {
  id: string;
  projectId: string;
  islandName: string;
  specialtyType: number;
  coins: number;
  totalCoinsEarned: number;
  plotLevel: number;
  energyLevel: number;
  botSpeedLevel: number;
  seedLevel: number;
  unlockedDecorJson: string;
  inventoryJson: string;
  deployedLanguage: string;
  deployedCode: string;
  deployedScore: number;
  deployedSteps: number;
  deployedReplayJson: string | null;
  deployedSeed: number;
  nextSeed: number;
  deployedAt: Date | null;
  handHarvestToday: number;
  handHarvestDayKey: string;
  lastShiftClaimAt: Date | null;
  ascensionLevel?: number;
  streakDays?: number;
  bestStreakDays?: number;
  streakShields?: number;
  lastStreakDay?: string;
  fertilizer?: number;
  boostCells?: number;
  lastOfflineClaimAt?: Date | null;
  workerMascotsJson?: string;
  unlockedRelicsJson?: string;
  farmStateJson?: string | null;
  modulesJson?: string | null;
  scriptsJson?: string | null;
  visitorLogJson?: string | null;
  friendWaterToday?: number;
  friendWaterDayKey?: string;
  storyIntroSeen?: boolean;
}, opts?: { weather?: ActiveWeather; bestiaryCount?: number; clearedStages?: number; farm?: PersistedFarmState; nowMs?: number }) {
  const plot = clampTier(PLOT_TIERS, row.plotLevel);
  const energy = clampTier(ENERGY_TIERS, row.energyLevel);
  const seedTier = clampTier(SEED_TIERS, row.seedLevel);
  const botSpeed = clampTier(BOT_SPEED_TIERS, row.botSpeedLevel);
  const asc = clampTier(ASCENSION_TIERS, row.ascensionLevel ?? 1);
  const today = getTodayKey();
  const handUsed = row.handHarvestDayKey === today ? row.handHarvestToday : 0;
  const unlockedDecor = parseDecorList(row.unlockedDecorJson);
  const workerMascots = parseStringList(row.workerMascotsJson, 3);
  const unlockedRelics = parseStringList(row.unlockedRelicsJson, 10);
  const squad = getSquadBonus(Math.max(1, Math.min(asc.workerSlots, workerMascots.length || 1)));
  const hasDeployed = Boolean(row.deployedAt && row.deployedCode.trim().length > 0);
  const lang: StudioLanguage = row.deployedLanguage === "cpp" ? "cpp" : "python";
  const weatherId: WeatherId = opts?.weather?.id ?? "sunny";
  const nowMs = opts?.nowMs ?? Date.now();
  const machineLevels = getMachineLevels(parseModulesState(row.modulesJson));
  const friendWaterUsed = row.friendWaterDayKey === today ? (row.friendWaterToday ?? 0) : 0;
  const inventory = parseInventory(row.inventoryJson);
  const hotCrop = getDailyHotCrop(today);
  const yieldTotal = Math.round(botSpeed.yieldMult * asc.yieldMult * squad.yieldMult * 100) / 100;

  const previewFarm = opts?.farm
    ? persistedFarmToWorldState(opts.farm, {
        energy: energy.energy + squad.bonusEnergy,
        weatherId,
        unlockedVariants: seedTier.variants,
        availableCoins: row.coins,
        nowMs,
        machineLevels,
        inventory,
        fertilizer: row.fertilizer ?? 0,
        hotCrop: hotCrop.speciesId,
      })
    : buildIslandWorldState({
        plotLevel: plot.level,
        energyLevel: energy.level,
        seedLevel: seedTier.level,
        specialtyType: row.specialtyType,
        seed: row.nextSeed || 1,
        weatherId,
        bonusEnergy: squad.bonusEnergy,
      });

  const cooldownLeftMs = row.lastShiftClaimAt
    ? Math.max(0, DEPLOY_SHIFT_COOLDOWN_MS - (nowMs - row.lastShiftClaimAt.getTime()))
    : 0;

  const offlinePending = computeOfflinePending({
    deployedScore: row.deployedScore,
    deployedAt: row.deployedAt,
    lastOfflineClaimAt: row.lastOfflineClaimAt ?? null,
    ascensionLevel: asc.level,
    sprinklerLevel: machineLevels.sprinkler,
  });

  return {
    id: row.id,
    projectId: row.projectId,
    islandName: row.islandName,
    specialtyType: row.specialtyType,
    coins: row.coins,
    totalCoinsEarned: row.totalCoinsEarned,
    ascensionLevel: asc.level,
    ascensionName: asc.name,
    workerSlots: asc.workerSlots,
    workerMascots,
    unlockedRelics,
    storyIntroSeen: Boolean(row.storyIntroSeen),
    bestiaryCount: opts?.bestiaryCount ?? 0,
    clearedStages: opts?.clearedStages ?? 0,
    streak: {
      days: row.streakDays ?? 0,
      best: row.bestStreakDays ?? 0,
      shields: row.streakShields ?? 0,
      shieldCost: STREAK_SHIELD_COST,
      maxShields: MAX_STREAK_SHIELDS,
      lastDay: row.lastStreakDay ?? "",
      checkedToday: (row.lastStreakDay ?? "") === today,
    },
    consumables: {
      fertilizer: row.fertilizer ?? 0,
      boostCells: row.boostCells ?? 0,
    },
    offlinePending,
    weather: opts?.weather ?? null,
    levels: {
      plot: plot.level,
      energy: energy.level,
      seed: seedTier.level,
      botSpeed: botSpeed.level,
    },
    stats: {
      plotSize: plot.size,
      maxEnergy: energy.energy + squad.bonusEnergy,
      unlockedVariants: seedTier.variants,
      speedMult: botSpeed.speedMult,
      yieldMult: yieldTotal,
      beatMs: botSpeed.beatMs,
    },
    yieldBreakdown: {
      botSpeed: botSpeed.yieldMult,
      ascension: asc.yieldMult,
      squad: squad.yieldMult,
      total: yieldTotal,
    },
    hotCrop,
    visitorLog: parseVisitorLog(row.visitorLogJson),
    unlockedDecor,
    inventory,
    handHarvest: {
      usedToday: handUsed,
      dailyLimit: HAND_HARVEST_DAILY_LIMIT,
      coinsPerPick: HAND_HARVEST_COINS,
    },
    deployed: {
      active: hasDeployed,
      language: lang,
      code: row.deployedCode,
      bestScore: row.deployedScore,
      steps: row.deployedSteps,
      seed: row.deployedSeed,
      deployedAt: row.deployedAt ? row.deployedAt.toISOString() : null,
      cooldownLeftMs,
    },
    nextSeed: row.nextSeed || 1,
    serverNowMs: nowMs,
    machineLevels,
    scripts: parseScriptSlots(row.scriptsJson),
    friendWater: {
      usedToday: friendWaterUsed,
      dailyLimit: FRIEND_WATER_DAILY_LIMIT,
      rewardCoins: FRIEND_WATER_REWARD_COINS,
    },
    previewFarm,
    deployedReplay: parseDeployedReplay(row.deployedReplayJson),
    starterPython: ISLAND_STARTER_PYTHON,
    starterCpp: ISLAND_STARTER_CPP,
    apiDocs: ISLAND_API_DOCS,
    catalog: {
      plot: PLOT_TIERS,
      energy: ENERGY_TIERS,
      seed: SEED_TIERS,
      crops: CROP_CATALOG,
      botSpeed: BOT_SPEED_TIERS,
      decor: DECOR_CATALOG,
      ascension: ASCENSION_TIERS,
      machines: MACHINE_CATALOG.map((m) => ({
        id: m.id,
        name: m.name,
        shortName: m.shortName,
        emoji: m.emoji,
        accent: m.accent,
      })),
      millRecipes: MILL_RECIPES,
    },
  };
}
