export type StudioLanguage = "python" | "cpp";
export type Direction = "N" | "S" | "E" | "W";
export type PerfPref = "auto" | "rich" | "eco";
export type ResolvedPerf = "rich" | "eco";
export type ViewDim = "world" | "grid";

export type DecorId =
  | "lantern-row"
  | "flower-beds"
  | "torii-arch"
  | "windmill"
  | "greenhouse"
  | "star-fountain";

export type IslandStationId =
  | "bot-station"
  | "quest-board"
  | "upgrade-barn"
  | "market-stall"
  | "village-portal"
  | "machine-workshop"
  | "festival-pavilion";

export interface IslandDecorItem {
  id: DecorId;
  name: string;
  desc: string;
  cost: number;
  emoji: string;
}

export type ContentTier = "basic" | "intermediate" | "advanced";
export type WeatherId = "sunny" | "rain" | "storm" | "frost" | "starfall";
export type MutationId = "normal" | "wet" | "shocked" | "frozen" | "starlight";
export type NpcId = "bac-bo" | "co-may" | "cu-long-den" | "be-bap" | "doi-truong-soi" | "cao-sao";

export interface ActiveWeather {
  id: WeatherId;
  name: string;
  emoji: string;
  mutation: MutationId | null;
  tip: string;
  accent: string;
  source: "schedule" | "teacher";
  endsAt: string;
  triggeredByName?: string;
}

export interface WeatherDefItem {
  id: WeatherId;
  name: string;
  emoji: string;
  mutation: MutationId | null;
  tip: string;
  accent: string;
}

export interface MutationDefItem {
  id: MutationId;
  name: string;
  mult: number;
  color: string;
  badge: string;
}

export interface AscensionTierItem {
  level: number;
  name: string;
  workerSlots: number;
  yieldMult: number;
  reqStages: number;
  reqScore: number;
  reqPlotLevel: number;
  reqBestiary: number;
  rewardCoins: number;
  rewardTokens: number;
  relicId?: string;
  perkLabel: string;
}

export interface IslandQuestItem {
  id: string;
  dayKey: string;
  slot: number;
  isWeekly: boolean;
  isChest: boolean;
  questType: string;
  title: string;
  desc: string;
  target: number;
  progress: number;
  rewardCoins: number;
  rewardTokens: number;
  rewardNpcId: string | null;
  rewardNpcPts: number;
  claimed: boolean;
}

export interface BestiaryData {
  entries: Array<{ speciesId: number; mutation: string; count: number; bestValue: number }>;
  totalUnlocked: number;
  totalPossible: number;
  milestones: Array<{ count: number; coins: number; tokens: number; title: string; claimed: boolean; canClaim: boolean }>;
}

export interface NpcItem {
  id: NpcId;
  name: string;
  role: string;
  sprite: string;
  station: string;
  favoriteSpecies: number;
  accent: string;
  weekendOrStarfallOnly?: boolean;
  bio: string;
  greetings: string[];
  storyByHeart: Record<number, string>;
  rewards: Array<{ heart: number; coins: number; tokens: number; label: string; relicId?: string }>;
  present: boolean;
  points: number;
  hearts: number;
  nextHeartPoints: number;
  talkedToday: boolean;
  giftedToday: boolean;
  claimedHearts: number[];
  hasBadge: boolean;
}

export interface StorySlide {
  badge: string;
  title: string;
  text: string;
  npcSprite: string;
  speaker: string;
}

export interface IslandScriptSlot {
  id: string;
  name: string;
  language: StudioLanguage;
  code: string;
  updatedAt?: string;
}

export interface MasteryMilestoneItem {
  id: string;
  title: string;
  desc: string;
  emoji?: string;
  progress: number;
  target: number;
  rewardCoins: number;
  rewardTokens: number;
  claimed: boolean;
  canClaim: boolean;
}

export interface ActiveEventSummary {
  eventKey?: string;
  id: string;
  name: string;
  emoji: string;
  tagline?: string;
  accent?: string;
  bonusSpeciesId?: number;
  endsAt?: string;
  source?: "schedule" | "teacher";
  totalClassPoints: number;
  nextTarget?: number;
  nextTargetPoints?: number;
  maxTargetPoints?: number;
  participantCount?: number;
  myPoints: number;
  claimableMilestones?: number;
  hasClaimable?: boolean;
}

export interface IslandBundle {
  island: IslandData;
  weather: ActiveWeather;
  weatherCatalog: WeatherDefItem[];
  mutationCatalog: MutationDefItem[];
  quests: IslandQuestItem[];
  bestiary: BestiaryData;
  npcs: NpcItem[];
  storyIntro: StorySlide[];
  relics: Array<{ id: string; name: string; source: string }>;
  milestones?: MasteryMilestoneItem[];
  activeEventSummary?: ActiveEventSummary | null;
}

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

export type MachineId = "scanner" | "sprinkler" | "planter" | "harvester" | "mill";

export interface MachineModuleState {
  id: MachineId;
  level: 1 | 2 | 3;
  enabled: boolean;
  codePython: string;
  codeCpp: string;
  updatedAt?: string;
}

export interface MachineCatalogItem {
  id: MachineId;
  name: string;
  shortName: string;
  emoji: string;
  role: string;
  accent: string;
  apiHint: string;
  mainSnippetPy: string;
  mainSnippetCpp: string;
  perks: [string, string, string];
  starterPython: string;
  starterCpp: string;
  lv2Prompt: string;
  lv2Hint?: string;
  lv2SignaturePy: string;
  lv2SignatureCpp: string;
  lv2StubPy: string;
  lv2StubCpp: string;
  lv3Prompt: string;
  lv3Hint?: string;
  lv3SignaturePy: string;
  lv3SignatureCpp: string;
  lv3StubPy: string;
  lv3StubCpp: string;
}

export interface MillRecipeItem {
  speciesId: number;
  name: string;
  inputQty: number;
  baseCoins: number;
  emoji: string;
}

export interface MachinesBundle {
  modules: Record<MachineId, MachineModuleState>;
  catalog: MachineCatalogItem[];
  millRecipes: MillRecipeItem[];
  rewards: Record<2 | 3, { coins: number; xp: number }>;
  inventory: Record<string, number>;
  coins: number;
  fertilizer: number;
}

export interface VillageIslandSummary {
  userId: string;
  displayName: string;
  avatarUrl: string | null;
  selectedMascot: string | null;
  selectedFrame: string | null;
  islandName: string;
  plotSize: number;
  ascensionLevel: number;
  deployedScore: number;
  specialtyType: number;
  readyCount: number;
  dryCount: number;
  workerMascots: string[];
  unlockedDecorCount: number;
}

export interface VisitedIslandData {
  owner: {
    userId: string;
    displayName: string;
    avatarUrl: string | null;
    selectedMascot: string | null;
    selectedFrame: string | null;
  };
  islandName: string;
  specialtyType: number;
  ascensionLevel: number;
  unlockedDecor: DecorId[];
  workerMascots: string[];
  weather: ActiveWeather;
  serverNowMs: number;
  previewFarm: WorldState;
  friendWater: { usedToday: number; dailyLimit: number; rewardCoins: number };
}

export interface MarketListingItem {
  id: string;
  sellerId: string;
  sellerName: string;
  speciesId: number;
  qty: number;
  unitPrice: number;
  totalPrice: number;
  createdAt: string;
}

export interface TradeOfferItem {
  id: string;
  senderId: string;
  senderName: string;
  targetUserId: string | null;
  targetName: string | null;
  offerSpeciesId: number;
  offerQty: number;
  wantSpeciesId: number;
  wantQty: number;
  createdAt: string;
}

export interface HotCropInfo {
  dayKey: string;
  speciesId: number;
  name: string;
  bonusPct: number;
  headline: string;
}

export interface MerchantOrderItem {
  id: string;
  title: string;
  npcName: string;
  emoji: string;
  items: Array<{ speciesId: number; qty: number }>;
  rewardCoins: number;
  festivalPoints: number;
  bonusFertilizer: number;
  claimed: boolean;
  canFulfill: boolean;
}

export interface VisitorLogEntry {
  userId: string;
  displayName: string;
  avatarUrl: string | null;
  selectedMascot: string | null;
  x: number;
  y: number;
  speciesId: number;
  wasFrozen: boolean;
  at: string;
}

export interface MarketData {
  priceBands: Array<{ speciesId: number; refPrice: number; minPrice: number; maxPrice: number }>;
  inventory: Record<string, number>;
  coins: number;
  unlockedVariants?: number[];
  listings: MarketListingItem[];
  myListings: MarketListingItem[];
  trades: TradeOfferItem[];
  myTrades: TradeOfferItem[];
  classmates: Array<{ userId: string; displayName: string }>;
  hotCrop?: HotCropInfo;
  merchantOrders?: MerchantOrderItem[];
}

export interface IslandData {
  id: string;
  projectId: string;
  islandName: string;
  specialtyType: number;
  coins: number;
  totalCoinsEarned: number;
  ascensionLevel: number;
  ascensionName: string;
  workerSlots: number;
  workerMascots: string[];
  unlockedRelics: string[];
  storyIntroSeen: boolean;
  bestiaryCount: number;
  clearedStages: number;
  streak: {
    days: number;
    best: number;
    shields: number;
    shieldCost: number;
    maxShields: number;
    lastDay: string;
    checkedToday: boolean;
  };
  consumables: {
    fertilizer: number;
    boostCells: number;
  };
  offlinePending: {
    coins: number;
    hours: number;
    ratePerHour: number;
    minClaimSecondsLeft: number;
  };
  weather: ActiveWeather | null;
  levels: {
    plot: number;
    energy: number;
    seed: number;
    botSpeed: number;
  };
  stats: {
    plotSize: number;
    maxEnergy: number;
    unlockedVariants: number[];
    speedMult: number;
    yieldMult: number;
    beatMs: number;
  };
  unlockedDecor: DecorId[];
  inventory: Record<string, number>;
  handHarvest: {
    usedToday: number;
    dailyLimit: number;
    coinsPerPick: number;
  };
  deployed: {
    active: boolean;
    language: StudioLanguage;
    code: string;
    bestScore: number;
    steps: number;
    seed: number;
    deployedAt: string | null;
    cooldownLeftMs: number;
  };
  nextSeed: number;
  serverNowMs: number;
  machineLevels?: Record<string, number>;
  friendWater?: { usedToday: number; dailyLimit: number; rewardCoins: number };
  hotCrop?: HotCropInfo;
  visitorLog?: VisitorLogEntry[];
  yieldBreakdown?: { botSpeed: number; ascension: number; squad: number; total: number };
  previewFarm: WorldState;
  deployedReplay: { initialState: WorldState; events: ReplayEvent[] } | null;
  starterPython: string;
  starterCpp: string;
  scripts?: IslandScriptSlot[];
  apiDocs: ApiDocItem[];
  catalog: {
    plot: Array<{ level: number; size: number; label: string; cost: number }>;
    energy: Array<{ level: number; energy: number; label: string; cost: number }>;
    seed: Array<{ level: number; variants: number[]; label: string; cost: number }>;
    crops: CropCatalogItem[];
    botSpeed: Array<{ level: number; speedMult: number; yieldMult: number; beatMs: number; label: string; cost: number }>;
    decor: IslandDecorItem[];
    ascension: AscensionTierItem[];
    machines?: Array<{ id: MachineId; name: string; shortName: string; emoji: string; accent: string }>;
    millRecipes?: MillRecipeItem[];
  };
}

export interface IslandDeployResponse extends IslandBundle {
  ok: boolean;
  mode: "test" | "deploy";
  coinsEarned: number;
  coinsSpent?: number;
  actions?: { harvested: number; watered: number; cleared: number; planted: number; milled?: number; fertilized?: number };
  fertilizedCount?: number;
  milledBatches?: number;
  isNewBest: boolean;
  hardcodePenalty: boolean;
  warning: string | null;
  newBestiary: Array<{ speciesId: number; mutation: string; value: number }>;
  completedQuests: string[];
  clusterCombos: number;
  cooldownLeftMs?: number;
  run: StudioRunResponse;
}

export interface IslandTileActionResponse extends IslandBundle {
  ok: boolean;
  action: "plant" | "water" | "harvest" | "clear" | "fertilize" | "noop";
  message?: string;
  coinsEarned?: number;
  coinsSpent?: number;
  variant?: number;
  wasFrozen?: boolean;
  watered?: boolean;
  usedFertilizer?: boolean;
  remainingSec?: number;
  newBestiary?: Array<{ speciesId: number; mutation: string; value: number }>;
}

export interface GridEntity {
  kind: string;
  variant: number;
  state: string;
  value: number;
  mutation?: string;
  label?: string;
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
  actor: { x: number; y: number; dir: Direction };
  energy: number;
  maxEnergy: number;
  score: number;
  steps: number;
  paramK: number;
  counters: Record<string, number>;
  collectedTypes: number[];
  queries: WorldQuery[];
  weather?: string;
  display?: {
    showCoords?: boolean;
    showValues?: boolean;
    showSpecies?: boolean;
    showEnergy?: boolean;
    showCollection?: boolean;
    showQueries?: boolean;
    collectionTargetTypes?: number[];
  };
}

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

export interface ApiDocItem {
  sigPy: string;
  sigCpp: string;
  desc: string;
  category: "read" | "move" | "act" | "visual" | "submit";
}

export interface StageProgress {
  language: StudioLanguage;
  code: string;
  passed: boolean;
  stars: number;
  bestScore: number;
  bestSteps: number;
  attempts: number;
  completedAt: string | null;
  updatedAt: string;
}

export interface StageItem {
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
  allowTeleport: boolean;
  maxCommands: number;
  rewardXp: number;
  rewardTokens: number;
  ranked: boolean;
  hiddenCaseCount: number;
  starterPython: string;
  starterCpp: string;
  initialState: WorldState;
  progress: StageProgress | null;
  locked?: boolean;
  lockReason?: string | null;
}

export interface ProjectSummary {
  id: string;
  slug: string;
  title: string;
  tagline: string;
  description: string;
  worldKind: "grid";
  themePackId: string;
  difficulty: "beginner" | "intermediate" | "advanced";
  concepts: string[];
  estimatedMinutes: number;
  badgeText: string;
  coverImage: string;
  stageCount: number;
  maxStars: number;
  clearedStages: number;
  earnedStars: number;
  activePlayers: number;
  activeEvent?: ActiveEventSummary | null;
  dailyModifier?: {
    id: string;
    name: string;
    emoji: string;
    tagline?: string;
    desc?: string;
    accent?: string;
  } | null;
}

export interface UpcomingBlueprint {
  id: string;
  title: string;
  tagline: string;
  worldKind: "grid";
  concepts: string[];
  difficulty: "beginner" | "intermediate" | "advanced";
  accent: string;
}

export interface ProjectDetailResponse {
  project: Omit<ProjectSummary, "stageCount" | "maxStars" | "clearedStages" | "earnedStars" | "activePlayers">;
  stages: StageItem[];
}

export interface EvaluationCheck {
  label: string;
  ok: boolean;
  detail?: string;
}

export interface CaseRunSummary {
  id: string;
  label: string;
  hidden: boolean;
  passed: boolean;
  status: string;
  stars: 0 | 1 | 2 | 3;
  score: number;
  steps: number;
  durationMs: number;
  summary: string;
  checks: EvaluationCheck[];
}

export interface StudioRunResponse {
  ok: boolean;
  mode: "run" | "submit";
  language: StudioLanguage;
  passed: boolean;
  stars: 0 | 1 | 2 | 3;
  score: number;
  steps: number;
  durationMs: number;
  status: string;
  error: string | null;
  console: string[];
  truncated: boolean;
  initialState: WorldState;
  events: ReplayEvent[];
  cases: CaseRunSummary[];
  reward?: {
    xp: number;
    tokens: number;
    isNewBest: boolean;
    isFirstClear: boolean;
  };
}

export interface LeaderboardEntry {
  id: string;
  rank: number;
  userId: string;
  displayName: string;
  avatarUrl: string | null;
  selectedMascot: string;
  stars: number;
  score: number;
  steps: number;
  language: StudioLanguage;
  completedAt: string | null;
  hasReplay: boolean;
}

export type { DailyChallengeData, DailyModifierInfo } from "./DailyChallengeModal";
export type { WorldEventData, WorldEventMilestone } from "./FestivalEventModal";
