import { Router, Request, Response } from "express";
import { authenticate } from "../middleware/auth";
import { requireRole } from "../middleware/rbac";
import prisma from "../utils/prisma";
import { getProblemMetaMap } from "../utils/problemMeta";
import { param, query, paginate } from "../utils/routeHelpers";

const router = Router();

const author = { select: { id: true, fullName: true } } as const;
const materialFields = {
  id: true, title: true, description: true, type: true, fileUrl: true, linkUrl: true,
} as const;

function collectionItems(student: boolean) {
  return {
    orderBy: { orderIndex: "asc" },
    where: student ? {
      OR: [{ materialId: null }, { material: { visibility: "student-visible" } }],
    } : undefined,
    include: {
      material: true,
      problem: {
        select: {
          id: true,
          title: true,
          shortDescription: true,
          difficulty: true,
          estimatedTime: true,
          status: true,
          checkerType: true,
          timeLimitMs: true,
          updatedAt: true,
          tags: { select: { tag: true } },
        },
      },
    },
  } as const;
}

function canManageMaterials(role: string): boolean {
  return role === "admin" || role === "teacher" || role === "teaching_assistant";
}

router.get("/", authenticate, async (req: Request, res: Response) => {
  try {
    const search = query(req, "search");
    const type = query(req, "type");
    const courseId = query(req, "courseId");
    const { userId, role } = req.user!;
    const pg = paginate(req);

    const where: any = {};

    if (role === "student") {
      where.visibility = "student-visible";
    }

    if (search) {
      where.OR = [
        { title: { contains: search } },
        { description: { contains: search } },
      ];
    }

    if (type) {
      where.type = type;
    }

    // No course-member gate: Material already has its own visibility field
    // ("student-visible" is the default, student-only filtering happens at line 25).
    // Lifting the gate lets a student browse the materials of any course they
    // can already see elsewhere (assignments, lessons), and keeps the API
    // honest: a 403 here would mean "exists but you cannot look", which is
    // different from "exists and is hidden from you".

    const materials = await prisma.material.findMany({
      where,
      include: {
        createdBy: { select: { id: true, fullName: true } },
      },
      orderBy: { createdAt: "desc" },
      ...pg.clause,
    });

    if (pg.hasPagination) {
      const total = await prisma.material.count({ where });
      res.json(pg.envelope("materials", materials, total));
    } else {
      res.json(materials);
    }
  } catch {
    res.status(500).json({ error: "Failed to fetch materials" });
  }
});

router.post("/", authenticate, requireRole("admin", "teacher"), async (req: Request, res: Response) => {
  try {
    const { title, description, type, fileUrl, linkUrl, visibility } = req.body;

    if (!title || !type) {
      res.status(400).json({ error: "Title and type are required" });
      return;
    }

    const material = await prisma.material.create({
      data: {
        title,
        description,
        type,
        fileUrl,
        linkUrl,
        visibility: visibility || "student-visible",
        createdById: req.user!.userId,
      },
    });

    res.status(201).json(material);
  } catch {
    res.status(500).json({ error: "Failed to create material" });
  }
});

// The library searches every item, including older years outside the six-item preview.
router.get("/library", authenticate, async (req: Request, res: Response) => {
  try {
    const student = req.user!.role === "student";
    const where = student ? { visibility: "student-visible" } : {};
    const [collections, materials] = await prisma.$transaction([
      prisma.materialCollection.findMany({
        where,
        select: {
          id: true, slug: true, title: true, description: true, type: true, coverUrl: true,
          createdBy: author, items: collectionItems(student),
        },
        orderBy: [{ updatedAt: "desc" }, { createdAt: "desc" }],
      }),
      prisma.material.findMany({
        where,
        select: { ...materialFields, createdBy: author },
        orderBy: { createdAt: "desc" },
      }),
    ]);
    // Aggregate class-wide student progress for staff so teachers see adoption per problem.
    const problemIds = Array.from(
      new Set(
        collections.flatMap((c) =>
          c.items.flatMap((item) => (item.problem ? [item.problem.id] : [])),
        ),
      ),
    );
    const classStatsMap = new Map<string, { solved: number; attempted: number }>();
    if (!student && problemIds.length > 0) {
      const subs = await prisma.problemSubmission.findMany({
        where: { problemId: { in: problemIds }, student: { role: "student" } },
        select: { problemId: true, studentId: true, passed: true },
      });
      const perProblem = new Map<string, { solved: Set<string>; attempted: Set<string> }>();
      for (const s of subs) {
        let bucket = perProblem.get(s.problemId);
        if (!bucket) {
          bucket = { solved: new Set(), attempted: new Set() };
          perProblem.set(s.problemId, bucket);
        }
        bucket.attempted.add(s.studentId);
        if (s.passed) bucket.solved.add(s.studentId);
      }
      for (const [pid, bucket] of perProblem.entries()) {
        classStatsMap.set(pid, { solved: bucket.solved.size, attempted: bucket.attempted.size });
      }
    }

    const problemRefs = collections.flatMap((c) =>
      c.items.flatMap((item) => (item.problem ? [{ id: item.problem.id, updatedAt: item.problem.updatedAt }] : [])),
    );
    const problemMetaMap = await getProblemMetaMap(problemRefs);

    const sanitizedCollections = collections.map((collection) => ({
      ...collection,
      items: collection.items.map((item) => {
        if (!item.problem) return item;
        if (student && item.problem.status !== "published") {
          return { ...item, problem: null, problemId: null };
        }
        const { updatedAt: _u, ...restProblem } = item.problem;
        const meta = problemMetaMap.get(item.problem.id);
        return {
          ...item,
          problem: {
            ...restProblem,
            testCount: meta?.testCount ?? 0,
            hiddenTestCount: meta?.hiddenTestCount ?? 0,
            subtaskCount: meta?.subtaskCount ?? 0,
            hasSolution: meta?.hasSolution ?? false,
            ...(student ? {} : { studentStats: classStatsMap.get(item.problem.id) ?? { solved: 0, attempted: 0 } }),
          },
        };
      }),
    }));

    res.set("Cache-Control", "private, no-store");
    res.json({ collections: sanitizedCollections, materials });
  } catch (error) {
    console.error("Failed to load material library", error);
    res.status(500).json({ error: "Failed to load material library" });
  }
});

router.get("/collections", authenticate, async (req: Request, res: Response) => {
  try {
    const search = query(req, "search");
    const type = query(req, "type");
    const { role } = req.user!;
    const where: any = {};

    if (role === "student") {
      where.visibility = "student-visible";
    }

    if (type) {
      where.type = type;
    }

    if (search) {
      where.OR = [
        { title: { contains: search } },
        { description: { contains: search } },
      ];
    }

    const isStudent = role === "student";
    const collections = await prisma.materialCollection.findMany({
      where,
      include: {
        createdBy: { select: { id: true, fullName: true } },
        _count: {
          select: {
            items: isStudent
              ? {
                  where: {
                    AND: [
                      { OR: [{ materialId: null }, { material: { visibility: "student-visible" } }] },
                      { OR: [{ problemId: null }, { problem: { status: "published" } }] },
                    ],
                  },
                }
              : true,
          },
        },
        items: {
          ...(isStudent
            ? {
                where: {
                  AND: [
                    { OR: [{ materialId: null }, { material: { visibility: "student-visible" } }] },
                    { OR: [{ problemId: null }, { problem: { status: "published" } }] },
                  ],
                },
              }
            : {}),
          orderBy: { orderIndex: "asc" },
          take: 6,
          select: { id: true, title: true, type: true, metadata: true, problemId: true, materialId: true },
        },
      },
      orderBy: [{ updatedAt: "desc" }, { createdAt: "desc" }],
    });

    res.json(collections);
  } catch (error) {
    console.error("Failed to fetch material collections", error);
    res.status(500).json({ error: "Failed to fetch material collections" });
  }
});

router.post("/collections", authenticate, requireRole("admin", "teacher", "teaching_assistant"), async (req: Request, res: Response) => {
  try {
    const { title, slug, description, type, coverUrl, visibility } = req.body;

    if (!title || !slug) {
      res.status(400).json({ error: "Title and slug are required" });
      return;
    }

    const collection = await prisma.materialCollection.create({
      data: {
        title,
        slug,
        description,
        type: type || "collection",
        coverUrl,
        visibility: visibility || "student-visible",
        createdById: req.user!.userId,
      },
    });

    res.status(201).json(collection);
  } catch (error) {
    console.error("Failed to create material collection", error);
    res.status(500).json({ error: "Failed to create material collection" });
  }
});

router.get("/collections/:id", authenticate, async (req: Request, res: Response) => {
  try {
    const id = param(req, "id");
    const collection = await prisma.materialCollection.findFirst({
      where: { OR: [{ id }, { slug: id }] },
      include: {
        createdBy: { select: { id: true, fullName: true } },
        items: collectionItems(req.user!.role === "student"),
      },
    });

    if (!collection) {
      res.status(404).json({ error: "Material collection not found" });
      return;
    }

    if (req.user!.role === "student" && collection.visibility !== "student-visible") {
      res.status(403).json({ error: "Access denied" });
      return;
    }

    const isStudent = req.user!.role === "student";
    const problemMetaMap = await getProblemMetaMap(
      collection.items.flatMap((item) => (item.problem ? [{ id: item.problem.id, updatedAt: item.problem.updatedAt }] : [])),
    );
    const sanitized = {
      ...collection,
      items: collection.items.map((item) => {
        if (!item.problem) return item;
        if (isStudent && item.problem.status !== "published") {
          return { ...item, problem: null, problemId: null };
        }
        const { updatedAt: _u, ...restProblem } = item.problem;
        const meta = problemMetaMap.get(item.problem.id);
        return {
          ...item,
          problem: {
            ...restProblem,
            testCount: meta?.testCount ?? 0,
            hiddenTestCount: meta?.hiddenTestCount ?? 0,
            subtaskCount: meta?.subtaskCount ?? 0,
            hasSolution: meta?.hasSolution ?? false,
          },
        };
      }),
    };

    res.json(sanitized);
  } catch (error) {
    console.error("Failed to fetch material collection", error);
    res.status(500).json({ error: "Failed to fetch material collection" });
  }
});

router.post("/collections/:id/items", authenticate, requireRole("admin", "teacher", "teaching_assistant"), async (req: Request, res: Response) => {
  try {
    const id = param(req, "id");
    const { materialId, problemId, title, description, type, sourceUrl, orderIndex, metadata } = req.body;
    const collection = await prisma.materialCollection.findFirst({ where: { OR: [{ id }, { slug: id }] } });

    if (!collection) {
      res.status(404).json({ error: "Material collection not found" });
      return;
    }

    if (!canManageMaterials(req.user!.role) || (req.user!.role !== "admin" && collection.createdById !== req.user!.userId)) {
      res.status(403).json({ error: "Only the creator can add items" });
      return;
    }

    if (!title || !type) {
      res.status(400).json({ error: "Title and type are required" });
      return;
    }

    const item = await prisma.materialItem.create({
      data: {
        collectionId: collection.id,
        materialId,
        problemId,
        title,
        description,
        type,
        sourceUrl,
        orderIndex: Number.isFinite(Number(orderIndex)) ? Number(orderIndex) : 0,
        metadata: metadata === undefined ? undefined : typeof metadata === "string" ? metadata : JSON.stringify(metadata),
      },
    });

    res.status(201).json(item);
  } catch (error) {
    console.error("Failed to create material item", error);
    res.status(500).json({ error: "Failed to create material item" });
  }
});

router.get("/:id", authenticate, async (req: Request, res: Response) => {
  try {
    const id = param(req, "id");
    const material = await prisma.material.findUnique({
      where: { id },
      include: {
        createdBy: { select: { id: true, fullName: true } },
      },
    });

    if (!material) {
      res.status(404).json({ error: "Material not found" });
      return;
    }

    if (req.user!.role === "student" && material.visibility !== "student-visible") {
      res.status(403).json({ error: "Access denied" });
      return;
    }

    res.json(material);
  } catch {
    res.status(500).json({ error: "Failed to fetch material" });
  }
});

router.patch("/:id", authenticate, requireRole("admin", "teacher"), async (req: Request, res: Response) => {
  try {
    const id = param(req, "id");
    const material = await prisma.material.findUnique({ where: { id } });

    if (!material) {
      res.status(404).json({ error: "Material not found" });
      return;
    }

    if (req.user!.role !== "admin" && material.createdById !== req.user!.userId) {
      res.status(403).json({ error: "Only the creator can edit" });
      return;
    }

    const { title, description, type, fileUrl, linkUrl, visibility } = req.body;
    const updated = await prisma.material.update({
      where: { id },
      data: {
        ...(title !== undefined && { title }),
        ...(description !== undefined && { description }),
        ...(type !== undefined && { type }),
        ...(fileUrl !== undefined && { fileUrl }),
        ...(linkUrl !== undefined && { linkUrl }),
        ...(visibility !== undefined && { visibility }),
      },
    });

    res.json(updated);
  } catch {
    res.status(500).json({ error: "Failed to update material" });
  }
});

router.delete("/:id", authenticate, requireRole("admin", "teacher"), async (req: Request, res: Response) => {
  try {
    const id = param(req, "id");
    const material = await prisma.material.findUnique({ where: { id } });

    if (!material) {
      res.status(404).json({ error: "Material not found" });
      return;
    }

    if (req.user!.role !== "admin" && material.createdById !== req.user!.userId) {
      res.status(403).json({ error: "Chỉ người tạo hoặc quản trị viên mới được xóa tài liệu này." });
      return;
    }

    await prisma.material.delete({ where: { id } });
    res.json({ message: "Material deleted" });
  } catch {
    res.status(500).json({ error: "Failed to delete material" });
  }
});

router.post("/courses/:courseId/materials", authenticate, requireRole("admin", "teacher"), async (req: Request, res: Response) => {
  try {
    const courseId = param(req, "courseId");
    const { materialId } = req.body;

    const course = await prisma.course.findUnique({ where: { id: courseId } });
    if (!course) {
      res.status(404).json({ error: "Course not found" });
      return;
    }

    const link = await prisma.courseMaterial.create({
      data: { courseId, materialId },
    });

    res.status(201).json(link);
  } catch {
    res.status(500).json({ error: "Failed to attach material" });
  }
});

router.post("/lessons/:lessonId/materials", authenticate, requireRole("admin", "teacher"), async (req: Request, res: Response) => {
  try {
    const lessonId = param(req, "lessonId");
    const { materialId } = req.body;

    const lesson = await prisma.lesson.findUnique({ where: { id: lessonId }, include: { course: true } });
    if (!lesson) {
      res.status(404).json({ error: "Lesson not found" });
      return;
    }

    const link = await prisma.lessonMaterial.create({
      data: { lessonId, materialId },
    });

    res.status(201).json(link);
  } catch {
    res.status(500).json({ error: "Failed to attach material" });
  }
});

export default router;
