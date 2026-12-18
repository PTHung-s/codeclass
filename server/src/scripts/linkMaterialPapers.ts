import { readFile } from "node:fs/promises";
import { PrismaClient } from "@prisma/client";
import { z } from "zod";

const prisma = new PrismaClient();

const manifest = z.array(z.object({
  collection: z.string().min(1),
  paperSlug: z.string().min(1),
  questions: z.array(z.object({
    number: z.number().int().positive(),
    title: z.string().min(1),
    page: z.number().int().positive(),
    problemTitle: z.string().min(1).optional(),
  })).min(1),
})).min(1);

function metadata(value: string | null): Record<string, unknown> {
  const parsed: unknown = JSON.parse(value || "{}");
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("Metadata must be an object");
  return parsed as Record<string, unknown>;
}

async function main() {
  const file = process.argv[2];
  if (!file) throw new Error("Usage: tsx src/scripts/linkMaterialPapers.ts <manifest.json>");
  const papers = manifest.parse(JSON.parse(await readFile(file, "utf8")));
  const totals = await prisma.$transaction(async (tx) => {
    const linked = new Set<string>();
    let count = 0;
    for (const paper of papers) {
      const collection = await tx.materialCollection.findUniqueOrThrow({
        where: { slug: paper.collection },
        include: { items: { orderBy: { orderIndex: "asc" } } },
      });
      const items = collection.items.map((item) => ({ ...item, info: metadata(item.metadata) }));
      const source = items.find((item) => item.type === "pdf" && item.info.slug === paper.paperSlug);
      if (!source) throw new Error(`Missing PDF ${paper.collection}/${paper.paperSlug}`);
      const numbers = new Set(paper.questions.map((question) => question.number));
      if (numbers.size !== paper.questions.length) throw new Error(`Repeated question number in ${paper.paperSlug}`);
      await tx.materialItem.update({ where: { id: source.id }, data: {
        metadata: JSON.stringify({ ...source.info, questions: paper.questions.map(({ number, title, page }) => ({ number, title, page })) }),
      } });

      let orderIndex = Math.max(0, ...items.map((item) => item.orderIndex));
      for (const question of paper.questions) {
        if (!question.problemTitle) continue;
        const matches = await tx.problem.findMany({
          where: { title: question.problemTitle },
          select: { id: true, status: true },
          take: 2,
        });
        if (matches.length !== 1) throw new Error(`Expected exactly one practice problem: ${question.problemTitle}`);
        const [problem] = matches;
        const existing = items.find((item) => item.type === "problem"
          && item.info.paperSlug === paper.paperSlug && item.info.questionNumber === question.number);
        if (existing && existing.problemId !== problem.id) throw new Error(`Question ${question.number} is already linked in ${paper.paperSlug}`);
        const title = source.info.year ? `${source.info.year} – Bài ${question.number}: ${question.title}` : `Bài ${question.number}: ${question.title}`;
        const data = {
          title,
          sourceUrl: source.sourceUrl,
          metadata: JSON.stringify({ ...existing?.info, year: source.info.year, paperSlug: paper.paperSlug, questionNumber: question.number, questionPage: question.page }),
        };
        if (existing) {
          await tx.materialItem.update({ where: { id: existing.id }, data });
        } else {
          await tx.materialItem.create({ data: { ...data, collectionId: collection.id, problemId: problem.id, type: "problem", orderIndex: ++orderIndex } });
        }
        if (problem.status === "published") linked.add(problem.id);
        count++;
      }
    }
    return { linked: linked.size, entries: count };
  }, { timeout: 30000 });
  console.log(`${papers.length} PDFs, ${totals.entries} question links, ${totals.linked} published practice problems`);
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
}).finally(() => prisma.$disconnect());
