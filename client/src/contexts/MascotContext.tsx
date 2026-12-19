import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import { matchPath, useLocation } from "react-router-dom";
import type { FramePose, SocialSceneId, WebMoveId } from "../lib/mascot/actorEngine";
import type { MascotBrainSnapshot } from "../lib/mascot/brain";
import type { MascotMode } from "../lib/mascot/catalog";
import type { SnackId, SnackInventory } from "../lib/mascot/extras";

const MODE_KEY = "codeclass.mascotMode";
const AI_ENABLED_KEY = "codeclass.mascotAiEnabled";
const MASCOT_EVENT_NAME = "codeclass:mascot";
const IDLE_SLEEP_MS = 120_000;

export type MascotCommand =
  | "toggle-home"
  | "step-out"
  | "climb-out"
  | "walk-in"
  | "dive-in"
  | "peek-bottom"
  | "sit-sill"
  | "lurk-dark"
  | "roam-once"
  | "cycle-frame"
  | "dance"
  | "meetup"
  | "ai-peek"
  | "reset-brain"
  | WebMoveId;

export interface TopArrivalPayload {
  userId: string;
  fullName: string;
  rank: number;
  xp: number;
  avatarUrl?: string;
  selectedMascot?: string | null;
  selfCard?: boolean;
}

export type MascotEvent =
  | { type: "ac"; text?: string }
  | { type: "wa"; text?: string }
  | { type: "reward"; xp?: number; gold?: number }
  | { type: "bell"; count?: number }
  | { type: "gacha"; rarity: string; isNew?: boolean; name?: string }
  | { type: "wave"; text?: string }
  | { type: "equip"; text?: string }
  | { type: "coding"; text?: string }
  | { type: "code_run"; ok: boolean; text?: string }
  | { type: "code_lang"; language: "python" | "cpp" }
  | { type: "lesson_complete"; text?: string }
  | { type: "quiz_pass"; text?: string }
  | { type: "quick_quiz"; correct: boolean }
  | { type: "checkin"; text?: string }
  | {
      type: "feed_snack";
      snackId: SnackId;
      emoji: string;
      name: string;
      energyGain: number;
      calmNightMin?: number;
      snacks: SnackInventory;
      affection: number;
    }
  | { type: "snack_pantry_sync"; snacks: SnackInventory; affection: number }
  | { type: "drop_snack"; snackId: SnackId; clientX: number; clientY: number }
  | { type: "visit_peer"; skin: string; name?: string; scene?: SocialSceneId; greeting?: string }
  | { type: "top_arrival"; honouree: TopArrivalPayload }
  | { type: "command"; cmd: MascotCommand; scene?: SocialSceneId };

export interface MascotPeer {
  id: string;
  skin: string;
  name: string;
  source: string;
}

export type MascotPresence = "inside" | "outside" | "sill";

export type MascotEventListener = (ev: MascotEvent) => void;

interface MascotContextValue {
  mode: MascotMode;
  setMode: (next: MascotMode) => void;
  /** True on exams, quizzes, whiteboards, arenas — mascot stays calmly inside the frame. */
  isFocusRoute: boolean;
  isSleeping: boolean;
  wakeUp: () => void;
  /** Discrete inside-frame pose override set by the stage director during transitions/reactions. */
  framePose: FramePose | null;
  setFramePose: (next: FramePose | null | ((prev: FramePose | null) => FramePose | null)) => void;
  /** Whether the primary mascot is currently inside its avatar frame, perched on sill, or roaming outside. */
  presence: MascotPresence;
  setPresence: (next: MascotPresence) => void;
  /** Short human-readable Vietnamese activity label (e.g. "Đang đi dạo", "Đang ngủ"). */
  statusLabel: string;
  setStatusLabel: (next: string) => void;
  /** Non-null when the user's primary mascot is currently rendered inside a dedicated page scene
   *  (e.g. Free Island garden, Projects Hub, or Achievements beanstalk). */
  awayLabel: string | null;
  /** Claim or release the user's primary mascot for a dedicated page scene (call in useLayoutEffect). */
  setAwayScene: (source: string, label: string | null) => void;
  /** Whether the user allows Mochi to occasionally use AI to peek at code/page content. */
  aiEnabled: boolean;
  setAiEnabled: (next: boolean) => void;
  /** Lightweight UI snapshot of Mochi's RL brain (personality, stats, last decision). */
  brainSnapshot: MascotBrainSnapshot | null;
  setBrainSnapshot: (next: MascotBrainSnapshot | null) => void;
  /** Server-authoritative snack counts and affection points (updated only on hydration/actions/WS). */
  snacks: SnackInventory;
  setSnacks: (next: SnackInventory) => void;
  affection: number;
  setAffection: (next: number) => void;
  /** Coarse energy percentage rounded to 5% steps (never updated inside rAF). */
  energyPct: number;
  setEnergyPct: (next: number) => void;
  /** Currently held snack waiting to be clicked/dropped onto the page (null when not placing). */
  placingSnack: SnackId | null;
  setPlacingSnack: (next: SnackId | null) => void;
  anchorRef: RefObject<HTMLElement | null>;
  setAnchorEl: (el: HTMLElement | null) => void;
  /** Register visible/online peer mascots for two-mascot meetups (no re-renders triggered). */
  registerPeers: (source: string, peers: Omit<MascotPeer, "source">[]) => void;
  getPeers: () => MascotPeer[];
  /** Register the active MascotStageOverlay director listener. */
  subscribeEvents: (listener: MascotEventListener) => () => void;
  trigger: (ev: MascotEvent) => void;
}

const MascotContext = createContext<MascotContextValue | null>(null);

export function dispatchMascotEvent(event: MascotEvent) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent<MascotEvent>(MASCOT_EVENT_NAME, { detail: event }));
}

function readInitialMode(): MascotMode {
  if (typeof window === "undefined") return "active";
  try {
    const raw = localStorage.getItem(MODE_KEY);
    if (raw === "active" || raw === "calm" || raw === "off") return raw;
  } catch {
    /* ignore */
  }
  return "active";
}

function checkFocusRoute(pathname: string): boolean {
  if (pathname === "/adaptive-test" || pathname.startsWith("/adaptive-test/")) return true;
  // `/achievements` renders its own isolated beanstalk mascot sandbox; keep the global floating
  // companion parked inside the avatar frame to avoid duplicate mascots and save CPU on weak PCs.
  if (pathname === "/achievements" || pathname.startsWith("/achievements/")) return true;
  if (pathname === "/projects" || pathname.startsWith("/projects/")) return true;
  return Boolean(
    matchPath("/exams/:id/take", pathname) ||
      matchPath("/lessons/:id/quiz", pathname) ||
      matchPath("/lessons/:lessonId/quiz", pathname) ||
      matchPath("/whiteboard/:id", pathname) ||
      matchPath("/arena/:id", pathname) ||
      matchPath("/quiz-arena/:id", pathname) ||
      matchPath("/code-duel/:id", pathname) ||
      matchPath("/robot-arena/:id", pathname),
  );
}

function readInitialAiEnabled(): boolean {
  if (typeof window === "undefined") return true;
  try {
    return localStorage.getItem(AI_ENABLED_KEY) !== "false";
  } catch {
    return true;
  }
}

export function MascotProvider({ children }: { children: ReactNode }) {
  const location = useLocation();
  const [mode, setModeState] = useState<MascotMode>(readInitialMode);
  const [aiEnabled, setAiEnabledState] = useState<boolean>(readInitialAiEnabled);
  const [isSleeping, setIsSleeping] = useState(false);
  const [framePose, setFramePose] = useState<FramePose | null>(null);
  const [presence, setPresence] = useState<MascotPresence>("inside");
  const [statusLabel, setStatusLabel] = useState("Đang ở trong nhà");
  const [awayScenes, setAwayScenes] = useState<Record<string, string>>({});
  const [brainSnapshot, setBrainSnapshot] = useState<MascotBrainSnapshot | null>(null);
  const [snacks, setSnacks] = useState<SnackInventory>({ cookie: 0, matcha: 0, coffee: 0 });
  const [affection, setAffection] = useState<number>(0);
  const [energyPct, setEnergyPct] = useState<number>(80);
  const [placingSnack, setPlacingSnack] = useState<SnackId | null>(null);

  const anchorRef = useRef<HTMLElement | null>(null);
  const idleTimerRef = useRef<number | null>(null);
  const listenersRef = useRef<Set<MascotEventListener>>(new Set());
  const peersBySourceRef = useRef<Map<string, MascotPeer[]>>(new Map());
  const modeRef = useRef<MascotMode>(mode);
  modeRef.current = mode;

  const isFocusRoute = useMemo(() => checkFocusRoute(location.pathname), [location.pathname]);

  useEffect(() => {
    if (isFocusRoute || mode !== "active") {
      setPlacingSnack(null);
    }
  }, [isFocusRoute, mode]);

  useEffect(() => {
    setPlacingSnack(null);
  }, [location.pathname]);

  const setAnchorEl = useCallback((el: HTMLElement | null) => {
    anchorRef.current = el;
  }, []);

  const resetIdleTimer = useCallback(() => {
    setIsSleeping(false);
    if (idleTimerRef.current !== null) window.clearTimeout(idleTimerRef.current);
    if (modeRef.current === "off") return;
    idleTimerRef.current = window.setTimeout(() => {
      if (!document.hidden && modeRef.current !== "off") setIsSleeping(true);
    }, IDLE_SLEEP_MS);
  }, []);

  const setAiEnabled = useCallback((next: boolean) => {
    setAiEnabledState(next);
    try {
      localStorage.setItem(AI_ENABLED_KEY, String(next));
    } catch {
      /* ignore */
    }
  }, []);

  const setMode = useCallback((next: MascotMode) => {
    setModeState(next);
    modeRef.current = next;
    if (next === "off") {
      setFramePose(null);
      setPresence("inside");
      setStatusLabel("Đang ở trong nhà");
      setIsSleeping(false);
      if (idleTimerRef.current !== null) {
        window.clearTimeout(idleTimerRef.current);
        idleTimerRef.current = null;
      }
    }
    try {
      localStorage.setItem(MODE_KEY, next);
    } catch {
      /* ignore */
    }
  }, []);

  // Track idle sleep (2 min without pointer/key/scroll activity)
  useEffect(() => {
    if (mode === "off") return;
    resetIdleTimer();
    const opts: AddEventListenerOptions = { passive: true };
    window.addEventListener("pointerdown", resetIdleTimer, opts);
    window.addEventListener("keydown", resetIdleTimer, opts);
    window.addEventListener("scroll", resetIdleTimer, opts);
    return () => {
      if (idleTimerRef.current !== null) window.clearTimeout(idleTimerRef.current);
      window.removeEventListener("pointerdown", resetIdleTimer);
      window.removeEventListener("keydown", resetIdleTimer);
      window.removeEventListener("scroll", resetIdleTimer);
    };
  }, [mode, resetIdleTimer]);

  const registerPeers = useCallback((source: string, peers: Omit<MascotPeer, "source">[]) => {
    if (!peers.length) {
      peersBySourceRef.current.delete(source);
      return;
    }
    peersBySourceRef.current.set(
      source,
      peers.map((p) => ({ ...p, source })),
    );
  }, []);

  const getPeers = useCallback((): MascotPeer[] => {
    const dedup = new Map<string, MascotPeer>();
    for (const list of peersBySourceRef.current.values()) {
      for (const p of list) {
        if (!p.skin) continue;
        if (!dedup.has(p.id)) dedup.set(p.id, p);
      }
    }
    return Array.from(dedup.values());
  }, []);

  const subscribeEvents = useCallback((listener: MascotEventListener) => {
    listenersRef.current.add(listener);
    return () => {
      listenersRef.current.delete(listener);
    };
  }, []);

  const trigger = useCallback(
    (ev: MascotEvent) => {
      if (modeRef.current === "off") return;
      if (typeof document !== "undefined" && document.hidden) return;
      resetIdleTimer();
      for (const fn of listenersRef.current) {
        fn(ev);
      }
    },
    [resetIdleTimer],
  );

  useEffect(() => {
    const onCustom = (ev: Event) => {
      const detail = (ev as CustomEvent<MascotEvent>).detail;
      if (detail && typeof detail.type === "string") trigger(detail);
    };
    window.addEventListener(MASCOT_EVENT_NAME, onCustom);
    return () => {
      window.removeEventListener(MASCOT_EVENT_NAME, onCustom);
    };
  }, [trigger]);

  const setAwayScene = useCallback((source: string, label: string | null) => {
    setAwayScenes((prev) => {
      if (!label) {
        if (!(source in prev)) return prev;
        const next = { ...prev };
        delete next[source];
        return next;
      }
      if (prev[source] === label) return prev;
      return { ...prev, [source]: label };
    });
  }, []);

  const awayLabel = useMemo(() => Object.values(awayScenes)[0] ?? null, [awayScenes]);

  const value = useMemo<MascotContextValue>(
    () => ({
      mode,
      setMode,
      isFocusRoute,
      isSleeping,
      wakeUp: resetIdleTimer,
      framePose,
      setFramePose,
      presence,
      setPresence,
      statusLabel: awayLabel ?? statusLabel,
      setStatusLabel,
      awayLabel,
      setAwayScene,
      aiEnabled,
      setAiEnabled,
      brainSnapshot,
      setBrainSnapshot,
      snacks,
      setSnacks,
      affection,
      setAffection,
      energyPct,
      setEnergyPct,
      placingSnack,
      setPlacingSnack,
      anchorRef,
      setAnchorEl,
      registerPeers,
      getPeers,
      subscribeEvents,
      trigger,
    }),
    [mode, setMode, aiEnabled, setAiEnabled, brainSnapshot, snacks, affection, energyPct, placingSnack, isFocusRoute, isSleeping, resetIdleTimer, framePose, presence, statusLabel, awayLabel, setAwayScene, setAnchorEl, registerPeers, getPeers, subscribeEvents, trigger],
  );

  return <MascotContext.Provider value={value}>{children}</MascotContext.Provider>;
}

const NOOP_REF: RefObject<HTMLElement | null> = { current: null };

export function useMascot(): MascotContextValue {
  const ctx = useContext(MascotContext);
  if (!ctx) {
    return {
      mode: "active",
      setMode: () => {},
      isFocusRoute: false,
      isSleeping: false,
      wakeUp: () => {},
      framePose: null,
      setFramePose: () => {},
      presence: "inside",
      setPresence: () => {},
      statusLabel: "Đang ở trong nhà",
      setStatusLabel: () => {},
      awayLabel: null,
      setAwayScene: () => {},
      aiEnabled: true,
      setAiEnabled: () => {},
      brainSnapshot: null,
      setBrainSnapshot: () => {},
      snacks: { cookie: 0, matcha: 0, coffee: 0 },
      setSnacks: () => {},
      affection: 0,
      setAffection: () => {},
      energyPct: 80,
      setEnergyPct: () => {},
      placingSnack: null,
      setPlacingSnack: () => {},
      anchorRef: NOOP_REF,
      setAnchorEl: () => {},
      registerPeers: () => {},
      getPeers: () => [],
      subscribeEvents: () => () => {},
      trigger: dispatchMascotEvent,
    };
  }
  return ctx;
}
