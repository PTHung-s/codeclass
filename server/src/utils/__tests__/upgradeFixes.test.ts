import assert from "node:assert/strict";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { getLevelFromXp, getLevelInfo, getXpForLevel } from "../xp";
import { CHECKLISTS, assignFoundationProblems, difficultyRank, matchesChecklistItem } from "../../data/checklist";
import { parseTestCases } from "../pythonRunner";

async function main() {
const clientLevelsUrl = pathToFileURL(path.resolve(__dirname, "../../../../client/src/lib/levels.ts")).href;
const { getLevelInfo: getClientLevelInfo } = (await import(clientLevelsUrl)) as {
  getLevelInfo: typeof getLevelInfo;
};

// 1. Level math parity & Grandmaster Lv36+ clamp (no "undefined")
for (const xp of [-50, 0, 9, 10, 39, 40, 240, 250, 8990, 9000, 12250, 98010, 150000, 999999]) {
  const s = getLevelInfo(xp);
  const c = getClientLevelInfo(xp);
  assert.equal(s.level, c.level, `level mismatch at xp=${xp}`);
  assert.equal(s.league, c.league, `league mismatch at xp=${xp}`);
  assert.equal(s.subTier, c.subTier, `subTier mismatch at xp=${xp}`);
  assert.equal(s.levelTitle, c.levelTitle, `levelTitle mismatch at xp=${xp}`);
  assert.equal(s.levelProgress, c.levelProgress, `levelProgress mismatch at xp=${xp}`);
  assert.ok(!s.levelTitle.includes("undefined"), `undefined in levelTitle: ${s.levelTitle}`);
  assert.ok(["V", "IV", "III", "II", "I"].includes(s.subTier), `invalid subTier: ${s.subTier}`);
  assert.ok(s.levelProgress >= 0 && s.levelProgress <= 100, `progress out of range: ${s.levelProgress}`);
}
assert.equal(getLevelFromXp(getXpForLevel(100)), 100);
assert.equal(getLevelInfo(getXpForLevel(100)).levelTitle, "Grandmaster I");
assert.equal(getLevelInfo(getXpForLevel(31)).levelTitle, "Grandmaster V");
assert.equal(getLevelInfo(getXpForLevel(35)).levelTitle, "Grandmaster I");
assert.equal(getLevelInfo(getXpForLevel(36)).levelTitle, "Grandmaster I");
assert.equal(getLevelInfo(getXpForLevel(2) + 15).levelProgress, 50); // Lv2: 10..40, 25 is 50%

// 2. Checklist exact/alias matching (no substring false positives)
const flatItems = CHECKLISTS.flatMap((g) => g.items);
const byId = new Map(flatItems.map((i) => [i.id, i]));
assert.equal(matchesChecklistItem(["Bellman-Ford"], byId.get("for-loop")!), false, "For must not match Bellman-Ford");
assert.equal(matchesChecklistItem(["Bao hàm loại trừ"], byId.get("function")!), false, "Hàm must not match Bao hàm loại trừ");
assert.equal(matchesChecklistItem(["Bất biến"], byId.get("variables")!), false, "Biến must not match Bất biến");
assert.equal(matchesChecklistItem(["Rẽ nhánh"], byId.get("if-else")!), true, "If-Else must match Rẽ nhánh");
assert.equal(matchesChecklistItem(["If-Else"], byId.get("if-else")!), true, "If-Else must match legacy If-Else");
assert.equal(matchesChecklistItem(["map-set"], byId.get("dict-set")!), true, "Dict must match map-set");
assert.equal(matchesChecklistItem(["hash map"], byId.get("dict-set")!), true, "Dict must match hash map");
assert.equal(matchesChecklistItem(["vòng lặp"], byId.get("for-loop")!), true, "For must match vòng lặp");
assert.equal(matchesChecklistItem(["BIT-Fenwick"], byId.get("bit-fenwick")!), true, "BIT must match BIT-Fenwick");
assert.equal(matchesChecklistItem(["Thao tác BIT"], byId.get("bit-fenwick")!), false, "BIT must not match Thao tác BIT");
assert.equal(matchesChecklistItem(["Bellman-Ford"], byId.get("dijkstra")!), true, "Dijkstra must include Bellman-Ford");
assert.equal(matchesChecklistItem(["Xâu ký tự"], byId.get("string")!), true, "String must match Xâu ký tự");
assert.equal(matchesChecklistItem(["Dãy số"], byId.get("list")!), true, "List must match Dãy số");
assert.ok(difficultyRank("easy") < difficultyRank("medium") && difficultyRank("medium") < difficultyRank("hard"), "difficultyRank must sort easy < medium < hard");

const basicItems = CHECKLISTS[0].items;
const buckets = assignFoundationProblems(
  [
    { id: "p1", tags: ["Cơ bản", "If-Else"] },
    { id: "p2", tags: ["Cơ bản"] },
    { id: "p3", tags: ["Mảng", "Tần suất"] },
    { id: "p4", tags: ["Cơ bản", "Xâu ký tự"] },
  ],
  basicItems,
);
assert.deepEqual(buckets.get("if-else")!.map((p) => p.id), ["p1"], "specific tag must beat generic Cơ bản");
assert.deepEqual(buckets.get("print")!.map((p) => p.id), ["p2"], "generic Cơ bản falls back to print");
assert.deepEqual(buckets.get("dict-set")!.map((p) => p.id), ["p3"], "dict-set beats list for Tần suất");
assert.deepEqual(buckets.get("string")!.map((p) => p.id), ["p4"], "Xâu ký tự assigned to string");

// 3. parseTestCases resilience on malformed JSON
assert.deepEqual(parseTestCases(null), []);
assert.deepEqual(parseTestCases(""), []);
assert.deepEqual(parseTestCases("{not valid json"), []);
assert.deepEqual(parseTestCases('{"not":"array"}'), []);
const valid = parseTestCases('[{"input":"1 2","output":"3"},null,{"input":42,"output":"ok","hidden":true}]');
assert.equal(valid.length, 2);
assert.equal(valid[0].output, "3");
assert.equal(valid[1].input, "");
assert.equal(valid[1].hidden, true);

// 4. Mastery rank ladder (independent of XP, self-practice cap at Tier 4, verified Tiers 5..8)
const {
  MASTERY_RANKS,
  evaluateMasteryRank,
  compareStudentClimb,
  computeClassPercentile,
} = await import("../../data/masteryRanks");
assert.equal(MASTERY_RANKS.length, 8, "8 mastery ranks defined");

const emptyEval = evaluateMasteryRank({ totalAc: 0, foundationAc: 0, tier1Ac: 0, tier2Ac: 0, tier3Ac: 0, tier4Ac: 0, hardAc: 0, completedPacks: 0 }, 0);
assert.equal(emptyEval.currentTier, 1);
assert.equal(emptyEval.treeAltitude, 0);
assert.equal(emptyEval.pendingPromotionTier, null);

// High AC at home without verification caps at Tier 4 and flags pendingPromotionTier
const homeGrinder = evaluateMasteryRank({ totalAc: 150, foundationAc: 60, tier1Ac: 30, tier2Ac: 35, tier3Ac: 15, tier4Ac: 10, hardAc: 5, completedPacks: 4 }, 0);
assert.equal(homeGrinder.eligibleTier, 6, "eligible for Tier 6 by AC");
assert.equal(homeGrinder.currentTier, 4, "capped at Tier 4 without verification");
assert.equal(homeGrinder.pendingPromotionTier, 6, "flagged as pending promotion to Tier 6");
assert.equal(homeGrinder.progressToNext <= 0.95, true, "stops before Tier 5 gate");

// Once verified at Tier 5, unlocks Tier 5 and keeps pendingPromotionTier = 6
const verified5 = evaluateMasteryRank({ totalAc: 150, foundationAc: 60, tier1Ac: 30, tier2Ac: 35, tier3Ac: 15, tier4Ac: 10, hardAc: 5, completedPacks: 4 }, 5);
assert.equal(verified5.currentTier, 5);
assert.equal(verified5.isCurrentVerified, true);
assert.equal(verified5.pendingPromotionTier, 6);

// Transfer Olympiad student verified directly at Tier 7
const transfer7 = evaluateMasteryRank({ totalAc: 2, foundationAc: 0, tier1Ac: 0, tier2Ac: 0, tier3Ac: 0, tier4Ac: 2, hardAc: 2, completedPacks: 0 }, 7);
assert.equal(transfer7.currentTier, 7);
assert.equal(transfer7.pendingPromotionTier, null);

// Deterministic sort & percentile
const sortedClimb = [
  { currentTier: 2, progressToNext: 0.4, totalAc: 10, tier4Ac: 0, tier3Ac: 0, userId: "b" },
  { currentTier: 4, progressToNext: 0.1, totalAc: 45, tier4Ac: 0, tier3Ac: 0, userId: "a" },
  { currentTier: 2, progressToNext: 0.8, totalAc: 18, tier4Ac: 0, tier3Ac: 0, userId: "c" },
].sort(compareStudentClimb);
assert.deepEqual(sortedClimb.map((x) => x.userId), ["a", "c", "b"]);
assert.equal(computeClassPercentile(2, 3), 100);
assert.equal(computeClassPercentile(1, 3), 50);
assert.equal(computeClassPercentile(0, 3), 0);

// 5. Streak XP daily cap constant & purple league tailwind fix
const { STREAK_XP_DAILY_CAP } = await import("../xpLedger");
assert.equal(STREAK_XP_DAILY_CAP, 30, "streak XP capped at 30/day");

console.log("upgradeFixes.test.ts: ALL PASSED");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
