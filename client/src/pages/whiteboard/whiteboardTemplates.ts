import { FONT_FAMILY, convertToExcalidrawElements } from "@excalidraw/excalidraw";
import type { WhiteboardAppState } from "./whiteboardTypes";

function uid(prefix = "el") {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 9)}`;
}

/**
 * Single WCAG 2.1 AA light-canonical palette.
 *
 * Excalidraw renders dark mode via `filter: invert(...) hue-rotate(180deg)` on the
 * canvas itself, so every vector element MUST be stored in light-canonical hex colors.
 * Storing dark-mode colors here would double-invert them (turning `#f1f5f9` ink nearly
 * invisible `#181b1f` on `#121212` dark canvas, AND invisible on light screens / PDFs).
 * Every text/background pair below passes >= 4.67:1 across all 5 board surface modes
 * (light, warm, sage, soft dark, and chalkboard).
 */
function palette(_dark = false) {
  return {
    ink: "#1d1d1f",
    muted: "#57575c",
    stroke: "#334155",
    cellBg: "#ffffff",
    headerBg: "#e8f2fc",
    headerStroke: "#0066cc",
    accent: "#0066cc",
    accentSoft: "#e8f2fc",
    green: "#047857",
    greenBg: "#d1fae5",
    amber: "#b45309",
    amberBg: "#fef3c7",
    rose: "#c92a2a",
    roseBg: "#ffe4e6",
  };
}

function toElements(skeletons: any[]): any[] {
  return convertToExcalidrawElements(skeletons as any, { regenerateIds: false }) as any[];
}

export function buildSlideFrame(
  name: string,
  opts: { x: number; y: number; width?: number; height?: number; title?: string; subtitle?: string; dark?: boolean },
) {
  const w = opts.width ?? 1280;
  const h = opts.height ?? 720;
  const frameId = uid("frame");
  const c = palette(Boolean(opts.dark));
  const skeletons: any[] = [
    {
      id: frameId,
      type: "frame",
      name,
      x: opts.x,
      y: opts.y,
      width: w,
      height: h,
    },
  ];
  if (opts.title) {
    skeletons.push({
      id: uid("txt"),
      type: "text",
      x: opts.x + 48,
      y: opts.y + 38,
      text: opts.title,
      fontSize: 30,
      fontFamily: FONT_FAMILY.Nunito,
      strokeColor: c.ink,
      frameId,
    });
    skeletons.push({
      id: uid("line"),
      type: "line",
      x: opts.x + 48,
      y: opts.y + 88,
      points: [
        [0, 0],
        [Math.min(420, w - 96), 0],
      ],
      strokeColor: c.accent,
      strokeWidth: 3,
      roughness: 0,
      frameId,
    });
  }
  if (opts.subtitle) {
    skeletons.push({
      id: uid("txt"),
      type: "text",
      x: opts.x + 48,
      y: opts.y + 104,
      text: opts.subtitle,
      fontSize: 18,
      fontFamily: FONT_FAMILY.Nunito,
      strokeColor: c.muted,
      frameId,
    });
  }
  return toElements(skeletons);
}

export function buildArrayElements(
  values: string[],
  opts: {
    x: number;
    y: number;
    showIndices?: boolean;
    indexStart?: number;
    pointers?: Array<{ index: number; name: string; color?: string }>;
    label?: string;
    dark?: boolean;
  },
) {
  const items = values.length > 0 ? values.slice(0, 24) : ["3", "7", "1", "9", "4", "2"];
  const c = palette(Boolean(opts.dark));
  const cellW = 74;
  const cellH = 62;
  const showIdx = opts.showIndices !== false;
  const startIdx = opts.indexStart ?? 0;
  const validPointers = (opts.pointers ?? []).filter((p) => p.index >= 0 && p.index < items.length);
  const hasPointers = validPointers.length > 0;
  const skeletons: any[] = [];
  // Leave room above the array cells for pointer arrows + labels so they never intersect the title
  const originY = opts.y + (opts.label ? (hasPointers ? 128 : 42) : hasPointers ? 86 : 0);

  if (opts.label) {
    skeletons.push({
      id: uid("txt"),
      type: "text",
      x: opts.x,
      y: opts.y,
      text: opts.label,
      fontSize: 22,
      fontFamily: FONT_FAMILY.Nunito,
      strokeColor: c.ink,
    });
  }

  items.forEach((val, i) => {
    const cx = opts.x + i * cellW;
    skeletons.push({
      id: uid("cell"),
      type: "rectangle",
      x: cx,
      y: originY,
      width: cellW,
      height: cellH,
      strokeColor: c.stroke,
      backgroundColor: c.cellBg,
      fillStyle: "solid",
      strokeWidth: 2,
      roughness: 0,
      roundness: { type: 3 },
      label: {
        text: val,
        fontSize: 22,
        fontFamily: FONT_FAMILY.Cascadia,
        strokeColor: c.ink,
      },
    });
    if (showIdx) {
      skeletons.push({
        id: uid("idx"),
        type: "text",
        x: cx + cellW / 2 - (String(i + startIdx).length * 5),
        y: originY + cellH + 8,
        text: String(i + startIdx),
        fontSize: 14,
        fontFamily: FONT_FAMILY.Cascadia,
        strokeColor: c.muted,
      });
    }
  });

  const ptrColors = [c.accent, c.rose, c.green, c.amber];
  const seenPtrAt = new Map<number, number>();
  validPointers.forEach((ptr, pIdx) => {
    const stack = seenPtrAt.get(ptr.index) ?? 0;
    seenPtrAt.set(ptr.index, stack + 1);
    const color = ptr.color || ptrColors[pIdx % ptrColors.length];
    const px = opts.x + ptr.index * cellW + cellW / 2 + (stack > 0 ? stack * 14 : 0);
    const arrowTop = originY - 52 - stack * 22;
    skeletons.push({
      id: uid("ptxt"),
      type: "text",
      x: px - ptr.name.length * 5,
      y: arrowTop - 24,
      text: ptr.name,
      fontSize: 16,
      fontFamily: FONT_FAMILY.Cascadia,
      strokeColor: color,
    });
    skeletons.push({
      id: uid("parr"),
      type: "arrow",
      x: px,
      y: arrowTop,
      points: [
        [0, 0],
        [0, originY - arrowTop - 6],
      ],
      strokeColor: color,
      strokeWidth: 2,
      roughness: 0,
    });
  });

  return toElements(skeletons);
}

export function buildMatrixElements(
  rows: number,
  cols: number,
  opts: { x: number; y: number; headers?: boolean; label?: string; dark?: boolean; fillZero?: boolean },
) {
  const r = Math.max(1, Math.min(12, rows));
  const col = Math.max(1, Math.min(16, cols));
  const c = palette(Boolean(opts.dark));
  const showH = opts.headers !== false;
  const cellW = 64;
  const cellH = 48;
  const headerW = showH ? 48 : 0;
  const headerH = showH ? 38 : 0;
  const originY = opts.label ? opts.y + 42 : opts.y;
  const skeletons: any[] = [];

  if (opts.label) {
    skeletons.push({
      id: uid("txt"),
      type: "text",
      x: opts.x,
      y: opts.y,
      text: opts.label,
      fontSize: 22,
      fontFamily: FONT_FAMILY.Nunito,
      strokeColor: c.ink,
    });
  }

  if (showH) {
    skeletons.push({
      id: uid("hdr"),
      type: "rectangle",
      x: opts.x,
      y: originY,
      width: headerW,
      height: headerH,
      strokeColor: c.headerStroke,
      backgroundColor: c.headerBg,
      fillStyle: "solid",
      roughness: 0,
      strokeWidth: 1.5,
      label: { text: "i\\j", fontSize: 13, fontFamily: FONT_FAMILY.Cascadia, strokeColor: c.accent },
    });
    for (let j = 0; j < col; j++) {
      skeletons.push({
        id: uid("ch"),
        type: "rectangle",
        x: opts.x + headerW + j * cellW,
        y: originY,
        width: cellW,
        height: headerH,
        strokeColor: c.headerStroke,
        backgroundColor: c.headerBg,
        fillStyle: "solid",
        roughness: 0,
        strokeWidth: 1.5,
        label: { text: String(j), fontSize: 14, fontFamily: FONT_FAMILY.Cascadia, strokeColor: c.accent },
      });
    }
  }

  for (let i = 0; i < r; i++) {
    const ry = originY + headerH + i * cellH;
    if (showH) {
      skeletons.push({
        id: uid("rh"),
        type: "rectangle",
        x: opts.x,
        y: ry,
        width: headerW,
        height: cellH,
        strokeColor: c.headerStroke,
        backgroundColor: c.headerBg,
        fillStyle: "solid",
        roughness: 0,
        strokeWidth: 1.5,
        label: { text: String(i), fontSize: 14, fontFamily: FONT_FAMILY.Cascadia, strokeColor: c.accent },
      });
    }
    for (let j = 0; j < col; j++) {
      skeletons.push({
        id: uid("mc"),
        type: "rectangle",
        x: opts.x + headerW + j * cellW,
        y: ry,
        width: cellW,
        height: cellH,
        strokeColor: c.stroke,
        backgroundColor: c.cellBg,
        fillStyle: "solid",
        roughness: 0,
        strokeWidth: 1.5,
        label: opts.fillZero
          ? { text: "0", fontSize: 16, fontFamily: FONT_FAMILY.Cascadia, strokeColor: c.muted }
          : undefined,
      });
    }
  }

  return toElements(skeletons);
}

export function buildBinaryTreeElements(
  rawValues: string[],
  opts: { x: number; y: number; label?: string; dark?: boolean },
) {
  const vals = (rawValues.length > 0 ? rawValues : ["10", "5", "15", "2", "7", "12", "20"]).slice(0, 31);
  const c = palette(Boolean(opts.dark));
  const nodeD = 58;
  const levels = Math.floor(Math.log2(vals.length)) + 1;
  const totalWidth = Math.max(420, Math.pow(2, levels - 1) * 96);
  const levelGap = 104;
  const originY = opts.label ? opts.y + 44 : opts.y;
  const skeletons: any[] = [];
  const positions = new Map<number, { cx: number; cy: number; id: string }>();

  if (opts.label) {
    skeletons.push({
      id: uid("txt"),
      type: "text",
      x: opts.x,
      y: opts.y,
      text: opts.label,
      fontSize: 22,
      fontFamily: FONT_FAMILY.Nunito,
      strokeColor: c.ink,
    });
  }

  vals.forEach((v, idx) => {
    const trimmed = v.trim();
    if (!trimmed || trimmed === "_" || trimmed.toLowerCase() === "null") return;
    const lvl = Math.floor(Math.log2(idx + 1));
    const posInLvl = idx - (Math.pow(2, lvl) - 1);
    const countInLvl = Math.pow(2, lvl);
    const slotW = totalWidth / countInLvl;
    const cx = opts.x + posInLvl * slotW + slotW / 2;
    const cy = originY + lvl * levelGap + nodeD / 2;
    const id = uid("tn");
    positions.set(idx, { cx, cy, id });
  });

  // Edges first (behind nodes)
  for (const [idx, pos] of positions) {
    if (idx === 0) continue;
    const parentIdx = Math.floor((idx - 1) / 2);
    const parent = positions.get(parentIdx);
    if (!parent) continue;
    skeletons.push({
      id: uid("te"),
      type: "line",
      x: parent.cx,
      y: parent.cy,
      points: [
        [0, 0],
        [pos.cx - parent.cx, pos.cy - parent.cy],
      ],
      strokeColor: c.stroke,
      strokeWidth: 2,
      roughness: 0,
    });
  }

  // Nodes
  for (const [idx, pos] of positions) {
    const isRoot = idx === 0;
    skeletons.push({
      id: pos.id,
      type: "ellipse",
      x: pos.cx - nodeD / 2,
      y: pos.cy - nodeD / 2,
      width: nodeD,
      height: nodeD,
      strokeColor: isRoot ? c.accent : c.stroke,
      backgroundColor: isRoot ? c.accentSoft : c.cellBg,
      fillStyle: "solid",
      strokeWidth: isRoot ? 2.5 : 2,
      roughness: 0,
      label: {
        text: vals[idx].trim(),
        fontSize: 18,
        fontFamily: FONT_FAMILY.Cascadia,
        strokeColor: c.ink,
      },
    });
  }

  return toElements(skeletons);
}

export function buildGraphElements(
  edgesText: string,
  opts: { x: number; y: number; directed?: boolean; label?: string; dark?: boolean },
) {
  const c = palette(Boolean(opts.dark));
  const lines = edgesText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(0, 60);

  const nodeOrder: string[] = [];
  const nodeSet = new Set<string>();
  const edges: Array<{ u: string; v: string; w?: string }> = [];

  for (const line of lines) {
    const parts = line.split(/[\s,]+/).filter(Boolean);
    if (parts.length === 0) continue;
    const u = parts[0];
    if (!nodeSet.has(u)) {
      nodeSet.add(u);
      nodeOrder.push(u);
    }
    if (parts.length >= 2) {
      const v = parts[1];
      if (!nodeSet.has(v)) {
        nodeSet.add(v);
        nodeOrder.push(v);
      }
      edges.push({ u, v, w: parts[2] });
    }
  }

  if (nodeOrder.length === 0) {
    return buildGraphElements("1 2 4\n1 3 2\n2 4 5\n3 2 1\n3 5 8\n4 5 3", opts);
  }

  const n = nodeOrder.length;
  const nodeD = 58;
  const radius = Math.max(130, Math.min(280, n * 34));
  const centerX = opts.x + radius + 50;
  const centerY = (opts.label ? opts.y + 44 : opts.y) + radius + 40;
  const skeletons: any[] = [];
  const posMap = new Map<string, { cx: number; cy: number; id: string }>();

  if (opts.label) {
    skeletons.push({
      id: uid("txt"),
      type: "text",
      x: opts.x,
      y: opts.y,
      text: opts.label,
      fontSize: 22,
      fontFamily: FONT_FAMILY.Nunito,
      strokeColor: c.ink,
    });
  }

  nodeOrder.forEach((name, i) => {
    const angle = -Math.PI / 2 + (2 * Math.PI * i) / n;
    posMap.set(name, {
      cx: centerX + radius * Math.cos(angle),
      cy: centerY + radius * Math.sin(angle),
      id: uid("gn"),
    });
  });

  for (const e of edges) {
    const a = posMap.get(e.u);
    const b = posMap.get(e.v);
    if (!a || !b || e.u === e.v) continue;
    const dx = b.cx - a.cx;
    const dy = b.cy - a.cy;
    const dist = Math.hypot(dx, dy) || 1;
    const pad = nodeD / 2 + 4;
    const sx = a.cx + (dx / dist) * pad;
    const sy = a.cy + (dy / dist) * pad;
    const ex = b.cx - (dx / dist) * pad;
    const ey = b.cy - (dy / dist) * pad;

    skeletons.push({
      id: uid("ge"),
      type: opts.directed ? "arrow" : "line",
      x: sx,
      y: sy,
      points: [
        [0, 0],
        [ex - sx, ey - sy],
      ],
      strokeColor: c.stroke,
      strokeWidth: 2,
      roughness: 0,
      label: e.w
        ? {
            text: e.w,
            fontSize: 15,
            fontFamily: FONT_FAMILY.Cascadia,
            strokeColor: c.accent,
          }
        : undefined,
    });
  }

  nodeOrder.forEach((name, i) => {
    const p = posMap.get(name)!;
    const isStart = i === 0;
    skeletons.push({
      id: p.id,
      type: "ellipse",
      x: p.cx - nodeD / 2,
      y: p.cy - nodeD / 2,
      width: nodeD,
      height: nodeD,
      strokeColor: isStart ? c.accent : c.stroke,
      backgroundColor: isStart ? c.accentSoft : c.cellBg,
      fillStyle: "solid",
      strokeWidth: isStart ? 2.5 : 2,
      roughness: 0,
      label: {
        text: name,
        fontSize: 18,
        fontFamily: FONT_FAMILY.Cascadia,
        strokeColor: c.ink,
      },
    });
  });

  return toElements(skeletons);
}

export function buildCompareElements(opts: { x: number; y: number; dark?: boolean }) {
  const c = palette(Boolean(opts.dark));
  const colW = 460;
  const colH = 520;
  const gap = 36;
  return toElements([
    {
      id: uid("cmpL"),
      type: "rectangle",
      x: opts.x,
      y: opts.y,
      width: colW,
      height: colH,
      strokeColor: c.amber,
      backgroundColor: c.cellBg,
      fillStyle: "solid",
      strokeWidth: 2,
      roughness: 0,
      roundness: { type: 3 },
    },
    {
      id: uid("cmpLH"),
      type: "rectangle",
      x: opts.x,
      y: opts.y,
      width: colW,
      height: 54,
      strokeColor: c.amber,
      backgroundColor: c.amberBg,
      fillStyle: "solid",
      strokeWidth: 2,
      roughness: 0,
      label: { text: "Cách 1: Vét cạn (Brute-force) · O(n²)", fontSize: 18, fontFamily: FONT_FAMILY.Nunito, strokeColor: c.ink },
    },
    {
      id: uid("cmpLT"),
      type: "text",
      x: opts.x + 24,
      y: opts.y + 80,
      text: "• Ý tưởng:\n\n\n• Ưu điểm: Dễ cài, ăn subtask nhỏ\n\n• Nhược điểm: TLE khi n ≥ 10⁵",
      fontSize: 18,
      fontFamily: FONT_FAMILY.Nunito,
      strokeColor: c.ink,
    },
    {
      id: uid("cmpR"),
      type: "rectangle",
      x: opts.x + colW + gap,
      y: opts.y,
      width: colW,
      height: colH,
      strokeColor: c.green,
      backgroundColor: c.cellBg,
      fillStyle: "solid",
      strokeWidth: 2,
      roughness: 0,
      roundness: { type: 3 },
    },
    {
      id: uid("cmpRH"),
      type: "rectangle",
      x: opts.x + colW + gap,
      y: opts.y,
      width: colW,
      height: 54,
      strokeColor: c.green,
      backgroundColor: c.greenBg,
      fillStyle: "solid",
      strokeWidth: 2,
      roughness: 0,
      label: { text: "Cách 2: Tối ưu · O(n log n) / O(n)", fontSize: 18, fontFamily: FONT_FAMILY.Nunito, strokeColor: c.ink },
    },
    {
      id: uid("cmpRT"),
      type: "text",
      x: opts.x + colW + gap + 24,
      y: opts.y + 80,
      text: "• Nhận xét then chốt:\n\n\n• Cấu trúc dữ liệu:\n\n• Lưu ý tràn số (long long) & biên:",
      fontSize: 18,
      fontFamily: FONT_FAMILY.Nunito,
      strokeColor: c.ink,
    },
  ]);
}

export function buildProblemCardElements(
  problem: {
    id: string;
    title: string;
    difficulty: string;
    shortDescription?: string | null;
    timeLimitMs?: number | null;
    sampleInput?: string | null;
    sampleOutput?: string | null;
  },
  opts: { x: number; y: number; dark?: boolean },
) {
  const c = palette(Boolean(opts.dark));
  const w = 520;
  const diffLabel = problem.difficulty === "easy" ? "Dễ" : problem.difficulty === "hard" ? "Khó" : "Trung bình";
  const diffColor = problem.difficulty === "easy" ? c.green : problem.difficulty === "hard" ? c.rose : c.amber;
  const tl = problem.timeLimitMs ? `${(problem.timeLimitMs / 1000).toFixed(problem.timeLimitMs % 1000 === 0 ? 0 : 1)}s` : "1s";
  const summary = (problem.shortDescription || "Xem chi tiết đề bài ở thanh phía trên.")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 260);
  const sampleIn = (problem.sampleInput || "").trim().slice(0, 220);
  const sampleOut = (problem.sampleOutput || "").trim().slice(0, 220);
  const hasSample = Boolean(sampleIn || sampleOut);
  const h = hasSample ? 300 : 155;

  const skeletons: any[] = [
    {
      id: uid("pbox"),
      type: "rectangle",
      x: opts.x,
      y: opts.y,
      width: w,
      height: h,
      strokeColor: c.accent,
      backgroundColor: c.cellBg,
      fillStyle: "solid",
      strokeWidth: 2,
      roughness: 0,
      roundness: { type: 3 },
      customData: { codeclassProblemId: problem.id },
    },
    {
      id: uid("ptit"),
      type: "text",
      x: opts.x + 22,
      y: opts.y + 18,
      text: problem.title,
      fontSize: 22,
      fontFamily: FONT_FAMILY.Nunito,
      strokeColor: c.ink,
    },
    {
      id: uid("pmeta"),
      type: "text",
      x: opts.x + 22,
      y: opts.y + 50,
      text: `${diffLabel}  ·  Giới hạn ${tl}`,
      fontSize: 14,
      fontFamily: FONT_FAMILY.Nunito,
      strokeColor: diffColor,
    },
    {
      id: uid("pdesc"),
      type: "text",
      x: opts.x + 22,
      y: opts.y + 78,
      width: w - 44,
      text: summary,
      fontSize: 15,
      fontFamily: FONT_FAMILY.Nunito,
      strokeColor: c.muted,
    },
  ];

  if (hasSample) {
    const colW = (w - 58) / 2;
    skeletons.push(
      {
        id: uid("pin"),
        type: "rectangle",
        x: opts.x + 22,
        y: opts.y + 152,
        width: colW,
        height: 124,
        strokeColor: c.stroke,
        backgroundColor: c.headerBg,
        fillStyle: "solid",
        roughness: 0,
        strokeWidth: 1,
        roundness: { type: 3 },
      },
      {
        id: uid("pint"),
        type: "text",
        x: opts.x + 34,
        y: opts.y + 162,
        text: `INPUT\n${sampleIn || "(trống)"}`,
        fontSize: 13,
        fontFamily: FONT_FAMILY.Cascadia,
        strokeColor: c.ink,
      },
      {
        id: uid("pout"),
        type: "rectangle",
        x: opts.x + 36 + colW,
        y: opts.y + 152,
        width: colW,
        height: 124,
        strokeColor: c.stroke,
        backgroundColor: c.headerBg,
        fillStyle: "solid",
        roughness: 0,
        strokeWidth: 1,
        roundness: { type: 3 },
      },
      {
        id: uid("poutt"),
        type: "text",
        x: opts.x + 48 + colW,
        y: opts.y + 162,
        text: `OUTPUT\n${sampleOut || "(trống)"}`,
        fontSize: 13,
        fontFamily: FONT_FAMILY.Cascadia,
        strokeColor: c.ink,
      },
    );
  }
  return toElements(skeletons);
}

export function buildCoordinateAxesElements(opts: {
  x: number;
  y: number;
  rangeX?: number;
  rangeY?: number;
  stepPx?: number;
  grid?: boolean;
  label?: string;
  dark?: boolean;
}) {
  const rx = Math.max(2, Math.min(12, opts.rangeX ?? 6));
  const ry = Math.max(2, Math.min(10, opts.rangeY ?? 4));
  const step = opts.stepPx ?? 48;
  const c = palette(Boolean(opts.dark));
  const pad = 42;
  const w = rx * 2 * step + pad * 2;
  const h = ry * 2 * step + pad * 2;
  const originYTop = opts.label ? opts.y + 38 : opts.y;
  const ox = opts.x + w / 2;
  const oy = originYTop + h / 2;
  const skeletons: any[] = [];

  if (opts.label) {
    skeletons.push({
      id: uid("txt"),
      type: "text",
      x: opts.x,
      y: opts.y,
      text: opts.label,
      fontSize: 20,
      fontFamily: FONT_FAMILY.Nunito,
      strokeColor: c.ink,
    });
  }

  if (opts.grid !== false) {
    for (let i = -rx; i <= rx; i++) {
      if (i === 0) continue;
      skeletons.push({
        id: uid("gx"),
        type: "line",
        x: ox + i * step,
        y: originYTop + pad,
        points: [[0, 0], [0, ry * 2 * step]],
        strokeColor: c.muted,
        strokeWidth: 0.7,
        opacity: 28,
        roughness: 0,
      });
    }
    for (let j = -ry; j <= ry; j++) {
      if (j === 0) continue;
      skeletons.push({
        id: uid("gy"),
        type: "line",
        x: opts.x + pad,
        y: oy + j * step,
        points: [[0, 0], [rx * 2 * step, 0]],
        strokeColor: c.muted,
        strokeWidth: 0.7,
        opacity: 28,
        roughness: 0,
      });
    }
  }

  // X and Y axes
  skeletons.push(
    {
      id: uid("ax"),
      type: "arrow",
      x: opts.x + 12,
      y: oy,
      points: [[0, 0], [w - 24, 0]],
      strokeColor: c.ink,
      strokeWidth: 2,
      roughness: 0,
    },
    {
      id: uid("ay"),
      type: "arrow",
      x: ox,
      y: originYTop + h - 12,
      points: [[0, 0], [0, -(h - 24)]],
      strokeColor: c.ink,
      strokeWidth: 2,
      roughness: 0,
    },
    { id: uid("lx"), type: "text", x: opts.x + w - 18, y: oy - 24, text: "x", fontSize: 16, fontFamily: FONT_FAMILY.Cascadia, strokeColor: c.ink },
    { id: uid("ly"), type: "text", x: ox + 10, y: originYTop + 6, text: "y", fontSize: 16, fontFamily: FONT_FAMILY.Cascadia, strokeColor: c.ink },
    { id: uid("lo"), type: "text", x: ox - 16, y: oy + 6, text: "O", fontSize: 14, fontFamily: FONT_FAMILY.Cascadia, strokeColor: c.muted },
  );

  for (let i = -rx; i <= rx; i++) {
    if (i === 0) continue;
    skeletons.push({
      id: uid("tx"),
      type: "text",
      x: ox + i * step - (String(i).length * 4),
      y: oy + 7,
      text: String(i),
      fontSize: 12,
      fontFamily: FONT_FAMILY.Cascadia,
      strokeColor: c.muted,
    });
  }
  for (let j = -ry; j <= ry; j++) {
    if (j === 0) continue;
    skeletons.push({
      id: uid("ty"),
      type: "text",
      x: ox - 14 - String(-j).length * 6,
      y: oy + j * step - 8,
      text: String(-j),
      fontSize: 12,
      fontFamily: FONT_FAMILY.Cascadia,
      strokeColor: c.muted,
    });
  }

  return toElements(skeletons);
}

export function buildLinedPageElements(opts: { x: number; y: number; width?: number; height?: number; title?: string; dark?: boolean }) {
  const w = opts.width ?? 1080;
  const h = opts.height ?? 780;
  const c = palette(Boolean(opts.dark));
  const frameId = uid("frame");
  const skeletons: any[] = [
    { id: frameId, type: "frame", name: opts.title || "Trang ghi chép", x: opts.x, y: opts.y, width: w, height: h },
    {
      id: uid("margin"),
      type: "line",
      x: opts.x + 88,
      y: opts.y,
      points: [[0, 0], [0, h]],
      strokeColor: c.rose,
      strokeWidth: 1.2,
      opacity: 35,
      roughness: 0,
      locked: true,
      frameId,
    },
  ];
  const lineGap = 42;
  for (let ly = 84; ly < h - 24; ly += lineGap) {
    skeletons.push({
      id: uid("ln"),
      type: "line",
      x: opts.x + 12,
      y: opts.y + ly,
      points: [[0, 0], [w - 24, 0]],
      strokeColor: c.muted,
      strokeWidth: 0.9,
      opacity: 30,
      roughness: 0,
      locked: true,
      frameId,
    });
  }
  return toElements(skeletons);
}

export function buildStackQueueElements(
  mode: "stack" | "queue",
  values: string[],
  opts: { x: number; y: number; label?: string; dark?: boolean },
) {
  const items = values.length > 0 ? values.slice(0, 12) : ["12", "25", "7", "40"];
  const c = palette(Boolean(opts.dark));
  const skeletons: any[] = [];
  const labelText = opts.label || (mode === "stack" ? "Ngăn xếp (Stack · LIFO)" : "Hàng đợi (Queue · FIFO)");
  skeletons.push({
    id: uid("txt"),
    type: "text",
    x: opts.x,
    y: opts.y,
    text: labelText,
    fontSize: 20,
    fontFamily: FONT_FAMILY.Nunito,
    strokeColor: c.ink,
  });

  if (mode === "stack") {
    const cellW = 136;
    const cellH = 48;
    const baseY = opts.y + 44 + (items.length - 1) * cellH;
    items.forEach((v, i) => {
      const y = baseY - i * cellH;
      const isTop = i === items.length - 1;
      skeletons.push({
        id: uid("sc"),
        type: "rectangle",
        x: opts.x + 20,
        y,
        width: cellW,
        height: cellH,
        strokeColor: isTop ? c.accent : c.stroke,
        backgroundColor: isTop ? c.accentSoft : c.cellBg,
        fillStyle: "solid",
        strokeWidth: isTop ? 2.5 : 2,
        roughness: 0,
        label: { text: v, fontSize: 18, fontFamily: FONT_FAMILY.Cascadia, strokeColor: c.ink },
      });
    });
    const topY = baseY - (items.length - 1) * cellH + cellH / 2;
    skeletons.push(
      { id: uid("sa"), type: "arrow", x: opts.x + cellW + 76, y: topY, points: [[0, 0], [-48, 0]], strokeColor: c.accent, strokeWidth: 2, roughness: 0 },
      { id: uid("st"), type: "text", x: opts.x + cellW + 84, y: topY - 10, text: "top (push / pop)", fontSize: 14, fontFamily: FONT_FAMILY.Cascadia, strokeColor: c.accent },
    );
  } else {
    const cellW = 76;
    const cellH = 56;
    const y = opts.y + 82;
    items.forEach((v, i) => {
      const isEdge = i === 0 || i === items.length - 1;
      skeletons.push({
        id: uid("qc"),
        type: "rectangle",
        x: opts.x + i * cellW,
        y,
        width: cellW,
        height: cellH,
        strokeColor: isEdge ? c.accent : c.stroke,
        backgroundColor: i === 0 ? c.greenBg : i === items.length - 1 ? c.accentSoft : c.cellBg,
        fillStyle: "solid",
        strokeWidth: 2,
        roughness: 0,
        label: { text: v, fontSize: 18, fontFamily: FONT_FAMILY.Cascadia, strokeColor: c.ink },
      });
    });
    skeletons.push(
      { id: uid("qft"), type: "text", x: opts.x + 12, y: y - 42, text: "front (pop)", fontSize: 13, fontFamily: FONT_FAMILY.Cascadia, strokeColor: c.green },
      { id: uid("qbt"), type: "text", x: opts.x + (items.length - 1) * cellW + 4, y: y - 42, text: "back (push)", fontSize: 13, fontFamily: FONT_FAMILY.Cascadia, strokeColor: c.accent },
    );
  }
  return toElements(skeletons);
}

export function buildTemplateScene(templateId: string, dark = false): { elements: any[]; appState: WhiteboardAppState } {
  switch (templateId) {
    case "grid":
      return { elements: [], appState: { gridModeEnabled: true, gridSize: 20, gridStep: 5 } };
    case "slides":
      return {
        elements: [
          ...buildSlideFrame("1. Đề bài & Ví dụ", {
            x: 0,
            y: 0,
            title: "1. Đề bài & Ví dụ minh họa",
            subtitle: "Tóm tắt Input / Output, ràng buộc và chạy tay test mẫu",
            dark,
          }),
          ...buildSlideFrame("2. Ý tưởng & Thuật toán", {
            x: 1380,
            y: 0,
            title: "2. Ý tưởng & Thuật toán",
            subtitle: "Phân tích nhận xét then chốt, chứng minh tính đúng đắn",
            dark,
          }),
          ...buildSlideFrame("3. Cài đặt & Độ phức tạp", {
            x: 2760,
            y: 0,
            title: "3. Cài đặt & Độ phức tạp",
            subtitle: "Độ phức tạp thời gian / bộ nhớ · Các bẫy dễ sai (tràn số, biên)",
            dark,
          }),
        ],
        appState: { gridModeEnabled: false },
      };
    case "array":
      return {
        elements: buildArrayElements(["3", "7", "1", "9", "4", "2", "8", "5"], {
          x: 120,
          y: 220,
          label: "Mảng a[0..n-1]",
          showIndices: true,
          pointers: [
            { index: 0, name: "l" },
            { index: 7, name: "r" },
            { index: 3, name: "mid" },
          ],
          dark,
        }),
        appState: { gridModeEnabled: true, gridSize: 20 },
      };
    case "dp":
      return {
        elements: buildMatrixElements(5, 7, {
          x: 120,
          y: 160,
          label: "Bảng quy hoạch động dp[i][j]",
          headers: true,
          fillZero: false,
          dark,
        }),
        appState: { gridModeEnabled: true, gridSize: 20 },
      };
    case "tree":
      return {
        elements: buildBinaryTreeElements(["10", "5", "15", "2", "7", "12", "20"], {
          x: 160,
          y: 120,
          label: "Cây nhị phân",
          dark,
        }),
        appState: {},
      };
    case "graph":
      return {
        elements: buildGraphElements("1 2 4\n1 3 2\n2 4 5\n3 2 1\n3 5 8\n4 5 3", {
          x: 180,
          y: 120,
          directed: true,
          label: "Đồ thị có hướng có trọng số",
          dark,
        }),
        appState: {},
      };
    case "compare":
      return {
        elements: buildCompareElements({ x: 100, y: 120, dark }),
        appState: {},
      };
    case "oxy":
      return {
        elements: buildCoordinateAxesElements({ x: 120, y: 80, rangeX: 7, rangeY: 5, label: "Hệ trục tọa độ Oxy", dark }),
        appState: {},
      };
    case "lined":
      return {
        elements: buildLinedPageElements({ x: 0, y: 0, title: "Trang 1", dark }),
        appState: {},
      };
    default:
      return { elements: [], appState: {} };
  }
}
