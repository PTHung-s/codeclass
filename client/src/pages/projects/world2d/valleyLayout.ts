/**
 * Spatial layout, deterministic painted storybook ground generator, and collision/brook
 * math for the 2D Top-Down 3/4 Storybook Valley (`Thu Hoạch Nắng Mai`).
 *
 * World canvas coordinate space: 2048 × 1360 logical pixels.
 * Every Y-sorted entity uses its ground foot-point `(x, y)` with `zIndex = Math.round(y)`.
 */

import type { DecorId, IslandStationId, NpcId } from "../types";

export type ValleyStationId = IslandStationId | "machine-workshop" | "festival-pavilion";

export const WORLD_W = 2048;
export const WORLD_H = 1360;
export const FARM_CX = 1024;
export const FARM_CY = 690;

const WORLD_BASE = "/projects/sunlit-harvest/world";

export const WORLD_SPRITES = {
  stations: {
    "bot-station": `${WORLD_BASE}/bot-station.webp`,
    "quest-board": `${WORLD_BASE}/quest-board.webp`,
    "upgrade-barn": `${WORLD_BASE}/upgrade-barn.webp`,
    "market-stall": `${WORLD_BASE}/market-stall.webp`,
    "village-portal": `${WORLD_BASE}/village-portal.webp`,
    "machine-workshop": `${WORLD_BASE}/machine-workshop.webp`,
    "festival-pavilion": `${WORLD_BASE}/festival-pavilion.webp`,
  } satisfies Record<ValleyStationId, string>,
  bridge: `${WORLD_BASE}/wood-bridge.webp`,
  landmarks: {
    lighthouse: `${WORLD_BASE}/lighthouse-monument.webp`,
  },
  machines: {
    sprinkler: `${WORLD_BASE}/prop-sprinkler.webp`,
    scanner: `${WORLD_BASE}/prop-scanner-post.webp`,
    mill: `${WORLD_BASE}/prop-mill-wheel.webp`,
  },
  decor: {
    lantern: `${WORLD_BASE}/decor-lantern.webp`,
    flowerbed: `${WORLD_BASE}/decor-flowerbed.webp`,
    torii: `${WORLD_BASE}/decor-torii.webp`,
    windmill: `${WORLD_BASE}/decor-windmill.webp`,
    greenhouse: `${WORLD_BASE}/decor-greenhouse.webp`,
    fountain: `${WORLD_BASE}/decor-fountain.webp`,
  },
  nature: {
    oak: `${WORLD_BASE}/tree-oak.webp`,
    blossom: `${WORLD_BASE}/tree-blossom.webp`,
    pine: `${WORLD_BASE}/tree-pine.webp`,
    bush: `${WORLD_BASE}/bush-flowers.webp`,
    fence: `${WORLD_BASE}/fence-h.webp`,
    rock: `${WORLD_BASE}/rock-cluster.webp`,
  },
} as const;

export interface StationDef {
  id: ValleyStationId;
  x: number;
  y: number;
  w: number;
  interactX: number;
  interactY: number;
  labelOffsetY: number;
  shadowRx: number;
  shadowRy: number;
  label: string;
  tag?: string;
  tone: string;
}

export const STATION_ORDER: ValleyStationId[] = [
  "bot-station",
  "quest-board",
  "upgrade-barn",
  "machine-workshop",
  "market-stall",
  "village-portal",
  "festival-pavilion",
];

export const STATION_DEFS: Record<ValleyStationId, StationDef> = {
  "bot-station": {
    id: "bot-station",
    x: 520,
    y: 615,
    w: 196,
    interactX: 618,
    interactY: 655,
    labelOffsetY: -195,
    shadowRx: 92,
    shadowRy: 26,
    label: "Trạm Bot",
    tag: "Code",
    tone: "border-sky-300/75 text-sky-100",
  },
  "quest-board": {
    id: "quest-board",
    x: 760,
    y: 380,
    w: 152,
    interactX: 760,
    interactY: 422,
    labelOffsetY: -138,
    shadowRx: 68,
    shadowRy: 20,
    label: "Bảng Nhiệm Vụ",
    tone: "border-amber-300/75 text-amber-100",
  },
  "upgrade-barn": {
    id: "upgrade-barn",
    x: 1350,
    y: 385,
    w: 244,
    interactX: 1300,
    interactY: 432,
    labelOffsetY: -242,
    shadowRx: 116,
    shadowRy: 30,
    label: "Nâng cấp",
    tone: "border-emerald-300/75 text-emerald-100",
  },
  "machine-workshop": {
    id: "machine-workshop",
    x: 362,
    y: 766,
    w: 168,
    interactX: 468,
    interactY: 736,
    labelOffsetY: -162,
    shadowRx: 78,
    shadowRy: 22,
    label: "Xưởng Máy",
    tag: "Module",
    tone: "border-cyan-300/75 text-cyan-100",
  },
  "market-stall": {
    id: "market-stall",
    x: 485,
    y: 935,
    w: 196,
    interactX: 590,
    interactY: 955,
    labelOffsetY: -172,
    shadowRx: 90,
    shadowRy: 26,
    label: "Quầy Chợ",
    tone: "border-rose-300/60 text-rose-100",
  },
  "village-portal": {
    id: "village-portal",
    x: 1685,
    y: 575,
    w: 210,
    interactX: 1615,
    interactY: 645,
    labelOffsetY: -162,
    shadowRx: 92,
    shadowRy: 24,
    label: "Cổng Làng",
    tone: "border-indigo-300/60 text-indigo-100",
  },
  "festival-pavilion": {
    id: "festival-pavilion",
    x: 1685,
    y: 808,
    w: 186,
    interactX: 1612,
    interactY: 782,
    labelOffsetY: -172,
    shadowRx: 86,
    shadowRy: 24,
    label: "Lễ Hội",
    tag: "Sự kiện",
    tone: "border-orange-300/75 text-orange-100",
  },
};

export const BRIDGE_DEF = { x: 1500, y: 655, w: 174 };

export const LIGHTHOUSE_DEF = {
  x: 1036,
  y: 248,
  w: 112,
  shadowRx: 52,
  shadowRy: 16,
  beaconOffsetY: -188,
  label: "Hải Đăng Ánh Sao",
} as const;

export interface MachinePropPlacement {
  x: number;
  y: number;
  w: number;
  shadowRx: number;
  shadowRy: number;
}

export const MACHINE_PROP_POS: Record<keyof typeof WORLD_SPRITES.machines, MachinePropPlacement> = {
  sprinkler: { x: 722, y: 768, w: 56, shadowRx: 22, shadowRy: 8 },
  scanner: { x: 722, y: 545, w: 36, shadowRx: 14, shadowRy: 6 },
  mill: { x: 1372, y: 818, w: 72, shadowRx: 30, shadowRy: 11 },
};

export const NPC_POS: Record<NpcId, { x: number; y: number }> = {
  "cu-long-den": { x: 840, y: 356 },
  "bac-bo": { x: 1245, y: 356 },
  "co-may": { x: 640, y: 680 },
  "be-bap": { x: 625, y: 910 },
  "doi-truong-soi": { x: 1515, y: 500 },
  "cao-sao": { x: 1348, y: 905 },
};

export interface DecorPlacement {
  x: number;
  y: number;
  w: number;
  kind: "lantern" | "flowerbed" | "torii" | "windmill" | "greenhouse" | "fountain";
  shadowRx: number;
  shadowRy: number;
}

export const DECOR_PLACEMENTS: Record<DecorId, DecorPlacement[]> = {
  "lantern-row": [
    { x: 680, y: 425, w: 58, kind: "lantern", shadowRx: 18, shadowRy: 8 },
    { x: 1445, y: 432, w: 58, kind: "lantern", shadowRx: 18, shadowRy: 8 },
    { x: 680, y: 940, w: 58, kind: "lantern", shadowRx: 18, shadowRy: 8 },
    { x: 1285, y: 1018, w: 58, kind: "lantern", shadowRx: 18, shadowRy: 8 },
    { x: 925, y: 1045, w: 58, kind: "lantern", shadowRx: 18, shadowRy: 8 },
    { x: 1125, y: 1045, w: 58, kind: "lantern", shadowRx: 18, shadowRy: 8 },
  ],
  "flower-beds": [
    { x: 875, y: 1020, w: 96, kind: "flowerbed", shadowRx: 44, shadowRy: 14 },
    { x: 1175, y: 1020, w: 96, kind: "flowerbed", shadowRx: 44, shadowRy: 14 },
    { x: 590, y: 450, w: 96, kind: "flowerbed", shadowRx: 44, shadowRy: 14 },
    { x: 1390, y: 535, w: 96, kind: "flowerbed", shadowRx: 44, shadowRy: 14 },
  ],
  "torii-arch": [
    { x: 1024, y: 1070, w: 190, kind: "torii", shadowRx: 80, shadowRy: 22 },
  ],
  windmill: [
    { x: 435, y: 395, w: 174, kind: "windmill", shadowRx: 78, shadowRy: 24 },
  ],
  greenhouse: [
    { x: 1685, y: 380, w: 192, kind: "greenhouse", shadowRx: 88, shadowRy: 24 },
  ],
  "star-fountain": [
    { x: 1048, y: 365, w: 120, kind: "fountain", shadowRx: 54, shadowRy: 18 },
  ],
};

export interface NatureProp {
  kind: keyof typeof WORLD_SPRITES.nature;
  x: number;
  y: number;
  w: number;
  sway?: boolean;
  flip?: boolean;
  shadowRx: number;
  shadowRy: number;
}

export const NATURE_PROPS: NatureProp[] = [
  // North valley woodland backdrop
  { kind: "oak", x: 180, y: 240, w: 235, sway: true, shadowRx: 86, shadowRy: 26 },
  { kind: "pine", x: 355, y: 200, w: 195, sway: true, shadowRx: 66, shadowRy: 20 },
  { kind: "blossom", x: 575, y: 215, w: 225, sway: true, shadowRx: 82, shadowRy: 24 },
  { kind: "oak", x: 895, y: 180, w: 220, sway: true, flip: true, shadowRx: 80, shadowRy: 24 },
  { kind: "pine", x: 1165, y: 175, w: 200, sway: true, shadowRx: 68, shadowRy: 20 },
  { kind: "blossom", x: 1525, y: 200, w: 220, sway: true, shadowRx: 82, shadowRy: 24 },
  { kind: "oak", x: 1850, y: 255, w: 240, sway: true, shadowRx: 86, shadowRy: 26 },

  // West border trees
  { kind: "blossom", x: 205, y: 455, w: 215, sway: true, shadowRx: 78, shadowRy: 24 },
  { kind: "oak", x: 195, y: 745, w: 235, sway: true, flip: true, shadowRx: 84, shadowRy: 25 },
  { kind: "pine", x: 225, y: 1030, w: 210, sway: true, shadowRx: 72, shadowRy: 22 },

  // East border trees
  { kind: "pine", x: 1880, y: 485, w: 205, sway: true, shadowRx: 68, shadowRy: 20 },
  { kind: "blossom", x: 1885, y: 765, w: 225, sway: true, flip: true, shadowRx: 82, shadowRy: 24 },
  { kind: "oak", x: 1865, y: 1045, w: 235, sway: true, shadowRx: 84, shadowRy: 25 },

  // South border framing trees (leaves clear view down South trail)
  { kind: "oak", x: 350, y: 1225, w: 230, sway: true, shadowRx: 84, shadowRy: 24 },
  { kind: "blossom", x: 645, y: 1245, w: 220, sway: true, shadowRx: 80, shadowRy: 24 },
  { kind: "pine", x: 830, y: 1265, w: 185, sway: true, shadowRx: 64, shadowRy: 18 },
  { kind: "pine", x: 1215, y: 1265, w: 188, sway: true, flip: true, shadowRx: 64, shadowRy: 18 },
  { kind: "oak", x: 1410, y: 1240, w: 235, sway: true, shadowRx: 84, shadowRy: 25 },
  { kind: "blossom", x: 1710, y: 1230, w: 225, sway: true, shadowRx: 80, shadowRy: 24 },

  // Cozy flowering bushes
  { kind: "bush", x: 315, y: 390, w: 94, shadowRx: 40, shadowRy: 12 },
  { kind: "bush", x: 645, y: 270, w: 88, flip: true, shadowRx: 38, shadowRy: 12 },
  { kind: "bush", x: 1185, y: 255, w: 86, shadowRx: 38, shadowRy: 12 },
  { kind: "bush", x: 295, y: 865, w: 92, shadowRx: 40, shadowRy: 12 },
  { kind: "bush", x: 320, y: 1085, w: 92, flip: true, shadowRx: 40, shadowRy: 12 },
  { kind: "bush", x: 1815, y: 645, w: 88, shadowRx: 38, shadowRy: 12 },
  { kind: "bush", x: 1375, y: 1110, w: 94, shadowRx: 40, shadowRy: 12 },
  { kind: "bush", x: 715, y: 1135, w: 90, flip: true, shadowRx: 38, shadowRy: 12 },

  // Rustic wooden split-rail fences along upper & lower meadow wings
  { kind: "fence", x: 560, y: 315, w: 114, shadowRx: 48, shadowRy: 10 },
  { kind: "fence", x: 925, y: 270, w: 114, shadowRx: 48, shadowRy: 10 },
  { kind: "fence", x: 560, y: 1095, w: 114, shadowRx: 48, shadowRy: 10 },
  { kind: "fence", x: 785, y: 1125, w: 114, shadowRx: 48, shadowRy: 10 },
  { kind: "fence", x: 1255, y: 1125, w: 114, shadowRx: 48, shadowRy: 10 },

  // Mossy boulders by the pond & meadow corners
  { kind: "rock", x: 1426, y: 788, w: 84, shadowRx: 36, shadowRy: 11 },
  { kind: "rock", x: 1765, y: 880, w: 94, flip: true, shadowRx: 40, shadowRy: 12 },
  { kind: "rock", x: 1555, y: 1085, w: 88, shadowRx: 38, shadowRy: 11 },
  { kind: "rock", x: 350, y: 585, w: 84, flip: true, shadowRx: 36, shadowRy: 11 },
];

export interface FarmMetrics {
  tilePx: number;
  gapPx: number;
  stride: number;
  originX: number;
  originY: number;
  boardW: number;
  boardH: number;
}

export function computeFarmMetrics(gridW: number, gridH: number): FarmMetrics {
  let tilePx = 76;
  let gapPx = 6;
  if (gridW <= 4 && gridH <= 4) {
    tilePx = 82;
    gapPx = 6;
  } else if (gridW <= 6 && gridH <= 6) {
    tilePx = 76;
    gapPx = 6;
  } else if (gridW <= 7 && gridH <= 7) {
    tilePx = 70;
    gapPx = 5;
  } else {
    const stride = Math.max(54, Math.min(82, Math.floor(860 / Math.max(gridW, gridH))));
    gapPx = 5;
    tilePx = stride - gapPx;
  }
  const stride = tilePx + gapPx;
  const boardW = gridW * stride - gapPx;
  const boardH = gridH * stride - gapPx;
  const originX = FARM_CX - boardW / 2;
  const originY = FARM_CY - boardH / 2;
  return { tilePx, gapPx, stride, originX, originY, boardW, boardH };
}

export function tileToWorldCenter(gx: number, gy: number, m: FarmMetrics): [number, number] {
  return [m.originX + gx * m.stride + m.tilePx / 2, m.originY + gy * m.stride + m.tilePx / 2];
}

export function brookCenterX(y: number): number {
  return 1500 + Math.sin((y - 645) * 0.0052) * 44 + ((y - 645) / 700) * 18;
}

export function isInsideWater(x: number, y: number, bridgeOpen = true): boolean {
  // Walkable rustic wooden bridge across the brook (only crossable once Tier 4 unlocks it)
  if (bridgeOpen && x >= 1412 && x <= 1588 && y >= 604 && y <= 688) return false;
  const dxPond = (x - 1570) / 184;
  const dyPond = (y - 925) / 112;
  if (dxPond * dxPond + dyPond * dyPond < 1.0) return true;
  return Math.abs(x - brookCenterX(y)) < 42;
}

export function clampToValley(
  x: number,
  y: number,
  prevX: number,
  prevY: number,
  bridgeOpen = true,
): { x: number; y: number } {
  const cx = Math.max(295, Math.min(1765, x));
  const cy = Math.max(255, Math.min(1155, y));
  if (!isInsideWater(cx, cy, bridgeOpen)) return { x: cx, y: cy };
  const cPrevY = Math.max(255, Math.min(1155, prevY));
  if (!isInsideWater(cx, cPrevY, bridgeOpen)) return { x: cx, y: cPrevY };
  const cPrevX = Math.max(295, Math.min(1765, prevX));
  if (!isInsideWater(cPrevX, cy, bridgeOpen)) return { x: cPrevX, y: cy };
  return { x: cPrevX, y: cPrevY };
}

export function getActiveGlowPoints(
  unlockedDecor: DecorId[],
  sceneMode: "island" | "stage",
  visibleStations?: ReadonlySet<ValleyStationId> | ReadonlySet<IslandStationId>,
): Array<{ x: number; y: number; r: number }> {
  const has = (id: ValleyStationId) => !visibleStations || (visibleStations as ReadonlySet<string>).has(id);
  const pts: Array<{ x: number; y: number; r: number }> = [];
  if (has("bot-station")) {
    pts.push({ x: STATION_DEFS["bot-station"].x + 36, y: STATION_DEFS["bot-station"].y - 46, r: 95 });
  }
  if (has("upgrade-barn")) {
    pts.push({ x: STATION_DEFS["upgrade-barn"].x, y: STATION_DEFS["upgrade-barn"].y - 68, r: 105 });
  }
  if (has("machine-workshop")) {
    pts.push({ x: STATION_DEFS["machine-workshop"].x + 12, y: STATION_DEFS["machine-workshop"].y - 52, r: 90 });
  }
  if (has("village-portal")) {
    pts.push(
      { x: STATION_DEFS["village-portal"].x - 52, y: STATION_DEFS["village-portal"].y - 115, r: 85 },
      { x: STATION_DEFS["village-portal"].x + 52, y: STATION_DEFS["village-portal"].y - 115, r: 85 },
    );
  }
  if (has("festival-pavilion")) {
    pts.push(
      { x: STATION_DEFS["festival-pavilion"].x - 42, y: STATION_DEFS["festival-pavilion"].y - 96, r: 96 },
      { x: STATION_DEFS["festival-pavilion"].x + 42, y: STATION_DEFS["festival-pavilion"].y - 96, r: 96 },
    );
  }
  if (sceneMode !== "island") return pts;
  if (unlockedDecor.includes("lantern-row")) {
    for (const lp of DECOR_PLACEMENTS["lantern-row"]) {
      pts.push({ x: lp.x + 12, y: lp.y - 72, r: 120 });
    }
  }
  if (unlockedDecor.includes("star-fountain")) {
    const f = DECOR_PLACEMENTS["star-fountain"][0];
    pts.push({ x: f.x, y: f.y - 76, r: 115 });
  }
  if (unlockedDecor.includes("greenhouse")) {
    const g = DECOR_PLACEMENTS.greenhouse[0];
    pts.push({ x: g.x, y: g.y - 54, r: 110 });
  }
  return pts;
}

function makeRng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function traceSmoothPolyline(ctx: CanvasRenderingContext2D, pts: Array<[number, number]>) {
  if (pts.length < 2) return;
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length - 1; i++) {
    const mx = (pts[i][0] + pts[i + 1][0]) * 0.5;
    const my = (pts[i][1] + pts[i + 1][1]) * 0.5;
    ctx.quadraticCurveTo(pts[i][0], pts[i][1], mx, my);
  }
  const last = pts[pts.length - 1];
  ctx.lineTo(last[0], last[1]);
}

function roundRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

/**
 * Paint the seamless hand-painted storybook valley ground (meadow, dirt paths,
 * stepping stones, meandering east brook & turquoise pond, delicate flora).
 */
export function paintValleyBase(ctx: CanvasRenderingContext2D, unlockTier = 5): void {
  const rng = makeRng(20261219);

  // 1. Calm sunlit sage-lime meadow base (low contrast so crops, NPCs & Mochi stand out)
  const baseGrad = ctx.createLinearGradient(0, 0, WORLD_W, WORLD_H);
  baseGrad.addColorStop(0, "#a8cb6f");
  baseGrad.addColorStop(0.5, "#92bc5e");
  baseGrad.addColorStop(1, "#7ca74c");
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, WORLD_W, WORLD_H);

  // Radial gentle vignette toward woodland perimeter
  const edgeShade = ctx.createRadialGradient(FARM_CX, FARM_CY, 380, FARM_CX, FARM_CY, 1180);
  edgeShade.addColorStop(0, "rgba(244, 240, 175, 0.14)");
  edgeShade.addColorStop(0.65, "rgba(120, 162, 72, 0.0)");
  edgeShade.addColorStop(1, "rgba(68, 102, 42, 0.28)");
  ctx.fillStyle = edgeShade;
  ctx.fillRect(0, 0, WORLD_W, WORLD_H);

  // 2. Soft watercolor meadow blotches
  for (let i = 0; i < 95; i++) {
    const bx = rng() * WORLD_W;
    const by = rng() * WORLD_H;
    const rx = 55 + rng() * 145;
    const ry = rx * (0.55 + rng() * 0.35);
    ctx.save();
    ctx.translate(bx, by);
    ctx.rotate(rng() * Math.PI);
    ctx.fillStyle =
      i % 3 === 0
        ? "rgba(186, 214, 116, 0.22)"
        : i % 3 === 1
          ? "rgba(118, 162, 70, 0.18)"
          : "rgba(96, 140, 58, 0.14)";
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Soft slightly richer grassy clearing behind the central farm
  ctx.fillStyle = "rgba(112, 154, 62, 0.26)";
  roundRectPath(ctx, FARM_CX - 305, FARM_CY - 305, 610, 610, 34);
  ctx.fill();

  // 3. Winding warm creamy-sand dirt paths revealed progressively as areas unlock
  const paths: Array<Array<[number, number]>> = [
    // Always: south entrance up to central farm clearing & cozy west spur to Trạm Bot
    [
      [1024, 1345],
      [1024, 1120],
      [1024, 1005],
    ],
    [
      [1024, 1010],
      [755, 1010],
      [605, 960],
      [615, 760],
      [620, 650],
    ],
  ];
  if (unlockTier >= 2) {
    // North-west spur to Bảng Nhiệm Vụ
    paths.push([
      [620, 650],
      [660, 460],
      [760, 420],
    ]);
  }
  if (unlockTier >= 3) {
    // North promenade to Star Fountain & Upgrade Barn + west spur to Xưởng Máy
    paths.push(
      [
        [760, 420],
        [1040, 405],
        [1300, 428],
      ],
      [
        [1300, 428],
        [1340, 525],
        [1325, 655],
      ],
      [
        [615, 760],
        [530, 748],
        [468, 738],
      ],
    );
  }
  if (unlockTier >= 4) {
    // East lane across wooden bridge (to Cổng Làng & Lễ Hội) & south-east pond loop
    paths.push(
      [
        [1315, 655],
        [1425, 650],
        [1585, 648],
        [1655, 615],
      ],
      [
        [1585, 648],
        [1616, 722],
        [1618, 782],
      ],
      [
        [1325, 655],
        [1355, 800],
        [1335, 935],
        [1235, 1010],
        [1024, 1010],
      ],
    );
  }

  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  const pathPasses: Array<{ color: string; width: number }> = [
    { color: "rgba(155, 128, 72, 0.35)", width: 76 },
    { color: "#d9bb84", width: 60 },
    { color: "#ead2a3", width: 38 },
  ];
  for (const pass of pathPasses) {
    ctx.strokeStyle = pass.color;
    ctx.lineWidth = pass.width;
    for (const pts of paths) {
      traceSmoothPolyline(ctx, pts);
      ctx.stroke();
    }
  }
  ctx.restore();

  // Warm rounded stepping stones filtered by the same unlock tiers
  const stoneDefs: Array<[number, number, number]> = [
    [1024, 1285, 0], [1004, 1235, 0], [1036, 1185, 0], [1018, 1135, 0], [1030, 1068, 0], [1016, 1018, 0],
    [875, 1010, 0], [745, 998, 0], [625, 845, 0], [620, 720, 0],
    [670, 520, 2],
    [1370, 654, 4], [1605, 636, 4], [1345, 835, 4],
  ];
  for (const [sx, sy, minTier] of stoneDefs) {
    if (unlockTier < minTier) continue;
    const rx = 14 + rng() * 7;
    const ry = 10 + rng() * 5;
    ctx.save();
    ctx.translate(sx + (rng() - 0.5) * 6, sy + (rng() - 0.5) * 6);
    ctx.rotate((rng() - 0.5) * 0.6);
    ctx.fillStyle = "#cfc0a2";
    ctx.strokeStyle = "rgba(63, 40, 24, 0.35)";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // 4. East meandering brook + turquoise pond (outer mossy bank -> sandy rim -> shallow -> deep)
  const brookPts: Array<[number, number]> = [];
  for (let y = -40; y <= WORLD_H + 40; y += 28) {
    brookPts.push([brookCenterX(y), y]);
  }

  const drawWaterStroke = (color: string, width: number) => {
    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    traceSmoothPolyline(ctx, brookPts);
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
    ctx.restore();
  };

  const drawPondLayer = (color: string, rx: number, ry: number) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.ellipse(1570, 925, rx, ry, -0.06, 0, Math.PI * 2);
    ctx.fill();
  };

  drawWaterStroke("rgba(92, 134, 56, 0.55)", 104);
  drawPondLayer("rgba(92, 134, 56, 0.55)", 206, 132);

  drawWaterStroke("#dfd0a6", 86);
  drawPondLayer("#dfd0a6", 192, 120);

  drawWaterStroke("#7ed9df", 70);
  drawPondLayer("#7ed9df", 178, 108);

  drawWaterStroke("#49b3c4", 48);
  drawPondLayer("#49b3c4", 150, 88);

  // Soft sunlit aqua highlight arc along the upper-left curve (keeps pond-brook junction seamless)
  ctx.save();
  ctx.strokeStyle = "rgba(255, 255, 255, 0.22)";
  ctx.lineWidth = 3;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.ellipse(1570, 925, 146, 84, -0.06, Math.PI * 0.92, Math.PI * 1.48);
  ctx.stroke();
  ctx.restore();

  // Scattered rounded river pebbles & tiny pond lily pads
  for (let i = 0; i < 24; i++) {
    const ang = (i / 24) * Math.PI * 2 + rng() * 0.2;
    const px = 1570 + Math.cos(ang) * (182 + rng() * 8);
    const py = 925 + Math.sin(ang) * (112 + rng() * 6);
    if (py < 690) continue;
    ctx.fillStyle = i % 2 === 0 ? "#c7bca4" : "#b5ab94";
    ctx.strokeStyle = "rgba(63, 40, 24, 0.35)";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.ellipse(px, py, 6 + rng() * 5, 4 + rng() * 3, rng() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  const lilyPads: Array<[number, number, number]> = [
    [1495, 885, 14],
    [1518, 868, 10],
    [1665, 965, 15],
  ];
  for (const [lx, ly, lr] of lilyPads) {
    ctx.fillStyle = "#5fae4f";
    ctx.strokeStyle = "rgba(63, 40, 24, 0.45)";
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(lx, ly, lr, 0.35, Math.PI * 2 - 0.15);
    ctx.lineTo(lx, ly);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // 5. Delicate low-contrast grass tufts & tiny meadow clover/buttercups away from farm & water
  for (let i = 0; i < 260; i++) {
    const gx = 120 + rng() * (WORLD_W - 240);
    const gy = 140 + rng() * (WORLD_H - 220);
    if (Math.abs(gx - FARM_CX) < 330 && Math.abs(gy - FARM_CY) < 325) continue;
    if (isInsideWater(gx, gy) || Math.abs(gx - brookCenterX(gy)) < 75) continue;
    if (Math.abs(gx - 1024) < 50 && gy > 1000) continue;

    ctx.strokeStyle = "rgba(74, 114, 42, 0.42)";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(gx - 4, gy);
    ctx.quadraticCurveTo(gx - 6, gy - 7, gx - 8, gy - 9);
    ctx.moveTo(gx, gy);
    ctx.quadraticCurveTo(gx, gy - 8, gx + 1, gy - 11);
    ctx.moveTo(gx + 4, gy);
    ctx.quadraticCurveTo(gx + 6, gy - 6, gx + 8, gy - 8);
    ctx.stroke();

    if (i % 5 === 0) {
      ctx.fillStyle = i % 10 === 0 ? "#fef3c7" : "#fde68a";
      ctx.beginPath();
      ctx.arc(gx + 6, gy - 4, 2.8, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}
