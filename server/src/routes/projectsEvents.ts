/**
 * Daily Code Challenge, Class Co-op World Events, Script Slots & Mastery Milestone
 * routes for CodeClass Project Studio.
 *
 * Privacy & fairness guarantees:
 * - Zero classmate source code, `modulesJson`, `scriptsJson`, `email`, or `coins` leaked
 *   on any leaderboard, event, or replay endpoint.
 * - All student names masked via `presentUserForViewer`.
 * - Zero web Token transfer between players; every `awardTokens` call uses an idempotent `refId`.
 * - Atomic escrow & optimistic concurrency inside `prisma.$transaction` for crop donations
 *   and milestone/tier claims.
 */

import type { Request, Response, Router } from "express";
import { authenticate } from "../middleware/auth";
import prisma from "../utils/prisma";
import { awardTokens } from "../utils/tokens";
import { isStaffRole, presentUserForViewer } from "../utils/userPresentation";
import { awardXp } from "../utils/xpLedger";
import {
  buildDailyChallengeStage,
  DAILY_CHALLENGE_REWARDS,
} from "../services/projectStudio/dailyChallenge";
import {
  buildIslandProjectShim,
  getTodayKey,
  MAX_ISLAND_REPLAY_BYTES,
  MAX_SCRIPT_CODE_CHARS,
  MAX_SCRIPT_NAME_CHARS,
  MAX_SCRIPT_SLOTS,
  parseInventory,
  type ScriptSlot,
} from "../services/projectStudio/island";
import {
  advanceQuests,
  claimMasteryMilestone,
  touchIslandStreak,
} from "../services/projectStudio/islandProgress";
import { buildInitialPreview, runProjectStage } from "../services/projectStudio/runner";
import type { ProjectDef, StudioLanguage } from "../services/projectStudio/types";
import {
  getDonationRateForSpecies,
  getWorldEventState,
  isValidFestivalId,
  MIN_PERSONAL_POINTS,
  parseClaimedTiers,
  recordEventContribution,
  resolveActiveEvent,
  triggerEventOverride,
  WORLD_EVENT_MILESTONES,
} from "../services/projectStudio/worldEvents";
import { getWeekKey } from "../services/projectStudio/island";
import {
  getIslandProgressionState,
  isSpeciesUnlockedForIsland,
  parseIntInRange,
} from "../services/projectStudio/progression";

export interface ProjectEventsDeps {
  getProjectById(id: string): ProjectDef<any> | null;
  normalizeLang(raw: unknown): StudioLanguage;
  getOrCreateIsland(userId: string, projectId: string, defaultTitle: string): Promise<any>;
  buildFullIslandBundle(userId: string, projectId: string, row: any): Promise<any>;
}

async function fetchDailyLeaderboard(projectId: string, dayKey: string, viewerRole: string) {
  const rows = await prisma.projectDailyChallengeEntry.findMany({
    where: {
      projectId,
      dayKey,
      score: { gt: 0 },
      user: { status: "active", role: "student" },
    },
    orderBy: [{ score: "desc" }, { steps: "asc" }, { updatedAt: "asc" }],
    take: 20,
    select: {
      id: true,
      userId: true,
      score: true,
      steps: true,
      stars: true,
      language: true,
      replayJson: true,
      updatedAt: true,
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

  return rows.map((r, idx) => {
    const safeUser = presentUserForViewer(r.user, viewerRole);
    return {
      id: r.id,
      rank: idx + 1,
      userId: r.userId,
      displayName: safeUser?.fullName ?? "Học viên",
      avatarUrl: r.user.avatarUrl,
      selectedMascot: r.user.selectedMascot || null,
      score: r.score,
      steps: r.steps,
      stars: r.stars,
      language: (r.language === "cpp" ? "cpp" : "python") as StudioLanguage,
      hasReplay: Boolean(r.replayJson),
      updatedAt: r.updatedAt.toISOString(),
    };
  });
}

export function registerProjectEventRoutes(router: Router, deps: ProjectEventsDeps) {
  const { getProjectById, normalizeLang, getOrCreateIsland, buildFullIslandBundle } = deps;

  // ── DAILY CODE CHALLENGE ──

  /** GET /api/projects/:projectId/daily-challenge — today's deterministic stage, modifier & leaderboard (zero classmate code). */
  router.get("/:projectId/daily-challenge", authenticate, async (req: Request, res: Response) => {
    try {
      const project = getProjectById(String(req.params.projectId || ""));
      if (!project) { res.status(404).json({ error: "Không tìm thấy dự án." }); return; }

      const userId = req.user!.userId;
      const viewerRole = req.user!.role;
      const islandCheck = await getOrCreateIsland(userId, project.id, project.title);
      const prog = await getIslandProgressionState(userId, project.id, islandCheck);
      if (!isStaffRole(viewerRole) && prog.tier < 4) {
        res.status(403).json({ error: "Hoàn thành ít nhất 2 Màn để mở khóa Thử Thách Hằng Ngày!" });
        return;
      }
      const dayKey = getTodayKey();
      const { modifier, stage } = buildDailyChallengeStage(project.id, dayKey);
      const shim = buildIslandProjectShim(project, stage);
      const initialState = buildInitialPreview(shim, stage);

      const [myRow, leaderboard] = await Promise.all([
        prisma.projectDailyChallengeEntry.findUnique({
          where: { projectId_dayKey_userId: { projectId: project.id, dayKey, userId } },
          select: {
            id: true,
            language: true,
            code: true,
            score: true,
            steps: true,
            stars: true,
            rewardClaimed: true,
            updatedAt: true,
          },
        }),
        fetchDailyLeaderboard(project.id, dayKey, viewerRole),
      ]);

      const myEntry = myRow
        ? {
            id: myRow.id,
            language: normalizeLang(myRow.language),
            code: myRow.code,
            score: myRow.score,
            steps: myRow.steps,
            stars: myRow.stars,
            rewardClaimed: myRow.rewardClaimed,
            updatedAt: myRow.updatedAt.toISOString(),
          }
        : null;

      const stagePayload = {
        id: stage.id,
        index: stage.index,
        title: stage.title,
        subtitle: stage.subtitle,
        concepts: stage.concepts,
        difficultyTier: stage.difficultyTier ?? "intermediate",
        goalText: stage.goalText,
        rules: stage.rules,
        hints: stage.hints,
        apiDocs: stage.apiDocs,
        allowTeleport: Boolean(stage.allowTeleport),
        maxCommands: stage.maxCommands,
        rewardXp: stage.rewardXp,
        rewardTokens: stage.rewardTokens,
        ranked: true,
        hiddenCaseCount: 0,
        starterPython: stage.starterPython,
        starterCpp: stage.starterCpp,
        initialState,
        progress: myEntry
          ? {
              language: myEntry.language,
              code: myEntry.code,
              passed: myEntry.stars > 0,
              stars: myEntry.stars,
              bestScore: myEntry.score,
              bestSteps: myEntry.steps,
              attempts: 1,
              completedAt: myEntry.stars > 0 ? myEntry.updatedAt : null,
              updatedAt: myEntry.updatedAt,
            }
          : null,
      };

      res.json({
        dayKey,
        modifier,
        stage: stagePayload,
        rewards: DAILY_CHALLENGE_REWARDS,
        myEntry,
        leaderboard,
      });
    } catch (err) {
      console.error("[projects] daily-challenge load error:", err);
      res.status(500).json({ error: "Không tải được Thử Thách Hằng Ngày." });
    }
  });

  /** POST /api/projects/:projectId/daily-challenge/run — test or submit today's Daily Challenge. */
  router.post("/:projectId/daily-challenge/run", authenticate, async (req: Request, res: Response) => {
    try {
      const project = getProjectById(String(req.params.projectId || ""));
      if (!project) { res.status(404).json({ error: "Không tìm thấy dự án." }); return; }

      const userId = req.user!.userId;
      const viewerRole = req.user!.role;
      const islandCheck = await getOrCreateIsland(userId, project.id, project.title);
      const prog = await getIslandProgressionState(userId, project.id, islandCheck);
      if (!isStaffRole(viewerRole) && prog.tier < 4) {
        res.status(403).json({ error: "Hoàn thành ít nhất 2 Màn để mở khóa Thử Thách Hằng Ngày!" });
        return;
      }
      const language = normalizeLang(req.body?.language);
      const code = String(req.body?.code ?? "");
      const mode: "run" | "submit" = req.body?.mode === "submit" ? "submit" : "run";
      const dayKey = getTodayKey();

      const { stage } = buildDailyChallengeStage(project.id, dayKey);
      const shim = buildIslandProjectShim(project, stage);
      const result = await runProjectStage({ project: shim, stage, language, code, mode });

      const rewardAwarded = {
        coins: 0,
        tokens: 0,
        xp: 0,
        festivalPoints: 0,
        isNewBest: false,
        isFirstClear: false,
      };

      if (mode === "submit" && result.status !== "empty" && result.status !== "blocked") {
        const { entry, isBetter } = await prisma.$transaction(async (tx) => {
          const existing = await tx.projectDailyChallengeEntry.findUnique({
            where: { projectId_dayKey_userId: { projectId: project.id, dayKey, userId } },
          });

          const better =
            result.passed &&
            (!existing ||
              existing.stars === 0 ||
              result.score > existing.score ||
              (result.score === existing.score &&
                result.steps > 0 &&
                (existing.steps === 0 || result.steps < existing.steps)));

          let replayJson: string | undefined;
          if (better) {
            const serialized = JSON.stringify(result.events);
            if (serialized.length <= MAX_ISLAND_REPLAY_BYTES) replayJson = serialized;
          }

          const saved = await tx.projectDailyChallengeEntry.upsert({
            where: { projectId_dayKey_userId: { projectId: project.id, dayKey, userId } },
            create: {
              projectId: project.id,
              dayKey,
              userId,
              language,
              code,
              score: result.passed ? result.score : 0,
              steps: result.passed ? result.steps : 0,
              stars: result.passed ? result.stars : 0,
              replayJson: replayJson ?? null,
            },
            update: {
              language,
              code,
              ...(better
                ? {
                    score: result.score,
                    steps: result.steps,
                    stars: Math.max(existing?.stars ?? 0, result.stars),
                    ...(replayJson !== undefined ? { replayJson } : {}),
                  }
                : {}),
            },
          });
          return { entry: saved, isBetter: better };
        });

        if (isBetter) rewardAwarded.isNewBest = true;

        if (result.passed) {
          const island = await getOrCreateIsland(userId, project.id, project.title);

          // Atomic first-pass daily participation claim
          const firstClaim = await prisma.projectDailyChallengeEntry.updateMany({
            where: { id: entry.id, rewardClaimed: false },
            data: { rewardClaimed: true },
          });

          if (firstClaim.count > 0) {
            rewardAwarded.isFirstClear = true;
            rewardAwarded.coins += DAILY_CHALLENGE_REWARDS.participateCoins;
            rewardAwarded.festivalPoints = 35;

            await prisma.projectIsland.update({
              where: { id: island.id },
              data: {
                coins: { increment: DAILY_CHALLENGE_REWARDS.participateCoins },
                totalCoinsEarned: { increment: DAILY_CHALLENGE_REWARDS.participateCoins },
                totalDailySprints: { increment: 1 },
              },
            });

            const freshIsland = await prisma.projectIsland.findUniqueOrThrow({ where: { id: island.id } });
            const [xpOk] = await Promise.all([
              awardXp(userId, DAILY_CHALLENGE_REWARDS.xp, {
                reason: "project_daily_challenge",
                description: `Thử Thách Hằng Ngày (${dayKey})`,
                refType: "project_daily_challenge",
                refId: `${project.id}:${dayKey}`,
              }),
              advanceQuests(userId, project.id, freshIsland, { kind: "daily_sprint" }),
              touchIslandStreak(userId, freshIsland.id, project.id, dayKey),
              recordEventContribution(userId, project.id, 35),
            ]);
            if (xpOk) rewardAwarded.xp = DAILY_CHALLENGE_REWARDS.xp;
          }

          // Idempotent 3-star bonus (deduped via TokenTransaction unique dedupKey!)
          if (result.stars >= 3) {
            const tokRes = await awardTokens(userId, DAILY_CHALLENGE_REWARDS.threeStarTokens, {
              reason: "project_daily_challenge_3star",
              description: `Đạt 3★ Thử Thách Hằng Ngày (${dayKey})`,
              refType: "project_daily_3star",
              refId: `${project.id}:${dayKey}`,
            });
            if (tokRes.awarded) {
              rewardAwarded.tokens = DAILY_CHALLENGE_REWARDS.threeStarTokens;
              rewardAwarded.coins += DAILY_CHALLENGE_REWARDS.threeStarCoins;
              await prisma.projectIsland.update({
                where: { id: island.id },
                data: {
                  coins: { increment: DAILY_CHALLENGE_REWARDS.threeStarCoins },
                  totalCoinsEarned: { increment: DAILY_CHALLENGE_REWARDS.threeStarCoins },
                },
              });
            }
          }
        }
      }

      const leaderboard = mode === "submit" ? await fetchDailyLeaderboard(project.id, dayKey, viewerRole) : undefined;
      res.json({
        ...result,
        dayKey,
        reward: rewardAwarded,
        ...(leaderboard ? { leaderboard } : {}),
      });
    } catch (err) {
      console.error("[projects] daily-challenge run error:", err);
      res.status(500).json({ error: "Không chạy được mã nguồn Thử Thách Hằng Ngày." });
    }
  });

  /** GET /api/projects/:projectId/daily-challenge/replay/:entryId — watch verified replay (strictly ZERO source code leaked). */
  router.get("/:projectId/daily-challenge/replay/:entryId", authenticate, async (req: Request, res: Response) => {
    try {
      const project = getProjectById(String(req.params.projectId || ""));
      if (!project) { res.status(404).json({ error: "Không tìm thấy dự án." }); return; }

      const entryId = String(req.params.entryId || "");
      const row = await prisma.projectDailyChallengeEntry.findFirst({
        where: { id: entryId, projectId: project.id, score: { gt: 0 }, user: { status: "active" } },
        select: {
          id: true,
          dayKey: true,
          score: true,
          steps: true,
          stars: true,
          language: true,
          replayJson: true,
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
      if (!row || !row.replayJson) {
        res.status(404).json({ error: "Không tìm thấy bản phát lại." });
        return;
      }
      if (!isStaffRole(req.user!.role)) {
        const viewerIsland = await getOrCreateIsland(req.user!.userId, project.id, project.title);
        const prog = await getIslandProgressionState(req.user!.userId, project.id, viewerIsland);
        if (prog.tier < 4) {
          res.status(403).json({ error: "Hoàn thành ít nhất 2 Màn để mở khóa Thử Thách Hằng Ngày!" });
          return;
        }
        const myEntry = await prisma.projectDailyChallengeEntry.findUnique({
          where: { projectId_dayKey_userId: { projectId: project.id, dayKey: row.dayKey, userId: req.user!.userId } },
          select: { score: true },
        });
        if (!myEntry || myEntry.score <= 0) {
          res.status(403).json({ error: "Hãy vượt qua Thử Thách Ngày này trước khi xem bản phát lại của bạn khác!" });
          return;
        }
      }

      const { stage } = buildDailyChallengeStage(project.id, row.dayKey);
      const shim = buildIslandProjectShim(project, stage);
      const initialState = buildInitialPreview(shim, stage);
      const safeUser = presentUserForViewer(row.user, req.user!.role);

      let events: unknown[] = [];
      try {
        const parsed = JSON.parse(row.replayJson);
        if (Array.isArray(parsed)) events = parsed;
      } catch {
        events = [];
      }

      res.json({
        entry: {
          id: row.id,
          displayName: safeUser?.fullName ?? "Học viên",
          avatarUrl: row.user.avatarUrl,
          selectedMascot: row.user.selectedMascot || null,
          score: row.score,
          steps: row.steps,
          stars: row.stars,
          language: normalizeLang(row.language),
          dayKey: row.dayKey,
        },
        initialState,
        events,
      });
    } catch (err) {
      console.error("[projects] daily-challenge replay error:", err);
      res.status(500).json({ error: "Không tải được bản phát lại." });
    }
  });

  // ── CLASS CO-OP WORLD EVENTS / FESTIVALS ──

  /** GET /api/projects/:projectId/events/current — active festival state, shared progress & masked contributors. */
  router.get("/:projectId/events/current", authenticate, async (req: Request, res: Response) => {
    try {
      const project = getProjectById(String(req.params.projectId || ""));
      if (!project) { res.status(404).json({ error: "Không tìm thấy dự án." }); return; }

      const userId = req.user!.userId;
      const island = await getOrCreateIsland(userId, project.id, project.title);
      const prog = await getIslandProgressionState(userId, project.id, island);
      if (!isStaffRole(req.user!.role) && prog.tier < 4) {
        res.status(403).json({ error: "Hoàn thành ít nhất 2 Màn để mở khóa Lễ Hội Toàn Lớp!" });
        return;
      }
      const event = await getWorldEventState(userId, project.id, req.user!.role, island.inventoryJson);
      res.json(event);
    } catch (err) {
      console.error("[projects] events current error:", err);
      res.status(500).json({ error: "Không tải được Lễ Hội Toàn Lớp." });
    }
  });

  /** POST /api/projects/:projectId/events/donate — atomic crop escrow donation for festival points + Xu. */
  router.post("/:projectId/events/donate", authenticate, async (req: Request, res: Response) => {
    try {
      const project = getProjectById(String(req.params.projectId || ""));
      if (!project) { res.status(404).json({ error: "Không tìm thấy dự án." }); return; }

      const userId = req.user!.userId;
      const speciesId = parseIntInRange(req.body?.speciesId, 1, 5);
      const qty = parseIntInRange(req.body?.qty, 1, 99);
      if (speciesId === null) {
        res.status(400).json({ error: "Loại nông sản không hợp lệ." });
        return;
      }
      if (qty === null) {
        res.status(400).json({ error: "Số lượng đóng góp phải từ 1 đến 99." });
        return;
      }

      const [island, active] = await Promise.all([
        getOrCreateIsland(userId, project.id, project.title),
        resolveActiveEvent(),
      ]);
      const prog = await getIslandProgressionState(userId, project.id, island);
      if (!isStaffRole(req.user!.role) && prog.tier < 4) {
        res.status(403).json({ error: "Hoàn thành ít nhất 2 Màn để mở khóa Lễ Hội Toàn Lớp!" });
        return;
      }
      if (!isSpeciesUnlockedForIsland(island.seedLevel, speciesId)) {
        res.status(403).json({ error: "Bạn chưa mở khóa cấp hạt giống của nông sản này!" });
        return;
      }
      const rate = getDonationRateForSpecies(active.def.bonusSpeciesId, speciesId);
      if (!rate) {
        res.status(400).json({ error: "Loại nông sản không hợp lệ." });
        return;
      }

      const inv = parseInventory(island.inventoryJson);
      const sk = String(speciesId);
      if ((inv[sk] ?? 0) < qty) {
        res.status(400).json({ error: `Kho chỉ còn ${inv[sk] ?? 0} quả loại này.` });
        return;
      }
      inv[sk] -= qty;
      if (inv[sk] <= 0) delete inv[sk];

      const pointsAdded = rate.pointsPerUnit * qty;
      const coinsEarned = rate.coinsPerUnit * qty;

      await prisma.$transaction(async (tx) => {
        const upd = await tx.projectIsland.updateMany({
          where: { id: island.id, inventoryJson: island.inventoryJson },
          data: {
            inventoryJson: JSON.stringify(inv),
            coins: { increment: coinsEarned },
            totalCoinsEarned: { increment: coinsEarned },
          },
        });
        if (upd.count === 0) throw new Error("STALE_INV");

        await tx.projectEventContribution.upsert({
          where: { projectId_eventKey_userId: { projectId: project.id, eventKey: active.eventKey, userId } },
          create: {
            projectId: project.id,
            eventKey: active.eventKey,
            userId,
            points: pointsAdded,
            donatedCrops: qty,
          },
          update: {
            points: { increment: pointsAdded },
            donatedCrops: { increment: qty },
          },
        });
      });

      const fresh = await prisma.projectIsland.findUniqueOrThrow({ where: { id: island.id } });
      const [event, bundle] = await Promise.all([
        getWorldEventState(userId, project.id, req.user!.role, fresh.inventoryJson),
        buildFullIslandBundle(userId, project.id, fresh),
      ]);

      res.json({
        ok: true,
        pointsAdded,
        coinsEarned,
        isBonus: rate.isBonus,
        event,
        ...bundle,
      });
    } catch (err: any) {
      if (err?.message === "STALE_INV") {
        res.status(409).json({ error: "Kho vừa thay đổi, thử lại nhé!" });
        return;
      }
      console.error("[projects] event donate error:", err);
      res.status(500).json({ error: "Không đóng góp được cho Lễ Hội." });
    }
  });

  /** POST /api/projects/:projectId/events/claim/:tier — claim shared class festival milestone tier (1..3). */
  router.post("/:projectId/events/claim/:tier", authenticate, async (req: Request, res: Response) => {
    try {
      const project = getProjectById(String(req.params.projectId || ""));
      if (!project) { res.status(404).json({ error: "Không tìm thấy dự án." }); return; }

      const tier = parseIntInRange(req.params.tier, 1, 3);
      const ms = tier !== null ? WORLD_EVENT_MILESTONES.find((m) => m.tier === tier) : undefined;
      if (!ms) {
        res.status(400).json({ error: "Mốc thưởng lễ hội không hợp lệ (chọn 1–3)." });
        return;
      }

      const userId = req.user!.userId;
      const active = await resolveActiveEvent();
      const weekKey = getWeekKey();
      const [agg, myRow, island] = await Promise.all([
        prisma.projectEventContribution.aggregate({
          where: { projectId: project.id, eventKey: active.eventKey, user: { status: "active", role: "student" } },
          _sum: { points: true },
        }),
        prisma.projectEventContribution.findUnique({
          where: { projectId_eventKey_userId: { projectId: project.id, eventKey: active.eventKey, userId } },
        }),
        getOrCreateIsland(userId, project.id, project.title),
      ]);
      const prog = await getIslandProgressionState(userId, project.id, island);
      if (!isStaffRole(req.user!.role) && prog.tier < 4) {
        res.status(403).json({ error: "Hoàn thành ít nhất 2 Màn để nhận quà Lễ Hội!" });
        return;
      }

      const totalClassPoints = agg._sum.points ?? 0;
      if (totalClassPoints < ms.targetPoints) {
        res.status(400).json({ error: `Cả lớp cần đạt ${ms.targetPoints} điểm lễ hội (hiện ${totalClassPoints}).` });
        return;
      }
      const minPersonal = MIN_PERSONAL_POINTS[ms.tier] ?? 20;
      if (!myRow || myRow.points < minPersonal) {
        res.status(400).json({ error: `Cần đóng góp ít nhất ${minPersonal} điểm cá nhân để nhận mốc ${ms.tier}!` });
        return;
      }
      const claimed = parseClaimedTiers(myRow.claimedTiersJson);
      if (claimed.includes(ms.tier)) {
        res.status(400).json({ error: "Bạn đã nhận mốc quà lễ hội này rồi." });
        return;
      }

      const nextClaimedJson = JSON.stringify([...claimed, ms.tier]);
      const claimUpd = await prisma.projectEventContribution.updateMany({
        where: { id: myRow.id, claimedTiersJson: myRow.claimedTiersJson },
        data: { claimedTiersJson: nextClaimedJson },
      });
      if (claimUpd.count === 0) {
        res.status(409).json({ error: "Bạn vừa nhận mốc quà này trước đó." });
        return;
      }

      await prisma.projectIsland.update({
        where: { id: island.id },
        data: {
          ...(ms.coins > 0 ? { coins: { increment: ms.coins }, totalCoinsEarned: { increment: ms.coins } } : {}),
          ...(ms.fertilizer > 0 ? { fertilizer: { increment: ms.fertilizer } } : {}),
        },
      });

      let tokensAwarded = 0;
      if (ms.tokens > 0) {
        const tokRes = await awardTokens(userId, ms.tokens, {
          reason: "project_world_event_tier",
          description: `${active.def.name} — Mốc ${ms.tier} (${ms.title})`,
          refType: "project_event_tier",
          refId: `${project.id}:${weekKey}:tier${ms.tier}`,
        });
        if (tokRes.awarded) tokensAwarded = ms.tokens;
      }

      const fresh = await prisma.projectIsland.findUniqueOrThrow({ where: { id: island.id } });
      const [event, bundle] = await Promise.all([
        getWorldEventState(userId, project.id, req.user!.role, fresh.inventoryJson),
        buildFullIslandBundle(userId, project.id, fresh),
      ]);

      res.json({
        ok: true,
        coinsAwarded: ms.coins,
        tokensAwarded,
        fertilizerAwarded: ms.fertilizer,
        event,
        ...bundle,
      });
    } catch (err) {
      console.error("[projects] event claim error:", err);
      res.status(500).json({ error: "Không nhận được quà lễ hội." });
    }
  });

  /** POST /api/projects/:projectId/events/trigger — staff-only active festival switcher. */
  router.post("/:projectId/events/trigger", authenticate, async (req: Request, res: Response) => {
    try {
      const project = getProjectById(String(req.params.projectId || ""));
      if (!project) { res.status(404).json({ error: "Không tìm thấy dự án." }); return; }
      if (!isStaffRole(req.user!.role)) {
        res.status(403).json({ error: "Chỉ giáo viên hoặc quản trị viên mới có thể kích hoạt Lễ Hội." });
        return;
      }

      const rawId = req.body?.eventId ?? req.body?.festivalId ?? "";
      if (!isValidFestivalId(rawId)) {
        res.status(400).json({ error: "Mã lễ hội không hợp lệ." });
        return;
      }
      const durationHours = Number(req.body?.durationHours || 72);
      const staffRow = await prisma.user.findUnique({
        where: { id: req.user!.userId },
        select: { fullName: true },
      });
      await triggerEventOverride(
        rawId,
        req.user!.userId,
        staffRow?.fullName || "Giáo viên",
        durationHours,
      );

      const island = await getOrCreateIsland(req.user!.userId, project.id, project.title);
      const event = await getWorldEventState(req.user!.userId, project.id, req.user!.role, island.inventoryJson);
      res.json({ ok: true, event });
    } catch (err) {
      console.error("[projects] event trigger error:", err);
      res.status(500).json({ error: "Không kích hoạt được Lễ Hội." });
    }
  });

  // ── BOT SCRIPT SLOTS (UP TO 3 SAVED SCRIPTS) ──

  /** PUT /api/projects/:projectId/island/scripts — save up to 3 Bot script slots. */
  router.put("/:projectId/island/scripts", authenticate, async (req: Request, res: Response) => {
    try {
      const project = getProjectById(String(req.params.projectId || ""));
      if (!project) { res.status(404).json({ error: "Không tìm thấy dự án." }); return; }

      const rawSlots = req.body?.slots;
      if (!Array.isArray(rawSlots)) {
        res.status(400).json({ error: "Danh sách kịch bản không hợp lệ." });
        return;
      }
      if (rawSlots.length > MAX_SCRIPT_SLOTS) {
        res.status(400).json({ error: `Chỉ lưu tối đa ${MAX_SCRIPT_SLOTS} kịch bản Bot.` });
        return;
      }

      const nowIso = new Date().toISOString();
      const cleaned: ScriptSlot[] = [];
      const seenIds = new Set<string>();
      for (let i = 0; i < rawSlots.length; i++) {
        const item = rawSlots[i];
        if (!item || typeof item !== "object" || Array.isArray(item)) {
          res.status(400).json({ error: "Định dạng kịch bản không hợp lệ." });
          return;
        }
        const rec = item as Record<string, unknown>;
        const code = String(rec.code ?? "");
        if (code.length > MAX_SCRIPT_CODE_CHARS) {
          res.status(400).json({ error: `Mã nguồn mỗi kịch bản tối đa ${MAX_SCRIPT_CODE_CHARS} ký tự.` });
          return;
        }
        const nameRaw = String(rec.name ?? "").trim();
        if (nameRaw.length > MAX_SCRIPT_NAME_CHARS) {
          res.status(400).json({ error: `Tên kịch bản tối đa ${MAX_SCRIPT_NAME_CHARS} ký tự.` });
          return;
        }
        let id =
          typeof rec.id === "string" && rec.id.trim().length > 0
            ? rec.id.trim().slice(0, 32)
            : `slot-${i + 1}`;
        if (seenIds.has(id)) {
          let n = 1;
          while (seenIds.has(`slot-${n}`)) n++;
          id = `slot-${n}`;
        }
        seenIds.add(id);

        cleaned.push({
          id,
          name: nameRaw || `Kịch bản #${i + 1}`,
          language: normalizeLang(rec.language),
          code,
          updatedAt: nowIso,
        });
      }

      const userId = req.user!.userId;
      const island = await getOrCreateIsland(userId, project.id, project.title);
      const prog = await getIslandProgressionState(userId, project.id, island);
      if (!isStaffRole(req.user!.role) && prog.tier < 2) {
        res.status(403).json({ error: "Hãy chạy Bot/Mochi lần đầu để mở khóa kịch bản Bot!" });
        return;
      }
      const fresh = await prisma.projectIsland.update({
        where: { id: island.id },
        data: { scriptsJson: JSON.stringify(cleaned) },
      });
      const bundle = await buildFullIslandBundle(userId, project.id, fresh);
      res.json({ ok: true, scripts: cleaned, ...bundle });
    } catch (err) {
      console.error("[projects] scripts save error:", err);
      res.status(500).json({ error: "Không lưu được danh sách kịch bản Bot." });
    }
  });

  // ── PERMANENT ISLAND MASTERY MILESTONES ──

  /** POST /api/projects/:projectId/island/milestones/:milestoneId/claim — claim 1-time mastery milestone. */
  router.post("/:projectId/island/milestones/:milestoneId/claim", authenticate, async (req: Request, res: Response) => {
    try {
      const project = getProjectById(String(req.params.projectId || ""));
      if (!project) { res.status(404).json({ error: "Không tìm thấy dự án." }); return; }

      const userId = req.user!.userId;
      const milestoneId = String(req.params.milestoneId || "");
      const island = await getOrCreateIsland(userId, project.id, project.title);
      const prog = await getIslandProgressionState(userId, project.id, island);
      if (!isStaffRole(req.user!.role) && prog.tier < 2) {
        res.status(403).json({ error: "Hãy chạy Bot/Mochi lần đầu để mở khóa cột mốc!" });
        return;
      }
      const claimRes = await claimMasteryMilestone(userId, project.id, milestoneId);
      if (!claimRes.ok) {
        res.status(claimRes.status).json({ error: claimRes.error });
        return;
      }

      const fresh = await prisma.projectIsland.findUniqueOrThrow({ where: { id: island.id } });
      const bundle = await buildFullIslandBundle(userId, project.id, fresh);
      res.json({
        ok: true,
        coinsAwarded: claimRes.coinsAwarded,
        tokensAwarded: claimRes.tokensAwarded,
        ...bundle,
      });
    } catch (err) {
      console.error("[projects] milestone claim error:", err);
      res.status(500).json({ error: "Không nhận được mốc thành tựu." });
    }
  });
}
