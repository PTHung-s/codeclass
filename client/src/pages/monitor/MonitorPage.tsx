import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { CalendarCheck, LayoutGrid, List, Loader2, Plus, Presentation, Users, Video } from "lucide-react";
import { usePresence, type PresenceStudent } from "../../hooks/usePresence";
import { usePersistedState } from "../../hooks/usePersistedState";
import { useToast } from "../../hooks/useToast";
import api from "../../lib/api";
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
  const navigate = useNavigate();
  const toast = useToast();
  const students = usePresence();
  const [boardMenuOpen, setBoardMenuOpen] = useState(false);
  const [boardLoading, setBoardLoading] = useState(false);
  const [boardSending, setBoardSending] = useState(false);
  const [liveBoards, setLiveBoards] = useState<Array<{ id: string; title: string; courseTitle: string | null; onlineCount: number }>>([]);
  const [tab, setTab] = usePersistedState<"live" | "recording" | "streak">("monitor:tab", "live");
  const [query, setQuery] = usePersistedState("monitor:query", "");
  const [attention, setAttention] = usePersistedState("monitor:attention", false);
  const [grid, setGrid] = usePersistedState("monitor:grid", false);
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

  useEffect(() => {
    if (!boardMenuOpen) return;
    const onDown = (e: MouseEvent) => {
      if ((e.target as HTMLElement | null)?.closest("[data-monitor-wb-menu]")) return;
      setBoardMenuOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [boardMenuOpen]);

  const openBoardPicker = async () => {
    const next = !boardMenuOpen;
    setBoardMenuOpen(next);
    if (!next) return;
    setBoardLoading(true);
    try {
      const { data } = await api.get<{ boards: Array<{ id: string; title: string; courseTitle: string | null; onlineCount: number }> }>("/whiteboards/live-summary");
      setLiveBoards(data.boards ?? []);
    } catch {
      setLiveBoards([]);
    } finally {
      setBoardLoading(false);
    }
  };

  const sendCodeToBoard = async (targetBoardId: string | null) => {
    if (!selected?.code || boardSending) return;
    setBoardSending(true);
    const language: "cpp" | "python" = selected.codeLanguage?.toLowerCase().includes("py") ? "python" : "cpp";
    const shortName = selected.fullName.trim().split(/\s+/).slice(-1)[0] || "student";
    const fileTitle = `${shortName}.${language === "python" ? "py" : "cpp"}`;
    try {
      let id = targetBoardId;
      if (id) {
        await api.post(`/whiteboards/${encodeURIComponent(id)}/code-panel`, {
          code: selected.code,
          language,
          title: fileTitle,
        });
      } else {
        const { data } = await api.post<{ id: string }>("/whiteboards", {
          title: `Chữa bài · ${selected.fullName}`.slice(0, 140),
          status: "live",
          initialCodePanel: { open: true, language, code: selected.code, stdin: "", title: fileTitle },
        });
        id = data.id;
      }
      setBoardMenuOpen(false);
      navigate(`/whiteboard/${id}`);
    } catch {
      toast.error({ title: "Không gửi được code lên bảng" });
    } finally {
      setBoardSending(false);
    }
  };

  return (
    <div className="mx-auto max-w-[1600px] space-y-3">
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
                  <div className="mb-2 flex items-center justify-between text-xs text-muted-foreground">
                    <span>{selected.codeLanguage?.toUpperCase() || "Code"}</span>
                    {selected.code && (
                      <div className="flex items-center gap-3">
                        <div className="relative" data-monitor-wb-menu>
                          <button
                            type="button"
                            onClick={() => void openBoardPicker()}
                            className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
                          >
                            <Presentation className="h-3.5 w-3.5" /> Chữa trên bảng
                          </button>
                          {boardMenuOpen && (
                            <div className="dropdown-in absolute right-0 top-full z-30 mt-1.5 w-64 max-w-[calc(100vw-1.5rem)] rounded-xl border border-border bg-popover p-1 text-xs text-popover-foreground shadow-lg">
                              <p className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                                Chọn bảng đang dạy
                              </p>
                              {boardLoading ? (
                                <div className="flex items-center justify-center gap-1.5 py-4 text-muted-foreground">
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" /> Đang tải...
                                </div>
                              ) : liveBoards.length === 0 ? (
                                <p className="px-2 py-2.5 text-center text-[11px] text-muted-foreground">Chưa có bảng LIVE nào.</p>
                              ) : (
                                <div className="max-h-44 overflow-y-auto">
                                  {liveBoards.map((b) => (
                                    <button
                                      key={b.id}
                                      type="button"
                                      disabled={boardSending}
                                      onClick={() => void sendCodeToBoard(b.id)}
                                      className="flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left hover:bg-muted disabled:opacity-50"
                                    >
                                      <span className="min-w-0 truncate font-medium">{b.title}</span>
                                      <span className="shrink-0 text-[10px] tabular-nums text-muted-foreground">{b.onlineCount} xem</span>
                                    </button>
                                  ))}
                                </div>
                              )}
                              <div className="my-1 h-px bg-border" />
                              <button
                                type="button"
                                disabled={boardSending}
                                onClick={() => void sendCodeToBoard(null)}
                                className="flex w-full items-center gap-1.5 rounded-lg px-2 py-1.5 text-left font-medium text-primary hover:bg-primary/10 disabled:opacity-50"
                              >
                                {boardSending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
                                Tạo bảng LIVE mới với code này
                              </button>
                            </div>
                          )}
                        </div>
                        <button type="button" onClick={() => navigator.clipboard.writeText(selected.code || "")} className="hover:text-foreground">Chép code</button>
                      </div>
                    )}
                  </div>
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
