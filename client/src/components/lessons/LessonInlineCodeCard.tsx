import { useMemo, useState } from "react";
import {
  Check,
  ChevronDown,
  ChevronUp,
  Code2,
  Copy,
  PanelRightOpen,
  Play,
  Sparkles,
} from "lucide-react";
import { SyntaxHighlighter, oneDark } from "../ui/CodeHighlighter";
import { cn } from "../../lib/utils";

interface LessonInlineCodeCardProps {
  code: string;
  language?: string;
  label?: string;
  badge?: string;
  stdin?: string;
  expectedOutput?: string;
  hideExpectedOutput?: boolean;
  highlightLines?: number[];
  isActiveInIde?: boolean;
  ctaLabel?: string;
  tone?: "default" | "predict" | "challenge" | "bad" | "good";
  maxPreviewLines?: number;
  onOpenIde?: () => void;
  className?: string;
}

function normalizePrismLang(language?: string): { prism: string; badge: string } {
  const raw = (language || "python").toLowerCase();
  if (raw === "cpp" || raw === "c++" || raw === "cc" || raw === "cxx") {
    return { prism: "cpp", badge: "C++17" };
  }
  if (raw === "c") return { prism: "c", badge: "C" };
  if (raw === "python" || raw === "py") return { prism: "python", badge: "Python 3" };
  if (raw === "js" || raw === "javascript") return { prism: "javascript", badge: "JavaScript" };
  if (raw === "ts" || raw === "typescript") return { prism: "typescript", badge: "TypeScript" };
  if (raw === "sql") return { prism: "sql", badge: "SQL" };
  if (raw === "bash" || raw === "sh" || raw === "shell") return { prism: "bash", badge: "Shell" };
  return { prism: "python", badge: raw.toUpperCase() || "CODE" };
}

export default function LessonInlineCodeCard({
  code,
  language,
  label,
  badge,
  stdin,
  expectedOutput,
  hideExpectedOutput = false,
  highlightLines,
  isActiveInIde = false,
  ctaLabel,
  tone = "default",
  maxPreviewLines = 18,
  onOpenIde,
  className,
}: LessonInlineCodeCardProps) {
  const [copied, setCopied] = useState(false);
  const [expanded, setExpanded] = useState(false);

  const trimmedCode = useMemo(() => code.replace(/\r\n/g, "\n").trimEnd(), [code]);
  const allLines = useMemo(() => trimmedCode.split("\n"), [trimmedCode]);
  const lineCount = allLines.length;
  const isTruncatable = lineCount > maxPreviewLines + 3;
  const displayedCode = isTruncatable && !expanded ? allLines.slice(0, maxPreviewLines).join("\n") : trimmedCode;
  const highlightSet = useMemo(() => new Set(highlightLines || []), [highlightLines]);
  const { prism, badge: langBadge } = normalizePrismLang(language);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(trimmedCode);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      /* ignore */
    }
  };

  const borderTone =
    isActiveInIde
      ? "border-emerald-500/70 ring-2 ring-emerald-500/20"
      : tone === "bad"
        ? "border-rose-500/35"
        : tone === "good"
          ? "border-emerald-500/35"
          : tone === "challenge"
            ? "border-amber-500/35"
            : tone === "predict"
              ? "border-indigo-500/35"
              : "border-slate-700/70 dark:border-border";

  const defaultCta =
    tone === "predict"
      ? "Chạy kiểm chứng"
      : tone === "challenge"
        ? "Mở khung code để làm"
        : tone === "bad"
          ? "Chạy thử lỗi"
          : tone === "good"
            ? "Chạy bản đúng"
            : "Mở trình code";

  return (
    <div
      className={cn(
        "lesson-code-card my-3.5 overflow-hidden rounded-xl border bg-[#0d1117] text-slate-100 shadow-sm transition-all",
        borderTone,
        className,
      )}
    >
      {/* IDE-matched dark top bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-[#161b22] px-3 py-2">
        <div className="flex min-w-0 items-center gap-2">
          <span
            className={cn(
              "inline-flex shrink-0 items-center gap-1 rounded-[5px] border px-1.5 py-0.5 font-mono text-[10px] font-semibold",
              tone === "bad"
                ? "border-rose-400/40 bg-rose-500/15 text-rose-300"
                : tone === "good"
                  ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-300"
                  : "border-white/10 bg-white/5 text-slate-300",
            )}
          >
            <Code2 className="size-3 opacity-80" />
            {langBadge}
          </span>

          {label && (
            <span className="truncate text-xs font-medium text-slate-200" title={label}>
              {label}
            </span>
          )}

          {badge && (
            <span className="hidden shrink-0 rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-medium text-slate-300 sm:inline-flex">
              {badge}
            </span>
          )}

          <span className="hidden shrink-0 font-mono text-[10px] text-slate-400 sm:inline">
            {lineCount} dòng
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => void handleCopy()}
            title="Sao chép code"
            className="inline-flex h-7 items-center gap-1 rounded-md border border-white/10 bg-white/5 px-2 text-[11px] font-medium text-slate-300 transition-colors hover:bg-white/10 hover:text-white"
          >
            {copied ? <Check className="size-3 text-emerald-400" /> : <Copy className="size-3" />}
            <span className="hidden sm:inline">{copied ? "Đã chép" : "Chép"}</span>
          </button>

          {onOpenIde && (
            <button
              type="button"
              onClick={onOpenIde}
              className={cn(
                "inline-flex h-7 items-center gap-1.5 rounded-md px-2.5 text-xs font-semibold shadow-sm transition-all",
                isActiveInIde
                  ? "bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-400/50 hover:bg-emerald-500/30"
                  : tone === "bad"
                    ? "bg-rose-600 text-white hover:bg-rose-500"
                    : tone === "predict"
                      ? "bg-indigo-600 text-white hover:bg-indigo-500"
                      : tone === "challenge"
                        ? "bg-amber-500 text-slate-950 hover:bg-amber-400"
                        : "bg-emerald-600 text-white hover:bg-emerald-500",
              )}
            >
              {isActiveInIde ? (
                <>
                  <Sparkles className="size-3 shrink-0" />
                  <span>Đang mở ở trình code</span>
                </>
              ) : (
                <>
                  <Play className="size-3 shrink-0 fill-current" />
                  <span>{ctaLabel || defaultCta}</span>
                  <PanelRightOpen className="hidden size-3 shrink-0 opacity-85 sm:inline" />
                </>
              )}
            </button>
          )}
        </div>
      </div>

      {/* Syntax-highlighted code body */}
      <div className="lesson-code-card-body relative overflow-x-auto text-[13px]">
        <SyntaxHighlighter
          language={prism}
          style={oneDark}
          showLineNumbers
          wrapLines
          lineNumberStyle={{
            minWidth: "2.4em",
            paddingRight: "1em",
            color: "#64748b",
            userSelect: "none",
            fontSize: "11px",
          }}
          lineProps={(lineNumber: number) => ({
            style: highlightSet.has(lineNumber)
              ? {
                  backgroundColor: "rgba(250, 204, 21, 0.14)",
                  borderLeft: "2px solid rgb(250, 204, 21)",
                  display: "block",
                  marginLeft: "-12px",
                  paddingLeft: "10px",
                }
              : { display: "block" },
          })}
          customStyle={{
            margin: 0,
            padding: "12px 14px",
            background: "#0d1117",
            fontSize: "13px",
            lineHeight: "1.6",
            fontFamily: "'JetBrains Mono', 'Cascadia Code', Consolas, monospace",
          }}
        >
          {displayedCode}
        </SyntaxHighlighter>

        {isTruncatable && !expanded && (
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-[#0d1117] via-[#0d1117]/80 to-transparent" />
        )}
      </div>

      {isTruncatable && (
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="flex w-full items-center justify-center gap-1.5 border-t border-white/10 bg-[#131822] py-1.5 text-[11px] font-medium text-slate-300 transition-colors hover:bg-[#1a2130] hover:text-white"
        >
          {expanded ? (
            <>
              <ChevronUp className="size-3.5" /> Thu gọn code
            </>
          ) : (
            <>
              <ChevronDown className="size-3.5" /> Xem đủ {lineCount} dòng (ẩn {lineCount - maxPreviewLines} dòng)
            </>
          )}
        </button>
      )}

      {/* Optional compact sample I/O footer strip */}
      {(stdin?.trim() || (expectedOutput?.trim() && !hideExpectedOutput)) && (
        <div className="grid gap-2 border-t border-white/10 bg-[#11161f] px-3 py-2.5 sm:grid-cols-2">
          {stdin?.trim() && (
            <div className="min-w-0">
              <p className="mb-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">Input mẫu</p>
              <pre className="lesson-code-io-pre max-h-24 overflow-auto whitespace-pre-wrap break-words rounded-md border border-white/10 bg-[#090c11] px-2.5 py-1.5 font-mono text-xs text-slate-200">
                {stdin.trim()}
              </pre>
            </div>
          )}
          {expectedOutput?.trim() && !hideExpectedOutput && (
            <div className="min-w-0">
              <p className="mb-1 text-[10px] font-bold uppercase tracking-wider text-emerald-400/90">Output mong đợi</p>
              <pre className="lesson-code-io-pre max-h-24 overflow-auto whitespace-pre-wrap break-words rounded-md border border-emerald-500/20 bg-[#090c11] px-2.5 py-1.5 font-mono text-xs text-emerald-300">
                {expectedOutput.trim()}
              </pre>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
