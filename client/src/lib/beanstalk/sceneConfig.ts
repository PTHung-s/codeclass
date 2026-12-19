import type { BeanstalkSpriteId, SpriteAnchor, SpriteMotion } from "./assets";

export interface PlacedSprite {
  key: string;
  id: BeanstalkSpriteId;
  x: number;
  y: number;
  widthPct: number;
  rotate?: number;
  flipX?: boolean;
  opacity?: number;
  zIndex?: number;
  anchor?: SpriteAnchor;
  motion?: SpriteMotion;
  motionDelay?: string;
  motionDuration?: string;
  mask?: "none" | "fade-ends" | "fade-top";
  glowColor?: string;
}

/** Child sprite placed inside a Tier leaf's parent wrapper (% relative to the leaf wrapper box). */
export interface AttachedLeafProp {
  key: string;
  id: BeanstalkSpriteId;
  /** % from left of the leaf wrapper (note: NOT mirrored — explicit visual coordinate). */
  x: number;
  /** % from top of the leaf wrapper. */
  y: number;
  /** Width in % of the leaf wrapper width. */
  widthPct: number;
  rotate?: number;
  flipX?: boolean;
  zIndex?: number;
  anchor?: SpriteAnchor;
  motion?: SpriteMotion;
  motionDelay?: string;
  glowColor?: string;
}

export interface HangingPlaqueConfig {
  /** Sprite used as the hanging sign (wooden plank or ornate gold parchment). */
  spriteId: "plaque-wood-wide" | "plaque-wood-wide-alt" | "plaque-gold-wide";
  /** Horizontal center inside the parent leaf wrapper (%). */
  xPct: number;
  /** Top edge inside the parent leaf wrapper (%; ropes tuck behind the leaf underside!). */
  topPct: number;
  /** Width in % of the parent leaf wrapper width. */
  widthPct: number;
  /** Subtle organic resting tilt (deg) so wooden planks feel hand-hung on ropes. */
  tiltDeg: number;
}

export interface TierSlotConfig {
  tier: number;
  side: "left" | "right" | "center";
  /** Platform sprite drawn inside the parent-child wrapper. */
  leafId: BeanstalkSpriteId;
  /** Parent wrapper bounds on the 756x1480 stage (%). */
  left: number;
  top: number;
  width: number;
  /** Transform origin inside the wrapper so swaying/bouncing pivots around the vine stem. */
  pivotOrigin: string;
  /** Vertical % from top of wrapper where mascot feet rest on the flat leaf terrace. */
  footOffsetPct: number;
  /** Horizontal span of the mascot row inside the wrapper (%). */
  ledgeLeftPct: number;
  ledgeWidthPct: number;
  /** Storybook hanging plaque mounted directly beneath THIS leaf (moves/bounces with it!). */
  plaque: HangingPlaqueConfig;
  /** Stage-level center coords (%) for the mobile poster pin button & scroll-to-me target. */
  pinX: number;
  pinY: number;
  /** Max mascots rendered inline before collapsing into +N. */
  maxInline: number;
  /** Gentle ambient leaf sway timing. */
  swayDelay: string;
  /** Decorative sprites pinned directly to this leaf (move/bounce with the leaf!). */
  attachedProps: AttachedLeafProp[];
}

export interface MagicBeanConfig {
  key: string;
  id: "bean-amber" | "bean-jade" | "bean-sky";
  label: string;
  message: string;
  x: number;
  y: number;
  widthPct: number;
  rotate: number;
  glowColor: string;
  sparkleColor: string;
  delay: string;
}

/** Slow-drifting distant & mid-ground parallax clouds behind the beanstalk. */
export const BG_CLOUDS: PlacedSprite[] = [
  { key: "bg-c1", id: "cloud-wisp-a", x: 18, y: 11, widthPct: 40, opacity: 0.72, zIndex: 1, motion: "drift-slow", motionDelay: "0s" },
  { key: "bg-c2", id: "cloud-puff-small", x: 84, y: 10, widthPct: 24, opacity: 0.78, zIndex: 1, motion: "drift", motionDelay: "-3s" },
  { key: "bg-c3", id: "cloud-puff-medium", x: 14, y: 24, widthPct: 34, opacity: 0.68, zIndex: 1, motion: "drift-slow", motionDelay: "-6s" },
  { key: "bg-c4", id: "cloud-wisp-a", x: 85, y: 31, widthPct: 42, flipX: true, opacity: 0.62, zIndex: 1, motion: "drift", motionDelay: "-9s" },
  { key: "bg-c5", id: "cloud-puff-large", x: 16, y: 42, widthPct: 38, opacity: 0.76, zIndex: 1, motion: "drift-slow", motionDelay: "-2s" },
  { key: "bg-c6", id: "cloud-puff-small", x: 86, y: 60, widthPct: 25, opacity: 0.65, zIndex: 1, motion: "drift", motionDelay: "-5s" },
  { key: "bg-c7", id: "cloud-wisp-a", x: 16, y: 67, widthPct: 38, opacity: 0.56, zIndex: 1, motion: "drift-slow", motionDelay: "-11s" },
  { key: "bg-c8", id: "cloud-puff-small", x: 84, y: 76, widthPct: 22, flipX: true, opacity: 0.5, zIndex: 1, motion: "drift", motionDelay: "-7s" },
];

/** Earth mound, gnarled roots, and overlapping braided vine segments rising from bottom to T8 island. */
export const VINE_STACK: PlacedSprite[] = [
  // Grassy meadow mound anchoring the base
  { key: "mound", id: "earth-mound", x: 50, y: 93.4, widthPct: 74, zIndex: 3 },
  // Gnarled mossy trunk base & fanning roots (top softly feathered into lowest vine segment)
  { key: "roots", id: "vine-roots-base", x: 50, y: 86.4, widthPct: 36, zIndex: 4, mask: "fade-top" },
  // Thick lower double-braided vine segments (sized for 756/1480 tall stage)
  { key: "vine-a1", id: "vine-segment-a", x: 49.6, y: 74.2, widthPct: 19.5, rotate: -1.5, zIndex: 4, mask: "fade-ends" },
  { key: "vine-a2", id: "vine-segment-a", x: 50.4, y: 60.4, widthPct: 19.0, flipX: true, rotate: 1.8, zIndex: 4, mask: "fade-ends" },
  // Mid-upper double-helix segments rising out of the cloud bank (y ~ 53%)
  { key: "vine-b1", id: "vine-segment-b", x: 49.8, y: 44.6, widthPct: 13.8, rotate: -1.5, zIndex: 4, mask: "fade-ends" },
  { key: "vine-b2", id: "vine-segment-b", x: 50.2, y: 31.0, widthPct: 13.0, flipX: true, rotate: 1.2, zIndex: 4, mask: "fade-ends" },
  // Slender golden-green crown vine tucking cleanly behind the T8 golden cloud island
  { key: "vine-thin", id: "vine-segment-thin", x: 50.0, y: 21.0, widthPct: 11.8, zIndex: 4, mask: "fade-ends" },
  // Small leaf clusters & tendrils dressing every vine seam organically
  { key: "seam-leaf-1", id: "leaf-small-b", x: 46.8, y: 81.8, widthPct: 9.5, rotate: -26, zIndex: 5, motion: "sway", motionDelay: "0.2s" },
  { key: "seam-leaf-2", id: "leaf-small-a", x: 54.0, y: 73.6, widthPct: 7.5, rotate: 28, zIndex: 5, motion: "sway", motionDelay: "1.1s" },
  { key: "seam-leaf-3", id: "leaf-small-a", x: 45.8, y: 67.2, widthPct: 7.2, flipX: true, rotate: -22, zIndex: 5, motion: "sway", motionDelay: "0.7s" },
  { key: "seam-leaf-4", id: "leaf-small-b", x: 53.5, y: 60.0, widthPct: 8.5, rotate: 20, zIndex: 5, motion: "sway", motionDelay: "1.8s" },
  { key: "seam-leaf-5", id: "leaf-small-a", x: 46.2, y: 37.8, widthPct: 6.8, flipX: true, rotate: -18, zIndex: 5, motion: "sway", motionDelay: "0.5s" },
  { key: "seam-leaf-6", id: "leaf-small-b", x: 53.2, y: 24.4, widthPct: 7.6, rotate: 16, zIndex: 5, motion: "sway", motionDelay: "1.4s" },
  { key: "seam-leaf-7", id: "leaf-small-b", x: 51.4, y: 84.8, widthPct: 8.0, rotate: 24, zIndex: 12, motion: "sway", motionDelay: "0.9s" },
  // Curling tendrils
  { key: "tendril-1", id: "tendril-curl-b", x: 43.2, y: 78.2, widthPct: 10.5, flipX: true, rotate: -12, zIndex: 3, motion: "sway", motionDelay: "0.4s" },
  { key: "tendril-2", id: "tendril-curl-a", x: 56.8, y: 64.6, widthPct: 8.5, rotate: 18, zIndex: 3, motion: "sway", motionDelay: "1.6s" },
  { key: "tendril-3", id: "tendril-curl-b", x: 44.0, y: 41.8, widthPct: 9.2, flipX: true, rotate: -10, zIndex: 3, motion: "sway", motionDelay: "0.9s" },
  { key: "tendril-4", id: "tendril-curl-a", x: 56.0, y: 28.0, widthPct: 8.0, rotate: 14, zIndex: 3, motion: "sway", motionDelay: "2.1s" },
  // Rustic rope ladder draped beside the lower-mid vine between T2 and T3
  { key: "ladder", id: "rope-ladder", x: 42.6, y: 70.6, widthPct: 7.8, rotate: 5, zIndex: 3, motion: "swing", motionDelay: "0.6s", motionDuration: "6.5s" },
];

/** Fluffy cloud sea separating Tier 4 (self-practice cap) and Tier 5 (verified sky). */
export const CLOUD_GATE_BANK: PlacedSprite[] = [
  { key: "cg-l", id: "cloud-bank-wide", x: 18, y: 53.8, widthPct: 58, zIndex: 6, motion: "drift-slow", motionDelay: "-1s" },
  { key: "cg-r", id: "cloud-bank-wide", x: 82, y: 54.0, widthPct: 60, flipX: true, zIndex: 6, motion: "drift-slow", motionDelay: "-4s" },
  { key: "cg-c-back", id: "cloud-puff-large", x: 50, y: 53.0, widthPct: 46, zIndex: 5, motion: "float", motionDelay: "0s" },
  { key: "cg-c-front", id: "cloud-bank-wide", x: 50, y: 54.5, widthPct: 64, zIndex: 8, motion: "drift-slow", motionDelay: "-2.5s" },
  { key: "cg-wisp-l", id: "cloud-wisp-a", x: 26, y: 55.9, widthPct: 36, opacity: 0.85, zIndex: 9, motion: "drift", motionDelay: "-3s" },
  { key: "cg-wisp-r", id: "cloud-wisp-a", x: 74, y: 55.7, widthPct: 36, flipX: true, opacity: 0.85, zIndex: 9, motion: "drift", motionDelay: "-6s" },
];

/** Decorative scene props anchored on the meadow mound, sky arch, and floating around the tree. */
export const DECOR_PROPS: PlacedSprite[] = [
  // Meadow ground details around the roots
  { key: "mush-l", id: "mushroom-pair", x: 29.0, y: 90.8, widthPct: 11.2, rotate: -4, zIndex: 6 },
  { key: "tuft-l", id: "flower-meadow-tuft", x: 18.5, y: 93.4, widthPct: 14.8, zIndex: 5 },
  { key: "tuft-r", id: "flower-meadow-tuft", x: 81.5, y: 93.2, widthPct: 14.5, flipX: true, zIndex: 5 },
  { key: "flw-w-root", id: "flower-white-cluster", x: 64.5, y: 92.4, widthPct: 10.2, rotate: 8, zIndex: 6 },
  { key: "flw-g-root", id: "flower-gold-cluster", x: 37.0, y: 93.0, widthPct: 9.6, rotate: -6, zIndex: 6 },
  { key: "arrow-post", id: "signpost-arrow-wood", x: 13.5, y: 89.2, widthPct: 9.6, rotate: -4, zIndex: 6 },
  // Fluttering monarch butterflies
  { key: "bfly-1", id: "butterfly-monarch", x: 80.5, y: 25.0, widthPct: 6.0, rotate: -14, zIndex: 14, motion: "flutter", motionDelay: "0s" },
  { key: "bfly-2", id: "butterfly-monarch", x: 85.0, y: 86.2, widthPct: 5.4, flipX: true, rotate: 12, zIndex: 14, motion: "flutter", motionDelay: "1.9s" },
  // Hanging golden moon-star charms flanking the T8 gold plaque beneath the cloud island
  { key: "charm-l", id: "charm-moon-star", x: 29.8, y: 19.0, widthPct: 4.8, anchor: "top", zIndex: 9, motion: "swing", motionDelay: "0.3s", motionDuration: "5.2s", glowColor: "rgba(251, 191, 36, 0.55)" },
  { key: "charm-r", id: "charm-moon-star", x: 70.2, y: 19.0, widthPct: 4.8, flipX: true, anchor: "top", zIndex: 9, motion: "swing", motionDelay: "1.7s", motionDuration: "5.8s", glowColor: "rgba(251, 191, 36, 0.55)" },
];

/** Three interactive glowing magic beans nestled at the grassy roots. */
export const MAGIC_BEANS: MagicBeanConfig[] = [
  {
    key: "bean-1",
    id: "bean-amber",
    label: "Hạt đậu Hổ phách",
    message: "Kiên trì mỗi ngày 1 bài AC — hạt mầm sẽ lớn thành cây cổ thụ!",
    x: 42.5,
    y: 94.8,
    widthPct: 6.0,
    rotate: -18,
    glowColor: "rgba(245, 158, 11, 0.72)",
    sparkleColor: "#fbbf24",
    delay: "0s",
  },
  {
    key: "bean-2",
    id: "bean-jade",
    label: "Hạt đậu Ngọc bích",
    message: "Mọi bài AC duy nhất trên Lộ trình đều giúp bạn leo thật, không spam!",
    x: 50.2,
    y: 95.5,
    widthPct: 6.4,
    rotate: 6,
    glowColor: "rgba(16, 185, 129, 0.72)",
    sparkleColor: "#34d399",
    delay: "0.9s",
  },
  {
    key: "bean-3",
    id: "bean-sky",
    label: "Hạt đậu Xanh trời",
    message: "Vượt tầng mây Bậc 5 bằng kỳ thi thăng hạng đạt từ 60% trở lên!",
    x: 58.0,
    y: 94.7,
    widthPct: 6.0,
    rotate: 22,
    glowColor: "rgba(56, 189, 248, 0.72)",
    sparkleColor: "#38bdf8",
    delay: "1.8s",
  },
];

/**
 * 8 Tier platform slots with parent-child pivot hierarchy (calibrated to 756x1480 stage).
 * Each leaf wrapper owns its leaf sprite, attached props, mascot row, AND hanging storybook plaque
 * directly beneath its own leaf so swaying/bouncing moves them together.
 */
export const TIER_SLOTS: Record<number, TierSlotConfig> = {
  8: {
    tier: 8,
    side: "center",
    leafId: "cloud-island-gold",
    left: 23,
    top: 10.0,
    width: 54,
    pivotOrigin: "50% 60%",
    footOffsetPct: 34,
    ledgeLeftPct: 16,
    ledgeWidthPct: 68,
    plaque: { spriteId: "plaque-gold-wide", xPct: 50, topPct: 76, widthPct: 47, tiltDeg: 0 },
    pinX: 50,
    pinY: 14.2,
    maxInline: 5,
    swayDelay: "0s",
    attachedProps: [
      { key: "t8-arch", id: "arch-golden-gate", x: 50, y: 38, widthPct: 32, anchor: "bottom", zIndex: 4 },
      { key: "t8-trophy", id: "trophy-chalice", x: 22, y: 38, widthPct: 12, anchor: "bottom", zIndex: 5, glowColor: "rgba(250, 204, 21, 0.45)" },
      { key: "t8-flw", id: "flower-gold-cluster", x: 80, y: 40, widthPct: 13, anchor: "bottom", zIndex: 4 },
    ],
  },
  7: {
    tier: 7,
    side: "right",
    leafId: "leaf-platform-golden",
    left: 47.0,
    top: 23.6,
    width: 37,
    pivotOrigin: "8% 85%",
    footOffsetPct: 36,
    ledgeLeftPct: 14,
    ledgeWidthPct: 66,
    plaque: { spriteId: "plaque-gold-wide", xPct: 58, topPct: 54, widthPct: 66, tiltDeg: -0.6 },
    pinX: 66,
    pinY: 28.0,
    maxInline: 4,
    swayDelay: "0.4s",
    attachedProps: [
      { key: "t7-flw", id: "flower-gold-cluster", x: 16, y: 40, widthPct: 14, anchor: "bottom", zIndex: 4 },
    ],
  },
  6: {
    tier: 6,
    side: "left",
    leafId: "leaf-platform-golden",
    left: 16.0,
    top: 30.8,
    width: 37,
    pivotOrigin: "92% 85%",
    footOffsetPct: 36,
    ledgeLeftPct: 22,
    ledgeWidthPct: 68,
    plaque: { spriteId: "plaque-gold-wide", xPct: 42, topPct: 55, widthPct: 66, tiltDeg: 0.6 },
    pinX: 34,
    pinY: 35.2,
    maxInline: 4,
    swayDelay: "1.3s",
    attachedProps: [
      { key: "t6-crystal", id: "crystal-cluster", x: 15, y: 40, widthPct: 15, anchor: "bottom", zIndex: 4, glowColor: "rgba(103, 232, 249, 0.55)" },
    ],
  },
  5: {
    tier: 5,
    side: "right",
    leafId: "leaf-platform-wide-1",
    left: 47.5,
    top: 37.2,
    width: 37,
    pivotOrigin: "8% 85%",
    footOffsetPct: 36,
    ledgeLeftPct: 12,
    ledgeWidthPct: 66,
    plaque: { spriteId: "plaque-gold-wide", xPct: 60, topPct: 50, widthPct: 65, tiltDeg: -0.5 },
    pinX: 66,
    pinY: 41.4,
    maxInline: 4,
    swayDelay: "2.1s",
    attachedProps: [
      { key: "t5-flag", id: "banner-flag-emerald", x: 86, y: 42, widthPct: 19, anchor: "bottom", zIndex: 4 },
    ],
  },
  4: {
    tier: 4,
    side: "left",
    leafId: "leaf-platform-wide-2",
    left: 15.5,
    top: 58.0,
    width: 38,
    pivotOrigin: "92% 85%",
    footOffsetPct: 36,
    ledgeLeftPct: 22,
    ledgeWidthPct: 68,
    plaque: { spriteId: "plaque-wood-wide-alt", xPct: 42, topPct: 38, widthPct: 63, tiltDeg: 0.8 },
    pinX: 34,
    pinY: 62.4,
    maxInline: 4,
    swayDelay: "0.7s",
    attachedProps: [
      { key: "t4-jar", id: "jar-fireflies", x: 15, y: 41, widthPct: 13, anchor: "bottom", zIndex: 4, glowColor: "rgba(253, 224, 71, 0.65)" },
      { key: "t4-pod", id: "bean-pod", x: 82, y: 66, widthPct: 15, anchor: "top", rotate: 12, zIndex: 1, motion: "swing", motionDelay: "0.5s" },
    ],
  },
  3: {
    tier: 3,
    side: "right",
    leafId: "leaf-platform-wide-1",
    left: 47.0,
    top: 64.2,
    width: 38,
    pivotOrigin: "8% 85%",
    footOffsetPct: 35,
    ledgeLeftPct: 11,
    ledgeWidthPct: 64,
    plaque: { spriteId: "plaque-wood-wide", xPct: 67, topPct: 54, widthPct: 63, tiltDeg: -0.7 },
    pinX: 66,
    pinY: 68.4,
    maxInline: 4,
    swayDelay: "1.6s",
    attachedProps: [
      { key: "t3-flw", id: "flower-white-cluster", x: 88, y: 42, widthPct: 13.5, anchor: "bottom", zIndex: 4 },
    ],
  },
  2: {
    tier: 2,
    side: "left",
    leafId: "leaf-platform-wide-2",
    left: 15.5,
    top: 72.4,
    width: 38,
    pivotOrigin: "92% 85%",
    footOffsetPct: 36,
    ledgeLeftPct: 22,
    ledgeWidthPct: 68,
    plaque: { spriteId: "plaque-wood-wide-alt", xPct: 42, topPct: 38, widthPct: 63, tiltDeg: 0.7 },
    pinX: 34,
    pinY: 76.8,
    maxInline: 4,
    swayDelay: "2.4s",
    attachedProps: [
      { key: "t2-nest", id: "bird-nest", x: 15, y: 41, widthPct: 18, anchor: "bottom", zIndex: 4 },
    ],
  },
  1: {
    tier: 1,
    side: "right",
    leafId: "leaf-platform-sprout",
    left: 46.0,
    top: 78.2,
    width: 37,
    pivotOrigin: "8% 84%",
    footOffsetPct: 38,
    ledgeLeftPct: 14,
    ledgeWidthPct: 76,
    plaque: { spriteId: "plaque-wood-wide", xPct: 64, topPct: 66, widthPct: 60, tiltDeg: -0.6 },
    pinX: 66,
    pinY: 82.2,
    maxInline: 4,
    swayDelay: "0.2s",
    attachedProps: [
      { key: "t1-pod", id: "bean-pod", x: 10, y: 69, widthPct: 13, anchor: "top", flipX: true, rotate: -10, zIndex: 1, motion: "swing", motionDelay: "1.2s" },
    ],
  },
};

export const ATMOSPHERE_MOTES: Array<{ x: number; y: number; size: number; delay: string; dur: string }> = [
  { x: 36, y: 8, size: 7, delay: "0s", dur: "4.2s" },
  { x: 64, y: 7, size: 6, delay: "1.1s", dur: "4.8s" },
  { x: 48, y: 18, size: 5, delay: "2.0s", dur: "5.2s" },
  { x: 31, y: 24, size: 5, delay: "0.6s", dur: "5.0s" },
  { x: 74, y: 38, size: 6, delay: "1.7s", dur: "4.5s" },
  { x: 24, y: 54, size: 5, delay: "2.4s", dur: "5.5s" },
  { x: 62, y: 71, size: 8, delay: "0.4s", dur: "3.8s" },
  { x: 35, y: 83, size: 6, delay: "1.5s", dur: "4.9s" },
  { x: 54, y: 91, size: 7, delay: "0.9s", dur: "4.1s" },
  { x: 72, y: 88, size: 5, delay: "2.2s", dur: "5.3s" },
];
