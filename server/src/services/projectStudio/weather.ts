/**
 * Data-driven Weather & Mutation registry for Project Studio (Chặng 2B).
 *
 * - Runs on predictable 2-hour daytime slots (07:00–21:00 ICT) so students never
 *   feel forced to stay up at night for FOMO events.
 * - Teachers/Admins can trigger any weather live for 5–60 minutes (default 15 min)
 *   during class using the existing `SystemSetting` key-value store (no new table).
 * - Adding new weather or mutations later is purely adding an entry to the catalogs.
 */

import prisma from "../../utils/prisma";

export type WeatherId = "sunny" | "rain" | "storm" | "frost" | "starfall";
export type MutationId = "normal" | "wet" | "shocked" | "frozen" | "starlight";

export interface MutationDef {
  id: MutationId;
  name: string;
  mult: number;
  color: string;
  badge: string;
  requiresThaw?: boolean;
}

export interface WeatherDef {
  id: WeatherId;
  name: string;
  emoji: string;
  mutation: MutationId | null;
  mutationChance: number;
  mudChance: number;
  autoWaterDry: boolean;
  tip: string;
  accent: string;
}

export const MUTATION_CATALOG: Record<MutationId, MutationDef> = {
  normal: { id: "normal", name: "Thường", mult: 1, color: "#e2e8f0", badge: "" },
  wet: { id: "wet", name: "Ướt sương", mult: 2, color: "#38bdf8", badge: "💧×2" },
  shocked: { id: "shocked", name: "Tích điện", mult: 4, color: "#facc15", badge: "⚡×4" },
  frozen: { id: "frozen", name: "Đóng băng", mult: 3, color: "#67e8f9", badge: "❄️×3", requiresThaw: true },
  starlight: { id: "starlight", name: "Ánh sao", mult: 6, color: "#fbbf24", badge: "✨×6" },
};

export const MUTATION_ORDER: MutationId[] = ["normal", "wet", "shocked", "frozen", "starlight"];

export const WEATHER_CATALOG: Record<WeatherId, WeatherDef> = {
  sunny: {
    id: "sunny",
    name: "Nắng Vàng",
    emoji: "☀️",
    mutation: null,
    mutationChance: 0,
    mudChance: 0,
    autoWaterDry: false,
    tip: "Trời quang đãng — dễ thử vòng lặp for/if và tối ưu đường đi.",
    accent: "#fbbf24",
  },
  rain: {
    id: "rain",
    name: "Mưa Rào",
    emoji: "🌧️",
    mutation: "wet",
    mutationChance: 0.36,
    mudChance: 0.22,
    autoWaterDry: true,
    tip: "Cây khô tự chín! Vài ô bùn tốn 2 sức — đọc cell_cost(x, y) để né.",
    accent: "#38bdf8",
  },
  storm: {
    id: "storm",
    name: "Bão Sấm",
    emoji: "⛈️",
    mutation: "shocked",
    mutationChance: 0.24,
    mudChance: 0.14,
    autoWaterDry: true,
    tip: "Cây Tích Điện (×4) phát sáng vàng — quét 2D tìm ô giá trị cao nhất!",
    accent: "#facc15",
  },
  frost: {
    id: "frost",
    name: "Sương Giá",
    emoji: "❄️",
    mutation: "frozen",
    mutationChance: 0.32,
    mudChance: 0,
    autoWaterDry: false,
    tip: "Cây Đóng Băng (×3) cần water() rã đông trước khi harvest()!",
    accent: "#67e8f9",
  },
  starfall: {
    id: "starfall",
    name: "Mưa Sao Băng",
    emoji: "🌠",
    mutation: "starlight",
    mutationChance: 0.28,
    mudChance: 0,
    autoWaterDry: false,
    tip: "Hiếm! Cây Ánh Sao (×6) & Chú Cáo Sao xuất hiện bên mép hồ!",
    accent: "#f59e0b",
  },
};

export const WEATHER_ORDER: WeatherId[] = ["sunny", "rain", "storm", "frost", "starfall"];

export const BESTIARY_MILESTONES = [
  { count: 5, coins: 120, tokens: 10, title: "Tập sự sưu tầm" },
  { count: 12, coins: 260, tokens: 20, title: "Nhà thực vật học" },
  { count: 20, coins: 480, tokens: 30, title: "Bậc thầy đột biến" },
  { count: 25, coins: 800, tokens: 50, title: "Bách khoa Mùa Màng" },
] as const;

const SETTING_KEY = "projectStudio.weatherOverride";
const SLOT_MS = 2 * 60 * 60 * 1000;
const ICT_OFFSET_MS = 7 * 60 * 60 * 1000;

export interface ActiveWeather {
  id: WeatherId;
  name: string;
  emoji: string;
  mutation: MutationId | null;
  tip: string;
  accent: string;
  source: "schedule" | "teacher";
  endsAt: string;
  triggeredByName?: string;
}

interface StoredOverride {
  id: WeatherId;
  expiresAt: number;
  triggeredByName: string;
}

let overrideCache: { value: StoredOverride | null; loadedAt: number } | null = null;
const CACHE_MS = 5_000;

function isValidWeather(raw: unknown): raw is WeatherId {
  return typeof raw === "string" && raw in WEATHER_CATALOG;
}

export function isWeekendIct(nowMs = Date.now()): boolean {
  const d = new Date(nowMs + ICT_OFFSET_MS);
  const dow = d.getUTCDay();
  return dow === 0 || dow === 6;
}

function scheduledWeatherAt(nowMs: number): { id: WeatherId; endsAt: number } {
  const ict = new Date(nowMs + ICT_OFFSET_MS);
  const hour = ict.getUTCHours();
  const dayStartUtc =
    Date.UTC(ict.getUTCFullYear(), ict.getUTCMonth(), ict.getUTCDate()) - ICT_OFFSET_MS;
  const slotIdx = Math.floor(hour / 2); // 0..11
  const endsAt = dayStartUtc + (slotIdx + 1) * SLOT_MS;

  // Quiet overnight window (22:00–06:59 ICT): calm sunny/rain only (zero late-night FOMO)
  if (hour < 7 || hour >= 22) {
    return { id: slotIdx % 3 === 0 ? "rain" : "sunny", endsAt };
  }

  // Deterministic daytime rotation across all 5 weather types (starfall appears predictably!)
  const dayNum = Math.floor((nowMs + ICT_OFFSET_MS) / (24 * 60 * 60 * 1000));
  const pool: WeatherId[] = ["sunny", "rain", "storm", "sunny", "frost", "rain", "starfall"];
  const pick = pool[(dayNum * 5 + slotIdx) % pool.length];
  return { id: pick, endsAt };
}

async function readOverride(nowMs: number): Promise<StoredOverride | null> {
  if (overrideCache && nowMs - overrideCache.loadedAt < CACHE_MS) {
    return overrideCache.value && overrideCache.value.expiresAt > nowMs ? overrideCache.value : null;
  }
  try {
    const row = await prisma.systemSetting.findUnique({ where: { key: SETTING_KEY } });
    let parsed: StoredOverride | null = null;
    if (row?.value) {
      const obj = JSON.parse(row.value) as Partial<StoredOverride>;
      if (isValidWeather(obj.id) && typeof obj.expiresAt === "number" && obj.expiresAt > nowMs) {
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

export async function getActiveWeather(nowMs = Date.now()): Promise<ActiveWeather> {
  const ov = await readOverride(nowMs);
  if (ov) {
    const def = WEATHER_CATALOG[ov.id];
    return {
      id: def.id,
      name: def.name,
      emoji: def.emoji,
      mutation: def.mutation,
      tip: def.tip,
      accent: def.accent,
      source: "teacher",
      endsAt: new Date(ov.expiresAt).toISOString(),
      triggeredByName: ov.triggeredByName,
    };
  }
  const sched = scheduledWeatherAt(nowMs);
  const def = WEATHER_CATALOG[sched.id];
  return {
    id: def.id,
    name: def.name,
    emoji: def.emoji,
    mutation: def.mutation,
    tip: def.tip,
    accent: def.accent,
    source: "schedule",
    endsAt: new Date(sched.endsAt).toISOString(),
  };
}

export async function triggerWeatherOverride(
  weatherId: WeatherId,
  durationMinutes: number,
  triggeredById: string,
  triggeredByName: string,
): Promise<ActiveWeather> {
  const mins = Math.max(5, Math.min(60, Math.round(durationMinutes || 15)));
  const expiresAt = Date.now() + mins * 60 * 1000;
  const payload: StoredOverride = { id: weatherId, expiresAt, triggeredByName };
  await prisma.systemSetting.upsert({
    where: { key: SETTING_KEY },
    create: { key: SETTING_KEY, value: JSON.stringify(payload), updatedBy: triggeredById },
    update: { value: JSON.stringify(payload), updatedBy: triggeredById },
  });
  overrideCache = { value: payload, loadedAt: Date.now() };
  return getActiveWeather();
}

export function normalizeMutation(raw: string | undefined | null): MutationId {
  if (raw && raw in MUTATION_CATALOG) return raw as MutationId;
  return "normal";
}
