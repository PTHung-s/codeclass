import { Router, type Request, type Response, type RequestHandler } from "express";
import { z } from "zod";
import { authenticate } from "../middleware/auth";
import { requireRole } from "../middleware/rbac";
import prisma from "../utils/prisma";
import { isStaff, param } from "../utils/routeHelpers";
import { learningVideoCard, visibleLearningVideos, youtubeIdFromLink } from "../services/learningVideos";
import { getCourseVideoCatalog, normalizeViSearch } from "../services/courseVideoCatalog";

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
const catalogProgressSchema = z.object({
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
  const sessionWhere = isStaff(role)
    ? { status: "published", NOT: { videoUrl: null }, videoUrl: { not: "" } }
    : {
        status: "published",
        NOT: { videoUrl: null },
        videoUrl: { not: "" },
        course: { members: { some: { userId, status: "active" } } },
        progress: { some: { userId, status: { not: "locked" } } },
      };

  const [dbVideos, dbCollections, sessionLessons, catalogProgressRows, dbCourses] = await Promise.all([
    prisma.learningVideo.findMany({ where, orderBy: [{ updatedAt: "desc" }, { id: "asc" }], select: {
      ...learningVideoCard,
      progress: { where: { userId }, select: { youtubeId: true, seconds: true, completed: true, updatedAt: true } },
    } }),
    prisma.learningVideoCollection.findMany({ where: { items: { some: { video: where } } }, orderBy: { title: "asc" }, select: {
      id: true, title: true, topic: true, items: { ...collectionItems, where: { video: where } },
    } }),
    prisma.sessionLesson.findMany({
      where: sessionWhere,
      orderBy: [{ courseId: "asc" }, { orderIndex: "asc" }],
      select: {
        id: true,
        courseId: true,
        orderIndex: true,
        title: true,
        videoUrl: true,
        videoDuration: true,
        course: { select: { id: true, title: true } },
      },
    }),
    prisma.catalogVideoProgress.findMany({
      where: { userId },
      select: { videoKey: true, seconds: true, completed: true, updatedAt: true },
    }),
    prisma.course.findMany({
      select: { id: true, title: true },
    }),
  ]);

  const catalogProgressMap = new Map(
    catalogProgressRows.map((row) => [
      row.videoKey,
      { seconds: row.seconds, completed: row.completed, updatedAt: row.updatedAt.toISOString() },
    ]),
  );

  const normalizedCourses = dbCourses.map((c) => ({ id: c.id, norm: normalizeViSearch(c.title) }));
  const findCourseLink = (colTitle: string, courseSlug: string): string => {
    const normCol = normalizeViSearch(colTitle);
    const normSlug = courseSlug.replace(/-/g, " ").trim();
    const match =
      normalizedCourses.find((c) => c.norm === normCol) ??
      normalizedCourses.find((c) => c.norm.includes(normCol) || normCol.includes(c.norm)) ??
      (normSlug ? normalizedCourses.find((c) => c.norm.includes(normSlug)) : undefined);
    return match ? `/courses/${match.id}/curriculum` : "/courses";
  };

  const libraryVideos = dbVideos.map(({ progress, ...video }) => ({
    ...video,
    source: "library" as const,
    videoUrl: null,
    chapter: null,
    objectives: [] as string[],
    durationSeconds: null,
    courseSlug: null,
    courseLevel: null,
    lessonOrder: null,
    sessionLink: null,
    progress: progress[0]?.youtubeId === video.youtubeId ? progress[0] : null,
  }));

  const libraryCollections = dbCollections.map(({ items, ...collection }) => ({
    ...collection,
    source: "library" as const,
    videoIds: items.map(({ videoId }) => videoId),
  }));

  const sessionVideos = sessionLessons.map((lesson) => {
    const url = lesson.videoUrl!.trim();
    return {
      id: `session--${lesson.id}`,
      source: "session" as const,
      youtubeId: youtubeIdFromLink(url),
      videoUrl: url,
      title: lesson.title,
      topic: lesson.course.title,
      chapter: `Buổi ${String(lesson.orderIndex).padStart(2, "0")}`,
      description: "",
      objectives: [] as string[],
      durationSeconds: lesson.videoDuration && lesson.videoDuration > 0 ? Math.round(lesson.videoDuration) : null,
      courseSlug: null,
      courseLevel: null,
      lessonOrder: lesson.orderIndex,
      sessionLink: `/course/${lesson.courseId}/lesson/${lesson.id}`,
      courseLink: null,
      progress: catalogProgressMap.get(`session--${lesson.id}`) ?? null,
    };
  });

  const sessionColMap = new Map<string, { id: string; source: "session"; title: string; topic: string; videoIds: string[]; totalDurationSeconds: number }>();
  for (let i = 0; i < sessionLessons.length; i += 1) {
    const lesson = sessionLessons[i];
    const video = sessionVideos[i];
    const colId = `session-col--${lesson.courseId}`;
    let entry = sessionColMap.get(colId);
    if (!entry) {
      entry = {
        id: colId,
        source: "session",
        title: lesson.course.title,
        topic: lesson.course.title,
        videoIds: [],
        totalDurationSeconds: 0,
      };
      sessionColMap.set(colId, entry);
    }
    entry.videoIds.push(video.id);
    if (video.durationSeconds) entry.totalDurationSeconds += video.durationSeconds;
  }
  const sessionCollections = [...sessionColMap.values()];

  const courseCatalog = getCourseVideoCatalog();
  const courseLinkBySlug = new Map<string, string>();
  const courseCollections = courseCatalog.collections.map((col) => {
    const courseLink = findCourseLink(col.title, col.courseSlug);
    courseLinkBySlug.set(col.courseSlug, courseLink);
    return { ...col, courseLink };
  });
  const courseVideos = courseCatalog.videos.map((video) => ({
    ...video,
    courseLink: courseLinkBySlug.get(video.courseSlug) ?? "/courses",
    progress: catalogProgressMap.get(video.id) ?? null,
  }));

  res.json({
    videos: [...libraryVideos, ...sessionVideos, ...courseVideos],
    collections: [...libraryCollections, ...sessionCollections, ...courseCollections],
  });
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
  const { userId, role } = req.user!;
  const videoId = param(req, "id");

  if (videoId.startsWith("course--") || videoId.startsWith("session--")) {
    const parsedCatalog = catalogProgressSchema.safeParse(req.body);
    if (!parsedCatalog.success) return res.status(400).json({ error: "Tiến độ không hợp lệ." });
    const { seconds, completed } = parsedCatalog.data;

    if (videoId.startsWith("course--")) {
      const exists = getCourseVideoCatalog().videos.some((v) => v.id === videoId);
      if (!exists) return res.status(404).json({ error: "Video không còn khả dụng." });
    } else {
      const lessonId = videoId.slice("session--".length);
      const sessionWhere = isStaff(role)
        ? { id: lessonId, status: "published", NOT: { videoUrl: null }, videoUrl: { not: "" } }
        : {
            id: lessonId,
            status: "published",
            NOT: { videoUrl: null },
            videoUrl: { not: "" },
            course: { members: { some: { userId, status: "active" } } },
            progress: { some: { userId, status: { not: "locked" } } },
          };
      const lesson = await prisma.sessionLesson.findFirst({ where: sessionWhere, select: { id: true } });
      if (!lesson) return res.status(404).json({ error: "Video không còn khả dụng." });
    }

    const where = { videoKey_userId: { videoKey: videoId, userId } };
    let markedDone = false;
    await prisma.$transaction(async (tx) => {
      const existing = await tx.catalogVideoProgress.findUnique({ where, select: { completed: true } });
      const done = Boolean(completed || existing?.completed);
      markedDone = done;
      await tx.catalogVideoProgress.upsert({
        where,
        create: { videoKey: videoId, userId, seconds, completed: done },
        update: { seconds, completed: done },
      });
    });
    if (markedDone && role === "student") {
      import("../services/dailyStudyPlan")
        .then(({ autoCompleteDailyStudyItems }) =>
          autoCompleteDailyStudyItems(userId, {
            videoKey: videoId,
            ...(videoId.startsWith("session--") ? { sessionLessonId: videoId.slice("session--".length) } : {}),
          }),
        )
        .catch(() => {});
    }
    res.sendStatus(204);
    return;
  }

  const parsed = progressSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Tiến độ không hợp lệ." });
  const { seconds, completed, youtubeId } = parsed.data;
  const video = await prisma.learningVideo.findFirst({ where: {
    ...visibleLearningVideos(userId, role), id: videoId, youtubeId,
  }, select: { id: true } });
  if (!video) return res.status(404).json({ error: "Video không còn khả dụng." });
  const where = { videoId_userId: { videoId, userId } };
  let ytDone = false;
  await prisma.$transaction(async (tx) => {
    const existing = await tx.learningVideoProgress.findUnique({ where, select: { youtubeId: true, completed: true } });
    const done = Boolean(completed || (existing?.youtubeId === youtubeId && existing.completed));
    ytDone = done;
    await tx.learningVideoProgress.upsert({ where, create: { videoId, userId, youtubeId, seconds, completed: done },
      update: { youtubeId, seconds, completed: done } });
  });
  if (ytDone && role === "student") {
    import("../services/dailyStudyPlan")
      .then(({ autoCompleteDailyStudyItems }) => autoCompleteDailyStudyItems(userId, { videoKey: videoId }))
      .catch(() => {});
  }
  res.sendStatus(204);
}));

export default router;
