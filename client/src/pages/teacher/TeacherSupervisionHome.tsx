import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowRight,
  CalendarCheck2,
  CheckCircle2,
  Clock,
  Code2,
  Compass,
  Flame,
  Loader2,
  Pin,
  Plus,
  RefreshCw,
  Search,
  ScanSearch,
  Send,
  ShieldAlert,
  Sparkles,
  Trash2,
  Users,
  Wand2,
} from "lucide-react";
import { TopbarActions, TopbarMeta } from "../../contexts/TopbarSlotContext";
import { useToast } from "../../hooks/useToast";
import { Card, CardContent, CardHeader, CardTitle } from "../../components/ui/card";
import { Button, buttonVariants } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import { Badge } from "../../components/ui/badge";
import { Progress } from "../../components/ui/progress";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "../../components/ui/sheet";
import StudentAvatar from "../../components/ui/StudentAvatar";
import { Skeleton } from "../../components/ui/skeleton";
import {
  batchGenerateDailyPlans,
  batchScanClassAuthorship,
  CATEGORY_LABELS,
  deleteStudentDailyPlanItem,
  fetchStudentDossier,
  fetchSupervisionOverview,
  generateStudentDailyPlan,
  MISCONCEPTION_CATEGORY_LABELS,
  RISK_META,
  saveStudentPlanNote,
  updateStudentDailyPlanItem,
  type RiskLevel,
  type SupervisionStudentRow,
} from "../../lib/supervisionApi";
import type { DailyStudyPlan } from "../../lib/api";
import { cn } from "../../lib/utils";
import DailyPlanEditorModal from "./DailyPlanEditorModal";
import { WinterWelcomeStrip } from "../../components/seasonal/WinterWelcomeStrip";

const RISK_FILTERS: Array<{ id: string; label: string }> = [
  { id: "all", label: "Tất cả" },
  { id: "flagged", label: "Nghi vấn AI/Copy" },
  { id: "at_risk", label: "Nguy cơ cao" },
  { id: "watch", label: "Cần chú ý" },
  { id: "inactive", label: "Ngừng học" },
  { id: "on_track", label: "Ổn định" },
];

function masteryColor(pct: number) {
  if (pct >= 75) return "text-emerald-600 dark:text-emerald-400";
  if (pct >= 50) return "text-amber-600 dark:text-amber-400";
  return "text-red-600 dark:text-red-400";
}

function formatLastActive(days: number | null) {
  if (days === null) return "Chưa hoạt động";
  if (days === 0) return "Hôm nay";
  if (days === 1) return "Hôm qua";
  return `${days} ngày trước`;
}

function QuickPlanDrawer({
  student,
  open,
  onOpenChange,
  onChanged,
}: {
  student: SupervisionStudentRow | null;
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onChanged: () => void;
}) {
  const toast = useToast();
  const [editorOpen, setEditorOpen] = useState(false);
  const [noteDraft, setNoteDraft] = useState("");
  const [busy, setBusy] = useState(false);

  const dossierQuery = useQuery({
    queryKey: ["student-dossier", student?.id],
    queryFn: () => fetchStudentDossier(student!.id),
    enabled: open && Boolean(student?.id),
  });

  const plan: DailyStudyPlan | null = dossierQuery.data?.todayPlan ?? null;

  const refreshAll = async () => {
    await dossierQuery.refetch();
    onChanged();
  };

  const handleRegenerate = async () => {
    if (!student) return;
    setBusy(true);
    try {
      await generateStudentDailyPlan(student.id, { forceRegenerate: true, useAi: true });
      toast.success({ title: "Đã tạo lại lộ trình hôm nay bằng AI." });
      await refreshAll();
    } catch {
      toast.error({ title: "Không thể tạo lại lộ trình." });
    } finally {
      setBusy(false);
    }
  };

  const handleTogglePin = async (itemId: string, currentPinned: boolean) => {
    if (!student) return;
    try {
      await updateStudentDailyPlanItem(student.id, itemId, { pinnedByTeacher: !currentPinned });
      await refreshAll();
    } catch {
      toast.error({ title: "Không thể đổi trạng thái ghim." });
    }
  };

  const handleDeleteItem = async (itemId: string) => {
    if (!student) return;
    try {
      await deleteStudentDailyPlanItem(student.id, itemId);
      toast.success({ title: "Đã xóa nhiệm vụ." });
      await refreshAll();
    } catch {
      toast.error({ title: "Không thể xóa nhiệm vụ." });
    }
  };

  const handleSaveNote = async () => {
    if (!student) return;
    setBusy(true);
    try {
      await saveStudentPlanNote(student.id, noteDraft || plan?.teacherNote || "");
      setNoteDraft("");
      toast.success({ title: "Đã gửi lời nhắn vào lộ trình hôm nay của học sinh." });
      await refreshAll();
    } catch {
      toast.error({ title: "Không thể lưu lời nhắn." });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-lg">
          {student && (
            <>
              <SheetHeader className="border-b pb-3">
                <div className="flex items-center gap-3 pr-6">
                  <StudentAvatar fullName={student.fullName} avatarUrl={student.avatarUrl} size="md" showName={false} />
                  <div className="min-w-0">
                    <SheetTitle className="truncate">{student.nickname || student.fullName}</SheetTitle>
                    <SheetDescription className="truncate">
                      {student.archetype} · {student.styleHeadline}
                    </SheetDescription>
                  </div>
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <Badge variant="outline" className={RISK_META[student.riskLevel].badgeClass}>
                    {RISK_META[student.riskLevel].label}
                  </Badge>
                  <Badge variant="secondary" className="tabular-nums text-[11px]">
                    Làm chủ {student.overallMastery}%
                  </Badge>
                  <Link
                    to={`/journey/${student.id}`}
                    className={cn(buttonVariants({ variant: "ghost", size: "xs" }), "ml-auto")}
                  >
                    <Compass className="mr-1 size-3" /> Hành trình
                  </Link>
                  <Link
                    to={`/students/${student.id}`}
                    className={buttonVariants({ variant: "outline", size: "xs" })}
                  >
                    Hồ sơ 360° <ArrowRight className="ml-1 size-3" />
                  </Link>
                </div>
              </SheetHeader>

              <div className="space-y-4 p-4">
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" onClick={() => setEditorOpen(true)}>
                    <Plus className="mr-1.5 size-3.5" /> Giao nhiệm vụ
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => void handleRegenerate()} disabled={busy}>
                    {busy ? <Loader2 className="mr-1.5 size-3.5 animate-spin" /> : <Sparkles className="mr-1.5 size-3.5" />}
                    Tạo lại bằng AI
                  </Button>
                </div>

                {dossierQuery.isLoading ? (
                  <div className="space-y-2.5">
                    <Skeleton className="h-16 w-full rounded-lg" />
                    <Skeleton className="h-16 w-full rounded-lg" />
                  </div>
                ) : !plan || plan.items.length === 0 ? (
                  <div className="rounded-xl border border-dashed p-6 text-center text-xs text-muted-foreground">
                    Học sinh chưa có lộ trình hôm nay. Nhấn <strong>Tạo lại bằng AI</strong> hoặc <strong>Giao nhiệm vụ</strong>.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {plan.focusTitle && (
                      <p className="text-sm font-semibold text-foreground">{plan.focusTitle}</p>
                    )}
                    {plan.items.map((item, idx) => (
                      <div
                        key={item.id}
                        className={cn(
                          "rounded-lg border p-2.5 text-xs transition-colors",
                          item.status === "completed" ? "border-emerald-500/30 bg-emerald-500/5" : "bg-card",
                        )}
                      >
                        <div className="flex items-start gap-2">
                          <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-muted font-mono text-[10px] font-bold">
                            {idx + 1}
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-semibold text-foreground">{item.title}</span>
                              <Badge variant="outline" className="text-[10px]">
                                {CATEGORY_LABELS[item.category || "practice"] || "Nhiệm vụ"}
                              </Badge>
                              {item.pinnedByTeacher && (
                                <Badge className="bg-primary/15 text-[10px] text-primary hover:bg-primary/20">
                                  <Pin className="mr-0.5 size-2.5" /> Ghim
                                </Badge>
                              )}
                              {item.verifiedByActivity && (
                                <Badge className="bg-emerald-500/15 text-[10px] text-emerald-700 dark:text-emerald-300">
                                  Đã xác thực
                                </Badge>
                              )}
                            </div>
                            {item.reason && (
                              <p className="mt-1 text-[11px] text-muted-foreground">{item.reason}</p>
                            )}
                            {item.coachingTip && (
                              <p className="mt-1 rounded bg-muted/60 px-2 py-1 text-[11px] text-foreground/85">
                                Mẹo: {item.coachingTip}
                              </p>
                            )}
                          </div>
                          <div className="flex shrink-0 items-center gap-0.5">
                            <button
                              type="button"
                              onClick={() => void handleTogglePin(item.id, Boolean(item.pinnedByTeacher))}
                              title={item.pinnedByTeacher ? "Bỏ ghim" : "Ghim nhiệm vụ"}
                              className={cn(
                                "rounded p-1 hover:bg-muted",
                                item.pinnedByTeacher ? "text-primary" : "text-muted-foreground",
                              )}
                            >
                              <Pin className="size-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDeleteItem(item.id)}
                              title="Xóa nhiệm vụ"
                              className="rounded p-1 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                            >
                              <Trash2 className="size-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {/* Quick teacher note */}
                <div className="space-y-2 rounded-xl border bg-muted/25 p-3">
                  <p className="text-xs font-semibold">Lời nhắn trực tiếp trên lộ trình hôm nay</p>
                  {plan?.teacherNote && (
                    <p className="rounded-md bg-background p-2 text-xs text-foreground/90">
                      Hiện tại: “{plan.teacherNote}”
                    </p>
                  )}
                  <div className="flex gap-2">
                    <Input
                      value={noteDraft}
                      onChange={(e) => setNoteDraft(e.target.value)}
                      placeholder="VD: Hôm nay làm kỹ phần biên vòng lặp nhé!"
                      className="text-xs"
                    />
                    <Button size="sm" onClick={() => void handleSaveNote()} disabled={busy || !noteDraft.trim()}>
                      <Send className="size-3.5" />
                    </Button>
                  </div>
                </div>
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>

      {student && (
        <DailyPlanEditorModal
          open={editorOpen}
          onOpenChange={setEditorOpen}
          studentId={student.id}
          studentName={student.nickname || student.fullName}
          day={plan?.day}
          onSaved={() => void refreshAll()}
        />
      )}
    </>
  );
}

export default function TeacherSupervisionHome() {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [search, setSearch] = useState("");
  const [riskFilter, setRiskFilter] = useState("all");
  const [courseId, setCourseId] = useState("");
  const [classGroupId, setClassGroupId] = useState("");
  const [sortBy, setSortBy] = useState("risk");
  const [batchBusy, setBatchBusy] = useState(false);
  const [scanBusy, setScanBusy] = useState(false);
  const [quickStudent, setQuickStudent] = useState<SupervisionStudentRow | null>(null);

  const overviewQuery = useQuery({
    queryKey: ["supervision-overview", courseId, classGroupId, riskFilter, sortBy, search],
    queryFn: () =>
      fetchSupervisionOverview({
        courseId: courseId || undefined,
        classGroupId: classGroupId || undefined,
        riskLevel: riskFilter === "all" ? undefined : riskFilter,
        sortBy,
        search: search.trim() || undefined,
      }),
    refetchInterval: 60_000,
  });

  const data = overviewQuery.data;
  const summary = data?.summary;
  const actionItems = data?.actionItems;

  const totalActionCount = useMemo(() => {
    if (!actionItems) return 0;
    return (
      actionItems.examsNeedsReview +
      actionItems.openBugReports +
      actionItems.pendingRedemptions +
      actionItems.pendingHackTests
    );
  }, [actionItems]);

  const planCompletionPct =
    summary && summary.todayItemsTotal > 0
      ? Math.round((summary.todayItemsCompleted / summary.todayItemsTotal) * 100)
      : 0;

  const handleBatchGenerate = async () => {
    setBatchBusy(true);
    try {
      const res = await batchGenerateDailyPlans({
        courseId: courseId || undefined,
        classGroupId: classGroupId || undefined,
        forceRegenerate: false,
        useAi: true,
      });
      toast.success({ title: `Đã thiết lập lộ trình hôm nay cho ${res.generated}/${res.total} học sinh.` });
      await queryClient.invalidateQueries({ queryKey: ["supervision-overview"] });
    } catch {
      toast.error({ title: "Không thể tạo lộ trình hàng loạt." });
    } finally {
      setBatchBusy(false);
    }
  };

  const handleBatchScanAuthorship = async () => {
    setScanBusy(true);
    try {
      const res = await batchScanClassAuthorship({
        courseId: courseId || undefined,
        classGroupId: classGroupId || undefined,
        limit: 30,
      });
      toast.success({
        title: `Đã quét AI/Copy cho ${res.scanned}/${res.total} học sinh (${res.flaggedTotal} bài nghi vấn).`,
      });
      await queryClient.invalidateQueries({ queryKey: ["supervision-overview"] });
    } catch {
      toast.error({ title: "Không thể quét AI/Copy toàn lớp." });
    } finally {
      setScanBusy(false);
    }
  };

  return (
    <div className="space-y-5 pb-20">
      <TopbarMeta>
        <span className="truncate text-xs text-muted-foreground">
          Trung tâm giám sát & lộ trình AI {data?.day ? `· ${data.day}` : ""}
        </span>
      </TopbarMeta>
      <TopbarActions className="flex items-center gap-1.5">
        <Link
          to="/journey"
          className={cn(buttonVariants({ variant: "outline", size: "sm" }), "gap-1.5")}
        >
          <Compass className="size-3.5" />
          <span className="hidden md:inline">Tổng quan & So sánh lớp</span>
          <span className="md:hidden">Hành trình</span>
        </Link>
        <Button size="sm" variant="outline" onClick={() => void handleBatchScanAuthorship()} disabled={scanBusy}>
          {scanBusy ? <Loader2 className="mr-1.5 size-3.5 animate-spin" /> : <ScanSearch className="mr-1.5 size-3.5" />}
          <span className="hidden sm:inline">Quét AI/Copy lớp</span>
          <span className="sm:hidden">Quét AI</span>
        </Button>
        <Button size="sm" onClick={() => void handleBatchGenerate()} disabled={batchBusy}>
          {batchBusy ? <Loader2 className="mr-1.5 size-3.5 animate-spin" /> : <Wand2 className="mr-1.5 size-3.5" />}
          <span className="hidden sm:inline">Tạo lộ trình cả lớp</span>
          <span className="sm:hidden">Tạo LP</span>
        </Button>
      </TopbarActions>

      {/* Festive Winter / Christmas Welcome Strip */}
      <WinterWelcomeStrip variant="teacher" />

      {/* 5-card KPI Overview Strip */}
      {overviewQuery.isLoading ? (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-24 rounded-xl" />
          ))}
        </div>
      ) : summary ? (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          <Card className="cursor-pointer transition hover:border-primary/40" onClick={() => setRiskFilter("all")}>
            <CardContent className="p-4">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>Học sinh đang học</span>
                <Users className="size-4 text-primary" />
              </div>
              <p className="mt-2 text-2xl font-bold tabular-nums">{summary.totalStudents}</p>
              <p className="mt-1 text-xs text-emerald-600 dark:text-emerald-400">
                {summary.onTrackCount} ổn định
              </p>
            </CardContent>
          </Card>

          <Card
            className="cursor-pointer transition hover:border-red-500/40"
            onClick={() => setRiskFilter(riskFilter === "at_risk" ? "all" : "at_risk")}
          >
            <CardContent className="p-4">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>Cần giáo viên chú ý</span>
                <AlertTriangle className="size-4 text-red-500" />
              </div>
              <p className="mt-2 text-2xl font-bold tabular-nums text-red-600 dark:text-red-400">
                {summary.atRiskCount + summary.watchCount + summary.inactiveCount}
              </p>
              <p className="mt-1 truncate text-xs text-muted-foreground">
                {summary.flaggedSubmissionsTotal > 0 ? (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setRiskFilter("flagged");
                    }}
                    className="font-semibold text-rose-600 hover:underline dark:text-rose-400"
                  >
                    {summary.flaggedSubmissionsTotal} bài nghi vấn AI/copy
                  </button>
                ) : (
                  `${summary.atRiskCount} nguy cơ · ${summary.inactiveCount} nghỉ học`
                )}
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-4">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>Lộ trình hôm nay</span>
                <CalendarCheck2 className="size-4 text-sky-500" />
              </div>
              <p className="mt-2 text-2xl font-bold tabular-nums">{planCompletionPct}%</p>
              <p className="mt-1 text-xs text-muted-foreground">
                {summary.todayItemsCompleted}/{summary.todayItemsTotal} nhiệm vụ · {summary.todayPlansTotal}/{summary.totalStudents} HS có LP
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-4">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>Làm chủ TB lớp</span>
                <Sparkles className="size-4 text-violet-500" />
              </div>
              <p className={cn("mt-2 text-2xl font-bold tabular-nums", masteryColor(summary.avgMastery))}>
                {summary.avgMastery}%
              </p>
              <Progress value={summary.avgMastery} className="mt-2 h-1.5" />
            </CardContent>
          </Card>

          <Card className="col-span-2 lg:col-span-1">
            <CardContent className="p-4">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>Việc cần duyệt</span>
                <CheckCircle2 className="size-4 text-amber-500" />
              </div>
              <p className="mt-2 text-2xl font-bold tabular-nums">{totalActionCount}</p>
              <div className="mt-1 flex flex-wrap gap-x-2 gap-y-0.5 text-[11px] text-muted-foreground">
                {actionItems && actionItems.examsNeedsReview > 0 && (
                  <Link to="/exams" className="text-primary hover:underline">
                    {actionItems.examsNeedsReview} bài thi
                  </Link>
                )}
                {actionItems && actionItems.openBugReports > 0 && (
                  <Link to="/bug-reports" className="text-primary hover:underline">
                    {actionItems.openBugReports} báo lỗi
                  </Link>
                )}
                {actionItems && actionItems.pendingRedemptions > 0 && (
                  <Link to="/gamification-settings" className="text-primary hover:underline">
                    {actionItems.pendingRedemptions} đổi thưởng
                  </Link>
                )}
                {totalActionCount === 0 && <span>Không có việc tồn đọng</span>}
              </div>
            </CardContent>
          </Card>
        </div>
      ) : null}

      {/* AI / Copy Integrity Alerts Banner */}
      {data && data.recentFlaggedAudits && data.recentFlaggedAudits.length > 0 && (
        <Card className="border-rose-500/35 bg-rose-500/[0.04]">
          <CardHeader className="flex flex-row items-center justify-between pb-2.5">
            <CardTitle className="flex items-center gap-2 text-base text-rose-700 dark:text-rose-300">
              <ShieldAlert className="size-4" />
              Cảnh báo nghi vấn AI / Copy code ({data.recentFlaggedAudits.length})
            </CardTitle>
            <Button size="xs" variant="outline" onClick={() => setRiskFilter("flagged")}>
              Lọc học sinh nghi vấn
            </Button>
          </CardHeader>
          <CardContent className={cn("grid gap-2.5 px-4 pb-4", data.recentFlaggedAudits.length === 1 ? "grid-cols-1" : "md:grid-cols-2")}>
            {data.recentFlaggedAudits.slice(0, 4).map((a) => (
              <div
                key={a.id}
                className="flex flex-col justify-between gap-2 rounded-xl border border-rose-500/25 bg-card p-3 sm:flex-row sm:items-center"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="truncate text-sm font-semibold">{a.studentName}</span>
                    <Badge
                      className={cn(
                        "text-[10px]",
                        a.verdict === "suspected_copy"
                          ? "bg-rose-600 text-white hover:bg-rose-600"
                          : "bg-red-500/15 text-red-700 hover:bg-red-500/20 dark:text-red-300",
                      )}
                    >
                      {a.verdict === "suspected_copy" ? "Nghi copy bạn" : "Nghi dùng AI"} · {a.suspicionScore}/100
                    </Badge>
                  </div>
                  <p className="truncate text-xs font-medium text-foreground/90">
                    {a.problemTitle} ({a.language.toUpperCase()})
                  </p>
                  {a.reasons[0] && (
                    <p className="truncate text-[11px] text-muted-foreground">
                      {a.reasons[0].label}
                    </p>
                  )}
                </div>
                <Link
                  to={`/students/${a.studentId}#authorship`}
                  className={cn(buttonVariants({ variant: "outline", size: "xs" }), "shrink-0")}
                >
                  Kiểm tra
                </Link>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {/* Intelligence Row: Urgent Queue + Class Bottlenecks */}
      {data && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* Urgent Attention Queue */}
          <Card className="lg:col-span-7">
            <CardHeader className="flex flex-row items-center justify-between pb-3">
              <CardTitle className="flex items-center gap-2 text-base">
                <AlertTriangle className="size-4 text-red-500" />
                Hàng đợi ưu tiên — Cần chú ý ngay
              </CardTitle>
              <Badge variant="outline" className="text-xs">
                {data.urgentStudents.length} học sinh
              </Badge>
            </CardHeader>
            <CardContent className="space-y-2.5 px-4 pb-4">
              {data.urgentStudents.length === 0 ? (
                <div className="rounded-lg border border-dashed py-8 text-center text-sm text-muted-foreground">
                  Tất cả học sinh đang giữ nhịp học ổn định.
                </div>
              ) : (
                data.urgentStudents.map((st) => (
                  <div
                    key={st.id}
                    className="flex flex-col gap-2.5 rounded-xl border bg-muted/20 p-3 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="flex min-w-0 items-start gap-3">
                      <StudentAvatar fullName={st.fullName} avatarUrl={st.avatarUrl} size="sm" showName={false} />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <Link
                            to={`/students/${st.id}`}
                            className="truncate text-sm font-semibold hover:text-primary"
                          >
                            {st.nickname || st.fullName}
                          </Link>
                          <Badge variant="outline" className={cn("text-[10px]", RISK_META[st.riskLevel].badgeClass)}>
                            {RISK_META[st.riskLevel].label}
                          </Badge>
                        </div>
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          {st.riskReasons.join(" · ")}
                        </p>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5 sm:pl-2">
                      <Button size="xs" variant="outline" onClick={() => setQuickStudent(st)}>
                        Sửa lộ trình
                      </Button>
                      <Link
                        to={`/students/${st.id}`}
                        className={buttonVariants({ variant: "default", size: "xs" })}
                      >
                        Hồ sơ 360°
                      </Link>
                    </div>
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          {/* Class Skill Bottlenecks & Code Misconceptions */}
          <Card className="lg:col-span-5">
            <CardHeader className="flex flex-row items-center justify-between pb-3">
              <CardTitle className="flex items-center gap-2 text-base">
                <Code2 className="size-4 text-primary" />
                Điểm nghẽn & Lỗi style cả lớp
              </CardTitle>
              <Link to="/teacher/skill-heatmap" className="text-xs font-medium text-primary hover:underline">
                Heatmap →
              </Link>
            </CardHeader>
            <CardContent className="space-y-4 px-4 pb-4">
              <div>
                <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                  Kỹ năng yếu phổ biến
                </p>
                {data.topSkillBottlenecks.length === 0 ? (
                  <p className="text-xs text-muted-foreground">Chưa đủ dữ liệu kỹ năng cả lớp.</p>
                ) : (
                  <div className="space-y-2">
                    {data.topSkillBottlenecks.slice(0, 4).map((b) => (
                      <div key={b.skillId} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="truncate pr-2 font-medium">{b.name}</span>
                          <span className="shrink-0 tabular-nums text-muted-foreground">
                            {b.affectedCount} HS · <strong className={masteryColor(b.avgMastery)}>{b.avgMastery}%</strong>
                          </span>
                        </div>
                        <Progress value={b.avgMastery} className="h-1.5" />
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="border-t pt-3">
                <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                  Lỗi code & thói quen lặp lại
                </p>
                {data.topMisconceptions.length === 0 ? (
                  <p className="text-xs text-muted-foreground">Chưa phát hiện lỗi lặp lại đáng kể.</p>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {data.topMisconceptions.map((m) => (
                      <Badge key={m.code} variant="outline" className="gap-1.5 py-1 text-xs font-normal">
                        <span className="font-medium">{m.label}</span>
                        <span className="rounded bg-muted px-1.5 py-0.5 text-[10.5px] font-semibold leading-normal tabular-nums">
                          {m.affectedCount} HS
                        </span>
                        <span className="hidden text-[10px] text-muted-foreground sm:inline">
                          {MISCONCEPTION_CATEGORY_LABELS[m.category] || m.category}
                        </span>
                      </Badge>
                    ))}
                  </div>
                )}
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Full Student Supervision Roster */}
      <Card>
        <CardHeader className="space-y-3 pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="text-base">Giám sát từng học sinh ({data?.students.length ?? 0})</CardTitle>
            <Button
              size="xs"
              variant="ghost"
              onClick={() => void overviewQuery.refetch()}
              disabled={overviewQuery.isFetching}
            >
              <RefreshCw className={cn("mr-1 size-3.5", overviewQuery.isFetching && "animate-spin")} />
              Làm mới
            </Button>
          </div>

          <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center">
            <div className="relative flex-1 lg:max-w-xs">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Tìm tên, chân dung, lỗi..."
                className="h-9 pl-9 text-sm"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {RISK_FILTERS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setRiskFilter(f.id)}
                  className={cn(
                    "rounded-full px-3 py-1 text-xs font-medium transition-colors",
                    riskFilter === f.id
                      ? "bg-foreground text-background"
                      : "bg-muted/80 text-muted-foreground hover:bg-muted hover:text-foreground",
                  )}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2 lg:ml-auto">
              {data && data.courses.length > 0 && (
                <select
                  value={courseId}
                  onChange={(e) => setCourseId(e.target.value)}
                  className="h-8 rounded-md border bg-background px-2 text-xs"
                >
                  <option value="">Tất cả khóa học</option>
                  {data.courses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.title}
                    </option>
                  ))}
                </select>
              )}
              {data && data.classGroups.length > 0 && (
                <select
                  value={classGroupId}
                  onChange={(e) => setClassGroupId(e.target.value)}
                  className="h-8 rounded-md border bg-background px-2 text-xs"
                >
                  <option value="">Tất cả lớp</option>
                  {data.classGroups.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name}
                    </option>
                  ))}
                </select>
              )}
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
                className="h-8 rounded-md border bg-background px-2 text-xs"
              >
                <option value="risk">Ưu tiên: Nguy cơ cao</option>
                <option value="authenticity_asc">Tin cậy tự code: Thấp → Cao</option>
                <option value="mastery_asc">Làm chủ: Thấp → Cao</option>
                <option value="mastery_desc">Làm chủ: Cao → Thấp</option>
                <option value="plan">Lộ trình: Chưa xong</option>
                <option value="inactive">Lâu chưa học</option>
                <option value="name">Tên A → Z</option>
              </select>
            </div>
          </div>
        </CardHeader>

        <CardContent className="p-0">
          {overviewQuery.isLoading ? (
            <div className="space-y-2 p-4">
              {Array.from({ length: 5 }).map((_, i) => (
                <Skeleton key={i} className="h-14 w-full rounded-lg" />
              ))}
            </div>
          ) : (data?.students || []).length === 0 ? (
            <div className="px-4 py-12 text-center text-sm text-muted-foreground">
              Không có học sinh nào khớp bộ lọc hiện tại.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="border-y bg-muted/40 text-left text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                  <tr>
                    <th className="px-3.5 py-2.5">Học sinh</th>
                    <th className="px-2.5 py-2.5">Trạng thái</th>
                    <th className="px-2.5 py-2.5">Chân dung & Style</th>
                    <th className="px-2.5 py-2.5">Lộ trình ngày</th>
                    <th className="px-2.5 py-2.5">Điểm yếu</th>
                    <th className="px-2.5 py-2.5">Làm chủ</th>
                    <th className="px-3.5 py-2.5 text-right whitespace-nowrap">Hành động</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {data!.students.map((st) => {
                    const rm = RISK_META[st.riskLevel as RiskLevel] || RISK_META.on_track;
                    const plan = st.todayPlan;
                    return (
                      <tr key={st.id} className="transition-colors hover:bg-muted/30">
                        <td className="px-3.5 py-2.5">
                          <div className="flex items-center gap-2">
                            <StudentAvatar fullName={st.fullName} avatarUrl={st.avatarUrl} size="sm" showName={false} />
                            <div className="min-w-0">
                              <Link
                                to={`/students/${st.id}`}
                                className="block max-w-[155px] truncate font-semibold hover:text-primary"
                              >
                                {st.fullName}
                              </Link>
                              <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground whitespace-nowrap">
                                <span>Lv.{st.level}</span>
                                <span className="inline-flex items-center gap-0.5 text-amber-600 dark:text-amber-400">
                                  <Flame className="size-3" />
                                  {st.streak}
                                </span>
                                <span className="inline-flex items-center gap-0.5">
                                  <Clock className="size-3" />
                                  {formatLastActive(st.daysSinceActive)}
                                </span>
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="px-2.5 py-2.5 whitespace-nowrap">
                          <div className="flex flex-col items-start gap-1">
                            <Badge variant="outline" className={cn("whitespace-nowrap text-[11px]", rm.badgeClass)}>
                              <span className={cn("mr-1.5 inline-block size-1.5 rounded-full", rm.dotClass)} />
                              {rm.label}
                            </Badge>
                            {st.flaggedSubmissionCount > 0 ? (
                              <Badge className="bg-rose-500/15 text-[10px] text-rose-700 hover:bg-rose-500/20 dark:text-rose-300">
                                <ShieldAlert className="mr-1 size-2.5" />
                                Nghi vấn ×{st.flaggedSubmissionCount}
                              </Badge>
                            ) : st.authenticityScore < 85 ? (
                              <span className="text-[10px] font-medium text-amber-600 dark:text-amber-400">
                                Tin cậy {st.authenticityScore}%
                              </span>
                            ) : null}
                          </div>
                        </td>
                        <td className="max-w-[165px] px-2.5 py-2.5">
                          <p className="truncate text-xs font-medium">{st.archetype}</p>
                          <p className="truncate text-[11px] text-muted-foreground">{st.styleHeadline}</p>
                        </td>
                        <td className="px-2.5 py-2.5 whitespace-nowrap">
                          {plan ? (
                            <div className="flex items-center gap-1.5">
                              <div className="flex items-center gap-1">
                                {plan.items.slice(0, 5).map((it) => (
                                  <span
                                    key={it.id}
                                    title={it.title}
                                    className={cn(
                                      "size-2.5 rounded-full",
                                      it.status === "completed"
                                        ? "bg-emerald-500"
                                        : it.status === "skipped"
                                          ? "bg-slate-300 dark:bg-slate-700"
                                          : it.pinnedByTeacher
                                            ? "bg-primary"
                                            : "bg-amber-400/70",
                                    )}
                                  />
                                ))}
                              </div>
                              <span className="text-xs font-medium tabular-nums">
                                {plan.completedCount}/{plan.totalCount}
                              </span>
                            </div>
                          ) : (
                            <span className="text-xs text-muted-foreground">Chưa tạo</span>
                          )}
                        </td>
                        <td className="max-w-[145px] px-2.5 py-2.5">
                          {st.topWeaknesses.length > 0 ? (
                            <div className="flex flex-wrap gap-1">
                              {st.topWeaknesses.slice(0, 2).map((w) => (
                                <Badge key={w.tag} variant="secondary" className="max-w-[145px] text-[11px]">
                                  <span className="truncate">{w.tag}</span>
                                </Badge>
                              ))}
                            </div>
                          ) : (
                            <span className="text-xs text-muted-foreground">—</span>
                          )}
                        </td>
                        <td className="px-2.5 py-2.5">
                          <div className="w-16 space-y-1">
                            <span className={cn("text-xs font-bold tabular-nums", masteryColor(st.overallMastery))}>
                              {st.overallMastery}%
                            </span>
                            <Progress value={st.overallMastery} className="h-1.5" />
                          </div>
                        </td>
                        <td className="px-3.5 py-2.5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <Button size="xs" variant="outline" onClick={() => setQuickStudent(st)}>
                              Chỉnh LP
                            </Button>
                            <Link
                              to={`/students/${st.id}`}
                              className={buttonVariants({ variant: "default", size: "xs" })}
                            >
                              Hồ sơ
                            </Link>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <QuickPlanDrawer
        student={quickStudent}
        open={Boolean(quickStudent)}
        onOpenChange={(v) => {
          if (!v) setQuickStudent(null);
        }}
        onChanged={() => void queryClient.invalidateQueries({ queryKey: ["supervision-overview"] })}
      />
    </div>
  );
}
