/**
 * 8-tier Mastery Rank ladder — 100% independent of XP / Gacha / Streak.
 *
 * - Tiers 1..4 unlock automatically from unique AC (`passed: true`) problems
 *   along the Roadmap (self-practice cap at Tier 4).
 * - Tiers 5..8 require verified promotion (`verifiedRankTier >= tier`), either
 *   by passing a supervised Exam tagged with `promotionTier` (>= 60%, graded)
 *   or by direct teacher/admin approval.
 *
 * World percentile figures are transparent *estimates* referenced against
 * published USACO / Codeforces / learner progression distributions — never
 * presented as official Ministry/Olympiad certificates.
 */

export const MAX_AUTO_RANK_TIER = 4;
export const MIN_VERIFIED_RANK_TIER = 5;
export const MAX_RANK_TIER = 8;
export const PROMOTION_EXAM_PASS_RATIO = 0.6;

export type MasteryRequirementKey =
  | "totalAc"
  | "tier1PlusAc"
  | "tier2PlusAc"
  | "tier3PlusAc"
  | "tier4Ac"
  | "hardAc";

export interface MasteryRequirementDef {
  key: MasteryRequirementKey;
  label: string;
  target: number;
}

export interface MasteryRankDef {
  tier: number; // 1..8
  id: string;
  title: string;
  shortLabel: string;
  subtitle: string;
  benchmark: string;
  /** Estimated share of coding learners surpassed (null for Tier 1). */
  worldPercentile: number | null;
  requiresVerification: boolean;
  rewardTokens: number;
  biome: string;
  accent: string;
  icon: "sprout" | "leaf" | "tree" | "shield" | "award" | "medal" | "crown" | "trophy";
  requirements: MasteryRequirementDef[];
}

export const MASTERY_RANKS: readonly MasteryRankDef[] = [
  {
    tier: 1,
    id: "starter",
    title: "Khởi hành",
    shortLabel: "Khởi hành",
    subtitle: "Gieo hạt lập trình đầu tiên",
    benchmark: "Người mới bắt đầu",
    worldPercentile: null,
    requiresVerification: false,
    rewardTokens: 0,
    biome: "Rễ mầm",
    accent: "#a16207",
    icon: "sprout",
    requirements: [],
  },
  {
    tier: 2,
    id: "apprentice",
    title: "Tập sự Code",
    shortLabel: "Tập sự",
    subtitle: "Làm quen cú pháp & nhập xuất",
    benchmark: "Tương đương mức Nhập môn",
    worldPercentile: 30,
    requiresVerification: false,
    rewardTokens: 10,
    biome: "Chồi non",
    accent: "#65a30d",
    icon: "leaf",
    requirements: [{ key: "totalAc", label: "Bài AC duy nhất", target: 5 }],
  },
  {
    tier: 3,
    id: "foundation",
    title: "Vững Nền tảng",
    shortLabel: "Nền tảng",
    subtitle: "Thành thạo vòng lặp, mảng, xâu, hàm",
    benchmark: "Hoàn thiện nền tảng cơ bản",
    worldPercentile: 55,
    requiresVerification: false,
    rewardTokens: 20,
    biome: "Tán xanh",
    accent: "#16a34a",
    icon: "tree",
    requirements: [{ key: "totalAc", label: "Bài AC duy nhất", target: 20 }],
  },
  {
    tier: 4,
    id: "school-team",
    title: "Đội tuyển Trường",
    shortLabel: "ĐT Trường",
    subtitle: "Sẵn sàng thi cấp trường · Trần tự luyện",
    benchmark: "~HSG cấp Trường · ~USACO Bronze nhập môn",
    worldPercentile: 72,
    requiresVerification: false,
    rewardTokens: 35,
    biome: "Cành ngọc",
    accent: "#0d9488",
    icon: "shield",
    requirements: [
      { key: "totalAc", label: "Bài AC duy nhất", target: 45 },
      { key: "tier1PlusAc", label: "Bài CP Tầng 1–4", target: 15 },
    ],
  },
  {
    tier: 5,
    id: "district",
    title: "HSG Quận / Huyện",
    shortLabel: "HSG Quận",
    subtitle: "Xác thực qua thi hoặc giáo viên duyệt",
    benchmark: "~HSG Quận/Huyện · ~USACO Bronze",
    worldPercentile: 84,
    requiresVerification: true,
    rewardTokens: 60,
    biome: "Tán lam",
    accent: "#0284c7",
    icon: "award",
    requirements: [
      { key: "totalAc", label: "Bài AC duy nhất", target: 85 },
      { key: "tier1PlusAc", label: "Bài CP Tầng 1–4", target: 35 },
      { key: "tier2PlusAc", label: "Bài CP Tầng 2–4", target: 10 },
    ],
  },
  {
    tier: 6,
    id: "provincial",
    title: "HSG Tỉnh / TP",
    shortLabel: "HSG Tỉnh/TP",
    subtitle: "Thuật toán lõi, DP & đồ thị vững",
    benchmark: "~HSG Tỉnh/TP · ~USACO Silver / CF Specialist",
    worldPercentile: 93,
    requiresVerification: true,
    rewardTokens: 100,
    biome: "Tán chàm",
    accent: "#4f46e5",
    icon: "medal",
    requirements: [
      { key: "totalAc", label: "Bài AC duy nhất", target: 140 },
      { key: "tier2PlusAc", label: "Bài CP Tầng 2–4", target: 40 },
      { key: "tier3PlusAc", label: "Bài CP Tầng 3–4", target: 10 },
    ],
  },
  {
    tier: 7,
    id: "national-team",
    title: "Đội tuyển QG",
    shortLabel: "ĐT Quốc gia",
    subtitle: "DP nâng cao, đồ thị & CTDL",
    benchmark: "~HSG QG (KK–Ba) · ~USACO Gold / CF Expert",
    worldPercentile: 97.5,
    requiresVerification: true,
    rewardTokens: 160,
    biome: "Tán tử đằng",
    accent: "#9333ea",
    icon: "crown",
    requirements: [
      { key: "totalAc", label: "Bài AC duy nhất", target: 210 },
      { key: "tier3PlusAc", label: "Bài CP Tầng 3–4", target: 40 },
      { key: "tier4Ac", label: "Bài CP Tầng 4", target: 15 },
    ],
  },
  {
    tier: 8,
    id: "national",
    title: "HSG Quốc gia",
    shortLabel: "HSG Quốc gia",
    subtitle: "Đỉnh tán cây · Thực chiến HSG QG",
    benchmark: "~HSG QG (Nhì–Nhất) · ~USACO Platinum / CF CM+",
    worldPercentile: 99.2,
    requiresVerification: true,
    rewardTokens: 250,
    biome: "Vương miện vàng",
    accent: "#d97706",
    icon: "trophy",
    requirements: [
      { key: "totalAc", label: "Bài AC duy nhất", target: 280 },
      { key: "tier4Ac", label: "Bài CP Tầng 4", target: 45 },
      { key: "hardAc", label: "Bài Khó AC", target: 25 },
    ],
  },
] as const;

export interface StudentAcMetrics {
  totalAc: number;
  foundationAc: number;
  tier1Ac: number;
  tier2Ac: number;
  tier3Ac: number;
  tier4Ac: number;
  hardAc: number;
  completedPacks: number;
}

export interface EvaluatedRequirement {
  key: MasteryRequirementKey | "verification";
  label: string;
  current: number;
  target: number;
  met: boolean;
}

export interface MasteryEvaluation {
  currentTier: number;
  eligibleTier: number;
  verifiedTier: number;
  /** Next tier the student already satisfies AC for, awaiting exam/teacher verification. */
  pendingPromotionTier: number | null;
  currentRank: MasteryRankDef;
  nextRank: MasteryRankDef | null;
  /** 0..1 progress from currentTier toward nextRank (1.0 at Tier 8). */
  progressToNext: number;
  /** 0..100 normalized height along the climbing tree (Tier 1 = 0, Tier 8 = 100). */
  treeAltitude: number;
  nextRequirements: EvaluatedRequirement[];
  isCurrentVerified: boolean;
}

export function getMasteryRank(tier: number): MasteryRankDef {
  const clamped = Math.max(1, Math.min(MAX_RANK_TIER, Math.floor(tier || 1)));
  return MASTERY_RANKS[clamped - 1];
}

function metricValue(metrics: StudentAcMetrics, key: MasteryRequirementKey): number {
  switch (key) {
    case "totalAc":
      return metrics.totalAc;
    case "tier1PlusAc":
      return metrics.tier1Ac + metrics.tier2Ac + metrics.tier3Ac + metrics.tier4Ac;
    case "tier2PlusAc":
      return metrics.tier2Ac + metrics.tier3Ac + metrics.tier4Ac;
    case "tier3PlusAc":
      return metrics.tier3Ac + metrics.tier4Ac;
    case "tier4Ac":
      return metrics.tier4Ac;
    case "hardAc":
      return metrics.hardAc;
  }
}

export function evaluateMasteryRank(metrics: StudentAcMetrics, rawVerifiedTier: number = 0): MasteryEvaluation {
  const verifiedTier = Math.max(0, Math.min(MAX_RANK_TIER, Math.floor(rawVerifiedTier || 0)));

  let eligibleTier = 1;
  for (const rank of MASTERY_RANKS) {
    if (rank.tier === 1) continue;
    const allMet = rank.requirements.every((req) => metricValue(metrics, req.key) >= req.target);
    if (allMet) {
      eligibleTier = rank.tier;
    } else {
      break;
    }
  }

  // Self-practice caps at MAX_AUTO_RANK_TIER (4); Tiers 5..8 come from verified promotion.
  // A teacher can also verify a strong transfer student directly at a higher tier.
  const autoTier = Math.min(eligibleTier, MAX_AUTO_RANK_TIER);
  const currentTier = Math.max(autoTier, verifiedTier >= MIN_VERIFIED_RANK_TIER ? verifiedTier : 0);
  const pendingPromotionTier = eligibleTier > currentTier && eligibleTier >= MIN_VERIFIED_RANK_TIER
    ? eligibleTier
    : null;

  const currentRank = getMasteryRank(currentTier);
  const nextRank = currentTier < MAX_RANK_TIER ? getMasteryRank(currentTier + 1) : null;

  let nextRequirements: EvaluatedRequirement[] = [];
  let progressToNext = 1;

  if (nextRank) {
    nextRequirements = nextRank.requirements.map((req) => {
      const current = metricValue(metrics, req.key);
      return {
        key: req.key,
        label: req.label,
        current,
        target: req.target,
        met: current >= req.target,
      };
    });

    const acRatios = nextRequirements.map((r) => (r.target > 0 ? Math.min(1, r.current / r.target) : 1));
    const avgAc = acRatios.length > 0 ? acRatios.reduce((s, v) => s + v, 0) / acRatios.length : 1;

    if (nextRank.requiresVerification) {
      const verified = verifiedTier >= nextRank.tier;
      nextRequirements.push({
        key: "verification",
        label: "Thi thăng hạng hoặc GV duyệt",
        current: verified ? 1 : 0,
        target: 1,
        met: verified,
      });
      progressToNext = verified ? Math.min(1, avgAc) : Math.min(0.95, avgAc * 0.95);
    } else {
      progressToNext = Math.min(0.99, avgAc);
    }
  }

  progressToNext = Math.round(progressToNext * 1000) / 1000;
  const treeAltitude =
    currentTier >= MAX_RANK_TIER
      ? 100
      : Math.round((((currentTier - 1) + progressToNext) / (MAX_RANK_TIER - 1)) * 1000) / 10;

  return {
    currentTier,
    eligibleTier,
    verifiedTier,
    pendingPromotionTier,
    currentRank,
    nextRank,
    progressToNext,
    treeAltitude,
    nextRequirements,
    isCurrentVerified: currentRank.requiresVerification && verifiedTier >= currentTier,
  };
}

export interface ClimbSortKey {
  currentTier: number;
  progressToNext: number;
  totalAc: number;
  tier4Ac: number;
  tier3Ac: number;
  userId: string;
}

/** Descending sort: higher tier -> closer to next tier -> more AC -> harder AC. */
export function compareStudentClimb(a: ClimbSortKey, b: ClimbSortKey): number {
  if (b.currentTier !== a.currentTier) return b.currentTier - a.currentTier;
  if (b.progressToNext !== a.progressToNext) return b.progressToNext - a.progressToNext;
  if (b.totalAc !== a.totalAc) return b.totalAc - a.totalAc;
  if (b.tier4Ac !== a.tier4Ac) return b.tier4Ac - a.tier4Ac;
  if (b.tier3Ac !== a.tier3Ac) return b.tier3Ac - a.tier3Ac;
  return a.userId.localeCompare(b.userId);
}

/** Share (0..100) of other students strictly below `strictlyBelowCount`. */
export function computeClassPercentile(strictlyBelowCount: number, totalStudents: number): number {
  if (totalStudents <= 1) return 100;
  return Math.max(0, Math.min(100, Math.round((strictlyBelowCount / (totalStudents - 1)) * 100)));
}
