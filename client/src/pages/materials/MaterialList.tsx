import { useEffect, useMemo, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import {
  Clapperboard,
  Code2,
  FileText,
  FolderOpen,
  Search,
  SearchX,
  X,
} from "lucide-react";
import { useAuthContext } from "../../contexts/AuthContext";
import { TopbarActions } from "../../contexts/TopbarSlotContext";
import {
  EMPTY_STATUS_MAP,
  readOpenedPapers,
  useProblemStatuses,
} from "../../hooks/useProblemStatuses";
import { buildStateKey } from "../../lib/navigationState";
import { isStaff } from "../../lib/roles";
import { cn } from "../../lib/utils";
import { Button, buttonVariants } from "../../components/ui/button";
import { CompactSelect } from "../../components/ui/compact-select";
import { Input } from "../../components/ui/input";
import { SkeletonBase } from "../../components/ui/skeletons";
import { EmptyState, ErrorState } from "../../components/ui/StateViews";
import {
  CollectionContents,
  LibraryCover,
  MaterialFiles,
  PackCard,
} from "./MaterialDetail";
import {
  MATERIAL_CATEGORIES,
  difficultyLabels,
  prepareLibrary,
  searchText,
  typeLabels,
  useMaterialLibrary,
  type MaterialCategoryId,
} from "./materialLibrary";

function Filter({
  label,
  values,
  labels,
  value,
  onChange,
}: {
  label: string;
  values: string[];
  labels?: Record<string, string>;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <CompactSelect
      ariaLabel={label}
      value={value}
      onChange={onChange}
      className="min-w-20 flex-1 sm:flex-none"
      options={[
        { value: "", label },
        ...values.map((option) => ({ value: option, label: labels?.[option] ?? option })),
      ]}
    />
  );
}

type ModeFilter = "all" | "judged" | "pdf-only";

export default function MaterialList() {
  const { user } = useAuthContext();
  const { id } = useParams();
  const [params, setParams] = useSearchParams();
  const filterStorageKey = buildStateKey(user?.id, `materials:${id || "root"}`);
  const [query, setQuery] = useState(() => params.get("q") ?? "");
  const staff = isStaff(user?.role);
  const library = useMaterialLibrary();
  const content = useMemo(
    () => library.data && prepareLibrary(library.data, id),
    [library.data, id],
  );
  const progress = useProblemStatuses();
  const statuses = progress.data ?? EMPTY_STATUS_MAP;
  const openedPapers = useMemo(() => readOpenedPapers(user?.id), [user?.id, id]);

  // Restore saved URL filter query when returning to a bare /materials[/:id] URL.
  useEffect(() => {
    const currentSearch = params.toString();
    if (currentSearch) {
      try {
        sessionStorage.setItem(filterStorageKey, currentSearch);
      } catch {
        // ignore
      }
      setQuery(params.get("q") ?? "");
      return;
    }
    try {
      const saved = sessionStorage.getItem(filterStorageKey);
      if (saved) {
        const restored = new URLSearchParams(saved);
        setParams(restored, { replace: true });
        setQuery(restored.get("q") ?? "");
        return;
      }
    } catch {
      // ignore
    }
    setQuery("");
  }, [filterStorageKey]);

  const overallStats = useMemo(() => {
    if (!content) return { total: 0, solved: 0, attempted: 0, judging: 0, pdfs: 0 };
    const seen = new Set<string>();
    let solved = 0;
    let attempted = 0;
    let judging = 0;
    let pdfs = 0;
    for (const pack of content.packs) {
      for (const entry of pack.entries) {
        if (entry.problem && !seen.has(entry.problem.id)) {
          seen.add(entry.problem.id);
          const st = statuses[entry.problem.id]?.status;
          if (st === "solved") solved += 1;
          else if (st === "judging") judging += 1;
          else if (st === "attempted") attempted += 1;
        } else if (entry.type === "pdf") {
          pdfs += 1;
        }
      }
    }
    return { total: seen.size, solved, attempted, judging, pdfs };
  }, [content, statuses]);

  if (library.isPending) {
    return (
      <div className="mx-auto max-w-[1440px] space-y-4" role="status" aria-label="Đang tải tài nguyên">
        <SkeletonBase className="h-40 w-full rounded-xl" />
        <SkeletonBase className="h-9 w-full rounded-md" />
        <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3, 4, 5, 6].map((key) => (
            <SkeletonBase key={key} className="h-48 rounded-xl" />
          ))}
        </div>
      </div>
    );
  }
  if (!content) {
    return (
      <ErrorState
        title="Không tải được tài nguyên"
        onRetry={() => void library.refetch()}
      />
    );
  }

  const { packs, materials, initialYear } = content;
  const isDetail = Boolean(id);
  const single = isDetail && packs.length === 1 && !materials.length ? packs[0] : undefined;

  const rawCategory = params.get("cat") || "all";
  const categoryFilter: MaterialCategoryId | "all" =
    rawCategory === "all" || MATERIAL_CATEGORIES.some((c) => c.id === rawCategory)
      ? (rawCategory as MaterialCategoryId | "all")
      : "all";
  const rawMode = params.get("mode") || "all";
  const modeFilter: ModeFilter =
    rawMode === "judged" || rawMode === "pdf-only" ? rawMode : "all";

  const visiblePacksByCat = isDetail || categoryFilter === "all"
    ? packs
    : packs.filter((p) => p.category === categoryFilter);
  const visiblePacks = isDetail || modeFilter === "all"
    ? visiblePacksByCat
    : visiblePacksByCat.filter((p) =>
        modeFilter === "judged" ? p.problemCount > 0 : p.problemCount === 0,
      );

  const allEntries = visiblePacks.flatMap((pack) => pack.entries);
  const types = [...new Set([...allEntries, ...materials].map((entry) => entry.type))];
  const type = params.get("type") || "";
  const candidates = type ? allEntries.filter((item) => item.type === type) : allEntries;
  const years = [...new Set(candidates.map((item) => item.year).filter(Boolean))].sort().reverse();
  const levels = Object.keys(difficultyLabels).filter((level) =>
    candidates.some((entry) => entry.problem?.difficulty === level),
  );
  const term = searchText(query);
  const year = params.get("year") ?? initialYear;
  const level = params.get("level") || "";
  const status = params.get("status") || "";

  const itemFiltering = Boolean(term || year || level || type || status);
  const anyFiltering = Boolean(
    itemFiltering || (!isDetail && (categoryFilter !== "all" || modeFilter !== "all")),
  );
  const showCardHub = !isDetail && !itemFiltering;

  function persistAndSet(next: URLSearchParams) {
    try {
      const serialized = next.toString();
      if (serialized) sessionStorage.setItem(filterStorageKey, serialized);
      else sessionStorage.removeItem(filterStorageKey);
    } catch {
      // ignore
    }
    setParams(next, { replace: true });
  }

  function update(key: string, value: string) {
    const next = new URLSearchParams(params);
    if (key === "q") setQuery(value);
    if (key === "type") {
      next.delete("level");
      next.delete("status");
      if (initialYear) next.set("year", "");
      else next.delete("year");
    }
    if ((key === "cat" || key === "mode") && value === "all") {
      next.delete(key);
    } else if (value || (key === "year" && initialYear)) {
      next.set(key, value);
    } else {
      next.delete(key);
    }
    persistAndSet(next);
  }

  function clearAllFilters() {
    setQuery("");
    const next = new URLSearchParams();
    if (initialYear) next.set("year", "");
    persistAndSet(next);
  }

  function matchesStatus(problemId?: string) {
    if (!status) return true;
    if (!problemId) return false;
    const st = statuses[problemId]?.status;
    if (status === "solved") return st === "solved";
    if (status === "attempted") return st === "attempted" || st === "judging";
    if (status === "unsolved") return !st;
    return true;
  }

  const sections = visiblePacks
    .map((pack) => {
      const matchesPack = Boolean(term) && !pack.years.includes(term) && pack.search.includes(term);
      const entries = pack.entries.filter((item) => {
        if (year && item.year !== year) return false;
        if (type && item.type !== type) return false;
        if (level && item.problem?.difficulty !== level) return false;
        if (!matchesStatus(item.problem?.id)) return false;
        if (!term) return true;
        return matchesPack || item.search.includes(term);
      });
      return { pack, entries };
    })
    .filter(({ entries }) => entries.length > 0);

  const files =
    year || level || status || (!isDetail && (categoryFilter !== "all" || modeFilter !== "all"))
      ? []
      : materials.filter(
          (file) => (!type || type === file.type) && (!term || file.search.includes(term)),
        );

  const itemCount =
    files.length + sections.reduce((total, section) => total + section.entries.length, 0);

  // Smart "next" CTA for pack detail: prioritize an in-progress problem first, then unsolved.
  const allPackProblems = single ? single.entries.filter((e) => e.problem) : [];
  const nextAttempted = allPackProblems.find(
    (e) => statuses[e.problem!.id]?.status === "attempted",
  );
  const nextUnsolved = allPackProblems.find(
    (e) => !statuses[e.problem!.id],
  );
  const next = nextAttempted ?? nextUnsolved;

  const summary = [
    packs.length ? `${packs.length} bộ đề` : null,
    overallStats.total ? `${overallStats.total} bài chấm` : null,
    overallStats.pdfs ? `${overallStats.pdfs} đề PDF` : null,
    materials.length ? `${materials.length} tài liệu lẻ` : null,
  ]
    .filter(Boolean)
    .join(" · ");

  // Category tab counts (respecting modeFilter so numbers stay truthful)
  const categoryCounts: Record<string, number> = { all: 0 };
  for (const c of MATERIAL_CATEGORIES) categoryCounts[c.id] = 0;
  for (const p of packs) {
    if (modeFilter === "judged" && p.problemCount === 0) continue;
    if (modeFilter === "pdf-only" && p.problemCount > 0) continue;
    categoryCounts.all += 1;
    categoryCounts[p.category] = (categoryCounts[p.category] ?? 0) + 1;
  }

  const activeCategories = MATERIAL_CATEGORIES.filter((c) =>
    packs.some((p) => p.category === c.id),
  );

  // Mode toggle counts (respecting categoryFilter)
  const judgedPackCount = visiblePacksByCat.filter((p) => p.problemCount > 0).length;
  const pdfOnlyPackCount = visiblePacksByCat.filter((p) => p.problemCount === 0).length;

  // Group cards by category when viewing all categories in hub mode
  const groupedHubPacks =
    !showCardHub || categoryFilter !== "all"
      ? []
      : MATERIAL_CATEGORIES.map((cat) => ({
          category: cat,
          packs: visiblePacks.filter((p) => p.category === cat.id),
        })).filter((g) => g.packs.length > 0);

  // Also allow filtering single pack cards by pack-level status when staff/student picks none
  const showEmpty = showCardHub
    ? visiblePacks.length === 0 && files.length === 0
    : itemCount === 0;

  return (
    <div className="mx-auto max-w-[1440px] space-y-4">
      {!isDetail && (
        <TopbarActions className="justify-end">
          <Link
            to="/materials/videos"
            className={cn(
              buttonVariants({ variant: "outline", size: "sm" }),
              "h-8 rounded-md px-2.5 text-xs",
            )}
          >
            <Clapperboard className="size-3.5 text-primary" />
            <span>Thư viện video</span>
          </Link>
        </TopbarActions>
      )}
      {(summary || single) && (
        <LibraryCover
          key={single?.id ?? "root"}
          pack={single}
          summary={summary}
          statuses={statuses}
          overallStats={single ? undefined : overallStats}
          next={next}
          nextIsAttempted={Boolean(nextAttempted)}
        />
      )}

      {/* Category tabs on root hub */}
      {!isDetail && activeCategories.length > 1 && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-2.5">
          <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Phân loại tài nguyên">
            <button
              type="button"
              role="tab"
              aria-selected={categoryFilter === "all"}
              onClick={() => update("cat", "all")}
              className={cn(
                "inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition sm:text-[13px]",
                categoryFilter === "all"
                  ? "border-primary bg-primary text-primary-foreground shadow-sm"
                  : "border-border bg-card text-muted-foreground hover:border-primary/40 hover:text-foreground",
              )}
            >
              <span>Tất cả</span>
              <span
                className={cn(
                  "rounded-full px-1.5 py-0 text-[11px] tabular-nums",
                  categoryFilter === "all" ? "bg-white/20 text-white" : "bg-muted text-muted-foreground",
                )}
              >
                {categoryCounts.all}
              </span>
            </button>
            {activeCategories.map((cat) => {
              const active = categoryFilter === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => update("cat", cat.id)}
                  className={cn(
                    "inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition sm:text-[13px]",
                    active
                      ? "border-primary bg-primary text-primary-foreground shadow-sm"
                      : "border-border bg-card text-muted-foreground hover:border-primary/40 hover:text-foreground",
                  )}
                >
                  <span>{cat.shortLabel}</span>
                  <span
                    className={cn(
                      "rounded-full px-1.5 py-0 text-[11px] tabular-nums",
                      active ? "bg-white/20 text-white" : "bg-muted text-muted-foreground",
                    )}
                  >
                    {categoryCounts[cat.id] ?? 0}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Search & filter toolbar */}
      <div className="flex flex-wrap items-center gap-2 sm:gap-2.5">
        <div className="relative min-w-0 basis-full sm:min-w-52 sm:max-w-[380px] sm:basis-0 sm:flex-1">
          <Search
            size={15}
            className="pointer-events-none absolute left-3 top-1/2 z-10 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            placeholder={
              single
                ? "Tìm bài tập, năm, chủ đề trong bộ đề…"
                : "Tìm nhanh tên bộ đề, tên bài, chủ đề…"
            }
            aria-label="Tìm tài nguyên"
            className="h-8 rounded-md pl-9 pr-9 text-xs dark:bg-card"
            value={query}
            onChange={(event) => update("q", event.target.value)}
          />
          {query && (
            <button
              type="button"
              aria-label="Xóa từ khóa"
              onClick={() => update("q", "")}
              className="absolute inset-y-0 right-0 grid w-9 place-items-center text-muted-foreground hover:text-foreground"
            >
              <X size={15} />
            </button>
          )}
        </div>

        {/* Mode segmented filter on root (only shown when both judged and PDF-only packs exist) */}
        {!isDetail && (pdfOnlyPackCount > 0 || modeFilter !== "all") && (
          <div className="inline-flex h-8 items-center rounded-md border border-input bg-muted/40 p-0.5 text-xs">
            {(
              [
                { value: "all", label: "Tất cả", icon: null, count: visiblePacksByCat.length },
                { value: "judged", label: "Chấm tự động", icon: Code2, count: judgedPackCount },
                { value: "pdf-only", label: "Chỉ đọc PDF", icon: FileText, count: pdfOnlyPackCount },
              ] as const
            ).map((opt) => {
              const active = modeFilter === opt.value;
              const Icon = opt.icon;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => update("mode", opt.value)}
                  className={cn(
                    "inline-flex h-7 items-center gap-1 rounded-[5px] px-2.5 font-medium transition",
                    active
                      ? "bg-card text-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {Icon && <Icon className="size-3.5" />}
                  <span className="hidden sm:inline">{opt.label}</span>
                  <span className="sm:hidden">
                    {opt.value === "all" ? "Tất cả" : opt.value === "judged" ? "Chấm" : "PDF"}
                  </span>
                  <span className="tabular-nums text-[11px] opacity-70">{opt.count}</span>
                </button>
              );
            })}
          </div>
        )}

        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto sm:flex-nowrap">
          {types.length > 1 && isDetail && (
            <Filter
              label="Loại"
              values={types}
              labels={typeLabels}
              value={type}
              onChange={(value) => update("type", value)}
            />
          )}
          {years.length > 1 && (
            <Filter
              label="Năm"
              values={years}
              value={year}
              onChange={(value) => update("year", value)}
            />
          )}
          {levels.length > 0 && (
            <Filter
              label="Độ khó"
              values={levels}
              labels={difficultyLabels}
              value={level}
              onChange={(value) => update("level", value)}
            />
          )}
          {(overallStats.total > 0 || (single && single.problemCount > 0)) && (
            <Filter
              label="Trạng thái"
              values={["unsolved", "attempted", "solved"]}
              labels={{
                unsolved: "Chưa làm",
                attempted: "Đang làm",
                solved: "Đã hoàn thành",
              }}
              value={status}
              onChange={(value) => update("status", value)}
            />
          )}
        </div>
      </div>

      {progress.isError && (
        <div role="alert" className="flex items-center gap-2 text-xs text-muted-foreground">
          Không tải được trạng thái làm bài.{" "}
          <Button variant="outline" size="xs" onClick={() => void progress.refetch()}>
            Thử lại
          </Button>
        </div>
      )}

      {anyFiltering && (
        <div className="flex flex-wrap items-center gap-3 text-[13px]">
          <span role="status" className="text-muted-foreground tabular-nums">
            {showCardHub ? `${visiblePacks.length} bộ đề` : `${itemCount} kết quả phù hợp`}
          </span>
          <button
            type="button"
            className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
            onClick={clearAllFilters}
          >
            <X size={14} /> Xóa bộ lọc
          </button>
        </div>
      )}

      {/* Root Hub: Categorized Collection Card Grid */}
      {showCardHub && !showEmpty && (
        <div className="space-y-7">
          {categoryFilter === "all" ? (
            groupedHubPacks.map(({ category, packs: catPacks }) => {
              const catProblems = catPacks.reduce((s, p) => s + p.problemCount, 0);
              return (
                <section key={category.id} className="space-y-3">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <h2 className="text-base font-semibold tracking-tight text-foreground sm:text-lg">
                          {category.label}
                        </h2>
                        <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium tabular-nums text-muted-foreground">
                          {catPacks.length} bộ
                          {catProblems > 0 ? ` · ${catProblems} bài chấm` : ""}
                        </span>
                      </div>
                      <p className="text-xs text-muted-foreground">{category.description}</p>
                    </div>
                    {catPacks.length > 3 && (
                      <button
                        type="button"
                        onClick={() => update("cat", category.id)}
                        className="text-xs font-medium text-primary hover:underline"
                      >
                        Xem riêng mục này
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
                    {catPacks.map((pack) => (
                      <PackCard
                        key={pack.id}
                        pack={pack}
                        statuses={statuses}
                        openedPapers={openedPapers}
                        isStaff={staff}
                      />
                    ))}
                  </div>
                </section>
              );
            })
          ) : (
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
              {visiblePacks.map((pack) => (
                <PackCard
                  key={pack.id}
                  pack={pack}
                  statuses={statuses}
                  openedPapers={openedPapers}
                  isStaff={staff}
                />
              ))}
            </div>
          )}
          {files.length > 0 && <MaterialFiles files={files} />}
        </div>
      )}

      {/* Detail view OR active item search/filter results */}
      {!showCardHub && !showEmpty && (
        <div className="space-y-5">
          {sections.map(({ pack, entries }) => (
            <CollectionContents
              key={pack.id}
              pack={pack}
              entries={entries}
              showTitle={!single}
              statuses={statuses}
              openedPapers={openedPapers}
              isStaff={staff}
              forceExpandAll={itemFiltering}
            />
          ))}
          {files.length > 0 && <MaterialFiles files={files} />}
        </div>
      )}

      {showEmpty && (
        <EmptyState
          icon={anyFiltering ? <SearchX size={21} /> : <FolderOpen size={21} />}
          title={
            anyFiltering
              ? "Không tìm thấy kết quả phù hợp"
              : id && !summary
                ? "Không tìm thấy tài nguyên"
                : "Chưa có tài nguyên"
          }
          action={
            anyFiltering ? (
              <Button variant="outline" size="sm" onClick={clearAllFilters}>
                <X className="size-3.5" /> Đặt lại bộ lọc
              </Button>
            ) : undefined
          }
        />
      )}
    </div>
  );
}
