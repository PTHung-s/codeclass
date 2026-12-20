/**
 * System settings — admin-configurable key/value store (DB) with env fallback.
 *
 * LLM provider config precedence: DB (system_settings) > env var > built-in default.
 * A 30s in-memory cache keeps llmClient from hitting the DB on every call;
 * setSetting() invalidates it so changes apply within the next request.
 */
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

export type LlmProviderConfig = {
  label: "primary" | "fallback";
  apiKey: string;
  baseUrl: string;
  model: string;
  source: "db" | "env" | "default";
};

export type LlmConfig = {
  primary: "vilao" | "deepseek";
  vilao: { apiKey: string; baseUrl: string; model: string; source: LlmProviderConfig["source"] };
  deepseek: { apiKey: string; baseUrl: string; model: string; source: LlmProviderConfig["source"] };
};

const CACHE_TTL_MS = 30_000;
let cache: { config: LlmConfig; loadedAt: number } | null = null;

async function getSetting(key: string): Promise<string | null> {
  const row = await prisma.systemSetting.findUnique({ where: { key } });
  return row?.value ?? null;
}

export async function setSetting(key: string, value: string, updatedBy?: string): Promise<void> {
  await prisma.systemSetting.upsert({
    where: { key },
    create: { key, value, updatedBy },
    update: { value, updatedBy },
  });
  cache = null; // invalidate
  mascotAiCache = null;
  decisionAiCache = null;
  seasonalThemeCache = null;
}

export async function deleteSetting(key: string): Promise<void> {
  await prisma.systemSetting.deleteMany({ where: { key } });
  cache = null;
  mascotAiCache = null;
  decisionAiCache = null;
  seasonalThemeCache = null;
}

export async function listSettings(): Promise<{ key: string; value: string; updatedAt: Date; updatedBy: string | null }[]> {
  return prisma.systemSetting.findMany({ orderBy: { key: "asc" } });
}

/** Env fallbacks (what the app used before DB overrides existed). */
function envDefaults(): LlmConfig {
  return {
    primary: "vilao",
    vilao: {
      apiKey: process.env.VILAO_API_KEY || "",
      baseUrl: process.env.VILAO_BASE_URL || "https://api.vilao.ai/v1/chat/completions",
      model: process.env.VILAO_MODEL || "hpx/Qwen3.8-Max-agent",
      source: process.env.VILAO_API_KEY ? "env" : "default",
    },
    deepseek: {
      apiKey: process.env.DEEPSEEK_API_KEY || "",
      baseUrl: process.env.DEEPSEEK_API_URL || "https://api.deepseek.com/v1/chat/completions",
      model: process.env.DEEPSEEK_FALLBACK_MODEL || "deepseek-chat",
      source: process.env.DEEPSEEK_API_KEY ? "env" : "default",
    },
  };
}

/** Load merged config: DB overrides on top of env defaults. */
export async function loadLlmConfig(force = false): Promise<LlmConfig> {
  if (!force && cache && Date.now() - cache.loadedAt < CACHE_TTL_MS) return cache.config;
  const base = envDefaults();
  const config: LlmConfig = {
    primary: base.primary,
    vilao: { ...base.vilao },
    deepseek: { ...base.deepseek },
  };
  try {
    const [primary, vKey, vUrl, vModel, dKey, dModel, dUrl] = await Promise.all([
      getSetting("llm.primary"),
      getSetting("llm.vilao.apiKey"),
      getSetting("llm.vilao.baseUrl"),
      getSetting("llm.vilao.model"),
      getSetting("llm.deepseek.apiKey"),
      getSetting("llm.deepseek.model"),
      getSetting("llm.deepseek.baseUrl"),
    ]);
    if (primary === "vilao" || primary === "deepseek") config.primary = primary;
    if (vKey) { config.vilao.apiKey = vKey; config.vilao.source = "db"; }
    if (vUrl) config.vilao.baseUrl = vUrl;
    if (vModel) { config.vilao.model = vModel; config.vilao.source = "db"; }
    if (dKey) { config.deepseek.apiKey = dKey; config.deepseek.source = "db"; }
    if (dUrl) config.deepseek.baseUrl = dUrl;
    if (dModel) { config.deepseek.model = dModel; config.deepseek.source = "db"; }
  } catch (err) {
    // DB unavailable → env defaults still work
    console.warn("[systemSettings] load failed, using env defaults:", (err as Error).message);
  }
  cache = { config, loadedAt: Date.now() };
  return config;
}

/** Sync accessor for hot paths (llmClient) — returns cached config or env defaults. */
export function getCachedLlmConfig(): LlmConfig {
  if (!cache) {
    cache = { config: envDefaults(), loadedAt: Date.now() };
    // refresh from DB in background; next call sees DB values
    void loadLlmConfig(true).catch(() => {});
  }
  return cache.config;
}

/** Kick off an initial background load at module import. */
void loadLlmConfig(true).catch(() => {});

// ── Announcement config (popup toàn cục, admin điều khiển) ───────────────

export type AnnouncementMode = "never" | "once" | "daily" | "always";

export type AnnouncementConfig = {
  enabled: boolean;
  /** never = không hiện; once = 1 lần duy nhất/trình duyệt; daily = N lần/ngày; always = mỗi lần vào web */
  mode: AnnouncementMode;
  /** Số lần hiện mỗi ngày (chỉ áp dụng với mode "daily") */
  timesPerDay: number;
  title: string;
  /** Nội dung popup, mỗi dòng là một đoạn văn (hỗ trợ tiêu đề phụ **...** ở đầu dòng) */
  body: string;
};

const DEFAULT_ANNOUNCEMENT: AnnouncementConfig = {
  enabled: true,
  mode: "once",
  timesPerDay: 1,
  title: "Khiên bảo vệ chuỗi đã được khôi phục",
  body: "Trước đây, Khiên bảo vệ chuỗi (streak freeze) được kích hoạt chưa đúng cách, khiến nhiều học viên bị mất chuỗi ngày học dù vẫn còn khiên trong kho.\n\nToàn bộ chuỗi bị mất do lỗi này đã được khôi phục lại đầy đủ. Từ thời điểm này, khiên sẽ tự động hoạt động đúng như thiết kế.\n\nBạn chỉ cần đăng nhập lại là chuỗi đã được cập nhật, vui lòng xác nhận để tiếp tục.",
};

export function parseAnnouncement(raw: string | null | undefined): AnnouncementConfig {
  if (!raw) return DEFAULT_ANNOUNCEMENT;
  try {
    const p = JSON.parse(raw);
    return {
      enabled: typeof p.enabled === "boolean" ? p.enabled : DEFAULT_ANNOUNCEMENT.enabled,
      mode: ["never", "once", "daily", "always"].includes(p.mode) ? p.mode : DEFAULT_ANNOUNCEMENT.mode,
      timesPerDay:
        Number.isFinite(p.timesPerDay) && Number(p.timesPerDay) >= 1
          ? Math.round(Number(p.timesPerDay))
          : DEFAULT_ANNOUNCEMENT.timesPerDay,
      title: typeof p.title === "string" && p.title.trim() ? p.title.trim() : DEFAULT_ANNOUNCEMENT.title,
      body: typeof p.body === "string" ? p.body : DEFAULT_ANNOUNCEMENT.body,
    };
  } catch {
    return DEFAULT_ANNOUNCEMENT;
  }
}

export function announcementKey(): string {
  return "announcement";
}

export async function loadAnnouncement(): Promise<AnnouncementConfig> {
  const raw = await getSetting(announcementKey());
  return parseAnnouncement(raw);
}

export async function saveAnnouncement(cfg: AnnouncementConfig, updatedBy?: string): Promise<void> {
  await setSetting(announcementKey(), JSON.stringify(cfg), updatedBy);
}

// ── Mascot AI config (OpenRouter gpt-oss-20b by default, optional fallback to main LLM) ──

export type MascotAiConfig = {
  enabled: boolean;
  apiKey: string;
  baseUrl: string;
  model: string;
  fallbackToMain: boolean;
  dailyLimit: number;
  source: "db" | "env" | "default";
};

export const DEFAULT_MASCOT_AI_BASE_URL = "https://openrouter.ai/api/v1/chat/completions";
export const DEFAULT_MASCOT_AI_MODEL = "openai/gpt-oss-20b";
export const DEFAULT_MASCOT_AI_DAILY_LIMIT = 60;

let mascotAiCache: { config: MascotAiConfig; loadedAt: number } | null = null;

export function invalidateMascotAiCache() {
  mascotAiCache = null;
}

export async function loadMascotAiConfig(force = false): Promise<MascotAiConfig> {
  if (!force && mascotAiCache && Date.now() - mascotAiCache.loadedAt < CACHE_TTL_MS) {
    return mascotAiCache.config;
  }
  const envKey = (process.env.OPENROUTER_API_KEY || "").trim();
  const envUrl = (process.env.OPENROUTER_BASE_URL || "").trim();
  const envModel = (process.env.MASCOT_AI_MODEL || "").trim();
  const config: MascotAiConfig = {
    enabled: true,
    apiKey: envKey,
    baseUrl: envUrl || DEFAULT_MASCOT_AI_BASE_URL,
    model: envModel || DEFAULT_MASCOT_AI_MODEL,
    fallbackToMain: false,
    dailyLimit: DEFAULT_MASCOT_AI_DAILY_LIMIT,
    source: envKey ? "env" : "default",
  };
  try {
    const [enabled, apiKey, baseUrl, model, fallback, limit] = await Promise.all([
      getSetting("mascot.ai.enabled"),
      getSetting("mascot.ai.apiKey"),
      getSetting("mascot.ai.baseUrl"),
      getSetting("mascot.ai.model"),
      getSetting("mascot.ai.fallbackToMain"),
      getSetting("mascot.ai.dailyLimit"),
    ]);
    if (enabled === "false") config.enabled = false;
    else if (enabled === "true") config.enabled = true;
    if (apiKey) {
      config.apiKey = apiKey.trim();
      config.source = "db";
    }
    if (baseUrl?.trim()) config.baseUrl = baseUrl.trim();
    if (model?.trim()) config.model = model.trim();
    if (fallback === "true") config.fallbackToMain = true;
    else if (fallback === "false") config.fallbackToMain = false;
    const parsedLimit = limit ? Number.parseInt(limit, 10) : Number.NaN;
    if (Number.isFinite(parsedLimit) && parsedLimit >= 5 && parsedLimit <= 500) {
      config.dailyLimit = parsedLimit;
    }
  } catch (err) {
    console.warn("[systemSettings] mascot.ai load failed:", (err as Error).message);
  }
  mascotAiCache = { config, loadedAt: Date.now() };
  return config;
}

// ── Decision AI config (OpenRouter TypeSafe Jev 1.16 via /api/v1/decisions) ──

export type DecisionAiConfig = {
  enabled: boolean;
  apiKey: string;
  baseUrl: string;
  model: string;
  keySource: "decision_db" | "mascot_db" | "env" | "none";
  source: "db" | "env" | "default";
};

export const DEFAULT_DECISION_AI_BASE_URL = "https://openrouter.ai/api/v1/decisions";
export const DEFAULT_DECISION_AI_MODEL = "typesafe/jev-1.16";

let decisionAiCache: { config: DecisionAiConfig; loadedAt: number } | null = null;

export function invalidateDecisionAiCache() {
  decisionAiCache = null;
}

export async function loadDecisionAiConfig(force = false): Promise<DecisionAiConfig> {
  if (!force && decisionAiCache && Date.now() - decisionAiCache.loadedAt < CACHE_TTL_MS) {
    return decisionAiCache.config;
  }
  const envKey = (process.env.OPENROUTER_API_KEY || "").trim();
  const envUrl = (process.env.OPENROUTER_DECISIONS_URL || "").trim();
  const envModel = (process.env.DECISION_AI_MODEL || "").trim();
  const envDisabled = (process.env.DECISION_AI_ENABLED || "").trim().toLowerCase() === "false";

  const config: DecisionAiConfig = {
    enabled: !envDisabled,
    apiKey: envKey,
    baseUrl: envUrl || DEFAULT_DECISION_AI_BASE_URL,
    model: envModel || DEFAULT_DECISION_AI_MODEL,
    keySource: envKey ? "env" : "none",
    source: envKey || envUrl || envModel ? "env" : "default",
  };

  try {
    const [enabled, dKey, mKey, baseUrl, model] = await Promise.all([
      getSetting("decision.ai.enabled"),
      getSetting("decision.ai.apiKey"),
      getSetting("mascot.ai.apiKey"),
      getSetting("decision.ai.baseUrl"),
      getSetting("decision.ai.model"),
    ]);

    if (enabled === "false") config.enabled = false;
    else if (enabled === "true") config.enabled = true;

    if (dKey?.trim()) {
      config.apiKey = dKey.trim();
      config.keySource = "decision_db";
      config.source = "db";
    } else if (mKey?.trim()) {
      config.apiKey = mKey.trim();
      config.keySource = "mascot_db";
      config.source = "db";
    }

    if (baseUrl?.trim()) {
      config.baseUrl = baseUrl.trim();
      config.source = "db";
    }
    if (model?.trim()) {
      config.model = model.trim();
      config.source = "db";
    }
  } catch (err) {
    console.warn("[systemSettings] decision.ai load failed:", (err as Error).message);
  }

  decisionAiCache = { config, loadedAt: Date.now() };
  return config;
}

// ── Seasonal Theme config (Winter & Christmas decorations, admin controllable + saved presets) ──

export type SeasonalThemeId = "none" | "winter_christmas";
export type SeasonalIntensity = "full" | "cozy";

export type SeasonalThemeSettings = {
  activeTheme: SeasonalThemeId;
  intensity: SeasonalIntensity;
  snowEnabled: boolean;
  decorationsEnabled: boolean;
  headerDecorEnabled: boolean;
  cornerDecorEnabled: boolean;
  santaSleighEnabled: boolean;
  mochiSantaHat: boolean;
  bannerGreeting: string;
};

export type SavedSeasonalPreset = {
  id: string;
  name: string;
  description?: string;
  builtIn?: boolean;
  savedAt: string;
  config: SeasonalThemeSettings;
};

export type SeasonalThemeConfig = SeasonalThemeSettings & {
  savedPresets: SavedSeasonalPreset[];
};

export const BUILTIN_WINTER_PRESET_ID = "winter_christmas_2026";

export const BUILTIN_WINTER_PRESET: SavedSeasonalPreset = {
  id: BUILTIN_WINTER_PRESET_ID,
  name: "Mùa đông & Giáng sinh 2026 (Tràn ngập lễ hội)",
  description: "Full header dây đèn, băng tuyết, 4 góc thông, xe tuần lộc bay, Mochi đội nón Noel & 21 vật phẩm vẽ tay.",
  builtIn: true,
  savedAt: "2026-12-20T00:00:00.000Z",
  config: {
    activeTheme: "winter_christmas",
    intensity: "full",
    snowEnabled: true,
    decorationsEnabled: true,
    headerDecorEnabled: true,
    cornerDecorEnabled: true,
    santaSleighEnabled: true,
    mochiSantaHat: true,
    bannerGreeting: "Giáng sinh ấm áp cùng CodeClass!",
  },
};

const DEFAULT_SEASONAL_SETTINGS: SeasonalThemeSettings = {
  ...BUILTIN_WINTER_PRESET.config,
};

function sanitizeSeasonalSettings(p: Record<string, unknown>, fallback = DEFAULT_SEASONAL_SETTINGS): SeasonalThemeSettings {
  const activeTheme: SeasonalThemeId =
    p.activeTheme === "none" || p.activeTheme === "winter_christmas"
      ? p.activeTheme
      : fallback.activeTheme;
  const intensity: SeasonalIntensity =
    p.intensity === "cozy" || p.intensity === "full"
      ? p.intensity
      : fallback.intensity;
  const greeting =
    typeof p.bannerGreeting === "string" && p.bannerGreeting.trim()
      ? p.bannerGreeting.trim().slice(0, 120)
      : fallback.bannerGreeting;
  return {
    activeTheme,
    intensity,
    snowEnabled: typeof p.snowEnabled === "boolean" ? p.snowEnabled : fallback.snowEnabled,
    decorationsEnabled: typeof p.decorationsEnabled === "boolean" ? p.decorationsEnabled : fallback.decorationsEnabled,
    headerDecorEnabled: typeof p.headerDecorEnabled === "boolean" ? p.headerDecorEnabled : fallback.headerDecorEnabled,
    cornerDecorEnabled: typeof p.cornerDecorEnabled === "boolean" ? p.cornerDecorEnabled : fallback.cornerDecorEnabled,
    santaSleighEnabled: typeof p.santaSleighEnabled === "boolean" ? p.santaSleighEnabled : fallback.santaSleighEnabled,
    mochiSantaHat: typeof p.mochiSantaHat === "boolean" ? p.mochiSantaHat : fallback.mochiSantaHat,
    bannerGreeting: greeting,
  };
}

function sanitizePresetId(raw: unknown): string {
  if (typeof raw !== "string") return "";
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 48);
}

function sanitizeSavedPresets(rawList: unknown): SavedSeasonalPreset[] {
  const custom: SavedSeasonalPreset[] = [];
  const seen = new Set<string>([BUILTIN_WINTER_PRESET_ID]);

  if (Array.isArray(rawList)) {
    for (const item of rawList) {
      if (!item || typeof item !== "object") continue;
      const obj = item as Record<string, unknown>;
      const id = sanitizePresetId(obj.id);
      if (!id || seen.has(id)) continue;
      const name = typeof obj.name === "string" ? obj.name.trim().slice(0, 80) : "";
      if (!name) continue;
      const cfgRaw = obj.config && typeof obj.config === "object" ? (obj.config as Record<string, unknown>) : obj;
      seen.add(id);
      custom.push({
        id,
        name,
        description:
          typeof obj.description === "string" && obj.description.trim()
            ? obj.description.trim().slice(0, 160)
            : undefined,
        builtIn: false,
        savedAt:
          typeof obj.savedAt === "string" && obj.savedAt.trim()
            ? obj.savedAt.trim().slice(0, 40)
            : new Date().toISOString(),
        config: sanitizeSeasonalSettings(cfgRaw, DEFAULT_SEASONAL_SETTINGS),
      });
      if (custom.length >= 8) break;
    }
  }

  // Always preserve built-in Winter & Christmas 2026 preset at the front
  return [{ ...BUILTIN_WINTER_PRESET, config: { ...BUILTIN_WINTER_PRESET.config } }, ...custom];
}

let seasonalThemeCache: { config: SeasonalThemeConfig; loadedAt: number } | null = null;

export function seasonalThemeKey(): string {
  return "theme.seasonal";
}

export function parseSeasonalTheme(raw: string | null | undefined): SeasonalThemeConfig {
  if (!raw) {
    return {
      ...DEFAULT_SEASONAL_SETTINGS,
      savedPresets: [{ ...BUILTIN_WINTER_PRESET, config: { ...BUILTIN_WINTER_PRESET.config } }],
    };
  }
  try {
    const p = JSON.parse(raw) as Record<string, unknown>;
    return {
      ...sanitizeSeasonalSettings(p, DEFAULT_SEASONAL_SETTINGS),
      savedPresets: sanitizeSavedPresets(p.savedPresets),
    };
  } catch {
    return {
      ...DEFAULT_SEASONAL_SETTINGS,
      savedPresets: [{ ...BUILTIN_WINTER_PRESET, config: { ...BUILTIN_WINTER_PRESET.config } }],
    };
  }
}

export async function loadSeasonalTheme(force = false): Promise<SeasonalThemeConfig> {
  if (!force && seasonalThemeCache && Date.now() - seasonalThemeCache.loadedAt < CACHE_TTL_MS) {
    return seasonalThemeCache.config;
  }
  try {
    const raw = await getSetting(seasonalThemeKey());
    const config = parseSeasonalTheme(raw);
    seasonalThemeCache = { config, loadedAt: Date.now() };
    return config;
  } catch {
    return parseSeasonalTheme(null);
  }
}

export async function saveSeasonalTheme(cfg: SeasonalThemeConfig, updatedBy?: string): Promise<void> {
  const normalized = parseSeasonalTheme(JSON.stringify(cfg));
  await setSetting(seasonalThemeKey(), JSON.stringify(normalized), updatedBy);
  seasonalThemeCache = { config: normalized, loadedAt: Date.now() };
}
