import { Router } from "express";
import { z } from "zod";
import { authenticate } from "../middleware/auth";
import { requireRole } from "../middleware/rbac";
import prisma from "../utils/prisma";
import { createRobotRoom, getRobotRoom, joinRobotRoom, listRobotRooms, openRobotPractice, resetRobotPractice, roomView, startRobotRoom } from "../services/robotArena";
import { resetRobotConsole, robotConsoleLines, robotRuns, startRobotRun, stopRobotRun, stopRobotRuns } from "../services/robotBlocks";
import { robotArenaReadiness } from "../services/robotCpp";

const router = Router();
const staffRoles = ["teacher", "admin", "teaching_assistant"];
const runSchema = z.object({
  blockId: z.string().min(1).max(80),
  code: z.string().trim().min(1).max(8_000),
  library: z.string().max(12_000).default(""),
  input: z.number().int().min(-2_147_483_648).max(2_147_483_647).default(0),
});

router.use(authenticate);

async function activeStudentName(id: string) {
  const user = await prisma.user.findUnique({ where: { id }, select: { fullName: true, nickname: true, status: true } });
  return user?.status === "active" ? user.nickname || user.fullName : null;
}

router.get("/", async (_req, res) => {
  res.json({
    compiler: (await robotArenaReadiness()).ready,
    rooms: listRobotRooms().map(({ id, title, status, players }) => ({ id, title, status, count: players.size })),
  });
});

router.post("/", requireRole(...staffRoles), (req, res) => {
  const title = z.string().trim().min(1).max(80).safeParse(req.body?.title);
  if (!title.success) { res.status(400).json({ error: "Nhập tên phòng từ 1 đến 80 ký tự." }); return; }
  const room = createRobotRoom(req.user!.userId, title.data);
  if (!room) { res.status(429).json({ error: "Đã đạt giới hạn phòng." }); return; }
  res.status(201).json({ id: room.id });
});

router.get("/readiness", requireRole(...staffRoles), async (_req, res) => {
  res.set("Cache-Control", "no-store").json(await robotArenaReadiness());
});

router.post("/practice", requireRole("student"), async (req, res) => {
  const userId = req.user!.userId;
  try {
    const name = await activeStudentName(userId);
    if (name === null) { res.status(403).json({ error: "Tài khoản không thể tham gia." }); return; }
    const readiness = await robotArenaReadiness();
    if (!readiness.ready) { res.status(503).json({ error: readiness.error }); return; }
    const room = openRobotPractice(userId, name);
    if (!room) { res.status(429).json({ error: "Đã đạt giới hạn phòng luyện tập. Thử lại sau." }); return; }
    res.json({ id: room.id });
  } catch (error) {
    console.error("robot arena practice:", error);
    res.status(500).json({ error: "Chưa thể mở phòng luyện tập. Thử lại." });
  }
});

router.use("/:id", (req, res, next) => {
  const room = getRobotRoom(req.params.id);
  const user = req.user!;
  if (!room || (room.practice && (room.ownerId !== user.userId || user.role !== "student"))) {
    res.status(404).json({ error: "Phòng đã đóng hoặc không tồn tại." });
    return;
  }
  res.locals.robotRoom = room;
  next();
});

router.get("/:id", (req, res) => {
  const room = res.locals.robotRoom as NonNullable<ReturnType<typeof getRobotRoom>>;
  const user = req.user!;
  res.set("Cache-Control", "no-store");
  res.json({
    ...roomView(room, user.userId, staffRoles.includes(user.role)),
    runs: room.players.has(user.userId) ? robotRuns(room, user.userId) : [],
    consoleLines: room.players.has(user.userId) ? robotConsoleLines(room, user.userId) : [],
  });
});

router.post("/:id/join", requireRole("student"), async (req, res) => {
  const room = res.locals.robotRoom;
  try {
    const name = await activeStudentName(req.user!.userId);
    if (name === null) { res.status(403).json({ error: "Tài khoản không thể tham gia." }); return; }
    if (!joinRobotRoom(room, req.user!.userId, name)) {
      res.status(409).json({ error: "Phòng đã đầy hoặc trận đấu đã bắt đầu." });
      return;
    }
    res.json({ ok: true });
  } catch (error) {
    console.error("robot arena join:", error);
    res.status(500).json({ error: "Chưa thể tham gia phòng. Thử lại." });
  }
});

router.post("/:id/start", requireRole(...staffRoles), async (req, res) => {
  const room = res.locals.robotRoom;
  if (room.ownerId !== req.user!.userId) { res.status(403).json({ error: "Chỉ người tạo phòng có thể bắt đầu." }); return; }
  const readiness = await robotArenaReadiness();
  if (!readiness.ready) { res.status(503).json({ error: readiness.error }); return; }
  if (!startRobotRoom(room)) { res.status(409).json({ error: "Cần ít nhất hai học sinh trong phòng chờ." }); return; }
  res.json({ ok: true });
});

router.post("/:id/reset", requireRole("student"), (req, res) => {
  const room = res.locals.robotRoom;
  const next = resetRobotPractice(room);
  if (!next) { res.status(409).json({ error: "Chỉ có thể đặt lại phòng luyện tập đang mở." }); return; }
  stopRobotRuns(room, req.user!.userId);
  res.json({ id: next.id });
});

router.post("/:id/runs", requireRole("student"), (req, res) => {
  const options = runSchema.safeParse(req.body);
  if (!options.success) { res.status(400).json({ error: "Kiểm tra lại code, thư viện và giá trị đầu vào." }); return; }
  const started = startRobotRun(res.locals.robotRoom, req.user!.userId, options.data);
  if ("error" in started) { res.status(409).json(started); return; }
  res.status(202).json(started);
});

router.delete("/:id/runs/:runId", requireRole("student"), (req, res) => {
  stopRobotRun(res.locals.robotRoom, req.user!.userId, req.params.runId as string);
  res.sendStatus(204);
});

router.delete("/:id/console", requireRole("student"), (req, res) => {
  resetRobotConsole(res.locals.robotRoom, req.user!.userId);
  res.sendStatus(204);
});

export default router;
