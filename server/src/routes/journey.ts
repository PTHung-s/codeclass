import { Router, type Request, type Response } from "express";
import { authenticate } from "../middleware/auth";
import { requireRole } from "../middleware/rbac";
import {
  getStudentJourney,
  getTeacherJourneyOverview,
  normalizeJourneyPeriod,
} from "../services/journeyService";

const router = Router();
const STAFF_ROLES = ["admin", "teacher", "teaching_assistant"] as const;

function isStaff(role: string): boolean {
  return (STAFF_ROLES as readonly string[]).includes(role);
}

router.get("/me", authenticate, async (req: Request, res: Response) => {
  try {
    const period = normalizeJourneyPeriod(typeof req.query.period === "string" ? req.query.period : null);
    const data = await getStudentJourney(req.user!.userId, period);
    if (!data) {
      res.status(404).json({ error: "Không tìm thấy hồ sơ hành trình." });
      return;
    }
    res.set("Cache-Control", "private, no-store");
    res.json(data);
  } catch (err) {
    console.error("[journey] /me error:", err);
    res.status(500).json({ error: "Không tải được hành trình học tập." });
  }
});

router.get("/student/:studentId", authenticate, async (req: Request, res: Response) => {
  try {
    const studentId = String(req.params.studentId || "").trim();
    if (!studentId) {
      res.status(400).json({ error: "Thiếu mã học sinh." });
      return;
    }
    if (!isStaff(req.user!.role) && req.user!.userId !== studentId) {
      res.status(403).json({ error: "Không có quyền xem hành trình của học sinh khác." });
      return;
    }
    const period = normalizeJourneyPeriod(typeof req.query.period === "string" ? req.query.period : null);
    const data = await getStudentJourney(studentId, period);
    if (!data) {
      res.status(404).json({ error: "Không tìm thấy học sinh." });
      return;
    }
    res.set("Cache-Control", "private, no-store");
    res.json(data);
  } catch (err) {
    console.error("[journey] /student error:", err);
    res.status(500).json({ error: "Không tải được hành trình học sinh." });
  }
});

router.get(
  "/teacher/overview",
  authenticate,
  requireRole(...STAFF_ROLES),
  async (req: Request, res: Response) => {
    try {
      const period = normalizeJourneyPeriod(typeof req.query.period === "string" ? req.query.period : null);
      const classGroupId =
        typeof req.query.classGroupId === "string" && req.query.classGroupId.trim()
          ? req.query.classGroupId.trim()
          : undefined;
      const courseId =
        typeof req.query.courseId === "string" && req.query.courseId.trim()
          ? req.query.courseId.trim()
          : undefined;

      const data = await getTeacherJourneyOverview({ period, classGroupId, courseId });
      res.set("Cache-Control", "private, no-store");
      res.json(data);
    } catch (err) {
      console.error("[journey] /teacher/overview error:", err);
      res.status(500).json({ error: "Không tải được thống kê tổng quan lớp." });
    }
  },
);

export default router;
