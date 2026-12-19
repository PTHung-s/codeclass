import {
  MochiActor,
  applyInsideDomPose,
  clearFloatingBubbles,
  clearInsideDomOverrides,
  easeInOut,
  easeOut,
  easeOutBack,
  jumpArc,
  nextFrame,
  nudgeProgressBar,
  pressElement,
  spawnBolt,
  spawnCrumbs,
  spawnDust,
  spawnFloatingBubble,
  spawnFlyingEmoji,
  spawnFlyingStar,
  spawnHearts,
  spawnLinePing,
  spawnMusicNote,
  spawnRing,
  spawnSparkles,
  spawnSteamWisp,
  spawnSweat,
  spawnWallPuff,
  spawnZzz,
  squashActor,
  tweenActor,
  tweenDom,
  waitMs,
  type AnchorRect,
  type FrameMoveId,
  type FramePose,
  type SocialSceneId,
  type WebMoveId,
} from "./actorEngine";
import { normalizeMascotId, type MochiExpr } from "./catalog";
import type { SnackId } from "./extras";
import {
  discoverSurfaces,
  findWideMeetupSpot,
  getAnchorRect,
  getChatAvoidRightPx,
  getLayoutRails,
  getSafeFloorBounds,
  pickRandom,
  type PageSurface,
} from "./surfaces";
import { getClimbTopMargin, getWallContactOffset, planRoute, type PlanRouteOptions } from "./pathfinder";
import { findCodeLineAnchor, findTextTargetElement } from "./pageContext";
import { classifyViewportZone, type SpatialZone } from "./brain";

export type PresenceState = "inside" | "outside" | "sill";

export interface DirectorCtx {
  actorLayer: HTMLElement;
  fxLayer: HTMLElement;
  primary: MochiActor;
  getAnchorEl: () => HTMLElement | null;
  hasCustomRim: () => boolean;
  setFramePose: (pose: FramePose | null) => void;
  setPresence: (state: PresenceState) => void;
  getPresence: () => PresenceState;
  getCursor: () => { x: number; y: number } | null;
  isAlive: () => boolean;
  setVisitor: (actor: MochiActor | null) => void;
  startZzzLoop: (getPos: () => { x: number; y: number } | null) => void;
  stopZzzLoop: () => void;
}

export function getOutScale(): number {
  return window.innerWidth < 640 ? 0.62 : 0.78;
}

function insideBaseScale(size: number): number {
  return size <= 56 ? size * 0.0135 : size * 0.0102;
}

export function getRimExtra(r: AnchorRect, hasCustomRim: boolean): number {
  return hasCustomRim ? Math.max(8, Math.round(r.height * 0.24)) : 4;
}

export const ALL_WEB_MOVES: readonly WebMoveId[] = [
  "walk",
  "climb",
  "peek",
  "walk",
  "climb",
  "push",
  "hang",
  "code",
  "fly",
  "dance",
  "sit-rest",
];

/* ============================================================
   0. CALM LOCOMOTION & PATH-FOLLOWING (WALK -> CLIMB -> UMBRELLA)
   ============================================================ */

const WALK_SPEED = 78; // px/s
const WALK_SPEED_TIRED = 46; // px/s
const CLIMB_UP_SPEED = 62; // px/s
const CLIMB_DOWN_SPEED = 58; // px/s
const CLIMB_SLIDE_SPEED = 138; // px/s
const CLIMB_SPEED_TIRED = 38; // px/s
const STEP_SPEED = 102; // px/s (narrow gutter / corner pull-up only)
const UMBRELLA_SPEED = 148; // px/s
const UMBRELLA_SPEED_TIRED = 104; // px/s
const UMBRELLA_SPEED_BRISK = 215; // px/s (urgent retreat on blocking dialog)

async function walkSegment(
  actor: MochiActor,
  toX: number,
  toY: number,
  opts: { tired?: boolean; speed?: number } = {},
): Promise<boolean> {
  const tok = actor.token;
  const fx0 = actor.x;
  const fy0 = actor.y;
  const dx = toX - fx0;
  const dy = toY - fy0;
  const dist = Math.hypot(dx, dy);
  if (dist < 1.5) return true;
  if (Math.abs(dx) > 1.5) actor.dir = dx >= 0 ? 1 : -1;
  const tired = Boolean(opts.tired);
  const speed = opts.speed ?? (tired ? WALK_SPEED_TIRED : WALK_SPEED);
  const ms = Math.max(150, Math.round((dist / speed) * 1000));
  const stride = tired ? 24 : 28;
  const bobAmp = tired ? 1.8 : 2.8;
  const lean = actor.dir * (tired ? 4.2 : 2.0);
  const swayAmp = tired ? 2.6 : 2.2;

  actor.setGround(true);
  actor.setGait("walk");
  actor.setExpr(tired ? "tired" : "idle");
  actor.sync();

  const ok = await tweenActor(
    actor,
    ms,
    (t) => {
      const traveled = dist * t;
      const phase = (traveled / stride) * Math.PI;
      const fade = Math.min(1, t * 8, (1 - t) * 8);
      actor.x = fx0 + dx * t;
      actor.y = fy0 + dy * t - Math.abs(Math.sin(phase)) * bobAmp * fade;
      actor.rot = (lean + Math.sin(phase * 2) * swayAmp) * fade;
      if (tired) {
        actor.sx = 1.03;
        actor.sy = 0.96;
      }
    },
    tok,
  );
  if (actor.token !== tok) return false;
  actor.setGait(null);
  actor.x = toX;
  actor.y = toY;
  actor.rot = 0;
  actor.sx = 1;
  actor.sy = 1;
  actor.sync();
  return ok;
}

function easeSlide(t: number): number {
  if (t < 0.22) {
    const u = t / 0.22;
    return 0.14 * u * u;
  }
  if (t < 0.8) {
    const u = (t - 0.22) / 0.58;
    return 0.14 + 0.72 * u;
  }
  const u = (t - 0.8) / 0.2;
  return 0.86 + 0.14 * (1 - (1 - u) * (1 - u));
}

async function climbSegment(
  actor: MochiActor,
  toX: number,
  toY: number,
  wallSide: "left" | "right",
  opts: { tired?: boolean; brisk?: boolean; fx?: HTMLElement | null; allowSlide?: boolean } = {},
): Promise<boolean> {
  const tok = actor.token;
  const alive = () => actor.token === tok;
  const fx0 = actor.x;
  const fy0 = actor.y;
  const dx = toX - fx0;
  const dy = toY - fy0;
  const dist = Math.hypot(dx, dy);
  if (dist < 1.5) return true;
  const tired = Boolean(opts.tired);
  const brisk = Boolean(opts.brisk);
  const goingUp = dy < 0;
  const wallDir: 1 | -1 = wallSide === "left" ? -1 : 1;
  const awayDir: 1 | -1 = wallSide === "left" ? 1 : -1;
  const wallX = toX + wallDir * getWallContactOffset(actor.scale);
  const isSlide = !goingUp && !tired && (opts.allowSlide ?? true) && dist >= 85;

  actor.setGround(false);
  actor.anchoredEl = null;
  actor.dir = wallDir;
  actor.setExpr("climb");

  if (isSlide) {
    actor.setGait("climb-hold");
    actor.setLook(1.2, 2.4);
    actor.rot = wallDir * -2.5;
    actor.sync();
    if (!brisk && !(await waitMs(85, alive))) return false;

    const speed = brisk ? CLIMB_SLIDE_SPEED * 1.32 : CLIMB_SLIDE_SPEED;
    const ms = Math.max(260, Math.round((dist / speed) * 1000));
    actor.setGait("climb-slide");
    actor.sync();

    let nextPuffDist = 36;
    const ok = await tweenActor(
      actor,
      ms,
      (t) => {
        const p = easeSlide(t);
        const fade = Math.min(1, t * 9, (1 - t) * 7);
        actor.x = fx0 + dx * p - wallDir * 1.2 * fade;
        actor.y = fy0 + dy * p;
        actor.rot = wallDir * (-7.2 + (t > 0.78 ? ((t - 0.78) / 0.22) * 4.5 : 0)) * fade;
        const sy = 1 + 0.055 * fade;
        actor.sy = sy;
        actor.sx = 1 / Math.sqrt(sy);
        if (opts.fx && dist * p >= nextPuffDist && t < 0.88) {
          nextPuffDist += 68;
          spawnWallPuff(opts.fx, wallX, actor.y - 34 * actor.scale, awayDir);
        }
      },
      tok,
    );
    if (!alive()) return false;
    actor.x = toX;
    actor.y = toY;
    actor.rot = 0;
    actor.sx = 1;
    actor.sy = 1;
    actor.setGait("climb-hold");
    actor.setLook(null, null);
    actor.sync();
    if (opts.fx) spawnWallPuff(opts.fx, wallX, actor.y - 22 * actor.scale, awayDir);
    await squashActor(actor, 0.1);
    return ok && alive();
  }

  const baseSpeed = tired ? CLIMB_SPEED_TIRED : goingUp ? CLIMB_UP_SPEED : CLIMB_DOWN_SPEED;
  const speed = brisk && !tired ? baseSpeed * 1.32 : baseSpeed;
  const stridePx = tired ? 16 : 20;
  const strokes = Math.max(1, Math.round(dist / stridePx));
  const ms = Math.max(220, Math.round((dist / speed) * 1000));
  const strokeMs = Math.max(190, Math.round(ms / strokes));

  actor.setGait(goingUp ? "climb-up" : "climb-down", strokeMs);
  // Positive --look-x faces the actor's facing direction (toward the wall) because .mochi-shade-wrap applies scaleX(--dir)
  actor.setLook(1.6, goingUp ? -2.0 : 2.2);
  actor.sync();

  let lastPuffStroke = -1;
  const ok = await tweenActor(
    actor,
    ms,
    (t) => {
      const u = t * strokes;
      const k = Math.min(strokes - 1, Math.floor(u));
      const f = t >= 1 ? 1 : u - k;
      const sideSign = k % 2 === 0 ? 1 : -1;
      const fade = Math.min(1, t * 7, (1 - t) * 7);

      // Reach/grab -> crisp pull heave cadence (avoids flat elevator-like vertical sliding)
      let easedF: number;
      let heave = 0;
      let stretch = 0;
      if (goingUp) {
        if (f < 0.26) {
          const r = f / 0.26;
          easedF = 0.12 * r;
          stretch = Math.sin(r * Math.PI * 0.5) * 0.055;
        } else {
          const h = (f - 0.26) / 0.74;
          easedF = 0.12 + 0.88 * easeOut(h);
          heave = Math.sin(h * Math.PI);
          stretch = -heave * 0.05;
        }
      } else {
        if (f < 0.28) {
          const r = f / 0.28;
          easedF = 0.14 * r;
          stretch = 0.03 * r;
        } else {
          const h = (f - 0.28) / 0.72;
          easedF = 0.14 + 0.86 * easeInOut(h);
          heave = Math.sin(h * Math.PI) * 0.7;
          stretch = -heave * 0.035;
        }
      }

      const prog = (k + easedF) / strokes;
      const baseTilt = goingUp ? 4.4 : -1.8;
      actor.x = fx0 + dx * prog + wallDir * (heave * 2.1 - stretch * 10) * fade;
      actor.y = fy0 + dy * prog;
      actor.rot = (wallDir * (baseTilt + heave * 2.4) + sideSign * (1.8 * heave)) * fade;
      const sy = 1 + stretch * fade;
      actor.sy = sy;
      actor.sx = 1 / Math.sqrt(sy);

      if (opts.fx && goingUp && !tired && k > 0 && k % 3 === 0 && k !== lastPuffStroke && f >= 0.34) {
        lastPuffStroke = k;
        spawnWallPuff(opts.fx, wallX, actor.y - (sideSign > 0 ? 38 : 26) * actor.scale, awayDir);
      }
    },
    tok,
  );
  if (!alive()) return false;
  actor.x = toX;
  actor.y = toY;
  actor.rot = 0;
  actor.sx = 1;
  actor.sy = 1;
  actor.setGait("climb-hold");
  actor.setLook(null, null);
  actor.sync();
  return ok;
}

/**
 * Physical corner transition between a vertical wall and the horizontal ledge directly above it:
 *   - "up" (mantle-up): hooks corner -> heaves upward -> rolls cleanly onto the ledge with landing dust.
 *   - "down" (drop-in): peeks over the edge -> turns & lowers onto the real wall below the corner.
 */
async function mantleSegment(
  actor: MochiActor,
  toX: number,
  toY: number,
  wallSide: "left" | "right",
  direction: "up" | "down",
  opts: { fx?: HTMLElement | null; brisk?: boolean; tired?: boolean } = {},
): Promise<boolean> {
  const tok = actor.token;
  const alive = () => actor.token === tok;
  const fx0 = actor.x;
  const fy0 = actor.y;
  const dx = toX - fx0;
  const dy = toY - fy0;
  const wallDir: 1 | -1 = wallSide === "left" ? -1 : 1;
  const brisk = Boolean(opts.brisk);
  const tired = Boolean(opts.tired);
  const pace = tired ? 1.25 : brisk ? 0.72 : 1;

  actor.anchoredEl = null;

  if (direction === "up") {
    actor.dir = wallDir;
    actor.setGround(false);
    actor.setExpr("climb");
    actor.setGait("climb-hold");
    actor.setLook(1.2, -2.2);
    actor.sync();
    if (!(await waitMs(Math.round(110 * pace), alive))) return false;

    // 1. Heave vertically up while staying near the wall edge
    const midX = fx0 + dx * 0.24;
    const midY = toY + 3;
    const ok1 = await tweenActor(
      actor,
      Math.round(205 * pace),
      (t) => {
        const e = easeOut(t);
        actor.x = fx0 + (midX - fx0) * e;
        actor.y = fy0 + (midY - fy0) * e;
        actor.rot = wallDir * (4 + 6.5 * e);
        const sy = 1 + 0.1 * Math.sin(t * Math.PI);
        actor.sy = sy;
        actor.sx = 1 / Math.sqrt(sy);
      },
      tok,
    );
    if (!ok1 || !alive()) return false;

    // 2. Vault & roll cleanly onto the top ledge
    const ok2 = await tweenActor(
      actor,
      Math.round(220 * pace),
      (t) => {
        const e = easeInOut(t);
        actor.x = midX + (toX - midX) * e;
        actor.y = midY + (toY - midY) * e - Math.sin(t * Math.PI) * 5.5;
        actor.rot = wallDir * (10.5 * (1 - e));
        actor.sx = 1 + 0.06 * Math.sin(t * Math.PI);
        actor.sy = 1 - 0.06 * Math.sin(t * Math.PI);
      },
      tok,
    );
    if (!ok2 || !alive()) return false;

    actor.x = toX;
    actor.y = toY;
    actor.rot = 0;
    actor.sx = 1;
    actor.sy = 1;
    actor.setGait(null);
    actor.setLook(null, null);
    actor.setGround(true);
    actor.setExpr(tired ? "tired" : "idle");
    actor.sync();
    if (opts.fx) spawnDust(opts.fx, toX, toY);
    await squashActor(actor, 0.13);
    return alive();
  }

  // "down" (drop-in): peek briefly down over the edge, then turn to grip the wall and lower feet cleanly
  actor.dir = (-wallDir) as 1 | -1;
  actor.setGait(null);
  actor.setLook(1.6, 2.3);
  actor.rot = (-wallDir) * 5.5;
  actor.sync();
  if (!(await waitMs(Math.round(140 * pace), alive))) return false;

  actor.dir = wallDir;
  actor.setGround(false);
  actor.setExpr("climb");
  actor.setGait("climb-hold");
  actor.setLook(1.4, 2.0);
  actor.sync();

  const ok = await tweenActor(
    actor,
    Math.round(280 * pace),
    (t) => {
      const ex = easeOut(t);
      const ey = easeInOut(t);
      actor.x = fx0 + dx * ex;
      actor.y = fy0 + dy * ey - Math.sin(t * Math.PI) * 3;
      actor.rot = wallDir * (-6.5 + 9 * ey);
      const sy = 1 + 0.045 * Math.sin(t * Math.PI);
      actor.sy = sy;
      actor.sx = 1 / Math.sqrt(sy);
    },
    tok,
  );
  if (!alive()) return false;
  actor.x = toX;
  actor.y = toY;
  actor.rot = 0;
  actor.sx = 1;
  actor.sy = 1;
  actor.setLook(null, null);
  actor.sync();
  return ok;
}

/** Short graceful step across a narrow UI gutter or low curb (never clawing thin air in climb pose). */
async function stepSegment(
  actor: MochiActor,
  toX: number,
  toY: number,
  opts: { tired?: boolean; speed?: number } = {},
): Promise<boolean> {
  const tok = actor.token;
  const fx0 = actor.x;
  const fy0 = actor.y;
  const dx = toX - fx0;
  const dy = toY - fy0;
  const dist = Math.hypot(dx, dy);
  if (dist < 1.5) return true;
  if (Math.abs(dx) > 1.5) actor.dir = dx >= 0 ? 1 : -1;
  const tired = Boolean(opts.tired);
  const speed = opts.speed ?? (tired ? 68 : STEP_SPEED);
  const ms = Math.max(220, Math.min(480, Math.round((dist / speed) * 1000)));
  const lift = Math.min(8, Math.max(2.5, dist * 0.14));

  actor.setGait(null);
  actor.setGround(false);
  actor.anchoredEl = null;
  actor.setExpr(tired ? "tired" : "idle");
  actor.sync();

  const ok = await tweenActor(
    actor,
    ms,
    (t) => {
      const e = easeInOut(t);
      actor.x = fx0 + dx * e;
      actor.y = fy0 + dy * e - Math.sin(t * Math.PI) * lift;
      actor.rot = actor.dir * Math.sin(t * Math.PI) * 4.5;
    },
    tok,
  );
  if (actor.token !== tok) return false;
  actor.x = toX;
  actor.y = toY;
  actor.rot = 0;
  actor.sync();
  return ok;
}

/** Graceful mini-umbrella glide used when destinations are far, isolated, or hard to reach on foot. */
async function umbrellaGlide(
  actor: MochiActor,
  toX: number,
  toY: number,
  opts: { tired?: boolean; brisk?: boolean; fx?: HTMLElement | null; isAlive?: () => boolean } = {},
): Promise<boolean> {
  const tok = actor.token;
  const alive = () => actor.token === tok && (opts.isAlive ? opts.isAlive() : true);
  const fx0 = actor.x;
  const fy0 = actor.y;
  const dx = toX - fx0;
  const dy = toY - fy0;
  const dist = Math.hypot(dx, dy);
  if (dist < 2) return true;
  if (Math.abs(dx) > 2) actor.dir = dx >= 0 ? 1 : -1;

  const brisk = Boolean(opts.brisk);
  const tired = Boolean(opts.tired) && !brisk;
  actor.setGait(null);
  actor.setGround(false);
  actor.anchoredEl = null;
  actor.setClipBelowViewportY(null);
  actor.setExpr("fly");
  actor.sync();

  // Pop open umbrella & gentle lift anticipation
  const openMs = brisk ? 110 : 250;
  if (
    !(await tweenActor(
      actor,
      openMs,
      (t) => {
        const s = Math.sin(t * Math.PI);
        actor.sx = 1 - 0.08 * s;
        actor.sy = 1 + 0.08 * s;
        actor.rot = actor.dir * 3 * t;
      },
      tok,
    ))
  ) {
    return false;
  }

  const speed = brisk ? UMBRELLA_SPEED_BRISK : tired ? UMBRELLA_SPEED_TIRED : UMBRELLA_SPEED;
  const ms = Math.max(brisk ? 460 : 820, Math.min(brisk ? 1900 : 3800, Math.round((dist / speed) * 1000)));
  const arc = Math.min(54, Math.max(16, dist * 0.075));
  const waves = Math.max(2, Math.min(6, Math.round(ms / 620)));
  let droppedSweat = false;

  const ok = await tweenActor(
    actor,
    ms,
    (t) => {
      const e = easeInOut(t);
      const sway = Math.sin(t * Math.PI * waves) * Math.sin(t * Math.PI);
      actor.x = fx0 + dx * e;
      actor.y = fy0 + dy * e - Math.sin(t * Math.PI) * arc + sway * 7;
      actor.rot = actor.dir * 6 * (1 - 0.45 * t) + sway * 4.5;
      if (tired && !droppedSweat && opts.fx && t >= 0.48) {
        droppedSweat = true;
        spawnSweat(opts.fx, actor.x - 16 * actor.dir * actor.scale, actor.y - 42 * actor.scale);
      }
    },
    tok,
  );
  if (!ok || !alive()) return false;

  actor.x = toX;
  actor.y = toY;
  actor.rot = 0;
  actor.sx = 1;
  actor.sy = 1;
  actor.sync();
  if (opts.fx) spawnDust(opts.fx, toX, toY);
  await squashActor(actor, brisk ? 0.08 : 0.12, tok);
  if (!brisk && alive()) {
    await waitMs(140, alive);
  }
  return alive();
}

/**
 * Plans and executes a calm, physically grounded trip from the mascot's current spot to (toX, toY):
 * walks along horizontal ledges & climbs vertical walls when reachable, or glides by umbrella when far/isolated.
 * Never performs a frog-hop jump across space.
 */
async function navigateTo(
  ctx: DirectorCtx,
  toX: number,
  toY: number,
  opts: PlanRouteOptions & {
    surfaces?: PageSurface[];
    brisk?: boolean;
    endGround?: boolean;
    endExpr?: MochiExpr;
  } = {},
): Promise<"path" | "umbrella" | false> {
  const { primary, fxLayer, isAlive } = ctx;
  const tok = primary.token;
  const alive = () => isAlive() && primary.token === tok;
  const surfaces = opts.surfaces ?? discoverSurfaces(ctx.getCursor());
  const rails = getLayoutRails();
  const plan = planRoute({ x: primary.x, y: primary.y }, { x: toX, y: toY }, surfaces, rails, {
    prefer: opts.prefer ?? "auto",
    tired: opts.tired,
    scale: primary.scale,
  });

  if (plan.segments.length === 0) {
    primary.x = toX;
    primary.y = toY;
    if (opts.endGround !== undefined) primary.setGround(opts.endGround);
    if (opts.endExpr) primary.setExpr(opts.endExpr);
    primary.sync();
    return "path";
  }

  // Calm anticipation: turn & glance toward the first waypoint before moving
  const first = plan.segments[0];
  const dx0 = first.to.x - first.from.x;
  const dy0 = first.to.y - first.from.y;
  if (Math.abs(dx0) > 4) primary.dir = dx0 >= 0 ? 1 : -1;
  primary.setLook(Math.max(-2, Math.min(2, dx0 * 0.015)) * primary.dir, Math.max(-1.4, Math.min(1.4, dy0 * 0.012)));
  primary.sync();
  if (!opts.brisk && !(await waitMs(180, alive))) {
    primary.setLook(null, null);
    return false;
  }
  primary.setLook(null, null);

  let prevKind: string | null = null;
  let prevWasMantle = false;
  let tiredSweatDropped = false;
  let traveled = 0;

  for (const seg of plan.segments) {
    if (!alive()) return false;
    const isMantle = seg.kind === "step" && (seg.transition === "mantle-up" || seg.transition === "drop-in") && Boolean(seg.wallSide);
    // Brief breath when switching between walking and climbing (skipped when mantleSegment supplies its own beat)
    if (
      !opts.brisk &&
      !isMantle &&
      !prevWasMantle &&
      prevKind &&
      ((prevKind === "walk" && seg.kind === "climb") ||
        (prevKind === "climb" && seg.kind === "walk") ||
        (prevKind === "climb" && seg.kind === "step") ||
        (prevKind === "step" && seg.kind === "climb"))
    ) {
      if (!(await waitMs(130, alive))) return false;
    }

    let ok = false;
    if (seg.kind === "walk") {
      ok = await walkSegment(primary, seg.to.x, seg.to.y, {
        tired: opts.tired,
        speed: opts.brisk && !opts.tired ? WALK_SPEED * 1.32 : undefined,
      });
    } else if (seg.kind === "climb") {
      ok = await climbSegment(primary, seg.to.x, seg.to.y, seg.wallSide ?? (primary.dir === 1 ? "right" : "left"), {
        tired: opts.tired,
        brisk: opts.brisk,
        fx: fxLayer,
      });
    } else if (isMantle && seg.wallSide) {
      ok = await mantleSegment(
        primary,
        seg.to.x,
        seg.to.y,
        seg.wallSide,
        seg.transition === "mantle-up" ? "up" : "down",
        { fx: fxLayer, brisk: opts.brisk, tired: opts.tired },
      );
    } else if (seg.kind === "step") {
      ok = await stepSegment(primary, seg.to.x, seg.to.y, { tired: opts.tired });
    } else {
      ok = await umbrellaGlide(primary, seg.to.x, seg.to.y, {
        tired: opts.tired,
        brisk: opts.brisk,
        fx: fxLayer,
        isAlive: alive,
      });
    }
    if (!ok || !alive()) return false;

    traveled += seg.dist;
    if (opts.tired && !tiredSweatDropped && seg.kind !== "umbrella" && traveled >= 180) {
      tiredSweatDropped = true;
      spawnSweat(fxLayer, primary.x - 15 * primary.dir * primary.scale, primary.y - 42 * primary.scale);
    }
    prevKind = seg.kind;
    prevWasMantle = isMantle;
  }

  primary.setGait(null);
  primary.setLook(null, null);
  primary.rot = 0;
  primary.sx = 1;
  primary.sy = 1;
  if (opts.endGround !== undefined) primary.setGround(opts.endGround);
  if (opts.endExpr) primary.setExpr(opts.endExpr);
  primary.sync();
  return plan.mode;
}

/**
 * Picks a surface favoring destinations reachable via walk+climb (about 78% of the time when available),
 * so the mascot primarily strolls and climbs instead of taking the umbrella for every single trip.
 */
function pickPreferredSurface(
  actor: MochiActor,
  candidates: readonly PageSurface[],
  allSurfaces: readonly PageSurface[],
  pointOf: (s: PageSurface) => { x: number; y: number } = (s) => ({ x: s.cx, y: s.top }),
  prefer: "auto" | "ground" = "auto",
  preferredZone?: SpatialZone | null,
): PageSurface | null {
  if (!candidates.length) return null;
  if (!actor.visible) return pickRandom(candidates);
  const rails = getLayoutRails();
  const origin = { x: actor.x, y: actor.y };
  const sample = candidates.length <= 12 ? candidates : [...candidates].sort(() => Math.random() - 0.5).slice(0, 12);
  const reachable: PageSurface[] = [];
  const distant: PageSurface[] = [];
  for (const s of sample) {
    const pt = pointOf(s);
    const d = Math.hypot(pt.x - origin.x, pt.y - origin.y);
    if (d < 36 && candidates.length > 1) continue; // avoid picking the exact spot we're already standing on
    const plan = planRoute(origin, pt, allSurfaces, rails, { prefer, scale: actor.scale });
    if (plan.mode === "path") reachable.push(s);
    else distant.push(s);
  }
  const pickWithZone = (list: PageSurface[]): PageSurface | null => {
    if (!list.length) return null;
    if (preferredZone) {
      const vw = window.innerWidth || 1024;
      const vh = window.innerHeight || 720;
      const inZone = list.filter((s) => {
        const pt = pointOf(s);
        return classifyViewportZone(pt.x, pt.y, vw, vh) === preferredZone;
      });
      if (inZone.length && Math.random() < 0.62) return pickRandom(inZone);
    }
    return pickRandom(list);
  };
  if (reachable.length && (Math.random() < 0.78 || !distant.length)) {
    return pickWithZone(reachable);
  }
  if (distant.length) return pickWithZone(distant);
  return pickWithZone([...candidates]);
}

export const ALL_SOCIAL_SCENES: readonly SocialSceneId[] = [
  "greet",
  "highfive",
  "hug",
  "stack",
  "chase",
  "chat",
  "dance",
  "bump",
  "gift",
  "nap",
];

export const POKE_LINES = [
  "Hihi nhột quá!",
  "Cố lên nha!",
  "Chạm nhẹ thôi nè~",
  "Hôm nay làm bài gì?",
  "Đang cổ vũ cậu đó!",
  "Mochi ở đây với cậu!",
  "Kéo mình đi chơi đi~",
];

export const AC_LINES = [
  "AC rồi!!",
  "Quá đỉnh!!",
  "Full test luôn!",
  "Chuẩn không cần chỉnh!",
  "Đỉnh cao thuật toán!",
];

export const WA_LINES = [
  "Check test biên xem?",
  "Thử in log kiểm tra nhé!",
  "Gần đúng rồi đó!",
  "Bình tĩnh debug nào~",
];

const CHAT_SCRIPTS: ReadonlyArray<ReadonlyArray<readonly ["a" | "b", MochiExpr, string]>> = [
  [
    ["a", "talk", "Câu này dùng BFS hay DFS?"],
    ["b", "thinking", "Hmm... tìm đường ngắn nhất"],
    ["b", "talk", "Dùng BFS nhé!"],
    ["a", "excited", "À ha! Cảm ơn cậu!"],
  ],
  [
    ["a", "talk", "Code cậu chạy O(n²) à?"],
    ["b", "thinking", "Ừm hơi bị TLE..."],
    ["a", "talk", "Thử sắp xếp rồi 2 con trỏ!"],
    ["b", "excited", "AC rồi! Đỉnh quá!"],
  ],
  [
    ["a", "talk", "Hôm nay ôn gì thế?"],
    ["b", "happy", "Mình cày quy hoạch động!"],
    ["a", "thinking", "Trạng thái chuyển có khó không?"],
    ["b", "excited", "Viết bảng ra là dễ hiểu liền!"],
  ],
  [
    ["a", "surprised", "Ủa sao nộp bị WA test 1?"],
    ["b", "thinking", "Cậu kiểm tra tràn số int chưa?"],
    ["a", "talk", "Á! Quên đổi sang long long~"],
    ["b", "happy", "Lỗi kinh điển luôn, sửa mau!"],
  ],
  [
    ["b", "talk", "Cậu thích làm bài trên Code Lab không?"],
    ["a", "happy", "Thích chứ! Thử test tay siêu nhanh!"],
    ["b", "talk", "Lát mình rủ cậu debug chung nha~"],
    ["a", "love", "Chốt kèo luôn!"],
  ],
  [
    ["a", "thinking", "Nhớ lưu bài trước khi đổi tab nha..."],
    ["b", "happy", "Yên tâm, mình kiểm tra kỹ lắm!"],
    ["a", "talk", "Hôm nay giữ chuỗi streak không?"],
    ["b", "excited", "Tất nhiên rồi, không bỏ ngày nào!"],
  ],
  [
    ["b", "talk", "Đoạn vòng lặp này nhìn gọn ghê!"],
    ["a", "happy", "Hihi mình mới rút gọn lại đó~"],
    ["b", "thinking", "Cẩn thận thiếu dấu chấm phẩy nhé!"],
    ["a", "excited", "Chuẩn bài, kiểm tra lại liền!"],
  ],
];

/* ============================================================
   1. FIXED 2D AVATAR FRAME CHOREOGRAPHY (10 moves)
   ============================================================ */

export async function runFrameMove(
  ctx: DirectorCtx,
  id: FrameMoveId,
  opts: {
    bubble?: string;
    unreadCount?: number;
    targetX?: number;
    targetY?: number;
    exprAfter?: MochiExpr;
    silent?: boolean;
    tired?: boolean;
  } = {},
): Promise<boolean> {
  const { primary, fxLayer, isAlive } = ctx;
  ctx.stopZzzLoop();
  const anchorEl = ctx.getAnchorEl();
  const r = getAnchorRect(anchorEl);
  const outScale = getOutScale();
  primary.scale = outScale;

  if (id === "inside-sit") {
    primary.setVisible(false);
    primary.say("");
    clearInsideDomOverrides(anchorEl);
    ctx.setFramePose(null);
    ctx.setPresence("inside");
    return true;
  }

  if (id === "lurk-dark") {
    primary.setVisible(false);
    primary.say("");
    ctx.setPresence("inside");
    ctx.setFramePose({ occupied: true, expr: "peek", lurk: true, shade: 0.42, yRatio: 0.88, scaleMul: 1 });
    if (r && !opts.silent) {
      spawnFloatingBubble(fxLayer, r.cx, r.top, opts.bubble ?? "Chớp chớp...", 1700, {
        place: "below",
        belowY: r.bottom + getRimExtra(r, ctx.hasCustomRim()) + 10,
      });
    }
    return true;
  }

  if (id === "sleep-inside") {
    primary.setVisible(false);
    primary.say("");
    ctx.setPresence("inside");
    ctx.setFramePose({ occupied: true, expr: "sleep", lurk: false, shade: 0.94, yRatio: 0.9, scaleMul: 0.98 });
    ctx.startZzzLoop(() => {
      const rr = getAnchorRect(ctx.getAnchorEl());
      if (!rr) return null;
      return { x: rr.left + rr.width * 0.22 + (Math.random() - 0.5) * 8, y: rr.bottom + 4 };
    });
    return true;
  }

  if (id === "peek-bottom") {
    if (!r) return false;
    primary.setVisible(false);
    ctx.setPresence("inside");
    const base = insideBaseScale(r.width);
    ctx.setFramePose({
      occupied: true,
      expr: "peek",
      lurk: false,
      showPaws: true,
      shade: 0.92,
      yRatio: 1.48,
      scaleMul: 1.04,
    });
    await nextFrame();
    if (!isAlive()) return false;
    applyInsideDomPose(anchorEl, { x: r.width / 2, y: r.height * 1.48, scale: base * 1.04, shade: 0.92, rot: 0, sx: 1, sy: 1 });
    const ok1 = await tweenDom(520, isAlive, (t) => {
      const e = easeOutBack(t);
      applyInsideDomPose(anchorEl, {
        x: r.width / 2,
        y: r.height * (1.48 - 0.36 * e),
        shade: 0.92 + 0.08 * e,
      });
    });
    if (!ok1) return false;
    if (!opts.silent) {
      spawnFloatingBubble(fxLayer, r.cx, r.top, opts.bubble ?? "Có ai gọi mình à?", 2600, {
        place: "below",
        belowY: r.bottom + getRimExtra(r, ctx.hasCustomRim()) + 10,
      });
    }
    await tweenDom(380, isAlive, (t) => applyInsideDomPose(anchorEl, { rot: -7 * easeInOut(t) }));
    if (!isAlive()) return false;
    await tweenDom(520, isAlive, (t) => applyInsideDomPose(anchorEl, { rot: -7 + 14 * easeInOut(t) }));
    if (!isAlive()) return false;
    await tweenDom(320, isAlive, (t) => applyInsideDomPose(anchorEl, { rot: 7 * (1 - easeInOut(t)) }));
    if (!isAlive()) return false;
    if (!(await waitMs(2200, isAlive))) return false;
    clearInsideDomOverrides(anchorEl);
    ctx.setFramePose(null);
    return true;
  }

  if (id === "peek-badge") {
    if (!r) return false;
    primary.setVisible(false);
    ctx.setPresence("inside");
    ctx.setFramePose({
      occupied: true,
      expr: "surprised",
      lurk: false,
      lookX: -3.2,
      lookY: -0.6,
      lockLook: true,
      shade: 0.96,
      yRatio: 0.88,
      scaleMul: 1,
    });
    await nextFrame();
    if (!isAlive()) return false;
    const ok = await tweenDom(300, isAlive, (t) => {
      const e = easeOutBack(t);
      applyInsideDomPose(anchorEl, {
        x: r.width * (0.5 - 0.14 * e),
        y: r.height * (0.88 - 0.05 * e),
        rot: -14 * e,
        shade: 0.96 + 0.04 * e,
      });
    });
    if (!ok) return false;
    if (!opts.silent) {
      const label =
        opts.bubble ??
        (opts.unreadCount && opts.unreadCount > 0 ? `Có ${opts.unreadCount} thông báo mới!` : "Chuông kêu kìa!");
      spawnFloatingBubble(fxLayer, r.left - 18, r.top, label, 2600, {
        place: "below",
        belowY: r.bottom + getRimExtra(r, ctx.hasCustomRim()) + 10,
      });
    }
    if (!(await waitMs(2600, isAlive))) return false;
    await tweenDom(360, isAlive, (t) => {
      const e = 1 - easeInOut(t);
      applyInsideDomPose(anchorEl, {
        x: r.width * (0.5 - 0.14 * e),
        y: r.height * (0.88 - 0.05 * e),
        rot: -14 * e,
      });
    });
    clearInsideDomOverrides(anchorEl);
    ctx.setFramePose(null);
    return isAlive();
  }

  if (id === "sit-sill") {
    if (!r) return false;
    const sillY = r.bottom + Math.round(9 * outScale);
    ctx.setFramePose({ occupied: false, expr: "sit", showSillShadow: true, showPaws: true });
    ctx.setPresence("sill");
    if (!primary.visible) {
      primary.x = r.cx;
      primary.y = sillY + 10;
      primary.scale = outScale;
      primary.shade = 0.96;
      primary.rot = 0;
      primary.sx = 1;
      primary.sy = 1;
      primary.setTail(true);
      primary.setGround(false);
      primary.setExpr("sit");
      primary.setVisible(true);
      primary.sync();
      const ok = await tweenActor(primary, 300, (t) => {
        primary.y = sillY + 10 - 10 * easeOutBack(t);
        primary.shade = 0.96 + 0.04 * t;
      });
      if (!ok || !isAlive()) return false;
    } else {
      primary.setGround(false);
      primary.setTail(true);
      if (!(await navigateTo(ctx, r.cx, sillY, { endGround: false, endExpr: "sit" }))) return false;
    }
    if (!isAlive()) return false;
    primary.dir = 1;
    primary.shade = 1;
    primary.setExpr("sit");
    primary.sync();
    if (!opts.silent) {
      primary.say(opts.bubble ?? "Ngồi hóng gió ở cửa sổ~", 2100, { place: "below" });
    }
    return true;
  }

  if (id === "step-out" || id === "climb-out") {
    const rails = getLayoutRails();
    const hasExplicitTarget = opts.targetX !== undefined && opts.targetY !== undefined;
    const vw = window.innerWidth || 1024;
    const railX = Math.max(32, Math.min(vw - 24, r ? r.cx : vw - 38));
    const railY = r
      ? rails.headerBottom >= 24
        ? Math.max(r.bottom + 4, rails.headerBottom)
        : r.bottom + 8
      : Math.max(48, rails.headerBottom || 52);

    // If Topbar avatar is hidden on a compact desktop route, glide in gently from top-right with mini umbrella
    if (!r) {
      const destX = opts.targetX ?? Math.max(48, vw - 86);
      const destY = opts.targetY ?? railY + 56;
      primary.x = vw - 22;
      primary.y = 48;
      primary.scale = outScale;
      primary.shade = 1;
      primary.rot = 0;
      primary.sx = 1;
      primary.sy = 1;
      primary.dir = -1;
      primary.setTail(true);
      primary.setGround(false);
      primary.setVisible(true);
      primary.sync();
      ctx.setPresence("outside");
      if (!(await umbrellaGlide(primary, destX, destY, { fx: fxLayer, isAlive }))) return false;
      primary.setGround(true);
      primary.setExpr(opts.exprAfter ?? "wave");
      primary.sync();
      if (!opts.silent && opts.bubble !== "") {
        primary.say(opts.bubble ?? "Ra chơi chút nhé!", 2200);
      }
      return true;
    }

    const base = insideBaseScale(r.width);
    primary.setVisible(false);
    primary.dir = hasExplicitTarget && opts.targetX! >= r.cx ? 1 : -1;

    if (id === "climb-out") {
      ctx.setFramePose({ occupied: true, expr: "peek", showPaws: true, shade: 0.94, yRatio: 1.38, scaleMul: 1 });
      await nextFrame();
      if (!isAlive()) return false;
      const ok1 = await tweenDom(560, isAlive, (t) => {
        applyInsideDomPose(anchorEl, {
          x: r.width / 2,
          y: r.height * (1.38 - 0.34 * easeOut(t)),
          shade: 0.94 + 0.06 * easeOut(t),
          rot: Math.sin(t * Math.PI * 3) * 4.5,
        });
      });
      if (!ok1) return false;
      clearInsideDomOverrides(anchorEl);
      ctx.setFramePose({ occupied: false, expr: "sit", showSillShadow: true, showPaws: false });
      primary.x = r.cx;
      primary.y = r.bottom + 8;
      primary.scale = outScale;
      primary.shade = 1;
      primary.rot = 0;
      primary.setTail(true);
      primary.setGround(false);
      primary.setExpr("sit");
      primary.setVisible(true);
      primary.sync();
      await squashActor(primary, 0.12);
      if (!isAlive()) return false;
      if (!opts.silent) primary.say("Hự... tới mép rồi!", 1100, { place: "below" });
      if (!(await waitMs(520, isAlive))) return false;
      ctx.setFramePose({ occupied: false, expr: "idle", showSillShadow: false, showPaws: false });
    } else {
      ctx.setFramePose({
        occupied: true,
        expr: "idle",
        showPaws: false,
        shade: 0.94,
        yRatio: 0.88,
        scaleMul: 0.96,
        dir: primary.dir,
        lockLook: true,
      });
      await nextFrame();
      if (!isAlive()) return false;
      // 1. Float forward & brighten from cozy frame interior toward bottom rim
      const ok1 = await tweenDom(460, isAlive, (t) => {
        applyInsideDomPose(anchorEl, {
          x: r.width / 2,
          y: r.height * (0.88 + 0.14 * easeInOut(t)) - Math.abs(Math.sin(t * Math.PI * 2)) * 2,
          scale: base * (0.96 + 0.12 * easeOut(t)),
          shade: 0.94 + 0.06 * easeOut(t),
          rot: Math.sin(t * Math.PI * 2) * 3,
        });
      });
      if (!ok1) return false;
      // 2. Grip bottom rim with tiny paws & pause gently
      ctx.setFramePose({ occupied: true, expr: "idle", showPaws: true, shade: 1, yRatio: 1.02, scaleMul: 1.08 });
      await nextFrame();
      if (!isAlive()) return false;
      await tweenDom(200, isAlive, (t) => {
        applyInsideDomPose(anchorEl, { sx: 1 + 0.08 * t, sy: 1 - 0.08 * t, rot: 0 });
      });
      if (!isAlive()) return false;
      clearInsideDomOverrides(anchorEl);
      // 3. Exact pixel handoff at bottom rim -> outside stage actor
      ctx.setFramePose({ occupied: false, expr: "idle", showPaws: false, showSillShadow: false });
      primary.x = r.cx;
      primary.y = r.bottom + 5;
      primary.scale = outScale;
      primary.shade = 1;
      primary.rot = 0;
      primary.sx = 1;
      primary.sy = 1;
      primary.setTail(true);
      primary.setGround(false);
      primary.setExpr("happy");
      primary.setVisible(true);
      primary.sync();
    }

    ctx.setPresence("outside");
    // Step softly onto the Topbar rail right beneath the avatar frame (no cross-screen frog hop!)
    if (!(await stepSegment(primary, railX, railY, { speed: 78 }))) return false;
    if (!isAlive()) return false;
    primary.setGround(true);
    primary.setExpr("idle");
    primary.sync();

    if (hasExplicitTarget && Math.hypot(opts.targetX! - railX, opts.targetY! - railY) > 16) {
      if (!(await waitMs(280, isAlive))) return false;
      if (!(await navigateTo(ctx, opts.targetX!, opts.targetY!, { endGround: true, endExpr: opts.exprAfter ?? "idle" }))) {
        return false;
      }
    } else if (rails.headerBottom >= 24) {
      // Take a tiny cozy stroll a few steps left along the Topbar edge so it stands clearly beside the avatar
      const perchX = Math.max(rails.sidebarRight + 32, railX - 54);
      if (Math.abs(perchX - railX) > 10) {
        if (!(await waitMs(220, isAlive))) return false;
        if (!(await walkSegment(primary, perchX, railY))) return false;
      }
    }
    if (!isAlive()) return false;
    primary.setGround(true);
    primary.dir = -1;
    primary.setExpr(opts.exprAfter ?? "wave");
    primary.sync();
    if (!opts.silent && opts.bubble !== "") {
      primary.say(opts.bubble ?? "Chào cậu! Ra chơi chút nhé!", 2200, { place: "auto" });
    }
    return true;
  }

  if (id === "walk-in" || id === "dive-in") {
    if (!primary.visible) {
      ctx.setFramePose(null);
      ctx.setPresence("inside");
      return true;
    }
    clearFloatingBubbles(fxLayer);

    if (!r) {
      const vw = window.innerWidth || 1024;
      primary.setGround(false);
      primary.setExpr(opts.tired ? "tired" : "fly");
      if (!opts.silent) primary.say(opts.bubble ?? (opts.tired ? "Hết pin rồi... về nghỉ xíu~" : "Mình về nhà nhé~"), opts.tired ? 1900 : 1200);
      if (opts.tired) {
        spawnSweat(fxLayer, primary.x + 18 * outScale, primary.y - 44 * outScale);
        if (!(await waitMs(580, isAlive))) return false;
      }
      await umbrellaGlide(primary, vw - 18, 36, { tired: opts.tired, brisk: id === "dive-in", fx: fxLayer, isAlive });
      primary.setVisible(false);
      primary.rot = 0;
      primary.sx = 1;
      primary.sy = 1;
      ctx.setFramePose(null);
      ctx.setPresence("inside");
      return isAlive();
    }

    const base = insideBaseScale(r.width);
    primary.setGround(false);
    primary.anchoredEl = null;

    if (id === "dive-in") {
      // Brisk umbrella retreat (used when a modal opens or user right-clicks to summon home)
      if (!opts.silent) primary.say(opts.bubble ?? "Vèo! Về ổ~", 1000);
      const ok = await umbrellaGlide(primary, r.cx, r.bottom + 4, { brisk: true, fx: fxLayer, isAlive });
      if (!ok || !isAlive()) return false;
      primary.setVisible(false);
      primary.rot = 0;
      primary.scale = outScale;
      ctx.setFramePose({ occupied: true, expr: "happy", shade: 0.96, yRatio: 0.94, scaleMul: 1.02 });
      ctx.setPresence("inside");
      await nextFrame();
      if (!isAlive()) return false;
      await tweenDom(360, isAlive, (t) => {
        applyInsideDomPose(anchorEl, {
          x: r.width / 2,
          y: r.height * (0.94 - 0.06 * easeOut(t)),
          shade: 0.96 + 0.04 * t,
          sx: 1 + 0.1 * Math.sin(t * Math.PI),
          sy: 1 - 0.09 * Math.sin(t * Math.PI),
        });
      });
      clearInsideDomOverrides(anchorEl);
      ctx.setFramePose(null);
      return isAlive();
    }

    if (opts.tired) {
      // Exhausted return: slump & sigh, then slowly walk/climb home (or lazily float by umbrella if far)
      primary.dir = r.cx >= primary.x ? 1 : -1;
      primary.setExpr("tired");
      primary.sync();
      if (!opts.silent) primary.say(opts.bubble ?? "Hết pin rồi... về ổ ngủ xíu nha~", 2400);
      spawnSweat(fxLayer, primary.x + 17 * primary.dir * outScale, primary.y - 44 * outScale);
      const okSlump = await tweenActor(primary, 620, (t) => {
        const s = Math.sin(t * Math.PI);
        primary.sx = 1 + 0.1 * s;
        primary.sy = 1 - 0.12 * s;
        primary.rot = Math.sin(t * Math.PI * 2) * 5;
      });
      if (!okSlump || !isAlive()) return false;
      spawnZzz(fxLayer, primary.x + 10 * outScale, primary.y - 54 * outScale);
      if (!(await waitMs(520, isAlive))) return false;

      if (!(await navigateTo(ctx, r.cx, r.bottom + 5, { tired: true, endGround: false, endExpr: "tired" }))) {
        return false;
      }

      primary.rot = 0;
      primary.sx = 1.05;
      primary.sy = 0.93;
      primary.dir = 1;
      primary.sync();
      ctx.setFramePose({ occupied: false, expr: "tired", showSillShadow: true, showPaws: true });
      if (!(await waitMs(340, isAlive))) return false;

      primary.setVisible(false);
      primary.sx = 1;
      primary.sy = 1;
      ctx.setFramePose({ occupied: true, expr: "tired", showSillShadow: false, showPaws: true, shade: 0.94, yRatio: 1.0, scaleMul: 1.04 });
      ctx.setPresence("inside");
      await nextFrame();
      if (!isAlive()) return false;
      await tweenDom(640, isAlive, (t) => {
        const e = easeInOut(t);
        applyInsideDomPose(anchorEl, {
          x: r.width / 2,
          y: r.height * (1.0 - 0.1 * e),
          scale: base * (1.04 - 0.06 * e),
          rot: Math.sin(t * Math.PI * 2) * 2.5,
        });
      });
      clearInsideDomOverrides(anchorEl);
      ctx.setFramePose(null);
      return isAlive();
    }

    // walk-in: walk & climb home (or gently umbrella-glide if far) -> wave -> slip inside
    if (!opts.silent) primary.say(opts.bubble ?? "Mình về nhà nghỉ nhé~", 1500);
    if (!(await navigateTo(ctx, r.cx, r.bottom + 5, { endGround: false, endExpr: "wave" }))) return false;
    if (!isAlive()) return false;
    ctx.setFramePose({ occupied: false, expr: "wave", showSillShadow: true, showPaws: false });
    primary.dir = 1;
    primary.setExpr("wave");
    primary.sync();
    if (!(await waitMs(620, isAlive))) return false;

    primary.setVisible(false);
    ctx.setFramePose({ occupied: true, expr: "idle", showSillShadow: false, showPaws: true, shade: 1, yRatio: 1.0, scaleMul: 1.06 });
    ctx.setPresence("inside");
    await nextFrame();
    if (!isAlive()) return false;
    if (!(await waitMs(180, isAlive))) return false;

    ctx.setFramePose({ occupied: true, expr: "idle", showPaws: false, shade: 1, yRatio: 1.0, scaleMul: 1.06 });
    await nextFrame();
    if (!isAlive()) return false;
    await tweenDom(480, isAlive, (t) => {
      const e = easeInOut(t);
      applyInsideDomPose(anchorEl, {
        x: r.width / 2,
        y: r.height * (1.0 - 0.12 * e) - Math.abs(Math.sin(t * Math.PI * 2)) * 2,
        scale: base * (1.06 - 0.06 * e),
        rot: Math.sin(t * Math.PI * 2) * 3,
      });
    });
    clearInsideDomOverrides(anchorEl);
    ctx.setFramePose(null);
    return isAlive();
  }

  return false;
}

/* ============================================================
   2. WEB ELEMENT INTERACTION CHOREOGRAPHY (10 moves + gravity)
   ============================================================ */

export function dropGravity(
  actor: MochiActor,
  fxLayer: HTMLElement,
  opts: { dizzyOnLand?: boolean; onLand?: () => void } = {},
) {
  actor.cancel();
  const tok = actor.token;
  actor.anchoredEl = null;
  let vy = 0;
  let prev = performance.now();
  const surfaces = discoverSurfaces();
  const floor = getSafeFloorBounds();

  const step = (now: number) => {
    if (actor.token !== tok || actor.dragging || !actor.visible) return;
    const dt = Math.min(0.04, (now - prev) / 1000);
    prev = now;
    const oldY = actor.y;
    const hasUmbrella = actor.expr === "fly";
    if (hasUmbrella) {
      vy = Math.min(165, vy + 380 * dt);
      actor.y += vy * dt;
      actor.rot = Math.sin(now / 260) * 6;
      actor.sx = 0.98;
      actor.sy = 1.02;
    } else {
      vy += 1250 * dt;
      actor.y += vy * dt;
      actor.sx = 0.94;
      actor.sy = 1.06;
    }

    let landY: number | null = null;
    let landSurface: PageSurface | null = null;
    for (const s of surfaces) {
      if (actor.x >= s.left + 10 && actor.x <= s.right - 10 && oldY <= s.top + 12 && actor.y >= s.top) {
        if (landY === null || s.top < landY) {
          landY = s.top;
          landSurface = s;
        }
      }
    }
    if (landY === null && actor.y >= floor.y) {
      landY = floor.y;
      actor.x = Math.max(floor.minX, Math.min(floor.maxX, actor.x));
    }

    if (landY !== null) {
      actor.y = landY;
      actor.rot = 0;
      actor.setGround(true);
      if (landSurface) {
        actor.anchoredEl = landSurface.el;
        actor.anchoredOffsetX = actor.x - landSurface.left;
        if (landSurface.kind === "button") pressElement(landSurface.el);
      }
      actor.sync();
      spawnDust(fxLayer, actor.x, actor.y);
      actor.setExpr(opts.dizzyOnLand ? "dizzy" : "idle");
      void squashActor(actor, opts.dizzyOnLand ? 0.28 : 0.22, tok);
      if (opts.dizzyOnLand) {
        actor.say("Úi chóng mặt quá~", 1600);
        window.setTimeout(() => {
          if (actor.token === tok && actor.expr === "dizzy") actor.setExpr("idle");
        }, 1700);
      }
      opts.onLand?.();
      return;
    }

    actor.sync();
    window.requestAnimationFrame(step);
  };
  window.requestAnimationFrame(step);
}

export async function runWebMove(
  ctx: DirectorCtx,
  cmd: WebMoveId,
  opts: { bubble?: string; target?: PageSurface | null; silent?: boolean; preferredZone?: SpatialZone | null } = {},
): Promise<boolean> {
  const { primary, fxLayer, isAlive } = ctx;
  const speak = (text: string, ms = 1600, bOpts?: Parameters<MochiActor["say"]>[2]) => {
    if (opts.silent && !opts.bubble) return;
    primary.say(opts.bubble ?? text, ms, bOpts);
  };
  const surfaces = discoverSurfaces(ctx.getCursor());
  const cards = surfaces.filter((s) => s.kind === "card");
  const consoles = surfaces.filter((s) => s.kind === "console");
  const buttons = surfaces.filter((s) => s.kind === "button");
  const progs = surfaces.filter((s) => s.kind === "progress");
  const editors = surfaces.filter((s) => s.kind === "editor");
  const horizontalLedges = surfaces.filter((s) => s.kind === "ledge" && s.width >= 160 && s.height <= 16);
  const verticalDividers = surfaces.filter((s) => s.kind === "ledge" && s.width <= 16 && s.height >= 90);
  const walkablePanels = [...cards, ...consoles, ...editors, ...horizontalLedges];
  const floor = getSafeFloorBounds();
  const vw = window.innerWidth || 1024;
  const vh = window.innerHeight || 720;

  // Ensure mascot is outside first — step gently onto the Topbar rail, then pathfind naturally
  if (!primary.visible || ctx.getPresence() === "sill") {
    const outOk = await runFrameMove(ctx, "step-out", {
      silent: true,
      exprAfter: "idle",
    });
    if (!outOk || !isAlive()) return false;
    ctx.setFramePose({ occupied: false, expr: "idle", showSillShadow: false, showPaws: false });
    if (!(await waitMs(420, isAlive))) return false;
  }

  primary.scale = getOutScale();
  primary.rot = 0;
  primary.shade = 1;
  primary.setClipBelowViewportY(null);
  const rails = getLayoutRails();

  const climbWithBreather = async (wallX: number, fromY: number, toY: number, wallSide: "left" | "right") => {
    const span = Math.abs(toY - fromY);
    if (span <= 140) {
      return climbSegment(primary, wallX, toY, wallSide, { fx: fxLayer, allowSlide: false });
    }
    const midY = fromY + (toY - fromY) * 0.52;
    if (!(await climbSegment(primary, wallX, midY, wallSide, { fx: fxLayer, allowSlide: false }))) return false;
    if (!isAlive()) return false;
    // Cute mid-climb pause holding the wall steadily while glancing back over the shoulder
    primary.setExpr("climb");
    primary.setGait("climb-hold");
    primary.setLook(-2.2, -0.5);
    primary.sync();
    if (!(await waitMs(540, isAlive))) {
      primary.setLook(null, null);
      return false;
    }
    primary.setLook(null, null);
    return climbSegment(primary, wallX, toY, wallSide, { fx: fxLayer, allowSlide: false });
  };

  if (cmd === "jump") {
    // Legacy/AI "jump" command: calmly walk/climb (or umbrella-glide if far) to a surface instead of frog-hopping
    const s =
      opts.target ?? pickPreferredSurface(primary, [...cards, ...consoles, ...buttons, ...horizontalLedges], surfaces, undefined, "auto", opts.preferredZone);
    if (!s) {
      const tx = floor.minX + Math.random() * Math.max(20, floor.maxX - floor.minX);
      if (!(await navigateTo(ctx, tx, floor.y, { surfaces, endGround: true, endExpr: "happy" }))) return false;
      if (opts.bubble) primary.say(opts.bubble, 2400);
      if (await waitMs(1500, isAlive)) primary.setExpr("idle");
      return isAlive();
    }
    const tx = s.left + Math.max(20, Math.min(s.width - 20, s.width * (0.22 + Math.random() * 0.56)));
    if (!(await navigateTo(ctx, tx, s.top, { surfaces, endGround: true, endExpr: "happy" }))) return false;
    if (!isAlive()) return false;
    primary.anchoredEl = s.el;
    primary.anchoredOffsetX = tx - s.left;
    if (s.kind === "button") pressElement(s.el);
    if (opts.bubble) primary.say(opts.bubble, 2400);
    if (await waitMs(1600, isAlive)) primary.setExpr("idle");
    return isAlive();
  }

  if (cmd === "walk") {
    const wide = walkablePanels.filter((c) => c.width >= 190);
    const s =
      opts.target ??
      pickPreferredSurface(
        primary,
        wide,
        surfaces,
        (c) => ({ x: Math.abs(primary.x - c.left) <= Math.abs(primary.x - c.right) ? c.left + 26 : c.right - 26, y: c.top }),
        "ground",
        opts.preferredZone,
      );
    const x1 = s ? s.left + 26 : floor.minX + 20;
    const x2 = s ? Math.min(s.right - 26, x1 + 380) : Math.min(floor.maxX - 20, x1 + 320);
    const y = s ? s.top : floor.y;
    if (x2 - x1 < 56) {
      // Stroll along the bottom safe floor instead of overlapping the Topbar header
      const rx1 = Math.max(36, floor.minX + 16);
      const rx2 = Math.max(rx1 + 80, Math.min(floor.maxX - 16, rx1 + 280));
      const ry = floor.y;
      if (!(await navigateTo(ctx, rx2, ry, { prefer: "ground", surfaces, endGround: true }))) return false;
      if (!(await waitMs(380, isAlive))) return false;
      if (!(await walkSegment(primary, rx1, ry))) return false;
      if (!isAlive()) return false;
      primary.setLook(-1.8, -0.3);
      primary.sync();
      if (!(await waitMs(600, isAlive))) {
        primary.setLook(null, null);
        return false;
      }
      primary.setLook(1.6, 0);
      primary.sync();
      if (!(await waitMs(500, isAlive))) {
        primary.setLook(null, null);
        return false;
      }
      primary.setLook(null, null);
      if (!(await walkSegment(primary, rx2, ry))) return false;
      if (isAlive()) await waitMs(800, isAlive);
      return isAlive();
    }
    const startAtLeft = Math.abs(primary.x - x1) <= Math.abs(primary.x - x2);
    const firstX = startAtLeft ? x1 : x2;
    const secondX = startAtLeft ? x2 : x1;
    if (!(await navigateTo(ctx, firstX, y, { prefer: "ground", surfaces, endGround: true, endExpr: "idle" }))) {
      return false;
    }
    if (!isAlive() || !(await waitMs(380, isAlive))) return false;
    if (!(await walkSegment(primary, secondX, y))) return false;
    if (!isAlive()) return false;
    // Pause ~1.25s & glance both ways at the far end of the ledge
    primary.setLook(startAtLeft ? 1.8 : -1.8, -0.3);
    primary.sync();
    if (!(await waitMs(650, isAlive))) {
      primary.setLook(null, null);
      return false;
    }
    primary.setLook(startAtLeft ? -1.4 : 1.4, -0.1);
    primary.sync();
    if (!(await waitMs(600, isAlive))) {
      primary.setLook(null, null);
      return false;
    }
    primary.setLook(null, null);
    if (!(await walkSegment(primary, firstX, y))) return false;
    if (!isAlive()) return false;
    primary.y = y;
    primary.anchoredEl = s?.el ?? null;
    if (s) primary.anchoredOffsetX = primary.x - s.left;
    primary.setExpr("idle");
    primary.sync();
    await waitMs(900, isAlive);
    return isAlive();
  }

  if (cmd === "climb") {
    const wallOffset = getWallContactOffset(primary.scale);
    const topMargin = getClimbTopMargin(primary.scale);
    const leftClear = Math.max(36, rails.sidebarRight + wallOffset + 8);
    const tallPanels = [...cards, ...consoles, ...editors].filter(
      (c) => c.height >= 90 && (c.left > leftClear || rails.vw - c.right > wallOffset + 16),
    );
    const tallDividers = verticalDividers.filter((d) => d.left > leftClear || rails.vw - d.right > wallOffset + 16);
    const climbable = [...tallPanels, ...tallDividers];
    const s =
      opts.target ??
      pickPreferredSurface(
        primary,
        climbable,
        surfaces,
        (c) => {
          const canLeft = c.left > leftClear;
          const canRight = rails.vw - c.right > wallOffset + 16;
          const useLeft = canLeft && (!canRight || Math.abs(primary.x - c.left) <= Math.abs(primary.x - c.right));
          return { x: useLeft ? c.left - wallOffset : c.right + wallOffset, y: Math.min(rails.floorY, c.bottom, c.top + 220) };
        },
        "ground",
      );
    if (!s) {
      // Climb the sidebar right wall or viewport right wall if no tall surface is visible
      const useSidebar = rails.sidebarRight >= 40 && Math.abs(primary.x - rails.sidebarRight) <= Math.abs(primary.x - rails.vw);
      const wallX = useSidebar ? rails.sidebarRight + wallOffset : rails.vw - Math.max(20, wallOffset + 2);
      const wallSide: "left" | "right" = useSidebar ? "left" : "right";
      const ledgeY = Math.max(104, rails.headerBottom + 56);
      const topStopY = ledgeY + topMargin;
      const botY = Math.min(rails.floorY - 12, topStopY + 220);
      if (botY - topStopY < 32) return runWebMove(ctx, "walk", opts);
      if (!(await navigateTo(ctx, wallX, botY, { prefer: "ground", surfaces, endGround: false }))) return false;
      if (!(await waitMs(220, isAlive))) return false;
      if (!(await climbWithBreather(wallX, botY, topStopY, wallSide))) return false;
      const landX = useSidebar ? wallX + 34 : wallX - 34;
      if (!(await mantleSegment(primary, landX, ledgeY, wallSide, "up", { fx: fxLayer }))) return false;
      primary.setExpr("happy");
      spawnSparkles(fxLayer, landX, ledgeY - 22, 4);
      if (await waitMs(2100, isAlive)) primary.setExpr("idle");
      return isAlive();
    }
    const canLeft = s.left > leftClear;
    const canRight = rails.vw - s.right > wallOffset + 16;
    const useLeft = canLeft && (!canRight || Math.abs(primary.x - s.left) <= Math.abs(primary.x - s.right));
    const edgeX = useLeft ? s.left - wallOffset : s.right + wallOffset;
    const wallSide: "left" | "right" = useLeft ? "right" : "left";
    const isThinDivider = s.kind === "ledge" && s.width <= 16;
    const topStopY = isThinDivider ? s.top + 10 : s.top + topMargin;
    const startY = Math.min(rails.floorY, s.bottom, topStopY + 220);
    if (startY - topStopY < 32) return runWebMove(ctx, "walk", opts);
    if (!(await navigateTo(ctx, edgeX, startY, { prefer: "ground", surfaces, endGround: false }))) return false;
    if (!isAlive() || !(await waitMs(220, isAlive))) return false;
    if (!(await climbWithBreather(edgeX, startY, topStopY, wallSide))) return false;
    if (!isAlive()) return false;
    const landX = isThinDivider
      ? useLeft
        ? Math.max(leftClear, s.left - 26)
        : Math.min(rails.vw - 28, s.right + 26)
      : useLeft
        ? s.left + 26
        : s.right - 26;
    if (isThinDivider) {
      if (!(await stepSegment(primary, landX, s.top, { speed: 74 }))) return false;
      primary.setGround(true);
    } else {
      if (!(await mantleSegment(primary, landX, s.top, wallSide, "up", { fx: fxLayer }))) return false;
    }
    if (!isAlive()) return false;
    primary.anchoredEl = isThinDivider ? null : s.el;
    if (!isThinDivider) primary.anchoredOffsetX = landX - s.left;
    primary.setExpr("excited");
    spawnSparkles(fxLayer, landX, s.top - 22, 4);
    if (await waitMs(2200, isAlive)) primary.setExpr("idle");
    return isAlive();
  }

  if (cmd === "hang") {
    const hangable = buttons.filter((b) => b.bottom + 54 < vh);
    const s = opts.target ?? pickPreferredSurface(primary, hangable, surfaces);
    if (!s) return runWebMove(ctx, "walk", opts);
    if (!(await navigateTo(ctx, s.cx, s.bottom + 36 * primary.scale, { surfaces, endGround: false }))) return false;
    if (!isAlive()) return false;
    primary.setGround(false);
    primary.setExpr("hang");
    pressElement(s.el);
    speak("Đu xà nè!", 2400, { place: "below" });
    if (!(await waitMs(4400, isAlive))) return false;
    primary.setExpr("fly");
    dropGravity(primary, fxLayer);
    return true;
  }

  if (cmd === "peek") {
    const s =
      opts.target ??
      pickPreferredSurface(primary, [...cards, ...consoles].filter((c) => c.top >= 115), surfaces, undefined, "ground", opts.preferredZone);
    if (!s) return runFrameMove(ctx, "peek-bottom");
    const px = s.left + Math.max(30, Math.min(s.width - 30, s.width * (0.3 + Math.random() * 0.4)));
    if (!(await navigateTo(ctx, px, s.top, { prefer: "ground", surfaces, endGround: true }))) return false;
    if (!isAlive() || !(await waitMs(260, isAlive))) return false;
    primary.setGround(false);
    primary.setExpr("peek");
    const depth = 44 * primary.scale;
    await tweenActor(primary, 420, (t) => {
      primary.y = s.top + depth * easeInOut(t);
      primary.setClipBelowViewportY(s.top);
    });
    if (!isAlive() || !(await waitMs(680, isAlive))) return false;
    await tweenActor(primary, 520, (t) => {
      primary.y = s.top + depth - depth * 0.46 * easeOutBack(t);
      primary.setClipBelowViewportY(s.top);
    });
    if (!isAlive()) return false;
    // Playful tilt left & right while peeking
    await tweenActor(primary, 750, (t) => {
      primary.rot = Math.sin(t * Math.PI * 2) * 7;
      primary.setLook(Math.sin(t * Math.PI * 2) * 1.9, -0.3);
      primary.setClipBelowViewportY(s.top);
    });
    primary.rot = 0;
    primary.setLook(null, null);
    if (!isAlive()) return false;
    speak("Ú òa!", 2200, { place: "above" });
    if (!(await waitMs(2200, isAlive))) return false;
    await tweenActor(primary, 420, (t) => {
      primary.y = s.top + depth * 0.54 * (1 - easeInOut(t));
      primary.setClipBelowViewportY(s.top);
    });
    if (!isAlive()) return false;
    primary.setClipBelowViewportY(null);
    primary.y = s.top;
    primary.rot = 0;
    primary.setGround(true);
    primary.anchoredEl = s.el;
    primary.anchoredOffsetX = px - s.left;
    primary.setExpr("happy");
    primary.sync();
    if (await waitMs(1400, isAlive)) primary.setExpr("idle");
    return isAlive();
  }

  if (cmd === "code") {
    const s =
      opts.target ??
      pickPreferredSurface(primary, [...consoles, ...editors], surfaces, undefined, "auto", opts.preferredZone) ??
      pickPreferredSurface(primary, cards, surfaces, undefined, "ground", opts.preferredZone);
    const tx = s ? Math.max(40, Math.min(vw - 40, s.cx)) : (floor.minX + floor.maxX) / 2;
    const ty = s ? s.top : floor.y;
    if (!(await navigateTo(ctx, tx, ty, { surfaces, endGround: true, endExpr: "coding" }))) return false;
    if (!isAlive()) return false;
    primary.dir = 1;
    primary.anchoredEl = s?.el ?? null;
    if (s) primary.anchoredOffsetX = tx - s.left;
    primary.setExpr("coding");
    speak("Code cùng bạn!", 2600);
    if (!(await waitMs(3600, isAlive))) return false;
    // Brief thinking glance & nod halfway through coding
    primary.setExpr("thinking");
    primary.setLook(1.6, -1.2);
    primary.rot = 5;
    primary.sync();
    if (!(await waitMs(950, isAlive))) {
      primary.setLook(null, null);
      primary.rot = 0;
      return false;
    }
    primary.setLook(null, null);
    primary.rot = 0;
    primary.setExpr("coding");
    primary.sync();
    spawnSparkles(fxLayer, primary.x + 14 * primary.scale, primary.y - 46 * primary.scale, 3);
    if (await waitMs(2950, isAlive)) primary.setExpr("idle");
    return isAlive();
  }

  if (cmd === "bounce") {
    const s = opts.target ?? pickPreferredSurface(primary, buttons, surfaces) ?? pickPreferredSurface(primary, cards, surfaces);
    const tx = s ? s.cx : primary.x;
    const ty = s ? s.top : floor.y;
    if (Math.hypot(tx - primary.x, ty - primary.y) > 12) {
      if (!(await navigateTo(ctx, tx, ty, { surfaces, endGround: true }))) return false;
    }
    if (!isAlive() || !(await waitMs(220, isAlive))) return false;
    primary.setExpr("excited");
    if (opts.bubble) primary.say(opts.bubble, 2000);
    // Gentle joyful hop strictly in place (dx = 0)
    for (let i = 0; i < 2; i++) {
      if (s?.kind === "button") pressElement(s.el);
      spawnSparkles(fxLayer, tx, ty - 6, 4);
      if (!(await jumpArc(primary, tx, ty, { h: 24 + i * 8, ms: 420, fx: fxLayer }))) return false;
      if (!isAlive() || !(await waitMs(120, isAlive))) return false;
    }
    primary.setGround(true);
    primary.anchoredEl = s?.el ?? null;
    if (s) primary.anchoredOffsetX = tx - s.left;
    primary.setExpr("happy");
    if (await waitMs(1100, isAlive)) primary.setExpr("idle");
    return isAlive();
  }

  if (cmd === "push") {
    const s = opts.target ?? pickPreferredSurface(primary, progs, surfaces);
    if (!s) return runWebMove(ctx, "walk", opts);
    const tipX = s.fillTipX ?? s.left + s.width * 0.4;
    const startX = Math.max(s.left - 8, tipX - 12);
    if (!(await navigateTo(ctx, startX, s.top, { surfaces, endGround: true }))) return false;
    if (!isAlive() || !(await waitMs(280, isAlive))) return false;
    primary.dir = 1;
    primary.setExpr("push");
    primary.setGround(true);
    speak("Đẩy tiến độ nào!", 2100);
    const nudgeDist1 = Math.min(22, Math.max(8, (s.right - startX - 12) * 0.72));
    nudgeProgressBar(s.fillEl ?? s.el);
    await tweenActor(primary, 950, (t) => {
      const wave = Math.sin(t * Math.PI);
      primary.x = startX + nudgeDist1 * wave;
    });
    if (!isAlive()) return false;
    // Brief breather with tiny sweat before a bigger second push
    primary.setExpr("tired");
    spawnSweat(fxLayer, primary.x - 14 * primary.scale, s.top - 42 * primary.scale);
    if (!(await waitMs(520, isAlive))) return false;
    primary.setExpr("push");
    const nudgeDist2 = Math.min(32, Math.max(12, s.right - startX - 12));
    nudgeProgressBar(s.fillEl ?? s.el);
    await tweenActor(primary, 1150, (t) => {
      const wave = Math.sin(t * Math.PI);
      primary.x = startX + nudgeDist2 * wave;
    });
    if (!isAlive()) return false;
    spawnSparkles(fxLayer, startX + nudgeDist2 + 6, s.top, 6);
    primary.setExpr("excited");
    if (!opts.silent || opts.bubble) primary.say("Cố lên 100%!", 2100);
    primary.anchoredEl = s.el;
    primary.anchoredOffsetX = primary.x - s.left;
    if (await waitMs(2000, isAlive)) primary.setExpr("idle");
    return isAlive();
  }

  if (cmd === "fly") {
    speak("Lượn gió thích quá~", 2000);
    const fx0 = primary.x;
    const fy0 = primary.y;
    const goRight = fx0 < vw / 2;
    const tx = goRight ? Math.min(vw - getChatAvoidRightPx(), vw * 0.78) : Math.max(floor.minX + 20, vw * 0.24);
    const ty = Math.max(110, Math.min(vh * 0.52, fy0 + (Math.random() - 0.5) * 140));
    if (!(await umbrellaGlide(primary, tx, ty, { isAlive }))) return false;
    primary.setExpr("fly");
    dropGravity(primary, fxLayer);
    return true;
  }

  if (cmd === "dance") {
    primary.setExpr("dance");
    primary.setGround(true);
    primary.dir = 1;
    if (opts.bubble) primary.say(opts.bubble, 1800);
    const baseX = primary.x;
    const baseY = primary.y;
    const tok = primary.token;
    const start = performance.now();
    let lastNote = 0;
    const duration = 4400;
    const ok = await tweenActor(
      primary,
      duration,
      () => {
        const now = performance.now();
        const ph = ((now - start) / 1000) * 4.6;
        primary.x = baseX + Math.sin(ph) * 7;
        primary.y = baseY - Math.abs(Math.sin(ph)) * 8;
        primary.rot = Math.sin(ph) * 9;
        if (now - lastNote > 520) {
          lastNote = now;
          spawnMusicNote(fxLayer, primary.x + (Math.random() - 0.5) * 24, primary.y - 54 * primary.scale);
        }
      },
      tok,
    );
    if (!ok || !isAlive()) return false;
    primary.x = baseX;
    primary.y = baseY;
    primary.rot = 0;
    primary.setExpr("happy");
    primary.sync();
    if (await waitMs(1500, isAlive)) primary.setExpr("idle");
    return isAlive();
  }

  if (cmd === "sit-rest") {
    primary.setGround(true);
    primary.rot = 0;
    primary.setExpr("sit");
    primary.sync();
    speak("Ngồi nghỉ chân xíu~", 2100);
    await squashActor(primary, 0.14);
    if (!isAlive()) return false;
    primary.setLook(-1.6, -0.2);
    primary.sync();
    if (!(await waitMs(1200, isAlive))) {
      primary.setLook(null, null);
      return false;
    }
    primary.setLook(1.6, -0.2);
    primary.sync();
    if (!(await waitMs(1200, isAlive))) {
      primary.setLook(null, null);
      return false;
    }
    primary.setLook(null, null);
    primary.sync();
    return isAlive();
  }

  if (cmd === "nap-here") {
    primary.setGround(true);
    primary.setExpr("sleep");
    primary.rot = primary.dir * 7;
    primary.sync();
    if (!opts.silent || opts.bubble) {
      primary.say(opts.bubble ?? "Chợp mắt xíu nhé...", 1600);
    }
    ctx.startZzzLoop(() => {
      if (!primary.visible || primary.dragging) return null;
      return {
        x: primary.x + (Math.random() - 0.5) * 14,
        y: primary.y - 50 * primary.scale,
      };
    });
    return isAlive();
  }

  return false;
}

/**
 * Subtle 0-disruption idle life tick while perched outside (look around, tiny head tilt, or flip).
 * Keeps the mascot visibly alive between bigger moves without spamming jumps or bubbles.
 */
export async function performMicroGlance(actor: MochiActor, isAlive: () => boolean): Promise<void> {
  if (!actor.visible || actor.dragging) return;
  if (actor.expr !== "idle" && actor.expr !== "sit") return;
  const tok = actor.token;
  const roll = Math.random();
  if (roll < 0.68) {
    const side = Math.random() > 0.5 ? 1 : -1;
    await tweenActor(
      actor,
      380,
      (t) => {
        const e = easeInOut(t);
        actor.rot = side * 5.5 * e;
        actor.setLook(side * actor.dir * 2.1 * e, -0.4 * e);
      },
      tok,
    );
    if (!isAlive() || !(await waitMs(720, () => isAlive() && actor.token === tok))) {
      actor.setLook(null, null);
      return;
    }
    await tweenActor(
      actor,
      480,
      (t) => {
        const e = easeInOut(t);
        actor.rot = side * 5.5 * (1 - 1.7 * e);
        actor.setLook(side * actor.dir * 2.1 * (1 - 1.8 * e), 0);
      },
      tok,
    );
    if (!isAlive() || !(await waitMs(600, () => isAlive() && actor.token === tok))) {
      actor.setLook(null, null);
      return;
    }
    await tweenActor(
      actor,
      340,
      (t) => {
        const e = 1 - easeOut(t);
        actor.rot = -side * 3.8 * e;
      },
      tok,
    );
    actor.rot = 0;
    actor.setLook(null, null);
    actor.sync();
  } else {
    // Calmly flip facing direction with a gentle breathing squash (no idle frog-hopping)
    actor.dir = actor.dir === 1 ? -1 : 1;
    actor.sync();
    await squashActor(actor, 0.08, tok);
  }
}

/**
 * Smoothly glides an already-outside mascot with its mini umbrella onto a visible surface
 * of a newly navigated page so it feels like it follows the user instead of teleporting home.
 */
export async function glideToNewPage(
  ctx: DirectorCtx,
  opts: { silent?: boolean; preferredZone?: SpatialZone | null } = {},
): Promise<boolean> {
  const { primary, fxLayer, isAlive } = ctx;
  ctx.stopZzzLoop();
  ctx.setFramePose({ occupied: false, expr: "idle", showPaws: false, showSillShadow: false });
  ctx.setPresence("outside");

  const surfaces = discoverSurfaces(ctx.getCursor());
  const cards = surfaces.filter(
    (s) =>
      s.kind === "card" ||
      s.kind === "console" ||
      s.kind === "editor" ||
      (s.kind === "ledge" && s.width >= 160 && s.height <= 16),
  );
  const vw0 = window.innerWidth || 1024;
  const vh0 = window.innerHeight || 720;
  const zoneMatches = opts.preferredZone
    ? cards.filter((c) => classifyViewportZone(c.cx, c.top, vw0, vh0) === opts.preferredZone)
    : [];
  const picked = pickRandom(zoneMatches.length && Math.random() < 0.62 ? zoneMatches : cards);
  const floor = getSafeFloorBounds();
  const vw = window.innerWidth || 1024;
  const tx = picked
    ? picked.left + Math.max(26, Math.min(picked.width - 26, picked.width * (0.28 + Math.random() * 0.44)))
    : floor.minX + Math.random() * Math.max(40, floor.maxX - floor.minX);
  const ty = picked ? picked.top : floor.y;

  const fx0 = primary.visible ? primary.x : Math.max(40, vw - 76);
  const fy0 = primary.visible ? Math.min(primary.y, (window.innerHeight || 720) - 80) : 78;
  primary.x = fx0;
  primary.y = fy0;
  primary.scale = getOutScale();
  primary.rot = 0;
  primary.shade = 1;
  primary.anchoredEl = null;
  primary.setClipBelowViewportY(null);
  primary.setGround(false);
  primary.setExpr("fly");
  primary.dir = tx >= fx0 ? 1 : -1;
  primary.setVisible(true);
  primary.sync();
  if (!opts.silent) primary.say("Đi theo cậu nè~", 1600);

  if (!(await umbrellaGlide(primary, tx, ty, { fx: fxLayer, isAlive }))) return false;
  primary.setGround(true);
  primary.anchoredEl = picked?.el ?? null;
  if (picked) primary.anchoredOffsetX = tx - picked.left;
  primary.setExpr("happy");
  primary.sync();
  if (isAlive() && (await waitMs(950, isAlive))) {
    primary.setExpr("idle");
  }
  return isAlive();
}

/* ============================================================
   3. TWO-MASCOT SOCIAL MEETUPS (multi-beat hangouts)
   ============================================================ */

type HangoutBeat = SocialSceneId | "stroll-together" | "code-together";

function buildMeetupPlaylist(primaryScene: SocialSceneId, canStroll: boolean): HangoutBeat[] {
  const combos: Record<SocialSceneId, ReadonlyArray<readonly HangoutBeat[]>> = {
    greet: [
      ["greet", "chat", "highfive"],
      ["greet", "stroll-together", "chat"],
      ["greet", "code-together", "highfive"],
    ],
    chat: [
      ["chat", "code-together", "highfive"],
      ["chat", "stroll-together", "highfive"],
      ["chat", "gift", "hug"],
      ["chat", "dance"],
    ],
    highfive: [
      ["highfive", "chat", "dance"],
      ["highfive", "code-together", "hug"],
    ],
    hug: [
      ["hug", "chat", "gift"],
      ["hug", "stroll-together", "dance"],
    ],
    stack: [
      ["stack", "chat", "highfive"],
      ["stack", "dance", "hug"],
    ],
    chase: [
      ["chase", "chat", "nap"],
      ["chase", "hug", "chat"],
    ],
    dance: [
      ["dance", "chat", "highfive"],
      ["dance", "hug", "gift"],
    ],
    bump: [
      ["bump", "hug", "dance"],
      ["bump", "chat", "highfive"],
    ],
    gift: [
      ["gift", "hug", "chat"],
      ["gift", "dance", "highfive"],
    ],
    nap: [
      ["nap", "chat", "stroll-together"],
      ["nap", "hug"],
    ],
  };
  const chosen = pickRandom(combos[primaryScene]) ?? [primaryScene, "chat", "highfive"];
  const seen = new Set<HangoutBeat>();
  const out: HangoutBeat[] = [];
  for (const raw of chosen) {
    const beat: HangoutBeat = raw === "stroll-together" && !canStroll ? (seen.has("chat") ? "code-together" : "chat") : raw;
    if (!seen.has(beat)) {
      seen.add(beat);
      out.push(beat);
    }
  }
  return out;
}

interface MeetupBeatCtx {
  a: MochiActor;
  b: MochiActor;
  cx: number;
  floor: number;
  scale: number;
  halfRoom: number;
  fxLayer: HTMLElement;
  isAlive: () => boolean;
  usedChatScripts: Set<number>;
}

async function playSocialBeat(beat: HangoutBeat, m: MeetupBeatCtx): Promise<boolean> {
  const { a, b, cx, floor, scale, halfRoom, fxLayer, isAlive, usedChatScripts } = m;

  if (beat === "greet") {
    a.dir = 1;
    b.dir = -1;
    a.setExpr("wave");
    b.setExpr("wave");
    a.say("Chào cậu! Lâu quá mới gặp~", 1900, { offsetX: -32 });
    if (!(await waitMs(480, isAlive))) return false;
    b.say("Ơi! Vào học chung chút nha!", 2000, { offsetX: 32 });
    spawnSparkles(fxLayer, cx, floor - 54 * scale, 7);
    if (!(await waitMs(1100, isAlive))) return false;
    a.setExpr("happy");
    b.setExpr("happy");
    await Promise.all([squashActor(a, 0.12), squashActor(b, 0.12)]);
    return waitMs(1550, isAlive);
  }

  if (beat === "stroll-together") {
    const gap = Math.min(44 * scale, halfRoom * 0.72);
    const shift = Math.min(86, Math.max(36, halfRoom - gap / 2));
    await Promise.all([
      walkSegment(a, cx - shift - gap / 2, floor, { speed: 66 }),
      walkSegment(b, cx - shift + gap / 2, floor, { speed: 66 }),
    ]);
    if (!isAlive()) return false;
    a.say("Đi dạo hóng gió xíu nha~", 2100);
    await Promise.all([
      walkSegment(a, cx + shift - gap / 2, floor, { speed: 66 }),
      walkSegment(b, cx + shift + gap / 2, floor, { speed: 66 }),
    ]);
    if (!isAlive()) return false;
    a.setLook(1.6, -0.3);
    b.setLook(1.6, -0.3);
    a.sync();
    b.sync();
    if (!(await waitMs(520, isAlive))) {
      a.setLook(null, null);
      b.setLook(null, null);
      return false;
    }
    a.setLook(-1.4, -0.2);
    b.setLook(-1.4, -0.2);
    a.sync();
    b.sync();
    if (!(await waitMs(480, isAlive))) {
      a.setLook(null, null);
      b.setLook(null, null);
      return false;
    }
    a.setLook(null, null);
    b.setLook(null, null);
    await Promise.all([
      walkSegment(a, cx - gap / 2, floor, { speed: 66 }),
      walkSegment(b, cx + gap / 2, floor, { speed: 66 }),
    ]);
    if (!isAlive()) return false;
    a.dir = 1;
    b.dir = -1;
    a.setExpr("happy");
    b.setExpr("happy");
    a.sync();
    b.sync();
    return waitMs(450, isAlive);
  }

  if (beat === "code-together") {
    const off = Math.min(38 * scale, halfRoom * 0.8);
    await Promise.all([walkSegment(a, cx - off, floor), walkSegment(b, cx + off, floor)]);
    if (!isAlive()) return false;
    a.dir = 1;
    b.dir = -1;
    a.setExpr("coding");
    b.setExpr("coding");
    a.sync();
    b.sync();
    a.say("Cùng code một chút nhé!", 2200, { offsetX: -24 });
    if (!(await waitMs(550, isAlive))) return false;
    b.say("Okie! Thi xem ai AC trước~", 2200, { offsetX: 24 });
    if (!(await waitMs(2300, isAlive))) return false;
    b.setExpr("thinking");
    b.setLook(-1.4, -0.8);
    b.sync();
    spawnSparkles(fxLayer, a.x + 12 * scale, floor - 46 * scale, 3);
    if (!(await waitMs(850, isAlive))) {
      b.setLook(null, null);
      return false;
    }
    b.setLook(null, null);
    b.setExpr("coding");
    b.sync();
    spawnSparkles(fxLayer, b.x - 12 * scale, floor - 46 * scale, 4);
    if (!(await waitMs(1550, isAlive))) return false;
    a.setExpr("happy");
    b.setExpr("happy");
    a.sync();
    b.sync();
    return true;
  }

  if (beat === "highfive") {
    const span = Math.min(82 * scale, halfRoom);
    const meet = Math.min(30 * scale, span * 0.42);
    const runDist = Math.max(12, span - meet);
    await Promise.all([walkSegment(a, cx - span, floor), walkSegment(b, cx + span, floor)]);
    if (!isAlive()) return false;
    a.dir = 1;
    b.dir = -1;
    a.sync();
    b.sync();
    await Promise.all([
      tweenActor(a, 420, (t) => {
        a.x = cx - span + runDist * t;
        a.y = floor - Math.abs(Math.sin(t * Math.PI * 3)) * 8;
      }),
      tweenActor(b, 420, (t) => {
        b.x = cx + span - runDist * t;
        b.y = floor - Math.abs(Math.sin(t * Math.PI * 3)) * 8;
      }),
    ]);
    if (!isAlive()) return false;
    a.setExpr("highfive");
    b.setExpr("highfive");
    a.setGround(false);
    b.setGround(false);
    await Promise.all([
      tweenActor(a, 240, (t) => {
        a.x = cx - meet + 6 * scale * t;
        a.y = floor - 44 * scale * easeOut(t);
        a.rot = 9 * t;
      }),
      tweenActor(b, 240, (t) => {
        b.x = cx + meet - 6 * scale * t;
        b.y = floor - 44 * scale * easeOut(t);
        b.rot = -9 * t;
      }),
    ]);
    if (!isAlive()) return false;
    spawnRing(fxLayer, cx, floor - 74 * scale, "#facc15");
    spawnSparkles(fxLayer, cx, floor - 74 * scale, 10, "#facc15");
    a.say("AC cả đôi!!", 2000, { offsetX: -18 });
    b.say("Đỉnh quá!!", 2000, { offsetX: 18 });
    if (!(await waitMs(180, isAlive))) return false;
    const landOff = Math.min(50 * scale, halfRoom);
    const startOff = Math.max(10, meet - 6 * scale);
    await Promise.all([
      tweenActor(a, 290, (t) => {
        a.x = cx - startOff - (landOff - startOff) * t;
        a.y = floor - 44 * scale * (1 - t * t);
        a.rot = 9 * (1 - t);
      }),
      tweenActor(b, 290, (t) => {
        b.x = cx + startOff + (landOff - startOff) * t;
        b.y = floor - 44 * scale * (1 - t * t);
        b.rot = -9 * (1 - t);
      }),
    ]);
    if (!isAlive()) return false;
    a.y = floor;
    b.y = floor;
    a.rot = 0;
    b.rot = 0;
    a.setGround(true);
    b.setGround(true);
    a.setExpr("excited");
    b.setExpr("excited");
    await Promise.all([squashActor(a), squashActor(b)]);
    return waitMs(1800, isAlive);
  }

  if (beat === "hug") {
    const off = Math.min(20 * scale, halfRoom * 0.55);
    await Promise.all([walkSegment(a, cx - off, floor), walkSegment(b, cx + off, floor)]);
    if (!isAlive()) return false;
    a.dir = 1;
    b.dir = -1;
    a.setExpr("love");
    b.setExpr("love");
    a.rot = 10;
    b.rot = -10;
    a.sync();
    b.sync();
    a.say("Cảm ơn cậu~", 2300, { offsetX: -18 });
    for (let i = 0; i < 4; i++) {
      if (i === 1) b.say("Quý cậu nhất~", 2200, { offsetX: 18 });
      spawnHearts(fxLayer, cx, floor - 48 * scale, 4);
      if (!(await waitMs(760, isAlive))) {
        a.rot = 0;
        b.rot = 0;
        return false;
      }
    }
    a.rot = 0;
    b.rot = 0;
    a.sync();
    b.sync();
    return true;
  }

  if (beat === "stack") {
    await Promise.all([
      walkSegment(a, cx, floor),
      walkSegment(b, cx + Math.min(26 * scale, halfRoom * 0.65), floor),
    ]);
    if (!isAlive()) return false;
    a.setZ(28);
    b.setZ(34);
    const topA = floor - 52 * scale;
    const sideX = cx + Math.min(22 * scale, halfRoom * 0.58);
    if (!(await climbSegment(b, sideX, topA + 12, "left", { allowSlide: false }))) return false;
    if (!isAlive()) return false;
    if (!(await mantleSegment(b, cx, topA, "left", "up", { fx: fxLayer }))) return false;
    if (!isAlive()) return false;
    b.dir = 1;
    b.setExpr("wave");
    b.sync();
    a.setExpr("happy");
    void squashActor(a, 0.16);
    b.say("Cao quá! Nhìn xa thích ghê!", 2500);
    spawnSparkles(fxLayer, cx, topA - 42 * scale, 6);
    if (!(await waitMs(1800, isAlive))) return false;
    a.say("Cẩn thận kẻo ngã nha~", 1900);
    spawnSparkles(fxLayer, cx, topA - 42 * scale, 4);
    if (!(await waitMs(1800, isAlive))) return false;
    // Climb gently back down so both actors remain side-by-side for subsequent beats
    if (!(await stepSegment(b, sideX, topA + 12, { speed: 68 }))) return false;
    if (!isAlive()) return false;
    if (!(await climbSegment(b, sideX, floor, "left", { allowSlide: false }))) return false;
    if (!isAlive()) return false;
    b.setGround(true);
    await walkSegment(b, cx + Math.min(46 * scale, halfRoom * 0.85), floor);
    a.setZ(30);
    b.setZ(30);
    a.dir = 1;
    b.dir = -1;
    a.setExpr("happy");
    b.setExpr("happy");
    a.sync();
    b.sync();
    return isAlive();
  }

  if (beat === "chase") {
    const chaseSpan = Math.max(40, Math.min(100, halfRoom - 16));
    await Promise.all([
      walkSegment(a, cx - chaseSpan * 0.78, floor),
      walkSegment(b, cx - chaseSpan * 0.22, floor),
    ]);
    if (!isAlive()) return false;
    a.setExpr("sprint");
    b.setExpr("surprised");
    a.say("Đứng lại bắt nè!", 1700);
    b.say("Á chạy thôi!!", 1700);
    const lead = Math.min(20 * scale, chaseSpan * 0.34);
    for (let lap = 0; lap < 3; lap++) {
      const right = lap % 2 === 0;
      const from = right ? -chaseSpan : chaseSpan;
      const to = right ? chaseSpan : -chaseSpan;
      const d: 1 | -1 = right ? 1 : -1;
      a.dir = d;
      b.dir = d;
      if (!isAlive()) return false;
      await Promise.all([
        tweenActor(b, 1250, (t) => {
          b.x = cx + from + (to - from) * t + d * lead;
          b.y = floor - Math.abs(Math.sin(t * Math.PI * 8)) * 7.5;
          b.rot = d * 10;
        }),
        tweenActor(a, 1250, (t) => {
          a.x = cx + from + (to - from) * t - d * lead;
          a.y = floor - Math.abs(Math.sin(t * Math.PI * 8 + 1.2)) * 7;
          a.rot = d * 11;
        }),
      ]);
    }
    if (!isAlive()) return false;
    a.rot = 0;
    b.rot = 0;
    a.y = floor;
    b.y = floor;
    a.setExpr("happy");
    b.setExpr("dizzy");
    a.sync();
    b.sync();
    spawnSweat(fxLayer, b.x + 14 * scale, floor - 44 * scale);
    b.say("Hộc hộc... mệt quá!", 1900, { offsetX: 16 });
    if (!(await waitMs(480, isAlive))) return false;
    a.say("Hihi vui ghê~", 1800, { offsetX: -16 });
    return waitMs(1420, isAlive);
  }

  if (beat === "chat") {
    const avail = CHAT_SCRIPTS.map((_, i) => i).filter((i) => !usedChatScripts.has(i));
    const idx = pickRandom(avail.length ? avail : CHAT_SCRIPTS.map((_, i) => i)) ?? 0;
    usedChatScripts.add(idx);
    const script = CHAT_SCRIPTS[idx] ?? CHAT_SCRIPTS[0];
    a.dir = 1;
    b.dir = -1;
    for (const [whoKey, expr, txt] of script) {
      if (!isAlive()) return false;
      const who = whoKey === "a" ? a : b;
      a.setExpr("idle");
      b.setExpr("idle");
      who.setExpr(expr);
      who.say(txt, 2350, { offsetX: whoKey === "a" ? -20 : 20 });
      if (expr === "excited") spawnSparkles(fxLayer, who.x, who.y - 52 * scale, 6);
      if (expr === "love") spawnHearts(fxLayer, who.x, who.y - 52 * scale, 3);
      if (!(await waitMs(2300, isAlive))) return false;
    }
    return isAlive();
  }

  if (beat === "dance") {
    const step = Math.min(68 * scale, halfRoom * 1.4);
    const sx = cx - step / 2;
    await Promise.all([walkSegment(a, sx, floor), walkSegment(b, sx + step, floor)]);
    if (!isAlive()) return false;
    a.dir = 1;
    b.dir = 1;
    a.setExpr("dance");
    b.setExpr("dance");
    const start = performance.now();
    let lastNote = 0;
    await tweenActor(a, 4400, () => {
      const now = performance.now();
      const ph = ((now - start) / 1000) * 4.6;
      [a, b].forEach((mActor, i) => {
        mActor.x = sx + i * step + Math.sin(ph) * 7;
        mActor.y = floor - Math.abs(Math.sin(ph)) * 9;
        mActor.rot = Math.sin(ph) * 9;
        mActor.sync();
      });
      if (now - lastNote > 480) {
        lastNote = now;
        spawnMusicNote(fxLayer, cx + (Math.random() - 0.5) * 90, floor - 58 * scale);
      }
    });
    if (!isAlive()) return false;
    a.x = sx;
    b.x = sx + step;
    a.y = floor;
    b.y = floor;
    a.rot = 0;
    b.rot = 0;
    a.dir = 1;
    b.dir = -1;
    a.setExpr("excited");
    b.setExpr("excited");
    a.sync();
    b.sync();
    spawnSparkles(fxLayer, cx, floor - 52 * scale, 6);
    return waitMs(1200, isAlive);
  }

  if (beat === "bump") {
    const span = Math.min(92 * scale, halfRoom);
    const runDist = Math.max(18, span - 20 * scale);
    await Promise.all([walkSegment(a, cx - span, floor), walkSegment(b, cx + span, floor)]);
    if (!isAlive()) return false;
    a.dir = 1;
    b.dir = -1;
    a.setExpr("sprint");
    b.setExpr("sprint");
    a.sync();
    b.sync();
    await Promise.all([
      tweenActor(a, 440, (t) => {
        a.x = cx - span + runDist * t;
        a.rot = 11;
      }),
      tweenActor(b, 440, (t) => {
        b.x = cx + span - runDist * t;
        b.rot = -11;
      }),
    ]);
    if (!isAlive()) return false;
    spawnRing(fxLayer, cx, floor - 28 * scale, "#ef4444");
    spawnSparkles(fxLayer, cx, floor - 28 * scale, 9, "#facc15");
    a.setExpr("surprised");
    b.setExpr("surprised");
    a.say("CỤP!!", 900);
    b.say("Ối!!", 900);
    const bounceOff = Math.min(64 * scale, halfRoom);
    await Promise.all([
      jumpArc(a, cx - bounceOff, floor, { h: 38 * scale, ms: 380, fx: fxLayer }),
      jumpArc(b, cx + bounceOff, floor, { h: 38 * scale, ms: 380, fx: fxLayer }),
    ]);
    if (!isAlive()) return false;
    a.setExpr("dizzy");
    b.setExpr("dizzy");
    if (!(await waitMs(1900, isAlive))) return false;
    a.setExpr("happy");
    b.setExpr("happy");
    a.say("Hihi xin lỗi nha!", 1900, { offsetX: -20 });
    if (!(await waitMs(950, isAlive))) return false;
    b.say("Không sao đâu, đầu cậu cứng ghê~", 2000, { offsetX: 20 });
    return waitMs(1250, isAlive);
  }

  if (beat === "gift") {
    a.dir = 1;
    b.dir = -1;
    a.setExpr("gift");
    a.say("Tặng cậu ngôi sao may mắn nè!", 2000, { offsetX: -20 });
    if (!(await waitMs(850, isAlive))) return false;
    a.setExpr("happy");
    const ok = await spawnFlyingStar(fxLayer, a.x, floor - 32 * scale, b.x, floor - 32 * scale, isAlive);
    if (!ok || !isAlive()) return false;
    b.setExpr("excited");
    b.say("Cảm ơn cậu nhiều lắm!!", 2000, { offsetX: 20 });
    spawnSparkles(fxLayer, b.x, b.y - 34 * scale, 10);
    await jumpArc(b, b.x, floor, { h: 26 * scale, ms: 340 });
    if (!isAlive() || !(await waitMs(750, isAlive))) return false;
    b.setExpr("love");
    b.say("Mình giữ cẩn thận nha~", 1900, { offsetX: 20 });
    return waitMs(1350, isAlive);
  }

  if (beat === "nap") {
    const off = Math.min(22 * scale, halfRoom * 0.58);
    await Promise.all([walkSegment(a, cx - off, floor), walkSegment(b, cx + off, floor)]);
    if (!isAlive()) return false;
    a.dir = 1;
    b.dir = -1;
    a.setExpr("sleep");
    b.setExpr("sleep");
    a.rot = 10;
    b.rot = -10;
    a.sync();
    b.sync();
    for (let i = 0; i < 6; i++) {
      spawnZzz(fxLayer, cx + (Math.random() - 0.5) * 18, floor - 52 * scale);
      if (!(await waitMs(1050, isAlive))) {
        a.rot = 0;
        b.rot = 0;
        return false;
      }
    }
    a.rot = 0;
    b.rot = 0;
    a.setExpr("happy");
    b.setExpr("happy");
    a.sync();
    b.sync();
    await Promise.all([squashActor(a, 0.14), squashActor(b, 0.14)]);
    a.say("Ngủ ngon ghê~", 1800, { offsetX: -16 });
    return waitMs(1200, isAlive);
  }

  return isAlive();
}

export async function runSocialMeetup(
  ctx: DirectorCtx,
  peer: { skin: string; name: string },
  requestedScene?: SocialSceneId,
  opts?: { greeting?: string },
): Promise<boolean> {
  const { primary, actorLayer, fxLayer, isAlive } = ctx;
  const surfaces = discoverSurfaces(ctx.getCursor());
  const spot = findWideMeetupSpot(surfaces, 185);
  const scale = getOutScale();
  const vw = window.innerWidth || 1024;
  const cx = Math.max(96, Math.min(vw - 96, spot.x));
  const floor = spot.y;
  const spotLeft = Math.max(40, spot.x - spot.width / 2 + 20);
  const spotRight = Math.min(vw - 40, spot.x + spot.width / 2 - 20);
  const halfRoom = Math.max(38, Math.min(cx - spotLeft, spotRight - cx));
  const primaryScene = requestedScene ?? pickRandom(ALL_SOCIAL_SCENES) ?? "greet";
  const playlist = buildMeetupPlaylist(primaryScene, spot.width >= 240 && halfRoom >= 86);

  // Bring primary mascot out near meetup spot if inside
  if (!primary.visible || ctx.getPresence() === "sill") {
    const outOk = await runFrameMove(ctx, "step-out", {
      silent: true,
      targetX: cx - Math.min(54 * scale, halfRoom),
      targetY: floor,
      exprAfter: "happy",
    });
    if (!outOk || !isAlive()) return false;
    ctx.setFramePose({ occupied: false, expr: "idle", showSillShadow: false, showPaws: false });
  }

  const enterFromRight = cx <= vw * 0.68;
  const spawnX = enterFromRight ? vw + 26 : -26;
  const shortName = peer.name.trim().split(/\s+/).slice(-2).join(" ");
  const visitor = new MochiActor(actorLayer, {
    skin: peer.skin,
    scale,
    x: spawnX,
    y: Math.max(88, floor - 64),
    draggable: false,
    ground: false,
    nametag: shortName,
  });
  ctx.setVisitor(visitor);

  const cleanupVisitor = async () => {
    if (!visitor.el.isConnected) return;
    if (isAlive()) {
      primary.dir = 1;
      visitor.dir = -1;
      visitor.setExpr("wave");
      visitor.say("Hẹn gặp lại nha~", 2100, { offsetX: 20 });
      if (await waitMs(750, isAlive)) {
        primary.setExpr("wave");
        primary.say("Bai bai, học vui nhé~", 2100, { offsetX: -20 });
        await waitMs(1800, isAlive);
      }
    }
    if (visitor.el.isConnected && isAlive()) {
      const exitX = enterFromRight ? vw + 42 : -42;
      await umbrellaGlide(visitor, exitX, Math.max(40, visitor.y - 54), { isAlive });
    }
    visitor.destroy();
    ctx.setVisitor(null);
  };

  try {
    // 1. Visitor glides in gently with mini umbrella while primary walks/climbs (or glides) into position
    const arriveOff = Math.min(62 * scale, halfRoom);
    const targetB = cx + arriveOff;
    const targetA = cx - arriveOff;
    visitor.setExpr("fly");
    visitor.dir = enterFromRight ? -1 : 1;
    const greetText = opts?.greeting?.trim();
    visitor.say(greetText ? `${shortName} bay sang nè!` : `Chào! ${shortName} ghé chơi!`, 2200);
    await Promise.all([
      navigateTo(ctx, targetA, floor, { surfaces, endGround: true, endExpr: "happy" }),
      umbrellaGlide(visitor, targetB, floor, { fx: fxLayer, isAlive }),
    ]);
    if (!isAlive()) return false;
    primary.setGround(true);
    primary.dir = 1;
    primary.rot = 0;
    primary.scale = scale;
    primary.anchoredEl = spot.el;
    primary.anchoredOffsetX = primary.x - (spot.el?.getBoundingClientRect().left ?? 0);
    visitor.setGround(true);
    visitor.dir = -1;
    visitor.rot = 0;
    visitor.setExpr(greetText ? "love" : "happy");
    visitor.sync();
    spawnDust(fxLayer, visitor.x, floor);
    await squashActor(visitor, 0.18);
    if (!isAlive()) return false;

    if (greetText) {
      visitor.say(greetText, 3000, { offsetX: 16 });
      spawnHearts(fxLayer, visitor.x, floor - 44 * scale, 4);
      if (!(await waitMs(1200, isAlive))) return false;
    }

    // 2. Warm arrival wave & settle (unless the opening beat is already "greet")
    if (playlist[0] !== "greet") {
      primary.setExpr("wave");
      visitor.setExpr("wave");
      primary.say(`Ơi ${shortName}! Vào chơi nha~`, 1900, { offsetX: -22 });
      spawnSparkles(fxLayer, cx, floor - 52 * scale, 5);
      if (!(await waitMs(1400, isAlive))) return false;
    }

    // 3. Play 2-3 complementary hangout beats with calm re-spacing pauses between them
    const usedChatScripts = new Set<number>();
    const beatCtx: MeetupBeatCtx = {
      a: primary,
      b: visitor,
      cx,
      floor,
      scale,
      halfRoom,
      fxLayer,
      isAlive,
      usedChatScripts,
    };

    for (let i = 0; i < playlist.length; i++) {
      if (!isAlive()) return false;
      const ok = await playSocialBeat(playlist[i], beatCtx);
      if (!ok || !isAlive()) return false;
      primary.rot = 0;
      visitor.rot = 0;
      primary.y = floor;
      visitor.y = floor;
      primary.setZ(30);
      visitor.setZ(30);
      primary.setLook(null, null);
      visitor.setLook(null, null);
      primary.setGround(true);
      visitor.setGround(true);

      if (i < playlist.length - 1) {
        const restOff = Math.min(52 * scale, halfRoom);
        await Promise.all([
          walkSegment(primary, cx - restOff, floor),
          walkSegment(visitor, cx + restOff, floor),
        ]);
        if (!isAlive()) return false;
        primary.dir = 1;
        visitor.dir = -1;
        primary.setExpr("happy");
        visitor.setExpr("happy");
        primary.sync();
        visitor.sync();
        const pauseMs = 1100 + Math.round(Math.random() * 500);
        if (!(await waitMs(pauseMs, isAlive))) return false;
      }
    }

    if (isAlive()) {
      primary.dir = 1;
      primary.rot = 0;
      primary.setZ(30);
      if (spot.el?.isConnected) {
        primary.anchoredEl = spot.el;
        primary.anchoredOffsetX = primary.x - spot.el.getBoundingClientRect().left;
      }
      primary.sync();
    }
    return isAlive();
  } finally {
    await cleanupVisitor();
    if (isAlive()) {
      primary.setExpr("idle");
      primary.setZ(30);
      primary.sync();
    }
  }
}

/* ============================================================
   4. DIRECT POINTER INTERACTION (DRAG / SHAKE / POKE / DBLCLICK)
   ============================================================ */

export interface AiMascotDecision {
  speak: boolean;
  action: "point_line" | "wave" | WebMoveId;
  expr: MochiExpr;
  line: number | null;
  targetText: string | null;
  message: string;
}

/**
 * Flies the mascot smoothly via mini umbrella right beside a specific code line in the active editor,
 * highlights that line with a brief golden FX pulse (without editing the DOM/code), and shows a short note.
 */
export async function runPointToLine(
  ctx: DirectorCtx,
  lineNumber: number,
  expr: MochiExpr,
  message: string,
): Promise<boolean> {
  const { primary, fxLayer, isAlive } = ctx;
  const anchor = findCodeLineAnchor(lineNumber);
  if (!anchor) return false;

  const scale = getOutScale();
  const vw = window.innerWidth || 1024;
  const vh = window.innerHeight || 720;

  // Prefer hovering to the right of the line's text so the mascot never covers the buggy code itself
  const roomRight = anchor.editorRight - anchor.textEndX;
  let targetX: number;
  let faceDir: 1 | -1;
  if (roomRight >= 64) {
    targetX = Math.min(vw - 34, anchor.textEndX + 34);
    faceDir = -1; // face left toward the bug
  } else if (anchor.editorLeft >= 68) {
    targetX = Math.max(30, anchor.editorLeft - 24);
    faceDir = 1; // face right toward the line number
  } else {
    targetX = Math.min(vw - 38, Math.max(38, anchor.rowLeft + anchor.rowWidth * 0.65));
    faceDir = -1;
  }
  const targetY = Math.min(vh - 28, Math.max(96, anchor.rowTop + anchor.rowHeight + 10));

  if (!primary.visible || ctx.getPresence() === "sill") {
    const outOk = await runFrameMove(ctx, "step-out", {
      silent: true,
      targetX,
      targetY,
      exprAfter: expr,
    });
    if (!outOk || !isAlive()) return false;
  } else {
    if (!(await navigateTo(ctx, targetX, targetY, { endGround: false }))) return false;
  }

  primary.x = targetX;
  primary.y = targetY;
  primary.rot = 0;
  primary.dir = faceDir;
  primary.setGround(false);
  primary.setExpr(expr);
  primary.sync();

  // Visual highlight pulse over the exact line + ring next to the mascot's glance
  spawnLinePing(fxLayer, anchor.rowLeft, anchor.rowTop, anchor.rowWidth, anchor.rowHeight);
  const ringX = faceDir === -1 ? Math.max(anchor.rowLeft, targetX - 24) : anchor.rowLeft + 8;
  spawnRing(fxLayer, ringX, anchor.rowTop + anchor.rowHeight / 2, "#f59e0b");
  spawnSparkles(fxLayer, ringX, anchor.rowTop + anchor.rowHeight / 2, 5, "#facc15");
  await squashActor(primary, 0.16);
  if (!isAlive()) return false;

  if (message) {
    primary.say(message, 6600, { place: "auto" });
  }
  await waitMs(6400, isAlive);
  if (isAlive() && primary.expr === expr) {
    primary.setExpr("idle");
  }
  return isAlive();
}

interface EnjoySnackOpts {
  snackId?: SnackId;
  emoji: string;
  energyGain: number;
  calmNightMin?: number;
  isFull?: boolean;
  compact?: boolean;
  droppedEl?: HTMLElement | null;
  onConsumed?: () => void;
  restoreIdle?: boolean;
}

/**
 * Shared expressive eating/drinking/savoring sequence for all 3 snacks:
 *   - cookie: cradled 3-4 crunchy bites shrinking in Mochi's paws + flying golden crumbs + puffed cheeks
 *   - matcha: warm sips + blissful boba chewing + matcha sparkles
 *   - coffee: gentle steam & sips -> sudden wide-eyed caffeine spark with ring + lightning bolts
 */
async function runEnjoySnack(
  actor: MochiActor,
  fxLayer: HTMLElement,
  isAlive: () => boolean,
  presence: PresenceState,
  opts: EnjoySnackOpts,
): Promise<boolean> {
  const tok = actor.token;
  const alive = () => isAlive() && actor.token === tok;
  const s = actor.scale;
  const snackId: SnackId = opts.snackId ?? (opts.emoji === "🍵" ? "matcha" : opts.emoji === "☕" ? "coffee" : "cookie");
  const compact = Boolean(opts.compact);
  const calmNightMin = opts.calmNightMin ?? 0;
  const mouthX = () => actor.x;
  const mouthY = () => actor.y - 28 * s;

  try {
    // 1. Pick up from the ledge/floor if dropped, or flash sparkly excitement right after catching
    if (opts.droppedEl) {
      const leanDir = actor.dir;
      const okPick = await tweenActor(
        actor,
        150,
        (t) => {
          const e = Math.sin(t * Math.PI);
          actor.rot = leanDir * 11 * e;
          actor.sx = 1 + 0.06 * e;
          actor.sy = 1 - 0.06 * e;
        },
        tok,
      );
      if (!okPick || !alive()) return false;
      opts.droppedEl.classList.add("is-eating");
      opts.droppedEl.remove();
      opts.onConsumed?.();
    }

    actor.setHeldSnack(opts.emoji, 1.02);
    actor.rot = 0;
    actor.setExpr("excited");
    actor.setGait(null);
    actor.sync();
    spawnSparkles(fxLayer, mouthX(), mouthY() - 6, 4);
    await squashActor(actor, 0.14);
    if (!(await waitMs(compact ? 140 : 210, alive))) return false;

    // 2. Snack-specific eating / sipping sequence
    if (snackId === "cookie") {
      const bites = compact ? [1.0, 0.68, 0.36] : [1.0, 0.78, 0.56, 0.34];
      actor.setExpr("eat");
      actor.setGait("munch");
      if (!compact) actor.say("Rộp rộp~", 950);
      for (let i = 0; i < bites.length; i++) {
        actor.setHeldSnack(opts.emoji, bites[i]);
        actor.rot = (i % 2 === 0 ? 1 : -1) * 4.5;
        actor.sync();
        spawnCrumbs(fxLayer, mouthX(), mouthY(), ["#d97706", "#f59e0b", "#92400e", "#fcd34d"], compact ? 4 : 5);
        await squashActor(actor, 0.14);
        if (!(await waitMs(compact ? 190 : 270, alive))) return false;
      }
      actor.setHeldSnack(null);
    } else if (snackId === "matcha") {
      const rounds = compact ? 1 : 2;
      for (let i = 0; i < rounds; i++) {
        actor.setHeldSnack(opts.emoji, i === 0 ? 1.04 : 0.94);
        actor.setExpr("eat");
        actor.setGait("sip");
        actor.rot = actor.dir * -4;
        actor.sx = 0.97;
        actor.sy = 1.04;
        actor.sync();
        if (i === 0 && !compact) actor.say("Sột soạt~", 900);
        spawnSteamWisp(fxLayer, mouthX(), mouthY() - 8, "rgba(74, 222, 128, 0.72)");
        spawnSparkles(fxLayer, mouthX(), mouthY() - 4, 3, "#4ade80");
        if (!(await waitMs(compact ? 380 : 520, alive))) return false;

        // Blissful boba-chewing pause between sips
        actor.setHeldSnack(opts.emoji, i === 0 ? 0.94 : 0.84);
        actor.setGait("munch");
        actor.rot = actor.dir * 3.5;
        actor.sx = 1.03;
        actor.sy = 0.97;
        actor.sync();
        spawnHearts(fxLayer, actor.x, actor.y - 44 * s, 2);
        if (!(await waitMs(compact ? 340 : 490, alive))) return false;
      }
      actor.setHeldSnack(null);
    } else {
      // Coffee: blow steam -> warm sips -> sudden wide-eyed caffeine boost!
      actor.setExpr("eat");
      actor.setGait("sip");
      actor.setHeldSnack(opts.emoji, 1.02);
      actor.sync();
      if (!compact) {
        actor.say("Phù... thơm quá~", 900);
        spawnSteamWisp(fxLayer, mouthX() - 4, mouthY() - 9, "rgba(245, 158, 11, 0.82)");
        spawnSteamWisp(fxLayer, mouthX() + 5, mouthY() - 12, "rgba(148, 163, 184, 0.75)");
        if (!(await waitMs(360, alive))) return false;
      }
      const sips = compact ? 1 : 2;
      for (let i = 0; i < sips; i++) {
        actor.setGait("sip");
        actor.rot = actor.dir * -4.5;
        actor.sync();
        spawnSteamWisp(fxLayer, mouthX(), mouthY() - 10, "rgba(245, 158, 11, 0.78)");
        if (!(await waitMs(compact ? 400 : 520, alive))) return false;

        actor.setGait("savor");
        actor.rot = actor.dir * 4;
        actor.sync();
        if (!(await waitMs(compact ? 180 : 280, alive))) return false;
      }
      actor.setHeldSnack(null);
    }

    // 3. Afterglow / savoring moment (or energetic caffeine zing for coffee)
    actor.rot = 0;
    actor.sx = 1;
    actor.sy = 1;
    const baseY = actor.y;

    let line: string;
    if (snackId === "coffee" || calmNightMin > 0) {
      line = `+${opts.energyGain} pin! Tỉnh táo ${calmNightMin || 30}p!!`;
    } else if (opts.isFull) {
      line = snackId === "matcha" ? `+${opts.energyGain} pin! No căng matcha luôn~` : `+${opts.energyGain} pin! No căng bụng luôn~`;
    } else {
      line = snackId === "matcha" ? `+${opts.energyGain} pin! Ngon xỉu luôn~` : `+${opts.energyGain} pin! Ngon quá~`;
    }
    actor.say(line, 2100);

    if (snackId === "coffee") {
      actor.setExpr("excited");
      actor.setGait(null);
      actor.sync();
      spawnRing(fxLayer, actor.x, actor.y - 38 * s, "#facc15");
      spawnBolt(fxLayer, actor.x - 16 * s, actor.y - 52 * s);
      spawnBolt(fxLayer, actor.x + 16 * s, actor.y - 52 * s);
      spawnSparkles(fxLayer, actor.x, actor.y - 42 * s, 8, "#f59e0b");
      const okZing = await tweenActor(
        actor,
        340,
        (t) => {
          actor.rot = Math.sin(t * Math.PI * 4) * 9.5;
          actor.y = baseY - Math.abs(Math.sin(t * Math.PI * 2)) * 5.5;
        },
        tok,
      );
      actor.y = baseY;
      actor.rot = 0;
      actor.sync();
      if (!okZing || !alive()) return false;
      await squashActor(actor, 0.2);
      if (!(await waitMs(compact ? 420 : 880, alive))) return false;
    } else {
      actor.setExpr("eat");
      actor.setGait("savor");
      actor.sync();
      spawnHearts(fxLayer, actor.x, actor.y - 44 * s, compact ? 3 : 5);
      if (!compact) spawnMusicNote(fxLayer, actor.x + actor.dir * 16 * s, actor.y - 50 * s);
      const okSavor = await tweenActor(
        actor,
        compact ? 520 : 1020,
        (t) => {
          const cycles = compact ? 1.5 : 2.5;
          actor.rot = Math.sin(t * Math.PI * 2 * cycles) * 6.5;
          actor.y = baseY - Math.abs(Math.sin(t * Math.PI * 2 * cycles)) * 2;
        },
        tok,
      );
      actor.y = baseY;
      actor.rot = 0;
      actor.sync();
      if (!okSavor || !alive()) return false;
    }

    actor.setGait(null);
    if (opts.restoreIdle !== false && alive()) {
      actor.setExpr(presence === "sill" ? "sit" : "idle");
    }
    return alive();
  } finally {
    if (alive()) {
      actor.setHeldSnack(null);
      actor.setGait(null);
      actor.rot = 0;
      actor.sx = 1;
      actor.sy = 1;
      actor.sync();
    }
  }
}

/**
 * Tosses a snack emoji along a gentle arc toward the visible mascot, then plays its eat/sip/savor sequence.
 */
export async function runFeedSnack(
  ctx: DirectorCtx,
  emoji: string,
  energyGain: number,
  calmNightMin = 0,
  opts: { snackId?: SnackId; isFull?: boolean } = {},
): Promise<boolean> {
  const { primary, fxLayer, isAlive } = ctx;
  if (!primary.visible) return false;
  const vw = window.innerWidth || 1024;
  const dir: 1 | -1 = primary.x > vw * 0.72 ? -1 : primary.x < vw * 0.28 ? 1 : primary.dir;
  primary.dir = dir;
  primary.rot = 0;
  primary.setExpr("surprised");
  primary.sync();

  const fromX = Math.max(24, Math.min(vw - 24, primary.x + dir * 92));
  const fromY = Math.max(64, primary.y - 88);
  const ok = await spawnFlyingEmoji(fxLayer, fromX, fromY, primary.x, primary.y - 28 * primary.scale, emoji, isAlive);
  if (!ok || !isAlive()) return false;

  return runEnjoySnack(primary, fxLayer, isAlive, ctx.getPresence(), {
    snackId: opts.snackId,
    emoji,
    energyGain,
    calmNightMin,
    isFull: opts.isFull,
    compact: false,
    restoreIdle: true,
  });
}

export interface SnackLandingSpot {
  x: number;
  startY: number;
  landY: number;
  anchoredEl: HTMLElement | null;
  anchoredOffsetX: number;
}

/**
 * Finds the highest walkable card/ledge edge directly beneath (clientX, clientY), falling back to the safe floor.
 */
export function findSnackLandingSpot(clientX: number, clientY: number): SnackLandingSpot {
  const vw = window.innerWidth || 1024;
  const floor = getSafeFloorBounds();
  const minX = Math.max(28, floor.minX);
  const maxX = Math.max(minX + 16, Math.min(vw - 28, floor.maxX));
  const x = Math.max(minX, Math.min(maxX, clientX));
  const startY = Math.max(56, Math.min(floor.y, clientY));

  const surfaces = discoverSurfaces(null);
  let best: PageSurface | null = null;
  for (const s of surfaces) {
    if (s.width < 48) continue;
    if (x < s.left + 12 || x > s.right - 12) continue;
    if (s.top < startY - 16 || s.top > floor.y) continue;
    if (!best || s.top < best.top) best = s;
  }

  return {
    x,
    startY,
    landY: best ? best.top : floor.y,
    anchoredEl: best ? best.el : null,
    anchoredOffsetX: best ? x - best.left : 0,
  };
}

export interface DroppedSnackTarget {
  snackId: SnackId;
  x: number;
  y: number;
  emoji: string;
  name: string;
  energyGain: number;
  calmNightMin: number;
  isFull?: boolean;
  el: HTMLElement;
  anchoredEl: HTMLElement | null;
  anchoredOffsetX: number;
  isFirstInBatch: boolean;
  hasMoreAfter: boolean;
  onConsumed: () => void;
}

/**
 * Brings Mochi out if inside, walks/climbs/glides briskly to a dropped snack, nibbles it up, and celebrates.
 */
export async function runWalkToAndEatSnack(ctx: DirectorCtx, target: DroppedSnackTarget): Promise<boolean> {
  const { primary, fxLayer, isAlive } = ctx;
  const vw = window.innerWidth || 1024;

  const refreshPos = () => {
    if (target.anchoredEl?.isConnected) {
      const r = target.anchoredEl.getBoundingClientRect();
      if (r.width > 0) {
        target.x = Math.max(r.left + 12, Math.min(r.right - 12, r.left + target.anchoredOffsetX));
        target.y = r.top;
      }
    }
  };
  refreshPos();

  if (!primary.visible || ctx.getPresence() !== "outside") {
    const outOk = await runFrameMove(ctx, "step-out", {
      bubble: `Ơ mùi ${target.name.toLowerCase()}!!`,
      exprAfter: "excited",
    });
    if (!outOk || !isAlive()) return false;
  } else if (target.isFirstInBatch) {
    primary.dir = target.x >= primary.x ? 1 : -1;
    primary.rot = 0;
    primary.setExpr("excited");
    primary.setLook(null, null);
    primary.say(`Ôi ${target.emoji} kìa!!`, 1250);
    primary.sync();
    await squashActor(primary, 0.16);
    if (!isAlive()) return false;
  }

  refreshPos();
  const surfaces = discoverSurfaces(null);
  const standOff = Math.round(24 * primary.scale);
  const preferLeft = primary.x <= target.x;
  let standX = preferLeft ? target.x - standOff : target.x + standOff;
  if (standX < 28) standX = target.x + standOff;
  else if (standX > vw - 28) standX = target.x - standOff;
  standX = Math.max(28, Math.min(vw - 28, standX));

  const moved = await navigateTo(ctx, standX, target.y, {
    surfaces,
    endGround: true,
    endExpr: "happy",
    brisk: true,
  });
  if (!moved || !isAlive()) return false;

  refreshPos();
  primary.dir = target.x >= primary.x ? 1 : -1;
  primary.rot = 0;
  primary.setGround(true);
  primary.setLook(null, null);
  primary.anchoredEl = target.anchoredEl;
  if (target.anchoredEl?.isConnected) {
    primary.anchoredOffsetX = primary.x - target.anchoredEl.getBoundingClientRect().left;
  }
  primary.setExpr("happy");
  primary.sync();

  return runEnjoySnack(primary, fxLayer, isAlive, ctx.getPresence(), {
    snackId: target.snackId,
    emoji: target.emoji,
    energyGain: target.energyGain,
    calmNightMin: target.calmNightMin,
    isFull: target.isFull,
    compact: target.hasMoreAfter,
    droppedEl: target.el,
    onConsumed: target.onConsumed,
    restoreIdle: !target.hasMoreAfter,
  });
}

/**
 * Calmly walks/climbs/glides onto the top edge of the CodeLab console (or editor fallback) and peers down on error.
 */
export async function runConsolePeekError(ctx: DirectorCtx): Promise<boolean> {
  const { primary, isAlive } = ctx;
  if (!primary.visible) return false;
  const surfaces = discoverSurfaces(ctx.getCursor());
  const target = surfaces.find((s) => s.kind === "console") ?? surfaces.find((s) => s.kind === "editor");
  if (!target || target.width < 80) return false;

  const offset = Math.max(40, Math.min(target.width - 40, target.width * 0.25));
  const moved = await navigateTo(ctx, target.left + offset, target.top, {
    surfaces,
    endGround: true,
    endExpr: "thinking",
  });
  if (!moved || !isAlive()) return false;

  primary.anchoredEl = target.el;
  primary.anchoredOffsetX = primary.x - target.el.getBoundingClientRect().left;
  primary.setGround(true);
  primary.rot = 0;
  primary.setExpr("thinking");
  primary.setLook(0, 1.8);
  primary.sync();
  primary.say("Ơ Console báo lỗi kìa, xem dòng đầu nhé~", 2800);
  await waitMs(2500, isAlive);
  primary.setLook(null, null);
  if (isAlive() && primary.expr === "thinking") primary.setExpr("idle");
  return isAlive();
}

/**
 * Executes an AI-chosen action & optional short witty message on the live stage.
 */
export async function runAiAction(ctx: DirectorCtx, decision: AiMascotDecision): Promise<boolean> {
  const { primary, fxLayer, isAlive } = ctx;
  const msg = decision.speak ? decision.message : "";

  if (decision.action === "point_line" && decision.line !== null) {
    const pointed = await runPointToLine(ctx, decision.line, decision.expr, msg);
    if (pointed) return true;
  }

  // If the AI picked a short heading/phrase on the page, hop/fly right onto it!
  let targetSurface: PageSurface | null = null;
  if (decision.targetText) {
    const el = findTextTargetElement(decision.targetText);
    if (el) {
      const r = el.getBoundingClientRect();
      targetSurface = {
        el,
        kind: el.tagName === "BUTTON" || el.tagName === "A" ? "button" : "card",
        left: r.left,
        right: r.right,
        top: r.top,
        bottom: r.bottom,
        width: r.width,
        height: r.height,
        cx: r.left + r.width / 2,
        cy: r.top + r.height / 2,
      };
    }
  }

  if (decision.action === "wave") {
    if (!primary.visible) {
      return runFrameMove(ctx, "peek-bottom", { bubble: msg, silent: !msg });
    }
    primary.setExpr("wave");
    if (msg) primary.say(msg, 3800);
    spawnSparkles(fxLayer, primary.x, primary.y - 46 * primary.scale, 5);
    await waitMs(1800, isAlive);
    if (isAlive()) primary.setExpr("idle");
    return isAlive();
  }

  if (decision.action === "nap-here") {
    return runWebMove(ctx, "nap-here", { bubble: msg || undefined, silent: !msg });
  }

  const webCmd: WebMoveId = decision.action === "point_line" ? "code" : decision.action;
  const ok = await runWebMove(ctx, webCmd, {
    target: targetSurface,
    silent: true,
  });
  if (!ok || !isAlive()) return false;
  if (decision.expr && decision.expr !== "idle") {
    primary.setExpr(decision.expr);
  }
  if (msg) {
    primary.say(msg, 4200, { place: "auto" });
    spawnSparkles(fxLayer, primary.x, primary.y - 46 * primary.scale, 4);
  }
  return isAlive();
}

export function attachActorInteractions(
  actor: MochiActor,
  fxLayer: HTMLElement,
  callbacks: {
    onInterrupt: () => void;
    onPoke: () => void;
    onDoubleClick: () => void;
    onReturnHome: (source?: "contextmenu" | "drop") => void;
    onDragEnd: (info?: { dizzy: boolean }) => void;
    onShake?: () => void;
    getAnchorEl: () => HTMLElement | null;
  },
): () => void {
  const hitbox = actor.hitbox;
  if (!hitbox) return () => {};

  let downX = 0;
  let downY = 0;
  let lastX = 0;
  let lastT = 0;
  let lastDir = 0;
  let shakeCount = 0;
  let moved = false;
  let pointerId: number | null = null;
  let clickTimer: number | null = null;

  const onPointerDown = (e: PointerEvent) => {
    if (e.button !== 0 || !actor.visible) return;
    e.stopPropagation();
    e.preventDefault();
    pointerId = e.pointerId;
    downX = e.clientX;
    downY = e.clientY;
    lastX = e.clientX;
    lastT = performance.now();
    lastDir = 0;
    shakeCount = 0;
    moved = false;
    hitbox.setPointerCapture?.(e.pointerId);
  };

  const onPointerMove = (e: PointerEvent) => {
    if (pointerId !== e.pointerId) return;
    if (!moved && Math.hypot(e.clientX - downX, e.clientY - downY) >= 6) {
      moved = true;
      callbacks.onInterrupt();
      actor.cancel();
      actor.dragging = true;
      actor.anchoredEl = null;
      actor.setClipBelowViewportY(null);
      actor.setZ(60);
      actor.setGround(false);
      actor.el.classList.add("is-dragging");
      actor.setExpr("dangling");
      actor.say("Á! Đừng thả cao quá!", 1200);
    }
    if (!moved) return;
    const now = performance.now();
    const dx = e.clientX - lastX;
    const vx = dx / Math.max(1, now - lastT);
    if (Math.abs(dx) >= 10) {
      const dir = dx > 0 ? 1 : -1;
      if (lastDir !== 0 && dir !== lastDir) {
        shakeCount++;
        if (shakeCount === 4) {
          actor.setExpr("dizzy");
          actor.say("Chóng mặt quááá~", 1200);
          callbacks.onShake?.();
        }
      }
      lastDir = dir;
    }
    lastX = e.clientX;
    lastT = now;

    const vw = window.innerWidth || 1024;
    const vh = window.innerHeight || 720;
    actor.x = Math.max(22, Math.min(vw - 22, e.clientX));
    actor.y = Math.max(40, Math.min(vh - 18, e.clientY + 18));
    actor.rot = Math.max(-32, Math.min(32, -vx * 22));
    actor.sync();
  };

  const finishPointer = (e: PointerEvent) => {
    if (pointerId !== e.pointerId) return;
    pointerId = null;
    try {
      hitbox.releasePointerCapture?.(e.pointerId);
    } catch {
      /* ignore */
    }
    if (!moved) {
      // Distinguish single click (poke) vs double click (dance)
      if (clickTimer !== null) {
        window.clearTimeout(clickTimer);
        clickTimer = null;
        callbacks.onDoubleClick();
      } else {
        clickTimer = window.setTimeout(() => {
          clickTimer = null;
          callbacks.onPoke();
        }, 220);
      }
      return;
    }

    actor.dragging = false;
    actor.el.classList.remove("is-dragging");
    actor.setZ(30);
    actor.rot = 0;

    // Dropping close to the Topbar avatar frame dives right back home!
    const anchorRect = getAnchorRect(callbacks.getAnchorEl());
    if (anchorRect && Math.hypot(actor.x - anchorRect.cx, actor.y - anchorRect.cy) <= 68) {
      callbacks.onReturnHome("drop");
      return;
    }

    const dizzy = shakeCount >= 4;
    dropGravity(actor, fxLayer, {
      dizzyOnLand: dizzy,
      onLand: () => callbacks.onDragEnd({ dizzy }),
    });
  };

  const onContextMenu = (e: MouseEvent) => {
    if (!actor.visible) return;
    e.preventDefault();
    e.stopPropagation();
    callbacks.onReturnHome("contextmenu");
  };

  hitbox.addEventListener("pointerdown", onPointerDown);
  window.addEventListener("pointermove", onPointerMove, { passive: true });
  window.addEventListener("pointerup", finishPointer);
  window.addEventListener("pointercancel", finishPointer);
  hitbox.addEventListener("contextmenu", onContextMenu);

  return () => {
    if (clickTimer !== null) window.clearTimeout(clickTimer);
    hitbox.removeEventListener("pointerdown", onPointerDown);
    window.removeEventListener("pointermove", onPointerMove);
    window.removeEventListener("pointerup", finishPointer);
    window.removeEventListener("pointercancel", finishPointer);
    hitbox.removeEventListener("contextmenu", onContextMenu);
  };
}

const RANK_META: Record<number, { medal: string; border: string; bg: string; color: string; fallbackSkin: string }> = {
  1: { medal: "👑", border: "#f59e0b", bg: "linear-gradient(135deg,#fef3c7,#fbbf24)", color: "#451a03", fallbackSkin: "wizard" },
  2: { medal: "🥈", border: "#94a3b8", bg: "linear-gradient(135deg,#f8fafc,#cbd5e1)", color: "#0f172a", fallbackSkin: "knight" },
  3: { medal: "🥉", border: "#d97706", bg: "linear-gradient(135deg,#ffedd5,#fdba74)", color: "#431407", fallbackSkin: "astro" },
};

function sanitizeAvatarUrl(raw: string | undefined): string {
  if (!raw) return "";
  try {
    const u = new URL(raw, window.location.origin);
    if (u.protocol === "https:" || u.protocol === "http:") return u.href;
  } catch {
    /* ignore */
  }
  return "";
}

/**
 * Non-blocking Top 1–3 classroom arrival parade:
 * - Classmate Top 1–3 jogs onto the bottom floor with a crown badge & avatar chip.
 * - The viewer's mascot runs out to welcome & admire them, then encourages the viewer
 *   to keep coding to reach the top too.
 * - For the honouree themselves, their mascot celebrates their rank warmly.
 */
export async function runTopArrivalParade(
  ctx: DirectorCtx,
  honouree: {
    fullName: string;
    rank: number;
    xp: number;
    avatarUrl?: string;
    selectedMascot?: string | null;
    selfCard?: boolean;
  },
  opts?: { returnInsideAfter?: boolean },
): Promise<boolean> {
  const { primary, actorLayer, fxLayer, isAlive } = ctx;
  const vw = window.innerWidth || 1024;
  const vh = window.innerHeight || 720;
  const scale = getOutScale();
  const rank = Math.max(1, Math.min(3, Math.trunc(honouree.rank || 1)));
  const meta = RANK_META[rank] ?? RANK_META[1];
  const shortName = honouree.fullName.trim().split(/\s+/).slice(-2).join(" ") || "Bạn";
  const floor = Math.max(180, vh - 62);
  const cx = Math.max(140, Math.min(vw - 140, vw * 0.5));
  const halfRoom = Math.max(46, Math.min(82, (vw - 200) * 0.25));

  const glideOutTo = async (targetX: number, targetY: number): Promise<boolean> => {
    const ar = getAnchorRect(ctx.getAnchorEl());
    primary.x = ar ? ar.cx : vw - 60;
    primary.y = ar ? ar.bottom + 8 : 64;
    primary.scale = scale;
    primary.rot = 0;
    primary.setVisible(true);
    ctx.setPresence("outside");
    ctx.setFramePose({ occupied: false, expr: "idle", showSillShadow: false, showPaws: false });
    primary.sync();
    return await umbrellaGlide(primary, targetX, targetY, { brisk: true, fx: fxLayer, isAlive });
  };

  const glideBackInside = async (): Promise<void> => {
    const ar = getAnchorRect(ctx.getAnchorEl());
    if (ar) {
      await umbrellaGlide(primary, ar.cx, ar.bottom + 8, { brisk: true, isAlive });
    }
    if (isAlive()) {
      primary.setVisible(false);
      ctx.setPresence("inside");
      ctx.setFramePose({ occupied: true, expr: "happy", showSillShadow: false, showPaws: false });
    }
  };

  // Self-celebration when the logged-in student is in Top 3!
  if (honouree.selfCard) {
    if (!primary.visible || ctx.getPresence() === "sill") {
      const outOk = await glideOutTo(cx, floor);
      if (!outOk || !isAlive()) return false;
    }
    primary.rot = 0;
    primary.setGround(true);
    primary.setExpr("excited");
    primary.say(`Whoa!! Cậu đang ở Top #${rank} tuần này luôn đó!! Đỉnh quá đi!! ${meta.medal}✨`, 3800);
    spawnRing(fxLayer, primary.x, primary.y - 44 * primary.scale, meta.border);
    spawnSparkles(fxLayer, primary.x, primary.y - 48 * primary.scale, 12);
    spawnHearts(fxLayer, primary.x, primary.y - 52 * primary.scale, 5);
    await squashActor(primary, 0.24);
    if (!(await waitMs(3500, isAlive))) return false;
    if (opts?.returnInsideAfter && isAlive()) {
      await glideBackInside();
    } else if (isAlive()) {
      primary.setExpr("idle");
    }
    return true;
  }

  // Classmate Top 1–3 arrival parade!
  const enterFromLeft = true;
  const spawnX = -48;
  const exitX = vw + 56;
  const vipSkin = normalizeMascotId(honouree.selectedMascot) ?? meta.fallbackSkin;
  const vipX = cx - Math.min(58 * scale, halfRoom);
  const hostX = cx + Math.min(58 * scale, halfRoom);

  const visitor = new MochiActor(actorLayer, {
    skin: vipSkin,
    scale: Math.max(0.76, scale * 1.06),
    x: spawnX,
    y: floor,
    draggable: false,
    ground: true,
    nametag: `${meta.medal} Top #${rank} · ${shortName}`,
  });
  visitor.el.dataset.topArrivalVisitor = String(rank);
  visitor.el.style.pointerEvents = "none";

  // Upgrade the nametag pill with rank metallic styling + tiny round avatar thumbnail.
  if (visitor.nametagEl) {
    visitor.nametagEl.style.background = meta.bg;
    visitor.nametagEl.style.color = meta.color;
    visitor.nametagEl.style.border = `1.5px solid ${meta.border}`;
    visitor.nametagEl.style.boxShadow = `0 4px 12px rgba(0,0,0,0.22)`;
    visitor.nametagEl.style.fontWeight = "800";
    visitor.nametagEl.style.display = "inline-flex";
    visitor.nametagEl.style.alignItems = "center";
    visitor.nametagEl.style.gap = "5px";
    visitor.nametagEl.style.padding = "2px 8px";
    visitor.nametagEl.style.whiteSpace = "nowrap";
    visitor.nametagEl.style.maxWidth = "none";
    visitor.nametagEl.style.overflow = "visible";
    const safeAvatar = sanitizeAvatarUrl(honouree.avatarUrl);
    if (safeAvatar) {
      const img = document.createElement("img");
      img.src = safeAvatar;
      img.alt = "";
      img.style.width = "16px";
      img.style.height = "16px";
      img.style.borderRadius = "9999px";
      img.style.objectFit = "cover";
      img.style.border = "1px solid rgba(255,255,255,0.85)";
      img.onerror = () => img.remove();
      visitor.nametagEl.prepend(img);
    }
  }
  ctx.setVisitor(visitor);

  const jogTo = async (actor: MochiActor, targetX: number, targetY: number, durationMs: number, withTrail: boolean) => {
    const startX = actor.x;
    const startY = actor.y;
    actor.dir = targetX >= startX ? 1 : -1;
    actor.setGait("walk");
    let lastTrailAt = 0;
    const started = performance.now();
    await new Promise<void>((resolve) => {
      const step = (now: number) => {
        if (!isAlive() || !actor.el.isConnected) {
          resolve();
          return;
        }
        const t = Math.min(1, (now - started) / durationMs);
        const eased = easeOut(t);
        actor.x = startX + (targetX - startX) * eased;
        actor.y = startY + (targetY - startY) * eased - Math.abs(Math.sin(t * Math.PI * 4)) * 10;
        actor.sync();
        if (withTrail && now - lastTrailAt > 140) {
          lastTrailAt = now;
          spawnDust(fxLayer, actor.x, targetY);
          spawnSparkles(fxLayer, actor.x, targetY - 26 * actor.scale, 2);
        }
        if (t < 1) requestAnimationFrame(step);
        else resolve();
      };
      requestAnimationFrame(step);
    });
    actor.y = targetY;
    actor.setGait(null);
    actor.sync();
  };

  try {
    // 1. Simultaneously bring primary mascot out/over and jog the Top student in with sparkle trail
    visitor.setExpr("excited");
    const bringHost = async () => {
      if (!primary.visible || ctx.getPresence() === "sill") {
        await glideOutTo(hostX, floor);
      } else {
        await jogTo(primary, hostX, floor, 850, false);
      }
      primary.setGround(true);
      primary.rot = 0;
      primary.dir = -1;
      primary.y = floor;
      primary.sync();
    };

    await Promise.all([
      bringHost(),
      jogTo(visitor, vipX, floor, 1350, true),
    ]);
    if (!isAlive()) return false;

    // 2. Welcome & admire the Top student
    visitor.dir = enterFromLeft ? 1 : -1;
    visitor.setExpr("wave");
    primary.dir = -1;
    primary.setExpr("love");
    spawnRing(fxLayer, visitor.x, floor - 44 * visitor.scale, meta.border);
    spawnSparkles(fxLayer, cx, floor - 50 * scale, 10);
    spawnHearts(fxLayer, primary.x, floor - 48 * primary.scale, 4);

    const admireLines = [
      `Oa!! Top #${rank} ${shortName} vừa vào lớp kìa!! Ngưỡng mộ quá đi~ ✨🤩`,
      `Woa!! Cao thủ Top #${rank} ${shortName} tới rồi!! Xịn ghê~ ${meta.medal}`,
      `Chào mừng Top #${rank} ${shortName}!! Tỏa sáng quá đi mất~ ✨`,
    ];
    const vipWaveLines = [
      "Chào cả lớp nha! Cùng code vui nhé~ 👋",
      "Hế lô mọi người! Cố gắng lên nha~ ✨",
      "Chào cậu! Hôm nay chiến bài mới thôi! 🚀",
    ];
    primary.say(pickRandom(admireLines) ?? admireLines[0], 1750, { offsetX: 24 });
    await squashActor(primary, 0.16);
    if (!(await waitMs(1700, isAlive))) return false;
    visitor.say(pickRandom(vipWaveLines) ?? vipWaveLines[0], 1450, { offsetX: -24 });
    if (!(await waitMs(1550, isAlive))) return false;

    // 3. Encourage the viewer warmly to reach the top too!
    primary.setExpr("excited");
    primary.dir = 1;
    primary.setLook(0, 0);
    const cheerLines = [
      `Cố lên cậu ơi!! Chăm luyện chút nữa là tụi mình cũng lên Top #${rank} như ${shortName} luôn đó! 💪🔥`,
      `Đừng nản nha! Tụi mình cày thêm vài bài là sắp bắt kịp Top #${rank} rồi~ ✨`,
      `Nhìn ${shortName} đỉnh ghê chưa! Cậu cố lên để lần sau cả lớp chào đón cậu nha! 🏆`,
    ];
    primary.say(pickRandom(cheerLines) ?? cheerLines[0], 2500, { offsetX: 16 });
    spawnSparkles(fxLayer, primary.x, floor - 46 * primary.scale, 8);
    await squashActor(primary, 0.22);
    if (!(await waitMs(2550, isAlive))) return false;

    // 4. VIP waves goodbye and jogs off-screen cleanly
    visitor.setExpr("wave");
    await jogTo(visitor, exitX, floor, 900, true);
    return true;
  } finally {
    visitor.destroy();
    ctx.setVisitor(null);
    if (opts?.returnInsideAfter && isAlive()) {
      await glideBackInside();
    } else if (isAlive()) {
      primary.setExpr("idle");
      primary.setLook(null, null);
    }
  }
}
