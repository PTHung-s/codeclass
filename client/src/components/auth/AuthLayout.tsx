import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { useSeasonalTheme } from "../../contexts/SeasonalThemeContext";
import { WinterSnowOverlay } from "../seasonal/WinterSnowOverlay";

export function AuthLayout({ children }: { children: ReactNode }) {
  const { isWinter, showDecorations } = useSeasonalTheme();

  if (!isWinter || !showDecorations) {
    return (
      <main className="flex min-h-[100dvh] items-center justify-center bg-background p-6 text-foreground lg:p-8">
        <div className="w-full max-w-sm">{children}</div>
      </main>
    );
  }

  return (
    <main className="relative flex min-h-[100dvh] items-center justify-center overflow-hidden bg-slate-900 p-4 text-foreground sm:p-6 lg:p-8">
      {/* Storybook painted winter twilight backdrop */}
      <img
        src="/winter/winter-backdrop.webp"
        alt=""
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 h-full w-full select-none object-cover object-center"
      />
      {/* Gentle adaptive scrim keeps the form ultra-readable */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-b from-slate-950/30 via-slate-900/18 to-slate-950/42 dark:from-slate-950/55 dark:via-slate-950/40 dark:to-slate-950/65"
      />
      <WinterSnowOverlay forceActive />

      <div className="relative z-10 flex w-full max-w-[940px] items-end justify-center gap-6">
        {/* Left flanking Christmas tree (desktop only) */}
        <div className="pointer-events-none hidden flex-col items-center lg:flex">
          <img
            src="/winter/sprites/christmas-tree.webp"
            alt=""
            aria-hidden="true"
            className="h-56 w-auto select-none object-contain drop-shadow-[0_14px_26px_rgba(15,23,42,0.45)]"
          />
          <img
            src="/winter/sprites/gift-pile.webp"
            alt=""
            aria-hidden="true"
            className="-mt-8 ml-14 h-20 w-auto select-none object-contain drop-shadow-[0_8px_16px_rgba(15,23,42,0.4)]"
          />
        </div>

        {/* Frosted snow-glass auth card */}
        <div className="relative w-full max-w-sm rounded-2xl border border-white/75 bg-card/95 p-6 shadow-[0_24px_60px_-16px_rgba(15,23,42,0.5)] backdrop-blur-md dark:border-white/15 dark:bg-card/90 sm:p-7">
          {/* Decorative corner holly sprig */}
          <img
            src="/winter/sprites/holly-sprig.webp"
            alt=""
            aria-hidden="true"
            className="pointer-events-none absolute -right-4 -top-4 h-12 w-12 select-none object-contain drop-shadow-sm"
          />
          {children}
        </div>

        {/* Right flanking snowman & cozy cocoa (desktop only) */}
        <div className="pointer-events-none hidden flex-col items-center lg:flex">
          <img
            src="/winter/sprites/snowman-mochi.webp"
            alt=""
            aria-hidden="true"
            className="h-44 w-auto select-none object-contain drop-shadow-[0_14px_26px_rgba(15,23,42,0.45)]"
          />
          <img
            src="/winter/sprites/cozy-cocoa-lantern.webp"
            alt=""
            aria-hidden="true"
            className="-mt-6 -ml-14 h-20 w-auto select-none object-contain drop-shadow-[0_8px_16px_rgba(15,23,42,0.4)]"
          />
        </div>
      </div>
    </main>
  );
}

export function AuthBrand() {
  const { isWinter, showDecorations } = useSeasonalTheme();
  return (
    <Link to="/login" className="mb-8 flex w-fit items-center gap-2.5 text-2xl font-bold tracking-tight text-foreground">
      <span className="relative inline-flex shrink-0">
        <img src="/codeclass-mark-round.png?v=round-1" alt="" className="h-9 w-9" />
        {isWinter && showDecorations && (
          <img
            src="/winter/sprites/santa-hat.webp"
            alt=""
            aria-hidden="true"
            className="pointer-events-none absolute left-[7px] -top-[11px] h-[23px] w-[33px] rotate-[8deg] select-none object-contain drop-shadow-sm"
          />
        )}
      </span>
      <span>CodeClass</span>
    </Link>
  );
}
