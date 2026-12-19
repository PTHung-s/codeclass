/**
 * Central registry for Project Studio projects, pluggable rule sets, and upcoming blueprints.
 *
 * Adding a new genre/project later requires only:
 * 1. Registering a `WorldRuleSet` (if it introduces new mechanics beyond `grid-harvest`).
 * 2. Adding a `ProjectDef` entry here (plus its matching `ThemePack` on the client).
 */

import { gridHarvestRuleSet } from "../rules/gridHarvest";
import type { ProjectDef, StageDef, UpcomingBlueprint, WorldRuleSet } from "../types";
import { sunlitHarvestProject } from "./sunlitHarvest";

const RULE_SETS: Record<string, WorldRuleSet<any>> = {
  [gridHarvestRuleSet.id]: gridHarvestRuleSet,
};

export const PROJECT_CATALOG: readonly ProjectDef<any>[] = [
  sunlitHarvestProject,
];

export const UPCOMING_BLUEPRINTS: readonly UpcomingBlueprint[] = [
  {
    id: "lantern-maze",
    title: "Mê Cung Đèn Lồng",
    tagline: "Dẫn Mochi băng rừng sương mù, tránh đầm lầy trọng số cao và mở rương kho báu bằng đường đi ngắn nhất.",
    worldKind: "grid",
    concepts: ["Mảng 2D", "Queue", "BFS / DFS", "Dijkstra"],
    difficulty: "intermediate",
    accent: "#0ea5e9",
  },
  {
    id: "cloud-bakery",
    title: "Tiệm Bánh Mây Trôi",
    tagline: "Quản lý hàng đợi khách đến mua bánh, ưu tiên đơn VIP, gom combo nguyên liệu và tối ưu doanh thu giờ cao điểm.",
    worldKind: "grid",
    concepts: ["Queue / Stack", "Priority Queue", "Sort", "Tham lam"],
    difficulty: "intermediate",
    accent: "#f59e0b",
  },
  {
    id: "starlight-bastion",
    title: "Thủ Thành Vườn Sao",
    tagline: "Viết AI chọn mục tiêu cho từng trụ phòng thủ và phân bổ ngân sách nâng cấp tối ưu qua các đợt thử thách.",
    worldKind: "grid",
    concepts: ["Struct / OOP", "Tham lam", "Quy hoạch động"],
    difficulty: "advanced",
    accent: "#8b5cf6",
  },
];

export function getRuleSet(ruleSetId: string): WorldRuleSet<any> | null {
  return RULE_SETS[ruleSetId] ?? null;
}

export function getProjectById(projectId: string): ProjectDef<any> | null {
  return PROJECT_CATALOG.find((p) => p.id === projectId || p.slug === projectId) ?? null;
}

export function getStageById(project: ProjectDef<any>, stageId: string): StageDef<any> | null {
  return project.stages.find((s) => s.id === stageId) ?? null;
}
