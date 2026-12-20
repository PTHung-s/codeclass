import { useEffect, useRef } from "react";
import { useLocation } from "react-router-dom";
import { useSeasonalTheme } from "../../contexts/SeasonalThemeContext";
import { useDarkMode } from "../../hooks/useDarkMode";

const FOCUS_ROUTE_RE =
  /^\/(?:exams\/[^/]+\/take|adaptive-test(?:\/|$)|arena\/[^/]+|quiz-arena\/[^/]+|code-duel\/[^/]+|robot-arena\/[^/]+|whiteboard\/[^/]+|lessons\/[^/]+|journey(?:\/|$))/i;

interface Snowflake {
  x: number;
  y: number;
  r: number;
  speedY: number;
  driftAmp: number;
  driftFreq: number;
  phase: number;
  fillStyle: string;
}

const FRAME_INTERVAL_MS = 33.3;

export function WinterSnowOverlay({ forceActive = false }: { forceActive?: boolean }) {
  const { showSnow } = useSeasonalTheme();
  const { dark } = useDarkMode();
  const location = useLocation();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const isFocusRoute = !forceActive && FOCUS_ROUTE_RE.test(location.pathname);
  const active = showSnow && !isFocusRoute;

  useEffect(() => {
    if (!active) return;
    if (typeof window === "undefined") return;
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduced) return;

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let rafId = 0;
    let resizeTimer = 0;
    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 1.25);

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 1.25);
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    const onResize = () => {
      if (resizeTimer) window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(() => {
        resizeTimer = 0;
        resize();
      }, 120);
    };
    resize();

    const lowCore = typeof navigator !== "undefined" && (navigator.hardwareConcurrency || 8) <= 4;
    const flakeCount = width < 640 ? (lowCore ? 14 : 22) : (lowCore ? 24 : 36);
    const highlightFill = dark ? "rgba(255,255,255,0.65)" : "rgba(255,255,255,0.85)";
    const flakes: Snowflake[] = Array.from({ length: flakeCount }, () => {
      const alpha = 0.42 + Math.random() * 0.48;
      return {
        x: Math.random() * width,
        y: Math.random() * height,
        r: 1.4 + Math.random() * 2.8,
        speedY: 16 + Math.random() * 26,
        driftAmp: 10 + Math.random() * 18,
        driftFreq: 0.45 + Math.random() * 0.6,
        phase: Math.random() * Math.PI * 2,
        fillStyle: dark
          ? `rgba(232, 244, 255, ${alpha.toFixed(2)})`
          : `rgba(125, 179, 218, ${(alpha * 0.62).toFixed(2)})`,
      };
    });

    let lastTime = performance.now();
    let lastDraw = lastTime - FRAME_INTERVAL_MS;
    let elapsed = 0;

    const draw = (now: number) => {
      rafId = 0;
      if (document.hidden) return;
      if (now - lastDraw < FRAME_INTERVAL_MS) {
        rafId = window.requestAnimationFrame(draw);
        return;
      }
      const dt = Math.min(0.08, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;
      lastDraw = now;
      elapsed += dt;

      ctx.clearRect(0, 0, width, height);

      for (const f of flakes) {
        f.y += f.speedY * dt;
        const x = f.x + Math.sin(elapsed * f.driftFreq + f.phase) * f.driftAmp;
        if (f.y > height + 10) {
          f.y = -8;
          f.x = Math.random() * width;
        }

        ctx.beginPath();
        ctx.arc(x, f.y, f.r, 0, Math.PI * 2);
        ctx.fillStyle = f.fillStyle;
        ctx.fill();

        if (f.r > 2.6) {
          ctx.beginPath();
          ctx.arc(x - f.r * 0.25, f.y - f.r * 0.25, f.r * 0.45, 0, Math.PI * 2);
          ctx.fillStyle = highlightFill;
          ctx.fill();
        }
      }

      rafId = window.requestAnimationFrame(draw);
    };

    const startLoop = () => {
      if (rafId || document.hidden) return;
      lastTime = performance.now();
      lastDraw = lastTime;
      rafId = window.requestAnimationFrame(draw);
    };

    const onVisibilityChange = () => {
      if (document.hidden) {
        if (rafId) {
          window.cancelAnimationFrame(rafId);
          rafId = 0;
        }
      } else {
        startLoop();
      }
    };

    window.addEventListener("resize", onResize, { passive: true });
    document.addEventListener("visibilitychange", onVisibilityChange);
    startLoop();

    return () => {
      window.removeEventListener("resize", onResize);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      if (resizeTimer) window.clearTimeout(resizeTimer);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [active, dark]);

  if (!active) return null;

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-[42] h-full w-full transform-gpu [contain:strict]"
    />
  );
}
