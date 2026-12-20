import { Router, type Request, type Response } from "express";
import { z } from "zod";
import { authenticate } from "../middleware/auth";
import { requireRole } from "../middleware/rbac";
import prisma from "../utils/prisma";
import { param } from "../utils/routeHelpers";
import { vnDayKey } from "../utils/vnTime";
import { SKILL_SEEDS } from "../utils/skillGraph";
import {
  analyzeStudentProfile,
  getStudentDossier,
  getTeacherSupervisionOverview,
} from "../services/studentIntelligence";
import {
  addTeacherDailyStudyItem,
  deleteTeacherDailyStudyItem,
  generateDailyStudyPlanForStudent,
  sanitizeActionUrl,
  searchAssignableCatalog,
  setDailyPlanTeacherNote,
  updateTeacherDailyStudyItem,
} from "../services/dailyStudyPlan";
import {
  reviewAuthorshipAudit,
  runDeepForensicAnalysis,
  scanStudentAuthorshipHistory,
} from "../services/codeAuthorship";
import { isDecisionAiAvailable } from "../services/jevDecisionClient";

const router = Router();
const VALID_SKILL_IDS = new Set(SKILL_SEEDS.map((s) => s.skillId));

router.use(authenticate, requireRole("admin", "teacher", "teaching_assistant"));

const profilePatchSchema = z.object({
  targetTrack: z
    .enum(["auto", "cpp_basic", "python_basic", "cp_foundation", "hsg_city", "hsg_national", "review"])
    .optional(),
  dailyMinutesBudget: z.number().int().min(10).max(120).optional(),
  focusSkillIds: z.array(z.string().max(80)).max(12).optional(),
  coachingTone: z.enum(["encouraging", "direct", "socratic", "challenge"]).optional(),
  teacherDirective: z.string().max(500).nullable().optional(),
  autoDailyPlanEnabled: z.boolean().optional(),
});

const itemCreateSchema = z.object({
  day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  category: z.enum(["warmup", "video", "lesson", "practice", "style_drill", "quiz", "project", "review", "custom"]),
  title: z.string().trim().min(1).max(160),
  reason: z.string().max(300).optional(),
  coachingTip: z.string().max(260).optional(),
  actionUrl: z.string().max(300).nullable().optional(),
  estimatedMinutes: z.number().int().min(2).max(120).optional(),
  problemId: z.string().max(100).nullable().optional(),
  lessonId: z.string().max(100).nullable().optional(),
  quizId: z.string().max(100).nullable().optional(),
  videoKey: z.string().max(160).nullable().optional(),
  projectId: z.string().max(100).nullable().optional(),
  projectStageId: z.string().max(100).nullable().optional(),
  sessionLessonId: z.string().max(100).nullable().optional(),
  skillId: z.string().max(80).nullable().optional(),
  difficulty: z.string().max(30).nullable().optional(),
  pinnedByTeacher: z.boolean().optional(),
});

const itemPatchSchema = z.object({
  title: z.string().trim().min(1).max(160).optional(),
  reason: z.string().max(300).nullable().optional(),
  coachingTip: z.string().max(260).nullable().optional(),
  estimatedMinutes: z.number().int().min(2).max(120).optional(),
  pinnedByTeacher: z.boolean().optional(),
  status: z.enum(["pending", "completed", "skipped"]).optional(),
  position: z.number().int().min(0).max(50).optional(),
});

const noteBodySchema = z.object({
  day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  note: z.string().max(600),
});

const coachingNoteSchema = z.object({
  type: z.enum(["encouragement", "intervention", "plan_override", "observation"]).default("encouragement"),
  message: z.string().trim().min(1).max(600),
  visibleToStudent: z.boolean().default(true),
  planDay: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

async function assertStudentExists(studentId: string) {
  return prisma.user.findFirst({
    where: { id: studentId, role: "student" },
    select: { id: true, fullName: true, nickname: true },
  });
}

async function notifyStudent(studentId: string, title: string, message: string, relatedEntityId?: string) {
  await prisma.notification
    .create({
      data: {
        userId: studentId,
        type: "study_plan",
        title,
        message: message.slice(0, 260),
        relatedEntityType: "study_plan",
        relatedEntityId: relatedEntityId || null,
      },
    })
    .catch(() => {});
}

// ── GET /api/supervision/overview ──
router.get("/overview", async (req: Request, res: Response) => {
  try {
    const sortByRaw = typeof req.query.sortBy === "string" ? req.query.sortBy : "risk";
    const allowedSort = ["risk", "mastery_asc", "mastery_desc", "plan", "name", "inactive", "authenticity_asc"];
    const sortBy = (allowedSort.includes(sortByRaw) ? sortByRaw : "risk") as any;

    const data = await getTeacherSupervisionOverview({
      courseId: typeof req.query.courseId === "string" && req.query.courseId ? req.query.courseId : undefined,
      classGroupId: typeof req.query.classGroupId === "string" && req.query.classGroupId ? req.query.classGroupId : undefined,
      riskLevel: typeof req.query.riskLevel === "string" && req.query.riskLevel ? req.query.riskLevel : undefined,
      search: typeof req.query.search === "string" ? req.query.search : undefined,
      sortBy,
    });
    res.set("Cache-Control", "private, no-store");
    res.json(data);
  } catch (err) {
    console.error("[supervision] overview error:", err);
    res.status(500).json({ error: "Không tải được trang giám sát học sinh." });
  }
});

// ── GET /api/supervision/catalog ──
router.get("/catalog", async (req: Request, res: Response) => {
  try {
    const q = typeof req.query.q === "string" ? req.query.q : "";
    const type = typeof req.query.type === "string" ? req.query.type : "all";
    const items = await searchAssignableCatalog(q, type);
    res.json({ items });
  } catch (err) {
    console.error("[supervision] catalog error:", err);
    res.status(500).json({ error: "Không tải được danh mục nhiệm vụ." });
  }
});

// ── POST /api/supervision/batch-generate-plans ──
router.post("/batch-generate-plans", async (req: Request, res: Response) => {
  try {
    const parsed = z
      .object({
        courseId: z.string().optional(),
        classGroupId: z.string().optional(),
        forceRegenerate: z.boolean().optional(),
        useAi: z.boolean().optional(),
      })
      .safeParse(req.body || {});
    if (!parsed.success) {
      res.status(400).json({ error: "Tham số không hợp lệ." });
      return;
    }

    const exclusions = await prisma.studentRosterExclusion.findMany({ select: { studentId: true } });
    const excludedIds = new Set(exclusions.map((e) => e.studentId));
    let allowedIds: Set<string> | null = null;
    if (parsed.data.courseId) {
      const m = await prisma.courseMember.findMany({
        where: { courseId: parsed.data.courseId, status: "active" },
        select: { userId: true },
      });
      allowedIds = new Set(m.map((x) => x.userId));
    }
    if (parsed.data.classGroupId) {
      const m = await prisma.classGroupMember.findMany({
        where: { classGroupId: parsed.data.classGroupId, status: "active" },
        select: { userId: true },
      });
      const gs = new Set(m.map((x) => x.userId));
      allowedIds = allowedIds ? new Set([...allowedIds].filter((id) => gs.has(id))) : gs;
    }

    const students = await prisma.user.findMany({
      where: {
        role: "student",
        status: "active",
        ...(allowedIds ? { id: { in: [...allowedIds] } } : {}),
      },
      select: { id: true },
    });
    const targets = students.filter((s) => !excludedIds.has(s.id));

    let generated = 0;
    let failed = 0;
    const BATCH = 4;
    for (let i = 0; i < targets.length; i += BATCH) {
      await Promise.all(
        targets.slice(i, i + BATCH).map(async (st) => {
          try {
            await generateDailyStudyPlanForStudent(st.id, {
              forceRegenerate: Boolean(parsed.data.forceRegenerate),
              useAi: parsed.data.useAi !== false,
              assignedById: req.user!.userId,
            });
            generated += 1;
          } catch (err) {
            failed += 1;
            console.error("[supervision] batch plan failed:", st.id, err);
          }
        }),
      );
    }

    res.json({ generated, failed, total: targets.length, day: vnDayKey() });
  } catch (err) {
    console.error("[supervision] batch-generate error:", err);
    res.status(500).json({ error: "Không tạo được lộ trình hàng loạt." });
  }
});

// ── POST /api/supervision/batch-scan-authorship ──
router.post("/batch-scan-authorship", async (req: Request, res: Response) => {
  try {
    const parsed = z
      .object({
        courseId: z.string().optional(),
        classGroupId: z.string().optional(),
        limit: z.number().int().min(10).max(50).optional(),
      })
      .safeParse(req.body || {});
    if (!parsed.success) {
      res.status(400).json({ error: "Tham số không hợp lệ." });
      return;
    }

    const limit = parsed.data.limit ?? 30;
    const exclusions = await prisma.studentRosterExclusion.findMany({ select: { studentId: true } });
    const excludedIds = new Set(exclusions.map((e) => e.studentId));
    let allowedIds: Set<string> | null = null;
    if (parsed.data.courseId) {
      const m = await prisma.courseMember.findMany({
        where: { courseId: parsed.data.courseId, status: "active" },
        select: { userId: true },
      });
      allowedIds = new Set(m.map((x) => x.userId));
    }
    if (parsed.data.classGroupId) {
      const m = await prisma.classGroupMember.findMany({
        where: { classGroupId: parsed.data.classGroupId, status: "active" },
        select: { userId: true },
      });
      const gs = new Set(m.map((x) => x.userId));
      allowedIds = allowedIds ? new Set([...allowedIds].filter((id) => gs.has(id))) : gs;
    }

    const students = await prisma.user.findMany({
      where: {
        role: "student",
        status: "active",
        ...(allowedIds ? { id: { in: [...allowedIds] } } : {}),
      },
      select: { id: true },
    });
    const targets = students.filter((s) => !excludedIds.has(s.id));
    const jevAvailable = await isDecisionAiAvailable();

    let scanned = 0;
    let failed = 0;
    let flaggedTotal = 0;
    const BATCH = 2;
    for (let i = 0; i < targets.length; i += BATCH) {
      await Promise.all(
        targets.slice(i, i + BATCH).map(async (st) => {
          try {
            const prof = await analyzeStudentProfile(st.id, {
              forceLlm: false,
              trigger: "teacher_batch_jev_scan",
              authorshipLimit: limit,
            });
            scanned += 1;
            flaggedTotal += prof.profile?.flaggedSubmissionCount ?? 0;
          } catch (err) {
            failed += 1;
            console.error("[supervision] batch authorship scan failed:", st.id, err);
          }
        }),
      );
    }

    res.json({ scanned, failed, total: targets.length, flaggedTotal, jevAvailable });
  } catch (err) {
    console.error("[supervision] batch-scan-authorship error:", err);
    res.status(500).json({ error: "Không thể quét AI/Copy hàng loạt." });
  }
});

// ── GET /api/supervision/students/:studentId/dossier ──
router.get("/students/:studentId/dossier", async (req: Request, res: Response) => {
  try {
    const studentId = param(req, "studentId");
    const student = await assertStudentExists(studentId);
    if (!student) {
      res.status(404).json({ error: "Không tìm thấy học sinh." });
      return;
    }
    const dossier = await getStudentDossier(studentId);
    res.set("Cache-Control", "private, no-store");
    res.json(dossier);
  } catch (err) {
    console.error("[supervision] dossier error:", err);
    res.status(500).json({ error: "Không tải được hồ sơ AI của học sinh." });
  }
});

// ── POST /api/supervision/students/:studentId/analyze ──
router.post("/students/:studentId/analyze", async (req: Request, res: Response) => {
  try {
    const studentId = param(req, "studentId");
    const student = await assertStudentExists(studentId);
    if (!student) {
      res.status(404).json({ error: "Không tìm thấy học sinh." });
      return;
    }
    const forceLlm = req.body?.forceLlm !== false;
    await analyzeStudentProfile(studentId, { forceLlm, trigger: "teacher_manual" });
    const dossier = await getStudentDossier(studentId);
    res.json(dossier);
  } catch (err) {
    console.error("[supervision] analyze error:", err);
    res.status(500).json({ error: "Không phân tích được hồ sơ học sinh." });
  }
});

// ── PATCH /api/supervision/students/:studentId/profile ──
router.patch("/students/:studentId/profile", async (req: Request, res: Response) => {
  try {
    const studentId = param(req, "studentId");
    const student = await assertStudentExists(studentId);
    if (!student) {
      res.status(404).json({ error: "Không tìm thấy học sinh." });
      return;
    }
    const parsed = profilePatchSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Dữ liệu mục tiêu không hợp lệ." });
      return;
    }
    const d = parsed.data;
    const cleanFocus = d.focusSkillIds
      ? [...new Set(d.focusSkillIds.filter((id) => VALID_SKILL_IDS.has(id)))]
      : undefined;

    await prisma.studentLearningProfile.upsert({
      where: { userId: studentId },
      update: {
        ...(d.targetTrack !== undefined ? { targetTrack: d.targetTrack } : {}),
        ...(d.dailyMinutesBudget !== undefined ? { dailyMinutesBudget: d.dailyMinutesBudget } : {}),
        ...(cleanFocus !== undefined ? { focusSkillIdsJson: JSON.stringify(cleanFocus) } : {}),
        ...(d.coachingTone !== undefined ? { coachingTone: d.coachingTone } : {}),
        ...(d.teacherDirective !== undefined ? { teacherDirective: d.teacherDirective?.trim() || null } : {}),
        ...(d.autoDailyPlanEnabled !== undefined ? { autoDailyPlanEnabled: d.autoDailyPlanEnabled } : {}),
      },
      create: {
        userId: studentId,
        targetTrack: d.targetTrack ?? "auto",
        dailyMinutesBudget: d.dailyMinutesBudget ?? 35,
        focusSkillIdsJson: JSON.stringify(cleanFocus ?? []),
        coachingTone: d.coachingTone ?? "encouraging",
        teacherDirective: d.teacherDirective?.trim() || null,
        autoDailyPlanEnabled: d.autoDailyPlanEnabled ?? true,
      },
    });

    const dossier = await getStudentDossier(studentId);
    res.json(dossier);
  } catch (err) {
    console.error("[supervision] profile patch error:", err);
    res.status(500).json({ error: "Không lưu được cài đặt cá nhân hóa." });
  }
});

// ── POST /api/supervision/students/:studentId/daily-plan/generate ──
router.post("/students/:studentId/daily-plan/generate", async (req: Request, res: Response) => {
  try {
    const studentId = param(req, "studentId");
    const student = await assertStudentExists(studentId);
    if (!student) {
      res.status(404).json({ error: "Không tìm thấy học sinh." });
      return;
    }
    const day = typeof req.body?.day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(req.body.day) ? req.body.day : undefined;
    const plan = await generateDailyStudyPlanForStudent(studentId, {
      day,
      forceRegenerate: req.body?.forceRegenerate !== false,
      useAi: req.body?.useAi !== false,
      assignedById: req.user!.userId,
    });
    res.json({ plan });
  } catch (err) {
    console.error("[supervision] generate plan error:", err);
    res.status(500).json({ error: "Không tạo được lộ trình ngày." });
  }
});

// ── POST /api/supervision/students/:studentId/daily-plan/items ──
router.post("/students/:studentId/daily-plan/items", async (req: Request, res: Response) => {
  try {
    const studentId = param(req, "studentId");
    const student = await assertStudentExists(studentId);
    if (!student) {
      res.status(404).json({ error: "Không tìm thấy học sinh." });
      return;
    }
    const parsed = itemCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Thông tin nhiệm vụ không hợp lệ." });
      return;
    }
    const d = parsed.data;
    if (d.actionUrl && !sanitizeActionUrl(d.actionUrl)) {
      res.status(400).json({ error: "Đường dẫn nội bộ không hợp lệ (phải bắt đầu bằng '/')." });
      return;
    }
    const plan = await addTeacherDailyStudyItem(studentId, req.user!.userId, d);
    await notifyStudent(
      studentId,
      "Giáo viên giao nhiệm vụ mới hôm nay",
      `${d.title} — mở lộ trình học ngày để bắt đầu ngay.`,
      "/dashboard",
    );
    res.status(201).json({ plan });
  } catch (err) {
    console.error("[supervision] add item error:", err);
    res.status(500).json({ error: "Không thêm được nhiệm vụ." });
  }
});

// ── PATCH /api/supervision/students/:studentId/daily-plan/items/:itemId ──
router.patch("/students/:studentId/daily-plan/items/:itemId", async (req: Request, res: Response) => {
  try {
    const studentId = param(req, "studentId");
    const itemId = param(req, "itemId");
    const parsed = itemPatchSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Cập nhật nhiệm vụ không hợp lệ." });
      return;
    }
    const plan = await updateTeacherDailyStudyItem(studentId, itemId, parsed.data);
    if (!plan) {
      res.status(404).json({ error: "Không tìm thấy nhiệm vụ." });
      return;
    }
    res.json({ plan });
  } catch (err) {
    console.error("[supervision] patch item error:", err);
    res.status(500).json({ error: "Không cập nhật được nhiệm vụ." });
  }
});

// ── DELETE /api/supervision/students/:studentId/daily-plan/items/:itemId ──
router.delete("/students/:studentId/daily-plan/items/:itemId", async (req: Request, res: Response) => {
  try {
    const studentId = param(req, "studentId");
    const itemId = param(req, "itemId");
    const plan = await deleteTeacherDailyStudyItem(studentId, itemId);
    if (!plan) {
      res.status(404).json({ error: "Không tìm thấy nhiệm vụ." });
      return;
    }
    res.json({ plan });
  } catch (err) {
    console.error("[supervision] delete item error:", err);
    res.status(500).json({ error: "Không xóa được nhiệm vụ." });
  }
});

// ── PUT /api/supervision/students/:studentId/daily-plan/note ──
router.put("/students/:studentId/daily-plan/note", async (req: Request, res: Response) => {
  try {
    const studentId = param(req, "studentId");
    const student = await assertStudentExists(studentId);
    if (!student) {
      res.status(404).json({ error: "Không tìm thấy học sinh." });
      return;
    }
    const parsed = noteBodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Lời nhắn không hợp lệ." });
      return;
    }
    const day = parsed.data.day || vnDayKey();
    const plan = await setDailyPlanTeacherNote(studentId, req.user!.userId, day, parsed.data.note);
    if (parsed.data.note.trim()) {
      await notifyStudent(studentId, "Lời nhắn từ giáo viên cho lộ trình hôm nay", parsed.data.note.trim(), "/dashboard");
    }
    res.json({ plan });
  } catch (err) {
    console.error("[supervision] plan note error:", err);
    res.status(500).json({ error: "Không lưu được lời nhắn." });
  }
});

// ── POST /api/supervision/students/:studentId/notes ──
router.post("/students/:studentId/notes", async (req: Request, res: Response) => {
  try {
    const studentId = param(req, "studentId");
    const student = await assertStudentExists(studentId);
    if (!student) {
      res.status(404).json({ error: "Không tìm thấy học sinh." });
      return;
    }
    const parsed = coachingNoteSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Ghi chú không hợp lệ." });
      return;
    }
    const note = await prisma.studentCoachingNote.create({
      data: {
        studentId,
        authorId: req.user!.userId,
        type: parsed.data.type,
        message: parsed.data.message,
        visibleToStudent: parsed.data.visibleToStudent,
        planDay: parsed.data.planDay ?? vnDayKey(),
      },
      include: { author: { select: { id: true, fullName: true, nickname: true, role: true } } },
    });
    if (parsed.data.visibleToStudent) {
      await notifyStudent(studentId, "Ghi chú mới từ giáo viên", parsed.data.message, "/dashboard");
    }
    res.status(201).json({ note });
  } catch (err) {
    console.error("[supervision] create coaching note error:", err);
    res.status(500).json({ error: "Không lưu được ghi chú kèm cặp." });
  }
});

// ── DELETE /api/supervision/students/:studentId/notes/:noteId ──
router.delete("/students/:studentId/notes/:noteId", async (req: Request, res: Response) => {
  try {
    const studentId = param(req, "studentId");
    const noteId = param(req, "noteId");
    const existing = await prisma.studentCoachingNote.findFirst({
      where: { id: noteId, studentId },
    });
    if (!existing) {
      res.status(404).json({ error: "Không tìm thấy ghi chú." });
      return;
    }
    await prisma.studentCoachingNote.delete({ where: { id: noteId } });
    res.json({ deleted: true });
  } catch (err) {
    console.error("[supervision] delete coaching note error:", err);
    res.status(500).json({ error: "Không xóa được ghi chú." });
  }
});

// ── POST /api/supervision/students/:studentId/authorship/scan ──
router.post("/students/:studentId/authorship/scan", async (req: Request, res: Response) => {
  try {
    const studentId = param(req, "studentId");
    const student = await assertStudentExists(studentId);
    if (!student) {
      res.status(404).json({ error: "Không tìm thấy học sinh." });
      return;
    }
    await scanStudentAuthorshipHistory(studentId, 30);
    await analyzeStudentProfile(studentId, { forceLlm: false, trigger: "authorship_scan" });
    const dossier = await getStudentDossier(studentId);
    res.json(dossier);
  } catch (err) {
    console.error("[supervision] authorship scan error:", err);
    res.status(500).json({ error: "Không thể quét độ tin cậy bài nộp." });
  }
});

// ── POST /api/supervision/authorship/:auditId/forensic ──
router.post("/authorship/:auditId/forensic", async (req: Request, res: Response) => {
  try {
    const auditId = param(req, "auditId");
    const result = await runDeepForensicAnalysis(auditId);
    if (!result) {
      res.status(404).json({ error: "Không tìm thấy bản kiểm tra bài nộp." });
      return;
    }
    res.json(result);
  } catch (err) {
    console.error("[supervision] authorship forensic error:", err);
    res.status(500).json({ error: "Không thể phân tích chuyên sâu bài nộp." });
  }
});

// ── PATCH /api/supervision/authorship/:auditId/review ──
router.patch("/authorship/:auditId/review", async (req: Request, res: Response) => {
  try {
    const auditId = param(req, "auditId");
    const parsed = z
      .object({
        decision: z.enum(["confirmed_cheating", "confirmed_authentic", "dismissed"]),
        teacherNote: z.string().max(400).optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Quyết định kiểm tra không hợp lệ." });
      return;
    }
    const result = await reviewAuthorshipAudit(
      auditId,
      req.user!.userId,
      parsed.data.decision,
      parsed.data.teacherNote,
    );
    if (!result) {
      res.status(404).json({ error: "Không tìm thấy bản kiểm tra bài nộp." });
      return;
    }
    res.json(result);
  } catch (err) {
    console.error("[supervision] authorship review error:", err);
    res.status(500).json({ error: "Không lưu được quyết định kiểm tra." });
  }
});

export default router;
