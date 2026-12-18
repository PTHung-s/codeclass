import prisma from "./prisma";
import { GACHA_COST_X1, GACHA_COST_X10, GEM_RATES, getActiveMochiPool, rollGachaPack } from "./gachaEngine";
import { MOCHI_BANNER, parseUnlockedIds, resolveMochiCardDuplicates } from "./mascotCatalog";

export function rollMochiPack(userId: string, count: 1 | 10) {
  const cost = count === 10 ? GACHA_COST_X10 : GACHA_COST_X1;

  return prisma.$transaction(async (tx) => {
    const configs = await tx.gachaVirtualRewardConfig.findMany({
      where: { OR: [{ id: { startsWith: "mascot-" } }, { id: { startsWith: "frame-" } }] },
    });
    const pool = getActiveMochiPool(configs);
    if (!pool.length) {
      return { status: 409, data: { error: "Gói Mochi & Khung tạm thời chưa mở." } };
    }

    const user = await tx.user.findUnique({
      where: { id: userId },
      select: { tokenBalance: true, gachaPity: true, unlockedMascots: true, unlockedFrames: true },
    });
    if (!user) return { status: 404, data: { error: "Không tìm thấy người dùng." } };

    const debited = await tx.user.updateMany({
      where: { id: userId, tokenBalance: { gte: cost } },
      data: { tokenBalance: { decrement: cost } },
    });
    if (!debited.count) {
      return { status: 400, data: { error: `Cần ${cost} Vàng để mở gói Mochi & Khung x${count}.`, cost, balance: user.tokenBalance } };
    }

    const { cards, nextPity } = await rollGachaPack(user.gachaPity, count, pool);
    const initialMascots = parseUnlockedIds(user.unlockedMascots);
    const initialFrames = parseUnlockedIds(user.unlockedFrames);
    const resolved = resolveMochiCardDuplicates(cards, initialMascots, initialFrames, GEM_RATES);
    const stamp = Date.now();
    const rewards = cards.map((card, index) => ({
      ...card,
      uniqueId: `${card.id}-${stamp}-${index}`,
      gemsEarned: resolved.perCardGems[index] || 0,
    }));

    const updated = await tx.user.update({
      where: { id: userId },
      data: {
        gachaPity: nextPity,
        ...(resolved.mascotsChanged ? { unlockedMascots: JSON.stringify(resolved.nextMascots) } : {}),
        ...(resolved.framesChanged ? { unlockedFrames: JSON.stringify(resolved.nextFrames) } : {}),
        ...(resolved.gemsEarned > 0 ? { gemBalance: { increment: resolved.gemsEarned } } : {}),
      },
      select: { tokenBalance: true, xp: true, hintCredits: true, streakFreezes: true, gemBalance: true },
    });

    await tx.tokenTransaction.create({
      data: {
        userId,
        amount: -cost,
        balanceAfter: updated.tokenBalance,
        type: "spend",
        reason: "gacha_roll",
        description: `Mở gói Mochi & Khung x${count}`,
        refType: "gacha",
        refId: MOCHI_BANNER,
      },
    });

    await tx.gachaPull.createMany({
      data: cards.map((card) => ({
        userId,
        rewardId: card.id,
        name: card.name,
        description: card.description,
        rarity: card.rarity,
        rewardType: card.rewardType,
        amount: card.amount,
        icon: card.icon,
        packSize: count,
        costTokens: Math.round(cost / count),
      })),
    });

    return {
      status: 200,
      data: {
        cards: rewards,
        balance: updated.tokenBalance,
        xp: updated.xp,
        pity: nextPity,
        hintCredits: updated.hintCredits,
        streakFreezes: updated.streakFreezes,
        unlockedMascots: resolved.nextMascots,
        unlockedFrames: resolved.nextFrames,
        gemsEarned: resolved.gemsEarned,
        gemBalance: updated.gemBalance,
      },
    };
  });
}
