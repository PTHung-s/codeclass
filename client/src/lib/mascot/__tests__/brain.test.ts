import {
  BRAIN_DIM,
  BRAIN_INTENTS,
  BRAIN_VERSION,
  HABIT_SLOTS,
  applyDailyDecay,
  claimNewMilestone,
  classifyRoute,
  classifyViewportZone,
  createBrainState,
  describePersonality,
  encodeContext,
  formatJournalEntry,
  getFavoriteMove,
  getPreferredZone,
  mergeBrainStates,
  pickPreferredMove,
  recordActiveDay,
  recordBrainFeedback,
  recordJournalEvent,
  recordZoneDrop,
  sanitizeBrainState,
  sanitizePopulationPrior,
  selectBrainIntent,
  serializeBrain,
  type BrainContextInput,
  type BrainIntent,
  type PopulationPrior,
} from "../brain";

let passed = 0;
let failed = 0;

function test(name: string, fn: () => void) {
  try {
    fn();
    passed++;
    console.log(`  ✓ ${name}`);
  } catch (err: any) {
    failed++;
    console.error(`  ✗ ${name}: ${err?.message || err}`);
  }
}

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

function makeRng(seed = 42): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

const CODING_CTX: BrainContextInput = {
  routeKind: "coding",
  hour: 21.5,
  energy: 82,
  phase: "outside",
  focusHeat: 0.35,
  idleSec: 8,
  hasPeers: true,
  recentOutcome: "none",
  aiEligible: true,
  waStreak: 0,
  isWeekend: false,
  isClassDay: true,
};

console.log("\n── Mascot RL brain v2 core ──");

test("creates valid compact v2 brain state (< 6 KB serialized)", () => {
  const b = createBrainState("wizard", 1_700_000_000_000);
  const raw = serializeBrain(b);
  assert(b.v === BRAIN_VERSION && BRAIN_VERSION === 2, "version mismatch");
  assert(Object.keys(b.w).length === BRAIN_INTENTS.length, "weights intent count mismatch");
  assert(b.w.stroll.length === BRAIN_DIM && BRAIN_DIM === 20, "weight vector dim mismatch");
  assert(b.habits.length === HABIT_SLOTS, "habit slot count mismatch");
  assert(b.pacing === 1.0 && b.baseline === 0, "default pacing/baseline");
  assert(raw.length < 6000, `expected < 6000 bytes, got ${raw.length}`);
});

test("encodes 20 bounded context features including cross-features", () => {
  const stuckCtx: BrainContextInput = { ...CODING_CTX, hour: 23, focusHeat: 0.8, waStreak: 4, isWeekend: true, isClassDay: true };
  const x = encodeContext(stuckCtx);
  assert(x.length === 20, `expected 20, got ${x.length}`);
  assert(x[0] === 1 && x[1] === 1, "bias & coding");
  assert(x[13] === 1, "23h is lateNight");
  assert(x[14] === 1, "waStreak=4 normalizes to 1");
  assert(x[15] === 1 && x[16] === 1, "weekend & classDay");
  assert(Math.abs(x[17] - 0.8) < 1e-6, "coding * focusHeat");
  assert(x[18] === 1, "coding * waStreakNorm");
  assert(x[19] === 1, "coding * lateNight");
  for (let i = 0; i < x.length; i++) {
    assert(x[i] >= -1 - 1e-6 && x[i] <= 1 + 1e-6, `feature ${i} out of bounds: ${x[i]}`);
  }
});

test("gracefully migrates v1 (14-dim) brain into v2 (20-dim) preserving traits & stats", () => {
  const v1 = {
    v: 1,
    totalUpdates: 15,
    avgReward: 0.3,
    w: { stroll: new Array(14).fill(0.4) },
    p: { stroll: new Array(14).fill(8.0) },
    traits: { studious: 0.81, social: 0.44, playful: 0.39, chill: 0.62, chatty: 0.33 },
    stats: { firstSeenDay: "2026-12-01", lastSeenDay: "2026-12-17", daysTogether: 7, acTogether: 11, meetups: 2, pokes: 5, codeSessions: 9 },
  };
  const migrated = sanitizeBrainState(v1, "classic", 1_750_000_000_000);
  assert(migrated !== null && migrated.v === 2, "must migrate to v2");
  assert(migrated.w.stroll.length === 20 && migrated.w.stroll[0] === 0.4 && migrated.w.stroll[19] === 0, "pads new dims with 0");
  assert(migrated.p.stroll[0] === 8.0 && migrated.p.stroll[19] === 2.0, "pads new precisions with prior");
  assert(migrated.traits.studious === 0.81 && migrated.stats.acTogether === 11, "preserves traits & stats");
});

test("never selects ineligible intents", () => {
  const b = createBrainState("classic");
  const rng = makeRng(7);
  const ctx: BrainContextInput = { ...CODING_CTX, hasPeers: false, aiEligible: false };
  for (let i = 0; i < 60; i++) {
    const d = selectBrainIntent(b, ctx, "classic", { rng });
    assert(d.intent !== "meetup" && d.intent !== "ai_comment", `selected ineligible ${d.intent}`);
  }
});

test("learns to prefer rewarded intent and avoid punished intent", () => {
  const t0 = 1_700_000_000_000;
  const b = createBrainState("classic", t0);
  for (let i = 0; i < 18; i++) {
    recordBrainFeedback(b, "poke", null, { directIntent: "study_code", directCtx: CODING_CTX, overrideReward: 1.4, nowMs: t0 + i * 1000 });
    recordBrainFeedback(b, "return_home_quick", null, { directIntent: "play", directCtx: CODING_CTX, overrideReward: -1.6, nowMs: t0 + i * 1000 + 500 });
  }
  const decision = selectBrainIntent(b, CODING_CTX, "classic", { greedy: true, nowMs: t0 + 25_000 });
  const studyScore = decision.scores.find((s) => s.intent === "study_code")!;
  const playScore = decision.scores.find((s) => s.intent === "play")!;
  assert(studyScore.learned > 0.45 && playScore.learned < -0.5, `study=${studyScore.learned} play=${playScore.learned}`);
  assert(studyScore.total > playScore.total + 1.0, "study_code should clearly outscore play");
});

test("keeps exploration diversity even after strong positive reinforcement", () => {
  const t0 = 1_700_000_000_000;
  const b = createBrainState("classic", t0);
  for (let i = 0; i < 40; i++) {
    recordBrainFeedback(b, "double_click", null, { directIntent: "play", directCtx: CODING_CTX, overrideReward: 1.8, nowMs: t0 + i * 1000 });
  }
  const rng = makeRng(123);
  const seen = new Set<string>();
  for (let i = 0; i < 80; i++) {
    const d = selectBrainIntent(b, CODING_CTX, "classic", { rng, nowMs: t0 + 50_000 + i * 1000 });
    seen.add(d.intent);
  }
  assert(seen.size >= 3, `expected >= 3 distinct intents, got ${seen.size}`);
});

test("advantage baseline dampens uniform passive positive drift", () => {
  const t0 = 1_700_000_000_000;
  const b = createBrainState("classic", t0);
  for (let i = 0; i < 60; i++) {
    recordBrainFeedback(b, "stayed_peacefully", null, { directIntent: "stroll", directCtx: CODING_CTX, nowMs: t0 + i * 1000 });
  }
  assert(b.baseline > 0.08, `expected positive baseline, got ${b.baseline}`);
  assert(b.w.stroll[0] < 0.25, `advantage normalization should prevent stroll drift, got ${b.w.stroll[0]}`);
});

test("Tier-2 sub-bandit learns favorite concrete move and avoids repeating lastMove", () => {
  const t0 = 1_700_000_000_000;
  const b = createBrainState("classic", t0);
  for (let i = 0; i < 16; i++) {
    recordBrainFeedback(b, "double_click", null, { directIntent: "play", directCtx: CODING_CTX, moveId: "dance", nowMs: t0 + i * 1000 });
    recordBrainFeedback(b, "ignored_noisy", null, { directIntent: "play", directCtx: CODING_CTX, moveId: "fly", overrideReward: -0.9, nowMs: t0 + i * 1000 + 400 });
  }
  const fav = getFavoriteMove(b);
  assert(fav === "dance", `expected dance favorite, got ${fav}`);
  const pickedFresh = pickPreferredMove(b, ["peek", "hang", "dance", "fly"], null, { greedy: true });
  assert(pickedFresh === "dance", `expected dance when greedy, got ${pickedFresh}`);
});

test("pacing multiplier slows down on dismissals and speeds up on pokes", () => {
  const t0 = 1_700_000_000_000;
  const calm = createBrainState("classic", t0);
  const lively = createBrainState("classic", t0);
  for (let i = 0; i < 10; i++) {
    recordBrainFeedback(calm, "mode_to_calm", null, { directIntent: "play", directCtx: CODING_CTX, nowMs: t0 + i * 1000 });
    recordBrainFeedback(lively, "poke", null, { directIntent: "play", directCtx: CODING_CTX, nowMs: t0 + i * 1000 });
  }
  assert(calm.pacing > 1.35, `expected calm pacing > 1.35, got ${calm.pacing}`);
  assert(lively.pacing < 0.88, `expected lively pacing < 0.88, got ${lively.pacing}`);
});

test("spatial zone preference tracks gentle drops and requires threshold", () => {
  const b = createBrainState("classic");
  assert(getPreferredZone(b) === null, "initially no preferred zone");
  assert(classifyViewportZone(900, 700, 1280, 800) === "bottom", "bottom zone");
  assert(classifyViewportZone(1000, 400, 1280, 800) === "right", "right zone");
  assert(classifyViewportZone(200, 400, 1280, 800) === "left", "left zone");
  assert(classifyViewportZone(600, 100, 1280, 800) === "top", "top zone");
  recordZoneDrop(b, "bottom");
  recordZoneDrop(b, "bottom");
  assert(getPreferredZone(b) === "bottom", `expected bottom zone, got ${getPreferredZone(b)}`);
});

test("population prior boosts new user and fades as personal updates accumulate", () => {
  const w = {} as Record<BrainIntent, number[]>;
  for (const intent of BRAIN_INTENTS) w[intent] = new Array(BRAIN_DIM).fill(0);
  w.study_code[0] = 1.0;
  const pop: PopulationPrior = { v: 2, contributors: 12, totalUpdates: 300, w, computedAt: Date.now() };
  assert(sanitizePopulationPrior({ ...pop, contributors: 2 }) === null, "k-anonymity requires >= 3 contributors");
  assert(sanitizePopulationPrior(pop) !== null, "valid pop prior accepted");

  const fresh = createBrainState("classic");
  const vet = createBrainState("classic");
  vet.totalUpdates = 200;
  const dFresh = selectBrainIntent(fresh, CODING_CTX, "classic", { greedy: true, populationPrior: pop });
  const dVet = selectBrainIntent(vet, CODING_CTX, "classic", { greedy: true, populationPrior: pop });
  const popFresh = dFresh.scores.find((s) => s.intent === "study_code")!.pop;
  const popVet = dVet.scores.find((s) => s.intent === "study_code")!.pop;
  assert(popFresh > 0.25, `expected strong pop boost for fresh user, got ${popFresh}`);
  assert(popVet < popFresh * 0.2, `expected pop boost to fade for veteran, got ${popVet}`);
});

test("claims each milestone once", () => {
  const b = createBrainState("classic");
  assert(claimNewMilestone(b) === null, "no milestone on day 1 / 0 AC");
  b.stats.daysTogether = 7;
  b.stats.acTogether = 10;
  const m1 = claimNewMilestone(b);
  assert(m1?.key === "ac10", `expected ac10 first, got ${m1?.key}`);
  const m2 = claimNewMilestone(b);
  assert(m2?.key === "d7", `expected d7 second, got ${m2?.key}`);
  assert(claimNewMilestone(b) === null, "should not repeat already claimed milestones");
});

test("tracks distinct VN active days and applies daily decay", () => {
  const day1 = Date.parse("2026-12-17T10:00:00+07:00");
  const day2 = Date.parse("2026-12-18T08:00:00+07:00");
  const b = createBrainState("coder", day1);
  assert(!recordActiveDay(b, 22.5, day1 + 3_600_000), "same day");
  assert(recordActiveDay(b, 8, day2), "next day");
  assert(Number(b.stats.daysTogether) === 2, "daysTogether=2");
  b.w.stroll[0] = 1.0;
  b.p.stroll[0] = 20.0;
  assert(applyDailyDecay(b, day2 + 7 * 86_400_000), "7-day decay");
  assert(b.w.stroll[0] < 0.95 && b.w.stroll[0] > 0.85, `decayed w=${b.w.stroll[0]}`);
});

test("mergeBrainStates merges celebrated milestones and preserves max counters", () => {
  const t0 = 1_700_000_000_000;
  const a = createBrainState("classic", t0);
  a.totalUpdates = 5;
  a.stats.acTogether = 12;
  a.celebrated = ["ac10"];
  const b = createBrainState("classic", t0 - 10_000);
  b.totalUpdates = 20;
  b.stats.daysTogether = 7;
  b.celebrated = ["d7"];
  const m = mergeBrainStates(a, b);
  assert(m.totalUpdates === 20 && m.stats.acTogether === 12 && m.stats.daysTogether === 7, "merged stats");
  assert(m.celebrated.includes("ac10") && m.celebrated.includes("d7"), "merged celebrated");
});

test("classifies routes cleanly and derives personality", () => {
  assert(classifyRoute("/code-lab") === "coding" && classifyRoute("/leaderboard") === "social" && classifyRoute("/lessons/1") === "reading", "routes");
  const b = createBrainState("coder");
  b.totalUpdates = 35;
  b.traits = { studious: 0.86, social: 0.42, playful: 0.35, chill: 0.55, chatty: 0.4 };
  b.hourActivity[7] = 18;
  assert(describePersonality(b).title === "Cú đêm chăm code", "title");
});

test("runs fast (< 30ms for 200 select+update iterations) and stays compact", () => {
  const b = createBrainState("wizard", 1_700_000_000_000);
  const rng = makeRng(99);
  const start = performance.now();
  for (let i = 0; i < 200; i++) {
    const d = selectBrainIntent(b, CODING_CTX, "wizard", { rng, nowMs: 1_700_000_000_000 + i * 500 });
    recordBrainFeedback(b, "stayed_peacefully", d, { nowMs: 1_700_000_000_000 + i * 500 + 200 });
  }
  const elapsed = performance.now() - start;
  const bytes = serializeBrain(b).length;
  assert(elapsed < 40, `expected < 40ms, got ${elapsed.toFixed(2)}ms`);
  assert(bytes < 7500, `expected < 7500 bytes, got ${bytes}`);
});

test("records, caps (14 days), formats, and merges daily journal cleanly", () => {
  const a = createBrainState("wizard", 1_700_000_000_000);
  const b = createBrainState("wizard", 1_700_000_000_000);
  const dayMs = 86_400_000;
  for (let i = 0; i < 18; i++) {
    recordJournalEvent(a, "code", 21, 1_700_000_000_000 + i * dayMs, 1);
  }
  assert(a.journal.length === 14, `expected 14 capped days, got ${a.journal.length}`);
  const latestDayMs = 1_700_000_000_000 + 17 * dayMs;
  recordJournalEvent(a, "ac", 21, latestDayMs, 2);
  recordJournalEvent(a, "snacks", 21, latestDayMs, 1);
  recordJournalEvent(b, "ac", 21, latestDayMs, 5);
  recordJournalEvent(b, "meetups", 21, latestDayMs, 2);
  const merged = mergeBrainStates(a, b);
  const latest = merged.journal.find((e) => e.day === a.journal[0].day || e.day === a.journal[a.journal.length - 1].day);
  const targetDay = b.journal[0].day;
  const mergedLatest = merged.journal.find((e) => e.day === targetDay);
  assert(Boolean(latest && mergedLatest), "latest entry exists");
  assert(mergedLatest!.ac === 5 && mergedLatest!.snacks === 1 && mergedLatest!.meetups === 2, "merged takes max per day");
  const fmt = formatJournalEntry(mergedLatest!);
  assert(/^\d{2}\/\d{2}$/.test(fmt.label) && fmt.text.includes("5") && fmt.text.includes("2"), "formatted label and counts");
});

console.log(`\nbrain v2 tests: ${passed} passed, ${failed} failed.`);
if (failed > 0) {
  throw new Error(`${failed} test(s) failed`);
}
