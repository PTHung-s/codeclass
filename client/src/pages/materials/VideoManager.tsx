import { useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDown, ArrowLeft, ArrowUp, Pencil, Plus, Video, X } from "lucide-react";
import api from "../../lib/api";
import { useAuthContext } from "../../contexts/AuthContext";
import { Input } from "../../components/ui/input";
import { Button } from "../../components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "../../components/ui/dialog";
import { type LearningVideo, type VideoCollection, videoError, videoLibraryKey, videoManageFor, youtubeWatchUrl } from "./learningVideos";
import YouTubePlayer from "./YouTubePlayer";

type VideoStatus = "draft" | "published" | "archived";
type ManagedVideo = Omit<LearningVideo, "progress"> & { status: VideoStatus; allStudents: boolean; courseIds: string[]; lessonIds: string[] };
type Course = { id: string; title: string; sessionLessons: { id: string; title: string }[] };
type ManageData = { videos: ManagedVideo[]; collections: VideoCollection[]; courses: Course[] };
const statusLabels: Record<VideoStatus, string> = { draft: "Nháp", published: "Đã đăng", archived: "Lưu trữ" };
const selectClass = "h-9 w-full min-w-0 rounded-md border bg-card px-2 text-sm";
const labelClass = "grid min-w-0 gap-1 text-sm font-medium";
const toggleId = (values: string[], id: string) => values.includes(id) ? values.filter((value) => value !== id) : [...values, id];

export default function VideoManager() {
  const { user } = useAuthContext();
  const [params, setParams] = useSearchParams();
  const lessonId = params.get("lesson") ?? "";
  const [editingVideo, setEditingVideo] = useState<ManagedVideo | "new" | null>(lessonId ? "new" : null);
  const [editingCollection, setEditingCollection] = useState<VideoCollection | "new" | null>(null);
  const [filter, setFilter] = useState<VideoStatus | "all">("all");
  const queryClient = useQueryClient();
  const managed = useQuery({ queryKey: videoManageFor(user?.id), queryFn: () => api.get<ManageData>("/learning-videos/manage").then(({ data }) => data), enabled: Boolean(user) });
  const closeVideo = () => { setEditingVideo(null); if (lessonId) setParams({}, { replace: true }); };
  const refresh = () => { void queryClient.invalidateQueries({ queryKey: videoLibraryKey }); };
  const data = managed.data;
  const videos = data?.videos.filter(({ status }) => filter === "all" || status === filter) ?? [];

  return <div className="mx-auto max-w-6xl space-y-4">
    <header className="flex flex-wrap items-center justify-between gap-2 border-b pb-2">
      <div className="flex items-center gap-2"><Link to="/materials/videos" aria-label="Về thư viện video" className="rounded p-1 hover:bg-muted"><ArrowLeft size={17} /></Link><h1 className="text-lg font-semibold">Quản lý video</h1></div>
      {data && <div className="flex gap-1.5"><Button size="sm" variant="outline" onClick={() => setEditingCollection("new")}><Plus /> Bộ video</Button><Button size="sm" onClick={() => setEditingVideo("new")}><Plus /> Video</Button></div>}
    </header>
    {managed.isPending && <p role="status" className="text-sm text-muted-foreground">Đang tải…</p>}
    {managed.isError && <Button variant="outline" size="sm" onClick={() => void managed.refetch()}>Tải lại</Button>}
    {data && <div className="grid items-start gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(250px,30%)]">
      <section className="divide-y overflow-hidden rounded-md border bg-card">
        <div className="flex items-center justify-between gap-2 px-2.5 py-1.5"><h2 className="text-sm font-semibold">Video</h2>
          <select aria-label="Trạng thái video" className="h-8 rounded border bg-card px-2 text-xs" value={filter} onChange={(event) => setFilter(event.target.value as VideoStatus | "all")}>
            <option value="all">Tất cả</option>{Object.entries(statusLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </div>
        {!videos.length && <p className="p-2.5 text-sm text-muted-foreground">Chưa có video.</p>}
        {videos.map((video) => <div key={video.id} className="flex items-center gap-2 px-2.5 py-1.5">
          <Video className="size-4 shrink-0 text-muted-foreground" />
          <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{video.title}</p><p className="truncate text-xs text-muted-foreground">{video.topic} · {statusLabels[video.status]}</p></div>
          <Button size="icon-xs" variant="ghost" aria-label={`Sửa ${video.title}`} onClick={() => setEditingVideo(video)}><Pencil /></Button>
        </div>)}
      </section>
      <section className="divide-y overflow-hidden rounded-md border bg-card">
        <h2 className="px-2.5 py-2 text-sm font-semibold">Bộ video</h2>
        {!data.collections.length && <p className="p-2.5 text-sm text-muted-foreground">Chưa có bộ video.</p>}
        {data.collections.map((collection) => <div key={collection.id} className="flex items-center gap-2 px-2.5 py-1.5">
          <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{collection.title}</p><p className="text-xs text-muted-foreground">{collection.videoIds.length} video</p></div>
          <Button size="icon-xs" variant="ghost" aria-label={`Sửa ${collection.title}`} onClick={() => setEditingCollection(collection)}><Pencil /></Button>
        </div>)}
      </section>
    </div>}
    {data && editingVideo && <VideoForm key={editingVideo === "new" ? "new" : editingVideo.id} existing={editingVideo === "new" ? null : editingVideo} data={data} lessonId={lessonId} onClose={closeVideo} onSaved={() => {
      refresh();
      void queryClient.invalidateQueries({ queryKey: ["session-lesson"] });
      void queryClient.invalidateQueries({ queryKey: ["teacher-session-lesson"] });
      closeVideo();
    }} />}
    {data && editingCollection && <CollectionForm key={editingCollection === "new" ? "new" : editingCollection.id} existing={editingCollection === "new" ? null : editingCollection} videos={data.videos} onClose={() => setEditingCollection(null)} onSaved={() => { refresh(); setEditingCollection(null); }} />}
  </div>;
}

function VideoForm({ existing, data, lessonId, onClose, onSaved }: { existing: ManagedVideo | null; data: ManageData; lessonId: string; onClose: () => void; onSaved: () => void }) {
  const [link, setLink] = useState(existing ? youtubeWatchUrl(existing.youtubeId) : "");
  const [title, setTitle] = useState(existing?.title ?? "");
  const [topic, setTopic] = useState(existing?.topic ?? "");
  const [description, setDescription] = useState(existing?.description ?? "");
  const [status, setStatus] = useState<VideoStatus>(existing?.status ?? "draft");
  const [courseIds, setCourseIds] = useState(existing?.courseIds ?? []);
  const [allStudents, setAllStudents] = useState(existing?.allStudents ?? true);
  const [lessonIds, setLessonIds] = useState(existing?.lessonIds ?? data.courses.flatMap(({ sessionLessons }) => sessionLessons).filter(({ id }) => id === lessonId).map(({ id }) => id));
  const [collectionId, setCollectionId] = useState("");
  const [lessonCourse, setLessonCourse] = useState(data.courses.find(({ sessionLessons }) => sessionLessons.some(({ id }) => lessonIds.includes(id)))?.id ?? "");
  const eligibleCourses = data.courses.filter(({ id }) => allStudents || courseIds.includes(id));
  const pickedLessons = eligibleCourses.flatMap(({ sessionLessons }) => sessionLessons).filter(({ id }) => lessonIds.includes(id));
  const preview = useMutation({ mutationFn: () => api.post<{ youtubeId: string }>("/learning-videos/preview", { link }).then(({ data }) => data.youtubeId) });
  const save = useMutation({ mutationFn: () => api.request({ method: existing ? "PUT" : "POST", url: existing ? `/learning-videos/${existing.id}` : "/learning-videos", data: {
    link, title, topic, description, status, allStudents, courseIds, lessonIds: pickedLessons.map(({ id }) => id), collectionId: collectionId || undefined,
  } }), onSuccess: onSaved });

  return <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
    <DialogContent className="max-h-[90dvh] gap-2.5 overflow-auto p-3 sm:max-w-xl">
      <DialogHeader className="pr-8"><DialogTitle>{existing ? "Sửa video" : "Thêm video"}</DialogTitle></DialogHeader>
      <form className="space-y-2.5" onSubmit={(event: FormEvent) => { event.preventDefault(); save.mutate(); }}>
        <div className="flex items-end gap-1.5"><label className={`${labelClass} flex-1`}>Link YouTube<Input type="url" required maxLength={500} value={link} onChange={(event) => { setLink(event.target.value); preview.reset(); }} /></label>
          <Button type="button" variant="outline" disabled={!link.trim() || preview.isPending} onClick={() => preview.mutate()}>Xem thử</Button></div>
        {preview.isError && <p role="alert" className="text-xs text-destructive">{videoError(preview.error)}</p>}
        {preview.data && <YouTubePlayer key={preview.data} youtubeId={preview.data} title={title || "Xem thử video"} />}
        <label className={labelClass}>Tên video<Input required maxLength={150} value={title} onChange={(event) => setTitle(event.target.value)} /></label>
        <div className="grid gap-2 sm:grid-cols-2">
          <label className={labelClass}>Chủ đề<Input required maxLength={65} list="video-topics" value={topic} onChange={(event) => setTopic(event.target.value)} /></label>
          <datalist id="video-topics">{[...new Set([...data.videos, ...data.collections].map((item) => item.topic))].map((name) => <option key={name} value={name} />)}</datalist>
          <label className={labelClass}>Trạng thái<select className={selectClass} value={status} onChange={(event) => setStatus(event.target.value as VideoStatus)}>
            {Object.entries(statusLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select></label>
        </div>
        <label className={labelClass}>Mô tả<textarea className="min-h-16 rounded-md border bg-card px-2 py-1 text-sm font-normal" maxLength={1000} value={description} onChange={(event) => setDescription(event.target.value)} /></label>
        {!existing && data.collections.length > 0 && <label className={labelClass}>Bộ video<select className={selectClass} value={collectionId} onChange={(event) => setCollectionId(event.target.value)}><option value="">Video lẻ</option>{data.collections.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}</select></label>}
        <label className={labelClass}>Quyền xem<select className={selectClass} value={allStudents ? "all" : "course"} onChange={(event) => setAllStudents(event.target.value === "all")}><option value="all">Toàn bộ học sinh</option><option value="course">Theo khóa học</option></select></label>
        {!allStudents && <div className="max-h-24 space-y-1 overflow-auto rounded border p-2" role="group" aria-label="Khóa học được xem">
          {data.courses.map(({ id, title: name }) => <label key={id} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={courseIds.includes(id)} onChange={() => setCourseIds(toggleId(courseIds, id))} />{name}</label>)}
          {!data.courses.length && <p className="text-xs text-muted-foreground">Chưa có khóa học.</p>}
        </div>}
        <label className={labelClass}>Gắn vào buổi học<select className={selectClass} value={lessonCourse} onChange={(event) => setLessonCourse(event.target.value)}><option value="">Chọn khóa học</option>{eligibleCourses.filter(({ sessionLessons }) => sessionLessons.length).map(({ id, title: name }) => <option value={id} key={id}>{name}</option>)}</select></label>
        {eligibleCourses.find(({ id }) => id === lessonCourse)?.sessionLessons.map(({ id, title: name }) => <label key={id} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={lessonIds.includes(id)} onChange={() => setLessonIds(toggleId(lessonIds, id))} />{name}</label>)}
        {pickedLessons.length > 0 && <div className="flex flex-wrap gap-1">{pickedLessons.map(({ id, title: name }) => <Button key={id} type="button" variant="outline" size="xs" aria-label={`Gỡ khỏi ${name}`} onClick={() => setLessonIds(toggleId(lessonIds, id))}>{name}<X /></Button>)}</div>}
        {save.isError && <p role="alert" className="text-sm text-destructive">{videoError(save.error)}</p>}
        <div className="flex justify-end"><Button type="submit" disabled={save.isPending || (!allStudents && !courseIds.length)}>{status === "published" ? "Lưu và đăng" : "Lưu video"}</Button></div>
      </form>
    </DialogContent>
  </Dialog>;
}

function CollectionForm({ existing, videos, onClose, onSaved }: { existing: VideoCollection | null; videos: ManagedVideo[]; onClose: () => void; onSaved: () => void }) {
  const [title, setTitle] = useState(existing?.title ?? "");
  const [topic, setTopic] = useState(existing?.topic ?? "");
  const [videoIds, setVideoIds] = useState(existing?.videoIds ?? []);
  const save = useMutation({ mutationFn: () => api.request({ method: existing ? "PUT" : "POST", url: existing ? `/learning-videos/collections/${existing.id}` : "/learning-videos/collections", data: { title, topic, videoIds } }), onSuccess: onSaved });
  function move(index: number, offset: number) {
    setVideoIds((current) => {
      const next = [...current];
      [next[index], next[index + offset]] = [next[index + offset], next[index]];
      return next;
    });
  }
  return <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
    <DialogContent className="max-h-[90dvh] gap-2.5 overflow-auto p-3 sm:max-w-lg">
      <DialogHeader className="pr-8"><DialogTitle>{existing ? "Sửa bộ video" : "Tạo bộ video"}</DialogTitle></DialogHeader>
      <form className="space-y-2.5" onSubmit={(event) => { event.preventDefault(); save.mutate(); }}>
        <label className={labelClass}>Tên bộ<Input required maxLength={150} value={title} onChange={(event) => setTitle(event.target.value)} /></label>
        <label className={labelClass}>Chủ đề<Input required maxLength={65} value={topic} onChange={(event) => setTopic(event.target.value)} /></label>
        <select aria-label="Thêm video vào bộ" className={selectClass} value="" onChange={(event) => { if (event.target.value) setVideoIds([...videoIds, event.target.value]); }}>
          <option value="">Thêm video vào bộ</option>{videos.filter(({ id }) => !videoIds.includes(id)).map(({ id, title: name }) => <option value={id} key={id}>{name}</option>)}
        </select>
        {videoIds.length > 0 && <ol className="max-h-52 divide-y overflow-auto rounded border">
          {videoIds.map((id, index) => <li key={id} className="flex items-center gap-1 px-2 py-1 text-sm"><span className="min-w-0 flex-1 truncate">{videos.find((item) => item.id === id)?.title}</span>
            <Button type="button" size="icon-xs" variant="ghost" aria-label="Đưa lên" disabled={index === 0} onClick={() => move(index, -1)}><ArrowUp /></Button>
            <Button type="button" size="icon-xs" variant="ghost" aria-label="Đưa xuống" disabled={index === videoIds.length - 1} onClick={() => move(index, 1)}><ArrowDown /></Button>
            <Button type="button" size="icon-xs" variant="ghost" aria-label="Bỏ khỏi bộ" onClick={() => setVideoIds(toggleId(videoIds, id))}><X /></Button>
          </li>)}
        </ol>}
        {save.isError && <p role="alert" className="text-sm text-destructive">{videoError(save.error)}</p>}
        <div className="flex justify-end"><Button disabled={save.isPending}>Lưu bộ video</Button></div>
      </form>
    </DialogContent>
  </Dialog>;
}
