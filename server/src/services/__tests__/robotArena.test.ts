import assert from "node:assert/strict";
import test from "node:test";
import { createRobotRoom, getRobotRoom, joinRobotRoom, listRobotRooms, openRobotPractice, resetRobotPractice, robotCommand, roomView, startRobotRoom, UNKNOWN, type RobotExecution } from "../robotArena";

function roomWithPlayers() {
  const room = createRobotRoom("teacher", "Robot C++")!;
  joinRobotRoom(room, "first", "An");
  assert.equal(startRobotRoom(room), false);
  joinRobotRoom(room, "second", "Bình");
  assert.equal(startRobotRoom(room), true);
  return room;
}

test("masks distant robots and serializes movement and cancellation per robot", async () => {
  const room = roomWithPlayers();
  const robot = room.players.get("first")!;
  const robotOne = { room, robot, signal: new AbortController().signal };
  const stopSecond = new AbortController();
  const robotTwo = { room, robot, signal: stopSecond.signal };
  assert.equal(roomView(room, "first", false).board[11][15], UNKNOWN);
  assert.equal(roomView(room, "teacher", true).board[11][15], 2);
  assert.equal(await robotCommand(robotOne, "read", 11, 15, 0), UNKNOWN);
  const first = robotCommand(robotOne, "move", 0, 1, 0);
  const second = robotCommand(robotTwo, "move", 0, 1, 0);
  stopSecond.abort();
  assert.equal(robot.col, 1);
  assert.equal(await first, 0);
  assert.equal(await second, UNKNOWN);
  assert.equal(robot.col, 2);
  assert.equal(room.events[0].col, 2);
});

test("requires completed contact and rechecks whether the same opponent remains there", async () => {
  const room = roomWithPlayers();
  const attacker = room.players.get("first")!;
  const opponent = room.players.get("second")!;
  room.board[opponent.row][opponent.col] = 0;
  opponent.row = 1;
  opponent.col = 2;
  room.board[1][2] = opponent.id;
  const first: RobotExecution = { room, robot: attacker, signal: new AbortController().signal };
  const second: RobotExecution = { room, robot: opponent, signal: new AbortController().signal };
  assert.equal(await robotCommand(first, "read", 1, 2, 0), 2);
  const step = robotCommand(first, "move", 0, 1, 0);
  assert.equal(await robotCommand(first, "write", 1, 2, 0), 0);
  assert.equal(await step, 2);
  assert.equal(await robotCommand(second, "move", 0, 1, 0), 0);
  assert.equal(await robotCommand(first, "write", 1, 2, 0), 0);
  assert.equal(await robotCommand(first, "move", 0, 1, 0), 0);
  assert.equal(await robotCommand(first, "move", 0, 1, 0), 2);
  assert.equal(await robotCommand(first, "write", 1, 3, 0), 1);
  assert.equal(room.status, "finished");
  assert.equal(room.winner, 1);
});

test("tracks coordinate changes one cell at a time and keeps a single robot id on the board", async () => {
  const room = openRobotPractice("coordinate-student", "An")!;
  const robot = room.players.get("coordinate-student")!;
  const run = { room, robot, signal: new AbortController().signal };
  assert.equal(await robotCommand(run, "id", 0, 0, 0), 1);
  await assert.rejects(robotCommand(run, "setx", 3, 0, 0), /một ô/);
  assert.equal(await robotCommand(run, "setx", 1, 0, 0), 1);
  const right = robotCommand(run, "shiftx", 1, 1, 0);
  const nextRight = robotCommand(run, "shiftx", 1, 0, 0);
  assert.equal(await right, 1);
  assert.equal(await nextRight, 3);
  assert.equal(await robotCommand(run, "read", 1, 3, 0), 1);
  assert.equal(room.board.flat().filter((cell) => cell === 1).length, 1);
  assert.equal(await robotCommand(run, "shiftx", 1, 0, 0), 4);
  assert.equal(room.winner, 1);
  assert.equal(room.status, "finished");
  assert.deepEqual(room.board[1].slice(1, 5), [0, 0, 0, 1]);
  assert.equal(room.board.flat().includes(2), false);
});

test("checks a queued absolute coordinate against the latest position and respects walls", async () => {
  const room = openRobotPractice("wall-student", "An")!;
  const robot = room.players.get("wall-student")!;
  const run = { room, robot, signal: new AbortController().signal };
  const right = robotCommand(run, "setx", 2, 0, 0);
  const queuedJump = assert.rejects(robotCommand(run, "setx", 0, 0, 0), /một ô/);
  assert.equal(await right, 2);
  await queuedJump;
  assert.equal(await robotCommand(run, "sety", 2, 0, 0), 1);
  assert.deepEqual({ row: robot.row, col: robot.col }, { row: 1, col: 2 });
  assert.equal(room.board[2][2], -1);
});

test("reopens a private practice board and replaces the old round on reset", async () => {
  const room = openRobotPractice("practice-student", "An")!;
  assert.equal(openRobotPractice("practice-student", "An"), room);
  assert.equal(listRobotRooms().some(({ id }) => id === room.id), false);
  assert.equal(room.status, "playing");
  const run = { room, robot: room.players.get("practice-student")!, signal: new AbortController().signal };
  assert.equal(await robotCommand(run, "read", 1, 4, 0), 2);
  const step = robotCommand(run, "move", 0, 1, 0);
  const next = resetRobotPractice(room)!;
  assert.equal(await step, UNKNOWN);
  assert.equal(resetRobotPractice(room), null);
  assert.equal(getRobotRoom(room.id), undefined);
  assert.notEqual(next.id, room.id);
  assert.equal(openRobotPractice("practice-student", "An"), next);
  assert.deepEqual(next.board[1].slice(1, 5), [1, 0, 0, 2]);
});
