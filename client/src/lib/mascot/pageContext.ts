export interface VisibleCodeLine {
  line: number;
  text: string;
}

export interface CodeLineAnchor {
  line: number;
  /** Viewport rect of the full visible line row inside the editor. */
  rowLeft: number;
  rowTop: number;
  rowWidth: number;
  rowHeight: number;
  /** Approximate viewport X right after the last non-space character on the line. */
  textEndX: number;
  /** Viewport rect of the editor container for clamping. */
  editorLeft: number;
  editorRight: number;
  editorTop: number;
  editorBottom: number;
}

export interface CapturedPageContext {
  route: string;
  pageTitle: string;
  pageSnippet: string;
  language?: string;
  visibleLines: VisibleCodeLine[];
  errorSnippet?: string;
}

function cleanText(raw: string): string {
  return raw.replace(/\u00a0/g, " ").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
}

function findPrimaryMonaco(): HTMLElement | null {
  const editors = Array.from(document.querySelectorAll<HTMLElement>("main .monaco-editor"));
  const visible = editors.filter((el) => {
    const r = el.getBoundingClientRect();
    return r.width >= 160 && r.height >= 80 && r.bottom > 70 && r.top < window.innerHeight - 20;
  });
  if (!visible.length) return null;
  // Prefer an editable Monaco editor over a read-only sample preview
  const editable = visible.find((el) => {
    const ta = el.querySelector<HTMLTextAreaElement>("textarea.inputarea");
    return ta && !ta.readOnly && ta.getAttribute("aria-readonly") !== "true";
  });
  if (editable) return editable;
  // Otherwise pick the largest visible Monaco instance
  return visible.sort((a, b) => {
    const ra = a.getBoundingClientRect();
    const rb = b.getBoundingClientRect();
    return rb.width * rb.height - ra.width * ra.height;
  })[0];
}

function detectMonacoLanguage(editorEl: HTMLElement): string | undefined {
  const attr =
    editorEl.dataset.modeId ||
    editorEl.getAttribute("data-mode-id") ||
    editorEl.querySelector<HTMLElement>("[data-mode-id]")?.getAttribute("data-mode-id");
  if (attr) return attr.slice(0, 24);
  try {
    const monaco = (window as unknown as { monaco?: { editor?: { getModels?: () => Array<{ getLanguageId?: () => string }> } } }).monaco;
    const models = monaco?.editor?.getModels?.();
    if (models && models.length) {
      const lang = models[models.length - 1]?.getLanguageId?.();
      if (lang && lang !== "plaintext") return lang.slice(0, 24);
    }
  } catch {
    /* ignore */
  }
  return undefined;
}

function readMonacoVisibleLines(editorEl: HTMLElement): VisibleCodeLine[] {
  const er = editorEl.getBoundingClientRect();
  const minY = Math.max(er.top, 60);
  const maxY = Math.min(er.bottom, window.innerHeight - 10);

  const numEls = Array.from(editorEl.querySelectorAll<HTMLElement>(".line-numbers"))
    .map((el) => ({ num: Number.parseInt((el.textContent || "").trim(), 10), top: el.getBoundingClientRect().top }))
    .filter((item) => Number.isFinite(item.num) && item.num >= 1 && item.top >= minY - 4 && item.top <= maxY + 4);

  const lineEls = Array.from(editorEl.querySelectorAll<HTMLElement>(".view-lines .view-line")).map((el) => ({
    top: el.getBoundingClientRect().top,
    text: (el.textContent || "").replace(/\u00a0/g, " "),
  }));

  const map = new Map<number, string>();
  for (const n of numEls) {
    const match = lineEls.find((l) => Math.abs(l.top - n.top) <= 4);
    if (match && !map.has(n.num)) {
      map.set(n.num, match.text.slice(0, 180));
    }
  }

  return Array.from(map.entries())
    .sort((a, b) => a[0] - b[0])
    .slice(0, 80)
    .map(([line, text]) => ({ line, text }));
}

function readCodeMirrorVisibleLines(): VisibleCodeLine[] {
  const cm = document.querySelector<HTMLElement>("main .cm-editor");
  if (!cm) return [];
  const cr = cm.getBoundingClientRect();
  if (cr.width < 160 || cr.height < 80) return [];
  const nums = Array.from(cm.querySelectorAll<HTMLElement>(".cm-lineNumbers .cm-gutterElement"))
    .map((el) => ({ num: Number.parseInt((el.textContent || "").trim(), 10), top: el.getBoundingClientRect().top }))
    .filter((x) => Number.isFinite(x.num) && x.num >= 1);
  const lines = Array.from(cm.querySelectorAll<HTMLElement>(".cm-content .cm-line")).map((el) => ({
    top: el.getBoundingClientRect().top,
    text: (el.textContent || "").replace(/\u00a0/g, " "),
  }));
  const out: VisibleCodeLine[] = [];
  for (const n of nums) {
    if (n.top < 60 || n.top > window.innerHeight - 10) continue;
    const match = lines.find((l) => Math.abs(l.top - n.top) <= 4);
    if (match) out.push({ line: n.num, text: match.text.slice(0, 180) });
    if (out.length >= 80) break;
  }
  return out;
}

function readVisibleErrorSnippet(): string | undefined {
  const main = document.querySelector("main");
  if (!main) return undefined;
  const parts: string[] = [];
  let total = 0;

  // Combine adjacent stderr lines first so multi-line compiler/runtime tracebacks stay intact.
  const stderrEls = main.querySelectorAll<HTMLElement>('[data-kind="stderr"]');
  const stderrLines: string[] = [];
  for (const el of stderrEls) {
    if (el.closest(".monaco-editor, .cm-editor, .mw-actor, [aria-hidden='true']")) continue;
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0 || r.bottom < 60 || r.top > window.innerHeight) continue;
    const txt = cleanText(el.innerText || "");
    if (txt) stderrLines.push(txt);
    if (stderrLines.length >= 12) break;
  }
  if (stderrLines.length > 0) {
    const joined = stderrLines.join("\n").slice(0, 320);
    parts.push(joined);
    total += joined.length;
  }

  const candidates = main.querySelectorAll<HTMLElement>(
    'pre, [class*="text-red"], [class*="text-rose"], [class*="text-destructive"]',
  );
  const errRe =
    /(error|lỗi|exception|traceback|syntax|wrong|wa|tle|mle|rte|expected|undefined|sai|timeout|fail|segmentation|warning|chưa khớp|biên dịch|quá thời gian|quá bộ nhớ)/i;
  for (const el of candidates) {
    if (el.hasAttribute("data-kind") && el.getAttribute("data-kind") === "stderr") continue;
    if (el.closest(".monaco-editor, .cm-editor, .mw-actor, [aria-hidden='true']")) continue;
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0 || r.bottom < 60 || r.top > window.innerHeight) continue;
    const txt = cleanText(el.innerText || "");
    if (!txt || txt.length < 4) continue;
    if (!errRe.test(txt)) continue;
    const slice = txt.slice(0, Math.min(260, 400 - total));
    if (!slice) break;
    parts.push(slice);
    total += slice.length;
    if (total >= 360) break;
  }
  return parts.length ? parts.join("\n").slice(0, 400) : undefined;
}

function readVisiblePageSnippet(): string {
  const main = document.querySelector("main");
  if (!main) return "";
  const nodes = main.querySelectorAll<HTMLElement>("h1, h2, h3, p, li, .prose");
  const seen = new Set<string>();
  const parts: string[] = [];
  let total = 0;
  for (const el of nodes) {
    if (el.closest(".monaco-editor, .cm-editor, .mw-actor, [aria-hidden='true'], [data-mascot-ignore='true'], input, textarea")) {
      continue;
    }
    // Skip parents whose children we already captured if it's a huge container
    if (el.classList.contains("prose") && el.querySelector("p, li")) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 20 || r.height < 8 || r.bottom < 60 || r.top > window.innerHeight + 120) continue;
    const txt = cleanText(el.innerText || "");
    if (!txt || txt.length < 3 || seen.has(txt)) continue;
    seen.add(txt);
    const slice = txt.slice(0, Math.min(280, 1400 - total));
    parts.push(slice);
    total += slice.length + 1;
    if (total >= 1350) break;
  }
  return parts.join("\n").slice(0, 1400);
}

/**
 * Captures a compact, privacy-safe snapshot of what the user is currently viewing on screen.
 * Only reads visible text inside `<main>` and visible numbered editor lines (never passwords/secrets).
 */
export function capturePageContext(route: string): CapturedPageContext {
  const monaco = findPrimaryMonaco();
  let visibleLines: VisibleCodeLine[] = [];
  let language: string | undefined;

  if (monaco) {
    visibleLines = readMonacoVisibleLines(monaco);
    language = detectMonacoLanguage(monaco);
  } else {
    visibleLines = readCodeMirrorVisibleLines();
  }

  const h1 = document.querySelector<HTMLElement>("main h1, header h1, header [data-topbar-title]");
  const pageTitle = cleanText(h1?.innerText || document.title || route).slice(0, 100);
  const pageSnippet = readVisiblePageSnippet();
  const errorSnippet = readVisibleErrorSnippet();

  return {
    route: route.slice(0, 160),
    pageTitle,
    pageSnippet,
    language,
    visibleLines,
    errorSnippet,
  };
}

/**
 * Finds the exact visible viewport coordinates of a given 1-based line number inside Monaco or CodeMirror.
 */
export function findCodeLineAnchor(lineNumber: number): CodeLineAnchor | null {
  if (!Number.isFinite(lineNumber) || lineNumber < 1) return null;
  const targetStr = String(Math.round(lineNumber));

  const monaco = findPrimaryMonaco();
  if (monaco) {
    const er = monaco.getBoundingClientRect();
    const numEl = Array.from(monaco.querySelectorAll<HTMLElement>(".line-numbers")).find(
      (el) => (el.textContent || "").trim() === targetStr,
    );
    if (!numEl) return null;
    const nr = numEl.getBoundingClientRect();
    if (nr.height === 0 || nr.top < Math.max(er.top, 60) || nr.bottom > Math.min(er.bottom, window.innerHeight - 8)) {
      return null;
    }
    const viewLine = Array.from(monaco.querySelectorAll<HTMLElement>(".view-lines .view-line")).find(
      (el) => Math.abs(el.getBoundingClientRect().top - nr.top) <= 4,
    );
    const linesBox = monaco.querySelector<HTMLElement>(".view-lines");
    const lbr = linesBox?.getBoundingClientRect();
    const span = viewLine?.querySelector<HTMLElement>("span");
    const sr = span?.getBoundingClientRect();
    const rowLeft = lbr ? lbr.left : nr.right + 8;
    const rowWidth = lbr ? Math.min(lbr.width, er.right - rowLeft - 8) : Math.max(80, er.right - rowLeft - 8);
    const textEndX = sr && sr.width > 0 ? Math.min(er.right - 16, sr.right) : rowLeft + 60;
    return {
      line: Math.round(lineNumber),
      rowLeft,
      rowTop: nr.top,
      rowWidth,
      rowHeight: Math.max(16, nr.height),
      textEndX,
      editorLeft: er.left,
      editorRight: er.right,
      editorTop: er.top,
      editorBottom: er.bottom,
    };
  }

  const cm = document.querySelector<HTMLElement>("main .cm-editor");
  if (cm) {
    const cr = cm.getBoundingClientRect();
    const numEl = Array.from(cm.querySelectorAll<HTMLElement>(".cm-lineNumbers .cm-gutterElement")).find(
      (el) => (el.textContent || "").trim() === targetStr,
    );
    if (!numEl) return null;
    const nr = numEl.getBoundingClientRect();
    if (nr.height === 0 || nr.top < Math.max(cr.top, 60) || nr.bottom > Math.min(cr.bottom, window.innerHeight - 8)) {
      return null;
    }
    const cmLine = Array.from(cm.querySelectorAll<HTMLElement>(".cm-content .cm-line")).find(
      (el) => Math.abs(el.getBoundingClientRect().top - nr.top) <= 4,
    );
    const lr = cmLine?.getBoundingClientRect();
    const rowLeft = lr ? lr.left : nr.right + 6;
    const rowWidth = lr ? lr.width : Math.max(80, cr.right - rowLeft - 8);
    return {
      line: Math.round(lineNumber),
      rowLeft,
      rowTop: nr.top,
      rowWidth,
      rowHeight: Math.max(16, nr.height),
      textEndX: Math.min(cr.right - 16, rowLeft + Math.min(rowWidth, ((cmLine?.textContent || "").trimEnd().length || 8) * 8)),
      editorLeft: cr.left,
      editorRight: cr.right,
      editorTop: cr.top,
      editorBottom: cr.bottom,
    };
  }

  return null;
}

/** Finds a visible heading or card element matching a short text snippet so the mascot can hop near it. */
export function findTextTargetElement(snippet: string | undefined): HTMLElement | null {
  const q = (snippet || "").trim().toLowerCase();
  if (q.length < 3) return null;
  const main = document.querySelector("main");
  if (!main) return null;
  const els = main.querySelectorAll<HTMLElement>("h1, h2, h3, button, a, p, section");
  for (const el of els) {
    if (el.closest(".monaco-editor, .cm-editor, .mw-actor, [aria-hidden='true']")) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 20 || r.height < 10 || r.top < 78 || r.bottom > window.innerHeight - 24) continue;
    const txt = (el.innerText || "").toLowerCase();
    if (txt.includes(q)) {
      return (el.closest("section.rounded-xl, div.rounded-xl.border, div.rounded-2xl.border") as HTMLElement | null) ?? el;
    }
  }
  return null;
}
