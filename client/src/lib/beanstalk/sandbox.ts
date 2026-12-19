import { useCallback, useEffect, useRef, useState, type MutableRefObject } from "react";
import type { MochiExpr } from "../mascot/catalog";
import { normalizeMascotId } from "../mascot/catalog";
import { SPRITE_CATALOG } from "./assets";
import { TIER_SLOTS } from "./sceneConfig";

export type TreePerfPreference = "auto" | "rich" | "eco";
export type ResolvedTreePerf = "rich" | "eco";

export type SandboxMotionKind = "none" | "hop" | "walk" | "wiggle";

export interface SandboxActorState {
  /** Horizontal stroll offset (px) relative to the climber's flex slot on its own leaf. */
  dx: number;
  /** CSS transition duration (ms) for horizontal strolling. */
  walkMs: number;
  /** Temporary facing override (1 = right, -1 = left). */
  dir?: 1 | -1;
  /** Temporary expression override (falls back to baseline when omitted). */
  expr?: MochiExpr;
  /** Temporary gaze offset (px). */
  lookX?: number;
  lookY?: number;
  /** Short compositor-only body motion (hop / walk bob / wiggle). */
  motion: SandboxMotionKind;
  /** Incrementing key so repeated hops cleanly restart their CSS animation. */
  motionSeq: number;
  /** Whether this mascot is currently allowed `animated={true}` (strictly budgeted!). */
  burstAnimated: boolean;
  /** Transient eye blink. */
  blinking: boolean;
  /** Short floating reaction emote (e.g. "⭐", "✨", "zZ", "💛"). */
  emote?: string;
  emoteSeq: number;
  /** Compact micro-speech bubble shown strictly above the mascot (at most 1 across whole tree). */
  bubble?: string;
  /** Timestamp (ms) when temporary pose reverts to baseline. */
  until: number;
}

export interface SandboxClimberInput {
  userId: string;
  tier: number;
  displayName: string;
  selectedMascot: string;
  online: boolean;
  isViewer: boolean;
  pendingPromotionTier: number | null;
}

export type ExcursionPhase = "to-vine" | "climb" | "peek" | "glide" | "done";

/**
 * Single stage-local vine-climbing / umbrella-gliding excursion (Rich mode only).
 * Coordinates are pure percentages of `.bean-art-stage` so page scrolling NEVER shifts the actor.
 */
export interface SandboxExcursion {
  seq: number;
  userId: string;
  skin: string;
  displayName: string;
  fromTier: number;
  toTier: number;
  phase: ExcursionPhase;
  /** Stage-local percentage position (0..100). */
  xPct: number;
  yPct: number;
  /** Transition duration (ms) to reach `(xPct, yPct)`. */
  moveMs: number;
  expr: MochiExpr;
  dir: 1 | -1;
  bubble?: string;
}

/** Flying golden cheer star in pure stage-local percentage coordinates (zero scroll drift). */
export interface SandboxCheerStar {
  seq: number;
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  targetName: string;
}

const STAGE_W = 756;
const STAGE_H = 1480;

/** Approximate center of a tier's flat leaf terrace in stage-local `%` (0..100). */
export function getTierPerchPct(tier: number, slotIndex = 0, slotCount = 1): { x: number; y: number } {
  const slot = TIER_SLOTS[tier];
  if (!slot) return { x: 50, y: 90 };
  const leafMeta = SPRITE_CATALOG[slot.leafId];
  const leafHeightPct = slot.width * (leafMeta.height / leafMeta.width) * (STAGE_W / STAGE_H);
  const y = slot.top + leafHeightPct * (slot.footOffsetPct / 100);
  const ledgeStart = slot.left + slot.width * (slot.ledgeLeftPct / 100);
  const ledgeSpan = slot.width * (slot.ledgeWidthPct / 100);
  const frac = slotCount <= 1 ? 0.5 : (slotIndex + 0.5) / slotCount;
  const x = ledgeStart + ledgeSpan * frac;
  return { x, y };
}

/** Detect whether the host device should default to lightweight Eco mode. */
export function detectDefaultTreePerf(): ResolvedTreePerf {
  if (typeof window === "undefined") return "eco";
  try {
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return "eco";
    const cores = navigator.hardwareConcurrency;
    if (typeof cores === "number" && cores > 0 && cores <= 4) return "eco";
    const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
    if (typeof mem === "number" && mem > 0 && mem <= 4) return "eco";
  } catch {
    return "eco";
  }
  return "rich";
}

export function resolveTreePerf(pref: TreePerfPreference): ResolvedTreePerf {
  if (pref === "rich" || pref === "eco") return pref;
  return detectDefaultTreePerf();
}

function pick<T>(arr: readonly T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

const QUIPS_ENVY = ["Đỉnh quá…", "Sắp đuổi kịp!", "Chờ mình với!", "Cao ghê 😮", "Ước gì lên đó!"];
const QUIPS_WAVE_DOWN = ["Cố lên nhé!", "Trên này mát lắm!", "Vẫy tay nào 👋"];
const QUIPS_MEETUP = ["Hi bạn!", "Đập tay nào!", "Code chung nhé!", "Chăm chỉ quá!"];
const QUIPS_CODING = ["Đang AC bài…", "Debug xíu…", "Sắp xanh rồi!"];
const QUIPS_CLOUD_KNOCK = ["Mở cổng mây ơi!", "Thi lên Bậc 5!", "Cốc cốc ☁️"];
const QUIPS_BOUNCE = ["Ối!", "Hết hồn!", "Nhún thích ghê!", "Chơi nữa đi!"];
const QUIPS_BOUNCE_SLEEP = ["Ơ… động đất?!", "Đang ngủ mà…"];
const QUIPS_CHEERED = ["Cảm ơn bạn! ⭐", "Có thêm động lực!", "Yay! ✨"];

const PROP_QUIPS: Record<number, { dir: 1 | -1; expr: MochiExpr; emote: string; lines: string[] }> = {
  2: { dir: -1, expr: "love", emote: "🥚", lines: ["Trứng sắp nở?", "Ổ chim ấm quá!"] },
  4: { dir: -1, expr: "excited", emote: "✨", lines: ["Đom đóm đẹp quá!", "Sáng lung linh!"] },
  5: { dir: 1, expr: "happy", emote: "🚩", lines: ["Cờ đội tuyển!", "Tự hào ghê!"] },
  6: { dir: -1, expr: "excited", emote: "💎", lines: ["Pha lê sáng quá!", "Lấp lánh ✨"] },
  7: { dir: 1, expr: "thinking", emote: "🪙", lines: ["Trong rương có gì?", "Kho báu kìa!"] },
  8: { dir: -1, expr: "dance", emote: "🏆", lines: ["Vinh quang 🏆", "Chạm đỉnh rồi!"] },
};

const EMPTY_ACTOR: SandboxActorState = {
  dx: 0,
  walkMs: 1200,
  motion: "none",
  motionSeq: 0,
  burstAnimated: false,
  blinking: false,
  emoteSeq: 0,
  until: 0,
};

interface UseBeanstalkSandboxOptions {
  /** Visible inline climbers currently rendered on the desktop beanstalk leaves. */
  climbers: SandboxClimberInput[];
  /** Currently resolved performance tier ("rich" | "eco"). */
  perfMode: ResolvedTreePerf;
  /** Disable sandbox engine when rendered on hidden mobile breakpoint. */
  enabled: boolean;
  /** Whether the T5–T8 cloud gate is currently unlocked for the viewer. */
  cloudUnlocked: boolean;
  /** Whether the T7 treasure chest is currently open. */
  chestOpen: boolean;
  /** Set of tier numbers currently intersecting the viewport (from IntersectionObserver). */
  visibleTiersRef: MutableRefObject<Set<number>>;
  /** Whether the overall stage is visible (in viewport & document tab visible). */
  stageActive: boolean;
}

/**
 * Isolated, zero-rAF, zero-scroll-listener mascot sandbox director.
 * Runs a single coarse `setInterval` that schedules short GPU-composited scenes
 * (leaf strolls, envy peeks, same-leaf meetups, prop curiosity, cloud-gate knocks,
 * and occasional Rich-mode vine-climb / umbrella-glide excursions) strictly inside
 * `.bean-art-stage`'s local coordinate space.
 */
export function useBeanstalkSandbox({
  climbers,
  perfMode,
  enabled,
  cloudUnlocked,
  chestOpen,
  visibleTiersRef,
  stageActive,
}: UseBeanstalkSandboxOptions) {
  const [actors, setActors] = useState<Record<string, SandboxActorState>>({});
  const [excursion, setExcursion] = useState<SandboxExcursion | null>(null);
  const [cheerStar, setCheerStar] = useState<SandboxCheerStar | null>(null);
  const [gateRattling, setGateRattling] = useState(false);

  const climbersRef = useRef(climbers);
  climbersRef.current = climbers;
  const perfRef = useRef(perfMode);
  perfRef.current = perfMode;
  const cloudUnlockedRef = useRef(cloudUnlocked);
  cloudUnlockedRef.current = cloudUnlocked;
  const chestOpenRef = useRef(chestOpen);
  chestOpenRef.current = chestOpen;
  const excursionRef = useRef<SandboxExcursion | null>(null);
  excursionRef.current = excursion;
  const actorsRef = useRef<Record<string, SandboxActorState>>({});
  actorsRef.current = actors;
  const lastBubbleAtRef = useRef(0);
  const lastExcursionAtRef = useRef(0);
  const seqRef = useRef(1);
  const timersRef = useRef<number[]>([]);

  const scheduleTimer = useCallback((fn: () => void, ms: number) => {
    const id = window.setTimeout(() => {
      timersRef.current = timersRef.current.filter((t) => t !== id);
      fn();
    }, ms);
    timersRef.current.push(id);
    return id;
  }, []);

  useEffect(() => {
    return () => {
      for (const id of timersRef.current) window.clearTimeout(id);
      timersRef.current = [];
    };
  }, []);

  // Clear in-flight excursion & burst poses when switching to Eco or disabling
  useEffect(() => {
    if (!enabled || perfMode === "eco") {
      setExcursion(null);
      setActors((prev) => {
        let changed = false;
        const next: Record<string, SandboxActorState> = {};
        for (const [uid, st] of Object.entries(prev)) {
          if (st.burstAnimated || st.dx !== 0 || st.motion === "walk") {
            next[uid] = { ...EMPTY_ACTOR, emoteSeq: st.emoteSeq, motionSeq: st.motionSeq };
            changed = true;
          } else {
            next[uid] = st;
          }
        }
        return changed ? next : prev;
      });
    }
  }, [enabled, perfMode]);

  /** Patch one or more actors; enforces at most 1 speech bubble across the tree when `withBubble`. */
  const patchActors = useCallback(
    (
      updates: Array<{
        userId: string;
        patch: Partial<SandboxActorState>;
        bumpMotion?: boolean;
        bumpEmote?: boolean;
      }>,
      clearOtherBubbles = false,
      clearOtherBursts = false,
    ) => {
      if (updates.length === 0) return;
      setActors((prev) => {
        const next: Record<string, SandboxActorState> = { ...prev };
        const touched = new Set(updates.map((u) => u.userId));
        if (clearOtherBubbles || clearOtherBursts) {
          for (const [uid, st] of Object.entries(next)) {
            if (touched.has(uid)) continue;
            if ((clearOtherBubbles && st.bubble) || (clearOtherBursts && st.burstAnimated)) {
              next[uid] = {
                ...st,
                bubble: clearOtherBubbles ? undefined : st.bubble,
                burstAnimated: clearOtherBursts ? false : st.burstAnimated,
              };
            }
          }
        }
        for (const u of updates) {
          const cur = next[u.userId] ?? EMPTY_ACTOR;
          next[u.userId] = {
            ...cur,
            ...u.patch,
            motionSeq: u.bumpMotion ? cur.motionSeq + 1 : cur.motionSeq,
            emoteSeq: u.bumpEmote ? cur.emoteSeq + 1 : cur.emoteSeq,
          };
        }
        return next;
      });
    },
    [],
  );

  // ── Direct user-triggered reactions ──────────────────────────────────────

  /** Startle & bounce every climber on `tier` when the user clicks the leaf. */
  const reactLeafBounce = useCallback(
    (tier: number) => {
      if (!enabled) return;
      const now = Date.now();
      const onTier = climbersRef.current.filter((c) => c.tier === tier && c.userId !== excursionRef.current?.userId);
      if (onTier.length === 0) return;
      const isRich = perfRef.current === "rich";
      const speaker = onTier.find((c) => c.isViewer) ?? onTier[0];
      lastBubbleAtRef.current = now;

      patchActors(
        onTier.map((c, idx) => ({
          userId: c.userId,
          bumpMotion: true,
          bumpEmote: isRich || idx === 0,
          patch: {
            expr: c.online ? "surprised" : "dizzy",
            motion: "hop",
            emote: c.online ? "!" : "💫",
            bubble: c.userId === speaker.userId ? pick(c.online ? QUIPS_BOUNCE : QUIPS_BOUNCE_SLEEP) : undefined,
            burstAnimated: isRich && c.userId === speaker.userId && Boolean(normalizeMascotId(c.selectedMascot)),
            until: now + 2200,
          },
        })),
        true,
        true,
      );

      // Settle into a giggle shortly after landing
      scheduleTimer(() => {
        patchActors(
          onTier
            .filter((c) => c.online)
            .map((c) => ({
              userId: c.userId,
              patch: { expr: "happy", motion: "none" },
            })),
        );
      }, 620);
    },
    [enabled, patchActors, scheduleTimer],
  );

  /** React to toggling the brass lantern hanging under T3. */
  const reactLanternToggle = useCallback(
    (turnedOn: boolean) => {
      if (!enabled) return;
      const now = Date.now();
      const nearby = climbersRef.current.filter(
        (c) => (c.tier === 3 || c.tier === 2) && c.userId !== excursionRef.current?.userId,
      );
      if (nearby.length === 0) return;
      const speaker = nearby.find((c) => c.tier === 3) ?? nearby[0];
      const isRich = perfRef.current === "rich";
      lastBubbleAtRef.current = now;

      patchActors(
        nearby.map((c) => ({
          userId: c.userId,
          bumpEmote: true,
          bumpMotion: c.userId === speaker.userId,
          patch: {
            dir: c.tier === 3 ? -1 : 1,
            lookX: c.tier === 3 ? -1.4 : 1.4,
            lookY: c.tier === 3 ? 1.6 : -1.0,
            expr: turnedOn ? "excited" : "surprised",
            motion: c.userId === speaker.userId ? "wiggle" : "none",
            emote: turnedOn ? "🏮" : "💡",
            bubble: c.userId === speaker.userId ? (turnedOn ? "Ấm áp quá 🏮" : "Ơ, tối thui!") : undefined,
            burstAnimated: isRich && c.userId === speaker.userId && Boolean(normalizeMascotId(c.selectedMascot)),
            until: now + 2600,
          },
        })),
        true,
        true,
      );
    },
    [enabled, patchActors],
  );

  /** React to opening or closing the T7 treasure chest. */
  const reactChestToggle = useCallback(
    (opened: boolean) => {
      if (!enabled) return;
      const now = Date.now();
      const nearby = climbersRef.current.filter(
        (c) => (c.tier === 7 || c.tier === 6) && c.userId !== excursionRef.current?.userId,
      );
      if (nearby.length === 0) return;
      const speaker = nearby.find((c) => c.tier === 7) ?? nearby[0];
      const isRich = perfRef.current === "rich";
      lastBubbleAtRef.current = now;

      patchActors(
        nearby.map((c) => {
          const isT7 = c.tier === 7;
          return {
            userId: c.userId,
            bumpEmote: true,
            bumpMotion: opened && isT7,
            patch: {
              dir: isT7 ? 1 : 1,
              lookX: isT7 ? 1.5 : 1.2,
              lookY: isT7 ? 0.4 : -2.2,
              expr: opened ? (isT7 ? "love" : "surprised") : "thinking",
              motion: opened && isT7 ? "hop" : "none",
              emote: opened ? (isT7 ? "🪙" : "👀") : "🔒",
              bubble:
                c.userId === speaker.userId
                  ? opened
                    ? isT7
                      ? "Kho báu!! 🪙"
                      : "Xin 1 xu!"
                    : "Cất kỹ nhé!"
                  : undefined,
              burstAnimated: isRich && c.userId === speaker.userId && Boolean(normalizeMascotId(c.selectedMascot)),
              until: now + 2800,
            },
          };
        }),
        true,
        true,
      );
    },
    [enabled, patchActors],
  );

  /** React to popping one of the 3 glowing magic beans at the roots. */
  const reactMagicBean = useCallback(() => {
    if (!enabled) return;
    const now = Date.now();
    const t1 = climbersRef.current.filter((c) => c.tier === 1 && c.userId !== excursionRef.current?.userId);
    if (t1.length === 0) return;
    const speaker = t1.find((c) => c.online) ?? t1[0];
    const isRich = perfRef.current === "rich";
    lastBubbleAtRef.current = now;

    patchActors(
      t1.slice(0, 3).map((c) => ({
        userId: c.userId,
        bumpMotion: c.userId === speaker.userId,
        bumpEmote: c.userId === speaker.userId,
        patch: {
          dir: -1,
          lookY: 1.8,
          expr: "excited",
          motion: c.userId === speaker.userId ? "hop" : "none",
          emote: c.userId === speaker.userId ? "✨" : undefined,
          bubble: c.userId === speaker.userId ? "Đậu phát sáng!" : undefined,
          burstAnimated: isRich && c.userId === speaker.userId && Boolean(normalizeMascotId(c.selectedMascot)),
          until: now + 2400,
        },
      })),
      true,
      true,
    );
  }, [enabled, patchActors]);

  /** React to clicking the wrought-iron cloud gate separating T4 and T5. */
  const reactCloudGateClick = useCallback((): string => {
    const unlocked = cloudUnlockedRef.current;
    setGateRattling(true);
    scheduleTimer(() => setGateRattling(false), 520);

    if (enabled) {
      const now = Date.now();
      const t4 = climbersRef.current.find((c) => c.tier === 4 && c.userId !== excursionRef.current?.userId);
      const t5 = climbersRef.current.find((c) => c.tier === 5 && c.userId !== excursionRef.current?.userId);
      const speaker = t4 ?? t5;
      if (speaker) {
        lastBubbleAtRef.current = now;
        patchActors(
          [
            {
              userId: speaker.userId,
              bumpMotion: true,
              bumpEmote: true,
              patch: {
                dir: speaker.tier === 4 ? 1 : -1,
                lookY: speaker.tier === 4 ? -2.0 : 1.8,
                expr: unlocked ? "wave" : speaker.tier === 4 ? "push" : "wave",
                motion: "wiggle",
                emote: unlocked ? "☁️" : "🔑",
                bubble: unlocked ? "Chào mừng lên mây!" : pick(QUIPS_CLOUD_KNOCK),
                burstAnimated: perfRef.current === "rich" && Boolean(normalizeMascotId(speaker.selectedMascot)),
                until: now + 2600,
              },
            },
          ],
          true,
          true,
        );
      }
    }

    return unlocked
      ? "Cổng mây đã mở — bạn đủ chuẩn chinh phục Bậc 5–8!"
      : "Cổng mây đang khóa — đạt ≥ 60% kỳ thi thăng hạng hoặc chờ GV duyệt.";
  }, [enabled, patchActors, scheduleTimer]);

  /** Launch a stage-local golden cheer star toward `targetUserId` and make them celebrate. */
  const sendCheerStar = useCallback(
    (targetUserId: string, targetName: string, targetTier: number, viewerTier: number | null) => {
      if (!enabled) return;
      const list = climbersRef.current;
      const onTargetTier = list.filter((c) => c.tier === targetTier);
      const targetIdx = Math.max(0, onTargetTier.findIndex((c) => c.userId === targetUserId));
      const to = getTierPerchPct(targetTier, targetIdx, Math.max(1, onTargetTier.length));
      const from = viewerTier !== null ? getTierPerchPct(viewerTier, 0, 1) : { x: 50, y: 92 };
      const seq = ++seqRef.current;

      if (excursionRef.current?.userId === targetUserId) setExcursion(null);
      setCheerStar({ seq, fromX: from.x, fromY: from.y - 3, toX: to.x, toY: to.y - 3, targetName });
      const flightMs = perfRef.current === "eco" ? 280 : 720;

      scheduleTimer(() => {
        setCheerStar((cur) => (cur?.seq === seq ? null : cur));
        const now = Date.now();
        lastBubbleAtRef.current = now;
        const target = climbersRef.current.find((c) => c.userId === targetUserId);
        if (!target) return;
        patchActors(
          [
            {
              userId: target.userId,
              bumpMotion: true,
              bumpEmote: true,
              patch: {
                expr: "love",
                motion: "hop",
                emote: "⭐",
                bubble: pick(QUIPS_CHEERED),
                burstAnimated: Boolean(normalizeMascotId(target.selectedMascot)),
                until: now + 3200,
              },
            },
          ],
          true,
          true,
        );
      }, flightMs);
    },
    [enabled, patchActors, scheduleTimer],
  );

  // ── Start an occasional Rich-mode vine-climb / umbrella-glide excursion ──
  const launchExcursion = useCallback(
    (actor: SandboxClimberInput, targetTier: number) => {
      const skin = normalizeMascotId(actor.selectedMascot);
      if (!skin) return;
      const list = climbersRef.current;
      const homeRow = list.filter((c) => c.tier === actor.tier);
      const homeIdx = Math.max(0, homeRow.findIndex((c) => c.userId === actor.userId));
      const home = getTierPerchPct(actor.tier, homeIdx, Math.max(1, homeRow.length));
      const targetSlot = TIER_SLOTS[targetTier];
      if (!targetSlot) return;
      const targetPerch = getTierPerchPct(targetTier, 0, 1);
      const goingUp = targetTier > actor.tier;
      const vineX = 50;
      const peekX = targetSlot.side === "left" ? 41 : targetSlot.side === "right" ? 59 : 50;
      const seq = ++seqRef.current;
      lastExcursionAtRef.current = Date.now();
      lastBubbleAtRef.current = Date.now();

      // Phase 1: walk to central vine
      setExcursion({
        seq,
        userId: actor.userId,
        skin,
        displayName: actor.displayName,
        fromTier: actor.tier,
        toTier: targetTier,
        phase: "to-vine",
        xPct: home.x,
        yPct: home.y,
        moveMs: 0,
        expr: "happy",
        dir: vineX >= home.x ? 1 : -1,
      });

      scheduleTimer(() => {
        setExcursion((cur) =>
          cur?.seq === seq
            ? { ...cur, xPct: vineX, yPct: home.y, moveMs: 900, expr: "sprint", dir: vineX >= home.x ? 1 : -1 }
            : cur,
        );
      }, 40);

      // Phase 2: climb up/down the braided central vine
      scheduleTimer(() => {
        setExcursion((cur) =>
          cur?.seq === seq
            ? {
                ...cur,
                phase: "climb",
                xPct: vineX,
                yPct: targetPerch.y,
                moveMs: 1700,
                expr: goingUp ? "climb" : "fly",
                dir: targetSlot.side === "left" ? -1 : 1,
                bubble: goingUp ? "Leo thăm tí!" : "Lượn xuống chơi!",
              }
            : cur,
        );
      }, 980);

      // Phase 3: peek & wave at the neighboring tier
      scheduleTimer(() => {
        setExcursion((cur) =>
          cur?.seq === seq
            ? {
                ...cur,
                phase: "peek",
                xPct: peekX,
                yPct: targetPerch.y,
                moveMs: 650,
                expr: "wave",
                dir: targetSlot.side === "left" ? -1 : 1,
                bubble: "Chào tầng này! 👋",
              }
            : cur,
        );
      }, 2750);

      // Phase 4: return home — glide with blue umbrella if higher, climb back if lower
      scheduleTimer(() => {
        setExcursion((cur) =>
          cur?.seq === seq
            ? {
                ...cur,
                phase: "glide",
                xPct: home.x,
                yPct: home.y,
                moveMs: 1900,
                expr: goingUp ? "fly" : "climb",
                dir: home.x >= peekX ? 1 : -1,
                bubble: undefined,
              }
            : cur,
        );
      }, 4400);

      // Phase 5: land softly back in its own leaf slot
      scheduleTimer(() => {
        setExcursion((cur) => (cur?.seq === seq ? null : cur));
        patchActors([
          {
            userId: actor.userId,
            bumpMotion: true,
            bumpEmote: true,
            patch: { expr: "happy", motion: "hop", emote: "✨", until: Date.now() + 1200 },
          },
        ]);
      }, 6400);
    },
    [patchActors, scheduleTimer],
  );

  // ── Coarse autonomous director loop (zero rAF, paused when off-screen/hidden) ──
  useEffect(() => {
    if (!enabled || !stageActive) return;
    const intervalMs = perfMode === "eco" ? 4600 : 2300;

    const tick = () => {
      const now = Date.now();
      const isRich = perfRef.current === "rich";

      // 1. Expire finished actor poses without dropping resting stroll `dx`
      setActors((prev) => {
        let changed = false;
        const next: Record<string, SandboxActorState> = { ...prev };
        for (const [uid, st] of Object.entries(next)) {
          if (st.until > 0 && now >= st.until) {
            next[uid] = {
              dx: isRich ? st.dx : 0,
              walkMs: 1200,
              motion: "none",
              motionSeq: st.motionSeq,
              burstAnimated: false,
              blinking: false,
              emoteSeq: st.emoteSeq,
              until: 0,
            };
            changed = true;
          }
        }
        return changed ? next : prev;
      });

      const visibleTiers = visibleTiersRef.current;
      const busyUid = excursionRef.current?.userId;
      const all = climbersRef.current;
      const visible = all.filter((c) => visibleTiers.has(c.tier) && c.userId !== busyUid);
      if (visible.length === 0) return;

      const isAwake = (c: SandboxClimberInput) => c.online || c.isViewer;
      const trulyAwake = visible.filter(isAwake);
      // If nobody on the visible tiers is currently connected (e.g. solo late-night learner or admin preview),
      // let up to 2 climbers gently daydream/react so the sandbox still feels alive without waking the whole tree.
      const onlineVisible = trulyAwake.length > 0 ? trulyAwake : visible.slice(0, 2);
      const offlineVisible = visible.filter((c) => !isAwake(c));
      const canSpeak = now - lastBubbleAtRef.current >= (isRich ? 5200 : 9000);

      // Subtle random eye blink on 1 online visible Mochi (very cheap, adds life)
      const blinkPool = onlineVisible.filter((c) => Boolean(normalizeMascotId(c.selectedMascot)));
      if (blinkPool.length > 0 && Math.random() < (isRich ? 0.55 : 0.25)) {
        const blinker = pick(blinkPool);
        patchActors([{ userId: blinker.userId, patch: { blinking: true } }]);
        scheduleTimer(() => {
          patchActors([{ userId: blinker.userId, patch: { blinking: false } }]);
        }, 160);
      }

      // If only offline climbers are visible, float a cozy `zZ` occasionally
      if (onlineVisible.length === 0) {
        if (offlineVisible.length > 0 && Math.random() < 0.4) {
          const sleeper = pick(offlineVisible);
          patchActors([
            { userId: sleeper.userId, bumpEmote: true, patch: { emote: "zZ", until: now + 1800 } },
          ]);
        }
        return;
      }

      // Occasional Rich-mode vine excursion between adjacent visible tiers (max 1 at a time)
      if (
        isRich &&
        !excursionRef.current &&
        now - lastExcursionAtRef.current >= 16_000 &&
        Math.random() < 0.22
      ) {
        const travelers = onlineVisible.filter((c) => Boolean(normalizeMascotId(c.selectedMascot)) && !c.isViewer);
        const candidates = travelers.length > 0 ? travelers : blinkPool;
        if (candidates.length > 0) {
          const actor = pick(candidates);
          const neighborTiers = [actor.tier + 1, actor.tier - 1].filter(
            (t) =>
              t >= 1 &&
              t <= 8 &&
              visibleTiers.has(t) &&
              !(actor.tier === 4 && t === 5 && !cloudUnlockedRef.current),
          );
          if (neighborTiers.length > 0) {
            launchExcursion(actor, pick(neighborTiers));
            return;
          }
        }
      }

      // Group total & active visible climbers by tier (use total count so strolls never bump sleeping neighbors)
      const totalByTier = new Map<number, number>();
      for (const c of all) totalByTier.set(c.tier, (totalByTier.get(c.tier) ?? 0) + 1);
      const byTier = new Map<number, SandboxClimberInput[]>();
      for (const c of onlineVisible) {
        const arr = byTier.get(c.tier);
        if (arr) arr.push(c);
        else byTier.set(c.tier, [c]);
      }

      const roll = Math.random();
      const speaker = pick(onlineVisible);
      const hasMochi = Boolean(normalizeMascotId(speaker.selectedMascot));

      // Scene A: Same-leaf meetup / high-five (when 2+ active climbers share a visible leaf)
      const socialTiers = [...byTier.entries()].filter(([, arr]) => arr.length >= 2);
      if (roll < 0.24 && socialTiers.length > 0) {
        const [tierNum, row] = pick(socialTiers);
        const totalOnTier = totalByTier.get(tierNum) ?? row.length;
        const a = row[0];
        const b = row[1];
        const bubble = canSpeak ? pick(QUIPS_MEETUP) : undefined;
        if (bubble) lastBubbleAtRef.current = now;
        patchActors(
          [
            {
              userId: a.userId,
              bumpEmote: true,
              bumpMotion: isRich,
              patch: {
                dx: isRich && totalOnTier <= 3 ? 6 : 0,
                walkMs: 850,
                dir: 1,
                lookX: 1.6,
                lookY: 0,
                expr: "highfive",
                motion: isRich ? "wiggle" : "none",
                emote: "🤝",
                bubble,
                burstAnimated: isRich && Boolean(normalizeMascotId(a.selectedMascot)),
                until: now + 3000,
              },
            },
            {
              userId: b.userId,
              bumpEmote: true,
              bumpMotion: isRich,
              patch: {
                dx: isRich && totalOnTier <= 3 ? -6 : 0,
                walkMs: 850,
                dir: -1,
                lookX: -1.6,
                lookY: 0,
                expr: "wave",
                motion: isRich ? "wiggle" : "none",
                emote: "💛",
                burstAnimated: false,
                until: now + 3000,
              },
            },
          ],
          Boolean(bubble),
          true,
        );
        return;
      }

      // Scene B: Envy peek UP at a higher occupied tier (or knock on Cloud Gate from T4)
      if (roll < 0.48) {
        const hasHigher = all.some((c) => c.tier > speaker.tier);
        if (speaker.tier === 4 && !cloudUnlockedRef.current && (speaker.pendingPromotionTier !== null || Math.random() < 0.55)) {
          const bubble = canSpeak ? pick(QUIPS_CLOUD_KNOCK) : undefined;
          if (bubble) lastBubbleAtRef.current = now;
          patchActors(
            [
              {
                userId: speaker.userId,
                bumpEmote: true,
                patch: {
                  dir: 1,
                  lookX: 1.2,
                  lookY: -2.2,
                  expr: "push",
                  emote: "☁️",
                  bubble,
                  burstAnimated: isRich && hasMochi,
                  until: now + 2900,
                },
              },
            ],
            Boolean(bubble),
            true,
          );
          return;
        }
        if (hasHigher) {
          const slot = TIER_SLOTS[speaker.tier];
          const bubble = canSpeak ? pick(QUIPS_ENVY) : undefined;
          if (bubble) lastBubbleAtRef.current = now;
          patchActors(
            [
              {
                userId: speaker.userId,
                bumpEmote: true,
                patch: {
                  dir: slot?.side === "left" ? 1 : -1,
                  lookX: slot?.side === "left" ? 1.0 : -1.0,
                  lookY: -2.4,
                  expr: Math.random() < 0.65 ? "thinking" : "surprised",
                  emote: "👀",
                  bubble,
                  burstAnimated: false,
                  until: now + 3000,
                },
              },
            ],
            Boolean(bubble),
            false,
          );
          return;
        }
      }

      // Scene C: Prop curiosity on its own leaf (nest, firefly jar, flag, crystal, chest, trophy)
      const propInfo = PROP_QUIPS[speaker.tier];
      if (roll < 0.66 && propInfo) {
        const isOpenChest = speaker.tier === 7 && chestOpenRef.current;
        const bubble = canSpeak ? (isOpenChest ? "Nhiều vàng quá!" : pick(propInfo.lines)) : undefined;
        if (bubble) lastBubbleAtRef.current = now;
        patchActors(
          [
            {
              userId: speaker.userId,
              bumpEmote: true,
              patch: {
                dir: propInfo.dir,
                lookX: propInfo.dir * 1.6,
                lookY: 0.4,
                expr: isOpenChest ? "love" : propInfo.expr,
                emote: isOpenChest ? "✨" : propInfo.emote,
                bubble,
                burstAnimated: isRich && hasMochi && speaker.tier === 8,
                until: now + 3000,
              },
            },
          ],
          Boolean(bubble),
          isRich && speaker.tier === 8,
        );
        return;
      }

      // Scene D: Gentle leaf stroll (Rich mode only, only when leaf has spare room <= 3 climbers total)
      const totalOnSpeakerTier = totalByTier.get(speaker.tier) ?? 1;
      if (isRich && roll < 0.84 && totalOnSpeakerTier <= 3) {
        const targetDx = Math.round((Math.random() * 2 - 1) * (totalOnSpeakerTier === 1 ? 26 : 12));
        const curDx = actorsRef.current[speaker.userId]?.dx ?? 0;
        const dir: 1 | -1 = targetDx >= curDx ? 1 : -1;
        patchActors([
          {
            userId: speaker.userId,
            bumpMotion: true,
            patch: {
              dx: targetDx,
              walkMs: 1400,
              dir,
              lookX: dir * 1.2,
              lookY: 0,
              expr: "happy",
              motion: "walk",
              until: now + 2200,
            },
          },
        ]);
        scheduleTimer(() => {
          patchActors([{ userId: speaker.userId, patch: { motion: "none", expr: Math.random() < 0.4 ? "sit" : "idle" } }]);
        }, 1450);
        return;
      }

      // Scene E: Cozy coding / waving down / sitting
      if (speaker.tier > 1 && Math.random() < 0.5) {
        const bubble = canSpeak ? pick(QUIPS_WAVE_DOWN) : undefined;
        if (bubble) lastBubbleAtRef.current = now;
        patchActors(
          [
            {
              userId: speaker.userId,
              bumpEmote: true,
              patch: {
                lookY: 2.2,
                expr: "wave",
                emote: "👋",
                bubble,
                burstAnimated: isRich && hasMochi,
                until: now + 2800,
              },
            },
          ],
          Boolean(bubble),
          true,
        );
      } else if (hasMochi) {
        const bubble = canSpeak && Math.random() < 0.45 ? pick(QUIPS_CODING) : undefined;
        if (bubble) lastBubbleAtRef.current = now;
        patchActors(
          [
            {
              userId: speaker.userId,
              patch: {
                expr: Math.random() < 0.65 ? "coding" : "sit",
                bubble,
                until: now + 3800,
              },
            },
          ],
          Boolean(bubble),
          false,
        );
      } else if (offlineVisible.length > 0) {
        const sleeper = pick(offlineVisible);
        patchActors([{ userId: sleeper.userId, bumpEmote: true, patch: { emote: "zZ", until: now + 1800 } }]);
      }
    };

    const id = window.setInterval(tick, intervalMs);
    return () => window.clearInterval(id);
  }, [enabled, stageActive, perfMode, launchExcursion, patchActors, scheduleTimer, visibleTiersRef]);

  return {
    actors,
    excursion,
    cheerStar,
    gateRattling,
    reactLeafBounce,
    reactLanternToggle,
    reactChestToggle,
    reactMagicBean,
    reactCloudGateClick,
    sendCheerStar,
  };
}
