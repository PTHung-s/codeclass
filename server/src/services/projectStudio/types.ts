/**
 * Reusable Project Studio engine contracts.
 *
 * Intentionally decoupled from any single game or theme:
 * - Student code emits intent-only `StudioCommand` lines (never trusted for scores).
 * - A pluggable `WorldRuleSet` (registered by `ruleSetId`) validates every command
 *   against authoritative server-side state and emits verified `ReplayEvent[]`.
 * - The client renders `WorldState` + `ReplayEvent[]` using a swappable `ThemePack`
 *   selected by `themePackId` (today: `grid` worlds; future: `lane`, `graph`, ...).
 */

export type WorldKind = "grid";
export type StudioLanguage = "python" | "cpp";
export type Direction = "N" | "S" | "E" | "W";

export type ContentTier = "basic" | "intermediate" | "advanced";
/** Only basic & intermediate content is active by default; advanced packs plug in later. */
export const ENABLED_CONTENT_TIERS: ReadonlySet<ContentTier> = new Set(["basic", "intermediate"]);

export interface GridEntity {
  /** Generic entity category (e.g. "crop", "weed", "rock", "chest", "lantern"). */
  kind: string;
  /** Numeric species/variant ID (0 = none, 1..N = species/type ID for marking arrays). */
  variant: number;
  /** Generic lifecycle/status (e.g. "ripe", "dry", "frozen", "locked", ""). */
  state: string;
  /** Numeric value/yield/weight/score attached to this entity. */
  value: number;
  /** Optional mutation modifier (e.g. "wet", "shocked", "frozen", "starlight"). */
  mutation?: string;
  /** Optional short label override for generic rendering. */
  label?: string;
  /** Optional real-time growth metadata (Free Island persistent farm). */
  growthSec?: number;
  remainingSec?: number;
  watered?: boolean;
  fertilized?: boolean;
  plantedAtMs?: number;
  readyAtMs?: number;
}

export interface GridCell {
  terrain: string;
  entity: GridEntity | null;
  tag: string;
  blocked: boolean;
  /** Movement cost to step onto this tile (default 1; >1 supports future Dijkstra/mud). */
  cost: number;
}

export interface WorldQuery {
  id: number;
  l: number;
  r: number;
  k: number;
}

export interface WorldState {
  width: number;
  height: number;
  cells: GridCell[][];
  actor: {
    x: number;
    y: number;
    dir: Direction;
  };
  energy: number;
  maxEnergy: number;
  score: number;
  steps: number;
  /** Primary numeric stage parameter (e.g. threshold K or window length K). */
  paramK: number;
  /** Generic counters maintained by the rule set (e.g. harvested, watered, cleared). */
  counters: Record<string, number>;
  /** Optional 1-indexed species IDs collected so far (for collection/marking HUDs). */
  collectedTypes: number[];
  /** Optional range queries [l, r] (0-indexed inclusive) fed to the student program. */
  queries: WorldQuery[];
  /** Optional active weather ID (e.g. "sunny", "rain", "storm", "frost", "starfall"). */
  weather?: string;
  /** Optional real-time persistent farm metadata fed into student code preambles. */
  farmMeta?: {
    realTimeGrowth: boolean;
    coins: number;
    autoWaterDry: boolean;
    unlockedVariants: number[];
    seedCosts: number[];
    cropValues: number[];
    cropGrowthSec: number[];
    machineLevels?: Record<string, number>;
    inventory?: number[];
    fertilizer?: number;
    hotCrop?: number;
  };
  /** Optional extra display metadata (e.g. showSpeciesId, showValues, showCoords). */
  display?: {
    showCoords?: boolean;
    showValues?: boolean;
    showSpecies?: boolean;
    showEnergy?: boolean;
    showCollection?: boolean;
    showQueries?: boolean;
    /** Optional 1-indexed species IDs that count toward collection bonus. */
    collectionTargetTypes?: number[];
  };
}

export type StudioCommand =
  | { cmd: "move"; dir: Direction }
  | { cmd: "goto"; x: number; y: number }
  | { cmd: "act"; kind: string; arg: number }
  | { cmd: "mark"; x: number; y: number; tag: string }
  | { cmd: "hl_range"; l: number; r: number; row: number; color: string; label: string }
  | { cmd: "hl_cell"; x: number; y: number; color: string; label: string }
  | { cmd: "hl_clear" }
  | { cmd: "watch"; name: string; raw: string }
  | { cmd: "say"; tone: "info" | "happy" | "warn"; text: string }
  | { cmd: "ans_num"; value: number }
  | { cmd: "ans_range"; l: number; r: number }
  | { cmd: "ans_cell"; x: number; y: number }
  | { cmd: "ans_list"; values: number[] };

export interface HighlightOverlay {
  cells: Array<[number, number]>;
  color: string;
  label: string;
}

export type ReplayEvent =
  | { seq: number; type: "move"; x: number; y: number; dir: Direction; teleport?: boolean; energy: number; steps: number }
  | { seq: number; type: "bump"; x: number; y: number; dir: Direction; reason: string }
  | { seq: number; type: "act"; kind: string; x: number; y: number; energy: number; score: number }
  | { seq: number; type: "tile"; x: number; y: number; cell: GridCell }
  | { seq: number; type: "mark"; x: number; y: number; tag: string }
  | { seq: number; type: "highlight"; overlay: HighlightOverlay | null }
  | { seq: number; type: "watch"; name: string; value: number | string | number[] }
  | { seq: number; type: "say"; tone: "info" | "happy" | "warn"; text: string }
  | { seq: number; type: "fx"; kind: "sparkle" | "splash" | "pop" | "warn" | "confetti"; x: number; y: number; text?: string }
  | { seq: number; type: "stat"; score: number; energy: number; steps: number; counters: Record<string, number>; collectedTypes: number[] }
  | { seq: number; type: "answer"; kind: "num" | "range" | "cell" | "list"; value: unknown; label: string };

export interface EvaluationCheck {
  label: string;
  ok: boolean;
  detail?: string;
}

export interface EvaluationResult {
  passed: boolean;
  stars: 0 | 1 | 2 | 3;
  score: number;
  summary: string;
  checks: EvaluationCheck[];
}

export interface SimulationAnswers {
  nums: number[];
  ranges: Array<[number, number]>;
  cells: Array<[number, number]>;
  lists: number[][];
}

export interface TraceStats {
  commandCount: number;
  truncated: boolean;
  mistakes: number;
  duplicateHarvests: number;
  harvestedValues: number[];
  harvestedPositions: Array<[number, number]>;
  harvestedTypes: number[];
  harvestedMutations: Array<{ variant: number; mutation: string; value: number }>;
  clusterCombos: number;
  milledBatches: Array<{ speciesId: number; inputQty: number; coinsEarned: number }>;
  fertilizerUsed: number;
  markedCells: Record<string, string>;
  watchNames: string[];
  answers: SimulationAnswers;
}

export interface StageCaseDef<TConfig = unknown> {
  id: string;
  label: string;
  hidden: boolean;
  config: TConfig;
}

export interface ApiDocItem {
  sigPy: string;
  sigCpp: string;
  desc: string;
  category: "read" | "move" | "act" | "visual" | "submit";
}

export interface StageDef<TConfig = unknown> {
  id: string;
  index: number;
  title: string;
  subtitle: string;
  concepts: string[];
  difficultyTier?: ContentTier;
  goalText: string;
  rules: string[];
  hints: string[];
  apiDocs: ApiDocItem[];
  allowTeleport?: boolean;
  maxCommands: number;
  rewardXp: number;
  rewardTokens: number;
  ranked?: boolean;
  starterPython: string;
  starterCpp: string;
  cases: StageCaseDef<TConfig>[];
}

export interface ProjectDef<TConfig = unknown> {
  id: string;
  slug: string;
  title: string;
  tagline: string;
  description: string;
  worldKind: WorldKind;
  ruleSetId: string;
  themePackId: string;
  difficulty: "beginner" | "intermediate" | "advanced";
  concepts: string[];
  estimatedMinutes: number;
  badgeText: string;
  coverImage: string;
  order: number;
  stages: StageDef<TConfig>[];
}

export interface UpcomingBlueprint {
  id: string;
  title: string;
  tagline: string;
  worldKind: WorldKind;
  concepts: string[];
  difficulty: "beginner" | "intermediate" | "advanced";
  accent: string;
}

export interface WorldRuleSet<TConfig = unknown> {
  id: string;
  createInitialState(caseDef: StageCaseDef<TConfig>, stage: StageDef<TConfig>): WorldState;
  applyCommand(
    state: WorldState,
    cmd: StudioCommand,
    caseDef: StageCaseDef<TConfig>,
    stage: StageDef<TConfig>,
    stats: TraceStats,
    nextSeq: () => number,
  ): ReplayEvent[];
  evaluate(
    initial: WorldState,
    final: WorldState,
    caseDef: StageCaseDef<TConfig>,
    stage: StageDef<TConfig>,
    stats: TraceStats,
  ): EvaluationResult;
}
