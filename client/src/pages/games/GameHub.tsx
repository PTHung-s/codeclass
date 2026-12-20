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

const GAME_COVERS: Record<string, string> = {
  "Đấu trường robot": "/games/robot-arena.webp?v=3",
  "Debug Arena": "/games/debug-arena.webp?v=3",
  "Quiz Arena": "/games/quiz-arena.webp?v=3",
  "Code Duel": "/games/code-duel.webp?v=3",
};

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
      category: "Lập trình Robot",
      modeTag: "Block & C++",
      subtitle: "Lập trình điều khiển robot chiến đấu, vượt chướng ngại và hạ đối thủ.",
      cover: "/games/robot-arena.webp?v=3",
      icon: Bot,
      iconBadge: "bg-teal-500/90 text-white shadow-[0_4px_14px_rgba(20,184,166,0.45)]",
      accentRing: "hover:border-teal-500/50",
      listPath: "/robot-arena",
      createPath: "/robot-arena",
      openCount: (robotQ.data?.rooms ?? []).filter(({ status }) => status !== "finished").length,
    },
    {
      name: "Debug Arena",
      category: "Săn Bug tốc độ",
      modeTag: "Tốc độ",
      subtitle: "Phát hiện lỗi ẩn và sửa code thần tốc để leo bảng điểm trực tiếp.",
      cover: "/games/debug-arena.webp?v=3",
      icon: Gamepad2,
      iconBadge: "bg-sky-500/90 text-white shadow-[0_4px_14px_rgba(14,165,233,0.45)]",
      accentRing: "hover:border-sky-500/50",
      listPath: "/arena",
      createPath: "/arena/new",
      openCount: (debugQ.data || []).filter((a) => a.mode !== "practice" && a.status !== "finished").length,
    },
    {
      name: "Quiz Arena",
      category: "Đấu trắc nghiệm",
      modeTag: "Nhiều người",
      subtitle: "Bấm chuông tranh tốc độ, trả lời chuẩn xác cùng cả lớp theo thời gian thực.",
      cover: "/games/quiz-arena.webp?v=3",
      icon: Sparkles,
      iconBadge: "bg-indigo-500/90 text-white shadow-[0_4px_14px_rgba(99,102,241,0.45)]",
      accentRing: "hover:border-indigo-500/50",
      listPath: "/quiz-arena",
      createPath: "/quiz-arena/new",
      openCount: (quizQ.data || []).filter((a) => a.mode !== "practice" && a.status !== "finished").length,
    },
    {
      name: "Code Duel",
      category: "Đối kháng 1v1",
      modeTag: "1v1 · Xếp hạng",
      subtitle: "So tài giải thuật trực tiếp với bạn bè — nộp đúng nhanh nhất để chiến thắng.",
      cover: "/games/code-duel.webp?v=3",
      icon: Swords,
      iconBadge: "bg-rose-500/90 text-white shadow-[0_4px_14px_rgba(244,63,94,0.45)]",
      accentRing: "hover:border-rose-500/50",
      listPath: "/code-duel",
      createPath: "/code-duel/new",
      openCount: (duelQ.data || []).filter((d) => !["finished", "podium", "draft"].includes(d.status)).length,
    },
  ];

  return (
    <ErrorBoundary>
      <div className="stagger-in mx-auto max-w-[1040px] space-y-4 pb-24">
        <PageHeader title="Sảnh trò chơi" />

        {/* Compact Open Rooms Strip */}
        <Card className="overflow-hidden">
          <CardContent className="p-3.5 sm:px-4">
            {failedQueries.length > 0 && (
              <div role="status" className="mb-2 flex items-center justify-between gap-2 text-xs text-amber-600 dark:text-amber-400">
                <span>Không tải được một số phòng.</span>
                <Button variant="outline" size="xs" onClick={() => failedQueries.forEach((query) => void query.refetch())}>
                  Thử lại
                </Button>
              </div>
            )}

            {activeRooms.length === 0 && !failedQueries.length ? (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
                    <Clock className="size-3.5" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-foreground">Phòng đang mở</p>
                    <p className="truncate text-[11px] text-muted-foreground">
                      {roomQueries.some((query) => query.isPending)
                        ? "Đang kiểm tra các đấu trường…"
                        : "Chưa có phòng đang mở — chọn một đấu trường bên dưới để bắt đầu."}
                    </p>
                  </div>
                </div>
                <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-border bg-muted/40 px-2.5 py-0.5 text-[11px] font-medium text-muted-foreground">
                  <span className="size-1.5 rounded-full bg-muted-foreground/50" />0 phòng live
                </span>
              </div>
            ) : activeRooms.length > 0 ? (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <h2 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-foreground">
                    <span className="size-2 animate-pulse rounded-full bg-emerald-500" />
                    Phòng đang mở ({activeRooms.length})
                  </h2>
                </div>
                <div className="grid gap-2 sm:grid-cols-2">
                  {activeRooms.map((r) => (
                    <Link
                      key={r.key}
                      to={r.to}
                      onClick={(event) => {
                        if (!r.joinArenaId || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
                        event.preventDefault();
                        if (!joinArena.isPending) joinArena.mutate({ id: r.joinArenaId, to: r.to });
                      }}
                      className="group flex items-center gap-3 rounded-xl border border-border bg-background/60 p-2 pr-3 text-xs transition-[border-color,background-color,transform] duration-150 hover:border-primary/40 hover:bg-muted/50 active:scale-[0.985]"
                    >
                      <img
                        src={GAME_COVERS[r.game]}
                        alt=""
                        className="h-11 w-16 shrink-0 rounded-lg object-cover ring-1 ring-border"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold ${r.tone}`}>
                            {r.game}
                          </span>
                          <span className="inline-flex shrink-0 items-center gap-0.5 text-[10px] text-muted-foreground tabular-nums">
                            <Users className="size-3" /> {r.players}
                          </span>
                        </div>
                        <p className="mt-0.5 truncate font-semibold text-foreground">{r.title}</p>
                      </div>
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-500/12 px-2.5 py-1 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                        <Play className="size-3" /> {r.action}
                      </span>
                    </Link>
                  ))}
                </div>
              </div>
            ) : null}
          </CardContent>
        </Card>

        {/* 2x2 Illustrated Arena Showcase */}
        <div className="grid gap-5 md:grid-cols-2">
          {modes.map((m) => (
            <Card
              key={m.name}
              interactive
              className={`group/arena flex flex-col overflow-hidden ${m.accentRing}`}
            >
              {/* 16:9 Hand-Painted Cover Banner */}
              <Link
                to={m.listPath}
                className="relative block aspect-[16/8.5] w-full overflow-hidden bg-slate-900 focus-visible:outline-none"
              >
                <img
                  src={m.cover}
                  alt={m.name}
                  loading="eager"
                  decoding="async"
                  className="h-full w-full object-cover transition-transform duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover/arena:scale-[1.04]"
                />
                {/* Readability scrim */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/85 via-black/30 via-40% to-transparent"
                />

                {/* Top badges */}
                <div className="absolute inset-x-3 top-3 flex items-center justify-between gap-2">
                  <span className="rounded-full border border-white/20 bg-black/45 px-2.5 py-0.5 text-[11px] font-semibold text-white backdrop-blur-md">
                    {m.category}
                  </span>
                  {m.openCount > 0 ? (
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/40 bg-emerald-950/75 px-2.5 py-0.5 text-[11px] font-bold text-emerald-300 backdrop-blur-md">
                      <span className="size-1.5 animate-pulse rounded-full bg-emerald-400" />
                      {m.openCount} phòng live
                    </span>
                  ) : (
                    <span className="rounded-full border border-white/20 bg-black/45 px-2.5 py-0.5 text-[11px] font-medium text-white/90 backdrop-blur-md">
                      {m.modeTag}
                    </span>
                  )}
                </div>

                {/* Bottom title overlay */}
                <div className="absolute inset-x-3.5 bottom-3 flex items-end gap-3">
                  <span className={`grid size-10 shrink-0 place-items-center rounded-xl ring-1 ring-white/25 backdrop-blur-sm ${m.iconBadge}`}>
                    <m.icon className="size-5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <h2 className="truncate text-lg font-bold leading-tight tracking-tight text-white drop-shadow-sm">
                      {m.name}
                    </h2>
                    <p className="mt-0.5 line-clamp-1 text-xs text-white/85 drop-shadow-sm">
                      {m.subtitle}
                    </p>
                  </div>
                </div>
              </Link>

              {/* Crisp Action Footer */}
              <CardContent className="flex items-center gap-2.5 p-3.5">
                <Button
                  size="sm"
                  variant="default"
                  className="flex-1"
                  onClick={() => navigate(m.listPath)}
                >
                  Vào sảnh <ArrowRight className="icon-nudge-right ml-1 size-3.5" />
                </Button>
                {staff && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => navigate(m.createPath)}
                  >
                    <Plus className="mr-1 size-3.5" /> Tạo phòng
                  </Button>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      </div>
    </ErrorBoundary>
  );
}
