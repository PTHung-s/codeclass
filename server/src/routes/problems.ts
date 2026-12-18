import { Router, Request, Response } from "express";
import { authenticate } from "../middleware/auth";
import { requireRole } from "../middleware/rbac";
import prisma from "../utils/prisma";
import { param, query, paginate, publicTestCases, sanitizeProblemForStudent, formatProblemPreview } from "../utils/routeHelpers";
import { importProblemPack, listBuiltInPacks, loadBuiltInPack } from "../services/problemPackService";
import { buildCpRoadmap, getProblemNeighbors } from "../services/cpRoadmapService";
import { normalizeCheckerType } from "../utils/judgeChecker";
import { formatTagLabel, getProblemMetaMap, normalizeTagKey } from "../utils/problemMeta";

const router = Router();

const TIER_TAGS = ["tầng 1", "tầng 2", "tầng 3", "tầng 4"];
const TIER_TAG_SET = new Set(TIER_TAGS);

const LIST_PROBLEM_SELECT = {
  id: true,
  title: true,
  shortDescription: true,
  difficulty: true,
  estimatedTime: true,
  status: true,
  skillId: true,
  timeLimitMs: true,
  memoryLimitMb: true,
  checkerType: true,
  createdAt: true,
  updatedAt: true,
  createdById: true,
  createdBy: { select: { id: true, fullName: true } },
  tags: { select: { tag: true } },
  materialItems: {
    take: 1,
    select: { collection: { select: { slug: true, title: true } } },
  },
  _count: { select: { problemSubmissions: true } },
} as const;

function dedupeInputTags(tags: unknown): string[] {
  if (!Array.isArray(tags)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of tags) {
    if (typeof raw !== "string") continue;
    const key = normalizeTagKey(raw);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(TIER_TAG_SET.has(key) ? key : formatTagLabel(raw));
  }
  return out;
}

async function resolveTagVariantMap(): Promise<Map<string, string[]>> {
  const rows = await prisma.problemTag.findMany({ select: { tag: true }, distinct: ["tag"] });
  const map = new Map<string, string[]>();
  for (const r of rows) {
    const key = normalizeTagKey(r.tag);
    if (!key) continue;
    let list = map.get(key);
    if (!list) {
      list = [];
      map.set(key, list);
    }
    list.push(r.tag);
  }
  return map;
}

function sanitizeProblemForList(
  problem: any,
  meta?: { testCount: number; hiddenTestCount: number; subtaskCount: number; hasSolution: boolean },
  solvedCount?: number,
) {
  let tier: number | null = null;
  const seen = new Set<string>();
  const cleanTags: { tag: string; label: string }[] = [];
  for (const row of problem.tags || []) {
    const key = normalizeTagKey(row.tag || "");
    if (!key) continue;
    const tierIdx = TIER_TAGS.indexOf(key);
    if (tierIdx >= 0) {
      if (tier === null || tierIdx + 1 < tier) tier = tierIdx + 1;
      continue;
    }
    if (seen.has(key)) continue;
    seen.add(key);
    cleanTags.push({ tag: key, label: formatTagLabel(row.tag) });
  }
  const { materialItems, ...rest } = problem;
  const materialCollection = materialItems?.[0]?.collection ?? null;
  return {
    ...rest,
    shortDescription: formatProblemPreview(problem.shortDescription),
    tags: cleanTags,
    tier,
    materialCollection,
    ...(meta ? {
      testCount: meta.testCount,
      hiddenTestCount: meta.hiddenTestCount,
      subtaskCount: meta.subtaskCount,
      hasSolution: meta.hasSolution,
    } : {}),
    ...(typeof solvedCount === "number" ? { solvedCount } : {}),
  };
}

function parseCsvParam(raw?: string): string[] {
  if (!raw) return [];
  return Array.from(
    new Set(
      raw
        .split(",")
        .map((s) => s.trim())
        .filter((s) => s.length > 0 && s !== "all"),
    ),
  );
}

async function buildProblemListWhere(req: Request): Promise<{ where: any; empty: boolean }> {
  const search = query(req, "search")?.trim();
  const difficulties = parseCsvParam(query(req, "difficulties") ?? query(req, "difficulty"));
  const tags = parseCsvParam(query(req, "tags") ?? query(req, "tag"));
  const tier = query(req, "tier")?.trim();
  const source = query(req, "source")?.trim();
  const solved = query(req, "solved")?.trim();
  const status = query(req, "status");
  const { role, userId } = req.user!;

  const where: any = {};
  const andClauses: any[] = [];

  if (role === "student") {
    where.status = "published";
  } else if (!status) {
    // GV: ẩn bài đã archive khỏi danh sách mặc định (xem lại qua ?status=archived)
    where.status = { not: "archived" };
  }

  if (status && role !== "student") {
    where.status = status;
  }

  if (search) {
    andClauses.push({
      OR: [
        { title: { contains: search } },
        { shortDescription: { contains: search } },
        { statement: { contains: search } },
      ],
    });
  }

  if (difficulties.length === 1) {
    where.difficulty = difficulties[0];
  } else if (difficulties.length > 1) {
    where.difficulty = { in: difficulties };
  }

  const normalizedTier = tier ? normalizeTagKey(tier) : "";
  const needsTagVariants =
    tags.length > 0 ||
    (normalizedTier && TIER_TAG_SET.has(normalizedTier)) ||
    source === "roadmap" ||
    source === "standalone";

  const variantMap = needsTagVariants ? await resolveTagVariantMap() : null;
  const allTierVariants = variantMap
    ? TIER_TAGS.flatMap((t) => variantMap.get(t) ?? [t])
    : TIER_TAGS;

  if (variantMap && tags.length > 0) {
    for (const rawTag of tags) {
      const key = normalizeTagKey(rawTag);
      const variants = variantMap.get(key);
      if (!variants || variants.length === 0) {
        return { where: {}, empty: true };
      }
      andClauses.push({ tags: { some: { tag: { in: variants } } } });
    }
  }

  if (normalizedTier && TIER_TAG_SET.has(normalizedTier) && variantMap) {
    const variants = variantMap.get(normalizedTier) ?? [normalizedTier];
    andClauses.push({ tags: { some: { tag: { in: variants } } } });
  }

  if (source === "roadmap") {
    andClauses.push({ tags: { some: { tag: { in: allTierVariants } } } });
  } else if (source === "materials") {
    andClauses.push({ materialItems: { some: {} } });
  } else if (source === "standalone") {
    andClauses.push({ materialItems: { none: {} } });
    andClauses.push({ tags: { none: { tag: { in: allTierVariants } } } });
  }

  if (solved === "solved" || solved === "attempted" || solved === "unsolved") {
    const subs = await prisma.problemSubmission.findMany({
      where: { studentId: userId },
      select: { problemId: true, passed: true },
    });
    const solvedSet = new Set<string>();
    const touchedSet = new Set<string>();
    for (const s of subs) {
      touchedSet.add(s.problemId);
      if (s.passed) solvedSet.add(s.problemId);
    }
    if (solved === "solved") {
      if (solvedSet.size === 0) return { where: {}, empty: true };
      andClauses.push({ id: { in: Array.from(solvedSet) } });
    } else if (solved === "attempted") {
      const attemptedOnly = Array.from(touchedSet).filter((id) => !solvedSet.has(id));
      if (attemptedOnly.length === 0) return { where: {}, empty: true };
      andClauses.push({ id: { in: attemptedOnly } });
    } else if (solved === "unsolved" && touchedSet.size > 0) {
      andClauses.push({ id: { notIn: Array.from(touchedSet) } });
    }
  }

  if (andClauses.length > 0) {
    where.AND = andClauses;
  }
  return { where, empty: false };
}

async function enrichProblemsPage(rows: any[]) {
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.id);
  const [metaMap, solvedRows] = await Promise.all([
    getProblemMetaMap(rows.map((r) => ({ id: r.id, updatedAt: r.updatedAt }))),
    prisma.problemSubmission.findMany({
      where: { problemId: { in: ids }, passed: true, student: { role: "student" } },
      select: { problemId: true, studentId: true },
      distinct: ["problemId", "studentId"],
    }),
  ]);
  const solvedCounts = new Map<string, number>();
  for (const s of solvedRows) {
    solvedCounts.set(s.problemId, (solvedCounts.get(s.problemId) || 0) + 1);
  }
  return rows.map((r) => sanitizeProblemForList(r, metaMap.get(r.id), solvedCounts.get(r.id) || 0));
}

router.get("/", authenticate, async (req: Request, res: Response) => {
  try {
    const sort = query(req, "sort")?.trim() || "default";
    // Opt-in pagination: only when page and/or limit is present (keeps legacy array clients working).
    const pg = paginate(req, { defaultLimit: 30, maxLimit: 100 });
    const { where, empty } = await buildProblemListWhere(req);
    if (empty) {
      res.json(pg.hasPagination ? pg.envelope("problems", [], 0) : []);
      return;
    }

    if (sort === "difficulty" || sort === "difficulty_desc") {
      const allRows = await prisma.problem.findMany({
        where,
        select: LIST_PROBLEM_SELECT,
      });
      const rank: Record<string, number> = { easy: 1, medium: 2, hard: 3 };
      const dir = sort === "difficulty_desc" ? -1 : 1;
      allRows.sort(
        (a, b) =>
          dir * ((rank[a.difficulty] ?? 99) - (rank[b.difficulty] ?? 99)) ||
          a.title.localeCompare(b.title, "vi"),
      );
      const total = allRows.length;
      const sliced = pg.hasPagination ? allRows.slice(pg.skip, pg.skip + pg.limit) : allRows;
      const mapped = pg.hasPagination ? await enrichProblemsPage(sliced) : sliced.map((r) => sanitizeProblemForList(r));
      res.json(pg.hasPagination ? pg.envelope("problems", mapped, total) : mapped);
      return;
    }

    const orderBy: any =
      sort === "title_asc"
        ? [{ title: "asc" }]
        : sort === "title_desc"
          ? [{ title: "desc" }]
          : sort === "time_asc"
            ? [{ estimatedTime: "asc" }, { createdAt: "desc" }]
            : sort === "time_desc"
              ? [{ estimatedTime: "desc" }, { createdAt: "desc" }]
              : sort === "oldest"
                ? [{ createdAt: "asc" }]
                : [{ createdAt: "desc" }];

    const [problems, total] = await Promise.all([
      prisma.problem.findMany({
        where,
        select: LIST_PROBLEM_SELECT,
        orderBy,
        ...pg.clause,
      }),
      pg.hasPagination ? prisma.problem.count({ where }) : Promise.resolve(0),
    ]);

    if (pg.hasPagination) {
      const mapped = await enrichProblemsPage(problems);
      res.json(pg.envelope("problems", mapped, total));
      return;
    }

    res.json(problems.map((r) => sanitizeProblemForList(r)));
  } catch {
    res.status(500).json({ error: "Failed to fetch problems" });
  }
});

router.post("/", authenticate, requireRole("admin", "teacher"), async (req: Request, res: Response) => {
  try {
    const {
      title, shortDescription, statement, difficulty, estimatedTime,
      starterCode, sampleInput, sampleOutput, requirementsText, rubric,
      hints, teacherSolution, tags, status,
      timeLimitMs, memoryLimitMb, checkerType,
    } = req.body;

    if (!title) {
      res.status(400).json({ error: "Title is required" });
      return;
    }

    const safeTimeLimit = Number.isFinite(Number(timeLimitMs))
      ? Math.max(500, Math.min(10_000, Math.round(Number(timeLimitMs))))
      : 2000;
    const safeMemoryLimit = Number.isFinite(Number(memoryLimitMb))
      ? Math.max(64, Math.min(512, Math.round(Number(memoryLimitMb))))
      : 256;

    const problem = await prisma.problem.create({
      data: {
        title,
        shortDescription,
        statement,
        difficulty: difficulty || "easy",
        estimatedTime,
        starterCode,
        sampleInput,
        sampleOutput,
        requirementsText,
        rubric,
        hints,
        teacherSolution,
        timeLimitMs: safeTimeLimit,
        memoryLimitMb: safeMemoryLimit,
        checkerType: normalizeCheckerType(checkerType),
        status: status || "draft",
        createdById: req.user!.userId,
        tags: tags && Array.isArray(tags)
          ? { create: dedupeInputTags(tags).map((tag) => ({ tag })) }
          : undefined,
      },
      include: { tags: true },
    });

    res.status(201).json(problem);
  } catch {
    res.status(500).json({ error: "Failed to create problem" });
  }
});

// ─── Global Problem Bank Tags, Tiers & Source Counts ───
router.get("/tags", authenticate, async (req: Request, res: Response) => {
  try {
    const status = query(req, "status");
    const { role } = req.user!;
    const where: any =
      role === "student"
        ? { status: "published" }
        : status
          ? { status }
          : { status: { not: "archived" } };

    const problems = await prisma.problem.findMany({
      where,
      select: {
        difficulty: true,
        tags: { select: { tag: true } },
        _count: { select: { materialItems: true } },
      },
    });

    const difficulties = { easy: 0, medium: 0, hard: 0 };
    const sources = { roadmap: 0, materials: 0, standalone: 0 };
    const tagMap = new Map<string, { count: number; variants: Map<string, number> }>();
    const tierMap = new Map<string, number>(TIER_TAGS.map((t) => [t, 0]));

    for (const p of problems) {
      if (p.difficulty === "easy") difficulties.easy++;
      else if (p.difficulty === "hard") difficulties.hard++;
      else difficulties.medium++;

      let inRoadmap = false;
      const inMaterials = (p._count?.materialItems ?? 0) > 0;
      const seen = new Set<string>();
      for (const row of p.tags) {
        const raw = row.tag.normalize("NFC").trim().replace(/\s+/g, " ");
        const key = normalizeTagKey(raw);
        if (!key || seen.has(key)) continue;
        seen.add(key);
        if (TIER_TAG_SET.has(key)) {
          inRoadmap = true;
          tierMap.set(key, (tierMap.get(key) || 0) + 1);
        } else {
          let entry = tagMap.get(key);
          if (!entry) {
            entry = { count: 0, variants: new Map() };
            tagMap.set(key, entry);
          }
          entry.count += 1;
          entry.variants.set(raw, (entry.variants.get(raw) || 0) + 1);
        }
      }
      if (inRoadmap) sources.roadmap++;
      if (inMaterials) sources.materials++;
      if (!inRoadmap && !inMaterials) sources.standalone++;
    }

    const tiers = TIER_TAGS.map((tag) => ({ tag, count: tierMap.get(tag) || 0 })).filter((x) => x.count > 0);
    const tags = Array.from(tagMap.entries())
      .map(([tag, info]) => {
        // Pick the best-formatted display label (prefer mixed-case variant, then most frequent).
        const ranked = Array.from(info.variants.entries()).sort((a, b) => {
          const aMixed = a[0] !== a[0].toLocaleLowerCase("vi") && a[0] !== a[0].toLocaleUpperCase("vi") ? 1 : 0;
          const bMixed = b[0] !== b[0].toLocaleLowerCase("vi") && b[0] !== b[0].toLocaleUpperCase("vi") ? 1 : 0;
          if (aMixed !== bMixed) return bMixed - aMixed;
          return b[1] - a[1];
        });
        const label = formatTagLabel(ranked[0]?.[0] ?? tag);
        return { tag, label, count: info.count };
      })
      .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, "vi"))
      .slice(0, 120);

    res.json({ total: problems.length, difficulties, tiers, sources, tags });
  } catch {
    res.status(500).json({ error: "Không thể tải danh sách chủ đề" });
  }
});

// ─── Pick a Random Matching Problem ───
router.get("/random", authenticate, async (req: Request, res: Response) => {
  try {
    const { where, empty } = await buildProblemListWhere(req);
    if (empty) {
      res.status(404).json({ error: "Không có đề bài phù hợp" });
      return;
    }
    const count = await prisma.problem.count({ where });
    if (count === 0) {
      res.status(404).json({ error: "Không có đề bài phù hợp" });
      return;
    }
    const skip = Math.floor(Math.random() * count);
    const picked = await prisma.problem.findFirst({ where, select: { id: true }, skip });
    if (!picked) {
      res.status(404).json({ error: "Không có đề bài phù hợp" });
      return;
    }
    res.json({ id: picked.id });
  } catch {
    res.status(500).json({ error: "Không thể chọn đề ngẫu nhiên" });
  }
});

// ─── CP Roadmap (4 Tiers across 190+ problems) ───
router.get("/roadmap", authenticate, async (req: Request, res: Response) => {
  try {
    const { userId, role } = req.user!;
    const studentId = query(req, "studentId")?.trim();
    if (studentId) {
      if (!["admin", "teacher", "teaching_assistant"].includes(role)) {
        res.status(403).json({ error: "Bạn không có quyền xem tiến độ của học sinh khác." });
        return;
      }
      const student = await prisma.user.findFirst({
        where: { id: studentId, role: "student", status: "active" },
        select: { id: true },
      });
      if (!student) {
        res.status(404).json({ error: "Không tìm thấy học sinh." });
        return;
      }
    }
    const roadmap = await buildCpRoadmap(studentId || userId, studentId ? "student" : role);
    res.json(roadmap);
  } catch (err) {
    console.error("cp roadmap error:", err);
    res.status(500).json({ error: "Không thể tải lộ trình CP" });
  }
});

// ─── Prev / Next Neighbor Navigation for a Problem ───
router.get("/:id/neighbors", authenticate, async (req: Request, res: Response) => {
  try {
    const id = param(req, "id");
    const neighbors = await getProblemNeighbors(id, req.user!.role);
    if (!neighbors) {
      res.status(404).json({ error: "Problem not found" });
      return;
    }
    res.json(neighbors);
  } catch {
    res.status(500).json({ error: "Không thể tải bài kế tiếp" });
  }
});

// ─── Teacher: danh sách & import gói đề lập trình thi đấu ───
router.get("/packs", authenticate, requireRole("admin", "teacher"), async (_req: Request, res: Response) => {
  try {
    const packs = await listBuiltInPacks();
    res.json({ packs });
  } catch {
    res.status(500).json({ error: "Không thể tải danh sách gói đề" });
  }
});

router.post("/import-pack", authenticate, requireRole("admin", "teacher"), async (req: Request, res: Response) => {
  try {
    const { packId, packIds, pack, mode, publish } = req.body || {};
    const importMode = mode === "upsert" ? "upsert" : "skip";
    const shouldPublish = publish !== false;
    const authorId = req.user!.userId;

    const results = [];
    if (Array.isArray(packIds) && packIds.length > 0) {
      for (const pid of packIds) {
        if (typeof pid !== "string") continue;
        const loaded = loadBuiltInPack(pid);
        results.push(await importProblemPack(loaded, authorId, { mode: importMode, publish: shouldPublish }));
      }
    } else if (typeof packId === "string" && packId.trim()) {
      const loaded = loadBuiltInPack(packId.trim());
      results.push(await importProblemPack(loaded, authorId, { mode: importMode, publish: shouldPublish }));
    } else if (pack) {
      results.push(await importProblemPack(pack, authorId, { mode: importMode, publish: shouldPublish }));
    } else {
      res.status(400).json({ error: "Cần truyền packId, packIds hoặc nội dung gói đề JSON (pack)" });
      return;
    }

    const summary = results.reduce(
      (acc, r) => ({
        total: acc.total + r.total,
        created: acc.created + r.created,
        updated: acc.updated + r.updated,
        skipped: acc.skipped + r.skipped,
      }),
      { total: 0, created: 0, updated: 0, skipped: 0 },
    );

    res.json({ ok: true, results, summary });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || "Import gói đề thất bại" });
  }
});

// ─── Teacher: quản lý bộ test của đề ───
router.get("/:id/tests", authenticate, requireRole("admin", "teacher"), async (req: Request, res: Response) => {
  try {
    const id = param(req, "id");
    const problem = await prisma.problem.findUnique({ where: { id }, select: { testCases: true } });
    if (!problem) {
      res.status(404).json({ error: "Problem not found" });
      return;
    }
    let tests: unknown = [];
    try { tests = JSON.parse(problem.testCases || "[]"); } catch { /* giữ [] */ }
    res.json(Array.isArray(tests) ? tests : []);
  } catch {
    res.status(500).json({ error: "Failed to fetch tests" });
  }
});

router.put("/:id/tests", authenticate, requireRole("admin", "teacher"), async (req: Request, res: Response) => {
  try {
    const id = param(req, "id");
    const problem = await prisma.problem.findUnique({ where: { id }, select: { id: true } });
    if (!problem) {
      res.status(404).json({ error: "Problem not found" });
      return;
    }

    const incoming = req.body?.tests;
    if (!Array.isArray(incoming)) {
      res.status(400).json({ error: "tests phải là một mảng" });
      return;
    }
    if (incoming.length > 200) {
      res.status(400).json({ error: "Tối đa 200 test mỗi bài" });
      return;
    }

    const cleaned = [];
    for (const t of incoming) {
      if (!t || typeof t.input !== "string" || typeof t.output !== "string") {
        res.status(400).json({ error: "Mỗi test cần đủ input và output (kiểu chuỗi)" });
        return;
      }
      if (t.input.length > 250_000 || t.output.length > 250_000) {
        res.status(400).json({ error: "Một test không được vượt quá 250KB" });
        return;
      }
      cleaned.push({
        input: t.input.replace(/\r\n/g, "\n"),
        output: String(t.output).replace(/\r\n/g, "\n").replace(/\n+$/, "") ,
        hidden: Boolean(t.hidden),
        ...(typeof t.subtask === "number" && Number.isFinite(t.subtask) && t.subtask > 0
          ? { subtask: Math.floor(t.subtask) }
          : {}),
        ...(typeof t.points === "number" && Number.isFinite(t.points) && t.points > 0
          ? { points: t.points }
          : {}),
      });
    }

    await prisma.problem.update({
      where: { id },
      data: { testCases: JSON.stringify(cleaned) },
    });

    res.json({ ok: true, count: cleaned.length });
  } catch {
    res.status(500).json({ error: "Failed to save tests" });
  }
});

router.get("/:id", authenticate, async (req: Request, res: Response) => {
  try {
    const id = param(req, "id");
    const problem = await prisma.problem.findUnique({
      where: { id },
      include: {
        createdBy: { select: { id: true, fullName: true } },
        tags: { select: { tag: true } },
      },
    });

    if (!problem) {
      res.status(404).json({ error: "Problem not found" });
      return;
    }

    if (req.user!.role === "student" && problem.status !== "published") {
      res.status(403).json({ error: "Access denied" });
      return;
    }

    if (req.user!.role === "student") {
      res.json(sanitizeProblemForStudent(problem, true));
      return;
    }

    res.json(problem);
  } catch {
    res.status(500).json({ error: "Failed to fetch problem" });
  }
});

router.patch("/:id", authenticate, requireRole("admin", "teacher"), async (req: Request, res: Response) => {
  try {
    const id = param(req, "id");
    const problem = await prisma.problem.findUnique({ where: { id } });

    if (!problem) {
      res.status(404).json({ error: "Problem not found" });
      return;
    }

    if (req.user!.role !== "admin" && problem.createdById !== req.user!.userId) {
      res.status(403).json({ error: "Only the creator can edit" });
      return;
    }

    const {
      title, shortDescription, statement, difficulty, estimatedTime,
      starterCode, sampleInput, sampleOutput, requirementsText, rubric,
      hints, teacherSolution, tags, status,
      timeLimitMs, memoryLimitMb, checkerType,
    } = req.body;

    if (tags !== undefined) {
      await prisma.problemTag.deleteMany({ where: { problemId: id } });
    }

    const updated = await prisma.problem.update({
      where: { id },
      data: {
        ...(title !== undefined && { title }),
        ...(shortDescription !== undefined && { shortDescription }),
        ...(statement !== undefined && { statement }),
        ...(difficulty !== undefined && { difficulty }),
        ...(estimatedTime !== undefined && { estimatedTime }),
        ...(starterCode !== undefined && { starterCode }),
        ...(sampleInput !== undefined && { sampleInput }),
        ...(sampleOutput !== undefined && { sampleOutput }),
        ...(requirementsText !== undefined && { requirementsText }),
        ...(rubric !== undefined && { rubric }),
        ...(hints !== undefined && { hints }),
        ...(teacherSolution !== undefined && { teacherSolution }),
        ...(timeLimitMs !== undefined && Number.isFinite(Number(timeLimitMs)) && {
          timeLimitMs: Math.max(500, Math.min(10_000, Math.round(Number(timeLimitMs)))),
        }),
        ...(memoryLimitMb !== undefined && Number.isFinite(Number(memoryLimitMb)) && {
          memoryLimitMb: Math.max(64, Math.min(512, Math.round(Number(memoryLimitMb)))),
        }),
        ...(checkerType !== undefined && { checkerType: normalizeCheckerType(checkerType) }),
        ...(status !== undefined && { status }),
        ...(tags !== undefined && {
          tags: { create: dedupeInputTags(tags).map((tag) => ({ tag })) },
        }),
      },
      include: { tags: true },
    });

    res.json(updated);
  } catch {
    res.status(500).json({ error: "Failed to update problem" });
  }
});

router.delete("/:id", authenticate, requireRole("admin", "teacher"), async (req: Request, res: Response) => {
  try {
    const id = param(req, "id");
    const problem = await prisma.problem.findUnique({ where: { id } });

    if (!problem) {
      res.status(404).json({ error: "Problem not found" });
      return;
    }

    if (req.user!.role !== "admin" && problem.createdById !== req.user!.userId) {
      res.status(403).json({ error: "Only the creator can delete" });
      return;
    }

    await prisma.problem.update({ where: { id }, data: { status: "archived" } });
    res.json({ message: "Problem archived" });
  } catch {
    res.status(500).json({ error: "Failed to delete problem" });
  }
});

export default router;
