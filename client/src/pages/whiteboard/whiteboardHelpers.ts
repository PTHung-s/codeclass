import katex from "katex";
import "katex/dist/katex.min.css";
import { pdfjs } from "react-pdf";
import api from "../../lib/api";
import type { WhiteboardFileMeta, WhiteboardViewport } from "./whiteboardTypes";

if (!pdfjs.GlobalWorkerOptions.workerSrc) {
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
}

export function createClientTabId(): string {
  return `tab_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 9)}`;
}

const COLLAB_COLORS = [
  { background: "#0071e3", stroke: "#0052a3" },
  { background: "#059669", stroke: "#047857" },
  { background: "#d97706", stroke: "#b45309" },
  { background: "#e11d48", stroke: "#be123c" },
  { background: "#7c3aed", stroke: "#6d28d9" },
  { background: "#0891b2", stroke: "#0e7490" },
  { background: "#ea580c", stroke: "#c2410c" },
  { background: "#4f46e5", stroke: "#4338ca" },
];

export function colorForUser(userId: string, isTeacher = false): { background: string; stroke: string } {
  if (isTeacher) return { background: "#0071e3", stroke: "#00448a" };
  let hash = 0;
  for (let i = 0; i < userId.length; i++) {
    hash = (hash * 31 + userId.charCodeAt(i)) | 0;
  }
  return COLLAB_COLORS[Math.abs(hash) % COLLAB_COLORS.length];
}

function round1(n: number): number {
  return Number.isFinite(n) ? Math.round(n * 10) / 10 : 0;
}

/** Round sub-pixel coordinates to 0.1 px before sending over WS/HTTP (~40% smaller freedraw payloads). */
export function compactElementForSync(el: any): any {
  if (!el || typeof el !== "object") return el;
  const out: any = { ...el };
  if (typeof out.x === "number") out.x = round1(out.x);
  if (typeof out.y === "number") out.y = round1(out.y);
  if (typeof out.width === "number") out.width = round1(out.width);
  if (typeof out.height === "number") out.height = round1(out.height);
  if (typeof out.angle === "number" && Number.isFinite(out.angle)) {
    out.angle = Math.round(out.angle * 10_000) / 10_000;
  }
  if (Array.isArray(out.points)) {
    out.points = out.points.map((pt: any) =>
      Array.isArray(pt) && pt.length >= 2
        ? pt.length >= 3
          ? [round1(pt[0]), round1(pt[1]), Math.round(Number(pt[2] || 0) * 100) / 100]
          : [round1(pt[0]), round1(pt[1])]
        : pt,
    );
  }
  if (Array.isArray(out.pressures) && out.pressures.length > 0) {
    out.pressures = out.pressures.map((v: any) => (typeof v === "number" && Number.isFinite(v) ? Math.round(v * 100) / 100 : v));
  }
  if (Array.isArray(out.lastCommittedPoint) && out.lastCommittedPoint.length >= 2) {
    out.lastCommittedPoint = [round1(out.lastCommittedPoint[0]), round1(out.lastCommittedPoint[1])];
  }
  return out;
}

/** Rasterize SVG or unknown clipboard images into PNG to satisfy strict server allowlist & avoid SVG XSS. */
export async function ensureUploadableImageBlob(dataURL: string, mimeType?: string): Promise<Blob> {
  const allowed = new Set(["image/png", "image/jpeg", "image/webp", "image/gif"]);
  if (mimeType && allowed.has(mimeType)) {
    return dataUrlToBlob(dataURL);
  }
  return new Promise<Blob>((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const w = Math.max(1, img.naturalWidth || 400);
      const h = Math.max(1, img.naturalHeight || 300);
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      if (!ctx) return reject(new Error("Canvas unavailable"));
      ctx.drawImage(img, 0, 0, w, h);
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("PNG convert failed"))), "image/png");
    };
    img.onerror = () => reject(new Error("Image load failed"));
    img.src = dataURL;
  });
}

export function rememberBoardPin(boardId: string, pin: string): void {
  try {
    if (pin.trim()) sessionStorage.setItem(`codeclass.wb.pin.${boardId}`, pin.trim());
  } catch { /* ignore */ }
}

export function getRememberedBoardPin(boardId: string): string | null {
  try {
    return sessionStorage.getItem(`codeclass.wb.pin.${boardId}`);
  } catch {
    return null;
  }
}

export function clearRememberedBoardPin(boardId: string): void {
  try {
    sessionStorage.removeItem(`codeclass.wb.pin.${boardId}`);
  } catch { /* ignore */ }
}

export function elementVersionKey(el: any): string {
  return `${el.version ?? 0}:${el.versionNonce ?? 0}:${el.isDeleted ? 1 : 0}`;
}

export function diffChangedElements(prevVersions: Map<string, string>, nextElements: readonly any[]): any[] {
  const changed: any[] = [];
  for (const el of nextElements) {
    if (!el || typeof el.id !== "string") continue;
    const key = elementVersionKey(el);
    if (prevVersions.get(el.id) !== key) {
      changed.push(el);
    }
  }
  return changed;
}

export function recordElementVersions(target: Map<string, string>, elements: readonly any[]): void {
  for (const el of elements) {
    if (!el || typeof el.id !== "string") continue;
    target.set(el.id, elementVersionKey(el));
  }
}

/** Split an array of JSON-serializable elements into chunks under `maxBytes` UTF-8. */
export function chunkElementsByBytes(elements: any[], maxBytes = 34_000): { chunks: any[][]; totalBytes: number } {
  const encoder = new TextEncoder();
  const chunks: any[][] = [];
  let current: any[] = [];
  let currentBytes = 2;
  let totalBytes = 0;

  for (const el of elements) {
    const serialized = JSON.stringify(el);
    const bytes = encoder.encode(serialized).length + 1;
    totalBytes += bytes;
    if (bytes > maxBytes) {
      return { chunks: [], totalBytes: maxBytes * 100 }; // signal caller to use HTTP sync
    }
    if (current.length > 0 && currentBytes + bytes > maxBytes) {
      chunks.push(current);
      current = [];
      currentBytes = 2;
    }
    current.push(el);
    currentBytes += bytes;
  }
  if (current.length > 0) chunks.push(current);
  return { chunks, totalBytes };
}

/**
 * Compute target scrollX/scrollY/zoom on a follower's screen so the presenter's
 * visible rectangle stays centered and comfortably fitted regardless of aspect ratio.
 */
export function computeFollowViewport(
  presenter: WhiteboardViewport,
  localWidth: number,
  localHeight: number,
): { scrollX: number; scrollY: number; zoom: number } {
  const safeW = Math.max(200, localWidth);
  const safeH = Math.max(200, localHeight);
  const presSceneW = presenter.width / presenter.zoom;
  const presSceneH = presenter.height / presenter.zoom;
  const centerX = -presenter.scrollX + presSceneW / 2;
  const centerY = -presenter.scrollY + presSceneH / 2;

  const fitZoom = Math.min(safeW / presSceneW, safeH / presSceneH);
  const zoom = Math.max(0.1, Math.min(8, fitZoom));
  const localSceneW = safeW / zoom;
  const localSceneH = safeH / zoom;
  return {
    scrollX: localSceneW / 2 - centerX,
    scrollY: localSceneH / 2 - centerY,
    zoom,
  };
}

/** Compute the center of the current Excalidraw viewport in scene coordinates. */
export function getViewportCenter(appState: any): { x: number; y: number } {
  const zoom = appState?.zoom?.value || 1;
  const width = appState?.width || 1200;
  const height = appState?.height || 700;
  const scrollX = appState?.scrollX || 0;
  const scrollY = appState?.scrollY || 0;
  return {
    x: -scrollX + width / (2 * zoom),
    y: -scrollY + height / (2 * zoom),
  };
}

export async function dataUrlToBlob(dataUrl: string): Promise<Blob> {
  const res = await fetch(dataUrl);
  return res.blob();
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(String(reader.result || ""));
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

export function getImageDimensions(blob: Blob): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      const w = img.naturalWidth || 400;
      const h = img.naturalHeight || 300;
      URL.revokeObjectURL(url);
      resolve({ width: w, height: h });
    };
    img.onerror = (err) => {
      URL.revokeObjectURL(url);
      reject(err);
    };
    img.src = url;
  });
}

/** Upload a PNG/JPG/WEBP/GIF blob to the whiteboard's persistent `/uploads/whiteboards/:id/` directory. */
export async function uploadWhiteboardImage(
  boardId: string,
  blob: Blob,
  fileId?: string,
  filename = "image.png",
): Promise<WhiteboardFileMeta> {
  const form = new FormData();
  form.append("file", blob, filename);
  if (fileId) form.append("fileId", fileId);
  const { data } = await api.post<WhiteboardFileMeta>(`/whiteboards/${encodeURIComponent(boardId)}/files`, form, {
    headers: { "Content-Type": "multipart/form-data" },
  });
  return data;
}

/** Fetch a server-stored whiteboard file and convert to an Excalidraw BinaryFileData entry. */
export async function hydrateWhiteboardFile(meta: WhiteboardFileMeta): Promise<{
  id: string;
  mimeType: string;
  dataURL: string;
  created: number;
  lastRetrieved: number;
} | null> {
  try {
    const res = await fetch(meta.url, { cache: "force-cache" });
    if (!res.ok) return null;
    const blob = await res.blob();
    const dataURL = await blobToDataUrl(blob);
    return {
      id: meta.id,
      mimeType: meta.mimeType || blob.type || "image/png",
      dataURL,
      created: meta.created || Date.now(),
      lastRetrieved: Date.now(),
    };
  } catch {
    return null;
  }
}

/** Create a standalone Excalidraw image element skeleton (ready for updateScene). */
export function makeImageElement(opts: {
  fileId: string;
  x: number;
  y: number;
  width: number;
  height: number;
  locked?: boolean;
  customData?: Record<string, any>;
}): any {
  const now = Date.now();
  return {
    id: `img_${now.toString(36)}_${Math.random().toString(36).slice(2, 9)}`,
    type: "image",
    x: opts.x,
    y: opts.y,
    width: opts.width,
    height: opts.height,
    angle: 0,
    strokeColor: "transparent",
    backgroundColor: "transparent",
    fillStyle: "solid",
    strokeWidth: 2,
    strokeStyle: "solid",
    roughness: 0,
    opacity: 100,
    groupIds: [],
    frameId: null,
    roundness: null,
    seed: Math.floor(Math.random() * 2_000_000_000),
    version: 1,
    versionNonce: Math.floor(Math.random() * 2_000_000_000),
    isDeleted: false,
    boundElements: null,
    updated: now,
    link: null,
    locked: Boolean(opts.locked),
    status: "saved",
    fileId: opts.fileId,
    scale: [1, 1],
    customData: opts.customData,
  };
}

let cachedKatexCssPromise: Promise<string> | null = null;

/**
 * Collect ONLY KaTeX CSS rules from same-origin stylesheets and inline their `.woff2`
 * font files as base64 data URIs once. This avoids reading cross-origin stylesheets
 * (such as Monaco Editor's CDN CSS) and prevents missing glyphs inside SVG foreignObject.
 */
function getEmbeddedKatexCss(): Promise<string> {
  if (cachedKatexCssPromise) return cachedKatexCssPromise;
  cachedKatexCssPromise = (async () => {
    const chunks: string[] = [];
    const fontUrls = new Map<string, string>(); // raw url() match -> resolved absolute URL

    for (const sheet of Array.from(document.styleSheets)) {
      let rules: CSSRuleList;
      try {
        // Skip cross-origin stylesheets (e.g. jsdelivr Monaco) without throwing into console
        if (sheet.href && !sheet.href.startsWith(window.location.origin) && !sheet.href.startsWith("/")) {
          continue;
        }
        rules = sheet.cssRules;
      } catch {
        continue;
      }
      const baseHref = sheet.href || window.location.href;
      for (const rule of Array.from(rules)) {
        const text = rule.cssText;
        if (!text.includes("katex") && !text.includes("KaTeX")) continue;
        if (rule.type === CSSRule.FONT_FACE_RULE && text.includes("KaTeX")) {
          // Keep only the .woff2 source (modern browsers) to keep the embedded SVG tiny & fast
          const woff2Match = /url\((["']?)([^)"']+\.woff2(?:\?[^)"']*)?)\1\)/i.exec(text);
          if (!woff2Match) continue;
          const rawUrl = woff2Match[2];
          try {
            const absUrl = new URL(rawUrl, baseHref).toString();
            fontUrls.set(absUrl, absUrl);
            const cleaned = text.replace(
              /src\s*:[^;]+;/i,
              `src: url("${absUrl}") format("woff2");`,
            );
            chunks.push(cleaned);
          } catch {
            /* skip invalid url */
          }
        } else {
          chunks.push(text);
        }
      }
    }

    // Inline each referenced woff2 once as base64 data URI
    const dataUriMap = new Map<string, string>();
    await Promise.allSettled(
      Array.from(fontUrls.keys()).map(async (absUrl) => {
        const res = await fetch(absUrl, { cache: "force-cache" });
        if (!res.ok) return;
        const blob = await res.blob();
        const dataUri = await blobToDataUrl(blob);
        dataUriMap.set(absUrl, dataUri);
      }),
    );

    let css = chunks.join("\n");
    for (const [absUrl, dataUri] of dataUriMap) {
      css = css.split(`"${absUrl}"`).join(`"${dataUri}"`);
    }
    return css;
  })().catch(() => {
    cachedKatexCssPromise = null;
    return "";
  });
  return cachedKatexCssPromise;
}

/** Render a LaTeX expression to a crisp transparent high-DPI PNG blob using KaTeX + SVG foreignObject. */
export async function renderLatexToPng(
  tex: string,
  opts: { color: string; fontSize?: number; displayMode?: boolean; backgroundColor?: string; borderColor?: string },
): Promise<{ blob: Blob; width: number; height: number }> {
  const fontSize = opts.fontSize ?? 30;
  const html = katex.renderToString(tex, {
    displayMode: opts.displayMode !== false,
    throwOnError: true,
    output: "html",
    strict: false,
  });

  // Measure inside an offscreen wrapper (the measured element itself stays at static 0,0)
  const wrapper = document.createElement("div");
  wrapper.style.position = "fixed";
  wrapper.style.left = "-99999px";
  wrapper.style.top = "0";
  wrapper.style.pointerEvents = "none";
  wrapper.style.visibility = "hidden";

  const host = document.createElement("div");
  host.style.display = "inline-block";
  host.style.padding = "14px 20px";
  host.style.color = opts.color;
  host.style.fontSize = `${fontSize}px`;
  host.style.lineHeight = "1.3";
  host.style.whiteSpace = "nowrap";
  host.innerHTML = html;
  wrapper.appendChild(host);
  document.body.appendChild(wrapper);

  let width = 120;
  let height = 56;
  try {
    if (document.fonts?.ready) await document.fonts.ready;
    // Allow KaTeX block margins inside display mode to be accounted for cleanly
    const rect = host.getBoundingClientRect();
    const katexEl = host.querySelector(".katex") as HTMLElement | null;
    const kRect = katexEl?.getBoundingClientRect();
    width = Math.max(40, Math.ceil(Math.max(rect.width, (kRect?.width ?? 0) + 40)) + 4);
    height = Math.max(36, Math.ceil(Math.max(rect.height, (kRect?.height ?? 0) + 28)) + 4);
  } finally {
    wrapper.remove();
  }

  const katexCss = await getEmbeddedKatexCss();
  const bgCss = opts.backgroundColor
    ? `background:${opts.backgroundColor};border:1px solid ${opts.borderColor || "#d4d4d8"};border-radius:10px;`
    : "background:transparent;";
  const safeCss = katexCss.replace(/<\/style/gi, "<\\/style");
  // XML-safe HTML entities (KaTeX output is XHTML-safe except possible &nbsp;)
  const xhtml = html.replace(/&nbsp;/g, "&#160;");
  const svgMarkup = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
    `<foreignObject x="0" y="0" width="100%" height="100%">`,
    `<div xmlns="http://www.w3.org/1999/xhtml" style="width:${width}px;height:${height}px;display:flex;align-items:center;justify-content:center;padding:12px 18px;box-sizing:border-box;color:${opts.color};font-size:${fontSize}px;line-height:1.3;white-space:nowrap;${bgCss}">`,
    `<style>${safeCss}\n.katex-display{margin:0 !important;}</style>`,
    xhtml,
    `</div>`,
    `</foreignObject>`,
    `</svg>`,
  ].join("");

  const svgDataUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgMarkup)}`;
  const dpr = 3;
  const blob = await new Promise<Blob>((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = width * dpr;
      canvas.height = height * dpr;
      const ctx = canvas.getContext("2d");
      if (!ctx) return reject(new Error("Canvas unavailable"));
      ctx.scale(dpr, dpr);
      ctx.drawImage(img, 0, 0, width, height);
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Không xuất được ảnh công thức."))), "image/png");
    };
    img.onerror = () => reject(new Error("Không render được ảnh công thức SVG."));
    img.src = svgDataUrl;
  });

  return { blob, width, height };
}

/** Parse a page range expression like "1, 3-5, 8" into sorted unique 1-based page numbers. */
export function parsePageRange(input: string, totalPages: number): number[] {
  const out = new Set<number>();
  const trimmed = input.trim();
  if (!trimmed) {
    for (let i = 1; i <= Math.min(totalPages, 10); i++) out.add(i);
    return [...out];
  }
  for (const part of trimmed.split(/[,\s]+/)) {
    if (!part) continue;
    const m = /^(\d+)-(\d+)$/.exec(part);
    if (m) {
      const a = Math.max(1, Math.min(totalPages, Number(m[1])));
      const b = Math.max(1, Math.min(totalPages, Number(m[2])));
      for (let i = Math.min(a, b); i <= Math.max(a, b); i++) out.add(i);
    } else if (/^\d+$/.test(part)) {
      const n = Number(part);
      if (n >= 1 && n <= totalPages) out.add(n);
    }
  }
  return [...out].sort((a, b) => a - b).slice(0, 12);
}

export async function loadPdfPageCount(source: File | string): Promise<{ numPages: number; data?: ArrayBuffer }> {
  if (source instanceof File) {
    const data = await source.arrayBuffer();
    const doc = await pdfjs.getDocument({ data: data.slice(0) }).promise;
    const numPages = doc.numPages;
    await doc.destroy();
    return { numPages, data };
  }
  const doc = await pdfjs.getDocument({ url: source }).promise;
  const numPages = doc.numPages;
  await doc.destroy();
  return { numPages };
}

export async function renderPdfPagesToPng(
  source: File | string | ArrayBuffer,
  pages: number[],
  scale = 1.75,
  onProgress?: (done: number, total: number) => void,
): Promise<Array<{ page: number; blob: Blob; width: number; height: number }>> {
  const task =
    source instanceof File
      ? pdfjs.getDocument({ data: await source.arrayBuffer() })
      : source instanceof ArrayBuffer
        ? pdfjs.getDocument({ data: source.slice(0) })
        : pdfjs.getDocument({ url: source });
  const doc = await task.promise;
  const results: Array<{ page: number; blob: Blob; width: number; height: number }> = [];
  try {
    for (let i = 0; i < pages.length; i++) {
      const pageNum = pages[i];
      if (pageNum < 1 || pageNum > doc.numPages) continue;
      const page = await doc.getPage(pageNum);
      const viewport = page.getViewport({ scale });
      const canvas = document.createElement("canvas");
      canvas.width = Math.floor(viewport.width);
      canvas.height = Math.floor(viewport.height);
      const ctx = canvas.getContext("2d");
      if (!ctx) continue;
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: ctx, viewport, canvas } as any).promise;
      const blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Render PDF thất bại"))), "image/png", 0.94);
      });
      // Display width scaled cleanly around ~680px so drawing text over PDF feels natural
      const displayWidth = 680;
      const displayHeight = Math.round((canvas.height / canvas.width) * displayWidth);
      results.push({ page: pageNum, blob, width: displayWidth, height: displayHeight });
      onProgress?.(i + 1, pages.length);
    }
  } finally {
    await doc.destroy();
  }
  return results;
}

// ── Crisp Retina Code Card PNG renderer (Canvas 2D, offline, syntax-highlighted) ──

interface CodeToken {
  text: string;
  kind: "plain" | "kw" | "type" | "str" | "num" | "cmt" | "prep";
}

const CPP_KW = new Set([
  "if", "else", "for", "while", "do", "switch", "case", "break", "continue", "return",
  "using", "namespace", "std", "const", "constexpr", "static", "struct", "class", "public",
  "private", "template", "typename", "auto", "true", "false", "nullptr", "new", "delete",
  "sizeof", "cin", "cout", "endl", "min", "max", "sort", "push_back", "emplace_back",
]);
const CPP_TYPES = new Set([
  "int", "long", "double", "float", "char", "bool", "void", "string", "vector", "pair",
  "map", "unordered_map", "set", "queue", "priority_queue", "stack", "deque", "size_t", "ll",
]);
const PY_KW = new Set([
  "def", "class", "if", "elif", "else", "for", "while", "in", "not", "and", "or", "is",
  "return", "yield", "break", "continue", "pass", "import", "from", "as", "with", "try",
  "except", "finally", "lambda", "True", "False", "None", "global", "nonlocal", "range",
  "len", "print", "input", "sorted", "min", "max", "sum", "enumerate", "zip",
]);
const PY_TYPES = new Set(["int", "float", "str", "bool", "list", "dict", "set", "tuple"]);

function tokenizeLine(line: string, language: "cpp" | "python"): CodeToken[] {
  const tokens: CodeToken[] = [];
  const kw = language === "cpp" ? CPP_KW : PY_KW;
  const types = language === "cpp" ? CPP_TYPES : PY_TYPES;
  let i = 0;

  if (language === "cpp" && /^\s*#/.test(line)) {
    return [{ text: line, kind: "prep" }];
  }

  while (i < line.length) {
    const ch = line[i];
    if ((language === "cpp" && ch === "/" && line[i + 1] === "/") || (language === "python" && ch === "#")) {
      tokens.push({ text: line.slice(i), kind: "cmt" });
      break;
    }
    if (ch === '"' || ch === "'") {
      let j = i + 1;
      while (j < line.length && line[j] !== ch) {
        if (line[j] === "\\") j += 2;
        else j += 1;
      }
      j = Math.min(line.length, j + 1);
      tokens.push({ text: line.slice(i, j), kind: "str" });
      i = j;
      continue;
    }
    if (/[0-9]/.test(ch)) {
      let j = i + 1;
      while (j < line.length && /[0-9a-fA-FxX._']/.test(line[j])) j += 1;
      tokens.push({ text: line.slice(i, j), kind: "num" });
      i = j;
      continue;
    }
    if (/[A-Za-z_]/.test(ch)) {
      let j = i + 1;
      while (j < line.length && /[A-Za-z0-9_]/.test(line[j])) j += 1;
      const word = line.slice(i, j);
      const kind = kw.has(word) ? "kw" : types.has(word) ? "type" : "plain";
      tokens.push({ text: word, kind });
      i = j;
      continue;
    }
    let j = i + 1;
    while (j < line.length && !/[A-Za-z0-9_"'/#]/.test(line[j])) j += 1;
    tokens.push({ text: line.slice(i, j), kind: "plain" });
    i = j;
  }
  return tokens;
}

function drawRoundedRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export async function renderCodeCardToPng(opts: {
  code: string;
  language: "cpp" | "python";
  title?: string;
  output?: string;
  theme?: "dark" | "light";
}): Promise<{ blob: Blob; width: number; height: number }> {
  const isDark = opts.theme !== "light";
  const colors = isDark
    ? {
        bg: "#16181d",
        header: "#1e2128",
        border: "#2d323e",
        title: "#e2e8f0",
        badgeBg: "#132c47",
        badgeTxt: "#60a5fa",
        gutter: "#7b8499",
        outBg: "#101216",
        outLabel: "#34d399",
        outTxt: "#cbd5e1",
        plain: "#e2e8f0",
        kw: "#c084fc",
        type: "#38bdf8",
        str: "#86efac",
        num: "#fbbf24",
        cmt: "#8492a6",
        prep: "#f472b6",
      }
    : {
        bg: "#ffffff",
        header: "#f4f5f7",
        border: "#d4d4d8",
        title: "#18181b",
        badgeBg: "#e8f2fc",
        badgeTxt: "#0066cc",
        gutter: "#71717a",
        outBg: "#f8fafc",
        outLabel: "#047857",
        outTxt: "#334155",
        plain: "#18181b",
        kw: "#6d28d9",
        type: "#0369a1",
        str: "#15803d",
        num: "#b45309",
        cmt: "#52525b",
        prep: "#be185d",
      };

  const lines = opts.code.replace(/\t/g, "    ").replace(/\r\n/g, "\n").split("\n").slice(0, 65);
  const outLines = opts.output?.trim()
    ? opts.output.replace(/\r\n/g, "\n").trimEnd().split("\n").slice(0, 12)
    : [];

  const fontSize = 15;
  const lineH = 23;
  const headerH = 40;
  const padX = 20;
  const padY = 16;
  const gutterW = Math.max(30, String(lines.length).length * 10 + 18);
  const monoFont = `${fontSize}px "Cascadia Code", "JetBrains Mono", Consolas, Menlo, monospace`;
  const uiFont = `600 13px system-ui, -apple-system, sans-serif`;

  const measureCanvas = document.createElement("canvas");
  const mctx = measureCanvas.getContext("2d")!;
  mctx.font = monoFont;
  let maxLineW = 340;
  for (const l of lines) maxLineW = Math.max(maxLineW, mctx.measureText(l).width);
  for (const l of outLines) maxLineW = Math.max(maxLineW, mctx.measureText(l).width);

  const width = Math.min(980, Math.max(400, Math.ceil(padX * 2 + gutterW + maxLineW + 16)));
  const codeBlockH = lines.length * lineH + padY * 2;
  const outBlockH = outLines.length > 0 ? 32 + outLines.length * 20 + 14 : 0;
  const height = headerH + codeBlockH + outBlockH;

  const dpr = 2;
  const canvas = document.createElement("canvas");
  canvas.width = width * dpr;
  canvas.height = height * dpr;
  const ctx = canvas.getContext("2d")!;
  ctx.scale(dpr, dpr);

  // Outer card
  drawRoundedRect(ctx, 1, 1, width - 2, height - 2, 12);
  ctx.fillStyle = colors.bg;
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = colors.border;
  ctx.stroke();

  ctx.save();
  drawRoundedRect(ctx, 1, 1, width - 2, height - 2, 12);
  ctx.clip();

  // Header bar
  ctx.fillStyle = colors.header;
  ctx.fillRect(0, 0, width, headerH);
  ctx.fillStyle = colors.border;
  ctx.fillRect(0, headerH - 1, width, 1);

  // Window dots
  const dotColors = ["#ff5f56", "#ffbd2e", "#27c93f"];
  dotColors.forEach((dc, idx) => {
    ctx.beginPath();
    ctx.arc(20 + idx * 17, headerH / 2, 5.2, 0, Math.PI * 2);
    ctx.fillStyle = dc;
    ctx.fill();
  });

  // Title
  ctx.font = uiFont;
  ctx.fillStyle = colors.title;
  ctx.textBaseline = "middle";
  const label = opts.title?.trim() || (opts.language === "cpp" ? "main.cpp" : "main.py");
  ctx.fillText(label.slice(0, 48), 78, headerH / 2);

  // Language badge
  const langLabel = opts.language === "cpp" ? "C++" : "Python";
  const badgeW = mctx.measureText(langLabel).width + 18;
  drawRoundedRect(ctx, width - badgeW - 14, 10, badgeW, 20, 6);
  ctx.fillStyle = colors.badgeBg;
  ctx.fill();
  ctx.fillStyle = colors.badgeTxt;
  ctx.font = `700 11px system-ui, -apple-system, sans-serif`;
  ctx.textAlign = "center";
  ctx.fillText(langLabel, width - badgeW / 2 - 14, 20.5);
  ctx.textAlign = "left";

  // Code lines
  ctx.font = monoFont;
  ctx.textBaseline = "top";
  lines.forEach((line, idx) => {
    const y = headerH + padY + idx * lineH;
    ctx.fillStyle = colors.gutter;
    ctx.textAlign = "right";
    ctx.fillText(String(idx + 1), padX + gutterW - 14, y);
    ctx.textAlign = "left";

    let x = padX + gutterW;
    for (const tok of tokenizeLine(line, opts.language)) {
      ctx.fillStyle = colors[tok.kind];
      ctx.fillText(tok.text, x, y);
      x += ctx.measureText(tok.text).width;
    }
  });

  // Output footer
  if (outLines.length > 0) {
    const oy = headerH + codeBlockH;
    ctx.fillStyle = colors.outBg;
    ctx.fillRect(0, oy, width, outBlockH);
    ctx.fillStyle = colors.border;
    ctx.fillRect(0, oy, width, 1);
    ctx.font = `700 11px system-ui, -apple-system, sans-serif`;
    ctx.fillStyle = colors.outLabel;
    ctx.fillText("OUTPUT", padX, oy + 11);
    ctx.font = `14px "Cascadia Code", Consolas, Menlo, monospace`;
    ctx.fillStyle = colors.outTxt;
    outLines.forEach((ol, idx) => {
      ctx.fillText(ol.slice(0, 110), padX, oy + 30 + idx * 20);
    });
  }

  ctx.restore();

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Không tạo được ảnh thẻ code."))), "image/png");
  });
  return { blob, width: Math.round(width * 0.85), height: Math.round(height * 0.85) };
}

/** Synthesize a gentle non-intrusive chime via Web Audio API (zero audio asset files). */
export function playSoftChime(kind: "hand" | "timer") {
  try {
    if (localStorage.getItem("codeclass.wb.muted") === "true") return;
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const notes = kind === "hand" ? [659.25, 880] : [587.33, 587.33, 880];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, now + i * 0.14);
      gain.gain.setValueAtTime(0.0001, now + i * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.07, now + i * 0.14 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.14 + 0.28);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + i * 0.14);
      osc.stop(now + i * 0.14 + 0.3);
    });
    setTimeout(() => { void ctx.close().catch(() => {}); }, 1000);
  } catch {
    /* ignore autoplay restrictions */
  }
}

/** Upload a small preview thumbnail (PNG/WEBP) for `/whiteboard` cards. */
export async function uploadWhiteboardThumbnail(boardId: string, blob: Blob): Promise<string | null> {
  try {
    if (blob.size > 580_000) return null;
    const form = new FormData();
    form.append("file", blob, "thumb.png");
    const { data } = await api.post<{ thumbnailUrl: string }>(`/whiteboards/${encodeURIComponent(boardId)}/thumbnail`, form, {
      headers: { "Content-Type": "multipart/form-data" },
    });
    return data.thumbnailUrl;
  } catch {
    return null;
  }
}

export interface RenderedBoardPage {
  label: string;
  blob: Blob;
  width: number;
  height: number;
}

function canvasToBlob(canvas: HTMLCanvasElement, mimeType: string, quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Không xuất được ảnh trang bảng."))), mimeType, quality);
  });
}

/**
 * Render a whiteboard into sharp page images:
 * - When Frames (Slides) exist: 1 page per Frame in reading order.
 * - When freehand without Frames: automatically tiles tall (or ultra-wide) canvases into
 *   A4-proportioned overlapping pages so dense handwritten lessons stay crisp and readable.
 */
export async function renderBoardPagesToBlobs(opts: {
  title: string;
  elements: readonly any[];
  appState: any;
  files: any;
  mimeType?: "image/jpeg" | "image/png";
  quality?: number;
  maxWidthOrHeight?: number;
  maxPages?: number;
}): Promise<RenderedBoardPage[]> {
  const { exportToBlob, exportToCanvas, getCommonBounds } = await import("@excalidraw/excalidraw");
  const live = opts.elements.filter((el) => el && !el.isDeleted);
  if (live.length === 0) throw new Error("Bảng đang trống, chưa có gì để xuất.");

  const mimeType = opts.mimeType ?? "image/png";
  const quality = opts.quality ?? 0.92;
  const maxDim = opts.maxWidthOrHeight ?? 1800;
  const maxPages = opts.maxPages ?? 24;
  const bg = opts.appState?.viewBackgroundColor || "#ffffff";
  const baseApp = {
    ...opts.appState,
    exportWithDarkMode: false,
    exportBackground: true,
    viewBackgroundColor: bg,
  };

  const frames = live
    .filter((el) => el.type === "frame")
    .sort((a, b) => (Math.abs(a.y - b.y) > 120 ? a.y - b.y : a.x - b.x));

  const results: RenderedBoardPage[] = [];

  if (frames.length > 0) {
    const selected = frames.slice(0, maxPages);
    for (let i = 0; i < selected.length; i++) {
      const frame = selected[i];
      const fx1 = frame.x;
      const fy1 = frame.y;
      const fx2 = frame.x + frame.width;
      const fy2 = frame.y + frame.height;
      const inside = live.filter((el) => {
        if (el.id === frame.id) return false;
        if (el.frameId === frame.id) return true;
        const cx = el.x + (el.width || 0) / 2;
        const cy = el.y + (el.height || 0) / 2;
        return cx >= fx1 && cx <= fx2 && cy >= fy1 && cy <= fy2;
      });
      const blob = await exportToBlob({
        elements: [frame, ...inside],
        appState: baseApp,
        files: opts.files,
        mimeType,
        quality,
        maxWidthOrHeight: maxDim,
        exportPadding: 12,
      } as any);
      const dims = await getImageDimensions(blob);
      results.push({
        label: (frame as any).name || `Slide ${i + 1}`,
        blob,
        width: dims.width,
        height: dims.height,
      });
    }
    return results;
  }

  // Freehand board without Frames: measure overall bounds and tile into A4 pages if tall/wide
  const [minX, minY, maxX, maxY] = getCommonBounds(live as any);
  const contentW = Math.max(1, maxX - minX);
  const contentH = Math.max(1, maxY - minY);
  const isTall = contentH / contentW > 1.45 && contentH > 1100;
  const isWide = !isTall && contentW / contentH > 2.2 && contentW > 1600;

  if (!isTall && !isWide) {
    const blob = await exportToBlob({
      elements: live,
      appState: baseApp,
      files: opts.files,
      mimeType,
      quality,
      maxWidthOrHeight: maxDim,
      exportPadding: 32,
    } as any);
    const dims = await getImageDimensions(blob);
    results.push({ label: opts.title || "Bảng dạy học", blob, width: dims.width, height: dims.height });
    return results;
  }

  const pad = 36;
  const overlap = 64;
  const tiles: Array<{ x: number; y: number; w: number; h: number }> = [];
  if (isTall) {
    const tileW = contentW + pad * 2;
    const tileH = Math.max(820, Math.round(tileW * 1.414));
    const step = Math.max(240, tileH - overlap);
    for (let y = minY - pad; y < maxY + pad && tiles.length < maxPages; y += step) {
      tiles.push({ x: minX - pad, y, w: tileW, h: tileH });
      if (y + tileH >= maxY + pad) break;
    }
  } else {
    const tileH = contentH + pad * 2;
    const tileW = Math.max(1000, Math.round(tileH * 1.414));
    const step = Math.max(300, tileW - overlap);
    for (let x = minX - pad; x < maxX + pad && tiles.length < maxPages; x += step) {
      tiles.push({ x, y: minY - pad, w: tileW, h: tileH });
      if (x + tileW >= maxX + pad) break;
    }
  }

  // Precompute per-element bounding boxes once (handles negative freedraw point offsets accurately)
  const bounds = live.map((el) => {
    const [bx1, by1, bx2, by2] = getCommonBounds([el] as any);
    return { el, bx1, by1, bx2, by2 };
  });

  let pageNo = 1;
  for (const tile of tiles) {
    const tx2 = tile.x + tile.w;
    const ty2 = tile.y + tile.h;
    const intersecting = bounds
      .filter((b) => b.bx2 >= tile.x - 4 && b.bx1 <= tx2 + 4 && b.by2 >= tile.y - 4 && b.by1 <= ty2 + 4)
      .map((b) => b.el);
    if (intersecting.length === 0) continue;

    const [ix1, iy1, ix2, iy2] = getCommonBounds(intersecting as any);
    const iw = Math.max(1, ix2 - ix1);
    const ih = Math.max(1, iy2 - iy1);
    const outScale = maxDim / Math.max(tile.w, tile.h);
    const outW = Math.max(320, Math.round(tile.w * outScale));
    const outH = Math.max(240, Math.round(tile.h * outScale));

    const src = await exportToCanvas({
      elements: intersecting,
      appState: baseApp,
      files: opts.files,
      exportPadding: 0,
      maxWidthOrHeight: Math.min(3600, Math.max(outW, outH, Math.round(Math.max(iw, ih) * outScale))),
    } as any);

    const dst = document.createElement("canvas");
    dst.width = outW;
    dst.height = outH;
    const ctx = dst.getContext("2d");
    if (!ctx) continue;
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, outW, outH);
    ctx.drawImage(src, (ix1 - tile.x) * outScale, (iy1 - tile.y) * outScale, iw * outScale, ih * outScale);

    const blob = await canvasToBlob(dst, mimeType, quality);
    results.push({ label: `Trang ${pageNo}`, blob, width: outW, height: outH });
    pageNo += 1;
  }

  if (results.length === 0) {
    const blob = await exportToBlob({ elements: live, appState: baseApp, files: opts.files, mimeType, quality, maxWidthOrHeight: maxDim, exportPadding: 32 } as any);
    const dims = await getImageDimensions(blob);
    results.push({ label: opts.title || "Bảng dạy học", blob, width: dims.width, height: dims.height });
  }
  return results;
}

/**
 * Export Excalidraw slides (Frames) as a multi-page PDF (1 Frame = 1 page),
 * or automatically slice tall/wide freehand boards into A4-ratio PDF pages.
 * `jspdf` is loaded lazily on demand so it adds zero bytes to initial bundle load.
 */
export async function exportWhiteboardToPdf(opts: {
  title: string;
  elements: readonly any[];
  appState: any;
  files: any;
}): Promise<number> {
  const [{ jsPDF }, pages] = await Promise.all([
    import("jspdf"),
    renderBoardPagesToBlobs({
      ...opts,
      mimeType: "image/jpeg",
      quality: 0.92,
      maxWidthOrHeight: 1920,
      maxPages: 30,
    }),
  ]);

  let pdf: any = null;
  for (let i = 0; i < pages.length; i++) {
    const pg = pages[i];
    const dataUrl = await blobToDataUrl(pg.blob);
    const orientation = pg.width >= pg.height ? "landscape" : "portrait";
    const ptW = Math.round(Math.min(1190, Math.max(420, pg.width * 0.55)));
    const ptH = Math.round((pg.height / Math.max(1, pg.width)) * ptW);
    if (!pdf) {
      pdf = new jsPDF({ orientation, unit: "pt", format: [ptW, ptH], compress: true });
    } else {
      pdf.addPage([ptW, ptH], orientation);
    }
    pdf.addImage(dataUrl, "JPEG", 0, 0, ptW, ptH, undefined, "FAST");
  }

  const safeName = (opts.title || "codeclass-whiteboard").replace(/[\\/:*?"<>|]+/g, "_").trim() || "whiteboard";
  pdf.save(`${safeName}.pdf`);
  return pages.length;
}
