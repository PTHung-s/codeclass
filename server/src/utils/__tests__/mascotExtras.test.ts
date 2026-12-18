import {
  CHEER_BY_ID,
  MASCOT_CHEER_PRESETS,
  MASCOT_SNACKS,
  MAX_SNACK_STACK,
  SNACK_BY_ID,
  getAffectionInfo,
  parseSnacks,
} from "../mascotExtras";
import { sanitizeServerBrain, summarizeBrainBadge } from "../mascotBrain";

let pass = 0;
let fail = 0;
function check(name: string, cond: boolean) {
  if (cond) {
    pass++;
    console.log(`  ✓ ${name}`);
  } else {
    fail++;
    console.error(`  ✗ ${name}`);
  }
}

console.log("\n── Mascot snacks, affection, cheer & journal ──");

check("3 snacks defined with positive costs and energy gains", MASCOT_SNACKS.length === 3 && MASCOT_SNACKS.every((s) => s.cost > 0 && s.energyGain > 0));
check("coffee gives 30m night calm buff", SNACK_BY_ID.get("coffee")?.calmNightMin === 30);
check("5 cheer presets with unique ids and valid scenes", MASCOT_CHEER_PRESETS.length === 5 && CHEER_BY_ID.size === 5);

check("parseSnacks handles empty/corrupt/negative/overflow safely", (() => {
  const e = parseSnacks("");
  const c = parseSnacks("{bad");
  const d = parseSnacks(JSON.stringify({ cookie: 9999, matcha: -5, coffee: 2.9, evil: 100 }));
  return e.cookie === 0 && c.matcha === 0 && d.cookie === MAX_SNACK_STACK && d.matcha === 0 && d.coffee === 2 && !("evil" in d);
})());

check("getAffectionInfo progresses cleanly across levels 1..10", (() => {
  const l1 = getAffectionInfo(0);
  const l2 = getAffectionInfo(30);
  const l3 = getAffectionInfo(80);
  const l10 = getAffectionInfo(2500);
  const neg = getAffectionInfo(-20);
  return l1.level === 1 && l2.level === 2 && l3.level === 3 && l10.level === 10 && l10.nextTarget === null && l10.progress === 100 && neg.level === 1;
})());

const now = 1_750_000_000_000;
const b = sanitizeServerBrain(
  {
    v: 2,
    totalUpdates: 30,
    traits: { studious: 0.85, social: 0.4, playful: 0.4, chill: 0.5, chatty: 0.4 },
    hourActivity: [0, 0, 0, 0, 0, 0, 2, 12],
    stats: { firstSeenDay: "2026-12-10", lastSeenDay: "2026-12-17", daysTogether: 8, acTogether: 12 },
    journal: [
      { day: "2026-12-17", ac: 9999, code: 3, meetups: -2, pokes: 4, snacks: 1, topSlot: 7, injected: "evil" },
      { day: "bad-date", ac: 1, code: 1 },
    ],
  },
  now,
);
check(
  "sanitizes journal entries (clamps ints, drops invalid dates & extra keys)",
  b !== null && b.journal.length === 1 && b.journal[0].ac === 500 && b.journal[0].meetups === 0 && !("injected" in b.journal[0]),
);

const badge = summarizeBrainBadge(JSON.stringify(b), 85, (p) => getAffectionInfo(p).level);
check(
  "summarizeBrainBadge returns safe compact badge for leaderboard tooltip",
  badge.title === "Cú đêm chăm code" && badge.daysTogether === 8 && badge.acTogether === 12 && badge.affectionLevel === 3,
);

console.log(`\nmascotExtras tests: ${pass} passed, ${fail} failed.`);
process.exit(fail > 0 ? 1 : 0);
