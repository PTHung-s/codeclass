import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Play, Pause, RotateCcw, SkipBack, SkipForward, Code2, Shield } from "lucide-react";
import { cn } from "../../../lib/utils";
import type {
  BlockVizScene,
  BlockVizStep,
  VizCell,
  VizFlight,
  VizGrid,
  VizPtrMove,
  VizRow,
  VizSwap,
  VizTone,
} from "./types";
import "./blockViz.css";

const SPEEDS = [0.7, 1, 1.5] as const;
const CRUISE_PX_PER_SEC = 165;

function toneVar(tone?: VizTone | "done"): string {
  switch (tone) {
    case "success":
      return "var(--bv-success)";
    case "warning":
      return "var(--bv-warning)";
    case "error":
      return "var(--bv-error)";
    case "primary":
      return "var(--bv-primary)";
    default:
      return "var(--bv-muted)";
  }
}

function tileToneClass(tone?: VizTone | "done"): string {
  switch (tone) {
    case "primary":
      return "bv-tone-primary";
    case "done":
      return "bv-tone-done";
    case "success":
      return "bv-tone-success";
    case "warning":
      return "bv-tone-warning";
    case "error":
      return "bv-tone-error";
    default:
      return "";
  }
}

function computeFlightDurationMs(distPx: number, speed: number): number {
  const baseMs = 540 + (distPx / CRUISE_PX_PER_SEC) * 1000;
  const clampedMs = Math.min(2100, Math.max(760, baseMs));
  return Math.round(clampedMs / speed);
}

interface BlockStageVisualizerProps {
  scene: BlockVizScene;
  /** "stage" = stacked vertical layout for left 5-col stage; "wide" = 2-col layout for right reading card */
  layout?: "stage" | "wide";
  className?: string;
  onTryCode?: (code: string, label: string) => void;
}

export default function BlockStageVisualizer({
  scene,
  layout = "stage",
  className,
  onTryCode,
}: BlockStageVisualizerProps) {
  const steps = scene.steps;
  const [stepIdx, setStepIdx] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [speedIdx, setSpeedIdx] = useState(1);
  const [animateNonce, setAnimateNonce] = useState(1);
  const [shouldAnimate, setShouldAnimate] = useState(true);

  const [verdictRevealed, setVerdictRevealed] = useState(false);
  const [ptrSettled, setPtrSettled] = useState(false);
  const [swapSettled, setSwapSettled] = useState(false);
  const [flightsSettled, setFlightsSettled] = useState(false);
  const [policePhase, setPolicePhase] = useState<"hidden" | "appear" | "scan" | "pass" | "alert">("hidden");
  const [revealedOutCount, setRevealedOutCount] = useState(0);

  const rootRef = useRef<HTMLDivElement>(null);
  const flightLayerRef = useRef<HTMLDivElement>(null);
  const fxLayerRef = useRef<HTMLDivElement>(null);
  const stepTimerRef = useRef<number | null>(null);
  const runIdRef = useRef(0);
  const cleanupsRef = useRef<Array<() => void>>([]);
  const playingRef = useRef(playing);
  const speedRef = useRef<number>(SPEEDS[speedIdx]);

  playingRef.current = playing;
  speedRef.current = SPEEDS[speedIdx];

  const clearStepTimer = useCallback(() => {
    if (stepTimerRef.current !== null) {
      window.clearTimeout(stepTimerRef.current);
      stepTimerRef.current = null;
    }
  }, []);

  const clearAnims = useCallback(() => {
    cleanupsRef.current.forEach((fn) => {
      try {
        fn();
      } catch {
        // ignore
      }
    });
    cleanupsRef.current = [];
    if (flightLayerRef.current) flightLayerRef.current.innerHTML = "";
    if (fxLayerRef.current) fxLayerRef.current.innerHTML = "";
  }, []);

  // Reset cleanly whenever scene changes (switching slide or lesson)
  useEffect(() => {
    clearStepTimer();
    clearAnims();
    setStepIdx(0);
    setPlaying(true);
    setShouldAnimate(true);
    setAnimateNonce((n) => n + 1);
  }, [scene, clearStepTimer, clearAnims]);

  useEffect(() => {
    return () => {
      runIdRef.current++;
      clearStepTimer();
      clearAnims();
    };
  }, [clearStepTimer, clearAnims]);

  const safeIdx = Math.min(stepIdx, Math.max(0, steps.length - 1));
  const step: BlockVizStep | undefined = steps[safeIdx];

  // Determine whether we currently display preState or settled post-state
  const hasDeferredVerdict = Boolean(shouldAnimate && step?.deferVerdict && step?.policeCheck);
  const hasDeferredPtr = Boolean(shouldAnimate && (step?.ptrMove || step?.policeCheck?.afterPtrMove));
  const hasDeferredSwap = Boolean(shouldAnimate && step?.swaps && step.swaps.length > 0);
  const hasDeferredFlight = Boolean(
    shouldAnimate && step?.preState && step?.flights && step.flights.some((f) => !f.to.startsWith("out-")),
  );

  const usePreSnapshot = Boolean(
    step?.preState &&
      ((hasDeferredVerdict && !verdictRevealed) ||
        (hasDeferredPtr && !ptrSettled) ||
        (hasDeferredSwap && !swapSettled) ||
        (hasDeferredFlight && !flightsSettled)),
  );

  const activeRows: VizRow[] | undefined = usePreSnapshot && step?.preState?.rows ? step.preState.rows : step?.rows;
  const activeBoxes: VizCell[] | undefined = usePreSnapshot && step?.preState?.boxes ? step.preState.boxes : step?.boxes;
  const activeGrid: VizGrid | undefined = usePreSnapshot && step?.preState?.grid ? step.preState.grid : step?.grid;

  const showOutputPanel = useMemo(() => {
    if (scene.hasOutput === false) return false;
    if (scene.hasOutput === true) return true;
    return steps.some((s) => Array.isArray(s.output) && s.output.length > 0);
  }, [scene.hasOutput, steps]);

  // Run causal animations for the current step
  useEffect(() => {
    if (!step) return;
    runIdRef.current++;
    const myRunId = runIdRef.current;
    clearStepTimer();
    clearAnims();

    const speed = speedRef.current;
    const outList = step.output || [];
    const animate = shouldAnimate;

    const deferV = Boolean(animate && step.deferVerdict && step.policeCheck);
    const deferP = Boolean(animate && (step.ptrMove || step.policeCheck?.afterPtrMove));
    const deferS = Boolean(animate && step.swaps && step.swaps.length > 0);
    const deferF = Boolean(animate && step.preState && step.flights && step.flights.some((f) => !f.to.startsWith("out-")));

    setVerdictRevealed(!deferV);
    setPtrSettled(!deferP);
    setSwapSettled(!deferS);
    setFlightsSettled(!deferF);

    if (!step.policeCheck) {
      setPolicePhase("hidden");
    } else if (!animate) {
      setPolicePhase(step.policeCheck.verdict === "destroy" ? "alert" : "pass");
    } else {
      setPolicePhase("hidden");
    }

    // Determine initial revealed output count before incoming out-* flights land
    let initOutCount = outList.length;
    if (animate && step.flights && step.flights.length > 0) {
      for (const f of step.flights) {
        if (f.to.startsWith("out-")) {
          const idx = Number(f.to.slice(4));
          if (!Number.isNaN(idx)) initOutCount = Math.min(initOutCount, idx);
        }
      }
    }
    setRevealedOutCount(initOutCount);

    const scheduleAdvance = (animEndMs: number) => {
      if (runIdRef.current !== myRunId) return;
      if (!playingRef.current) return;
      if (safeIdx >= steps.length - 1) {
        setPlaying(false);
        return;
      }
      const waitMs =
        animEndMs > 0
          ? animEndMs + Math.round(1150 / speedRef.current)
          : Math.round(1800 / speedRef.current);

      stepTimerRef.current = window.setTimeout(() => {
        if (runIdRef.current !== myRunId || !playingRef.current) return;
        setShouldAnimate(true);
        setStepIdx((prev) => {
          const next = prev + 1;
          if (next >= steps.length - 1) {
            setPlaying(false);
          }
          return Math.min(next, steps.length - 1);
        });
        setAnimateNonce((n) => n + 1);
      }, waitMs);
    };

    if (!animate) {
      return;
    }

    const getRelRect = (el: Element) => {
      const layer = flightLayerRef.current;
      if (!layer) return null;
      const lr = layer.getBoundingClientRect();
      const r = el.getBoundingClientRect();
      return { x: r.left - lr.left, y: r.top - lr.top, w: r.width, h: r.height };
    };

    const queryInRoot = (selector: string): HTMLElement | null => {
      return rootRef.current ? rootRef.current.querySelector(selector) : null;
    };

    const createFlyEl = (text: string | number, w: number, h: number, x: number, y: number, tone: VizTone) => {
      const layer = flightLayerRef.current;
      if (!layer) return null;
      const c = toneVar(tone);
      const el = document.createElement("div");
      el.className = "bv-flying-tile";
      el.textContent = String(text);
      el.style.width = `${Math.max(36, Math.round(w))}px`;
      el.style.height = `${Math.max(36, Math.round(h))}px`;
      el.style.left = `${x}px`;
      el.style.top = `${y}px`;
      el.style.borderColor = c;
      el.style.backgroundColor = `color-mix(in srgb, ${c} 22%, var(--bv-card))`;
      el.style.color = "var(--bv-fg)";
      layer.appendChild(el);
      return el;
    };

    const animateCurve = (
      el: HTMLElement,
      sx: number,
      sy: number,
      dx: number,
      dy: number,
      duration: number,
      arcDir: number = -1,
    ) => {
      const dist = Math.hypot(dx - sx, dy - sy);
      const lift = Math.min(32, Math.max(10, dist * 0.14));
      const ctrlX = (sx + dx) / 2;
      const ctrlY = arcDir < 0 ? Math.min(sy, dy) - lift : Math.max(sy, dy) + lift;
      const frames: Keyframe[] = [];
      const segs = 16;
      for (let k = 0; k <= segs; k++) {
        const t = k / segs;
        const omt = 1 - t;
        const x = omt * omt * sx + 2 * omt * t * ctrlX + t * t * dx;
        const y = omt * omt * sy + 2 * omt * t * ctrlY + t * t * dy;
        const sc = 1 + 0.1 * Math.sin(Math.PI * t);
        frames.push({
          transform: `translate(${(x - sx).toFixed(1)}px, ${(y - sy).toFixed(1)}px) scale(${sc.toFixed(3)})`,
          opacity: k === 0 ? 0.94 : 1,
        });
      }
      return el.animate(frames, {
        duration,
        easing: "cubic-bezier(0.32, 0.04, 0.28, 1)",
        fill: "forwards",
      });
    };

    const spawnFloatingDelta = (cx: number, topY: number, text: string, tone: VizTone) => {
      const fx = fxLayerRef.current;
      if (!fx) return 0;
      const dur = Math.round(640 / speed);
      const c = toneVar(tone);
      const pill = document.createElement("div");
      pill.className = "bv-delta-float";
      pill.textContent = text;
      pill.style.color = c;
      pill.style.backgroundColor = `color-mix(in srgb, ${c} 16%, var(--bv-card))`;
      pill.style.left = `${cx}px`;
      pill.style.top = `${topY - 4}px`;
      fx.appendChild(pill);

      const anim = pill.animate(
        [
          { transform: "translate(-50%, 6px) scale(0.72)", opacity: 0 },
          { transform: "translate(-50%, -14px) scale(1.14)", opacity: 1, offset: 0.34 },
          { transform: "translate(-50%, -22px) scale(1.04)", opacity: 1, offset: 0.72 },
          { transform: "translate(-50%, -30px) scale(0.92)", opacity: 0 },
        ],
        { duration: dur, easing: "cubic-bezier(0.22, 1, 0.36, 1)", fill: "forwards" },
      );
      cleanupsRef.current.push(() => {
        anim.cancel();
        pill.remove();
      });
      anim.onfinish = () => pill.remove();
      return dur;
    };

    const spawnDestroyShards = (cx: number, cy: number) => {
      const fx = fxLayerRef.current;
      if (!fx) return 0;
      const dur = Math.round(620 / speed);
      const angles = [0, 36, 72, 108, 144, 180, 216, 252, 288, 324];
      angles.forEach((deg, idx) => {
        const rad = (deg * Math.PI) / 180;
        const dist = 32 + (idx % 3) * 14;
        const tx = Math.cos(rad) * dist;
        const ty = Math.sin(rad) * dist;
        const shard = document.createElement("div");
        shard.className = "bv-shard";
        const sz = idx % 2 === 0 ? 9 : 7;
        shard.style.width = `${sz}px`;
        shard.style.height = `${sz}px`;
        shard.style.left = `${(cx - sz / 2).toFixed(1)}px`;
        shard.style.top = `${(cy - sz / 2).toFixed(1)}px`;
        shard.style.backgroundColor = idx % 2 === 0 ? "#ef4444" : "#3b82f6";
        fx.appendChild(shard);

        const rot = (idx % 2 === 0 ? 1 : -1) * (150 + (idx % 3) * 40);
        const anim = shard.animate(
          [
            { transform: "translate(0px, 0px) rotate(0deg) scale(1.15)", opacity: 1 },
            {
              transform: `translate(${(tx * 0.65).toFixed(1)}px, ${(ty * 0.65).toFixed(1)}px) rotate(${(rot * 0.55).toFixed(0)}deg) scale(0.95)`,
              opacity: 0.9,
              offset: 0.52,
            },
            { transform: `translate(${tx.toFixed(1)}px, ${ty.toFixed(1)}px) rotate(${rot}deg) scale(0.15)`, opacity: 0 },
          ],
          { duration: dur, easing: "cubic-bezier(0.18, 0.72, 0.3, 1)", fill: "forwards" },
        );
        cleanupsRef.current.push(() => {
          anim.cancel();
          shard.remove();
        });
        anim.onfinish = () => shard.remove();
      });
      return dur;
    };

    const runPointerMove = (pm: VizPtrMove, onSettled: () => void): number => {
      const fromSlot = queryInRoot(`[data-ptr-slot="${pm.fromId}"]`);
      const toSlot = pm.toId ? queryInRoot(`[data-ptr-slot="${pm.toId}"]`) : null;
      if (!fromSlot) {
        onSettled();
        return 0;
      }
      const fRect = getRelRect(fromSlot);
      if (!fRect) {
        onSettled();
        return 0;
      }
      const tRect = toSlot
        ? getRelRect(toSlot) || { x: fRect.x + (pm.exitDx || 44), y: fRect.y, w: fRect.w, h: fRect.h }
        : { x: fRect.x + (pm.exitDx || 44), y: fRect.y, w: fRect.w, h: fRect.h };

      const riseDelayMs = Math.round(360 / speed);
      const glideDurMs = Math.round(540 / speed);

      spawnFloatingDelta(fRect.x + fRect.w / 2, fRect.y, pm.delta, pm.tone);

      const tId = window.setTimeout(() => {
        if (runIdRef.current !== myRunId) return;
        const oldBadge = fromSlot.querySelector(".bv-ptr-badge") as HTMLElement | null;
        if (oldBadge) oldBadge.style.opacity = "0";

        const fx = fxLayerRef.current;
        if (!fx) {
          onSettled();
          return;
        }

        const c = toneVar(pm.tone);
        const flyPtr = document.createElement("div");
        flyPtr.className = "bv-flying-ptr";
        flyPtr.textContent = pm.toLabel;
        flyPtr.style.backgroundColor = `color-mix(in srgb, ${c} 22%, var(--bv-card))`;
        flyPtr.style.color = c;
        flyPtr.style.border = `1.5px solid color-mix(in srgb, ${c} 55%, transparent)`;
        flyPtr.style.left = `${fRect.x + fRect.w / 2}px`;
        flyPtr.style.top = `${fRect.y}px`;
        fx.appendChild(flyPtr);

        const dx = tRect.x + tRect.w / 2 - (fRect.x + fRect.w / 2);
        const dy = tRect.y - fRect.y;

        const anim = flyPtr.animate(
          [
            { transform: "translate(-50%, 0px) scale(1.06)", opacity: 1 },
            {
              transform: `translate(calc(-50% + ${(dx * 0.5).toFixed(1)}px), ${(dy * 0.5 - 10).toFixed(1)}px) scale(1.16)`,
              opacity: 1,
              offset: 0.5,
            },
            { transform: `translate(calc(-50% + ${dx.toFixed(1)}px), ${dy.toFixed(1)}px) scale(1)`, opacity: pm.toId ? 1 : 0 },
          ],
          { duration: glideDurMs, easing: "cubic-bezier(0.32, 0.04, 0.28, 1)", fill: "forwards" },
        );
        cleanupsRef.current.push(() => {
          anim.cancel();
          flyPtr.remove();
          if (oldBadge) oldBadge.style.opacity = "";
        });
        anim.onfinish = () => {
          flyPtr.remove();
          if (oldBadge) oldBadge.style.opacity = "";
          if (runIdRef.current === myRunId) onSettled();
        };
      }, riseDelayMs);
      cleanupsRef.current.push(() => window.clearTimeout(tId));
      return riseDelayMs + glideDurMs;
    };

    const runFlights = (flights: VizFlight[], minDelayBaseMs = 0): number => {
      let maxMs = 0;
      flights.forEach((f) => {
        const srcEl = queryInRoot(`[data-tile-id="${f.from}"]`);
        const dstEl = queryInRoot(`[data-tile-id="${f.to}"]`);
        if (!srcEl || !dstEl) {
          if (f.to.startsWith("out-")) {
            const outIdx = Number(f.to.slice(4));
            if (!Number.isNaN(outIdx)) setRevealedOutCount((c) => Math.max(c, outIdx + 1));
          }
          return;
        }
        const s = getRelRect(srcEl);
        const d = getRelRect(dstEl);
        if (!s || !d) return;

        const dist = Math.hypot(d.x - s.x, d.y - s.y);
        const dur = computeFlightDurationMs(dist, speed);
        const baseDelay = Math.max(f.delay || 0, minDelayBaseMs);
        const delayMs = baseDelay > 0 ? Math.round(baseDelay / speed) : 0;
        maxMs = Math.max(maxMs, delayMs + dur);

        const start = () => {
          if (runIdRef.current !== myRunId) return;
          const fly = createFlyEl(f.value, d.w, d.h, s.x, s.y, f.tone || "success");
          if (!fly) return;
          const anim = animateCurve(fly, s.x, s.y, d.x, d.y, dur, -1);
          cleanupsRef.current.push(() => {
            anim.cancel();
            fly.remove();
          });
          anim.onfinish = () => {
            fly.remove();
            if (runIdRef.current !== myRunId) return;
            dstEl.classList.remove("bv-tile-land");
            void dstEl.offsetWidth;
            dstEl.classList.add("bv-tile-land");
            if (f.to.startsWith("out-")) {
              const outIdx = Number(f.to.slice(4));
              if (!Number.isNaN(outIdx)) setRevealedOutCount((c) => Math.max(c, outIdx + 1));
            }
          };
        };

        if (delayMs > 0) {
          const tId = window.setTimeout(start, delayMs);
          cleanupsRef.current.push(() => window.clearTimeout(tId));
        } else {
          start();
        }
      });
      return maxMs;
    };

    const runSwaps = (swaps: VizSwap[]): number => {
      let maxMs = 0;
      swaps.forEach((sw) => {
        const elA = queryInRoot(`[data-tile-id="${sw.fromId}"]`);
        const elB = queryInRoot(`[data-tile-id="${sw.toId}"]`);
        if (!elA || !elB) {
          setSwapSettled(true);
          return;
        }
        const rA = getRelRect(elA);
        const rB = getRelRect(elB);
        if (!rA || !rB) {
          setSwapSettled(true);
          return;
        }
        const dist = Math.hypot(rB.x - rA.x, rB.y - rA.y);
        const dur = computeFlightDurationMs(dist, speed);
        const delayMs = sw.delay ? Math.round(sw.delay / speed) : 0;
        maxMs = Math.max(maxMs, delayMs + dur);

        const start = () => {
          if (runIdRef.current !== myRunId) return;
          elA.style.opacity = "0.2";
          elB.style.opacity = "0.2";
          const flyA = createFlyEl(sw.valFrom, rA.w, rA.h, rA.x, rA.y, "warning");
          const flyB = createFlyEl(sw.valTo, rB.w, rB.h, rB.x, rB.y, "primary");
          if (!flyA || !flyB) {
            setSwapSettled(true);
            return;
          }
          const a1 = animateCurve(flyA, rA.x, rA.y, rB.x, rB.y, dur, -1);
          const a2 = animateCurve(flyB, rB.x, rB.y, rA.x, rA.y, dur, 1);
          cleanupsRef.current.push(() => {
            a1.cancel();
            a2.cancel();
            flyA.remove();
            flyB.remove();
            elA.style.opacity = "";
            elB.style.opacity = "";
          });
          a1.onfinish = () => {
            flyA.remove();
            flyB.remove();
            elA.style.opacity = "";
            elB.style.opacity = "";
            if (runIdRef.current === myRunId) setSwapSettled(true);
          };
        };

        if (delayMs > 0) {
          const tId = window.setTimeout(start, delayMs);
          cleanupsRef.current.push(() => window.clearTimeout(tId));
        } else {
          start();
        }
      });
      return maxMs;
    };

    // Launch everything on the next animation frame after DOM layout settles
    const raf1 = window.requestAnimationFrame(() => {
      if (runIdRef.current !== myRunId) return;
      let maxEndMs = 0;

      if (step.ptrMove) {
        const pmDur = runPointerMove(step.ptrMove, () => setPtrSettled(true));
        maxEndMs = Math.max(maxEndMs, pmDur);
      }

      if (step.policeCheck) {
        const pc = step.policeCheck;
        const appearMs = Math.round(340 / speed);
        const scanMs = Math.round(400 / speed);
        const zapMs = Math.round(320 / speed);
        const shardMs = Math.round(620 / speed);
        const afterMoveMs = pc.afterPtrMove ? Math.round((360 + 540 + 140) / speed) : 0;

        // 1. Pop police up neutrally right underneath the target square
        const raf2 = window.requestAnimationFrame(() => {
          if (runIdRef.current === myRunId) setPolicePhase("appear");
        });
        cleanupsRef.current.push(() => window.cancelAnimationFrame(raf2));

        // 2. Neutral blue scan pulse
        const tScan = window.setTimeout(() => {
          if (runIdRef.current === myRunId) setPolicePhase("scan");
        }, appearMs);
        cleanupsRef.current.push(() => window.clearTimeout(tScan));

        // 3. Causal verdict!
        const tVerdict = window.setTimeout(() => {
          if (runIdRef.current !== myRunId) return;
          setVerdictRevealed(true);

          if (pc.verdict === "pass") {
            setPolicePhase("pass");
            if (pc.afterPtrMove) {
              const tPtr = window.setTimeout(() => {
                if (runIdRef.current !== myRunId) return;
                runPointerMove(pc.afterPtrMove!, () => setPtrSettled(true));
              }, Math.round(140 / speed));
              cleanupsRef.current.push(() => window.clearTimeout(tPtr));
            }
          } else {
            setPolicePhase("alert");
            const targetEl = queryInRoot(`[data-tile-id="${pc.targetId}"]`);
            if (targetEl) {
              const r = getRelRect(targetEl);
              if (r) {
                const victim = createFlyEl(pc.value, r.w, r.h, r.x, r.y, "error");
                if (victim) {
                  const animZap = victim.animate(
                    [
                      { transform: "scale(1.02) rotate(0deg)", opacity: 1 },
                      { transform: "scale(1.1) rotate(-7deg)", opacity: 1, offset: 0.35 },
                      { transform: "scale(0.18) rotate(12deg)", opacity: 0 },
                    ],
                    { duration: zapMs, easing: "ease-in", fill: "forwards" },
                  );
                  cleanupsRef.current.push(() => {
                    animZap.cancel();
                    victim.remove();
                  });
                  animZap.onfinish = () => {
                    victim.remove();
                    if (runIdRef.current === myRunId) {
                      spawnDestroyShards(r.x + r.w / 2, r.y + r.h / 2);
                    }
                  };
                }
              }
            }
          }
        }, appearMs + scanMs);
        cleanupsRef.current.push(() => window.clearTimeout(tVerdict));

        const totalPoliceMs =
          pc.verdict === "destroy"
            ? appearMs + scanMs + zapMs + shardMs
            : appearMs + scanMs + Math.max(Math.round(300 / speed), afterMoveMs);
        maxEndMs = Math.max(maxEndMs, totalPoliceMs);
      }

      if (step.flights && step.flights.length > 0) {
        const minFlightDelay = step.policeCheck ? 840 : 0;
        const fDur = runFlights(step.flights, minFlightDelay);
        if (deferF) {
          const tF = window.setTimeout(() => {
            if (runIdRef.current === myRunId) setFlightsSettled(true);
          }, Math.max(0, fDur - 20));
          cleanupsRef.current.push(() => window.clearTimeout(tF));
        }
        maxEndMs = Math.max(maxEndMs, fDur);
      }

      if (step.swaps && step.swaps.length > 0) {
        maxEndMs = Math.max(maxEndMs, runSwaps(step.swaps));
      }

      scheduleAdvance(maxEndMs);
    });
    cleanupsRef.current.push(() => window.cancelAnimationFrame(raf1));
  }, [safeIdx, animateNonce, shouldAnimate, step, steps.length, clearStepTimer, clearAnims]);

  if (!step) return null;

  const isWide = layout === "wide";
  const showPreChip = Boolean(hasDeferredVerdict && !verdictRevealed && step.preChip);
  const chipText = showPreChip ? step.preChip! : step.chip;
  const chipTone: VizTone = showPreChip ? "primary" : step.tone || "primary";
  const activeVars =
    ((hasDeferredVerdict && !verdictRevealed) || (hasDeferredPtr && !ptrSettled)) && step.preVars
      ? step.preVars
      : step.vars;

  const outList = step.output || [];
  const visibleConsoleItems = outList.slice(0, revealedOutCount);

  const handleTogglePlay = () => {
    if (playing) {
      clearStepTimer();
      setPlaying(false);
    } else {
      if (safeIdx >= steps.length - 1) {
        setStepIdx(0);
      }
      setPlaying(true);
      setShouldAnimate(true);
      setAnimateNonce((n) => n + 1);
    }
  };

  const handlePrev = () => {
    clearStepTimer();
    setPlaying(false);
    if (safeIdx > 0) {
      setShouldAnimate(false);
      setStepIdx(safeIdx - 1);
      setAnimateNonce((n) => n + 1);
    }
  };

  const handleNext = () => {
    clearStepTimer();
    setPlaying(false);
    if (safeIdx < steps.length - 1) {
      setShouldAnimate(true);
      setStepIdx(safeIdx + 1);
      setAnimateNonce((n) => n + 1);
    }
  };

  const handleReset = () => {
    clearStepTimer();
    setPlaying(false);
    setShouldAnimate(false);
    setStepIdx(0);
    setAnimateNonce((n) => n + 1);
  };

  const handleDotClick = (idx: number) => {
    clearStepTimer();
    setPlaying(false);
    setShouldAnimate(idx === safeIdx + 1);
    setStepIdx(idx);
    setAnimateNonce((n) => n + 1);
  };

  const handleCycleSpeed = () => {
    setSpeedIdx((i) => (i + 1) % SPEEDS.length);
  };

  const renderTile = (cell: VizCell, key: string, defaultSize: "sm" | "md" = "sm") => {
    const isPoliceTarget = Boolean(step.policeCheck && cell.id && step.policeCheck.targetId === cell.id);
    const isScanning = isPoliceTarget && policePhase === "scan";
    const sz = (cell.size || defaultSize) === "md" ? "min-w-11 h-11 px-1.5" : "min-w-10 h-10 px-1.5";

    let toneClass = tileToneClass(cell.tone);
    if (isPoliceTarget && policePhase === "pass") toneClass = "bv-tone-success";
    else if (isPoliceTarget && policePhase === "alert") toneClass = "bv-tone-error";

    return (
      <div key={key} className="flex flex-col items-center gap-1">
        <div
          data-ptr-slot={cell.ptrSlotId || (cell.id ? `ptr-${cell.id}` : undefined)}
          className="flex h-5 min-w-[34px] items-center justify-center"
        >
          {cell.ptr && (
            <span
              className="bv-ptr-badge rounded px-1.5 py-0.5 font-mono text-[10px] font-bold leading-none transition-opacity duration-150"
              style={{
                background: `color-mix(in srgb, ${toneVar(cell.ptr.tone || "primary")} 18%, transparent)`,
                color: toneVar(cell.ptr.tone || "primary"),
              }}
            >
              {cell.ptr.label}
            </span>
          )}
        </div>

        <div
          data-tile-id={cell.id}
          className={cn(
            "bv-tile flex items-center justify-center rounded-lg border-2 border-border bg-card font-mono text-xs font-bold tabular-nums text-foreground",
            sz,
            toneClass,
            isScanning && "bv-tile-scan",
            cell.dim && "bv-dim",
            cell.struck && "bv-struck",
          )}
        >
          {cell.value === null || cell.value === undefined ? (
            <span className="font-normal text-muted-foreground">?</span>
          ) : (
            cell.value
          )}
        </div>

        {cell.label && (
          <span className="font-mono text-[10px] leading-none text-muted-foreground whitespace-nowrap">
            {cell.label}
          </span>
        )}

        {cell.reservePolice && (
          <div className="bv-police-slot">
            {isPoliceTarget && step.policeCheck && (
              <div
                className={cn(
                  "bv-police-pop flex flex-col items-center gap-1",
                  policePhase === "hidden" ? "bv-police-hidden" : "bv-police-visible",
                )}
              >
                <div
                  className={cn(
                    "bv-police-box",
                    policePhase === "scan" && "bv-tile-scan",
                    policePhase === "pass" && "bv-police-pass bv-tile-land",
                    policePhase === "alert" && "bv-police-alert bv-police-lunge",
                  )}
                >
                  <div className="bv-siren-bar">
                    <span className="bv-siren-red" />
                    <span className="bv-siren-blue" />
                  </div>
                  <span className="font-mono">
                    {policePhase === "pass" ? (
                      <span className="text-sm font-extrabold" style={{ color: "var(--bv-success)" }}>
                        ✓
                      </span>
                    ) : policePhase === "alert" ? (
                      <span className="text-xs font-extrabold" style={{ color: "var(--bv-error)" }}>
                        ✕
                      </span>
                    ) : (
                      <span className="flex flex-col items-center justify-center gap-0.5 leading-none text-blue-500 dark:text-blue-400">
                        <Shield className="h-3 w-3" strokeWidth={2.3} />
                        <span className="text-[9px] font-extrabold text-foreground">if</span>
                      </span>
                    )}
                  </span>
                </div>
                <span className="font-mono text-[10px] leading-none text-muted-foreground whitespace-nowrap">
                  {step.policeCheck.cond}
                </span>
              </div>
            )}
          </div>
        )}
      </div>
    );
  };

  const renderGrid = (grid: VizGrid) => (
    <div className="flex flex-col items-center gap-1">
      {grid.colLabels && (
        <div className="flex items-center gap-1.5 pl-6">
          {grid.colLabels.map((cl, ci) => (
            <div key={ci} className="w-10 text-center font-mono text-[10px] text-muted-foreground">
              {cl}
            </div>
          ))}
        </div>
      )}
      {Array.from({ length: grid.rows }).map((_, r) => (
        <div key={r} className="flex items-center gap-1.5">
          {grid.rowLabels && (
            <div className="w-5 text-right font-mono text-[10px] text-muted-foreground">
              {grid.rowLabels[r] ?? r}
            </div>
          )}
          {Array.from({ length: grid.cols }).map((__, c) => {
            const cell = grid.cells.find((item) => item.r === r && item.c === c);
            if (!cell) return <div key={c} className="h-10 w-10" />;
            return (
              <div
                key={cell.id}
                data-tile-id={cell.id}
                className={cn(
                  "bv-tile relative flex h-10 w-10 items-center justify-center rounded-lg border-2 border-border bg-card font-mono text-xs font-bold tabular-nums text-foreground",
                  tileToneClass(cell.tone),
                  cell.dim && "bv-dim",
                )}
              >
                {cell.value === null ? <span className="font-normal text-muted-foreground">?</span> : cell.value}
                {cell.badge && (
                  <span className="absolute -top-2 right-0.5 rounded bg-primary px-1 font-mono text-[9px] font-bold text-primary-foreground">
                    {cell.badge}
                  </span>
                )}
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );

  const stageSection = (
    <div className="flex flex-col gap-2.5">
      {/* Stage title + status chip */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs font-semibold text-foreground sm:text-sm">{scene.title}</div>
        <span
          key={`${safeIdx}-${showPreChip ? "pre" : "post"}`}
          className="bv-badge-in rounded-md border px-2 py-0.5 font-mono text-[11px] font-semibold"
          style={{
            borderColor: `color-mix(in srgb, ${toneVar(chipTone)} 45%, transparent)`,
            backgroundColor: `color-mix(in srgb, ${toneVar(chipTone)} 12%, transparent)`,
            color: toneVar(chipTone),
          }}
        >
          {chipText}
        </span>
      </div>

      {/* Square Blocks Canvas */}
      <div className="flex min-h-[144px] flex-wrap items-center justify-center gap-3 overflow-x-auto rounded-xl border border-border bg-background/60 px-3 py-3">
        {activeGrid && renderGrid(activeGrid)}

        {activeRows && activeRows.length > 0 && (
          <div className="flex flex-col items-center gap-2">
            {activeRows.map((row, ri) => (
              <div key={ri} className="flex items-start gap-2">
                {row.label && (
                  <div
                    className="w-11 shrink-0 pt-7 text-right font-mono text-[11px] font-bold"
                    style={{ color: row.labelTone ? toneVar(row.labelTone) : "var(--bv-muted)" }}
                  >
                    {row.label}
                  </div>
                )}
                {row.offsetCells
                  ? Array.from({ length: row.offsetCells }).map((_, oi) => (
                      <div key={`off-${oi}`} className="w-10 shrink-0" />
                    ))
                  : null}
                {row.cells.map((cell, ci) => renderTile(cell, cell.id || `r${ri}-c${ci}`, "sm"))}
              </div>
            ))}
          </div>
        )}

        {activeBoxes && activeBoxes.length > 0 && (
          <div
            className={cn(
              "flex flex-wrap items-start justify-center gap-2.5",
              (activeRows?.length || activeGrid) && "border-l border-border pl-3",
            )}
          >
            {activeBoxes.map((box, bi) => renderTile(box, box.id || `box-${bi}`, "md"))}
          </div>
        )}
      </div>

      {/* Dedicated Output Console Frame */}
      {showOutputPanel && (
        <div className="overflow-hidden rounded-xl border border-border bg-background">
          <div className="flex items-center justify-between border-b border-border px-3 py-1.5">
            <div className="flex items-center gap-1.5">
              <span className="font-mono text-xs font-bold" style={{ color: "var(--bv-success)" }}>
                &gt;_
              </span>
              <span className="font-mono text-[11px] font-bold tracking-wide text-foreground">OUTPUT</span>
            </div>
            <span className="truncate font-mono text-[11px] text-muted-foreground">
              {visibleConsoleItems.length > 0
                ? `Console: "${visibleConsoleItems.join(" ")}"`
                : scene.language === "python"
                  ? "Đang chờ lệnh print()..."
                  : "Đang chờ lệnh cout..."}
            </span>
          </div>
          <div className="flex min-h-[54px] flex-wrap items-center gap-2 px-3 py-2">
            {outList.length === 0 ? (
              <div className="flex items-center gap-2 font-mono text-[11px] text-muted-foreground">
                <div className="flex h-9 w-9 items-center justify-center rounded-lg border-2 border-dashed border-border">
                  <span className="bv-cursor-blink font-bold">_</span>
                </div>
                <span>
                  {scene.emptyOutputHint ||
                    (scene.language === "python"
                      ? "Khi chạy print(), khối kết quả sẽ đi vào đây"
                      : "Khi chạy cout, khối kết quả sẽ đi vào đây")}
                </span>
              </div>
            ) : (
              <>
                {outList.map((val, oi) => (
                  <div
                    key={`out-${oi}`}
                    data-tile-id={`out-${oi}`}
                    style={{ opacity: oi < revealedOutCount ? 1 : 0 }}
                    className="bv-tile bv-tone-output flex h-9 min-w-9 items-center justify-center rounded-lg border-2 px-2 font-mono text-xs font-extrabold tabular-nums"
                  >
                    {val}
                  </div>
                ))}
                {step.done ? (
                  <span className="ml-1 font-mono text-xs font-semibold" style={{ color: "var(--bv-success)" }}>
                    ✓ Xong
                  </span>
                ) : (
                  <div className="flex h-9 w-9 items-center justify-center rounded-lg border-2 border-dashed border-border font-mono text-xs text-muted-foreground">
                    <span className="bv-cursor-blink">_</span>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );

  const codeAndVarsSection = (
    <div className="flex flex-col justify-between gap-2.5">
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            Thứ tự chạy từng lệnh
          </span>
          <span className="rounded border border-border bg-card px-2 py-0.5 font-mono text-[11px] font-semibold text-foreground">
            Dòng {step.line + 1}
          </span>
        </div>
        <div className="max-h-48 overflow-auto rounded-xl border border-border bg-background px-1 py-1.5 font-mono text-[11.5px] leading-5">
          {scene.code.map((ln, idx) => {
            const active = idx === step.line;
            return (
              <div
                key={idx}
                className={cn(
                  "bv-code-row flex items-center gap-1.5 whitespace-pre rounded-r px-1.5 py-0.5",
                  active ? "bv-code-row-active font-semibold text-foreground" : "text-muted-foreground",
                )}
              >
                <span
                  className="w-2.5 shrink-0 text-[9px]"
                  style={{ color: active ? "var(--bv-primary)" : "transparent" }}
                >
                  ▶
                </span>
                <span className="w-4 shrink-0 select-none text-right text-[10px] opacity-60">{idx + 1}</span>
                <span>{ln}</span>
              </div>
            );
          })}
        </div>
      </div>

      {activeVars.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            Biến trong RAM
          </span>
          <div className="flex min-h-[26px] flex-wrap gap-1.5">
            {activeVars.map(([k, v], vi) => (
              <span
                key={`${k}-${vi}`}
                className="rounded-md border border-border bg-card px-2 py-0.5 font-mono text-[11px] text-foreground"
              >
                <span className="text-muted-foreground">{k}=</span>
                <b>{v}</b>
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );

  return (
    <div
      ref={rootRef}
      className={cn(
        "bv-root relative flex flex-col overflow-hidden rounded-xl border border-border bg-card shadow-sm",
        !isWide && "h-full min-h-0",
        className,
      )}
    >
      {/* Physics overlay layers */}
      <div ref={flightLayerRef} className="pointer-events-none absolute inset-0 z-40 overflow-visible" />
      <div ref={fxLayerRef} className="pointer-events-none absolute inset-0 z-[55] overflow-visible" />

      {/* Header bar */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-border bg-muted/30 px-3.5 py-2">
        <div className="flex items-center gap-2">
          <span className="inline-flex h-2 w-2 rounded-full bg-primary" />
          <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
            {scene.badge || "Minh họa trực quan"}
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          {scene.language && (
            <span className="rounded-full border border-border bg-background px-2 py-0.5 font-mono text-[10px] font-semibold uppercase text-muted-foreground">
              {scene.language === "cpp" ? "C++" : "Python"}
            </span>
          )}
          {onTryCode && (scene.runnableCode || scene.code.length > 0) && (
            <button
              type="button"
              onClick={() => onTryCode(scene.runnableCode || scene.code.join("\n"), `Chạy thử — ${scene.title}`)}
              className="inline-flex items-center gap-1 rounded-md border border-border bg-card px-2 py-0.5 text-[11px] font-semibold text-muted-foreground transition-colors hover:border-primary/60 hover:text-foreground"
            >
              <Code2 className="h-3 w-3" /> Chạy thử code
            </button>
          )}
        </div>
      </div>

      {/* Main body */}
      <div className={cn("min-h-0 flex-1 overflow-y-auto", isWide ? "grid grid-cols-1 md:grid-cols-12" : "flex flex-col")}>
        <div
          className={cn(
            "p-3.5",
            isWide ? "border-b border-border md:col-span-7 md:border-b-0 md:border-r" : "border-b border-border",
          )}
        >
          {stageSection}
        </div>
        <div className={cn("bg-background/35 p-3.5", isWide ? "md:col-span-5" : "")}>
          {codeAndVarsSection}
        </div>
      </div>

      {/* Narration bar */}
      <div className="flex shrink-0 items-start gap-2 border-t border-border px-3.5 py-2.5">
        <span className="shrink-0 rounded-md border border-border bg-background px-2 py-0.5 font-mono text-[11px] font-bold text-foreground">
          {safeIdx + 1}/{steps.length}
        </span>
        <p className="text-xs leading-relaxed text-foreground">{step.text}</p>
      </div>

      {/* Controls footer */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-border bg-muted/25 px-3.5 py-2">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={handleTogglePlay}
            className="inline-flex items-center gap-1 rounded-lg bg-primary px-2.5 py-1.5 text-xs font-semibold text-primary-foreground transition-opacity hover:opacity-90"
          >
            {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            <span>{playing ? "Dừng" : safeIdx >= steps.length - 1 ? "Chạy lại" : "Chạy"}</span>
          </button>
          <button
            type="button"
            onClick={handlePrev}
            disabled={safeIdx === 0}
            title="Bước trước"
            className="inline-flex items-center justify-center rounded-lg border border-border bg-card p-1.5 text-foreground transition-colors hover:border-primary/60 disabled:opacity-40"
          >
            <SkipBack className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={handleNext}
            disabled={safeIdx >= steps.length - 1}
            title="Bước tiếp"
            className="inline-flex items-center justify-center rounded-lg border border-border bg-card p-1.5 text-foreground transition-colors hover:border-primary/60 disabled:opacity-40"
          >
            <SkipForward className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={handleReset}
            title="Về bước đầu"
            className="inline-flex items-center justify-center rounded-lg border border-border bg-card p-1.5 text-foreground transition-colors hover:border-primary/60"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1">
          {steps.map((_, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => handleDotClick(idx)}
              title={`Bước ${idx + 1}`}
              className="h-1.5 rounded-full transition-all"
              style={{
                width: idx === safeIdx ? "14px" : "6px",
                backgroundColor: idx === safeIdx ? "var(--bv-primary)" : "var(--bv-border)",
              }}
            />
          ))}
        </div>

        <button
          type="button"
          onClick={handleCycleSpeed}
          title="Đổi tốc độ"
          className="rounded-lg border border-border bg-card px-2 py-1 font-mono text-[11px] font-semibold text-foreground transition-colors hover:border-primary/60"
        >
          {SPEEDS[speedIdx]}x
        </button>
      </div>
    </div>
  );
}
