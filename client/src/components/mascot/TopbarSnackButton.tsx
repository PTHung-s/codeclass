import { useEffect, useRef, useState } from "react";
import { Coins, Cookie, X, Zap } from "lucide-react";
import { useAuthContext } from "../../contexts/AuthContext";
import { useMascot } from "../../contexts/MascotContext";
import { useToast } from "../../hooks/useToast";
import { normalizeMascotId } from "../../lib/mascot/catalog";
import { MASCOT_SNACKS, type SnackId, type SnackInventory } from "../../lib/mascot/extras";
import { cn } from "../../lib/utils";
import api from "../../lib/api";

interface TopbarSnackButtonProps {
  onOpen?: () => void;
}

/**
 * Compact header cookie button that opens a 3-snack tray for Mochi.
 * In "active" (Dạo web) mode, students can click a snack to arm left-click placement anywhere on the page
 * (up to 3 at once), or drag it straight out of the tray onto the viewport.
 */
export function TopbarSnackButton({ onOpen }: TopbarSnackButtonProps) {
  const { user } = useAuthContext();
  const {
    mode,
    isFocusRoute,
    snacks,
    setSnacks,
    setAffection,
    energyPct,
    placingSnack,
    setPlacingSnack,
    trigger,
  } = useMascot();
  const toast = useToast();

  const [open, setOpen] = useState(false);
  const [tokenBalance, setTokenBalance] = useState<number | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const dragMovedRef = useRef(false);

  const hasMascot = Boolean(normalizeMascotId(user?.selectedMascot));
  const visible = hasMascot && !isFocusRoute && mode !== "off";
  const totalSnacks = (snacks.cookie ?? 0) + (snacks.matcha ?? 0) + (snacks.coffee ?? 0);

  useEffect(() => {
    if (!visible) setOpen(false);
  }, [visible]);

  useEffect(() => {
    setTokenBalance(null);
  }, [user?.id]);

  useEffect(() => {
    const onBal = (ev: Event) => {
      const detail = (ev as CustomEvent<number | { tokenBalance?: number }>).detail;
      const next = typeof detail === "number" ? detail : detail?.tokenBalance;
      if (typeof next === "number" && Number.isFinite(next)) setTokenBalance(next);
    };
    window.addEventListener("codeclass:token-balance", onBal);
    return () => window.removeEventListener("codeclass:token-balance", onBal);
  }, []);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    void api
      .get<{ snacks?: SnackInventory; affection?: number; tokenBalance?: number }>("/mascot-ai/pantry")
      .then((res) => {
        if (cancelled) return;
        if (res.data?.snacks) {
          setSnacks(res.data.snacks);
          if (typeof res.data?.affection === "number") {
            trigger({
              type: "snack_pantry_sync",
              snacks: res.data.snacks,
              affection: res.data.affection,
            });
          }
        }
        if (typeof res.data?.affection === "number") setAffection(res.data.affection);
        if (typeof res.data?.tokenBalance === "number") setTokenBalance(res.data.tokenBalance);
      })
      .catch(() => {
        /* keep hydrated snapshot */
      });

    const onDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      cancelled = true;
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  if (!visible) return null;

  async function handleBuy(snackId: SnackId) {
    const def = MASCOT_SNACKS.find((s) => s.id === snackId);
    if (!def || busyKey) return;
    setBusyKey(`buy-${snackId}`);
    try {
      const res = await api.post<{ snacks: SnackInventory; tokenBalance: number }>("/mascot-ai/snacks/buy", {
        snackId,
        qty: 1,
      });
      if (res.data?.snacks) setSnacks(res.data.snacks);
      if (typeof res.data?.tokenBalance === "number") {
        setTokenBalance(res.data.tokenBalance);
        window.dispatchEvent(new CustomEvent<number>("codeclass:token-balance", { detail: res.data.tokenBalance }));
      }
      toast.success({ title: `Đã mua 1 ${def.emoji} ${def.name}!` });
    } catch (err: any) {
      toast.error({ title: err.response?.data?.error || "Không thể mua đồ ăn lúc này." });
    } finally {
      setBusyKey(null);
    }
  }

  async function handleQuickFeed(snackId: SnackId) {
    if (busyKey) return;
    setBusyKey(`feed-${snackId}`);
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
      if (res.data?.snacks) setSnacks(res.data.snacks);
      if (typeof res.data?.affection === "number") setAffection(res.data.affection);
      trigger({
        type: "feed_snack",
        snackId: res.data.snackId,
        emoji: res.data.emoji,
        name: res.data.name,
        energyGain: res.data.energyGain,
        calmNightMin: res.data.calmNightMin,
        snacks: res.data.snacks,
        affection: res.data.affection,
      });
    } catch (err: any) {
      toast.error({ title: err.response?.data?.error || "Không thể cho Mochi ăn lúc này." });
    } finally {
      setBusyKey(null);
    }
  }

  function startDragPick(snackId: SnackId, e: React.PointerEvent) {
    if (e.button !== 0 || mode !== "active" || (snacks[snackId] ?? 0) <= 0) return;
    const startX = e.clientX;
    const startY = e.clientY;
    dragMovedRef.current = false;

    const onMove = (mv: PointerEvent) => {
      if (!dragMovedRef.current && Math.hypot(mv.clientX - startX, mv.clientY - startY) > 10) {
        dragMovedRef.current = true;
        setOpen(false);
        setPlacingSnack(snackId);
      }
    };
    const cleanup = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onCancel);
    };
    const onCancel = () => {
      cleanup();
      dragMovedRef.current = false;
      setPlacingSnack(null);
    };
    const onUp = (up: PointerEvent) => {
      cleanup();
      if (!dragMovedRef.current) return;
      const el = document.elementFromPoint(up.clientX, up.clientY);
      const insideHeaderOrTray = Boolean(el?.closest("[data-mascot-snack-ui], header"));
      const hasModal = Boolean(
        document.querySelector('[role="dialog"][aria-modal="true"], [role="alertdialog"][aria-modal="true"]'),
      );
      if (!insideHeaderOrTray && !hasModal && up.clientY > 52) {
        trigger({ type: "drop_snack", snackId, clientX: up.clientX, clientY: up.clientY });
      }
      setPlacingSnack(null);
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("pointerup", onUp, { once: true });
    window.addEventListener("pointercancel", onCancel, { once: true });
  }

  const activeDef = placingSnack ? MASCOT_SNACKS.find((s) => s.id === placingSnack) : null;

  return (
    <div className="relative" ref={wrapRef} data-mascot-snack-ui="true">
      <button
        type="button"
        data-testid="topbar-snack-btn"
        aria-expanded={open}
        aria-label={activeDef ? `Đang cầm ${activeDef.name}, bấm để hủy` : "Đồ ăn cho Mochi"}
        title={activeDef ? `Đang cầm ${activeDef.name} (bấm để hủy)` : "Cho Mochi ăn / thả đồ ăn"}
        onClick={() => {
          if (placingSnack) {
            setPlacingSnack(null);
            return;
          }
          setOpen((prev) => {
            if (!prev) onOpen?.();
            return !prev;
          });
        }}
        className={cn(
          "relative inline-flex size-8 items-center justify-center rounded-[7px] transition-colors active:scale-95",
          placingSnack
            ? "bg-amber-500/15 text-amber-700 ring-1 ring-amber-500/40 dark:text-amber-300"
            : open
            ? "bg-muted text-foreground"
            : "text-muted-foreground hover:bg-muted hover:text-foreground",
        )}
      >
        <Cookie className="size-4" />
        {placingSnack ? (
          <span className="absolute -right-0.5 -top-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-amber-500 text-amber-950 ring-2 ring-card">
            <X className="size-2.5" />
          </span>
        ) : totalSnacks > 0 ? (
          <span
            data-testid="topbar-snack-badge"
            className="absolute right-0.5 top-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-amber-500 px-1 text-[9px] font-bold tabular-nums text-amber-950 ring-2 ring-card"
          >
            {totalSnacks > 99 ? "99+" : totalSnacks}
          </span>
        ) : null}
      </button>

      {open && (
        <div
          data-testid="topbar-snack-tray"
          data-mascot-nonblocking="true"
          data-mascot-snack-ui="true"
          role="dialog"
          aria-label="Khay đồ ăn cho Mochi"
          className="dropdown-in fixed inset-x-3 top-14 z-50 mx-auto max-w-[20rem] rounded-xl border border-border bg-popover p-2.5 text-popover-foreground shadow-lg sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mx-0 sm:mt-1.5 sm:w-[272px]"
        >
          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-foreground">Đồ ăn cho Mochi</span>
            <div className="flex items-center gap-1.5">
              <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                <Zap className="size-2.5" />
                {energyPct}%
              </span>
              {tokenBalance !== null && (
                <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-amber-700 dark:text-amber-300">
                  <Coins className="size-2.5" />
                  {tokenBalance.toLocaleString("vi-VN")}
                </span>
              )}
            </div>
          </div>

          <div className="space-y-1.5">
            {MASCOT_SNACKS.map((item) => {
              const count = snacks[item.id] ?? 0;
              const canAfford = tokenBalance === null || tokenBalance >= item.cost;
              const canPick = count > 0 && busyKey === null;
              return (
                <div
                  key={item.id}
                  className={cn(
                    "flex items-center justify-between gap-1.5 rounded-lg border px-2 py-1.5 transition-colors",
                    canPick ? "border-border/80 bg-background" : "border-border/50 bg-muted/30",
                  )}
                >
                  <button
                    type="button"
                    data-testid={`tray-pick-${item.id}`}
                    disabled={!canPick}
                    onPointerDown={(e) => startDragPick(item.id, e)}
                    onClick={() => {
                      if (dragMovedRef.current) {
                        dragMovedRef.current = false;
                        return;
                      }
                      if (mode === "active") {
                        setOpen(false);
                        setPlacingSnack(item.id);
                      } else {
                        void handleQuickFeed(item.id);
                      }
                    }}
                    title={
                      !canPick
                        ? "Hết món này"
                        : mode === "active"
                        ? `Bấm để cầm hoặc kéo ${item.name} thả ra trang`
                        : `Cho Mochi ăn ${item.name} ngay`
                    }
                    className={cn(
                      "flex min-w-0 flex-1 touch-none items-center gap-2 text-left select-none",
                      canPick ? "cursor-pointer" : "cursor-default opacity-70",
                    )}
                  >
                    <span className="shrink-0 text-lg leading-none">{item.emoji}</span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1">
                        <span className="truncate text-[11px] font-semibold text-foreground">{item.name}</span>
                        <span
                          data-testid={`tray-count-${item.id}`}
                          className={cn(
                            "shrink-0 rounded-full px-1.5 py-px text-[9px] font-bold tabular-nums",
                            count > 0 ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground",
                          )}
                        >
                          ×{count}
                        </span>
                      </div>
                      <p className="truncate text-[9.5px] text-muted-foreground">{item.desc}</p>
                    </div>
                  </button>

                  <div className="flex shrink-0 items-center gap-1">
                    {canPick && (
                      <button
                        type="button"
                        aria-label={mode === "active" ? `Cầm ${item.name} để thả ra trang` : `Cho Mochi ăn ${item.name}`}
                        onClick={() => {
                          if (mode === "active") {
                            setOpen(false);
                            setPlacingSnack(item.id);
                          } else {
                            void handleQuickFeed(item.id);
                          }
                        }}
                        className="rounded-md bg-primary px-1.5 py-1 text-[9.5px] font-semibold text-primary-foreground transition-colors hover:bg-primary/90"
                      >
                        {mode === "active" ? "Thả" : "Ăn"}
                      </button>
                    )}
                    <button
                      type="button"
                      data-testid={`tray-buy-${item.id}`}
                      aria-label={`Mua 1 ${item.name} giá ${item.cost} Tokens`}
                      disabled={busyKey !== null || !canAfford}
                      title={!canAfford ? "Chưa đủ Tokens" : `Mua 1 ${item.name} (${item.cost} Tokens)`}
                      onClick={() => void handleBuy(item.id)}
                      className="rounded-md border border-border bg-muted/40 px-1.5 py-1 text-[9.5px] font-semibold tabular-nums text-foreground transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      +{item.cost}T
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          <p className="mt-2 text-[9.5px] leading-snug text-muted-foreground">
            {mode === "active"
              ? "Chọn hoặc kéo món ra trang rồi click trái để thả (tối đa 3 miếng)."
              : "Đang ở Trong khung — bấm để cho ăn ngay, bật Dạo web để rải bánh."}
          </p>
        </div>
      )}
    </div>
  );
}
