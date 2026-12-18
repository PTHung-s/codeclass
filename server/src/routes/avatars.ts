import { Router, Request, Response } from "express";
import { authenticate } from "../middleware/auth";
import { param } from "../utils/routeHelpers";
import db from "../utils/prisma";
import { invalidateUserProfile } from "../services/gameWebSocket";
import {
  AVATAR_FRAMES,
  DEFAULT_FRAME_MOOD,
  DEFAULT_FRAME_RIM,
  FRAME_BY_ID,
  MASCOT_BY_ID,
  MASCOT_SKINS,
  isValidFrameMood,
  isValidFrameRim,
  parseUnlockedIds,
  resolveEquippedId,
} from "../utils/mascotCatalog";

const router = Router();
router.use(authenticate);

// Avatar shop configuration (synced with client)
const AVATAR_TIERS = [
  { id: "default", name: "Mặc định", animalName: "Penguin", cost: 0, order: 0 },
  { id: "fox", name: "Cáo Đỏ", animalName: "Fox", cost: 25, order: 1 },
  { id: "panda", name: "Gấu Trúc", animalName: "Panda", cost: 50, order: 2 },
  { id: "raccoon", name: "Gấu Trúc Đỏ", animalName: "Raccoon", cost: 75, order: 3 },
  { id: "koala", name: "Gấu Túi", animalName: "Koala", cost: 125, order: 4 },
  { id: "axolotl", name: "Kỳ Nhông", animalName: "Axolotl", cost: 200, order: 5 },
  { id: "tiger", name: "Hổ Vằn", animalName: "Tiger", cost: 300, order: 6 },
  { id: "dinosaur", name: "Khủng Long", animalName: "Dinosaur", cost: 450, order: 7 },
];

function getAvatarUrl(animalName: string): string {
  return `https://anonymous-animals.azurewebsites.net/animal/${animalName}`;
}

// ── GET /api/avatars/shop — avatar gallery with unlock status ──
router.get("/shop", async (req: Request, res: Response) => {
  try {
    const userId = (req.user as any).userId;
    const user = await db.user.findUnique({
      where: { id: userId },
      select: {
        tokenBalance: true,
        gemBalance: true,
        selectedAvatar: true,
        unlockedAvatars: true,
        unlockedMascots: true,
        unlockedFrames: true,
        selectedMascot: true,
        selectedFrame: true,
        selectedFrameRim: true,
        selectedFrameMood: true,
      },
    });
    if (!user) {
      res.status(404).json({ error: "User not found" });
      return;
    }

    const unlocked = new Set<string>(parseUnlockedIds(user.unlockedAvatars));
    const selected = user.selectedAvatar || "default";
    const unlockedMascotsArr = parseUnlockedIds(user.unlockedMascots);
    const unlockedFramesArr = parseUnlockedIds(user.unlockedFrames);
    const unlockedMascots = new Set<string>(unlockedMascotsArr);
    const unlockedFrames = new Set<string>(unlockedFramesArr);
    const selectedMascot = resolveEquippedId(user.selectedMascot, unlockedMascotsArr, MASCOT_BY_ID);
    const selectedFrame = resolveEquippedId(user.selectedFrame, unlockedFramesArr, FRAME_BY_ID);
    const selectedFrameRim = isValidFrameRim(user.selectedFrameRim) ? user.selectedFrameRim : DEFAULT_FRAME_RIM;
    const selectedFrameMood = isValidFrameMood(user.selectedFrameMood) ? user.selectedFrameMood : DEFAULT_FRAME_MOOD;

    const avatars = AVATAR_TIERS.map((tier) => ({
      ...tier,
      unlocked: tier.id === "default" || unlocked.has(tier.id),
      selected: tier.id === selected,
    }));

    const mascots = MASCOT_SKINS.map((skin) => ({
      ...skin,
      unlocked: skin.free || unlockedMascots.has(skin.id),
      selected: skin.id === selectedMascot,
    }));

    const frames = AVATAR_FRAMES.map((frame) => ({
      ...frame,
      unlocked: frame.free || unlockedFrames.has(frame.id),
      selected: frame.id === selectedFrame,
    }));

    res.json({
      avatars,
      mascots,
      frames,
      tokenBalance: user.tokenBalance,
      gemBalance: user.gemBalance,
      selectedAvatar: selected,
      selectedMascot,
      selectedFrame,
      selectedFrameRim,
      selectedFrameMood,
    });
  } catch (err: any) {
    console.error("avatar shop error:", err);
    res.status(500).json({ error: "Không thể tải avatar shop." });
  }
});

// ── POST /api/avatars/unlock/:avatarId — unlock with tokens ──
router.post("/unlock/:avatarId", async (req: Request, res: Response) => {
  try {
    const userId = (req.user as any).userId;
    const avatarId = param(req, "avatarId");

    const tier = AVATAR_TIERS.find((t) => t.id === avatarId);
    if (!tier) {
      res.status(404).json({ error: "Avatar không tồn tại." });
      return;
    }
    if (tier.id === "default") {
      res.status(400).json({ error: "Avatar mặc định đã được mở sẵn." });
      return;
    }

    // Atomic: read unlockedAvatars & balance, deduct tokens, record deduped spend, and unlock inside one tx.
    const balanceAfter = await db.$transaction(async (tx) => {
      const user = await tx.user.findUnique({
        where: { id: userId },
        select: { tokenBalance: true, unlockedAvatars: true },
      });
      if (!user) throw new Error("NOT_FOUND");
      let parsedUnlocked: string[] = [];
      try {
        const raw = JSON.parse(user.unlockedAvatars || "[]");
        if (Array.isArray(raw)) parsedUnlocked = raw.filter((v): v is string => typeof v === "string");
      } catch {
        parsedUnlocked = [];
      }
      const unlocked = new Set<string>(parsedUnlocked);
      if (unlocked.has(avatarId)) throw new Error("ALREADY_UNLOCKED");
      const current = user.tokenBalance ?? 0;
      if (current < tier.cost) throw new Error("INSUFFICIENT");

      unlocked.add(avatarId);
      const nextBalance = current - tier.cost;
      await tx.tokenTransaction.create({
        data: {
          userId,
          amount: -tier.cost,
          balanceAfter: nextBalance,
          type: "spend",
          reason: "avatar_purchase",
          description: `Mở khoá avatar ${tier.name}`,
          refType: "Avatar",
          refId: avatarId,
          dedupKey: `${userId}_Avatar_${avatarId}`,
        },
      });
      await tx.user.update({
        where: { id: userId },
        data: {
          tokenBalance: nextBalance,
          unlockedAvatars: JSON.stringify([...unlocked]),
        },
      });
      return nextBalance;
    });

    import("../utils/realtimeEvents").then(({ notifyWalletChanged }) => notifyWalletChanged(userId)).catch(() => {});
    res.json({ ok: true, message: `Đã mở khoá ${tier.name}!`, tokenBalance: balanceAfter });
  } catch (err: any) {
    if (err?.message === "NOT_FOUND") {
      res.status(404).json({ error: "User not found" });
      return;
    }
    if (err?.message === "ALREADY_UNLOCKED" || err?.code === "P2002") {
      res.status(400).json({ error: "Avatar đã được mở khoá rồi." });
      return;
    }
    if (err?.message === "INSUFFICIENT") {
      res.status(400).json({ error: "Không đủ tokens để mở khoá avatar này." });
      return;
    }
    console.error("unlock avatar error:", err);
    res.status(500).json({ error: "Không thể mở khoá avatar." });
  }
});

// ── POST /api/avatars/select/:avatarId — select unlocked avatar ──
router.post("/select/:avatarId", async (req: Request, res: Response) => {
  try {
    const userId = (req.user as any).userId;
    const avatarId = param(req, "avatarId");

    const tier = AVATAR_TIERS.find((t) => t.id === avatarId);
    if (!tier) {
      res.status(404).json({ error: "Avatar không tồn tại." });
      return;
    }

    const user = await db.user.findUnique({
      where: { id: userId },
      select: { unlockedAvatars: true },
    });
    if (!user) {
      res.status(404).json({ error: "User not found" });
      return;
    }

    const unlocked = new Set<string>(JSON.parse(user.unlockedAvatars || "[]"));
    if (avatarId !== "default" && !unlocked.has(avatarId)) {
      res.status(400).json({ error: "Avatar chưa được mở khoá." });
      return;
    }

    const nextAvatarUrl = getAvatarUrl(tier.animalName);
    await db.user.update({
      where: { id: userId },
      data: {
        selectedAvatar: avatarId,
        avatarUrl: nextAvatarUrl,
      },
    });
    invalidateUserProfile(userId);

    res.json({ ok: true, message: `Đã chọn ${tier.name}!`, avatarUrl: nextAvatarUrl, selectedAvatar: avatarId });
  } catch (err: any) {
    console.error("select avatar error:", err);
    res.status(500).json({ error: "Không thể chọn avatar." });
  }
});

// ── POST /api/avatars/mascot/select — equip unlocked mascot skin / avatar frame / interior ──
router.post("/mascot/select", async (req: Request, res: Response) => {
  try {
    const userId = (req.user as any).userId;
    const { mascotId, frameId, frameRim, frameMood } = req.body ?? {};

    const user = await db.user.findUnique({
      where: { id: userId },
      select: {
        unlockedMascots: true,
        unlockedFrames: true,
        selectedMascot: true,
        selectedFrame: true,
        selectedFrameRim: true,
        selectedFrameMood: true,
      },
    });
    if (!user) {
      res.status(404).json({ error: "User not found" });
      return;
    }

    const data: Record<string, string> = {};

    if (mascotId !== undefined) {
      if (mascotId === null || mascotId === "") {
        data.selectedMascot = "";
      } else {
        const id = String(mascotId);
        const skin = MASCOT_BY_ID.get(id);
        if (!skin) {
          res.status(404).json({ error: "Bé Mochi không tồn tại." });
          return;
        }
        const unlocked = new Set(parseUnlockedIds(user.unlockedMascots));
        if (!skin.free && !unlocked.has(id)) {
          res.status(400).json({ error: "Bé Mochi này chưa được mở khoá. Hãy mở trong Gacha!" });
          return;
        }
        data.selectedMascot = id;
      }
    }

    if (frameId !== undefined) {
      if (frameId === null || frameId === "") {
        data.selectedFrame = "";
      } else {
        const id = String(frameId);
        const frame = FRAME_BY_ID.get(id);
        if (!frame) {
          res.status(404).json({ error: "Khung avatar không tồn tại." });
          return;
        }
        const unlocked = new Set(parseUnlockedIds(user.unlockedFrames));
        if (!frame.free && !unlocked.has(id)) {
          res.status(400).json({ error: "Khung avatar này chưa được mở khoá. Hãy mở trong Gacha!" });
          return;
        }
        data.selectedFrame = id;
      }
    }

    if (frameRim !== undefined) {
      if (!isValidFrameRim(frameRim)) {
        res.status(400).json({ error: "Màu viền không hợp lệ." });
        return;
      }
      data.selectedFrameRim = frameRim;
    }

    if (frameMood !== undefined) {
      if (!isValidFrameMood(frameMood)) {
        res.status(400).json({ error: "Kiểu lòng khung không hợp lệ." });
        return;
      }
      data.selectedFrameMood = frameMood;
    }

    if (Object.keys(data).length === 0) {
      res.status(400).json({ error: "Không có thay đổi nào để lưu." });
      return;
    }

    const updated = await db.user.update({
      where: { id: userId },
      data,
      select: {
        selectedMascot: true,
        selectedFrame: true,
        selectedFrameRim: true,
        selectedFrameMood: true,
      },
    });
    invalidateUserProfile(userId);

    res.json({ ok: true, ...updated });
  } catch (err: any) {
    console.error("select mascot error:", err);
    res.status(500).json({ error: "Không thể cập nhật Mochi & khung avatar." });
  }
});

export default router;
