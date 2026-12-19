/**
 * Reusable Storybook Timber & Parchment modal primitives for Project Studio (`Thu Hoạch Nắng Mai`).
 * - Matches the cozy hand-painted 2D farm aesthetic (carved wood headers, cream/walnut parchment,
 *   beveled tactile brass/emerald/sky buttons, and illustrated empty states).
 * - Automatically adapts across Light, Warm, and Dark modes via `.sb-scope` CSS variables.
 */

import type { ReactNode } from "react";
import { Coins, X } from "lucide-react";
import { cn } from "../../lib/utils";

export const DECOR_SPRITE_MAP: Record<string, string> = {
  "lantern-row": "/projects/sunlit-harvest/world/decor-lantern.webp",
  "flower-beds": "/projects/sunlit-harvest/world/decor-flowerbed.webp",
  "torii-arch": "/projects/sunlit-harvest/world/decor-torii.webp",
  windmill: "/projects/sunlit-harvest/world/decor-windmill.webp",
  greenhouse: "/projects/sunlit-harvest/world/decor-greenhouse.webp",
  "star-fountain": "/projects/sunlit-harvest/world/decor-fountain.webp",
};

const AWNING_CLASS = {
  market: "sb-awning-market",
  village: "sb-awning-village",
  barn: "sb-awning-barn",
  none: "",
} as const;

export function StorybookModal({
  awning = "none",
  spriteSrc,
  icon,
  title,
  subtitle,
  headerRight,
  closeLabel = "Đóng",
  maxWidthClass = "max-w-2xl",
  maxHeightClass = "max-h-[88vh]",
  modalProps,
  onClose,
  zIndexClass = "z-[60]",
  children,
}: {
  awning?: "market" | "village" | "barn" | "none";
  spriteSrc?: string;
  icon?: ReactNode;
  title: string;
  subtitle?: string;
  headerRight?: ReactNode;
  closeLabel?: string;
  maxWidthClass?: string;
  maxHeightClass?: string;
  modalProps?: Record<string, string | boolean>;
  onClose: () => void;
  zIndexClass?: string;
  children: ReactNode;
}) {
  return (
    <div
      className={cn("fixed inset-0 flex items-center justify-center bg-[#180f07]/60 p-3 backdrop-blur-sm", zIndexClass)}
      onClick={onClose}
    >
      <div
        {...modalProps}
        onClick={(e) => e.stopPropagation()}
        className={cn(
          "sb-scope sb-frame sb-modal-enter flex w-full flex-col overflow-hidden rounded-[26px]",
          maxWidthClass,
          maxHeightClass,
        )}
      >
        {awning !== "none" && <div aria-hidden="true" className={cn("shrink-0", AWNING_CLASS[awning])} />}

        <div className="sb-header flex shrink-0 items-center justify-between gap-3 px-4 py-3 sm:px-5">
          <div className="flex min-w-0 items-center gap-3">
            {spriteSrc ? (
              <div className="grid size-11 shrink-0 place-items-center overflow-hidden rounded-2xl border-2 border-[#3a2110] bg-gradient-to-b from-[#fff5dc] to-[#ead19e] p-1 shadow-[inset_0_1px_0_rgba(255,255,255,0.7),0_2px_0_#3a2110]">
                <img src={spriteSrc} alt="" draggable={false} className="size-full object-contain drop-shadow-sm" />
              </div>
            ) : icon ? (
              <div className="grid size-10 shrink-0 place-items-center rounded-2xl border-2 border-[#3a2110] bg-gradient-to-b from-[#f5d08a] to-[#d99e42] text-[#3a2110] shadow-[0_2px_0_#3a2110]">
                {icon}
              </div>
            ) : null}
            <div className="min-w-0">
              <h2 className="truncate text-base font-black tracking-tight text-[#fff8e7] drop-shadow-[0_1px_0_#3a2110] sm:text-lg">
                {title}
              </h2>
              {subtitle && (
                <p className="truncate text-[11px] font-semibold text-[#f3dfb8]">{subtitle}</p>
              )}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {headerRight}
            <button
              type="button"
              aria-label={closeLabel}
              onClick={onClose}
              className="grid size-8 place-items-center rounded-xl border-2 border-[#3a2110] bg-gradient-to-b from-[#b25840] to-[#873626] text-[#fff6e5] shadow-[0_2px_0_#3a2110] transition-transform hover:brightness-105 active:translate-y-[1px]"
            >
              <X className="size-4 stroke-[2.6]" />
            </button>
          </div>
        </div>

        {children}
      </div>
    </div>
  );
}

export function StorybookCoinBadge({ coins, className }: { coins: number; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border-2 border-[#3a2110] bg-gradient-to-b from-[#ffe28a] to-[#e9a52b] px-3 py-1 text-xs font-black tabular-nums text-[#3a2110] shadow-[0_2px_0_#3a2110,inset_0_1px_0_rgba(255,255,255,0.65)]",
        className,
      )}
    >
      <Coins className="size-3.5 stroke-[2.5]" aria-hidden="true" />
      <span>{coins} Xu</span>
    </span>
  );
}

export function StorybookEmptyState({
  spriteSrc,
  title,
  subtitle,
  action,
}: {
  spriteSrc: string;
  title: string;
  subtitle?: string;
  action?: ReactNode;
}) {
  return (
    <div className="sb-well flex flex-col items-center justify-center gap-2 rounded-2xl px-6 py-8 text-center">
      <div className="grid size-20 place-items-center rounded-2xl border-2 border-[var(--sb-border)] bg-[var(--sb-card)] p-2 shadow-sm">
        <img src={spriteSrc} alt="" draggable={false} className="size-full object-contain opacity-95 drop-shadow-sm" />
      </div>
      <p className="text-sm font-black text-[var(--sb-ink)]">{title}</p>
      {subtitle && <p className="max-w-sm text-[11.5px] font-medium leading-relaxed text-[var(--sb-muted)]">{subtitle}</p>}
      {action && <div className="pt-1">{action}</div>}
    </div>
  );
}
