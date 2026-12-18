import { Router, Request, Response } from "express";
import { authenticate } from "../middleware/auth";
import { requireRole } from "../middleware/rbac";
import prisma from "../utils/prisma";
import { param, query } from "../utils/routeHelpers";

const router = Router();

// Get hints for a problem
// Students pay 1 hintCredit per new hint revealed (tracked via HintReveal).
// Teachers/admins get all hints for free.
router.get("/problems/:problemId/hints", authenticate, async (req: Request, res: Response) => {
  try {
    const problemId = param(req, "problemId");
    const index = query(req, "index");
    const { userId, role } = req.user!;
    const isStaff = ["admin", "teacher", "teaching_assistant"].includes(role);

    const problem = await prisma.problem.findUnique({ where: { id: problemId } });
    if (!problem) {
      res.status(404).json({ error: "Problem not found" });
      return;
    }

    if (index !== undefined) {
      // Specific hint by 0-based position in ascending orderIndex (works for both 0-based and 1-based/sparse rows)
      const parsedIdx = Number.parseInt(index, 10);
      if (!Number.isFinite(parsedIdx) || parsedIdx < 0) {
        res.status(400).json({ error: "Invalid hint index" });
        return;
      }
      const ordered = await prisma.hint.findMany({
        where: { problemId },
        orderBy: [{ orderIndex: "asc" }, { id: "asc" }],
      });
      const hint = ordered[parsedIdx] ?? null;
      if (!hint) {
        res.json([]);
        return;
      }

      if (isStaff) {
        res.json([hint]);
        return;
      }

      // Student: check if already revealed
      const revealed = await prisma.hintReveal.findUnique({
        where: { userId_hintId: { userId, hintId: hint.id } },
      });
      if (revealed) {
        res.json([hint]);
        return;
      }

      // Not revealed: atomically spend 1 hintCredit & record reveal
      const outcome = await prisma.$transaction(async (tx) => {
        const dup = await tx.hintReveal.findUnique({ where: { userId_hintId: { userId, hintId: hint.id } } });
        if (dup) {
          const u = await tx.user.findUnique({ where: { id: userId }, select: { hintCredits: true } });
          return { ok: true as const, credits: u?.hintCredits ?? 0 };
        }
        const dec = await tx.user.updateMany({
          where: { id: userId, hintCredits: { gt: 0 } },
          data: { hintCredits: { decrement: 1 } },
        });
        if (dec.count === 0) {
          const u = await tx.user.findUnique({ where: { id: userId }, select: { hintCredits: true } });
          return { ok: false as const, credits: u?.hintCredits ?? 0 };
        }
        try {
          await tx.hintReveal.create({ data: { userId, problemId, hintId: hint.id } });
        } catch (createErr: any) {
          if (createErr?.code === "P2002") {
            // Concurrent reveal succeeded first — refund this decrement
            await tx.user.update({ where: { id: userId }, data: { hintCredits: { increment: 1 } } });
          } else {
            throw createErr;
          }
        }
        const u = await tx.user.findUnique({ where: { id: userId }, select: { hintCredits: true } });
        return { ok: true as const, credits: u?.hintCredits ?? 0 };
      });
      if (!outcome.ok) {
        res.status(402).json({ error: "Không đủ hint credits. Hãy đổi thêm gợi ý từ cửa hàng!", credits: outcome.credits });
        return;
      }
      res.setHeader("Access-Control-Expose-Headers", "X-Hint-Credits, X-Total-Hints");
      res.setHeader("X-Hint-Credits", String(outcome.credits));
      res.json([hint]);
      return;
    }

    const withMeta = query(req, "meta") === "1";
    // No index: return all hints for staff, or only revealed hints for students
    if (isStaff) {
      const hints = await prisma.hint.findMany({
        where: { problemId },
        orderBy: { orderIndex: "asc" },
      });
      res.setHeader("X-Total-Hints", String(hints.length));
      res.json(withMeta ? { totalCount: hints.length, credits: null, revealed: hints } : hints);
    } else {
      const [reveals, hints, user] = await Promise.all([
        prisma.hintReveal.findMany({ where: { userId, problemId }, select: { hintId: true } }),
        prisma.hint.findMany({ where: { problemId }, orderBy: { orderIndex: "asc" } }),
        prisma.user.findUnique({ where: { id: userId }, select: { hintCredits: true } }),
      ]);
      const revealedIds = new Set(reveals.map((r) => r.hintId));
      const revealed = hints.filter((h) => revealedIds.has(h.id));
      res.setHeader("X-Total-Hints", String(hints.length));
      res.setHeader("X-Hint-Credits", String(user?.hintCredits ?? 0));
      res.json(withMeta ? { totalCount: hints.length, credits: user?.hintCredits ?? 0, revealed } : revealed);
    }
  } catch {
    res.status(500).json({ error: "Failed to fetch hints" });
  }
});

// Create/update hints (batch)
router.put("/problems/:problemId/hints", authenticate, requireRole("admin", "teacher"), async (req: Request, res: Response) => {
  try {
    const problemId = param(req, "problemId");
    const problem = await prisma.problem.findUnique({ where: { id: problemId } });
    if (!problem) {
      res.status(404).json({ error: "Problem not found" });
      return;
    }

    if (req.user!.role !== "admin" && problem.createdById !== req.user!.userId) {
      res.status(403).json({ error: "Only the creator can manage hints" });
      return;
    }

    const { hints } = req.body; // [{ content: string }]

    await prisma.hint.deleteMany({ where: { problemId } });

    if (hints && Array.isArray(hints) && hints.length > 0) {
      await prisma.hint.createMany({
        data: hints.map((h: { content: string }, i: number) => ({
          problemId,
          orderIndex: i,
          content: h.content,
        })),
      });
    }

    const updated = await prisma.hint.findMany({
      where: { problemId },
      orderBy: { orderIndex: "asc" },
    });
    res.json(updated);
  } catch {
    res.status(500).json({ error: "Failed to update hints" });
  }
});

export default router;
