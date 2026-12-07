import { useState } from "react";
import { Copy } from "lucide-react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import "katex/dist/katex.min.css";
import { Button } from "../../components/ui/button";
import { SyntaxHighlighter, oneDark } from "../../components/ui/CodeHighlighter";

function CodeBlock({ code, language }: { code: string; language: string }) {
  const [status, setStatus] = useState("");
  return (
    <div className="my-4 min-w-0 overflow-hidden rounded-md border border-slate-700 bg-slate-950 text-slate-100">
      <div className="flex items-center justify-between border-b border-slate-700 px-3 py-1">
        <span className="font-mono text-xs text-slate-300">{language || "Code"}</span>
        <Button type="button" size="xs" variant="ghost" className="text-slate-200 hover:bg-white/10 hover:text-white" onClick={async () => {
          try {
            await navigator.clipboard.writeText(code);
            setStatus("Đã sao chép");
          } catch {
            setStatus("Không sao chép được");
          }
        }}><Copy /> <span aria-live="polite">{status || "Sao chép"}</span></Button>
      </div>
      <SyntaxHighlighter language={language || "text"} style={oneDark} customStyle={{
        margin: 0, borderRadius: 0, background: "transparent", padding: "0.9rem", fontSize: "0.82rem",
      }}>{code}</SyntaxHighlighter>
    </div>
  );
}

export default function LessonNoteMarkdown({ markdown }: { markdown: string }) {
  return (
    <div className="md-body min-w-0 break-words [&_table]:min-w-full">
      <ReactMarkdown
        skipHtml
        remarkPlugins={[remarkGfm, remarkMath]}
        rehypePlugins={[rehypeKatex]}
        components={{
          pre({ node, children }) {
            const code = node?.children.find((child) => child.type === "element" && child.tagName === "code");
            if (!code || code.type !== "element") return <pre>{children}</pre>;
            const language = String(code.properties.className ?? "").match(/language-([^\s,]+)/)?.[1] ?? "";
            const source = code.children.map((child) => child.type === "text" ? child.value : "").join("").replace(/\n$/, "");
            return <CodeBlock key={`${language}:${source}`} code={source} language={language} />;
          },
          table({ children }) {
            return <div className="overflow-x-auto"><table>{children}</table></div>;
          },
        }}
      >{markdown}</ReactMarkdown>
    </div>
  );
}
