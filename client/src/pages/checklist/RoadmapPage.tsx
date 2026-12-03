import { useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { ArrowRight, BookOpen, CheckCircle2, ChevronRight, Circle, Clock, PackagePlus, Search, X } from "lucide-react";
import { DifficultyBadge } from "../../components/ui/Badges";
import { Button, buttonVariants } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import ProblemPackImportDialog from "../../components/ui/ProblemPackImportDialog";
import { StudentName } from "../../components/ui/StudentName";
import { useAuthContext } from "../../contexts/AuthContext";
import api from "../../lib/api";
import { isStaff } from "../../lib/roles";
import { cn } from "../../lib/utils";
import "./roadmap.css";

type Difficulty = "easy" | "medium" | "hard";
type Problem = { id: string; title: string; difficulty: Difficulty; status: "solved" | "attempted" | "unstarted" };
type Topic = { id: string; title: string; problems: Problem[] };
type Stage = { id: string; title: string; label?: string; topics: Topic[] };
type Student = { id: string; fullName: string; nickname?: string | null; email: string };

const tierImages: Record<string, string> = {
  tier1: "/cp-roadmap/tier-1.jpg",
  tier2: "/cp-roadmap/tier-2.jpg",
  tier3: "/cp-roadmap/tier-3.jpg",
  tier4: "/cp-roadmap/tier-4.jpg",
};

interface ChecklistData {
  groups: Array<{
    title: string;
    items: Array<{
      id: string;
      label: string;
      problems: Array<{ id: string; title: string; difficulty: Difficulty; passed: boolean }>;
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
  recommendations: Array<{ problemId: string }>;
}

function buildStages(checklist?: ChecklistData, cp?: CpRoadmapData): Stage[] {
  const seen = new Set<string>();
  function keepNew(problem: Problem) {
    if (seen.has(problem.id)) return false;
    seen.add(problem.id);
    return true;
  }

  const stages: Stage[] = [];
  const foundation = checklist?.groups.find((group) => group.title === "Cơ bản");
  if (foundation) {
    stages.push({
      id: "foundation",
      title: "Nền tảng lập trình",
      topics: foundation.items.map((item) => ({
        id: `foundation-${item.id}`,
        title: item.label,
        problems: item.problems.map<Problem>((problem) => ({
          id: problem.id,
          title: problem.title,
          difficulty: problem.difficulty,
          status: problem.passed ? "solved" : "unstarted",
        })).filter(keepNew),
      })).filter((topic) => topic.problems.length > 0),
    });
  }

  for (const [index, tier] of (cp?.tiers ?? []).entries()) {
    stages.push({
      id: tier.tierKey,
      title: tier.label.replace(/^Tầng\s*\d+\s*[:–—-]\s*/i, ""),
      label: `Tầng ${index + 1}`,
      topics: tier.packs.map((pack) => ({
        id: pack.packId,
        title: pack.title.replace(/^Tầng\s*\d+\s*[:–—-]\s*/i, ""),
        problems: pack.problems.flatMap<Problem>((problem) =>
          problem.problemId && problem.solveStatus !== "not_imported"
            ? [{ id: problem.problemId, title: problem.title, difficulty: problem.difficulty, status: problem.solveStatus }]
            : []
        ).filter(keepNew),
      })).filter((topic) => topic.problems.length > 0),
    });
  }
  return stages;
}

function solvedCount(problems: Problem[]) {
  return problems.filter((problem) => problem.status === "solved").length;
}

function RoadmapStages({ stages, initialStage, initialTopic, showProgress }: {
  stages: Stage[];
  initialStage?: string;
  initialTopic?: string;
  showProgress: boolean;
}) {
  const [activeStage, setActiveStage] = useState<string>();
  const [topicByStage, setTopicByStage] = useState<Record<string, string>>({});
  const [expandedMobileStage, setExpandedMobileStage] = useState<string>();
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

  function openTopic(stageId: string, topicId: string) {
    setActiveStage(stageId);
    setTopicByStage((prev) => ({ ...prev, [stageId]: topicId }));
  }

  return (
    <>
      <div className="grid grid-cols-5 gap-1.5 sm:gap-2.5" role="group" aria-label="Chọn chặng">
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
                <span className="flex min-h-7 flex-col justify-between gap-1.5 px-1.5 py-1.5 sm:min-h-16 sm:px-2.5 sm:py-2">
                  <span className="whitespace-nowrap text-center text-[9px] font-semibold leading-tight sm:hidden">{kicker}</span>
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

      <section ref={detailRef} id="roadmap-stage-content" data-stage={stage.id} aria-labelledby="roadmap-stage-title" className="overflow-hidden rounded-lg border border-border bg-card">
        <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-border px-3 py-2.5 sm:px-4">
          <h2 id="roadmap-stage-title" className="flex items-center gap-2 text-sm font-semibold sm:text-base">
            <span className="roadmap-stage-dot size-2 shrink-0 rounded-sm" aria-hidden="true" />
            {stage.title}
          </h2>
          <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
            {showProgress && activeProblems.length ? `${solvedCount(activeProblems)}/${activeProblems.length} bài` : `${activeProblems.length} bài`}
          </span>
        </div>

        {topic ? (
          <div className="grid min-w-0 md:grid-cols-[minmax(0,1fr)_minmax(0,2.15fr)]">
            <div className="border-b border-border bg-muted/25 p-2.5 md:border-b-0 md:border-r md:p-2">
              <div role="group" aria-label="Chủ đề luyện tập" id="roadmap-mobile-topics" className="flex flex-wrap gap-1.5 md:hidden">
                {mobileTopics.map((item) => (
                  <button
                    type="button"
                    key={item.id}
                    aria-pressed={item.id === topic.id}
                    onClick={() => openTopic(stage.id, item.id)}
                    className="roadmap-topic min-h-8 rounded-md border border-border bg-card px-2 py-1 text-left text-xs"
                  >
                    {item.title}
                  </button>
                ))}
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
                {stage.topics.map((item) => (
                  <button
                    type="button"
                    key={item.id}
                    aria-pressed={item.id === topic.id}
                    onClick={() => openTopic(stage.id, item.id)}
                    className="roadmap-topic flex min-h-8 w-full items-center gap-2 rounded-md border border-transparent px-2 py-1.5 text-left text-[13px] hover:bg-muted"
                  >
                    <span className="min-w-0 flex-1 break-words font-medium">{item.title}</span>
                    <span className="shrink-0 text-[11px] tabular-nums text-muted-foreground">
                      {showProgress ? `${solvedCount(item.problems)}/${item.problems.length}` : item.problems.length}
                    </span>
                    <ChevronRight className="size-3.5 shrink-0 opacity-50" aria-hidden="true" />
                  </button>
                ))}
              </div>
            </div>
            <div className="min-w-0">
              <div className="hidden items-center justify-between gap-2 border-b border-border px-3.5 py-2.5 md:flex">
                <h3 className="min-w-0 text-sm font-semibold">{topic.title}</h3>
                <span className="shrink-0 text-xs text-muted-foreground">{topic.problems.length} bài</span>
              </div>
              <ul className="divide-y divide-border/70" aria-label={`Bài tập ${topic.title}`}>
                {topic.problems.map((problem) => {
                  const status = showProgress ? problem.status : "unstarted";
                  const Icon = status === "solved" ? CheckCircle2 : status === "attempted" ? Clock : Circle;
                  const label = status === "solved" ? "Đã giải" : status === "attempted" ? "Đã thử" : "Chưa làm";
                  return (
                    <li key={problem.id}>
                      <Link to={`/problems/${problem.id}`} className="flex min-h-9 items-center gap-2.5 px-3 py-1.5 text-[13px] hover:bg-muted/60 sm:px-3.5">
                        <span title={showProgress ? label : undefined} className={cn("grid size-5 shrink-0 place-items-center", status === "solved" ? "text-emerald-600 dark:text-emerald-400" : status === "attempted" ? "text-amber-600 dark:text-amber-400" : "text-muted-foreground/60")}>
                          <Icon className="size-3.5" aria-hidden="true" />
                          {showProgress && <span className="sr-only">{label}</span>}
                        </span>
                        <span className="min-w-0 flex-1 break-words">{problem.title}</span>
                        <DifficultyBadge difficulty={problem.difficulty} />
                        <ArrowRight className="size-3.5 shrink-0 text-muted-foreground/70" aria-hidden="true" />
                      </Link>
                    </li>
                  );
                })}
              </ul>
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
  const [studentSearch, setStudentSearch] = useState("");
  const [student, setStudent] = useState<Student | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const studentId = staff ? student?.id : undefined;
  const search = studentSearch.trim().toLowerCase();

  const students = useQuery({
    queryKey: ["roadmap-students", user?.id],
    queryFn: () => api.get<Student[]>("/students").then(({ data }) => data),
    enabled: staff && !!search,
  });
  const checklist = useQuery({
    queryKey: ["roadmap-foundation", user?.id, studentId],
    queryFn: () => api.get<ChecklistData>(studentId ? `/teacher/students/${studentId}/checklist` : "/checklist").then(({ data }) => data),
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
  const recommended = cp.data?.recommendations.flatMap(({ problemId }) => {
    const entry = entries.find(({ problem }) => problem.id === problemId && problem.status !== "solved");
    return entry ? [entry] : [];
  })[0];
  const next = firstUnsolved?.stage.id === "foundation" ? firstUnsolved : recommended ?? firstUnsolved;
  const firstVisible = stages.find((stage) => stage.topics.length > 0) ?? stages[0];
  const totalSolved = entries.filter(({ problem }) => problem.status === "solved").length;
  const showNext = showProgress && next && !checklist.isPending && !cp.isPending;
  const missing = cp.data ? cp.data.summary.totalPackProblems - cp.data.summary.totalImported : 0;
  const results = students.data?.filter((item) =>
    `${item.fullName} ${item.nickname ?? ""} ${item.email}`.toLowerCase().includes(search)
  ).slice(0, 8);

  return (
    <div className="mx-auto max-w-6xl space-y-3">
      <header className="roadmap-hero relative isolate overflow-hidden rounded-xl px-3.5 py-3.5 sm:px-5 sm:py-4">
        <img src="/cp-roadmap/hero-banner.jpg" alt="" decoding="async" className="roadmap-hero-image absolute inset-y-0 right-0 -z-20 h-full object-cover" />
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0 space-y-0.5">
            <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Lộ trình</h1>
            {showProgress && entries.length > 0 && (
              <p className="text-xs tabular-nums text-slate-300">
                <strong className="font-semibold text-white">{totalSolved}/{entries.length}</strong> bài đã giải
              </p>
            )}
          </div>
          {staff && !studentId && missing > 0 && (
            <Button size="sm" variant="outline" className="roadmap-hero-action" onClick={() => setImportOpen(true)}>
              <PackagePlus className="size-3.5" /> Nạp đề
            </Button>
          )}
        </div>
        {showNext && (
          <div className="roadmap-next mt-3 flex max-w-lg items-center justify-between gap-2.5 rounded-lg border px-2.5 py-2 sm:px-3">
            <div className="min-w-0">
              <p className="text-[11px] text-slate-300">Bài tiếp theo · {next.topic.title}</p>
              <p className="break-words text-sm font-semibold">{next.problem.title}</p>
            </div>
            <Link to={`/problems/${next.problem.id}`} className={cn(buttonVariants({ size: "sm" }), "roadmap-next-button")}>
              Làm bài <ArrowRight className="size-3.5" />
            </Link>
          </div>
        )}
      </header>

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
      {(checklist.isPending || cp.isPending) && <p role="status" className="text-sm text-muted-foreground">Đang tải lộ trình…</p>}
      {stages.length > 0 && (
        <RoadmapStages
          key={studentId ?? user?.id}
          stages={stages}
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
