import { randomUUID } from "node:crypto";
import { compileRobotProgram, normalizeRobotConsoleCode, type ConsoleState } from "./robotCpp";
import { isRobotRunning, type RobotRoom } from "./robotArena";

type RunStatus = "compiling" | "running" | "done" | "error" | "stopped";
interface Run {
  id: string;
  blockId: string;
  status: RunStatus;
  output: string;
  result: number | null;
  error: string | null;
  controller: AbortController;
}

interface Workspace {
  runs: Run[];
  console: ConsoleState | null;
}

const workspaces = new WeakMap<RobotRoom, Map<string, Workspace>>();
let activeRuns = 0;

function workspace(room: RobotRoom, userId: string): Workspace {
  const players = workspaces.get(room) ?? new Map<string, Workspace>();
  workspaces.set(room, players);
  const state = players.get(userId) ?? { runs: [], console: null };
  players.set(userId, state);
  return state;
}

function active(run: Run) {
  return run.status === "running" || run.status === "compiling";
}

export function robotRuns(room: RobotRoom, userId: string) {
  const runs = workspace(room, userId).runs;
  const recent = new Set(runs.slice(-8));
  return runs.filter((run) => active(run) || recent.has(run)).map(({ controller, ...run }) => run);
}

export function stopRobotRun(room: RobotRoom, userId: string, runId: string) {
  const run = workspace(room, userId).runs.find(({ id }) => id === runId);
  if (run && active(run)) run.controller.abort();
}

export function stopRobotRuns(room: RobotRoom, userId: string) {
  for (const run of workspaces.get(room)?.get(userId)?.runs ?? []) {
    if (active(run)) run.controller.abort();
  }
}

export function robotConsoleLines(room: RobotRoom, userId: string) {
  return workspace(room, userId).console?.lines ?? [];
}

export function resetRobotConsole(room: RobotRoom, userId: string) {
  const state = workspace(room, userId);
  for (const run of state.runs) {
    if (run.blockId === "_console" && active(run)) run.controller.abort();
  }
  state.console = null;
}

export function startRobotRun(
  room: RobotRoom, userId: string, options: { blockId: string; code: string; library: string; input: number },
) {
  const robot = room.players.get(userId);
  if (room.status !== "playing" || !robot?.alive) return { error: "Robot hiện không thể chạy code." };
  const state = workspace(room, userId);
  const { blockId, code, library, input } = options;
  const inProgress = state.runs.filter(active);
  if (activeRuns >= 24 || inProgress.length >= 4 || inProgress.some((run) => run.blockId === blockId && run.status === "compiling")) {
    return { error: "Đang có nhiều khối chạy. Hãy đợi hoặc dừng một khối." };
  }
  const isConsole = blockId === "_console";
  const source = isConsole ? normalizeRobotConsoleCode(code) : code;
  if (isConsole && inProgress.some((run) => run.blockId === blockId)) return { error: "Bàn lệnh đang chạy." };
  const console = isConsole ? state.console ?? { library, lines: [], replies: [] } : null;
  if (console && (console.library !== library || console.lines.length >= 40 || console.replies.length >= 256)) {
    return { error: "Hãy lưu lệnh thành khối hoặc đặt lại bàn lệnh để dùng thư viện mới." };
  }
  const run: Run = { id: randomUUID(), blockId, status: "compiling", result: null, output: "", error: null, controller: new AbortController() };
  const recent = new Set(state.runs.slice(-12));
  state.runs = [...state.runs.filter((item) => active(item) || recent.has(item)), run];
  const signal = run.controller.signal;
  const execution = { room, robot, signal };
  activeRuns++;
  void (async () => {
    try {
      const program = await compileRobotProgram(source, library, input, console, signal);
      try {
        if (!isRobotRunning(execution)) throw new Error("Robot không còn hoạt động.");
        for (const previous of state.runs) {
          if (previous !== run && previous.blockId === blockId && previous.status === "running") previous.controller.abort();
        }
        run.status = "running";
        const { result, replay } = await program.play(execution, (line) => { run.output += line + "\n"; });
        if (console && !signal.aborted) {
          state.console = { library, lines: [...console.lines, source], replies: [...console.replies, ...replay] };
        }
        run.result = result;
        run.status = "done";
      } finally {
        await program.dispose();
      }
    } catch (error) {
      run.status = signal.aborted ? "stopped" : "error";
      if (!signal.aborted) run.error = error instanceof Error ? error.message : "Không chạy được khối.";
    } finally {
      activeRuns--;
    }
  })();
  return { id: run.id };
}
