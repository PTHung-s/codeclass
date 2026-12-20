import { useCallback, useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CircleStop, LayoutGrid, List, PlayCircle, Trash2, UserPlus, Users } from "lucide-react";
import api from "../../../lib/api";
import { cn } from "../../../lib/utils";
import { socketSend, socketSubscribe } from "../../../lib/socket";
import { Card, CardContent } from "../../../components/ui/card";
import { Badge } from "../../../components/ui/badge";
import { Button } from "../../../components/ui/button";
import { useConfirmContext } from "../../../hooks/useConfirm";
import { usePresence } from "../../../hooks/usePresence";
import { usePersistedState } from "../../../hooks/usePersistedState";
import LiveGrid from "./LiveGrid";
import AddStudentDialog from "./AddStudentDialog";
import SessionReplay from "./SessionReplay";
import StudentTimeline from "./StudentTimeline";
import {
  formatClock,
  formatDateVN,
  type LiveCell,
  type RecParticipant,
  type RecSessionListItem,
} from "./recordingUtils";

/**
 * Teacher dashboard for lesson recording.
 *
 * Start captures every student currently online and auto-enrolls students who
 * join mid-session. Multiple recordings on the same day are preserved.
 */
export default function RecordingPage() {
  const qc = useQueryClient();
  const confirm = useConfirmContext();
  const online = usePresence();

  const [live, setLive] = useState<Map<string, LiveCell>>(new Map());
  const [showAdd, setShowAdd] = useState(false);
  const [openSessionId, setOpenSessionId] = useState<string | null>(null);
  const [inspectUserId, setInspectUserId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = usePersistedState<"current" | "saved">("monitor-recording:view", "current");
  const [grid, setGrid] = usePersistedState("monitor-recording:grid", false);
  const [search, setSearch] = usePersistedState("monitor-recording:search", "");
  const [attention, setAttention] = usePersistedState("monitor-recording:attention", false);

  const { data: activeData, isLoading: activeLoading, isError: activeError, refetch: refetchActive } = useQuery({
    queryKey: ["recording-active"],
    queryFn: () => api.get("/recordings/active").then((r) => r.data),
  });

  const { data: sessions = [], isLoading: sessionsLoading, isError: sessionsError, refetch: refetchSessions } = useQuery<RecSessionListItem[]>({
    queryKey: ["recordings"],
    queryFn: () => api.get("/recordings").then((r) => r.data),
  });

  const active = activeData?.active || null;
  const isRecording = !!active;

  // Hydrate LiveGrid tiles from server snapshot (survives F5 / tab switches).
  useEffect(() => {
    const cells = activeData?.liveCells as LiveCell[] | undefined;
    if (!Array.isArray(cells) || !cells.length) return;
    setLive((prev) => {
      const next = new Map(prev);
      for (const cell of cells) {
        const old = next.get(cell.userId);
        if (!old || (cell.lastEventAt ?? 0) >= (old.lastEventAt ?? 0)) {
          next.set(cell.userId, { ...old, ...cell });
        }
      }
      return next;
    });
  }, [activeData]);

  const participants: RecParticipant[] = useMemo(() => {
    if (!active?.participants) return [];
    return active.participants
      .map((p: any) => ({
        id: p.id,
        userId: p.userId,
        fullName: p.user?.fullName || "?",
        nickname: p.user?.nickname ?? null,
        avatarUrl: p.user?.avatarUrl ?? null,
        joinedAt: p.joinedAt ?? "",
        addedManually: !!p.addedManually,
        activeSeconds: 0,
        tabOutCount: p.tabOutCount ?? 0,
        runCount: p.runCount ?? 0,
        finalCode: null,
        eventCount: 0,
      }))
      .sort((a: RecParticipant, b: RecParticipant) => a.fullName.localeCompare(b.fullName, "vi"));
  }, [active]);

  const participantIds = useMemo(() => new Set(participants.map((p) => p.userId)), [participants]);
  const visibleParticipants = participants.filter((p) =>
    (p.fullName + " " + (p.nickname || "")).toLocaleLowerCase("vi").includes(search.trim().toLocaleLowerCase("vi")) &&
    (!attention || live.get(p.userId)?.tabbedOut || (live.get(p.userId)?.lastEventType === "run" && live.get(p.userId)?.passed === false))
  );
  const selectedId = inspectUserId ?? visibleParticipants[0]?.userId ?? null;

  const refetchAll = useCallback(() => {
    qc.invalidateQueries({ queryKey: ["recording-active"] });
    qc.invalidateQueries({ queryKey: ["recordings"] });
  }, [qc]);

  // Live updates: batched cells every 2s, tab-outs/runs/pastes pushed immediately.
  useEffect(() => {
    const unsub = socketSubscribe((msg) => {
      if (msg.type === "recording_live" && Array.isArray(msg.payload?.cells)) {
        setLive((prev) => {
          const next = new Map(prev);
          for (const cell of msg.payload.cells as LiveCell[]) {
            const old = next.get(cell.userId);
            next.set(cell.userId, { ...old, ...cell });
          }
          return next;
        });
      } else if (msg.type === "recording_started") {
        setLive(new Map());
        refetchAll();
      } else if (msg.type === "recording_ended") {
        setLive(new Map());
        setInspectUserId(null);
        refetchAll();
      } else if (msg.type === "recording_participant_added" || msg.type === "__socket_open") {
        refetchAll();
      } else if (msg.type === "recording_error") {
        setError(msg.payload?.message || "Có lỗi xảy ra");
      }
    });
    return unsub;
  }, [refetchAll]);

  const onlineStudentCount = online.length;

  const handleStart = async () => {
    setError(null);
    setBusy(true);
    socketSend("recording_start", {});
    setTimeout(() => {
      refetchAll();
      setBusy(false);
    }, 800);
  };

  const handleEnd = async () => {
    const ok = await confirm({
      title: "Kết thúc buổi ghi",
      message: "Kết thúc và lưu lại buổi ghi này? Các buổi ghi trước đó trong ngày vẫn được giữ nguyên.",
    });
    if (!ok) return;
    setBusy(true);
    socketSend("recording_end", {});
    setTimeout(() => {
      refetchAll();
      setBusy(false);
    }, 800);
  };

  const handleDelete = async (id: string) => {
    const ok = await confirm({ title: "Xóa buổi ghi", message: "Xóa vĩnh viễn buổi ghi này?", variant: "danger" });
    if (!ok) return;
    try {
      await api.delete(`/recordings/${id}`);
      if (openSessionId === id) setOpenSessionId(null);
      refetchAll();
    } catch (err: any) {
      setError(err.response?.data?.error || "Không xóa được");
    }
  };

  if (openSessionId) {
    return <SessionReplay recordingId={openSessionId} onBack={() => setOpenSessionId(null)} />;
  }

  return (
    <div className="space-y-4">
      {/* Control bar */}
      <Card className="sticky top-0 z-20 shadow-sm">
        <CardContent className="flex flex-wrap items-center gap-3 p-4">
          {activeLoading ? <span className="text-sm text-muted-foreground">Đang tải...</span> : activeError ? <span className="text-sm">Không tải được buổi ghi. <button onClick={() => refetchActive()} className="text-primary">Thử lại</button></span> : isRecording ? (
            <>
              <span className="inline-flex items-center gap-2 text-sm font-bold text-red-600 dark:text-red-400">
                <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-red-500" />
                Đang ghi
              </span>
              <Badge variant="secondary" className="text-[10px]">
                Bắt đầu {formatClock(active.startedAt)}
              </Badge>
              <Badge variant="secondary" className="text-[10px]">
                <Users className="mr-1 h-3 w-3" /> {participants.length} học sinh
              </Badge>
              <div className="flex-1" />
              <Button variant="outline" size="sm" onClick={() => setShowAdd(true)}>
                <UserPlus className="h-3.5 w-3.5" /> Thêm học sinh
              </Button>
              <Button variant="destructive" size="sm" onClick={handleEnd} disabled={busy}>
                <CircleStop className="h-3.5 w-3.5" /> Kết thúc & lưu
              </Button>
            </>
          ) : (
            <>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold">Chưa ghi buổi nào</p>
                <p className="text-xs text-muted-foreground">{onlineStudentCount} học sinh online</p>
              </div>
              <Button variant="default" size="sm" onClick={handleStart} disabled={busy}>
                <PlayCircle className="h-4 w-4" /> Bắt đầu ghi
              </Button>
            </>
          )}
        </CardContent>
      </Card>

      {error && (
        <div className="rounded-lg border border-rose-500/40 bg-red-500/10 px-3 py-2 text-xs text-rose-700 dark:bg-red-950/30 dark:text-rose-300">
          {error}
        </div>
      )}

      <div className="flex gap-2 border-b">
        <button type="button" onClick={() => setView("current")} className={cn("border-b-2 px-3 py-2 text-sm", view === "current" ? "border-primary text-primary" : "border-transparent text-muted-foreground")}>Buổi hiện tại</button>
        <button type="button" onClick={() => setView("saved")} className={cn("border-b-2 px-3 py-2 text-sm", view === "saved" ? "border-primary text-primary" : "border-transparent text-muted-foreground")}>Bản ghi</button>
      </div>

      {/* Live view */}
      {view === "current" && isRecording && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <input value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Tìm học sinh" placeholder="Tìm học sinh..." className="h-9 rounded-md border bg-background px-3 text-sm" />
            <Button size="sm" variant={attention ? "default" : "outline"} onClick={() => setAttention(!attention)} aria-pressed={attention}>Cần xem</Button>
            <span className="text-xs text-muted-foreground">{visibleParticipants.length} học sinh</span>
            <div className="ml-auto flex gap-1">
              <Button size="sm" variant={!grid ? "secondary" : "ghost"} onClick={() => setGrid(false)} aria-pressed={!grid}><List className="h-4 w-4" /> Danh sách</Button>
              <Button size="sm" variant={grid ? "secondary" : "ghost"} onClick={() => setGrid(true)} aria-pressed={grid}><LayoutGrid className="h-4 w-4" /> Lưới</Button>
            </div>
          </div>
          {grid ? <LiveGrid participants={visibleParticipants} live={live} onSelect={(id) => { setInspectUserId(id); setGrid(false); }} /> :
            <div className="grid items-start gap-3 lg:grid-cols-[minmax(260px,340px)_minmax(0,1fr)]">
              <div className="max-h-[70vh] overflow-auto rounded-xl border bg-card">
                {visibleParticipants.map((p) => {
                  const cell = live.get(p.userId);
                  return <button type="button" key={p.userId} onClick={() => setInspectUserId(p.userId)} aria-pressed={selectedId === p.userId} className={cn("flex w-full items-center justify-between gap-3 border-b px-4 py-3 text-left last:border-0 hover:bg-muted/50", selectedId === p.userId && "bg-primary/10")}>
                    <span className="min-w-0"><span className="block truncate text-sm font-semibold">{p.fullName}</span><span className="block truncate text-xs text-muted-foreground">{cell?.label || "Chưa có hoạt động"}</span></span>
                    {cell?.tabbedOut && <span className="shrink-0 text-xs text-amber-600 dark:text-amber-400">Ở tab khác</span>}
                    {!cell?.tabbedOut && cell?.lastEventType === "run" && cell.passed === false && <span className="shrink-0 text-xs text-amber-600 dark:text-amber-400">Chạy lỗi</span>}
                  </button>;
                })}
                {!visibleParticipants.length && <p className="p-5 text-center text-sm text-muted-foreground">Không có học sinh phù hợp.</p>}
              </div>
              <Card><CardContent className="p-4">
                {selectedId ? <StudentTimeline key={selectedId} recordingId={active.id} userId={selectedId} isLive /> : <p className="py-8 text-center text-sm text-muted-foreground">Chọn học sinh.</p>}
              </CardContent></Card>
            </div>}
        </div>
      )}

      {/* Saved sessions */}
      {view === "saved" && <div>
        {sessionsLoading ? <p className="p-4 text-sm text-muted-foreground">Đang tải...</p> : sessionsError ? <p className="p-4 text-sm">Không tải được bản ghi. <button onClick={() => refetchSessions()} className="text-primary">Thử lại</button></p> : !sessions.length ? (
          <Card>
            <CardContent className="px-4 py-10 text-center text-xs text-muted-foreground">
              Chưa có bản ghi.
            </CardContent>
          </Card>
        ) : (
          <Card>
            <CardContent className="divide-y p-0">
              {sessions.map((s) => (
                <div key={s.id} className="flex items-center gap-3 px-3 py-2.5">
                  <button className="min-w-0 flex-1 text-left" onClick={() => setOpenSessionId(s.id)}>
                    <span className="flex items-center gap-2">
                      <span className="text-xs font-semibold">{formatDateVN(s.sessionDate)}</span>
                      {s.status === "recording" && (
                        <Badge variant="secondary" className="bg-red-500/15 text-[9px] font-bold text-red-600 dark:text-red-400">
                          ĐANG GHI
                        </Badge>
                      )}
                    </span>
                    <span className="mt-0.5 block text-[10px] text-muted-foreground">
                      {formatClock(s.startedAt)}
                      {s.endedAt ? ` – ${formatClock(s.endedAt)}` : ""} · {s.participantCount} học sinh ·{" "}
                      {s.startedBy?.fullName}
                    </span>
                  </button>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    className={cn("", s.status === "recording" && "opacity-40")}
                    disabled={s.status === "recording"}
                    aria-label="Xóa bản ghi"
                    onClick={() => handleDelete(s.id)}
                    title={s.status === "recording" ? "Hãy kết thúc buổi ghi trước" : "Xóa"}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              ))}
            </CardContent>
          </Card>
        )}
      </div>}

      <AddStudentDialog
        open={showAdd}
        onClose={() => setShowAdd(false)}
        existingUserIds={participantIds}
        onAdd={(userId) => socketSend("recording_add", { userId })}
      />
    </div>
  );
}
