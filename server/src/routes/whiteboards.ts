import { Router, type Request, type Response, type NextFunction } from "express";
import fs from "fs";
import path from "path";
import multer from "multer";
import { z } from "zod";
import { authenticate } from "../middleware/auth";
import { requireRole } from "../middleware/rbac";
import prisma from "../utils/prisma";
import { isStaff, param } from "../utils/routeHelpers";
import { resolveCourseStudents } from "../services/assignmentService";
import { notifyNotificationChanged } from "../services/notificationEvents";
import {
  WHITEBOARD_UPLOADS_ROOT,
  applySceneFromHttp,
  broadcastWhiteboardLiveBanner,
  canUserEditWhiteboard,
  canUserManageWhiteboard,
  checkWhiteboardAccess,
  createWhiteboardSnapshot,
  getWhiteboardLiveSnapshot,
  getWhiteboardOnlineCount,
  handleWhiteboardDeleted,
  hashBoardPin,
  markPinUnlocked,
  registerWhiteboardFile,
  restoreWhiteboardSnapshot,
  sanitizeAppState,
  syncWhiteboardMetadataUpdate,
  updateCodePanelFromHttp,
  verifyBoardPin,
  type WhiteboardFileMeta,
} from "../services/whiteboardService";

const router = Router();
const STAFF_ROLES = ["admin", "teacher", "teaching_assistant"] as const;
const requireStaff = requireRole(...STAFF_ROLES);
const VALID_STATUSES = ["live", "published", "draft", "archived"] as const;
const BOARD_ID_RE = /^[a-zA-Z0-9_-]{8,80}$/;
const FILE_ID_RE = /^[a-zA-Z0-9_-]{4,100}$/;
const MAX_PERSONAL_BOARDS_PER_USER = 15;

const MIME_TO_EXT: Record<string, string> = {
  "image/png": ".png",
  "image/jpeg": ".jpg",
  "image/webp": ".webp",
  "image/gif": ".gif",
};

const fileUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (MIME_TO_EXT[file.mimetype]) cb(null, true);
    else cb(new Error("Chỉ chấp nhận ảnh PNG, JPG, WEBP hoặc GIF."));
  },
});

const thumbUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 600 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (MIME_TO_EXT[file.mimetype]) cb(null, true);
    else cb(new Error("Thumbnail phải là ảnh PNG/WEBP/JPG."));
  },
});

const createSchema = z.object({
  title: z.string().trim().min(1, "Nhập tên bảng.").max(140),
  description: z.string().trim().max(400).optional().nullable(),
  courseId: z.string().trim().max(100).optional().nullable(),
  status: z.enum(["live", "draft", "published"]).default("live"),
  allowAllDraw: z.boolean().default(false),
  lockStaffElements: z.boolean().default(true),
  accessMode: z.enum(["all", "course", "pin"]).default("all"),
  pin: z.string().trim().max(16).optional().nullable(),
  isPersonal: z.boolean().default(false),
  notifyStudents: z.boolean().default(false),
  initialScene: z
    .object({
      elements: z.array(z.any()).max(4000).default([]),
      appState: z.any().optional(),
    })
    .optional(),
  initialProblem: z
    .object({
      id: z.string().min(1).max(100),
      title: z.string().min(1).max(200),
      difficulty: z.string().max(40),
    })
    .optional()
    .nullable(),
  initialCodePanel: z
    .object({
      open: z.boolean().default(true),
      language: z.enum(["cpp", "python"]).default("cpp"),
      code: z.string().max(30_000),
      stdin: z.string().max(8_000).default(""),
      title: z.string().max(80).default("main.cpp"),
    })
    .optional()
    .nullable(),
});

const updateSchema = z.object({
  title: z.string().trim().min(1).max(140).optional(),
  description: z.string().trim().max(400).optional().nullable(),
  courseId: z.string().trim().max(100).optional().nullable(),
  status: z.enum(VALID_STATUSES).optional(),
  allowAllDraw: z.boolean().optional(),
  lockStaffElements: z.boolean().optional(),
  accessMode: z.enum(["all", "course", "pin"]).optional(),
  pin: z.string().trim().max(16).optional().nullable(),
});

const boardListSelect = {
  id: true,
  title: true,
  description: true,
  courseId: true,
  ownerId: true,
  status: true,
  isPersonal: true,
  accessMode: true,
  allowAllDraw: true,
  lockStaffElements: true,
  thumbnailUrl: true,
  elementCount: true,
  revision: true,
  problemJson: true,
  createdAt: true,
  updatedAt: true,
  lastActiveAt: true,
  course: { select: { id: true, title: true } },
  owner: { select: { id: true, fullName: true, avatarUrl: true, role: true } },
  _count: { select: { snapshots: true } },
} as const;

function route(handler: (req: Request, res: Response) => Promise<unknown>) {
  return (req: Request, res: Response, next: NextFunction) => {
    void handler(req, res).catch(next);
  };
}

function safeParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function formatBoardListItem(row: any) {
  const onlineCount = row.isPersonal ? 0 : getWhiteboardOnlineCount(row.id);
  const pinnedProblem = safeParse<{ id: string; title: string; difficulty: string } | null>(row.problemJson, null);
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    courseId: row.courseId,
    course: row.course,
    ownerId: row.ownerId,
    owner: row.owner,
    status: row.status,
    isPersonal: Boolean(row.isPersonal),
    accessMode: row.accessMode || "all",
    allowAllDraw: Boolean(row.allowAllDraw),
    lockStaffElements: Boolean(row.lockStaffElements),
    thumbnailUrl: row.thumbnailUrl ?? null,
    elementCount: row.elementCount,
    snapshotCount: row._count?.snapshots ?? 0,
    revision: row.revision,
    activeProblem: pinnedProblem,
    onlineCount,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    lastActiveAt: row.lastActiveAt,
  };
}

function copyBoardFiles(srcBoardId: string, dstBoardId: string, files: Record<string, WhiteboardFileMeta>): Record<string, WhiteboardFileMeta> {
  const copied: Record<string, WhiteboardFileMeta> = {};
  const srcDir = path.resolve(WHITEBOARD_UPLOADS_ROOT, srcBoardId);
  const dstDir = path.resolve(WHITEBOARD_UPLOADS_ROOT, dstBoardId);
  if (Object.keys(files).length === 0 || !fs.existsSync(srcDir) || !srcDir.startsWith(WHITEBOARD_UPLOADS_ROOT + path.sep)) {
    return copied;
  }
  fs.mkdirSync(dstDir, { recursive: true });
  for (const [fid, meta] of Object.entries(files)) {
    const base = path.basename(meta.url);
    const srcFile = path.join(srcDir, base);
    const dstFile = path.join(dstDir, base);
    if (fs.existsSync(srcFile)) {
      fs.copyFileSync(srcFile, dstFile);
      copied[fid] = { ...meta, url: `/uploads/whiteboards/${dstBoardId}/${base}` };
    }
  }
  return copied;
}

async function sendBoardNotifications(
  board: { id: string; title: string; courseId: string | null; course?: { title: string } | null },
  hostName: string,
): Promise<number> {
  let studentIds: string[] = [];
  if (board.courseId) {
    const resolved = await resolveCourseStudents(board.courseId);
    studentIds = resolved.studentIds;
  } else {
    const users = await prisma.user.findMany({
      where: { role: "student", status: "active" },
      select: { id: true },
    });
    studentIds = users.map((u) => u.id);
  }
  if (studentIds.length > 0) {
    await prisma.notification.createMany({
      data: studentIds.map((uid) => ({
        userId: uid,
        title: "Bảng dạy học đang mở trực tiếp",
        message: `${hostName} đang mở bảng "${board.title}". Bấm vào để theo dõi cùng lớp.`,
        type: "whiteboard_live",
        relatedEntityType: "whiteboard",
        relatedEntityId: board.id,
        linkUrl: `/whiteboard/${board.id}`,
      })),
    });
    for (const uid of studentIds) notifyNotificationChanged(uid);
  }
  broadcastWhiteboardLiveBanner(
    {
      id: board.id,
      title: board.title,
      hostName,
      courseTitle: board.course?.title ?? null,
    },
    board.courseId ? studentIds : undefined,
  );
  return studentIds.length;
}

router.use(authenticate, (_req, res, next) => {
  res.set("Cache-Control", "private, no-store");
  next();
});

/** Lightweight live count for Sidebar indicator (excludes private personal scratchpads). */
router.get(
  "/live-summary",
  route(async (_req, res) => {
    const rows = await prisma.whiteboard.findMany({
      where: { status: "live", isPersonal: false },
      select: {
        id: true,
        title: true,
        course: { select: { title: true } },
        owner: { select: { fullName: true } },
        lastActiveAt: true,
      },
      orderBy: { lastActiveAt: "desc" },
      take: 10,
    });
    const boards = rows.map((r) => ({
      id: r.id,
      title: r.title,
      courseTitle: r.course?.title ?? null,
      ownerName: r.owner.fullName,
      onlineCount: getWhiteboardOnlineCount(r.id),
      lastActiveAt: r.lastActiveAt,
    }));
    return res.json({ liveCount: boards.length, boards });
  }),
);

/** List boards visible to current user (`scope=personal` lists the user's own private scratchpads). */
router.get(
  "/",
  route(async (req, res) => {
    const staff = isStaff(req.user!.role);
    const scope = typeof req.query.scope === "string" ? req.query.scope : "shared";
    const statusParam = typeof req.query.status === "string" ? req.query.status : "";
    const courseId = typeof req.query.courseId === "string" ? req.query.courseId.trim() : "";
    const q = typeof req.query.q === "string" ? req.query.q.trim().toLowerCase() : "";

    const where: any = {};
    if (scope === "personal") {
      where.isPersonal = true;
      where.ownerId = req.user!.userId;
    } else {
      where.isPersonal = false;
      if (staff) {
        if (statusParam && (VALID_STATUSES as readonly string[]).includes(statusParam)) {
          where.status = statusParam;
        } else if (statusParam !== "all") {
          where.status = { not: "archived" };
        }
      } else {
        if (statusParam === "live" || statusParam === "published") {
          where.status = statusParam;
        } else {
          where.status = { in: ["live", "published"] };
        }
      }
      if (courseId) where.courseId = courseId;
    }

    const rows = await prisma.whiteboard.findMany({
      where,
      select: boardListSelect,
      orderBy: [{ lastActiveAt: "desc" }, { updatedAt: "desc" }],
      take: 120,
    });

    let items = rows.map(formatBoardListItem);
    if (q) {
      items = items.filter(
        (b) =>
          b.title.toLowerCase().includes(q) ||
          (b.description && b.description.toLowerCase().includes(q)) ||
          (b.course?.title && b.course.title.toLowerCase().includes(q)) ||
          (b.activeProblem?.title && b.activeProblem.title.toLowerCase().includes(q)),
      );
    }

    items.sort((a, b) => {
      if ((a.status === "live") !== (b.status === "live")) return a.status === "live" ? -1 : 1;
      if (a.status === "live" && b.onlineCount !== a.onlineCount) return b.onlineCount - a.onlineCount;
      return new Date(b.lastActiveAt).getTime() - new Date(a.lastActiveAt).getTime();
    });

    return res.json({ boards: items });
  }),
);

/** Create a shared whiteboard (staff) or a private personal scratchpad (any student/staff). */
router.post(
  "/",
  route(async (req, res) => {
    const parsed = createSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || "Dữ liệu bảng không hợp lệ." });
    }
    const staff = isStaff(req.user!.role);
    const isPersonal = staff ? parsed.data.isPersonal : true;

    if (isPersonal) {
      const count = await prisma.whiteboard.count({
        where: { isPersonal: true, ownerId: req.user!.userId },
      });
      if (count >= MAX_PERSONAL_BOARDS_PER_USER) {
        return res.status(400).json({ error: `Bạn đã đạt giới hạn tối đa ${MAX_PERSONAL_BOARDS_PER_USER} bảng nháp cá nhân.` });
      }
    }

    const courseId = !isPersonal && parsed.data.courseId ? parsed.data.courseId : null;
    if (courseId) {
      const course = await prisma.course.findUnique({ where: { id: courseId }, select: { id: true } });
      if (!course) return res.status(400).json({ error: "Khóa học không tồn tại." });
    }

    const accessMode = isPersonal ? "all" : parsed.data.accessMode;
    let accessPinHash: string | null = null;
    if (accessMode === "pin") {
      const pin = (parsed.data.pin || "").trim();
      if (pin.length < 4) return res.status(400).json({ error: "Mã PIN phải có ít nhất 4 ký tự." });
      accessPinHash = hashBoardPin(pin);
    }
    if (accessMode === "course" && !courseId) {
      return res.status(400).json({ error: "Hãy chọn khóa học khi bật chế độ chỉ dành cho khóa." });
    }

    const elements = parsed.data.initialScene?.elements ?? [];
    const appState = sanitizeAppState(parsed.data.initialScene?.appState);
    const status = isPersonal ? "draft" : parsed.data.status;
    const codePanelJson = parsed.data.initialCodePanel
      ? JSON.stringify({ ...parsed.data.initialCodePanel, updatedAt: Date.now() })
      : null;

    const created = await prisma.whiteboard.create({
      data: {
        title: parsed.data.title,
        description: parsed.data.description || null,
        courseId,
        ownerId: req.user!.userId,
        status,
        isPersonal,
        accessMode,
        accessPinHash,
        allowAllDraw: isPersonal ? false : parsed.data.allowAllDraw,
        lockStaffElements: isPersonal ? false : parsed.data.lockStaffElements,
        sceneJson: JSON.stringify({ elements, appState, files: {} }),
        problemJson: parsed.data.initialProblem ? JSON.stringify(parsed.data.initialProblem) : null,
        codePanelJson,
        elementCount: elements.filter((e: any) => !e?.isDeleted).length,
      },
      select: boardListSelect,
    });

    if (!isPersonal && parsed.data.notifyStudents && status === "live") {
      try {
        await sendBoardNotifications(created, created.owner.fullName);
      } catch (err) {
        console.warn("[whiteboard] notify failed:", err);
      }
    } else if (!isPersonal) {
      syncWhiteboardMetadataUpdate(created.id, { status: created.status });
    }

    return res.status(201).json(formatBoardListItem(created));
  }),
);

/** Unlock a PIN-protected whiteboard for the current user. */
router.post(
  "/:id/unlock",
  route(async (req, res) => {
    const id = param(req, "id");
    const pin = typeof req.body?.pin === "string" ? req.body.pin.trim() : "";
    const row = await prisma.whiteboard.findUnique({
      where: { id },
      select: { accessMode: true, accessPinHash: true, isPersonal: true },
    });
    if (!row || row.isPersonal) return res.status(404).json({ error: "Không tìm thấy bảng." });
    if (row.accessMode !== "pin" || !row.accessPinHash) {
      return res.json({ ok: true });
    }
    if (!verifyBoardPin(pin, row.accessPinHash)) {
      return res.status(403).json({ error: "Mã PIN không đúng." });
    }
    await markPinUnlocked(id, req.user!.userId);
    return res.json({ ok: true });
  }),
);

/** Get full whiteboard including live in-memory room state when active. */
router.get(
  "/:id",
  route(async (req, res) => {
    const id = param(req, "id");
    const access = await checkWhiteboardAccess(req.user!, id);
    if (!access.allowed) {
      return res.status(access.status).json({
        error: access.error,
        ...(access.requiresPin ? { requiresPin: true, title: access.title, ownerName: access.ownerName } : {}),
      });
    }

    const row = await prisma.whiteboard.findUnique({
      where: { id },
      include: {
        course: { select: { id: true, title: true } },
        owner: { select: { id: true, fullName: true, avatarUrl: true, role: true } },
      },
    });
    if (!row) return res.status(404).json({ error: "Không tìm thấy bảng dạy học." });

    const live = getWhiteboardLiveSnapshot(id, req.user!.userId, req.user!.role);
    const savedScene = safeParse<{ elements?: any[]; appState?: any; files?: Record<string, WhiteboardFileMeta> }>(
      row.sceneJson,
      { elements: [], appState: {}, files: {} },
    );

    return res.json({
      id: row.id,
      title: row.title,
      description: row.description,
      courseId: row.courseId,
      course: row.course,
      ownerId: row.ownerId,
      owner: row.owner,
      status: live?.status ?? row.status,
      isPersonal: row.isPersonal,
      accessMode: live?.accessMode ?? row.accessMode,
      allowAllDraw: live?.allowAllDraw ?? row.allowAllDraw,
      lockStaffElements: live?.lockStaffElements ?? row.lockStaffElements,
      thumbnailUrl: row.thumbnailUrl ?? null,
      revision: live?.revision ?? row.revision,
      elements: live ? live.elements : Array.isArray(savedScene.elements) ? savedScene.elements : [],
      appState: live ? live.appState : sanitizeAppState(savedScene.appState),
      files: live ? live.files : savedScene.files ?? {},
      codePanel: live ? live.codePanel : safeParse(row.codePanelJson, null),
      activeProblem: live ? live.activeProblem : safeParse(row.problemJson, null),
      participants: live?.participants ?? [],
      editors: live?.editors ?? [],
      presenterId: live?.presenterId ?? null,
      lockFollow: live?.lockFollow ?? false,
      curtain: live?.curtain ?? false,
      spotlight: live?.spotlight ?? null,
      viewport: live?.viewport ?? null,
      timer: live?.timer ?? null,
      poll: live?.poll ?? null,
      pollHistory: live?.pollHistory ?? [],
      myVote: live?.myVote ?? null,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      lastActiveAt: row.lastActiveAt,
    });
  }),
);

/** Update whiteboard metadata (staff for shared boards; owner for personal scratchpads). */
router.patch(
  "/:id",
  route(async (req, res) => {
    const id = param(req, "id");
    const canManage = await canUserManageWhiteboard(req.user!, id);
    if (!canManage) return res.status(403).json({ error: "Bạn không có quyền sửa bảng này." });

    const parsed = updateSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: "Dữ liệu cập nhật không hợp lệ." });
    const existing = await prisma.whiteboard.findUnique({
      where: { id },
      select: { id: true, status: true, isPersonal: true, courseId: true, accessPinHash: true, elementCount: true },
    });
    if (!existing) return res.status(404).json({ error: "Không tìm thấy bảng." });

    const data: Record<string, any> = {};
    if (parsed.data.title !== undefined) data.title = parsed.data.title;
    if (parsed.data.description !== undefined) data.description = parsed.data.description || null;

    let pinHashPatch: string | null | undefined;
    if (!existing.isPersonal) {
      if (parsed.data.courseId !== undefined) {
        if (parsed.data.courseId) {
          const course = await prisma.course.findUnique({ where: { id: parsed.data.courseId }, select: { id: true } });
          if (!course) return res.status(400).json({ error: "Khóa học không tồn tại." });
          data.courseId = parsed.data.courseId;
        } else {
          data.courseId = null;
        }
      }
      if (parsed.data.status !== undefined) {
        // Automatic checkpoint when ending a live session into saved/published review mode
        if (existing.status === "live" && parsed.data.status === "published" && existing.elementCount > 0) {
          await createWhiteboardSnapshot(id, { reason: "before_end", createdById: req.user!.userId });
        }
        data.status = parsed.data.status;
        if (parsed.data.status === "live") data.lastActiveAt = new Date();
      }
      if (parsed.data.allowAllDraw !== undefined) data.allowAllDraw = parsed.data.allowAllDraw;
      if (parsed.data.lockStaffElements !== undefined) data.lockStaffElements = parsed.data.lockStaffElements;
      if (parsed.data.accessMode !== undefined) {
        const nextCourseId = data.courseId !== undefined ? data.courseId : existing.courseId;
        if (parsed.data.accessMode === "course" && !nextCourseId) {
          return res.status(400).json({ error: "Cần gắn khóa học trước khi giới hạn theo khóa." });
        }
        data.accessMode = parsed.data.accessMode;
        if (parsed.data.accessMode !== "pin") {
          data.accessPinHash = null;
          pinHashPatch = null;
        } else if (parsed.data.pin && parsed.data.pin.trim().length >= 4) {
          pinHashPatch = hashBoardPin(parsed.data.pin.trim());
          data.accessPinHash = pinHashPatch;
        } else if (!existing.accessPinHash) {
          return res.status(400).json({ error: "Nhập mã PIN ít nhất 4 ký tự." });
        }
      } else if (parsed.data.pin && parsed.data.pin.trim().length >= 4) {
        pinHashPatch = hashBoardPin(parsed.data.pin.trim());
        data.accessPinHash = pinHashPatch;
      }
    }

    if (pinHashPatch !== undefined) {
      data.unlockedUsersJson = "[]";
    }
    const updated = await prisma.whiteboard.update({ where: { id }, data, select: boardListSelect });
    syncWhiteboardMetadataUpdate(id, {
      title: parsed.data.title,
      status: data.status,
      allowAllDraw: data.allowAllDraw,
      lockStaffElements: data.lockStaffElements,
      accessMode: data.accessMode,
      ...(pinHashPatch !== undefined ? { accessPinHash: pinHashPatch } : {}),
    });
    return res.json(formatBoardListItem(updated));
  }),
);

/** Push a code snippet (e.g. from MonitorPage) directly into a board's live code drawer. */
router.post(
  "/:id/code-panel",
  requireStaff,
  route(async (req, res) => {
    const id = param(req, "id");
    const existing = await prisma.whiteboard.findUnique({ where: { id }, select: { id: true, isPersonal: true, ownerId: true } });
    if (!existing || (existing.isPersonal && existing.ownerId !== req.user!.userId)) {
      return res.status(404).json({ error: "Không tìm thấy bảng." });
    }
    const code = typeof req.body?.code === "string" ? req.body.code.slice(0, 30_000) : "";
    const language = req.body?.language === "python" ? "python" : "cpp";
    const title = typeof req.body?.title === "string" ? req.body.title.trim().slice(0, 80) : language === "cpp" ? "main.cpp" : "main.py";
    await updateCodePanelFromHttp(id, {
      open: true,
      language,
      code,
      stdin: typeof req.body?.stdin === "string" ? req.body.stdin.slice(0, 8_000) : "",
      title: title || "main.cpp",
      output: "",
      stderr: "",
      status: "",
      durationMs: null,
      allowStudentEdit: false,
      updatedAt: Date.now(),
    });
    return res.json({ ok: true });
  }),
);

/** Duplicate an existing board (copies scene, code panel, and uploaded images). */
router.post(
  "/:id/duplicate",
  route(async (req, res) => {
    const id = param(req, "id");
    const canManage = await canUserManageWhiteboard(req.user!, id);
    if (!canManage) return res.status(403).json({ error: "Bạn không có quyền nhân bản bảng này." });

    const source = await prisma.whiteboard.findUnique({ where: { id } });
    if (!source) return res.status(404).json({ error: "Không tìm thấy bảng gốc." });

    const live = getWhiteboardLiveSnapshot(id, req.user!.userId, req.user!.role);
    const savedScene = safeParse<{ elements?: any[]; appState?: any; files?: Record<string, WhiteboardFileMeta> }>(
      source.sceneJson,
      { elements: [], appState: {}, files: {} },
    );
    const elements = live ? live.elements : savedScene.elements ?? [];
    const appState = live ? live.appState : savedScene.appState ?? {};
    const files: Record<string, WhiteboardFileMeta> = { ...(live ? live.files : savedScene.files ?? {}) };

    const created = await prisma.whiteboard.create({
      data: {
        title: `${source.title} (bản sao)`.slice(0, 140),
        description: source.description,
        courseId: source.isPersonal ? null : source.courseId,
        ownerId: req.user!.userId,
        status: "draft",
        isPersonal: source.isPersonal,
        allowAllDraw: false,
        lockStaffElements: source.lockStaffElements,
        sceneJson: JSON.stringify({ elements, appState, files: {} }),
        codePanelJson: live?.codePanel ? JSON.stringify(live.codePanel) : source.codePanelJson,
        problemJson: live?.activeProblem ? JSON.stringify(live.activeProblem) : source.problemJson,
        elementCount: elements.filter((e: any) => !e?.isDeleted).length,
      },
      select: boardListSelect,
    });

    const copiedFiles = copyBoardFiles(id, created.id, files);
    if (Object.keys(copiedFiles).length > 0) {
      await prisma.whiteboard.update({
        where: { id: created.id },
        data: { sceneJson: JSON.stringify({ elements, appState, files: copiedFiles }) },
        select: { id: true },
      });
    }

    if (!created.isPersonal) syncWhiteboardMetadataUpdate(created.id, { status: created.status });
    return res.status(201).json(formatBoardListItem(created));
  }),
);

/** Save scene snapshot over HTTP (used for manual save, file import, and large pastes > WS frame cap). */
router.post(
  "/:id/scene",
  route(async (req, res) => {
    const id = param(req, "id");
    const body = req.body && typeof req.body === "object" ? req.body : {};
    const result = await applySceneFromHttp(id, req.user!, {
      elements: Array.isArray(body.elements) ? body.elements : undefined,
      appState: body.appState,
      files: body.files,
      replace: Boolean(body.replace),
      senderClientId: typeof body.senderClientId === "string" ? body.senderClientId : undefined,
    });
    if (!result.ok) return res.status(result.status).json({ error: result.error });
    return res.json(result);
  }),
);

/** Upload a small preview thumbnail for the board card on `/whiteboard`. */
router.post("/:id/thumbnail", (req: Request, res: Response) => {
  thumbUpload.single("file")(req, res, async (err: unknown) => {
    try {
      if (err || !req.file) {
        res.status(400).json({ error: "Thumbnail không hợp lệ." });
        return;
      }
      const id = param(req, "id");
      if (!BOARD_ID_RE.test(id)) {
        res.status(400).json({ error: "Mã bảng không hợp lệ." });
        return;
      }
      const canManage = await canUserManageWhiteboard(req.user!, id);
      if (!canManage) {
        res.status(403).json({ error: "Không có quyền cập nhật thumbnail." });
        return;
      }
      const ext = MIME_TO_EXT[req.file.mimetype] || ".png";
      const boardDir = path.resolve(WHITEBOARD_UPLOADS_ROOT, id);
      if (!boardDir.startsWith(WHITEBOARD_UPLOADS_ROOT + path.sep)) {
        res.status(400).json({ error: "Đường dẫn không hợp lệ." });
        return;
      }
      await fs.promises.mkdir(boardDir, { recursive: true });
      const filename = `thumb${ext}`;
      await fs.promises.writeFile(path.join(boardDir, filename), req.file.buffer);
      const thumbnailUrl = `/uploads/whiteboards/${id}/${filename}?v=${Date.now()}`;
      await prisma.whiteboard.update({ where: { id }, data: { thumbnailUrl }, select: { id: true } });
      res.json({ thumbnailUrl });
    } catch {
      res.status(500).json({ error: "Lưu thumbnail thất bại." });
    }
  });
});

/** Upload an image/PDF-page/LaTeX/code-card PNG for a whiteboard. */
router.post("/:id/files", (req: Request, res: Response) => {
  fileUpload.single("file")(req, res, async (err: unknown) => {
    try {
      if (err) {
        const isLimit = typeof err === "object" && err !== null && "code" in err && (err as any).code === "LIMIT_FILE_SIZE";
        res.status(400).json({ error: isLimit ? "Ảnh tối đa 8MB." : err instanceof Error ? err.message : "Tải ảnh thất bại." });
        return;
      }
      const id = param(req, "id");
      if (!BOARD_ID_RE.test(id)) {
        res.status(400).json({ error: "Mã bảng không hợp lệ." });
        return;
      }
      const allowed = await canUserEditWhiteboard(req.user!, id);
      if (!allowed) {
        res.status(403).json({ error: "Bạn chưa có quyền chèn ảnh vào bảng này." });
        return;
      }
      if (!req.file) {
        res.status(400).json({ error: "Chưa chọn tệp ảnh." });
        return;
      }
      const ext = MIME_TO_EXT[req.file.mimetype];
      if (!ext) {
        res.status(400).json({ error: "Định dạng ảnh không được hỗ trợ." });
        return;
      }
      const requestedId = typeof req.body?.fileId === "string" ? req.body.fileId.trim() : "";
      const fileId = FILE_ID_RE.test(requestedId) ? requestedId : `f_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;

      const boardDir = path.resolve(WHITEBOARD_UPLOADS_ROOT, id);
      if (!boardDir.startsWith(WHITEBOARD_UPLOADS_ROOT + path.sep)) {
        res.status(400).json({ error: "Đường dẫn không hợp lệ." });
        return;
      }
      await fs.promises.mkdir(boardDir, { recursive: true });
      const filename = `${fileId}${ext}`;
      await fs.promises.writeFile(path.join(boardDir, filename), req.file.buffer);

      const meta: WhiteboardFileMeta = {
        id: fileId,
        mimeType: req.file.mimetype,
        url: `/uploads/whiteboards/${id}/${filename}`,
        created: Date.now(),
        lastRetrieved: Date.now(),
      };
      await registerWhiteboardFile(id, meta);
      res.status(201).json(meta);
    } catch (uploadErr: any) {
      console.error("[whiteboard] file upload error:", uploadErr);
      res.status(500).json({ error: "Lưu ảnh thất bại." });
    }
  });
});

// ── Version History (Snapshots) ──

router.get(
  "/:id/snapshots",
  route(async (req, res) => {
    const id = param(req, "id");
    const access = await checkWhiteboardAccess(req.user!, id);
    if (!access.allowed) return res.status(access.status).json({ error: access.error });
    const rows = await prisma.whiteboardSnapshot.findMany({
      where: { boardId: id },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        boardId: true,
        label: true,
        reason: true,
        elementCount: true,
        revision: true,
        createdAt: true,
        createdBy: { select: { id: true, fullName: true } },
      },
      take: 80,
    });
    return res.json({ snapshots: rows });
  }),
);

router.get(
  "/:id/snapshots/:snapId",
  route(async (req, res) => {
    const id = param(req, "id");
    const snapId = param(req, "snapId");
    const access = await checkWhiteboardAccess(req.user!, id);
    if (!access.allowed) return res.status(access.status).json({ error: access.error });
    const snap = await prisma.whiteboardSnapshot.findFirst({ where: { id: snapId, boardId: id } });
    if (!snap) return res.status(404).json({ error: "Không tìm thấy mốc lịch sử." });
    const parsed = safeParse<{ elements?: any[]; appState?: any; files?: Record<string, WhiteboardFileMeta> }>(
      snap.sceneJson,
      { elements: [], appState: {}, files: {} },
    );
    return res.json({
      id: snap.id,
      label: snap.label,
      reason: snap.reason,
      createdAt: snap.createdAt,
      elementCount: snap.elementCount,
      elements: parsed.elements ?? [],
      appState: parsed.appState ?? {},
      files: parsed.files ?? {},
      codePanel: safeParse(snap.codePanelJson, null),
    });
  }),
);

router.post(
  "/:id/snapshots",
  route(async (req, res) => {
    const id = param(req, "id");
    const canManage = await canUserManageWhiteboard(req.user!, id);
    if (!canManage) return res.status(403).json({ error: "Bạn không có quyền lưu mốc lịch sử." });
    const label = typeof req.body?.label === "string" ? req.body.label.trim().slice(0, 120) : "";
    const created = await createWhiteboardSnapshot(id, {
      label: label || undefined,
      reason: "manual",
      createdById: req.user!.userId,
    });
    if (!created) return res.status(404).json({ error: "Không tìm thấy bảng." });
    return res.status(201).json(created);
  }),
);

router.post(
  "/:id/snapshots/:snapId/restore",
  route(async (req, res) => {
    const id = param(req, "id");
    const snapId = param(req, "snapId");
    const canManage = await canUserManageWhiteboard(req.user!, id);
    if (!canManage) return res.status(403).json({ error: "Bạn không có quyền khôi phục bảng." });
    const actor = await prisma.user.findUnique({ where: { id: req.user!.userId }, select: { fullName: true } });
    const result = await restoreWhiteboardSnapshot(id, snapId, {
      userId: req.user!.userId,
      fullName: actor?.fullName || "Giáo viên",
    });
    if (!result.ok) return res.status(result.status).json({ error: result.error });
    return res.json(result);
  }),
);

router.post(
  "/:id/snapshots/:snapId/fork",
  route(async (req, res) => {
    const id = param(req, "id");
    const snapId = param(req, "snapId");
    const canManage = await canUserManageWhiteboard(req.user!, id);
    if (!canManage) return res.status(403).json({ error: "Bạn không có quyền tách bảng." });
    const [source, snap] = await Promise.all([
      prisma.whiteboard.findUnique({ where: { id }, select: { title: true, courseId: true, isPersonal: true, lockStaffElements: true } }),
      prisma.whiteboardSnapshot.findFirst({ where: { id: snapId, boardId: id } }),
    ]);
    if (!source || !snap) return res.status(404).json({ error: "Không tìm thấy mốc lịch sử." });
    const parsed = safeParse<{ elements?: any[]; appState?: any; files?: Record<string, WhiteboardFileMeta> }>(
      snap.sceneJson,
      { elements: [], appState: {}, files: {} },
    );
    const created = await prisma.whiteboard.create({
      data: {
        title: `${source.title} (${snap.label})`.slice(0, 140),
        courseId: source.isPersonal ? null : source.courseId,
        ownerId: req.user!.userId,
        status: "draft",
        isPersonal: source.isPersonal,
        allowAllDraw: false,
        lockStaffElements: source.lockStaffElements,
        sceneJson: JSON.stringify({ elements: parsed.elements ?? [], appState: parsed.appState ?? {}, files: {} }),
        codePanelJson: snap.codePanelJson,
        elementCount: snap.elementCount,
      },
      select: boardListSelect,
    });
    const copied = copyBoardFiles(id, created.id, parsed.files ?? {});
    if (Object.keys(copied).length > 0) {
      await prisma.whiteboard.update({
        where: { id: created.id },
        data: { sceneJson: JSON.stringify({ elements: parsed.elements ?? [], appState: parsed.appState ?? {}, files: copied }) },
        select: { id: true },
      });
    }
    return res.status(201).json(formatBoardListItem(created));
  }),
);

router.delete(
  "/:id/snapshots/:snapId",
  route(async (req, res) => {
    const id = param(req, "id");
    const snapId = param(req, "snapId");
    const canManage = await canUserManageWhiteboard(req.user!, id);
    if (!canManage) return res.status(403).json({ error: "Không có quyền xóa mốc lịch sử." });
    await prisma.whiteboardSnapshot.deleteMany({ where: { id: snapId, boardId: id } });
    return res.json({ ok: true });
  }),
);

// ── Replay Timeline Events ──

router.get(
  "/:id/events",
  route(async (req, res) => {
    const id = param(req, "id");
    const access = await checkWhiteboardAccess(req.user!, id);
    if (!access.allowed) return res.status(access.status).json({ error: access.error });
    const afterSeq = Math.max(0, Number(req.query.afterSeq) || 0);
    const limit = Math.min(1000, Math.max(1, Number(req.query.limit) || 600));
    const rows = await prisma.whiteboardEvent.findMany({
      where: { boardId: id, seq: { gt: afterSeq } },
      orderBy: { seq: "asc" },
      take: limit,
      select: { seq: true, kind: true, payloadJson: true, actorName: true, createdAt: true },
    });
    const events = rows.map((r) => ({
      seq: r.seq,
      kind: r.kind,
      elements: safeParse<any[]>(r.payloadJson, []),
      actorName: r.actorName,
      createdAt: r.createdAt,
    }));
    const total = await prisma.whiteboardEvent.count({ where: { boardId: id } });
    return res.json({ events, total });
  }),
);

/** Notify students (in-app notification + live banner) to join a whiteboard. */
router.post(
  "/:id/notify",
  requireStaff,
  route(async (req, res) => {
    const id = param(req, "id");
    const board = await prisma.whiteboard.findUnique({
      where: { id },
      select: { id: true, title: true, status: true, isPersonal: true, courseId: true, course: { select: { title: true } } },
    });
    if (!board || board.isPersonal) return res.status(404).json({ error: "Không tìm thấy bảng." });
    if (board.status !== "live") {
      await prisma.whiteboard.update({ where: { id }, data: { status: "live", lastActiveAt: new Date() } });
      syncWhiteboardMetadataUpdate(id, { status: "live" });
    }
    const actor = await prisma.user.findUnique({ where: { id: req.user!.userId }, select: { fullName: true } });
    const count = await sendBoardNotifications(board, actor?.fullName || "Giáo viên");
    return res.json({ ok: true, notifiedCount: count });
  }),
);

/** Delete a whiteboard and clean up its uploaded assets. */
router.delete(
  "/:id",
  route(async (req, res) => {
    const id = param(req, "id");
    if (!BOARD_ID_RE.test(id)) return res.status(400).json({ error: "Mã bảng không hợp lệ." });
    const canManage = await canUserManageWhiteboard(req.user!, id);
    if (!canManage) return res.status(403).json({ error: "Bạn không có quyền xóa bảng này." });
    const existing = await prisma.whiteboard.findUnique({ where: { id }, select: { id: true, isPersonal: true, ownerId: true } });
    if (!existing || (existing.isPersonal && existing.ownerId !== req.user!.userId)) {
      return res.status(404).json({ error: "Không tìm thấy bảng." });
    }

    await prisma.whiteboard.delete({ where: { id } });
    handleWhiteboardDeleted(id);

    const boardDir = path.resolve(WHITEBOARD_UPLOADS_ROOT, id);
    if (boardDir.startsWith(WHITEBOARD_UPLOADS_ROOT + path.sep)) {
      void fs.promises.rm(boardDir, { recursive: true, force: true }).catch(() => {});
    }
    return res.json({ ok: true });
  }),
);

export default router;
