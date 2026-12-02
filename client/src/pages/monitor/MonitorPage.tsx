import { useEffect, useMemo, useRef, useState } from "react";
import { CalendarCheck, LayoutGrid, List, MonitorPlay, Users, Video } from "lucide-react";
import { usePresence, type PresenceStudent } from "../../hooks/usePresence";
import StudentAvatar from "../../components/ui/StudentAvatar";
import { StudentName } from "../../components/ui/StudentName";
import RecordingPage from "./recording/RecordingPage";
import StreakOverviewTab from "../../components/streak/StreakOverviewTab";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import { cn } from "../../lib/utils";
import { socketIsOpen, socketSubscribe } from "../../lib/socket";

const statusLabels = { online: "Đang hoạt động", idle: "Nhàn rỗi", away: "Ở tab khác", offline: "Ngoại tuyến" };

export default function MonitorPage() {
  const students = usePresence();
  const [tab, setTab] = useState<"live" | "recording" | "streak">("live");
  const [query, setQuery] = useState("");
  const [attention, setAttention] = useState(false);
  const [grid, setGrid] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const detailRef = useRef<HTMLElement>(null);
  const [connected, setConnected] = useState(socketIsOpen);
  useEffect(() => socketSubscribe((message) => {
    if (message.type === "__socket_open") setConnected(true);
    if (message.type === "__socket_close") setConnected(false);
  }), []);
  const filtered = useMemo(() => [...students]
    .sort((a, b) => a.fullName.localeCompare(b.fullName, "vi"))
    .filter((s) => (!attention || s.status === "away" || s.status === "idle") &&
      (s.fullName + " " + (s.nickname || "")).toLocaleLowerCase("vi").includes(query.trim().toLocaleLowerCase("vi"))),
    [students, query, attention]);
  const selected = students.find((s) => s.userId === selectedId) ?? (!selectedId ? filtered[0] : null);

  return (
    <div className="mx-auto max-w-[1600px] space-y-4 px-4 py-6">
      <h1 className="flex items-center gap-2 text-2xl font-bold"><MonitorPlay className="h-6 w-6" /> Giám sát học sinh</h1>
      <nav className="flex gap-1 overflow-x-auto border-b" aria-label="Giám sát">
        {([{key:"live", label:"Đang online", icon:Users}, {key:"streak", label:"Chuỗi học", icon:CalendarCheck}, {key:"recording", label:"Ghi buổi học", icon:Video}] as const).map((item) => (
          <button key={item.key} type="button" onClick={() => setTab(item.key)} aria-current={tab === item.key ? "page" : undefined}
            className={cn("flex shrink-0 items-center gap-2 border-b-2 px-3 py-2.5 text-sm", tab === item.key ? "border-primary font-medium text-primary" : "border-transparent text-muted-foreground hover:text-foreground")}>
            <item.icon className="h-4 w-4" />{item.label}
          </button>
        ))}
      </nav>
      {!connected && <p role="status" className="rounded-lg bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-400">Mất kết nối trực tiếp · Đang kết nối lại</p>}
      {tab === "recording" ? <RecordingPage /> : tab === "streak" ? <StreakOverviewTab /> : (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <Input aria-label="Tìm học sinh" placeholder="Tìm học sinh..." value={query} onChange={(e) => setQuery(e.target.value)} className="h-9 w-full sm:w-56" />
            <Button size="sm" variant={attention ? "default" : "outline"} onClick={() => setAttention(!attention)} aria-pressed={attention}>Cần xem</Button>
            <span className="text-xs text-muted-foreground">{filtered.length} học sinh</span>
            <div className="ml-auto flex gap-1">
              <Button size="sm" variant={!grid ? "secondary" : "ghost"} onClick={() => setGrid(false)} aria-pressed={!grid}><List className="h-4 w-4" /> Danh sách</Button>
              <Button size="sm" variant={grid ? "secondary" : "ghost"} onClick={() => setGrid(true)} aria-pressed={grid}><LayoutGrid className="h-4 w-4" /> Lưới</Button>
            </div>
          </div>
          {filtered.length === 0 ? <p className="rounded-xl border bg-card p-8 text-center text-sm text-muted-foreground">Không có học sinh phù hợp.</p> : grid ? (
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {filtered.map((student) => <button type="button" key={student.userId} onClick={() => { setSelectedId(student.userId); setGrid(false); }} className="overflow-hidden rounded-xl border bg-card text-left hover:border-primary">
                <StudentRow student={student} />
                <pre className="h-32 overflow-hidden bg-slate-950 p-3 font-mono text-xs text-slate-100">{student.code || "Chưa có code"}</pre>
              </button>)}
            </div>
          ) : (
            <div className="grid items-start gap-3 lg:grid-cols-[minmax(260px,340px)_minmax(0,1fr)]">
              <div className="max-h-[70vh] overflow-auto rounded-xl border bg-card">
                {filtered.map((student) => <button key={student.userId} type="button" onClick={() => { setSelectedId(student.userId); if (window.innerWidth < 1024) detailRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }); }} aria-pressed={selected?.userId === student.userId} className={cn("block w-full border-b text-left last:border-0 hover:bg-muted/50", selected?.userId === student.userId && "bg-primary/10")}><StudentRow student={student} /></button>)}
              </div>
              <section ref={detailRef} className="min-w-0 rounded-xl border bg-card p-4" aria-label="Chi tiết học sinh">
                {selected ? <>
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><div><StudentName fullName={selected.fullName} nickname={selected.nickname} primaryClassName="font-semibold" /><p className="text-xs text-muted-foreground">{selected.codeLabel || selected.activityLabel}</p></div><span className="text-xs text-muted-foreground">{statusLabels[selected.status]}</span></div>
                  <div className="mb-2 flex justify-between text-xs text-muted-foreground"><span>{selected.codeLanguage?.toUpperCase() || "Code"}</span>{selected.code && <button type="button" onClick={() => navigator.clipboard.writeText(selected.code || "")} className="hover:text-foreground">Chép code</button>}</div>
                  <pre className="min-h-48 max-h-[65vh] overflow-auto rounded-lg bg-slate-950 p-4 font-mono text-xs leading-relaxed text-slate-100">{selected.code || "Chưa có code"}</pre>
                </> : <p className="py-12 text-center text-sm text-muted-foreground">Học sinh đã ngoại tuyến.</p>}
              </section>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function StudentRow({ student }: { student: PresenceStudent }) {
  return <div className="flex items-center gap-3 p-3">
    <StudentAvatar studentId={student.userId} fullName={student.fullName} nickname={student.nickname} avatarUrl={student.avatarUrl} size="sm" clickable={false} />
    <span className="min-w-0 flex-1"><StudentName fullName={student.fullName} nickname={student.nickname} primaryClassName="text-sm font-semibold" /><span className="block truncate text-xs text-muted-foreground">{student.codeLabel || student.activityLabel}</span></span>
    <span className={cn("shrink-0 text-xs", student.status === "online" ? "text-emerald-600 dark:text-emerald-400" : "text-amber-600 dark:text-amber-400")}>{statusLabels[student.status]}</span>
  </div>;
}
