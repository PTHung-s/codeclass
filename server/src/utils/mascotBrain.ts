/**
 * Server-side validation, v1->v2 migration, Bayesian precision-weighted population pooling,
 * anonymous cohort analytics, and prompt-injection-safe personality/empathy formatting
 * for Mochi's RL Brain v2 (stored as JSON in `users.mascot_brain`).
 *
 * Security invariants:
 *  - `formatPersonalityLineForPrompt` ONLY reads bounded numeric/boolean fields (no client strings).
 *  - `computePopulationPrior` enforces k-anonymity (requires >= 3 contributing users) and only
 *    aggregates numeric weight/precision matrices (no user IDs, no text, no code).
 */

export const BRAIN_VERSION = 2;
export const BRAIN_DIM = 20;
export const HABIT_SLOTS = 8;
export const MAX_BRAIN_JSON_BYTES = 16_384;
const PRIOR_PRECISION = 2.0;
const POOL_LAMBDA = 4.0;
const MIN_POOL_CONTRIBUTORS = 3;
const MIN_USER_UPDATES_FOR_POOL = 5;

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
const INTENT_SET = new Set<string>(BRAIN_INTENTS);

const LEARNABLE_MOVES = ["walk", "climb", "push", "peek", "hang", "dance", "fly", "code", "sit-rest"] as const;
type LearnableMoveId = (typeof LEARNABLE_MOVES)[number];

const SPATIAL_ZONES = ["top", "left", "right", "bottom"] as const;
type SpatialZone = (typeof SPATIAL_ZONES)[number];

const TRAIT_KEYS = ["studious", "social", "playful", "chill", "chatty"] as const;
type TraitKey = (typeof TRAIT_KEYS)[number];

const SLOT_LABELS: readonly string[] = [
  "đêm khuya (0h–3h)",
  "rạng sáng (3h–6h)",
  "buổi sáng (6h–9h)",
  "cuối sáng (9h–12h)",
  "đầu chiều (12h–15h)",
  "cuối chiều (15h–18h)",
  "buổi tối (18h–21h)",
  "khuya (21h–24h)",
];

export interface SanitizedBrain {
  v: 2;
  createdAt: number;
  updatedAt: number;
  lastDecayAt: number;
  totalUpdates: number;
  totalDecisions: number;
  avgReward: number;
  baseline: number;
  pacing: number;
  w: Record<BrainIntent, number[]>;
  p: Record<BrainIntent, number[]>;
  movePrefs: Record<LearnableMoveId, [number, number]>;
  zonePrefs: Record<SpatialZone, number>;
  habits: number[][];
  hourActivity: number[];
  recentIntents: BrainIntent[];
  traits: Record<TraitKey, number>;
  stats: {
    firstSeenDay: string;
    lastSeenDay: string;
    daysTogether: number;
    acTogether: number;
    meetups: number;
    pokes: number;
    codeSessions: number;
  };
  celebrated: string[];
  journal: Array<{
    day: string;
    ac: number;
    code: number;
    meetups: number;
    pokes: number;
    snacks: number;
    topSlot: number;
  }>;
  recentFeedback: Array<{
    at: number;
    signal: string;
    intent: BrainIntent | null;
    reward: number;
  }>;
}

export interface PopulationPrior {
  v: 2;
  contributors: number;
  totalUpdates: number;
  w: Record<BrainIntent, number[]>;
  computedAt: number;
}

export interface AnonymousCohortStats {
  totalBrains: number;
  contributors: number;
  totalUpdates: number;
  totalDecisions: number;
  avgReward: number;
  avgPacing: number;
  avgDaysTogether: number;
  totalAcTogether: number;
  archetypes: Record<string, number>;
  preferredZones: Record<SpatialZone, number>;
  signalCounts: Record<string, number>;
  hasPopulationPrior: boolean;
  computedAt: number;
}

const SIGNAL_RE = /^[a-z0-9_]{1,32}$/;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const MILESTONE_RE = /^[a-z]{1,4}\d{1,5}$/;

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function round4(v: number): number {
  return Math.round(v * 10_000) / 10_000;
}

function vnTodayKey(nowMs: number = Date.now()): string {
  return new Date(nowMs + 7 * 3_600_000).toISOString().slice(0, 10);
}

/** Validates, clamps, and migrates (v1->v2) an untrusted RL brain payload. */
export function sanitizeServerBrain(raw: unknown, nowMs: number = Date.now()): SanitizedBrain | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  let encodedLen = 0;
  try {
    encodedLen = Buffer.byteLength(JSON.stringify(raw), "utf8");
  } catch {
    return null;
  }
  if (encodedLen > MAX_BRAIN_JSON_BYTES * 2) return null;

  const obj = raw as Record<string, unknown>;
  if (obj.v !== 1 && obj.v !== BRAIN_VERSION) return null;

  const num = (v: unknown, fb: number, lo: number, hi: number) =>
    typeof v === "number" && Number.isFinite(v) ? clamp(v, lo, hi) : fb;
  const int = (v: unknown, fb: number, lo: number, hi: number) => Math.round(num(v, fb, lo, hi));
  const today = vnTodayKey(nowMs);
  const maxTs = nowMs + 86_400_000;
  const minTs = 1_500_000_000_000;

  const createdAt = int(obj.createdAt, nowMs, minTs, maxTs);
  const updatedAt = int(obj.updatedAt, createdAt, createdAt, maxTs);
  const lastDecayAt = int(obj.lastDecayAt, updatedAt, createdAt, maxTs);
  const totalUpdates = int(obj.totalUpdates, 0, 0, 10_000_000);
  const totalDecisions = int(obj.totalDecisions, 0, 0, 10_000_000);
  const avgReward = round4(num(obj.avgReward, 0, -3, 3));
  const baseline = round4(num(obj.baseline, 0, -0.5, 0.5));
  const pacing = round4(num(obj.pacing, 1.0, 0.7, 1.85));

  const rawW = obj.w && typeof obj.w === "object" ? (obj.w as Record<string, unknown>) : null;
  const rawP = obj.p && typeof obj.p === "object" ? (obj.p as Record<string, unknown>) : null;
  const w = {} as Record<BrainIntent, number[]>;
  const p = {} as Record<BrainIntent, number[]>;
  for (const intent of BRAIN_INTENTS) {
    const arrW = rawW && Array.isArray(rawW[intent]) ? (rawW[intent] as unknown[]) : [];
    const arrP = rawP && Array.isArray(rawP[intent]) ? (rawP[intent] as unknown[]) : [];
    w[intent] = Array.from({ length: BRAIN_DIM }, (_, i) => round4(num(arrW[i], 0, -2.2, 2.2)));
    p[intent] = Array.from({ length: BRAIN_DIM }, (_, i) => round4(num(arrP[i], PRIOR_PRECISION, 0.25, 60.0)));
  }

  const rawMp = obj.movePrefs && typeof obj.movePrefs === "object" ? (obj.movePrefs as Record<string, unknown>) : {};
  const movePrefs = {} as Record<LearnableMoveId, [number, number]>;
  for (const m of LEARNABLE_MOVES) {
    const pair = Array.isArray(rawMp[m]) ? (rawMp[m] as unknown[]) : [];
    movePrefs[m] = [round4(num(pair[0], 2.0, 0.5, 36.0)), round4(num(pair[1], 2.0, 0.5, 36.0))];
  }

  const rawZp = obj.zonePrefs && typeof obj.zonePrefs === "object" ? (obj.zonePrefs as Record<string, unknown>) : {};
  const zonePrefs: Record<SpatialZone, number> = {
    top: round4(num(rawZp.top, 0, -1, 2)),
    left: round4(num(rawZp.left, 0, -1, 2)),
    right: round4(num(rawZp.right, 0, -1, 2)),
    bottom: round4(num(rawZp.bottom, 0, -1, 2)),
  };

  const rawHabits = Array.isArray(obj.habits) ? (obj.habits as unknown[]) : [];
  const habits: number[][] = Array.from({ length: HABIT_SLOTS }, (_, s) => {
    const row = Array.isArray(rawHabits[s]) ? (rawHabits[s] as unknown[]) : [];
    return Array.from({ length: BRAIN_INTENTS.length }, (_, a) => round4(num(row[a], 0, -1.5, 2.0)));
  });

  const rawAct = Array.isArray(obj.hourActivity) ? (obj.hourActivity as unknown[]) : [];
  const hourActivity: number[] = Array.from({ length: HABIT_SLOTS }, (_, s) => round4(num(rawAct[s], 0, 0, 500)));

  const recentIntents: BrainIntent[] = Array.isArray(obj.recentIntents)
    ? obj.recentIntents.filter((x): x is BrainIntent => typeof x === "string" && INTENT_SET.has(x)).slice(-6)
    : [];

  const rawTraits = obj.traits && typeof obj.traits === "object" ? (obj.traits as Record<string, unknown>) : {};
  const traits = {} as Record<TraitKey, number>;
  for (const key of TRAIT_KEYS) {
    traits[key] = round4(num(rawTraits[key], 0.5, 0, 1));
  }

  const rawStats = obj.stats && typeof obj.stats === "object" ? (obj.stats as Record<string, unknown>) : {};
  const firstSeenDay =
    typeof rawStats.firstSeenDay === "string" && DAY_RE.test(rawStats.firstSeenDay) ? rawStats.firstSeenDay : today;
  let lastSeenDay =
    typeof rawStats.lastSeenDay === "string" && DAY_RE.test(rawStats.lastSeenDay) ? rawStats.lastSeenDay : firstSeenDay;
  if (lastSeenDay < firstSeenDay) lastSeenDay = firstSeenDay;

  const stats = {
    firstSeenDay,
    lastSeenDay,
    daysTogether: int(rawStats.daysTogether, 1, 1, 100_000),
    acTogether: int(rawStats.acTogether, 0, 0, 1_000_000),
    meetups: int(rawStats.meetups, 0, 0, 1_000_000),
    pokes: int(rawStats.pokes, 0, 0, 1_000_000),
    codeSessions: int(rawStats.codeSessions, 0, 0, 1_000_000),
  };

  const celebrated = Array.isArray(obj.celebrated)
    ? [...new Set(obj.celebrated.filter((x): x is string => typeof x === "string" && MILESTONE_RE.test(x)))].slice(-24)
    : [];

  const journalMap = new Map<string, SanitizedBrain["journal"][number]>();
  if (Array.isArray(obj.journal)) {
    for (const item of obj.journal) {
      if (!item || typeof item !== "object" || Array.isArray(item)) continue;
      const j = item as Record<string, unknown>;
      if (typeof j.day !== "string" || !DAY_RE.test(j.day)) continue;
      journalMap.set(j.day, {
        day: j.day,
        ac: int(j.ac, 0, 0, 500),
        code: int(j.code, 0, 0, 500),
        meetups: int(j.meetups, 0, 0, 200),
        pokes: int(j.pokes, 0, 0, 500),
        snacks: int(j.snacks, 0, 0, 200),
        topSlot: int(j.topSlot, 6, 0, HABIT_SLOTS - 1),
      });
    }
  }
  const journal = [...journalMap.values()].sort((a, b) => a.day.localeCompare(b.day)).slice(-14);

  const recentFeedback = Array.isArray(obj.recentFeedback)
    ? obj.recentFeedback
        .slice(-6)
        .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object" && !Array.isArray(item)))
        .map((item) => ({
          at: int(item.at, nowMs, minTs, maxTs),
          signal: typeof item.signal === "string" && SIGNAL_RE.test(item.signal) ? item.signal : "other",
          intent: typeof item.intent === "string" && INTENT_SET.has(item.intent) ? (item.intent as BrainIntent) : null,
          reward: round4(num(item.reward, 0, -3, 3)),
        }))
    : [];

  const sanitized: SanitizedBrain = {
    v: 2,
    createdAt,
    updatedAt,
    lastDecayAt,
    totalUpdates,
    totalDecisions,
    avgReward,
    baseline,
    pacing,
    w,
    p,
    movePrefs,
    zonePrefs,
    habits,
    hourActivity,
    recentIntents,
    traits,
    stats,
    celebrated,
    journal,
    recentFeedback,
  };

  if (Buffer.byteLength(JSON.stringify(sanitized), "utf8") > MAX_BRAIN_JSON_BYTES) {
    return null;
  }
  return sanitized;
}

export function parseStoredBrain(rawJson: string | null | undefined, nowMs: number = Date.now()): SanitizedBrain | null {
  if (!rawJson || typeof rawJson !== "string") return null;
  try {
    return sanitizeServerBrain(JSON.parse(rawJson), nowMs);
  } catch {
    return null;
  }
}

function findPeakSlot(hourActivity: readonly number[]): number | null {
  let best = -1;
  let bestVal = 0;
  let total = 0;
  for (let i = 0; i < HABIT_SLOTS; i++) {
    const v = hourActivity[i] ?? 0;
    total += v;
    if (v > bestVal) {
      bestVal = v;
      best = i;
    }
  }
  return total >= 1.8 && best >= 0 ? best : null;
}

export function classifyArchetype(
  traits: Record<TraitKey, number>,
  totalUpdates: number,
  peakSlot: number | null,
): string {
  if (totalUpdates < 8) return "Đang làm quen";
  const ordered = [...TRAIT_KEYS].sort((a, b) => traits[b] - traits[a]);
  const top = ordered[0];
  const low = ordered[ordered.length - 1];
  const spread = traits[top] - traits[low];
  const isNight = peakSlot === 7 || peakSlot === 0;
  const isEarly = peakSlot === 2 || peakSlot === 1;
  if (spread < 0.08) {
    return isNight ? "Cú đêm hài hòa" : isEarly ? "Chim sớm năng động" : "Người bạn cân bằng";
  }
  if (top === "studious") return isNight ? "Cú đêm chăm code" : isEarly ? "Chim sớm siêng năng" : "Mọt sách thầm lặng";
  if (top === "social") return isNight ? "Cú đêm hướng ngoại" : "Bé hướng ngoại";
  if (top === "playful") return "Thánh tấu hài nhí";
  if (top === "chill") return isNight ? "Mèo đêm thư giãn" : "Mèo ngủ gật chill";
  return "Bạn tám chuyện";
}

/** Compact safe badge derived for leaderboard/profile hover tooltips (no raw brain exposed). */
export function summarizeBrainBadge(
  storedBrainJson: string | null | undefined,
  affectionPoints: number,
  getLevel: (pts: number) => number,
): { title: string; daysTogether: number; acTogether: number; affectionLevel: number } {
  const b = parseStoredBrain(storedBrainJson);
  const affectionLevel = getLevel(affectionPoints);
  if (!b) return { title: "Đang làm quen", daysTogether: 1, acTogether: 0, affectionLevel };
  const peak = findPeakSlot(b.hourActivity);
  return {
    title: classifyArchetype(b.traits, b.totalUpdates, peak),
    daysTogether: b.stats.daysTogether,
    acTogether: b.stats.acTogether,
    affectionLevel,
  };
}

/**
 * Computes a privacy-preserving Bayesian precision-weighted population prior across users:
 *   mu_pop[a][i] = sum_u((p_u - p0) * w_u) / (sum_u(p_u - p0) + lambda)
 * Returns `prior: null` when fewer than 3 qualifying users exist (k-anonymity).
 */
export function aggregateCohortBrains(
  rawBrains: ReadonlyArray<string | null | undefined>,
  nowMs: number = Date.now(),
): { prior: PopulationPrior | null; stats: AnonymousCohortStats } {
  const numSum = {} as Record<BrainIntent, Float64Array>;
  const denSum = {} as Record<BrainIntent, Float64Array>;
  for (const intent of BRAIN_INTENTS) {
    numSum[intent] = new Float64Array(BRAIN_DIM);
    denSum[intent] = new Float64Array(BRAIN_DIM);
  }

  let totalBrains = 0;
  let contributors = 0;
  let totalUpdates = 0;
  let totalDecisions = 0;
  let rewardSum = 0;
  let pacingSum = 0;
  let daysSum = 0;
  let totalAc = 0;
  const archetypes: Record<string, number> = {};
  const preferredZones: Record<SpatialZone, number> = { top: 0, left: 0, right: 0, bottom: 0 };
  const signalCounts: Record<string, number> = {};

  for (const raw of rawBrains) {
    const b = parseStoredBrain(raw, nowMs);
    if (!b) continue;
    totalBrains += 1;
    totalUpdates += b.totalUpdates;
    totalDecisions += b.totalDecisions;
    rewardSum += b.avgReward;
    pacingSum += b.pacing;
    daysSum += b.stats.daysTogether;
    totalAc += b.stats.acTogether;

    const peak = findPeakSlot(b.hourActivity);
    const arch = classifyArchetype(b.traits, b.totalUpdates, peak);
    archetypes[arch] = (archetypes[arch] ?? 0) + 1;

    let topZ: SpatialZone | null = null;
    let topZVal = 0.25;
    for (const z of SPATIAL_ZONES) {
      if (b.zonePrefs[z] > topZVal) {
        topZVal = b.zonePrefs[z];
        topZ = z;
      }
    }
    if (topZ) preferredZones[topZ] += 1;

    for (const fb of b.recentFeedback) {
      signalCounts[fb.signal] = (signalCounts[fb.signal] ?? 0) + 1;
    }

    if (b.totalUpdates < MIN_USER_UPDATES_FOR_POOL) continue;
    contributors += 1;
    // Cap per-user effective precision contribution so 1 heavy user cannot dominate the class prior
    for (const intent of BRAIN_INTENTS) {
      const wi = b.w[intent];
      const pi = b.p[intent];
      const ns = numSum[intent];
      const ds = denSum[intent];
      for (let i = 0; i < BRAIN_DIM; i++) {
        const gain = clamp((pi[i] ?? PRIOR_PRECISION) - PRIOR_PRECISION, 0, 12);
        if (gain <= 0.01) continue;
        ns[i] += gain * (wi[i] ?? 0);
        ds[i] += gain;
      }
    }
  }

  let prior: PopulationPrior | null = null;
  if (contributors >= MIN_POOL_CONTRIBUTORS) {
    const w = {} as Record<BrainIntent, number[]>;
    for (const intent of BRAIN_INTENTS) {
      w[intent] = Array.from({ length: BRAIN_DIM }, (_, i) => {
        const d = denSum[intent][i];
        if (d <= 0.01) return 0;
        return round4(clamp(numSum[intent][i] / (d + POOL_LAMBDA), -1.2, 1.2));
      });
    }
    prior = {
      v: 2,
      contributors,
      totalUpdates,
      w,
      computedAt: nowMs,
    };
  }

  return {
    prior,
    stats: {
      totalBrains,
      contributors,
      totalUpdates,
      totalDecisions,
      avgReward: totalBrains > 0 ? round4(rewardSum / totalBrains) : 0,
      avgPacing: totalBrains > 0 ? round4(pacingSum / totalBrains) : 1,
      avgDaysTogether: totalBrains > 0 ? round4(daysSum / totalBrains) : 0,
      totalAcTogether: totalAc,
      archetypes,
      preferredZones,
      signalCounts,
      hasPopulationPrior: prior !== null,
      computedAt: nowMs,
    },
  };
}

/**
 * Builds trusted, prompt-injection-proof Vietnamese personality & empathy lines strictly from
 * bounded numeric/boolean fields (stored DB brain + validated numeric client hint).
 */
export function formatPersonalityLineForPrompt(
  storedBrainJson: string | null | undefined,
  clientHint?: unknown,
): string {
  const stored = parseStoredBrain(storedBrainJson);
  const hintObj = clientHint && typeof clientHint === "object" && !Array.isArray(clientHint)
    ? (clientHint as Record<string, unknown>)
    : null;

  let traits: Record<TraitKey, number> | null = null;
  let totalUpdates = 0;
  let daysTogether = 1;
  let acTogether = 0;
  let peakSlot: number | null = null;

  if (stored) {
    traits = stored.traits;
    totalUpdates = stored.totalUpdates;
    daysTogether = stored.stats.daysTogether;
    acTogether = stored.stats.acTogether;
    peakSlot = findPeakSlot(stored.hourActivity);
  } else if (hintObj) {
    const rt = hintObj.traits && typeof hintObj.traits === "object" ? (hintObj.traits as Record<string, unknown>) : null;
    if (rt) {
      traits = {
        studious: typeof rt.studious === "number" && Number.isFinite(rt.studious) ? clamp(rt.studious, 0, 1) : 0.5,
        social: typeof rt.social === "number" && Number.isFinite(rt.social) ? clamp(rt.social, 0, 1) : 0.5,
        playful: typeof rt.playful === "number" && Number.isFinite(rt.playful) ? clamp(rt.playful, 0, 1) : 0.5,
        chill: typeof rt.chill === "number" && Number.isFinite(rt.chill) ? clamp(rt.chill, 0, 1) : 0.5,
        chatty: typeof rt.chatty === "number" && Number.isFinite(rt.chatty) ? clamp(rt.chatty, 0, 1) : 0.5,
      };
      totalUpdates =
        typeof hintObj.totalUpdates === "number" && Number.isFinite(hintObj.totalUpdates)
          ? Math.round(clamp(hintObj.totalUpdates, 0, 10_000_000))
          : 0;
      daysTogether =
        typeof hintObj.daysTogether === "number" && Number.isFinite(hintObj.daysTogether)
          ? Math.round(clamp(hintObj.daysTogether, 1, 100_000))
          : 1;
      acTogether =
        typeof hintObj.acTogether === "number" && Number.isFinite(hintObj.acTogether)
          ? Math.round(clamp(hintObj.acTogether, 0, 1_000_000))
          : 0;
      if (
        typeof hintObj.peakSlot === "number" &&
        Number.isInteger(hintObj.peakSlot) &&
        hintObj.peakSlot >= 0 &&
        hintObj.peakSlot < HABIT_SLOTS
      ) {
        peakSlot = hintObj.peakSlot;
      }
    }
  }

  const waStreak =
    hintObj && typeof hintObj.waStreak === "number" && Number.isFinite(hintObj.waStreak)
      ? Math.round(clamp(hintObj.waStreak, 0, 20))
      : 0;
  const isClassDay = Boolean(hintObj && hintObj.isClassDay === true);

  const lines: string[] = [];

  if (traits && totalUpdates >= 8) {
    const archetype = classifyArchetype(traits, totalUpdates, peakSlot).toLowerCase();
    const toneHints: string[] = [];
    if (traits.studious >= 0.62) toneHints.push("tập trung/khích lệ học");
    if (traits.playful >= 0.62 && waStreak < 3) toneHints.push("dí dỏm/lém lỉnh");
    if (traits.chill >= 0.62) toneHints.push("nhẹ nhàng/êm dịu");
    if (traits.social >= 0.62) toneHints.push("thân thiện/ấm áp");
    if (traits.chatty <= 0.36) toneHints.push("rất ít nói, ngắn gọn");
    else if (traits.chatty >= 0.64) toneHints.push("tò mò, hay gợi chuyện");

    const slotPart = peakSlot !== null ? `; quen học vào ${SLOT_LABELS[peakSlot]}` : "";
    const acPart = acTogether > 0 ? `, cùng AC ${acTogether} bài` : "";
    const classPart = isClassDay ? "; hôm nay là ngày có buổi học" : "";
    const tonePart = toneHints.length ? ` (${toneHints.slice(0, 3).join(", ")})` : "";
    lines.push(`personality=${archetype}${tonePart}; đồng hành ${daysTogether} ngày${acPart}${slotPart}${classPart}`);
  } else if (daysTogether > 1 || isClassDay) {
    const parts: string[] = [];
    if (daysTogether > 1) parts.push(`${daysTogether} ngày đồng hành`);
    if (isClassDay) parts.push("hôm nay là ngày có buổi học");
    lines.push(`personality=Mới làm quen (${parts.join("; ")})`);
  }

  if (waStreak >= 3) {
    lines.push(
      `mood=học sinh vừa gặp ${waStreak} lần WA/lỗi liên tiếp — HÃY an ủi dịu dàng, khích lệ ấm áp, TUYỆT ĐỐI không châm biếm hay trêu chọc`,
    );
  }

  return lines.join("\n");
}
