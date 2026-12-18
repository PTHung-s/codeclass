import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import api from "../../lib/api";
import { useToast } from "../../hooks/useToast";
import { usePersistedState } from "../../hooks/usePersistedState";
import { useAuthContext } from "../../contexts/AuthContext";
import { TopbarActions, TopbarMeta } from "../../contexts/TopbarSlotContext";
import { isStaff } from "../../lib/roles";
import { Button, buttonVariants } from "../../components/ui/button";
import { Card } from "../../components/ui/card";
import { Badge } from "../../components/ui/badge";
import { cn } from "../../lib/utils";
import { useConfirmContext } from "../../hooks/useConfirm";
import {
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  Award,
  BookOpen,
  Bug,
  CalendarCheck,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronUp,
  CircleHelp,
  Code2,
  Coins,
  FileCheck2,
  Flame,
  Gamepad2,
  Gem,
  Gift,
  GraduationCap,
  History,
  Lightbulb,
  Loader2,
  MessageCircle,
  Puzzle,
  ReceiptText,
  RefreshCw,
  Search,
  Settings2,
  Shield,
  ShoppingBag,
  Sliders,
  SlidersHorizontal,
  Sparkles,
  Star,
  Sticker,
  Swords,
  Target,
  Trophy,
  X,
  type LucideIcon,
} from "lucide-react";
import { RewardGacha } from "../../components/reward-gacha/RewardGacha";
import { PuzzleCollectionModal } from "../../components/reward-gacha/PuzzleCollectionModal";
import { GemShopModal } from "../../components/reward-gacha/GemShopModal";
import { AdminPhysicalRewardsManager } from "../../components/reward-gacha/AdminPhysicalRewardsManager";
import { AdminStickerManager } from "../../components/reward-gacha/AdminStickerManager";
import { AdminVirtualRewardsManager } from "../../components/reward-gacha/AdminVirtualRewardsManager";
import { EventScreen } from "../../components/quest/EventScreen";
import {
  StreakHistoryPanel,
  StreakMiniStrip,
  type StreakHistoryData,
} from "../../components/streak/StreakHistory";
import type { PuzzleProgress } from "../../types/gacha";

interface RecentTxn {
  id: string;
  amount: number;
  type: string;
  reason: string;
  description: string | null;
  createdAt: string;
}

interface Reward {
  id: string;
  name: string;
  description: string | null;
  type: string;
  icon: string | null;
  tokenCost: number;
  category: string;
  stock: number | null;
  autoFulfill: boolean;
}

interface Redemption {
  id: string;
  status: string;
  tokenCost: number;
  note: string | null;
  createdAt: string;
  reward: { name: string; icon: string | null; type: string };
}

interface Txn {
  id: string;
  amount: number;
  balanceAfter: number;
  type: string;
  reason: string;
  description: string | null;
  createdAt: string;
}

interface ClaimStatus {
  canClaim: boolean;
  claimedToday: { amount: number; at: string } | null;
  lastClaimAt: string | null;
}

interface ClaimResult {
  amount: number;
  lucky: number;
  streakBonus: number;
  claimStreak: number;
}

interface QuestSummaryItem {
  id: string;
  tokenReward: number;
  completed: boolean;
  claimed: boolean;
}

interface QuestSummaryData {
  daily: QuestSummaryItem[];
  weekly: QuestSummaryItem[];
  achievement: QuestSummaryItem[];
  events?: { id: string; quests: QuestSummaryItem[] }[];
}

interface GuideRate {
  label: string;
  amount: number | string;
  icon?: string;
}

type MainTab =
  | "quests"
  | "gacha"
  | "puzzle"
  | "shop"
  | "history"
  | "guide"
  | "admin_puzzle"
  | "admin_stickers"
  | "admin_virtual";

type HistorySubTab = "ledger" | "redemptions";
type TxFilter = "all" | "earn" | "spend" | "admin_adjust";
type RedemptionFilter = "all" | "pending" | "completed" | "rejected";

const STAFF_TABS: readonly MainTab[] = ["admin_puzzle", "admin_stickers", "admin_virtual"];
const VALID_TABS: readonly MainTab[] = [
  "quests",
  "gacha",
  "puzzle",
  "shop",
  "history",
  "guide",
  ...STAFF_TABS,
];

const REASON_LABELS: Record<string, string> = {
  problem_solved: "Giải bài tập",
  lesson_completed: "Hoàn thành bài học",
  session_lesson_passed: "Hoàn thành bài học buổi",
  assignment_submitted: "Nộp bài tập",
  assignment_completed: "Hoàn thành bài tập",
  quiz_passed: "Đỗ quiz",
  quiz_best: "Kỷ lục quiz mới",
  exam_graded: "Hoàn thành bài kiểm tra",
  review_received: "Được giáo viên chấm điểm",
  adaptive_passed: "Vượt bài kiểm tra chương",
  adaptive_partial: "Đạt một phần chương",
  chapter_cleared: "Hoàn thành chương học",
  contest_finished: "Hoàn thành kỳ thi",
  game_participated: "Tham gia game",
  arena_participated: "Tham gia đấu trường",
  arena_practice: "Luyện tập đấu trường",
  arena_win: "Thắng đấu trường",
  code_duel_participated: "Tham gia Code Duel",
  code_duel_finish: "Hoàn thành Code Duel",
  code_duel_top3: "Top 3 Code Duel",
  code_duel_win: "Thắng Code Duel",
  help_solution: "Câu trả lời được chọn giải pháp",
  help_request_posted: "Đặt câu hỏi hỗ trợ",
  bug_resolved: "Báo lỗi được xử lý",
  hacktest_approved: "Đề xuất test case được duyệt",
  attendance_present: "Điểm danh có mặt",
  streak_day: "Thưởng duy trì chuỗi",
  streak_bridge: "Dùng khiên giữ chuỗi",
  daily_claim: "Điểm danh nhận thưởng ngày",
  quest_claim: "Nhận thưởng nhiệm vụ",
  daily_top3: "Top 3 bảng xếp hạng ngày",
  weekly_top3: "Top 3 bảng xếp hạng tuần",
  leaderboard_reward: "Thưởng bảng xếp hạng",
  gacha_roll: "Mở gói thẻ Gacha",
  gacha_reward: "Thưởng từ gói thẻ Gacha",
  avatar_purchase: "Mua avatar",
  redeem: "Đổi thưởng cửa hàng",
  refund: "Hoàn tokens",
  manual_grant: "Điều chỉnh bởi giáo viên",
};

const CATEGORY_LABELS: Record<string, string> = {
  streak: "Bảo vệ chuỗi",
  perk: "Tiện ích học tập",
  hint: "Gợi ý & hỗ trợ",
  virtual: "Vật phẩm ảo",
  cosmetic: "Trang trí",
  physical: "Quà hiện vật",
  misc: "Khác",
};

function getGuideIcon(label: string): LucideIcon {
  const s = label.toLowerCase();
  if (s.includes("easy") || s.includes("medium") || s.includes("hard")) return Code2;
  if (s.includes("bài học") || s.includes("chương")) return BookOpen;
  if (s.includes("nộp bài")) return FileCheck2;
  if (s.includes("quiz") || s.includes("kiểm tra")) return GraduationCap;
  if (s.includes("chấm điểm")) return Star;
  if (s.includes("kỳ thi")) return Trophy;
  if (s.includes("game") || s.includes("arena") || s.includes("fortress")) return Gamepad2;
  if (s.includes("giúp đỡ") || s.includes("câu hỏi")) return MessageCircle;
  if (s.includes("báo lỗi") || s.includes("test case")) return Bug;
  if (s.includes("điểm danh")) return CalendarCheck;
  if (s.includes("nhiệm vụ")) return Swords;
  return CircleHelp;
}

function fmtDate(s: string) {
  return new Date(s).toLocaleString("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function isSameVnDay(iso: string): boolean {
  const fmt = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh" });
  return fmt.format(new Date(iso)) === fmt.format(new Date());
}

function broadcastBalance(value: number) {
  window.dispatchEvent(new CustomEvent<number>("codeclass:token-balance", { detail: value }));
}

export default function Tokens() {
  const toast = useToast();
  const confirm = useConfirmContext();
  const { user, refreshUser } = useAuthContext();
  const staff = isStaff(user?.role);
  const [searchParams, setSearchParams] = useSearchParams();
  const queryTab = searchParams.get("tab");
  const queryBanner = searchParams.get("banner");

  const [balance, setBalance] = useState(0);
  const [gemBalance, setGemBalance] = useState(0);
  const [hintCredits, setHintCredits] = useState(0);
  const [streakFreezes, setStreakFreezes] = useState(0);
  const [recent, setRecent] = useState<RecentTxn[]>([]);
  const [rewards, setRewards] = useState<Reward[]>([]);
  const [redemptions, setRedemptions] = useState<Redemption[]>([]);
  const [questData, setQuestData] = useState<QuestSummaryData | null>(null);
  const [claimStatus, setClaimStatus] = useState<ClaimStatus | null>(null);
  const [puzzleProgress, setPuzzleProgress] = useState<PuzzleProgress[]>([]);
  const [guideRates, setGuideRates] = useState<GuideRate[] | null>(null);
  const [guideLoading, setGuideLoading] = useState(false);

  const [rawTab, setRawTab] = usePersistedState<string>("tokens:tab", "quests");
  const [historySub, setHistorySub] = usePersistedState<HistorySubTab>("tokens:historySub", "ledger");
  const [showStreakPanel, setShowStreakPanel] = usePersistedState<boolean>("tokens:showStreak", false);
  const [showGemShop, setShowGemShop] = useState(false);

  const [shopCategory, setShopCategory] = useState<string>("all");
  const [shopQuery, setShopQuery] = useState("");
  const [txFilter, setTxFilter] = useState<TxFilter>("all");
  const [redemptionFilter, setRedemptionFilter] = useState<RedemptionFilter>("all");
  const [transactions, setTransactions] = useState<Txn[]>([]);
  const [txTotal, setTxTotal] = useState(0);
  const [txPage, setTxPage] = useState(1);
  const [txTotalPages, setTxTotalPages] = useState(1);
  const [txLoading, setTxLoading] = useState(false);
  const [txVersion, setTxVersion] = useState(0);

  const [loading, setLoading] = useState(true);
  const [claiming, setClaiming] = useState(false);
  const [claimResult, setClaimResult] = useState<ClaimResult | null>(null);
  const [redeemingId, setRedeemingId] = useState<string | null>(null);
  const balanceRef = useRef(0);

  // Normalize persisted legacy tab ("mine") and protect staff-only tabs
  const tab: MainTab = useMemo(() => {
    if (rawTab === "mine") return "history";
    if (!VALID_TABS.includes(rawTab as MainTab)) return "quests";
    if (!staff && STAFF_TABS.includes(rawTab as MainTab)) return "quests";
    return rawTab as MainTab;
  }, [rawTab, staff]);

  const selectTab = useCallback(
    (next: MainTab, opts?: { historySub?: HistorySubTab }) => {
      setRawTab(next);
      if (opts?.historySub) setHistorySub(opts.historySub);
      if (searchParams.has("tab") || (next !== "gacha" && searchParams.has("banner"))) {
        const sp = new URLSearchParams(searchParams);
        sp.delete("tab");
        if (next !== "gacha") sp.delete("banner");
        setSearchParams(sp, { replace: true });
      }
    },
    [searchParams, setHistorySub, setRawTab, setSearchParams],
  );

  const updateBalance = useCallback((next: number) => {
    balanceRef.current = next;
    setBalance(next);
    broadcastBalance(next);
  }, []);

  const streakQuery = useQuery<StreakHistoryData>({
    queryKey: ["streak-history", "me", 70],
    queryFn: () => api.get("/streak/history", { params: { days: 70 } }).then((r) => r.data),
    staleTime: 60 * 1000,
  });

  const loadAll = useCallback(async () => {
    try {
      const results = await Promise.allSettled([
        api.get("/tokens/balance"),
        api.get("/rewards"),
        api.get("/rewards/my-redemptions"),
        api.get("/tokens/daily-claim/status"),
        api.get("/quests"),
        api.get("/gacha/info"),
      ]);
      const [balR, rewR, redsR, claimR, questsR, gachaR] = results;
      let failed = 0;
      if (balR.status === "fulfilled") {
        const nextBal = Number(balR.value.data.balance) || 0;
        balanceRef.current = nextBal;
        setBalance(nextBal);
        broadcastBalance(nextBal);
        setHintCredits(Number(balR.value.data.hintCredits) || 0);
        setStreakFreezes(Number(balR.value.data.streakFreezes) || 0);
        setRecent(Array.isArray(balR.value.data.recent) ? balR.value.data.recent : []);
      } else failed++;
      if (rewR.status === "fulfilled") setRewards(Array.isArray(rewR.value.data) ? rewR.value.data : []);
      else failed++;
      if (redsR.status === "fulfilled") setRedemptions(Array.isArray(redsR.value.data) ? redsR.value.data : []);
      else failed++;
      if (claimR.status === "fulfilled") setClaimStatus(claimR.value.data);
      else failed++;
      if (questsR.status === "fulfilled") setQuestData(questsR.value.data);
      else failed++;
      if (gachaR.status === "fulfilled") {
        setGemBalance(Number(gachaR.value.data.gemBalance) || 0);
        setPuzzleProgress(Array.isArray(gachaR.value.data.puzzleProgress) ? gachaR.value.data.puzzleProgress : []);
      } else failed++;
      if (failed === results.length) {
        toast.error({ title: "Không thể tải dữ liệu ví" });
      } else if (failed > 0) {
        toast.error({ title: `Một số mục ví chưa tải được (${failed}/${results.length})` });
      }
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  // Honor deep links (?tab=gacha&banner=mochi, ?tab=mine, etc.)
  useEffect(() => {
    if (!queryTab) return;
    if (queryTab === "mine") {
      setRawTab("history");
      setHistorySub("redemptions");
      return;
    }
    if (VALID_TABS.includes(queryTab as MainTab)) {
      if (staff || !STAFF_TABS.includes(queryTab as MainTab)) {
        setRawTab(queryTab);
      }
    }
  }, [queryTab, setHistorySub, setRawTab, staff]);

  // Load transactions whenever History ledger tab is active, filter changes, or balance mutates
  const fetchTransactions = useCallback(
    async (page: number, filter: TxFilter, append: boolean) => {
      setTxLoading(true);
      try {
        const res = await api.get("/tokens/transactions", {
          params: { page, limit: 30, ...(filter !== "all" ? { type: filter } : {}) },
        });
        const items: Txn[] = Array.isArray(res.data.items) ? res.data.items : [];
        setTransactions((prev) => (append ? [...prev, ...items] : items));
        setTxTotal(Number(res.data.total) || items.length);
        setTxPage(Number(res.data.page) || page);
        setTxTotalPages(Math.max(1, Number(res.data.totalPages) || 1));
      } catch {
        toast.error({ title: "Không thể tải lịch sử giao dịch" });
      } finally {
        setTxLoading(false);
      }
    },
    [toast],
  );

  useEffect(() => {
    if (tab === "history" && historySub === "ledger") {
      void fetchTransactions(1, txFilter, false);
    }
  }, [tab, historySub, txFilter, txVersion, fetchTransactions]);

  // Lazy-load live earning rates from GET /api/tokens/guide
  useEffect(() => {
    if (tab !== "guide" || guideRates !== null || guideLoading) return;
    setGuideLoading(true);
    api
      .get("/tokens/guide")
      .then((res) => setGuideRates(Array.isArray(res.data?.rates) ? res.data.rates : []))
      .catch(() => {
        toast.error({ title: "Không thể tải bảng mức thưởng" });
        setGuideRates([]);
      })
      .finally(() => setGuideLoading(false));
  }, [tab, guideRates, guideLoading, toast]);

  const handleGachaBalanceChange = useCallback(
    (nextBal: number) => {
      if (nextBal !== balanceRef.current) {
        updateBalance(nextBal);
        setTxVersion((v) => v + 1);
      }
    },
    [updateBalance],
  );

  const handleGachaInfoSync = useCallback(
    (info: { gemBalance: number; puzzleProgress?: PuzzleProgress[] }) => {
      setGemBalance(info.gemBalance);
      if (info.puzzleProgress) setPuzzleProgress(info.puzzleProgress);
    },
    [],
  );

  const handleQuestClaimed = useCallback(
    (reward: number) => {
      if (reward > 0) updateBalance(balanceRef.current + reward);
      setTxVersion((v) => v + 1);
      void loadAll();
    },
    [loadAll, updateBalance],
  );

  const handleClaim = async () => {
    setClaiming(true);
    setClaimResult(null);
    try {
      const res = await api.post("/tokens/daily-claim");
      setClaimResult(res.data);
      updateBalance(Number(res.data.balance) || balanceRef.current);
      setClaimStatus({
        canClaim: false,
        claimedToday: { amount: res.data.amount, at: new Date().toISOString() },
        lastClaimAt: new Date().toISOString(),
      });
      setTxVersion((v) => v + 1);
      toast.success({
        title: `Nhận được +${res.data.amount} tokens`,
        message: res.data.lucky > 0 ? `Bonus may mắn +${res.data.lucky}` : undefined,
      });
      void loadAll();
    } catch (err: any) {
      toast.error({ title: err.response?.data?.error || "Không thể nhận thưởng" });
    } finally {
      setClaiming(false);
    }
  };

  const handleRedeem = async (reward: Reward) => {
    const ok = await confirm({
      title: "Xác nhận đổi thưởng",
      message: `Đổi "${reward.name}" với ${reward.tokenCost.toLocaleString("vi-VN")} tokens?`,
      confirmLabel: "Đổi ngay",
    });
    if (!ok) return;
    setRedeemingId(reward.id);
    try {
      const res = await api.post(`/rewards/${reward.id}/redeem`);
      updateBalance(Number(res.data.balance) || 0);
      setRedemptions((prev) => [
        {
          id: res.data.redemption.id,
          status: res.data.redemption.status,
          tokenCost: reward.tokenCost,
          note: res.data.redemption.note,
          createdAt: res.data.redemption.createdAt,
          reward: { name: reward.name, icon: reward.icon, type: reward.type },
        },
        ...prev,
      ]);
      setTxVersion((v) => v + 1);
      toast.success({
        title: reward.autoFulfill ? "Đổi thưởng thành công" : "Đã gửi yêu cầu đổi thưởng",
        message: reward.autoFulfill ? undefined : "Chờ giáo viên duyệt",
      });
      void loadAll();
    } catch (err: any) {
      toast.error({ title: err.response?.data?.error || "Không thể đổi thưởng" });
    } finally {
      setRedeemingId(null);
    }
  };

  // Deduplicate quests by id because resolveQuests includes event quests inside daily/weekly/achievement too
  const claimableCount = useMemo(() => {
    if (!questData) return 0;
    const all = [
      ...questData.daily,
      ...questData.weekly,
      ...questData.achievement,
      ...(questData.events ?? []).flatMap((e) => e.quests),
    ];
    const unique = new Map(all.map((q) => [q.id, q]));
    let count = 0;
    unique.forEach((q) => {
      if (q.completed && !q.claimed) count++;
    });
    return count;
  }, [questData]);

  const completedPuzzleCount = useMemo(
    () => puzzleProgress.filter((p) => p.isComplete).length,
    [puzzleProgress],
  );

  const pendingRedemptionCount = useMemo(
    () => redemptions.filter((r) => r.status === "pending").length,
    [redemptions],
  );

  const todayNet = useMemo(
    () => recent.filter((t) => isSameVnDay(t.createdAt)).reduce((s, t) => s + t.amount, 0),
    [recent],
  );

  const rewardCategories = useMemo(
    () => [...new Set(rewards.map((r) => r.category || "misc"))],
    [rewards],
  );

  const filteredRewards = useMemo(() => {
    const q = shopQuery.trim().toLowerCase();
    return rewards.filter((r) => {
      const cat = r.category || "misc";
      if (shopCategory !== "all" && cat !== shopCategory) return false;
      if (!q) return true;
      return r.name.toLowerCase().includes(q) || (r.description?.toLowerCase().includes(q) ?? false);
    });
  }, [rewards, shopCategory, shopQuery]);

  const groupedRewards = useMemo(() => {
    const map = new Map<string, Reward[]>();
    for (const r of filteredRewards) {
      const cat = r.category || "misc";
      const list = map.get(cat) ?? [];
      list.push(r);
      map.set(cat, list);
    }
    return [...map.entries()];
  }, [filteredRewards]);

  const filteredRedemptions = useMemo(() => {
    if (redemptionFilter === "all") return redemptions;
    return redemptions.filter((r) => r.status === redemptionFilter);
  }, [redemptions, redemptionFilter]);

  const txWindowTotals = useMemo(() => {
    let earned = 0;
    let spent = 0;
    for (const t of transactions) {
      if (t.amount >= 0) earned += t.amount;
      else spent += Math.abs(t.amount);
    }
    return { earned, spent };
  }, [transactions]);

  if (loading) {
    return (
      <div className="mx-auto max-w-[1440px] space-y-4">
        <div className="grid gap-3 lg:grid-cols-12">
          <div className="h-[88px] rounded-xl border border-border bg-card skeleton-shimmer lg:col-span-8" />
          <div className="h-[88px] rounded-xl border border-border bg-card skeleton-shimmer lg:col-span-4" />
        </div>
        <div className="h-10 rounded-lg bg-muted/60 skeleton-shimmer" />
        <div className="h-72 rounded-xl border border-border bg-card skeleton-shimmer" />
      </div>
    );
  }

  const streakData = streakQuery.data;

  const primaryTabs: { key: MainTab; label: string; icon: LucideIcon; badge?: number }[] = [
    { key: "quests", label: "Nhiệm vụ", icon: Target, badge: claimableCount },
    { key: "gacha", label: "Gói thẻ", icon: Sparkles },
    { key: "puzzle", label: "Ghép mảnh", icon: Puzzle, badge: completedPuzzleCount },
    { key: "shop", label: "Cửa hàng", icon: ShoppingBag },
    { key: "history", label: "Lịch sử", icon: History, badge: pendingRedemptionCount },
    { key: "guide", label: "Cách kiếm", icon: Award },
  ];

  const adminTabs: { key: MainTab; label: string; icon: LucideIcon }[] = [
    { key: "admin_puzzle", label: "Quà vật lý", icon: Sliders },
    { key: "admin_stickers", label: "Sticker", icon: Sticker },
    { key: "admin_virtual", label: "Quà ảo", icon: Sparkles },
  ];

  return (
    <div className="mx-auto max-w-[1440px] space-y-4">
      {/* Compact live summary right inside the global Topbar (xl+) */}
      <TopbarMeta>
        <span className="inline-flex items-center gap-2 whitespace-nowrap text-xs tabular-nums">
          <span className="inline-flex items-center gap-1 font-semibold text-foreground">
            <Coins className="h-3.5 w-3.5 text-amber-500" />
            {balance.toLocaleString("vi-VN")}
          </span>
          <span className="opacity-35">·</span>
          <button
            type="button"
            onClick={() => setShowGemShop(true)}
            className="inline-flex items-center gap-1 font-medium text-muted-foreground transition-colors hover:text-foreground"
            title="Mở Gem Shop"
          >
            <Gem className="h-3.5 w-3.5 text-cyan-500" />
            {gemBalance.toLocaleString("vi-VN")}
          </button>
          <span className="opacity-35">·</span>
          <span className="inline-flex items-center gap-1 text-muted-foreground" title="Khiên bảo vệ chuỗi">
            <Shield className="h-3.5 w-3.5 text-sky-500" />
            {streakFreezes}
          </span>
          <span className="opacity-35">·</span>
          <span className="inline-flex items-center gap-1 text-muted-foreground" title="Lượt gợi ý">
            <Lightbulb className="h-3.5 w-3.5 text-amber-500" />
            {hintCredits}
          </span>
        </span>
      </TopbarMeta>

      {/* Primary actions right inside the global Topbar (inline on narrow screens) */}
      <TopbarActions className="justify-between sm:justify-end">
        <Button
          size="sm"
          variant={claimStatus?.canClaim ? "default" : "outline"}
          disabled={!claimStatus?.canClaim || claiming}
          onClick={handleClaim}
          className={cn(
            "h-8 gap-1.5 rounded-md px-3 text-xs",
            claimStatus?.canClaim && "bg-amber-500 text-amber-950 hover:bg-amber-400 dark:text-slate-950",
          )}
        >
          {claiming ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : claimStatus?.canClaim ? (
            <Gift className="h-3.5 w-3.5" />
          ) : (
            <Check className="h-3.5 w-3.5 text-emerald-500" />
          )}
          {claiming
            ? "Đang nhận..."
            : claimStatus?.canClaim
            ? "Nhận thưởng ngày"
            : claimStatus?.claimedToday
            ? `Đã nhận +${claimStatus.claimedToday.amount}`
            : "Đã nhận hôm nay"}
        </Button>

        <Button
          size="sm"
          variant="outline"
          onClick={() => setShowGemShop(true)}
          className="h-8 gap-1.5 rounded-md px-2.5 text-xs"
        >
          <Gem className="h-3.5 w-3.5 text-cyan-500" />
          <span>Gem Shop</span>
        </Button>

        {staff && (
          <Link
            to="/gamification-settings"
            className={cn(
              buttonVariants({ variant: "outline", size: "sm" }),
              "h-8 gap-1.5 rounded-md px-2.5 text-xs",
            )}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Cấu hình điểm</span>
          </Link>
        )}
      </TopbarActions>

      {/* Slim dismissible daily-claim celebration strip (only shown immediately after claiming) */}
      {claimResult && (
        <div className="result-in flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/35 bg-amber-500/10 px-4 py-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span className="inline-flex items-center gap-1.5 font-semibold text-amber-800 dark:text-amber-300">
              <Sparkles className="h-4 w-4 text-amber-500" />
              Đã nhận thưởng điểm danh hôm nay
            </span>
            <span className="font-bold tabular-nums text-foreground">+{claimResult.amount} tokens</span>
            {claimResult.lucky > 0 && (
              <span className="text-muted-foreground tabular-nums">
                May mắn <strong className="font-semibold text-foreground">+{claimResult.lucky}</strong>
              </span>
            )}
            {claimResult.streakBonus > 0 && (
              <span className="text-muted-foreground tabular-nums">
                Thưởng chuỗi <strong className="font-semibold text-foreground">+{claimResult.streakBonus}</strong>
              </span>
            )}
            <span className="inline-flex items-center gap-1 font-semibold tabular-nums text-orange-600 dark:text-orange-400">
              <Flame className="h-3.5 w-3.5" /> {claimResult.claimStreak} ngày liên tiếp
            </span>
          </div>
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={() => setClaimResult(null)}
            aria-label="Đóng thông báo"
          >
            <X className="h-3.5 w-3.5" />
          </Button>
        </div>
      )}

      {/* Compact Wallet & Streak Command Strip */}
      <div className="grid gap-3 lg:grid-cols-12">
        <Card className="lg:col-span-8">
          <div className="grid h-full grid-cols-2 sm:grid-cols-4">
            <div className="flex flex-col justify-center border-b border-r border-border px-4 py-3.5 sm:border-b-0">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                  <span className="grid h-5 w-5 place-items-center rounded-md bg-amber-500/15 text-amber-600 dark:text-amber-400">
                    <Coins className="h-3.5 w-3.5" />
                  </span>
                  Tokens
                </span>
                {todayNet !== 0 && (
                  <span
                    className={cn(
                      "rounded-full px-1.5 py-px text-[10px] font-semibold tabular-nums",
                      todayNet > 0
                        ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                        : "bg-rose-500/10 text-rose-700 dark:text-rose-400",
                    )}
                  >
                    {todayNet > 0 ? "+" : ""}
                    {todayNet}
                  </span>
                )}
              </div>
              <p className="mt-1.5 text-2xl font-semibold tabular-nums tracking-tight text-foreground">
                {balance.toLocaleString("vi-VN")}
              </p>
              <p className="text-[11px] text-muted-foreground">Số dư khả dụng</p>
            </div>

            <button
              type="button"
              onClick={() => setShowGemShop(true)}
              className="group flex flex-col justify-center border-b border-border px-4 py-3.5 text-left transition-colors hover:bg-muted/35 sm:border-b-0 sm:border-r"
            >
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                <span className="grid h-5 w-5 place-items-center rounded-md bg-cyan-500/15 text-cyan-600 dark:text-cyan-400">
                  <Gem className="h-3.5 w-3.5" />
                </span>
                Gems
              </span>
              <p className="mt-1.5 text-2xl font-semibold tabular-nums tracking-tight text-foreground">
                {gemBalance.toLocaleString("vi-VN")}
              </p>
              <span className="inline-flex items-center gap-0.5 text-[11px] font-medium text-cyan-700 transition-transform group-hover:translate-x-0.5 dark:text-cyan-400">
                Mở Gem Shop <ArrowRight className="h-3 w-3" />
              </span>
            </button>

            <div className="flex flex-col justify-center border-r border-border px-4 py-3.5">
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                <span className="grid h-5 w-5 place-items-center rounded-md bg-sky-500/15 text-sky-600 dark:text-sky-400">
                  <Shield className="h-3.5 w-3.5" />
                </span>
                Khiên chuỗi
              </span>
              <p className="mt-1.5 text-2xl font-semibold tabular-nums tracking-tight text-foreground">
                {streakFreezes.toLocaleString("vi-VN")}
              </p>
              <p className="text-[11px] text-muted-foreground">Tự bảo vệ khi nghỉ</p>
            </div>

            <div className="flex flex-col justify-center px-4 py-3.5">
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                <span className="grid h-5 w-5 place-items-center rounded-md bg-violet-500/15 text-violet-600 dark:text-violet-400">
                  <Lightbulb className="h-3.5 w-3.5" />
                </span>
                Lượt gợi ý
              </span>
              <p className="mt-1.5 text-2xl font-semibold tabular-nums tracking-tight text-foreground">
                {hintCredits.toLocaleString("vi-VN")}
              </p>
              <p className="text-[11px] text-muted-foreground">Dùng khi giải bài</p>
            </div>
          </div>
        </Card>

        {/* Compact Streak Pulse Card (expands to full interactive heatmap on demand) */}
        <Card className="flex flex-col justify-center px-4 py-3.5 lg:col-span-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                <Flame className="h-3.5 w-3.5 text-orange-500" />
                Chuỗi học tập
              </span>
              <div className="mt-1 flex items-baseline gap-2">
                <span className="text-2xl font-semibold tabular-nums tracking-tight text-foreground">
                  {streakData ? `${streakData.currentStreak} ngày` : "—"}
                </span>
                {streakData && (
                  <span className="text-[11px] text-muted-foreground tabular-nums">
                    Kỷ lục {streakData.longestStreak}
                  </span>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowStreakPanel((v) => !v)}
              aria-expanded={showStreakPanel}
              className="inline-flex h-7 items-center gap-1 rounded-md border border-border bg-background px-2 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-muted/50 hover:text-foreground"
            >
              <CalendarDays className="h-3 w-3" />
              <span>{showStreakPanel ? "Thu gọn" : "Xem lịch"}</span>
              {showStreakPanel ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
            </button>
          </div>
          <div className="mt-2.5 space-y-1">
            {streakData?.days ? (
              <StreakMiniStrip days={streakData.days} max={28} fluid />
            ) : (
              <div className="h-3 w-full rounded bg-muted/60 skeleton-shimmer" />
            )}
            <div className="flex items-center justify-between text-[10px] text-muted-foreground">
              <span>28 ngày gần nhất</span>
              <span>Hôm nay</span>
            </div>
          </div>
        </Card>
      </div>

      {/* Expandable Full Streak Heatmap */}
      {showStreakPanel && (
        <StreakHistoryPanel
          days={140}
          showRangeNav
          onClose={() => setShowStreakPanel(false)}
          className="result-in"
        />
      )}

      {/* Clean Navigation Bar: 6 primary underline tabs + separated staff management tools */}
      <div className="flex flex-col gap-2 border-b border-border lg:flex-row lg:items-center lg:justify-between">
        <nav
          className="flex items-center gap-1 overflow-x-auto no-scrollbar -mb-px"
          aria-label="Mục Ví và Hộp quà"
        >
          {primaryTabs.map(({ key, label, icon: Icon, badge }) => {
            const active = tab === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => selectTab(key)}
                className={cn(
                  "relative inline-flex shrink-0 items-center gap-1.5 border-b-2 px-3 py-2.5 text-xs font-medium transition-colors sm:text-[13px]",
                  active
                    ? "border-primary text-foreground"
                    : "border-transparent text-muted-foreground hover:border-border hover:text-foreground",
                )}
              >
                <Icon className={cn("h-4 w-4", active ? "text-primary" : "text-muted-foreground/80")} />
                <span>{label}</span>
                {badge && badge > 0 ? (
                  <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-amber-500 px-1 text-[10px] font-bold tabular-nums text-amber-950">
                    {badge}
                  </span>
                ) : null}
              </button>
            );
          })}
        </nav>

        {staff && (
          <div className="flex items-center gap-1 overflow-x-auto pb-2 no-scrollbar lg:pb-1">
            <span className="mr-1 inline-flex shrink-0 items-center gap-1 text-[11px] font-medium text-muted-foreground">
              <Settings2 className="h-3 w-3" /> Quản lý:
            </span>
            {adminTabs.map(({ key, label, icon: Icon }) => {
              const active = tab === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => selectTab(key)}
                  className={cn(
                    "inline-flex shrink-0 items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium transition-colors",
                    active
                      ? "border-primary/40 bg-primary/10 text-primary"
                      : "border-border/80 bg-card text-muted-foreground hover:bg-muted/50 hover:text-foreground",
                  )}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* ── QUESTS TAB ── */}
      {tab === "quests" && <EventScreen embedded onClaimed={handleQuestClaimed} />}

      {/* ── GACHA TAB ── */}
      {tab === "gacha" && (
        <RewardGacha
          initialBanner={
            queryBanner === "mochi" || queryBanner === "hehe-cat" || queryBanner === "booster"
              ? queryBanner
              : undefined
          }
          onBalanceChange={handleGachaBalanceChange}
          onInfoSync={handleGachaInfoSync}
        />
      )}

      {/* ── PUZZLE COLLECTION TAB ── */}
      {tab === "puzzle" && (
        <PuzzleCollectionModal
          puzzleProgress={puzzleProgress}
          onClaimSuccess={() => {
            setTxVersion((v) => v + 1);
            void loadAll();
          }}
          onOpenGacha={() => selectTab("gacha")}
        />
      )}

      {/* ── ADMIN TABS ── */}
      {tab === "admin_puzzle" && <AdminPhysicalRewardsManager />}
      {tab === "admin_stickers" && <AdminStickerManager />}
      {tab === "admin_virtual" && <AdminVirtualRewardsManager />}

      {/* ── SHOP TAB (all active reward categories) ── */}
      {tab === "shop" && (
        <div className="space-y-4">
          {rewards.length > 0 && (rewardCategories.length > 1 || rewards.length > 6) && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1">
                {rewardCategories.length > 1 &&
                  ["all", ...rewardCategories].map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setShopCategory(cat)}
                      className={cn(
                        "rounded-full border px-3 py-1 text-xs font-medium transition-colors",
                        shopCategory === cat
                          ? "border-primary/40 bg-primary/10 text-primary"
                          : "border-border bg-card text-muted-foreground hover:text-foreground",
                      )}
                    >
                      {cat === "all" ? `Tất cả (${rewards.length})` : CATEGORY_LABELS[cat] || cat}
                    </button>
                  ))}
              </div>
              {rewards.length > 6 && (
                <div className="relative w-full sm:w-60">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                  <input
                    value={shopQuery}
                    onChange={(e) => setShopQuery(e.target.value)}
                    placeholder="Tìm vật phẩm..."
                    className="h-8 w-full rounded-md border border-input bg-background pl-8 pr-3 text-xs text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                  />
                </div>
              )}
            </div>
          )}

          {groupedRewards.length > 0 ? (
            <div className="space-y-5">
              {groupedRewards.map(([cat, items]) => (
                <section key={cat} className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      {CATEGORY_LABELS[cat] || cat}
                    </h3>
                    <span className="text-[11px] tabular-nums text-muted-foreground">{items.length} mục</span>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                    {items.map((r) => {
                      const affordable = balance >= r.tokenCost;
                      const outOfStock = r.stock !== null && r.stock <= 0;
                      const deficit = Math.max(0, r.tokenCost - balance);
                      return (
                        <Card
                          key={r.id}
                          className={cn(
                            "flex flex-col justify-between p-4 transition-colors",
                            outOfStock ? "opacity-65" : "hover:border-primary/40",
                          )}
                        >
                          <div>
                            <div className="flex items-start justify-between gap-2">
                              <div className="grid h-10 w-10 shrink-0 place-items-center rounded-lg border border-border bg-muted/45 text-xl">
                                {r.icon ? (
                                  <span className="leading-none">{r.icon}</span>
                                ) : (
                                  <Gift className="h-5 w-5 text-muted-foreground" />
                                )}
                              </div>
                              <div className="flex flex-wrap justify-end gap-1">
                                <span
                                  className={cn(
                                    "rounded-md px-1.5 py-0.5 text-[10px] font-medium",
                                    r.autoFulfill
                                      ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                                      : "bg-muted text-muted-foreground",
                                  )}
                                >
                                  {r.autoFulfill ? "Cộng ngay" : "GV duyệt"}
                                </span>
                                {r.stock !== null && (
                                  <span
                                    className={cn(
                                      "rounded-md px-1.5 py-0.5 text-[10px] font-medium tabular-nums",
                                      outOfStock
                                        ? "bg-rose-500/10 text-rose-700 dark:text-rose-400"
                                        : "bg-muted text-muted-foreground",
                                    )}
                                  >
                                    {outOfStock ? "Hết hàng" : `Còn ${r.stock}`}
                                  </span>
                                )}
                              </div>
                            </div>
                            <h4 className="mt-3 truncate text-sm font-semibold text-foreground">{r.name}</h4>
                            <p className="mt-0.5 line-clamp-2 min-h-[2rem] text-xs leading-relaxed text-muted-foreground">
                              {r.description || "Đổi trực tiếp bằng tokens tích lũy trong quá trình học."}
                            </p>
                          </div>

                          <div className="mt-4 flex items-center justify-between gap-2 border-t border-border pt-3">
                            <span className="inline-flex items-center gap-1 text-sm font-semibold tabular-nums text-amber-700 dark:text-amber-400">
                              <Coins className="h-3.5 w-3.5 text-amber-500" />
                              {r.tokenCost.toLocaleString("vi-VN")}
                            </span>
                            <Button
                              size="sm"
                              variant={affordable && !outOfStock ? "default" : "secondary"}
                              className="h-8 px-3 text-xs"
                              disabled={!affordable || outOfStock || redeemingId === r.id}
                              onClick={() => handleRedeem(r)}
                            >
                              {redeemingId === r.id ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : outOfStock ? (
                                "Hết hàng"
                              ) : affordable ? (
                                "Đổi ngay"
                              ) : (
                                `Thiếu ${deficit.toLocaleString("vi-VN")}`
                              )}
                            </Button>
                          </div>
                        </Card>
                      );
                    })}
                  </div>
                </section>
              ))}
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-border bg-card/60 px-6 py-12 text-center">
              <ShoppingBag className="mx-auto mb-2.5 h-8 w-8 text-muted-foreground/40" />
              <p className="text-sm font-semibold text-foreground">
                {rewards.length === 0 ? "Cửa hàng hiện chưa có vật phẩm" : "Không tìm thấy vật phẩm phù hợp"}
              </p>
              <p className="mx-auto mt-1 max-w-sm text-xs text-muted-foreground">
                {rewards.length === 0
                  ? staff
                    ? "Thêm phần thưởng (khiên bảo vệ chuỗi, lượt gợi ý, quà lớp...) trong trang Cấu hình điểm."
                    : "Bạn có thể dùng tokens mở Gói thẻ may mắn hoặc dùng Gems trong Gem Shop."
                  : "Thử xóa từ khóa hoặc chọn lại danh mục Tất cả."}
              </p>
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                {rewards.length > 0 ? (
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-8 text-xs"
                    onClick={() => {
                      setShopCategory("all");
                      setShopQuery("");
                    }}
                  >
                    Xóa bộ lọc
                  </Button>
                ) : (
                  <>
                    <Button size="sm" variant="outline" className="h-8 gap-1.5 text-xs" onClick={() => selectTab("gacha")}>
                      <Sparkles className="h-3.5 w-3.5" /> Mở gói thẻ
                    </Button>
                    <Button size="sm" variant="outline" className="h-8 gap-1.5 text-xs" onClick={() => setShowGemShop(true)}>
                      <Gem className="h-3.5 w-3.5 text-cyan-500" /> Gem Shop
                    </Button>
                    {staff && (
                      <Link
                        to="/gamification-settings"
                        className={cn(buttonVariants({ size: "sm" }), "h-8 gap-1.5 text-xs")}
                      >
                        <SlidersHorizontal className="h-3.5 w-3.5" /> Thêm quà thưởng
                      </Link>
                    )}
                  </>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ── HISTORY TAB (Ledger + My Redemptions) ── */}
      {tab === "history" && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex rounded-lg border border-border bg-muted/50 p-0.5">
              <button
                type="button"
                onClick={() => setHistorySub("ledger")}
                className={cn(
                  "inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-xs font-medium transition-colors",
                  historySub === "ledger"
                    ? "bg-card text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <ReceiptText className="h-3.5 w-3.5" />
                <span>Sổ giao dịch</span>
                {txTotal > 0 && (
                  <span className="text-[10px] tabular-nums text-muted-foreground">({txTotal})</span>
                )}
              </button>
              <button
                type="button"
                onClick={() => setHistorySub("redemptions")}
                className={cn(
                  "inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-xs font-medium transition-colors",
                  historySub === "redemptions"
                    ? "bg-card text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <Trophy className="h-3.5 w-3.5" />
                <span>Đơn đổi quà</span>
                {redemptions.length > 0 && (
                  <span className="text-[10px] tabular-nums text-muted-foreground">({redemptions.length})</span>
                )}
              </button>
            </div>

            {historySub === "ledger" ? (
              <div className="flex flex-wrap items-center gap-2">
                {transactions.length > 0 && (
                  <div className="hidden items-center gap-2.5 text-xs tabular-nums md:flex">
                    <span className="text-emerald-700 dark:text-emerald-400">
                      +{txWindowTotals.earned.toLocaleString("vi-VN")} nhận
                    </span>
                    <span className="text-rose-700 dark:text-rose-400">
                      −{txWindowTotals.spent.toLocaleString("vi-VN")} chi
                    </span>
                    <span className="text-border">|</span>
                  </div>
                )}
                <div className="flex items-center gap-1">
                  {(
                    [
                      ["all", "Tất cả"],
                      ["earn", "Nhận"],
                      ["spend", "Chi"],
                      ["admin_adjust", "Điều chỉnh"],
                    ] as const
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setTxFilter(val)}
                      className={cn(
                        "rounded-md border px-2.5 py-1 text-xs font-medium transition-colors",
                        txFilter === val
                          ? "border-primary/40 bg-primary/10 text-primary"
                          : "border-border bg-card text-muted-foreground hover:text-foreground",
                      )}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <Button
                  variant="outline"
                  size="icon-sm"
                  disabled={txLoading}
                  onClick={() => void fetchTransactions(1, txFilter, false)}
                  title="Tải lại"
                  aria-label="Tải lại lịch sử"
                >
                  <RefreshCw className={cn("h-3.5 w-3.5", txLoading && "animate-spin")} />
                </Button>
              </div>
            ) : (
              <div className="flex items-center gap-1">
                {(
                  [
                    ["all", "Tất cả"],
                    ["pending", "Chờ duyệt"],
                    ["completed", "Hoàn tất"],
                    ["rejected", "Từ chối"],
                  ] as const
                ).map(([val, label]) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setRedemptionFilter(val)}
                    className={cn(
                      "rounded-md border px-2.5 py-1 text-xs font-medium transition-colors",
                      redemptionFilter === val
                        ? "border-primary/40 bg-primary/10 text-primary"
                        : "border-border bg-card text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}
          </div>

          {historySub === "ledger" ? (
            <Card className="overflow-hidden">
              {txLoading && transactions.length === 0 ? (
                <div className="space-y-2 p-4">
                  {[0, 1, 2, 3].map((i) => (
                    <div key={i} className="h-12 rounded-lg bg-muted/50 skeleton-shimmer" />
                  ))}
                </div>
              ) : transactions.length === 0 ? (
                <div className="px-6 py-12 text-center">
                  <ReceiptText className="mx-auto mb-2 h-8 w-8 text-muted-foreground/40" />
                  <p className="text-sm font-semibold text-foreground">Chưa có giao dịch nào</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    Mọi lượt nhận thưởng, mở gói thẻ và đổi quà sẽ được ghi chi tiết tại đây.
                  </p>
                </div>
              ) : (
                <>
                  {/* Desktop ledger table */}
                  <div className="hidden overflow-x-auto md:block">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-border bg-muted/40 text-[11px] font-medium text-muted-foreground">
                        <tr>
                          <th className="px-4 py-2.5 font-medium">Hoạt động</th>
                          <th className="px-4 py-2.5 font-medium">Thời gian</th>
                          <th className="px-4 py-2.5 text-right font-medium">Biến động</th>
                          <th className="px-4 py-2.5 text-right font-medium">Số dư sau</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {transactions.map((t) => {
                          const positive = t.amount >= 0;
                          const title = REASON_LABELS[t.reason] || t.reason;
                          return (
                            <tr key={t.id} className="transition-colors hover:bg-muted/25">
                              <td className="px-4 py-3">
                                <div className="flex items-center gap-2.5">
                                  <span
                                    className={cn(
                                      "grid h-7 w-7 shrink-0 place-items-center rounded-full",
                                      positive
                                        ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                                        : "bg-rose-500/15 text-rose-600 dark:text-rose-400",
                                    )}
                                  >
                                    {positive ? (
                                      <ArrowDownLeft className="h-3.5 w-3.5" />
                                    ) : (
                                      <ArrowUpRight className="h-3.5 w-3.5" />
                                    )}
                                  </span>
                                  <div className="min-w-0">
                                    <p className="truncate text-[13px] font-medium text-foreground">{title}</p>
                                    {t.description && t.description !== title && (
                                      <p className="truncate text-[11px] text-muted-foreground">{t.description}</p>
                                    )}
                                  </div>
                                </div>
                              </td>
                              <td className="whitespace-nowrap px-4 py-3 tabular-nums text-muted-foreground">
                                {fmtDate(t.createdAt)}
                              </td>
                              <td
                                className={cn(
                                  "whitespace-nowrap px-4 py-3 text-right text-[13px] font-semibold tabular-nums",
                                  positive
                                    ? "text-emerald-700 dark:text-emerald-400"
                                    : "text-rose-700 dark:text-rose-400",
                                )}
                              >
                                {positive ? "+" : ""}
                                {t.amount.toLocaleString("vi-VN")}
                              </td>
                              <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums text-muted-foreground">
                                {typeof t.balanceAfter === "number" ? t.balanceAfter.toLocaleString("vi-VN") : "—"}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* Mobile stacked rows */}
                  <div className="divide-y divide-border md:hidden">
                    {transactions.map((t) => {
                      const positive = t.amount >= 0;
                      const title = REASON_LABELS[t.reason] || t.reason;
                      return (
                        <div key={t.id} className="flex items-center justify-between gap-3 px-3.5 py-3">
                          <div className="flex min-w-0 items-center gap-2.5">
                            <span
                              className={cn(
                                "grid h-8 w-8 shrink-0 place-items-center rounded-full",
                                positive
                                  ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                                  : "bg-rose-500/15 text-rose-600 dark:text-rose-400",
                              )}
                            >
                              {positive ? (
                                <ArrowDownLeft className="h-3.5 w-3.5" />
                              ) : (
                                <ArrowUpRight className="h-3.5 w-3.5" />
                              )}
                            </span>
                            <div className="min-w-0">
                              <p className="truncate text-xs font-semibold text-foreground">{title}</p>
                              <p className="truncate text-[11px] text-muted-foreground">
                                {fmtDate(t.createdAt)}
                                {typeof t.balanceAfter === "number"
                                  ? ` · Còn ${t.balanceAfter.toLocaleString("vi-VN")}`
                                  : ""}
                              </p>
                            </div>
                          </div>
                          <span
                            className={cn(
                              "shrink-0 text-sm font-semibold tabular-nums",
                              positive
                                ? "text-emerald-700 dark:text-emerald-400"
                                : "text-rose-700 dark:text-rose-400",
                            )}
                          >
                            {positive ? "+" : ""}
                            {t.amount.toLocaleString("vi-VN")}
                          </span>
                        </div>
                      );
                    })}
                  </div>

                  {txPage < txTotalPages && (
                    <div className="border-t border-border bg-muted/20 p-2.5 text-center">
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={txLoading}
                        onClick={() => void fetchTransactions(txPage + 1, txFilter, true)}
                        className="h-8 gap-1.5 text-xs"
                      >
                        {txLoading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                        Tải thêm ({transactions.length}/{txTotal})
                      </Button>
                    </div>
                  )}
                </>
              )}
            </Card>
          ) : (
            <Card className="divide-y divide-border overflow-hidden">
              {filteredRedemptions.length === 0 ? (
                <div className="px-6 py-12 text-center">
                  <Gift className="mx-auto mb-2 h-8 w-8 text-muted-foreground/40" />
                  <p className="text-sm font-semibold text-foreground">
                    {redemptions.length === 0 ? "Bạn chưa đổi thưởng lần nào" : "Không có đơn ở trạng thái này"}
                  </p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    Các phần thưởng đổi từ Cửa hàng và Ghép mảnh sẽ hiện trạng thái xử lý tại đây.
                  </p>
                </div>
              ) : (
                filteredRedemptions.map((r) => (
                  <div
                    key={r.id}
                    className="flex items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-muted/25"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <div className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-border bg-muted/50 text-base text-muted-foreground">
                        {r.reward.icon ? <span>{r.reward.icon}</span> : <Gift className="h-4 w-4" />}
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-foreground">{r.reward.name}</p>
                        <p className="truncate text-xs text-muted-foreground tabular-nums">
                          {fmtDate(r.createdAt)} · {r.tokenCost.toLocaleString("vi-VN")} tokens
                          {r.note ? ` · ${r.note}` : ""}
                        </p>
                      </div>
                    </div>
                    <Badge
                      className={cn(
                        "shrink-0 border",
                        r.status === "completed"
                          ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                          : r.status === "rejected"
                          ? "border-rose-500/25 bg-rose-500/10 text-rose-700 dark:text-rose-400"
                          : "border-amber-500/25 bg-amber-500/10 text-amber-700 dark:text-amber-400",
                      )}
                    >
                      {r.status === "completed" ? "Hoàn tất" : r.status === "rejected" ? "Từ chối" : "Chờ duyệt"}
                    </Badge>
                  </div>
                ))
              )}
            </Card>
          )}
        </div>
      )}

      {/* ── GUIDE TAB (live dynamic rates from /api/tokens/guide) ── */}
      {tab === "guide" && (
        <div className="space-y-3.5">
          <Card className="flex-row flex-wrap items-center justify-between gap-3 border-amber-500/25 bg-amber-500/[0.06] px-4 py-3">
            <div className="flex items-center gap-3">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-amber-500/15 text-amber-600 dark:text-amber-400">
                <Gift className="h-4 w-4" />
              </span>
              <div>
                <p className="text-sm font-semibold text-foreground">Điểm danh nhận thưởng mỗi ngày</p>
                <p className="text-xs text-muted-foreground">
                  Cơ bản <strong className="text-foreground">+3</strong> tokens · may mắn thêm{" "}
                  <strong className="text-foreground">0–7</strong> · chuỗi liên tiếp{" "}
                  <strong className="text-foreground">+2/ngày</strong> (tối đa 30 tokens/lần).
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              {claimStatus?.canClaim && (
                <Button size="sm" onClick={handleClaim} disabled={claiming} className="h-8 gap-1.5 text-xs">
                  <Sparkles className="h-3.5 w-3.5" /> Nhận hôm nay
                </Button>
              )}
              {staff && (
                <Link
                  to="/gamification-settings"
                  className={cn(buttonVariants({ variant: "outline", size: "sm" }), "h-8 gap-1.5 text-xs")}
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" /> Chỉnh mức thưởng
                </Link>
              )}
            </div>
          </Card>

          <Card className="overflow-hidden">
            <div className="flex items-center justify-between border-b border-border px-4 py-3">
              <div>
                <h3 className="text-sm font-semibold text-foreground">Bảng mức thưởng hoạt động</h3>
                <p className="text-xs text-muted-foreground">
                  Đồng bộ trực tiếp theo cấu hình hiện tại của lớp học.
                </p>
              </div>
            </div>
            {guideLoading ? (
              <div className="grid gap-2 p-4 sm:grid-cols-2">
                {Array.from({ length: 8 }).map((_, i) => (
                  <div key={i} className="h-10 rounded-lg bg-muted/50 skeleton-shimmer" />
                ))}
              </div>
            ) : (
              <div className="grid sm:grid-cols-2 [&>*]:border-b [&>*]:border-border sm:[&>*:nth-child(odd)]:border-r [&>*:last-child]:border-b-0 sm:[&>*:nth-last-child(2):nth-child(odd)]:border-b-0">
                {(guideRates ?? []).map((item, idx) => {
                  const Icon = getGuideIcon(item.label);
                  const isNum = typeof item.amount === "number";
                  return (
                    <div
                      key={`${item.label}-${idx}`}
                      className="flex items-center justify-between gap-3 px-4 py-2.5 transition-colors hover:bg-muted/25"
                    >
                      <span className="flex min-w-0 items-center gap-2.5 text-[13px] text-foreground">
                        <Icon className="h-4 w-4 shrink-0 text-muted-foreground" />
                        <span className="truncate">{item.label}</span>
                      </span>
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-500/10 px-2.5 py-0.5 text-xs font-semibold tabular-nums text-amber-700 dark:text-amber-400">
                        <Coins className="h-3 w-3 text-amber-500" />
                        {isNum ? `+${item.amount}` : item.amount}
                      </span>
                    </div>
                  );
                })}
                {guideRates && guideRates.length === 0 && (
                  <p className="col-span-full py-8 text-center text-xs text-muted-foreground">
                    Chưa có cấu hình mức thưởng.
                  </p>
                )}
              </div>
            )}
          </Card>
        </div>
      )}

      {/* Global Gem Shop modal (accessible from Topbar, Wallet strip, and empty shop state) */}
      <GemShopModal
        open={showGemShop}
        onClose={() => setShowGemShop(false)}
        onPurchase={() => {
          void loadAll();
          void refreshUser();
        }}
      />
    </div>
  );
}
