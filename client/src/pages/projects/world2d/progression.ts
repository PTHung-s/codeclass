/**
 * Progressive Disclosure ("hide everything on Day 1, reveal step-by-step") for
 * Thu Hoạch Nắng Mai's 2D Storybook Valley.
 *
 * Strictly derived from existing persisted `IslandData` + stage completion counts
 * — zero new DB columns needed, monotonic across progression, and supports an
 * optional teacher/admin "preview full island" override.
 */

import type { IslandData, IslandStationId, NpcId } from "../types";

export interface IslandGuideStep {
  stepLabel: string;
  text: string;
  action: "harvest" | "code" | "stage1" | "upgrade";
}

export interface IslandProgression {
  tier: 0 | 1 | 2 | 3 | 4 | 5;
  stations: Set<IslandStationId>;
  npcs: Set<NpcId>;
  showBridge: boolean;
  showPlotPill: boolean;
  showStageSwitcher: boolean;
  visibleStageCount: number;
  showWeather: boolean;
  showDailyQuests: boolean;
  showUpgrades: boolean;
  showBestiary: boolean;
  showAscension: boolean;
  showViewToggle: boolean;
  showResetCamera: boolean;
  showVillage: boolean;
  showMarket: boolean;
  showMachines: boolean;
  showDailyChallenge: boolean;
  showFestival: boolean;
  highlightStation: IslandStationId | null;
  guide: IslandGuideStep | null;
  unlockToast: string | null;
}

export function computeIslandProgression(
  island: IslandData | null,
  clearedStages: number,
  previewAll = false,
): IslandProgression {
  let tier: 0 | 1 | 2 | 3 | 4 | 5 = 0;

  if (previewAll) {
    tier = 5;
  } else if (clearedStages >= 3 || (island?.ascensionLevel ?? 1) >= 2) {
    tier = 5;
  } else if (clearedStages >= 2) {
    tier = 4;
  } else if (clearedStages >= 1) {
    tier = 3;
  } else if (Boolean(island?.deployed.active) || (island?.deployed.bestScore ?? 0) > 0) {
    tier = 2;
  } else if ((island?.handHarvest.usedToday ?? 0) > 0 || (island?.totalCoinsEarned ?? 0) > 0) {
    tier = 1;
  }

  const stations = new Set<IslandStationId>(["bot-station"]);
  if (tier >= 2) {
    stations.add("quest-board");
    stations.add("upgrade-barn");
  }
  if (tier >= 3) {
    stations.add("machine-workshop");
    stations.add("market-stall");
  }
  if (tier >= 4) {
    stations.add("village-portal");
    stations.add("festival-pavilion");
  }

  const npcs = new Set<NpcId>(["co-may"]);
  if (tier >= 2) {
    npcs.add("cu-long-den");
    npcs.add("bac-bo");
  }
  if (tier >= 3) npcs.add("be-bap");
  if (tier >= 4) npcs.add("cao-sao");
  if (tier >= 5) npcs.add("doi-truong-soi");

  const highlightStation: IslandStationId | null =
    tier === 1
      ? "bot-station"
      : tier === 2
        ? "quest-board"
        : tier === 3
          ? "upgrade-barn"
          : null;

  let guide: IslandGuideStep | null = null;
  if (!previewAll) {
    if (tier === 0) {
      guide = {
        stepLabel: "Bước 1/4",
        text: "Bấm cây chín để hái, đất trống để gieo, mầm khô để tưới ×2!",
        action: "harvest",
      };
    } else if (tier === 1) {
      guide = {
        stepLabel: "Bước 2/4",
        text: "Mở CODE và chạy thử để gặt tự động cả vườn!",
        action: "code",
      };
    } else if (tier === 2) {
      guide = {
        stepLabel: "Bước 3/4",
        text: "Hoàn thành Màn 1 để mở Xưởng Máy, Quầy Chợ & Bé Bắp!",
        action: "stage1",
      };
    } else if (tier === 3) {
      guide = {
        stepLabel: "Bước 4/4",
        text: "Ghé Bác Bơ nâng cấp ruộng hoặc mở khóa Cầu gỗ sang Làng & Lễ Hội!",
        action: "upgrade",
      };
    }
  }

  const unlockToast =
    tier === 2
      ? "Mở khóa Bảng Nhiệm Vụ, Kho Đỏ, Cụ Lồng Đèn & Bác Bơ!"
      : tier === 3
        ? "Mở khóa Xưởng Máy, Quầy Chợ, Bé Bắp, Thời tiết & Hợp đồng ngày!"
        : tier === 4
          ? "Mở khóa Cầu gỗ, Cổng Làng, Lễ Hội, Đấu Ngày, Sổ Tay & Cáo Sao!"
          : tier === 5
            ? "Mở khóa Đội Trưởng Sỏi, Nâng Đời Đảo & toàn bộ 10 Màn!"
            : null;

  return {
    tier,
    stations,
    npcs,
    showBridge: tier >= 4,
    showPlotPill: tier >= 1,
    showStageSwitcher: tier >= 2,
    visibleStageCount: previewAll ? 10 : Math.max(1, Math.min(10, clearedStages + 1)),
    showWeather: tier >= 3,
    showDailyQuests: tier >= 3,
    showUpgrades: tier >= 2,
    showBestiary: tier >= 4,
    showAscension: tier >= 5,
    showViewToggle: tier >= 5,
    showResetCamera: tier >= 2,
    showVillage: tier >= 4,
    showMarket: tier >= 3,
    showMachines: tier >= 3,
    showDailyChallenge: tier >= 4,
    showFestival: tier >= 4,
    highlightStation,
    guide,
    unlockToast,
  };
}
