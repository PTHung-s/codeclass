import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import Editor, { DiffEditor, type OnMount } from "@monaco-editor/react";
import {
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardPaste,
  Columns2,
  Copy,
  Eye,
  FileCode2,
  Lightbulb,
  Loader2,
  LockOpen,
  Maximize2,
  Minimize2,
  Minus,
  PanelRightClose,
  Play,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Terminal as TerminalIcon,
  Trash2,
  WrapText,
  X,
  XCircle,
} from "lucide-react";
import { useAuthContext } from "../../contexts/AuthContext";
import { dispatchMascotEvent } from "../../contexts/MascotContext";
import { useDarkMode } from "../../hooks/useDarkMode";
import { reportRecordingRun } from "../../hooks/useSessionRecorder";
import api from "../../lib/api";
import { diagnoseCodeError } from "../../lib/codeErrorHints";
import { openInCodeLab } from "../../lib/codeLabBridge";
import { runCode as executeCode, type SupportedLanguage } from "../../lib/codeRunner";
import { clearLiveEditor, publishLiveEditor } from "../../lib/liveEditorBridge";
import { cn } from "../../lib/utils";

export interface LessonMistakeItem {
  title?: string;
  description?: string;
  wrongCode?: string;
  correctCode?: string;
  wrongTerminalNote?: string;
}

export interface LessonIdeCodePayload {
  mode: "code";
  /** Stable identifier of the originating block/exercise so article cards can show active state */
  sourceId?: string;
  title: string;
  fileName?: string;
  code: string;
  stdin?: string;
  expectedOutput?: string;
  readOnly?: boolean;
  highlightLines?: number[];
  revealAfterRun?: boolean;
  saveKey?: string;
  recordAs?: { lessonId: string; challengeKey: string; title?: string };
  language?: string;
  badge?: string;
}

export interface LessonIdeDiffPayload {
  mode: "diff";
  sourceId?: string;
  title: string;
  mistakes: LessonMistakeItem[];
  selectedIdx: number;
  language?: string;
}

export type LessonIdePayload = LessonIdeCodePayload | LessonIdeDiffPayload;

interface LessonIdePanelProps {
  payload: LessonIdePayload;
  onClose: () => void;
  onSelectPayload: (next: LessonIdePayload) => void;
  wide?: boolean;
  onToggleWide?: () => void;
  isMobile?: boolean;
}

const STORAGE_FONT_SIZE = "codeclass.lessonIde.fontSize";
const STORAGE_WORD_WRAP = "codeclass.lessonIde.wordWrap";
const STORAGE_CONSOLE_H = "codeclass.lessonIde.consoleH";

function normalizeLang(language?: string): SupportedLanguage {
  const raw = (language || "python").toLowerCase();
  return raw === "cpp" || raw === "c++" || raw === "c" ? "cpp" : "python";
}

function normalizeJudgeOutput(text: string): string {
  return text
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((line) => line.trimEnd())
    .join("\n")
    .trim();
}

function formatDuration(ms: number) {
  return ms >= 1000 ? `${(ms / 1000).toFixed(2)}s` : `${ms}ms`;
}

function slugFileName(title: string, lang: SupportedLanguage): string {
  const ext = lang === "cpp" ? "cpp" : "py";
  const cleaned = title
    .replace(/\bc\+\+/gi, "")
    .replace(/\bpython\s*3?\b/gi, "");
  const slug = cleaned
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 26);
  return `${slug || "main"}.${ext}`;
}

function formatHighlightRange(lines?: number[]): string | null {
  if (!lines || lines.length === 0) return null;
  const sorted = [...new Set(lines)].sort((a, b) => a - b);
  if (sorted.length === 1) return `Dòng ${sorted[0]}`;
  const isContiguous = sorted.every((v, idx) => idx === 0 || v === sorted[idx - 1] + 1);
  if (isContiguous) return `Dòng ${sorted[0]}–${sorted[sorted.length - 1]}`;
  return `Dòng ${sorted.slice(0, 5).join(", ")}${sorted.length > 5 ? "…" : ""}`;
}

function parseErrorDiagnostics(lang: SupportedLanguage, stderrText: string): Array<{ line: number; col: number; message: string }> {
  const results: Array<{ line: number; col: number; message: string }> = [];
  if (!stderrText) return results;

  if (lang === "cpp") {
    const regex = /(?:your code|main\.cpp|<stdin>):(\d+)(?::(\d+))?:\s*(?:fatal\s+)?error:\s*(.+)/gi;
    let match: RegExpExecArray | null;
    while ((match = regex.exec(stderrText)) !== null) {
      const line = Number(match[1]);
      const col = Number(match[2] || "1");
      if (Number.isFinite(line) && line >= 1) {
        results.push({ line, col: Math.max(1, col), message: match[3].trim() });
      }
    }
  } else {
    const lines = stderrText.split("\n");
    let lastLine: number | null = null;
    for (const raw of lines) {
      const m = raw.match(/line\s+(\d+)/i);
      if (m) lastLine = Number(m[1]);
    }
    if (lastLine && Number.isFinite(lastLine) && lastLine >= 1) {
      const errMsg = [...lines].reverse().find((l) => l.trim().length > 0) || "Lỗi Python";
      results.push({ line: lastLine, col: 1, message: errMsg.trim() });
    }
  }
  return results;
}

function codeNeedsInput(src: string, lang: SupportedLanguage): boolean {
  if (lang === "cpp") return /\b(cin\s*>>|getline\s*\(|scanf\s*\()/.test(src);
  return /\binput\s*\(/.test(src);
}

function isPoisonedPythonScratchForCpp(saved: string): boolean {
  return saved.includes("# Sân khấu code") && saved.includes('print("Xin chào!")');
}

export default function LessonIdePanel({
  payload,
  onClose,
  onSelectPayload,
  wide = false,
  onToggleWide,
  isMobile = false,
}: LessonIdePanelProps) {
  if (payload.mode === "diff") {
    return (
      <DiffIdeMode
        payload={payload}
        onClose={onClose}
        onSelectPayload={onSelectPayload}
        wide={wide}
        onToggleWide={onToggleWide}
        isMobile={isMobile}
      />
    );
  }

  return (
    <CodeIdeMode
      key={`${payload.sourceId || payload.title}-${payload.language || "py"}-${payload.saveKey || ""}`}
      payload={payload}
      onClose={onClose}
      wide={wide}
      onToggleWide={onToggleWide}
      isMobile={isMobile}
    />
  );
}

/* ═══════════════════════════════════════════════════════════════════════════
   CODE MODE — Full CodeLab-grade IDE panel
   ═══════════════════════════════════════════════════════════════════════════ */
function CodeIdeMode({
  payload,
  onClose,
  wide,
  onToggleWide,
  isMobile,
}: {
  payload: LessonIdeCodePayload;
  onClose: () => void;
  wide: boolean;
  onToggleWide?: () => void;
  isMobile: boolean;
}) {
  const { user } = useAuthContext();
  const { dark } = useDarkMode();
  const navigate = useNavigate();
  const userId = user?.id || "guest";

  const runLanguage = normalizeLang(payload.language);
  const isCpp = runLanguage === "cpp";
  const monacoLanguage = isCpp ? "cpp" : "python";
  const storageKey = payload.saveKey ? `pyrunner_${userId}_${payload.saveKey}` : null;
  const initialCode = payload.code || "";
  const initialStdin = payload.stdin || "";

  const [code, setCode] = useState<string>(() => {
    if (storageKey) {
      try {
        const saved = localStorage.getItem(storageKey);
        if (saved !== null) {
          if (isCpp && isPoisonedPythonScratchForCpp(saved)) {
            localStorage.removeItem(storageKey);
          } else {
            return saved;
          }
        }
      } catch {
        /* ignore */
      }
    }
    return initialCode;
  });

  const [unlockedReadOnly, setUnlockedReadOnly] = useState(false);
  const effectiveReadOnly = Boolean(payload.readOnly) && !unlockedReadOnly;

  const [userInput, setUserInput] = useState(initialStdin);
  const [output, setOutput] = useState("");
  const [runStatus, setRunStatus] = useState<"idle" | "running" | "success" | "error">("idle");
  const [verdict, setVerdict] = useState<"pass" | "fail" | null>(null);
  const [durationMs, setDurationMs] = useState<number | null>(null);
  const [hasRun, setHasRun] = useState(false);

  const [consoleTab, setConsoleTab] = useState<"output" | "stdin" | "expected">(() =>
    initialStdin.trim() && !payload.revealAfterRun ? "output" : "output",
  );
  const [consoleH, setConsoleH] = useState<number>(() => {
    const n = Number(localStorage.getItem(STORAGE_CONSOLE_H));
    return Number.isFinite(n) && n >= 120 && n <= 440 ? n : 205;
  });
  const [consoleCollapsed, setConsoleCollapsed] = useState(false);

  const [fontSize, setFontSize] = useState<number>(() => {
    const n = Number(localStorage.getItem(STORAGE_FONT_SIZE));
    return Number.isFinite(n) && n >= 12 && n <= 19 ? n : 13;
  });
  const [wordWrap, setWordWrap] = useState<boolean>(() => {
    const saved = localStorage.getItem(STORAGE_WORD_WRAP);
    return saved === null ? true : saved === "true";
  });
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedOut, setCopiedOut] = useState(false);
  const [cursorPos, setCursorPos] = useState({ line: 1, col: 1 });
  const [savedPulse, setSavedPulse] = useState(false);

  const editorRef = useRef<Parameters<OnMount>[0] | null>(null);
  const monacoRef = useRef<Parameters<OnMount>[1] | null>(null);
  const decorationsRef = useRef<{ clear: () => void } | null>(null);
  const runCodeRef = useRef<() => Promise<void>>(async () => {});

  // Reset when exact payload code changes while mounted under same key
  useEffect(() => {
    setUnlockedReadOnly(false);
    setUserInput(initialStdin);
    setOutput("");
    setRunStatus("idle");
    setVerdict(null);
    setDurationMs(null);
    setHasRun(false);
    setConsoleTab("output");
    if (storageKey) {
      try {
        const saved = localStorage.getItem(storageKey);
        if (saved !== null && !(isCpp && isPoisonedPythonScratchForCpp(saved))) {
          setCode(saved);
          return;
        }
      } catch {
        /* ignore */
      }
    }
    setCode(initialCode);
  }, [initialCode, initialStdin, storageKey, isCpp]);

  useEffect(() => {
    try { localStorage.setItem(STORAGE_FONT_SIZE, String(fontSize)); } catch { /* ignore */ }
  }, [fontSize]);
  useEffect(() => {
    try { localStorage.setItem(STORAGE_WORD_WRAP, String(wordWrap)); } catch { /* ignore */ }
  }, [wordWrap]);
  useEffect(() => {
    try { localStorage.setItem(STORAGE_CONSOLE_H, String(consoleH)); } catch { /* ignore */ }
  }, [consoleH]);

  // Publish live editor state for teacher monitor
  useEffect(() => {
    if (code.trim()) {
      publishLiveEditor({
        code,
        language: runLanguage,
        label: payload.title || "Code bài học",
        source: "lesson",
      });
    }
    return () => clearLiveEditor("lesson");
  }, [code, runLanguage, payload.title]);

  const applyHighlightLines = useCallback(() => {
    const editor = editorRef.current;
    const monaco = monacoRef.current;
    if (!editor || !monaco) return;
    decorationsRef.current?.clear();
    if (payload.highlightLines && payload.highlightLines.length > 0) {
      const model = editor.getModel();
      const maxLine = model?.getLineCount() || 9999;
      const decorations = payload.highlightLines
        .filter((line) => line >= 1 && line <= maxLine)
        .map((line) => ({
          range: new monaco.Range(line, 1, line, 1),
          options: {
            isWholeLine: true,
            className: "highlight-line-yellow",
            glyphMarginClassName: "highlight-glyph-yellow",
          },
        }));
      decorationsRef.current = editor.createDecorationsCollection(decorations);
    }
  }, [payload.highlightLines]);

  useEffect(() => {
    applyHighlightLines();
  }, [applyHighlightLines, code]);

  const applyDiagnostics = useCallback((lang: SupportedLanguage, stderrText: string) => {
    const editor = editorRef.current;
    const monaco = monacoRef.current;
    const model = editor?.getModel();
    if (!editor || !monaco || !model) return;

    const diagnostics = parseErrorDiagnostics(lang, stderrText);
    const maxLine = model.getLineCount();
    const markers = diagnostics.map((d) => {
      const safeLine = Math.min(maxLine, Math.max(1, d.line));
      const lineLen = model.getLineMaxColumn(safeLine);
      return {
        severity: monaco.MarkerSeverity.Error,
        message: d.message,
        startLineNumber: safeLine,
        startColumn: Math.min(d.col, lineLen),
        endLineNumber: safeLine,
        endColumn: lineLen,
      };
    });
    monaco.editor.setModelMarkers(model, "lesson-ide-runner", markers);
  }, []);

  const clearDiagnostics = useCallback(() => {
    const monaco = monacoRef.current;
    const model = editorRef.current?.getModel();
    if (monaco && model) {
      monaco.editor.setModelMarkers(model, "lesson-ide-runner", []);
    }
  }, []);

  const jumpToLine = useCallback((lineNumber: number) => {
    const editor = editorRef.current;
    if (!editor) return;
    const model = editor.getModel();
    const safeLine = model ? Math.min(model.getLineCount(), Math.max(1, lineNumber)) : lineNumber;
    editor.revealLineInCenter(safeLine);
    editor.setPosition({ lineNumber: safeLine, column: 1 });
    editor.focus();
  }, []);

  const handleCodeChange = useCallback(
    (val: string | undefined) => {
      const v = val ?? "";
      setCode(v);
      clearDiagnostics();
      if (storageKey) {
        try {
          localStorage.setItem(storageKey, v);
          setSavedPulse(true);
          window.setTimeout(() => setSavedPulse(false), 900);
        } catch {
          /* ignore */
        }
      }
    },
    [storageKey, clearDiagnostics],
  );

  const handleRun = useCallback(async () => {
    if (!code.trim() || runStatus === "running") return;
    setRunStatus("running");
    setVerdict(null);
    setOutput("");
    setDurationMs(null);
    setConsoleCollapsed(false);
    setConsoleTab("output");
    clearDiagnostics();
    if (payload.revealAfterRun) setHasRun(true);

    const res = await executeCode(runLanguage, code.trim(), userInput);
    const combined =
      [res.stdout, res.stderr].filter(Boolean).join(res.stdout && res.stderr ? "\n" : "") ||
      res.output;
    const outText = combined || "(không có output)";
    setOutput(outText);
    setDurationMs(typeof res.durationMs === "number" ? res.durationMs : null);
    setRunStatus(res.status === "success" ? "success" : "error");

    if (res.stderr || res.status !== "success") {
      applyDiagnostics(runLanguage, res.stderr || res.output || "");
    }

    let graded: boolean | null = null;
    if (payload.expectedOutput !== undefined) {
      const ok =
        res.status === "success" &&
        normalizeJudgeOutput(res.stdout) === normalizeJudgeOutput(payload.expectedOutput);
      graded = ok;
      setVerdict(ok ? "pass" : "fail");
      dispatchMascotEvent({ type: ok ? "ac" : "wa" });
    } else {
      dispatchMascotEvent({ type: "code_run", ok: res.status === "success" });
    }

    if (payload.recordAs?.lessonId && payload.recordAs?.challengeKey) {
      api
        .post("/challenge-attempts", {
          lessonId: payload.recordAs.lessonId,
          challengeKey: payload.recordAs.challengeKey,
          title: payload.recordAs.title || payload.title,
          language: runLanguage,
          code: code.trim(),
          passed: graded,
        })
        .catch(() => {});
    }

    reportRecordingRun(payload.title || "Code bài học", graded, code.trim());
  }, [
    code,
    runStatus,
    clearDiagnostics,
    payload,
    runLanguage,
    userInput,
    applyDiagnostics,
  ]);

  useEffect(() => {
    runCodeRef.current = handleRun;
  }, [handleRun]);

  // Keyboard Ctrl+Enter outside Monaco
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
        if ((e.target as HTMLElement | null)?.closest?.(".monaco-editor")) return;
        e.preventDefault();
        void runCodeRef.current();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const handleReset = useCallback(() => {
    setCode(initialCode);
    setUserInput(initialStdin);
    setOutput("");
    setVerdict(null);
    setRunStatus("idle");
    setDurationMs(null);
    clearDiagnostics();
    if (storageKey) {
      try { localStorage.removeItem(storageKey); } catch { /* ignore */ }
    }
  }, [initialCode, initialStdin, storageKey, clearDiagnostics]);

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 1500);
    } catch {
      /* ignore */
    }
  };

  const handleCopyOutput = async () => {
    if (!output) return;
    try {
      await navigator.clipboard.writeText(output);
      setCopiedOut(true);
      window.setTimeout(() => setCopiedOut(false), 1500);
    } catch {
      /* ignore */
    }
  };

  const onConsoleResizeStart = (e: React.PointerEvent) => {
    e.preventDefault();
    const startY = e.clientY;
    const startH = consoleCollapsed ? 180 : consoleH;
    const onMove = (ev: PointerEvent) => {
      const delta = startY - ev.clientY;
      const maxAllowed = Math.max(220, Math.floor(window.innerHeight * 0.56));
      const next = Math.min(maxAllowed, Math.max(110, startH + delta));
      setConsoleH(next);
      setConsoleCollapsed(false);
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
  };

  const onEditorMount: OnMount = (editor, monaco) => {
    editorRef.current = editor;
    monacoRef.current = monaco;
    editor.updateOptions({ tabFocusMode: false });
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter, () => {
      void runCodeRef.current();
    });
    editor.onDidChangeCursorPosition((ev) => {
      setCursorPos({ line: ev.position.lineNumber, col: ev.position.column });
    });
    applyHighlightLines();
  };

  const isDirty = !effectiveReadOnly && initialCode.length > 0 && code !== initialCode;
  const hasChallenge = payload.expectedOutput !== undefined;
  const fileName = payload.fileName || slugFileName(payload.title, runLanguage);
  const lineCount = useMemo(() => Math.max(1, code.split("\n").length), [code]);
  const highlightLabel = useMemo(() => formatHighlightRange(payload.highlightLines), [payload.highlightLines]);
  const errorHint = useMemo(() => (output ? diagnoseCodeError(output, runLanguage, code) : null), [output, runLanguage, code]);
  const errorDiag = useMemo(
    () => (runStatus === "error" && output ? parseErrorDiagnostics(runLanguage, output)[0] : undefined),
    [runStatus, output, runLanguage],
  );
  const needsStdin = useMemo(() => codeNeedsInput(code, runLanguage), [code, runLanguage]);
  const hideExpectedSpoiler = Boolean(payload.revealAfterRun && !hasRun);

  const statusPill = useMemo(() => {
    if (runStatus === "running") {
      return { text: "Đang chạy…", dot: "bg-emerald-500 animate-pulse", cls: "text-emerald-600 dark:text-emerald-400" };
    }
    if (verdict === "pass") {
      return {
        text: `Chính xác${durationMs !== null ? ` · ${formatDuration(durationMs)}` : ""}`,
        dot: "bg-emerald-500",
        cls: "text-emerald-600 dark:text-emerald-400",
      };
    }
    if (verdict === "fail") {
      return {
        text: `Chưa khớp${durationMs !== null ? ` · ${formatDuration(durationMs)}` : ""}`,
        dot: "bg-rose-500",
        cls: "text-rose-600 dark:text-rose-400",
      };
    }
    if (runStatus === "success") {
      return {
        text: `Hoàn thành${durationMs !== null ? ` · ${formatDuration(durationMs)}` : ""}`,
        dot: "bg-emerald-500",
        cls: "text-emerald-600 dark:text-emerald-400",
      };
    }
    if (runStatus === "error") {
      return { text: "Có lỗi", dot: "bg-rose-500", cls: "text-rose-600 dark:text-rose-400" };
    }
    return { text: "Sẵn sàng", dot: "bg-zinc-400/80 dark:bg-zinc-500", cls: "text-muted-foreground" };
  }, [runStatus, verdict, durationMs]);

  return (
    <div className="flex h-full min-h-0 w-full flex-col overflow-hidden bg-background text-foreground">
      {/* ── Top CodeLab-style IDE Toolbar ── */}
      <header className="flex min-h-10 shrink-0 items-center justify-between gap-2 border-b border-border bg-muted/40 px-2.5 py-1 dark:bg-[#14171f]">
        <div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-hidden">
          <div className="inline-flex h-7 min-w-0 max-w-[200px] items-center gap-1.5 rounded-[6px] border border-border bg-card px-2 font-mono text-xs text-foreground shadow-sm dark:bg-zinc-800/90">
            <FileCode2 className="size-3.5 shrink-0 text-primary" />
            <span className="truncate">{fileName}</span>
          </div>
          <span className="shrink-0 rounded-[5px] border border-border bg-background/80 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-muted-foreground dark:bg-zinc-900/90">
            {isCpp ? "C++17" : "Python 3"}
          </span>
          {payload.badge && (
            <span className="hidden shrink-0 rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-semibold text-primary sm:inline-flex">
              {payload.badge}
            </span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {/* Primary Emerald Run / Check CTA (matches CodeLab) */}
          <button
            type="button"
            onClick={() => void handleRun()}
            disabled={runStatus === "running" || !code.trim()}
            title="Chạy code (Ctrl+Enter)"
            className="inline-flex h-7 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[6px] bg-emerald-600 px-2.5 text-xs font-medium text-white shadow-sm transition-colors hover:bg-emerald-500 active:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {runStatus === "running" ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : hasChallenge && !effectiveReadOnly ? (
              <CheckCircle2 className="size-3.5" />
            ) : (
              <Play className="size-3 fill-current" />
            )}
            <span>{runStatus === "running" ? "Đang chạy" : hasChallenge && !effectiveReadOnly ? "Kiểm tra" : "Chạy"}</span>
            <kbd className="hidden shrink-0 items-center rounded bg-white/15 px-1 py-0.5 font-sans text-[10px] leading-none text-white/90 xl:inline-flex">
              Ctrl+↵
            </kbd>
          </button>

          <div className="mx-0.5 h-4 w-px bg-border" />

          <button
            type="button"
            onClick={() => void handleCopyCode()}
            title="Sao chép code"
            aria-label="Sao chép code"
            className="inline-flex size-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            {copiedCode ? <Check className="size-3.5 text-emerald-500" /> : <Copy className="size-3.5" />}
          </button>

          {isDirty && (
            <button
              type="button"
              onClick={handleReset}
              title="Khôi phục code mẫu gốc"
              aria-label="Khôi phục code gốc"
              className="inline-flex size-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              <RotateCcw className="size-3.5" />
            </button>
          )}

          {/* Editor Settings & Open in Code Lab Popover */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setSettingsOpen((v) => !v)}
              title="Tùy chỉnh trình code"
              aria-label="Tùy chỉnh trình code"
              className={cn(
                "inline-flex size-7 items-center justify-center rounded-md transition-colors",
                settingsOpen ? "bg-muted text-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
            >
              <SlidersHorizontal className="size-3.5" />
            </button>

            {settingsOpen && (
              <>
                <div className="fixed inset-0 z-40" onClick={() => setSettingsOpen(false)} />
                <div className="absolute right-0 top-full z-50 mt-1.5 w-56 rounded-lg border border-border bg-popover p-2 text-popover-foreground shadow-lg">
                  <div className="flex items-center justify-between px-2 py-1.5 text-xs">
                    <span className="font-medium">Cỡ chữ</span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setFontSize((s) => Math.max(12, s - 1))}
                        className="inline-flex size-6 items-center justify-center rounded border border-border hover:bg-muted"
                        aria-label="Giảm cỡ chữ"
                      >
                        <Minus className="size-3" />
                      </button>
                      <span className="w-9 text-center font-mono text-xs">{fontSize}px</span>
                      <button
                        type="button"
                        onClick={() => setFontSize((s) => Math.min(19, s + 1))}
                        className="inline-flex size-6 items-center justify-center rounded border border-border hover:bg-muted"
                        aria-label="Tăng cỡ chữ"
                      >
                        <Plus className="size-3" />
                      </button>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setWordWrap((w) => !w)}
                    className="flex w-full items-center justify-between rounded-md px-2 py-1.5 text-xs hover:bg-muted"
                  >
                    <span className="flex items-center gap-2">
                      <WrapText className="size-3.5 text-muted-foreground" />
                      Tự xuống dòng
                    </span>
                    <span className={cn("font-mono text-[11px]", wordWrap ? "text-primary" : "text-muted-foreground")}>
                      {wordWrap ? "Bật" : "Tắt"}
                    </span>
                  </button>

                  <div className="my-1 h-px bg-border" />

                  <button
                    type="button"
                    onClick={() => {
                      setSettingsOpen(false);
                      openInCodeLab(navigate, userId, {
                        code,
                        language: runLanguage,
                        fileName,
                        inputText: userInput,
                        sourceLabel: payload.title || "Bài học",
                      });
                    }}
                    className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs hover:bg-muted"
                  >
                    <TerminalIcon className="size-3.5 text-primary" />
                    Mở rộng ở Code Lab
                  </button>

                  {isDirty && (
                    <button
                      type="button"
                      onClick={() => {
                        setSettingsOpen(false);
                        handleReset();
                      }}
                      className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs text-rose-600 hover:bg-rose-500/10 dark:text-rose-400"
                    >
                      <RotateCcw className="size-3.5" />
                      Khôi phục code gốc
                    </button>
                  )}
                </div>
              </>
            )}
          </div>

          {!isMobile && onToggleWide && (
            <button
              type="button"
              onClick={onToggleWide}
              title={wide ? "Thu gọn khung code" : "Mở rộng khung code"}
              aria-label={wide ? "Thu gọn khung code" : "Mở rộng khung code"}
              className={cn(
                "inline-flex size-7 items-center justify-center rounded-md transition-colors",
                wide ? "bg-primary/15 text-primary" : "text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
            >
              {wide ? <Minimize2 className="size-3.5" /> : <Maximize2 className="size-3.5" />}
            </button>
          )}

          <button
            type="button"
            onClick={onClose}
            title="Đóng trình code (Esc)"
            aria-label="Đóng trình code"
            className="inline-flex size-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            {isMobile ? <X className="size-4" /> : <PanelRightClose className="size-4" />}
          </button>
        </div>
      </header>

      {/* ── Slim Section Context Strip ── */}
      <div className="flex min-h-8 shrink-0 items-center justify-between gap-2 border-b border-border/80 bg-background/80 px-3 py-1 text-[11px] dark:bg-[#10141c]">
        <div className="flex min-w-0 items-center gap-2">
          <span className="truncate font-medium text-foreground/85" title={payload.title}>
            {payload.title}
          </span>
          {highlightLabel && (
            <span className="shrink-0 rounded bg-amber-500/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-amber-700 dark:text-amber-300">
              {highlightLabel}
            </span>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {effectiveReadOnly && (
            <button
              type="button"
              onClick={() => setUnlockedReadOnly(true)}
              className="inline-flex items-center gap-1 rounded border border-border bg-card px-1.5 py-0.5 text-[10px] font-semibold text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground"
              title="Mở khóa để chỉnh sửa & thử nghiệm code mẫu này"
            >
              <LockOpen className="size-2.5" />
              Sửa thử
            </button>
          )}
          <button
            type="button"
            onClick={() =>
              openInCodeLab(navigate, userId, {
                code,
                language: runLanguage,
                fileName,
                inputText: userInput,
                sourceLabel: payload.title || "Bài học",
              })
            }
            className="hidden items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground sm:inline-flex"
            title="Mở ở trình Code Lab toàn màn hình"
          >
            <TerminalIcon className="size-3 text-primary" />
            Code Lab
          </button>
        </div>
      </div>

      {/* ── Monaco Editor ── */}
      <div data-mascot-surface="editor" className="min-h-0 flex-1 bg-card dark:bg-[#1e1e1e]">
        <Editor
          height="100%"
          language={monacoLanguage}
          theme={dark ? "vs-dark" : "vs"}
          value={code}
          onChange={handleCodeChange}
          onMount={onEditorMount}
          options={{
            readOnly: effectiveReadOnly,
            fontSize,
            lineHeight: Math.round(fontSize * 1.55),
            fontFamily: "'JetBrains Mono', 'Cascadia Code', Consolas, monospace",
            minimap: { enabled: false },
            scrollBeyondLastLine: false,
            wordWrap: wordWrap ? "on" : "off",
            automaticLayout: true,
            tabSize: 4,
            insertSpaces: true,
            renderLineHighlight: "line",
            cursorSmoothCaretAnimation: "on",
            bracketPairColorization: { enabled: true },
            padding: { top: 10, bottom: 10 },
            smoothScrolling: true,
            overviewRulerBorder: false,
            lineNumbersMinChars: 3,
            scrollbar: {
              verticalScrollbarSize: 8,
              horizontalScrollbarSize: 8,
            },
          }}
          loading={
            <div className="flex h-full items-center justify-center text-xs text-muted-foreground">
              <Loader2 className="mr-2 size-4 animate-spin" /> Đang tải trình soạn thảo…
            </div>
          }
        />
      </div>

      {/* ── Draggable Vertical Resize Handle ── */}
      <div
        onPointerDown={onConsoleResizeStart}
        role="separator"
        aria-orientation="horizontal"
        title="Kéo để thay đổi chiều cao Console"
        className="group flex h-2 shrink-0 touch-none cursor-row-resize items-center justify-center border-t border-border bg-muted/40 transition-colors hover:bg-primary/40 dark:bg-[#14171f]"
      >
        <span className="h-0.5 w-8 rounded-full bg-muted-foreground/30 group-hover:bg-primary" />
      </div>

      {/* ── Tabbed Bottom Console (Matches CodeLab dark:bg-[#0d1117]) ── */}
      <section
        data-mascot-surface="console"
        style={{ height: consoleCollapsed ? 32 : consoleH }}
        className="flex shrink-0 flex-col overflow-hidden bg-card dark:bg-[#0d1117]"
      >
        {/* Slim Console Header */}
        <div className="flex h-8 shrink-0 items-center justify-between gap-2 border-b border-border bg-muted/45 px-2 dark:bg-[#14171f]">
          <div className="flex min-w-0 items-center gap-1">
            <button
              type="button"
              onClick={() => { setConsoleTab("output"); setConsoleCollapsed(false); }}
              className={cn(
                "inline-flex h-6 items-center gap-1.5 rounded-[5px] px-2 text-[11px] font-semibold transition-colors",
                consoleTab === "output"
                  ? "bg-card text-foreground shadow-sm dark:bg-zinc-800"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <TerminalIcon className="size-3" />
              Output
            </button>

            <button
              type="button"
              onClick={() => { setConsoleTab("stdin"); setConsoleCollapsed(false); }}
              className={cn(
                "inline-flex h-6 items-center gap-1.5 rounded-[5px] px-2 text-[11px] font-semibold transition-colors",
                consoleTab === "stdin"
                  ? "bg-card text-foreground shadow-sm dark:bg-zinc-800"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <span>Input</span>
              {(userInput.trim().length > 0 || needsStdin) && (
                <span
                  className={cn(
                    "size-1.5 rounded-full",
                    userInput.trim().length > 0 ? "bg-emerald-500" : "bg-amber-500",
                  )}
                  title={userInput.trim().length > 0 ? "Đang có dữ liệu Input" : "Code có lệnh đọc Input"}
                />
              )}
            </button>

            {hasChallenge && (
              <button
                type="button"
                onClick={() => { setConsoleTab("expected"); setConsoleCollapsed(false); }}
                className={cn(
                  "inline-flex h-6 items-center gap-1 rounded-[5px] px-2 text-[11px] font-semibold transition-colors",
                  consoleTab === "expected"
                    ? "bg-card text-foreground shadow-sm dark:bg-zinc-800"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <Eye className="size-3" />
                Mong đợi
              </button>
            )}

            <span className="ml-1 hidden min-w-0 items-center gap-1.5 rounded-full border border-border/80 bg-background/70 px-2 py-0.5 text-[10px] font-medium sm:inline-flex dark:bg-zinc-900/80">
              <span className={cn("size-1.5 shrink-0 rounded-full", statusPill.dot)} />
              <span className={cn("truncate", statusPill.cls)}>{statusPill.text}</span>
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-0.5">
            {consoleTab === "output" && output && (
              <>
                <button
                  type="button"
                  onClick={() => void handleCopyOutput()}
                  title="Sao chép Output"
                  aria-label="Sao chép Output"
                  className="inline-flex size-6 items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  {copiedOut ? <Check className="size-3 text-emerald-500" /> : <Copy className="size-3" />}
                </button>
                <button
                  type="button"
                  onClick={() => { setOutput(""); setVerdict(null); setRunStatus("idle"); setDurationMs(null); }}
                  title="Xóa Output"
                  aria-label="Xóa Output"
                  className="inline-flex size-6 items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  <Trash2 className="size-3" />
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => setConsoleCollapsed((v) => !v)}
              title={consoleCollapsed ? "Mở Console" : "Thu gọn Console"}
              aria-label={consoleCollapsed ? "Mở Console" : "Thu gọn Console"}
              className="inline-flex size-6 items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              {consoleCollapsed ? <ChevronUp className="size-3.5" /> : <ChevronDown className="size-3.5" />}
            </button>
          </div>
        </div>

        {/* Console Tab Body */}
        {!consoleCollapsed && (
          <div className="min-h-0 flex-1 overflow-y-auto p-3 font-mono text-xs leading-relaxed">
            {consoleTab === "output" && (
              <>
                {runStatus === "running" ? (
                  <div className="flex items-center gap-2 text-muted-foreground">
                    <Loader2 className="size-3.5 animate-spin text-emerald-500" />
                    <span>{isCpp ? "Đang biên dịch (g++ -O2) và chạy…" : "Đang thực thi Python 3…"}</span>
                  </div>
                ) : !output ? (
                  <div className="flex flex-col gap-2 text-muted-foreground">
                    <p className="font-sans text-xs">
                      {payload.revealAfterRun
                        ? "Hãy đọc kỹ code và dự đoán kết quả trong đầu, sau đó nhấn Chạy (Ctrl+↵) để kiểm chứng!"
                        : "Nhấn Chạy (Ctrl+↵) để biên dịch và xem kết quả tại đây."}
                    </p>
                    {userInput.trim() && (
                      <div className="rounded-md border border-border/80 bg-muted/30 px-2.5 py-1.5">
                        <span className="font-sans text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                          Input mẫu sẽ được nạp tự động:
                        </span>
                        <pre className="mt-1 whitespace-pre-wrap text-[11px] text-foreground/85">{userInput}</pre>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {verdict && (
                      <div
                        className={cn(
                          "flex items-center justify-between gap-2 rounded-lg border px-3 py-1.5 font-sans text-xs font-semibold",
                          verdict === "pass"
                            ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                            : "border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300",
                        )}
                      >
                        <span className="inline-flex items-center gap-1.5">
                          {verdict === "pass" ? <CheckCircle2 className="size-3.5" /> : <XCircle className="size-3.5" />}
                          {verdict === "pass" ? "Chính xác! Khớp output mong đợi." : "Chưa khớp output mong đợi."}
                        </span>
                        {durationMs !== null && <span className="font-mono text-[10px] opacity-80">{formatDuration(durationMs)}</span>}
                      </div>
                    )}

                    <pre
                      onClick={() => {
                        if (errorDiag?.line) jumpToLine(errorDiag.line);
                      }}
                      title={errorDiag?.line ? `Nhấn để nhảy tới dòng ${errorDiag.line}` : undefined}
                      className={cn(
                        "whitespace-pre-wrap break-words rounded-lg border p-2.5 text-xs leading-relaxed",
                        errorDiag?.line && "cursor-pointer",
                        runStatus === "error" || verdict === "fail"
                          ? "border-rose-500/30 bg-rose-500/[0.06] text-rose-700 dark:text-rose-300"
                          : "border-border bg-muted/30 text-foreground dark:bg-[#090c11]",
                      )}
                    >
                      {output}
                    </pre>

                    {verdict === "fail" && payload.expectedOutput !== undefined && (
                      <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 font-sans text-xs text-amber-900 dark:text-amber-200">
                        <p className="mb-1 text-[10px] font-bold uppercase tracking-wider opacity-80">Output mong đợi</p>
                        <pre className="whitespace-pre-wrap font-mono text-xs">{payload.expectedOutput}</pre>
                      </div>
                    )}

                    {errorHint && (
                      <div className="flex items-start gap-2 rounded-lg border border-amber-500/35 bg-amber-500/10 px-3 py-2 font-sans text-xs text-amber-900 dark:text-amber-200">
                        <Lightbulb className="mt-0.5 size-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
                        <div className="min-w-0">
                          <p className="font-semibold">{errorHint.title}</p>
                          <p className="mt-0.5 leading-relaxed opacity-90">{errorHint.tip}</p>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </>
            )}

            {consoleTab === "stdin" && (
              <div className="flex h-full flex-col gap-1.5">
                <div className="flex items-center justify-between gap-2 font-sans text-[11px] text-muted-foreground">
                  <span>{isCpp ? "Dữ liệu đầu vào (cin / getline)" : "Dữ liệu đầu vào (input())"}</span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          const text = await navigator.clipboard.readText();
                          if (text) setUserInput(text);
                        } catch {
                          /* ignore */
                        }
                      }}
                      className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] hover:bg-muted hover:text-foreground"
                    >
                      <ClipboardPaste className="size-2.5" /> Dán
                    </button>
                    {initialStdin && userInput !== initialStdin && (
                      <button
                        type="button"
                        onClick={() => setUserInput(initialStdin)}
                        className="rounded px-1.5 py-0.5 text-[10px] hover:bg-muted hover:text-foreground"
                      >
                        Input mẫu
                      </button>
                    )}
                    {userInput && (
                      <button
                        type="button"
                        onClick={() => setUserInput("")}
                        className="rounded px-1.5 py-0.5 text-[10px] hover:bg-muted hover:text-rose-500"
                      >
                        Xóa
                      </button>
                    )}
                  </div>
                </div>
                <textarea
                  value={userInput}
                  onChange={(e) => setUserInput(e.target.value)}
                  spellCheck={false}
                  placeholder={isCpp ? "Nhập test mẫu cho cin…" : "Mỗi dòng là một lần input()…"}
                  className="min-h-[84px] flex-1 resize-none rounded-md border border-border bg-muted/40 p-2 font-mono text-xs leading-relaxed text-foreground placeholder:text-muted-foreground/60 focus:border-primary/60 focus:outline-none dark:bg-[#0b0e14]"
                />
              </div>
            )}

            {consoleTab === "expected" && hasChallenge && (
              <div>
                {hideExpectedSpoiler ? (
                  <p className="font-sans text-xs text-muted-foreground">
                    Output mong đợi đang được ẩn để bạn tự dự đoán trước. Hãy bấm <strong>Chạy (Ctrl+↵)</strong> để kiểm chứng!
                  </p>
                ) : (
                  <>
                    <p className="mb-1.5 font-sans text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Output mong đợi
                    </p>
                    <pre className="whitespace-pre-wrap break-words rounded-lg border border-border bg-muted/30 p-2.5 font-mono text-xs text-foreground dark:bg-[#090c11]">
                      {payload.expectedOutput}
                    </pre>
                  </>
                )}
              </div>
            )}
          </div>
        )}
      </section>

      {/* ── Ultra-slim CodeLab Status Footer (24px) ── */}
      <footer className="flex h-6 shrink-0 select-none items-center justify-between gap-2 border-t border-border bg-muted/40 px-3 text-[11px] text-muted-foreground dark:bg-[#14171f]">
        <div className="flex min-w-0 items-center gap-2">
          <span className="inline-flex items-center gap-1.5">
            <span className={cn("size-1.5 rounded-full", statusPill.dot)} />
            <span className="truncate">{statusPill.text}</span>
          </span>
          <span className="hidden sm:inline">·</span>
          <span className="hidden font-mono sm:inline">{isCpp ? "C++17 (g++ -O2)" : "Python 3"}</span>
          {storageKey && !effectiveReadOnly && (
            <>
              <span className="hidden md:inline">·</span>
              <span className="hidden items-center gap-1 md:inline-flex">
                <Check className={cn("size-3 transition-colors", savedPulse ? "text-emerald-500" : "text-muted-foreground/70")} />
                <span>Tự lưu</span>
              </span>
            </>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-2.5 font-mono text-[11px] tabular-nums">
          <span>
            Dòng {cursorPos.line}, Cột {cursorPos.col}
          </span>
          <span className="hidden sm:inline">{lineCount} dòng</span>
          <span className="hidden md:inline">{fontSize}px</span>
        </div>
      </footer>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════════════════
   DIFF MODE — Monaco DiffEditor inside the exact same CodeLab IDE Chrome
   ═══════════════════════════════════════════════════════════════════════════ */
function DiffIdeMode({
  payload,
  onClose,
  onSelectPayload,
  wide,
  onToggleWide,
  isMobile,
}: {
  payload: LessonIdeDiffPayload;
  onClose: () => void;
  onSelectPayload: (next: LessonIdePayload) => void;
  wide: boolean;
  onToggleWide?: () => void;
  isMobile: boolean;
}) {
  const { dark } = useDarkMode();
  const [idx, setIdx] = useState(payload.selectedIdx || 0);
  const [sideBySide, setSideBySide] = useState(false);

  useEffect(() => {
    setIdx(payload.selectedIdx || 0);
  }, [payload.selectedIdx, payload.mistakes]);

  const lang = normalizeLang(payload.language);
  const mistakes = payload.mistakes || [];
  const current = mistakes[idx] || mistakes[0] || {};
  const original = (current.wrongCode || "").trimEnd();
  const modified = (current.correctCode || "").trimEnd();

  return (
    <div className="flex h-full min-h-0 w-full flex-col overflow-hidden bg-background text-foreground">
      <header className="flex min-h-10 shrink-0 items-center justify-between gap-2 border-b border-border bg-muted/40 px-2.5 py-1 dark:bg-[#14171f]">
        <div className="flex min-w-0 items-center gap-1.5 overflow-hidden">
          <div className="inline-flex h-7 items-center gap-1.5 rounded-[6px] border border-border bg-card px-2 font-mono text-xs text-foreground shadow-sm dark:bg-zinc-800/90">
            <Columns2 className="size-3.5 shrink-0 text-rose-500" />
            <span className="truncate">
              So sánh <span className="text-rose-500">SAI</span> / <span className="text-emerald-500">ĐÚNG</span>
            </span>
          </div>
          <span className="shrink-0 rounded-[5px] border border-border bg-background/80 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-muted-foreground dark:bg-zinc-900/90">
            {lang === "cpp" ? "C++17" : "Python 3"}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {current.correctCode && (
            <button
              type="button"
              onClick={() =>
                onSelectPayload({
                  mode: "code",
                  sourceId: payload.sourceId,
                  title: `Code ĐÚNG — ${current.title || payload.title}`,
                  code: current.correctCode!,
                  language: payload.language,
                  badge: "Bản đúng",
                })
              }
              className="inline-flex h-7 items-center gap-1 rounded-[6px] bg-emerald-600 px-2.5 text-xs font-medium text-white shadow-sm transition-colors hover:bg-emerald-500"
            >
              <Play className="size-3 fill-current" />
              <span>Chạy bản đúng</span>
            </button>
          )}
          {current.wrongCode && (
            <button
              type="button"
              onClick={() =>
                onSelectPayload({
                  mode: "code",
                  sourceId: payload.sourceId,
                  title: `Code SAI — ${current.title || payload.title}`,
                  code: current.wrongCode!,
                  language: payload.language,
                  badge: "Thử lỗi",
                })
              }
              className="hidden h-7 items-center gap-1 rounded-[6px] border border-rose-500/40 bg-rose-500/10 px-2 text-xs font-medium text-rose-600 transition-colors hover:bg-rose-500/20 sm:inline-flex dark:text-rose-300"
            >
              Chạy bản sai
            </button>
          )}

          {!isMobile && (
            <button
              type="button"
              onClick={() => setSideBySide((v) => !v)}
              title={sideBySide ? "Xem gộp 1 cột" : "Xem 2 cột song song"}
              className={cn(
                "inline-flex size-7 items-center justify-center rounded-md transition-colors",
                sideBySide ? "bg-primary/15 text-primary" : "text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
            >
              <Columns2 className="size-3.5" />
            </button>
          )}

          {!isMobile && onToggleWide && (
            <button
              type="button"
              onClick={onToggleWide}
              title={wide ? "Thu gọn" : "Mở rộng"}
              className={cn(
                "inline-flex size-7 items-center justify-center rounded-md transition-colors",
                wide ? "bg-primary/15 text-primary" : "text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
            >
              {wide ? <Minimize2 className="size-3.5" /> : <Maximize2 className="size-3.5" />}
            </button>
          )}

          <button
            type="button"
            onClick={onClose}
            title="Đóng trình code (Esc)"
            aria-label="Đóng trình code"
            className="inline-flex size-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            {isMobile ? <X className="size-4" /> : <PanelRightClose className="size-4" />}
          </button>
        </div>
      </header>

      {/* Mistake selector strip */}
      {mistakes.length > 0 && (
        <div className="flex shrink-0 items-center gap-1.5 overflow-x-auto border-b border-border/80 bg-background/80 px-2.5 py-1.5 dark:bg-[#10141c]">
          {mistakes.map((m, i) => (
            <button
              key={i}
              type="button"
              onClick={() => setIdx(i)}
              className={cn(
                "inline-flex shrink-0 items-center gap-1.5 rounded-md border px-2 py-1 text-[11px] font-medium transition-colors",
                i === idx
                  ? "border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300"
                  : "border-border bg-card text-muted-foreground hover:text-foreground",
              )}
            >
              <span className="font-mono text-[10px] font-bold">#{i + 1}</span>
              <span className="max-w-[180px] truncate">{m.title || `Lỗi ${i + 1}`}</span>
            </button>
          ))}
        </div>
      )}

      {current.wrongTerminalNote && (
        <div className="shrink-0 border-b border-rose-500/20 bg-rose-500/[0.06] px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
          <strong>Hậu quả:</strong> {current.wrongTerminalNote}
        </div>
      )}

      <div className="min-h-0 flex-1 bg-card dark:bg-[#1e1e1e]">
        <DiffEditor
          height="100%"
          keepCurrentOriginalModel
          keepCurrentModifiedModel
          onMount={(editor) => {
            const models = editor.getModel();
            editor.onDidDispose(() =>
              queueMicrotask(() => {
                models?.original.dispose();
                models?.modified.dispose();
              }),
            );
          }}
          original={original}
          modified={modified}
          language={lang === "cpp" ? "cpp" : "python"}
          theme={dark ? "vs-dark" : "vs"}
          options={{
            readOnly: true,
            renderSideBySide: sideBySide,
            automaticLayout: true,
            wordWrap: "on",
            minimap: { enabled: false },
            fontSize: 13,
            lineHeight: 21,
            fontFamily: "'JetBrains Mono', 'Cascadia Code', Consolas, monospace",
            padding: { top: 10, bottom: 10 },
            scrollBeyondLastLine: false,
            renderOverviewRuler: false,
            overviewRulerBorder: false,
            hideCursorInOverviewRuler: true,
          }}
        />
      </div>

      <footer className="flex h-6 shrink-0 select-none items-center justify-between border-t border-border bg-muted/40 px-3 text-[11px] text-muted-foreground dark:bg-[#14171f]">
        <span>Chế độ so sánh Diff · Đỏ = code lỗi, Xanh = bản sửa đúng</span>
        <span className="font-mono">{lang === "cpp" ? "C++17" : "Python 3"}</span>
      </footer>
    </div>
  );
}
