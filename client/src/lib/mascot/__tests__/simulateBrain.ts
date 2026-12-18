/**
 * Offline 30-day multi-persona RL simulation & verification benchmark for Mochi RL Brain v2.
 *
 * Simulates 7 distinct student archetypes x 30 virtual days (~30 autonomous ticks/day = 6,300 ticks)
 * to verify:
 *  - Each persona develops distinct, accurate intent/move/zone preferences & pacing.
 *  - Week-4 average reward improves over Week-1 (online learning curve).
 *  - Exploration diversity remains healthy (no collapse into 1-2 repeated intents).
 *  - Passive/AFK users do NOT trigger spurious positive baseline drift.
 *  - Schedule-shifting students smoothly adapt from morning to night slots via decay.
 *  - Every trained 30-day brain stays compact (< 7.5 KB serialized JSON).
 *
 * Run: node server/node_modules/tsx/dist/cli.mjs client/src/lib/mascot/__tests__/simulateBrain.ts
 */

import {
  createBrainState,
  describePersonality,
  getFavoriteMove,
  getPreferredZone,
  pickPreferredMove,
  recordActiveDay,
  recordBrainFeedback,
  recordZoneDrop,
  selectBrainIntent,
  serializeBrain,
  type BrainContextInput,
  type BrainDecision,
  type BrainIntent,
  type BrainState,
  type LearnableMoveId,
} from "../brain";

function makeRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

interface PersonaSpec {
  id: string;
  skin: string;
  seed: number;
  makeCtx: (day: number, tick: number, rng: () => number, energy: number) => BrainContextInput;
  react: (brain: BrainState, d: BrainDecision, ctx: BrainContextInput, rng: () => number, nowMs: number) => number;
}

const PERSONAS: PersonaSpec[] = [
  {
    id: "night_coder",
    skin: "classic",
    seed: 101,
    makeCtx: (day, _t, rng, energy) => ({
      routeKind: rng() < 0.8 ? "coding" : "dashboard",
      hour: 21.5 + rng() * 2.3,
      energy,
      phase: "outside",
      focusHeat: 0.4 + rng() * 0.4,
      idleSec: 6 + rng() * 14,
      hasPeers: rng() < 0.4,
      recentOutcome: rng() < 0.35 ? "ac" : rng() < 0.25 ? "wa" : "none",
      aiEligible: rng() < 0.5,
      waStreak: rng() < 0.2 ? 1 : 0,
      isWeekend: day % 7 >= 5,
      isClassDay: day % 2 === 0,
    }),
    react: (b, d, ctx, rng, now) => {
      if (d.intent === "study_code") {
        if (rng() < 0.55) {
          b.stats.acTogether += 1;
          return recordBrainFeedback(b, "ac_after_action", d, { nowMs: now + 8000 });
        }
        return recordBrainFeedback(b, "stayed_peacefully", d, { nowMs: now + 12000 });
      }
      if (d.intent === "play") {
        return recordBrainFeedback(b, rng() < 0.5 ? "return_home_quick" : "typed_over_noisy", d, { nowMs: now + 5000 });
      }
      if (d.intent === "ai_comment" && ctx.focusHeat > 0.6) {
        return recordBrainFeedback(b, "ignored_noisy", d, { nowMs: now + 12000 });
      }
      return recordBrainFeedback(b, "stayed_peacefully", d, { nowMs: now + 12000 });
    },
  },
  {
    id: "quiet_reader",
    skin: "classic",
    seed: 202,
    makeCtx: (day, _t, rng, energy) => ({
      routeKind: rng() < 0.85 ? "reading" : "other",
      hour: 14 + rng() * 3.5,
      energy,
      phase: rng() < 0.4 ? "inside" : "outside",
      focusHeat: 0.35 + rng() * 0.35,
      idleSec: 12 + rng() * 20,
      hasPeers: rng() < 0.5,
      recentOutcome: "none",
      aiEligible: rng() < 0.4,
      isWeekend: day % 7 >= 5,
    }),
    react: (b, d, _ctx, rng, now) => {
      if (d.intent === "play" || d.intent === "meetup" || d.intent === "ai_comment") {
        return recordBrainFeedback(b, rng() < 0.55 ? "return_home_quick" : "mode_to_calm", d, { nowMs: now + 4000 });
      }
      if (d.intent === "stroll" && rng() < 0.35) {
        return recordBrainFeedback(b, "return_home_quick", d, { nowMs: now + 6000 });
      }
      if (d.intent === "rest" || d.intent === "sit_sill" || d.intent === "stay_inside") {
        return recordBrainFeedback(b, rng() < 0.35 ? "hover_long" : "stayed_peacefully", d, { nowMs: now + 12000 });
      }
      return recordBrainFeedback(b, "stayed_peacefully", d, { nowMs: now + 12000 });
    },
  },
  {
    id: "social_butterfly",
    skin: "classic",
    seed: 303,
    makeCtx: (day, _t, rng, energy) => ({
      routeKind: rng() < 0.7 ? "social" : "dashboard",
      hour: 16 + rng() * 3.5,
      energy: Math.max(55, energy),
      phase: "outside",
      focusHeat: 0.1 + rng() * 0.2,
      idleSec: 3 + rng() * 10,
      hasPeers: true,
      recentOutcome: rng() < 0.2 ? "ac" : "none",
      aiEligible: rng() < 0.5,
      isWeekend: day % 7 >= 5,
    }),
    react: (b, d, _ctx, rng, now) => {
      if (d.intent === "meetup") {
        b.stats.meetups += 1;
        return recordBrainFeedback(b, rng() < 0.7 ? "poke" : "hover_long", d, { nowMs: now + 6000 });
      }
      if (d.intent === "play" || d.intent === "ai_comment") {
        return recordBrainFeedback(b, rng() < 0.5 ? "poke" : "stayed_peacefully", d, { nowMs: now + 7000 });
      }
      return recordBrainFeedback(b, "stayed_peacefully", d, { nowMs: now + 12000 });
    },
  },
  {
    id: "stuck_beginner",
    skin: "classic",
    seed: 404,
    makeCtx: (day, _t, rng, energy) => ({
      routeKind: "coding",
      hour: 19 + rng() * 2,
      energy,
      phase: "outside",
      focusHeat: 0.25 + rng() * 0.3,
      idleSec: 15 + rng() * 20,
      hasPeers: false,
      recentOutcome: "wa",
      aiEligible: true,
      waStreak: 3 + Math.floor(rng() * 2),
      isClassDay: day % 3 === 0,
    }),
    react: (b, d, _ctx, rng, now) => {
      if (d.intent === "ai_comment" || d.intent === "study_code") {
        return recordBrainFeedback(b, rng() < 0.65 ? "ac_after_action" : "hover_long", d, { nowMs: now + 9000 });
      }
      if (d.intent === "play") {
        return recordBrainFeedback(b, "return_home_quick", d, { nowMs: now + 4000 });
      }
      return recordBrainFeedback(b, "stayed_peacefully", d, { nowMs: now + 12000 });
    },
  },
  {
    id: "playful_clicker",
    skin: "classic",
    seed: 505,
    makeCtx: (_day, _t, rng, energy) => ({
      routeKind: "dashboard",
      hour: 10 + rng() * 2,
      energy: Math.max(60, energy),
      phase: "outside",
      focusHeat: 0.08,
      idleSec: 2,
      hasPeers: false,
      recentOutcome: "none",
      aiEligible: false,
    }),
    react: (b, d, _ctx, rng, now) => {
      if (rng() < 0.15) recordZoneDrop(b, "right", now + 2000);
      if (d.intent === "play") {
        b.stats.pokes += 1;
        if (d.moveId === "dance") return recordBrainFeedback(b, "double_click", d, { nowMs: now + 3000 });
        if (d.moveId === "fly") return recordBrainFeedback(b, "ignored_noisy", d, { nowMs: now + 8000 });
        return recordBrainFeedback(b, "poke", d, { nowMs: now + 4000 });
      }
      if (d.intent === "rest") {
        return recordBrainFeedback(b, "poke_nap", d, { nowMs: now + 5000 });
      }
      return recordBrainFeedback(b, "stayed_peacefully", d, { nowMs: now + 12000 });
    },
  },
  {
    id: "passive_afk",
    skin: "classic",
    seed: 606,
    makeCtx: (_day, _t, rng, energy) => ({
      routeKind: "reading",
      hour: 13 + rng() * 2,
      energy,
      phase: "outside",
      focusHeat: 0.02,
      idleSec: 75, // AFK idle > 55s: overlay must NOT credit stayed_peacefully!
      hasPeers: false,
      recentOutcome: "none",
      aiEligible: false,
    }),
    react: (_b, _d, ctx) => {
      if (ctx.idleSec > 55) return 0; // matches MascotStageOverlay guard
      return 0;
    },
  },
  {
    id: "schedule_shifter",
    skin: "classic",
    seed: 707,
    makeCtx: (day, _t, rng, energy) => ({
      routeKind: "coding",
      // Days 0..14: morning (7-9h); Days 15..29: night (21.5-23.5h)
      hour: day < 15 ? 7 + rng() * 2 : 21.5 + rng() * 2,
      energy,
      phase: "outside",
      focusHeat: 0.35,
      idleSec: 8,
      hasPeers: false,
      recentOutcome: rng() < 0.3 ? "ac" : "none",
      aiEligible: false,
    }),
    react: (b, d, _ctx, rng, now) => {
      if (d.intent === "study_code" && rng() < 0.5) {
        return recordBrainFeedback(b, "ac_after_action", d, { nowMs: now + 8000 });
      }
      return recordBrainFeedback(b, "stayed_peacefully", d, { nowMs: now + 12000 });
    },
  },
];

const STROLL_POOL: readonly LearnableMoveId[] = ["walk", "climb", "push"];
const PLAY_POOL: readonly LearnableMoveId[] = ["peek", "hang", "dance", "fly"];

function runPersona(spec: PersonaSpec) {
  const rng = makeRng(spec.seed);
  const baseMs = Date.parse("2026-11-01T00:00:00+07:00");
  const brain = createBrainState(spec.skin, baseMs);
  let lastMove: string | null = null;
  let w1Sum = 0;
  let w1Cnt = 0;
  let w4Sum = 0;
  let w4Cnt = 0;
  const last100: BrainIntent[] = [];
  const counts: Record<string, number> = {};

  for (let day = 0; day < 30; day++) {
    const dayStart = baseMs + day * 86_400_000;
    const firstCtx = spec.makeCtx(day, 0, rng, 80);
    recordActiveDay(brain, firstCtx.hour, dayStart + firstCtx.hour * 3_600_000);
    let energy = 82;

    for (let tick = 0; tick < 30; tick++) {
      const ctx = spec.makeCtx(day, tick, rng, energy);
      const nowMs = dayStart + Math.floor(ctx.hour * 3_600_000) + tick * 60_000;
      const d = selectBrainIntent(brain, ctx, spec.skin, { nowMs, rng });
      if (d.intent === "stroll") d.moveId = pickPreferredMove(brain, STROLL_POOL, lastMove, { rng });
      else if (d.intent === "play") d.moveId = pickPreferredMove(brain, PLAY_POOL, lastMove, { rng });
      else if (d.intent === "study_code") d.moveId = "code";
      if (d.moveId) lastMove = d.moveId;

      const r = spec.react(brain, d, ctx, rng, nowMs);
      if (day < 7) {
        w1Sum += r;
        w1Cnt++;
      } else if (day >= 23) {
        w4Sum += r;
        w4Cnt++;
      }
      counts[d.intent] = (counts[d.intent] ?? 0) + 1;
      if (day >= 26) last100.push(d.intent);
      energy = d.intent === "rest" || d.intent === "stay_inside" ? Math.min(100, energy + 22) : Math.max(35, energy - 7);
    }
  }

  const prof = describePersonality(brain);
  const w1 = w1Sum / Math.max(1, w1Cnt);
  const w4 = w4Sum / Math.max(1, w4Cnt);
  const distinctLate = new Set(last100).size;
  const bytes = serializeBrain(brain).length;
  return { spec, brain, prof, w1, w4, distinctLate, bytes, counts };
}

console.log("\n── Mochi RL Brain v2: 30-day x 7-persona simulation (6,300 ticks) ──");
const results = PERSONAS.map(runPersona);

for (const r of results) {
  const tr = r.brain.traits;
  console.log(
    `  ${r.spec.id.padEnd(17)} | title="${r.prof.title.padEnd(20)}" | pace=${r.brain.pacing.toFixed(2)}x | w1=${r.w1.toFixed(2)} -> w4=${r.w4.toFixed(2)} | upd=${String(r.brain.totalUpdates).padStart(3)} | div=${r.distinctLate} | fav=${(getFavoriteMove(r.brain) ?? "-").padEnd(5)} | zone=${(getPreferredZone(r.brain) ?? "-").padEnd(6)} | peak=${r.prof.peakSlot ?? "-"} | S=${(tr.studious * 100).toFixed(0)} So=${(tr.social * 100).toFixed(0)} P=${(tr.playful * 100).toFixed(0)} C=${(tr.chill * 100).toFixed(0)} Ch=${(tr.chatty * 100).toFixed(0)} | ${r.bytes}B`,
  );
}

const byId = Object.fromEntries(results.map((r) => [r.spec.id, r]));
let failed = 0;
function check(name: string, cond: boolean, detail = "") {
  if (cond) {
    console.log(`  ✓ ${name}`);
  } else {
    failed++;
    console.error(`  ✗ ${name}${detail ? ` (${detail})` : ""}`);
  }
}

console.log("\n── Simulation assertions ──");
check("all trained 30-day brains stay < 7.5 KB", results.every((r) => r.bytes < 7500));
check("all active personas preserve >= 4 distinct intents in week 4", results.filter((r) => r.spec.id !== "passive_afk").every((r) => r.distinctLate >= 4));
check(
  "night_coder learns 'Cú đêm chăm code' and improves or stays strong",
  byId.night_coder.prof.title === "Cú đêm chăm code" && byId.night_coder.w4 >= byId.night_coder.w1 - 0.02,
  `title=${byId.night_coder.prof.title} w1=${byId.night_coder.w1.toFixed(2)} w4=${byId.night_coder.w4.toFixed(2)}`,
);
check(
  "quiet_reader raises pacing > 1.3x and becomes chill",
  byId.quiet_reader.brain.pacing > 1.3 && byId.quiet_reader.prof.title.includes("chill"),
  `pace=${byId.quiet_reader.brain.pacing} title=${byId.quiet_reader.prof.title}`,
);
check(
  "quiet_reader reduces dismissals (w4 > w1)",
  byId.quiet_reader.w4 > byId.quiet_reader.w1,
  `w1=${byId.quiet_reader.w1.toFixed(2)} w4=${byId.quiet_reader.w4.toFixed(2)}`,
);
check(
  "social_butterfly speeds up pacing < 0.85x and rises social trait",
  byId.social_butterfly.brain.pacing < 0.85 && byId.social_butterfly.brain.traits.social > 0.65,
  `pace=${byId.social_butterfly.brain.pacing} social=${byId.social_butterfly.brain.traits.social}`,
);
check(
  "playful_clicker becomes 'Thánh tấu hài nhí', favors dance sub-move and right zone",
  byId.playful_clicker.prof.title === "Thánh tấu hài nhí" &&
    getFavoriteMove(byId.playful_clicker.brain) === "dance" &&
    getPreferredZone(byId.playful_clicker.brain) === "right",
  `title=${byId.playful_clicker.prof.title} fav=${getFavoriteMove(byId.playful_clicker.brain)} zone=${getPreferredZone(byId.playful_clicker.brain)}`,
);
check(
  "social_butterfly vs playful_clicker traits stay cleanly separated (no 95/95 saturation tie)",
  byId.social_butterfly.brain.traits.social > byId.social_butterfly.brain.traits.playful + 0.05 &&
    byId.playful_clicker.brain.traits.playful > byId.playful_clicker.brain.traits.social + 0.08,
  `sb=(So:${byId.social_butterfly.brain.traits.social.toFixed(2)},P:${byId.social_butterfly.brain.traits.playful.toFixed(2)}) pc=(So:${byId.playful_clicker.brain.traits.social.toFixed(2)},P:${byId.playful_clicker.brain.traits.playful.toFixed(2)})`,
);
check(
  "stuck_beginner improves reward and stays calm (pacing >= 1.0x) instead of going hyper",
  byId.stuck_beginner.w4 > byId.stuck_beginner.w1 && byId.stuck_beginner.brain.pacing >= 1.0,
  `w1=${byId.stuck_beginner.w1.toFixed(2)} w4=${byId.stuck_beginner.w4.toFixed(2)} pace=${byId.stuck_beginner.brain.pacing}`,
);
check(
  "passive_afk has zero spurious RL updates and neutral baseline",
  byId.passive_afk.brain.totalUpdates === 0 && Math.abs(byId.passive_afk.brain.avgReward) < 0.01,
  `upd=${byId.passive_afk.brain.totalUpdates} avgR=${byId.passive_afk.brain.avgReward}`,
);
check(
  "schedule_shifter adapts peak slot from morning (2) to night (7)",
  byId.schedule_shifter.prof.peakSlot === 7,
  `peak=${byId.schedule_shifter.prof.peakSlot}`,
);

console.log(`\nsimulation: ${11 - failed} passed, ${failed} failed.`);
if (failed > 0) process.exit(1);
