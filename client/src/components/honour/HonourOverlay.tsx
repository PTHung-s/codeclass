import { useEffect, useRef } from "react";
import { Sparkles } from "lucide-react";
import { useAuthContext } from "../../contexts/AuthContext";
import { useMascot } from "../../contexts/MascotContext";
import { useHonourCards } from "../../hooks/useHonourCards";
import { normalizeMascotId } from "../../lib/mascot/catalog";
import { MochiMascot } from "../mascot/MochiMascot";
import { cn } from "../../lib/utils";

const RANK_STYLE: Record<number, { medal: string; ring: string; badge: string; fallbackSkin: string }> = {
  1: {
    medal: "👑",
    ring: "ring-amber-400/90",
    badge: "border-amber-300 bg-gradient-to-r from-amber-300 via-yellow-200 to-amber-400 text-amber-950",
    fallbackSkin: "wizard",
  },
  2: {
    medal: "🥈",
    ring: "ring-slate-300/90",
    badge: "border-slate-300 bg-gradient-to-r from-slate-100 to-slate-300 text-slate-900",
    fallbackSkin: "knight",
  },
  3: {
    medal: "🥉",
    ring: "ring-orange-300/90",
    badge: "border-orange-300 bg-gradient-to-r from-orange-200 to-amber-300 text-orange-950",
    fallbackSkin: "astro",
  },
};

/**
 * Non-blocking Top 1–3 classroom arrival orchestrator.
 *
 * - Replaces the old fullscreen forced-praise modal completely (no backdrop,
 *   no scroll lock, no Escape trap, no textarea).
 * - When the viewer has an active roaming mascot, delegates to `MascotStageOverlay`
 *   (`runTopArrivalParade`) so their own mascot runs out to greet & admire the
 *   arriving Top student and cheer the viewer on (renders `null`).
 * - Otherwise (no mascot equipped or mascot in "calm" mode), displays a sleek
 *   100% click-through (`pointer-events-none`) bottom-edge arrival parade banner
 *   that glides in, cheers, and fades out automatically.
 */
export default function HonourOverlay() {
  const { user } = useAuthContext();
  const { mode, isFocusRoute, trigger } = useMascot();
  const { cards, dismiss } = useHonourCards();
  const activeIdRef = useRef<string | null>(null);

  const current = !isFocusRoute && cards.length > 0 ? cards[0] : null;
  const userMascot = normalizeMascotId(user?.selectedMascot);
  const useLiveMascot = Boolean(current && userMascot && mode === "active");

  useEffect(() => {
    if (!current) {
      activeIdRef.current = null;
      return;
    }
    const key = `${current.userId}:${current.preview ? "p" : "l"}`;
    if (activeIdRef.current === key) return;
    activeIdRef.current = key;

    const durationMs = useLiveMascot
      ? current.selfCard
        ? 5_800
        : 11_200
      : current.selfCard
        ? 4_500
        : 6_800;

    if (useLiveMascot) {
      trigger({
        type: "top_arrival",
        honouree: {
          userId: current.userId,
          fullName: current.fullName,
          rank: current.rank,
          xp: current.xp,
          avatarUrl: current.avatarUrl,
          selectedMascot: current.selectedMascot,
          selfCard: current.selfCard,
        },
      });
    }

    const timer = window.setTimeout(() => {
      activeIdRef.current = null;
      dismiss(current.userId);
    }, durationMs);

    return () => {
      window.clearTimeout(timer);
    };
  }, [current, useLiveMascot, trigger, dismiss]);

  if (!current || useLiveMascot) return null;

  const rank = Math.max(1, Math.min(3, Math.trunc(current.rank || 1)));
  const style = RANK_STYLE[rank] ?? RANK_STYLE[1];
  const shortName = current.fullName.trim().split(/\s+/).slice(-2).join(" ") || current.fullName;
  const vipSkin = normalizeMascotId(current.selectedMascot) ?? style.fallbackSkin;
  const cheerSkin = userMascot ?? "classic";
  const line = current.selfCard
    ? `Whoa! Cậu đang ở Top #${rank} tuần này luôn đó! Đỉnh quá đi! ${style.medal}`
    : `Oa! Top #${rank} ${shortName} vừa vào lớp kìa! Cố lên để tụi mình cũng lên Top nhé!`;

  return (
    <div
      data-top-arrival-banner
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 bottom-4 z-[60] flex justify-center px-4"
    >
      <style>{`
        @keyframes ccTopParade {
          0% { transform: translateX(-140px) translateY(18px) scale(0.92); opacity: 0; }
          14% { transform: translateX(0) translateY(0) scale(1); opacity: 1; }
          86% { transform: translateX(0) translateY(0) scale(1); opacity: 1; }
          100% { transform: translateX(120px) translateY(8px) scale(0.95); opacity: 0; }
        }
        .cc-top-parade { animation: ccTopParade 6.8s cubic-bezier(0.22, 1, 0.36, 1) both; }
        .cc-top-parade-self { animation: ccTopParade 4.5s cubic-bezier(0.22, 1, 0.36, 1) both; }
        @media (prefers-reduced-motion: reduce) {
          .cc-top-parade, .cc-top-parade-self { animation: none; opacity: 1; }
        }
      `}</style>
      <div
        className={cn(
          "pointer-events-none flex max-w-xl items-center gap-3 rounded-2xl border border-amber-300/60 bg-background/92 px-3.5 py-2.5 text-foreground shadow-[0_14px_36px_rgba(15,23,42,0.28)] backdrop-blur-md",
          current.selfCard ? "cc-top-parade-self" : "cc-top-parade",
        )}
      >
        <div className="relative flex shrink-0 items-end -space-x-2">
          <div className={cn("relative rounded-full ring-2", style.ring)}>
            <MochiMascot skin={vipSkin} expr="wave" inline size={46} animated blinking />
          </div>
          {!current.selfCard && (
            <div className="relative">
              <MochiMascot skin={cheerSkin} expr="love" inline size={40} animated blinking />
            </div>
          )}
        </div>

        <div className="min-w-0 flex-1 space-y-0.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className={cn(
                "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10.5px] font-black leading-none shadow-sm",
                style.badge,
              )}
            >
              <span>{style.medal}</span>
              <span>Top #{rank}</span>
            </span>
            <span className="truncate text-xs font-extrabold">{shortName}</span>
            <Sparkles className="size-3.5 shrink-0 text-amber-500" aria-hidden="true" />
          </div>
          <p className="text-xs font-medium leading-snug text-muted-foreground">{line}</p>
        </div>

        {current.avatarUrl && (
          <img
            src={current.avatarUrl}
            alt=""
            className="hidden size-8 shrink-0 rounded-full border border-amber-300/70 object-cover sm:block"
            onError={(e) => { e.currentTarget.hidden = true; }}
          />
        )}
      </div>
    </div>
  );
}
