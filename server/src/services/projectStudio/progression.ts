/**
 * Canonical server-side progression gates, strict numeric validation,
 * and species unlock helpers for Project Studio.
 *
 * Mirrors `client/src/pages/projects/world2d/progression.ts` so UI hiding
 * is strictly backed by authoritative server enforcement.
 */

import prisma from "../../utils/prisma";
import { isStaffRole } from "../../utils/userPresentation";
import { ENABLED_CONTENT_TIERS, type ProjectDef, type StageDef } from "./types";
import { clampTier, SEED_TIERS } from "./island";

export type IslandTier = 0 | 1 | 2 | 3 | 4 | 5;

export const NPC_REQUIRED_TIER: Record<string, IslandTier> = {
  "co-may": 0,
  "cu-long-den": 2,
  "bac-bo": 2,
  "be-bap": 3,
  "cao-sao": 4,
  "doi-truong-soi": 5,
};

export function parseIntInRange(raw: unknown, min: number, max: number): number | null {
  if (typeof raw === "boolean" || raw === null || raw === undefined || raw === "") return null;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < min || n > max) return null;
  return n;
}

export function isSpeciesUnlockedForIsland(seedLevel: number, speciesId: number): boolean {
  const tier = clampTier(SEED_TIERS, seedLevel);
  return tier.variants.includes(speciesId);
}

export function computeServerProgressionTier(input: {
  clearedStages: number;
  totalCoinsEarned: number;
  handHarvestToday: number;
  deployedActive: boolean;
  deployedScore: number;
  ascensionLevel: number;
}): IslandTier {
  if (input.clearedStages >= 3 || input.ascensionLevel >= 2) return 5;
  if (input.clearedStages >= 2) return 4;
  if (input.clearedStages >= 1) return 3;
  if (input.deployedActive || input.deployedScore > 0) return 2;
  if (input.handHarvestToday > 0 || input.totalCoinsEarned > 0) return 1;
  return 0;
}

export async function getIslandProgressionState(
  userId: string,
  projectId: string,
  island: {
    totalCoinsEarned: number;
    handHarvestToday: number;
    deployedCode: string;
    deployedScore: number;
    ascensionLevel: number;
  },
): Promise<{
  tier: IslandTier;
  clearedStages: number;
  passedStageIds: Set<string>;
}> {
  const passedRows = await prisma.projectProgress.findMany({
    where: { userId, projectId, passed: true },
    select: { stageId: true },
  });
  const passedStageIds = new Set(passedRows.map((r) => r.stageId));
  const clearedStages = passedStageIds.size;
  const tier = computeServerProgressionTier({
    clearedStages,
    totalCoinsEarned: island.totalCoinsEarned,
    handHarvestToday: island.handHarvestToday,
    deployedActive: Boolean(island.deployedCode && island.deployedCode.trim().length > 0),
    deployedScore: island.deployedScore,
    ascensionLevel: island.ascensionLevel,
  });
  return { tier, clearedStages, passedStageIds };
}

export async function getPassedStageIds(userId: string, projectId: string): Promise<Set<string>> {
  const passedRows = await prisma.projectProgress.findMany({
    where: { userId, projectId, passed: true },
    select: { stageId: true },
  });
  return new Set(passedRows.map((r) => r.stageId));
}

export function isStageUnlocked(
  project: ProjectDef<any>,
  stage: StageDef<any>,
  passedStageIds: Set<string>,
  role: string,
): { ok: boolean; reason?: string } {
  const stageTier = stage.difficultyTier ?? (stage.index <= 3 ? "basic" : "intermediate");
  if (!ENABLED_CONTENT_TIERS.has(stageTier)) {
    return { ok: false, reason: "Màn chơi này hiện đang tạm khóa nội dung." };
  }
  if (isStaffRole(role)) return { ok: true };
  if (stage.index <= 1) return { ok: true };
  if (passedStageIds.has(stage.id)) return { ok: true };
  const prevStage = project.stages.find((s) => s.index === stage.index - 1);
  if (!prevStage || passedStageIds.has(prevStage.id)) return { ok: true };
  return {
    ok: false,
    reason: `Cần hoàn thành Màn ${prevStage.index} (${prevStage.title}) trước khi mở Màn ${stage.index}!`,
  };
}
