import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { cn } from "../lib/utils";

interface TopbarSlotContextValue {
  metaEl: HTMLDivElement | null;
  actionsEl: HTMLDivElement | null;
  setMetaEl: (el: HTMLDivElement | null) => void;
  setActionsEl: (el: HTMLDivElement | null) => void;
  canPortalMeta: boolean;
  canPortalActions: boolean;
  hasActions: boolean;
  registerAction: () => () => void;
}

const TopbarSlotContext = createContext<TopbarSlotContextValue | null>(null);

function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
    return window.matchMedia(query).matches;
  });

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const mql = window.matchMedia(query);
    const onChange = (e: MediaQueryListEvent) => setMatches(e.matches);
    setMatches(mql.matches);
    if (typeof mql.addEventListener === "function") {
      mql.addEventListener("change", onChange);
      return () => mql.removeEventListener("change", onChange);
    }
    mql.addListener(onChange);
    return () => mql.removeListener(onChange);
  }, [query]);

  return matches;
}

export function TopbarSlotProvider({
  topbarHiddenOnDesktop = false,
  children,
}: {
  topbarHiddenOnDesktop?: boolean;
  children: ReactNode;
}) {
  const [metaEl, setMetaEl] = useState<HTMLDivElement | null>(null);
  const [actionsEl, setActionsEl] = useState<HTMLDivElement | null>(null);
  const [actionCount, setActionCount] = useState(0);

  const isLg = useMediaQuery("(min-width: 1024px)");
  const isXl = useMediaQuery("(min-width: 1280px)");

  const topbarVisible = !(topbarHiddenOnDesktop && isLg);
  const canPortalActions = topbarVisible && isLg;
  const canPortalMeta = topbarVisible && isXl;

  const registerAction = useCallback(() => {
    setActionCount((c) => c + 1);
    return () => setActionCount((c) => Math.max(0, c - 1));
  }, []);

  const value = useMemo<TopbarSlotContextValue>(
    () => ({
      metaEl,
      actionsEl,
      setMetaEl,
      setActionsEl,
      canPortalMeta,
      canPortalActions,
      hasActions: actionCount > 0 && canPortalActions,
      registerAction,
    }),
    [metaEl, actionsEl, canPortalMeta, canPortalActions, actionCount, registerAction],
  );

  return <TopbarSlotContext.Provider value={value}>{children}</TopbarSlotContext.Provider>;
}

export function useTopbarSlot() {
  return useContext(TopbarSlotContext);
}

/**
 * Renders compact page metadata inline inside the global Topbar (xl+ desktop).
 * Optionally falls back to a sleek inline strip on smaller screens when `fallback` is true.
 */
export function TopbarMeta({
  children,
  fallback = false,
  className,
}: {
  children: ReactNode;
  fallback?: boolean;
  className?: string;
}) {
  const ctx = useTopbarSlot();
  if (!children) return null;
  if (ctx?.canPortalMeta && ctx.metaEl) {
    return createPortal(children, ctx.metaEl);
  }
  if (!fallback) return null;
  return (
    <div className={cn("flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground", className)}>
      {children}
    </div>
  );
}

/**
 * Renders primary page action buttons inline inside the global Topbar (md+ desktop).
 * On narrow screens (or pages where Topbar is hidden), falls back to a compact inline row.
 */
export function TopbarActions({
  children,
  className,
  hideFallback = false,
}: {
  children: ReactNode;
  className?: string;
  hideFallback?: boolean;
}) {
  const ctx = useTopbarSlot();
  const hasChildren = Boolean(children);

  useEffect(() => {
    if (!ctx || !hasChildren) return;
    return ctx.registerAction();
  }, [ctx, hasChildren]);

  if (!hasChildren) return null;
  if (ctx?.canPortalActions && ctx.actionsEl) {
    return createPortal(children, ctx.actionsEl);
  }
  if (hideFallback) return null;
  return (
    <div className={cn("flex flex-wrap items-center gap-1.5", className)}>
      {children}
    </div>
  );
}
