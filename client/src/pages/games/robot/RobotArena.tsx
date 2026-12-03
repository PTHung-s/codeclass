import { useRef, useState, type CSSProperties } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Bot, CircleAlert, CircleCheck, Code2, Eye, Link2, Map, Plus, RotateCcw, Target, Users } from "lucide-react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useAuthContext } from "../../../contexts/AuthContext";
import { isStaff } from "../../../lib/roles";
import api from "../../../lib/api";
import { Button } from "../../../components/ui/button";
import { Input } from "../../../components/ui/input";
import { cn } from "../../../lib/utils";
import RobotEditor, { type RobotRun } from "./RobotEditor";
import "./robotArena.css";

interface Position { row: number; col: number }
interface Player {
  id: number;
  name: string;
  alive: boolean;
  position: Position | null;
  motion: (Position & { startedAt: number; endsAt: number; blocked: boolean }) | null;
}
interface RoomSummary { id: string; title: string; status: "lobby" | "playing" | "finished"; count: number }
type Readiness = { ready: true } | { ready: false; error: string };
export interface Room extends Omit<RoomSummary, "count"> {
  winner: number | null;
  practice: boolean;
  owner: boolean;
  observer: boolean;
  self: number | null;
  serverTime: number;
  board: number[][];
  players: Player[];
  events: (Position & { id: number; type: "contact" | "edit" | "eliminated"; robotId: number })[];
  runs: RobotRun[];
  consoleLines: string[];
}

export function robotError(error: unknown) {
  const message = (error as { response?: { data?: { error?: string } } })?.response?.data?.error;
  return message || "Không thực hiện được thao tác. Thử lại.";
}

export default function RobotArena() {
  const { roomId } = useParams();
  const { user } = useAuthContext();
  if (!roomId) return <RoomList staff={isStaff(user?.role)} student={user?.role === "student"} />;
  return <RoomScreen key={roomId} roomId={roomId} userId={user?.id ?? ""} student={user?.role === "student"} />;
}

function useReadiness(enabled: boolean) {
  return useQuery({
    queryKey: ["robot-readiness"],
    queryFn: () => api.get<Readiness>("/robot-arena/readiness").then(({ data }) => data),
    enabled,
    refetchInterval: enabled ? 30_000 : false,
    retry: false,
  });
}

function ReadinessStatus({ check }: { check: ReturnType<typeof useReadiness> }) {
  const ready = !check.isError && check.data?.ready === true;
  const message = check.isFetching && !ready ? "Đang kiểm tra C++…" : check.isError ? robotError(check.error)
    : check.data?.ready === false ? check.data.error : ready ? "C++ sẵn sàng" : "Chưa kiểm tra C++.";
  return <div className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border bg-card px-2.5 py-1.5 text-sm">
    <span role="status" className="flex items-center gap-2">
      {check.isFetching && !ready ? <span className="size-4 animate-spin rounded-full border-2 border-muted-foreground border-r-transparent" />
        : ready ? <CircleCheck className="size-4 shrink-0 text-teal-600 dark:text-teal-400" />
          : <CircleAlert className="size-4 shrink-0 text-amber-600 dark:text-amber-400" />}
      {message}
    </span>
    {!ready && !check.isFetching && <Button size="sm" variant="outline" onClick={() => void check.refetch()}>Kiểm tra lại</Button>}
  </div>;
}

function RoomList({ staff, student }: { staff: boolean; student: boolean }) {
  const [title, setTitle] = useState("");
  const navigate = useNavigate();
  const rooms = useQuery({
    queryKey: ["robot-rooms"], queryFn: () => api.get<{ compiler: boolean; rooms: RoomSummary[] }>("/robot-arena").then(({ data }) => data),
    refetchInterval: 4000,
  });
  const readiness = useReadiness(staff);
  const create = useMutation({
    mutationFn: () => api.post<{ id: string }>("/robot-arena", { title: title.trim() }),
    onSuccess: ({ data }) => navigate(`/robot-arena/${data.id}`),
  });
  const practice = useMutation({
    mutationFn: () => api.post<{ id: string }>("/robot-arena/practice"),
    onSuccess: ({ data }) => navigate(`/robot-arena/${data.id}`),
  });
  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <Link className="inline-flex items-center gap-2 text-sm text-muted-foreground" to="/games"><ArrowLeft className="size-4" /> Sảnh trò chơi</Link>
      <header className="flex flex-wrap items-center justify-between gap-3 border-b pb-4">
        <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight"><Bot className="size-6" /> Đấu trường robot</h1>
        {staff && <form className="flex flex-wrap gap-2" onSubmit={(event) => { event.preventDefault(); if (title.trim()) create.mutate(); }}>
          <Input className="w-48" placeholder="Tên phòng" aria-label="Tên phòng" maxLength={80} value={title} onChange={(event) => setTitle(event.target.value)} />
          <Button type="submit" disabled={create.isPending || !title.trim()}><Plus /> Tạo phòng</Button>
        </form>}
        {student && <Button disabled={practice.isPending} onClick={() => practice.mutate()}><Target /> Luyện tập</Button>}
      </header>
      {create.isError && <p role="alert" className="text-sm text-destructive">{robotError(create.error)}</p>}
      {practice.isError && <p role="alert" className="text-sm text-destructive">{robotError(practice.error)}</p>}
      {staff && <ReadinessStatus check={readiness} />}
      {rooms.isPending ? <p>Đang tải phòng…</p> : rooms.isError ? <Button variant="outline" onClick={() => void rooms.refetch()}>Tải lại phòng</Button> :
        <div className="divide-y overflow-hidden rounded-xl border bg-card">
          {rooms.data.rooms.length === 0 && <p className="p-6 text-sm text-muted-foreground">Chưa có phòng.</p>}
          {rooms.data.rooms.map((room) => <Link key={room.id} to={`/robot-arena/${room.id}`} className="flex flex-wrap items-center justify-between gap-3 p-4 hover:bg-muted/40">
            <span className="font-medium">{room.title}</span>
            <span className="flex items-center gap-3 text-sm text-muted-foreground">
              {room.status === "lobby" ? "Đang chờ" : room.status === "playing" ? "Đang đấu" : "Đã kết thúc"}
              <Users className="size-4" /> {room.count}
            </span>
          </Link>)}
        </div>}
    </div>
  );
}

function RoomScreen({ roomId, userId, student }: { roomId: string; userId: string; student: boolean }) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const roomQuery = useQuery({
    queryKey: ["robot-room", roomId],
    queryFn: () => api.get<Room>(`/robot-arena/${roomId}`).then(({ data }) => data),
    refetchInterval: (query) => query.state.error ? false : query.state.data?.status === "playing" ? 250 : 1200,
    retry: false,
  });
  const room = roomQuery.data;
  const hostLobby = room?.status === "lobby" && room.owner && room.observer;
  const readiness = useReadiness(Boolean(hostLobby));
  const action = useMutation({
    mutationFn: (name: "join" | "start") => api.post(`/robot-arena/${roomId}/${name}`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["robot-room", roomId] }),
    onError: (_error, name) => { if (name === "start") void readiness.refetch(); },
  });
  const reset = useMutation({
    mutationFn: () => api.post<{ id: string }>(`/robot-arena/${roomId}/reset`),
    onSuccess: ({ data }) => navigate(`/robot-arena/${data.id}`, { replace: true }),
  });
  if (!room) return <div className="space-y-2 p-3">
    <Link className="text-sm text-primary" to="/robot-arena">Về sảnh robot</Link>
    <p role="status">{roomQuery.isError ? robotError(roomQuery.error) : "Đang tải phòng…"}</p>
  </div>;
  const robot = room.players.find(({ id }) => id === room.self);
  const winner = room.players.find(({ id }) => id === room.winner);
  const status = room.status === "finished"
    ? room.practice ? "Hoàn thành bài luyện tập" : winner ? `${winner.name} thắng trận` : "Đã kết thúc"
    : room.status === "lobby" ? "Phòng chờ" : room.practice ? null : "Đang đấu";
  const share = async () => { try { await navigator.clipboard.writeText(location.href); } catch { /* URL remains available */ } };
  return (
    <div className="robot-room flex h-full min-h-0 flex-col bg-muted/30">
      <header className="flex min-h-11 shrink-0 flex-wrap items-center justify-between gap-x-2 gap-y-0.5 border-b bg-card px-2 py-1">
        <div className="flex min-w-0 flex-1 items-center gap-1.5">
          <Link to="/robot-arena" aria-label="Về sảnh robot" title="Về sảnh robot" className="grid size-8 shrink-0 place-items-center rounded-md hover:bg-muted"><ArrowLeft className="size-4" /></Link>
          <h1 className="truncate text-base font-semibold" title={room.title}>{room.title}</h1>
          {status && <span role="status" className="min-w-0 truncate border-l pl-1.5 text-xs text-muted-foreground" title={status}>{status}</span>}
          {room.observer && <span className="shrink-0 text-muted-foreground" title="Quan sát"><Eye className="size-3.5" aria-label="Quan sát" /></span>}
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {robot && <span className="shrink-0 font-medium text-xs text-teal-700 dark:text-teal-400">Robot #{robot.id}</span>}
          {robot?.position && <code className="shrink-0 text-xs text-muted-foreground">x={robot.position.col} y={robot.position.row}</code>}
          {room.practice ? <Button variant="outline" size="sm" disabled={reset.isPending || roomQuery.isError} onClick={() => reset.mutate()}><RotateCcw /> Đặt lại</Button>
            : <Button variant="ghost" size="icon-sm" aria-label="Chép liên kết" title="Chép liên kết" onClick={() => void share()}><Link2 /></Button>}
          {room.status === "lobby" && student && !robot && <Button size="sm" disabled={action.isPending} onClick={() => action.mutate("join")}>Tham gia</Button>}
          {hostLobby && <Button size="sm" disabled={action.isPending || room.players.length < 2 || readiness.isError || readiness.data?.ready !== true} onClick={() => action.mutate("start")}>Bắt đầu</Button>}
        </div>
      </header>
      {(action.isError || reset.isError) && <p role="alert" className="border-b px-3 py-1 text-sm text-destructive">{robotError(action.error || reset.error)}</p>}
      {roomQuery.isError && <div className="border-b px-2 py-1"><Button variant="outline" size="sm" onClick={() => void roomQuery.refetch()}>Kết nối lại</Button></div>}
      {hostLobby && <div className="border-b px-2 py-1"><ReadinessStatus check={readiness} /></div>}
      {robot ? <RobotWorkspace room={room} robot={robot} userId={userId} /> : <RobotMapPanel room={room} />}
    </div>
  );
}

const mapShareKey = "codeclass.robot.mapShare";
const minMapShare = 32;
const maxMapShare = 63;
const limitMapShare = (value: number) => Math.max(minMapShare, Math.min(maxMapShare, Math.round(value)));

function RobotWorkspace({ room, robot, userId }: { room: Room; robot: Player; userId: string }) {
  const [view, setView] = useState<"map" | "code">("code");
  const [mapShare, setMapShare] = useState(() => {
    try { return limitMapShare(Number(localStorage.getItem(mapShareKey)) || 45); }
    catch { return 45; }
  });
  const panes = useRef<HTMLDivElement>(null);
  function resize(value: number, save: boolean) {
    const share = limitMapShare(value);
    setMapShare(share);
    if (save) {
      try { localStorage.setItem(mapShareKey, String(share)); } catch { /* current width still applies */ }
    }
  }
  function resizeAt(clientX: number, save: boolean) {
    const bounds = panes.current?.getBoundingClientRect();
    if (bounds?.width) resize((clientX - bounds.left - 4) / bounds.width * 100, save);
  }
  return <>
    <div className="robot-view-switch shrink-0 gap-1 border-b bg-card px-2 py-1" role="group" aria-label="Khu vực làm việc">
      <Button size="sm" variant={view === "map" ? "secondary" : "ghost"} aria-pressed={view === "map"} aria-controls="robot-map" onClick={() => setView("map")}><Map /> Bản đồ</Button>
      <Button size="sm" variant={view === "code" ? "secondary" : "ghost"} aria-pressed={view === "code"} aria-controls="robot-code" onClick={() => setView("code")}><Code2 /> Code</Button>
    </div>
    <div ref={panes} className="robot-workspace min-h-0 flex-1" data-view={view} style={{ "--robot-map-share": `${mapShare}%` } as CSSProperties}>
      <RobotMapPanel room={room} />
      <div className="robot-divider" role="separator" tabIndex={0} aria-label="Độ rộng bản đồ" aria-controls="robot-map" aria-orientation="vertical"
        aria-valuemin={minMapShare} aria-valuemax={maxMapShare} aria-valuenow={mapShare} aria-valuetext={`${mapShare}%`}
        onPointerDown={(event) => { if (event.button === 0) event.currentTarget.setPointerCapture(event.pointerId); }}
        onPointerMove={(event) => { if (event.currentTarget.hasPointerCapture(event.pointerId)) resizeAt(event.clientX, false); }}
        onPointerUp={(event) => { if (event.currentTarget.hasPointerCapture(event.pointerId)) resizeAt(event.clientX, true); }}
        onKeyDown={(event) => {
          const value = { ArrowLeft: mapShare - 3, ArrowRight: mapShare + 3, Home: minMapShare, End: maxMapShare }[event.key];
          if (value === undefined) return;
          event.preventDefault();
          resize(value, true);
        }} />
      <RobotEditor room={room} userId={userId} canRun={room.status === "playing" && robot.alive} />
    </div>
  </>;
}

function RobotMapPanel({ room }: { room: Room }) {
  return <section id="robot-map" aria-label="Bản đồ" className="robot-map-panel flex min-h-0 min-w-0 flex-1 flex-col">
    <div className="flex min-h-9 shrink-0 items-center gap-2 border-b bg-card px-2.5 text-xs">
      <span className="shrink-0 font-medium">Bản đồ</span>
      <div className="flex min-w-0 flex-1 items-center gap-2.5 overflow-x-auto whitespace-nowrap py-1.5" aria-label="Robot trong phòng" tabIndex={room.players.length > 0 ? 0 : undefined}>
        {room.players.map((player) => <span key={player.id} className={cn("inline-flex shrink-0 items-center gap-1", !player.alive && "text-muted-foreground line-through")}>
          <span className={cn("size-1.5 rounded-full", player.id === room.self ? "bg-teal-600 dark:bg-teal-400" : "bg-slate-400")} />
          {player.id} · {player.name}
        </span>)}
        {room.players.length === 0 && <span className="text-muted-foreground">Chưa có học sinh</span>}
      </div>
    </div>
    {room.practice && room.status === "playing" && <p className="shrink-0 px-2.5 py-1.5 text-xs text-muted-foreground">Dùng <code className="text-foreground">robotx++;</code> để đi từng ô tới Robot tập.</p>}
    {(room.status !== "lobby" || room.observer) && <div className="robot-map-area min-h-0 flex-1"><RobotBoard room={room} /></div>}
  </section>;
}

function RobotBoard({ room }: { room: Room }) {
  const rows = room.board.length;
  const cols = room.board[0].length;
  const tileStyle = (position: Position): CSSProperties => ({ top: `${position.row * 100 / rows}%`, left: `${position.col * 100 / cols}%` });
  return <div className="robot-board" aria-label="Bản đồ robot" style={{
    aspectRatio: `${cols} / ${rows}`, gridTemplateColumns: `repeat(${cols}, minmax(0,1fr))`,
    gridTemplateRows: `repeat(${rows}, minmax(0,1fr))`, "--board-ratio": cols / rows,
    "--tile-w": `${100 / cols}%`, "--tile-h": `${100 / rows}%`,
  } as CSSProperties}>
    {room.board.flatMap((row, r) => row.map((cell, c) => <span key={r * cols + c}
      className={cn("robot-tile", cell === -2 && "robot-fog", cell === -1 && "robot-wall")} title={`[${r}][${c}]`} />))}
    {room.events.map((event) => (
      <span key={event.id} className={`robot-event robot-event-${event.type}`} style={tileStyle(event)}>
        {event.type === "eliminated" && <span className="robot-drawing"><i /><b>{event.robotId}</b></span>}
      </span>
    ))}
    {room.players.map(({ id, position, alive, motion }) => {
      if (!position || !alive || room.status === "lobby") return null;
      const move = motion ? {
        "--step-x": `${(motion.col - position.col) * (motion.blocked ? 45 : 100)}%`,
        "--step-y": `${(motion.row - position.row) * (motion.blocked ? 45 : 100)}%`,
        animationDelay: `-${Math.min(500, Math.max(0, room.serverTime - motion.startedAt))}ms`,
      } : {};
      return <span key={id} className={cn("robot-piece", room.self === id && "robot-own")} style={tileStyle(position)} title={`Robot ${id}`}>
        <span key={motion?.startedAt ?? 0} className={cn("robot-drawing", motion && "robot-moving")} style={move}>
          <i /><b>{id}</b>
        </span>
      </span>;
    })}
  </div>;
}
