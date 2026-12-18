import type { AnchorRect } from "./actorEngine";

export type SurfaceKind = "card" | "button" | "progress" | "editor" | "console" | "ledge";

export interface PageSurface extends AnchorRect {
  el: HTMLElement;
  kind: SurfaceKind;
  /** For progress bars, the inner fill element (if detected) so we can locate its current tip. */
  fillEl?: HTMLElement | null;
  fillTipX?: number;
}

export function getAnchorRect(el: HTMLElement | null): AnchorRect | null {
  if (!el || !el.isConnected) return null;
  const r = el.getBoundingClientRect();
  if (r.width === 0 || r.height === 0) return null;
  return {
    left: r.left,
    right: r.right,
    top: r.top,
    bottom: r.bottom,
    width: r.width,
    height: r.height,
    cx: r.left + r.width / 2,
    cy: r.top + r.height / 2,
  };
}

/**
 * Returns true if a modal dialog or blocking overlay is currently mounted on top of the page.
 * Roaming pauses automatically so the mascot never covers forms, quizzes, or settings dialogs.
 */
export function hasBlockingOverlay(): boolean {
  if (typeof document === "undefined") return false;
  const modal = document.querySelector(
    '[role="dialog"]:not([data-mascot-nonblocking="true"]), [aria-modal="true"], [data-mascot-blocking="true"]',
  );
  if (modal) {
    const r = (modal as HTMLElement).getBoundingClientRect();
    if (r.width > 0 && r.height > 0) return true;
  }
  return false;
}

/** Width reserved near bottom-right corner for the floating PeerChatWidget pill. */
export function getChatAvoidRightPx(): number {
  return window.innerWidth >= 640 ? 150 : 96;
}

export function getSafeFloorY(): number {
  return Math.max(140, (window.innerHeight || 720) - 24);
}

function isHiddenOrIgnored(el: HTMLElement): boolean {
  if (!el.isConnected) return true;
  if (el.closest(".mw-actor, .av-frame-root, [aria-hidden='true'], [data-mascot-ignore='true']")) return true;
  const style = window.getComputedStyle(el);
  if (style.display === "none" || style.visibility === "hidden" || Number(style.opacity) === 0) return true;
  return false;
}

function getVisibleSidebarRight(vw: number, vh: number): number {
  if (typeof document === "undefined") return 0;
  let right = 0;
  document.querySelectorAll<HTMLElement>("aside").forEach((aside) => {
    if (aside.closest("main")) return; // skip inner page panels (e.g. CodeLab File I/O or right rails)
    if (isHiddenOrIgnored(aside)) return;
    const ar = aside.getBoundingClientRect();
    if (ar.left <= 12 && ar.width >= 40 && ar.right > 20 && ar.right <= vw * 0.45 && ar.height > vh * 0.45) {
      right = Math.max(right, Math.round(ar.right));
    }
  });
  return right;
}

function getVisibleHeaderBottom(vw: number, vh: number): number {
  if (typeof document === "undefined") return 0;
  let bestTop = Number.POSITIVE_INFINITY;
  let bestBottom = 0;
  document.querySelectorAll<HTMLElement>("header").forEach((header) => {
    if (isHiddenOrIgnored(header)) return;
    const hr = header.getBoundingClientRect();
    if (hr.width >= vw * 0.45 && hr.height >= 24 && hr.height <= 120 && hr.top >= -4 && hr.top < 120 && hr.bottom > 0 && hr.bottom < vh * 0.3) {
      if (hr.top < bestTop) {
        bestTop = hr.top;
        bestBottom = Math.round(hr.bottom);
      }
    }
  });
  return bestBottom;
}

/** Returns a safe x range on the bottom viewport ledge avoiding sidebar edge & chat launcher. */
export function getSafeFloorBounds(): { minX: number; maxX: number; y: number } {
  const vw = window.innerWidth || 1024;
  const vh = window.innerHeight || 720;
  const asideRight = getVisibleSidebarRight(vw, vh);
  const minX = Math.max(36, asideRight + 28);
  const maxX = Math.max(minX + 40, vw - getChatAvoidRightPx());
  return { minX, maxX, y: getSafeFloorY() };
}

export interface LayoutRails {
  vw: number;
  vh: number;
  headerBottom: number;
  sidebarRight: number;
  floorY: number;
  floorMinX: number;
  floorMaxX: number;
}

/** Returns structural viewport/chrome rails (topbar bottom, sidebar right, bottom floor) for pathfinding. */
export function getLayoutRails(): LayoutRails {
  const vw =
    (typeof document !== "undefined" && document.documentElement.clientWidth) ||
    (typeof window !== "undefined" && window.innerWidth) ||
    1024;
  const vh = (typeof window !== "undefined" && window.innerHeight) || 720;
  const sidebarRight = getVisibleSidebarRight(vw, vh);
  const headerBottom = getVisibleHeaderBottom(vw, vh);
  const floorY = getSafeFloorY();
  const floorMinX = Math.max(36, sidebarRight + 28);
  const floorMaxX = Math.max(floorMinX + 40, vw - getChatAvoidRightPx());
  return { vw, vh, headerBottom, sidebarRight, floorY, floorMinX, floorMaxX };
}

export function isTypingTarget(): boolean {
  if (typeof document === "undefined") return false;
  const el = document.activeElement as HTMLElement | null;
  if (!el) return false;
  const tag = el.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || el.isContentEditable) return true;
  return Boolean(el.closest(".cm-editor, .monaco-editor"));
}

function makeRect(left: number, top: number, right: number, bottom: number): AnchorRect {
  const width = Math.max(0, right - left);
  const height = Math.max(0, bottom - top);
  return {
    left,
    right,
    top,
    bottom,
    width,
    height,
    cx: left + width / 2,
    cy: top + height / 2,
  };
}

function hasVisibleEdgeOrFill(el: HTMLElement): boolean {
  const st = window.getComputedStyle(el);
  const bw =
    (parseFloat(st.borderTopWidth) || 0) +
    (parseFloat(st.borderLeftWidth) || 0) +
    (parseFloat(st.borderRightWidth) || 0);
  if (bw >= 1 && st.borderTopColor !== "rgba(0, 0, 0, 0)" && st.borderTopColor !== "transparent") return true;
  const bg = st.backgroundColor;
  if (bg && bg !== "rgba(0, 0, 0, 0)" && bg !== "transparent") return true;
  return false;
}

const VALID_EXPLICIT_KINDS = new Set<SurfaceKind>(["card", "button", "progress", "editor", "console", "ledge"]);

/**
 * Scans the currently visible `<main>` area once on demand (never inside rAF!)
 * to find clean cards, editors, consoles, split-pane dividers, progress bars, ledges,
 * and pressable buttons — supporting both padded card pages and full-bleed workspaces like Code Lab.
 */
export function discoverSurfaces(cursor?: { x: number; y: number } | null): PageSurface[] {
  if (typeof document === "undefined" || typeof window === "undefined") return [];
  const main = document.querySelector("main") as HTMLElement | null;
  if (!main) return [];

  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const mr = main.getBoundingClientRect();
  const sidebarRight = getVisibleSidebarRight(vw, vh);
  const headerBottom = getVisibleHeaderBottom(vw, vh);
  const isFullBleed = !main.hasAttribute("data-app-scroll-main") || (mr.left <= sidebarRight + 4 && mr.right >= vw - 4);

  const minTop = Math.max(headerBottom > 0 ? headerBottom + 52 : 96, mr.top - 1);
  const maxBottom = Math.min(vh - 6, mr.bottom + 2);
  const minLeft = isFullBleed ? Math.max(2, mr.left - 2) : Math.max(6, mr.left + 2);
  const maxRight = isFullBleed ? Math.min(vw - 2, mr.right + 2) : Math.min(vw - 6, mr.right - 2);
  if (maxBottom <= minTop + 36 || maxRight <= minLeft + 80) return [];

  const seen = new Set<HTMLElement>();
  const out: PageSurface[] = [];

  const isNearCursor = (x: number, y: number) => {
    if (!cursor) return false;
    return Math.hypot(x - cursor.x, y - cursor.y) < 76;
  };

  const isDuplicateRect = (kind: SurfaceKind, rect: AnchorRect): boolean => {
    for (const s of out) {
      if (Math.abs(s.top - rect.top) < 8 && Math.abs(s.left - rect.left) < 16 && Math.abs(s.right - rect.right) < 16) {
        if (s.kind === kind || (kind === "ledge" && rect.height <= 8)) return true;
      }
      if (kind === "card" && s.kind === "card" && Math.abs(s.top - rect.top) < 10 && Math.abs(s.left - rect.left) < 12) {
        return true;
      }
    }
    return false;
  };

  const add = (
    el: HTMLElement,
    kind: SurfaceKind,
    extra?: Partial<PageSurface>,
    override?: { left: number; top: number; right: number; bottom: number },
  ) => {
    if (seen.has(el) || out.length >= 48) return;
    if (isHiddenOrIgnored(el)) return;
    const raw = override ?? el.getBoundingClientRect();
    const rawW = raw.right - raw.left;
    const rawH = raw.bottom - raw.top;
    const isThinDivider = kind === "ledge" && rawW <= 16 && rawH >= 48;
    const isThinRail = kind === "ledge" && rawH <= 16 && rawW >= 100;
    if (!isThinDivider && raw.top < minTop) return;
    if (isThinDivider && raw.bottom < minTop + 40) return;
    if (raw.top > maxBottom) return;
    if (!isThinDivider && (raw.right < minLeft + 24 || raw.left > maxRight - 24)) return;
    const left = Math.max(minLeft, raw.left);
    const right = Math.min(maxRight, raw.right);
    const top = Math.max(minTop, raw.top);
    const bottom = Math.min(vh - 4, raw.bottom);
    if (!isThinDivider && right - left < 40) return;
    if (isThinDivider && bottom - top < 40) return;
    if (!isThinDivider && !isThinRail && !override && (raw.left < minLeft - 12 || raw.right > maxRight + 12) && !isFullBleed) {
      return;
    }
    const rect = makeRect(left, top, right, bottom);
    if (kind === "button" && isNearCursor(rect.cx, rect.top)) return;
    if (isDuplicateRect(kind, rect)) return;
    seen.add(el);
    out.push({ el, kind, ...rect, ...extra });
  };

  const insideEditorInternals = (el: HTMLElement) =>
    Boolean(el.closest(".monaco-editor .overflow-guard, .monaco-editor .view-lines, .cm-editor .cm-scroller"));

  // 1. Explicit semantic markers first (always trusted, including on full-bleed workspaces like Code Lab)
  main.querySelectorAll<HTMLElement>("[data-mascot-surface]").forEach((el) => {
    const raw = el.dataset.mascotSurface as SurfaceKind | undefined;
    if (!raw || !VALID_EXPLICIT_KINDS.has(raw)) return;
    const r = el.getBoundingClientRect();
    if (raw === "progress") {
      const fill = el.firstElementChild as HTMLElement | null;
      const fr = fill?.getBoundingClientRect();
      add(el, "progress", {
        fillEl: fill,
        fillTipX: fr && fr.width > 4 ? Math.min(r.right - 10, fr.right) : r.left + Math.min(r.width * 0.4, 48),
      });
    } else if (raw === "ledge" && el.tagName === "HEADER") {
      // Walk along the bottom seam of an internal toolbar header so the mascot stands cleanly on top of the editor
      add(el, "ledge", undefined, { left: r.left, top: r.bottom, right: r.right, bottom: r.bottom + 2 });
    } else if (raw === "ledge" && el.tagName === "FOOTER") {
      // Collapse explicit status footers into a thin horizontal rail along their top edge
      add(el, "ledge", undefined, { left: r.left, top: r.top, right: r.right, bottom: r.top + 2 });
    } else {
      add(el, raw);
    }
  });

  // 2. Progress bars
  main.querySelectorAll<HTMLElement>('[role="progressbar"], .overflow-hidden.rounded-full').forEach((el) => {
    if (seen.has(el) || insideEditorInternals(el)) return;
    const r = el.getBoundingClientRect();
    if (r.width < 80 || r.height < 4 || r.height > 18) return;
    const fill = el.firstElementChild as HTMLElement | null;
    if (!fill) return;
    const fr = fill.getBoundingClientRect();
    if (fr.height < 3 || fr.width < 2 || fr.width > r.width + 2) return;
    add(el, "progress", {
      fillEl: fill,
      fillTipX: Math.min(r.right - 10, Math.max(r.left + 12, fr.right)),
    });
  });

  // 3. Code editors (CodeMirror, Monaco)
  main.querySelectorAll<HTMLElement>(".cm-editor, .monaco-editor").forEach((el) => {
    if (seen.has(el)) return;
    const r = el.getBoundingClientRect();
    if (r.width >= 180 && r.height >= 100) add(el, "editor");
  });

  // 4. Split-pane resize handles (horizontal walkable rails & vertical climbable walls)
  main
    .querySelectorAll<HTMLElement>('[class*="cursor-row-resize"], [class*="cursor-col-resize"], [data-panel-resize-handle-id]')
    .forEach((el) => {
      if (seen.has(el) || insideEditorInternals(el)) return;
      const r = el.getBoundingClientRect();
      if ((r.width >= 110 && r.height <= 16) || (r.height >= 64 && r.width <= 16)) {
        add(el, "ledge");
      }
    });

  // 5. Cards, bordered panels, consoles, tables, textareas, code blocks, and media frames
  main
    .querySelectorAll<HTMLElement>(
      'section, aside, article, table, video, pre, textarea, form.rounded-xl, form.rounded-2xl, div.rounded-xl.border, div.rounded-2xl.border, div.rounded-lg.border, div.rounded-md.border, [data-slot="card"], [class*="shadow-card"]',
    )
    .forEach((el) => {
      if (seen.has(el) || insideEditorInternals(el)) return;
      if (
        el.closest("button, a, [role='dialog'], [role='menu'], [role='listbox']") ||
        (el.tagName !== "TABLE" && el.closest("table"))
      ) {
        return;
      }
      const r = el.getBoundingClientRect();
      if (r.width < 110 || r.height < 42 || r.height > vh * 1.45) return;
      // Skip invisible outer layout wrapper elements
      if ((el.tagName === "SECTION" || el.tagName === "ASIDE" || el.tagName === "ARTICLE") && !hasVisibleEdgeOrFill(el)) {
        return;
      }
      if (!isFullBleed && r.width > vw * 0.94) return;
      add(el, "card");
    });

  // 6. Internal toolbars, footers, and tab strips -> horizontal walkable ledges
  main.querySelectorAll<HTMLElement>('header, footer, [role="tablist"], nav[aria-label]').forEach((el) => {
    if (seen.has(el) || insideEditorInternals(el)) return;
    if (el.closest("[role='dialog'], [role='menu']")) return;
    const r = el.getBoundingClientRect();
    if (r.width < 160 || r.height < 20 || r.height > 64) return;
    if (el.tagName === "FOOTER") {
      add(el, "ledge", undefined, { left: r.left, top: r.top, right: r.right, bottom: r.top + 2 });
    } else {
      add(el, "ledge", undefined, { left: r.left, top: r.bottom, right: r.right, bottom: r.bottom + 2 });
    }
  });

  // 7. Pressable buttons / pill links (skip tiny icon buttons & modal menus)
  main.querySelectorAll<HTMLElement>("button:not(:disabled), a[href].inline-flex").forEach((el) => {
    if (seen.has(el) || insideEditorInternals(el)) return;
    if (el.closest("[role='dialog'], [role='menu'], [role='listbox']")) return;
    const r = el.getBoundingClientRect();
    if (r.width < 56 || r.width > 260 || r.height < 24 || r.height > 48) return;
    if (r.top < minTop + 4) return;
    add(el, "button");
  });

  return out;
}

export function pickRandom<T>(arr: readonly T[]): T | null {
  if (!arr.length) return null;
  return arr[Math.floor(Math.random() * arr.length)];
}

export function findWideMeetupSpot(
  surfaces: PageSurface[],
  minWidth = 190,
): { x: number; y: number; width: number; el: HTMLElement | null } {
  const vh = window.innerHeight || 720;
  const wideSpots = surfaces.filter(
    (s) =>
      (s.kind === "card" || s.kind === "console" || s.kind === "editor" || s.kind === "ledge") &&
      s.width >= minWidth &&
      s.top >= 120 &&
      s.top <= vh - 54,
  );
  const picked = pickRandom(wideSpots);
  if (picked) {
    return { x: picked.cx, y: picked.top, width: picked.width, el: picked.el };
  }
  const floor = getSafeFloorBounds();
  return { x: (floor.minX + floor.maxX) / 2, y: floor.y, width: floor.maxX - floor.minX, el: null };
}
