import { useRef, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import { CalendarDays, Eye, FilePenLine, NotebookPen, Plus, Search, Send } from "lucide-react";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import { useAuthContext } from "../../contexts/AuthContext";
import api from "../../lib/api";
import { cn } from "../../lib/utils";
import LessonNoteMarkdown from "./LessonNoteMarkdown";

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
  const [preview, setPreview] = useState(false);
  const editor = useRef<HTMLTextAreaElement>(null);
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

  function insert(prefix: string, suffix: string, placeholder: string) {
    const input = editor.current;
    const start = input?.selectionStart ?? fields.markdown.length;
    const end = input?.selectionEnd ?? start;
    const value = fields.markdown.slice(start, end) || placeholder;
    const markdown = fields.markdown.slice(0, start) + prefix + value + suffix + fields.markdown.slice(end);
    if (markdown.length > 100_000) return;
    change("markdown", markdown);
    setPreview(false);
    requestAnimationFrame(() => {
      editor.current?.focus();
      editor.current?.setSelectionRange(start + prefix.length, start + prefix.length + value.length);
    });
  }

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
        <div className="overflow-hidden rounded-md border">
          <div className="flex flex-wrap items-center justify-between gap-1 border-b bg-muted/40 p-1.5">
            <div className="flex gap-1" role="group" aria-label="Chế độ soạn">
              <Button type="button" size="xs" variant={preview ? "ghost" : "secondary"} aria-pressed={!preview} onClick={() => setPreview(false)}><FilePenLine /> Soạn</Button>
              <Button type="button" size="xs" variant={preview ? "secondary" : "ghost"} aria-pressed={preview} onClick={() => setPreview(true)}><Eye /> Xem trước</Button>
            </div>
            {!preview && <div className="flex gap-1">
              <Button type="button" size="xs" variant="ghost" onClick={() => insert("\n## ", "\n", "Tiêu đề mục")}>Tiêu đề</Button>
              <Button type="button" size="xs" variant="ghost" onClick={() => insert("\n```cpp\n", "\n```\n", "cout << value;")}>Code</Button>
              <Button type="button" size="xs" variant="ghost" onClick={() => insert("\n$$\n", "\n$$\n", "O(n \\log n)")}>LaTeX</Button>
            </div>}
          </div>
          {preview ? (
            <div className="min-h-72 p-4">
              {fields.markdown.trim() ? <LessonNoteMarkdown markdown={fields.markdown} /> : <p className="text-sm text-muted-foreground">Chưa có nội dung để xem trước.</p>}
            </div>
          ) : <textarea ref={editor} aria-label="Nội dung Markdown" className="block min-h-72 w-full resize-y bg-background p-3 font-mono text-sm leading-6 outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/40" value={fields.markdown} onChange={(event) => change("markdown", event.target.value)} maxLength={100_000} spellCheck={false} placeholder="Viết ghi chú bằng Markdown…" />}
        </div>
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
  const [search, setSearch] = useState("");
  const [courseId, setCourseId] = useState("");
  const [mode, setMode] = useState<"read" | "edit" | "new">("read");
  const client = useQueryClient();
  const notesKey = ["lesson-notes", user?.id];
  const list = useQuery({ queryKey: notesKey, queryFn: () => api.get<Note[]>("/lesson-notes").then((r) => r.data), enabled: !!user });
  const courses = useQuery({ queryKey: ["lesson-note-courses", user?.id], queryFn: () => api.get<Course[]>("/lesson-notes/courses").then((r) => r.data), enabled: canWrite });
  const options = courses.data ?? [...new Map((list.data ?? []).map((note) => [note.course.id, note.course])).values()];
  const term = search.trim().toLocaleLowerCase("vi");
  const filtered = (list.data ?? []).filter((note) => (!courseId || note.course.id === courseId) && `${note.title} ${note.course.title}`.toLocaleLowerCase("vi").includes(term));
  const id = params.get("note") ?? filtered[0]?.id;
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
  const filterCourse = (value: string) => {
    setCourseId(value);
    setParams({});
  };
  const onSaved = async (savedId: string) => {
    await Promise.all([client.invalidateQueries({ queryKey: notesKey }), client.invalidateQueries({ queryKey: ["lesson-note", user?.id, savedId] })]);
    setCourseId("");
    setSearch("");
    setParams({ note: savedId });
    setMode("read");
  };

  return (
    <div className="mx-auto max-w-6xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="flex items-center gap-2 text-xl font-semibold tracking-tight"><NotebookPen className="size-5 text-primary" /> Ghi chú buổi học</h1>
        {canWrite && mode === "read" && <Button disabled={courses.isPending || courses.isError || !courses.data?.length} onClick={() => setMode("new")}><Plus /> Ghi chú mới</Button>}
      </div>
      {canWrite && courses.isError && <p role="alert" className="text-sm text-destructive">Không tải được khóa học. <Button size="xs" variant="outline" onClick={() => void courses.refetch()}>Tải lại</Button></p>}
      <div className="grid min-w-0 gap-3 lg:grid-cols-[17rem_minmax(0,1fr)]">
        <aside className={cn("min-w-0 self-start rounded-xl border bg-card", mode !== "read" && "hidden")}>
          <div className="grid gap-2 border-b p-2.5">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input className="pl-8" placeholder="Tìm ghi chú…" aria-label="Tìm ghi chú" value={search} onChange={(event) => {
                setSearch(event.target.value);
                setParams({}, { replace: true });
              }} />
            </div>
            <select aria-label="Lọc theo khóa học" className={control} value={courseId} onChange={(event) => filterCourse(event.target.value)}>
              <option value="">Tất cả khóa học</option>
              {options.map((course) => <option key={course.id} value={course.id}>{courseName(course)}</option>)}
            </select>
          </div>
          {list.isPending && <p role="status" className="p-3 text-sm text-muted-foreground">Đang tải ghi chú…</p>}
          {list.isError && <p role="alert" className="p-3 text-sm text-destructive">{errorText(list.error)} <Button size="xs" variant="outline" onClick={() => void list.refetch()}>Tải lại</Button></p>}
          {list.isSuccess && (filtered.length ? (
            <ul className="max-h-52 space-y-0.5 overflow-y-auto p-1.5 lg:max-h-[32rem]">
              {filtered.map((item) => <li key={item.id}>
                <button type="button" aria-current={item.id === id ? "true" : undefined} onClick={() => { hide.reset(); setParams({ note: item.id }); }}
                  className={cn("w-full rounded-md px-2.5 py-2 text-left hover:bg-muted focus-visible:outline focus-visible:outline-ring", item.id === id && "bg-primary/10 hover:bg-primary/10")}>
                  <span className="block break-words text-sm font-medium">{item.title}</span>
                  <span className="mt-0.5 block truncate text-xs text-muted-foreground">{displayDay(item.lessonDay)} · {courseName(item.course)}{!item.publishedAt ? " · Bản nháp" : ""}</span>
                </button>
              </li>)}
            </ul>
          ) : <p className="p-3 text-sm text-muted-foreground">Không tìm thấy ghi chú.</p>)}
        </aside>
        {canWrite && (mode === "new" || (mode === "edit" && note)) ? (
          <div className="min-w-0 lg:col-span-2"><Editor key={mode === "new" ? "new" : note?.id} note={mode === "edit" ? note : undefined} courses={courses.data ?? []} initialCourse={courseId} onCancel={() => setMode("read")} onSaved={onSaved} /></div>
        ) : note ? (
          <article className="min-w-0 rounded-xl border bg-card">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b p-4 sm:p-5">
              <div className="min-w-0">
                <p className="mb-1 text-xs font-medium text-primary">{courseName(note.course)}{!note.publishedAt ? " · Bản nháp" : ""}</p>
                <h2 className="break-words text-xl font-semibold tracking-tight">{note.title}</h2>
                <p className="mt-2 flex items-center gap-1.5 text-xs text-muted-foreground"><CalendarDays className="size-3.5" /> {displayDay(note.lessonDay)} · {note.author.fullName}</p>
              </div>
              {canWrite && <div className="flex flex-wrap gap-1">
                {note.publishedAt && <Button size="sm" variant="ghost" disabled={hide.isPending} onClick={() => hide.mutate(note)}>Ẩn ghi chú</Button>}
                <Button size="sm" variant="outline" disabled={hide.isPending || !courses.data} onClick={() => setMode("edit")}><FilePenLine /> Sửa</Button>
              </div>}
              {hide.isError && <p role="alert" className="w-full text-xs text-destructive">{errorText(hide.error)}</p>}
            </div>
            <div className="max-w-4xl px-4 py-5 sm:px-6">
              {note.markdown.trim() ? <LessonNoteMarkdown markdown={note.markdown} /> : <p className="text-sm text-muted-foreground">Ghi chú chưa có nội dung.</p>}
            </div>
          </article>
        ) : <div className="grid min-h-56 place-items-center rounded-xl border bg-card p-4 text-center text-sm text-muted-foreground">
          {detail.isError ? <p role="alert">{errorText(detail.error)} <Button size="xs" variant="outline" onClick={() => void detail.refetch()}>Tải lại</Button></p>
            : id ? <p role="status">Đang mở ghi chú…</p> : "Chưa có ghi chú để xem."}
        </div>}
      </div>
    </div>
  );
}
