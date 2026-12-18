import { useEffect, useRef, useState } from "react";
import { ExternalLink } from "lucide-react";
import { youtubeWatchUrl } from "./learningVideos";

type Player = { getCurrentTime?: () => number; destroy: () => void };
type YoutubeApi = { Player: new (element: HTMLIFrameElement, options: { events: {
  onReady: () => void;
  onStateChange: (event: { data: number }) => void;
  onError: () => void;
} }) => Player };
type YoutubeWindow = Window & { YT?: YoutubeApi; onYouTubeIframeAPIReady?: () => void };

let pendingApi: Promise<YoutubeApi> | undefined;
function loadYoutube() {
  const host = window as YoutubeWindow;
  if (host.YT?.Player) return Promise.resolve(host.YT);
  pendingApi ??= new Promise<YoutubeApi>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://www.youtube.com/iframe_api";
    const previous = host.onYouTubeIframeAPIReady;
    const fail = () => {
      window.clearTimeout(timeout);
      script.remove();
      host.onYouTubeIframeAPIReady = previous;
      reject(new Error("YouTube IFrame API unavailable"));
    };
    const timeout = window.setTimeout(fail, 12_000);
    host.onYouTubeIframeAPIReady = () => {
      window.clearTimeout(timeout);
      host.onYouTubeIframeAPIReady = previous;
      if (host.YT?.Player) resolve(host.YT);
      else reject(new Error("YouTube IFrame API unavailable"));
      previous?.();
    };
    script.addEventListener("error", fail, { once: true });
    document.head.appendChild(script);
  }).catch((error) => { pendingApi = undefined; throw error; });
  return pendingApi;
}

export default function YouTubePlayer({ youtubeId, title, resumeAt = 0, onPosition }: {
  youtubeId: string;
  title: string;
  resumeAt?: number;
  onPosition?: (seconds: number, completed: boolean, leaving: boolean) => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  const position = useRef(onPosition);
  position.current = onPosition;
  const [initialPosition] = useState(resumeAt);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const host = container.current;
    if (!host) return;
    const iframe = document.createElement("iframe");
    const params = new URLSearchParams({ enablejsapi: "1", origin: location.origin, playsinline: "1", rel: "0" });
    if (initialPosition > 0) params.set("start", String(initialPosition));
    iframe.src = `https://www.youtube-nocookie.com/embed/${youtubeId}?${params}`;
    iframe.title = title;
    iframe.className = "absolute inset-0 size-full border-0";
    iframe.allow = "encrypted-media; picture-in-picture; fullscreen";
    iframe.allowFullscreen = true;
    iframe.referrerPolicy = "strict-origin-when-cross-origin";
    setFailed(false);
    iframe.onerror = () => { if (!disposed) setFailed(true); };
    host.appendChild(iframe);

    let disposed = false;
    let player: Player | undefined;
    let playing = false;
    let started = false;
    let lastSaved = initialPosition;
    const save = (completed = false, leaving = false) => {
      if (!started) return;
      const time = player?.getCurrentTime?.();
      if (time === undefined || !Number.isFinite(time) || time < 0) return;
      const seconds = Math.floor(time);
      if (seconds !== lastSaved || completed) {
        lastSaved = seconds;
        position.current?.(seconds, completed, leaving);
      }
    };
    void loadYoutube().then((api) => {
      if (disposed) return;
      player = new api.Player(iframe, { events: {
        onReady: () => { if (!disposed) setFailed(false); },
        onStateChange: ({ data }) => {
          if (disposed) return;
          playing = data === 1;
          started ||= playing;
          if (data === 2 || data === 0) save(data === 0);
        },
        onError: () => { if (!disposed) setFailed(true); },
      } });
    }).catch(() => {
      // Keep iframe visible, but let user know JS API tracking couldn't load if offline/blocked
      if (!disposed) setFailed(false);
    });
    const timer = window.setInterval(() => { if (playing) save(); }, 10_000);
    const pagehide = () => save(false, true);
    window.addEventListener("pagehide", pagehide);
    return () => {
      save();
      disposed = true;
      window.clearInterval(timer);
      window.removeEventListener("pagehide", pagehide);
      player?.destroy();
      iframe.remove();
    };
  }, [youtubeId, initialPosition]);

  return <>
    <div ref={container} className="relative aspect-video min-h-[200px] overflow-hidden rounded-lg bg-black" />
    {failed && <p role="status" className="mt-2 text-sm text-muted-foreground">Video không phát được tại đây.</p>}
    {failed && <a href={youtubeWatchUrl(youtubeId)} target="_blank" rel="noreferrer" className="mt-1 inline-flex items-center gap-1 text-sm font-medium text-primary"><ExternalLink size={14} /> Mở trên YouTube</a>}
  </>;
}
