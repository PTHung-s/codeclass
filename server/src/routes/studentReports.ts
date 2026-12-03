import { Router, type Request, type Response } from "express";
import { z } from "zod";
import { authenticate } from "../middleware/auth";
import { requireRole } from "../middleware/rbac";
import { collectStudentReportMetrics } from "../services/weeklyReportService";
import { REPORT_PERIODS, studentReportPeriod } from "../services/studentReportPeriod";
import prisma from "../utils/prisma";
import { isStaff, query } from "../utils/routeHelpers";
import { vnDayKey } from "../utils/vnTime";

const router = Router();
const periodSchema = z.enum(REPORT_PERIODS);
const noteFields = z.object({
  comment: z.string().trim().max(2500),
  nextSteps: z.string().trim().max(1200),
});
const noteUpdate = z.object({
  studentId: z.string().min(1).max(100),
  period: periodSchema,
  anchor: z.string().max(10).optional(),
  revision: z.number().int().nonnegative(),
  action: z.enum(["save", "publish", "hide"]),
  fields: noteFields,
});

router.use(authenticate);
router.use((_req, res, next) => {
  res.set("Cache-Control", "private, no-store");
  next();
});

function handle(handler: (req: Request, res: Response) => Promise<unknown>) {
  return async (req: Request, res: Response) => {
    try {
      await handler(req, res);
    } catch (error) {
      console.error("Student report error:", error);
      res.status(500).json({ error: "Không thể xử lý phiếu báo cáo." });
    }
  };
}

function periodFromQuery(req: Request) {
  const parsed = periodSchema.safeParse(query(req, "period") ?? "week");
  return parsed.success ? studentReportPeriod(parsed.data, query(req, "anchor")) : null;
}

router.get("/roster", requireRole("teacher", "admin", "teaching_assistant"), handle(async (req, res) => {
  const window = periodFromQuery(req);
  if (!window) return res.status(400).json({ error: "Kỳ báo cáo không hợp lệ." });

  const students = await prisma.user.findMany({
    where: { role: "student", status: "active" },
    select: {
      id: true, fullName: true, nickname: true,
      learningReportFeedback: {
        where: { period: window.period, periodKey: window.key },
        select: { draft: true, published: true },
      },
    },
    orderBy: [{ fullName: "asc" }, { id: "asc" }],
  });
  return res.json(students.map(({ learningReportFeedback, ...student }) => {
    const note = learningReportFeedback[0];
    const state = note?.published ? note.draft === note.published ? "published" : "changes"
      : note ? "draft" : "none";
    return { ...student, state };
  }));
}));

router.get("/", handle(async (req, res) => {
  const viewer = req.user!;
  const staff = isStaff(viewer.role);
  const studentId = query(req, "studentId") || viewer.userId;
  if (!staff && (viewer.role !== "student" || studentId !== viewer.userId)) {
    return res.status(403).json({ error: "Bạn chỉ có thể xem phiếu của mình." });
  }
  const window = periodFromQuery(req);
  if (!window) return res.status(400).json({ error: "Kỳ báo cáo không hợp lệ." });

  const student = await prisma.user.findFirst({
    where: { id: studentId, role: "student" },
    select: { id: true, fullName: true, nickname: true, createdAt: true },
  });
  if (!student) return res.status(404).json({ error: "Không tìm thấy học sinh." });

  const [metrics, feedback] = await Promise.all([
    collectStudentReportMetrics(studentId, window.until, window.from, { studentView: !staff }),
    prisma.studentReportFeedback.findUnique({
      where: { studentId_period_periodKey: { studentId, period: window.period, periodKey: window.key } },
      select: {
        draft: true, published: true, revision: true, publishedAt: true, updatedAt: true,
        publishedBy: { select: { fullName: true } },
      },
    }),
  ]);
  const startDay = vnDayKey(student.createdAt);
  return res.json({
    student: { id: student.id, fullName: student.fullName, nickname: student.nickname },
    period: {
      type: window.period,
      key: window.key,
      startDay: window.startDay ?? startDay,
      endDay: window.endDay,
      previousAnchor: window.previousAnchor && window.previousAnchor >= startDay ? window.previousAnchor : null,
      nextAnchor: window.nextAnchor,
    },
    metrics,
    feedback: {
      published: feedback?.published ? {
        fields: noteFields.parse(JSON.parse(feedback.published)),
        author: feedback.publishedBy?.fullName ?? null,
        at: feedback.publishedAt,
      } : null,
      ...(viewer.role === "teacher" || viewer.role === "admin" ? {
        draft: feedback ? noteFields.parse(JSON.parse(feedback.draft)) : null,
        revision: feedback?.revision ?? 0,
        updatedAt: feedback?.updatedAt ?? null,
      } : {}),
    },
  });
}));

router.put("/feedback", requireRole("teacher", "admin"), handle(async (req, res) => {
  const parsed = noteUpdate.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Nhận xét hoặc mục tiêu không hợp lệ." });
  const { studentId, period, anchor, revision, action, fields } = parsed.data;
  const window = studentReportPeriod(period, anchor);
  if (!window) return res.status(400).json({ error: "Kỳ báo cáo không hợp lệ." });
  if (action === "publish" && !fields.comment && !fields.nextSteps) {
    return res.status(400).json({ error: "Hãy điền nhận xét hoặc mục tiêu trước khi chia sẻ." });
  }
  const student = await prisma.user.findFirst({ where: { id: studentId, role: "student" }, select: { id: true } });
  if (!student) return res.status(404).json({ error: "Không tìm thấy học sinh." });

  const key = { studentId, period, periodKey: window.key };
  const updatedById = req.user!.userId;
  const draft = JSON.stringify(fields);
  const conflict = () => res.status(409).json({ error: "Phiếu đã thay đổi. Tải bản lưu mới nhất để tiếp tục." });
  const publication = action === "publish" ? { published: draft, publishedAt: new Date(), publishedById: updatedById }
    : action === "hide" ? { published: null, publishedAt: null, publishedById: null } : {};
  if (!revision) {
    if (action === "hide") return conflict();
    try {
      await prisma.studentReportFeedback.create({ data: { ...key, draft, updatedById, ...publication } });
    } catch (error) {
      if (typeof error === "object" && error !== null && "code" in error && error.code === "P2002") return conflict();
      throw error;
    }
  } else {
    const result = await prisma.studentReportFeedback.updateMany({
      where: { ...key, revision },
      data: { ...(action !== "hide" ? { draft } : {}), updatedById, ...publication, revision: { increment: 1 } },
    });
    if (!result.count) return conflict();
  }
  return res.json({ ok: true });
}));

export default router;
