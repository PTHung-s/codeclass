/**
 * Mochi RL Brain v2 — Ultra-lightweight, zero-dependency, DOM-free Reinforcement Learning core.
 *
 * Architecture:
 *  - Tier-1 (Intent): Diagonal Bayesian Linear Thompson Sampling (diagonal Kalman/Laplace update)
 *    with centered advantage baseline (`r - 0.65 * baseline`) over 9 high-level intents x 20
 *    bounded context features (including `waStreak`, `isWeekend`, `isClassDay`, and 3 cross-features).
 *  - Tier-2 (Sub-move & Pacing): Beta-Bernoulli Thompson Sampling sub-bandit over concrete web moves
 *    plus an adaptive pacing multiplier (`0.70x..1.85x`) scaling autonomous idle intervals.
 *  - Spatial Preference: 4-zone viewport affinity (`top`, `left`, `right`, `bottom`) learned from
 *    where the user gently drags & drops Mochi.
 *  - Circadian Habits & Decay: 8 x 3-hour habit slots + activity profile with lazy daily forgetting
 *    so schedules shift smoothly when a student changes study hours.
 *  - Anti-collapse: Permanent Thompson exploration floor + 10% soft epsilon-Boltzmann exploration
 *    + recent-intent repeat penalty + intrinsic curiosity bonus.
 *  - Optional Population Pooled Prior: Precision-weighted anonymous class prior blended with
 *    `1 / (1 + totalUpdates / 25)` shrinkage so new students benefit on day 1 while personal
 *    preferences dominate quickly.
 *  - Milestones: One-shot celebration triggers for companion days, AC streaks, and meetups.
 *
 * Serialized JSON stays ~4-5.5 KB per user; runs in < 0.25 ms per decision.
 */

export const BRAIN_VERSION = 2;
export const BRAIN_DIM = 20;
export const HABIT_SLOTS = 8; // 8 x 3-hour buckets covering 0..24h

export const BRAIN_INTENTS = [
  "stay_inside",
  "peek_frame",
  "sit_sill",
  "stroll",
  "study_code",
  "play",
  "meetup",
  "ai_comment",
  "rest",
] as const;

export type BrainIntent = (typeof BRAIN_INTENTS)[number];

export const BRAIN_INTENT_LABELS: Record<BrainIntent, string> = {
  stay_inside: "Ở yên trong khung",
  peek_frame: "Ló khung nhìn",
  sit_sill: "Ngồi bậu hóng gió",
  stroll: "Đi dạo / leo trèo",
  study_code: "Ngồi code cùng",
  play: "Nghịch / nhảy / đu xà",
  meetup: "Rủ bạn sang chơi",
  ai_comment: "Nhờ AI bình luận",
  rest: "Nghỉ / chợp mắt",
};

export const LEARNABLE_MOVES = [
  "walk",
  "climb",
  "push",
  "peek",
  "hang",
  "dance",
  "fly",
  "code",
  "sit-rest",
] as const;

export type LearnableMoveId = (typeof LEARNABLE_MOVES)[number];
const LEARNABLE_MOVE_SET = new Set<string>(LEARNABLE_MOVES);

export const SPATIAL_ZONES = ["top", "left", "right", "bottom"] as const;
export type SpatialZone = (typeof SPATIAL_ZONES)[number];

export const ZONE_LABELS: Record<SpatialZone, string> = {
  top: "Phía trên",
  left: "Bên trái",
  right: "Bên phải",
  bottom: "Phía dưới",
};

export type RouteKind = "coding" | "reading" | "social" | "dashboard" | "other";
export type BrainOutcome = "none" | "ac" | "wa";
export type BrainPhase = "inside" | "sill" | "outside";
export type TraitKey = "studious" | "social" | "playful" | "chill" | "chatty";

export type PersonalityTraits = Record<TraitKey, number>; // each 0..1

export interface BrainStats {
  firstSeenDay: string; // YYYY-MM-DD (UTC+7)
  lastSeenDay: string;
  daysTogether: number;
  acTogether: number;
  meetups: number;
  pokes: number;
  codeSessions: number;
}

export interface FeedbackTrace {
  at: number;
  signal: string;
  intent: BrainIntent | null;
  reward: number;
}

/** Compact, strictly numeric 1-day journal record (no free-form text, ~45 bytes/day). */
export interface JournalEntry {
  day: string; // YYYY-MM-DD (UTC+7)
  ac: number;
  code: number;
  meetups: number;
  pokes: number;
  snacks: number;
  topSlot: number; // 0..7 (3-hour bucket)
}

export type JournalEventKind = "ac" | "code" | "meetups" | "pokes" | "snacks";

export interface PopulationPrior {
  v: number;
  contributors: number;
  totalUpdates: number;
  w: Record<BrainIntent, number[]>;
  computedAt: number;
}

export interface BrainState {
  v: number;
  createdAt: number;
  updatedAt: number;
  lastDecayAt: number;
  totalUpdates: number;
  totalDecisions: number;
  avgReward: number;
  /** Centered baseline EMA used for advantage normalization (prevents positive drift). */
  baseline: number;
  /** Adaptive idle interval multiplier (0.70 = livelier, 1.85 = calmer). */
  pacing: number;
  /** Posterior mean weights per intent (9 x 20). */
  w: Record<BrainIntent, number[]>;
  /** Posterior diagonal precisions per intent (9 x 20). */
  p: Record<BrainIntent, number[]>;
  /** Beta-Bernoulli [alpha, beta] sub-bandit preferences per concrete move. */
  movePrefs: Record<LearnableMoveId, [number, number]>;
  /** Preferred viewport landing zone affinities learned from gentle drag-drops. */
  zonePrefs: Record<SpatialZone, number>;
  /** Circadian habit affinity: 8 time slots x 9 intents. */
  habits: number[][];
  /** Decayed student activity level per 3-hour slot (length 8). */
  hourActivity: number[];
  /** Last 6 chosen intents (newest last) for diversity & curiosity. */
  recentIntents: BrainIntent[];
  /** Slow-moving personality traits (0..1). */
  traits: PersonalityTraits;
  /** Companion milestones. */
  stats: BrainStats;
  /** Milestone keys already celebrated (e.g. "d7", "ac10", "m5"). */
  celebrated: string[];
  /** Last 14 days of compact numeric daily activity for Mochi's 1-line journal. */
  journal: JournalEntry[];
  /** Last 6 feedback traces for staff debug inspection. */
  recentFeedback: FeedbackTrace[];
}

export interface BrainContextInput {
  routeKind: RouteKind;
  hour: number; // 0..23.99
  energy: number; // 0..100
  phase: BrainPhase;
  focusHeat: number; // 0..1 (decayed typing/click activity)
  idleSec: number; // seconds since last input
  hasPeers: boolean;
  recentOutcome: BrainOutcome;
  aiEligible: boolean;
  isFirstTick?: boolean;
  /** Consecutive WA / failed-run count since last AC (0..20). */
  waStreak?: number;
  /** True on Saturday / Sunday (VN UTC+7). */
  isWeekend?: boolean;
  /** True when today is in the student's `attendanceWeekdays`. */
  isClassDay?: boolean;
}

export interface IntentScoreBreakdown {
  intent: BrainIntent;
  prior: number;
  pop: number;
  learned: number;
  habit: number;
  diversity: number;
  total: number;
}

export interface BrainDecision {
  intent: BrainIntent;
  moveId?: LearnableMoveId | null;
  scores: IntentScoreBreakdown[];
  contextVec: number[];
  hourSlot: number;
  at: number;
  routeKind: RouteKind;
}

export type PersonalityMaturity = "new" | "forming" | "distinct";

export interface PersonalityBar {
  key: TraitKey;
  label: string;
  value: number; // 0..100 integer
}

export interface PersonalityProfile {
  maturity: PersonalityMaturity;
  maturityLabel: string;
  title: string;
  subtitle: string;
  peakSlot: number | null;
  peakSlotLabel: string;
  bars: PersonalityBar[];
  promptSummary: string;
}

export interface MascotBrainSnapshot {
  profile: PersonalityProfile;
  stats: BrainStats;
  totalUpdates: number;
  totalDecisions: number;
  avgReward: number;
  pacing: number;
  preferredZone: SpatialZone | null;
  preferredZoneLabel: string;
  favoriteMove: LearnableMoveId | null;
  hasPopulationPrior: boolean;
  populationContributors: number;
  updatedAt: number;
  syncedAt: number | null;
  lastDecision: {
    intent: BrainIntent;
    label: string;
    moveId?: LearnableMoveId | null;
    at: number;
    scores: IntentScoreBreakdown[];
  } | null;
  journal: Array<{ day: string; label: string; text: string }>;
  recentFeedback: FeedbackTrace[];
}

export type RewardSignal =
  | "poke"
  | "poke_nap"
  | "double_click"
  | "hover_long"
  | "drag_gentle"
  | "drag_shake"
  | "return_home_quick"
  | "return_home_normal"
  | "mode_to_calm"
  | "mode_to_active"
  | "stayed_peacefully"
  | "ignored_noisy"
  | "ac_after_action"
  | "typed_over_noisy"
  | "ai_spoken_kept";

export const REWARD_VALUES: Record<RewardSignal, number> = {
  poke: 0.9,
  poke_nap: -0.35,
  double_click: 1.15,
  hover_long: 0.32,
  drag_gentle: 0.35,
  drag_shake: -0.85,
  return_home_quick: -1.45,
  return_home_normal: -0.25,
  mode_to_calm: -1.8,
  mode_to_active: 0.85,
  stayed_peacefully: 0.14,
  ignored_noisy: -0.18,
  ac_after_action: 0.7,
  typed_over_noisy: -0.45,
  ai_spoken_kept: 0.25,
};

const PRIOR_PRECISION = 2.0;
const MAX_PRECISION = 60.0;
const NOISE_BETA = 1.6;
const DAILY_FORGET_RATE = 0.985; // ~10% forgetting per week so schedule shifts adapt smoothly
const DAILY_ACTIVITY_DECAY = 0.92; // lets a 2-week morning->night shift overtake old slot cleanly
const MS_PER_DAY = 86_400_000;
const CREDIT_WINDOW_MS = 50_000;
const CREDIT_HALF_LIFE_SEC = 28;
const MOVE_PRIOR_AB = 2.0;
const MOVE_MAX_TOTAL = 36.0;
const MIN_PACING = 0.7;
const MAX_PACING = 1.85;

export const SLOT_LABELS: readonly string[] = [
  "Đêm khuya (0h–3h)",
  "Rạng sáng (3h–6h)",
  "Buổi sáng (6h–9h)",
  "Cuối sáng (9h–12h)",
  "Đầu chiều (12h–15h)",
  "Cuối chiều (15h–18h)",
  "Buổi tối (18h–21h)",
  "Khuya (21h–24h)",
];

const TRAIT_META: ReadonlyArray<{ key: TraitKey; label: string }> = [
  { key: "studious", label: "Chăm học" },
  { key: "social", label: "Hướng ngoại" },
  { key: "playful", label: "Tinh nghịch" },
  { key: "chill", label: "Chill / Thư giãn" },
  { key: "chatty", label: "Thích tám" },
];

interface SkinPrior {
  traits: Partial<PersonalityTraits>; // delta around 0.5
  nightBonus?: number;
  intentBias?: Partial<Record<BrainIntent, number>>;
}

/** Subtle starting priors per skin; user behavior dominates ~80% after 1-2 weeks. */
const SKIN_PRIORS: Record<string, SkinPrior> = {
  classic: { traits: {} },
  coder: {
    traits: { studious: 0.08, playful: -0.04 },
    intentBias: { study_code: 0.14 },
  },
  cyber: {
    traits: { studious: 0.07, chatty: 0.06 },
    intentBias: { study_code: 0.1, ai_comment: 0.08 },
  },
  wizard: {
    traits: { studious: 0.06, chatty: 0.07 },
    nightBonus: 0.08,
    intentBias: { ai_comment: 0.08, peek_frame: 0.06 },
  },
  midnight: {
    traits: { chill: 0.08, studious: 0.04 },
    nightBonus: 0.14,
    intentBias: { sit_sill: 0.1, rest: 0.08 },
  },
  matcha: {
    traits: { chill: 0.08, studious: 0.05, chatty: -0.04 },
    intentBias: { rest: 0.1, sit_sill: 0.08 },
  },
  sakura: {
    traits: { social: 0.07, chill: 0.06 },
    intentBias: { meetup: 0.1, stroll: 0.06 },
  },
  neko: {
    traits: { playful: 0.08, chill: 0.05 },
    intentBias: { play: 0.1, rest: 0.08 },
  },
  ghost: {
    traits: { playful: 0.08, social: 0.03 },
    nightBonus: 0.1,
    intentBias: { peek_frame: 0.14, play: 0.08 },
  },
  citrus: {
    traits: { playful: 0.08, social: 0.08 },
    intentBias: { play: 0.12, meetup: 0.08 },
  },
  astro: {
    traits: { chatty: 0.07, playful: 0.07 },
    intentBias: { stroll: 0.12, play: 0.08 },
  },
  knight: {
    traits: { social: 0.07, studious: 0.07 },
    intentBias: { meetup: 0.08, study_code: 0.08 },
  },
};

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function round4(v: number): number {
  return Math.round(v * 10_000) / 10_000;
}

export function vnDayKey(nowMs: number = Date.now()): string {
  return new Date(nowMs + 7 * 3_600_000).toISOString().slice(0, 10);
}

/** Returns ISO weekday in VN UTC+7: 1=Mon .. 7=Sun. */
export function vnIsoWeekday(nowMs: number = Date.now()): number {
  const d = new Date(nowMs + 7 * 3_600_000).getUTCDay();
  return d === 0 ? 7 : d;
}

export function isVnWeekend(nowMs: number = Date.now()): boolean {
  const wd = vnIsoWeekday(nowMs);
  return wd === 6 || wd === 7;
}

export function hourToSlot(hour: number): number {
  const h = ((Number.isFinite(hour) ? hour : 12) % 24 + 24) % 24;
  return Math.floor(h / 3) % HABIT_SLOTS;
}

export function classifyRoute(pathname: string): RouteKind {
  const p = (pathname || "/").toLowerCase();
  if (p.startsWith("/code-lab") || p.startsWith("/problems/")) return "coding";
  if (p.startsWith("/leaderboard") || p.startsWith("/achievements") || p.startsWith("/chat") || p.startsWith("/friends") || p.startsWith("/meeting")) {
    return "social";
  }
  if (p === "/" || p.startsWith("/dashboard")) return "dashboard";
  if (
    p.startsWith("/lessons") ||
    p.startsWith("/courses") ||
    p.startsWith("/materials") ||
    p.startsWith("/videos") ||
    p.startsWith("/checklist") ||
    p.startsWith("/roadmap")
  ) {
    return "reading";
  }
  return "other";
}

export function classifyViewportZone(x: number, y: number, vw: number, vh: number): SpatialZone {
  const safeW = Math.max(1, vw);
  const safeH = Math.max(1, vh);
  const ry = y / safeH;
  const rx = x / safeW;
  if (ry <= 0.3) return "top";
  if (ry >= 0.62) return "bottom";
  return rx < 0.48 ? "left" : "right";
}

function emptyWeights(fill: number): Record<BrainIntent, number[]> {
  const rec = {} as Record<BrainIntent, number[]>;
  for (const intent of BRAIN_INTENTS) {
    rec[intent] = new Array<number>(BRAIN_DIM).fill(fill);
  }
  return rec;
}

function emptyMovePrefs(): Record<LearnableMoveId, [number, number]> {
  const rec = {} as Record<LearnableMoveId, [number, number]>;
  for (const m of LEARNABLE_MOVES) {
    rec[m] = [MOVE_PRIOR_AB, MOVE_PRIOR_AB];
  }
  return rec;
}

function emptyZonePrefs(): Record<SpatialZone, number> {
  return { top: 0, left: 0, right: 0, bottom: 0 };
}

function emptyHabits(): number[][] {
  return Array.from({ length: HABIT_SLOTS }, () => new Array<number>(BRAIN_INTENTS.length).fill(0));
}

function initialTraitsForSkin(skinId?: string): PersonalityTraits {
  const prior = (skinId && SKIN_PRIORS[skinId]?.traits) || {};
  return {
    studious: round4(clamp(0.5 + (prior.studious ?? 0), 0.15, 0.85)),
    social: round4(clamp(0.5 + (prior.social ?? 0), 0.15, 0.85)),
    playful: round4(clamp(0.5 + (prior.playful ?? 0), 0.15, 0.85)),
    chill: round4(clamp(0.5 + (prior.chill ?? 0), 0.15, 0.85)),
    chatty: round4(clamp(0.5 + (prior.chatty ?? 0), 0.15, 0.85)),
  };
}

export function createBrainState(skinId?: string, nowMs: number = Date.now()): BrainState {
  const day = vnDayKey(nowMs);
  return {
    v: BRAIN_VERSION,
    createdAt: nowMs,
    updatedAt: nowMs,
    lastDecayAt: nowMs,
    totalUpdates: 0,
    totalDecisions: 0,
    avgReward: 0,
    baseline: 0,
    pacing: 1.0,
    w: emptyWeights(0),
    p: emptyWeights(PRIOR_PRECISION),
    movePrefs: emptyMovePrefs(),
    zonePrefs: emptyZonePrefs(),
    habits: emptyHabits(),
    hourActivity: new Array<number>(HABIT_SLOTS).fill(0),
    recentIntents: [],
    traits: initialTraitsForSkin(skinId),
    stats: {
      firstSeenDay: day,
      lastSeenDay: day,
      daysTogether: 1,
      acTogether: 0,
      meetups: 0,
      pokes: 0,
      codeSessions: 0,
    },
    celebrated: [],
    journal: [],
    recentFeedback: [],
  };
}

/**
 * Validates & clamps an untrusted persisted brain object (localStorage or API).
 * Gracefully migrates v1 brains (14-dim) into v2 (20-dim) while preserving traits, stats, and habits.
 */
export function sanitizeBrainState(raw: unknown, skinId?: string, nowMs: number = Date.now()): BrainState | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  if (obj.v !== 1 && obj.v !== BRAIN_VERSION) return null;

  const base = createBrainState(skinId, nowMs);
  const num = (v: unknown, fallback: number, lo: number, hi: number) =>
    typeof v === "number" && Number.isFinite(v) ? clamp(v, lo, hi) : fallback;
  const int = (v: unknown, fallback: number, lo: number, hi: number) => Math.round(num(v, fallback, lo, hi));
  const dayStr = (v: unknown, fallback: string) =>
    typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : fallback;

  base.createdAt = int(obj.createdAt, nowMs, 1_500_000_000_000, nowMs + 86_400_000);
  base.updatedAt = int(obj.updatedAt, base.createdAt, base.createdAt, nowMs + 86_400_000);
  base.lastDecayAt = int(obj.lastDecayAt, base.updatedAt, base.createdAt, nowMs + 86_400_000);
  base.totalUpdates = int(obj.totalUpdates, 0, 0, 10_000_000);
  base.totalDecisions = int(obj.totalDecisions, 0, 0, 10_000_000);
  base.avgReward = round4(num(obj.avgReward, 0, -3, 3));
  base.baseline = round4(num(obj.baseline, 0, -0.5, 0.5));
  base.pacing = round4(num(obj.pacing, 1.0, MIN_PACING, MAX_PACING));

  const rawW = obj.w && typeof obj.w === "object" ? (obj.w as Record<string, unknown>) : null;
  const rawP = obj.p && typeof obj.p === "object" ? (obj.p as Record<string, unknown>) : null;
  for (const intent of BRAIN_INTENTS) {
    const arrW = rawW && Array.isArray(rawW[intent]) ? (rawW[intent] as unknown[]) : null;
    const arrP = rawP && Array.isArray(rawP[intent]) ? (rawP[intent] as unknown[]) : null;
    for (let i = 0; i < BRAIN_DIM; i++) {
      if (arrW && i < arrW.length) base.w[intent][i] = round4(num(arrW[i], 0, -2.2, 2.2));
      if (arrP && i < arrP.length) base.p[intent][i] = round4(num(arrP[i], PRIOR_PRECISION, 0.25, MAX_PRECISION));
    }
  }

  if (obj.movePrefs && typeof obj.movePrefs === "object") {
    const mp = obj.movePrefs as Record<string, unknown>;
    for (const m of LEARNABLE_MOVES) {
      const pair = Array.isArray(mp[m]) ? (mp[m] as unknown[]) : null;
      if (pair && pair.length >= 2) {
        base.movePrefs[m] = [round4(num(pair[0], MOVE_PRIOR_AB, 0.5, MOVE_MAX_TOTAL)), round4(num(pair[1], MOVE_PRIOR_AB, 0.5, MOVE_MAX_TOTAL))];
      }
    }
  }

  if (obj.zonePrefs && typeof obj.zonePrefs === "object") {
    const zp = obj.zonePrefs as Record<string, unknown>;
    for (const z of SPATIAL_ZONES) {
      base.zonePrefs[z] = round4(num(zp[z], 0, -1, 2));
    }
  }

  if (Array.isArray(obj.habits)) {
    for (let s = 0; s < HABIT_SLOTS; s++) {
      const row = Array.isArray(obj.habits[s]) ? (obj.habits[s] as unknown[]) : null;
      if (!row) continue;
      for (let a = 0; a < BRAIN_INTENTS.length; a++) {
        base.habits[s][a] = round4(num(row[a], 0, -1.5, 2.0));
      }
    }
  }

  if (Array.isArray(obj.hourActivity)) {
    for (let s = 0; s < HABIT_SLOTS; s++) {
      base.hourActivity[s] = round4(num(obj.hourActivity[s], 0, 0, 500));
    }
  }

  const intentSet = new Set<string>(BRAIN_INTENTS);
  if (Array.isArray(obj.recentIntents)) {
    base.recentIntents = obj.recentIntents
      .filter((x): x is BrainIntent => typeof x === "string" && intentSet.has(x))
      .slice(-6);
  }

  if (obj.traits && typeof obj.traits === "object") {
    const tr = obj.traits as Record<string, unknown>;
    for (const { key } of TRAIT_META) {
      base.traits[key] = round4(num(tr[key], base.traits[key], 0, 1));
    }
  }

  if (obj.stats && typeof obj.stats === "object") {
    const st = obj.stats as Record<string, unknown>;
    base.stats.firstSeenDay = dayStr(st.firstSeenDay, base.stats.firstSeenDay);
    base.stats.lastSeenDay = dayStr(st.lastSeenDay, base.stats.lastSeenDay);
    if (base.stats.lastSeenDay < base.stats.firstSeenDay) {
      base.stats.lastSeenDay = base.stats.firstSeenDay;
    }
    base.stats.daysTogether = int(st.daysTogether, 1, 1, 100_000);
    base.stats.acTogether = int(st.acTogether, 0, 0, 1_000_000);
    base.stats.meetups = int(st.meetups, 0, 0, 1_000_000);
    base.stats.pokes = int(st.pokes, 0, 0, 1_000_000);
    base.stats.codeSessions = int(st.codeSessions, 0, 0, 1_000_000);
  }

  if (Array.isArray(obj.celebrated)) {
    base.celebrated = [...new Set(obj.celebrated.filter((x): x is string => typeof x === "string" && /^[a-z]{1,4}\d{1,5}$/.test(x)))].slice(-24);
  }

  if (Array.isArray(obj.journal)) {
    const byDay = new Map<string, JournalEntry>();
    for (const item of obj.journal) {
      if (!item || typeof item !== "object" || Array.isArray(item)) continue;
      const j = item as Record<string, unknown>;
      if (typeof j.day !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(j.day)) continue;
      byDay.set(j.day, {
        day: j.day,
        ac: int(j.ac, 0, 0, 500),
        code: int(j.code, 0, 0, 500),
        meetups: int(j.meetups, 0, 0, 200),
        pokes: int(j.pokes, 0, 0, 500),
        snacks: int(j.snacks, 0, 0, 200),
        topSlot: int(j.topSlot, 6, 0, HABIT_SLOTS - 1),
      });
    }
    base.journal = [...byDay.values()].sort((a, b) => a.day.localeCompare(b.day)).slice(-14);
  }

  if (Array.isArray(obj.recentFeedback)) {
    base.recentFeedback = obj.recentFeedback
      .slice(-6)
      .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object"))
      .map((item) => ({
        at: int(item.at, nowMs, 1_500_000_000_000, nowMs + 86_400_000),
        signal: typeof item.signal === "string" ? item.signal.slice(0, 32) : "unknown",
        intent: typeof item.intent === "string" && intentSet.has(item.intent) ? (item.intent as BrainIntent) : null,
        reward: round4(num(item.reward, 0, -3, 3)),
      }));
  }

  return base;
}

export function sanitizePopulationPrior(raw: unknown): PopulationPrior | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  if (obj.v !== BRAIN_VERSION) return null;
  const contributors = typeof obj.contributors === "number" && Number.isFinite(obj.contributors) ? Math.round(obj.contributors) : 0;
  if (contributors < 3) return null;
  const rawW = obj.w && typeof obj.w === "object" ? (obj.w as Record<string, unknown>) : null;
  if (!rawW) return null;
  const w = {} as Record<BrainIntent, number[]>;
  for (const intent of BRAIN_INTENTS) {
    const arr = Array.isArray(rawW[intent]) ? (rawW[intent] as unknown[]) : [];
    w[intent] = Array.from({ length: BRAIN_DIM }, (_, i) => {
      const v = arr[i];
      return typeof v === "number" && Number.isFinite(v) ? round4(clamp(v, -1.5, 1.5)) : 0;
    });
  }
  return {
    v: BRAIN_VERSION,
    contributors,
    totalUpdates: typeof obj.totalUpdates === "number" && Number.isFinite(obj.totalUpdates) ? Math.round(obj.totalUpdates) : 0,
    w,
    computedAt: typeof obj.computedAt === "number" && Number.isFinite(obj.computedAt) ? Math.round(obj.computedAt) : Date.now(),
  };
}

/** Merges local & server brain snapshots safely without losing companion milestones. */
export function mergeBrainStates(local: BrainState, remote: BrainState | null): BrainState {
  if (!remote) return local;
  const pickRemote =
    remote.totalUpdates > local.totalUpdates ||
    (remote.totalUpdates === local.totalUpdates && remote.updatedAt > local.updatedAt);
  const primary = pickRemote ? remote : local;
  const secondary = pickRemote ? local : remote;
  const merged = JSON.parse(JSON.stringify(primary)) as BrainState;
  merged.createdAt = Math.min(primary.createdAt, secondary.createdAt);
  merged.updatedAt = Math.max(primary.updatedAt, secondary.updatedAt);
  merged.stats.firstSeenDay =
    primary.stats.firstSeenDay <= secondary.stats.firstSeenDay ? primary.stats.firstSeenDay : secondary.stats.firstSeenDay;
  merged.stats.lastSeenDay =
    primary.stats.lastSeenDay >= secondary.stats.lastSeenDay ? primary.stats.lastSeenDay : secondary.stats.lastSeenDay;
  merged.stats.daysTogether = Math.max(primary.stats.daysTogether, secondary.stats.daysTogether);
  merged.stats.acTogether = Math.max(primary.stats.acTogether, secondary.stats.acTogether);
  merged.stats.meetups = Math.max(primary.stats.meetups, secondary.stats.meetups);
  merged.stats.pokes = Math.max(primary.stats.pokes, secondary.stats.pokes);
  merged.stats.codeSessions = Math.max(primary.stats.codeSessions, secondary.stats.codeSessions);
  merged.celebrated = [...new Set([...primary.celebrated, ...secondary.celebrated])].slice(-24);
  const jMap = new Map<string, JournalEntry>();
  for (const e of [...secondary.journal, ...primary.journal]) {
    const prev = jMap.get(e.day);
    if (!prev) {
      jMap.set(e.day, { ...e });
    } else {
      jMap.set(e.day, {
        day: e.day,
        ac: Math.max(prev.ac, e.ac),
        code: Math.max(prev.code, e.code),
        meetups: Math.max(prev.meetups, e.meetups),
        pokes: Math.max(prev.pokes, e.pokes),
        snacks: Math.max(prev.snacks, e.snacks),
        topSlot: e.topSlot,
      });
    }
  }
  merged.journal = [...jMap.values()].sort((a, b) => a.day.localeCompare(b.day)).slice(-14);
  for (let s = 0; s < HABIT_SLOTS; s++) {
    merged.hourActivity[s] = round4(Math.max(primary.hourActivity[s], secondary.hourActivity[s]));
  }
  return merged;
}

/** Applies lazy daily forgetting decay so old routines fade smoothly (~10%/week). */
export function applyDailyDecay(brain: BrainState, nowMs: number = Date.now()): boolean {
  const elapsedDays = (nowMs - brain.lastDecayAt) / MS_PER_DAY;
  if (elapsedDays < 1) return false;
  const days = Math.min(90, Math.floor(elapsedDays));
  const wDecay = Math.pow(DAILY_FORGET_RATE, days);
  const actDecay = Math.pow(DAILY_ACTIVITY_DECAY, days);

  for (const intent of BRAIN_INTENTS) {
    const w = brain.w[intent];
    const p = brain.p[intent];
    for (let i = 0; i < BRAIN_DIM; i++) {
      w[i] = round4(w[i] * wDecay);
      p[i] = round4(PRIOR_PRECISION + (p[i] - PRIOR_PRECISION) * wDecay);
    }
  }
  for (const m of LEARNABLE_MOVES) {
    const [a, b] = brain.movePrefs[m];
    brain.movePrefs[m] = [
      round4(MOVE_PRIOR_AB + (a - MOVE_PRIOR_AB) * wDecay),
      round4(MOVE_PRIOR_AB + (b - MOVE_PRIOR_AB) * wDecay),
    ];
  }
  for (const z of SPATIAL_ZONES) {
    brain.zonePrefs[z] = round4(brain.zonePrefs[z] * Math.pow(0.992, days));
  }
  brain.pacing = round4(1.0 + (brain.pacing - 1.0) * Math.pow(0.985, days));
  brain.baseline = round4(brain.baseline * wDecay);

  for (let s = 0; s < HABIT_SLOTS; s++) {
    brain.hourActivity[s] = round4(brain.hourActivity[s] * actDecay);
    for (let a = 0; a < BRAIN_INTENTS.length; a++) {
      brain.habits[s][a] = round4(brain.habits[s][a] * actDecay);
    }
  }
  brain.lastDecayAt = brain.lastDecayAt + days * MS_PER_DAY;
  return true;
}

/** Records that the user was active today (updates daysTogether once per VN calendar day). */
export function recordActiveDay(brain: BrainState, hour: number, nowMs: number = Date.now()): boolean {
  applyDailyDecay(brain, nowMs);
  const day = vnDayKey(nowMs);
  const slot = hourToSlot(hour);
  let changed = false;
  if (day > brain.stats.lastSeenDay) {
    brain.stats.daysTogether += 1;
    brain.stats.lastSeenDay = day;
    changed = true;
  }
  brain.hourActivity[slot] = round4(Math.min(500, brain.hourActivity[slot] + 0.35));
  return changed;
}

/** Builds the 20-dimensional bounded feature vector (including cross-features). */
export function encodeContext(ctx: BrainContextInput): number[] {
  const hour = ((Number.isFinite(ctx.hour) ? ctx.hour : 12) % 24 + 24) % 24;
  const angle = (2 * Math.PI * hour) / 24;
  const isCoding = ctx.routeKind === "coding" ? 1 : 0;
  const energyNorm = (clamp(ctx.energy, 0, 100) / 100) * 2 - 1;
  const phaseVal = ctx.phase === "outside" ? 1 : ctx.phase === "sill" ? 0.35 : -0.5;
  const focus = clamp(ctx.focusHeat, 0, 1);
  const idle = clamp(ctx.idleSec / 60, 0, 1);
  const outcome = ctx.recentOutcome === "ac" ? 1 : ctx.recentOutcome === "wa" ? -1 : 0;
  const lateNight = hour >= 22 || hour < 6 ? 1 : 0;
  const waStreakNorm = clamp((ctx.waStreak ?? 0) / 4, 0, 1);
  const weekend = ctx.isWeekend ? 1 : 0;
  const classDay = ctx.isClassDay ? 1 : 0;

  return [
    1,
    isCoding,
    ctx.routeKind === "reading" ? 1 : 0,
    ctx.routeKind === "social" ? 1 : 0,
    ctx.routeKind === "dashboard" ? 1 : 0,
    Math.sin(angle),
    Math.cos(angle),
    energyNorm,
    phaseVal,
    focus,
    idle,
    ctx.hasPeers ? 1 : 0,
    outcome,
    lateNight,
    waStreakNorm,
    weekend,
    classDay,
    isCoding * focus,
    isCoding * waStreakNorm,
    isCoding * lateNight,
  ];
}

/** Calm, friendly cold-start prior matching Mochi's baseline behavior + gentle skin flavor. */
function computePrior(intent: BrainIntent, ctx: BrainContextInput, skinId?: string): number {
  const skin = skinId ? SKIN_PRIORS[skinId] : undefined;
  const night = ctx.hour >= 22 || ctx.hour < 6;
  const lowEnergy = ctx.energy < 42;
  const highEnergy = ctx.energy >= 68;
  const waStreak = ctx.waStreak ?? 0;
  let score = 0;

  switch (intent) {
    case "stay_inside":
      score = ctx.phase === "inside" ? (ctx.isFirstTick ? -0.45 : 0.04) : -0.46;
      if (lowEnergy) score += 0.28;
      if (ctx.focusHeat > 0.65) score += 0.24;
      break;
    case "peek_frame":
      score = ctx.phase === "inside" ? (ctx.isFirstTick ? 0.05 : 0.16) : -0.5;
      break;
    case "sit_sill":
      score = ctx.phase === "inside" ? 0.18 : ctx.phase === "sill" ? -0.18 : -0.35;
      if (night) score += 0.12;
      break;
    case "stroll":
      score = ctx.isFirstTick ? 0.42 : 0.34;
      if (ctx.routeKind === "social" || ctx.routeKind === "dashboard") score += 0.08;
      if (lowEnergy) score -= 0.22;
      break;
    case "study_code":
      score = ctx.routeKind === "coding" ? 0.52 : ctx.routeKind === "reading" ? 0.12 : -0.25;
      if (ctx.focusHeat > 0.4 && ctx.routeKind === "coding") score += 0.14;
      if (waStreak >= 1 && ctx.routeKind === "coding") score += Math.min(0.24, waStreak * 0.07);
      if (ctx.isClassDay && ctx.routeKind === "coding") score += 0.08;
      break;
    case "play":
      score = highEnergy ? 0.22 : 0.0;
      if (ctx.focusHeat > 0.5) score -= 0.32;
      if (waStreak >= 2) score -= 0.28; // don't goof off when the student is stuck on WA!
      if (ctx.recentOutcome === "ac") score += 0.26;
      if (ctx.isWeekend && ctx.focusHeat < 0.35) score += 0.1;
      if (lowEnergy) score -= 0.32;
      if (night) score -= 0.14;
      break;
    case "meetup":
      score = ctx.hasPeers ? (ctx.routeKind === "social" || ctx.routeKind === "dashboard" ? 0.34 : 0.16) : -2.0;
      if (lowEnergy) score -= 0.3;
      if (ctx.focusHeat > 0.6) score -= 0.22;
      if (waStreak >= 3) score -= 0.2;
      if (ctx.isWeekend) score += 0.08;
      break;
    case "ai_comment":
      score = ctx.aiEligible ? (ctx.routeKind === "coding" || ctx.routeKind === "reading" ? 0.2 : 0.05) : -2.0;
      if (waStreak >= 1 && ctx.aiEligible) score += Math.min(0.32, 0.12 + waStreak * 0.06);
      if (ctx.focusHeat > 0.55) score -= 0.28;
      break;
    case "rest":
      score = lowEnergy ? 0.48 : highEnergy ? -0.24 : 0.04;
      if (night) score += 0.26 - (skin?.nightBonus ?? 0);
      if (ctx.isFirstTick && !lowEnergy) score -= 0.4;
      break;
  }

  if (skin?.intentBias?.[intent]) {
    score += skin.intentBias[intent]!;
  }
  return score;
}

function sampleStandardNormal(rng: () => number): number {
  const u1 = Math.max(1e-7, rng());
  const u2 = rng();
  return Math.sqrt(-2.0 * Math.log(u1)) * Math.cos(2.0 * Math.PI * u2);
}

/**
 * Selects the next high-level intent using diagonal Bayesian Linear Thompson Sampling,
 * optionally warm-started by an anonymous precision-weighted class population prior.
 */
export function selectBrainIntent(
  brain: BrainState,
  ctx: BrainContextInput,
  skinId?: string,
  opts: {
    eligible?: readonly BrainIntent[];
    nowMs?: number;
    rng?: () => number;
    greedy?: boolean;
    populationPrior?: PopulationPrior | null;
  } = {},
): BrainDecision {
  const nowMs = opts.nowMs ?? Date.now();
  const rng = opts.rng ?? Math.random;
  applyDailyDecay(brain, nowMs);

  const eligible = (opts.eligible && opts.eligible.length > 0 ? opts.eligible : BRAIN_INTENTS).filter((intent) => {
    if (intent === "meetup" && !ctx.hasPeers) return false;
    if (intent === "ai_comment" && !ctx.aiEligible) return false;
    return true;
  });
  const pool: readonly BrainIntent[] = eligible.length > 0 ? eligible : ["stroll"];

  const x = encodeContext(ctx);
  const slot = hourToSlot(ctx.hour);
  // Exploration scale decays smoothly with experience but never drops below 0.22
  const alpha = opts.greedy ? 0 : Math.max(0.22, 0.5 / Math.sqrt(1 + brain.totalUpdates / 35));
  // Population prior weight starts at 0.30 for new students and fades smoothly as personal data accumulates
  const popWeight = opts.populationPrior ? 0.3 / (1 + brain.totalUpdates / 25) : 0;

  const recent = brain.recentIntents;
  const last1 = recent[recent.length - 1];
  const last2 = recent[recent.length - 2];

  const scores: IntentScoreBreakdown[] = [];
  let bestIntent: BrainIntent = pool[0];
  let bestTotal = Number.NEGATIVE_INFINITY;

  for (const intent of pool) {
    const aIdx = BRAIN_INTENTS.indexOf(intent);
    const w = brain.w[intent];
    const p = brain.p[intent];
    const prior = computePrior(intent, ctx, skinId);

    let pop = 0;
    if (popWeight > 0 && opts.populationPrior) {
      const pw = opts.populationPrior.w[intent];
      let dotPop = 0;
      for (let i = 0; i < BRAIN_DIM; i++) dotPop += (pw[i] ?? 0) * x[i];
      pop = clamp(dotPop, -1.0, 1.0) * popWeight;
    }

    let learnedRaw = 0;
    for (let i = 0; i < BRAIN_DIM; i++) {
      const xi = x[i];
      if (xi === 0) continue;
      let theta = w[i];
      if (alpha > 0) {
        const sigma = 1 / Math.sqrt(Math.max(0.25, p[i]));
        theta += alpha * sigma * sampleStandardNormal(rng);
      }
      learnedRaw += theta * xi;
    }
    const learned = clamp(learnedRaw, -1.8, 1.8);

    const habitVal = brain.habits[slot]?.[aIdx] ?? 0;
    const habit = clamp(habitVal * 0.22, -0.25, 0.35);

    let diversity = 0;
    if (intent === last1) diversity -= 0.68;
    else if (intent === last2) diversity -= 0.3;
    else if (recent.slice(-4).includes(intent)) diversity -= 0.12;
    else if (recent.length >= 4) diversity += 0.18;

    const total = prior + pop + learned + habit + diversity;
    scores.push({
      intent,
      prior: round4(prior),
      pop: round4(pop),
      learned: round4(learned),
      habit: round4(habit),
      diversity: round4(diversity),
      total: round4(total),
    });

    if (total > bestTotal) {
      bestTotal = total;
      bestIntent = intent;
    }
  }

  scores.sort((a, b) => b.total - a.total);

  // Soft epsilon-Boltzmann exploration floor (10%) over non-repeating candidates
  if (!opts.greedy && scores.length >= 2 && rng() < 0.1) {
    const alts = scores.filter((s) => s.intent !== bestIntent && s.intent !== last1);
    const pickPool = alts.length > 0 ? alts : scores.filter((s) => s.intent !== bestIntent);
    if (pickPool.length > 0) {
      const temp = 0.85;
      const maxS = pickPool[0].total;
      const weights = pickPool.map((s) => Math.exp((s.total - maxS) / temp));
      const sumW = weights.reduce((acc, v) => acc + v, 0);
      let r = rng() * sumW;
      for (let i = 0; i < pickPool.length; i++) {
        r -= weights[i];
        if (r <= 0) {
          bestIntent = pickPool[i].intent;
          break;
        }
      }
    }
  }

  brain.totalDecisions += 1;
  brain.recentIntents = [...recent.slice(-5), bestIntent];
  // Only count hourActivity when the user is actually present (not AFK idle > 55s)
  if (ctx.idleSec <= 55) {
    brain.hourActivity[slot] = round4(Math.min(500, brain.hourActivity[slot] + 0.18));
  }
  brain.updatedAt = nowMs;

  return {
    intent: bestIntent,
    scores,
    contextVec: x,
    hourSlot: slot,
    at: nowMs,
    routeKind: ctx.routeKind,
  };
}

/** Tier-2 sub-bandit: picks a concrete move via Beta-Thompson approximation + repeat avoidance. */
export function pickPreferredMove(
  brain: BrainState,
  pool: readonly LearnableMoveId[],
  lastMove?: string | null,
  opts: { rng?: () => number; greedy?: boolean } = {},
): LearnableMoveId {
  const unique = [...new Set(pool)];
  if (unique.length === 0) return "walk";
  if (unique.length === 1) return unique[0];
  const rng = opts.rng ?? Math.random;
  let best = unique[0];
  let bestVal = Number.NEGATIVE_INFINITY;
  for (const m of unique) {
    const [a, b] = brain.movePrefs[m] ?? [MOVE_PRIOR_AB, MOVE_PRIOR_AB];
    const sum = a + b;
    const mean = a / sum;
    const std = Math.sqrt((a * b) / (sum * sum * (sum + 1)));
    let sample = opts.greedy ? mean : clamp(mean + std * sampleStandardNormal(rng), 0, 1);
    if (m === lastMove) sample -= 0.28;
    if (sample > bestVal) {
      bestVal = sample;
      best = m;
    }
  }
  return best;
}

/** Updates spatial landing zone affinity when the user gently drags & drops Mochi. */
export function recordZoneDrop(brain: BrainState, zone: SpatialZone, nowMs: number = Date.now()) {
  for (const z of SPATIAL_ZONES) {
    brain.zonePrefs[z] = round4(clamp(brain.zonePrefs[z] + (z === zone ? 0.35 : -0.05), -1, 2));
  }
  brain.updatedAt = nowMs;
}

export function getPreferredZone(brain: BrainState): SpatialZone | null {
  let best: SpatialZone | null = null;
  let bestVal = 0.25; // minimum affinity threshold before biasing surface selection
  for (const z of SPATIAL_ZONES) {
    if (brain.zonePrefs[z] > bestVal) {
      bestVal = brain.zonePrefs[z];
      best = z;
    }
  }
  return best;
}

export function getFavoriteMove(brain: BrainState): LearnableMoveId | null {
  let best: LearnableMoveId | null = null;
  let bestMean = 0.56;
  for (const m of LEARNABLE_MOVES) {
    const [a, b] = brain.movePrefs[m];
    if (a + b < MOVE_PRIOR_AB * 2 + 1.2) continue;
    const mean = a / (a + b);
    if (mean > bestMean) {
      bestMean = mean;
      best = m;
    }
  }
  return best;
}

function nudgeTrait(traits: PersonalityTraits, key: TraitKey, delta: number) {
  traits[key] = round4(clamp(traits[key] + delta, 0.05, 0.95));
}

function updateTraitsAndPacing(brain: BrainState, signal: RewardSignal, intent: BrainIntent | null, weight: number) {
  const tr = brain.traits;
  const s = 0.018 * weight;

  if (signal === "poke" || signal === "double_click") {
    nudgeTrait(tr, "playful", s * (intent === "play" ? 1.7 : intent === "meetup" ? 0.25 : 0.7));
    nudgeTrait(tr, "social", s * (intent === "meetup" ? 1.8 : 0.22));
    if (intent === "study_code") nudgeTrait(tr, "studious", s * 1.1);
    if (intent === "ai_comment") nudgeTrait(tr, "chatty", s * 1.0);
    nudgeTrait(tr, "chill", -s * (intent === "play" ? 0.55 : 0.2));
    brain.pacing = round4(clamp(brain.pacing - (intent === "play" || intent === "meetup" ? 0.025 : 0.012) * weight, MIN_PACING, MAX_PACING));
  } else if (signal === "hover_long" || signal === "drag_gentle") {
    // Calm appreciation: gently boosts the active intent's own trait rather than inflating social/pacing
    if (intent === "study_code") nudgeTrait(tr, "studious", s * 0.75);
    else if (intent === "meetup") nudgeTrait(tr, "social", s * 0.9);
    else if (intent === "ai_comment") nudgeTrait(tr, "chatty", s * 0.65);
    else if (intent === "play") nudgeTrait(tr, "playful", s * 0.5);
    else nudgeTrait(tr, "chill", s * 0.55);
  } else if (signal === "drag_shake") {
    nudgeTrait(tr, "chill", s * 0.65);
    nudgeTrait(tr, "playful", -s * 0.55);
    brain.pacing = round4(clamp(brain.pacing + 0.03 * weight, MIN_PACING, MAX_PACING));
  } else if (signal === "mode_to_calm" || signal === "return_home_quick") {
    nudgeTrait(tr, "chill", s * 1.55);
    nudgeTrait(tr, "playful", -s * 0.95);
    if (intent === "ai_comment") nudgeTrait(tr, "chatty", -s * 1.25);
    if (intent === "meetup") nudgeTrait(tr, "social", -s * 1.0);
    brain.pacing = round4(clamp(brain.pacing + (signal === "mode_to_calm" ? 0.075 : 0.05) * weight, MIN_PACING, MAX_PACING));
  } else if (signal === "mode_to_active") {
    nudgeTrait(tr, "playful", s * 0.65);
    nudgeTrait(tr, "social", s * 0.5);
    nudgeTrait(tr, "chill", -s * 0.5);
    brain.pacing = round4(clamp(brain.pacing - 0.03 * weight, MIN_PACING, MAX_PACING));
  } else if (signal === "typed_over_noisy" || signal === "ignored_noisy") {
    nudgeTrait(tr, "studious", s * 0.65);
    nudgeTrait(tr, "playful", -s * 0.8);
    if (intent === "ai_comment") nudgeTrait(tr, "chatty", -s * 0.9);
    brain.pacing = round4(clamp(brain.pacing + (signal === "typed_over_noisy" ? 0.03 : 0.015) * weight, MIN_PACING, MAX_PACING));
  } else if (signal === "ac_after_action") {
    nudgeTrait(tr, "studious", s * 1.45);
    if (intent === "ai_comment") nudgeTrait(tr, "chatty", s * 0.45);
  } else if (signal === "ai_spoken_kept") {
    nudgeTrait(tr, "chatty", s * 0.75);
  } else if (signal === "stayed_peacefully" && intent) {
    if (intent === "study_code") nudgeTrait(tr, "studious", s * 0.45);
    else if (intent === "meetup") nudgeTrait(tr, "social", s * 0.55);
    else if (intent === "play") nudgeTrait(tr, "playful", s * 0.35);
    else if (intent === "rest" || intent === "sit_sill" || intent === "stay_inside") nudgeTrait(tr, "chill", s * 0.4);
    else if (intent === "ai_comment") nudgeTrait(tr, "chatty", s * 0.3);
  }

  // Smooth EMA mean-reversion toward 0.50 (half-life ~55 feedback ticks) so traits stay crisp
  // and well-separated instead of pinning flat at the 0.95/0.05 bounds after months of use.
  for (const { key } of TRAIT_META) {
    tr[key] = round4(tr[key] + (0.5 - tr[key]) * 0.014);
  }
}

/**
 * Updates the RL posterior using centered advantage (`r - 0.65 * baseline`),
 * Tier-2 move sub-bandit, circadian habit table, pacing, and personality traits.
 */
export function recordBrainFeedback(
  brain: BrainState,
  signal: RewardSignal,
  pending: BrainDecision | null,
  opts: {
    nowMs?: number;
    overrideReward?: number;
    directIntent?: BrainIntent;
    directCtx?: BrainContextInput;
    moveId?: LearnableMoveId | null;
  } = {},
): number {
  const nowMs = opts.nowMs ?? Date.now();
  applyDailyDecay(brain, nowMs);

  const rawReward = clamp(opts.overrideReward ?? REWARD_VALUES[signal], -2.5, 2.5);
  let targetIntent: BrainIntent | null = null;
  let targetVec: number[] | null = null;
  let targetSlot = hourToSlot(new Date(nowMs).getHours());
  let targetMove: LearnableMoveId | null = opts.moveId ?? null;
  let weight = 0;

  if (opts.directIntent && opts.directCtx) {
    targetIntent = opts.directIntent;
    targetVec = encodeContext(opts.directCtx);
    targetSlot = hourToSlot(opts.directCtx.hour);
    weight = 0.85;
  } else if (pending) {
    const ageMs = Math.max(0, nowMs - pending.at);
    if (ageMs <= CREDIT_WINDOW_MS) {
      targetIntent = pending.intent;
      targetVec = pending.contextVec;
      targetSlot = pending.hourSlot;
      if (!targetMove && pending.moveId && LEARNABLE_MOVE_SET.has(pending.moveId)) {
        targetMove = pending.moveId;
      }
      weight = Math.max(0.25, Math.exp(-(ageMs / 1000) / CREDIT_HALF_LIFE_SEC));
    }
  }

  if (targetIntent && targetVec && weight > 0) {
    // Centered advantage target prevents passive positive baseline drift
    const advantage = clamp(rawReward - brain.baseline * 0.65, -2.5, 2.5);
    const w = brain.w[targetIntent];
    const p = brain.p[targetIntent];
    const effBeta = NOISE_BETA * weight;

    let pred = 0;
    let varSum = 0;
    for (let i = 0; i < BRAIN_DIM; i++) {
      const xi = targetVec[i];
      if (xi === 0) continue;
      pred += w[i] * xi;
      varSum += (xi * xi) / Math.max(0.25, p[i]);
    }
    const err = advantage - pred;
    const denom = 1 / effBeta + varSum;
    for (let i = 0; i < BRAIN_DIM; i++) {
      const xi = targetVec[i];
      if (xi === 0) continue;
      const gain = (xi / Math.max(0.25, p[i])) / denom;
      w[i] = round4(clamp(w[i] + gain * err, -2.2, 2.2));
      p[i] = round4(Math.min(MAX_PRECISION, p[i] + effBeta * xi * xi));
    }

    // Update Tier-2 Beta-Bernoulli move sub-bandit
    if (targetMove && brain.movePrefs[targetMove]) {
      const success = clamp(0.5 + advantage * 0.28, 0.02, 0.98);
      let [a, b] = brain.movePrefs[targetMove];
      a += success * weight;
      b += (1 - success) * weight;
      const sum = a + b;
      if (sum > MOVE_MAX_TOTAL) {
        const scale = MOVE_MAX_TOTAL / sum;
        a *= scale;
        b *= scale;
      }
      brain.movePrefs[targetMove] = [round4(a), round4(b)];
    }

    // Update circadian habit affinity
    const aIdx = BRAIN_INTENTS.indexOf(targetIntent);
    if (aIdx >= 0 && brain.habits[targetSlot]) {
      brain.habits[targetSlot][aIdx] = round4(
        clamp(brain.habits[targetSlot][aIdx] + 0.09 * advantage * weight, -1.5, 2.0),
      );
    }

    brain.totalUpdates += 1;
    brain.avgReward = round4(brain.avgReward * 0.94 + rawReward * 0.06);
    brain.baseline = round4(clamp(brain.baseline * 0.92 + rawReward * 0.08, -0.35, 0.35));
  }

  updateTraitsAndPacing(brain, signal, targetIntent, Math.max(0.35, weight));

  brain.recentFeedback = [
    ...brain.recentFeedback.slice(-5),
    {
      at: nowMs,
      signal,
      intent: targetIntent,
      reward: round4(rawReward),
    },
  ];
  brain.updatedAt = nowMs;
  return rawReward;
}

const DAY_MILESTONES = [3, 7, 14, 30, 60, 100] as const;
const AC_MILESTONES = [5, 10, 25, 50, 100, 200] as const;
const MEETUP_MILESTONES = [5, 15, 30] as const;

/** Returns the highest uncelebrated milestone (marking skipped lower tiers celebrated too), or null. */
export function claimNewMilestone(brain: BrainState): { key: string; message: string } | null {
  const done = new Set(brain.celebrated);
  const checkTier = (
    tiers: readonly number[],
    prefix: string,
    value: number,
    formatMsg: (n: number) => string,
  ): { key: string; message: string } | null => {
    let highest: number | null = null;
    for (const n of tiers) {
      if (value >= n) highest = n;
    }
    if (highest === null) return null;
    const key = `${prefix}${highest}`;
    if (done.has(key)) return null;
    for (const n of tiers) {
      if (n <= highest) done.add(`${prefix}${n}`);
    }
    brain.celebrated = [...done].slice(-24);
    return { key, message: formatMsg(highest) };
  };

  return (
    checkTier(AC_MILESTONES, "ac", brain.stats.acTogether, (n) => `Yay! Mình với cậu đã cùng AC ${n} bài rồi đó!!`) ??
    checkTier(DAY_MILESTONES, "d", brain.stats.daysTogether, (n) => `Kỷ niệm ${n} ngày đồng hành cùng cậu nha~`) ??
    checkTier(MEETUP_MILESTONES, "m", brain.stats.meetups, (n) => `Bé đã có ${n} buổi đi chơi cùng bạn bè rồi nè~`)
  );
}

/** Increments one compact daily counter in Mochi's 14-day journal (VN UTC+7 calendar day). */
export function recordJournalEvent(
  brain: BrainState,
  kind: JournalEventKind,
  hour: number,
  nowMs: number = Date.now(),
  delta = 1,
) {
  const day = vnDayKey(nowMs);
  const slot = hourToSlot(hour);
  let entry = brain.journal.find((e) => e.day === day);
  if (!entry) {
    entry = { day, ac: 0, code: 0, meetups: 0, pokes: 0, snacks: 0, topSlot: slot };
    brain.journal = [...brain.journal, entry].sort((a, b) => a.day.localeCompare(b.day)).slice(-14);
  }
  entry[kind] = Math.min(500, entry[kind] + Math.max(1, Math.floor(delta)));
  entry.topSlot = slot;
  brain.updatedAt = nowMs;
}

const SLOT_SHORT_LABELS: readonly string[] = ["đêm khuya", "rạng sáng", "sáng sớm", "buổi sáng", "đầu chiều", "buổi chiều", "buổi tối", "khuya"];

/** Renders a charming deterministic 1-line Vietnamese journal entry (zero LLM cost). */
export function formatJournalEntry(entry: JournalEntry): { day: string; label: string; text: string } {
  const [, mm, dd] = entry.day.split("-");
  const label = `${dd}/${mm}`;
  const slotText = SLOT_SHORT_LABELS[entry.topSlot] ?? "hôm đó";
  const parts: string[] = [];
  if (entry.code > 0) parts.push(`ngồi code cùng cậu ${entry.code} phiên`);
  if (entry.ac > 0) parts.push(`ăn mừng AC ${entry.ac} bài`);
  if (entry.snacks > 0) parts.push(`măm ${entry.snacks} món ăn vặt ngon lành`);
  if (entry.meetups > 0) parts.push(`gặp bạn chơi ${entry.meetups} lần`);
  if (entry.pokes > 0) parts.push(`được cưng nựng ${entry.pokes} lần`);
  if (parts.length === 0) {
    return { day: entry.day, label, text: `Ghép đôi cùng cậu vào ${slotText}, ngắm web thật êm dịu.` };
  }
  const head = parts[0].charAt(0).toUpperCase() + parts[0].slice(1);
  if (parts.length === 1) return { day: entry.day, label, text: `${head} vào ${slotText}!` };
  const body = `${head}${parts.length > 2 ? `, ${parts.slice(1, -1).join(", ")}` : ""} và ${parts[parts.length - 1]}`;
  return { day: entry.day, label, text: `${body} (${slotText}).` };
}

export function findPeakActivitySlot(hourActivity: readonly number[]): number | null {
  let bestIdx = -1;
  let bestVal = 0;
  let total = 0;
  for (let i = 0; i < HABIT_SLOTS; i++) {
    const v = hourActivity[i] ?? 0;
    total += v;
    if (v > bestVal) {
      bestVal = v;
      bestIdx = i;
    }
  }
  if (total < 1.8 || bestIdx === -1) return null;
  return bestIdx;
}

/** Derives a charming, human-readable Vietnamese personality profile from the RL brain state. */
export function describePersonality(brain: BrainState): PersonalityProfile {
  const tr = brain.traits;
  const maturity: PersonalityMaturity =
    brain.totalUpdates < 8 ? "new" : brain.totalUpdates < 30 ? "forming" : "distinct";
  const maturityLabel =
    maturity === "new" ? "Đang làm quen" : maturity === "forming" ? "Đang hình thành" : "Rõ cá tính";

  const peakSlot = findPeakActivitySlot(brain.hourActivity);
  const peakSlotLabel = peakSlot !== null ? SLOT_LABELS[peakSlot] : "Chưa rõ nhịp học";
  const isNightOwl = peakSlot === 7 || peakSlot === 0;
  const isEarlyBird = peakSlot === 2 || peakSlot === 1;

  const sorted = [...TRAIT_META].sort((a, b) => tr[b.key] - tr[a.key]);
  const top = sorted[0].key;
  const low = sorted[sorted.length - 1].key;
  const spread = tr[top] - tr[low];

  let title = "Đang làm quen";
  let subtitle = `Mới đồng hành ${brain.stats.daysTogether} ngày · đang học thói quen của cậu`;

  if (maturity !== "new") {
    if (spread < 0.08) {
      title = isNightOwl ? "Cú đêm hài hòa" : isEarlyBird ? "Chim sớm năng động" : "Người bạn cân bằng";
    } else if (top === "studious") {
      title = isNightOwl ? "Cú đêm chăm code" : isEarlyBird ? "Chim sớm siêng năng" : "Mọt sách thầm lặng";
    } else if (top === "social") {
      title = isNightOwl ? "Cú đêm hướng ngoại" : "Bé hướng ngoại";
    } else if (top === "playful") {
      title = "Thánh tấu hài nhí";
    } else if (top === "chill") {
      title = isNightOwl ? "Mèo đêm thư giãn" : "Mèo ngủ gật chill";
    } else {
      title = "Bạn tám chuyện";
    }

    const routineHint =
      peakSlot !== null
        ? `Quen đồng hành vào ${peakSlotLabel.toLowerCase()}`
        : `Đã học qua ${brain.totalUpdates} tương tác cùng cậu`;
    const styleHint =
      top === "studious"
        ? "thích ngồi cạnh lúc code"
        : top === "social"
        ? "hay rủ bạn sang chơi"
        : top === "playful"
        ? "thích bày trò ló mặt & đu xà"
        : top === "chill"
        ? "thích yên tĩnh & ngắm cảnh"
        : "hay tò mò bình luận";
    subtitle = `${routineHint} · ${styleHint}`;
  }

  const bars: PersonalityBar[] = TRAIT_META.map(({ key, label }) => ({
    key,
    label,
    value: Math.round(clamp(tr[key], 0, 1) * 100),
  }));

  const promptSummary =
    maturity === "new"
      ? `Mới làm quen (${brain.stats.daysTogether} ngày).`
      : `Tính cách: ${title} (chăm học ${Math.round(tr.studious * 100)}%, hướng ngoại ${Math.round(tr.social * 100)}%, tinh nghịch ${Math.round(tr.playful * 100)}%, chill ${Math.round(tr.chill * 100)}%, thích tám ${Math.round(tr.chatty * 100)}%); đồng hành ${brain.stats.daysTogether} ngày, cùng AC ${brain.stats.acTogether} bài.`;

  return {
    maturity,
    maturityLabel,
    title,
    subtitle,
    peakSlot,
    peakSlotLabel,
    bars,
    promptSummary,
  };
}

export function buildBrainSnapshot(
  brain: BrainState,
  lastDecision: BrainDecision | null,
  syncedAt: number | null,
  populationPrior?: PopulationPrior | null,
): MascotBrainSnapshot {
  const prefZone = getPreferredZone(brain);
  return {
    profile: describePersonality(brain),
    stats: { ...brain.stats },
    totalUpdates: brain.totalUpdates,
    totalDecisions: brain.totalDecisions,
    avgReward: brain.avgReward,
    pacing: brain.pacing,
    preferredZone: prefZone,
    preferredZoneLabel: prefZone ? ZONE_LABELS[prefZone] : "Tự do",
    favoriteMove: getFavoriteMove(brain),
    hasPopulationPrior: Boolean(populationPrior),
    populationContributors: populationPrior?.contributors ?? 0,
    updatedAt: brain.updatedAt,
    syncedAt,
    lastDecision: lastDecision
      ? {
          intent: lastDecision.intent,
          label: BRAIN_INTENT_LABELS[lastDecision.intent],
          moveId: lastDecision.moveId ?? null,
          at: lastDecision.at,
          scores: lastDecision.scores.slice(0, 5),
        }
      : null,
    journal: [...brain.journal]
      .filter((e) => e.ac + e.code + e.meetups + e.pokes + e.snacks > 0)
      .reverse()
      .slice(0, 14)
      .map(formatJournalEntry),
    recentFeedback: [...brain.recentFeedback].reverse(),
  };
}

export function serializeBrain(brain: BrainState): string {
  return JSON.stringify(brain);
}
