import { execFile, spawn } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createInterface } from "node:readline";
import { acquireSandboxSlot, buildSafeEnv, detectSandboxCapabilities, releaseSandboxSlot, wrapCommandForSandbox } from "../utils/codeSandbox";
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

let availability: Promise<boolean> | undefined;

export function robotCompilerAvailable() {
  return availability ??= checkCompiler();
}

async function checkCompiler() {
  if (process.platform !== "linux") return false;
  const cap = await detectSandboxCapabilities();
  if (!cap.bwrapUsable || !cap.hasPrlimit) return false;
  return new Promise<boolean>((resolve) => {
    execFile("g++", ["--version"], { timeout: 2500 }, (error) => resolve(!error));
  });
}

async function launch(command: string, args: string[], dir: string, duration: number, memory: number, signal: AbortSignal) {
  const wrapped = await wrapCommandForSandbox(command, args, {
    workDir: dir, timeLimitMs: duration, memoryLimitMb: memory, isNativeBinary: true,
    maxFileBytes: 4_194_304, maxProcs: 32,
    cpuLimitSeconds: duration === runtimeTimeout ? 3 : undefined,
  });
  if (!wrapped.wrappedInBwrap || signal.aborted) throw new Error("Sandbox Linux chưa sẵn sàng hoặc khối đã dừng.");
  const child = spawn(wrapped.command, wrapped.args, {
    cwd: dir, detached: true, env: buildSafeEnv(dir, { TMPDIR: "/work", HOME: "/work" }),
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

export async function compileRobotProgram(
  code: string, library: string, input: number, console: ConsoleState | null, signal: AbortSignal,
): Promise<RobotProgram> {
  if (!(await robotCompilerAvailable())) throw new Error("Chạy C++ cần máy chủ Linux có Bubblewrap và prlimit.");
  await acquireSandboxSlot();
  let dir: string | undefined;
  try {
    if (signal.aborted) throw new Error("Đã dừng");
    dir = await mkdtemp(path.join(tmpdir(), "codeclass-robot-"));
    const workDir = dir;
    const source = path.join(workDir, "main.cpp");
    const binary = path.join(workDir, "robot");
    await writeFile(source, buildSource(code, library, input, console));
    const { child, completed } = await launch("g++", ["-std=c++17", "-O0", "-fmax-errors=4", source, "-o", binary],
      workDir, compileTimeout, 384, signal);
    child.stdout.resume();
    const { exit, stderr } = await completed;
    if (exit !== 0) throw new Error(stderr.trim() || "Biên dịch quá thời gian.");
    return {
      play: (execution, append) => runProgram(binary, workDir, execution, console, append),
      dispose: () => rm(workDir, { recursive: true, force: true }),
    };
  } catch (error) {
    if (dir) await rm(dir, { recursive: true, force: true });
    throw error;
  } finally {
    releaseSandboxSlot();
  }
}

async function runProgram(
  binary: string, dir: string, execution: RobotExecution, console: ConsoleState | null, append: (line: string) => void,
) {
  const { child, completed, stop } = await launch(binary, [], dir, runtimeTimeout, 128, execution.signal);
  const commands = new AbortController();
  const cancelCommands = () => commands.abort();
  const scopedExecution = { ...execution, signal: commands.signal };
  execution.signal.addEventListener("abort", cancelCommands, { once: true });
  if (execution.signal.aborted) cancelCommands();
  void completed.then(cancelCommands);
  const watchdog = setInterval(() => { if (!isRobotRunning(execution)) stop(); }, 250);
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
