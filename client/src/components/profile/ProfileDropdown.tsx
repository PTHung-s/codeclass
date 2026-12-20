import { useState, useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { useAuthContext } from "../../contexts/AuthContext";
import { useMascot } from "../../contexts/MascotContext";
import { useSeasonalTheme } from "../../contexts/SeasonalThemeContext";
import { APP_THEMES, useDarkMode } from "../../hooks/useDarkMode";
import { useUiSounds } from "../../lib/uiFeedback";
import { isStaff } from "../../lib/roles";
import {
  X,
  Lock,
  Check,
  Star,
  Coins,
  Gem,
  Settings,
  LogOut,
  Sparkles,
  ArrowRight,
  Brain,
  ChevronDown,
  ChevronUp,
  Heart,
  RotateCcw,
  Snowflake,
  Sun,
  Moon,
  BookOpen,
  Volume2,
  VolumeX,
  Zap,
} from "lucide-react";
import { cn, getAnimalAvatarUrl, getAvatarBgColor } from "../../lib/utils";
import api from "../../lib/api";
import { useToast } from "../../hooks/useToast";
import { AvatarHomeFrame } from "../mascot/AvatarHomeFrame";
import { MochiMascot } from "../mascot/MochiMascot";
import { UserAvatar } from "../mascot/UserAvatar";
import {
  AVATAR_FRAMES,
  FRAME_MOOD_OPTIONS,
  FRAME_RIM_OPTIONS,
  MASCOT_SKINS,
  RARITY_BADGE,
  normalizeFrameId,
  normalizeFrameMood,
  normalizeFrameRim,
  normalizeMascotId,
  type FrameMood,
  type FrameRim,
  type MascotMode,
  type MascotRarity,
} from "../../lib/mascot/catalog";
import { MASCOT_SNACKS, getAffectionInfo, type SnackId, type SnackInventory } from "../../lib/mascot/extras";

interface ShopAvatarItem {
  id: string;
  name: string;
  animalName: string;
  cost: number;
  unlocked: boolean;
  selected: boolean;
}

interface ShopCosmeticItem {
  id: string;
  name: string;
  short?: string;
  rarity: MascotRarity;
  free: boolean;
  unlocked: boolean;
  selected: boolean;
  description: string;
}

interface AvatarShopData {
  avatars: ShopAvatarItem[];
  mascots?: ShopCosmeticItem[];
  frames?: ShopCosmeticItem[];
  tokenBalance: number;
  gemBalance?: number;
  selectedAvatar: string;
  selectedMascot?: string;
  selectedFrame?: string;
  selectedFrameRim?: string;
  selectedFrameMood?: string;
}

type WardrobeTab = "frames" | "mascots" | "avatars";

const STAFF_MODE_OPTIONS: ReadonlyArray<{ id: MascotMode; label: string }> = [
  { id: "active", label: "Dạo web" },
  { id: "calm", label: "Trong khung" },
  { id: "off", label: "Tắt" },
];

const STUDENT_MODE_OPTIONS: ReadonlyArray<{ id: MascotMode; label: string }> = [
  { id: "active", label: "Dạo web" },
  { id: "calm", label: "Trong khung" },
];

const TRAIT_BAR_COLORS: Record<string, string> = {
  studious: "bg-blue-500",
  social: "bg-emerald-500",
  playful: "bg-amber-500",
  chill: "bg-violet-500",
  chatty: "bg-pink-500",
};

interface ProfileDropdownProps {
  open: boolean;
  onClose: () => void;
}

export default function ProfileDropdown({ open, onClose }: ProfileDropdownProps) {
  const { user, logout, patchUser } = useAuthContext();
  const {
    mode,
    setMode,
    isFocusRoute,
    presence,
    statusLabel,
    awayLabel,
    aiEnabled,
    setAiEnabled,
    brainSnapshot,
    snacks,
    setSnacks,
    affection,
    setAffection,
    energyPct,
    setPlacingSnack,
    trigger,
  } = useMascot();
  const staff = isStaff(user?.role);
  const { theme, setTheme } = useDarkMode();
  const { serverConfig, userPref, setUserPref } = useSeasonalTheme();
  const { soundsEnabled, setSoundsEnabled } = useUiSounds();
  const modeOptions = staff ? STAFF_MODE_OPTIONS : STUDENT_MODE_OPTIONS;
  const navigate = useNavigate();
  const qc = useQueryClient();
  const toast = useToast();
  const [shop, setShop] = useState<AvatarShopData | null>(null);
  const [loading, setLoading] = useState(false);
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [tab, setTab] = useState<WardrobeTab>("frames");
  const [showPersonality, setShowPersonality] = useState(false);
  const [panelTab, setPanelTab] = useState<"traits" | "snacks" | "journal">("traits");
  const [snackBusy, setSnackBusy] = useState<string | null>(null);
  const [showRlDebug, setShowRlDebug] = useState(false);
  const [confirmResetBrain, setConfirmResetBrain] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open) {
      void fetchShop();
      if (normalizeMascotId(user?.selectedMascot)) {
        void fetchPantry();
      }
    } else {
      setConfirmResetBrain(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Click outside or Escape to close
  useEffect(() => {
    if (!open) return;
    const handleClick = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("mousedown", handleClick);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handleClick);
      document.removeEventListener("keydown", handleKey);
    };
  }, [open, onClose]);

  async function fetchShop() {
    try {
      setLoading(true);
      const res = await api.get<AvatarShopData>("/avatars/shop");
      setShop(res.data);
    } catch (err: any) {
      console.error("fetch avatar shop error:", err);
      toast.error({ title: "Không thể tải tủ Mochi & avatar" });
    } finally {
      setLoading(false);
    }
  }

  async function fetchPantry() {
    try {
      const res = await api.get<{ snacks?: SnackInventory; affection?: number; tokenBalance?: number }>("/mascot-ai/pantry");
      if (res.data?.snacks) {
        setSnacks(res.data.snacks);
        trigger({
          type: "snack_pantry_sync",
          snacks: res.data.snacks,
          affection: typeof res.data.affection === "number" ? res.data.affection : affection,
        });
      }
      if (typeof res.data?.affection === "number") setAffection(res.data.affection);
      if (typeof res.data?.tokenBalance === "number") {
        setShop((prev) => (prev ? { ...prev, tokenBalance: res.data.tokenBalance! } : prev));
        window.dispatchEvent(new CustomEvent<number>("codeclass:token-balance", { detail: res.data.tokenBalance }));
      }
    } catch {
      /* keep hydrated snapshot */
    }
  }

  async function handleBuySnack(snackId: SnackId) {
    const def = MASCOT_SNACKS.find((s) => s.id === snackId);
    if (!def) return;
    setSnackBusy(`buy-${snackId}`);
    try {
      const res = await api.post<{ snacks: SnackInventory; tokenBalance: number }>("/mascot-ai/snacks/buy", {
        snackId,
        qty: 1,
      });
      if (res.data?.snacks) setSnacks(res.data.snacks);
      if (typeof res.data?.tokenBalance === "number") {
        setShop((prev) => (prev ? { ...prev, tokenBalance: res.data.tokenBalance } : prev));
        window.dispatchEvent(new CustomEvent<number>("codeclass:token-balance", { detail: res.data.tokenBalance }));
      }
      toast.success({ title: `Đã mua 1 ${def.emoji} ${def.name}!` });
    } catch (err: any) {
      toast.error({ title: err.response?.data?.error || "Không thể mua đồ ăn lúc này." });
    } finally {
      setSnackBusy(null);
    }
  }

  async function handleFeedSnack(snackId: SnackId) {
    setSnackBusy(`feed-${snackId}`);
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
      setSnackBusy(null);
    }
  }

  async function handleUnlockAnimal(avatarId: string) {
    setSavingKey(`animal-${avatarId}`);
    try {
      const res = await api.post(`/avatars/unlock/${avatarId}`);
      if (typeof res.data?.tokenBalance === "number") {
        window.dispatchEvent(new CustomEvent<number>("codeclass:token-balance", { detail: res.data.tokenBalance }));
      }
      toast.success({ title: "Đã mở khoá avatar!" });
      await fetchShop();
    } catch (err: any) {
      toast.error({ title: err.response?.data?.error || "Không thể mở khoá" });
    } finally {
      setSavingKey(null);
    }
  }

  async function handleSelectAnimal(avatarId: string) {
    setSavingKey(`animal-${avatarId}`);
    try {
      const res = await api.post(`/avatars/select/${avatarId}`);
      if (res.data?.avatarUrl) {
        patchUser({ avatarUrl: res.data.avatarUrl });
      }
      toast.success({ title: "Đã đổi avatar!" });
      await fetchShop();
    } catch (err: any) {
      toast.error({ title: err.response?.data?.error || "Không thể chọn avatar" });
    } finally {
      setSavingKey(null);
    }
  }

  async function handleSelectCosmetic(
    payload: { mascotId?: string; frameId?: string; frameRim?: FrameRim; frameMood?: FrameMood },
    key: string,
  ) {
    setSavingKey(key);
    try {
      const res = await api.post("/avatars/mascot/select", payload);
      const updated = res.data;
      patchUser({
        selectedMascot: updated.selectedMascot,
        selectedFrame: updated.selectedFrame,
        selectedFrameRim: updated.selectedFrameRim,
        selectedFrameMood: updated.selectedFrameMood,
      });
      setShop((prev) =>
        prev
          ? {
              ...prev,
              selectedMascot: updated.selectedMascot,
              selectedFrame: updated.selectedFrame,
              selectedFrameRim: updated.selectedFrameRim,
              selectedFrameMood: updated.selectedFrameMood,
              mascots: prev.mascots?.map((m) => ({ ...m, selected: m.id === updated.selectedMascot })),
              frames: prev.frames?.map((f) => ({ ...f, selected: f.id === updated.selectedFrame })),
            }
          : prev,
      );
      if (payload.mascotId !== undefined || payload.frameId !== undefined) {
        if (updated.selectedMascot && (payload.mascotId || payload.frameId)) {
          trigger({ type: "equip" });
        }
        void qc.invalidateQueries({ queryKey: ["leaderboard_xp"] });
        void qc.invalidateQueries({ queryKey: ["leaderboard"] });
      }
    } catch (err: any) {
      toast.error({ title: err.response?.data?.error || "Không thể cập nhật" });
    } finally {
      setSavingKey(null);
    }
  }

  function goToMochiGacha() {
    onClose();
    navigate("/tokens?tab=gacha&banner=mochi");
  }

  if (!open) return null;

  const activeMascot = normalizeMascotId(shop?.selectedMascot ?? user?.selectedMascot);
  const hideHeaderMascot = mode === "off" || Boolean(awayLabel) || presence === "outside";
  const activeFrame = normalizeFrameId(shop?.selectedFrame ?? user?.selectedFrame);
  const activeRim = normalizeFrameRim(shop?.selectedFrameRim ?? user?.selectedFrameRim);
  const activeMood = normalizeFrameMood(shop?.selectedFrameMood ?? user?.selectedFrameMood);
  const avatarUrl = user?.avatarUrl || getAnimalAvatarUrl(user?.fullName || user?.email || "");
  const avatarBg = getAvatarBgColor(user?.fullName || "");

  const frameUnlockMap = new Map((shop?.frames ?? []).map((f) => [f.id, f.unlocked]));
  const mascotUnlockMap = new Map((shop?.mascots ?? []).map((m) => [m.id, m.unlocked]));

  const ownedFramesCount = AVATAR_FRAMES.filter((f) => Boolean(frameUnlockMap.get(f.id))).length;
  const ownedMascotsCount = MASCOT_SKINS.filter((s) => Boolean(mascotUnlockMap.get(s.id))).length;
  const hasLockedCosmetics = ownedFramesCount < AVATAR_FRAMES.length || ownedMascotsCount < MASCOT_SKINS.length;
  const hasEquippedCosmetic = Boolean(activeFrame || activeMascot);
  const affInfo = getAffectionInfo(affection);
  const totalSnacks = (snacks.cookie ?? 0) + (snacks.matcha ?? 0) + (snacks.coffee ?? 0);

  return (
    <div
      ref={dropdownRef}
      role="dialog"
      data-mascot-nonblocking="true"
      aria-label="Hồ sơ học viên"
      className="dropdown-in absolute right-0 top-full z-50 mt-2 max-h-[calc(100vh-4.5rem)] w-[calc(100vw-1.5rem)] max-w-[24.5rem] overflow-y-auto overscroll-contain rounded-2xl border border-border bg-card p-3.5 shadow-xl sm:w-[24.5rem]"
    >
      {/* Header with live avatar preview */}
      <div className="mb-3 flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className={cn("shrink-0 overflow-visible", hasEquippedCosmetic && "p-2")}>
            <UserAvatar
              name={user?.fullName}
              fallbackSeed={user?.email}
              avatarUrl={avatarUrl}
              mascotId={hideHeaderMascot ? "" : activeMascot}
              frameId={activeFrame}
              frameRim={activeRim}
              frameMood={activeMood}
              size={hasEquippedCosmetic ? 50 : 44}
              animated={mode !== "off" && !hideHeaderMascot}
            />
          </div>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-foreground">{user?.nickname || user?.fullName}</p>
            {user?.nickname && <p className="truncate text-[11px] text-muted-foreground">{user.fullName}</p>}
            <div className="mt-1 flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-bold tabular-nums text-amber-700 dark:text-amber-400">
                <Coins className="size-3" />
                {(shop?.tokenBalance ?? 0).toLocaleString("vi-VN")}
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-cyan-500/15 px-2 py-0.5 text-[11px] font-bold tabular-nums text-cyan-700 dark:text-cyan-400">
                <Gem className="size-3" />
                {(shop?.gemBalance ?? 0).toLocaleString("vi-VN")}
              </span>
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="self-start rounded-full p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
          aria-label="Đóng"
        >
          <X className="size-4" />
        </button>
      </div>

      {/* Mascot companion mode toggle & quick actions (shown only when user owns at least one Mochi) */}
      {ownedMascotsCount > 0 && (
        <div className="mb-2.5 space-y-1.5 rounded-xl border border-border bg-muted/40 px-2.5 py-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="min-w-0 truncate text-[11px] font-medium text-muted-foreground">
              Bé Mochi
              {activeMascot && mode !== "off" && statusLabel ? (
                <span className="ml-1 text-[10px] font-normal text-muted-foreground/80">· {statusLabel}</span>
              ) : null}
            </span>
            <div className="inline-flex shrink-0 rounded-lg bg-background p-0.5 ring-1 ring-border">
              {modeOptions.map((opt) => {
                const selected = mode === opt.id || (!staff && mode === "off" && opt.id === "calm");
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setMode(opt.id)}
                    className={cn(
                      "rounded-md px-2 py-0.5 text-[10px] font-semibold transition-colors",
                      selected
                        ? "bg-primary text-primary-foreground shadow-sm"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
          {/* Compact read-only personality & habit profile (expandable; staff also gets RL debug drawer) */}
          {activeMascot && mode !== "off" && brainSnapshot && (
            <div className="pt-0.5">
              <button
                type="button"
                aria-expanded={showPersonality}
                data-testid="mochi-personality-toggle"
                onClick={() => setShowPersonality((v) => !v)}
                className="flex w-full items-center justify-between gap-2 rounded-lg bg-background/80 px-2 py-1 text-left ring-1 ring-border/70 transition-colors hover:bg-background"
              >
                <span className="flex min-w-0 items-center gap-1.5 text-[10px]">
                  <Brain className="size-3 shrink-0 text-primary" />
                  <span className="truncate font-semibold text-foreground">{brainSnapshot.profile.title}</span>
                  <span className="shrink-0 tabular-nums text-muted-foreground">
                    · Lv.{affInfo.level} · {brainSnapshot.stats.daysTogether} ngày
                    {brainSnapshot.stats.acTogether > 0 ? ` · ${brainSnapshot.stats.acTogether} AC` : ""}
                  </span>
                </span>
                <span className="flex shrink-0 items-center gap-1">
                  {totalSnacks > 0 && (
                    <span className="rounded-full bg-amber-500/15 px-1.5 py-px text-[9.5px] font-semibold tabular-nums text-amber-700 dark:text-amber-300">
                      🍪 {totalSnacks}
                    </span>
                  )}
                  {showPersonality ? (
                    <ChevronUp className="size-3 shrink-0 text-muted-foreground" />
                  ) : (
                    <ChevronDown className="size-3 shrink-0 text-muted-foreground" />
                  )}
                </span>
              </button>

              {showPersonality && (
                <div
                  data-testid="mochi-personality-panel"
                  className="mt-1.5 space-y-2 rounded-lg border border-border/70 bg-background/90 p-2"
                >
                  <div className="grid grid-cols-3 gap-0.5 rounded-md bg-muted/60 p-0.5 text-[10px] font-semibold">
                    <button
                      type="button"
                      data-testid="mochi-tab-traits"
                      onClick={() => setPanelTab("traits")}
                      className={cn(
                        "rounded py-0.5 transition-colors",
                        panelTab === "traits"
                          ? "bg-background text-foreground shadow-sm"
                          : "text-muted-foreground hover:text-foreground",
                      )}
                    >
                      Tính cách
                    </button>
                    <button
                      type="button"
                      data-testid="mochi-tab-snacks"
                      onClick={() => setPanelTab("snacks")}
                      className={cn(
                        "rounded py-0.5 transition-colors",
                        panelTab === "snacks"
                          ? "bg-background text-foreground shadow-sm"
                          : "text-muted-foreground hover:text-foreground",
                      )}
                    >
                      Đồ ăn{totalSnacks > 0 ? ` (${totalSnacks})` : ""}
                    </button>
                    <button
                      type="button"
                      data-testid="mochi-tab-journal"
                      onClick={() => setPanelTab("journal")}
                      className={cn(
                        "rounded py-0.5 transition-colors",
                        panelTab === "journal"
                          ? "bg-background text-foreground shadow-sm"
                          : "text-muted-foreground hover:text-foreground",
                      )}
                    >
                      Nhật ký
                    </button>
                  </div>

                  {panelTab === "traits" ? (
                    <>
                      <div className="rounded-md bg-rose-500/10 px-2 py-1">
                        <div className="flex items-center justify-between gap-2 text-[10px]">
                          <span className="inline-flex min-w-0 items-center gap-1 font-semibold text-foreground">
                            <Heart className="size-3 shrink-0 fill-rose-500 text-rose-500" />
                            <span className="truncate">
                              Thân thiết Lv.{affInfo.level} · {affInfo.title}
                            </span>
                          </span>
                          <span className="shrink-0 font-mono text-[9.5px] tabular-nums text-muted-foreground">
                            {affInfo.nextTarget ? `${affInfo.points}/${affInfo.nextTarget}` : "Tối đa"}
                          </span>
                        </div>
                        <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-background/80">
                          <div
                            className="h-full rounded-full bg-rose-500 transition-all duration-300"
                            style={{ width: `${affInfo.progress}%` }}
                          />
                        </div>
                      </div>

                      <div className="flex items-start justify-between gap-2">
                        <p className="text-[10px] leading-snug text-muted-foreground">{brainSnapshot.profile.subtitle}</p>
                        <span className="shrink-0 rounded-full bg-primary/10 px-1.5 py-0.5 text-[9px] font-semibold text-primary">
                          {brainSnapshot.profile.maturityLabel}
                        </span>
                      </div>

                      <div className="space-y-1">
                        {brainSnapshot.profile.bars.map((bar) => (
                          <div key={bar.key} className="flex items-center gap-2 text-[10px]">
                            <span className="w-[82px] shrink-0 truncate text-muted-foreground">{bar.label}</span>
                            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
                              <div
                                className={cn("h-full rounded-full transition-all duration-300", TRAIT_BAR_COLORS[bar.key] ?? "bg-primary")}
                                style={{ width: `${bar.value}%` }}
                              />
                            </div>
                            <span className="w-7 shrink-0 text-right font-semibold tabular-nums text-foreground">
                              {bar.value}%
                            </span>
                          </div>
                        ))}
                      </div>

                      <div className="grid grid-cols-4 gap-1 border-t border-border/60 pt-1.5 text-center">
                        <div>
                          <div className="text-[10.5px] font-bold tabular-nums text-foreground">{brainSnapshot.stats.daysTogether}</div>
                          <div className="text-[9px] text-muted-foreground">Ngày</div>
                        </div>
                        <div>
                          <div className="text-[10.5px] font-bold tabular-nums text-foreground">{brainSnapshot.stats.acTogether}</div>
                          <div className="text-[9px] text-muted-foreground">AC chung</div>
                        </div>
                        <div>
                          <div className="text-[10.5px] font-bold tabular-nums text-foreground">{brainSnapshot.stats.meetups}</div>
                          <div className="text-[9px] text-muted-foreground">Lượt gặp</div>
                        </div>
                        <div>
                          <div className="text-[10.5px] font-bold tabular-nums text-foreground">{brainSnapshot.stats.pokes}</div>
                          <div className="text-[9px] text-muted-foreground">Cưng nựng</div>
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2 text-[9px] text-muted-foreground">
                        <span className="truncate">Nhịp quen: {brainSnapshot.profile.peakSlotLabel}</span>
                        {brainSnapshot.syncedAt !== null && (
                          <span className="shrink-0 text-emerald-600 dark:text-emerald-400">Đã đồng bộ</span>
                        )}
                      </div>

                      {staff && (
                        <div className="border-t border-border/60 pt-1.5">
                          <div className="flex items-center justify-between gap-1.5">
                            <button
                              type="button"
                              onClick={() => setShowRlDebug((v) => !v)}
                              className="rounded-md bg-muted px-1.5 py-0.5 text-[9.5px] font-semibold text-foreground transition-colors hover:bg-muted/80"
                            >
                              RL Debug ({brainSnapshot.totalUpdates})
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                if (!confirmResetBrain) {
                                  setConfirmResetBrain(true);
                                  return;
                                }
                                setConfirmResetBrain(false);
                                trigger({ type: "command", cmd: "reset-brain" });
                                toast.info({ title: "Đã đặt lại ký ức RL của Mochi" });
                              }}
                              className={cn(
                                "inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[9.5px] font-semibold transition-colors",
                                confirmResetBrain
                                  ? "bg-destructive text-destructive-foreground"
                                  : "border border-border/80 text-muted-foreground hover:text-foreground",
                              )}
                            >
                              <RotateCcw className="size-2.5" />
                              {confirmResetBrain ? "Xác nhận reset?" : "Reset não"}
                            </button>
                          </div>

                          {showRlDebug && (
                            <div className="mt-1.5 space-y-1 rounded-md bg-muted/60 p-1.5 font-mono text-[9px] tabular-nums text-muted-foreground">
                              <div>
                                dec={brainSnapshot.totalDecisions} upd={brainSnapshot.totalUpdates} avgR=
                                {brainSnapshot.avgReward.toFixed(2)}
                              </div>
                              <div>
                                pace={brainSnapshot.pacing.toFixed(2)}× · góc={brainSnapshot.preferredZoneLabel} · fav=
                                {brainSnapshot.favoriteMove ?? "-"} · pop=
                                {brainSnapshot.hasPopulationPrior ? brainSnapshot.populationContributors : "off"}
                              </div>
                              {brainSnapshot.lastDecision ? (
                                <div className="space-y-0.5">
                                  <div className="font-semibold text-foreground">
                                    Chọn: {brainSnapshot.lastDecision.label}
                                  </div>
                                  {brainSnapshot.lastDecision.scores.slice(0, 4).map((s) => (
                                    <div key={s.intent} className="flex justify-between gap-1">
                                      <span className="truncate">{s.intent}</span>
                                      <span className="shrink-0">
                                        P{s.prior.toFixed(2)} L{s.learned.toFixed(2)} H{s.habit.toFixed(2)} ={" "}
                                        {s.total.toFixed(2)}
                                      </span>
                                    </div>
                                  ))}
                                </div>
                              ) : (
                                <div>Chưa có quyết định tự động nào.</div>
                              )}
                              {brainSnapshot.recentFeedback.length > 0 && (
                                <div className="border-t border-border/50 pt-1">
                                  {brainSnapshot.recentFeedback.slice(0, 3).map((fb, idx) => (
                                    <div key={`${fb.at}-${idx}`} className="flex justify-between gap-1">
                                      <span className="truncate">
                                        {fb.signal}
                                        {fb.intent ? ` → ${fb.intent}` : ""}
                                      </span>
                                      <span className={fb.reward >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-500"}>
                                        {fb.reward >= 0 ? "+" : ""}
                                        {fb.reward.toFixed(2)}
                                      </span>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      )}
                    </>
                  ) : panelTab === "snacks" ? (
                    <div className="space-y-2">
                      <div className="rounded-md bg-muted/40 px-2 py-1">
                        <div className="flex items-center justify-between text-[10px]">
                          <span className="inline-flex items-center gap-1 font-medium text-foreground">
                            <Zap className="size-3 text-amber-500" />
                            Năng lượng
                          </span>
                          <span className="font-semibold tabular-nums text-foreground">{energyPct}%</span>
                        </div>
                        <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-background/80">
                          <div
                            className={cn(
                              "h-full rounded-full transition-all duration-300",
                              energyPct >= 50 ? "bg-emerald-500" : energyPct >= 25 ? "bg-amber-500" : "bg-rose-500",
                            )}
                            style={{ width: `${Math.max(0, Math.min(100, energyPct))}%` }}
                          />
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        {MASCOT_SNACKS.map((item) => {
                          const count = snacks[item.id] ?? 0;
                          const canAfford = shop === null || shop.tokenBalance >= item.cost;
                          return (
                            <div
                              key={item.id}
                              className="flex items-center justify-between gap-2 rounded-md border border-border/60 bg-background px-2 py-1.5"
                            >
                              <div className="flex min-w-0 items-center gap-2">
                                <span className="shrink-0 text-base leading-none">{item.emoji}</span>
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5">
                                    <span className="truncate text-[10.5px] font-semibold text-foreground">{item.name}</span>
                                    <span
                                      data-testid={`snack-count-${item.id}`}
                                      className={cn(
                                        "shrink-0 rounded-full px-1.5 py-px text-[9px] font-bold tabular-nums",
                                        count > 0 ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground",
                                      )}
                                    >
                                      ×{count}
                                    </span>
                                  </div>
                                  <p className="truncate text-[9px] text-muted-foreground">{item.desc}</p>
                                </div>
                              </div>
                              <div className="flex shrink-0 items-center gap-1">
                                {count > 0 && (
                                  <>
                                    {mode === "active" && !isFocusRoute && (
                                      <button
                                        type="button"
                                        data-testid={`snack-drop-${item.id}`}
                                        disabled={snackBusy !== null}
                                        title={`Cầm ${item.name} thả ra trang cho Mochi chạy tới ăn`}
                                        onClick={() => {
                                          onClose();
                                          setPlacingSnack(item.id);
                                        }}
                                        className="rounded-md border border-primary/40 bg-primary/10 px-1.5 py-1 text-[9.5px] font-semibold text-primary transition-colors hover:bg-primary/15 disabled:opacity-50"
                                      >
                                        Thả
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      data-testid={`snack-feed-${item.id}`}
                                      disabled={snackBusy !== null}
                                      onClick={() => void handleFeedSnack(item.id)}
                                      className="rounded-md bg-primary px-2 py-1 text-[9.5px] font-semibold text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50"
                                    >
                                      Cho ăn
                                    </button>
                                  </>
                                )}
                                <button
                                  type="button"
                                  data-testid={`snack-buy-${item.id}`}
                                  disabled={snackBusy !== null || !canAfford}
                                  title={!canAfford ? "Chưa đủ Tokens" : `Mua 1 ${item.name} (${item.cost} Tokens)`}
                                  onClick={() => void handleBuySnack(item.id)}
                                  className="rounded-md border border-border/80 bg-muted/40 px-1.5 py-1 text-[9.5px] font-semibold tabular-nums text-foreground transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50"
                                >
                                  Mua {item.cost}T
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      <p className="text-[9.5px] leading-snug text-muted-foreground">
                        Tặng 1 🍪 miễn phí khi AC bài mới hoặc điểm danh.
                      </p>
                    </div>
                  ) : brainSnapshot.journal.length > 0 ? (
                    <ul data-testid="mochi-journal-list" className="max-h-44 space-y-1.5 overflow-y-auto pr-0.5">
                      {brainSnapshot.journal.map((entry) => (
                        <li
                          key={entry.day}
                          className="flex items-start gap-1.5 rounded-md bg-muted/40 px-2 py-1 text-[10px] leading-snug"
                        >
                          <span className="mt-px shrink-0 rounded bg-background px-1 py-px font-mono text-[9px] font-semibold text-muted-foreground ring-1 ring-border/60">
                            {entry.label}
                          </span>
                          <span className="text-foreground">{entry.text}</span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="py-4 text-center text-[10.5px] text-muted-foreground">
                      Học cùng Mochi để lưu lại kỷ niệm mỗi ngày nhé!
                    </p>
                  )}
                </div>
              )}
            </div>
          )}
          {staff && activeMascot && mode === "active" && (
            <div className="space-y-1">
              <div className="grid grid-cols-4 gap-1" title="Khi bé ra ngoài: bấm để chọc, bấm đúp để nhảy, kéo thả để chơi, chuột phải để gọi về">
                {(
                  [
                    { cmd: "toggle-home", label: presence !== "inside" ? "Về nhà" : "Ra chơi" },
                    { cmd: "roam-once", label: "Đi dạo" },
                    { cmd: "cycle-frame", label: "Ló khung" },
                    { cmd: "meetup", label: "Gặp bạn" },
                  ] as const
                ).map((act) => (
                  <button
                    key={act.cmd}
                    type="button"
                    onClick={() => {
                      onClose();
                      trigger({ type: "command", cmd: act.cmd });
                    }}
                    className="rounded-lg border border-border/80 bg-background px-1.5 py-1 text-[10px] font-semibold text-foreground transition-colors hover:border-primary/40 hover:bg-primary/5 hover:text-primary"
                  >
                    {act.label}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    trigger({ type: "command", cmd: "ai-peek" });
                  }}
                  className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg border border-primary/25 bg-primary/10 px-2 py-1 text-[10px] font-semibold text-primary transition-colors hover:bg-primary/15"
                >
                  <Sparkles className="size-3" /> AI ngó màn hình
                </button>
                <button
                  type="button"
                  onClick={() => setAiEnabled(!aiEnabled)}
                  title="Bật/tắt chế độ bé Mochi thỉnh thoảng tự dùng AI ngó bài & bình luận (tắt ở trang thi/quiz)"
                  className={cn(
                    "shrink-0 rounded-lg border px-2 py-1 text-[10px] font-semibold transition-colors",
                    aiEnabled
                      ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                      : "border-border/80 bg-background text-muted-foreground hover:text-foreground",
                  )}
                >
                  Tự ngó: {aiEnabled ? "Bật" : "Tắt"}
                </button>
              </div>
            </div>
          )}
          {staff && activeMascot && mode === "calm" && (
            <div className="grid grid-cols-3 gap-1">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  trigger({ type: "command", cmd: "peek-bottom" });
                }}
                className="rounded-lg border border-border/80 bg-background px-1.5 py-1 text-[10px] font-semibold text-foreground transition-colors hover:border-primary/40 hover:bg-primary/5 hover:text-primary"
              >
                Ló mắt
              </button>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  trigger({ type: "command", cmd: "lurk-dark" });
                }}
                className="rounded-lg border border-border/80 bg-background px-1.5 py-1 text-[10px] font-semibold text-foreground transition-colors hover:border-primary/40 hover:bg-primary/5 hover:text-primary"
              >
                Trốn tối
              </button>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  trigger({ type: "wave", text: "Chào cậu!" });
                }}
                className="rounded-lg border border-border/80 bg-background px-1.5 py-1 text-[10px] font-semibold text-foreground transition-colors hover:border-primary/40 hover:bg-primary/5 hover:text-primary"
              >
                Vẫy chào
              </button>
            </div>
          )}
        </div>
      )}

      {/* Wardrobe tabs */}
      <div className="mb-2.5 grid grid-cols-3 gap-1 rounded-xl bg-muted p-1 text-[11px] font-semibold">
        <button
          type="button"
          onClick={() => setTab("frames")}
          className={cn(
            "rounded-lg px-2 py-1 transition-colors",
            tab === "frames" ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
          )}
        >
          Khung ({ownedFramesCount}/{AVATAR_FRAMES.length})
        </button>
        <button
          type="button"
          onClick={() => setTab("mascots")}
          className={cn(
            "rounded-lg px-2 py-1 transition-colors",
            tab === "mascots" ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
          )}
        >
          Mochi ({ownedMascotsCount}/{MASCOT_SKINS.length})
        </button>
        <button
          type="button"
          onClick={() => setTab("avatars")}
          className={cn(
            "rounded-lg px-2 py-1 transition-colors",
            tab === "avatars" ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
          )}
        >
          Avatar thú
        </button>
      </div>

      {loading && !shop ? (
        <div className="py-10 text-center text-xs text-muted-foreground">Đang tải...</div>
      ) : tab === "frames" ? (
        <div className="space-y-2">
          {/* Interior mood selector & unequip action */}
          {hasEquippedCosmetic && (
            <div className="flex flex-wrap items-center justify-between gap-1">
              <div className="flex flex-wrap items-center gap-1">
                {FRAME_MOOD_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={savingKey !== null}
                    onClick={() => void handleSelectCosmetic({ frameMood: opt.id }, `mood-${opt.id}`)}
                    className={cn(
                      "rounded-md border px-2 py-0.5 text-[10px] font-medium transition-colors",
                      activeMood === opt.id
                        ? "border-primary/50 bg-primary/10 text-primary"
                        : "border-border bg-background text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              {activeFrame && (
                <button
                  type="button"
                  disabled={savingKey !== null}
                  onClick={() => void handleSelectCosmetic({ frameId: "" }, "frame-clear")}
                  className="text-[10px] font-semibold text-muted-foreground hover:text-foreground underline-offset-2 hover:underline"
                >
                  Gỡ khung
                </button>
              )}
            </div>
          )}

          {/* 4 classic rim colors when using classic frame */}
          {activeFrame === "classic" && (
            <div className="flex items-center gap-2 text-[10px] text-muted-foreground">
              <span>Màu viền:</span>
              <div className="flex items-center gap-1.5">
                {FRAME_RIM_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    title={opt.label}
                    disabled={savingKey !== null}
                    onClick={() => void handleSelectCosmetic({ frameRim: opt.id }, `rim-${opt.id}`)}
                    className={cn(
                      "size-4 rounded-full border transition-transform hover:scale-110",
                      activeRim === opt.id ? "ring-2 ring-primary ring-offset-1 ring-offset-card" : "border-border",
                    )}
                    style={{
                      backgroundColor: opt.swatch,
                      boxShadow: opt.ring ? `inset 0 0 0 2px ${opt.ring}` : undefined,
                    }}
                  />
                ))}
              </div>
            </div>
          )}

          {ownedFramesCount === 0 && (
            <p className="text-[11px] text-muted-foreground">
              Tất cả khung avatar đều mở qua Gacha <b>Mochi & Khung</b> hoặc Gem Shop.
            </p>
          )}

          {/* 12 Frames Grid */}
          <ul className="grid max-h-[248px] grid-cols-3 gap-2 overflow-y-auto px-0.5 py-1.5 pr-1">
            {AVATAR_FRAMES.map((frame) => {
              const unlocked = Boolean(frameUnlockMap.get(frame.id));
              const selected = frame.id === activeFrame;
              const badge = RARITY_BADGE[frame.rarity];
              return (
                <li key={frame.id}>
                  <button
                    type="button"
                    disabled={savingKey !== null}
                    onClick={() => {
                      if (!unlocked) {
                        goToMochiGacha();
                        return;
                      }
                      void handleSelectCosmetic({ frameId: selected ? "" : frame.id }, `frame-${frame.id}`);
                    }}
                    title={selected ? `${frame.name} (Bấm để gỡ khung)` : unlocked ? `${frame.name} — ${frame.description}` : `${frame.name} (Chưa mở — bấm để mở Gacha)`}
                    className={cn(
                      "relative flex w-full flex-col items-center gap-1 rounded-xl border px-1.5 pb-1.5 pt-2.5 text-center transition-colors",
                      selected
                        ? "border-primary bg-primary/10 ring-1 ring-primary/40"
                        : unlocked
                        ? "border-border bg-background hover:bg-muted/70"
                        : "border-dashed border-border bg-muted/25 hover:border-primary/40 hover:bg-muted/50",
                    )}
                  >
                    <div className={cn("pointer-events-none relative overflow-visible p-1.5", !unlocked && "opacity-75")}>
                      <AvatarHomeFrame
                        frameId={frame.id}
                        mascotId={activeMascot}
                        rim={activeRim}
                        mood={activeMascot ? activeMood : "theme"}
                        size={38}
                        showMascot={Boolean(activeMascot)}
                        occupied={Boolean(activeMascot)}
                        emptyBackdrop="scene"
                        expr="idle"
                        avatarUrl={avatarUrl}
                        avatarBg={avatarBg}
                        name={user?.fullName}
                      />
                    </div>
                    {selected && (
                      <span className="absolute right-1 top-1 grid size-4 place-items-center rounded-full bg-primary text-primary-foreground">
                        <Check className="size-2.5" />
                      </span>
                    )}
                    {!unlocked && (
                      <span className="absolute right-1 top-1 grid size-4 place-items-center rounded-full bg-black/55 text-white">
                        <Lock className="size-2.5" />
                      </span>
                    )}
                    <span className="w-full truncate text-[11px] font-semibold leading-tight text-foreground">
                      {frame.short}
                    </span>
                    <span className={cn("rounded-full px-1.5 py-[1px] text-[9px] font-bold", unlocked ? (selected ? "bg-primary/15 text-primary" : "text-muted-foreground") : badge.cls)}>
                      {selected ? "Đang dùng" : unlocked ? "Đã mở" : "Gacha"}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      ) : tab === "mascots" ? (
        <div className="space-y-1.5">
          {ownedMascotsCount === 0 ? (
            <p className="text-[11px] text-muted-foreground">
              Tất cả bé Mochi đều mở qua Gacha <b>Mochi & Khung</b> hoặc Gem Shop.
            </p>
          ) : activeMascot ? (
            <div className="flex justify-end">
              <button
                type="button"
                disabled={savingKey !== null}
                onClick={() => void handleSelectCosmetic({ mascotId: "" }, "mascot-clear")}
                className="text-[10px] font-semibold text-muted-foreground hover:text-foreground underline-offset-2 hover:underline"
              >
                Gỡ bé Mochi
              </button>
            </div>
          ) : null}
          <ul className="grid max-h-[280px] grid-cols-3 gap-2 overflow-y-auto px-0.5 py-1.5 pr-1">
            {MASCOT_SKINS.map((skin) => {
              const unlocked = Boolean(mascotUnlockMap.get(skin.id));
              const selected = skin.id === activeMascot;
              const badge = RARITY_BADGE[skin.rarity];
              return (
                <li key={skin.id}>
                  <button
                    type="button"
                    disabled={savingKey !== null}
                    onClick={() => {
                      if (!unlocked) {
                        goToMochiGacha();
                        return;
                      }
                      void handleSelectCosmetic({ mascotId: selected ? "" : skin.id }, `mascot-${skin.id}`);
                    }}
                    title={selected ? `${skin.name} (Bấm để gỡ)` : unlocked ? `${skin.name} — ${skin.description}` : `${skin.name} (Chưa mở — bấm để mở Gacha)`}
                    className={cn(
                      "relative flex w-full flex-col items-center gap-1 rounded-xl border px-1.5 pb-1.5 pt-2 text-center transition-colors",
                      selected
                        ? "border-primary bg-primary/10 ring-1 ring-primary/40"
                        : unlocked
                        ? "border-border bg-background hover:bg-muted/70"
                        : "border-dashed border-border bg-muted/25 hover:border-primary/40 hover:bg-muted/50",
                    )}
                  >
                  <div className={cn("pointer-events-none flex h-[56px] w-full items-center justify-center rounded-lg bg-slate-100/80 pt-1 dark:bg-slate-900/70", !unlocked && "opacity-75")}>
                    <MochiMascot skin={skin.id} inline size={46} expr={selected ? "happy" : "idle"} />
                  </div>
                  {selected && (
                    <span className="absolute right-1 top-1 grid size-4 place-items-center rounded-full bg-primary text-primary-foreground">
                      <Check className="size-2.5" />
                    </span>
                  )}
                  {!unlocked && (
                    <span className="absolute right-1 top-1 grid size-4 place-items-center rounded-full bg-black/55 text-white">
                      <Lock className="size-2.5" />
                    </span>
                  )}
                  <span className="w-full truncate text-[11px] font-semibold leading-tight text-foreground">
                    {skin.name}
                  </span>
                  <span className={cn("rounded-full px-1.5 py-[1px] text-[9px] font-bold", unlocked ? (selected ? "bg-primary/15 text-primary" : "text-muted-foreground") : badge.cls)}>
                    {selected ? "Đang dùng" : unlocked ? "Đã mở" : "Gacha"}
                  </span>
                </button>
              </li>
            );
          })}
          </ul>
        </div>
      ) : (
        <div>
          <ul className="grid max-h-[260px] grid-cols-3 gap-2 overflow-y-auto pr-1">
            {shop?.avatars.map((avatar) => {
              const isSelected = avatar.selected;
              const isUnlocked = avatar.unlocked;
              const canAfford = shop.tokenBalance >= avatar.cost;
              return (
                <li key={avatar.id}>
                  <button
                    type="button"
                    onClick={() => {
                      if (isSelected) return;
                      if (!isUnlocked && canAfford) {
                        void handleUnlockAnimal(avatar.id);
                      } else if (isUnlocked) {
                        void handleSelectAnimal(avatar.id);
                      }
                    }}
                    disabled={savingKey !== null || isSelected || (!isUnlocked && !canAfford)}
                    className={cn(
                      "flex w-full flex-col items-center gap-1 rounded-xl border p-2 text-center transition-colors",
                      isSelected
                        ? "border-primary bg-secondary/50"
                        : isUnlocked
                        ? "border-border hover:bg-muted"
                        : "cursor-not-allowed border-border opacity-60",
                    )}
                    title={isSelected ? "Đang dùng" : isUnlocked ? "Chọn avatar này" : `Cần ${avatar.cost} tokens`}
                  >
                    <span className="relative">
                      <div
                        className={cn("relative inline-flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-full", !isUnlocked && "grayscale")}
                        style={{ backgroundColor: getAvatarBgColor(avatar.name) }}
                      >
                        <img
                          src={getAnimalAvatarUrl(avatar.animalName)}
                          alt=""
                          className="absolute inset-0 size-full rounded-full object-cover"
                        />
                      </div>
                      {isSelected && (
                        <span className="absolute -right-1 -top-1 grid size-4 place-items-center rounded-full bg-primary text-white">
                          <Check className="size-2.5" />
                        </span>
                      )}
                      {!isUnlocked && (
                        <span className="absolute inset-0 grid place-items-center rounded-full bg-black/35">
                          <Lock className="size-3.5 text-white" />
                        </span>
                      )}
                    </span>
                    <span className="w-full truncate text-[11px] font-medium leading-tight">{avatar.name}</span>
                    {isSelected ? (
                      <span className="text-[10px] text-primary">Đang dùng</span>
                    ) : isUnlocked ? (
                      <span className="text-[10px] text-muted-foreground">Đã mở</span>
                    ) : (
                      <span className="flex items-center gap-0.5 text-[10px] font-bold text-muted-foreground">
                        <Star className="size-2.5" />
                        {avatar.cost}
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
          <p className="mt-1.5 text-[10px] text-muted-foreground">
            Avatar mặc định của bạn (cũng hiển thị trong khung khi chưa trang bị bé Mochi hoặc chọn lòng khung <b>Avatar mờ</b>).
          </p>
        </div>
      )}

      {/* CTA to Gacha when browsing frames/mascots */}
      {tab !== "avatars" && hasLockedCosmetics && (
        <button
          type="button"
          onClick={goToMochiGacha}
          className="mt-2.5 flex w-full items-center justify-between rounded-xl border border-indigo-500/30 bg-indigo-500/10 px-3 py-2 text-xs font-semibold text-indigo-700 transition-colors hover:bg-indigo-500/15 dark:text-indigo-300"
        >
          <span className="inline-flex items-center gap-1.5">
            <Sparkles className="size-3.5" />
            Mở thêm trong Gacha Mochi & Khung
          </span>
          <ArrowRight className="size-3.5" />
        </button>
      )}

      {/* Compact Theme & Seasonal Controls (moved out of Topbar to declutter header) */}
      <div className="mt-3 space-y-2 border-t border-border pt-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-medium text-muted-foreground">Giao diện</span>
          <div className="flex items-center rounded-lg border border-border bg-muted/40 p-0.5">
            {APP_THEMES.map((opt) => {
              const Icon = opt.id === "dark" ? Moon : opt.id === "warm" ? BookOpen : Sun;
              const active = theme === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setTheme(opt.id)}
                  className={cn(
                    "inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition-colors",
                    active ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  <Icon className="size-3" />
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>
        {serverConfig.activeTheme === "winter_christmas" && (
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground">
              <Snowflake className="size-3 text-sky-500" /> Mùa đông
            </span>
            <div className="flex items-center rounded-lg border border-border bg-muted/40 p-0.5">
              {(
                [
                  { id: "auto", label: "Đầy đủ" },
                  { id: "minimal", label: "Tĩnh" },
                  { id: "off", label: "Tắt" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setUserPref(opt.id)}
                  className={cn(
                    "rounded-md px-2 py-1 text-[11px] font-medium transition-colors",
                    userPref === opt.id ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        )}
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground">
            {soundsEnabled ? (
              <Volume2 className="size-3 text-emerald-600 dark:text-emerald-400" />
            ) : (
              <VolumeX className="size-3" />
            )}
            Âm bấm chạm
          </span>
          <div className="flex items-center rounded-lg border border-border bg-muted/40 p-0.5">
            {(
              [
                { value: true, label: "Bật" },
                { value: false, label: "Tắt" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.label}
                type="button"
                onClick={() => setSoundsEnabled(opt.value)}
                className={cn(
                  "rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors",
                  soundsEnabled === opt.value
                    ? "bg-card text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="mt-2.5 flex items-center gap-1.5 border-t border-border pt-2.5">
        <button
          type="button"
          onClick={() => {
            onClose();
            navigate("/settings");
          }}
          className="inline-flex h-8 flex-1 items-center justify-center gap-1.5 rounded-lg border border-border bg-background px-2.5 text-xs font-medium text-foreground transition-colors hover:bg-muted"
        >
          <Settings className="size-3.5 text-muted-foreground" />
          Cài đặt
        </button>
        <button
          type="button"
          onClick={() => {
            onClose();
            logout();
            navigate("/login");
          }}
          className="inline-flex h-8 flex-1 items-center justify-center gap-1.5 rounded-lg border border-border bg-background px-2.5 text-xs font-medium text-rose-600 transition-colors hover:bg-rose-500/10 dark:text-rose-400"
        >
          <LogOut className="size-3.5" />
          Đăng xuất
        </button>
      </div>
    </div>
  );
}
