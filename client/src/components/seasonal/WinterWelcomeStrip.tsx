import { memo, useMemo, useState } from "react";
import { Snowflake, Sparkles, X } from "lucide-react";
import { useSeasonalTheme } from "../../contexts/SeasonalThemeContext";
import { cn } from "../../lib/utils";

const DISMISS_KEY = "codeclass.winterBannerDismissed";

function getHolidayCountdownText(): string {
  const now = new Date();
  // Shift to Vietnam UTC+7
  const vnNow = new Date(now.getTime() + 7 * 3600 * 1000);
  const year = vnNow.getUTCFullYear();
  const month = vnNow.getUTCMonth() + 1;
  const day = vnNow.getUTCDate();

  if (month === 12 && (day === 24 || day === 25)) {
    return "Chúc mừng Giáng Sinh 25/12!";
  }
  if (month === 12 && day > 25) {
    const daysToNy = Math.max(1, 32 - day);
    return `Chào đón năm mới ${year + 1} · Còn ${daysToNy} ngày`;
  }
  if (month === 1 && day <= 7) {
    return `Chúc mừng năm mới ${year}!`;
  }

  const target = Date.UTC(year, 11, 25);
  const todayUtc = Date.UTC(year, month - 1, day);
  const diffDays = Math.ceil((target - todayUtc) / (24 * 60 * 60 * 1000));
  if (diffDays > 0 && diffDays <= 45) {
    return `Còn ${diffDays} ngày đến Giáng Sinh 25/12`;
  }
  return "Mùa đông ấm áp · Luyện code đều mỗi ngày";
}

export const WinterWelcomeStrip = memo(function WinterWelcomeStrip({ variant = "student" }: { variant?: "student" | "teacher" }) {
  const { isWinter, showDecorations, showSnow, bannerGreeting, setUserPref } = useSeasonalTheme();
  const [dismissed, setDismissed] = useState(() => {
    try {
      return sessionStorage.getItem(DISMISS_KEY) === "1";
    } catch {
      return false;
    }
  });

  const countdown = useMemo(() => getHolidayCountdownText(), []);

  if (!isWinter || !showDecorations || dismissed) return null;

  const handleDismiss = () => {
    setDismissed(true);
    try {
      sessionStorage.setItem(DISMISS_KEY, "1");
    } catch {
      // ignore
    }
  };

  return (
    <div
      className={cn(
        "relative overflow-hidden rounded-2xl border border-primary/20 shadow-sm",
        "bg-gradient-to-r from-[#eaf4fb] via-[#f7fbff] to-[#fdf3ea]",
        "dark:from-[#122033] dark:via-[#142538] dark:to-[#1d222e]",
      )}
    >
      {/* Draped top garland */}
      <img
        src="/winter/sprites/winter-garland.webp"
        alt=""
        aria-hidden="true"
        loading="lazy"
        decoding="async"
        className="pointer-events-none absolute inset-x-0 -top-1 z-10 mx-auto h-11 w-[96%] max-w-[780px] select-none object-contain object-top opacity-95 sm:h-14"
      />

      {/* Subtle sparkling dots */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_22%_30%,rgba(255,215,120,0.22),transparent_32%),radial-gradient(circle_at_78%_28%,rgba(148,210,255,0.2),transparent_36%)]"
      />

      {/* Fluffy snow & icicle trim under the top edge */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-3 opacity-80"
        style={{
          backgroundImage: "url('/winter/sprites/icicle-snow-trim.webp')",
          backgroundRepeat: "repeat-x",
          backgroundSize: "auto 12px",
          backgroundPosition: "top center",
        }}
      />

      <div className="relative z-20 flex items-center justify-between gap-3 px-4 pb-3 pt-9 sm:px-5 sm:pb-3.5 sm:pt-11">
        {/* Left storybook vignette */}
        <div className="flex shrink-0 items-end gap-0.5 sm:gap-1" aria-hidden="true">
          <img
            src="/winter/sprites/christmas-tree.webp"
            alt=""
            loading="lazy"
            decoding="async"
            className="h-14 w-auto select-none object-contain drop-shadow-sm sm:h-[74px]"
          />
          <img
            src="/winter/sprites/gingerbread-house.webp"
            alt=""
            loading="lazy"
            decoding="async"
            className="hidden h-12 w-auto select-none object-contain drop-shadow-sm lg:block"
          />
          <img
            src="/winter/sprites/gift-pile.webp"
            alt=""
            loading="lazy"
            decoding="async"
            className="hidden h-9 w-auto select-none object-contain drop-shadow-sm sm:block sm:h-11"
          />
        </div>

        {/* Center copy */}
        <div className="min-w-0 flex-1 space-y-1 text-center sm:text-left">
          <div className="flex flex-wrap items-center justify-center gap-1.5 sm:justify-start">
            <span className="inline-flex items-center gap-1 rounded-full border border-rose-500/30 bg-rose-500/10 px-2.5 py-0.5 text-[11px] font-semibold leading-normal text-rose-700 dark:border-rose-400/35 dark:bg-rose-500/20 dark:text-rose-200">
              <Sparkles className="size-3 shrink-0" />
              {countdown}
            </span>
          </div>
          <h2 className="truncate text-sm font-bold tracking-tight text-foreground sm:text-base">
            {bannerGreeting}
          </h2>
          <p className="line-clamp-1 text-[11px] leading-normal text-muted-foreground sm:text-xs">
            {variant === "teacher"
              ? "Chúc thầy/cô một mùa lễ thật ấm áp — bảng theo dõi học sinh và lộ trình vẫn luôn sẵn sàng."
              : "Giữ chuỗi học mùa đông thật ấm — hoàn thành nhiệm vụ hôm nay cùng bé Mochi đội mũ Noel nhé!"}
          </p>
        </div>

        {/* Right cozy vignette (md+) */}
        <div className="hidden shrink-0 items-end gap-1 md:flex" aria-hidden="true">
          <img
            src="/winter/sprites/stocking-fireplace.webp"
            alt=""
            loading="lazy"
            decoding="async"
            className="hidden h-10 w-auto -rotate-6 self-start select-none object-contain drop-shadow-sm lg:block"
          />
          <img
            src="/winter/sprites/reindeer-cute.webp"
            alt=""
            loading="lazy"
            decoding="async"
            className="hidden h-14 w-auto select-none object-contain drop-shadow-sm xl:block"
          />
          <img
            src="/winter/sprites/cozy-cocoa-lantern.webp"
            alt=""
            loading="lazy"
            decoding="async"
            className="h-12 w-auto select-none object-contain drop-shadow-sm"
          />
          <img
            src="/winter/sprites/snowman-mochi.webp"
            alt=""
            loading="lazy"
            decoding="async"
            className="h-16 w-auto select-none object-contain drop-shadow-sm"
          />
        </div>

        {/* Quick controls */}
        <div className="flex shrink-0 flex-col items-end gap-1 self-start">
          <button
            type="button"
            onClick={handleDismiss}
            aria-label="Ẩn banner Giáng sinh"
            title="Ẩn tạm banner này"
            className="inline-flex size-6 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-black/5 hover:text-foreground dark:hover:bg-white/10"
          >
            <X className="size-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setUserPref(showSnow ? "minimal" : "auto")}
            title={showSnow ? "Tạm tắt tuyết rơi" : "Bật lại tuyết rơi"}
            className="inline-flex items-center gap-1 rounded-full border border-border/70 bg-background/80 px-2 py-0.5 text-[10px] font-medium leading-normal text-muted-foreground backdrop-blur-sm transition-colors hover:text-foreground"
          >
            <Snowflake className="size-3" />
            <span className="hidden sm:inline">{showSnow ? "Tắt tuyết" : "Bật tuyết"}</span>
          </button>
        </div>
      </div>
    </div>
  );
});
