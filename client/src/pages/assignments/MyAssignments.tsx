import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "react-router-dom";
import { usePersistedState } from "../../hooks/usePersistedState";
import { useAuthContext } from "../../contexts/AuthContext";
import { TopbarActions, TopbarMeta } from "../../contexts/TopbarSlotContext";
import { isStaff } from "../../lib/roles";
import api from "../../lib/api";
import { Button, buttonVariants } from "../../components/ui/button";
import { Card, CardContent } from "../../components/ui/card";
import { Input } from "../../components/ui/input";
import { Skeleton } from "../../components/ui/skeleton";
import { cn } from "../../lib/utils";
import { ErrorBoundary } from "../../components/ui/ErrorBoundary";
import {
  AlarmClock,
  Award,
  BookOpen,
  CheckCircle2,
  Circle,
  Code,
  ExternalLink,
  FileText,
  HelpCircle,
  ListChecks,
  Lock,
  PenLine,
  RefreshCw,
  Search,
  Sparkles,
  X,
} from "lucide-react";

type ItemType = "problem" | "quiz" | "lesson";
type AssignmentFilter = "todo" | "done" | "all";
type SortMode = "deadline" | "newest" | "title";

interface MyAssignmentItem {
  id: string;
  itemType: ItemType;
  problemId: string | null;
  quizId: string | null;
  lessonId: string | null;
  title: string;
  difficulty: string | null;
  courseTitle: string | null;
  linkPath: string;
  status: "not_started" | "attempting" | "passed";
  attempts: number;
  passed: boolean;
  isLate: boolean;
  closedAfterDeadline: boolean;
  scoreLabel: string | null;
}

interface MyAssignment {
  id: string;
  title: string;
  description: string | null;
  deadline: string | null;
  createdAt: string;
  submissionType: string;
  strictDeadline: boolean;
  rewardOnTime: boolean;
  expectedTokens: number;
  expectedXp: number;
  rewardedAt: string | null;
  completedAt: string | null;
  problem: { id: string; title: string; difficulty: string } | null;
  course: { id: string; title: string } | null;
  items: MyAssignmentItem[];
  completedItems: number;
  totalItems: number;
  attempts: number;
  firstAttemptAt: string | null;
  lastAttemptAt: string | null;
  status: "not_started" | "attempting" | "passed";
  isLate: boolean;
  overdue: boolean;
  locked: boolean;
}

function asArray<T>(data: unknown, key?: string): T[] {
  if (Array.isArray(data)) return data as T[];
  if (data && typeof data === "object" && key) {
    const inner = (data as Record<string, unknown>)[key];
    if (Array.isArray(inner)) return inner as T[];
  }
  return [];
}

function fmtDate(value?: string | null) {
  if (!value) return "—";
  return new Date(value).toLocaleString("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function relativeDeadline(deadline?: string | null, passed?: boolean): string | null {
  if (!deadline || passed) return null;
  const diffMs = new Date(deadline).getTime() - Date.now();
  const absHours = Math.abs(diffMs) / 3600000;
  if (diffMs >= 0) {
    if (absHours < 1) return "Sắp hết hạn";
    if (absHours < 24) return `Còn ${Math.ceil(absHours)} giờ`;
    return `Còn ${Math.ceil(absHours / 24)} ngày`;
  }
  if (absHours < 24) return `Quá hạn ${Math.max(1, Math.floor(absHours))} giờ`;
  return `Quá hạn ${Math.floor(absHours / 24)} ngày`;
}

function difficultyLabel(d?: string | null) {
  if (!d) return "";
  const map: Record<string, string> = { easy: "Dễ", medium: "Trung bình", hard: "Khó" };
  return map[d] ?? d;
}

function ItemTypeIcon({ type, className = "h-3.5 w-3.5" }: { type: ItemType; className?: string }) {
  if (type === "quiz") return <HelpCircle className={className} />;
  if (type === "lesson") return <FileText className={className} />;
  return <Code className={className} />;
}

function singleItemActionLabel(item: MyAssignmentItem, status: MyAssignment["status"], locked: boolean) {
  if (locked) return "Luyện thêm";
  if (status === "passed") {
    if (item.itemType === "quiz") return "Xem lại quiz";
    if (item.itemType === "lesson") return "Xem lại bài";
    return "Xem đề";
  }
  if (status === "attempting") return "Làm tiếp";
  if (item.itemType === "quiz") return "Làm quiz";
  if (item.itemType === "lesson") return "Học bài";
  return "Vào làm bài";
}

function StatusChip({ a }: { a: MyAssignment }) {
  if (a.status === "passed") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
        <CheckCircle2 className="h-3 w-3" /> Đã đạt{a.isLate ? " (muộn)" : ""}
      </span>
    );
  }
  if (a.status === "attempting") {
    const label = a.totalItems > 1 ? `Đang làm · ${a.completedItems}/${a.totalItems}` : `Đang làm · ${a.attempts} lượt`;
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium text-amber-700 dark:text-amber-400">
        <PenLine className="h-3 w-3" /> {label}
        {a.isLate ? " (muộn)" : ""}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
      <Circle className="h-3 w-3" /> Chưa làm
    </span>
  );
}

export default function MyAssignments() {
  const navigate = useNavigate();
  const { user } = useAuthContext();
  const staff = isStaff(user?.role);
  const [filter, setFilter] = usePersistedState<AssignmentFilter>("my-assignments:filter", "todo");
  const [search, setSearch] = useState("");
  const [sortBy, setSortBy] = useState<SortMode>("deadline");

  const { data, isLoading, isFetching, isError, error, refetch } = useQuery<MyAssignment[]>({
    queryKey: ["assignments", "mine"],
    queryFn: () => api.get("/assignments/mine").then((r) => asArray<MyAssignment>(r.data)),
    enabled: !staff,
    retry: (count, err: any) => err?.response?.status !== 403 && count < 2,
  });

  const stats = useMemo(() => {
    const all = data ?? [];
    let todo = 0;
    let done = 0;
    let overdue = 0;
    let potentialTokens = 0;
    let potentialXp = 0;
    for (const a of all) {
      if (a.status === "passed") {
        done++;
      } else {
        todo++;
        if (a.overdue || a.locked) overdue++;
        if (a.rewardOnTime && !a.rewardedAt && !a.isLate && !a.locked) {
          potentialTokens += a.expectedTokens || 0;
          potentialXp += a.expectedXp || 0;
        }
      }
    }
    return { todo, done, all: all.length, overdue, potentialTokens, potentialXp };
  }, [data]);

  const rows = useMemo(() => {
    const all = data ?? [];
    const q = search.trim().toLowerCase();
    const list = all.filter((a) => {
      if (filter === "todo" && a.status === "passed") return false;
      if (filter === "done" && a.status !== "passed") return false;
      if (!q) return true;
      return (
        a.title.toLowerCase().includes(q) ||
        (a.description?.toLowerCase().includes(q) ?? false) ||
        (a.course?.title.toLowerCase().includes(q) ?? false) ||
        a.items?.some((it) => it.title.toLowerCase().includes(q))
      );
    });
    return [...list].sort((a, b) => {
      if (sortBy === "title") return a.title.localeCompare(b.title, "vi");
      if (sortBy === "newest") return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      // deadline: soonest first, missing deadlines last
      const da = a.deadline ? new Date(a.deadline).getTime() : Number.POSITIVE_INFINITY;
      const db = b.deadline ? new Date(b.deadline).getTime() : Number.POSITIVE_INFINITY;
      if (da !== db) return da - db;
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });
  }, [data, filter, search, sortBy]);

  return (
    <ErrorBoundary>
      <div className="mx-auto max-w-[1440px] space-y-4">
        {!staff && (
          <TopbarMeta>
            <span className="inline-flex items-center gap-2 whitespace-nowrap text-xs tabular-nums text-muted-foreground">
              <span>
                <strong className="font-semibold text-foreground">{stats.todo}</strong> cần làm
              </span>
              <span className="opacity-35">·</span>
              <span>
                <strong className="font-semibold text-foreground">{stats.done}</strong> đã đạt
              </span>
              {stats.overdue > 0 && (
                <>
                  <span className="opacity-35">·</span>
                  <span className="font-medium text-destructive">
                    <strong>{stats.overdue}</strong> quá hạn
                  </span>
                </>
              )}
            </span>
          </TopbarMeta>
        )}

        <TopbarActions className="justify-end">
          {!staff && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => void refetch()}
              disabled={isFetching}
              className="h-8 gap-1.5 rounded-md px-2.5 text-xs"
            >
              <RefreshCw className={cn("h-3.5 w-3.5", isFetching && "animate-spin")} />
              Làm mới
            </Button>
          )}
          <Link
            to={staff ? "/assignments" : "/problems"}
            className={cn(buttonVariants({ variant: "outline", size: "sm" }), "h-8 gap-1.5 rounded-md px-2.5 text-xs")}
          >
            {staff ? <ListChecks className="h-3.5 w-3.5" /> : <Code className="h-3.5 w-3.5" />}
            {staff ? "Quản lý bài tập" : "Thư viện đề"}
          </Link>
        </TopbarActions>

        {/* Compact 4-cell KPI strip matching /tokens */}
        {!staff && (
        <Card className="p-0">
          <div className="grid grid-cols-2 sm:grid-cols-4">
            <button
              type="button"
              onClick={() => setFilter("todo")}
              className="flex flex-col justify-center border-b border-r border-border px-4 py-3 text-left transition-colors hover:bg-muted/35 sm:border-b-0"
            >
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                <span className="grid h-5 w-5 place-items-center rounded-md bg-primary/15 text-primary">
                  <ListChecks className="h-3.5 w-3.5" />
                </span>
                Cần làm
              </span>
              <p className="mt-1 text-xl font-semibold tabular-nums tracking-tight text-foreground">{stats.todo}</p>
              <p className="text-[11px] text-muted-foreground">Trong tổng số {stats.all} bài được giao</p>
            </button>

            <button
              type="button"
              onClick={() => setFilter("done")}
              className="flex flex-col justify-center border-b border-border px-4 py-3 text-left transition-colors hover:bg-muted/35 sm:border-b-0 sm:border-r"
            >
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                <span className="grid h-5 w-5 place-items-center rounded-md bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                </span>
                Đã đạt
              </span>
              <p className="mt-1 text-xl font-semibold tabular-nums tracking-tight text-foreground">{stats.done}</p>
              <p className="text-[11px] text-muted-foreground tabular-nums">
                {stats.all > 0 ? `${Math.round((stats.done / stats.all) * 100)}% hoàn thành` : "Chưa có dữ liệu"}
              </p>
            </button>

            <div className="flex flex-col justify-center border-r border-border px-4 py-3">
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                <span
                  className={cn(
                    "grid h-5 w-5 place-items-center rounded-md",
                    stats.overdue > 0
                      ? "bg-destructive/15 text-destructive"
                      : "bg-muted text-muted-foreground",
                  )}
                >
                  <AlarmClock className="h-3.5 w-3.5" />
                </span>
                Quá hạn / Đã khóa
              </span>
              <p
                className={cn(
                  "mt-1 text-xl font-semibold tabular-nums tracking-tight",
                  stats.overdue > 0 ? "text-destructive" : "text-foreground",
                )}
              >
                {stats.overdue}
              </p>
              <p className="text-[11px] text-muted-foreground">
                {stats.overdue > 0 ? "Ưu tiên hoàn thành sớm" : "Đang đúng tiến độ"}
              </p>
            </div>

            <div className="flex flex-col justify-center px-4 py-3">
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                <span className="grid h-5 w-5 place-items-center rounded-md bg-amber-500/15 text-amber-600 dark:text-amber-400">
                  <Award className="h-3.5 w-3.5" />
                </span>
                Thưởng đúng hạn
              </span>
              <p className="mt-1 text-xl font-semibold tabular-nums tracking-tight text-foreground">
                +{stats.potentialTokens.toLocaleString("vi-VN")}
                <span className="ml-1 text-xs font-normal text-muted-foreground">T</span>
              </p>
              <p className="text-[11px] text-muted-foreground tabular-nums">
                +{stats.potentialXp.toLocaleString("vi-VN")} XP chờ nhận
              </p>
            </div>
          </div>
        </Card>
        )}

        {staff ? (
          <Card className="items-center justify-center gap-2.5 px-6 py-16 text-center">
            <span className="grid h-11 w-11 place-items-center rounded-xl border border-border bg-muted/40 text-muted-foreground">
              <Lock className="h-5 w-5" />
            </span>
            <p className="text-sm font-semibold text-foreground">Trang này dành riêng cho học sinh</p>
            <p className="max-w-sm text-xs text-muted-foreground">
              Tài khoản giáo viên/quản trị có thể giao bài, chấm điểm và theo dõi tiến độ tại trang Quản lý bài tập.
            </p>
            <Link
              to="/assignments"
              className={cn(buttonVariants({ size: "sm" }), "mt-1 h-8 gap-1.5 text-xs")}
            >
              <ListChecks className="h-3.5 w-3.5" /> Mở Quản lý bài tập
            </Link>
          </Card>
        ) : isLoading ? (
          <div className="space-y-2.5">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-24 w-full rounded-xl" />
            ))}
          </div>
        ) : isError ? (
          <Card className="items-center justify-center gap-2.5 px-6 py-12 text-center">
            <ListChecks className="h-7 w-7 text-muted-foreground/45" />
            <p className="text-sm font-medium text-foreground">
              {(error as any)?.response?.status === 403
                ? "Tài khoản hiện tại không có quyền xem mục này"
                : "Không tải được danh sách bài tập"}
            </p>
            <p className="text-xs text-muted-foreground">
              {(error as any)?.response?.status === 403
                ? "Danh sách bài tập cá nhân chỉ áp dụng cho tài khoản học sinh."
                : "Vui lòng kiểm tra kết nối và thử lại."}
            </p>
            {(error as any)?.response?.status !== 403 && (
              <Button size="sm" variant="outline" onClick={() => void refetch()} className="mt-1 h-8 gap-1.5 text-xs">
                <RefreshCw className="h-3.5 w-3.5" /> Thử lại
              </Button>
            )}
          </Card>
        ) : !data?.length ? (
          <Card className="items-center justify-center gap-2.5 px-6 py-16 text-center">
            <span className="grid h-11 w-11 place-items-center rounded-xl border border-border bg-muted/40 text-muted-foreground">
              <ListChecks className="h-5 w-5" />
            </span>
            <p className="text-sm font-semibold text-foreground">Hiện bạn chưa được giao bài tập nào</p>
            <p className="max-w-sm text-xs text-muted-foreground">
              Các bài tập code, quiz và bài học giáo viên giao sẽ xuất hiện tại đây. Trong lúc chờ, bạn có thể tự luyện thêm.
            </p>
            <Link
              to="/problems"
              className={cn(buttonVariants({ variant: "outline", size: "sm" }), "mt-1 h-8 gap-1.5 text-xs")}
            >
              <Sparkles className="h-3.5 w-3.5" /> Khám phá Thư viện đề
            </Link>
          </Card>
        ) : (
          <>
            {/* Underline filter tabs + search & sort */}
            <div className="flex flex-col gap-2 border-b border-border sm:flex-row sm:items-center sm:justify-between">
              <nav className="-mb-px flex items-center gap-1 overflow-x-auto no-scrollbar" aria-label="Lọc bài tập">
                {(
                  [
                    ["todo", "Cần làm", stats.todo],
                    ["done", "Đã đạt", stats.done],
                    ["all", "Tất cả", stats.all],
                  ] as const
                ).map(([key, label, count]) => {
                  const active = filter === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setFilter(key)}
                      className={cn(
                        "inline-flex shrink-0 items-center gap-1.5 border-b-2 px-3 py-2.5 text-xs font-medium transition-colors focus:outline-none focus-visible:rounded-t-md focus-visible:ring-2 focus-visible:ring-ring/40 sm:text-[13px]",
                        active
                          ? "border-primary text-foreground"
                          : "border-transparent text-muted-foreground hover:border-border hover:text-foreground",
                      )}
                    >
                      <span>{label}</span>
                      <span
                        className={cn(
                          "inline-flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[10px] font-semibold tabular-nums",
                          active ? "bg-primary/15 text-primary" : "bg-muted text-muted-foreground",
                        )}
                      >
                        {count}
                      </span>
                    </button>
                  );
                })}
              </nav>

              <div className="flex flex-wrap items-center gap-2 pb-2 sm:pb-1.5">
                <div className="relative min-w-[180px] flex-1 sm:w-52 sm:flex-none">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Tìm tên bài hoặc khóa học..."
                    className="h-8 pl-8 pr-7 text-xs"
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
                <select
                  aria-label="Sắp xếp bài tập"
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as SortMode)}
                  className="h-8 rounded-lg border border-input bg-background px-2.5 text-xs text-foreground outline-none focus:border-ring"
                >
                  <option value="deadline">Hạn gần nhất</option>
                  <option value="newest">Mới giao nhất</option>
                  <option value="title">Tên A–Z</option>
                </select>
              </div>
            </div>

            {rows.length === 0 ? (
              <Card className="items-center justify-center gap-2 px-6 py-12 text-center">
                {search.trim() ? (
                  <>
                    <Search className="h-6 w-6 text-muted-foreground/45" />
                    <p className="text-sm font-medium text-foreground">Không tìm thấy bài tập khớp “{search.trim()}”</p>
                    <Button size="sm" variant="outline" onClick={() => setSearch("")} className="h-7 gap-1 text-xs">
                      <X className="h-3 w-3" /> Xóa tìm kiếm
                    </Button>
                  </>
                ) : filter === "todo" ? (
                  <>
                    <CheckCircle2 className="h-7 w-7 text-emerald-500" />
                    <p className="text-sm font-semibold text-foreground">Bạn đã hoàn thành hết bài tập cần làm!</p>
                    <Button size="sm" variant="outline" onClick={() => setFilter("done")} className="h-8 text-xs">
                      Xem {stats.done} bài đã đạt
                    </Button>
                  </>
                ) : (
                  <>
                    <ListChecks className="h-6 w-6 text-muted-foreground/45" />
                    <p className="text-sm font-medium text-foreground">Chưa có bài tập nào hoàn thành</p>
                    <Button size="sm" variant="outline" onClick={() => setFilter("todo")} className="h-8 text-xs">
                      Quay lại danh sách cần làm
                    </Button>
                  </>
                )}
              </Card>
            ) : (
              <div className="space-y-3">
                {rows.map((a) => {
                  const singleItem = a.items?.length <= 1 ? a.items[0] : null;
                  const fallbackLink = singleItem?.linkPath || (a.problem ? `/problems/${a.problem.id}` : null);
                  const rel = relativeDeadline(a.deadline, a.status === "passed");
                  const isMulti = Boolean(a.items && a.items.length > 1);
                  const progressPct =
                    isMulti && a.totalItems > 0 ? Math.round((a.completedItems / a.totalItems) * 100) : 0;

                  const leftBorder =
                    a.overdue || a.locked
                      ? "border-l-2 border-l-destructive"
                      : a.status === "passed"
                      ? "border-l-2 border-l-emerald-500"
                      : a.status === "attempting"
                      ? "border-l-2 border-l-amber-500"
                      : "";

                  return (
                    <Card
                      key={a.id}
                      className={cn(
                        "group transition-colors hover:border-muted-foreground/35",
                        leftBorder,
                        (a.overdue || a.locked) && "border-destructive/30",
                      )}
                    >
                      <CardContent className="space-y-3 p-4">
                        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                          <div className="min-w-0 flex-1 space-y-1.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <h3 className="text-sm font-semibold text-foreground">{a.title}</h3>
                              <StatusChip a={a} />
                              {a.locked ? (
                                <span className="inline-flex items-center gap-1 rounded-full bg-destructive/10 px-2 py-0.5 text-[11px] font-medium text-destructive">
                                  <Lock className="h-3 w-3" /> Đã đóng sau hạn
                                </span>
                              ) : a.overdue ? (
                                <span className="inline-flex items-center gap-1 rounded-full bg-destructive/10 px-2 py-0.5 text-[11px] font-medium text-destructive">
                                  <AlarmClock className="h-3 w-3" /> Quá hạn
                                </span>
                              ) : null}
                              {a.rewardOnTime &&
                                (a.expectedTokens > 0 || a.expectedXp > 0) &&
                                (a.rewardedAt ? (
                                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-700 dark:text-emerald-400">
                                    <Award className="h-3 w-3" /> Đã nhận thưởng đúng hạn
                                  </span>
                                ) : !a.isLate && !a.locked && a.status !== "passed" ? (
                                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/10 px-2 py-0.5 text-[10px] font-medium tabular-nums text-amber-700 dark:text-amber-400">
                                    <Award className="h-3 w-3" /> +{a.expectedTokens}T · +{a.expectedXp} XP đúng hạn
                                  </span>
                                ) : null)}
                            </div>

                            {a.description && (
                              <p className="line-clamp-2 text-xs leading-relaxed text-muted-foreground">{a.description}</p>
                            )}

                            <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1 text-[11px] text-muted-foreground">
                              {singleItem && (
                                <span className="inline-flex items-center gap-1">
                                  <ItemTypeIcon type={singleItem.itemType} className="h-3 w-3" />
                                  <span>{singleItem.title}</span>
                                  {difficultyLabel(singleItem.difficulty) && (
                                    <span className="opacity-70">· {difficultyLabel(singleItem.difficulty)}</span>
                                  )}
                                </span>
                              )}
                              {isMulti && (
                                <span className="inline-flex items-center gap-1 font-medium tabular-nums text-foreground/85">
                                  <ListChecks className="h-3 w-3" /> {a.completedItems}/{a.totalItems} mục hoàn thành
                                </span>
                              )}
                              {a.course && (
                                <span className="inline-flex items-center gap-1">
                                  <BookOpen className="h-3 w-3" /> {a.course.title}
                                </span>
                              )}
                              <span
                                className={cn(
                                  "inline-flex items-center gap-1 tabular-nums",
                                  a.overdue && "font-medium text-destructive",
                                )}
                              >
                                <AlarmClock className="h-3 w-3" />
                                Hạn: {a.deadline ? fmtDate(a.deadline) : "Không giới hạn"}
                                {rel && <span className="opacity-80">({rel})</span>}
                              </span>
                              {a.attempts > 0 && (
                                <span className="tabular-nums">Lần gần nhất: {fmtDate(a.lastAttemptAt)}</span>
                              )}
                            </div>
                          </div>

                          {singleItem && fallbackLink && (
                            <Button
                              variant={a.status === "passed" || a.locked ? "outline" : "default"}
                              size="sm"
                              className="h-8 shrink-0 gap-1.5 text-xs"
                              onClick={() => navigate(fallbackLink)}
                            >
                              {singleItemActionLabel(singleItem, a.status, a.locked)}
                              <ExternalLink className="h-3.5 w-3.5 transition-transform duration-150 group-hover:translate-x-0.5" />
                            </Button>
                          )}
                        </div>

                        {a.locked && (
                          <div className="rounded-lg border border-destructive/20 bg-destructive/5 px-3 py-2 text-[11px] text-destructive">
                            Đã quá hạn khóa chấm — bạn vẫn có thể mở để luyện tập thêm nhưng hệ thống không tính hoàn thành bài tập.
                          </div>
                        )}

                        {isMulti && (
                          <div className="space-y-2">
                            <div className="flex items-center gap-2.5">
                              <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
                                <div
                                  className={cn(
                                    "h-full rounded-full transition-all",
                                    progressPct >= 100 ? "bg-emerald-500" : "bg-primary",
                                  )}
                                  style={{ width: `${Math.min(100, Math.max(0, progressPct))}%` }}
                                />
                              </div>
                              <span className="text-[11px] font-medium tabular-nums text-muted-foreground">
                                {progressPct}%
                              </span>
                            </div>

                            <div className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-muted/20">
                              {a.items.map((it, idx) => (
                                <div
                                  key={it.id}
                                  className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs transition-colors hover:bg-muted/35"
                                >
                                  <div className="flex min-w-0 flex-1 items-center gap-2">
                                    {it.passed ? (
                                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
                                    ) : it.status === "attempting" ? (
                                      <PenLine className="h-3.5 w-3.5 shrink-0 text-amber-500" />
                                    ) : (
                                      <Circle className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                                    )}
                                    <span className="text-[11px] tabular-nums text-muted-foreground">{idx + 1}.</span>
                                    <span className="inline-flex shrink-0 items-center gap-1 rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                                      <ItemTypeIcon type={it.itemType} className="h-3 w-3" />
                                      {it.itemType === "quiz" ? "Quiz" : it.itemType === "lesson" ? "Bài học" : "Code"}
                                    </span>
                                    <span className={cn("truncate font-medium", it.passed && "text-muted-foreground")}>
                                      {it.title}
                                    </span>
                                    {it.scoreLabel && (
                                      <span className="shrink-0 rounded bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-medium tabular-nums text-emerald-700 dark:text-emerald-400">
                                        {it.scoreLabel}
                                      </span>
                                    )}
                                    {it.isLate && (
                                      <span className="shrink-0 text-[10px] text-amber-700 dark:text-amber-400">(muộn)</span>
                                    )}
                                  </div>
                                  <Button
                                    variant={it.passed || a.locked ? "ghost" : "outline"}
                                    size="xs"
                                    className="h-6 gap-1 px-2 text-[11px]"
                                    onClick={() => navigate(it.linkPath)}
                                  >
                                    {it.passed ? "Xem lại" : it.status === "attempting" ? "Làm tiếp" : "Làm"}
                                    <ExternalLink className="h-3 w-3" />
                                  </Button>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            )}
          </>
        )}
      </div>
    </ErrorBoundary>
  );
}
