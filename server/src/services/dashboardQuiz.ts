import { createHmac, timingSafeEqual } from "node:crypto";
import prisma from "../utils/prisma";
import { vietnamDateKey } from "./dailyStudyPlan";
import { recordSkillEvidenceBatch } from "./skillEvidence";
import { queueMasteryRecalculation } from "./skillMastery";

const source = "dashboard_quiz" as const;
const itemSelect = {
  id: true, stem: true, options: true, answerIndex: true, explanation: true,
  testsSkill: true, requiresSkills: true, difficultyAuthored: true, codeLanguage: true,
  sourceFile: true, updatedAt: true,
} as const;
type Item = NonNullable<Awaited<ReturnType<typeof loadItem>>>;

function jsonStrings(raw: string): string[] | null {
  try {
    const value: unknown = JSON.parse(raw);
    return Array.isArray(value) && value.every((v) => typeof v === "string") ? value : null;
  } catch {
    return null;
  }
}

function validOptions(item: Item) {
  const options = jsonStrings(item.options);
  if (!options || options.length < 2 || options.some((option) => !option.trim())) return null;
  if (!item.stem.trim() || !item.testsSkill || !options[item.answerIndex]) return null;
  return options;
}

function ticket(userId: string, item: Item, date: string) {
  return createHmac("sha256", process.env.JWT_SECRET!)
    .update(JSON.stringify([source, userId, item.id, date, item.updatedAt.getTime()]))
    .digest("hex");
}

function loadItem(id: string) {
  return prisma.quizBankItem.findFirst({
    where: { id, status: "approved", qcStatus: "pass", needsReview: false },
    select: itemSelect,
  });
}

export async function nextDashboardQuiz(userId: string, date = vietnamDateKey()) {
  const [completed, evidence, passed] = await Promise.all([
    prisma.lessonProgress.findMany({
      where: { userId },
      select: {
        lesson: {
          select: {
            title: true,
            course: { select: { title: true } },
            quizzes: {
              select: {
                questions: {
                  where: { skillTagStatus: "approved", skillId: { not: null } },
                  distinct: ["skillId"],
                  select: { skillId: true },
                },
              },
            },
            assignments: {
              where: { status: "published", problem: { status: "published", skillTagStatus: "approved" } },
              select: { problem: { select: { skillId: true } } },
            },
          },
        },
      },
    }),
    prisma.skillEvidence.findMany({
      where: { userId, OR: [{ source }, { isCorrect: true }] },
      select: { source: true, skillId: true, contextId: true, occurredAt: true, sessionKey: true },
      orderBy: { occurredAt: "desc" },
    }),
    prisma.problemSubmission.findMany({
      where: {
        studentId: userId, passed: true,
        problem: { skillTagStatus: "approved", skillId: { not: null } },
      },
      distinct: ["problemId"],
      select: { problem: { select: { skillId: true } } },
    }),
  ]);

  const studiedSources = new Set<string>();
  const known = new Set<string>();
  for (const { problem } of passed) if (problem?.skillId) known.add(problem.skillId);
  for (const { lesson } of completed) {
    studiedSources.add(`${lesson.course.title} / ${lesson.title}`);
    for (const quiz of lesson.quizzes) {
      for (const q of quiz.questions) if (q.skillId) known.add(q.skillId);
    }
    for (const { problem } of lesson.assignments) if (problem?.skillId) known.add(problem.skillId);
  }
  const lastSeen = new Map<string, number>();
  const answeredToday = new Set<string>();
  const sessionKey = `${source}:${date}`;
  for (const row of evidence) {
    if (row.source !== source) known.add(row.skillId);
    else {
      if (!lastSeen.has(row.contextId)) lastSeen.set(row.contextId, row.occurredAt.getTime());
      if (row.sessionKey === sessionKey) answeredToday.add(row.contextId);
    }
  }

  const approved = { status: "approved", qcStatus: "pass", needsReview: false };
  const items = await prisma.quizBankItem.findMany({
    where: { ...approved, testsSkill: { not: null },
      OR: [{ testsSkill: { in: [...known] } }, { sourceFile: { in: [...studiedSources] } }],
    },
    select: itemSelect,
  });
  for (const item of items) {
    if (item.testsSkill && item.sourceFile && studiedSources.has(item.sourceFile)) known.add(item.testsSkill);
  }

  const studiedPython = [...known].some((skill) => skill.startsWith("py."));
  const studiedCpp = [...known].some((skill) => skill.startsWith("cpp."));
  const matching = items.filter((item) => {
    const prerequisites = jsonStrings(item.requiresSkills);
    if (!prerequisites?.every((skill) => known.has(skill))) return false;
    // A completed source lesson covers its own examples. Otherwise code needs
    // evidence of study in the language it is written in.
    if (item.sourceFile && studiedSources.has(item.sourceFile)) return true;
    if (item.codeLanguage === "python") return studiedPython;
    if (item.codeLanguage === "cpp") return studiedCpp;
    return true;
  });
  // A short reading-comprehension question gives new students a starting point
  // without assuming that they have already studied a programming language.
  const introductory = !matching.some(validOptions);
  const pool = introductory ? await prisma.quizBankItem.findMany({
    where: {
      ...approved,
      testsSkill: "algo.problem_analysis",
      sourceFile: "Tư Duy Thuật Toán Cơ Bản / Bài 1: Đọc Đề Đúng Cách",
      codeLanguage: "none",
      requiresSkills: "[]",
      stem: { not: { contains: "`" } },
    },
    select: itemSelect,
  }) : matching;
  const choices = pool.filter((item) => !answeredToday.has(item.id)).sort((a, b) =>
    (lastSeen.get(a.id) ?? 0) - (lastSeen.get(b.id) ?? 0) ||
    a.difficultyAuthored - b.difficultyAuthored || a.id.localeCompare(b.id),
  );

  for (const item of choices) {
    const options = validOptions(item);
    if (options) return {
      id: item.id, stem: item.stem, options, ticket: ticket(userId, item, date),
      introductory,
    };
  }
  return null;
}

export async function answerDashboardQuiz(userId: string, input: { id: string; ticket: string; option: number }) {
  const date = vietnamDateKey();
  const item = await loadItem(input.id);
  if (!item) return null;
  const expected = ticket(userId, item, date);
  if (input.ticket.length !== expected.length ||
    !timingSafeEqual(Buffer.from(expected, "hex"), Buffer.from(input.ticket, "hex"))) return null;
  const options = validOptions(item);
  if (!options || !options[input.option]) return null;

  const key = {
    userId, source, contextId: item.id, questionKey: item.id, sessionKey: `${source}:${date}`,
  };
  await recordSkillEvidenceBatch([{
    ...key, skillId: item.testsSkill, isCorrect: input.option === item.answerIndex,
    difficultyUsed: item.difficultyAuthored, occurredAt: new Date(),
  }]);
  const recorded = await prisma.skillEvidence.findUnique({
    where: { skill_evidence_dedup: key },
    select: { isCorrect: true },
  });
  if (!recorded) throw new Error("Dashboard quiz evidence was not saved");

  void queueMasteryRecalculation(userId).catch((err) => console.error("[dashboard-quiz] mastery", err));
  const next = await nextDashboardQuiz(userId, date);
  return {
    isCorrect: recorded.isCorrect,
    correctOption: options[item.answerIndex],
    explanation: item.explanation,
    next,
  };
}
