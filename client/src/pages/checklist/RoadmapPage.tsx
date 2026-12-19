import { useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { ArrowRight, BookOpen, CheckCircle2, ChevronRight, Circle, Clock, PackagePlus, Search, Trophy, X } from "lucide-react";
import { DifficultyBadge } from "../../components/ui/Badges";
import { Button, buttonVariants } from "../../components/ui/button";
import { CompactSelect } from "../../components/ui/compact-select";
import { Input } from "../../components/ui/input";
import ProblemPackImportDialog from "../../components/ui/ProblemPackImportDialog";
import { StudentName } from "../../components/ui/StudentName";
import { useAuthContext } from "../../contexts/AuthContext";
import { TopbarActions, TopbarMeta } from "../../contexts/TopbarSlotContext";
import api from "../../lib/api";
import { usePersistedState } from "../../hooks/usePersistedState";
import { isStaff } from "../../lib/roles";
import { cn } from "../../lib/utils";
import "./roadmap.css";

type Difficulty = "easy" | "medium" | "hard";
type Problem = { id: string; title: string; difficulty: Difficulty; status: "solved" | "attempted" | "unstarted" };
type Topic = { id: string; title: string; problems: Problem[] };
type Stage = { id: string; title: string; label?: string; topics: Topic[] };
type Student = { id: string; fullName: string; nickname?: string | null; email: string };

const tierImages: Record<string, string> = {
  tier1: "/cp-roadmap/tier-1.webp",
  tier2: "/cp-roadmap/tier-2.webp",
  tier3: "/cp-roadmap/tier-3.webp",
  tier4: "/cp-roadmap/tier-4.webp",
};

const STRIP_TIER_PREFIX = /^Tầng\s*\d+(?:\s*[–—-]\s*\d+)?\s*[:–—-]\s*/i;

type StatusFilter = "all" | "unstarted" | "attempted" | "solved";
type DifficultyFilter = "all" | Difficulty;

const DIFFICULTY_FILTER_OPTIONS: Array<{ value: DifficultyFilter; label: string }> = [
  { value: "all", label: "Tất cả độ khó" },
  { value: "easy", label: "Dễ" },
  { value: "medium", label: "Trung bình" },
  { value: "hard", label: "Khó" },
];

const STATUS_FILTER_OPTIONS: Array<{ value: StatusFilter; label: string }> = [
  { value: "all", label: "Tất cả" },
  { value: "unstarted", label: "Chưa làm" },
  { value: "attempted", label: "Đã thử" },
  { value: "solved", label: "Đã giải" },
];

interface ChecklistData {
  groups: Array<{
    title: string;
    items: Array<{
      id: string;
      label: string;
      problems: Array<{ id: string; title: string; difficulty: Difficulty; passed: boolean; attempted?: boolean }>;
    }>;
  }>;
}

interface CpRoadmapData {
  summary: { totalPackProblems: number; totalImported: number };
  tiers: Array<{
    tierKey: string;
    label: string;
    packs: Array<{
      packId: string;
      title: string;
      problems: Array<{
        problemId: string | null;
        title: string;
        difficulty: Difficulty;
        solveStatus: Problem["status"] | "not_imported";
      }>;
    }>;
  }>;
  recommendations: Array<{ problemId: string; reason?: string }>;
}

function buildStages(checklist?: ChecklistData, cp?: CpRoadmapData): Stage[] {
  const seen = new Set<string>();
  function keepNew(problem: Problem) {
    if (seen.has(problem.id)) return false;
    seen.add(problem.id);
    return true;
  }

  const stages: Stage[] = [];
  // Build Tầng 1–4 first so all CP pack problems keep their canonical pack slots intact.
  for (const [index, tier] of (cp?.tiers ?? []).entries()) {
    stages.push({
      id: tier.tierKey,
      title: tier.label.replace(STRIP_TIER_PREFIX, ""),
      label: `Tầng ${index + 1}`,
      topics: tier.packs.map((pack) => ({
        id: pack.packId,
        title: pack.title.replace(STRIP_TIER_PREFIX, ""),
        problems: pack.problems.flatMap<Problem>((problem) =>
          problem.problemId && problem.solveStatus !== "not_imported"
            ? [{ id: problem.problemId, title: problem.title, difficulty: problem.difficulty, status: problem.solveStatus }]
            : []
        ).filter(keepNew),
      })).filter((topic) => topic.problems.length > 0),
    });
  }

  const foundation = checklist?.groups.find((group) => group.title === "Cơ bản");
  if (foundation) {
    const foundationTopics = foundation.items.map((item) => ({
      id: `foundation-${item.id}`,
      title: item.label,
      problems: item.problems.map<Problem>((problem) => ({
        id: problem.id,
        title: problem.title,
        difficulty: problem.difficulty,
        status: problem.passed ? "solved" : problem.attempted ? "attempted" : "unstarted",
      })).filter(keepNew),
    })).filter((topic) => topic.problems.length > 0);

    if (foundationTopics.length > 0) {
      stages.unshift({
        id: "foundation",
        title: "Nền tảng lập trình",
        topics: foundationTopics,
      });
    }
  }

  return stages;
}

function stageGridClass(count: number): string {
  if (count === 1) return "grid-cols-1";
  if (count === 2) return "grid-cols-2";
  if (count === 3) return "grid-cols-3";
  if (count === 4) return "grid-cols-4";
  return "grid-cols-5";
}

function solvedCount(problems: Problem[]) {
  return problems.filter((problem) => problem.status === "solved").length;
}

function RoadmapStages({ stages, scopeKey, initialStage, initialTopic, showProgress }: {
  stages: Stage[];
  scopeKey: string;
  initialStage?: string;
  initialTopic?: string;
  showProgress: boolean;
}) {
  const [activeStage, setActiveStage] = usePersistedState<string | undefined>(`roadmap:${scopeKey}:activeStage`, undefined);
  const [topicByStage, setTopicByStage] = usePersistedState<Record<string, string>>(`roadmap:${scopeKey}:topicByStage`, {});
  const [expandedMobileStage, setExpandedMobileStage] = usePersistedState<string | undefined>(`roadmap:${scopeKey}:expandedMobileStage`, undefined);
  const [problemQuery, setProblemQuery] = usePersistedState(`roadmap:${scopeKey}:problemQuery`, "");
  const [statusFilter, setStatusFilter] = usePersistedState<StatusFilter>(`roadmap:${scopeKey}:statusFilter`, "all");
  const [difficultyFilter, setDifficultyFilter] = usePersistedState<DifficultyFilter>(`roadmap:${scopeKey}:difficultyFilter`, "all");
  const detailRef = useRef<HTMLElement>(null);
  const stage = stages.find(({ id }) => id === (activeStage ?? initialStage)) ?? stages[0];
  const wantedTopic = topicByStage[stage.id] ?? (stage.id === initialStage ? initialTopic : undefined);
  const topic = stage.topics.find(({ id }) => id === wantedTopic) ?? stage.topics[0];
  const activeProblems = stage.topics.flatMap((item) => item.problems);
  const mobileExpanded = expandedMobileStage === stage.id;
  const firstTopics = stage.topics.slice(0, 3);
  const mobileTopics = mobileExpanded ? stage.topics
    : topic && !firstTopics.includes(topic) ? [...firstTopics.slice(0, 2), topic]
    : firstTopics;

  const normalizedQuery = problemQuery.trim().toLowerCase().normalize("NFC");
  const isSearchingStage = normalizedQuery.length > 0;
  const effectiveStatus: StatusFilter = showProgress ? statusFilter : "all";
  const hasActiveFilter = isSearchingStage || effectiveStatus !== "all" || difficultyFilter !== "all";
  const candidateRows = isSearchingStage
    ? stage.topics.flatMap((item) => item.problems.map((problem) => ({ problem, topic: item })))
    : topic
      ? topic.problems.map((problem) => ({ problem, topic }))
      : [];
  const filteredRows = candidateRows.filter(({ problem }) => {
    if (isSearchingStage && !problem.title.toLowerCase().normalize("NFC").includes(normalizedQuery)) return false;
    if (effectiveStatus !== "all" && problem.status !== effectiveStatus) return false;
    if (difficultyFilter !== "all" && problem.difficulty !== difficultyFilter) return false;
    return true;
  });

  function openTopic(stageId: string, topicId: string) {
    setActiveStage(stageId);
    setTopicByStage((prev) => ({ ...prev, [stageId]: topicId }));
    setProblemQuery("");
  }

  function clearFilters() {
    setProblemQuery("");
    setStatusFilter("all");
    setDifficultyFilter("all");
  }

  return (
    <>
      <div className={cn("grid gap-1.5 sm:gap-2.5", stageGridClass(stages.length))} role="group" aria-label="Chọn chặng">
        {stages.map((item) => {
          const selected = item.id === stage.id;
          const problems = item.topics.flatMap((chapter) => chapter.problems);
          const solved = solvedCount(problems);
          const art = tierImages[item.id];
          const kicker = item.label ?? "Cơ bản";

          return (
            <div
              key={item.id}
              data-stage={item.id}
              data-selected={selected}
              className="roadmap-stage-card min-w-0 rounded-lg border bg-card"
            >
              <button
                type="button"
                aria-label={item.label ? `${item.label}, ${item.title}` : item.title}
                aria-pressed={selected}
                aria-controls="roadmap-stage-content"
                onClick={() => setActiveStage(item.id)}
                className="roadmap-stage-trigger block w-full overflow-hidden rounded-lg text-left"
              >
                <span className="roadmap-stage-art relative block h-10 sm:h-[68px] lg:h-[88px]">
                  {art ? <img src={art} alt="" decoding="async" className="size-full object-cover" /> : <BookOpen className="roadmap-foundation-icon" aria-hidden="true" />}
                  <span className="roadmap-stage-kicker absolute bottom-1.5 left-1.5 hidden rounded px-1.5 py-0.5 text-[10px] font-semibold sm:inline">{kicker}</span>
                </span>
                <span className="flex min-h-9 flex-col justify-between gap-1 px-1.5 py-1.5 sm:min-h-16 sm:gap-1.5 sm:px-2.5 sm:py-2">
                  <span className="whitespace-nowrap text-center text-[10px] font-semibold leading-tight sm:hidden">{kicker}</span>
                  <span className="flex flex-col items-center gap-0.5 sm:hidden">
                    {showProgress && problems.length > 0 && (
                      <progress aria-label={`Tiến độ ${item.title}`} className="roadmap-meter roadmap-meter-xs w-full" value={solved} max={problems.length} />
                    )}
                    <span className="text-[9px] tabular-nums leading-none text-muted-foreground">
                      {showProgress && problems.length ? `${solved}/${problems.length}` : `${problems.length}`}
                    </span>
                  </span>
                  <span className="hidden break-words text-xs font-semibold leading-snug sm:block lg:text-[13px]">{item.title}</span>
                  <span className="hidden items-center gap-2 sm:flex">
                    {showProgress && problems.length > 0 && (
                      <progress aria-label={`Tiến độ ${item.title}`} className="roadmap-meter min-w-0 flex-1" value={solved} max={problems.length} />
                    )}
                    <span className="shrink-0 text-[10px] tabular-nums text-muted-foreground">{showProgress && problems.length ? `${solved}/${problems.length}` : `${problems.length} bài`}</span>
                  </span>
                </span>
              </button>
              {item.topics.length > 0 && (
                <div role="group" aria-label={`Chủ đề ${item.title}`} className="hidden space-y-0.5 border-t border-border px-1.5 py-1.5 md:block">
                  {item.topics.slice(0, 3).map((chapter) => (
                    <button
                      type="button"
                      key={chapter.id}
                      aria-controls="roadmap-stage-content"
                      aria-pressed={selected && chapter.id === topic?.id}
                      title={chapter.title}
                      onClick={() => openTopic(item.id, chapter.id)}
                      className="roadmap-topic flex w-full min-w-0 items-center gap-1.5 rounded border border-transparent px-1 py-0.5 text-left text-[11px] hover:bg-muted/70"
                    >
                      <ChevronRight className="size-3 shrink-0 text-muted-foreground" aria-hidden="true" />
                      <span className="min-w-0 truncate">{chapter.title}</span>
                    </button>
                  ))}
                  {item.topics.length > 3 && (
                    <button
                      type="button"
                      aria-label={`Xem tất cả chủ đề ${item.title}`}
                      onClick={() => {
                        setActiveStage(item.id);
                        detailRef.current?.scrollIntoView({ block: "nearest" });
                      }}
                      className="roadmap-topic rounded border border-transparent px-1.5 py-0.5 text-left text-[11px] font-medium text-primary hover:bg-muted/70"
                    >
                      +{item.topics.length - 3} chủ đề
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <section ref={detailRef} id="roadmap-stage-content" data-stage={stage.id} aria-labelledby="roadmap-stage-title" className="rounded-lg border border-border bg-card">
        <div className="flex flex-wrap items-center justify-between gap-1.5 rounded-t-[7px] border-b border-border px-3 py-2.5 sm:px-4">
          <h2 id="roadmap-stage-title" className="flex items-center gap-2 text-sm font-semibold sm:text-base">
            <span className="roadmap-stage-dot size-2 shrink-0 rounded-sm" aria-hidden="true" />
            {stage.title}
          </h2>
          <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
            {showProgress && activeProblems.length ? `${solvedCount(activeProblems)}/${activeProblems.length} bài` : `${activeProblems.length} bài`}
          </span>
        </div>

        {activeProblems.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 border-b border-border bg-muted/15 px-3 py-2 sm:px-4">
            <div className="relative min-w-[160px] flex-1 sm:max-w-xs">
              <Search className="pointer-events-none absolute left-2 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
              <Input
                aria-label="Tìm bài trong chặng"
                placeholder="Tìm bài trong chặng..."
                value={problemQuery}
                onChange={(event) => setProblemQuery(event.target.value)}
                className="h-8 rounded-md pl-7 pr-7 text-xs md:text-xs"
              />
              {problemQuery && (
                <button
                  type="button"
                  aria-label="Xóa từ khóa"
                  onClick={() => setProblemQuery("")}
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  <X className="size-3" aria-hidden="true" />
                </button>
              )}
            </div>
            {showProgress && (
              <div role="group" aria-label="Lọc theo trạng thái" className="flex flex-wrap items-center gap-1">
                {STATUS_FILTER_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    aria-pressed={effectiveStatus === opt.value}
                    onClick={() => setStatusFilter(opt.value)}
                    className={cn(
                      "h-7 rounded-md border px-2 text-[11px] font-medium transition-colors",
                      effectiveStatus === opt.value
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-background text-muted-foreground hover:bg-muted hover:text-foreground",
                    )}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            )}
            <CompactSelect
              ariaLabel="Lọc theo độ khó"
              value={difficultyFilter}
              onChange={(val) => setDifficultyFilter(val as DifficultyFilter)}
              options={DIFFICULTY_FILTER_OPTIONS}
              active={difficultyFilter !== "all"}
            />
            {hasActiveFilter && (
              <Button type="button" size="xs" variant="ghost" onClick={clearFilters} className="text-xs text-muted-foreground">
                Xóa lọc
              </Button>
            )}
          </div>
        )}

        {topic ? (
          <div className="grid min-w-0 md:grid-cols-[minmax(0,1fr)_minmax(0,2.15fr)]">
            <div className="border-b border-border bg-muted/25 p-2.5 md:rounded-bl-[7px] md:border-b-0 md:border-r md:p-2">
              <div role="group" aria-label="Chủ đề luyện tập" id="roadmap-mobile-topics" className="flex flex-wrap gap-1.5 md:hidden">
                {mobileTopics.map((item) => {
                  const itemSolved = solvedCount(item.problems);
                  const isDone = showProgress && item.problems.length > 0 && itemSolved === item.problems.length;
                  return (
                    <button
                      type="button"
                      key={item.id}
                      aria-pressed={!isSearchingStage && item.id === topic.id}
                      onClick={() => openTopic(stage.id, item.id)}
                      className="roadmap-topic inline-flex min-h-8 items-center gap-1 rounded-md border border-border bg-card px-2 py-1 text-left text-xs"
                    >
                      {isDone && <CheckCircle2 className="size-3 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />}
                      <span>{item.title}</span>
                    </button>
                  );
                })}
                {stage.topics.length > 3 && (
                  <button
                    type="button"
                    aria-expanded={mobileExpanded}
                    aria-controls="roadmap-mobile-topics"
                    onClick={() => setExpandedMobileStage(mobileExpanded ? undefined : stage.id)}
                    className="roadmap-topic min-h-8 rounded-md border border-transparent px-1.5 py-1 text-left text-xs font-medium text-primary"
                  >
                    {mobileExpanded ? "Thu gọn" : `+${stage.topics.length - 3} chủ đề`}
                  </button>
                )}
              </div>
              <div role="group" aria-label="Chuyên đề" className="hidden space-y-0.5 md:block">
                {stage.topics.map((item) => {
                  const itemSolved = solvedCount(item.problems);
                  const isDone = showProgress && item.problems.length > 0 && itemSolved === item.problems.length;
                  return (
                    <button
                      type="button"
                      key={item.id}
                      aria-pressed={!isSearchingStage && item.id === topic.id}
                      onClick={() => openTopic(stage.id, item.id)}
                      className="roadmap-topic flex min-h-8 w-full items-center gap-2 rounded-md border border-transparent px-2 py-1.5 text-left text-[13px] hover:bg-muted"
                    >
                      <span className="min-w-0 flex-1 break-words font-medium">{item.title}</span>
                      {isDone && <CheckCircle2 className="size-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" aria-label="Đã hoàn thành" />}
                      <span className="shrink-0 text-[11px] tabular-nums text-muted-foreground">
                        {showProgress ? `${itemSolved}/${item.problems.length}` : item.problems.length}
                      </span>
                      <ChevronRight className="size-3.5 shrink-0 opacity-50" aria-hidden="true" />
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="min-w-0">
              <div className={cn("items-center justify-between gap-2 border-b border-border px-3.5 py-2.5", isSearchingStage ? "flex" : "hidden md:flex")}>
                <h3 className="min-w-0 truncate text-sm font-semibold">
                  {isSearchingStage ? `Kết quả trong ${stage.title}` : topic.title}
                </h3>
                <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                  {isSearchingStage
                    ? `${filteredRows.length} bài`
                    : hasActiveFilter
                      ? `${filteredRows.length}/${topic.problems.length} bài`
                      : `${topic.problems.length} bài`}
                </span>
              </div>
              {filteredRows.length === 0 ? (
                <div className="flex flex-wrap items-center justify-center gap-2 px-4 py-8 text-center text-sm text-muted-foreground">
                  <span>Không có bài phù hợp bộ lọc.</span>
                  <Button type="button" size="xs" variant="outline" onClick={clearFilters}>Xóa lọc</Button>
                </div>
              ) : (
                <ul className="divide-y divide-border/70" aria-label={isSearchingStage ? `Kết quả tìm kiếm trong ${stage.title}` : `Bài tập ${topic.title}`}>
                  {filteredRows.map(({ problem, topic: rowTopic }) => {
                    const status = showProgress ? problem.status : "unstarted";
                    const Icon = status === "solved" ? CheckCircle2 : status === "attempted" ? Clock : Circle;
                    const label = status === "solved" ? "Đã giải" : status === "attempted" ? "Đã thử" : "Chưa làm";
                    return (
                      <li key={problem.id}>
                        <Link
                          to={`/problems/${problem.id}`}
                          state={{
                            fromRoadmap: true,
                            fromRoadmapStage: stage.label ?? stage.title,
                            fromRoadmapTopic: rowTopic.title,
                          }}
                          className="flex min-h-9 items-center gap-2.5 px-3 py-1.5 text-[13px] hover:bg-muted/60 sm:px-3.5"
                        >
                          <span title={showProgress ? label : undefined} className={cn("grid size-5 shrink-0 place-items-center", status === "solved" ? "text-emerald-600 dark:text-emerald-400" : status === "attempted" ? "text-amber-600 dark:text-amber-400" : "text-muted-foreground/60")}>
                            <Icon className="size-3.5" aria-hidden="true" />
                            {showProgress && <span className="sr-only">{label}</span>}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block break-words">{problem.title}</span>
                            {isSearchingStage && (
                              <span className="block truncate text-[11px] text-muted-foreground">{rowTopic.title}</span>
                            )}
                          </span>
                          <DifficultyBadge difficulty={problem.difficulty} />
                          <ArrowRight className="size-3.5 shrink-0 text-muted-foreground/70" aria-hidden="true" />
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>
        ) : (
          <p className="px-4 py-4 text-sm text-muted-foreground">Chưa có bài trong chặng này.</p>
        )}
      </section>
    </>
  );
}

export default function RoadmapPage() {
  const { user } = useAuthContext();
  const staff = isStaff(user?.role);
  const [studentSearch, setStudentSearch] = usePersistedState("roadmap:studentSearch", "");
  const [student, setStudent] = usePersistedState<Student | null>("roadmap:selectedStudent", null);
  const [importOpen, setImportOpen] = useState(false);
  const studentId = staff ? student?.id : undefined;
  const scopeKey = studentId ?? "self";
  const search = studentSearch.trim().toLowerCase();

  const students = useQuery({
    queryKey: ["roadmap-students", user?.id],
    queryFn: () => api.get<Student[]>("/students").then(({ data }) => data),
    enabled: staff && !!search,
  });
  const checklist = useQuery({
    queryKey: ["roadmap-foundation", user?.id, studentId],
    queryFn: () => api.get<ChecklistData>(
      studentId ? `/teacher/students/${studentId}/checklist` : "/checklist",
      { params: { scope: "foundation" } },
    ).then(({ data }) => data),
  });
  const cp = useQuery({
    queryKey: ["roadmap-competition", user?.id, studentId],
    queryFn: () => api.get<CpRoadmapData>("/problems/roadmap", { params: { studentId } }).then(({ data }) => data),
  });

  const stages = buildStages(checklist.data, cp.data);
  const entries = stages.flatMap((stage) => stage.topics.flatMap((topic) =>
    topic.problems.map((problem) => ({ stage, topic, problem }))
  ));
  const showProgress = !staff || !!studentId;
  const firstUnsolved = entries.find(({ problem }) => problem.status !== "solved");
  const firstAttemptedFoundation = entries.find(({ stage, problem }) => stage.id === "foundation" && problem.status === "attempted");
  const firstUnsolvedFoundation = entries.find(({ stage, problem }) => stage.id === "foundation" && problem.status !== "solved");
  const firstUnsolvedCp = entries.find(({ stage, problem }) => stage.id !== "foundation" && problem.status !== "solved");
  const hasCpActivity = entries.some(({ stage, problem }) => stage.id !== "foundation" && problem.status !== "unstarted");
  const recommended = cp.data?.recommendations.flatMap(({ problemId, reason }) => {
    const entry = entries.find(({ problem }) => problem.id === problemId && problem.status !== "solved");
    return entry ? [{ ...entry, reason }] : [];
  })[0];
  const next: (typeof entries[number] & { reason?: string }) | undefined = hasCpActivity
    ? recommended ?? firstUnsolvedCp ?? firstUnsolved
    : firstUnsolvedFoundation
      ? firstAttemptedFoundation ?? firstUnsolvedFoundation ?? recommended
      : recommended ?? firstUnsolved;
  const firstVisible = stages.find((stage) => stage.topics.length > 0) ?? stages[0];
  const totalSolved = entries.filter(({ problem }) => problem.status === "solved").length;
  const isLoadingStages = checklist.isPending || cp.isPending;
  const showNext = showProgress && next && !isLoadingStages;
  const allDone = showProgress && entries.length > 0 && !firstUnsolved && !isLoadingStages;
  const missing = cp.data ? cp.data.summary.totalPackProblems - cp.data.summary.totalImported : 0;
  const results = students.data?.filter((item) =>
    `${item.fullName} ${item.nickname ?? ""} ${item.email}`.toLowerCase().includes(search)
  ).slice(0, 8);

  return (
    <div className="mx-auto max-w-6xl space-y-3">
      {showProgress && entries.length > 0 && (
        <TopbarMeta fallback>
          <span className="tabular-nums">
            <strong className="font-semibold text-foreground">{totalSolved}/{entries.length}</strong> bài đã giải
          </span>
        </TopbarMeta>
      )}
      {staff && !studentId && missing > 0 && (
        <TopbarActions className="justify-end">
          <Button size="sm" variant="outline" onClick={() => setImportOpen(true)}>
            <PackagePlus className="size-3.5" /> Nạp đề ({missing})
          </Button>
        </TopbarActions>
      )}
      {showNext && (
        <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-lg border border-border bg-card px-3.5 py-2">
          <div className="min-w-0 flex-1">
            <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5">
              <span className="text-[11px] font-medium text-muted-foreground">
                Bài tiếp theo · {next.topic.title}
              </span>
              <span className="truncate text-sm font-semibold text-foreground">{next.problem.title}</span>
            </div>
            {next.reason && (
              <p className="truncate text-xs text-muted-foreground">{next.reason}</p>
            )}
          </div>
          <Link
            to={`/problems/${next.problem.id}`}
            state={{
              fromRoadmap: true,
              fromRoadmapStage: next.stage.label ?? next.stage.title,
              fromRoadmapTopic: next.topic.title,
            }}
            className={cn(buttonVariants({ size: "sm" }), "shrink-0")}
          >
            Làm bài <ArrowRight className="size-3.5" />
          </Link>
        </div>
      )}
      {allDone && (
        <div className="flex items-center gap-2.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2 text-sm text-emerald-700 dark:text-emerald-300">
          <Trophy className="size-4 shrink-0" aria-hidden="true" />
          <span className="font-medium">Chúc mừng! Bạn đã hoàn thành toàn bộ lộ trình.</span>
        </div>
      )}

      {staff && (
        <div className="max-w-md space-y-1">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input aria-label="Tìm học sinh" placeholder="Tìm học sinh" value={studentSearch} onChange={(event) => setStudentSearch(event.target.value)} className="pl-8" />
          </div>
          {search && (
            <div className="divide-y divide-border rounded-md border border-border bg-card">
              {students.isPending || students.isError || !results?.length ? (
                <p className="px-3 py-2 text-xs text-muted-foreground">
                  {students.isPending ? "Đang tìm…" : students.isError ? "Không tải được danh sách học sinh." : "Không tìm thấy học sinh."}
                </p>
              ) : results.map((item) => (
                <button key={item.id} type="button" className="block w-full min-w-0 px-3 py-2 text-left text-sm hover:bg-muted" onClick={() => {
                  setStudent(item);
                  setStudentSearch("");
                }}>
                  <StudentName fullName={item.fullName} nickname={item.nickname} />
                  <span className="block truncate text-xs text-muted-foreground">{item.email}</span>
                </button>
              ))}
            </div>
          )}
          {studentId && student && (
            <div className="flex items-center justify-between gap-2 rounded-md bg-muted px-3 py-1 text-sm">
              <StudentName fullName={student.fullName} nickname={student.nickname} />
              <Button size="icon-xs" variant="ghost" aria-label="Bỏ chọn học sinh" onClick={() => setStudent(null)}><X /></Button>
            </div>
          )}
        </div>
      )}

      {(checklist.isError || cp.isError) && (
        <div role="alert" className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          <span>{checklist.isError && cp.isError ? "Không tải được lộ trình." : checklist.isError ? "Không tải được phần nền tảng." : "Không tải được các tầng thi đấu."}</span>
          <Button size="xs" variant="outline" onClick={() => {
            if (checklist.isError) void checklist.refetch();
            if (cp.isError) void cp.refetch();
          }}>Thử lại</Button>
        </div>
      )}
      {isLoadingStages && (
        <div role="status" aria-label="Đang tải lộ trình" className="space-y-3">
          <span className="sr-only">Đang tải lộ trình…</span>
          <div className="grid grid-cols-4 gap-1.5 sm:gap-2.5">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="h-[78px] animate-pulse rounded-lg border border-border bg-muted/50 sm:h-[144px]" />
            ))}
          </div>
          <div className="h-56 animate-pulse rounded-lg border border-border bg-muted/40" />
        </div>
      )}
      {!isLoadingStages && stages.length > 0 && (
        <RoadmapStages
          key={`${user?.id ?? "anon"}:${scopeKey}`}
          stages={stages}
          scopeKey={scopeKey}
          initialStage={showProgress ? next?.stage.id ?? firstVisible?.id : firstVisible?.id}
          initialTopic={showProgress ? next?.topic.id : undefined}
          showProgress={showProgress}
        />
      )}

      {staff && importOpen && (
        <ProblemPackImportDialog open onClose={() => {
          setImportOpen(false);
          void cp.refetch();
          void checklist.refetch();
        }} />
      )}
    </div>
  );
}
