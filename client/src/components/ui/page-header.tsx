import type { ReactNode } from "react";
import { ArrowLeft } from "lucide-react";
import { TopbarActions, TopbarMeta, useTopbarSlot } from "../../contexts/TopbarSlotContext";
import { useSeasonalTheme } from "../../contexts/SeasonalThemeContext";
import { cn } from "../../lib/utils";

interface PageHeaderProps {
  title: ReactNode;
  description?: ReactNode;
  eyebrow?: ReactNode;
  meta?: ReactNode;
  actions?: ReactNode;
  onBack?: () => void;
  backLabel?: string;
  /** Force rendering the full heading inline instead of integrating into the global Topbar. */
  inline?: boolean;
  className?: string;
}

/**
 * Compact page header integrated with the global Topbar.
 * Inside Layout, the Topbar already shows the route title/breadcrumb, so actions
 * and optional metadata are portaled straight into the Topbar and the redundant
 * duplicate heading is omitted to save vertical space. On narrow screens (or
 * standalone routes outside Layout), actions fall back cleanly inline.
 */
export function PageHeader({
  title,
  description,
  eyebrow,
  meta,
  actions,
  onBack,
  backLabel = "Quay lại",
  inline = false,
  className,
}: PageHeaderProps) {
  const slot = useTopbarSlot();
  const { isWinter, showDecorations } = useSeasonalTheme();
  const integrated = Boolean(slot && !inline && !onBack);

  if (integrated) {
    const showInlineActions = Boolean(actions && !slot!.canPortalActions);
    const showInlineMeta = Boolean(meta && !slot!.canPortalMeta);
    const hasInlineBody = Boolean(description || showInlineActions || showInlineMeta);

    return (
      <>
        {meta ? <TopbarMeta>{meta}</TopbarMeta> : null}
        {actions && slot!.canPortalActions ? <TopbarActions>{actions}</TopbarActions> : null}
        {hasInlineBody ? (
          <div className={cn("flex flex-wrap items-center justify-between gap-2", className)}>
            <div className="min-w-0 space-y-0.5">
              {showInlineMeta ? (
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
                  {meta}
                </div>
              ) : null}
              {description ? (
                <p className="text-xs leading-relaxed text-muted-foreground">{description}</p>
              ) : null}
            </div>
            {showInlineActions ? (
              <div className="flex shrink-0 flex-wrap items-center gap-1.5">{actions}</div>
            ) : null}
          </div>
        ) : null}
      </>
    );
  }

  return (
    <div className={cn("flex flex-wrap items-start justify-between gap-3", className)}>
      <div className="min-w-0">
        {onBack ? (
          <button
            onClick={onBack}
            className="mb-1.5 inline-flex items-center gap-1 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
          >
            <ArrowLeft className="size-4" />
            {backLabel}
          </button>
        ) : null}
        {eyebrow ? (
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            {eyebrow}
          </p>
        ) : null}
        <h1 className="flex items-center gap-1.5 text-xl font-semibold tracking-tight text-foreground">
          {isWinter && showDecorations && (
            <img
              src="/winter/sprites/wreath-holly.webp"
              alt=""
              aria-hidden="true"
              className="pointer-events-none size-5 shrink-0 select-none object-contain drop-shadow-sm"
            />
          )}
          <span>{title}</span>
        </h1>
        {description ? (
          <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>
        ) : null}
      </div>
      {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}
