import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  Brain,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Code2,
  ExternalLink,
  Flame,
  Loader2,
  MessageSquarePlus,
  Pin,
  Plus,
  Save,
  ScanSearch,
  Send,
  Sparkles,
  Target,
  Trash2,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import { Link } from "react-router-dom";
import { Card, CardContent, CardHeader, CardTitle } from "../../components/ui/card";
import { Button, buttonVariants } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import { Badge } from "../../components/ui/badge";
import { Progress } from "../../components/ui/progress";
import { Skeleton } from "../../components/ui/skeleton";
import { useToast } from "../../hooks/useToast";
import {
  addStudentCoachingNote,
  CATEGORY_LABELS,
  deleteStudentCoachingNote,
  deleteStudentDailyPlanItem,
  fetchStudentDossier,
  generateStudentDailyPlan,
  MISCONCEPTION_CATEGORY_LABELS,
  RISK_META,
  saveStudentPlanNote,
  scanStudentAuthorship,
  TONE_LABELS,
  TRACK_LABELS,
  triggerStudentAnalyze,
  updateStudentAiProfile,
  updateStudentDailyPlanItem,
  type CoachingTone,
  type TargetTrack,
} from "../../lib/supervisionApi";
import type { DailyStudyPlan } from "../../lib/api";
import { cn } from "../../lib/utils";
import DailyPlanEditorModal from "./DailyPlanEditorModal";
import StudentAuthorshipPanel from "./StudentAuthorshipPanel";

const DEBUG_HABIT_LABELS: Record<string, string> = {
  careful_tester: "Kiểm thử kỹ",
  iterative_debugger: "Sửa dần theo test",
  trial_and_error_submitter: "Hay nộp thử-sai",
  hint_reliant: "Phụ thuộc gợi ý",
  speed_solver: "Giải nhanh chuẩn",
  new_learner: "Người mới",
};

const NAMING_LABELS: Record<string, string> = {
  single_letter: "1 ký tự (a, b, x)",
  short_abbreviated: "Viết tắt ngắn",
  descriptive_snake: "snake_case rõ nghĩa",
  camel_case: "camelCase rõ nghĩa",
  mixed: "Pha trộn",
  unknown: "Chưa đủ mẫu",
};

const STRUCTURE_LABELS: Record<string, string> = {
  clean_modular: "Tách hàm mô-đun sạch",
  helper_functions: "Có tách hàm phụ",
  monolithic_main: "Dồn trong hàm main",
  unknown: "Chưa đủ mẫu",
};

const NOTE_TYPE_LABELS: Record<string, { label: string; cls: string }> = {
  encouragement: { label: "Động viên", cls: "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300" },
  intervention: { label: "Can thiệp", cls: "border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-300" },
  plan_override: { label: "Đổi lộ trình", cls: "border-primary/30 bg-primary/10 text-primary" },
  observation: { label: "Quan sát", cls: "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300" },
};

export default function StudentAiDossierPanel({
  studentId,
  studentName,
  weaknessTagSlot,
}: {
  studentId: string;
  studentName?: string;
  weaknessTagSlot?: ReactNode;
}) {
  const toast = useToast();
  const queryClient = useQueryClient();

  const dossierQuery = useQuery({
    queryKey: ["student-dossier", studentId],
    queryFn: () => fetchStudentDossier(studentId),
    enabled: Boolean(studentId),
  });

  const dossier = dossierQuery.data;
  const profile = dossier?.profile;
  const style = dossier?.codeStyle;
  const ks = dossier?.knowledgeSummary;
  const displayName = studentName || dossier?.student.nickname || dossier?.student.fullName || "học sinh";

  // Goal & directive form state
  const [targetTrack, setTargetTrack] = useState<TargetTrack>("auto");
  const [dailyMinutes, setDailyMinutes] = useState(35);
  const [coachingTone, setCoachingTone] = useState<CoachingTone>("encouraging");
  const [directive, setDirective] = useState("");
  const [autoPlan, setAutoPlan] = useState(true);
  const [savingGoal, setSavingGoal] = useState(false);

  // Plan viewer & note editor
  const [selectedDay, setSelectedDay] = useState<string>("");
  const [planNoteDraft, setPlanNoteDraft] = useState("");
  const [savingPlanNote, setSavingPlanNote] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [scanningAuthorship, setScanningAuthorship] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [editorOpen, setEditorOpen] = useState(false);
  const [showExamples, setShowExamples] = useState(false);

  // Coaching note composer
  const [noteType, setNoteType] = useState("encouragement");
  const [noteMessage, setNoteMessage] = useState("");
  const [noteVisible, setNoteVisible] = useState(true);
  const [savingNote, setSavingNote] = useState(false);

  useEffect(() => {
    if (!profile) return;
    setTargetTrack(profile.targetTrack);
    setDailyMinutes(profile.dailyMinutesBudget);
    setCoachingTone(profile.coachingTone);
    setDirective(profile.teacherDirective || "");
    setAutoPlan(profile.autoDailyPlanEnabled);
  }, [profile]);

  const activePlan: DailyStudyPlan | null = useMemo(() => {
    if (!dossier) return null;
    if (selectedDay) {
      return dossier.planHistory.find((p) => p.day === selectedDay) || dossier.todayPlan || null;
    }
    return dossier.todayPlan || dossier.planHistory[0] || null;
  }, [dossier, selectedDay]);

  useEffect(() => {
    setPlanNoteDraft(activePlan?.teacherNote || "");
  }, [activePlan?.id, activePlan?.teacherNote]);

  const invalidate = async () => {
    await queryClient.invalidateQueries({ queryKey: ["student-dossier", studentId] });
    await queryClient.invalidateQueries({ queryKey: ["supervision-overview"] });
  };

  const handleDeepAnalyze = async () => {
    setAnalyzing(true);
    try {
      await triggerStudentAnalyze(studentId, true);
      toast.success({ title: "Đã phân tích sâu hồ sơ & độ tin cậy tự code của học sinh." });
      await invalidate();
    } catch {
      toast.error({ title: "Không thể phân tích hồ sơ học sinh." });
    } finally {
      setAnalyzing(false);
    }
  };

  const handleScanAuthorship = async () => {
    setScanningAuthorship(true);
    try {
      await scanStudentAuthorship(studentId);
      toast.success({ title: "Đã quét lại toàn bộ bài nộp & cập nhật vân tay tự code." });
      await invalidate();
    } catch {
      toast.error({ title: "Không thể quét độ tin cậy bài nộp." });
    } finally {
      setScanningAuthorship(false);
    }
  };

  const handleSaveGoals = async () => {
    setSavingGoal(true);
    try {
      await updateStudentAiProfile(studentId, {
        targetTrack,
        dailyMinutesBudget: dailyMinutes,
        coachingTone,
        teacherDirective: directive.trim() || null,
        autoDailyPlanEnabled: autoPlan,
      });
      toast.success({ title: "Đã lưu mục tiêu cá nhân hóa & chỉ đạo cho AI." });
      await invalidate();
    } catch {
      toast.error({ title: "Không thể lưu cấu hình." });
    } finally {
      setSavingGoal(false);
    }
  };

  const handleGeneratePlan = async () => {
    setGenerating(true);
    try {
      const plan = await generateStudentDailyPlan(studentId, {
        day: activePlan?.day || undefined,
        forceRegenerate: true,
        useAi: true,
      });
      setSelectedDay(plan.day);
      toast.success({ title: "Đã tạo lại lộ trình ngày mới (giữ nguyên mục đã xong & đã ghim)." });
      await invalidate();
    } catch {
      toast.error({ title: "Không thể tạo lại lộ trình ngày." });
    } finally {
      setGenerating(false);
    }
  };

  const handleSavePlanNote = async () => {
    setSavingPlanNote(true);
    try {
      await saveStudentPlanNote(studentId, planNoteDraft, activePlan?.day);
      toast.success({ title: planNoteDraft.trim() ? "Đã gửi lời nhắn trên lộ trình ngày." : "Đã xóa lời nhắn." });
      await invalidate();
    } catch {
      toast.error({ title: "Không thể lưu lời nhắn." });
    } finally {
      setSavingPlanNote(false);
    }
  };

  const handleToggleItemPin = async (itemId: string, pinned: boolean) => {
    try {
      await updateStudentDailyPlanItem(studentId, itemId, { pinnedByTeacher: !pinned });
      await invalidate();
    } catch {
      toast.error({ title: "Không thể đổi ghim." });
    }
  };

  const handleToggleItemDone = async (itemId: string, currentStatus: string) => {
    try {
      const next = currentStatus === "completed" ? "pending" : "completed";
      await updateStudentDailyPlanItem(studentId, itemId, { status: next });
      await invalidate();
    } catch {
      toast.error({ title: "Không thể cập nhật trạng thái." });
    }
  };

  const handleDeleteItem = async (itemId: string) => {
    try {
      await deleteStudentDailyPlanItem(studentId, itemId);
      toast.success({ title: "Đã xóa nhiệm vụ." });
      await invalidate();
    } catch {
      toast.error({ title: "Không thể xóa nhiệm vụ." });
    }
  };

  const handleAddCoachingNote = async () => {
    if (!noteMessage.trim()) return;
    setSavingNote(true);
    try {
      await addStudentCoachingNote(studentId, {
        type: noteType,
        message: noteMessage.trim(),
        visibleToStudent: noteVisible,
        planDay: activePlan?.day,
      });
      setNoteMessage("");
      toast.success({ title: noteVisible ? "Đã lưu & gửi ghi chú cho học sinh." : "Đã lưu ghi chú nội bộ." });
      await invalidate();
    } catch {
      toast.error({ title: "Không thể lưu ghi chú." });
    } finally {
      setSavingNote(false);
    }
  };

  const handleDeleteCoachingNote = async (noteId: string) => {
    try {
      await deleteStudentCoachingNote(studentId, noteId);
      await invalidate();
    } catch {
      toast.error({ title: "Không thể xóa ghi chú." });
    }
  };

  if (dossierQuery.isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-36 w-full rounded-xl" />
        <div className="grid gap-4 lg:grid-cols-2">
          <Skeleton className="h-72 rounded-xl" />
          <Skeleton className="h-72 rounded-xl" />
        </div>
        <Skeleton className="h-80 w-full rounded-xl" />
      </div>
    );
  }

  if (dossierQuery.isError || !dossier || !profile) {
    return (
      <Card>
        <CardContent className="p-8 text-center text-sm text-muted-foreground">
          Không tải được hồ sơ AI của học sinh.{" "}
          <Button variant="link" size="sm" onClick={() => void dossierQuery.refetch()}>
            Thử lại
          </Button>
        </CardContent>
      </Card>
    );
  }

  const riskMeta = RISK_META[profile.riskLevel];
  const cppPct =
    style && style.languages.cpp + style.languages.python > 0
      ? Math.round((style.languages.cpp / (style.languages.cpp + style.languages.python)) * 100)
      : 0;
  const activePlanItems = activePlan?.items.filter((i) => i.status !== "skipped") || [];
  const activePlanDone = activePlanItems.filter((i) => i.status === "completed").length;
  const activePlanPct = activePlanItems.length > 0 ? Math.round((activePlanDone / activePlanItems.length) * 100) : 0;

  return (
    <div className="space-y-5 pb-20">
      {/* AI Diagnosis Hero Card */}
      <Card className="border-primary/20 bg-gradient-to-br from-primary/[0.04] via-card to-card">
        <CardContent className="p-5">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
            <div className="min-w-0 space-y-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-semibold text-primary">
                  <Brain className="size-3.5" />
                  {profile.analysisSource === "ai" ? "AI phân tích sâu" : "Phân tích tự động"}
                </span>
                <Badge variant="outline" className={riskMeta.badgeClass}>
                  <span className={cn("mr-1.5 size-1.5 rounded-full", riskMeta.dotClass)} />
                  {riskMeta.label} · {profile.riskScore}/100
                </Badge>
                {profile.lastAnalyzedAt && (
                  <span className="text-[11px] text-muted-foreground">
                    Cập nhật {new Date(profile.lastAnalyzedAt).toLocaleString("vi-VN")}
                  </span>
                )}
              </div>

              <h2 className="text-xl font-bold tracking-tight">{profile.archetype}</h2>
              <p className="max-w-3xl text-sm leading-relaxed text-foreground/90">
                {profile.aiPersonaSummary || "Chưa có nhận định chi tiết."}
              </p>

              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-1 text-xs">
                <span className="inline-flex items-center gap-1.5 font-medium text-primary">
                  <Target className="size-3.5" />
                  Trọng tâm 3 ngày tới: <span className="font-normal text-foreground">{profile.aiNextFocus}</span>
                </span>
              </div>

              {profile.riskReasons.length > 0 && profile.riskLevel !== "on_track" && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {profile.riskReasons.map((r) => (
                    <Badge key={r} variant="outline" className="border-amber-500/30 bg-amber-500/10 text-[11px] text-amber-800 dark:text-amber-300">
                      <AlertTriangle className="mr-1 size-3" /> {r}
                    </Badge>
                  ))}
                </div>
              )}
            </div>

            <div className="flex shrink-0 flex-wrap gap-2">
              <Button size="sm" onClick={() => void handleDeepAnalyze()} disabled={analyzing}>
                {analyzing ? <Loader2 className="mr-1.5 size-4 animate-spin" /> : <Sparkles className="mr-1.5 size-4" />}
                Phân tích sâu AI
              </Button>
              <Button size="sm" variant="outline" onClick={() => setEditorOpen(true)}>
                <Plus className="mr-1.5 size-4" /> Giao nhiệm vụ ngày
              </Button>
            </div>
          </div>

          {ks && (
            <div className="mt-4 grid grid-cols-2 gap-2.5 border-t pt-4 sm:grid-cols-4 lg:grid-cols-6">
              <div className="flex flex-col justify-between rounded-lg bg-background/70 px-3 py-2">
                <p className="text-[11px] text-muted-foreground">Làm chủ TB</p>
                <p className="text-lg font-bold tabular-nums">{ks.overallMastery}%</p>
              </div>
              <div className="flex flex-col justify-between rounded-lg bg-background/70 px-3 py-2">
                <p className="text-[11px] text-muted-foreground">Kỹ năng yếu</p>
                <p className="text-lg font-bold tabular-nums text-red-600 dark:text-red-400">{ks.weakCount}</p>
              </div>
              <div className="flex flex-col justify-between rounded-lg bg-background/70 px-3 py-2">
                <p className="text-[11px] text-muted-foreground">Sắp quên</p>
                <p className="text-lg font-bold tabular-nums text-amber-600 dark:text-amber-400">{ks.dueForReviewCount}</p>
              </div>
              <div className="flex flex-col justify-between rounded-lg bg-background/70 px-3 py-2">
                <p className="text-[11px] text-muted-foreground">Tuân thủ LP 14n</p>
                <p className="text-lg font-bold tabular-nums">{ks.planAdherence14d.ratePct}%</p>
              </div>
              <div className="flex flex-col justify-between rounded-lg bg-background/70 px-3 py-2">
                <p className="text-[11px] text-muted-foreground">Video đã xem</p>
                <p className="text-lg font-bold tabular-nums">{ks.videosCompleted}</p>
              </div>
              <div className="flex flex-col justify-between rounded-lg bg-background/70 px-3 py-2">
                <p className="text-[11px] text-muted-foreground">Tin cậy tự code</p>
                <div className="flex flex-wrap items-baseline gap-1.5">
                  <p
                    className={cn(
                      "text-lg font-bold tabular-nums",
                      profile.authenticityScore >= 85
                        ? "text-emerald-600 dark:text-emerald-400"
                        : profile.authenticityScore >= 65
                          ? "text-amber-600 dark:text-amber-400"
                          : "text-red-600 dark:text-red-400",
                    )}
                  >
                    {profile.authenticityScore}%
                  </p>
                  {profile.flaggedSubmissionCount > 0 && (
                    <span className="rounded-full bg-rose-500/15 px-1.5 py-0.5 text-[10px] font-semibold leading-normal text-rose-600 dark:text-rose-400">
                      {profile.flaggedSubmissionCount} nghi vấn
                    </span>
                  )}
                </div>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* 2-Column Deep Profile: Code Style Fingerprint + Knowledge & Misconceptions */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Code Style Fingerprint */}
        <Card className="lg:col-span-6">
          <CardHeader className="flex flex-row items-center justify-between gap-2 pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <Code2 className="size-4 text-primary" />
              Vân tay Style Code & Thực lực gốc
            </CardTitle>
            <div className="flex items-center gap-1.5">
              <Button size="xs" variant="outline" onClick={() => void handleScanAuthorship()} disabled={scanningAuthorship}>
                {scanningAuthorship ? <Loader2 className="mr-1 size-3 animate-spin" /> : <ScanSearch className="mr-1 size-3" />}
                Quét
              </Button>
              {style && (
                <Badge variant="secondary" className="tabular-nums text-xs">
                  {style.sampleCount} mẫu code
                </Badge>
              )}
            </div>
          </CardHeader>
          <CardContent className="space-y-4 px-4 pb-4">
            {dossier.authorship?.trueCapabilitySummary && (
              <div className="rounded-lg border border-primary/20 bg-primary/[0.04] px-3 py-2.5 text-xs leading-relaxed text-foreground/90">
                <p className="font-semibold text-primary">Ước lượng thực lực gốc</p>
                <p className="mt-0.5">
                  {dossier.authorship.trueCapabilitySummary.replace(/^Thực lực tự code ước lượng:\s*/i, "")}
                </p>
              </div>
            )}
            {!style || style.sampleCount === 0 ? (
              <p className="rounded-lg border border-dashed py-8 text-center text-sm text-muted-foreground">
                Chưa có mẫu code nào để phân tích phong cách viết code.
              </p>
            ) : (
              <>
                {/* Language Split */}
                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs">
                    <span className="font-medium">C++ ({style.languages.cpp})</span>
                    <span className="font-medium">Python ({style.languages.python})</span>
                  </div>
                  <div className="flex h-2.5 overflow-hidden rounded-full bg-muted">
                    <div className="bg-indigo-600 transition-all" style={{ width: `${cppPct}%` }} />
                    <div className="bg-amber-500 transition-all" style={{ width: `${100 - cppPct}%` }} />
                  </div>
                </div>

                {/* Key Style Metrics */}
                <div className="grid grid-cols-2 gap-2.5 text-xs sm:grid-cols-3">
                  <div className="rounded-lg border bg-muted/25 p-2.5">
                    <p className="text-[11px] text-muted-foreground">Debug</p>
                    <p className="mt-0.5 font-semibold">{DEBUG_HABIT_LABELS[style.debuggingHabit] || style.debuggingHabit}</p>
                  </div>
                  <div className="rounded-lg border bg-muted/25 p-2.5">
                    <p className="text-[11px] text-muted-foreground">Đặt tên biến</p>
                    <p className="mt-0.5 font-semibold">{NAMING_LABELS[style.namingStyle] || style.namingStyle}</p>
                  </div>
                  <div className="rounded-lg border bg-muted/25 p-2.5">
                    <p className="text-[11px] text-muted-foreground">Cấu trúc</p>
                    <p className="mt-0.5 font-semibold">{STRUCTURE_LABELS[style.structureStyle] || style.structureStyle}</p>
                  </div>
                  <div className="rounded-lg border bg-muted/25 p-2.5">
                    <p className="text-[11px] text-muted-foreground">AC lần đầu</p>
                    <p className="mt-0.5 font-bold tabular-nums">{style.telemetry.firstTryAcRate}%</p>
                  </div>
                  <div className="rounded-lg border bg-muted/25 p-2.5">
                    <p className="text-[11px] text-muted-foreground">TB lần nộp/AC</p>
                    <p className="mt-0.5 font-bold tabular-nums">{style.telemetry.avgAttemptsToAc || "—"}</p>
                  </div>
                  <div className="rounded-lg border bg-muted/25 p-2.5">
                    <p className="text-[11px] text-muted-foreground">Nộp nhanh &lt;45s</p>
                    <p className="mt-0.5 font-bold tabular-nums">{style.telemetry.quickResubmitRate}%</p>
                  </div>
                </div>

                {/* Indentation & Verdicts */}
                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs">
                    <span className="text-muted-foreground">Độ đồng đều thụt lề · TB {style.avgLinesPerSolution} dòng/bài</span>
                    <span className="font-semibold tabular-nums">{style.indentationConsistency}%</span>
                  </div>
                  <Progress value={style.indentationConsistency} className="h-1.5" />
                </div>

                <div className="flex flex-wrap gap-1.5 text-[11px]">
                  <Badge className="bg-emerald-500/15 text-emerald-700 hover:bg-emerald-500/20 dark:text-emerald-300">
                    AC {style.verdictCounts.ac}
                  </Badge>
                  <Badge className="bg-red-500/15 text-red-700 hover:bg-red-500/20 dark:text-red-300">
                    WA {style.verdictCounts.wa}
                  </Badge>
                  <Badge className="bg-amber-500/15 text-amber-700 hover:bg-amber-500/20 dark:text-amber-300">
                    TLE {style.verdictCounts.tle}
                  </Badge>
                  <Badge variant="outline">RE {style.verdictCounts.re}</Badge>
                  <Badge variant="outline">CE {style.verdictCounts.ce}</Badge>
                  {style.languages.cpp > 0 && (
                    <>
                      <Badge variant="outline">Fast I/O {style.cppHabits.usesFastIoRate}%</Badge>
                      <Badge variant="outline">long long {style.cppHabits.usesLongLongRate}%</Badge>
                      <Badge variant="outline">STL {style.cppHabits.stlUsageRate}%</Badge>
                    </>
                  )}
                </div>

                {/* Signature habits */}
                <ul className="space-y-1.5 border-t pt-3 text-xs leading-relaxed text-foreground/90">
                  {style.signatureHabits.map((h) => (
                    <li key={h} className="flex items-start gap-2">
                      <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-primary" />
                      <span>{h}</span>
                    </li>
                  ))}
                </ul>

                {/* Expandable Real Code Excerpts */}
                {dossier.codeExamples.length > 0 && (
                  <div className="border-t pt-2">
                    <button
                      type="button"
                      onClick={() => setShowExamples((v) => !v)}
                      className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-xs font-semibold text-primary hover:bg-primary/5"
                    >
                      <span>Xem {dossier.codeExamples.length} mẫu code thực tế</span>
                      {showExamples ? <ChevronUp className="size-4" /> : <ChevronDown className="size-4" />}
                    </button>
                    {showExamples && (
                      <div className="mt-2 space-y-3">
                        {dossier.codeExamples.map((ex, i) => (
                          <div key={`${ex.title}-${i}`} className="overflow-hidden rounded-lg border bg-slate-950 text-slate-100">
                            <div className="flex items-center justify-between border-b border-slate-800 px-3 py-1.5 text-[11px]">
                              <span className="truncate font-medium">
                                {ex.title} · {ex.language.toUpperCase()}
                              </span>
                              <Badge
                                className={cn(
                                  "ml-2 shrink-0 text-[10px]",
                                  ex.verdict === "AC" ? "bg-emerald-600 text-white" : "bg-red-600 text-white",
                                )}
                              >
                                {ex.verdict}
                              </Badge>
                            </div>
                            <pre className="max-h-56 overflow-x-auto overflow-y-auto p-3 font-mono text-[11px] leading-relaxed">
                              {ex.snippet}
                            </pre>
                            <p className="border-t border-slate-800 bg-slate-900 px-3 py-1.5 text-[11px] text-amber-300">
                              Nhận xét: {ex.observation}
                            </p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </>
            )}
          </CardContent>
        </Card>

        {/* Misconceptions + Knowledge Summary */}
        <Card className="lg:col-span-6">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <AlertTriangle className="size-4 text-amber-500" />
              Kiến thức Đúng / Sai & Lỗi hay mắc
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4 px-4 pb-4">
            {/* Skill Health Summary Tiles */}
            {ks && (
              <div className="grid grid-cols-3 gap-2 text-center text-xs">
                <div className="rounded-lg border border-emerald-500/20 bg-emerald-500/[0.06] px-2 py-2">
                  <p className="text-[11px] text-emerald-700 dark:text-emerald-300">Vững ≥75%</p>
                  <p className="mt-0.5 text-base font-bold tabular-nums text-emerald-700 dark:text-emerald-300">
                    {ks.strongCount}
                  </p>
                </div>
                <div className="rounded-lg border border-amber-500/20 bg-amber-500/[0.06] px-2 py-2">
                  <p className="text-[11px] text-amber-700 dark:text-amber-300">Đang rèn</p>
                  <p className="mt-0.5 text-base font-bold tabular-nums text-amber-700 dark:text-amber-300">
                    {ks.developingCount}
                  </p>
                </div>
                <div className="rounded-lg border border-red-500/20 bg-red-500/[0.06] px-2 py-2">
                  <p className="text-[11px] text-red-700 dark:text-red-300">Cần bù &lt;50%</p>
                  <p className="mt-0.5 text-base font-bold tabular-nums text-red-700 dark:text-red-300">
                    {ks.weakCount}
                  </p>
                </div>
              </div>
            )}

            {/* Detected Misconceptions */}
            {dossier.misconceptions.length === 0 ? (
              <p className="rounded-lg border border-dashed py-5 text-center text-xs text-muted-foreground">
                Chưa phát hiện lỗi code hoặc nhầm lẫn khái niệm lặp lại.
              </p>
            ) : (
              <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
                {dossier.misconceptions.map((m) => (
                  <div key={m.code} className="rounded-lg border bg-muted/20 p-2.5 text-xs">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-semibold text-foreground">{m.label}</span>
                      <Badge variant="outline" className="text-[10px]">
                        {MISCONCEPTION_CATEGORY_LABELS[m.category] || m.category}
                      </Badge>
                      <Badge
                        className={cn(
                          "ml-auto text-[10px]",
                          m.severity >= 4
                            ? "bg-red-500/15 text-red-700 dark:text-red-300"
                            : "bg-amber-500/15 text-amber-700 dark:text-amber-300",
                        )}
                      >
                        Mức {m.severity}/5 · ×{m.occurrences}
                      </Badge>
                    </div>
                    <p className="mt-1 text-[11px] text-muted-foreground">{m.evidenceSummary}</p>
                    <p className="mt-1 rounded bg-background px-2 py-1 text-[11px] text-foreground/90">
                      Cách sửa: {m.coachingFix}
                    </p>
                  </div>
                ))}
              </div>
            )}

            {/* Strongest vs Weakest skills */}
            {ks && (ks.strongestSkills.length > 0 || ks.weakestSkills.length > 0) && (
              <div className="grid gap-3 border-t pt-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <p className="flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                    <TrendingUp className="size-3.5" /> Nắm chắc nhất
                  </p>
                  {ks.strongestSkills.slice(0, 3).map((s) => (
                    <div key={s.skillId} className="flex justify-between rounded bg-emerald-500/5 px-2 py-1 text-xs">
                      <span className="truncate pr-2">{s.name}</span>
                      <span className="font-bold tabular-nums text-emerald-700 dark:text-emerald-400">{s.masteryPct}%</span>
                    </div>
                  ))}
                </div>
                <div className="space-y-1.5">
                  <p className="flex items-center gap-1 text-[11px] font-semibold text-red-600 dark:text-red-400">
                    <TrendingDown className="size-3.5" /> Cần bù gấp
                  </p>
                  {ks.weakestSkills.slice(0, 3).map((s) => (
                    <div key={s.skillId} className="flex justify-between rounded bg-red-500/5 px-2 py-1 text-xs">
                      <span className="truncate pr-2">{s.name}</span>
                      <span className="font-bold tabular-nums text-red-600 dark:text-red-400">{s.masteryPct}%</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Teacher-only Code Authorship & AI/Copy Verification Panel */}
      <StudentAuthorshipPanel
        authorship={dossier.authorship}
        scanning={scanningAuthorship}
        onScan={() => void handleScanAuthorship()}
        onChanged={() => void invalidate()}
      />

      {/* Weakness Tag Editor Slot (reuses existing WeaknessTagSection cleanly) */}
      {weaknessTagSlot}

      {/* Daily Study Plan & Teacher Control Studio */}
      <Card>
        <CardHeader className="space-y-3 border-b pb-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <Calendar className="size-4 text-primary" />
              Lộ trình học mỗi ngày & Điều khiển của giáo viên
            </CardTitle>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" onClick={() => void handleGeneratePlan()} disabled={generating}>
                {generating ? <Loader2 className="mr-1.5 size-3.5 animate-spin" /> : <Sparkles className="mr-1.5 size-3.5" />}
                Tạo lại bằng AI
              </Button>
              <Button size="sm" onClick={() => setEditorOpen(true)}>
                <Plus className="mr-1.5 size-3.5" /> Giao nhiệm vụ
              </Button>
            </div>
          </div>

          {/* Inline Teacher Goal & AI Directive Bar */}
          <div className="grid gap-3 rounded-xl border bg-muted/25 p-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-1">
              <label className="text-[11px] font-medium text-muted-foreground">Định hướng lộ trình</label>
              <select
                value={targetTrack}
                onChange={(e) => setTargetTrack(e.target.value as TargetTrack)}
                className="h-9 w-full rounded-md border bg-background px-2 text-xs"
              >
                {(Object.keys(TRACK_LABELS) as TargetTrack[]).map((k) => (
                  <option key={k} value={k}>
                    {TRACK_LABELS[k]}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-[11px] font-medium text-muted-foreground">Thời lượng mỗi ngày</label>
              <select
                value={dailyMinutes}
                onChange={(e) => setDailyMinutes(Number(e.target.value))}
                className="h-9 w-full rounded-md border bg-background px-2 text-xs"
              >
                {[15, 20, 30, 35, 45, 60, 90].map((m) => (
                  <option key={m} value={m}>
                    {m} phút / ngày
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-[11px] font-medium text-muted-foreground">Giọng điệu kèm cặp AI</label>
              <select
                value={coachingTone}
                onChange={(e) => setCoachingTone(e.target.value as CoachingTone)}
                className="h-9 w-full rounded-md border bg-background px-2 text-xs"
              >
                {(Object.keys(TONE_LABELS) as CoachingTone[]).map((k) => (
                  <option key={k} value={k}>
                    {TONE_LABELS[k]}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex items-end justify-between gap-2">
              <label className="flex cursor-pointer items-center gap-2 pb-2 text-xs">
                <input
                  type="checkbox"
                  checked={autoPlan}
                  onChange={(e) => setAutoPlan(e.target.checked)}
                  className="size-4 accent-primary"
                />
                Tự tạo mỗi ngày
              </label>
              <Button size="sm" variant="secondary" onClick={() => void handleSaveGoals()} disabled={savingGoal}>
                {savingGoal ? <Loader2 className="mr-1 size-3.5 animate-spin" /> : <Save className="mr-1 size-3.5" />}
                Lưu mục tiêu
              </Button>
            </div>
            <div className="space-y-1 sm:col-span-2 lg:col-span-4">
              <label className="text-[11px] font-medium text-muted-foreground">
                Chỉ đạo riêng cho AI (AI sẽ ưu tiên khi lập lộ trình mỗi ngày)
              </label>
              <Input
                value={directive}
                onChange={(e) => setDirective(e.target.value)}
                placeholder="VD: Chuẩn bị thi HSG quận tháng sau, tập trung sửa lỗi tràn số long long và tăng bài mảng cộng dồn..."
                className="bg-background text-xs"
              />
            </div>
          </div>

          {/* 14-day interactive adherence strip */}
          {dossier.planHistory.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1 text-[11px] font-medium text-muted-foreground">14 ngày gần đây:</span>
              {dossier.planHistory.map((p) => {
                const active = activePlan?.day === p.day;
                return (
                  <button
                    key={p.day}
                    type="button"
                    onClick={() => setSelectedDay(p.day)}
                    className={cn(
                      "rounded-md border px-2 py-1 font-mono text-[11px] transition-colors",
                      active && "ring-2 ring-primary",
                      p.status === "completed"
                        ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                        : p.status === "in_progress"
                          ? "border-amber-500/40 bg-amber-500/15 text-amber-700 dark:text-amber-300"
                          : "bg-muted/50 text-muted-foreground",
                    )}
                  >
                    {p.day.slice(5)}
                  </button>
                );
              })}
            </div>
          )}
        </CardHeader>

        <CardContent className="space-y-4 p-4">
          {!activePlan ? (
            <div className="rounded-xl border border-dashed py-10 text-center text-sm text-muted-foreground">
              Chưa có lộ trình ngày nào. Nhấn <strong>Tạo lại bằng AI</strong> hoặc <strong>Giao nhiệm vụ</strong> để bắt đầu.
            </div>
          ) : (
            <>
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div className="space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs text-muted-foreground">{activePlan.day}</span>
                    <Badge variant="outline" className="text-[10px]">
                      {activePlan.generatedBy === "ai"
                        ? "AI thiết kế"
                        : activePlan.generatedBy === "hybrid"
                          ? "AI + Giáo viên"
                          : activePlan.generatedBy === "teacher"
                            ? "Giáo viên thiết kế"
                            : "Lộ trình tự động"}
                    </Badge>
                    <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                      <Clock className="size-3" /> ~{activePlan.estimatedMinutes} phút
                    </span>
                  </div>
                  <h3 className="text-base font-bold">{activePlan.focusTitle || "Lộ trình hôm nay"}</h3>
                  {activePlan.coachMessage && (
                    <p className="text-xs text-muted-foreground">{activePlan.coachMessage}</p>
                  )}
                </div>
                <div className="w-full sm:w-44">
                  <div className="mb-1 flex justify-between text-xs font-medium">
                    <span>Tiến độ</span>
                    <span className="tabular-nums">
                      {activePlanDone}/{activePlanItems.length} ({activePlanPct}%)
                    </span>
                  </div>
                  <Progress value={activePlanPct} className="h-2" />
                </div>
              </div>

              {/* Teacher note for this day's plan */}
              <div className="flex flex-col gap-2 rounded-lg border bg-primary/[0.04] p-3 sm:flex-row sm:items-center">
                <Input
                  value={planNoteDraft}
                  onChange={(e) => setPlanNoteDraft(e.target.value)}
                  placeholder="Lời nhắn trực tiếp cho học sinh trên lộ trình ngày này..."
                  className="bg-background text-xs"
                />
                <Button size="sm" onClick={() => void handleSavePlanNote()} disabled={savingPlanNote}>
                  {savingPlanNote ? <Loader2 className="mr-1.5 size-3.5 animate-spin" /> : <Send className="mr-1.5 size-3.5" />}
                  Gửi lời nhắn
                </Button>
              </div>

              {/* Mission Cards */}
              <div className="space-y-2.5">
                {activePlan.items.map((item, idx) => (
                  <div
                    key={item.id}
                    className={cn(
                      "rounded-xl border p-3 transition-colors",
                      item.status === "completed"
                        ? "border-emerald-500/35 bg-emerald-500/[0.05]"
                        : item.status === "skipped"
                          ? "bg-muted/30 opacity-70"
                          : "bg-card",
                    )}
                  >
                    <div className="flex items-start gap-3">
                      <button
                        type="button"
                        onClick={() => void handleToggleItemDone(item.id, item.status)}
                        title={item.status === "completed" ? "Đánh dấu chưa xong" : "Đánh dấu đã xong"}
                        className={cn(
                          "mt-0.5 grid size-6 shrink-0 place-items-center rounded-full border transition-colors",
                          item.status === "completed"
                            ? "border-emerald-600 bg-emerald-600 text-white"
                            : "border-border hover:border-primary",
                        )}
                      >
                        {item.status === "completed" ? <Check className="size-3.5" /> : <span className="font-mono text-[11px] font-bold">{idx + 1}</span>}
                      </button>

                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className={cn("text-sm font-semibold", item.status === "completed" && "line-through opacity-80")}>
                            {item.title}
                          </span>
                          <Badge variant="outline" className="text-[10px]">
                            {CATEGORY_LABELS[item.category || "practice"] || "Nhiệm vụ"}
                          </Badge>
                          <Badge variant="secondary" className="font-mono text-[10px]">
                            {item.estimatedMinutes}p
                          </Badge>
                          {item.pinnedByTeacher && (
                            <Badge className="bg-primary/15 text-[10px] text-primary hover:bg-primary/20">
                              <Pin className="mr-0.5 size-2.5" /> Đã ghim
                            </Badge>
                          )}
                          {item.verifiedByActivity && (
                            <Badge className="bg-emerald-500/15 text-[10px] text-emerald-700 dark:text-emerald-300">
                              <CheckCircle2 className="mr-0.5 size-2.5" /> Xác thực thật
                            </Badge>
                          )}
                          {item.status === "skipped" && (
                            <Badge variant="outline" className="text-[10px]">Đã bỏ qua</Badge>
                          )}
                        </div>
                        {item.reason && <p className="text-xs text-muted-foreground">{item.reason}</p>}
                        {item.coachingTip && (
                          <p className="rounded-md bg-muted/60 px-2.5 py-1.5 text-xs text-foreground/90">
                            <strong>Mẹo style code:</strong> {item.coachingTip}
                          </p>
                        )}
                      </div>

                      <div className="flex shrink-0 items-center gap-1">
                        {item.actionUrl && (
                          <Link
                            to={item.actionUrl}
                            className={buttonVariants({ variant: "ghost", size: "icon-xs" })}
                            title="Mở nhiệm vụ"
                          >
                            <ExternalLink className="size-3.5" />
                          </Link>
                        )}
                        <button
                          type="button"
                          onClick={() => void handleToggleItemPin(item.id, Boolean(item.pinnedByTeacher))}
                          title={item.pinnedByTeacher ? "Bỏ ghim" : "Ghim nhiệm vụ"}
                          className={cn(
                            "rounded p-1.5 hover:bg-muted",
                            item.pinnedByTeacher ? "text-primary" : "text-muted-foreground",
                          )}
                        >
                          <Pin className="size-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteItem(item.id)}
                          title="Xóa nhiệm vụ"
                          className="rounded p-1.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                        >
                          <Trash2 className="size-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </CardContent>
      </Card>

      {/* Coaching Notes Log */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <MessageSquarePlus className="size-4 text-primary" />
            Nhật ký kèm cặp & Động viên
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4 px-4 pb-4">
          <div className="space-y-2.5 rounded-xl border bg-muted/20 p-3">
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={noteType}
                onChange={(e) => setNoteType(e.target.value)}
                className="h-8 rounded-md border bg-background px-2 text-xs"
              >
                <option value="encouragement">Động viên</option>
                <option value="intervention">Can thiệp / nhắc nhở</option>
                <option value="observation">Quan sát sư phạm</option>
              </select>
              <label className="flex cursor-pointer items-center gap-1.5 text-xs text-muted-foreground">
                <input
                  type="checkbox"
                  checked={noteVisible}
                  onChange={(e) => setNoteVisible(e.target.checked)}
                  className="size-3.5 accent-primary"
                />
                Hiển thị cho học sinh & gửi thông báo
              </label>
            </div>
            <div className="flex gap-2">
              <Input
                value={noteMessage}
                onChange={(e) => setNoteMessage(e.target.value)}
                placeholder="Ghi chú tiến bộ, động viên hoặc nhắc nhở riêng..."
                className="bg-background text-xs"
              />
              <Button size="sm" onClick={() => void handleAddCoachingNote()} disabled={savingNote || !noteMessage.trim()}>
                {savingNote ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
              </Button>
            </div>
          </div>

          {dossier.coachingNotes.length === 0 ? (
            <p className="text-center text-xs text-muted-foreground">Chưa có ghi chú kèm cặp nào.</p>
          ) : (
            <div className="space-y-2">
              {dossier.coachingNotes.map((n) => {
                const nt = NOTE_TYPE_LABELS[n.type] || NOTE_TYPE_LABELS.observation;
                return (
                  <div key={n.id} className="flex items-start justify-between gap-3 rounded-lg border p-3 text-xs">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge variant="outline" className={cn("text-[10px]", nt.cls)}>
                          {nt.label}
                        </Badge>
                        {!n.visibleToStudent && (
                          <Badge variant="secondary" className="text-[10px]">
                            Nội bộ GV
                          </Badge>
                        )}
                        <span className="font-medium">{n.author.nickname || n.author.fullName}</span>
                        <span className="text-muted-foreground">
                          · {new Date(n.createdAt).toLocaleString("vi-VN")}
                        </span>
                      </div>
                      <p className="text-sm text-foreground/90">{n.message}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleDeleteCoachingNote(n.id)}
                      className="rounded p-1 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      <DailyPlanEditorModal
        open={editorOpen}
        onOpenChange={setEditorOpen}
        studentId={studentId}
        studentName={displayName}
        day={activePlan?.day}
        onSaved={() => void invalidate()}
      />
    </div>
  );
}
