import { useEffect, useRef, useState } from "react";
import { useAuthContext } from "../../contexts/AuthContext";
import { useMascot } from "../../contexts/MascotContext";
import { AVATAR_FRAME_MAP, normalizeFrameId, normalizeMascotId, type MochiExpr } from "../../lib/mascot/catalog";
import { getAnimalAvatarUrl, getAvatarBgColor } from "../../lib/utils";
import { AvatarHomeFrame } from "./AvatarHomeFrame";

interface TopbarMascotAvatarProps {
  unreadCount: number;
  size?: number;
  onClick: () => void;
  expanded?: boolean;
}

export function TopbarMascotAvatar({
  unreadCount,
  size = 34,
  onClick,
  expanded = false,
}: TopbarMascotAvatarProps) {
  const { user } = useAuthContext();
  const { mode, isSleeping, framePose, awayLabel, setAnchorEl, trigger } = useMascot();
  const btnRef = useRef<HTMLButtonElement | null>(null);
  const prevUnreadRef = useRef<number | null>(null);
  const poseActiveRef = useRef(false);
  const [hovered, setHovered] = useState(false);

  poseActiveRef.current = Boolean(framePose && framePose.expr !== "idle" && framePose.expr !== "peek");

  const mascotId = normalizeMascotId(user?.selectedMascot);
  const frameId = normalizeFrameId(user?.selectedFrame);
  const hasMascot = Boolean(mascotId);
  const hasFrame = Boolean(frameId);
  const mascotActive = hasMascot && mode !== "off";
  const isAwayInScene = hasMascot && Boolean(awayLabel);
  const showMascotInFrame = mascotActive && !isAwayInScene;
  const hasCustomRim = Boolean(frameId && AVATAR_FRAME_MAP[frameId]?.customRim);

  useEffect(() => {
    setAnchorEl(showMascotInFrame ? btnRef.current : null);
    return () => setAnchorEl(null);
  }, [showMascotInFrame, setAnchorEl]);

  // Glance left toward the notification bell when unread count rises
  useEffect(() => {
    if (showMascotInFrame && prevUnreadRef.current !== null && unreadCount > prevUnreadRef.current) {
      trigger({ type: "bell", count: unreadCount });
    }
    prevUnreadRef.current = unreadCount;
  }, [showMascotInFrame, unreadCount, trigger]);

  // Gentle blinking via direct CSS class toggle on button ref (0 React re-renders)
  useEffect(() => {
    const el = btnRef.current;
    if (!showMascotInFrame || isSleeping) {
      el?.classList.remove("mochi-blink-host");
      return;
    }
    let blinkTimer: number | null = null;
    let openTimer: number | null = null;
    const schedule = () => {
      const delay = 2800 + Math.random() * 3400;
      blinkTimer = window.setTimeout(() => {
        if (!document.hidden && !poseActiveRef.current && btnRef.current) {
          btnRef.current.classList.add("mochi-blink-host");
          openTimer = window.setTimeout(() => btnRef.current?.classList.remove("mochi-blink-host"), 120);
        }
        schedule();
      }, delay);
    };
    schedule();
    return () => {
      if (blinkTimer !== null) window.clearTimeout(blinkTimer);
      if (openTimer !== null) window.clearTimeout(openTimer);
      btnRef.current?.classList.remove("mochi-blink-host");
    };
  }, [showMascotInFrame, isSleeping]);

  // Clear blinking immediately when a high-energy pose starts
  useEffect(() => {
    if (framePose && framePose.expr !== "idle" && framePose.expr !== "peek") {
      btnRef.current?.classList.remove("mochi-blink-host");
    }
  }, [framePose]);

  // Subtle gaze tracking via direct CSS variables on button ref (0 React re-renders)
  useEffect(() => {
    const el = btnRef.current;
    if (!showMascotInFrame || mode !== "active" || isSleeping || framePose?.lockLook || framePose?.occupied === false) {
      el?.style.removeProperty("--gaze-x");
      el?.style.removeProperty("--gaze-y");
      return;
    }
    let raf = 0;
    let lastZero = true;
    const onMove = (e: PointerEvent) => {
      if (raf || !btnRef.current) return;
      const cx = e.clientX;
      const cy = e.clientY;
      raf = window.requestAnimationFrame(() => {
        raf = 0;
        const target = btnRef.current;
        if (!target) return;
        const rect = target.getBoundingClientRect();
        const dx = cx - (rect.left + rect.width / 2);
        const dy = cy - (rect.top + rect.height / 2);
        const dist = Math.hypot(dx, dy);
        if (dist > 360 || dist < 4) {
          if (!lastZero) {
            target.style.removeProperty("--gaze-x");
            target.style.removeProperty("--gaze-y");
            lastZero = true;
          }
          return;
        }
        lastZero = false;
        const amt = Math.min(1, dist / 220);
        target.style.setProperty("--gaze-x", `${((dx / dist) * 2.2 * amt).toFixed(2)}px`);
        target.style.setProperty("--gaze-y", `${((dy / dist) * 1.4 * amt).toFixed(2)}px`);
      });
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => {
      window.removeEventListener("pointermove", onMove);
      if (raf) window.cancelAnimationFrame(raf);
      btnRef.current?.style.removeProperty("--gaze-x");
      btnRef.current?.style.removeProperty("--gaze-y");
    };
  }, [showMascotInFrame, mode, isSleeping, framePose?.lockLook, framePose?.occupied]);

  const displayName = user?.nickname || user?.fullName || "U";
  const avatarUrl = user?.avatarUrl || getAnimalAvatarUrl(user?.fullName || user?.email || "");
  const avatarBg = getAvatarBgColor(user?.fullName || "");

  // Default (no mascot and no frame equipped) OR mascot turned off/away without a frame -> original plain circular avatar
  if (!showMascotInFrame && !hasFrame) {
    return (
      <button
        ref={btnRef}
        type="button"
        data-topbar-mascot-avatar
        data-mascot-away={isAwayInScene ? "true" : "false"}
        onClick={onClick}
        aria-label="Hồ sơ và tài khoản"
        aria-expanded={expanded}
        title={isAwayInScene ? `${displayName} · Bé Mochi ${awayLabel!.toLowerCase()}` : displayName}
        className="relative inline-flex size-7 shrink-0 items-center justify-center overflow-hidden rounded-full text-xs font-bold text-white ring-1 ring-border transition-opacity hover:opacity-85"
        style={{ backgroundColor: avatarBg }}
      >
        <img
          src={avatarUrl}
          alt=""
          className="absolute inset-0 size-full rounded-full object-cover"
          onError={(e) => {
            (e.currentTarget as HTMLImageElement).style.display = "none";
          }}
        />
        <span>{displayName.charAt(0).toUpperCase()}</span>
      </button>
    );
  }

  const isOccupied = showMascotInFrame && (framePose ? framePose.occupied : true);
  const expr: MochiExpr = framePose
    ? framePose.expr
    : isSleeping
    ? "sleep"
    : hovered
    ? "happy"
    : "idle";

  return (
    <button
      ref={btnRef}
      type="button"
      data-topbar-mascot-avatar
      data-mascot-away={isAwayInScene ? "true" : "false"}
      onClick={onClick}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      aria-label="Hồ sơ và tài khoản"
      aria-expanded={expanded}
      title={`${displayName} · ${isAwayInScene ? `Bé Mochi ${awayLabel!.toLowerCase()} · ` : ""}Bấm để mở hồ sơ & tủ đồ`}
      className="relative inline-flex shrink-0 items-center justify-center overflow-visible rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
      style={{
        width: size,
        height: size,
        marginLeft: hasCustomRim ? 6 : 2,
      }}
    >
      <AvatarHomeFrame
        frameId={frameId}
        mascotId={showMascotInFrame ? mascotId : ""}
        rim={user?.selectedFrameRim}
        mood={user?.selectedFrameMood}
        size={size}
        animated={showMascotInFrame || hasFrame}
        showMascot={showMascotInFrame}
        occupied={isOccupied}
        emptyBackdrop="avatar"
        expr={expr}
        lurk={Boolean(framePose?.lurk)}
        showPaws={Boolean(framePose?.showPaws)}
        showSillShadow={Boolean(framePose?.showSillShadow)}
        shade={framePose?.shade ?? 1}
        mascotYRatio={framePose?.yRatio ?? 0.88}
        mascotScaleMul={framePose?.scaleMul ?? 1}
        dir={framePose?.dir ?? 1}
        lookX={framePose?.lookX}
        lookY={framePose?.lookY}
        avatarUrl={avatarUrl}
        avatarBg={avatarBg}
        name={user?.fullName}
        className="pointer-events-none"
        interactive
      />
    </button>
  );
}
