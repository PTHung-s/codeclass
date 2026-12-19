import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  Award,
  CheckCircle2,
  ChevronDown,
  Circle,
  Crosshair,
  Feather,
  Info,
  Layers,
  Lock,
  Map as MapIcon,
  Pin,
  PinOff,
  Search,
  ShieldCheck,
  Sparkles,
  TreeDeciduous,
  Trophy,
  X,
} from "lucide-react";
import api from "../../lib/api";
import { useAuthContext } from "../../contexts/AuthContext";
import { TopbarActions, TopbarMeta } from "../../contexts/TopbarSlotContext";
import { usePersistedState } from "../../hooks/usePersistedState";
import { isStaff } from "../../lib/roles";
import { Button, buttonVariants } from "../../components/ui/button";
import { CompactSelect } from "../../components/ui/compact-select";
import { Input } from "../../components/ui/input";
import { cn } from "../../lib/utils";
import { ClimbingTree, TierIcon, type ClimberNode, type TreeBranch } from "./ClimbingTree";
import { SpriteGalleryTab } from "./SpriteGalleryTab";
import { SPRITE_COUNT } from "../../lib/beanstalk/assets";
import { resolveTreePerf, type TreePerfPreference } from "../../lib/beanstalk/sandbox";
import "./achievements.css";

interface EvaluatedRequirement {
  key: string;
  label: string;
  current: number;
  target: number;
  met: boolean;
}

interface ViewerNode extends ClimberNode {
  nextRank: {
    tier: number;
    title: string;
    rewardTokens: number;
    requiresVerification: boolean;
  } | null;
  nextRequirements: EvaluatedRequirement[];
  pendingWorldPercentile: number | null;
}

interface BadgeEntry {
  id: string;
  label: string;
  description: string;
  icon: string;
  category: "solving" | "roadmap" | "streak" | "community" | string;
  tier: "bronze" | "silver" | "gold" | "diamond" | string;
  target: number;
  unit: string;
  current: number;
  unlocked: boolean;
  earnedAt: string | null;
  pinned: boolean;
}

interface TreeResponse {
  totalStudents: number;
  maxAutoTier: number;
  viewer: ViewerNode | null;
  branches: TreeBranch[];
  badges: BadgeEntry[];
  pendingPromotions: ClimberNode[];
  allClimbers: ClimberNode[];
}

type ActiveTab = "tree" | "badges" | "verify" | "assets";
type BadgeFilter = "all" | "unlocked" | "locked";

const CATEGORY_LABELS: Record<string, string> = {
  solving: "Giải bài & Độ khó",
  roadmap: "Chinh phục Lộ trình CP",
  streak: "Bền bỉ & Học tập",
  community: "Thi đấu & Cạnh tranh",
};

const CATEGORY_ORDER = ["solving", "roadmap", "streak", "community"];

const TIER_PILL_STYLE: Record<string, { label: string; cls: string }> = {
  bronze: { label: "Đồng", cls: "bg-amber-700/15 text-amber-800 dark:text-amber-300" },
  silver: { label: "Bạc", cls: "bg-slate-500/15 text-slate-700 dark:text-slate-300" },
  gold: { label: "Vàng", cls: "bg-amber-500/20 text-amber-700 dark:text-amber-300" },
  diamond: { label: "Kim cương", cls: "bg-sky-500/15 text-sky-700 dark:text-sky-300" },
};

const VERIFY_TIER_OPTIONS = [
  { value: "0", label: "Chưa xác thực (tối đa Bậc 4)" },
  { value: "5", label: "Bậc 5 · HSG Quận / Huyện" },
  { value: "6", label: "Bậc 6 · HSG Tỉnh / TP" },
  { value: "7", label: "Bậc 7 · Đội tuyển QG" },
  { value: "8", label: "Bậc 8 · HSG Quốc gia" },
];

export default function AchievementsPage() {
  const { user } = useAuthContext();
  const staff = isStaff(user?.role);
  const qc = useQueryClient();
  const [tab, setTab] = usePersistedState<ActiveTab>("achievements:tab", "tree");
  const [friendSearch, setFriendSearch] = useState("");
  const [treePerfPref, setTreePerfPref] = usePersistedState<TreePerfPreference>("achievements:treePerf", "auto");
  const resolvedTreePerf = resolveTreePerf(treePerfPref);
  const [badgeFilter, setBadgeFilter] = usePersistedState<BadgeFilter>("achievements:badgeFilter", "all");
  const [verifySearch, setVerifySearch] = useState("");
  const [verifyDrafts, setVerifyDrafts] = useState<Record<string, { tier: string; note: string }>>({});
  const [showPctInfo, setShowPctInfo] = useState(false);
  const [rankOpen, setRankOpen] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [scrollTrigger, setScrollTrigger] = useState(0);

  const treeQ = useQuery<TreeResponse>({
    queryKey: ["achievements-tree", user?.id],
    queryFn: () => api.get("/achievements/tree").then((r) => r.data),
  });

  const pinMut = useMutation({
    mutationFn: (pinnedBadges: string[]) => api.patch("/achievements/pins", { pinnedBadges }).then((r) => r.data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["achievements-tree", user?.id] });
    },
  });

  const verifyMut = useMutation({
    mutationFn: (payload: { studentId: string; targetTier: number; note: string }) =>
      api.post("/achievements/verify", payload).then((r) => r.data),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ["achievements-tree", user?.id] });
      const reward = res?.rewardAwarded ? ` (+${res.rewardAwarded} token)` : "";
      setToastMsg(res?.verifiedRankTier ? `Đã xác thực Bậc ${res.verifiedRankTier}${reward}.` : "Đã gỡ xác thực bậc.");
    },
  });

  useEffect(() => {
    if (!toastMsg) return;
    const t = window.setTimeout(() => setToastMsg(null), 3500);
    return () => window.clearTimeout(t);
  }, [toastMsg]);

  useEffect(() => {
    if (!rankOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setRankOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [rankOpen]);

  const data = treeQ.data;
  const viewer = data?.viewer ?? null;
  const effectiveTab: ActiveTab = (tab === "verify" || tab === "assets") && !staff ? "tree" : tab;

  function scrollToMe() {
    if (effectiveTab !== "tree") setTab("tree");
    setScrollTrigger((n) => n + 1);
  }

  const badges = data?.badges ?? [];
  const unlockedBadges = badges.filter((b) => b.unlocked);
  const pinnedIds = badges.filter((b) => b.pinned).map((b) => b.id);

  function togglePin(badge: BadgeEntry) {
    if (!viewer || !badge.unlocked || pinMut.isPending) return;
    if (badge.pinned) {
      pinMut.mutate(pinnedIds.filter((id) => id !== badge.id));
    } else {
      if (pinnedIds.length >= 3) {
        setToastMsg("Chỉ ghim tối đa 3 huy hiệu. Hãy bỏ ghim 1 huy hiệu trước.");
        return;
      }
      pinMut.mutate([...pinnedIds, badge.id]);
    }
  }

  const filteredBadges = badges.filter((b) => {
    if (badgeFilter === "unlocked") return b.unlocked;
    if (badgeFilter === "locked") return !b.unlocked;
    return true;
  });

  const viewerBranch = viewer ? data?.branches.find((b) => b.tier === viewer.currentTier) : null;
  const primaryNextReq = viewer?.nextRequirements.find((r) => r.key !== "verification") ?? null;
  const isTreeTab = effectiveTab === "tree";
  const normalizedVerifySearch = verifySearch.trim().toLowerCase().normalize("NFC");
  const filteredVerifyList = (data?.allClimbers ?? []).filter((c) => {
    if (!normalizedVerifySearch) return true;
    return `${c.displayName} ${c.realName ?? ""}`.toLowerCase().normalize("NFC").includes(normalizedVerifySearch);
  });

  function getDraft(c: ClimberNode) {
    return verifyDrafts[c.userId] ?? {
      tier: String(c.verifiedTier || (c.pendingPromotionTier ?? 0)),
      note: c.verifiedNote || "",
    };
  }

  function handleOpenVerifyStudent(student: ClimberNode) {
    setVerifySearch(student.realName || student.displayName);
    setTab("verify");
  }

  return (
    <div className="min-h-full w-full">
      {data && (
        <TopbarMeta fallback>
          {viewer ? (
            <span className="tabular-nums">
              <strong className="font-semibold text-foreground">Bậc {viewer.currentTier} · {viewer.rankTitle}</strong>
              <span className="ml-1.5 text-muted-foreground">#{viewer.classRank}/{data.totalStudents}</span>
            </span>
          ) : (
            <span className="tabular-nums">
              <strong className="font-semibold text-foreground">{data.totalStudents}</strong> học viên
              {data.pendingPromotions.length > 0 && (
                <span className="ml-1.5 font-medium text-amber-600 dark:text-amber-400">
                  · {data.pendingPromotions.length} chờ duyệt
                </span>
              )}
            </span>
          )}
        </TopbarMeta>
      )}

      <TopbarActions className="justify-end">
        {viewer && (
          <Button type="button" size="sm" variant="outline" onClick={scrollToMe} className="h-8 gap-1.5 rounded-md px-2.5 text-xs">
            <Crosshair className="size-3.5" aria-hidden="true" />
            Tìm tôi
          </Button>
        )}
        <Link
          to="/checklist"
          className={cn(buttonVariants({ variant: "outline", size: "sm" }), "h-8 gap-1.5 rounded-md px-2.5 text-xs")}
        >
          <MapIcon className="size-3.5" aria-hidden="true" />
          Lộ trình
        </Link>
        <Link
          to="/leaderboard"
          className={cn(buttonVariants({ variant: "outline", size: "sm" }), "h-8 gap-1.5 rounded-md px-2.5 text-xs")}
        >
          <Trophy className="size-3.5" aria-hidden="true" />
          BXH chăm chỉ
        </Link>
      </TopbarActions>

      {/* Transparent scrim to dismiss the expandable rank & progress popover */}
      {rankOpen && (
        <div className="fixed inset-0 z-[29]" aria-hidden="true" onClick={() => setRankOpen(false)} />
      )}

      {/* Ultra-slim sticky HUD bar (floats over the full-bleed sky on desktop when on Cây đậu thần) */}
      <div
        data-achievements-hud
        className={cn(
          "sticky top-0 z-30 w-full border-b transition-colors",
          isTreeTab
            ? cn(
                "border-black/10 md:-mb-11 md:h-11 dark:border-white/10",
                resolvedTreePerf === "eco" ? "bg-card/95" : "bg-background/80 backdrop-blur-md",
              )
            : "border-border bg-card/95 backdrop-blur-sm",
        )}
      >
        <div className="flex min-h-11 flex-wrap items-center justify-between gap-1.5 px-2.5 py-1.5 md:h-full md:min-h-0 md:flex-nowrap md:px-3.5 md:py-0">
          <div role="tablist" aria-label="Chế độ xem thành tích" className="flex min-w-0 flex-wrap items-center gap-1 md:flex-nowrap md:overflow-x-auto md:[scrollbar-width:none]">
            <button
              type="button"
              role="tab"
              aria-selected={effectiveTab === "tree"}
              onClick={() => setTab("tree")}
              className={cn(
                "inline-flex h-7 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 text-xs font-semibold transition-colors",
                effectiveTab === "tree"
                  ? "bg-primary text-primary-foreground shadow-sm"
                  : "text-foreground/80 hover:bg-black/5 hover:text-foreground dark:hover:bg-white/10",
              )}
            >
              <TreeDeciduous className="size-3.5" aria-hidden="true" />
              Cây đậu thần
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={effectiveTab === "badges"}
              onClick={() => setTab("badges")}
              className={cn(
                "inline-flex h-7 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 text-xs font-semibold transition-colors",
                effectiveTab === "badges"
                  ? "bg-primary text-primary-foreground shadow-sm"
                  : "text-foreground/80 hover:bg-black/5 hover:text-foreground dark:hover:bg-white/10",
              )}
            >
              <Award className="size-3.5" aria-hidden="true" />
              Tủ huy hiệu ({viewer ? `${unlockedBadges.length}/${badges.length}` : badges.length})
            </button>
            {staff && (
              <button
                type="button"
                role="tab"
                aria-selected={effectiveTab === "verify"}
                onClick={() => setTab("verify")}
                className={cn(
                  "inline-flex h-7 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 text-xs font-semibold transition-colors",
                  effectiveTab === "verify"
                    ? "bg-primary text-primary-foreground shadow-sm"
                    : "text-foreground/80 hover:bg-black/5 hover:text-foreground dark:hover:bg-white/10",
                )}
              >
                <ShieldCheck className="size-3.5" aria-hidden="true" />
                Duyệt thăng hạng
                {(data?.pendingPromotions.length ?? 0) > 0 && (
                  <span className="rounded-full bg-amber-500 px-1.5 py-0.5 text-[10px] font-bold leading-none text-white">
                    {data!.pendingPromotions.length}
                  </span>
                )}
              </button>
            )}
            {staff && (
              <button
                type="button"
                role="tab"
                aria-selected={effectiveTab === "assets"}
                onClick={() => setTab("assets")}
                className={cn(
                  "inline-flex h-7 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 text-xs font-semibold transition-colors",
                  effectiveTab === "assets"
                    ? "bg-primary text-primary-foreground shadow-sm"
                    : "text-foreground/80 hover:bg-black/5 hover:text-foreground dark:hover:bg-white/10",
                )}
              >
                <Layers className="size-3.5" aria-hidden="true" />
                Kho đồ họa ({SPRITE_COUNT})
              </button>
            )}
          </div>

          <div className="flex w-full shrink-0 items-center justify-end gap-1.5 md:w-auto">
            {/* Compact 1-line student rank & progress pill (popover anchored to sticky HUD below so it never clips) */}
            {viewer && viewerBranch && (
              <button
                type="button"
                data-rank-popover-btn
                aria-expanded={rankOpen}
                aria-haspopup="dialog"
                onClick={() => setRankOpen((v) => !v)}
                className={cn(
                  "inline-flex h-7 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border px-2 text-[11px] font-semibold text-foreground transition-colors",
                  rankOpen
                    ? "border-primary bg-primary/10 text-primary"
                    : "border-border/80 bg-card/85 hover:bg-card",
                )}
              >
                <span
                  className="grid size-4 shrink-0 place-items-center rounded text-white"
                  style={{ backgroundColor: viewerBranch.accent }}
                >
                  <TierIcon name={viewerBranch.icon} className="size-2.5" />
                </span>
                <span className="whitespace-nowrap">B{viewer.currentTier}</span>
                <span className="hidden whitespace-nowrap font-medium text-muted-foreground xl:inline">
                  · {viewer.rankTitle}
                </span>
                {primaryNextReq ? (
                  <>
                    <span className="hidden h-1.5 w-10 overflow-hidden rounded-full bg-muted sm:inline-block">
                      <span
                        className="block h-full rounded-full bg-primary"
                        style={{ width: `${Math.min(100, Math.round((primaryNextReq.current / Math.max(1, primaryNextReq.target)) * 100))}%` }}
                      />
                    </span>
                    <span className="whitespace-nowrap tabular-nums text-[10.5px] text-muted-foreground">
                      {primaryNextReq.current}/{primaryNextReq.target} AC
                    </span>
                  </>
                ) : (
                  <span className="whitespace-nowrap text-[10.5px] text-amber-600 dark:text-amber-400">Đỉnh</span>
                )}
                <ChevronDown className={cn("size-3 shrink-0 text-muted-foreground transition-transform", rankOpen && "rotate-180")} aria-hidden="true" />
              </button>
            )}

            {isTreeTab && (
              <>
                <button
                  type="button"
                  data-tree-perf-toggle
                  aria-pressed={resolvedTreePerf === "eco"}
                  onClick={() => setTreePerfPref(resolvedTreePerf === "eco" ? "rich" : "eco")}
                  title={
                    resolvedTreePerf === "eco"
                      ? "Đang bật chế độ Nhẹ máy (giảm hiệu ứng nền). Bấm để bật Sống động."
                      : "Đang bật chế độ Sống động (mascot tự đi dạo, leo cây & mây trôi). Bấm để chuyển Nhẹ máy cho máy yếu."
                  }
                  className={cn(
                    "hidden h-7 shrink-0 items-center gap-1 whitespace-nowrap rounded-md border px-2 text-[11px] font-medium transition-colors md:inline-flex",
                    resolvedTreePerf === "eco"
                      ? "border-emerald-500/45 bg-emerald-500/15 text-emerald-700 hover:bg-emerald-500/20 dark:text-emerald-300"
                      : "border-border/80 bg-card/85 text-foreground/80 hover:bg-card hover:text-foreground",
                  )}
                >
                  {resolvedTreePerf === "eco" ? (
                    <>
                      <Feather className="size-3" aria-hidden="true" />
                      Nhẹ máy
                    </>
                  ) : (
                    <>
                      <Sparkles className="size-3" aria-hidden="true" />
                      Sống động
                    </>
                  )}
                </button>
                <div className="relative flex-1 sm:w-40 sm:flex-initial md:w-36 xl:w-52">
                  <Search className="pointer-events-none absolute left-2 top-1/2 size-3 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                  <Input
                    aria-label="Tìm bạn trên cây"
                    placeholder="Tìm bạn trên cây..."
                    value={friendSearch}
                    onChange={(e) => setFriendSearch(e.target.value)}
                    className="h-7 rounded-md border-border/80 bg-card/85 pl-6 pr-6 text-[11px] dark:bg-card/90 md:text-[11px]"
                  />
                  {friendSearch && (
                    <button
                      type="button"
                      aria-label="Xóa tìm kiếm"
                      onClick={() => setFriendSearch("")}
                      className="absolute right-1 top-1/2 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                    >
                      <X className="size-3" aria-hidden="true" />
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
        </div>

        {/* Expandable rank & progress popover anchored to the full-width sticky HUD so it never clips off-screen */}
        {viewer && viewerBranch && rankOpen && (
          <div
            role="dialog"
            data-rank-popover
            aria-label="Chi tiết bậc năng lực và mục tiêu kế tiếp"
            className="absolute inset-x-2.5 top-full z-40 mt-1.5 grid max-h-[calc(100dvh-9rem)] gap-3 overflow-y-auto rounded-xl border border-border bg-card p-3.5 text-foreground shadow-2xl md:left-auto md:right-3.5 md:w-[min(calc(100%-1.75rem),560px)] md:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]"
          >
            <div className="min-w-0 space-y-2">
              <div className="flex items-center gap-2.5">
                <span
                  className="grid size-10 shrink-0 place-items-center rounded-xl text-white shadow-sm"
                  style={{ backgroundColor: viewerBranch.accent }}
                >
                  <TierIcon name={viewerBranch.icon} className="size-5" />
                </span>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[10.5px] font-semibold uppercase tracking-wide text-muted-foreground">
                      Bậc {viewer.currentTier} / 8
                    </span>
                    {viewer.isCurrentVerified && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-1.5 py-px text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                        <CheckCircle2 className="size-3" aria-hidden="true" /> Đã xác thực
                      </span>
                    )}
                    {viewer.pendingPromotionTier !== null && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-1.5 py-px text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                        Đủ điều kiện thi B{viewer.pendingPromotionTier}
                      </span>
                    )}
                  </div>
                  <h2 className="truncate text-base font-bold leading-tight text-foreground">{viewer.rankTitle}</h2>
                  <p className="truncate text-[11px] text-muted-foreground">{viewerBranch.benchmark}</p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <span className="inline-flex items-center rounded-full bg-primary/10 px-2 py-0.5 font-semibold tabular-nums text-primary">
                  Hơn {viewer.classPercentile}% CodeClass (#{viewer.classRank}/{data?.totalStudents})
                </span>
                <button
                  type="button"
                  onClick={() => setShowPctInfo((v) => !v)}
                  className="inline-flex items-center gap-1 rounded-full border border-border bg-muted/50 px-2 py-0.5 font-medium tabular-nums text-foreground hover:bg-muted"
                  aria-expanded={showPctInfo}
                >
                  <span>
                    {viewer.worldPercentile !== null
                      ? `Hơn ~${viewer.worldPercentile % 1 === 0 ? viewer.worldPercentile : String(viewer.worldPercentile).replace(".", ",")}% người học code`
                      : "Mốc khởi đầu"}
                  </span>
                  <Info className="size-3 text-muted-foreground" aria-hidden="true" />
                </button>
                <span
                  title="XP chỉ đo độ chăm chỉ (học bài, streak, gacha, quiz), hoàn toàn tách khỏi bậc năng lực."
                  className="inline-flex items-center rounded-full border border-border px-2 py-0.5 text-[10.5px] tabular-nums text-muted-foreground"
                >
                  Chăm chỉ: Lv {viewer.xpLevel} · {viewer.xp.toLocaleString("vi-VN")} XP
                </span>
              </div>

              {viewer.pendingWorldPercentile !== null && (
                <p className="text-[11px] text-amber-700 dark:text-amber-300">
                  Dự kiến sau khi xác thực Bậc {viewer.pendingPromotionTier}: hơn ~{viewer.pendingWorldPercentile}% người học code.
                </p>
              )}

              {showPctInfo && (
                <p className="rounded-lg border border-border bg-muted/40 px-2.5 py-1.5 text-[11px] leading-relaxed text-muted-foreground">
                  <strong>Minh bạch cách đo:</strong> Tỷ lệ <em>CodeClass</em> tính thật 100% từ toàn bộ học viên đang hoạt động.
                  Bậc năng lực <strong>không tính XP hay Gacha</strong> — chỉ dựa trên bài AC duy nhất theo Lộ trình (Bậc 1–4)
                  và xác thực qua phòng thi / giáo viên duyệt (Bậc 5–8). Tỷ lệ <em>người học code thế giới</em> là mốc ước lượng
                  tham khảo theo chuẩn USACO/Codeforces.
                </p>
              )}
            </div>

            <div className="min-w-0 rounded-lg border border-border/80 bg-muted/25 p-2.5">
              {viewer.nextRank ? (
                <>
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <span className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Mục tiêu kế tiếp</span>
                      <div className="truncate text-xs font-semibold text-foreground">
                        Bậc {viewer.nextRank.tier} · {viewer.nextRank.title}
                      </div>
                    </div>
                    <span className="shrink-0 rounded-md bg-amber-500/15 px-1.5 py-0.5 text-[10.5px] font-semibold tabular-nums text-amber-700 dark:text-amber-300">
                      +{viewer.nextRank.rewardTokens}t
                    </span>
                  </div>
                  <ul className="space-y-1.5">
                    {viewer.nextRequirements.map((req) => {
                      const pct = req.target > 0 ? Math.min(100, Math.round((req.current / req.target) * 100)) : 100;
                      return (
                        <li key={req.key} className="space-y-0.5">
                          <div className="flex items-center justify-between gap-2 text-[11px]">
                            <span className="flex min-w-0 items-center gap-1 text-foreground/90">
                              {req.met ? (
                                <CheckCircle2 className="size-3 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                              ) : req.key === "verification" ? (
                                <Lock className="size-3 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                              ) : (
                                <Circle className="size-3 shrink-0 text-muted-foreground/50" aria-hidden="true" />
                              )}
                              <span className="truncate">{req.label}</span>
                            </span>
                            <span className="shrink-0 text-[10.5px] font-medium tabular-nums text-muted-foreground">
                              {req.key === "verification" ? (req.met ? "Đã xong" : "Chưa") : `${req.current}/${req.target}`}
                            </span>
                          </div>
                          {req.key !== "verification" && (
                            <div className="h-1 overflow-hidden rounded-full bg-muted">
                              <div
                                className={cn("h-full rounded-full", req.met ? "bg-emerald-500" : "bg-primary")}
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                  <div className="mt-2 flex justify-end">
                    <Link
                      to={viewer.pendingPromotionTier ? "/exams" : "/checklist"}
                      onClick={() => setRankOpen(false)}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-primary hover:underline"
                    >
                      {viewer.pendingPromotionTier ? "Vào Phòng thi thăng hạng" : "Luyện theo Lộ trình"}
                      <ArrowRight className="size-3" aria-hidden="true" />
                    </Link>
                  </div>
                </>
              ) : (
                <div className="flex h-full items-center gap-2 text-amber-700 dark:text-amber-300">
                  <Trophy className="size-5 shrink-0" aria-hidden="true" />
                  <div>
                    <div className="text-xs font-bold">Đã chinh phục đỉnh cây!</div>
                    <p className="text-[11px] opacity-90">Bạn đang ở bậc cao nhất: HSG Quốc gia.</p>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {toastMsg && (
        <div role="status" className="mx-auto my-2 max-w-6xl px-3.5 md:px-6">
          <div className="rounded-lg border border-primary/30 bg-primary/10 px-3 py-2 text-xs font-medium text-primary">
            {toastMsg}
          </div>
        </div>
      )}

      {/* Loading / Error */}
      {treeQ.isPending && (
        <div role="status" aria-label="Đang tải cây thành tích" className="mx-auto max-w-6xl space-y-3 px-4 py-14">
          <div className="h-[68vh] animate-pulse rounded-xl border border-border bg-muted/35" />
        </div>
      )}

      {treeQ.isError && (
        <div role="alert" className="mx-auto max-w-6xl px-4 py-14">
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-card p-4 text-sm text-muted-foreground">
            <span>Không tải được dữ liệu thành tích.</span>
            <Button type="button" size="xs" variant="outline" onClick={() => void treeQ.refetch()}>Thử lại</Button>
          </div>
        </div>
      )}

      {/* Tab 1: Full-bleed Climbing Tree */}
      {data && effectiveTab === "tree" && (
        <ClimbingTree
          branches={data.branches}
          viewerTier={viewer?.currentTier ?? null}
          viewerAltitude={viewer?.treeAltitude ?? 0}
          viewerPendingTier={viewer?.pendingPromotionTier ?? null}
          viewerMetrics={viewer?.metrics}
          viewerVerifiedTier={viewer?.verifiedTier ?? 0}
          totalStudents={data.totalStudents}
          isStaff={staff}
          searchQuery={friendSearch}
          scrollTrigger={scrollTrigger}
          perfMode={resolvedTreePerf}
          onOpenVerifyStudent={staff ? handleOpenVerifyStudent : undefined}
        />
      )}

      {/* Tabs 2–4: Centered padded content container */}
      {effectiveTab !== "tree" && (
        <div className="mx-auto max-w-6xl px-3.5 py-4 pb-14 md:px-6">

      {/* Tab 2: Badges Cabinet */}
      {data && effectiveTab === "badges" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Lọc huy hiệu">
              {(["all", "unlocked", "locked"] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  aria-pressed={badgeFilter === f}
                  onClick={() => setBadgeFilter(f)}
                  className={cn(
                    "h-7 rounded-md border px-2.5 text-xs font-medium transition-colors",
                    badgeFilter === f
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-card text-muted-foreground hover:bg-muted hover:text-foreground",
                  )}
                >
                  {f === "all" ? "Tất cả" : f === "unlocked" ? "Đã mở" : "Chưa mở"}
                </button>
              ))}
            </div>
            {viewer && (
              <span className="text-xs text-muted-foreground">
                Đã ghim <strong className="text-foreground">{pinnedIds.length}/3</strong> huy hiệu hiển thị trên cây.
              </span>
            )}
          </div>

          {CATEGORY_ORDER.map((cat) => {
            const list = filteredBadges.filter((b) => b.category === cat);
            if (list.length === 0) return null;
            return (
              <section key={cat} className="space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  {CATEGORY_LABELS[cat] || cat}
                </h3>
                <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                  {list.map((badge) => {
                    const tierMeta = TIER_PILL_STYLE[badge.tier] ?? TIER_PILL_STYLE.bronze;
                    const pct = badge.target > 0 ? Math.min(100, Math.round((badge.current / badge.target) * 100)) : 0;
                    return (
                      <div
                        key={badge.id}
                        className={cn(
                          "flex flex-col justify-between gap-2 rounded-xl border bg-card p-3 transition-colors",
                          badge.unlocked ? "border-border" : "border-border/60 opacity-75",
                        )}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex min-w-0 items-center gap-2.5">
                            <span
                              aria-hidden="true"
                              className={cn(
                                "grid size-10 shrink-0 place-items-center rounded-lg text-lg",
                                badge.unlocked ? "bg-primary/10" : "bg-muted grayscale",
                              )}
                            >
                              {badge.icon}
                            </span>
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="truncate text-sm font-semibold text-foreground">{badge.label}</span>
                                <span className={cn("rounded px-1.5 py-0.5 text-[10px] font-semibold leading-none", tierMeta.cls)}>
                                  {tierMeta.label}
                                </span>
                              </div>
                              <p className="mt-0.5 text-xs text-muted-foreground">{badge.description}</p>
                            </div>
                          </div>
                          {viewer && badge.unlocked && (
                            <button
                              type="button"
                              aria-label={badge.pinned ? `Bỏ ghim ${badge.label}` : `Ghim ${badge.label}`}
                              title={badge.pinned ? "Bỏ ghim" : "Ghim lên thẻ cây (tối đa 3)"}
                              onClick={() => togglePin(badge)}
                              disabled={pinMut.isPending}
                              className={cn(
                                "shrink-0 rounded-md p-1.5 transition-colors",
                                badge.pinned
                                  ? "bg-primary/15 text-primary hover:bg-primary/20"
                                  : "text-muted-foreground hover:bg-muted hover:text-foreground",
                              )}
                            >
                              {badge.pinned ? <PinOff className="size-3.5" /> : <Pin className="size-3.5" />}
                            </button>
                          )}
                        </div>
                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-[11px] tabular-nums">
                            <span className={badge.unlocked ? "font-semibold text-emerald-600 dark:text-emerald-400" : "text-muted-foreground"}>
                              {badge.unlocked ? "Đã mở khóa" : "Chưa mở"}
                            </span>
                            <span className="text-muted-foreground">
                              {Math.min(badge.current, badge.target)}/{badge.target} {badge.unit}
                            </span>
                          </div>
                          <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                            <div
                              className={cn("h-full rounded-full", badge.unlocked ? "bg-emerald-500" : "bg-primary/70")}
                              style={{ width: `${badge.unlocked ? 100 : pct}%` }}
                            />
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })}

          {filteredBadges.length === 0 && (
            <p className="rounded-xl border border-border bg-card py-8 text-center text-sm text-muted-foreground">
              Không có huy hiệu nào trong mục này.
            </p>
          )}
        </div>
      )}

      {/* Tab 3: Teacher Verification */}
      {data && staff && effectiveTab === "verify" && (
        <div className="space-y-4">
          <div className="rounded-xl border border-border bg-muted/25 px-3.5 py-2.5 text-xs text-muted-foreground">
            <strong className="text-foreground">Cổng chống spam & chống copy AI:</strong> Tự luyện ở nhà tối đa mở khóa <strong>Bậc 4 (Đội tuyển Trường)</strong>.
            Để lên <strong>Bậc 5–8</strong>, học sinh cần vượt <strong>Phòng thi</strong> có gắn <em>Kỳ thi thăng hạng</em> (đạt ≥ 60%, đã chấm)
            hoặc được giáo viên xác thực trực tiếp bên dưới.
          </div>

          {data.pendingPromotions.length > 0 && (
            <section className="space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-amber-700 dark:text-amber-300">
                Đủ điều kiện chờ xác thực ({data.pendingPromotions.length})
              </h3>
              <div className="divide-y divide-border rounded-xl border border-amber-500/35 bg-card">
                {data.pendingPromotions.map((c) => {
                  const target = c.pendingPromotionTier!;
                  const draft = getDraft(c);
                  return (
                    <div key={c.userId} className="flex flex-wrap items-center justify-between gap-2.5 p-3">
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-foreground">
                          {c.realName || c.displayName}
                          {c.realName && c.realName !== c.displayName && (
                            <span className="ml-1.5 text-xs font-normal text-muted-foreground">({c.displayName})</span>
                          )}
                        </div>
                        <div className="text-xs tabular-nums text-muted-foreground">
                          Hiện tại: Bậc {c.currentTier} → Đủ AC cho <strong className="text-amber-700 dark:text-amber-300">Bậc {target}</strong>
                          {" · "}AC: {c.metrics.totalAc} (T1:{c.metrics.tier1Ac} T2:{c.metrics.tier2Ac} T3:{c.metrics.tier3Ac} T4:{c.metrics.tier4Ac} Khó:{c.metrics.hardAc})
                          {c.gradedExams > 0 && ` · Thi: ${c.gradedExams} (cao nhất ${c.bestExamPct ?? 0}%)`}
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <Input
                          aria-label={`Ghi chú duyệt ${c.displayName}`}
                          placeholder="Ghi chú (VD: Đạt 8/10 kỳ thi T12)"
                          value={draft.note}
                          onChange={(e) => setVerifyDrafts((prev) => ({ ...prev, [c.userId]: { ...draft, note: e.target.value } }))}
                          className="h-8 w-52 rounded-md text-xs md:text-xs"
                        />
                        <Button
                          type="button"
                          size="sm"
                          disabled={verifyMut.isPending}
                          onClick={() => verifyMut.mutate({ studentId: c.userId, targetTier: target, note: draft.note })}
                          className="h-8 text-xs"
                        >
                          Duyệt lên Bậc {target}
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          <section className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Tất cả học sinh ({filteredVerifyList.length})
              </h3>
              <div className="relative w-full sm:w-64">
                <Search className="pointer-events-none absolute left-2 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                <Input
                  aria-label="Tìm học sinh để duyệt bậc"
                  placeholder="Tìm theo tên hoặc biệt danh..."
                  value={verifySearch}
                  onChange={(e) => setVerifySearch(e.target.value)}
                  className="h-8 rounded-md pl-7 pr-7 text-xs md:text-xs"
                />
                {verifySearch && (
                  <button
                    type="button"
                    aria-label="Xóa từ khóa"
                    onClick={() => setVerifySearch("")}
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                  >
                    <X className="size-3" aria-hidden="true" />
                  </button>
                )}
              </div>
            </div>

            <div className="overflow-x-auto rounded-xl border border-border bg-card lg:overflow-visible">
              <table className="w-full min-w-[720px] border-collapse text-left text-xs">
                <thead className="border-b border-border bg-muted/40 text-[11px] text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2 font-semibold">Học sinh</th>
                    <th className="px-3 py-2 font-semibold">Bậc / Đủ AC</th>
                    <th className="px-3 py-2 font-semibold">AC theo tầng</th>
                    <th className="px-3 py-2 font-semibold">Bằng chứng</th>
                    <th className="px-3 py-2 font-semibold">Xác thực bậc (5–8)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/70">
                  {filteredVerifyList.map((c) => {
                    const draft = getDraft(c);
                    return (
                      <tr key={c.userId} className="hover:bg-muted/25">
                        <td className="px-3 py-2">
                          <Link to={`/students/${c.userId}`} className="font-semibold text-foreground hover:text-primary">
                            {c.realName || c.displayName}
                          </Link>
                          {c.realName && c.realName !== c.displayName && (
                            <div className="text-[11px] text-muted-foreground">{c.displayName}</div>
                          )}
                        </td>
                        <td className="px-3 py-2 tabular-nums">
                          <div className="font-semibold text-foreground">Bậc {c.currentTier} · {c.rankTitle}</div>
                          <div className="text-[11px] text-muted-foreground">
                            Đủ AC: Bậc {c.eligibleTier}
                            {c.verifiedTier >= 5 && ` · Đã duyệt: B${c.verifiedTier}`}
                          </div>
                        </td>
                        <td className="px-3 py-2 tabular-nums text-muted-foreground">
                          <strong className="text-foreground">{c.metrics.totalAc}</strong>
                          <span className="ml-1.5 text-[11px]">
                            (T1:{c.metrics.tier1Ac} · T2:{c.metrics.tier2Ac} · T3:{c.metrics.tier3Ac} · T4:{c.metrics.tier4Ac})
                          </span>
                        </td>
                        <td className="px-3 py-2 tabular-nums text-muted-foreground">
                          <div>Thi: {c.gradedExams}{c.bestExamPct !== null ? ` (max ${c.bestExamPct}%)` : ""}</div>
                          <div className="text-[11px]">Kỹ năng ≥80%: {c.masteredSkills}</div>
                        </td>
                        <td className="px-3 py-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <CompactSelect
                              ariaLabel={`Chọn bậc xác thực cho ${c.displayName}`}
                              value={draft.tier}
                              onChange={(val) => setVerifyDrafts((prev) => ({ ...prev, [c.userId]: { ...draft, tier: val } }))}
                              options={VERIFY_TIER_OPTIONS}
                              active={draft.tier !== "0"}
                              align="right"
                            />
                            <Input
                              aria-label={`Ghi chú xác thực ${c.displayName}`}
                              placeholder="Ghi chú..."
                              value={draft.note}
                              onChange={(e) => setVerifyDrafts((prev) => ({ ...prev, [c.userId]: { ...draft, note: e.target.value } }))}
                              className="h-8 w-36 rounded-md text-xs md:text-xs"
                            />
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={verifyMut.isPending}
                              onClick={() => verifyMut.mutate({ studentId: c.userId, targetTier: Number(draft.tier), note: draft.note })}
                              className="h-8 px-2.5 text-xs"
                            >
                              Lưu
                            </Button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {filteredVerifyList.length === 0 && (
                    <tr>
                      <td colSpan={5} className="px-3 py-6 text-center text-muted-foreground">
                        Không tìm thấy học sinh phù hợp.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

          {/* Tab 4: Staff-only Modular Sprite Gallery */}
          {staff && effectiveTab === "assets" && <SpriteGalleryTab />}
        </div>
      )}
    </div>
  );
}
