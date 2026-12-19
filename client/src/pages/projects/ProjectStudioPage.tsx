/**
 * Game-first full-screen Project Studio (`/projects/:projectId`).
 *
 * - Opens directly into the 100% full-screen living 2D world (zero textbook wall of text!).
 * - Players can immediately play by hand (WASD/Arrows, click tile to auto-walk & interact,
 *   Space smart-act, F flag, drag-to-select [L..R] range) with optional live Action-to-Code
 *   recording (`Ghi code`).
 * - Clicking the glowing `</> CODE` button smoothly slides open a translucent floating
 *   Monaco editor drawer (Python / C++) on the left to automate the stage, pass hidden tests,
 *   earn official XP/Tokens/Stars, and climb the BXH Replay leaderboard.
 */

import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Editor, { type Monaco, type OnMount } from "@monaco-editor/react";
import confetti from "canvas-confetti";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BatteryCharging,
  BookOpen,
  Bot,
  CalendarCheck,
  Check,
  CheckCircle2,
  ChevronDown,
  CircleDot,
  Clock,
  Code2,
  Coins,
  Compass,
  Cpu,
  Crown,
  Droplets,
  Eye,
  Feather,
  FileCode2,
  Grid3x3,
  Hammer,
  HelpCircle,
  Loader2,
  Lock,
  Map as MapIcon,
  Maximize2,
  Minimize2,
  PartyPopper,
  Pause,
  Pencil,
  Play,
  RefreshCw,
  Rocket,
  RotateCcw,
  Save,
  Send,
  SkipBack,
  SkipForward,
  Sparkles,
  Star,
  Store,
  Swords,
  Terminal,
  Trophy,
  Users,
  Volume2,
  VolumeX,
  X,
  XCircle,
} from "lucide-react";
import api from "../../lib/api";
import { useAuthContext } from "../../contexts/AuthContext";
import { useMascot } from "../../contexts/MascotContext";
import { MASCOT_SKIN_MAP, normalizeMascotId, parseUnlockedIds, type MochiExpr } from "../../lib/mascot/catalog";
import { buttonVariants } from "../../components/ui/button";
import StudentAvatar from "../../components/ui/StudentAvatar";
import { cn } from "../../lib/utils";
import {
  GridWorldStage,
  type ActiveFx,
  type ActorSpeech,
  type BurstParticle,
  type DustPuff,
  type FlyingItem,
  type OrderTicketState,
} from "./GridWorldStage";
import type { BotMood } from "./world2d/BotActorSvg";
import { computeIslandProgression } from "./world2d/progression";
import {
  ISLAND_BLUEPRINTS,
  QUICK_API_CHIPS,
  diagnoseStudentCodeError,
  registerProjectStudioCompletions,
} from "./codeHelper";

const QuestPickerModal = lazy(() => import("./IslandModals").then((m) => ({ default: m.QuestPickerModal })));
const UpgradeModal = lazy(() => import("./IslandModals").then((m) => ({ default: m.UpgradeModal })));
const VillageModal = lazy(() => import("./VillageModal").then((m) => ({ default: m.VillageModal })));
const MarketModal = lazy(() => import("./MarketModal").then((m) => ({ default: m.MarketModal })));
const MachinesModal = lazy(() => import("./MachinesModal").then((m) => ({ default: m.MachinesModal })));
const DailyChallengeModal = lazy(() => import("./DailyChallengeModal").then((m) => ({ default: m.DailyChallengeModal })));
const FestivalEventModal = lazy(() => import("./FestivalEventModal").then((m) => ({ default: m.FestivalEventModal })));
const AscensionModal = lazy(() => import("./IslandModals2").then((m) => ({ default: m.AscensionModal })));
const BestiaryModal = lazy(() => import("./IslandModals2").then((m) => ({ default: m.BestiaryModal })));
const DailyQuestsModal = lazy(() => import("./IslandModals2").then((m) => ({ default: m.DailyQuestsModal })));
const NpcDialogueModal = lazy(() => import("./IslandModals2").then((m) => ({ default: m.NpcDialogueModal })));
const StoryIntroModal = lazy(() => import("./IslandModals2").then((m) => ({ default: m.StoryIntroModal })));
const WeatherPopover = lazy(() => import("./IslandModals2").then((m) => ({ default: m.WeatherPopover })));
import { detectAutoPerf, getThemePack, playStudioSfx } from "./themePacks";
import {
  buildFrameAtBeat,
  buildVisualGoalChips,
  cloneWorld,
  findGridPath,
  formatCountdown,
  formatRecordedCode,
  groupBeats,
  stepManualAction,
  stepManualMove,
} from "./useGridSession";
import type {
  DailyChallengeData,
  DailyModifierInfo,
  DecorId,
  Direction,
  HighlightOverlay,
  IslandBundle,
  IslandDeployResponse,
  IslandScriptSlot,
  IslandStationId,
  IslandTileActionResponse,
  LeaderboardEntry,
  NpcId,
  PerfPref,
  ProjectDetailResponse,
  ReplayEvent,
  ResolvedPerf,
  StageItem,
  StudioLanguage,
  StudioRunResponse,
  ViewDim,
  VisitedIslandData,
  WeatherId,
  WorldState,
} from "./types";
import "./projects.css";

const IslandWorld2D = lazy(() => import("./world2d/IslandWorld2D"));

const SPEEDS = [1, 2, 4, 8] as const;
const BEAT_MS: Record<(typeof SPEEDS)[number], number> = { 1: 240, 2: 120, 4: 60, 8: 28 };
const PERF_KEY = "codeclass.projectStudio.perf";
const SOUND_KEY = "codeclass.projectStudio.sound";
const VIEW_DIM_KEY = "codeclass.projectStudio.viewMode";
const DRAWER_WIDTH_PX = 456;

function InlineText({ text }: { text: string }): ReactNode {
  return text.split(/(`[^`]+`|\*\*[^*]+\*\*)/g).map((part, i) => {
    if (part.startsWith("`") && part.endsWith("`")) {
      return (
        <code
          key={i}
          className="rounded bg-[#3a2110]/15 px-1 py-px font-mono text-[11px] font-bold text-[#8a4508] dark:bg-white/15 dark:text-amber-200"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    if (part.startsWith("**") && part.endsWith("**")) {
      return <strong key={i} className="font-black text-[var(--sb-ink)]">{part.slice(2, -2)}</strong>;
    }
    return <span key={i}>{part}</span>;
  });
}

export default function ProjectStudioPage() {
  const { projectId = "sunlit-harvest" } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const { user } = useAuthContext();
  const { setAwayScene } = useMascot();
  const qc = useQueryClient();

  // Workspace mode: Free Island vs Campaign Stages vs Daily Code Challenge Arena
  const [workspaceMode, setWorkspaceMode] = useState<"island" | "stage" | "daily">(() =>
    searchParams.get("stage") ? "stage" : "island",
  );
  const [viewDim, setViewDim] = useState<ViewDim>(() => {
    try {
      const saved = localStorage.getItem(VIEW_DIM_KEY);
      if (saved === "world" || saved === "grid") return saved;
    } catch { /* ignore */ }
    return "world";
  });
  const [cameraResetKey, setCameraResetKey] = useState(0);

  // Free Island persistent real-time farm state
  const [islandLang, setIslandLang] = useState<StudioLanguage>("python");
  const [islandDrafts, setIslandDrafts] = useState<Partial<Record<StudioLanguage, string>>>({});
  const [selectedSeedVariant, setSelectedSeedVariant] = useState<number>(1);
  const [farmClockMs, setFarmClockMs] = useState<number>(() => Date.now());
  const serverOffsetRef = useRef(0);
  const lastRipenRefetchRef = useRef(0);
  const [islandReplay, setIslandReplay] = useState<{ initialState: WorldState; events: ReplayEvent[]; looping: boolean } | null>(null);
  const [islandBeatIdx, setIslandBeatIdx] = useState(0);
  const [islandPlaying, setIslandPlaying] = useState(false);
  const [islandReplaySpeed, setIslandReplaySpeed] = useState<1 | 2 | 4>(1);
  const [islandRunResult, setIslandRunResult] = useState<StudioRunResponse | null>(null);
  const [lastIslandShift, setLastIslandShift] = useState<{
    mode: "test" | "deploy";
    coinsEarned: number;
    coinsSpent: number;
    actions: { harvested: number; watered: number; cleared: number; planted: number; milled?: number; fertilized?: number };
    milledBatches?: number;
    clusterCombos: number;
    isNewBest: boolean;
  } | null>(null);
  const [aoeWaves, setAoeWaves] = useState<
    Array<{ id: number; kind: "sprinkler" | "harvester" | "planter" | "mill" | "fertilize"; x: number; y: number; radius: number }>
  >([]);
  const [inspectedTile, setInspectedTile] = useState<{ x: number; y: number } | null>(null);
  const [scriptSlots, setScriptSlots] = useState<IslandScriptSlot[]>([]);
  const [activeScriptIdx, setActiveScriptIdx] = useState(0);
  const [renamingSlot, setRenamingSlot] = useState(false);
  const [renameValue, setRenameValue] = useState("");
  const [blueprintsOpen, setBlueprintsOpen] = useState(false);
  const [festivalOpen, setFestivalOpen] = useState(false);
  const [dailyModalOpen, setDailyModalOpen] = useState(false);
  const [dailyStage, setDailyStage] = useState<StageItem | null>(null);
  const [dailyModifier, setDailyModifier] = useState<DailyModifierInfo | null>(null);
  const [dailyDayKey, setDailyDayKey] = useState<string>("");
  const [dailyLang, setDailyLang] = useState<StudioLanguage>("python");
  const [dailyDrafts, setDailyDrafts] = useState<Partial<Record<StudioLanguage, string>>>({});
  const [dailyRunResult, setDailyRunResult] = useState<StudioRunResponse | null>(null);
  const [watchingDailyReplay, setWatchingDailyReplay] = useState<{
    displayName: string;
    avatarUrl: string | null;
    selectedMascot: string;
    score: number;
    initialState: WorldState;
    events: ReplayEvent[];
  } | null>(null);
  const [islandToast, setIslandToast] = useState<{ id: number; text: string; tone: "ok" | "warn" } | null>(null);
  const [upgradeOpen, setUpgradeOpen] = useState(false);
  const [upgradeError, setUpgradeError] = useState<string | null>(null);
  const [upgradePendingKey, setUpgradePendingKey] = useState<string | null>(null);
  const [villageOpen, setVillageOpen] = useState(false);
  const [marketOpen, setMarketOpen] = useState(false);
  const [machinesOpen, setMachinesOpen] = useState(false);
  const [visiting, setVisiting] = useState<VisitedIslandData | null>(null);
  const [visitBusy, setVisitBusy] = useState(false);
  const [questPickerOpen, setQuestPickerOpen] = useState(false);
  const [dailyQuestsOpen, setDailyQuestsOpen] = useState(false);
  const [bestiaryOpen, setBestiaryOpen] = useState(false);
  const [ascensionOpen, setAscensionOpen] = useState(false);
  const [ascensionError, setAscensionError] = useState<string | null>(null);
  const [activeNpcId, setActiveNpcId] = useState<NpcId | null>(null);
  const [weatherOpen, setWeatherOpen] = useState(false);
  const [storyDismissed, setStoryDismissed] = useState(false);
  const [previewAllIsland, setPreviewAllIsland] = useState(false);
  const prevTierRef = useRef<number | null>(null);
  const anyOverlayRef = useRef(false);
  const [useFertilizer, setUseFertilizer] = useState(false);
  const [useBoost, setUseBoost] = useState(false);
  const [metaBusyKey, setMetaBusyKey] = useState<string | null>(null);
  const [bestiaryBusyCount, setBestiaryBusyCount] = useState<number | null>(null);
  const [workerMascotPref, setWorkerMascotPref] = useState<string>("");
  const handPickRef = useRef(0);
  const islandInitedRef = useRef(false);
  const islandToastTimerRef = useRef<number | null>(null);

  const [activeStageId, setActiveStageId] = useState<string | null>(null);
  const [language, setLanguage] = useState<StudioLanguage>("python");
  const [drafts, setDrafts] = useState<Record<string, Partial<Record<StudioLanguage, string>>>>({});

  // Play mode: "play" (instant manual WASD/click/drag) | "replay" (watching server-verified code or classmate replay)
  const [mode, setMode] = useState<"play" | "replay">("play");
  const [manualWorld, setManualWorld] = useState<WorldState | null>(null);
  const [manualExpr, setManualExpr] = useState<MochiExpr>("idle");
  const [manualSpeech, setManualSpeech] = useState<ActorSpeech | null>(null);
  const [manualHighlight, setManualHighlight] = useState<HighlightOverlay | null>(null);
  const [manualDupCount, setManualDupCount] = useState(0);
  const [solvedOrders, setSolvedOrders] = useState<Record<number, number>>({});
  const [bestRangeSolved, setBestRangeSolved] = useState(false);
  const [manualWonDismissed, setManualWonDismissed] = useState(false);

  // Action-to-Code live recorder
  const [recording, setRecording] = useState(false);
  const [recordedTokens, setRecordedTokens] = useState<string[]>([]);

  // Floating overlays (world stays 100% full-screen!)
  const [codeOpen, setCodeOpen] = useState(false);
  const [drawerWidth, setDrawerWidth] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem("codeclass.projectStudio.drawerWidth.v1"));
      if (Number.isFinite(saved) && saved >= 420 && saved <= 1180) return Math.round(saved);
    } catch { /* ignore */ }
    return 560;
  });
  const [drawerWide, setDrawerWide] = useState(false);
  const [drawerTab, setDrawerTab] = useState<"code" | "api" | "result">("code");
  const effectiveDrawerW = drawerWide
    ? Math.min(1040, Math.max(760, typeof window !== "undefined" ? window.innerWidth - 48 : 980))
    : drawerWidth;

  const handleDrawerResizeStart = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const startX = e.clientX;
    const startW = effectiveDrawerW;
    setDrawerWide(false);
    document.body.style.userSelect = "none";
    document.body.style.cursor = "col-resize";
    const clampW = (clientX: number) => {
      const maxW = Math.min(1180, Math.max(560, window.innerWidth - 48));
      return Math.max(420, Math.min(maxW, Math.round(startW + (clientX - startX))));
    };
    const onMove = (ev: PointerEvent) => {
      setDrawerWidth(clampW(ev.clientX));
    };
    const onUp = (ev: PointerEvent) => {
      const finalW = clampW(ev.clientX);
      setDrawerWidth(finalW);
      try {
        localStorage.setItem("codeclass.projectStudio.drawerWidth.v1", String(finalW));
      } catch { /* ignore */ }
      document.body.style.userSelect = "";
      document.body.style.cursor = "";
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  }, [effectiveDrawerW]);
  const [helpOpen, setHelpOpen] = useState(false);
  const [revealedHints, setRevealedHints] = useState<Record<string, number>>({});
  const [leaderboardOpen, setLeaderboardOpen] = useState(false);
  const [victoryBanner, setVictoryBanner] = useState<{
    stars: 0 | 1 | 2 | 3;
    score: number;
    xp: number;
    tokens: number;
    coins?: number;
    festivalPoints?: number;
    isOfficial: boolean;
    isDaily?: boolean;
  } | null>(null);

  const [perfPref, setPerfPref] = useState<PerfPref>(() => {
    try {
      const s = localStorage.getItem(PERF_KEY);
      if (s === "rich" || s === "eco") return s;
    } catch { /* ignore */ }
    return "auto";
  });
  const [soundOn, setSoundOn] = useState<boolean>(() => {
    try { return localStorage.getItem(SOUND_KEY) !== "0"; } catch { return true; }
  });
  const [speed, setSpeed] = useState<(typeof SPEEDS)[number]>(1);
  const [tabVisible, setTabVisible] = useState(true);

  const [runResult, setRunResult] = useState<StudioRunResponse | null>(null);
  const [watchingReplay, setWatchingReplay] = useState<{
    displayName: string;
    avatarUrl: string | null;
    selectedMascot: string;
    score: number;
    initialState: WorldState;
    events: ReplayEvent[];
  } | null>(null);
  const [beatIndex, setBeatIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved">("idle");

  // Game juice states
  const [hopKey, setHopKey] = useState(0);
  const [shakeKey, setShakeKey] = useState(0);
  const [combo, setCombo] = useState(0);
  const [fxList, setFxList] = useState<ActiveFx[]>([]);
  const [bursts, setBursts] = useState<BurstParticle[]>([]);
  const [flyItems, setFlyItems] = useState<FlyingItem[]>([]);
  const [dustList, setDustList] = useState<DustPuff[]>([]);

  const seqRef = useRef(0);
  const comboTimerRef = useRef<number | null>(null);
  const speechTimerRef = useRef<number | null>(null);
  const walkQueueRef = useRef<Array<{ type: "move"; dir: Direction } | { type: "smart" }>>([]);
  const walkTimerRef = useRef<number | null>(null);
  const manualWorldRef = useRef<WorldState | null>(null);
  manualWorldRef.current = manualWorld;
  const editorRef = useRef<Parameters<OnMount>[0] | null>(null);
  const monacoRef = useRef<Monaco | null>(null);
  const runActionRef = useRef<((m: "run" | "submit") => void) | null>(null);
  const saveTimerRef = useRef<number | null>(null);
  const scriptsSaveTimerRef = useRef<number | null>(null);
  const urlModeHandledRef = useRef<string | null>(null);

  const resolvedPerf: ResolvedPerf = perfPref === "auto" ? detectAutoPerf() : perfPref;

  useEffect(() => {
    if (perfPref !== "auto") {
      try { localStorage.setItem(PERF_KEY, perfPref); } catch { /* ignore */ }
    }
  }, [perfPref]);
  useEffect(() => {
    try { localStorage.setItem(SOUND_KEY, soundOn ? "1" : "0"); } catch { /* ignore */ }
  }, [soundOn]);
  useEffect(() => {
    try { localStorage.setItem(VIEW_DIM_KEY, viewDim); } catch { /* ignore */ }
  }, [viewDim]);
  useEffect(() => {
    if (!user?.id) return;
    try {
      setWorkerMascotPref(localStorage.getItem(`codeclass.projectStudio.worker.${user.id}.${projectId}`) ?? "");
    } catch { /* ignore */ }
  }, [user?.id, projectId]);
  useEffect(() => {
    const onVis = () => setTabVisible(document.visibilityState === "visible");
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, []);

  const detailQ = useQuery({
    queryKey: ["project-detail", projectId, user?.id],
    queryFn: () => api.get<ProjectDetailResponse>(`/projects/${projectId}`).then((r) => r.data),
  });

  const islandQ = useQuery({
    queryKey: ["project-island", projectId, user?.id],
    queryFn: () => api.get<IslandBundle>(`/projects/${projectId}/island`).then((r) => r.data),
    refetchInterval: workspaceMode === "island" ? 60_000 : false,
  });

  const dailyQ = useQuery({
    queryKey: ["project-daily-challenge", projectId],
    enabled: dailyModalOpen || workspaceMode === "daily",
    queryFn: () => api.get<DailyChallengeData>(`/projects/${projectId}/daily-challenge`).then((r) => r.data),
  });

  const islandBundle = islandQ.data ?? null;
  const island = islandBundle?.island ?? null;
  const setIslandBundle = useCallback(
    (next: IslandBundle) => {
      qc.setQueryData<IslandBundle>(["project-island", projectId, user?.id], (prev) => ({
        island: next.island,
        weather: next.weather,
        weatherCatalog: next.weatherCatalog,
        mutationCatalog: next.mutationCatalog,
        quests: next.quests,
        bestiary: next.bestiary,
        npcs: next.npcs,
        storyIntro: next.storyIntro,
        relics: next.relics,
        milestones: next.milestones ?? prev?.milestones,
        activeEventSummary: next.activeEventSummary !== undefined ? next.activeEventSummary : prev?.activeEventSummary,
      }));
    },
    [qc, projectId, user?.id],
  );
  const project = detailQ.data?.project ?? null;
  const stages = detailQ.data?.stages ?? [];
  const theme = getThemePack(project?.themePackId ?? "sunlit-harvest");

  // Seed initial Free Island Bot draft & 3-slot Script Manager once (always land on live ticking farm)
  useEffect(() => {
    if (!island || islandInitedRef.current) return;
    islandInitedRef.current = true;
    setIslandLang(island.deployed.language);
    const initialCode = island.deployed.code || (island.deployed.language === "cpp" ? island.starterCpp : island.starterPython);
    if (island.deployed.code) {
      setIslandDrafts((prev) => ({ ...prev, [island.deployed.language]: island.deployed.code }));
    }
    const baseSlots: IslandScriptSlot[] = (island.scripts ?? []).slice(0, 3);
    const defaults: IslandScriptSlot[] = [
      { id: "slot-1", name: "Kịch bản 1", language: island.deployed.language, code: initialCode },
      { id: "slot-2", name: "Kịch bản 2", language: "python", code: ISLAND_BLUEPRINTS[1].python },
      { id: "slot-3", name: "Kịch bản 3", language: "python", code: ISLAND_BLUEPRINTS[3].python },
    ];
    const merged: IslandScriptSlot[] = [0, 1, 2].map((i) => baseSlots[i] ?? defaults[i]);
    // Keep slot 0 aligned with the active deployed code on first visit if user already deployed code
    if (island.deployed.code && baseSlots.length === 0) {
      merged[0] = { ...merged[0], language: island.deployed.language, code: island.deployed.code };
    }
    setScriptSlots(merged);
  }, [island]);

  // Sync Daily Challenge data when loaded
  useEffect(() => {
    const d = dailyQ.data;
    if (!d) return;
    setDailyStage((cur) => (cur?.id === d.stage.id ? cur : d.stage));
    setDailyModifier((cur) => (cur?.id === d.modifier.id ? cur : d.modifier));
    setDailyDayKey(d.dayKey);
    if (d.myEntry?.code) {
      const entryLang = d.myEntry.language;
      const entryCode = d.myEntry.code;
      setDailyDrafts((prev) => (prev[entryLang] !== undefined ? prev : { ...prev, [entryLang]: entryCode }));
    }
  }, [dailyQ.data]);

  // Sync server clock offset whenever island bundle arrives
  useEffect(() => {
    if (!island?.serverNowMs) return;
    serverOffsetRef.current = island.serverNowMs - Date.now();
    setFarmClockMs(island.serverNowMs);
  }, [island?.serverNowMs]);

  const hasGrowingCrops = useMemo(() => {
    if (workspaceMode !== "island" || (!island && !visiting) || (islandReplay && !visiting)) return false;
    const targetCells = visiting ? visiting.previewFarm.cells : island!.previewFarm.cells;
    for (const row of targetCells) {
      for (const c of row) {
        if (c.entity?.kind === "crop" && typeof c.entity.readyAtMs === "number") return true;
      }
    }
    return false;
  }, [workspaceMode, island, visiting, islandReplay]);

  // Lightweight 1s farm clock tick only while visible & growing crops exist
  useEffect(() => {
    if (!tabVisible || !hasGrowingCrops || (!island && !visiting)) return;
    const targetCells = visiting ? visiting.previewFarm.cells : island!.previewFarm.cells;
    const id = window.setInterval(() => {
      const now = Date.now() + serverOffsetRef.current;
      setFarmClockMs(now);
      let anyJustRipened = false;
      for (const row of targetCells) {
        for (const c of row) {
          if (c.entity?.kind === "crop" && typeof c.entity.readyAtMs === "number" && c.entity.readyAtMs <= now) {
            anyJustRipened = true;
            break;
          }
        }
        if (anyJustRipened) break;
      }
      if (!visiting && anyJustRipened && Date.now() - lastRipenRefetchRef.current > 2500) {
        lastRipenRefetchRef.current = Date.now();
        void islandQ.refetch();
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, [tabVisible, hasGrowingCrops, island, visiting, islandQ]);

  const showIslandToast = useCallback((text: string, tone: "ok" | "warn" = "ok", ms = 3200) => {
    const id = ++seqRef.current;
    setIslandToast({ id, text, tone });
    if (islandToastTimerRef.current) window.clearTimeout(islandToastTimerRef.current);
    islandToastTimerRef.current = window.setTimeout(() => {
      setIslandToast((cur) => (cur?.id === id ? null : cur));
    }, ms);
  }, []);

  // Support `?mode=daily` and `?mode=festival` deep-links from ProjectsHubPage
  useEffect(() => {
    const modeParam = searchParams.get("mode");
    if (!modeParam || urlModeHandledRef.current === modeParam) return;
    if (modeParam !== "daily" && modeParam !== "festival") return;
    if (stages.length === 0) return;
    urlModeHandledRef.current = modeParam;
    const clearedCount = stages.filter((s) => s.progress?.passed).length;
    const staffViewer = user?.role === "admin" || user?.role === "teacher" || user?.role === "teaching_assistant";
    if (!staffViewer && clearedCount < 2) {
      showIslandToast("Hoàn thành Màn 2 để mở khóa Đấu Ngày & Lễ Hội!", "warn");
      setSearchParams((p) => { const n = new URLSearchParams(p); n.delete("mode"); return n; }, { replace: true });
      return;
    }
    if (modeParam === "daily") {
      setDailyModalOpen(true);
    } else {
      setFestivalOpen(true);
    }
    setSearchParams((p) => { const n = new URLSearchParams(p); n.delete("mode"); return n; }, { replace: true });
  }, [searchParams, setSearchParams, stages, user?.role, showIslandToast]);

  const clearWalkQueue = useCallback(() => {
    walkQueueRef.current = [];
    if (walkTimerRef.current) {
      window.clearTimeout(walkTimerRef.current);
      walkTimerRef.current = null;
    }
  }, []);

  const flashSpeech = useCallback((text: string, tone: "info" | "happy" | "warn" = "info", ms = 1900) => {
    const id = ++seqRef.current;
    setManualSpeech({ id, tone, text });
    if (speechTimerRef.current) window.clearTimeout(speechTimerRef.current);
    speechTimerRef.current = window.setTimeout(() => {
      setManualSpeech((cur) => (cur?.id === id ? null : cur));
    }, ms);
  }, []);

  const resetManualForStage = useCallback(
    (st: StageItem) => {
      clearWalkQueue();
      setMode("play");
      setManualWorld(cloneWorld(st.initialState));
      setManualExpr("idle");
      setManualHighlight(null);
      setManualDupCount(0);
      setSolvedOrders({});
      setBestRangeSolved(false);
      setManualWonDismissed(false);
      setVictoryBanner(null);
      setWatchingReplay(null);
      setWatchingDailyReplay(null);
      setPlaying(false);
      setBeatIndex(0);
      setCombo(0);
      setFxList([]);
      setBursts([]);
      setFlyItems([]);
      setDustList([]);
      setRecordedTokens([]);
      const quickLine =
        st.index === 1 ? "Gặt hết lúa đi!"
        : st.index === 2 ? "Chín hái · Khô tưới · Cỏ nhổ!"
        : st.index === 3 ? `Hái ô ≥ ${st.initialState.paramK}, cắm cờ Max!`
        : st.index === 4 ? `Kéo chuột qua ${st.initialState.paramK} ô xem tổng!`
        : st.index === 5 ? "Mỗi loại 1 quả thôi nha!"
        : "30 sức — gom đủ 5 loại +60đ!";
      flashSpeech(quickLine, "info", 2800);
    },
    [clearWalkQueue, flashSpeech],
  );

  // Initialize active stage (supports `?stage=N` from hub quick-jump pins)
  useEffect(() => {
    if (stages.length === 0) return;
    setDrafts((prev) => {
      const next = { ...prev };
      for (const s of stages) {
        if (s.progress?.code && !next[s.id]?.[s.progress.language]) {
          next[s.id] = { ...(next[s.id] ?? {}), [s.progress.language]: s.progress.code };
        }
      }
      return next;
    });
    setActiveStageId((cur) => {
      if (cur && stages.some((s) => s.id === cur)) return cur;
      const qNum = Number.parseInt(searchParams.get("stage") || "", 10);
      const requested = Number.isFinite(qNum) ? stages.find((s) => s.index === qNum) ?? null : null;
      const unlockedStages = stages.filter((s) => !s.locked);
      const fallback =
        unlockedStages.find((s) => !s.progress?.passed) ??
        unlockedStages[unlockedStages.length - 1] ??
        stages[0];
      let picked = requested ?? fallback;
      if (requested?.locked) {
        picked = fallback;
        showIslandToast(requested.lockReason || "Hoàn thành các màn trước để mở khóa!", "warn");
        setSearchParams((p) => {
          const n = new URLSearchParams(p);
          n.set("stage", String(picked.index));
          return n;
        }, { replace: true });
      }
      if (picked.progress?.language) setLanguage(picked.progress.language);
      resetManualForStage(picked);
      if (!searchParams.get("stage")) setManualSpeech(null);
      return picked.id;
    });
  }, [stages, searchParams, setSearchParams, resetManualForStage, showIslandToast]);

  const stage: StageItem | null = useMemo(
    () => stages.find((s) => s.id === activeStageId) ?? stages[0] ?? null,
    [stages, activeStageId],
  );

  const activeStage: StageItem | null = useMemo(() => {
    if (workspaceMode === "daily") {
      return dailyStage ?? dailyQ.data?.stage ?? stage;
    }
    return stage;
  }, [workspaceMode, dailyStage, dailyQ.data?.stage, stage]);

  const activeDailyModifier = dailyModifier ?? dailyQ.data?.modifier ?? null;

  const currentCode = useMemo(() => {
    if (!stage) return "";
    const saved = drafts[stage.id]?.[language];
    if (typeof saved === "string") return saved;
    return language === "cpp" ? stage.starterCpp : stage.starterPython;
  }, [drafts, stage, language]);

  const dailyCode = useMemo(() => {
    const st = dailyStage ?? dailyQ.data?.stage;
    if (!st) return "";
    const saved = dailyDrafts[dailyLang];
    if (typeof saved === "string") return saved;
    return dailyLang === "cpp" ? st.starterCpp : st.starterPython;
  }, [dailyStage, dailyQ.data?.stage, dailyDrafts, dailyLang]);

  const leaderboardQ = useQuery({
    queryKey: ["project-leaderboard", projectId, stage?.id],
    enabled: Boolean(stage?.id) && leaderboardOpen,
    queryFn: () =>
      api.get<{ entries: LeaderboardEntry[] }>(`/projects/${projectId}/stages/${stage!.id}/leaderboard`).then((r) => r.data),
  });

  // Juice spawners
  const spawnFx = useCallback(
    (fx: Omit<ActiveFx, "id">) => {
      const id = ++seqRef.current;
      const item: ActiveFx = { id, ...fx };
      setFxList((prev) => (resolvedPerf === "rich" ? [...prev.slice(-10), item] : [item]));
      window.setTimeout(() => setFxList((p) => p.filter((x) => x.id !== id)), 820);
    },
    [resolvedPerf],
  );

  const spawnBurst = useCallback(
    (x: number, y: number, color: string) => {
      if (resolvedPerf !== "rich") return;
      const id = ++seqRef.current;
      setBursts((prev) => [...prev.slice(-6), { id, x, y, color }]);
      window.setTimeout(() => setBursts((p) => p.filter((b) => b.id !== id)), 490);
    },
    [resolvedPerf],
  );

  const spawnFly = useCallback(
    (x: number, y: number, sprite: string | undefined) => {
      if (resolvedPerf !== "rich" || !sprite) return;
      const id = ++seqRef.current;
      setFlyItems((prev) => [...prev.slice(-6), { id, x, y, sprite }]);
      window.setTimeout(() => setFlyItems((p) => p.filter((f) => f.id !== id)), 570);
    },
    [resolvedPerf],
  );

  const spawnDust = useCallback(
    (x: number, y: number) => {
      if (resolvedPerf !== "rich") return;
      const id = ++seqRef.current;
      setDustList((prev) => [...prev.slice(-6), { id, x, y }]);
      window.setTimeout(() => setDustList((p) => p.filter((d) => d.id !== id)), 330);
    },
    [resolvedPerf],
  );

  const spawnAoeWave = useCallback(
    (kind: "sprinkler" | "harvester" | "planter" | "mill" | "fertilize", x: number, y: number, radius: number) => {
      const id = ++seqRef.current;
      setAoeWaves((prev) => [...prev.slice(-6), { id, kind, x, y, radius }]);
      window.setTimeout(() => setAoeWaves((p) => p.filter((w) => w.id !== id)), 650);
    },
    [],
  );

  const bumpCombo = useCallback(() => {
    setCombo((c) => c + 1);
    if (comboTimerRef.current) window.clearTimeout(comboTimerRef.current);
    comboTimerRef.current = window.setTimeout(() => setCombo(0), 2200);
  }, []);

  const pushRecordedToken = useCallback(
    (token: string | undefined) => {
      if (!recording || !token || !stage) return;
      setRecordedTokens((prev) => {
        const next = [...prev, token];
        const generated = formatRecordedCode(next, language);
        setDrafts((d) => ({ ...d, [stage.id]: { ...(d[stage.id] ?? {}), [language]: generated } }));
        return next;
      });
    },
    [recording, stage, language],
  );

  // Execute one instant manual move or action
  const performManual = useCallback(
    (cmd: { type: "move"; dir: Direction } | { type: "act"; kind: "smart" | "harvest" | "water" | "clear" | "mark" }) => {
      if (!activeStage) return;
      // Exit replay seamlessly back to interactive play when the player grabs controls
      const base = mode === "replay" ? cloneWorld(activeStage.initialState) : manualWorldRef.current ?? cloneWorld(activeStage.initialState);
      if (mode === "replay") {
        setMode("play");
        setPlaying(false);
        setWatchingReplay(null);
        setWatchingDailyReplay(null);
      }
      const prevX = base.actor.x;
      const prevY = base.actor.y;
      const out =
        cmd.type === "move"
          ? stepManualMove(base, cmd.dir)
          : stepManualAction(base, cmd.kind, {
              noDupWarn: activeStage.id === "stage-5-frequency-mark",
              collectionBonus: activeStage.id === "stage-6-festival-2d" || activeStage.id === "stage-10-giant-cluster" ? { types: [1, 2, 3, 4, 5], bonus: 60 } : undefined,
            });

      setManualWorld(out.world);
      manualWorldRef.current = out.world;
      setManualExpr(out.expr);

      if (out.changed) {
        setHopKey((k) => k + 1);
        pushRecordedToken(out.codeToken);
        if (out.action === "move") {
          spawnDust(prevX, prevY);
          playStudioSfx("step", soundOn);
        } else if (out.action === "harvest") {
          const sp = out.harvestedVariant ? theme.species[out.harvestedVariant] : undefined;
          if (out.isDuplicate && activeStage.id === "stage-5-frequency-mark") {
            setManualDupCount((n) => n + 1);
            setCombo(0);
            setShakeKey((k) => k + 1);
            spawnFx({ kind: "warn", x: out.world.actor.x, y: out.world.actor.y, text: out.fxText });
            flashSpeech("Trùng loại rồi!", "warn", 1400);
            playStudioSfx("warn", soundOn);
          } else {
            const nextCombo = combo + 1;
            bumpCombo();
            setManualSpeech(null);
            setShakeKey((k) => k + 1);
            spawnBurst(out.world.actor.x, out.world.actor.y, sp?.chipColor ?? "#fbbf24");
            spawnFly(out.world.actor.x, out.world.actor.y, sp?.sprite);
            spawnFx({ kind: "sparkle", x: out.world.actor.x, y: out.world.actor.y, text: out.fxText });
            playStudioSfx("harvest", soundOn, nextCombo - 1);
            if (out.bonusTriggered) {
              spawnFx({ kind: "confetti", x: out.world.actor.x, y: out.world.actor.y, text: `Đủ bộ +${out.bonusTriggered}!` });
              flashSpeech(`Đủ 5 loại! +${out.bonusTriggered}đ!`, "happy", 2600);
              playStudioSfx("bonus", soundOn);
              if (resolvedPerf === "rich") void confetti({ particleCount: 55, spread: 70, origin: { y: 0.6 } });
            }
          }
        } else if (out.action === "water") {
          bumpCombo();
          spawnBurst(out.world.actor.x, out.world.actor.y, "#38bdf8");
          spawnFx({ kind: "splash", x: out.world.actor.x, y: out.world.actor.y, text: out.fxText });
          playStudioSfx("water", soundOn);
        } else if (out.action === "clear") {
          bumpCombo();
          spawnBurst(out.world.actor.x, out.world.actor.y, "#84cc16");
          spawnFx({ kind: "pop", x: out.world.actor.x, y: out.world.actor.y, text: out.fxText });
          playStudioSfx("clear", soundOn);
        } else if (out.action === "mark") {
          spawnBurst(out.world.actor.x, out.world.actor.y, "#facc15");
          spawnFx({ kind: "pop", x: out.world.actor.x, y: out.world.actor.y, text: out.fxText });
          playStudioSfx("mark", soundOn);
        }
      } else if (out.bumped) {
        setCombo(0);
        setShakeKey((k) => k + 1);
        spawnFx({ kind: "warn", x: out.world.actor.x, y: out.world.actor.y, text: out.fxText });
        playStudioSfx("warn", soundOn);
      } else if (out.fxText) {
        spawnFx({ kind: "pop", x: out.world.actor.x, y: out.world.actor.y, text: out.fxText });
      }
    },
    [activeStage, mode, soundOn, combo, theme.species, resolvedPerf, bumpCombo, spawnBurst, spawnDust, spawnFly, spawnFx, flashSpeech, pushRecordedToken],
  );

  // Drain BFS click-to-walk queue step by step
  const pumpWalkQueue = useCallback(() => {
    const next = walkQueueRef.current.shift();
    if (!next) {
      walkTimerRef.current = null;
      return;
    }
    if (next.type === "move") performManual({ type: "move", dir: next.dir });
    else performManual({ type: "act", kind: "smart" });
    if (walkQueueRef.current.length > 0) {
      walkTimerRef.current = window.setTimeout(pumpWalkQueue, 125);
    } else {
      walkTimerRef.current = null;
    }
  }, [performManual]);

  const handleTileClick = useCallback(
    (tx: number, ty: number) => {
      if (!activeStage) return;
      clearWalkQueue();
      const base = mode === "replay" ? cloneWorld(activeStage.initialState) : manualWorldRef.current ?? activeStage.initialState;
      if (mode === "replay") {
        setMode("play");
        setPlaying(false);
        setWatchingReplay(null);
        setWatchingDailyReplay(null);
        setManualWorld(base);
        manualWorldRef.current = base;
      }
      if (base.actor.x === tx && base.actor.y === ty) {
        performManual({ type: "act", kind: "smart" });
        return;
      }
      const path = findGridPath(base, tx, ty);
      if (!path) {
        setShakeKey((k) => k + 1);
        spawnFx({ kind: "warn", x: tx, y: ty, text: "Không tới được!" });
        playStudioSfx("warn", soundOn);
        return;
      }
      const q: Array<{ type: "move"; dir: Direction } | { type: "smart" }> = path.map((dir) => ({ type: "move", dir }));
      const targetEntity = base.cells[ty][tx].entity;
      if (targetEntity && (targetEntity.kind === "crop" || targetEntity.kind === "weed")) {
        q.push({ type: "smart" });
      }
      walkQueueRef.current = q;
      pumpWalkQueue();
    },
    [activeStage, mode, clearWalkQueue, performManual, pumpWalkQueue, spawnFx, soundOn],
  );

  // Right-click any tile toggles a quick flag (and records mark if recording)
  const handleTileRightClick = useCallback(
    (tx: number, ty: number) => {
      if (!stage || mode !== "play" || !manualWorldRef.current) return;
      const next = cloneWorld(manualWorldRef.current);
      if (!next.cells[ty]?.[tx]) return;
      next.cells[ty][tx].tag = next.cells[ty][tx].tag === "gold" ? "" : "gold";
      setManualWorld(next);
      manualWorldRef.current = next;
      spawnBurst(tx, ty, "#facc15");
      playStudioSfx("mark", soundOn);
      if (next.cells[ty][tx].tag) pushRecordedToken(`mark(${tx}, ${ty}, "gold")`);
    },
    [stage, mode, spawnBurst, soundOn, pushRecordedToken],
  );

  // Stage 4 interactive drag-to-select range [L..R] (live prefix-sum tactile discovery!)
  const handleRangeDragChange = useCallback(
    (range: [number, number] | null, row: number) => {
      if (!stage || !range) {
        setManualHighlight(null);
        return;
      }
      const [lo, hi] = range;
      const cells: Array<[number, number]> = [];
      let sum = 0;
      for (let cx = lo; cx <= hi; cx++) {
        cells.push([cx, row]);
        sum += stage.initialState.cells[row]?.[cx]?.entity?.value ?? 0;
      }
      const isK = hi - lo + 1 === stage.initialState.paramK;
      setManualHighlight({
        cells,
        color: isK ? "gold" : "sky",
        label: `[${lo}..${hi}] = ${sum}`,
      });
      playStudioSfx("select", soundOn);
    },
    [stage, soundOn],
  );

  const handleRangeDragEnd = useCallback(
    (range: [number, number], row: number) => {
      if (!stage || stage.id !== "stage-4-prefix-sum") return;
      const [lo, hi] = range;
      let sum = 0;
      for (let cx = lo; cx <= hi; cx++) sum += stage.initialState.cells[row]?.[cx]?.entity?.value ?? 0;
      // Auto-stamp matching order ticket!
      const matching = stage.initialState.queries.find((q) => q.l === lo && q.r === hi);
      if (matching && solvedOrders[matching.id] === undefined) {
        setSolvedOrders((prev) => ({ ...prev, [matching.id]: sum }));
        spawnBurst(Math.round((lo + hi) / 2), row, "#34d399");
        flashSpeech(`Đơn [${lo}..${hi}] = ${sum}!`, "happy", 1800);
        playStudioSfx("harvest", soundOn, Object.keys(solvedOrders).length + 1);
      }
      // Check if it's the optimal K-length window
      const k = stage.initialState.paramK;
      if (hi - lo + 1 === k) {
        let bestS = -Infinity;
        let bestL = 0;
        const vals = stage.initialState.cells[0].map((c) => c.entity?.value ?? 0);
        for (let l = 0; l + k <= vals.length; l++) {
          let s = 0;
          for (let j = l; j < l + k; j++) s += vals[j];
          if (s > bestS) { bestS = s; bestL = l; }
        }
        if (lo === bestL && !bestRangeSolved) {
          setBestRangeSolved(true);
          spawnBurst(bestL + Math.floor(k / 2), row, "#fbbf24");
          flashSpeech(`Đoạn vàng [${lo}..${hi}] = ${sum}!`, "happy", 2400);
          playStudioSfx("bonus", soundOn);
          if (resolvedPerf === "rich") void confetti({ particleCount: 45, spread: 60, origin: { y: 0.6 } });
        }
      }
    },
    [stage, solvedOrders, bestRangeSolved, soundOn, resolvedPerf, spawnBurst, flashSpeech],
  );

  // Global keyboard controls (WASD / Arrows / Space / E / F) when focus is NOT in Monaco/input
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select" || target?.isContentEditable || target?.closest?.(".monaco-editor")) {
        return;
      }
      if (e.key === "Escape") {
        if (anyOverlayRef.current) {
          setHelpOpen(false);
          setLeaderboardOpen(false);
          setVictoryBanner(null);
          setUpgradeOpen(false);
          setVillageOpen(false);
          setMarketOpen(false);
          setMachinesOpen(false);
          setQuestPickerOpen(false);
          setDailyQuestsOpen(false);
          setBestiaryOpen(false);
          setAscensionOpen(false);
          setActiveNpcId(null);
          setWeatherOpen(false);
          setFestivalOpen(false);
          setDailyModalOpen(false);
          setInspectedTile(null);
        } else {
          setInspectedTile(null);
          setCodeOpen(false);
        }
        return;
      }
      // On the Free Island 2D world view, IslandWorld2D handles smooth WASD & E/Space
      if (workspaceMode === "island" && viewDim === "world") {
        return;
      }
      const key = e.key.toLowerCase();
      if (key === "arrowright" || key === "d") { e.preventDefault(); clearWalkQueue(); performManual({ type: "move", dir: "E" }); }
      else if (key === "arrowleft" || key === "a") { e.preventDefault(); clearWalkQueue(); performManual({ type: "move", dir: "W" }); }
      else if (key === "arrowup" || key === "w") { e.preventDefault(); clearWalkQueue(); performManual({ type: "move", dir: "N" }); }
      else if (key === "arrowdown" || key === "s") { e.preventDefault(); clearWalkQueue(); performManual({ type: "move", dir: "S" }); }
      else if (e.key === " " || key === "e") { e.preventDefault(); clearWalkQueue(); performManual({ type: "act", kind: "smart" }); }
      else if (key === "f") { e.preventDefault(); clearWalkQueue(); performManual({ type: "act", kind: "mark" }); }
      else if (key === "r" && !e.ctrlKey && !e.metaKey && activeStage) { e.preventDefault(); resetManualForStage(activeStage); }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [performManual, clearWalkQueue, resetManualForStage, activeStage, workspaceMode, viewDim]);

  // Replay playback frame computation (supports Campaign Stage & Daily Challenge Arena)
  const activeWatching = workspaceMode === "daily" ? watchingDailyReplay : watchingReplay;
  const activeRunRes = workspaceMode === "daily" ? dailyRunResult : runResult;
  const activeInitial: WorldState | null = activeWatching?.initialState ?? activeRunRes?.initialState ?? activeStage?.initialState ?? null;
  const activeEvents: ReplayEvent[] = activeWatching?.events ?? activeRunRes?.events ?? [];
  const beats = useMemo(() => groupBeats(activeEvents), [activeEvents]);
  const replayFrame = useMemo(() => {
    if (!activeInitial || mode !== "replay") return null;
    return buildFrameAtBeat(activeInitial, beats, beatIndex);
  }, [activeInitial, beats, beatIndex, mode]);

  const triggerBeatEffects = useCallback(
    (beat: ReplayEvent[], prevWorld: WorldState | null, activeSpeed: number = speed) => {
      let didMove = false;
      for (const ev of beat) {
        if (ev.type === "move") {
          didMove = true;
          if (prevWorld && activeSpeed <= 2) spawnDust(prevWorld.actor.x, prevWorld.actor.y);
          playStudioSfx("step", soundOn && activeSpeed <= 2);
        } else if (ev.type === "bump") {
          setShakeKey((k) => k + 1);
          playStudioSfx("warn", soundOn);
        } else if (ev.type === "act") {
          didMove = true;
          if (ev.kind === "harvest") {
            const oldEnt = prevWorld?.cells[ev.y]?.[ev.x]?.entity;
            const sp = oldEnt?.variant ? theme.species[oldEnt.variant] : undefined;
            if (activeSpeed <= 4) {
              spawnBurst(ev.x, ev.y, sp?.chipColor ?? "#fbbf24");
              spawnFly(ev.x, ev.y, sp?.sprite);
              setShakeKey((k) => k + 1);
            }
            bumpCombo();
            playStudioSfx("harvest", soundOn && activeSpeed <= 4, combo);
          } else if (ev.kind === "water") {
            if (activeSpeed <= 4) spawnBurst(ev.x, ev.y, "#38bdf8");
            playStudioSfx("water", soundOn && activeSpeed <= 4);
          } else if (ev.kind === "clear") {
            if (activeSpeed <= 4) spawnBurst(ev.x, ev.y, "#84cc16");
            playStudioSfx("clear", soundOn && activeSpeed <= 4);
          } else if (ev.kind === "plant") {
            if (activeSpeed <= 4) spawnBurst(ev.x, ev.y, "#22c55e");
            playStudioSfx("planter", soundOn && activeSpeed <= 4);
          } else if (ev.kind === "sprinkler") {
            const spLv = island?.machineLevels?.sprinkler ?? 2;
            const radius = spLv >= 3 ? 1.55 : spLv === 2 ? 1.15 : 0.7;
            if (activeSpeed <= 4) {
              spawnBurst(ev.x, ev.y, "#38bdf8");
              spawnAoeWave("sprinkler", ev.x, ev.y, radius);
            }
            playStudioSfx("sprinkler", soundOn && activeSpeed <= 4);
          } else if (ev.kind === "planter") {
            const plLv = island?.machineLevels?.planter ?? 2;
            if (activeSpeed <= 4) {
              spawnBurst(ev.x, ev.y, "#22c55e");
              spawnAoeWave("planter", ev.x, ev.y, plLv >= 3 ? 1.15 : 0.85);
            }
            playStudioSfx("planter", soundOn && activeSpeed <= 4);
          } else if (ev.kind === "harvester") {
            const hvLv = island?.machineLevels?.harvester ?? 2;
            const oldEnt = prevWorld?.cells[ev.y]?.[ev.x]?.entity;
            const sp = oldEnt?.variant ? theme.species[oldEnt.variant] : undefined;
            if (activeSpeed <= 4) {
              spawnBurst(ev.x, ev.y, sp?.chipColor ?? "#fbbf24");
              spawnFly(ev.x, ev.y, sp?.sprite);
              setShakeKey((k) => k + 1);
              spawnAoeWave("harvester", ev.x, ev.y, hvLv >= 3 ? 1.2 : 0.9);
            }
            bumpCombo();
            playStudioSfx("harvester", soundOn && activeSpeed <= 4);
          } else if (ev.kind === "mill") {
            if (activeSpeed <= 4) {
              spawnBurst(ev.x, ev.y, "#c084fc");
              spawnAoeWave("mill", ev.x, ev.y, 1.15);
            }
            playStudioSfx("mill", soundOn && activeSpeed <= 4);
          } else if (ev.kind === "fertilize") {
            if (activeSpeed <= 4) {
              spawnBurst(ev.x, ev.y, "#facc15");
              spawnAoeWave("fertilize", ev.x, ev.y, 0.95);
            }
            playStudioSfx("fertilize", soundOn && activeSpeed <= 4);
          }
        } else if (ev.type === "say") {
          flashSpeech(ev.text, ev.tone, 2000);
        } else if (ev.type === "mark") {
          if (activeSpeed <= 4) spawnBurst(ev.x, ev.y, "#facc15");
          playStudioSfx("mark", soundOn && activeSpeed <= 4);
        } else if (ev.type === "fx") {
          if (ev.kind === "confetti") playStudioSfx("bonus", soundOn);
          else if (ev.kind === "warn") playStudioSfx("warn", soundOn);
          spawnFx({ kind: ev.kind, x: ev.x, y: ev.y, text: ev.text });
        }
      }
      if (didMove) setHopKey((k) => k + 1);
    },
    [soundOn, speed, combo, island?.machineLevels, theme.species, bumpCombo, spawnBurst, spawnDust, spawnFly, spawnFx, spawnAoeWave, flashSpeech],
  );

  useEffect(() => {
    if (mode !== "replay" || !playing || !tabVisible) return;
    if (beatIndex >= beats.length) {
      setPlaying(false);
      return;
    }
    const timer = window.setTimeout(() => {
      const prevW = activeInitial ? buildFrameAtBeat(activeInitial, beats, beatIndex).world : null;
      const next = beatIndex + 1;
      setBeatIndex(next);
      if (beats[next - 1]) triggerBeatEffects(beats[next - 1], prevW);
      if (next >= beats.length) {
        setPlaying(false);
        if (activeRunRes?.passed && !activeWatching) {
          const rw = activeRunRes.reward as { xp?: number; tokens?: number; coins?: number; festivalPoints?: number } | undefined;
          setVictoryBanner({
            stars: activeRunRes.stars,
            score: activeRunRes.score,
            xp: rw?.xp ?? 0,
            tokens: rw?.tokens ?? 0,
            coins: rw?.coins ?? 0,
            festivalPoints: rw?.festivalPoints ?? 0,
            isOfficial: activeRunRes.mode === "submit",
            isDaily: workspaceMode === "daily",
          });
        }
      }
    }, BEAT_MS[speed]);
    return () => window.clearTimeout(timer);
  }, [mode, playing, tabVisible, beatIndex, beats, speed, activeInitial, activeRunRes, activeWatching, workspaceMode, triggerBeatEffects]);

  // Debounced draft save
  const scheduleDraftSave = useCallback(
    (stId: string, lang: StudioLanguage, code: string) => {
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
      setSaveState("saving");
      saveTimerRef.current = window.setTimeout(() => {
        void api
          .put(`/projects/${projectId}/stages/${stId}/draft`, { language: lang, code })
          .then(() => setSaveState("saved"))
          .catch(() => setSaveState("idle"));
      }, 1500);
    },
    [projectId],
  );

  useEffect(() => {
    return () => {
      clearWalkQueue();
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
      if (scriptsSaveTimerRef.current) window.clearTimeout(scriptsSaveTimerRef.current);
      if (comboTimerRef.current) window.clearTimeout(comboTimerRef.current);
      if (speechTimerRef.current) window.clearTimeout(speechTimerRef.current);
      if (islandToastTimerRef.current) window.clearTimeout(islandToastTimerRef.current);
    };
  }, [clearWalkQueue]);

  // Free Island looping Bot replay playback
  const islandBeats = useMemo(() => (islandReplay ? groupBeats(islandReplay.events) : []), [islandReplay]);
  const islandFrame = useMemo(() => {
    if (!islandReplay || islandBeats.length === 0) return null;
    return buildFrameAtBeat(islandReplay.initialState, islandBeats, Math.min(islandBeatIdx, islandBeats.length));
  }, [islandReplay, islandBeats, islandBeatIdx]);

  useEffect(() => {
    if (workspaceMode !== "island" || !tabVisible || !islandReplay || !islandPlaying || islandBeats.length === 0) return;
    if (islandBeatIdx >= islandBeats.length) {
      if (islandReplay.looping) {
        const pauseTimer = window.setTimeout(() => setIslandBeatIdx(0), 1500);
        return () => window.clearTimeout(pauseTimer);
      }
      // Pause cleanly at the final frame so the student can scrub/inspect or click Xong
      setIslandPlaying(false);
      return;
    }
    const ms = Math.max(45, Math.round((island?.stats.beatMs ?? 240) / islandReplaySpeed));
    const timer = window.setTimeout(() => {
      const prevW = buildFrameAtBeat(islandReplay.initialState, islandBeats, islandBeatIdx).world;
      const next = islandBeatIdx + 1;
      setIslandBeatIdx(next);
      const beat = islandBeats[next - 1];
      if (beat) {
        triggerBeatEffects(beat, prevW, islandReplaySpeed);
      }
    }, ms);
    return () => window.clearTimeout(timer);
  }, [workspaceMode, tabVisible, islandReplay, islandPlaying, islandBeats, islandBeatIdx, island?.stats.beatMs, islandReplaySpeed, triggerBeatEffects]);

  const persistScriptSlots = useCallback(
    (nextSlots: IslandScriptSlot[]) => {
      setSaveState("saving");
      void api
        .put<IslandBundle & { ok: boolean; scripts: IslandScriptSlot[] }>(`/projects/${projectId}/island/scripts`, {
          slots: nextSlots.slice(0, 3),
        })
        .then((r) => {
          if (r.data?.island) setIslandBundle(r.data);
          setSaveState("saved");
        })
        .catch(() => setSaveState("idle"));
    },
    [projectId, setIslandBundle],
  );

  const scheduleScriptsSave = useCallback(
    (nextSlots: IslandScriptSlot[]) => {
      if (scriptsSaveTimerRef.current) window.clearTimeout(scriptsSaveTimerRef.current);
      setSaveState("saving");
      scriptsSaveTimerRef.current = window.setTimeout(() => {
        persistScriptSlots(nextSlots);
      }, 1500);
    },
    [persistScriptSlots],
  );

  const insertTextAtCursor = useCallback((text: string) => {
    const apply = () => {
      const ed = editorRef.current;
      if (!ed) return;
      const sel = ed.getSelection();
      if (sel) {
        ed.executeEdits("insert", [{ range: sel, text, forceMoveMarkers: true }]);
        ed.focus();
      }
    };
    if (!codeOpen) setCodeOpen(true);
    if (drawerTab !== "code") {
      setDrawerTab("code");
      window.setTimeout(apply, 60);
    } else {
      apply();
    }
  }, [codeOpen, drawerTab]);

  const scheduleIslandDraftSave = useCallback(
    (lang: StudioLanguage, code: string) => {
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
      setSaveState("saving");
      saveTimerRef.current = window.setTimeout(() => {
        void api
          .put(`/projects/${projectId}/island/draft`, { language: lang, code })
          .then(() => setSaveState("saved"))
          .catch(() => setSaveState("idle"));
      }, 1500);
    },
    [projectId],
  );

  const islandDeployMut = useMutation({
    mutationFn: ({ lang, code, deployMode }: { lang: StudioLanguage; code: string; deployMode: "test" | "deploy" }) =>
      api
        .post<IslandDeployResponse>(`/projects/${projectId}/island/deploy`, {
          language: lang,
          code,
          mode: deployMode,
          useFertilizer: useFertilizer && (island?.consumables.fertilizer ?? 0) > 0,
          useBoost: useBoost && (island?.consumables.boostCells ?? 0) > 0,
        })
        .then((r) => r.data),
    onSuccess: (res) => {
      setIslandRunResult(res.run);
      setIslandBundle(res);
      const acts = res.actions;
      setLastIslandShift({
        mode: res.mode,
        coinsEarned: res.coinsEarned ?? 0,
        coinsSpent: res.coinsSpent ?? 0,
        actions: acts ?? { harvested: 0, watered: 0, cleared: 0, planted: 0 },
        milledBatches: res.milledBatches ?? acts?.milled ?? 0,
        clusterCombos: res.clusterCombos ?? 0,
        isNewBest: Boolean(res.isNewBest),
      });
      if (res.mode === "deploy") {
        void qc.invalidateQueries({ queryKey: ["project-festival-event", projectId] });
      }
      const totalActs = acts
        ? acts.harvested + acts.watered + acts.cleared + acts.planted + (acts.milled ?? 0) + (acts.fertilized ?? 0)
        : 0;
      if (res.mode === "deploy" && (res.coinsEarned > 0 || totalActs > 0)) {
        setUseFertilizer(false);
        setUseBoost(false);
      }
      if (res.run.events.length > 0) {
        setInspectedTile(null);
        setIslandReplay({
          initialState: res.run.initialState,
          events: res.run.events,
          looping: false,
        });
        setIslandBeatIdx(0);
        setIslandPlaying(true);
      }
      if (res.run.error || res.warning) {
        setDrawerTab("result");
      }
      if (res.mode === "deploy" && totalActs > 0) {
        if (res.coinsEarned > 0) {
          playStudioSfx("bonus", soundOn);
          if (resolvedPerf === "rich") void confetti({ particleCount: 55, spread: 70, origin: { y: 0.62 } });
        } else {
          playStudioSfx("water", soundOn);
        }
        const actParts: string[] = [];
        if (acts?.harvested) actParts.push(`Hái ${acts.harvested}`);
        if (acts?.planted) actParts.push(`Gieo ${acts.planted}`);
        if (acts?.watered) actParts.push(`Tưới ${acts.watered}`);
        if (acts?.cleared) actParts.push(`Nhổ ${acts.cleared}`);
        const extras: string[] = [...actParts];
        if (res.newBestiary && res.newBestiary.length > 0) extras.push(`+${res.newBestiary.length} ô Sổ Tay!`);
        if (res.completedQuests && res.completedQuests.length > 0) extras.push(`Xong ${res.completedQuests.length} nhiệm vụ!`);
        const spent = res.coinsSpent ?? 0;
        const xuSummary =
          res.coinsEarned > 0 && spent > 0
            ? `+${res.coinsEarned} / -${spent} Xu`
            : res.coinsEarned > 0
              ? `+${res.coinsEarned} Xu`
              : spent > 0
                ? `-${spent} Xu`
                : "Xong ca!";
        showIslandToast(
          `${xuSummary}${extras.length ? ` · ${extras.join(" · ")}` : ""}`,
          "ok",
          4200,
        );
        if (window.innerWidth < 1024 && !res.warning) setCodeOpen(false);
      } else if (res.mode === "test" && !res.run.error) {
        showIslandToast(`Chạy thử: ${res.run.score} điểm (0 Xu — bấm Cử làm để áp dụng lên ruộng thật!)`, "ok", 2800);
      } else if (res.warning) {
        showIslandToast(res.warning, "warn", 3600);
      }
    },
    onError: (err: unknown) => {
      const msg = (err as { response?: { data?: { error?: string } } })?.response?.data?.error || "Không triển khai được Bot lúc này.";
      showIslandToast(msg, "warn", 3200);
    },
  });

  const islandTileMut = useMutation({
    mutationFn: ({
      x,
      y,
      action,
      variant,
    }: {
      x: number;
      y: number;
      action: "auto" | "plant" | "water" | "harvest" | "clear" | "fertilize";
      variant: number;
    }) =>
      api
        .post<IslandTileActionResponse>(`/projects/${projectId}/island/tile-action`, { x, y, action, variant })
        .then((r) => ({ res: r.data, x, y })),
    onSuccess: ({ res, x, y }) => {
      setIslandBundle(res);
      if (res.action === "harvest") {
        const sp = res.variant ? theme.species[res.variant] : undefined;
        setHopKey((k) => k + 1);
        spawnBurst(x, y, sp?.chipColor ?? "#fbbf24");
        spawnFx({ kind: "sparkle", x, y, text: `+${res.coinsEarned ?? 0} Xu` });
        playStudioSfx("harvest", soundOn, handPickRef.current % 6);
        handPickRef.current += 1;
        if (handPickRef.current === 3 && !island?.deployed.active) {
          flashSpeech("Hái tay 50% Xu! Code Bot để thu hoạch trọn 100%!", "info", 3200);
        }
      } else if (res.action === "water") {
        spawnBurst(x, y, "#38bdf8");
        spawnFx({
          kind: "splash",
          x,
          y,
          text: res.wasFrozen ? "Rã đông +2 Xu" : "💧 ×2 tốc độ!",
        });
        playStudioSfx("water", soundOn);
      } else if (res.action === "plant") {
        spawnBurst(x, y, "#22c55e");
        spawnFx({
          kind: "pop",
          x,
          y,
          text: (res.coinsSpent ?? 0) > 0 ? `-${res.coinsSpent} Xu` : "Đã gieo!",
        });
        playStudioSfx("planter", soundOn);
      } else if (res.action === "clear") {
        spawnBurst(x, y, "#84cc16");
        spawnFx({ kind: "pop", x, y, text: "Sạch cỏ +3 Xu" });
        playStudioSfx("clear", soundOn);
      } else if (res.action === "fertilize") {
        spawnBurst(x, y, "#facc15");
        spawnAoeWave("fertilize", x, y, 0.95);
        spawnFx({ kind: "sparkle", x, y, text: "✨ Đã bón phân!" });
        playStudioSfx("fertilize", soundOn);
        showIslandToast("Đã bón 1 túi Phân bón — tăng tỷ lệ đột biến hiếm!", "ok", 2600);
      } else if (res.action === "noop") {
        setInspectedTile({ x, y });
        if (res.message) {
          const remText = res.remainingSec && res.remainingSec > 0 ? ` (${formatCountdown(res.remainingSec)})` : "";
          flashSpeech(`${res.message}${remText}`, "info", 2200);
        }
      }
    },
    onError: (err: unknown) => {
      const msg = (err as { response?: { data?: { error?: string } } })?.response?.data?.error || "Không thao tác được trên ô này.";
      showIslandToast(msg, "warn", 2600);
    },
  });

  const islandUpgradeMut = useMutation({
    mutationFn: (payload: { kind: "plot" | "energy" | "seed" | "botSpeed" | "decor"; decorId?: DecorId }) => {
      setUpgradePendingKey(payload.kind === "decor" ? `decor:${payload.decorId}` : payload.kind);
      setUpgradeError(null);
      return api.post<IslandBundle>(`/projects/${projectId}/island/upgrade`, payload).then((r) => ({ res: r.data, payload }));
    },
    onSuccess: ({ res, payload }) => {
      setUpgradePendingKey(null);
      setIslandBundle(res);
      playStudioSfx("win", soundOn);
      if (resolvedPerf === "rich") void confetti({ particleCount: 55, spread: 70, origin: { y: 0.55 } });
      if (payload.kind === "plot") {
        setIslandReplay(null);
        showIslandToast("Đất mới đã mở! Cây cũ vẫn giữ nguyên, gieo thêm nhé!", "ok", 3800);
      } else if (payload.kind === "decor") {
        showIslandToast("Đã đặt đồ trang trí mới lên đảo!", "ok", 2600);
      } else {
        showIslandToast("Nâng cấp thành công!", "ok", 2200);
      }
    },
    onError: (err: unknown) => {
      setUpgradePendingKey(null);
      const msg = (err as { response?: { data?: { error?: string } } })?.response?.data?.error || "Không nâng cấp được.";
      setUpgradeError(msg);
    },
  });

  const handleIslandTileClick = useCallback(
    (tx: number, ty: number) => {
      if (!island || islandTileMut.isPending) return;
      if (islandReplay) {
        setIslandReplay(null);
        setIslandPlaying(false);
      }
      const cell = island.previewFarm.cells[ty]?.[tx];
      if (!cell || cell.entity?.kind === "rock" || cell.terrain === "path") return;
      islandTileMut.mutate({ x: tx, y: ty, action: "auto", variant: selectedSeedVariant });
    },
    [island, islandReplay, islandTileMut, selectedSeedVariant],
  );

  const handleIslandTileRightClick = useCallback(
    (tx: number, ty: number) => {
      if (!island) return;
      if (tx < 0 || ty < 0 || ty >= island.previewFarm.height || tx >= island.previewFarm.width) return;
      setInspectedTile({ x: tx, y: ty });
      playStudioSfx("select", soundOn);
    },
    [island, soundOn],
  );

  const handleOpenIslandReplay = useCallback(() => {
    const src =
      islandRunResult && islandRunResult.events.length > 0
        ? { initialState: islandRunResult.initialState, events: islandRunResult.events }
        : island?.deployedReplay && island.deployedReplay.events.length > 0
          ? island.deployedReplay
          : null;
    if (!src) return;
    setInspectedTile(null);
    setIslandReplay({ initialState: src.initialState, events: src.events, looping: false });
    setIslandBeatIdx(0);
    setIslandPlaying(true);
    playStudioSfx("select", soundOn);
  }, [islandRunResult, island?.deployedReplay, soundOn]);

  const handleVisitStart = useCallback(
    async (targetUserId: string) => {
      if (visitBusy) return;
      setVisitBusy(true);
      try {
        const res = await api
          .get<VisitedIslandData>(`/projects/${projectId}/island/visit/${targetUserId}`)
          .then((r) => r.data);
        setVillageOpen(false);
        setCodeOpen(false);
        setIslandReplay(null);
        setIslandPlaying(false);
        setInspectedTile(null);
        setWorkspaceMode("island");
        setVisiting(res);
        serverOffsetRef.current = res.serverNowMs - Date.now();
        setFarmClockMs(res.serverNowMs);
        playStudioSfx("select", soundOn);
      } catch (err: unknown) {
        const msg = (err as { response?: { data?: { error?: string } } })?.response?.data?.error || "Không mở được vườn bạn bè.";
        showIslandToast(msg, "warn", 3000);
      } finally {
        setVisitBusy(false);
      }
    },
    [projectId, visitBusy, soundOn, showIslandToast],
  );

  const handleVisitTileClick = useCallback(
    async (tx: number, ty: number) => {
      if (!visiting || visitBusy) return;
      const cell = visiting.previewFarm.cells[ty]?.[tx];
      if (!cell || cell.entity?.kind !== "crop") return;
      setVisitBusy(true);
      try {
        const res = await api
          .post<IslandBundle & { target: VisitedIslandData; coinsEarned: number }>(
            `/projects/${projectId}/island/visit/${visiting.owner.userId}/water`,
            { x: tx, y: ty },
          )
          .then((r) => r.data);
        setIslandBundle(res);
        setVisiting(res.target);
        serverOffsetRef.current = res.target.serverNowMs - Date.now();
        setFarmClockMs(res.target.serverNowMs);
        spawnBurst(tx, ty, "#38bdf8");
        spawnFx({ kind: "splash", x: tx, y: ty, text: `💧×2 · +${res.coinsEarned} Xu` });
        playStudioSfx("water", soundOn);
        showIslandToast(`Đã tưới phụ vườn ${res.target.owner.displayName}! +${res.coinsEarned} Xu`, "ok", 2800);
      } catch (err: unknown) {
        const msg = (err as { response?: { data?: { error?: string } } })?.response?.data?.error || "Chưa tưới phụ được ô này.";
        showIslandToast(msg, "warn", 2600);
      } finally {
        setVisitBusy(false);
      }
    },
    [visiting, visitBusy, projectId, setIslandBundle, spawnBurst, spawnFx, soundOn, showIslandToast],
  );

  // Chặng 2A–2C meta actions (Offline Shift, Quests, Shield, Ascension, NPC, Bestiary, Weather)
  const runMetaAction = useCallback(
    async (key: string, fn: () => Promise<void>) => {
      if (metaBusyKey) return;
      setMetaBusyKey(key);
      try { await fn(); }
      catch (err: unknown) {
        const msg = (err as { response?: { data?: { error?: string } } })?.response?.data?.error || "Thao tác chưa thực hiện được.";
        showIslandToast(msg, "warn", 3200);
      } finally {
        setMetaBusyKey(null);
      }
    },
    [metaBusyKey, showIslandToast],
  );

  const handleClaimOffline = () =>
    void runMetaAction("offline", async () => {
      const res = await api.post<IslandBundle & { coinsEarned: number }>(`/projects/${projectId}/island/claim-offline`, {}).then((r) => r.data);
      setIslandBundle(res);
      playStudioSfx("bonus", soundOn);
      showIslandToast(`Đã thu +${res.coinsEarned} Xu khi vắng mặt!`, "ok", 3200);
    });

  const handleClaimQuest = (questId: string) =>
    void runMetaAction(questId, async () => {
      const res = await api
        .post<IslandBundle & { coinsAwarded: number; tokensAwarded: number; bonusFertilizer: number }>(
          `/projects/${projectId}/island/quests/${questId}/claim`,
          {},
        )
        .then((r) => r.data);
      setIslandBundle(res);
      playStudioSfx("win", soundOn);
      if (resolvedPerf === "rich") void confetti({ particleCount: 45, spread: 60, origin: { y: 0.6 } });
      const parts = [
        res.coinsAwarded > 0 ? `+${res.coinsAwarded} Xu` : "",
        res.tokensAwarded > 0 ? `+${res.tokensAwarded} Token` : "",
        res.bonusFertilizer > 0 ? `+${res.bonusFertilizer} Phân Bón` : "",
      ].filter(Boolean);
      showIslandToast(`Nhận thưởng: ${parts.join(" · ")}`, "ok", 3400);
      void qc.invalidateQueries({ queryKey: ["token-balance"] });
    });

  const handleClaimMasteryMilestone = (milestoneId: string) =>
    void runMetaAction(milestoneId, async () => {
      const res = await api
        .post<IslandBundle & { ok: boolean; coinsAwarded: number; tokensAwarded: number }>(
          `/projects/${projectId}/island/milestones/${milestoneId}/claim`,
          {},
        )
        .then((r) => r.data);
      setIslandBundle(res);
      playStudioSfx("win", soundOn);
      if (resolvedPerf === "rich") void confetti({ particleCount: 55, spread: 70, origin: { y: 0.6 } });
      const parts = [
        res.coinsAwarded > 0 ? `+${res.coinsAwarded} Xu` : "",
        res.tokensAwarded > 0 ? `+${res.tokensAwarded} Token` : "",
      ].filter(Boolean);
      showIslandToast(`Nhận Kỷ Lục Đảo: ${parts.join(" · ") || "Thành công!"}`, "ok", 3400);
      void qc.invalidateQueries({ queryKey: ["token-balance"] });
    });

  const handleBuyShield = () =>
    void runMetaAction("shield", async () => {
      const res = await api.post<IslandBundle>(`/projects/${projectId}/island/buy-shield`, {}).then((r) => r.data);
      setIslandBundle(res);
      playStudioSfx("mark", soundOn);
      showIslandToast("Đã mua +1 Khiên giữ chuỗi!", "ok", 2600);
    });

  const handleAscend = () =>
    void runMetaAction("ascend", async () => {
      setAscensionError(null);
      try {
        const res = await api.post<IslandBundle & { tier: { level: number; name: string }; tokensAwarded: number }>(`/projects/${projectId}/island/ascend`, {}).then((r) => r.data);
        setIslandBundle(res);
        playStudioSfx("win", soundOn);
        if (resolvedPerf === "rich") void confetti({ particleCount: 90, spread: 90, origin: { y: 0.55 } });
        showIslandToast(`Nâng Đời Đảo lên Bậc ${res.tier.level} (${res.tier.name})! +${res.tokensAwarded} Token`, "ok", 4600);
      } catch (err: unknown) {
        const msg = (err as { response?: { data?: { error?: string } } })?.response?.data?.error || "Chưa đủ điều kiện nâng bậc.";
        setAscensionError(msg);
      }
    });

  const handleDismissStory = () => {
    setStoryDismissed(true);
    void api.post(`/projects/${projectId}/island/story-seen`, {}).catch(() => {});
  };

  const handleNpcTalk = (npcId: NpcId) =>
    void runMetaAction(`talk:${npcId}`, async () => {
      const res = await api.post<IslandBundle & { pointsAdded: number }>(`/projects/${projectId}/island/npcs/${npcId}/talk`, {}).then((r) => r.data);
      setIslandBundle(res);
      playStudioSfx("select", soundOn);
      if (res.pointsAdded > 0) showIslandToast(`+${res.pointsAdded}♥ thân thiết!`, "ok", 2400);
    });

  const handleNpcGift = (npcId: NpcId, speciesId: number) =>
    void runMetaAction(`gift:${npcId}`, async () => {
      const res = await api.post<IslandBundle & { isFavorite: boolean; pointsAdded: number }>(`/projects/${projectId}/island/npcs/${npcId}/gift`, { speciesId }).then((r) => r.data);
      setIslandBundle(res);
      playStudioSfx("harvest", soundOn, 3);
      showIslandToast(res.isFavorite ? `Món yêu thích! +${res.pointsAdded}♥!` : `Đã tặng quà! +${res.pointsAdded}♥`, "ok", 2800);
    });

  const handleNpcClaimHeart = (npcId: NpcId, heart: number) =>
    void runMetaAction(`heart:${npcId}:${heart}`, async () => {
      const res = await api.post<IslandBundle & { coinsAwarded: number; tokensAwarded: number }>(`/projects/${projectId}/island/npcs/${npcId}/claim-heart`, { heart }).then((r) => r.data);
      setIslandBundle(res);
      playStudioSfx("win", soundOn);
      if (resolvedPerf === "rich") void confetti({ particleCount: 55, spread: 70, origin: { y: 0.6 } });
      showIslandToast(`Quà ${heart}♥: +${res.coinsAwarded} Xu · +${res.tokensAwarded} Token!`, "ok", 3400);
    });

  const handleClaimBestiary = async (count: number) => {
    setBestiaryBusyCount(count);
    try {
      const res = await api.post<IslandBundle & { coinsAwarded: number; tokensAwarded: number }>(`/projects/${projectId}/island/bestiary/claim`, { count }).then((r) => r.data);
      setIslandBundle(res);
      playStudioSfx("win", soundOn);
      if (resolvedPerf === "rich") void confetti({ particleCount: 60, spread: 75, origin: { y: 0.6 } });
      showIslandToast(`Mốc Sổ Tay ${count}/25: +${res.coinsAwarded} Xu · +${res.tokensAwarded} Token!`, "ok", 3600);
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { error?: string } } })?.response?.data?.error || "Không nhận được mốc Sổ Tay.";
      showIslandToast(msg, "warn", 3000);
    } finally {
      setBestiaryBusyCount(null);
    }
  };

  const handleTriggerWeather = (weatherId: WeatherId, durationMinutes: number) =>
    void runMetaAction("weather", async () => {
      await api.post(`/projects/${projectId}/weather`, { weatherId, durationMinutes });
      await qc.invalidateQueries({ queryKey: ["project-island", projectId, user?.id] });
      setWeatherOpen(false);
      playStudioSfx("bonus", soundOn);
      showIslandToast("Đã kích hoạt thời tiết mới cho toàn lớp!", "ok", 3200);
    });

  const handleStationActivate = useCallback((sid: IslandStationId) => {
    playStudioSfx("select", soundOn);
    if (sid === "bot-station") {
      setCodeOpen(true);
      setDrawerTab("code");
    } else if (sid === "quest-board") {
      setQuestPickerOpen(true);
    } else if (sid === "upgrade-barn") {
      setUpgradeError(null);
      setUpgradeOpen(true);
    } else if (sid === "market-stall") {
      setMarketOpen(true);
    } else if (sid === "village-portal") {
      setVillageOpen(true);
    } else if (sid === "machine-workshop") {
      setMachinesOpen(true);
    } else if (sid === "festival-pavilion") {
      setFestivalOpen(true);
    }
  }, [soundOn]);

  const handleEnterIsland = () => {
    setWorkspaceMode("island");
    setManualSpeech(null);
    setSearchParams((p) => { const n = new URLSearchParams(p); n.delete("stage"); n.delete("mode"); return n; }, { replace: true });
    setHelpOpen(false);
    setLeaderboardOpen(false);
    setDailyModalOpen(false);
    setVictoryBanner(null);
    setWatchingReplay(null);
    setWatchingDailyReplay(null);
    setPlaying(false);
  };

  const handleSelectStage = (st: StageItem) => {
    if (st.locked) {
      showIslandToast(st.lockReason || "Hoàn thành các màn trước để mở khóa!", "warn");
      return;
    }
    setWorkspaceMode("stage");
    setQuestPickerOpen(false);
    setUpgradeOpen(false);
    setVillageOpen(false);
    setMarketOpen(false);
    setMachinesOpen(false);
    setFestivalOpen(false);
    setDailyModalOpen(false);
    setInspectedTile(null);
    setVisiting(null);
    setActiveStageId(st.id);
    setSearchParams((p) => { const n = new URLSearchParams(p); n.set("stage", String(st.index)); n.delete("mode"); return n; }, { replace: true });
    setRunResult(null);
    setDrawerTab("code");
    setHelpOpen(false);
    setLeaderboardOpen(false);
    resetManualForStage(st);
  };

  const handlePlayDaily = (st: StageItem, modifier: DailyModifierInfo, dayKey: string) => {
    setDailyStage(st);
    setDailyModifier(modifier);
    setDailyDayKey(dayKey);
    const savedEntry = dailyQ.data?.myEntry;
    if (savedEntry?.code) {
      setDailyLang(savedEntry.language);
      setDailyDrafts((prev) => ({ ...prev, [savedEntry.language]: savedEntry.code }));
    }
    setDailyModalOpen(false);
    setFestivalOpen(false);
    setQuestPickerOpen(false);
    setUpgradeOpen(false);
    setVillageOpen(false);
    setMarketOpen(false);
    setMachinesOpen(false);
    setDailyQuestsOpen(false);
    setBestiaryOpen(false);
    setAscensionOpen(false);
    setHelpOpen(false);
    setLeaderboardOpen(false);
    setInspectedTile(null);
    setVisiting(null);
    setWorkspaceMode("daily");
    setSearchParams((p) => { const n = new URLSearchParams(p); n.delete("stage"); n.delete("mode"); return n; }, { replace: true });
    setDailyRunResult(null);
    resetManualForStage(st);
    setCodeOpen(true);
    setDrawerTab("code");
    flashSpeech(`${modifier.emoji} ${modifier.name} — chiến thôi!`, "info", 3000);
  };

  const handleWatchDailyReplay = async (entryId: string) => {
    try {
      const res = await api
        .get<{
          entry: { id: string; displayName: string; avatarUrl: string | null; selectedMascot: string | null; score: number };
          initialState: WorldState;
          events: ReplayEvent[];
        }>(`/projects/${projectId}/daily-challenge/replay/${entryId}`)
        .then((r) => r.data);
      clearWalkQueue();
      if (dailyQ.data) {
        setDailyStage(dailyQ.data.stage);
        setDailyModifier(dailyQ.data.modifier);
        setDailyDayKey(dailyQ.data.dayKey);
      }
      setWorkspaceMode("daily");
      setWatchingDailyReplay({
        displayName: res.entry.displayName,
        avatarUrl: res.entry.avatarUrl,
        selectedMascot: res.entry.selectedMascot || "",
        score: res.entry.score,
        initialState: res.initialState,
        events: res.events,
      });
      setMode("replay");
      setDailyModalOpen(false);
      setCodeOpen(false);
      setVictoryBanner(null);
      setBeatIndex(0);
      setCombo(0);
      setPlaying(true);
    } catch {
      showIslandToast("Không tải được bản phát lại Đấu Ngày.", "warn", 2600);
    }
  };

  const dailyRunMut = useMutation({
    mutationFn: ({ lang, code, runMode }: { lang: StudioLanguage; code: string; runMode: "run" | "submit" }) =>
      api
        .post<
          StudioRunResponse & {
            dayKey: string;
            reward?: { coins: number; tokens: number; xp: number; festivalPoints: number; isNewBest: boolean; isFirstClear: boolean };
          }
        >(`/projects/${projectId}/daily-challenge/run`, { language: lang, code, mode: runMode })
        .then((r) => r.data),
    onSuccess: (res) => {
      clearWalkQueue();
      setWatchingDailyReplay(null);
      setWatchingReplay(null);
      setVictoryBanner(null);
      setDailyRunResult(res);
      setMode("replay");
      setBeatIndex(0);
      setCombo(0);
      setFxList([]);
      const bCount = groupBeats(res.events).length;
      setPlaying(bCount > 0 && !res.error);
      if (res.error || !res.passed) {
        setDrawerTab("result");
      } else {
        setDrawerTab("code");
        if (window.innerWidth < 1024 && bCount > 0) setCodeOpen(false);
      }
      if (res.mode === "submit") {
        void qc.invalidateQueries({ queryKey: ["project-island", projectId] });
        void qc.invalidateQueries({ queryKey: ["project-daily-challenge", projectId] });
        void qc.invalidateQueries({ queryKey: ["project-festival-event", projectId] });
        void qc.invalidateQueries({ queryKey: ["projects-catalog"] });
        void qc.invalidateQueries({ queryKey: ["token-balance"] });
        const rw = res.reward;
        if (rw && (rw.coins > 0 || rw.tokens > 0 || rw.xp > 0 || rw.festivalPoints > 0)) {
          const parts = [
            rw.coins > 0 ? `+${rw.coins} Xu` : "",
            rw.tokens > 0 ? `+${rw.tokens} Token` : "",
            rw.xp > 0 ? `+${rw.xp} XP` : "",
            rw.festivalPoints > 0 ? `+${rw.festivalPoints}đ Lễ Hội` : "",
          ].filter(Boolean);
          showIslandToast(`Đấu Ngày: ${parts.join(" · ")}!`, "ok", 4200);
        }
      }
      if (res.passed) {
        playStudioSfx("win", soundOn);
        if (res.reward?.isFirstClear && resolvedPerf === "rich") {
          void confetti({ particleCount: 75, spread: 80, origin: { y: 0.6 } });
        }
        if (bCount === 0) {
          setVictoryBanner({
            stars: res.stars,
            score: res.score,
            xp: res.reward?.xp ?? 0,
            tokens: res.reward?.tokens ?? 0,
            coins: res.reward?.coins ?? 0,
            festivalPoints: res.reward?.festivalPoints ?? 0,
            isOfficial: res.mode === "submit",
            isDaily: true,
          });
        }
      }
    },
    onError: (err: unknown) => {
      const msg = (err as { response?: { data?: { error?: string } } })?.response?.data?.error || "Không chạy được bài Đấu Ngày.";
      showIslandToast(msg, "warn", 3200);
    },
  });

  const runMut = useMutation({
    mutationFn: ({ stId, lang, code, runMode }: { stId: string; lang: StudioLanguage; code: string; runMode: "run" | "submit" }) =>
      api.post<StudioRunResponse>(`/projects/${projectId}/stages/${stId}/run`, { language: lang, code, mode: runMode }).then((r) => r.data),
    onSuccess: (res) => {
      clearWalkQueue();
      setWatchingReplay(null);
      setVictoryBanner(null);
      setRunResult(res);
      setMode("replay");
      setBeatIndex(0);
      setCombo(0);
      setFxList([]);
      const bCount = groupBeats(res.events).length;
      setPlaying(bCount > 0 && !res.error);
      if (res.error || !res.passed) {
        setDrawerTab("result");
      } else {
        setDrawerTab("code");
        if (window.innerWidth < 1024 && bCount > 0) setCodeOpen(false);
      }
      if (res.mode === "submit") {
        void qc.invalidateQueries({ queryKey: ["project-detail", projectId] });
        void qc.invalidateQueries({ queryKey: ["projects-catalog"] });
        if (stage?.id) void qc.invalidateQueries({ queryKey: ["project-leaderboard", projectId, stage.id] });
      }
      if (res.passed) {
        playStudioSfx("win", soundOn);
        if (res.reward?.isFirstClear && resolvedPerf === "rich") {
          void confetti({ particleCount: 75, spread: 80, origin: { y: 0.6 } });
        }
        if (bCount === 0) {
          setVictoryBanner({
            stars: res.stars,
            score: res.score,
            xp: res.reward?.xp ?? 0,
            tokens: res.reward?.tokens ?? 0,
            isOfficial: res.mode === "submit",
          });
        }
      }
    },
  });

  const islandCode = useMemo(() => {
    if (!island) return "";
    const saved = islandDrafts[islandLang];
    if (typeof saved === "string") return saved;
    return islandLang === "cpp" ? island.starterCpp : island.starterPython;
  }, [island, islandDrafts, islandLang]);

  const handleSelectScriptSlot = useCallback(
    (nextIdx: number) => {
      if (nextIdx === activeScriptIdx || nextIdx < 0 || nextIdx >= scriptSlots.length) return;
      const curSlot = scriptSlots[activeScriptIdx];
      let updatedSlots = scriptSlots;
      if (curSlot && (curSlot.code !== islandCode || curSlot.language !== islandLang)) {
        updatedSlots = scriptSlots.map((s, i) =>
          i === activeScriptIdx ? { ...s, language: islandLang, code: islandCode } : s,
        );
        setScriptSlots(updatedSlots);
        persistScriptSlots(updatedSlots);
      }
      const target = updatedSlots[nextIdx];
      if (!target) return;
      setActiveScriptIdx(nextIdx);
      setRenamingSlot(false);
      setIslandLang(target.language);
      setIslandDrafts((p) => ({ ...p, [target.language]: target.code }));
      scheduleIslandDraftSave(target.language, target.code);
      playStudioSfx("select", soundOn);
    },
    [activeScriptIdx, scriptSlots, islandCode, islandLang, persistScriptSlots, scheduleIslandDraftSave, soundOn],
  );

  const handleCommitRenameSlot = useCallback(() => {
    const clean = renameValue.trim().slice(0, 40);
    setRenamingSlot(false);
    if (!clean || !scriptSlots[activeScriptIdx]) return;
    const nextSlots = scriptSlots.map((s, i) =>
      i === activeScriptIdx ? { ...s, name: clean, language: islandLang, code: islandCode } : s,
    );
    setScriptSlots(nextSlots);
    persistScriptSlots(nextSlots);
  }, [renameValue, scriptSlots, activeScriptIdx, islandLang, islandCode, persistScriptSlots]);

  const handleApplyBlueprint = useCallback(
    (bp: (typeof ISLAND_BLUEPRINTS)[number]) => {
      const code = islandLang === "cpp" ? bp.cpp : bp.python;
      setIslandDrafts((p) => ({ ...p, [islandLang]: code }));
      scheduleIslandDraftSave(islandLang, code);
      if (scriptSlots.length > 0 && scriptSlots[activeScriptIdx]) {
        const nextSlots = scriptSlots.map((s, i) =>
          i === activeScriptIdx ? { ...s, language: islandLang, code } : s,
        );
        setScriptSlots(nextSlots);
        scheduleScriptsSave(nextSlots);
      }
      setBlueprintsOpen(false);
      playStudioSfx("select", soundOn);
      showIslandToast(`Đã nạp mẫu "${bp.name}" (${islandLang === "cpp" ? "C++" : "Python"})!`, "ok", 2200);
    },
    [islandLang, scheduleIslandDraftSave, scriptSlots, activeScriptIdx, scheduleScriptsSave, soundOn, showIslandToast],
  );

  const triggerRun = useCallback(
    (runMode: "run" | "submit") => {
      if (workspaceMode === "island") {
        if (!island || islandDeployMut.isPending) return;
        islandDeployMut.mutate({
          lang: islandLang,
          code: islandCode,
          deployMode: runMode === "submit" ? "deploy" : "test",
        });
        return;
      }
      if (workspaceMode === "daily") {
        if (dailyRunMut.isPending) return;
        dailyRunMut.mutate({ lang: dailyLang, code: dailyCode, runMode });
        return;
      }
      if (!stage || runMut.isPending) return;
      runMut.mutate({ stId: stage.id, lang: language, code: currentCode, runMode });
    },
    [workspaceMode, island, islandDeployMut, islandLang, islandCode, dailyRunMut, dailyLang, dailyCode, stage, language, currentCode, runMut],
  );
  runActionRef.current = triggerRun;

  const isIslandNow = workspaceMode === "island" && Boolean(island);
  const activeDrawerLang: StudioLanguage =
    workspaceMode === "island" ? islandLang : workspaceMode === "daily" ? dailyLang : language;

  useEffect(() => {
    if (monacoRef.current) {
      registerProjectStudioCompletions(monacoRef.current, activeDrawerLang, isIslandNow);
    }
  }, [activeDrawerLang, isIslandNow]);

  const handleEditorMount: OnMount = (editor, monaco) => {
    editorRef.current = editor;
    monacoRef.current = monaco;
    registerProjectStudioCompletions(monaco, activeDrawerLang, isIslandNow);
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter, () => runActionRef.current?.("run"));
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyMod.Shift | monaco.KeyCode.Enter, () =>
      runActionRef.current?.("submit"),
    );
  };

  const handleWatchEntry = async (entry: LeaderboardEntry) => {
    if (!stage || !entry.hasReplay) return;
    try {
      const res = await api
        .get<{
          entry: { displayName: string; avatarUrl: string | null; selectedMascot: string; score: number };
          initialState: WorldState;
          events: ReplayEvent[];
        }>(`/projects/${projectId}/stages/${stage.id}/replay/${entry.id}`)
        .then((r) => r.data);
      clearWalkQueue();
      setWatchingReplay({
        displayName: res.entry.displayName,
        avatarUrl: res.entry.avatarUrl,
        selectedMascot: res.entry.selectedMascot,
        score: res.entry.score,
        initialState: res.initialState,
        events: res.events,
      });
      setMode("replay");
      setLeaderboardOpen(false);
      setCodeOpen(false);
      setVictoryBanner(null);
      setBeatIndex(0);
      setCombo(0);
      setPlaying(true);
    } catch { /* ignore */ }
  };

  const displayedWorld = mode === "replay" && replayFrame ? replayFrame.world : manualWorld ?? activeStage?.initialState ?? null;
  const displayedExpr: MochiExpr = mode === "replay" && replayFrame ? replayFrame.expr : manualExpr;
  const displayedSpeech = mode === "replay" && replayFrame ? replayFrame.speech : manualSpeech;
  const displayedHighlight = mode === "replay" && replayFrame ? replayFrame.highlight : manualHighlight;
  const displayedWatches = mode === "replay" && replayFrame ? replayFrame.watches : [];
  const displayedAnswers = mode === "replay" && replayFrame ? replayFrame.answers : [];

  const goalSummary = useMemo(() => {
    if (!activeStage || !displayedWorld) return { chips: [], allDone: false, prompt: "" };
    return buildVisualGoalChips(
      activeStage.id,
      activeStage.initialState,
      displayedWorld,
      {
        wheat: theme.species[1]?.sprite,
        water: theme.iconSprites.water,
        weed: theme.resolveEntitySprite({ kind: "weed", variant: 0, state: "", value: 0 })?.src,
        flag: theme.flagSprites.gold,
        basket: theme.iconSprites.basket,
      },
      {
        solvedQueries: Object.keys(solvedOrders).length,
        bestRangeSolved,
        manualDupCount,
      },
    );
  }, [activeStage, displayedWorld, theme, solvedOrders, bestRangeSolved, manualDupCount]);

  // Trigger joyful manual-clear nudge once when beating a visible stage by hand
  useEffect(() => {
    if (workspaceMode !== "stage" || mode !== "play" || !stage || !goalSummary.allDone || manualWonDismissed) return;
    if (stage.id === "stage-6-festival-2d") return; // ranked stage lets player keep spending remaining energy
    playStudioSfx("win", soundOn);
    if (resolvedPerf === "rich") void confetti({ particleCount: 50, spread: 65, origin: { y: 0.62 } });
    flashSpeech("Giỏi quá! Mở Code tự động hóa nha!", "happy", 3200);
    setManualWonDismissed(true);
  }, [workspaceMode, mode, stage, goalSummary.allDone, manualWonDismissed, soundOn, resolvedPerf, flashSpeech]);

  const orderTickets: OrderTicketState[] | undefined = useMemo(() => {
    if (!stage || stage.initialState.queries.length === 0) return undefined;
    return stage.initialState.queries.map((q) => ({
      id: q.id,
      l: q.l,
      r: q.r,
      answer: solvedOrders[q.id] ?? null,
      solved: solvedOrders[q.id] !== undefined,
    }));
  }, [stage, solvedOrders]);

  const ownedMascots = useMemo(() => {
    const seen = new Set<string>();
    for (const raw of parseUnlockedIds(user?.unlockedMascots)) {
      const id = normalizeMascotId(raw);
      if (id) seen.add(id);
    }
    return Array.from(seen);
  }, [user?.unlockedMascots]);

  const workerSlots = island?.workerSlots ?? 1;
  const resolvedSquad = useMemo(() => {
    if (workerMascotPref === "bot" || ownedMascots.length === 0) return [] as string[];
    const serverList = (island?.workerMascots ?? []).filter((id) => ownedMascots.includes(id));
    if (serverList.length > 0 && !workerMascotPref) return serverList.slice(0, workerSlots);
    const chosen: string[] = [];
    if (workerMascotPref) {
      for (const id of workerMascotPref.split(",")) {
        if (ownedMascots.includes(id) && !chosen.includes(id) && chosen.length < workerSlots) chosen.push(id);
      }
    }
    if (chosen.length === 0) {
      const activePlayer = normalizeMascotId(user?.selectedMascot);
      const first = ownedMascots.find((id) => id !== activePlayer) ?? ownedMascots[0];
      if (first) chosen.push(first);
    }
    return chosen;
  }, [workerMascotPref, ownedMascots, island?.workerMascots, workerSlots, user?.selectedMascot]);

  const resolvedWorkerMascot = resolvedSquad[0] ?? "";
  const companionWorkers = resolvedSquad.slice(1, workerSlots).filter((id) => id !== resolvedWorkerMascot);
  const activeUserMascot = normalizeMascotId(user?.selectedMascot);
  const workerUsesSelected = Boolean(activeUserMascot && resolvedSquad.includes(activeUserMascot));
  const islandPlayerMascot = workerUsesSelected ? "" : activeUserMascot;
  const inIslandMode = workspaceMode === "island" && Boolean(island);
  const isOwnMascotRenderedInStudio = Boolean(
    activeUserMascot &&
      (inIslandMode
        ? viewDim === "world"
          ? workerUsesSelected || Boolean(islandPlayerMascot)
          : (resolvedWorkerMascot || activeUserMascot) === activeUserMascot
        : !activeWatching),
  );
  useLayoutEffect(() => {
    if (isOwnMascotRenderedInStudio) {
      setAwayScene(
        "project-studio",
        inIslandMode ? "Đang ở trong vườn" : workspaceMode === "daily" ? "Đang thi Đấu Trường Ngày" : "Đang làm bài trên đảo",
      );
    } else {
      setAwayScene("project-studio", null);
    }
    return () => setAwayScene("project-studio", null);
  }, [isOwnMascotRenderedInStudio, inIslandMode, workspaceMode, setAwayScene]);

  const workerSkinInfo = resolvedWorkerMascot ? MASCOT_SKIN_MAP[resolvedWorkerMascot] : null;
  const handlePickWorkerMascot = useCallback(
    (nextId: string) => {
      let nextList: string[] = [];
      if (nextId === "bot") {
        setWorkerMascotPref("bot");
        nextList = ["bot"];
      } else if (workerSlots <= 1) {
        setWorkerMascotPref(nextId);
        nextList = [nextId];
      } else {
        const cur = resolvedSquad.filter((x) => x !== "bot");
        if (cur.includes(nextId)) {
          nextList = cur.length > 1 ? cur.filter((x) => x !== nextId) : cur;
        } else if (cur.length < workerSlots) {
          nextList = [...cur, nextId];
        } else {
          nextList = [...cur.slice(0, workerSlots - 1), nextId];
        }
        setWorkerMascotPref(nextList.join(","));
      }
      if (user?.id) {
        try { localStorage.setItem(`codeclass.projectStudio.worker.${user.id}.${projectId}`, nextList.join(",")); } catch { /* ignore */ }
      }
      void api.put<IslandBundle>(`/projects/${projectId}/island/workers`, { workers: nextList }).then((r) => setIslandBundle(r.data)).catch(() => {});
      playStudioSfx("select", soundOn);
    },
    [user?.id, projectId, soundOn, workerSlots, resolvedSquad, setIslandBundle],
  );

  const isStaff = user?.role === "admin" || user?.role === "teacher";
  const clearedStageCount = useMemo(
    () => Math.max(island?.clearedStages ?? 0, stages.filter((s) => s.progress?.passed).length),
    [island?.clearedStages, stages],
  );
  const progression = useMemo(
    () => computeIslandProgression(island ?? null, clearedStageCount, isStaff && previewAllIsland),
    [island, clearedStageCount, isStaff, previewAllIsland],
  );
  const visibleStationsList = useMemo(() => Array.from(progression.stations), [progression.stations]);
  const filteredNpcs = useMemo(
    () => (islandBundle?.npcs ?? []).filter((n) => progression.npcs.has(n.id)),
    [islandBundle?.npcs, progression.npcs],
  );

  useEffect(() => {
    if (!island) return;
    if (prevTierRef.current === null) {
      prevTierRef.current = progression.tier;
      return;
    }
    if (!previewAllIsland && progression.tier > prevTierRef.current && progression.unlockToast) {
      showIslandToast(progression.unlockToast, "ok", 4200);
      playStudioSfx("win", soundOn);
      if (resolvedPerf === "rich") void confetti({ particleCount: 45, spread: 65, origin: { y: 0.45 } });
    }
    prevTierRef.current = progression.tier;
  }, [island, progression.tier, progression.unlockToast, previewAllIsland, resolvedPerf, soundOn, showIslandToast]);

  anyOverlayRef.current = Boolean(
    helpOpen ||
      leaderboardOpen ||
      victoryBanner ||
      upgradeOpen ||
      villageOpen ||
      marketOpen ||
      machinesOpen ||
      questPickerOpen ||
      dailyQuestsOpen ||
      bestiaryOpen ||
      ascensionOpen ||
      activeNpcId ||
      weatherOpen ||
      festivalOpen ||
      dailyModalOpen,
  );

  if (detailQ.isPending || (workspaceMode === "island" && islandQ.isPending && !island)) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-slate-950">
        <Loader2 className="size-8 animate-spin text-amber-400" aria-hidden="true" />
      </div>
    );
  }

  if (detailQ.isError || !project || !stage || !displayedWorld) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 bg-background p-6">
        <p className="text-sm text-muted-foreground">Không mở được màn chơi.</p>
        <Link to="/projects" className={buttonVariants({ variant: "outline", size: "sm" })}>
          <ArrowLeft className="mr-1.5 size-3.5" aria-hidden="true" /> Quay lại
        </Link>
      </div>
    );
  }

  const isIsland = workspaceMode === "island" && Boolean(island);
  const isDaily = workspaceMode === "daily";
  const currentStage = activeStage ?? stage;
  const useWorld = viewDim === "world";
  const isVisiting = Boolean(isIsland && visiting);
  const activeStageWorld = isVisiting && visiting ? visiting.previewFarm : isIsland && island ? islandFrame?.world ?? island.previewFarm : displayedWorld;
  const botMood: BotMood = islandDeployMut.isPending
    ? "working"
    : islandFrame && islandBeatIdx < islandBeats.length
      ? "working"
      : island?.deployed.active
        ? "happy"
        : "sleeping";
  const botPos = isIsland && islandFrame ? { x: islandFrame.world.actor.x, y: islandFrame.world.actor.y } : null;
  const botSpeech = isIsland ? islandFrame?.speech ?? null : null;

  const nextStage = isDaily ? null : stages.find((s) => s.index === stage.index + 1) ?? null;
  const totalStars = stages.reduce((acc, s) => acc + (s.progress?.stars ?? 0), 0);
  const actorName = !isIsland && activeWatching ? activeWatching.displayName : user?.nickname?.trim() ?? user?.fullName ?? "Học viên";
  const actorAvatar = !isIsland && activeWatching ? activeWatching.avatarUrl : user?.avatarUrl;
  const actorMascot = isIsland ? islandPlayerMascot : activeWatching ? activeWatching.selectedMascot : activeUserMascot;
  const energyPct =
    displayedWorld.maxEnergy > 0
      ? Math.max(0, Math.min(100, Math.round((displayedWorld.energy / displayedWorld.maxEnergy) * 100)))
      : 100;
  const currentCell = displayedWorld.cells[displayedWorld.actor.y]?.[displayedWorld.actor.x];
  const smartLabel =
    currentCell?.entity?.kind === "crop" && currentCell.entity.state === "ripe"
      ? "Hái"
      : currentCell?.entity?.kind === "crop" && (currentCell.entity.state === "dry" || currentCell.entity.state === "frozen")
        ? "Tưới"
        : currentCell?.entity?.kind === "weed"
          ? "Nhổ"
          : "Tương tác";
  const drawerLang: StudioLanguage = isIsland ? islandLang : isDaily ? dailyLang : language;
  const drawerCode = isIsland ? islandCode : isDaily ? dailyCode : currentCode;
  const drawerRunResult = isIsland ? islandRunResult : isDaily ? dailyRunResult : runResult;
  const drawerPending = isIsland ? islandDeployMut.isPending : isDaily ? dailyRunMut.isPending : runMut.isPending;
  const drawerApiDocs = isIsland && island ? island.apiDocs : currentStage.apiDocs;
  const errorDiagnosis = drawerRunResult ? diagnoseStudentCodeError(drawerRunResult.error, drawerLang, drawerRunResult) : null;
  const visibleCase = drawerRunResult?.cases.find((c) => !c.hidden) ?? drawerRunResult?.cases[0] ?? null;
  const hiddenCases = drawerRunResult?.cases.filter((c) => c.hidden) ?? [];
  const isEco = resolvedPerf === "eco";
  const showDailyBtn = (progression as { showDailyChallenge?: boolean }).showDailyChallenge ?? progression.tier >= 2;
  const showFestivalBtn = (progression as { showFestival?: boolean }).showFestival ?? progression.tier >= 2;
  const hasClaimableFestival = Boolean(
    (islandBundle?.activeEventSummary?.claimableMilestones ?? 0) > 0 || islandBundle?.activeEventSummary?.hasClaimable,
  );
  const hasClaimableMilestone = Boolean(islandBundle?.milestones?.some((m) => m.canClaim));
  const stage2DFallback = (
    <GridWorldStage
      world={activeStageWorld}
      theme={theme}
      perfMode={resolvedPerf}
      paused={!tabVisible}
      insetLeft={!isVisiting && codeOpen ? DRAWER_WIDTH_PX + 16 : 0}
      interactive={isVisiting || isIsland || !activeWatching}
      dragSelectRange={!isIsland && currentStage.id === "stage-4-prefix-sum" && mode === "play"}
      onTileClick={isVisiting ? handleVisitTileClick : isIsland ? handleIslandTileClick : handleTileClick}
      onTileRightClick={isVisiting ? undefined : isIsland ? handleIslandTileRightClick : handleTileRightClick}
      onRangeDragChange={isIsland ? undefined : handleRangeDragChange}
      onRangeDragEnd={isIsland ? undefined : handleRangeDragEnd}
      onOrderClick={
        isIsland
          ? undefined
          : (tk) => {
              handleRangeDragChange([tk.l, tk.r], 0);
              handleRangeDragEnd([tk.l, tk.r], 0);
            }
      }
      onSpeciesClick={
        isIsland
          ? undefined
          : (tid) => {
              if (currentStage.id !== "stage-5-frequency-mark") return;
              const cnt = currentStage.initialState.cells[0].filter((c) => c.entity?.variant === tid).length;
              flashSpeech(`${theme.species[tid]?.name}: ${cnt} ô!`, "info", 1600);
              playStudioSfx("select", soundOn);
            }
      }
      actorName={actorName}
      actorAvatarUrl={actorAvatar}
      actorMascot={isIsland ? resolvedWorkerMascot || activeUserMascot : actorMascot}
      actorExpr={isIsland ? "idle" : displayedExpr}
      actorHopKey={hopKey}
      actorTeleport={!isIsland && Boolean(mode === "replay" && replayFrame?.teleport)}
      fastMotion={!isIsland && mode === "replay" && speed >= 4}
      shakeKey={shakeKey}
      combo={isIsland ? 0 : combo}
      highlight={isIsland ? null : displayedHighlight}
      fxList={fxList}
      bursts={bursts}
      flyItems={flyItems}
      dustList={dustList}
      speech={isIsland ? botSpeech ?? manualSpeech : displayedSpeech}
      orderTickets={isIsland ? undefined : orderTickets}
      watchingLabel={!isIsland && activeWatching ? `${activeWatching.displayName} (${activeWatching.score}đ)` : null}
      onExitWatch={() => resetManualForStage(currentStage)}
      nowMs={isIsland ? farmClockMs : undefined}
    />
  );

  return (
    <div
      className="relative h-full w-full overflow-hidden bg-slate-950"
      style={{ "--code-drawer-w": `${effectiveDrawerW}px` } as React.CSSProperties}
    >
      {/* ── 100% FULL-SCREEN 2D TOP-DOWN 3/4 STORYBOOK VALLEY (or compact grid fallback) ── */}
      {useWorld ? (
        <Suspense
          fallback={
            <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-gradient-to-b from-[#a8cb6f] to-[#7ca74c] text-[#3f2818] dark:from-slate-950 dark:to-slate-900 dark:text-amber-100">
              <Loader2 className="size-8 animate-spin" aria-hidden="true" />
              <span className="text-xs font-extrabold">Đang mở thung lũng...</span>
            </div>
          }
        >
          <IslandWorld2D
            world={activeStageWorld}
            theme={theme}
            sceneMode={isIsland ? "island" : "stage"}
            perfMode={resolvedPerf}
            paused={!tabVisible}
            insetLeft={!isVisiting && codeOpen ? DRAWER_WIDTH_PX + 16 : 0}
            cameraResetKey={cameraResetKey}
            unlockedDecor={isVisiting && visiting ? visiting.unlockedDecor : island?.unlockedDecor ?? []}
            botActive={isVisiting ? false : Boolean(island?.deployed.active)}
            botMood={isVisiting ? "happy" : botMood}
            botPos={isVisiting ? null : botPos}
            botSpeech={isVisiting ? null : botSpeech}
            workerMascot={isVisiting && visiting ? visiting.workerMascots[0] ?? "" : resolvedWorkerMascot}
            companionWorkers={isVisiting && visiting ? visiting.workerMascots.slice(1) : companionWorkers}
            weatherId={isDaily && activeDailyModifier ? (activeDailyModifier.weatherId as WeatherId) : islandBundle?.weather.id ?? "sunny"}
            npcs={isVisiting ? [] : filteredNpcs}
            unlockTier={isVisiting && visiting ? Math.max(1, visiting.previewFarm.width - 2) : progression.tier}
            visibleStations={isVisiting ? ["bot-station"] : visibleStationsList}
            showBridge={isVisiting ? false : progression.showBridge}
            highlightStation={isVisiting ? null : progression.highlightStation}
            showFarmCoords={!isVisiting && (!isIsland || codeOpen)}
            machineLevels={isVisiting ? undefined : island?.machineLevels}
            relicCount={isVisiting ? 0 : island?.unlockedRelics.length ?? 0}
            activeFestivalEmoji={isVisiting ? null : islandBundle?.activeEventSummary?.emoji ?? null}
            onLighthouseClick={isVisiting ? undefined : () => { setAscensionError(null); setAscensionOpen(true); }}
            onInspectCoordInsert={isVisiting ? undefined : (x, y) => insertTextAtCursor(`${x}, ${y}`)}
            onNpcClick={isVisiting ? undefined : (nid) => { setActiveNpcId(nid); playStudioSfx("select", soundOn); }}
            interactive={isVisiting || isIsland || !activeWatching}
            dragSelectRange={!isIsland && currentStage.id === "stage-4-prefix-sum" && mode === "play"}
            onTileClick={isVisiting ? handleVisitTileClick : isIsland ? handleIslandTileClick : handleTileClick}
            onTileRightClick={isVisiting ? undefined : isIsland ? handleIslandTileRightClick : handleTileRightClick}
            onRangeDragChange={isIsland ? undefined : handleRangeDragChange}
            onRangeDragEnd={isIsland ? undefined : handleRangeDragEnd}
            onStationActivate={isVisiting ? undefined : handleStationActivate}
            onOrderClick={
              isIsland
                ? undefined
                : (tk) => {
                    handleRangeDragChange([tk.l, tk.r], 0);
                    handleRangeDragEnd([tk.l, tk.r], 0);
                  }
            }
            onSpeciesClick={
              isIsland
                ? undefined
                : (tid) => {
                    if (currentStage.id !== "stage-5-frequency-mark") return;
                    const cnt = currentStage.initialState.cells[0].filter((c) => c.entity?.variant === tid).length;
                    flashSpeech(`${theme.species[tid]?.name}: ${cnt} ô!`, "info", 1600);
                    playStudioSfx("select", soundOn);
                  }
            }
            actorName={actorName}
            actorAvatarUrl={actorAvatar}
            actorMascot={actorMascot}
            actorExpr={displayedExpr}
            actorHopKey={hopKey}
            actorTeleport={!isIsland && Boolean(mode === "replay" && replayFrame?.teleport)}
            fastMotion={!isIsland && mode === "replay" && speed >= 4}
            shakeKey={shakeKey}
            combo={isIsland ? 0 : combo}
            highlight={isIsland ? null : displayedHighlight}
            fxList={fxList}
            bursts={bursts}
            aoeWaves={aoeWaves}
            speech={isIsland ? manualSpeech : displayedSpeech}
            orderTickets={isIsland ? undefined : orderTickets}
            watchingLabel={!isIsland && activeWatching ? `${activeWatching.displayName} (${activeWatching.score}đ)` : null}
            onExitWatch={() => resetManualForStage(currentStage)}
            nowMs={isIsland ? farmClockMs : undefined}
          />
        </Suspense>
      ) : (
        stage2DFallback
      )}

      {/* ── TOP FLOATING GAME HUD (no white bar, floats straight over sky!) ── */}
      <div
        data-project-hud
        className="pointer-events-none absolute inset-x-3 top-2.5 z-[35] flex items-center justify-between gap-2"
      >
        {/* Left: Back + Score + Energy + Stage pills */}
        <div className="pointer-events-auto flex shrink-0 items-center gap-1.5">
          <Link
            to="/projects"
            title="Quay lại bản đồ thế giới"
            data-eco={isEco}
            className="proj-hud-pill inline-flex size-9 shrink-0 items-center justify-center rounded-xl transition-transform hover:scale-105 active:scale-95"
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
          </Link>

          {isIsland && island ? (
            <>
              <div data-island-coins data-eco={isEco} className="proj-hud-pill inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl px-3 text-sm font-black tabular-nums text-amber-300">
                <Coins className="size-4 text-amber-400" aria-hidden="true" />
                <span>{island.coins}</span>
                <span className="text-[10.5px] font-bold text-amber-100/80">Xu</span>
              </div>
              <div data-eco={isEco} className="proj-hud-pill hidden h-9 shrink-0 items-center gap-1.5 rounded-xl px-2.5 text-xs font-black tabular-nums 2xl:inline-flex">
                {workerSkinInfo ? (
                  <span className="text-sm leading-none" aria-hidden="true">{workerSkinInfo.icon}</span>
                ) : (
                  <Bot className={cn("size-4", island.deployed.active ? "text-emerald-300" : "text-sky-300")} aria-hidden="true" />
                )}
                <span>{island.deployed.bestScore > 0 ? `${island.deployed.bestScore}/ca` : workerSkinInfo ? "Mochi ngủ" : "Bot ngủ"}</span>
              </div>
            </>
          ) : (
            <>
              <div data-eco={isEco} className="proj-hud-pill inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl px-3 text-sm font-black tabular-nums">
                <Trophy className="size-4 text-amber-400" aria-hidden="true" />
                <span>{displayedWorld.score}</span>
              </div>

              {displayedWorld.maxEnergy > 0 && (
                <div data-eco={isEco} className="proj-hud-pill inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl px-2.5 text-xs font-black tabular-nums">
                  <BatteryCharging
                    className={cn("size-4", energyPct <= 20 ? "text-rose-400" : energyPct <= 50 ? "text-amber-300" : "text-sky-300")}
                    aria-hidden="true"
                  />
                  <span className="h-2 w-14 overflow-hidden rounded-full bg-white/15">
                    <span
                      className={cn("block h-full rounded-full transition-all", energyPct <= 20 ? "bg-rose-400" : energyPct <= 50 ? "bg-amber-300" : "bg-sky-300")}
                      style={{ width: `${energyPct}%` }}
                    />
                  </span>
                  <span>{displayedWorld.energy}</span>
                </div>
              )}
            </>
          )}

          {/* Mode switcher: Compact Đảo + QuestPicker button on Free Island (zero overlap!), full 1..10 strip in Stage mode */}
          {isDaily ? (
            <div data-eco={isEco} className="proj-hud-pill flex h-9 shrink-0 items-center gap-1.5 rounded-xl px-1.5">
              <button
                type="button"
                data-daily-return-island
                onClick={handleEnterIsland}
                className="inline-flex h-7 items-center gap-1 whitespace-nowrap rounded-lg bg-emerald-400 px-2.5 text-xs font-black text-emerald-950 shadow transition-transform hover:brightness-105"
              >
                <Compass className="size-3.5" aria-hidden="true" />
                Về Đảo
              </button>
              {activeDailyModifier && (
                <span className="hidden items-center gap-1.5 whitespace-nowrap px-1.5 text-xs font-black text-amber-200 sm:inline-flex">
                  <span className="text-sm leading-none">{activeDailyModifier.emoji}</span>
                  <span>{activeDailyModifier.name}</span>
                </span>
              )}
            </div>
          ) : isIsland ? (
            progression.showStageSwitcher && (
              <div data-eco={isEco} className="proj-hud-pill hidden h-9 shrink-0 items-center gap-1 rounded-xl px-1 md:flex">
                <button
                  type="button"
                  data-island-tab
                  aria-current="page"
                  title="Đang ở Đảo Tự Do"
                  onClick={handleEnterIsland}
                  className="inline-flex h-7 items-center gap-1 whitespace-nowrap rounded-lg bg-emerald-400 px-2 text-xs font-black text-emerald-950 shadow"
                >
                  <Compass className="size-3" aria-hidden="true" />
                  Đảo
                </button>
                <span aria-hidden="true" className="h-4 w-px bg-white/20" />
                <button
                  type="button"
                  data-island-stages-summary
                  title={`Mở Bảng Nhiệm Vụ (${clearedStageCount}/${stages.length} màn · ${totalStars}/${stages.length * 3}★)`}
                  onClick={() => setQuestPickerOpen(true)}
                  className="inline-flex h-7 items-center gap-1 whitespace-nowrap rounded-lg px-2 text-[11px] font-black tabular-nums text-amber-200 transition-colors hover:bg-white/15 hover:text-white"
                >
                  <span>
                    {clearedStageCount}/{stages.length}
                  </span>
                  <span className="text-white/30">·</span>
                  <span className="text-amber-300">{totalStars}★</span>
                </button>
              </div>
            )
          ) : (
            <div data-eco={isEco} className="proj-hud-pill hidden h-9 shrink-0 items-center gap-0.5 rounded-xl px-1 md:flex" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={false}
                data-island-tab
                title="Quay về Đảo Tự Do"
                onClick={handleEnterIsland}
                className="inline-flex h-7 items-center gap-1 whitespace-nowrap rounded-lg px-2 text-xs font-black text-emerald-200/85 transition-all hover:bg-white/15 hover:text-white"
              >
                <Compass className="size-3" aria-hidden="true" />
                Đảo
              </button>
              <span aria-hidden="true" className="mx-0.5 h-4 w-px bg-white/20" />
              {stages
                .filter((s, idx) => idx < progression.visibleStageCount || s.id === stage.id)
                .map((s) => {
                  const active = s.id === stage.id;
                  const passed = Boolean(s.progress?.passed);
                  const locked = Boolean(s.locked);
                  return (
                    <button
                      key={s.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      aria-disabled={locked || undefined}
                      data-stage-pill={s.index}
                      data-stage-locked={locked ? "true" : undefined}
                      title={locked ? (s.lockReason || "Hoàn thành màn trước để mở khóa") : `Màn ${s.index}: ${s.title}`}
                      onClick={() => handleSelectStage(s)}
                      className={cn(
                        "inline-flex h-7 items-center gap-0.5 rounded-lg px-2 text-xs font-black transition-all",
                        locked
                          ? "cursor-not-allowed text-amber-100/40 opacity-60 hover:bg-white/5"
                          : active
                            ? "bg-amber-400 text-amber-950 shadow"
                            : passed
                              ? "bg-emerald-500/30 text-emerald-200 hover:bg-emerald-500/45"
                              : "text-amber-100/80 hover:bg-white/15 hover:text-white",
                      )}
                    >
                      {locked ? (
                        <Lock className="size-2.5" aria-hidden="true" />
                      ) : (
                        s.ranked && <Trophy className="size-3" aria-hidden="true" />
                      )}
                      {s.index}
                    </button>
                  );
                })}
              <span className="ml-1 mr-1 whitespace-nowrap text-[11px] font-extrabold tabular-nums text-amber-300">
                {totalStars}/{stages.length * 3}★
              </span>
            </div>
          )}
        </div>

        {/* Center: Visual icon goal chips (stage mode) or Weather + Plot pills */}
        <div className="pointer-events-auto hidden items-center gap-1.5 xl:flex">
          {isIsland && island ? (
            <>
              {progression.showWeather && islandBundle?.weather && (
                <button
                  type="button"
                  data-weather-pill
                  data-eco={isEco}
                  title="Xem thời tiết & đột biến hiện tại"
                  onClick={() => setWeatherOpen((v) => !v)}
                  className={cn(
                    "proj-hud-pill inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-3 text-xs font-black transition-transform hover:scale-105",
                    islandBundle.weather.id !== "sunny" && "border-sky-300/60",
                  )}
                >
                  <span className="text-sm leading-none">{islandBundle.weather.emoji}</span>
                  <span>{islandBundle.weather.name}</span>
                </button>
              )}
              {progression.showPlotPill && (
                <div data-eco={isEco} className="proj-hud-pill inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-2.5 text-xs font-extrabold text-amber-100">
                  <span>{island.stats.plotSize}×{island.stats.plotSize}</span>
                  <span className="text-white/30">·</span>
                  <span className="text-sky-300">{island.stats.maxEnergy}⚡</span>
                </div>
              )}
            </>
          ) : (
            goalSummary.chips.map((ch) => (
              <div
                key={ch.id}
                data-eco={isEco}
                className={cn(
                  "proj-hud-pill inline-flex h-9 items-center gap-1.5 rounded-xl px-2.5 text-xs font-extrabold tabular-nums transition-all",
                  ch.done && "border-emerald-300 bg-emerald-600/90 text-white",
                )}
              >
                {ch.sprite && <img src={ch.sprite} alt="" className="size-5 object-contain" />}
                <span>{ch.label}</span>
                {ch.done && <CheckCircle2 className="size-3.5 text-emerald-100" aria-hidden="true" />}
              </div>
            ))
          )}
        </div>

        {/* Right: Daily Challenge / Festival / Daily quests / Bestiary / Ascension / Upgrade (progressive) + Map/Grid + Help/Eco/Sound */}
        <div className="pointer-events-auto flex shrink-0 items-center gap-1.5">
          {isIsland ? (
            <>
              {showDailyBtn && (
                <button
                  type="button"
                  data-open-daily-btn
                  data-eco={isEco}
                  title="Đấu Trường Code Hằng Ngày"
                  onClick={() => setDailyModalOpen(true)}
                  className="proj-hud-pill inline-flex h-9 shrink-0 items-center gap-1 whitespace-nowrap rounded-xl border-amber-300/50 px-2.5 text-xs font-black text-amber-200 transition-transform hover:scale-105"
                >
                  <Swords className="size-3.5 text-amber-300" aria-hidden="true" />
                  <span className="hidden lg:inline">Đấu Ngày</span>
                </button>
              )}
              {showFestivalBtn && (
                <button
                  type="button"
                  data-open-festival-btn
                  data-eco={isEco}
                  title="Lễ Hội Hợp Tác Toàn Lớp"
                  onClick={() => setFestivalOpen(true)}
                  className="proj-hud-pill relative inline-flex h-9 shrink-0 items-center gap-1 whitespace-nowrap rounded-xl border-orange-300/50 px-2.5 text-xs font-black text-orange-100 transition-transform hover:scale-105"
                >
                  {islandBundle?.activeEventSummary?.emoji ? (
                    <span className="text-sm leading-none">{islandBundle.activeEventSummary.emoji}</span>
                  ) : (
                    <PartyPopper className="size-3.5 text-orange-300" aria-hidden="true" />
                  )}
                  <span className="hidden xl:inline">Lễ Hội</span>
                  {hasClaimableFestival && (
                    <span className="absolute -right-1 -top-1 size-2.5 rounded-full bg-rose-500 ring-2 ring-slate-950" />
                  )}
                </button>
              )}
              {progression.showDailyQuests && (
                <button
                  type="button"
                  data-open-quests-btn
                  data-eco={isEco}
                  title="Hợp đồng hằng ngày, Kỷ Lục Đảo & Ca Offline"
                  onClick={() => setDailyQuestsOpen(true)}
                  className="proj-hud-pill relative inline-flex h-9 shrink-0 items-center gap-1 whitespace-nowrap rounded-xl px-2.5 text-xs font-extrabold transition-transform hover:scale-105"
                >
                  <CalendarCheck className="size-3.5 text-amber-300" aria-hidden="true" />
                  <span className="hidden xl:inline">Hằng ngày</span>
                  {((islandBundle?.quests.some((q) => !q.claimed && q.progress >= q.target)) ||
                    hasClaimableMilestone ||
                    (island?.offlinePending.coins ?? 0) > 0) && (
                    <span className="absolute -right-1 -top-1 size-2.5 rounded-full bg-rose-500 ring-2 ring-slate-950" />
                  )}
                </button>
              )}
              {progression.showBestiary && (
                <button
                  type="button"
                  data-open-bestiary-btn
                  data-eco={isEco}
                  title="Sổ Tay Nông Sản (25 ô đột biến)"
                  onClick={() => setBestiaryOpen(true)}
                  className="proj-hud-pill relative hidden h-9 shrink-0 items-center gap-1 whitespace-nowrap rounded-xl px-2.5 text-xs font-extrabold transition-transform hover:scale-105 lg:inline-flex"
                >
                  <BookOpen className="size-3.5 text-sky-300" aria-hidden="true" />
                  <span className="font-mono text-[11px]">{islandBundle?.bestiary.totalUnlocked ?? 0}/25</span>
                  {islandBundle?.bestiary.milestones.some((m) => m.canClaim) && (
                    <span className="absolute -right-1 -top-1 size-2.5 rounded-full bg-amber-400 ring-2 ring-slate-950" />
                  )}
                </button>
              )}
              {progression.showAscension && (
                <button
                  type="button"
                  data-open-ascension-btn
                  data-eco={isEco}
                  title="Nâng Đời Đảo & 5 Mảnh Hải Đăng"
                  onClick={() => { setAscensionError(null); setAscensionOpen(true); }}
                  className="proj-hud-pill hidden h-9 shrink-0 items-center gap-1 whitespace-nowrap rounded-xl px-2.5 text-xs font-black text-amber-200 transition-transform hover:scale-105 lg:inline-flex"
                >
                  <Crown className="size-3.5 text-amber-400" aria-hidden="true" />
                  <span>B{island?.ascensionLevel ?? 1}</span>
                </button>
              )}
              {progression.showUpgrades && (
                <button
                  type="button"
                  data-open-upgrade-btn
                  data-eco={isEco}
                  title="Mở Xưởng Nâng Cấp Đảo"
                  onClick={() => { setUpgradeError(null); setUpgradeOpen(true); }}
                  className="proj-hud-pill inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-2.5 text-xs font-extrabold transition-transform hover:scale-105 active:scale-95"
                >
                  <Hammer className="size-3.5 text-emerald-300" aria-hidden="true" />
                  <span className="hidden xl:inline">Nâng cấp</span>
                </button>
              )}
            </>
          ) : isDaily ? (
            <button
              type="button"
              data-open-daily-btn
              data-eco={isEco}
              title="Bảng xếp hạng & Xem replay Đấu Ngày hôm nay"
              onClick={() => setDailyModalOpen(true)}
              className="proj-hud-pill inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border-amber-300/50 px-2.5 text-xs font-black text-amber-200 transition-transform hover:scale-105 active:scale-95"
            >
              <Trophy className="size-3.5 text-amber-300" aria-hidden="true" />
              <span className="hidden sm:inline">BXH Hôm Nay</span>
            </button>
          ) : (
            <button
              type="button"
              data-leaderboard-btn
              data-eco={isEco}
              title="Bảng xếp hạng & Xem replay"
              onClick={() => setLeaderboardOpen(true)}
              className="proj-hud-pill inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-2.5 text-xs font-extrabold transition-transform hover:scale-105 active:scale-95"
            >
              <Trophy className="size-3.5 text-amber-300" aria-hidden="true" />
              <span className="hidden sm:inline">BXH</span>
            </button>
          )}
          {(!isIsland || progression.showViewToggle) && (
            <button
              type="button"
              data-viewdim-toggle
              data-eco={isEco}
              title={viewDim === "world" ? "Đang xem bản đồ 2D — bấm để đổi sang lưới gọn" : "Đang xem lưới gọn — bấm để về bản đồ 2D"}
              onClick={() => setViewDim((v) => (v === "world" ? "grid" : "world"))}
              className={cn(
                "proj-hud-pill inline-flex h-9 shrink-0 items-center gap-1 whitespace-nowrap rounded-xl px-2.5 text-xs font-black transition-transform hover:scale-105",
                viewDim === "world" && "border-sky-300/60 text-sky-200",
              )}
            >
              {viewDim === "world" ? <MapIcon className="size-3.5" aria-hidden="true" /> : <Grid3x3 className="size-3.5" aria-hidden="true" />}
              <span className="hidden lg:inline">{viewDim === "world" ? "Bản đồ" : "Lưới"}</span>
            </button>
          )}
          <button
            type="button"
            data-help-btn
            data-eco={isEco}
            title="Xem mục tiêu & gợi ý thuật toán"
            onClick={() => setHelpOpen((v) => !v)}
            className={cn(
              "proj-hud-pill inline-flex size-9 items-center justify-center rounded-xl transition-transform hover:scale-105",
              helpOpen && "border-amber-300 bg-amber-400 text-amber-950",
            )}
          >
            <HelpCircle className="size-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            data-perf-toggle
            data-eco={isEco}
            title={isEco ? "Đang bật Nhẹ máy" : "Đang bật Sống động"}
            onClick={() => setPerfPref(isEco ? "rich" : "eco")}
            className={cn(
              "proj-hud-pill hidden size-9 items-center justify-center rounded-xl sm:inline-flex",
              isEco && "border-emerald-300/70 text-emerald-300",
            )}
          >
            {isEco ? <Feather className="size-4" aria-hidden="true" /> : <Sparkles className="size-4 text-amber-300" aria-hidden="true" />}
          </button>
          <button
            type="button"
            data-eco={isEco}
            aria-label={soundOn ? "Tắt âm thanh" : "Bật âm thanh"}
            onClick={() => setSoundOn((v) => !v)}
            className="proj-hud-pill inline-flex size-9 items-center justify-center rounded-xl"
          >
            {soundOn ? <Volume2 className="size-4" aria-hidden="true" /> : <VolumeX className="size-4 text-white/60" aria-hidden="true" />}
          </button>
        </div>
      </div>

      {/* ── PROGRESSIVE GUIDED STEP PILL (Tiers 0..3 when no toast/offline pill) ── */}
      {isIsland &&
        island &&
        progression.guide &&
        !codeOpen &&
        !islandToast &&
        island.offlinePending.coins <= 0 &&
        (island.storyIntroSeen || storyDismissed) && (
          <div className="pointer-events-none absolute inset-x-0 top-14 z-[32] flex justify-center px-3">
            <button
              type="button"
              data-guide-pill
              onClick={() => {
                const act = progression.guide?.action;
                if (act === "harvest") {
                  flashSpeech("Bấm vào 1 ô cây chín màu vàng ở giữa ruộng nhé!", "info", 2400);
                } else if (act === "code") {
                  setCodeOpen(true);
                  setDrawerTab("code");
                } else if (act === "stage1" && stages[0]) {
                  handleSelectStage(stages[0]);
                } else if (act === "upgrade") {
                  setUpgradeError(null);
                  setUpgradeOpen(true);
                }
              }}
              className="proj-pop-in pointer-events-auto inline-flex max-w-full items-center gap-2 whitespace-nowrap rounded-full border-2 border-amber-300 bg-[#2d1c11]/90 px-3.5 py-1.5 text-xs font-extrabold text-amber-50 shadow-xl backdrop-blur-md transition-transform hover:scale-105"
            >
              <span className="rounded-full bg-amber-400 px-2 py-0.5 text-[10px] font-black text-amber-950">
                {progression.guide.stepLabel}
              </span>
              <span className="truncate">{progression.guide.text}</span>
              <ArrowRight className="size-3.5 shrink-0 text-amber-300" aria-hidden="true" />
            </button>
          </div>
        )}

      {/* ── FLOATING OFFLINE SHIFT CLAIM PILL ── */}
      {isIsland && island && island.offlinePending.coins > 0 && !islandToast && (
        <div
          className={cn(
            "pointer-events-none absolute inset-x-0 top-14 z-[33] flex justify-center px-3 transition-[left] duration-300",
            codeOpen && !drawerWide && "lg:left-[calc(var(--code-drawer-w,560px)+24px)]",
          )}
        >
          <button
            type="button"
            data-offline-pill
            disabled={metaBusyKey === "offline"}
            onClick={handleClaimOffline}
            className="proj-pop-in pointer-events-auto inline-flex items-center gap-1.5 rounded-full border-2 border-sky-200 bg-sky-500/95 px-3.5 py-1 text-xs font-black text-slate-950 shadow-xl transition-transform hover:scale-105"
          >
            <Clock className="size-3.5" aria-hidden="true" />
            <span>Thu +{island.offlinePending.coins} Xu offline ({island.offlinePending.hours}h)</span>
          </button>
        </div>
      )}

      {/* ── WEATHER POPOVER (info + teacher/admin trigger) ── */}
      {isIsland && weatherOpen && islandBundle && (
        <Suspense fallback={null}>
          <WeatherPopover
            weather={islandBundle.weather}
            catalog={islandBundle.weatherCatalog}
            isStaff={user?.role === "admin" || user?.role === "teacher"}
            busy={metaBusyKey === "weather"}
            onTrigger={handleTriggerWeather}
            onClose={() => setWeatherOpen(false)}
          />
        </Suspense>
      )}

      {/* ── FLOATING ISLAND TOAST ── */}
      {islandToast && (
        <div
          className={cn(
            "pointer-events-none absolute inset-x-0 top-14 z-[34] flex justify-center px-3 transition-[left] duration-300",
            codeOpen && !drawerWide && "lg:left-[calc(var(--code-drawer-w,560px)+24px)]",
          )}
        >
          <div
            data-island-toast
            className={cn(
              "proj-pop-in flex max-w-full items-center gap-2 rounded-full border-2 px-4 py-1.5 text-xs font-black shadow-xl",
              islandToast.tone === "warn"
                ? "border-amber-200 bg-amber-600/95 text-white"
                : "border-emerald-200 bg-emerald-600/95 text-white",
            )}
          >
            <Sparkles className="size-3.5 shrink-0 text-amber-200" aria-hidden="true" />
            <span className="truncate">{islandToast.text}</span>
          </div>
        </div>
      )}

      {/* ── FLOATING WATCH RIBBON (shows watch() variables on Stage, Daily & Free Island!) ── */}
      {(() => {
        const activeWatches = isIsland ? islandFrame?.watches ?? [] : displayedWatches;
        const activeAnswers = isIsland ? [] : displayedAnswers;
        if (activeWatches.length === 0 && activeAnswers.length === 0) return null;
        return (
          <div
            data-watch-bar
            data-eco={isEco}
            className={cn(
              "proj-hud-pill pointer-events-auto absolute z-[30] flex max-w-[92vw] flex-wrap items-center justify-center gap-2 rounded-2xl px-3 py-1.5 text-[11px] transition-[left] duration-300",
              isIsland ? "bottom-32" : displayedWorld.display?.showCollection ? "bottom-32" : "bottom-20",
              codeOpen ? "left-1/2 -translate-x-1/2 lg:left-[calc(50%+236px)]" : "left-1/2 -translate-x-1/2",
            )}
          >
            <Eye className="size-3.5 text-amber-300" aria-hidden="true" />
            {activeWatches.map((w) => (
              <div key={w.name} className="inline-flex flex-wrap items-center gap-1">
                <code className="font-mono font-black text-amber-300">{w.name}:</code>
                {Array.isArray(w.value) ? (
                  <div className="inline-flex flex-wrap gap-0.5">
                    {w.value.map((num, idx) => (
                      <span
                        key={idx}
                        className="inline-flex flex-col items-center rounded bg-black/50 px-1.5 py-px font-mono text-[10.5px] font-bold leading-tight tabular-nums text-white ring-1 ring-white/20"
                      >
                        <span className="text-[8px] text-amber-200/75">{idx}</span>
                        <span>{num}</span>
                      </span>
                    ))}
                  </div>
                ) : (
                  <code className="font-mono font-bold text-white">{String(w.value)}</code>
                )}
              </div>
            ))}
            {activeAnswers.map((a, idx) => (
              <span key={idx} className="rounded-md bg-amber-400/25 px-2 py-0.5 font-mono text-[10.5px] font-bold text-amber-200 ring-1 ring-amber-300/40">
                {a.label}
              </span>
            ))}
          </div>
        );
      })()}

      {/* ── MANUAL-CLEAR NUDGE PILL (prompts student to open Code & earn XP/Tokens!) ── */}
      {!isIsland && !isDaily && mode === "play" && goalSummary.allDone && !victoryBanner && !stage.ranked && (
        <div
          className={cn(
            "pointer-events-none absolute inset-x-0 z-[32] flex justify-center px-3 transition-[left] duration-300",
            orderTickets && orderTickets.length > 0 ? "top-28" : "top-16",
            codeOpen && !drawerWide && "lg:left-[calc(var(--code-drawer-w,560px)+24px)]",
          )}
        >
          <div className="proj-pop-in pointer-events-auto flex max-w-full flex-wrap items-center justify-center gap-2 rounded-full border-2 border-emerald-200 bg-emerald-600/95 px-3.5 py-1.5 text-xs font-extrabold text-white shadow-xl">
            <Sparkles className="size-3.5 text-amber-200" aria-hidden="true" />
            <span>Xong bằng tay! Giờ viết code nhận +{stage.rewardXp} XP · +{stage.rewardTokens}t</span>
            <button
              type="button"
              onClick={() => { setCodeOpen(true); setDrawerTab("code"); }}
              className="rounded-full bg-amber-300 px-2.5 py-0.5 text-[11px] font-black text-amber-950 hover:bg-amber-200"
            >
              Mở Code
            </button>
          </div>
        </div>
      )}

      {isVisiting && visiting && (
        <div className="pointer-events-none absolute inset-x-0 top-14 z-[38] flex justify-center px-3">
          <div
            data-visit-banner
            className="proj-pop-in pointer-events-auto flex max-w-full flex-wrap items-center justify-center gap-2.5 rounded-2xl border-2 border-[#3a2110] bg-gradient-to-b from-[#5e3819]/95 to-[#40240f]/95 px-4 py-2 text-xs font-extrabold text-[#fff8e7] shadow-[0_6px_18px_rgba(20,10,4,0.45),inset_0_0_0_1.5px_#d8b074] backdrop-blur-md"
          >
            <Droplets className="size-4 shrink-0 text-[#7ed6ff]" aria-hidden="true" />
            <span>
              Đang thăm vườn của <strong className="text-[#ffe28a]">{visiting.owner.displayName}</strong> · Bấm mầm 💧×2 tưới phụ (+{visiting.friendWater.rewardCoins} Xu · còn {Math.max(0, visiting.friendWater.dailyLimit - visiting.friendWater.usedToday)}/{visiting.friendWater.dailyLimit})
            </span>
            <button
              type="button"
              data-exit-visit-btn
              onClick={() => setVisiting(null)}
              className="sb-btn sb-btn-gold h-7 px-3 text-[11px]"
            >
              <ArrowLeft className="size-3.5" aria-hidden="true" />
              Quay về đảo mình
            </button>
          </div>
        </div>
      )}

      {/* ── INTERACTIVE TILE DETAIL POPOVER (Free Island: click growing crop or right-click any tile) ── */}
      {isIsland && !isVisiting && island && inspectedTile && (() => {
        const cell = island.previewFarm.cells[inspectedTile.y]?.[inspectedTile.x];
        if (!cell) return null;
        const ent = cell.entity;
        const isCrop = ent?.kind === "crop";
        const sp = isCrop ? theme.species[ent.variant] : null;
        const isHot = Boolean(isCrop && island.hotCrop?.speciesId === ent.variant);
        const totalGrowSec = ent?.growthSec ?? 0;
        const liveRemSec =
          isCrop && typeof ent.readyAtMs === "number"
            ? Math.max(0, Math.ceil((ent.readyAtMs - farmClockMs) / 1000))
            : ent?.remainingSec ?? 0;
        const isGrowingCrop = Boolean(isCrop && (ent.state === "growing" || ent.state === "dry") && liveRemSec > 0);
        const growthPct =
          isCrop && totalGrowSec > 0
            ? Math.max(0, Math.min(100, Math.round(((totalGrowSec - liveRemSec) / totalGrowSec) * 100)))
            : isCrop && ent.state === "ripe"
              ? 100
              : 0;
        const canFertilize =
          isGrowingCrop && !ent?.fertilized && (island.consumables.fertilizer ?? 0) > 0 && !islandTileMut.isPending;

        return (
          <div
            data-tile-popover
            className="sb-scope sb-frame sb-modal-enter pointer-events-auto absolute bottom-32 right-3 z-[39] w-[min(90vw,288px)] overflow-hidden rounded-2xl text-xs"
          >
            <div className="sb-header flex items-center justify-between gap-2 px-3 py-2">
              <div className="flex items-center gap-1.5 font-black text-[#fff8e7]">
                <span className="rounded bg-black/30 px-1.5 py-0.5 font-mono text-[10.5px] text-[#ffd466]">
                  ({inspectedTile.x}, {inspectedTile.y})
                </span>
                <span className="truncate text-xs">
                  {isCrop ? sp?.name ?? `Cây #${ent.variant}` : ent?.kind === "weed" ? "Cỏ dại" : ent?.kind === "rock" ? "Tảng đá" : "Đất trống"}
                </span>
              </div>
              <button
                type="button"
                aria-label="Đóng chi tiết ô"
                onClick={() => setInspectedTile(null)}
                className="grid size-6 place-items-center rounded-lg border border-[#3a2110] bg-[#9b4432] text-[#fff6e5]"
              >
                <X className="size-3.5" aria-hidden="true" />
              </button>
            </div>

            <div className="space-y-2.5 p-3">
              {isCrop && ent && (
                <div className="flex items-center gap-2.5">
                  <div className="grid size-11 shrink-0 place-items-center rounded-xl border border-[var(--sb-border)] bg-[var(--sb-well)] p-1">
                    {sp && <img src={sp.sprite} alt={sp.name} draggable={false} className="size-9 object-contain drop-shadow-sm" />}
                  </div>
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-1 text-[10px] font-black">
                      <span className="rounded-md bg-[#3a2110] px-1.5 py-px font-mono text-[#ffe9a8]">
                        {ent.value} Xu
                      </span>
                      {ent.watered && (
                        <span className="rounded-md bg-sky-500/20 px-1.5 py-px text-sky-900 dark:text-sky-200">
                          💧 Đã tưới ×2
                        </span>
                      )}
                      {ent.fertilized && (
                        <span className="rounded-md bg-amber-400/25 px-1.5 py-px text-amber-900 dark:text-amber-200">
                          ✨ Đã bón phân
                        </span>
                      )}
                      {isHot && (
                        <span className="rounded-md bg-rose-500/20 px-1.5 py-px text-rose-900 dark:text-rose-200">
                          🔥 +30% Xu
                        </span>
                      )}
                    </div>
                    {isGrowingCrop ? (
                      <div className="space-y-0.5">
                        <div className="h-2 overflow-hidden rounded-full border border-[#3a2110]/25 bg-[var(--sb-well)]">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-[#6dc25b] to-[#f1a825] transition-all"
                            style={{ width: `${growthPct}%` }}
                          />
                        </div>
                        <div className="flex justify-between font-mono text-[10px] font-bold text-[var(--sb-muted)]">
                          <span>Lớn {growthPct}%</span>
                          <span>Còn {formatCountdown(liveRemSec)}</span>
                        </div>
                      </div>
                    ) : (
                      <div className="text-[11px] font-bold text-emerald-800 dark:text-emerald-300">
                        {ent.state === "frozen" ? "❄️ Đang đóng băng — gọi water() trước!" : "🌾 Đã chín mọng — sẵn sàng gặt!"}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {!isCrop && (
                <p className="text-[11px] font-semibold text-[var(--sb-muted)]">
                  {ent?.kind === "weed"
                    ? "Ô đang có cỏ dại — gọi clear() hoặc bấm trực tiếp để nhổ (+3 Xu)."
                    : "Ô đất trống — bấm chọn hạt bên dưới hoặc dùng plant(1) trong Bot."}
                </p>
              )}

              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                {canFertilize && (
                  <button
                    type="button"
                    data-tile-fertilize-btn
                    onClick={() => islandTileMut.mutate({ x: inspectedTile.x, y: inspectedTile.y, action: "fertilize", variant: 1 })}
                    className="sb-btn sb-btn-gold h-8 flex-1 px-2.5 text-[11px]"
                  >
                    ✨ Bón phân ô này ({island.consumables.fertilizer})
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    insertTextAtCursor(`${inspectedTile.x}, ${inspectedTile.y}`);
                    setInspectedTile(null);
                  }}
                  className="sb-btn sb-btn-wood h-8 flex-1 px-2.5 text-[11px]"
                >
                  📋 Chèn ({inspectedTile.x}, {inspectedTile.y})
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* ── FLOATING ISLAND REPLAY DEBUGGER BAR (replaces seed picker while reviewing a Bot shift) ── */}
      {isIsland && island && !isVisiting && islandReplay && islandBeats.length > 0 && (
        <div
          className={cn(
            "pointer-events-none absolute inset-x-0 bottom-[74px] z-[36] flex justify-center px-3 transition-[left] duration-300",
            codeOpen && !drawerWide && "lg:left-[calc(var(--code-drawer-w,560px)+24px)]",
          )}
        >
          <div
            data-island-replay-bar
            data-eco={isEco}
            className="proj-hud-pill pointer-events-auto flex w-full max-w-xl items-center gap-1.5 rounded-2xl border-amber-300/55 px-2.5 py-1.5 shadow-2xl"
          >
            <button
              type="button"
              aria-label={islandPlaying ? "Tạm dừng phát lại Bot" : "Phát tiếp Bot"}
              onClick={() => {
                if (islandPlaying) {
                  setIslandPlaying(false);
                } else {
                  if (islandBeatIdx >= islandBeats.length) setIslandBeatIdx(0);
                  setIslandPlaying(true);
                }
              }}
              className="inline-flex size-7 shrink-0 items-center justify-center rounded-lg bg-amber-400 text-amber-950 shadow hover:bg-amber-300"
            >
              {islandPlaying ? <Pause className="size-3.5" aria-hidden="true" /> : <Play className="size-3.5 fill-amber-950" aria-hidden="true" />}
            </button>
            <button
              type="button"
              aria-label="Lùi 1 nhịp Bot"
              disabled={islandBeatIdx <= 0}
              onClick={() => {
                setIslandPlaying(false);
                setIslandBeatIdx((b) => Math.max(0, b - 1));
              }}
              className="inline-flex size-7 shrink-0 items-center justify-center rounded-lg bg-white/10 hover:bg-white/20 disabled:opacity-40"
            >
              <SkipBack className="size-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              aria-label="Tiến 1 nhịp Bot"
              disabled={islandBeatIdx >= islandBeats.length}
              onClick={() => {
                setIslandPlaying(false);
                const prevW = buildFrameAtBeat(islandReplay.initialState, islandBeats, islandBeatIdx).world;
                const next = Math.min(islandBeats.length, islandBeatIdx + 1);
                setIslandBeatIdx(next);
                if (islandBeats[next - 1]) triggerBeatEffects(islandBeats[next - 1], prevW, 1);
              }}
              className="inline-flex size-7 shrink-0 items-center justify-center rounded-lg bg-white/10 hover:bg-white/20 disabled:opacity-40"
            >
              <SkipForward className="size-3.5" aria-hidden="true" />
            </button>
            <input
              data-slot="storybook"
              type="range"
              aria-label="Thanh tua phát lại Bot"
              min={0}
              max={islandBeats.length}
              value={Math.min(islandBeatIdx, islandBeats.length)}
              onChange={(e) => {
                setIslandPlaying(false);
                setIslandBeatIdx(Number(e.target.value));
              }}
              className="h-1.5 min-w-0 flex-1 accent-amber-400"
            />
            <span className="w-10 shrink-0 text-right font-mono text-[10.5px] font-black tabular-nums text-amber-100">
              {islandBeatIdx}/{islandBeats.length}
            </span>
            <div data-island-replay-speed className="inline-flex shrink-0 items-center rounded-lg bg-black/40 p-0.5 text-[10px] font-black">
              {([1, 2, 4] as const).map((sp) => (
                <button
                  key={sp}
                  type="button"
                  onClick={() => setIslandReplaySpeed(sp)}
                  className={cn(
                    "rounded px-1.5 py-0.5",
                    islandReplaySpeed === sp ? "bg-amber-400 text-amber-950" : "text-amber-100/75 hover:text-white",
                  )}
                >
                  {sp}×
                </button>
              ))}
            </div>
            <button
              type="button"
              data-island-replay-close
              onClick={() => {
                setIslandReplay(null);
                setIslandPlaying(false);
              }}
              className="inline-flex h-7 shrink-0 items-center rounded-lg bg-emerald-500 px-2.5 text-[11px] font-black text-emerald-950 hover:bg-emerald-400"
            >
              Xong
            </button>
          </div>
        </div>
      )}

      {/* ── COMPACT SEED PICKER TRAY (Free Island only, right above bottom hotbar) ── */}
      {isIsland && island && !isVisiting && !(islandReplay && islandBeats.length > 0) && (
        <div
          className={cn(
            "pointer-events-none absolute inset-x-0 bottom-[74px] z-[35] flex justify-center px-3 transition-[left] duration-300",
            codeOpen && !drawerWide && "lg:left-[calc(var(--code-drawer-w,560px)+24px)]",
          )}
        >
          <div
            data-seed-picker
            data-eco={isEco}
            className="proj-hud-pill pointer-events-auto flex items-center gap-1 overflow-x-auto rounded-2xl px-2 py-1 shadow-xl [scrollbar-width:none]"
          >
            <span className="mr-0.5 hidden shrink-0 text-[10px] font-black uppercase tracking-wide text-amber-200/80 sm:inline">
              Hạt:
            </span>
            {island.catalog.crops
              .filter((c) => island.stats.unlockedVariants.includes(c.id))
              .map((crop) => {
                const sp = theme.species[crop.id];
                const selected = selectedSeedVariant === crop.id;
                const canAfford = island.coins >= crop.seedCost;
                const isHot = island.hotCrop?.speciesId === crop.id;
                return (
                  <button
                    key={crop.id}
                    type="button"
                    data-seed-btn={crop.id}
                    data-seed-hot={isHot ? "true" : undefined}
                    title={`${crop.name}${isHot ? " (🔥 Sốt giá +30% Xu hôm nay!)" : ""} — lớn ${formatCountdown(crop.growthSec)} (tưới ×2 còn ${formatCountdown(Math.ceil(crop.growthSec / 2))}) · Giá ${crop.seedCost === 0 ? "Miễn phí" : `${crop.seedCost} Xu`}`}
                    onClick={() => {
                      setSelectedSeedVariant(crop.id);
                      playStudioSfx("select", soundOn);
                    }}
                    className={cn(
                      "inline-flex shrink-0 items-center gap-1.5 rounded-xl border px-2 py-1 text-[10.5px] font-extrabold transition-all",
                      selected
                        ? "border-amber-300 bg-amber-400/25 text-amber-100 ring-2 ring-amber-300/70"
                        : isHot
                          ? "border-orange-300/60 bg-orange-500/20 text-amber-50 hover:bg-orange-500/30"
                          : "border-white/15 bg-white/5 text-slate-200 hover:bg-white/15",
                      !canAfford && "opacity-50",
                    )}
                  >
                    {sp && <img src={sp.sprite} alt="" className="size-5 shrink-0 object-contain" />}
                    <span className="whitespace-nowrap leading-none">
                      {formatCountdown(crop.growthSec)}
                    </span>
                    {isHot && (
                      <span className="rounded-full bg-gradient-to-b from-[#ff7a45] to-[#d9381e] px-1 py-px font-mono text-[8.5px] font-black leading-none text-white">
                        🔥+30%
                      </span>
                    )}
                    <span
                      className={cn(
                        "rounded-full px-1 py-px font-mono text-[9px] font-black leading-none",
                        crop.seedCost === 0
                          ? "bg-emerald-500/25 text-emerald-200"
                          : canAfford
                            ? "bg-amber-400/20 text-amber-200"
                            : "bg-rose-500/25 text-rose-200",
                      )}
                    >
                      {crop.seedCost === 0 ? "Free" : `${crop.seedCost}`}
                    </span>
                  </button>
                );
              })}
          </div>
        </div>
      )}

      {/* ── BOTTOM STARDEW-STYLE ACTION HOTBAR (or Replay Scrubber when watching replay) ── */}
      <div
        className={cn(
          "pointer-events-none absolute inset-x-0 bottom-3.5 z-[35] flex justify-center px-3 transition-[left] duration-300",
          codeOpen && !drawerWide && "lg:left-[calc(var(--code-drawer-w,560px)+24px)]",
        )}
      >
        {isVisiting && visiting ? (
          <div data-eco={isEco} className="proj-hud-pill pointer-events-auto flex items-center gap-2 rounded-2xl p-1.5 shadow-2xl">
            <button
              type="button"
              onClick={() => setVisiting(null)}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl border-2 border-amber-200 bg-gradient-to-b from-amber-400 to-orange-500 px-4 text-xs font-black text-amber-950 shadow-[0_4px_0_#92400e,0_8px_20px_rgba(0,0,0,0.45)] transition-transform hover:-translate-y-0.5 active:translate-y-0"
            >
              <ArrowLeft className="size-4" aria-hidden="true" />
              <span>Quay về đảo mình</span>
            </button>
          </div>
        ) : isIsland && island ? (
          <div data-eco={isEco} className="proj-hud-pill pointer-events-auto flex items-center gap-1.5 rounded-2xl p-1.5 shadow-2xl">
            {progression.showStageSwitcher && (
              <button
                type="button"
                data-bottom-stages-btn
                onClick={() => setQuestPickerOpen(true)}
                className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-white/15 bg-white/10 px-3 text-xs font-extrabold transition-transform hover:bg-white/20 active:scale-95"
              >
                <Compass className="size-4 text-amber-300" aria-hidden="true" />
                <span className="hidden sm:inline">Bài học</span>
              </button>
            )}
            {progression.showMachines && (
              <button
                type="button"
                data-bottom-machines-btn
                title="Xưởng Máy Module (code nâng cấp 5 máy)"
                onClick={() => setMachinesOpen(true)}
                className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-cyan-300/35 bg-cyan-500/20 px-3 text-xs font-extrabold text-cyan-100 transition-transform hover:bg-cyan-500/30 active:scale-95"
              >
                <Cpu className="size-4 text-cyan-300" aria-hidden="true" />
                <span className="hidden md:inline">Xưởng Máy</span>
              </button>
            )}
            {progression.showMarket && (
              <button
                type="button"
                data-bottom-market-btn
                title="Chợ Phiên & Trao đổi 1-1"
                onClick={() => setMarketOpen(true)}
                className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-rose-300/35 bg-rose-500/20 px-3 text-xs font-extrabold text-rose-100 transition-transform hover:bg-rose-500/30 active:scale-95"
              >
                <Store className="size-4 text-rose-300" aria-hidden="true" />
                <span className="hidden md:inline">Chợ</span>
              </button>
            )}
            {progression.showVillage && (
              <button
                type="button"
                data-bottom-village-btn
                title="Cổng Làng — Thăm vườn bạn bè"
                onClick={() => setVillageOpen(true)}
                className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-indigo-300/35 bg-indigo-500/20 px-3 text-xs font-extrabold text-indigo-100 transition-transform hover:bg-indigo-500/30 active:scale-95"
              >
                <Users className="size-4 text-indigo-300" aria-hidden="true" />
                <span className="hidden md:inline">Làng</span>
              </button>
            )}
            {island.deployed.active && (
              <button
                type="button"
                data-island-shift-btn
                disabled={islandDeployMut.isPending}
                title="Chạy Bot trên đảo mới để gom thêm Xu Mùa Màng"
                onClick={() => triggerRun("submit")}
                className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-sky-300/40 bg-sky-500/20 px-3 text-xs font-extrabold text-sky-100 transition-transform hover:bg-sky-500/30 active:scale-95 disabled:opacity-50"
              >
                {islandDeployMut.isPending ? <Loader2 className="size-3.5 animate-spin" /> : <RefreshCw className="size-3.5 text-sky-300" />}
                <span>Chạy Bot</span>
              </button>
            )}
            {useWorld && progression.showResetCamera && (
              <button
                type="button"
                title="Đặt lại góc nhìn bản đồ"
                onClick={() => setCameraResetKey((k) => k + 1)}
                className="inline-flex size-10 items-center justify-center rounded-xl border border-white/15 bg-white/10 transition-transform hover:bg-white/20 active:scale-95"
              >
                <RotateCcw className="size-4" aria-hidden="true" />
              </button>
            )}
            {(progression.showStageSwitcher || progression.showMachines || progression.showMarket || progression.showVillage || island.deployed.active || (useWorld && progression.showResetCamera)) && (
              <span aria-hidden="true" className="mx-0.5 h-6 w-px bg-white/20" />
            )}
            <button
              type="button"
              data-open-code-btn
              onClick={() => setCodeOpen((v) => !v)}
              className={cn(
                "inline-flex h-10 items-center gap-2 rounded-xl border-2 px-4 text-xs font-black tracking-wide transition-all hover:-translate-y-0.5 active:translate-y-0",
                codeOpen
                  ? "border-sky-200 bg-sky-400 text-slate-950 shadow-[0_0_18px_rgba(56,189,248,0.65)]"
                  : "border-amber-200 bg-gradient-to-b from-amber-400 to-orange-500 text-amber-950 shadow-[0_4px_0_#92400e,0_8px_20px_rgba(0,0,0,0.45)]",
                !codeOpen && progression.tier === 1 && "ring-2 ring-amber-200/80",
              )}
            >
              {workerSkinInfo ? (
                <span className="text-sm leading-none" aria-hidden="true">{workerSkinInfo.icon}</span>
              ) : (
                <Bot className="size-4" aria-hidden="true" />
              )}
              <span>{codeOpen ? "ẨN CODE" : workerSkinInfo ? "CODE MOCHI" : "CODE BOT"}</span>
            </button>
          </div>
        ) : mode === "replay" && beats.length > 0 ? (
          <div data-eco={isEco} className="proj-hud-pill pointer-events-auto flex w-full max-w-xl items-center gap-2 rounded-2xl px-3 py-2">
            <button
              type="button"
              title="Chơi lại bằng tay"
              onClick={() => resetManualForStage(currentStage)}
              className="inline-flex h-8 items-center gap-1 rounded-lg bg-white/15 px-2 text-xs font-bold hover:bg-white/25"
            >
              <RotateCcw className="size-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Chơi tay</span>
            </button>
            <button
              type="button"
              aria-label="Lùi 1 bước"
              disabled={beatIndex <= 0}
              onClick={() => { setPlaying(false); setBeatIndex((b) => Math.max(0, b - 1)); }}
              className="inline-flex size-8 items-center justify-center rounded-lg bg-white/10 hover:bg-white/20 disabled:opacity-40"
            >
              <SkipBack className="size-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              aria-label={playing ? "Tạm dừng" : "Phát tiếp"}
              onClick={() => {
                if (playing) setPlaying(false);
                else { if (beatIndex >= beats.length) setBeatIndex(0); setPlaying(true); }
              }}
              className="inline-flex size-8 items-center justify-center rounded-lg bg-amber-400 text-amber-950 shadow hover:bg-amber-300"
            >
              {playing ? <Pause className="size-4" aria-hidden="true" /> : <Play className="size-4 fill-amber-950" aria-hidden="true" />}
            </button>
            <button
              type="button"
              aria-label="Tiến 1 bước"
              disabled={beatIndex >= beats.length}
              onClick={() => {
                setPlaying(false);
                const prevW = activeInitial ? buildFrameAtBeat(activeInitial, beats, beatIndex).world : null;
                const next = Math.min(beats.length, beatIndex + 1);
                setBeatIndex(next);
                if (beats[next - 1]) triggerBeatEffects(beats[next - 1], prevW);
              }}
              className="inline-flex size-8 items-center justify-center rounded-lg bg-white/10 hover:bg-white/20 disabled:opacity-40"
            >
              <SkipForward className="size-3.5" aria-hidden="true" />
            </button>
            <input
              type="range"
              aria-label="Tiến trình phát lại"
              min={0}
              max={beats.length}
              value={Math.min(beatIndex, beats.length)}
              onChange={(e) => { setPlaying(false); setBeatIndex(Number(e.target.value)); }}
              className="h-1.5 min-w-0 flex-1 accent-amber-400"
            />
            <span className="w-11 text-right font-mono text-[11px] font-bold tabular-nums">{beatIndex}/{beats.length}</span>
            <div className="inline-flex items-center rounded-lg bg-black/40 p-0.5 text-[10.5px] font-black">
              {SPEEDS.map((sp) => (
                <button
                  key={sp}
                  type="button"
                  onClick={() => setSpeed(sp)}
                  className={cn("rounded px-1.5 py-0.5", speed === sp ? "bg-amber-400 text-amber-950" : "text-white/75 hover:text-white")}
                >
                  {sp}x
                </button>
              ))}
            </div>
            <button
              type="button"
              data-open-code-btn
              onClick={() => setCodeOpen((v) => !v)}
              className="inline-flex h-8 items-center gap-1 rounded-lg bg-sky-400 px-2.5 text-xs font-black text-slate-950 hover:bg-sky-300"
            >
              <Code2 className="size-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Code</span>
            </button>
          </div>
        ) : (
          <div data-eco={isEco} className="proj-hud-pill pointer-events-auto flex items-center gap-1.5 rounded-2xl p-1.5 shadow-2xl">
            {/* Smart interact button (Space) */}
            <button
              type="button"
              data-hotbar-act
              onClick={() => performManual({ type: "act", kind: "smart" })}
              className="inline-flex h-10 items-center gap-2 rounded-xl border border-amber-300/40 bg-white/10 px-3 text-xs font-extrabold transition-transform hover:bg-white/20 active:scale-95"
            >
              <img
                src={
                  currentCell?.entity?.state === "dry" && theme.iconSprites.water
                    ? theme.iconSprites.water
                    : theme.iconSprites.basket
                }
                alt=""
                className="size-6 object-contain"
              />
              <span>{smartLabel}</span>
              <kbd className="hidden rounded bg-black/50 px-1.5 py-0.5 font-mono text-[10px] text-amber-200 sm:inline">Space</kbd>
            </button>

            {/* Flag button (F) */}
            <button
              type="button"
              data-hotbar-flag
              onClick={() => performManual({ type: "act", kind: "mark" })}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-white/15 bg-white/10 px-2.5 text-xs font-bold transition-transform hover:bg-white/20 active:scale-95"
            >
              <img src={theme.flagSprites.gold} alt="" className="size-5 object-contain" />
              <span className="hidden sm:inline">Cờ</span>
              <kbd className="hidden rounded bg-black/50 px-1 py-0.5 font-mono text-[10px] text-amber-200 md:inline">F</kbd>
            </button>

            {/* Reset map (R) */}
            <button
              type="button"
              title="Làm mới vườn (R)"
              onClick={() => resetManualForStage(currentStage)}
              className="inline-flex size-10 items-center justify-center rounded-xl border border-white/15 bg-white/10 transition-transform hover:bg-white/20 active:scale-95"
            >
              <RotateCcw className="size-4" aria-hidden="true" />
            </button>

            {/* Live Action-to-Code recorder */}
            <button
              type="button"
              data-record-btn
              title="Bật để tự động ghi thao tác tay thành code Python/C++"
              onClick={() => {
                setRecording((r) => {
                  const next = !r;
                  if (next) {
                    setRecordedTokens([]);
                    flashSpeech("Đang ghi thao tác thành code!", "info", 1800);
                  } else if (recordedTokens.length > 0) {
                    setCodeOpen(true);
                    setDrawerTab("code");
                  }
                  return next;
                });
              }}
              className={cn(
                "inline-flex h-10 items-center gap-1.5 rounded-xl border px-2.5 text-xs font-extrabold transition-all active:scale-95",
                recording
                  ? "border-rose-300 bg-rose-600 text-white shadow-[0_0_16px_rgba(244,63,94,0.7)]"
                  : "border-white/15 bg-white/10 text-amber-50 hover:bg-white/20",
              )}
            >
              <CircleDot className={cn("size-3.5", recording && "animate-pulse")} aria-hidden="true" />
              <span className="hidden sm:inline">{recording ? `Đang ghi (${recordedTokens.length})` : "Ghi code"}</span>
            </button>

            {/* Divider */}
            <span aria-hidden="true" className="mx-0.5 h-6 w-px bg-white/20" />

            {/* Prominent glowing CODE drawer toggle */}
            <button
              type="button"
              data-open-code-btn
              onClick={() => setCodeOpen((v) => !v)}
              className={cn(
                "inline-flex h-10 items-center gap-2 rounded-xl border-2 px-4 text-xs font-black tracking-wide transition-all hover:-translate-y-0.5 active:translate-y-0",
                codeOpen
                  ? "border-sky-200 bg-sky-400 text-slate-950 shadow-[0_0_18px_rgba(56,189,248,0.65)]"
                  : "border-amber-200 bg-gradient-to-b from-amber-400 to-orange-500 text-amber-950 shadow-[0_4px_0_#92400e,0_8px_20px_rgba(0,0,0,0.45)]",
              )}
            >
              <Code2 className="size-4" aria-hidden="true" />
              <span>{codeOpen ? "ẨN CODE" : "VIẾT CODE"}</span>
            </button>
          </div>
        )}
      </div>

      {/* ── OPTIONAL FLOATING HELP / HINTS POPOVER (Storybook Timber & Parchment) ── */}
      {helpOpen && (
        <div
          data-help-popover
          className="sb-scope sb-frame proj-pop-in absolute right-3 top-14 z-[42] w-[min(92vw,390px)] overflow-hidden rounded-[22px] text-xs"
        >
          <div className="sb-header flex items-center justify-between gap-2 px-4 py-2.5">
            <div className="flex min-w-0 items-center gap-1.5 font-black text-[#fff8e7]">
              <BookOpen className="size-4 shrink-0 text-[#ffd466]" aria-hidden="true" />
              <span className="truncate">
                {isIsland
                  ? "Hướng dẫn Đảo Tự Do"
                  : isDaily && activeDailyModifier
                    ? `Đấu Ngày: ${activeDailyModifier.name}`
                    : `Màn ${currentStage.index}: ${currentStage.title}`}
              </span>
            </div>
            <button
              type="button"
              aria-label="Đóng hướng dẫn"
              onClick={() => setHelpOpen(false)}
              className="grid size-7 shrink-0 place-items-center rounded-lg border border-[#3a2110] bg-[#9b4432] text-[#fff6e5]"
            >
              <X className="size-3.5" aria-hidden="true" />
            </button>
          </div>
          <div className="max-h-[70vh] space-y-3 overflow-y-auto p-4">
            {/* Mobile stage selector inside ? popover */}
            <div className="flex flex-wrap gap-1 md:hidden">
              <button
                type="button"
                onClick={handleEnterIsland}
                className={cn(
                  "rounded-lg border px-2.5 py-1 text-xs font-black",
                  isIsland
                    ? "border-[#1f3c1e] bg-emerald-600 text-white"
                    : "border-[var(--sb-border)] bg-[var(--sb-card)] text-[var(--sb-ink)]",
                )}
              >
                Đảo Tự Do
              </button>
              {stages
                .filter((s, idx) => idx < progression.visibleStageCount || s.id === stage.id)
                .map((s) => {
                  const locked = Boolean(s.locked);
                  return (
                    <button
                      key={s.id}
                      type="button"
                      aria-disabled={locked || undefined}
                      title={locked ? (s.lockReason || "Hoàn thành màn trước để mở khóa") : `Màn ${s.index}: ${s.title}`}
                      onClick={() => handleSelectStage(s)}
                      className={cn(
                        "inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-black",
                        locked
                          ? "cursor-not-allowed border-[var(--sb-border)] bg-[var(--sb-well)] text-[var(--sb-subtle)] opacity-60"
                          : !isIsland && !isDaily && s.id === stage.id
                            ? "border-[#3a2110] bg-[#ffd466] text-[#3a2110]"
                            : "border-[var(--sb-border)] bg-[var(--sb-card)] text-[var(--sb-ink)]",
                      )}
                    >
                      {locked && <Lock className="size-2.5" aria-hidden="true" />}
                      Màn {s.index}
                    </button>
                  );
                })}
            </div>
            {isIsland ? (
              <div className="space-y-3">
                <ul className="sb-well list-disc space-y-1.5 rounded-xl py-2.5 pl-7 pr-3 text-[11px] font-medium leading-relaxed text-[var(--sb-ink)]">
                  <li>Đi dạo bằng <strong>WASD / Mũi tên</strong> hoặc bấm trực tiếp lên cỏ. Kéo chuột để di chuyển bản đồ, cuộn để zoom.</li>
                  <li>Bấm vào cây chín để hái tay (<strong>+3 Xu</strong>, tối đa 30 lần/ngày) — nhưng <strong>code Bot</strong> sẽ gặt trọn 100% giá trị và nhanh hơn gấp nhiều lần!</li>
                  <li>Đi lại gần <strong>Trạm Bot</strong> (hoặc bấm phím <code>E</code>) để viết Python/C++, lưu 3 kịch bản, dùng Mẫu code &amp; triển khai Bot.</li>
                  <li>Ghé <strong>Xưởng Máy</strong> nâng cấp 5 máy bằng code, tham gia <strong>Đấu Ngày</strong> &amp; góp nông sản vào <strong>Lễ Hội</strong> cùng cả lớp!</li>
                </ul>
                {isStaff && (
                  <button
                    type="button"
                    data-staff-preview-all
                    onClick={() => setPreviewAllIsland((v) => !v)}
                    className={cn(
                      "sb-btn h-8 w-full text-[11px]",
                      previewAllIsland ? "sb-btn-gold" : "sb-btn-wood",
                    )}
                  >
                    {previewAllIsland ? "Đang mở toàn bộ đảo (GV) — Về đúng tiến độ" : "Xem trước toàn bộ đảo (GV)"}
                  </button>
                )}
              </div>
            ) : (
              <>
                <p className="sb-well rounded-xl p-2.5 text-[11.5px] font-semibold leading-relaxed text-[var(--sb-ink)]">
                  <InlineText text={currentStage.goalText} />
                </p>
                <ul className="list-disc space-y-1 pl-4 text-[11px] font-medium text-[var(--sb-muted)]">
                  {currentStage.rules.map((r, i) => (
                    <li key={i}><InlineText text={r} /></li>
                  ))}
                </ul>
                {currentStage.hints.length > 0 && (
                  <div className="space-y-1.5 border-t border-[var(--sb-border)] pt-2.5">
                    <div className="text-[10.5px] font-black uppercase tracking-wide text-[#9e5415] dark:text-[#ffd466]">
                      Gợi ý từng bước
                    </div>
                    {currentStage.hints.map((h, idx) => {
                      const shown = (revealedHints[currentStage.id] ?? 0) > idx;
                      return shown ? (
                        <div key={idx} className="sb-card rounded-xl px-2.5 py-2 text-[11px] font-medium text-[var(--sb-ink)]">
                          <strong className="mr-1 text-[#9e5415] dark:text-[#ffd466]">#{idx + 1}:</strong>
                          <InlineText text={h} />
                        </div>
                      ) : idx === (revealedHints[currentStage.id] ?? 0) ? (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => setRevealedHints((p) => ({ ...p, [currentStage.id]: idx + 1 }))}
                          className="sb-btn sb-btn-gold h-7 px-3 text-[11px]"
                        >
                          Mở gợi ý {idx + 1}/{currentStage.hints.length}
                        </button>
                      ) : null;
                    })}
                  </div>
                )}
                <div className="border-t border-[var(--sb-border)] pt-2 text-[10px] font-semibold text-[var(--sb-subtle)]">
                  Phím: WASD/Mũi tên · Space (hái/tưới/nhổ) · F hoặc chuột phải (cắm cờ) · R (làm mới)
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* ── FLOATING SLIDE-OVER CODE DRAWER (Warm Mahogany & Brass Workshop) ── */}
      {codeOpen && !isVisiting && (
        <aside
          data-code-drawer
          className={cn(
            "absolute bottom-3 left-3 top-14 z-[40] flex w-[calc(100%-24px)] flex-col overflow-hidden rounded-2xl border-[3px] border-[#3a2110] bg-gradient-to-b from-[#2b1e14]/95 to-[#1d130c]/95 text-[#fff6e2] shadow-[0_20px_50px_rgba(18,10,4,0.65),inset_0_0_0_2px_#7e4f28] lg:w-[min(var(--code-drawer-w,560px),calc(100%-24px))]",
            !isEco && "backdrop-blur-md",
          )}
        >
          {/* Right-edge desktop resize handle */}
          <div
            data-code-drawer-resize
            onPointerDown={handleDrawerResizeStart}
            title="Kéo để chỉnh độ rộng khung code"
            className="hidden lg:flex absolute inset-y-3 -right-1 z-20 w-2.5 cursor-col-resize items-center justify-center rounded-full opacity-0 transition-opacity hover:bg-amber-400/35 hover:opacity-100"
          >
            <span className="h-12 w-0.5 rounded-full bg-amber-300/90" />
          </div>
          {/* Drawer header: Tabs + Python/C++ + Reset + Close */}
          <div className="sb-header flex shrink-0 items-center justify-between gap-2 px-3 py-2">
            <div className="flex items-center gap-1">
              {(["code", "api", "result"] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setDrawerTab(t)}
                  className={cn(
                    "inline-flex h-7 items-center gap-1 rounded-lg px-2.5 text-[11px] font-black transition-colors",
                    drawerTab === t
                      ? "border border-[#3a2110] bg-gradient-to-b from-[#ffd466] to-[#f1a825] text-[#3a2110] shadow-sm"
                      : "text-[#f3dfb8] hover:bg-white/10 hover:text-white",
                  )}
                >
                  {t === "code" && <Code2 className="size-3" aria-hidden="true" />}
                  {t === "api" && <Terminal className="size-3" aria-hidden="true" />}
                  {t === "result" && <CheckCircle2 className="size-3" aria-hidden="true" />}
                  <span>{t === "code" ? "Code" : t === "api" ? "Lệnh" : "Kết quả"}</span>
                  {t === "result" && drawerRunResult && (
                    <span className={cn("size-1.5 rounded-full", drawerRunResult.passed ? "bg-emerald-400" : "bg-rose-400")} />
                  )}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1">
              <div className="inline-flex h-7 items-center rounded-lg border border-[#3a2110] bg-black/40 p-0.5 text-[10.5px] font-black">
                {(["python", "cpp"] as const).map((lang) => (
                  <button
                    key={lang}
                    type="button"
                    data-lang-btn={lang}
                    aria-pressed={drawerLang === lang}
                    onClick={() => {
                      if (isIsland) {
                        setIslandLang(lang);
                      } else if (isDaily) {
                        setDailyLang(lang);
                      } else {
                        setLanguage(lang);
                      }
                    }}
                    className={cn(
                      "rounded-md px-2 py-0.5 transition-colors",
                      drawerLang === lang ? "bg-amber-400/25 text-[#ffe6a3]" : "text-[#d9be94] hover:text-white",
                    )}
                  >
                    {lang === "python" ? "PY" : "C++"}
                  </button>
                ))}
              </div>
              <button
                type="button"
                title="Khôi phục code mẫu"
                onClick={() => {
                  if (isIsland && island) {
                    const starter = islandLang === "cpp" ? island.starterCpp : island.starterPython;
                    setIslandDrafts((p) => ({ ...p, [islandLang]: starter }));
                    scheduleIslandDraftSave(islandLang, starter);
                    if (scriptSlots[activeScriptIdx]) {
                      const nextSlots = scriptSlots.map((s, i) =>
                        i === activeScriptIdx ? { ...s, language: islandLang, code: starter } : s,
                      );
                      setScriptSlots(nextSlots);
                      scheduleScriptsSave(nextSlots);
                    }
                  } else if (isDaily) {
                    const starter = dailyLang === "cpp" ? currentStage.starterCpp : currentStage.starterPython;
                    setDailyDrafts((p) => ({ ...p, [dailyLang]: starter }));
                  } else {
                    const starter = language === "cpp" ? stage.starterCpp : stage.starterPython;
                    setDrafts((p) => ({ ...p, [stage.id]: { ...(p[stage.id] ?? {}), [language]: starter } }));
                    scheduleDraftSave(stage.id, language, starter);
                  }
                }}
                className="inline-flex size-7 items-center justify-center rounded-lg text-[#f3dfb8] hover:bg-white/10 hover:text-white"
              >
                <RotateCcw className="size-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                data-code-drawer-expand
                title={drawerWide ? "Thu gọn khung code" : "Mở rộng khung code"}
                aria-label={drawerWide ? "Thu gọn khung code" : "Mở rộng khung code"}
                onClick={() => setDrawerWide((v) => !v)}
                className="hidden size-7 items-center justify-center rounded-lg text-[#f3dfb8] hover:bg-white/10 hover:text-white lg:inline-flex"
              >
                {drawerWide ? (
                  <Minimize2 className="size-3.5" aria-hidden="true" />
                ) : (
                  <Maximize2 className="size-3.5" aria-hidden="true" />
                )}
              </button>
              <button
                type="button"
                aria-label="Đóng ngăn code"
                onClick={() => setCodeOpen(false)}
                className="inline-flex size-7 items-center justify-center rounded-lg border border-[#3a2110] bg-[#9b4432] text-[#fff6e5] hover:brightness-110"
              >
                <X className="size-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* 1-line compact prompt bar inside drawer */}
          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[#5b3d24] bg-[#24180f] px-3 py-1.5 text-[11px] text-[#ffe9bd]">
            <span className="truncate font-bold">
              {isIsland && island
                ? `${workerSkinInfo ? `${workerSkinInfo.icon} ${workerSkinInfo.name}` : "🤖 Bot mầm"} · Ruộng ${island.stats.plotSize}×${island.stats.plotSize} · ${island.stats.maxEnergy} sức`
                : isDaily && activeDailyModifier
                  ? `${activeDailyModifier.emoji} ${activeDailyModifier.name}${dailyDayKey ? ` · ${dailyDayKey}` : ""}`
                  : goalSummary.prompt}
            </span>
            <button
              type="button"
              onClick={() => setHelpOpen(true)}
              className="shrink-0 font-black text-[#ffd466] hover:underline"
            >
              Gợi ý?
            </button>
          </div>

          {/* 3-Slot Bot Script Manager ("Sổ Kịch Bản") on Free Island */}
          {isIsland && scriptSlots.length > 0 && (
            <div
              data-script-slots
              className="flex shrink-0 flex-wrap items-center justify-between gap-1.5 border-b border-[#5b3d24] bg-[#20150d] px-3 py-1.5"
            >
              <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto [scrollbar-width:none]">
                {scriptSlots.map((slot, idx) => {
                  const active = idx === activeScriptIdx;
                  return (
                    <button
                      key={slot.id}
                      type="button"
                      data-script-slot={idx + 1}
                      onClick={() => handleSelectScriptSlot(idx)}
                      className={cn(
                        "inline-flex shrink-0 items-center gap-1 rounded-lg border px-2 py-0.5 text-[10.5px] font-black transition-all",
                        active
                          ? "border-[#ffd466] bg-[#5c3b1e] text-[#ffe9a8] shadow-sm"
                          : "border-[#5d3f26] bg-[#2e1f14] text-[#d9be94] hover:bg-[#3d2a1b] hover:text-white",
                      )}
                    >
                      <FileCode2 className="size-3 shrink-0" aria-hidden="true" />
                      <span className="max-w-[92px] truncate">{slot.name || `Kịch bản ${idx + 1}`}</span>
                    </button>
                  );
                })}
              </div>

              {renamingSlot ? (
                <div className="flex items-center gap-1">
                  <input
                    data-slot="storybook"
                    type="text"
                    aria-label="Đổi tên kịch bản"
                    maxLength={40}
                    value={renameValue}
                    onChange={(e) => setRenameValue(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") handleCommitRenameSlot();
                      else if (e.key === "Escape") setRenamingSlot(false);
                    }}
                    className="h-6 w-28 rounded-md border border-[#c89b54] bg-[#160e08] px-1.5 text-[10.5px] font-bold text-[#fff6e2] focus:outline-none"
                    autoFocus
                  />
                  <button
                    type="button"
                    aria-label="Lưu tên kịch bản"
                    onClick={handleCommitRenameSlot}
                    className="grid size-6 place-items-center rounded-md bg-emerald-600 text-white hover:bg-emerald-500"
                  >
                    <Check className="size-3" />
                  </button>
                </div>
              ) : (
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    title="Đổi tên kịch bản đang chọn"
                    onClick={() => {
                      setRenameValue(scriptSlots[activeScriptIdx]?.name ?? `Kịch bản ${activeScriptIdx + 1}`);
                      setRenamingSlot(true);
                    }}
                    className="grid size-6 place-items-center rounded-md border border-[#5d3f26] bg-[#2e1f14] text-[#d9be94] hover:text-white"
                  >
                    <Pencil className="size-3" />
                  </button>
                  <button
                    type="button"
                    title="Lưu 3 kịch bản vào Đảo"
                    onClick={() => {
                      const nextSlots = scriptSlots.map((s, i) =>
                        i === activeScriptIdx ? { ...s, language: islandLang, code: islandCode } : s,
                      );
                      setScriptSlots(nextSlots);
                      persistScriptSlots(nextSlots);
                      showIslandToast("Đã lưu Sổ Kịch Bản Bot!", "ok", 2000);
                    }}
                    className="grid size-6 place-items-center rounded-md border border-[#5d3f26] bg-[#2e1f14] text-[#ffd466] hover:bg-[#3d2a1b]"
                  >
                    <Save className="size-3" />
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Owned Mochi worker selector strip (Free Island only, strict Gacha ownership) */}
          {isIsland && (
            <div
              data-worker-picker
              className="flex shrink-0 items-center gap-1 overflow-x-auto border-b border-[#5b3d24] bg-black/25 px-3 py-1.5 [scrollbar-width:none]"
            >
              {ownedMascots.length > 0 ? (
                <>
                  <span className="mr-0.5 shrink-0 text-[10px] font-bold uppercase tracking-wide text-[#c8ab82]">
                    {workerSlots > 1 ? `Đội (${resolvedSquad.length}/${workerSlots}):` : "Đứng vườn:"}
                  </span>
                  {ownedMascots.map((mid) => {
                    const info = MASCOT_SKIN_MAP[mid];
                    if (!info) return null;
                    const active = resolvedSquad.includes(mid);
                    return (
                      <button
                        key={mid}
                        type="button"
                        data-pick-worker={mid}
                        aria-pressed={active}
                        onClick={() => handlePickWorkerMascot(mid)}
                        className={cn(
                          "inline-flex shrink-0 items-center gap-1 rounded-lg border px-2 py-0.5 text-[10.5px] font-extrabold transition-colors",
                          active
                            ? "border-sky-300 bg-sky-400/25 text-sky-100"
                            : "border-white/10 bg-white/5 text-[#e6d0b1] hover:bg-white/15 hover:text-white",
                        )}
                      >
                        <span aria-hidden="true">{info.icon}</span>
                        <span>{info.name}</span>
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    data-pick-worker="bot"
                    aria-pressed={!resolvedWorkerMascot}
                    onClick={() => handlePickWorkerMascot("bot")}
                    className={cn(
                      "inline-flex shrink-0 items-center gap-1 rounded-lg border px-2 py-0.5 text-[10.5px] font-extrabold transition-colors",
                      !resolvedWorkerMascot
                        ? "border-sky-300 bg-sky-400/25 text-sky-100"
                        : "border-white/10 bg-white/5 text-[#e6d0b1] hover:bg-white/15 hover:text-white",
                    )}
                  >
                    <span aria-hidden="true">🤖</span>
                    <span>Bot mầm</span>
                  </button>
                </>
              ) : (
                <div className="flex w-full items-center justify-between gap-2 text-[10.5px] text-[#e6d0b1]">
                  <span>🤖 Đang dùng Bot mầm · Mở Gacha để cử bé Mochi của bạn ra làm vườn!</span>
                  <Link to="/tokens" className="shrink-0 font-black text-amber-300 hover:underline">
                    Gacha →
                  </Link>
                </div>
              )}
            </div>
          )}

          {/* Optional consumable toggles from real CodeClass study (AC / Daily Chest) */}
          {isIsland && island && (island.consumables.fertilizer > 0 || island.consumables.boostCells > 0) && (
            <div className="flex shrink-0 items-center gap-1.5 border-b border-[#5b3d24] bg-emerald-950/35 px-3 py-1.5 text-[10.5px]">
              <span className="font-bold text-emerald-200">Vật phẩm ca này:</span>
              {island.consumables.fertilizer > 0 && (
                <button
                  type="button"
                  data-toggle-fertilizer
                  aria-pressed={useFertilizer}
                  onClick={() => setUseFertilizer((v) => !v)}
                  className={cn(
                    "rounded-lg border px-2 py-0.5 font-extrabold transition-colors",
                    useFertilizer ? "border-amber-300 bg-amber-400/25 text-amber-100" : "border-white/15 bg-white/5 text-slate-300",
                  )}
                >
                  ✨ Phân bón (×{island.consumables.fertilizer})
                </button>
              )}
              {island.consumables.boostCells > 0 && (
                <button
                  type="button"
                  aria-pressed={useBoost}
                  onClick={() => setUseBoost((v) => !v)}
                  className={cn(
                    "rounded-lg border px-2 py-0.5 font-extrabold transition-colors",
                    useBoost ? "border-sky-300 bg-sky-400/25 text-sky-100" : "border-white/15 bg-white/5 text-slate-300",
                  )}
                >
                  ⚡ Pin +15% (×{island.consumables.boostCells})
                </button>
              )}
            </div>
          )}

          {/* 1-Click Blueprints Toggle + Quick API Chips Strip right above Monaco Editor */}
          {drawerTab === "code" && (
            <div className="shrink-0 border-b border-[#5b3d24] bg-[#22160d]">
              <div className="flex items-center gap-1.5 px-2.5 py-1.5">
                {isIsland && (
                  <button
                    type="button"
                    data-blueprints-toggle
                    aria-expanded={blueprintsOpen}
                    onClick={() => setBlueprintsOpen((v) => !v)}
                    className={cn(
                      "inline-flex h-6 shrink-0 items-center gap-1 rounded-lg border px-2 text-[10.5px] font-black transition-colors",
                      blueprintsOpen
                        ? "border-[#ffd466] bg-amber-400/25 text-[#ffe9a8]"
                        : "border-[#8b5c34] bg-[#3a2515] text-[#ffd466] hover:bg-[#4a2f1a]",
                    )}
                  >
                    <Sparkles className="size-3" aria-hidden="true" />
                    <span>Mẫu code</span>
                    <ChevronDown className={cn("size-3 transition-transform", blueprintsOpen && "rotate-180")} />
                  </button>
                )}
                <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto [scrollbar-width:none]">
                  {QUICK_API_CHIPS.map((chip) => (
                    <button
                      key={chip.id}
                      type="button"
                      data-api-chip={chip.id}
                      title={chip.desc}
                      onClick={() => insertTextAtCursor(drawerLang === "cpp" ? chip.insertCpp : chip.insertPy)}
                      className="shrink-0 rounded-md border border-[#6b4a2e] bg-[#302014] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#ffe29e] transition-colors hover:border-[#ffd466] hover:bg-[#442c1a]"
                    >
                      {chip.label}
                    </button>
                  ))}
                </div>
              </div>

              {isIsland && blueprintsOpen && (
                <div
                  data-blueprints-panel
                  className="grid gap-1.5 border-t border-[#5b3d24] bg-[#1a110a] p-2.5 sm:grid-cols-2"
                >
                  {ISLAND_BLUEPRINTS.map((bp) => (
                    <button
                      key={bp.id}
                      type="button"
                      data-blueprint-btn={bp.id}
                      onClick={() => handleApplyBlueprint(bp)}
                      className="flex flex-col gap-0.5 rounded-xl border border-[#6b4a2e] bg-[#2a1c12] p-2 text-left transition-colors hover:border-[#ffd466] hover:bg-[#3a2719]"
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[11px] font-black text-[#fff6e2]">
                          {bp.emoji} {bp.name}
                        </span>
                        <span className="rounded bg-amber-400/20 px-1.5 py-px text-[9px] font-black text-[#ffd466]">
                          {bp.badge}
                        </span>
                      </div>
                      <span className="line-clamp-2 text-[10px] leading-snug text-[#d9be94]">{bp.shortDesc}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Drawer Body */}
          {drawerTab === "code" && (
            <div className="relative min-h-0 flex-1">
              <Editor
                height="100%"
                language={drawerLang === "cpp" ? "cpp" : "python"}
                theme="vs-dark"
                value={drawerCode}
                onChange={(val) => {
                  const v = val ?? "";
                  if (isIsland) {
                    setIslandDrafts((p) => ({ ...p, [islandLang]: v }));
                    scheduleIslandDraftSave(islandLang, v);
                    if (scriptSlots[activeScriptIdx]) {
                      const nextSlots = scriptSlots.map((s, i) =>
                        i === activeScriptIdx ? { ...s, language: islandLang, code: v } : s,
                      );
                      setScriptSlots(nextSlots);
                      scheduleScriptsSave(nextSlots);
                    }
                  } else if (isDaily) {
                    setDailyDrafts((p) => ({ ...p, [dailyLang]: v }));
                  } else {
                    setDrafts((p) => ({ ...p, [stage.id]: { ...(p[stage.id] ?? {}), [language]: v } }));
                    scheduleDraftSave(stage.id, language, v);
                  }
                }}
                onMount={handleEditorMount}
                options={{
                  fontSize: 13,
                  lineHeight: 20,
                  minimap: { enabled: false },
                  scrollBeyondLastLine: false,
                  automaticLayout: true,
                  tabSize: 4,
                  wordWrap: "on",
                  padding: { top: 10, bottom: 10 },
                  overviewRulerLanes: 0,
                }}
              />
            </div>
          )}

          {drawerTab === "api" && (
            <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto p-3 text-xs">
              <p className="text-[10.5px] text-[#d9be94]">Bấm vào lệnh để chèn ngay vào code (hoặc gõ Ctrl+Space trong khung code):</p>
              {drawerApiDocs.map((doc, idx) => {
                const sig = drawerLang === "cpp" ? doc.sigCpp : doc.sigPy;
                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => insertTextAtCursor(sig)}
                    className="flex w-full flex-col gap-0.5 rounded-xl border border-[#5d3f26] bg-[#2e1f14] px-2.5 py-2 text-left transition-colors hover:border-[#ffd466]/60 hover:bg-[#3e2a1b]"
                  >
                    <code className="font-mono text-[11.5px] font-bold text-[#ffd466]">{sig}</code>
                    <span className="text-[11px] text-[#e6d0b1]">{doc.desc}</span>
                  </button>
                );
              })}
            </div>
          )}

          {drawerTab === "result" && (
            <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto p-3 text-xs">
              {isIsland && island && (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  {island.yieldBreakdown && (
                    <div
                      data-yield-breakdown
                      title="Tổng hệ số thưởng Xu mỗi ca Bot trên đảo"
                      className="rounded-xl border border-[#7e4f28] bg-[#24180f] px-2.5 py-1 text-[10.5px] font-bold text-[#ffe9bd]"
                    >
                      <span className="font-black text-[#ffd466]">Xu ×{island.yieldBreakdown.total.toFixed(2)}</span>
                      <span className="ml-1.5 text-[10px] text-[#c8ab82]">
                        Tốc ×{island.yieldBreakdown.botSpeed} · Đời ×{island.yieldBreakdown.ascension} · Đội ×{island.yieldBreakdown.squad}
                      </span>
                    </div>
                  )}
                  {((islandRunResult?.events.length ?? 0) > 0 || (island.deployedReplay?.events.length ?? 0) > 0) && (
                    <button
                      type="button"
                      data-island-replay-btn
                      onClick={handleOpenIslandReplay}
                      className="sb-btn sb-btn-sky h-7 px-2.5 text-[10.5px]"
                    >
                      <Play className="size-3 fill-current" aria-hidden="true" />
                      ▶ Xem lại ca gần nhất
                    </button>
                  )}
                </div>
              )}
              {!drawerRunResult ? (
                <p className="py-8 text-center text-[#d9be94]">
                  {isIsland ? (
                    <>Bấm <strong>Chạy thử</strong> hoặc <strong>Triển khai Bot</strong> bên dưới.</>
                  ) : (
                    <>Bấm <strong>Chạy</strong> hoặc <strong>Nộp bài</strong> bên dưới.</>
                  )}
                </p>
              ) : (
                <div className="space-y-2.5" data-run-result data-passed={String(drawerRunResult.passed)}>
                  <div
                    className={cn(
                      "flex items-center justify-between gap-2 rounded-xl border px-3 py-2 font-bold",
                      drawerRunResult.passed
                        ? "border-emerald-400/50 bg-emerald-500/20 text-emerald-100"
                        : "border-amber-400/40 bg-amber-500/15 text-amber-100",
                    )}
                  >
                    <span className="flex items-center gap-1.5">
                      {drawerRunResult.passed ? <CheckCircle2 className="size-4 text-emerald-300" /> : <AlertTriangle className="size-4 text-amber-300" />}
                      {isIsland
                        ? drawerRunResult.error
                          ? "Có lỗi khi chạy Bot"
                          : `Bot thu được ${drawerRunResult.score} điểm`
                        : drawerRunResult.passed
                          ? "Đạt yêu cầu!"
                          : drawerRunResult.error
                            ? "Có lỗi khi chạy"
                            : "Chưa qua hết"}
                    </span>
                    <span className="font-mono text-[11px] opacity-85">{drawerRunResult.durationMs} ms</span>
                  </div>

                  {/* Island Post-Shift Stat Breakdown + Replay Speed */}
                  {isIsland && lastIslandShift && !drawerRunResult.error && (
                    <div className="rounded-xl border border-[#7e4f28] bg-[#24180f] p-2.5 text-[11px]">
                      <div className="mb-1.5 flex items-center justify-between gap-2">
                        <span className="font-black text-[#ffd466]">
                          {lastIslandShift.mode === "deploy" ? "Thống kê ca làm vừa rồi" : "Mô phỏng chạy thử"}
                        </span>
                        <div className="flex items-center gap-1 font-mono text-[10px] font-black">
                          {([1, 2, 4] as const).map((sp) => (
                            <button
                              key={sp}
                              type="button"
                              onClick={() => setIslandReplaySpeed(sp)}
                              className={cn(
                                "rounded px-1.5 py-0.5",
                                islandReplaySpeed === sp ? "bg-amber-400 text-amber-950" : "bg-black/35 text-[#d9be94] hover:text-white",
                              )}
                            >
                              {sp}×
                            </button>
                          ))}
                        </div>
                      </div>
                      <div className="grid grid-cols-5 gap-1 text-center font-mono text-[10.5px]">
                        <div className="rounded-lg bg-black/30 px-1 py-1">
                          <div className="font-black text-amber-300">{lastIslandShift.actions.harvested}</div>
                          <div className="text-[9px] text-[#c8ab82]">Hái</div>
                        </div>
                        <div className="rounded-lg bg-black/30 px-1 py-1">
                          <div className="font-black text-sky-300">{lastIslandShift.actions.watered}</div>
                          <div className="text-[9px] text-[#c8ab82]">Tưới</div>
                        </div>
                        <div className="rounded-lg bg-black/30 px-1 py-1">
                          <div className="font-black text-emerald-300">{lastIslandShift.actions.planted}</div>
                          <div className="text-[9px] text-[#c8ab82]">Gieo</div>
                        </div>
                        <div className="rounded-lg bg-black/30 px-1 py-1">
                          <div className="font-black text-lime-300">{lastIslandShift.actions.cleared}</div>
                          <div className="text-[9px] text-[#c8ab82]">Nhổ</div>
                        </div>
                        <div className="rounded-lg bg-amber-400/15 px-1 py-1">
                          <div className="font-black text-[#ffd466]">+{lastIslandShift.coinsEarned}</div>
                          <div className="text-[9px] text-[#ffe9a8]">Xu</div>
                        </div>
                      </div>
                      {((lastIslandShift.milledBatches ?? 0) > 0 || (lastIslandShift.actions.fertilized ?? 0) > 0) && (
                        <div className="mt-1.5 flex flex-wrap gap-1.5 font-mono text-[10px] font-bold">
                          {(lastIslandShift.milledBatches ?? 0) > 0 && (
                            <span className="rounded-md bg-violet-500/20 px-2 py-0.5 text-violet-200">
                              ⚙️ Xay {lastIslandShift.milledBatches} mẻ
                            </span>
                          )}
                          {(lastIslandShift.actions.fertilized ?? 0) > 0 && (
                            <span className="rounded-md bg-amber-400/20 px-2 py-0.5 text-amber-200">
                              ✨ Bón {lastIslandShift.actions.fertilized} ô
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Cô Mây Vietnamese Error Doctor */}
                  {errorDiagnosis && (
                    <div
                      data-error-doctor
                      className="flex items-start gap-2.5 rounded-2xl border-2 border-[#d98a1c] bg-gradient-to-b from-[#fff5dc] to-[#f4dfb6] p-3 text-[#3a2110] shadow-md"
                    >
                      <div className="grid size-11 shrink-0 place-items-center overflow-hidden rounded-xl border-2 border-[#3a2110] bg-[#fffaf0] p-0.5">
                        <img
                          src="/projects/sunlit-harvest/npcs/co-may.webp"
                          alt="Cô Mây"
                          draggable={false}
                          className="size-full object-contain"
                        />
                      </div>
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="rounded-full bg-[#3a2110] px-2 py-0.5 text-[9.5px] font-black text-[#ffe9a8]">
                            Cô Mây · {errorDiagnosis.badge}
                          </span>
                        </div>
                        <div className="text-xs font-black leading-snug text-[#3a2110]">{errorDiagnosis.title}</div>
                        <p className="text-[11px] font-semibold leading-relaxed text-[#5e3819]">{errorDiagnosis.tip}</p>
                      </div>
                    </div>
                  )}

                  {drawerRunResult.error && (
                    <pre className="whitespace-pre-wrap rounded-xl border border-rose-400/40 bg-rose-950/60 p-2.5 font-mono text-[11px] text-rose-200">
                      {drawerRunResult.error}
                    </pre>
                  )}

                  {visibleCase && visibleCase.checks.length > 0 && (
                    <ul className="space-y-1">
                      {visibleCase.checks.map((ch, i) => (
                        <li key={i} className="flex items-center justify-between gap-2 rounded-lg bg-white/5 px-2.5 py-1.5 text-[11px]">
                          <span className="flex min-w-0 items-center gap-1.5">
                            {ch.ok ? <CheckCircle2 className="size-3.5 shrink-0 text-emerald-400" /> : <XCircle className="size-3.5 shrink-0 text-rose-400" />}
                            <span className="truncate">{ch.label}</span>
                          </span>
                          {ch.detail && <span className="shrink-0 font-mono text-[10px] text-[#c8ab82]">{ch.detail}</span>}
                        </li>
                      ))}
                    </ul>
                  )}

                  {hiddenCases.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {hiddenCases.map((hc) => (
                        <span
                          key={hc.id}
                          className={cn(
                            "inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[10.5px] font-bold",
                            hc.passed ? "border-emerald-400/40 bg-emerald-500/20 text-emerald-200" : "border-rose-400/40 bg-rose-500/20 text-rose-200",
                          )}
                        >
                          <Lock className="size-2.5" />
                          {hc.label}: {hc.passed ? "Đạt" : "Chưa đạt"}
                        </span>
                      ))}
                    </div>
                  )}

                  {drawerRunResult.console.length > 0 && (
                    <div className="space-y-1">
                      <div className="text-[10px] font-bold uppercase text-[#c8ab82]">Console</div>
                      <pre className="whitespace-pre-wrap rounded-xl bg-black/50 p-2 font-mono text-[11px] text-[#fff6e2]">
                        {drawerRunResult.console.join("\n")}
                      </pre>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Drawer Footer: Run & Submit (or Test & Deploy Bot on Free Island) */}
          <div className="flex shrink-0 items-center justify-between gap-2 border-t-2 border-[#3a2110] bg-[#23170e] py-2 pl-3 pr-16 lg:pr-3">
            <span className="text-[10.5px] font-semibold text-[#c8ab82]">
              {drawerPending ? (
                <span className="inline-flex items-center gap-1 text-amber-300">
                  <Loader2 className="size-3 animate-spin" /> Đang chạy...
                </span>
              ) : saveState === "saving" ? "Đang lưu..." : saveState === "saved" ? "Đã lưu" : "Ctrl+Enter chạy"}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                data-run-btn
                disabled={drawerPending}
                onClick={() => triggerRun("run")}
                className="sb-btn sb-btn-wood h-8 px-3 text-xs"
              >
                <Play className="size-3.5" aria-hidden="true" />
                {isIsland ? "Chạy thử" : "Chạy"}
              </button>
              <button
                type="button"
                data-submit-btn
                disabled={drawerPending}
                onClick={() => triggerRun("submit")}
                className="sb-btn sb-btn-gold h-8 px-3.5 text-xs"
              >
                {isIsland ? <Rocket className="size-3.5" aria-hidden="true" /> : <Send className="size-3.5" aria-hidden="true" />}
                {isIsland ? (workerSkinInfo ? "Cử Mochi làm" : "Triển khai Bot") : isDaily ? "Nộp Đấu Ngày" : "Nộp bài"}
              </button>
            </div>
          </div>
        </aside>
      )}

      {/* ── STORYBOOK VICTORY OVERLAY (bouncing stars + rewards!) ── */}
      {victoryBanner && (
        <div className="absolute inset-0 z-[50] flex items-center justify-center bg-[#180f07]/60 p-4 backdrop-blur-sm">
          <div className="sb-scope sb-frame proj-pop-in w-full max-w-sm overflow-hidden rounded-[26px] text-center">
            <div className="sb-awning-barn" aria-hidden="true" />
            <div className="sb-header px-5 py-3">
              <div className="text-sm font-black tracking-wide text-[#ffe9a8]">
                {victoryBanner.isDaily
                  ? victoryBanner.isOfficial
                    ? "HOÀN THÀNH ĐẤU NGÀY!"
                    : "CHẠY THỬ ĐẠT MỤC TIÊU!"
                  : victoryBanner.isOfficial
                    ? "VƯỢT MÀN XUẤT SẮC!"
                    : "CHẠY ĐẠT VƯỜN MẪU!"}
              </div>
            </div>
            <div className="p-6">
              <div className="mb-3 flex items-center justify-center gap-2">
                {[1, 2, 3].map((n) => (
                  <Star
                    key={n}
                    style={{ animationDelay: `${(n - 1) * 110}ms` }}
                    className={cn(
                      "proj-star-pop size-11",
                      n <= victoryBanner.stars
                        ? "fill-amber-400 text-[#9e5415] drop-shadow-[0_2px_6px_rgba(245,158,11,0.65)]"
                        : "text-[var(--sb-border)]",
                    )}
                    aria-hidden="true"
                  />
                ))}
              </div>
              <p className="text-2xl font-black tabular-nums text-[var(--sb-ink)]">{victoryBanner.score} điểm</p>
              {(victoryBanner.xp > 0 || victoryBanner.tokens > 0 || (victoryBanner.coins ?? 0) > 0 || (victoryBanner.festivalPoints ?? 0) > 0) && (
                <div className="mt-3 flex flex-wrap items-center justify-center gap-1.5 text-xs font-black">
                  {(victoryBanner.coins ?? 0) > 0 && (
                    <span className="rounded-full border border-[#3a2110] bg-[#ffd466] px-3 py-0.5 text-[#3a2110]">
                      +{victoryBanner.coins} Xu
                    </span>
                  )}
                  {victoryBanner.xp > 0 && (
                    <span className="rounded-full border border-violet-700/35 bg-violet-500/15 px-3 py-0.5 text-violet-900 dark:text-violet-200">
                      +{victoryBanner.xp} XP
                    </span>
                  )}
                  {victoryBanner.tokens > 0 && (
                    <span className="rounded-full border border-emerald-700/35 bg-emerald-500/15 px-3 py-0.5 text-emerald-900 dark:text-emerald-200">
                      +{victoryBanner.tokens} Token
                    </span>
                  )}
                  {(victoryBanner.festivalPoints ?? 0) > 0 && (
                    <span className="rounded-full border border-orange-700/35 bg-orange-500/15 px-3 py-0.5 text-orange-900 dark:text-orange-200">
                      +{victoryBanner.festivalPoints}đ Lễ Hội
                    </span>
                  )}
                </div>
              )}
              <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => setVictoryBanner(null)}
                  className="sb-btn sb-btn-wood h-9 px-3.5 text-xs"
                >
                  Xem lại
                </button>
                {!victoryBanner.isOfficial && (
                  <button
                    type="button"
                    onClick={() => { setVictoryBanner(null); triggerRun("submit"); }}
                    className="sb-btn sb-btn-gold h-9 px-4 text-xs"
                  >
                    {victoryBanner.isDaily ? "Nộp ghi danh BXH" : "Nộp chấm test ẩn"}
                  </button>
                )}
                {victoryBanner.isOfficial && victoryBanner.isDaily && (
                  <button
                    type="button"
                    onClick={() => { setVictoryBanner(null); setDailyModalOpen(true); }}
                    className="sb-btn sb-btn-gold h-9 px-4 text-xs"
                  >
                    <Trophy className="size-3.5" aria-hidden="true" />
                    BXH Hôm Nay
                  </button>
                )}
                {victoryBanner.isOfficial && !victoryBanner.isDaily && nextStage && (
                  <button
                    type="button"
                    onClick={() => handleSelectStage(nextStage)}
                    className="sb-btn sb-btn-green h-9 px-4 text-xs"
                  >
                    Màn {nextStage.index}
                    <ArrowRight className="size-3.5" aria-hidden="true" />
                  </button>
                )}
                {victoryBanner.isOfficial && !victoryBanner.isDaily && !nextStage && (
                  <button
                    type="button"
                    onClick={() => { setVictoryBanner(null); setLeaderboardOpen(true); }}
                    className="sb-btn sb-btn-gold h-9 px-4 text-xs"
                  >
                    <Trophy className="size-3.5" aria-hidden="true" />
                    Xem BXH
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── FLOATING LEADERBOARD & REPLAY MODAL (Storybook Timber & Parchment) ── */}
      {leaderboardOpen && (
        <div
          className="absolute inset-0 z-[50] flex items-center justify-center bg-[#180f07]/60 p-4 backdrop-blur-sm"
          onClick={() => setLeaderboardOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="sb-scope sb-frame proj-pop-in flex max-h-[82vh] w-full max-w-md flex-col overflow-hidden rounded-[26px]"
          >
            <div className="sb-awning-barn shrink-0" aria-hidden="true" />
            <div className="sb-header flex shrink-0 items-center justify-between gap-2 px-4 py-3">
              <div className="flex items-center gap-2 font-black text-[#fff8e7]">
                <Trophy className="size-4 text-[#ffd466]" aria-hidden="true" />
                <span>BXH &amp; Replay — Màn {stage.index}</span>
              </div>
              <button
                type="button"
                aria-label="Đóng bảng xếp hạng"
                onClick={() => setLeaderboardOpen(false)}
                className="grid size-8 place-items-center rounded-xl border-2 border-[#3a2110] bg-gradient-to-b from-[#b25840] to-[#873626] text-[#fff6e5]"
              >
                <X className="size-4" aria-hidden="true" />
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto p-4">
              {leaderboardQ.isPending ? (
                <div className="flex items-center justify-center py-8 text-xs font-bold text-[var(--sb-muted)]">
                  <Loader2 className="mr-1.5 size-4 animate-spin" /> Đang tải BXH...
                </div>
              ) : (leaderboardQ.data?.entries.length ?? 0) === 0 ? (
                <div className="sb-well rounded-2xl px-4 py-8 text-center text-xs font-semibold text-[var(--sb-muted)]">
                  Chưa có bài nộp nào. Hãy mở <strong>VIẾT CODE</strong> để lên Top 1!
                </div>
              ) : (
                <ul className="space-y-1.5">
                  {leaderboardQ.data!.entries.map((entry) => (
                    <li
                      key={entry.id}
                      className={cn(
                        "sb-card flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs",
                        entry.userId === user?.id && "border-[#d98a1c] bg-amber-400/20",
                      )}
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <span className="grid size-6 shrink-0 place-items-center rounded-lg border border-[#3a2110]/30 bg-[var(--sb-well)] font-mono text-[10.5px] font-black tabular-nums text-[var(--sb-ink)]">
                          #{entry.rank}
                        </span>
                        <StudentAvatar fullName={entry.displayName} avatarUrl={entry.avatarUrl ?? undefined} size="sm" showName={false} clickable={false} />
                        <span className="truncate font-black text-[var(--sb-ink)]">{entry.displayName}</span>
                        <span className="rounded bg-black/10 px-1.5 py-px font-mono text-[9.5px] font-black uppercase text-[var(--sb-muted)]">
                          {entry.language === "cpp" ? "C++" : "PY"}
                        </span>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <span className="font-mono font-black tabular-nums text-[var(--sb-ink)]">{entry.score}đ</span>
                        <span className="text-[11px] text-amber-600 dark:text-amber-300">{"★".repeat(entry.stars)}</span>
                        {entry.hasReplay && (
                          <button
                            type="button"
                            onClick={() => void handleWatchEntry(entry)}
                            className="sb-btn sb-btn-sky h-7 px-2.5 text-[10.5px]"
                          >
                            <Play className="size-2.5 fill-current" aria-hidden="true" />
                            Xem
                          </button>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}
      {/* ── FREE ISLAND MODALS (Upgrades, Machines, Market, Village, Festival, Daily Challenge, Quest Picker) ── */}
      <Suspense fallback={null}>
      {festivalOpen && (
        <FestivalEventModal
          projectId={projectId}
          theme={theme}
          isStaff={isStaff}
          onBundleUpdate={(bundle) => setIslandBundle(bundle)}
          onToast={(text, tone) => showIslandToast(text, tone ?? "ok", 3200)}
          onClose={() => setFestivalOpen(false)}
        />
      )}
      {dailyModalOpen && (
        <DailyChallengeModal
          projectId={projectId}
          onPlayDaily={handlePlayDaily}
          onWatchDailyReplay={(entryId) => void handleWatchDailyReplay(entryId)}
          onClose={() => setDailyModalOpen(false)}
        />
      )}
      {upgradeOpen && island && (
        <UpgradeModal
          island={island}
          pendingKey={upgradePendingKey}
          error={upgradeError}
          onBuy={(payload) => islandUpgradeMut.mutate(payload)}
          onOpenMachines={() => { setUpgradeOpen(false); setMachinesOpen(true); }}
          onClose={() => setUpgradeOpen(false)}
        />
      )}
      {villageOpen && island && (
        <VillageModal
          projectId={projectId}
          theme={theme}
          onVisit={(uid) => void handleVisitStart(uid)}
          onClose={() => setVillageOpen(false)}
        />
      )}
      {marketOpen && island && (
        <MarketModal
          projectId={projectId}
          theme={theme}
          onBundleUpdate={(bundle) => setIslandBundle(bundle)}
          onToast={(text, tone) => showIslandToast(text, tone ?? "ok", 3000)}
          onClose={() => setMarketOpen(false)}
        />
      )}
      {machinesOpen && island && (
        <MachinesModal
          projectId={projectId}
          theme={theme}
          initialLang={islandLang}
          onBundleUpdate={(bundle) => setIslandBundle(bundle)}
          onToast={(text, tone) => showIslandToast(text, tone ?? "ok", 3000)}
          onClose={() => setMachinesOpen(false)}
        />
      )}
      {questPickerOpen && (
        <QuestPickerModal
          stages={stages}
          onPickStage={handleSelectStage}
          onClose={() => setQuestPickerOpen(false)}
        />
      )}
      {isIsland && island && islandBundle && !island.storyIntroSeen && !storyDismissed && (
        <StoryIntroModal slides={islandBundle.storyIntro} onDone={handleDismissStory} />
      )}
      {dailyQuestsOpen && island && islandBundle && (
        <DailyQuestsModal
          island={island}
          quests={islandBundle.quests}
          busyId={metaBusyKey}
          milestones={islandBundle.milestones}
          busyMilestoneId={metaBusyKey}
          onClaimQuest={handleClaimQuest}
          onClaimMilestone={handleClaimMasteryMilestone}
          onClaimOffline={handleClaimOffline}
          onBuyShield={handleBuyShield}
          onClose={() => setDailyQuestsOpen(false)}
        />
      )}
      {bestiaryOpen && islandBundle && (
        <BestiaryModal
          bestiary={islandBundle.bestiary}
          mutations={islandBundle.mutationCatalog}
          theme={theme}
          busyCount={bestiaryBusyCount}
          onClaimMilestone={(c) => void handleClaimBestiary(c)}
          onClose={() => setBestiaryOpen(false)}
        />
      )}
      {ascensionOpen && island && islandBundle && (
        <AscensionModal
          island={island}
          relics={islandBundle.relics}
          busy={metaBusyKey === "ascend"}
          error={ascensionError}
          onAscend={handleAscend}
          onClose={() => setAscensionOpen(false)}
        />
      )}
      {activeNpcId && island && islandBundle && (() => {
        const npc = islandBundle.npcs.find((n) => n.id === activeNpcId);
        if (!npc) return null;
        return (
          <NpcDialogueModal
            npc={npc}
            inventory={island.inventory}
            theme={theme}
            busy={Boolean(metaBusyKey)}
            onTalk={handleNpcTalk}
            onGift={handleNpcGift}
            onClaimHeart={handleNpcClaimHeart}
            onShortcut={(st) => {
              if (st === "market-stall" && !progression.stations.has("market-stall")) {
                if (progression.showDailyQuests) setDailyQuestsOpen(true);
              } else if (
                (st === "bot-station" ||
                  st === "quest-board" ||
                  st === "upgrade-barn" ||
                  st === "market-stall" ||
                  st === "village-portal" ||
                  st === "machine-workshop" ||
                  st === "festival-pavilion") &&
                progression.stations.has(st)
              ) {
                handleStationActivate(st);
              }
            }}
            onClose={() => setActiveNpcId(null)}
          />
        );
      })()}
      </Suspense>
    </div>
  );
}
