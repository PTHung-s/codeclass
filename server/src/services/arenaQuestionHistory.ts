import type { Prisma } from "@prisma/client";
import prisma from "../utils/prisma";

export type ArenaQuestionMode = "debug" | "quiz" | "duel";
export type ArenaQuestionIdea = { title: string; statement: string; topic?: string | null };
export type RecentArenaQuestion = ArenaQuestionIdea & { mode: ArenaQuestionMode };

const RECENT_DAYS = 30;
const LIMIT_PER_MODE = 100;
const labels = { debug: "Debug Arena", quiz: "Quiz Arena", duel: "Code Duel" };
const stopWords = new Set("a an the of to is are and cho hay viet chuong trinh doan code sau hoi cau can co mot cac nhung tu duoc vao ra nay voi va cua trong la thi da se gi dung bai de xem biet yeu cau nao tinh xac dinh gia tri ket qua tim in".split(" "));

type HistoryDb = Pick<Prisma.TransactionClient, "debugArenaQuestion" | "codeDuelRound">;

/** Read published questions from their existing tables, including historical data. */
export async function getRecentArenaQuestions(db: HistoryDb = prisma, matchId?: string): Promise<RecentArenaQuestion[]> {
  const cutoff = new Date(Date.now() - RECENT_DAYS * 24 * 60 * 60 * 1000);
  const window = matchId ? { OR: [{ matchId }, { createdAt: { gte: cutoff } }] } : { createdAt: { gte: cutoff } };
  const readArena = (arenaType: "debug" | "quiz") => db.debugArenaQuestion.findMany({
    where: { ...window, match: { arenaType } },
    select: { title: true, statement: true, quizTopic: true },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: LIMIT_PER_MODE,
  });
  const [debug, quiz, duel] = await Promise.all([readArena("debug"), readArena("quiz"), db.codeDuelRound.findMany({
    where: { ...window, status: { not: "draft" } },
    select: { title: true, statement: true, topic: true },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: LIMIT_PER_MODE,
  })]);
  return [
    ...debug.map(({ title, statement }) => ({ mode: "debug" as const, title, statement })),
    ...quiz.map(({ title, statement, quizTopic }) => ({ mode: "quiz" as const, title, statement, topic: quizTopic })),
    ...duel.map((item) => ({ mode: "duel" as const, ...item })),
  ];
}

export function arenaHistoryPrompt(history: RecentArenaQuestion[]): string[] {
  return (Object.keys(labels) as ArenaQuestionMode[]).flatMap((mode) => {
    const seen = new Set<string>();
    return history.filter((entry) => {
      if (entry.mode !== mode) return false;
      const key = normalize(entry.title) + "|" + normalize(entry.statement).slice(0, 250);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    }).slice(0, 8).map((entry) => {
      const excerpt = entry.statement.replace(/\s+/g, " ").trim().slice(0, 220);
      return JSON.stringify({ game: labels[mode], title: entry.title.slice(0, 130), topic: entry.topic?.slice(0, 70), statement: excerpt });
    });
  });
}

function normalize(value: string): string {
  return value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/đ/g, "d")
    .replace(/\bcong (?:hai|2) so\b/g, "tong cap so")
    .replace(/\bcong (?=cac |nhung )/g, "tong ")
    .replace(/\bphep cong\b/g, "tong")
    .replace(/\b(?:lon nhat|gia tri cuc dai)\b/g, "maximum")
    .replace(/\b(?:nho nhat|gia tri cuc tieu)\b/g, "minimum")
    .replace(/\b(?:hai|2)\s+so\b/g, "cap so")
    .replace(/[^a-z0-9]+/g, " ").trim();
}

function words(text: string): Set<string> {
  return new Set(normalize(text).split(" ").filter((word) => /^[a-z]{2,}$/.test(word) && !stopWords.has(word)));
}

export function findSimilarArenaQuestion<T extends ArenaQuestionIdea>(candidate: ArenaQuestionIdea, history: T[]): T | undefined {
  const title = normalize(candidate.title).replace(/\b\d+\b/g, "#");
  const stem = normalize(candidate.statement).replace(/\b\d+\b/g, "#");
  const titleWords = words(candidate.title);
  const stemWords = words(candidate.statement);
  const candidateWords = words(candidate.title + " " + candidate.statement);
  return history.find((old) => {
    const oldTitle = normalize(old.title).replace(/\b\d+\b/g, "#");
    if (stemWords.size >= 4 && stem === normalize(old.statement).replace(/\b\d+\b/g, "#")) return true;

    const oldStemWords = words(old.statement);
    const sharedStem = [...stemWords].filter((word) => oldStemWords.has(word)).length;
    if (sharedStem < 3) return false;
    if (titleWords.size >= 3 && title === oldTitle && sharedStem * 2 >= 0.7 * (stemWords.size + oldStemWords.size)) return true;
    const oldWords = words(old.title + " " + old.statement);
    const shared = [...candidateWords].filter((word) => oldWords.has(word)).length;
    if (shared >= 4 && shared === candidateWords.size && shared === oldWords.size) return true;
    return shared >= 5 && (2 * shared) / (candidateWords.size + oldWords.size) >= 0.8;
  });
}

export class RepeatedArenaQuestionError extends Error {
  constructor(previous: RecentArenaQuestion) {
    super(`Đề này gần trùng câu “${previous.title}” trong ${labels[previous.mode]}. Hãy thử một ý tưởng khác.`);
  }
}

export async function assertFreshArenaQuestion(db: HistoryDb, matchId: string, candidate: ArenaQuestionIdea) {
  const repeated = findSimilarArenaQuestion(candidate, await getRecentArenaQuestions(db, matchId));
  if (repeated) throw new RepeatedArenaQuestionError(repeated);
}
