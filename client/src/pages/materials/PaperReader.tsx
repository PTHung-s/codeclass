import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { ArrowRight, ArrowUpRight, CheckCircle2, ChevronLeft, ChevronRight, Clock3, FileText, Loader2, Presentation } from "lucide-react";
import { Document, Page, pdfjs } from "react-pdf";
import "react-pdf/dist/Page/TextLayer.css";
import { useAuthContext } from "../../contexts/AuthContext";
import { EMPTY_STATUS_MAP, markPaperOpened, useProblemStatuses } from "../../hooks/useProblemStatuses";
import { useToast } from "../../hooks/useToast";
import api from "../../lib/api";
import { isStaff } from "../../lib/roles";
import { Button, buttonVariants } from "../../components/ui/button";
import { EmptyState, ErrorState } from "../../components/ui/StateViews";
import { SkeletonBase } from "../../components/ui/skeletons";
import { cn } from "../../lib/utils";
import { ProblemStatusPill } from "./MaterialDetail";
import { getPaper, prepareLibrary, useMaterialLibrary, type PaperQuestion } from "./materialLibrary";

pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();

type Paper = NonNullable<ReturnType<typeof getPaper>>;
type PdfDocument = Parameters<NonNullable<React.ComponentProps<typeof Document>["onLoadSuccess"]>>[0];

async function readQuestionHeadings(document: PdfDocument) {
  const questions = new Map<number, PaperQuestion>();
  for (let page = 1; page <= document.numPages; page++) {
    const content = await (await document.getPage(page)).getTextContent();
    const lines = [];
    let line = "";
    for (const item of content.items) {
      if (!("str" in item)) continue;
      line += item.str;
      if (item.hasEOL) {
        lines.push(line);
        line = "";
      }
    }
    lines.push(line);
    for (const text of lines) {
      const heading = /^\s*(?:đề\s*)?(?:bài|câu(?:\s*hỏi)?)\s*(\d{1,2})\s*([.:)\-–—(].*)$/iu.exec(text.normalize("NFC"));
      if (!heading) continue;
      const number = Number(heading[1]);
      if (number < 1 || questions.has(number)) continue;
      const title = heading[2].replace(/^\s*\([^)]*(?:điểm|đ)\)\s*/iu, "").replace(/^[\s.:)\-–—]+/, "");
      questions.set(number, { number, title: title.length <= 100 ? title : undefined, page });
    }
  }
  return [...questions.values()];
}

function ReadingPane({ paper, pack }: { paper: Paper; pack?: { id: string; slug?: string | null; title: string } }) {
  const { user } = useAuthContext();
  const staff = isStaff(user?.role);
  const navigate = useNavigate();
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const [openingBoard, setOpeningBoard] = useState(false);
  const { data: statusData } = useProblemStatuses();
  const statuses = statusData ?? EMPTY_STATUS_MAP;
  const [document, setDocument] = useState<PdfDocument>();
  const [headings, setHeadings] = useState<PaperQuestion[]>([]);
  const [width, setWidth] = useState(0);
  const [zoom, setZoom] = useState(1);
  const frame = useRef<HTMLDivElement>(null);
  const maxPage = document?.numPages ?? 1;
  const rawPage = Number(params.get("page") || 1);
  const page = Math.max(1, Math.min(maxPage, Number.isSafeInteger(rawPage) ? rawPage : 1));
  const selected = Number(params.get("question"));

  useEffect(() => {
    if (!frame.current) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)));
    observer.observe(frame.current);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!document) return;
    let active = true;
    void readQuestionHeadings(document).then((value) => {
      if (active) setHeadings(value);
    }).catch(() => {
      if (active) setHeadings([]);
    });
    return () => { active = false; };
  }, [document]);

  const questions = useMemo(() => {
    const found = new Map<number, Paper["questions"][number]>(headings.map((question) => [question.number, question]));
    for (const question of paper.questions) {
      const inferred = found.get(question.number);
      found.set(question.number, { ...question, title: question.title || inferred?.title, page: question.page ?? inferred?.page });
    }
    return [...found.values()].sort((a, b) => a.number - b.number);
  }, [headings, paper.questions]);

  function goTo(target: number, question?: number) {
    const next = new URLSearchParams(params);
    next.set("page", String(Math.max(1, Math.min(maxPage, target))));
    if (question) next.set("question", String(question));
    else next.delete("question");
    setParams(next, { replace: true });
  }

  useEffect(() => {
    if (!document) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
      const t = e.target as HTMLElement | null;
      if (!t || t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable) return;
      if (e.key === "ArrowLeft" && page > 1) { e.preventDefault(); goTo(page - 1); }
      else if (e.key === "ArrowRight" && page < maxPage) { e.preventDefault(); goTo(page + 1); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const original = `${paper.source}${document ? `#page=${page}` : ""}`;
  return (
    <div className={cn("grid items-start gap-3", questions.length && "lg:grid-cols-[minmax(0,1fr)_minmax(16rem,20rem)]")}>
      <section aria-label="Bản đề PDF" className="min-w-0 overflow-hidden rounded-lg border bg-card">
        <div className="flex min-h-11 flex-wrap items-center justify-between gap-1 border-b px-2 py-1 sm:px-3">
          <div className="flex items-center gap-1">
            <Button type="button" variant="ghost" size="icon" aria-label="Trang trước" disabled={page === 1} onClick={() => goTo(page - 1)}><ChevronLeft size={17} /></Button>
            <select aria-label="Trang PDF" className="h-8 rounded-md bg-card pl-1.5 text-sm tabular-nums outline-offset-2"
              value={page} disabled={!document} onChange={(event) => goTo(Number(event.target.value))}>
              {Array.from({ length: maxPage }, (_, index) => <option key={index} value={index + 1}>{index + 1} / {maxPage}</option>)}
            </select>
            <Button type="button" variant="ghost" size="icon" aria-label="Trang sau" disabled={page === maxPage} onClick={() => goTo(page + 1)}><ChevronRight size={17} /></Button>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2.5">
            <select aria-label="Thu phóng PDF" className="h-8 rounded-md bg-card pl-1.5 text-sm outline-offset-2"
              value={zoom} disabled={!document} onChange={(event) => setZoom(Number(event.target.value))}>
              <option value={0.75}>75%</option>
              <option value={1}>Vừa khung</option>
              <option value={1.25}>125%</option>
              <option value={1.5}>150%</option>
            </select>
            {staff && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="gap-1.5"
                disabled={openingBoard}
                onClick={async () => {
                  setOpeningBoard(true);
                  try {
                    const { data } = await api.post<{ id: string }>("/whiteboards", {
                      title: paper.title.slice(0, 140),
                      status: "live",
                    });
                    navigate(
                      `/whiteboard/${data.id}?pdfUrl=${encodeURIComponent(paper.source)}&pdfTitle=${encodeURIComponent(paper.title)}`,
                    );
                  } catch {
                    toast.error({ title: "Không mở được bảng dạy học" });
                  } finally {
                    setOpeningBoard(false);
                  }
                }}
              >
                {openingBoard ? <Loader2 size={14} className="animate-spin" /> : <Presentation size={14} className="text-primary" />}
                Giảng trên bảng
              </Button>
            )}
            <a href={original} target="_blank" rel="noreferrer" className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "gap-1.5")}>
              PDF gốc <ArrowUpRight size={15} />
            </a>
          </div>
        </div>
        <div className="bg-muted/65 p-2 sm:p-4" ref={frame}>
          <Document file={paper.source} onLoadSuccess={setDocument}
            loading={<SkeletonBase className="mx-auto aspect-[3/4] w-full max-w-[820px] rounded-sm" />}
            error={<div role="alert" className="flex flex-wrap items-center gap-2 px-3 py-8 text-sm">Không đọc được bản PDF. <a className="font-medium text-primary underline" href={original} target="_blank" rel="noreferrer">Mở PDF gốc</a></div>}>
            {width > 0 && (
              <div className="overflow-x-auto">
                <Page key={page} pageNumber={page} width={Math.min(width, 1080)} scale={zoom}
                  renderAnnotationLayer={false} className="mx-auto w-fit shadow-sm"
                  error={<p role="alert" className="p-4 text-sm text-muted-foreground">Không tải được trang PDF.</p>} />
              </div>
            )}
          </Document>
        </div>
      </section>
      {questions.length > 0 && (() => {
        const linked = questions.filter((q) => Boolean(q.problemId));
        const solvedLinked = linked.filter((q) => statuses[q.problemId!]?.status === "solved").length;
        return (
        <aside aria-label="Câu hỏi trong đề" className="order-first overflow-hidden rounded-lg border bg-card lg:sticky lg:top-0 lg:order-none">
          <div className="flex min-h-11 items-center justify-between gap-2 border-b px-3.5">
            <h2 className="text-sm font-semibold">Câu hỏi <span className="ml-1.5 text-xs font-medium tabular-nums text-muted-foreground">{questions.length}</span></h2>
            {linked.length > 0 && (
              <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium tabular-nums text-muted-foreground">
                {solvedLinked}/{linked.length} đạt
              </span>
            )}
          </div>
          <ol className="max-h-60 divide-y divide-border overflow-y-auto lg:max-h-[calc(100dvh-13rem)]">
            {questions.map((question) => {
              const qStatus = question.problemId ? statuses[question.problemId] : undefined;
              const isSolved = qStatus?.status === "solved";
              const isJudging = qStatus?.status === "judging";
              const isAttempted = qStatus?.status === "attempted";
              return (
              <li key={question.number} className={cn("flex min-h-12 items-center gap-2 px-3 py-2", selected === question.number && "bg-primary/5")}>
                <button type="button" onClick={() => goTo(question.page ?? page, question.number)} disabled={!document || !question.page}
                  aria-current={selected === question.number ? "true" : undefined}
                  className="flex min-w-0 flex-1 items-start gap-2 text-left disabled:cursor-default enabled:hover:text-primary">
                  <span className={cn(
                    "mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded text-xs font-medium tabular-nums",
                    isSolved ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                    : isJudging ? "bg-sky-500/15 text-sky-700 dark:text-sky-300"
                    : isAttempted ? "bg-amber-500/15 text-amber-800 dark:text-amber-300"
                    : "bg-muted text-muted-foreground",
                  )}>
                    {isSolved ? <CheckCircle2 size={12} /> : isJudging ? <Loader2 size={11} className="animate-spin" /> : isAttempted ? <Clock3 size={11} /> : question.number}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="line-clamp-2 block text-sm font-medium leading-snug" title={question.title}>{question.title || `Câu ${question.number}`}</span>
                    {qStatus && <span className="mt-1 inline-block"><ProblemStatusPill status={qStatus} compact /></span>}
                  </span>
                </button>
                {question.problemId ? (
                  <Link
                    to={`/problems/${question.problemId}`}
                    state={{
                      fromMaterials: true,
                      fromPackTitle: pack?.title,
                      fromPackPath: pack ? `/materials/${encodeURIComponent(pack.slug || pack.id)}` : undefined,
                      fromPaperTitle: paper.title,
                      fromPaperPath: `${window.location.pathname}${window.location.search}`,
                    }}
                    aria-label={`Làm bài ${question.number}${question.title ? `: ${question.title}` : ""}`}
                    className={cn(buttonVariants({ size: "xs", variant: isSolved ? "outline" : "default" }), "shrink-0")}>
                    {isSolved ? "Xem lại" : isAttempted ? "Tiếp tục" : "Làm bài"} <ArrowRight size={13} />
                  </Link>
                ) : (
                  <span
                    className="shrink-0 text-xs text-muted-foreground"
                    title={question.note || "Chưa có bộ test chấm tự động"}
                  >
                    Đọc đề
                  </span>
                )}
              </li>
              );
            })}
          </ol>
        </aside>
        );
      })()}
    </div>
  );
}

export default function PaperReader() {
  const { user } = useAuthContext();
  const { id, paperId } = useParams();
  const library = useMaterialLibrary();
  const pack = useMemo(() => library.data && prepareLibrary(library.data, id).packs[0], [library.data, id]);
  const paper = useMemo(() => pack && paperId ? getPaper(pack, paperId) : undefined, [pack, paperId]);

  useEffect(() => {
    if (user?.id && pack && paperId && paper) {
      markPaperOpened(user.id, `${pack.slug || pack.id}:${paperId}`);
    }
  }, [user?.id, pack, paperId, paper]);

  if (library.isPending) return <SkeletonBase className="h-96 rounded-lg" />;
  if (!library.data) return <ErrorState title="Không tải được đề" onRetry={() => void library.refetch()} />;

  return (
    <div className="mx-auto max-w-[1580px]">
      {paper ? <ReadingPane key={paper.source} paper={paper} pack={pack} /> : <EmptyState icon={<FileText size={21} />} title="Không tìm thấy bản đề" />}
    </div>
  );
}
