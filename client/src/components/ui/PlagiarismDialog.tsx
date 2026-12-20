import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, Loader2, ShieldAlert } from "lucide-react";
import api from "../../lib/api";
import { cn } from "../../lib/utils";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "./dialog";
import { Badge } from "./badge";
import { Button } from "./button";

interface PlagiarismStudent {
  id: string;
  name: string;
  nickname?: string | null;
  score?: number | null;
  code: string;
  language: string;
}

interface PlagiarismJevVerdict {
  verdict: "peer_copy" | "textbook_convergence" | "shared_external_source" | "independent" | "uncertain";
  confidence: number;
  copyProbability: number;
  textbookProbability: number;
  rubricScore: number;
  label: string;
  model: string;
}

interface PlagiarismPair {
  studentA: PlagiarismStudent;
  studentB: PlagiarismStudent;
  similarity: number;
  jaccard: number;
  containment: number;
  sharedFingerprints: number;
  tokenCountA: number;
  tokenCountB: number;
  questionId?: string;
  questionLabel?: string;
  jevVerdict?: PlagiarismJevVerdict;
}

interface PlagiarismResponse {
  scannedStudents: number;
  scannedQuestions?: number;
  threshold: number;
  pairs: PlagiarismPair[];
  jevUsed?: boolean;
  jevModel?: string | null;
}

function getJevBadgeClass(verdict: PlagiarismJevVerdict["verdict"]): string {
  switch (verdict) {
    case "peer_copy":
      return "bg-rose-600 text-white border-rose-600";
    case "shared_external_source":
      return "bg-orange-500/15 text-orange-700 dark:text-orange-300 border-orange-500/35";
    case "textbook_convergence":
    case "independent":
      return "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/35";
    default:
      return "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/35";
  }
}

export default function PlagiarismDialog({
  open,
  onClose,
  endpoint,
  title,
}: {
  open: boolean;
  onClose: () => void;
  endpoint: string;
  title: string;
}) {
  const [thresholdPct, setThresholdPct] = useState(72);
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [hideTextbook, setHideTextbook] = useState(false);

  const query = useQuery<PlagiarismResponse>({
    queryKey: ["plagiarism-scan", endpoint, thresholdPct],
    queryFn: () =>
      api.get(endpoint, { params: { threshold: thresholdPct / 100 } }).then((r) => r.data),
    enabled: open && Boolean(endpoint),
  });

  const allPairs = query.data?.pairs || [];
  const textbookCount = allPairs.filter(
    (p) => p.jevVerdict?.verdict === "textbook_convergence" || p.jevVerdict?.verdict === "independent",
  ).length;
  const pairs = hideTextbook
    ? allPairs.filter(
        (p) => p.jevVerdict?.verdict !== "textbook_convergence" && p.jevVerdict?.verdict !== "independent",
      )
    : allPairs;
  const activePair = pairs[selectedIdx] || pairs[0] || null;

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-5xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <ShieldAlert className="h-4 w-4 text-amber-500" />
            {title}
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-3">
          {/* Controls */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-muted/40 px-3 py-2 text-xs">
            <div className="flex flex-wrap items-center gap-3">
              <span className="font-medium text-foreground">
                Ngưỡng nghi ngờ: <strong className="tabular-nums text-primary">{thresholdPct}%</strong>
              </span>
              <input
                type="range"
                min={55}
                max={95}
                step={5}
                value={thresholdPct}
                onChange={(e) => {
                  setSelectedIdx(0);
                  setThresholdPct(Number(e.target.value));
                }}
                className="w-36 accent-primary"
              />
              {query.data?.jevUsed && textbookCount > 0 && (
                <label className="inline-flex cursor-pointer items-center gap-1.5 font-medium text-muted-foreground">
                  <input
                    type="checkbox"
                    checked={hideTextbook}
                    onChange={(e) => {
                      setSelectedIdx(0);
                      setHideTextbook(e.target.checked);
                    }}
                    className="size-3.5 rounded border-border accent-primary"
                  />
                  Ẩn cặp trùng khung cơ bản ({textbookCount})
                </label>
              )}
            </div>
            {query.data && (
              <div className="flex flex-wrap items-center gap-2 text-muted-foreground tabular-nums">
                {query.data.jevUsed && (
                  <Badge variant="outline" className="border-primary/30 bg-primary/10 text-[10px] leading-normal text-primary">
                    Jev 1.16 đã thẩm định
                  </Badge>
                )}
                <span>
                  Đã quét <strong>{query.data.scannedStudents}</strong> học sinh ·{" "}
                  <strong className={pairs.length ? "text-rose-600 dark:text-rose-400" : "text-emerald-600"}>
                    {pairs.length}
                  </strong>{" "}
                  cặp hiển thị
                </span>
              </div>
            )}
          </div>

          {query.isLoading ? (
            <div className="flex items-center justify-center py-14 text-sm text-muted-foreground">
              <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Đang chuẩn hóa AST/token &amp; quét vân tay Winnowing...
            </div>
          ) : query.isError ? (
            <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-4 text-xs text-rose-700 dark:text-rose-300">
              Không quét được tương đồng code. Vui lòng thử lại.
            </div>
          ) : pairs.length === 0 ? (
            <div className="py-12 text-center">
              <CheckCircle2 className="mx-auto mb-2 h-9 w-9 text-emerald-500" />
              <p className="text-sm font-medium text-foreground">Không phát hiện cặp bài giống nhau vượt {thresholdPct}%</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Thuật toán đã tự động bỏ qua chú thích, khoảng trắng và đổi tên biến trước khi so sánh.
              </p>
            </div>
          ) : (
            <div className="grid gap-3 lg:grid-cols-[280px_1fr]">
              {/* Pair list */}
              <div className="max-h-[56vh] space-y-1.5 overflow-y-auto pr-1">
                {pairs.map((p, i) => {
                  const pct = Math.round(p.similarity * 100);
                  const severe = pct >= 90;
                  const active = (activePair === p);
                  return (
                    <button
                      key={`${p.questionId || "p"}-${p.studentA.id}-${p.studentB.id}-${i}`}
                      type="button"
                      onClick={() => setSelectedIdx(i)}
                      className={cn(
                        "w-full rounded-lg border p-2.5 text-left text-xs transition-colors",
                        active ? "border-primary bg-primary/5 ring-1 ring-primary/30" : "border-border bg-card hover:bg-muted/40",
                      )}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <Badge
                          variant="secondary"
                          className={cn(
                            "text-[10px] font-bold tabular-nums",
                            severe
                              ? "bg-rose-500/15 text-rose-700 dark:text-rose-300"
                              : "bg-amber-500/15 text-amber-700 dark:text-amber-300",
                          )}
                        >
                          <AlertTriangle className="mr-1 h-3 w-3" />
                          {pct}% giống
                        </Badge>
                        <span className="text-[10px] text-muted-foreground tabular-nums">
                          {p.sharedFingerprints} cụm khớp
                        </span>
                      </div>
                      {p.jevVerdict && (
                        <div className="mt-1.5">
                          <Badge
                            variant="outline"
                            className={cn(
                              "text-[10px] font-semibold leading-normal",
                              getJevBadgeClass(p.jevVerdict.verdict),
                            )}
                          >
                            Jev 1.16: {p.jevVerdict.label} {Math.round(p.jevVerdict.confidence * 100)}%
                          </Badge>
                        </div>
                      )}
                      {p.questionLabel && (
                        <p className="mt-1 truncate text-[10px] font-medium text-primary">
                          {p.questionLabel}
                        </p>
                      )}
                      <p className="mt-1 truncate font-semibold text-foreground">
                        {p.studentA.name} ↔ {p.studentB.name}
                      </p>
                    </button>
                  );
                })}
              </div>

              {/* Side-by-side comparison */}
              {activePair && (
                <div className="space-y-2 overflow-hidden">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                    <div className="flex flex-wrap items-center gap-2">
                      <span>
                        Jaccard: <strong>{Math.round(activePair.jaccard * 100)}%</strong> · Containment:{" "}
                        <strong>{Math.round(activePair.containment * 100)}%</strong>
                      </span>
                      {activePair.jevVerdict && (
                        <Badge
                          variant="outline"
                          className={cn(
                            "text-[10px] font-semibold leading-normal",
                            getJevBadgeClass(activePair.jevVerdict.verdict),
                          )}
                        >
                          Jev 1.16: {activePair.jevVerdict.label} ({Math.round(activePair.jevVerdict.confidence * 100)}%) · Mức{" "}
                          {activePair.jevVerdict.rubricScore.toFixed(1)}/3
                        </Badge>
                      )}
                    </div>
                    <span>
                      {activePair.tokenCountA} vs {activePair.tokenCountB} tokens chuẩn hóa
                    </span>
                  </div>
                  <div className="grid gap-2 md:grid-cols-2">
                    {[activePair.studentA, activePair.studentB].map((st, idx) => (
                      <div key={`${st.id}-${idx}`} className="overflow-hidden rounded-lg border border-slate-800 bg-slate-950">
                        <div className="flex items-center justify-between border-b border-slate-800 bg-slate-900 px-3 py-1.5 text-xs text-slate-200">
                          <span className="truncate font-semibold">{st.name}</span>
                          <span className="shrink-0 text-[10px] uppercase text-slate-400">
                            {st.language} {st.score != null ? `· ${st.score}đ` : ""}
                          </span>
                        </div>
                        <pre className="max-h-[48vh] overflow-auto p-3 font-mono text-[11px] leading-relaxed text-slate-100">
                          {st.code}
                        </pre>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="flex justify-end border-t pt-2">
            <Button type="button" variant="outline" size="sm" onClick={onClose}>
              Đóng
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
