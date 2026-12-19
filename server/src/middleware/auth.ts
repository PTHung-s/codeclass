import { Request, Response, NextFunction } from "express";
import { verifyToken, JwtPayload } from "../utils/jwt";
import prisma from "../utils/prisma";

declare global {
  namespace Express {
    interface Request {
      user?: JwtPayload;
    }
  }
}

const STATUS_CACHE_TTL_MS = 30_000;
const STATUS_CACHE_MAX_SIZE = 5_000;
const userStatusCache = new Map<string, { active: boolean; at: number }>();

export function invalidateUserStatusCache(userId: string): void {
  userStatusCache.delete(userId);
}

function getCachedStatus(userId: string): boolean | null {
  const entry = userStatusCache.get(userId);
  if (!entry) return null;
  if (Date.now() - entry.at > STATUS_CACHE_TTL_MS) {
    userStatusCache.delete(userId);
    return null;
  }
  return entry.active;
}

function setCachedStatus(userId: string, active: boolean): void {
  const now = Date.now();
  if (userStatusCache.size >= STATUS_CACHE_MAX_SIZE) {
    for (const [key, val] of userStatusCache) {
      if (now - val.at > STATUS_CACHE_TTL_MS) {
        userStatusCache.delete(key);
      }
    }
    if (userStatusCache.size >= STATUS_CACHE_MAX_SIZE) {
      userStatusCache.clear();
    }
  }
  userStatusCache.set(userId, { active, at: now });
}

export async function authenticate(req: Request, res: Response, next: NextFunction): Promise<void> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    res.status(401).json({ error: "Authentication required" });
    return;
  }

  const token = authHeader.split(" ")[1];
  let payload: JwtPayload;
  try {
    payload = verifyToken(token);
  } catch {
    res.status(401).json({ error: "Invalid or expired token" });
    return;
  }

  try {
    let active = getCachedStatus(payload.userId);
    if (active === null) {
      const user = await prisma.user.findUnique({
        where: { id: payload.userId },
        select: { status: true },
      });
      active = user?.status === "active";
      setCachedStatus(payload.userId, active);
    }

    if (!active) {
      res.status(401).json({ error: "Tài khoản đã bị tạm khóa hoặc không còn hoạt động." });
      return;
    }

    req.user = payload;
    next();
  } catch (err) {
    console.error("[auth] status check error:", err);
    res.status(500).json({ error: "Không thể xác minh trạng thái tài khoản." });
  }
}
