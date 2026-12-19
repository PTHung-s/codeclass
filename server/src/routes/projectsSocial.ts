/**
 * Chặng 3 Social, Market, 1-1 Trade & Modular Machine Workshop routes for Project Studio.
 *
 * Security & privacy guarantees:
 * - Zero source-code / `modulesJson` / `email` / `coins` leaked when browsing or visiting classmates.
 * - All names masked via `presentUserForViewer`.
 * - Zero web Token transfer between players (soft currency `Xu Mùa Màng` only, ±30% price band).
 * - Atomic escrow & optimistic concurrency inside `prisma.$transaction` for listings, trades,
 *   friend-watering, and module upgrades.
 */

import type { Request, Response, Router } from "express";
import { authenticate } from "../middleware/auth";
import prisma from "../utils/prisma";
import { presentUserForViewer, isStaffRole } from "../utils/userPresentation";
import { awardXp } from "../utils/xpLedger";
import {
  clampTier,
  ENERGY_TIERS,
  getTodayKey,
  parseDecorList,
  parseInventory,
  parseStringList,
  PLOT_TIERS,
  SEED_TIERS,
} from "../services/projectStudio/island";
import {
  applyTileAction,
  persistedFarmToWorldState,
  type PersistedFarmState,
} from "../services/projectStudio/islandFarm";
import { advanceQuests } from "../services/projectStudio/islandProgress";
import {
  appendVisitorLog,
  getDailyHotCrop,
  getDailyMerchantOrders,
  parseMerchantOrdersState,
  parseVisitorLog,
  type VisitorLogEntry,
} from "../services/projectStudio/marketOrders";
import { recordEventContribution } from "../services/projectStudio/worldEvents";
import { getCropDef } from "../services/projectStudio/islandFarm";
import {
  getIslandProgressionState,
  isSpeciesUnlockedForIsland,
  parseIntInRange,
} from "../services/projectStudio/progression";
import {
  FRIEND_WATER_DAILY_LIMIT,
  FRIEND_WATER_REWARD_COINS,
  getMarketPriceBand,
  getMillMult,
  isValidMachineId,
  MACHINE_CATALOG,
  MACHINE_UPGRADE_REWARDS,
  MAX_OPEN_LISTINGS,
  MAX_OPEN_TRADES,
  MILL_RECIPES,
  parseModulesState,
  testMachineModule,
} from "../services/projectStudio/machines";
import type { ProjectDef, StudioLanguage } from "../services/projectStudio/types";
import { getActiveWeather, type ActiveWeather } from "../services/projectStudio/weather";

export interface ProjectSocialDeps {
  getProjectById(id: string): ProjectDef<any> | null;
  normalizeLang(raw: unknown): StudioLanguage;
  getOrCreateIsland(userId: string, projectId: string, defaultTitle: string): Promise<any>;
  ensureMaterializedFarm(row: any, weather: ActiveWeather, nowMs?: number, opts?: { readOnly?: boolean }): Promise<{ farm: PersistedFarmState; farmJson: string }>;
  buildFullIslandBundle(userId: string, projectId: string, row: any): Promise<any>;
}

function buildVisitPayload(
  targetRow: any,
  ownerView: { userId: string; displayName: string; avatarUrl: string | null; selectedMascot: string | null; selectedFrame: string | null },
  farm: PersistedFarmState,
  weather: ActiveWeather,
  nowMs: number,
  callerFriendWater: { usedToday: number; dailyLimit: number; rewardCoins: number },
) {
  const energy = clampTier(ENERGY_TIERS, targetRow.energyLevel);
  const seedTier = clampTier(SEED_TIERS, targetRow.seedLevel);
  const previewFarm = persistedFarmToWorldState(farm, {
    energy: energy.energy,
    weatherId: weather.id,
    unlockedVariants: seedTier.variants,
    availableCoins: 0,
    nowMs,
  });
  return {
    owner: ownerView,
    islandName: targetRow.islandName,
    specialtyType: targetRow.specialtyType,
    ascensionLevel: targetRow.ascensionLevel ?? 1,
    unlockedDecor: parseDecorList(targetRow.unlockedDecorJson),
    workerMascots: parseStringList(targetRow.workerMascotsJson, 3),
    weather,
    serverNowMs: nowMs,
    previewFarm,
    friendWater: callerFriendWater,
  };
}

function countFarmStates(farm: PersistedFarmState, nowMs: number): { readyCount: number; dryCount: number } {
  let readyCount = 0;
  let dryCount = 0;
  for (const row of farm.cells) {
    for (const c of row) {
      if (c.kind !== "crop") continue;
      if (c.frozen) dryCount++;
      else if (typeof c.readyAtMs === "number" && c.readyAtMs > nowMs) {
        if (!c.watered) dryCount++;
      } else {
        readyCount++;
      }
    }
  }
  return { readyCount, dryCount };
}

export function registerProjectSocialRoutes(router: Router, deps: ProjectSocialDeps) {
  const { getProjectById, normalizeLang, getOrCreateIsland, ensureMaterializedFarm, buildFullIslandBundle } = deps;

  // ── VILLAGE & VISIT FRIEND'S GARDEN (read-only + daily-capped helper watering) ──

  /** GET /api/projects/:projectId/village — list classmate islands (zero code/email leaked). */
  router.get("/:projectId/village", authenticate, async (req: Request, res: Response) => {
    try {
      const project = getProjectById(String(req.params.projectId || ""));
      if (!project) { res.status(404).json({ error: "Không tìm thấy dự án." }); return; }
      const userId = req.user!.userId;
      const viewerRole = req.user!.role;
      const today = getTodayKey();
      const nowMs = Date.now();

      const [myIsland, weather, rows] = await Promise.all([
        getOrCreateIsland(userId, project.id, project.title),
        getActiveWeather(),
        prisma.projectIsland.findMany({
          where: { projectId: project.id, userId: { not: userId }, user: { status: "active", role: "student" } },
          orderBy: [{ deployedScore: "desc" }, { updatedAt: "desc" }],
          take: 24,
          include: {
            user: {
              select: { id: true, fullName: true, nickname: true, role: true, avatarUrl: true, selectedMascot: true, selectedFrame: true },
            },
          },
        }),
      ]);
      const prog = await getIslandProgressionState(userId, project.id, myIsland);
      if (!isStaffRole(viewerRole) && prog.tier < 4) {
        res.status(403).json({ error: "Hoàn thành ít nhất 2 Màn để mở khóa Làng bạn bè!" });
        return;
      }

      const usedToday = myIsland.friendWaterDayKey === today ? (myIsland.friendWaterToday ?? 0) : 0;
      const islands = [];
      for (const r of rows) {
        const safe = presentUserForViewer(r.user, viewerRole);
        const { farm } = await ensureMaterializedFarm(r, weather, nowMs, { readOnly: true });
        const counts = countFarmStates(farm, nowMs);
        const plot = clampTier(PLOT_TIERS, r.plotLevel);
        islands.push({
          userId: r.userId,
          displayName: safe?.fullName ?? "Học viên",
          avatarUrl: r.user.avatarUrl,
          selectedMascot: r.user.selectedMascot,
          selectedFrame: r.user.selectedFrame,
          islandName: r.islandName,
          plotSize: plot.size,
          ascensionLevel: r.ascensionLevel ?? 1,
          deployedScore: r.deployedScore ?? 0,
          specialtyType: r.specialtyType,
          readyCount: counts.readyCount,
          dryCount: counts.dryCount,
          workerMascots: parseStringList(r.workerMascotsJson, 3),
          unlockedDecorCount: parseDecorList(r.unlockedDecorJson).length,
        });
      }

      res.json({
        islands,
        friendWater: { usedToday, dailyLimit: FRIEND_WATER_DAILY_LIMIT, rewardCoins: FRIEND_WATER_REWARD_COINS },
        myVisitorLog: parseVisitorLog(myIsland.visitorLogJson),
      });
    } catch (err) {
      console.error("[projects] village list error:", err);
      res.status(500).json({ error: "Không tải được danh sách Làng bạn bè." });
    }
  });

  /** GET /api/projects/:projectId/island/visit/:targetUserId — live read-only friend garden. */
  router.get("/:projectId/island/visit/:targetUserId", authenticate, async (req: Request, res: Response) => {
    try {
      const project = getProjectById(String(req.params.projectId || ""));
      if (!project) { res.status(404).json({ error: "Không tìm thấy dự án." }); return; }
      const targetUserId = String(req.params.targetUserId || "");
      const userId = req.user!.userId;
      const viewerRole = req.user!.role;
      if (!targetUserId || targetUserId === userId) {
        res.status(400).json({ error: "Không thể tự ghé thăm vườn của chính mình." });
        return;
      }
      const today = getTodayKey();
      const nowMs = Date.now();

      const [myIsland, targetRow, weather] = await Promise.all([
        getOrCreateIsland(userId, project.id, project.title),
        prisma.projectIsland.findUnique({
          where: { userId_projectId: { userId: targetUserId, projectId: project.id } },
          include: {
            user: {
              select: { id: true, fullName: true, nickname: true, role: true, avatarUrl: true, selectedMascot: true, selectedFrame: true, status: true },
            },
          },
        }),
        getActiveWeather(),
      ]);
      const prog = await getIslandProgressionState(userId, project.id, myIsland);
      if (!isStaffRole(viewerRole) && prog.tier < 4) {
        res.status(403).json({ error: "Hoàn thành ít nhất 2 Màn để mở khóa thăm vườn bạn bè!" });
        return;
      }

      if (!targetRow || targetRow.user.status !== "active") {
        res.status(404).json({ error: "Không tìm thấy vườn bạn này." });
        return;
      }

      const { farm } = await ensureMaterializedFarm(targetRow, weather, nowMs, { readOnly: true });
      const safe = presentUserForViewer(targetRow.user, viewerRole);
      const usedToday = myIsland.friendWaterDayKey === today ? (myIsland.friendWaterToday ?? 0) : 0;
      const ownerView = {
        userId: targetRow.userId,
        displayName: safe?.fullName ?? "Học viên",
        avatarUrl: targetRow.user.avatarUrl,
        selectedMascot: targetRow.user.selectedMascot,
        selectedFrame: targetRow.user.selectedFrame,
      };
      res.json(
        buildVisitPayload(targetRow, ownerView, farm, weather, nowMs, {
          usedToday,
          dailyLimit: FRIEND_WATER_DAILY_LIMIT,
          rewardCoins: FRIEND_WATER_REWARD_COINS,
        }),
      );
    } catch (err) {
      console.error("[projects] visit island error:", err);
      res.status(500).json({ error: "Không ghé thăm được vườn bạn." });
    }
  });

  /** POST /api/projects/:projectId/island/visit/:targetUserId/water — helper water (×2 boost for friend, +6 Xu for helper). */
  router.post("/:projectId/island/visit/:targetUserId/water", authenticate, async (req: Request, res: Response) => {
    try {
      const project = getProjectById(String(req.params.projectId || ""));
      if (!project) { res.status(404).json({ error: "Không tìm thấy dự án." }); return; }
      const targetUserId = String(req.params.targetUserId || "");
      const userId = req.user!.userId;
      const viewerRole = req.user!.role;
      if (!targetUserId || targetUserId === userId) {
        res.status(400).json({ error: "Không thể tự tưới phụ vườn của chính mình!" });
        return;
      }
      const x = parseIntInRange(req.body?.x, 0, 12);
      const y = parseIntInRange(req.body?.y, 0, 12);
      if (x === null || y === null) {
        res.status(400).json({ error: "Tọa độ ô không hợp lệ." });
        return;
      }
      const today = getTodayKey();
      const nowMs = Date.now();

      const [myIsland, helperUser, targetRow, weather] = await Promise.all([
        getOrCreateIsland(userId, project.id, project.title),
        prisma.user.findUnique({
          where: { id: userId },
          select: { fullName: true, nickname: true, role: true, avatarUrl: true, selectedMascot: true },
        }),
        prisma.projectIsland.findUnique({
          where: { userId_projectId: { userId: targetUserId, projectId: project.id } },
          include: {
            user: {
              select: { id: true, fullName: true, nickname: true, role: true, avatarUrl: true, selectedMascot: true, selectedFrame: true, status: true },
            },
          },
        }),
        getActiveWeather(),
      ]);
      const prog = await getIslandProgressionState(userId, project.id, myIsland);
      if (!isStaffRole(viewerRole) && prog.tier < 4) {
        res.status(403).json({ error: "Hoàn thành ít nhất 2 Màn để mở khóa tưới phụ bạn bè!" });
        return;
      }

      if (!targetRow || targetRow.user.status !== "active") {
        res.status(404).json({ error: "Không tìm thấy vườn bạn này." });
        return;
      }
      const existingLogs = parseVisitorLog(targetRow.visitorLogJson);
      const todayIsoPrefix = new Date(nowMs).toISOString().slice(0, 10);
      if (existingLogs.some((entry) => entry.userId === userId && entry.at && entry.at.slice(0, 10) === todayIsoPrefix)) {
        res.status(400).json({ error: "Hôm nay bạn đã tưới phụ vườn bạn này rồi!" });
        return;
      }
      const usedToday = myIsland.friendWaterDayKey === today ? (myIsland.friendWaterToday ?? 0) : 0;
      if (usedToday >= FRIEND_WATER_DAILY_LIMIT) {
        res.status(400).json({ error: `Bạn đã dùng hết ${FRIEND_WATER_DAILY_LIMIT} lượt tưới phụ hôm nay rồi!` });
        return;
      }

      const { farm, farmJson } = await ensureMaterializedFarm(targetRow, weather, nowMs);
      const targetSeed = clampTier(SEED_TIERS, targetRow.seedLevel);
      const out = applyTileAction(farm, {
        x,
        y,
        action: "water",
        variant: 1,
        unlockedVariants: targetSeed.variants,
        coins: 0,
        weatherId: weather.id,
        nowMs,
        handUsedToday: 0,
        handDailyLimit: 30,
      });

      if (out.kind === "error") {
        res.status(out.status).json({ error: out.error });
        return;
      }
      if (out.kind === "noop") {
        res.status(400).json({ error: out.message });
        return;
      }

      const safeHelperForOwner = presentUserForViewer(helperUser, targetRow.user.role);
      const visitorEntry: VisitorLogEntry = {
        userId,
        displayName: safeHelperForOwner?.fullName ?? "Học viên",
        avatarUrl: helperUser?.avatarUrl ?? null,
        selectedMascot: helperUser?.selectedMascot || null,
        x: Math.trunc(x),
        y: Math.trunc(y),
        speciesId: out.variant ?? 1,
        wasFrozen: Boolean(out.wasFrozen),
        at: new Date(nowMs).toISOString(),
      };
      const nextVisitorLogJson = appendVisitorLog(targetRow.visitorLogJson, visitorEntry);
      const nextFarmJson = JSON.stringify(out.nextFarm);
      await prisma.$transaction(async (tx) => {
        const tUpd = await tx.projectIsland.updateMany({
          where: { id: targetRow.id, farmStateJson: farmJson },
          data: { farmStateJson: nextFarmJson, visitorLogJson: nextVisitorLogJson },
        });
        if (tUpd.count === 0) throw new Error("STALE_TARGET");
        const freshMe = await tx.projectIsland.findUniqueOrThrow({ where: { id: myIsland.id } });
        const mUpd =
          freshMe.friendWaterDayKey !== today
            ? await tx.projectIsland.updateMany({
                where: { id: myIsland.id, friendWaterDayKey: { not: today } },
                data: {
                  coins: { increment: FRIEND_WATER_REWARD_COINS },
                  totalCoinsEarned: { increment: FRIEND_WATER_REWARD_COINS },
                  friendWaterDayKey: today,
                  friendWaterToday: 1,
                  totalFriendWaters: { increment: 1 },
                },
              })
            : await tx.projectIsland.updateMany({
                where: { id: myIsland.id, friendWaterDayKey: today, friendWaterToday: { lt: FRIEND_WATER_DAILY_LIMIT } },
                data: {
                  coins: { increment: FRIEND_WATER_REWARD_COINS },
                  totalCoinsEarned: { increment: FRIEND_WATER_REWARD_COINS },
                  friendWaterToday: { increment: 1 },
                  totalFriendWaters: { increment: 1 },
                },
              });
        if (mUpd.count === 0) throw new Error("LIMIT_REACHED");
      });

      const [freshMe, freshTarget] = await Promise.all([
        prisma.projectIsland.findUniqueOrThrow({ where: { id: myIsland.id } }),
        prisma.projectIsland.findUniqueOrThrow({ where: { id: targetRow.id } }),
      ]);
      await Promise.all([
        advanceQuests(userId, project.id, freshMe, { kind: "friend_water" }),
        recordEventContribution(userId, project.id, 15),
      ]);
      const safe = presentUserForViewer(targetRow.user, viewerRole);
      const ownerView = {
        userId: targetRow.userId,
        displayName: safe?.fullName ?? "Học viên",
        avatarUrl: targetRow.user.avatarUrl,
        selectedMascot: targetRow.user.selectedMascot,
        selectedFrame: targetRow.user.selectedFrame,
      };
      const targetPayload = buildVisitPayload(freshTarget, ownerView, out.nextFarm, weather, nowMs, {
        usedToday: freshMe.friendWaterToday,
        dailyLimit: FRIEND_WATER_DAILY_LIMIT,
        rewardCoins: FRIEND_WATER_REWARD_COINS,
      });
      const bundle = await buildFullIslandBundle(userId, project.id, freshMe);
      res.json({
        ok: true,
        coinsEarned: FRIEND_WATER_REWARD_COINS,
        wasFrozen: Boolean(out.wasFrozen),
        remainingSec: out.remainingSec,
        target: targetPayload,
        ...bundle,
      });
    } catch (err: any) {
      if (err?.message === "STALE_TARGET") { res.status(409).json({ error: "Vườn bạn vừa thay đổi, thử lại nhé!" }); return; }
      if (err?.message === "LIMIT_REACHED") { res.status(400).json({ error: "Đã hết lượt tưới phụ hôm nay!" }); return; }
      console.error("[projects] friend water error:", err);
      res.status(500).json({ error: "Không tưới phụ được." });
    }
  });

  // ── MARKET & 1-1 BARTER TRADES (soft currency ±30% band, atomic escrow) ──

  /** GET /api/projects/:projectId/market */
  router.get("/:projectId/market", authenticate, async (req: Request, res: Response) => {
    try {
      const project = getProjectById(String(req.params.projectId || ""));
      if (!project) { res.status(404).json({ error: "Không tìm thấy dự án." }); return; }
      const userId = req.user!.userId;
      const viewerRole = req.user!.role;

      const [myIsland, listingsRaw, myListingsRaw, tradesRaw, myTradesRaw, classmatesRaw] = await Promise.all([
        getOrCreateIsland(userId, project.id, project.title),
        prisma.projectMarketListing.findMany({
          where: { projectId: project.id, status: "open", sellerId: { not: userId }, seller: { status: "active" } },
          orderBy: { createdAt: "desc" },
          take: 60,
          include: {
            seller: { select: { id: true, fullName: true, nickname: true, role: true, avatarUrl: true, selectedMascot: true } },
          },
        }),
        prisma.projectMarketListing.findMany({
          where: { projectId: project.id, status: "open", sellerId: userId },
          orderBy: { createdAt: "desc" },
          include: {
            seller: { select: { id: true, fullName: true, nickname: true, role: true, avatarUrl: true, selectedMascot: true } },
          },
        }),
        prisma.projectTradeOffer.findMany({
          where: {
            projectId: project.id,
            status: "open",
            senderId: { not: userId },
            sender: { status: "active" },
            OR: [{ targetUserId: null }, { targetUserId: userId }],
          },
          orderBy: { createdAt: "desc" },
          take: 60,
          include: {
            sender: { select: { id: true, fullName: true, nickname: true, role: true, avatarUrl: true, selectedMascot: true } },
            targetUser: { select: { id: true, fullName: true, nickname: true, role: true } },
          },
        }),
        prisma.projectTradeOffer.findMany({
          where: { projectId: project.id, status: "open", senderId: userId },
          orderBy: { createdAt: "desc" },
          include: {
            sender: { select: { id: true, fullName: true, nickname: true, role: true, avatarUrl: true, selectedMascot: true } },
            targetUser: { select: { id: true, fullName: true, nickname: true, role: true } },
          },
        }),
        prisma.projectIsland.findMany({
          where: { projectId: project.id, userId: { not: userId }, user: { status: "active", role: "student" } },
          take: 30,
          include: { user: { select: { id: true, fullName: true, nickname: true, role: true } } },
        }),
      ]);
      const prog = await getIslandProgressionState(userId, project.id, myIsland);
      if (!isStaffRole(viewerRole) && prog.tier < 3) {
        res.status(403).json({ error: "Hoàn thành Màn 1 để mở khóa Quầy Chợ!" });
        return;
      }

      const priceBands = [1, 2, 3, 4, 5].map((id) => ({ speciesId: id, ...getMarketPriceBand(id) }));

      const mapListing = (l: (typeof listingsRaw)[number]) => {
        const safe = presentUserForViewer(l.seller, viewerRole);
        return {
          id: l.id,
          sellerId: l.sellerId,
          sellerName: safe?.fullName ?? "Học viên",
          speciesId: l.speciesId,
          qty: l.qty,
          unitPrice: l.unitPrice,
          totalPrice: l.qty * l.unitPrice,
          createdAt: l.createdAt.toISOString(),
        };
      };

      const mapTrade = (t: (typeof tradesRaw)[number]) => {
        const sSafe = presentUserForViewer(t.sender, viewerRole);
        const tgtSafe = t.targetUser ? presentUserForViewer(t.targetUser, viewerRole) : null;
        return {
          id: t.id,
          senderId: t.senderId,
          senderName: sSafe?.fullName ?? "Học viên",
          targetUserId: t.targetUserId,
          targetName: tgtSafe?.fullName ?? null,
          offerSpeciesId: t.offerSpeciesId,
          offerQty: t.offerQty,
          wantSpeciesId: t.wantSpeciesId,
          wantQty: t.wantQty,
          createdAt: t.createdAt.toISOString(),
        };
      };

      const today = getTodayKey();
      const seedTier = clampTier(SEED_TIERS, myIsland.seedLevel);
      const inv = parseInventory(myIsland.inventoryJson);
      const ordersState = parseMerchantOrdersState(myIsland.merchantOrdersJson, today);
      const hotCrop = getDailyHotCrop(today);
      const merchantOrders = getDailyMerchantOrders(today, seedTier.variants, inv, ordersState.claimedIds);

      res.json({
        priceBands,
        inventory: inv,
        coins: myIsland.coins,
        unlockedVariants: seedTier.variants,
        hotCrop,
        merchantOrders,
        listings: listingsRaw.map(mapListing),
        myListings: myListingsRaw.map(mapListing),
        trades: tradesRaw.map(mapTrade),
        myTrades: myTradesRaw.map(mapTrade),
        classmates: classmatesRaw.map((c) => ({
          userId: c.userId,
          displayName: presentUserForViewer(c.user, viewerRole)?.fullName ?? "Học viên",
        })),
      });
    } catch (err) {
      console.error("[projects] market load error:", err);
      res.status(500).json({ error: "Không tải được Chợ Phiên." });
    }
  });

  /** POST /api/projects/:projectId/market/orders/:orderId/fulfill — fulfill a daily NPC merchant standing order atomically. */
  router.post("/:projectId/market/orders/:orderId/fulfill", authenticate, async (req: Request, res: Response) => {
    try {
      const project = getProjectById(String(req.params.projectId || ""));
      if (!project) { res.status(404).json({ error: "Không tìm thấy dự án." }); return; }
      const userId = req.user!.userId;
      const orderId = String(req.params.orderId || "").trim();
      const today = getTodayKey();

      const island = await getOrCreateIsland(userId, project.id, project.title);
      const prog = await getIslandProgressionState(userId, project.id, island);
      if (!isStaffRole(req.user!.role) && prog.tier < 3) {
        res.status(403).json({ error: "Hoàn thành Màn 1 để mở khóa Hợp đồng thương lái!" });
        return;
      }
      const seedTier = clampTier(SEED_TIERS, island.seedLevel);
      const inv = parseInventory(island.inventoryJson);
      const ordersState = parseMerchantOrdersState(island.merchantOrdersJson, today);
      const orders = getDailyMerchantOrders(today, seedTier.variants, inv, ordersState.claimedIds);
      const order = orders.find((o) => o.id === orderId);
      if (!order) {
        res.status(404).json({ error: "Không tìm thấy đơn hàng thương lái hôm nay." });
        return;
      }
      if (order.claimed) {
        res.status(400).json({ error: "Bạn đã giao đơn hàng này hôm nay rồi." });
        return;
      }
      for (const it of order.items) {
        const have = inv[String(it.speciesId)] ?? 0;
        if (have < it.qty) {
          res.status(400).json({ error: `Kho chưa đủ nông sản (cần ${it.qty}, đang có ${have}).` });
          return;
        }
      }
      for (const it of order.items) {
        const sk = String(it.speciesId);
        inv[sk] = (inv[sk] ?? 0) - it.qty;
        if (inv[sk] <= 0) delete inv[sk];
      }

      const nextOrdersJson = JSON.stringify({
        dayKey: today,
        claimedIds: [...ordersState.claimedIds, order.id],
      });

      const upd = await prisma.projectIsland.updateMany({
        where: {
          id: island.id,
          inventoryJson: island.inventoryJson,
          merchantOrdersJson: island.merchantOrdersJson,
        },
        data: {
          inventoryJson: JSON.stringify(inv),
          merchantOrdersJson: nextOrdersJson,
          coins: { increment: order.rewardCoins },
          totalCoinsEarned: { increment: order.rewardCoins },
          ...(order.bonusFertilizer > 0 ? { fertilizer: { increment: order.bonusFertilizer } } : {}),
        },
      });
      if (upd.count === 0) {
        res.status(409).json({ error: "Kho hoặc đơn hàng vừa thay đổi, thử lại nhé!" });
        return;
      }

      await recordEventContribution(userId, project.id, order.festivalPoints);
      const fresh = await prisma.projectIsland.findUniqueOrThrow({ where: { id: island.id } });
      const bundle = await buildFullIslandBundle(userId, project.id, fresh);
      res.json({
        ok: true,
        orderId: order.id,
        coinsEarned: order.rewardCoins,
        festivalPoints: order.festivalPoints,
        bonusFertilizer: order.bonusFertilizer,
        ...bundle,
      });
    } catch (err) {
      console.error("[projects] market order fulfill error:", err);
      res.status(500).json({ error: "Không giao được đơn hàng thương lái." });
    }
  });

  /** POST /api/projects/:projectId/market/listings — create escrow sell listing (±30% band). */
  router.post("/:projectId/market/listings", authenticate, async (req: Request, res: Response) => {
    try {
      const project = getProjectById(String(req.params.projectId || ""));
      if (!project) { res.status(404).json({ error: "Không tìm thấy dự án." }); return; }
      const userId = req.user!.userId;
      const speciesId = parseIntInRange(req.body?.speciesId, 1, 5);
      const qty = parseIntInRange(req.body?.qty, 1, 99);
      const unitPrice = parseIntInRange(req.body?.unitPrice, 1, 100_000);
      if (speciesId === null) { res.status(400).json({ error: "Loại nông sản không hợp lệ." }); return; }
      if (qty === null) { res.status(400).json({ error: "Số lượng từ 1 đến 99." }); return; }
      const band = getMarketPriceBand(speciesId);
      if (unitPrice === null || unitPrice < band.minPrice || unitPrice > band.maxPrice) {
        res.status(400).json({ error: `Giá bán phải trong biên độ ${band.minPrice}–${band.maxPrice} Xu/quả (±30%).` });
        return;
      }

      const island = await getOrCreateIsland(userId, project.id, project.title);
      const prog = await getIslandProgressionState(userId, project.id, island);
      if (!isStaffRole(req.user!.role) && prog.tier < 3) {
        res.status(403).json({ error: "Hoàn thành Màn 1 để mở khóa Quầy Chợ!" });
        return;
      }
      if (!isSpeciesUnlockedForIsland(island.seedLevel, speciesId)) {
        res.status(403).json({ error: "Bạn chưa mở khóa cấp hạt giống của nông sản này!" });
        return;
      }

      const listing = await prisma.$transaction(async (tx) => {
        const openCount = await tx.projectMarketListing.count({ where: { projectId: project.id, sellerId: userId, status: "open" } });
        if (openCount >= MAX_OPEN_LISTINGS) throw new Error("MAX_LISTINGS");
        const freshIsl = await tx.projectIsland.findUniqueOrThrow({ where: { id: island.id } });
        const inv = parseInventory(freshIsl.inventoryJson);
        const key = String(speciesId);
        if ((inv[key] ?? 0) < qty) throw new Error(`NO_STOCK:${inv[key] ?? 0}`);
        inv[key] -= qty;
        if (inv[key] <= 0) delete inv[key];
        const upd = await tx.projectIsland.updateMany({
          where: { id: island.id, inventoryJson: freshIsl.inventoryJson },
          data: { inventoryJson: JSON.stringify(inv) },
        });
        if (upd.count === 0) throw new Error("STALE_INV");
        return tx.projectMarketListing.create({
          data: { projectId: project.id, sellerId: userId, speciesId, qty, unitPrice, status: "open" },
        });
      });

      const fresh = await prisma.projectIsland.findUniqueOrThrow({ where: { id: island.id } });
      const bundle = await buildFullIslandBundle(userId, project.id, fresh);
      res.json({ ok: true, listingId: listing.id, ...bundle });
    } catch (err: any) {
      if (err?.message === "MAX_LISTINGS") { res.status(400).json({ error: `Bạn đang treo tối đa ${MAX_OPEN_LISTINGS} đơn bán.` }); return; }
      if (typeof err?.message === "string" && err.message.startsWith("NO_STOCK:")) {
        res.status(400).json({ error: `Kho chỉ còn ${err.message.slice(9)} quả loại này.` });
        return;
      }
      if (err?.message === "STALE_INV") { res.status(409).json({ error: "Kho vừa thay đổi, thử lại nhé!" }); return; }
      console.error("[projects] market create listing error:", err);
      res.status(500).json({ error: "Không đăng bán được." });
    }
  });

  /** POST /api/projects/:projectId/market/listings/:id/buy — atomic purchase. */
  router.post("/:projectId/market/listings/:id/buy", authenticate, async (req: Request, res: Response) => {
    try {
      const project = getProjectById(String(req.params.projectId || ""));
      if (!project) { res.status(404).json({ error: "Không tìm thấy dự án." }); return; }
      const userId = req.user!.userId;
      const id = String(req.params.id || "");
      const buyerIsland = await getOrCreateIsland(userId, project.id, project.title);
      const prog = await getIslandProgressionState(userId, project.id, buyerIsland);
      if (!isStaffRole(req.user!.role) && prog.tier < 3) {
        res.status(403).json({ error: "Hoàn thành Màn 1 để mở khóa Quầy Chợ!" });
        return;
      }

      await prisma.$transaction(async (tx) => {
        const listing = await tx.projectMarketListing.findFirst({
          where: { id, projectId: project.id, status: "open", seller: { status: "active" } },
        });
        if (!listing) throw new Error("NOT_FOUND");
        if (listing.sellerId === userId) throw new Error("OWN");
        if (!isSpeciesUnlockedForIsland(buyerIsland.seedLevel, listing.speciesId)) {
          throw new Error("LOCKED_SPECIES");
        }
        const total = listing.qty * listing.unitPrice;
        const closed = await tx.projectMarketListing.updateMany({
          where: { id: listing.id, status: "open" },
          data: { status: "sold", buyerId: userId, closedAt: new Date() },
        });
        if (closed.count === 0) throw new Error("ALREADY_SOLD");

        const freshBuyer = await tx.projectIsland.findUniqueOrThrow({ where: { id: buyerIsland.id } });
        const bInv = parseInventory(freshBuyer.inventoryJson);
        const sk = String(listing.speciesId);
        bInv[sk] = (bInv[sk] ?? 0) + listing.qty;
        const bUpd = await tx.projectIsland.updateMany({
          where: { id: buyerIsland.id, coins: { gte: total }, inventoryJson: freshBuyer.inventoryJson },
          data: { coins: { decrement: total }, inventoryJson: JSON.stringify(bInv) },
        });
        if (bUpd.count === 0) throw new Error("NO_COINS");

        // Do NOT increment totalCoinsEarned on P2P sales (prevents wash-trading inflation)
        await tx.projectIsland.updateMany({
          where: { userId: listing.sellerId, projectId: project.id },
          data: { coins: { increment: total } },
        });
      });

      const fresh = await prisma.projectIsland.findUniqueOrThrow({ where: { id: buyerIsland.id } });
      const bundle = await buildFullIslandBundle(userId, project.id, fresh);
      res.json({ ok: true, ...bundle });
    } catch (err: any) {
      if (err?.message === "NOT_FOUND" || err?.message === "ALREADY_SOLD") { res.status(404).json({ error: "Đơn bán đã được mua hoặc hủy." }); return; }
      if (err?.message === "OWN") { res.status(400).json({ error: "Không thể tự mua đơn của mình." }); return; }
      if (err?.message === "LOCKED_SPECIES") { res.status(403).json({ error: "Hãy nâng cấp Hạt giống để mở khóa mua loại nông sản này!" }); return; }
      if (err?.message === "NO_COINS") { res.status(400).json({ error: "Không đủ Xu Mùa Màng." }); return; }
      console.error("[projects] market buy error:", err);
      res.status(500).json({ error: "Không mua được hàng." });
    }
  });

  /** POST /api/projects/:projectId/market/listings/:id/cancel — cancel & refund escrow. */
  router.post("/:projectId/market/listings/:id/cancel", authenticate, async (req: Request, res: Response) => {
    try {
      const project = getProjectById(String(req.params.projectId || ""));
      if (!project) { res.status(404).json({ error: "Không tìm thấy dự án." }); return; }
      const userId = req.user!.userId;
      const id = String(req.params.id || "");
      const island = await getOrCreateIsland(userId, project.id, project.title);

      await prisma.$transaction(async (tx) => {
        const listing = await tx.projectMarketListing.findFirst({ where: { id, projectId: project.id, sellerId: userId, status: "open" } });
        if (!listing) throw new Error("NOT_FOUND");
        const closed = await tx.projectMarketListing.updateMany({
          where: { id: listing.id, status: "open" },
          data: { status: "cancelled", closedAt: new Date() },
        });
        if (closed.count === 0) throw new Error("NOT_FOUND");
        const fresh = await tx.projectIsland.findUniqueOrThrow({ where: { id: island.id } });
        const inv = parseInventory(fresh.inventoryJson);
        const sk = String(listing.speciesId);
        inv[sk] = (inv[sk] ?? 0) + listing.qty;
        const invUpd = await tx.projectIsland.updateMany({
          where: { id: island.id, inventoryJson: fresh.inventoryJson },
          data: { inventoryJson: JSON.stringify(inv) },
        });
        if (invUpd.count === 0) throw new Error("STALE_INV");
      });

      const fresh = await prisma.projectIsland.findUniqueOrThrow({ where: { id: island.id } });
      const bundle = await buildFullIslandBundle(userId, project.id, fresh);
      res.json({ ok: true, ...bundle });
    } catch (err: any) {
      if (err?.message === "STALE_INV") { res.status(409).json({ error: "Kho vừa thay đổi, thử lại nhé!" }); return; }
      if (err?.message === "NOT_FOUND") { res.status(404).json({ error: "Không tìm thấy đơn bán đang mở." }); return; }
      console.error("[projects] market cancel error:", err);
      res.status(500).json({ error: "Không hủy được đơn bán." });
    }
  });

  /** POST /api/projects/:projectId/market/trades — create 1-1 crop barter offer (atomic escrow). */
  router.post("/:projectId/market/trades", authenticate, async (req: Request, res: Response) => {
    try {
      const project = getProjectById(String(req.params.projectId || ""));
      if (!project) { res.status(404).json({ error: "Không tìm thấy dự án." }); return; }
      const userId = req.user!.userId;
      const island = await getOrCreateIsland(userId, project.id, project.title);
      const prog = await getIslandProgressionState(userId, project.id, island);
      if (!isStaffRole(req.user!.role) && prog.tier < 3) {
        res.status(403).json({ error: "Hoàn thành Màn 1 để mở khóa Trao Đổi 1-1!" });
        return;
      }
      const offerSpeciesId = parseIntInRange(req.body?.offerSpeciesId, 1, 5);
      const offerQty = parseIntInRange(req.body?.offerQty, 1, 99);
      const wantSpeciesId = parseIntInRange(req.body?.wantSpeciesId, 1, 5);
      const wantQty = parseIntInRange(req.body?.wantQty, 1, 99);
      const targetUserId = typeof req.body?.targetUserId === "string" && req.body.targetUserId.trim() ? req.body.targetUserId.trim() : null;

      if (offerSpeciesId === null || wantSpeciesId === null) {
        res.status(400).json({ error: "Loại nông sản không hợp lệ." }); return;
      }
      if (offerSpeciesId === wantSpeciesId) {
        res.status(400).json({ error: "Hãy chọn 2 loại nông sản khác nhau để trao đổi." }); return;
      }
      if (offerQty === null || wantQty === null) {
        res.status(400).json({ error: "Số lượng trao đổi từ 1 đến 99." }); return;
      }
      if (targetUserId === userId) {
        res.status(400).json({ error: "Không thể tự gửi lời mời trao đổi cho chính mình." }); return;
      }
      // Enforce ±30% barter value parity to prevent alt-account value funneling
      const offerVal = offerQty * getCropDef(offerSpeciesId).defaultValue;
      const wantVal = wantQty * getCropDef(wantSpeciesId).defaultValue;
      if (offerVal < wantVal * 0.7 || offerVal > wantVal * 1.3) {
        res.status(400).json({ error: "Giá trị trao đổi phải tương đương trong biên độ ±30%!" });
        return;
      }

      if (targetUserId) {
        const tgt = await prisma.user.findUnique({ where: { id: targetUserId }, select: { id: true, status: true } });
        if (!tgt || tgt.status !== "active") {
          res.status(404).json({ error: "Không tìm thấy người nhận trao đổi." });
          return;
        }
      }

      if (!isSpeciesUnlockedForIsland(island.seedLevel, offerSpeciesId) || !isSpeciesUnlockedForIsland(island.seedLevel, wantSpeciesId)) {
        res.status(403).json({ error: "Hãy nâng cấp Hạt giống để mở khóa loại nông sản trao đổi!" });
        return;
      }

      const trade = await prisma.$transaction(async (tx) => {
        const openCount = await tx.projectTradeOffer.count({ where: { projectId: project.id, senderId: userId, status: "open" } });
        if (openCount >= MAX_OPEN_TRADES) throw new Error("MAX_TRADES");
        const freshIsl = await tx.projectIsland.findUniqueOrThrow({ where: { id: island.id } });
        const inv = parseInventory(freshIsl.inventoryJson);
        const okKey = String(offerSpeciesId);
        if ((inv[okKey] ?? 0) < offerQty) throw new Error(`NO_STOCK:${inv[okKey] ?? 0}`);
        inv[okKey] -= offerQty;
        if (inv[okKey] <= 0) delete inv[okKey];
        const upd = await tx.projectIsland.updateMany({
          where: { id: island.id, inventoryJson: freshIsl.inventoryJson },
          data: { inventoryJson: JSON.stringify(inv) },
        });
        if (upd.count === 0) throw new Error("STALE_INV");
        return tx.projectTradeOffer.create({
          data: { projectId: project.id, senderId: userId, targetUserId, offerSpeciesId, offerQty, wantSpeciesId, wantQty, status: "open" },
        });
      });

      const fresh = await prisma.projectIsland.findUniqueOrThrow({ where: { id: island.id } });
      const bundle = await buildFullIslandBundle(userId, project.id, fresh);
      res.json({ ok: true, tradeId: trade.id, ...bundle });
    } catch (err: any) {
      if (err?.message === "MAX_TRADES") { res.status(400).json({ error: `Bạn đang mở tối đa ${MAX_OPEN_TRADES} lời mời đổi đồ.` }); return; }
      if (typeof err?.message === "string" && err.message.startsWith("NO_STOCK:")) {
        res.status(400).json({ error: `Kho chỉ còn ${err.message.slice(9)} quả loại này.` });
        return;
      }
      if (err?.message === "STALE_INV") { res.status(409).json({ error: "Kho vừa thay đổi, thử lại nhé!" }); return; }
      console.error("[projects] trade create error:", err);
      res.status(500).json({ error: "Không tạo được lời mời đổi đồ." });
    }
  });

  /** POST /api/projects/:projectId/market/trades/:id/accept — atomic 1-1 swap. */
  router.post("/:projectId/market/trades/:id/accept", authenticate, async (req: Request, res: Response) => {
    try {
      const project = getProjectById(String(req.params.projectId || ""));
      if (!project) { res.status(404).json({ error: "Không tìm thấy dự án." }); return; }
      const userId = req.user!.userId;
      const id = String(req.params.id || "");
      const acceptorIsland = await getOrCreateIsland(userId, project.id, project.title);
      const prog = await getIslandProgressionState(userId, project.id, acceptorIsland);
      if (!isStaffRole(req.user!.role) && prog.tier < 3) {
        res.status(403).json({ error: "Hoàn thành Màn 1 để mở khóa Trao Đổi 1-1!" });
        return;
      }

      await prisma.$transaction(async (tx) => {
        const trade = await tx.projectTradeOffer.findFirst({
          where: { id, projectId: project.id, status: "open", sender: { status: "active" } },
        });
        if (!trade) throw new Error("NOT_FOUND");
        if (trade.senderId === userId) throw new Error("OWN");
        if (trade.targetUserId && trade.targetUserId !== userId) throw new Error("WRONG_TARGET");
        if (!isSpeciesUnlockedForIsland(acceptorIsland.seedLevel, trade.offerSpeciesId) || !isSpeciesUnlockedForIsland(acceptorIsland.seedLevel, trade.wantSpeciesId)) {
          throw new Error("LOCKED_SPECIES");
        }

        const closed = await tx.projectTradeOffer.updateMany({
          where: { id: trade.id, status: "open" },
          data: { status: "accepted", acceptedById: userId, closedAt: new Date() },
        });
        if (closed.count === 0) throw new Error("NOT_FOUND");

        const freshAcc = await tx.projectIsland.findUniqueOrThrow({ where: { id: acceptorIsland.id } });
        const aInv = parseInventory(freshAcc.inventoryJson);
        const wKey = String(trade.wantSpeciesId);
        const oKey = String(trade.offerSpeciesId);
        if ((aInv[wKey] ?? 0) < trade.wantQty) throw new Error("NO_STOCK");
        aInv[wKey] -= trade.wantQty;
        if (aInv[wKey] <= 0) delete aInv[wKey];
        aInv[oKey] = (aInv[oKey] ?? 0) + trade.offerQty;
        const aUpd = await tx.projectIsland.updateMany({
          where: { id: acceptorIsland.id, inventoryJson: freshAcc.inventoryJson },
          data: { inventoryJson: JSON.stringify(aInv) },
        });
        if (aUpd.count === 0) throw new Error("STALE_INV");

        const senderIsland = await tx.projectIsland.findUnique({ where: { userId_projectId: { userId: trade.senderId, projectId: project.id } } });
        if (!senderIsland) throw new Error("SENDER_MISSING");
        const sInv = parseInventory(senderIsland.inventoryJson);
        sInv[wKey] = (sInv[wKey] ?? 0) + trade.wantQty;
        const sUpd = await tx.projectIsland.updateMany({
          where: { id: senderIsland.id, inventoryJson: senderIsland.inventoryJson },
          data: { inventoryJson: JSON.stringify(sInv) },
        });
        if (sUpd.count === 0) throw new Error("STALE_INV");
      });

      const fresh = await prisma.projectIsland.findUniqueOrThrow({ where: { id: acceptorIsland.id } });
      const bundle = await buildFullIslandBundle(userId, project.id, fresh);
      res.json({ ok: true, ...bundle });
    } catch (err: any) {
      if (err?.message === "NOT_FOUND" || err?.message === "SENDER_MISSING") { res.status(404).json({ error: "Lời mời không còn khả dụng." }); return; }
      if (err?.message === "OWN") { res.status(400).json({ error: "Không thể tự chấp nhận lời mời của mình." }); return; }
      if (err?.message === "WRONG_TARGET") { res.status(403).json({ error: "Lời mời này dành cho bạn khác." }); return; }
      if (err?.message === "LOCKED_SPECIES") { res.status(403).json({ error: "Hãy nâng cấp Hạt giống để mở khóa loại nông sản trao đổi!" }); return; }
      if (err?.message === "NO_STOCK") { res.status(400).json({ error: "Kho chưa đủ số lượng cần đổi." }); return; }
      if (err?.message === "STALE_INV") { res.status(409).json({ error: "Kho vừa thay đổi, thử lại nhé!" }); return; }
      console.error("[projects] trade accept error:", err);
      res.status(500).json({ error: "Không trao đổi được." });
    }
  });

  /** POST /api/projects/:projectId/market/trades/:id/cancel — cancel & refund escrow. */
  router.post("/:projectId/market/trades/:id/cancel", authenticate, async (req: Request, res: Response) => {
    try {
      const project = getProjectById(String(req.params.projectId || ""));
      if (!project) { res.status(404).json({ error: "Không tìm thấy dự án." }); return; }
      const userId = req.user!.userId;
      const id = String(req.params.id || "");
      const island = await getOrCreateIsland(userId, project.id, project.title);

      await prisma.$transaction(async (tx) => {
        const trade = await tx.projectTradeOffer.findFirst({ where: { id, projectId: project.id, senderId: userId, status: "open" } });
        if (!trade) throw new Error("NOT_FOUND");
        const closed = await tx.projectTradeOffer.updateMany({
          where: { id: trade.id, status: "open" },
          data: { status: "cancelled", closedAt: new Date() },
        });
        if (closed.count === 0) throw new Error("NOT_FOUND");
        const fresh = await tx.projectIsland.findUniqueOrThrow({ where: { id: island.id } });
        const inv = parseInventory(fresh.inventoryJson);
        const oKey = String(trade.offerSpeciesId);
        inv[oKey] = (inv[oKey] ?? 0) + trade.offerQty;
        const invUpd = await tx.projectIsland.updateMany({
          where: { id: island.id, inventoryJson: fresh.inventoryJson },
          data: { inventoryJson: JSON.stringify(inv) },
        });
        if (invUpd.count === 0) throw new Error("STALE_INV");
      });

      const fresh = await prisma.projectIsland.findUniqueOrThrow({ where: { id: island.id } });
      const bundle = await buildFullIslandBundle(userId, project.id, fresh);
      res.json({ ok: true, ...bundle });
    } catch (err: any) {
      if (err?.message === "STALE_INV") { res.status(409).json({ error: "Kho vừa thay đổi, thử lại nhé!" }); return; }
      if (err?.message === "NOT_FOUND") { res.status(404).json({ error: "Không tìm thấy lời mời đang mở." }); return; }
      console.error("[projects] trade cancel error:", err);
      res.status(500).json({ error: "Không hủy được lời mời." });
    }
  });

  // ── MODULAR PROGRAMMABLE MACHINES WORKSHOP ──

  /** GET /api/projects/:projectId/island/machines */
  router.get("/:projectId/island/machines", authenticate, async (req: Request, res: Response) => {
    try {
      const project = getProjectById(String(req.params.projectId || ""));
      if (!project) { res.status(404).json({ error: "Không tìm thấy dự án." }); return; }
      const island = await getOrCreateIsland(req.user!.userId, project.id, project.title);
      const prog = await getIslandProgressionState(req.user!.userId, project.id, island);
      if (!isStaffRole(req.user!.role) && prog.tier < 3) {
        res.status(403).json({ error: "Hoàn thành Màn 1 để mở khóa Xưởng Máy!" });
        return;
      }
      const modules = parseModulesState(island.modulesJson);
      res.json({
        modules,
        catalog: MACHINE_CATALOG,
        millRecipes: MILL_RECIPES,
        rewards: MACHINE_UPGRADE_REWARDS,
        inventory: parseInventory(island.inventoryJson),
        coins: island.coins,
        fertilizer: island.fertilizer ?? 0,
      });
    } catch (err) {
      console.error("[projects] machines load error:", err);
      res.status(500).json({ error: "Không tải được Xưởng Máy." });
    }
  });

  /** POST /api/projects/:projectId/island/machines/mill — process raw crops into high-value goods. */
  router.post("/:projectId/island/machines/mill", authenticate, async (req: Request, res: Response) => {
    try {
      const project = getProjectById(String(req.params.projectId || ""));
      if (!project) { res.status(404).json({ error: "Không tìm thấy dự án." }); return; }
      const userId = req.user!.userId;
      const speciesId = parseIntInRange(req.body?.speciesId, 1, 5);
      const batches = req.body?.batches === undefined ? 1 : parseIntInRange(req.body?.batches, 1, 50);
      const recipe = speciesId !== null ? MILL_RECIPES.find((r) => r.speciesId === speciesId) : undefined;
      if (!recipe || speciesId === null) { res.status(400).json({ error: "Công thức chế biến không hợp lệ." }); return; }
      if (batches === null) { res.status(400).json({ error: "Số mẻ từ 1 đến 50." }); return; }

      const island = await getOrCreateIsland(userId, project.id, project.title);
      const prog = await getIslandProgressionState(userId, project.id, island);
      if (!isStaffRole(req.user!.role) && prog.tier < 3) {
        res.status(403).json({ error: "Hoàn thành Màn 1 để mở khóa Xưởng Máy!" });
        return;
      }
      if (!isSpeciesUnlockedForIsland(island.seedLevel, speciesId)) {
        res.status(403).json({ error: "Hãy nâng cấp Hạt giống để mở khóa chế biến loại nông sản này!" });
        return;
      }
      const mods = parseModulesState(island.modulesJson);
      const mult = getMillMult(mods.mill.level);
      const needQty = batches * recipe.inputQty;
      const inv = parseInventory(island.inventoryJson);
      const sk = String(speciesId);
      if ((inv[sk] ?? 0) < needQty) {
        res.status(400).json({ error: `Cần ${needQty} nông sản (kho đang có ${inv[sk] ?? 0}).` });
        return;
      }
      inv[sk] -= needQty;
      if (inv[sk] <= 0) delete inv[sk];

      const coinsEarned = Math.round(batches * recipe.baseCoins * mult);
      let bonusFertilizer = 0;
      if (mods.mill.level >= 3) {
        for (let i = 0; i < batches; i++) {
          if (Math.random() < 0.1) bonusFertilizer++;
        }
      }

      const upd = await prisma.projectIsland.updateMany({
        where: { id: island.id, inventoryJson: island.inventoryJson },
        data: {
          inventoryJson: JSON.stringify(inv),
          coins: { increment: coinsEarned },
          totalCoinsEarned: { increment: coinsEarned },
          totalMillCrafts: { increment: batches },
          ...(bonusFertilizer > 0 ? { fertilizer: { increment: bonusFertilizer } } : {}),
        },
      });
      if (upd.count === 0) { res.status(409).json({ error: "Kho vừa thay đổi, thử lại nhé!" }); return; }

      const fresh = await prisma.projectIsland.findUniqueOrThrow({ where: { id: island.id } });
      await Promise.all([
        advanceQuests(userId, project.id, fresh, { kind: "mill_craft", batches }),
        recordEventContribution(userId, project.id, 20 * batches),
      ]);
      const bundle = await buildFullIslandBundle(userId, project.id, fresh);
      res.json({
        ok: true,
        recipeName: recipe.name,
        batches,
        coinsEarned,
        bonusFertilizer,
        mult,
        ...bundle,
      });
    } catch (err) {
      console.error("[projects] mill error:", err);
      res.status(500).json({ error: "Không chế biến được." });
    }
  });

  /** PUT /api/projects/:projectId/island/machines/:machineId — smoke-test & save custom module code. */
  router.put("/:projectId/island/machines/:machineId", authenticate, async (req: Request, res: Response) => {
    try {
      const project = getProjectById(String(req.params.projectId || ""));
      if (!project) { res.status(404).json({ error: "Không tìm thấy dự án." }); return; }
      const machineId = String(req.params.machineId || "");
      if (!isValidMachineId(machineId)) { res.status(404).json({ error: "Không tìm thấy máy." }); return; }
      const userId = req.user!.userId;
      const island = await getOrCreateIsland(userId, project.id, project.title);
      const prog = await getIslandProgressionState(userId, project.id, island);
      if (!isStaffRole(req.user!.role) && prog.tier < 3) {
        res.status(403).json({ error: "Hoàn thành Màn 1 để mở khóa Xưởng Máy!" });
        return;
      }
      const language = normalizeLang(req.body?.language);
      const code = String(req.body?.code ?? "");
      const test = await testMachineModule(machineId, 1, language, code);
      if (!test.ok) {
        res.status(400).json({ error: test.error || "Code module chưa hợp lệ.", details: test.details });
        return;
      }

      const mods = parseModulesState(island.modulesJson);
      mods[machineId] = {
        ...mods[machineId],
        ...(language === "cpp" ? { codeCpp: code } : { codePython: code }),
        updatedAt: new Date().toISOString(),
      };
      const updMod = await prisma.projectIsland.updateMany({
        where: { id: island.id, modulesJson: island.modulesJson },
        data: { modulesJson: JSON.stringify(mods) },
      });
      if (updMod.count === 0) {
        res.status(409).json({ error: "Cấu hình máy vừa thay đổi, thử lại nhé!" });
        return;
      }
      const fresh = await prisma.projectIsland.findUniqueOrThrow({ where: { id: island.id } });
      const bundle = await buildFullIslandBundle(userId, project.id, fresh);
      res.json({ ok: true, passed: test.passed, total: test.total, details: test.details, modules: mods, ...bundle });
    } catch (err) {
      console.error("[projects] machine save error:", err);
      res.status(500).json({ error: "Không lưu được module máy." });
    }
  });

  /** POST /api/projects/:projectId/island/machines/:machineId/toggle — enable/disable module in main pipeline. */
  router.post("/:projectId/island/machines/:machineId/toggle", authenticate, async (req: Request, res: Response) => {
    try {
      const project = getProjectById(String(req.params.projectId || ""));
      if (!project) { res.status(404).json({ error: "Không tìm thấy dự án." }); return; }
      const machineId = String(req.params.machineId || "");
      if (!isValidMachineId(machineId)) { res.status(404).json({ error: "Không tìm thấy máy." }); return; }
      const enabled = Boolean(req.body?.enabled);

      const userId = req.user!.userId;
      const island = await getOrCreateIsland(userId, project.id, project.title);
      const prog = await getIslandProgressionState(userId, project.id, island);
      if (!isStaffRole(req.user!.role) && prog.tier < 3) {
        res.status(403).json({ error: "Hoàn thành Màn 1 để mở khóa Xưởng Máy!" });
        return;
      }
      const mods = parseModulesState(island.modulesJson);
      mods[machineId] = { ...mods[machineId], enabled };
      const updMod = await prisma.projectIsland.updateMany({
        where: { id: island.id, modulesJson: island.modulesJson },
        data: { modulesJson: JSON.stringify(mods) },
      });
      if (updMod.count === 0) {
        res.status(409).json({ error: "Cấu hình máy vừa thay đổi, thử lại nhé!" });
        return;
      }
      const fresh = await prisma.projectIsland.findUniqueOrThrow({ where: { id: island.id } });
      const bundle = await buildFullIslandBundle(userId, project.id, fresh);
      res.json({ ok: true, modules: mods, ...bundle });
    } catch (err) {
      console.error("[projects] machine toggle error:", err);
      res.status(500).json({ error: "Không bật/tắt được module." });
    }
  });

  /** POST /api/projects/:projectId/island/machines/:machineId/upgrade — upgrade strictly by passing unit tests! */
  router.post("/:projectId/island/machines/:machineId/upgrade", authenticate, async (req: Request, res: Response) => {
    try {
      const project = getProjectById(String(req.params.projectId || ""));
      if (!project) { res.status(404).json({ error: "Không tìm thấy dự án." }); return; }
      const machineId = String(req.params.machineId || "");
      if (!isValidMachineId(machineId)) { res.status(404).json({ error: "Không tìm thấy máy." }); return; }
      const language = normalizeLang(req.body?.language);
      const code = String(req.body?.code ?? "");
      const targetLevel = parseIntInRange(req.body?.targetLevel, 2, 3) as 2 | 3 | null;
      if (targetLevel !== 2 && targetLevel !== 3) {
        res.status(400).json({ error: "Cấp nâng cấp phải là 2 hoặc 3." });
        return;
      }

      const userId = req.user!.userId;
      const island = await getOrCreateIsland(userId, project.id, project.title);
      const prog = await getIslandProgressionState(userId, project.id, island);
      if (!isStaffRole(req.user!.role) && prog.tier < 3) {
        res.status(403).json({ error: "Hoàn thành Màn 1 để mở khóa Xưởng Máy!" });
        return;
      }
      const mods = parseModulesState(island.modulesJson);
      const cur = mods[machineId];
      if (cur.level >= targetLevel) {
        res.status(400).json({ error: `Máy này đã đạt Lv.${cur.level} rồi.` });
        return;
      }
      if (targetLevel !== cur.level + 1) {
        res.status(400).json({ error: `Hãy nâng lên Lv.${cur.level + 1} trước!` });
        return;
      }

      const test = await testMachineModule(machineId, targetLevel, language, code);
      if (!test.ok) {
        res.json({
          ok: false,
          upgraded: false,
          passed: test.passed,
          total: test.total,
          error: test.error,
          details: test.details,
        });
        return;
      }

      const reward = MACHINE_UPGRADE_REWARDS[targetLevel];
      mods[machineId] = {
        ...cur,
        level: targetLevel,
        enabled: true,
        ...(language === "cpp" ? { codeCpp: code } : { codePython: code }),
        updatedAt: new Date().toISOString(),
      };

      const upd = await prisma.projectIsland.updateMany({
        where: { id: island.id, modulesJson: island.modulesJson },
        data: {
          modulesJson: JSON.stringify(mods),
          coins: { increment: reward.coins },
          totalCoinsEarned: { increment: reward.coins },
          totalMachineUpgrades: { increment: 1 },
        },
      });
      if (upd.count === 0) {
        res.status(409).json({ error: "Cấu hình máy vừa thay đổi, thử lại nhé!" });
        return;
      }

      await Promise.all([
        awardXp(userId, reward.xp, {
          reason: "project_machine_upgrade",
          description: `Nâng cấp module máy ${machineId} lên Lv.${targetLevel}`,
          refType: "project_machine",
          refId: `${project.id}:machine:${machineId}:lv${targetLevel}`,
        }),
        recordEventContribution(userId, project.id, 40),
      ]);

      const fresh = await prisma.projectIsland.findUniqueOrThrow({ where: { id: island.id } });
      const bundle = await buildFullIslandBundle(userId, project.id, fresh);
      res.json({
        ok: true,
        upgraded: true,
        passed: test.passed,
        total: test.total,
        details: test.details,
        reward,
        modules: mods,
        ...bundle,
      });
    } catch (err) {
      console.error("[projects] machine upgrade error:", err);
      res.status(500).json({ error: "Không nâng cấp được máy." });
    }
  });
}
