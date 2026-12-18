import { useCallback, useEffect, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Copy,
  Crosshair,
  Eraser,
  Flashlight,
  Highlighter,
  Layers,
  PenTool,
  Plus,
  Scan,
  Trash2,
} from "lucide-react";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import { sceneCoordsToViewportCoords } from "@excalidraw/excalidraw";
import { cn } from "../../lib/utils";
import type { WhiteboardSpotlight } from "./whiteboardTypes";

export interface SlideItem {
  id: string;
  name: string;
}

interface QuickPen {
  id: string;
  label: string;
  /** Light-canonical color stored in Excalidraw (Excalidraw auto-inverts once in dark mode). */
  color: string;
  /** Visual swatch preview matching how Excalidraw renders `color` on dark/chalkboard surfaces. */
  darkPreview: string;
  width: number;
  opacity: number;
  kind?: "pen" | "highlight";
}

const QUICK_PENS: QuickPen[] = [
  { id: "ink", label: "Bút viết (Đen / Phấn trắng)", color: "#1d1d1f", darkPreview: "#e2e4e8", width: 2, opacity: 100 },
  { id: "red", label: "Bút đỏ (chấm / gạch)", color: "#c92a2a", darkPreview: "#ff8d8d", width: 2, opacity: 100 },
  { id: "blue", label: "Bút xanh dương (chú thích)", color: "#0066cc", darkPreview: "#5aaaf9", width: 2, opacity: 100 },
  { id: "green", label: "Bút xanh lá", color: "#047857", darkPreview: "#55b096", width: 2, opacity: 100 },
  { id: "hl", label: "Bút nhớ vàng (highlight)", color: "#fbbf24", darkPreview: "#facc15", width: 4, opacity: 40, kind: "highlight" },
];

interface WhiteboardQuickDockProps {
  api: ExcalidrawImperativeAPI | null;
  canDraw: boolean;
  canManage: boolean;
  isStaff: boolean;
  isPersonal: boolean;
  dark: boolean;
  spotlightActive: boolean;
  onToggleSpotlight: () => void;
  frames: SlideItem[];
  activeFrameIdx: number;
  onJumpFrame: (idx: number) => void;
  onAddSlide: () => void;
  onDuplicateSlide: (frameId: string) => void;
  onDeleteSlide: (frameId: string) => void;
}

export function WhiteboardQuickDock({
  api,
  canDraw,
  canManage,
  isStaff,
  isPersonal,
  dark,
  spotlightActive,
  onToggleSpotlight,
  frames,
  activeFrameIdx,
  onJumpFrame,
  onAddSlide,
  onDuplicateSlide,
  onDeleteSlide,
}: WhiteboardQuickDockProps) {
  const [activePenId, setActivePenId] = useState<string | null>(null);
  const [penWidth, setPenWidth] = useState<number>(2);
  const [framesOpen, setFramesOpen] = useState(false);

  const STROKE_WIDTHS: Array<{ value: number; label: string; dot: string }> = [
    { value: 1, label: "Nét mảnh", dot: "size-1.5" },
    { value: 2, label: "Nét vừa", dot: "size-2.5" },
    { value: 4, label: "Nét đậm", dot: "size-3" },
  ];

  // Sync active tool/color highlight when the user switches via Excalidraw's own toolbar or shortcuts
  useEffect(() => {
    if (!api) return;
    return api.onChange((_els, appState) => {
      const toolType = appState?.activeTool?.type;
      let nextId: string | null = null;
      if (toolType === "eraser") nextId = "eraser";
      else if (toolType === "laser") nextId = "laser";
      else if (toolType === "freedraw") {
        const col = String(appState.currentItemStrokeColor || "").toLowerCase();
        const op = Number(appState.currentItemOpacity ?? 100);
        const match = QUICK_PENS.find(
          (p) => p.color.toLowerCase() === col && (p.kind === "highlight" ? op <= 60 : op > 60),
        );
        if (match) nextId = match.id;
        else if (col === "#1e1e1e" && op > 60) nextId = "ink";
      }
      setActivePenId((prev) => (prev === nextId ? prev : nextId));
      const w = Number(appState?.currentItemStrokeWidth);
      if (toolType === "freedraw" && (w === 1 || w === 2 || w === 4) && nextId !== "hl") {
        setPenWidth((prev) => (prev === w ? prev : w));
      }
    });
  }, [api]);

  useEffect(() => {
    if (!framesOpen) return;
    const onDown = (e: MouseEvent) => {
      if ((e.target as HTMLElement | null)?.closest("[data-wb-frames-menu]")) return;
      setFramesOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [framesOpen]);

  const selectPen = useCallback((pen: QuickPen, overrideWidth?: number) => {
    if (!api) return;
    setActivePenId(pen.id);
    if (spotlightActive) onToggleSpotlight();
    api.setActiveTool({ type: "freedraw" });
    const width = pen.kind === "highlight" ? 4 : (overrideWidth ?? penWidth);
    api.updateScene({
      appState: {
        // Always write light-canonical hex so Excalidraw never double-inverts in dark mode,
        // and strokes stay readable for viewers in both light and dark modes + PDF export.
        currentItemStrokeColor: pen.color,
        currentItemStrokeWidth: width,
        currentItemOpacity: pen.opacity,
        currentItemRoughness: 0,
      },
    });
  }, [api, onToggleSpotlight, penWidth, spotlightActive]);

  const selectWidth = (w: number) => {
    setPenWidth(w);
    if (!api) return;
    const isHl = activePenId === "hl";
    if (!isHl) {
      api.setActiveTool({ type: "freedraw" });
      api.updateScene({ appState: { currentItemStrokeWidth: w } });
    }
  };

  const selectTool = (type: "eraser" | "laser") => {
    if (!api) return;
    setActivePenId(type);
    if (spotlightActive) onToggleSpotlight();
    api.setActiveTool({ type });
  };

  const handleFitBoard = () => {
    if (!api) return;
    const live = api.getSceneElements().filter((e) => !e.isDeleted);
    if (live.length === 0) return;
    api.scrollToContent(live, { fitToViewport: true, animate: true, viewportZoomFactor: 0.9 });
  };

  // Alt+1..Alt+5 quick pen shortcuts (avoids clashing with Excalidraw's built-in 1..9 tool keys)
  useEffect(() => {
    if (!canDraw || !api) return;
    const onKey = (e: KeyboardEvent) => {
      if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT" || target.isContentEditable)) return;
      const idx = Number(e.key) - 1;
      if (idx >= 0 && idx < QUICK_PENS.length) {
        e.preventDefault();
        selectPen(QUICK_PENS[idx]);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [api, canDraw, selectPen]);

  if (!canDraw && frames.length === 0) return null;

  return (
    <div className="pointer-events-none absolute bottom-16 left-1/2 z-20 flex max-w-[calc(100vw-0.75rem)] -translate-x-1/2 items-center gap-1.5 md:bottom-3 md:gap-2">
      {/* Quick pen preset bar (compact & scrollable on mobile) */}
      {canDraw && (
        <div className="no-scrollbar pointer-events-auto flex max-w-full shrink items-center gap-0.5 overflow-x-auto rounded-full border border-border bg-popover/95 px-1.5 py-1 shadow-md backdrop-blur-sm">
          {QUICK_PENS.map((pen, idx) => {
            const swatch = dark ? pen.darkPreview : pen.color;
            const active = activePenId === pen.id && !spotlightActive;
            return (
              <button
                key={pen.id}
                type="button"
                onClick={() => selectPen(pen)}
                title={`${pen.label} (Alt+${idx + 1})`}
                className={cn(
                  "grid size-6 shrink-0 place-items-center rounded-full transition-all hover:scale-110",
                  active ? "bg-muted ring-2 ring-primary/60" : "hover:bg-muted/70",
                )}
              >
                {pen.kind === "highlight" ? (
                  <Highlighter className="size-3.5" style={{ color: swatch }} />
                ) : (
                  <span className="size-3 rounded-full ring-1 ring-black/15 dark:ring-white/25" style={{ backgroundColor: swatch }} />
                )}
              </button>
            );
          })}
          <span className="mx-0.5 h-3.5 w-px shrink-0 bg-border" />
          {/* 1-click stroke width */}
          <div className="flex shrink-0 items-center gap-0.5" role="group" aria-label="Độ dày nét">
            {STROKE_WIDTHS.map((sw) => (
              <button
                key={sw.value}
                type="button"
                onClick={() => selectWidth(sw.value)}
                title={sw.label}
                className={cn(
                  "grid size-6 shrink-0 place-items-center rounded-full text-foreground hover:bg-muted/70",
                  penWidth === sw.value && activePenId !== "hl" && "bg-muted ring-1 ring-primary/60",
                )}
              >
                <span className={cn("rounded-full bg-current", sw.dot)} />
              </button>
            ))}
          </div>
          <span className="mx-0.5 h-3.5 w-px shrink-0 bg-border" />
          <button
            type="button"
            onClick={() => selectTool("eraser")}
            title="Tẩy (E)"
            className={cn(
              "grid size-6 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground",
              activePenId === "eraser" && !spotlightActive && "bg-muted text-foreground ring-2 ring-primary/60",
            )}
          >
            <Eraser className="size-3.5" />
          </button>
          <button
            type="button"
            onClick={() => selectTool("laser")}
            title="Bút laser (K)"
            className={cn(
              "grid size-6 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-rose-500",
              activePenId === "laser" && !spotlightActive && "bg-rose-500/15 text-rose-500 ring-2 ring-rose-500/50",
            )}
          >
            <Crosshair className="size-3.5" />
          </button>
          {isStaff && !isPersonal && (
            <button
              type="button"
              onClick={onToggleSpotlight}
              title={spotlightActive ? "Tắt đèn rọi Spotlight" : "Bật đèn rọi Spotlight (làm tối xung quanh con trỏ cho cả lớp)"}
              className={cn(
                "grid size-6 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-amber-500",
                spotlightActive && "bg-amber-500/20 text-amber-600 ring-2 ring-amber-500/60 dark:text-amber-300",
              )}
            >
              <Flashlight className="size-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={handleFitBoard}
            title="Thu phóng vừa toàn bảng (Shift+1)"
            className="hidden size-6 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground sm:grid"
          >
            <Scan className="size-3.5" />
          </button>
        </div>
      )}

      {/* Slide / Page Navigator */}
      {(frames.length > 0 || canManage) && (
        <div
          className="pointer-events-auto relative flex items-center gap-0.5 rounded-full border border-border bg-popover/95 px-1.5 py-1 text-xs shadow-md backdrop-blur-sm"
          data-wb-frames-menu
        >
          {frames.length > 0 ? (
            <>
              <button
                type="button"
                disabled={activeFrameIdx <= 0}
                onClick={() => onJumpFrame(activeFrameIdx - 1)}
                className="grid size-6 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-35"
                title="Slide trước"
              >
                <ChevronLeft className="size-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setFramesOpen((v) => !v)}
                className="flex max-w-[160px] items-center gap-1 rounded-full px-2 py-0.5 font-medium hover:bg-muted"
                title="Danh sách Slide"
              >
                <Layers className="size-3 shrink-0 text-primary" />
                <span className="truncate">{frames[activeFrameIdx]?.name || `Slide ${activeFrameIdx + 1}`}</span>
                <span className="shrink-0 tabular-nums text-[10px] text-muted-foreground">
                  {activeFrameIdx + 1}/{frames.length}
                </span>
              </button>
              <button
                type="button"
                disabled={activeFrameIdx >= frames.length - 1}
                onClick={() => onJumpFrame(activeFrameIdx + 1)}
                className="grid size-6 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-35"
                title="Slide tiếp theo"
              >
                <ChevronRight className="size-3.5" />
              </button>
            </>
          ) : null}

          {canManage && (
            <button
              type="button"
              onClick={onAddSlide}
              className={cn(
                "inline-flex h-6 items-center gap-1 rounded-full px-1.5 text-[11px] font-medium text-muted-foreground hover:bg-muted hover:text-foreground",
                frames.length > 0 && "ml-0.5 border-l border-border pl-2",
              )}
              title="Thêm trang Slide mới (1280×720)"
            >
              <Plus className="size-3.5 text-primary" />
              {frames.length === 0 && <span className="hidden sm:inline">Thêm trang</span>}
            </button>
          )}

          {framesOpen && frames.length > 0 && (
            <div className="wb-scroll absolute bottom-full right-0 z-50 mb-2 max-h-64 w-64 max-w-[calc(100vw-1rem)] overflow-y-auto rounded-xl border border-border bg-popover p-1 text-xs shadow-lg">
              {frames.map((f, idx) => (
                <div
                  key={f.id}
                  className={cn(
                    "group flex items-center gap-1 rounded-lg px-2 py-1 hover:bg-muted",
                    idx === activeFrameIdx && "bg-primary/10 font-medium text-primary",
                  )}
                >
                  <button
                    type="button"
                    onClick={() => { setFramesOpen(false); onJumpFrame(idx); }}
                    className="flex min-w-0 flex-1 items-center gap-1.5 py-0.5 text-left"
                  >
                    <span className="w-4 shrink-0 tabular-nums text-[10px] text-muted-foreground">{idx + 1}.</span>
                    <span className="truncate">{f.name}</span>
                  </button>
                  {canManage && (
                    <div className="flex shrink-0 items-center gap-0.5 opacity-65 group-hover:opacity-100">
                      <button
                        type="button"
                        onClick={() => { setFramesOpen(false); onDuplicateSlide(f.id); }}
                        className="rounded p-1 hover:bg-background"
                        title="Nhân bản slide này"
                      >
                        <Copy className="size-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => { setFramesOpen(false); onDeleteSlide(f.id); }}
                        className="rounded p-1 hover:bg-rose-500/15 hover:text-rose-600"
                        title="Xóa khung slide (giữ nguyên nét bên trong)"
                      >
                        <Trash2 className="size-3" />
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** Synced spotlight dim overlay positioned in Excalidraw scene coordinates (tracks pan/zoom at 60fps via onScrollChange). */
export function WhiteboardSpotlightOverlay({
  api,
  spotlight,
}: {
  api: ExcalidrawImperativeAPI | null;
  spotlight: WhiteboardSpotlight | null;
}) {
  const divRef = useRef<HTMLDivElement>(null);
  const spotlightRef = useRef(spotlight);
  spotlightRef.current = spotlight;

  const paint = useCallback(() => {
    const el = divRef.current;
    const sp = spotlightRef.current;
    if (!el || !api || !sp?.active) return;
    const appState = api.getAppState();
    const { x, y } = sceneCoordsToViewportCoords({ sceneX: sp.x, sceneY: sp.y }, appState);
    const localX = x - (appState.offsetLeft || 0);
    const localY = y - (appState.offsetTop || 0);
    const zoom = appState.zoom?.value || 1;
    const radiusPx = Math.max(64, Math.min(460, sp.radius * zoom));
    el.style.background = `radial-gradient(circle ${radiusPx}px at ${localX}px ${localY}px, rgba(0,0,0,0) 0%, rgba(0,0,0,0) 68%, rgba(0,0,0,0.58) 100%)`;
  }, [api]);

  useEffect(() => {
    paint();
  }, [paint, spotlight]);

  useEffect(() => {
    if (!api || !spotlight?.active) return;
    return api.onScrollChange(() => {
      paint();
    });
  }, [api, spotlight?.active, paint]);

  if (!api || !spotlight?.active) return null;
  return (
    <div
      ref={divRef}
      className="pointer-events-none absolute inset-0 z-10"
    />
  );
}

// Keep icon import reference
export const _penIcon = PenTool;
