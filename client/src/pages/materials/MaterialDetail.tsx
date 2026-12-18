import { useMemo } from "react";
import { Link } from "react-router-dom";
import {
  AlertCircle,
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  CircleCheck,
  Clock3,
  Code2,
  ExternalLink,
  Eye,
  FileText,
  Film,
  FlaskConical,
  FolderOpen,
  Link2,
  Loader2,
  Users,
  type LucideIcon,
} from "lucide-react";
import {
  formatProblemStatusBadge,
  type ProblemProgressStatus,
  type ProblemStatusMap,
} from "../../hooks/useProblemStatuses";
import { usePersistedState } from "../../hooks/usePersistedState";
import { TopbarActions, TopbarMeta } from "../../contexts/TopbarSlotContext";
import { cn } from "../../lib/utils";
import {
  CATEGORY_MAP,
  computePackStats,
  difficultyLabels,
  formatYearSpan,
  getPaperLinkedProblems,
  paperPath,
  typeLabels,
  type Entry,
  type LibraryFile,
  type Pack,
} from "./materialLibrary";

const icons: Record<string, LucideIcon> = {
  link: Link2,
  video: Film,
  code: Code2,
  markdown: BookOpen,
  article: BookOpen,
  collection: FolderOpen,
  pack: FolderOpen,
};

const difficultyColor: Record<string, string> = {
  easy: "text-emerald-700 dark:text-emerald-400",
  medium: "text-amber-700 dark:text-amber-400",
  hard: "text-rose-700 dark:text-rose-400",
};

const badgeToneClass = {
  solved: "border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
  judging: "border-sky-500/25 bg-sky-500/10 text-sky-700 dark:text-sky-300",
  partial: "border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-300",
  failed: "border-rose-500/25 bg-rose-500/10 text-rose-700 dark:text-rose-300",
} as const;

export function MultiProgressBar({
  solved,
  attempted,
  judging = 0,
  total,
  className,
  trackClass = "bg-muted",
}: {
  solved: number;
  attempted: number;
  judging?: number;
  total: number;
  className?: string;
  trackClass?: string;
}) {
  if (total <= 0) return null;
  const solvedPct = Math.min(100, (solved / total) * 100);
  const judgingPct = Math.min(100 - solvedPct, (judging / total) * 100);
  const attemptedPct = Math.min(100 - solvedPct - judgingPct, (attempted / total) * 100);
  return (
    <div className={cn("flex h-1.5 w-full overflow-hidden rounded-full", trackClass, className)}>
      {solvedPct > 0 && (
        <div
          className="h-full bg-emerald-500 transition-[width] duration-300"
          style={{ width: `${solvedPct}%` }}
        />
      )}
      {judgingPct > 0 && (
        <div
          className="h-full animate-pulse bg-sky-400 transition-[width] duration-300"
          style={{ width: `${judgingPct}%` }}
        />
      )}
      {attemptedPct > 0 && (
        <div
          className="h-full bg-amber-400 transition-[width] duration-300"
          style={{ width: `${attemptedPct}%` }}
        />
      )}
    </div>
  );
}

export function ProblemStatusPill({
  status,
  compact = false,
}: {
  status?: ProblemProgressStatus;
  compact?: boolean;
}) {
  const meta = formatProblemStatusBadge(status);
  if (!meta) return null;
  return (
    <span
      title={meta.title}
      className={cn(
        "inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium tabular-nums",
        badgeToneClass[meta.tone],
      )}
    >
      {meta.tone === "solved" && <CheckCircle2 className="size-3 shrink-0" />}
      {meta.tone === "judging" && <Loader2 className="size-3 shrink-0 animate-spin" />}
      {(meta.tone === "partial" || meta.tone === "failed") && (
        <AlertCircle className="size-3 shrink-0" />
      )}
      <span>{compact ? meta.shortLabel : meta.label}</span>
    </span>
  );
}

export function LibraryCover({
  pack,
  summary,
  statuses,
  overallStats,
  next,
  nextIsAttempted,
}: {
  pack?: Pack;
  summary: string;
  statuses: ProblemStatusMap;
  overallStats?: { total: number; solved: number; attempted: number; judging: number };
  next?: Entry;
  nextIsAttempted?: boolean;
}) {
  const packStats = useMemo(
    () => (pack ? computePackStats(pack, statuses) : undefined),
    [pack, statuses],
  );
  const total = pack ? (packStats?.total ?? 0) : (overallStats?.total ?? 0);
  const solved = pack ? (packStats?.solved ?? 0) : (overallStats?.solved ?? 0);
  const attempted = pack ? (packStats?.attempted ?? 0) : (overallStats?.attempted ?? 0);
  const judging = pack ? (packStats?.judging ?? 0) : (overallStats?.judging ?? 0);
  const percent = total > 0 ? Math.round((solved / total) * 100) : 0;

  const years = pack?.years ?? [];
  const yearSpan = formatYearSpan(years);
  const category = pack ? CATEGORY_MAP[pack.category] : null;

  const info = pack
    ? [
        category?.shortLabel,
        packStats?.total ? `${packStats.total} bài chấm` : null,
        packStats?.pdfCount ? `${packStats.pdfCount} đề PDF` : null,
        !packStats?.total && !packStats?.pdfCount ? `${pack.entries.length} mục` : null,
        yearSpan || null,
      ]
        .filter(Boolean)
        .join(" · ")
    : summary;

  const packAction =
    pack && total > 0 ? (
      next?.problem && solved < total ? (
        <Link
          to={`/problems/${next.problem.id}`}
          state={{
            fromMaterials: true,
            fromPackTitle: pack.title,
            fromPackPath: `/materials/${encodeURIComponent(pack.slug || pack.id)}`,
          }}
          title={next.fullTitle}
          className="inline-flex h-8 items-center gap-1.5 rounded-md bg-primary px-3 text-xs font-medium text-primary-foreground shadow-sm transition hover:bg-primary/90"
        >
          {nextIsAttempted ? "Làm tiếp bài dở" : solved > 0 ? "Làm tiếp" : "Bắt đầu"}{" "}
          <ArrowRight size={14} />
        </Link>
      ) : solved === total ? (
        <span className="inline-flex h-8 items-center gap-1.5 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
          <CircleCheck size={14} /> Đã hoàn thành
        </span>
      ) : null
    ) : null;

  const hasProgress = total > 0 && (pack || solved > 0 || attempted > 0 || judging > 0);
  const hasInlineStrip = Boolean(pack?.description || hasProgress);

  return (
    <>
      {info ? (
        <TopbarMeta>
          <span className="truncate tabular-nums">{info}</span>
        </TopbarMeta>
      ) : null}
      {packAction ? <TopbarActions className="justify-end">{packAction}</TopbarActions> : null}
      {hasInlineStrip ? (
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-b border-border/70 pb-3">
          {pack?.description ? (
            <p className="min-w-0 max-w-2xl flex-1 text-xs leading-5 text-muted-foreground">
              {pack.description}
            </p>
          ) : null}
          {hasProgress ? (
            <div className={cn("flex min-w-48 max-w-xs flex-1 flex-col gap-1 text-xs", !pack?.description && "max-w-sm")}>
              <div className="flex items-center justify-between gap-2 tabular-nums text-muted-foreground">
                <span className="inline-flex items-center gap-1.5">
                  {solved === total && <CircleCheck size={13} className="text-emerald-600 dark:text-emerald-400" />}
                  <strong className="font-semibold text-foreground">{solved}/{total}</strong> đã hoàn thành
                  {attempted > 0 && (
                    <span className="text-amber-700 dark:text-amber-300">· {attempted} đang làm</span>
                  )}
                  {judging > 0 && (
                    <span className="text-sky-700 dark:text-sky-300">· {judging} đang chấm</span>
                  )}
                </span>
                <span className="font-medium text-foreground">{percent}%</span>
              </div>
              <MultiProgressBar
                solved={solved}
                attempted={attempted}
                judging={judging}
                total={total}
                className="h-1.5"
              />
            </div>
          ) : null}
        </div>
      ) : null}
    </>
  );
}

export function PackCard({
  pack,
  statuses,
  openedPapers,
  isStaff,
}: {
  pack: Pack;
  statuses: ProblemStatusMap;
  openedPapers: Set<string>;
  isStaff: boolean;
}) {
  const stats = useMemo(
    () => computePackStats(pack, statuses, openedPapers),
    [pack, statuses, openedPapers],
  );
  const category = CATEGORY_MAP[pack.category];
  const yearSpan = formatYearSpan(pack.years);
  const percent = stats.total > 0 ? Math.round((stats.solved / stats.total) * 100) : 0;

  return (
    <Link
      to={`/materials/${encodeURIComponent(pack.slug || pack.id)}`}
      className="group relative flex h-full flex-col overflow-hidden rounded-xl border border-border bg-card shadow-sm transition-all hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
    >
      <div className={cn("h-1 w-full shrink-0", category.barClass, stats.total === 0 && "opacity-45")} />
      <div className="flex flex-1 flex-col gap-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <div className="flex min-w-0 items-center gap-1.5">
            <span
              className={cn(
                "inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-medium",
                category.badgeClass,
              )}
            >
              {category.shortLabel}
            </span>
            {yearSpan && (
              <span className="text-[11px] font-medium tabular-nums text-muted-foreground">
                {yearSpan}
              </span>
            )}
          </div>
          {stats.state === "completed" && (
            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
              <CheckCircle2 className="size-3" /> Hoàn thành
            </span>
          )}
          {stats.state === "in_progress" && (
            <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[10px] font-semibold text-amber-800 dark:text-amber-300">
              <Clock3 className="size-3" /> Đang làm · {percent}%
            </span>
          )}
          {stats.state === "read_only" && (
            <span className="inline-flex items-center gap-1 rounded-full border border-border bg-muted/60 px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
              Chỉ đọc PDF
            </span>
          )}
        </div>

        <div className="min-w-0">
          <h3 className="line-clamp-2 text-[15px] font-semibold leading-snug tracking-tight text-foreground transition-colors group-hover:text-primary">
            {pack.title}
          </h3>
          {pack.description && (
            <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-muted-foreground">
              {pack.description}
            </p>
          )}
        </div>

        <div className="mt-auto space-y-2.5 pt-1">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
            {stats.total > 0 && (
              <span className="inline-flex items-center gap-1 font-medium text-foreground/85 tabular-nums">
                <Code2 className="size-3.5 text-primary" />
                {stats.total} bài chấm
              </span>
            )}
            {stats.pdfCount > 0 && (
              <span className="inline-flex items-center gap-1 tabular-nums">
                <FileText className="size-3.5" />
                {stats.pdfCount} đề PDF
              </span>
            )}
            {isStaff && stats.total > 0 && stats.avgTests > 0 && (
              <span
                className="inline-flex items-center gap-1 tabular-nums"
                title={`Tổng ${stats.totalTests} test trong bộ đề`}
              >
                <FlaskConical className="size-3" />
                TB {stats.avgTests} test
              </span>
            )}
          </div>

          <div className="border-t border-border/70 pt-2.5">
            {stats.total > 0 ? (
              <div className="space-y-1.5">
                <MultiProgressBar
                  solved={stats.solved}
                  attempted={stats.attempted}
                  judging={stats.judging}
                  total={stats.total}
                />
                <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
                  <span className="truncate tabular-nums">
                    {stats.solved}/{stats.total} đạt
                    {stats.attempted > 0 ? ` · ${stats.attempted} đang làm` : ""}
                    {stats.solved === 0 && stats.attempted === 0 && stats.judging === 0
                      ? " · Chưa bắt đầu"
                      : ""}
                  </span>
                  <span className="inline-flex shrink-0 items-center gap-0.5 font-medium text-primary opacity-80 transition group-hover:translate-x-0.5 group-hover:opacity-100">
                    Mở <ChevronRight className="size-3.5" />
                  </span>
                </div>
              </div>
            ) : (
              <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
                <span className="truncate tabular-nums">
                  {stats.openedPdfCount > 0
                    ? `Đã xem ${stats.openedPdfCount}/${stats.pdfCount} đề`
                    : "Đọc trực tiếp bản PDF gốc"}
                </span>
                <span className="inline-flex shrink-0 items-center gap-0.5 font-medium text-primary opacity-80 transition group-hover:translate-x-0.5 group-hover:opacity-100">
                  Mở <ChevronRight className="size-3.5" />
                </span>
              </div>
            )}
          </div>
        </div>
      </div>
    </Link>
  );
}

function ResourceRow({
  item,
  pack,
  statuses,
  openedPapers,
  isStaff,
  paperLabel,
}: {
  item: Entry;
  pack: Pack;
  statuses: ProblemStatusMap;
  openedPapers: Set<string>;
  isStaff: boolean;
  paperLabel?: string;
}) {
  const { problem, source, title } = item;
  const probStatus = problem ? statuses[problem.id] : undefined;
  const isSolved = probStatus?.status === "solved";
  const isJudging = probStatus?.status === "judging";
  const isAttempted = probStatus?.status === "attempted";

  const Icon = icons[item.type] ?? FileText;
  const external = source && !problem;
  const readPaper = pack.type === "problem_set" && item.type === "pdf" && source;
  const paperKey = `${pack.slug || pack.id}:${item.id}`;
  const isPaperOpened = Boolean(readPaper && openedPapers.has(paperKey));
  const linkedPaperProblems = useMemo(
    () => (readPaper ? getPaperLinkedProblems(pack, item) : []),
    [readPaper, pack, item],
  );
  const linkedPaperSolved = useMemo(
    () => linkedPaperProblems.filter((p) => statuses[p.id]?.status === "solved").length,
    [linkedPaperProblems, statuses],
  );

  const testCount = problem?.testCount ?? 0;

  const body = (
    <>
      {problem ? (
        isSolved ? (
          <span
            className="grid size-5 shrink-0 place-items-center rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300"
            title="Đã hoàn thành"
          >
            <Check size={13} strokeWidth={2.75} />
            <span className="sr-only">Đã hoàn thành</span>
          </span>
        ) : isJudging ? (
          <span
            className="grid size-5 shrink-0 place-items-center rounded-full bg-sky-100 text-sky-700 dark:bg-sky-500/20 dark:text-sky-300"
            title="Đang chấm"
          >
            <Loader2 size={12} className="animate-spin" />
            <span className="sr-only">Đang chấm</span>
          </span>
        ) : isAttempted ? (
          <span
            className="grid size-5 shrink-0 place-items-center rounded-full bg-amber-100 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300"
            title="Đang làm (chưa đạt)"
          >
            <Clock3 size={12} strokeWidth={2.5} />
            <span className="sr-only">Đang làm</span>
          </span>
        ) : (
          <span className="w-5 shrink-0 text-center text-xs font-medium tabular-nums text-muted-foreground">
            {item.number.padStart(2, "0")}
          </span>
        )
      ) : (
        <Icon
          className={cn(
            "size-4 shrink-0 text-muted-foreground",
            readPaper && linkedPaperProblems.length > 0 && linkedPaperSolved === linkedPaperProblems.length
              ? "text-emerald-600 dark:text-emerald-400"
              : isPaperOpened
                ? "text-sky-600 dark:text-sky-400"
                : "",
          )}
        />
      )}

      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-1.5">
          <span className="text-[13px] font-medium leading-5 [overflow-wrap:anywhere] group-hover/row:text-primary sm:text-sm">
            {title}
          </span>
          {paperLabel && (
            <span className="rounded border border-border/70 bg-muted/45 px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
              {paperLabel}
            </span>
          )}
          {isStaff && problem && problem.status !== "published" && (
            <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
              {problem.status === "draft" ? "Nháp" : "Lưu trữ"}
            </span>
          )}
        </span>
        {item.type !== "problem" && item.description && (
          <span className="mt-0.5 block text-xs leading-5 text-muted-foreground [overflow-wrap:anywhere]">
            {item.description}
          </span>
        )}
      </span>

      {problem && (
        <span className="flex shrink-0 items-center gap-2 sm:gap-2.5">
          <ProblemStatusPill status={probStatus} />
          {testCount > 0 && (
            <span
              className="hidden items-center gap-1 rounded border border-border/80 bg-muted/40 px-1.5 py-0.5 text-[11px] font-medium tabular-nums text-muted-foreground md:inline-flex"
              title={`${testCount} bộ test chấm tự động`}
            >
              {testCount} test
            </span>
          )}
          <span
            className={cn(
              "inline-flex w-10 shrink-0 items-center gap-1 text-xs font-medium",
              difficultyColor[problem.difficulty],
            )}
          >
            <span className="size-1.5 rounded-full bg-current" />
            {difficultyLabels[problem.difficulty] || problem.difficulty}
          </span>
          {isStaff && problem.studentStats && problem.studentStats.attempted > 0 && (
            <span
              className="hidden items-center gap-1 text-[11px] tabular-nums text-muted-foreground lg:inline-flex"
              title={`${problem.studentStats.solved} học sinh đã đạt / ${problem.studentStats.attempted} học sinh đã nộp`}
            >
              <Users size={12} />
              {problem.studentStats.solved}/{problem.studentStats.attempted}
            </span>
          )}
        </span>
      )}

      {external ? (
        <span className="flex shrink-0 items-center gap-2 text-xs text-muted-foreground">
          {readPaper && linkedPaperProblems.length > 0 && (
            <span
              className={cn(
                "hidden rounded-full border px-2 py-0.5 text-[11px] font-medium tabular-nums sm:inline-flex",
                linkedPaperSolved === linkedPaperProblems.length
                  ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                  : linkedPaperSolved > 0
                    ? "border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-300"
                    : "border-border bg-muted/50 text-muted-foreground",
              )}
            >
              {linkedPaperSolved}/{linkedPaperProblems.length} bài đạt
            </span>
          )}
          {readPaper && linkedPaperProblems.length === 0 && isPaperOpened && (
            <span className="hidden items-center gap-1 rounded-full border border-sky-500/25 bg-sky-500/10 px-2 py-0.5 text-[11px] font-medium text-sky-700 dark:text-sky-300 sm:inline-flex">
              <Eye size={11} /> Đã xem
            </span>
          )}
          <span className="inline-flex items-center gap-0.5 font-medium group-hover/row:text-primary">
            {readPaper
              ? linkedPaperProblems.length > 0
                ? "Mở đề"
                : "Đọc đề"
              : item.type === "problem"
                ? "Đề gốc"
                : typeLabels[item.type] || "Mở"}
            {readPaper ? <ChevronRight size={14} /> : <ArrowUpRight size={14} />}
          </span>
        </span>
      ) : (
        problem &&
        !source && (
          <ChevronRight className="mr-1.5 size-4 shrink-0 text-muted-foreground group-hover/row:text-primary" />
        )
      )}
    </>
  );

  const row =
    "group/row flex min-h-11 min-w-0 flex-1 items-center gap-2.5 py-2 pl-3 pr-2.5 sm:gap-3 sm:pl-4";

  return (
    <li className="flex items-stretch transition-colors hover:bg-primary/[0.035] focus-within:bg-primary/[0.035]">
      {problem ? (
        <Link
          className={row}
          to={`/problems/${problem.id}`}
          state={{
            fromMaterials: true,
            fromPackTitle: pack.title,
            fromPackPath: `/materials/${encodeURIComponent(pack.slug || pack.id)}`,
          }}
          aria-label={`${item.fullTitle}${isSolved ? ", đã hoàn thành" : isAttempted ? ", đang làm" : ""}`}
        >
          {body}
        </Link>
      ) : readPaper ? (
        <Link to={paperPath(pack, item.id)} className={cn(row, "pr-3.5")}>
          {body}
        </Link>
      ) : source ? (
        <a href={source} className={cn(row, "pr-3.5")} target="_blank" rel="noreferrer">
          {body}
        </a>
      ) : (
        <div className={cn(row, "pr-3.5")}>{body}</div>
      )}
      {problem && source && (
        <a
          href={source}
          target="_blank"
          rel="noreferrer"
          aria-label={`Nguồn bài ${item.fullTitle}`}
          title="Mở đề gốc"
          className="grid w-9 shrink-0 place-items-center text-muted-foreground hover:text-primary focus-visible:text-primary"
        >
          <ExternalLink size={14} />
        </a>
      )}
    </li>
  );
}

function YearGroup({
  year,
  entries,
  pack,
  statuses,
  openedPapers,
  isStaff,
  collapsible,
  open,
  onToggle,
}: {
  year: string;
  entries: Entry[];
  pack: Pack;
  statuses: ProblemStatusMap;
  openedPapers: Set<string>;
  isStaff: boolean;
  collapsible: boolean;
  open: boolean;
  onToggle: () => void;
}) {
  const source = pack.sources.get(year);
  // Sort entries within the year: interactive judged problems first, then PDFs/others.
  const ordered = useMemo(() => {
    return [...entries].sort((a, b) => {
      const aScore = a.problem ? 0 : a.type === "pdf" ? 2 : 1;
      const bScore = b.problem ? 0 : b.type === "pdf" ? 2 : 1;
      if (aScore !== bScore) return aScore - bScore;
      return 0;
    });
  }, [entries]);

  const problems = pack.entries.flatMap((entry) =>
    entry.year === year && entry.problem ? [entry.problem.id] : [],
  );
  const solvedCount = problems.filter((id) => statuses[id]?.status === "solved").length;
  const attemptedCount = problems.filter((id) => statuses[id]?.status === "attempted").length;
  const pdfCount = entries.filter((e) => e.type === "pdf").length;

  // When a year groups multiple PDF papers that have linked judged problems
  // (e.g. HSG các tỉnh 2013 or Đề luyện Olympic 10), nest each paper's problems
  // right underneath its paper header instead of mixing 30+ rows together.
  const paperGroups = useMemo(() => {
    const pdfBySlug = new Map<string, Entry>();
    for (const e of pack.entries) {
      if (e.type === "pdf" && e.slug) pdfBySlug.set(e.slug, e);
    }
    const buckets = new Map<string, { paper: Entry; items: Entry[] }>();
    const standalone: Entry[] = [];
    for (const e of entries) {
      if (e.type === "pdf" && e.slug) {
        if (!buckets.has(e.slug)) buckets.set(e.slug, { paper: e, items: [] });
      }
    }
    for (const e of entries) {
      if (e.type === "pdf" && e.slug) continue;
      if (e.type === "problem" && e.paperSlug && pdfBySlug.has(e.paperSlug)) {
        const paper = pdfBySlug.get(e.paperSlug)!;
        if (!buckets.has(e.paperSlug)) buckets.set(e.paperSlug, { paper, items: [] });
        buckets.get(e.paperSlug)!.items.push(e);
      } else {
        standalone.push(e);
      }
    }
    const groups = [...buckets.values()];
    const hasLinked = groups.some((g) => g.items.some((i) => i.problem));
    if (groups.length < 2 || !hasLinked) return null;
    for (const g of groups) {
      g.items.sort((a, b) => (a.questionNumber ?? 999) - (b.questionNumber ?? 999));
    }
    return { groups, standalone };
  }, [entries, pack.entries]);

  return (
    <section className="min-w-0 overflow-hidden rounded-xl border border-border bg-card shadow-sm">
      <div className="flex min-h-11 items-center gap-3 border-b border-border/80 bg-muted/35 px-3.5 sm:px-4">
        {collapsible ? (
          <button
            type="button"
            onClick={onToggle}
            aria-expanded={open}
            className="flex min-w-0 items-center gap-2 text-left hover:text-primary"
          >
            {open ? (
              <ChevronDown className="size-4 shrink-0 text-muted-foreground" />
            ) : (
              <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
            )}
            <h3 className="text-sm font-semibold tracking-tight tabular-nums sm:text-base">
              {year || "Đề không ghi năm"}
            </h3>
          </button>
        ) : (
          <h3 className="text-sm font-semibold tracking-tight tabular-nums sm:text-base">
            {year || "Tài liệu khác"}
          </h3>
        )}

        {problems.length > 0 ? (
          <span
            className="flex items-center gap-2 text-xs tabular-nums text-muted-foreground"
            aria-label={`Đã hoàn thành ${solvedCount} trên ${problems.length} bài`}
          >
            {problems.length <= 8 && (
              <span aria-hidden="true" className="hidden gap-0.5 sm:flex">
                {problems.map((id, index) => {
                  const st = statuses[id]?.status;
                  return (
                    <span
                      key={index}
                      className={cn(
                        "h-1.5 w-3 rounded-sm bg-foreground/10",
                        st === "solved" && "bg-emerald-500",
                        st === "attempted" && "bg-amber-400",
                        st === "judging" && "bg-sky-400",
                      )}
                    />
                  );
                })}
              </span>
            )}
            <span>
              {solvedCount}/{problems.length} đạt
              {attemptedCount > 0 ? ` · ${attemptedCount} đang làm` : ""}
            </span>
          </span>
        ) : (
          pdfCount > 0 && (
            <span className="text-xs tabular-nums text-muted-foreground">{pdfCount} đề PDF</span>
          )
        )}

        {source && pack.type === "problem_set" && (
          <Link
            to={paperPath(pack, `year-${year}`)}
            className="ml-auto inline-flex h-8 shrink-0 items-center gap-1 rounded-md px-2 text-xs font-medium text-muted-foreground transition hover:bg-muted hover:text-primary"
            aria-label={`Đọc đề gốc ${year}`}
          >
            Đọc đề gốc <ChevronRight size={14} />
          </Link>
        )}
        {source && pack.type !== "problem_set" && (
          <a
            href={source}
            target="_blank"
            rel="noreferrer"
            className="ml-auto inline-flex h-8 shrink-0 items-center gap-1 text-xs font-medium text-muted-foreground hover:text-primary"
          >
            Nguồn <ArrowUpRight size={14} />
          </a>
        )}
      </div>
      {open && paperGroups ? (
        <div className="divide-y divide-border">
          {paperGroups.groups.map(({ paper, items }) => {
            const pSolved = items.filter((i) => i.problem && statuses[i.problem.id]?.status === "solved").length;
            const pTotal = items.filter((i) => Boolean(i.problem)).length;
            const pKey = `${pack.slug || pack.id}:${paper.id}`;
            const pOpened = openedPapers.has(pKey);
            return (
              <div key={paper.id}>
                <div className="flex min-h-10 items-center gap-2.5 bg-muted/20 px-3.5 py-1.5 sm:px-4">
                  <FileText className="size-3.5 shrink-0 text-muted-foreground" />
                  <span className="min-w-0 flex-1 truncate text-xs font-semibold text-foreground sm:text-[13px]" title={paper.title}>
                    {paper.title}
                  </span>
                  {pTotal > 0 ? (
                    <span
                      className={cn(
                        "rounded-full border px-2 py-0.5 text-[10px] font-medium tabular-nums",
                        pSolved === pTotal
                          ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                          : pSolved > 0
                            ? "border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-300"
                            : "border-border bg-background text-muted-foreground",
                      )}
                    >
                      {pSolved}/{pTotal} đạt
                    </span>
                  ) : pOpened ? (
                    <span className="inline-flex items-center gap-1 rounded-full border border-sky-500/25 bg-sky-500/10 px-2 py-0.5 text-[10px] font-medium text-sky-700 dark:text-sky-300">
                      <Eye size={10} /> Đã xem
                    </span>
                  ) : (
                    <span className="text-[11px] text-muted-foreground">{paper.description || "PDF"}</span>
                  )}
                  {pack.type === "problem_set" && paper.source && (
                    <Link
                      to={paperPath(pack, paper.id)}
                      className="inline-flex h-7 shrink-0 items-center gap-0.5 rounded-md px-2 text-xs font-medium text-muted-foreground transition hover:bg-muted hover:text-primary"
                    >
                      Mở đề <ChevronRight size={13} />
                    </Link>
                  )}
                </div>
                {items.length > 0 && (
                  <ul className="divide-y divide-border/70">
                    {items.map((item) => (
                      <ResourceRow
                        key={item.id}
                        item={item}
                        pack={pack}
                        statuses={statuses}
                        openedPapers={openedPapers}
                        isStaff={isStaff}
                      />
                    ))}
                  </ul>
                )}
              </div>
            );
          })}
          {paperGroups.standalone.length > 0 && (
            <ul className="divide-y divide-border/80">
              {paperGroups.standalone.map((item) => (
                <ResourceRow
                  key={item.id}
                  item={item}
                  pack={pack}
                  statuses={statuses}
                  openedPapers={openedPapers}
                  isStaff={isStaff}
                />
              ))}
            </ul>
          )}
        </div>
      ) : open && (
        <ul className="divide-y divide-border/80">
          {ordered.map((item) => (
            <ResourceRow
              key={item.id}
              item={item}
              pack={pack}
              statuses={statuses}
              openedPapers={openedPapers}
              isStaff={isStaff}
            />
          ))}
        </ul>
      )}
    </section>
  );
}

export function CollectionContents({
  pack,
  entries,
  showTitle,
  statuses,
  openedPapers,
  isStaff,
  forceExpandAll = false,
}: {
  pack: Pack;
  entries: Entry[];
  showTitle: boolean;
  statuses: ProblemStatusMap;
  openedPapers: Set<string>;
  isStaff: boolean;
  forceExpandAll?: boolean;
}) {
  const groups = useMemo(() => {
    const map = new Map<string, Entry[]>();
    for (const entry of entries) {
      const rows = map.get(entry.year) ?? [];
      rows.push(entry);
      map.set(entry.year, rows);
    }
    return map;
  }, [entries]);

  const yearKeys = useMemo(
    () => [...pack.years, ""].filter((y) => groups.has(y)),
    [pack.years, groups],
  );
  const collapsible = !forceExpandAll && !showTitle && yearKeys.length > 4;
  const [openYears, setOpenYears] = usePersistedState<Record<string, boolean>>(
    `materials-years:${pack.id}`,
    {},
  );
  const isYearOpen = (year: string, index: number) => {
    if (!collapsible) return true;
    if (year in openYears) return openYears[year];
    return index < 3; // newest 3 years open by default when > 4 years
  };

  const category = CATEGORY_MAP[pack.category];

  return (
    <section className="space-y-3">
      {showTitle && (
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-base font-semibold">
            <Link
              to={`/materials/${encodeURIComponent(pack.slug || pack.id)}`}
              className="inline-flex items-center gap-1 hover:text-primary"
            >
              {pack.title} <ChevronRight size={16} />
            </Link>
          </h2>
          <span
            className={cn(
              "inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-medium",
              category.badgeClass,
            )}
          >
            {category.shortLabel}
          </span>
        </div>
      )}
      {pack.type !== "problem_set" && pack.description && (
        <p className="text-sm text-muted-foreground">{pack.description}</p>
      )}
      {yearKeys.length > 0 ? (
        <div className="space-y-3">
          {yearKeys.map((year, idx) => {
            const rows = groups.get(year)!;
            return (
              <YearGroup
                key={year || "__none"}
                year={year}
                pack={pack}
                entries={rows}
                statuses={statuses}
                openedPapers={openedPapers}
                isStaff={isStaff}
                collapsible={collapsible}
                open={isYearOpen(year, idx)}
                onToggle={() =>
                  setOpenYears((prev) => ({
                    ...prev,
                    [year]: !isYearOpen(year, idx),
                  }))
                }
              />
            );
          })}
        </div>
      ) : (
        <ul className="divide-y divide-border overflow-hidden rounded-xl border bg-card shadow-sm">
          {entries.map((item) => (
            <ResourceRow
              key={item.id}
              item={item}
              pack={pack}
              statuses={statuses}
              openedPapers={openedPapers}
              isStaff={isStaff}
            />
          ))}
        </ul>
      )}
    </section>
  );
}

export function MaterialFiles({ files }: { files: LibraryFile[] }) {
  return (
    <section className="space-y-2.5">
      <h2 className="text-base font-semibold">Tài liệu lẻ</h2>
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,300px),1fr))] gap-3">
        {files.map((file) => {
          const Icon = icons[file.type] ?? FileText;
          return (
            <li
              key={file.id}
              className="relative flex items-start gap-3 rounded-xl border bg-card p-3.5 shadow-sm transition hover:border-primary/40"
            >
              <Icon className="mt-0.5 size-5 shrink-0 text-primary" />
              <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                {file.url ? (
                  <a
                    href={file.url}
                    target="_blank"
                    rel="noreferrer"
                    className="font-medium hover:text-primary after:absolute after:inset-0"
                  >
                    {file.title}
                  </a>
                ) : (
                  <p className="font-medium">{file.title}</p>
                )}
                {file.description && (
                  <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">
                    {file.description}
                  </p>
                )}
              </div>
              {file.url && <ArrowUpRight className="size-4 shrink-0 text-muted-foreground" />}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
