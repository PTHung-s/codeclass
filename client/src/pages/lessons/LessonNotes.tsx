import { lazy, Suspense, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router-dom";
import { ArrowLeft, ChevronRight, FilePenLine, FileText, List, Plus, Search, Send } from "lucide-react";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import { useAuthContext } from "../../contexts/AuthContext";
import api from "../../lib/api";
import LessonNoteMarkdown from "./LessonNoteMarkdown";
const LessonNoteEditor = lazy(() => import("./LessonNoteEditor"));

type Course = { id: string; title: string; kind: string; status: string; visibility: string; _count?: { members: number } };
type Note = { id: string; title: string; lessonDay: string; publishedAt: string | null; allStudents: boolean; course: Course; author: { fullName: string } };
type Detail = Note & { markdown: string; updatedAt: string };
type Fields = { courseId: string; title: string; lessonDay: string; markdown: string; allStudents: boolean };

const schoolDay = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Ho_Chi_Minh", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const displayDay = (value: string) => value.split("-").reverse().join("/");
const courseName = (course: Course) => `${course.title}${course.kind === "session" ? " · Theo buổi" : ""}`;
const control = "h-9 min-w-0 rounded-md border border-input bg-background px-2.5 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/40";

function errorText(error: unknown) {
  if (typeof error === "object" && error && "response" in error) {
    const response = error.response as { data?: { error?: string } } | undefined;
    if (response?.data?.error) return response.data.error;
  }
  return "Thao tác chưa thành công. Hãy thử lại.";
}

function Editor({ note, courses, initialCourse, onCancel, onSaved }: {
  note?: Detail; courses: Course[]; initialCourse: string; onCancel: () => void; onSaved: (id: string) => Promise<void>;
}) {
  const [fields, setFields] = useState<Fields>(() => ({
    courseId: note?.course.id ?? initialCourse,
    title: note?.title ?? "",
    lessonDay: note?.lessonDay ?? schoolDay(),
    markdown: note?.markdown ?? "",
    allStudents: note?.allStudents ?? false,
  }));
  const saved = useMutation({
    mutationFn: (publish: boolean) => (note
      ? api.put<{ id: string }>(`/lesson-notes/${note.id}`, { ...fields, publish, updatedAt: note.updatedAt })
      : api.post<{ id: string }>("/lesson-notes", { ...fields, publish })).then((result) => result.data),
    onSuccess: (data) => onSaved(data.id),
  });
  const course = courses.find((item) => item.id === fields.courseId);
  const valid = !!(course && fields.title.trim() && fields.lessonDay);
  const canPublish = valid && course?.status !== "draft" && !!fields.markdown.trim();
  const change = <K extends keyof Fields>(key: K, value: Fields[K]) => setFields((current) => ({ ...current, [key]: value }));


  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const publish = (event.nativeEvent as SubmitEvent).submitter?.getAttribute("value") === "publish";
    if (!saved.isPending && (publish ? canPublish : valid && !note?.publishedAt)) saved.mutate(publish);
  }

  return (
    <form onSubmit={submit} className="min-w-0 rounded-xl border bg-card">
      <div className="border-b px-4 py-3 sm:px-5">
        <h2 className="text-base font-semibold">{note ? "Chỉnh sửa ghi chú" : "Ghi chú mới"}</h2>
      </div>
      <div className="space-y-3 p-4 sm:p-5">
        <label className="block space-y-1 text-xs font-medium">Tiêu đề
          <Input value={fields.title} onChange={(event) => change("title", event.target.value)} maxLength={160} required placeholder="Ví dụ: Tìm kiếm nhị phân" />
        </label>
        <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_10rem]">
          <label className="grid min-w-0 gap-1 text-xs font-medium">Khóa học
            <select className={control} value={fields.courseId} onChange={(event) => {
              setFields({ ...fields, courseId: event.target.value, allStudents: false });
            }} required>
              <option value="">Chọn khóa học</option>
              {courses.map((item) => <option key={item.id} value={item.id}>{courseName(item)}{item.status === "draft" ? " · Bản nháp" : item.status === "archived" ? " · Lưu trữ" : ""}</option>)}
            </select>
          </label>
          <label className="grid gap-1 text-xs font-medium">Ngày dạy
            <Input type="date" value={fields.lessonDay} onChange={(event) => change("lessonDay", event.target.value)} required />
          </label>
        </div>
        {course && (course.status === "draft" || course.visibility === "public" ? (
          <p className="text-xs text-muted-foreground">{course.status === "draft" ? "Khóa học đang là bản nháp." : "Sau khi công bố, mọi học sinh có thể xem."}</p>
        ) : (
          <label className="grid gap-1 text-xs font-medium sm:w-fit">Ai có thể xem
            <select className={control} value={fields.allStudents ? "all" : "members"} onChange={(event) => change("allStudents", event.target.value === "all")}>
              <option value="members">Học viên của khóa ({course._count?.members ?? 0})</option>
              <option value="all">Tất cả học sinh</option>
            </select>
          </label>
        ))}
        <Suspense fallback={<p role="status">Đang mở trình soạn…</p>}>
          <LessonNoteEditor markdown={fields.markdown} onChange={(value) => change("markdown", value)} />
        </Suspense>
        {saved.isError && <p role="alert" className="text-sm text-destructive">{errorText(saved.error)}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="ghost" disabled={saved.isPending} onClick={onCancel}>Hủy</Button>
          {!note?.publishedAt && <Button type="submit" variant="outline" disabled={!valid || saved.isPending}>Lưu nháp</Button>}
          <Button type="submit" value="publish" disabled={!canPublish || saved.isPending}><Send /> {note?.publishedAt ? "Cập nhật bản công bố" : "Công bố"}</Button>
        </div>
      </div>
    </form>
  );
}

export default function LessonNotes() {
  const { user } = useAuthContext();
  const canWrite = user?.role === "admin" || user?.role === "teacher";
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState(() => params.get("q") ?? "");
  const [courseId, setCourseId] = useState(() => params.get("course") ?? "");
  const id = params.get("note");
  const mode = canWrite ? params.get("mode") : null;
  const editing = mode === "new" || (mode === "edit" && !!id);
  const listVisible = !id && !editing;
  const listScroll = useRef(0);
  const page = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const main = page.current?.closest("main");
    if (main) main.scrollTop = listVisible ? listScroll.current : 0;
  }, [listVisible, id, mode]);
  const client = useQueryClient();
  const notesKey = ["lesson-notes", user?.id];
  const list = useQuery({ queryKey: notesKey, queryFn: () => api.get<Note[]>("/lesson-notes").then((r) => r.data), enabled: !!user && listVisible });
  const courses = useQuery({ queryKey: ["lesson-note-courses", user?.id], queryFn: () => api.get<Course[]>("/lesson-notes/courses").then((r) => r.data), enabled: canWrite });
  const options = courses.data ?? [...new Map((list.data ?? []).map((note) => [note.course.id, note.course])).values()];
  const term = search.trim().toLocaleLowerCase("vi");
  const filtered = (list.data ?? []).filter((note) => (!courseId || note.course.id === courseId) && `${note.title} ${note.course.title}`.toLocaleLowerCase("vi").includes(term));
  const detailKey = ["lesson-note", user?.id, id];
  const detail = useQuery({
    queryKey: detailKey,
    queryFn: () => api.get<Detail>(`/lesson-notes/${encodeURIComponent(id!)}`).then((r) => r.data),
    enabled: !!id && !!user && mode !== "new",
  });
  const hide = useMutation({
    mutationFn: (note: Detail) => api.post(`/lesson-notes/${note.id}/unpublish`, { updatedAt: note.updatedAt }),
    onSuccess: async () => {
      await Promise.all([client.invalidateQueries({ queryKey: notesKey }), client.invalidateQueries({ queryKey: detailKey })]);
    },
  });
  const note = detail.data;
  function destination(noteId?: string, editorMode?: "edit" | "new") {
    const next = new URLSearchParams(params);
    next.delete("mode");
    next.delete("note");
    if (search) next.set("q", search);
    else next.delete("q");
    if (courseId) next.set("course", courseId);
    else next.delete("course");
    if (noteId) next.set("note", noteId);
    if (editorMode) next.set("mode", editorMode);
    return next;
  }
  const onSaved = async (savedId: string) => {
    await Promise.all([client.invalidateQueries({ queryKey: notesKey }), client.invalidateQueries({ queryKey: ["lesson-note", user?.id, savedId] })]);
    setParams(destination(savedId), { replace: true });
  };

  return (
    <div ref={page} className="mx-auto w-full min-w-0 max-w-5xl">
      {canWrite && courses.isError && <p role="alert" className="mb-3 text-sm">Không tải được khóa học. <Button size="xs" variant="outline" onClick={() => void courses.refetch()}>Tải lại</Button></p>}
      {listVisible ? (
        <section aria-labelledby="notes-title">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h1 id="notes-title" className="text-2xl font-semibold tracking-tight">Ghi chú buổi học</h1>
            {canWrite && <Button disabled={!courses.data?.length} onClick={() => setParams(destination(undefined, "new"))}><Plus /> Ghi chú mới</Button>}
          </div>
          <div className="flex flex-wrap gap-2">
            <div className="relative min-w-40 flex-1 sm:max-w-sm">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input className="pl-8" placeholder="Tìm ghi chú…" aria-label="Tìm ghi chú" value={search} onChange={(event) => setSearch(event.target.value)} />
            </div>
            <select aria-label="Lọc theo khóa học" className={control + " max-w-full sm:max-w-xs"} value={courseId} onChange={(event) => setCourseId(event.target.value)}>
              <option value="">Tất cả khóa học</option>
              {options.map((course) => <option key={course.id} value={course.id}>{courseName(course)}</option>)}
            </select>
          </div>
          {list.isPending && <p role="status" className="py-5 text-sm">Đang tải ghi chú…</p>}
          {list.isError && <p role="alert" className="py-5 text-sm">{errorText(list.error)} <Button size="xs" variant="outline" onClick={() => void list.refetch()}>Tải lại</Button></p>}
          {list.isSuccess && (filtered.length ? (
            <ul className="mt-4 divide-y overflow-hidden rounded-lg border bg-card">
              {filtered.map((item) => <li key={item.id}>
                <Link to={{ search: destination(item.id).toString() }} onClick={() => {
                  listScroll.current = page.current?.closest("main")?.scrollTop ?? 0;
                  hide.reset();
                }} className="group flex min-w-0 items-center gap-3 px-3 py-3 hover:bg-muted/50 focus-visible:outline-ring focus-visible:-outline-offset-2 sm:px-4">
                  <FileText className="hidden size-5 shrink-0 text-muted-foreground sm:block" />
                  <div className="min-w-0 flex-1">
                    <span className="block break-words font-semibold leading-snug group-hover:text-primary">{item.title}</span>
                    {!courseId && <span className="block truncate text-xs leading-5 text-muted-foreground">{courseName(item.course)}</span>}
                  </div>
                  {!item.publishedAt && <span className="text-xs text-muted-foreground">Bản nháp</span>}
                  <time dateTime={item.lessonDay} className="shrink-0 text-xs tabular-nums text-muted-foreground">{displayDay(item.lessonDay)}</time>
                  <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
                </Link>
              </li>)}
            </ul>
          ) : <p className="mt-4 border-t py-5 text-sm text-muted-foreground">{search || courseId ? "Không tìm thấy ghi chú." : "Chưa có ghi chú buổi học."}</p>)}
        </section>
      ) : editing && (mode === "new" || note) ? (
        <Editor key={mode === "new" ? "new" : id} note={mode === "edit" ? note : undefined} courses={courses.data ?? []} initialCourse={courseId}
          onCancel={() => setParams(destination(id ?? undefined), { replace: true })} onSaved={onSaved} />
      ) : (
        <div className="mx-auto max-w-[58rem]">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <Link to={{ search: destination().toString() }} className="inline-flex min-h-8 items-center gap-1.5 rounded text-sm font-medium text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" /> Các buổi học</Link>
            {canWrite && note && <div className="flex gap-1">
              {note.publishedAt && <Button size="sm" variant="ghost" disabled={hide.isPending} onClick={() => hide.mutate(note)}>Ẩn ghi chú</Button>}
              <Button size="sm" variant="outline" disabled={hide.isPending || !courses.data} onClick={() => setParams(destination(note.id, "edit"))}><FilePenLine /> Sửa</Button>
            </div>}
          </div>
          {hide.isError && <p role="alert" className="mb-2 text-sm text-destructive">{errorText(hide.error)}</p>}
          {note ? <Reader key={note.id} note={note} /> : detail.isError
            ? <p role="alert">{errorText(detail.error)} <Button size="xs" variant="outline" onClick={() => void detail.refetch()}>Tải lại</Button></p>
            : <p role="status">Đang mở ghi chú…</p>}
        </div>
      )}
    </div>
  );
}

function Reader({ note }: { note: Detail }) {
  const body = useRef<HTMLDivElement>(null);
  const [headings, setHeadings] = useState<HTMLElement[]>([]);
  useLayoutEffect(() => {
    setHeadings(Array.from(body.current?.querySelectorAll<HTMLElement>("h1, h2, h3") ?? []));
  }, [note.markdown]);
  return (
    <article className="min-w-0 rounded-lg border bg-card px-4 py-5 sm:px-8 sm:py-7">
      <div className="mb-5 border-b pb-4">
        <p className="mb-1.5 text-sm font-medium text-primary">{courseName(note.course)}{!note.publishedAt && " · Bản nháp"}</p>
        <h1 className="break-words text-2xl font-semibold leading-tight tracking-tight sm:text-3xl">{note.title}</h1>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
          <p><time dateTime={note.lessonDay}>{displayDay(note.lessonDay)}</time> · {note.author.fullName}</p>
          {headings.length >= 3 && <label className="inline-flex max-w-full items-center gap-1">
            <List className="size-4 shrink-0" />
            <select value="" aria-label="Trong bài" className="w-24 cursor-pointer bg-card py-1 text-foreground" onChange={(event) => {
              const heading = headings[Number(event.target.value)];
              heading?.setAttribute("tabindex", "-1");
              heading?.focus({ preventScroll: true });
              heading?.scrollIntoView({ block: "start" });
            }}>
              <option disabled value="">Trong bài</option>
              {headings.map((heading, index) => <option key={index} value={index}>{heading.textContent}</option>)}
            </select>
          </label>}
        </div>
      </div>
      <div ref={body}>{note.markdown.trim() ? <LessonNoteMarkdown markdown={note.markdown} /> : <p className="text-sm text-muted-foreground">Ghi chú chưa có nội dung.</p>}</div>
    </article>
  );
}
