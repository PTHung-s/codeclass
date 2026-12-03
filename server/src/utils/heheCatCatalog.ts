import stickers from "../data/heheCatStickers.json";

export const HEHE_CAT_BANNER = "hehe-cat";

export const HEHE_CAT_STICKERS = stickers.map(({ duplicateOf, ...sticker }) => ({
  ...sticker,
  id: `tenor-${sticker.id}`,
  category: HEHE_CAT_BANNER,
  isGachaReward: !duplicateOf,
}));

export const HEHE_CAT_DUPLICATE_IDS = HEHE_CAT_STICKERS
  .filter((sticker) => !sticker.isGachaReward)
  .map((sticker) => sticker.id);

export const HEHE_CAT_STICKER_BY_URL = new Map(HEHE_CAT_STICKERS.map((sticker) => [sticker.imageUrl, sticker]));
