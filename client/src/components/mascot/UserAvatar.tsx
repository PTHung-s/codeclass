import { memo, useState } from "react";
import { normalizeFrameId, normalizeMascotId } from "../../lib/mascot/catalog";
import { cn, getAnimalAvatarUrl, getAvatarBgColor } from "../../lib/utils";
import { AvatarHomeFrame } from "./AvatarHomeFrame";

export interface UserAvatarProps {
  name?: string | null;
  fallbackSeed?: string | null;
  avatarUrl?: string | null;
  mascotId?: string | null;
  frameId?: string | null;
  frameRim?: string | null;
  frameMood?: string | null;
  /** Diameter in px (default 32). */
  size?: number;
  /** Enable animations (only set true for single hero/header avatars, not lists). */
  animated?: boolean;
  className?: string;
}

/**
 * Shared user avatar renderer:
 * - Neither mascot nor frame equipped -> plain original circular animal/image avatar.
 * - Frame only -> real avatar displayed crisply inside the decorated frame.
 * - Mascot only -> mascot inside a plain undecorated dark circle (no collectible rim).
 * - Both -> full decorated AvatarHomeFrame housing the mascot.
 */
export const UserAvatar = memo(function UserAvatar({
  name,
  fallbackSeed,
  avatarUrl,
  mascotId,
  frameId,
  frameRim,
  frameMood,
  size = 32,
  animated = false,
  className,
}: UserAvatarProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const safeMascot = normalizeMascotId(mascotId);
  const safeFrame = normalizeFrameId(frameId);
  const displayName = name || "";
  const src = avatarUrl || getAnimalAvatarUrl(displayName || fallbackSeed || "");
  const bg = getAvatarBgColor(displayName || fallbackSeed || "");
  const initial = (displayName.trim().charAt(0) || "?").toUpperCase();

  if (!safeMascot && !safeFrame) {
    return (
      <div
        className={cn(
          "relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full font-bold text-white ring-1 ring-border",
          className,
        )}
        style={{ width: size, height: size, backgroundColor: bg, fontSize: Math.max(10, Math.round(size * 0.36)) }}
        aria-hidden="true"
      >
        {!imgFailed && (
          <img
            src={src}
            alt=""
            className="absolute inset-0 size-full rounded-full object-cover"
            onError={() => setImgFailed(true)}
          />
        )}
        <span>{initial}</span>
      </div>
    );
  }

  return (
    <AvatarHomeFrame
      frameId={safeFrame}
      mascotId={safeMascot}
      rim={frameRim}
      mood={frameMood}
      size={size}
      animated={animated}
      showMascot={Boolean(safeMascot)}
      occupied={Boolean(safeMascot)}
      emptyBackdrop="avatar"
      avatarUrl={src}
      avatarBg={bg}
      name={displayName}
      className={className}
    />
  );
});
