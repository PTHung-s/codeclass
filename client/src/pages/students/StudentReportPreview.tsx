import { useState } from "react";
import { Eye, Printer } from "lucide-react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Button, buttonVariants } from "../../components/ui/button";
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "../../components/ui/dialog";
import { buildReportMarkdown, type Report } from "./studentReportDocument";
import "./student-report-preview.css";

export default function StudentReportPreview({ report, canWrite }: { report: Report; canWrite: boolean }) {
  const [showDraft, setShowDraft] = useState(false);
  const savedDraft = canWrite ? report.feedback.draft : null;
  const published = report.feedback.published?.fields;
  const canPreviewDraft = !!(savedDraft?.comment || savedDraft?.nextSteps)
    && (savedDraft?.comment !== published?.comment || savedDraft?.nextSteps !== published?.nextSteps);
  const draft = showDraft && canPreviewDraft ? savedDraft ?? null : null;
  const markdown = buildReportMarkdown(report, draft);

  function downloadMarkdown() {
    const url = URL.createObjectURL(new Blob([markdown], { type: "text/markdown;charset=utf-8" }));
    const link = document.createElement("a");
    const { type, key } = report.period;
    const period = type === "overall" ? "tong-quan" : `${type === "week" ? "tuan" : "thang"}-${key}`;
    link.href = url;
    link.download = `phieu-bao-cao-${period}${draft ? "-nhap" : ""}.md`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <Dialog onOpenChange={(open) => { if (!open) setShowDraft(false); }}>
      <DialogTrigger type="button" className={buttonVariants({ size: "sm", variant: "outline" })}>
        <Eye /> Xem trước
      </DialogTrigger>
      <DialogContent className="student-report-preview flex max-h-[92dvh] max-w-[calc(100%-1rem)] flex-col gap-0 overflow-hidden rounded-lg p-0 sm:max-w-[46rem]">
        <div className="no-print border-b border-border px-3 py-2.5 pr-12 sm:px-4 sm:pr-12">
          <div className="flex min-h-7 flex-wrap items-center justify-between gap-2">
            <DialogTitle>Xem trước</DialogTitle>
            <div className="flex items-center gap-1.5">
              <Button type="button" size="sm" variant="outline" onClick={downloadMarkdown}>Tải .md</Button>
              <Button type="button" size="sm" onClick={() => window.print()}><Printer /> In / Lưu PDF</Button>
            </div>
          </div>
          {canPreviewDraft && (
            <div className="mt-2 flex flex-wrap gap-1" role="group" aria-label="Phiên bản phiếu">
              <Button type="button" size="xs" variant={draft ? "ghost" : "secondary"} aria-pressed={!draft} onClick={() => setShowDraft(false)}>Bản học sinh xem</Button>
              <Button type="button" size="xs" variant={draft ? "secondary" : "ghost"} aria-pressed={!!draft} onClick={() => setShowDraft(true)}>Nháp đã lưu</Button>
            </div>
          )}
        </div>
        <div className="student-report-preview-scroll min-h-0 overflow-y-auto overscroll-contain bg-muted/50 p-2 sm:p-4">
          <article aria-label="Phiếu báo cáo học tập" className="student-report-paper">
            <ReactMarkdown remarkPlugins={[remarkGfm]} skipHtml disallowedElements={["a", "img", "input"]} unwrapDisallowed>
              {markdown}
            </ReactMarkdown>
          </article>
        </div>
      </DialogContent>
    </Dialog>
  );
}
