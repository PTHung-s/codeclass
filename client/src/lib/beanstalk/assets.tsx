import type { CSSProperties } from "react";
import { cn } from "../utils";

export type SpriteCategory = "leaves" | "vine" | "clouds" | "props" | "nature" | "accents" | "ui";

export type SpriteNightTone = "foliage" | "cloud" | "wood" | "stone" | "parchment" | "glow" | "none";

export type SpriteMotion =
  | "none"
  | "sway"
  | "swing"
  | "float"
  | "pulse"
  | "drift"
  | "drift-slow"
  | "flutter";

export type SpriteAnchor = "center" | "top" | "bottom" | "top-left" | "bottom-left" | "bottom-right";

export type BeanstalkSpriteId =
  // Leaves & tendrils (8)
  | "leaf-platform-wide-1"
  | "leaf-platform-wide-2"
  | "leaf-platform-golden"
  | "leaf-platform-sprout"
  | "leaf-small-a"
  | "leaf-small-b"
  | "tendril-curl-a"
  | "tendril-curl-b"
  // Vine, roots & terrain (6)
  | "vine-segment-a"
  | "vine-segment-b"
  | "vine-segment-thin"
  | "vine-roots-base"
  | "earth-mound"
  | "rope-ladder"
  // Clouds & sky island (6)
  | "cloud-island-gold"
  | "cloud-bank-wide"
  | "cloud-puff-large"
  | "cloud-puff-medium"
  | "cloud-puff-small"
  | "cloud-wisp-a"
  // Architecture & props (8)
  | "arch-golden-gate"
  | "arch-cloud-gate"
  | "lantern-brass-lit"
  | "lantern-brass-off"
  | "signpost-wood-blank"
  | "signpost-gold-blank"
  | "treasure-chest-closed"
  | "treasure-chest-open"
  // Nature & magic beans (8)
  | "bean-amber"
  | "bean-jade"
  | "bean-sky"
  | "bean-pod"
  | "mushroom-pair"
  | "flower-white-cluster"
  | "flower-gold-cluster"
  | "flower-meadow-tuft"
  // Magical accents (8)
  | "butterfly-monarch"
  | "bird-nest"
  | "crystal-cluster"
  | "charm-moon-star"
  | "signpost-arrow-wood"
  | "banner-flag-emerald"
  | "trophy-chalice"
  | "jar-fireflies"
  // Storybook UI plaques, ribbons & medallions (11)
  | "plaque-wood-wide"
  | "plaque-wood-wide-alt"
  | "plaque-gold-wide"
  | "ribbon-cloud-divider"
  | "medal-bronze"
  | "medal-emerald"
  | "medal-sapphire"
  | "medal-gold"
  | "tag-exam-scroll"
  | "badge-leaf-tag"
  | "badge-wood-tag";

export interface SpriteMeta {
  id: BeanstalkSpriteId;
  src: string;
  width: number;
  height: number;
  bytes: number;
  category: SpriteCategory;
  label: string;
  nightTone: SpriteNightTone;
}

export const SKY_BACKDROPS = {
  day: "/beanstalk/sky-day.webp",
  night: "/beanstalk/sky-night.webp",
  width: 756,
  height: 1344,
  /** Slightly taller than 9:16 so hanging plaques beneath every leaf have generous sky clearance. */
  aspectRatio: "756 / 1480",
} as const;

export const SPRITE_CATEGORIES: Array<{ id: "all" | SpriteCategory; label: string }> = [
  { id: "all", label: "Tất cả" },
  { id: "leaves", label: "Lá & Tua cuốn" },
  { id: "vine", label: "Thân, Gốc & Thang" },
  { id: "clouds", label: "Mây & Đảo đỉnh" },
  { id: "props", label: "Cổng, Đèn & Biển" },
  { id: "nature", label: "Hạt đậu & Hoa cỏ" },
  { id: "accents", label: "Phụ kiện phép thuật" },
  { id: "ui", label: "Biển bảng & Huy chương" },
];

export const SPRITE_CATALOG: Record<BeanstalkSpriteId, SpriteMeta> = {
  // Leaves & tendrils
  "leaf-platform-wide-1": {
    id: "leaf-platform-wide-1",
    src: "/beanstalk/sprites/leaf-platform-wide-1.webp",
    width: 270,
    height: 166,
    bytes: 8830,
    category: "leaves",
    label: "Bậc lá ngọc có hoa trắng",
    nightTone: "foliage",
  },
  "leaf-platform-wide-2": {
    id: "leaf-platform-wide-2",
    src: "/beanstalk/sprites/leaf-platform-wide-2.webp",
    width: 266,
    height: 169,
    bytes: 8822,
    category: "leaves",
    label: "Bậc lá xanh có giọt sương",
    nightTone: "foliage",
  },
  "leaf-platform-golden": {
    id: "leaf-platform-golden",
    src: "/beanstalk/sprites/leaf-platform-golden.webp",
    width: 272,
    height: 179,
    bytes: 8862,
    category: "leaves",
    label: "Bậc lá ánh vàng đỉnh cao",
    nightTone: "foliage",
  },
  "leaf-platform-sprout": {
    id: "leaf-platform-sprout",
    src: "/beanstalk/sprites/leaf-platform-sprout.webp",
    width: 241,
    height: 142,
    bytes: 6586,
    category: "leaves",
    label: "Bậc lá non khởi hành",
    nightTone: "foliage",
  },
  "leaf-small-a": {
    id: "leaf-small-a",
    src: "/beanstalk/sprites/leaf-small-a.webp",
    width: 135,
    height: 158,
    bytes: 4632,
    category: "leaves",
    label: "Lá đơn trang trí",
    nightTone: "foliage",
  },
  "leaf-small-b": {
    id: "leaf-small-b",
    src: "/beanstalk/sprites/leaf-small-b.webp",
    width: 184,
    height: 146,
    bytes: 5266,
    category: "leaves",
    label: "Cặp lá mầm đôi",
    nightTone: "foliage",
  },
  "tendril-curl-a": {
    id: "tendril-curl-a",
    src: "/beanstalk/sprites/tendril-curl-a.webp",
    width: 141,
    height: 162,
    bytes: 5176,
    category: "leaves",
    label: "Tua cuốn xoắn đơn",
    nightTone: "foliage",
  },
  "tendril-curl-b": {
    id: "tendril-curl-b",
    src: "/beanstalk/sprites/tendril-curl-b.webp",
    width: 187,
    height: 160,
    bytes: 6144,
    category: "leaves",
    label: "Tua cuốn kép có chồi",
    nightTone: "foliage",
  },

  // Vine, roots & terrain
  "vine-segment-a": {
    id: "vine-segment-a",
    src: "/beanstalk/sprites/vine-segment-a.webp",
    width: 191,
    height: 354,
    bytes: 15334,
    category: "vine",
    label: "Đoạn thân dày (tầng dưới)",
    nightTone: "foliage",
  },
  "vine-segment-b": {
    id: "vine-segment-b",
    src: "/beanstalk/sprites/vine-segment-b.webp",
    width: 137,
    height: 352,
    bytes: 13900,
    category: "vine",
    label: "Đoạn thân xoắn kép (tầng giữa)",
    nightTone: "foliage",
  },
  "vine-segment-thin": {
    id: "vine-segment-thin",
    src: "/beanstalk/sprites/vine-segment-thin.webp",
    width: 142,
    height: 349,
    bytes: 11594,
    category: "vine",
    label: "Đoạn thân mảnh ánh vàng (đỉnh)",
    nightTone: "foliage",
  },
  "vine-roots-base": {
    id: "vine-roots-base",
    src: "/beanstalk/sprites/vine-roots-base.webp",
    width: 355,
    height: 248,
    bytes: 16838,
    category: "vine",
    label: "Gốc rễ cổ thụ bám rêu",
    nightTone: "wood",
  },
  "earth-mound": {
    id: "earth-mound",
    src: "/beanstalk/sprites/earth-mound.webp",
    width: 377,
    height: 177,
    bytes: 14316,
    category: "vine",
    label: "Mô đất cỏ thảo nguyên",
    nightTone: "foliage",
  },
  "rope-ladder": {
    id: "rope-ladder",
    src: "/beanstalk/sprites/rope-ladder.webp",
    width: 150,
    height: 370,
    bytes: 14894,
    category: "vine",
    label: "Thang dây gỗ 5 bậc",
    nightTone: "wood",
  },

  // Clouds & sky island
  "cloud-island-gold": {
    id: "cloud-island-gold",
    src: "/beanstalk/sprites/cloud-island-gold.webp",
    width: 362,
    height: 157,
    bytes: 14688,
    category: "clouds",
    label: "Đảo mây viền lá vàng (Bậc 8)",
    nightTone: "cloud",
  },
  "cloud-bank-wide": {
    id: "cloud-bank-wide",
    src: "/beanstalk/sprites/cloud-bank-wide.webp",
    width: 365,
    height: 141,
    bytes: 7272,
    category: "clouds",
    label: "Dải mây tầng trải rộng",
    nightTone: "cloud",
  },
  "cloud-puff-large": {
    id: "cloud-puff-large",
    src: "/beanstalk/sprites/cloud-puff-large.webp",
    width: 306,
    height: 181,
    bytes: 7176,
    category: "clouds",
    label: "Cụm mây bông lớn",
    nightTone: "cloud",
  },
  "cloud-puff-medium": {
    id: "cloud-puff-medium",
    src: "/beanstalk/sprites/cloud-puff-medium.webp",
    width: 310,
    height: 169,
    bytes: 6762,
    category: "clouds",
    label: "Cụm mây bông vừa",
    nightTone: "cloud",
  },
  "cloud-puff-small": {
    id: "cloud-puff-small",
    src: "/beanstalk/sprites/cloud-puff-small.webp",
    width: 206,
    height: 149,
    bytes: 4924,
    category: "clouds",
    label: "Đám mây nhỏ tròn",
    nightTone: "cloud",
  },
  "cloud-wisp-a": {
    id: "cloud-wisp-a",
    src: "/beanstalk/sprites/cloud-wisp-a.webp",
    width: 339,
    height: 102,
    bytes: 4966,
    category: "clouds",
    label: "Dải mây mỏng trôi nhẹ",
    nightTone: "cloud",
  },

  // Architecture & props
  "arch-golden-gate": {
    id: "arch-golden-gate",
    src: "/beanstalk/sprites/arch-golden-gate.webp",
    width: 278,
    height: 375,
    bytes: 27714,
    category: "props",
    label: "Cổng vòm đá vàng leo dây",
    nightTone: "stone",
  },
  "arch-cloud-gate": {
    id: "arch-cloud-gate",
    src: "/beanstalk/sprites/arch-cloud-gate.webp",
    width: 254,
    height: 302,
    bytes: 40880,
    category: "props",
    label: "Cổng sắt tầng mây có khóa",
    nightTone: "stone",
  },
  "lantern-brass-lit": {
    id: "lantern-brass-lit",
    src: "/beanstalk/sprites/lantern-brass-lit.webp",
    width: 175,
    height: 349,
    bytes: 12266,
    category: "props",
    label: "Đèn lồng đồng (đang sáng)",
    nightTone: "glow",
  },
  "lantern-brass-off": {
    id: "lantern-brass-off",
    src: "/beanstalk/sprites/lantern-brass-off.webp",
    width: 175,
    height: 348,
    bytes: 12436,
    category: "props",
    label: "Đèn lồng đồng (đã tắt)",
    nightTone: "wood",
  },
  "signpost-wood-blank": {
    id: "signpost-wood-blank",
    src: "/beanstalk/sprites/signpost-wood-blank.webp",
    width: 254,
    height: 207,
    bytes: 9676,
    category: "props",
    label: "Bảng gỗ treo dây (trống)",
    nightTone: "wood",
  },
  "signpost-gold-blank": {
    id: "signpost-gold-blank",
    src: "/beanstalk/sprites/signpost-gold-blank.webp",
    width: 276,
    height: 192,
    bytes: 11452,
    category: "props",
    label: "Khung giấy da viền vàng (trống)",
    nightTone: "stone",
  },
  "treasure-chest-closed": {
    id: "treasure-chest-closed",
    src: "/beanstalk/sprites/treasure-chest-closed.webp",
    width: 231,
    height: 211,
    bytes: 14868,
    category: "props",
    label: "Rương kho báu (đóng)",
    nightTone: "wood",
  },
  "treasure-chest-open": {
    id: "treasure-chest-open",
    src: "/beanstalk/sprites/treasure-chest-open.webp",
    width: 253,
    height: 258,
    bytes: 19926,
    category: "props",
    label: "Rương kho báu (mở đầy vàng)",
    nightTone: "glow",
  },

  // Nature & magic beans
  "bean-amber": {
    id: "bean-amber",
    src: "/beanstalk/sprites/bean-amber.webp",
    width: 207,
    height: 205,
    bytes: 7088,
    category: "nature",
    label: "Hạt đậu thần hổ phách",
    nightTone: "glow",
  },
  "bean-jade": {
    id: "bean-jade",
    src: "/beanstalk/sprites/bean-jade.webp",
    width: 208,
    height: 205,
    bytes: 7842,
    category: "nature",
    label: "Hạt đậu thần ngọc bích",
    nightTone: "glow",
  },
  "bean-sky": {
    id: "bean-sky",
    src: "/beanstalk/sprites/bean-sky.webp",
    width: 207,
    height: 205,
    bytes: 7796,
    category: "nature",
    label: "Hạt đậu thần xanh trời",
    nightTone: "glow",
  },
  "bean-pod": {
    id: "bean-pod",
    src: "/beanstalk/sprites/bean-pod.webp",
    width: 213,
    height: 243,
    bytes: 8420,
    category: "nature",
    label: "Quả đậu thần 3 hạt",
    nightTone: "foliage",
  },
  "mushroom-pair": {
    id: "mushroom-pair",
    src: "/beanstalk/sprites/mushroom-pair.webp",
    width: 212,
    height: 222,
    bytes: 12520,
    category: "nature",
    label: "Cặp nấm đỏ chấm trắng",
    nightTone: "foliage",
  },
  "flower-white-cluster": {
    id: "flower-white-cluster",
    src: "/beanstalk/sprites/flower-white-cluster.webp",
    width: 208,
    height: 227,
    bytes: 14628,
    category: "nature",
    label: "Chùm hoa trắng kem",
    nightTone: "foliage",
  },
  "flower-gold-cluster": {
    id: "flower-gold-cluster",
    src: "/beanstalk/sprites/flower-gold-cluster.webp",
    width: 201,
    height: 225,
    bytes: 15098,
    category: "nature",
    label: "Chùm hoa sao vàng",
    nightTone: "glow",
  },
  "flower-meadow-tuft": {
    id: "flower-meadow-tuft",
    src: "/beanstalk/sprites/flower-meadow-tuft.webp",
    width: 228,
    height: 216,
    bytes: 17710,
    category: "nature",
    label: "Khóm cỏ hoa dại & sỏi",
    nightTone: "foliage",
  },

  // Magical accents
  "butterfly-monarch": {
    id: "butterfly-monarch",
    src: "/beanstalk/sprites/butterfly-monarch.webp",
    width: 247,
    height: 235,
    bytes: 15154,
    category: "accents",
    label: "Bướm vàng chúa",
    nightTone: "glow",
  },
  "bird-nest": {
    id: "bird-nest",
    src: "/beanstalk/sprites/bird-nest.webp",
    width: 264,
    height: 216,
    bytes: 20594,
    category: "accents",
    label: "Tổ chim 3 trứng xanh",
    nightTone: "wood",
  },
  "crystal-cluster": {
    id: "crystal-cluster",
    src: "/beanstalk/sprites/crystal-cluster.webp",
    width: 212,
    height: 261,
    bytes: 15686,
    category: "accents",
    label: "Cụm pha lê ngọc lam",
    nightTone: "glow",
  },
  "charm-moon-star": {
    id: "charm-moon-star",
    src: "/beanstalk/sprites/charm-moon-star.webp",
    width: 202,
    height: 286,
    bytes: 15430,
    category: "accents",
    label: "Bùa treo trăng sao vàng",
    nightTone: "glow",
  },
  "signpost-arrow-wood": {
    id: "signpost-arrow-wood",
    src: "/beanstalk/sprites/signpost-arrow-wood.webp",
    width: 208,
    height: 281,
    bytes: 14096,
    category: "accents",
    label: "Biển chỉ đường gỗ quấn dây leo",
    nightTone: "wood",
  },
  "banner-flag-emerald": {
    id: "banner-flag-emerald",
    src: "/beanstalk/sprites/banner-flag-emerald.webp",
    width: 252,
    height: 270,
    bytes: 12164,
    category: "accents",
    label: "Cờ đuôi nheo ngọc lục bảo",
    nightTone: "foliage",
  },
  "trophy-chalice": {
    id: "trophy-chalice",
    src: "/beanstalk/sprites/trophy-chalice.webp",
    width: 256,
    height: 271,
    bytes: 17298,
    category: "accents",
    label: "Cúp vàng nguyệt quế",
    nightTone: "glow",
  },
  "jar-fireflies": {
    id: "jar-fireflies",
    src: "/beanstalk/sprites/jar-fireflies.webp",
    width: 161,
    height: 302,
    bytes: 13824,
    category: "accents",
    label: "Lọ thủy tinh đom đóm",
    nightTone: "glow",
  },

  // Storybook UI plaques, ribbons & medallions
  "plaque-wood-wide": {
    id: "plaque-wood-wide",
    src: "/beanstalk/sprites/plaque-wood-wide.webp",
    width: 556,
    height: 279,
    bytes: 22596,
    category: "ui",
    label: "Biển gỗ ngang treo dây (có lá)",
    nightTone: "wood",
  },
  "plaque-wood-wide-alt": {
    id: "plaque-wood-wide-alt",
    src: "/beanstalk/sprites/plaque-wood-wide-alt.webp",
    width: 255,
    height: 181,
    bytes: 9504,
    category: "ui",
    label: "Biển gỗ ngang treo dây (bám rêu)",
    nightTone: "wood",
  },
  "plaque-gold-wide": {
    id: "plaque-gold-wide",
    src: "/beanstalk/sprites/plaque-gold-wide.webp",
    width: 585,
    height: 295,
    bytes: 27620,
    category: "ui",
    label: "Khung giấy da viền vàng ngang",
    nightTone: "parchment",
  },
  "ribbon-cloud-divider": {
    id: "ribbon-cloud-divider",
    src: "/beanstalk/sprites/ribbon-cloud-divider.webp",
    width: 920,
    height: 171,
    bytes: 25128,
    category: "ui",
    label: "Ruy-băng phân cách tầng mây",
    nightTone: "parchment",
  },
  "medal-bronze": {
    id: "medal-bronze",
    src: "/beanstalk/sprites/medal-bronze.webp",
    width: 220,
    height: 220,
    bytes: 17528,
    category: "ui",
    label: "Huy chương đồng (Bậc 1–2)",
    nightTone: "none",
  },
  "medal-emerald": {
    id: "medal-emerald",
    src: "/beanstalk/sprites/medal-emerald.webp",
    width: 220,
    height: 220,
    bytes: 17362,
    category: "ui",
    label: "Huy chương ngọc lục bảo (Bậc 3–4)",
    nightTone: "none",
  },
  "medal-sapphire": {
    id: "medal-sapphire",
    src: "/beanstalk/sprites/medal-sapphire.webp",
    width: 220,
    height: 220,
    bytes: 18582,
    category: "ui",
    label: "Huy chương lam ngọc (Bậc 5–6)",
    nightTone: "none",
  },
  "medal-gold": {
    id: "medal-gold",
    src: "/beanstalk/sprites/medal-gold.webp",
    width: 199,
    height: 220,
    bytes: 15724,
    category: "ui",
    label: "Huy chương vàng vương miện (Bậc 7–8)",
    nightTone: "none",
  },
  "tag-exam-scroll": {
    id: "tag-exam-scroll",
    src: "/beanstalk/sprites/tag-exam-scroll.webp",
    width: 258,
    height: 115,
    bytes: 5728,
    category: "ui",
    label: "Cuộn giấy sáp kỳ thi thăng hạng",
    nightTone: "parchment",
  },
  "badge-leaf-tag": {
    id: "badge-leaf-tag",
    src: "/beanstalk/sprites/badge-leaf-tag.webp",
    width: 258,
    height: 157,
    bytes: 8300,
    category: "ui",
    label: "Nhãn giấy da viền cành lá",
    nightTone: "parchment",
  },
  "badge-wood-tag": {
    id: "badge-wood-tag",
    src: "/beanstalk/sprites/badge-wood-tag.webp",
    width: 259,
    height: 124,
    bytes: 6862,
    category: "ui",
    label: "Nhãn gỗ sồi đinh đồng",
    nightTone: "wood",
  },
};

export const SPRITE_LIST: SpriteMeta[] = Object.values(SPRITE_CATALOG);
export const SPRITE_COUNT = SPRITE_LIST.length;

const ANCHOR_TRANSFORM: Record<SpriteAnchor, string> = {
  center: "translate(-50%, -50%)",
  top: "translate(-50%, 0%)",
  bottom: "translate(-50%, -100%)",
  "top-left": "translate(0%, 0%)",
  "bottom-left": "translate(0%, -100%)",
  "bottom-right": "translate(-100%, -100%)",
};

const MOTION_CLASS: Record<SpriteMotion, string> = {
  none: "",
  sway: "bean-motion-sway",
  swing: "bean-motion-swing",
  float: "bean-motion-float",
  pulse: "bean-motion-pulse",
  drift: "bean-motion-drift",
  "drift-slow": "bean-motion-drift-slow",
  flutter: "bean-motion-flutter",
};

export interface BeanstalkSpriteProps {
  id: BeanstalkSpriteId;
  /** Horizontal anchor position in % of parent container width. */
  x: number;
  /** Vertical anchor position in % of parent container height. */
  y: number;
  /** Width in % of parent container width (height follows natural aspect ratio). */
  widthPct: number;
  rotate?: number;
  flipX?: boolean;
  opacity?: number;
  zIndex?: number;
  anchor?: SpriteAnchor;
  motion?: SpriteMotion;
  motionDelay?: string;
  motionDuration?: string;
  /** Optional soft seam-fade mask along top/bottom cut edges of overlapping vine segments. */
  mask?: "none" | "fade-ends" | "fade-top";
  /** Optional custom drop-shadow glow color (e.g. "rgba(251, 191, 36, 0.55)"). */
  glowColor?: string;
  toneOverride?: SpriteNightTone;
  className?: string;
  imgClassName?: string;
  interactive?: boolean;
  onClick?: () => void;
  ariaLabel?: string;
  title?: string;
}

export function BeanstalkSprite({
  id,
  x,
  y,
  widthPct,
  rotate = 0,
  flipX = false,
  opacity = 1,
  zIndex = 2,
  anchor = "center",
  motion = "none",
  motionDelay,
  motionDuration,
  mask = "none",
  glowColor,
  toneOverride,
  className,
  imgClassName,
  interactive = false,
  onClick,
  ariaLabel,
  title,
}: BeanstalkSpriteProps) {
  const meta = SPRITE_CATALOG[id];
  const tone = toneOverride ?? meta.nightTone;
  const maskClass = mask === "fade-ends" ? "bean-mask-fade-ends" : mask === "fade-top" ? "bean-mask-fade-top" : "";
  const transformParts = [ANCHOR_TRANSFORM[anchor]];
  if (rotate !== 0) transformParts.push(`rotate(${rotate}deg)`);

  const outerStyle: CSSProperties = {
    left: `${x}%`,
    top: `${y}%`,
    width: `${widthPct}%`,
    zIndex,
    opacity,
    transform: transformParts.join(" "),
  };

  const innerStyle: CSSProperties = {};
  if (motionDelay) innerStyle.animationDelay = motionDelay;
  if (motionDuration) innerStyle.animationDuration = motionDuration;
  if (glowColor) (innerStyle as Record<string, string>)["--sprite-glow"] = glowColor;

  const img = (
    <span className={cn("block w-full", MOTION_CLASS[motion], glowColor && "bean-sprite-glow")} style={innerStyle}>
      <img
        src={meta.src}
        alt=""
        width={meta.width}
        height={meta.height}
        decoding="async"
        draggable={false}
        className={cn(
          "block h-auto w-full select-none",
          tone !== "none" && `bean-tone-${tone}`,
          maskClass,
          flipX && "-scale-x-100",
          imgClassName,
        )}
      />
    </span>
  );

  if (interactive && onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        aria-label={ariaLabel ?? meta.label}
        title={title ?? meta.label}
        className={cn(
          "absolute cursor-pointer border-0 bg-transparent p-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300",
          className,
        )}
        style={outerStyle}
      >
        {img}
      </button>
    );
  }

  return (
    <span aria-hidden="true" className={cn("pointer-events-none absolute block", className)} style={outerStyle}>
      {img}
    </span>
  );
}
