import { useCallback, useEffect, useState } from "react";

export type UiFeedbackKind = "tap" | "toggle" | "success" | "warning" | "error" | "pop";

const SOUNDS_KEY = "codeclass.uiSounds";
const SOUNDS_EVENT = "codeclass:ui-sounds-change";

let audioCtx: AudioContext | null = null;
let lastTapAt = 0;
let installed = false;

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function isUiSoundsEnabled(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return localStorage.getItem(SOUNDS_KEY) === "true";
  } catch {
    return false;
  }
}

export function setUiSoundsEnabled(enabled: boolean): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(SOUNDS_KEY, enabled ? "true" : "false");
  } catch {
    /* ignore storage errors */
  }
  window.dispatchEvent(new CustomEvent(SOUNDS_EVENT, { detail: enabled }));
}

export function useUiSounds() {
  const [enabled, setEnabledState] = useState<boolean>(isUiSoundsEnabled);

  useEffect(() => {
    const onEvent = (ev: Event) => setEnabledState(Boolean((ev as CustomEvent<boolean>).detail));
    const onStorage = (ev: StorageEvent) => {
      if (ev.key === SOUNDS_KEY) setEnabledState(ev.newValue === "true");
    };
    window.addEventListener(SOUNDS_EVENT, onEvent);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(SOUNDS_EVENT, onEvent);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  const setEnabled = useCallback((next: boolean) => {
    setUiSoundsEnabled(next);
    setEnabledState(next);
    if (next) playUiSound("toggle", true);
  }, []);

  return { soundsEnabled: enabled, setSoundsEnabled: setEnabled };
}

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!audioCtx) {
    try {
      audioCtx = new Ctor();
    } catch {
      return null;
    }
  }
  if (audioCtx.state === "suspended") {
    void audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

/** Synthesizes ultra-soft tactile UI micro-sounds via Web Audio API (zero audio file assets). */
export function playUiSound(kind: UiFeedbackKind, force = false): void {
  if (!force && !isUiSoundsEnabled()) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.connect(gain);
  gain.connect(ctx.destination);

  if (kind === "tap") {
    osc.type = "triangle";
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(220, now + 0.032);
    gain.gain.setValueAtTime(0.03, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.036);
    osc.start(now);
    osc.stop(now + 0.04);
  } else if (kind === "toggle" || kind === "pop") {
    osc.type = "sine";
    osc.frequency.setValueAtTime(420, now);
    osc.frequency.exponentialRampToValueAtTime(640, now + 0.055);
    gain.gain.setValueAtTime(0.04, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.07);
    osc.start(now);
    osc.stop(now + 0.075);
  } else if (kind === "success") {
    osc.type = "sine";
    osc.frequency.setValueAtTime(523.25, now); // C5
    osc.frequency.setValueAtTime(659.25, now + 0.06); // E5
    gain.gain.setValueAtTime(0.045, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.19);
    osc.start(now);
    osc.stop(now + 0.2);
  } else if (kind === "warning") {
    osc.type = "triangle";
    osc.frequency.setValueAtTime(360, now);
    osc.frequency.exponentialRampToValueAtTime(290, now + 0.1);
    gain.gain.setValueAtTime(0.04, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.12);
    osc.start(now);
    osc.stop(now + 0.13);
  } else {
    osc.type = "triangle";
    osc.frequency.setValueAtTime(240, now);
    osc.frequency.exponentialRampToValueAtTime(160, now + 0.13);
    gain.gain.setValueAtTime(0.045, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.15);
    osc.start(now);
    osc.stop(now + 0.16);
  }
}

/** Triggers subtle native vibration feedback on supported mobile devices. */
export function triggerHaptic(kind: UiFeedbackKind = "tap"): void {
  if (typeof navigator === "undefined" || typeof navigator.vibrate !== "function") return;
  if (prefersReducedMotion()) return;
  try {
    if (kind === "tap" || kind === "toggle" || kind === "pop") navigator.vibrate(8);
    else if (kind === "success") navigator.vibrate([10, 36, 14]);
    else if (kind === "warning") navigator.vibrate([14, 30, 10]);
    else navigator.vibrate([18, 35, 18]);
  } catch {
    /* ignore vibration permission blocks */
  }
}

export function triggerUiFeedback(kind: UiFeedbackKind): void {
  triggerHaptic(kind);
  playUiSound(kind);
}

/** Installs one lightweight passive listener for subtle tactile taps across buttons, tabs, and roles. */
export function installGlobalTactileFeedback(): void {
  if (installed || typeof document === "undefined") return;
  installed = true;

  document.addEventListener(
    "pointerdown",
    (ev) => {
      if (ev.button !== 0 && ev.pointerType === "mouse") return;
      const target = ev.target as HTMLElement | null;
      if (!target || typeof target.closest !== "function") return;
      const el = target.closest(
        'button, [data-slot="button"], [role="button"], [data-slot="tabs-trigger"], [data-slot="dropdown-menu-item"], .tactile-press',
      ) as HTMLElement | null;
      if (!el) return;
      if (el.hasAttribute("data-no-press") || el.hasAttribute("disabled") || el.getAttribute("aria-disabled") === "true") {
        return;
      }
      const now = performance.now();
      if (now - lastTapAt < 40) return;
      lastTapAt = now;
      if (ev.pointerType !== "mouse") triggerHaptic("tap");
      if (isUiSoundsEnabled()) playUiSound("tap");
    },
    { passive: true },
  );
}
