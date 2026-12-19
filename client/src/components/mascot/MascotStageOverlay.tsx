import { useEffect, useRef } from "react";
import { useLocation } from "react-router-dom";
import { X } from "lucide-react";
import { useAuthContext } from "../../contexts/AuthContext";
import { useMascot, type MascotCommand, type MascotEvent, type MascotPresence } from "../../contexts/MascotContext";
import {
  MochiActor,
  clearFloatingBubbles,
  clearInsideDomOverrides,
  spawnDust,
  spawnFloatingBubble,
  spawnHearts,
  spawnRing,
  spawnSparkles,
  spawnSweat,
  spawnZzz,
  squashActor,
  tweenDom,
  waitMs,
  type FrameMoveId,
  type FramePose,
  type SocialSceneId,
  type WebMoveId,
} from "../../lib/mascot/actorEngine";
import {
  AC_LINES,
  ALL_SOCIAL_SCENES,
  ALL_WEB_MOVES,
  POKE_LINES,
  WA_LINES,
  attachActorInteractions,
  dropGravity,
  findSnackLandingSpot,
  getOutScale,
  getRimExtra,
  glideToNewPage,
  performMicroGlance,
  runAiAction,
  runConsolePeekError,
  runFeedSnack,
  runFrameMove,
  runSocialMeetup,
  runTopArrivalParade,
  runWalkToAndEatSnack,
  runWebMove,
  type AiMascotDecision,
  type DirectorCtx,
} from "../../lib/mascot/choreography";
import {
  AVATAR_FRAME_MAP,
  MASCOT_SKINS,
  MASCOT_SKIN_MAP,
  normalizeFrameId,
  normalizeMascotId,
  type MascotMode,
  type MochiExpr,
} from "../../lib/mascot/catalog";
import {
  buildBrainSnapshot,
  claimNewMilestone,
  classifyRoute,
  classifyViewportZone,
  createBrainState,
  findPeakActivitySlot,
  getPreferredZone,
  isVnWeekend,
  mergeBrainStates,
  pickPreferredMove,
  recordActiveDay,
  recordBrainFeedback,
  recordJournalEvent,
  recordZoneDrop,
  sanitizeBrainState,
  sanitizePopulationPrior,
  selectBrainIntent,
  serializeBrain,
  type BrainContextInput,
  type BrainDecision,
  type BrainIntent,
  type BrainOutcome,
  type BrainPhase,
  type BrainState,
  type JournalEventKind,
  type LearnableMoveId,
  type PopulationPrior,
  type RewardSignal,
} from "../../lib/mascot/brain";
import { MASCOT_SNACKS, type SnackId, type SnackInventory } from "../../lib/mascot/extras";
import {
  getAnchorRect,
  getSafeFloorBounds,
  hasBlockingOverlay,
  isTypingTarget,
  pickRandom,
} from "../../lib/mascot/surfaces";
import { socketSubscribe } from "../../lib/socket";
import { capturePageContext } from "../../lib/mascot/pageContext";
import api from "../../lib/api";

const WELCOME_SESSION_KEY = "codeclass.mascotWelcomed";
const BRAIN_STORAGE_PREFIX = "codeclass.mascotBrain.v1.";
const FRAME_CYCLE_MOVES: readonly FrameMoveId[] = ["peek-bottom", "sit-sill", "lurk-dark"];
const MAX_DROPPED_SNACKS = 3;

interface DroppedSnack {
  id: number;
  snackId: SnackId;
  emoji: string;
  name: string;
  energyGain: number;
  calmNightMin: number;
  wasFull?: boolean;
  x: number;
  y: number;
  anchoredEl: HTMLElement | null;
  anchoredOffsetX: number;
  el: HTMLElement;
}

type LifePhase = "inside-awake" | "inside-nap" | "sill" | "outside-play" | "outside-nap";
type NapSource = "voluntary" | "afk" | null;

const PHASE_META: Record<LifePhase, { presence: MascotPresence; label: string }> = {
  "inside-awake": { presence: "inside", label: "Trong nhà" },
  "inside-nap": { presence: "inside", label: "Đang ngủ" },
  sill: { presence: "sill", label: "Ngồi hóng gió" },
  "outside-play": { presence: "outside", label: "Đang đi dạo" },
  "outside-nap": { presence: "outside", label: "Đang chợp mắt" },
};

const MOVE_ENERGY_COST: Record<WebMoveId, number> = {
  jump: 8,
  walk: 6,
  climb: 10,
  hang: 11,
  peek: 6,
  code: 5,
  bounce: 13,
  push: 9,
  fly: 13,
  dance: 15,
  "sit-rest": -6,
  "nap-here": 0,
};

// Concrete move pools per high-level RL intent (excluding frog-hop "jump").
const STROLL_MOVES: readonly LearnableMoveId[] = ["walk", "climb", "push"];
const PLAY_MOVES: readonly LearnableMoveId[] = ["peek", "hang", "dance", "fly"];

const TIRED_HOME_LINES = [
  "Hơi mệt rồi, về ổ ngủ xíu nha~",
  "Mình về nhà sạc pin đã~",
  "Ngáp... đi ngủ chút thôi!",
];
const EXHAUSTED_LINES = [
  "Hết pin rồi... về ổ sạc xíu nha~",
  "Đuối quá, mình về ngủ đã~",
  "Mệt xỉu... cho mình nghỉ xíu!",
];
const LATE_NIGHT_LINES = [
  "Khuya rồi, chợp mắt xíu nha~",
  "Học xong nhớ ngủ sớm đó!",
  "Buồn ngủ quá... zzz",
];
const WAKE_UP_LINES = [
  "Dậy rồi! Đầy pin rồi!",
  "Ngủ ngon quá~",
  "Vươn vai nào! Học tiếp thôi!",
];
const CATNAP_WAKE_LINES = [
  "Ôi ngủ quên mất!",
  "Chợp mắt đã ghê~",
  "Tỉnh rồi! Chơi tiếp nào!",
];
const CASUAL_STEP_OUT_LINES = [
  "Ra dạo chút nhé!",
  "Gió mát quá~",
  "Xem cậu đang học gì nào!",
  "Đi khám phá trang này thôi!",
];

function isLateNight(): boolean {
  const h = new Date().getHours();
  return h >= 22 || h < 6;
}

function welcomeGreeting(shortName?: string): string {
  const h = new Date().getHours();
  const who = shortName ? ` ${shortName}` : "";
  if (h >= 5 && h < 11) return `Chào buổi sáng${who}! Code thôi!`;
  if (h >= 11 && h < 14) return `Chào buổi trưa${who}!`;
  if (h >= 22 || h < 5) return `Khuya rồi${who}, học xong nhớ ngủ sớm nhé!`;
  return `Chào${who || " cậu"}! Học vui nhé!`;
}

function parseUnlockedMascots(raw: string | undefined): string[] {
  if (!raw) return [];
  try {
    const arr = JSON.parse(raw);
    if (!Array.isArray(arr)) return [];
    return arr.filter((x): x is string => typeof x === "string" && Boolean(MASCOT_SKIN_MAP[x]));
  } catch {
    return [];
  }
}

function normalizeSnackInventory(raw: unknown): SnackInventory {
  const obj = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const clampCount = (v: unknown) => {
    const n = Number(v);
    return Number.isFinite(n) && n > 0 ? Math.min(99, Math.floor(n)) : 0;
  };
  return { cookie: clampCount(obj.cookie), matcha: clampCount(obj.matcha), coffee: clampCount(obj.coffee) };
}

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || !window.matchMedia) return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Viewport-level autonomous mascot companion director mounted once inside Layout.
 * Runs an energy-based life-cycle (inside-awake, inside-nap, sill, outside-play, outside-nap)
 * on at most 1-2 imperative MochiActor instances inside rAF (0 React re-renders/sec).
 * Returns null with zero listeners/timers when no mascot is equipped or mode is "off".
 */
export function MascotStageOverlay({ hidden = false }: { hidden?: boolean }) {
  const { user } = useAuthContext();
  const location = useLocation();
  const {
    mode,
    setMode,
    aiEnabled,
    setBrainSnapshot,
    snacks,
    setSnacks,
    setAffection,
    setEnergyPct,
    placingSnack,
    setPlacingSnack,
    isFocusRoute,
    isSleeping,
    wakeUp,
    setFramePose,
    setPresence,
    setStatusLabel,
    anchorRef,
    registerPeers,
    getPeers,
    subscribeEvents,
  } = useMascot();

  const mascotId = normalizeMascotId(user?.selectedMascot);
  const frameId = normalizeFrameId(user?.selectedFrame);
  const enabled = Boolean(mascotId) && mode !== "off";

  // Students only have "Dạo web" (active) and "Trong khung" (calm); migrate any legacy saved "off" -> "calm".
  useEffect(() => {
    if (user?.role === "student" && mode === "off") {
      setMode("calm");
    }
  }, [user?.role, mode, setMode]);

  const actorLayerRef = useRef<HTMLDivElement | null>(null);
  const fxLayerRef = useRef<HTMLDivElement | null>(null);
  const primaryRef = useRef<MochiActor | null>(null);
  const visitorRef = useRef<MochiActor | null>(null);

  // Choreography & timing refs
  const seqRef = useRef(0);
  const busyRef = useRef(false);
  const cursorRef = useRef<{ x: number; y: number } | null>(null);
  const zzzTimerRef = useRef<number | null>(null);
  const roamTimerRef = useRef<number | null>(null);
  const microTimerRef = useRef<number | null>(null);
  const insideResetTimerRef = useRef<number | null>(null);
  const routeGlideTimerRef = useRef<number | null>(null);
  const aiTimerRef = useRef<number | null>(null);
  const aiErrorTimerRef = useRef<number | null>(null);
  const aiInFlightRef = useRef(false);
  const aiAvailableRef = useRef<boolean | null>(null);
  const aiStatusCheckedAtRef = useRef(0);
  const lastAiCallAtRef = useRef(0);
  const lastKeyAtRef = useRef(0);
  const lastPointerAtRef = useRef(Date.now());
  const recentAiMsgsRef = useRef<string[]>([]);

  // Lightweight RL brain refs (0 React re-renders inside rAF)
  const brainRef = useRef<BrainState | null>(null);
  const brainUserIdRef = useRef<string | null>(null);
  const prevUidRef = useRef<string | null>(null);
  const brainDirtyRef = useRef(false);
  const brainSyncedAtRef = useRef<number | null>(null);
  const brainSyncTimerRef = useRef<number | null>(null);
  const pendingDecisionRef = useRef<BrainDecision | null>(null);
  const lastDecisionRef = useRef<BrainDecision | null>(null);
  const focusHeatRef = useRef({ value: 0, at: Date.now() });
  const recentOutcomeRef = useRef<{ kind: BrainOutcome; at: number }>({ kind: "none", at: 0 });
  const typedOverFlagRef = useRef(false);
  const lastHoverRewardAtRef = useRef(0);
  const aiSpokenTimerRef = useRef<number | null>(null);
  const pokeConfirmTimerRef = useRef<number | null>(null);
  const milestoneTimerRef = useRef<number | null>(null);
  const prevModeForBrainRef = useRef<MascotMode>(mode);
  const waStreakRef = useRef(0);
  const isClassDayRef = useRef(false);
  const populationPriorRef = useRef<PopulationPrior | null>(null);

  // Autonomous pet brain refs (0 React re-renders during ticks)
  const lifePhaseRef = useRef<LifePhase>("inside-awake");
  const presenceRef = useRef<MascotPresence>("inside");
  const napSourceRef = useRef<NapSource>(null);
  const energyRef = useRef<number>(72 + Math.random() * 16);
  const lastEnergyAtRef = useRef<number>(Date.now());
  const lastReportedEnergyRef = useRef<number>(80);
  const calmNightUntilRef = useRef<number>(0);
  const lastLangReactAtRef = useRef<number>(0);
  const lastConsolePeekAtRef = useRef<number>(0);
  const snacksRef = useRef<SnackInventory>(snacks);
  snacksRef.current = snacks;
  const droppedSnacksRef = useRef<DroppedSnack[]>([]);
  const dropInFlightRef = useRef<number>(0);
  const pendingSnackCountsRef = useRef<Partial<Record<SnackId, number>>>({});
  const feastRunningRef = useRef<boolean>(false);
  const snackSeqRef = useRef<number>(0);
  const snackRetryTimerRef = useRef<number | null>(null);
  const wakeThresholdRef = useRef<number>(86);
  const firstTickRef = useRef<boolean>(true);
  const lastMoveRef = useRef<WebMoveId | null>(null);
  const frameCycleIdxRef = useRef(0);
  const webMoveIdxRef = useRef(0);
  const socialIdxRef = useRef(0);
  const lastRewardAtRef = useRef(0);
  const lastCodeRunAtRef = useRef(0);
  const lastCodeJournalAtRef = useRef(0);
  const lastVisitedPeerRef = useRef<{ key: string; at: number } | null>(null);
  const reducedRef = useRef(prefersReducedMotion());

  const modeRef = useRef(mode);
  const aiEnabledRef = useRef(aiEnabled);
  const focusRef = useRef(isFocusRoute);
  const hiddenRef = useRef(hidden);
  const frameIdRef = useRef(frameId);
  const mascotIdRef = useRef(mascotId);
  const userRef = useRef(user);
  const pathnameRef = useRef(location.pathname);
  const prevSleepingRef = useRef(isSleeping);
  const enabledRef = useRef(enabled);

  modeRef.current = mode;
  aiEnabledRef.current = aiEnabled;
  focusRef.current = isFocusRoute;
  hiddenRef.current = hidden;
  frameIdRef.current = frameId;
  mascotIdRef.current = mascotId;
  userRef.current = user;
  pathnameRef.current = location.pathname;
  enabledRef.current = enabled;

  const syncEnergyPct = (force = false) => {
    const stepped = Math.max(0, Math.min(100, Math.round(energyRef.current / 5) * 5));
    if (force || Math.abs(stepped - lastReportedEnergyRef.current) >= 5) {
      lastReportedEnergyRef.current = stepped;
      setEnergyPct(stepped);
    }
  };

  const syncEnergy = () => {
    const now = Date.now();
    const dt = Math.max(0, Math.min(300, (now - lastEnergyAtRef.current) / 1000));
    lastEnergyAtRef.current = now;
    if (dt <= 0) return;
    const phase = lifePhaseRef.current;
    const night = isLateNight();
    let rate = 0;
    if (phase === "inside-nap") rate = 2.4;
    else if (phase === "outside-nap") rate = 2.2;
    else if (phase === "inside-awake") rate = night ? 1.4 : 1.8;
    else if (phase === "sill") rate = night ? 0.5 : 0.8;
    if (rate !== 0) {
      energyRef.current = Math.max(0, Math.min(100, energyRef.current + rate * dt));
    }
    primaryRef.current?.setEnergy(energyRef.current);
    syncEnergyPct();
  };

  const spendEnergy = (amount: number) => {
    syncEnergy();
    const mult = amount > 0 && isLateNight() && Date.now() >= calmNightUntilRef.current ? 1.25 : 1;
    energyRef.current = Math.max(0, Math.min(100, energyRef.current - amount * mult));
    primaryRef.current?.setEnergy(energyRef.current);
    syncEnergyPct();
  };

  const updatePresence = (next: MascotPresence) => {
    primaryRef.current?.el.classList.toggle("is-on-sill", next === "sill");
    if (presenceRef.current === next) return;
    presenceRef.current = next;
    setPresence(next);
  };

  const updateLifePhase = (next: LifePhase) => {
    syncEnergy();
    if (lifePhaseRef.current === next) return;
    lifePhaseRef.current = next;
    const meta = PHASE_META[next];
    updatePresence(meta.presence);
    setStatusLabel(meta.label);
  };

  const canGoOutside = (ignoreTyping = false): boolean => {
    if (modeRef.current !== "active") return false;
    if (focusRef.current || hiddenRef.current || reducedRef.current) return false;
    if (typeof document !== "undefined" && document.hidden) return false;
    if (!ignoreTyping && isTypingTarget()) return false;
    if (hasBlockingOverlay()) return false;
    return true;
  };

  const stopZzz = () => {
    if (zzzTimerRef.current !== null) {
      window.clearInterval(zzzTimerRef.current);
      zzzTimerRef.current = null;
    }
  };

  const startZzz = (getPos: () => { x: number; y: number } | null) => {
    stopZzz();
    const emit = () => {
      if (document.hidden || !fxLayerRef.current) return;
      const p = getPos();
      if (p) spawnZzz(fxLayerRef.current, p.x, p.y);
    };
    emit();
    zzzTimerRef.current = window.setInterval(emit, 1450);
  };

  const clearInsideResetTimer = () => {
    if (insideResetTimerRef.current !== null) {
      window.clearTimeout(insideResetTimerRef.current);
      insideResetTimerRef.current = null;
    }
  };

  const destroyVisitorNow = () => {
    if (visitorRef.current) {
      visitorRef.current.destroy();
      visitorRef.current = null;
    }
  };

  const cancelCurrent = () => {
    seqRef.current++;
    busyRef.current = false;
    clearInsideResetTimer();
    if (routeGlideTimerRef.current !== null) {
      window.clearTimeout(routeGlideTimerRef.current);
      routeGlideTimerRef.current = null;
    }
    stopZzz();
    primaryRef.current?.cancel();
    destroyVisitorNow();
    clearInsideDomOverrides(anchorRef.current);
  };

  const makeCtx = (sid: number): DirectorCtx | null => {
    const actorLayer = actorLayerRef.current;
    const fxLayer = fxLayerRef.current;
    const primary = primaryRef.current;
    if (!actorLayer || !fxLayer || !primary) return null;
    return {
      actorLayer,
      fxLayer,
      primary,
      getAnchorEl: () => anchorRef.current,
      hasCustomRim: () => Boolean(frameIdRef.current && AVATAR_FRAME_MAP[frameIdRef.current]?.customRim),
      setFramePose: (pose: FramePose | null) => {
        if (seqRef.current !== sid && pose !== null) return;
        setFramePose(pose);
      },
      setPresence: (next) => {
        updatePresence(next);
        if (next === "outside" && lifePhaseRef.current !== "outside-nap") {
          lifePhaseRef.current = "outside-play";
          setStatusLabel(PHASE_META["outside-play"].label);
        } else if (next === "sill") {
          lifePhaseRef.current = "sill";
          setStatusLabel(PHASE_META.sill.label);
        } else if (next === "inside" && lifePhaseRef.current !== "inside-nap") {
          lifePhaseRef.current = "inside-awake";
          setStatusLabel(PHASE_META["inside-awake"].label);
        }
      },
      getPresence: () => presenceRef.current,
      getCursor: () => cursorRef.current,
      isAlive: () => seqRef.current === sid,
      setVisitor: (actor) => {
        visitorRef.current = actor;
      },
      startZzzLoop: startZzz,
      stopZzzLoop: stopZzz,
    };
  };

  const onAutonomousTickRef = useRef<() => void>(() => {});

  const scheduleNext = (overrideMs?: number) => {
    if (roamTimerRef.current !== null) {
      window.clearTimeout(roamTimerRef.current);
      roamTimerRef.current = null;
    }
    if (!enabledRef.current) return;
    let delay = overrideMs;
    if (delay === undefined) {
      syncEnergy();
      const phase = lifePhaseRef.current;
      const pace = brainRef.current?.pacing ?? 1.0;
      if ((phase === "outside-play" || phase === "sill") && energyRef.current <= 18) delay = 1_200 + Math.random() * 600;
      else if (phase === "outside-play") delay = (10_500 + Math.random() * 8_000) * pace;
      else if (phase === "sill") delay = (12_500 + Math.random() * 9_500) * pace;
      else if (phase === "inside-nap" || phase === "outside-nap") delay = 6_000;
      else if (energyRef.current >= 78) delay = (14_000 + Math.random() * 12_000) * pace;
      else delay = (22_000 + Math.random() * 16_000) * pace;
    }
    roamTimerRef.current = window.setTimeout(() => {
      roamTimerRef.current = null;
      onAutonomousTickRef.current();
    }, delay);
  };

  const pickPeerForMeetup = (allowFriendlyGuest: boolean): { skin: string; name: string } | null => {
    const u = userRef.current;
    const mySkin = mascotIdRef.current;
    const peers = getPeers().filter((p) => p.id !== u?.id && Boolean(normalizeMascotId(p.skin)));
    const distinctPeers = peers.filter((p) => normalizeMascotId(p.skin) !== mySkin);
    const pool = distinctPeers.length ? distinctPeers : peers;
    if (pool.length) {
      const picked = pickRandom(pool)!;
      return { skin: picked.skin, name: picked.name };
    }
    const owned = parseUnlockedMascots(u?.unlockedMascots).filter((id) => id !== mySkin);
    if (owned.length) {
      const skinId = pickRandom(owned)!;
      return { skin: skinId, name: MASCOT_SKIN_MAP[skinId]?.name || "Mochi" };
    }
    if (allowFriendlyGuest) {
      const pool = MASCOT_SKINS.filter((s) => s.id !== mySkin);
      const guest = pickRandom(pool) ?? MASCOT_SKINS[0];
      return { skin: guest.id, name: "Bạn ghé thăm" };
    }
    return null;
  };

  const clearAiSpokenTimer = () => {
    if (aiSpokenTimerRef.current !== null) {
      window.clearTimeout(aiSpokenTimerRef.current);
      aiSpokenTimerRef.current = null;
    }
  };

  const sampleFocusHeat = (now = Date.now()): number => {
    const dt = Math.max(0, now - focusHeatRef.current.at);
    return focusHeatRef.current.value * Math.pow(0.5, dt / 12_000);
  };

  const saveBrainLocal = (uid: string, brain: BrainState) => {
    try {
      localStorage.setItem(`${BRAIN_STORAGE_PREFIX}${uid}`, serializeBrain(brain));
    } catch {
      /* ignore quota */
    }
  };

  const clearPokeConfirmTimer = () => {
    if (pokeConfirmTimerRef.current !== null) {
      window.clearTimeout(pokeConfirmTimerRef.current);
      pokeConfirmTimerRef.current = null;
    }
  };

  const maybeCelebrateMilestone = (delayMs = 0) => {
    const b = brainRef.current;
    if (!b || !enabledRef.current || focusRef.current || hiddenRef.current) return;
    const hit = claimNewMilestone(b);
    if (!hit) return;
    publishBrainSnapshot();
    scheduleBrainSync();
    const fire = () => {
      if (!enabledRef.current || focusRef.current || hiddenRef.current) return;
      showCalmReaction("excited", hit.message, 4200, "ring");
    };
    if (delayMs > 0) {
      if (milestoneTimerRef.current !== null) window.clearTimeout(milestoneTimerRef.current);
      milestoneTimerRef.current = window.setTimeout(() => {
        milestoneTimerRef.current = null;
        fire();
      }, delayMs);
    } else {
      fire();
    }
  };

  const publishBrainSnapshot = () => {
    const b = brainRef.current;
    setBrainSnapshot(
      b ? buildBrainSnapshot(b, lastDecisionRef.current, brainSyncedAtRef.current, populationPriorRef.current) : null,
    );
  };

  const syncBrainToServerNow = async (force = false) => {
    const uid = brainUserIdRef.current;
    const b = brainRef.current;
    if (!uid || !b) return;
    if (!force && !brainDirtyRef.current) return;
    try {
      const res = await api.put("/mascot-ai/brain", { brain: b, force });
      if (brainUserIdRef.current !== uid) return;
      if (res.data?.skipped !== "throttled") {
        brainDirtyRef.current = false;
        brainSyncedAtRef.current = Date.now();
        publishBrainSnapshot();
      }
    } catch {
      /* keep dirty for next debounced retry; localStorage already has latest */
    }
  };

  const scheduleBrainSync = (immediate = false) => {
    const uid = brainUserIdRef.current;
    const b = brainRef.current;
    if (!uid || !b) return;
    brainDirtyRef.current = true;
    saveBrainLocal(uid, b);
    if (brainSyncTimerRef.current !== null) {
      window.clearTimeout(brainSyncTimerRef.current);
      brainSyncTimerRef.current = null;
    }
    if (immediate) {
      void syncBrainToServerNow(false);
      return;
    }
    brainSyncTimerRef.current = window.setTimeout(() => {
      brainSyncTimerRef.current = null;
      void syncBrainToServerNow(false);
    }, 22_000);
  };

  const flushBrainKeepalive = () => {
    const uid = brainUserIdRef.current;
    const b = brainRef.current;
    if (!uid || !b || !brainDirtyRef.current) return;
    saveBrainLocal(uid, b);
    try {
      const token = localStorage.getItem("token");
      if (!token) return;
      void fetch("/api/mascot-ai/brain", {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ brain: b }),
        keepalive: true,
      }).catch(() => {});
    } catch {
      /* ignore */
    }
  };

  const ensureBrain = (): BrainState | null => {
    const uid = userRef.current?.id;
    if (!uid) return null;
    if (brainRef.current && brainUserIdRef.current === uid) return brainRef.current;
    let loaded: BrainState | null = null;
    try {
      const raw = localStorage.getItem(`${BRAIN_STORAGE_PREFIX}${uid}`);
      if (raw) loaded = sanitizeBrainState(JSON.parse(raw), mascotIdRef.current);
    } catch {
      /* ignore */
    }
    const brain = loaded ?? createBrainState(mascotIdRef.current);
    brainRef.current = brain;
    brainUserIdRef.current = uid;
    return brain;
  };

  const logJournal = (kind: JournalEventKind, delta = 1) => {
    const brain = ensureBrain();
    if (!brain) return;
    const now = new Date();
    recordJournalEvent(brain, kind, now.getHours() + now.getMinutes() / 60, now.getTime(), delta);
  };

  const applyBrainFeedback = (
    signal: RewardSignal,
    opts?: Parameters<typeof recordBrainFeedback>[3],
  ) => {
    const brain = ensureBrain();
    if (!brain) return;
    recordBrainFeedback(brain, signal, pendingDecisionRef.current, opts);
    publishBrainSnapshot();
    scheduleBrainSync();
  };

  const bumpFocusHeat = (amount: number) => {
    const now = Date.now();
    const next = Math.min(1, sampleFocusHeat(now) + amount);
    focusHeatRef.current = { value: next, at: now };
    const pending = pendingDecisionRef.current;
    if (
      next >= 0.72 &&
      !typedOverFlagRef.current &&
      pending &&
      (pending.intent === "play" || pending.intent === "ai_comment") &&
      now - pending.at <= 18_000
    ) {
      typedOverFlagRef.current = true;
      applyBrainFeedback("typed_over_noisy");
    }
  };

  const resetUserBrain = async () => {
    const uid = userRef.current?.id;
    if (!uid) return;
    if (brainSyncTimerRef.current !== null) {
      window.clearTimeout(brainSyncTimerRef.current);
      brainSyncTimerRef.current = null;
    }
    clearAiSpokenTimer();
    const fresh = createBrainState(mascotIdRef.current);
    brainRef.current = fresh;
    brainUserIdRef.current = uid;
    pendingDecisionRef.current = null;
    lastDecisionRef.current = null;
    brainDirtyRef.current = false;
    saveBrainLocal(uid, fresh);
    try {
      await api.delete("/mascot-ai/brain");
      brainSyncedAtRef.current = Date.now();
    } catch {
      brainSyncedAtRef.current = null;
    }
    publishBrainSnapshot();
  };

  const pickMoveFromPool = (pool: readonly LearnableMoveId[], brain: BrainState | null): LearnableMoveId => {
    const chosen = brain
      ? pickPreferredMove(brain, pool, lastMoveRef.current)
      : (() => {
          const filtered = pool.filter((m) => m !== lastMoveRef.current);
          return pickRandom(filtered.length ? filtered : pool) ?? "walk";
        })();
    lastMoveRef.current = chosen;
    return chosen;
  };

  const showFrameBubble = (text: string, durationMs = 2000) => {
    const fxLayer = fxLayerRef.current;
    const r = getAnchorRect(anchorRef.current);
    if (!r || !fxLayer || !text) return;
    const rim = getRimExtra(r, Boolean(frameIdRef.current && AVATAR_FRAME_MAP[frameIdRef.current]?.customRim));
    spawnFloatingBubble(fxLayer, r.cx, r.top, text, durationMs, {
      place: "below",
      belowY: r.bottom + rim + 10,
    });
  };

  /** Shows a brief expression + floating bubble anchored at the Topbar frame (or active roaming mascot). */
  const showCalmReaction = (
    expr: MochiExpr,
    bubble: string | undefined,
    durationMs: number,
    fx?: "sparkles" | "hearts" | "ring" | null,
  ) => {
    const primary = primaryRef.current;
    const fxLayer = fxLayerRef.current;
    if (primary?.visible && presenceRef.current !== "inside") {
      napSourceRef.current = null;
      stopZzz();
      if (lifePhaseRef.current === "outside-nap") updateLifePhase("outside-play");
      primary.rot = 0;
      primary.setExpr(expr);
      primary.sync();
      if (bubble) primary.say(bubble, durationMs);
      if (fxLayer && fx) {
        const fy = primary.y - 44 * primary.scale;
        if (fx === "hearts") spawnHearts(fxLayer, primary.x, fy, 4);
        else if (fx === "ring") {
          spawnRing(fxLayer, primary.x, fy, "#facc15");
          spawnSparkles(fxLayer, primary.x, fy, 8);
        } else spawnSparkles(fxLayer, primary.x, fy, 6);
      }
      clearInsideResetTimer();
      insideResetTimerRef.current = window.setTimeout(() => {
        if (primaryRef.current && primaryRef.current.expr === expr && !primaryRef.current.dragging) {
          primaryRef.current.setExpr(presenceRef.current === "sill" ? "sit" : "idle");
        }
      }, durationMs);
      return;
    }

    const wasVoluntaryNap = lifePhaseRef.current === "inside-nap" && napSourceRef.current === "voluntary";
    if (!wasVoluntaryNap) {
      setFramePose({ occupied: true, expr, lurk: false, shade: 1, yRatio: 0.88, scaleMul: 1 });
    }
    const r = getAnchorRect(anchorRef.current);
    if (r && fxLayer) {
      if (bubble) showFrameBubble(bubble, durationMs);
      if (fx === "hearts") spawnHearts(fxLayer, r.cx, r.bottom, 4);
      else if (fx === "ring") {
        spawnRing(fxLayer, r.cx, r.cy, "#facc15");
        spawnSparkles(fxLayer, r.cx, r.bottom, 8);
      } else if (fx === "sparkles") spawnSparkles(fxLayer, r.cx, r.bottom, 5);
    }
    clearInsideResetTimer();
    insideResetTimerRef.current = window.setTimeout(() => {
      if (!busyRef.current && lifePhaseRef.current === "inside-awake") {
        setFramePose(null);
      }
    }, durationMs);
  };

  /** Runs an exclusive choreographed sequence safely and schedules the next autonomous tick on completion. */
  const runExclusive = async (
    fn: (ctx: DirectorCtx) => Promise<void>,
    opts: { nextDelayMs?: number; skipSchedule?: boolean } = {},
  ) => {
    cancelCurrent();
    const sid = seqRef.current;
    const ctx = makeCtx(sid);
    if (!ctx) return;
    busyRef.current = true;
    try {
      await fn(ctx);
    } finally {
      if (seqRef.current === sid) {
        busyRef.current = false;
        if (!opts.skipSchedule) scheduleNext(opts.nextDelayMs);
      }
    }
  };

  const clearDroppedSnacks = () => {
    if (snackRetryTimerRef.current !== null) {
      window.clearTimeout(snackRetryTimerRef.current);
      snackRetryTimerRef.current = null;
    }
    for (const item of droppedSnacksRef.current) {
      item.el.remove();
    }
    droppedSnacksRef.current = [];
  };

  const suppressNextPageClick = () => {
    const swallow = (ev: MouseEvent) => {
      if (ev.target instanceof Element && ev.target.closest("[data-mascot-snack-ui], header")) return;
      ev.preventDefault();
      ev.stopPropagation();
    };
    window.addEventListener("click", swallow, { capture: true, once: true });
    window.setTimeout(() => {
      window.removeEventListener("click", swallow, { capture: true });
    }, 280);
  };

  const creditSnackReward = (data: {
    snacks: SnackInventory;
    affection: number;
    energyGain: number;
    calmNightMin?: number;
  }) => {
    const normalized = normalizeSnackInventory(data.snacks);
    snacksRef.current = normalized;
    setSnacks(normalized);
    setAffection(Math.max(0, Math.round(data.affection)));
    napSourceRef.current = null;
    stopZzz();
    syncEnergy();
    energyRef.current = Math.min(100, energyRef.current + data.energyGain);
    primaryRef.current?.setEnergy(energyRef.current);
    syncEnergyPct(true);
    if (data.calmNightMin && data.calmNightMin > 0) {
      calmNightUntilRef.current = Math.max(calmNightUntilRef.current, Date.now() + data.calmNightMin * 60_000);
    }
    logJournal("snacks");
    applyBrainFeedback("poke", { overrideReward: 0.75 });
  };

  const kickSnackFeastLoop = () => {
    if (feastRunningRef.current) return;
    if (droppedSnacksRef.current.length === 0) return;
    if (!enabledRef.current || modeRef.current !== "active" || focusRef.current || hiddenRef.current || reducedRef.current) {
      clearDroppedSnacks();
      return;
    }
    if (primaryRef.current?.dragging || hasBlockingOverlay()) return;

    feastRunningRef.current = true;
    firstTickRef.current = false;
    void runExclusive(async (ctx) => {
      let isFirstInBatch = true;
      try {
        while (ctx.isAlive()) {
          droppedSnacksRef.current = droppedSnacksRef.current.filter((s) => s.el.isConnected);
          if (droppedSnacksRef.current.length === 0) break;

          const p = ctx.primary;
          const anchor = getAnchorRect(anchorRef.current);
          const refX = p.visible && presenceRef.current === "outside" ? p.x : (anchor?.cx ?? (window.innerWidth || 1024) - 48);
          const refY = p.visible && presenceRef.current === "outside" ? p.y : (anchor?.bottom ?? 48);

          let nearest = droppedSnacksRef.current[0];
          let bestDist = Math.hypot(nearest.x - refX, nearest.y - refY);
          for (let i = 1; i < droppedSnacksRef.current.length; i++) {
            const cand = droppedSnacksRef.current[i];
            const d = Math.hypot(cand.x - refX, cand.y - refY);
            if (d < bestDist) {
              bestDist = d;
              nearest = cand;
            }
          }

          napSourceRef.current = null;
          stopZzz();
          const ate = await runWalkToAndEatSnack(ctx, {
            snackId: nearest.snackId,
            x: nearest.x,
            y: nearest.y,
            emoji: nearest.emoji,
            name: nearest.name,
            energyGain: nearest.energyGain,
            calmNightMin: nearest.calmNightMin,
            isFull: nearest.wasFull ?? false,
            el: nearest.el,
            anchoredEl: nearest.anchoredEl,
            anchoredOffsetX: nearest.anchoredOffsetX,
            isFirstInBatch,
            hasMoreAfter: droppedSnacksRef.current.length > 1,
            onConsumed: () => {
              droppedSnacksRef.current = droppedSnacksRef.current.filter((item) => item.id !== nearest.id);
            },
          });
          if (!ate || !ctx.isAlive()) break;
          updateLifePhase("outside-play");
          isFirstInBatch = false;
        }
      } finally {
        feastRunningRef.current = false;
        if (primaryRef.current?.expr === "eat") {
          primaryRef.current.setExpr(
            energyRef.current <= 20 ? "tired" : presenceRef.current === "sill" ? "sit" : "idle",
          );
        }
        if (
          droppedSnacksRef.current.length > 0 &&
          enabledRef.current &&
          modeRef.current === "active" &&
          !focusRef.current &&
          !hiddenRef.current
        ) {
          if (snackRetryTimerRef.current !== null) window.clearTimeout(snackRetryTimerRef.current);
          snackRetryTimerRef.current = window.setTimeout(() => {
            snackRetryTimerRef.current = null;
            if (!busyRef.current && !primaryRef.current?.dragging) kickSnackFeastLoop();
          }, 1800);
        }
      }
    });
  };

  const dropSnackAt = async (snackId: SnackId, clientX: number, clientY: number) => {
    if (!enabledRef.current || modeRef.current !== "active" || focusRef.current || hiddenRef.current) {
      setPlacingSnack(null);
      return;
    }
    const pendingForId = pendingSnackCountsRef.current[snackId] ?? 0;
    if ((snacksRef.current[snackId] ?? 0) - pendingForId <= 0) {
      setPlacingSnack(null);
      return;
    }
    if (droppedSnacksRef.current.length + dropInFlightRef.current >= MAX_DROPPED_SNACKS) {
      setPlacingSnack(null);
      showCalmReaction("surprised", "Nhiều bánh quá, đợi mình ăn bớt nha~", 1800);
      return;
    }

    pendingSnackCountsRef.current[snackId] = pendingForId + 1;
    dropInFlightRef.current += 1;
    try {
      const res = await api.post<{
        snackId: SnackId;
        emoji: string;
        name: string;
        energyGain: number;
        calmNightMin?: number;
        snacks: SnackInventory;
        affection: number;
      }>("/mascot-ai/snacks/feed", { snackId });

      const data = res.data;
      const wasFullBeforeDrop = energyRef.current >= 99;
      creditSnackReward(data);
      const remaining = data.snacks?.[snackId] ?? 0;

      const fxLayer = fxLayerRef.current;
      if (!fxLayer || reducedRef.current || modeRef.current !== "active" || focusRef.current || hiddenRef.current) {
        if (remaining <= 0) setPlacingSnack(null);
        if (lifePhaseRef.current === "inside-nap") updateLifePhase("inside-awake");
        showCalmReaction("eat", `${data.emoji} +${data.energyGain} pin! Ngon quá~`, 2400, "hearts");
        return;
      }

      const spot = findSnackLandingSpot(clientX, clientY);
      const el = document.createElement("div");
      el.className = "mochi-dropped-snack";
      el.setAttribute("data-testid", "mochi-dropped-snack");
      el.setAttribute("data-snack-id", snackId);
      el.style.left = `${spot.x}px`;
      el.style.top = `${spot.startY}px`;

      const shadow = document.createElement("span");
      shadow.className = "mochi-snack-shadow";
      const emojiSpan = document.createElement("span");
      emojiSpan.className = "mochi-snack-emoji";
      emojiSpan.textContent = data.emoji;
      const aroma1 = document.createElement("span");
      aroma1.className = "mochi-snack-aroma";
      aroma1.textContent = "~";
      const aroma2 = document.createElement("span");
      aroma2.className = "mochi-snack-aroma d2";
      aroma2.textContent = "~";
      el.append(shadow, emojiSpan, aroma1, aroma2);
      fxLayer.appendChild(el);

      const item: DroppedSnack = {
        id: ++snackSeqRef.current,
        snackId,
        emoji: data.emoji,
        name: data.name,
        energyGain: data.energyGain,
        calmNightMin: data.calmNightMin ?? 0,
        wasFull: wasFullBeforeDrop,
        x: spot.x,
        y: spot.landY,
        anchoredEl: spot.anchoredEl,
        anchoredOffsetX: spot.anchoredOffsetX,
        el,
      };
      droppedSnacksRef.current = [...droppedSnacksRef.current, item];

      if (remaining <= 0 || droppedSnacksRef.current.length >= MAX_DROPPED_SNACKS) {
        setPlacingSnack(null);
      }

      const fallDist = Math.max(0, spot.landY - spot.startY);
      if (fallDist > 6) {
        const dur = Math.max(150, Math.min(440, Math.round(Math.sqrt(fallDist) * 20)));
        await tweenDom(dur, () => el.isConnected, (t) => {
          el.style.top = `${spot.startY + fallDist * t * t}px`;
        });
      }
      if (!el.isConnected) return;
      el.style.top = `${item.y}px`;
      el.classList.add("is-landed");
      if (fxLayerRef.current) spawnDust(fxLayerRef.current, item.x, item.y);
      kickSnackFeastLoop();
    } catch {
      setPlacingSnack(null);
    } finally {
      const curPend = pendingSnackCountsRef.current[snackId] ?? 0;
      if (curPend <= 1) delete pendingSnackCountsRef.current[snackId];
      else pendingSnackCountsRef.current[snackId] = curPend - 1;
      dropInFlightRef.current = Math.max(0, dropInFlightRef.current - 1);
    }
  };

  const dropSnackAtRef = useRef(dropSnackAt);
  dropSnackAtRef.current = dropSnackAt;

  const snapHomeImmediately = (keepNap = false) => {
    cancelCurrent();
    primaryRef.current?.setVisible(false);
    primaryRef.current?.say("");
    clearFloatingBubbles(fxLayerRef.current);
    if (keepNap && lifePhaseRef.current === "inside-nap") {
      setFramePose({ occupied: true, expr: "sleep", lurk: false, shade: 0.94, yRatio: 0.9, scaleMul: 0.98 });
      return;
    }
    napSourceRef.current = null;
    setFramePose(null);
    updateLifePhase("inside-awake");
  };

  const enterInsideNap = (source: Exclude<NapSource, null>, bubble?: string, dive = false, tired = false) => {
    napSourceRef.current = source;
    wakeThresholdRef.current = 82 + Math.random() * 14;
    if (reducedRef.current || hiddenRef.current) {
      snapHomeImmediately();
      updateLifePhase("inside-nap");
      setFramePose({ occupied: true, expr: "sleep", lurk: false, shade: 0.94, yRatio: 0.9, scaleMul: 0.98 });
      if (bubble) showFrameBubble(bubble, 1900);
      scheduleNext(5_000);
      return;
    }
    void runExclusive(async (ctx) => {
      if (presenceRef.current !== "inside") {
        await runFrameMove(ctx, dive && !tired ? "dive-in" : "walk-in", { bubble: bubble ?? "", silent: !bubble, tired });
        if (!ctx.isAlive()) return;
      } else if (bubble) {
        showFrameBubble(bubble, 1800);
      }
      updateLifePhase("inside-nap");
      await runFrameMove(ctx, "sleep-inside");
    });
  };

  const sendHome = (dive = false, silent = false) => {
    napSourceRef.current = null;
    if (presenceRef.current === "inside" && !primaryRef.current?.visible) {
      updateLifePhase("inside-awake");
      setFramePose(null);
      return;
    }
    if (reducedRef.current || hiddenRef.current) {
      snapHomeImmediately();
      return;
    }
    void runExclusive(async (ctx) => {
      await runFrameMove(ctx, dive ? "dive-in" : "walk-in", { silent });
      if (ctx.isAlive()) updateLifePhase("inside-awake");
    });
  };

  // Autonomous pet decision loop
  onAutonomousTickRef.current = () => {
    syncEnergy();
    if (!enabledRef.current || modeRef.current !== "active" || focusRef.current || hiddenRef.current || reducedRef.current) {
      scheduleNext(8_000);
      return;
    }
    if (typeof document !== "undefined" && document.hidden) {
      scheduleNext(8_000);
      return;
    }
    if (busyRef.current || primaryRef.current?.dragging) {
      scheduleNext(3_500);
      return;
    }

    if (droppedSnacksRef.current.length > 0 && !feastRunningRef.current && !hasBlockingOverlay()) {
      kickSnackFeastLoop();
      return;
    }

    const phase = lifePhaseRef.current;

    // 1. Sleeping inside the frame (voluntary nap or AFK sleep)
    if (phase === "inside-nap") {
      if (napSourceRef.current === "afk" && prevSleepingRef.current) {
        scheduleNext(6_000);
        return;
      }
      if (energyRef.current >= wakeThresholdRef.current) {
        napSourceRef.current = null;
        stopZzz();
        updateLifePhase("inside-awake");
        setFramePose({ occupied: true, expr: "happy", shade: 1, yRatio: 0.88, scaleMul: 1 });
        if (!isTypingTarget() && !hasBlockingOverlay() && Math.random() < 0.25) {
          showFrameBubble(pickRandom(WAKE_UP_LINES) ?? "Dậy rồi!", 2000);
        }
        clearInsideResetTimer();
        insideResetTimerRef.current = window.setTimeout(() => {
          if (!busyRef.current && lifePhaseRef.current === "inside-awake") setFramePose(null);
        }, 1800);
        scheduleNext(7_000 + Math.random() * 6_000);
        return;
      }
      scheduleNext(5_000);
      return;
    }

    // 2. Taking a quick catnap right on a card/ledge
    if (phase === "outside-nap") {
      if (hasBlockingOverlay()) {
        enterInsideNap(napSourceRef.current ?? "voluntary", undefined, true);
        return;
      }
      if (energyRef.current >= wakeThresholdRef.current) {
        napSourceRef.current = null;
        stopZzz();
        void runExclusive(async (ctx) => {
          ctx.primary.rot = 0;
          ctx.primary.setExpr("happy");
          ctx.primary.sync();
          if (!isTypingTarget() && Math.random() < 0.25) {
            ctx.primary.say(pickRandom(CATNAP_WAKE_LINES) ?? "Ngủ ngon quá~", 1700);
          }
          await squashActor(ctx.primary, 0.22);
          if (ctx.isAlive()) {
            updateLifePhase("outside-play");
            ctx.primary.setExpr("idle");
          }
        });
        return;
      }
      scheduleNext(5_000);
      return;
    }

    if (hasBlockingOverlay()) {
      if (presenceRef.current !== "inside") sendHome(true, true);
      else scheduleNext(6_000);
      return;
    }

    // Exhausted outside -> always react tired & head home promptly (quietly if user is actively typing)
    if ((phase === "outside-play" || phase === "sill") && energyRef.current <= 18) {
      const typing = isTypingTarget();
      const line = typing ? undefined : pickRandom(isLateNight() ? LATE_NIGHT_LINES : EXHAUSTED_LINES) ?? "Hết pin rồi... về ngủ xíu nha~";
      enterInsideNap("voluntary", line, false, true);
      return;
    }

    if (isTypingTarget()) {
      // Quietly type alongside the user on coding routes without jumping or talking
      const p = primaryRef.current;
      const path = pathnameRef.current;
      if (phase === "outside-play" && p?.visible && (path.startsWith("/code-lab") || path.startsWith("/problems/"))) {
        if (p.expr !== "coding") p.setExpr("coding");
      }
      scheduleNext(6_000);
      return;
    }

    const now = Date.now();
    const isFirst = firstTickRef.current;
    firstTickRef.current = false;
    const night = isLateNight();
    const energy = energyRef.current;

    // Tier 1 hard exhaustion guard before invoking RL
    if (phase === "outside-play" && energy <= 22) {
      pendingDecisionRef.current = null;
      const line = pickRandom(night ? LATE_NIGHT_LINES : EXHAUSTED_LINES) ?? "Hết pin rồi... về ổ ngủ xíu nha~";
      enterInsideNap("voluntary", line, false, true);
      return;
    }
    if (phase === "sill" && energy < 30) {
      pendingDecisionRef.current = null;
      const line = pickRandom(night ? LATE_NIGHT_LINES : TIRED_HOME_LINES) ?? undefined;
      enterInsideNap("voluntary", line, false, true);
      return;
    }

    const brain = ensureBrain();
    const realPeer = pickPeerForMeetup(false);
    const hasPeers = Boolean(realPeer);
    const nowDate = new Date(now);
    const focusHeat = sampleFocusHeat(now);
    const idleSec = Math.max(0, (now - Math.max(lastKeyAtRef.current, lastPointerAtRef.current)) / 1000);

    // Resolve previous pending decision without causing passive AFK positive drift
    const prevPending = pendingDecisionRef.current;
    if (prevPending && now - prevPending.at >= 10_000 && prevPending.intent !== "stay_inside") {
      if (idleSec <= 55) {
        const wasNoisy = prevPending.intent === "play" || prevPending.intent === "ai_comment";
        if (wasNoisy && focusHeat >= 0.45) {
          applyBrainFeedback("ignored_noisy");
        } else {
          applyBrainFeedback("stayed_peacefully");
        }
      }
      pendingDecisionRef.current = null;
    }

    const recentOutcome: BrainOutcome =
      now - recentOutcomeRef.current.at <= 120_000 ? recentOutcomeRef.current.kind : "none";
    const aiEligible =
      aiEnabledRef.current &&
      !aiInFlightRef.current &&
      now - lastAiCallAtRef.current >= 55_000 &&
      now - lastKeyAtRef.current >= 4_000 &&
      energy >= 28 &&
      !(aiAvailableRef.current === false && now - aiStatusCheckedAtRef.current < 300_000);

    const brainPhase: BrainPhase = phase === "inside-awake" ? "inside" : phase === "sill" ? "sill" : "outside";
    const routeKind = classifyRoute(pathnameRef.current);
    const ctxInput: BrainContextInput = {
      routeKind,
      hour: nowDate.getHours() + nowDate.getMinutes() / 60,
      energy,
      phase: brainPhase,
      focusHeat,
      idleSec,
      hasPeers,
      recentOutcome,
      aiEligible,
      isFirstTick: isFirst,
      waStreak: waStreakRef.current,
      isWeekend: isVnWeekend(now),
      isClassDay: isClassDayRef.current,
    };

    const eligible: BrainIntent[] = [];
    if (brainPhase === "inside") {
      if (!isFirst || energy < 40) eligible.push("stay_inside");
      eligible.push("peek_frame", "sit_sill", "stroll");
      if (routeKind === "coding" || routeKind === "reading") eligible.push("study_code");
      if (energy >= 45) eligible.push("play");
      if (hasPeers && energy >= 48) eligible.push("meetup");
      if ((!isFirst && energy < 50) || (night && energy < 65)) eligible.push("rest");
    } else if (brainPhase === "sill") {
      eligible.push("stay_inside", "stroll", "play", "rest");
      if (routeKind === "coding" || routeKind === "reading") eligible.push("study_code");
      if (hasPeers && energy >= 45) eligible.push("meetup");
      if (aiEligible) eligible.push("ai_comment");
    } else {
      eligible.push("stroll", "play", "rest");
      if (routeKind === "coding" || routeKind === "reading" || Math.random() < 0.25) eligible.push("study_code");
      if (hasPeers && energy >= 45) eligible.push("meetup");
      if (aiEligible) eligible.push("ai_comment");
      if (energy < 46) eligible.push("stay_inside");
    }

    const decision = brain
      ? selectBrainIntent(brain, ctxInput, mascotIdRef.current, {
          eligible,
          nowMs: now,
          populationPrior: populationPriorRef.current,
        })
      : null;
    const intent: BrainIntent = decision?.intent ?? (routeKind === "coding" ? "study_code" : "stroll");
    const preferredZone = brain ? getPreferredZone(brain) : null;

    if (decision) {
      pendingDecisionRef.current = decision;
      lastDecisionRef.current = decision;
      typedOverFlagRef.current = false;
      publishBrainSnapshot();
      scheduleBrainSync();
    }

    const exitAndRunWeb = (move: WebMoveId) => {
      if (phase === "inside-awake") {
        const exitMove: FrameMoveId = Math.random() < 0.72 ? "step-out" : "climb-out";
        const showExitLine = Math.random() < 0.16;
        spendEnergy(6 + MOVE_ENERGY_COST[move]);
        void runExclusive(async (ctx) => {
          const ok = await runFrameMove(ctx, exitMove, {
            silent: !showExitLine,
            bubble: showExitLine ? pickRandom(CASUAL_STEP_OUT_LINES) ?? "Ra chơi chút nhé!" : "",
          });
          if (ok && ctx.isAlive()) {
            updateLifePhase("outside-play");
            if (!(await waitMs(650, ctx.isAlive))) return;
            await runWebMove(ctx, move, { silent: true, preferredZone });
          }
        });
        return;
      }
      spendEnergy(MOVE_ENERGY_COST[move]);
      const silent = Math.random() > 0.1;
      void runExclusive(async (ctx) => {
        updateLifePhase("outside-play");
        await runWebMove(ctx, move, { silent, preferredZone });
        if (ctx.isAlive() && energyRef.current <= 22 && lifePhaseRef.current === "outside-play") {
          ctx.primary.setExpr("tired");
        }
      });
    };

    if (intent === "stay_inside") {
      if (phase === "inside-awake") {
        void runExclusive(async (ctx) => {
          await runFrameMove(ctx, "lurk-dark", { silent: true });
          if (ctx.isAlive() && (await waitMs(4500, ctx.isAlive))) {
            await runFrameMove(ctx, "inside-sit");
          }
        });
      } else {
        sendHome(false, true);
      }
      return;
    }

    if (intent === "peek_frame") {
      void runExclusive(async (ctx) => {
        await runFrameMove(ctx, "peek-bottom", { silent: true });
      });
      return;
    }

    if (intent === "sit_sill") {
      void runExclusive(async (ctx) => {
        const ok = await runFrameMove(ctx, "sit-sill", { silent: true });
        if (ok && ctx.isAlive()) updateLifePhase("sill");
      });
      return;
    }

    if (intent === "rest") {
      if (phase === "inside-awake" || energy <= 40) {
        const preferOutsideCatnap = phase === "outside-play" && energy > 26 && Math.random() < 0.45;
        if (preferOutsideCatnap) {
          napSourceRef.current = "voluntary";
          wakeThresholdRef.current = 60 + Math.random() * 14;
          void runExclusive(async (ctx) => {
            updateLifePhase("outside-nap");
            const line = Math.random() < 0.35 ? (night ? "Khuya rồi, chợp mắt xíu..." : "Chợp mắt xíu nhé...") : undefined;
            await runWebMove(ctx, "nap-here", { bubble: line, silent: !line });
          });
        } else {
          const line =
            Math.random() < 0.45
              ? pickRandom(night ? LATE_NIGHT_LINES : phase === "inside-awake" ? ["Chợp mắt sạc pin xíu~"] : TIRED_HOME_LINES) ??
                undefined
              : undefined;
          enterInsideNap("voluntary", line, false, phase !== "inside-awake" && energy <= 40);
        }
        return;
      }
      exitAndRunWeb("sit-rest");
      return;
    }

    if (intent === "meetup" && realPeer) {
      spendEnergy(16);
      if (brain) {
        brain.stats.meetups += 1;
        logJournal("meetups");
        publishBrainSnapshot();
        scheduleBrainSync();
        maybeCelebrateMilestone(3200);
      }
      void runExclusive(async (ctx) => {
        updateLifePhase("outside-play");
        await runSocialMeetup(ctx, realPeer);
      });
      return;
    }

    if (intent === "ai_comment") {
      void triggerAiObserveRef.current("auto").then((acted) => {
        if (!acted && !busyRef.current) {
          // Fallback to a quiet stroll so an empty/cooldown AI check never stalls the pet
          const fbMove: LearnableMoveId = routeKind === "coding" ? "code" : pickMoveFromPool(STROLL_MOVES, brainRef.current);
          if (decision) decision.moveId = fbMove;
          exitAndRunWeb(fbMove);
        }
      });
      return;
    }

    if (intent === "study_code") {
      if (decision) decision.moveId = "code";
      if (brain) {
        brain.stats.codeSessions += 1;
        logJournal("code");
        publishBrainSnapshot();
        scheduleBrainSync();
      }
      lastMoveRef.current = "code";
      exitAndRunWeb("code");
      return;
    }

    if (intent === "play") {
      const move = pickMoveFromPool(PLAY_MOVES, brain);
      if (decision) decision.moveId = move;
      exitAndRunWeb(move);
      return;
    }

    const strollMove = pickMoveFromPool(STROLL_MOVES, brain);
    if (decision) decision.moveId = strollMove;
    exitAndRunWeb(strollMove);
  };

  const triggerAiObserve = async (reason: "auto" | "manual" | "error"): Promise<boolean> => {
    if (!enabledRef.current || !primaryRef.current) return false;
    if (aiInFlightRef.current) return false;
    if (modeRef.current !== "active" && reason !== "manual") return false;
    if (focusRef.current || hiddenRef.current || reducedRef.current) {
      if (reason === "manual") showCalmReaction("thinking", "Đang ở trang tập trung, mình giữ im lặng nhé!", 2200);
      return false;
    }
    if (typeof document !== "undefined" && document.hidden) return false;
    if (reason !== "manual") {
      if (!aiEnabledRef.current) return false;
      if (hasBlockingOverlay() || busyRef.current || primaryRef.current.dragging) return false;
      if (lifePhaseRef.current === "inside-nap" || lifePhaseRef.current === "outside-nap") return false;
      if (energyRef.current < 24) return false;
      if (Date.now() - lastKeyAtRef.current < 3800) return false;
      const now = Date.now();
      if (now - lastAiCallAtRef.current < 42_000) return false;
      // Lazy-check availability once every 5 minutes so we don't spam unconfigured servers
      if (aiAvailableRef.current === false && now - aiStatusCheckedAtRef.current < 300_000) return false;
    }

    const captured = capturePageContext(pathnameRef.current);
    if (reason === "auto" && captured.visibleLines.length === 0 && captured.pageSnippet.length < 30 && !captured.errorSnippet) {
      return false;
    }

    aiInFlightRef.current = true;
    lastAiCallAtRef.current = Date.now();
    if (reason === "manual") {
      showCalmReaction("thinking", "Để mình ngó xem...", 3000);
    }

    try {
      const skinName = MASCOT_SKIN_MAP[mascotIdRef.current]?.name || "Mochi";
      const b = brainRef.current;
      const personality = b
        ? {
            traits: b.traits,
            totalUpdates: b.totalUpdates,
            daysTogether: b.stats.daysTogether,
            acTogether: b.stats.acTogether,
            peakSlot: findPeakActivitySlot(b.hourActivity),
            waStreak: waStreakRef.current,
            isClassDay: isClassDayRef.current,
          }
        : undefined;
      const res = await api.post("/mascot-ai/observe", {
        ...captured,
        triggerReason: reason,
        skinName,
        energy: Math.round(energyRef.current),
        recentMessages: recentAiMsgsRef.current.slice(-3),
        personality,
      });
      const data = res.data as
        | ({ available?: boolean; reason?: string; retryAfterMs?: number } & Partial<AiMascotDecision>)
        | undefined;
      if (reason === "manual") clearFloatingBubbles(fxLayerRef.current);
      if (!data) return false;

      if (data.available === false) {
        aiAvailableRef.current = false;
        aiStatusCheckedAtRef.current = Date.now();
        if (reason === "manual") {
          showCalmReaction("thinking", "Chưa gắn key OpenRouter trong Quản trị AI~", 2800);
        }
        return false;
      }
      aiAvailableRef.current = true;
      aiStatusCheckedAtRef.current = Date.now();

      if (!data.action || (!data.speak && reason === "manual")) {
        if (reason === "manual") {
          if (data.reason === "cooldown") {
            const sec = Math.max(1, Math.ceil((data.retryAfterMs ?? 8000) / 1000));
            showCalmReaction("thinking", `Đợi ${sec} giây nữa mình ngó tiếp nhé!`, 2000);
          } else if (data.reason === "daily_limit") {
            showCalmReaction("sleep", "Hôm nay mình ngó hết lượt rồi, mai nha~", 2400);
          } else {
            showCalmReaction("happy", "Trang này trông ổn áp quá ha!", 2200);
          }
        }
        return false;
      }

      if (!enabledRef.current || focusRef.current || hiddenRef.current) return false;
      if (reason !== "manual" && (hasBlockingOverlay() || primaryRef.current?.dragging)) return false;

      const decision: AiMascotDecision = {
        speak: Boolean(data.speak),
        action: data.action,
        expr: (data.expr as MochiExpr) || "thinking",
        line: typeof data.line === "number" ? data.line : null,
        targetText: typeof data.targetText === "string" ? data.targetText : null,
        message: typeof data.message === "string" ? data.message : "",
      };

      if (decision.speak && decision.message) {
        recentAiMsgsRef.current = [...recentAiMsgsRef.current.slice(-2), decision.message];
        if (reason === "auto") {
          clearAiSpokenTimer();
          aiSpokenTimerRef.current = window.setTimeout(() => {
            aiSpokenTimerRef.current = null;
            if (enabledRef.current && modeRef.current === "active") {
              applyBrainFeedback("ai_spoken_kept");
            }
          }, 14_000);
        }
      }

      if (modeRef.current !== "active") {
        if (decision.speak && decision.message) showCalmReaction(decision.expr, decision.message, 4000);
        return true;
      }

      spendEnergy(decision.action === "nap-here" ? 0 : 8);
      void runExclusive(async (ctx) => {
        if (decision.action !== "nap-here") updateLifePhase("outside-play");
        else {
          napSourceRef.current = "voluntary";
          wakeThresholdRef.current = 64 + Math.random() * 14;
          updateLifePhase("outside-nap");
        }
        await runAiAction(ctx, decision);
      });
      return true;
    } catch {
      if (reason === "manual") {
        showCalmReaction("thinking", "Ơ mạng hơi chập chờn, thử lại sau nhé!", 2200);
      }
      return false;
    } finally {
      aiInFlightRef.current = false;
    }
  };

  const triggerAiObserveRef = useRef(triggerAiObserve);
  triggerAiObserveRef.current = triggerAiObserve;

  const scheduleErrorAi = () => {
    if (!aiEnabledRef.current || modeRef.current !== "active") return;
    if (aiErrorTimerRef.current !== null) window.clearTimeout(aiErrorTimerRef.current);
    aiErrorTimerRef.current = window.setTimeout(() => {
      aiErrorTimerRef.current = null;
      void triggerAiObserveRef.current("error");
    }, 1400);
  };

  const handleCommand = (cmd: MascotCommand, scene?: SocialSceneId) => {
    wakeUp();
    napSourceRef.current = null;
    stopZzz();
    // Explicit user play gives a tiny perk-up boost if it was napping
    if (lifePhaseRef.current === "inside-nap" || lifePhaseRef.current === "outside-nap") {
      energyRef.current = Math.max(energyRef.current, 60);
    }
    firstTickRef.current = false;

    if (reducedRef.current) {
      if (cmd === "walk-in" || cmd === "dive-in" || cmd === "toggle-home") snapHomeImmediately();
      else showCalmReaction("wave", "Chào cậu!", 1500);
      return;
    }

    if (cmd === "reset-brain") {
      void resetUserBrain();
      showCalmReaction("wave", "Đã làm mới ký ức, làm quen lại nha~", 2200, "sparkles");
      return;
    }

    if (cmd === "toggle-home") {
      if (presenceRef.current !== "inside") {
        const pending = pendingDecisionRef.current;
        clearAiSpokenTimer();
        if (pending && Date.now() - pending.at <= 14_000) applyBrainFeedback("return_home_quick");
        else if (pending) applyBrainFeedback("return_home_normal");
        pendingDecisionRef.current = null;
        sendHome(false);
      } else if (modeRef.current === "active" && !focusRef.current && !hiddenRef.current) {
        spendEnergy(6);
        void runExclusive(async (ctx) => {
          await runFrameMove(ctx, "step-out");
          if (ctx.isAlive()) {
            updateLifePhase("outside-play");
            if (await waitMs(1400, ctx.isAlive)) ctx.primary.setExpr("idle");
          }
        });
      } else {
        void runExclusive(async (ctx) => {
          await runFrameMove(ctx, "peek-bottom");
        });
      }
      return;
    }

    if (cmd === "walk-in" || cmd === "dive-in") {
      sendHome(cmd === "dive-in");
      return;
    }

    if (cmd === "peek-bottom" || cmd === "lurk-dark") {
      void runExclusive(async (ctx) => {
        if (presenceRef.current !== "inside") {
          await runFrameMove(ctx, "walk-in", { silent: true });
          if (!ctx.isAlive()) return;
        }
        updateLifePhase("inside-awake");
        await runFrameMove(ctx, cmd);
      });
      return;
    }

    if (cmd === "cycle-frame") {
      const move = FRAME_CYCLE_MOVES[frameCycleIdxRef.current++ % FRAME_CYCLE_MOVES.length];
      if (move === "sit-sill" && (modeRef.current !== "active" || focusRef.current || hiddenRef.current)) {
        void runExclusive(async (ctx) => {
          updateLifePhase("inside-awake");
          await runFrameMove(ctx, "peek-bottom");
        });
        return;
      }
      void runExclusive(async (ctx) => {
        if (move !== "sit-sill" && presenceRef.current !== "inside") {
          await runFrameMove(ctx, "walk-in", { silent: true });
          if (!ctx.isAlive()) return;
        }
        await runFrameMove(ctx, move);
        if (ctx.isAlive()) updateLifePhase(move === "sit-sill" ? "sill" : "inside-awake");
      });
      return;
    }

    if (modeRef.current !== "active" || focusRef.current || hiddenRef.current) {
      showCalmReaction("wave", "Đang ở chế độ Trong khung~", 1600);
      return;
    }

    if (cmd === "step-out" || cmd === "climb-out" || cmd === "sit-sill") {
      syncEnergy();
      if (energyRef.current < 42) {
        energyRef.current = 42;
        primaryRef.current?.setEnergy(energyRef.current);
      }
      spendEnergy(6);
      void runExclusive(async (ctx) => {
        await runFrameMove(ctx, cmd);
        if (ctx.isAlive()) {
          updateLifePhase(cmd === "sit-sill" ? "sill" : "outside-play");
          if (cmd !== "sit-sill" && (await waitMs(1400, ctx.isAlive))) ctx.primary.setExpr("idle");
        }
      });
      return;
    }

    if (cmd === "meetup") {
      const peer = pickPeerForMeetup(true);
      if (!peer) return;
      const chosenScene = scene ?? ALL_SOCIAL_SCENES[socialIdxRef.current++ % ALL_SOCIAL_SCENES.length];
      const b = ensureBrain();
      if (b) {
        b.stats.meetups += 1;
        logJournal("meetups");
        publishBrainSnapshot();
        scheduleBrainSync();
      }
      spendEnergy(14);
      void runExclusive(async (ctx) => {
        updateLifePhase("outside-play");
        await runSocialMeetup(ctx, peer, chosenScene);
      });
      return;
    }

    if (cmd === "ai-peek") {
      void triggerAiObserve("manual");
      return;
    }

    if (cmd === "roam-once") {
      const move = ALL_WEB_MOVES[webMoveIdxRef.current++ % ALL_WEB_MOVES.length];
      lastMoveRef.current = move;
      spendEnergy(MOVE_ENERGY_COST[move]);
      void runExclusive(async (ctx) => {
        updateLifePhase("outside-play");
        await runWebMove(ctx, move);
      });
      return;
    }

    if (cmd === "nap-here") {
      napSourceRef.current = "voluntary";
      wakeThresholdRef.current = 64 + Math.random() * 14;
      void runExclusive(async (ctx) => {
        updateLifePhase("outside-nap");
        await runWebMove(ctx, "nap-here");
      });
      return;
    }

    lastMoveRef.current = cmd;
    spendEnergy(MOVE_ENERGY_COST[cmd]);
    void runExclusive(async (ctx) => {
      updateLifePhase("outside-play");
      await runWebMove(ctx, cmd);
    });
  };

  const handleEventRef = useRef<(ev: MascotEvent) => void>(() => {});
  handleEventRef.current = (ev: MascotEvent) => {
    if (!enabledRef.current || !primaryRef.current) return;

    if (ev.type === "command") {
      handleCommand(ev.cmd, ev.scene);
      return;
    }

    if (ev.type === "snack_pantry_sync") {
      setSnacks(normalizeSnackInventory(ev.snacks));
      setAffection(Math.max(0, Math.round(ev.affection)));
      return;
    }

    if (ev.type === "feed_snack") {
      const wasFullBeforeFeed = energyRef.current >= 99;
      creditSnackReward(ev);
      if (canGoOutside(true) && primaryRef.current.visible && presenceRef.current !== "inside") {
        void runExclusive(async (ctx) => {
          if (lifePhaseRef.current === "outside-nap") updateLifePhase("outside-play");
          await runFeedSnack(ctx, ev.emoji, ev.energyGain, ev.calmNightMin ?? 0, {
            snackId: ev.snackId,
            isFull: wasFullBeforeFeed,
          });
        });
      } else {
        if (lifePhaseRef.current === "inside-nap") updateLifePhase("inside-awake");
        const note = ev.calmNightMin ? ` · tỉnh táo ${ev.calmNightMin}p` : "";
        showCalmReaction("eat", `${ev.emoji} +${ev.energyGain} pin${note}! Ngon quá~`, 2600, "hearts");
      }
      return;
    }

    if (ev.type === "drop_snack") {
      suppressNextPageClick();
      void dropSnackAt(ev.snackId, ev.clientX, ev.clientY);
      return;
    }

    if (ev.type === "code_lang") {
      const now = Date.now();
      if (now - lastLangReactAtRef.current < 8_000) return;
      lastLangReactAtRef.current = now;
      if (focusRef.current || busyRef.current || hiddenRef.current) return;
      showCalmReaction("thinking", ev.language === "cpp" ? "Chuyển sang C++ chiến tốc độ nào!" : "Python gọn nhẹ nè!", 2000);
      return;
    }

    if (ev.type === "top_arrival") {
      if (focusRef.current || hiddenRef.current) return;
      const h = ev.honouree;
      const shortName = h.fullName.trim().split(/\s+/).slice(-2).join(" ");
      napSourceRef.current = null;
      stopZzz();
      if (canGoOutside(true)) {
        const wasInside = presenceRef.current === "inside";
        firstTickRef.current = false;
        void runExclusive(async (ctx) => {
          updateLifePhase("outside-play");
          await runTopArrivalParade(ctx, h, { returnInsideAfter: wasInside });
          if (wasInside && ctx.isAlive()) {
            updateLifePhase("inside-awake");
          }
        });
      } else {
        if (lifePhaseRef.current === "inside-nap") updateLifePhase("inside-awake");
        const msg = h.selfCard
          ? `Whoa! Cậu đang ở Top #${h.rank} tuần này luôn đó! Đỉnh quá! 👑✨`
          : `Oa! Top #${h.rank} ${shortName} vừa vào lớp kìa! Cố lên để tụi mình cũng lên Top nhé! 💪✨`;
        showCalmReaction(h.selfCard ? "excited" : "love", msg, 5200, h.selfCard ? "ring" : "hearts");
      }
      return;
    }

    if (ev.type === "visit_peer") {
      const peerSkin = normalizeMascotId(ev.skin);
      if (!peerSkin || !canGoOutside(true)) return;
      const key = `${peerSkin}:${ev.name || ""}`;
      const now = Date.now();
      if (!ev.greeting && lastVisitedPeerRef.current && lastVisitedPeerRef.current.key === key && now - lastVisitedPeerRef.current.at < 45_000) {
        return;
      }
      lastVisitedPeerRef.current = { key, at: now };
      const b = ensureBrain();
      if (b) {
        b.stats.meetups += 1;
        logJournal("meetups");
        publishBrainSnapshot();
        scheduleBrainSync();
      }
      napSourceRef.current = null;
      firstTickRef.current = false;
      void runExclusive(async (ctx) => {
        updateLifePhase("outside-play");
        await runSocialMeetup(
          ctx,
          { skin: peerSkin, name: ev.name || MASCOT_SKIN_MAP[peerSkin]?.name || "Bạn" },
          ev.scene ?? pickRandom(["greet", "highfive", "gift", "chat"] as const) ?? "greet",
          ev.greeting ? { greeting: ev.greeting } : undefined,
        );
      });
      return;
    }

    if (ev.type === "ac" || ev.type === "lesson_complete" || ev.type === "quiz_pass" || ev.type === "checkin") {
      recentOutcomeRef.current = { kind: "ac", at: Date.now() };
      waStreakRef.current = 0;
      const b = ensureBrain();
      if (b && ev.type === "ac") {
        b.stats.acTogether += 1;
        logJournal("ac");
        if (pendingDecisionRef.current && Date.now() - pendingDecisionRef.current.at <= 45_000) {
          applyBrainFeedback("ac_after_action");
        } else {
          publishBrainSnapshot();
          scheduleBrainSync();
        }
        maybeCelebrateMilestone(3000);
      }
      napSourceRef.current = null;
      stopZzz();
      energyRef.current = Math.min(100, energyRef.current + 12);
      syncEnergyPct();
      const text =
        ev.text ||
        (ev.type === "ac"
          ? pickRandom(AC_LINES) ?? "AC rồi!!"
          : ev.type === "lesson_complete"
          ? "Xong bài học rồi!!"
          : ev.type === "quiz_pass"
          ? "Qua bài kiểm tra rồi!!"
          : "Điểm danh đúng giờ!");
      const fx = ev.type === "checkin" ? "hearts" : "ring";
      const allowCelebrateOutside =
        ev.type === "quiz_pass"
          ? modeRef.current === "active" && !hiddenRef.current && !reducedRef.current && !hasBlockingOverlay()
          : canGoOutside();
      if (!allowCelebrateOutside) {
        if (lifePhaseRef.current === "inside-nap") updateLifePhase("inside-awake");
        showCalmReaction(ev.type === "checkin" ? "love" : "excited", text, 2400, fx);
        return;
      }
      const wasInside = presenceRef.current === "inside";
      void runExclusive(async (ctx) => {
        if (wasInside) {
          await runFrameMove(ctx, "step-out", { bubble: text, exprAfter: ev.type === "checkin" ? "love" : "excited" });
        } else {
          ctx.primary.rot = 0;
          ctx.primary.setExpr(ev.type === "checkin" ? "love" : "excited");
          ctx.primary.say(text, 2200);
          ctx.primary.sync();
        }
        if (!ctx.isAlive()) return;
        updateLifePhase("outside-play");
        const p = ctx.primary;
        if (fx === "hearts") spawnHearts(ctx.fxLayer, p.x, p.y - 44 * p.scale, 6);
        else {
          spawnRing(ctx.fxLayer, p.x, p.y - 44 * p.scale, "#facc15");
          spawnSparkles(ctx.fxLayer, p.x, p.y - 44 * p.scale, 10);
        }
        await squashActor(p, 0.22);
        if (!ctx.isAlive()) return;
        if (await waitMs(1700, ctx.isAlive)) {
          if (wasInside && ev.type === "quiz_pass") {
            await runFrameMove(ctx, "dive-in", { silent: true });
            if (ctx.isAlive()) updateLifePhase("inside-awake");
          } else {
            p.setExpr("idle");
          }
        }
      });
      return;
    }

    if (ev.type === "gacha") {
      napSourceRef.current = null;
      stopZzz();
      const high = ev.rarity === "legendary" || ev.rarity === "mythic";
      const bubble = high ? "Trúng đồ siêu hiếm!!" : ev.isNew ? "Mở được món mới!" : undefined;
      const expr: MochiExpr = high ? "excited" : ev.isNew ? "love" : "happy";
      if (!high || !canGoOutside(true)) {
        if (lifePhaseRef.current === "inside-nap") updateLifePhase("inside-awake");
        showCalmReaction(expr, bubble, 2300, high ? "ring" : ev.isNew ? "hearts" : "sparkles");
        return;
      }
      const wasInside = presenceRef.current === "inside";
      void runExclusive(async (ctx) => {
        if (wasInside) await runFrameMove(ctx, "step-out", { bubble, exprAfter: "excited" });
        else {
          ctx.primary.rot = 0;
          ctx.primary.setExpr("excited");
          if (bubble) ctx.primary.say(bubble, 2200);
        }
        if (!ctx.isAlive()) return;
        updateLifePhase("outside-play");
        spawnRing(ctx.fxLayer, ctx.primary.x, ctx.primary.y - 44 * ctx.primary.scale, "#facc15");
        spawnSparkles(ctx.fxLayer, ctx.primary.x, ctx.primary.y - 44 * ctx.primary.scale, 12);
        await runWebMove(ctx, "dance", { silent: true });
        if (wasInside && ctx.isAlive()) {
          await runFrameMove(ctx, "dive-in", { silent: true });
          if (ctx.isAlive()) updateLifePhase("inside-awake");
        }
      });
      return;
    }

    if (ev.type === "wa") {
      recentOutcomeRef.current = { kind: "wa", at: Date.now() };
      waStreakRef.current = Math.min(20, waStreakRef.current + 1);
      if (focusRef.current) return;
      showCalmReaction("thinking", ev.text || pickRandom(WA_LINES) || "Check test biên xem?", 2300);
      scheduleErrorAi();
      return;
    }

    if (ev.type === "quick_quiz") {
      if (ev.correct) showCalmReaction("excited", "Chính xác!!", 1900, "sparkles");
      else showCalmReaction("thinking", "Hơi tiếc, xem giải thích nhé!", 2000);
      return;
    }

    if (ev.type === "coding") {
      if (focusRef.current) return;
      if (presenceRef.current === "outside" && primaryRef.current.visible && !busyRef.current && lifePhaseRef.current !== "outside-nap") {
        primaryRef.current.setExpr("coding");
        if (ev.text) primaryRef.current.say(ev.text, 1400);
      } else if (!busyRef.current) {
        showCalmReaction("coding", ev.text, 1500);
      }
      return;
    }

    if (ev.type === "code_run") {
      const now = Date.now();
      if (now - lastCodeRunAtRef.current < 3500) return;
      lastCodeRunAtRef.current = now;
      recentOutcomeRef.current = { kind: ev.ok ? "ac" : "wa", at: now };
      waStreakRef.current = ev.ok ? 0 : Math.min(20, waStreakRef.current + 1);
      if (now - lastCodeJournalAtRef.current >= 15 * 60_000) {
        lastCodeJournalAtRef.current = now;
        logJournal("code");
      }
      publishBrainSnapshot();
      scheduleBrainSync();
      if (ev.ok) showCalmReaction("happy", ev.text || "Chạy mượt luôn!", 1800, "sparkles");
      else {
        if (
          canGoOutside(true) &&
          !busyRef.current &&
          presenceRef.current === "outside" &&
          primaryRef.current.visible &&
          now - lastConsolePeekAtRef.current >= 12_000
        ) {
          lastConsolePeekAtRef.current = now;
          void runExclusive(async (ctx) => {
            const peeked = await runConsolePeekError(ctx);
            if (!peeked && ctx.isAlive()) {
              showCalmReaction("thinking", ev.text || "Check lại dòng lỗi nhé!", 2000);
            }
          });
        } else {
          showCalmReaction("thinking", ev.text || "Check lại dòng lỗi nhé!", 2000);
        }
        scheduleErrorAi();
      }
      return;
    }

    if (ev.type === "reward") {
      const now = Date.now();
      if (now - lastRewardAtRef.current < 3500) return;
      lastRewardAtRef.current = now;
      const parts: string[] = [];
      if (ev.xp && ev.xp > 0) parts.push(`+${ev.xp} EXP`);
      if (ev.gold && ev.gold > 0) parts.push(`+${ev.gold} vàng`);
      if (!parts.length) return;
      const big = (ev.gold ?? 0) >= 20 || (ev.xp ?? 0) >= 100;
      showCalmReaction(big ? "happy" : "wave", `${parts.join(" · ")}!`, 2000, big ? "sparkles" : null);
      return;
    }

    if (ev.type === "bell") {
      if (focusRef.current || busyRef.current || lifePhaseRef.current === "inside-nap") return;
      if (presenceRef.current === "inside" && !reducedRef.current) {
        void runExclusive(async (ctx) => {
          await runFrameMove(ctx, "peek-badge", { unreadCount: ev.count });
        });
      } else {
        showCalmReaction("surprised", "Có thông báo mới kìa!", 1800);
      }
      return;
    }

    if (ev.type === "equip") {
      napSourceRef.current = null;
      stopZzz();
      if (lifePhaseRef.current === "inside-nap") updateLifePhase("inside-awake");
      energyRef.current = Math.max(energyRef.current, 72);
      showCalmReaction("wave", ev.text, 1400, "sparkles");
      return;
    }

    if (ev.type === "wave") {
      napSourceRef.current = null;
      stopZzz();
      if (canGoOutside() && presenceRef.current === "inside" && !busyRef.current) {
        updateLifePhase("inside-awake");
        void runExclusive(async (ctx) => {
          await runFrameMove(ctx, "peek-bottom", { bubble: ev.text || "Chào cậu!" });
        }, { skipSchedule: firstTickRef.current });
      } else {
        if (lifePhaseRef.current === "inside-nap") updateLifePhase("inside-awake");
        showCalmReaction("wave", ev.text || "Chào cậu!", 1800);
      }
    }
  };

  // Mount imperative primary actor & interactive listeners once when enabled
  useEffect(() => {
    if (!enabled) return;
    const actorLayer = actorLayerRef.current;
    const fxLayer = fxLayerRef.current;
    if (!actorLayer || !fxLayer) return;

    const primary = new MochiActor(actorLayer, {
      skin: mascotIdRef.current,
      scale: getOutScale(),
      x: 0,
      y: 0,
      draggable: true,
      ground: false,
      showEnergyBar: true,
      energy: energyRef.current,
    });
    primary.setVisible(false);
    primaryRef.current = primary;
    lifePhaseRef.current = "inside-awake";
    presenceRef.current = "inside";
    napSourceRef.current = null;
    firstTickRef.current = true;
    lastEnergyAtRef.current = Date.now();
    syncEnergyPct(true);
    setPresence("inside");
    setStatusLabel(PHASE_META["inside-awake"].label);

    const mq = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    reducedRef.current = Boolean(mq?.matches);
    const onMq = (e: MediaQueryListEvent) => {
      reducedRef.current = e.matches;
      if (e.matches) snapHomeImmediately();
    };
    mq?.addEventListener?.("change", onMq);

    const onCursor = (e: PointerEvent) => {
      cursorRef.current = { x: e.clientX, y: e.clientY };
    };
    const onKeyDown = () => {
      lastKeyAtRef.current = Date.now();
      bumpFocusHeat(0.16);
    };
    const onPointerDown = () => {
      lastPointerAtRef.current = Date.now();
      bumpFocusHeat(0.06);
    };
    window.addEventListener("pointermove", onCursor, { passive: true });
    window.addEventListener("keydown", onKeyDown, { passive: true });
    window.addEventListener("pointerdown", onPointerDown, { passive: true });

    let hoverTimer: number | null = null;
    const clearHoverTimer = () => {
      if (hoverTimer !== null) {
        window.clearTimeout(hoverTimer);
        hoverTimer = null;
      }
    };
    const onHitboxEnter = () => {
      clearHoverTimer();
      hoverTimer = window.setTimeout(() => {
        hoverTimer = null;
        const p = primaryRef.current;
        const now = Date.now();
        if (p?.visible && !p.dragging && now - lastHoverRewardAtRef.current >= 25_000) {
          lastHoverRewardAtRef.current = now;
          applyBrainFeedback("hover_long");
        }
      }, 1800);
    };
    primary.hitbox?.addEventListener("pointerenter", onHitboxEnter, { passive: true });
    primary.hitbox?.addEventListener("pointerleave", clearHoverTimer, { passive: true });

    const detachDrag = attachActorInteractions(primary, fxLayer, {
      onInterrupt: () => {
        wakeUp();
        napSourceRef.current = null;
        firstTickRef.current = false;
        cancelCurrent();
        if (presenceRef.current === "sill") {
          setFramePose({ occupied: false, expr: "idle", showPaws: false, showSillShadow: false });
        }
        updateLifePhase("outside-play");
      },
      onPoke: () => {
        wakeUp();
        clearHoverTimer();
        const wasNapping = lifePhaseRef.current === "outside-nap";
        const pNow = primaryRef.current;
        const anchorRect = getAnchorRect(anchorRef.current);
        const nearAvatar =
          presenceRef.current === "sill" ||
          Boolean(anchorRect && pNow && Math.hypot(pNow.x - anchorRect.cx, pNow.y - (anchorRect.bottom + 24)) < 40);
        // Guard against false-positive poke rewards when the user accidentally taps Mochi near the profile avatar button
        if (!nearAvatar) {
          clearPokeConfirmTimer();
          const pendingSnap = pendingDecisionRef.current;
          pokeConfirmTimerRef.current = window.setTimeout(() => {
            pokeConfirmTimerRef.current = null;
            if (document.querySelector('[role="dialog"][aria-label="Hồ sơ học viên"]')) return;
            const b = ensureBrain();
            if (b) {
              b.stats.pokes += 1;
              logJournal("pokes");
            }
            const prev = pendingDecisionRef.current;
            pendingDecisionRef.current = pendingSnap;
            applyBrainFeedback(wasNapping ? "poke_nap" : "poke");
            pendingDecisionRef.current = prev;
          }, 650);
        }
        napSourceRef.current = null;
        firstTickRef.current = false;
        cancelCurrent();
        const p = primaryRef.current;
        if (!p || !p.visible) return;
        p.rot = 0;
        const isLow = !wasNapping && energyRef.current <= 18;
        const expr: MochiExpr = wasNapping ? "surprised" : isLow ? "tired" : pickRandom(["love", "happy", "wave"] as const) ?? "happy";
        p.setExpr(expr);
        p.sync();
        p.say(wasNapping ? "Á! Đang ngủ ngon mà~" : isLow ? "Mệt xíu rồi, sắp về ổ ngủ nè~" : pickRandom(POKE_LINES) ?? "Hihi!", 1650);
        if (wasNapping) {
          energyRef.current = Math.max(energyRef.current, 55);
          p.setEnergy(energyRef.current);
          updateLifePhase("outside-play");
        }
        if (expr === "tired") spawnSweat(fxLayer, p.x + 16 * p.scale, p.y - 44 * p.scale);
        else if (expr === "love") spawnHearts(fxLayer, p.x, p.y - 44 * p.scale, 4);
        else spawnSparkles(fxLayer, p.x, p.y - 44 * p.scale, 5);
        void squashActor(p, isLow ? 0.14 : 0.22);
        const tok = p.token;
        window.setTimeout(() => {
          if (primaryRef.current && primaryRef.current.token === tok && !primaryRef.current.dragging) {
            primaryRef.current.setExpr(energyRef.current <= 20 ? "tired" : presenceRef.current === "sill" ? "sit" : "idle");
          }
        }, 1250);
        scheduleNext();
      },
      onDoubleClick: () => {
        wakeUp();
        clearHoverTimer();
        const b = ensureBrain();
        if (b) {
          b.stats.pokes += 1;
          logJournal("pokes");
        }
        applyBrainFeedback("double_click");
        napSourceRef.current = null;
        firstTickRef.current = false;
        syncEnergy();
        if (energyRef.current <= 14) {
          enterInsideNap("voluntary", "Hết sức nhảy rồi... cho mình ngủ xíu~", false, true);
          return;
        }
        spendEnergy(14);
        void runExclusive(async (ctx) => {
          updateLifePhase("outside-play");
          await runWebMove(ctx, "dance", { bubble: "Quẩy lên nào~" });
          if (ctx.isAlive() && energyRef.current <= 20 && lifePhaseRef.current === "outside-play") {
            ctx.primary.setExpr("tired");
          }
        });
      },
      onReturnHome: () => {
        wakeUp();
        clearHoverTimer();
        clearAiSpokenTimer();
        const pending = pendingDecisionRef.current;
        if (pending && Date.now() - pending.at <= 14_000) applyBrainFeedback("return_home_quick");
        else if (pending) applyBrainFeedback("return_home_normal");
        pendingDecisionRef.current = null;
        sendHome(true);
      },
      onShake: () => {
        applyBrainFeedback("drag_shake");
      },
      onDragEnd: (info) => {
        if (!info?.dizzy) {
          const p = primaryRef.current;
          const b = ensureBrain();
          if (p && b) {
            recordZoneDrop(b, classifyViewportZone(p.x, p.y, window.innerWidth || 1024, window.innerHeight || 720));
          }
          applyBrainFeedback("drag_gentle");
        }
        updateLifePhase("outside-play");
        if (droppedSnacksRef.current.length > 0 && !feastRunningRef.current && modeRef.current === "active") {
          kickSnackFeastLoop();
        } else {
          scheduleNext();
        }
      },
      getAnchorEl: () => anchorRef.current,
    });

    // Ambient blinking for visible outside actors
    const blinkInterval = window.setInterval(() => {
      if (document.hidden || reducedRef.current) return;
      if (primaryRef.current?.visible && Math.random() < 0.48) primaryRef.current.blinkOnce();
      if (visitorRef.current?.visible && Math.random() < 0.45) visitorRef.current.blinkOnce();
    }, 2100);

    // Subtle micro-glance every ~6.5s while perched idle outside so the mascot feels calm & alive
    microTimerRef.current = window.setInterval(() => {
      if (document.hidden || reducedRef.current || busyRef.current) return;
      const phase = lifePhaseRef.current;
      if (phase !== "outside-play" && phase !== "sill") return;
      const p = primaryRef.current;
      if (!p || !p.visible || p.dragging || energyRef.current <= 20) return;
      if (Math.random() < 0.4) {
        const sid = seqRef.current;
        void performMicroGlance(p, () => seqRef.current === sid && !busyRef.current && lifePhaseRef.current === phase);
      }
    }, 6500);

    // Passive scroll sync: keep a perched mascot glued to its card's top edge, or fly down if scrolled offscreen
    let scrollRaf = 0;
    const onScroll = () => {
      if (scrollRaf) return;
      scrollRaf = window.requestAnimationFrame(() => {
        scrollRaf = 0;
        if (droppedSnacksRef.current.length > 0) {
          const vh = window.innerHeight || 720;
          const floor = getSafeFloorBounds();
          for (const s of droppedSnacksRef.current) {
            if (!s.el.isConnected || !s.anchoredEl || !s.el.classList.contains("is-landed")) continue;
            if (!s.anchoredEl.isConnected) {
              s.anchoredEl = null;
              s.y = floor.y;
              s.el.style.top = `${s.y}px`;
              continue;
            }
            const r = s.anchoredEl.getBoundingClientRect();
            if (r.top < 54 || r.top > vh - 8 || r.width === 0) {
              s.anchoredEl = null;
              s.x = Math.max(floor.minX, Math.min(floor.maxX, s.x));
              s.y = floor.y;
            } else {
              s.x = Math.max(r.left + 12, Math.min(r.right - 12, r.left + s.anchoredOffsetX));
              s.y = r.top;
            }
            s.el.style.left = `${s.x}px`;
            s.el.style.top = `${s.y}px`;
          }
        }
        const p = primaryRef.current;
        if (!p || !p.visible || p.dragging || busyRef.current) return;
        if (presenceRef.current === "sill") {
          const r = getAnchorRect(anchorRef.current);
          if (r) {
            p.x = r.cx;
            p.y = r.bottom + Math.round(9 * p.scale);
            p.sync();
          }
          return;
        }
        if (p.anchoredEl) {
          if (!p.anchoredEl.isConnected) {
            p.anchoredEl = null;
            return;
          }
          const r = p.anchoredEl.getBoundingClientRect();
          const vh = window.innerHeight || 720;
          if (r.top < 100 || r.top > vh - 12 || r.width === 0) {
            p.anchoredEl = null;
            if (lifePhaseRef.current === "outside-nap") {
              napSourceRef.current = null;
              stopZzz();
              updateLifePhase("outside-play");
              p.rot = 0;
            }
            const floor = getSafeFloorBounds();
            p.x = Math.max(floor.minX, Math.min(floor.maxX, p.x));
            p.y = Math.max(88, Math.min(floor.y - 40, p.y));
            p.setExpr("fly");
            p.setGround(false);
            p.sync();
            const fx = fxLayerRef.current;
            if (fx) {
              dropGravity(p, fx);
            } else {
              p.y = floor.y;
              p.setGround(true);
              p.setExpr("idle");
              p.sync();
            }
          } else {
            p.x = Math.max(r.left + 14, Math.min(r.right - 14, r.left + p.anchoredOffsetX));
            p.y = r.top;
            p.sync();
          }
        }
      });
    };
    window.addEventListener("scroll", onScroll, { passive: true, capture: true });

    const onResize = () => {
      const p = primaryRef.current;
      if (!p || !p.visible) return;
      if (presenceRef.current === "sill") {
        const r = getAnchorRect(anchorRef.current);
        if (r) {
          p.x = r.cx;
          p.y = r.bottom + Math.round(9 * p.scale);
          p.sync();
        }
      } else {
        const vw = window.innerWidth || 1024;
        const vh = window.innerHeight || 720;
        p.x = Math.max(24, Math.min(vw - 24, p.x));
        p.y = Math.max(56, Math.min(vh - 10, p.y));
        p.scale = getOutScale();
        p.sync();
      }
    };
    window.addEventListener("resize", onResize, { passive: true });

    const checkDialogYield = () => {
      if (presenceRef.current === "inside" || primaryRef.current?.dragging) return;
      window.requestAnimationFrame(() => {
        if (presenceRef.current !== "inside" && !primaryRef.current?.dragging && hasBlockingOverlay()) {
          if (lifePhaseRef.current === "outside-nap") {
            enterInsideNap(napSourceRef.current ?? "voluntary", undefined, true);
          } else {
            sendHome(true, true);
          }
        }
      });
    };
    window.addEventListener("focusin", checkDialogYield, { passive: true });

    const unsubSocket = socketSubscribe((msg) => {
      if (msg?.type === "presence_list" && Array.isArray(msg.payload?.students)) {
        const peers = msg.payload.students
          .filter((s: any) => s && s.status === "online" && s.selectedMascot)
          .map((s: any) => ({
            id: String(s.userId),
            skin: String(s.selectedMascot),
            name: String(s.nickname || s.fullName || "Bạn"),
          }));
        registerPeers("presence", peers);
        return;
      }

      if (msg?.type === "mascot_cheer") {
        const p = msg.payload as Record<string, unknown> | undefined;
        const fromSkin = normalizeMascotId(typeof p?.fromSkin === "string" ? p.fromSkin : "");
        const message = typeof p?.message === "string" ? p.message.trim().slice(0, 80) : "";
        if (!fromSkin || !message) return;
        const fromName = (typeof p?.fromName === "string" ? p.fromName.trim().slice(0, 32) : "") || "Bạn";
        const rawScene = typeof p?.scene === "string" ? p.scene : "";
        const scene: SocialSceneId = (ALL_SOCIAL_SCENES as readonly string[]).includes(rawScene)
          ? (rawScene as SocialSceneId)
          : "highfive";
        if (canGoOutside(true)) {
          handleEventRef.current({ type: "visit_peer", skin: fromSkin, name: fromName, scene, greeting: message });
        } else {
          logJournal("meetups");
          publishBrainSnapshot();
          scheduleBrainSync();
          if (!focusRef.current && !hiddenRef.current) {
            showCalmReaction("love", `${fromName}: ${message}`, 3600, "hearts");
          }
        }
        return;
      }

      if (msg?.type === "mascot_snack_granted") {
        const p = msg.payload as Record<string, unknown> | undefined;
        if (p?.snacks && typeof p.snacks === "object") setSnacks(normalizeSnackInventory(p.snacks));
        if (typeof p?.affection === "number" && Number.isFinite(p.affection)) {
          setAffection(Math.max(0, Math.round(p.affection)));
        }
        if (!focusRef.current && !hiddenRef.current) {
          const qty = Number(p?.qty) || 1;
          const emoji = typeof p?.emoji === "string" ? p.emoji : "🍪";
          const name = typeof p?.name === "string" ? p.name : "đồ ăn";
          showCalmReaction("happy", `+${qty} ${emoji} ${name}!`, 2600, "sparkles");
        }
      }
    });

    const unsubEvents = subscribeEvents((ev) => handleEventRef.current(ev));

    // Calm first autonomous outing (8-13s) so the user quickly sees their mascot stroll out
    scheduleNext(8_000 + Math.random() * 5_000);

    // Gentle fallback AI peek timer (RL brain handles most auto peeks via `ai_comment`)
    const scheduleAiPeek = (delayMs?: number) => {
      if (aiTimerRef.current !== null) window.clearTimeout(aiTimerRef.current);
      aiTimerRef.current = window.setTimeout(() => {
        scheduleAiPeek();
        if (Date.now() - lastAiCallAtRef.current >= 105_000) {
          void triggerAiObserveRef.current("auto");
        }
      }, delayMs ?? 95_000 + Math.random() * 45_000);
    };
    scheduleAiPeek(65_000 + Math.random() * 25_000);

    // One-time gentle time-of-day welcome peek/wave per browser session
    let welcomeTimer: number | null = null;
    try {
      if (!sessionStorage.getItem(WELCOME_SESSION_KEY)) {
        welcomeTimer = window.setTimeout(() => {
          if (busyRef.current || focusRef.current || hiddenRef.current || hasBlockingOverlay()) return;
          try {
            sessionStorage.setItem(WELCOME_SESSION_KEY, "1");
          } catch {
            /* ignore */
          }
          const short = (userRef.current?.nickname || userRef.current?.fullName || "").trim().split(/\s+/).pop();
          handleEventRef.current({ type: "wave", text: welcomeGreeting(short) });
        }, 1600);
      }
    } catch {
      /* ignore */
    }

    return () => {
      if (welcomeTimer !== null) window.clearTimeout(welcomeTimer);
      if (roamTimerRef.current !== null) window.clearTimeout(roamTimerRef.current);
      if (microTimerRef.current !== null) window.clearInterval(microTimerRef.current);
      if (aiTimerRef.current !== null) window.clearTimeout(aiTimerRef.current);
      if (aiErrorTimerRef.current !== null) window.clearTimeout(aiErrorTimerRef.current);
      if (scrollRaf) window.cancelAnimationFrame(scrollRaf);
      window.clearInterval(blinkInterval);
      mq?.removeEventListener?.("change", onMq);
      clearHoverTimer();
      clearAiSpokenTimer();
      clearPokeConfirmTimer();
      if (milestoneTimerRef.current !== null) {
        window.clearTimeout(milestoneTimerRef.current);
        milestoneTimerRef.current = null;
      }
      primary.hitbox?.removeEventListener("pointerenter", onHitboxEnter);
      primary.hitbox?.removeEventListener("pointerleave", clearHoverTimer);
      window.removeEventListener("pointermove", onCursor);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("scroll", onScroll, { capture: true });
      window.removeEventListener("focusin", checkDialogYield);
      window.removeEventListener("resize", onResize);
      detachDrag();
      unsubSocket();
      unsubEvents();
      clearDroppedSnacks();
      cancelCurrent();
      primary.destroy();
      primaryRef.current = null;
      setFramePose(null);
      lifePhaseRef.current = "inside-awake";
      presenceRef.current = "inside";
      setPresence("inside");
      setStatusLabel(PHASE_META["inside-awake"].label);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled]);

  // Hydrate & sync per-user RL brain whenever user/mascot changes (works in both active and calm modes)
  useEffect(() => {
    const uid = user?.id ?? null;
    if (prevUidRef.current !== uid) {
      if (prevUidRef.current !== null || uid === null) {
        energyRef.current = 72 + Math.random() * 16;
        lastEnergyAtRef.current = Date.now();
        primaryRef.current?.setEnergy(energyRef.current);
        syncEnergyPct(true);
        calmNightUntilRef.current = 0;
        waStreakRef.current = 0;
        recentAiMsgsRef.current = [];
        lastVisitedPeerRef.current = null;
        lastLangReactAtRef.current = 0;
        lastConsolePeekAtRef.current = 0;
        lastAiCallAtRef.current = 0;
        lastCodeJournalAtRef.current = 0;
        pendingSnackCountsRef.current = {};
      }
      prevUidRef.current = uid;
    }
    if (!uid || !mascotId) {
      brainRef.current = null;
      brainUserIdRef.current = null;
      brainDirtyRef.current = false;
      brainSyncedAtRef.current = null;
      pendingDecisionRef.current = null;
      lastDecisionRef.current = null;
      setBrainSnapshot(null);
      setSnacks({ cookie: 0, matcha: 0, coffee: 0 });
      setAffection(0);
      return;
    }
    let cancelled = false;
    let dayBumped = false;
    const vnNowHour = (d: Date) => ((d.getUTCHours() + 7) % 24) + d.getUTCMinutes() / 60;
    const local = ensureBrain();
    if (local) {
      dayBumped = recordActiveDay(local, vnNowHour(new Date()));
      saveBrainLocal(uid, local);
      publishBrainSnapshot();
      if (dayBumped) scheduleBrainSync();
    }

    void api
      .get<{
        brain?: unknown;
        updatedAt?: number | null;
        isClassDay?: boolean;
        populationPrior?: unknown;
        snacks?: unknown;
        affection?: number;
      }>("/mascot-ai/brain")
      .then((res) => {
        if (cancelled || brainUserIdRef.current !== uid) return;
        isClassDayRef.current = Boolean(res.data?.isClassDay);
        populationPriorRef.current = sanitizePopulationPrior(res.data?.populationPrior);
        if (res.data?.snacks && typeof res.data.snacks === "object") {
          setSnacks(normalizeSnackInventory(res.data.snacks));
        }
        if (typeof res.data?.affection === "number" && Number.isFinite(res.data.affection)) {
          setAffection(Math.max(0, Math.round(res.data.affection)));
        }
        const remote = sanitizeBrainState(res.data?.brain, mascotIdRef.current);
        const cur = ensureBrain();
        if (!cur) return;
        if (remote) {
          const merged = mergeBrainStates(cur, remote);
          const mergedBumped = recordActiveDay(merged, vnNowHour(new Date()));
          dayBumped = mergedBumped || merged.stats.lastSeenDay > remote.stats.lastSeenDay;
          brainRef.current = merged;
          brainSyncedAtRef.current = res.data?.updatedAt ?? Date.now();
          saveBrainLocal(uid, merged);
          publishBrainSnapshot();
          if (
            merged.totalUpdates > remote.totalUpdates ||
            merged.stats.daysTogether > remote.stats.daysTogether ||
            merged.stats.lastSeenDay > remote.stats.lastSeenDay ||
            merged.journal.length > remote.journal.length
          ) {
            scheduleBrainSync();
          }
        } else {
          publishBrainSnapshot();
          if (cur.totalUpdates > 0 || cur.stats.daysTogether > 1) {
            scheduleBrainSync();
          }
        }
        if (dayBumped) maybeCelebrateMilestone(4500);
      })
      .catch(() => {
        /* stay on localStorage smoothly */
      });

    const onVisChange = () => {
      if (document.visibilityState === "hidden") flushBrainKeepalive();
    };
    const onPageHide = () => flushBrainKeepalive();
    document.addEventListener("visibilitychange", onVisChange);
    window.addEventListener("pagehide", onPageHide);

    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisChange);
      window.removeEventListener("pagehide", onPageHide);
      if (brainSyncTimerRef.current !== null) {
        window.clearTimeout(brainSyncTimerRef.current);
        brainSyncTimerRef.current = null;
      }
      flushBrainKeepalive();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, mascotId]);

  // Reward/penalize mode switches between Dạo web (active) and Trong khung (calm)
  useEffect(() => {
    const prev = prevModeForBrainRef.current;
    prevModeForBrainRef.current = mode;
    if (!user?.id || !mascotId) return;
    if (prev === "active" && mode === "calm") {
      clearAiSpokenTimer();
      applyBrainFeedback("mode_to_calm");
      pendingDecisionRef.current = null;
    } else if (prev === "calm" && mode === "active") {
      const now = new Date();
      applyBrainFeedback("mode_to_active", {
        directIntent: "stroll",
        directCtx: {
          routeKind: classifyRoute(pathnameRef.current),
          hour: now.getHours() + now.getMinutes() / 60,
          energy: energyRef.current,
          phase: "inside",
          focusHeat: sampleFocusHeat(),
          idleSec: 0,
          hasPeers: Boolean(pickPeerForMeetup(false)),
          recentOutcome: "none",
          aiEligible: false,
        },
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, user?.id, mascotId]);

  // Sync primary actor skin smoothly when the user changes their equipped mascot
  useEffect(() => {
    if (mascotId && primaryRef.current) {
      primaryRef.current.setSkin(mascotId);
    }
  }, [mascotId]);

  // Return home whenever mode switches to calm, entering a focus route, or overlay becomes hidden
  useEffect(() => {
    if (!enabled) return;
    if (mode !== "active" || isFocusRoute || hidden) {
      clearDroppedSnacks();
      snapHomeImmediately(lifePhaseRef.current === "inside-nap" && mode === "calm");
    } else if (!busyRef.current && roamTimerRef.current === null) {
      scheduleNext(5_000 + Math.random() * 4_000);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, mode, isFocusRoute, hidden]);

  // Interactive click-to-drop snack placement mode with floating ghost emoji & Mochi bait-gaze tracking
  useEffect(() => {
    if (!placingSnack || !enabled) return;
    const def = MASCOT_SNACKS.find((s) => s.id === placingSnack);
    const fxLayer = fxLayerRef.current;
    if (!def || !fxLayer) return;

    const ghost = document.createElement("div");
    ghost.className = "mochi-snack-ghost";
    ghost.setAttribute("data-testid", "mochi-snack-ghost");
    const emojiEl = document.createElement("span");
    emojiEl.textContent = def.emoji;
    ghost.appendChild(emojiEl);
    const init = cursorRef.current ?? { x: (window.innerWidth || 1024) - 110, y: 80 };
    ghost.style.transform = `translate3d(${init.x}px, ${init.y}px, 0)`;
    fxLayer.appendChild(ghost);
    document.body.classList.add("mochi-placing-snack");

    let setPeek = false;
    if (presenceRef.current === "inside" && !busyRef.current && lifePhaseRef.current === "inside-awake") {
      setPeek = true;
      setFramePose({ occupied: true, expr: "surprised", lurk: false, shade: 1, yRatio: 0.72, scaleMul: 1.04 });
    }

    const isSnackUi = (target: EventTarget | null) =>
      target instanceof Element && Boolean(target.closest("[data-mascot-snack-ui], header"));

    const onMove = (e: PointerEvent) => {
      ghost.style.transform = `translate3d(${e.clientX}px, ${e.clientY}px, 0)`;
      const p = primaryRef.current;
      if (p?.visible && !p.dragging && !busyRef.current && presenceRef.current !== "inside") {
        const dx = e.clientX - p.x;
        const dy = e.clientY - (p.y - 34 * p.scale);
        const dist = Math.hypot(dx, dy) || 1;
        p.dir = dx >= 0 ? 1 : -1;
        p.setLook((dx / dist) * 2.2 * p.dir, (dy / dist) * 1.8);
        if (p.expr === "idle" || p.expr === "sit") p.setExpr("surprised");
        p.sync();
      }
    };

    const onPointerDown = (e: PointerEvent) => {
      if (e.button !== 0 || isSnackUi(e.target)) return;
      if (hasBlockingOverlay()) {
        setPlacingSnack(null);
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      suppressNextPageClick();
      void dropSnackAtRef.current(placingSnack, e.clientX, e.clientY);
    };

    const onMouseDown = (e: MouseEvent) => {
      if (e.button !== 0 || isSnackUi(e.target) || hasBlockingOverlay()) return;
      e.preventDefault();
      e.stopPropagation();
    };

    const onClick = (e: MouseEvent) => {
      if (isSnackUi(e.target) || hasBlockingOverlay()) return;
      e.preventDefault();
      e.stopPropagation();
    };

    const onContext = (e: MouseEvent) => {
      e.preventDefault();
      setPlacingSnack(null);
    };

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        setPlacingSnack(null);
      }
    };

    const onVis = () => {
      if (document.hidden) setPlacingSnack(null);
    };

    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("pointerdown", onPointerDown, { capture: true });
    window.addEventListener("mousedown", onMouseDown, { capture: true });
    window.addEventListener("click", onClick, { capture: true });
    window.addEventListener("contextmenu", onContext, { capture: true });
    window.addEventListener("keydown", onKey);
    document.addEventListener("visibilitychange", onVis);

    return () => {
      ghost.remove();
      document.body.classList.remove("mochi-placing-snack");
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerdown", onPointerDown, { capture: true });
      window.removeEventListener("mousedown", onMouseDown, { capture: true });
      window.removeEventListener("click", onClick, { capture: true });
      window.removeEventListener("contextmenu", onContext, { capture: true });
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("visibilitychange", onVis);
      const p = primaryRef.current;
      if (p) {
        p.setLook(null, null);
        if (p.expr === "surprised" && !busyRef.current) {
          p.setExpr(presenceRef.current === "sill" ? "sit" : "idle");
        }
      }
      if (setPeek && !busyRef.current && lifePhaseRef.current === "inside-awake" && droppedSnacksRef.current.length === 0) {
        setFramePose(null);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [placingSnack, enabled]);

  // AFK sleep (2 min without user activity) — distinct from voluntary autonomous naps!
  useEffect(() => {
    const wasSleeping = prevSleepingRef.current;
    prevSleepingRef.current = isSleeping;
    if (!enabled) return;
    if (isSleeping && !wasSleeping) {
      if (lifePhaseRef.current !== "inside-nap") {
        enterInsideNap("afk", undefined, true);
      } else {
        napSourceRef.current = "afk";
      }
    } else if (!isSleeping && wasSleeping) {
      // Only wake automatically if it fell asleep solely because of user AFK (never interrupt voluntary naps!)
      if (lifePhaseRef.current === "inside-nap" && napSourceRef.current === "afk") {
        syncEnergy();
        if (energyRef.current < 38) {
          napSourceRef.current = "voluntary";
          wakeThresholdRef.current = 68;
          return;
        }
        napSourceRef.current = null;
        stopZzz();
        updateLifePhase("inside-awake");
        if (!busyRef.current && insideResetTimerRef.current === null) setFramePose(null);
        scheduleNext(6_000 + Math.random() * 5_000);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, isSleeping]);

  // On route change: stay peacefully inside if inside (even napping); if outside, glide smoothly onto the new page!
  const prevPathRef = useRef(location.pathname);
  useEffect(() => {
    if (prevPathRef.current === location.pathname) return;
    prevPathRef.current = location.pathname;
    if (!enabled) return;
    clearDroppedSnacks();

    if (modeRef.current !== "active" || focusRef.current || hiddenRef.current || reducedRef.current) {
      snapHomeImmediately(lifePhaseRef.current === "inside-nap");
      return;
    }

    const phase = lifePhaseRef.current;
    if (phase === "inside-awake" || phase === "inside-nap") {
      // Preserve cozy inside-frame state (including voluntary naps!) across page navigation
      return;
    }

    // Mascot was outside playing/napping/on sill -> release old page anchor & glide onto a card on the new page
    if (primaryRef.current) primaryRef.current.anchoredEl = null;
    if (phase === "outside-nap") {
      napSourceRef.current = null;
      stopZzz();
    }
    cancelCurrent();
    if (roamTimerRef.current !== null) {
      window.clearTimeout(roamTimerRef.current);
      roamTimerRef.current = null;
    }
    routeGlideTimerRef.current = window.setTimeout(() => {
      routeGlideTimerRef.current = null;
      if (!enabledRef.current || modeRef.current !== "active" || focusRef.current || hiddenRef.current || reducedRef.current) {
        snapHomeImmediately();
        return;
      }
      if (hasBlockingOverlay()) {
        sendHome(true, true);
        return;
      }
      void runExclusive(async (ctx) => {
        const pref = brainRef.current ? getPreferredZone(brainRef.current) : null;
        await glideToNewPage(ctx, { silent: Math.random() > 0.12, preferredZone: pref });
        if (ctx.isAlive()) updateLifePhase("outside-play");
      });
    }, 300);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, location.pathname]);

  if (!enabled) return null;

  const placingDef = placingSnack ? MASCOT_SNACKS.find((s) => s.id === placingSnack) : null;
  const placingCount = placingSnack ? snacks[placingSnack] ?? 0 : 0;

  return (
    <div
      className={`pointer-events-none fixed inset-0 overflow-hidden ${placingDef ? "z-[68]" : "z-[45]"}`}
      style={hidden ? { display: "none" } : undefined}
      data-mascot-stage="true"
    >
      <div ref={actorLayerRef} className="pointer-events-none absolute inset-0" aria-hidden="true" />
      <div ref={fxLayerRef} className="pointer-events-none absolute inset-0" aria-hidden="true" />
      {placingDef && (
        <div
          data-testid="mochi-placing-hint"
          data-mascot-snack-ui="true"
          data-mascot-nonblocking="true"
          role="status"
          className="pointer-events-auto fixed left-1/2 top-14 z-[68] flex -translate-x-1/2 items-center gap-2 rounded-full border border-amber-500/40 bg-card/95 px-3 py-1.5 text-xs font-medium text-foreground shadow-lg backdrop-blur-sm"
        >
          <span className="text-sm leading-none">{placingDef.emoji}</span>
          <span className="whitespace-nowrap">
            Click trái để thả <strong>{placingDef.name}</strong>
            <span className="ml-1 tabular-nums text-muted-foreground">(×{placingCount})</span>
            <span className="hidden text-muted-foreground sm:inline"> · Chuột phải / Esc để hủy</span>
          </span>
          <button
            type="button"
            data-testid="mochi-placing-cancel"
            onClick={() => setPlacingSnack(null)}
            aria-label="Hủy thả đồ ăn"
            className="inline-flex size-5 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <X className="size-3" />
          </button>
        </div>
      )}
    </div>
  );
}
