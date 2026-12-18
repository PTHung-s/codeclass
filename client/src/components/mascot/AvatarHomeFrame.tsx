import { memo, useId, useMemo, useState, type CSSProperties } from "react";
import {
  AVATAR_FRAME_MAP,
  MASCOT_SKIN_MAP,
  getUserInitials,
  normalizeFrameId,
  normalizeFrameMood,
  normalizeFrameRim,
  normalizeMascotId,
  type MochiExpr,
} from "../../lib/mascot/catalog";
import { getFrameArtUrls, renderFrameArt, type FrameArt } from "../../lib/mascot/frameArt";
import { MochiMascot } from "./MochiMascot";

export interface AvatarHomeFrameProps {
  /** Valid frame id, or empty/null for a bare undecorated dark circle (e.g. mascot equipped without a frame). */
  frameId?: string | null;
  mascotId?: string | null;
  rim?: string | null;
  mood?: string | null;
  shape?: "circle" | "squircle";
  /** Inner frame diameter in px. Bespoke SVG rims overhang by 24% around this box. */
  size?: number;
  /**
   * Enable inline animated SVG sparkles and mascot idle/pose animations.
   * Defaults to `false`: static frames share cached SVG Blob `<img>` textures
   * with zero running animations so long leaderboards and grids stay silky smooth.
   */
  animated?: boolean;
  /** True when the mascot is currently inside the dark frame. */
  occupied?: boolean;
  /** Set false to render without a mascot (e.g. frame-only user or Gacha frame preview). */
  showMascot?: boolean;
  /**
   * What to show when no mascot is inside (`!isOccupied`) and `mood` is `"theme"`/`"warm"`:
   * - `"scene"`: keep the frame's dark-room diorama (used in Gacha / Catalog / Shop previews).
   * - `"avatar"`: show the user's real avatar crisp inside their decorated frame.
   */
  emptyBackdrop?: "scene" | "avatar";
  expr?: MochiExpr;
  lurk?: boolean;
  blinking?: boolean;
  lookX?: number;
  lookY?: number;
  dir?: 1 | -1;
  shade?: number;
  mascotYRatio?: number;
  mascotScaleMul?: number;
  showPaws?: boolean;
  showSillShadow?: boolean;
  /** Optional real avatar image shown when `mood === "avatar"` (or `emptyBackdrop === "avatar"`). */
  avatarUrl?: string | null;
  avatarBg?: string;
  /** Used for `mood === "monogram"` fallback text. */
  name?: string | null;
  initials?: string;
  interactive?: boolean;
  className?: string;
  style?: CSSProperties;
}

const EMPTY_ART: FrameArt = { sceneBg: "", sceneFg: "", rimBack: "", rimFront: "" };

export function frameMascotScale(size: number): number {
  return size <= 56 ? size * 0.0135 : size * 0.0102;
}

export const AvatarHomeFrame = memo(function AvatarHomeFrame({
  frameId = "",
  mascotId = "",
  rim = "slate",
  mood = "theme",
  shape = "circle",
  size = 40,
  animated = false,
  occupied = true,
  showMascot = true,
  emptyBackdrop = "scene",
  expr = "idle",
  lurk = false,
  blinking = false,
  lookX,
  lookY,
  dir = 1,
  shade = 1,
  mascotYRatio = 0.88,
  mascotScaleMul = 1,
  showPaws = false,
  showSillShadow = false,
  avatarUrl,
  avatarBg,
  name,
  initials,
  interactive = false,
  className = "",
  style,
}: AvatarHomeFrameProps) {
  const reactUid = useId();
  const [imgFailed, setImgFailed] = useState(false);

  const safeFrameId = normalizeFrameId(frameId);
  const safeMascotId = normalizeMascotId(mascotId);
  const safeRim = normalizeFrameRim(rim);
  const requestedMood = normalizeFrameMood(mood);

  const frameMeta = safeFrameId ? AVATAR_FRAME_MAP[safeFrameId] : null;
  const isMini = size <= 46;

  // Static frames reuse cached Blob <img> URLs (max 24 entries total across the whole app).
  // Only hero/animated frames mount inline SVG DOM so .deco-twinkle/.deco-breathe can animate.
  const inlineArt = useMemo(
    () => (animated && frameMeta ? renderFrameArt(frameMeta.id, reactUid) : EMPTY_ART),
    [animated, frameMeta, reactUid],
  );
  const cachedUrls = useMemo(
    () => (!animated && frameMeta ? getFrameArtUrls(frameMeta.id, isMini) : EMPTY_ART),
    [animated, frameMeta, isMini],
  );

  const isOccupied = showMascot && occupied && Boolean(safeMascotId);
  const useCrispEmptyAvatar =
    !showMascot &&
    emptyBackdrop === "avatar" &&
    Boolean(avatarUrl) &&
    (requestedMood === "theme" || requestedMood === "warm" || requestedMood === "avatar");
  const effectiveMood = useCrispEmptyAvatar ? "avatar" : requestedMood;
  const showScene = effectiveMood === "theme" && Boolean(frameMeta);
  const showLampAndCushion = Boolean(frameMeta) && effectiveMood !== "theme" && effectiveMood !== "deep";
  const showCustomRim = Boolean(frameMeta?.customRim && shape === "circle");

  const innerScale = frameMascotScale(size) * mascotScaleMul;

  const rootStyle = {
    width: size,
    height: size,
    ...(frameMeta && shape === "squircle"
      ? {
          "--frame-accent": frameMeta.accent,
          "--frame-accent-soft": frameMeta.accentSoft,
        }
      : {}),
    ...style,
  } as CSSProperties;

  return (
    <div
      className={[
        "av-frame-root",
        shape === "squircle" ? "shape-squircle" : "shape-circle",
        isMini ? "mini" : "",
        frameMeta?.customRim ? "has-custom-rim" : "",
        useCrispEmptyAvatar ? "empty-avatar-crisp" : "",
        interactive ? "is-interactive" : "",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
      data-theme={frameMeta ? frameMeta.id : "none"}
      data-rim={safeRim}
      data-mood={effectiveMood}
      data-occupied={isOccupied ? "true" : "false"}
      data-animated={animated ? "true" : "false"}
      style={rootStyle}
      aria-hidden="true"
    >
      {showCustomRim && (animated ? inlineArt.rimBack : cachedUrls.rimBack) && (
        animated ? (
          <div className="av-deco-back" dangerouslySetInnerHTML={{ __html: inlineArt.rimBack }} />
        ) : (
          <div className="av-deco-back">
            <img src={cachedUrls.rimBack} alt="" draggable={false} decoding="async" />
          </div>
        )
      )}
      <div className="av-interior">
        {showScene && (animated ? inlineArt.sceneBg : cachedUrls.sceneBg) && (
          animated ? (
            <div className="av-scene-bg" dangerouslySetInnerHTML={{ __html: inlineArt.sceneBg }} />
          ) : (
            <div className="av-scene-bg">
              <img src={cachedUrls.sceneBg} alt="" draggable={false} decoding="async" />
            </div>
          )
        )}
        {effectiveMood === "avatar" && (
          <div
            className="av-user-photo"
            style={avatarUrl && !imgFailed && avatarBg ? { background: avatarBg } : undefined}
          >
            {avatarUrl && !imgFailed && (
              <img
                src={avatarUrl}
                alt=""
                className="av-user-photo-img"
                decoding="async"
                onError={() => setImgFailed(true)}
              />
            )}
          </div>
        )}
        {showLampAndCushion && <div className="av-lamp-glow" />}
        {effectiveMood === "monogram" && (
          <div className="av-monogram" style={{ fontSize: Math.max(9, Math.round(size * 0.28)) }}>
            {initials || getUserInitials(name)}
          </div>
        )}
        {showLampAndCushion && <div className="av-cushion" />}
        {isOccupied && (
          <div className="av-inside-actors">
            <MochiMascot
              skin={safeMascotId}
              expr={expr}
              tail
              inFrame
              animated={animated}
              lurk={lurk}
              blinking={blinking}
              scale={innerScale}
              x={size / 2}
              y={size * mascotYRatio}
              dir={dir}
              shade={shade}
              lookX={lookX}
              lookY={lookY}
            />
          </div>
        )}
        {showScene && (animated ? inlineArt.sceneFg : cachedUrls.sceneFg) && (
          animated ? (
            <div className="av-scene-fg" dangerouslySetInnerHTML={{ __html: inlineArt.sceneFg }} />
          ) : (
            <div className="av-scene-fg">
              <img src={cachedUrls.sceneFg} alt="" draggable={false} decoding="async" />
            </div>
          )
        )}
        <div className="av-inner-shadow" />
      </div>
      {!showCustomRim && <div className="av-ring" />}
      {showCustomRim && (animated ? inlineArt.rimFront : cachedUrls.rimFront) && (
        animated ? (
          <div className="av-deco-front" dangerouslySetInnerHTML={{ __html: inlineArt.rimFront }} />
        ) : (
          <div className="av-deco-front">
            <img src={cachedUrls.rimFront} alt="" draggable={false} decoding="async" />
          </div>
        )
      )}
      {showSillShadow && <div className="av-sill-shadow show" />}
      {showPaws && (
        <div
          className="av-grip-paws show"
          style={{
            "--paw-bg": (safeMascotId ? MASCOT_SKIN_MAP[safeMascotId] : MASCOT_SKIN_MAP.classic)?.paw || "#ffffff",
            "--paw-ring": (safeMascotId ? MASCOT_SKIN_MAP[safeMascotId] : MASCOT_SKIN_MAP.classic)?.ring || "#334155",
          } as CSSProperties}
        >
          <div className="av-paw" style={{ left: "36%", top: "97%" }} />
          <div className="av-paw" style={{ left: "64%", top: "97%" }} />
        </div>
      )}
    </div>
  );
});
