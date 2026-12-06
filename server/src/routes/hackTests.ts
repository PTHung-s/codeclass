import { Router, Request, Response } from "express";
import { authenticate } from "../middleware/auth";
import prisma from "../utils/prisma";
import { judgePythonCode, parseTestCases, runPythonCode } from "../utils/pythonRunner";
import { judgeCppCode, runCppCode } from "../utils/cppRunner";
import { compareOutputs, normalizeCheckerType } from "../utils/judgeChecker";
import { detectLanguage } from "../utils/codeLanguage";
import { param, isStaff } from "../utils/routeHelpers";

const router = Router();

const MAX_HACKTEST_INPUT_LENGTH = 10_000;
const MAX_HACKTEST_OUTPUT_LENGTH = 10_000;
const MAX_IMPACT_CHECK_SUBMISSIONS = 30;

function normalizeOutput(value: string) {
  return value.trim().replace(/\r\n/g, "\n");
}

function normalizeInput(value: string) {
  return value.replace(/\r\n/g, "\n").trimEnd();
}

function isAllPassedNote(note?: string | null) {
  if (!note) return false;
  const match = note.match(/Auto-judge\s*\((\d+)\/(\d+)\)/);
  return Boolean(match && Number(match[2]) > 0 && Number(match[1]) === Number(match[2]));
}

async function hasSolvedProblem(studentId: string, problemId: string) {
  const directPassed = await prisma.problemSubmission.findFirst({
    where: { studentId, problemId, passed: true },
    select: { id: true },
  });
  if (directPassed) return true;

  const assignmentSubmissions = await prisma.submission.findMany({
    where: {
      studentId,
      assignment: { problemId },
      review: { is: { feedback: { contains: "Auto-judge" } } },
    },
    select: { review: { select: { feedback: true } } },
    orderBy: { submittedAt: "desc" },
    take: 20,
  });

  return assignmentSubmissions.some((s) => isAllPassedNote(s.review?.feedback));
}

function validateHackTestPayload(input: unknown, expectedOutput: unknown) {
  if (typeof input !== "string" || typeof expectedOutput !== "string") {
    return "Input và output kỳ vọng là bắt buộc.";
  }

  const normalizedInput = normalizeInput(input);
  const normalizedOutput = normalizeOutput(expectedOutput);

  if (!normalizedInput.trim()) return "Input không được để trống.";
  if (!normalizedOutput) return "Output kỳ vọng không được để trống.";
  if (normalizedInput.length > MAX_HACKTEST_INPUT_LENGTH) return "Input quá dài.";
  if (normalizedOutput.length > MAX_HACKTEST_OUTPUT_LENGTH) return "Output kỳ vọng quá dài.";

  return null;
}

function findDuplicateTest(testCases: { input: string; output: string }[], input: string, output: string) {
  const candidateInput = normalizeInput(input);
  const candidateOutput = normalizeOutput(output);
  return testCases.some((tc) =>
    normalizeInput(tc.input || "") === candidateInput &&
    normalizeOutput(tc.output || "") === candidateOutput
  );
}

function buildJudgeOpts(
  problem: { timeLimitMs?: number | null; memoryLimitMb?: number | null; checkerType?: string | null },
  language: "cpp" | "python",
) {
  const baseTimeMs = problem.timeLimitMs ?? 2000;
  return {
    timeLimitMs: language === "python" ? Math.min(10_000, baseTimeMs * 2) : baseTimeMs,
    memoryLimitMb: problem.memoryLimitMb ?? 256,
    checkerType: normalizeCheckerType(problem.checkerType),
  };
}

async function validateWithTeacherSolution(
  problem: {
    teacherSolution: string | null;
    timeLimitMs?: number | null;
    memoryLimitMb?: number | null;
    checkerType?: string | null;
  },
  input: string,
  expectedOutput: string,
) {
  if (!problem.teacherSolution?.trim()) {
    return { ok: true, note: "Chưa có lời giải mẫu, cần giáo viên duyệt thủ công." };
  }

  const language = detectLanguage(problem.teacherSolution);
  const { timeLimitMs, memoryLimitMb, checkerType } = buildJudgeOpts(problem, language);
  const run = language === "cpp"
    ? await runCppCode(problem.teacherSolution, input, { timeLimitMs, memoryLimitMb })
    : await runPythonCode(problem.teacherSolution, input, { timeLimitMs, memoryLimitMb });

  if (run.status !== "success") {
    const reasonMap: Record<string, string> = {
      time_limit: "quá giới hạn thời gian",
      memory_limit: "quá giới hạn bộ nhớ",
      output_limit: "vượt giới hạn output",
      compile_error: "lỗi biên dịch",
      blocked: "bị chặn bởi sandbox",
    };
    const reason = reasonMap[run.status] || "gặp lỗi khi chạy";
    return {
      ok: false,
      note: `Lời giải mẫu không chạy thành công với test này (${reason}). Vui lòng kiểm tra lại định dạng input theo đề bài.`,
    };
  }

  if (!compareOutputs(run.stdout, expectedOutput, checkerType)) {
    return { ok: false, note: "Output kỳ vọng không khớp với lời giải mẫu." };
  }

  return { ok: true, note: "Đã khớp với lời giải mẫu." };
}

async function estimateImpact(
  problem: {
    id: string;
    timeLimitMs?: number | null;
    memoryLimitMb?: number | null;
    checkerType?: string | null;
  },
  proposerId: string,
  input: string,
  expectedOutput: string,
) {
  const submissions = await prisma.problemSubmission.findMany({
    where: {
      problemId: problem.id,
      studentId: { not: proposerId },
      passed: true,
      code: { not: "" },
    },
    select: { code: true, note: true },
    orderBy: { createdAt: "desc" },
    take: MAX_IMPACT_CHECK_SUBMISSIONS,
  });

  let impactedCount = 0;

  for (const submission of submissions) {
    // Chạy đúng ngôn ngữ và giới hạn/checker của bài — tránh đánh trượt oan.
    const language = detectLanguage(submission.code || "");
    const judgeOpts = buildJudgeOpts(problem, language);
    const result = language === "cpp"
      ? await judgeCppCode(submission.code || "", [{ input, output: expectedOutput, hidden: false }], undefined, judgeOpts)
      : await judgePythonCode(submission.code || "", [{ input, output: expectedOutput, hidden: false }], undefined, judgeOpts);
    if (result.status !== "all_passed") impactedCount += 1;
  }

  return impactedCount;
}

function serializeHackTest(hackTest: any) {
  return {
    ...hackTest,
    inputPreview: hackTest.input.length > 500 ? `${hackTest.input.slice(0, 500)}...` : hackTest.input,
    expectedOutputPreview: hackTest.expectedOutput.length > 500 ? `${hackTest.expectedOutput.slice(0, 500)}...` : hackTest.expectedOutput,
  };
}

router.get("/problems/:problemId/hacktests", authenticate, async (req: Request, res: Response) => {
  try {
    const problemId = param(req, "problemId");
    const { userId, role } = req.user!;

    const problem = await prisma.problem.findUnique({ where: { id: problemId }, select: { id: true, status: true } });
    if (!problem || (role === "student" && problem.status !== "published")) {
      res.status(404).json({ error: "Problem not found" });
      return;
    }

    const where = isStaff(role) ? { problemId } : { problemId, proposerId: userId };
    const hackTests = await prisma.hackTest.findMany({
      where,
      include: {
        proposer: { select: { id: true, fullName: true, email: true } },
        reviewedBy: { select: { id: true, fullName: true, email: true } },
      },
      orderBy: { createdAt: "desc" },
    });

    res.json(hackTests.map(serializeHackTest));
  } catch (err) {
    console.error("List hacktests error:", err);
    res.status(500).json({ error: "Failed to fetch hacktests" });
  }
});

router.post("/problems/:problemId/hacktests", authenticate, async (req: Request, res: Response) => {
  try {
    const problemId = param(req, "problemId");
    const { userId, role } = req.user!;

    if (role !== "student") {
      res.status(403).json({ error: "Only students can propose hacktests" });
      return;
    }

    const problem = await prisma.problem.findUnique({ where: { id: problemId } });
    if (!problem || problem.status !== "published") {
      res.status(404).json({ error: "Problem not found" });
      return;
    }

    const solved = await hasSolvedProblem(userId, problemId);
    if (!solved) {
      res.status(403).json({ error: "Em cần AC bài này trước khi đề xuất hacktest." });
      return;
    }

    // Rate limit: tối đa 3 đề xuất đang chờ duyệt cho mỗi (học sinh, bài) —
    // mỗi proposal kích hoạt lời giải mẫu + tối đa 30 lần chấm, không chặn sẽ đè máy.
    const pendingCount = await prisma.hackTest.count({
      where: { problemId, proposerId: userId, status: "pending" },
    });
    if (pendingCount >= 3) {
      res.status(429).json({ error: "Em đang có 3 đề xuất hacktest chờ duyệt cho bài này. Chờ giáo viên duyệt rồi đề xuất tiếp nhé." });
      return;
    }

    const input = typeof req.body.input === "string" ? normalizeInput(req.body.input) : "";
    const expectedOutput = typeof req.body.expectedOutput === "string" ? normalizeOutput(req.body.expectedOutput) : "";
    const note = typeof req.body.note === "string" ? req.body.note.trim().slice(0, 1000) : "";
    const payloadError = validateHackTestPayload(input, expectedOutput);
    if (payloadError) {
      res.status(400).json({ error: payloadError });
      return;
    }

    const existingTestCases = parseTestCases(problem.testCases);
    if (findDuplicateTest(existingTestCases, input, expectedOutput)) {
      res.status(409).json({ error: "Test này đã có trong bộ test của bài." });
      return;
    }

    const duplicateHackTest = await prisma.hackTest.findFirst({
      where: { problemId, input, expectedOutput, status: { in: ["pending", "approved"] } },
      select: { id: true },
    });
    if (duplicateHackTest) {
      res.status(409).json({ error: "Test này đã được đề xuất trước đó." });
      return;
    }

    const validation = await validateWithTeacherSolution(problem, input, expectedOutput);
    if (!validation.ok) {
      const rejected = await prisma.hackTest.create({
        data: {
          problemId,
          proposerId: userId,
          input,
          expectedOutput,
          note,
          status: "rejected",
          validationNote: validation.note,
        },
      });
      res.status(422).json({ error: validation.note, hackTest: rejected });
      return;
    }

    const impactedCount = await estimateImpact(problem, userId, input, expectedOutput);
    const hackTest = await prisma.hackTest.create({
      data: {
        problemId,
        proposerId: userId,
        input,
        expectedOutput,
        note,
        status: "pending",
        validationNote: `${validation.note} ${impactedCount > 0 ? `Bắt được ${impactedCount} lời giải AC cũ.` : "Chưa bắt được lời giải AC cũ trong mẫu kiểm tra."}`,
        impactedCount,
      },
      include: {
        proposer: { select: { id: true, fullName: true, email: true } },
        reviewedBy: { select: { id: true, fullName: true, email: true } },
      },
    });

    res.status(201).json(serializeHackTest(hackTest));
  } catch (err) {
    console.error("Create hacktest error:", err);
    res.status(500).json({ error: "Failed to propose hacktest" });
  }
});

router.post("/hacktests/:hackTestId/approve", authenticate, async (req: Request, res: Response) => {
  try {
    const hackTestId = param(req, "hackTestId");
    const { userId, role } = req.user!;
    if (!isStaff(role)) {
      res.status(403).json({ error: "Access denied" });
      return;
    }

    const hackTest = await prisma.hackTest.findUnique({
      where: { id: hackTestId },
      include: { problem: true },
    });
    if (!hackTest) {
      res.status(404).json({ error: "Hacktest not found" });
      return;
    }
    if (hackTest.status !== "pending") {
      res.status(409).json({ error: "Hacktest đã được xử lý trước đó." });
      return;
    }

    const validation = await validateWithTeacherSolution(hackTest.problem, hackTest.input, hackTest.expectedOutput);
    if (!validation.ok) {
      const rejClaim = await prisma.hackTest.updateMany({
        where: { id: hackTestId, status: "pending" },
        data: {
          status: "rejected",
          validationNote: validation.note,
          reviewedById: userId,
          reviewedAt: new Date(),
        },
      });
      if (rejClaim.count === 0) {
        res.status(409).json({ error: "Hacktest đã được xử lý trước đó." });
        return;
      }
      const rejected = await prisma.hackTest.findUnique({ where: { id: hackTestId } });
      res.status(422).json({ error: validation.note, hackTest: rejected });
      return;
    }

    const approved = await prisma.$transaction(async (tx) => {
      const claimed = await tx.hackTest.updateMany({
        where: { id: hackTestId, status: "pending" },
        data: {
          status: "approved",
          validationNote: validation.note,
          reviewedById: userId,
          reviewedAt: new Date(),
        },
      });
      if (claimed.count === 0) return null;

      const freshProblem = await tx.problem.findUnique({
        where: { id: hackTest.problemId },
        select: { testCases: true },
      });
      const testCases = parseTestCases(freshProblem?.testCases);
      if (!findDuplicateTest(testCases, hackTest.input, hackTest.expectedOutput)) {
        testCases.push({ input: hackTest.input, output: hackTest.expectedOutput, hidden: true });
        await tx.problem.update({
          where: { id: hackTest.problemId },
          data: { testCases: JSON.stringify(testCases, null, 2) },
        });
      }

      return tx.hackTest.findUnique({
        where: { id: hackTestId },
        include: {
          proposer: { select: { id: true, fullName: true, email: true } },
          reviewedBy: { select: { id: true, fullName: true, email: true } },
        },
      });
    });

    if (!approved) {
      res.status(409).json({ error: "Hacktest đã được xử lý trước đó." });
      return;
    }

    res.json(serializeHackTest(approved));

    // Chạy nền: re-judge các bài AC cũ với test mới (Codeforces-style).
    // Làm sau res.json để response không bị chặn bởi hàng trăm lần chạy code.
    void (async () => {
      const proposer = await prisma.user.findUnique({
        where: { id: hackTest.proposerId },
        select: { fullName: true },
      });
      const acSubmissions = await prisma.problemSubmission.findMany({
        where: { problemId: hackTest.problemId, passed: true, code: { not: "" } },
        select: { id: true, code: true, note: true },
        orderBy: { createdAt: "desc" },
        take: 200,
      });
      let demoted = 0;
      for (const submission of acSubmissions) {
        const language = detectLanguage(submission.code || "");
        const judgeOpts = buildJudgeOpts(hackTest.problem, language);
        const result = language === "cpp"
          ? await judgeCppCode(submission.code || "", [{ input: hackTest.input, output: hackTest.expectedOutput, hidden: false }], undefined, judgeOpts)
          : await judgePythonCode(submission.code || "", [{ input: hackTest.input, output: hackTest.expectedOutput, hidden: false }], undefined, judgeOpts);
        if (result.status === "all_passed") continue;
        demoted += 1;
        const baseNote = (submission.note || "").replace(
          /Auto-judge\s*\((\d+)\/(\d+)\)/,
          (_s, a: string, b: string) => `Auto-judge (${a}/${Number(b) + 1})`,
        );
        const hackLine = `[HACK] Bị hạ bởi test ẩn mới (hacktest của ${proposer?.fullName || "học sinh"} được duyệt ngày ${new Date().toLocaleDateString("vi-VN")}).`;
        await prisma.problemSubmission.update({
          where: { id: submission.id },
          data: { passed: false, note: `${baseNote}\n${hackLine}` },
        });
      }
      await prisma.hackTest.update({
        where: { id: hackTestId },
        data: {
          impactedCount: demoted,
          validationNote: `${validation.note} Re-judge: ${demoted > 0 ? `hạ ${demoted} bài AC cũ (tối đa 200 bài gần nhất).` : "không bài AC cũ nào bị hạ."}`,
        },
      });
    })().catch((e) => console.error("Re-judge hacktest error:", e));

    // Gamification: reward the proposer when their hack test is approved
    import("../utils/tokens")
      .then(({ awardHacktestTokens }) => awardHacktestTokens(hackTest.proposerId, hackTestId, hackTest.problem.title))
      .catch(() => {});
  } catch (err) {
    console.error("Approve hacktest error:", err);
    res.status(500).json({ error: "Failed to approve hacktest" });
  }
});

router.post("/hacktests/:hackTestId/reject", authenticate, async (req: Request, res: Response) => {
  try {
    const hackTestId = param(req, "hackTestId");
    const { userId, role } = req.user!;
    if (!isStaff(role)) {
      res.status(403).json({ error: "Access denied" });
      return;
    }

    const existing = await prisma.hackTest.findUnique({
      where: { id: hackTestId },
      select: { id: true, status: true },
    });
    if (!existing) {
      res.status(404).json({ error: "Hacktest not found" });
      return;
    }
    if (existing.status !== "pending") {
      res.status(409).json({ error: "Chỉ có thể từ chối hacktest đang chờ duyệt." });
      return;
    }

    const reason = typeof req.body.reason === "string" ? req.body.reason.trim().slice(0, 1000) : "Giáo viên đã từ chối.";
    const claimed = await prisma.hackTest.updateMany({
      where: { id: hackTestId, status: "pending" },
      data: {
        status: "rejected",
        validationNote: reason || "Giáo viên đã từ chối.",
        reviewedById: userId,
        reviewedAt: new Date(),
      },
    });
    if (claimed.count === 0) {
      res.status(409).json({ error: "Hacktest đã được xử lý trước đó." });
      return;
    }

    const rejected = await prisma.hackTest.findUnique({
      where: { id: hackTestId },
      include: {
        proposer: { select: { id: true, fullName: true, email: true } },
        reviewedBy: { select: { id: true, fullName: true, email: true } },
      },
    });

    res.json(serializeHackTest(rejected));
  } catch (err) {
    console.error("Reject hacktest error:", err);
    res.status(500).json({ error: "Failed to reject hacktest" });
  }
});

export default router;
