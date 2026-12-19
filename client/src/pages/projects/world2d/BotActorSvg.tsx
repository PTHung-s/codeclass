/**
 * Crisp 2D hand-drawn storybook clockwork sprout-bot fallback displayed on the
 * 2D Free Island farm when the user owns 0 Gacha Mochi mascots.
 * Uses warm dark-brown ink outlines (`#3b2314`) matching the 2D valley art pack.
 */

import { memo } from "react";

export type BotMood = "sleeping" | "idle" | "working" | "happy" | "warn";

export const BotActorSvg = memo(function BotActorSvg({
  size = 54,
  mood = "idle",
  facing = 1,
}: {
  size?: number;
  mood?: BotMood;
  facing?: 1 | -1;
}) {
  const eyeColor = mood === "warn" ? "#fb7185" : mood === "happy" ? "#4ade80" : "#38bdf8";
  const ink = "#3b2314";
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      aria-hidden="true"
      className="pointer-events-none select-none drop-shadow-[0_3px_4px_rgba(45,28,16,0.35)]"
      style={{ transform: facing === -1 ? "scaleX(-1)" : undefined }}
    >
      {/* Spinning leaf propeller */}
      <g className={mood === "working" ? "origin-[32px_12px] animate-pulse" : undefined}>
        <ellipse cx="23" cy="11" rx="8" ry="3.2" fill="#65c466" stroke={ink} strokeWidth="2" />
        <ellipse cx="41" cy="11" rx="8" ry="3.2" fill="#9be284" stroke={ink} strokeWidth="2" />
        <rect x="30" y="10" width="4" height="8" rx="1.5" fill="#d97706" stroke={ink} strokeWidth="1.8" />
        <circle cx="32" cy="11" r="2.8" fill="#fbbf24" stroke={ink} strokeWidth="1.6" />
      </g>

      {/* Rounded brass-trimmed teal chassis */}
      <rect x="13" y="17" width="38" height="31" rx="13" fill="#2ea8d8" stroke={ink} strokeWidth="2.6" />
      <path d="M 19 21 Q 32 18 45 21" stroke="#bae6fd" strokeWidth="2.6" strokeLinecap="round" fill="none" opacity="0.75" />
      {/* Brass side ear bolts */}
      <rect x="8.5" y="28" width="6" height="10" rx="3" fill="#f59e0b" stroke={ink} strokeWidth="2.1" />
      <rect x="49.5" y="28" width="6" height="10" rx="3" fill="#f59e0b" stroke={ink} strokeWidth="2.1" />

      {/* Dark LED visor */}
      <rect x="19" y="24" width="26" height="15" rx="6.5" fill="#1e2430" stroke={ink} strokeWidth="2" />

      {/* Expressive LED eyes */}
      {mood === "sleeping" ? (
        <g stroke="#94a3b8" strokeWidth="2.4" strokeLinecap="round" fill="none">
          <path d="M 24 31.5 Q 27 34 30 31.5" />
          <path d="M 34 31.5 Q 37 34 40 31.5" />
        </g>
      ) : mood === "happy" ? (
        <g stroke={eyeColor} strokeWidth="2.6" strokeLinecap="round" fill="none">
          <path d="M 24 32.5 Q 27 28 30 32.5" />
          <path d="M 34 32.5 Q 37 28 40 32.5" />
        </g>
      ) : (
        <g>
          <circle cx="27.5" cy="31.5" r={mood === "working" ? 3.2 : 2.8} fill={eyeColor} />
          <circle cx="37.5" cy="31.5" r={mood === "working" ? 3.2 : 2.8} fill={eyeColor} />
          <circle cx="28.6" cy="30.3" r="1" fill="#ffffff" />
          <circle cx="38.6" cy="30.3" r="1" fill="#ffffff" />
        </g>
      )}

      {/* Brass belly belt & glowing core */}
      <rect x="18" y="42" width="28" height="4.5" rx="2" fill="#f59e0b" stroke={ink} strokeWidth="1.6" />
      <circle cx="32" cy="44.2" r="2" fill={mood === "sleeping" ? "#64748b" : "#fef08a"} />

      {/* Hover thruster flame & little wheel feet */}
      <rect x="20" y="48" width="8" height="6" rx="3" fill="#475569" stroke={ink} strokeWidth="2" />
      <rect x="36" y="48" width="8" height="6" rx="3" fill="#475569" stroke={ink} strokeWidth="2" />
      {mood === "working" && (
        <ellipse cx="32" cy="54" rx="5.5" ry="2.6" fill="#38bdf8" opacity="0.65" />
      )}
    </svg>
  );
});
