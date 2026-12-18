import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import katex from "katex";
import { convertToExcalidrawElements } from "@excalidraw/excalidraw";
import {
  BarChart3,
  Clock,
  Code2,
  FileText,
  GitBranch,
  Loader2,
  Pin,
  Play,
  Plus,
  Search,
  Sigma,
  Trash2,
  Upload,
  Workflow,
} from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "../../components/ui/dialog";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import api from "../../lib/api";
import { runCpp, runPython } from "../../lib/codeRunner";
import { prepareLibrary, searchText, useMaterialLibrary } from "../materials/materialLibrary";
import { cn } from "../../lib/utils";
import {
  clearRememberedBoardPin,
  loadPdfPageCount,
  parsePageRange,
  rememberBoardPin,
  renderCodeCardToPng,
  renderLatexToPng,
  renderPdfPagesToPng,
} from "./whiteboardHelpers";
import {
  buildArrayElements,
  buildBinaryTreeElements,
  buildCompareElements,
  buildCoordinateAxesElements,
  buildGraphElements,
  buildLinedPageElements,
  buildMatrixElements,
  buildProblemCardElements,
  buildSlideFrame,
  buildStackQueueElements,
} from "./whiteboardTemplates";
import type { WhiteboardPinnedProblem, WhiteboardPollView } from "./whiteboardTypes";

export type WhiteboardDialogKind =
  | null
  | "latex"
  | "mermaid"
  | "pdf"
  | "ds"
  | "problem"
  | "codecard"
  | "poll"
  | "timer"
  | "settings"
  | "savenote";

// ── 1. LaTeX Dialog ──

const LATEX_SNIPPETS = [
  { label: "O(n log n)", tex: "O(n \\log n)" },
  { label: "∑ i=1..n", tex: "\\sum_{i=1}^{n} a_i" },
  { label: "dp[i][j]", tex: "dp[i][j] = \\max(dp[i-1][j],\\; dp[i-1][j-w_i] + v_i)" },
  { label: "Phân số", tex: "\\frac{a}{b}" },
  { label: "Căn", tex: "\\sqrt{n}" },
  { label: "Tổ hợp", tex: "C_n^k = \\frac{n!}{k!(n-k)!}" },
  { label: "gcd", tex: "\\gcd(a, b) = \\gcd(b, a \\bmod b)" },
  { label: "Mod", tex: "a \\equiv b \\pmod{m}" },
  { label: "Hệ / Cases", tex: "f(n) = \\begin{cases} 1 & n \\le 1 \\\\ f(n-1) + f(n-2) & n > 1 \\end{cases}" },
  { label: "Ma trận", tex: "\\begin{pmatrix} a & b \\\\ c & d \\end{pmatrix}" },
  { label: "≤  ≥  ≠", tex: "1 \\le l \\le r \\le n,\\; a \\ne b" },
  { label: "⇒  ⇔", tex: "P \\Rightarrow Q" },
];

export function LatexInsertDialog({
  open,
  onClose,
  dark,
  onInsertBlob,
}: {
  open: boolean;
  onClose: () => void;
  dark: boolean;
  onInsertBlob: (blob: Blob, width: number, height: number, filename: string) => Promise<void>;
}) {
  const [tex, setTex] = useState("dp[i] = \\min_{j < i} \\left( dp[j] + cost(j, i) \\right)");
  // Always default to light-canonical ink + opaque subtle card background because Excalidraw
  // preserves literal colors of PNG images in dark mode; this guarantees readability across
  // all 5 eye-comfort surfaces (including chalkboard/dark) and exported white-paper PDFs.
  const [color, setColor] = useState("#1d1d1f");
  const [fontSize, setFontSize] = useState(32);
  const [withCardBg, setWithCardBg] = useState(true);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) {
      setColor("#1d1d1f");
      setWithCardBg(true);
    }
  }, [open]);

  const preview = useMemo(() => {
    if (!tex.trim()) return { html: "", error: "" };
    try {
      return {
        html: katex.renderToString(tex, { displayMode: true, throwOnError: true, strict: false }),
        error: "",
      };
    } catch (err: any) {
      return { html: "", error: err?.message || "Cú pháp LaTeX chưa đúng" };
    }
  }, [tex]);

  const handleInsert = async () => {
    if (!tex.trim() || preview.error || busy) return;
    setBusy(true);
    try {
      const bg = withCardBg ? "#ffffff" : undefined;
      const { blob, width, height } = await renderLatexToPng(tex, {
        color,
        fontSize,
        backgroundColor: bg,
        borderColor: withCardBg ? "#d4d4d8" : undefined,
      });
      await onInsertBlob(blob, width, height, "formula.png");
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Sigma className="size-4 text-primary" /> Chèn công thức toán / LaTeX
          </DialogTitle>
          <DialogDescription>Nhập mã LaTeX hoặc chọn nhanh mẫu bên dưới. Công thức sẽ được xuất ảnh sắc nét.</DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div className="flex flex-wrap gap-1.5">
            {LATEX_SNIPPETS.map((s) => (
              <button
                key={s.label}
                type="button"
                onClick={() => setTex(s.tex)}
                className="rounded-md border border-border bg-muted/60 px-2 py-0.5 text-[11px] font-medium text-foreground transition-colors hover:border-primary/40 hover:bg-primary/10 hover:text-primary"
              >
                {s.label}
              </button>
            ))}
          </div>

          <textarea
            value={tex}
            onChange={(e) => setTex(e.target.value)}
            rows={3}
            placeholder="Ví dụ: \sum_{i=1}^n i = \frac{n(n+1)}{2}"
            className="w-full rounded-lg border border-input bg-background px-3 py-2 font-mono text-xs outline-none focus:border-primary"
          />

          <div className="flex flex-wrap items-center gap-3 text-xs">
            <div className="flex items-center gap-1.5">
              <span className="text-muted-foreground">Màu chữ:</span>
              {["#1d1d1f", "#0066cc", "#c92a2a", "#047857", "#6d28d9"].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setColor(preset)}
                  title={preset}
                  className={cn(
                    "size-5 rounded-full ring-1 ring-black/20 transition-transform hover:scale-110",
                    color.toLowerCase() === preset && "ring-2 ring-primary ring-offset-1 ring-offset-background",
                  )}
                  style={{ backgroundColor: preset }}
                />
              ))}
              <input type="color" value={color} onChange={(e) => setColor(e.target.value)} aria-label="Chọn màu chữ tùy chỉnh" className="ml-0.5 h-6 w-7 cursor-pointer rounded border border-border bg-transparent" />
            </div>
            <label className="flex items-center gap-1.5">
              <span className="text-muted-foreground">Cỡ:</span>
              <select
                value={fontSize}
                onChange={(e) => setFontSize(Number(e.target.value))}
                className="h-7 rounded-md border border-input bg-background px-2 text-xs"
              >
                <option value={22}>Nhỏ</option>
                <option value={32}>Vừa</option>
                <option value={44}>Lớn</option>
                <option value={58}>Rất lớn</option>
              </select>
            </label>
            <label className="flex cursor-pointer items-center gap-1.5 select-none">
              <input type="checkbox" checked={withCardBg} onChange={(e) => setWithCardBg(e.target.checked)} className="rounded accent-primary" />
              <span>Khung nền thẻ (đọc rõ cả Sáng & Tối)</span>
            </label>
          </div>
          {!withCardBg && (
            <p className="text-[11px] text-amber-700 dark:text-amber-300">
              Lưu ý: Khi tắt khung nền, công thức có thể khó nhìn nếu giáo viên và học sinh dùng khác chế độ sáng/tối.
            </p>
          )}

          <div
            className={cn(
              "flex min-h-[84px] items-center justify-center overflow-x-auto rounded-lg border border-border px-4 py-3",
              withCardBg ? "bg-muted/40" : dark ? "bg-[#1c1c1c]" : "bg-[#f8f9fa]",
            )}
          >
            {preview.error ? (
              <p className="text-xs text-rose-500">{preview.error}</p>
            ) : preview.html ? (
              <div
                className={cn(withCardBg && "rounded-lg border border-zinc-300 bg-white px-4 py-2.5 shadow-sm")}
                style={{ color, fontSize: Math.min(28, fontSize * 0.78) }}
                dangerouslySetInnerHTML={{ __html: preview.html }}
              />
            ) : (
              <p className="text-xs text-muted-foreground">Xem trước công thức tại đây</p>
            )}
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" size="sm" onClick={onClose}>Hủy</Button>
          <Button size="sm" onClick={handleInsert} disabled={busy || !tex.trim() || Boolean(preview.error)}>
            {busy && <Loader2 className="mr-1.5 size-3.5 animate-spin" />} Chèn lên bảng
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ── 2. Mermaid Dialog ──

const MERMAID_PRESETS = [
  {
    label: "Flowchart if/else",
    code: `flowchart TD
    A[Nhập n] --> B{n % 2 == 0?}
    B -- Đúng --> C[In Chẵn]
    B -- Sai --> D[In Lẻ]
    C --> E[Kết thúc]
    D --> E`,
  },
  {
    label: "Vòng lặp for",
    code: `flowchart LR
    S[sum = 0, i = 1] --> C{i <= n?}
    C -- Đúng --> B[sum += a_i; i++]
    B --> C
    C -- Sai --> E[In sum]`,
  },
  {
    label: "Đồ thị Dijkstra",
    code: `flowchart LR
    1((1)) -->|4| 2((2))
    1 -->|2| 3((3))
    3 -->|1| 2
    2 -->|5| 4((4))
    3 -->|8| 5((5))
    4 -->|3| 5`,
  },
  {
    label: "Cây đệ quy Fib(4)",
    code: `flowchart TD
    F4["fib(4)"] --> F3["fib(3)"]
    F4 --> F2a["fib(2)"]
    F3 --> F2b["fib(2)"]
    F3 --> F1a["fib(1)"]
    F2a --> F1b["fib(1)"]
    F2a --> F0a["fib(0)"]`,
  },
  {
    label: "Trạng thái (State)",
    code: `stateDiagram-v2
    [*] --> Ready
    Ready --> Running
    Running --> Done
    Running --> Error
    Done --> [*]`,
  },
];

export function MermaidInsertDialog({
  open,
  onClose,
  onInsertElements,
}: {
  open: boolean;
  onClose: () => void;
  onInsertElements: (elements: any[]) => void;
}) {
  const [code, setCode] = useState(MERMAID_PRESETS[0].code);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const handleConvert = async () => {
    if (!code.trim() || busy) return;
    setBusy(true);
    setError("");
    try {
      const { parseMermaidToExcalidraw } = await import("@excalidraw/mermaid-to-excalidraw");
      const { elements } = await parseMermaidToExcalidraw(code, { themeVariables: { fontSize: "18px" } });
      const excalidrawElements = convertToExcalidrawElements(elements as any) as any[];
      if (!excalidrawElements.length) {
        setError("Không tạo được hình nào từ đoạn Mermaid này.");
        return;
      }
      onInsertElements(excalidrawElements);
      onClose();
    } catch (err: any) {
      setError(err?.message || "Cú pháp Mermaid chưa hợp lệ hoặc chưa được hỗ trợ.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Workflow className="size-4 text-primary" /> Mermaid → Sơ đồ chỉnh sửa được
          </DialogTitle>
          <DialogDescription>Chuyển mã Mermaid thành các khối hình Excalidraw thật để kéo thả và đổi màu trực tiếp.</DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div className="flex flex-wrap gap-1.5">
            {MERMAID_PRESETS.map((p) => (
              <button
                key={p.label}
                type="button"
                onClick={() => {
                  setCode(p.code);
                  setError("");
                }}
                className="rounded-md border border-border bg-muted/60 px-2 py-0.5 text-[11px] font-medium hover:border-primary/40 hover:bg-primary/10 hover:text-primary"
              >
                {p.label}
              </button>
            ))}
          </div>

          <textarea
            value={code}
            onChange={(e) => {
              setCode(e.target.value);
              setError("");
            }}
            rows={9}
            className="w-full rounded-lg border border-input bg-background px-3 py-2 font-mono text-xs leading-relaxed outline-none focus:border-primary"
          />
          {error && <p className="text-xs text-rose-500">{error}</p>}
        </div>

        <DialogFooter>
          <Button variant="outline" size="sm" onClick={onClose}>Hủy</Button>
          <Button size="sm" onClick={handleConvert} disabled={busy || !code.trim()}>
            {busy && <Loader2 className="mr-1.5 size-3.5 animate-spin" />} Chuyển & chèn
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ── 3. PDF Insert Dialog (local file OR CodeClass Material Library) ──

export function PdfInsertDialog({
  open,
  onClose,
  initialPdf,
  onInsertPages,
}: {
  open: boolean;
  onClose: () => void;
  initialPdf?: { title: string; url: string } | null;
  onInsertPages: (
    pages: Array<{ page: number; blob: Blob; width: number; height: number }>,
    opts: { layout: "vertical" | "horizontal"; locked: boolean; withFrames: boolean; labelPrefix: string },
  ) => Promise<void>;
}) {
  const [tab, setTab] = useState<"upload" | "library">("upload");
  const [localFile, setLocalFile] = useState<File | null>(null);
  const [localBuffer, setLocalBuffer] = useState<ArrayBuffer | null>(null);
  const [libQuery, setLibQuery] = useState("");
  const [selectedLibPdf, setSelectedLibPdf] = useState<{ title: string; url: string } | null>(null);
  const [numPages, setNumPages] = useState<number>(0);
  const [loadingMeta, setLoadingMeta] = useState(false);
  const [pageRange, setPageRange] = useState("1");
  const [layout, setLayout] = useState<"vertical" | "horizontal">("vertical");
  const [locked, setLocked] = useState(true);
  const [withFrames, setWithFrames] = useState(false);
  const [quality, setQuality] = useState(1.75);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState("");
  const [error, setError] = useState("");

  const libraryQ = useMaterialLibrary(open && tab === "library");
  const libraryPdfs = useMemo(() => {
    if (!libraryQ.data) return [];
    const prepared = prepareLibrary(libraryQ.data);
    const list: Array<{ id: string; title: string; packTitle: string; url: string; search: string }> = [];
    const seen = new Set<string>();
    for (const pack of prepared.packs) {
      for (const entry of pack.entries) {
        if (entry.type === "problem" || !entry.source || seen.has(entry.source)) continue;
        if (!entry.source.toLowerCase().includes(".pdf") && entry.type !== "pdf") continue;
        seen.add(entry.source);
        list.push({
          id: entry.id,
          title: entry.fullTitle || entry.title,
          packTitle: pack.title,
          url: entry.source,
          search: searchText(`${pack.title} ${entry.fullTitle} ${entry.year}`),
        });
      }
    }
    const q = searchText(libQuery);
    return (q ? list.filter((p) => p.search.includes(q)) : list).slice(0, 60);
  }, [libraryQ.data, libQuery]);

  const handlePickLocal = async (file: File | null) => {
    setError("");
    setLocalFile(file);
    setLocalBuffer(null);
    setNumPages(0);
    if (!file) return;
    setLoadingMeta(true);
    try {
      const info = await loadPdfPageCount(file);
      setNumPages(info.numPages);
      setLocalBuffer(info.data ?? null);
      setPageRange(info.numPages <= 3 ? `1-${info.numPages}` : "1");
    } catch (err: any) {
      setError(err?.message || "Không đọc được file PDF này.");
    } finally {
      setLoadingMeta(false);
    }
  };

  const handlePickLib = async (item: { title: string; url: string }) => {
    setError("");
    setSelectedLibPdf(item);
    setNumPages(0);
    setLoadingMeta(true);
    try {
      const info = await loadPdfPageCount(item.url);
      setNumPages(info.numPages);
      setPageRange(info.numPages <= 3 ? `1-${info.numPages}` : "1");
    } catch (err: any) {
      setError("Không tải được PDF từ thư viện (kiểm tra kết nối hoặc CORS).");
    } finally {
      setLoadingMeta(false);
    }
  };

  useEffect(() => {
    if (open && initialPdf?.url && selectedLibPdf?.url !== initialPdf.url) {
      setTab("library");
      void handlePickLib(initialPdf);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialPdf?.url]);

  const activeSource = tab === "upload" ? (localBuffer ?? localFile) : selectedLibPdf?.url ?? null;
  const parsedPages = useMemo(() => (numPages > 0 ? parsePageRange(pageRange, numPages) : []), [pageRange, numPages]);

  const handleInsert = async () => {
    if (!activeSource || parsedPages.length === 0 || busy) return;
    setBusy(true);
    setError("");
    try {
      const labelPrefix = tab === "upload" ? (localFile?.name.replace(/\.pdf$/i, "") || "PDF") : (selectedLibPdf?.title || "Đề PDF");
      const rendered = await renderPdfPagesToPng(activeSource, parsedPages, quality, (done, total) => {
        setProgress(`Đang xuất trang ${done}/${total}...`);
      });
      setProgress("Đang tải ảnh lên máy chủ...");
      await onInsertPages(rendered, { layout, locked, withFrames, labelPrefix });
      onClose();
    } catch (err: any) {
      setError(err?.message || "Chèn PDF thất bại.");
    } finally {
      setBusy(false);
      setProgress("");
    }
  };

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FileText className="size-4 text-primary" /> Chèn trang PDF lên bảng
          </DialogTitle>
          <DialogDescription>Vẽ/khoanh trực tiếp lên đề thi từ máy tính hoặc kho Tài nguyên CodeClass (tối đa 12 trang/lần).</DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div className="inline-flex min-h-8 max-w-full flex-wrap gap-0.5 rounded-lg border border-border bg-muted/50 p-0.5 text-xs font-medium">
            <button
              type="button"
              onClick={() => { setTab("upload"); setError(""); }}
              className={cn("rounded-md px-3 transition-colors", tab === "upload" ? "bg-card text-foreground shadow-sm" : "text-muted-foreground")}
            >
              Tải PDF từ máy
            </button>
            <button
              type="button"
              onClick={() => { setTab("library"); setError(""); }}
              className={cn("rounded-md px-3 transition-colors", tab === "library" ? "bg-card text-foreground shadow-sm" : "text-muted-foreground")}
            >
              Kho Tài nguyên CodeClass
            </button>
          </div>

          {tab === "upload" ? (
            <label className="flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-border bg-muted/30 px-4 py-6 text-center transition-colors hover:border-primary/50 hover:bg-primary/5">
              <Upload className="size-5 text-muted-foreground" />
              <span className="text-xs font-medium text-foreground">
                {localFile ? localFile.name : "Chọn tệp PDF từ máy tính"}
              </span>
              <span className="text-[11px] text-muted-foreground">
                {loadingMeta ? "Đang đọc số trang..." : numPages > 0 ? `${numPages} trang` : "Hỗ trợ .pdf"}
              </span>
              <input
                type="file"
                accept="application/pdf,.pdf"
                className="hidden"
                onChange={(e) => void handlePickLocal(e.target.files?.[0] ?? null)}
              />
            </label>
          ) : (
            <div className="space-y-2">
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-2 size-3.5 text-muted-foreground" />
                <Input
                  value={libQuery}
                  onChange={(e) => setLibQuery(e.target.value)}
                  placeholder="Tìm đề Chuyên Tin, HSG, Olympic, Tin học trẻ..."
                  className="h-8 pl-8 text-xs"
                />
              </div>
              <div className="wb-scroll max-h-44 overflow-y-auto rounded-lg border border-border divide-y divide-border">
                {libraryQ.isPending ? (
                  <p className="py-6 text-center text-xs text-muted-foreground">Đang tải danh sách PDF...</p>
                ) : libraryPdfs.length === 0 ? (
                  <p className="py-6 text-center text-xs text-muted-foreground">Không tìm thấy PDF phù hợp.</p>
                ) : (
                  libraryPdfs.map((item) => {
                    const active = selectedLibPdf?.url === item.url;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => void handlePickLib(item)}
                        className={cn(
                          "flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs transition-colors hover:bg-muted/60",
                          active && "bg-primary/10 text-primary",
                        )}
                      >
                        <div className="min-w-0">
                          <p className="truncate font-medium">{item.title}</p>
                          <p className="truncate text-[11px] text-muted-foreground">{item.packTitle}</p>
                        </div>
                        {active && loadingMeta && <Loader2 className="size-3.5 shrink-0 animate-spin" />}
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          )}

          {numPages > 0 && (
            <div className="grid grid-cols-1 gap-2.5 rounded-lg border border-border bg-muted/30 p-3 text-xs sm:grid-cols-2">
              <label className="space-y-1">
                <span className="font-medium text-muted-foreground">Trang cần chèn (tổng {numPages})</span>
                <Input
                  value={pageRange}
                  onChange={(e) => setPageRange(e.target.value)}
                  placeholder="VD: 1, 2-4"
                  className="h-8 text-xs"
                />
                <span className="block text-[10px] text-muted-foreground">
                  Sẽ chèn: {parsedPages.length > 0 ? parsedPages.join(", ") : "chưa hợp lệ"}
                </span>
              </label>

              <div className="space-y-2">
                <div className="flex items-center gap-2">
                  <select
                    value={layout}
                    onChange={(e) => setLayout(e.target.value as "vertical" | "horizontal")}
                    className="h-8 flex-1 rounded-md border border-input bg-background px-2 text-xs"
                  >
                    <option value="vertical">Xếp dọc (cuộn xuống)</option>
                    <option value="horizontal">Xếp ngang (trái → phải)</option>
                  </select>
                  <select
                    value={quality}
                    onChange={(e) => setQuality(Number(e.target.value))}
                    className="h-8 rounded-md border border-input bg-background px-2 text-xs"
                  >
                    <option value={1.4}>Nhẹ</option>
                    <option value={1.75}>Nét (chuẩn)</option>
                    <option value={2.2}>Rất nét</option>
                  </select>
                </div>
                <label className="flex cursor-pointer items-center gap-1.5 select-none">
                  <input type="checkbox" checked={locked} onChange={(e) => setLocked(e.target.checked)} />
                  <span>Khóa ảnh nền để vẽ đè không bị xê dịch</span>
                </label>
                <label className="flex cursor-pointer items-center gap-1.5 select-none">
                  <input type="checkbox" checked={withFrames} onChange={(e) => setWithFrames(e.target.checked)} />
                  <span>Bọc mỗi trang thành 1 Slide (Frame)</span>
                </label>
              </div>
            </div>
          )}

          {error && <p className="text-xs text-rose-500">{error}</p>}
          {progress && <p className="text-xs font-medium text-primary">{progress}</p>}
        </div>

        <DialogFooter>
          <Button variant="outline" size="sm" onClick={onClose} disabled={busy}>Hủy</Button>
          <Button size="sm" onClick={handleInsert} disabled={busy || !activeSource || parsedPages.length === 0}>
            {busy && <Loader2 className="mr-1.5 size-3.5 animate-spin" />} Chèn {parsedPages.length > 0 ? `${parsedPages.length} trang` : ""}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ── 4. Data Structure & Quick CS Template Dialog ──

export function DataStructureDialog({
  open,
  onClose,
  dark,
  origin,
  onInsertElements,
}: {
  open: boolean;
  onClose: () => void;
  dark: boolean;
  origin: { x: number; y: number };
  onInsertElements: (elements: any[]) => void;
}) {
  const [kind, setKind] = useState<"array" | "matrix" | "tree" | "graph" | "sq" | "oxy" | "frame">("array");
  // Stack/Queue
  const [sqMode, setSqMode] = useState<"stack" | "queue">("stack");
  const [sqValues, setSqValues] = useState("12, 25, 7, 40");
  // Oxy
  const [oxyRx, setOxyRx] = useState(6);
  const [oxyRy, setOxyRy] = useState(4);
  const [oxyGrid, setOxyGrid] = useState(true);
  // Array
  const [arrLabel, setArrLabel] = useState("Mảng a");
  const [arrValues, setArrValues] = useState("3, 7, 1, 9, 4, 2, 8");
  const [arrStartIdx, setArrStartIdx] = useState(0);
  const [arrPointers, setArrPointers] = useState("l:0, r:6, mid:3");
  // Matrix / DP
  const [matLabel, setMatLabel] = useState("dp[i][j]");
  const [matRows, setMatRows] = useState(5);
  const [matCols, setMatCols] = useState(6);
  const [matHeaders, setMatHeaders] = useState(true);
  const [matFillZero, setMatFillZero] = useState(false);
  // Tree
  const [treeLabel, setTreeLabel] = useState("Cây nhị phân");
  const [treeValues, setTreeValues] = useState("10, 5, 15, 2, 7, _, 20");
  // Graph
  const [graphLabel, setGraphLabel] = useState("Đồ thị");
  const [graphEdges, setGraphEdges] = useState("1 2 4\n1 3 2\n2 4 5\n3 2 1\n3 5 8\n4 5 3");
  const [graphDirected, setGraphDirected] = useState(true);
  // Slide frame
  const [frameName, setFrameName] = useState("Slide mới");
  const [frameTitle, setFrameTitle] = useState("");

  const handleInsert = () => {
    const x = Math.round(origin.x - 240);
    const y = Math.round(origin.y - 120);
    let els: any[] = [];
    if (kind === "array") {
      const vals = arrValues.split(/[,\s]+/).map((s) => s.trim()).filter(Boolean);
      const pointers = arrPointers
        .split(",")
        .map((p) => p.trim())
        .map((p) => {
          const [name, rawIdx] = p.split(":").map((s) => s.trim());
          const idx = Number(rawIdx) - arrStartIdx;
          return name && Number.isInteger(idx) ? { name, index: idx } : null;
        })
        .filter(Boolean) as Array<{ name: string; index: number }>;
      els = buildArrayElements(vals, { x, y, label: arrLabel.trim() || undefined, indexStart: arrStartIdx, pointers, dark });
    } else if (kind === "matrix") {
      els = buildMatrixElements(matRows, matCols, { x, y, label: matLabel.trim() || undefined, headers: matHeaders, fillZero: matFillZero, dark });
    } else if (kind === "tree") {
      const vals = treeValues.split(/[,\s]+/).map((s) => s.trim()).filter(Boolean);
      els = buildBinaryTreeElements(vals, { x, y, label: treeLabel.trim() || undefined, dark });
    } else if (kind === "graph") {
      els = buildGraphElements(graphEdges, { x, y, label: graphLabel.trim() || undefined, directed: graphDirected, dark });
    } else if (kind === "sq") {
      const vals = sqValues.split(/[,\s]+/).map((s) => s.trim()).filter(Boolean);
      els = buildStackQueueElements(sqMode, vals, { x, y, dark });
    } else if (kind === "oxy") {
      els = buildCoordinateAxesElements({ x: Math.round(origin.x - 320), y: Math.round(origin.y - 220), rangeX: oxyRx, rangeY: oxyRy, grid: oxyGrid, dark });
    } else if (kind === "frame") {
      els = buildSlideFrame(frameName.trim() || "Slide", { x: Math.round(origin.x - 640), y: Math.round(origin.y - 360), title: frameTitle.trim() || undefined, dark });
    }
    if (els.length > 0) onInsertElements(els);
    onClose();
  };

  const tabs: Array<{ id: typeof kind; label: string }> = [
    { id: "array", label: "Mảng 1D" },
    { id: "matrix", label: "Ma trận / DP" },
    { id: "tree", label: "Cây" },
    { id: "graph", label: "Đồ thị" },
    { id: "sq", label: "Stack / Queue" },
    { id: "oxy", label: "Trục Oxy" },
    { id: "frame", label: "Slide / Giấy" },
  ];

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <GitBranch className="size-4 text-primary" /> Chèn cấu trúc dữ liệu & mẫu giảng
          </DialogTitle>
          <DialogDescription>Sinh nhanh các khối Excalidraw chỉnh sửa trực tiếp cho bài giảng thuật toán.</DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div className="flex flex-wrap gap-1 rounded-lg border border-border bg-muted/50 p-1 text-xs font-medium">
            {tabs.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setKind(t.id)}
                className={cn(
                  "rounded-md px-2.5 py-1 transition-colors",
                  kind === t.id ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {t.label}
              </button>
            ))}
          </div>

          {kind === "array" && (
            <div className="space-y-2.5 text-xs">
              <div className="grid grid-cols-3 gap-2">
                <label className="col-span-2 space-y-1">
                  <span className="text-muted-foreground">Tiêu đề</span>
                  <Input value={arrLabel} onChange={(e) => setArrLabel(e.target.value)} className="h-8 text-xs" />
                </label>
                <label className="space-y-1">
                  <span className="text-muted-foreground">Chỉ số đầu</span>
                  <select value={arrStartIdx} onChange={(e) => setArrStartIdx(Number(e.target.value))} className="h-8 w-full rounded-md border border-input bg-background px-2 text-xs">
                    <option value={0}>0-indexed</option>
                    <option value={1}>1-indexed</option>
                  </select>
                </label>
              </div>
              <label className="block space-y-1">
                <span className="text-muted-foreground">Các phần tử (cách bởi dấu phẩy hoặc khoảng trắng, tối đa 24)</span>
                <Input value={arrValues} onChange={(e) => setArrValues(e.target.value)} className="h-8 font-mono text-xs" />
              </label>
              <label className="block space-y-1">
                <span className="text-muted-foreground">Con trỏ (tuỳ chọn, dạng <code>tên:chỉ_số</code>)</span>
                <Input value={arrPointers} onChange={(e) => setArrPointers(e.target.value)} placeholder="l:0, r:6, mid:3" className="h-8 font-mono text-xs" />
              </label>
            </div>
          )}

          {kind === "matrix" && (
            <div className="space-y-2.5 text-xs">
              <label className="block space-y-1">
                <span className="text-muted-foreground">Tiêu đề</span>
                <Input value={matLabel} onChange={(e) => setMatLabel(e.target.value)} className="h-8 text-xs" />
              </label>
              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1">
                  <span className="text-muted-foreground">Số hàng (1–12)</span>
                  <Input type="number" min={1} max={12} value={matRows} onChange={(e) => setMatRows(Number(e.target.value))} className="h-8 text-xs" />
                </label>
                <label className="space-y-1">
                  <span className="text-muted-foreground">Số cột (1–16)</span>
                  <Input type="number" min={1} max={16} value={matCols} onChange={(e) => setMatCols(Number(e.target.value))} className="h-8 text-xs" />
                </label>
              </div>
              <div className="flex items-center gap-4">
                <label className="flex cursor-pointer items-center gap-1.5">
                  <input type="checkbox" checked={matHeaders} onChange={(e) => setMatHeaders(e.target.checked)} />
                  <span>Hiện hàng/cột chỉ số</span>
                </label>
                <label className="flex cursor-pointer items-center gap-1.5">
                  <input type="checkbox" checked={matFillZero} onChange={(e) => setMatFillZero(e.target.checked)} />
                  <span>Điền sẵn số 0</span>
                </label>
              </div>
            </div>
          )}

          {kind === "tree" && (
            <div className="space-y-2.5 text-xs">
              <label className="block space-y-1">
                <span className="text-muted-foreground">Tiêu đề</span>
                <Input value={treeLabel} onChange={(e) => setTreeLabel(e.target.value)} className="h-8 text-xs" />
              </label>
              <label className="block space-y-1">
                <span className="text-muted-foreground">Danh sách nút theo tầng (dùng <code>_</code> cho nút trống, tối đa 31)</span>
                <Input value={treeValues} onChange={(e) => setTreeValues(e.target.value)} className="h-8 font-mono text-xs" />
              </label>
            </div>
          )}

          {kind === "graph" && (
            <div className="space-y-2.5 text-xs">
              <div className="flex items-end gap-2">
                <label className="flex-1 space-y-1">
                  <span className="text-muted-foreground">Tiêu đề</span>
                  <Input value={graphLabel} onChange={(e) => setGraphLabel(e.target.value)} className="h-8 text-xs" />
                </label>
                <label className="flex h-8 cursor-pointer items-center gap-1.5 rounded-md border border-border px-2.5">
                  <input type="checkbox" checked={graphDirected} onChange={(e) => setGraphDirected(e.target.checked)} />
                  <span>Có hướng</span>
                </label>
              </div>
              <label className="block space-y-1">
                <span className="text-muted-foreground">Danh sách cạnh (mỗi dòng <code>u v</code> hoặc <code>u v w</code>)</span>
                <textarea
                  rows={5}
                  value={graphEdges}
                  onChange={(e) => setGraphEdges(e.target.value)}
                  className="w-full rounded-lg border border-input bg-background px-3 py-2 font-mono text-xs outline-none focus:border-primary"
                />
              </label>
            </div>
          )}

          {kind === "sq" && (
            <div className="space-y-2.5 text-xs">
              <div className="flex gap-2">
                <button type="button" onClick={() => setSqMode("stack")} className={cn("flex-1 rounded-md border py-1.5 font-medium", sqMode === "stack" ? "border-primary bg-primary/10 text-primary" : "border-border")}>
                  Stack (LIFO · dọc)
                </button>
                <button type="button" onClick={() => setSqMode("queue")} className={cn("flex-1 rounded-md border py-1.5 font-medium", sqMode === "queue" ? "border-primary bg-primary/10 text-primary" : "border-border")}>
                  Queue (FIFO · ngang)
                </button>
              </div>
              <label className="block space-y-1">
                <span className="text-muted-foreground">Các phần tử (từ đáy → đỉnh / đầu → cuối)</span>
                <Input value={sqValues} onChange={(e) => setSqValues(e.target.value)} className="h-8 font-mono text-xs" />
              </label>
            </div>
          )}

          {kind === "oxy" && (
            <div className="space-y-2.5 text-xs">
              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1">
                  <span className="text-muted-foreground">Bán kính trục Ox (2–12)</span>
                  <Input type="number" min={2} max={12} value={oxyRx} onChange={(e) => setOxyRx(Number(e.target.value))} className="h-8 text-xs" />
                </label>
                <label className="space-y-1">
                  <span className="text-muted-foreground">Bán kính trục Oy (2–10)</span>
                  <Input type="number" min={2} max={10} value={oxyRy} onChange={(e) => setOxyRy(Number(e.target.value))} className="h-8 text-xs" />
                </label>
              </div>
              <label className="flex cursor-pointer items-center gap-1.5">
                <input type="checkbox" checked={oxyGrid} onChange={(e) => setOxyGrid(e.target.checked)} />
                <span>Hiện lưới ô vuông phụ</span>
              </label>
            </div>
          )}

          {kind === "frame" && (
            <div className="space-y-2.5 text-xs">
              <label className="block space-y-1">
                <span className="text-muted-foreground">Tên slide (hiển thị trên thanh chuyển trang)</span>
                <Input value={frameName} onChange={(e) => setFrameName(e.target.value)} className="h-8 text-xs" />
              </label>
              <label className="block space-y-1">
                <span className="text-muted-foreground">Tiêu đề lớn bên trong slide (tuỳ chọn)</span>
                <Input value={frameTitle} onChange={(e) => setFrameTitle(e.target.value)} placeholder="VD: 4. Bài tập mở rộng" className="h-8 text-xs" />
              </label>
              <div className="flex flex-wrap gap-2 pt-1">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 text-xs"
                  onClick={() => {
                    onInsertElements(buildCompareElements({ x: Math.round(origin.x - 460), y: Math.round(origin.y - 260), dark }));
                    onClose();
                  }}
                >
                  Bảng "So sánh 2 cách làm"
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 text-xs"
                  onClick={() => {
                    onInsertElements(buildLinedPageElements({ x: Math.round(origin.x - 540), y: Math.round(origin.y - 380), title: frameName.trim() || "Trang kẻ ngang", dark }));
                    onClose();
                  }}
                >
                  Trang giấy kẻ ngang
                </Button>
              </div>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" size="sm" onClick={onClose}>Hủy</Button>
          <Button size="sm" onClick={handleInsert}>Chèn lên bảng</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ── 5. Problem Picker Dialog (pin & stamp from CodeClass Problem Library) ──

export function ProblemPickerDialog({
  open,
  onClose,
  dark,
  origin,
  onPin,
  onInsertElements,
}: {
  open: boolean;
  onClose: () => void;
  dark: boolean;
  origin: { x: number; y: number };
  onPin: (problem: WhiteboardPinnedProblem) => void;
  onInsertElements: (elements: any[]) => void;
}) {
  const [query, setQuery] = useState("");
  const [debounced, setDebounced] = useState("");
  const [stampingId, setStampingId] = useState<string | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(query.trim()), 250);
    return () => clearTimeout(t);
  }, [query]);

  const listQ = useQuery({
    queryKey: ["wb-problem-picker", debounced],
    queryFn: async () => {
      const { data } = await api.get("/problems", { params: { page: 1, limit: 25, search: debounced || undefined } });
      return (Array.isArray(data) ? data : data?.problems ?? []) as Array<{
        id: string;
        title: string;
        difficulty: string;
        tier?: number | null;
      }>;
    },
    enabled: open,
    staleTime: 30_000,
  });

  const handlePinAndStamp = async (p: { id: string; title: string; difficulty: string }) => {
    setStampingId(p.id);
    try {
      const { data } = await api.get(`/problems/${encodeURIComponent(p.id)}`);
      const full = data?.problem ?? data;
      onPin({ id: p.id, title: p.title, difficulty: p.difficulty });
      onInsertElements(
        buildProblemCardElements(
          {
            id: p.id,
            title: full.title || p.title,
            difficulty: full.difficulty || p.difficulty,
            shortDescription: full.shortDescription,
            timeLimitMs: full.timeLimitMs,
            sampleInput: full.sampleInput,
            sampleOutput: full.sampleOutput,
          },
          { x: Math.round(origin.x - 260), y: Math.round(origin.y - 150), dark },
        ),
      );
      onClose();
    } finally {
      setStampingId(null);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Pin className="size-4 text-primary" /> Ghim đề bài từ Thư viện
          </DialogTitle>
          <DialogDescription>Học sinh sẽ thấy nút mở nhanh đề bài ngay trên thanh bảng, không cần rời phòng.</DialogDescription>
        </DialogHeader>

        <div className="space-y-2.5">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-2 size-3.5 text-muted-foreground" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Tìm tên bài tập..."
              className="h-8 pl-8 text-xs"
              autoFocus
            />
          </div>

          <div className="wb-scroll max-h-72 overflow-y-auto rounded-lg border border-border divide-y divide-border">
            {listQ.isPending ? (
              <p className="py-8 text-center text-xs text-muted-foreground">Đang tìm đề bài...</p>
            ) : !listQ.data?.length ? (
              <p className="py-8 text-center text-xs text-muted-foreground">Không tìm thấy bài tập nào.</p>
            ) : (
              listQ.data.map((p) => {
                const dot =
                  p.difficulty === "easy" ? "bg-emerald-500" : p.difficulty === "hard" ? "bg-rose-500" : "bg-amber-500";
                return (
                  <div key={p.id} className="flex items-center justify-between gap-2 px-3 py-2 text-xs hover:bg-muted/40">
                    <div className="flex min-w-0 items-center gap-2">
                      <span className={cn("size-2 shrink-0 rounded-full", dot)} />
                      <span className="truncate font-medium">{p.title}</span>
                      {p.tier ? (
                        <span className="shrink-0 rounded bg-muted px-1 py-0.5 text-[10px] font-semibold text-muted-foreground">
                          T{p.tier}
                        </span>
                      ) : null}
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-6 px-2 text-[11px]"
                        onClick={() => {
                          onPin({ id: p.id, title: p.title, difficulty: p.difficulty });
                          onClose();
                        }}
                      >
                        Chỉ ghim
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-6 px-2 text-[11px]"
                        disabled={stampingId === p.id}
                        onClick={() => void handlePinAndStamp(p)}
                      >
                        {stampingId === p.id ? <Loader2 className="size-3 animate-spin" /> : "Ghim & dán thẻ"}
                      </Button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ── 6. Code Card Insert Dialog ──

export function CodeCardInsertDialog({
  open,
  onClose,
  dark,
  onInsertCodeCard,
}: {
  open: boolean;
  onClose: () => void;
  dark: boolean;
  onInsertCodeCard: (opts: { code: string; language: "cpp" | "python"; title: string; output?: string; theme: "dark" | "light" }) => Promise<void>;
}) {
  const [language, setLanguage] = useState<"cpp" | "python">("cpp");
  const [title, setTitle] = useState("binary_search.cpp");
  const [code, setCode] = useState(`int l = 0, r = n - 1, ans = -1;\nwhile (l <= r) {\n    int mid = l + (r - l) / 2;\n    if (a[mid] >= x) { ans = mid; r = mid - 1; }\n    else l = mid + 1;\n}`);
  const [stdin, setStdin] = useState("");
  const [output, setOutput] = useState("");
  const [theme, setTheme] = useState<"dark" | "light">(dark ? "dark" : "dark");
  const [running, setRunning] = useState(false);
  const [busy, setBusy] = useState(false);

  const handleRun = async () => {
    if (!code.trim() || running) return;
    setRunning(true);
    try {
      const res = language === "cpp" ? await runCpp(code, stdin) : await runPython(code, stdin);
      setOutput(res.status === "success" ? (res.stdout || res.output || "") : (res.stderr || res.output || "Lỗi"));
    } finally {
      setRunning(false);
    }
  };

  const handleInsert = async () => {
    if (!code.trim() || busy) return;
    setBusy(true);
    try {
      await onInsertCodeCard({ code, language, title, output: output.trim() || undefined, theme });
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Code2 className="size-4 text-primary" /> Chèn thẻ Code có tô màu
          </DialogTitle>
          <DialogDescription>Học sinh bấm vào thẻ code trên bảng có thể mở thẳng trong Code Lab hoặc Code live.</DialogDescription>
        </DialogHeader>

        <div className="space-y-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <Input value={title} onChange={(e) => setTitle(e.target.value)} className="h-8 flex-1 text-xs" placeholder="Tên file..." />
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value as "cpp" | "python")}
              className="h-8 rounded-md border border-input bg-background px-2 text-xs"
            >
              <option value="cpp">C++</option>
              <option value="python">Python</option>
            </select>
            <select
              value={theme}
              onChange={(e) => setTheme(e.target.value as "dark" | "light")}
              className="h-8 rounded-md border border-input bg-background px-2 text-xs"
            >
              <option value="dark">Nền tối</option>
              <option value="light">Nền sáng</option>
            </select>
          </div>
          <textarea
            rows={8}
            value={code}
            onChange={(e) => setCode(e.target.value)}
            className="w-full rounded-lg border border-input bg-background px-3 py-2 font-mono text-xs leading-relaxed outline-none focus:border-primary"
          />
          <div className="grid grid-cols-2 gap-2">
            <textarea
              rows={2}
              value={stdin}
              onChange={(e) => setStdin(e.target.value)}
              placeholder="stdin (nếu muốn chạy thử)"
              className="rounded-lg border border-input bg-background px-2.5 py-1.5 font-mono text-[11px] outline-none focus:border-primary"
            />
            <textarea
              rows={2}
              value={output}
              onChange={(e) => setOutput(e.target.value)}
              placeholder="Output đính kèm (tuỳ chọn)"
              className="rounded-lg border border-input bg-background px-2.5 py-1.5 font-mono text-[11px] outline-none focus:border-primary"
            />
          </div>
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" size="sm" onClick={handleRun} disabled={running || !code.trim()}>
            {running ? <Loader2 className="mr-1 size-3.5 animate-spin" /> : <Play className="mr-1 size-3.5" />} Chạy thử
          </Button>
          <Button type="button" size="sm" onClick={handleInsert} disabled={busy || !code.trim()}>
            {busy && <Loader2 className="mr-1 size-3.5 animate-spin" />} Chèn thẻ code
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ── 7. Quick Poll Dialog ──

const POLL_PRESETS = [
  { q: "Các em đã hiểu phần này chưa?", opts: ["Hiểu rõ rồi", "Hơi lờ mờ, cần thêm ví dụ", "Chưa hiểu, giảng lại giúp em"] },
  { q: "Độ phức tạp thời gian của thuật toán này là?", opts: ["O(n)", "O(n log n)", "O(n²)", "O(log n)"] },
  { q: "Các em sẵn sàng làm bài thực hành chưa?", opts: ["Sẵn sàng!", "Chờ em thêm 2 phút"] },
];

export function PollCreateDialog({
  open,
  onClose,
  pollHistory = [],
  onCreate,
}: {
  open: boolean;
  onClose: () => void;
  pollHistory?: WhiteboardPollView[];
  onCreate: (question: string, options: string[], anonymous: boolean) => void;
}) {
  const [question, setQuestion] = useState(POLL_PRESETS[0].q);
  const [options, setOptions] = useState<string[]>([...POLL_PRESETS[0].opts]);
  const [anonymous, setAnonymous] = useState(false);

  const handleSubmit = () => {
    const cleanOpts = options.map((o) => o.trim()).filter(Boolean);
    if (!question.trim() || cleanOpts.length < 2) return;
    onCreate(question.trim(), cleanOpts, anonymous);
    onClose();
  };

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <BarChart3 className="size-4 text-primary" /> Bình chọn nhanh trong lớp
          </DialogTitle>
          <DialogDescription>Hiển thị trực tiếp trên màn hình cả lớp và cập nhật kết quả theo thời gian thực.</DialogDescription>
        </DialogHeader>

        <div className="space-y-3 text-xs">
          <div className="flex flex-wrap gap-1.5">
            {POLL_PRESETS.map((p, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => { setQuestion(p.q); setOptions([...p.opts]); }}
                className="rounded-md border border-border bg-muted/60 px-2 py-0.5 text-[11px] hover:border-primary/40 hover:text-primary"
              >
                {p.q.slice(0, 26)}...
              </button>
            ))}
          </div>
          <label className="block space-y-1">
            <span className="text-muted-foreground">Câu hỏi</span>
            <Input value={question} onChange={(e) => setQuestion(e.target.value)} className="h-8 text-xs" />
          </label>
          <div className="space-y-1.5">
            <span className="text-muted-foreground">Lựa chọn (2–5)</span>
            {options.map((opt, idx) => (
              <div key={idx} className="flex items-center gap-1.5">
                <Input
                  value={opt}
                  onChange={(e) => setOptions((prev) => prev.map((v, i) => (i === idx ? e.target.value : v)))}
                  placeholder={`Phương án ${idx + 1}`}
                  className="h-8 text-xs"
                />
                {options.length > 2 && (
                  <Button type="button" variant="ghost" size="icon-sm" onClick={() => setOptions((prev) => prev.filter((_, i) => i !== idx))}>
                    <Trash2 className="size-3.5 text-muted-foreground" />
                  </Button>
                )}
              </div>
            ))}
            {options.length < 5 && (
              <Button type="button" variant="ghost" size="sm" className="h-7 gap-1 px-2 text-[11px]" onClick={() => setOptions((prev) => [...prev, ""])}>
                <Plus className="size-3" /> Thêm lựa chọn
              </Button>
            )}
          </div>
          <label className="flex cursor-pointer items-center gap-1.5 select-none">
            <input type="checkbox" checked={anonymous} onChange={(e) => setAnonymous(e.target.checked)} />
            <span>Bình chọn ẩn danh (không hiện tên học sinh cho giáo viên)</span>
          </label>

          {pollHistory.length > 0 && (
            <div className="space-y-1.5 border-t border-border pt-2">
              <p className="font-medium text-muted-foreground">Các câu đã hỏi trong phiên ({pollHistory.length})</p>
              <div className="wb-scroll max-h-28 space-y-1.5 overflow-y-auto">
                {pollHistory.map((h) => (
                  <div key={h.id} className="rounded-md border border-border bg-muted/25 px-2.5 py-1.5 text-[11px]">
                    <p className="font-medium">{h.question} <span className="text-muted-foreground">({h.total} lượt)</span></p>
                    <p className="mt-0.5 text-[10px] text-muted-foreground">
                      {h.options.map((o, i) => `${o}: ${h.counts[i] ?? 0}`).join(" · ")}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" size="sm" onClick={onClose}>Hủy</Button>
          <Button size="sm" onClick={handleSubmit} disabled={!question.trim() || options.filter((o) => o.trim()).length < 2}>
            Phát bình chọn
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ── 8. Timer Setup Dialog ──

export function TimerSetupDialog({
  open,
  onClose,
  onStart,
}: {
  open: boolean;
  onClose: () => void;
  onStart: (seconds: number, label: string) => void;
}) {
  const [minutes, setMinutes] = useState(5);
  const [label, setLabel] = useState("Suy nghĩ bài tập");

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Clock className="size-4 text-primary" /> Đồng hồ đếm ngược
          </DialogTitle>
          <DialogDescription>Hiển thị đồng bộ cho toàn bộ học sinh đang xem bảng.</DialogDescription>
        </DialogHeader>

        <div className="space-y-3 text-xs">
          <div className="flex flex-wrap gap-1.5">
            {[1, 2, 3, 5, 10, 15, 20].map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMinutes(m)}
                className={cn(
                  "rounded-md border px-2.5 py-1 font-medium tabular-nums transition-colors",
                  minutes === m ? "border-primary bg-primary/10 text-primary" : "border-border bg-muted/40 hover:bg-muted",
                )}
              >
                {m} phút
              </button>
            ))}
          </div>
          <label className="block space-y-1">
            <span className="text-muted-foreground">Số phút tuỳ chọn</span>
            <Input type="number" min={1} max={180} value={minutes} onChange={(e) => setMinutes(Math.max(1, Number(e.target.value) || 1))} className="h-8 text-xs" />
          </label>
          <label className="block space-y-1">
            <span className="text-muted-foreground">Nhãn (tuỳ chọn)</span>
            <Input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="VD: Làm bài 1" className="h-8 text-xs" />
          </label>
        </div>

        <DialogFooter>
          <Button variant="outline" size="sm" onClick={onClose}>Hủy</Button>
          <Button
            size="sm"
            onClick={() => {
              onStart(Math.max(10, Math.round(minutes * 60)), label.trim());
              onClose();
            }}
          >
            Bắt đầu đếm ngược
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ── 9. Board Access & Security Settings Dialog ──

export function BoardSettingsDialog({
  open,
  onClose,
  boardId,
  initial,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  boardId: string;
  initial: { accessMode: "all" | "course" | "pin"; courseId: string | null; lockStaffElements: boolean };
  onSaved: (next: { accessMode: "all" | "course" | "pin"; courseId: string | null; lockStaffElements: boolean }) => void;
}) {
  const [accessMode, setAccessMode] = useState<"all" | "course" | "pin">(initial.accessMode);
  const [courseId, setCourseId] = useState(initial.courseId || "");
  const [lockStaffElements, setLockStaffElements] = useState(initial.lockStaffElements);
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (open) {
      setAccessMode(initial.accessMode);
      setCourseId(initial.courseId || "");
      setLockStaffElements(initial.lockStaffElements);
      setPin("");
      setError("");
    }
  }, [open, initial.accessMode, initial.courseId, initial.lockStaffElements]);

  const coursesQ = useQuery<Array<{ id: string; title: string }>>({
    queryKey: ["wb-courses-select"],
    queryFn: () =>
      api.get("/courses").then((r) => {
        const raw = Array.isArray(r.data) ? r.data : r.data?.courses ?? [];
        return raw.map((c: any) => ({ id: c.id, title: c.title }));
      }),
    enabled: open,
    staleTime: 60_000,
  });

  const handleSave = async () => {
    setError("");
    if (accessMode === "course" && !courseId) {
      setError("Hãy chọn khóa học khi giới hạn theo khóa.");
      return;
    }
    if (accessMode === "pin" && initial.accessMode !== "pin" && pin.trim().length < 4) {
      setError("Nhập mã PIN ít nhất 4 ký tự.");
      return;
    }
    setBusy(true);
    try {
      await api.patch(`/whiteboards/${encodeURIComponent(boardId)}`, {
        accessMode,
        courseId: courseId || null,
        lockStaffElements,
        ...(pin.trim() ? { pin: pin.trim() } : {}),
      });
      if (accessMode === "pin" && pin.trim()) rememberBoardPin(boardId, pin.trim());
      else if (accessMode !== "pin") clearRememberedBoardPin(boardId);
      onSaved({ accessMode, courseId: courseId || null, lockStaffElements });
      onClose();
    } catch (err: any) {
      setError(err?.response?.data?.error || "Lưu cài đặt thất bại.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Cài đặt quyền truy cập bảng</DialogTitle>
          <DialogDescription>Kiểm soát ai được phép vào xem và mức độ bảo vệ nét vẽ của giáo viên.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3 text-xs">
          <label className="block space-y-1">
            <span className="font-medium text-muted-foreground">Khóa học gắn kèm</span>
            <select
              value={courseId}
              onChange={(e) => setCourseId(e.target.value)}
              className="h-8 w-full rounded-md border border-input bg-background px-2 text-xs"
            >
              <option value="">Chung (không gắn khóa)</option>
              {(coursesQ.data ?? []).map((c) => (
                <option key={c.id} value={c.id}>{c.title}</option>
              ))}
            </select>
          </label>
          <label className="block space-y-1">
            <span className="font-medium text-muted-foreground">Ai có thể mở bảng khi LIVE / Xem lại?</span>
            <select
              value={accessMode}
              onChange={(e) => setAccessMode(e.target.value as any)}
              className="h-8 w-full rounded-md border border-input bg-background px-2 text-xs"
            >
              <option value="all">Tất cả học sinh</option>
              <option value="course">Chỉ học sinh thuộc khóa học gắn kèm</option>
              <option value="pin">Yêu cầu nhập mã PIN</option>
            </select>
          </label>
          {accessMode === "pin" && (
            <label className="block space-y-1">
              <span className="font-medium text-muted-foreground">
                {initial.accessMode === "pin" ? "Đổi mã PIN mới (để trống nếu giữ nguyên)" : "Mã PIN (4–16 ký tự)"}
              </span>
              <Input
                value={pin}
                onChange={(e) => setPin(e.target.value)}
                maxLength={16}
                placeholder="VD: 2026"
                className="h-8 font-mono text-xs"
              />
            </label>
          )}
          <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-border bg-muted/30 px-3 py-2">
            <input type="checkbox" checked={lockStaffElements} onChange={(e) => setLockStaffElements(e.target.checked)} />
            <div>
              <p className="font-medium">Tự khóa nét vẽ của giáo viên</p>
              <p className="text-[10px] text-muted-foreground">Học sinh có quyền vẽ chỉ được sửa/xóa nét của chính mình</p>
            </div>
          </label>
          {error && <p className="text-xs text-rose-500">{error}</p>}
        </div>
        <DialogFooter>
          <Button variant="outline" size="sm" onClick={onClose} disabled={busy}>Hủy</Button>
          <Button size="sm" onClick={() => void handleSave()} disabled={busy}>
            {busy && <Loader2 className="mr-1.5 size-3.5 animate-spin" />} Lưu cài đặt
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ── 10. Save to Lesson Notes Dialog ──

export function SaveToLessonNoteDialog({
  open,
  onClose,
  defaultCourseId,
  defaultTitle,
  hasCode,
  saving,
  onConfirm,
}: {
  open: boolean;
  onClose: () => void;
  defaultCourseId: string | null;
  defaultTitle: string;
  hasCode: boolean;
  saving: boolean;
  onConfirm: (opts: { courseId: string; title: string; lessonDay: string; includeCode: boolean; publish: boolean }) => Promise<void>;
}) {
  const todayVn = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Ho_Chi_Minh" });
  const [courseId, setCourseId] = useState(defaultCourseId || "");
  const [noteTitle, setNoteTitle] = useState(defaultTitle);
  const [lessonDay, setLessonDay] = useState(todayVn);
  const [includeCode, setIncludeCode] = useState(true);
  const [publish, setPublish] = useState(false);

  const coursesQ = useQuery<Array<{ id: string; title: string }>>({
    queryKey: ["wb-lesson-note-courses"],
    queryFn: () =>
      api.get("/lesson-notes/courses").then((r) => (Array.isArray(r.data) ? r.data : [])),
    enabled: open,
    staleTime: 60_000,
  });

  useEffect(() => {
    if (!open) return;
    setNoteTitle(defaultTitle);
    setLessonDay(todayVn());
    setIncludeCode(hasCode);
    setPublish(false);
    setCourseId(defaultCourseId || "");
  }, [open, defaultTitle, defaultCourseId, hasCode]);

  useEffect(() => {
    if (open && !courseId && coursesQ.data && coursesQ.data.length > 0) {
      setCourseId(defaultCourseId || coursesQ.data[0].id);
    }
  }, [open, courseId, coursesQ.data, defaultCourseId]);

  const handleSubmit = async () => {
    if (!courseId || !noteTitle.trim() || saving) return;
    await onConfirm({
      courseId,
      title: noteTitle.trim().slice(0, 160),
      lessonDay: lessonDay || todayVn(),
      includeCode: hasCode && includeCode,
      publish,
    });
  };

  return (
    <Dialog open={open} onOpenChange={(v) => !v && !saving && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Lưu sang Ghi chú buổi học</DialogTitle>
          <DialogDescription>
            Tự động xuất các slide (hoặc cắt dọc thành nhiều trang A4 rõ nét nếu viết tự do) sang mục Ghi chú buổi học.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3 text-xs">
          <label className="block space-y-1">
            <span className="font-medium text-muted-foreground">Chọn khóa học</span>
            {coursesQ.isPending ? (
              <div className="flex h-8 items-center gap-1.5 text-muted-foreground">
                <Loader2 className="size-3.5 animate-spin" /> Đang tải khóa học...
              </div>
            ) : (coursesQ.data ?? []).length === 0 ? (
              <p className="rounded-md border border-amber-500/30 bg-amber-500/10 px-2.5 py-2 text-amber-800 dark:text-amber-300">
                Chưa có khóa học nào. Hãy tạo khóa học trước khi lưu ghi chú.
              </p>
            ) : (
              <select
                value={courseId}
                onChange={(e) => setCourseId(e.target.value)}
                className="h-8 w-full rounded-md border border-input bg-background px-2 text-xs"
              >
                {(coursesQ.data ?? []).map((c) => (
                  <option key={c.id} value={c.id}>{c.title}</option>
                ))}
              </select>
            )}
          </label>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-[1fr_140px]">
            <label className="block space-y-1">
              <span className="font-medium text-muted-foreground">Tiêu đề ghi chú</span>
              <Input value={noteTitle} onChange={(e) => setNoteTitle(e.target.value)} maxLength={160} className="h-8 text-xs" />
            </label>
            <label className="block space-y-1">
              <span className="font-medium text-muted-foreground">Ngày học</span>
              <Input type="date" value={lessonDay} onChange={(e) => setLessonDay(e.target.value)} className="h-8 text-xs" />
            </label>
          </div>
          <div className="space-y-1.5 pt-0.5">
            {hasCode && (
              <label className="flex cursor-pointer items-center gap-2 select-none">
                <input type="checkbox" checked={includeCode} onChange={(e) => setIncludeCode(e.target.checked)} className="accent-primary" />
                <span>Đính kèm đoạn Code live hiện tại</span>
              </label>
            )}
            <label className="flex cursor-pointer items-center gap-2 select-none">
              <input type="checkbox" checked={publish} onChange={(e) => setPublish(e.target.checked)} className="accent-primary" />
              <span>Xuất bản ngay cho học sinh xem (bỏ chọn để lưu bản nháp)</span>
            </label>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" size="sm" onClick={onClose} disabled={saving}>Hủy</Button>
          <Button size="sm" onClick={() => void handleSubmit()} disabled={saving || !courseId || !noteTitle.trim()}>
            {saving && <Loader2 className="mr-1.5 size-3.5 animate-spin" />}
            {saving ? "Đang xuất ảnh..." : "Lưu ghi chú"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// Re-export helper to silence unused import warning if needed
export { renderCodeCardToPng };
