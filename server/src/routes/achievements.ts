import { Router, Request, Response } from "express";
import { authenticate } from "../middleware/auth";
import { requireRole } from "../middleware/rbac";
import {
  buildClimbingTree,
  getStudentRankSummary,
  promoteStudentVerifiedTier,
  updateStudentPins,
} from "../services/achievementsService";
import { checkBadges } from "../utils/badgeEngine";

const router = Router();
const STAFF = ["admin", "teacher", "teaching_assistant"] as const;

router.get("/tree", authenticate, async (req: Request, res: Response) => {
  try {
    const data = await buildClimbingTree(req.user!.userId, req.user!.role);
    res.json(data);
  } catch (err) {
    console.error("[achievements] tree error:", err);
    res.status(500).json({ error: "Không tải được cây thành tích." });
  }
});

router.get("/student/:studentId", authenticate, async (req: Request, res: Response) => {
  try {
    const studentId = String(req.params.studentId || "");
    const { userId, role } = req.user!;
    const isStaff = (STAFF as readonly string[]).includes(role);
    if (!isStaff && userId !== studentId) {
      res.status(403).json({ error: "Không có quyền xem hồ sơ này." });
      return;
    }
    const summary = await getStudentRankSummary(studentId);
    if (!summary) {
      res.status(404).json({ error: "Không tìm thấy học sinh." });
      return;
    }
    res.json(summary);
  } catch (err) {
    console.error("[achievements] student summary error:", err);
    res.status(500).json({ error: "Không tải được bậc năng lực." });
  }
});

router.patch("/pins", authenticate, async (req: Request, res: Response) => {
  try {
    const { pinnedBadges, pinnedTitle } = req.body || {};
    const updated = await updateStudentPins({
      userId: req.user!.userId,
      pinnedBadges: Array.isArray(pinnedBadges) ? pinnedBadges : undefined,
      pinnedTitle: typeof pinnedTitle === "string" ? pinnedTitle : undefined,
    });
    res.json(updated);
  } catch (err: any) {
    const msg = err?.message || "Không cập nhật được huy hiệu ghim.";
    const status = /chưa mở khóa|không hợp lệ/i.test(msg) ? 400 : 500;
    if (status === 500) console.error("[achievements] pins error:", err);
    res.status(status).json({ error: msg });
  }
});

router.post("/recheck-badges", authenticate, async (req: Request, res: Response) => {
  try {
    await checkBadges(req.user!.userId);
    res.json({ ok: true });
  } catch (err) {
    console.error("[achievements] recheck error:", err);
    res.status(500).json({ error: "Không kiểm tra lại được huy hiệu." });
  }
});

router.post("/verify", authenticate, requireRole(...STAFF), async (req: Request, res: Response) => {
  try {
    const studentId = typeof req.body?.studentId === "string" ? req.body.studentId : "";
    const targetTier = Number(req.body?.targetTier);
    const note = typeof req.body?.note === "string" ? req.body.note : "";
    if (!studentId || !Number.isFinite(targetTier)) {
      res.status(400).json({ error: "Thiếu studentId hoặc targetTier hợp lệ." });
      return;
    }
    const result = await promoteStudentVerifiedTier({
      studentId,
      targetTier,
      note,
      allowDowngrade: true,
    });
    res.json(result);
  } catch (err: any) {
    const msg = err?.message || "Không cập nhật được xác thực bậc.";
    const status = /không tìm thấy|phải là/i.test(msg) ? 400 : 500;
    if (status === 500) console.error("[achievements] verify error:", err);
    res.status(status).json({ error: msg });
  }
});

export default router;
