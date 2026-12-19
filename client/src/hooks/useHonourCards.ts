import { useCallback, useEffect, useState } from "react";
import api from "../lib/api";
import { useAuthContext } from "../contexts/AuthContext";
import { socketSubscribe } from "../lib/socket";

export interface HonourCard {
  userId: string;
  fullName: string;
  rank: number;
  xp: number;
  avatarUrl: string;
  avatarName: string;
  selectedMascot?: string | null;
  selfCard: boolean;
  /** Always false now — arrivals are non-blocking celebrations. */
  praiseRequired: boolean;
  /**
   * Staff preview only. A preview arrival never records a showing or touches
   * the backend, and bypasses the per-day dedup guard.
   */
  preview?: boolean;
}

/** Event a staff preview panel dispatches to rehearse top-student arrivals. */
export const HONOUR_PREVIEW_EVENT = "codeclass:honour-preview";

export function previewHonourCards(cards: HonourCard[]): void {
  window.dispatchEvent(new CustomEvent(HONOUR_PREVIEW_EVENT, { detail: { cards } }));
}

function getTodayKey(): string {
  const d = new Date(Date.now() + 7 * 60 * 60 * 1000);
  return d.toISOString().slice(0, 10);
}

function readGreetedIds(dayKey: string): Set<string> {
  try {
    const raw = sessionStorage.getItem(`codeclass.topGreeted.${dayKey}`);
    if (!raw) return new Set();
    const arr = JSON.parse(raw);
    return new Set(Array.isArray(arr) ? arr.filter((x): x is string => typeof x === "string") : []);
  } catch {
    return new Set();
  }
}

function markGreetedId(dayKey: string, userId: string): void {
  try {
    const set = readGreetedIds(dayKey);
    set.add(userId);
    sessionStorage.setItem(`codeclass.topGreeted.${dayKey}`, JSON.stringify([...set]));
  } catch {
    /* ignore */
  }
}

/**
 * Fetches Top 1–3 students currently online (once per page load) AND listens
 * for live `top_honouree_arrived` WebSocket events when a Top student enters
 * class. Never blocks the UI — each arrival is welcomed once per day per tab.
 */
let fetchedThisLoad = false;

export function useHonourCards() {
  const { user } = useAuthContext();
  const [cards, setCards] = useState<HonourCard[]>([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    if (!user || user.role !== "student") return;
    if (fetchedThisLoad) return;
    fetchedThisLoad = true;

    let cancelled = false;
    const timer = setTimeout(() => {
      api
        .get("/honour/pending")
        .then((r) => {
          if (cancelled) return;
          const dayKey = typeof r.data?.dayKey === "string" ? r.data.dayKey : getTodayKey();
          const greeted = readGreetedIds(dayKey);
          const list = Array.isArray(r.data?.cards) ? (r.data.cards as HonourCard[]) : [];
          const fresh = list
            .filter((c) => c && c.userId && !greeted.has(c.userId))
            .slice(0, 3)
            .map((c) => ({ ...c, praiseRequired: false }));
          for (const c of fresh) markGreetedId(dayKey, c.userId);
          if (fresh.length > 0) {
            setCards((prev) => {
              const seen = new Set(prev.map((p) => p.userId));
              return [...prev, ...fresh.filter((c) => !seen.has(c.userId))];
            });
          }
          setLoaded(true);
        })
        .catch(() => {
          if (!cancelled) setLoaded(true);
        });
    }, 1500);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [user]);

  // Live arrival when a Top 1–3 student transitions online.
  useEffect(() => {
    if (!user || user.role !== "student") return;
    const unsub = socketSubscribe((msg) => {
      if (msg?.type !== "top_honouree_arrived" || !msg.payload?.userId) return;
      const p = msg.payload as Partial<HonourCard>;
      const dayKey = getTodayKey();
      const greeted = readGreetedIds(dayKey);
      const uid = String(p.userId);
      if (greeted.has(uid)) return;
      markGreetedId(dayKey, uid);
      const incoming: HonourCard = {
        userId: uid,
        fullName: String(p.fullName || "Học viên"),
        rank: Number(p.rank) || 1,
        xp: Number(p.xp) || 0,
        avatarUrl: String(p.avatarUrl || ""),
        avatarName: String(p.avatarName || ""),
        selectedMascot: p.selectedMascot ?? null,
        selfCard: uid === user.id,
        praiseRequired: false,
      };
      setCards((prev) => (prev.some((c) => c.userId === uid) ? prev : [...prev, incoming]));
    });
    return () => {
      unsub();
    };
  }, [user]);

  // Staff preview: skip daily dedup so teachers can rehearse repeatedly.
  useEffect(() => {
    const handler = (e: Event) => {
      const list = (e as CustomEvent).detail?.cards;
      if (Array.isArray(list)) {
        setCards(list.slice(0, 3).map((c) => ({ ...c, praiseRequired: false, preview: true })));
      }
    };
    window.addEventListener(HONOUR_PREVIEW_EVENT, handler);
    return () => window.removeEventListener(HONOUR_PREVIEW_EVENT, handler);
  }, []);

  const dismiss = useCallback((userId: string) => {
    setCards((prev) => prev.filter((c) => c.userId !== userId));
  }, []);

  const praise = useCallback(async (honoureeId: string, message: string) => {
    await api.post("/honour/praise", { honoureeId, message });
  }, []);

  return { cards, loaded, dismiss, praise };
}
