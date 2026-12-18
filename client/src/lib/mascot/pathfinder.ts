import type { AnchorRect } from "./actorEngine";
import type { LayoutRails, SurfaceKind } from "./surfaces";

export interface NavPoint {
  x: number;
  y: number;
}

export interface NavSurfaceRect {
  left: number;
  right: number;
  top: number;
  bottom: number;
  width: number;
  height: number;
  kind?: SurfaceKind;
}

export type RouteStepKind = "walk" | "climb" | "step" | "umbrella";
export type RouteTransitionKind = "mantle-up" | "drop-in" | "gutter" | "corner";

export interface RouteSegment {
  kind: RouteStepKind;
  from: NavPoint;
  to: NavPoint;
  dist: number;
  /** For `climb` and mantle/drop-in `step` segments: which side of the mascot the wall is on. */
  wallSide?: "left" | "right";
  /** Optional physical transition hint so `navigateTo` renders realistic mantle/drop-in over corners. */
  transition?: RouteTransitionKind;
}

/**
 * Horizontal distance from a solid vertical wall line to Mochi's anchor X so the head stays cleanly
 * outside the card border (half-width 20px unscaled) while gripping paws straddle the exact border.
 */
export function getWallContactOffset(scale = 0.78): number {
  return Math.max(12, Math.round(23 * scale));
}

/**
 * Vertical distance below a card's top ledge where Mochi's feet stop while climbing so the upper
 * gripping paws stay on the real wall (never grabbing thin air above the card corner).
 */
export function getClimbTopMargin(scale = 0.78): number {
  return Math.max(20, Math.round(38 * scale));
}

export interface RoutePlan {
  mode: "path" | "umbrella";
  segments: RouteSegment[];
  totalDist: number;
  directDist: number;
  detourRatio: number;
}

export interface PlanRouteOptions {
  /**
   * "auto": walk/climb along connected UI edges whenever reachable without huge detour; else umbrella glide.
   * "ground": tolerate longer walk/climb detours (used for stroll/climb showcase moves).
   * "umbrella": force direct umbrella glide (used for page transitions, blocking-modal escape, fly move).
   */
  prefer?: "auto" | "ground" | "umbrella";
  /** Tired mascot switches to umbrella on shorter detours to avoid exhausting marathons. */
  tired?: boolean;
  /** Mascot scale (used for wall contact offset). */
  scale?: number;
}

interface Segment {
  id: number;
  axis: "h" | "v";
  /** For "h": y; for "v": x. */
  fixed: number;
  min: number;
  max: number;
  /** Optional surface id so corner transitions stay tight. */
  surfaceId: number;
  /** For "v": which side of the mascot the solid wall sits on. */
  wallSide?: "left" | "right";
}

interface GraphNode {
  id: number;
  x: number;
  y: number;
  segId: number; // -1 for start/goal
}

interface GraphEdge {
  to: number;
  cost: number;
  kind: "walk" | "climb" | "step";
  dist: number;
  wallSide?: "left" | "right";
  transition?: RouteTransitionKind;
}

const MAX_GUTTER_GAP_X = 56;
const MAX_GUTTER_GAP_Y = 38;
const MAX_VERTICAL_STEP_Y = 36;
const MAX_WALL_REACH_X = 54;
const MAX_WALL_HOP_X = 36;
const MAX_CORNER_GAP = 48;
const MAX_ENDPOINT_SNAP = 68;
const MAX_SURFACES_IN_GRAPH = 48;

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function distPt(a: NavPoint, b: NavPoint): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

function projectOntoSegment(p: NavPoint, seg: Segment): { x: number; y: number; dist: number; t: number } {
  if (seg.axis === "h") {
    const x = clamp(p.x, seg.min, seg.max);
    const y = seg.fixed;
    return { x, y, dist: Math.hypot(x - p.x, y - p.y), t: x };
  }
  const y = clamp(p.y, seg.min, seg.max);
  const x = seg.fixed;
  return { x, y, dist: Math.hypot(x - p.x, y - p.y), t: y };
}

function buildSegments(
  surfaces: readonly (NavSurfaceRect | AnchorRect)[],
  rails: LayoutRails,
  wallOffset: number,
  topMargin: number,
): Segment[] {
  const segs: Segment[] = [];
  const { vw, headerBottom, sidebarRight, floorY, floorMinX, floorMaxX } = rails;
  const minEdgeX = Math.max(wallOffset, sidebarRight > 0 ? sidebarRight + wallOffset : wallOffset);
  const rightRailX = Math.max(minEdgeX + 20, vw - Math.max(20, wallOffset + 2));
  const maxEdgeX = rightRailX;
  const topBound = Math.max(36, headerBottom);
  const railClimbMinY = Math.min(floorY, topBound + topMargin);

  // 1. Structural chrome rails (always walkable/climbable)
  if (headerBottom >= 24 && maxEdgeX - Math.max(20, sidebarRight - 4) >= 80) {
    segs.push({
      id: segs.length,
      axis: "h",
      fixed: headerBottom,
      min: Math.max(20, sidebarRight > 0 ? sidebarRight + 4 : 20),
      max: Math.max(minEdgeX + 20, vw - 18),
      surfaceId: -10,
    });
  }

  // Bottom viewport floor
  if (floorMaxX - floorMinX >= 60) {
    segs.push({
      id: segs.length,
      axis: "h",
      fixed: floorY,
      min: Math.max(wallOffset, sidebarRight > 0 ? sidebarRight + wallOffset : floorMinX),
      max: rightRailX,
      surfaceId: -11,
    });
  }

  // Sidebar outer right wall (mascot climbs facing left toward sidebar)
  if (sidebarRight >= 40 && floorY - railClimbMinY >= 28) {
    segs.push({
      id: segs.length,
      axis: "v",
      fixed: sidebarRight + wallOffset,
      min: railClimbMinY,
      max: floorY,
      surfaceId: -12,
      wallSide: "left",
    });
  } else if (floorY - railClimbMinY >= 28) {
    // Viewport left edge when sidebar is absent/collapsed
    segs.push({
      id: segs.length,
      axis: "v",
      fixed: Math.max(20, wallOffset + 2),
      min: railClimbMinY,
      max: floorY,
      surfaceId: -13,
      wallSide: "left",
    });
  }

  // Viewport right edge (mascot climbs facing right toward edge)
  if (floorY - railClimbMinY >= 28) {
    segs.push({
      id: segs.length,
      axis: "v",
      fixed: rightRailX,
      min: railClimbMinY,
      max: floorY,
      surfaceId: -14,
      wallSide: "right",
    });
  }

  // 2. Visible DOM surface ledges & climbable walls
  const capped = surfaces.slice(0, MAX_SURFACES_IN_GRAPH);
  const isWallOccluded = (wallX: number, yMin: number, yMax: number, ownerIdx: number): boolean => {
    const span = Math.max(1, yMax - yMin);
    for (let j = 0; j < capped.length; j++) {
      if (j === ownerIdx) continue;
      const other = capped[j];
      const okind = "kind" in other ? other.kind : undefined;
      if (okind === "progress" || okind === "button" || okind === "ledge") continue;
      if (wallX < other.left + 2 || wallX > other.right - 2) continue;
      const ov = Math.min(yMax, other.bottom) - Math.max(yMin, other.top);
      if (ov / span > 0.6) return true;
    }
    return false;
  };

  capped.forEach((s, idx) => {
    const kind = "kind" in s ? s.kind : undefined;
    const sid = idx + 1;
    const topY = clamp(s.top, topBound, floorY);
    const botY = clamp(s.bottom, topY, floorY);

    // Thin vertical split-pane divider (e.g. cursor-col-resize handle in Code Lab) -> climbable wall on both sides
    if (kind === "ledge" && s.width <= 16 && botY - topY >= 40) {
      const midX = s.left + s.width / 2;
      const leftWallX = midX - wallOffset;
      const rightWallX = midX + wallOffset;
      const divMinY = Math.min(botY, topY + 10);
      if (botY - divMinY < 24) return;
      if (leftWallX >= Math.max(16, sidebarRight + 6) && leftWallX <= vw - 16) {
        segs.push({ id: segs.length, axis: "v", fixed: leftWallX, min: divMinY, max: botY, surfaceId: sid, wallSide: "right" });
      }
      if (rightWallX >= Math.max(16, sidebarRight + 6) && rightWallX <= vw - 16) {
        segs.push({ id: segs.length, axis: "v", fixed: rightWallX, min: divMinY, max: botY, surfaceId: sid, wallSide: "left" });
      }
      return;
    }

    const padX = Math.min(10, Math.max(2, s.width * 0.1));
    const hMin = clamp(s.left + padX, minEdgeX - 6, maxEdgeX);
    const hMax = clamp(s.right - padX, minEdgeX - 6, maxEdgeX);

    if (hMax - hMin >= 24 && s.top >= topBound - 6 && s.top <= floorY) {
      segs.push({
        id: segs.length,
        axis: "h",
        fixed: topY,
        min: hMin,
        max: hMax,
        surfaceId: sid,
      });
    }

    // Cards, editors, and consoles have climbable left/right walls starting `topMargin` below topY
    // so Mochi's upper paws never float grabbing thin air above the card's top corner.
    const vMin = Math.min(botY, topY + topMargin);
    const climbable = kind !== "progress" && kind !== "button" && kind !== "ledge" && botY - vMin >= 24;
    if (climbable) {
      const leftWallX = s.left - wallOffset;
      if (
        leftWallX >= Math.max(16, sidebarRight + 6) &&
        leftWallX <= vw - 16 &&
        !isWallOccluded(leftWallX, vMin, botY, idx)
      ) {
        segs.push({
          id: segs.length,
          axis: "v",
          fixed: leftWallX,
          min: vMin,
          max: botY,
          surfaceId: sid,
          wallSide: "right",
        });
      }
      const rightWallX = s.right + wallOffset;
      if (
        rightWallX >= Math.max(16, sidebarRight + 6) &&
        rightWallX <= vw - 16 &&
        !isWallOccluded(rightWallX, vMin, botY, idx)
      ) {
        segs.push({
          id: segs.length,
          axis: "v",
          fixed: rightWallX,
          min: vMin,
          max: botY,
          surfaceId: sid,
          wallSide: "left",
        });
      }
    }
  });

  return segs;
}

function mergeCollinearSegments(raw: RouteSegment[]): RouteSegment[] {
  const out: RouteSegment[] = [];
  for (const seg of raw) {
    if (seg.dist < 1.5) continue;
    const prev = out[out.length - 1];
    if (prev && prev.kind === seg.kind) {
      if (prev.kind === "walk" && Math.abs(prev.from.y - prev.to.y) < 1 && Math.abs(seg.from.y - seg.to.y) < 1 && Math.abs(prev.to.y - seg.from.y) < 1) {
        const d1 = prev.to.x >= prev.from.x ? 1 : -1;
        const d2 = seg.to.x >= seg.from.x ? 1 : -1;
        if (d1 === d2) {
          prev.to = { ...seg.to };
          prev.dist = distPt(prev.from, prev.to);
          continue;
        }
      }
      if (
        prev.kind === "climb" &&
        prev.wallSide === seg.wallSide &&
        Math.abs(prev.from.x - prev.to.x) < 1 &&
        Math.abs(seg.from.x - seg.to.x) < 1 &&
        Math.abs(prev.to.x - seg.from.x) < 1
      ) {
        const d1 = prev.to.y >= prev.from.y ? 1 : -1;
        const d2 = seg.to.y >= seg.from.y ? 1 : -1;
        if (d1 === d2) {
          prev.to = { ...seg.to };
          prev.dist = distPt(prev.from, prev.to);
          continue;
        }
      }
    }
    out.push({ ...seg, from: { ...seg.from }, to: { ...seg.to } });
  }
  return out;
}

function makeUmbrellaPlan(start: NavPoint, goal: NavPoint, directDist: number): RoutePlan {
  return {
    mode: "umbrella",
    segments:
      directDist < 1.5
        ? []
        : [{ kind: "umbrella", from: { ...start }, to: { ...goal }, dist: directDist }],
    totalDist: directDist,
    directDist,
    detourRatio: 1,
  };
}

/**
 * Pure (DOM-free) surface-edge pathfinder that routes the mascot using:
 *   1. Walk along horizontal ledges (topbar rail, card/button tops, bottom floor)
 *   2. Climb along vertical edges (sidebar edge, viewport walls, card/editor sides)
 *   3. Short graceful steps across narrow UI gutters (e.g. gap-4) and card corners
 *   4. Umbrella glide ONLY when no reasonable connected walk/climb route exists or the detour is excessive.
 *
 * Never emits frog-hop/jump segments. Runs in <1ms per navigation request (never called inside rAF).
 */
export function planRoute(
  start: NavPoint,
  goal: NavPoint,
  surfaces: readonly (NavSurfaceRect | AnchorRect)[],
  rails: LayoutRails,
  opts: PlanRouteOptions = {},
): RoutePlan {
  const prefer = opts.prefer ?? "auto";
  const tired = Boolean(opts.tired);
  const scale = opts.scale ?? 0.78;
  const wallOffset = getWallContactOffset(scale);
  const topMargin = getClimbTopMargin(scale);
  const directDist = distPt(start, goal);

  if (directDist < 4) {
    return { mode: "path", segments: [], totalDist: 0, directDist, detourRatio: 1 };
  }

  if (prefer === "umbrella") {
    return makeUmbrellaPlan(start, goal, directDist);
  }

  // Tiny direct move on nearly the same height -> just walk/step straight
  if (directDist <= 52 && Math.abs(goal.y - start.y) <= 14) {
    return {
      mode: "path",
      segments: [{ kind: "walk", from: { ...start }, to: { ...goal }, dist: directDist }],
      totalDist: directDist,
      directDist,
      detourRatio: 1,
    };
  }

  const segs = buildSegments(surfaces, rails, wallOffset, topMargin);
  if (segs.length === 0) {
    return directDist <= 56
      ? { mode: "path", segments: [{ kind: "step", from: { ...start }, to: { ...goal }, dist: directDist }], totalDist: directDist, directDist, detourRatio: 1 }
      : makeUmbrellaPlan(start, goal, directDist);
  }

  const nodes: GraphNode[] = [];
  const adj: GraphEdge[][] = [];
  const segNodes: number[][] = segs.map(() => []);

  const addNode = (x: number, y: number, segId: number): number => {
    if (segId >= 0) {
      const existing = segNodes[segId];
      for (let i = 0; i < existing.length; i++) {
        const n = nodes[existing[i]];
        if (Math.abs(n.x - x) < 2.5 && Math.abs(n.y - y) < 2.5) return n.id;
      }
    }
    const id = nodes.length;
    nodes.push({ id, x, y, segId });
    adj.push([]);
    if (segId >= 0) segNodes[segId].push(id);
    return id;
  };

  const addDirected = (
    a: number,
    b: number,
    kind: "walk" | "climb" | "step",
    cost: number,
    dist: number,
    wallSide?: "left" | "right",
    transition?: RouteTransitionKind,
  ) => {
    if (a === b) return;
    adj[a].push({ to: b, cost, kind, dist, wallSide, transition });
  };

  const addBidirectional = (
    a: number,
    b: number,
    kind: "walk" | "climb" | "step",
    cost: number,
    dist: number,
    wallSide?: "left" | "right",
    transition?: RouteTransitionKind,
  ) => {
    if (a === b) return;
    adj[a].push({ to: b, cost, kind, dist, wallSide, transition });
    adj[b].push({ to: a, cost, kind, dist, wallSide, transition });
  };

  // Seed segment endpoints
  for (const seg of segs) {
    if (seg.axis === "h") {
      addNode(seg.min, seg.fixed, seg.id);
      addNode(seg.max, seg.fixed, seg.id);
    } else {
      addNode(seg.fixed, seg.min, seg.id);
      addNode(seg.fixed, seg.max, seg.id);
    }
  }

  // Pairwise segment junctions & narrow gutter steps
  for (let i = 0; i < segs.length; i++) {
    const a = segs[i];
    for (let j = i + 1; j < segs.length; j++) {
      const b = segs[j];

      if (a.axis !== b.axis) {
        const h = a.axis === "h" ? a : b;
        const v = a.axis === "v" ? a : b;

        // Exact or near T-intersection / corner between horizontal ledge and vertical wall
        const cx = clamp(v.fixed, h.min, h.max);
        const cy = clamp(h.fixed, v.min, v.max);
        const dx = Math.abs(v.fixed - cx);
        const dy = Math.abs(h.fixed - cy);
        const gap = Math.hypot(dx, dy);
        const sameSurface = h.surfaceId > 0 && h.surfaceId === v.surfaceId;
        const maxGap = sameSurface ? MAX_CORNER_GAP : MAX_WALL_REACH_X;
        if (dx <= maxGap && dy <= MAX_CORNER_GAP && gap <= maxGap + 8) {
          const na = addNode(cx, h.fixed, h.id);
          const nb = addNode(v.fixed, cy, v.id);
          const cost = gap * 1.25 + (sameSurface ? 6 : 16);
          const isTopCorner = Math.abs(cy - v.min) <= 6 && h.fixed <= cy - 8;
          addDirected(na, nb, "step", cost, gap, v.wallSide, isTopCorner ? "drop-in" : "corner");
          addDirected(nb, na, "step", cost, gap, v.wallSide, isTopCorner ? "mantle-up" : "corner");
        }
      } else if (a.axis === "h" && b.axis === "h") {
        // Horizontal-to-horizontal: either side-by-side gutter step, or stacked card vertical step
        const dy = Math.abs(a.fixed - b.fixed);
        if (dy > MAX_VERTICAL_STEP_Y) continue;
        const overlapMin = Math.max(a.min, b.min);
        const overlapMax = Math.min(a.max, b.max);
        if (overlapMax >= overlapMin) {
          // Stacked ledges: connect at overlap edges (and midpoint if wide) so mascot can step up/down cleanly
          if (dy <= MAX_VERTICAL_STEP_Y) {
            const pts = overlapMax - overlapMin > 90
              ? [overlapMin, (overlapMin + overlapMax) / 2, overlapMax]
              : [(overlapMin + overlapMax) / 2];
            for (const x of pts) {
              const na = addNode(x, a.fixed, a.id);
              const nb = addNode(x, b.fixed, b.id);
              addBidirectional(na, nb, dy <= 4 ? "walk" : "step", dy * 1.45 + (dy <= 4 ? 0 : 18), dy);
            }
          }
        } else if (dy <= MAX_GUTTER_GAP_Y) {
          // Side-by-side ledges across a narrow UI gutter (e.g. gap-4 = 16px, gap-6 = 24px)
          const leftSeg = a.max < b.min ? a : b;
          const rightSeg = leftSeg === a ? b : a;
          const dx = rightSeg.min - leftSeg.max;
          if (dx <= MAX_GUTTER_GAP_X) {
            const gap = Math.hypot(dx, dy);
            const na = addNode(leftSeg.max, leftSeg.fixed, leftSeg.id);
            const nb = addNode(rightSeg.min, rightSeg.fixed, rightSeg.id);
            addBidirectional(na, nb, "step", gap * 1.35 + 14, gap, undefined, "gutter");
          }
        }
      } else if (a.axis === "v" && b.axis === "v") {
        // Vertical-to-vertical: narrow gap between sidebar and card wall, or stacked cards aligned vertically
        const dx = Math.abs(a.fixed - b.fixed);
        if (dx > MAX_WALL_HOP_X) continue;
        const overlapMin = Math.max(a.min, b.min);
        const overlapMax = Math.min(a.max, b.max);
        if (overlapMax >= overlapMin) {
          const pts = overlapMax - overlapMin > 110
            ? [overlapMin, overlapMax]
            : [(overlapMin + overlapMax) / 2];
          for (const y of pts) {
            const na = addNode(a.fixed, y, a.id);
            const nb = addNode(b.fixed, y, b.id);
            addBidirectional(na, nb, "step", dx * 1.4 + 18, dx);
          }
        } else if (dx <= 26) {
          const topSeg = a.max < b.min ? a : b;
          const botSeg = topSeg === a ? b : a;
          const dy = botSeg.min - topSeg.max;
          if (dy <= MAX_GUTTER_GAP_Y + 10) {
            const gap = Math.hypot(dx, dy);
            const na = addNode(topSeg.fixed, topSeg.max, topSeg.id);
            const nb = addNode(botSeg.fixed, botSeg.min, botSeg.id);
            addBidirectional(na, nb, "step", gap * 1.35 + 14, gap, undefined, "gutter");
          }
        }
      }
    }
  }

  // Add start & goal nodes and snap them to nearby segments
  const startId = addNode(start.x, start.y, -1);
  const goalId = addNode(goal.x, goal.y, -1);

  const connectTerminal = (termId: number, pt: NavPoint): number => {
    const candidates: { seg: Segment; proj: ReturnType<typeof projectOntoSegment> }[] = [];
    for (const seg of segs) {
      const proj = projectOntoSegment(pt, seg);
      if (proj.dist <= MAX_ENDPOINT_SNAP) {
        candidates.push({ seg, proj });
      }
    }
    candidates.sort((a, b) => a.proj.dist - b.proj.dist);
    const keep = candidates.slice(0, 6);
    for (const { seg, proj } of keep) {
      const nid = addNode(proj.x, proj.y, seg.id);
      const isWalk = seg.axis === "h" && Math.abs(pt.y - proj.y) <= 6;
      const isClimb = seg.axis === "v" && Math.abs(pt.x - proj.x) <= 8;
      const kind: "walk" | "climb" | "step" = isWalk ? "walk" : isClimb ? "climb" : "step";
      const cost = proj.dist * (isWalk ? 1 : isClimb ? 1.2 : 1.45) + (proj.dist <= 6 ? 0 : 12);
      addBidirectional(termId, nid, kind, cost, proj.dist, isClimb ? seg.wallSide : undefined);
    }
    return keep.length;
  };

  const startLinks = connectTerminal(startId, start);
  const goalLinks = connectTerminal(goalId, goal);
  if (startLinks === 0 || goalLinks === 0) {
    return makeUmbrellaPlan(start, goal, directDist);
  }

  // Connect consecutive sorted nodes along each segment
  for (const seg of segs) {
    const list = segNodes[seg.id];
    if (list.length < 2) continue;
    list.sort((ia, ib) =>
      seg.axis === "h" ? nodes[ia].x - nodes[ib].x : nodes[ia].y - nodes[ib].y,
    );
    for (let k = 0; k < list.length - 1; k++) {
      const ia = list[k];
      const ib = list[k + 1];
      const d = distPt(nodes[ia], nodes[ib]);
      const kind = seg.axis === "h" ? "walk" : "climb";
      const mult = kind === "walk" ? 1.0 : 1.22;
      addBidirectional(ia, ib, kind, d * mult, d, seg.wallSide);
    }
  }

  // Dijkstra (node count is small, typically 60-320)
  const n = nodes.length;
  const best = new Float64Array(n).fill(Number.POSITIVE_INFINITY);
  const prevNode = new Int32Array(n).fill(-1);
  const prevEdge: (GraphEdge | null)[] = new Array(n).fill(null);
  const visited = new Uint8Array(n);
  best[startId] = 0;

  for (let iter = 0; iter < n; iter++) {
    let u = -1;
    let bestD = Number.POSITIVE_INFINITY;
    for (let i = 0; i < n; i++) {
      if (!visited[i] && best[i] < bestD) {
        bestD = best[i];
        u = i;
      }
    }
    if (u === -1 || u === goalId) break;
    visited[u] = 1;
    const edges = adj[u];
    for (let eIdx = 0; eIdx < edges.length; eIdx++) {
      const e = edges[eIdx];
      if (visited[e.to]) continue;
      // Mild penalty for switching step mode so the path stays calm & uncluttered
      const prevKind = prevEdge[u]?.kind;
      const switchPenalty = prevKind && prevKind !== e.kind ? 12 : 0;
      const cand = bestD + e.cost + switchPenalty;
      if (cand < best[e.to]) {
        best[e.to] = cand;
        prevNode[e.to] = u;
        prevEdge[e.to] = e;
      }
    }
  }

  if (prevNode[goalId] === -1) {
    return makeUmbrellaPlan(start, goal, directDist);
  }

  // Reconstruct segments
  const reversed: RouteSegment[] = [];
  let cur = goalId;
  while (cur !== startId && cur !== -1) {
    const p = prevNode[cur];
    const e = prevEdge[cur]!;
    reversed.push({
      kind: e.kind,
      from: { x: nodes[p].x, y: nodes[p].y },
      to: { x: nodes[cur].x, y: nodes[cur].y },
      dist: e.dist,
      wallSide: e.wallSide,
      transition: e.transition,
    });
    cur = p;
  }
  reversed.reverse();
  const merged = mergeCollinearSegments(reversed);
  const totalDist = merged.reduce((s, seg) => s + seg.dist, 0);
  const detourRatio = directDist > 0 ? totalDist / directDist : 1;
  const stepCount = merged.length;
  const gutterSteps = merged.filter((s) => s.kind === "step").length;

  // Decide whether the walk/climb route feels natural or is too far/convoluted (in which case use umbrella!)
  const maxDist = tired ? 580 : prefer === "ground" ? 1380 : 1220;
  const maxDetour = tired
    ? 1.7
    : prefer === "ground"
    ? 2.7
    : directDist <= 280
    ? 2.6
    : directDist <= 600
    ? 2.15
    : 1.72;
  const maxSegments = prefer === "ground" ? 14 : 11;
  const maxGutterSteps = prefer === "ground" ? 7 : 5;

  const isReasonable =
    totalDist <= maxDist &&
    (totalDist <= 240 || detourRatio <= maxDetour) &&
    stepCount <= maxSegments &&
    gutterSteps <= maxGutterSteps;

  if (!isReasonable) {
    return makeUmbrellaPlan(start, goal, directDist);
  }

  return {
    mode: "path",
    segments: merged,
    totalDist,
    directDist,
    detourRatio,
  };
}
