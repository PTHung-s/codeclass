import { memo, useMemo, type CSSProperties } from "react";
import { normalizeMascotId, type MochiExpr } from "../../lib/mascot/catalog";
import { skinAccessories } from "../../lib/mascot/skinArt";

export interface MochiMascotProps {
  skin?: string | null;
  expr?: MochiExpr;
  tail?: boolean;
  inFrame?: boolean;
  lurk?: boolean;
  blinking?: boolean;
  /** Enable CSS idle/pose keyframe animations. Defaults to false for high-FPS lists/grids. */
  animated?: boolean;
  /** When true, wraps the 0x0 anchor inside a centered `size x size` inline-block slot. */
  inline?: boolean;
  /** Visual bounding box size (px) when `inline` is true (default 48). */
  size?: number;
  /** Explicit scale multiplier (overrides auto-scale from `size`). */
  scale?: number;
  /** Anchor coordinates when `inline` is false. */
  x?: number;
  y?: number;
  dir?: 1 | -1;
  sx?: number;
  sy?: number;
  rot?: number;
  shade?: number;
  /** Optional explicit eye offset (px). Omit to inherit `--gaze-x`/`--gaze-y` from a host without re-renders. */
  lookX?: number;
  lookY?: number;
  ground?: boolean;
  className?: string;
  style?: CSSProperties;
}

const HEART_EYE_SVG = (
  <svg className="mochi-eye-svg e-heart" viewBox="0 0 12 12">
    <path d="M6 10.6S1 7.4 1 3.9C1 2.2 2.3 1 3.8 1c1 0 1.8.5 2.2 1.3C6.4 1.5 7.2 1 8.2 1 9.7 1 11 2.2 11 3.9 11 7.4 6 10.6 6 10.6z" fill="#f43f5e" />
  </svg>
);
const STAR_EYE_SVG = (
  <svg className="mochi-eye-svg e-star" viewBox="0 0 12 12">
    <polygon points="6,0.5 7.6,4.2 11.5,4.6 8.5,7.2 9.4,11.1 6,9 2.6,11.1 3.5,7.2 0.5,4.6 4.4,4.2" fill="#f59e0b" />
  </svg>
);
const SPIRAL_EYE_SVG = (
  <svg className="mochi-eye-svg e-spiral" viewBox="0 0 12 12">
    <path d="M6 6c0-.8.8-1.2 1.4-.8.9.6.8 2-.1 2.7-1.3 1-3.1.5-3.8-.9-.9-1.7-.1-3.9 1.6-4.7 2.2-1 4.8.1 5.6 2.4" fill="none" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" />
  </svg>
);

const HAND_EXPRS = new Set<MochiExpr>([
  "wave", "highfive", "excited", "dangling", "climb", "hang", "push", "coding", "gift", "dance", "eat",
]);

export const MochiMascot = memo(function MochiMascot({
  skin = "classic",
  expr = "idle",
  tail = true,
  inFrame = false,
  lurk = false,
  blinking = false,
  animated = false,
  inline = false,
  size = 48,
  scale,
  x = 0,
  y = 0,
  dir = 1,
  sx = 1,
  sy = 1,
  rot = 0,
  shade = 1,
  lookX,
  lookY,
  ground = false,
  className = "",
  style,
}: MochiMascotProps) {
  const skinId = normalizeMascotId(skin) || "classic";
  const acc = useMemo(() => skinAccessories(skinId), [skinId]);
  const computedScale = scale ?? (inline ? size / 76 : 1);
  const isShaded = shade !== 1;

  const mochiStyle = {
    "--s": computedScale.toFixed(3),
    ...(dir !== 1 ? { "--dir": dir } : {}),
    ...(sx !== 1 ? { "--sx": sx.toFixed(3) } : {}),
    ...(sy !== 1 ? { "--sy": sy.toFixed(3) } : {}),
    ...(rot !== 0 ? { "--rot": `${rot.toFixed(1)}deg` } : {}),
    ...(isShaded ? { "--shade": shade.toFixed(3) } : {}),
    ...(lookX !== undefined ? { "--look-x": `${lookX.toFixed(2)}px` } : {}),
    ...(lookY !== undefined ? { "--look-y": `${lookY.toFixed(2)}px` } : {}),
  } as CSSProperties;

  const actorX = inline ? size / 2 : x;
  const actorY = inline ? size * 0.94 : y;

  const eyeSvg =
    expr === "love" ? HEART_EYE_SVG :
    expr === "excited" ? STAR_EYE_SVG :
    expr === "dizzy" ? SPIRAL_EYE_SVG :
    null;

  const showCatMouth = (skinId === "neko" && (expr === "idle" || expr === "sit")) || expr === "love";
  const showWavyMouth = expr === "dizzy" || expr === "thinking" || expr === "hang" || expr === "tired";
  const showHands = HAND_EXPRS.has(expr);
  const showTail = tail && skinId !== "ghost";

  const actorNode = (
    <div
      className={`mw-actor no-drag${ground ? " has-ground" : ""}${!inline && className ? ` ${className}` : ""}`}
      style={{
        transform: `translate3d(${actorX.toFixed(1)}px, ${actorY.toFixed(1)}px, 0)`,
        ...(ground ? { "--s": computedScale.toFixed(3) } : {}),
        ...(!inline ? style : undefined),
      } as CSSProperties}
      aria-hidden="true"
    >
      {ground && <div className="mochi-ground" />}
      <div
        className={`mochi${blinking ? " is-blinking" : ""}`}
        data-skin={skinId}
        data-expr={expr}
        data-tail={showTail ? "true" : "false"}
        data-in-frame={inFrame ? "true" : "false"}
        data-animated={animated ? "true" : "false"}
        {...(lurk ? { "data-lurk": "true" } : {})}
        {...(isShaded ? { "data-shaded": "true" } : {})}
        style={mochiStyle}
      >
        <div className="mochi-shade-wrap">
          {expr === "fly" && (
            <div className="mochi-prop mochi-prop-umbrella">
              <svg viewBox="0 0 52 52" style={{ width: 52, height: 52, overflow: "visible" }}>
                <path d="M 6 24 A 20 18 0 0 1 46 24 Q 39 20 33 24 Q 26 20 19 24 Q 13 20 6 24 Z" fill="#38bdf8" stroke="#0369a1" strokeWidth="1.6" />
                <path d="M 16 23 Q 26 8 36 23" fill="#bae6fd" opacity="0.55" />
                <line x1="26" y1="22" x2="26" y2="48" stroke="#475569" strokeWidth="2" strokeLinecap="round" />
              </svg>
            </div>
          )}
          {showTail && <div className="mochi-tail"><div /></div>}
          <div className="mochi-body-wrap">
            {acc.back && <div className="mochi-acc-back" dangerouslySetInnerHTML={{ __html: acc.back }} />}
            <div className="mochi-body" />
            {acc.extra && <div className="mochi-visor" />}
            <div className="mochi-face">
              <div className="mochi-eye left">{eyeSvg}</div>
              <div className="mochi-eye right">{eyeSvg}</div>
              <div className="mochi-blush left" />
              <div className="mochi-blush right" />
              <div className="mochi-mouth" />
              {showCatMouth && (
                <svg className="mochi-mouth-svg m-cat" viewBox="0 0 16 9">
                  <path d="M3 4 Q5.5 7.5 8 4 Q10.5 7.5 13 4" fill="none" stroke="var(--mouth-color)" strokeWidth="1.8" strokeLinecap="round" />
                </svg>
              )}
              {showWavyMouth && (
                <svg className="mochi-mouth-svg m-wavy" viewBox="0 0 16 9">
                  <path d="M3 5 Q5.5 2.5 8 5 T13 5" fill="none" stroke="var(--mouth-color)" strokeWidth="1.8" strokeLinecap="round" />
                </svg>
              )}
              {expr === "sleep" && <div className="mochi-snot" />}
            </div>
            {acc.front && <div className="mochi-acc-front" dangerouslySetInnerHTML={{ __html: acc.front }} />}
            <img
              src="/winter/sprites/santa-hat.webp"
              alt=""
              aria-hidden="true"
              className="mochi-santa-hat"
            />
          </div>
          {showHands && (
            <>
              <div className="mochi-hand left" />
              <div className="mochi-hand right" />
            </>
          )}
          {expr === "coding" && (
            <div className="mochi-prop mochi-prop-laptop">
              <svg viewBox="0 0 36 15" style={{ width: 36, height: 15 }}>
                <rect x="4" y="0" width="28" height="11" rx="2" fill="#334155" stroke="#0f172a" strokeWidth="1" />
                <rect x="6" y="2" width="24" height="7" rx="1" fill="#0f172a" />
                <line x1="8" y1="4.5" x2="16" y2="4.5" stroke="#38bdf8" strokeWidth="1" />
                <line x1="8" y1="7" x2="22" y2="7" stroke="#4ade80" strokeWidth="1" />
                <polygon points="0,11 36,11 33,14.5 3,14.5" fill="#94a3b8" />
              </svg>
            </div>
          )}
          {expr === "gift" && (
            <div className="mochi-prop mochi-prop-star">
              <svg viewBox="0 0 18 18" style={{ width: 18, height: 18 }}>
                <polygon points="9,1 11.4,6.4 17.2,7 12.8,10.9 14.1,16.6 9,13.6 3.9,16.6 5.2,10.9 0.8,7 6.6,6.4" fill="#facc15" stroke="#ca8a04" strokeWidth="1.2" />
              </svg>
            </div>
          )}
        </div>
        {lurk && (
          <div className="mochi-lurk-eyes">
            <div className="mochi-lurk-eye left" />
            <div className="mochi-lurk-eye right" />
          </div>
        )}
      </div>
    </div>
  );

  if (!inline) return actorNode;

  return (
    <span
      className={`mochi-inline-slot${className ? ` ${className}` : ""}`}
      style={{ width: size, height: size, ...style }}
      aria-hidden="true"
    >
      {actorNode}
    </span>
  );
});
