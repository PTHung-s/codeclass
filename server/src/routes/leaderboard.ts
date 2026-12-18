import { Router, Request, Response } from "express";
import { authenticate } from "../middleware/auth";
import prisma from "../utils/prisma";
import { vnDayKey, vnStartOfDay, vnStartOfMonth, vnStartOfWeek } from "../utils/vnTime";
import { getLevelInfo } from "../utils/xp";
import { getStreakByUser } from "../utils/xpLedger";
import { awardTokens } from "../utils/tokens";
import { USER_MASCOT_SELECT } from "../utils/mascotCatalog";
import { summarizeBrainBadge } from "../utils/mascotBrain";
import { getAffectionInfo } from "../utils/mascotExtras";
import { onlineStudentIds } from "../services/gameWebSocket";

const router = Router();

// ── Time filter helpers ──
// "week"/"month" are calendar periods in VN time, not rolling windows. A rolling
// 7×24h window made "top tuần" drift every hour, so the same student could be
// #1 in the morning and #3 that evening with nothing having changed. A fixed
// Monday start is also what the weekly honour cards and weekly rewards key off.

function getTimeFilter(period: string): Date | null {
  const now = new Date();
  switch (period) {
    case "today":
      return vnStartOfDay(now);
    case "week":
      return vnStartOfWeek(now);
    case "month":
      return vnStartOfMonth(now);
    default:
      return null;
  }
}

// ── Snapshot helper ──

const SNAPSHOT_TTL_MS = 5 * 60_000;
let lastSnapshotDay = "";
let lastSnapshotAt = 0;
let snapshotInFlight: Promise<void> | null = null;

async function ensureTodaySnapshot() {
  const now = new Date();
  const dayKey = vnDayKey(now);
  if (lastSnapshotDay === dayKey && Date.now() - lastSnapshotAt < SNAPSHOT_TTL_MS) {
    return;
  }
  if (snapshotInFlight) return snapshotInFlight;

  snapshotInFlight = (async () => {
    // VN midnight, not the host's: the container runs in UTC, so setHours(0,0,0,0)
    // stamped snapshots 7 hours early and split one VN day across two keys.
    const today = vnStartOfDay(now);
    const [users, streakByUser, problemCounts] = await Promise.all([
      prisma.user.findMany({
        where: { role: "student", status: "active" },
        select: { id: true, xp: true },
      }),
      import("../utils/xpLedger").then(({ getStreakByUser }) => getStreakByUser()),
      import("../utils/xpLedger").then(({ countXpByUser }) => countXpByUser("Problem")),
    ]);
    const entries = users.map((u) => ({
      userId: u.id,
      xp: u.xp,
      problemCount: problemCounts.get(u.id) ?? 0,
      streak: streakByUser.get(u.id) ?? 0,
    }));
    entries.sort((a, b) => b.xp - a.xp);

    if (entries.length > 0) {
      await prisma.$transaction(
        entries.map((e, i) =>
          prisma.rankSnapshot.upsert({
            where: { userId_date: { userId: e.userId, date: today } },
            create: { userId: e.userId, xp: e.xp, rank: i + 1, streak: e.streak, problemCount: e.problemCount, date: today },
            update: { xp: e.xp, rank: i + 1, streak: e.streak, problemCount: e.problemCount },
          }),
        ),
      );
    }
    lastSnapshotDay = dayKey;
    lastSnapshotAt = Date.now();
  })().finally(() => {
    snapshotInFlight = null;
  });

  return snapshotInFlight;
}

async function getTopActiveStreakStudents(limit: number) {
  const streakByUser = await getStreakByUser();
  const positiveIds: string[] = [];
  for (const [id, streak] of streakByUser.entries()) {
    if (streak > 0) positiveIds.push(id);
  }
  if (positiveIds.length === 0) return [];
  const online = onlineStudentIds();
  const users = await prisma.user.findMany({
    where: { id: { in: positiveIds }, role: "student", status: "active" },
    select: { id: true, fullName: true, nickname: true, avatarUrl: true, ...USER_MASCOT_SELECT, mascotBrain: true, mascotAffection: true },
  });
  users.sort((a, b) => {
    const diff = (streakByUser.get(b.id) ?? 0) - (streakByUser.get(a.id) ?? 0);
    return diff !== 0 ? diff : a.id.localeCompare(b.id);
  });
  return users.slice(0, limit).map((u, i) => ({
    userId: u.id,
    fullName: u.nickname || u.fullName,
    avatarUrl: u.avatarUrl,
    selectedMascot: u.selectedMascot,
    selectedFrame: u.selectedFrame,
    selectedFrameRim: u.selectedFrameRim,
    selectedFrameMood: u.selectedFrameMood,
    mascotBadge: u.selectedMascot ? summarizeBrainBadge(u.mascotBrain, u.mascotAffection ?? 0, (p) => getAffectionInfo(p).level) : null,
    online: online.has(u.id),
    value: streakByUser.get(u.id) ?? 0,
    rank: i + 1,
    reward: i < 10 ? (11 - (i + 1)) * 2 : 0,
  }));
}

// ── GET /leaderboard ──
router.get("/", authenticate, async (req: Request, res: Response) => {
  try {
    const type = (req.query.type as string) || "xp";
    const period = (req.query.period as string) || "all";

    // ── Top Tokens ──
    if (type === "tokens") {
      const online = onlineStudentIds();
      const users = await prisma.user.findMany({
        where: { role: "student", status: "active" },
        select: { id: true, fullName: true, nickname: true, avatarUrl: true, ...USER_MASCOT_SELECT, mascotBrain: true, mascotAffection: true, tokenBalance: true },
        orderBy: [{ tokenBalance: "desc" }, { id: "asc" }],
        take: 20,
      });
      const result = users.map((u, i) => ({
        userId: u.id,
        fullName: u.nickname || u.fullName,
        avatarUrl: u.avatarUrl,
        selectedMascot: u.selectedMascot,
        selectedFrame: u.selectedFrame,
        selectedFrameRim: u.selectedFrameRim,
        selectedFrameMood: u.selectedFrameMood,
        mascotBadge: u.selectedMascot ? summarizeBrainBadge(u.mascotBrain, u.mascotAffection ?? 0, (p) => getAffectionInfo(p).level) : null,
        online: online.has(u.id),
        value: u.tokenBalance,
        rank: i + 1,
        reward: i < 10 ? (11 - (i + 1)) * 2 : 0,
      }));
      res.json({ leaderboard: result, type: "tokens" });
      return;
    }

    // ── Top Streak ──
    if (type === "streak") {
      const result = await getTopActiveStreakStudents(20);
      res.json({ leaderboard: result, type: "streak" });
      return;
    }

    // Refresh today's snapshot in the background when already primed, else populate once
    const timeFilter = getTimeFilter(period);
    if (lastSnapshotDay === vnDayKey(new Date())) {
      void ensureTodaySnapshot().catch(() => {});
    } else {
      await ensureTodaySnapshot();
    }

    // Windowed XP from the ledger (single source of truth). All-time reads
    // User.xp directly; windowed sums the ledger since the period start.
    // Deliberately NOT excluding roster-removed students — that list is an
    // attendance/tuition tool ("Học sinh đã loại", with a Restore button), and
    // on production it holds real, active students alongside the test accounts.
    const online = onlineStudentIds();
    const xpLedger = await import("../utils/xpLedger");
    const users = await prisma.user.findMany({
      where: { role: "student", status: "active" },
      select: { id: true, fullName: true, nickname: true, avatarUrl: true, ...USER_MASCOT_SELECT, mascotBrain: true, mascotAffection: true, xp: true },
    });
    let xpByUser: Map<string, number>;
    let problemCounts = new Map<string, number>();
    let lessonCounts = new Map<string, number>();
    let streakByUser = new Map<string, number>();
    if (period === "all") {
      xpByUser = new Map(users.map((u) => [u.id, u.xp]));
      [problemCounts, lessonCounts, streakByUser] = await Promise.all([
        xpLedger.countXpByUser("Problem"),
        xpLedger.countXpByUser("Lesson"),
        xpLedger.getStreakByUser(),
      ]);
    } else {
      xpByUser = await xpLedger.sumXpInWindow(timeFilter);
      [problemCounts, lessonCounts] = await Promise.all([
        xpLedger.countXpByUser("Problem", timeFilter ?? undefined),
        xpLedger.countXpByUser("Lesson", timeFilter ?? undefined),
      ]);
    }

    const leaderboard = users.map((u) => {
      const xp = xpByUser.get(u.id) ?? 0;
      const levelInfo = getLevelInfo(xp);
      return {
        userId: u.id,
        // Public boards show an optional nickname; staff still receive the
        // verified name for classroom administration.
        fullName: u.nickname || u.fullName,
        ...(req.user!.role !== "student" ? { realName: u.fullName } : {}),
        avatarUrl: u.avatarUrl,
        selectedMascot: u.selectedMascot,
        selectedFrame: u.selectedFrame,
        selectedFrameRim: u.selectedFrameRim,
        selectedFrameMood: u.selectedFrameMood,
        mascotBadge: u.selectedMascot ? summarizeBrainBadge(u.mascotBrain, u.mascotAffection ?? 0, (p) => getAffectionInfo(p).level) : null,
        online: online.has(u.id),
        xp,
        problemCount: problemCounts.get(u.id) ?? 0,
        submissionCount: 0,
        lessonCount: lessonCounts.get(u.id) ?? 0,
        streak: streakByUser.get(u.id) ?? 0,
        level: levelInfo.level,
        league: levelInfo.league,
        leagueEmoji: levelInfo.leagueEmoji,
        levelTitle: levelInfo.levelTitle,
        nextLevelXp: levelInfo.nextLevelXp,
        xpToNextLevel: levelInfo.xpToNextLevel,
        levelProgress: levelInfo.levelProgress,
      };
    });

    leaderboard.sort((a, b) => b.xp - a.xp);

    // Rank assignment
    const ranked = leaderboard.map((entry, i) => ({ ...entry, rank: i + 1 }));

    // Rank change vs yesterday
    const yesterday = new Date(vnStartOfDay().getTime() - 86400000);
    const yesterdaySnaps = await prisma.rankSnapshot.findMany({ where: { date: yesterday } });
    const yesterdayMap = new Map(yesterdaySnaps.map((s) => [s.userId, s.rank]));

    // Badges (scoped to active students in this board)
    const userIds = users.map((u) => u.id);
    const badges = userIds.length
      ? await prisma.userBadge.findMany({ where: { userId: { in: userIds } }, include: { badge: true } })
      : [];
    const badgeMap: Record<string, { id: string; name: string; icon: string | null }[]> = {};
    badges.forEach((b) => {
      if (!badgeMap[b.userId]) badgeMap[b.userId] = [];
      badgeMap[b.userId].push({ id: b.badgeId, name: b.badge.name, icon: b.badge.icon });
    });

    // Rival (person just above you)
    const result = ranked.map((r, i) => {
      // rankChange is only meaningful on the all-time board. The daily snapshot
      // (ensureTodaySnapshot) stores ALL-TIME ranks, while today/week/month
      // boards rank windowed XP — comparing yesterday's all-time rank to a
      // windowed rank would blend two different rankings. Windowed boards show
      // no delta rather than a wrong arrow.
      const yesterdayRank = period === "all" ? yesterdayMap.get(r.userId) : undefined;
      const rankChange = yesterdayRank !== undefined ? yesterdayRank - r.rank : null;
      const rival = i > 0 ? {
        userId: ranked[i - 1].userId,
        fullName: ranked[i - 1].fullName,
        xp: ranked[i - 1].xp,
        xpDiff: ranked[i - 1].xp - r.xp,
        rank: ranked[i - 1].rank,
      } : null;

      return {
        ...r,
        rankChange,
        rival,
        badges: badgeMap[r.userId] || [],
      };
    });

    res.json({ leaderboard: result, period });
  } catch (err) {
    console.error("Leaderboard error:", err);
    res.status(500).json({ error: "Failed to fetch leaderboard" });
  }
});

// ── POST /leaderboard/claim-rewards ──
// Tự động chạy khi user mở trang: thưởng token cho top 10 tokens + top 10 streak.
// Idempotent: mỗi user được thưởng 1 lần/ngày cho mỗi bảng.
router.post("/claim-rewards", authenticate, async (req: Request, res: Response) => {
  try {
    if (req.user!.role !== "student") {
      res.json({ rewards: [] });
      return;
    }
    const userId = req.user!.userId;
    const todayKey = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh" }).format(new Date());

    const results: { type: string; rank: number; amount: number }[] = [];

    // Helper: thưởng cho 1 bảng, idempotent theo refId
    const awardIfEligible = async (type: string, rank: number) => {
      if (rank < 1 || rank > 10) return;
      const amount = (11 - rank) * 2;
      const refId = `${userId}_${todayKey}_${type}`;
      const existing = await prisma.tokenTransaction.findFirst({ where: { refType: `lb_reward_${type}`, refId } });
      if (existing) return; // đã thưởng hôm nay
      const award = await awardTokens(userId, amount, {
        reason: "leaderboard_reward",
        description: `Top ${rank} bảng ${type === "tokens" ? "Vàng" : "Chuỗi"} ngày ${todayKey}`,
        refType: `lb_reward_${type}`,
        refId,
      });
      if (award.awarded) results.push({ type, rank, amount });
    };

    // Top tokens
    const topTokens = await prisma.user.findMany({
      where: { role: "student", status: "active" },
      select: { id: true },
      orderBy: [{ tokenBalance: "desc" }, { id: "asc" }],
      take: 10,
    });
    const tokenRank = topTokens.findIndex((u) => u.id === userId);
    if (tokenRank >= 0) await awardIfEligible("tokens", tokenRank + 1);

    // Top streak (filtered to active students before slicing so non-students/inactive users never occupy ranks)
    const topStreak = await getTopActiveStreakStudents(10);
    const streakEntry = topStreak.find((u) => u.userId === userId);
    if (streakEntry) await awardIfEligible("streak", streakEntry.rank);

    res.json({ rewards: results });
  } catch (err: any) {
    console.error("Leaderboard claim error:", err);
    res.status(500).json({ error: err.message || "Failed to claim rewards" });
  }
});

// ── GET /leaderboard/history ──
router.get("/history", authenticate, async (req: Request, res: Response) => {
  try {
    const { from, to } = req.query as { from?: string; to?: string };
    const isStaff = req.user!.role !== "student";
    const MAX_SPAN_MS = 180 * 86_400_000;
    const DEFAULT_SPAN_MS = 30 * 86_400_000;

    let endDate = new Date();
    if (to) {
      const parsed = new Date(to + "T00:00:00+07:00");
      if (Number.isNaN(parsed.getTime())) {
        res.status(400).json({ error: "Invalid 'to' date" });
        return;
      }
      parsed.setDate(parsed.getDate() + 1); // inclusive
      endDate = parsed;
    }
    let startDate = new Date(endDate.getTime() - DEFAULT_SPAN_MS);
    if (from) {
      const parsed = new Date(from + "T00:00:00+07:00");
      if (Number.isNaN(parsed.getTime())) {
        res.status(400).json({ error: "Invalid 'from' date" });
        return;
      }
      startDate = parsed;
    }
    if (endDate.getTime() - startDate.getTime() > MAX_SPAN_MS) {
      startDate = new Date(endDate.getTime() - MAX_SPAN_MS);
    }

    const snapshots = await prisma.rankSnapshot.findMany({
      where: { date: { gte: startDate, lte: endDate } },
      orderBy: [{ date: "asc" }, { rank: "asc" }],
      take: 5000,
      include: {
        user: { select: { fullName: true, nickname: true } },
      },
    });

    // Group by date (mask realName with nickname for non-staff)
    const byDate: Record<string, any[]> = {};
    snapshots.forEach((s) => {
      const key = s.date.toISOString().slice(0, 10);
      if (!byDate[key]) byDate[key] = [];
      byDate[key].push({
        userId: s.userId,
        fullName: s.user.nickname || s.user.fullName,
        ...(isStaff ? { realName: s.user.fullName } : {}),
        xp: s.xp,
        rank: s.rank,
        streak: s.streak,
        problemCount: s.problemCount,
      });
    });

    // Compute insights
    const dates = Object.keys(byDate).sort();
    let biggestClimber: any = null;
    let highestXpGain: any = null;
    let longestStreak: any = null;
    let mostActive: any = null;

    if (dates.length >= 2) {
      const firstDate = dates[0];
      const lastDate = dates[dates.length - 1];
      const firstMap = new Map(byDate[firstDate].map((e: any) => [e.userId, e]));
      const lastMap = new Map(byDate[lastDate].map((e: any) => [e.userId, e]));

      for (const [uid, last] of lastMap) {
        const first = firstMap.get(uid);
        if (!first) continue;
        const rankGain = first.rank - last.rank;
        if (!biggestClimber || rankGain > biggestClimber.rankGain) {
          biggestClimber = { userId: uid, fullName: last.fullName, rankGain, from: first.rank, to: last.rank };
        }
        const xpGain = last.xp - first.xp;
        if (!highestXpGain || xpGain > highestXpGain.xpGain) {
          highestXpGain = { userId: uid, fullName: last.fullName, xpGain };
        }
        if (!longestStreak || last.streak > longestStreak.streak) {
          longestStreak = { userId: uid, fullName: last.fullName, streak: last.streak };
        }
        const problemGain = last.problemCount - first.problemCount;
        if (!mostActive || problemGain > mostActive.problemGain) {
          mostActive = { userId: uid, fullName: last.fullName, problemGain };
        }
      }
    }

    res.json({
      snapshots: byDate,
      dates,
      insights: { biggestClimber, highestXpGain, longestStreak, mostActive },
    });
  } catch (err) {
    console.error("History error:", err);
    res.status(500).json({ error: "Failed to fetch history" });
  }
});

export default router;
