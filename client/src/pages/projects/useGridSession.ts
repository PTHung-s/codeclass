/**
 * Reusable client-side 0-ms grid interaction & replay helpers.
 *
 * Powers instant playable gameplay (WASD/Arrows, click-to-BFS-walk, Space smart-interact,
 * F flag, drag-to-select range [L..R], and live Action-to-Code recording) for any `grid`
 * project, while keeping official scoring/hidden-tests/XP strictly authoritative on the server.
 */

import type { MochiExpr } from "../../lib/mascot/catalog";
import type { Direction, GridEntity, HighlightOverlay, ReplayEvent, StudioLanguage, WorldState } from "./types";

export function cloneWorld(w: WorldState): WorldState {
  return {
    ...w,
    actor: { ...w.actor },
    counters: { ...w.counters },
    collectedTypes: [...w.collectedTypes],
    queries: w.queries.map((q) => ({ ...q })),
    display: w.display
      ? {
          ...w.display,
          collectionTargetTypes: w.display.collectionTargetTypes ? [...w.display.collectionTargetTypes] : undefined,
        }
      : undefined,
    cells: w.cells.map((row) =>
      row.map((c) => ({ ...c, entity: c.entity ? { ...c.entity } : null })),
    ),
  };
}

/** Group trailing visual-update events (tile/fx/stat) with the primary command event that produced them. */
export function groupBeats(events: ReplayEvent[]): ReplayEvent[][] {
  const beats: ReplayEvent[][] = [];
  for (const ev of events) {
    const isCompanion = ev.type === "tile" || ev.type === "fx" || ev.type === "stat";
    if (isCompanion && beats.length > 0) {
      beats[beats.length - 1].push(ev);
    } else {
      beats.push([ev]);
    }
  }
  return beats;
}

export interface ComputedFrame {
  world: WorldState;
  highlight: HighlightOverlay | null;
  watches: Array<{ name: string; value: number | string | number[] }>;
  answers: Array<{ label: string; kind: string }>;
  speech: { id: number; tone: "info" | "happy" | "warn"; text: string } | null;
  expr: MochiExpr;
  teleport: boolean;
}

export function buildFrameAtBeat(initial: WorldState, beats: ReplayEvent[][], beatCount: number): ComputedFrame {
  const world = cloneWorld(initial);
  let highlight: HighlightOverlay | null = null;
  const watchMap = new Map<string, number | string | number[]>();
  const answers: Array<{ label: string; kind: string }> = [];
  let speech: ComputedFrame["speech"] = null;
  let expr: MochiExpr = "idle";
  let teleport = false;
  const limit = Math.max(0, Math.min(beats.length, beatCount));

  for (let b = 0; b < limit; b++) {
    const isLast = b === limit - 1;
    teleport = false;
    for (const ev of beats[b]) {
      if (ev.type === "move") {
        world.actor = { x: ev.x, y: ev.y, dir: ev.dir };
        world.energy = ev.energy;
        world.steps = ev.steps;
        teleport = Boolean(ev.teleport);
        expr = world.maxEnergy > 0 && world.energy <= 4 ? "tired" : "idle";
      } else if (ev.type === "bump") {
        world.actor.dir = ev.dir;
        expr = "surprised";
        if (isLast) speech = { id: ev.seq, tone: "warn", text: ev.reason };
      } else if (ev.type === "act") {
        world.energy = ev.energy;
        world.score = ev.score;
        expr = ev.kind === "harvest" ? "happy" : "idle";
      } else if (ev.type === "tile") {
        if (world.cells[ev.y]?.[ev.x]) {
          world.cells[ev.y][ev.x] = { ...ev.cell, entity: ev.cell.entity ? { ...ev.cell.entity } : null };
        }
      } else if (ev.type === "mark") {
        if (world.cells[ev.y]?.[ev.x]) world.cells[ev.y][ev.x].tag = ev.tag;
        expr = "happy";
      } else if (ev.type === "highlight") {
        highlight = ev.overlay;
      } else if (ev.type === "watch") {
        watchMap.set(ev.name, ev.value);
      } else if (ev.type === "say") {
        speech = { id: ev.seq, tone: ev.tone, text: ev.text };
        if (ev.tone === "happy") expr = "happy";
      } else if (ev.type === "stat") {
        world.score = ev.score;
        world.energy = ev.energy;
        world.steps = ev.steps;
        world.counters = { ...ev.counters };
        world.collectedTypes = [...ev.collectedTypes];
      } else if (ev.type === "answer") {
        answers.push({ label: ev.label, kind: ev.kind });
      }
    }
  }

  return {
    world,
    highlight,
    watches: Array.from(watchMap.entries()).map(([name, value]) => ({ name, value })),
    answers,
    speech,
    expr,
    teleport,
  };
}

const DIR_DELTA: Record<Direction, [number, number]> = {
  N: [0, -1],
  S: [0, 1],
  E: [1, 0],
  W: [-1, 0],
};

/** BFS shortest walkable path from (sx, sy) to (tx, ty), returning directions (generic for any grid world). */
export function findGridPath(world: WorldState, tx: number, ty: number): Direction[] | null {
  const { x: sx, y: sy } = world.actor;
  if (sx === tx && sy === ty) return [];
  if (tx < 0 || tx >= world.width || ty < 0 || ty >= world.height) return null;
  if (world.cells[ty][tx].blocked) return null;

  const visited = new Set<string>([`${sx},${sy}`]);
  const queue: Array<{ x: number; y: number; path: Direction[] }> = [{ x: sx, y: sy, path: [] }];
  const dirs: Direction[] = ["E", "W", "S", "N"];

  while (queue.length > 0) {
    const cur = queue.shift()!;
    for (const d of dirs) {
      const [dx, dy] = DIR_DELTA[d];
      const nx = cur.x + dx;
      const ny = cur.y + dy;
      if (nx < 0 || nx >= world.width || ny < 0 || ny >= world.height) continue;
      const key = `${nx},${ny}`;
      if (visited.has(key) || world.cells[ny][nx].blocked) continue;
      const nextPath = [...cur.path, d];
      if (nx === tx && ny === ty) return nextPath;
      visited.add(key);
      queue.push({ x: nx, y: ny, path: nextPath });
    }
  }
  return null;
}

export interface ManualStepOutcome {
  world: WorldState;
  changed: boolean;
  bumped?: boolean;
  bumpReason?: string;
  action?: "move" | "harvest" | "water" | "clear" | "mark" | "warn";
  fxText?: string;
  harvestedVariant?: number;
  isDuplicate?: boolean;
  bonusTriggered?: number;
  codeToken?: string;
  expr: MochiExpr;
}

const MOVE_FN: Record<Direction, string> = {
  E: "move_right()",
  W: "move_left()",
  N: "move_up()",
  S: "move_down()",
};

export function stepManualMove(world: WorldState, dir: Direction): ManualStepOutcome {
  const next = cloneWorld(world);
  const [dx, dy] = DIR_DELTA[dir];
  const nx = next.actor.x + dx;
  const ny = next.actor.y + dy;
  next.actor.dir = dir;

  if (nx < 0 || nx >= next.width || ny < 0 || ny >= next.height) {
    return { world: next, changed: false, bumped: true, bumpReason: "Hết đường!", action: "warn", fxText: "Hết đường!", expr: "surprised" };
  }
  const cell = next.cells[ny][nx];
  if (cell.blocked) {
    return { world: next, changed: false, bumped: true, bumpReason: "Đá chắn!", action: "warn", fxText: "Đá chắn!", expr: "surprised" };
  }
  if (next.energy >= 0 && next.energy < cell.cost) {
    return { world: next, changed: false, bumped: true, bumpReason: "Hết năng lượng!", action: "warn", fxText: "Hết sức!", expr: "tired" };
  }
  if (next.energy >= 0) next.energy -= cell.cost;
  next.actor.x = nx;
  next.actor.y = ny;
  next.steps += 1;
  return {
    world: next,
    changed: true,
    action: "move",
    codeToken: MOVE_FN[dir],
    expr: next.maxEnergy > 0 && next.energy <= 4 ? "tired" : "idle",
  };
}

export function stepManualAction(
  world: WorldState,
  kind: "smart" | "harvest" | "water" | "clear" | "mark",
  opts?: { noDupWarn?: boolean; collectionBonus?: { types: number[]; bonus: number } },
): ManualStepOutcome {
  const next = cloneWorld(world);
  const { x, y } = next.actor;
  const cell = next.cells[y][x];

  if (kind === "mark") {
    cell.tag = cell.tag === "gold" ? "" : "gold";
    return {
      world: next,
      changed: true,
      action: "mark",
      fxText: cell.tag ? "Cắm cờ!" : "Gỡ cờ",
      codeToken: cell.tag ? `mark(${x}, ${y}, "gold")` : undefined,
      expr: "happy",
    };
  }

  let resolved = kind;
  if (resolved === "smart") {
    if (cell.entity?.kind === "crop" && cell.entity.state === "ripe") resolved = "harvest";
    else if (cell.entity?.kind === "crop" && cell.entity.state === "dry") resolved = "water";
    else if (cell.entity?.kind === "weed") resolved = "clear";
    else return { world: next, changed: false, action: "warn", fxText: "Ô trống", expr: "idle" };
  }

  if (next.energy === 0) {
    return { world: next, changed: false, bumped: true, bumpReason: "Hết sức!", action: "warn", fxText: "Hết sức!", expr: "tired" };
  }

  if (resolved === "harvest") {
    if (!cell.entity || cell.entity.kind !== "crop" || cell.entity.state !== "ripe") {
      return { world: next, changed: false, bumped: true, action: "warn", fxText: "Chưa chín!", expr: "surprised" };
    }
    const val = cell.entity.value;
    const variant = cell.entity.variant;
    const isDup = next.collectedTypes.includes(variant);
    if (next.energy > 0) next.energy -= 1;
    next.steps += 1;
    next.score += val;
    next.counters.harvested = (next.counters.harvested || 0) + 1;
    if (!isDup) {
      next.collectedTypes.push(variant);
      next.collectedTypes.sort((a, b) => a - b);
    }
    cell.entity = null;

    let bonusTriggered: number | undefined;
    const cb = opts?.collectionBonus;
    if (cb && !next.counters.collectionBonusAwarded && cb.types.every((t) => next.collectedTypes.includes(t))) {
      next.counters.collectionBonusAwarded = 1;
      next.score += cb.bonus;
      bonusTriggered = cb.bonus;
    }

    return {
      world: next,
      changed: true,
      bumped: Boolean(isDup && opts?.noDupWarn),
      action: "harvest",
      harvestedVariant: variant,
      isDuplicate: isDup,
      bonusTriggered,
      fxText: isDup && opts?.noDupWarn ? `Trùng #${variant}!` : `+${val}`,
      codeToken: "harvest()",
      expr: isDup && opts?.noDupWarn ? "surprised" : "happy",
    };
  }

  if (resolved === "water") {
    if (!cell.entity || cell.entity.kind !== "crop" || cell.entity.state !== "dry") {
      return { world: next, changed: false, bumped: true, action: "warn", fxText: "Không khô!", expr: "surprised" };
    }
    if (next.energy > 0) next.energy -= 1;
    next.steps += 1;
    cell.terrain = "wet";
    cell.entity.state = "ripe";
    next.counters.watered = (next.counters.watered || 0) + 1;
    next.score += 5;
    return { world: next, changed: true, action: "water", fxText: "Tưới +5", codeToken: "water()", expr: "happy" };
  }

  if (resolved === "clear") {
    if (!cell.entity || cell.entity.kind !== "weed") {
      return { world: next, changed: false, bumped: true, action: "warn", fxText: "Không có cỏ!", expr: "surprised" };
    }
    if (next.energy > 0) next.energy -= 1;
    next.steps += 1;
    cell.entity = null;
    next.counters.cleared = (next.counters.cleared || 0) + 1;
    next.score += 5;
    return { world: next, changed: true, action: "clear", fxText: "Sạch cỏ +5", codeToken: "clear()", expr: "happy" };
  }

  return { world: next, changed: false, expr: "idle" };
}

/** Format recorded manual actions into readable Python or C++ code. */
export function formatRecordedCode(tokens: string[], language: StudioLanguage): string {
  if (tokens.length === 0) return "";
  if (language === "cpp") {
    const body = tokens.map((t) => `    ${t};`).join("\n");
    return `// Code được ghi lại từ thao tác tay (thử rút gọn bằng vòng lặp for!)\nusing namespace std;\n\nint main() {\n${body}\n    return 0;\n}\n`;
  }
  return `# Code được ghi lại từ thao tác tay (thử rút gọn bằng vòng lặp for!)\n${tokens.join("\n")}\n`;
}

export interface VisualGoalChip {
  id: string;
  sprite?: string;
  label: string;
  done: boolean;
}

/** Builds ultra-short visual goal chips (replacing walls of textbook text). */
export function buildVisualGoalChips(
  stageId: string,
  initial: WorldState,
  current: WorldState,
  sprites: { wheat?: string; water?: string; weed?: string; flag?: string; basket?: string },
  extra?: { solvedQueries?: number; bestRangeSolved?: boolean; manualDupCount?: number },
): { chips: VisualGoalChip[]; allDone: boolean; prompt: string } {
  let initRipe = 0, initDry = 0, initWeeds = 0, maxVal = -Infinity, maxX = 0, qualify = 0, remainQualify = 0;
  const distinct = new Set<number>();

  for (let y = 0; y < initial.height; y++) {
    for (let x = 0; x < initial.width; x++) {
      const ie = initial.cells[y][x].entity;
      const ce = current.cells[y]?.[x]?.entity;
      if (!ie) continue;
      if (ie.kind === "crop") {
        if (ie.state === "ripe") initRipe++;
        if (ie.state === "dry") initDry++;
        if (ie.value > maxVal) { maxVal = ie.value; maxX = x; }
        if (ie.value >= initial.paramK) {
          qualify++;
          if (ce?.kind === "crop") remainQualify++;
        }
        if (ie.variant > 0) distinct.add(ie.variant);
      } else if (ie.kind === "weed") {
        initWeeds++;
      }
    }
  }

  const chips: VisualGoalChip[] = [];
  let prompt = "Khám phá khu vườn!";

  if (stageId === "stage-1-for-row") {
    const h = current.counters.harvested || 0;
    chips.push({ id: "ripe", sprite: sprites.wheat, label: `${h}/${initRipe}`, done: h >= initRipe });
    prompt = "Gặt hết bó lúa vàng! (Click ô hoặc bấm WASD + Space)";
  } else if (stageId === "stage-2-if-care") {
    const h = current.counters.harvested || 0;
    const w = current.counters.watered || 0;
    const c = current.counters.cleared || 0;
    chips.push({ id: "ripe", sprite: sprites.wheat, label: `${h}/${initRipe}`, done: h >= initRipe });
    chips.push({ id: "dry", sprite: sprites.water, label: `${w}/${initDry}`, done: w >= initDry });
    chips.push({ id: "weed", sprite: sprites.weed, label: `${c}/${initWeeds}`, done: c >= initWeeds });
    prompt = "Chín → hái · Khô → tưới · Cỏ → nhổ!";
  } else if (stageId === "stage-3-array-sum") {
    const gotQ = qualify - remainQualify;
    const flaggedMax = Boolean(current.cells[0]?.[maxX]?.tag);
    chips.push({ id: "q", sprite: sprites.wheat, label: `≥${initial.paramK}: ${gotQ}/${qualify}`, done: gotQ === qualify });
    chips.push({ id: "flag", sprite: sprites.flag, label: "Cờ Max", done: flaggedMax });
    prompt = `Chỉ hái ô ≥ ${initial.paramK} và cắm cờ (F) vào ô lớn nhất!`;
  } else if (stageId === "stage-4-prefix-sum") {
    const sq = extra?.solvedQueries ?? 0;
    const tq = initial.queries.length;
    chips.push({ id: "ord", sprite: sprites.basket, label: `Đơn ${sq}/${tq}`, done: sq >= tq });
    chips.push({ id: "win", sprite: sprites.flag, label: `Đoạn dài ${initial.paramK} Max`, done: Boolean(extra?.bestRangeSolved) });
    prompt = `Kéo chuột qua ${initial.paramK} ô liên tiếp để xem tổng đoạn vàng!`;
  } else if (stageId === "stage-5-frequency-mark") {
    const got = current.collectedTypes.length;
    const noDup = (extra?.manualDupCount ?? 0) === 0;
    chips.push({ id: "dist", sprite: sprites.basket, label: `${got}/${distinct.size} loại`, done: got >= distinct.size });
    chips.push({ id: "nodup", label: noDup ? "Không trùng" : `Trùng ${extra?.manualDupCount}!`, done: noDup && got > 0 });
    prompt = "Mỗi loại chỉ hái đúng 1 quả — đừng hái trùng!";
  } else if (stageId === "stage-6-festival-2d") {
    const got = current.collectedTypes.length;
    chips.push({ id: "pts", sprite: sprites.basket, label: `${current.score}/100đ`, done: current.score >= 100 });
    chips.push({ id: "set", label: `Đủ 5 loại (+60)`, done: got >= 5 });
    prompt = "Gom đủ 5 loại để nổ thưởng +60! Tối ưu với 30 năng lượng!";
  }

  return {
    chips,
    allDone: chips.length > 0 && chips.every((c) => c.done),
    prompt,
  };
}

export function formatCountdown(sec: number): string {
  const s = Math.max(0, Math.ceil(sec));
  if (s <= 0) return "Chín!";
  if (s < 60) return `${s}s`;
  if (s < 3600) {
    const m = Math.floor(s / 60);
    const r = s % 60;
    return r > 0 && m < 10 ? `${m}p${String(r).padStart(2, "0")}` : `${m}p`;
  }
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return m > 0 ? `${h}g${String(m).padStart(2, "0")}` : `${h}g`;
}

export interface LiveCropState {
  isGrowing: boolean;
  state: string;
  remainingSec: number;
  progress: number;
  watered: boolean;
}

export function computeLiveCropState(entity: GridEntity, nowMs: number): LiveCropState {
  if (entity.kind !== "crop" || entity.state === "frozen") {
    return { isGrowing: false, state: entity.state, remainingSec: 0, progress: 1, watered: Boolean(entity.watered) };
  }
  if (typeof entity.readyAtMs === "number" && entity.readyAtMs > nowMs) {
    const remMs = Math.max(0, entity.readyAtMs - nowMs);
    const hasValidSpan =
      typeof entity.plantedAtMs === "number" &&
      Number.isFinite(entity.plantedAtMs) &&
      entity.readyAtMs > entity.plantedAtMs + 500;
    const spanMs = hasValidSpan
      ? entity.readyAtMs - entity.plantedAtMs!
      : Math.max(1000, (entity.growthSec ?? 30) * 1000);
    const rawProg = 1 - remMs / spanMs;
    return {
      isGrowing: true,
      state: entity.watered ? "growing" : "dry",
      remainingSec: Math.ceil(remMs / 1000),
      progress: Math.max(0.02, Math.min(0.99, rawProg)),
      watered: Boolean(entity.watered),
    };
  }
  return {
    isGrowing: false,
    state: "ripe",
    remainingSec: 0,
    progress: 1,
    watered: Boolean(entity.watered),
  };
}
