import { useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  Clock,
  ExternalLink,
  Film,
  ListVideo,
  Play,
  Search,
  Settings2,
  X,
} from "lucide-react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { useAuthContext } from "../../contexts/AuthContext";
import { TopbarActions } from "../../contexts/TopbarSlotContext";
import { usePersistedState } from "../../hooks/usePersistedState";
import { isStaff } from "../../lib/roles";
import api from "../../lib/api";
import { cn } from "../../lib/utils";
import { buttonVariants, Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import YouTubePlayer from "./YouTubePlayer";
import DirectVideoPlayer from "./DirectVideoPlayer";
import {
  formatDuration,
  formatTotalHours,
  formatVideoPosition,
  normalizeVi,
  saveLocalVideoProgress,
  type LearningVideo,
  type VideoCollection,
  type VideoLibraryData,
  useVideoLibrary,
  videoHref,
  videoLibraryFor,
  youtubeThumbnail,
} from "./learningVideos";

const QUICK_TOPICS = ["Vòng lặp", "Mảng", "DFS", "Quy hoạch động", "Segment Tree"];

const LEVEL_META: Record<string, { label: string; badge: string }> = {
  basic: { label: "Cơ bản", badge: "bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/30" },
  beginner: { label: "Nhập môn", badge: "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30" },
  intermediate: { label: "Trung cấp", badge: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30" },
  advanced: { label: "Nâng cao", badge: "bg-violet-500/15 text-violet-700 dark:text-violet-300 border-violet-500/30" },
};

const COVER_THEMES: Record<string, { gradient: string; accent: string; chip: string }> = {
  "cpp-co-ban": {
    gradient: "from-indigo-600 via-blue-600 to-sky-500",
    accent: "bg-sky-300/25",
    chip: "bg-white/20 text-white border-white/25",
  },
  "lap-trinh-thi-dau-nhap-mon": {
    gradient: "from-amber-600 via-orange-500 to-rose-500",
    accent: "bg-yellow-200/25",
    chip: "bg-white/20 text-white border-white/25",
  },
  "cau-truc-du-lieu-va-do-thi": {
    gradient: "from-emerald-600 via-teal-600 to-cyan-600",
    accent: "bg-emerald-200/25",
    chip: "bg-white/20 text-white border-white/25",
  },
  "thuat-toan-nang-cao": {
    gradient: "from-violet-700 via-purple-600 to-fuchsia-600",
    accent: "bg-fuchsia-200/25",
    chip: "bg-white/20 text-white border-white/25",
  },
  session: {
    gradient: "from-rose-600 via-pink-600 to-slate-700",
    accent: "bg-rose-200/25",
    chip: "bg-white/20 text-white border-white/25",
  },
  default: {
    gradient: "from-slate-700 via-slate-600 to-zinc-700",
    accent: "bg-white/15",
    chip: "bg-white/20 text-white border-white/25",
  },
};

function getCoverTheme(courseSlug?: string | null, source?: string) {
  if (courseSlug && COVER_THEMES[courseSlug]) return COVER_THEMES[courseSlug];
  if (source === "session") return COVER_THEMES.session;
  return COVER_THEMES.default;
}

function VideoThumbnail({
  video,
  className,
  compact = false,
}: {
  video: LearningVideo;
  className?: string;
  compact?: boolean;
}) {
  const theme = getCoverTheme(video.courseSlug, video.source);
  const completed = Boolean(video.progress?.completed);
  const hasDuration = Boolean(video.durationSeconds && video.durationSeconds > 0);
  const lessonLabel = video.lessonOrder ? `Bài ${String(video.lessonOrder).padStart(2, "0")}` : null;

  if (video.youtubeId) {
    return (
      <div className={cn("relative grid aspect-video shrink-0 place-items-center overflow-hidden bg-slate-900 text-slate-400", className)}>
        <Film className={compact ? "size-4" : "size-5"} />
        <img
          src={youtubeThumbnail(video.youtubeId)}
          alt=""
          loading="lazy"
          className="absolute inset-0 size-full object-cover"
          onError={(event) => {
            event.currentTarget.hidden = true;
          }}
        />
        {!compact && hasDuration && (
          <span className="absolute bottom-1.5 right-1.5 rounded bg-black/75 px-1.5 py-0.5 font-mono text-[10px] font-semibold leading-none text-white backdrop-blur-sm">
            {formatDuration(video.durationSeconds)}
          </span>
        )}
        {!compact && completed && (
          <span className="absolute left-1.5 top-1.5 inline-flex items-center gap-0.5 rounded bg-emerald-600/95 px-1.5 py-0.5 text-[10px] font-semibold leading-none text-white shadow-sm">
            <Check className="size-2.5" /> Đã xem
          </span>
        )}
      </div>
    );
  }

  return (
    <div
      className={cn(
        "relative flex aspect-video shrink-0 flex-col justify-between overflow-hidden bg-gradient-to-br text-white",
        theme.gradient,
        compact ? "items-center justify-center p-1" : "p-2.5",
        className,
      )}
    >
      {/* Subtle geometric decoration */}
      <div
        aria-hidden="true"
        className={cn("pointer-events-none absolute -right-5 -top-5 size-20 rounded-full blur-xl", theme.accent)}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_20%_80%,rgba(255,255,255,0.14),transparent_48%)]"
      />

      {compact ? (
        <div className="relative z-10 flex flex-col items-center gap-0.5 text-center">
          <Play className="size-3.5 fill-current opacity-95" />
          {video.lessonOrder && (
            <span className="font-mono text-[9px] font-bold leading-none opacity-90">
              {String(video.lessonOrder).padStart(2, "0")}
            </span>
          )}
        </div>
      ) : (
        <>
          <div className="relative z-10 flex items-center justify-between gap-1.5">
            {lessonLabel ? (
              <span className={cn("inline-flex items-center rounded border px-1.5 py-0.5 font-mono text-[10px] font-bold leading-none backdrop-blur-sm", theme.chip)}>
                {lessonLabel}
              </span>
            ) : (
              <span />
            )}
            {completed && (
              <span className="inline-flex items-center gap-0.5 rounded bg-emerald-500/95 px-1.5 py-0.5 text-[10px] font-semibold leading-none text-white shadow-sm">
                <Check className="size-2.5" /> Đã xem
              </span>
            )}
          </div>

          <div className="relative z-10 my-auto grid place-items-center">
            <span className="grid size-9 place-items-center rounded-full bg-white/20 backdrop-blur-sm transition-transform duration-150 group-hover:scale-110 group-hover:bg-white/30">
              <Play className="ml-0.5 size-4 fill-white text-white" />
            </span>
          </div>

          <div className="relative z-10 flex items-end justify-between gap-1.5">
            <span className="truncate text-[10px] font-medium text-white/85">
              {video.chapter || video.topic}
            </span>
            {hasDuration && (
              <span className="shrink-0 rounded bg-black/45 px-1.5 py-0.5 font-mono text-[10px] font-semibold leading-none text-white backdrop-blur-sm">
                {formatDuration(video.durationSeconds)}
              </span>
            )}
          </div>
        </>
      )}
    </div>
  );
}

function CollectionCover({ collection }: { collection: VideoCollection }) {
  const theme = getCoverTheme(collection.courseSlug, collection.source);
  const levelInfo = collection.level ? LEVEL_META[collection.level] : null;
  const totalLabel = formatTotalHours(collection.totalDurationSeconds);

  return (
    <div className={cn("relative flex aspect-[16/9] flex-col justify-between overflow-hidden bg-gradient-to-br p-3.5 text-white", theme.gradient)}>
      <div
        aria-hidden="true"
        className={cn("pointer-events-none absolute -right-8 -top-8 size-28 rounded-full blur-2xl", theme.accent)}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_15%_85%,rgba(255,255,255,0.16),transparent_50%)]"
      />
      <div className="relative z-10 flex items-center justify-between gap-2">
        {levelInfo ? (
          <span className={cn("inline-flex items-center rounded-full border px-2 py-0.5 text-[10.5px] font-bold leading-none backdrop-blur-sm", theme.chip)}>
            {levelInfo.label}
          </span>
        ) : (
          <span className={cn("inline-flex items-center rounded-full border px-2 py-0.5 text-[10.5px] font-bold leading-none backdrop-blur-sm", theme.chip)}>
            Khóa học
          </span>
        )}
        <span className="inline-flex items-center gap-1 rounded-full bg-black/35 px-2 py-0.5 font-mono text-[10.5px] font-semibold leading-none text-white backdrop-blur-sm">
          <ListVideo className="size-3" /> {collection.videoIds.length} bài
        </span>
      </div>

      <div className="relative z-10 space-y-1">
        <h3 className="line-clamp-2 text-base font-bold leading-snug tracking-tight drop-shadow-sm">
          {collection.title}
        </h3>
        {totalLabel && (
          <p className="inline-flex items-center gap-1 text-[11px] font-medium text-white/90">
            <Clock className="size-3" /> {totalLabel} video bài giảng
          </p>
        )}
      </div>
    </div>
  );
}

function groupByChapter(videos: LearningVideo[]) {
  const groups: Array<{ chapter: string; videos: LearningVideo[] }> = [];
  const map = new Map<string, LearningVideo[]>();
  for (const video of videos) {
    const key = video.chapter?.trim() || "Danh sách bài học";
    let list = map.get(key);
    if (!list) {
      list = [];
      map.set(key, list);
      groups.push({ chapter: key, videos: list });
    }
    list.push(video);
  }
  return groups;
}

export default function VideoLibrary() {
  const { user } = useAuthContext();
  const { videoId } = useParams();
  const [params] = useSearchParams();
  const library = useVideoLibrary();
  const staff = isStaff(user?.role);
  const video = library.data?.videos.find((item) => item.id === videoId);
  const unavailable = videoId && library.isSuccess && !video;

  return (
    <div className="mx-auto max-w-[1600px] space-y-4">
      {videoId ? (
        <header className="flex min-h-9 flex-wrap items-center justify-between gap-2 border-b pb-2.5">
          <nav aria-label="Đường dẫn" className="flex min-w-0 items-center gap-2 text-sm">
            <Link to="/materials" className="text-muted-foreground hover:text-foreground">
              Tài nguyên
            </Link>
            <span aria-hidden="true" className="text-muted-foreground/60">/</span>
            <Link to="/materials/videos" state={{ restoreScroll: true }} className="font-medium hover:text-primary">
              Thư viện video
            </Link>
            {video && (
              <>
                <span aria-hidden="true" className="hidden text-muted-foreground/60 sm:inline">/</span>
                <span className="hidden max-w-[280px] truncate text-muted-foreground sm:inline">{video.topic}</span>
              </>
            )}
          </nav>
          {staff && (
            <Link to="/materials/videos/manage" className={buttonVariants({ variant: "outline", size: "sm" })}>
              <Settings2 className="size-4" /> Quản lý video
            </Link>
          )}
        </header>
      ) : staff ? (
        <TopbarActions className="justify-end">
          <Link to="/materials/videos/manage" className={buttonVariants({ variant: "outline", size: "sm" })}>
            <Settings2 className="size-4" /> Quản lý video
          </Link>
        </TopbarActions>
      ) : null}

      {library.isPending && <p role="status" className="text-sm text-muted-foreground">Đang tải thư viện video…</p>}
      {library.isError && <Button variant="outline" size="sm" onClick={() => void library.refetch()}>Tải lại video</Button>}
      {unavailable && <p role="status" className="text-sm text-muted-foreground">Video không còn khả dụng.</p>}
      {library.data &&
        (videoId
          ? video && (
              <WatchVideo
                key={`${video.id}:${video.youtubeId || video.videoUrl || ""}`}
                video={video}
                data={library.data}
                selectedCollection={params.get("bo")}
              />
            )
          : <BrowseVideos data={library.data} />)}
    </div>
  );
}

function BrowseVideos({ data }: { data: VideoLibraryData }) {
  const [search, setSearch] = usePersistedState("video-library:search", "");
  const [topic, setTopic] = usePersistedState("video-library:topic", "");
  const normalizedQuery = normalizeVi(search);
  const queryTokens = useMemo(() => normalizedQuery.split(/\s+/).filter(Boolean), [normalizedQuery]);
  const hasSearch = queryTokens.length > 0;

  const byId = useMemo(() => new Map(data.videos.map((v) => [v.id, v])), [data.videos]);

  const videoCollectionMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const col of data.collections) {
      for (const vid of col.videoIds) {
        if (!map.has(vid)) map.set(vid, col.id);
      }
    }
    return map;
  }, [data.collections]);

  // Topic pills with counts (ordered by collection order first, then any standalone topics)
  const topicOptions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const v of data.videos) {
      counts.set(v.topic, (counts.get(v.topic) ?? 0) + 1);
    }
    const ordered: Array<{ topic: string; count: number }> = [];
    const seen = new Set<string>();
    for (const col of data.collections) {
      if (!seen.has(col.topic) && counts.has(col.topic)) {
        seen.add(col.topic);
        ordered.push({ topic: col.topic, count: counts.get(col.topic)! });
      }
    }
    const extras = [...counts.entries()]
      .filter(([name]) => !seen.has(name))
      .sort(([a], [b]) => a.localeCompare(b, "vi"))
      .map(([name, count]) => ({ topic: name, count }));
    return [...ordered, ...extras];
  }, [data.videos, data.collections]);

  // Ensure stale persisted topic resets gracefully if no longer present
  const activeTopic = topic && topicOptions.some((o) => o.topic === topic) ? topic : "";

  const matchesVideo = (video: LearningVideo) => {
    if (activeTopic && video.topic !== activeTopic) return false;
    if (!hasSearch) return true;
    const haystack = normalizeVi(`${video.title} ${video.topic} ${video.chapter ?? ""} ${video.description ?? ""}`);
    return queryTokens.every((tok) => haystack.includes(tok));
  };

  const matchingVideos = useMemo(() => data.videos.filter(matchesVideo), [data.videos, activeTopic, queryTokens, hasSearch]);

  const groupedVideoIds = useMemo(() => new Set(data.collections.flatMap((c) => c.videoIds)), [data.collections]);
  const standaloneVideos = useMemo(
    () => data.videos.filter((v) => !groupedVideoIds.has(v.id) && matchesVideo(v)),
    [data.videos, groupedVideoIds, activeTopic, queryTokens, hasSearch],
  );

  const visibleCollections = useMemo(
    () => data.collections.filter((c) => !activeTopic || c.topic === activeTopic),
    [data.collections, activeTopic],
  );

  const resume = useMemo(
    () =>
      hasSearch || activeTopic
        ? []
        : data.videos
            .filter(({ progress }) => progress && progress.seconds > 0 && !progress.completed)
            .sort((a, b) => (b.progress?.updatedAt || "").localeCompare(a.progress?.updatedAt || ""))
            .slice(0, 4),
    [data.videos, hasSearch, activeTopic],
  );

  const chapterGroups = useMemo(
    () => (activeTopic && !hasSearch ? groupByChapter(matchingVideos) : []),
    [activeTopic, hasSearch, matchingVideos],
  );

  const totalHoursLabel = useMemo(() => {
    const sum = data.videos.reduce((acc, v) => acc + (v.durationSeconds || 0), 0);
    return formatTotalHours(sum);
  }, [data.videos]);

  return (
    <div className="space-y-5">
      {/* Search + Summary header */}
      <section className="rounded-xl border bg-card p-3.5 shadow-sm sm:p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0">
            <h1 className="text-lg font-bold tracking-tight sm:text-xl">Thư viện video bài giảng</h1>
            <p className="text-xs text-muted-foreground sm:text-sm">
              {data.videos.length} video từ {data.collections.length} khóa học
              {totalHoursLabel ? ` · ${totalHoursLabel} bài giảng` : ""} — hỗ trợ tìm tiếng Việt không dấu
            </p>
          </div>
          <label className="relative w-full lg:max-w-md">
            <span className="sr-only">Tìm video</span>
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              className="h-10 pl-9 pr-9"
              placeholder="Tìm bài học, chủ đề (VD: vòng lặp, BFS, Segment Tree)..."
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
            {search && (
              <button
                type="button"
                aria-label="Xóa tìm kiếm"
                onClick={() => setSearch("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <X className="size-3.5" />
              </button>
            )}
          </label>
        </div>

        {/* Quick suggestion chips */}
        {!hasSearch && (
          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            <span className="text-xs font-medium text-muted-foreground">Gợi ý:</span>
            {QUICK_TOPICS.map((chip) => (
              <button
                key={chip}
                type="button"
                onClick={() => setSearch(chip)}
                className="rounded-full border bg-muted/40 px-2.5 py-0.5 text-xs font-medium text-foreground/85 transition hover:border-primary/50 hover:bg-primary/10 hover:text-primary"
              >
                {chip}
              </button>
            ))}
          </div>
        )}

        {/* Course / Topic filter pills */}
        {topicOptions.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t pt-3" role="tablist" aria-label="Lọc theo khóa học">
            <button
              type="button"
              role="tab"
              aria-selected={!activeTopic}
              onClick={() => setTopic("")}
              className={cn(
                "rounded-full border px-3 py-1 text-xs font-semibold transition",
                !activeTopic
                  ? "border-primary bg-primary text-primary-foreground shadow-sm"
                  : "border-border bg-background text-muted-foreground hover:border-primary/40 hover:text-foreground",
              )}
            >
              Tất cả ({data.videos.length})
            </button>
            {topicOptions.map((item) => {
              const selected = activeTopic === item.topic;
              return (
                <button
                  key={item.topic}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setTopic(selected ? "" : item.topic)}
                  className={cn(
                    "rounded-full border px-3 py-1 text-xs font-semibold transition",
                    selected
                      ? "border-primary bg-primary text-primary-foreground shadow-sm"
                      : "border-border bg-background text-muted-foreground hover:border-primary/40 hover:text-foreground",
                  )}
                >
                  {item.topic} ({item.count})
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Continue Watching */}
      {resume.length > 0 && (
        <section className="space-y-2.5">
          <h2 className="text-sm font-semibold">Xem tiếp</h2>
          <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-4">
            {resume.map((video) => {
              const colId = videoCollectionMap.get(video.id);
              return (
                <Link
                  key={video.id}
                  to={videoHref(video.id, colId)}
                  className="group flex items-center gap-2.5 rounded-lg border bg-card p-2 transition hover:border-primary/50 hover:shadow-sm"
                >
                  <VideoThumbnail video={video} compact className="w-20 rounded-md" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{video.title}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      {video.topic} · {formatVideoPosition(video.progress!.seconds)}
                    </p>
                  </div>
                </Link>
              );
            })}
          </div>
        </section>
      )}

      {/* Search results grid */}
      {hasSearch && (
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold">
              Tìm thấy {matchingVideos.length} video
              {activeTopic ? ` trong "${activeTopic}"` : ""}
            </h2>
            <button
              type="button"
              onClick={() => {
                setSearch("");
                setTopic("");
              }}
              className="text-xs font-medium text-primary hover:underline"
            >
              Xóa bộ lọc
            </button>
          </div>
          {matchingVideos.length > 0 ? (
            <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,240px),1fr))] gap-3.5">
              {matchingVideos.map((video) => {
                const colId = videoCollectionMap.get(video.id);
                return (
                  <Link
                    key={video.id}
                    to={videoHref(video.id, colId)}
                    className="group flex min-w-0 flex-col overflow-hidden rounded-xl border bg-card transition hover:border-primary/50 hover:shadow-md"
                  >
                    <VideoThumbnail video={video} />
                    <div className="flex flex-1 flex-col gap-1 p-3">
                      <h3 className="line-clamp-2 text-sm font-semibold leading-snug group-hover:text-primary">
                        {video.title}
                      </h3>
                      <p className="mt-auto truncate text-xs text-muted-foreground">
                        {video.topic}
                      </p>
                    </div>
                  </Link>
                );
              })}
            </div>
          ) : (
            <div className="rounded-xl border border-dashed bg-card p-8 text-center">
              <p className="text-sm font-medium text-foreground">Không tìm thấy video phù hợp với "{search}".</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Thử từ khóa ngắn hơn như "vong lap", "mang", "DFS", "DP" hoặc "Segment Tree".
              </p>
            </div>
          )}
        </section>
      )}

      {/* Default Browse: Course video collections */}
      {!hasSearch && !activeTopic && visibleCollections.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-sm font-semibold">Bộ video khóa học</h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {visibleCollections.map((collection) => {
              const rows = collection.videoIds.flatMap((id) => {
                const video = byId.get(id);
                return video ? [video] : [];
              });
              const first = rows[0];
              if (!first) return null;
              const done = rows.filter(({ progress }) => progress?.completed).length;
              const next = rows.find(({ progress }) => !progress?.completed) ?? first;
              const pct = rows.length > 0 ? Math.round((done / rows.length) * 100) : 0;

              return (
                <div
                  key={collection.id}
                  className="group flex flex-col overflow-hidden rounded-xl border bg-card shadow-sm transition hover:border-primary/50 hover:shadow-md"
                >
                  <Link to={videoHref(next.id, collection.id)} className="block">
                    <CollectionCover collection={collection} />
                  </Link>
                  <div className="flex flex-1 flex-col gap-3 p-3.5">
                    {collection.description && (
                      <p className="line-clamp-2 text-xs leading-relaxed text-muted-foreground">
                        {collection.description}
                      </p>
                    )}
                    <div className="mt-auto space-y-1.5">
                      <div className="flex items-center justify-between text-[11px] font-medium text-muted-foreground">
                        <span>{done}/{rows.length} đã xem</span>
                        <span className="font-mono">{pct}%</span>
                      </div>
                      <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                        <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${pct}%` }} />
                      </div>
                      <div className="flex items-center gap-2 pt-1">
                        <Link
                          to={videoHref(next.id, collection.id)}
                          className={cn(buttonVariants({ size: "sm" }), "flex-1")}
                        >
                          <Play className="size-3.5 fill-current" />
                          {done > 0 && done < rows.length ? "Học tiếp" : "Bắt đầu xem"}
                        </Link>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => setTopic(collection.topic)}
                        >
                          Xem DS
                        </Button>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Selected Course/Topic grouped by chapter */}
      {!hasSearch && activeTopic && chapterGroups.length > 0 && (
        <section className="space-y-5">
          {chapterGroups.map((group) => (
            <div key={group.chapter} className="space-y-2.5">
              <div className="flex items-center justify-between gap-2 border-b pb-1.5">
                <h2 className="text-sm font-bold text-foreground">{group.chapter}</h2>
                <span className="text-xs font-medium text-muted-foreground">{group.videos.length} bài</span>
              </div>
              <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,240px),1fr))] gap-3">
                {group.videos.map((video) => {
                  const colId = videoCollectionMap.get(video.id);
                  return (
                    <Link
                      key={video.id}
                      to={videoHref(video.id, colId)}
                      className="group flex min-w-0 flex-col overflow-hidden rounded-xl border bg-card transition hover:border-primary/50 hover:shadow-md"
                    >
                      <VideoThumbnail video={video} />
                      <div className="flex flex-1 flex-col gap-1 p-2.5">
                        <h3 className="line-clamp-2 text-sm font-semibold leading-snug group-hover:text-primary">
                          {video.title}
                        </h3>
                        <p className="mt-auto flex items-center gap-1.5 text-xs text-muted-foreground">
                          {video.durationSeconds ? (
                            <span className="inline-flex items-center gap-1 font-mono">
                              <Clock className="size-3" /> {formatDuration(video.durationSeconds)}
                            </span>
                          ) : null}
                          {video.progress?.completed && (
                            <span className="inline-flex items-center gap-0.5 font-medium text-emerald-600 dark:text-emerald-400">
                              <Check className="size-3" /> Đã xem
                            </span>
                          )}
                        </p>
                      </div>
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </section>
      )}

      {/* Standalone videos (only shown in default view when not in a collection) */}
      {!hasSearch && !activeTopic && standaloneVideos.length > 0 && (
        <section className="space-y-2.5">
          <h2 className="text-sm font-semibold">Video lẻ</h2>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,240px),1fr))] gap-3">
            {standaloneVideos.map((video) => (
              <Link
                key={video.id}
                to={videoHref(video.id)}
                className="group min-w-0 overflow-hidden rounded-xl border bg-card transition hover:border-primary/50 hover:shadow-md"
              >
                <VideoThumbnail video={video} />
                <div className="p-2.5">
                  <h3 className="truncate text-sm font-medium group-hover:text-primary">{video.title}</h3>
                  <p className="text-xs text-muted-foreground">
                    {video.topic}
                    {video.progress?.completed && " · Đã xem"}
                  </p>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      {!hasSearch && !visibleCollections.length && !standaloneVideos.length && !matchingVideos.length && (
        <p role="status" className="text-sm text-muted-foreground">Chưa có video.</p>
      )}
    </div>
  );
}

function WatchVideo({
  video,
  data,
  selectedCollection,
}: {
  video: LearningVideo;
  data: VideoLibraryData;
  selectedCollection: string | null;
}) {
  const { user } = useAuthContext();
  const queryClient = useQueryClient();
  const [saveFailed, setSaveFailed] = useState(false);
  const [playlistFilter, setPlaylistFilter] = useState("");

  const availableCollections = data.collections.filter(({ videoIds }) => videoIds.includes(video.id));
  const collection = availableCollections.find(({ id }) => id === selectedCollection) ?? availableCollections[0];
  const byId = useMemo(() => new Map(data.videos.map((item) => [item.id, item])), [data.videos]);
  const queue = useMemo(
    () => collection?.videoIds.flatMap((id) => { const item = byId.get(id); return item ? [item] : []; }) ?? [],
    [collection, byId],
  );

  const currentIdx = queue.findIndex(({ id }) => id === video.id);
  const prev = currentIdx > 0 ? queue[currentIdx - 1] : undefined;
  const next = currentIdx >= 0 ? queue[currentIdx + 1] : undefined;
  const completedCount = queue.filter(({ progress }) => progress?.completed).length;

  const filteredQueue = useMemo(() => {
    const q = normalizeVi(playlistFilter);
    if (!q) return queue;
    const toks = q.split(/\s+/).filter(Boolean);
    return queue.filter((item) => {
      const hay = normalizeVi(`${item.title} ${item.chapter ?? ""}`);
      return toks.every((t) => hay.includes(t));
    });
  }, [queue, playlistFilter]);

  const playlistGroups = useMemo(() => groupByChapter(filteredQueue), [filteredQueue]);

  function savePosition(seconds: number, completed: boolean, leaving: boolean) {
    const nowIso = new Date().toISOString();

    // Course / Session videos save optimistically locally AND sync to DB across devices
    if (video.source !== "library" || !video.youtubeId) {
      saveLocalVideoProgress(user?.id, video.id, { seconds, completed, updatedAt: nowIso });
      queryClient.setQueryData<VideoLibraryData>(videoLibraryFor(user?.id), (old) =>
        old
          ? {
              ...old,
              videos: old.videos.map((item) =>
                item.id === video.id
                  ? {
                      ...item,
                      progress: {
                        seconds,
                        completed: completed || Boolean(item.progress?.completed),
                        updatedAt: nowIso,
                      },
                    }
                  : item,
              ),
            }
          : old,
      );

      if (video.id.startsWith("course--") || video.id.startsWith("session--")) {
        const body = { seconds, completed };
        const path = `/learning-videos/${encodeURIComponent(video.id)}/progress`;
        if (leaving) {
          const token = localStorage.getItem("token");
          if (token) {
            void fetch(`/api${path}`, {
              method: "PUT",
              keepalive: true,
              headers: { Accept: "application/json", "Content-Type": "application/json", Authorization: `Bearer ${token}` },
              body: JSON.stringify(body),
            }).catch(() => {});
          }
        } else {
          void api
            .put(path, body)
            .then(() => setSaveFailed(false))
            .catch(() => setSaveFailed(true));
        }
      }
      return;
    }

    const body = { youtubeId: video.youtubeId, seconds, completed };
    const path = `/learning-videos/${video.id}/progress`;
    if (leaving) {
      const token = localStorage.getItem("token");
      if (token) {
        void fetch(`/api${path}`, {
          method: "PUT",
          keepalive: true,
          headers: { Accept: "application/json", "Content-Type": "application/json", Authorization: `Bearer ${token}` },
          body: JSON.stringify(body),
        }).catch(() => {});
      }
      return;
    }
    void api
      .put(path, body)
      .then(() => {
        setSaveFailed(false);
        queryClient.setQueryData<VideoLibraryData>(videoLibraryFor(user?.id), (old) =>
          old
            ? {
                ...old,
                videos: old.videos.map((item) =>
                  item.id === video.id && item.youtubeId === video.youtubeId
                    ? {
                        ...item,
                        progress: {
                          seconds,
                          completed: completed || Boolean(item.progress?.completed),
                          updatedAt: nowIso,
                        },
                      }
                    : item,
                ),
              }
            : old,
        );
      })
      .catch(() => setSaveFailed(true));
  }

  return (
    <div className={cn("grid items-start gap-4", queue.length > 0 && "lg:grid-cols-[minmax(0,1fr)_minmax(300px,32%)]")}>
      <article className="min-w-0 space-y-3">
        {video.youtubeId ? (
          <YouTubePlayer
            youtubeId={video.youtubeId}
            title={video.title}
            resumeAt={video.progress?.completed ? 0 : video.progress?.seconds}
            onPosition={savePosition}
          />
        ) : video.videoUrl ? (
          <DirectVideoPlayer
            src={video.videoUrl}
            title={video.title}
            resumeAt={video.progress?.completed ? 0 : video.progress?.seconds}
            onPosition={savePosition}
          />
        ) : (
          <div className="grid aspect-video place-items-center rounded-xl border border-dashed bg-card text-sm text-muted-foreground">
            Video chưa có nguồn phát.
          </div>
        )}

        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1 space-y-1">
            <h1 className="break-words text-lg font-bold tracking-tight sm:text-2xl">{video.title}</h1>
            <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground sm:text-sm">
              <span className="font-medium text-foreground/80">{video.topic}</span>
              {video.chapter && (
                <>
                  <span>·</span>
                  <span>{video.chapter}</span>
                </>
              )}
              {video.durationSeconds ? (
                <>
                  <span>·</span>
                  <span className="inline-flex items-center gap-1 font-mono">
                    <Clock className="size-3.5" /> {formatDuration(video.durationSeconds)}
                  </span>
                </>
              ) : null}
              {video.progress?.completed && (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                  <Check className="size-3" /> Đã xem
                </span>
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {prev && (
              <Link to={videoHref(prev.id, collection?.id)} className={buttonVariants({ variant: "outline", size: "sm" })}>
                <ArrowLeft className="size-4" /> Bài trước
              </Link>
            )}
            {next && (
              <Link to={videoHref(next.id, collection?.id)} className={buttonVariants({ size: "sm" })}>
                Bài tiếp theo <ArrowRight className="size-4" />
              </Link>
            )}
            {video.sessionLink ? (
              <Link to={video.sessionLink} className={buttonVariants({ variant: "outline", size: "sm" })}>
                Mở buổi học <ExternalLink className="size-3.5" />
              </Link>
            ) : video.courseLink ? (
              <Link to={video.courseLink} className={buttonVariants({ variant: "outline", size: "sm" })}>
                <BookOpen className="size-3.5" /> Mở khóa học &amp; bài tập
              </Link>
            ) : null}
          </div>
        </div>

        {video.objectives && video.objectives.length > 0 ? (
          <section className="rounded-xl border bg-card p-3.5 sm:p-4">
            <h2 className="mb-2 flex items-center gap-1.5 text-sm font-semibold">
              <BookOpen className="size-4 text-primary" /> Mục tiêu bài học
            </h2>
            <ul className="space-y-1.5 text-sm text-muted-foreground">
              {video.objectives.map((obj, idx) => (
                <li key={idx} className="flex items-start gap-2">
                  <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-primary/70" />
                  <span className="leading-relaxed">{obj}</span>
                </li>
              ))}
            </ul>
          </section>
        ) : video.description ? (
          <p className="whitespace-pre-wrap rounded-xl border bg-card p-3.5 text-sm text-muted-foreground">
            {video.description}
          </p>
        ) : null}

        {saveFailed && <p role="status" className="text-sm text-destructive">Chưa lưu được tiến độ.</p>}
      </article>

      {collection && (
        <aside className="min-w-0 overflow-hidden rounded-xl border bg-card shadow-sm">
          <header className="space-y-2 border-b p-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <h2 className="truncate text-sm font-bold">{collection.title}</h2>
                <p className="text-xs text-muted-foreground">
                  {completedCount}/{queue.length} đã xem
                  {collection.totalDurationSeconds ? ` · ${formatTotalHours(collection.totalDurationSeconds)}` : ""}
                </p>
              </div>
              <span className="shrink-0 rounded-full bg-primary/10 px-2 py-0.5 font-mono text-[11px] font-bold text-primary">
                {queue.length > 0 ? Math.round((completedCount / queue.length) * 100) : 0}%
              </span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-muted">
              <div
                className="h-full rounded-full bg-primary transition-all"
                style={{ width: `${queue.length > 0 ? Math.round((completedCount / queue.length) * 100) : 0}%` }}
              />
            </div>
            {queue.length > 6 && (
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
                <Input
                  className="h-8 pl-8 pr-7 text-xs"
                  placeholder="Tìm nhanh trong khóa..."
                  value={playlistFilter}
                  onChange={(e) => setPlaylistFilter(e.target.value)}
                />
                {playlistFilter && (
                  <button
                    type="button"
                    aria-label="Xóa lọc danh sách"
                    onClick={() => setPlaylistFilter("")}
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:text-foreground"
                  >
                    <X className="size-3" />
                  </button>
                )}
              </div>
            )}
          </header>

          <div className="max-h-[560px] overflow-y-auto">
            {playlistGroups.length === 0 ? (
              <p className="p-4 text-center text-xs text-muted-foreground">Không có bài khớp "{playlistFilter}".</p>
            ) : (
              playlistGroups.map((group) => (
                <div key={group.chapter}>
                  <div className="sticky top-0 z-10 border-b bg-muted/85 px-3 py-1.5 text-[11px] font-semibold text-muted-foreground backdrop-blur-sm">
                    {group.chapter}
                  </div>
                  <ol className="divide-y">
                    {group.videos.map((item) => {
                      const active = item.id === video.id;
                      return (
                        <li key={item.id}>
                          <Link
                            to={videoHref(item.id, collection.id)}
                            aria-current={active ? "page" : undefined}
                            className={cn(
                              "flex min-w-0 items-center gap-2.5 border-l-2 border-transparent px-2.5 py-2 transition hover:bg-muted/70",
                              active && "border-primary bg-primary/10 text-primary",
                            )}
                          >
                            <VideoThumbnail video={item} compact className="w-16 rounded-md" />
                            <div className="min-w-0 flex-1">
                              <p className={cn("line-clamp-2 text-xs leading-snug sm:text-[13px]", active ? "font-bold" : "font-medium")}>
                                {item.title}
                              </p>
                              {item.durationSeconds ? (
                                <span className="mt-0.5 inline-block font-mono text-[10.5px] text-muted-foreground">
                                  {formatDuration(item.durationSeconds)}
                                </span>
                              ) : null}
                            </div>
                            {item.progress?.completed && (
                              <Check className="size-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-label="Đã xem" />
                            )}
                          </Link>
                        </li>
                      );
                    })}
                  </ol>
                </div>
              ))
            )}
          </div>
        </aside>
      )}
    </div>
  );
}
