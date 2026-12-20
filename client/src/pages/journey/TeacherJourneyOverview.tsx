import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  CheckCircle2,
  Compass,
  GitCompareArrows,
  Search,
  ShieldAlert,
  Sparkles,
  Table as TableIcon,
  Trophy,
  TrendingUp,
  Users,
} from "lucide-react";
import {
  fetchTeacherJourneyOverview,
  JOURNEY_PERIOD_OPTIONS,
  type JourneyPeriod,
  type TeacherJourneyOverviewPayload,
  type TeacherStudentJourneyRow,
} from "../../lib/journeyApi";
import {
  MonthlyGrowthChart,
  SegmentedRatioBar,
  SixPillarRadarSvg,
  type RadarSeries,
} from "../../components/journey/JourneyVisuals";
import { Card, CardContent } from "../../components/ui/card";
import { Button } from "../../components/ui/button";
import { Badge } from "../../components/ui/badge";
import { Input } from "../../components/ui/input";
import StudentAvatar from "../../components/ui/StudentAvatar";
import { cn } from "../../lib/utils";

type OverviewTab = "overview" | "compare" | "matrix";
type SortKey =
  | "balancedScore"
  | "problemsSolved"
  | "acRate"
  | "lessonsCompleted"
  | "avgQuizPct"
  | "attendanceRate"
  | "currentStreak"
  | "authenticityScore"
  | "xp";

const COMPARE_COLORS = [
  { color: "#10b981", fill: "rgba(16,185,129,0.22)", badge: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30" },
  { color: "#0ea5e9", fill: "rgba(14,165,233,0.22)", badge: "bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/30" },
  { color: "#f59e0b", fill: "rgba(245,158,11,0.20)", badge: "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30" },
];

const RISK_BADGE: Record<TeacherStudentJourneyRow["riskLevel"], { label: string; cls: string }> = {
  on_track: { label: "Ổn định", cls: "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300" },
  watch: { label: "Chú ý", cls: "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300" },
  at_risk: { label: "Cần hỗ trợ", cls: "border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300" },
  inactive: { label: "Chưa học", cls: "border-border bg-muted text-muted-foreground" },
};

const PERSONA_COLORS: Record<string, string> = {
  perfectionist_sniper: "#10b981",
  unstoppable_grinder: "#f59e0b",
  arena_gladiator: "#f97316",
  comeback_fighter: "#f43f5e",
  night_owl: "#6366f1",
  lucky_collector: "#a855f7",
  steady_scholar: "#14b8a6",
  fresh_explorer: "#0ea5e9",
};

export default function TeacherJourneyOverview() {
  const navigate = useNavigate();
  const [period, setPeriod] = useState<JourneyPeriod>("all");
  const [classGroupId, setClassGroupId] = useState("");
  const [courseId, setCourseId] = useState("");
  const [tab, setTab] = useState<OverviewTab>("overview");
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [search, setSearch] = useState("");
  const [riskFilter, setRiskFilter] = useState<"all" | "attention" | "flagged" | "on_track">("all");
  const [sortBy, setSortBy] = useState<SortKey>("balancedScore");

  const overviewQ = useQuery<TeacherJourneyOverviewPayload>({
    queryKey: ["journey-teacher-overview", period, classGroupId, courseId],
    queryFn: () => fetchTeacherJourneyOverview({ period, classGroupId, courseId }),
    staleTime: 60_000,
  });

  const data = overviewQ.data;

  // Auto-select top 2 students for head-to-head comparison when data arrives
  useEffect(() => {
    if (!data || data.students.length === 0) return;
    setCompareIds((prev) => {
      const valid = prev.filter((id) => data.students.some((s) => s.id === id));
      if (valid.length >= 2) return valid.slice(0, 3);
      return data.students.slice(0, Math.min(3, data.students.length)).map((s) => s.id);
    });
  }, [data]);

  const compareStudents = useMemo(() => {
    if (!data) return [];
    return compareIds
      .map((id) => data.students.find((s) => s.id === id))
      .filter((s): s is TeacherStudentJourneyRow => Boolean(s));
  }, [data, compareIds]);

  const radarSeries: RadarSeries[] = useMemo(
    () =>
      compareStudents.map((s, idx) => ({
        id: s.id,
        label: s.nickname || s.fullName,
        color: COMPARE_COLORS[idx % COMPARE_COLORS.length].color,
        fill: COMPARE_COLORS[idx % COMPARE_COLORS.length].fill,
        pillars: s.pillars,
      })),
    [compareStudents],
  );

  const filteredMatrix = useMemo(() => {
    if (!data) return [];
    const q = search.trim().toLowerCase();
    return data.students
      .filter((s) => {
        if (q && !`${s.fullName} ${s.nickname || ""} ${s.classGroupNames.join(" ")}`.toLowerCase().includes(q)) {
          return false;
        }
        if (riskFilter === "attention") return s.riskLevel === "at_risk" || s.riskLevel === "watch" || s.riskLevel === "inactive";
        if (riskFilter === "flagged") return s.flaggedCount > 0;
        if (riskFilter === "on_track") return s.riskLevel === "on_track";
        return true;
      })
      .sort((a, b) => {
        const av = sortBy === "attendanceRate" ? a.attendanceRate ?? -1 : a[sortBy];
        const bv = sortBy === "attendanceRate" ? b.attendanceRate ?? -1 : b[sortBy];
        return bv - av;
      });
  }, [data, search, riskFilter, sortBy]);

  const toggleCompare = (id: string) => {
    setCompareIds((prev) => {
      if (prev.includes(id)) {
        if (prev.length <= 1) return prev;
        return prev.filter((x) => x !== id);
      }
      if (prev.length >= 3) return [...prev.slice(1), id];
      return [...prev, id];
    });
  };

  if (overviewQ.isLoading) {
    return (
      <div className="mx-auto max-w-7xl space-y-4 py-4">
        <div className="skeleton-shimmer h-16 rounded-xl bg-muted" />
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="skeleton-shimmer h-24 rounded-xl bg-muted" />
          ))}
        </div>
        <div className="skeleton-shimmer h-72 rounded-xl bg-muted" />
      </div>
    );
  }

  if (overviewQ.isError || !data) {
    return (
      <div className="mx-auto flex max-w-md flex-col items-center gap-3 rounded-2xl border border-border bg-card p-10 text-center">
        <Compass className="size-8 text-muted-foreground" />
        <p className="text-sm font-semibold text-foreground">Không tải được thống kê hành trình toàn lớp</p>
        <Button size="sm" onClick={() => void overviewQ.refetch()}>
          Thử lại
        </Button>
      </div>
    );
  }

  const k = data.cohortKpis;

  return (
    <div className="mx-auto max-w-7xl space-y-4 px-3.5 py-3 pb-10 md:px-5 md:py-4 lg:px-6">
      {/* ─── Header & Filters ─── */}
      <div className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-4 shadow-sm lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-center gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
            <Compass className="size-5" />
          </span>
          <div>
            <h1 className="text-lg font-extrabold tracking-tight text-foreground sm:text-xl">
              Tổng quan Hành trình Học sinh
            </h1>
            <p className="text-xs text-muted-foreground">
              Thống kê toàn diện điểm mạnh, điểm yếu, tỉ lệ kết quả & so sánh trực quan {k.totalStudents} học sinh
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 lg:shrink-0 lg:flex-nowrap">
          {/* Period */}
          <div className="flex shrink-0 items-center rounded-lg border border-border bg-muted/40 p-0.5">
            {JOURNEY_PERIOD_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setPeriod(opt.id)}
                className={cn(
                  "whitespace-nowrap rounded-md px-2 py-1 text-[11px] font-medium transition-colors",
                  period === opt.id ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {/* Class group select */}
          <select
            aria-label="Lọc theo lớp"
            value={classGroupId}
            onChange={(e) => setClassGroupId(e.target.value)}
            className="h-8 max-w-[155px] rounded-lg border border-border bg-background px-2.5 pr-6 text-xs text-foreground"
          >
            <option value="">Tất cả lớp ({k.totalStudents})</option>
            {data.filters.classGroups.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name} ({g.memberCount})
              </option>
            ))}
          </select>

          {/* Course select */}
          <select
            aria-label="Lọc theo khóa học"
            value={courseId}
            onChange={(e) => setCourseId(e.target.value)}
            className="h-8 max-w-[160px] rounded-lg border border-border bg-background px-2.5 pr-6 text-xs text-foreground"
          >
            <option value="">Tất cả khóa học</option>
            {data.filters.courses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title} ({c.memberCount})
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* ─── Tabs ─── */}
      <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-border bg-card/80 p-1">
        {(
          [
            { id: "overview", label: "Tổng quan & Tỉ lệ", icon: BarChart3 },
            { id: "compare", label: "So sánh học sinh", icon: GitCompareArrows },
            { id: "matrix", label: `Bảng đối chiếu (${k.totalStudents} HS)`, icon: TableIcon },
          ] as const
        ).map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors",
                tab === t.id
                  ? "bg-primary text-primary-foreground shadow-sm"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
            >
              <Icon className="size-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* ─── TAB 1: OVERVIEW & RATIOS ─── */}
      {tab === "overview" && (
        <div className="space-y-4">
          {/* 6 KPI Cards */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <KpiCard label="Tỉ lệ hoạt động" value={`${k.activeRate}%`} sub={`${k.activeStudents}/${k.totalStudents} HS`} tone="sky" />
            <KpiCard label="Tỉ lệ AC toàn lớp" value={`${k.classAcRate}%`} sub={`${k.totalAc}/${k.totalSubmissions} nộp`} tone="emerald" />
            <KpiCard label="Chuyên cần" value={k.classAttendanceRate !== null ? `${k.classAttendanceRate}%` : "—"} sub={`${k.attendanceBreakdown.absent} lượt vắng`} tone="primary" />
            <KpiCard label="Lộ trình ngày" value={`${k.dailyPlanCompletionRate}%`} sub={`${k.dailyItemsCompleted}/${k.dailyItemsTotal} việc`} tone="amber" />
            <KpiCard label="Tự lập code" value={`${k.authorshipBreakdown.cleanRate}%`} sub={`${k.authorshipBreakdown.suspectedCopy + k.authorshipBreakdown.suspectedAi} nghi vấn`} tone="violet" />
            <KpiCard label="Năng lực TB" value={`${k.avgMasteryPct}%`} sub={`Chuỗi max ${k.maxStreak} ngày`} tone="teal" />
          </div>

          {/* 3 Core Good vs Bad Ratio Bars */}
          <div className="grid gap-4 lg:grid-cols-3">
            <Card>
              <CardContent className="p-4 space-y-2.5">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-bold text-foreground">Tỉ lệ kết quả nộp bài</p>
                  <Badge variant="outline" className="text-[10px]">{data.verdictBreakdown.total} lần</Badge>
                </div>
                <SegmentedRatioBar
                  segments={[
                    { key: "ac", label: "AC", value: data.verdictBreakdown.ac, color: "#10b981" },
                    { key: "wa", label: "WA", value: data.verdictBreakdown.wa, color: "#f43f5e" },
                    { key: "re", label: "RE", value: data.verdictBreakdown.re, color: "#f97316" },
                    { key: "tle", label: "TLE", value: data.verdictBreakdown.tle, color: "#eab308" },
                    { key: "ce", label: "CE", value: data.verdictBreakdown.ce, color: "#a855f7" },
                    { key: "mle", label: "MLE", value: data.verdictBreakdown.mle, color: "#64748b" },
                  ].filter((s) => s.value > 0)}
                />
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-4 space-y-2.5">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-bold text-foreground">Tỉ lệ chuyên cần</p>
                  <Badge variant="outline" className="text-[10px]">
                    {k.attendanceBreakdown.present + k.attendanceBreakdown.late + k.attendanceBreakdown.absent + k.attendanceBreakdown.excused} lượt
                  </Badge>
                </div>
                <SegmentedRatioBar
                  segments={[
                    { key: "present", label: "Đúng giờ", value: k.attendanceBreakdown.present, color: "#10b981" },
                    { key: "late", label: "Muộn", value: k.attendanceBreakdown.late, color: "#f59e0b" },
                    { key: "absent", label: "Vắng", value: k.attendanceBreakdown.absent, color: "#f43f5e" },
                    { key: "excused", label: "Có phép", value: k.attendanceBreakdown.excused, color: "#64748b" },
                  ].filter((s) => s.value > 0)}
                />
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-4 space-y-2.5">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-bold text-foreground">Tỉ lệ tự lập khi nộp code</p>
                  <Badge variant="outline" className="text-[10px]">{k.authorshipBreakdown.total} mẫu</Badge>
                </div>
                <SegmentedRatioBar
                  segments={[
                    { key: "auth", label: "Tự code", value: k.authorshipBreakdown.authentic, color: "#10b981" },
                    { key: "watch", label: "Theo dõi", value: k.authorshipBreakdown.watch, color: "#0ea5e9" },
                    { key: "copy", label: "Nghi copy", value: k.authorshipBreakdown.suspectedCopy, color: "#f59e0b" },
                    { key: "ai", label: "Nghi AI", value: k.authorshipBreakdown.suspectedAi, color: "#f43f5e" },
                  ].filter((s) => s.value > 0)}
                />
              </CardContent>
            </Card>
          </div>

          {/* Distributions + Monthly Trend */}
          <div className="grid gap-4 lg:grid-cols-12">
            <Card className="lg:col-span-4">
              <CardContent className="p-4 space-y-3">
                <p className="text-xs font-bold text-foreground">Phân bổ mức cân bằng học sinh</p>
                <div className="space-y-2.5">
                  {data.masteryBands.map((b) => (
                    <div key={b.label} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-foreground">{b.label}</span>
                        <span className="tabular-nums text-muted-foreground">
                          <strong className="text-foreground">{b.count}</strong> HS ({b.pct}%)
                        </span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-muted">
                        <div className="h-full rounded-full" style={{ width: `${b.pct}%`, backgroundColor: b.color }} />
                      </div>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>

            <Card className="lg:col-span-4">
              <CardContent className="p-4 space-y-3">
                <p className="text-xs font-bold text-foreground">Phân bổ nhóm phong cách lập trình</p>
                {data.archetypeDistribution.length === 0 ? (
                  <p className="text-xs text-muted-foreground">Chưa đủ dữ liệu phân nhóm.</p>
                ) : (
                  <div className="space-y-2">
                    {data.archetypeDistribution.slice(0, 6).map((a) => (
                      <div key={a.key} className="flex items-center justify-between gap-2 text-xs">
                        <span className="inline-flex min-w-0 items-center gap-2 truncate font-medium text-foreground">
                          <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: PERSONA_COLORS[a.key] || "#64748b" }} />
                          <span className="truncate">{a.label}</span>
                        </span>
                        <span className="shrink-0 tabular-nums text-muted-foreground">
                          <strong className="text-foreground">{a.count}</strong> ({a.pct}%)
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>

            <Card className="lg:col-span-4">
              <CardContent className="p-4 space-y-2.5">
                <p className="text-xs font-bold text-foreground">Xu hướng nộp bài 6 tháng</p>
                <MonthlyGrowthChart
                  data={data.monthlyTrend}
                  primaryKey="submissions"
                  primaryLabel="Lượt nộp"
                  secondaryKey="acCount"
                  secondaryLabel="Bài AC"
                />
              </CardContent>
            </Card>
          </div>

          {/* 4 Spotlights (Good & Bad) */}
          <div className="grid gap-4 lg:grid-cols-2">
            {/* Top performers */}
            <Card>
              <CardContent className="p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <p className="flex items-center gap-1.5 text-sm font-bold text-foreground">
                    <Trophy className="size-4 text-amber-500" /> Top dẫn đầu toàn diện
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setCompareIds(data.classHighlights.topPerformers.slice(0, 3).map((s) => s.id));
                      setTab("compare");
                    }}
                    className="text-[11px] font-semibold text-primary hover:underline"
                  >
                    So sánh Top 3 →
                  </button>
                </div>
                <div className="divide-y divide-border">
                  {data.classHighlights.topPerformers.map((s, idx) => (
                    <StudentMiniRow
                      key={s.id}
                      rank={idx + 1}
                      student={s}
                      metric={`${s.balancedScore} đ · ${s.problemsSolved} AC`}
                      sub={`${s.personaTitle} · AC ${s.acRate}%`}
                      onOpen={() => navigate(`/journey/${s.id}`)}
                    />
                  ))}
                </div>
              </CardContent>
            </Card>

            {/* Needs Attention */}
            <Card>
              <CardContent className="p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <p className="flex items-center gap-1.5 text-sm font-bold text-foreground">
                    <AlertTriangle className="size-4 text-rose-500" /> Cần quan tâm & hỗ trợ
                  </p>
                  <span className="text-[11px] text-muted-foreground">{k.totalExamViolations} cảnh báo thi</span>
                </div>
                {data.classHighlights.needsAttention.length === 0 ? (
                  <p className="text-xs text-muted-foreground">Không có học sinh nào thuộc diện cảnh báo.</p>
                ) : (
                  <div className="divide-y divide-border">
                    {data.classHighlights.needsAttention.slice(0, 5).map((s) => (
                      <StudentMiniRow
                        key={s.id}
                        student={s}
                        metric={`${s.balancedScore} đ`}
                        sub={s.riskReasons.slice(0, 2).join(" · ") || "Cần theo dõi thêm"}
                        riskBadge={RISK_BADGE[s.riskLevel]}
                        onOpen={() => navigate(`/journey/${s.id}`)}
                      />
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Hardest problems */}
            <Card>
              <CardContent className="p-4 space-y-3">
                <p className="flex items-center gap-1.5 text-sm font-bold text-foreground">
                  <ShieldAlert className="size-4 text-orange-500" /> Đề bài “khó nhằn” nhất lớp
                </p>
                {data.classHighlights.hardestProblems.length === 0 ? (
                  <p className="text-xs text-muted-foreground">Chưa đủ dữ liệu bài nộp.</p>
                ) : (
                  <div className="space-y-2">
                    {data.classHighlights.hardestProblems.map((p) => (
                      <div key={p.problemId} className="flex items-center justify-between gap-2 rounded-lg border border-border px-3 py-2 text-xs">
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-foreground">{p.title}</p>
                          <p className="text-[10px] text-muted-foreground">
                            {p.uniqueStudents} HS thử · {p.totalSubmissions} lượt nộp · {p.difficulty}
                          </p>
                        </div>
                        <Badge variant="outline" className={cn("shrink-0 tabular-nums", p.acRate < 40 ? "border-rose-500/35 text-rose-600 dark:text-rose-400" : "border-amber-500/35 text-amber-600 dark:text-amber-400")}>
                          AC {p.acRate}%
                        </Badge>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Weakest skills & Violations */}
            <Card>
              <CardContent className="p-4 space-y-3">
                <p className="flex items-center gap-1.5 text-sm font-bold text-foreground">
                  <TrendingUp className="size-4 text-sky-500" /> Kỹ năng nghẽn & Cảnh báo phòng thi
                </p>
                <div className="space-y-2">
                  {data.classHighlights.weakestSkills.slice(0, 4).map((sk) => (
                    <div key={sk.skillId} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="truncate font-medium text-foreground">{sk.name}</span>
                        <span className="shrink-0 font-bold tabular-nums text-rose-600 dark:text-rose-400">{sk.avgMastery}%</span>
                      </div>
                      <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                        <div className="h-full rounded-full bg-rose-500" style={{ width: `${sk.avgMastery}%` }} />
                      </div>
                    </div>
                  ))}
                </div>
                {data.classHighlights.examViolationTypes.length > 0 && (
                  <div className="border-t border-border pt-2.5">
                    <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Loại vi phạm phòng thi
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {data.classHighlights.examViolationTypes.map((v) => (
                        <span key={v.type} className="rounded-full border border-border bg-muted/60 px-2.5 py-0.5 text-[10px] font-medium text-foreground">
                          {v.type}: <strong>{v.count}</strong> ({v.pct}%)
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      )}

      {/* ─── TAB 2: HEAD-TO-HEAD COMPARISON ─── */}
      {tab === "compare" && (
        <div className="space-y-4">
          <Card>
            <CardContent className="p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-sm font-bold text-foreground">Chọn 2–3 học sinh để đối chiếu trực tiếp</p>
                  <p className="text-xs text-muted-foreground">Đường nét đứt màu xám là mức trung bình của cả lớp.</p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setCompareIds(data.classHighlights.topPerformers.slice(0, 3).map((s) => s.id))}
                  >
                    Top 3 dẫn đầu
                  </Button>
                  {data.students.length >= 2 && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        const top = data.students[0]?.id;
                        const low = data.classHighlights.needsAttention[0]?.id || data.students[data.students.length - 1]?.id;
                        if (top && low && top !== low) setCompareIds([top, low]);
                      }}
                    >
                      Cao nhất vs Cần hỗ trợ
                    </Button>
                  )}
                </div>
              </div>

              <div className="flex max-h-36 flex-wrap gap-1.5 overflow-y-auto pt-1">
                {data.students.map((s) => {
                  const selIdx = compareIds.indexOf(s.id);
                  const active = selIdx !== -1;
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => toggleCompare(s.id)}
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors",
                        active
                          ? COMPARE_COLORS[selIdx % COMPARE_COLORS.length].badge
                          : "border-border bg-background text-muted-foreground hover:text-foreground",
                      )}
                    >
                      {active && <span className="size-2 rounded-full" style={{ backgroundColor: COMPARE_COLORS[selIdx % COMPARE_COLORS.length].color }} />}
                      <span>{s.nickname || s.fullName}</span>
                      <span className="text-[10px] opacity-75">{s.balancedScore}đ</span>
                    </button>
                  );
                })}
              </div>
            </CardContent>
          </Card>

          <div className="grid gap-4 lg:grid-cols-12">
            {/* Radar overlay */}
            <Card className="lg:col-span-5">
              <CardContent className="p-4 sm:p-5">
                <p className="mb-2 text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Radar 6 trụ cột vs Trung bình lớp
                </p>
                <SixPillarRadarSvg
                  series={radarSeries}
                  benchmark={{ label: "Trung bình lớp", pillars: data.classAveragePillars }}
                />
                <div className="mt-4 flex flex-wrap justify-center gap-2">
                  {compareStudents.map((s, idx) => (
                    <Button
                      key={s.id}
                      size="sm"
                      variant="outline"
                      onClick={() => navigate(`/journey/${s.id}`)}
                      className="gap-1.5 text-xs"
                    >
                      <span className="size-2 rounded-full" style={{ backgroundColor: COMPARE_COLORS[idx % COMPARE_COLORS.length].color }} />
                      Xem hành trình {s.nickname || s.fullName.split(" ").slice(-1)[0]}
                      <ArrowRight className="size-3" />
                    </Button>
                  ))}
                </div>
              </CardContent>
            </Card>

            {/* Metric-by-metric table */}
            <Card className="lg:col-span-7">
              <CardContent className="p-0">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-border bg-muted/40">
                        <th className="px-4 py-3 font-semibold text-muted-foreground">Chỉ số</th>
                        {compareStudents.map((s, idx) => (
                          <th key={s.id} className="px-3 py-3 text-right font-bold text-foreground">
                            <span className="inline-flex items-center gap-1.5">
                              <span className="size-2 rounded-full" style={{ backgroundColor: COMPARE_COLORS[idx % COMPARE_COLORS.length].color }} />
                              <span className="max-w-[110px] truncate">{s.nickname || s.fullName}</span>
                            </span>
                          </th>
                        ))}
                        <th className="px-3 py-3 text-right font-semibold text-muted-foreground">TB lớp</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      <CompareRow
                        label="Điểm cân bằng"
                        values={compareStudents.map((s) => s.balancedScore)}
                        suffix="đ"
                        classAvg={Math.round(Object.values(data.classAveragePillars).reduce((a, b) => a + b, 0) / 6)}
                      />
                      <CompareRow label="Bài AC đã giải" values={compareStudents.map((s) => s.problemsSolved)} classAvg={null} />
                      <CompareRow label="Tỉ lệ AC" values={compareStudents.map((s) => s.acRate)} suffix="%" classAvg={k.classAcRate} />
                      <CompareRow label="AC ngay lần đầu" values={compareStudents.map((s) => s.firstTryAcRate)} suffix="%" classAvg={k.avgFirstTryAcRate} />
                      <CompareRow label="Bài học đã xong" values={compareStudents.map((s) => s.lessonsCompleted)} classAvg={k.avgLessonsPerStudent} />
                      <CompareRow label="Điểm Quiz TB" values={compareStudents.map((s) => s.avgQuizPct)} suffix="%" classAvg={k.avgQuizScorePct} />
                      <CompareRow label="Chuyên cần" values={compareStudents.map((s) => s.attendanceRate ?? 0)} suffix="%" classAvg={k.classAttendanceRate} />
                      <CompareRow label="Chuỗi dài nhất" values={compareStudents.map((s) => s.longestStreak)} suffix="n" classAvg={k.avgStreak} />
                      <CompareRow label="Giờ học tích lũy" values={compareStudents.map((s) => s.activeHours)} suffix="h" classAvg={k.avgHoursPerStudent} />
                      <CompareRow label="Tự lập code" values={compareStudents.map((s) => s.authenticityScore)} suffix="đ" classAvg={k.authorshipBreakdown.authenticityScore} />
                      <CompareRow label="Rời tab / buổi" values={compareStudents.map((s) => s.tabOutsPerSession)} lowerIsBetter classAvg={k.avgTabOutsPerSession} />
                      <CompareRow label="Tổng XP" values={compareStudents.map((s) => s.xp)} classAvg={null} />
                    </tbody>
                  </table>
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      )}

      {/* ─── TAB 3: SORTABLE MATRIX ─── */}
      {tab === "matrix" && (
        <Card>
          <CardContent className="p-4 space-y-3">
            <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
              <div className="relative w-full sm:max-w-xs">
                <Search className="pointer-events-none absolute left-2.5 top-2.5 size-3.5 text-muted-foreground" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Tìm tên học sinh, lớp..."
                  className="h-8 pl-8 text-xs"
                />
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { id: "all", label: "Tất cả" },
                    { id: "attention", label: "Cần hỗ trợ" },
                    { id: "flagged", label: "Nghi copy/AI" },
                    { id: "on_track", label: "Ổn định" },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setRiskFilter(f.id)}
                    className={cn(
                      "rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors",
                      riskFilter === f.id
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-background text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {f.label}
                  </button>
                ))}
                <select
                  aria-label="Sắp xếp theo"
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as SortKey)}
                  className="h-7 rounded-md border border-border bg-background px-2.5 pr-6 text-[11px] text-foreground"
                >
                  <option value="balancedScore">Điểm cân bằng</option>
                  <option value="problemsSolved">Bài AC</option>
                  <option value="acRate">Tỉ lệ AC</option>
                  <option value="lessonsCompleted">Bài học</option>
                  <option value="avgQuizPct">Quiz TB</option>
                  <option value="attendanceRate">Chuyên cần</option>
                  <option value="currentStreak">Chuỗi hiện tại</option>
                  <option value="authenticityScore">Tự lập code</option>
                  <option value="xp">Tổng XP</option>
                </select>
              </div>
            </div>

            <div className="overflow-x-auto rounded-xl border border-border">
              <table className="w-full min-w-[820px] text-left text-xs">
                <thead className="border-b border-border bg-muted/40">
                  <tr>
                    <th className="px-3 py-2.5 font-semibold text-muted-foreground">Học sinh</th>
                    <th className="px-2.5 py-2.5 text-center font-semibold text-muted-foreground">Cân bằng</th>
                    <th className="px-2.5 py-2.5 text-center font-semibold text-muted-foreground">Bài AC</th>
                    <th className="px-2.5 py-2.5 text-center font-semibold text-muted-foreground">AC %</th>
                    <th className="px-2.5 py-2.5 text-center font-semibold text-muted-foreground">Bài học</th>
                    <th className="px-2.5 py-2.5 text-center font-semibold text-muted-foreground">Quiz TB</th>
                    <th className="px-2.5 py-2.5 text-center font-semibold text-muted-foreground">Chuyên cần</th>
                    <th className="px-2.5 py-2.5 text-center font-semibold text-muted-foreground">Chuỗi</th>
                    <th className="px-2.5 py-2.5 text-center font-semibold text-muted-foreground">Tự lập</th>
                    <th className="px-2.5 py-2.5 font-semibold text-muted-foreground">Trạng thái</th>
                    <th className="px-3 py-2.5 text-right font-semibold text-muted-foreground">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {/* Pinned Class Average row */}
                  <tr className="bg-primary/[0.04] font-semibold">
                    <td className="px-3 py-2 text-primary">
                      <span className="inline-flex items-center gap-1.5">
                        <Users className="size-3.5" /> Trung bình cả lớp ({k.totalStudents} HS)
                      </span>
                    </td>
                    <td className="px-2.5 py-2 text-center tabular-nums text-primary">
                      {Math.round(Object.values(data.classAveragePillars).reduce((a, b) => a + b, 0) / 6)}
                    </td>
                    <td className="px-2.5 py-2 text-center tabular-nums">—</td>
                    <td className="px-2.5 py-2 text-center tabular-nums">{k.classAcRate}%</td>
                    <td className="px-2.5 py-2 text-center tabular-nums">{k.avgLessonsPerStudent}</td>
                    <td className="px-2.5 py-2 text-center tabular-nums">{k.avgQuizScorePct}%</td>
                    <td className="px-2.5 py-2 text-center tabular-nums">{k.classAttendanceRate !== null ? `${k.classAttendanceRate}%` : "—"}</td>
                    <td className="px-2.5 py-2 text-center tabular-nums">{k.avgStreak}n</td>
                    <td className="px-2.5 py-2 text-center tabular-nums">{k.authorshipBreakdown.cleanRate}%</td>
                    <td className="px-2.5 py-2 text-muted-foreground">—</td>
                    <td className="px-3 py-2 text-right text-muted-foreground">—</td>
                  </tr>

                  {filteredMatrix.map((s) => {
                    const rb = RISK_BADGE[s.riskLevel];
                    return (
                      <tr key={s.id} className="hover:bg-muted/35">
                        <td className="px-3 py-2">
                          <div className="flex items-center gap-2">
                            <StudentAvatar fullName={s.fullName} avatarUrl={s.avatarUrl} size="sm" showName={false} />
                            <div className="min-w-0">
                              <p className="truncate font-semibold text-foreground">{s.fullName}</p>
                              <p className="truncate text-[10px] text-muted-foreground">{s.personaTitle}</p>
                            </div>
                          </div>
                        </td>
                        <td className="px-2.5 py-2 text-center font-bold tabular-nums text-foreground">{s.balancedScore}</td>
                        <td className="px-2.5 py-2 text-center tabular-nums">{s.problemsSolved}</td>
                        <td className={cn("px-2.5 py-2 text-center font-semibold tabular-nums", s.acRate >= 70 ? "text-emerald-600 dark:text-emerald-400" : s.acRate < 40 && s.totalSubmissions > 0 ? "text-rose-600 dark:text-rose-400" : "text-foreground")}>
                          {s.acRate}%
                        </td>
                        <td className="px-2.5 py-2 text-center tabular-nums">{s.lessonsCompleted}</td>
                        <td className="px-2.5 py-2 text-center tabular-nums">{s.avgQuizPct}%</td>
                        <td className="px-2.5 py-2 text-center tabular-nums">{s.attendanceRate !== null ? `${s.attendanceRate}%` : "—"}</td>
                        <td className="px-2.5 py-2 text-center tabular-nums">{s.currentStreak}n</td>
                        <td className={cn("px-2.5 py-2 text-center font-semibold tabular-nums", s.flaggedCount > 0 ? "text-rose-600 dark:text-rose-400" : "text-emerald-600 dark:text-emerald-400")}>
                          {s.authenticityScore}
                        </td>
                        <td className="px-2.5 py-2">
                          <span className={cn("inline-flex whitespace-nowrap rounded-full border px-2 py-0.5 text-[10px] font-semibold", rb.cls)}>
                            {rb.label}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-right">
                          <Button size="sm" variant="ghost" onClick={() => navigate(`/journey/${s.id}`)} className="h-7 gap-1 px-2 text-[11px]">
                            <Sparkles className="size-3" /> Xem
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

function KpiCard({
  label,
  value,
  sub,
  tone,
}: {
  label: string;
  value: string;
  sub: string;
  tone: "sky" | "emerald" | "primary" | "amber" | "violet" | "teal";
}) {
  const accent: Record<string, string> = {
    sky: "text-sky-600 dark:text-sky-400",
    emerald: "text-emerald-600 dark:text-emerald-400",
    primary: "text-primary",
    amber: "text-amber-600 dark:text-amber-400",
    violet: "text-violet-600 dark:text-violet-400",
    teal: "text-teal-600 dark:text-teal-400",
  };
  return (
    <Card>
      <CardContent className="p-4">
        <p className="text-[11px] font-medium text-muted-foreground">{label}</p>
        <p className={cn("mt-1 text-2xl font-extrabold tabular-nums tracking-tight", accent[tone])}>{value}</p>
        <p className="mt-0.5 truncate text-[10px] text-muted-foreground">{sub}</p>
      </CardContent>
    </Card>
  );
}

function StudentMiniRow({
  rank,
  student,
  metric,
  sub,
  riskBadge,
  onOpen,
}: {
  rank?: number;
  student: TeacherStudentJourneyRow;
  metric: string;
  sub: string;
  riskBadge?: { label: string; cls: string };
  onOpen: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className="flex w-full items-center gap-2.5 py-2.5 text-left transition-colors hover:bg-muted/40"
    >
      {rank !== undefined && (
        <span className="grid size-5 shrink-0 place-items-center rounded-full bg-muted text-[10px] font-bold text-foreground">
          {rank}
        </span>
      )}
      <StudentAvatar fullName={student.fullName} avatarUrl={student.avatarUrl} size="sm" showName={false} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-xs font-bold text-foreground">{student.fullName}</p>
        <p className="truncate text-[10px] text-muted-foreground">{sub}</p>
      </div>
      <div className="flex shrink-0 flex-col items-end gap-0.5">
        <span className="text-xs font-bold tabular-nums text-foreground">{metric}</span>
        {riskBadge && (
          <span className={cn("rounded-full border px-1.5 py-0 text-[9px] font-semibold", riskBadge.cls)}>
            {riskBadge.label}
          </span>
        )}
      </div>
    </button>
  );
}

function CompareRow({
  label,
  values,
  suffix = "",
  classAvg,
  lowerIsBetter = false,
}: {
  label: string;
  values: number[];
  suffix?: string;
  classAvg: number | null;
  lowerIsBetter?: boolean;
}) {
  const best = values.length > 0 ? (lowerIsBetter ? Math.min(...values) : Math.max(...values)) : null;
  return (
    <tr>
      <td className="px-4 py-2.5 font-medium text-foreground">{label}</td>
      {values.map((v, idx) => {
        const isBest = best !== null && values.length > 1 && v === best;
        return (
          <td key={idx} className={cn("px-3 py-2.5 text-right tabular-nums", isBest ? "font-extrabold text-emerald-600 dark:text-emerald-400" : "text-foreground/90")}>
            <span className="inline-flex items-center justify-end gap-1">
              {isBest && <CheckCircle2 className="size-3 shrink-0" />}
              {v.toLocaleString("vi-VN")}
              {suffix}
            </span>
          </td>
        );
      })}
      <td className="px-3 py-2.5 text-right tabular-nums text-muted-foreground">
        {classAvg !== null ? `${classAvg.toLocaleString("vi-VN")}${suffix}` : "—"}
      </td>
    </tr>
  );
}
