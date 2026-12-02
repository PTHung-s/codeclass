import { useState, type CSSProperties } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Bot, Eye, Plus, Users } from "lucide-react";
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
export interface Room extends Omit<RoomSummary, "count"> {
  winner: number | null;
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
  if (!roomId) return <RoomList staff={isStaff(user?.role)} />;
  return <RoomScreen key={roomId} roomId={roomId} userId={user?.id ?? ""} student={user?.role === "student"} />;
}

function RoomList({ staff }: { staff: boolean }) {
  const [title, setTitle] = useState("");
  const navigate = useNavigate();
  const rooms = useQuery({
    queryKey: ["robot-rooms"], queryFn: () => api.get<{ compiler: boolean; rooms: RoomSummary[] }>("/robot-arena").then(({ data }) => data),
    refetchInterval: 4000,
  });
  const create = useMutation({
    mutationFn: () => api.post<{ id: string }>("/robot-arena", { title: title.trim() }),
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
      </header>
      {create.isError && <p role="alert" className="text-sm text-destructive">{robotError(create.error)}</p>}
      {rooms.data?.compiler === false && <p role="status" className="text-sm text-muted-foreground">Máy chủ chưa sẵn sàng chạy C++.</p>}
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
  const roomQuery = useQuery({
    queryKey: ["robot-room", roomId],
    queryFn: () => api.get<Room>(`/robot-arena/${roomId}`).then(({ data }) => data),
    refetchInterval: (query) => query.state.error ? false : query.state.data?.status === "playing" ? 250 : 1200,
    retry: false,
  });
  const action = useMutation({
    mutationFn: (name: "join" | "start") => api.post(`/robot-arena/${roomId}/${name}`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["robot-room", roomId] }),
  });
  const room = roomQuery.data;
  if (!room) return <div className="space-y-3">
    <Link className="text-sm text-primary" to="/robot-arena">Về sảnh robot</Link>
    <p role="status">{roomQuery.isError ? robotError(roomQuery.error) : "Đang tải phòng…"}</p>
  </div>;
  const robot = room.players.find(({ id }) => id === room.self);
  const winner = room.players.find(({ id }) => id === room.winner);
  const share = async () => { try { await navigator.clipboard.writeText(location.href); } catch { /* URL remains available */ } };
  return (
    <div className="mx-auto max-w-[1560px] space-y-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          <Link to="/robot-arena" aria-label="Về sảnh robot" className="rounded-lg p-2 hover:bg-muted"><ArrowLeft className="size-4" /></Link>
          <h1 className="break-words text-xl font-semibold">{room.title}</h1>
          {room.observer && <span className="inline-flex items-center gap-1 text-xs text-muted-foreground"><Eye className="size-4" /> Quan sát</span>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => void share()}>Chép liên kết</Button>
          {room.status === "lobby" && student && !robot && <Button size="sm" disabled={action.isPending} onClick={() => action.mutate("join")}>Tham gia</Button>}
          {room.status === "lobby" && room.owner && <Button size="sm" disabled={action.isPending || room.players.length < 2} onClick={() => action.mutate("start")}>Bắt đầu</Button>}
        </div>
      </header>
      {action.isError && <p role="alert" className="text-sm text-destructive">{robotError(action.error)}</p>}
      {roomQuery.isError && <Button variant="outline" onClick={() => void roomQuery.refetch()}>Kết nối lại</Button>}
      {room.status === "finished" && <p role="status" className="rounded-lg border bg-card p-3 font-medium">{winner ? `${winner.name} thắng trận` : "Trận đấu đã kết thúc"}</p>}
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(300px,1fr)]">
        <section className="min-w-0 rounded-xl border bg-white p-3 text-slate-900 sm:p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-sm">
            <span className="font-medium">Chiến trường</span>
            {robot?.position && <span className="font-mono text-xs">[{robot.position.row}][{robot.position.col}]</span>}
            <span className="text-xs text-slate-600">{room.players.filter(({ alive }) => alive).length} robot</span>
          </div>
          <RobotBoard room={room} />
          <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-xs">
            {room.players.map((player) => <span key={player.id} className={cn("inline-flex items-center gap-1.5", !player.alive && "text-slate-500 line-through")}>
              <span className={cn("size-1.5 rounded-full", player.id === room.self ? "bg-teal-600" : "bg-slate-400")} />
              {player.id} · {player.name}
            </span>)}
          </div>
        </section>
        {robot ? <RobotEditor room={room} userId={userId} canRun={room.status === "playing" && robot.alive} /> : (
          <aside className="rounded-xl border bg-card p-4 text-sm text-muted-foreground">
            {room.status === "lobby" ? "Đang chờ học sinh tham gia." : "Đang xem trận đấu."}
          </aside>
        )}
      </div>
    </div>
  );
}

function RobotBoard({ room }: { room: Room }) {
  const rows = room.board.length;
  const cols = room.board[0].length;
  const tileStyle = (position: Position): CSSProperties => ({ top: `${position.row * 100 / rows}%`, left: `${position.col * 100 / cols}%` });
  return <div className="robot-board" aria-label="Bản đồ robot" style={{
    aspectRatio: `${cols} / ${rows}`, gridTemplateColumns: `repeat(${cols}, minmax(0,1fr))`,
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
