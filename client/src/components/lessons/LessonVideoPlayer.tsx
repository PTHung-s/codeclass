import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, ChevronUp, Clock, ExternalLink, Play, Video } from "lucide-react";
import { cn } from "../../lib/utils";

export interface LessonVideoData {
  url?: string;
  youtubeId?: string;
  title?: string;
  durationSeconds?: number | null;
  transcript?: string;
  chapters?: Array<{ title: string; startSeconds: number }>;
}

export type ParsedVideoSource =
  | { kind: "youtube"; youtubeId: string; embedBase: string; watchUrl: string }
  | { kind: "html5"; src: string }
  | { kind: "iframe"; embedUrl: string };

const YOUTUBE_HOSTS = new Set([
  "youtube.com",
  "www.youtube.com",
  "m.youtube.com",
  "youtube-nocookie.com",
  "www.youtube-nocookie.com",
  "youtu.be",
]);

export function extractYouTubeId(raw: string): string | null {
  const trimmed = raw.trim();
  if (/^[A-Za-z0-9_-]{11}$/.test(trimmed)) return trimmed;
  try {
    const u = new URL(trimmed);
    if (!YOUTUBE_HOSTS.has(u.hostname.toLowerCase())) return null;
    const parts = u.pathname.split("/").filter(Boolean);
    let id: string | null = null;
    if (u.hostname.toLowerCase() === "youtu.be") {
      id = parts[0] || null;
    } else if (parts[0] === "watch") {
      id = u.searchParams.get("v");
    } else if (["embed", "shorts", "live", "v"].includes(parts[0] || "")) {
      id = parts[1] || null;
    }
    return id && /^[A-Za-z0-9_-]{11}$/.test(id) ? id : null;
  } catch {
    return null;
  }
}

export function parseLessonVideoSource(video?: LessonVideoData | null): ParsedVideoSource | null {
  if (!video) return null;
  const ytFromField = video.youtubeId ? extractYouTubeId(video.youtubeId) : null;
  const rawUrl = (video.url || "").trim();
  const ytId = ytFromField || (rawUrl ? extractYouTubeId(rawUrl) : null);

  if (ytId) {
    return {
      kind: "youtube",
      youtubeId: ytId,
      embedBase: `https://www.youtube-nocookie.com/embed/${ytId}`,
      watchUrl: `https://www.youtube.com/watch?v=${ytId}`,
    };
  }
  if (!rawUrl) return null;
  if (/\.(mp4|webm|ogg|m4v)(\?.*)?$/i.test(rawUrl) || rawUrl.startsWith("/uploads/")) {
    return { kind: "html5", src: rawUrl };
  }
  return { kind: "iframe", embedUrl: rawUrl };
}

function formatDuration(sec?: number | null): string | null {
  if (!sec || sec <= 0) return null;
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

const SPEEDS = [0.75, 1, 1.25, 1.5, 2];

export default function LessonVideoPlayer({
  video,
  lessonTitle,
  lessonKey,
  isOpeningSlide,
}: {
  video?: LessonVideoData | null;
  lessonTitle: string;
  lessonKey: string;
  /** True on Slide 0 -> expanded by default; slides 1+ auto-collapse to a compact 1-line pill */
  isOpeningSlide: boolean;
}) {
  const parsed = useMemo(() => parseLessonVideoSource(video), [video]);
  const [expanded, setExpanded] = useState(isOpeningSlide);
  const [startSeconds, setStartSeconds] = useState<number | null>(null);
  const [autoPlayRequested, setAutoPlayRequested] = useState(false);
  const [speed, setSpeed] = useState(1);
  const html5Ref = useRef<HTMLVideoElement | null>(null);

  // Auto-expand on opening slide, auto-collapse on subsequent slides so code/viz gets full space
  useEffect(() => {
    setExpanded(isOpeningSlide);
    setAutoPlayRequested(false);
  }, [lessonKey, isOpeningSlide]);

  // Reset jump timestamp when switching lessons
  useEffect(() => {
    setStartSeconds(null);
  }, [lessonKey]);

  // Restore saved timestamp (and auto-play when clicked from collapsed pill) for HTML5 video
  useEffect(() => {
    if (!expanded || parsed?.kind !== "html5") return;
    const el = html5Ref.current;
    if (!el) return;
    el.playbackRate = speed;
    try {
      const saved = Number(localStorage.getItem(`lesson_video_pos_${lessonKey}`) || "0");
      if (saved > 3 && el.currentTime < 1) {
        const onMeta = () => {
          if (el.duration && saved < el.duration - 5) el.currentTime = saved;
        };
        if (el.readyState >= 1) onMeta();
        else el.addEventListener("loadedmetadata", onMeta, { once: true });
      }
    } catch {
      /* ignore storage errors */
    }
    if (autoPlayRequested) {
      void el.play().catch(() => {});
      setAutoPlayRequested(false);
    }
  }, [expanded, parsed?.kind, lessonKey, speed, autoPlayRequested]);

  if (!parsed) return null;

  const durationLabel = formatDuration(video?.durationSeconds);
  const displayTitle = video?.title || lessonTitle;
  const chapters = video?.chapters || [];

  const youtubeEmbedSrc =
    parsed.kind === "youtube"
      ? `${parsed.embedBase}?rel=0&modestbranding=1${
          startSeconds && startSeconds > 0 ? `&start=${Math.floor(startSeconds)}` : ""
        }${autoPlayRequested ? "&autoplay=1" : ""}`
      : "";

  const handleChapterClick = (sec: number) => {
    setExpanded(true);
    if (parsed.kind === "html5" && html5Ref.current) {
      html5Ref.current.currentTime = sec;
      void html5Ref.current.play().catch(() => {});
    } else {
      setStartSeconds(sec);
      setAutoPlayRequested(true);
    }
  };

  if (!expanded) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-primary/25 bg-primary/[0.05] px-3.5 py-2.5 transition-colors hover:border-primary/40 dark:bg-primary/[0.08]">
        <button
          type="button"
          onClick={() => {
            setExpanded(true);
            setAutoPlayRequested(true);
          }}
          className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
        >
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground shadow-sm">
            <Play className="h-3.5 w-3.5 fill-current" />
          </span>
          <span className="min-w-0">
            <span className="block truncate text-xs font-bold text-foreground">
              Video giảng bài: {displayTitle}
            </span>
            <span className="block text-[11px] text-muted-foreground">
              Bấm để mở video ngay trên trang{durationLabel ? ` · ${durationLabel}` : ""}
            </span>
          </span>
        </button>

        <div className="flex items-center gap-1.5">
          {parsed.kind === "youtube" && (
            <a
              href={parsed.watchUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 rounded-md border border-border bg-card px-2 py-1 text-[11px] font-semibold text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              title="Mở trên YouTube"
            >
              <ExternalLink className="h-3 w-3" /> YouTube
            </a>
          )}
          <button
            type="button"
            onClick={() => setExpanded(true)}
            className="inline-flex items-center gap-1 rounded-md bg-primary px-2.5 py-1 text-[11px] font-semibold text-primary-foreground transition-opacity hover:opacity-90"
          >
            Xem <ChevronDown className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-xl border border-border bg-card shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-muted/40 px-3.5 py-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-primary/15 text-primary">
            <Video className="h-3.5 w-3.5" />
          </span>
          <span className="truncate text-xs font-bold text-foreground">
            Video giảng bài: {displayTitle}
          </span>
          {durationLabel && (
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-muted px-2 py-0.5 font-mono text-[10px] font-semibold text-muted-foreground">
              <Clock className="h-2.5 w-2.5" /> {durationLabel}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          {parsed.kind === "html5" && (
            <button
              type="button"
              onClick={() => {
                const next = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length];
                setSpeed(next);
                if (html5Ref.current) html5Ref.current.playbackRate = next;
              }}
              className="rounded-md border border-border bg-card px-2 py-1 font-mono text-[11px] font-semibold text-muted-foreground hover:bg-muted hover:text-foreground"
              title="Đổi tốc độ phát"
            >
              {speed}x
            </button>
          )}
          {parsed.kind === "youtube" && (
            <a
              href={parsed.watchUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 rounded-md border border-border bg-card px-2 py-1 text-[11px] font-semibold text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              <ExternalLink className="h-3 w-3" /> YouTube
            </a>
          )}
          <button
            type="button"
            onClick={() => setExpanded(false)}
            className="inline-flex items-center gap-1 rounded-md border border-border bg-card px-2 py-1 text-[11px] font-semibold text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            Thu gọn <ChevronUp className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div className="aspect-video w-full bg-slate-950">
        {parsed.kind === "youtube" ? (
          <iframe
            key={youtubeEmbedSrc}
            src={youtubeEmbedSrc}
            title={displayTitle}
            className="h-full w-full"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
            referrerPolicy="strict-origin-when-cross-origin"
            allowFullScreen
          />
        ) : parsed.kind === "html5" ? (
          <video
            key={parsed.src}
            ref={html5Ref}
            src={parsed.src}
            controls
            playsInline
            preload="metadata"
            className="h-full w-full"
            onPause={(e) => {
              const sec = Math.floor(e.currentTarget.currentTime);
              if (sec > 0) {
                try {
                  localStorage.setItem(`lesson_video_pos_${lessonKey}`, String(sec));
                } catch {
                  /* ignore */
                }
              }
            }}
            onTimeUpdate={(e) => {
              const sec = Math.floor(e.currentTarget.currentTime);
              if (sec > 0 && sec % 3 === 0) {
                try {
                  localStorage.setItem(`lesson_video_pos_${lessonKey}`, String(sec));
                } catch {
                  /* ignore */
                }
              }
            }}
          />
        ) : (
          <iframe
            src={parsed.embedUrl}
            title={displayTitle}
            className="h-full w-full"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
          />
        )}
      </div>

      {chapters.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 border-t border-border bg-muted/25 px-3.5 py-2">
          <span className="text-[11px] font-semibold text-muted-foreground">Mốc bài:</span>
          {chapters.map((ch, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => handleChapterClick(ch.startSeconds)}
              className={cn(
                "inline-flex items-center gap-1 rounded-md border border-border bg-card px-2 py-0.5 text-[11px] font-medium text-foreground transition-colors hover:border-primary/50 hover:bg-primary/10 hover:text-primary",
                startSeconds === ch.startSeconds && "border-primary bg-primary/10 text-primary",
              )}
            >
              <span className="font-mono text-[10px] text-primary">
                {formatDuration(ch.startSeconds) || "0:00"}
              </span>
              <span>{ch.title}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
