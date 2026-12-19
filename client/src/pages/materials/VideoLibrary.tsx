import { useEffect, useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  ExternalLink,
  Film,
  Grid2x2,
  Layers,
  List,
  ListVideo,
  Play,
  RectangleHorizontal,
  Search,
  Settings2,
  X,
} from "lucide-react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useAuthContext } from "../../contexts/AuthContext";
import { TopbarActions } from "../../contexts/TopbarSlotContext";
import { usePersistedState } from "../../hooks/usePersistedState";
import { isStaff } from "../../lib/roles";
import { getCourseCoverUrl } from "../../lib/courseCovers";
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
const PAGE_SIZE = 24;

type WatchStatusFilter = "all" | "unwatched" | "watching" | "completed";
type ViewMode = "grid" | "list";

const LEVEL_META: Record<string, string> = {
  basic: "Cơ bản",
  beginner: "Nhập môn",
  intermediate: "Trung cấp",
  advanced: "Nâng cao",
};

interface ChannelMeta {
  abbr: string;
  avatarBg: string;
  gradient: string;
  coverUrl: string | null;
}

const CHANNEL_MAP: Record<string, ChannelMeta> = {
  "cpp-co-ban": {
    abbr: "C++",
    avatarBg: "bg-gradient-to-br from-indigo-600 to-sky-500 text-white",
    gradient: "from-indigo-700 via-blue-700 to-sky-600",
    coverUrl: "/course-covers/cpp-foundations.webp",
  },
  "python-co-ban": {
    abbr: "PY",
    avatarBg: "bg-gradient-to-br from-sky-500 to-cyan-600 text-white",
    gradient: "from-sky-700 via-cyan-700 to-teal-600",
    coverUrl: "/course-covers/python-foundations.webp",
  },
  "tu-duy-thuat-toan-co-ban": {
    abbr: "ALG",
    avatarBg: "bg-gradient-to-br from-cyan-600 to-teal-500 text-white",
    gradient: "from-cyan-800 via-teal-700 to-emerald-600",
    coverUrl: "/course-covers/algorithm-thinking.webp",
  },
  "lap-trinh-thi-dau-nhap-mon": {
    abbr: "CP",
    avatarBg: "bg-gradient-to-br from-amber-500 to-orange-600 text-white",
    gradient: "from-amber-700 via-orange-600 to-rose-600",
    coverUrl: "/course-covers/competitive-intro.webp",
  },
  "cau-truc-du-lieu-va-do-thi": {
    abbr: "DSA",
    avatarBg: "bg-gradient-to-br from-emerald-600 to-teal-600 text-white",
    gradient: "from-emerald-800 via-teal-700 to-cyan-700",
    coverUrl: "/course-covers/dsa-graphs.webp",
  },
  "thuat-toan-nang-cao": {
    abbr: "ADV",
    avatarBg: "bg-gradient-to-br from-violet-600 to-fuchsia-600 text-white",
    gradient: "from-violet-800 via-purple-700 to-fuchsia-700",
    coverUrl: "/course-covers/advanced-algorithms.webp",
  },
  session: {
    abbr: "Lớp",
    avatarBg: "bg-gradient-to-br from-rose-600 to-pink-600 text-white",
    gradient: "from-rose-800 via-pink-700 to-slate-800",
    coverUrl: "/course-covers/competitive-class.webp",
  },
  library: {
    abbr: "YT",
    avatarBg: "bg-gradient-to-br from-red-600 to-rose-600 text-white",
    gradient: "from-zinc-800 via-slate-800 to-zinc-900",
    coverUrl: null,
  },
};

function getChannelMeta(input: { courseSlug?: string | null; source?: string; topic?: string }): ChannelMeta {
  if (input.courseSlug && CHANNEL_MAP[input.courseSlug]) {
    return CHANNEL_MAP[input.courseSlug];
  }
  if (input.source === "session") {
    return {
      ...CHANNEL_MAP.session,
      coverUrl: getCourseCoverUrl({ title: input.topic, kind: "session" }) ?? CHANNEL_MAP.session.coverUrl,
    };
  }
  if (input.source === "library") {
    return CHANNEL_MAP.library;
  }
  return {
    ...CHANNEL_MAP.library,
    abbr: "CC",
    avatarBg: "bg-gradient-to-br from-primary to-sky-600 text-primary-foreground",
    coverUrl: getCourseCoverUrl({ title: input.topic }) ?? null,
  };
}

function getWatchPct(video: LearningVideo): number {
  const p = video.progress;
  if (!p) return 0;
  if (p.completed) return 100;
  if (p.seconds <= 0) return 0;
  if (video.durationSeconds && video.durationSeconds > 0) {
    return Math.max(5, Math.min(98, Math.round((p.seconds / video.durationSeconds) * 100)));
  }
  return 35;
}

function getLessonBadge(video: LearningVideo): string | null {
  if (video.lessonOrder && video.lessonOrder > 0) {
    return `Bài ${String(video.lessonOrder).padStart(2, "0")}`;
  }
  return null;
}

function ChannelAvatar({
  meta,
  size = "md",
}: {
  meta: ChannelMeta;
  size?: "sm" | "md" | "lg";
}) {
  const sizeCls = size === "lg" ? "size-10 text-xs" : size === "sm" ? "size-6 text-[9px]" : "size-9 text-[11px]";
  return (
    <div
      aria-hidden="true"
      className={cn(
        "grid shrink-0 place-items-center rounded-full font-extrabold tracking-tight shadow-sm ring-1 ring-black/10 dark:ring-white/10",
        sizeCls,
        meta.avatarBg,
      )}
    >
      {meta.abbr}
    </div>
  );
}

function VideoThumbnail({
  video,
  className,
  compact = false,
  playingNow = false,
}: {
  video: LearningVideo;
  className?: string;
  compact?: boolean;
  playingNow?: boolean;
}) {
  const meta = getChannelMeta(video);
  const completed = Boolean(video.progress?.completed);
  const watchPct = getWatchPct(video);
  const hasDuration = Boolean(video.durationSeconds && video.durationSeconds > 0);
  const lessonLabel = getLessonBadge(video);

  return (
    <div
      className={cn(
        "relative aspect-video shrink-0 overflow-hidden bg-slate-900",
        compact ? "rounded-lg" : "rounded-xl",
        className,
      )}
    >
      {video.youtubeId ? (
        <>
          <div className="grid size-full place-items-center text-slate-500">
            <Film className={compact ? "size-4" : "size-6"} />
          </div>
          <img
            src={youtubeThumbnail(video.youtubeId)}
            alt=""
            loading="lazy"
            className="absolute inset-0 size-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
            onError={(e) => {
              e.currentTarget.hidden = true;
            }}
          />
        </>
      ) : (
        <div className={cn("relative size-full bg-gradient-to-br", meta.gradient)}>
          {meta.coverUrl && (
            <img
              src={meta.coverUrl}
              alt=""
              loading="lazy"
              className="absolute inset-0 size-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
              onError={(e) => {
                e.currentTarget.hidden = true;
              }}
            />
          )}
          <div
            aria-hidden="true"
            className={cn(
              "absolute inset-0",
              compact
                ? "bg-gradient-to-t from-black/75 via-black/30 to-black/20"
                : "bg-gradient-to-t from-black/85 via-black/35 to-black/25",
            )}
          />
          {!compact && (
            <div className="absolute inset-x-3 bottom-7 z-10 pr-12">
              {video.chapter && (
                <p className="truncate text-[10.5px] font-semibold uppercase tracking-wider text-white/75">
                  {video.chapter}
                </p>
              )}
              <p className="line-clamp-2 text-[13px] font-bold leading-tight text-white drop-shadow">
                {video.title}
              </p>
            </div>
          )}
        </div>
      )}

      {/* Top-left lesson number or completed pill */}
      {!compact && (lessonLabel || completed) && (
        <div className="absolute left-2 top-2 z-10 flex items-center gap-1">
          {lessonLabel && (
            <span className="rounded-md bg-black/70 px-1.5 py-0.5 font-mono text-[10.5px] font-bold leading-none text-white backdrop-blur-sm">
              {lessonLabel}
            </span>
          )}
          {completed && (
            <span className="inline-flex items-center gap-0.5 rounded-md bg-emerald-600/95 px-1.5 py-0.5 text-[10px] font-semibold leading-none text-white shadow-sm">
              <Check className="size-2.5" /> Đã xem
            </span>
          )}
        </div>
      )}

      {/* Compact badge for playlist thumbnails */}
      {compact && playingNow && (
        <div className="absolute inset-0 z-10 grid place-items-center bg-black/45">
          <Play className="size-4 fill-white text-white" />
        </div>
      )}
      {compact && !playingNow && lessonLabel && (
        <span className="absolute left-1 top-1 z-10 rounded bg-black/75 px-1 py-0.5 font-mono text-[9px] font-bold leading-none text-white">
          {String(video.lessonOrder).padStart(2, "0")}
        </span>
      )}

      {/* YouTube-style hover play indicator (clean at rest) */}
      {!compact && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-10 grid place-items-center opacity-0 transition-opacity duration-200 group-hover:opacity-100"
        >
          <span className="grid size-11 place-items-center rounded-full bg-black/65 text-white shadow-lg ring-1 ring-white/25 backdrop-blur-sm">
            <Play className="ml-0.5 size-5 fill-white" />
          </span>
        </div>
      )}

      {/* Signature YouTube black duration pill */}
      {hasDuration && (
        <span
          className={cn(
            "absolute z-10 rounded bg-black/80 font-mono font-semibold leading-none text-white backdrop-blur-sm",
            compact ? "bottom-1 right-1 px-1 py-0.5 text-[9.5px]" : "bottom-2 right-2 px-1.5 py-0.5 text-[11px]",
          )}
        >
          {formatDuration(video.durationSeconds)}
        </span>
      )}

      {/* Signature YouTube red watch progress bar */}
      {watchPct > 0 && (
        <div className="absolute inset-x-0 bottom-0 z-20 h-[3px] bg-white/30">
          <div className="h-full bg-red-600 transition-all" style={{ width: `${watchPct}%` }} />
        </div>
      )}
    </div>
  );
}

function VideoFeedCard({
  video,
  collectionId,
}: {
  video: LearningVideo;
  collectionId?: string;
}) {
  const meta = getChannelMeta(video);
  const progressText = video.progress?.completed
    ? "Đã xem"
    : video.progress && video.progress.seconds > 0
      ? `Đang xem ${formatVideoPosition(video.progress.seconds)}`
      : null;
  const hasMeta = Boolean(progressText || getLessonBadge(video) || video.chapter);

  return (
    <Link
      to={videoHref(video.id, collectionId)}
      data-video-card={video.id}
      className="group flex min-w-0 flex-col rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
    >
      <VideoThumbnail video={video} />
      <div className="mt-2.5 flex items-start gap-2.5 px-0.5">
        <ChannelAvatar meta={meta} />
        <div className="min-w-0 flex-1">
          <h3 className="line-clamp-2 text-[14.5px] font-semibold leading-snug text-foreground transition-colors group-hover:text-primary">
            {video.title}
          </h3>
          <p className="mt-1 flex items-center gap-1 truncate text-xs text-muted-foreground">
            <span className="truncate">{video.topic}</span>
            <CheckCircle2 className="size-3 shrink-0 text-muted-foreground/75" aria-hidden="true" />
          </p>
          {hasMeta && (
            <p className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground">
              {progressText && (
                <span
                  className={cn(
                    "shrink-0 font-semibold",
                    video.progress?.completed ? "text-emerald-600 dark:text-emerald-400" : "text-red-600 dark:text-red-400",
                  )}
                >
                  {progressText}
                </span>
              )}
              {progressText && (getLessonBadge(video) || video.chapter) && <span aria-hidden="true" className="shrink-0">·</span>}
              <span className="truncate">{[getLessonBadge(video), video.chapter].filter(Boolean).join(" · ")}</span>
            </p>
          )}
        </div>
      </div>
    </Link>
  );
}

function VideoListRow({
  video,
  collectionId,
}: {
  video: LearningVideo;
  collectionId?: string;
}) {
  const meta = getChannelMeta(video);
  const progressText = video.progress?.completed
    ? "Đã xem"
    : video.progress && video.progress.seconds > 0
      ? `Xem tiếp từ ${formatVideoPosition(video.progress.seconds)}`
      : null;
  const metaParts = [getLessonBadge(video), video.chapter, progressText].filter(Boolean);
  const snippet = video.objectives && video.objectives.length > 0
    ? video.objectives.slice(0, 2).join(" • ")
    : video.description;

  return (
    <Link
      to={videoHref(video.id, collectionId)}
      data-video-row={video.id}
      className="group flex flex-col gap-3 rounded-xl p-1.5 transition-colors hover:bg-muted/50 sm:flex-row sm:gap-4"
    >
      <VideoThumbnail video={video} className="w-full sm:w-[260px] md:w-[310px]" />
      <div className="flex min-w-0 flex-1 flex-col py-0.5">
        <h3 className="line-clamp-2 text-base font-semibold leading-snug text-foreground transition-colors group-hover:text-primary sm:text-[17px]">
          {video.title}
        </h3>
        {metaParts.length > 0 && (
          <p className="mt-1 text-xs text-muted-foreground">{metaParts.join(" · ")}</p>
        )}
        <div className="mt-2.5 flex items-center gap-2 text-xs text-muted-foreground">
          <ChannelAvatar meta={meta} size="sm" />
          <span className="truncate font-medium">{video.topic}</span>
          <CheckCircle2 className="size-3 shrink-0 text-muted-foreground/75" aria-hidden="true" />
        </div>
        {snippet && (
          <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-muted-foreground sm:text-[13px]">
            {snippet}
          </p>
        )}
        {video.progress?.completed && (
          <span className="mt-auto inline-flex w-fit items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 pt-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
            <Check className="size-3" /> Đã hoàn thành
          </span>
        )}
      </div>
    </Link>
  );
}

function PlaylistStripCard({
  collection,
  rows,
  active,
  onSelect,
}: {
  collection: VideoCollection;
  rows: LearningVideo[];
  active: boolean;
  onSelect: () => void;
}) {
  const first = rows[0];
  if (!first) return null;
  const done = rows.filter((v) => v.progress?.completed).length;
  const next = rows.find((v) => !v.progress?.completed) ?? first;
  const pct = rows.length > 0 ? Math.round((done / rows.length) * 100) : 0;
  const meta = getChannelMeta({ courseSlug: collection.courseSlug, source: collection.source, topic: collection.topic });
  const totalLabel = formatTotalHours(collection.totalDurationSeconds);
  const levelLabel = collection.level ? LEVEL_META[collection.level] : null;

  return (
    <div
      className={cn(
        "group relative flex flex-col rounded-xl pt-1.5 transition-all",
        active && "ring-2 ring-primary ring-offset-2 ring-offset-background",
      )}
    >
      {/* YouTube stacked playlist layers */}
      <div aria-hidden="true" className="mx-3 h-1 rounded-t-md bg-muted-foreground/25" />
      <div aria-hidden="true" className="mx-1.5 h-1 rounded-t-md bg-muted-foreground/40" />

      <div className="relative flex flex-1 flex-col overflow-hidden rounded-xl border bg-card">
        <Link to={videoHref(next.id, collection.id)} className="relative block aspect-[16/9] overflow-hidden bg-slate-900">
          {meta.coverUrl ? (
            <img
              src={meta.coverUrl}
              alt=""
              loading="lazy"
              className="size-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
            />
          ) : (
            <div className={cn("size-full bg-gradient-to-br", meta.gradient)} />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent" />
          {/* Iconic YouTube right-side playlist counter overlay */}
          <div className="absolute inset-y-0 right-0 flex w-[38%] flex-col items-center justify-center gap-1 bg-black/75 px-2 text-center text-white backdrop-blur-[2px]">
            <span className="font-mono text-sm font-bold leading-none">{rows.length}</span>
            <ListVideo className="size-4 opacity-90" />
            <span className="text-[10px] font-medium text-white/80">video</span>
          </div>
          <div className="absolute bottom-2 left-2 right-[40%] flex items-center gap-1.5">
            {levelLabel && (
              <span className="rounded bg-black/70 px-1.5 py-0.5 text-[10px] font-bold text-white backdrop-blur-sm">
                {levelLabel}
              </span>
            )}
            {totalLabel && (
              <span className="truncate font-mono text-[10px] font-semibold text-white/90 drop-shadow">
                {totalLabel}
              </span>
            )}
          </div>
          {pct > 0 && (
            <div className="absolute inset-x-0 bottom-0 h-[3px] bg-white/30">
              <div className="h-full bg-red-600" style={{ width: `${pct}%` }} />
            </div>
          )}
        </Link>

        <div className="flex flex-1 flex-col gap-2 p-3">
          <div className="min-w-0">
            <h3 className="line-clamp-1 text-sm font-bold text-foreground">{collection.title}</h3>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {done}/{rows.length} đã xem · {pct}%
            </p>
          </div>
          <div className="mt-auto flex items-center gap-2">
            <Link
              to={videoHref(next.id, collection.id)}
              className="inline-flex h-7 flex-1 items-center justify-center gap-1 rounded-full bg-foreground px-3 text-xs font-semibold text-background transition hover:opacity-90"
            >
              <Play className="size-3 fill-current" />
              {done > 0 && done < rows.length ? "Học tiếp" : "Phát tất cả"}
            </Link>
            <button
              type="button"
              onClick={onSelect}
              className="inline-flex h-7 items-center justify-center rounded-full bg-muted px-3 text-xs font-semibold text-foreground transition hover:bg-muted/80"
            >
              {active ? "Đang lọc" : "Xem DS"}
            </button>
          </div>
        </div>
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
    <div className={cn("mx-auto space-y-4", videoId ? "max-w-[1720px]" : "max-w-[1640px]")}>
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
                <span className="hidden max-w-[300px] truncate text-muted-foreground sm:inline">{video.topic}</span>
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

      {library.isPending && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4" aria-busy="true">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="space-y-2.5">
              <div className="aspect-video animate-pulse rounded-xl bg-muted" />
              <div className="flex gap-2.5">
                <div className="size-9 shrink-0 animate-pulse rounded-full bg-muted" />
                <div className="flex-1 space-y-1.5 pt-0.5">
                  <div className="h-3.5 w-4/5 animate-pulse rounded bg-muted" />
                  <div className="h-3 w-1/2 animate-pulse rounded bg-muted" />
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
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
  const [viewMode, setViewMode] = usePersistedState<ViewMode>("video-library:view", "grid");
  const [statusFilter, setStatusFilter] = useState<WatchStatusFilter>("all");
  const [groupByChap, setGroupByChap] = useState(false);
  const [showPlaylists, setShowPlaylists] = useState(true);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  const normalizedQuery = normalizeVi(search);
  const queryTokens = useMemo(() => normalizedQuery.split(/\s+/).filter(Boolean), [normalizedQuery]);
  const hasSearch = queryTokens.length > 0;

  // Reset pagination whenever filters change
  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [search, topic, statusFilter]);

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

  const activeTopic = topic && topicOptions.some((o) => o.topic === topic) ? topic : "";

  const matchesVideo = (video: LearningVideo) => {
    if (activeTopic && video.topic !== activeTopic) return false;
    if (statusFilter === "completed" && !video.progress?.completed) return false;
    if (statusFilter === "watching" && !(video.progress && video.progress.seconds > 0 && !video.progress.completed)) return false;
    if (statusFilter === "unwatched" && (video.progress?.completed || (video.progress?.seconds ?? 0) > 0)) return false;
    if (!hasSearch) return true;
    const haystack = normalizeVi(`${video.title} ${video.topic} ${video.chapter ?? ""} ${video.description ?? ""} ${(video.objectives ?? []).join(" ")}`);
    return queryTokens.every((tok) => haystack.includes(tok));
  };

  const matchingVideos = useMemo(
    () => data.videos.filter(matchesVideo),
    [data.videos, activeTopic, statusFilter, queryTokens, hasSearch],
  );

  // In default unfiltered "Tất cả" feed, interleave courses round-robin so the
  // YouTube grid showcases all course artworks immediately instead of 24 identical covers.
  const orderedFeed = useMemo(() => {
    if (hasSearch || activeTopic || statusFilter !== "all") return matchingVideos;
    const buckets = new Map<string, LearningVideo[]>();
    for (const v of matchingVideos) {
      const k = v.courseSlug || v.topic || "other";
      let arr = buckets.get(k);
      if (!arr) {
        arr = [];
        buckets.set(k, arr);
      }
      arr.push(v);
    }
    const lists = [...buckets.values()];
    if (lists.length <= 1) return matchingVideos;
    const out: LearningVideo[] = [];
    const maxLen = Math.max(...lists.map((l) => l.length));
    for (let i = 0; i < maxLen; i += 1) {
      for (const list of lists) {
        if (i < list.length) out.push(list[i]);
      }
    }
    return out;
  }, [matchingVideos, hasSearch, activeTopic, statusFilter]);

  const visibleFeed = useMemo(
    () => orderedFeed.slice(0, visibleCount),
    [orderedFeed, visibleCount],
  );

  const chapterGroups = useMemo(
    () => (activeTopic && !hasSearch && groupByChap ? groupByChapter(matchingVideos) : []),
    [activeTopic, hasSearch, groupByChap, matchingVideos],
  );

  const resume = useMemo(
    () =>
      hasSearch || activeTopic || statusFilter !== "all"
        ? []
        : data.videos
            .filter(({ progress }) => progress && progress.seconds > 0 && !progress.completed)
            .sort((a, b) => (b.progress?.updatedAt || "").localeCompare(a.progress?.updatedAt || ""))
            .slice(0, 4),
    [data.videos, hasSearch, activeTopic, statusFilter],
  );

  const stats = useMemo(() => {
    const sumSec = data.videos.reduce((acc, v) => acc + (v.durationSeconds || 0), 0);
    const doneCount = data.videos.filter((v) => v.progress?.completed).length;
    return { totalHours: formatTotalHours(sumSec), doneCount };
  }, [data.videos]);

  return (
    <div className="space-y-5 pb-6">
      {/* YouTube-style Sticky Top Search + Chips Bar */}
      <div className="sticky top-0 z-20 -mx-1 space-y-3 bg-background/95 px-1 pb-2.5 pt-1 backdrop-blur-md">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-red-600 text-white shadow-sm">
              <Play className="ml-0.5 size-4 fill-white" />
            </span>
            <div className="min-w-0">
              <h1 className="truncate text-lg font-bold leading-tight tracking-tight">Thư viện video</h1>
              <p className="truncate text-xs text-muted-foreground">
                {data.videos.length} video · {data.collections.length} khóa học
                {stats.totalHours ? ` · ${stats.totalHours}` : ""}
                {stats.doneCount > 0 ? ` · Đã xem ${stats.doneCount}` : ""}
              </p>
            </div>
          </div>

          {/* Centered YouTube Pill Search */}
          <label className="relative flex w-full items-center overflow-hidden rounded-full border border-border bg-muted/35 shadow-sm transition-colors focus-within:border-primary focus-within:bg-background md:max-w-xl">
            <span className="sr-only">Tìm video</span>
            <Search className="pointer-events-none ml-4 size-4 shrink-0 text-muted-foreground" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm video bài giảng (VD: vòng lặp, BFS, Quy hoạch động, Segment Tree)..."
              className="h-10 min-w-0 flex-1 bg-transparent px-3 text-sm outline-none placeholder:text-muted-foreground"
            />
            {search && (
              <button
                type="button"
                aria-label="Xóa tìm kiếm"
                onClick={() => setSearch("")}
                className="mr-1 grid size-7 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <X className="size-3.5" />
              </button>
            )}
            <span
              aria-hidden="true"
              className="hidden h-10 items-center border-l border-border bg-muted/70 px-4 text-muted-foreground sm:flex"
            >
              <Search className="size-4" />
            </span>
          </label>

          {/* Right View Mode Toggle */}
          <div className="flex shrink-0 items-center justify-end gap-1.5">
            <div className="inline-flex rounded-full border bg-muted/40 p-0.5" role="group" aria-label="Kiểu hiển thị">
              <button
                type="button"
                data-view-mode="grid"
                aria-pressed={viewMode === "grid"}
                onClick={() => setViewMode("grid")}
                className={cn(
                  "inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-semibold transition",
                  viewMode === "grid" ? "bg-foreground text-background shadow-sm" : "text-muted-foreground hover:text-foreground",
                )}
              >
                <Grid2x2 className="size-3.5" /> Lưới
              </button>
              <button
                type="button"
                data-view-mode="list"
                aria-pressed={viewMode === "list"}
                onClick={() => setViewMode("list")}
                className={cn(
                  "inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-semibold transition",
                  viewMode === "list" ? "bg-foreground text-background shadow-sm" : "text-muted-foreground hover:text-foreground",
                )}
              >
                <List className="size-3.5" /> Danh sách
              </button>
            </div>
          </div>
        </div>

        {/* Iconic YouTube Category & Status Chip Strip */}
        <div
          className="flex items-center gap-2 overflow-x-auto pb-0.5 [scrollbar-width:none]"
          role="tablist"
          aria-label="Lọc video"
        >
          <button
            type="button"
            role="tab"
            aria-selected={!activeTopic && statusFilter === "all" && !hasSearch}
            onClick={() => {
              setTopic("");
              setStatusFilter("all");
              setSearch("");
            }}
            className={cn(
              "shrink-0 rounded-lg px-3 py-1.5 text-xs font-semibold transition",
              !activeTopic && statusFilter === "all" && !hasSearch
                ? "bg-foreground text-background"
                : "bg-muted/85 text-foreground hover:bg-muted",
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
                data-topic-chip={item.topic}
                aria-selected={selected}
                onClick={() => setTopic(selected ? "" : item.topic)}
                className={cn(
                  "shrink-0 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-semibold transition",
                  selected
                    ? "bg-foreground text-background"
                    : "bg-muted/85 text-foreground hover:bg-muted",
                )}
              >
                {item.topic} <span className="opacity-70">({item.count})</span>
              </button>
            );
          })}

          <span aria-hidden="true" className="mx-0.5 h-5 w-px shrink-0 bg-border" />

          {(
            [
              { id: "watching", label: "Đang xem" },
              { id: "completed", label: "Đã xem" },
              { id: "unwatched", label: "Chưa xem" },
            ] as const
          ).map((st) => {
            const active = statusFilter === st.id;
            return (
              <button
                key={st.id}
                type="button"
                onClick={() => setStatusFilter(active ? "all" : st.id)}
                className={cn(
                  "shrink-0 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-semibold transition",
                  active
                    ? "bg-red-600 text-white"
                    : "border border-border/70 bg-background text-muted-foreground hover:bg-muted hover:text-foreground",
                )}
              >
                {st.label}
              </button>
            );
          })}

          {!hasSearch && (
            <>
              <span aria-hidden="true" className="mx-0.5 hidden h-5 w-px shrink-0 bg-border sm:block" />
              {QUICK_TOPICS.map((chip) => (
                <button
                  key={chip}
                  type="button"
                  onClick={() => setSearch(chip)}
                  className="hidden shrink-0 whitespace-nowrap rounded-lg bg-primary/10 px-2.5 py-1.5 text-xs font-medium text-primary transition hover:bg-primary/20 sm:inline-flex"
                >
                  #{chip}
                </button>
              ))}
            </>
          )}
        </div>
      </div>

      {/* Continue Watching Shelf */}
      {resume.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-base font-bold tracking-tight">
              <Clock className="size-4 text-red-600" /> Tiếp tục xem
            </h2>
          </div>
          <div className="grid grid-cols-1 gap-x-4 gap-y-5 sm:grid-cols-2 lg:grid-cols-4">
            {resume.map((video) => (
              <VideoFeedCard
                key={video.id}
                video={video}
                collectionId={videoCollectionMap.get(video.id)}
              />
            ))}
          </div>
        </section>
      )}

      {/* Main YouTube Video Feed — EVERY video listed right out! */}
      <section className="space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-bold tracking-tight">
            {hasSearch
              ? `Kết quả cho "${search}" (${matchingVideos.length})`
              : activeTopic
                ? `${activeTopic} (${matchingVideos.length} video)`
                : statusFilter === "completed"
                  ? `Video đã xem (${matchingVideos.length})`
                  : statusFilter === "watching"
                    ? `Video đang xem (${matchingVideos.length})`
                    : statusFilter === "unwatched"
                      ? `Video chưa xem (${matchingVideos.length})`
                      : `Tất cả video bài giảng (${matchingVideos.length})`}
          </h2>
          <div className="flex items-center gap-2">
            {activeTopic && !hasSearch && (
              <button
                type="button"
                onClick={() => setGroupByChap((v) => !v)}
                className={cn(
                  "inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition",
                  groupByChap
                    ? "border-primary bg-primary/10 text-primary"
                    : "border-border bg-background text-muted-foreground hover:text-foreground",
                )}
              >
                <Layers className="size-3.5" /> Xếp theo chương
              </button>
            )}
            {(hasSearch || activeTopic || statusFilter !== "all") && (
              <button
                type="button"
                onClick={() => {
                  setSearch("");
                  setTopic("");
                  setStatusFilter("all");
                }}
                className="text-xs font-semibold text-primary hover:underline"
              >
                Xóa bộ lọc
              </button>
            )}
          </div>
        </div>

        {matchingVideos.length === 0 ? (
          <div className="rounded-2xl border border-dashed bg-card p-10 text-center">
            <Film className="mx-auto mb-2 size-8 text-muted-foreground/60" />
            <p className="text-sm font-semibold text-foreground">Không tìm thấy video phù hợp.</p>
            <p className="mt-1 text-xs text-muted-foreground">
              Thử từ khóa ngắn hơn như &ldquo;vong lap&rdquo;, &ldquo;mang&rdquo;, &ldquo;DFS&rdquo;, &ldquo;DP&rdquo; hoặc chọn &ldquo;Tất cả&rdquo;.
            </p>
          </div>
        ) : chapterGroups.length > 0 ? (
          <div className="space-y-6">
            {chapterGroups.map((group) => (
              <div key={group.chapter} className="space-y-3">
                <div className="flex items-center justify-between border-b pb-1.5">
                  <h3 className="text-sm font-bold text-foreground">{group.chapter}</h3>
                  <span className="text-xs text-muted-foreground">{group.videos.length} bài</span>
                </div>
                {viewMode === "list" ? (
                  <div className="space-y-3" data-video-feed-list>
                    {group.videos.map((v) => (
                      <VideoListRow key={v.id} video={v} collectionId={videoCollectionMap.get(v.id)} />
                    ))}
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-x-4 gap-y-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4" data-video-feed-grid>
                    {group.videos.map((v) => (
                      <VideoFeedCard key={v.id} video={v} collectionId={videoCollectionMap.get(v.id)} />
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        ) : viewMode === "list" ? (
          <div className="space-y-3" data-video-feed-list>
            {visibleFeed.map((v) => (
              <VideoListRow key={v.id} video={v} collectionId={videoCollectionMap.get(v.id)} />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-x-4 gap-y-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4" data-video-feed-grid>
            {visibleFeed.map((v) => (
              <VideoFeedCard key={v.id} video={v} collectionId={videoCollectionMap.get(v.id)} />
            ))}
          </div>
        )}

        {/* Pagination Controls */}
        {chapterGroups.length === 0 && visibleCount < matchingVideos.length && (
          <div className="flex flex-wrap items-center justify-center gap-2.5 pt-3">
            <Button
              type="button"
              variant="outline"
              className="rounded-full px-5"
              onClick={() => setVisibleCount((c) => c + PAGE_SIZE)}
            >
              Xem thêm video ({matchingVideos.length - visibleCount} còn lại)
            </Button>
            <Button
              type="button"
              variant="ghost"
              className="rounded-full px-4 text-xs"
              onClick={() => setVisibleCount(matchingVideos.length)}
            >
              Hiện tất cả ({matchingVideos.length})
            </Button>
          </div>
        )}
      </section>

      {/* Compact YouTube Playlists Shelf (secondary below main video feed) */}
      {!hasSearch && data.collections.length > 0 && (
        <section className="space-y-3 border-t pt-5">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-base font-bold tracking-tight">
              <ListVideo className="size-4 text-primary" /> Danh sách phát khóa học ({data.collections.length})
            </h2>
            <button
              type="button"
              onClick={() => setShowPlaylists((v) => !v)}
              className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              {showPlaylists ? (
                <>
                  Thu gọn <ChevronUp className="size-3.5" />
                </>
              ) : (
                <>
                  Mở rộng <ChevronDown className="size-3.5" />
                </>
              )}
            </button>
          </div>
          {showPlaylists && (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {data.collections.map((collection) => {
                const rows = collection.videoIds.flatMap((id) => {
                  const v = byId.get(id);
                  return v ? [v] : [];
                });
                return (
                  <PlaylistStripCard
                    key={collection.id}
                    collection={collection}
                    rows={rows}
                    active={activeTopic === collection.topic}
                    onSelect={() => {
                      setTopic(activeTopic === collection.topic ? "" : collection.topic);
                      window.scrollTo({ top: 0, behavior: "smooth" });
                    }}
                  />
                );
              })}
            </div>
          )}
        </section>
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
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [saveFailed, setSaveFailed] = useState(false);
  const [playlistFilter, setPlaylistFilter] = useState("");
  const [descExpanded, setDescExpanded] = useState(false);
  const [theaterMode, setTheaterMode] = usePersistedState("video-library:theater", false);
  const [autoPlayNext, setAutoPlayNext] = usePersistedState("video-library:autoplay", true);
  const [countdown, setCountdown] = useState<number | null>(null);

  const meta = getChannelMeta(video);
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

  // Auto-play countdown timer when current video ends
  useEffect(() => {
    if (countdown === null || !next) return;
    if (countdown <= 0) {
      navigate(videoHref(next.id, collection?.id));
      return;
    }
    const timer = window.setTimeout(() => setCountdown((c) => (c === null ? null : c - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [countdown, next, collection?.id, navigate]);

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

  // YouTube-style Up Next recommendations from OTHER courses/topics
  const recommendations = useMemo(() => {
    const inQueue = new Set(queue.map((q) => q.id));
    inQueue.add(video.id);
    const others = data.videos.filter((v) => !inQueue.has(v.id));
    return others.slice(0, 6);
  }, [data.videos, queue, video.id]);

  const videoCollectionMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const col of data.collections) {
      for (const vid of col.videoIds) {
        if (!map.has(vid)) map.set(vid, col.id);
      }
    }
    return map;
  }, [data.collections]);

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

  const handleVideoEnded = () => {
    if (autoPlayNext && next) {
      setCountdown(5);
    }
  };

  const playerNode = (
    <div className="relative">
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
          poster={meta.coverUrl ?? undefined}
          resumeAt={video.progress?.completed ? 0 : video.progress?.seconds}
          onPosition={savePosition}
          onEnded={handleVideoEnded}
          theaterMode={theaterMode}
          onToggleTheater={() => setTheaterMode((v) => !v)}
        />
      ) : (
        <div className="grid aspect-video place-items-center rounded-xl border border-dashed bg-card text-sm text-muted-foreground">
          Video chưa có nguồn phát.
        </div>
      )}

      {/* YouTube-style Auto-Play Next Countdown Overlay */}
      {countdown !== null && next && (
        <div
          data-autoplay-overlay
          className="absolute inset-0 z-30 flex items-center justify-center rounded-xl bg-black/80 p-6 text-white backdrop-blur-sm"
        >
          <div className="w-full max-w-sm space-y-3 text-center">
            <p className="text-xs font-semibold uppercase tracking-wider text-white/75">
              Bài tiếp theo sau {countdown} giây
            </p>
            <p className="line-clamp-2 text-lg font-bold leading-snug">{next.title}</p>
            <div className="flex items-center justify-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setCountdown(null)}
                className="rounded-full bg-white/15 px-4 py-2 text-xs font-semibold text-white transition hover:bg-white/25"
              >
                Hủy
              </button>
              <Link
                to={videoHref(next.id, collection?.id)}
                className="inline-flex items-center gap-1.5 rounded-full bg-red-600 px-5 py-2 text-xs font-semibold text-white transition hover:bg-red-500"
              >
                <Play className="size-3.5 fill-white" /> Phát ngay
              </Link>
            </div>
          </div>
        </div>
      )}
    </div>
  );

  const infoAndDescriptionNode = (
    <div className="space-y-3.5">
      <h1 className="break-words text-lg font-bold tracking-tight sm:text-xl lg:text-[22px]">{video.title}</h1>

      {/* YouTube Channel + Rounded Action Pills Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <ChannelAvatar meta={meta} size="lg" />
          <div className="min-w-0">
            <p className="flex items-center gap-1 truncate text-sm font-bold text-foreground">
              <span className="truncate">{video.topic}</span>
              <CheckCircle2 className="size-3.5 shrink-0 text-muted-foreground" />
            </p>
            <p className="truncate text-xs text-muted-foreground">
              {collection && currentIdx >= 0
                ? `Bài ${currentIdx + 1}/${queue.length}${video.chapter ? ` · ${video.chapter}` : ""}`
                : video.chapter || "Thư viện bài giảng CodeClass"}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {prev && (
            <Link
              to={videoHref(prev.id, collection?.id)}
              className="inline-flex h-9 items-center gap-1.5 rounded-full bg-muted/85 px-3.5 text-xs font-semibold text-foreground transition hover:bg-muted"
            >
              <ArrowLeft className="size-3.5" /> Trước
            </Link>
          )}
          {next && (
            <Link
              to={videoHref(next.id, collection?.id)}
              className="inline-flex h-9 items-center gap-1.5 rounded-full bg-foreground px-4 text-xs font-semibold text-background transition hover:opacity-90"
            >
              Tiếp theo <ArrowRight className="size-3.5" />
            </Link>
          )}
          <button
            type="button"
            onClick={() => savePosition(video.progress?.seconds ?? 0, true, false)}
            className={cn(
              "inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold transition",
              video.progress?.completed
                ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                : "bg-muted/85 text-foreground hover:bg-muted",
            )}
          >
            <Check className="size-3.5" />
            {video.progress?.completed ? "Đã xem" : "Đánh dấu đã xem"}
          </button>
          {video.sessionLink ? (
            <Link
              to={video.sessionLink}
              className="inline-flex h-9 items-center gap-1.5 rounded-full bg-muted/85 px-3.5 text-xs font-semibold text-foreground transition hover:bg-muted"
            >
              Mở buổi học <ExternalLink className="size-3.5" />
            </Link>
          ) : video.courseLink ? (
            <Link
              to={video.courseLink}
              className="inline-flex h-9 items-center gap-1.5 rounded-full bg-muted/85 px-3.5 text-xs font-semibold text-foreground transition hover:bg-muted"
            >
              <BookOpen className="size-3.5" /> Mở khóa học &amp; bài tập
            </Link>
          ) : null}
          {!video.youtubeId && video.videoUrl && (
            <button
              type="button"
              data-theater-toggle
              onClick={() => setTheaterMode((v) => !v)}
              className={cn(
                "hidden h-9 items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold transition xl:inline-flex",
                theaterMode
                  ? "bg-red-600/15 text-red-600 dark:text-red-400"
                  : "bg-muted/85 text-foreground hover:bg-muted",
              )}
            >
              <RectangleHorizontal className="size-3.5" />
              {theaterMode ? "Thu gọn" : "Rạp chiếu"}
            </button>
          )}
        </div>
      </div>

      {/* Collapsible YouTube Description Box */}
      <section className="rounded-xl bg-muted/55 p-3.5 text-sm">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-semibold text-foreground">
          {video.durationSeconds ? <span>{formatDuration(video.durationSeconds)}</span> : null}
          {video.chapter && (
            <>
              <span className="text-muted-foreground">·</span>
              <span>{video.chapter}</span>
            </>
          )}
          <span className="text-muted-foreground">·</span>
          <span>{video.topic}</span>
        </div>

        {video.objectives && video.objectives.length > 0 ? (
          <div className="mt-2.5 space-y-1.5">
            <p className="text-xs font-semibold text-muted-foreground">Mục tiêu bài học</p>
            <ul className="space-y-1.5 text-sm text-foreground/90">
              {(descExpanded ? video.objectives : video.objectives.slice(0, 3)).map((obj, idx) => (
                <li key={idx} className="flex items-start gap-2">
                  <span className="mt-2 size-1.5 shrink-0 rounded-full bg-red-600/80" />
                  <span className="leading-relaxed">{obj}</span>
                </li>
              ))}
            </ul>
            {video.objectives.length > 3 && (
              <button
                type="button"
                onClick={() => setDescExpanded((v) => !v)}
                className="mt-1 text-xs font-semibold text-foreground hover:underline"
              >
                {descExpanded ? "Thu gọn" : `Xem thêm (${video.objectives.length - 3} mục)`}
              </button>
            )}
          </div>
        ) : video.description ? (
          <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-foreground/90">
            {video.description}
          </p>
        ) : (
          <p className="mt-1.5 text-xs text-muted-foreground">
            Sử dụng phím Space/K để phát/dừng, J/L hoặc mũi tên để tua 10 giây, F toàn màn hình, T chế độ rạp chiếu.
          </p>
        )}
      </section>

      {saveFailed && <p role="status" className="text-sm text-destructive">Chưa lưu được tiến độ.</p>}
    </div>
  );

  const sidebarNode = (
    <aside className="min-w-0 space-y-5">
      {collection && (
        <div className="overflow-hidden rounded-xl border bg-card shadow-sm">
          <header className="space-y-2 border-b bg-muted/25 p-3.5">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <h2 className="truncate text-sm font-bold">{collection.title}</h2>
                <p className="text-xs text-muted-foreground">
                  {completedCount}/{queue.length} đã xem
                  {collection.totalDurationSeconds ? ` · ${formatTotalHours(collection.totalDurationSeconds)}` : ""}
                </p>
              </div>
              <label className="flex shrink-0 cursor-pointer items-center gap-1.5 text-[11px] font-medium text-muted-foreground">
                <input
                  type="checkbox"
                  checked={autoPlayNext}
                  onChange={(e) => setAutoPlayNext(e.target.checked)}
                  className="size-3.5 rounded accent-red-600"
                />
                <span>Tự phát tiếp</span>
              </label>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-muted">
              <div
                className="h-full rounded-full bg-red-600 transition-all"
                style={{ width: `${queue.length > 0 ? Math.round((completedCount / queue.length) * 100) : 0}%` }}
              />
            </div>
            {queue.length > 6 && (
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
                <Input
                  className="h-8 rounded-full bg-background pl-8 pr-7 text-xs"
                  placeholder="Tìm nhanh trong khóa..."
                  value={playlistFilter}
                  onChange={(e) => setPlaylistFilter(e.target.value)}
                />
                {playlistFilter && (
                  <button
                    type="button"
                    aria-label="Xóa lọc danh sách"
                    onClick={() => setPlaylistFilter("")}
                    className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:text-foreground"
                  >
                    <X className="size-3" />
                  </button>
                )}
              </div>
            )}
          </header>

          <div className="max-h-[540px] overflow-y-auto">
            {playlistGroups.length === 0 ? (
              <p className="p-4 text-center text-xs text-muted-foreground">Không có bài khớp &ldquo;{playlistFilter}&rdquo;.</p>
            ) : (
              playlistGroups.map((group) => (
                <div key={group.chapter}>
                  <div className="sticky top-0 z-10 border-b bg-muted/90 px-3 py-1.5 text-[11px] font-semibold text-muted-foreground backdrop-blur-sm">
                    {group.chapter}
                  </div>
                  <ol className="divide-y divide-border/50">
                    {group.videos.map((item) => {
                      const active = item.id === video.id;
                      return (
                        <li key={item.id}>
                          <Link
                            to={videoHref(item.id, collection.id)}
                            aria-current={active ? "page" : undefined}
                            className={cn(
                              "group flex min-w-0 items-center gap-2.5 px-2.5 py-2 transition hover:bg-muted/60",
                              active && "bg-primary/10",
                            )}
                          >
                            <VideoThumbnail video={item} compact playingNow={active} className="w-[112px]" />
                            <div className="min-w-0 flex-1">
                              <p
                                className={cn(
                                  "line-clamp-2 text-[13px] leading-snug",
                                  active ? "font-bold text-primary" : "font-medium text-foreground group-hover:text-primary",
                                )}
                              >
                                {item.title}
                              </p>
                              <div className="mt-1 flex items-center gap-1.5 text-[11px] text-muted-foreground">
                                {item.durationSeconds ? (
                                  <span className="font-mono">{formatDuration(item.durationSeconds)}</span>
                                ) : null}
                                {item.progress?.completed && (
                                  <span className="inline-flex items-center gap-0.5 font-semibold text-emerald-600 dark:text-emerald-400">
                                    <Check className="size-3" /> Đã xem
                                  </span>
                                )}
                              </div>
                            </div>
                          </Link>
                        </li>
                      );
                    })}
                  </ol>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* YouTube-style Up Next Recommendations */}
      {recommendations.length > 0 && (
        <div className="space-y-2.5">
          <h3 className="text-sm font-bold text-foreground">Đề xuất từ khóa khác</h3>
          <div className="space-y-2.5">
            {recommendations.map((rec) => (
              <Link
                key={rec.id}
                to={videoHref(rec.id, videoCollectionMap.get(rec.id))}
                className="group flex items-start gap-2.5 rounded-xl p-1 transition hover:bg-muted/50"
              >
                <VideoThumbnail video={rec} compact className="w-[144px]" />
                <div className="min-w-0 flex-1 py-0.5">
                  <p className="line-clamp-2 text-[13px] font-semibold leading-snug text-foreground group-hover:text-primary">
                    {rec.title}
                  </p>
                  <p className="mt-1 truncate text-[11px] text-muted-foreground">{rec.topic}</p>
                  {rec.chapter && (
                    <p className="truncate text-[11px] text-muted-foreground">{rec.chapter}</p>
                  )}
                </div>
              </Link>
            ))}
          </div>
        </div>
      )}
    </aside>
  );

  if (theaterMode && !video.youtubeId && video.videoUrl) {
    return (
      <div className="space-y-5 pb-6" data-theater-active="true">
        <div className="-mx-2 overflow-hidden rounded-2xl bg-black px-0 sm:mx-0">
          <div className="mx-auto max-w-[1380px]">{playerNode}</div>
        </div>
        <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_400px]">
          <article className="min-w-0">{infoAndDescriptionNode}</article>
          {sidebarNode}
        </div>
      </div>
    );
  }

  return (
    <div className="grid items-start gap-6 pb-6 xl:grid-cols-[minmax(0,1fr)_400px]" data-theater-active="false">
      <article className="min-w-0 space-y-4">
        {playerNode}
        {infoAndDescriptionNode}
      </article>
      {sidebarNode}
    </div>
  );
}
