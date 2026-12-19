/**
 * Declarative `grid-harvest` WorldRuleSet.
 *
 * Driven entirely by `GridHarvestCaseConfig` + `GridHarvestObjectives`, so new
 * stages teaching loops, conditionals, 1D/2D arrays, prefix sums, marking/frequency
 * arrays, or greedy 2D optimization are pure data definitions (zero engine edits).
 *
 * Future genres (e.g. `grid-maze` for BFS/Dijkstra, `grid-defense` for greedy/DP)
 * register their own `WorldRuleSet` implementing the exact same interface.
 */

import { CROP_CATALOG, getCropDef } from "../islandFarm";
import { getMillMult, MILL_RECIPES } from "../machines";
import type {
  Direction,
  EvaluationCheck,
  EvaluationResult,
  GridCell,
  ReplayEvent,
  StageCaseDef,
  StageDef,
  StudioCommand,
  TraceStats,
  WorldQuery,
  WorldRuleSet,
  WorldState,
} from "../types";

export interface GridHarvestCellSpec {
  terrain?: string;
  kind?: "" | "crop" | "weed" | "rock";
  variant?: number; // 1..5
  state?: "" | "ripe" | "dry" | "growing" | "frozen";
  value?: number;
  mutation?: string;
  blocked?: boolean;
  cost?: number;
  growthSec?: number;
  remainingSec?: number;
  watered?: boolean;
  fertilized?: boolean;
  plantedAtMs?: number;
  readyAtMs?: number;
}

export interface GridHarvestObjectives {
  /** Require harvesting all initially-ripe crops. */
  harvestAllRipe?: boolean;
  /** Require watering all initially-dry crops. */
  waterAllDry?: boolean;
  /** Require clearing all initially-present weeds. */
  clearAllWeeds?: boolean;
  /** Require harvesting every crop with `value >= minValue` and NONE strictly below it. */
  harvestOnlyAtLeastK?: boolean;
  /** Require marking the cell `(x, 0)` (or `(x, y)`) with maximum initial crop value (tie: first). */
  markMaxValueCell?: boolean;
  /** Require `submit_num` matching the total harvested value. */
  submitHarvestedSum?: boolean;
  /** Require `submit_list` matching exact inclusive prefix-sum answers for `queries`. */
  submitQuerySums?: boolean;
  /** Require `submit_range(l, r)` matching the best contiguous window of length `paramK` (tie: smaller l). */
  submitBestWindowK?: boolean;
  /** Require harvesting at least 1 sample of every distinct crop variant present on the map. */
  harvestOneOfEachDistinct?: boolean;
  /** Forbid harvesting the same crop variant more than once. */
  noDuplicateHarvest?: boolean;
  /** Require `submit_num` matching the most frequent initial crop variant (tie: smaller variant ID). */
  submitMostFrequentType?: boolean;
  /** Optional minimum total score required to pass (e.g. ranked optimization stage). */
  minScore?: number;
  /** Optional bonus points awarded once when the actor collects all target crop types. */
  collectionBonus?: { types: number[]; bonus: number };
  /** Generic K×K matching-crop cluster merge bonus (e.g. 2×2 ripe pumpkins -> ×3 value). */
  clusterBonus?: { size: number; variant?: number; mult: number; label?: string };
  /** Score thresholds for 2 and 3 stars (defaults to mistake-free 3 stars when omitted). */
  starThresholds?: { two: number; three: number };
  /** Step limit for earning 3 stars on deterministic stages. */
  threeStarMaxSteps?: number;
}

export interface GridHarvestCaseConfig {
  width: number;
  height: number;
  startX: number;
  startY: number;
  /** `-1` means unlimited energy (for early learning stages). */
  energy: number;
  paramK?: number;
  cells: GridHarvestCellSpec[][];
  queries?: Array<[number, number]>;
  weather?: string;
  realTimeGrowth?: boolean;
  allowPlant?: boolean;
  allowMill?: boolean;
  autoWaterDry?: boolean;
  availableCoins?: number;
  unlockedVariants?: number[];
  nowMs?: number;
  machineLevels?: Record<string, number>;
  inventory?: number[];
  fertilizer?: number;
  hotCrop?: number;
  display?: WorldState["display"];
  objectives: GridHarvestObjectives;
}

const DIR_DELTA: Record<Direction, [number, number]> = {
  N: [0, -1],
  S: [0, 1],
  E: [1, 0],
  W: [-1, 0],
};

function cloneCell(c: GridCell): GridCell {
  return {
    terrain: c.terrain,
    entity: c.entity ? { ...c.entity } : null,
    tag: c.tag,
    blocked: c.blocked,
    cost: c.cost,
  };
}

function parseWatchValue(raw: string): number | string | number[] {
  const s = raw.trim();
  if (s.startsWith("[") && s.endsWith("]")) {
    const inner = s.slice(1, -1).trim();
    if (!inner) return [];
    const parts = inner.split(",").map((p) => p.trim());
    if (parts.every((p) => /^-?\d+$/.test(p))) {
      return parts.map((p) => Number.parseInt(p, 10));
    }
    return s;
  }
  if (/^-?\d+$/.test(s)) return Number.parseInt(s, 10);
  return s;
}

export function createEmptyTraceStats(): TraceStats {
  return {
    commandCount: 0,
    truncated: false,
    mistakes: 0,
    duplicateHarvests: 0,
    harvestedValues: [],
    harvestedPositions: [],
    harvestedTypes: [],
    harvestedMutations: [],
    clusterCombos: 0,
    milledBatches: [],
    fertilizerUsed: 0,
    markedCells: {},
    watchNames: [],
    answers: { nums: [], ranges: [], cells: [], lists: [] },
  };
}

export function cloneWorldState(s: WorldState): WorldState {
  return {
    ...s,
    actor: { ...s.actor },
    counters: { ...s.counters },
    collectedTypes: [...s.collectedTypes],
    queries: s.queries.map((q) => ({ ...q })),
    ...(s.farmMeta
      ? {
          farmMeta: {
            ...s.farmMeta,
            unlockedVariants: [...s.farmMeta.unlockedVariants],
            seedCosts: [...s.farmMeta.seedCosts],
            cropValues: [...s.farmMeta.cropValues],
            cropGrowthSec: [...s.farmMeta.cropGrowthSec],
            ...(s.farmMeta.machineLevels ? { machineLevels: { ...s.farmMeta.machineLevels } } : {}),
            ...(s.farmMeta.inventory ? { inventory: [...s.farmMeta.inventory] } : {}),
            ...(typeof s.farmMeta.fertilizer === "number" ? { fertilizer: s.farmMeta.fertilizer } : {}),
            ...(typeof s.farmMeta.hotCrop === "number" ? { hotCrop: s.farmMeta.hotCrop } : {}),
          },
        }
      : {}),
    display: s.display ? { ...s.display, collectionTargetTypes: s.display.collectionTargetTypes ? [...s.display.collectionTargetTypes] : undefined } : undefined,
    cells: s.cells.map((row) => row.map(cloneCell)),
  };
}

function findRipeCluster(
  state: WorldState,
  x: number,
  y: number,
  variant: number,
  cl: GridHarvestObjectives["clusterBonus"],
): Array<[number, number]> | null {
  if (!cl || cl.size < 2) return null;
  if (cl.variant !== undefined && cl.variant !== variant) return null;
  const sz = cl.size;
  for (let oy = Math.max(0, y - sz + 1); oy <= Math.min(state.height - sz, y); oy++) {
    for (let ox = Math.max(0, x - sz + 1); ox <= Math.min(state.width - sz, x); ox++) {
      let ok = true;
      const pts: Array<[number, number]> = [];
      for (let dy = 0; dy < sz && ok; dy++) {
        for (let dx = 0; dx < sz && ok; dx++) {
          const ent = state.cells[oy + dy]?.[ox + dx]?.entity;
          if (!ent || ent.kind !== "crop" || ent.state !== "ripe" || ent.variant !== variant) ok = false;
          else pts.push([ox + dx, oy + dy]);
        }
      }
      if (ok) return pts;
    }
  }
  return null;
}

export const gridHarvestRuleSet: WorldRuleSet<GridHarvestCaseConfig> = {
  id: "grid-harvest",

  createInitialState(caseDef: StageCaseDef<GridHarvestCaseConfig>): WorldState {
    const cfg = caseDef.config;
    const cells: GridCell[][] = [];
    for (let y = 0; y < cfg.height; y++) {
      const row: GridCell[] = [];
      for (let x = 0; x < cfg.width; x++) {
        const spec = cfg.cells[y]?.[x] ?? {};
        const kind = spec.kind ?? "";
        const blocked = Boolean(spec.blocked ?? kind === "rock");
        row.push({
          terrain: spec.terrain ?? "soil",
          entity: kind
            ? {
                kind,
                variant: Math.trunc(spec.variant ?? 1),
                state: spec.state ?? (kind === "crop" ? "ripe" : ""),
                value: Math.trunc(spec.value ?? (kind === "crop" ? 10 : 0)),
                ...(spec.mutation ? { mutation: spec.mutation } : {}),
                ...(typeof spec.growthSec === "number" ? { growthSec: spec.growthSec } : {}),
                ...(typeof spec.remainingSec === "number" ? { remainingSec: spec.remainingSec } : {}),
                ...(typeof spec.watered === "boolean" ? { watered: spec.watered } : {}),
                ...(typeof spec.fertilized === "boolean" ? { fertilized: spec.fertilized } : {}),
                ...(typeof spec.plantedAtMs === "number" ? { plantedAtMs: spec.plantedAtMs } : {}),
                ...(typeof spec.readyAtMs === "number" ? { readyAtMs: spec.readyAtMs } : {}),
              }
            : null,
          tag: "",
          blocked,
          cost: Math.max(1, Math.trunc(spec.cost ?? 1)),
        });
      }
      cells.push(row);
    }

    const queries: WorldQuery[] = (cfg.queries ?? []).map(([l, r], idx) => ({
      id: idx,
      l,
      r,
      k: cfg.paramK ?? 0,
    }));

    const hasFarmMeta = Boolean(
      cfg.realTimeGrowth ||
        cfg.machineLevels ||
        cfg.unlockedVariants ||
        cfg.inventory ||
        typeof cfg.availableCoins === "number" ||
        typeof cfg.fertilizer === "number" ||
        typeof cfg.hotCrop === "number",
    );

    return {
      width: cfg.width,
      height: cfg.height,
      cells,
      actor: { x: cfg.startX, y: cfg.startY, dir: "E" },
      energy: cfg.energy,
      maxEnergy: cfg.energy,
      score: 0,
      steps: 0,
      paramK: cfg.paramK ?? 0,
      counters: {
        harvested: 0,
        watered: 0,
        cleared: 0,
        planted: 0,
        milled: 0,
        millCoins: 0,
        machineUses: 0,
        debugCmds: 0,
        fertilized: 0,
        coinsSpent: 0,
        harvestedCoins: 0,
        collectionBonusAwarded: 0,
      },
      collectedTypes: [],
      queries,
      ...(cfg.weather ? { weather: cfg.weather } : {}),
      ...(hasFarmMeta
        ? {
            farmMeta: {
              realTimeGrowth: Boolean(cfg.realTimeGrowth),
              coins: Math.max(0, Math.trunc(cfg.availableCoins ?? 0)),
              autoWaterDry: Boolean(cfg.autoWaterDry),
              unlockedVariants: cfg.unlockedVariants ? [...cfg.unlockedVariants] : [1, 2, 3, 4, 5],
              seedCosts: CROP_CATALOG.map((c) => c.seedCost),
              cropValues: CROP_CATALOG.map((c) => c.defaultValue),
              cropGrowthSec: CROP_CATALOG.map((c) => c.growthSec),
              ...(cfg.machineLevels ? { machineLevels: { ...cfg.machineLevels } } : {}),
              inventory:
                (cfg.realTimeGrowth || cfg.allowMill)
                  ? cfg.inventory
                    ? [0, 1, 2, 3, 4].map((i) => Math.max(0, Math.trunc(cfg.inventory?.[i] ?? 0)))
                    : [0, 0, 0, 0, 0]
                  : [0, 0, 0, 0, 0],
              fertilizer: Math.max(0, Math.trunc(cfg.fertilizer ?? 0)),
              hotCrop: Math.max(0, Math.min(5, Math.trunc(cfg.hotCrop ?? 0))),
            },
          }
        : {}),
      display: cfg.display,
    };
  },

  applyCommand(state, cmd, caseDef, stage, stats, nextSeq): ReplayEvent[] {
    const events: ReplayEvent[] = [];
    const cfg = caseDef.config;
    const pushStat = () => {
      events.push({
        seq: nextSeq(),
        type: "stat",
        score: state.score,
        energy: state.energy,
        steps: state.steps,
        counters: { ...state.counters },
        collectedTypes: [...state.collectedTypes],
      });
    };

    if (cmd.cmd === "move") {
      const [dx, dy] = DIR_DELTA[cmd.dir];
      const nx = state.actor.x + dx;
      const ny = state.actor.y + dy;
      state.actor.dir = cmd.dir;
      if (nx < 0 || nx >= state.width || ny < 0 || ny >= state.height) {
        stats.mistakes++;
        events.push({ seq: nextSeq(), type: "bump", x: state.actor.x, y: state.actor.y, dir: cmd.dir, reason: "Chạm mép vườn!" });
        events.push({ seq: nextSeq(), type: "fx", kind: "warn", x: state.actor.x, y: state.actor.y, text: "Hết đường" });
        return events;
      }
      const target = state.cells[ny][nx];
      if (target.blocked) {
        stats.mistakes++;
        events.push({ seq: nextSeq(), type: "bump", x: nx, y: ny, dir: cmd.dir, reason: "Có tảng đá chắn đường!" });
        events.push({ seq: nextSeq(), type: "fx", kind: "warn", x: nx, y: ny, text: "Chặn!" });
        return events;
      }
      if (state.energy >= 0 && state.energy < target.cost) {
        events.push({ seq: nextSeq(), type: "bump", x: state.actor.x, y: state.actor.y, dir: cmd.dir, reason: "Hết năng lượng!" });
        events.push({ seq: nextSeq(), type: "fx", kind: "warn", x: state.actor.x, y: state.actor.y, text: "Hết sức" });
        return events;
      }
      if (state.energy >= 0) state.energy -= target.cost;
      state.actor.x = nx;
      state.actor.y = ny;
      state.steps += 1;
      events.push({ seq: nextSeq(), type: "move", x: nx, y: ny, dir: cmd.dir, energy: state.energy, steps: state.steps });
      return events;
    }

    if (cmd.cmd === "goto") {
      if (!stage.allowTeleport) {
        stats.mistakes++;
        events.push({ seq: nextSeq(), type: "fx", kind: "warn", x: state.actor.x, y: state.actor.y, text: "Cần đi bộ!" });
        return events;
      }
      if (cmd.x < 0 || cmd.x >= state.width || cmd.y < 0 || cmd.y >= state.height || state.cells[cmd.y][cmd.x].blocked) {
        stats.mistakes++;
        events.push({ seq: nextSeq(), type: "fx", kind: "warn", x: state.actor.x, y: state.actor.y, text: "Ô không hợp lệ" });
        return events;
      }
      if (cmd.x !== state.actor.x) state.actor.dir = cmd.x > state.actor.x ? "E" : "W";
      state.actor.x = cmd.x;
      state.actor.y = cmd.y;
      events.push({ seq: nextSeq(), type: "move", x: cmd.x, y: cmd.y, dir: state.actor.dir, teleport: true, energy: state.energy, steps: state.steps });
      return events;
    }

    if (cmd.cmd === "act") {
      const { x, y } = state.actor;
      const cell = state.cells[y][x];
      if (cmd.kind !== "fertilize" && state.energy === 0) {
        events.push({ seq: nextSeq(), type: "fx", kind: "warn", x, y, text: "Hết sức" });
        return events;
      }

      if (cmd.kind === "harvest") {
        if (!cell.entity || cell.entity.kind !== "crop" || cell.entity.state !== "ripe") {
          stats.mistakes++;
          const msg =
            cell.entity?.state === "frozen"
              ? "Đóng băng! Tưới trước!"
              : cfg.realTimeGrowth && cell.entity?.state === "growing"
                ? "Đang lớn (×2)!"
                : cfg.realTimeGrowth && cell.entity?.state === "dry"
                  ? "Chưa chín! Tưới ×2!"
                  : "Chưa chín!";
          events.push({ seq: nextSeq(), type: "fx", kind: "warn", x, y, text: msg });
          return events;
        }
        const variant = cell.entity.variant;
        if (state.energy > 0) state.energy -= 1;
        state.steps += 1;

        const cl = cfg.objectives.clusterBonus;
        const clusterCells = findRipeCluster(state, x, y, variant, cl);
        const targets: Array<[number, number]> = clusterCells ?? [[x, y]];
        let rawSum = 0;
        let anyDup = false;
        let anyHot = false;
        for (const [tx, ty] of targets) {
          const tc = state.cells[ty][tx];
          const ent = tc.entity!;
          const isHot = Boolean(cfg.realTimeGrowth && cfg.hotCrop && ent.variant === cfg.hotCrop);
          if (isHot) anyHot = true;
          const baseVal = isHot ? Math.round(ent.value * 1.3) : ent.value;
          rawSum += baseVal;
          stats.harvestedValues.push(baseVal);
          stats.harvestedPositions.push([tx, ty]);
          stats.harvestedTypes.push(ent.variant);
          stats.harvestedMutations.push({
            variant: ent.variant,
            mutation: ent.mutation || "normal",
            value: baseVal,
          });
          if (state.farmMeta?.inventory && ent.variant >= 1 && ent.variant <= 5) {
            state.farmMeta.inventory[ent.variant - 1] = (state.farmMeta.inventory[ent.variant - 1] ?? 0) + 1;
          }
          if (state.collectedTypes.includes(ent.variant)) {
            anyDup = true;
            stats.duplicateHarvests += 1;
          } else {
            state.collectedTypes.push(ent.variant);
            state.collectedTypes.sort((a, b) => a - b);
          }
          tc.entity = null;
          if (cfg.realTimeGrowth) tc.terrain = cfg.autoWaterDry ? "wet" : "soil";
          events.push({ seq: nextSeq(), type: "tile", x: tx, y: ty, cell: cloneCell(tc) });
        }

        const val = clusterCells && cl ? Math.round(rawSum * cl.mult) : rawSum;
        const scanLv = cfg.machineLevels ? (cfg.machineLevels.scanner ?? 1) : 1;
        const scanBonus = scanLv >= 3 ? 4 * targets.length : scanLv === 2 ? 2 * targets.length : 0;
        const totalGain = val + scanBonus;
        const hotSuffix = anyHot ? " 🔥" : "";
        if (clusterCells) stats.clusterCombos += 1;
        state.score += totalGain;
        if (cfg.realTimeGrowth) state.counters.harvestedCoins = (state.counters.harvestedCoins || 0) + totalGain;
        state.counters.harvested = (state.counters.harvested || 0) + targets.length;
        events.push({ seq: nextSeq(), type: "act", kind: "harvest", x, y, energy: state.energy, score: state.score });

        if (clusterCells && cl) {
          events.push({ seq: nextSeq(), type: "fx", kind: "confetti", x, y, text: `${cl.label || `Cụm ${cl.size}×${cl.size}`} +${totalGain}!${hotSuffix}` });
          events.push({ seq: nextSeq(), type: "say", tone: "happy", text: `${cl.label || "Khổng lồ!"} ×${cl.mult} (+${totalGain})${hotSuffix}` });
        } else if (anyDup && cfg.objectives.noDuplicateHarvest && targets.length === 1) {
          events.push({ seq: nextSeq(), type: "fx", kind: "warn", x, y, text: `Trùng #${variant}!` });
        } else {
          events.push({ seq: nextSeq(), type: "fx", kind: "sparkle", x, y, text: `+${totalGain}${hotSuffix}` });
        }

        // Collection bonus (when all target species are marked/collected at least once)
        const cb = cfg.objectives.collectionBonus;
        if (cb && !state.counters.collectionBonusAwarded) {
          const hasAll = cb.types.every((t) => state.collectedTypes.includes(t));
          if (hasAll) {
            state.counters.collectionBonusAwarded = 1;
            state.score += cb.bonus;
            if (cfg.realTimeGrowth) state.counters.harvestedCoins = (state.counters.harvestedCoins || 0) + cb.bonus;
            events.push({ seq: nextSeq(), type: "fx", kind: "confetti", x, y, text: `Đủ bộ +${cb.bonus}!` });
            events.push({ seq: nextSeq(), type: "say", tone: "happy", text: `Đủ ${cb.types.length} loại! +${cb.bonus} điểm!` });
          }
        }
        pushStat();
        return events;
      }

      if (cmd.kind === "water") {
        if (cfg.realTimeGrowth && cell.entity?.kind === "crop" && cell.entity.state === "growing") {
          stats.mistakes++;
          events.push({ seq: nextSeq(), type: "fx", kind: "warn", x, y, text: "Đã tưới (×2)!" });
          return events;
        }
        if (!cell.entity || cell.entity.kind !== "crop" || (cell.entity.state !== "dry" && cell.entity.state !== "frozen")) {
          stats.mistakes++;
          events.push({ seq: nextSeq(), type: "fx", kind: "warn", x, y, text: "Không cần tưới" });
          return events;
        }
        const wasFrozen = cell.entity.state === "frozen";
        if (state.energy > 0) state.energy -= 1;
        state.steps += 1;
        cell.terrain = "wet";
        if (cfg.realTimeGrowth && !wasFrozen) {
          cell.entity.state = "growing";
          cell.entity.watered = true;
          if (typeof cell.entity.readyAtMs === "number" && typeof cfg.nowMs === "number") {
            const rem = Math.max(1000, cell.entity.readyAtMs - cfg.nowMs);
            const nextRem = Math.max(1000, Math.ceil(rem / 2));
            cell.entity.readyAtMs = cfg.nowMs + nextRem;
            cell.entity.remainingSec = Math.ceil(nextRem / 1000);
          } else if (typeof cell.entity.remainingSec === "number") {
            cell.entity.remainingSec = Math.max(1, Math.ceil(cell.entity.remainingSec / 2));
          }
          state.counters.watered = (state.counters.watered || 0) + 1;
          state.score += 2;
          events.push({ seq: nextSeq(), type: "act", kind: "water", x, y, energy: state.energy, score: state.score });
          events.push({ seq: nextSeq(), type: "tile", x, y, cell: cloneCell(cell) });
          events.push({ seq: nextSeq(), type: "fx", kind: "splash", x, y, text: "Tưới ×2! +2" });
          pushStat();
          return events;
        }
        cell.entity.state = "ripe";
        state.counters.watered = (state.counters.watered || 0) + 1;
        if (wasFrozen) state.counters.thawed = (state.counters.thawed || 0) + 1;
        state.score += 5;
        events.push({ seq: nextSeq(), type: "act", kind: "water", x, y, energy: state.energy, score: state.score });
        events.push({ seq: nextSeq(), type: "tile", x, y, cell: cloneCell(cell) });
        events.push({ seq: nextSeq(), type: "fx", kind: "splash", x, y, text: wasFrozen ? "Rã đông +5" : "Tưới +5" });
        pushStat();
        return events;
      }

      if (cmd.kind === "clear") {
        if (!cell.entity || cell.entity.kind !== "weed") {
          stats.mistakes++;
          events.push({ seq: nextSeq(), type: "fx", kind: "warn", x, y, text: "Không có cỏ" });
          return events;
        }
        if (state.energy > 0) state.energy -= 1;
        state.steps += 1;
        cell.entity = null;
        state.counters.cleared = (state.counters.cleared || 0) + 1;
        state.score += 5;
        events.push({ seq: nextSeq(), type: "act", kind: "clear", x, y, energy: state.energy, score: state.score });
        events.push({ seq: nextSeq(), type: "tile", x, y, cell: cloneCell(cell) });
        events.push({ seq: nextSeq(), type: "fx", kind: "pop", x, y, text: "Sạch cỏ +5" });
        pushStat();
        return events;
      }

      if (cmd.kind === "plant") {
        if (!(cfg.allowPlant ?? Boolean(cfg.realTimeGrowth))) {
          stats.mistakes++;
          events.push({ seq: nextSeq(), type: "fx", kind: "warn", x, y, text: "Lệnh gieo chỉ dùng ở Vườn Tự Do!" });
          return events;
        }
        if (cell.entity || (cell.terrain !== "soil" && cell.terrain !== "wet")) {
          stats.mistakes++;
          events.push({ seq: nextSeq(), type: "fx", kind: "warn", x, y, text: "Không trồng được" });
          return events;
        }
        const variant = Math.max(1, Math.min(5, cmd.arg || 1));
        if (cfg.realTimeGrowth) {
          if (cfg.unlockedVariants && !cfg.unlockedVariants.includes(variant)) {
            stats.mistakes++;
            events.push({ seq: nextSeq(), type: "fx", kind: "warn", x, y, text: `Chưa mở #${variant}` });
            return events;
          }
          const def = getCropDef(variant);
          const budget = (cfg.availableCoins ?? 0) + (state.counters.harvestedCoins ?? 0) - (state.counters.coinsSpent ?? 0);
          if (budget < def.seedCost) {
            stats.mistakes++;
            events.push({ seq: nextSeq(), type: "fx", kind: "warn", x, y, text: `Thiếu Xu (${def.seedCost})` });
            return events;
          }
          state.counters.coinsSpent = (state.counters.coinsSpent ?? 0) + def.seedCost;
          if (state.energy > 0) state.energy -= 1;
          state.steps += 1;
          const isWet = Boolean(cfg.autoWaterDry);
          const remSec = isWet ? Math.max(1, Math.ceil(def.growthSec / 2)) : def.growthSec;
          const now = cfg.nowMs ?? Date.now();
          cell.terrain = isWet ? "wet" : "soil";
          cell.entity = {
            kind: "crop",
            variant,
            state: isWet ? "growing" : "dry",
            value: def.defaultValue,
            growthSec: def.growthSec,
            remainingSec: remSec,
            watered: isWet,
            plantedAtMs: now,
            readyAtMs: now + remSec * 1000,
          };
          state.counters.planted = (state.counters.planted || 0) + 1;
          events.push({ seq: nextSeq(), type: "act", kind: "plant", x, y, energy: state.energy, score: state.score });
          events.push({ seq: nextSeq(), type: "tile", x, y, cell: cloneCell(cell) });
          events.push({ seq: nextSeq(), type: "fx", kind: "pop", x, y, text: isWet ? "Gieo (×2)" : "Gieo hạt" });
          pushStat();
          return events;
        }
        if (state.energy > 0) state.energy -= 1;
        state.steps += 1;
        cell.entity = { kind: "crop", variant, state: "dry", value: 10 };
        state.counters.planted = (state.counters.planted || 0) + 1;
        events.push({ seq: nextSeq(), type: "act", kind: "plant", x, y, energy: state.energy, score: state.score });
        events.push({ seq: nextSeq(), type: "tile", x, y, cell: cloneCell(cell) });
        events.push({ seq: nextSeq(), type: "fx", kind: "pop", x, y, text: "Gieo hạt" });
        pushStat();
        return events;
      }

      if (cmd.kind === "sprinkler") {
        state.counters.machineUses = (state.counters.machineUses || 0) + 1;
        const lv = cfg.machineLevels?.sprinkler ?? 1;
        const deltas: Array<[number, number]> =
          lv >= 3
            ? [[-1,-1],[0,-1],[1,-1],[-1,0],[0,0],[1,0],[-1,1],[0,1],[1,1]]
            : lv === 2
              ? [[0,0],[1,0],[-1,0],[0,1],[0,-1]]
              : [[0,0]];
        let hit = 0;
        let gain = 0;
        for (const [dx, dy] of deltas) {
          const tx = x + dx;
          const ty = y + dy;
          if (tx < 0 || tx >= state.width || ty < 0 || ty >= state.height) continue;
          const tc = state.cells[ty][tx];
          if (!tc.entity || tc.entity.kind !== "crop") continue;
          if (tc.entity.state === "frozen") {
            tc.terrain = "wet";
            tc.entity.state = "ripe";
            state.counters.watered = (state.counters.watered || 0) + 1;
            state.counters.thawed = (state.counters.thawed || 0) + 1;
            gain += 5;
            hit++;
            events.push({ seq: nextSeq(), type: "tile", x: tx, y: ty, cell: cloneCell(tc) });
          } else if (tc.entity.state === "dry") {
            tc.terrain = "wet";
            if (cfg.realTimeGrowth) {
              tc.entity.state = "growing";
              tc.entity.watered = true;
              if (typeof tc.entity.readyAtMs === "number" && typeof cfg.nowMs === "number") {
                const rem = Math.max(1000, tc.entity.readyAtMs - cfg.nowMs);
                const nextRem = Math.max(1000, Math.ceil(rem / 2));
                tc.entity.readyAtMs = cfg.nowMs + nextRem;
                tc.entity.remainingSec = Math.ceil(nextRem / 1000);
              } else if (typeof tc.entity.remainingSec === "number") {
                tc.entity.remainingSec = Math.max(1, Math.ceil(tc.entity.remainingSec / 2));
              }
              gain += 2;
            } else {
              tc.entity.state = "ripe";
              gain += 5;
            }
            state.counters.watered = (state.counters.watered || 0) + 1;
            hit++;
            events.push({ seq: nextSeq(), type: "tile", x: tx, y: ty, cell: cloneCell(tc) });
          }
        }
        if (hit === 0) {
          stats.mistakes++;
          events.push({ seq: nextSeq(), type: "fx", kind: "warn", x, y, text: "Không cần phun" });
          return events;
        }
        if (state.energy > 0) state.energy -= 1;
        state.steps += 1;
        state.score += gain;
        events.push({ seq: nextSeq(), type: "act", kind: "sprinkler", x, y, energy: state.energy, score: state.score });
        events.push({ seq: nextSeq(), type: "fx", kind: "splash", x, y, text: `Phun ×${hit}!` });
        pushStat();
        return events;
      }

      if (cmd.kind === "planter") {
        if (!(cfg.allowPlant ?? Boolean(cfg.realTimeGrowth))) {
          stats.mistakes++;
          events.push({ seq: nextSeq(), type: "fx", kind: "warn", x, y, text: "Máy gieo chỉ dùng ở Vườn Tự Do!" });
          return events;
        }
        state.counters.machineUses = (state.counters.machineUses || 0) + 1;
        const lv = cfg.machineLevels?.planter ?? 1;
        const variant = Math.max(1, Math.min(5, cmd.arg || 1));
        if (cfg.unlockedVariants && !cfg.unlockedVariants.includes(variant)) {
          stats.mistakes++;
          events.push({ seq: nextSeq(), type: "fx", kind: "warn", x, y, text: `Chưa mở #${variant}` });
          return events;
        }
        const def = getCropDef(variant);
        const discount = lv >= 3 ? 0.75 : lv === 2 ? 0.85 : 1;
        const cost = cfg.realTimeGrowth ? Math.floor(def.seedCost * discount) : 0;
        const targets: Array<[number, number]> = lv >= 3 ? [[x, y], [x + 1, y]] : [[x, y]];
        let hit = 0;
        for (const [tx, ty] of targets) {
          if (tx < 0 || tx >= state.width || ty < 0 || ty >= state.height) continue;
          const tc = state.cells[ty][tx];
          if (tc.entity || (tc.terrain !== "soil" && tc.terrain !== "wet")) continue;
          if (cfg.realTimeGrowth) {
            const budget = (cfg.availableCoins ?? 0) + (state.counters.harvestedCoins ?? 0) - (state.counters.coinsSpent ?? 0);
            if (budget < cost) continue;
            state.counters.coinsSpent = (state.counters.coinsSpent ?? 0) + cost;
            const isWet = Boolean(cfg.autoWaterDry);
            const remSec = isWet ? Math.max(1, Math.ceil(def.growthSec / 2)) : def.growthSec;
            const now = cfg.nowMs ?? Date.now();
            tc.terrain = isWet ? "wet" : "soil";
            tc.entity = {
              kind: "crop",
              variant,
              state: isWet ? "growing" : "dry",
              value: def.defaultValue,
              growthSec: def.growthSec,
              remainingSec: remSec,
              watered: isWet,
              plantedAtMs: now,
              readyAtMs: now + remSec * 1000,
            };
          } else {
            tc.entity = { kind: "crop", variant, state: "dry", value: 10 };
          }
          state.counters.planted = (state.counters.planted || 0) + 1;
          hit++;
          events.push({ seq: nextSeq(), type: "tile", x: tx, y: ty, cell: cloneCell(tc) });
        }
        if (hit === 0) {
          stats.mistakes++;
          events.push({ seq: nextSeq(), type: "fx", kind: "warn", x, y, text: "Không gieo được" });
          return events;
        }
        if (state.energy > 0) state.energy -= 1;
        state.steps += 1;
        events.push({ seq: nextSeq(), type: "act", kind: "planter", x, y, energy: state.energy, score: state.score });
        events.push({ seq: nextSeq(), type: "fx", kind: "pop", x, y, text: `Máy gieo ×${hit}` });
        pushStat();
        return events;
      }

      if (cmd.kind === "harvester") {
        state.counters.machineUses = (state.counters.machineUses || 0) + 1;
        const hasMachines = Boolean(cfg.machineLevels);
        const lv = hasMachines ? (cfg.machineLevels?.harvester ?? 1) : 1;
        const scanLv = hasMachines ? (cfg.machineLevels?.scanner ?? 1) : 1;
        const scanBonus = scanLv >= 3 ? 4 : scanLv === 2 ? 2 : 0;
        const mult = hasMachines ? (lv >= 3 ? 1.35 : lv === 2 ? 1.2 : 1) : 1;
        const sweep: Array<[number, number]> = lv >= 3 ? [[x, y], [x + 1, y]] : [[x, y]];
        const cl = cfg.objectives.clusterBonus;
        let hit = 0;
        let totalVal = 0;
        let anyHot = false;
        let anyCluster = false;

        for (const [sx, sy] of sweep) {
          if (sx < 0 || sx >= state.width || sy < 0 || sy >= state.height) continue;
          const sc = state.cells[sy][sx];
          if (!sc.entity || sc.entity.kind !== "crop" || sc.entity.state !== "ripe") continue;
          const clusterCells = findRipeCluster(state, sx, sy, sc.entity.variant, cl);
          const groupTargets: Array<[number, number]> = clusterCells ?? [[sx, sy]];
          let groupRaw = 0;
          for (const [tx, ty] of groupTargets) {
            const tc = state.cells[ty][tx];
            const ent = tc.entity!;
            const isHot = Boolean(cfg.realTimeGrowth && cfg.hotCrop && ent.variant === cfg.hotCrop);
            if (isHot) anyHot = true;
            const baseVal = isHot ? Math.round(ent.value * 1.3) : ent.value;
            groupRaw += baseVal;
            const tileDisplayVal = Math.round(baseVal * mult) + scanBonus;
            stats.harvestedValues.push(tileDisplayVal);
            stats.harvestedPositions.push([tx, ty]);
            stats.harvestedTypes.push(ent.variant);
            stats.harvestedMutations.push({ variant: ent.variant, mutation: ent.mutation || "normal", value: tileDisplayVal });
            if (state.farmMeta?.inventory && ent.variant >= 1 && ent.variant <= 5) {
              state.farmMeta.inventory[ent.variant - 1] = (state.farmMeta.inventory[ent.variant - 1] ?? 0) + 1;
            }
            if (state.collectedTypes.includes(ent.variant)) stats.duplicateHarvests += 1;
            else {
              state.collectedTypes.push(ent.variant);
              state.collectedTypes.sort((a, b) => a - b);
            }
            tc.entity = null;
            if (cfg.realTimeGrowth) tc.terrain = cfg.autoWaterDry ? "wet" : "soil";
            state.counters.harvested = (state.counters.harvested || 0) + 1;
            hit++;
            events.push({ seq: nextSeq(), type: "tile", x: tx, y: ty, cell: cloneCell(tc) });
          }
          if (clusterCells && cl) {
            stats.clusterCombos += 1;
            anyCluster = true;
            totalVal += Math.round(Math.round(groupRaw * cl.mult) * mult) + scanBonus * groupTargets.length;
          } else {
            totalVal += Math.round(groupRaw * mult) + scanBonus;
          }
        }
        if (hit === 0) {
          stats.mistakes++;
          events.push({ seq: nextSeq(), type: "fx", kind: "warn", x, y, text: "Không có cây chín" });
          return events;
        }
        if (state.energy > 0) state.energy -= 1;
        state.steps += 1;
        state.score += totalVal;
        if (cfg.realTimeGrowth) state.counters.harvestedCoins = (state.counters.harvestedCoins || 0) + totalVal;
        const hotSuffix = anyHot ? " 🔥" : "";
        events.push({ seq: nextSeq(), type: "act", kind: "harvester", x, y, energy: state.energy, score: state.score });
        if (anyCluster && cl) {
          events.push({ seq: nextSeq(), type: "fx", kind: "confetti", x, y, text: `${cl.label || `Cụm ${cl.size}×${cl.size}`} +${totalVal}!${hotSuffix}` });
          events.push({ seq: nextSeq(), type: "say", tone: "happy", text: `${cl.label || "Khổng lồ!"} ×${cl.mult} (+${totalVal})${hotSuffix}` });
        } else {
          events.push({ seq: nextSeq(), type: "fx", kind: "sparkle", x, y, text: `Máy gặt +${totalVal}!${hotSuffix}` });
        }
        const cb = cfg.objectives.collectionBonus;
        if (cb && !state.counters.collectionBonusAwarded && cb.types.every((t) => state.collectedTypes.includes(t))) {
          state.counters.collectionBonusAwarded = 1;
          state.score += cb.bonus;
          if (cfg.realTimeGrowth) state.counters.harvestedCoins = (state.counters.harvestedCoins || 0) + cb.bonus;
          events.push({ seq: nextSeq(), type: "fx", kind: "confetti", x, y, text: `Đủ bộ +${cb.bonus}!` });
        }
        pushStat();
        return events;
      }

      if (cmd.kind === "mill") {
        if (!(cfg.allowMill ?? Boolean(cfg.realTimeGrowth))) {
          stats.mistakes++;
          events.push({ seq: nextSeq(), type: "fx", kind: "warn", x, y, text: "Máy xay chỉ dùng ở Vườn Tự Do!" });
          return events;
        }
        const speciesId = Math.trunc(cmd.arg || 0);
        if (cfg.unlockedVariants && !cfg.unlockedVariants.includes(speciesId)) {
          stats.mistakes++;
          events.push({ seq: nextSeq(), type: "fx", kind: "warn", x, y, text: `Chưa mở khóa nông sản #${speciesId}!` });
          return events;
        }
        const recipe = MILL_RECIPES.find((r) => r.speciesId === speciesId);
        const invArr = state.farmMeta?.inventory;
        if (!recipe || !invArr || (invArr[speciesId - 1] ?? 0) < recipe.inputQty) {
          stats.mistakes++;
          events.push({ seq: nextSeq(), type: "fx", kind: "warn", x, y, text: "Thiếu nguyên liệu xay!" });
          return events;
        }
        if (state.energy > 0) state.energy -= 1;
        state.steps += 1;
        invArr[speciesId - 1] -= recipe.inputQty;
        const coins = Math.round(recipe.baseCoins * getMillMult(cfg.machineLevels?.mill ?? 1));
        state.counters.millCoins = (state.counters.millCoins || 0) + coins;
        state.counters.machineUses = (state.counters.machineUses || 0) + 1;
        if (cfg.realTimeGrowth) state.counters.harvestedCoins = (state.counters.harvestedCoins || 0) + coins;
        state.counters.milled = (state.counters.milled || 0) + 1;
        stats.milledBatches.push({ speciesId, inputQty: recipe.inputQty, coinsEarned: coins });
        events.push({ seq: nextSeq(), type: "act", kind: "mill", x, y, energy: state.energy, score: state.score });
        events.push({ seq: nextSeq(), type: "fx", kind: "confetti", x, y, text: `Xay ${recipe.emoji} +${coins}!` });
        pushStat();
        return events;
      }

      if (cmd.kind === "fertilize") {
        if (!(cfg.allowPlant ?? Boolean(cfg.realTimeGrowth))) {
          stats.mistakes++;
          events.push({ seq: nextSeq(), type: "fx", kind: "warn", x, y, text: "Bón phân chỉ dùng ở Vườn Tự Do!" });
          return events;
        }
        if (!cell.entity || cell.entity.kind !== "crop" || (cell.entity.state !== "dry" && cell.entity.state !== "growing") || cell.entity.fertilized) {
          stats.mistakes++;
          events.push({ seq: nextSeq(), type: "fx", kind: "warn", x, y, text: "Ô này không cần bón!" });
          return events;
        }
        if (!state.farmMeta || (state.farmMeta.fertilizer ?? 0) < 1) {
          stats.mistakes++;
          events.push({ seq: nextSeq(), type: "fx", kind: "warn", x, y, text: "Hết phân bón!" });
          return events;
        }
        state.farmMeta.fertilizer = (state.farmMeta.fertilizer ?? 0) - 1;
        cell.entity.fertilized = true;
        state.counters.fertilized = (state.counters.fertilized || 0) + 1;
        stats.fertilizerUsed += 1;
        events.push({ seq: nextSeq(), type: "tile", x, y, cell: cloneCell(cell) });
        events.push({ seq: nextSeq(), type: "act", kind: "fertilize", x, y, energy: state.energy, score: state.score });
        events.push({ seq: nextSeq(), type: "fx", kind: "sparkle", x, y, text: "✨ Bón phân!" });
        pushStat();
        return events;
      }

      stats.mistakes++;
      return events;
    }

    if (cmd.cmd === "mark") {
      if ((state.counters.debugCmds || 0) >= 60) return events;
      state.counters.debugCmds = (state.counters.debugCmds || 0) + 1;
      if (cmd.x >= 0 && cmd.x < state.width && cmd.y >= 0 && cmd.y < state.height) {
        const tag = cmd.tag === "sky" || cmd.tag === "gold" ? cmd.tag : "gold";
        state.cells[cmd.y][cmd.x].tag = tag;
        stats.markedCells[`${cmd.x},${cmd.y}`] = tag;
        events.push({ seq: nextSeq(), type: "mark", x: cmd.x, y: cmd.y, tag });
        events.push({ seq: nextSeq(), type: "fx", kind: "pop", x: cmd.x, y: cmd.y });
      }
      return events;
    }

    if (cmd.cmd === "hl_range") {
      if ((state.counters.debugCmds || 0) >= 60) return events;
      state.counters.debugCmds = (state.counters.debugCmds || 0) + 1;
      const cells: Array<[number, number]> = [];
      const row = Math.max(0, Math.min(state.height - 1, cmd.row));
      const lo = Math.max(0, Math.min(cmd.l, cmd.r));
      const hi = Math.min(state.width - 1, Math.max(cmd.l, cmd.r));
      for (let cx = lo; cx <= hi; cx++) cells.push([cx, row]);
      events.push({
        seq: nextSeq(),
        type: "highlight",
        overlay: { cells, color: cmd.color || "gold", label: cmd.label || `[${lo}..${hi}]` },
      });
      return events;
    }

    if (cmd.cmd === "hl_cell") {
      if ((state.counters.debugCmds || 0) >= 60) return events;
      state.counters.debugCmds = (state.counters.debugCmds || 0) + 1;
      if (cmd.x >= 0 && cmd.x < state.width && cmd.y >= 0 && cmd.y < state.height) {
        events.push({
          seq: nextSeq(),
          type: "highlight",
          overlay: { cells: [[cmd.x, cmd.y]], color: cmd.color || "sky", label: cmd.label || `(${cmd.x},${cmd.y})` },
        });
      }
      return events;
    }

    if (cmd.cmd === "hl_clear") {
      events.push({ seq: nextSeq(), type: "highlight", overlay: null });
      return events;
    }

    if (cmd.cmd === "watch") {
      if ((state.counters.debugCmds || 0) >= 60) return events;
      state.counters.debugCmds = (state.counters.debugCmds || 0) + 1;
      if (!stats.watchNames.includes(cmd.name)) stats.watchNames.push(cmd.name);
      events.push({ seq: nextSeq(), type: "watch", name: cmd.name, value: parseWatchValue(cmd.raw) });
      return events;
    }

    if (cmd.cmd === "say") {
      if ((state.counters.debugCmds || 0) >= 60) return events;
      state.counters.debugCmds = (state.counters.debugCmds || 0) + 1;
      events.push({ seq: nextSeq(), type: "say", tone: cmd.tone, text: cmd.text });
      return events;
    }

    if (cmd.cmd === "ans_num") {
      stats.answers.nums.push(cmd.value);
      events.push({ seq: nextSeq(), type: "answer", kind: "num", value: cmd.value, label: `Gửi số: ${cmd.value}` });
      return events;
    }

    if (cmd.cmd === "ans_range") {
      stats.answers.ranges.push([cmd.l, cmd.r]);
      events.push({ seq: nextSeq(), type: "answer", kind: "range", value: [cmd.l, cmd.r], label: `Gửi đoạn: [${cmd.l}, ${cmd.r}]` });
      return events;
    }

    if (cmd.cmd === "ans_cell") {
      stats.answers.cells.push([cmd.x, cmd.y]);
      events.push({ seq: nextSeq(), type: "answer", kind: "cell", value: [cmd.x, cmd.y], label: `Gửi ô: (${cmd.x}, ${cmd.y})` });
      return events;
    }

    if (cmd.cmd === "ans_list") {
      stats.answers.lists.push(cmd.values);
      events.push({ seq: nextSeq(), type: "answer", kind: "list", value: cmd.values, label: `Gửi mảng: [${cmd.values.join(", ")}]` });
      return events;
    }

    return events;
  },

  evaluate(initial, final, caseDef, _stage, stats): EvaluationResult {
    const obj = caseDef.config.objectives;
    const checks: EvaluationCheck[] = [];

    let initRipe = 0;
    let initDry = 0;
    let initWeeds = 0;
    let maxVal = -Infinity;
    let maxPos: [number, number] = [0, 0];
    const row0Vals: number[] = [];
    const typeCounts = new Map<number, number>();
    const qualifyingKeys = new Set<string>();

    for (let y = 0; y < initial.height; y++) {
      for (let x = 0; x < initial.width; x++) {
        const e = initial.cells[y][x].entity;
        if (y === 0) row0Vals.push(e && e.kind === "crop" ? e.value : 0);
        if (!e) continue;
        if (e.kind === "crop") {
          if (e.state === "ripe") initRipe++;
          if (e.state === "dry") initDry++;
          if (e.value > maxVal) {
            maxVal = e.value;
            maxPos = [x, y];
          }
          if (e.value >= initial.paramK) qualifyingKeys.add(`${x},${y}`);
          if (e.variant > 0) typeCounts.set(e.variant, (typeCounts.get(e.variant) || 0) + 1);
        } else if (e.kind === "weed") {
          initWeeds++;
        }
      }
    }

    if (obj.harvestAllRipe) {
      const harvestedKeys = new Set(stats.harvestedPositions.map(([x, y]) => `${x},${y}`));
      let initRipeActual = 0;
      let harvestedMatch = 0;
      for (let y = 0; y < initial.height; y++) {
        for (let x = 0; x < initial.width; x++) {
          const e = initial.cells[y][x].entity;
          if (e && e.kind === "crop" && e.state === "ripe") {
            initRipeActual++;
            if (harvestedKeys.has(`${x},${y}`)) harvestedMatch++;
          }
        }
      }
      checks.push({
        label: `Thu hoạch hết ${initRipeActual} ô cây chín`,
        ok: harvestedMatch >= initRipeActual,
        detail: `${harvestedMatch}/${initRipeActual}`,
      });
    }

    if (obj.waterAllDry) {
      let initDryActual = 0;
      let wateredMatch = 0;
      for (let y = 0; y < initial.height; y++) {
        for (let x = 0; x < initial.width; x++) {
          const e = initial.cells[y][x].entity;
          if (e && e.kind === "crop" && e.state === "dry") {
            initDryActual++;
            const fe = final.cells[y][x].entity;
            if (!fe || fe.kind !== "crop" || fe.state !== "dry") wateredMatch++;
          }
        }
      }
      const done = final.counters.watered || 0;
      checks.push({
        label: `Tưới hết ${initDryActual} mầm khô`,
        ok: wateredMatch >= initDryActual && done >= initDryActual,
        detail: `${wateredMatch}/${initDryActual}`,
      });
    }

    if (obj.clearAllWeeds) {
      let initWeedsActual = 0;
      let clearedMatch = 0;
      for (let y = 0; y < initial.height; y++) {
        for (let x = 0; x < initial.width; x++) {
          const e = initial.cells[y][x].entity;
          if (e && e.kind === "weed") {
            initWeedsActual++;
            const fe = final.cells[y][x].entity;
            if (!fe || fe.kind !== "weed") clearedMatch++;
          }
        }
      }
      checks.push({
        label: `Nhổ sạch ${initWeedsActual} bụi cỏ dại`,
        ok: clearedMatch >= initWeedsActual,
        detail: `${clearedMatch}/${initWeedsActual}`,
      });
    }

    if (obj.harvestOnlyAtLeastK) {
      const harvestedKeys = new Set(stats.harvestedPositions.map(([x, y]) => `${x},${y}`));
      const wrongLow = stats.harvestedPositions.filter(([x, y]) => !qualifyingKeys.has(`${x},${y}`)).length;
      const missingHigh = [...qualifyingKeys].filter((k) => !harvestedKeys.has(k)).length;
      checks.push({
        label: `Chỉ thu hoạch các ô có sản lượng >= ${initial.paramK}`,
        ok: wrongLow === 0 && missingHigh === 0,
        detail:
          wrongLow === 0 && missingHigh === 0
            ? `Đúng ${qualifyingKeys.size}/${qualifyingKeys.size} ô`
            : `Thiếu ${missingHigh}, hái nhầm (<${initial.paramK}): ${wrongLow}`,
      });
    }

    if (obj.submitHarvestedSum) {
      const expectedSum = [...qualifyingKeys].reduce((acc, k) => {
        const [x, y] = k.split(",").map(Number);
        return acc + (initial.cells[y][x].entity?.value ?? 0);
      }, 0);
      const got = stats.answers.nums.length > 0 ? stats.answers.nums[stats.answers.nums.length - 1] : null;
      checks.push({
        label: "Gửi đúng tổng sản lượng đã thu hoạch (submit_num)",
        ok: got === expectedSum,
        detail: got === null ? "Chưa gọi submit_num" : caseDef.hidden ? (got === expectedSum ? "Khớp" : "Sai") : `Gửi ${got} (đúng ${expectedSum})`,
      });
    }

    if (obj.markMaxValueCell) {
      const markKey = `${maxPos[0]},${maxPos[1]}`;
      const markedKeys = Object.keys(stats.markedCells);
      const ok = markedKeys.length === 1 && Boolean(stats.markedCells[markKey]);
      checks.push({
        label: "Cắm cờ đánh dấu ô có sản lượng cao nhất (mark)",
        ok,
        detail: ok
          ? "Đã cắm cờ đúng ô"
          : markedKeys.length > 1
            ? `Chỉ được đánh dấu duy nhất 1 ô có giá trị lớn nhất! (Bạn đã đánh dấu ${markedKeys.length} ô)`
            : caseDef.hidden
              ? "Chưa đúng ô"
              : `Ô cao nhất là (${maxPos[0]}, ${maxPos[1]}) = ${maxVal}`,
      });
    }

    if (obj.submitQuerySums) {
      const pref = [0];
      for (const v of row0Vals) pref.push(pref[pref.length - 1] + v);
      const expected = initial.queries.map((q) => pref[q.r + 1] - pref[q.l]);
      const got = stats.answers.lists.length > 0 ? stats.answers.lists[stats.answers.lists.length - 1] : null;
      const ok =
        got !== null &&
        got.length === expected.length &&
        got.every((v, idx) => v === expected[idx]);
      checks.push({
        label: `Trả lời đúng ${expected.length} truy vấn tổng đoạn [L, R] (submit_list)`,
        ok,
        detail:
          got === null
            ? "Chưa gọi submit_list"
            : ok
              ? `${expected.length}/${expected.length} đúng`
              : caseDef.hidden
                ? "Sai trên bộ test ẩn"
                : `Gửi [${got.join(", ")}]`,
      });
    }

    if (obj.submitBestWindowK) {
      const k = Math.max(1, Math.min(row0Vals.length, initial.paramK));
      const pref = [0];
      for (const v of row0Vals) pref.push(pref[pref.length - 1] + v);
      let bestL = 0;
      let bestSum = -Infinity;
      for (let l = 0; l + k - 1 < row0Vals.length; l++) {
        const s = pref[l + k] - pref[l];
        if (s > bestSum) {
          bestSum = s;
          bestL = l;
        }
      }
      const bestR = bestL + k - 1;
      const got = stats.answers.ranges.length > 0 ? stats.answers.ranges[stats.answers.ranges.length - 1] : null;
      const gotSum =
        got && got[0] >= 0 && got[1] < row0Vals.length && got[1] - got[0] + 1 === k
          ? pref[got[1] + 1] - pref[got[0]]
          : null;
      const ok = got !== null && got[0] === bestL && got[1] === bestR;
      checks.push({
        label: `Tìm đúng đoạn dài ${k} có tổng lớn nhất (submit_range)`,
        ok,
        detail:
          got === null
            ? "Chưa gọi submit_range"
            : ok
              ? `[${bestL}, ${bestR}] · tổng ${bestSum}`
              : caseDef.hidden
                ? "Chưa đúng đoạn tối ưu"
                : `Gửi [${got[0]}, ${got[1]}]${gotSum !== null ? ` (tổng ${gotSum})` : ""}`,
      });
    }

    if (obj.harvestOneOfEachDistinct) {
      const needed = [...typeCounts.keys()].sort((a, b) => a - b);
      const got = needed.filter((t) => final.collectedTypes.includes(t));
      checks.push({
        label: `Thu thập đủ ${needed.length} loại nông sản khác nhau`,
        ok: got.length === needed.length,
        detail: `${got.length}/${needed.length} loại`,
      });
    }

    if (obj.noDuplicateHarvest) {
      checks.push({
        label: "Không hái trùng loại (dùng mảng đánh dấu seen[])",
        ok: stats.duplicateHarvests === 0,
        detail: stats.duplicateHarvests === 0 ? "0 lần trùng" : `Trùng ${stats.duplicateHarvests} lần`,
      });
    }

    if (obj.submitMostFrequentType) {
      let bestType = 1;
      let bestCnt = -1;
      for (const [t, c] of [...typeCounts.entries()].sort((a, b) => a[0] - b[0])) {
        if (c > bestCnt) {
          bestCnt = c;
          bestType = t;
        }
      }
      const got = stats.answers.nums.length > 0 ? stats.answers.nums[stats.answers.nums.length - 1] : null;
      checks.push({
        label: "Gửi đúng mã loại xuất hiện nhiều nhất (submit_num)",
        ok: got === bestType,
        detail: got === null ? "Chưa gọi submit_num" : okText(got === bestType, caseDef.hidden, got, bestType),
      });
    }

    if (typeof obj.minScore === "number") {
      checks.push({
        label: `Đạt ít nhất ${obj.minScore} điểm thu hoạch`,
        ok: final.score >= obj.minScore,
        detail: `${final.score}/${obj.minScore} điểm`,
      });
    }

    const passed = checks.length > 0 && checks.every((c) => c.ok);
    let stars: 0 | 1 | 2 | 3 = 0;
    if (passed) {
      if (obj.starThresholds) {
        stars = final.score >= obj.starThresholds.three ? 3 : final.score >= obj.starThresholds.two ? 2 : 1;
      } else {
        const withinSteps = !obj.threeStarMaxSteps || final.steps <= obj.threeStarMaxSteps;
        stars = stats.mistakes === 0 && withinSteps ? 3 : stats.mistakes <= 2 ? 2 : 1;
      }
    }

    // Score fallback for algorithmic-only stages (so score chip shows a rewarding number)
    const computedScore =
      final.score > 0
        ? final.score
        : passed
          ? 100 + (stats.watchNames.length > 0 ? 15 : 0) + (stars === 3 ? 25 : 0)
          : checks.filter((c) => c.ok).length * 25;

    return {
      passed,
      stars,
      score: computedScore,
      summary: passed
        ? `Hoàn thành (${stars}/3 sao) · ${computedScore} điểm`
        : `Chưa đạt (${checks.filter((c) => c.ok).length}/${checks.length} yêu cầu)`,
      checks,
    };
  },
};

function okText(ok: boolean, hidden: boolean, got: number, expected: number): string {
  if (ok) return `Đúng (#${got})`;
  return hidden ? "Sai mã loại" : `Gửi #${got} (đúng #${expected})`;
}
