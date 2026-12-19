import assert from "node:assert/strict";
import prisma from "../../utils/prisma";
import {
  addTeacherDailyStudyItem,
  autoCompleteDailyStudyItems,
  completeDailyStudyItem,
  generateDailyStudyPlanForStudent,
  sanitizeActionUrl,
  skipDailyStudyItem,
  vietnamDateKey,
} from "../dailyStudyPlan";

async function run() {
  // 1) URL validation safety
  assert.equal(sanitizeActionUrl("/problems/abc"), "/problems/abc");
  assert.equal(sanitizeActionUrl("/materials/videos/course--cpp-co-ban--01"), "/materials/videos/course--cpp-co-ban--01");
  assert.equal(sanitizeActionUrl("javascript:alert(1)"), null);
  assert.equal(sanitizeActionUrl("//evil.example/phish"), null);
  assert.equal(sanitizeActionUrl("https://evil.example"), null);
  assert.equal(sanitizeActionUrl(""), null);

  // 2) Full DB lifecycle test on an isolated temporary student (cleaned up in finally)
  const email = `unit-plan-${Date.now()}@local.test`;
  const user = await prisma.user.create({
    data: {
      fullName: "Unit Plan Student",
      email,
      passwordHash: "unit-test-hash",
      role: "student",
      status: "active",
    },
  });

  try {
    const day = vietnamDateKey();

    // Cold-start plan must NOT be empty and must NOT assign project studio stages!
    const initial = await generateDailyStudyPlanForStudent(user.id, { day, useAi: false });
    assert.ok(initial, "Initial plan should exist");
    assert.ok(initial.items.length >= 2, `Cold-start plan should have >=2 items, got ${initial.items.length}`);
    assert.notEqual(initial.status, "empty");
    assert.equal(
      initial.items.some((i) => i.category === "project"),
      false,
      "Auto-generated daily study plans must NOT include Project Studio items",
    );
    assert.equal(
      initial.items.some((i) => i.category === "style_drill"),
      false,
      "Auto-generated daily study plans must NOT spam style_drill items",
    );

    // Pin a teacher video item and regenerate — pinned item MUST survive
    const afterAdd = await addTeacherDailyStudyItem(user.id, user.id, {
      day,
      category: "video",
      title: "Unit Test Video Mission",
      videoKey: "course--unit-test--01",
      actionUrl: "/materials/videos/course--cpp-co-ban--01",
      estimatedMinutes: 7,
      pinnedByTeacher: true,
    });
    const pinnedItem = afterAdd.items.find((i) => i.videoKey === "course--unit-test--01");
    assert.ok(pinnedItem && pinnedItem.pinnedByTeacher, "Pinned teacher item should be created");

    const afterRegen = await generateDailyStudyPlanForStudent(user.id, {
      day,
      forceRegenerate: true,
      useAi: false,
    });
    assert.ok(afterRegen, "Regenerated plan should exist");
    assert.ok(
      afterRegen.items.some((i) => i.videoKey === "course--unit-test--01"),
      "Pinned teacher item must survive regeneration",
    );

    // Auto-complete pinned video item twice — must award XP only once!
    const matched1 = await autoCompleteDailyStudyItems(user.id, { videoKey: "course--unit-test--01" });
    assert.equal(matched1, 1);
    const afterAuto = await prisma.dailyStudyItem.findUnique({ where: { id: pinnedItem.id } });
    assert.equal(afterAuto?.status, "completed");
    assert.equal(afterAuto?.verifiedByActivity, true);
    assert.equal(afterAuto?.xpAwarded, 15);

    const matched2 = await autoCompleteDailyStudyItems(user.id, { videoKey: "course--unit-test--01" });
    assert.equal(matched2, 0, "Already completed item should not re-trigger auto-complete");

    const xpBeforeDouble = (await prisma.user.findUnique({ where: { id: user.id }, select: { xp: true } }))!.xp;
    await completeDailyStudyItem(user.id, pinnedItem.id, { verifiedByActivity: true });
    const xpAfterDouble = (await prisma.user.findUnique({ where: { id: user.id }, select: { xp: true } }))!.xp;
    assert.equal(xpAfterDouble, xpBeforeDouble, "Double-completing an item must award 0 extra XP");

    // Skip remaining items except last, then complete last -> plan completes with bonus!
    const currentPlan = await prisma.dailyStudyPlan.findUnique({
      where: { userId_day: { userId: user.id, day } },
      include: { items: true },
    });
    const remaining = currentPlan!.items.filter((i) => i.status !== "completed" && i.status !== "skipped");
    for (let i = 0; i < remaining.length - 1; i += 1) {
      await skipDailyStudyItem(user.id, remaining[i].id);
    }
    if (remaining.length > 0) {
      await completeDailyStudyItem(user.id, remaining[remaining.length - 1].id);
    }

    const finalPlan = await prisma.dailyStudyPlan.findUnique({ where: { userId_day: { userId: user.id, day } } });
    assert.equal(finalPlan?.status, "completed");
    assert.equal(finalPlan?.xpRewarded, true);

    const finalUser = await prisma.user.findUnique({ where: { id: user.id }, select: { xp: true, tokenBalance: true } });
    assert.ok(finalUser!.xp >= 40, `Expected XP >= 40 (item + completion bonus), got ${finalUser!.xp}`);
    assert.ok(finalUser!.tokenBalance >= 5, `Expected tokens >= 5 bonus, got ${finalUser!.tokenBalance}`);

    console.log("dailyStudyPlan tests passed!");
  } finally {
    await prisma.user.deleteMany({ where: { id: user.id } });
    await prisma.$disconnect();
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
