import { Router, type Request, type Response, type NextFunction } from "express";
import { z } from "zod";
import { authenticate } from "../middleware/auth";
import { requireRole } from "../middleware/rbac";
import prisma from "../utils/prisma";
import { isStaff, param } from "../utils/routeHelpers";

const router = Router();
const write = requireRole("admin", "teacher");
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
});
const fields = z.object({
  courseId: z.string().min(1).max(100),
  title: z.string().trim().min(1).max(160),
  lessonDay: day,
  markdown: z.string().max(100_000),
  allStudents: z.boolean().default(false),
  publish: z.boolean(),
}).refine((note) => !note.publish || note.markdown.trim().length > 0);
const revision = z.string().datetime();
const courseSelect = { id: true, title: true, kind: true, status: true, visibility: true } as const;
const listSelect = {
  id: true, title: true, lessonDay: true, publishedAt: true, allStudents: true,
  course: { select: courseSelect },
  author: { select: { fullName: true } },
} as const;

function route(handler: (req: Request, res: Response) => Promise<unknown>) {
  return (req: Request, res: Response, next: NextFunction) => {
    void handler(req, res).catch(next);
  };
}

router.use(authenticate, requireRole("admin", "teacher", "teaching_assistant", "student"), (_req, res, next) => {
  res.set("Cache-Control", "private, no-store");
  next();
});

function visibleNotes(req: Request) {
  const { role, userId } = req.user!;
  if (isStaff(role)) return {};
  return {
    publishedAt: { not: null },
    course: { status: { in: ["active", "archived"] } },
    OR: [
      { allStudents: true },
      { course: { visibility: "public" } },
      { course: { members: { some: { userId, roleInCourse: "student", status: "active" } } } },
    ],
  };
}

router.get("/courses", write, route(async (_req, res) => {
  res.json(await prisma.course.findMany({
    select: { ...courseSelect, _count: { select: { members: { where: { status: "active", roleInCourse: "student" } } } } },
    orderBy: [{ title: "asc" }, { id: "asc" }],
  }));
}));

router.get("/", route(async (req, res) => {
  res.json(await prisma.lessonNote.findMany({
    where: visibleNotes(req),
    select: listSelect,
    orderBy: [{ lessonDay: "desc" }, { createdAt: "desc" }],
  }));
}));

router.get("/:id", route(async (req, res) => {
  const note = await prisma.lessonNote.findFirst({
    where: { id: param(req, "id"), ...visibleNotes(req) },
    select: { ...listSelect, markdown: true, updatedAt: true },
  });
  if (!note) return res.status(404).json({ error: "Không tìm thấy ghi chú." });
  return res.json(note);
}));

router.post("/", write, route(async (req, res) => {
  const result = fields.safeParse(req.body);
  if (!result.success) return res.status(400).json({ error: "Kiểm tra tiêu đề, khóa học, ngày dạy và nội dung." });
  const { publish, ...data } = result.data;
  const course = await prisma.course.findUnique({ where: { id: data.courseId }, select: { status: true } });
  if (!course || (publish && course.status === "draft")) {
    return res.status(400).json({ error: "Chỉ công bố ghi chú cho khóa đang hoạt động hoặc đã lưu trữ." });
  }
  const note = await prisma.lessonNote.create({
    data: { ...data, authorId: req.user!.userId, publishedAt: publish ? new Date() : null },
    select: { id: true },
  });
  return res.status(201).json(note);
}));

router.put("/:id", write, route(async (req, res) => {
  const result = fields.safeParse(req.body);
  const version = revision.safeParse(req.body?.updatedAt);
  if (!result.success || !version.success) return res.status(400).json({ error: "Dữ liệu ghi chú không hợp lệ." });
  const { publish, ...data } = result.data;
  const id = param(req, "id");
  const note = await prisma.lessonNote.findUnique({ where: { id }, select: { publishedAt: true } });
  if (!note) return res.status(404).json({ error: "Không tìm thấy ghi chú." });
  const course = await prisma.course.findUnique({ where: { id: data.courseId }, select: { status: true } });
  if (!course || (publish && course.status === "draft")) {
    return res.status(400).json({ error: "Chỉ công bố ghi chú cho khóa đang hoạt động hoặc đã lưu trữ." });
  }
  const saved = await prisma.lessonNote.updateMany({
    where: { id, updatedAt: new Date(version.data) },
    data: { ...data, publishedAt: publish ? note.publishedAt ?? new Date() : null },
  });
  if (!saved.count) return res.status(409).json({ error: "Ghi chú đã thay đổi. Tải lại bản mới trước khi lưu." });
  return res.json({ id });
}));

router.post("/:id/unpublish", write, route(async (req, res) => {
  const version = revision.safeParse(req.body?.updatedAt);
  if (!version.success) return res.status(400).json({ error: "Phiên bản ghi chú không hợp lệ." });
  const result = await prisma.lessonNote.updateMany({
    where: { id: param(req, "id"), updatedAt: new Date(version.data), publishedAt: { not: null } },
    data: { publishedAt: null },
  });
  if (!result.count) return res.status(409).json({ error: "Ghi chú đã thay đổi. Tải lại bản mới." });
  return res.json({ ok: true });
}));

export default router;
