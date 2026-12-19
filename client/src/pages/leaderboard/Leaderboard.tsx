import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { useAuthContext } from "../../contexts/AuthContext";
import { useMascot } from "../../contexts/MascotContext";
import { TopbarActions, TopbarMeta } from "../../contexts/TopbarSlotContext";
import { hasRole, isStaff } from "../../lib/roles";
import { cn } from "../../lib/utils";
import { useToast } from "../../hooks/useToast";
import { usePersistedState } from "../../hooks/usePersistedState";
import { Button, buttonVariants } from "../../components/ui/button";
import { Card } from "../../components/ui/card";
import { Input } from "../../components/ui/input";
import { Skeleton } from "../../components/ui/skeleton";
import { UserAvatar } from "../../components/mascot/UserAvatar";
import { normalizeMascotId } from "../../lib/mascot/catalog";
import { MASCOT_CHEER_PRESETS } from "../../lib/mascot/extras";
import api from "../../lib/api";
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  Coins,
  Crosshair,
  Crown,
  Flame,
  Medal,
  RefreshCw,
  Search,
  Send,
  Settings2,
  TreeDeciduous,
  Target,
  Trophy,
  Users,
  Wallet,
  X,
  type LucideIcon,
} from "lucide-react";

type BoardTab = "xp" | "tokens" | "streak";
type XpPeriod = "today" | "week" | "month" | "all";

interface MascotBadgeInfo {
  title: string;
  daysTogether: number;
  acTogether: number;
  affectionLevel: number;
}

interface XpEntry {
  userId: string;
  fullName: string;
  realName?: string;
  avatarUrl: string | null;
  selectedMascot?: string;
  selectedFrame?: string;
  selectedFrameRim?: string;
  selectedFrameMood?: string;
  mascotBadge?: MascotBadgeInfo | null;
  online?: boolean;
  xp: number;
  rank: number;
  problemCount: number;
  lessonCount?: number;
  streak: number;
  level: number;
  league: string;
  leagueEmoji: string;
  levelTitle?: string;
  levelProgress?: number;
  rankChange: number | null;
  rival?: {
    userId: string;
    fullName: string;
    xp: number;
    xpDiff: number;
    rank: number;
  } | null;
  badges?: { id: string; name: string; icon: string | null }[];
}

interface SimpleEntry {
  userId: string;
  fullName: string;
  avatarUrl: string | null;
  selectedMascot?: string;
  selectedFrame?: string;
  selectedFrameRim?: string;
  selectedFrameMood?: string;
  mascotBadge?: MascotBadgeInfo | null;
  online?: boolean;
  value: number;
  rank: number;
  reward: number;
}

interface UnifiedEntry {
  userId: string;
  fullName: string;
  realName?: string;
  avatarUrl: string | null;
  selectedMascot?: string;
  selectedFrame?: string;
  selectedFrameRim?: string;
  selectedFrameMood?: string;
  mascotBadge?: MascotBadgeInfo | null;
  online?: boolean;
  rank: number;
  score: number;
  problemCount?: number;
  lessonCount?: number;
  streak?: number;
  level?: number;
  levelTitle?: string;
  levelProgress?: number;
  rankChange?: number | null;
  rival?: XpEntry["rival"];
  reward?: number;
}

interface LbRewardsConfig {
  dailyTop3: number[];
  weeklyTop3: number[];
}

const DAILY_TOP10_REWARDS = Array.from({ length: 10 }, (_, i) => (11 - (i + 1)) * 2);
const DEFAULT_VISIBLE = 15;

const PERIOD_OPTIONS: { key: XpPeriod; label: string }[] = [
  { key: "today", label: "Hôm nay" },
  { key: "week", label: "Tuần này" },
  { key: "month", label: "Tháng này" },
  { key: "all", label: "Tất cả" },
];

const TAB_OPTIONS: { key: BoardTab; label: string; icon: LucideIcon }[] = [
  { key: "xp", label: "XP", icon: Trophy },
  { key: "tokens", label: "Top Tokens", icon: Coins },
  { key: "streak", label: "Top Chuỗi", icon: Flame },
];

function unitLabel(tab: BoardTab, short = false) {
  if (tab === "tokens") return short ? "T" : "tokens";
  if (tab === "streak") return "ngày";
  return "XP";
}

function RankBadge({ rank, size = "sm" }: { rank: number; size?: "sm" | "md" }) {
  const dim = size === "md" ? "h-7 min-w-7 px-1.5 text-xs" : "h-6 min-w-6 px-1 text-[11px]";
  if (rank === 1) {
    return (
      <span
        className={cn(
          "inline-flex items-center justify-center gap-0.5 rounded-full bg-amber-500/15 font-semibold tabular-nums text-amber-700 ring-1 ring-inset ring-amber-500/35 dark:text-amber-300",
          dim,
        )}
      >
        <Crown className={size === "md" ? "h-3.5 w-3.5 text-amber-500" : "h-3 w-3 text-amber-500"} />1
      </span>
    );
  }
  if (rank === 2) {
    return (
      <span
        className={cn(
          "inline-flex items-center justify-center gap-0.5 rounded-full bg-muted font-semibold tabular-nums text-foreground ring-1 ring-inset ring-border",
          dim,
        )}
      >
        <Medal className={size === "md" ? "h-3.5 w-3.5 text-muted-foreground" : "h-3 w-3 text-muted-foreground"} />2
      </span>
    );
  }
  if (rank === 3) {
    return (
      <span
        className={cn(
          "inline-flex items-center justify-center gap-0.5 rounded-full bg-orange-500/15 font-semibold tabular-nums text-orange-700 ring-1 ring-inset ring-orange-500/30 dark:text-orange-300",
          dim,
        )}
      >
        <Medal className={size === "md" ? "h-3.5 w-3.5 text-orange-500" : "h-3 w-3 text-orange-500"} />3
      </span>
    );
  }
  return <span className="text-xs font-medium tabular-nums text-muted-foreground">{rank}</span>;
}

function RankDelta({ change }: { change?: number | null }) {
  if (!change) return null;
  if (change > 0) {
    return (
      <span
        className="inline-flex items-center text-[10px] font-semibold tabular-nums text-emerald-600 dark:text-emerald-400"
        title={`Tăng ${change} hạng so với hôm qua`}
      >
        <ArrowUp className="h-2.5 w-2.5" />
        {change}
      </span>
    );
  }
  return (
    <span
      className="inline-flex items-center text-[10px] font-semibold tabular-nums text-rose-600 dark:text-rose-400"
      title={`Giảm ${Math.abs(change)} hạng so với hôm qua`}
    >
      <ArrowDown className="h-2.5 w-2.5" />
      {Math.abs(change)}
    </span>
  );
}

function PodiumCard({
  entry,
  place,
  tab,
  period,
  isMe,
  canOpen,
}: {
  entry: UnifiedEntry;
  place: 1 | 2 | 3;
  tab: BoardTab;
  period: XpPeriod;
  isMe: boolean;
  canOpen: boolean;
}) {
  const isFirst = place === 1;
  const topAccent =
    place === 1
      ? "border-t-2 border-t-amber-500"
      : place === 2
      ? "border-t-2 border-t-muted-foreground/50"
      : "border-t-2 border-t-orange-500/75";

  const orderClass = place === 1 ? "sm:order-2" : place === 2 ? "sm:order-1" : "sm:order-3";

  const inner = (
    <div
      className={cn(
        "relative flex h-full flex-col items-center rounded-xl border border-border bg-card px-4 py-4 text-center shadow-card transition-colors",
        topAccent,
        isFirst && "bg-card shadow-sm ring-1 ring-inset ring-amber-500/15 sm:pb-6 sm:pt-7",
        isMe && "ring-1 ring-inset ring-primary/40",
        canOpen && "hover:border-muted-foreground/40 hover:bg-muted/20",
      )}
    >
      <div className="absolute left-3 top-3 flex items-center gap-1">
        <RankBadge rank={place} size={isFirst ? "md" : "sm"} />
        {tab === "xp" && period === "all" && <RankDelta change={entry.rankChange} />}
      </div>

      {isMe && (
        <span className="absolute right-3 top-3 rounded-full bg-primary/10 px-1.5 py-px text-[10px] font-semibold text-primary">
          Bạn
        </span>
      )}

      <div className={cn("mb-2.5 mt-4 flex items-center justify-center overflow-visible", isFirst ? "p-2.5" : "p-2")}>
        <UserAvatar
          name={entry.fullName}
          avatarUrl={entry.avatarUrl}
          mascotId={entry.selectedMascot}
          frameId={entry.selectedFrame}
          frameRim={entry.selectedFrameRim}
          frameMood={entry.selectedFrameMood}
          size={isFirst ? 68 : 56}
        />
      </div>

      <h3
        className={cn(
          "max-w-full truncate font-semibold tracking-tight text-foreground",
          isFirst ? "text-[15px]" : "text-sm",
          isMe && "text-primary",
        )}
      >
        {entry.fullName}
      </h3>
      {entry.realName && entry.realName !== entry.fullName && (
        <p className="max-w-full truncate text-[11px] text-muted-foreground">{entry.realName}</p>
      )}

      <p className="mt-1.5 inline-flex items-baseline gap-1 tabular-nums">
        <span
          className={cn(
            "font-semibold tracking-tight",
            isFirst ? "text-xl" : "text-lg",
            tab === "streak"
              ? "text-orange-600 dark:text-orange-400"
              : tab === "tokens"
              ? "text-amber-700 dark:text-amber-400"
              : "text-foreground",
          )}
        >
          {entry.score.toLocaleString("vi-VN")}
        </span>
        <span className="text-[11px] font-medium text-muted-foreground">{unitLabel(tab)}</span>
      </p>

      <div className="mt-2.5 flex flex-wrap items-center justify-center gap-1.5">
        {tab === "xp" ? (
          <>
            <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium tabular-nums text-muted-foreground">
              <CheckCircle2 className="h-3 w-3" />
              {entry.problemCount ?? 0} bài
            </span>
            {period === "all" && (entry.streak ?? 0) > 0 && (
              <span className="inline-flex items-center gap-0.5 rounded-full bg-orange-500/10 px-2 py-0.5 text-[11px] font-medium tabular-nums text-orange-700 dark:text-orange-400">
                <Flame className="h-3 w-3 fill-orange-500 text-orange-500" />
                {entry.streak}
              </span>
            )}
            <span className="inline-flex items-center rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium tabular-nums text-muted-foreground">
              Lv{entry.level ?? 1}
            </span>
          </>
        ) : (entry.reward ?? 0) > 0 ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/10 px-2.5 py-0.5 text-[11px] font-medium tabular-nums text-amber-700 dark:text-amber-400">
            <Coins className="h-3 w-3 text-amber-500" />+{entry.reward}T / ngày
          </span>
        ) : null}
      </div>
    </div>
  );

  if (canOpen) {
    return (
      <Link to={`/students/${entry.userId}`} className={cn("block min-w-0", orderClass)} title={`Xem hồ sơ ${entry.fullName}`}>
        {inner}
      </Link>
    );
  }
  return <div className={cn("min-w-0", orderClass)}>{inner}</div>;
}

export default function Leaderboard() {
  const { user } = useAuthContext();
  const { registerPeers, setAffection } = useMascot();
  const toast = useToast();

  const staff = isStaff(user?.role);
  const canConfigure = hasRole(user?.role, "admin", "teacher");
  const canCheer = Boolean(normalizeMascotId(user?.selectedMascot));

  const [tab, setTab] = usePersistedState<BoardTab>("leaderboard:tab", "xp");
  const [period, setPeriod] = usePersistedState<XpPeriod>("leaderboard:period", "all");
  const [search, setSearch] = useState("");
  const [showAll, setShowAll] = useState(false);
  const [highlightedId, setHighlightedId] = useState<string | null>(null);
  const highlightTimerRef = useRef<number | null>(null);
  const [cheerTarget, setCheerTarget] = useState<{ userId: string; fullName: string; top: number; left: number } | null>(null);
  const [cheerSending, setCheerSending] = useState(false);
  const [cheerCooldowns, setCheerCooldowns] = useState<Record<string, number>>({});
  const [cheerNow, setCheerNow] = useState(() => Date.now());
  useEffect(() => {
    const activeUntil = Object.values(cheerCooldowns).filter((ts) => ts > Date.now());
    if (activeUntil.length === 0) return;
    const nextExpiry = Math.min(...activeUntil);
    const delay = Math.max(250, Math.min(5000, nextExpiry - Date.now() + 100));
    const t = window.setTimeout(() => setCheerNow(Date.now()), delay);
    return () => window.clearTimeout(t);
  }, [cheerCooldowns, cheerNow]);
  const cheerPopRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!cheerTarget) return;
    const onDown = (e: MouseEvent) => {
      if (cheerPopRef.current && !cheerPopRef.current.contains(e.target as Node)) {
        setCheerTarget(null);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setCheerTarget(null);
    };
    const onClose = () => setCheerTarget(null);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    window.addEventListener("scroll", onClose, true);
    window.addEventListener("resize", onClose);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", onClose, true);
      window.removeEventListener("resize", onClose);
    };
  }, [cheerTarget]);

  const handleSendCheer = async (presetId: string) => {
    if (!cheerTarget || cheerSending) return;
    const target = cheerTarget;
    setCheerSending(true);
    try {
      const res = await api.post<{
        deliveredOnline?: boolean;
        targetName?: string;
        affection?: number;
      }>("/mascot-ai/cheer", { targetUserId: target.userId, presetId });
      setCheerCooldowns((prev) => ({ ...prev, [target.userId]: Date.now() + 60_000 }));
      if (typeof res.data?.affection === "number") setAffection(res.data.affection);
      const name = res.data?.targetName || target.fullName;
      if (res.data?.deliveredOnline) {
        toast.success({ title: `Mochi đang bay sang cổ vũ ${name}!` });
      } else {
        toast.info({ title: `Đã gửi lời chúc tới ${name} (bạn ấy đang offline).` });
      }
    } catch (err: any) {
      toast.error({ title: err.response?.data?.error || "Không thể gửi Mochi lúc này." });
    } finally {
      setCheerSending(false);
      setCheerTarget(null);
    }
  };

  // Auto-claim daily top 10 rewards for tokens & streak (idempotent on server)
  useEffect(() => {
    let cancelled = false;
    api
      .post("/leaderboard/claim-rewards")
      .then((r) => {
        if (cancelled) return;
        const rewards = Array.isArray(r.data?.rewards) ? r.data.rewards : [];
        if (rewards.length > 0) {
          const msgs = rewards.map(
            (rw: any) => `+${rw.amount} tokens (Top ${rw.rank} ${rw.type === "tokens" ? "Tokens" : "Chuỗi"})`,
          );
          toast.success({ title: "Thưởng bảng xếp hạng!", message: msgs.join(" · ") });
          api
            .get("/tokens/balance")
            .then((bal) => {
              const next = Number(bal.data?.balance);
              if (Number.isFinite(next)) {
                window.dispatchEvent(new CustomEvent<number>("codeclass:token-balance", { detail: next }));
              }
            })
            .catch(() => {});
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const xpQuery = useQuery<{ leaderboard: XpEntry[] }>({
    queryKey: ["leaderboard_xp", period],
    queryFn: () => api.get("/leaderboard", { params: { period } }).then((r) => r.data),
    enabled: tab === "xp",
  });

  const simpleQuery = useQuery<{ leaderboard: SimpleEntry[] }>({
    queryKey: ["leaderboard_simple", tab],
    queryFn: () => api.get("/leaderboard", { params: { type: tab } }).then((r) => r.data),
    enabled: tab === "tokens" || tab === "streak",
  });

  const lbRewardsQuery = useQuery<LbRewardsConfig>({
    queryKey: ["settings_leaderboard_rewards"],
    queryFn: () => api.get("/settings/leaderboard-rewards").then((r) => r.data),
    enabled: canConfigure && tab === "xp",
    staleTime: 60 * 1000,
  });

  const activeQuery = tab === "xp" ? xpQuery : simpleQuery;

  const entries: UnifiedEntry[] = useMemo(() => {
    if (tab === "xp") {
      return (xpQuery.data?.leaderboard ?? []).map((e) => ({
        userId: e.userId,
        fullName: e.fullName,
        realName: e.realName,
        avatarUrl: e.avatarUrl,
        selectedMascot: e.selectedMascot,
        selectedFrame: e.selectedFrame,
        selectedFrameRim: e.selectedFrameRim,
        selectedFrameMood: e.selectedFrameMood,
        mascotBadge: e.mascotBadge ?? null,
        online: Boolean(e.online),
        rank: e.rank,
        score: e.xp,
        problemCount: e.problemCount,
        lessonCount: e.lessonCount,
        streak: e.streak,
        level: e.level,
        levelTitle: e.levelTitle,
        levelProgress: e.levelProgress,
        rankChange: e.rankChange,
        rival: e.rival,
      }));
    }
    return (simpleQuery.data?.leaderboard ?? []).map((e) => ({
      userId: e.userId,
      fullName: e.fullName,
      avatarUrl: e.avatarUrl,
      selectedMascot: e.selectedMascot,
      selectedFrame: e.selectedFrame,
      selectedFrameRim: e.selectedFrameRim,
      selectedFrameMood: e.selectedFrameMood,
      mascotBadge: e.mascotBadge ?? null,
      online: Boolean(e.online),
      rank: e.rank,
      score: e.value,
      reward: e.reward,
    }));
  }, [simpleQuery.data?.leaderboard, tab, xpQuery.data?.leaderboard]);

  // Register classmate mascots on all 3 tabs so the user's mascot can interact with them
  useEffect(() => {
    const peers = entries
      .filter((e) => e.userId !== user?.id && Boolean(e.selectedMascot))
      .slice(0, 12)
      .map((e) => ({ id: e.userId, skin: e.selectedMascot!, name: e.fullName }));
    registerPeers("leaderboard", peers);
    return () => registerPeers("leaderboard", []);
  }, [entries, registerPeers, user?.id]);

  // Reset expand toggle when switching board or period
  useEffect(() => {
    setShowAll(false);
  }, [tab, period]);

  useEffect(() => {
    return () => {
      if (highlightTimerRef.current) window.clearTimeout(highlightTimerRef.current);
    };
  }, []);

  const trimmedQuery = search.trim().toLowerCase();
  const filtered = useMemo(() => {
    if (!trimmedQuery) return entries;
    return entries.filter(
      (e) =>
        e.fullName.toLowerCase().includes(trimmedQuery) ||
        (e.realName?.toLowerCase().includes(trimmedQuery) ?? false),
    );
  }, [entries, trimmedQuery]);

  const topScore = entries[0]?.score ?? 0;
  const top3 = !trimmedQuery && entries.length >= 3 ? entries.slice(0, 3) : [];
  const visibleRows = trimmedQuery || showAll ? filtered : filtered.slice(0, DEFAULT_VISIBLE);
  const myIndex = useMemo(() => entries.findIndex((e) => e.userId === user?.id), [entries, user?.id]);
  const myEntry = myIndex >= 0 ? entries[myIndex] : null;
  const nextAbove = myIndex > 0 ? entries[myIndex - 1] : null;

  const canOpenProfile = useCallback(
    (userId: string) => staff || userId === user?.id,
    [staff, user?.id],
  );

  const jumpToMe = useCallback(() => {
    if (!myEntry) return;
    if (trimmedQuery) setSearch("");
    if (myIndex >= DEFAULT_VISIBLE && !showAll) setShowAll(true);
    const id = myEntry.userId;
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        const el = document.getElementById(`lb-row-${id}`);
        el?.scrollIntoView({ behavior: "smooth", block: "center" });
        setHighlightedId(id);
        if (highlightTimerRef.current) window.clearTimeout(highlightTimerRef.current);
        highlightTimerRef.current = window.setTimeout(() => setHighlightedId(null), 1800);
      });
    });
  }, [myEntry, myIndex, showAll, trimmedQuery]);

  const boardSummary = useMemo(() => {
    const totalStudents = entries.length;
    const totalProblems = entries.reduce((s, e) => s + (e.problemCount ?? 0), 0);
    const avgScore = totalStudents > 0 ? Math.round(entries.reduce((s, e) => s + e.score, 0) / totalStudents) : 0;
    return { totalStudents, totalProblems, avgScore, leader: entries[0] ?? null };
  }, [entries]);

  const periodLabel = PERIOD_OPTIONS.find((p) => p.key === period)?.label ?? "Tất cả";
  const showStreakCol = tab === "xp" && period === "all";

  return (
    <div className="mx-auto max-w-[1440px] space-y-4">
      <TopbarMeta>
        <span className="inline-flex items-center gap-2 whitespace-nowrap text-xs tabular-nums text-muted-foreground">
          <span>
            <strong className="font-semibold text-foreground">{entries.length}</strong> học viên
          </span>
          {myEntry ? (
            <>
              <span className="opacity-35">·</span>
              <span className="font-medium text-foreground">
                Hạng <strong className="text-primary">#{myEntry.rank}</strong> · {myEntry.score.toLocaleString("vi-VN")}{" "}
                {unitLabel(tab, true)}
              </span>
            </>
          ) : boardSummary.leader ? (
            <>
              <span className="opacity-35">·</span>
              <span className="max-w-[200px] truncate">
                Dẫn đầu: <strong className="font-semibold text-foreground">{boardSummary.leader.fullName}</strong>
              </span>
            </>
          ) : null}
        </span>
      </TopbarMeta>

      <TopbarActions className="justify-between sm:justify-end">
        {myEntry && (
          <Button size="sm" variant="outline" onClick={jumpToMe} className="h-8 gap-1.5 rounded-md px-2.5 text-xs">
            <Crosshair className="h-3.5 w-3.5" />
            Vị trí của tôi (#{myEntry.rank})
          </Button>
        )}
        <Link
          to="/achievements"
          className={cn(buttonVariants({ variant: "outline", size: "sm" }), "h-8 gap-1.5 rounded-md px-2.5 text-xs")}
        >
          <TreeDeciduous className="h-3.5 w-3.5" />
          Cây thành tích
        </Link>
        <Link
          to="/tokens"
          className={cn(buttonVariants({ variant: "outline", size: "sm" }), "h-8 gap-1.5 rounded-md px-2.5 text-xs")}
        >
          <Wallet className="h-3.5 w-3.5" />
          Ví & Hộp quà
        </Link>
        {canConfigure && (
          <Link
            to="/gamification-settings"
            className={cn(buttonVariants({ variant: "outline", size: "sm" }), "h-8 gap-1.5 rounded-md px-2.5 text-xs")}
          >
            <Settings2 className="h-3.5 w-3.5" />
            Cấu hình thưởng
          </Link>
        )}
      </TopbarActions>

      {/* Single-line underline tab bar + inline search & period control */}
      <div className="flex flex-col gap-2.5 border-b border-border lg:flex-row lg:items-center lg:justify-between">
        <nav className="-mb-px flex items-center gap-1 overflow-x-auto no-scrollbar" aria-label="Loại bảng xếp hạng">
          {TAB_OPTIONS.map(({ key, label, icon: Icon }) => {
            const active = tab === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => setTab(key)}
                className={cn(
                  "inline-flex shrink-0 items-center gap-1.5 border-b-2 px-3 py-2.5 text-xs font-medium transition-colors focus:outline-none focus-visible:rounded-t-md focus-visible:ring-2 focus-visible:ring-ring/40 sm:text-[13px]",
                  active
                    ? "border-primary text-foreground"
                    : "border-transparent text-muted-foreground hover:border-border hover:text-foreground",
                )}
              >
                <Icon className={cn("h-4 w-4", active ? "text-primary" : "text-muted-foreground/80")} />
                <span>{label}</span>
              </button>
            );
          })}
        </nav>

        <div className="flex flex-wrap items-center gap-2 pb-2 lg:pb-1.5">
          {tab === "xp" && (
            <div className="inline-flex h-8 items-center rounded-lg border border-border bg-muted/40 p-0.5">
              {PERIOD_OPTIONS.map((p) => (
                <button
                  key={p.key}
                  type="button"
                  onClick={() => setPeriod(p.key)}
                  className={cn(
                    "h-7 rounded-md px-2.5 text-xs font-medium transition-colors",
                    period === p.key
                      ? "bg-card text-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {p.label}
                </button>
              ))}
            </div>
          )}

          <div className="relative min-w-[180px] flex-1 sm:w-52 sm:flex-none">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm học viên..."
              className="h-8 pl-8 pr-7 text-xs"
              aria-label="Tìm học viên trên bảng xếp hạng"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch("")}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                aria-label="Xóa tìm kiếm"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Main 2-column content */}
      <div className="grid items-start gap-4 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-8 xl:col-span-9">
          {activeQuery.isLoading ? (
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <Skeleton className="h-44 rounded-xl" />
                <Skeleton className="h-48 rounded-xl" />
                <Skeleton className="h-44 rounded-xl" />
              </div>
              <Card className="space-y-2 p-4">
                {[0, 1, 2, 3, 4, 5].map((i) => (
                  <Skeleton key={i} className="h-12 w-full rounded-lg" />
                ))}
              </Card>
            </div>
          ) : activeQuery.isError ? (
            <Card className="items-center justify-center gap-2.5 p-12 text-center">
              <Trophy className="h-7 w-7 text-muted-foreground/45" />
              <p className="text-sm font-medium text-foreground">Không tải được bảng xếp hạng</p>
              <p className="text-xs text-muted-foreground">Vui lòng kiểm tra kết nối và thử lại.</p>
              <Button size="sm" variant="outline" onClick={() => void activeQuery.refetch()} className="mt-1 h-8 gap-1.5 text-xs">
                <RefreshCw className="h-3.5 w-3.5" /> Thử lại
              </Button>
            </Card>
          ) : entries.length === 0 ? (
            <Card className="items-center justify-center gap-2 p-12 text-center">
              <Trophy className="h-7 w-7 text-muted-foreground/45" />
              <p className="text-sm font-medium text-foreground">Chưa có dữ liệu xếp hạng</p>
              <p className="text-xs text-muted-foreground">
                {tab === "streak"
                  ? "Hiện chưa có học viên nào có chuỗi ngày học lớn hơn 0."
                  : "Bảng xếp hạng sẽ cập nhật ngay khi học viên bắt đầu học và làm bài."}
              </p>
            </Card>
          ) : (
            <>
              {top3.length === 3 && (
                <div className="grid grid-cols-1 gap-3 pt-1 sm:grid-cols-3 sm:items-end">
                  <PodiumCard
                    entry={top3[0]}
                    place={1}
                    tab={tab}
                    period={period}
                    isMe={top3[0].userId === user?.id}
                    canOpen={canOpenProfile(top3[0].userId)}
                  />
                  <PodiumCard
                    entry={top3[1]}
                    place={2}
                    tab={tab}
                    period={period}
                    isMe={top3[1].userId === user?.id}
                    canOpen={canOpenProfile(top3[1].userId)}
                  />
                  <PodiumCard
                    entry={top3[2]}
                    place={3}
                    tab={tab}
                    period={period}
                    isMe={top3[2].userId === user?.id}
                    canOpen={canOpenProfile(top3[2].userId)}
                  />
                </div>
              )}

              <Card className="p-0">
                {filtered.length === 0 ? (
                  <div className="flex flex-col items-center gap-2 px-6 py-10 text-center">
                    <Search className="h-6 w-6 text-muted-foreground/45" />
                    <p className="text-sm font-medium text-foreground">Không tìm thấy học viên “{search.trim()}”</p>
                    <Button size="sm" variant="outline" onClick={() => setSearch("")} className="h-7 gap-1 text-xs">
                      <X className="h-3 w-3" /> Xóa tìm kiếm
                    </Button>
                  </div>
                ) : (
                  <>
                    <div className="overflow-x-auto">
                      <table className="w-full table-fixed text-left">
                        <thead>
                          <tr className="border-b border-border bg-muted/35 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                            <th className="w-12 px-2 py-2.5 text-center sm:w-16 sm:px-3">#</th>
                            <th className="px-2 py-2.5 sm:px-3">Học viên</th>
                            {tab === "xp" ? (
                              <>
                                <th className="w-20 px-2 py-2.5 text-right sm:w-28 sm:px-3">XP</th>
                                <th className="hidden w-20 px-2 py-2.5 text-right sm:table-cell">Bài</th>
                                {showStreakCol ? (
                                  <th className="w-16 px-2 py-2.5 text-right sm:w-20 sm:px-3">Chuỗi</th>
                                ) : (
                                  <th className="hidden w-24 px-3 py-2.5 text-right sm:table-cell">Cấp</th>
                                )}
                              </>
                            ) : (
                              <>
                                <th className="w-28 px-2 py-2.5 text-right sm:w-32 sm:px-3">
                                  {tab === "tokens" ? "Tổng Tokens" : "Chuỗi ngày"}
                                </th>
                                <th className="hidden w-28 px-3 py-2.5 text-right sm:table-cell">Thưởng/ngày</th>
                              </>
                            )}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border/70">
                          {visibleRows.map((entry) => {
                            const isMe = entry.userId === user?.id;
                            const isHighlighted = highlightedId === entry.userId;
                            const pct = topScore > 0 ? Math.max(2, Math.round((entry.score / topScore) * 100)) : 0;
                            const openable = canOpenProfile(entry.userId);
                            const badgeTip = entry.mascotBadge
                              ? `Mochi: ${entry.mascotBadge.title} · Lv.${entry.mascotBadge.affectionLevel} · ${entry.mascotBadge.daysTogether} ngày · ${entry.mascotBadge.acTogether} AC`
                              : undefined;
                            const nameBlock = (
                              <div
                                className="flex min-w-0 items-center gap-3 py-0.5"
                                title={badgeTip}
                                data-mascot-badge={entry.mascotBadge?.title}
                              >
                                <div className="relative shrink-0 overflow-visible pl-0.5">
                                  <UserAvatar
                                    name={entry.fullName}
                                    avatarUrl={entry.avatarUrl}
                                    mascotId={entry.selectedMascot}
                                    frameId={entry.selectedFrame}
                                    frameRim={entry.selectedFrameRim}
                                    frameMood={entry.selectedFrameMood}
                                    size={32}
                                  />
                                  {entry.online && (
                                    <span
                                      title="Đang online"
                                      className="absolute -bottom-0.5 -right-0.5 z-10 h-2.5 w-2.5 rounded-full bg-emerald-500 ring-2 ring-card"
                                    />
                                  )}
                                </div>
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center gap-1.5">
                                    <span
                                      className={cn(
                                        "truncate text-[13px] font-medium text-foreground",
                                        isMe && "text-primary",
                                        openable && "group-hover/row:text-primary",
                                      )}
                                    >
                                      {entry.fullName}
                                    </span>
                                    {isMe && (
                                      <span className="shrink-0 rounded-full bg-primary/10 px-1.5 py-px text-[10px] font-semibold text-primary">
                                        Bạn
                                      </span>
                                    )}
                                    {entry.realName && entry.realName !== entry.fullName && (
                                      <span className="hidden truncate text-[11px] text-muted-foreground md:inline">
                                        ({entry.realName})
                                      </span>
                                    )}
                                    {tab === "xp" && entry.levelTitle && (
                                      <span className="hidden shrink-0 rounded bg-muted px-1.5 py-px text-[10px] font-medium text-muted-foreground xl:inline">
                                        Lv{entry.level} · {entry.levelTitle}
                                      </span>
                                    )}
                                    {entry.mascotBadge && (
                                      <span className="hidden shrink-0 rounded-full bg-violet-500/10 px-1.5 py-px text-[10px] font-medium text-violet-700 dark:text-violet-300 2xl:inline">
                                        Lv.{entry.mascotBadge.affectionLevel} {entry.mascotBadge.title}
                                      </span>
                                    )}
                                  </div>
                                  {topScore > 0 && (
                                    <div className="mt-1 h-1 w-full max-w-[180px] overflow-hidden rounded-full bg-muted/80">
                                      <div
                                        className={cn(
                                          "h-full rounded-full transition-all",
                                          tab === "streak"
                                            ? "bg-orange-500/80"
                                            : tab === "tokens"
                                            ? "bg-amber-500/80"
                                            : isMe
                                            ? "bg-primary"
                                            : "bg-primary/60",
                                        )}
                                        style={{ width: `${pct}%` }}
                                      />
                                    </div>
                                  )}
                                </div>
                              </div>
                            );

                            return (
                              <tr
                                key={entry.userId}
                                id={`lb-row-${entry.userId}`}
                                className={cn(
                                  "group/row transition-colors hover:bg-muted/35",
                                  isMe && "bg-primary/5",
                                  isHighlighted && "bg-primary/10 ring-1 ring-inset ring-primary/50",
                                )}
                              >
                                <td className="px-3 py-2 text-center">
                                  <div className="flex flex-col items-center justify-center gap-0.5">
                                    <RankBadge rank={entry.rank} />
                                    {showStreakCol && <RankDelta change={entry.rankChange} />}
                                  </div>
                                </td>
                                <td className="max-w-0 px-3 py-2">
                                  <div className="flex min-w-0 items-center gap-1.5">
                                    {openable ? (
                                      <Link to={`/students/${entry.userId}`} className="block min-w-0 flex-1">
                                        {nameBlock}
                                      </Link>
                                    ) : (
                                      <div className="min-w-0 flex-1">{nameBlock}</div>
                                    )}
                                    {!isMe && canCheer && (
                                      <button
                                        type="button"
                                        data-testid={`cheer-btn-${entry.userId}`}
                                        aria-label={`Gửi Mochi cổ vũ ${entry.fullName}`}
                                        title="Gửi Mochi sang cổ vũ"
                                        disabled={cheerSending || (cheerCooldowns[entry.userId] ?? 0) > cheerNow}
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          const rect = e.currentTarget.getBoundingClientRect();
                                          const vw = window.innerWidth || 1024;
                                          const vh = window.innerHeight || 720;
                                          const popW = 204;
                                          const popH = 280;
                                          const left = Math.max(12, Math.min(vw - popW - 12, rect.right - popW));
                                          const top =
                                            rect.bottom + 6 + popH > vh
                                              ? Math.max(56, rect.top - popH - 6)
                                              : Math.min(vh - popH - 12, rect.bottom + 6);
                                          setCheerTarget((prev) =>
                                            prev?.userId === entry.userId
                                              ? null
                                              : { userId: entry.userId, fullName: entry.fullName, top, left },
                                          );
                                        }}
                                        className="grid h-7 w-7 shrink-0 place-items-center rounded-md text-muted-foreground opacity-80 transition-colors hover:bg-primary/10 hover:text-primary hover:opacity-100 disabled:cursor-not-allowed disabled:opacity-40"
                                      >
                                        <Send className="h-3.5 w-3.5" />
                                      </button>
                                    )}
                                  </div>
                                </td>

                                {tab === "xp" ? (
                                  <>
                                    <td className="px-3 py-2 text-right">
                                      <span className="text-[13px] font-semibold tabular-nums text-foreground">
                                        {entry.score.toLocaleString("vi-VN")}
                                      </span>
                                    </td>
                                    <td className="hidden px-2 py-2 text-right sm:table-cell">
                                      <span className="text-xs font-medium tabular-nums text-muted-foreground">
                                        {(entry.problemCount ?? 0).toLocaleString("vi-VN")}
                                      </span>
                                    </td>
                                    {showStreakCol ? (
                                      <td className="px-3 py-2 text-right">
                                        <span
                                          className={cn(
                                            "inline-flex items-center justify-end gap-0.5 text-xs font-medium tabular-nums",
                                            (entry.streak ?? 0) > 0
                                              ? "text-orange-600 dark:text-orange-400"
                                              : "text-muted-foreground/60",
                                          )}
                                        >
                                          {(entry.streak ?? 0) > 0 && (
                                            <Flame className="h-3 w-3 fill-orange-500 text-orange-500" />
                                          )}
                                          {entry.streak ?? 0}
                                        </span>
                                      </td>
                                    ) : (
                                      <td className="hidden px-3 py-2 text-right sm:table-cell">
                                        <span className="text-xs font-medium tabular-nums text-muted-foreground">
                                          Lv{entry.level ?? 1}
                                        </span>
                                      </td>
                                    )}
                                  </>
                                ) : (
                                  <>
                                    <td className="px-3 py-2 text-right">
                                      <span
                                        className={cn(
                                          "inline-flex items-center justify-end gap-1 text-[13px] font-semibold tabular-nums",
                                          tab === "streak"
                                            ? "text-orange-600 dark:text-orange-400"
                                            : "text-foreground",
                                        )}
                                      >
                                        {tab === "streak" ? (
                                          <Flame className="h-3.5 w-3.5 fill-orange-500 text-orange-500" />
                                        ) : (
                                          <Coins className="h-3.5 w-3.5 text-amber-500" />
                                        )}
                                        {entry.score.toLocaleString("vi-VN")}
                                      </span>
                                    </td>
                                    <td className="hidden px-3 py-2 text-right sm:table-cell">
                                      {(entry.reward ?? 0) > 0 ? (
                                        <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium tabular-nums text-amber-700 dark:text-amber-400">
                                          +{entry.reward}T
                                        </span>
                                      ) : (
                                        <span className="text-xs text-muted-foreground/50">—</span>
                                      )}
                                    </td>
                                  </>
                                )}
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>

                    {cheerTarget &&
                      createPortal(
                        <div
                          ref={cheerPopRef}
                          data-testid="cheer-popover"
                          data-mascot-nonblocking="true"
                          role="dialog"
                          aria-label={`Gửi Mochi cổ vũ ${cheerTarget.fullName}`}
                          style={{ position: "fixed", top: cheerTarget.top, left: cheerTarget.left, width: 204 }}
                          className="z-[70] rounded-xl border border-border bg-card p-1.5 shadow-lg"
                        >
                          <div className="mb-1 flex items-center justify-between gap-1 px-2 py-0.5 text-[10.5px] font-semibold text-muted-foreground">
                            <span className="truncate">Cổ vũ {cheerTarget.fullName}</span>
                            <button
                              type="button"
                              onClick={() => setCheerTarget(null)}
                              aria-label="Đóng"
                              className="rounded p-0.5 hover:bg-muted hover:text-foreground"
                            >
                              <X className="h-3 w-3" />
                            </button>
                          </div>
                          <div className="space-y-0.5">
                            {MASCOT_CHEER_PRESETS.map((preset) => (
                              <button
                                key={preset.id}
                                type="button"
                                data-testid={`cheer-preset-${preset.id}`}
                                disabled={cheerSending}
                                onClick={() => void handleSendCheer(preset.id)}
                                className="flex w-full flex-col rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-muted disabled:opacity-50"
                              >
                                <span className="text-[11.5px] font-semibold text-foreground">{preset.label}</span>
                                <span className="truncate text-[10px] text-muted-foreground">{preset.message}</span>
                              </button>
                            ))}
                          </div>
                        </div>,
                        document.body,
                      )}

                    {!trimmedQuery && filtered.length > DEFAULT_VISIBLE && (
                      <div className="flex items-center justify-between border-t border-border px-4 py-2.5 text-xs text-muted-foreground">
                        <span className="tabular-nums">
                          Đang hiện {visibleRows.length} / {filtered.length} học viên
                        </span>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setShowAll((s) => !s)}
                          className="h-7 gap-1 text-xs"
                        >
                          {showAll ? "Thu gọn" : `Xem thêm (${filtered.length - DEFAULT_VISIBLE})`}
                          <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", showAll && "rotate-180")} />
                        </Button>
                      </div>
                    )}
                  </>
                )}
              </Card>
            </>
          )}
        </div>

        {/* Sticky right rail: My Rank / Class Overview + Rewards Guide */}
        <aside className="space-y-4 lg:sticky lg:top-4 lg:col-span-4 xl:col-span-3">
          {myEntry ? (
            <Card className="p-0">
              <div className="flex items-center justify-between border-b border-border px-4 py-3">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-foreground">
                  <Target className="h-3.5 w-3.5 text-primary" /> Vị trí của bạn
                </span>
                <RankBadge rank={myEntry.rank} />
              </div>
              <div className="space-y-3 p-4">
                <div className="flex items-center gap-3">
                  <div className="shrink-0 overflow-visible p-1">
                    <UserAvatar
                      name={myEntry.fullName}
                      avatarUrl={myEntry.avatarUrl}
                      mascotId={myEntry.selectedMascot}
                      frameId={myEntry.selectedFrame}
                      frameRim={myEntry.selectedFrameRim}
                      frameMood={myEntry.selectedFrameMood}
                      size={44}
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-foreground">{myEntry.fullName}</p>
                    <p className="text-xs text-muted-foreground tabular-nums">
                      Hạng #{myEntry.rank} / {entries.length}
                      {showStreakCol && myEntry.rankChange ? (
                        <span className="ml-1.5">
                          <RankDelta change={myEntry.rankChange} />
                        </span>
                      ) : null}
                    </p>
                  </div>
                </div>

                <div className="rounded-lg border border-border bg-muted/30 px-3 py-2.5">
                  <p className="text-[11px] text-muted-foreground">
                    {tab === "xp" ? `Điểm XP (${periodLabel})` : tab === "tokens" ? "Số dư Tokens" : "Chuỗi hiện tại"}
                  </p>
                  <p className="mt-0.5 text-2xl font-semibold tabular-nums tracking-tight text-foreground">
                    {myEntry.score.toLocaleString("vi-VN")}{" "}
                    <span className="text-xs font-medium text-muted-foreground">{unitLabel(tab)}</span>
                  </p>
                  {tab === "xp" && myEntry.levelTitle && (
                    <div className="mt-2 space-y-1">
                      <div className="flex items-center justify-between text-[11px] text-muted-foreground tabular-nums">
                        <span>
                          Lv{myEntry.level} · {myEntry.levelTitle}
                        </span>
                        <span>{myEntry.levelProgress ?? 0}%</span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                        <div
                          className="h-full rounded-full bg-primary"
                          style={{ width: `${Math.min(100, Math.max(0, myEntry.levelProgress ?? 0))}%` }}
                        />
                      </div>
                    </div>
                  )}
                </div>

                {nextAbove ? (
                  <div className="rounded-lg bg-primary/5 px-3 py-2 text-xs text-foreground">
                    Cần thêm{" "}
                    <strong className="tabular-nums text-primary">
                      {Math.max(1, nextAbove.score - myEntry.score + (nextAbove.score === myEntry.score ? 1 : 0)).toLocaleString("vi-VN")}{" "}
                      {unitLabel(tab)}
                    </strong>{" "}
                    để vượt <strong>#{nextAbove.rank}</strong> ({nextAbove.fullName}).
                  </div>
                ) : (
                  <div className="rounded-lg bg-amber-500/10 px-3 py-2 text-xs font-medium text-amber-800 dark:text-amber-300">
                    Bạn đang dẫn đầu bảng xếp hạng này!
                  </div>
                )}

                <div className="flex items-center gap-2">
                  <Button size="sm" variant="outline" onClick={jumpToMe} className="h-8 flex-1 gap-1 text-xs">
                    <Crosshair className="h-3.5 w-3.5" /> Cuộn tới tôi
                  </Button>
                  <Link
                    to={`/students/${myEntry.userId}`}
                    className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "h-8 gap-1 text-xs")}
                  >
                    Hồ sơ <ArrowRight className="h-3 w-3" />
                  </Link>
                </div>
              </div>
            </Card>
          ) : staff ? (
            <Card className="p-0">
              <div className="flex items-center gap-1.5 border-b border-border px-4 py-3 text-xs font-semibold text-foreground">
                <Users className="h-3.5 w-3.5 text-primary" /> Tổng quan bảng
              </div>
              <div className="grid grid-cols-2 divide-x divide-border border-b border-border">
                <div className="px-4 py-3">
                  <p className="text-[11px] text-muted-foreground">Học viên</p>
                  <p className="mt-0.5 text-lg font-semibold tabular-nums text-foreground">
                    {boardSummary.totalStudents.toLocaleString("vi-VN")}
                  </p>
                </div>
                <div className="px-4 py-3">
                  <p className="text-[11px] text-muted-foreground">
                    {tab === "xp" ? "XP trung bình" : tab === "tokens" ? "TB Tokens" : "TB Chuỗi"}
                  </p>
                  <p className="mt-0.5 text-lg font-semibold tabular-nums text-foreground">
                    {boardSummary.avgScore.toLocaleString("vi-VN")}
                  </p>
                </div>
              </div>
              <div className="space-y-2 p-4 text-xs text-muted-foreground">
                {boardSummary.leader && (
                  <p className="flex items-center justify-between gap-2">
                    <span>Dẫn đầu</span>
                    <span className="truncate font-semibold text-foreground">{boardSummary.leader.fullName}</span>
                  </p>
                )}
                {tab === "xp" && (
                  <p className="flex items-center justify-between gap-2">
                    <span>Tổng bài đã giải</span>
                    <span className="font-semibold tabular-nums text-foreground">
                      {boardSummary.totalProblems.toLocaleString("vi-VN")}
                    </span>
                  </p>
                )}
                <p className="pt-1 text-[11px] leading-relaxed">
                  Tài khoản giáo viên/quản trị không tính vào xếp hạng học viên.
                </p>
              </div>
            </Card>
          ) : (
            <Card className="space-y-2.5 p-4">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                <Target className="h-3.5 w-3.5 text-primary" /> Vị trí của bạn
              </div>
              <p className="text-xs leading-relaxed text-muted-foreground">
                {tab === "streak"
                  ? "Học ít nhất 1 ngày để xuất hiện trên bảng Top Chuỗi và nhận thưởng Tokens mỗi ngày."
                  : "Hoàn thành bài học hoặc giải bài tập đầu tiên để ghi tên lên bảng xếp hạng."}
              </p>
              <Link
                to="/problems"
                className={cn(buttonVariants({ variant: "outline", size: "sm" }), "h-8 w-full gap-1.5 text-xs")}
              >
                <BookOpen className="h-3.5 w-3.5" /> Luyện tập ngay
              </Link>
            </Card>
          )}

          {/* Rewards card */}
          {tab === "xp" ? (
            <Card className="p-0">
              <div className="flex items-center justify-between border-b border-border px-4 py-3">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-foreground">
                  <Coins className="h-3.5 w-3.5 text-amber-500" /> Thưởng Top 3 XP
                </span>
                {canConfigure && (
                  <Link
                    to="/gamification-settings"
                    className="text-[11px] font-medium text-primary hover:underline"
                  >
                    Chỉnh sửa
                  </Link>
                )}
              </div>
              <div className="space-y-3 p-4">
                {lbRewardsQuery.data ? (
                  <div className="grid grid-cols-2 gap-2.5">
                    {(
                      [
                        { label: "Hằng ngày", values: lbRewardsQuery.data.dailyTop3 },
                        { label: "Cuối tuần", values: lbRewardsQuery.data.weeklyTop3 },
                      ] as const
                    ).map((col) => (
                      <div key={col.label} className="rounded-lg border border-border bg-muted/25 p-2.5">
                        <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                          {col.label}
                        </p>
                        <div className="space-y-1">
                          {[0, 1, 2].map((i) => (
                            <div key={i} className="flex items-center justify-between text-xs tabular-nums">
                              <span className="text-muted-foreground">#{i + 1}</span>
                              <span className="font-semibold text-amber-700 dark:text-amber-400">
                                +{(col.values?.[i] ?? 0).toLocaleString("vi-VN")}T
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    Top 3 học viên đạt XP cao nhất trong <strong className="text-foreground">ngày</strong> và trong{" "}
                    <strong className="text-foreground">tuần</strong> được nhận thưởng Tokens theo mức lớp học cấu hình.
                  </p>
                )}
                <p className="text-[11px] leading-relaxed text-muted-foreground">
                  Xem thêm{" "}
                  <button type="button" onClick={() => setTab("tokens")} className="font-medium text-primary hover:underline">
                    Top Tokens
                  </button>{" "}
                  và{" "}
                  <button type="button" onClick={() => setTab("streak")} className="font-medium text-primary hover:underline">
                    Top Chuỗi
                  </button>{" "}
                  để nhận thưởng Top 10 mỗi ngày (2–20T).
                </p>
              </div>
            </Card>
          ) : (
            <Card className="p-0">
              <div className="flex items-center justify-between border-b border-border px-4 py-3">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-foreground">
                  <Medal className="h-3.5 w-3.5 text-amber-500" /> Thưởng Top 10 hằng ngày
                </span>
              </div>
              <div className="space-y-2.5 p-4">
                <div className="grid grid-cols-2 gap-1.5">
                  {DAILY_TOP10_REWARDS.map((amt, i) => {
                    const rank = i + 1;
                    const active = myEntry?.rank === rank;
                    return (
                      <div
                        key={rank}
                        className={cn(
                          "flex items-center justify-between rounded-lg border px-2.5 py-1.5 text-xs tabular-nums",
                          active
                            ? "border-amber-500/40 bg-amber-500/10 font-semibold"
                            : "border-border/70 bg-muted/25",
                        )}
                      >
                        <span className={active ? "text-foreground" : "text-muted-foreground"}>#{rank}</span>
                        <span className="inline-flex items-center gap-0.5 font-semibold text-amber-700 dark:text-amber-400">
                          <Coins className="h-3 w-3 text-amber-500" />+{amt}T
                        </span>
                      </div>
                    );
                  })}
                </div>
                <p className="text-[11px] leading-relaxed text-muted-foreground">
                  Thưởng được tự động cộng 1 lần mỗi ngày khi bạn mở trang Bảng xếp hạng.
                </p>
              </div>
            </Card>
          )}
        </aside>
      </div>
    </div>
  );
}
