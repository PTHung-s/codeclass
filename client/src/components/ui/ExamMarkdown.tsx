import { useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import "katex/dist/katex.min.css";
import { Check, Copy } from "lucide-react";
import { SyntaxHighlighter, oneDark } from "./CodeHighlighter";

function CopyCodeBtn({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={() => {
        void navigator.clipboard?.writeText(code).then(() => {
          setCopied(true);
          window.setTimeout(() => setCopied(false), 1500);
        });
      }}
      className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium text-zinc-300 transition hover:bg-white/10 hover:text-white"
      aria-label="Sao chép mã"
    >
      {copied ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
      {copied ? "Đã chép" : "Chép"}
    </button>
  );
}

/**
 * Inline markdown + KaTeX math renderer (for MCQ choices and compact labels).
 */
export function ExamMarkdownInline({ content }: { content: string }) {
  return (
    <span className="min-w-0 break-words">
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkMath]}
        rehypePlugins={[rehypeKatex]}
        components={{
          p: ({ children }) => <>{children}</>,
          code({ children, ...props }) {
            return (
              <code
                className="whitespace-pre-wrap rounded bg-muted px-1.5 py-0.5 font-mono text-[0.82em] text-rose-700 dark:text-rose-300"
                {...props}
              >
                {children}
              </code>
            );
          },
        }}
      >
        {content}
      </ReactMarkdown>
    </span>
  );
}

/**
 * Markdown renderer kiểu Codeforces cho đề thi:
 * - Hỗ trợ công thức toán KaTeX ($...$, $$...$$)
 * - ```cpp / ```python → khối code syntax-highlight + nút sao chép
 * - ```input / ```output / ```example → ô ví dụ kiểu CF (header + mono)
 * - ``` (không nhãn ngôn ngữ) → khối <pre> tối màu thay vì inline span
 */
export default function ExamMarkdown({ content, compact = false }: { content: string; compact?: boolean }) {
  return (
    <div className={`exam-md min-w-0 break-words text-foreground ${compact ? "text-sm leading-relaxed" : "text-[0.95rem] leading-7"}`}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkMath]}
        rehypePlugins={[rehypeKatex]}
        components={{
          h1: ({ children }) => <h2 className="mb-2 mt-4 text-lg font-bold first:mt-0">{children}</h2>,
          h2: ({ children }) => <h3 className="mb-2 mt-4 text-base font-bold first:mt-0">{children}</h3>,
          h3: ({ children }) => (
            <h4 className="mb-1.5 mt-4 text-sm font-bold uppercase tracking-wide text-foreground/80 first:mt-0">
              {children}
            </h4>
          ),
          p: ({ children }) => <p className="mb-2 last:mb-0">{children}</p>,
          ul: ({ children }) => <ul className="mb-2 list-disc space-y-1 pl-5">{children}</ul>,
          ol: ({ children }) => <ol className="mb-2 list-decimal space-y-1 pl-5">{children}</ol>,
          table: ({ children }) => (
            <div className="my-2 overflow-x-auto rounded-lg border border-border">
              <table className="w-full text-sm">{children}</table>
            </div>
          ),
          th: ({ children }) => <th className="border-b border-border bg-muted/60 px-3 py-1.5 text-left font-semibold">{children}</th>,
          td: ({ children }) => <td className="border-b border-border/60 px-3 py-1.5 align-top">{children}</td>,
          pre: ({ children }) => <div className="my-2">{children}</div>,
          code({ className: languageClass, children, node, ...props }) {
            const language = /language-([\w+-]+)/.exec(languageClass || "")?.[1];
            const raw = String(children);
            const code = raw.replace(/\n$/, "");
            const isBlock = Boolean(language) || raw.includes("\n") || (node?.position && node.position.end.line > node.position.start.line);

            // Codeforces-style example boxes
            if (language === "input" || language === "output" || language === "example") {
              const label = language === "example" ? "Ví dụ" : language === "input" ? "Input" : "Output";
              return (
                <div className="my-2 overflow-hidden rounded-lg border border-border bg-muted/40">
                  <div className="border-b border-border bg-muted/70 px-3 py-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                    {label}
                  </div>
                  <pre className="overflow-x-auto px-3 py-2 font-mono text-[0.82rem] leading-6">{code}</pre>
                </div>
              );
            }

            if (language) {
              return (
                <div className="my-2 overflow-hidden rounded-lg border border-zinc-800 bg-zinc-950">
                  <div className="flex items-center justify-between border-b border-zinc-800/80 bg-zinc-900/90 px-3 py-1">
                    <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                      {language}
                    </span>
                    <CopyCodeBtn code={code} />
                  </div>
                  <SyntaxHighlighter
                    language={language}
                    style={oneDark}
                    PreTag="div"
                    customStyle={{
                      margin: 0,
                      borderRadius: 0,
                      fontSize: "0.82rem",
                      lineHeight: 1.6,
                      padding: "0.75rem 1rem",
                      background: "#09090b",
                    }}
                  >
                    {code}
                  </SyntaxHighlighter>
                </div>
              );
            }

            if (isBlock) {
              return (
                <div className="my-2 overflow-hidden rounded-lg border border-zinc-800 bg-[#0d1117]">
                  <div className="flex items-center justify-end border-b border-zinc-800/80 bg-zinc-900/80 px-2.5 py-0.5">
                    <CopyCodeBtn code={code} />
                  </div>
                  <pre className="overflow-x-auto px-4 py-3 font-mono text-[0.82rem] leading-6 text-zinc-100">{code}</pre>
                </div>
              );
            }

            return (
              <code className="whitespace-pre-wrap rounded bg-muted px-1.5 py-0.5 font-mono text-[0.85em] text-rose-700 dark:text-rose-300" {...props}>
                {children}
              </code>
            );
          },
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}
