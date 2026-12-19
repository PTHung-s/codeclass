/**
 * Post-exam grading: MCQ deterministic, code via hidden tests, short via LLM suggestion + teacher final.
 */
import prisma from "../utils/prisma";
import { judgePythonCode } from "../utils/pythonRunner";
import { judgeCppCode } from "../utils/cppRunner";
import { safeJsonParse } from "./examTypes";
import { expireStaleAttempts, resolveCodeLanguage } from "./examAttemptService";
import { chatCompletion, hasLLM } from "../utils/llmClient";
import { recordSkillEvidenceBatch, fromExamAttempt } from "./skillEvidence";
import { queueMasteryRecalculation } from "./skillMastery";
import { awardXp, awardStreakDay } from "../utils/xpLedger";
import { awardTokens } from "../utils/tokens";
import { getRates } from "../utils/gamificationSettings";
import { checkBadges } from "../utils/badgeEngine";
import { notifyNotificationChanged } from "./notificationEvents";

/**
 * AI viết nhận xét cho câu trả lời ngắn theo phong cách GV yêu cầu.
 * KHÔNG tự lưu — trả text về, GV chỉnh sửa rồi mới chốt (teacherNote).
 */
export async function suggestShortComment(params: {
  stem: string;
  guide?: string | null;
  accepted: string[];
  student: string;
  maxPoints: number;
  llmSuggestion?: { suggestedScore?: number; rationale?: string } | null;
  style?: string | null;
}): Promise<{ comment: string }> {
  if (!hasLLM()) {
    return { comment: "(Chưa cấu hình LLM — hãy viết nhận xét thủ công.)" };
  }
  try {
    const result = await chatCompletion(
      [
        {
          role: "system",
          content:
            'Bạn là trợ giảng viết nhận xét cho bài làm môn tin học/lập trình. Viết nhận xét NGẮN bằng tiếng Việt về câu trả lời ngắn của học sinh: nêu em đúng/đủ ý gì, thiếu/sai ý gì so với đáp án, gợi ý cách khắc phục. Giọng tích cực, tôn trọng học sinh, không chê nặng lời, không chấm điểm trong nhận xét, không dùng markdown. Trả JSON {"comment": "..."}.',
        },
        {
          role: "user",
          content: JSON.stringify({
            cau_hoi: params.stem,
            huong_dan_cham: params.guide || undefined,
            dap_an_tham_chieu: params.accepted,
            bai_lam_cua_hoc_sinh: params.student,
            diem_toi_da: params.maxPoints,
            y_kien_bo_cham_he_thong: params.llmSuggestion || undefined,
            phong_cach_giao_vien_yeu_cau: params.style || undefined,
          }),
        },
      ],
      { temperature: 0.4, max_tokens: 600, response_format: { type: "json_object" }, timeoutMs: 60_000 },
    );
    const parsed = JSON.parse(result?.content || "{}");
    return { comment: String(parsed.comment || "").slice(0, 1200) };
  } catch (err: any) {
    throw new Error(`AI nhận xét lỗi: ${err?.message || "unknown"}`);
  }
}

async function gradeShortWithLlm(params: {
  stem: string;
  guide?: string | null;
  accepted: string[];
  student: string;
  maxPoints: number;
}): Promise<{ suggestedScore: number; rationale: string; confidence: number }> {
  if (!hasLLM()) {
    // Fallback: soft exact match
    const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");
    const ok = params.accepted.some((a) => norm(a) === norm(params.student));
    return {
      suggestedScore: ok ? params.maxPoints : 0,
      rationale: "Chưa cấu hình LLM — so khớp đơn giản; GV cần duyệt.",
      confidence: ok ? 0.5 : 0.3,
    };
  }

  try {
    const result = await chatCompletion(
      [
        {
          role: "system",
          content:
            "Bạn chấm câu trả lời ngắn lập trình/tin học. Trả JSON: {\"score\": number, \"confidence\": 0-1, \"rationale\": \"tiếng Việt ngắn\"}. score từ 0 đến max_points. Không cộng điểm nếu lạc đề.",
        },
        {
          role: "user",
          content: JSON.stringify({
            stem: params.stem,
            huong_dan_cham: params.guide,
            dap_an_tham_chieu: params.accepted,
            bai_lam: params.student,
            max_points: params.maxPoints,
          }),
        },
      ],
      { temperature: 0.1, max_tokens: 400, response_format: { type: "json_object" }, timeoutMs: 45_000 },
    );
    const parsed = JSON.parse(result?.content || "{}");
    const score = Math.max(0, Math.min(params.maxPoints, Number(parsed.score) || 0));
    return {
      suggestedScore: score,
      rationale: String(parsed.rationale || "").slice(0, 500),
      confidence: Math.max(0, Math.min(1, Number(parsed.confidence) || 0.5)),
    };
  } catch (err: any) {
    return {
      suggestedScore: 0,
      rationale: `LLM lỗi: ${err?.message || "unknown"} — GV chấm tay`,
      confidence: 0,
    };
  }
}

async function gradeOneAttempt(attemptId: string, force = false) {
  const attempt = await prisma.examAttempt.findUnique({
    where: { id: attemptId },
    include: {
      exam: { include: { questions: { include: { testCases: true } } } },
      answers: true,
      student: { select: { fullName: true } },
    },
  });
  if (!attempt) return;
  console.log(
    `[grade-one] attempt=${attemptId} student=${attempt.student?.fullName ?? "?"} status=${attempt.status} gradeStatus=${attempt.gradeStatus} force=${force} finals=${JSON.stringify(attempt.answers.filter((a) => a.finalScore != null).map((a) => `${a.questionId.slice(0, 6)}:${a.finalScore}`))}`,
  );
  if (attempt.status === "in_progress") {
    // force expire path may call grade later
  }

  const answerMap = new Map(attempt.answers.map((a) => [a.questionId, a]));
  let total = 0;
  let maxTotal = 0;
  let needsReview = false;

  for (const q of attempt.exam.questions) {
    maxTotal += q.points;
    let answer = answerMap.get(q.id);
    if (!answer) {
      let emptyDetail: string | null = null;
      if (q.type === "trac_nghiem") {
        emptyDetail = JSON.stringify({ correct: false, correctIndex: q.correctIndex });
      } else if (q.type === "thuc_hanh") {
        const hiddenCount = q.testCases.filter((t) => t.kind === "an" && t.status === "da_duyet").length;
        const totalTests = hiddenCount > 0
          ? hiddenCount
          : q.testCases.filter((t) => t.kind === "mau" && t.status !== "loai_bo").length;
        emptyDetail = JSON.stringify({
          status: totalTests === 0 ? "no_tests" : "no_code",
          passed: 0,
          totalTests,
        });
      }
      answer = await prisma.examAnswer.create({
        data: {
          attemptId: attempt.id,
          questionId: q.id,
          maxScore: q.points,
          autoScore: 0,
          finalScore: q.type === "tra_loi_ngan" ? null : 0,
          autoDetailJson: emptyDetail,
          gradedAt: q.type === "tra_loi_ngan" ? null : new Date(),
        },
      });
    }

    // BẢO VỆ: câu này đã có finalScore (GV chốt / chấm xong) → GIỮ NGUYÊN trừ khi force=true
    if (!force && answer.finalScore != null) {
      continue;
    }

    if (q.type === "trac_nghiem") {
      const correct = answer.selectedIndex != null && answer.selectedIndex === q.correctIndex;
      const score = correct ? q.points : 0;
      total += score;
      await prisma.examAnswer.update({
        where: { id: answer.id },
        data: {
          maxScore: q.points,
          autoScore: score,
          finalScore: score,
          autoDetailJson: JSON.stringify({ correct, correctIndex: q.correctIndex }),
          gradedAt: new Date(),
        },
      });
    } else if (q.type === "thuc_hanh") {
      const lang = resolveCodeLanguage(q.language, answer.codeLanguage);
      const code = answer.codeAnswer || "";
      const hidden = q.testCases.filter((t) => t.kind === "an" && t.status === "da_duyet");
      const cases = (hidden.length ? hidden : q.testCases.filter((t) => t.kind === "mau" && t.status !== "loai_bo")).map((t) => ({
        input: t.input,
        output: t.output,
        hidden: t.kind === "an",
      }));

      let passed = 0;
      let totalTests = cases.length;
      let detail: unknown = { status: "no_code" };

      if (!code.trim() || totalTests === 0) {
        detail = { status: totalTests === 0 ? "no_tests" : "no_code", passed: 0, totalTests };
      } else if (lang === "cpp") {
        const r = await judgeCppCode(code, cases);
        passed = r.passedCount;
        totalTests = r.totalTests;
        detail = { status: r.status, passed, totalTests, results: r.results };
      } else {
        const r = await judgePythonCode(code, cases);
        passed = r.passedCount;
        totalTests = r.totalTests;
        detail = { status: r.status, passed, totalTests, results: r.results };
      }

      const rawScore = totalTests > 0 ? (passed / totalTests) * q.points : 0;
      const score = Math.round(rawScore * 100) / 100;
      total += score;
      await prisma.examAnswer.update({
        where: { id: answer.id },
        data: {
          maxScore: q.points,
          autoScore: score,
          finalScore: score,
          autoDetailJson: JSON.stringify(detail),
          gradedAt: new Date(),
        },
      });
    } else if (q.type === "tra_loi_ngan") {
      const alreadyApproved = answer.finalScore != null;
      if (!alreadyApproved) needsReview = true;
      const studentText = (answer.textAnswer || "").trim();
      let suggestion: { suggestedScore: number; rationale: string; confidence: number };
      if (!studentText) {
        suggestion = {
          suggestedScore: 0,
          rationale: "Học sinh bỏ trống câu trả lời.",
          confidence: 1,
        };
      } else {
        const accepted = safeJsonParse<string[]>(q.acceptedAnswersJson, []);
        // TỐI ƯU: đã có gợi ý LLM cho đúng câu trả lời này → dùng lại, không gọi API (trừ khi force)
        const cached = force
          ? null
          : safeJsonParse<{ suggestedScore?: number; rationale?: string; confidence?: number } | null>(
              answer.llmSuggestionJson ?? null,
              null,
            );
        suggestion =
          cached && typeof cached.suggestedScore === "number"
            ? {
                suggestedScore: Math.max(0, Math.min(q.points, cached.suggestedScore)),
                rationale: String(cached.rationale || ""),
                confidence: typeof cached.confidence === "number" ? cached.confidence : 0.5,
              }
            : await gradeShortWithLlm({
                stem: q.stem,
                guide: q.gradingGuide,
                accepted,
                student: answer.textAnswer || "",
                maxPoints: q.points,
              });
      }
      // Preserve an existing teacher-approved finalScore; otherwise leave null for teacher approval
      await prisma.examAnswer.update({
        where: { id: answer.id },
        data: {
          maxScore: q.points,
          autoScore: suggestion.suggestedScore,
          finalScore: alreadyApproved ? answer.finalScore : null,
          llmSuggestionJson: JSON.stringify(suggestion),
          gradedAt: new Date(),
        },
      });
    }
  }

  // Sum finals where present; short pending counts 0 until approved
  const refreshed = await prisma.examAnswer.findMany({ where: { attemptId } });
  total = Math.round(refreshed.reduce((s, a) => s + (a.finalScore ?? 0), 0) * 100) / 100;
  maxTotal = Math.round(maxTotal * 100) / 100;

  await prisma.examAttempt.update({
    where: { id: attemptId },
    data: {
      totalScore: total,
      maxScore: maxTotal,
      gradeStatus: needsReview ? "needs_review" : "graded",
      gradeSummaryJson: JSON.stringify({
        needsReview,
        gradedAt: new Date().toISOString(),
      }),
    },
  });

  if (!needsReview) {
    await finalizeGradedAttemptEffects(attemptId);
  }
}

async function finalizeGradedAttemptEffects(attemptId: string) {
  try {
    const attempt = await prisma.examAttempt.findUnique({
      where: { id: attemptId },
      include: {
        exam: { select: { id: true, title: true, promotionTier: true } },
        student: { select: { id: true, role: true } },
        answers: { include: { question: true } },
      },
    });
    if (!attempt || attempt.gradeStatus !== "graded" || attempt.student.role !== "student") return;

    const studentId = attempt.studentId;
    const examId = attempt.examId;
    const occurredAt = attempt.submittedAt ?? new Date();

    // 1. SkillEvidence + Mastery recalculation (only valid Skill IDs)
    try {
      const candidateIds = new Set<string>();
      const parsedAnswers = attempt.answers.map((a) => {
        const skillIds = safeJsonParse<string[]>(a.question.skillIdsJson, []);
        for (const sid of skillIds) {
          if (typeof sid === "string" && sid.trim()) candidateIds.add(sid.trim());
        }
        const max = a.maxScore ?? a.question.points;
        const isCorrect = max > 0 && (a.finalScore ?? 0) >= max * 0.8;
        return {
          questionId: a.questionId,
          isCorrect,
          skillIds: skillIds.filter((s): s is string => typeof s === "string" && !!s.trim()),
          difficulty: a.question.difficulty,
        };
      });

      if (candidateIds.size > 0) {
        const validSkills = await prisma.skill.findMany({
          where: { skillId: { in: [...candidateIds] } },
          select: { skillId: true },
        });
        const validSet = new Set(validSkills.map((s) => s.skillId));
        const evidenceRows = fromExamAttempt(studentId, examId, attemptId, parsedAnswers, validSet, occurredAt);
        if (evidenceRows.length > 0) {
          await recordSkillEvidenceBatch(evidenceRows);
          queueMasteryRecalculation(studentId);
        }
      }
    } catch (err) {
      console.error("[examGrading] skill evidence failed:", err);
    }

    const maxScore = attempt.maxScore ?? attempt.answers.reduce((s, a) => s + (a.maxScore ?? a.question.points), 0);
    const totalScore = attempt.totalScore ?? attempt.answers.reduce((s, a) => s + (a.finalScore ?? 0), 0);

    // 2. XP, Streak, Tokens, Badges (idempotent via refType + refId)
    try {
      const ratio = maxScore > 0 ? Math.min(1, Math.max(0, totalScore / maxScore)) : 0;
      const xpAmount = Math.max(10, Math.round(10 + ratio * 30));
      await awardXp(studentId, xpAmount, {
        reason: "exam_graded",
        description: `Phòng thi: ${attempt.exam.title}`,
        refType: "Exam",
        refId: examId,
      });
      await awardStreakDay(studentId);
    } catch (err) {
      console.error("[examGrading] xp/streak award failed:", err);
    }

    try {
      const { tokens } = await getRates();
      if (tokens.contestFinishTokens > 0) {
        await awardTokens(studentId, tokens.contestFinishTokens, {
          reason: "exam_graded",
          description: `Phòng thi: ${attempt.exam.title}`,
          refType: "Exam",
          refId: examId,
        });
      }
    } catch (err) {
      console.error("[examGrading] token award failed:", err);
    }

    checkBadges(studentId).catch(() => {});

    // 2b. Auto-verify promotion rank tier when exam is tagged with promotionTier (5..8) and ratio >= 60%
    try {
      const targetTier = attempt.exam.promotionTier;
      const ratio = maxScore > 0 ? totalScore / maxScore : 0;
      if (targetTier && targetTier >= 5 && targetTier <= 8 && ratio >= 0.6) {
        const { promoteStudentVerifiedTier } = await import("./achievementsService");
        await promoteStudentVerifiedTier({
          studentId,
          targetTier,
          note: `Vượt kỳ thi: ${attempt.exam.title} (${Math.round(ratio * 100)}%)`,
          allowDowngrade: false,
        });
      }
    } catch (err) {
      console.error("[examGrading] promotion verify failed:", err);
    }

    // 3. Deduped notification
    try {
      const existing = await prisma.notification.findFirst({
        where: { userId: studentId, type: "exam_graded", relatedEntityId: examId },
        select: { id: true },
      });
      if (!existing) {
        const roundedScore = Math.round(totalScore * 10) / 10;
        const roundedMax = Math.round(maxScore * 10) / 10;
        await prisma.notification.create({
          data: {
            userId: studentId,
            title: "Đã có điểm phòng thi",
            message: `Bài thi "${attempt.exam.title}" đã được chấm: ${roundedScore}/${roundedMax} điểm.`,
            type: "exam_graded",
            relatedEntityType: "exam",
            relatedEntityId: examId,
          },
        });
        notifyNotificationChanged(studentId);
      }
    } catch (err) {
      console.error("[examGrading] notification failed:", err);
    }
  } catch (err) {
    console.error("[examGrading] finalizeGradedAttemptEffects failed:", err);
  }
}

export async function startExamGradeJob(examId: string, startedById: string, force = false) {
  const running = await prisma.examGradeJob.findFirst({
    where: { examId, status: "running" },
    orderBy: { startedAt: "desc" },
  });
  if (running) {
    const age = Date.now() - running.startedAt.getTime();
    if (age < 30 * 60_000) {
      return running; // idempotent: reuse in-flight job
    }
    await prisma.examGradeJob.update({
      where: { id: running.id },
      data: {
        status: "failed",
        error: "Job timeout — chạy lại",
        finishedAt: new Date(),
      },
    });
  }

  // Ensure late submits that only expired are included (respecting paused attempts)
  await expireStaleAttempts(examId);

  const attempts = await prisma.examAttempt.findMany({
    where: {
      examId,
      status: { in: ["submitted", "expired"] },
      // CHỐT QUAN TRỌNG: bỏ qua bài đã chấm xong — bảo vệ điểm/nhận xét GV đã chốt
      ...(force ? {} : { gradeStatus: { not: "graded" } }),
    },
    select: { id: true, gradeStatus: true },
  });
  console.log(`[grade-job] exam=${examId} force=${force} selected=${attempts.length}`, JSON.stringify(attempts.slice(0, 20)));

  const job = await prisma.examGradeJob.create({
    data: {
      examId,
      startedById,
      status: "running",
      totalAttempts: attempts.length,
      doneAttempts: 0,
    },
  });

  // Fire-and-forget sequential grade (SQLite-friendly), isolating per-attempt errors
  void (async () => {
    const errors: string[] = [];
    let succeeded = 0;
    try {
      for (const a of attempts) {
        try {
          await prisma.examAttempt.update({
            where: { id: a.id },
            data: { gradeStatus: "grading" },
          });
          await gradeOneAttempt(a.id, force);
          succeeded += 1;
        } catch (attemptErr: any) {
          const msg = attemptErr?.message || String(attemptErr);
          errors.push(`${a.id}: ${msg}`);
          console.error(`[grade-job] attempt ${a.id} failed:`, attemptErr);
          await prisma.examAttempt
            .update({
              where: { id: a.id },
              data: {
                gradeStatus: "needs_review",
                gradeSummaryJson: JSON.stringify({ needsReview: true, error: msg, gradedAt: new Date().toISOString() }),
              },
            })
            .catch(() => {});
        }
        await prisma.examGradeJob.update({
          where: { id: job.id },
          data: { doneAttempts: { increment: 1 } },
        });
      }
      const allFailed = attempts.length > 0 && succeeded === 0;
      await prisma.examGradeJob.update({
        where: { id: job.id },
        data: {
          status: allFailed ? "failed" : "done",
          ...(errors.length > 0 ? { error: `${errors.length}/${attempts.length} bài lỗi: ${errors.slice(0, 3).join("; ")}` } : {}),
          finishedAt: new Date(),
        },
      });
    } catch (err: any) {
      await prisma.examGradeJob.update({
        where: { id: job.id },
        data: {
          status: "failed",
          error: err?.message || String(err),
          finishedAt: new Date(),
        },
      });
    }
  })();

  return job;
}

export async function applyTeacherShortGrade(params: {
  attemptId: string;
  questionId: string;
  finalScore: number;
  teacherNote?: string;
}) {
  const attempt = await prisma.examAttempt.findUnique({
    where: { id: params.attemptId },
    include: {
      exam: { include: { questions: true } },
      answers: true,
    },
  });
  if (!attempt) throw new Error("Không tìm thấy bài làm");
  const question = attempt.exam.questions.find((q) => q.id === params.questionId);
  if (!question) throw new Error("Không tìm thấy câu hỏi");

  const existing = attempt.answers.find((a) => a.questionId === params.questionId);
  const max = existing?.maxScore ?? question.points;
  const finalScore = Math.round(Math.max(0, Math.min(max, params.finalScore)) * 100) / 100;

  if (existing) {
    await prisma.examAnswer.update({
      where: { id: existing.id },
      data: {
        maxScore: max,
        finalScore,
        teacherNote: params.teacherNote,
        gradedAt: new Date(),
      },
    });
  } else {
    await prisma.examAnswer.create({
      data: {
        attemptId: params.attemptId,
        questionId: params.questionId,
        maxScore: max,
        autoScore: 0,
        finalScore,
        teacherNote: params.teacherNote,
        gradedAt: new Date(),
      },
    });
  }

  const answers = await prisma.examAnswer.findMany({ where: { attemptId: params.attemptId } });
  const ansByQid = new Map(answers.map((a) => [a.questionId, a]));
  const total = Math.round(answers.reduce((s, a) => s + (a.finalScore ?? 0), 0) * 100) / 100;
  const maxScore = Math.round(attempt.exam.questions.reduce((s, q) => s + q.points, 0) * 100) / 100;

  const hasPendingShort = attempt.exam.questions.some(
    (q) => q.type === "tra_loi_ngan" && ansByQid.get(q.id)?.finalScore == null,
  );
  const hasUngradedOther = attempt.exam.questions.some(
    (q) => q.type !== "tra_loi_ngan" && ansByQid.get(q.id)?.finalScore == null,
  );
  const nextGradeStatus = !hasPendingShort && !hasUngradedOther
    ? "graded"
    : hasPendingShort
      ? "needs_review"
      : "pending";

  await prisma.examAttempt.update({
    where: { id: params.attemptId },
    data: {
      totalScore: total,
      maxScore,
      gradeStatus: nextGradeStatus,
    },
  });

  if (nextGradeStatus === "graded") {
    await finalizeGradedAttemptEffects(params.attemptId);
  }

  return { finalScore, totalScore: total, maxScore, gradeStatus: nextGradeStatus };
}
