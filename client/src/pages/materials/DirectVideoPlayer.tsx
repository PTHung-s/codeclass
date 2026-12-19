import { useEffect, useRef, useState } from "react";
import {
  Loader2,
  Maximize,
  Minimize,
  Pause,
  PictureInPicture2,
  Play,
  RectangleHorizontal,
  RotateCcw,
  RotateCw,
  Volume2,
  VolumeX,
} from "lucide-react";
import { formatDuration } from "./learningVideos";

const SPEEDS = [0.75, 1, 1.25, 1.5, 2];

export default function DirectVideoPlayer({
  src,
  title,
  poster,
  resumeAt = 0,
  onPosition,
  onEnded,
  theaterMode = false,
  onToggleTheater,
}: {
  src: string;
  title: string;
  poster?: string;
  resumeAt?: number;
  onPosition?: (seconds: number, completed: boolean, leaving: boolean) => void;
  onEnded?: () => void;
  theaterMode?: boolean;
  onToggleTheater?: () => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const onPosRef = useRef(onPosition);
  onPosRef.current = onPosition;
  const onEndedRef = useRef(onEnded);
  onEndedRef.current = onEnded;
  const lastSavedRef = useRef(0);
  const completedSentRef = useRef(false);
  const appliedResumeRef = useRef(false);

  const [ready, setReady] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reportProgress = (forceCompleted = false, leaving = false) => {
    const el = videoRef.current;
    if (!el || !Number.isFinite(el.currentTime) || el.currentTime < 0) return;
    const seconds = Math.floor(el.currentTime);
    const dur = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : 0;
    const completed = forceCompleted || (dur > 0 && el.currentTime / dur >= 0.9);
    if (completed) completedSentRef.current = true;
    if (seconds > 0 || completed) {
      onPosRef.current?.(seconds, completed, leaving);
      lastSavedRef.current = el.currentTime;
    }
  };

  const togglePlay = async () => {
    const el = videoRef.current;
    if (!el) return;
    try {
      if (el.paused) await el.play();
      else el.pause();
    } catch {
      setError("Không thể phát video. Hãy kiểm tra kết nối mạng rồi thử lại.");
    }
  };

  const seekBy = (delta: number) => {
    const el = videoRef.current;
    if (!el) return;
    const dur = Number.isFinite(el.duration) ? el.duration : 0;
    const next = Math.max(0, dur > 0 ? Math.min(dur, el.currentTime + delta) : el.currentTime + delta);
    el.currentTime = next;
    setCurrentTime(next);
  };

  const toggleMute = () => {
    const el = videoRef.current;
    if (!el) return;
    const next = !muted;
    el.muted = next;
    setMuted(next);
  };

  const toggleFullscreen = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await containerRef.current?.requestFullscreen();
    } catch {
      /* ignore browser rejection */
    }
  };

  const togglePip = async () => {
    const el = videoRef.current as (HTMLVideoElement & {
      requestPictureInPicture?: () => Promise<PictureInPictureWindow>;
    }) | null;
    try {
      if (document.pictureInPictureElement) await document.exitPictureInPicture();
      else if (el?.requestPictureInPicture) await el.requestPictureInPicture();
    } catch {
      /* ignore unsupported PiP */
    }
  };

  useEffect(() => {
    const onFs = () => setIsFullscreen(document.fullscreenElement === containerRef.current);
    document.addEventListener("fullscreenchange", onFs);
    return () => document.removeEventListener("fullscreenchange", onFs);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select" || target?.isContentEditable) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const key = e.key.toLowerCase();
      if (e.key === " " || key === "k") {
        e.preventDefault();
        void togglePlay();
      } else if (e.key === "ArrowLeft" || key === "j") {
        e.preventDefault();
        seekBy(-10);
      } else if (e.key === "ArrowRight" || key === "l") {
        e.preventDefault();
        seekBy(10);
      } else if (key === "m") {
        e.preventDefault();
        toggleMute();
      } else if (key === "f") {
        e.preventDefault();
        void toggleFullscreen();
      } else if (key === "t" && onToggleTheater) {
        e.preventDefault();
        onToggleTheater();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  useEffect(() => {
    const onPageHide = () => reportProgress(completedSentRef.current, true);
    window.addEventListener("pagehide", onPageHide);
    return () => {
      window.removeEventListener("pagehide", onPageHide);
      reportProgress(completedSentRef.current, true);
    };
  }, [src]);

  return (
    <div
      ref={containerRef}
      className="group relative aspect-video min-h-[200px] w-full overflow-hidden rounded-xl border border-border/70 bg-slate-950 shadow-sm"
    >
      <video
        ref={videoRef}
        src={src}
        title={title}
        poster={poster}
        playsInline
        preload="metadata"
        className="size-full bg-black object-contain"
        onClick={() => void togglePlay()}
        onLoadedMetadata={(event) => {
          const el = event.currentTarget;
          const dur = Number.isFinite(el.duration) ? el.duration : 0;
          setDuration(dur);
          el.playbackRate = speed;
          if (!appliedResumeRef.current && resumeAt > 5 && (!dur || resumeAt < dur - 5)) {
            appliedResumeRef.current = true;
            el.currentTime = resumeAt;
            setCurrentTime(resumeAt);
          }
          setReady(true);
          setError(null);
        }}
        onTimeUpdate={(event) => {
          const el = event.currentTarget;
          setCurrentTime(el.currentTime);
          const dur = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : 0;
          if (!completedSentRef.current && dur > 0 && el.currentTime / dur >= 0.9) {
            reportProgress(true, false);
          } else if (Math.abs(el.currentTime - lastSavedRef.current) >= 5) {
            reportProgress(false, false);
          }
        }}
        onPlay={() => setPlaying(true)}
        onPause={() => {
          setPlaying(false);
          reportProgress(completedSentRef.current, false);
        }}
        onEnded={() => {
          setPlaying(false);
          reportProgress(true, false);
          onEndedRef.current?.();
        }}
        onError={() => {
          setReady(true);
          setError("Video tạm thời chưa tải được. Kiểm tra kết nối mạng rồi bấm Thử lại.");
        }}
      />

      {!ready && !error && (
        <div className="pointer-events-none absolute inset-0 grid place-items-center bg-black/55 text-white">
          <div className="flex items-center gap-2 rounded-full bg-black/50 px-3.5 py-1.5 text-sm font-medium backdrop-blur-sm">
            <Loader2 className="size-4 animate-spin" />
            <span>Đang tải video…</span>
          </div>
        </div>
      )}

      {!playing && ready && !error && (
        <button
          type="button"
          onClick={() => void togglePlay()}
          aria-label={`Phát ${title}`}
          className="absolute inset-0 grid place-items-center bg-black/25 transition hover:bg-black/35"
        >
          <span className="grid size-16 place-items-center rounded-full bg-red-600/95 text-white shadow-xl transition-transform duration-150 group-hover:scale-105 group-hover:bg-red-600">
            <Play className="ml-1 size-7 fill-current" />
          </span>
        </button>
      )}

      {error && (
        <div className="absolute inset-0 grid place-items-center bg-slate-950/92 p-6 text-center text-white">
          <div className="max-w-sm space-y-2.5">
            <p className="text-base font-semibold">Không thể phát video</p>
            <p className="text-sm text-white/75">{error}</p>
            <button
              type="button"
              onClick={() => {
                setError(null);
                setReady(false);
                videoRef.current?.load();
              }}
              className="mt-1 inline-flex items-center justify-center rounded-lg bg-white px-4 py-2 text-sm font-semibold text-slate-900 transition hover:bg-white/90"
            >
              Thử lại
            </button>
          </div>
        </div>
      )}

      {/* Control bar */}
      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/60 to-transparent px-3 pb-2.5 pt-10 text-white opacity-100 transition-opacity md:opacity-0 md:group-hover:opacity-100 md:group-focus-within:opacity-100">
        <input
          type="range"
          aria-label="Tiến độ video"
          min={0}
          max={duration || 0}
          step="0.1"
          value={currentTime}
          onChange={(event) => {
            const next = Number(event.target.value);
            if (videoRef.current) videoRef.current.currentTime = next;
            setCurrentTime(next);
          }}
          className="mb-2 h-1.5 w-full cursor-pointer accent-red-600"
        />
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1 sm:gap-1.5">
            <button
              type="button"
              onClick={() => void togglePlay()}
              aria-label={playing ? "Tạm dừng" : "Phát"}
              className="rounded-md p-1.5 hover:bg-white/15"
            >
              {playing ? <Pause className="size-4 fill-current sm:size-5" /> : <Play className="size-4 fill-current sm:size-5" />}
            </button>
            <button
              type="button"
              onClick={() => seekBy(-10)}
              aria-label="Lùi 10 giây"
              className="rounded-md p-1.5 hover:bg-white/15"
            >
              <RotateCcw className="size-4" />
            </button>
            <button
              type="button"
              onClick={() => seekBy(10)}
              aria-label="Tới 10 giây"
              className="rounded-md p-1.5 hover:bg-white/15"
            >
              <RotateCw className="size-4" />
            </button>
            <span className="ml-1 font-mono text-[11px] tabular-nums text-white/90 sm:text-xs">
              {formatDuration(currentTime)} / {formatDuration(duration)}
            </span>
          </div>

          <div className="flex items-center gap-1 sm:gap-1.5">
            <button
              type="button"
              onClick={toggleMute}
              aria-label={muted || volume === 0 ? "Bật tiếng" : "Tắt tiếng"}
              className="rounded-md p-1.5 hover:bg-white/15"
            >
              {muted || volume === 0 ? <VolumeX className="size-4" /> : <Volume2 className="size-4" />}
            </button>
            <input
              type="range"
              aria-label="Âm lượng"
              min={0}
              max={1}
              step={0.05}
              value={muted ? 0 : volume}
              onChange={(event) => {
                const next = Number(event.target.value);
                setVolume(next);
                setMuted(next === 0);
                if (videoRef.current) {
                  videoRef.current.volume = next;
                  videoRef.current.muted = next === 0;
                }
              }}
              className="hidden w-16 cursor-pointer accent-red-600 sm:block"
            />
            <select
              aria-label="Tốc độ phát"
              value={speed}
              onChange={(event) => {
                const next = Number(event.target.value);
                setSpeed(next);
                if (videoRef.current) videoRef.current.playbackRate = next;
              }}
              className="rounded-md bg-white/15 px-1.5 py-1 text-xs font-semibold text-white outline-none hover:bg-white/25"
            >
              {SPEEDS.map((s) => (
                <option key={s} value={s} className="bg-slate-900 text-white">
                  {s}×
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => void togglePip()}
              aria-label="Hình trong hình"
              className="hidden rounded-md p-1.5 hover:bg-white/15 sm:inline-flex"
            >
              <PictureInPicture2 className="size-4" />
            </button>
            {onToggleTheater && (
              <button
                type="button"
                onClick={onToggleTheater}
                aria-label={theaterMode ? "Chế độ mặc định (t)" : "Chế độ rạp chiếu (t)"}
                title={theaterMode ? "Chế độ mặc định (t)" : "Chế độ rạp chiếu (t)"}
                className="hidden rounded-md p-1.5 hover:bg-white/15 xl:inline-flex"
              >
                <RectangleHorizontal className={`size-4 ${theaterMode ? "text-red-400" : ""}`} />
              </button>
            )}
            <button
              type="button"
              onClick={() => void toggleFullscreen()}
              aria-label={isFullscreen ? "Thoát toàn màn hình" : "Toàn màn hình"}
              className="rounded-md p-1.5 hover:bg-white/15"
            >
              {isFullscreen ? <Minimize className="size-4" /> : <Maximize className="size-4" />}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
