import { useEffect, useState } from "react";
import {
  BookOpen,
  BrainCircuit,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock3,
  Code2,
  Coins,
  FastForward,
  Gamepad2,
  HelpCircle,
  Loader2,
  MessageSquareHeart,
  Pin,
  Play,
  RefreshCw,
  Sparkles,
  Video,
  Zap,
} from "lucide-react";
import { Link } from "react-router-dom";
import api from "../../lib/api";
import type { DailyStudyItem, DailyStudyPlan } from "../../lib/api";
import {
  CATEGORY_LABELS,
  fetchMyAiProfile,
  type StudentSelfAiProfile,
} from "../../lib/supervisionApi";
import { useSeasonalTheme } from "../../contexts/SeasonalThemeContext";
import { Button, buttonVariants } from "../ui/button";
import { Badge } from "../ui/badge";
import { cn } from "../../lib/utils";

const CATEGORY_ICON: Record<string, typeof Code2> = {
  warmup: Zap,
  video: Video,
  lesson: BookOpen,
  practice: Code2,
  style_drill: Sparkles,
  quiz: HelpCircle,
  project: Gamepad2,
  review: RefreshCw,
  custom: Pin,
};

const DIFF_META: Record<string, { label: string; cls: string }> = {
  easy: { label: "Dễ", cls: "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300" },
  medium: { label: "Vừa", cls: "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300" },
  hard: { label: "Khó", cls: "border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-300" },
};

export function DailyStudyPlanCard({ compact = false }: { compact?: boolean }) {
  const { isWinter, showDecorations } = useSeasonalTheme();
  const [plan, setPlan] = useState<DailyStudyPlan | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busyItemId, setBusyItemId] = useState<string | null>(null);
  const [showStyleCard, setShowStyleCard] = useState(false);
  const [aiProfile, setAiProfile] = useState<StudentSelfAiProfile | null>(null);
  const [loadingProfile, setLoadingProfile] = useState(false);
  const [expandedTipIds, setExpandedTipIds] = useState<Set<string>>(new Set());

  const loadPlan = async (refresh = false) => {
    if (refresh) setRefreshing(true);
    try {
      const response = await api.post<DailyStudyPlan>("/skills/daily-plan/today", refresh ? { refresh: true } : {});
      setPlan(response.data);
    } catch {
      /* fail gracefully */
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    void loadPlan(false);
  }, []);

  const toggleStyleCard = async () => {
    const next = !showStyleCard;
    setShowStyleCard(next);
    if (next && !aiProfile && !loadingProfile) {
      setLoadingProfile(true);
      try {
        const res = await fetchMyAiProfile();
        setAiProfile(res);
      } catch {
        /* ignore */
      } finally {
        setLoadingProfile(false);
      }
    }
  };

  const completeItem = async (itemId: string) => {
    setBusyItemId(itemId);
    try {
      const response = await api.post<DailyStudyPlan>(`/skills/daily-plan/items/${itemId}/complete`);
      setPlan(response.data);
    } finally {
      setBusyItemId(null);
    }
  };

  const skipItem = async (itemId: string) => {
    setBusyItemId(itemId);
    try {
      const response = await api.post<DailyStudyPlan>(`/skills/daily-plan/items/${itemId}/skip`);
      setPlan(response.data);
    } finally {
      setBusyItemId(null);
    }
  };

  const toggleTip = (id: string) => {
    setExpandedTipIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  if (loading) {
    return (
      <div className={cn("flex items-center gap-3 rounded-xl border bg-card p-5 text-sm text-muted-foreground", compact && "border-0 border-t p-4 rounded-none")}>
        <Loader2 className="size-4 animate-spin text-primary" /> Đang cá nhân hóa lộ trình học hôm nay...
      </div>
    );
  }

  if (!plan) return null;

  const activeItems = plan.items.filter((i) => i.status !== "skipped");
  const completedCount = activeItems.filter((i) => i.status === "completed").length;
  const progress = activeItems.length > 0 ? Math.round((completedCount / activeItems.length) * 100) : 0;
  const allDone = activeItems.length > 0 && completedCount === activeItems.length;
  const latestTeacherNote = plan.teacherNotes?.[0];

  const sourceBadge =
    plan.generatedBy === "teacher"
      ? "Giáo viên thiết kế"
      : plan.generatedBy === "hybrid"
        ? "AI + Giáo viên"
        : plan.generatedBy === "ai"
          ? "Lộ trình AI cá nhân hóa"
          : "Lộ trình thông minh";

  return (
    <section
      data-daily-plan-card
      className={cn(
        "relative",
        !compact && "overflow-hidden rounded-xl border border-primary/25 bg-card shadow-sm",
      )}
    >
      {!compact && <div className="h-1 bg-gradient-to-r from-primary via-sky-500 to-emerald-500" />}
      {isWinter && showDecorations && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute right-2 top-1 z-10 hidden items-start gap-0.5 select-none opacity-90 sm:flex"
        >
          <img
            src="/winter/sprites/holly-sprig.webp"
            alt=""
            loading="lazy"
            className="mt-0.5 h-5 w-auto -rotate-12 object-contain drop-shadow-sm"
          />
          <img
            src="/winter/sprites/stocking-fireplace.webp"
            alt=""
            loading="lazy"
            className="h-9 w-auto rotate-6 object-contain drop-shadow-sm"
          />
        </div>
      )}

      <div className={cn("space-y-4", compact ? "border-t pt-4" : "p-4 sm:p-5")}>
        {/* Header */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex min-w-0 items-start gap-3">
            <div className="shrink-0 rounded-xl bg-primary/10 p-2.5 text-primary">
              <BrainCircuit className="size-5" />
            </div>
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="rounded-full bg-primary/10 px-2.5 py-0.5 text-[11px] font-semibold leading-normal text-primary">
                  {sourceBadge}
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2.5 py-0.5 text-[11px] font-medium leading-normal text-muted-foreground">
                  <Clock3 className="size-3" /> ~{plan.estimatedMinutes} phút
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/10 px-2.5 py-0.5 text-[11px] font-semibold leading-normal text-amber-700 dark:text-amber-300">
                  <Coins className="size-3" /> +25 XP · +5 Token
                </span>
              </div>
              <h2 className="text-base font-bold leading-tight text-foreground sm:text-lg">
                {plan.focusTitle || "Lộ trình học hôm nay"}
              </h2>
              {plan.coachMessage && (
                <p className="max-w-2xl text-xs leading-relaxed text-muted-foreground">
                  {plan.coachMessage}
                </p>
              )}
            </div>
          </div>

          <div className={cn("flex shrink-0 flex-wrap items-center gap-1.5", isWinter && showDecorations && "sm:pr-12")}>
            <Button
              type="button"
              size="xs"
              variant="outline"
              onClick={() => void toggleStyleCard()}
              data-toggle-style-insight
            >
              <Code2 className="mr-1 size-3.5" />
              Style code của bạn
            </Button>
            <Button
              type="button"
              size="xs"
              variant="ghost"
              disabled={refreshing}
              onClick={() => void loadPlan(true)}
              title="Làm mới lộ trình hôm nay (giữ nguyên mục đã xong & giáo viên ghim)"
            >
              <RefreshCw className={cn("mr-1 size-3.5", refreshing && "animate-spin")} />
              Làm mới
            </Button>
          </div>
        </div>

        {/* Highlighted Teacher Message */}
        {(plan.teacherNote || latestTeacherNote) && (
          <div className="flex items-start gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/[0.08] p-3 text-xs">
            <MessageSquareHeart className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400" />
            <div className="min-w-0 space-y-0.5">
              <p className="font-semibold text-amber-900 dark:text-amber-200">
                Lời nhắn từ giáo viên{latestTeacherNote?.author ? ` (${latestTeacherNote.author.nickname || latestTeacherNote.author.fullName})` : ""}
              </p>
              <p className="text-foreground/90">{plan.teacherNote || latestTeacherNote?.message}</p>
            </div>
          </div>
        )}

        {/* Expandable Self Coding Style Insight */}
        {showStyleCard && (
          <div className="rounded-xl border border-primary/20 bg-primary/[0.03] p-3.5 text-xs">
            {loadingProfile ? (
              <div className="flex items-center gap-2 text-muted-foreground">
                <Loader2 className="size-3.5 animate-spin" /> Đang tải nhận xét style code...
              </div>
            ) : !aiProfile ? (
              <p className="text-muted-foreground">Làm vài bài code đầu tiên để AI phân tích thói quen viết code của bạn.</p>
            ) : (
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-bold text-foreground">{aiProfile.archetype}</p>
                    <p className="text-muted-foreground">{aiProfile.aiPersonaSummary}</p>
                  </div>
                  <Badge variant="outline" className="font-mono text-[10px]">
                    {aiProfile.preferredLanguage === "python" ? "Python" : aiProfile.preferredLanguage === "mixed" ? "C++ & Python" : "C++"}
                  </Badge>
                </div>
                {aiProfile.signatureHabits.length > 0 && (
                  <div className="grid gap-1.5 sm:grid-cols-2">
                    {aiProfile.signatureHabits.map((h) => (
                      <div key={h} className="flex items-start gap-1.5 rounded-lg bg-background/80 px-2.5 py-1.5">
                        <Sparkles className="mt-0.5 size-3 shrink-0 text-primary" />
                        <span>{h}</span>
                      </div>
                    ))}
                  </div>
                )}
                {aiProfile.topFocusTips.length > 0 && (
                  <div className="space-y-1 border-t pt-2">
                    <p className="font-semibold text-foreground">Gợi ý cải thiện nhanh:</p>
                    {aiProfile.topFocusTips.map((t) => (
                      <p key={t.label} className="text-muted-foreground">
                        • <strong className="text-foreground">{t.label}:</strong> {t.fix}
                      </p>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Mission List */}
        {plan.status === "empty" || plan.items.length === 0 ? (
          <div className="rounded-xl bg-emerald-500/10 p-4 text-sm">
            <p className="flex items-center gap-2 font-semibold text-emerald-700 dark:text-emerald-300">
              <CheckCircle2 className="size-4" /> Hôm nay chưa có nhiệm vụ nào.
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              Nhấn <strong>Làm mới</strong> để hệ thống đề xuất lộ trình khởi động phù hợp nhất cho bạn!
            </p>
          </div>
        ) : (
          <>
            <div className="space-y-2">
              {plan.items.map((item: DailyStudyItem, index: number) => {
                const done = item.status === "completed";
                const skipped = item.status === "skipped";
                const cat = item.category || item.itemType || "practice";
                const Icon = CATEGORY_ICON[cat] || Code2;
                const diff = item.difficulty ? DIFF_META[item.difficulty] : null;
                const tipOpen = expandedTipIds.has(item.id);
                const busy = busyItemId === item.id;

                return (
                  <div
                    key={item.id}
                    data-plan-item={item.id}
                    className={cn(
                      "rounded-xl border p-3 transition-colors",
                      done
                        ? "border-emerald-500/35 bg-emerald-500/[0.06]"
                        : skipped
                          ? "bg-muted/35 opacity-65"
                          : "bg-card hover:border-primary/35",
                    )}
                  >
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                      <div
                        className={cn(
                          "flex size-8 shrink-0 items-center justify-center rounded-full text-xs font-bold",
                          done
                            ? "bg-emerald-500 text-white"
                            : skipped
                              ? "bg-muted text-muted-foreground"
                              : "bg-primary/10 text-primary",
                        )}
                      >
                        {done ? <Check className="size-4" /> : index + 1}
                      </div>

                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="inline-flex items-center gap-1 rounded-md bg-muted px-1.5 py-0.5 text-[10.5px] font-medium text-muted-foreground">
                            <Icon className="size-3" />
                            {CATEGORY_LABELS[cat] || "Nhiệm vụ"}
                          </span>
                          <span className="font-mono text-[10.5px] text-muted-foreground">
                            {item.estimatedMinutes}p
                          </span>
                          {diff && (
                            <Badge variant="outline" className={cn("px-2 py-0.5 text-[11px] leading-normal", diff.cls)}>
                              {diff.label}
                            </Badge>
                          )}
                          {item.pinnedByTeacher && (
                            <Badge className="bg-primary/15 px-2 py-0.5 text-[11px] leading-normal text-primary hover:bg-primary/20">
                              <Pin className="mr-0.5 size-2.5" /> Giáo viên giao
                            </Badge>
                          )}
                          {item.verifiedByActivity && (
                            <Badge className="bg-emerald-500/15 px-2 py-0.5 text-[11px] leading-normal text-emerald-700 dark:text-emerald-300">
                              <CheckCircle2 className="mr-0.5 size-2.5" /> Đã xác thực
                            </Badge>
                          )}
                        </div>

                        <p className={cn("text-sm font-semibold leading-snug", (done || skipped) && "line-through opacity-75")}>
                          {item.title}
                        </p>
                        {item.reason && (
                          <p className="text-xs text-muted-foreground">{item.reason}</p>
                        )}
                        {item.coachingTip && !done && !skipped && (
                          <button
                            type="button"
                            onClick={() => toggleTip(item.id)}
                            className="inline-flex items-center gap-1 text-[11px] font-medium text-primary hover:underline"
                          >
                            <Sparkles className="size-3" />
                            Mẹo theo style code của bạn
                            {tipOpen ? <ChevronUp className="size-3" /> : <ChevronDown className="size-3" />}
                          </button>
                        )}
                        {item.coachingTip && tipOpen && (
                          <p className="rounded-lg bg-muted/65 px-2.5 py-1.5 text-xs text-foreground/90">
                            {item.coachingTip}
                          </p>
                        )}
                      </div>

                      <div className="flex shrink-0 flex-wrap items-center gap-1.5 sm:flex-nowrap">
                        {!done && !skipped && item.actionUrl && (
                          <Link
                            to={item.actionUrl}
                            className={buttonVariants({ size: "sm", className: "h-8 gap-1 text-xs" })}
                          >
                            <Play className="size-3.5 fill-current" /> Bắt đầu
                          </Link>
                        )}
                        {!skipped && (
                          <Button
                            type="button"
                            size="sm"
                            variant={done ? "secondary" : "outline"}
                            className="h-8 text-xs"
                            disabled={done || busy}
                            onClick={() => void completeItem(item.id)}
                          >
                            {busy ? <Loader2 className="size-3.5 animate-spin" /> : done ? "Đã xong" : "Xong"}
                          </Button>
                        )}
                        {!done && !skipped && (
                          <Button
                            type="button"
                            size="icon-xs"
                            variant="ghost"
                            disabled={busy}
                            title="Bỏ qua mục này hôm nay"
                            onClick={() => void skipItem(item.id)}
                            className="text-muted-foreground hover:text-foreground"
                          >
                            <FastForward className="size-3.5" />
                          </Button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Progress + 7-day Adherence Strip */}
            <div className="flex flex-col gap-2.5 border-t pt-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex-1 space-y-1">
                <div className="flex items-center justify-between text-[11px] font-medium">
                  <span className={allDone ? "font-semibold text-emerald-600 dark:text-emerald-400" : "text-muted-foreground"}>
                    {allDone ? "Tuyệt vời! Bạn đã hoàn thành toàn bộ lộ trình hôm nay 🎉" : "Tiến độ hôm nay"}
                  </span>
                  <span className="tabular-nums text-muted-foreground">
                    {completedCount}/{activeItems.length} ({progress}%)
                  </span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-muted">
                  <div className="h-full rounded-full bg-emerald-500 transition-all duration-500" style={{ width: `${progress}%` }} />
                </div>
              </div>

              {plan.history7d && plan.history7d.length > 0 && (
                <div className="flex shrink-0 items-center gap-1.5 sm:pl-4">
                  <span className="text-[11px] text-muted-foreground">7 ngày:</span>
                  {[...plan.history7d].reverse().map((h) => (
                    <span
                      key={h.day}
                      title={`${h.day}: ${h.completedCount}/${h.totalCount} xong`}
                      className={cn(
                        "size-3 rounded-full border",
                        h.status === "completed"
                          ? "border-emerald-600 bg-emerald-500"
                          : h.status === "in_progress"
                            ? "border-amber-500 bg-amber-400"
                            : "border-border bg-muted",
                      )}
                    />
                  ))}
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </section>
  );
}
