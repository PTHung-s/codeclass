import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "react-router-dom";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Code,
  Compass,
  Edit,
  Loader2,
  PackagePlus,
  PanelLeft,
  Plus,
  Search,
  Shuffle,
  Trash2,
  Users,
  X,
} from "lucide-react";
import { useAuthContext } from "../../contexts/AuthContext";
import { TopbarActions, TopbarMeta } from "../../contexts/TopbarSlotContext";
import { isStaff } from "../../lib/roles";
import api from "../../lib/api";
import { cn } from "../../lib/utils";
import ProblemPackImportDialog from "../../components/ui/ProblemPackImportDialog";
import { ProblemStatusPill } from "../materials/MaterialDetail";
import { searchText } from "../materials/materialLibrary";
import { useConfirmContext } from "../../hooks/useConfirm";
import { usePersistedState } from "../../hooks/usePersistedState";
import { EMPTY_STATUS_MAP, useProblemStatuses } from "../../hooks/useProblemStatuses";
import { SkeletonTable } from "../../components/ui/skeletons";
import { EmptyState, ErrorState } from "../../components/ui/StateViews";
import { Button } from "../../components/ui/button";
import { CompactSelect } from "../../components/ui/compact-select";
import { Input } from "../../components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "../../components/ui/table";

interface TagCount {
  tag: string;
  label?: string;
  count: number;
}

interface GlobalTagsSummary {
  total: number;
  difficulties: { easy: number; medium: number; hard: number };
  tiers: TagCount[];
  sources?: { roadmap: number; materials: number; standalone: number };
  tags: TagCount[];
}

interface ProblemTagItem {
  tag: string;
  label?: string;
}

interface ProblemListItem {
  id: string;
  title: string;
  shortDescription?: string | null;
  difficulty: "easy" | "medium" | "hard" | string;
  estimatedTime?: number | null;
  status: string;
  timeLimitMs?: number | null;
  checkerType?: string | null;
  tier?: number | null;
  testCount?: number;
  subtaskCount?: number;
  solvedCount?: number;
  materialCollection?: { slug: string; title: string } | null;
  tags?: ProblemTagItem[];
}

type SolvedFilter = "all" | "unsolved" | "attempted" | "solved";
type SourceFilter = "" | "roadmap" | "materials" | "standalone";

const PAGE_SIZE = 40;
const MAX_TAGS_DESKTOP = 2;
const MAX_TAGS_MOBILE = 3;

const DIFFICULTY_META: Record<
  string,
  { label: string; short: string; text: string; dot: string; active: string }
> = {
  easy: {
    label: "Dễ",
    short: "Dễ",
    text: "text-emerald-700 dark:text-emerald-400",
    dot: "bg-emerald-500",
    active: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
  },
  medium: {
    label: "Trung bình",
    short: "TB",
    text: "text-amber-700 dark:text-amber-300",
    dot: "bg-amber-500",
    active: "bg-amber-500/15 text-amber-800 dark:text-amber-300",
  },
  hard: {
    label: "Khó",
    short: "Khó",
    text: "text-rose-700 dark:text-rose-400",
    dot: "bg-rose-500",
    active: "bg-rose-500/15 text-rose-700 dark:text-rose-300",
  },
};

function normalizeTagKey(raw: string): string {
  return raw.normalize("NFC").trim().replace(/\s+/g, " ").toLocaleLowerCase("vi");
}

function formatLimitSec(ms?: number | null): string {
  const sec = (ms || 2000) / 1000;
  return Number.isInteger(sec) ? `${sec}s` : `${sec.toFixed(1)}s`;
}

function isBoilerplatePreview(text?: string | null, title?: string): boolean {
  if (!text) return true;
  const clean = text.trim();
  if (!clean) return true;
  if (title && normalizeTagKey(clean) === normalizeTagKey(title)) return true;
  if (/^bài luyện tập chọn lọc cho lộ trình/i.test(clean)) return true;
  if (/^bài tập (luyện tập|thực hành)\b/i.test(clean) && clean.length < 65) return true;
  return false;
}

function buildPageRange(current: number, total: number): (number | "ellipsis")[] {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  const pages: (number | "ellipsis")[] = [1];
  const start = Math.max(2, current - 1);
  const end = Math.min(total - 1, current + 1);
  if (start > 2) pages.push("ellipsis");
  for (let i = start; i <= end; i++) pages.push(i);
  if (end < total - 1) pages.push("ellipsis");
  pages.push(total);
  return pages;
}

const TIER_BADGE_CLS: Record<number, string> = {
  1: "border-emerald-500/25 bg-emerald-500/10 text-emerald-700 hover:bg-emerald-500/15 dark:text-emerald-300",
  2: "border-sky-500/25 bg-sky-500/10 text-sky-700 hover:bg-sky-500/15 dark:text-sky-300",
  3: "border-violet-500/25 bg-violet-500/10 text-violet-700 hover:bg-violet-500/15 dark:text-violet-300",
  4: "border-amber-500/30 bg-amber-500/10 text-amber-800 hover:bg-amber-500/15 dark:text-amber-300",
};

export default function ProblemList() {
  const { user } = useAuthContext();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const isTeacher = isStaff(user?.role);
  const confirm = useConfirmContext();

  const [search, setSearch] = usePersistedState("problems:search", "");
  const [debouncedSearch, setDebouncedSearch] = useState(() => search.trim());
  const [selectedDifficulties, setSelectedDifficulties] = usePersistedState<string[]>(
    "problems:difficulties",
    [],
  );
  const [selectedTags, setSelectedTags] = usePersistedState<string[]>("problems:tags", []);
  const [selectedTier, setSelectedTier] = usePersistedState<string>("problems:tier", "");
  const [selectedSource, setSelectedSource] = usePersistedState<SourceFilter>("problems:source", "");
  const [statusFilter, setStatusFilter] = usePersistedState<string>("problems:status", "");
  const [sidebarOpen, setSidebarOpen] = usePersistedState("problems:sidebarOpen", true);
  const [sortBy, setSortBy] = usePersistedState<string>(
    "problems:sortBy",
    isTeacher ? "default" : "difficulty",
  );
  const [solvedFilter, setSolvedFilter] = usePersistedState<SolvedFilter>("problems:solvedFilter", "all");
  const [page, setPage] = usePersistedState("problems:page", 1);

  const [tagSearch, setTagSearch] = useState("");
  const [mobileTagsOpen, setMobileTagsOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [pickingRandom, setPickingRandom] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search.trim()), 260);
    return () => clearTimeout(t);
  }, [search]);

  const normalizedSelectedTags = useMemo(
    () => Array.from(new Set(selectedTags.map(normalizeTagKey).filter(Boolean))),
    [selectedTags],
  );

  const { data: tagsSummary } = useQuery<GlobalTagsSummary>({
    queryKey: ["problemTags", statusFilter, isTeacher],
    queryFn: () =>
      api
        .get("/problems/tags", {
          params: isTeacher && statusFilter ? { status: statusFilter } : undefined,
        })
        .then((r) => r.data),
    staleTime: 60_000,
  });

  const listParams = useMemo(
    () => ({
      search: debouncedSearch || undefined,
      difficulties: selectedDifficulties.length ? selectedDifficulties.join(",") : undefined,
      tags: normalizedSelectedTags.length ? normalizedSelectedTags.join(",") : undefined,
      tier: selectedTier || undefined,
      source: selectedSource || undefined,
      solved: solvedFilter !== "all" ? solvedFilter : undefined,
      sort: sortBy !== "default" ? sortBy : undefined,
      status: isTeacher && statusFilter ? statusFilter : undefined,
    }),
    [
      debouncedSearch,
      selectedDifficulties,
      normalizedSelectedTags,
      selectedTier,
      selectedSource,
      solvedFilter,
      sortBy,
      isTeacher,
      statusFilter,
    ],
  );

  const {
    data: problemsResponse,
    isLoading,
    isFetching,
    isError,
    refetch,
  } = useQuery({
    queryKey: ["problems", listParams, page, isTeacher],
    queryFn: () =>
      api
        .get("/problems", { params: { ...listParams, page, limit: PAGE_SIZE } })
        .then((r) => r.data),
    placeholderData: (prev) => prev,
  });

  const statusQuery = useProblemStatuses();
  const statuses = statusQuery.data ?? EMPTY_STATUS_MAP;

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api.delete(`/problems/${id}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["problems"] });
      qc.invalidateQueries({ queryKey: ["problemTags"] });
    },
  });

  const problems = useMemo<ProblemListItem[]>(() => {
    if (Array.isArray(problemsResponse)) return problemsResponse;
    if (Array.isArray(problemsResponse?.problems)) return problemsResponse.problems;
    return [];
  }, [problemsResponse]);

  const tagCounts = tagsSummary?.tags ?? [];
  const tierCounts = tagsSummary?.tiers ?? [];
  const sourceCounts = tagsSummary?.sources;

  const tagLabelMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const t of tagCounts) {
      map.set(normalizeTagKey(t.tag), t.label || t.tag);
    }
    return map;
  }, [tagCounts]);

  const filteredTags = useMemo(() => {
    const q = searchText(tagSearch);
    if (!q) return tagCounts;
    return tagCounts.filter((t) => searchText(t.label || t.tag).includes(q));
  }, [tagCounts, tagSearch]);

  const solvedTotal = useMemo(
    () => Object.values(statuses).filter((s) => s.status === "solved").length,
    [statuses],
  );

  const totalProblems =
    typeof problemsResponse?.total === "number" ? problemsResponse.total : problems.length;
  const totalPages =
    typeof problemsResponse?.totalPages === "number"
      ? Math.max(1, problemsResponse.totalPages)
      : Math.max(1, Math.ceil(totalProblems / PAGE_SIZE));
  const bankTotal = tagsSummary?.total ?? totalProblems;

  const pageNumbers = useMemo(() => buildPageRange(page, totalPages), [page, totalPages]);

  const hasAnyFilter =
    normalizedSelectedTags.length > 0 ||
    selectedDifficulties.length > 0 ||
    Boolean(selectedTier) ||
    Boolean(selectedSource) ||
    solvedFilter !== "all" ||
    (isTeacher && Boolean(statusFilter)) ||
    Boolean(debouncedSearch);

  const clearAllFilters = () => {
    setSearch("");
    setDebouncedSearch("");
    setSelectedTags([]);
    setSelectedDifficulties([]);
    setSelectedTier("");
    setSelectedSource("");
    setSolvedFilter("all");
    setStatusFilter("");
    setPage(1);
  };

  const toggleTag = (rawTag: string) => {
    const key = normalizeTagKey(rawTag);
    if (!key) return;
    setPage(1);
    setSelectedTags((prev) => {
      const set = new Set(prev.map(normalizeTagKey).filter(Boolean));
      if (set.has(key)) set.delete(key);
      else set.add(key);
      return Array.from(set);
    });
  };

  const toggleDifficulty = (value: string) => {
    setPage(1);
    setSelectedDifficulties((prev) =>
      prev.includes(value) ? prev.filter((v) => v !== value) : [...prev, value],
    );
  };

  const scopeValue = selectedTier ? `tier:${selectedTier}` : selectedSource ? `src:${selectedSource}` : "";
  const handleScopeChange = (val: string) => {
    setPage(1);
    if (val.startsWith("tier:")) {
      setSelectedTier(val.slice(5));
      setSelectedSource("");
    } else if (val.startsWith("src:")) {
      setSelectedTier("");
      setSelectedSource(val.slice(4) as SourceFilter);
    } else {
      setSelectedTier("");
      setSelectedSource("");
    }
  };

  const toggleSortColumn = (col: "title" | "difficulty") => {
    setPage(1);
    if (col === "title") {
      setSortBy((prev) => (prev === "title_asc" ? "title_desc" : "title_asc"));
    } else {
      setSortBy((prev) => (prev === "difficulty" ? "difficulty_desc" : "difficulty"));
    }
  };

  const handlePickRandom = async () => {
    if (pickingRandom || totalProblems === 0) return;
    setPickingRandom(true);
    try {
      const { data } = await api.get<{ id: string }>("/problems/random", { params: listParams });
      if (data?.id) navigate(`/problems/${data.id}`);
    } catch {
      // ignore if no matching problem
    } finally {
      setPickingRandom(false);
    }
  };

  const handleDelete = async (p: ProblemListItem) => {
    const ok = await confirm({
      title: "Xóa đề bài",
      message: `Xóa "${p.title}"? Thao tác này không thể hoàn tác.`,
      variant: "danger",
    });
    if (ok) deleteMutation.mutate(p.id);
  };

  const rangeStart = totalProblems === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const rangeEnd = Math.min(page * PAGE_SIZE, totalProblems);

  const scopeLabel = selectedTier
    ? selectedTier.replace(/^t/, "T")
    : selectedSource === "roadmap"
      ? "Lộ trình CP"
      : selectedSource === "materials"
        ? "Kho đề thi"
        : selectedSource === "standalone"
          ? "Bài tự luyện"
          : "";

  const renderTagList = (compactMobile = false) => (
    <div className="space-y-1.5">
      <div className="relative">
        <Search className="pointer-events-none absolute left-2 top-1/2 size-3 -translate-y-1/2 text-muted-foreground" />
        <input
          type="text"
          value={tagSearch}
          onChange={(e) => setTagSearch(e.target.value)}
          placeholder="Lọc chủ đề..."
          aria-label="Lọc chủ đề"
          className="h-7 w-full rounded-md border border-input bg-background pl-7 pr-6 text-xs outline-none placeholder:text-muted-foreground/80 focus:border-primary/50"
        />
        {tagSearch && (
          <button
            type="button"
            onClick={() => setTagSearch("")}
            aria-label="Xóa từ khóa chủ đề"
            className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:text-foreground"
          >
            <X className="size-3" />
          </button>
        )}
      </div>

      <div
        className={cn(
          "scrollbar-thin overflow-y-auto pr-0.5",
          compactMobile
            ? "flex max-h-40 flex-wrap gap-1"
            : "max-h-[calc(100dvh-13.5rem)] space-y-0.5",
        )}
      >
        {!tagSearch && (
          <button
            type="button"
            onClick={() => {
              setPage(1);
              setSelectedTags([]);
            }}
            className={cn(
              compactMobile
                ? "inline-flex items-center gap-1 rounded-md border px-2 py-1 text-xs"
                : "flex w-full items-center justify-between rounded-md px-2 py-1.5 text-left text-xs",
              "transition-colors",
              normalizedSelectedTags.length === 0
                ? compactMobile
                  ? "border-primary/40 bg-primary/10 font-semibold text-primary"
                  : "bg-primary/10 font-semibold text-primary"
                : compactMobile
                  ? "border-border bg-background text-muted-foreground hover:text-foreground"
                  : "text-muted-foreground hover:bg-muted/70 hover:text-foreground",
            )}
          >
            <span>Tất cả</span>
            <span className="text-[11px] tabular-nums opacity-75">{bankTotal}</span>
          </button>
        )}

        {filteredTags.length === 0 ? (
          <p className="px-2 py-3 text-center text-xs text-muted-foreground">Không khớp chủ đề nào</p>
        ) : (
          filteredTags.map(({ tag, label, count }) => {
            const key = normalizeTagKey(tag);
            const active = normalizedSelectedTags.includes(key);
            const display = label || tag;
            return (
              <button
                key={key}
                type="button"
                onClick={() => toggleTag(key)}
                className={cn(
                  compactMobile
                    ? "inline-flex items-center gap-1 rounded-md border px-2 py-1 text-xs"
                    : "flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-xs",
                  "transition-colors",
                  active
                    ? compactMobile
                      ? "border-primary/40 bg-primary/10 font-semibold text-primary"
                      : "bg-primary/10 font-semibold text-primary"
                    : compactMobile
                      ? "border-border bg-background text-muted-foreground hover:text-foreground"
                      : "text-muted-foreground hover:bg-muted/70 hover:text-foreground",
                )}
              >
                <span className="flex min-w-0 items-center gap-1.5 truncate">
                  {active && !compactMobile && <Check className="size-3 shrink-0" />}
                  <span className="truncate">{display}</span>
                </span>
                <span className="shrink-0 text-[11px] tabular-nums opacity-70">{count}</span>
              </button>
            );
          })
        )}
      </div>
    </div>
  );

  return (
    <div className="mx-auto max-w-[1440px] space-y-3">
      {/* Compact stats right inside the sticky global Topbar */}
      <TopbarMeta>
        <span className="inline-flex items-center gap-1.5 tabular-nums whitespace-nowrap">
          <strong className="font-semibold text-foreground">{bankTotal}</strong> bài
          {tagsSummary?.difficulties && (
            <>
              <span className="opacity-40">·</span>
              <span className="text-emerald-700 dark:text-emerald-400">
                {tagsSummary.difficulties.easy} Dễ
              </span>
              <span className="text-amber-700 dark:text-amber-300">
                {tagsSummary.difficulties.medium} TB
              </span>
              <span className="text-rose-700 dark:text-rose-400">
                {tagsSummary.difficulties.hard} Khó
              </span>
            </>
          )}
          {!isTeacher && solvedTotal > 0 && bankTotal > 0 && (
            <>
              <span className="opacity-40">·</span>
              <span className="font-medium text-emerald-700 dark:text-emerald-400">
                {Math.min(solvedTotal, bankTotal)}/{bankTotal} đạt
              </span>
            </>
          )}
        </span>
      </TopbarMeta>

      {/* Primary actions right inside the sticky global Topbar (inline on mobile) */}
      <TopbarActions className="justify-between sm:justify-end">
        <Button
          size="sm"
          variant="outline"
          disabled={pickingRandom || totalProblems === 0}
          onClick={handlePickRandom}
          title="Chọn ngẫu nhiên 1 bài khớp bộ lọc"
          className="h-8 px-2.5 text-xs"
        >
          {pickingRandom ? (
            <Loader2 className="size-3.5 animate-spin" />
          ) : (
            <Shuffle className="size-3.5 text-muted-foreground" />
          )}
          <span className="hidden lg:inline">Ngẫu nhiên</span>
        </Button>
        <Button
          size="sm"
          variant="outline"
          onClick={() => navigate("/checklist")}
          className="h-8 px-2.5 text-xs"
        >
          <Compass className="size-3.5 text-primary" />
          <span>Lộ trình</span>
        </Button>
        {isTeacher && (
          <>
            <Button
              size="sm"
              variant="outline"
              onClick={() => setImportOpen(true)}
              title="Import kho đề CP"
              className="h-8 px-2.5 text-xs"
            >
              <PackagePlus className="size-3.5" />
              <span className="hidden xl:inline">Import kho đề</span>
              <span className="xl:hidden">Import</span>
            </Button>
            <Button
              size="sm"
              onClick={() => navigate("/problems/new")}
              className="h-8 px-2.5 text-xs"
            >
              <Plus className="size-3.5" />
              <span>Tạo đề</span>
            </Button>
          </>
        )}
      </TopbarActions>

      {isTeacher && (
        <ProblemPackImportDialog open={importOpen} onClose={() => setImportOpen(false)} />
      )}

      {/* Single-row disciplined filter toolbar */}
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant={sidebarOpen ? "secondary" : "outline"}
          size="sm"
          onClick={() => setSidebarOpen((v) => !v)}
          aria-pressed={sidebarOpen}
          className="hidden h-8 gap-1.5 px-2.5 text-xs md:inline-flex"
        >
          <PanelLeft className="size-3.5" />
          <span>Chủ đề</span>
          {normalizedSelectedTags.length > 0 && (
            <span className="rounded bg-primary/15 px-1 text-[10px] font-semibold tabular-nums text-primary">
              {normalizedSelectedTags.length}
            </span>
          )}
        </Button>

        <Button
          type="button"
          variant={mobileTagsOpen || normalizedSelectedTags.length > 0 ? "secondary" : "outline"}
          size="sm"
          onClick={() => setMobileTagsOpen((v) => !v)}
          className="h-8 gap-1.5 px-2.5 text-xs md:hidden"
        >
          <PanelLeft className="size-3.5" />
          <span>Chủ đề</span>
          {normalizedSelectedTags.length > 0 && (
            <span className="rounded bg-primary/15 px-1 text-[10px] font-semibold tabular-nums text-primary">
              {normalizedSelectedTags.length}
            </span>
          )}
        </Button>

        <div className="relative min-w-[180px] max-w-sm flex-1" role="search">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <label htmlFor="problem-search" className="sr-only">
            Tìm kiếm đề bài
          </label>
          <Input
            id="problem-search"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Tìm theo tên hoặc nội dung..."
            className="h-8 rounded-md bg-card pl-8 pr-7 text-xs"
          />
          {search && (
            <button
              type="button"
              aria-label="Xóa từ khóa"
              onClick={() => {
                setSearch("");
                setDebouncedSearch("");
                setPage(1);
              }}
              className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:text-foreground"
            >
              <X className="size-3.5" />
            </button>
          )}
        </div>

        {/* Difficulty segmented control */}
        <div
          className="inline-flex h-8 items-center rounded-md border border-input bg-card p-0.5 text-xs"
          role="group"
          aria-label="Lọc độ khó"
        >
          {(["easy", "medium", "hard"] as const).map((level) => {
            const meta = DIFFICULTY_META[level];
            const active = selectedDifficulties.includes(level);
            const count = tagsSummary?.difficulties?.[level];
            return (
              <button
                key={level}
                type="button"
                aria-pressed={active}
                title={typeof count === "number" ? `${meta.label} (${count} bài)` : meta.label}
                onClick={() => toggleDifficulty(level)}
                className={cn(
                  "inline-flex h-7 items-center gap-1.5 rounded-[5px] px-2 font-medium transition-colors",
                  active ? meta.active : "text-muted-foreground hover:bg-muted/60 hover:text-foreground",
                )}
              >
                <span className={cn("size-1.5 rounded-full", meta.dot)} />
                <span>{meta.short}</span>
              </button>
            );
          })}
        </div>

        {/* Unified Source & Tier dropdown */}
        <CompactSelect
          ariaLabel="Nguồn và tầng lộ trình"
          value={scopeValue}
          onChange={handleScopeChange}
          menuClassName="min-w-[190px]"
          options={[
            { value: "", label: "Nguồn" },
            { value: "src:roadmap", label: "Lộ trình CP", count: sourceCounts?.roadmap },
            ...tierCounts.map((t) => ({
              value: `tier:${t.tag}`,
              label: t.tag.replace(/^t/, "T"),
              count: t.count,
              indent: true,
            })),
            { value: "src:materials", label: "Kho đề thi", count: sourceCounts?.materials },
            { value: "src:standalone", label: "Bài tự luyện", count: sourceCounts?.standalone },
          ]}
        />

        {/* Personal solve progress dropdown */}
        <CompactSelect
          ariaLabel="Tiến độ làm bài"
          value={solvedFilter}
          active={solvedFilter !== "all"}
          onChange={(val) => {
            setPage(1);
            setSolvedFilter(val as SolvedFilter);
          }}
          options={[
            { value: "all", label: "Tiến độ" },
            { value: "unsolved", label: "Chưa làm" },
            { value: "attempted", label: "Đang làm" },
            { value: "solved", label: "Đã giải" },
          ]}
        />

        {/* Teacher publish-status dropdown */}
        {isTeacher && (
          <CompactSelect
            ariaLabel="Trạng thái xuất bản"
            value={statusFilter}
            onChange={(val) => {
              setPage(1);
              setStatusFilter(val);
            }}
            options={[
              { value: "", label: "Đang dùng" },
              { value: "published", label: "Đã xuất bản" },
              { value: "draft", label: "Bản nháp" },
              { value: "archived", label: "Đã lưu trữ" },
            ]}
          />
        )}

        {/* Sort dropdown */}
        <CompactSelect
          ariaLabel="Sắp xếp"
          value={sortBy}
          active={false}
          align="right"
          className="ml-auto"
          menuClassName="min-w-[170px]"
          onChange={(val) => {
            setPage(1);
            setSortBy(val);
          }}
          options={[
            { value: "default", label: "Mới nhất" },
            { value: "oldest", label: "Cũ nhất" },
            { value: "title_asc", label: "Tên A → Z" },
            { value: "title_desc", label: "Tên Z → A" },
            { value: "difficulty", label: "Dễ → Khó" },
            { value: "difficulty_desc", label: "Khó → Dễ" },
            { value: "time_asc", label: "Thời gian tăng" },
            { value: "time_desc", label: "Thời gian giảm" },
          ]}
        />
      </div>

      {/* Collapsible mobile tag picker */}
      {mobileTagsOpen && (
        <div className="rounded-lg border border-border bg-card p-2.5 md:hidden">
          {renderTagList(true)}
        </div>
      )}

      {/* Removable active filter chips strip */}
      {hasAnyFilter && (
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          {debouncedSearch && (
            <FilterChip
              label={`"${debouncedSearch}"`}
              onRemove={() => {
                setSearch("");
                setDebouncedSearch("");
                setPage(1);
              }}
            />
          )}
          {selectedDifficulties.map((d) => (
            <FilterChip
              key={`d:${d}`}
              label={DIFFICULTY_META[d]?.label ?? d}
              onRemove={() => toggleDifficulty(d)}
            />
          ))}
          {scopeLabel && (
            <FilterChip label={scopeLabel} onRemove={() => handleScopeChange("")} />
          )}
          {solvedFilter !== "all" && (
            <FilterChip
              label={
                solvedFilter === "solved"
                  ? "Đã giải"
                  : solvedFilter === "attempted"
                    ? "Đang làm"
                    : "Chưa làm"
              }
              onRemove={() => {
                setSolvedFilter("all");
                setPage(1);
              }}
            />
          )}
          {isTeacher && statusFilter && (
            <FilterChip
              label={
                statusFilter === "published"
                  ? "Đã xuất bản"
                  : statusFilter === "draft"
                    ? "Bản nháp"
                    : "Đã lưu trữ"
              }
              onRemove={() => {
                setStatusFilter("");
                setPage(1);
              }}
            />
          )}
          {normalizedSelectedTags.map((key) => (
            <FilterChip
              key={`t:${key}`}
              label={tagLabelMap.get(key) || key}
              onRemove={() => toggleTag(key)}
            />
          ))}
          <button
            type="button"
            onClick={clearAllFilters}
            className="ml-1 text-xs font-medium text-primary hover:underline"
          >
            Xóa tất cả
          </button>
          <span className="ml-auto text-xs tabular-nums text-muted-foreground">
            <strong className="font-semibold text-foreground">{totalProblems}</strong> / {bankTotal} đề
          </span>
        </div>
      )}

      <div className="flex items-start gap-3.5">
        {/* Desktop sticky topic sidebar */}
        {sidebarOpen && (
          <aside
            aria-label="Lọc theo chủ đề"
            className="sticky top-0 hidden w-52 shrink-0 rounded-lg border border-border bg-card p-2.5 md:block"
          >
            <div className="mb-2 flex items-center justify-between px-0.5">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Chủ đề
              </span>
              {normalizedSelectedTags.length > 0 ? (
                <button
                  type="button"
                  onClick={() => {
                    setPage(1);
                    setSelectedTags([]);
                  }}
                  className="text-[11px] font-medium text-primary hover:underline"
                >
                  Đặt lại ({normalizedSelectedTags.length})
                </button>
              ) : (
                <span className="text-[11px] tabular-nums text-muted-foreground/70">
                  {tagCounts.length}
                </span>
              )}
            </div>
            {renderTagList(false)}
          </aside>
        )}

        {/* Main problem table */}
        <div className="min-w-0 flex-1">
          {isLoading && !problems.length ? (
            <SkeletonTable rows={10} cols={5} />
          ) : isError ? (
            <ErrorState title="Không tải được danh sách đề bài" onRetry={() => void refetch()} />
          ) : !problems.length ? (
            <EmptyState
              icon={<Code className="size-5" />}
              title="Không tìm thấy đề bài phù hợp"
              text="Thử nới lỏng bộ lọc hoặc đổi từ khóa tìm kiếm."
              action={
                hasAnyFilter ? (
                  <Button variant="outline" size="sm" onClick={clearAllFilters}>
                    <X className="size-3.5" /> Xóa bộ lọc
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <div className="overflow-hidden rounded-lg border border-border bg-card">
              {/* Mobile compact list */}
              <ul className="divide-y divide-border md:hidden">
                {problems.map((p) => {
                  const pStatus = statuses[p.id];
                  const isSolved = pStatus?.status === "solved";
                  const isJudging = pStatus?.status === "judging";
                  const isAttempted = pStatus?.status === "attempted";
                  const diff = DIFFICULTY_META[p.difficulty] ?? DIFFICULTY_META.medium;
                  const tags = p.tags ?? [];
                  return (
                    <li key={p.id} className="px-3 py-2.5">
                      <div className="flex items-start gap-2.5">
                        <StatusIcon
                          isSolved={isSolved}
                          isJudging={isJudging}
                          isAttempted={isAttempted}
                          className="mt-0.5"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <Link
                              to={`/problems/${p.id}`}
                              className="truncate text-sm font-medium text-foreground hover:text-primary"
                            >
                              {p.title}
                            </Link>
                            {p.tier ? (
                              <span
                                className={cn(
                                  "shrink-0 rounded border px-1 py-0 text-[10px] font-semibold tabular-nums",
                                  TIER_BADGE_CLS[p.tier] ?? TIER_BADGE_CLS[2],
                                )}
                              >
                                T{p.tier}
                              </span>
                            ) : null}
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-muted-foreground">
                            <span className={cn("inline-flex items-center gap-1 font-medium", diff.text)}>
                              <span className={cn("size-1.5 rounded-full", diff.dot)} />
                              {diff.short}
                            </span>
                            {pStatus && !isSolved && <ProblemStatusPill status={pStatus} compact />}
                            {typeof p.testCount === "number" && p.testCount > 0 && (
                              <span className="tabular-nums">{p.testCount} test</span>
                            )}
                            <span className="tabular-nums">{formatLimitSec(p.timeLimitMs)}</span>
                            {tags.slice(0, MAX_TAGS_MOBILE).map((t) => (
                              <button
                                key={t.tag}
                                type="button"
                                onClick={() => toggleTag(t.tag)}
                                className="rounded bg-muted px-1.5 py-0 text-[10px] font-medium text-muted-foreground hover:text-foreground"
                              >
                                {t.label || t.tag}
                              </button>
                            ))}
                          </div>
                        </div>
                        {isTeacher && (
                          <div className="flex shrink-0 gap-0.5">
                            <Button
                              variant="ghost"
                              size="icon-xs"
                              onClick={() => navigate(`/problems/${p.id}/edit`)}
                              aria-label={`Sửa ${p.title}`}
                            >
                              <Edit className="size-3.5" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon-xs"
                              onClick={() => void handleDelete(p)}
                              aria-label={`Xóa ${p.title}`}
                              className="hover:text-destructive"
                            >
                              <Trash2 className="size-3.5" />
                            </Button>
                          </div>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>

              {/* Desktop dense OJ table */}
              <div className="hidden overflow-x-auto md:block">
                <Table className="table-fixed">
                  <TableHeader>
                    <TableRow className="bg-muted/35 hover:bg-muted/35">
                      <TableHead className="w-11 px-2 text-center text-[11px] font-semibold">
                        #
                      </TableHead>
                      <TableHead className="px-3 text-[11px] font-semibold">
                        <button
                          type="button"
                          onClick={() => toggleSortColumn("title")}
                          className="inline-flex items-center gap-1 uppercase tracking-wide transition-colors hover:text-foreground"
                        >
                          <span>Tiêu đề</span>
                          <SortIcon active={sortBy === "title_asc" || sortBy === "title_desc"} desc={sortBy === "title_desc"} />
                        </button>
                      </TableHead>
                      <TableHead className="w-[26%] px-3 text-[11px] font-semibold">Chủ đề</TableHead>
                      <TableHead className="w-28 px-3 text-[11px] font-semibold">
                        <button
                          type="button"
                          onClick={() => toggleSortColumn("difficulty")}
                          className="inline-flex items-center gap-1 uppercase tracking-wide transition-colors hover:text-foreground"
                        >
                          <span>Độ khó</span>
                          <SortIcon active={sortBy === "difficulty" || sortBy === "difficulty_desc"} desc={sortBy === "difficulty_desc"} />
                        </button>
                      </TableHead>
                      <TableHead className="hidden w-16 px-3 text-right text-[11px] font-semibold lg:table-cell">
                        Test
                      </TableHead>
                      <TableHead className="hidden w-16 px-3 text-right text-[11px] font-semibold lg:table-cell">
                        <span className="inline-flex items-center justify-end gap-1" title="Số học sinh đã giải">
                          <Users className="size-3" />
                          <span>Đạt</span>
                        </span>
                      </TableHead>
                      <TableHead className="hidden w-20 px-3 text-right text-[11px] font-semibold xl:table-cell">
                        Giới hạn
                      </TableHead>
                      {isTeacher && <TableHead className="w-14 px-2" />}
                    </TableRow>
                  </TableHeader>
                  <TableBody className={cn(isFetching && "opacity-60 transition-opacity")}>
                    {problems.map((p, idx) => {
                      const rowNum = (page - 1) * PAGE_SIZE + idx + 1;
                      const pStatus = statuses[p.id];
                      const isSolved = pStatus?.status === "solved";
                      const isJudging = pStatus?.status === "judging";
                      const isAttempted = pStatus?.status === "attempted";
                      const diff = DIFFICULTY_META[p.difficulty] ?? DIFFICULTY_META.medium;
                      const tags = p.tags ?? [];
                      const extraTags = tags.slice(MAX_TAGS_DESKTOP);
                      const hasGoodPreview = !isBoilerplatePreview(p.shortDescription, p.title);
                      const showInlinePreview = Boolean(debouncedSearch && hasGoodPreview);

                      return (
                        <TableRow
                          key={p.id}
                          className="group h-10 cursor-pointer border-border/70 transition-colors hover:bg-primary/[0.035]"
                          onClick={(e) => {
                            if ((e.target as HTMLElement).closest("a, button")) return;
                            navigate(`/problems/${p.id}`);
                          }}
                        >
                          <TableCell className="px-2 py-2 text-center">
                            <div className="flex justify-center">
                              <StatusIcon
                                isSolved={isSolved}
                                isJudging={isJudging}
                                isAttempted={isAttempted}
                                fallbackNumber={rowNum}
                              />
                            </div>
                          </TableCell>
                          <TableCell className="px-3 py-2">
                            <div className="flex min-w-0 items-center gap-1.5">
                              <Link
                                to={`/problems/${p.id}`}
                                title={hasGoodPreview ? `${p.title} — ${p.shortDescription}` : p.title}
                                className="truncate text-[13px] font-medium text-foreground transition-colors group-hover:text-primary"
                              >
                                {p.title}
                              </Link>
                              {p.tier ? (
                                <button
                                  type="button"
                                  onClick={() => handleScopeChange(`tier:tầng ${p.tier}`)}
                                  title={`Lộ trình CP · Tầng ${p.tier}`}
                                  className={cn(
                                    "shrink-0 rounded border px-1 py-0 text-[10px] font-semibold tabular-nums transition-colors",
                                    TIER_BADGE_CLS[p.tier] ?? TIER_BADGE_CLS[2],
                                  )}
                                >
                                  T{p.tier}
                                </button>
                              ) : null}
                              {pStatus && !isSolved && <ProblemStatusPill status={pStatus} compact />}
                              {isTeacher && p.status !== "published" && (
                                <span className="shrink-0 rounded bg-amber-500/15 px-1.5 py-0 text-[10px] font-medium text-amber-700 dark:text-amber-300">
                                  {p.status === "draft" ? "Nháp" : "Lưu trữ"}
                                </span>
                              )}
                            </div>
                            {showInlinePreview && (
                              <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
                                {p.shortDescription}
                              </p>
                            )}
                          </TableCell>
                          <TableCell className="px-3 py-2">
                            <div className="flex min-w-0 flex-nowrap items-center gap-1 overflow-hidden">
                              {tags.slice(0, MAX_TAGS_DESKTOP).map((t) => {
                                const key = normalizeTagKey(t.tag);
                                const active = normalizedSelectedTags.includes(key);
                                return (
                                  <button
                                    key={key}
                                    type="button"
                                    title={t.label || t.tag}
                                    onClick={() => toggleTag(key)}
                                    className={cn(
                                      "min-w-0 truncate rounded px-1.5 py-0.5 text-[11px] font-medium whitespace-nowrap transition-colors",
                                      active
                                        ? "bg-primary/15 text-primary"
                                        : "bg-muted/80 text-muted-foreground hover:bg-muted hover:text-foreground",
                                    )}
                                  >
                                    {t.label || t.tag}
                                  </button>
                                );
                              })}
                              {extraTags.length > 0 && (
                                <span
                                  className="shrink-0 px-0.5 text-[11px] tabular-nums text-muted-foreground"
                                  title={extraTags.map((t) => t.label || t.tag).join(", ")}
                                >
                                  +{extraTags.length}
                                </span>
                              )}
                            </div>
                          </TableCell>
                          <TableCell className="px-3 py-2 whitespace-nowrap">
                            <span className={cn("inline-flex items-center gap-1.5 text-xs font-medium", diff.text)}>
                              <span className={cn("size-1.5 rounded-full", diff.dot)} />
                              <span>{diff.label}</span>
                            </span>
                          </TableCell>
                          <TableCell className="hidden px-3 py-2 text-right text-xs tabular-nums text-muted-foreground lg:table-cell">
                            {typeof p.testCount === "number" ? (
                              p.testCount > 0 ? (
                                <span title={`${p.testCount} test${p.subtaskCount ? ` · ${p.subtaskCount} subtask` : ""}`}>
                                  {p.testCount}
                                </span>
                              ) : isTeacher ? (
                                <span className="font-medium text-amber-600 dark:text-amber-400" title="Chưa có test">
                                  0
                                </span>
                              ) : (
                                "—"
                              )
                            ) : (
                              "—"
                            )}
                          </TableCell>
                          <TableCell className="hidden px-3 py-2 text-right text-xs tabular-nums text-muted-foreground lg:table-cell">
                            {p.solvedCount && p.solvedCount > 0 ? p.solvedCount : "—"}
                          </TableCell>
                          <TableCell className="hidden px-3 py-2 text-right text-xs tabular-nums text-muted-foreground xl:table-cell">
                            <span>{formatLimitSec(p.timeLimitMs)}</span>
                            {p.estimatedTime ? <span className="opacity-65"> · {p.estimatedTime}p</span> : null}
                          </TableCell>
                          {isTeacher && (
                            <TableCell className="px-2 py-2">
                              <div className="flex justify-end gap-0.5 max-sm:opacity-100 sm:opacity-0 transition-opacity sm:group-hover:opacity-100 group-focus-within:opacity-100">
                                <button
                                  type="button"
                                  onClick={() => navigate(`/problems/${p.id}/edit`)}
                                  className="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                                  title="Chỉnh sửa"
                                  aria-label={`Sửa ${p.title}`}
                                >
                                  <Edit className="size-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleDelete(p)}
                                  className="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-destructive"
                                  title="Xóa"
                                  aria-label={`Xóa ${p.title}`}
                                >
                                  <Trash2 className="size-3.5" />
                                </button>
                              </div>
                            </TableCell>
                          )}
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>

              {/* Compact footer & numbered pagination */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-muted/20 px-3.5 py-2 text-xs text-muted-foreground">
                <span className="flex flex-wrap items-center gap-x-2 tabular-nums">
                  <span>
                    {rangeStart}–{rangeEnd} / <strong className="font-medium text-foreground">{totalProblems}</strong> đề
                  </span>
                  {!hasAnyFilter && tagsSummary?.difficulties && (
                    <span className="hidden items-center gap-1.5 sm:inline-flex xl:hidden">
                      <span className="opacity-40">·</span>
                      <span className="text-emerald-700 dark:text-emerald-400">
                        {tagsSummary.difficulties.easy} Dễ
                      </span>
                      <span className="text-amber-700 dark:text-amber-300">
                        {tagsSummary.difficulties.medium} TB
                      </span>
                      <span className="text-rose-700 dark:text-rose-400">
                        {tagsSummary.difficulties.hard} Khó
                      </span>
                    </span>
                  )}
                </span>
                {totalPages > 1 && (
                  <nav aria-label="Phân trang" className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={page <= 1 || isFetching}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                      aria-label="Trang trước"
                      className="inline-flex size-7 items-center justify-center rounded-md border border-border bg-card text-foreground transition hover:bg-muted disabled:pointer-events-none disabled:opacity-40"
                    >
                      <ChevronLeft className="size-3.5" />
                    </button>
                    {pageNumbers.map((item, i) =>
                      item === "ellipsis" ? (
                        <span key={`e-${i}`} className="px-1 text-muted-foreground/70">
                          …
                        </span>
                      ) : (
                        <button
                          key={item}
                          type="button"
                          onClick={() => setPage(item)}
                          aria-current={item === page ? "page" : undefined}
                          className={cn(
                            "inline-flex h-7 min-w-7 items-center justify-center rounded-md px-1.5 text-xs font-medium tabular-nums transition",
                            item === page
                              ? "bg-primary text-primary-foreground"
                              : "border border-transparent text-muted-foreground hover:border-border hover:bg-card hover:text-foreground",
                          )}
                        >
                          {item}
                        </button>
                      ),
                    )}
                    <button
                      type="button"
                      disabled={page >= totalPages || isFetching}
                      onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                      aria-label="Trang sau"
                      className="inline-flex size-7 items-center justify-center rounded-md border border-border bg-card text-foreground transition hover:bg-muted disabled:pointer-events-none disabled:opacity-40"
                    >
                      <ChevronRight className="size-3.5" />
                    </button>
                  </nav>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function StatusIcon({
  isSolved,
  isJudging,
  isAttempted,
  fallbackNumber,
  className,
}: {
  isSolved: boolean;
  isJudging: boolean;
  isAttempted: boolean;
  fallbackNumber?: number;
  className?: string;
}) {
  if (isSolved) {
    return (
      <span
        className={cn(
          "grid size-5 shrink-0 place-items-center rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
          className,
        )}
        title="Đã hoàn thành"
      >
        <Check className="size-3" strokeWidth={2.75} />
        <span className="sr-only">Đã hoàn thành</span>
      </span>
    );
  }
  if (isJudging) {
    return (
      <span
        className={cn(
          "grid size-5 shrink-0 place-items-center rounded-full bg-sky-500/15 text-sky-700 dark:text-sky-300",
          className,
        )}
        title="Đang chấm"
      >
        <Loader2 className="size-3 animate-spin" />
        <span className="sr-only">Đang chấm</span>
      </span>
    );
  }
  if (isAttempted) {
    return (
      <span
        className={cn(
          "grid size-5 shrink-0 place-items-center rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300",
          className,
        )}
        title="Đang làm (chưa đạt)"
      >
        <Clock3 className="size-3" strokeWidth={2.5} />
        <span className="sr-only">Đang làm</span>
      </span>
    );
  }
  if (typeof fallbackNumber === "number") {
    return (
      <span className="text-[11px] font-medium tabular-nums text-muted-foreground/70">
        {fallbackNumber}
      </span>
    );
  }
  return <span className={cn("size-2 shrink-0 rounded-full bg-border", className)} aria-hidden="true" />;
}

function SortIcon({ active, desc }: { active: boolean; desc: boolean }) {
  if (!active) return <ArrowUpDown className="size-3 opacity-40" />;
  return desc ? <ArrowDown className="size-3 text-primary" /> : <ArrowUp className="size-3 text-primary" />;
}

function FilterChip({ label, onRemove }: { label: string; onRemove: () => void }) {
  return (
    <button
      type="button"
      onClick={onRemove}
      className="inline-flex h-6 items-center gap-1 rounded-md border border-border bg-card px-2 text-[11px] font-medium text-foreground transition hover:border-destructive/40 hover:bg-destructive/5 hover:text-destructive"
      title={`Bỏ lọc: ${label}`}
    >
      <span className="max-w-[160px] truncate">{label}</span>
      <X className="size-3 opacity-70" />
    </button>
  );
}
