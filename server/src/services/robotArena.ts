import { randomUUID } from "node:crypto";
import { stopRobotRuns } from "./robotBlocks";

export const UNKNOWN = -2;
export const STEP_MS = 500;
const ROWS = 13;
const COLS = 17;
const VISION = 3;
const SPAWNS = [[1, 1], [11, 15], [1, 15], [11, 1], [1, 8], [11, 8], [6, 1], [6, 15], [4, 4], [8, 12], [4, 12], [8, 4]];
const WALLS = [[2, 5], [2, 11], [3, 5], [3, 11], [5, 3], [5, 7], [5, 9], [5, 13], [6, 7], [6, 9], [7, 3], [7, 7], [7, 9], [7, 13], [9, 5], [9, 11], [10, 5], [10, 11]];
const ROOM_TTL = 3 * 60 * 60_000;

interface Position { row: number; col: number }
interface Motion extends Position { startedAt: number; endsAt: number; blocked: boolean }
interface Robot extends Position {
  userId: string; name: string; id: number; alive: boolean; revision: number;
  motion?: Motion;
}
type Contact = Position & { target: number; revision: number; targetRevision?: number };
interface StepResult extends Contact {
  before: Position;
  after: Position;
}
interface Step {
  signal: AbortSignal;
  destination: () => Position;
  capture: boolean;
  done: (result: StepResult | null) => void;
  reject: (error: Error) => void;
}
interface ArenaEvent extends Position {
  id: number; type: "contact" | "edit" | "eliminated"; at: number; robotId: number;
}

export interface RobotRoom {
  id: string;
  title: string;
  ownerId: string;
  practice: boolean;
  createdAt: number;
  status: "lobby" | "playing" | "finished";
  winner: number | null;
  board: number[][];
  players: Map<string, Robot>;
  queues: Map<number, Step[]>;
  events: ArenaEvent[];
  eventId: number;
}

export interface RobotExecution {
  room: RobotRoom;
  robot: Robot;
  signal: AbortSignal;
  contact?: Contact;
}

const rooms = new Map<string, RobotRoom>();

function expireRoom(room: RobotRoom) {
  room.status = "finished";
  for (const userId of room.players.keys()) {
    stopRobotRuns(room, userId);
  }
  rooms.delete(room.id);
}

function pruneRooms() {
  const now = Date.now();
  for (const [, room] of rooms) {
    if (now - room.createdAt >= ROOM_TTL) expireRoom(room);
  }
}

export function listRobotRooms() {
  pruneRooms();
  return [...rooms.values()].filter((room) => !room.practice).reverse();
}

export function getRobotRoom(id: string) {
  const room = rooms.get(id);
  if (room && Date.now() - room.createdAt >= ROOM_TTL) {
    expireRoom(room);
    return undefined;
  }
  return room;
}

function makeRoom(ownerId: string, title: string, practice: boolean) {
  const board = Array.from({ length: practice ? 6 : ROWS }, () => Array<number>(practice ? 8 : COLS).fill(0));
  for (const [row, col] of practice ? [[2, 2], [3, 4], [4, 4]] : WALLS) board[row][col] = -1;
  const room: RobotRoom = {
    id: randomUUID(), title, ownerId, practice, createdAt: Date.now(), status: "lobby", winner: null,
    board, players: new Map(), queues: new Map(), events: [], eventId: 0,
  };
  rooms.set(room.id, room);
  return room;
}

export function createRobotRoom(ownerId: string, title: string) {
  if (listRobotRooms().length >= 32) return null;
  return makeRoom(ownerId, title, false);
}

function makePracticeRoom(ownerId: string, name: string) {
  const room = makeRoom(ownerId, "Luyện tập", true);
  joinRobotRoom(room, ownerId, name);
  const target = { id: 2, userId: "practice-target", name: "Robot tập", row: 1, col: 4, alive: true, revision: 0 };
  room.players.set(target.userId, target);
  startRobotRoom(room);
  return room;
}

export function openRobotPractice(ownerId: string, name: string) {
  pruneRooms();
  const practiceRooms = [...rooms.values()].filter((room) => room.practice);
  const existing = practiceRooms.find((room) => room.ownerId === ownerId);
  if (existing) return existing;
  if (practiceRooms.length >= 64) return null;
  return makePracticeRoom(ownerId, name);
}

export function resetRobotPractice(room: RobotRoom) {
  const student = room.players.get(room.ownerId);
  if (!room.practice || !student || rooms.get(room.id) !== room) return null;
  rooms.delete(room.id);
  room.status = "finished";
  return makePracticeRoom(room.ownerId, student.name);
}

export function joinRobotRoom(room: RobotRoom, userId: string, name: string) {
  if (room.players.has(userId)) return true;
  if (room.status !== "lobby" || room.players.size >= SPAWNS.length) return false;
  const [row, col] = SPAWNS[room.players.size];
  room.players.set(userId, { id: room.players.size + 1, userId, name, row, col, alive: true, revision: 0 });
  return true;
}

export function startRobotRoom(room: RobotRoom) {
  if (room.status !== "lobby" || room.players.size < 2) return false;
  for (const robot of room.players.values()) room.board[robot.row][robot.col] = robot.id;
  room.status = "playing";
  return true;
}

function inVision(robot: Robot | undefined, row: number, col: number) {
  return Boolean(robot?.alive && Math.abs(robot.row - row) + Math.abs(robot.col - col) <= VISION);
}

export function roomView(room: RobotRoom, userId: string, observer: boolean) {
  const me = room.players.get(userId);
  const visible = (row: number, col: number) => observer || (room.status !== "lobby" && inVision(me, row, col));
  return {
    id: room.id, title: room.title, practice: room.practice, status: room.status, winner: room.winner, owner: userId === room.ownerId,
    observer, self: me?.id ?? null, serverTime: Date.now(),
    board: room.board.map((row, r) => row.map((value, c) => visible(r, c) ? value : UNKNOWN)),
    players: [...room.players.values()].map((robot) => ({
      id: robot.id, name: robot.name, alive: robot.alive,
      position: visible(robot.row, robot.col) ? { row: robot.row, col: robot.col } : null,
      motion: visible(robot.row, robot.col) && robot.motion && visible(robot.motion.row, robot.motion.col)
        ? robot.motion : null,
    })),
    events: room.events.filter((event) => Date.now() - event.at < 1_000 && visible(event.row, event.col)),
  };
}

export function isRobotRunning(run: RobotExecution) {
  return !run.signal.aborted && run.room.status === "playing" && run.robot.alive;
}

function emit(room: RobotRoom, type: ArenaEvent["type"], position: Position, robotId: number) {
  room.events.push({ id: ++room.eventId, type, row: position.row, col: position.col, at: Date.now(), robotId });
  if (room.events.length > 100) room.events.shift();
}

function robotAt(room: RobotRoom, id: number) {
  return [...room.players.values()].find((robot) => robot.id === id);
}

function eliminate(room: RobotRoom, attacker: Robot, opponent: Robot, position: Position) {
  opponent.alive = false;
  emit(room, "edit", position, attacker.id);
  emit(room, "eliminated", position, opponent.id);
  const survivors = [...room.players.values()].filter((player) => player.alive);
  if (survivors.length === 1) {
    room.winner = survivors[0].id;
    room.status = "finished";
  }
}

async function nextStep(room: RobotRoom, robot: Robot, queue: Step[]) {
  while (queue.length) {
    const step = queue.shift()!;
    if (step.signal.aborted || !robot.alive || room.status !== "playing") {
      step.done(null);
      continue;
    }
    const before = { row: robot.row, col: robot.col };
    const position = step.destination();
    const distance = Math.abs(position.row - before.row) + Math.abs(position.col - before.col);
    if (distance > 1) {
      step.reject(new Error("Mỗi bước chỉ được đi tối đa một ô theo hàng hoặc cột."));
      continue;
    }
    const finish = (target: number, targetRevision?: number) => step.done({
      ...position, target, targetRevision, revision: robot.revision, before, after: { row: robot.row, col: robot.col },
    });
    if (distance === 0) {
      finish(robot.id);
      continue;
    }
    const mapped = room.board[position.row]?.[position.col];
    const startedAt = Date.now();
    const motion = { ...position, startedAt, endsAt: startedAt + STEP_MS, blocked: mapped !== 0 && !(step.capture && (mapped ?? 0) > 0) };
    robot.motion = motion;
    await new Promise<void>((resolve) => {
      const complete = () => { clearTimeout(timer); step.signal.removeEventListener("abort", complete); resolve(); };
      const timer = setTimeout(complete, STEP_MS);
      step.signal.addEventListener("abort", complete, { once: true });
    });
    delete robot.motion;
    if (step.signal.aborted || !robot.alive || room.status !== "playing") {
      step.done(null);
      continue;
    }
    const target = room.board[position.row]?.[position.col] ?? -1;
    const opponent = target > 0 ? robotAt(room, target) : undefined;
    const capturesOpponent = step.capture && opponent?.alive && opponent !== robot;
    if (target === 0 || capturesOpponent) {
      room.board[robot.row][robot.col] = 0;
      robot.row = position.row;
      robot.col = position.col;
      robot.revision += 1;
      room.board[robot.row][robot.col] = robot.id;
    }
    emit(room, "contact", position, robot.id);
    if (capturesOpponent) eliminate(room, robot, opponent, position);
    finish(target, opponent?.revision);
  }
  room.queues.delete(robot.id);
}

function queueStep(run: RobotExecution, destination: () => Position, capture: boolean) {
  const { room, robot, signal } = run;
  run.contact = undefined;
  return new Promise<StepResult | null>((done, reject) => {
    const queue = room.queues.get(robot.id) ?? [];
    queue.push({ signal, destination, capture, done, reject });
    if (!room.queues.has(robot.id)) {
      room.queues.set(robot.id, queue);
      void nextStep(room, robot, queue);
    }
  });
}

export async function robotCommand(run: RobotExecution, command: string, a: number, b: number, value: number) {
  const { room, robot } = run;
  if (!isRobotRunning(run)) return UNKNOWN;
  if (command === "row") return robot.row;
  if (command === "col") return robot.col;
  if (command === "id") return robot.id;
  if (command === "read") {
    if (run.contact?.row === a && run.contact.col === b && run.contact.revision === robot.revision &&
        room.board[a]?.[b] === robot.id && run.contact.target === 0) return 0;
    return inVision(robot, a, b) ? room.board[a]?.[b] ?? -1 : UNKNOWN;
  }
  if (command === "move") {
    if (Math.abs(a) + Math.abs(b) !== 1) return UNKNOWN;
    const step = await queueStep(run, () => ({ row: robot.row + a, col: robot.col + b }), false);
    if (step && isRobotRunning(run)) run.contact = step;
    return step?.target ?? UNKNOWN;
  }
  if (command === "setx" || command === "sety" || command === "shiftx" || command === "shifty") {
    const axis = command.endsWith("x") ? "col" : "row";
    const relative = command.startsWith("shift");
    const step = await queueStep(run, () => ({
      row: robot.row, col: robot.col, [axis]: relative ? robot[axis] + a : a,
    }), true);
    return step ? (relative && b === 1 ? step.before : step.after)[axis] : UNKNOWN;
  }
  const contact = run.contact;
  if (command !== "write" || value !== 0 || !contact || robot.revision !== contact.revision ||
      a !== contact.row || b !== contact.col || contact.target <= 0 || room.board[a]?.[b] !== contact.target) return 0;
  const opponent = robotAt(room, contact.target);
  if (!opponent?.alive || opponent.revision !== contact.targetRevision) return 0;
  room.board[a][b] = 0;
  run.contact = undefined;
  eliminate(room, robot, opponent, contact);
  return 1;
}
