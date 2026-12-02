import { randomUUID } from "node:crypto";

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
interface Step {
  signal: AbortSignal;
  row: number;
  col: number;
  done: (value: number) => void;
}
interface ArenaEvent extends Position {
  id: number; type: "contact" | "edit" | "eliminated"; at: number; robotId: number;
}

export interface RobotRoom {
  id: string;
  title: string;
  ownerId: string;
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
  contact?: Position & { target: number; revision: number; targetRevision?: number };
}

const rooms = new Map<string, RobotRoom>();

export function listRobotRooms() {
  for (const [id, room] of rooms) {
    if (Date.now() - room.createdAt >= ROOM_TTL) rooms.delete(id);
  }
  return [...rooms.values()].reverse();
}

export function getRobotRoom(id: string) { return rooms.get(id); }

export function createRobotRoom(ownerId: string, title: string) {
  if (listRobotRooms().length >= 32) return null;
  const board = Array.from({ length: ROWS }, () => Array<number>(COLS).fill(0));
  for (const [row, col] of WALLS) board[row][col] = -1;
  const room: RobotRoom = {
    id: randomUUID(), title, ownerId, createdAt: Date.now(), status: "lobby", winner: null,
    board, players: new Map(), queues: new Map(), events: [], eventId: 0,
  };
  rooms.set(room.id, room);
  return room;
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
    id: room.id, title: room.title, status: room.status, winner: room.winner, owner: userId === room.ownerId,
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

async function nextStep(room: RobotRoom, robot: Robot, queue: Step[]) {
  while (queue.length) {
    const step = queue[0];
    if (step.signal.aborted || !robot.alive || room.status !== "playing") {
      queue.shift();
      step.done(UNKNOWN);
      continue;
    }
    const position = { row: step.row, col: step.col };
    const mapped = room.board[position.row]?.[position.col];
    const startedAt = Date.now();
    const motion = { ...position, startedAt, endsAt: startedAt + STEP_MS, blocked: mapped !== 0 };
    robot.motion = motion;
    await new Promise<void>((resolve) => {
      const complete = () => { clearTimeout(timer); step.signal.removeEventListener("abort", complete); resolve(); };
      const timer = setTimeout(complete, STEP_MS);
      step.signal.addEventListener("abort", complete, { once: true });
    });
    delete robot.motion;
    if (step.signal.aborted || !robot.alive || room.status !== "playing") {
      queue.shift();
      step.done(UNKNOWN);
      continue;
    }
    const target = room.board[position.row]?.[position.col] ?? -1;
    if (target === 0) {
      room.board[robot.row][robot.col] = 0;
      robot.row = position.row;
      robot.col = position.col;
      robot.revision += 1;
      room.board[robot.row][robot.col] = robot.id;
    }
    emit(room, "contact", position, robot.id);
    queue.shift();
    step.done(target);
  }
  room.queues.delete(robot.id);
}

export async function robotCommand(run: RobotExecution, command: string, a: number, b: number, value: number) {
  const { room, robot, signal } = run;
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
    run.contact = undefined;
    const target = await new Promise<{ row: number; col: number; target: number; revision: number }>((resolve) => {
      const queue = room.queues.get(robot.id) ?? [];
      // Later tickets are relative to the robot's position at execution time.
      const step: Step = {
        signal, get row() { return robot.row + a; }, get col() { return robot.col + b; },
        done: (targetValue) => resolve({
          row: robot.row + (targetValue === 0 ? 0 : a), col: robot.col + (targetValue === 0 ? 0 : b),
          target: targetValue, revision: robot.revision,
        }),
      };
      queue.push(step);
      if (!room.queues.has(robot.id)) {
        room.queues.set(robot.id, queue);
        void nextStep(room, robot, queue);
      }
    });
    if (isRobotRunning(run)) run.contact = { ...target, targetRevision: robotAt(room, target.target)?.revision };
    return target.target;
  }
  const contact = run.contact;
  if (command !== "write" || value !== 0 || !contact || robot.revision !== contact.revision ||
      a !== contact.row || b !== contact.col || contact.target <= 0 || room.board[a]?.[b] !== contact.target) return 0;
  const opponent = robotAt(room, contact.target);
  if (!opponent?.alive || opponent.revision !== contact.targetRevision) return 0;
  opponent.alive = false;
  room.board[a][b] = 0;
  run.contact = undefined;
  emit(room, "edit", contact, robot.id);
  emit(room, "eliminated", contact, opponent.id);
  const survivors = [...room.players.values()].filter((player) => player.alive);
  if (survivors.length === 1) {
    room.winner = survivors[0].id;
    room.status = "finished";
  }
  return 1;
}
