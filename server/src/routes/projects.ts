import { Router, type Request, type Response } from "express";
import { authenticate } from "../middleware/auth";
import prisma from "../utils/prisma";
import { awardTokens } from "../utils/tokens";
import { awardXp } from "../utils/xpLedger";
import { isStaffRole, presentUserForViewer } from "../utils/userPresentation";
import {
  getProjectById,
  getStageById,
  PROJECT_CATALOG,
  UPCOMING_BLUEPRINTS,
} from "../services/projectStudio/catalog";
import { buildInitialPreview, runProjectStage } from "../services/projectStudio/runner";
import {
  ASCENSION_TIERS,
  BOT_SPEED_TIERS,
  buildIslandProjectShim,
  buildIslandStageDefFromFarm,
  clampTier,
  computeOfflinePending,
  computeSpecialtyType,
  DECOR_CATALOG,
  DEPLOY_SHIFT_COOLDOWN_MS,
  ENERGY_TIERS,
  getSquadBonus,
  getTodayKey,
  getWeekKey,
  HAND_HARVEST_COINS,
  HAND_HARVEST_COOLDOWN_MS,
  HAND_HARVEST_DAILY_LIMIT,
  MAX_ISLAND_REPLAY_BYTES,
  MAX_STREAK_SHIELDS,
  parseDecorList,
  parseInventory,
  parseStringList,
  PLOT_TIERS,
  SEED_TIERS,
  serializeIslandPayload,
  STREAK_SHIELD_COST,
} from "../services/projectStudio/island";
import {
  applyTileAction,
  createStarterFarm,
  expandPersistedFarm,
  materializeFarm,
  parseFarmState,
  worldStateToPersistedFarm,
} from "../services/projectStudio/islandFarm";
import {
  bundleModulesForRun,
  getMachineLevels,
  parseModulesState,
} from "../services/projectStudio/machines";
import { getDailyModifierForDay } from "../services/projectStudio/dailyChallenge";
import { getDailyHotCrop } from "../services/projectStudio/marketOrders";
import { getActiveEventSummary, recordEventContribution } from "../services/projectStudio/worldEvents";
import { registerProjectEventRoutes } from "./projectsEvents";
import { registerProjectSocialRoutes } from "./projectsSocial";
import {
  addNpcPoints,
  advanceQuests,
  buildMasteryMilestones,
  ensureDailyAndWeeklyQuests,
  grantRelic,
  recordBestiaryEntries,
  touchIslandStreak,
} from "../services/projectStudio/islandProgress";
import {
  HEART_THRESHOLDS,
  isValidNpcId,
  LIGHTHOUSE_RELICS,
  NPC_CATALOG,
  NPC_ORDER,
  STORY_INTRO_SLIDES,
} from "../services/projectStudio/npcs";
import {
  BESTIARY_MILESTONES,
  getActiveWeather,
  isWeekendIct,
  MUTATION_CATALOG,
  MUTATION_ORDER,
  triggerWeatherOverride,
  WEATHER_CATALOG,
  WEATHER_ORDER,
  type WeatherId,
} from "../services/projectStudio/weather";
import { ENABLED_CONTENT_TIERS, type ReplayEvent, type StudioLanguage, type WorldState } from "../services/projectStudio/types";
import {
  getIslandProgressionState,
  getPassedStageIds,
  isSpeciesUnlockedForIsland,
  isStageUnlocked,
  NPC_REQUIRED_TIER,
  parseIntInRange,
} from "../services/projectStudio/progression";

const router = Router();
const MAX_REPLAY_BYTES = 140_000;

function normalizeLang(raw: unknown): StudioLanguage {
  return raw === "cpp" ? "cpp" : "python";
}

/** GET /api/projects — list all projects + viewer progress + upcoming blueprints. */
router.get("/", authenticate, async (req: Request, res: Response) => {
  try {
    const userId = req.user!.userId;
    const rows = await prisma.projectProgress.findMany({
      where: { userId },
      select: { projectId: true, stageId: true, passed: true, stars: true, bestScore: true },
    });
    const byProject = new Map<string, typeof rows>();
    for (const r of rows) {
      const list = byProject.get(r.projectId) ?? [];
      list.push(r);
      byProject.set(r.projectId, list);
    }

    const totalPlayersRaw = await prisma.projectProgress.groupBy({
      by: ["projectId", "userId"],
      where: { passed: true },
    });
    const playersCount = new Map<string, number>();
    for (const g of totalPlayersRaw) {
      playersCount.set(g.projectId, (playersCount.get(g.projectId) ?? 0) + 1);
    }

    const dailyModifier = getDailyModifierForDay();
    const eventSummaries = await Promise.all(
      PROJECT_CATALOG.map((p) => getActiveEventSummary(userId, p.id).catch(() => null)),
    );

    const projects = PROJECT_CATALOG.map((p, idx) => {
      const pRows = byProject.get(p.id) ?? [];
      const cleared = pRows.filter((r) => r.passed).length;
      const earnedStars = pRows.reduce((acc, r) => acc + r.stars, 0);
      return {
        id: p.id,
        slug: p.slug,
        title: p.title,
        tagline: p.tagline,
        description: p.description,
        worldKind: p.worldKind,
        themePackId: p.themePackId,
        difficulty: p.difficulty,
        concepts: p.concepts,
        estimatedMinutes: p.estimatedMinutes,
        badgeText: p.badgeText,
        coverImage: p.coverImage,
        stageCount: p.stages.length,
        maxStars: p.stages.length * 3,
        clearedStages: cleared,
        earnedStars,
        activePlayers: playersCount.get(p.id) ?? 0,
        activeEvent: eventSummaries[idx] ?? null,
        dailyModifier,
      };
    });

    res.json({ projects, upcoming: UPCOMING_BLUEPRINTS });
  } catch (err) {
    console.error("[projects] list error:", err);
    res.status(500).json({ error: "Không tải được danh sách dự án." });
  }
});

/** GET /api/projects/:projectId — full project definition + visible map previews + saved progress. */
router.get("/:projectId", authenticate, async (req: Request, res: Response) => {
  try {
    const project = getProjectById(String(req.params.projectId || ""));
    if (!project) {
      res.status(404).json({ error: "Không tìm thấy dự án." });
      return;
    }

    const userId = req.user!.userId;
    const progressRows = await prisma.projectProgress.findMany({
      where: { userId, projectId: project.id },
      select: {
        stageId: true,
        language: true,
        code: true,
        passed: true,
        stars: true,
        bestScore: true,
        bestSteps: true,
        attempts: true,
        completedAt: true,
        updatedAt: true,
      },
    });
    const byStage = new Map(progressRows.map((r) => [r.stageId, r]));

    const passedStageIds = new Set(progressRows.filter((r) => r.passed).map((r) => r.stageId));
    const viewerRole = req.user!.role;
    const enabledStages = project.stages.filter((s) => ENABLED_CONTENT_TIERS.has(s.difficultyTier ?? (s.index <= 3 ? "basic" : "intermediate")));
    const stages = enabledStages.map((s) => {
      const pr = byStage.get(s.id);
      const hiddenCount = s.cases.filter((c) => c.hidden).length;
      const unlockCheck = isStageUnlocked(project, s, passedStageIds, viewerRole);
      const locked = !unlockCheck.ok;
      return {
        id: s.id,
        index: s.index,
        title: s.title,
        subtitle: s.subtitle,
        concepts: s.concepts,
        difficultyTier: s.difficultyTier ?? (s.index <= 3 ? "basic" : "intermediate"),
        locked,
        lockReason: unlockCheck.reason ?? null,
        goalText: s.goalText,
        rules: s.rules,
        hints: locked ? [] : s.hints,
        apiDocs: s.apiDocs,
        allowTeleport: Boolean(s.allowTeleport),
        maxCommands: s.maxCommands,
        rewardXp: s.rewardXp,
        rewardTokens: s.rewardTokens,
        ranked: Boolean(s.ranked),
        hiddenCaseCount: hiddenCount,
        starterPython: locked ? "" : s.starterPython,
        starterCpp: locked ? "" : s.starterCpp,
        initialState: buildInitialPreview(project, s),
        progress: pr
          ? {
              language: normalizeLang(pr.language),
              code: pr.code,
              passed: pr.passed,
              stars: pr.stars,
              bestScore: pr.bestScore,
              bestSteps: pr.bestSteps,
              attempts: pr.attempts,
              completedAt: pr.completedAt,
              updatedAt: pr.updatedAt,
            }
          : null,
      };
    });

    res.json({
      project: {
        id: project.id,
        slug: project.slug,
        title: project.title,
        tagline: project.tagline,
        description: project.description,
        worldKind: project.worldKind,
        themePackId: project.themePackId,
        difficulty: project.difficulty,
        concepts: project.concepts,
        estimatedMinutes: project.estimatedMinutes,
        badgeText: project.badgeText,
        coverImage: project.coverImage,
      },
      stages,
    });
  } catch (err) {
    console.error("[projects] detail error:", err);
    res.status(500).json({ error: "Không tải được chi tiết dự án." });
  }
});

/** PUT /api/projects/:projectId/stages/:stageId/draft — save student code draft. */
router.put("/:projectId/stages/:stageId/draft", authenticate, async (req: Request, res: Response) => {
  try {
    const project = getProjectById(String(req.params.projectId || ""));
    if (!project) {
      res.status(404).json({ error: "Không tìm thấy dự án." });
      return;
    }
    const stage = getStageById(project, String(req.params.stageId || ""));
    if (!stage) {
      res.status(404).json({ error: "Không tìm thấy màn chơi." });
      return;
    }
    const language = normalizeLang(req.body?.language);
    const code = String(req.body?.code ?? "");
    if (code.length > 32_000) {
      res.status(400).json({ error: "Mã nguồn vượt quá 32 KB." });
      return;
    }
    const userId = req.user!.userId;
    const passedIds = await getPassedStageIds(userId, project.id);
    const unlock = isStageUnlocked(project, stage, passedIds, req.user!.role);
    if (!unlock.ok) {
      res.status(403).json({ error: unlock.reason || "Màn chơi chưa được mở khóa." });
      return;
    }
    await prisma.projectProgress.upsert({
      where: { userId_projectId_stageId: { userId, projectId: project.id, stageId: stage.id } },
      create: { userId, projectId: project.id, stageId: stage.id, language, code },
      update: { language, code },
    });
    res.json({ ok: true });
  } catch (err) {
    console.error("[projects] draft save error:", err);
    res.status(500).json({ error: "Không lưu được bản nháp." });
  }
});

/** POST /api/projects/:projectId/stages/:stageId/run — run or submit student code. */
router.post("/:projectId/stages/:stageId/run", authenticate, async (req: Request, res: Response) => {
  try {
    const project = getProjectById(String(req.params.projectId || ""));
    if (!project) {
      res.status(404).json({ error: "Không tìm thấy dự án." });
      return;
    }
    const stage = getStageById(project, String(req.params.stageId || ""));
    if (!stage) {
      res.status(404).json({ error: "Không tìm thấy màn chơi." });
      return;
    }

    const userId = req.user!.userId;
    const passedIds = await getPassedStageIds(userId, project.id);
    const unlock = isStageUnlocked(project, stage, passedIds, req.user!.role);
    if (!unlock.ok) {
      res.status(403).json({ error: unlock.reason || "Màn chơi chưa được mở khóa." });
      return;
    }

    const language = normalizeLang(req.body?.language);
    const code = String(req.body?.code ?? "");
    const mode: "run" | "submit" = req.body?.mode === "submit" ? "submit" : "run";

    const result = await runProjectStage({ project, stage, language, code, mode });
    let rewardAwarded = { xp: 0, tokens: 0, isNewBest: false, isFirstClear: false };

    // Always persist latest draft & attempt count when student submits (or saves on run)
    if (mode === "submit" && result.status !== "empty" && result.status !== "blocked") {
      const txRes = await prisma.$transaction(async (tx) => {
        const existing = await tx.projectProgress.findUnique({
          where: { userId_projectId_stageId: { userId, projectId: project.id, stageId: stage.id } },
        });
        const wasPassed = Boolean(existing?.passed);
        const isBetter =
          result.passed &&
          (!wasPassed ||
            result.score > (existing?.bestScore ?? 0) ||
            (result.score === (existing?.bestScore ?? 0) && result.steps > 0 && (existing?.bestSteps === 0 || result.steps < (existing?.bestSteps ?? 999999))));

        let replayJson: string | undefined;
        if (isBetter) {
          const serialized = JSON.stringify(result.events);
          if (serialized.length <= MAX_REPLAY_BYTES) replayJson = serialized;
        }

        await tx.projectProgress.upsert({
          where: { userId_projectId_stageId: { userId, projectId: project.id, stageId: stage.id } },
          create: {
            userId,
            projectId: project.id,
            stageId: stage.id,
            language,
            code,
            passed: result.passed,
            stars: result.stars,
            bestScore: result.passed ? result.score : 0,
            bestSteps: result.passed ? result.steps : 0,
            bestCode: result.passed ? code : null,
            bestLanguage: result.passed ? language : null,
            bestReplayJson: replayJson ?? null,
            attempts: 1,
            completedAt: result.passed ? new Date() : null,
          },
          update: {
            language,
            code,
            attempts: { increment: 1 },
            ...(result.passed
              ? {
                  passed: true,
                  stars: Math.max(existing?.stars ?? 0, result.stars),
                  completedAt: existing?.completedAt ?? new Date(),
                  ...(isBetter
                    ? {
                        bestScore: result.score,
                        bestSteps: result.steps,
                        bestCode: code,
                        bestLanguage: language,
                        ...(replayJson !== undefined ? { bestReplayJson: replayJson } : {}),
                      }
                    : {}),
                }
              : {}),
          },
        });
        return { wasPassed, isBetter };
      });
      const wasPassed = txRes.wasPassed;
      const isBetter = txRes.isBetter;

      if (result.passed && !wasPassed) {
        const refId = `${project.id}:${stage.id}`;
        const [xpOk, tokRes] = await Promise.all([
          stage.rewardXp > 0
            ? awardXp(userId, stage.rewardXp, {
                reason: "project_stage_clear",
                description: `Hoàn thành ${project.title} — ${stage.title}`,
                refType: "project_stage",
                refId,
              })
            : Promise.resolve(false),
          stage.rewardTokens > 0
            ? awardTokens(userId, stage.rewardTokens, {
                reason: "project_stage_clear",
                description: `Hoàn thành ${project.title} — ${stage.title}`,
                refType: "project_stage",
                refId,
              })
            : Promise.resolve({ awarded: false, amount: 0, balance: 0 }),
        ]);
        rewardAwarded = {
          xp: xpOk ? stage.rewardXp : 0,
          tokens: tokRes.awarded ? stage.rewardTokens : 0,
          isNewBest: true,
          isFirstClear: true,
        };
      } else if (isBetter) {
        rewardAwarded.isNewBest = true;
      }
    }

    res.json({ ...result, reward: rewardAwarded });
    if (mode === "submit" && result.passed && req.user!.role === "student") {
      import("../services/dailyStudyPlan")
        .then(({ autoCompleteDailyStudyItems }) =>
          autoCompleteDailyStudyItems(userId, { projectId: project.id, projectStageId: stage.id }),
        )
        .catch(() => {});
    }
  } catch (err) {
    console.error("[projects] run error:", err);
    res.status(500).json({ error: "Không chạy được mã nguồn dự án." });
  }
});

/** GET /api/projects/:projectId/stages/:stageId/leaderboard — top passed entries (masked for students). */
router.get("/:projectId/stages/:stageId/leaderboard", authenticate, async (req: Request, res: Response) => {
  try {
    const project = getProjectById(String(req.params.projectId || ""));
    if (!project) {
      res.status(404).json({ error: "Không tìm thấy dự án." });
      return;
    }
    const stage = getStageById(project, String(req.params.stageId || ""));
    if (!stage) {
      res.status(404).json({ error: "Không tìm thấy màn chơi." });
      return;
    }
    const viewerRole = req.user!.role;
    const passedIds = await getPassedStageIds(req.user!.userId, project.id);
    const unlock = isStageUnlocked(project, stage, passedIds, viewerRole);
    if (!unlock.ok) {
      res.status(403).json({ error: unlock.reason || "Màn chơi chưa được mở khóa." });
      return;
    }
    const rows = await prisma.projectProgress.findMany({
      where: {
        projectId: project.id,
        stageId: stage.id,
        passed: true,
        user: { role: "student", status: "active" },
      },
      orderBy: [{ bestScore: "desc" }, { bestSteps: "asc" }, { completedAt: "asc" }],
      take: 15,
      select: {
        id: true,
        userId: true,
        stars: true,
        bestScore: true,
        bestSteps: true,
        bestLanguage: true,
        completedAt: true,
        bestReplayJson: true,
        user: {
          select: {
            fullName: true,
            nickname: true,
            role: true,
            avatarUrl: true,
            selectedMascot: true,
          },
        },
      },
    });

    const entries = rows.map((r, idx) => {
      const safeUser = presentUserForViewer(r.user, viewerRole);
      return {
        id: r.id,
        rank: idx + 1,
        userId: r.userId,
        displayName: safeUser?.fullName ?? "Học viên",
        avatarUrl: r.user.avatarUrl,
        selectedMascot: r.user.selectedMascot,
        stars: r.stars,
        score: r.bestScore,
        steps: r.bestSteps,
        language: normalizeLang(r.bestLanguage),
        completedAt: r.completedAt,
        hasReplay: Boolean(r.bestReplayJson),
      };
    });

    res.json({ entries });
  } catch (err) {
    console.error("[projects] leaderboard error:", err);
    res.status(500).json({ error: "Không tải được bảng xếp hạng." });
  }
});

/** GET /api/projects/:projectId/stages/:stageId/replay/:entryId — watch a verified replay (no source code leaked). */
router.get("/:projectId/stages/:stageId/replay/:entryId", authenticate, async (req: Request, res: Response) => {
  try {
    const project = getProjectById(String(req.params.projectId || ""));
    if (!project) {
      res.status(404).json({ error: "Không tìm thấy dự án." });
      return;
    }
    const stage = getStageById(project, String(req.params.stageId || ""));
    if (!stage) {
      res.status(404).json({ error: "Không tìm thấy màn chơi." });
      return;
    }
    const passedIds = await getPassedStageIds(req.user!.userId, project.id);
    const unlock = isStageUnlocked(project, stage, passedIds, req.user!.role);
    if (!unlock.ok) {
      res.status(403).json({ error: unlock.reason || "Màn chơi chưa được mở khóa." });
      return;
    }
    const entryId = String(req.params.entryId || "");
    const row = await prisma.projectProgress.findFirst({
      where: { id: entryId, projectId: project.id, stageId: stage.id, passed: true },
      select: {
        id: true,
        userId: true,
        bestScore: true,
        bestSteps: true,
        stars: true,
        bestLanguage: true,
        bestReplayJson: true,
        bestCode: true,
        user: {
          select: { fullName: true, nickname: true, role: true, avatarUrl: true, selectedMascot: true },
        },
      },
    });
    if (!row || !row.bestReplayJson) {
      res.status(404).json({ error: "Không tìm thấy bản phát lại." });
      return;
    }
    const viewerRole = req.user!.role;
    const staff = isStaffRole(viewerRole);
    const safeUser = presentUserForViewer(row.user, viewerRole);
    let events: unknown[] = [];
    try {
      const parsed = JSON.parse(row.bestReplayJson);
      if (Array.isArray(parsed)) events = parsed;
    } catch {
      events = [];
    }

    res.json({
      entry: {
        id: row.id,
        displayName: safeUser?.fullName ?? "Học viên",
        avatarUrl: row.user.avatarUrl,
        selectedMascot: row.user.selectedMascot,
        score: row.bestScore,
        steps: row.bestSteps,
        stars: row.stars,
        language: normalizeLang(row.bestLanguage),
        // Never leak another student's source code to non-staff
        code: staff || row.userId === req.user!.userId ? row.bestCode : undefined,
      },
      initialState: buildInitialPreview(project, stage),
      events,
    });
  } catch (err) {
    console.error("[projects] replay error:", err);
    res.status(500).json({ error: "Không tải được bản phát lại." });
  }
});

// ── Free Island endpoints (Chặng 1: persistent 3D HD-2D island, upgrades & Bot deployment) ──

async function getOrCreateIsland(userId: string, projectId: string, defaultTitle: string) {
  return prisma.projectIsland.upsert({
    where: { userId_projectId: { userId, projectId } },
    create: {
      userId,
      projectId,
      islandName: defaultTitle,
      specialtyType: computeSpecialtyType(userId),
      nextSeed: 1,
      deployedSeed: 1,
    },
    update: {},
  });
}

function accumulateHarvestedInventory(
  existing: Record<string, number>,
  initial: WorldState,
  events: ReplayEvent[],
): Record<string, number> {
  const next = { ...existing };
  const speciesAt = new Map<string, number>();
  for (let y = 0; y < initial.height; y++) {
    for (let x = 0; x < initial.width; x++) {
      const ent = initial.cells[y]?.[x]?.entity;
      if (ent?.kind === "crop" && ent.variant > 0) speciesAt.set(`${x},${y}`, ent.variant);
    }
  }
  for (const ev of events) {
    if (ev.type === "act" && ev.kind === "harvest") {
      const key = `${ev.x},${ev.y}`;
      const v = speciesAt.get(key);
      if (v) {
        const sk = String(v);
        next[sk] = (next[sk] ?? 0) + 1;
        speciesAt.delete(key);
      }
    }
  }
  return next;
}

async function ensureMaterializedFarm(
  row: Awaited<ReturnType<typeof getOrCreateIsland>>,
  weather: Awaited<ReturnType<typeof getActiveWeather>>,
  nowMs = Date.now(),
  opts?: { readOnly?: boolean },
) {
  const plot = clampTier(PLOT_TIERS, row.plotLevel);
  const seedTier = clampTier(SEED_TIERS, row.seedLevel);
  let farm = parseFarmState(row.farmStateJson);
  let dirty = false;
  if (!farm) {
    farm = createStarterFarm({
      size: plot.size,
      unlockedVariants: seedTier.variants,
      specialtyType: row.specialtyType,
      seed: row.nextSeed || 1,
      weatherId: weather.id,
      nowMs,
    });
    dirty = true;
  } else if (farm.size < plot.size) {
    farm = expandPersistedFarm(farm, plot.size, seedTier.variants, nowMs, weather.id);
    dirty = true;
  }
  const mat = materializeFarm(farm, nowMs, weather.id, weather.endsAt);
  farm = mat.farm;
  if (mat.changed) dirty = true;
  const farmJson = JSON.stringify(farm);
  if (!opts?.readOnly && (dirty || row.farmStateJson !== farmJson)) {
    const cas = await prisma.projectIsland.updateMany({
      where: { id: row.id, farmStateJson: row.farmStateJson },
      data: { farmStateJson: farmJson },
    });
    if (cas.count === 0) {
      const latest = await prisma.projectIsland.findUnique({ where: { id: row.id } });
      if (latest) {
        const latestFarm = parseFarmState(latest.farmStateJson) ?? farm;
        const latestMat = materializeFarm(latestFarm, nowMs, weather.id, weather.endsAt);
        return { farm: latestMat.farm, farmJson: latest.farmStateJson ?? farmJson };
      }
    }
  }
  return { farm, farmJson };
}

async function buildFullIslandBundle(
  userId: string,
  projectId: string,
  row: Awaited<ReturnType<typeof getOrCreateIsland>>,
) {
  const nowMs = Date.now();
  const today = getTodayKey();
  const weekKey = getWeekKey();
  const [weather, bestiaryRows, npcRows, clearedStages, quests, bestiaryTx, activeEventSummary] = await Promise.all([
    getActiveWeather(),
    prisma.projectBestiaryEntry.findMany({ where: { userId, projectId } }),
    prisma.projectNpcRelation.findMany({ where: { userId, projectId } }),
    prisma.projectProgress.count({ where: { userId, projectId, passed: true } }),
    ensureDailyAndWeeklyQuests(userId, projectId, row, today, weekKey),
    prisma.tokenTransaction.findMany({
      where: { userId, refType: "project_bestiary", refId: { startsWith: `${projectId}:bestiary:` } },
      select: { refId: true },
    }),
    getActiveEventSummary(userId, projectId),
  ]);

  const { farm } = await ensureMaterializedFarm(row, weather, nowMs);

  const island = serializeIslandPayload(row, {
    weather,
    bestiaryCount: bestiaryRows.length,
    clearedStages,
    farm,
    nowMs,
  });

  const claimedMilestones = bestiaryTx
    .map((t) => Number.parseInt(String(t.refId || "").split(":").pop() || "", 10))
    .filter((n) => Number.isFinite(n));

  const relByNpc = new Map(npcRows.map((r) => [r.npcId, r]));
  const weekend = isWeekendIct();
  const npcs = NPC_ORDER.map((id) => {
    const def = NPC_CATALOG[id];
    const rel = relByNpc.get(id);
    const points = rel?.points ?? 0;
    const hearts = rel?.hearts ?? 0;
    let claimedHearts: number[] = [];
    if (rel?.claimedHeartsJson) {
      try {
        const parsed = JSON.parse(rel.claimedHeartsJson);
        if (Array.isArray(parsed)) claimedHearts = parsed.filter((x): x is number => typeof x === "number");
      } catch {}
    }
    const present = !def.weekendOrStarfallOnly || weekend || weather.id === "starfall";
    const talkedToday = rel?.lastTalkDay === today;
    const giftedToday = rel?.lastGiftDay === today;
    const claimableHearts = def.rewards.filter((rw) => hearts >= rw.heart && !claimedHearts.includes(rw.heart)).length;
    return {
      ...def,
      present,
      points,
      hearts,
      nextHeartPoints: HEART_THRESHOLDS[Math.min(HEART_THRESHOLDS.length - 1, hearts + 1)] ?? 220,
      talkedToday,
      giftedToday,
      claimedHearts,
      hasBadge: present && (!talkedToday || claimableHearts > 0),
    };
  });

  return {
    island,
    weather,
    weatherCatalog: WEATHER_ORDER.map((id) => WEATHER_CATALOG[id]),
    mutationCatalog: MUTATION_ORDER.map((id) => MUTATION_CATALOG[id]),
    quests: quests.map((q) => ({
      id: q.id,
      dayKey: q.dayKey,
      slot: q.slot,
      isWeekly: q.slot >= 10,
      isChest: q.slot === 4,
      questType: q.questType,
      title: q.title,
      desc: q.desc,
      target: q.target,
      progress: q.progress,
      rewardCoins: q.rewardCoins,
      rewardTokens: q.rewardTokens,
      rewardNpcId: q.rewardNpcId,
      rewardNpcPts: q.rewardNpcPts,
      claimed: q.claimed,
    })),
    bestiary: {
      entries: bestiaryRows.map((b) => ({
        speciesId: b.speciesId,
        mutation: b.mutation,
        count: b.count,
        bestValue: b.bestValue,
      })),
      totalUnlocked: bestiaryRows.length,
      totalPossible: 25,
      milestones: BESTIARY_MILESTONES.map((m) => ({
        ...m,
        claimed: claimedMilestones.includes(m.count),
        canClaim: bestiaryRows.length >= m.count && !claimedMilestones.includes(m.count),
      })),
    },
    npcs,
    storyIntro: STORY_INTRO_SLIDES,
    relics: LIGHTHOUSE_RELICS,
    milestones: buildMasteryMilestones(row, clearedStages),
    activeEventSummary,
  };
}

/** GET /api/projects/:projectId/island — load or initialize the student's persistent Free Island + Chặng 2 meta. */
router.get("/:projectId/island", authenticate, async (req: Request, res: Response) => {
  try {
    const project = getProjectById(String(req.params.projectId || ""));
    if (!project) {
      res.status(404).json({ error: "Không tìm thấy dự án." });
      return;
    }
    const row = await getOrCreateIsland(req.user!.userId, project.id, project.title);
    const bundle = await buildFullIslandBundle(req.user!.userId, project.id, row);
    res.json(bundle);
  } catch (err) {
    console.error("[projects] island load error:", err);
    res.status(500).json({ error: "Không tải được Đảo Tự Do." });
  }
});

/** PUT /api/projects/:projectId/island/draft — persist latest Bot code draft without executing. */
router.put("/:projectId/island/draft", authenticate, async (req: Request, res: Response) => {
  try {
    const project = getProjectById(String(req.params.projectId || ""));
    if (!project) {
      res.status(404).json({ error: "Không tìm thấy dự án." });
      return;
    }
    const language = normalizeLang(req.body?.language);
    const code = String(req.body?.code ?? "");
    if (code.length > 32_000) {
      res.status(400).json({ error: "Mã nguồn vượt quá 32 KB." });
      return;
    }
    const row = await getOrCreateIsland(req.user!.userId, project.id, project.title);
    await prisma.projectIsland.update({
      where: { id: row.id },
      data: { deployedLanguage: language, deployedCode: code },
    });
    res.json({ ok: true });
  } catch (err) {
    console.error("[projects] island draft error:", err);
    res.status(500).json({ error: "Không lưu được bản nháp Bot." });
  }
});

/** POST /api/projects/:projectId/island/deploy — test or deploy Bot code against the island farm. */
router.post("/:projectId/island/deploy", authenticate, async (req: Request, res: Response) => {
  try {
    const project = getProjectById(String(req.params.projectId || ""));
    if (!project) {
      res.status(404).json({ error: "Không tìm thấy dự án." });
      return;
    }
    const userId = req.user!.userId;
    const island = await getOrCreateIsland(userId, project.id, project.title);
    const language = normalizeLang(req.body?.language ?? island.deployedLanguage);
    const code = String(req.body?.code ?? island.deployedCode ?? "");
    const mode: "test" | "deploy" = req.body?.mode === "deploy" ? "deploy" : "test";

    if (mode === "deploy" && island.lastShiftClaimAt) {
      const elapsed = Date.now() - island.lastShiftClaimAt.getTime();
      if (elapsed < DEPLOY_SHIFT_COOLDOWN_MS) {
        res.status(429).json({
          error: "Bot đang nạp năng lượng, chờ vài giây rồi triển khai lại nhé!",
          cooldownLeftMs: DEPLOY_SHIFT_COOLDOWN_MS - elapsed,
        });
        return;
      }
    }

    const nowMs = Date.now();
    const weather = await getActiveWeather();
    const { farm, farmJson } = await ensureMaterializedFarm(island, weather, nowMs);
    const asc = clampTier(ASCENSION_TIERS, island.ascensionLevel);
    const energyTier = clampTier(ENERGY_TIERS, island.energyLevel);
    const seedTier = clampTier(SEED_TIERS, island.seedLevel);
    const workers = parseStringList(island.workerMascotsJson, 3);
    const squad = getSquadBonus(Math.max(1, Math.min(asc.workerSlots, workers.length || 1)));
    const wantFertilizer = Boolean(req.body?.useFertilizer) && island.fertilizer > 0;
    const wantBoost = Boolean(req.body?.useBoost) && island.boostCells > 0;
    const totalEnergy = Math.round((energyTier.energy + squad.bonusEnergy) * (wantBoost ? 1.15 : 1));
    const mods = parseModulesState(island.modulesJson);
    const progState = await getIslandProgressionState(userId, project.id, island);
    const canUseMachines = isStaffRole(req.user!.role) || progState.tier >= 3;
    const machineLevels = canUseMachines ? getMachineLevels(mods) : undefined;
    const extraPreamble = canUseMachines ? bundleModulesForRun(mods, language) : "";
    const todayKey = getTodayKey();
    const hotCrop = getDailyHotCrop(todayKey);
    const curInventory = parseInventory(island.inventoryJson);

    const stage = buildIslandStageDefFromFarm(farm, {
      energy: totalEnergy,
      weatherId: weather.id,
      unlockedVariants: seedTier.variants,
      availableCoins: island.coins,
      nowMs,
      machineLevels,
      inventory: curInventory,
      fertilizer: island.fertilizer ?? 0,
      hotCrop: hotCrop.speciesId,
    });
    const shim = buildIslandProjectShim(project, stage);
    const run = await runProjectStage({
      project: shim,
      stage,
      language,
      code,
      mode: "run",
      extraPreamble,
    });

    if (mode === "test" || run.status === "empty" || run.status === "blocked") {
      const bundle = await buildFullIslandBundle(userId, project.id, island);
      res.json({
        ok: true,
        mode,
        coinsEarned: 0,
        coinsSpent: 0,
        actions: { harvested: 0, watered: 0, cleared: 0, planted: 0 },
        fertilizedCount: 0,
        fertilizerUsed: 0,
        milledBatches: 0,
        isNewBest: false,
        hardcodePenalty: false,
        warning: null,
        newBestiary: [],
        completedQuests: [],
        clusterCombos: run.visibleStats?.clusterCombos ?? 0,
        run,
        ...bundle,
      });
      return;
    }

    const now = new Date(nowMs);
    const counters = run.visibleStats?.counters ?? {};
    const harvested = counters.harvested ?? 0;
    const watered = counters.watered ?? 0;
    const cleared = counters.cleared ?? 0;
    const planted = counters.planted ?? 0;
    const coinsSpent = counters.coinsSpent ?? 0;
    const milledBatches = run.visibleStats?.milledBatches ?? [];
    const codeFertilizerUsed = run.visibleStats?.fertilizerUsed ?? 0;
    const totalActions = harvested + watered + cleared + planted + milledBatches.length + codeFertilizerUsed;

    if (
      totalActions === 0 ||
      !run.visibleFinalState ||
      Boolean(run.error) ||
      run.status === "compile_error" ||
      run.status === "time_limit" ||
      run.status === "memory_limit"
    ) {
      const saved = await prisma.projectIsland.update({
        where: { id: island.id },
        data: { deployedLanguage: language, deployedCode: code },
      });
      const bundle = await buildFullIslandBundle(userId, project.id, saved);
      res.json({
        ok: true,
        mode,
        coinsEarned: 0,
        coinsSpent: 0,
        actions: { harvested, watered, cleared, planted },
        fertilizedCount: 0,
        fertilizerUsed: 0,
        milledBatches: 0,
        isNewBest: false,
        hardcodePenalty: false,
        warning:
          totalActions === 0 && !run.error
            ? "Bot/Mochi chưa thao tác ô nào — thử harvest() cây chín, water() cây khô, clear() cỏ, plant(1), bon_phan() hoặc may_xay(1)!"
            : null,
        newBestiary: [],
        completedQuests: [],
        clusterCombos: 0,
        run,
        ...bundle,
      });
      return;
    }

    const visScore = run.score;
    const millCoins = Math.max(0, Math.trunc(counters.millCoins ?? 0));
    const speedTier = clampTier(BOT_SPEED_TIERS, island.botSpeedLevel);
    const harvestCoinsEarned = visScore > 0 ? Math.max(1, Math.round(visScore * speedTier.yieldMult * asc.yieldMult * squad.yieldMult)) : 0;
    const coinsEarned = harvestCoinsEarned + millCoins;
    const netDelta = coinsEarned - coinsSpent;
    const isNewBest = visScore > island.deployedScore;
    const nextDeployedScore = visScore > 0 ? Math.max(island.deployedScore, visScore) : island.deployedScore;
    const raisesOfflineRate = nextDeployedScore > island.deployedScore;
    const pendingBeforeRaise = raisesOfflineRate
      ? computeOfflinePending(
          {
            ...island,
            sprinklerLevel: getMachineLevels(mods).sprinkler,
          },
          nowMs,
        ).coins
      : 0;
    const nextInventory = parseInventory(island.inventoryJson);
    const harvestedTypesList = run.visibleStats?.harvestedTypes ?? [];
    if (harvestedTypesList.length > 0) {
      for (const tv of harvestedTypesList) {
        if (tv >= 1 && tv <= 5) {
          const sk = String(tv);
          nextInventory[sk] = (nextInventory[sk] ?? 0) + 1;
        }
      }
    } else {
      Object.assign(nextInventory, accumulateHarvestedInventory(nextInventory, run.initialState, run.events));
    }
    for (const b of milledBatches) {
      const sk = String(b.speciesId);
      const rem = (nextInventory[sk] ?? 0) - b.inputQty;
      if (rem > 0) nextInventory[sk] = rem;
      else delete nextInventory[sk];
    }

    const applyBulkFertilizer = codeFertilizerUsed === 0 && wantFertilizer;
    const { farm: nextFarm, fertilizedCount } = worldStateToPersistedFarm(
      run.visibleFinalState,
      farm,
      nowMs,
      { applyFertilizer: applyBulkFertilizer, maxFertilizer: island.fertilizer, weatherId: weather.id },
    );
    const fertilizerToDeduct =
      codeFertilizerUsed > 0
        ? Math.min(island.fertilizer, codeFertilizerUsed)
        : applyBulkFertilizer && fertilizedCount > 0
          ? Math.min(island.fertilizer, fertilizedCount)
          : 0;
    const usedBoost = wantBoost && totalActions > 0;

    let deployedReplayJson: string | null = null;
    try {
      const serialized = JSON.stringify({ initialState: run.initialState, events: run.events });
      if (Buffer.byteLength(serialized, "utf8") <= MAX_ISLAND_REPLAY_BYTES) {
        deployedReplayJson = serialized;
      }
    } catch {
      deployedReplayJson = null;
    }

    // Guard against concurrent double-deploy & stale farm/inventory writes
    const cutoff = new Date(now.getTime() - DEPLOY_SHIFT_COOLDOWN_MS + 100);
    const totalCoinDelta = netDelta + pendingBeforeRaise;
    const totalEarnedDelta = coinsEarned + pendingBeforeRaise;
    const updatedCount = await prisma.projectIsland.updateMany({
      where: {
        id: island.id,
        farmStateJson: farmJson,
        inventoryJson: island.inventoryJson,
        OR: [{ lastShiftClaimAt: null }, { lastShiftClaimAt: { lte: cutoff } }],
        ...(totalCoinDelta < 0 ? { coins: { gte: -totalCoinDelta } } : {}),
        ...(fertilizerToDeduct > 0 ? { fertilizer: { gte: fertilizerToDeduct } } : {}),
        ...(usedBoost ? { boostCells: { gte: 1 } } : {}),
      },
      data: {
        farmStateJson: JSON.stringify(nextFarm),
        ...(totalCoinDelta !== 0 ? { coins: { increment: totalCoinDelta } } : {}),
        ...(totalEarnedDelta > 0 ? { totalCoinsEarned: { increment: totalEarnedDelta } } : {}),
        ...(fertilizerToDeduct > 0 ? { fertilizer: { decrement: fertilizerToDeduct } } : {}),
        ...(usedBoost ? { boostCells: { decrement: 1 } } : {}),
        ...(milledBatches.length > 0 ? { totalMillCrafts: { increment: milledBatches.length } } : {}),
        deployedLanguage: language,
        deployedCode: code,
        deployedScore: nextDeployedScore,
        deployedSteps: run.steps,
        deployedReplayJson,
        deployedAt: now,
        lastShiftClaimAt: now,
        lastOfflineClaimAt: raisesOfflineRate ? now : (island.lastOfflineClaimAt ?? now),
        inventoryJson: JSON.stringify(nextInventory),
      },
    });

    if (updatedCount.count === 0) {
      res.status(409).json({
        error: "Ruộng vừa thay đổi hoặc Mochi vừa xong ca — thử chạy lại nhé!",
        cooldownLeftMs: DEPLOY_SHIFT_COOLDOWN_MS,
      });
      return;
    }

    const vStats = run.visibleStats;
    const harvestedMutations = vStats?.harvestedMutations ?? [];
    const speciesCounts: Record<number, number> = {};
    const distinctSet = new Set<number>();
    let mutatedCount = 0;
    for (const hm of harvestedMutations) {
      speciesCounts[hm.variant] = (speciesCounts[hm.variant] ?? 0) + 1;
      distinctSet.add(hm.variant);
      if (hm.mutation && hm.mutation !== "normal") mutatedCount += 1;
    }
    const careCount = watered + cleared;
    const usedMachine = (counters.machineUses ?? 0) > 0;
    const festivalPoints = coinsEarned > 0 ? Math.max(1, Math.round(coinsEarned / 2)) : 0;

    const fresh = await prisma.projectIsland.findUniqueOrThrow({ where: { id: island.id } });
    const [newBestiary, shiftQuests, millQuests, streakInfo] = await Promise.all([
      recordBestiaryEntries(userId, project.id, harvestedMutations),
      advanceQuests(userId, project.id, fresh, {
        kind: "deploy_shift",
        score: visScore,
        hardcodePenalty: false,
        harvestedCount: harvestedMutations.length,
        careCount,
        distinctCount: distinctSet.size,
        speciesCounts,
        mutatedCount,
        usedMachine,
      }),
      milledBatches.length > 0
        ? advanceQuests(userId, project.id, fresh, { kind: "mill_craft", batches: milledBatches.length })
        : Promise.resolve([] as string[]),
      touchIslandStreak(userId, fresh.id, project.id),
      recordEventContribution(userId, project.id, festivalPoints),
    ]);
    const completedQuests = [...new Set([...shiftQuests, ...millQuests])];
    const refreshed = await prisma.projectIsland.findUniqueOrThrow({ where: { id: island.id } });
    const bundle = await buildFullIslandBundle(userId, project.id, refreshed);

    res.json({
      ok: true,
      mode,
      coinsEarned,
      coinsSpent,
      festivalPoints,
      actions: { harvested, watered, cleared, planted },
      fertilizedCount: codeFertilizerUsed > 0 ? codeFertilizerUsed : fertilizedCount,
      fertilizerUsed: fertilizerToDeduct,
      milledBatches: milledBatches.length,
      isNewBest,
      hardcodePenalty: false,
      warning: null,
      newBestiary,
      completedQuests,
      streakInfo,
      clusterCombos: vStats?.clusterCombos ?? 0,
      run,
      ...bundle,
    });
  } catch (err) {
    console.error("[projects] island deploy error:", err);
    res.status(500).json({ error: "Không triển khai được Bot." });
  }
});

/** POST /api/projects/:projectId/island/tile-action — real-time plant / water (×2) / harvest (50%) / clear on persistent farm. */
router.post("/:projectId/island/tile-action", authenticate, async (req: Request, res: Response) => {
  try {
    const project = getProjectById(String(req.params.projectId || ""));
    if (!project) {
      res.status(404).json({ error: "Không tìm thấy dự án." });
      return;
    }
    const userId = req.user!.userId;
    const island = await getOrCreateIsland(userId, project.id, project.title);
    const body = req.body ?? {};
    const x = parseIntInRange(body.x, 0, 12);
    const y = parseIntInRange(body.y, 0, 12);
    if (x === null || y === null) {
      res.status(400).json({ error: "Tọa độ ô không hợp lệ." });
      return;
    }
    const rawAct = String(body.action ?? "auto");
    const action: "auto" | "plant" | "water" | "harvest" | "clear" | "fertilize" =
      rawAct === "plant" ||
      rawAct === "water" ||
      rawAct === "harvest" ||
      rawAct === "clear" ||
      rawAct === "fertilize"
        ? rawAct
        : "auto";
    const variant = body.variant === undefined ? 1 : (parseIntInRange(body.variant, 1, 5) ?? -1);
    if (variant < 1) {
      res.status(400).json({ error: "Loại hạt giống không hợp lệ." });
      return;
    }

    const nowMs = Date.now();
    const today = getTodayKey();
    const usedToday = island.handHarvestDayKey === today ? island.handHarvestToday : 0;
    const weather = await getActiveWeather();
    const seedTier = clampTier(SEED_TIERS, island.seedLevel);
    const { farm, farmJson } = await ensureMaterializedFarm(island, weather, nowMs);

    const out = applyTileAction(farm, {
      x,
      y,
      action,
      variant,
      unlockedVariants: seedTier.variants,
      coins: island.coins,
      weatherId: weather.id,
      nowMs,
      handUsedToday: usedToday,
      handDailyLimit: HAND_HARVEST_DAILY_LIMIT,
      fertilizer: island.fertilizer ?? 0,
    });

    if (out.kind === "error") {
      res.status(out.status).json({ error: out.error });
      return;
    }

    if (out.kind === "noop") {
      const fresh = await prisma.projectIsland.findUniqueOrThrow({ where: { id: island.id } });
      const bundle = await buildFullIslandBundle(userId, project.id, fresh);
      res.json({ ok: true, action: "noop", message: out.message, remainingSec: out.remainingSec, ...bundle });
      return;
    }

    const nextInv = out.action === "harvest" && out.variant ? parseInventory(island.inventoryJson) : null;
    if (nextInv && out.variant) {
      const sk = String(out.variant);
      nextInv[sk] = (nextInv[sk] ?? 0) + 1;
    }
    const isNewHandDay = island.handHarvestDayKey !== today;
    const upd = await prisma.projectIsland.updateMany({
      where: {
        id: island.id,
        farmStateJson: farmJson,
        ...(nextInv ? { inventoryJson: island.inventoryJson } : {}),
        ...(out.coinsDelta < 0 ? { coins: { gte: -out.coinsDelta } } : {}),
        ...(out.usedFertilizer ? { fertilizer: { gte: 1 } } : {}),
        ...(out.countHandHarvest
          ? isNewHandDay
            ? { handHarvestDayKey: { not: today } }
            : { handHarvestDayKey: today, handHarvestToday: { lt: HAND_HARVEST_DAILY_LIMIT } }
          : {}),
      },
      data: {
        farmStateJson: JSON.stringify(out.nextFarm),
        ...(out.coinsDelta !== 0 ? { coins: { increment: out.coinsDelta } } : {}),
        ...(out.coinsEarned > 0 ? { totalCoinsEarned: { increment: out.coinsEarned } } : {}),
        ...(out.usedFertilizer ? { fertilizer: { decrement: 1 } } : {}),
        ...(nextInv ? { inventoryJson: JSON.stringify(nextInv) } : {}),
        ...(out.countHandHarvest
          ? {
              handHarvestDayKey: today,
              handHarvestToday: isNewHandDay ? 1 : { increment: 1 },
              lastHandHarvestAt: new Date(nowMs),
            }
          : {}),
      },
    });
    if (upd.count === 0) {
      const latest = await prisma.projectIsland.findUniqueOrThrow({ where: { id: island.id } });
      const bundle = await buildFullIslandBundle(userId, project.id, latest);
      res.status(409).json({ error: "Ruộng vừa thay đổi, thử lại nhé!", ...bundle });
      return;
    }

    let newBestiary: Array<{ speciesId: number; mutation: string; value: number }> = [];
    if (out.action === "harvest" && out.variant) {
      newBestiary = await recordBestiaryEntries(userId, project.id, [
        { variant: out.variant, mutation: out.mutation || "normal", value: out.harvestedValue ?? out.coinsEarned },
      ]);
    }
    const fresh = await prisma.projectIsland.findUniqueOrThrow({ where: { id: island.id } });
    const bundle = await buildFullIslandBundle(userId, project.id, fresh);
    res.json({
      ok: true,
      action: out.action,
      coinsEarned: out.coinsEarned,
      coinsSpent: out.coinsSpent,
      variant: out.variant,
      wasFrozen: out.wasFrozen,
      watered: out.watered,
      usedFertilizer: Boolean(out.usedFertilizer),
      remainingSec: out.remainingSec,
      newBestiary,
      ...bundle,
    });
  } catch (err) {
    console.error("[projects] tile action error:", err);
    res.status(500).json({ error: "Không thao tác được trên ô ruộng." });
  }
});

/** POST /api/projects/:projectId/island/hand-harvest — retired legacy endpoint (use /tile-action). */
router.post("/:projectId/island/hand-harvest", authenticate, async (_req: Request, res: Response) => {
  res.status(410).json({ error: "Tính năng thu hoạch cũ đã ngừng. Hãy bấm trực tiếp lên ô cây đã chín trong vườn!" });
});

/** POST /api/projects/:projectId/island/upgrade — atomically purchase an island stat tier or 3D decor prop. */
router.post("/:projectId/island/upgrade", authenticate, async (req: Request, res: Response) => {
  try {
    const project = getProjectById(String(req.params.projectId || ""));
    if (!project) {
      res.status(404).json({ error: "Không tìm thấy dự án." });
      return;
    }
    const kind = String(req.body?.kind ?? "");
    const island = await getOrCreateIsland(req.user!.userId, project.id, project.title);
    const prog = await getIslandProgressionState(req.user!.userId, project.id, island);
    if (!isStaffRole(req.user!.role) && prog.tier < 2) {
      res.status(403).json({ error: "Hãy chạy Bot/Mochi lần đầu trên vườn để mở khóa Kho Đỏ & nâng cấp!" });
      return;
    }

    if (kind === "decor") {
      const decorId = String(req.body?.decorId ?? "");
      const item = DECOR_CATALOG.find((d) => d.id === decorId);
      if (!item) {
        res.status(400).json({ error: "Vật phẩm trang trí không hợp lệ." });
        return;
      }
      const owned = parseDecorList(island.unlockedDecorJson);
      if (owned.includes(item.id)) {
        res.status(400).json({ error: "Bạn đã sở hữu món này rồi." });
        return;
      }
      if (island.coins < item.cost) {
        res.status(400).json({ error: `Cần ${item.cost} Xu Mùa Màng.` });
        return;
      }
      const nextOwned = JSON.stringify([...owned, item.id]);
      const upd = await prisma.projectIsland.updateMany({
        where: { id: island.id, coins: { gte: item.cost }, unlockedDecorJson: island.unlockedDecorJson },
        data: { coins: { decrement: item.cost }, unlockedDecorJson: nextOwned },
      });
      if (upd.count === 0) {
        res.status(409).json({ error: "Số dư Xu vừa thay đổi, thử lại nhé!" });
        return;
      }
      const fresh = await prisma.projectIsland.findUniqueOrThrow({ where: { id: island.id } });
      const bundle = await buildFullIslandBundle(req.user!.userId, project.id, fresh);
      res.json({ ok: true, ...bundle });
      return;
    }

    type StatKind = "plot" | "energy" | "seed" | "botSpeed";
    const meta: Record<StatKind, { cur: number; tiers: Array<{ level: number; cost: number }>; field: string; resetReplay: boolean }> = {
      plot: { cur: island.plotLevel, tiers: PLOT_TIERS, field: "plotLevel", resetReplay: true },
      energy: { cur: island.energyLevel, tiers: ENERGY_TIERS, field: "energyLevel", resetReplay: false },
      seed: { cur: island.seedLevel, tiers: SEED_TIERS, field: "seedLevel", resetReplay: false },
      botSpeed: { cur: island.botSpeedLevel, tiers: BOT_SPEED_TIERS, field: "botSpeedLevel", resetReplay: false },
    };
    const spec = meta[kind as StatKind];
    if (!spec) {
      res.status(400).json({ error: "Hạng mục nâng cấp không hợp lệ." });
      return;
    }
    const nextTier = spec.tiers.find((t) => t.level === spec.cur + 1);
    if (!nextTier) {
      res.status(400).json({ error: "Hạng mục này đã đạt cấp tối đa." });
      return;
    }
    if (island.coins < nextTier.cost) {
      res.status(400).json({ error: `Cần ${nextTier.cost} Xu Mùa Màng.` });
      return;
    }
    let expandedFarmJson: string | undefined;
    let prevPlotFarmJson: string | undefined;
    if (kind === "plot") {
      const nowMs = Date.now();
      const weather = await getActiveWeather();
      const seedTier = clampTier(SEED_TIERS, island.seedLevel);
      const { farm, farmJson } = await ensureMaterializedFarm(island, weather, nowMs);
      prevPlotFarmJson = farmJson ?? undefined;
      const expanded = expandPersistedFarm(farm, (nextTier as { level: number; cost: number; size: number }).size, seedTier.variants, nowMs, weather.id);
      expandedFarmJson = JSON.stringify(expanded);
    }
    const upd = await prisma.projectIsland.updateMany({
      where: {
        id: island.id,
        coins: { gte: nextTier.cost },
        [spec.field]: spec.cur,
        ...(prevPlotFarmJson ? { farmStateJson: prevPlotFarmJson } : {}),
      },
      data: {
        coins: { decrement: nextTier.cost },
        [spec.field]: nextTier.level,
        ...(expandedFarmJson ? { farmStateJson: expandedFarmJson, deployedReplayJson: null } : {}),
      },
    });
    if (upd.count === 0) {
      res.status(409).json({ error: "Không thể nâng cấp lúc này, thử lại nhé!" });
      return;
    }
    const fresh = await prisma.projectIsland.findUniqueOrThrow({ where: { id: island.id } });
    const bundle = await buildFullIslandBundle(req.user!.userId, project.id, fresh);
    res.json({ ok: true, ...bundle });
  } catch (err) {
    console.error("[projects] island upgrade error:", err);
    res.status(500).json({ error: "Không nâng cấp được đảo." });
  }
});

// ── Chặng 2A–2C endpoints: Offline Shift, Quests, Ascension, Shield, Story, Workers, NPCs, Bestiary, Weather ──

/** POST /api/projects/:projectId/island/claim-offline — claim accrued soft-currency Xu Mùa Màng (cap 8h). */
router.post("/:projectId/island/claim-offline", authenticate, async (req: Request, res: Response) => {
  try {
    const project = getProjectById(String(req.params.projectId || ""));
    if (!project) { res.status(404).json({ error: "Không tìm thấy dự án." }); return; }
    const userId = req.user!.userId;
    const island = await getOrCreateIsland(userId, project.id, project.title);
    const now = new Date();
    const pending = computeOfflinePending(
      { ...island, sprinklerLevel: getMachineLevels(parseModulesState(island.modulesJson)).sprinkler },
      now.getTime(),
    );
    if (pending.coins <= 0) {
      res.status(400).json({ error: "Chưa đủ 15 phút để thu Xu khi vắng mặt.", pending });
      return;
    }
    const minCutoff = new Date(now.getTime() - 14 * 60 * 1000);
    const upd = await prisma.projectIsland.updateMany({
      where: {
        id: island.id,
        OR: [{ lastOfflineClaimAt: null }, { lastOfflineClaimAt: { lte: minCutoff } }],
      },
      data: {
        coins: { increment: pending.coins },
        totalCoinsEarned: { increment: pending.coins },
        lastOfflineClaimAt: now,
      },
    });
    if (upd.count === 0) { res.status(409).json({ error: "Bạn vừa thu Xu offline rồi!" }); return; }
    await touchIslandStreak(userId, island.id, project.id);
    const fresh = await prisma.projectIsland.findUniqueOrThrow({ where: { id: island.id } });
    const bundle = await buildFullIslandBundle(userId, project.id, fresh);
    res.json({ ok: true, coinsEarned: pending.coins, hours: pending.hours, ...bundle });
  } catch (err) {
    console.error("[projects] claim-offline error:", err);
    res.status(500).json({ error: "Không thu được Xu offline." });
  }
});

/** POST /api/projects/:projectId/island/quests/:questId/claim — claim daily/weekly quest reward. */
router.post("/:projectId/island/quests/:questId/claim", authenticate, async (req: Request, res: Response) => {
  try {
    const project = getProjectById(String(req.params.projectId || ""));
    if (!project) { res.status(404).json({ error: "Không tìm thấy dự án." }); return; }
    const userId = req.user!.userId;
    const islandCheck = await getOrCreateIsland(userId, project.id, project.title);
    const prog = await getIslandProgressionState(userId, project.id, islandCheck);
    if (!isStaffRole(req.user!.role) && prog.tier < 3) {
      res.status(403).json({ error: "Hoàn thành Màn 1 để mở khóa Bảng Nhiệm Vụ!" });
      return;
    }
    const q = await prisma.projectDailyQuest.findFirst({
      where: { id: String(req.params.questId || ""), userId, projectId: project.id },
    });
    if (!q) { res.status(404).json({ error: "Không tìm thấy nhiệm vụ." }); return; }
    if (q.claimed) { res.status(400).json({ error: "Bạn đã nhận thưởng nhiệm vụ này rồi." }); return; }
    if (q.progress < q.target) { res.status(400).json({ error: "Nhiệm vụ chưa hoàn thành." }); return; }

    const claimedRes = await prisma.projectDailyQuest.updateMany({
      where: { id: q.id, claimed: false, progress: { gte: q.target } },
      data: { claimed: true, claimedAt: new Date() },
    });
    if (claimedRes.count === 0) { res.status(409).json({ error: "Đã nhận thưởng trước đó." }); return; }

    let meta: { bonusFertilizer?: number } = {};
    try { meta = JSON.parse(q.metaJson || "{}"); } catch {}
    const bonusFert = Math.max(0, Math.trunc(meta.bonusFertilizer || 0));

    const island = await getOrCreateIsland(userId, project.id, project.title);
    if (q.rewardCoins > 0 || bonusFert > 0) {
      await prisma.projectIsland.update({
        where: { id: island.id },
        data: {
          ...(q.rewardCoins > 0 ? { coins: { increment: q.rewardCoins }, totalCoinsEarned: { increment: q.rewardCoins } } : {}),
          ...(bonusFert > 0 ? { fertilizer: { increment: bonusFert } } : {}),
        },
      });
    }
    let tokensAwarded = 0;
    if (q.rewardTokens > 0) {
      const t = await awardTokens(userId, q.rewardTokens, {
        reason: "project_island_quest",
        description: `Nhiệm vụ đảo: ${q.title}`,
        refType: "project_quest",
        refId: `${project.id}:${q.dayKey}:slot${q.slot}`,
      });
      if (t.awarded) tokensAwarded = q.rewardTokens;
    }
    if (q.rewardNpcId && q.rewardNpcPts > 0) {
      await addNpcPoints(userId, project.id, q.rewardNpcId, q.rewardNpcPts);
    }
    const fresh = await prisma.projectIsland.findUniqueOrThrow({ where: { id: island.id } });
    const bundle = await buildFullIslandBundle(userId, project.id, fresh);
    res.json({ ok: true, coinsAwarded: q.rewardCoins, tokensAwarded, bonusFertilizer: bonusFert, ...bundle });
  } catch (err) {
    console.error("[projects] quest claim error:", err);
    res.status(500).json({ error: "Không nhận được thưởng nhiệm vụ." });
  }
});

/** POST /api/projects/:projectId/island/buy-shield — purchase 1 Streak Shield with Xu Mùa Màng. */
router.post("/:projectId/island/buy-shield", authenticate, async (req: Request, res: Response) => {
  try {
    const project = getProjectById(String(req.params.projectId || ""));
    if (!project) { res.status(404).json({ error: "Không tìm thấy dự án." }); return; }
    const userId = req.user!.userId;
    const island = await getOrCreateIsland(userId, project.id, project.title);
    const prog = await getIslandProgressionState(userId, project.id, island);
    if (!isStaffRole(req.user!.role) && prog.tier < 2) {
      res.status(403).json({ error: "Chạy Bot/Mochi lần đầu để mở khóa cửa hàng Khiên!" });
      return;
    }
    if (island.streakShields >= MAX_STREAK_SHIELDS) {
      res.status(400).json({ error: `Chỉ giữ tối đa ${MAX_STREAK_SHIELDS} Khiên giữ chuỗi.` });
      return;
    }
    if (island.coins < STREAK_SHIELD_COST) {
      res.status(400).json({ error: `Cần ${STREAK_SHIELD_COST} Xu Mùa Màng.` });
      return;
    }
    const upd = await prisma.projectIsland.updateMany({
      where: { id: island.id, coins: { gte: STREAK_SHIELD_COST }, streakShields: { lt: MAX_STREAK_SHIELDS } },
      data: { coins: { decrement: STREAK_SHIELD_COST }, streakShields: { increment: 1 } },
    });
    if (upd.count === 0) { res.status(409).json({ error: "Không mua được khiên lúc này." }); return; }
    const fresh = await prisma.projectIsland.findUniqueOrThrow({ where: { id: island.id } });
    const bundle = await buildFullIslandBundle(userId, project.id, fresh);
    res.json({ ok: true, ...bundle });
  } catch (err) {
    console.error("[projects] buy-shield error:", err);
    res.status(500).json({ error: "Không mua được khiên." });
  }
});

/** POST /api/projects/:projectId/island/ascend — no-wipe Ascension to unlock worker slots & permanent yield. */
router.post("/:projectId/island/ascend", authenticate, async (req: Request, res: Response) => {
  try {
    const project = getProjectById(String(req.params.projectId || ""));
    if (!project) { res.status(404).json({ error: "Không tìm thấy dự án." }); return; }
    const userId = req.user!.userId;
    const island = await getOrCreateIsland(userId, project.id, project.title);
    const prog = await getIslandProgressionState(userId, project.id, island);
    if (!isStaffRole(req.user!.role) && prog.tier < 5) {
      res.status(403).json({ error: "Hoàn thành ít nhất 3 Màn để mở khóa Nâng Đời Đảo!" });
      return;
    }
    const next = ASCENSION_TIERS.find((t) => t.level === island.ascensionLevel + 1);
    if (!next) { res.status(400).json({ error: "Đảo đã đạt bậc tối đa!" }); return; }

    const [clearedStages, bestiaryCount] = await Promise.all([
      prisma.projectProgress.count({ where: { userId, projectId: project.id, passed: true } }),
      prisma.projectBestiaryEntry.count({ where: { userId, projectId: project.id } }),
    ]);
    if (
      clearedStages < next.reqStages ||
      island.deployedScore < next.reqScore ||
      island.plotLevel < next.reqPlotLevel ||
      bestiaryCount < next.reqBestiary
    ) {
      res.status(400).json({ error: "Chưa đủ điều kiện để Nâng Đời Đảo." });
      return;
    }

    const nowAsc = new Date();
    const pendingAsc = computeOfflinePending(
      { ...island, sprinklerLevel: getMachineLevels(parseModulesState(island.modulesJson)).sprinkler },
      nowAsc.getTime(),
    ).coins;
    const upd = await prisma.projectIsland.updateMany({
      where: { id: island.id, ascensionLevel: island.ascensionLevel },
      data: {
        ascensionLevel: next.level,
        coins: { increment: next.rewardCoins + pendingAsc },
        totalCoinsEarned: { increment: next.rewardCoins + pendingAsc },
        lastOfflineClaimAt: nowAsc,
      },
    });
    if (upd.count === 0) { res.status(409).json({ error: "Đảo vừa được nâng bậc." }); return; }
    if (next.relicId) await grantRelic(island.id, next.relicId);
    let tokensAwarded = 0;
    if (next.rewardTokens > 0) {
      const t = await awardTokens(userId, next.rewardTokens, {
        reason: "project_island_ascension",
        description: `Nâng Đời Đảo lên Bậc ${next.level} (${next.name})`,
        refType: "project_ascension",
        refId: `${project.id}:asc:${next.level}`,
      });
      if (t.awarded) tokensAwarded = next.rewardTokens;
    }
    const fresh = await prisma.projectIsland.findUniqueOrThrow({ where: { id: island.id } });
    const bundle = await buildFullIslandBundle(userId, project.id, fresh);
    res.json({ ok: true, tier: next, tokensAwarded, ...bundle });
  } catch (err) {
    console.error("[projects] ascend error:", err);
    res.status(500).json({ error: "Không nâng đời đảo được." });
  }
});

/** POST /api/projects/:projectId/island/story-seen — mark 3-slide intro story dismissed. */
router.post("/:projectId/island/story-seen", authenticate, async (req: Request, res: Response) => {
  try {
    const project = getProjectById(String(req.params.projectId || ""));
    if (!project) { res.status(404).json({ error: "Không tìm thấy dự án." }); return; }
    const island = await getOrCreateIsland(req.user!.userId, project.id, project.title);
    await prisma.projectIsland.update({ where: { id: island.id }, data: { storyIntroSeen: true } });
    res.json({ ok: true });
  } catch {
    res.status(500).json({ error: "Lỗi lưu trạng thái cốt truyện." });
  }
});

/** PUT /api/projects/:projectId/island/workers — save up to `workerSlots` owned Mochi IDs. */
router.put("/:projectId/island/workers", authenticate, async (req: Request, res: Response) => {
  try {
    const project = getProjectById(String(req.params.projectId || ""));
    if (!project) { res.status(404).json({ error: "Không tìm thấy dự án." }); return; }
    const userId = req.user!.userId;
    const rawList = Array.isArray(req.body?.workers) ? req.body.workers : [];
    const [island, userRow] = await Promise.all([
      getOrCreateIsland(userId, project.id, project.title),
      prisma.user.findUnique({ where: { id: userId }, select: { unlockedMascots: true } }),
    ]);
    const owned = new Set(parseStringList(userRow?.unlockedMascots, 64));
    const asc = clampTier(ASCENSION_TIERS, island.ascensionLevel);
    const cleaned: string[] = [];
    for (const item of rawList) {
      if (typeof item !== "string") continue;
      if (item === "bot" && cleaned.length === 0) { cleaned.push("bot"); break; }
      if (owned.has(item) && !cleaned.includes(item) && cleaned.length < asc.workerSlots) {
        cleaned.push(item);
      }
    }
    const fresh = await prisma.projectIsland.update({
      where: { id: island.id },
      data: { workerMascotsJson: JSON.stringify(cleaned) },
    });
    const bundle = await buildFullIslandBundle(userId, project.id, fresh);
    res.json({ ok: true, ...bundle });
  } catch (err) {
    console.error("[projects] workers error:", err);
    res.status(500).json({ error: "Không cập nhật được đội hình Mochi." });
  }
});

/** POST /api/projects/:projectId/island/npcs/:npcId/talk — daily chat (+8 affinity pts once/day). */
router.post("/:projectId/island/npcs/:npcId/talk", authenticate, async (req: Request, res: Response) => {
  try {
    const project = getProjectById(String(req.params.projectId || ""));
    if (!project) { res.status(404).json({ error: "Không tìm thấy dự án." }); return; }
    const npcId = String(req.params.npcId || "");
    if (!isValidNpcId(npcId)) { res.status(404).json({ error: "Không tìm thấy NPC." }); return; }
    const def = NPC_CATALOG[npcId];
    const userId = req.user!.userId;
    const today = getTodayKey();
    const island = await getOrCreateIsland(userId, project.id, project.title);
    const prog = await getIslandProgressionState(userId, project.id, island);
    const reqTier = NPC_REQUIRED_TIER[npcId] ?? 0;
    if (!isStaffRole(req.user!.role) && prog.tier < reqTier) {
      res.status(403).json({ error: `${def.name} chưa xuất hiện — hãy mở khóa thêm tiến trình đảo nhé!` });
      return;
    }
    if (def.weekendOrStarfallOnly) {
      const weather = await getActiveWeather();
      if (!isWeekendIct() && weather.id !== "starfall") {
        res.status(403).json({ error: `${def.name} chỉ ghé đảo vào cuối tuần hoặc Mưa Sao Băng.` });
        return;
      }
    }

    const pointsAdded = await prisma.$transaction(async (tx) => {
      await tx.projectNpcRelation.upsert({
        where: { userId_projectId_npcId: { userId, projectId: project.id, npcId } },
        create: { userId, projectId: project.id, npcId, points: 0, hearts: 0, lastTalkDay: "" },
        update: {},
      });
      const claim = await tx.projectNpcRelation.updateMany({
        where: { userId, projectId: project.id, npcId, lastTalkDay: { not: today } },
        data: { lastTalkDay: today, points: { increment: 8 } },
      });
      if (claim.count === 0) return 0;
      const updated = await tx.projectNpcRelation.findUniqueOrThrow({
        where: { userId_projectId_npcId: { userId, projectId: project.id, npcId } },
      });
      const nextHearts = HEART_THRESHOLDS.reduce<number>((acc, th, i) => (updated.points >= th ? i + 1 : acc), 0);
      if (nextHearts !== updated.hearts) {
        await tx.projectNpcRelation.update({ where: { id: updated.id }, data: { hearts: nextHearts } });
      }
      return 8;
    });

    if (pointsAdded > 0) {
      await advanceQuests(userId, project.id, island, { kind: "talk_npc" });
      await touchIslandStreak(userId, island.id, project.id);
    }
    const fresh = await prisma.projectIsland.findUniqueOrThrow({ where: { id: island.id } });
    const bundle = await buildFullIslandBundle(userId, project.id, fresh);
    res.json({ ok: true, pointsAdded, ...bundle });
  } catch (err) {
    console.error("[projects] npc talk error:", err);
    res.status(500).json({ error: "Không trò chuyện được với NPC." });
  }
});

/** POST /api/projects/:projectId/island/npcs/:npcId/gift — gift 1 harvested crop from inventory once/day. */
router.post("/:projectId/island/npcs/:npcId/gift", authenticate, async (req: Request, res: Response) => {
  try {
    const project = getProjectById(String(req.params.projectId || ""));
    if (!project) { res.status(404).json({ error: "Không tìm thấy dự án." }); return; }
    const npcId = String(req.params.npcId || "");
    if (!isValidNpcId(npcId)) { res.status(404).json({ error: "Không tìm thấy NPC." }); return; }
    const speciesId = parseIntInRange(req.body?.speciesId, 1, 5);
    if (speciesId === null) { res.status(400).json({ error: "Chọn 1 nông sản hợp lệ." }); return; }

    const def = NPC_CATALOG[npcId];
    const userId = req.user!.userId;
    const today = getTodayKey();
    const island = await getOrCreateIsland(userId, project.id, project.title);
    const prog = await getIslandProgressionState(userId, project.id, island);
    const reqTier = NPC_REQUIRED_TIER[npcId] ?? 0;
    if (!isStaffRole(req.user!.role) && prog.tier < reqTier) {
      res.status(403).json({ error: `${def.name} chưa xuất hiện — hãy mở khóa thêm tiến trình đảo nhé!` });
      return;
    }
    if (def.weekendOrStarfallOnly) {
      const weather = await getActiveWeather();
      if (!isWeekendIct() && weather.id !== "starfall") {
        res.status(403).json({ error: `${def.name} chỉ ghé đảo vào cuối tuần hoặc Mưa Sao Băng.` });
        return;
      }
    }
    if (!isSpeciesUnlockedForIsland(island.seedLevel, speciesId)) {
      res.status(403).json({ error: "Bạn chưa mở khóa cấp hạt giống của nông sản này!" });
      return;
    }

    const isFavorite = speciesId === def.favoriteSpecies;
    const pointsAdded = isFavorite ? 22 : 12;

    try {
      await prisma.$transaction(async (tx) => {
        await tx.projectNpcRelation.upsert({
          where: { userId_projectId_npcId: { userId, projectId: project.id, npcId } },
          create: { userId, projectId: project.id, npcId, points: 0, hearts: 0, lastGiftDay: "" },
          update: {},
        });
        const claim = await tx.projectNpcRelation.updateMany({
          where: { userId, projectId: project.id, npcId, lastGiftDay: { not: today } },
          data: { lastGiftDay: today, points: { increment: pointsAdded } },
        });
        if (claim.count === 0) throw new Error("ALREADY_GIFTED");

        const freshIsl = await tx.projectIsland.findUniqueOrThrow({ where: { id: island.id } });
        const inv = parseInventory(freshIsl.inventoryJson);
        const key = String(speciesId);
        if ((inv[key] ?? 0) < 1) throw new Error("NO_ITEM");
        inv[key] -= 1;
        if (inv[key] <= 0) delete inv[key];
        const updInv = await tx.projectIsland.updateMany({
          where: { id: island.id, inventoryJson: freshIsl.inventoryJson },
          data: { inventoryJson: JSON.stringify(inv) },
        });
        if (updInv.count === 0) throw new Error("STALE_INV");

        const updatedRel = await tx.projectNpcRelation.findUniqueOrThrow({
          where: { userId_projectId_npcId: { userId, projectId: project.id, npcId } },
        });
        const nextHearts = HEART_THRESHOLDS.reduce<number>((acc, th, i) => (updatedRel.points >= th ? i + 1 : acc), 0);
        if (nextHearts !== updatedRel.hearts) {
          await tx.projectNpcRelation.update({ where: { id: updatedRel.id }, data: { hearts: nextHearts } });
        }
      });
    } catch (txErr: any) {
      if (txErr?.message === "ALREADY_GIFTED") {
        res.status(400).json({ error: "Hôm nay bạn đã tặng quà cho NPC này rồi!" });
        return;
      }
      if (txErr?.message === "NO_ITEM") {
        res.status(400).json({ error: "Kho chưa có loại nông sản này — cử Mochi đi gặt trước nhé!" });
        return;
      }
      if (txErr?.message === "STALE_INV") {
        res.status(409).json({ error: "Kho vừa thay đổi, thử lại nhé!" });
        return;
      }
      throw txErr;
    }

    const fresh = await prisma.projectIsland.findUniqueOrThrow({ where: { id: island.id } });
    const bundle = await buildFullIslandBundle(userId, project.id, fresh);
    res.json({ ok: true, isFavorite, pointsAdded, ...bundle });
  } catch (err) {
    console.error("[projects] npc gift error:", err);
    res.status(500).json({ error: "Không tặng quà được." });
  }
});

/** POST /api/projects/:projectId/island/npcs/:npcId/claim-heart — claim 1-time NPC heart milestone reward. */
router.post("/:projectId/island/npcs/:npcId/claim-heart", authenticate, async (req: Request, res: Response) => {
  try {
    const project = getProjectById(String(req.params.projectId || ""));
    if (!project) { res.status(404).json({ error: "Không tìm thấy dự án." }); return; }
    const npcId = String(req.params.npcId || "");
    if (!isValidNpcId(npcId)) { res.status(404).json({ error: "Không tìm thấy NPC." }); return; }
    const heart = parseIntInRange(req.body?.heart, 1, 5);
    const def = NPC_CATALOG[npcId];
    const reward = heart !== null ? def.rewards.find((r) => r.heart === heart) : undefined;
    if (!reward || heart === null) { res.status(400).json({ error: "Mốc tim không hợp lệ." }); return; }

    const userId = req.user!.userId;
    const islandCheck = await getOrCreateIsland(userId, project.id, project.title);
    const prog = await getIslandProgressionState(userId, project.id, islandCheck);
    const reqTier = NPC_REQUIRED_TIER[npcId] ?? 0;
    if (!isStaffRole(req.user!.role) && prog.tier < reqTier) {
      res.status(403).json({ error: `${def.name} chưa xuất hiện!` });
      return;
    }
    if (def.weekendOrStarfallOnly) {
      const weather = await getActiveWeather();
      if (!isWeekendIct() && weather.id !== "starfall") {
        res.status(403).json({ error: `${def.name} chỉ ghé đảo vào cuối tuần hoặc Mưa Sao Băng.` });
        return;
      }
    }
    const rel = await prisma.projectNpcRelation.findUnique({
      where: { userId_projectId_npcId: { userId, projectId: project.id, npcId } },
    });
    if (!rel || rel.hearts < heart) { res.status(400).json({ error: "Chưa đạt đủ tim thân thiết." }); return; }
    let claimed: number[] = [];
    try { claimed = JSON.parse(rel.claimedHeartsJson || "[]"); } catch {}
    if (claimed.includes(heart)) { res.status(400).json({ error: "Đã nhận mốc tim này rồi." }); return; }

    const nextClaimed = JSON.stringify([...claimed, heart]);
    const upd = await prisma.projectNpcRelation.updateMany({
      where: { id: rel.id, claimedHeartsJson: rel.claimedHeartsJson },
      data: { claimedHeartsJson: nextClaimed },
    });
    if (upd.count === 0) { res.status(409).json({ error: "Đã nhận trước đó." }); return; }

    const island = await getOrCreateIsland(userId, project.id, project.title);
    if (reward.coins > 0) {
      await prisma.projectIsland.update({
        where: { id: island.id },
        data: { coins: { increment: reward.coins }, totalCoinsEarned: { increment: reward.coins } },
      });
    }
    if (reward.relicId) await grantRelic(island.id, reward.relicId);
    let tokensAwarded = 0;
    if (reward.tokens > 0) {
      const t = await awardTokens(userId, reward.tokens, {
        reason: "project_npc_heart",
        description: `Thân thiết ${def.name} đạt ${heart}♥`,
        refType: "project_npc",
        refId: `${project.id}:${npcId}:h${heart}`,
      });
      if (t.awarded) tokensAwarded = reward.tokens;
    }
    const fresh = await prisma.projectIsland.findUniqueOrThrow({ where: { id: island.id } });
    const bundle = await buildFullIslandBundle(userId, project.id, fresh);
    res.json({ ok: true, coinsAwarded: reward.coins, tokensAwarded, relicId: reward.relicId ?? null, ...bundle });
  } catch (err) {
    console.error("[projects] claim-heart error:", err);
    res.status(500).json({ error: "Không nhận được quà mốc tim." });
  }
});

/** POST /api/projects/:projectId/island/bestiary/claim — claim 1-time Bestiary collection milestone. */
router.post("/:projectId/island/bestiary/claim", authenticate, async (req: Request, res: Response) => {
  try {
    const project = getProjectById(String(req.params.projectId || ""));
    if (!project) { res.status(404).json({ error: "Không tìm thấy dự án." }); return; }
    const count = Math.trunc(Number(req.body?.count || 0));
    const ms = BESTIARY_MILESTONES.find((m) => m.count === count);
    if (!ms) { res.status(400).json({ error: "Mốc Sổ Tay không hợp lệ." }); return; }
    const userId = req.user!.userId;
    const islandCheck = await getOrCreateIsland(userId, project.id, project.title);
    const prog = await getIslandProgressionState(userId, project.id, islandCheck);
    if (!isStaffRole(req.user!.role) && prog.tier < 4) {
      res.status(403).json({ error: "Hoàn thành ít nhất 2 Màn để mở khóa Sổ Tay Nông Sản!" });
      return;
    }
    const unlocked = await prisma.projectBestiaryEntry.count({ where: { userId, projectId: project.id } });
    if (unlocked < ms.count) { res.status(400).json({ error: `Cần mở ít nhất ${ms.count} ô Sổ Tay.` }); return; }

    const t = await awardTokens(userId, ms.tokens, {
      reason: "project_bestiary_milestone",
      description: `Sổ Tay Nông Sản: ${ms.count}/25 (${ms.title})`,
      refType: "project_bestiary",
      refId: `${project.id}:bestiary:${ms.count}`,
    });
    if (!t.awarded) { res.status(400).json({ error: "Bạn đã nhận mốc Sổ Tay này rồi." }); return; }

    const island = await getOrCreateIsland(userId, project.id, project.title);
    await prisma.projectIsland.update({
      where: { id: island.id },
      data: { coins: { increment: ms.coins }, totalCoinsEarned: { increment: ms.coins } },
    });
    const fresh = await prisma.projectIsland.findUniqueOrThrow({ where: { id: island.id } });
    const bundle = await buildFullIslandBundle(userId, project.id, fresh);
    res.json({ ok: true, coinsAwarded: ms.coins, tokensAwarded: ms.tokens, ...bundle });
  } catch (err) {
    console.error("[projects] bestiary claim error:", err);
    res.status(500).json({ error: "Không nhận được mốc Sổ Tay." });
  }
});

/** GET /api/projects/:projectId/weather — current class-wide weather. */
router.get("/:projectId/weather", authenticate, async (req: Request, res: Response) => {
  try {
    if (!getProjectById(String(req.params.projectId || ""))) {
      res.status(404).json({ error: "Không tìm thấy dự án." });
      return;
    }
    const weather = await getActiveWeather();
    res.json({ weather, catalog: WEATHER_ORDER.map((id) => WEATHER_CATALOG[id]) });
  } catch {
    res.status(500).json({ error: "Không tải được thời tiết." });
  }
});

/** POST /api/projects/:projectId/weather — teacher/admin live weather trigger (5–60 min). */
router.post("/:projectId/weather", authenticate, async (req: Request, res: Response) => {
  try {
    if (!getProjectById(String(req.params.projectId || ""))) {
      res.status(404).json({ error: "Không tìm thấy dự án." });
      return;
    }
    if (!isStaffRole(req.user!.role)) {
      res.status(403).json({ error: "Chỉ giáo viên hoặc quản trị viên mới có thể gọi thời tiết." });
      return;
    }
    const weatherId = String(req.body?.weatherId || "") as WeatherId;
    if (!(weatherId in WEATHER_CATALOG)) {
      res.status(400).json({ error: "Loại thời tiết không hợp lệ." });
      return;
    }
    const durationMinutes = Number(req.body?.durationMinutes || 15);
    const staffRow = await prisma.user.findUnique({ where: { id: req.user!.userId }, select: { fullName: true } });
    const weather = await triggerWeatherOverride(
      weatherId,
      durationMinutes,
      req.user!.userId,
      staffRow?.fullName || "Giáo viên",
    );
    res.json({ ok: true, weather });
  } catch (err) {
    console.error("[projects] weather trigger error:", err);
    res.status(500).json({ error: "Không kích hoạt được thời tiết." });
  }
});

registerProjectSocialRoutes(router, {
  getProjectById,
  normalizeLang,
  getOrCreateIsland,
  ensureMaterializedFarm,
  buildFullIslandBundle,
});

registerProjectEventRoutes(router, {
  getProjectById,
  normalizeLang,
  getOrCreateIsland,
  buildFullIslandBundle,
});

export default router;
