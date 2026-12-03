import prisma from "./prisma";
import { GACHA_COST_X1, GACHA_COST_X10, GEM_RATES, getHeheCatPool, rollGachaPack } from "./gachaEngine";
import { HEHE_CAT_BANNER } from "./heheCatCatalog";

export function rollHeheCatPack(userId: string, count: 1 | 10) {
  const cost = count === 10 ? GACHA_COST_X10 : GACHA_COST_X1;

  return prisma.$transaction(async (tx) => {
    const pool = getHeheCatPool(await tx.chatSticker.findMany({
      where: { category: HEHE_CAT_BANNER, isGachaReward: true },
    }));
    if (!pool.length) return { status: 409, data: { error: "Gói Hehe Cat tạm thời chưa mở." } };

    const user = await tx.user.findUnique({
      where: { id: userId },
      select: { tokenBalance: true, gachaPity: true, unlockedStickers: true },
    });
    if (!user) return { status: 404, data: { error: "Không tìm thấy người dùng." } };

    const debited = await tx.user.updateMany({
      where: { id: userId, tokenBalance: { gte: cost } },
      data: { tokenBalance: { decrement: cost } },
    });
    if (!debited.count) {
      return { status: 400, data: { error: `Cần ${cost} Vàng để mở gói Hehe Cat x${count}.`, cost, balance: user.tokenBalance } };
    }

    const { cards, nextPity } = await rollGachaPack(user.gachaPity, count, pool);
    const owned = new Set<string>(JSON.parse(user.unlockedStickers || "[]"));
    let gemsEarned = 0;
    const rewards = cards.map((card, index) => {
      if (!card.stickerId) throw new Error("Hehe Cat reward requires a sticker ID");
      const duplicateGems = owned.has(card.stickerId) ? GEM_RATES[card.rarity] : 0;
      owned.add(card.stickerId);
      gemsEarned += duplicateGems;
      return { ...card, uniqueId: `${card.id}-${index}`, gemsEarned: duplicateGems };
    });

    const updated = await tx.user.update({
      where: { id: userId },
      data: {
        gachaPity: nextPity,
        unlockedStickers: JSON.stringify([...owned]),
        gemBalance: { increment: gemsEarned },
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
        description: `Mở gói Hehe Cat x${count}`,
        refType: "gacha",
        refId: HEHE_CAT_BANNER,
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
        costTokens: cost / count,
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
        unlockedStickers: [...owned],
        gemsEarned,
        gemBalance: updated.gemBalance,
      },
    };
  });
}
