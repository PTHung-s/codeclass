/**
 * Full-screen 2D Top-Down 3/4 Storybook Valley (`Thu Hoạch Nắng Mai`).
 *
 * Replaces Three.js low-poly 3D with a cohesive hand-painted 2D RPG world
 * inspired by *Stardew Valley*, *Fields of Mistria*, and *Zelda: The Minish Cap*:
 *   1. `bgCanvas`: cached seamless painted meadow/paths/brook/pond + animated water
 *      ripples + farm soil/wet tiles + wooden bridge + unified angled drop shadows.
 *   2. `worldLayer`: true Y-sorted (`zIndex = Math.round(footY)`) nature props,
 *      5 landmark stations, unlockable decors (with rotating SVG windmill sails),
 *      crop entities & chips, 6 NPCs, companion & lead Mochi workers, and Player.
 *   3. `fxCanvas`: live Light/Warm/Dark atmosphere & lantern light pools + weather
 *      particles (rain, storm, frost, starfall) + burst particles.
 *   4. `hudOverlay`: crisp screen-space projected station pills, `[E]` interact
 *      prompt, floating score FX, range highlights, Stage 4 tickets, & collection rack.
 */

import { memo, useEffect, useMemo, useRef, useState } from "react";
import { Check, Compass, Flame, MapPin, Sparkles } from "lucide-react";
import { MochiMascot } from "../../../components/mascot/MochiMascot";
import { normalizeMascotId, type MochiExpr } from "../../../lib/mascot/catalog";
import { cn } from "../../../lib/utils";
import {
  SproutActor,
  type ActiveFx,
  type ActorSpeech,
  type BurstParticle,
  type OrderTicketState,
} from "../GridWorldStage";
import { resolveCropGrowthSprite, type GridThemePack } from "../themePacks";
import { computeLiveCropState, formatCountdown } from "../useGridSession";
import type {
  DecorId,
  HighlightOverlay,
  IslandStationId,
  NpcId,
  NpcItem,
  ResolvedPerf,
  WeatherId,
  WorldState,
} from "../types";
import { BotActorSvg, type BotMood } from "./BotActorSvg";
import {
  BRIDGE_DEF,
  clampToValley,
  computeFarmMetrics,
  DECOR_PLACEMENTS,
  FARM_CX,
  FARM_CY,
  getActiveGlowPoints,
  LIGHTHOUSE_DEF,
  MACHINE_PROP_POS,
  NATURE_PROPS,
  NPC_POS,
  paintValleyBase,
  STATION_DEFS,
  STATION_ORDER,
  tileToWorldCenter,
  WORLD_H,
  WORLD_SPRITES,
  WORLD_W,
} from "./valleyLayout";

export interface IslandWorld2DProps {
  world: WorldState;
  theme: GridThemePack;
  sceneMode: "island" | "stage";
  perfMode: ResolvedPerf;
  paused?: boolean;
  insetLeft?: number;
  cameraResetKey?: number;
  unlockedDecor?: DecorId[];
  botActive?: boolean;
  botMood?: BotMood;
  botPos?: { x: number; y: number } | null;
  botSpeech?: ActorSpeech | null;
  /** Valid owned Gacha mascot ID to work the Free Island farm; falls back to BotActorSvg when empty. */
  workerMascot?: string | null;
  /** Extra owned Mochi companion workers (slots #2 and #3 unlocked via Ascension). */
  companionWorkers?: string[];
  weatherId?: WeatherId;
  npcs?: NpcItem[];
  onNpcClick?: (npcId: NpcId) => void;
  unlockTier?: number;
  visibleStations?: IslandStationId[];
  showBridge?: boolean;
  highlightStation?: IslandStationId | null;
  showFarmCoords?: boolean;
  interactive?: boolean;
  dragSelectRange?: boolean;
  onTileClick?: (x: number, y: number) => void;
  onTileRightClick?: (x: number, y: number) => void;
  onRangeDragChange?: (range: [number, number] | null, row: number) => void;
  onRangeDragEnd?: (range: [number, number], row: number) => void;
  onStationActivate?: (stationId: IslandStationId) => void;
  onOrderClick?: (ticket: OrderTicketState) => void;
  onSpeciesClick?: (speciesId: number) => void;
  actorName: string;
  actorAvatarUrl?: string | null;
  actorMascot?: string | null;
  actorExpr?: MochiExpr;
  actorHopKey?: number;
  actorTeleport?: boolean;
  fastMotion?: boolean;
  shakeKey?: number;
  combo?: number;
  highlight: HighlightOverlay | null;
  fxList: ActiveFx[];
  bursts: BurstParticle[];
  speech: ActorSpeech | null;
  orderTickets?: OrderTicketState[];
  watchingLabel?: string | null;
  onExitWatch?: () => void;
  nowMs?: number;
  machineLevels?: Record<string, number>;
  relicCount?: number;
  activeFestivalEmoji?: string | null;
  onLighthouseClick?: () => void;
  onInspectCoordInsert?: (x: number, y: number) => void;
  aoeWaves?: AoeWaveItem[];
}

export interface AoeWaveItem {
  id: number;
  kind: "sprinkler" | "harvester" | "planter" | "mill" | "fertilize";
  x: number;
  y: number;
  radius: number;
}

interface SimAoeWave {
  kind: AoeWaveItem["kind"];
  wx: number;
  wy: number;
  maxRadiusPx: number;
  life: number;
  maxLife: number;
}

type ThemeAtmos = "light" | "warm" | "dark";

const MUT_STYLE: Record<string, { bg: string; border: string; icon: string }> = {
  wet: { bg: "#e0f2fe", border: "#0284c7", icon: "💧" },
  shocked: { bg: "#fef08a", border: "#ca8a04", icon: "⚡" },
  frozen: { bg: "#cffafe", border: "#0891b2", icon: "❄" },
  starlight: { bg: "#fde68a", border: "#b45309", icon: "★" },
};

function readThemeAtmos(): ThemeAtmos {
  if (typeof document === "undefined") return "light";
  const el = document.documentElement;
  if (el.classList.contains("dark")) return "dark";
  if (el.getAttribute("data-theme") === "warm") return "warm";
  return "light";
}

interface CamState {
  tx: number;
  ty: number;
  zoom: number;
}

function getMinZoom(viewW: number, viewH: number): number {
  return Math.max(0.55, viewW / WORLD_W, viewH / WORLD_H);
}

function clampCamera(cam: CamState, viewW: number, viewH: number): CamState {
  const minZ = getMinZoom(viewW, viewH);
  const zoom = Math.max(minZ, Math.min(1.65, cam.zoom));
  const scaledW = WORLD_W * zoom;
  const scaledH = WORLD_H * zoom;
  const minTx = viewW - scaledW;
  const minTy = viewH - scaledH;
  const tx = scaledW <= viewW ? (viewW - scaledW) * 0.5 : Math.max(minTx, Math.min(0, cam.tx));
  const ty = scaledH <= viewH ? (viewH - scaledH) * 0.5 : Math.max(minTy, Math.min(0, cam.ty));
  return { tx, ty, zoom };
}

function getDefaultCamera(
  viewW: number,
  viewH: number,
  insetLeft: number,
  sceneMode: "island" | "stage",
  world: WorldState,
  unlockTier = 5,
): CamState {
  const effInset = viewW >= 1024 ? insetLeft : 0;
  const effW = Math.max(320, viewW - effInset);
  const effCenterX = effInset + effW * 0.5;
  const minZ = getMinZoom(viewW, viewH);

  let zoom: number;
  let focusX = 1040;
  let focusY = 595;
  if (sceneMode === "island") {
    if (unlockTier <= 1) {
      zoom = Math.max(minZ, Math.min(1.16, Math.min(effW / 1080, viewH / 720)));
      focusX = 855;
      focusY = 695;
    } else if (unlockTier === 2) {
      zoom = Math.max(minZ, Math.min(1.06, Math.min(effW / 1280, viewH / 880)));
      focusX = 885;
      focusY = 615;
    } else {
      zoom = Math.max(minZ, Math.min(1.02, Math.min(effW / 1640, viewH / 1180)));
      focusX = 1040;
      focusY = 595;
    }
  } else {
    const fm = computeFarmMetrics(world.width, world.height);
    zoom = Math.max(minZ, Math.min(1.32, Math.min(effW / Math.max(820, fm.boardW + 260), viewH / Math.max(520, fm.boardH + 260))));
    focusX = FARM_CX;
    focusY = FARM_CY;
  }

  return clampCamera(
    {
      tx: effCenterX - focusX * zoom,
      ty: viewH * 0.5 - focusY * zoom,
      zoom,
    },
    viewW,
    viewH,
  );
}

interface WeatherParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  len: number;
  size: number;
  phase: number;
}

interface SimBurst {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  color: string;
  size: number;
}

const COMP_OFFSETS: Array<[number, number]> = [
  [-54, 18],
  [54, 22],
];

const COMPANION_REST_POS: Array<[number, number]> = [
  [445, 658],
  [595, 672],
];

const BUTTERFLIES = [
  { hx: 590, hy: 435, rx: 46, ry: 28, fx: 0.72, fy: 1.15, phase: 0.4, color: "#fef08a", accent: "#f59e0b" },
  { hx: 875, hy: 1005, rx: 52, ry: 26, fx: 0.63, fy: 1.05, phase: 1.9, color: "#bae6fd", accent: "#0284c7" },
  { hx: 1175, hy: 1005, rx: 48, ry: 30, fx: 0.68, fy: 0.96, phase: 3.3, color: "#fbcfe8", accent: "#db2777" },
  { hx: 1390, hy: 515, rx: 42, ry: 26, fx: 0.78, fy: 1.12, phase: 4.6, color: "#fde68a", accent: "#d97706" },
  { hx: 1685, hy: 705, rx: 55, ry: 34, fx: 0.58, fy: 0.92, phase: 5.5, color: "#fed7aa", accent: "#ea580c" },
] as const;

const POND_KOI = [
  { cx: 1555, cy: 922, rx: 68, ry: 34, speed: 0.42, phase: 0.0, size: 11, color: "#f97316", spot: "#fff7ed" },
  { cx: 1588, cy: 934, rx: 56, ry: 28, speed: -0.36, phase: 2.2, size: 9.5, color: "#fbbf24", spot: "#ffffff" },
  { cx: 1568, cy: 912, rx: 82, ry: 40, speed: 0.28, phase: 4.1, size: 10.5, color: "#fef3c7", spot: "#ef4444" },
] as const;

const MACHINE_PROP_META: Array<{ id: keyof typeof MACHINE_PROP_POS; label: string }> = [
  { id: "scanner", label: "Máy Quét" },
  { id: "sprinkler", label: "Máy Tưới" },
  { id: "mill", label: "Cối Xay" },
];

function drawUnifiedShadow(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  rx: number,
  ry: number,
  alpha = 0.27,
) {
  ctx.fillStyle = `rgba(34, 54, 26, ${alpha})`;
  ctx.beginPath();
  ctx.ellipse(x + 7, y + 4, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
}

const IslandWorld2D = memo(function IslandWorld2D({
  world,
  theme,
  sceneMode,
  perfMode,
  paused = false,
  insetLeft = 0,
  cameraResetKey = 0,
  unlockedDecor = [],
  botActive = false,
  botMood = "sleeping",
  botPos = null,
  botSpeech = null,
  workerMascot = null,
  companionWorkers = [],
  weatherId = "sunny",
  npcs = [],
  onNpcClick,
  unlockTier = 5,
  visibleStations = STATION_ORDER,
  showBridge = true,
  highlightStation = null,
  showFarmCoords = false,
  interactive = true,
  dragSelectRange = false,
  onTileClick,
  onTileRightClick,
  onRangeDragChange,
  onRangeDragEnd,
  onStationActivate,
  onOrderClick,
  onSpeciesClick,
  actorName,
  actorAvatarUrl,
  actorMascot,
  actorExpr = "idle",
  actorHopKey = 0,
  actorTeleport = false,
  fastMotion = false,
  shakeKey = 0,
  combo = 0,
  highlight,
  fxList,
  bursts,
  speech,
  orderTickets,
  watchingLabel,
  onExitWatch,
  nowMs,
  machineLevels,
  relicCount = 0,
  activeFestivalEmoji = null,
  onLighthouseClick,
  onInspectCoordInsert,
  aoeWaves,
}: IslandWorld2DProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const bgCanvasRef = useRef<HTMLCanvasElement>(null);
  const fxCanvasRef = useRef<HTMLCanvasElement>(null);
  const worldLayerRef = useRef<HTMLDivElement>(null);

  const playerDomRef = useRef<HTMLDivElement>(null);
  const playerHopRef = useRef<HTMLDivElement>(null);
  const botDomRef = useRef<HTMLDivElement>(null);
  const compDomRefs = useRef<Array<HTMLDivElement | null>>([null, null]);
  const hlLabelRef = useRef<HTMLDivElement>(null);
  const promptDomRef = useRef<HTMLDivElement>(null);
  const stationLabelRefs = useRef<Partial<Record<IslandStationId, HTMLButtonElement | null>>>({});
  const fxDomRefs = useRef<Map<number, HTMLDivElement>>(new Map());

  const [nearbyStation, setNearbyStation] = useState<IslandStationId | null>(null);
  const [hoveredStation, setHoveredStation] = useState<IslandStationId | null>(null);
  const [hoveredTileState, setHoveredTileState] = useState<{ x: number; y: number } | null>(null);
  const [compassOpen, setCompassOpen] = useState(false);
  const [playerFacing, setPlayerFacing] = useState<1 | -1>(1);
  const [botFacing, setBotFacing] = useState<1 | -1>(1);
  const [roamingExpr, setRoamingExpr] = useState<MochiExpr>("idle");

  const clampedRelics = Math.min(5, Math.max(0, Math.trunc(relicCount || 0)));
  const lighthouseRatio = clampedRelics / 5;
  const showLighthouse = sceneMode === "island" && (unlockTier >= 3 || clampedRelics > 0);

  const isEco = perfMode === "eco";
  const validMascot = useMemo(() => normalizeMascotId(actorMascot), [actorMascot]);
  const validWorkerMascot = useMemo(() => normalizeMascotId(workerMascot), [workerMascot]);
  const workerExpr: MochiExpr =
    botMood === "sleeping"
      ? "sleep"
      : botMood === "working"
        ? "happy"
        : botMood === "happy"
          ? "excited"
          : botMood === "warn"
            ? "surprised"
            : "idle";

  const farmMetrics = useMemo(() => computeFarmMetrics(world.width, world.height), [world.width, world.height]);
  const presentNpcs = useMemo(() => npcs.filter((n) => n.present), [npcs]);
  const visibleStationSet = useMemo(() => new Set<IslandStationId>(visibleStations), [visibleStations]);
  const showMachineProps = sceneMode === "island" && visibleStationSet.has("machine-workshop");
  const hlSet = useMemo(() => {
    const s = new Set<string>();
    if (highlight) for (const [hx, hy] of highlight.cells) s.add(`${hx},${hy}`);
    return s;
  }, [highlight]);

  const propsRef = useRef({
    world,
    theme,
    farmMetrics,
    sceneMode,
    perfMode,
    paused,
    insetLeft,
    unlockedDecor,
    botActive,
    botPos,
    weatherId,
    companionWorkers,
    presentNpcs,
    unlockTier,
    visibleStationSet,
    showBridge,
    showFarmCoords,
    hlSet,
    highlight,
    interactive,
    dragSelectRange,
    onTileClick,
    onTileRightClick,
    onRangeDragChange,
    onRangeDragEnd,
    onStationActivate,
    onInspectCoordInsert,
    showLighthouse,
    showMachineProps,
    relicCount: clampedRelics,
    activeFestivalEmoji,
    fxList,
    actorTeleport,
    fastMotion,
  });
  propsRef.current = {
    world,
    theme,
    farmMetrics,
    sceneMode,
    perfMode,
    paused,
    insetLeft,
    unlockedDecor,
    botActive,
    botPos,
    weatherId,
    companionWorkers,
    presentNpcs,
    unlockTier,
    visibleStationSet,
    showBridge,
    showFarmCoords,
    hlSet,
    highlight,
    interactive,
    dragSelectRange,
    onTileClick,
    onTileRightClick,
    onRangeDragChange,
    onRangeDragEnd,
    onStationActivate,
    onInspectCoordInsert,
    showLighthouse,
    showMachineProps,
    relicCount: clampedRelics,
    activeFestivalEmoji,
    fxList,
    actorTeleport,
    fastMotion,
  };

  // Offscreen static painted valley canvas + sprite Image cache
  const valleyCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const imgCacheRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const simRef = useRef<{
    size: { w: number; h: number };
    cam: CamState;
    camGoal: CamState | null;
    playerPos: { x: number; y: number };
    botWorldPos: { x: number; y: number };
    compPos: Array<{ x: number; y: number }>;
    walkTarget: { x: number; y: number } | null;
    pendingStation: IslandStationId | null;
    pendingTile: { x: number; y: number } | null;
    hoveredTile: { x: number; y: number } | null;
    hoveredStation: IslandStationId | null;
    walkPhase: number;
    shakeMag: number;
    themeAtmos: ThemeAtmos;
    lastNearby: IslandStationId | null;
    lastFacing: 1 | -1;
    lastBotFacing: 1 | -1;
    lastMoving: boolean;
    lastBurstId: number;
    simBursts: SimBurst[];
    lastWaveId: number;
    activeWaves: SimAoeWave[];
    weatherParticles: WeatherParticle[];
    weatherType: WeatherId;
    lightningFlash: number;
  } | null>(null);

  // Initialize & preload images + run single rAF loop
  useEffect(() => {
    const container = containerRef.current;
    const bgCanvas = bgCanvasRef.current;
    const fxCanvas = fxCanvasRef.current;
    if (!container || !bgCanvas || !fxCanvas) return;

    const getImg = (src: string): HTMLImageElement | null => {
      let im = imgCacheRef.current.get(src);
      if (!im) {
        im = new Image();
        im.decoding = "async";
        im.src = src;
        imgCacheRef.current.set(src, im);
      }
      return im.complete && im.naturalWidth > 0 ? im : null;
    };

    // Preload bridge & terrain sprites immediately
    getImg(WORLD_SPRITES.bridge);
    for (const ts of Object.values(propsRef.current.theme.terrainSprites)) getImg(ts);

    // Paint static 2048×1360 storybook valley onto cached offscreen canvas once
    if (!valleyCanvasRef.current) {
      const off = document.createElement("canvas");
      off.width = WORLD_W;
      off.height = WORLD_H;
      const octx = off.getContext("2d");
      if (octx) paintValleyBase(octx, propsRef.current.unlockTier);
      valleyCanvasRef.current = off;
    }

    // Offscreen darkness mask canvas for crisp moonlit lantern cutouts
    const nightMaskCanvas = document.createElement("canvas");

    const initRect = container.getBoundingClientRect();
    const initW = Math.max(320, Math.round(initRect.width));
    const initH = Math.max(240, Math.round(initRect.height));
    const initFm = propsRef.current.farmMetrics;
    const [stageAx, stageAy] = tileToWorldCenter(
      propsRef.current.world.actor.x,
      propsRef.current.world.actor.y,
      initFm,
    );
    const spawnPos =
      propsRef.current.sceneMode === "island"
        ? { x: FARM_CX, y: Math.min(980, initFm.originY + initFm.boardH + 34) }
        : { x: stageAx, y: stageAy };

    const st = {
      size: { w: initW, h: initH },
      cam: getDefaultCamera(initW, initH, propsRef.current.insetLeft, propsRef.current.sceneMode, propsRef.current.world, propsRef.current.unlockTier),
      camGoal: null as CamState | null,
      playerPos: { ...spawnPos },
      botWorldPos: { x: 525, y: 655 },
      compPos: [
        { x: COMPANION_REST_POS[0][0], y: COMPANION_REST_POS[0][1] },
        { x: COMPANION_REST_POS[1][0], y: COMPANION_REST_POS[1][1] },
      ],
      walkTarget: null as { x: number; y: number } | null,
      pendingStation: null as IslandStationId | null,
      pendingTile: null as { x: number; y: number } | null,
      hoveredTile: null as { x: number; y: number } | null,
      hoveredStation: null as IslandStationId | null,
      walkPhase: 0,
      shakeMag: 0,
      themeAtmos: readThemeAtmos(),
      lastNearby: null as IslandStationId | null,
      lastFacing: 1 as 1 | -1,
      lastBotFacing: 1 as 1 | -1,
      lastMoving: false,
      lastBurstId: 0,
      simBursts: [] as SimBurst[],
      lastWaveId: 0,
      activeWaves: [] as SimAoeWave[],
      weatherParticles: [] as WeatherParticle[],
      weatherType: propsRef.current.weatherId,
      lightningFlash: 0,
    };
    simRef.current = st;

    const rebuildWeather = (wid: WeatherId) => {
      st.weatherType = wid;
      st.weatherParticles = [];
      if (propsRef.current.perfMode === "eco" || wid === "sunny") return;
      const count = wid === "storm" ? 160 : wid === "rain" ? 110 : wid === "frost" ? 85 : 68;
      for (let i = 0; i < count; i++) {
        st.weatherParticles.push({
          x: Math.random() * st.size.w,
          y: Math.random() * st.size.h,
          vx: wid === "rain" ? -75 : wid === "storm" ? -160 : wid === "frost" ? -18 + Math.random() * 36 : -26 + Math.random() * 14,
          vy: wid === "rain" ? 560 + Math.random() * 140 : wid === "storm" ? 760 + Math.random() * 180 : wid === "frost" ? 42 + Math.random() * 34 : 34 + Math.random() * 28,
          len: wid === "storm" ? 20 + Math.random() * 10 : 14 + Math.random() * 8,
          size: wid === "starfall" ? 2 + Math.random() * 2.5 : 2.2 + Math.random() * 2.4,
          phase: Math.random() * Math.PI * 2,
        });
      }
    };
    rebuildWeather(st.weatherType);

    const resizeCanvases = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, propsRef.current.perfMode === "eco" ? 1 : 2);
      const pw = Math.max(1, Math.round(st.size.w * dpr));
      const ph = Math.max(1, Math.round(st.size.h * dpr));
      if (bgCanvas.width !== pw || bgCanvas.height !== ph) {
        bgCanvas.width = pw;
        bgCanvas.height = ph;
        fxCanvas.width = pw;
        fxCanvas.height = ph;
      }
      if (nightMaskCanvas.width !== st.size.w || nightMaskCanvas.height !== st.size.h) {
        nightMaskCanvas.width = st.size.w;
        nightMaskCanvas.height = st.size.h;
      }
    };
    resizeCanvases();

    let forceRedraw = false;

    const syncCameraAndStationPills = (shakeX = 0, shakeY = 0) => {
      if (worldLayerRef.current) {
        worldLayerRef.current.style.transform = `translate3d(${(st.cam.tx + shakeX).toFixed(2)}px, ${(st.cam.ty + shakeY).toFixed(2)}px, 0) scale(${st.cam.zoom.toFixed(4)})`;
      }
      const pr = propsRef.current;
      if (pr.sceneMode === "island") {
        for (const sid of STATION_ORDER) {
          const el = stationLabelRefs.current[sid];
          if (!el) continue;
          if (!pr.visibleStationSet.has(sid)) {
            el.style.display = "none";
            continue;
          }
          const def = STATION_DEFS[sid];
          const sx = st.cam.tx + shakeX + def.x * st.cam.zoom;
          const sy = st.cam.ty + shakeY + (def.y + def.labelOffsetY) * st.cam.zoom;
          const halfPill = Math.max(44, Math.min(82, (el.offsetWidth || 104) * 0.5));
          const pillH = Math.max(22, el.offsetHeight || 22);
          const cx = Math.max(halfPill + 10, Math.min(st.size.w - halfPill - 10, sx));
          const cy = Math.max(54 + pillH, Math.min(st.size.h - 78, sy));
          el.style.display = "";
          el.style.transform = `translate3d(${cx.toFixed(1)}px, ${cy.toFixed(1)}px, 0) translate(-50%, -100%)`;
        }
      } else {
        for (const sid of STATION_ORDER) {
          const el = stationLabelRefs.current[sid];
          if (el) el.style.display = "none";
        }
      }
    };

    const ro = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (!rect || rect.width < 40 || rect.height < 40) return;
      const prevW = st.size.w;
      const prevH = st.size.h;
      st.size = { w: Math.round(rect.width), h: Math.round(rect.height) };
      if (Math.abs(st.size.w - prevW) >= 24 || Math.abs(st.size.h - prevH) >= 24) {
        const pr = propsRef.current;
        st.cam = getDefaultCamera(st.size.w, st.size.h, pr.insetLeft, pr.sceneMode, pr.world, pr.unlockTier);
        st.camGoal = null;
      } else {
        st.cam = clampCamera(st.cam, st.size.w, st.size.h);
      }
      resizeCanvases();
      syncCameraAndStationPills(0, 0);
      forceRedraw = true;
    });
    ro.observe(container);

    const mo = new MutationObserver(() => {
      st.themeAtmos = readThemeAtmos();
    });
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["class", "data-theme"] });

    // Keyboard roaming on Free Island
    const keys = new Set<string>();
    const isTypingTarget = (t: EventTarget | null) => {
      const el = t as HTMLElement | null;
      const tag = el?.tagName?.toLowerCase();
      return Boolean(tag === "input" || tag === "textarea" || tag === "select" || el?.isContentEditable || el?.closest?.(".monaco-editor"));
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (propsRef.current.sceneMode !== "island" || isTypingTarget(e.target)) return;
      const k = e.key.toLowerCase();
      if (["w", "a", "s", "d", "arrowup", "arrowdown", "arrowleft", "arrowright"].includes(k)) {
        e.preventDefault();
        keys.add(k);
        st.walkTarget = null;
        st.pendingStation = null;
        st.pendingTile = null;
      } else if (k === "e" || e.key === " ") {
        e.preventDefault();
        if (st.lastNearby) {
          propsRef.current.onStationActivate?.(st.lastNearby);
        } else {
          const fm = propsRef.current.farmMetrics;
          const w = propsRef.current.world;
          const gx = Math.floor((st.playerPos.x - fm.originX) / fm.stride);
          const gy = Math.floor((st.playerPos.y - fm.originY) / fm.stride);
          if (gx >= 0 && gx < w.width && gy >= 0 && gy < w.height) {
            propsRef.current.onTileClick?.(gx, gy);
          }
        }
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      keys.delete(e.key.toLowerCase());
    };
    const onBlur = () => keys.clear();
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);

    // Coordinate helpers
    const clientToWorld = (clientX: number, clientY: number): { wx: number; wy: number } => {
      const rect = bgCanvas.getBoundingClientRect();
      return {
        wx: (clientX - rect.left - st.cam.tx) / st.cam.zoom,
        wy: (clientY - rect.top - st.cam.ty) / st.cam.zoom,
      };
    };

    const pickTileAt = (wx: number, wy: number): { x: number; y: number } | null => {
      const fm = propsRef.current.farmMetrics;
      const w = propsRef.current.world;
      const lx = wx - fm.originX;
      const ly = wy - fm.originY;
      if (lx < 0 || ly < 0) return null;
      const gx = Math.floor(lx / fm.stride);
      const gy = Math.floor(ly / fm.stride);
      if (gx < 0 || gx >= w.width || gy < 0 || gy >= w.height) return null;
      if (lx - gx * fm.stride > fm.tilePx || ly - gy * fm.stride > fm.tilePx) return null;
      return { x: gx, y: gy };
    };

    const pickStationAt = (wx: number, wy: number): IslandStationId | null => {
      if (propsRef.current.sceneMode !== "island") return null;
      for (const sid of [...STATION_ORDER].reverse()) {
        if (!propsRef.current.visibleStationSet.has(sid)) continue;
        const def = STATION_DEFS[sid];
        const halfW = def.w * 0.48;
        const h = def.w * 0.88;
        if (wx >= def.x - halfW && wx <= def.x + halfW && wy >= def.y - h && wy <= def.y + 14) {
          return sid;
        }
      }
      return null;
    };

    let draggingMode: "none" | "pan" | "range" = "none";
    let downClientX = 0;
    let downClientY = 0;
    let lastPanX = 0;
    let lastPanY = 0;
    let downBtn = 0;
    let rangeDrag: { startX: number; curX: number; row: number } | null = null;

    const onPointerDown = (e: PointerEvent) => {
      if ((e.target as HTMLElement | null)?.closest("button")) return;
      downClientX = e.clientX;
      downClientY = e.clientY;
      lastPanX = e.clientX;
      lastPanY = e.clientY;
      downBtn = e.button;

      const { wx, wy } = clientToWorld(e.clientX, e.clientY);
      if (e.button === 0 && e.shiftKey && propsRef.current.onInspectCoordInsert && pickTileAt(wx, wy)) {
        return;
      }
      if (e.button === 0 && propsRef.current.interactive && propsRef.current.dragSelectRange) {
        const t = pickTileAt(wx, wy);
        if (t) {
          draggingMode = "range";
          rangeDrag = { startX: t.x, curX: t.x, row: t.y };
          propsRef.current.onRangeDragChange?.([t.x, t.x], t.y);
          return;
        }
      }
      if (e.button === 0) {
        draggingMode = "pan";
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      const { wx, wy } = clientToWorld(e.clientX, e.clientY);
      if (draggingMode === "range" && rangeDrag) {
        const t = pickTileAt(wx, wy);
        if (t && t.x !== rangeDrag.curX) {
          rangeDrag.curX = t.x;
          propsRef.current.onRangeDragChange?.(
            [Math.min(rangeDrag.startX, t.x), Math.max(rangeDrag.startX, t.x)],
            rangeDrag.row,
          );
        }
        return;
      }

      if (draggingMode === "pan") {
        const moved = Math.hypot(e.clientX - downClientX, e.clientY - downClientY);
        if (moved > 5) {
          st.camGoal = null;
          const dx = e.clientX - lastPanX;
          const dy = e.clientY - lastPanY;
          st.cam = clampCamera({ tx: st.cam.tx + dx, ty: st.cam.ty + dy, zoom: st.cam.zoom }, st.size.w, st.size.h);
          container.style.cursor = "grabbing";
        }
        lastPanX = e.clientX;
        lastPanY = e.clientY;
        return;
      }

      if (!propsRef.current.interactive) {
        const inspectT = propsRef.current.showFarmCoords ? pickTileAt(wx, wy) : null;
        if (st.hoveredTile?.x !== inspectT?.x || st.hoveredTile?.y !== inspectT?.y) {
          st.hoveredTile = inspectT;
          setHoveredTileState(inspectT);
        }
        return;
      }
      const sid = pickStationAt(wx, wy);
      const t = sid ? null : pickTileAt(wx, wy);
      if (st.hoveredTile?.x !== t?.x || st.hoveredTile?.y !== t?.y) {
        st.hoveredTile = t;
        setHoveredTileState(t);
      }
      if (sid !== st.hoveredStation) {
        st.hoveredStation = sid;
        setHoveredStation(sid);
      }
      container.style.cursor = sid || t ? "pointer" : "grab";
    };

    const onPointerLeave = () => {
      if (st.hoveredTile) {
        st.hoveredTile = null;
        setHoveredTileState(null);
      }
      if (st.hoveredStation) {
        st.hoveredStation = null;
        setHoveredStation(null);
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      if (draggingMode === "range" && rangeDrag) {
        const lo = Math.min(rangeDrag.startX, rangeDrag.curX);
        const hi = Math.max(rangeDrag.startX, rangeDrag.curX);
        const row = rangeDrag.row;
        rangeDrag = null;
        draggingMode = "none";
        propsRef.current.onRangeDragEnd?.([lo, hi], row);
        return;
      }
      const moved = Math.hypot(e.clientX - downClientX, e.clientY - downClientY);
      draggingMode = "none";
      container.style.cursor = "grab";
      if (moved > 6 || !propsRef.current.interactive) return;

      const { wx, wy } = clientToWorld(e.clientX, e.clientY);
      if (downBtn === 2) {
        const t = pickTileAt(wx, wy);
        if (t) propsRef.current.onTileRightClick?.(t.x, t.y);
        return;
      }
      if (downBtn !== 0) return;

      // 0. Shift+Click coordinate insert for coding workflow
      if (e.shiftKey && propsRef.current.onInspectCoordInsert) {
        const shiftTile = pickTileAt(wx, wy);
        if (shiftTile) {
          propsRef.current.onInspectCoordInsert(shiftTile.x, shiftTile.y);
          return;
        }
      }

      // 1. Station click
      const sid = pickStationAt(wx, wy);
      if (sid) {
        const def = STATION_DEFS[sid];
        const dist = Math.hypot(st.playerPos.x - def.interactX, st.playerPos.y - def.interactY);
        if (dist < 175) {
          propsRef.current.onStationActivate?.(sid);
        } else {
          st.walkTarget = { x: def.interactX, y: def.interactY };
          st.pendingStation = sid;
          st.pendingTile = null;
        }
        return;
      }

      // 2. Farm tile click
      const tile = pickTileAt(wx, wy);
      if (tile) {
        if (propsRef.current.sceneMode === "island") {
          const [tx, ty] = tileToWorldCenter(tile.x, tile.y, propsRef.current.farmMetrics);
          const dist = Math.hypot(st.playerPos.x - tx, st.playerPos.y - ty);
          if (dist < 98) {
            propsRef.current.onTileClick?.(tile.x, tile.y);
          } else {
            st.walkTarget = { x: tx, y: ty };
            st.pendingTile = tile;
            st.pendingStation = null;
          }
        } else {
          propsRef.current.onTileClick?.(tile.x, tile.y);
        }
        return;
      }

      // 3. Free Island meadow click-to-walk
      if (propsRef.current.sceneMode === "island") {
        const dest = clampToValley(wx, wy, st.playerPos.x, st.playerPos.y, propsRef.current.showBridge);
        st.walkTarget = dest;
        st.pendingStation = null;
        st.pendingTile = null;
      }
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      st.camGoal = null;
      const rect = bgCanvas.getBoundingClientRect();
      const px = e.clientX - rect.left;
      const py = e.clientY - rect.top;
      const factor = e.deltaY < 0 ? 1.09 : 0.915;
      const minZ = getMinZoom(st.size.w, st.size.h);
      const nextZoom = Math.max(minZ, Math.min(1.65, st.cam.zoom * factor));
      const worldX = (px - st.cam.tx) / st.cam.zoom;
      const worldY = (py - st.cam.ty) / st.cam.zoom;
      st.cam = clampCamera(
        {
          tx: px - worldX * nextZoom,
          ty: py - worldY * nextZoom,
          zoom: nextZoom,
        },
        st.size.w,
        st.size.h,
      );
    };

    const onContextMenu = (e: MouseEvent) => e.preventDefault();
    container.addEventListener("pointerdown", onPointerDown);
    container.addEventListener("pointerleave", onPointerLeave);
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    container.addEventListener("wheel", onWheel, { passive: false });
    container.addEventListener("contextmenu", onContextMenu);

    let rafId = 0;
    let lastTs = performance.now();

    const frame = (now: number) => {
      rafId = requestAnimationFrame(frame);
      if (propsRef.current.paused && !forceRedraw) {
        lastTs = now;
        return;
      }
      forceRedraw = false;
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;
      const tSec = now * 0.001;
      const pr = propsRef.current;
      const eco = pr.perfMode === "eco";
      const dpr = Math.min(window.devicePixelRatio || 1, eco ? 1 : 2);

      // Rebuild weather particles if weather changed
      if (st.weatherType !== pr.weatherId || (eco && st.weatherParticles.length > 0)) {
        rebuildWeather(pr.weatherId);
      }

      // Smoothly damp camera toward goal (handles drawer open/close & camera reset)
      if (st.camGoal) {
        const k = Math.min(1, dt * 8.5);
        st.cam = clampCamera(
          {
            tx: st.cam.tx + (st.camGoal.tx - st.cam.tx) * k,
            ty: st.cam.ty + (st.camGoal.ty - st.cam.ty) * k,
            zoom: st.cam.zoom + (st.camGoal.zoom - st.cam.zoom) * k,
          },
          st.size.w,
          st.size.h,
        );
        if (Math.hypot(st.camGoal.tx - st.cam.tx, st.camGoal.ty - st.cam.ty) < 1 && Math.abs(st.camGoal.zoom - st.cam.zoom) < 0.003) {
          st.cam = st.camGoal;
          st.camGoal = null;
        }
      }

      // Camera shake decay
      let shakeX = 0;
      let shakeY = 0;
      if (st.shakeMag > 0.1) {
        shakeX = (Math.random() - 0.5) * st.shakeMag * 2;
        shakeY = (Math.random() - 0.5) * st.shakeMag * 2;
        st.shakeMag = Math.max(0, st.shakeMag - dt * 36);
      }

      // Update player position (WASD/click on Free Island, or grid actor on Stage 1..6)
      let moving = false;
      if (pr.sceneMode === "island") {
        let kx = 0;
        let ky = 0;
        if (keys.has("w") || keys.has("arrowup")) ky -= 1;
        if (keys.has("s") || keys.has("arrowdown")) ky += 1;
        if (keys.has("a") || keys.has("arrowleft")) kx -= 1;
        if (keys.has("d") || keys.has("arrowright")) kx += 1;

        if (kx !== 0 || ky !== 0) {
          const kl = Math.hypot(kx, ky);
          const nx = kx / kl;
          const ny = ky / kl;
          const speed = 275;
          const next = clampToValley(
            st.playerPos.x + nx * speed * dt,
            st.playerPos.y + ny * speed * dt,
            st.playerPos.x,
            st.playerPos.y,
            pr.showBridge,
          );
          st.playerPos.x = next.x;
          st.playerPos.y = next.y;
          moving = true;
          if (Math.abs(nx) > 0.08) {
            const nf: 1 | -1 = nx > 0 ? 1 : -1;
            if (nf !== st.lastFacing) {
              st.lastFacing = nf;
              setPlayerFacing(nf);
            }
          }
        } else if (st.walkTarget) {
          const dx = st.walkTarget.x - st.playerPos.x;
          const dy = st.walkTarget.y - st.playerPos.y;
          const dist = Math.hypot(dx, dy);
          if (dist < 10) {
            st.walkTarget = null;
            if (st.pendingStation) {
              const sid = st.pendingStation;
              st.pendingStation = null;
              pr.onStationActivate?.(sid);
            } else if (st.pendingTile) {
              const tl = st.pendingTile;
              st.pendingTile = null;
              pr.onTileClick?.(tl.x, tl.y);
            }
          } else {
            const step = Math.min(dist, 285 * dt);
            const next = clampToValley(
              st.playerPos.x + (dx / dist) * step,
              st.playerPos.y + (dy / dist) * step,
              st.playerPos.x,
              st.playerPos.y,
              pr.showBridge,
            );
            const stuck = Math.hypot(next.x - st.playerPos.x, next.y - st.playerPos.y) < step * 0.2;
            st.playerPos.x = next.x;
            st.playerPos.y = next.y;
            moving = true;
            if (Math.abs(dx) > 4) {
              const nf: 1 | -1 = dx > 0 ? 1 : -1;
              if (nf !== st.lastFacing) {
                st.lastFacing = nf;
                setPlayerFacing(nf);
              }
            }
            if (stuck) {
              st.walkTarget = null;
              st.pendingStation = null;
              st.pendingTile = null;
            }
          }
        }
        if (moving) st.walkPhase += dt * 11;
        if (moving !== st.lastMoving) {
          st.lastMoving = moving;
          setRoamingExpr(moving ? "happy" : "idle");
        }

        // Nearby station prompt (only active unlocked stations)
        let closest: IslandStationId | null = null;
        let closestD = 128;
        for (const sid of STATION_ORDER) {
          if (!pr.visibleStationSet.has(sid)) continue;
          const d = Math.hypot(st.playerPos.x - STATION_DEFS[sid].interactX, st.playerPos.y - STATION_DEFS[sid].interactY);
          if (d < closestD) {
            closestD = d;
            closest = sid;
          }
        }
        if (closest !== st.lastNearby) {
          st.lastNearby = closest;
          setNearbyStation(closest);
        }

        // Autonomous lead worker + companions
        let bGoalX = 528;
        let bGoalY = 656;
        if (pr.botPos) {
          const [tx, ty] = tileToWorldCenter(pr.botPos.x, pr.botPos.y, pr.farmMetrics);
          bGoalX = tx;
          bGoalY = ty + 14;
        }
        const bdx = bGoalX - st.botWorldPos.x;
        const bdy = bGoalY - st.botWorldPos.y;
        const lerpB = Math.min(1, dt * 11);
        st.botWorldPos.x += bdx * lerpB;
        st.botWorldPos.y += bdy * lerpB;
        if (Math.abs(bdx) > 4) {
          const bf: 1 | -1 = bdx > 0 ? 1 : -1;
          if (bf !== st.lastBotFacing) {
            st.lastBotFacing = bf;
            setBotFacing(bf);
          }
        }

        const compCount = Math.min(2, pr.companionWorkers.length);
        for (let ci = 0; ci < compCount; ci++) {
          const [rx, ry] = COMPANION_REST_POS[ci];
          const [ox, oy] = COMP_OFFSETS[ci];
          const cGoalX = pr.botPos ? st.botWorldPos.x + ox : rx + Math.sin(tSec * 1.1 + ci * 2.1) * 14;
          const cGoalY = pr.botPos ? st.botWorldPos.y + oy : ry + Math.cos(tSec * 0.9 + ci * 1.7) * 8;
          const cl = Math.min(1, dt * 5.2);
          st.compPos[ci].x += (cGoalX - st.compPos[ci].x) * cl;
          st.compPos[ci].y += (cGoalY - st.compPos[ci].y) * cl;
        }
      } else {
        const [gx, gy] = tileToWorldCenter(pr.world.actor.x, pr.world.actor.y, pr.farmMetrics);
        const targetY = gy + 16;
        if (pr.actorTeleport) {
          st.playerPos.x = gx;
          st.playerPos.y = targetY;
        } else {
          const lerpS = Math.min(1, dt * (pr.fastMotion ? 22 : 12));
          st.playerPos.x += (gx - st.playerPos.x) * lerpS;
          st.playerPos.y += (targetY - st.playerPos.y) * lerpS;
        }
        const nf: 1 | -1 = pr.world.actor.dir === "W" ? -1 : 1;
        if (nf !== st.lastFacing) {
          st.lastFacing = nf;
          setPlayerFacing(nf);
        }
      }

      // ── 1. DRAW BG CANVAS (painted valley, ripples, farm tiles, bridge, shadows) ──
      const bctx = bgCanvas.getContext("2d");
      if (bctx) {
        bctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        bctx.clearRect(0, 0, st.size.w, st.size.h);
        bctx.save();
        bctx.translate(st.cam.tx + shakeX, st.cam.ty + shakeY);
        bctx.scale(st.cam.zoom, st.cam.zoom);

        if (valleyCanvasRef.current) {
          bctx.drawImage(valleyCanvasRef.current, 0, 0);
        }

        // Animated water sparkles & concentric ripples on brook and pond
        if (!eco) {
          bctx.save();
          bctx.strokeStyle = "rgba(240, 253, 255, 0.45)";
          bctx.lineWidth = 2;
          for (let i = 0; i < 3; i++) {
            const prog = ((tSec * 0.35 + i * 0.33) % 1);
            bctx.globalAlpha = (1 - prog) * 0.55;
            bctx.beginPath();
            bctx.ellipse(1545 + i * 38, 915 + (i - 1) * 18, 12 + prog * 36, 7 + prog * 20, 0, 0, Math.PI * 2);
            bctx.stroke();
          }
          bctx.fillStyle = "rgba(255, 255, 255, 0.55)";
          for (let s = 0; s < 10; s++) {
            const wy = ((s * 140 + tSec * 36) % (WORLD_H - 120)) + 60;
            if (wy > 590 && wy < 700) continue; // under bridge
            const wx = 1500 + Math.sin((wy - 645) * 0.0052) * 44 + ((wy - 645) / 700) * 18 + Math.sin(s * 2.1 + tSec) * 14;
            bctx.globalAlpha = 0.3 + 0.35 * Math.sin(tSec * 3 + s);
            bctx.fillRect(wx, wy, 3, 6);
          }
          bctx.restore();

          // Soft cloud shadows drifting gently in sunny weather
          if (pr.weatherId === "sunny") {
            bctx.save();
            bctx.fillStyle = "rgba(38, 62, 24, 0.075)";
            for (let c = 0; c < 3; c++) {
              const cx = ((tSec * 28 + c * 740) % (WORLD_W + 520)) - 260;
              const cy = 280 + c * 310;
              bctx.beginPath();
              bctx.ellipse(cx, cy, 240, 95, -0.18, 0, Math.PI * 2);
              bctx.fill();
            }
            bctx.restore();
          }
        }

        // Draw wooden bridge onto bgCanvas once Tier 4 unlocks crossing the brook
        if (pr.sceneMode !== "island" || pr.showBridge) {
          const bridgeImg = getImg(WORLD_SPRITES.bridge);
          if (bridgeImg) {
            const bw = BRIDGE_DEF.w;
            const bh = bw * (bridgeImg.naturalHeight / bridgeImg.naturalWidth);
            drawUnifiedShadow(bctx, BRIDGE_DEF.x, BRIDGE_DEF.y - 6, bw * 0.44, 16, 0.22);
            bctx.drawImage(bridgeImg, BRIDGE_DEF.x - bw * 0.5, BRIDGE_DEF.y - bh * 0.72, bw, bh);
          }
        }

        // Draw central recessed farm bed + tiles
        const fm = pr.farmMetrics;
        const pad = 12;
        bctx.fillStyle = "#5c3b23";
        bctx.strokeStyle = "#3f2818";
        bctx.lineWidth = 3;
        bctx.beginPath();
        bctx.roundRect(fm.originX - pad, fm.originY - pad, fm.boardW + pad * 2, fm.boardH + pad * 2, 14);
        bctx.fill();
        bctx.stroke();

        // Warm inner trim
        bctx.strokeStyle = "#8a5f3b";
        bctx.lineWidth = 2;
        bctx.beginPath();
        bctx.roundRect(fm.originX - pad + 4, fm.originY - pad + 4, fm.boardW + pad * 2 - 8, fm.boardH + pad * 2 - 8, 10);
        bctx.stroke();

        // Tile cells (only display numeric coords when coding or in stages)
        const showCoords = Boolean(pr.world.display?.showCoords && pr.showFarmCoords);
        for (let gy = 0; gy < pr.world.height; gy++) {
          for (let gx = 0; gx < pr.world.width; gx++) {
            const cell = pr.world.cells[gy]?.[gx];
            if (!cell) continue;
            const tx = fm.originX + gx * fm.stride;
            const ty = fm.originY + gy * fm.stride;
            const tKey =
              cell.terrain === "wet" || cell.terrain === "soil" || cell.terrain === "grass" || cell.terrain === "path"
                ? cell.terrain
                : "soil";
            const tSrc = pr.theme.terrainSprites[tKey] ?? pr.theme.terrainSprites.soil;
            const tImg = getImg(tSrc);

            bctx.save();
            bctx.beginPath();
            bctx.roundRect(tx, ty, fm.tilePx, fm.tilePx, 8);
            bctx.clip();
            if (tImg) {
              bctx.drawImage(tImg, tx, ty, fm.tilePx, fm.tilePx);
            } else {
              bctx.fillStyle = tKey === "wet" ? "#5d422d" : tKey === "grass" ? "#84af52" : "#87613f";
              bctx.fillRect(tx, ty, fm.tilePx, fm.tilePx);
            }

            // Rain/storm mud slowdown overlay
            if (cell.cost >= 2) {
              bctx.fillStyle = "rgba(30, 41, 59, 0.28)";
              bctx.fillRect(tx, ty, fm.tilePx, fm.tilePx);
            }

            // Mutation / Fertilized soft glow tint or highlight tint
            const mutKey = cell.entity?.mutation && MUT_STYLE[cell.entity.mutation] ? cell.entity.mutation : "";
            const isFert = Boolean(cell.entity?.kind === "crop" && (cell.entity as { fertilized?: boolean }).fertilized);
            const isHl = pr.hlSet.has(`${gx},${gy}`);
            if (isHl) {
              bctx.fillStyle = pr.highlight?.color || "rgba(250, 204, 21, 0.35)";
              bctx.globalAlpha = 0.35;
              bctx.fillRect(tx, ty, fm.tilePx, fm.tilePx);
              bctx.globalAlpha = 1;
            } else if (mutKey) {
              bctx.fillStyle = MUT_STYLE[mutKey].bg;
              bctx.globalAlpha = 0.22;
              bctx.fillRect(tx, ty, fm.tilePx, fm.tilePx);
              bctx.globalAlpha = 1;
            } else if (isFert) {
              bctx.fillStyle = "rgba(253, 224, 71, 0.20)";
              bctx.fillRect(tx, ty, fm.tilePx, fm.tilePx);
            }
            bctx.restore();

            // Tile outline + hover / fertilized ring
            const hovered = st.hoveredTile?.x === gx && st.hoveredTile?.y === gy;
            const canPlantHint = hovered && pr.sceneMode === "island" && !cell.entity && (cell.terrain === "soil" || cell.terrain === "wet");
            bctx.strokeStyle = canPlantHint
              ? "#86efac"
              : hovered
                ? "#fef08a"
                : isHl
                  ? "#fbbf24"
                  : isFert
                    ? "#facc15"
                    : "rgba(63, 40, 24, 0.35)";
            bctx.lineWidth = hovered ? 3 : isHl ? 2.5 : isFert ? 2.4 : 1.2;
            bctx.beginPath();
            bctx.roundRect(tx, ty, fm.tilePx, fm.tilePx, 8);
            bctx.stroke();
            if (isFert && !hovered) {
              bctx.strokeStyle = "rgba(254, 240, 138, 0.48)";
              bctx.lineWidth = 1.2;
              bctx.beginPath();
              bctx.roundRect(tx + 2.5, ty + 2.5, fm.tilePx - 5, fm.tilePx - 5, 6);
              bctx.stroke();
            }

            if (showCoords) {
              bctx.fillStyle = "rgba(255, 250, 240, 0.72)";
              bctx.font = "700 10px ui-monospace, SFMono-Regular, monospace";
              bctx.fillText(pr.world.height === 1 ? String(gx) : `${gx},${gy}`, tx + 5, ty + 13);
            }
          }
        }

        // Click-to-walk target ripple ring
        if (st.walkTarget && pr.sceneMode === "island") {
          const pulse = 1 + 0.14 * Math.sin(tSec * 7);
          bctx.strokeStyle = "rgba(254, 243, 199, 0.9)";
          bctx.lineWidth = 3;
          bctx.beginPath();
          bctx.ellipse(st.walkTarget.x, st.walkTarget.y, 20 * pulse, 10 * pulse, 0, 0, Math.PI * 2);
          bctx.stroke();
        }

        // Unified directional ground contact shadows for ALL props, stations, NPCs, & characters
        for (const p of NATURE_PROPS) {
          drawUnifiedShadow(bctx, p.x, p.y, p.shadowRx, p.shadowRy, 0.25);
        }
        if (pr.sceneMode === "island") {
          for (const sid of STATION_ORDER) {
            if (!pr.visibleStationSet.has(sid)) continue;
            const def = STATION_DEFS[sid];
            drawUnifiedShadow(bctx, def.x, def.y, def.shadowRx, def.shadowRy, 0.26);
          }
          if (pr.showLighthouse) {
            drawUnifiedShadow(bctx, LIGHTHOUSE_DEF.x, LIGHTHOUSE_DEF.y, LIGHTHOUSE_DEF.shadowRx, LIGHTHOUSE_DEF.shadowRy, 0.25);
          }
          if (pr.showMachineProps) {
            for (const mp of MACHINE_PROP_META) {
              const pos = MACHINE_PROP_POS[mp.id];
              drawUnifiedShadow(bctx, pos.x, pos.y, pos.shadowRx, pos.shadowRy, 0.23);
            }
          }
          for (const did of pr.unlockedDecor) {
            for (const dec of DECOR_PLACEMENTS[did] ?? []) {
              drawUnifiedShadow(bctx, dec.x, dec.y, dec.shadowRx, dec.shadowRy, 0.24);
            }
          }
          for (const npc of pr.presentNpcs) {
            const np = NPC_POS[npc.id];
            drawUnifiedShadow(bctx, np.x, np.y, 24, 9, 0.26);
          }
          // Bot active halo + shadow + companions
          if (pr.botActive) {
            bctx.strokeStyle = "rgba(56, 189, 248, 0.85)";
            bctx.lineWidth = 3;
            bctx.beginPath();
            bctx.ellipse(st.botWorldPos.x, st.botWorldPos.y + 2, 26, 11, 0, 0, Math.PI * 2);
            bctx.stroke();
          }
          drawUnifiedShadow(bctx, st.botWorldPos.x, st.botWorldPos.y, 24, 9, 0.26);
          for (let ci = 0; ci < Math.min(2, pr.companionWorkers.length); ci++) {
            drawUnifiedShadow(bctx, st.compPos[ci].x, st.compPos[ci].y, 20, 8, 0.24);
          }
        }
        // Crop & rock shadows
        for (let gy = 0; gy < pr.world.height; gy++) {
          for (let gx = 0; gx < pr.world.width; gx++) {
            if (!pr.world.cells[gy]?.[gx]?.entity) continue;
            const [cx, cy] = tileToWorldCenter(gx, gy, fm);
            drawUnifiedShadow(bctx, cx - 4, cy + fm.tilePx * 0.22, fm.tilePx * 0.28, fm.tilePx * 0.11, 0.22);
          }
        }
        // Player shadow
        drawUnifiedShadow(bctx, st.playerPos.x, st.playerPos.y, 26, 10, 0.28);

        bctx.restore();
      }

      // ── 2. SYNC WORLD-LAYER DOM TRANSFORM & MOVING ACTORS ──
      syncCameraAndStationPills(shakeX, shakeY);

      if (playerDomRef.current) {
        const bob = moving && !eco ? Math.abs(Math.sin(st.walkPhase)) * 5 : !eco ? Math.sin(tSec * 2.2) * 1.5 : 0;
        playerDomRef.current.style.transform = `translate3d(${st.playerPos.x.toFixed(1)}px, ${(st.playerPos.y - bob).toFixed(1)}px, 0) translate(-50%, -100%)`;
        playerDomRef.current.style.zIndex = String(Math.round(st.playerPos.y));
      }

      if (pr.sceneMode === "island" && botDomRef.current) {
        const bob = !eco ? Math.sin(tSec * 3.1) * 2.5 : 0;
        botDomRef.current.style.transform = `translate3d(${st.botWorldPos.x.toFixed(1)}px, ${(st.botWorldPos.y - bob).toFixed(1)}px, 0) translate(-50%, -100%)`;
        botDomRef.current.style.zIndex = String(Math.round(st.botWorldPos.y));
      }

      if (pr.sceneMode === "island") {
        for (let ci = 0; ci < 2; ci++) {
          const cel = compDomRefs.current[ci];
          if (!cel) continue;
          const bob = !eco ? Math.sin(tSec * 2.6 + ci * 1.9) * 2 : 0;
          cel.style.transform = `translate3d(${st.compPos[ci].x.toFixed(1)}px, ${(st.compPos[ci].y - bob).toFixed(1)}px, 0) translate(-50%, -100%)`;
          cel.style.zIndex = String(Math.round(st.compPos[ci].y));
        }
      }

      // ── 3. PROJECT SCREEN-SPACE HUD PILLS (sharp unscaled text) ──
      const projectPt = (wx: number, wy: number) => ({
        sx: st.cam.tx + shakeX + wx * st.cam.zoom,
        sy: st.cam.ty + shakeY + wy * st.cam.zoom,
      });

      if (promptDomRef.current && st.lastNearby) {
        const pp = projectPt(st.playerPos.x, st.playerPos.y - 84);
        const cx = Math.max(70, Math.min(st.size.w - 70, pp.sx));
        const cy = Math.max(60, Math.min(st.size.h - 86, pp.sy));
        promptDomRef.current.style.transform = `translate3d(${cx.toFixed(1)}px, ${cy.toFixed(1)}px, 0) translate(-50%, -100%)`;
      }

      if (hlLabelRef.current && pr.highlight && pr.highlight.cells.length > 0) {
        let sxSum = 0;
        let minY = Infinity;
        for (const [hx, hy] of pr.highlight.cells) {
          const [cx, cy] = tileToWorldCenter(hx, hy, pr.farmMetrics);
          sxSum += cx;
          minY = Math.min(minY, cy);
        }
        const avgX = sxSum / pr.highlight.cells.length;
        const hp = projectPt(avgX, minY - pr.farmMetrics.tilePx * 0.65);
        hlLabelRef.current.style.transform = `translate3d(${hp.sx.toFixed(1)}px, ${hp.sy.toFixed(1)}px, 0)`;
      }

      for (const fx of pr.fxList) {
        const dom = fxDomRefs.current.get(fx.id);
        if (!dom) continue;
        const [wx, wy] = tileToWorldCenter(fx.x, fx.y, pr.farmMetrics);
        const fp = projectPt(wx, wy - 28);
        dom.style.transform = `translate3d(${fp.sx.toFixed(1)}px, ${fp.sy.toFixed(1)}px, 0)`;
      }

      // ── 4. DRAW FX CANVAS (theme lighting pools, weather, bursts) ──
      const fctx = fxCanvas.getContext("2d");
      if (fctx) {
        fctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        fctx.clearRect(0, 0, st.size.w, st.size.h);

        // Theme atmosphere wash & warm lantern cutouts
        if (st.themeAtmos === "warm") {
          const warmGrad = fctx.createLinearGradient(0, 0, st.size.w, st.size.h);
          warmGrad.addColorStop(0, "rgba(255, 210, 128, 0.14)");
          warmGrad.addColorStop(1, "rgba(235, 138, 60, 0.11)");
          fctx.fillStyle = warmGrad;
          fctx.fillRect(0, 0, st.size.w, st.size.h);
        } else if (st.themeAtmos === "dark" || pr.weatherId === "starfall") {
          const nctx = nightMaskCanvas.getContext("2d");
          const isFullDark = st.themeAtmos === "dark";
          const shadeAlpha = isFullDark ? 0.44 : 0.22;
          const glowPts = getActiveGlowPoints(
            pr.unlockedDecor,
            pr.sceneMode,
            pr.sceneMode === "island" ? pr.visibleStationSet : undefined,
          );
          if (pr.showLighthouse) {
            glowPts.push({
              x: LIGHTHOUSE_DEF.x,
              y: LIGHTHOUSE_DEF.y + LIGHTHOUSE_DEF.beaconOffsetY,
              r: 105 + pr.relicCount * 24,
            });
          }

          if (nctx) {
            nctx.setTransform(1, 0, 0, 1, 0, 0);
            nctx.globalCompositeOperation = "source-over";
            nctx.clearRect(0, 0, st.size.w, st.size.h);
            nctx.fillStyle = isFullDark ? `rgba(14, 24, 58, ${shadeAlpha})` : `rgba(26, 22, 62, ${shadeAlpha})`;
            nctx.fillRect(0, 0, st.size.w, st.size.h);

            nctx.globalCompositeOperation = "destination-out";
            for (const gp of glowPts) {
              const sp = projectPt(gp.x, gp.y);
              const sr = gp.r * st.cam.zoom;
              const grad = nctx.createRadialGradient(sp.sx, sp.sy, sr * 0.08, sp.sx, sp.sy, sr);
              grad.addColorStop(0, "rgba(0, 0, 0, 0.92)");
              grad.addColorStop(1, "rgba(0, 0, 0, 0)");
              nctx.fillStyle = grad;
              nctx.beginPath();
              nctx.arc(sp.sx, sp.sy, sr, 0, Math.PI * 2);
              nctx.fill();
            }
            fctx.drawImage(nightMaskCanvas, 0, 0, st.size.w, st.size.h);

            // Warm golden lamp halos
            for (const gp of glowPts) {
              const sp = projectPt(gp.x, gp.y);
              const sr = gp.r * st.cam.zoom * 0.72;
              const halo = fctx.createRadialGradient(sp.sx, sp.sy, 0, sp.sx, sp.sy, sr);
              halo.addColorStop(0, isFullDark ? "rgba(255, 208, 102, 0.28)" : "rgba(255, 215, 130, 0.16)");
              halo.addColorStop(1, "rgba(255, 195, 90, 0)");
              fctx.fillStyle = halo;
              fctx.beginPath();
              fctx.arc(sp.sx, sp.sy, sr, 0, Math.PI * 2);
              fctx.fill();
            }
          }
        }

        // Weather tint + particles
        if (!eco && st.weatherParticles.length > 0) {
          if (st.weatherType === "rain") {
            fctx.fillStyle = "rgba(30, 58, 95, 0.11)";
            fctx.fillRect(0, 0, st.size.w, st.size.h);
          } else if (st.weatherType === "storm") {
            fctx.fillStyle = "rgba(15, 23, 42, 0.20)";
            fctx.fillRect(0, 0, st.size.w, st.size.h);
            if (Math.random() < 0.004) st.lightningFlash = 0.26;
            if (st.lightningFlash > 0) {
              fctx.fillStyle = `rgba(224, 242, 254, ${st.lightningFlash})`;
              fctx.fillRect(0, 0, st.size.w, st.size.h);
              st.lightningFlash = Math.max(0, st.lightningFlash - dt * 1.4);
            }
          } else if (st.weatherType === "frost") {
            fctx.fillStyle = "rgba(186, 230, 253, 0.10)";
            fctx.fillRect(0, 0, st.size.w, st.size.h);
          }

          fctx.save();
          for (const pt of st.weatherParticles) {
            pt.x += (pt.vx + (st.weatherType === "frost" ? Math.sin(tSec * 2 + pt.phase) * 18 : 0)) * dt;
            pt.y += pt.vy * dt;
            if (pt.y > st.size.h + 24) {
              pt.y = -20;
              pt.x = Math.random() * (st.size.w + 120);
            }
            if (pt.x < -30) pt.x = st.size.w + 20;
            if (pt.x > st.size.w + 30) pt.x = -20;

            if (st.weatherType === "rain" || st.weatherType === "storm") {
              fctx.strokeStyle = st.weatherType === "storm" ? "rgba(186, 230, 253, 0.58)" : "rgba(219, 234, 254, 0.52)";
              fctx.lineWidth = st.weatherType === "storm" ? 1.8 : 1.4;
              fctx.beginPath();
              fctx.moveTo(pt.x, pt.y);
              fctx.lineTo(pt.x + (pt.vx / pt.vy) * pt.len, pt.y + pt.len);
              fctx.stroke();
            } else if (st.weatherType === "frost") {
              fctx.fillStyle = "rgba(240, 249, 255, 0.85)";
              fctx.beginPath();
              fctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
              fctx.fill();
            } else if (st.weatherType === "starfall") {
              const twinkle = 0.55 + 0.45 * Math.sin(tSec * 4.5 + pt.phase);
              fctx.fillStyle = `rgba(253, 224, 71, ${twinkle})`;
              fctx.beginPath();
              fctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
              fctx.fill();
              if (pt.phase < 0.7) {
                fctx.strokeStyle = `rgba(254, 240, 138, ${twinkle * 0.65})`;
                fctx.lineWidth = 1.6;
                fctx.beginPath();
                fctx.moveTo(pt.x, pt.y);
                fctx.lineTo(pt.x + 12, pt.y - 16);
                fctx.stroke();
              }
            }
          }
          fctx.restore();
        }

        // Living Valley Ambience (Rich mode only: pond koi, fluttering butterflies, festival embers)
        if (!eco) {
          fctx.save();
          // 1. Southeast pond koi silhouettes & subtle surface ripples
          for (let ki = 0; ki < POND_KOI.length; ki++) {
            const koi = POND_KOI[ki];
            const ang = tSec * koi.speed + koi.phase;
            const kx = koi.cx + Math.cos(ang) * koi.rx;
            const ky = koi.cy + Math.sin(ang) * koi.ry;
            const vx = -Math.sin(ang) * koi.rx * koi.speed;
            const vy = Math.cos(ang) * koi.ry * koi.speed;
            const sp = projectPt(kx, ky);
            const sz = koi.size * st.cam.zoom;
            if (sp.sx > -40 && sp.sx < st.size.w + 40 && sp.sy > -40 && sp.sy < st.size.h + 40) {
              const rot = Math.atan2(vy, vx);
              const wag = Math.sin(tSec * 6.5 + ki * 2.1) * 0.26;
              fctx.save();
              fctx.translate(sp.sx, sp.sy);
              fctx.rotate(rot);
              fctx.globalAlpha = 0.52;
              // Soft body silhouette
              fctx.fillStyle = koi.color;
              fctx.beginPath();
              fctx.ellipse(0, 0, sz, sz * 0.36, 0, 0, Math.PI * 2);
              fctx.fill();
              // Wagging V-tail fin
              fctx.beginPath();
              fctx.moveTo(-sz * 0.78, 0);
              fctx.lineTo(-sz * 1.42, (-0.42 + wag) * sz);
              fctx.lineTo(-sz * 1.42, (0.42 + wag) * sz);
              fctx.closePath();
              fctx.fill();
              // Tiny dorsal cream/red marking
              fctx.fillStyle = koi.spot;
              fctx.beginPath();
              fctx.ellipse(sz * 0.18, 0, sz * 0.34, sz * 0.16, 0, 0, Math.PI * 2);
              fctx.fill();
              fctx.restore();

              // Subtle trailing pond ripple ring
              const ripProg = (tSec * 0.48 + ki * 0.37) % 1;
              fctx.strokeStyle = "rgba(224, 247, 250, 0.35)";
              fctx.lineWidth = 1.2;
              fctx.globalAlpha = (1 - ripProg) * 0.42;
              fctx.beginPath();
              fctx.ellipse(sp.sx, sp.sy, (4 + ripProg * 14) * st.cam.zoom, (2.5 + ripProg * 8) * st.cam.zoom, 0, 0, Math.PI * 2);
              fctx.stroke();
            }
          }

          // 2. Fluttering butterflies near flowerbeds & sunny meadow
          for (let bi = 0; bi < BUTTERFLIES.length; bi++) {
            const bf = BUTTERFLIES[bi];
            const bx = bf.hx + Math.sin(tSec * bf.fx + bf.phase) * bf.rx;
            const by = bf.hy + Math.cos(tSec * bf.fy + bf.phase) * bf.ry - Math.abs(Math.sin(tSec * 3.2 + bf.phase)) * 6;
            const sp = projectPt(bx, by);
            if (sp.sx > -20 && sp.sx < st.size.w + 20 && sp.sy > -20 && sp.sy < st.size.h + 20) {
              const flap = 0.28 + 0.72 * Math.abs(Math.sin(tSec * 11.5 + bf.phase));
              const ws = 4.8 * st.cam.zoom;
              const tilt = Math.cos(tSec * bf.fx + bf.phase) * 0.25;
              fctx.save();
              fctx.translate(sp.sx, sp.sy);
              fctx.rotate(tilt);
              fctx.globalAlpha = 0.9;
              fctx.fillStyle = bf.color;
              fctx.strokeStyle = bf.accent;
              fctx.lineWidth = Math.max(0.8, 0.9 * st.cam.zoom);
              // Left wing
              fctx.beginPath();
              fctx.ellipse(-ws * 0.55 * flap, -ws * 0.15, ws * 0.65 * flap, ws * 0.45, -0.3, 0, Math.PI * 2);
              fctx.fill();
              fctx.stroke();
              // Right wing
              fctx.beginPath();
              fctx.ellipse(ws * 0.55 * flap, -ws * 0.15, ws * 0.65 * flap, ws * 0.45, 0.3, 0, Math.PI * 2);
              fctx.fill();
              fctx.stroke();
              // Body dot
              fctx.fillStyle = "#3f2818";
              fctx.beginPath();
              fctx.arc(0, 0, Math.max(1.1, 1.3 * st.cam.zoom), 0, Math.PI * 2);
              fctx.fill();
              fctx.restore();
            }
          }

          // 3. Warm golden floating lantern embers above festival-pavilion when a festival is active
          if (pr.sceneMode === "island" && pr.activeFestivalEmoji && pr.visibleStationSet.has("festival-pavilion")) {
            const pav = STATION_DEFS["festival-pavilion"];
            for (let ei = 0; ei < 9; ei++) {
              const prog = (tSec * 0.24 + ei / 9) % 1;
              const sway = Math.sin(tSec * 1.9 + ei * 1.7) * 18;
              const ex = pav.x + (((ei % 5) - 2) * 32) + sway;
              const ey = pav.y - 36 - prog * 175;
              const ep = projectPt(ex, ey);
              const alpha = Math.sin(prog * Math.PI) * 0.82;
              const r = (2.1 + (ei % 3) * 0.9) * st.cam.zoom;
              fctx.globalAlpha = alpha * 0.36;
              fctx.fillStyle = "#fbbf24";
              fctx.beginPath();
              fctx.arc(ep.sx, ep.sy, r * 2.5, 0, Math.PI * 2);
              fctx.fill();
              fctx.globalAlpha = alpha;
              fctx.fillStyle = ei % 2 === 0 ? "#fef08a" : "#fed7aa";
              fctx.beginPath();
              fctx.arc(ep.sx, ep.sy, r, 0, Math.PI * 2);
              fctx.fill();
            }
          }
          fctx.restore();
        }

        // Machine AoE visual waves (sprinkler / harvester / planter / mill / fertilize)
        if (st.activeWaves.length > 0) {
          fctx.save();
          for (let i = st.activeWaves.length - 1; i >= 0; i--) {
            const w = st.activeWaves[i];
            w.life += dt;
            if (w.life >= w.maxLife) {
              st.activeWaves.splice(i, 1);
              continue;
            }
            const prog = w.life / w.maxLife;
            const ease = 1 - (1 - prog) * (1 - prog);
            const alpha = Math.max(0, 1 - prog);
            const wp = projectPt(w.wx, w.wy);
            const sr = Math.max(10, w.maxRadiusPx * ease * st.cam.zoom);
            const strokeColor =
              w.kind === "sprinkler"
                ? "#38bdf8"
                : w.kind === "harvester"
                  ? "#facc15"
                  : w.kind === "planter"
                    ? "#34d399"
                    : w.kind === "mill"
                      ? "#f59e0b"
                      : "#fde047";
            const fillColor =
              w.kind === "sprinkler"
                ? "rgba(56, 189, 248, 0.22)"
                : w.kind === "harvester"
                  ? "rgba(250, 204, 21, 0.22)"
                  : w.kind === "planter"
                    ? "rgba(52, 211, 153, 0.22)"
                    : w.kind === "mill"
                      ? "rgba(245, 158, 11, 0.24)"
                      : "rgba(253, 224, 71, 0.25)";

            // Main expanding ring (lightweight 1-ring fallback in Eco mode)
            const rx = w.kind === "harvester" ? sr * 1.25 : sr;
            const ry = w.kind === "harvester" ? sr * 0.68 : sr;
            fctx.globalAlpha = alpha * 0.85;
            fctx.strokeStyle = strokeColor;
            fctx.lineWidth = Math.max(1.8, (3.4 - prog * 1.6) * st.cam.zoom);
            fctx.beginPath();
            fctx.ellipse(wp.sx, wp.sy, rx, ry, 0, 0, Math.PI * 2);
            fctx.stroke();

            if (!eco) {
              fctx.globalAlpha = alpha * 0.65;
              fctx.fillStyle = fillColor;
              fctx.beginPath();
              fctx.ellipse(wp.sx, wp.sy, rx, ry, 0, 0, Math.PI * 2);
              fctx.fill();

              // Secondary inner ripple
              fctx.globalAlpha = alpha * 0.55;
              fctx.strokeStyle = "#ffffff";
              fctx.lineWidth = Math.max(1.1, 1.5 * st.cam.zoom);
              fctx.beginPath();
              fctx.ellipse(wp.sx, wp.sy, rx * 0.68, ry * 0.68, 0, 0, Math.PI * 2);
              fctx.stroke();

              // Accent sparks for sprinkler droplets / mill & fertilize golden stars
              if (w.kind === "sprinkler" || w.kind === "mill" || w.kind === "fertilize") {
                const count = w.kind === "mill" ? 6 : 4;
                const sparkColor = w.kind === "sprinkler" ? "#e0f2fe" : "#fef08a";
                fctx.fillStyle = sparkColor;
                fctx.globalAlpha = alpha * 0.92;
                for (let k = 0; k < count; k++) {
                  const a = (k / count) * Math.PI * 2 + prog * (w.kind === "fertilize" ? 1.4 : 0.45);
                  const sx = wp.sx + Math.cos(a) * rx;
                  const sy = wp.sy + Math.sin(a) * ry;
                  const r = Math.max(2, (3.2 - prog * 1.4) * st.cam.zoom);
                  fctx.beginPath();
                  fctx.arc(sx, sy, r, 0, Math.PI * 2);
                  fctx.fill();
                }
              }
            }
          }
          fctx.restore();
        }

        // Sim burst particles (harvest confetti/sparkle/splash)
        if (st.simBursts.length > 0) {
          for (let i = st.simBursts.length - 1; i >= 0; i--) {
            const b = st.simBursts[i];
            b.life += dt;
            if (b.life >= b.maxLife) {
              st.simBursts.splice(i, 1);
              continue;
            }
            b.x += b.vx * dt;
            b.y += b.vy * dt;
            b.vy += 260 * dt;
            const bp = projectPt(b.x, b.y);
            fctx.globalAlpha = 1 - b.life / b.maxLife;
            fctx.fillStyle = b.color;
            fctx.beginPath();
            fctx.arc(bp.sx, bp.sy, b.size * st.cam.zoom, 0, Math.PI * 2);
            fctx.fill();
          }
          fctx.globalAlpha = 1;
        }
      }
    };

    rafId = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      mo.disconnect();
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
      container.removeEventListener("pointerdown", onPointerDown);
      container.removeEventListener("pointerleave", onPointerLeave);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      container.removeEventListener("wheel", onWheel);
      container.removeEventListener("contextmenu", onContextMenu);
    };
  }, []);

  // Re-frame camera cleanly when sceneMode or farm size changes
  useEffect(() => {
    const st = simRef.current;
    if (!st) return;
    const pr = propsRef.current;
    st.camGoal = getDefaultCamera(st.size.w, st.size.h, pr.insetLeft, sceneMode, pr.world, pr.unlockTier);
    if (sceneMode === "stage") {
      const [sx, sy] = tileToWorldCenter(pr.world.actor.x, pr.world.actor.y, farmMetrics);
      st.playerPos = { x: sx, y: sy + 16 };
      st.walkTarget = null;
    } else {
      st.playerPos = { x: FARM_CX, y: Math.min(980, farmMetrics.originY + farmMetrics.boardH + 34) };
    }
  }, [sceneMode, world.width, world.height, farmMetrics]);

  // Repaint progressive paths & glide camera smoothly whenever unlockTier advances
  useEffect(() => {
    const off = valleyCanvasRef.current;
    if (off) {
      const octx = off.getContext("2d");
      if (octx) {
        octx.clearRect(0, 0, WORLD_W, WORLD_H);
        paintValleyBase(octx, unlockTier);
      }
    }
    const st = simRef.current;
    if (!st) return;
    const pr = propsRef.current;
    st.camGoal = getDefaultCamera(st.size.w, st.size.h, pr.insetLeft, pr.sceneMode, pr.world, unlockTier);
  }, [unlockTier]);

  // Smoothly pan/zoom camera when the code drawer opens or closes (never teleports player!)
  useEffect(() => {
    const st = simRef.current;
    if (!st) return;
    const pr = propsRef.current;
    st.camGoal = getDefaultCamera(st.size.w, st.size.h, insetLeft, pr.sceneMode, pr.world, pr.unlockTier);
  }, [insetLeft]);

  // Separate effect for user "Reset camera" button (never teleports player!)
  useEffect(() => {
    if (cameraResetKey === 0) return;
    const st = simRef.current;
    if (!st) return;
    st.camGoal = getDefaultCamera(st.size.w, st.size.h, insetLeft, sceneMode, world, unlockTier);
  }, [cameraResetKey, insetLeft, sceneMode, world, unlockTier]);

  // Spawn burst particles when bursts array grows
  useEffect(() => {
    const st = simRef.current;
    if (!st || bursts.length === 0) return;
    for (const bp of bursts) {
      if (bp.id <= st.lastBurstId) continue;
      st.lastBurstId = bp.id;
      const [wx, wy] = tileToWorldCenter(bp.x, bp.y, farmMetrics);
      const n = isEco ? 4 : 9;
      for (let i = 0; i < n; i++) {
        const ang = (i / n) * Math.PI * 2 + Math.random() * 0.4;
        const spd = 65 + Math.random() * 85;
        st.simBursts.push({
          x: wx,
          y: wy - 10,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd - 95,
          life: 0,
          maxLife: 0.55 + Math.random() * 0.25,
          color: bp.color || "#fde047",
          size: 3.2 + Math.random() * 2.2,
        });
      }
    }
  }, [bursts, farmMetrics, isEco]);

  // Spawn machine AoE visual waves when aoeWaves array grows
  useEffect(() => {
    const st = simRef.current;
    if (!st || !aoeWaves || aoeWaves.length === 0) return;
    for (const w of aoeWaves) {
      if (w.id <= st.lastWaveId) continue;
      st.lastWaveId = w.id;
      const [wx, wy] = tileToWorldCenter(w.x, w.y, farmMetrics);
      const maxRadiusPx = Math.max(farmMetrics.tilePx * 0.85, (w.radius + 0.55) * farmMetrics.stride);
      st.activeWaves.push({
        kind: w.kind,
        wx,
        wy,
        maxRadiusPx,
        life: 0,
        maxLife: isEco ? 0.34 : 0.56,
      });
    }
  }, [aoeWaves, farmMetrics, isEco]);

  // Camera shake
  useEffect(() => {
    if (shakeKey > 0 && simRef.current) simRef.current.shakeMag = 7;
  }, [shakeKey]);

  // Actor hop animation
  useEffect(() => {
    if (actorHopKey > 0 && playerHopRef.current && !isEco) {
      playerHopRef.current.animate(
        [
          { transform: "translateY(0px) scale(1, 1)" },
          { transform: "translateY(-14px) scale(0.95, 1.07)" },
          { transform: "translateY(0px) scale(1.06, 0.94)" },
          { transform: "translateY(0px) scale(1, 1)" },
        ],
        { duration: 240, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
      );
    }
  }, [actorHopKey, isEco]);

  const showValues = world.display?.showValues !== false;
  const showSpecies = Boolean(world.display?.showSpecies);
  const showCollection = Boolean(world.display?.showCollection && (world.display.collectionTargetTypes?.length ?? 0) > 0);
  const collectionTypes = world.display?.collectionTargetTypes ?? [];
  const collectedSet = useMemo(() => new Set(world.collectedTypes), [world.collectedTypes]);
  const effectiveExpr: MochiExpr = sceneMode === "island" ? roamingExpr : actorExpr;

  const unlockedStationsList = useMemo(
    () => STATION_ORDER.filter((id) => visibleStationSet.has(id)),
    [visibleStationSet],
  );

  const inspectedCell =
    showFarmCoords && hoveredTileState
      ? world.cells[hoveredTileState.y]?.[hoveredTileState.x] ?? null
      : null;
  const inspectedLive =
    inspectedCell?.entity?.kind === "crop" && typeof nowMs === "number"
      ? computeLiveCropState(inspectedCell.entity, nowMs)
      : null;
  const inspectedFertilized = Boolean(
    inspectedCell?.entity?.kind === "crop" && (inspectedCell.entity as { fertilized?: boolean }).fertilized,
  );

  const jumpToWorldPoint = (wx: number, wy: number, walkTo?: { x: number; y: number }) => {
    const st = simRef.current;
    if (!st) return;
    const effInset = st.size.w >= 1024 ? propsRef.current.insetLeft : 0;
    const effW = Math.max(320, st.size.w - effInset);
    const effCenterX = effInset + effW * 0.5;
    const minZ = getMinZoom(st.size.w, st.size.h);
    const targetZoom = Math.max(minZ, Math.min(1.2, Math.max(st.cam.zoom, 1.0)));
    st.camGoal = clampCamera(
      {
        tx: effCenterX - wx * targetZoom,
        ty: st.size.h * 0.5 - wy * targetZoom,
        zoom: targetZoom,
      },
      st.size.w,
      st.size.h,
    );
    if (walkTo && propsRef.current.sceneMode === "island") {
      const sameBank =
        (walkTo.x < 1450 && st.playerPos.x < 1450) ||
        (walkTo.x > 1550 && st.playerPos.x > 1550) ||
        (propsRef.current.showBridge && Math.abs(st.playerPos.y - 650) < 95);
      if (sameBank) {
        const dest = clampToValley(walkTo.x, walkTo.y, st.playerPos.x, st.playerPos.y, propsRef.current.showBridge);
        st.walkTarget = dest;
        st.pendingStation = null;
        st.pendingTile = null;
      }
    }
    setCompassOpen(false);
  };

  return (
    <div
      ref={containerRef}
      data-island-world-2d
      data-scene-mode={sceneMode}
      data-perf={perfMode}
      className="proj-stage-shell relative h-full w-full select-none overflow-hidden bg-[#8ab458]"
    >
      {/* Layer 1: Seamless painted valley + animated water + farm tiles + bridge + unified shadows */}
      <canvas ref={bgCanvasRef} className="pointer-events-none absolute inset-0 z-[5] size-full" />

      {/* Layer 2: True Y-sorted 2D Top-Down 3/4 World Layer (camera transform synced in rAF) */}
      <div
        ref={worldLayerRef}
        style={{ width: WORLD_W, height: WORLD_H, transformOrigin: "0 0" }}
        className="pointer-events-none absolute left-0 top-0 z-[10] isolate"
      >
        {/* Framing nature props (trees, bushes, rustic fences, mossy rocks) */}
        {NATURE_PROPS.map((prop, idx) => (
          <div
            key={`nat-${idx}`}
            style={{
              left: prop.x,
              top: prop.y,
              width: prop.w,
              transform: "translate(-50%, -100%)",
              zIndex: Math.round(prop.y),
            }}
            className="absolute"
          >
            <div style={prop.flip ? { transform: "scaleX(-1)" } : undefined}>
              <img
                src={WORLD_SPRITES.nature[prop.kind]}
                alt=""
                draggable={false}
                style={{ transformOrigin: "50% 95%" }}
                className={cn("block h-auto w-full", prop.sway && !isEco && "proj-tree-sway")}
              />
            </div>
          </div>
        ))}

        {/* Unlocked landmark stations (Free Island, revealed progressively) */}
        {sceneMode === "island" &&
          unlockedStationsList.map((id) => {
            const def = STATION_DEFS[id];
            const activeHover = hoveredStation === id || nearbyStation === id;
            const isGuided = highlightStation === id;
            return (
              <div
                key={`st-${id}`}
                style={{
                  left: def.x,
                  top: def.y,
                  width: def.w,
                  transform: "translate(-50%, -100%)",
                  zIndex: Math.round(def.y),
                }}
                className="absolute"
              >
                <img
                  src={WORLD_SPRITES.stations[id]}
                  alt={def.label}
                  draggable={false}
                  className={cn(
                    "block h-auto w-full transition-all duration-150",
                    !isEco && "proj-decor-pop",
                    activeHover
                      ? "brightness-110 drop-shadow-[0_0_12px_rgba(253,224,71,0.55)]"
                      : isGuided && "drop-shadow-[0_0_14px_rgba(251,191,36,0.65)]",
                  )}
                />
              </div>
            );
          })}

        {/* Starlight Lighthouse Monument (Northern Overlook, progressive golden beacon) */}
        {showLighthouse && (
          <button
            type="button"
            data-lighthouse-monument
            title={`${LIGHTHOUSE_DEF.label} (${clampedRelics}/5)`}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              onLighthouseClick?.();
            }}
            style={{
              left: LIGHTHOUSE_DEF.x,
              top: LIGHTHOUSE_DEF.y,
              width: LIGHTHOUSE_DEF.w,
              transform: "translate(-50%, -100%)",
              zIndex: Math.round(LIGHTHOUSE_DEF.y),
            }}
            className={cn("pointer-events-auto group absolute focus:outline-none", !isEco && "proj-decor-pop")}
          >
            {/* Progressive golden radial lantern glow behind beacon dome */}
            <span
              aria-hidden="true"
              style={{
                left: "50%",
                top: "15%",
                width: Math.round(48 + lighthouseRatio * 76),
                height: Math.round(48 + lighthouseRatio * 76),
                transform: "translate(-50%, -50%)",
                opacity: 0.22 + lighthouseRatio * 0.72,
                background:
                  "radial-gradient(circle, rgba(254,240,138,0.95) 0%, rgba(251,191,36,0.55) 42%, rgba(245,158,11,0) 75%)",
              }}
              className={cn("pointer-events-none absolute rounded-full blur-sm", !isEco && clampedRelics > 0 && "animate-pulse")}
            />
            <img
              src={WORLD_SPRITES.landmarks.lighthouse}
              alt={LIGHTHOUSE_DEF.label}
              draggable={false}
              className="relative z-10 block h-auto w-full transition-all duration-150 group-hover:brightness-110"
            />
            <span className="pointer-events-none absolute -top-7 left-1/2 z-20 -translate-x-1/2 whitespace-nowrap rounded-full border border-amber-300/75 bg-[#2d1c11]/90 px-2.5 py-0.5 text-[10px] font-extrabold text-amber-100 opacity-0 shadow-lg transition-opacity group-hover:opacity-100">
              {LIGHTHOUSE_DEF.label} ({clampedRelics}/5)
            </span>
          </button>
        )}

        {/* Physical Farm-Edge Machine Props (Scanner, Sprinkler, Mill) */}
        {showMachineProps &&
          MACHINE_PROP_META.map(({ id, label }) => {
            const pos = MACHINE_PROP_POS[id];
            const lv = Math.max(1, Math.min(3, Math.trunc(machineLevels?.[id] ?? 1)));
            const upgraded = lv >= 2;
            return (
              <button
                key={`mp-${id}`}
                type="button"
                data-machine-prop={id}
                title={`${label} · Lv.${lv} — Mở Xưởng Máy`}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  onStationActivate?.("machine-workshop");
                }}
                style={{
                  left: pos.x,
                  top: pos.y,
                  width: pos.w,
                  transform: "translate(-50%, -100%)",
                  zIndex: Math.round(pos.y),
                }}
                className={cn(
                  "pointer-events-auto group absolute flex flex-col items-center focus:outline-none",
                  !isEco && "proj-decor-pop",
                )}
              >
                {upgraded && (
                  <span
                    aria-hidden="true"
                    style={{ width: Math.round(pos.w * 1.15), height: 18 }}
                    className="pointer-events-none absolute bottom-1 left-1/2 -translate-x-1/2 rounded-full border border-amber-300/60 bg-amber-300/25 blur-[2px]"
                  />
                )}
                <img
                  src={WORLD_SPRITES.machines[id]}
                  alt={label}
                  draggable={false}
                  className={cn(
                    "relative z-10 block h-auto w-full transition-transform duration-150 group-hover:scale-105",
                    upgraded && "drop-shadow-[0_0_10px_rgba(251,191,36,0.55)]",
                  )}
                />
                <span
                  className={cn(
                    "relative z-20 -mt-1.5 whitespace-nowrap rounded-full border px-1.5 py-px font-mono text-[8.5px] font-black leading-none shadow",
                    upgraded
                      ? "border-amber-300 bg-[#3a2110]/95 text-amber-200"
                      : "border-[#b5843c]/80 bg-[#2d1c11]/90 text-amber-100/90",
                  )}
                >
                  Lv.{lv}
                </span>
              </button>
            );
          })}

        {/* Unlockable village decors */}
        {sceneMode === "island" &&
          unlockedDecor.flatMap((did) =>
            (DECOR_PLACEMENTS[did] ?? []).map((dec, di) => (
              <div
                key={`dec-${did}-${di}`}
                style={{
                  left: dec.x,
                  top: dec.y,
                  width: dec.w,
                  transform: "translate(-50%, -100%)",
                  zIndex: Math.round(dec.y),
                }}
                className="absolute"
              >
                <div className={cn("relative", !isEco && "proj-decor-pop")}>
                  <img src={WORLD_SPRITES.decor[dec.kind]} alt="" draggable={false} className="block h-auto w-full" />
                  {/* Live animated 4-blade SVG sail overlay mounted cleanly onto the sail-less windmill tower */}
                  {dec.kind === "windmill" && (
                    <svg
                      viewBox="-64 -64 128 128"
                      aria-hidden="true"
                      style={{ left: "50%", top: "46%", width: 146, height: 146, transform: "translate(-50%, -50%)" }}
                      className="pointer-events-none absolute"
                    >
                      <g className={!isEco ? "animate-[spin_14s_linear_infinite]" : undefined}>
                        {[0, 90, 180, 270].map((deg) => (
                          <g key={deg} transform={`rotate(${deg})`}>
                            <rect x="-2.5" y="-56" width="5" height="54" rx="2" fill="#8b5a2b" stroke="#3f2818" strokeWidth="1.6" />
                            <rect x="2.5" y="-53" width="16" height="39" rx="2.5" fill="#fffbeb" stroke="#3f2818" strokeWidth="1.6" />
                            <line x1="2.5" y1="-40" x2="18.5" y2="-40" stroke="#c28e5a" strokeWidth="1.2" />
                            <line x1="2.5" y1="-27" x2="18.5" y2="-27" stroke="#c28e5a" strokeWidth="1.2" />
                            <line x1="10.5" y1="-53" x2="10.5" y2="-14" stroke="#c28e5a" strokeWidth="1.1" />
                          </g>
                        ))}
                        <circle cx="0" cy="0" r="6" fill="#d97706" stroke="#3f2818" strokeWidth="1.8" />
                      </g>
                    </svg>
                  )}
                </div>
              </div>
            )),
          )}

        {/* Farm entities (crops, weeds, rocks) & flags */}
        {world.cells.flatMap((row, gy) =>
          row.map((cell, gx) => {
            const hasEntity = Boolean(cell.entity);
            const hasFlag = Boolean(cell.tag);
            if (!hasEntity && !hasFlag) return null;
            const [tcx, tcy] = tileToWorldCenter(gx, gy, farmMetrics);
            const footY = tcy + farmMetrics.tilePx * 0.28;
            const mut = cell.entity?.mutation && MUT_STYLE[cell.entity.mutation] ? MUT_STYLE[cell.entity.mutation] : null;
            const isFertilized = Boolean(cell.entity?.kind === "crop" && (cell.entity as { fertilized?: boolean }).fertilized);
            const spMeta = cell.entity && cell.entity.kind === "crop" && cell.entity.variant > 0 ? theme.species[cell.entity.variant] : null;
            const live = cell.entity?.kind === "crop" && typeof nowMs === "number" ? computeLiveCropState(cell.entity, nowMs) : null;
            const isLiveGrowing = Boolean(live?.isGrowing);
            const growth = isLiveGrowing && live && spMeta ? resolveCropGrowthSprite(theme, cell.entity!.variant, live.progress) : null;
            const resolved = cell.entity
              ? growth ?? theme.resolveEntitySprite(cell.entity)
              : null;
            const liveScale = growth ? growth.scale : resolved?.scale ?? 0.84;
            const cropStageNum = growth
              ? growth.stageIdx + 1
              : cell.entity?.kind === "crop" && cell.entity.state === "ripe"
                ? 4
                : undefined;
            const spriteSize = Math.round(farmMetrics.tilePx * liveScale * 0.88);
            const spriteFilter =
              cell.entity?.state === "frozen"
                ? "brightness(1.08) hue-rotate(155deg) saturate(0.75)"
                : isLiveGrowing && live && !live.watered
                  ? "saturate(0.84) brightness(0.95)"
                  : undefined;

            return (
              <div
                key={`ent-${gx}-${gy}`}
                style={{
                  left: tcx,
                  top: footY,
                  width: farmMetrics.tilePx,
                  transform: "translate(-50%, -100%)",
                  zIndex: Math.round(footY),
                }}
                className="absolute flex flex-col items-center"
              >
                {resolved && cell.entity && (
                  <div className="relative flex flex-col items-center">
                    <img
                      key={cropStageNum ? `s${cropStageNum}` : undefined}
                      data-crop-stage={cropStageNum}
                      src={resolved.src}
                      alt=""
                      draggable={false}
                      style={{
                        width: spriteSize,
                        height: spriteSize,
                        filter: spriteFilter,
                      }}
                      className={cn(
                        "object-contain",
                        isFertilized
                          ? "drop-shadow-[0_0_7px_rgba(250,204,21,0.65)]"
                          : "drop-shadow-[0_2px_2px_rgba(45,28,16,0.28)]",
                        isLiveGrowing && perfMode === "rich" && !paused && "proj-stage-grow",
                        !isLiveGrowing && cell.entity.kind === "crop" && cell.entity.state === "ripe" && perfMode === "rich" && !paused && "proj-crop-ripe",
                      )}
                    />
                    {/* Growing countdown pill + 3px progress bar vs ripe value chip */}
                    {isLiveGrowing && live ? (
                      <div className="relative z-10 -mt-2 flex min-w-[44px] flex-col items-center rounded-md border border-[#3f2818] bg-[#1e1b16]/90 px-1 py-px shadow-sm">
                        <span className="font-mono text-[9px] font-black leading-tight tabular-nums text-white">
                          {formatCountdown(live.remainingSec)}
                        </span>
                        <div className="mt-px h-[3px] w-full overflow-hidden rounded-full bg-white/20">
                          <div
                            style={{ width: `${Math.round(live.progress * 100)}%` }}
                            className={cn("h-full rounded-full transition-[width] duration-300", live.watered ? "bg-sky-400" : "bg-amber-400")}
                          />
                        </div>
                      </div>
                    ) : (
                      showValues && cell.entity.kind === "crop" && cell.entity.value > 0 && (
                        <span
                          className={cn(
                            "relative z-10 -mt-2.5 rounded-full border px-1.5 py-px font-mono text-[10px] font-black leading-none shadow-sm",
                            cell.entity.state === "dry"
                              ? "border-sky-600 bg-sky-100 text-sky-900"
                              : "border-[#5c3b23] bg-[#fffaf0] text-[#3f2818]",
                          )}
                        >
                          {cell.entity.value}
                        </span>
                      )
                    )}
                    {isLiveGrowing && live && !live.watered && (
                      <span className="absolute -right-1 -top-1 animate-pulse rounded-full border border-sky-700 bg-sky-100 px-1 py-px text-[8px] font-black leading-none text-sky-900 shadow">
                        💧×2
                      </span>
                    )}
                    {isLiveGrowing && live && live.watered && (
                      <span className="absolute -left-1 -top-1 rounded-full border border-sky-700 bg-sky-500 px-1 py-px text-[8px] font-black leading-none text-white shadow">
                        ×2
                      </span>
                    )}
                    {isFertilized && (
                      <span
                        data-tile-fertilized="true"
                        title="Đã bón phân (xác suất đột biến ×2)"
                        className={cn(
                          "absolute rounded-full border border-amber-300 bg-amber-950/90 px-1 py-px text-[8.5px] font-black leading-none text-amber-200 shadow-[0_0_8px_rgba(250,204,21,0.75)]",
                          isLiveGrowing && live && !live.watered
                            ? "-left-1 -top-1"
                            : !isLiveGrowing && showSpecies && spMeta
                              ? mut
                                ? "-right-1 bottom-4"
                                : "-left-1 -top-1"
                              : "-right-1 -top-1",
                        )}
                      >
                        ✨
                      </span>
                    )}
                    {mut && !isLiveGrowing && (
                      <span
                        style={{ backgroundColor: mut.bg, borderColor: mut.border }}
                        className="absolute left-0 top-0 rounded-full border px-1 py-px text-[9px] font-black leading-none text-slate-900 shadow"
                      >
                        {mut.icon}
                      </span>
                    )}
                    {showSpecies && spMeta && cell.entity.kind === "crop" && cell.entity.variant > 0 && !isLiveGrowing && (
                      <span
                        style={{ backgroundColor: spMeta.chipColor }}
                        className="absolute right-0 top-0 rounded-full border border-[#3f2818] px-1 py-px font-mono text-[9px] font-black leading-none text-white shadow"
                      >
                        #{cell.entity.variant}
                      </span>
                    )}
                  </div>
                )}

                {hasFlag && (
                  <img
                    src={theme.flagSprites[cell.tag] ?? theme.flagSprites.gold}
                    alt=""
                    draggable={false}
                    style={{ width: Math.round(farmMetrics.tilePx * 0.42) }}
                    className="absolute -right-1 bottom-2 object-contain"
                  />
                )}
              </div>
            );
          }),
        )}

        {/* Present hand-painted NPCs (Free Island) */}
        {sceneMode === "island" &&
          presentNpcs.map((npc) => {
            const pos = NPC_POS[npc.id];
            return (
              <button
                key={npc.id}
                type="button"
                data-npc-sprite={npc.id}
                title={`${npc.name} — ${npc.role}`}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  onNpcClick?.(npc.id);
                }}
                style={{
                  left: pos.x,
                  top: pos.y,
                  transform: "translate(-50%, -100%)",
                  zIndex: Math.round(pos.y),
                }}
                className={cn("pointer-events-auto group absolute flex flex-col items-center focus:outline-none", !isEco && "proj-decor-pop")}
              >
                {npc.hasBadge && (
                  <span className="mb-0.5 grid size-4 animate-bounce place-items-center rounded-full border border-amber-100 bg-amber-400 text-[10px] font-black text-amber-950 shadow">
                    !
                  </span>
                )}
                <img
                  src={npc.sprite}
                  alt={npc.name}
                  draggable={false}
                  className="h-[80px] w-auto object-contain transition-transform group-hover:scale-110"
                />
                <span className="-mt-1 whitespace-nowrap rounded-full border border-[#f3d9a4]/50 bg-[#2d1c11]/85 px-2 py-px text-[9.5px] font-extrabold text-amber-100 shadow">
                  {npc.name}
                </span>
              </button>
            );
          })}

        {/* Companion Mochi workers (#2 & #3) */}
        {sceneMode === "island" &&
          companionWorkers
            .filter((s) => s && s !== validWorkerMascot)
            .slice(0, 2)
            .map((skinId, ci) => (
            <div
              key={ci}
              ref={(el) => { compDomRefs.current[ci] = el; }}
              style={{ left: 0, top: 0, transformOrigin: "50% 100%" }}
              className="absolute flex flex-col items-center"
            >
              <MochiMascot
                skin={skinId}
                expr={workerExpr}
                dir={botFacing}
                inline
                size={52}
                animated={!isEco}
                blinking={!isEco && botMood !== "sleeping"}
              />
            </div>
          ))}

        {/* Autonomous Lead Worker: user's owned Mochi or BotActorSvg */}
        {sceneMode === "island" && (
          <div
            ref={botDomRef}
            data-island-bot
            data-worker-mascot={validWorkerMascot || "bot"}
            style={{ left: 0, top: 0, transformOrigin: "50% 100%" }}
            className="absolute flex flex-col items-center"
          >
            {botSpeech && (
              <div
                className={cn(
                  "mb-1 whitespace-nowrap rounded-xl border-2 px-2 py-0.5 text-[10px] font-extrabold shadow-lg",
                  botSpeech.tone === "warn"
                    ? "border-rose-300 bg-rose-950/90 text-rose-100"
                    : botSpeech.tone === "happy"
                      ? "border-emerald-300 bg-emerald-950/90 text-emerald-100"
                      : "border-sky-300 bg-slate-950/90 text-sky-100",
                )}
              >
                {botSpeech.text}
              </div>
            )}
            {!botSpeech && botMood === "sleeping" && (
              <div className="mb-0.5 rounded-full bg-[#2d1c11]/85 px-1.5 py-px text-[9px] font-black text-sky-200 shadow">
                Zzz
              </div>
            )}
            {validWorkerMascot ? (
              <MochiMascot
                skin={validWorkerMascot}
                expr={workerExpr}
                dir={botFacing}
                inline
                size={64}
                animated={!isEco}
                blinking={!isEco && botMood !== "sleeping"}
              />
            ) : (
              <BotActorSvg size={64} mood={botMood} facing={botFacing} />
            )}
            {validWorkerMascot && (
              <span
                className={cn(
                  "-mt-1 rounded-full border px-1.5 py-px text-[8px] font-black uppercase tracking-wider shadow",
                  botMood === "working"
                    ? "border-sky-200 bg-sky-500 text-slate-950"
                    : botMood === "happy"
                      ? "border-emerald-200 bg-emerald-500 text-slate-950"
                      : "border-amber-200/40 bg-[#2d1c11]/85 text-amber-100",
                )}
              >
                AUTO
              </span>
            )}
          </div>
        )}

        {/* Player Character */}
        <div
          ref={playerDomRef}
          data-diorama-player
          style={{ left: 0, top: 0, transformOrigin: "50% 100%" }}
          className="absolute flex flex-col items-center"
        >
          {speech && (
            <div
              className={cn(
                "mb-1 max-w-[190px] truncate whitespace-nowrap rounded-xl border-2 px-2.5 py-0.5 text-[11px] font-extrabold shadow-lg",
                speech.tone === "warn"
                  ? "border-rose-300 bg-rose-600 text-white"
                  : speech.tone === "happy"
                    ? "border-emerald-200 bg-emerald-600 text-white"
                    : "border-[#5c3b23] bg-[#fffaf0] text-[#3f2818]",
              )}
            >
              {speech.text}
            </div>
          )}
          <div ref={playerHopRef} className="flex items-end justify-center">
            {validMascot && !(sceneMode === "island" && (validMascot === validWorkerMascot || companionWorkers.includes(validMascot))) ? (
              <MochiMascot
                skin={validMascot}
                expr={effectiveExpr}
                dir={playerFacing}
                inline
                size={68}
                animated={!isEco}
                blinking={!isEco}
              />
            ) : (
              <SproutActor name={actorName} avatarUrl={actorAvatarUrl} size={54} />
            )}
          </div>
        </div>
      </div>

      {/* Layer 3: Theme lighting overlay, glowing lanterns & weather/burst particles */}
      <canvas ref={fxCanvasRef} className="pointer-events-none absolute inset-0 z-[15] size-full" />

      {/* Layer 4: Sharp unscaled screen-space HUD pills & game overlays */}
      <div className="pointer-events-none absolute inset-0 z-[20] overflow-hidden">
        {STATION_ORDER.filter((id) => visibleStationSet.has(id)).map((id) => {
          const def = STATION_DEFS[id];
          const labelText = id === "bot-station" && validWorkerMascot ? "Trạm Mochi" : def.label;
          const isGuided = highlightStation === id;
          return (
            <button
              key={id}
              ref={(el) => { stationLabelRefs.current[id] = el; }}
              type="button"
              data-station-label={id}
              onClick={() => onStationActivate?.(id)}
              style={{ display: "none", left: 0, top: 0 }}
              className={cn(
                "pointer-events-auto absolute inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-full border bg-[#2d1c11]/85 px-2.5 py-0.5 text-[10.5px] font-extrabold shadow-lg transition-colors hover:bg-[#3f2818]",
                def.tone,
                isGuided && "border-amber-300 ring-2 ring-amber-300/60",
              )}
            >
              <span>
                {id === "festival-pavilion" && activeFestivalEmoji ? `${activeFestivalEmoji} ` : ""}
                {labelText}
              </span>
              {def.tag && (
                <span className="shrink-0 whitespace-nowrap rounded bg-white/15 px-1 text-[8.5px] font-black uppercase tracking-wide text-amber-200">
                  {def.tag}
                </span>
              )}
            </button>
          );
        })}

        {sceneMode === "island" && nearbyStation && (
          <div
            ref={promptDomRef}
            data-station-prompt={nearbyStation}
            style={{ left: 0, top: 0 }}
            className="absolute inline-flex items-center justify-center gap-1 whitespace-nowrap rounded-full border-2 border-amber-200 bg-amber-400 px-3 py-0.5 text-[11px] font-black text-amber-950 shadow-xl"
          >
            <kbd className="rounded bg-amber-950/20 px-1 font-mono text-[10px]">E</kbd>
            <span className="truncate">{STATION_DEFS[nearbyStation].label}</span>
          </div>
        )}

        {highlight && highlight.cells.length > 0 && highlight.label && (
          <div
            ref={hlLabelRef}
            style={{ left: 0, top: 0 }}
            className="absolute -ml-16 -mt-4 inline-flex w-32 items-center justify-center rounded-full border-2 border-amber-200 bg-[#2d1c11]/90 px-2.5 py-0.5 font-mono text-[11px] font-black text-amber-300 shadow-xl"
          >
            {highlight.label}
          </div>
        )}

        {fxList.map((fx) => (
          <div
            key={fx.id}
            ref={(el) => {
              if (el) fxDomRefs.current.set(fx.id, el);
              else fxDomRefs.current.delete(fx.id);
            }}
            style={{ left: 0, top: 0 }}
            className="absolute -ml-12 -mt-6 flex w-24 justify-center"
          >
            {fx.text && (
              <span
                className={cn(
                  "proj-fx-float whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-black shadow-lg",
                  fx.kind === "warn"
                    ? "border-rose-200 bg-rose-600 text-white"
                    : fx.kind === "confetti"
                      ? "border-amber-200 bg-emerald-500 text-white"
                      : fx.kind === "splash"
                        ? "border-sky-200 bg-sky-500 text-white"
                        : "border-amber-200 bg-amber-400 text-amber-950",
                )}
              >
                {fx.text}
              </span>
            )}
          </div>
        ))}
      </div>

      {/* Combo Badge */}
      {combo >= 2 && (
        <div className="proj-combo-pop pointer-events-none absolute right-4 top-14 z-[25] inline-flex items-center gap-1 rounded-full border-2 border-amber-200 bg-gradient-to-r from-orange-500 to-rose-500 px-3 py-1 text-xs font-black italic tracking-wide text-white shadow-xl">
          <Flame className="size-3.5 fill-amber-200 text-amber-100" aria-hidden="true" />
          COMBO ×{combo}!
        </div>
      )}

      {/* Watching Classmate Replay banner */}
      {watchingLabel && (
        <div
          className={cn(
            "pointer-events-auto absolute top-14 z-[28] flex items-center gap-2 rounded-full border border-sky-300/60 bg-slate-950/85 px-3 py-1 text-xs font-bold text-sky-100 shadow-lg",
            insetLeft > 0 ? "left-1/2 -translate-x-1/2 lg:left-[calc(50%+236px)]" : "left-1/2 -translate-x-1/2",
          )}
        >
          <Sparkles className="size-3.5 text-sky-300" aria-hidden="true" />
          <span>Replay: {watchingLabel}</span>
          {onExitWatch && (
            <button type="button" onClick={onExitWatch} className="rounded-full bg-white/15 px-2 py-0.5 text-[10px] font-black hover:bg-white/25">
              Thoát
            </button>
          )}
        </div>
      )}

      {/* Overcooked-style Order Tickets (Stage 4) */}
      {orderTickets && orderTickets.length > 0 && (
        <div
          className={cn(
            "pointer-events-none absolute top-14 z-[24] flex flex-wrap justify-center gap-1.5 px-3",
            insetLeft > 0 ? "inset-x-0 lg:left-[472px]" : "inset-x-0",
          )}
        >
          {orderTickets.map((tk) => (
            <button
              key={tk.id}
              type="button"
              onClick={() => onOrderClick?.(tk)}
              className={cn(
                "pointer-events-auto inline-flex items-center gap-1.5 rounded-xl border-2 px-2.5 py-1 font-mono text-xs font-black shadow-lg transition-transform hover:-translate-y-0.5",
                tk.solved
                  ? "border-emerald-200 bg-emerald-600/95 text-white"
                  : "border-amber-200/80 bg-[#2d1c11]/85 text-amber-100 hover:border-amber-300",
              )}
            >
              <span>[{tk.l}..{tk.r}]</span>
              {tk.solved ? (
                <span className="inline-flex items-center gap-0.5 text-emerald-100">
                  <Check className="size-3.5" /> {tk.answer}
                </span>
              ) : (
                <span className="text-amber-300">?</span>
              )}
            </button>
          ))}
        </div>
      )}

      {/* Live Farm Tile Hover Inspector (CodeDrawer / Stage mode) */}
      {showFarmCoords && hoveredTileState && inspectedCell && (
        <div
          data-tile-inspector
          className={cn(
            "pointer-events-none absolute z-[26] flex max-w-[min(92vw,540px)] flex-wrap items-center gap-x-2 gap-y-1 rounded-xl border border-amber-300/60 bg-[#24160d]/95 px-2.5 py-1.5 text-[11px] font-bold text-amber-50 shadow-xl backdrop-blur-sm",
            showCollection ? "bottom-[116px]" : "bottom-[76px]",
            insetLeft > 0 ? "left-3 lg:left-[484px]" : "left-3",
          )}
        >
          <span className="font-mono font-black text-amber-300">
            ({hoveredTileState.x}, {hoveredTileState.y})
          </span>
          <span className="text-amber-200/40">·</span>
          <span className="font-mono text-[10.5px] text-amber-100/90">
            kind: &quot;{inspectedCell.entity?.kind ?? ""}&quot;
          </span>
          <span className="text-amber-200/40">·</span>
          <span className="font-mono text-[10.5px] text-amber-100/90">
            state: &quot;{inspectedCell.entity?.state ?? ""}&quot;
          </span>
          {inspectedCell.entity && inspectedCell.entity.kind === "crop" && inspectedCell.entity.variant > 0 && (
            <>
              <span className="text-amber-200/40">·</span>
              <span className="font-mono text-[10.5px] text-emerald-200">
                #{inspectedCell.entity.variant}
                {theme.species[inspectedCell.entity.variant]?.name ? ` ${theme.species[inspectedCell.entity.variant].name}` : ""}
              </span>
            </>
          )}
          {inspectedCell.entity && inspectedCell.entity.value > 0 && (
            <>
              <span className="text-amber-200/40">·</span>
              <span className="font-mono text-[10.5px] text-amber-300">{inspectedCell.entity.value} Xu</span>
            </>
          )}
          {inspectedCell.cost >= 2 && (
            <>
              <span className="text-amber-200/40">·</span>
              <span className="font-mono text-[10.5px] text-sky-200">cost: {inspectedCell.cost}</span>
            </>
          )}
          {inspectedCell.blocked && (
            <>
              <span className="text-amber-200/40">·</span>
              <span className="font-mono text-[10.5px] text-rose-300">blocked</span>
            </>
          )}
          {inspectedCell.entity?.mutation && inspectedCell.entity.mutation !== "normal" && (
            <>
              <span className="text-amber-200/40">·</span>
              <span className="rounded bg-amber-300/20 px-1.5 py-px font-mono text-[10px] font-black text-amber-200">
                {MUT_STYLE[inspectedCell.entity.mutation]?.icon ?? "✦"} {inspectedCell.entity.mutation}
              </span>
            </>
          )}
          {inspectedLive?.isGrowing && (
            <>
              <span className="text-amber-200/40">·</span>
              <span className="font-mono text-[10.5px] text-emerald-200">
                🌱 {Math.round(inspectedLive.progress * 100)}% ({formatCountdown(inspectedLive.remainingSec)})
              </span>
              <span className="text-amber-200/40">·</span>
              <span
                className={cn(
                  "font-mono text-[10.5px]",
                  inspectedLive.watered ? "text-sky-200" : "text-amber-200/80",
                )}
              >
                {inspectedLive.watered ? "💧 Đã tưới ×2" : "💧 Chưa tưới"}
              </span>
            </>
          )}
          {inspectedFertilized && (
            <>
              <span className="text-amber-200/40">·</span>
              <span className="rounded bg-amber-300/25 px-1.5 py-px text-[10px] font-black text-amber-200">
                ✨ Đã bón phân
              </span>
            </>
          )}
          {inspectedLive?.isGrowing ? (
            <span className="rounded bg-amber-300/20 px-1.5 py-px text-[10px] font-extrabold text-amber-200">
              {onInspectCoordInsert ? "Click để xem/bón · Shift+Click chèn (x,y)" : "Click để xem/bón"}
            </span>
          ) : (
            onInspectCoordInsert && (
              <span className="rounded bg-amber-300/20 px-1.5 py-px text-[10px] font-extrabold text-amber-200">
                Shift+Click chèn (x,y)
              </span>
            )
          )}
        </div>
      )}

      {/* Quick-Jump Map Compass (Free Island mode only, positioned cleanly above bottom-right chat bubble) */}
      {sceneMode === "island" && unlockedStationsList.length >= 2 && (
        <div
          className="pointer-events-auto absolute bottom-20 right-3 z-[26] flex flex-col items-end"
          onPointerDown={(e) => e.stopPropagation()}
        >
          {compassOpen && (
            <div
              data-map-compass-menu
              className="mb-2 w-48 overflow-hidden rounded-2xl border-2 border-[#7e4f28] bg-[#24160d]/95 p-1.5 text-amber-50 shadow-2xl backdrop-blur-md"
            >
              <div className="mb-1 flex items-center justify-between px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-amber-300/85">
                <span>Đi nhanh trên Đảo</span>
              </div>
              <div className="flex flex-col gap-0.5">
                {unlockedStationsList.map((sid) => {
                  const def = STATION_DEFS[sid];
                  const labelText = sid === "bot-station" && validWorkerMascot ? "Trạm Mochi" : def.label;
                  return (
                    <button
                      key={sid}
                      type="button"
                      data-compass-station={sid}
                      onClick={() =>
                        jumpToWorldPoint(def.x, def.y - 55, { x: def.interactX, y: def.interactY })
                      }
                      className="flex items-center justify-between rounded-xl px-2.5 py-1.5 text-left text-[11.5px] font-extrabold text-amber-100 transition-colors hover:bg-amber-300/15"
                    >
                      <span className="inline-flex items-center gap-1.5 truncate">
                        <MapPin className="size-3 shrink-0 text-amber-300" aria-hidden="true" />
                        <span className="truncate">
                          {sid === "festival-pavilion" && activeFestivalEmoji ? `${activeFestivalEmoji} ` : ""}
                          {labelText}
                        </span>
                      </span>
                      {def.tag && (
                        <span className="ml-1 shrink-0 rounded bg-white/10 px-1 text-[8.5px] font-black uppercase text-amber-200/90">
                          {def.tag}
                        </span>
                      )}
                    </button>
                  );
                })}
                <button
                  type="button"
                  data-compass-farm
                  onClick={() => jumpToWorldPoint(FARM_CX, FARM_CY)}
                  className="mt-0.5 flex items-center gap-1.5 rounded-xl border-t border-amber-200/15 px-2.5 py-1.5 text-left text-[11px] font-bold text-emerald-200 transition-colors hover:bg-emerald-400/15"
                >
                  <Sparkles className="size-3 shrink-0 text-emerald-300" aria-hidden="true" />
                  <span>Về trung tâm Vườn</span>
                </button>
              </div>
            </div>
          )}
          <button
            type="button"
            data-map-compass-toggle
            aria-expanded={compassOpen}
            onClick={() => setCompassOpen((v) => !v)}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full border-2 px-3 py-1.5 text-[11.5px] font-black shadow-xl backdrop-blur-md transition-all hover:scale-105",
              compassOpen
                ? "border-[#ffd466] bg-[#3a2110]/95 text-[#ffe9a8]"
                : "border-[#ffd466]/80 bg-[#2d1b0e]/95 text-[#ffe9a8] hover:border-[#ffd466]",
            )}
          >
            <Compass className={cn("size-3.5 text-amber-300 transition-transform", compassOpen && "rotate-45")} aria-hidden="true" />
            <span>La bàn</span>
          </button>
        </div>
      )}

      {/* Bottom Species Collection Rack (Stages 5 & 6 & upgraded Free Island) */}
      {showCollection && (
        <div
          className={cn(
            "pointer-events-none absolute bottom-16 z-[24] flex justify-center px-3",
            insetLeft > 0 ? "inset-x-0 lg:left-[472px]" : "inset-x-0",
          )}
        >
          <div className="proj-hud-pill pointer-events-auto inline-flex items-center gap-1.5 rounded-2xl px-2.5 py-1">
            {collectionTypes.map((tid) => {
              const sp = theme.species[tid];
              const got = collectedSet.has(tid);
              return (
                <button
                  key={tid}
                  type="button"
                  title={sp?.name ?? `#${tid}`}
                  onClick={() => onSpeciesClick?.(tid)}
                  className={cn(
                    "relative grid size-8 place-items-center rounded-xl border transition-all",
                    got ? "border-emerald-300 bg-emerald-500/30" : "border-white/15 bg-black/40 opacity-50 grayscale",
                  )}
                >
                  {sp && <img src={sp.sprite} alt={sp.name} className="size-6 object-contain" />}
                  {got && (
                    <span className="absolute -right-1 -top-1 grid size-3.5 place-items-center rounded-full bg-emerald-400 text-slate-950">
                      <Check className="size-2.5 stroke-[3]" />
                    </span>
                  )}
                </button>
              );
            })}
            <span className="ml-1 font-mono text-xs font-black tabular-nums text-amber-200">
              {collectionTypes.filter((tid) => collectedSet.has(tid)).length}/{collectionTypes.length}
            </span>
          </div>
        </div>
      )}
    </div>
  );
});

export default IslandWorld2D;
