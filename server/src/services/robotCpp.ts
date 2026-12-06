import { execFile, spawn } from "node:child_process";
import { chmod, chown, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createInterface } from "node:readline";
import {
  acquireSandboxSlot,
  buildSafeEnv,
  detectSandboxCapabilities,
  releaseSandboxSlot,
  SANDBOX_UNPRIVILEGED_GID,
  SANDBOX_UNPRIVILEGED_UID,
  wrapCommandForSandbox,
} from "../utils/codeSandbox";
import { validateCppCode } from "../utils/cppRunner";
import { isRobotRunning, robotCommand, type RobotExecution } from "./robotArena";

const PROTOCOL = "@robot";
const MAX_OUTPUT = 16_384;
const compileTimeout = 12_000;
const runtimeTimeout = 120_000;
type Reply = { command: string; value: number };
export interface ConsoleState { library: string; lines: string[]; replies: Reply[] }

const currentSource = String.raw`
#include <algorithm>
#include <array>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <iostream>
#include <string>
#include <vector>
using std::array;
using std::cout;
using std::endl;
using std::string;
using std::vector;
constexpr int UNKNOWN = -2, UP = 0, DOWN = 1, LEFT = 2, RIGHT = 3;
int arena_call(const char* command, int a = 0, int b = 0, int value = 0) {
  printf("\n@robot %s %d %d %d\n", command, a, b, value);
  fflush(stdout);
  int answer = UNKNOWN;
  if (scanf("%d", &answer) != 1) exit(1);
  return answer;
}
int row() { return arena_call("row"); }
int col() { return arena_call("col"); }
int id() { return arena_call("id"); }
struct ArenaCoordinate {
  bool isX;
  operator int() const { return isX ? col() : row(); }
  int operator=(int target) const { return arena_call(isX ? "setx" : "sety", target); }
  int operator=(const ArenaCoordinate& other) const { return operator=(static_cast<int>(other)); }
  int operator+=(int offset) const { return shift(offset); }
  int operator-=(int offset) const { return shift(offset >= -1 && offset <= 1 ? -offset : 2); }
  int operator++() const { return shift(1); }
  int operator--() const { return shift(-1); }
  int operator++(int) const { return shift(1, true); }
  int operator--(int) const { return shift(-1, true); }
private:
  int shift(int offset, bool readPrevious = false) const {
    return arena_call(isX ? "shiftx" : "shifty", offset, readPrevious);
  }
};
const ArenaCoordinate robotx{true}, roboty{false};
const struct ArenaRobotId { operator int() const { return id(); } } robotid{};
int move(int dr, int dc) { return arena_call("move", dr, dc); }
int move(int direction) {
  if (direction == UP) return move(-1, 0);
  if (direction == DOWN) return move(1, 0);
  if (direction == LEFT) return move(0, -1);
  if (direction == RIGHT) return move(0, 1);
  return UNKNOWN;
}
struct ArenaCell {
  int r, c;
  operator int() const { return arena_call("read", r, c); }
  int operator=(int value) { return arena_call("write", r, c, value); }
  int operator=(const ArenaCell& other) { return operator=(static_cast<int>(other)); }
};
struct ArenaRow { int r; ArenaCell operator[](int c) const { return {r, c}; } };
const struct ArenaMap { ArenaRow operator[](int r) const { return {r}; } } map;
`;

export function normalizeRobotConsoleCode(code: string) {
  const trimmed = code.trim();
  if (/[;{}]$/.test(trimmed)) return trimmed;
  const changesPosition = /^(?:(?:\+\+|--)\s*robot[xy]\b|robot[xy]\s*(?:\+\+|--|\+=|-=|=(?!=)))/.test(trimmed);
  return changesPosition ? `${trimmed};` : trimmed;
}

function consoleLine(line: string) {
  const value = line.trim();
  // A bare expression without a semicolon is printed. Statements use standard C++ syntax.
  return value && !/[;{}]$/.test(value) ? `cout << (${value}) << endl;` : value;
}

function buildSource(code: string, library: string, input: number, console: ConsoleState | null) {
  const earlier = console?.lines.map((line, index) => `#line 1 "command-${index + 1}"\n${consoleLine(line)}\n`).join("") ?? "";
  return `${currentSource}
#line 1 "library.cpp"
${library}
#line 1 "arena.cpp"
int main() {
  cout.setf(std::ios::unitbuf);
  const int input = ${input};
  auto block = [&]() -> int {
${earlier}
#line 1 "arena.cpp"
    arena_call("begin");
#line 1 "block.cpp"
${console ? consoleLine(code) : code}
#line 1 "arena.cpp"
    return 0;
  };
  const int result = block();
  printf("\\n@robot result %d\\n", result);
}
`;
}

type Readiness = { ready: true } | { ready: false; error: string };
let readiness: Promise<Readiness> | undefined;
let nextReadinessCheck = 0;

export function robotArenaReadiness() {
  if (!readiness || Date.now() >= nextReadinessCheck) {
    nextReadinessCheck = Infinity;
    readiness = checkReadiness().then((result) => {
      nextReadinessCheck = Date.now() + (result.ready ? 60_000 : 5_000);
      return result;
    });
  }
  return readiness;
}

async function checkReadiness(): Promise<Readiness> {
  if (process.platform !== "linux") return { ready: false, error: "Đấu trường cần máy chủ Linux." };
  let workDir: string | undefined;
  try {
    const cap = await detectSandboxCapabilities();
    if ((!cap.bwrapUsable && !cap.preloadUsable) || !cap.hasPrlimit) {
      return { ready: false, error: "Không chạy được sandbox C++ (Bubblewrap/LD_PRELOAD) hoặc prlimit trên máy chủ." };
    }
    const hasCompiler = await new Promise<boolean>((resolve) => {
      execFile("g++", ["--version"], { timeout: 2500 }, (error) => resolve(!error));
    });
    if (!hasCompiler) return { ready: false, error: "Máy chủ chưa có trình biên dịch g++." };

    workDir = await mkdtemp(path.join(tmpdir(), "codeclass-robot-check-"));
    const binary = await compileBinary(workDir, "int main() { return 0; }", new AbortController().signal);
    const { child, completed } = await launch(binary, [], workDir, runtimeTimeout, 128, AbortSignal.timeout(2500), true);
    child.stdout.resume();
    if ((await completed).exit === 0) return { ready: true };
  } catch (error) {
    console.error("robot arena readiness:", error);
  } finally {
    if (workDir) await rm(workDir, { recursive: true, force: true }).catch((error) => console.error("robot arena readiness cleanup:", error));
  }
  return { ready: false, error: "Máy chủ chưa biên dịch và chạy được C++ trong sandbox." };
}

async function launch(
  command: string,
  args: string[],
  dir: string,
  duration: number,
  memory: number,
  signal: AbortSignal,
  isNativeBinary: boolean,
) {
  const wrapped = await wrapCommandForSandbox(command, args, {
    workDir: dir,
    timeLimitMs: duration,
    memoryLimitMb: memory,
    isNativeBinary,
    maxFileBytes: isNativeBinary ? 4_194_304 : 32_000_000,
    maxProcs: 32,
    cpuLimitSeconds: duration === runtimeTimeout ? 3 : undefined,
  });
  if (signal.aborted) throw new Error("Đã dừng");
  if (wrapped.dropPrivileges) {
    await chmod(dir, 0o755);
    if (isNativeBinary) {
      await chmod(command, 0o755);
    }
    await chown(dir, SANDBOX_UNPRIVILEGED_UID, SANDBOX_UNPRIVILEGED_GID);
  }
  const extraEnv: Record<string, string> | undefined = wrapped.wrappedInBwrap
    ? { TMPDIR: "/work", HOME: "/work" }
    : wrapped.preloadPath
      ? { LD_PRELOAD: wrapped.preloadPath, SANDBOX_WORK_DIR: dir }
      : undefined;
  const child = spawn(wrapped.command, wrapped.args, {
    cwd: wrapped.cwd,
    detached: true,
    env: buildSafeEnv(dir, extraEnv),
    ...(wrapped.dropPrivileges ? { uid: SANDBOX_UNPRIVILEGED_UID, gid: SANDBOX_UNPRIVILEGED_GID } : {}),
  });
  const stop = () => {
    if (child.pid) {
      try { process.kill(-child.pid, "SIGKILL"); } catch { /* already exited */ }
    }
  };
  const timer = setTimeout(stop, duration);
  signal.addEventListener("abort", stop, { once: true });
  child.stdin.on("error", () => {});
  let stderr = "";
  child.stderr.setEncoding("utf8").on("data", (chunk: string) => { stderr = (stderr + chunk).slice(0, MAX_OUTPUT); });
  const completed = new Promise<{ exit: number | null; stderr: string }>((resolve) => {
    const done = (exit: number | null) => {
      clearTimeout(timer);
      signal.removeEventListener("abort", stop);
      resolve({ exit, stderr });
    };
    child.once("error", (error) => { stderr = error.message; done(null); });
    child.once("close", done);
  });
  return { child, completed, stop };
}

export interface RobotProgram {
  play: (execution: RobotExecution, append: (line: string) => void) => Promise<{ result: number; replay: Reply[] }>;
  dispose: () => Promise<void>;
}

async function compileBinary(workDir: string, code: string, signal: AbortSignal) {
  await acquireSandboxSlot();
  try {
    if (signal.aborted) throw new Error("Đã dừng");
    const source = path.join(workDir, "main.cpp");
    const binary = path.join(workDir, "robot");
    await writeFile(source, code);
    const { child, completed } = await launch("g++", ["-std=c++17", "-O0", "-fmax-errors=4", source, "-o", binary],
      workDir, compileTimeout, 384, signal, false);
    child.stdout.resume();
    const { exit, stderr } = await completed;
    if (exit !== 0) throw new Error(stderr.trim() || "Biên dịch quá thời gian.");
    return binary;
  } finally {
    releaseSandboxSlot();
  }
}

export async function compileRobotProgram(
  code: string, library: string, input: number, console: ConsoleState | null, signal: AbortSignal,
): Promise<RobotProgram> {
  const blocked =
    validateCppCode(code) ??
    validateCppCode(library) ??
    console?.lines.map((line) => validateCppCode(line)).find(Boolean) ??
    null;
  if (blocked) throw new Error(blocked);
  const status = await robotArenaReadiness();
  if (!status.ready) throw new Error(status.error);
  if (signal.aborted) throw new Error("Đã dừng");
  const workDir = await mkdtemp(path.join(tmpdir(), "codeclass-robot-"));
  try {
    const binary = await compileBinary(workDir, buildSource(code, library, input, console), signal);
    return {
      play: (execution, append) => runProgram(binary, workDir, execution, console, append),
      dispose: () => rm(workDir, { recursive: true, force: true }),
    };
  } catch (error) {
    await rm(workDir, { recursive: true, force: true });
    throw error;
  }
}

async function runProgram(
  binary: string, dir: string, execution: RobotExecution, console: ConsoleState | null, append: (line: string) => void,
) {
  const { child, completed, stop } = await launch(binary, [], dir, runtimeTimeout, 128, execution.signal, true);
  const commands = new AbortController();
  const cancelCommands = () => commands.abort();
  const scopedExecution = { ...execution, signal: commands.signal };
  execution.signal.addEventListener("abort", cancelCommands, { once: true });
  if (execution.signal.aborted) cancelCommands();
  void completed.then(cancelCommands);
  let winnerFinishedAt = 0;
  const watchdog = setInterval(() => {
    if (isRobotRunning(execution)) return;
    if (!execution.signal.aborted && execution.room.winner === execution.robot.id) {
      winnerFinishedAt ||= Date.now();
      // Allow the winning move to return to C++ and publish the run result.
      if (Date.now() - winnerFinishedAt < 1500) return;
    }
    stop();
  }, 250);
  const replay: Reply[] = [];
  let cursor = 0;
  let inReplay = Boolean(console);
  let result: number | undefined;
  let outputSize = 0;
  let totalBytes = 0;
  child.stdout.on("data", (chunk: Buffer) => {
    totalBytes += chunk.length;
    if (totalBytes > 262_144) stop();
  });
  const lines = createInterface({ input: child.stdout, crlfDelay: Infinity });
  function reply(value: number) {
    child.stdin.write(`${value}\n`);
  }
  try {
    for await (const line of lines) {
      if (execution.signal.aborted) break;
      if (!line.startsWith(PROTOCOL + " ")) {
        if (!inReplay && line.trim() && outputSize < MAX_OUTPUT) {
          const text = line.slice(0, MAX_OUTPUT - outputSize);
          outputSize += text.length;
          append(text);
        }
        continue;
      }
      const [, command, first, second, third] = line.split(" ");
      const a = Number(first), b = Number(second), value = Number(third);
      if (command === "result" && Number.isInteger(a)) {
        if (inReplay) throw new Error("Không thể khôi phục lệnh cũ. Hãy đặt lại bàn lệnh.");
        result = a;
        continue;
      }
      if (![a, b, value].every(Number.isSafeInteger)) throw new Error("Lệnh robot không hợp lệ.");
      const signature = `${command} ${a} ${b} ${value}`;
      if (command === "begin") {
        if (inReplay && cursor !== console?.replies.length) throw new Error("Không thể khôi phục biến. Hãy đặt lại bàn lệnh.");
        inReplay = false;
        reply(0);
      } else if (inReplay) {
        const recorded = console?.replies[cursor++];
        if (recorded?.command !== signature) throw new Error("Lệnh cũ cho kết quả khác. Hãy đặt lại bàn lệnh.");
        reply(recorded.value);
      } else {
        const answer = await robotCommand(scopedExecution, command, a, b, value);
        if (console) {
          if (replay.length >= 256) throw new Error("Bàn lệnh quá dài. Hãy lưu đoạn code thành khối.");
          replay.push({ command: signature, value: answer });
        }
        reply(answer);
      }
    }
    const finished = await completed;
    if (execution.signal.aborted) throw new Error("Đã dừng");
    if (finished.exit !== 0 || result === undefined) throw new Error(finished.stderr.trim() || "Khối đã hết thời gian hoặc trận đấu đã kết thúc.");
    return { result, replay };
  } finally {
    clearInterval(watchdog);
    execution.signal.removeEventListener("abort", cancelCommands);
    cancelCommands();
    lines.close();
    stop();
    await completed;
  }
}
