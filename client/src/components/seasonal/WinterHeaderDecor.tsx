import { memo } from "react";
import { useLocation } from "react-router-dom";
import { useSeasonalTheme } from "../../contexts/SeasonalThemeContext";

const FOCUS_ROUTE_PATTERNS = [
  /^\/exams\/[^/]+\/take(?:\/|$)/,
  /^\/adaptive-test(?:\/|$)/,
  /^\/arena\/(?!new$|history$)[^/]+/,
  /^\/quiz-arena\/(?!new$|history$)[^/]+/,
  /^\/code-duel\/(?!new$|dashboard$)[^/]+/,
  /^\/robot-arena\/[^/]+/,
  /^\/whiteboard\/[^/]+/,
];

function isFocusRoute(pathname: string): boolean {
  return FOCUS_ROUTE_PATTERNS.some((re) => re.test(pathname));
}

const BULB_COLORS = [
  { fill: "#ffd966", glow: "rgba(255, 217, 102, 0.72)" }, // warm gold
  { fill: "#ef5350", glow: "rgba(239, 83, 80, 0.65)" },   // cranberry red
  { fill: "#4ade80", glow: "rgba(74, 222, 128, 0.6)" },   // pine green
  { fill: "#7dd3fc", glow: "rgba(125, 211, 252, 0.68)" }, // frost blue
];

const HEADER_BULBS = Array.from({ length: 16 }, (_, i) => {
  const x = (i + 0.5) * (1200 / 16);
  // Match 4 gentle catenary dips across 1200px width
  const t = ((x % 300) / 300) * Math.PI;
  const y = 3.5 + Math.sin(t) * 10.5;
  const c = BULB_COLORS[i % BULB_COLORS.length];
  return { x, y, ...c, delay: (i * 0.27) % 2.4 };
});

/**
 * Full-width Christmas header decoration mounted inside Topbar:
 * - Curved evergreen wire with twinkling warm-gold, cranberry, pine, and frost bulbs
 * - Repeating watercolor snow-and-icicle fringe hanging gracefully under the header border
 * - Holly sprig & bell ribbon edge accents
 * Strictly pointer-events-none and auto-hidden on exam/arena focus routes.
 */
export const WinterHeaderDecor = memo(function WinterHeaderDecor() {
  const { showHeaderDecor, intensity } = useSeasonalTheme();
  const location = useLocation();

  if (!showHeaderDecor || isFocusRoute(location.pathname)) return null;

  const isFull = intensity === "full";

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-10 overflow-visible select-none"
    >
      {/* Subtle frost shimmer wash across header surface */}
      <div className="absolute inset-0 bg-gradient-to-r from-sky-100/45 via-transparent to-rose-100/35 dark:from-sky-900/20 dark:via-transparent dark:to-emerald-900/15" />

      {/* Curved fairy-light string along the top edge */}
      <svg
        viewBox="0 0 1200 22"
        preserveAspectRatio="none"
        className="absolute inset-x-0 top-0 h-[20px] w-full overflow-visible"
      >
        <path
          d="M0,3 Q150,24 300,3 Q450,24 600,3 Q750,24 900,3 Q1050,24 1200,3"
          fill="none"
          stroke="rgba(34, 84, 61, 0.52)"
          strokeWidth="1.35"
          className="dark:stroke-emerald-300/45"
        />
        {HEADER_BULBS.map((b, idx) => (
          <g key={idx}>
            {/* tiny bulb socket */}
            <rect
              x={b.x - 1.6}
              y={b.y - 1.5}
              width="3.2"
              height="3"
              rx="0.8"
              fill="#334155"
              opacity="0.7"
            />
            {/* soft glow halo */}
            <circle
              cx={b.x}
              cy={b.y + 3.2}
              r={isFull ? "5.2" : "3.8"}
              fill={b.glow}
              className="winter-bulb"
              style={{ animationDelay: `${b.delay.toFixed(2)}s` }}
            />
            {/* bulb core */}
            <circle
              cx={b.x}
              cy={b.y + 3.2}
              r={isFull ? "2.4" : "1.9"}
              fill={b.fill}
              className="winter-bulb"
              style={{ animationDelay: `${b.delay.toFixed(2)}s` }}
            />
          </g>
        ))}
      </svg>

      {/* Repeating fluffy snow & translucent icicles hanging below the header border */}
      {isFull && (
        <div
          className="absolute inset-x-0 -bottom-[11px] h-[14px] w-full opacity-90"
          style={{
            backgroundImage: "url('/winter/sprites/icicle-snow-trim.webp')",
            backgroundRepeat: "repeat-x",
            backgroundSize: "auto 14px",
            backgroundPosition: "top center",
          }}
        />
      )}

      {/* Subtle watercolor holly & bell accents at far edges (desktop only, never over buttons) */}
      <img
        src="/winter/sprites/holly-sprig.webp"
        alt=""
        loading="lazy"
        decoding="async"
        className="absolute -bottom-2.5 left-1.5 hidden h-5 w-auto -rotate-12 object-contain opacity-90 drop-shadow-sm md:block"
      />
      {isFull && (
        <img
          src="/winter/sprites/bell-ribbon.webp"
          alt=""
          loading="lazy"
          decoding="async"
          className="winter-sway absolute -bottom-3 right-1 hidden h-6 w-auto object-contain opacity-90 drop-shadow-sm xl:block"
        />
      )}
    </div>
  );
});
