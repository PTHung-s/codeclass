import { useMemo } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "react-router-dom";
import api from "../../lib/api";
import { useAuthContext } from "../../contexts/AuthContext";
import { isStaff } from "../../lib/roles";
import { PageHeader } from "../../components/ui/page-header";
import { Card, CardContent } from "../../components/ui/card";
import { Button } from "../../components/ui/button";
import { ErrorBoundary } from "../../components/ui/ErrorBoundary";
import { useToast } from "../../hooks/useToast";
import { gameRoomOrder, readGameRooms } from "../../lib/gameRooms";
import {
  ArrowRight,
  Bot,
  CheckCircle2,
  Clock,
  Gamepad2,
  Play,
  Plus,
  Sparkles,
  Swords,
  Users,
} from "lucide-react";

interface ArenaRow {
  id: string;
  title: string;
  status: string;
  phase: string;
  mode: string;
  arenaType: string;
  questionCount: number;
  createdAt: string;
  players?: { user?: { id: string } }[];
}

interface DuelRow {
  id: string;
  title: string;
  status: string;
  language: string;
  createdAt: string;
  players?: { userId: string }[];
}

export default function GameHub() {
  const navigate = useNavigate();
  const toast = useToast();
  const { user } = useAuthContext();
  const staff = isStaff(user?.role);
  const joinArena = useMutation({
    mutationFn: ({ id }: { id: string; to: string }) => api.post(`/arenas/${id}/join`),
    onSuccess: (_, { to }) => navigate(to),
    onError: (error: any) => toast.error({ title: "Không vào được phòng", message: error?.response?.data?.error }),
  });

  const debugQ = useQuery<ArenaRow[]>({
    queryKey: ["arenas", "debug"],
    queryFn: () => api.get("/arenas", { params: { type: "debug" } }).then(({ data }) => readGameRooms<ArenaRow>(data)),
    refetchInterval: 10_000,
  });

  const quizQ = useQuery<ArenaRow[]>({
    queryKey: ["arenas", "quiz"],
    queryFn: () => api.get("/arenas", { params: { type: "quiz" } }).then(({ data }) => readGameRooms<ArenaRow>(data)),
    refetchInterval: 10_000,
  });

  const duelQ = useQuery<DuelRow[]>({
    queryKey: ["code-duel-rooms"],
    queryFn: () => api.get("/code-duel").then(({ data }) => readGameRooms<DuelRow>(data)),
    refetchInterval: 10_000,
  });
  const robotQ = useQuery({
    queryKey: ["robot-rooms"],
    queryFn: () => api.get<{ compiler: boolean; rooms: { id: string; title: string; status: string; count: number }[] }>("/robot-arena").then(({ data }) => data),
    refetchInterval: 10_000,
  });

  const activeRooms = useMemo(() => {
    const rooms: Array<{
      key: string;
      game: "Debug Arena" | "Quiz Arena" | "Code Duel" | "Đấu trường robot";
      title: string;
      statusLabel: string;
      order: number;
      action: string;
      joinArenaId?: string;
      players: number;
      to: string;
      tone: string;
    }> = [];

    for (const robot of robotQ.data?.rooms ?? []) {
      if (robot.status === "finished") continue;
      rooms.push({
        key: `robot-${robot.id}`,
        game: "Đấu trường robot",
        title: robot.title,
        statusLabel: robot.status === "lobby" ? "Đang chờ" : "Đang đấu",
        order: robot.status === "lobby" ? 1 : 0,
        action: "Vào phòng",
        players: robot.count,
        to: `/robot-arena/${robot.id}`,
        tone: "bg-teal-500/10 text-teal-700 dark:text-teal-400",
      });
    }
    for (const a of debugQ.data || []) {
      if (a.mode === "practice" || a.status === "finished") continue;
      const joined = a.players?.some((player) => player.user?.id === user?.id);
      const canJoin = !staff && !joined && a.status === "lobby";
      rooms.push({
        key: `debug-${a.id}`,
        game: "Debug Arena",
        title: a.title,
        statusLabel: a.status === "lobby" ? "Đang chờ" : "Đang diễn ra",
        order: gameRoomOrder(a.status),
        action: canJoin ? "Tham gia" : !staff && joined ? "Tiếp tục" : "Vào phòng",
        joinArenaId: canJoin ? a.id : undefined,
        players: a.players?.length ?? 0,
        to: `/arena/${a.id}`,
        tone: "bg-sky-500/10 text-sky-600 dark:text-sky-400",
      });
    }
    for (const q of quizQ.data || []) {
      if (q.mode === "practice" || q.status === "finished") continue;
      const joined = q.players?.some((player) => player.user?.id === user?.id);
      const canJoin = !staff && !joined && q.status === "lobby";
      rooms.push({
        key: `quiz-${q.id}`,
        game: "Quiz Arena",
        title: q.title,
        statusLabel: q.status === "lobby" ? "Đang chờ" : "Đang diễn ra",
        order: gameRoomOrder(q.status),
        action: canJoin ? "Tham gia" : !staff && joined ? "Tiếp tục" : "Vào phòng",
        joinArenaId: canJoin ? q.id : undefined,
        players: q.players?.length ?? 0,
        to: `/quiz-arena/${q.id}`,
        tone: "bg-indigo-500/10 text-indigo-600 dark:text-indigo-400",
      });
    }
    for (const d of duelQ.data || []) {
      if (["finished", "podium", "draft"].includes(d.status)) continue;
      rooms.push({
        key: `duel-${d.id}`,
        game: "Code Duel",
        title: d.title,
        statusLabel: d.status === "lobby" ? "Đang chờ" : d.status === "judging" ? "Đang chấm" : "Đang diễn ra",
        order: gameRoomOrder(d.status),
        action: staff ? "Vào phòng" : d.players?.some((player) => player.userId === user?.id) ? "Tiếp tục" : "Tham gia",
        players: d.players?.length ?? 0,
        to: `/code-duel/${d.id}`,
        tone: "bg-rose-500/10 text-rose-600 dark:text-rose-400",
      });
    }
    return rooms.sort((a, b) => a.order - b.order);
  }, [debugQ.data, quizQ.data, duelQ.data, robotQ.data, staff, user?.id]);

  const roomQueries = [debugQ, quizQ, duelQ, robotQ];
  const failedQueries = roomQueries.filter((query) => query.isError);

  const modes = [
    {
      name: "Đấu trường robot",
      icon: Bot,
      tone: "bg-teal-500/10 text-teal-700 dark:text-teal-400",
      listPath: "/robot-arena",
      createPath: "/robot-arena",
      openCount: (robotQ.data?.rooms ?? []).filter(({ status }) => status !== "finished").length,
    },
    {
      name: "Debug Arena",
      icon: Gamepad2,
      tone: "bg-sky-500/10 text-sky-600 dark:text-sky-400",
      listPath: "/arena",
      createPath: "/arena/new",
      openCount: (debugQ.data || []).filter((a) => a.mode !== "practice" && a.status !== "finished").length,
    },
    {
      name: "Quiz Arena",
      icon: Sparkles,
      tone: "bg-indigo-500/10 text-indigo-600 dark:text-indigo-400",
      listPath: "/quiz-arena",
      createPath: "/quiz-arena/new",
      openCount: (quizQ.data || []).filter((a) => a.mode !== "practice" && a.status !== "finished").length,
    },
    {
      name: "Code Duel",
      icon: Swords,
      tone: "bg-rose-500/10 text-rose-600 dark:text-rose-400",
      listPath: "/code-duel",
      createPath: "/code-duel/new",
      openCount: (duelQ.data || []).filter((d) => !["finished", "podium", "draft"].includes(d.status)).length,
    },
  ];

  return (
    <ErrorBoundary>
      <div className="mx-auto max-w-6xl space-y-5">
        <PageHeader
          title="Sảnh trò chơi"
        />

        <Card>
          <CardContent className="p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-sm font-semibold">
                <Clock className="size-4 text-primary" />
                Phòng đang mở
              </h2>
            </div>

            {failedQueries.length > 0 && (
              <div role="status" className="flex items-center justify-between gap-2 text-sm">
                <span>Không tải được một số phòng.</span>
                <Button variant="outline" size="sm" onClick={() => failedQueries.forEach((query) => void query.refetch())}>Thử lại</Button>
              </div>
            )}
            {!activeRooms.length && !failedQueries.length && (
              <p className="py-3 text-center text-sm text-muted-foreground">
                {roomQueries.some((query) => query.isPending) ? "Đang tải phòng…" : "Chưa có phòng đang mở."}
              </p>
            )}
            {activeRooms.length > 0 && (
              <div className="divide-y divide-border rounded-lg border">
                {activeRooms.map((r) => (
                  <Link
                    key={r.key}
                    to={r.to}
                    onClick={(event) => {
                      if (!r.joinArenaId || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
                      event.preventDefault();
                      if (!joinArena.isPending) joinArena.mutate({ id: r.joinArenaId, to: r.to });
                    }}
                    className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 text-xs transition-colors hover:bg-muted/40"
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-2.5">
                      <span className={`shrink-0 rounded-md px-2 py-0.5 text-[11px] font-semibold ${r.tone}`}>
                        {r.game}
                      </span>
                      <span className="truncate font-semibold text-foreground">{r.title}</span>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="inline-flex items-center gap-1 text-muted-foreground tabular-nums">
                        <Users className="size-3.5" /> {r.players}
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                        <CheckCircle2 className="size-3" /> {r.statusLabel}
                      </span>
                      <span className="inline-flex items-center gap-1 font-semibold text-primary">
                        <Play className="size-3" /> {r.action}
                      </span>
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {modes.map((m) => (
            <Card key={m.name} className="surface-interactive flex flex-col justify-between">
              <CardContent className="flex flex-1 flex-col justify-between gap-2 p-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <div className={`grid size-8 shrink-0 place-items-center rounded-lg ${m.tone}`}>
                      <m.icon className="size-4.5" />
                    </div>
                    <h2 className="truncate text-sm font-semibold text-foreground">{m.name}</h2>
                  </div>
                  {m.openCount > 0 && <span className="shrink-0 text-xs text-muted-foreground">{m.openCount} phòng</span>}
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <Button size="sm" variant="default" className="flex-1" onClick={() => navigate(m.listPath)}>
                    Vào sảnh <ArrowRight className="ml-1 size-3.5" />
                  </Button>
                  {staff && (
                    <Button size="sm" variant="outline" onClick={() => navigate(m.createPath)}>
                      <Plus className="mr-1 size-3.5" /> Tạo phòng
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      </div>
    </ErrorBoundary>
  );
}
