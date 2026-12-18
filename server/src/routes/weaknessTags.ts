import { Router, Request, Response } from "express";
import { authenticate } from "../middleware/auth";
import { requireRole } from "../middleware/rbac";
import { param } from "../utils/routeHelpers";
import prisma from "../utils/prisma";
import { analyzeWeaknesses, applyWeaknessAnalysis, runDailyWeaknessAnalysis } from "../services/weaknessAnalysis";

const router = Router();

const isStaff = (role?: string) => role === "admin" || role === "teacher" || role === "teaching_assistant";
const lastAnalyzeByStudent = new Map<string, number>();
const ANALYZE_STUDENT_COOLDOWN_MS = 120_000;
const ANALYZE_STAFF_COOLDOWN_MS = 15_000;

function canAnalyze(studentId: string, staff: boolean): { ok: true } | { ok: false; retryAfterSec: number } {
  const now = Date.now();
  const cooldown = staff ? ANALYZE_STAFF_COOLDOWN_MS : ANALYZE_STUDENT_COOLDOWN_MS;
  const prev = lastAnalyzeByStudent.get(studentId) ?? 0;
  if (now - prev < cooldown) {
    return { ok: false, retryAfterSec: Math.ceil((cooldown - (now - prev)) / 1000) };
  }
  if (lastAnalyzeByStudent.size > 500) {
    for (const [k, ts] of lastAnalyzeByStudent) {
      if (now - ts > ANALYZE_STUDENT_COOLDOWN_MS) lastAnalyzeByStudent.delete(k);
    }
  }
  lastAnalyzeByStudent.set(studentId, now);
  return { ok: true };
}

// ── Get tags for a student (teacher/self) ──
router.get("/students/:userId/weakness-tags", authenticate, async (req: Request, res: Response) => {
  try {
    const studentId = param(req, "userId");
    if (studentId !== req.user!.userId && !isStaff(req.user!.role)) {
      res.status(403).json({ error: "Access denied" });
      return;
    }
    const tags = await prisma.studentWeaknessTag.findMany({
      where: { userId: studentId },
      orderBy: [{ status: "asc" }, { severity: "desc" }],
    });
    res.json(tags);
  } catch (err: any) {
    res.status(500).json({ error: err.message || "Failed to load weakness tags" });
  }
});

// ── Run analysis for one student (teacher/self, rate-limited) ──
router.post("/students/:userId/weakness-tags/analyze", authenticate, async (req: Request, res: Response) => {
  const studentId = param(req, "userId");
  const staff = isStaff(req.user!.role);
  if (studentId !== req.user!.userId && !staff) {
    res.status(403).json({ error: "Access denied" });
    return;
  }
  const prevTs = lastAnalyzeByStudent.get(studentId);
  const gate = canAnalyze(studentId, staff);
  if (!gate.ok) {
    res.status(429).json({ error: `Vui lòng đợi ${gate.retryAfterSec} giây trước khi phân tích lại.`, retryAfterSec: gate.retryAfterSec });
    return;
  }
  try {
    const result = await analyzeWeaknesses(studentId);
    await applyWeaknessAnalysis(studentId, result);
    const tags = await prisma.studentWeaknessTag.findMany({
      where: { userId: studentId },
      orderBy: [{ status: "asc" }, { severity: "desc" }],
    });
    res.json({ ...result, tags });
  } catch (err: any) {
    if (prevTs === undefined) lastAnalyzeByStudent.delete(studentId);
    else lastAnalyzeByStudent.set(studentId, prevTs);
    res.status(500).json({ error: err.message || "Analysis failed" });
  }
});

// ── Get analysis status (teacher can see which AI is running for whom) ──
router.get("/admin/weakness-analysis/status", authenticate, requireRole("admin", "teacher"), async (_req: Request, res: Response) => {
  try {
    const { getAnalysisStatus } = await import("../services/weaknessAnalysis");
    const status = await getAnalysisStatus();
    res.json(status);
  } catch (err: any) {
    res.status(500).json({ error: err.message || "Failed to load status" });
  }
});

// ── Daily cron: analyze all active students ──
router.post("/admin/weakness-analysis/run-daily", authenticate, requireRole("admin", "teacher"), async (_req: Request, res: Response) => {
  try {
    const result = await runDailyWeaknessAnalysis();
    res.json(result);
  } catch (err: any) {
    res.status(500).json({ error: err.message || "Daily analysis failed" });
  }
});

// ── Manual tag management ──
router.post("/students/:userId/weakness-tags", authenticate, requireRole("admin", "teacher"), async (req: Request, res: Response) => {
  try {
    const studentId = param(req, "userId");
    const { tag, status, severity } = req.body;
    if (!tag || !tag.trim()) {
      res.status(400).json({ error: "Tag is required" });
      return;
    }
    const normalized = tag.trim().toLowerCase();
    await prisma.studentWeaknessTag.upsert({
      where: { userId_tag: { userId: studentId, tag: normalized } },
      create: { userId: studentId, tag: normalized, status: status || "active", severity: severity || 1, source: "manual" },
      update: { status: status || undefined, severity: severity || undefined },
    });
    const tags = await prisma.studentWeaknessTag.findMany({
      where: { userId: studentId },
      orderBy: [{ status: "asc" }, { severity: "desc" }],
    });
    res.json(tags);
  } catch (err: any) {
    res.status(500).json({ error: err.message || "Failed to update tag" });
  }
});

router.delete("/students/:userId/weakness-tags/:tagId", authenticate, requireRole("admin", "teacher"), async (req: Request, res: Response) => {
  try {
    const deleted = await prisma.studentWeaknessTag.deleteMany({
      where: { id: param(req, "tagId"), userId: param(req, "userId") },
    });
    if (deleted.count === 0) {
      res.status(404).json({ error: "Tag not found" });
      return;
    }
    res.json({ ok: true });
  } catch (err: any) {
    res.status(500).json({ error: err.message || "Failed to delete tag" });
  }
});

export default router;
