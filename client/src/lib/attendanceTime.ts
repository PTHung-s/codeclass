import { useEffect, useRef, useState } from "react";

export const VN_TIMEZONE = "Asia/Ho_Chi_Minh";
export const WEEKDAY_LABELS = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"] as const;

export function vnDateKey(d: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: VN_TIMEZONE }).format(d);
}

export function formatVnDateShort(dateKey: string): string {
  const parts = dateKey.split("-");
  if (parts.length !== 3) return dateKey;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

export function weekdayOfDateKey(dateKey: string): number {
  return new Date(`${dateKey}T12:00:00Z`).getUTCDay() || 7;
}

export function formatWeekdayShort(dateKey: string): string {
  return WEEKDAY_LABELS[weekdayOfDateKey(dateKey) - 1] ?? "";
}

export function addDaysToDateKey(dateKey: string, days: number): string {
  const base = new Date(`${dateKey}T12:00:00Z`);
  base.setUTCDate(base.getUTCDate() + days);
  return base.toISOString().slice(0, 10);
}

export function formatTime(timestamp: string | null | undefined): string {
  if (!timestamp) return "—";
  return new Intl.DateTimeFormat("vi-VN", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: VN_TIMEZONE,
  }).format(new Date(timestamp));
}

export function fmtTimer(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  if (m >= 60) return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  return `${m}:${String(s).padStart(2, "0")}`;
}

/**
 * Estimates `serverNow - clientNow` (ms) whenever a fresh `serverTime` ISO string arrives,
 * keeping countdowns accurate even when a student's or teacher's system clock drifts.
 */
export function useServerClockOffset(serverTime?: string | null): number {
  const [offsetMs, setOffsetMs] = useState(0);
  useEffect(() => {
    if (!serverTime) return;
    const parsed = Date.parse(serverTime);
    if (!Number.isFinite(parsed)) return;
    setOffsetMs(parsed - Date.now());
  }, [serverTime]);
  return offsetMs;
}

/**
 * Keeps the current Vietnam date string fresh across midnight transitions.
 */
export function useVnToday(serverToday?: string | null): string {
  const [clientToday, setClientToday] = useState(() => vnDateKey(new Date()));
  useEffect(() => {
    const id = window.setInterval(() => {
      const next = vnDateKey(new Date());
      setClientToday((prev) => (prev === next ? prev : next));
    }, 60_000);
    return () => window.clearInterval(id);
  }, []);
  return serverToday || clientToday;
}

export function useAttendanceCountdown(endsAt: string | null | undefined, offsetMs = 0): number {
  const [remaining, setRemaining] = useState(0);
  useEffect(() => {
    if (!endsAt) {
      setRemaining(0);
      return;
    }
    const endMs = Date.parse(endsAt);
    if (!Number.isFinite(endMs)) {
      setRemaining(0);
      return;
    }
    const tick = () => {
      const nowMs = Date.now() + offsetMs;
      setRemaining(Math.max(0, Math.ceil((endMs - nowMs) / 1000)));
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [endsAt, offsetMs]);
  return remaining;
}

const EXPIRY_RETRY_DELAYS_MS = [1500, 3000, 6000, 10000];

/**
 * Refetches session state just after `endsAt` (adjusted by server clock offset),
 * retrying a few times with backoff if the server has not closed the session yet.
 */
export function useSessionExpiryRefetch(
  endsAt: string | null | undefined,
  status: string | null | undefined,
  offsetMs: number,
  onExpire: () => void | Promise<unknown>,
) {
  const onExpireRef = useRef(onExpire);
  onExpireRef.current = onExpire;

  useEffect(() => {
    if (!endsAt || status !== "active") return;
    const endMs = Date.parse(endsAt);
    if (!Number.isFinite(endMs)) return;

    let cancelled = false;
    let attempt = 0;
    let timerId: number | null = null;

    const schedule = (delayMs: number) => {
      timerId = window.setTimeout(async () => {
        if (cancelled) return;
        try {
          await onExpireRef.current();
        } finally {
          if (!cancelled && attempt < EXPIRY_RETRY_DELAYS_MS.length) {
            const nextDelay = EXPIRY_RETRY_DELAYS_MS[attempt++];
            schedule(nextDelay);
          }
        }
      }, delayMs);
    };

    const initialDelay = Math.max(250, endMs - (Date.now() + offsetMs) + 350);
    schedule(initialDelay);

    return () => {
      cancelled = true;
      if (timerId !== null) window.clearTimeout(timerId);
    };
  }, [endsAt, status, offsetMs]);
}
