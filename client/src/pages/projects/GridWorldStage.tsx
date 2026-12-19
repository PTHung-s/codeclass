/**
 * Generic, data-driven, full-screen interactive 2D Grid World stage.
 *
 * - Supports 1D array strips (H=1) and 2D maps (H>1) using any swappable `GridThemePack`.
 * - Direct hands-on interaction: click tile to walk/act, pointer-drag to select `[L..R]`
 *   range (with live sum preview), right-click or `F` to flag, hover lift + tooltip.
 * - Real game juice: golden sunbeams, ambient pollen/fireflies, micro-shake, dust puffs,
 *   radial sparkle/splash bursts, flying harvested sprites arcing into the basket, combo badge,
 *   and Overcooked-style order tickets (all GPU-only, cleanly degraded in Eco mode).
 * - Strict Gacha rule: single stable `<MochiMascot dir={facing} />` ONLY when `normalizeMascotId`
 *   matches; otherwise renders `SproutActor` (never remounted on hop; hop uses Web Animations API).
 */

import { memo, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { Check, Flame, Sparkles } from "lucide-react";
import { MochiMascot } from "../../components/mascot/MochiMascot";
import { normalizeMascotId, type MochiExpr } from "../../lib/mascot/catalog";
import { cn, getAnimalAvatarUrl, getAvatarBgColor } from "../../lib/utils";
import { resolveCropGrowthSprite, type GridThemePack } from "./themePacks";
import { computeLiveCropState, formatCountdown } from "./useGridSession";
import type { HighlightOverlay, ResolvedPerf, WorldState } from "./types";

export interface ActiveFx {
  id: number;
  kind: "sparkle" | "splash" | "pop" | "warn" | "confetti";
  x: number;
  y: number;
  text?: string;
}

export interface BurstParticle {
  id: number;
  x: number;
  y: number;
  color: string;
}

export interface FlyingItem {
  id: number;
  x: number;
  y: number;
  sprite: string;
}

export interface DustPuff {
  id: number;
  x: number;
  y: number;
}

export interface ActorSpeech {
  id: number;
  tone: "info" | "happy" | "warn";
  text: string;
}

export interface OrderTicketState {
  id: number;
  l: number;
  r: number;
  answer: number | null;
  solved: boolean;
}

export interface GridWorldStageProps {
  world: WorldState;
  theme: GridThemePack;
  perfMode: ResolvedPerf;
  paused?: boolean;
  /** Desktop horizontal offset (px) reserved for the floating Code Drawer so the board stays centered in view. */
  insetLeft?: number;
  interactive?: boolean;
  dragSelectRange?: boolean;
  onTileClick?: (x: number, y: number) => void;
  onTileRightClick?: (x: number, y: number) => void;
  onRangeDragChange?: (range: [number, number] | null, row: number) => void;
  onRangeDragEnd?: (range: [number, number], row: number) => void;
  onOrderClick?: (ticket: OrderTicketState) => void;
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
  flyItems: FlyingItem[];
  dustList: DustPuff[];
  speech: ActorSpeech | null;
  orderTickets?: OrderTicketState[];
  /** Optional click handler on species collection slot (e.g. pick most frequent type by hand on Stage 5). */
  onSpeciesClick?: (speciesId: number) => void;
  nowMs?: number;
  watchingLabel?: string | null;
  onExitWatch?: () => void;
  className?: string;
}

const AMBIENT_MOTES = [
  { x: 10, y: 20, s: 5, d: "0s", dur: "6.4s" },
  { x: 22, y: 76, s: 5, d: "-2.1s", dur: "7.2s" },
  { x: 35, y: 16, s: 6, d: "-4.2s", dur: "5.8s" },
  { x: 52, y: 82, s: 4, d: "-1.0s", dur: "6.8s" },
  { x: 64, y: 19, s: 5, d: "-1.3s", dur: "7.6s" },
  { x: 78, y: 70, s: 6, d: "-3.4s", dur: "6.2s" },
  { x: 89, y: 26, s: 4, d: "-0.8s", dur: "6.9s" },
  { x: 15, y: 50, s: 4, d: "-5.0s", dur: "7.4s" },
  { x: 85, y: 48, s: 5, d: "-2.8s", dur: "5.9s" },
  { x: 46, y: 24, s: 4, d: "-3.7s", dur: "7.1s" },
];

const BURST_ANGLES = [
  [-28, -20],
  [28, -20],
  [-34, 6],
  [34, 6],
  [-14, -34],
  [14, -34],
];

export const SproutActor = memo(function SproutActor({
  name,
  avatarUrl,
  size,
}: {
  name: string;
  avatarUrl?: string | null;
  size: number;
}) {
  const [err, setErr] = useState(false);
  const src = avatarUrl || getAnimalAvatarUrl(name);
  const bg = getAvatarBgColor(name);
  const initial = (name.trim().charAt(0) || "?").toUpperCase();

  return (
    <span className="relative inline-flex items-center justify-center" style={{ width: size, height: size }}>
      <svg viewBox="0 0 28 16" aria-hidden="true" className="pointer-events-none absolute -top-2.5 left-1/2 h-3.5 w-6 -translate-x-1/2">
        <path d="M 14 14 Q 14 8 10 5 C 4 2 2 8 6 11 C 9 13 12 12 14 14 Z" fill="#4ade80" stroke="#1e2d18" strokeWidth="1.8" />
        <path d="M 14 14 Q 14 8 18 4 C 24 1 26 7 22 10 C 19 12 16 12 14 14 Z" fill="#86efac" stroke="#1e2d18" strokeWidth="1.8" />
      </svg>
      <span
        className="proj-sprout-ring relative inline-flex size-full items-center justify-center overflow-hidden rounded-full font-bold text-white"
        style={{ backgroundColor: bg, fontSize: Math.max(12, Math.round(size * 0.36)) }}
      >
        {!err && <img src={src} alt="" className="relative z-10 size-full object-cover" onError={() => setErr(true)} />}
        <span className="absolute inset-0 flex items-center justify-center">{initial}</span>
      </span>
    </span>
  );
});

export const GridWorldStage = memo(function GridWorldStage({
  world,
  theme,
  perfMode,
  paused = false,
  insetLeft = 0,
  interactive = true,
  dragSelectRange = false,
  onTileClick,
  onTileRightClick,
  onRangeDragChange,
  onRangeDragEnd,
  onOrderClick,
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
  flyItems,
  dustList,
  speech,
  orderTickets,
  onSpeciesClick,
  watchingLabel,
  onExitWatch,
  nowMs,
  className,
}: GridWorldStageProps) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const hopRef = useRef<HTMLDivElement>(null);
  const boardRef = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ w: 1280, h: 780 });
  const dragStartRef = useRef<{ x: number; y: number } | null>(null);
  const dragCurRef = useRef<number | null>(null);
  const [hoveredCell, setHoveredCell] = useState<{ x: number; y: number } | null>(null);

  // Lightweight Web Animations API hop (never unmounts/remounts MochiMascot)
  useEffect(() => {
    if (actorHopKey <= 0 || fastMotion || perfMode === "eco") return;
    const el = hopRef.current;
    if (!el || typeof el.animate !== "function") return;
    el.animate(
      [
        { transform: "translateY(0) scale(1, 1)" },
        { transform: "translateY(-13px) scale(0.93, 1.09)", offset: 0.42 },
        { transform: "translateY(2px) scale(1.06, 0.94)", offset: 0.82 },
        { transform: "translateY(0) scale(1, 1)" },
      ],
      { duration: 200, easing: "ease-out" },
    );
  }, [actorHopKey, fastMotion, perfMode]);

  // Lightweight micro-shake via Web Animations API (no key remount)
  useEffect(() => {
    if (shakeKey <= 0 || perfMode === "eco") return;
    const el = boardRef.current;
    if (!el || typeof el.animate !== "function") return;
    el.animate(
      [
        { transform: "translate3d(0, 0, 0)" },
        { transform: "translate3d(-3px, 2px, 0)" },
        { transform: "translate3d(3px, -2px, 0)" },
        { transform: "translate3d(-1.5px, 0, 0)" },
        { transform: "translate3d(0, 0, 0)" },
      ],
      { duration: 170, easing: "ease-out" },
    );
  }, [shakeKey, perfMode]);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const update = () => setBox({ w: el.clientWidth, h: el.clientHeight });
    update();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // End range drag cleanly if pointer released anywhere
  useEffect(() => {
    if (!dragSelectRange) return;
    const onUp = () => {
      if (dragStartRef.current && dragCurRef.current !== null) {
        const s = dragStartRef.current;
        const lo = Math.min(s.x, dragCurRef.current);
        const hi = Math.max(s.x, dragCurRef.current);
        onRangeDragEnd?.([lo, hi], s.y);
      }
      dragStartRef.current = null;
      dragCurRef.current = null;
    };
    window.addEventListener("pointerup", onUp);
    return () => window.removeEventListener("pointerup", onUp);
  }, [dragSelectRange, onRangeDragEnd]);

  const effectiveInset = box.w >= 1024 ? insetLeft : 0;
  const gap = world.height === 1 ? 8 : 6;
  const padX = world.width >= 10 ? 28 : 44;
  const hasTickets = Boolean(orderTickets && orderTickets.length > 0);
  const padTop = hasTickets ? 152 : 108;
  const padBottom = world.display?.showCollection ? 176 : 118;

  const tileSize = useMemo(() => {
    const availW = Math.max(240, box.w - effectiveInset - padX * 2 - (world.display?.showCoords && world.height > 1 ? 26 : 0));
    const availH = Math.max(150, box.h - padTop - padBottom);
    const byW = Math.floor((availW - gap * (world.width - 1)) / Math.max(1, world.width));
    const byH = Math.floor((availH - gap * (world.height - 1)) / Math.max(1, world.height));
    const maxCap = world.height === 1 ? 124 : 108;
    return Math.max(38, Math.min(maxCap, byW, byH));
  }, [box.w, box.h, effectiveInset, gap, padX, padTop, padBottom, world.width, world.height, world.display?.showCoords]);

  const gridW = world.width * tileSize + (world.width - 1) * gap;
  const gridH = world.height * tileSize + (world.height - 1) * gap;
  const mascotId = normalizeMascotId(actorMascot);

  const highlightSet = useMemo(() => {
    const set = new Set<string>();
    if (highlight) for (const [cx, cy] of highlight.cells) set.add(`${cx},${cy}`);
    return set;
  }, [highlight]);

  const highlightBox = useMemo(() => {
    if (!highlight || highlight.cells.length === 0) return null;
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const [cx, cy] of highlight.cells) {
      if (cx < minX) minX = cx;
      if (cx > maxX) maxX = cx;
      if (cy < minY) minY = cy;
      if (cy > maxY) maxY = cy;
    }
    return {
      left: minX * (tileSize + gap) - 5,
      top: minY * (tileSize + gap) - 5,
      width: (maxX - minX + 1) * tileSize + (maxX - minX) * gap + 10,
      height: (maxY - minY + 1) * tileSize + (maxY - minY) * gap + 10,
      color: highlight.color,
      label: highlight.label,
    };
  }, [highlight, tileSize, gap]);

  const actorLeft = world.actor.x * (tileSize + gap) + tileSize / 2;
  const actorTop = world.actor.y * (tileSize + gap) + tileSize / 2;
  const actorSize = Math.max(36, Math.min(68, Math.round(tileSize * 0.72)));
  const facing: 1 | -1 = world.actor.dir === "W" ? -1 : 1;

  const collectionTypes = world.display?.collectionTargetTypes ?? [];
  const hasFullCollection = collectionTypes.length > 0 && collectionTypes.every((t) => world.collectedTypes.includes(t));

  const hoveredInfo = useMemo(() => {
    if (!hoveredCell) return null;
    const cell = world.cells[hoveredCell.y]?.[hoveredCell.x];
    if (!cell) return null;
    if (cell.entity?.kind === "crop") {
      const sp = theme.species[cell.entity.variant];
      return {
        text: `${sp?.name ?? "Cây"} #${cell.entity.variant} · ${cell.entity.state === "dry" ? "Khô (tưới)" : `+${cell.entity.value}đ`}`,
        coord: world.height === 1 ? `[${hoveredCell.x}]` : `(${hoveredCell.x}, ${hoveredCell.y})`,
      };
    }
    if (cell.entity?.kind === "weed") return { text: "Cỏ dại (+5đ)", coord: world.height === 1 ? `[${hoveredCell.x}]` : `(${hoveredCell.x}, ${hoveredCell.y})` };
    if (cell.entity?.kind === "rock") return { text: "Tảng đá (chặn)", coord: world.height === 1 ? `[${hoveredCell.x}]` : `(${hoveredCell.x}, ${hoveredCell.y})` };
    return null;
  }, [hoveredCell, world, theme.species]);

  return (
    <div
      ref={wrapRef}
      data-project-stage
      data-perf={perfMode}
      data-paused={paused}
      className={cn(
        "proj-stage-shell flex h-full w-full items-center justify-center transition-[padding] duration-300",
        className,
      )}
      style={{
        backgroundColor: theme.bgDay,
        paddingLeft: effectiveInset,
      }}
    >
      {/* Full-screen swappable Day / Night / Warm painted backdrop */}
      <img src={theme.backdropDay} alt="" decoding="async" draggable={false} className="proj-backdrop proj-backdrop-day" />
      <img src={theme.backdropNight} alt="" decoding="async" draggable={false} className="proj-backdrop proj-backdrop-night" />
      <div aria-hidden="true" className="proj-sunbeams" />
      <div aria-hidden="true" className="proj-stage-vignette" />

      {/* Outer decorative painted props (basket bottom-left shifts right when drawer opens; lantern bottom-right) */}
      {theme.iconSprites.basket && (
        <img
          src={theme.iconSprites.basket}
          alt=""
          aria-hidden="true"
          decoding="async"
          draggable={false}
          className="pointer-events-none absolute bottom-5 z-[4] hidden w-16 select-none drop-shadow-lg transition-[left] duration-300 md:block lg:w-20"
          style={{ left: effectiveInset + 20 }}
        />
      )}
      {theme.iconSprites.lantern && (
        <img
          src={theme.iconSprites.lantern}
          alt=""
          aria-hidden="true"
          decoding="async"
          draggable={false}
          className="pointer-events-none absolute bottom-5 right-5 z-[4] hidden w-12 select-none drop-shadow-lg md:block lg:w-14"
        />
      )}

      {/* Ambient drifting pollen / fireflies */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-[4] overflow-hidden">
        {AMBIENT_MOTES.map((m, i) => (
          <span
            key={i}
            className="proj-mote"
            style={{ left: `${m.x}%`, top: `${m.y}%`, width: m.s, height: m.s, animationDelay: m.d, animationDuration: m.dur }}
          />
        ))}
      </div>

      {/* Watching classmate replay banner */}
      {watchingLabel && (
        <div
          className="pointer-events-auto absolute top-16 z-[34] flex items-center gap-2 rounded-full border-2 border-sky-300/70 bg-slate-950/90 px-3.5 py-1.5 text-xs font-bold text-sky-100 shadow-xl"
          style={{ left: `calc(50% + ${effectiveInset / 2}px)`, transform: "translateX(-50%)" }}
        >
          <Sparkles className="size-3.5 text-sky-300" aria-hidden="true" />
          <span>Replay: {watchingLabel}</span>
          {onExitWatch && (
            <button
              type="button"
              onClick={onExitWatch}
              className="rounded-full bg-sky-400 px-2.5 py-0.5 text-[11px] font-extrabold text-slate-950 hover:bg-sky-300"
            >
              Chơi tiếp
            </button>
          )}
        </div>
      )}

      {/* Overcooked-style order tickets for Prefix Sum stage */}
      {hasTickets && orderTickets && (
        <div
          className="pointer-events-none absolute top-16 z-[26] flex flex-wrap items-center justify-center gap-2 px-4 transition-[left] duration-300"
          style={{ left: effectiveInset, right: 0 }}
        >
          {orderTickets.map((tk) => (
            <button
              key={tk.id}
              type="button"
              onClick={() => onOrderClick?.(tk)}
              className={cn(
                "pointer-events-auto flex items-center gap-2 rounded-xl border-2 px-3 py-1.5 text-xs font-extrabold shadow-lg transition-transform hover:-translate-y-0.5 active:scale-95",
                tk.solved
                  ? "border-emerald-300 bg-emerald-600/95 text-white"
                  : "border-amber-200 bg-[#fffbeb]/95 text-amber-950",
              )}
            >
              {theme.iconSprites.basket && <img src={theme.iconSprites.basket} alt="" className="size-5 object-contain" />}
              <span className="tabular-nums">[{tk.l}..{tk.r}]</span>
              <span
                className={cn(
                  "rounded-md px-1.5 py-0.5 font-mono text-[11px] font-black tabular-nums",
                  tk.solved ? "bg-white/25 text-white" : "bg-amber-200/80 text-amber-900",
                )}
              >
                {tk.solved ? `✓ ${tk.answer}` : "?"}
              </span>
            </button>
          ))}
        </div>
      )}

      {/* Centered interactive coordinate-labeled board */}
      <div
        ref={boardRef}
        className="relative z-[10] flex flex-col items-center"
        style={{ marginBottom: world.display?.showCollection ? 28 : 8 }}
      >
        {/* Combo badge floating above board */}
        {combo >= 2 && (
          <div
            key={combo}
            className="proj-combo-pop pointer-events-none absolute -top-11 right-0 z-[32] inline-flex items-center gap-1 rounded-full border-2 border-amber-200 bg-gradient-to-r from-orange-500 to-rose-500 px-3 py-0.5 text-sm font-black italic tracking-wide text-white shadow-lg"
          >
            <Flame className="size-4 fill-amber-200 text-amber-200" aria-hidden="true" />
            COMBO ×{combo}!
          </div>
        )}

        {/* Column indices (0..W-1) */}
        {world.display?.showCoords && (
          <div
            className="mb-1.5 flex items-center"
            style={{ width: gridW, gap, marginLeft: world.height > 1 ? 24 : 0 }}
          >
            {Array.from({ length: world.width }, (_, cx) => (
              <span
                key={cx}
                className="text-center text-xs font-black tabular-nums text-amber-50 drop-shadow-[0_2px_3px_rgba(0,0,0,0.9)]"
                style={{ width: tileSize }}
              >
                {cx}
              </span>
            ))}
          </div>
        )}

        <div className="relative flex items-start">
          {/* Row indices when 2D */}
          {world.display?.showCoords && world.height > 1 && (
            <div className="mr-2 flex w-4 flex-col items-center" style={{ height: gridH, gap }}>
              {Array.from({ length: world.height }, (_, cy) => (
                <span
                  key={cy}
                  className="flex items-center justify-center text-xs font-black tabular-nums text-amber-50 drop-shadow-[0_2px_3px_rgba(0,0,0,0.9)]"
                  style={{ height: tileSize }}
                >
                  {cy}
                </span>
              ))}
            </div>
          )}

          {/* Cozy wooden-rimmed garden frame */}
          <div className="relative rounded-2xl border-[3px] border-[#3b230f]/75 bg-[#261709]/30 p-2 shadow-[0_18px_45px_rgba(0,0,0,0.42)] dark:border-amber-200/25 dark:bg-slate-950/40">
            <div className="relative" style={{ width: gridW, height: gridH }}>
              {/* Tile grid */}
              <div
                className="grid"
                style={{
                  gridTemplateColumns: `repeat(${world.width}, ${tileSize}px)`,
                  gridTemplateRows: `repeat(${world.height}, ${tileSize}px)`,
                  gap,
                }}
              >
                {world.cells.map((row, cy) =>
                  row.map((cell, cx) => {
                    const key = `${cx},${cy}`;
                    const terrainSrc = theme.terrainSprites[cell.terrain] ?? theme.terrainSprites.soil;
                    const live = cell.entity?.kind === "crop" && typeof nowMs === "number" ? computeLiveCropState(cell.entity, nowMs) : null;
                    const isLiveGrowing = Boolean(live?.isGrowing);
                    const speciesMeta = cell.entity?.kind === "crop" ? theme.species[cell.entity.variant] : null;
                    const growth = isLiveGrowing && live && speciesMeta ? resolveCropGrowthSprite(theme, cell.entity!.variant, live.progress) : null;
                    const entityArt = cell.entity
                      ? growth ?? theme.resolveEntitySprite(cell.entity)
                      : null;
                    const cropStageNum = growth
                      ? growth.stageIdx + 1
                      : cell.entity?.kind === "crop" && cell.entity.state === "ripe"
                        ? 4
                        : undefined;
                    const flagSrc = cell.tag ? theme.flagSprites[cell.tag] ?? theme.flagSprites.gold : null;
                    const isHighlighted = highlightSet.has(key);
                    const isRipeCrop = !isLiveGrowing && cell.entity?.kind === "crop" && cell.entity.state === "ripe";
                    const showVal = !isLiveGrowing && world.display?.showValues && cell.entity?.kind === "crop" && cell.entity.value > 0;
                    const showSp = !isLiveGrowing && world.display?.showSpecies && cell.entity?.kind === "crop" && cell.entity.variant > 0;
                    const isActorHere = world.actor.x === cx && world.actor.y === cy;

                    return (
                      <div
                        key={key}
                        data-grid-cell={`${cx}-${cy}`}
                        onMouseEnter={() => setHoveredCell({ x: cx, y: cy })}
                        onMouseLeave={() => setHoveredCell((cur) => (cur?.x === cx && cur?.y === cy ? null : cur))}
                        onPointerDown={(e) => {
                          if (!interactive || e.button !== 0) return;
                          if (dragSelectRange) {
                            dragStartRef.current = { x: cx, y: cy };
                            dragCurRef.current = cx;
                            onRangeDragChange?.([cx, cx], cy);
                          }
                        }}
                        onPointerEnter={() => {
                          if (!interactive || !dragSelectRange || !dragStartRef.current) return;
                          if (cy !== dragStartRef.current.y) return;
                          if (dragCurRef.current !== cx) {
                            dragCurRef.current = cx;
                            const lo = Math.min(dragStartRef.current.x, cx);
                            const hi = Math.max(dragStartRef.current.x, cx);
                            onRangeDragChange?.([lo, hi], cy);
                          }
                        }}
                        onClick={() => {
                          if (!interactive || dragSelectRange) return;
                          onTileClick?.(cx, cy);
                        }}
                        onContextMenu={(e) => {
                          if (!interactive) return;
                          e.preventDefault();
                          onTileRightClick?.(cx, cy);
                        }}
                        className={cn(
                          "relative flex items-center justify-center rounded-xl",
                          interactive && !cell.blocked && "proj-tile-interactive",
                          interactive && cell.blocked && "proj-tile-blocked",
                          isHighlighted && "z-[12]",
                          isActorHere && "ring-2 ring-amber-200/80 ring-offset-1 ring-offset-transparent",
                        )}
                        style={{ width: tileSize, height: tileSize }}
                      >
                        <img
                          src={terrainSrc}
                          alt=""
                          decoding="async"
                          draggable={false}
                          className="proj-tile-img pointer-events-none absolute inset-0 size-full select-none object-contain drop-shadow-[0_3px_4px_rgba(0,0,0,0.32)]"
                        />

                        {entityArt && (
                          <img
                            key={cropStageNum ? `s${cropStageNum}` : undefined}
                            data-crop-stage={cropStageNum}
                            src={entityArt.src}
                            alt=""
                            decoding="async"
                            draggable={false}
                            className={cn(
                              "proj-entity-img pointer-events-none relative z-[5] select-none object-contain drop-shadow-[0_4px_4px_rgba(0,0,0,0.38)]",
                              isLiveGrowing && perfMode === "rich" && !paused && "proj-stage-grow",
                              isRipeCrop && "proj-crop-ripe",
                            )}
                            style={{
                              width: `${Math.round((entityArt.scale ?? 0.84) * 100)}%`,
                              height: `${Math.round((entityArt.scale ?? 0.84) * 100)}%`,
                              marginTop: entityArt.offsetY ?? -10,
                              filter: isLiveGrowing && live && !live.watered ? "saturate(0.84) brightness(0.95)" : undefined,
                            }}
                          />
                        )}

                        {flagSrc && (
                          <img
                            src={flagSrc}
                            alt="Cờ đánh dấu"
                            decoding="async"
                            draggable={false}
                            className="proj-flag-img proj-pop-in pointer-events-none absolute -right-1.5 -top-3 z-[18] select-none object-contain drop-shadow-md"
                            style={{ width: Math.max(22, Math.round(tileSize * 0.38)), height: Math.max(22, Math.round(tileSize * 0.38)) }}
                          />
                        )}

                        {showSp && (
                          <span
                            className="pointer-events-none absolute left-1 top-1 z-[16] rounded-md px-1 py-px text-[10px] font-black leading-none text-white shadow"
                            style={{ backgroundColor: speciesMeta?.chipColor ?? "#475569" }}
                          >
                            #{cell.entity!.variant}
                          </span>
                        )}

                        {showVal && (
                          <span
                            className={cn(
                              "pointer-events-none absolute bottom-1 right-1 z-[16] rounded-md border border-[#2d1b0e]/80 px-1.5 py-0.5 text-[11px] font-black leading-none tabular-nums shadow",
                              cell.entity!.state === "dry"
                                ? "bg-sky-100 text-sky-900"
                                : "bg-[#fef3c7] text-[#451a03]",
                            )}
                          >
                            {cell.entity!.value}
                          </span>
                        )}

                        {isLiveGrowing && live && (
                          <>
                            <div className="pointer-events-none absolute bottom-0.5 left-1/2 z-[16] flex min-w-[44px] -translate-x-1/2 flex-col items-center rounded-md border border-[#3f2818] bg-[#1e1b16]/90 px-1 py-px shadow-sm">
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
                            {!live.watered ? (
                              <span className="pointer-events-none absolute right-0.5 top-0.5 z-[16] animate-pulse rounded-full border border-sky-700 bg-sky-100 px-1 py-px text-[8px] font-black leading-none text-sky-900 shadow">
                                💧×2
                              </span>
                            ) : (
                              <span className="pointer-events-none absolute left-0.5 top-0.5 z-[16] rounded-full border border-sky-700 bg-sky-500 px-1 py-px text-[8px] font-black leading-none text-white shadow">
                                ×2
                              </span>
                            )}
                          </>
                        )}
                      </div>
                    );
                  }),
                )}
              </div>

              {/* Range highlight overlay */}
              {highlightBox && (
                <div
                  className={cn(
                    "proj-hl-ring pointer-events-none absolute z-[14] rounded-2xl border-[3.5px]",
                    highlightBox.color === "sky"
                      ? "border-sky-300 bg-sky-400/20 shadow-[0_0_22px_rgba(56,189,248,0.75)]"
                      : highlightBox.color === "emerald"
                        ? "border-emerald-300 bg-emerald-400/20 shadow-[0_0_22px_rgba(52,211,153,0.75)]"
                        : "border-amber-300 bg-amber-300/25 shadow-[0_0_24px_rgba(251,191,36,0.85)]",
                  )}
                  style={{
                    left: highlightBox.left,
                    top: highlightBox.top,
                    width: highlightBox.width,
                    height: highlightBox.height,
                  }}
                >
                  {highlightBox.label && (
                    <span
                      className={cn(
                        "absolute -bottom-8 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-lg border border-white/40 px-2.5 py-0.5 text-xs font-black text-white shadow-lg",
                        highlightBox.color === "sky"
                          ? "bg-sky-600"
                          : highlightBox.color === "emerald"
                            ? "bg-emerald-600"
                            : "bg-amber-600",
                      )}
                    >
                      {highlightBox.label}
                    </span>
                  )}
                </div>
              )}

              {/* Dust puffs under feet */}
              {perfMode === "rich" &&
                dustList.map((d) => (
                  <span
                    key={d.id}
                    className="proj-dust-puff"
                    style={{
                      left: d.x * (tileSize + gap) + tileSize / 2,
                      top: d.y * (tileSize + gap) + tileSize * 0.68,
                    }}
                  />
                ))}

              {/* Radial sparkle / water splash bursts */}
              {perfMode === "rich" &&
                bursts.map((b) => (
                  <span key={b.id} className="pointer-events-none">
                    {BURST_ANGLES.map(([bx, by], idx) => (
                      <span
                        key={idx}
                        className="proj-burst-dot"
                        style={
                          {
                            left: b.x * (tileSize + gap) + tileSize / 2,
                            top: b.y * (tileSize + gap) + tileSize / 2,
                            backgroundColor: b.color,
                            "--bx": `${bx}px`,
                            "--by": `${by}px`,
                          } as CSSProperties
                        }
                      />
                    ))}
                  </span>
                ))}

              {/* Flying harvested crop sprites arcing toward top-left score/basket */}
              {perfMode === "rich" &&
                flyItems.map((fi) => (
                  <img
                    key={fi.id}
                    src={fi.sprite}
                    alt=""
                    aria-hidden="true"
                    className="proj-fly-item"
                    style={
                      {
                        left: fi.x * (tileSize + gap) + tileSize / 2,
                        top: fi.y * (tileSize + gap) + tileSize / 2,
                        "--fx": `${-(fi.x * (tileSize + gap) + 120)}px`,
                        "--fy": `${Math.max(-220, gridH - fi.y * (tileSize + gap) + 40)}px`,
                      } as CSSProperties
                    }
                  />
                ))}

              {/* Single stable Actor (never remounted on hop!) */}
              <div
                className="proj-actor-layer"
                data-fast={fastMotion}
                data-teleport={actorTeleport}
                style={{ transform: `translate3d(${actorLeft}px, ${actorTop}px, 0)` }}
              >
                <div className="relative -translate-x-1/2 -translate-y-[56%]">
                  <span
                    aria-hidden="true"
                    className="absolute -bottom-1 left-1/2 h-3 w-10 -translate-x-1/2 rounded-full bg-black/40 blur-[2px]"
                  />
                  <div ref={hopRef} className="inline-flex items-end justify-center">
                    {mascotId ? (
                      <MochiMascot
                        skin={mascotId}
                        expr={actorExpr}
                        dir={facing}
                        inline
                        size={actorSize}
                        animated={perfMode === "rich" && !paused}
                        blinking={perfMode === "rich" && !paused}
                      />
                    ) : (
                      <SproutActor name={actorName} avatarUrl={actorAvatarUrl} size={Math.round(actorSize * 0.8)} />
                    )}
                  </div>

                  {speech && (
                    <div
                      className={cn(
                        "proj-pop-in absolute bottom-full mb-2 max-w-[200px] truncate rounded-xl border-2 px-2.5 py-1 text-xs font-extrabold shadow-lg",
                        world.actor.x >= world.width - 2 && world.width >= 4
                          ? "right-0 translate-x-2"
                          : world.actor.x <= 1 && world.width >= 4
                            ? "left-0 -translate-x-2"
                            : "left-1/2 -translate-x-1/2",
                        speech.tone === "happy"
                          ? "border-amber-400 bg-amber-50 text-amber-950"
                          : speech.tone === "warn"
                            ? "border-rose-400 bg-rose-50 text-rose-950"
                            : "border-[#2d1b0e]/25 bg-white text-slate-900",
                      )}
                    >
                      {speech.text}
                    </div>
                  )}
                </div>
              </div>

              {/* Floating FX badges */}
              {fxList.map((fx) =>
                fx.text ? (
                  <span
                    key={fx.id}
                    className={cn(
                      "proj-fx-pill rounded-full border-2 px-2.5 py-0.5 text-xs font-black shadow-lg",
                      fx.kind === "warn"
                        ? "border-rose-200 bg-rose-600 text-white"
                        : fx.kind === "splash"
                          ? "border-sky-100 bg-sky-500 text-white"
                          : fx.kind === "confetti"
                            ? "border-amber-100 bg-gradient-to-r from-amber-500 to-orange-500 text-white"
                            : "border-amber-100 bg-amber-400 text-amber-950",
                    )}
                    style={{
                      left: fx.x * (tileSize + gap) + tileSize / 2 + (speech ? 22 : 0),
                      top: fx.y * (tileSize + gap) + tileSize * (speech ? 0.55 : 0.22),
                    }}
                  >
                    {fx.text}
                  </span>
                ) : null,
              )}
            </div>
          </div>
        </div>

        {/* Tiny floating hover tile inspector pill (only when hovering a non-empty tile) */}
        <div className="mt-2.5 h-6">
          {hoveredInfo && (
            <div className="proj-hud-pill inline-flex items-center gap-1.5 rounded-full px-3 py-0.5 text-[11px] font-bold">
              <span className="font-mono text-amber-300">{hoveredInfo.coord}</span>
              <span>{hoveredInfo.text}</span>
            </div>
          )}
        </div>
      </div>

      {/* Interactive collection / species rack (above the bottom hotbar) */}
      {world.display?.showCollection && collectionTypes.length > 0 && (
        <div
          className={cn(
            "pointer-events-auto absolute bottom-20 z-[26] flex items-center gap-1.5 rounded-2xl border-2 px-3 py-1.5 shadow-xl transition-[left] duration-300",
            hasFullCollection
              ? "border-amber-300 bg-amber-500/95 text-amber-950"
              : "proj-hud-pill",
          )}
          style={{ left: `calc(50% + ${effectiveInset / 2}px)`, transform: "translateX(-50%)" }}
        >
          {collectionTypes.map((tid) => {
            const sp = theme.species[tid];
            if (!sp) return null;
            const got = world.collectedTypes.includes(tid);
            return (
              <button
                key={tid}
                type="button"
                title={`#${tid} ${sp.name}${got ? " (đã có)" : ""}`}
                onClick={() => onSpeciesClick?.(tid)}
                className={cn(
                  "relative inline-flex size-9 items-center justify-center rounded-xl border-2 transition-transform hover:scale-105",
                  got
                    ? "border-emerald-300 bg-emerald-500/30 shadow"
                    : "border-white/20 bg-black/30 opacity-55 grayscale",
                )}
              >
                <img src={sp.sprite} alt={sp.name} className="size-7 object-contain" />
                <span className="absolute -bottom-1 -right-1 rounded bg-slate-950/90 px-1 text-[9px] font-black leading-none text-white">
                  {tid}
                </span>
                {got && (
                  <Check className="absolute -left-1 -top-1 size-3.5 rounded-full bg-emerald-500 p-0.5 text-white" aria-hidden="true" />
                )}
              </button>
            );
          })}
          <span className="ml-1 text-xs font-black tabular-nums">
            {world.collectedTypes.filter((t) => collectionTypes.includes(t)).length}/{collectionTypes.length}
          </span>
        </div>
      )}
    </div>
  );
});
