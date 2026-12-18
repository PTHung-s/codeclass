import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import Editor from "@monaco-editor/react";
import {
  Check,
  CheckCircle2,
  Code2,
  Copy,
  Download,
  ExternalLink,
  FlaskConical,
  ImagePlus,
  Loader2,
  Lock,
  Play,
  Unlock,
  X,
  XCircle,
} from "lucide-react";
import { Button } from "../../components/ui/button";
import { runCpp, runCppTests, runPython, runPythonTests, type CodeJudgeResult, type CodeTestCase } from "../../lib/codeRunner";
import { openInCodeLab } from "../../lib/codeLabBridge";
import { cn } from "../../lib/utils";
import api from "../../lib/api";
import type { WhiteboardCodePanel, WhiteboardPinnedProblem } from "./whiteboardTypes";

const DEFAULT_CPP = `#include <bits/stdc++.h>
using namespace std;

int main() {
    ios::sync_with_stdio(false);
    cin.tie(nullptr);

    int n;
    if (!(cin >> n)) return 0;
    cout << n * 2 << "\\n";
    return 0;
}
`;

const DEFAULT_PYTHON = `import sys

def solve():
    data = sys.stdin.read().strip().split()
    if not data:
        return
    n = int(data[0])
    print(n * 2)

if __name__ == "__main__":
    solve()
`;

export function createDefaultCodePanel(open = true): WhiteboardCodePanel {
  return {
    open,
    language: "cpp",
    code: DEFAULT_CPP,
    stdin: "21",
    title: "main.cpp",
    output: "",
    stderr: "",
    status: "",
    durationMs: null,
    allowStudentEdit: false,
    updatedAt: Date.now(),
  };
}

interface WhiteboardCodeDrawerProps {
  panel: WhiteboardCodePanel;
  userId: string;
  canManage: boolean;
  canDraw: boolean;
  dark: boolean;
  activeProblem?: WhiteboardPinnedProblem | null;
  onResizeStart?: (e: React.PointerEvent<HTMLDivElement>) => void;
  onChange: (patch: Partial<WhiteboardCodePanel>, immediate?: boolean) => void;
  onClose: () => void;
  onStampToBoard: (opts: { code: string; language: "cpp" | "python"; title: string; output?: string }) => Promise<void>;
}

export default function WhiteboardCodeDrawer({
  panel,
  userId,
  canManage,
  canDraw,
  dark,
  activeProblem,
  onResizeStart,
  onChange,
  onClose,
  onStampToBoard,
}: WhiteboardCodeDrawerProps) {
  const navigate = useNavigate();
  const canEdit = canManage || (Boolean(panel.allowStudentEdit) && canDraw);
  const [localCode, setLocalCode] = useState(panel.code);
  const [localStdin, setLocalStdin] = useState(panel.stdin);
  const [localTitle, setLocalTitle] = useState(panel.title || (panel.language === "cpp" ? "main.cpp" : "main.py"));
  const [running, setRunning] = useState(false);
  const [testing, setTesting] = useState(false);
  const [loadingSample, setLoadingSample] = useState(false);
  const [testResult, setTestResult] = useState<CodeJudgeResult | null>(null);
  const [stamping, setStamping] = useState(false);
  const [copied, setCopied] = useState(false);
  const [activeTab, setActiveTab] = useState<"output" | "stdin" | "tests">("output");
  const lastRemoteAtRef = useRef(panel.updatedAt);

  useEffect(() => {
    if (panel.updatedAt !== lastRemoteAtRef.current) {
      lastRemoteAtRef.current = panel.updatedAt;
      setLocalCode(panel.code);
      setLocalStdin(panel.stdin);
      setLocalTitle(panel.title || (panel.language === "cpp" ? "main.cpp" : "main.py"));
    }
  }, [panel.updatedAt, panel.code, panel.stdin, panel.title, panel.language]);

  const handleLanguageSwitch = (lang: "cpp" | "python") => {
    if (!canEdit || lang === panel.language) return;
    const isDefaultOther =
      localCode.trim() === "" ||
      localCode.trim() === DEFAULT_CPP.trim() ||
      localCode.trim() === DEFAULT_PYTHON.trim();
    const nextCode = isDefaultOther ? (lang === "cpp" ? DEFAULT_CPP : DEFAULT_PYTHON) : localCode;
    const nextTitle =
      localTitle === "main.cpp" || localTitle === "main.py"
        ? lang === "cpp"
          ? "main.cpp"
          : "main.py"
        : localTitle;
    setLocalCode(nextCode);
    setLocalTitle(nextTitle);
    onChange({ language: lang, code: nextCode, title: nextTitle }, true);
  };

  const handleRun = async () => {
    if (!canEdit || running) return;
    setRunning(true);
    setActiveTab("output");
    onChange({ code: localCode, stdin: localStdin, status: "running", output: "", stderr: "" }, true);
    try {
      const res =
        panel.language === "cpp"
          ? await runCpp(localCode, localStdin)
          : await runPython(localCode, localStdin);
      onChange(
        {
          code: localCode,
          stdin: localStdin,
          status: res.status,
          output: res.stdout || (res.status === "success" ? res.output : ""),
          stderr: res.stderr || (res.status !== "success" ? res.output : ""),
          durationMs: res.durationMs ?? null,
        },
        true,
      );
    } finally {
      setRunning(false);
    }
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(localCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      /* ignore */
    }
  };

  const handleOpenCodeLab = () => {
    openInCodeLab(navigate, userId, {
      code: localCode,
      language: panel.language,
      fileName: localTitle,
      inputText: localStdin,
      sourceLabel: "Bảng dạy học",
    });
  };

  const handleStamp = async () => {
    if (!canDraw || stamping || !localCode.trim()) return;
    setStamping(true);
    try {
      await onStampToBoard({
        code: localCode,
        language: panel.language,
        title: localTitle,
        output: panel.output?.trim() ? panel.output : undefined,
      });
    } finally {
      setStamping(false);
    }
  };

  const statusTone =
    panel.status === "success"
      ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400"
      : panel.status === "running"
        ? "bg-sky-500/15 text-sky-700 dark:text-sky-300"
        : panel.status
          ? "bg-rose-500/15 text-rose-700 dark:text-rose-400"
          : "";

  const statusText =
    panel.status === "success"
      ? `OK${panel.durationMs != null ? ` · ${panel.durationMs}ms` : ""}`
      : panel.status === "running"
        ? "Đang chạy..."
        : panel.status === "compile_error"
          ? "Lỗi biên dịch"
          : panel.status === "time_limit"
            ? "Quá thời gian"
            : panel.status
              ? "Lỗi chạy"
              : "";

  const handleLoadProblemSample = async () => {
    if (!canEdit || !activeProblem || loadingSample) return;
    setLoadingSample(true);
    try {
      const { data } = await api.get(`/problems/${encodeURIComponent(activeProblem.id)}`);
      const prob = data?.problem ?? data;
      const nextStdin = typeof prob.sampleInput === "string" ? prob.sampleInput : localStdin;
      const starter = typeof prob.starterCode === "string" && prob.starterCode.trim() ? prob.starterCode : null;
      const patch: Partial<WhiteboardCodePanel> = { stdin: nextStdin };
      setLocalStdin(nextStdin);
      if (starter) {
        setLocalCode(starter);
        patch.code = starter;
      }
      setActiveTab("stdin");
      onChange(patch, true);
    } finally {
      setLoadingSample(false);
    }
  };

  const handleRunProblemTests = async () => {
    if (!canEdit || !activeProblem || testing || !localCode.trim()) return;
    setTesting(true);
    setActiveTab("tests");
    setTestResult(null);
    try {
      const { data } = await api.get(`/problems/${encodeURIComponent(activeProblem.id)}`);
      const prob = data?.problem ?? data;
      let cases: CodeTestCase[] = [];
      if (Array.isArray(prob.testCases)) {
        cases = prob.testCases.filter((tc: any) => !tc?.hidden && typeof tc?.output === "string");
      } else if (typeof prob.testCases === "string") {
        try {
          const parsed = JSON.parse(prob.testCases);
          if (Array.isArray(parsed)) cases = parsed.filter((tc: any) => !tc?.hidden && typeof tc?.output === "string");
        } catch { /* ignore */ }
      }
      if (cases.length === 0 && (prob.sampleInput || prob.sampleOutput)) {
        cases = [{ input: String(prob.sampleInput || ""), output: String(prob.sampleOutput || "") }];
      }
      if (cases.length === 0) {
        setTestResult({ passedCount: 0, totalTests: 0, score: 0, results: [], status: "no_tests" });
        return;
      }
      const res =
        panel.language === "cpp"
          ? await runCppTests(localCode, cases.slice(0, 10))
          : await runPythonTests(localCode, cases.slice(0, 10));
      setTestResult(res);
    } finally {
      setTesting(false);
    }
  };

  return (
    <aside className="relative flex h-full w-full flex-col border-l border-border bg-card text-foreground shadow-sm">
      {/* Draggable left resize handle (desktop) */}
      {onResizeStart && (
        <div
          onPointerDown={onResizeStart}
          title="Kéo để thay đổi chiều rộng khung code"
          className="absolute inset-y-0 -left-1 z-20 hidden w-2 cursor-col-resize transition-colors hover:bg-primary/40 lg:block"
        />
      )}
      {/* Header */}
      <div className="flex h-10 shrink-0 items-center justify-between gap-2 border-b border-border px-2.5">
        <div className="flex min-w-0 flex-1 items-center gap-1.5">
          <Code2 className="size-4 shrink-0 text-primary" />
          <input
            type="text"
            value={localTitle}
            readOnly={!canEdit}
            onChange={(e) => {
              setLocalTitle(e.target.value);
              onChange({ title: e.target.value });
            }}
            className="w-16 min-w-0 flex-1 truncate rounded bg-transparent px-1 py-0.5 text-xs font-semibold outline-none focus:bg-muted sm:w-36 sm:flex-none"
            aria-label="Tên file code"
          />
          <div className="inline-flex h-6 shrink-0 whitespace-nowrap rounded-md border border-border bg-muted/60 p-0.5 text-[11px] font-medium">
            <button
              type="button"
              disabled={!canEdit}
              onClick={() => handleLanguageSwitch("cpp")}
              className={cn(
                "rounded px-1.5 transition-colors",
                panel.language === "cpp"
                  ? "bg-card text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground disabled:opacity-60",
              )}
            >
              C++
            </button>
            <button
              type="button"
              disabled={!canEdit}
              onClick={() => handleLanguageSwitch("python")}
              className={cn(
                "rounded px-1.5 transition-colors",
                panel.language === "python"
                  ? "bg-card text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground disabled:opacity-60",
              )}
            >
              Python
            </button>
          </div>
          {!canEdit && (
            <span className="hidden rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground sm:inline">
              Chỉ xem
            </span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {canManage && activeProblem && (
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="size-7"
              disabled={loadingSample}
              title={`Nạp starterCode & sampleInput từ "${activeProblem.title}"`}
              onClick={() => void handleLoadProblemSample()}
            >
              {loadingSample ? <Loader2 className="size-3.5 animate-spin" /> : <Download className="size-3.5 text-primary" />}
            </Button>
          )}
          {canManage && (
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="size-7"
              title={panel.allowStudentEdit ? "Đang cho HS có quyền vẽ sửa code (bấm để khóa)" : "Cho phép HS có quyền vẽ cùng sửa code"}
              onClick={() => onChange({ allowStudentEdit: !panel.allowStudentEdit }, true)}
            >
              {panel.allowStudentEdit ? (
                <Unlock className="size-3.5 text-emerald-600 dark:text-emerald-400" />
              ) : (
                <Lock className="size-3.5 text-muted-foreground" />
              )}
            </Button>
          )}
          <Button type="button" variant="ghost" size="icon-sm" className="size-7" title="Sao chép code" onClick={handleCopy}>
            {copied ? <Check className="size-3.5 text-emerald-600" /> : <Copy className="size-3.5" />}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className="size-7"
            title="Mở bản sao trong Code Lab"
            onClick={handleOpenCodeLab}
          >
            <ExternalLink className="size-3.5" />
          </Button>
          {canManage && (
            <Button type="button" variant="ghost" size="icon-sm" className="size-7" title="Đóng bảng code" onClick={onClose}>
              <X className="size-3.5" />
            </Button>
          )}
        </div>
      </div>

      {/* Editor */}
      <div className="min-h-0 flex-1">
        <Editor
          height="100%"
          language={panel.language === "cpp" ? "cpp" : "python"}
          theme={dark ? "vs-dark" : "light"}
          value={localCode}
          onChange={(val) => {
            if (!canEdit) return;
            const next = val ?? "";
            setLocalCode(next);
            onChange({ code: next });
          }}
          options={{
            readOnly: !canEdit,
            fontSize: 13,
            lineHeight: 20,
            minimap: { enabled: false },
            scrollBeyondLastLine: false,
            wordWrap: "on",
            automaticLayout: true,
            padding: { top: 8, bottom: 8 },
            renderLineHighlight: "line",
            tabSize: 4,
            fontFamily: '"Cascadia Code", "JetBrains Mono", Consolas, monospace',
          }}
        />
      </div>

      {/* Bottom I/O & Run strip */}
      <div className="flex h-44 shrink-0 flex-col border-t border-border bg-muted/25">
        <div className="flex min-h-8 shrink-0 flex-wrap items-center justify-between gap-x-2 gap-y-1 border-b border-border px-2 py-1">
          <div className="flex min-w-0 flex-wrap items-center gap-1 text-[11px] font-medium">
            <button
              type="button"
              onClick={() => setActiveTab("output")}
              className={cn(
                "rounded px-2 py-0.5 transition-colors",
                activeTab === "output" ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
              )}
            >
              Output
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("stdin")}
              className={cn(
                "rounded px-2 py-0.5 transition-colors",
                activeTab === "stdin" ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
              )}
            >
              Input
            </button>
            {activeProblem && (
              <button
                type="button"
                onClick={() => setActiveTab("tests")}
                className={cn(
                  "rounded px-2 py-0.5 transition-colors",
                  activeTab === "tests" ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
                )}
              >
                Test mẫu{testResult ? ` (${testResult.passedCount}/${testResult.totalTests})` : ""}
              </button>
            )}
            {statusText && (
              <span className={cn("ml-1 rounded px-1.5 py-0.5 text-[10px] font-semibold", statusTone)}>
                {statusText}
              </span>
            )}
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-1">
            {canDraw && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-6 gap-1 px-1.5 text-[11px] sm:px-2"
                disabled={stamping || !localCode.trim()}
                onClick={handleStamp}
                title="Chụp thẻ code (+ output) dán lên bảng"
              >
                {stamping ? <Loader2 className="size-3 animate-spin" /> : <ImagePlus className="size-3" />}
                <span className="hidden sm:inline">Dán lên bảng</span>
              </Button>
            )}
            {canEdit && activeProblem && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-6 gap-1 px-2 text-[11px]"
                disabled={testing || !localCode.trim()}
                onClick={() => void handleRunProblemTests()}
                title="Chạy toàn bộ test mẫu của đề đang ghim"
              >
                {testing ? <Loader2 className="size-3 animate-spin" /> : <FlaskConical className="size-3" />}
                Test
              </Button>
            )}
            {canEdit && (
              <Button
                type="button"
                size="sm"
                className="h-6 gap-1 px-2.5 text-[11px]"
                disabled={running || !localCode.trim()}
                onClick={handleRun}
              >
                {running ? <Loader2 className="size-3 animate-spin" /> : <Play className="size-3" />}
                Chạy
              </Button>
            )}
          </div>
        </div>

        {activeTab === "tests" ? (
          <div className="wb-scroll flex-1 overflow-auto p-2 text-xs space-y-1.5">
            {testing ? (
              <p className="flex items-center gap-1.5 text-muted-foreground"><Loader2 className="size-3.5 animate-spin" /> Đang chạy test mẫu...</p>
            ) : !testResult ? (
              <p className="text-muted-foreground/70">Bấm <b>Test</b> để kiểm tra code với các test công khai của đề đang ghim.</p>
            ) : testResult.totalTests === 0 ? (
              <p className="text-muted-foreground">Đề này không có test mẫu công khai.</p>
            ) : (
              <>
                <div className={cn("inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-semibold", testResult.status === "all_passed" ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400" : "bg-amber-500/15 text-amber-800 dark:text-amber-300")}>
                  {testResult.passedCount}/{testResult.totalTests} test đạt
                </div>
                <div className="space-y-1">
                  {testResult.results.map((r) => (
                    <div key={r.testNum} className="rounded border border-border bg-background/70 px-2 py-1 font-mono text-[11px]">
                      <div className="flex items-center justify-between">
                        <span className="inline-flex items-center gap-1 font-semibold">
                          {r.passed ? <CheckCircle2 className="size-3 text-emerald-500" /> : <XCircle className="size-3 text-rose-500" />}
                          Test #{r.testNum}
                        </span>
                        <span className="text-[10px] text-muted-foreground">{r.durationMs}ms</span>
                      </div>
                      {!r.passed && (
                        <div className="mt-1 grid grid-cols-2 gap-1.5 text-[10px]">
                          <div className="truncate text-emerald-600 dark:text-emerald-400">Mong đợi: {(r.expected || "").trim().slice(0, 60)}</div>
                          <div className="truncate text-rose-600 dark:text-rose-400">Nhận được: {(r.stdout || r.stderr || r.status).trim().slice(0, 60)}</div>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        ) : activeTab === "stdin" ? (
          <textarea
            value={localStdin}
            readOnly={!canEdit}
            onChange={(e) => {
              setLocalStdin(e.target.value);
              onChange({ stdin: e.target.value });
            }}
            placeholder="Nhập dữ liệu đầu vào (stdin)..."
            className="wb-scroll h-full w-full resize-none bg-transparent p-2 font-mono text-xs outline-none placeholder:text-muted-foreground/60"
          />
        ) : (
          <div className="wb-scroll flex-1 overflow-auto p-2 font-mono text-xs leading-relaxed">
            {panel.stderr ? (
              <pre className="whitespace-pre-wrap break-words text-rose-600 dark:text-rose-400">{panel.stderr}</pre>
            ) : panel.output ? (
              <pre className="whitespace-pre-wrap break-words text-foreground">{panel.output}</pre>
            ) : (
              <span className="text-muted-foreground/70">
                {canEdit ? "Bấm Chạy để biên dịch và đồng bộ kết quả cho cả lớp." : "Chưa có kết quả chạy."}
              </span>
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
