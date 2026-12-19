import { Router, Request, Response } from "express";
import { authenticate } from "../middleware/auth";
import prisma from "../utils/prisma";
import {
  CHECKLISTS,
  assignFoundationProblems,
  computeStars,
  difficultyRank,
  matchesChecklistItem,
} from "../data/checklist";
import { getProblemMetaMap } from "../utils/problemMeta";
import { getCpPackTitleSet } from "../services/cpRoadmapService";
import { query } from "../utils/routeHelpers";

const router = Router();

function normalizeTitle(title: string): string {
  return title.normalize("NFC").trim().toLowerCase().replace(/\s+/g, " ");
}

async function buildChecklist(studentId: string, scope: "full" | "foundation" = "full") {
  // Select only lightweight metadata — never pull multi-hundred-MB `statement`/`testCases` blobs per request.
  const allProblems = await prisma.problem.findMany({
    where: scope === "foundation" ? { status: "published", difficulty: "easy" } : { status: "published" },
    select: {
      id: true,
      title: true,
      difficulty: true,
      updatedAt: true,
      tags: { select: { tag: true } },
    },
  });

  const [metaMap, submissions] = await Promise.all([
    getProblemMetaMap(allProblems),
    studentId
      ? prisma.problemSubmission.findMany({
          where: { studentId },
          select: { problemId: true, passed: true, note: true },
        })
      : Promise.resolve([]),
  ]);

  const cpTitles = scope === "foundation" ? getCpPackTitleSet() : null;
  const problemsWithTests = allProblems
    .filter((p) => {
      if ((metaMap.get(p.id)?.testCount ?? 0) <= 0) return false;
      if (cpTitles && cpTitles.has(normalizeTitle(p.title))) return false;
      return true;
    })
    .map((p) => ({
      id: p.id,
      title: p.title,
      difficulty: p.difficulty,
      tags: p.tags.map((t) => t.tag),
    }));

  const passedProblems = new Set<string>();
  const attemptedProblems = new Set<string>();
  for (const sub of submissions) {
    attemptedProblems.add(sub.problemId);
    if (sub.passed) {
      passedProblems.add(sub.problemId);
    } else if (sub.note && sub.note.includes("Auto-judge")) {
      const match = sub.note.match(/Auto-judge\s*\((\d+)\/(\d+)\)/);
      if (match && Number(match[2]) > 0 && Number(match[1]) === Number(match[2])) {
        passedProblems.add(sub.problemId);
      }
    }
  }

  const targetGroups =
    scope === "foundation" ? CHECKLISTS.filter((g) => g.title === "Cơ bản") : CHECKLISTS;

  const overallUnique = new Set<string>();
  const overallPassed = new Set<string>();
  const overallAttempted = new Set<string>();

  const groups = targetGroups.map((group) => {
    const foundationBuckets =
      scope === "foundation" ? assignFoundationProblems(problemsWithTests, group.items) : null;

    const groupUnique = new Set<string>();
    const groupPassed = new Set<string>();

    const items = group.items.map((item) => {
      const matched = foundationBuckets
        ? (foundationBuckets.get(item.id) ?? [])
        : problemsWithTests.filter((p) => matchesChecklistItem(p.tags, item));

      const problemList = matched.map((p) => {
        const passed = passedProblems.has(p.id);
        const attempted = !passed && attemptedProblems.has(p.id);
        groupUnique.add(p.id);
        overallUnique.add(p.id);
        if (passed) {
          groupPassed.add(p.id);
          overallPassed.add(p.id);
        } else if (attempted) {
          overallAttempted.add(p.id);
        }
        return {
          id: p.id,
          title: p.title,
          difficulty: p.difficulty,
          passed,
          attempted,
        };
      });

      problemList.sort(
        (a, b) =>
          difficultyRank(a.difficulty) - difficultyRank(b.difficulty) ||
          a.title.localeCompare(b.title, "vi"),
      );

      const linkedTotal = problemList.length;
      const linkedPassed = problemList.filter((p) => p.passed).length;
      return {
        id: item.id,
        label: item.label,
        difficulty: item.difficulty,
        problems: problemList,
        linkedTotal,
        linkedPassed,
      };
    });

    const total = groupUnique.size;
    const completed = groupPassed.size;
    return {
      title: group.title,
      icon: group.icon,
      items,
      stars: computeStars(completed, total),
      completed,
      total,
    };
  });

  return {
    groups,
    summary: {
      totalUnique: overallUnique.size,
      passedUnique: overallPassed.size,
      attemptedUnique: overallAttempted.size,
    },
  };
}

// View checklist (student sees own progress, teacher/admin sees full list without progress)
router.get("/checklist", authenticate, async (req: Request, res: Response) => {
  try {
    const { userId, role } = req.user!;
    const scope = query(req, "scope") === "foundation" ? "foundation" : "full";
    const data = await buildChecklist(role === "student" ? userId : "", scope);
    res.json(data);
  } catch (err) {
    console.error("Checklist error:", err);
    res.status(500).json({ error: "Failed to load checklist" });
  }
});

// Teacher: view any student's checklist
router.get("/teacher/students/:studentId/checklist", authenticate, async (req: Request, res: Response) => {
  try {
    const { role } = req.user!;
    if (role !== "teacher" && role !== "admin" && role !== "teaching_assistant") {
      res.status(403).json({ error: "Access denied" });
      return;
    }
    const studentId = String(req.params.studentId);
    const scope = query(req, "scope") === "foundation" ? "foundation" : "full";
    const student = await prisma.user.findFirst({
      where: { id: studentId, role: "student", status: "active" },
      select: { id: true, fullName: true, nickname: true, email: true },
    });
    if (!student) {
      res.status(404).json({ error: "Student not found" });
      return;
    }
    const data = await buildChecklist(studentId, scope);
    res.json({ student, ...data });
  } catch (err) {
    console.error("Teacher checklist error:", err);
    res.status(500).json({ error: "Failed to load student checklist" });
  }
});

export default router;
