import { Router, type Request, type Response, type RequestHandler } from "express";
import { z } from "zod";
import { authenticate } from "../middleware/auth";
import { requireRole } from "../middleware/rbac";
import prisma from "../utils/prisma";
import { isStaff, param } from "../utils/routeHelpers";
import { learningVideoCard, visibleLearningVideos, youtubeIdFromLink } from "../services/learningVideos";

const router = Router();
const staff = requireRole("admin", "teacher", "teaching_assistant");
const ids = z.array(z.string().uuid()).max(100).transform((values) => [...new Set(values)]);
const title = z.string().trim().min(1).max(150);
const topic = z.string().trim().min(1).max(65);

const videoSchema = z.object({
  link: z.string().trim().max(500).transform(youtubeIdFromLink).pipe(z.string()),
  title, topic,
  description: z.string().trim().max(1000).default(""),
  status: z.enum(["draft", "published", "archived"]),
  allStudents: z.boolean(),
  courseIds: ids,
  lessonIds: ids,
  collectionId: z.string().uuid().optional(),
}).refine((video) => video.allStudents || video.courseIds.length > 0, "Chọn ít nhất một khóa học.");
const collectionSchema = z.object({ title, topic, videoIds: ids });
const progressSchema = z.object({
  youtubeId: z.string().regex(/^[A-Za-z0-9_-]{11}$/),
  seconds: z.number().int().min(0).max(604800),
  completed: z.boolean().optional(),
});

function handle(fn: (req: Request, res: Response) => Promise<unknown>): RequestHandler {
  return (req, res) => {
    res.set("Cache-Control", "private, no-store");
    void fn(req, res).catch((error) => {
      console.error("learning video:", error);
      res.status(500).json({ error: "Không thể tải hoặc lưu video. Thử lại." });
    });
  };
}

const manageWhere = (req: Request) => req.user!.role === "admin" ? {} : { ownerId: req.user!.userId };
const cardRelations = { courses: { select: { id: true } }, lessons: { select: { id: true } } } as const;
const collectionItems = { orderBy: { position: "asc" }, select: { videoId: true } } as const;

router.use(authenticate);
router.get("/", handle(async (req, res) => {
  const { userId, role } = req.user!;
  const where = visibleLearningVideos(userId, role);
  const [videos, collections] = await Promise.all([
    prisma.learningVideo.findMany({ where, orderBy: [{ updatedAt: "desc" }, { id: "asc" }], select: {
      ...learningVideoCard,
      progress: { where: { userId }, select: { youtubeId: true, seconds: true, completed: true, updatedAt: true } },
    } }),
    prisma.learningVideoCollection.findMany({ where: { items: { some: { video: where } } }, orderBy: { title: "asc" }, select: {
      id: true, title: true, topic: true, items: { ...collectionItems, where: { video: where } },
    } }),
  ]);
  res.json({ videos: videos.map(({ progress, ...video }) => ({
    ...video, progress: progress[0]?.youtubeId === video.youtubeId ? progress[0] : null,
  })), collections: collections.map(({ items, ...collection }) => ({ ...collection, videoIds: items.map(({ videoId }) => videoId) })) });
}));

router.get("/manage", staff, handle(async (req, res) => {
  const where = manageWhere(req);
  const [videos, collections, courses] = await Promise.all([
    prisma.learningVideo.findMany({ where, include: cardRelations, orderBy: { updatedAt: "desc" } }),
    prisma.learningVideoCollection.findMany({ where, include: { items: collectionItems }, orderBy: { title: "asc" } }),
    prisma.course.findMany({ select: { id: true, title: true, sessionLessons: {
      select: { id: true, title: true }, orderBy: { orderIndex: "asc" },
    } }, orderBy: { title: "asc" } }),
  ]);
  res.json({
    videos: videos.map(({ courses: ownedCourses, lessons, ...video }) => ({
      ...video, courseIds: ownedCourses.map(({ id }) => id), lessonIds: lessons.map(({ id }) => id),
    })),
    collections: collections.map(({ items, ...collection }) => ({ ...collection, videoIds: items.map(({ videoId }) => videoId) })),
    courses,
  });
}));

router.post("/preview", staff, (req, res) => {
  const link = z.string().trim().max(500).safeParse(req.body?.link);
  const youtubeId = link.success && youtubeIdFromLink(link.data);
  if (!youtubeId) { res.status(400).json({ error: "Dán URL của một video YouTube." }); return; }
  res.json({ youtubeId });
});

const saveVideo = handle(async (req, res) => {
  const result = videoSchema.safeParse(req.body);
  if (!result.success) return res.status(400).json({ error: "Kiểm tra link YouTube, tên, chủ đề và quyền xem." });
  const { link: youtubeId, courseIds, lessonIds, collectionId, ...fields } = result.data;
  const id = req.params.id && param(req, "id");
  if (id && !await prisma.learningVideo.findFirst({ where: { id, ...manageWhere(req) }, select: { id: true } })) {
    return res.status(404).json({ error: "Không tìm thấy video." });
  }
  const courseLinks = (fields.allStudents ? [] : courseIds).map((courseId) => ({ id: courseId }));
  const lessonLinks = lessonIds.map((lessonId) => ({ id: lessonId }));
  const [courseCount, lessonCount] = await Promise.all([
    prisma.course.count({ where: { id: { in: courseLinks.map(({ id: courseId }) => courseId) } } }),
    prisma.sessionLesson.count({ where: { id: { in: lessonIds }, ...(fields.allStudents ? {} : { courseId: { in: courseIds } }) } }),
  ]);
  if (courseCount !== courseLinks.length || lessonCount !== lessonIds.length) {
    return res.status(400).json({ error: "Buổi học cần thuộc phạm vi khóa học được phép xem." });
  }
  const data = { ...fields, youtubeId };
  const video = id ? await prisma.learningVideo.update({ where: { id }, data: {
    ...data, courses: { set: courseLinks }, lessons: { set: lessonLinks },
  } }) : await prisma.$transaction(async (tx) => {
    const collection = collectionId ? await tx.learningVideoCollection.findFirst({ where: { id: collectionId, ...manageWhere(req) }, select: {
      id: true, items: { orderBy: { position: "desc" }, take: 1, select: { position: true } },
    } }) : null;
    if (collectionId && !collection) return null;
    return tx.learningVideo.create({ data: {
      ...data, ownerId: req.user!.userId, courses: { connect: courseLinks }, lessons: { connect: lessonLinks },
      ...(collection ? { items: { create: { collectionId: collection.id, position: (collection.items[0]?.position ?? -1) + 1 } } } : {}),
    } });
  });
  if (!video) return res.status(400).json({ error: "Bộ video đã chọn không còn khả dụng." });
  res.status(id ? 200 : 201).json({ id: video.id });
});
router.post("/", staff, saveVideo);
router.put("/:id", staff, saveVideo);

const saveCollection = handle(async (req, res) => {
  const result = collectionSchema.safeParse(req.body);
  if (!result.success) return res.status(400).json({ error: "Kiểm tra tên bộ, chủ đề và danh sách video." });
  const { videoIds, ...fields } = result.data;
  const where = manageWhere(req);
  const id = req.params.id && param(req, "id");
  if (id && !await prisma.learningVideoCollection.findFirst({ where: { id, ...where }, select: { id: true } })) {
    return res.status(404).json({ error: "Không tìm thấy bộ video." });
  }
  if (await prisma.learningVideo.count({ where: { ...where, id: { in: videoIds } } }) !== videoIds.length) {
    return res.status(400).json({ error: "Chọn các video bạn có quyền quản lý." });
  }
  const items = videoIds.map((videoId, position) => ({ videoId, position }));
  if (id) {
    await prisma.$transaction([
      prisma.learningVideoItem.deleteMany({ where: { collectionId: id } }),
      prisma.learningVideoCollection.update({ where: { id }, data: { ...fields, items: { createMany: { data: items } } } }),
    ]);
    return res.json({ id });
  }
  const collection = await prisma.learningVideoCollection.create({ data: {
    ...fields, ownerId: req.user!.userId, items: { createMany: { data: items } },
  } });
  res.status(201).json({ id: collection.id });
});
router.post("/collections", staff, saveCollection);
router.put("/collections/:id", staff, saveCollection);

router.put("/:id/progress", handle(async (req, res) => {
  const parsed = progressSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Tiến độ không hợp lệ." });
  const { userId, role } = req.user!;
  const videoId = param(req, "id");
  const { seconds, completed, youtubeId } = parsed.data;
  const video = await prisma.learningVideo.findFirst({ where: {
    ...visibleLearningVideos(userId, role), id: videoId, youtubeId,
  }, select: { id: true } });
  if (!video) return res.status(404).json({ error: "Video không còn khả dụng." });
  const where = { videoId_userId: { videoId, userId } };
  await prisma.$transaction(async (tx) => {
    const existing = await tx.learningVideoProgress.findUnique({ where, select: { youtubeId: true, completed: true } });
    const done = Boolean(completed || (existing?.youtubeId === youtubeId && existing.completed));
    await tx.learningVideoProgress.upsert({ where, create: { videoId, userId, youtubeId, seconds, completed: done },
      update: { youtubeId, seconds, completed: done } });
  });
  res.sendStatus(204);
}));

export default router;
