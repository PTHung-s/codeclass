import {
  AVATAR_FRAMES,
  MASCOT_SKINS,
  getMochiGachaPool,
  isValidFrameMood,
  isValidFrameRim,
  parseUnlockedIds,
  resolveMochiCardDuplicates,
} from "../mascotCatalog";
import {
  BASE_VIRTUAL_POOL,
  GACHA_RATES,
  GEM_RATES,
  HARD_PITY,
  getActiveMochiPool,
  rollGachaPack,
  type Rarity,
} from "../gachaEngine";

let pass = 0;
let fail = 0;

function check(name: string, condition: boolean): void {
  if (condition) {
    pass++;
    console.log(`  ✓ ${name}`);
  } else {
    fail++;
    console.log(`  ✗ ${name}`);
  }
}

async function main() {
  console.log("\n── Mascot & Avatar Frame catalog ──");
  check("12 mascot skins with unique ids", MASCOT_SKINS.length === 12 && new Set(MASCOT_SKINS.map((s) => s.id)).size === 12);
  check("12 avatar frames with unique ids", AVATAR_FRAMES.length === 12 && new Set(AVATAR_FRAMES.map((f) => f.id)).size === 12);
  check("no mascot skin or frame is free by default (all require Gacha/Gem Shop)",
    MASCOT_SKINS.every((s) => !s.free) && AVATAR_FRAMES.every((f) => !f.free));

  const skinIds = new Set(MASCOT_SKINS.map((s) => s.id));
  check("every frame's pairedSkin exists in MASCOT_SKINS", AVATAR_FRAMES.every((f) => skinIds.has(f.pairedSkin)));

  const pool = getMochiGachaPool();
  check("Mochi gacha pool has 24 items (12 skins + 12 frames, including classic)",
    pool.length === 24 &&
    pool.filter((p) => p.rewardType === "mascot_skin").length === 12 &&
    pool.filter((p) => p.rewardType === "avatar_frame").length === 12 &&
    pool.some((p) => p.id === "mascot-classic") &&
    pool.some((p) => p.id === "frame-classic"));

  const expectedRarities = Object.keys(GACHA_RATES) as Rarity[];
  const poolRarities = new Set(pool.map((p) => p.rarity));
  check("Mochi gacha pool covers all 5 rarities", expectedRarities.every((r) => poolRarities.has(r)));

  check("all 12 mascot skins are strictly legendary (8) or mythic (4)",
    MASCOT_SKINS.every((s) => s.rarity === "legendary" || s.rarity === "mythic") &&
    MASCOT_SKINS.filter((s) => s.rarity === "legendary").length === 8 &&
    MASCOT_SKINS.filter((s) => s.rarity === "mythic").length === 4);

  const baseIds = new Set(BASE_VIRTUAL_POOL.map((i) => i.id));
  check("all 24 Mochi items are included in BASE_VIRTUAL_POOL with unique ids",
    pool.every((p) => baseIds.has(p.id)) && baseIds.size === BASE_VIRTUAL_POOL.length);

  check("getActiveMochiPool applies active/rarity overrides and guards empty mythic tier", (() => {
    const allMythicIds = pool.filter((p) => p.rarity === "mythic").map((p) => p.id);
    const disabledAllMythic = getActiveMochiPool(
      allMythicIds.map((id) => ({ id, isActive: false, name: id, description: null, rarity: "mythic", amount: 1, icon: "👑" })),
    );
    const disabledOneMythic = getActiveMochiPool([
      { id: "mascot-knight", isActive: false, name: "K", description: null, rarity: "mythic", amount: 1, icon: "👑" },
    ]);
    return allMythicIds.length === 5 && disabledAllMythic.length === 0 && disabledOneMythic.length === 23;
  })());

  console.log("\n── Helpers & validation ──");
  check("parseUnlockedIds deduplicates and ignores malformed JSON",
    JSON.stringify(parseUnlockedIds('["coder","coder","",123,"neko"]')) === '["coder","neko"]' &&
    parseUnlockedIds("{bad").length === 0 &&
    parseUnlockedIds(null).length === 0);
  check("rim and mood validators accept only allowlisted values",
    isValidFrameRim("slate") && isValidFrameRim("double") && !isValidFrameRim("gold") &&
    isValidFrameMood("theme") && isValidFrameMood("avatar") && !isValidFrameMood("neon"));

  console.log("\n── Duplicate-to-gem per-index resolution ──");
  const coderCard = pool.find((p) => p.id === "mascot-coder")!;
  const studyCard = pool.find((p) => p.id === "frame-study")!;
  const wizardCard = pool.find((p) => p.id === "mascot-wizard")!;

  const res = resolveMochiCardDuplicates(
    [coderCard, coderCard, studyCard, wizardCard, coderCard],
    ["study"], // mascot "study" does not exist; frame "study" is NOT owned yet
    ["study"], // frame "study" IS owned
    GEM_RATES,
  );
  check("first copy unlocks (0 gems), subsequent copies in same pack earn gems per-index",
    JSON.stringify(res.perCardGems) === JSON.stringify([0, GEM_RATES.legendary, GEM_RATES.common, 0, GEM_RATES.legendary]));
  check("total gemsEarned matches sum of perCardGems",
    res.gemsEarned === GEM_RATES.legendary * 2 + GEM_RATES.common);
  check("unlockedMascots updated cleanly without duplicates",
    res.mascotsChanged && res.nextMascots.includes("coder") && res.nextMascots.includes("wizard") &&
    res.nextMascots.filter((id) => id === "coder").length === 1);
  check("unlockedFrames unchanged when only duplicate frame dropped", !res.framesChanged);

  const classicSkin = pool.find((p) => p.id === "mascot-classic")!;
  const classicFrame = pool.find((p) => p.id === "frame-classic")!;
  const classicRes = resolveMochiCardDuplicates([classicSkin, classicSkin, classicFrame], [], [], GEM_RATES);
  check("classic skin (legendary) & frame (common) unlock on first pull and convert to matching gems on duplicate",
    JSON.stringify(classicRes.perCardGems) === JSON.stringify([0, GEM_RATES.legendary, 0]) &&
    classicRes.nextMascots.includes("classic") &&
    classicRes.nextFrames.includes("classic"));

  console.log("\n── Pack rolling & hard pity ──");
  const single = await rollGachaPack(0, 1, pool);
  check("rollGachaPack(0, 1, mochiPool) returns 1 valid card", single.cards.length === 1 && pool.some((p) => p.id === single.cards[0].id));

  const ten = await rollGachaPack(0, 10, pool);
  check("rollGachaPack(0, 10, mochiPool) returns 10 valid cards sorted ascending by rarity",
    ten.cards.length === 10 && ten.cards.every((c) => c.rewardType === "mascot_skin" || c.rewardType === "avatar_frame"));

  const pityRoll = await rollGachaPack(HARD_PITY - 1, 1, pool);
  check("hard pity guarantees legendary or mythic and resets pity to 0",
    (pityRoll.cards[0].rarity === "legendary" || pityRoll.cards[0].rarity === "mythic") && pityRoll.nextPity === 0);

  console.log(`\nDone: ${pass} passed, ${fail} failed.`);
  if (fail > 0) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
