/**
 * Persistent Real-Time Farming engine for Free Island (`Thu Hoạch Nắng Mai`).
 *
 * - Keeps campaign stages (Màn 1–6) 100% instant & deterministic for grading.
 * - On Free Island, every tile persists its real-time crop lifecycle in
 *   `ProjectIsland.farmStateJson`:
 *     empty soil → plant(variant) → dry (growing 1×) → water() (growing ×2) → ripe → harvest()
 * - Growth spans 30s (`Lúa vàng`, free seed) up to 4h (`Nấm sao`) to reward daily coding.
 * - All state transitions are server-authoritative with atomic optimistic locking.
 */

import { gridHarvestRuleSet, type GridHarvestCaseConfig, type GridHarvestCellSpec } from "./rules/gridHarvest";
import type { StageCaseDef, WorldState } from "./types";
import { MUTATION_CATALOG, WEATHER_CATALOG, type MutationId, type WeatherId } from "./weather";

export interface CropCatalogItem {
  id: number;
  name: string;
  growthSec: number;
  seedCost: number;
  minValue: number;
  maxValue: number;
  defaultValue: number;
  unlockLevel: number;
}

export const CROP_CATALOG: CropCatalogItem[] = [
  { id: 1, name: "Lúa vàng", growthSec: 30, seedCost: 0, minValue: 10, maxValue: 14, defaultValue: 12, unlockLevel: 1 },
  { id: 2, name: "Dâu đỏ", growthSec: 180, seedCost: 6, minValue: 24, maxValue: 30, defaultValue: 27, unlockLevel: 1 },
  { id: 3, name: "Bí ngô", growthSec: 900, seedCost: 20, minValue: 75, maxValue: 95, defaultValue: 85, unlockLevel: 2 },
  { id: 4, name: "Việt quất", growthSec: 3600, seedCost: 55, minValue: 190, maxValue: 230, defaultValue: 210, unlockLevel: 3 },
  { id: 5, name: "Nấm sao", growthSec: 14400, seedCost: 130, minValue: 460, maxValue: 540, defaultValue: 500, unlockLevel: 4 },
];

export function getCropDef(variant: number): CropCatalogItem {
  const safe = Math.max(1, Math.min(CROP_CATALOG.length, Math.trunc(variant || 1)));
  return CROP_CATALOG[safe - 1];
}

export interface PersistedFarmCell {
  terrain: "soil" | "wet" | "grass" | "path";
  kind: "" | "crop" | "weed" | "rock";
  variant: number;
  value: number;
  mutation?: string;
  plantedAtMs?: number;
  readyAtMs?: number;
  growthSec?: number;
  watered?: boolean;
  fertilized?: boolean;
  frozen?: boolean;
  cost?: number;
}

export interface PersistedFarmState {
  version: 1;
  size: number;
  updatedAtMs: number;
  lastWeedAtMs: number;
  cells: PersistedFarmCell[][];
}

function mulberry32(seed: number): () => number {
  let a = (seed >>> 0) || 1;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function detHash01(a: number, b: number, c: number | string): number {
  let h = 2166136261 >>> 0;
  const s = `${a}:${b}:${c}`;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return (h >>> 0) / 4294967296;
}

function pickWeightedVariant(rng: () => number, variants: number[], specialtyType: number): number {
  const pool: number[] = [];
  for (const v of variants) {
    pool.push(v);
    if (v === specialtyType) pool.push(v, v);
  }
  return pool[Math.floor(rng() * pool.length)] ?? variants[0] ?? 1;
}

function randomCropValue(rng: () => number, variant: number): number {
  const def = getCropDef(variant);
  return def.minValue + Math.floor(rng() * (def.maxValue - def.minValue + 1));
}

function sanitizeTerrain(raw: unknown): PersistedFarmCell["terrain"] {
  if (raw === "wet" || raw === "grass" || raw === "path" || raw === "soil") return raw;
  return "soil";
}

function sanitizeKind(raw: unknown): PersistedFarmCell["kind"] {
  if (raw === "crop" || raw === "weed" || raw === "rock") return raw;
  return "";
}

function cloneCell(c: PersistedFarmCell): PersistedFarmCell {
  const out: PersistedFarmCell = {
    terrain: c.terrain,
    kind: c.kind,
    variant: c.variant,
    value: c.value,
  };
  if (c.mutation) out.mutation = c.mutation;
  if (typeof c.plantedAtMs === "number") out.plantedAtMs = c.plantedAtMs;
  if (typeof c.readyAtMs === "number") out.readyAtMs = c.readyAtMs;
  if (typeof c.growthSec === "number") out.growthSec = c.growthSec;
  if (c.watered) out.watered = true;
  if (c.fertilized) out.fertilized = true;
  if (c.frozen) out.frozen = true;
  if (typeof c.cost === "number" && c.cost > 1) out.cost = c.cost;
  return out;
}

export function parseFarmState(raw: string | null | undefined): PersistedFarmState | null {
  if (!raw) return null;
  try {
    const p = JSON.parse(raw) as Partial<PersistedFarmState>;
    if (!p || p.version !== 1 || typeof p.size !== "number") return null;
    const size = Math.trunc(p.size);
    if (size < 3 || size > 7 || !Array.isArray(p.cells) || p.cells.length !== size) return null;
    const cells: PersistedFarmCell[][] = [];
    for (let y = 0; y < size; y++) {
      const srcRow = p.cells[y];
      if (!Array.isArray(srcRow) || srcRow.length !== size) return null;
      const row: PersistedFarmCell[] = [];
      for (let x = 0; x < size; x++) {
        const sc = (srcRow[x] ?? {}) as Partial<PersistedFarmCell>;
        const kind = sanitizeKind(sc.kind);
        const variant = kind === "crop" ? Math.max(1, Math.min(5, Math.trunc(sc.variant || 1))) : 0;
        const cell: PersistedFarmCell = {
          terrain: sanitizeTerrain(sc.terrain),
          kind,
          variant,
          value: kind === "crop" ? Math.max(1, Math.trunc(sc.value || getCropDef(variant).defaultValue)) : Math.max(0, Math.trunc(sc.value || 0)),
        };
        if (kind === "crop") {
          if (typeof sc.mutation === "string" && sc.mutation && sc.mutation !== "normal") cell.mutation = sc.mutation;
          if (typeof sc.plantedAtMs === "number" && Number.isFinite(sc.plantedAtMs)) cell.plantedAtMs = sc.plantedAtMs;
          if (typeof sc.readyAtMs === "number" && Number.isFinite(sc.readyAtMs)) cell.readyAtMs = sc.readyAtMs;
          if (typeof sc.growthSec === "number" && sc.growthSec > 0) cell.growthSec = sc.growthSec;
          if (sc.watered) cell.watered = true;
          if (sc.fertilized) cell.fertilized = true;
          if (sc.frozen) cell.frozen = true;
        }
        if (typeof sc.cost === "number" && sc.cost >= 2) cell.cost = Math.trunc(sc.cost);
        row.push(cell);
      }
      cells.push(row);
    }
    return {
      version: 1,
      size,
      updatedAtMs: typeof p.updatedAtMs === "number" && Number.isFinite(p.updatedAtMs) ? p.updatedAtMs : Date.now(),
      lastWeedAtMs: typeof p.lastWeedAtMs === "number" && Number.isFinite(p.lastWeedAtMs) ? p.lastWeedAtMs : Date.now(),
      cells,
    };
  } catch {
    return null;
  }
}

export function createStarterFarm(params: {
  size: number;
  unlockedVariants: number[];
  specialtyType: number;
  seed: number;
  weatherId: WeatherId;
  nowMs: number;
}): PersistedFarmState {
  const size = Math.max(3, Math.min(7, Math.trunc(params.size || 3)));
  const variants = params.unlockedVariants.length > 0 ? params.unlockedVariants : [1, 2];
  const now = params.nowMs;
  const wDef = WEATHER_CATALOG[params.weatherId] ?? WEATHER_CATALOG.sunny;
  const baseTerrain: "soil" | "wet" = wDef.autoWaterDry ? "wet" : "soil";

  if (size === 3) {
    const cells: PersistedFarmCell[][] = [
      [
        { terrain: "path", kind: "", variant: 0, value: 0 },
        { terrain: baseTerrain, kind: "crop", variant: 1, value: 12 },
        { terrain: baseTerrain, kind: "crop", variant: 1, value: 13 },
      ],
      [
        {
          terrain: baseTerrain,
          kind: "crop",
          variant: 1,
          value: 12,
          growthSec: 30,
          plantedAtMs: now - 5_000,
          readyAtMs: now + 25_000,
          watered: false,
        },
        { terrain: baseTerrain, kind: "crop", variant: 2, value: 26 },
        { terrain: baseTerrain, kind: "", variant: 0, value: 0 },
      ],
      [
        { terrain: baseTerrain, kind: "weed", variant: 0, value: 4 },
        {
          terrain: baseTerrain,
          kind: "crop",
          variant: 2,
          value: 27,
          growthSec: 180,
          plantedAtMs: now - 60_000,
          readyAtMs: now + 120_000,
          watered: false,
        },
        { terrain: baseTerrain, kind: "", variant: 0, value: 0 },
      ],
    ];
    return {
      version: 1,
      size: 3,
      updatedAtMs: now,
      lastWeedAtMs: now,
      cells,
    };
  }

  // Backfill for already-upgraded islands (4x4 -> 7x7)
  const rng = mulberry32(
    Math.imul(Math.max(1, params.seed), 2654435761) ^
      (size << 8) ^
      (variants.length << 4) ^
      (params.specialtyType & 0x7),
  );
  const cells: PersistedFarmCell[][] = [];
  for (let y = 0; y < size; y++) {
    const row: PersistedFarmCell[] = [];
    for (let x = 0; x < size; x++) {
      if (x === 0 && y === 0) {
        row.push({ terrain: "path", kind: "", variant: 0, value: 0 });
        continue;
      }
      if (x === 1 && y === 0) {
        row.push({ terrain: baseTerrain, kind: "crop", variant: 1, value: 12 });
        continue;
      }
      const r = rng();
      const canRock = size >= 5 && y !== 0 && !(x <= 1 && y <= 1);
      if (canRock && r < 0.06) {
        row.push({ terrain: "grass", kind: "rock", variant: 0, value: 0 });
      } else if (r < (canRock ? 0.14 : 0.08)) {
        row.push({ terrain: baseTerrain, kind: "weed", variant: 0, value: 4 });
      } else if (r < (canRock ? 0.36 : 0.30)) {
        row.push({ terrain: baseTerrain, kind: "", variant: 0, value: 0 });
      } else if (r < (canRock ? 0.71 : 0.65)) {
        const variant = pickWeightedVariant(rng, variants, params.specialtyType);
        row.push({ terrain: baseTerrain, kind: "crop", variant, value: randomCropValue(rng, variant) });
      } else {
        const variant = pickWeightedVariant(rng, variants, params.specialtyType);
        const def = getCropDef(variant);
        const elapsedMs = Math.round(def.growthSec * 0.4 * 1000);
        const remMs = def.growthSec * 1000 - elapsedMs;
        row.push({
          terrain: baseTerrain,
          kind: "crop",
          variant,
          value: randomCropValue(rng, variant),
          growthSec: def.growthSec,
          plantedAtMs: now - elapsedMs,
          readyAtMs: now + remMs,
          watered: false,
        });
      }
    }
    cells.push(row);
  }

  // When all 5 species are unlocked, guarantee at least 1 of each appears
  if (variants.length >= 5) {
    const present = new Set<number>();
    for (const row of cells) {
      for (const c of row) {
        if (c.kind === "crop" && c.variant) present.add(c.variant);
      }
    }
    const missing = [1, 2, 3, 4, 5].filter((v) => !present.has(v));
    let cursor = size * size - 1;
    for (const mv of missing) {
      while (cursor > 1) {
        const cy = Math.floor(cursor / size);
        const cx = cursor % size;
        cursor--;
        if (cells[cy][cx].kind !== "rock") {
          cells[cy][cx] = {
            terrain: baseTerrain,
            kind: "crop",
            variant: mv,
            value: getCropDef(mv).defaultValue,
          };
          break;
        }
      }
    }
  }

  return {
    version: 1,
    size,
    updatedAtMs: now,
    lastWeedAtMs: now,
    cells,
  };
}

export function expandPersistedFarm(
  farm: PersistedFarmState,
  nextSizeRaw: number,
  unlockedVariants: number[],
  nowMs: number,
  weatherId: WeatherId,
): PersistedFarmState {
  const nextSize = Math.max(farm.size, Math.min(7, Math.trunc(nextSizeRaw)));
  if (nextSize === farm.size) return farm;
  const wDef = WEATHER_CATALOG[weatherId] ?? WEATHER_CATALOG.sunny;
  const baseTerrain: "soil" | "wet" = wDef.autoWaterDry ? "wet" : "soil";
  const topVar = unlockedVariants[unlockedVariants.length - 1] ?? 1;
  const vDef = getCropDef(topVar);
  const cells: PersistedFarmCell[][] = [];
  for (let y = 0; y < nextSize; y++) {
    const row: PersistedFarmCell[] = [];
    for (let x = 0; x < nextSize; x++) {
      if (y < farm.size && x < farm.size && farm.cells[y]?.[x]) {
        row.push(cloneCell(farm.cells[y][x]));
      } else {
        row.push({ terrain: baseTerrain, kind: "", variant: 0, value: 0 });
      }
    }
    cells.push(row);
  }
  // Gift 2 ripe crops along the newly opened edge & 1 rock on larger plots
  cells[0][nextSize - 1] = { terrain: baseTerrain, kind: "crop", variant: 1, value: getCropDef(1).defaultValue };
  cells[nextSize - 1][0] = { terrain: baseTerrain, kind: "crop", variant: topVar, value: vDef.defaultValue };
  if (nextSize >= 5) {
    cells[nextSize - 1][nextSize - 1] = { terrain: "grass", kind: "rock", variant: 0, value: 0 };
  }
  return {
    version: 1,
    size: nextSize,
    updatedAtMs: nowMs,
    lastWeedAtMs: farm.lastWeedAtMs,
    cells,
  };
}

export function materializeFarm(
  input: PersistedFarmState,
  nowMs: number,
  weatherId: WeatherId,
  weatherEndsAtKey: string,
): { farm: PersistedFarmState; changed: boolean } {
  const wDef = WEATHER_CATALOG[weatherId] ?? WEATHER_CATALOG.sunny;
  const farm: PersistedFarmState = {
    version: 1,
    size: input.size,
    updatedAtMs: input.updatedAtMs,
    lastWeedAtMs: input.lastWeedAtMs,
    cells: input.cells.map((row) => row.map(cloneCell)),
  };
  let changed = false;

  for (let y = 0; y < farm.size; y++) {
    for (let x = 0; x < farm.size; x++) {
      const cell = farm.cells[y][x];

      // Ripen or auto-water growing crops
      if (cell.kind === "crop" && typeof cell.readyAtMs === "number") {
        if (nowMs >= cell.readyAtMs) {
          const readyStamp = cell.readyAtMs;
          delete cell.readyAtMs;
          delete cell.plantedAtMs;
          const rollMut: MutationId | null = wDef.mutation ?? (cell.fertilized ? "wet" : null);
          const chance = cell.fertilized
            ? Math.min(0.75, (wDef.mutationChance || 0.25) + 0.3)
            : wDef.mutationChance;
          if (!cell.mutation && rollMut && chance > 0) {
            const h = detHash01(x, y, readyStamp);
            if (h < chance) {
              const mDef = MUTATION_CATALOG[rollMut];
              cell.mutation = mDef.id;
              cell.value = Math.round(cell.value * mDef.mult);
              if (mDef.requiresThaw) cell.frozen = true;
            }
          }
          delete cell.fertilized;
          changed = true;
        } else if (wDef.autoWaterDry && !cell.watered) {
          const rem = Math.max(1000, cell.readyAtMs - nowMs);
          cell.readyAtMs = nowMs + Math.max(1000, Math.ceil(rem / 2));
          cell.watered = true;
          cell.terrain = "wet";
          changed = true;
        }
      }

      // Deterministic mud cost during rain/storm on plots >= 4x4
      const prevCost = cell.cost ?? 1;
      let nextCost = 1;
      if (farm.size >= 4 && wDef.mudChance > 0 && cell.terrain !== "path" && cell.kind !== "rock") {
        const mh = detHash01(x, y, weatherEndsAtKey);
        if (mh < wDef.mudChance * 0.75) nextCost = 2;
      }
      if (nextCost !== prevCost) {
        if (nextCost >= 2) {
          cell.cost = 2;
          if (cell.terrain === "soil") cell.terrain = "wet";
        } else {
          delete cell.cost;
        }
        changed = true;
      }
    }
  }

  // Gentle weed regrowth (at most every 30 min, keeping at least 1 empty tile free)
  const WEED_INTERVAL_MS = 30 * 60 * 1000;
  if (nowMs - farm.lastWeedAtMs >= WEED_INTERVAL_MS) {
    const intervals = Math.floor((nowMs - farm.lastWeedAtMs) / WEED_INTERVAL_MS);
    const maxWeeds = Math.max(2, Math.floor(farm.size * farm.size * 0.15));
    let weedCount = 0;
    const emptyTiles: Array<[number, number]> = [];
    for (let y = 0; y < farm.size; y++) {
      for (let x = 0; x < farm.size; x++) {
        const cell = farm.cells[y][x];
        if (cell.kind === "weed") weedCount++;
        else if (!cell.kind && cell.terrain !== "path" && !(x === 0 && y === 0) && !(x === 1 && y === 0)) {
          emptyTiles.push([x, y]);
        }
      }
    }
    const allowed = Math.max(0, Math.min(2, intervals, maxWeeds - weedCount, emptyTiles.length - 1));
    for (let i = 0; i < allowed; i++) {
      const idx = Math.floor(detHash01(i, farm.lastWeedAtMs, weatherEndsAtKey) * emptyTiles.length);
      const [wx, wy] = emptyTiles.splice(idx, 1)[0];
      farm.cells[wy][wx] = {
        terrain: farm.cells[wy][wx].terrain === "wet" ? "wet" : "soil",
        kind: "weed",
        variant: 0,
        value: 4,
      };
    }
    farm.lastWeedAtMs = nowMs;
    changed = true;
  }

  if (changed) farm.updatedAtMs = nowMs;
  return { farm, changed };
}

export interface PersistedFarmConfigOpts {
  energy: number;
  weatherId: WeatherId;
  unlockedVariants: number[];
  availableCoins: number;
  nowMs: number;
  machineLevels?: Record<string, number>;
  inventory?: Record<string, number>;
  fertilizer?: number;
  hotCrop?: number;
}

export function persistedFarmToCaseConfig(
  farm: PersistedFarmState,
  opts: PersistedFarmConfigOpts,
): GridHarvestCaseConfig {
  const wDef = WEATHER_CATALOG[opts.weatherId] ?? WEATHER_CATALOG.sunny;
  const size = farm.size;
  const cells: GridHarvestCellSpec[][] = [];

  for (let y = 0; y < size; y++) {
    const row: GridHarvestCellSpec[] = [];
    for (let x = 0; x < size; x++) {
      const c = farm.cells[y][x];
      if (c.kind === "rock") {
        row.push({ terrain: "grass", kind: "rock", blocked: true, cost: 1 });
      } else if (c.kind === "weed") {
        row.push({ terrain: c.terrain, kind: "weed", value: c.value || 4, cost: c.cost ?? 1 });
      } else if (c.kind === "crop") {
        const isGrowing = typeof c.readyAtMs === "number" && c.readyAtMs > opts.nowMs;
        const state: GridHarvestCellSpec["state"] = c.frozen
          ? "frozen"
          : isGrowing
            ? c.watered
              ? "growing"
              : "dry"
            : "ripe";
        const remSec = isGrowing ? Math.max(0, Math.ceil((c.readyAtMs! - opts.nowMs) / 1000)) : 0;
        row.push({
          terrain: c.terrain,
          kind: "crop",
          variant: c.variant,
          state,
          value: c.value,
          cost: c.cost ?? 1,
          ...(c.mutation ? { mutation: c.mutation } : {}),
          ...(c.fertilized ? { fertilized: true } : {}),
          ...(typeof c.growthSec === "number" ? { growthSec: c.growthSec } : {}),
          ...(isGrowing ? { remainingSec: remSec, watered: Boolean(c.watered), plantedAtMs: c.plantedAtMs, readyAtMs: c.readyAtMs } : {}),
        });
      } else {
        row.push({ terrain: c.terrain, kind: "", cost: c.cost ?? 1 });
      }
    }
    cells.push(row);
  }

  return {
    width: size,
    height: size,
    startX: 0,
    startY: 0,
    energy: opts.energy,
    paramK: 0,
    cells,
    weather: opts.weatherId,
    realTimeGrowth: true,
    autoWaterDry: wDef.autoWaterDry,
    availableCoins: Math.max(0, Math.trunc(opts.availableCoins)),
    unlockedVariants: [...opts.unlockedVariants],
    nowMs: opts.nowMs,
    ...(opts.machineLevels ? { machineLevels: { ...opts.machineLevels } } : {}),
    inventory: [1, 2, 3, 4, 5].map((v) => Math.max(0, Math.trunc(opts.inventory?.[String(v)] ?? 0))),
    fertilizer: Math.max(0, Math.trunc(opts.fertilizer ?? 0)),
    hotCrop: Math.max(0, Math.min(5, Math.trunc(opts.hotCrop ?? 0))),
    display: {
      showCoords: true,
      showValues: true,
      showSpecies: opts.unlockedVariants.length >= 3,
      showEnergy: true,
      showCollection: opts.unlockedVariants.length >= 5,
      collectionTargetTypes: [1, 2, 3, 4, 5],
    },
    objectives: {
      minScore: 0,
      collectionBonus: opts.unlockedVariants.length >= 5 ? { types: [1, 2, 3, 4, 5], bonus: 60 } : undefined,
      clusterBonus: opts.unlockedVariants.includes(3)
        ? { size: 2, variant: 3, mult: 3, label: "Bí Khổng Lồ" }
        : undefined,
      starThresholds: {
        two: Math.round(size * size * 7),
        three: Math.round(size * size * 13),
      },
    },
  };
}

export function persistedFarmToWorldState(
  farm: PersistedFarmState,
  opts: PersistedFarmConfigOpts,
): WorldState {
  const cfg = persistedFarmToCaseConfig(farm, opts);
  const wDef = WEATHER_CATALOG[opts.weatherId] ?? WEATHER_CATALOG.sunny;
  const cDef: StageCaseDef<GridHarvestCaseConfig> = {
    id: `island-live-${farm.size}`,
    label: "Đảo hiện tại",
    hidden: false,
    config: cfg,
  };
  const world = gridHarvestRuleSet.createInitialState(cDef, {
    id: "free-island",
    index: 0,
    title: "Đảo Tự Do",
    subtitle: "",
    concepts: [],
    goalText: "",
    rules: [],
    hints: [],
    apiDocs: [],
    maxCommands: 500,
    rewardXp: 0,
    rewardTokens: 0,
    starterPython: "",
    starterCpp: "",
    cases: [cDef],
  });
  world.farmMeta = {
    realTimeGrowth: true,
    coins: Math.max(0, Math.trunc(opts.availableCoins)),
    autoWaterDry: wDef.autoWaterDry,
    unlockedVariants: [...opts.unlockedVariants],
    seedCosts: CROP_CATALOG.map((c) => c.seedCost),
    cropValues: CROP_CATALOG.map((c) => c.defaultValue),
    cropGrowthSec: CROP_CATALOG.map((c) => c.growthSec),
    ...(opts.machineLevels ? { machineLevels: { ...opts.machineLevels } } : {}),
    inventory: [1, 2, 3, 4, 5].map((v) => Math.max(0, Math.trunc(opts.inventory?.[String(v)] ?? 0))),
    fertilizer: Math.max(0, Math.trunc(opts.fertilizer ?? 0)),
    hotCrop: Math.max(0, Math.min(5, Math.trunc(opts.hotCrop ?? 0))),
  };
  return world;
}

export function worldStateToPersistedFarm(
  finalState: WorldState,
  prevFarm: PersistedFarmState,
  nowMs: number,
  opts?: { applyFertilizer?: boolean; maxFertilizer?: number; weatherId?: WeatherId },
): { farm: PersistedFarmState; fertilizedCount: number } {
  const size = prevFarm.size;
  const wDef = WEATHER_CATALOG[opts?.weatherId ?? "sunny"] ?? WEATHER_CATALOG.sunny;
  const baseTerrain: "soil" | "wet" = wDef.autoWaterDry ? "wet" : "soil";
  let fertilizedCount = 0;

  const cells: PersistedFarmCell[][] = [];
  for (let y = 0; y < size; y++) {
    const row: PersistedFarmCell[] = [];
    for (let x = 0; x < size; x++) {
      const fc = finalState.cells[y]?.[x];
      const pc = prevFarm.cells[y]?.[x];
      const cost = pc?.cost && pc.cost >= 2 ? pc.cost : undefined;

      if (!fc || !fc.entity) {
        const terrain: PersistedFarmCell["terrain"] =
          fc?.terrain === "path" || pc?.terrain === "path"
            ? "path"
            : fc?.terrain === "wet"
              ? "wet"
              : baseTerrain;
        row.push({ terrain, kind: "", variant: 0, value: 0, ...(cost ? { cost } : {}) });
        continue;
      }

      const ent = fc.entity;
      if (ent.kind === "rock") {
        row.push({ terrain: "grass", kind: "rock", variant: 0, value: 0 });
      } else if (ent.kind === "weed") {
        const terrain: PersistedFarmCell["terrain"] = fc.terrain === "wet" ? "wet" : "soil";
        row.push({ terrain, kind: "weed", variant: 0, value: ent.value || 4, ...(cost ? { cost } : {}) });
      } else if (ent.kind === "crop") {
        const variant = Math.max(1, Math.min(5, ent.variant || 1));
        const samePrev = pc && pc.kind === "crop" && pc.variant === variant;
        const isFrozen = ent.state === "frozen";
        const isGrowing = (ent.state === "dry" || ent.state === "growing") && typeof ent.readyAtMs === "number" && ent.readyAtMs > nowMs;
        const cell: PersistedFarmCell = {
          terrain: fc.terrain === "wet" ? "wet" : "soil",
          kind: "crop",
          variant,
          value: Math.max(1, Math.trunc(ent.value || getCropDef(variant).defaultValue)),
          ...(cost ? { cost } : {}),
        };
        if (ent.mutation && ent.mutation !== "normal") cell.mutation = ent.mutation;
        if (isFrozen) cell.frozen = true;
        if (isGrowing) {
          cell.readyAtMs = ent.readyAtMs;
          cell.growthSec = ent.growthSec ?? (samePrev ? pc.growthSec : undefined) ?? getCropDef(variant).growthSec;
          cell.plantedAtMs = ent.plantedAtMs ?? (samePrev ? pc.plantedAtMs : undefined) ?? nowMs;
          if (ent.watered || ent.state === "growing") cell.watered = true;
          if (ent.fertilized || (samePrev && pc.fertilized)) cell.fertilized = true;
          if (opts?.applyFertilizer && !cell.fertilized && (opts.maxFertilizer === undefined || fertilizedCount < opts.maxFertilizer)) {
            cell.fertilized = true;
            fertilizedCount++;
          }
        }
        row.push(cell);
      } else {
        row.push({ terrain: baseTerrain, kind: "", variant: 0, value: 0, ...(cost ? { cost } : {}) });
      }
    }
    cells.push(row);
  }

  return {
    farm: {
      version: 1,
      size,
      updatedAtMs: nowMs,
      lastWeedAtMs: prevFarm.lastWeedAtMs,
      cells,
    },
    fertilizedCount,
  };
}

export type TileActionOutcome =
  | { kind: "error"; status: number; error: string }
  | { kind: "noop"; message: string; remainingSec?: number }
  | {
      kind: "ok";
      action: "plant" | "water" | "harvest" | "clear" | "fertilize";
      nextFarm: PersistedFarmState;
      coinsDelta: number;
      coinsEarned: number;
      coinsSpent: number;
      variant?: number;
      mutation?: string;
      wasFrozen?: boolean;
      watered?: boolean;
      remainingSec?: number;
      harvestedValue?: number;
      countHandHarvest?: boolean;
      usedFertilizer?: boolean;
    };

export function applyTileAction(
  farm: PersistedFarmState,
  opts: {
    x: number;
    y: number;
    action: "auto" | "plant" | "water" | "harvest" | "clear" | "fertilize";
    variant: number;
    unlockedVariants: number[];
    coins: number;
    weatherId: WeatherId;
    nowMs: number;
    handUsedToday: number;
    handDailyLimit: number;
    fertilizer?: number;
  },
): TileActionOutcome {
  const x = Math.trunc(opts.x);
  const y = Math.trunc(opts.y);
  if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || x >= farm.size || y < 0 || y >= farm.size) {
    return { kind: "error", status: 400, error: "Ô ruộng không hợp lệ." };
  }

  const wDef = WEATHER_CATALOG[opts.weatherId] ?? WEATHER_CATALOG.sunny;
  const cur = farm.cells[y][x];
  if (cur.kind === "rock" || cur.terrain === "path") {
    return { kind: "noop", message: "Không thao tác được trên ô này." };
  }

  const isGrowing = cur.kind === "crop" && typeof cur.readyAtMs === "number" && cur.readyAtMs > opts.nowMs;
  const isRipe = cur.kind === "crop" && !cur.frozen && !isGrowing;

  let resolvedAction = opts.action;
  if (resolvedAction === "auto") {
    if (isRipe) resolvedAction = "harvest";
    else if (cur.kind === "crop" && (cur.frozen || (isGrowing && !cur.watered))) resolvedAction = "water";
    else if (cur.kind === "weed") resolvedAction = "clear";
    else if (!cur.kind && (cur.terrain === "soil" || cur.terrain === "wet")) resolvedAction = "plant";
    else if (isGrowing && cur.watered) {
      return {
        kind: "noop",
        message: "Đang lớn (×2) — chờ chín nhé!",
        remainingSec: Math.max(0, Math.ceil((cur.readyAtMs! - opts.nowMs) / 1000)),
      };
    } else {
      return { kind: "noop", message: "Không có thao tác nào cho ô này." };
    }
  }

  const nextCells = farm.cells.map((row) => row.map(cloneCell));
  const cell = nextCells[y][x];
  const nextFarm: PersistedFarmState = {
    version: 1,
    size: farm.size,
    updatedAtMs: opts.nowMs,
    lastWeedAtMs: farm.lastWeedAtMs,
    cells: nextCells,
  };

  if (resolvedAction === "plant") {
    if (cell.kind || (cell.terrain !== "soil" && cell.terrain !== "wet")) {
      return { kind: "noop", message: "Ô này đã có cây hoặc vật cản." };
    }
    const v = Math.max(1, Math.min(5, Math.trunc(opts.variant || 1)));
    if (!opts.unlockedVariants.includes(v)) {
      return { kind: "error", status: 400, error: `Chưa mở khóa hạt giống #${v}.` };
    }
    const def = getCropDef(v);
    if (opts.coins < def.seedCost) {
      return { kind: "error", status: 400, error: `Cần ${def.seedCost} Xu để gieo ${def.name}.` };
    }
    const autoWater = wDef.autoWaterDry;
    const remSec = autoWater ? Math.max(1, Math.ceil(def.growthSec / 2)) : def.growthSec;
    cell.terrain = autoWater ? "wet" : "soil";
    cell.kind = "crop";
    cell.variant = v;
    cell.value = def.defaultValue;
    cell.growthSec = def.growthSec;
    cell.plantedAtMs = opts.nowMs;
    cell.readyAtMs = opts.nowMs + remSec * 1000;
    if (autoWater) cell.watered = true;
    else delete cell.watered;
    delete cell.mutation;
    delete cell.frozen;
    delete cell.fertilized;
    return {
      kind: "ok",
      action: "plant",
      nextFarm,
      coinsDelta: -def.seedCost,
      coinsEarned: 0,
      coinsSpent: def.seedCost,
      variant: v,
      watered: autoWater,
      remainingSec: remSec,
    };
  }

  if (resolvedAction === "water") {
    if (cell.kind !== "crop") {
      return { kind: "noop", message: "Ô này không có cây để tưới." };
    }
    if (cell.frozen) {
      delete cell.frozen;
      cell.terrain = "wet";
      return {
        kind: "ok",
        action: "water",
        nextFarm,
        coinsDelta: 2,
        coinsEarned: 2,
        coinsSpent: 0,
        variant: cell.variant,
        wasFrozen: true,
        watered: true,
      };
    }
    if (isGrowing) {
      if (cell.watered) {
        return {
          kind: "noop",
          message: "Cây đã tưới (tốc độ ×2) rồi!",
          remainingSec: Math.max(0, Math.ceil((cell.readyAtMs! - opts.nowMs) / 1000)),
        };
      }
      const rem = Math.max(1000, cell.readyAtMs! - opts.nowMs);
      const nextRem = Math.max(1000, Math.ceil(rem / 2));
      cell.readyAtMs = opts.nowMs + nextRem;
      cell.watered = true;
      cell.terrain = "wet";
      return {
        kind: "ok",
        action: "water",
        nextFarm,
        coinsDelta: 0,
        coinsEarned: 0,
        coinsSpent: 0,
        variant: cell.variant,
        watered: true,
        remainingSec: Math.ceil(nextRem / 1000),
      };
    }
    return { kind: "noop", message: "Cây đã chín rồi, bấm để thu hoạch!" };
  }

  if (resolvedAction === "harvest") {
    if (!isRipe) {
      return { kind: "noop", message: cell.frozen ? "Cây đóng băng — tưới để rã đông trước!" : "Cây chưa chín!" };
    }
    if (opts.handUsedToday >= opts.handDailyLimit) {
      return {
        kind: "error",
        status: 400,
        error: `Đủ ${opts.handDailyLimit} lần hái tay hôm nay — bấm CODE để Mochi hái cả vườn!`,
      };
    }
    const harvestedValue = cell.value;
    const earned = Math.max(3, Math.round(harvestedValue * 0.5));
    const variant = cell.variant;
    const mutation = cell.mutation || "normal";
    nextCells[y][x] = {
      terrain: wDef.autoWaterDry ? "wet" : "soil",
      kind: "",
      variant: 0,
      value: 0,
      ...(cell.cost && cell.cost >= 2 ? { cost: cell.cost } : {}),
    };
    return {
      kind: "ok",
      action: "harvest",
      nextFarm,
      coinsDelta: earned,
      coinsEarned: earned,
      coinsSpent: 0,
      variant,
      mutation,
      harvestedValue,
      countHandHarvest: true,
    };
  }

  if (resolvedAction === "clear") {
    if (cell.kind !== "weed") {
      return { kind: "noop", message: "Ô này không có cỏ dại." };
    }
    nextCells[y][x] = {
      terrain: wDef.autoWaterDry ? "wet" : cell.terrain === "wet" ? "wet" : "soil",
      kind: "",
      variant: 0,
      value: 0,
      ...(cell.cost && cell.cost >= 2 ? { cost: cell.cost } : {}),
    };
    return {
      kind: "ok",
      action: "clear",
      nextFarm,
      coinsDelta: 3,
      coinsEarned: 3,
      coinsSpent: 0,
    };
  }

  if (resolvedAction === "fertilize") {
    if (cell.kind !== "crop" || !isGrowing) {
      return { kind: "noop", message: "Chỉ bón phân được cho cây đang lớn!" };
    }
    if (cell.fertilized) {
      return { kind: "noop", message: "Cây này đã bón Phân Bón Ánh Sao rồi!" };
    }
    if ((opts.fertilizer ?? 0) < 1) {
      return { kind: "error", status: 400, error: "Bạn chưa có Phân Bón Ánh Sao!" };
    }
    cell.fertilized = true;
    return {
      kind: "ok",
      action: "fertilize",
      nextFarm,
      coinsDelta: 0,
      coinsEarned: 0,
      coinsSpent: 0,
      variant: cell.variant,
      usedFertilizer: true,
    };
  }

  return { kind: "error", status: 400, error: "Thao tác không hợp lệ." };
}
