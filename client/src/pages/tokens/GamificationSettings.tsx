import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import api from "../../lib/api";
import { useAuthContext } from "../../contexts/AuthContext";
import { TopbarActions, TopbarMeta } from "../../contexts/TopbarSlotContext";
import { hasRole } from "../../lib/roles";
import { useToast } from "../../hooks/useToast";
import { usePersistedState } from "../../hooks/usePersistedState";
import { useConfirmContext } from "../../hooks/useConfirm";
import { Button, buttonVariants } from "../../components/ui/button";
import { Card } from "../../components/ui/card";
import { Input } from "../../components/ui/input";
import { Badge } from "../../components/ui/badge";
import { StudentName } from "../../components/ui/StudentName";
import { cn } from "../../lib/utils";
import MochiCohortPanel from "./MochiCohortPanel";
import {
  ArrowLeft,
  Brain,
  Check,
  Coins,
  Crown,
  Flame,
  Gift,
  Loader2,
  Lock,
  Medal,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Send,
  Sparkles,
  Star,
  Trash2,
  Trophy,
  UserPlus,
  X,
  type LucideIcon,
} from "lucide-react";

interface Rates {
  xp: Record<string, number>;
  tokens: Record<string, number>;
  streak?: { minActiveMinutes: number; bridgeLookbackDays: number };
}

interface LbRewards {
  dailyTop3: number[];
  weeklyTop3: number[];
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
  isActive: boolean;
  autoFulfill: boolean;
  metadata?: string | null;
}

interface Redemption {
  id: string;
  status: string;
  tokenCost: number;
  note: string | null;
  createdAt: string;
  user: { id: string; fullName: string; nickname?: string | null; avatarUrl: string | null };
  reward: { name: string; icon: string | null; type: string };
}

interface StudentOption {
  id: string;
  fullName: string;
  nickname?: string | null;
  email: string;
}

type SettingsTab = "rates" | "lb" | "rewards" | "approvals" | "mochi";
type RedemptionFilter = "pending" | "completed" | "rejected" | "all";
type PerkMode = "none" | "hint_credits" | "streak_freeze" | "custom";

interface RewardFormState {
  name: string;
  description: string;
  type: "virtual" | "physical";
  icon: string;
  tokenCost: number;
  category: string;
  stock: string;
  autoFulfill: boolean;
  perkMode: PerkMode;
  perkAmount: number;
  customMetadata: string;
}

const EMPTY_REWARD_FORM: RewardFormState = {
  name: "",
  description: "",
  type: "virtual",
  icon: "🎁",
  tokenCost: 10,
  category: "misc",
  stock: "",
  autoFulfill: true,
  perkMode: "none",
  perkAmount: 1,
  customMetadata: "",
};

const QUICK_EMOJIS = ["🎁", "🛡️", "💡", "⭐", "👑", "🏆"];
const GRANT_PRESETS = [10, 25, 50, 100, -10];

const CATEGORY_LABELS: Record<string, string> = {
  streak: "Bảo vệ chuỗi",
  perk: "Tiện ích học tập",
  hint: "Gợi ý & hỗ trợ",
  virtual: "Vật phẩm ảo",
  cosmetic: "Trang trí",
  physical: "Quà hiện vật",
  misc: "Khác",
};

const XP_LABELS: Record<string, string> = {
  problemEasyXp: "Bài Dễ",
  problemMediumXp: "Bài Trung bình",
  problemHardXp: "Bài Khó",
  submissionXp: "Nộp bài tập",
  lessonXp: "Hoàn thành bài học",
  quizXpPerPoint: "Quiz (mỗi điểm đúng)",
  streakXp: "Streak (mỗi ngày)",
};

const TOKEN_GROUPS: { title: string; items: { key: string; label: string; unit?: string }[] }[] = [
  {
    title: "Bài tập & Học tập",
    items: [
      { key: "problemEasyTokens", label: "Bài Dễ" },
      { key: "problemMediumTokens", label: "Bài Trung bình" },
      { key: "problemHardTokens", label: "Bài Khó" },
      { key: "lessonTokens", label: "Hoàn thành bài học" },
      { key: "assignmentTokens", label: "Nộp bài tập" },
      { key: "chapterClearTokens", label: "Hoàn thành chương" },
    ],
  },
  {
    title: "Kiểm tra & Thi đấu",
    items: [
      { key: "quizPassTokens", label: "Đỗ quiz" },
      { key: "reviewTokensMultiplier", label: "Hệ số điểm chấm", unit: "×" },
      { key: "adaptivePassTokens", label: "Vượt kiểm tra chương" },
      { key: "adaptivePartialTokens", label: "Đạt một phần" },
      { key: "contestFinishTokens", label: "Hoàn thành kỳ thi" },
      { key: "gameParticipationTokens", label: "Tham gia game" },
    ],
  },
  {
    title: "Cộng đồng & Chuyên cần",
    items: [
      { key: "attendanceTokens", label: "Điểm danh có mặt" },
      { key: "helpRequestTokens", label: "Đặt câu hỏi hỗ trợ" },
      { key: "helpSolutionTokens", label: "Câu trả lời là giải pháp" },
      { key: "bugReportTokens", label: "Báo lỗi được xử lý" },
      { key: "hacktestTokens", label: "Đề xuất test case duyệt" },
    ],
  },
];

const TOTAL_TOKEN_KEYS = TOKEN_GROUPS.reduce((s, g) => s + g.items.length, 0);
const TOTAL_XP_KEYS = Object.keys(XP_LABELS).length;

function fmtDate(s: string) {
  return new Date(s).toLocaleString("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function parsePerkMetadata(raw?: string | null): Pick<RewardFormState, "perkMode" | "perkAmount" | "customMetadata"> {
  if (!raw || !raw.trim()) return { perkMode: "none", perkAmount: 1, customMetadata: "" };
  try {
    const parsed = JSON.parse(raw);
    if (
      parsed &&
      typeof parsed === "object" &&
      (parsed.perkType === "hint_credits" || parsed.perkType === "streak_freeze") &&
      Object.keys(parsed).every((k) => k === "perkType" || k === "amount")
    ) {
      return {
        perkMode: parsed.perkType,
        perkAmount: Math.max(1, Number(parsed.amount) || 1),
        customMetadata: "",
      };
    }
  } catch {
    // Fall through to custom JSON editor
  }
  return { perkMode: "custom", perkAmount: 1, customMetadata: raw };
}

function serializePerkMetadata(form: RewardFormState): string | null {
  if (form.type === "physical") return null;
  if (form.perkMode === "hint_credits" || form.perkMode === "streak_freeze") {
    return JSON.stringify({ perkType: form.perkMode, amount: Math.max(1, Math.round(form.perkAmount) || 1) });
  }
  if (form.perkMode === "custom") {
    const trimmed = form.customMetadata.trim();
    return trimmed ? trimmed : null;
  }
  return null;
}

function describePerk(raw?: string | null): string | null {
  if (!raw) return null;
  try {
    const p = JSON.parse(raw);
    if (p?.perkType === "hint_credits") return `+${Number(p.amount) || 1} lượt gợi ý`;
    if (p?.perkType === "streak_freeze") return `+${Number(p.amount) || 1} khiên chuỗi`;
  } catch {
    return null;
  }
  return null;
}

function broadcastBalance(value: number) {
  window.dispatchEvent(new CustomEvent<number>("codeclass:token-balance", { detail: value }));
}

function areRatesEqual(a: Rates | null, b: Rates | null): boolean {
  if (!a || !b) return true;
  for (const key of Object.keys(XP_LABELS)) {
    if ((a.xp?.[key] ?? 0) !== (b.xp?.[key] ?? 0)) return false;
  }
  for (const group of TOKEN_GROUPS) {
    for (const item of group.items) {
      if ((a.tokens?.[item.key] ?? 0) !== (b.tokens?.[item.key] ?? 0)) return false;
    }
  }
  if ((a.streak?.minActiveMinutes ?? 3) !== (b.streak?.minActiveMinutes ?? 3)) return false;
  if ((a.streak?.bridgeLookbackDays ?? 14) !== (b.streak?.bridgeLookbackDays ?? 14)) return false;
  return true;
}

function areLbEqual(a: LbRewards | null, b: LbRewards | null): boolean {
  if (!a || !b) return true;
  for (let i = 0; i < 3; i++) {
    if ((a.dailyTop3?.[i] ?? 0) !== (b.dailyTop3?.[i] ?? 0)) return false;
    if ((a.weeklyTop3?.[i] ?? 0) !== (b.weeklyTop3?.[i] ?? 0)) return false;
  }
  return true;
}

function RedemptionStatusBadge({ status }: { status: string }) {
  if (status === "completed") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
        <Check className="h-3 w-3" /> Hoàn tất
      </span>
    );
  }
  if (status === "rejected") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/10 px-2 py-0.5 text-[11px] font-medium text-rose-700 dark:text-rose-400">
        <X className="h-3 w-3" /> Từ chối
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium text-amber-700 dark:text-amber-400">
      Chờ duyệt
    </span>
  );
}

export default function GamificationSettings() {
  const { user } = useAuthContext();
  const toast = useToast();
  const confirm = useConfirmContext();

  const canEditConfig = hasRole(user?.role, "admin", "teacher");
  const isAdmin = user?.role === "admin";

  const [tab, setTab] = usePersistedState<SettingsTab>("gamification-settings:tab", "rates");

  const [loadingInit, setLoadingInit] = useState(true);
  const [rates, setRates] = useState<Rates | null>(null);
  const [rateDraft, setRateDraft] = useState<Rates | null>(null);
  const [savingRates, setSavingRates] = useState(false);

  const [lbRewards, setLbRewards] = useState<LbRewards | null>(null);
  const [lbDraft, setLbDraft] = useState<LbRewards | null>(null);
  const [savingLb, setSavingLb] = useState(false);
  const [distributingLb, setDistributingLb] = useState(false);
  const [distributeResults, setDistributeResults] = useState<string[] | null>(null);

  const [rewards, setRewards] = useState<Reward[]>([]);
  const [rewardSearch, setRewardSearch] = useState("");
  const [rewardTypeFilter, setRewardTypeFilter] = useState<"all" | "virtual" | "physical">("all");
  const [formOpen, setFormOpen] = useState(false);
  const [editingRewardId, setEditingRewardId] = useState<string | null>(null);
  const [rewardForm, setRewardForm] = useState<RewardFormState>(EMPTY_REWARD_FORM);
  const [savingReward, setSavingReward] = useState(false);
  const rewardFormRef = useRef<HTMLDivElement>(null);

  const [redemptions, setRedemptions] = useState<Redemption[]>([]);
  const [redemptionFilter, setRedemptionFilter] = useState<RedemptionFilter>("pending");
  const [loadingRedemptions, setLoadingRedemptions] = useState(false);
  const [pendingCount, setPendingCount] = useState(0);
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [rejectNote, setRejectNote] = useState("");
  const [processingId, setProcessingId] = useState<string | null>(null);

  const [students, setStudents] = useState<StudentOption[]>([]);
  const [studentQuery, setStudentQuery] = useState("");
  const [grantStudent, setGrantStudent] = useState<StudentOption | null>(null);
  const [dropdownPos, setDropdownPos] = useState<{ top: number; left: number; width: number; maxHeight: number } | null>(null);
  const grantFieldRef = useRef<HTMLDivElement>(null);
  const grantDropdownRef = useRef<HTMLDivElement>(null);
  const [grantAmount, setGrantAmount] = useState(0);
  const [grantReason, setGrantReason] = useState("");
  const [granting, setGranting] = useState(false);
  const [grantResult, setGrantResult] = useState<{ name: string; delta: number; balance: number } | null>(null);

  const openStudentDropdown = useCallback(() => {
    const el = grantFieldRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const estHeight = 224;
    const spaceBelow = window.innerHeight - rect.bottom;
    const width = Math.max(rect.width, 300);
    const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8));
    let top: number;
    let maxHeight: number;
    if (spaceBelow < 200) {
      top = Math.max(8, rect.top - estHeight - 4);
      maxHeight = Math.min(estHeight, rect.top - 8);
    } else {
      top = rect.bottom + 4;
      maxHeight = Math.min(estHeight, spaceBelow - 8);
    }
    setDropdownPos({ top, left, width, maxHeight });
  }, []);

  const loadRates = useCallback(async () => {
    try {
      const res = await api.get("/settings/gamification");
      setRates(res.data);
      setRateDraft(res.data);
    } catch {
      toast.error({ title: "Không tải được cấu hình điểm" });
    }
  }, [toast]);

  const loadRewards = useCallback(async () => {
    try {
      const res = await api.get("/rewards");
      setRewards(Array.isArray(res.data) ? res.data : []);
    } catch {
      toast.error({ title: "Không tải được danh sách phần thưởng" });
    }
  }, [toast]);

  const loadPendingCount = useCallback(async () => {
    try {
      const res = await api.get("/rewards/redemptions", { params: { status: "pending" } });
      const items = Array.isArray(res.data) ? res.data : [];
      setPendingCount(items.length);
      return items as Redemption[];
    } catch {
      return null;
    }
  }, []);

  const loadRedemptions = useCallback(
    async (filter: RedemptionFilter = redemptionFilter) => {
      setLoadingRedemptions(true);
      try {
        const res = await api.get("/rewards/redemptions", {
          params: filter === "all" ? undefined : { status: filter },
        });
        const items = Array.isArray(res.data) ? (res.data as Redemption[]) : [];
        setRedemptions(items);
        if (filter === "pending") {
          setPendingCount(items.length);
        } else if (filter === "all") {
          setPendingCount(items.filter((r) => r.status === "pending").length);
        } else {
          void loadPendingCount();
        }
      } catch {
        toast.error({ title: "Không tải được yêu cầu đổi thưởng" });
      } finally {
        setLoadingRedemptions(false);
      }
    },
    [loadPendingCount, redemptionFilter, toast],
  );

  const loadLbRewards = useCallback(async () => {
    if (!canEditConfig) return;
    try {
      const res = await api.get("/settings/leaderboard-rewards");
      setLbRewards(res.data);
      setLbDraft(res.data);
    } catch {
      toast.error({ title: "Không tải được cấu hình thưởng BXH" });
    }
  }, [canEditConfig, toast]);

  const loadStudents = useCallback(async () => {
    try {
      const res = await api.get("/students");
      const list = Array.isArray(res.data)
        ? res.data
        : Array.isArray(res.data?.students)
        ? res.data.students
        : [];
      setStudents(list);
    } catch {
      toast.error({ title: "Không tải được danh sách học sinh" });
    }
  }, [toast]);

  useEffect(() => {
    let active = true;
    setLoadingInit(true);
    Promise.all([
      loadRates(),
      loadLbRewards(),
      loadRewards(),
      loadPendingCount().then((items) => {
        if (active && items) setRedemptions(items);
      }),
      loadStudents(),
    ]).finally(() => {
      if (active) setLoadingInit(false);
    });
    return () => {
      active = false;
    };
  }, [loadLbRewards, loadPendingCount, loadRates, loadRewards, loadStudents]);

  useEffect(() => {
    if (tab === "approvals") {
      void loadRedemptions(redemptionFilter);
    }
  }, [tab, redemptionFilter, loadRedemptions]);

  // Close the portal student dropdown on outside click, Escape, page scroll, or resize.
  useEffect(() => {
    if (!dropdownPos) return;
    const isInside = (node: EventTarget | null) =>
      !!node &&
      (grantFieldRef.current?.contains(node as Node) ||
        grantDropdownRef.current?.contains(node as Node));
    const onDown = (e: MouseEvent) => {
      if (!isInside(e.target)) setDropdownPos(null);
    };
    const onScroll = (e: Event) => {
      if (!isInside(e.target)) setDropdownPos(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setDropdownPos(null);
    };
    const close = () => setDropdownPos(null);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", close);
    };
  }, [dropdownPos]);

  const ratesDirty = useMemo(() => !areRatesEqual(rates, rateDraft), [rates, rateDraft]);
  const lbDirty = useMemo(() => !areLbEqual(lbRewards, lbDraft), [lbRewards, lbDraft]);

  const saveRates = useCallback(async () => {
    if (!rateDraft || !canEditConfig) return;
    setSavingRates(true);
    try {
      const res = await api.put("/settings/gamification", rateDraft);
      setRates(res.data);
      setRateDraft(res.data);
      toast.success({ title: "Đã lưu cấu hình điểm & tokens" });
    } catch (err: any) {
      toast.error({ title: err.response?.data?.error || "Lưu thất bại" });
    } finally {
      setSavingRates(false);
    }
  }, [canEditConfig, rateDraft, toast]);

  const resetRates = useCallback(() => setRateDraft(rates), [rates]);

  const saveLbRewards = useCallback(async () => {
    if (!lbDraft || !canEditConfig) return;
    setSavingLb(true);
    try {
      const res = await api.put("/settings/leaderboard-rewards", lbDraft);
      setLbRewards(res.data);
      setLbDraft(res.data);
      toast.success({ title: "Đã lưu thưởng BXH" });
    } catch (err: any) {
      toast.error({ title: err.response?.data?.error || "Lưu thất bại" });
    } finally {
      setSavingLb(false);
    }
  }, [canEditConfig, lbDraft, toast]);

  const distributeLeaderboardRewards = async () => {
    if (!isAdmin) return;
    const ok = await confirm({
      title: "Phát thưởng BXH hôm nay",
      message:
        "Hệ thống sẽ trao thưởng Tokens cho Top 3 bảng xếp hạng ngày (và Top 3 tuần nếu hôm nay là Chủ Nhật). Thao tác an toàn, không trao trùng nếu đã phát trong ngày.",
      confirmLabel: "Phát thưởng",
    });
    if (!ok) return;
    setDistributingLb(true);
    setDistributeResults(null);
    try {
      const res = await api.post("/admin/distribute-leaderboard-rewards");
      const list = Array.isArray(res.data?.results) ? (res.data.results as string[]) : [];
      setDistributeResults(list);
      toast.success({
        title: list.length > 0 ? `Đã phát ${list.length} phần thưởng BXH` : "Không có thưởng mới cần phát",
      });
    } catch (err: any) {
      toast.error({ title: err.response?.data?.error || "Phát thưởng thất bại" });
    } finally {
      setDistributingLb(false);
    }
  };

  const updateRate = (group: "xp" | "tokens" | "streak", key: string, value: number) => {
    const safe = Number.isFinite(value) ? value : 0;
    setRateDraft((prev) => {
      if (!prev) return prev;
      if (group === "streak") {
        const base = prev.streak ?? { minActiveMinutes: 3, bridgeLookbackDays: 14 };
        const clamped = key === "minActiveMinutes" ? Math.min(60, Math.max(0, Math.round(safe))) : Math.min(365, Math.max(0, Math.round(safe)));
        return { ...prev, streak: { ...base, [key]: clamped } };
      }
      return { ...prev, [group]: { ...prev[group], [key]: Math.max(0, safe) } };
    });
  };

  const openCreateReward = useCallback(() => {
    setEditingRewardId(null);
    setRewardForm(EMPTY_REWARD_FORM);
    setFormOpen(true);
    requestAnimationFrame(() => rewardFormRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }));
  }, []);

  const openEditReward = useCallback((reward: Reward) => {
    const perk = parsePerkMetadata(reward.metadata);
    setEditingRewardId(reward.id);
    setRewardForm({
      name: reward.name,
      description: reward.description ?? "",
      type: reward.type === "physical" ? "physical" : "virtual",
      icon: reward.icon || "🎁",
      tokenCost: reward.tokenCost,
      category: reward.category || "misc",
      stock: reward.stock === null ? "" : String(reward.stock),
      autoFulfill: reward.autoFulfill,
      ...perk,
    });
    setFormOpen(true);
    requestAnimationFrame(() => rewardFormRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }));
  }, []);

  const closeRewardForm = () => {
    setFormOpen(false);
    setEditingRewardId(null);
    setRewardForm(EMPTY_REWARD_FORM);
  };

  const submitReward = async () => {
    if (!canEditConfig) return;
    if (!rewardForm.name.trim() || !Number.isFinite(rewardForm.tokenCost) || rewardForm.tokenCost < 1) {
      toast.error({ title: "Cần nhập tên và giá tokens (≥ 1)" });
      return;
    }
    if (rewardForm.type === "virtual" && rewardForm.perkMode === "custom" && rewardForm.customMetadata.trim()) {
      try {
        JSON.parse(rewardForm.customMetadata);
      } catch {
        toast.error({ title: "Metadata JSON không hợp lệ" });
        return;
      }
    }
    const payload = {
      name: rewardForm.name.trim(),
      description: rewardForm.description.trim() || null,
      type: rewardForm.type,
      icon: rewardForm.icon.trim() || "🎁",
      tokenCost: Math.max(1, Math.round(rewardForm.tokenCost)),
      category: rewardForm.category || "misc",
      stock: rewardForm.stock.trim() === "" ? null : Math.max(0, Math.round(Number(rewardForm.stock) || 0)),
      autoFulfill: rewardForm.type === "virtual" ? rewardForm.autoFulfill : false,
      metadata: serializePerkMetadata(rewardForm),
    };
    setSavingReward(true);
    try {
      if (editingRewardId) {
        await api.put(`/rewards/${editingRewardId}`, payload);
        toast.success({ title: "Đã cập nhật phần thưởng" });
      } else {
        await api.post("/rewards", payload);
        toast.success({ title: "Đã thêm phần thưởng mới" });
      }
      closeRewardForm();
      await loadRewards();
    } catch (err: any) {
      toast.error({ title: err.response?.data?.error || "Lưu phần thưởng thất bại" });
    } finally {
      setSavingReward(false);
    }
  };

  const deactivateReward = async (reward: Reward) => {
    if (!canEditConfig) return;
    const ok = await confirm({
      title: "Ẩn phần thưởng",
      message: `Ẩn "${reward.name}" khỏi cửa hàng? Dữ liệu đổi thưởng cũ vẫn được giữ lại.`,
      confirmLabel: "Ẩn",
      variant: "danger",
    });
    if (!ok) return;
    try {
      await api.delete(`/rewards/${reward.id}`);
      toast.success({ title: "Đã ẩn phần thưởng" });
      if (editingRewardId === reward.id) closeRewardForm();
      await loadRewards();
    } catch {
      toast.error({ title: "Không thể ẩn phần thưởng" });
    }
  };

  const processRedemption = async (id: string, approve: boolean, note?: string) => {
    setProcessingId(id);
    try {
      await api.post(`/rewards/redemptions/${id}/${approve ? "approve" : "reject"}`, {
        note: note?.trim() || undefined,
      });
      toast.success({ title: approve ? "Đã duyệt đổi thưởng" : "Đã từ chối (đã hoàn tokens)" });
      setRejectingId(null);
      setRejectNote("");
      await loadRedemptions(redemptionFilter);
    } catch (err: any) {
      toast.error({ title: err.response?.data?.error || "Xử lý thất bại" });
    } finally {
      setProcessingId(null);
    }
  };

  const grantTokens = async () => {
    if (!grantStudent || !grantAmount) return;
    setGrantResult(null);
    setGranting(true);
    try {
      const requestId =
        typeof crypto !== "undefined" && crypto.randomUUID
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
      const trimmedReason = grantReason.trim();
      const res = await api.post("/tokens/grant", {
        userId: grantStudent.id,
        amount: grantAmount,
        reason: trimmedReason || "manual_grant",
        description: `Cấp thủ công cho ${grantStudent.fullName}: ${trimmedReason || (grantAmount > 0 ? "thưởng" : "điều chỉnh")}`,
        requestId,
      });
      const nextBalance = Number(res.data.balance) || 0;
      if (grantStudent.id === user?.id) {
        broadcastBalance(nextBalance);
      }
      setGrantResult({
        name: grantStudent.nickname || grantStudent.fullName,
        delta: grantAmount,
        balance: nextBalance,
      });
      setGrantAmount(0);
      setGrantReason("");
      toast.success({ title: grantAmount > 0 ? "Đã cấp tokens thành công" : "Đã trừ tokens thành công" });
    } catch (err: any) {
      toast.error({ title: err.response?.data?.error || "Không thể điều chỉnh tokens" });
    } finally {
      setGranting(false);
    }
  };

  const rewardStats = useMemo(() => {
    let virtual = 0;
    let physical = 0;
    for (const r of rewards) {
      if (r.type === "physical") physical++;
      else virtual++;
    }
    return { virtual, physical };
  }, [rewards]);

  const filteredRewards = useMemo(() => {
    const q = rewardSearch.trim().toLowerCase();
    return rewards.filter((r) => {
      if (rewardTypeFilter !== "all" && r.type !== rewardTypeFilter) return false;
      if (!q) return true;
      return (
        r.name.toLowerCase().includes(q) ||
        (r.description?.toLowerCase().includes(q) ?? false) ||
        (CATEGORY_LABELS[r.category] || r.category).toLowerCase().includes(q)
      );
    });
  }, [rewardSearch, rewardTypeFilter, rewards]);

  const filteredStudents = useMemo(() => {
    const q = studentQuery.trim().toLowerCase();
    if (!q) return students.slice(0, 12);
    return students
      .filter((s) => `${s.fullName} ${s.nickname || ""} ${s.email}`.toLowerCase().includes(q))
      .slice(0, 12);
  }, [studentQuery, students]);

  const tabs: { key: SettingsTab; label: string; icon: LucideIcon; badge?: number; dirty?: boolean }[] = [
    { key: "rates", label: "Điểm & Tokens", icon: Star, dirty: canEditConfig && ratesDirty },
    { key: "lb", label: "Thưởng BXH", icon: Trophy, dirty: canEditConfig && lbDirty },
    { key: "rewards", label: "Phần thưởng", icon: Gift, badge: rewards.length },
    { key: "approvals", label: "Duyệt đổi thưởng", icon: Coins, badge: pendingCount },
    { key: "mochi", label: "Mochi RL", icon: Brain },
  ];

  const anyDirty = canEditConfig && (ratesDirty || lbDirty);

  return (
    <div className="mx-auto max-w-[1440px] space-y-4 pb-16">
      <TopbarMeta>
        <span className="inline-flex items-center gap-2 whitespace-nowrap text-xs tabular-nums text-muted-foreground">
          <span>
            <strong className="font-semibold text-foreground">{TOTAL_TOKEN_KEYS}</strong> token ·{" "}
            <strong className="font-semibold text-foreground">{TOTAL_XP_KEYS}</strong> XP
          </span>
          <span className="opacity-35">·</span>
          <span>
            <strong className="font-semibold text-foreground">{rewards.length}</strong> phần thưởng
          </span>
          <span className="opacity-35">·</span>
          <span className={cn(pendingCount > 0 && "font-medium text-amber-700 dark:text-amber-400")}>
            <strong className="font-semibold">{pendingCount}</strong> chờ duyệt
          </span>
          {anyDirty && (
            <>
              <span className="opacity-35">·</span>
              <span className="inline-flex items-center gap-1 font-medium text-amber-700 dark:text-amber-400">
                <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
                Chưa lưu
              </span>
            </>
          )}
        </span>
      </TopbarMeta>

      <TopbarActions className="justify-between sm:justify-end">
        <Link
          to="/tokens"
          className={cn(buttonVariants({ variant: "outline", size: "sm" }), "h-8 gap-1.5 rounded-md px-2.5 text-xs")}
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Ví & Hộp quà
        </Link>

        {tab === "rates" && canEditConfig && (
          <Button
            size="sm"
            onClick={saveRates}
            disabled={savingRates || !ratesDirty}
            className="h-8 gap-1.5 rounded-md px-3 text-xs"
          >
            {savingRates ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
            Lưu cấu hình
          </Button>
        )}

        {tab === "lb" && canEditConfig && (
          <Button
            size="sm"
            onClick={saveLbRewards}
            disabled={savingLb || !lbDirty}
            className="h-8 gap-1.5 rounded-md px-3 text-xs"
          >
            {savingLb ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
            Lưu thưởng BXH
          </Button>
        )}

        {tab === "rewards" && canEditConfig && (
          <Button size="sm" onClick={openCreateReward} className="h-8 gap-1.5 rounded-md px-3 text-xs">
            <Plus className="h-3.5 w-3.5" />
            Thêm phần thưởng
          </Button>
        )}

        {tab === "approvals" && (
          <Button
            size="sm"
            variant="outline"
            onClick={() => void loadRedemptions(redemptionFilter)}
            disabled={loadingRedemptions}
            className="h-8 gap-1.5 rounded-md px-2.5 text-xs"
          >
            <RefreshCw className={cn("h-3.5 w-3.5", loadingRedemptions && "animate-spin")} />
            Tải lại
          </Button>
        )}
      </TopbarActions>

      {/* Compact 4-cell KPI strip matching /tokens */}
      <Card className="p-0">
        <div className="grid grid-cols-2 sm:grid-cols-4">
          <div className="flex flex-col justify-center border-b border-r border-border px-4 py-3 sm:border-b-0">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
              <span className="grid h-5 w-5 place-items-center rounded-md bg-amber-500/15 text-amber-600 dark:text-amber-400">
                <Star className="h-3.5 w-3.5" />
              </span>
              Mức thưởng hoạt động
            </span>
            <p className="mt-1 text-xl font-semibold tabular-nums tracking-tight text-foreground">
              {TOTAL_TOKEN_KEYS + TOTAL_XP_KEYS}
            </p>
            <p className="text-[11px] text-muted-foreground">
              {TOTAL_TOKEN_KEYS} token · {TOTAL_XP_KEYS} XP · 2 streak
            </p>
          </div>

          <button
            type="button"
            onClick={() => setTab("lb")}
            className="flex flex-col justify-center border-b border-border px-4 py-3 text-left transition-colors hover:bg-muted/35 sm:border-b-0 sm:border-r"
          >
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
              <span className="grid h-5 w-5 place-items-center rounded-md bg-violet-500/15 text-violet-600 dark:text-violet-400">
                <Trophy className="h-3.5 w-3.5" />
              </span>
              Thưởng BXH Top 1
            </span>
            <p className="mt-1 text-xl font-semibold tabular-nums tracking-tight text-foreground">
              {lbRewards ? (lbRewards.dailyTop3[0] ?? 0).toLocaleString("vi-VN") : "—"}
              {lbRewards && <span className="ml-1 text-xs font-normal text-muted-foreground">T/ngày</span>}
            </p>
            <p className="text-[11px] text-muted-foreground tabular-nums">
              {lbRewards
                ? `Top 1 tuần: ${(lbRewards.weeklyTop3[0] ?? 0).toLocaleString("vi-VN")} tokens`
                : canEditConfig
                ? "Đang tải..."
                : "Chỉ Giáo viên / Admin"}
            </p>
          </button>

          <button
            type="button"
            onClick={() => setTab("rewards")}
            className="flex flex-col justify-center border-r border-border px-4 py-3 text-left transition-colors hover:bg-muted/35"
          >
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
              <span className="grid h-5 w-5 place-items-center rounded-md bg-sky-500/15 text-sky-600 dark:text-sky-400">
                <Gift className="h-3.5 w-3.5" />
              </span>
              Phần thưởng cửa hàng
            </span>
            <p className="mt-1 text-xl font-semibold tabular-nums tracking-tight text-foreground">
              {rewards.length.toLocaleString("vi-VN")}
            </p>
            <p className="text-[11px] text-muted-foreground tabular-nums">
              {rewardStats.virtual} ảo · {rewardStats.physical} vật lý
            </p>
          </button>

          <button
            type="button"
            onClick={() => setTab("approvals")}
            className="flex flex-col justify-center px-4 py-3 text-left transition-colors hover:bg-muted/35"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                <span
                  className={cn(
                    "grid h-5 w-5 place-items-center rounded-md",
                    pendingCount > 0
                      ? "bg-rose-500/15 text-rose-600 dark:text-rose-400"
                      : "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400",
                  )}
                >
                  <Coins className="h-3.5 w-3.5" />
                </span>
                Đơn chờ duyệt
              </span>
              {pendingCount > 0 && (
                <span className="rounded-full bg-rose-500/10 px-1.5 py-px text-[10px] font-semibold text-rose-700 dark:text-rose-400">
                  Cần xử lý
                </span>
              )}
            </div>
            <p className="mt-1 text-xl font-semibold tabular-nums tracking-tight text-foreground">
              {pendingCount.toLocaleString("vi-VN")}
            </p>
            <p className="text-[11px] text-muted-foreground">
              {pendingCount > 0 ? "Nhấn để xem và duyệt" : "Không có yêu cầu tồn đọng"}
            </p>
          </button>
        </div>
      </Card>

      {/* Single-line underline tab navigation matching /tokens */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border">
        <nav className="-mb-px flex items-center gap-1 overflow-x-auto no-scrollbar" aria-label="Mục cấu hình Gamification">
          {tabs.map(({ key, label, icon: Icon, badge, dirty }) => {
            const active = tab === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => setTab(key)}
                className={cn(
                  "relative inline-flex shrink-0 items-center gap-1.5 border-b-2 px-3 py-2.5 text-xs font-medium transition-colors focus:outline-none focus-visible:rounded-t-md focus-visible:ring-2 focus-visible:ring-ring/40 sm:text-[13px]",
                  active
                    ? "border-primary text-foreground"
                    : "border-transparent text-muted-foreground hover:border-border hover:text-foreground",
                )}
              >
                <Icon className={cn("h-4 w-4", active ? "text-primary" : "text-muted-foreground/80")} />
                <span>{label}</span>
                {dirty && <span className="h-1.5 w-1.5 rounded-full bg-amber-500" title="Có thay đổi chưa lưu" />}
                {badge !== undefined && badge > 0 && (
                  <span
                    className={cn(
                      "inline-flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[10px] font-bold tabular-nums",
                      key === "approvals"
                        ? "bg-rose-500 text-white"
                        : "bg-muted text-muted-foreground",
                    )}
                  >
                    {badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {!canEditConfig && (
          <span className="mb-1.5 inline-flex items-center gap-1 rounded-full bg-muted px-2.5 py-0.5 text-[11px] font-medium text-muted-foreground">
            <Lock className="h-3 w-3" /> Trợ giảng: chỉ xem cấu hình · được cấp token & duyệt đơn
          </span>
        )}
      </div>

      {/* ── RATES TAB ── */}
      {tab === "rates" &&
        (loadingInit || !rateDraft ? (
          <div className="grid gap-4 xl:grid-cols-12">
            <div className="h-[460px] rounded-xl border border-border bg-card skeleton-shimmer xl:col-span-7" />
            <div className="space-y-4 xl:col-span-5">
              <div className="h-64 rounded-xl border border-border bg-card skeleton-shimmer" />
              <div className="h-44 rounded-xl border border-border bg-card skeleton-shimmer" />
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="grid items-start gap-4 xl:grid-cols-12">
              {/* Left: Tokens earning table grouped logically */}
              <Card className="p-0 xl:col-span-7">
                <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-3">
                  <div className="flex items-center gap-2">
                    <span className="grid h-7 w-7 place-items-center rounded-lg bg-amber-500/15 text-amber-600 dark:text-amber-400">
                      <Coins className="h-4 w-4" />
                    </span>
                    <div>
                      <h2 className="text-sm font-semibold text-foreground">Mức thưởng Tokens</h2>
                      <p className="text-[11px] text-muted-foreground">
                        Tiền tệ đổi thưởng & mở gói thẻ, khích lệ mọi hoạt động học tập
                      </p>
                    </div>
                  </div>
                  <span className="text-[11px] font-medium tabular-nums text-muted-foreground">
                    {TOTAL_TOKEN_KEYS} mục
                  </span>
                </div>

                <div className="divide-y divide-border">
                  {TOKEN_GROUPS.map((group) => (
                    <div key={group.title} className="px-4 py-3">
                      <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                        {group.title}
                      </p>
                      <div className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
                        {group.items.map(({ key, label, unit }) => {
                          const val = rateDraft.tokens[key] ?? 0;
                          const changed = (rates?.tokens[key] ?? 0) !== val;
                          return (
                            <label
                              key={key}
                              className="flex items-center justify-between gap-3 rounded-lg py-0.5 text-sm"
                            >
                              <span className="inline-flex min-w-0 items-center gap-1.5 truncate text-[13px] text-foreground/90">
                                <span className="truncate">{label}</span>
                                {changed && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-500" />}
                              </span>
                              <div className="relative flex w-24 shrink-0 items-center">
                                <Input
                                  type="number"
                                  min={0}
                                  step={key === "reviewTokensMultiplier" ? "any" : 1}
                                  disabled={!canEditConfig}
                                  className={cn(
                                    "h-8 pr-6 text-right text-xs font-medium tabular-nums",
                                    changed && "border-amber-500/60 bg-amber-500/5",
                                  )}
                                  value={val}
                                  onChange={(e) => updateRate("tokens", key, Number(e.target.value))}
                                />
                                <span className="pointer-events-none absolute right-2 text-[11px] text-muted-foreground">
                                  {unit || "T"}
                                </span>
                              </div>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </Card>

              {/* Right rail: XP + Streak + Manual Grant */}
              <div className="space-y-4 xl:col-span-5">
                <Card className="p-0">
                  <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-3">
                    <div className="flex items-center gap-2">
                      <span className="grid h-7 w-7 place-items-center rounded-lg bg-violet-500/15 text-violet-600 dark:text-violet-400">
                        <Star className="h-4 w-4" />
                      </span>
                      <div>
                        <h2 className="text-sm font-semibold text-foreground">Điểm kinh nghiệm (XP)</h2>
                        <p className="text-[11px] text-muted-foreground">Dùng để xếp hạng BXH và lên cấp</p>
                      </div>
                    </div>
                  </div>
                  <div className="grid gap-x-5 gap-y-2 p-4 sm:grid-cols-2 xl:grid-cols-1">
                    {Object.entries(XP_LABELS).map(([key, label]) => {
                      const val = rateDraft.xp[key] ?? 0;
                      const changed = (rates?.xp[key] ?? 0) !== val;
                      return (
                        <label key={key} className="flex items-center justify-between gap-3 py-0.5">
                          <span className="inline-flex min-w-0 items-center gap-1.5 truncate text-[13px] text-foreground/90">
                            <span className="truncate">{label}</span>
                            {changed && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-500" />}
                          </span>
                          <div className="relative flex w-24 shrink-0 items-center">
                            <Input
                              type="number"
                              min={0}
                              disabled={!canEditConfig}
                              className={cn(
                                "h-8 pr-7 text-right text-xs font-medium tabular-nums",
                                changed && "border-amber-500/60 bg-amber-500/5",
                              )}
                              value={val}
                              onChange={(e) => updateRate("xp", key, Number(e.target.value))}
                            />
                            <span className="pointer-events-none absolute right-2 text-[10px] text-muted-foreground">
                              XP
                            </span>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                </Card>

                <Card className="p-0">
                  <div className="flex items-center gap-2 border-b border-border px-4 py-3">
                    <span className="grid h-7 w-7 place-items-center rounded-lg bg-orange-500/15 text-orange-600 dark:text-orange-400">
                      <Flame className="h-4 w-4" />
                    </span>
                    <div>
                      <h2 className="text-sm font-semibold text-foreground">Streak & Khiên</h2>
                      <p className="text-[11px] text-muted-foreground">Quy tắc tính ngày học và bắc cầu qua ngày nghỉ</p>
                    </div>
                  </div>
                  <div className="space-y-2.5 p-4">
                    <label
                      className="flex items-center justify-between gap-3"
                      title="Số phút active tối thiểu trong ngày để được tính là ngày học thật"
                    >
                      <span className="inline-flex items-center gap-1.5 text-[13px] text-foreground/90">
                        Phút học tối thiểu / ngày
                        {(rates?.streak?.minActiveMinutes ?? 3) !== (rateDraft.streak?.minActiveMinutes ?? 3) && (
                          <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
                        )}
                      </span>
                      <div className="relative flex w-28 shrink-0 items-center">
                        <Input
                          type="number"
                          min={0}
                          max={60}
                          disabled={!canEditConfig}
                          className="h-8 pr-11 text-right text-xs font-medium tabular-nums"
                          value={rateDraft.streak?.minActiveMinutes ?? 3}
                          onChange={(e) => updateRate("streak", "minActiveMinutes", Number(e.target.value))}
                        />
                        <span className="pointer-events-none absolute right-2 text-[10px] text-muted-foreground">
                          phút
                        </span>
                      </div>
                    </label>
                    <label
                      className="flex items-center justify-between gap-3"
                      title="Khiên chỉ tự bắc cầu các ngày nghỉ trong N ngày gần nhất"
                    >
                      <span className="inline-flex items-center gap-1.5 text-[13px] text-foreground/90">
                        Bắc cầu tối đa
                        {(rates?.streak?.bridgeLookbackDays ?? 14) !== (rateDraft.streak?.bridgeLookbackDays ?? 14) && (
                          <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
                        )}
                      </span>
                      <div className="relative flex w-28 shrink-0 items-center">
                        <Input
                          type="number"
                          min={0}
                          max={365}
                          disabled={!canEditConfig}
                          className="h-8 pr-11 text-right text-xs font-medium tabular-nums"
                          value={rateDraft.streak?.bridgeLookbackDays ?? 14}
                          onChange={(e) => updateRate("streak", "bridgeLookbackDays", Number(e.target.value))}
                        />
                        <span className="pointer-events-none absolute right-2 text-[10px] text-muted-foreground">
                          ngày
                        </span>
                      </div>
                    </label>
                    <p className="rounded-lg bg-muted/50 px-3 py-2 text-[11px] leading-relaxed text-muted-foreground">
                      Học sinh vào học dưới ngưỡng phút vẫn được bảo vệ chuỗi miễn phí (không tốn khiên). Đặt “Bắc cầu tối đa” = 0 để tắt tự bắc cầu.
                    </p>
                  </div>
                </Card>

                {/* Manual token grant */}
                <Card className="p-0">
                  <div className="flex items-center gap-2 border-b border-border px-4 py-3">
                    <span className="grid h-7 w-7 place-items-center rounded-lg bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                      <UserPlus className="h-4 w-4" />
                    </span>
                    <div>
                      <h2 className="text-sm font-semibold text-foreground">Cấp / trừ tokens thủ công</h2>
                      <p className="text-[11px] text-muted-foreground">Nhập số dương để thưởng, số âm để trừ</p>
                    </div>
                  </div>
                  <div className="space-y-3 p-4">
                    <div ref={grantFieldRef} className="space-y-1">
                      <label className="text-[11px] font-medium text-muted-foreground">Học sinh</label>
                      {grantStudent ? (
                        <div className="flex h-9 items-center gap-2 rounded-lg border border-border bg-muted/30 px-2.5 text-sm">
                          <StudentName
                            fullName={grantStudent.fullName}
                            nickname={grantStudent.nickname}
                            className="min-w-0 flex-1"
                            primaryClassName="text-xs font-medium"
                          />
                          <span className="hidden truncate text-[11px] text-muted-foreground sm:inline">
                            {grantStudent.email}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setGrantStudent(null);
                              setStudentQuery("");
                            }}
                            className="rounded p-0.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                            aria-label="Bỏ chọn học sinh"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ) : (
                        <div className="relative">
                          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                          <Input
                            value={studentQuery}
                            onChange={(e) => {
                              setStudentQuery(e.target.value);
                              openStudentDropdown();
                            }}
                            onFocus={openStudentDropdown}
                            placeholder="Tìm tên hoặc email học sinh..."
                            className="h-9 pl-8 text-xs"
                          />
                        </div>
                      )}
                    </div>

                    <div className="grid grid-cols-12 gap-2.5">
                      <div className="col-span-4 space-y-1">
                        <label className="text-[11px] font-medium text-muted-foreground">Số lượng</label>
                        <Input
                          type="number"
                          value={grantAmount}
                          onChange={(e) => setGrantAmount(Number(e.target.value) || 0)}
                          className="h-9 text-right text-xs font-semibold tabular-nums"
                        />
                      </div>
                      <div className="col-span-8 space-y-1">
                        <label className="text-[11px] font-medium text-muted-foreground">Lý do</label>
                        <Input
                          value={grantReason}
                          onChange={(e) => setGrantReason(e.target.value)}
                          placeholder="VD: thưởng thi đua, phát biểu tốt"
                          className="h-9 text-xs"
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1">
                        {GRANT_PRESETS.map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => setGrantAmount((prev) => prev + preset)}
                            className={cn(
                              "h-6 rounded-md border px-2 text-[11px] font-medium tabular-nums transition-colors",
                              preset > 0
                                ? "border-border bg-background text-foreground hover:border-emerald-500/40 hover:bg-emerald-500/10 hover:text-emerald-700 dark:hover:text-emerald-400"
                                : "border-border bg-background text-muted-foreground hover:border-rose-500/40 hover:bg-rose-500/10 hover:text-rose-700 dark:hover:text-rose-400",
                            )}
                          >
                            {preset > 0 ? `+${preset}` : `−${Math.abs(preset)}`}
                          </button>
                        ))}
                      </div>
                      <Button
                        size="sm"
                        onClick={grantTokens}
                        disabled={granting || !grantStudent || !grantAmount}
                        className="h-8 gap-1.5 text-xs"
                      >
                        {granting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
                        {grantAmount < 0 ? "Trừ tokens" : "Cấp tokens"}
                      </Button>
                    </div>

                    {grantResult && (
                      <div className="flex items-center justify-between gap-2 rounded-lg border border-emerald-500/25 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-800 dark:text-emerald-300">
                        <span>
                          Đã {grantResult.delta > 0 ? "cấp" : "trừ"}{" "}
                          <strong className="tabular-nums">{Math.abs(grantResult.delta).toLocaleString("vi-VN")}T</strong>{" "}
                          cho <strong>{grantResult.name}</strong>
                        </span>
                        <span className="shrink-0 font-semibold tabular-nums">
                          Số dư: {grantResult.balance.toLocaleString("vi-VN")}
                        </span>
                      </div>
                    )}
                  </div>
                </Card>
              </div>
            </div>

            {canEditConfig && ratesDirty && (
              <Card className="flex-col gap-3 border-amber-500/40 bg-amber-500/5 px-4 py-2.5 sm:flex-row sm:items-center sm:justify-between">
                <span className="inline-flex min-w-0 flex-1 items-center gap-2 text-xs font-medium text-foreground">
                  <span className="h-2 w-2 shrink-0 rounded-full bg-amber-500" />
                  Bạn có thay đổi chưa được lưu trong cấu hình điểm & tokens.
                </span>
                <div className="flex shrink-0 items-center gap-2">
                  <Button variant="outline" size="sm" onClick={resetRates} disabled={savingRates} className="h-8 gap-1 text-xs">
                    <RotateCcw className="h-3.5 w-3.5" /> Hoàn tác
                  </Button>
                  <Button size="sm" onClick={saveRates} disabled={savingRates} className="h-8 gap-1.5 text-xs">
                    {savingRates ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                    Lưu cấu hình
                  </Button>
                </div>
              </Card>
            )}
          </div>
        ))}

      {/* Portal-rendered student dropdown so Card overflow-hidden cannot clip it */}
      {dropdownPos &&
        !grantStudent &&
        createPortal(
          <div
            ref={grantDropdownRef}
            className="fixed z-50 overflow-y-auto rounded-lg border border-border bg-card p-1 shadow-lg"
            style={{
              top: dropdownPos.top,
              left: dropdownPos.left,
              width: dropdownPos.width,
              maxHeight: dropdownPos.maxHeight,
            }}
          >
            {filteredStudents.length === 0 ? (
              <p className="p-3 text-center text-xs text-muted-foreground">Không tìm thấy học sinh phù hợp</p>
            ) : (
              filteredStudents.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onMouseDown={() => {
                    setGrantStudent(s);
                    setDropdownPos(null);
                    setStudentQuery("");
                  }}
                  className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-xs transition-colors hover:bg-muted"
                >
                  <StudentName
                    fullName={s.fullName}
                    nickname={s.nickname}
                    className="min-w-0 flex-1"
                    primaryClassName="text-xs font-medium"
                  />
                  <span className="truncate text-[11px] text-muted-foreground">{s.email}</span>
                </button>
              ))
            )}
          </div>,
          document.body,
        )}

      {/* ── LEADERBOARD REWARDS TAB ── */}
      {tab === "lb" &&
        (!canEditConfig ? (
          <Card className="items-center justify-center gap-2 p-10 text-center">
            <Lock className="h-6 w-6 text-muted-foreground/60" />
            <p className="text-sm font-medium text-foreground">Chỉ Giáo viên hoặc Quản trị viên được xem & chỉnh thưởng BXH</p>
            <p className="text-xs text-muted-foreground">
              Bạn vẫn có thể cấp/trừ tokens thủ công và duyệt yêu cầu đổi thưởng ở các tab tương ứng.
            </p>
          </Card>
        ) : !lbDraft ? (
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="h-44 rounded-xl border border-border bg-card skeleton-shimmer" />
            <div className="h-44 rounded-xl border border-border bg-card skeleton-shimmer" />
          </div>
        ) : (
          <div className="space-y-4">
            <div className="grid gap-4 lg:grid-cols-2">
              {(
                [
                  {
                    field: "dailyTop3" as const,
                    title: "Thưởng Top 3 mỗi ngày",
                    desc: "Phân phối tokens cho Top 3 bảng xếp hạng XP trong ngày.",
                    suffix: "ngày",
                  },
                  {
                    field: "weeklyTop3" as const,
                    title: "Thưởng Top 3 tuần",
                    desc: "Trao thưởng vào Chủ Nhật cho Top 3 bảng xếp hạng XP trong tuần.",
                    suffix: "tuần",
                  },
                ]
              ).map(({ field, title, desc, suffix }) => {
                const values = lbDraft[field];
                const total = values.reduce((s, v) => s + (Number(v) || 0), 0);
                return (
                  <Card key={field} className="p-0">
                    <div className="flex items-start justify-between gap-2 border-b border-border px-4 py-3">
                      <div className="flex items-center gap-2">
                        <span className="grid h-7 w-7 place-items-center rounded-lg bg-amber-500/15 text-amber-600 dark:text-amber-400">
                          <Trophy className="h-4 w-4" />
                        </span>
                        <div>
                          <h2 className="text-sm font-semibold text-foreground">{title}</h2>
                          <p className="text-[11px] text-muted-foreground">{desc}</p>
                        </div>
                      </div>
                      <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium tabular-nums text-muted-foreground">
                        Tổng {total.toLocaleString("vi-VN")}T
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-3 p-4">
                      {[0, 1, 2].map((i) => {
                        const accent =
                          i === 0
                            ? "border-amber-500/40 bg-amber-500/5 text-amber-700 dark:text-amber-400"
                            : i === 1
                            ? "border-border bg-muted/40 text-foreground"
                            : "border-orange-500/30 bg-orange-500/5 text-orange-700 dark:text-orange-400";
                        return (
                          <div key={i} className={cn("rounded-lg border p-3", accent)}>
                            <div className="mb-2 flex items-center gap-1 text-xs font-semibold">
                              {i === 0 ? <Crown className="h-3.5 w-3.5 text-amber-500" /> : <Medal className="h-3.5 w-3.5" />}
                              Top {i + 1} {suffix}
                            </div>
                            <div className="relative flex items-center">
                              <Input
                                type="number"
                                min={0}
                                value={values[i] ?? 0}
                                onChange={(e) => {
                                  const next = [...values];
                                  next[i] = Math.max(0, Math.round(Number(e.target.value) || 0));
                                  setLbDraft({ ...lbDraft, [field]: next });
                                }}
                                className="h-9 bg-background pr-11 text-right text-sm font-semibold tabular-nums"
                              />
                              <span className="pointer-events-none absolute right-2 text-[10px] text-muted-foreground">
                                tokens
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </Card>
                );
              })}
            </div>

            <Card className="flex-col gap-3 px-4 py-3 md:flex-row md:items-center md:justify-between">
              <p className="min-w-0 flex-1 text-xs leading-relaxed text-muted-foreground">
                Ngoài ra, bảng <strong className="text-foreground">Top Tokens</strong> và{" "}
                <strong className="text-foreground">Top Chuỗi</strong> tự động trao 20 → 2 tokens/ngày cho Top 10 khi học sinh mở trang{" "}
                <Link to="/leaderboard" className="font-medium text-primary hover:underline">
                  Bảng xếp hạng
                </Link>
                .
              </p>
              <div className="flex shrink-0 flex-wrap items-center gap-2">
                {lbDirty && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setLbDraft(lbRewards)}
                    disabled={savingLb}
                    className="h-8 gap-1 text-xs"
                  >
                    <RotateCcw className="h-3.5 w-3.5" /> Hoàn tác
                  </Button>
                )}
                <Button size="sm" onClick={saveLbRewards} disabled={savingLb || !lbDirty} className="h-8 gap-1.5 text-xs">
                  {savingLb ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                  Lưu thưởng BXH
                </Button>
                {isAdmin && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={distributeLeaderboardRewards}
                    disabled={distributingLb}
                    className="h-8 gap-1.5 text-xs"
                  >
                    {distributingLb ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                    Phát thưởng hôm nay
                  </Button>
                )}
              </div>
            </Card>

            {distributeResults !== null && (
              <Card className="p-4">
                <p className="text-xs font-semibold text-foreground">
                  {distributeResults.length > 0
                    ? `Kết quả phát thưởng (${distributeResults.length} mục):`
                    : "Tất cả phần thưởng BXH hợp lệ hôm nay đã được phát trước đó (hoặc chưa có học sinh đạt XP)."}
                </p>
                {distributeResults.length > 0 && (
                  <ul className="mt-2 space-y-1 text-xs text-muted-foreground">
                    {distributeResults.map((line, idx) => (
                      <li key={idx} className="flex items-center gap-1.5">
                        <Check className="h-3.5 w-3.5 text-emerald-500" />
                        <span>{line}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
            )}
          </div>
        ))}

      {/* ── REWARDS TAB ── */}
      {tab === "rewards" && (
        <div className="space-y-4">
          {formOpen && canEditConfig && (
            <div ref={rewardFormRef}>
              <Card className="border-primary/30 p-0">
                <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-3">
                  <h2 className="text-sm font-semibold text-foreground">
                    {editingRewardId ? "Chỉnh sửa phần thưởng" : "Thêm phần thưởng mới"}
                  </h2>
                  <button
                    type="button"
                    onClick={closeRewardForm}
                    className="rounded-md p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                    aria-label="Đóng biểu mẫu"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
                <div className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-3">
                  <div className="space-y-1 sm:col-span-2 lg:col-span-1">
                    <label className="text-[11px] font-medium text-muted-foreground">Tên phần thưởng</label>
                    <Input
                      value={rewardForm.name}
                      onChange={(e) => setRewardForm({ ...rewardForm, name: e.target.value })}
                      placeholder="VD: Khiên bảo vệ chuỗi"
                      className="h-9 text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-medium text-muted-foreground">Giá (tokens)</label>
                    <Input
                      type="number"
                      min={1}
                      value={rewardForm.tokenCost}
                      onChange={(e) => setRewardForm({ ...rewardForm, tokenCost: Number(e.target.value) || 0 })}
                      className="h-9 text-xs tabular-nums"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-medium text-muted-foreground">Tồn kho (để trống = ∞)</label>
                    <Input
                      type="number"
                      min={0}
                      value={rewardForm.stock}
                      onChange={(e) => setRewardForm({ ...rewardForm, stock: e.target.value })}
                      placeholder="∞"
                      className="h-9 text-xs tabular-nums"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-[11px] font-medium text-muted-foreground">Loại</label>
                    <select
                      className="h-9 w-full rounded-lg border border-input bg-background px-2.5 text-xs text-foreground outline-none focus:border-ring"
                      value={rewardForm.type}
                      onChange={(e) => {
                        const nextType = e.target.value === "physical" ? "physical" : "virtual";
                        setRewardForm({
                          ...rewardForm,
                          type: nextType,
                          autoFulfill: nextType === "virtual",
                          category: nextType === "physical" ? "physical" : rewardForm.category === "physical" ? "virtual" : rewardForm.category,
                        });
                      }}
                    >
                      <option value="virtual">Ảo (tự động giao)</option>
                      <option value="physical">Vật lý (cần duyệt tay)</option>
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label className="text-[11px] font-medium text-muted-foreground">Danh mục</label>
                    <select
                      className="h-9 w-full rounded-lg border border-input bg-background px-2.5 text-xs text-foreground outline-none focus:border-ring"
                      value={rewardForm.category}
                      onChange={(e) => setRewardForm({ ...rewardForm, category: e.target.value })}
                    >
                      {Object.entries(CATEGORY_LABELS).map(([val, label]) => (
                        <option key={val} value={val}>
                          {label}
                        </option>
                      ))}
                      {!CATEGORY_LABELS[rewardForm.category] && (
                        <option value={rewardForm.category}>{rewardForm.category}</option>
                      )}
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label className="text-[11px] font-medium text-muted-foreground">Biểu tượng (emoji)</label>
                    <div className="flex items-center gap-1.5">
                      <Input
                        value={rewardForm.icon}
                        onChange={(e) => setRewardForm({ ...rewardForm, icon: e.target.value })}
                        className="h-9 w-12 shrink-0 px-1 text-center text-base"
                      />
                      <div className="flex flex-1 items-center gap-1">
                        {QUICK_EMOJIS.map((emoji) => (
                          <button
                            key={emoji}
                            type="button"
                            onClick={() => setRewardForm({ ...rewardForm, icon: emoji })}
                            className={cn(
                              "grid h-8 w-8 shrink-0 place-items-center rounded-md border text-sm transition-colors",
                              rewardForm.icon === emoji
                                ? "border-primary bg-primary/10"
                                : "border-border bg-background hover:bg-muted",
                            )}
                          >
                            {emoji}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {rewardForm.type === "virtual" && (
                    <div className="space-y-1">
                      <label className="text-[11px] font-medium text-muted-foreground">
                        Tự động cộng tiện ích khi đổi
                      </label>
                      <div className="flex items-center gap-2">
                        <select
                          className="h-9 min-w-0 flex-1 rounded-lg border border-input bg-background px-2.5 text-xs text-foreground outline-none focus:border-ring"
                          value={rewardForm.perkMode}
                          onChange={(e) =>
                            setRewardForm({ ...rewardForm, perkMode: e.target.value as PerkMode })
                          }
                        >
                          <option value="none">Không tự cộng perk</option>
                          <option value="hint_credits">Cộng lượt gợi ý (hint_credits)</option>
                          <option value="streak_freeze">Cộng khiên chuỗi (streak_freeze)</option>
                          <option value="custom">Metadata JSON tùy chỉnh</option>
                        </select>
                        {(rewardForm.perkMode === "hint_credits" || rewardForm.perkMode === "streak_freeze") && (
                          <Input
                            type="number"
                            min={1}
                            aria-label="Số lượng tiện ích"
                            title="Số lượng cộng thêm"
                            value={rewardForm.perkAmount}
                            onChange={(e) =>
                              setRewardForm({ ...rewardForm, perkAmount: Math.max(1, Number(e.target.value) || 1) })
                            }
                            className="h-9 w-16 shrink-0 text-right text-xs tabular-nums"
                          />
                        )}
                      </div>
                      {rewardForm.perkMode === "custom" && (
                        <Input
                          value={rewardForm.customMetadata}
                          onChange={(e) => setRewardForm({ ...rewardForm, customMetadata: e.target.value })}
                          placeholder='{"perkType":"hint_credits","amount":5}'
                          className="mt-1.5 h-8 font-mono text-[11px]"
                        />
                      )}
                    </div>
                  )}

                  <div className={cn("space-y-1", rewardForm.type === "virtual" ? "sm:col-span-2" : "sm:col-span-2 lg:col-span-3")}>
                    <label className="text-[11px] font-medium text-muted-foreground">Mô tả ngắn</label>
                    <Input
                      value={rewardForm.description}
                      onChange={(e) => setRewardForm({ ...rewardForm, description: e.target.value })}
                      placeholder="Mô tả công dụng hoặc cách nhận phần thưởng..."
                      className="h-9 text-xs"
                    />
                  </div>
                </div>
                <div className="flex items-center justify-end gap-2 border-t border-border bg-muted/25 px-4 py-2.5">
                  <Button variant="outline" size="sm" onClick={closeRewardForm} disabled={savingReward} className="h-8 text-xs">
                    Hủy
                  </Button>
                  <Button size="sm" onClick={submitReward} disabled={savingReward} className="h-8 gap-1.5 text-xs">
                    {savingReward ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
                    {editingRewardId ? "Lưu thay đổi" : "Tạo phần thưởng"}
                  </Button>
                </div>
              </Card>
            </div>
          )}

          {/* Filter toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="relative min-w-[220px] max-w-xs flex-1">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={rewardSearch}
                onChange={(e) => setRewardSearch(e.target.value)}
                placeholder="Tìm tên, mô tả hoặc danh mục..."
                className="h-8 pl-8 pr-7 text-xs"
              />
              {rewardSearch && (
                <button
                  type="button"
                  onClick={() => setRewardSearch("")}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                  aria-label="Xóa tìm kiếm"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
            <div className="flex items-center gap-1">
              {(
                [
                  ["all", "Tất cả"],
                  ["virtual", "Ảo"],
                  ["physical", "Vật lý"],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setRewardTypeFilter(key)}
                  className={cn(
                    "h-7 rounded-md border px-2.5 text-xs font-medium transition-colors",
                    rewardTypeFilter === key
                      ? "border-primary/40 bg-primary/10 text-primary"
                      : "border-border bg-card text-muted-foreground hover:bg-muted/50 hover:text-foreground",
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <Card className="p-0">
            {filteredRewards.length === 0 ? (
              <div className="flex flex-col items-center gap-2 px-6 py-12 text-center">
                <Gift className="h-7 w-7 text-muted-foreground/45" />
                <p className="text-sm font-medium text-foreground">
                  {rewards.length === 0 ? "Chưa có phần thưởng nào trong cửa hàng" : "Không có phần thưởng khớp bộ lọc"}
                </p>
                <p className="text-xs text-muted-foreground">
                  {rewards.length === 0
                    ? "Tạo vật phẩm ảo (khiên chuỗi, lượt gợi ý) hoặc quà hiện vật để học sinh đổi bằng tokens."
                    : "Thử xóa từ khóa hoặc chuyển sang tab Tất cả."}
                </p>
                {rewards.length === 0 && canEditConfig && (
                  <Button size="sm" onClick={openCreateReward} className="mt-1 h-8 gap-1.5 text-xs">
                    <Plus className="h-3.5 w-3.5" /> Thêm phần thưởng đầu tiên
                  </Button>
                )}
              </div>
            ) : (
              <div className="divide-y divide-border">
                {filteredRewards.map((r) => {
                  const perkText = describePerk(r.metadata);
                  return (
                    <div
                      key={r.id}
                      className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-muted/25"
                    >
                      <div className="flex min-w-0 flex-1 items-center gap-3">
                        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-border bg-muted/40 text-xl">
                          {r.icon || "🎁"}
                        </span>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <p className="truncate text-[13px] font-semibold text-foreground">{r.name}</p>
                            <Badge variant="outline" className="text-[10px]">
                              {r.type === "physical" ? "Vật lý" : "Ảo"}
                            </Badge>
                            <Badge variant="secondary" className="text-[10px]">
                              {CATEGORY_LABELS[r.category] || r.category}
                            </Badge>
                            {perkText && (
                              <span className="rounded-full bg-emerald-500/10 px-2 py-px text-[10px] font-medium text-emerald-700 dark:text-emerald-400">
                                Tự cộng: {perkText}
                              </span>
                            )}
                          </div>
                          {r.description && (
                            <p className="mt-0.5 line-clamp-1 text-xs text-muted-foreground">{r.description}</p>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-4">
                        <div className="text-right tabular-nums">
                          <p className="inline-flex items-center gap-1 text-xs font-semibold text-foreground">
                            <Coins className="h-3.5 w-3.5 text-amber-500" />
                            {r.tokenCost.toLocaleString("vi-VN")}
                          </p>
                          <p className="text-[11px] text-muted-foreground">
                            {r.stock === null ? "Kho: ∞" : `Còn ${r.stock}`}
                          </p>
                        </div>

                        {canEditConfig && (
                          <div className="flex items-center gap-1">
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              onClick={() => openEditReward(r)}
                              title="Chỉnh sửa"
                              aria-label={`Chỉnh sửa ${r.name}`}
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              onClick={() => void deactivateReward(r)}
                              title="Ẩn phần thưởng"
                              aria-label={`Ẩn ${r.name}`}
                              className="text-muted-foreground hover:text-destructive"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </Card>
        </div>
      )}

      {/* ── APPROVALS TAB ── */}
      {tab === "approvals" && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-1">
            {(
              [
                ["pending", `Chờ duyệt (${pendingCount})`],
                ["completed", "Hoàn tất"],
                ["rejected", "Từ chối"],
                ["all", "Tất cả"],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => {
                  setRedemptionFilter(key);
                  setRejectingId(null);
                  setRejectNote("");
                }}
                className={cn(
                  "h-7 rounded-md border px-2.5 text-xs font-medium tabular-nums transition-colors",
                  redemptionFilter === key
                    ? "border-primary/40 bg-primary/10 text-primary"
                    : "border-border bg-card text-muted-foreground hover:bg-muted/50 hover:text-foreground",
                )}
              >
                {label}
              </button>
            ))}
          </div>

          <Card className="p-0">
            {loadingRedemptions ? (
              <div className="space-y-2 p-4">
                {[0, 1, 2].map((i) => (
                  <div key={i} className="h-14 rounded-lg bg-muted/50 skeleton-shimmer" />
                ))}
              </div>
            ) : redemptions.length === 0 ? (
              <div className="flex flex-col items-center gap-1.5 px-6 py-12 text-center">
                <Check className="h-7 w-7 text-muted-foreground/45" />
                <p className="text-sm font-medium text-foreground">
                  {redemptionFilter === "pending"
                    ? "Không có yêu cầu nào chờ duyệt"
                    : "Không có yêu cầu đổi thưởng trong mục này"}
                </p>
                <p className="text-xs text-muted-foreground">
                  Khi học sinh đổi quà vật lý hoặc vật phẩm cần xác nhận, yêu cầu sẽ hiện tại đây.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-border">
                {redemptions.map((r) => {
                  const busy = processingId === r.id;
                  const isRejecting = rejectingId === r.id;
                  return (
                    <div key={r.id} className="space-y-2.5 px-4 py-3">
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                        <div className="flex min-w-0 items-center gap-3">
                          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-border bg-muted/40 text-xl">
                            {r.reward.icon || "🎁"}
                          </span>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <p className="truncate text-[13px] font-semibold text-foreground">{r.reward.name}</p>
                              <RedemptionStatusBadge status={r.status} />
                            </div>
                            <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-xs text-muted-foreground">
                              <Link to={`/students/${r.user.id}`} className="hover:text-primary hover:underline">
                                <StudentName
                                  fullName={r.user.fullName}
                                  nickname={r.user.nickname}
                                  primaryClassName="text-xs font-medium text-foreground"
                                />
                              </Link>
                              <span>·</span>
                              <span className="font-medium tabular-nums text-foreground">
                                {r.tokenCost.toLocaleString("vi-VN")} tokens
                              </span>
                              <span>·</span>
                              <span className="tabular-nums">{fmtDate(r.createdAt)}</span>
                            </div>
                            {r.note && (
                              <p className="mt-1 text-xs italic text-muted-foreground">Ghi chú: “{r.note}”</p>
                            )}
                          </div>
                        </div>

                        {r.status === "pending" && (
                          <div className="flex shrink-0 items-center gap-1.5">
                            <Button
                              size="sm"
                              disabled={busy}
                              className="h-8 gap-1 text-xs"
                              onClick={() => void processRedemption(r.id, true)}
                            >
                              {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
                              Duyệt
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              disabled={busy}
                              className="h-8 gap-1 text-xs hover:border-destructive/40 hover:text-destructive"
                              onClick={() => {
                                setRejectingId(isRejecting ? null : r.id);
                                setRejectNote("");
                              }}
                            >
                              <X className="h-3.5 w-3.5" /> Từ chối
                            </Button>
                          </div>
                        )}
                      </div>

                      {isRejecting && r.status === "pending" && (
                        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-destructive/25 bg-destructive/5 p-2.5 sm:ml-[52px]">
                          <Input
                            value={rejectNote}
                            onChange={(e) => setRejectNote(e.target.value)}
                            placeholder="Lý do từ chối (tùy chọn) — tokens sẽ tự hoàn lại..."
                            className="h-8 min-w-[200px] flex-1 bg-background text-xs"
                          />
                          <Button
                            variant="destructive"
                            size="sm"
                            disabled={busy}
                            className="h-8 text-xs"
                            onClick={() => void processRedemption(r.id, false, rejectNote)}
                          >
                            Xác nhận từ chối
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            disabled={busy}
                            className="h-8 text-xs"
                            onClick={() => {
                              setRejectingId(null);
                              setRejectNote("");
                            }}
                          >
                            Hủy
                          </Button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </Card>
        </div>
      )}

      {/* ── MOCHI RL COHORT TAB ── */}
      {tab === "mochi" && <MochiCohortPanel />}
    </div>
  );
}
