import assert from "node:assert/strict";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { getLevelFromXp, getLevelInfo, getXpForLevel } from "../xp";
import { CHECKLISTS, matchesChecklistItem } from "../../data/checklist";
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

console.log("upgradeFixes.test.ts: ALL PASSED");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
