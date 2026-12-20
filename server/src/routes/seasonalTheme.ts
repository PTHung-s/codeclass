/**
 * Public seasonal theme endpoint (no auth required so Login/Register pages
 * render the active Winter & Christmas theme seamlessly).
 */
import { Router, Request, Response } from "express";
import { loadSeasonalTheme } from "../services/systemSettings";

const router = Router();

router.get("/", async (_req: Request, res: Response) => {
  try {
    const cfg = await loadSeasonalTheme();
    res.setHeader("Cache-Control", "public, max-age=30");
    res.json(cfg);
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Không tải được cấu hình giao diện lễ hội." });
  }
});

export default router;
