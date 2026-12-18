import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Check, Film, Search, Settings2 } from "lucide-react";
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
import { formatVideoPosition, type LearningVideo, type VideoLibraryData, useVideoLibrary, videoHref, videoLibraryFor, youtubeThumbnail } from "./learningVideos";

function Thumbnail({ video, className }: { video: LearningVideo; className?: string }) {
  return <div className={cn("relative grid aspect-video shrink-0 place-items-center overflow-hidden bg-slate-900 text-slate-400", className)}>
    <Film size={20} />
    <img src={youtubeThumbnail(video.youtubeId)} alt="" loading="lazy" className="absolute inset-0 size-full object-cover" onError={(event) => { event.currentTarget.hidden = true; }} />
  </div>;
}

export default function VideoLibrary() {
  const { user } = useAuthContext();
  const { videoId } = useParams();
  const [params] = useSearchParams();
  const library = useVideoLibrary();
  const staff = isStaff(user?.role);
  const video = library.data?.videos.find((item) => item.id === videoId);
  const unavailable = videoId && library.isSuccess && !video;
  return <div className="mx-auto max-w-[1600px] space-y-3">
    {videoId ? (
      <header className="hidden min-h-9 flex-wrap items-center justify-between gap-1 border-b pb-2 lg:flex">
        <nav aria-label="Đường dẫn" className="flex min-w-0 items-center gap-2 text-sm">
          <Link to="/materials" className="text-muted-foreground hover:text-foreground">Tài nguyên</Link><span aria-hidden="true">/</span>
          <Link to="/materials/videos" state={{ restoreScroll: true }} className="font-medium hover:text-primary">Thư viện video</Link>
        </nav>
        {staff && <Link to="/materials/videos/manage" className={buttonVariants({ variant: "outline", size: "sm" })}><Settings2 /> Quản lý video</Link>}
      </header>
    ) : (
      staff ? (
        <TopbarActions className="justify-end">
          <Link to="/materials/videos/manage" className={buttonVariants({ variant: "outline", size: "sm" })}>
            <Settings2 /> Quản lý video
          </Link>
        </TopbarActions>
      ) : null
    )}
    {library.isPending && <p role="status" className="text-sm text-muted-foreground">Đang tải video…</p>}
    {library.isError && <Button variant="outline" size="sm" onClick={() => void library.refetch()}>Tải lại video</Button>}
    {unavailable && <p role="status" className="text-sm text-muted-foreground">Video không còn khả dụng.</p>}
    {library.data && (videoId ? video && <WatchVideo key={`${video.id}:${video.youtubeId}`} video={video} data={library.data} selectedCollection={params.get("bo")} /> : <BrowseVideos data={library.data} />)}
  </div>;
}

function BrowseVideos({ data }: { data: VideoLibraryData }) {
  const [search, setSearch] = usePersistedState("video-library:search", "");
  const [topic, setTopic] = usePersistedState("video-library:topic", "");
  const text = search.trim().toLocaleLowerCase("vi");
  const byId = new Map(data.videos.map((video) => [video.id, video]));
  const topics = [...new Set([...data.collections, ...data.videos].map((item) => item.topic))].sort((a, b) => a.localeCompare(b, "vi"));
  const matches = (item: { title: string; topic: string }) => (!topic || topic === item.topic) && `${item.title} ${item.topic}`.toLocaleLowerCase("vi").includes(text);
  const collections = data.collections.filter(matches);
  const groupedVideoIds = new Set(collections.flatMap(({ videoIds }) => videoIds));
  const videos = data.videos.filter((video) => matches(video) && (text || !groupedVideoIds.has(video.id)));
  const resume = text || topic ? [] : data.videos.filter(({ progress }) => progress && progress.seconds > 0 && !progress.completed)
    .sort((a, b) => b.progress!.updatedAt.localeCompare(a.progress!.updatedAt)).slice(0, 4);
  return <div className="space-y-4">
    {resume.length > 0 && <section className="space-y-2">
      <h2 className="text-sm font-semibold">Xem tiếp</h2>
      <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
        {resume.map((video) => <Link key={video.id} to={videoHref(video.id)} className="flex items-center gap-2 rounded-md border bg-card p-1.5 hover:border-primary/50">
          <Thumbnail video={video} className="w-20 rounded" />
          <div className="min-w-0"><p className="truncate text-sm font-medium">{video.title}</p><p className="text-xs text-muted-foreground">{formatVideoPosition(video.progress!.seconds)}</p></div>
        </Link>)}
      </div>
    </section>}
    <div className="flex flex-wrap items-center gap-2">
      <label className="relative min-w-44 flex-1 sm:max-w-sm"><span className="sr-only">Tìm video</span><Search className="absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
        <Input className="pl-8" placeholder="Tìm video" value={search} onChange={(event) => setSearch(event.target.value)} />
      </label>
      <select aria-label="Chủ đề" className="h-9 rounded-md border bg-card px-2 text-sm" value={topic} onChange={(event) => setTopic(event.target.value)}>
        <option value="">Tất cả chủ đề</option>{topics.map((item) => <option key={item}>{item}</option>)}
      </select>
    </div>
    {collections.length > 0 && <section className="space-y-2">
      <h2 className="text-sm font-semibold">Bộ video</h2>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,215px),1fr))] gap-3">
        {collections.map((collection) => {
          const rows = collection.videoIds.flatMap((id) => { const video = byId.get(id); return video ? [video] : []; });
          const first = rows[0];
          if (!first) return null;
          const done = rows.filter(({ progress }) => progress?.completed).length;
          const next = rows.find(({ progress }) => !progress?.completed) ?? first;
          return <Link key={collection.id} to={videoHref(next.id, collection.id)} className="min-w-0 overflow-hidden rounded-lg border bg-card hover:border-primary/50">
            <Thumbnail video={first} />
            <div className="px-2.5 py-2"><h3 className="truncate text-sm font-semibold">{collection.title}</h3><p className="text-xs text-muted-foreground">{collection.topic} · {done}/{rows.length} đã xem</p></div>
          </Link>;
        })}
      </div>
    </section>}
    {videos.length > 0 && <section className="space-y-2">
      <h2 className="text-sm font-semibold">{text ? "Video tìm thấy" : "Video lẻ"}</h2>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,215px),1fr))] gap-3">
        {videos.map((video) => <Link key={video.id} to={videoHref(video.id)} className="min-w-0 overflow-hidden rounded-lg border bg-card hover:border-primary/50">
          <Thumbnail video={video} /><div className="px-2.5 py-2"><h3 className="truncate text-sm font-medium">{video.title}</h3><p className="text-xs text-muted-foreground">{video.topic}{video.progress?.completed && " · Đã xem"}</p></div>
        </Link>)}
      </div>
    </section>}
    {!collections.length && !videos.length && <p role="status" className="text-sm text-muted-foreground">{text || topic ? "Không tìm thấy video phù hợp." : "Chưa có video."}</p>}
  </div>;
}

function WatchVideo({ video, data, selectedCollection }: { video: LearningVideo; data: VideoLibraryData; selectedCollection: string | null }) {
  const { user } = useAuthContext();
  const queryClient = useQueryClient();
  const [saveFailed, setSaveFailed] = useState(false);
  const availableCollections = data.collections.filter(({ videoIds }) => videoIds.includes(video.id));
  const collection = availableCollections.find(({ id }) => id === selectedCollection) ?? availableCollections[0];
  const byId = new Map(data.videos.map((item) => [item.id, item]));
  const queue = collection?.videoIds.flatMap((id) => { const item = byId.get(id); return item ? [item] : []; }) ?? [];
  const next = queue[queue.findIndex(({ id }) => id === video.id) + 1];
  const completedCount = queue.filter(({ progress }) => progress?.completed).length;

  function savePosition(seconds: number, completed: boolean, leaving: boolean) {
    const body = { youtubeId: video.youtubeId, seconds, completed };
    const path = `/learning-videos/${video.id}/progress`;
    if (leaving) {
      const token = localStorage.getItem("token");
      if (token) void fetch(`/api${path}`, { method: "PUT", keepalive: true, headers: { Accept: "application/json", "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify(body) }).catch(() => {});
      return;
    }
    void api.put(path, body).then(() => {
      setSaveFailed(false);
      queryClient.setQueryData<VideoLibraryData>(videoLibraryFor(user?.id), (old) => old && ({ ...old,
        videos: old.videos.map((item) => item.id === video.id && item.youtubeId === video.youtubeId ? { ...item, progress: {
          seconds, completed: completed || Boolean(item.progress?.completed), updatedAt: new Date().toISOString(),
        } } : item),
      }));
    }).catch(() => setSaveFailed(true));
  }

  return <div className={cn("grid items-start gap-3", queue.length > 0 && "lg:grid-cols-[minmax(0,1fr)_minmax(280px,31%)]")}>
    <article className="min-w-0">
      <YouTubePlayer youtubeId={video.youtubeId} title={video.title} resumeAt={video.progress?.completed ? 0 : video.progress?.seconds} onPosition={savePosition} />
      <div className="mt-2 flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0"><h1 className="break-words text-xl font-semibold tracking-tight sm:text-2xl">{video.title}</h1><p className="text-sm text-muted-foreground">{video.topic}{video.progress?.completed && " · Đã xem"}</p></div>
        {next && <Link to={videoHref(next.id, collection?.id)} className={buttonVariants({ size: "sm" })}>Bài tiếp theo <ArrowRight /></Link>}
      </div>
      {video.description && <p className="mt-2 whitespace-pre-wrap text-sm text-muted-foreground">{video.description}</p>}
      {saveFailed && <p role="status" className="mt-2 text-sm text-destructive">Chưa lưu được tiến độ.</p>}
    </article>
    {collection && <aside className="min-w-0 overflow-hidden rounded-lg border bg-card">
      <header className="space-y-1.5 border-b px-3 py-2.5"><h2 className="font-semibold">{collection.title}</h2>
        <p className="text-xs text-muted-foreground">{completedCount}/{queue.length} đã xem</p>
        <progress className="block h-1.5 w-full accent-primary" aria-label="Tiến độ bộ video" value={completedCount} max={queue.length} />
      </header>
      <ol className="max-h-[490px] divide-y overflow-auto">
        {queue.map((item) => <li key={item.id}>
          <Link to={videoHref(item.id, collection.id)} aria-current={item.id === video.id ? "page" : undefined} className={cn("flex min-w-0 items-center gap-2 border-l-2 border-transparent px-2 py-1.5 hover:bg-muted", item.id === video.id && "border-primary bg-primary/10 font-semibold text-primary")}>
            <Thumbnail video={item} className="w-20 rounded" />
            <span className="min-w-0 flex-1 text-sm">{item.title}</span>
            {item.progress?.completed && <Check className="size-4 shrink-0 text-emerald-600" aria-label="Đã xem" />}
          </Link>
        </li>)}
      </ol>
    </aside>}
  </div>;
}
