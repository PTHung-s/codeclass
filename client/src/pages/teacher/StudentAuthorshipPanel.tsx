import { useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Loader2,
  MessageSquareText,
  ScanSearch,
  ShieldAlert,
  ShieldCheck,
  ShieldQuestion,
  Sparkles,
  XCircle,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "../../components/ui/card";
import { Button } from "../../components/ui/button";
import { Badge } from "../../components/ui/badge";
import { useToast } from "../../hooks/useToast";
import {
  reviewAuthorshipAudit,
  runAuthorshipForensic,
  type CodeAuthorshipAuditDTO,
  type ForensicReportDTO,
  type StudentAuthorshipSectionDTO,
} from "../../lib/supervisionApi";
import { cn } from "../../lib/utils";

const VERDICT_META: Record<
  CodeAuthorshipAuditDTO["verdict"],
  { label: string; cls: string; icon: typeof ShieldCheck }
> = {
  suspected_copy: {
    label: "Nghi copy bài",
    cls: "border-rose-500/40 bg-rose-600 text-white hover:bg-rose-600",
    icon: ShieldAlert,
  },
  suspected_ai: {
    label: "Nghi dùng AI",
    cls: "border-red-500/35 bg-red-500/15 text-red-700 dark:text-red-300",
    icon: ShieldAlert,
  },
  watch: {
    label: "Cần theo dõi",
    cls: "border-amber-500/35 bg-amber-500/15 text-amber-700 dark:text-amber-300",
    icon: ShieldQuestion,
  },
  authentic: {
    label: "Khớp tự code",
    cls: "border-emerald-500/30 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
    icon: ShieldCheck,
  },
};

const TEACHER_STATUS_META: Record<
  CodeAuthorshipAuditDTO["teacherStatus"],
  { label: string; cls: string }
> = {
  pending: { label: "Chờ kiểm tra", cls: "border-border bg-muted/60 text-muted-foreground" },
  confirmed_cheating: { label: "Đã xác nhận AI/Copy", cls: "border-red-500/40 bg-red-600 text-white" },
  confirmed_authentic: { label: "Đã xác nhận tự code", cls: "border-emerald-500/40 bg-emerald-600 text-white" },
  dismissed: { label: "Đã bỏ qua", cls: "border-slate-400/40 bg-slate-500/15 text-slate-700 dark:text-slate-300" },
};

export default function StudentAuthorshipPanel({
  authorship,
  scanning,
  onScan,
  onChanged,
}: {
  authorship?: StudentAuthorshipSectionDTO;
  scanning: boolean;
  onScan: () => void;
  onChanged: () => void;
}) {
  const toast = useToast();
  const [filter, setFilter] = useState<"flagged" | "all">("flagged");
  const [expandedCodeIds, setExpandedCodeIds] = useState<Set<string>>(new Set());
  const [forensicBusyId, setForensicBusyId] = useState<string | null>(null);
  const [reviewBusyId, setReviewBusyId] = useState<string | null>(null);
  const [forensicMap, setForensicMap] = useState<Record<string, ForensicReportDTO>>({});

  const audits = authorship?.audits || [];

  const flaggedAudits = useMemo(
    () =>
      audits.filter(
        (a) =>
          a.verdict === "suspected_ai" ||
          a.verdict === "suspected_copy" ||
          a.verdict === "watch" ||
          a.teacherStatus === "confirmed_cheating",
      ),
    [audits],
  );

  const visibleAudits = filter === "flagged" && flaggedAudits.length > 0 ? flaggedAudits : filter === "flagged" ? [] : audits;

  const toggleCode = (id: string) => {
    setExpandedCodeIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleForensic = async (auditId: string) => {
    setForensicBusyId(auditId);
    try {
      const res = await runAuthorshipForensic(auditId);
      setForensicMap((prev) => ({ ...prev, [auditId]: res.forensic }));
      toast.success({ title: "Đã tạo phân tích chuyên sâu & câu hỏi vấn đáp." });
      onChanged();
    } catch {
      toast.error({ title: "Không thể phân tích chuyên sâu bài nộp." });
    } finally {
      setForensicBusyId(null);
    }
  };

  const handleReview = async (
    auditId: string,
    decision: "confirmed_cheating" | "confirmed_authentic" | "dismissed",
  ) => {
    setReviewBusyId(auditId);
    try {
      await reviewAuthorshipAudit(auditId, { decision });
      toast.success({
        title:
          decision === "confirmed_authentic"
            ? "Đã xác nhận tự code & cập nhật vân tay gốc."
            : decision === "confirmed_cheating"
              ? "Đã đánh dấu AI/Copy & loại khỏi vân tay gốc."
              : "Đã bỏ qua cảnh báo.",
      });
      onChanged();
    } catch {
      toast.error({ title: "Không lưu được quyết định." });
    } finally {
      setReviewBusyId(null);
    }
  };

  const scoreColor = (score: number) => {
    if (score >= 85) return "text-emerald-600 dark:text-emerald-400";
    if (score >= 65) return "text-amber-600 dark:text-amber-400";
    return "text-red-600 dark:text-red-400";
  };

  return (
    <Card id="authorship" className="scroll-mt-20">
      <CardHeader className="space-y-3 border-b pb-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <CardTitle className="flex items-center gap-2 text-base">
              <ShieldAlert className="size-4 text-primary" />
              Kiểm tra tính xác thực code (Tự code / Copy / AI)
              <Badge variant="outline" className="text-[10px] font-normal text-muted-foreground">
                Chỉ giáo viên xem
              </Badge>
            </CardTitle>
            <p className="text-xs text-muted-foreground">
              So sánh từng bài nộp với vân tay tự code gốc, dấu hiệu bố cục AI, hành vi gõ/dán và bài của các bạn cùng lớp.
            </p>
          </div>
          <Button size="sm" variant="outline" onClick={onScan} disabled={scanning}>
            {scanning ? <Loader2 className="mr-1.5 size-3.5 animate-spin" /> : <ScanSearch className="mr-1.5 size-3.5" />}
            Quét lại bài nộp
          </Button>
        </div>

        {/* Summary Callout */}
        {authorship && (
          <div className="flex flex-col gap-3 rounded-xl border bg-muted/25 p-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0 space-y-0.5">
              <p className="text-xs font-semibold text-foreground">
                Độ tin cậy tự code:{" "}
                <span className={cn("font-mono text-sm font-bold", scoreColor(authorship.authenticityScore))}>
                  {authorship.authenticityScore}%
                </span>
                {authorship.flaggedCount > 0 && (
                  <span className="ml-2 text-rose-600 dark:text-rose-400">
                    · {authorship.flaggedCount} bài nghi vấn đang mở
                  </span>
                )}
              </p>
              <p className="text-xs text-muted-foreground">
                {authorship.trueCapabilitySummary || "Chưa có dữ liệu bài nộp sạch để ước lượng thực lực tự code."}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={() => setFilter("flagged")}
                className={cn(
                  "rounded-full px-3 py-1 text-xs font-medium transition-colors",
                  filter === "flagged"
                    ? "bg-foreground text-background"
                    : "bg-background text-muted-foreground hover:text-foreground",
                )}
              >
                Cần kiểm tra ({flaggedAudits.length})
              </button>
              <button
                type="button"
                onClick={() => setFilter("all")}
                className={cn(
                  "rounded-full px-3 py-1 text-xs font-medium transition-colors",
                  filter === "all"
                    ? "bg-foreground text-background"
                    : "bg-background text-muted-foreground hover:text-foreground",
                )}
              >
                Tất cả ({audits.length})
              </button>
            </div>
          </div>
        )}
      </CardHeader>

      <CardContent className="space-y-3 p-4">
        {audits.length === 0 ? (
          <p className="rounded-lg border border-dashed py-8 text-center text-sm text-muted-foreground">
            Chưa có bài nộp code nào được quét. Nhấn <strong>Quét lại bài nộp</strong> sau khi học sinh nộp bài.
          </p>
        ) : visibleAudits.length === 0 ? (
          <div className="rounded-lg border border-emerald-500/25 bg-emerald-500/[0.05] px-4 py-6 text-center text-xs text-emerald-700 dark:text-emerald-300">
            <CheckCircle2 className="mx-auto mb-1.5 size-5" />
            Không phát hiện bài nộp nghi vấn AI hoặc copy code nào.{" "}
            <button type="button" onClick={() => setFilter("all")} className="font-semibold underline">
              Xem tất cả {audits.length} bài đã quét
            </button>
          </div>
        ) : (
          visibleAudits.map((a) => {
            const vm = VERDICT_META[a.verdict] || VERDICT_META.authentic;
            const VIcon = vm.icon;
            const tm = TEACHER_STATUS_META[a.teacherStatus] || TEACHER_STATUS_META.pending;
            const forensic = forensicMap[a.id] || a.forensic;
            const codeOpen = expandedCodeIds.has(a.id);
            const m = a.metrics;

            return (
              <div
                key={a.id}
                className={cn(
                  "space-y-3 rounded-xl border p-3.5 text-xs transition-colors",
                  a.verdict === "suspected_copy" || a.verdict === "suspected_ai"
                    ? a.teacherStatus === "confirmed_authentic" || a.teacherStatus === "dismissed"
                      ? "bg-muted/20 opacity-85"
                      : "border-rose-500/35 bg-rose-500/[0.03]"
                    : a.verdict === "watch"
                      ? "border-amber-500/30 bg-amber-500/[0.03]"
                      : "bg-card",
                )}
              >
                {/* Header row */}
                <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge variant="outline" className={cn("gap-1 text-[11px]", vm.cls)}>
                        <VIcon className="size-3" />
                        {vm.label} · {a.suspicionScore}/100
                      </Badge>
                      <Badge variant="outline" className={cn("text-[10px]", tm.cls)}>
                        {tm.label}
                      </Badge>
                      <Badge variant="secondary" className="font-mono text-[10px]">
                        {a.language.toUpperCase()}
                      </Badge>
                      {m?.jevDecision && (() => {
                        const j = m.jevDecision;
                        const pct = Math.round((j.peerChoice === "textbook_convergence" || j.peerChoice === "independent" || j.peerChoice === "peer_copy" ? (j.peerProb ?? j.authorshipProb) : j.authorshipProb) * 100);
                        let label = `Jev 1.16: ${j.authorshipChoice}`;
                        let cls = "border-primary/30 bg-primary/10 text-primary";
                        if (j.peerChoice === "textbook_convergence" && (j.peerProb ?? 0) >= 0.7) {
                          label = `Jev 1.16: Trùng khung cơ bản ${pct}%`;
                          cls = "border-emerald-500/35 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300";
                        } else if (j.peerChoice === "independent" && (j.peerProb ?? 0) >= 0.7) {
                          label = `Jev 1.16: Độc lập ${pct}%`;
                          cls = "border-emerald-500/35 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300";
                        } else if (j.peerChoice === "peer_copy" && (j.peerProb ?? 0) >= 0.65) {
                          label = `Jev 1.16: Nghi chép bài ${pct}%`;
                          cls = "border-rose-500/40 bg-rose-600 text-white";
                        } else if (j.authorshipChoice === "ai_generated") {
                          label = `Jev 1.16: Giống AI ${pct}%`;
                          cls = "border-red-500/35 bg-red-500/15 text-red-700 dark:text-red-300";
                        } else if (j.authorshipChoice === "local_ide_paste") {
                          label = `Jev 1.16: Code IDE ngoài ${pct}%`;
                          cls = "border-amber-500/35 bg-amber-500/15 text-amber-700 dark:text-amber-300";
                        } else if (j.authorshipChoice === "authentic") {
                          label = `Jev 1.16: Khớp tự code ${pct}%`;
                          cls = "border-emerald-500/35 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300";
                        } else {
                          label = `Jev 1.16: Cần xem thêm`;
                          cls = "border-amber-500/35 bg-amber-500/15 text-amber-700 dark:text-amber-300";
                        }
                        return (
                          <Badge variant="outline" className={cn("text-[10px] font-semibold leading-normal", cls)}>
                            {label} · {j.rubricScore.toFixed(1)}/3
                          </Badge>
                        );
                      })()}
                    </div>
                    <h4 className="text-sm font-bold text-foreground">{a.problemTitle}</h4>
                    <p className="text-[11px] text-muted-foreground">
                      Nộp lúc {new Date(a.submittedAt).toLocaleString("vi-VN")}
                    </p>
                  </div>

                  {/* Score breakdown */}
                  <div className="flex flex-wrap gap-1.5 sm:justify-end">
                    <span className="rounded-md bg-muted px-2 py-1 text-[11px] leading-normal tabular-nums">
                      Lệch style <strong>{a.styleDriftScore}</strong>
                    </span>
                    <span className="rounded-md bg-muted px-2 py-1 text-[11px] leading-normal tabular-nums">
                      Tín hiệu AI <strong>{a.aiSignalScore}</strong>
                    </span>
                    <span className="rounded-md bg-muted px-2 py-1 text-[11px] leading-normal tabular-nums">
                      Gõ/Dán <strong>{a.telemetryScore}</strong>
                    </span>
                    {a.peerSimilarity !== null && a.peerSimilarity > 0 && (
                      <span className="rounded-md bg-rose-500/15 px-2 py-1 text-[11px] font-semibold leading-normal tabular-nums text-rose-700 dark:text-rose-300">
                        Giống {a.matchedStudentName}: {Math.round(a.peerSimilarity * 100)}%
                      </span>
                    )}
                  </div>
                </div>

                {/* Compact baseline vs submission comparison */}
                {m && m.baselineSampleCount > 0 && (
                  <div className="grid grid-cols-2 gap-2.5 rounded-lg border bg-background/80 p-2.5 text-[11px] sm:grid-cols-5">
                    <div>
                      <p className="text-muted-foreground">Tên biến TB</p>
                      <p className="font-semibold tabular-nums">
                        {m.baselineAvgIdLen} →{" "}
                        <span className={cn(m.submissionAvgIdLen >= m.baselineAvgIdLen + 2 ? "text-rose-600 dark:text-rose-400" : "text-foreground")}>
                          {m.submissionAvgIdLen}
                        </span>
                      </p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">Comment</p>
                      <p className="font-semibold tabular-nums">
                        {m.baselineCommentPct}% →{" "}
                        <span className={cn(m.submissionCommentPct >= m.baselineCommentPct + 10 ? "text-rose-600 dark:text-rose-400" : "text-foreground")}>
                          {m.submissionCommentPct}%
                        </span>
                      </p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">Số dòng</p>
                      <p className="font-semibold tabular-nums">
                        {m.baselineAvgLines} →{" "}
                        <span className={cn(m.baselineAvgLines > 0 && m.submissionLines >= m.baselineAvgLines * 2 ? "text-rose-600 dark:text-rose-400" : "text-foreground")}>
                          {m.submissionLines}
                        </span>
                      </p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">Cấu trúc</p>
                      <p className="break-words font-semibold leading-snug">
                        {m.baselineHelperOrClass} →{" "}
                        <span className={cn(m.baselineHelperOrClass !== m.submissionHelperOrClass && /Class|hàm/.test(m.submissionHelperOrClass) ? "text-amber-700 dark:text-amber-400" : "text-foreground")}>
                          {m.submissionHelperOrClass}
                        </span>
                      </p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">Tốc độ / Dán</p>
                      <p
                        className={cn(
                          "font-semibold leading-snug tabular-nums",
                          (m.submissionTypingSpeed !== null && m.submissionTypingSpeed >= 500) || (m.pastedChars !== null && m.pastedChars >= 120)
                            ? "text-rose-600 dark:text-rose-400"
                            : "text-foreground",
                        )}
                      >
                        {m.submissionTypingSpeed ? `${m.submissionTypingSpeed.toLocaleString("vi-VN")} kt/p` : "—"}
                        {m.pastedChars ? ` · dán ${m.pastedChars}` : ""}
                        {m.activeTimeSeconds !== null ? ` · ${m.activeTimeSeconds}s` : ""}
                      </p>
                    </div>
                  </div>
                )}

                {/* Evidence bullets */}
                {a.reasons.length > 0 && (
                  <ul className="space-y-1 text-xs text-foreground/90">
                    {a.reasons.map((r) => (
                      <li key={r.code} className="flex items-start gap-2">
                        <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-amber-500" />
                        <span>
                          <strong>{r.label}:</strong> <span className="text-muted-foreground">{r.detail}</span>
                        </span>
                      </li>
                    ))}
                  </ul>
                )}

                {/* Forensic report + 2 oral check questions */}
                {forensic && (
                  <div className="space-y-2 rounded-lg border border-primary/25 bg-primary/[0.04] p-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1 font-semibold text-primary">
                        <MessageSquareText className="size-3.5" />
                        {forensic.source === "ai" ? "Nhận định giám định AI" : "Gợi ý kiểm tra nhanh"}
                      </span>
                      <Badge variant="outline" className="text-[10px]">
                        Độ tin cậy: {forensic.confidenceLabel}
                      </Badge>
                    </div>
                    <p className="text-xs text-foreground/90">{forensic.verdictSummary}</p>
                    {forensic.oralCheckQuestions.length > 0 && (
                      <div className="space-y-1 border-t border-primary/15 pt-2">
                        <p className="font-semibold text-foreground">Câu hỏi vấn đáp gợi ý để kiểm chứng trên lớp:</p>
                        <ol className="list-decimal space-y-1 pl-4 text-xs text-foreground/90">
                          {forensic.oralCheckQuestions.map((q, idx) => (
                            <li key={idx}>{q}</li>
                          ))}
                        </ol>
                      </div>
                    )}
                  </div>
                )}

                {/* Actions bar */}
                <div className="flex flex-wrap items-center gap-2 border-t pt-2.5">
                  <Button
                    size="xs"
                    variant="outline"
                    onClick={() => void handleForensic(a.id)}
                    disabled={forensicBusyId === a.id}
                  >
                    {forensicBusyId === a.id ? (
                      <Loader2 className="mr-1 size-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="mr-1 size-3.5" />
                    )}
                    Phân tích + Câu hỏi vấn đáp
                  </Button>

                  {a.codeSnapshot && (
                    <Button size="xs" variant="ghost" onClick={() => toggleCode(a.id)}>
                      {codeOpen ? <ChevronUp className="mr-1 size-3.5" /> : <ChevronDown className="mr-1 size-3.5" />}
                      {codeOpen ? "Ẩn code" : "Xem code"}
                    </Button>
                  )}

                  <div className="flex flex-wrap items-center gap-1.5 sm:ml-auto">
                    <Button
                      size="xs"
                      variant="outline"
                      className="border-emerald-500/40 text-emerald-700 hover:bg-emerald-500/10 dark:text-emerald-300"
                      disabled={reviewBusyId === a.id || a.teacherStatus === "confirmed_authentic"}
                      onClick={() => void handleReview(a.id, "confirmed_authentic")}
                    >
                      <CheckCircle2 className="mr-1 size-3" /> Xác nhận tự code
                    </Button>
                    <Button
                      size="xs"
                      variant="outline"
                      className="border-red-500/40 text-red-700 hover:bg-red-500/10 dark:text-red-300"
                      disabled={reviewBusyId === a.id || a.teacherStatus === "confirmed_cheating"}
                      onClick={() => void handleReview(a.id, "confirmed_cheating")}
                    >
                      <XCircle className="mr-1 size-3" /> Đánh dấu AI/Copy
                    </Button>
                    <Button
                      size="xs"
                      variant="ghost"
                      disabled={reviewBusyId === a.id || a.teacherStatus === "dismissed"}
                      onClick={() => void handleReview(a.id, "dismissed")}
                    >
                      Bỏ qua
                    </Button>
                  </div>
                </div>

                {/* Collapsible code viewer */}
                {codeOpen && a.codeSnapshot && (
                  <pre className="max-h-72 overflow-x-auto overflow-y-auto rounded-lg border border-slate-800 bg-slate-950 p-3 font-mono text-[11px] leading-relaxed text-slate-100">
                    {a.codeSnapshot}
                  </pre>
                )}
              </div>
            );
          })
        )}
      </CardContent>
    </Card>
  );
}
