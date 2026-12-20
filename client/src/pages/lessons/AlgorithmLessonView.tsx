import { isValidElement, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import "katex/dist/katex.min.css";
import {
  ArrowLeft, ArrowRight, BookOpen, CheckCircle2, ChevronDown, ChevronRight,
  ClipboardList, Clock, Code2, Columns2, Eye, ImageIcon, Layers3, Lightbulb,
  ListChecks, Lock, Menu, PanelRightClose, PanelRightOpen, PlayCircle, Target,
  Video,
} from "lucide-react";
import { BlockStageVisualizer, resolveBlockVizScene } from "../../components/lessons/blockViz";
import LessonIdePanel, { type LessonIdePayload, type LessonMistakeItem } from "../../components/lessons/LessonIdePanel";
import LessonInlineCodeCard from "../../components/lessons/LessonInlineCodeCard";
import LessonVideoPlayer from "../../components/lessons/LessonVideoPlayer";
import { exerciseLevels, languageForCourse, type ExerciseLevelKey } from "../../lib/courseExperience";
import {
  useLessonTitles, useStructuredCourseContent, useStructuredLesson,
  type StructuredBlock, type StructuredExercise, type StructuredLesson,
} from "../../hooks/useAlgorithmCourseContent";
import { Button } from "../../components/ui/button";
import { Badge } from "../../components/ui/badge";
import { Sheet, SheetContent, SheetTrigger } from "../../components/ui/sheet";
import { cn } from "../../lib/utils";

/* ─── types ─── */
interface FlatLesson {
  id: string;
  title: string;
  moduleId: string;
  moduleTitle: string;
  estimatedDuration: number;
  completed: boolean;
  hasQuiz?: boolean;
  quizPassed?: boolean;
  locked?: boolean;
}
interface Figure { src?: string; alt?: string; caption?: string; imagePrompt?: string; }

interface BlockCodeInfo {
  code: string;
  stdin: string;
  expectedOutput?: string;
  readOnly: boolean;
  highlightLines?: number[];
  revealAfterRun?: boolean;
  label: string;
  tone: "default" | "predict" | "challenge";
  badge?: string;
  isPredict: boolean;
  alreadyInMarkdown: boolean;
}

const IDE_WIDTH_KEY = "codeclass.lessonIde.widthPct";

const PYTHON_SCRATCH = `# Trình code nháp — thử ngay ý tưởng của bài này.
# Bấm Ctrl+Enter để chạy.

print("Xin chào!")
`;

const CPP_SCRATCH = `#include <bits/stdc++.h>
using namespace std;

int main() {
    ios::sync_with_stdio(false);
    cin.tie(nullptr);

    cout << "Xin chao!\\n";
    return 0;
}
`;

function formatVideoDur(sec?: number | null): string | null {
  if (!sec || sec <= 0) return null;
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

/** Remove leading emoji + variation selectors so titles don't double-up beside Lucide icons. */
function stripLeadingEmoji(text?: string | null): string {
  if (!text) return "";
  return text.replace(/^[\p{Extended_Pictographic}\uFE0F\u200D\u2600-\u27BF\s]+/u, "").trim() || text.trim();
}

function scratchFor(language?: string) {
  return language === "cpp" || language === "c++" || language === "c" ? CPP_SCRATCH : PYTHON_SCRATCH;
}

/* ─── Markdown preprocessing (display math $$ + <details> hint accordions) ─── */
type MdPart =
  | { kind: "md"; content: string }
  | { kind: "details"; summary: string; body: string };

function normalizeDisplayMath(md: string): string {
  let out = md.replace(/\$\$([^\n$]+?)\$\$/g, (_m, expr: string) => `\n\n$$\n${expr.trim()}\n$$\n\n`);
  out = out.replace(/(^|\n)[ \t]*\$\$\s*\n([\s\S]*?)\n[ \t]*\$\$[ \t]*(?=\n|$)/g, (_m, lead: string, body: string) => {
    return `${lead}\n$$\n${body.trim()}\n$$\n\n`;
  });
  return out.replace(/\n{3,}/g, "\n\n").trim();
}

function splitMarkdownWithDetails(raw: string): MdPart[] {
  const parts: MdPart[] = [];
  const re = /<details[^>]*>\s*<summary[^>]*>([\s\S]*?)<\/summary>([\s\S]*?)<\/details>/gi;
  let last = 0;
  let match: RegExpExecArray | null;
  while ((match = re.exec(raw)) !== null) {
    if (match.index > last) {
      const before = normalizeDisplayMath(raw.slice(last, match.index));
      if (before) parts.push({ kind: "md", content: before });
    }
    const summary = match[1].replace(/<[^>]+>/g, "").trim() || "Xem gợi ý";
    const body = normalizeDisplayMath(match[2]);
    parts.push({ kind: "details", summary, body });
    last = re.lastIndex;
  }
  if (last < raw.length) {
    const tail = normalizeDisplayMath(raw.slice(last));
    if (tail) parts.push({ kind: "md", content: tail });
  }
  if (parts.length === 0 && raw.trim()) {
    parts.push({ kind: "md", content: normalizeDisplayMath(raw) });
  }
  return parts;
}

/** Compare normalized code snippets to avoid showing duplicate code when stage.code is already fenced in contentMd. */
function isCodeAlreadyInMarkdown(stageCode: string, contentMd?: string): boolean {
  if (!stageCode || !contentMd || !contentMd.includes("```")) return false;
  const compact = (s: string) => s.replace(/\s+/g, "").toLowerCase();
  const target = compact(stageCode);
  if (target.length < 16) return false;
  const fenceRe = /```[^\n]*\n([\s\S]*?)```/g;
  let m: RegExpExecArray | null;
  while ((m = fenceRe.exec(contentMd)) !== null) {
    const fenced = compact(m[1]);
    if (!fenced) continue;
    if (fenced === target || fenced.includes(target) || target.includes(fenced)) {
      return true;
    }
  }
  return false;
}

function isRunnableFence(code: string, langTag?: string): boolean {
  const trimmed = code.trim();
  if (!trimmed) return false;
  if (/[├└│┌┐┘─╔╗╚╝═║]/.test(trimmed)) return false;
  const norm = (langTag || "").toLowerCase().trim();
  if (norm && ["text", "txt", "plaintext", "output", "input", "console", "pseudo", "pseudocode", "math", "mermaid"].includes(norm)) {
    return false;
  }
  if (norm && ["cpp", "c++", "cc", "cxx", "c", "python", "py"].includes(norm)) {
    return true;
  }
  // No explicit language tag — only treat as runnable if it looks like real code
  return /(#include|int\s+main|using\s+namespace|def\s+\w+|for\s*\(|for\s+\w+\s+in\s+|while\s*\(|print\s*\(|cout\s*<<|return\s+)/.test(trimmed);
}

function resolveEffectiveStage(blocks: StructuredBlock[], idx: number): any {
  const raw = (blocks[idx] as any)?.stage;
  if (raw?.mode !== "inherit") return raw;
  for (let i = idx - 1; i >= 0; i--) {
    const prev = (blocks[i] as any)?.stage;
    if (prev && prev.mode !== "inherit") return prev;
  }
  return undefined;
}

function extractBlockCodeInfo(
  block: StructuredBlock & { figures?: Figure[] },
  effectiveStage: any,
): BlockCodeInfo | null {
  const b = block as any;
  const cleanTitle = stripLeadingEmoji(block.title);
  const mode = effectiveStage?.mode;

  const isCodeStage =
    (mode === "code" || mode === "predict" || mode === "cpp_runner" || mode === "python_runner") &&
    Boolean(effectiveStage?.code);

  const rawCode: string | undefined = isCodeStage
    ? effectiveStage.code
    : (block.type === "code_runner" || block.type === "code_anatomy") && b.code
      ? b.code
      : undefined;

  if (!rawCode || !rawCode.trim()) return null;

  const isPredict = mode === "predict";
  const isChallenge = block.type === "mini_challenge";
  const tone: BlockCodeInfo["tone"] = isPredict ? "predict" : isChallenge ? "challenge" : "default";
  const badge = isPredict
    ? "Đoán kết quả"
    : isChallenge
      ? "Thực hành"
      : block.type === "code_anatomy"
        ? "Giải phẫu code"
        : undefined;

  return {
    code: rawCode,
    stdin: effectiveStage?.stdin ?? b.stdin ?? "",
    expectedOutput: effectiveStage?.expectedOutput ?? b.expectedOutput ?? undefined,
    readOnly: effectiveStage?.editable === false || b.editable === false,
    highlightLines: Array.isArray(effectiveStage?.highlightLines) ? effectiveStage.highlightLines : undefined,
    revealAfterRun: isPredict ? (effectiveStage?.revealAfterRun ?? true) : Boolean(effectiveStage?.revealAfterRun),
    label: stripLeadingEmoji(effectiveStage?.label || cleanTitle || "Code bài học"),
    tone,
    badge,
    isPredict,
    alreadyInMarkdown: isCodeAlreadyInMarkdown(rawCode, block.contentMd),
  };
}

function extractCodeText(node: ReactNode): string {
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(extractCodeText).join("");
  if (isValidElement<{ children?: ReactNode }>(node)) return extractCodeText(node.props.children);
  return "";
}

/* ─── main component ─── */
export default function AlgorithmLessonView({
  lesson: apiLesson,
  flatLessons: apiLessons,
  lessonId,
  course,
  markRead,
}: {
  lesson: any;
  flatLessons?: FlatLesson[];
  lessonId?: string;
  course?: any;
  markRead: { mutate: () => void; isPending: boolean };
}) {
  const navigate = useNavigate();
  const [scrollProgress, setScrollProgress] = useState(0);
  const [hasScrolledToBottom, setHasScrolledToBottom] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [videoOpen, setVideoOpen] = useState(false);

  // Track desktop breakpoint (lg = 1024px) so only ONE Monaco IDE instance ever mounts
  const [isDesktop, setIsDesktop] = useState<boolean>(() =>
    typeof window !== "undefined" ? window.matchMedia("(min-width: 1024px)").matches : true,
  );
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)");
    const onChange = (e: MediaQueryListEvent) => setIsDesktop(e.matches);
    setIsDesktop(mq.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  // Right push-in IDE panel state
  const [ideOpen, setIdeOpen] = useState(false);
  const [idePayload, setIdePayload] = useState<LessonIdePayload | null>(null);
  const [ideWidthPct, setIdeWidthPct] = useState<number>(() => {
    try {
      const n = Number(localStorage.getItem(IDE_WIDTH_KEY));
      if (Number.isFinite(n) && n >= 34 && n <= 66) return n;
    } catch {
      /* ignore */
    }
    return 48;
  });
  const [isDraggingSplit, setIsDraggingSplit] = useState(false);

  const rootContainerRef = useRef<HTMLDivElement>(null);
  const readingScrollRef = useRef<HTMLDivElement>(null);
  const bottomSentinelRef = useRef<HTMLDivElement>(null);

  const { data: courseContent } = useStructuredCourseContent(course, true);
  const structuredMatch = useStructuredLesson(courseContent, apiLesson);
  const lessonTitle = useLessonTitles(courseContent);
  const lesson = apiLesson && { ...apiLesson, title: lessonTitle(apiLesson.title) };
  const flatLessons = useMemo(() => apiLessons?.map((item) => ({
    ...item, title: lessonTitle(item.title),
  })), [apiLessons, lessonTitle]);
  const courseLanguage = courseContent?.course?.language || languageForCourse(course) || "python";
  const structuredLesson = structuredMatch?.lesson || null;

  const currentIndex = flatLessons ? flatLessons.findIndex((l) => l.id === lessonId) : -1;
  const prevLesson = currentIndex > 0 ? flatLessons![currentIndex - 1] : null;
  const nextLesson = flatLessons && currentIndex >= 0 && currentIndex < flatLessons.length - 1 ? flatLessons[currentIndex + 1] : null;
  const totalLessons = flatLessons?.length || 0;
  const completedLessons = flatLessons?.filter((l) => l.completed).length || 0;
  const currentFlat = flatLessons?.find((l) => l.id === lessonId);
  const isCompleted = currentFlat?.completed || false;
  const hasQuiz = !!currentFlat?.hasQuiz;
  const quizPassed = !!currentFlat?.quizPassed;
  const isLocked = !!currentFlat?.locked;
  const nextLocked = !!nextLesson?.locked;
  const effectiveCompleted = isCompleted || quizPassed;
  const hasVideo = Boolean(structuredLesson?.video?.url || structuredLesson?.video?.youtubeId);
  const videoDurationLabel = formatVideoDur(structuredLesson?.video?.durationSeconds);

  // Reset UI cleanly on lesson change
  useEffect(() => {
    setVideoOpen(false);
    setIdeOpen(false);
    setIdePayload(null);
    setScrollProgress(0);
    setHasScrolledToBottom(false);
    if (readingScrollRef.current) {
      readingScrollRef.current.scrollTop = 0;
    }
  }, [lessonId]);

  useEffect(() => {
    try { localStorage.setItem(IDE_WIDTH_KEY, String(Math.round(ideWidthPct))); } catch { /* ignore */ }
  }, [ideWidthPct]);

  // Escape closes IDE panel when not typing inside an editor/input
  useEffect(() => {
    if (!ideOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      const t = e.target as HTMLElement | null;
      if (t?.closest("input, textarea, select, [contenteditable=true], .monaco-editor")) return;
      setIdeOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [ideOpen]);

  // Scroll progress tracking on our dedicated reading scroll pane
  useEffect(() => {
    const el = readingScrollRef.current;
    if (!el) return;
    const handler = () => {
      const h = el.scrollHeight - el.clientHeight;
      setScrollProgress(h <= 4 ? 100 : Math.min((el.scrollTop / h) * 100, 100));
    };
    el.addEventListener("scroll", handler, { passive: true });
    handler();
    return () => el.removeEventListener("scroll", handler);
  }, [lessonId, structuredLesson, isLocked, ideOpen]);

  // Bottom sentinel observer
  useEffect(() => {
    setHasScrolledToBottom(false);
    const root = readingScrollRef.current;
    const el = bottomSentinelRef.current;
    if (!root || !el) return;
    const obs = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) setHasScrolledToBottom(true);
      },
      { root, threshold: 0.25 },
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [lessonId, lesson?.content, structuredLesson, isLocked]);

  const openIde = useCallback((payload: LessonIdePayload) => {
    setIdePayload(payload);
    setIdeOpen(true);
  }, []);

  const closeIde = useCallback(() => {
    setIdeOpen(false);
  }, []);

  const toggleScratchpadIde = useCallback(() => {
    if (ideOpen) {
      setIdeOpen(false);
      return;
    }
    if (idePayload) {
      setIdeOpen(true);
      return;
    }
    openIde({
      mode: "code",
      sourceId: "scratchpad",
      title: `Trình code nháp — ${lesson?.title || "Bài học"}`,
      code: scratchFor(courseLanguage),
      language: courseLanguage,
      saveKey: lessonId ? `${lessonId}_scratch` : undefined,
      badge: "Nháp",
    });
  }, [ideOpen, idePayload, openIde, lesson?.title, courseLanguage, lessonId]);

  const tryCode = useCallback(
    (code: string, label: string, stdin = "", expectedOutput?: string, opts?: { sourceId?: string; highlightLines?: number[]; revealAfterRun?: boolean; readOnly?: boolean; saveKey?: string; badge?: string; language?: string; recordChallengeKey?: string }) => {
      const cleanLabel = stripLeadingEmoji(label);
      openIde({
        mode: "code",
        sourceId: opts?.sourceId || cleanLabel,
        title: cleanLabel,
        code,
        stdin,
        expectedOutput,
        readOnly: opts?.readOnly,
        highlightLines: opts?.highlightLines,
        revealAfterRun: opts?.revealAfterRun,
        saveKey: opts?.saveKey,
        language: opts?.language || courseLanguage,
        badge: opts?.badge,
        recordAs:
          lessonId && opts?.recordChallengeKey
            ? { lessonId, challengeKey: opts.recordChallengeKey, title: cleanLabel }
            : undefined,
      });
    },
    [openIde, courseLanguage, lessonId],
  );

  // Horizontal drag resize between reading pane and right IDE panel
  const onSplitResizeStart = useCallback((e: React.PointerEvent) => {
    e.preventDefault();
    const container = rootContainerRef.current;
    if (!container) return;
    setIsDraggingSplit(true);
    const onMove = (ev: PointerEvent) => {
      const rect = container.getBoundingClientRect();
      if (rect.width <= 0) return;
      const rightPct = ((rect.right - ev.clientX) / rect.width) * 100;
      setIdeWidthPct(Math.min(66, Math.max(34, rightPct)));
    };
    const onUp = () => {
      setIsDraggingSplit(false);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
  }, []);

  const toggleWideIde = useCallback(() => {
    setIdeWidthPct((w) => (w >= 58 ? 48 : 62));
  }, []);

  const activeSourceId = ideOpen ? idePayload?.sourceId : undefined;
  const langLabel = courseLanguage === "cpp" || courseLanguage === "c++" ? "C++17" : "Python 3";

  if (isLocked && flatLessons) {
    return (
      <div className="flex h-full flex-col items-center justify-center px-4 py-20 text-center">
        <div className="mb-4 flex size-14 items-center justify-center rounded-2xl bg-muted">
          <Lock className="h-7 w-7 text-muted-foreground" />
        </div>
        <h2 className="mb-2 text-xl font-bold text-foreground">Bài học bị khóa</h2>
        <p className="max-w-sm text-sm text-muted-foreground">Hoàn thành bài kiểm tra của bài trước để mở khóa bài học này.</p>
        {prevLesson && (
          <Button variant="default" onClick={() => navigate(`/lessons/${prevLesson.id}`)} className="mt-5 gap-2">
            <ArrowLeft className="h-4 w-4" /> Quay lại bài trước
          </Button>
        )}
      </div>
    );
  }

  return (
    <div
      ref={rootContainerRef}
      className="course-reader relative flex h-full min-h-0 w-full overflow-hidden bg-background"
    >
      {/* ════ LEFT: UNIFIED FULL-ARTICLE READING PANE ════ */}
      <div
        ref={readingScrollRef}
        className="min-w-0 flex-1 overflow-y-auto scroll-smooth"
      >
        {/* Sticky Editorial Header */}
        <header className="sticky top-0 z-20 border-b border-border bg-card/90 backdrop-blur-md">
          <div className={cn("mx-auto px-4 py-2.5 sm:px-6", ideOpen ? "max-w-[820px]" : "max-w-4xl lg:px-8")}>
            {/* Row 1: Course Drawer + Breadcrumb | Video + IDE Panel Toggle */}
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2">
                <Sheet open={sidebarOpen} onOpenChange={setSidebarOpen}>
                  <SheetTrigger className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-border bg-background px-2.5 text-xs font-semibold text-foreground transition-colors hover:bg-muted">
                    <Menu className="size-3.5 text-muted-foreground" />
                    <span>Chương trình</span>
                  </SheetTrigger>
                  <SheetContent side="left" className="w-80 p-0">
                    <LessonSheetContent
                      course={course}
                      flatLessons={flatLessons}
                      lessonId={lessonId}
                      completedLessons={completedLessons}
                      totalLessons={totalLessons}
                      onOpen={(id) => { navigate(`/lessons/${id}`); setSidebarOpen(false); }}
                      onBack={() => navigate(`/courses/${course?.id || lesson.courseId}/curriculum`)}
                    />
                  </SheetContent>
                </Sheet>

                {!ideOpen && (
                  <button
                    type="button"
                    onClick={() => navigate(`/courses/${course?.id || lesson.courseId}/curriculum`)}
                    className="hidden min-w-0 items-center gap-1 truncate text-xs text-muted-foreground transition-colors hover:text-foreground md:inline-flex"
                  >
                    <span className="truncate font-medium">{course?.title}</span>
                    {lesson.module?.title && (
                      <>
                        <ChevronRight className="size-3 shrink-0 opacity-60" />
                        <span className="truncate">{lesson.module.title}</span>
                      </>
                    )}
                  </button>
                )}
              </div>

              <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
                {hasVideo && (
                  <button
                    type="button"
                    onClick={() => setVideoOpen((v) => !v)}
                    className={cn(
                      "inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold transition-colors",
                      videoOpen
                        ? "border-primary bg-primary/10 text-primary"
                        : "border-border bg-background text-foreground hover:bg-muted",
                    )}
                  >
                    <Video className="size-3.5 text-primary" />
                    <span className="hidden sm:inline">{videoOpen ? "Ẩn video" : "Video bài giảng"}</span>
                    {videoDurationLabel && (
                      <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] font-medium tabular-nums text-muted-foreground">
                        {videoDurationLabel}
                      </span>
                    )}
                  </button>
                )}

                <button
                  type="button"
                  onClick={toggleScratchpadIde}
                  data-ide-toggle-btn
                  className={cn(
                    "inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold transition-all",
                    ideOpen
                      ? "border-emerald-500/50 bg-emerald-500/15 text-emerald-700 hover:bg-emerald-500/20 dark:text-emerald-300"
                      : "border-border bg-background text-foreground hover:border-emerald-500/40 hover:bg-emerald-500/5 hover:text-emerald-700 dark:hover:text-emerald-300",
                  )}
                >
                  {ideOpen ? (
                    <>
                      <PanelRightClose className="size-3.5" />
                      <span className="hidden sm:inline">Ẩn trình code</span>
                    </>
                  ) : (
                    <>
                      <PanelRightOpen className="size-3.5 text-emerald-600 dark:text-emerald-400" />
                      <span>Trình code</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* Row 2: Lesson Title + Concise Metadata Badges */}
            <div className="mt-2 flex flex-wrap items-baseline justify-between gap-2">
              <h1 className="min-w-0 break-words text-base font-bold leading-snug tracking-tight text-foreground sm:text-xl">
                {lesson.title}
              </h1>
              <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                {totalLessons > 0 && currentIndex >= 0 && (
                  <Badge variant="secondary" className="px-2 py-0.5 text-[11px] font-medium tabular-nums">
                    Bài {currentIndex + 1}/{totalLessons}
                  </Badge>
                )}
                {lesson.estimatedDuration ? (
                  <Badge variant="secondary" className="gap-1 px-2 py-0.5 text-[11px] font-medium tabular-nums">
                    <Clock className="size-3" /> {lesson.estimatedDuration} phút
                  </Badge>
                ) : null}
                <Badge variant="outline" className="px-2 py-0.5 font-mono text-[11px] font-semibold">
                  {langLabel}
                </Badge>
                {effectiveCompleted && (
                  <Badge className="gap-1 bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-500/15 dark:text-emerald-300">
                    <CheckCircle2 className="size-3" /> Đã xong
                  </Badge>
                )}
              </div>
            </div>
          </div>

          {/* Hairline Reading Progress Bar */}
          <div className="h-[2px] w-full bg-border/40">
            <div
              className="h-full bg-primary transition-[width] duration-150 ease-out"
              style={{ width: `${scrollProgress}%` }}
            />
          </div>
        </header>

        {/* Expandable Video Player */}
        {hasVideo && videoOpen && structuredLesson?.video && (
          <div className="border-b border-border bg-muted/30 px-4 py-4 sm:px-6 lg:px-8">
            <div className="mx-auto max-w-4xl">
              <LessonVideoPlayer
                video={structuredLesson.video}
                lessonTitle={lesson.title}
                lessonKey={lessonId || structuredLesson.slug}
                slideIndex={0}
                defaultExpanded
                onClose={() => setVideoOpen(false)}
              />
            </div>
          </div>
        )}

        {/* Full-Article Content Container */}
        <div className={cn("mx-auto px-4 py-6 pb-24 sm:px-6", ideOpen ? "max-w-[820px]" : "max-w-4xl lg:px-8")}>
          <article className="min-w-0 space-y-6">
              {structuredLesson ? (
                <>
                  {structuredLesson.objectives && structuredLesson.objectives.length > 0 && (
                    <ObjectivesCard objectives={structuredLesson.objectives} />
                  )}

                  {structuredLesson.blocks.map((blk, i) => {
                    const blockId = structuredBlockId(blk, i);
                    const effectiveStage = resolveEffectiveStage(structuredLesson.blocks, i);
                    const vizScene =
                      effectiveStage?.mode === "viz" && effectiveStage?.kind
                        ? resolveBlockVizScene(effectiveStage.kind, effectiveStage.config, courseLanguage)
                        : null;
                    const figures: Figure[] | null =
                      effectiveStage?.mode === "figure" && Array.isArray(effectiveStage.figures) && effectiveStage.figures.length > 0
                        ? effectiveStage.figures
                        : null;
                    const codeInfo = extractBlockCodeInfo(blk as StructuredBlock & { figures?: Figure[] }, effectiveStage);

                    const openBlockCode = codeInfo
                      ? () =>
                          tryCode(codeInfo.code, codeInfo.label, codeInfo.stdin, codeInfo.expectedOutput, {
                            sourceId: blockId,
                            highlightLines: codeInfo.highlightLines,
                            revealAfterRun: codeInfo.revealAfterRun,
                            readOnly: codeInfo.readOnly,
                            saveKey: !codeInfo.readOnly && lessonId ? `${lessonId}_block_${i}` : undefined,
                            badge: codeInfo.badge,
                            recordChallengeKey: lessonId ? `${lessonId}_block_${i}` : undefined,
                          })
                      : undefined;

                    const openDiff =
                      blk.type === "common_mistakes" && (blk.mistakes?.length || 0) > 0
                        ? (mistakeIdx = 0) =>
                            openIde({
                              mode: "diff",
                              sourceId: `${blockId}-diff`,
                              title: stripLeadingEmoji(blk.title),
                              mistakes: (blk.mistakes || []) as LessonMistakeItem[],
                              selectedIdx: mistakeIdx,
                              language: courseLanguage,
                            })
                        : undefined;

                    return (
                      <div key={blockId} className="space-y-4">
                        <StructuredBlockView
                          block={blk as StructuredBlock & { figures?: Figure[] }}
                          id={blockId}
                          codeInfo={codeInfo}
                          activeSourceId={activeSourceId}
                          lessonId={lessonId}
                          courseLanguage={courseLanguage}
                          onOpenBlockCode={openBlockCode}
                          onOpenDiff={openDiff}
                          onTryCode={(code, label, stdin, expectedOutput, extra) =>
                            tryCode(code, label, stdin, expectedOutput, {
                              sourceId: extra?.sourceId || blockId,
                              highlightLines: extra?.highlightLines,
                              revealAfterRun: extra?.revealAfterRun,
                              readOnly: extra?.readOnly,
                              saveKey: extra?.saveKey,
                              badge: extra?.badge,
                              language: extra?.language || courseLanguage,
                              recordChallengeKey: extra?.recordChallengeKey,
                            })
                          }
                        />

                        {figures && <InlineFigureGallery figures={figures} title={stripLeadingEmoji(blk.title)} />}

                        {vizScene && (
                          <BlockStageVisualizer
                            scene={vizScene}
                            layout="wide"
                            onTryCode={(code, label) =>
                              tryCode(code, label, "", undefined, {
                                sourceId: `${blockId}-viz`,
                                badge: "Minh họa",
                              })
                            }
                          />
                        )}
                      </div>
                    );
                  })}

                  {/* Practice Exercises */}
                  <section id="section-practice" className="scroll-mt-28 rounded-xl border border-border bg-card p-5 shadow-sm sm:p-6">
                    <div className="mb-4 flex items-center gap-2.5 border-b border-border/60 pb-3">
                      <div className="flex size-8 items-center justify-center rounded-lg bg-primary/10 text-primary">
                        <ClipboardList className="size-4" />
                      </div>
                      <h2 className="text-base font-bold text-foreground sm:text-lg">Bài tập luyện</h2>
                    </div>
                    <ExerciseTabs
                      lesson={lesson}
                      structuredLesson={structuredLesson}
                      activeSourceId={activeSourceId}
                      onOpen={(id) => navigate(`/assignments/${id}`)}
                      onTryCode={(code, label, stdin, expectedOutput, slug) =>
                        tryCode(code, label, stdin, expectedOutput, {
                          sourceId: slug ? `ex-${slug}` : label,
                          saveKey: lessonId && slug ? `${lessonId}_ex_${slug}` : undefined,
                          badge: "Bài tập",
                          recordChallengeKey: lessonId && slug ? `${lessonId}_ex_${slug}` : undefined,
                        })
                      }
                    />
                  </section>
                </>
              ) : lesson?.content ? (
                <div className="rounded-xl border border-border bg-card p-5 shadow-sm sm:p-7">
                  <div className="lesson-content">
                    {parseContentSegments(lesson.content).map((seg, i) => {
                      if (seg.type === "html") return <div key={i} dangerouslySetInnerHTML={{ __html: seg.content }} />;
                      const segId = `raw-seg-${i}`;
                      return (
                        <LessonInlineCodeCard
                          key={segId}
                          code={seg.code || ""}
                          language={courseLanguage}
                          label={seg.type === "challenge" ? "Thử thách thực hành" : `Ví dụ code #${i + 1}`}
                          tone={seg.type === "challenge" ? "challenge" : "default"}
                          expectedOutput={seg.type === "challenge" ? seg.expected : undefined}
                          isActiveInIde={activeSourceId === segId}
                          onOpenIde={() =>
                            tryCode(
                              seg.code || "",
                              seg.type === "challenge" ? "Thử thách thực hành" : `Ví dụ code #${i + 1}`,
                              "",
                              seg.type === "challenge" ? seg.expected : undefined,
                              {
                                sourceId: segId,
                                saveKey: lessonId ? `${lessonId}_algorithm_${i}` : undefined,
                                recordChallengeKey: lessonId ? `${lessonId}_algorithm_${i}` : undefined,
                              },
                            )
                          }
                        />
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div className="rounded-xl border border-border bg-card py-14 text-center text-sm text-muted-foreground">
                  Bài học này chưa có nội dung.
                </div>
              )}

              <div ref={bottomSentinelRef} className="h-1" />

              <CompletionCard
                isCompleted={effectiveCompleted}
                hasScrolledToBottom={hasScrolledToBottom}
                scrollProgress={scrollProgress}
                saving={markRead.isPending}
                hasQuiz={hasQuiz}
                quizPassed={quizPassed}
                onComplete={() => markRead.mutate()}
                onTakeQuiz={() => navigate(`/lessons/${lessonId}/quiz`)}
                nextLesson={nextLesson}
                onNext={(id) => navigate(`/lessons/${id}`)}
              />

              <LessonNavRow
                prevLesson={prevLesson}
                nextLesson={nextLesson}
                nextLocked={nextLocked}
                onOpen={(id) => navigate(`/lessons/${id}`)}
              />
          </article>
        </div>
      </div>

      {/* ════ DESKTOP RESIZABLE DIVIDER (when IDE is open) ════ */}
      {isDesktop && ideOpen && (
        <div
          onPointerDown={onSplitResizeStart}
          role="separator"
          aria-orientation="vertical"
          title="Kéo để thay đổi độ rộng trình code"
          className="group flex w-1.5 shrink-0 cursor-col-resize touch-none items-center justify-center border-l border-border bg-muted/40 transition-colors hover:bg-primary/40"
        >
          <span className="h-8 w-0.5 rounded-full bg-muted-foreground/30 transition-colors group-hover:bg-primary" />
        </div>
      )}

      {/* ════ DESKTOP PUSH-IN RIGHT IDE PANEL ════ */}
      {isDesktop && (
        <aside
          aria-label="Trình soạn thảo code"
          aria-hidden={!ideOpen}
          style={{ width: ideOpen ? `${ideWidthPct}%` : "0%" }}
          className={cn(
            "flex h-full min-h-0 shrink-0 overflow-hidden bg-background",
            !isDraggingSplit && "transition-[width,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]",
            ideOpen
              ? "opacity-100 shadow-[-12px_0_30px_-15px_rgba(0,0,0,0.28)]"
              : "pointer-events-none opacity-0",
          )}
        >
          {idePayload && (
            <LessonIdePanel
              payload={idePayload}
              onClose={closeIde}
              onSelectPayload={openIde}
              wide={ideWidthPct >= 58}
              onToggleWide={toggleWideIde}
            />
          )}
        </aside>
      )}

      {/* ════ MOBILE & TABLET SLIDE-IN RIGHT IDE DRAWER (< lg) ════ */}
      {!isDesktop && ideOpen && idePayload && (
        <div className="fixed inset-0 z-[9999] flex justify-end">
          <div
            className="absolute inset-0 bg-black/50 backdrop-blur-[1px] transition-opacity"
            onClick={closeIde}
            aria-hidden="true"
          />
          <div className="relative z-10 flex h-full w-[min(96vw,640px)] flex-col border-l border-border bg-background shadow-2xl animate-in slide-in-from-right duration-250">
            <LessonIdePanel
              payload={idePayload}
              onClose={closeIde}
              onSelectPayload={openIde}
              isMobile
            />
          </div>
        </div>
      )}
    </div>
  );
}

/* ─── Learning Objectives Callout ─── */
function ObjectivesCard({ objectives }: { objectives: string[] }) {
  return (
    <div className="rounded-xl border border-primary/20 bg-primary/[0.04] p-4 sm:px-5">
      <div className="mb-2.5 flex items-center gap-2">
        <span className="flex size-6 items-center justify-center rounded-md bg-primary/15 text-primary">
          <ListChecks className="size-3.5" />
        </span>
        <h2 className="text-xs font-bold uppercase tracking-wider text-primary">Mục tiêu bài học</h2>
      </div>
      <ul className="space-y-1.5">
        {objectives.map((obj, idx) => (
          <li key={idx} className="flex items-start gap-2 text-[13px] leading-relaxed text-foreground/90">
            <CheckCircle2 className="mt-1 size-3.5 shrink-0 text-primary" />
            <MarkdownInline content={obj} />
          </li>
        ))}
      </ul>
    </div>
  );
}

/* ─── Inline figure gallery for figure-stage blocks ─── */
function InlineFigureGallery({ figures, title }: { figures: Figure[]; title: string }) {
  const [imgError, setImgError] = useState<Set<number>>(new Set());
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {figures.map((fig, idx) => {
        const failed = imgError.has(idx) || !fig.src;
        if (failed && !fig.imagePrompt) return null;
        return (
          <figure key={idx} className="overflow-hidden rounded-xl border border-border bg-card p-3 shadow-sm">
            {failed && fig.imagePrompt ? (
              <div className="rounded-lg border border-dashed border-amber-400/60 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-300">
                <div className="mb-1 flex items-center gap-1.5 font-semibold">
                  <ImageIcon className="size-4" /> Minh họa (Prompt)
                </div>
                <p className="leading-relaxed">{fig.imagePrompt}</p>
              </div>
            ) : (
              <img
                src={fig.src}
                alt={fig.alt || title}
                loading="lazy"
                className="max-h-72 w-full rounded-lg object-contain"
                onError={() => setImgError((prev) => new Set(prev).add(idx))}
              />
            )}
            {fig.caption && (
              <figcaption className="mt-2 text-center text-xs font-medium text-muted-foreground">
                {fig.caption}
              </figcaption>
            )}
          </figure>
        );
      })}
    </div>
  );
}

/* ─── Lesson sidebar sheet content ─── */
function LessonSheetContent({
  course,
  flatLessons,
  lessonId,
  completedLessons,
  totalLessons,
  onOpen,
  onBack,
}: {
  course: any;
  flatLessons?: FlatLesson[];
  lessonId?: string;
  completedLessons: number;
  totalLessons: number;
  onOpen: (id: string) => void;
  onBack: () => void;
}) {
  const grouped = useMemo(() => {
    if (!flatLessons) return [];
    return flatLessons.reduce<Array<{ moduleId: string; moduleTitle: string; lessons: FlatLesson[] }>>((acc, l) => {
      const last = acc[acc.length - 1];
      if (last && last.moduleId === l.moduleId) last.lessons.push(l);
      else acc.push({ moduleId: l.moduleId, moduleTitle: l.moduleTitle, lessons: [l] });
      return acc;
    }, []);
  }, [flatLessons]);

  return (
    <div className="flex h-full flex-col">
      <div className="border-b border-border p-4">
        <Button variant="ghost" size="sm" onClick={onBack} className="-ml-2 text-muted-foreground">
          <ArrowLeft className="h-4 w-4" /> Quay lại khóa học
        </Button>
        <h3 className="mt-2 text-sm font-bold text-foreground">{course?.title}</h3>
        <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-muted">
          <div className="h-full rounded-full bg-emerald-500" style={{ width: totalLessons ? `${(completedLessons / totalLessons) * 100}%` : "0%" }} />
        </div>
        <p className="mt-1.5 text-xs text-muted-foreground">{completedLessons}/{totalLessons} bài đã hoàn thành</p>
      </div>
      <div className="flex-1 space-y-4 overflow-y-auto p-3">
        {grouped.map((g, gi) => (
          <div key={g.moduleId} className="space-y-1">
            <div className="rounded-lg bg-muted/50 px-2.5 py-1.5">
              <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Chương {gi + 1}</p>
              <p className="truncate text-xs font-semibold text-foreground">{g.moduleTitle}</p>
            </div>
            {g.lessons.map((l, li) => (
              <button
                key={l.id}
                disabled={!!l.locked}
                onClick={() => !l.locked && onOpen(l.id)}
                className={cn(
                  "flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm transition-colors",
                  l.locked
                    ? "cursor-not-allowed text-muted-foreground/40"
                    : l.id === lessonId
                      ? "bg-primary/10 font-semibold text-primary"
                      : "text-muted-foreground hover:bg-muted hover:text-foreground",
                )}
              >
                {l.locked ? (
                  <Lock className="h-3.5 w-3.5 shrink-0" />
                ) : l.completed ? (
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
                ) : (
                  <span className="h-3.5 w-3.5 shrink-0 rounded-full border border-muted-foreground/30" />
                )}
                <span className="truncate">{li + 1}. {l.title}</span>
              </button>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

/* ─── Content blocks ─── */
function StructuredBlockView({
  block,
  id,
  codeInfo,
  activeSourceId,
  lessonId,
  courseLanguage,
  onOpenBlockCode,
  onOpenDiff,
  onTryCode,
}: {
  block: StructuredBlock & { figures?: Figure[] };
  id: string;
  codeInfo: BlockCodeInfo | null;
  activeSourceId?: string;
  lessonId?: string;
  courseLanguage?: string;
  onOpenBlockCode?: () => void;
  onOpenDiff?: (mistakeIdx?: number) => void;
  onTryCode: (
    code: string,
    label: string,
    stdin?: string,
    expectedOutput?: string,
    extra?: { sourceId?: string; highlightLines?: number[]; revealAfterRun?: boolean; readOnly?: boolean; saveKey?: string; badge?: string; language?: string; recordChallengeKey?: string },
  ) => void;
}) {
  const navigate = useNavigate();
  const b = block as any;
  const cleanTitle = stripLeadingEmoji(block.title);
  const isBlockActive = activeSourceId === id;

  const headerCodeAction = onOpenBlockCode ? (
    <button
      type="button"
      onClick={onOpenBlockCode}
      className={cn(
        "inline-flex h-7 shrink-0 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-all",
        isBlockActive
          ? "border-emerald-500/45 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300"
          : "border-border bg-background text-muted-foreground hover:border-emerald-500/40 hover:bg-emerald-500/5 hover:text-emerald-700 dark:hover:text-emerald-300",
      )}
    >
      <PanelRightOpen className="size-3.5 text-emerald-600 dark:text-emerald-400" />
      <span>{isBlockActive ? "Đang mở" : codeInfo?.isPredict ? "Kiểm chứng" : "Mở trình code"}</span>
    </button>
  ) : onOpenDiff ? (
    <button
      type="button"
      onClick={() => onOpenDiff(0)}
      className={cn(
        "inline-flex h-7 shrink-0 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold transition-all",
        activeSourceId === `${id}-diff`
          ? "border-rose-500/50 bg-rose-500/15 text-rose-700 dark:text-rose-300"
          : "border-rose-500/30 bg-rose-500/10 text-rose-700 hover:bg-rose-600 hover:text-white dark:text-rose-300 dark:hover:text-white",
      )}
    >
      <Columns2 className="size-3.5" />
      <span>So sánh Diff</span>
    </button>
  ) : null;

  const handleMarkdownCodeOpen = (snippet: string, lang?: string, idx = 0) => {
    // If this markdown code matches the block's stage code, open with full stage metadata!
    if (codeInfo && codeInfo.alreadyInMarkdown && isCodeAlreadyInMarkdown(snippet, "```" + "\n" + codeInfo.code + "\n```")) {
      onOpenBlockCode?.();
      return;
    }
    onTryCode(snippet, `${cleanTitle}${idx > 0 ? ` — đoạn ${idx + 1}` : ""}`, b.stdin || "", undefined, {
      sourceId: `${id}-md-${idx}`,
      language: lang || courseLanguage,
    });
  };

  const renderInlineStageCodeCard = () => {
    if (!codeInfo || codeInfo.alreadyInMarkdown || !onOpenBlockCode) return null;
    return (
      <LessonInlineCodeCard
        code={codeInfo.code}
        language={courseLanguage}
        label={codeInfo.label}
        badge={codeInfo.badge}
        stdin={codeInfo.stdin}
        expectedOutput={codeInfo.expectedOutput}
        hideExpectedOutput={codeInfo.revealAfterRun}
        highlightLines={codeInfo.highlightLines}
        isActiveInIde={isBlockActive}
        tone={codeInfo.tone}
        onOpenIde={onOpenBlockCode}
      />
    );
  };

  if (block.type === "visualization") {
    return (
      <VisualizationCard
        kind={block.kind}
        title={cleanTitle}
        config={block.config}
        id={id}
        language={courseLanguage}
        onTryCode={(code, label) => onTryCode(code, label, "", undefined, { sourceId: `${id}-viz`, badge: "Minh họa" })}
      />
    );
  }

  if (block.type === "code_runner" || block.type === "code_anatomy") {
    return (
      <BlockWrapper id={id} icon={Code2} title={cleanTitle} tone="code" action={headerCodeAction}>
        {block.contentMd && (
          <MarkdownBlock
            content={block.contentMd}
            courseLanguage={courseLanguage}
            activeSourceId={activeSourceId}
            blockId={id}
            onOpenCode={handleMarkdownCodeOpen}
          />
        )}
        {renderInlineStageCodeCard()}
        {!codeInfo && block.expectedOutput && (
          <div className="mt-3">
            <IoPanel title="Output mong đợi" value={block.expectedOutput} />
          </div>
        )}
      </BlockWrapper>
    );
  }

  if (block.type === "example") {
    return (
      <BlockWrapper id={id} icon={Eye} title={cleanTitle} tone="example" action={headerCodeAction}>
        {block.contentMd && (
          <MarkdownBlock
            content={block.contentMd}
            courseLanguage={courseLanguage}
            activeSourceId={activeSourceId}
            blockId={id}
            onOpenCode={handleMarkdownCodeOpen}
          />
        )}
        {renderInlineStageCodeCard()}
        {!codeInfo && (block.stdin || block.expectedOutput) && (
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {block.stdin && <IoPanel title="Input" value={block.stdin} />}
            {block.expectedOutput && <IoPanel title="Output" value={block.expectedOutput} />}
          </div>
        )}
      </BlockWrapper>
    );
  }

  if (block.type === "common_mistakes") {
    const mistakes = block.mistakes || [];
    return (
      <BlockWrapper id={id} icon={Target} title={cleanTitle} tone="mistakes" action={headerCodeAction}>
        {block.contentMd && (
          <MarkdownBlock
            className="mb-4"
            content={block.contentMd}
            courseLanguage={courseLanguage}
            activeSourceId={activeSourceId}
            blockId={id}
            onOpenCode={handleMarkdownCodeOpen}
          />
        )}
        <div className="space-y-3">
          {mistakes.map((m, i) => {
            const wrongId = `${id}-m-${i}-wrong`;
            const rightId = `${id}-m-${i}-right`;
            return (
              <div
                key={i}
                className="overflow-hidden rounded-xl border border-rose-500/25 bg-rose-500/[0.03] dark:border-rose-800/45"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rose-500/15 px-4 py-3">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className="grid size-5 shrink-0 place-items-center rounded-full bg-rose-500 text-[10px] font-bold text-white">
                      {i + 1}
                    </span>
                    <span className="text-sm font-semibold text-foreground">{m.title}</span>
                  </div>
                  {onOpenDiff && (m.wrongCode || m.correctCode) && (
                    <button
                      type="button"
                      onClick={() => onOpenDiff(i)}
                      className="inline-flex h-6 items-center gap-1 rounded-md border border-rose-500/30 bg-card px-2 text-[11px] font-semibold text-rose-700 transition-colors hover:bg-rose-500/10 dark:text-rose-300"
                    >
                      <Columns2 className="size-3" /> Xem Diff
                    </button>
                  )}
                </div>
                <div className="space-y-2.5 px-4 pb-4 pt-3">
                  {m.description && (
                    <MarkdownBlock
                      className="text-sm text-foreground/85"
                      content={cleanMistakeDescription(m.description, Boolean(m.wrongCode || m.correctCode))}
                      courseLanguage={courseLanguage}
                    />
                  )}
                  {(m.wrongCode || m.correctCode) && (
                    <div className="grid gap-2.5">
                      {m.wrongCode && (
                        <LessonInlineCodeCard
                          code={m.wrongCode}
                          language={courseLanguage}
                          label="Cách viết SAI"
                          tone="bad"
                          ctaLabel="Chạy thử lỗi"
                          isActiveInIde={activeSourceId === wrongId}
                          onOpenIde={() =>
                            onTryCode(m.wrongCode!, `Code SAI — ${m.title}`, "", undefined, {
                              sourceId: wrongId,
                              badge: "Thử lỗi",
                            })
                          }
                          className="my-0"
                        />
                      )}
                      {m.correctCode && (
                        <LessonInlineCodeCard
                          code={m.correctCode}
                          language={courseLanguage}
                          label="Cách viết ĐÚNG"
                          tone="good"
                          ctaLabel="Chạy bản đúng"
                          isActiveInIde={activeSourceId === rightId}
                          onOpenIde={() =>
                            onTryCode(m.correctCode!, `Code ĐÚNG — ${m.title}`, "", undefined, {
                              sourceId: rightId,
                              badge: "Bản đúng",
                            })
                          }
                          className="my-0"
                        />
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </BlockWrapper>
    );
  }

  if (block.type === "summary") {
    const showSummaryProse =
      Boolean(block.contentMd) &&
      (!block.keyPoints?.length || !isSummaryProseDuplicate(block.contentMd!, block.keyPoints));
    return (
      <BlockWrapper id={id} icon={CheckCircle2} title={cleanTitle} tone="summary" action={headerCodeAction}>
        {showSummaryProse && (
          <MarkdownBlock
            className={block.keyPoints?.length ? "mb-4" : ""}
            content={block.contentMd!}
            courseLanguage={courseLanguage}
            activeSourceId={activeSourceId}
            blockId={id}
            onOpenCode={handleMarkdownCodeOpen}
          />
        )}
        {renderInlineStageCodeCard()}
        {block.keyPoints?.length ? (
          <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/[0.05] p-4">
            <p className="mb-2.5 text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
              Điểm cần nhớ
            </p>
            <ul className="space-y-2">
              {block.keyPoints.map((p, i) => (
                <li key={i} className="flex items-start gap-2.5 text-sm leading-relaxed text-foreground">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  <MarkdownInline content={p} />
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </BlockWrapper>
    );
  }

  if (block.type === "quiz_gate") {
    return (
      <BlockWrapper id={id} icon={ClipboardList} title={cleanTitle} tone="challenge">
        {block.contentMd && <MarkdownBlock content={block.contentMd} courseLanguage={courseLanguage} />}
        <Button variant="default" size="sm" className="mt-4 gap-2" onClick={() => lessonId && navigate(`/lessons/${lessonId}/quiz`)}>
          <ClipboardList className="h-4 w-4" /> Làm bài kiểm tra
        </Button>
      </BlockWrapper>
    );
  }

  if (block.type === "mini_challenge") {
    const { prompt, answer } = splitMiniChallengeAnswer(block.contentMd || "");
    return (
      <BlockWrapper id={id} icon={ClipboardList} title={cleanTitle} tone="challenge" action={headerCodeAction}>
        {prompt && (
          <MarkdownBlock
            content={prompt}
            courseLanguage={courseLanguage}
            activeSourceId={activeSourceId}
            blockId={id}
            onOpenCode={handleMarkdownCodeOpen}
          />
        )}
        {renderInlineStageCodeCard()}
        {answer && (
          <details className="mt-4 rounded-xl border border-amber-300/60 bg-amber-500/[0.07] p-3.5 dark:border-amber-800/60">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-sm font-semibold text-amber-900 dark:text-amber-200">
              <span className="inline-flex items-center gap-2">
                <Lightbulb className="size-4 text-amber-600 dark:text-amber-400" /> Xem gợi ý đáp án
              </span>
              <ChevronDown className="h-4 w-4 shrink-0" />
            </summary>
            <MarkdownBlock
              className="mt-3 border-t border-amber-300/50 pt-3 text-sm dark:border-amber-800/50"
              content={answer}
              courseLanguage={courseLanguage}
              activeSourceId={activeSourceId}
              blockId={`${id}-ans`}
              onOpenCode={(code, lang, idx) =>
                onTryCode(code, `Gợi ý đáp án — ${cleanTitle}`, codeInfo?.stdin || "", undefined, {
                  sourceId: `${id}-ans-${idx}`,
                  language: lang || courseLanguage,
                  badge: "Gợi ý",
                })
              }
            />
          </details>
        )}
      </BlockWrapper>
    );
  }

  return (
    <BlockWrapper id={id} icon={block.type === "concept" ? Layers3 : BookOpen} title={cleanTitle} tone="concept" action={headerCodeAction}>
      {block.contentMd && (
        <MarkdownBlock
          content={block.contentMd}
          courseLanguage={courseLanguage}
          activeSourceId={activeSourceId}
          blockId={id}
          onOpenCode={handleMarkdownCodeOpen}
        />
      )}
      {renderInlineStageCodeCard()}
      {Array.isArray(b.codeSnippets) && b.codeSnippets.length > 0 && (
        <div className="mt-4 space-y-2.5">
          {b.codeSnippets.map((s: string, i: number) => {
            const snipId = `${id}-snip-${i}`;
            return (
              <LessonInlineCodeCard
                key={snipId}
                code={String(s)}
                language={courseLanguage}
                label={b.codeSnippets.length > 1 ? `Đoạn code ${i + 1}` : cleanTitle}
                isActiveInIde={activeSourceId === snipId}
                onOpenIde={() =>
                  onTryCode(String(s), `${cleanTitle} — đoạn ${i + 1}`, "", undefined, {
                    sourceId: snipId,
                  })
                }
              />
            );
          })}
        </div>
      )}
    </BlockWrapper>
  );
}

function BlockWrapper({
  id,
  icon: Icon,
  title,
  children,
  tone = "concept",
  action,
}: {
  id: string;
  icon: any;
  title: string;
  children: ReactNode;
  tone?: "concept" | "example" | "code" | "mistakes" | "summary" | "challenge";
  action?: ReactNode;
}) {
  const toneStyles: Record<string, { iconBg: string; heading: string }> = {
    concept: { iconBg: "bg-primary/10 text-primary", heading: "text-foreground" },
    example: { iconBg: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300", heading: "text-foreground" },
    code: { iconBg: "bg-slate-500/15 text-slate-700 dark:text-slate-300", heading: "text-foreground" },
    mistakes: { iconBg: "bg-rose-500/15 text-rose-700 dark:text-rose-300", heading: "text-foreground" },
    summary: { iconBg: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300", heading: "text-foreground" },
    challenge: { iconBg: "bg-amber-500/15 text-amber-700 dark:text-amber-300", heading: "text-foreground" },
  };
  const s = toneStyles[tone];

  return (
    <section id={id} className="scroll-mt-28 rounded-xl border border-border bg-card p-5 shadow-sm sm:p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-border/60 pb-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className={cn("flex h-8 w-8 shrink-0 items-center justify-center rounded-lg", s.iconBg)}>
            <Icon className="h-4 w-4" />
          </div>
          <h2 className={cn("text-base font-bold leading-snug tracking-tight sm:text-[1.08rem]", s.heading)}>{title}</h2>
        </div>
        {action}
      </div>
      <div>{children}</div>
    </section>
  );
}

/* ─── Exercise tabs ─── */
function ExerciseTabs({
  lesson,
  structuredLesson,
  activeSourceId,
  onOpen,
  onTryCode,
}: {
  lesson: any;
  structuredLesson?: StructuredLesson | null;
  activeSourceId?: string;
  onOpen: (id: string) => void;
  onTryCode: (code: string, label: string, stdin?: string, expectedOutput?: string, slug?: string) => void;
}) {
  const [active, setActive] = useState<ExerciseLevelKey>("support");
  const { data: courseContent } = useStructuredCourseContent(lesson?.course || lesson, !structuredLesson);
  const structuredMatch = useStructuredLesson(courseContent, lesson);
  const structuredExercises = (structuredLesson || structuredMatch?.lesson)?.exercises?.[active] || [];
  const groupedAssignments = useMemo(() => {
    const r: Record<string, any[]> = { support: [], core: [], challenge: [] };
    (lesson?.assignments || []).forEach((a: any) => {
      const k = `${a.groupName || a.title || ""}`.toLowerCase();
      if (k.includes("challenge") || k.includes("khó")) r.challenge.push(a);
      else if (k.includes("core") || k.includes("trung")) r.core.push(a);
      else r.support.push(a);
    });
    return r;
  }, [lesson?.assignments]);
  const activeAssignments = groupedAssignments[active] || [];
  const level = exerciseLevels.find((l) => l.key === active)!;

  return (
    <div>
      <div className="mb-3 flex w-fit rounded-lg bg-muted p-1">
        {exerciseLevels.map((l) => (
          <button
            key={l.key}
            onClick={() => setActive(l.key)}
            className={cn(
              "rounded-md px-3 py-1.5 text-xs font-semibold transition-colors",
              active === l.key ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {l.label}
          </button>
        ))}
      </div>
      <p className="mb-4 text-xs text-muted-foreground sm:text-sm">{level.description}</p>
      {structuredExercises.length > 0 ? (
        <div className="grid gap-3">
          {structuredExercises.map((ex) => (
            <StructuredExerciseCard
              key={ex.slug}
              exercise={ex}
              isActiveInIde={activeSourceId === `ex-${ex.slug}`}
              onTryCode={onTryCode}
            />
          ))}
        </div>
      ) : activeAssignments.length > 0 ? (
        <div className="grid gap-3">
          {activeAssignments.map((a: any) => (
            <button
              key={a.id}
              onClick={() => onOpen(a.id)}
              className="flex items-center gap-3 rounded-xl border border-border bg-background p-4 text-left transition-colors hover:border-primary/50 hover:bg-muted/40"
            >
              <ClipboardList className="h-5 w-5 shrink-0 text-primary" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-foreground">{a.title}</p>
                <p className="text-xs text-muted-foreground">{a.status === "published" ? "Đã mở" : "Bản nháp"}</p>
              </div>
              <ArrowRight className="h-4 w-4 text-muted-foreground" />
            </button>
          ))}
        </div>
      ) : (
        <div className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
          Chưa có bài tập cho mức này. Hãy thử mức khác.
        </div>
      )}
    </div>
  );
}

function StructuredExerciseCard({
  exercise,
  isActiveInIde,
  onTryCode,
}: {
  exercise: StructuredExercise;
  isActiveInIde?: boolean;
  onTryCode: (code: string, label: string, stdin?: string, expectedOutput?: string, slug?: string) => void;
}) {
  const sample = exercise.sampleTests?.[0];
  return (
    <details className={cn("rounded-xl border bg-background/60 transition-colors open:bg-card", isActiveInIde ? "border-emerald-500/60 ring-1 ring-emerald-500/20" : "border-border")}>
      <summary className="cursor-pointer list-none p-4">
        <div className="flex items-start gap-3">
          <ClipboardList className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-bold text-foreground">{exercise.title}</h3>
              {exercise.estimatedMinutes ? <Badge variant="secondary" className="text-[11px]">{exercise.estimatedMinutes}p</Badge> : null}
              {isActiveInIde && (
                <Badge className="bg-emerald-500/15 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                  Đang mở trình code
                </Badge>
              )}
            </div>
            {exercise.tags?.length ? (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {exercise.tags.slice(0, 5).map((t) => (
                  <span key={t} className="rounded-md bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary">
                    {t}
                  </span>
                ))}
              </div>
            ) : null}
          </div>
          <ChevronDown className="mt-0.5 h-4 w-4 text-muted-foreground" />
        </div>
      </summary>
      <div className="mx-4 space-y-4 border-t border-border px-1 pb-4 pt-4">
        {exercise.statement && <MarkdownBlock content={exercise.statement} />}
        {sample && (
          <div className="grid gap-3 md:grid-cols-2">
            <IoPanel title="Input mẫu" value={sample.input} />
            <IoPanel title="Output mẫu" value={sample.output} />
          </div>
        )}
        {exercise.starterCode && (
          <button
            type="button"
            onClick={() => onTryCode(exercise.starterCode!, `Bài tập — ${exercise.title}`, sample?.input || "", sample?.output, exercise.slug)}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-emerald-600 px-3 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-emerald-500"
          >
            <PlayCircle className="size-3.5" />
            <span>{isActiveInIde ? "Đang mở ở trình code" : "Làm bài trong trình code"}</span>
            <PanelRightOpen className="size-3.5 opacity-85" />
          </button>
        )}
        {exercise.hints?.length ? (
          <details className="rounded-lg border border-amber-300/60 bg-amber-500/[0.07] p-3 dark:border-amber-800/60">
            <summary className="cursor-pointer text-sm font-semibold text-amber-800 dark:text-amber-300">Gợi ý</summary>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-amber-900 dark:text-amber-200">
              {exercise.hints.map((h, i) => (
                <li key={i}><MarkdownInline content={h} /></li>
              ))}
            </ul>
          </details>
        ) : null}
      </div>
    </details>
  );
}

/* ─── Completion ─── */
function CompletionCard({
  isCompleted,
  hasScrolledToBottom,
  scrollProgress,
  saving,
  hasQuiz,
  quizPassed,
  onComplete,
  onTakeQuiz,
  nextLesson,
  onNext,
}: {
  isCompleted: boolean;
  hasScrolledToBottom: boolean;
  scrollProgress: number;
  saving: boolean;
  hasQuiz?: boolean;
  quizPassed?: boolean;
  onComplete: () => void;
  onTakeQuiz?: () => void;
  nextLesson: FlatLesson | null | undefined;
  onNext: (id: string) => void;
}) {
  if (isCompleted) {
    return (
      <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/[0.06] p-6 text-center">
        <CheckCircle2 className="mx-auto mb-2 h-8 w-8 text-emerald-600 dark:text-emerald-400" />
        <h3 className="text-base font-bold text-foreground">Bài học đã hoàn thành</h3>
        {nextLesson && (
          <Button variant="default" onClick={() => onNext(nextLesson.id)} className="mt-4 gap-2 bg-emerald-600 hover:bg-emerald-700">
            Học bài tiếp theo <ArrowRight className="h-4 w-4" />
          </Button>
        )}
      </div>
    );
  }
  if (hasQuiz && !quizPassed) {
    return (
      <div className="flex flex-col items-center justify-between gap-4 rounded-xl border border-primary/25 bg-primary/[0.05] p-5 sm:flex-row sm:text-left">
        <div className="flex items-center gap-3.5">
          <div className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-sm">
            <ClipboardList className="size-5" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-foreground sm:text-base">Làm bài kiểm tra để hoàn thành</h3>
            <p className="mt-0.5 text-xs text-muted-foreground sm:text-sm">Đạt bài kiểm tra ngắn để đánh dấu đã xong và mở khóa bài tiếp theo.</p>
          </div>
        </div>
        {onTakeQuiz && (
          <Button variant="default" onClick={onTakeQuiz} className="shrink-0 gap-2">
            Vào làm bài <ArrowRight className="h-4 w-4" />
          </Button>
        )}
      </div>
    );
  }
  const remaining = Math.max(0, Math.round(100 - scrollProgress));
  return (
    <div className="rounded-xl border border-dashed border-primary/35 bg-primary/[0.04] p-6 text-center">
      <h3 className="text-base font-bold text-foreground">Hoàn thành bài học</h3>
      <p className="mt-1 text-sm text-muted-foreground">{hasScrolledToBottom ? "Bạn đã đọc đến cuối bài." : `Còn khoảng ${remaining}% nội dung.`}</p>
      <Button variant="default" onClick={onComplete} disabled={!hasScrolledToBottom || saving} className="mt-4 gap-2">
        <CheckCircle2 className="h-4 w-4" />
        {saving ? "Đang lưu..." : "Đánh dấu đã hoàn thành"}
      </Button>
    </div>
  );
}

/* ─── Bottom lesson prev/next cards ─── */
function LessonNavRow({
  prevLesson,
  nextLesson,
  nextLocked,
  onOpen,
}: {
  prevLesson: FlatLesson | null;
  nextLesson: FlatLesson | null;
  nextLocked: boolean;
  onOpen: (id: string) => void;
}) {
  if (!prevLesson && !nextLesson) return null;
  if (prevLesson && nextLesson) {
    return (
      <nav className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <NavCard direction="prev" lesson={prevLesson} onClick={() => onOpen(prevLesson.id)} />
        <NavCard direction="next" lesson={nextLesson} onClick={() => !nextLocked && onOpen(nextLesson.id)} locked={nextLocked} />
      </nav>
    );
  }
  const single = prevLesson || nextLesson!;
  const isPrev = Boolean(prevLesson);
  return (
    <nav className="flex">
      <NavCard
        direction={isPrev ? "prev" : "next"}
        lesson={single}
        onClick={() => (isPrev || !nextLocked) && onOpen(single.id)}
        locked={!isPrev && nextLocked}
        className="w-full"
      />
    </nav>
  );
}

function NavCard({
  direction,
  lesson,
  onClick,
  locked,
  className,
}: {
  direction: "prev" | "next";
  lesson: FlatLesson;
  onClick: () => void;
  locked?: boolean;
  className?: string;
}) {
  const isPrev = direction === "prev";
  return (
    <button
      onClick={onClick}
      disabled={locked}
      className={cn(
        "flex items-center gap-3 rounded-xl border border-border bg-card p-4 text-left shadow-sm transition-colors hover:border-primary/50 hover:bg-muted/40",
        isPrev ? "justify-start" : "justify-between text-right sm:justify-end",
        locked && "cursor-not-allowed opacity-50",
        className,
      )}
    >
      {isPrev && <ArrowLeft className="h-5 w-5 shrink-0 text-muted-foreground" />}
      <div className="min-w-0">
        <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
          {locked ? "Chưa mở khóa" : isPrev ? "Bài trước" : "Bài tiếp theo"}
        </p>
        <p className="mt-0.5 truncate text-sm font-semibold text-foreground">{lesson.title}</p>
        <p className="mt-0.5 truncate text-xs text-muted-foreground">{lesson.moduleTitle}</p>
      </div>
      {!isPrev && (locked ? <Lock className="h-5 w-5 shrink-0 text-muted-foreground" /> : <ArrowRight className="h-5 w-5 shrink-0 text-primary" />)}
    </button>
  );
}

/* ─── Visualization ─── */
function VisualizationCard({
  kind,
  title,
  config,
  id,
  language,
  onTryCode,
}: {
  kind: string;
  title: string;
  config?: Record<string, any>;
  id?: string;
  language?: string;
  onTryCode?: (code: string, label: string) => void;
}) {
  const animatedScene = useMemo(
    () => resolveBlockVizScene(kind, { ...(config || {}), title: config?.title || title }, language),
    [kind, config, title, language],
  );
  const body = useMemo(() => (animatedScene ? null : buildVisualization(kind, config || {})), [animatedScene, kind, config]);

  if (animatedScene) {
    return (
      <section id={id} className="scroll-mt-28">
        <BlockStageVisualizer scene={animatedScene} layout="wide" onTryCode={onTryCode} />
      </section>
    );
  }

  return (
    <section id={id} className="scroll-mt-28 rounded-xl border border-border bg-card p-5 shadow-sm">
      <div className="mb-4 flex items-center gap-2">
        <Layers3 className="h-5 w-5 text-primary" />
        <h2 className="text-sm font-bold text-foreground">{title || "Minh họa"}</h2>
      </div>
      {body ? (
        <div className="space-y-3">
          {body.rows.map((row, ri) => (
            <div key={ri}>
              {row.label && <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">{row.label}</p>}
              <div className="flex flex-wrap gap-1.5">
                {row.cells.map((c, ci) => (
                  <div key={ci} className={cn("flex min-w-11 flex-col items-center rounded-lg border border-border px-2 py-1.5", cellTone(c.tone))}>
                    {c.index !== undefined && <span className="text-[10px] leading-none text-muted-foreground">{c.index}</span>}
                    <span className="text-sm font-bold leading-tight">{c.value}</span>
                    {c.note && <span className="text-[10px] leading-none text-muted-foreground">{c.note}</span>}
                  </div>
                ))}
              </div>
            </div>
          ))}
          {body.legend && <p className="text-xs text-muted-foreground">{body.legend}</p>}
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">
          Minh họa <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs">{kind}</code> — bấm nút Trình code để chạy thử.
        </p>
      )}
    </section>
  );
}

type VizCell = { value: string | number; index?: number; note?: string; tone?: "on" | "off" | "left" | "right" | "window" };
type VizBody = { rows: Array<{ label?: string; cells: VizCell[] }>; legend?: string };

function cellTone(tone?: VizCell["tone"]) {
  switch (tone) {
    case "on": return "border-emerald-300 bg-emerald-500/10 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200";
    case "off": return "border-border bg-muted/50 text-muted-foreground line-through";
    case "left": return "border-sky-400 bg-sky-500/10 text-sky-800 dark:border-sky-700 dark:bg-sky-950/40 dark:text-sky-200";
    case "right": return "border-amber-400 bg-amber-500/10 text-amber-800 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-200";
    case "window": return "border-primary bg-primary/10 text-foreground";
    default: return "border-border bg-card text-foreground";
  }
}

function buildVisualization(kind: string, cfg: Record<string, any>): VizBody | null {
  const clampN = (d: number) => Math.min(Math.max(Number(cfg.n) || d, 5), 60);
  const arr: number[] = Array.isArray(cfg.array) ? cfg.array.map(Number) : [];
  if (kind === "sieve" || kind === "prime_prefix_count" || kind === "prime-prefix") {
    const n = clampN(30);
    const isPrime = new Array(n + 1).fill(true);
    isPrime[0] = isPrime[1] = false;
    for (let p = 2; p * p <= n; p++) if (isPrime[p]) for (let m = p * p; m <= n; m += p) isPrime[m] = false;
    const rows: VizBody["rows"] = [
      {
        label: "Sàng 2..n",
        cells: Array.from({ length: n - 1 }, (_, i) => ({ value: i + 2, tone: isPrime[i + 2] ? ("on" as const) : ("off" as const) })),
      },
    ];
    if (kind !== "sieve") {
      let run = 0;
      rows.push({
        label: "Số nguyên tố ≤ i (cộng dồn)",
        cells: Array.from({ length: n - 1 }, (_, i) => {
          if (isPrime[i + 2]) run++;
          return { index: i + 2, value: run };
        }),
      });
    }
    return { rows, legend: "Xanh = nguyên tố · gạch ngang = hợp số (bị sàng loại)." };
  }
  if (kind === "prefix_sum" || kind === "preprocessing") {
    const base = arr.length ? arr : Array.from({ length: clampN(10) }, (_, i) => i + 1);
    let run = 0;
    return {
      rows: [
        { label: "a[i]", cells: base.map((v, i) => ({ index: i, value: v })) },
        {
          label: "prefix[i] = prefix[i-1] + a[i]",
          cells: base.map((v, i) => {
            run += v;
            return { index: i, value: run, tone: "on" as const };
          }),
        },
      ],
      legend: "Tổng đoạn [l..r] = prefix[r] − prefix[l−1] → chỉ 1 phép trừ.",
    };
  }
  return null;
}

/* ─── Smaller components ─── */
function IoPanel({ title, value }: { title: string; value: string }) {
  return (
    <div className="rounded-lg border border-white/10 bg-[#0d1117] p-3">
      <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-400">{title}</p>
      <pre className="whitespace-pre-wrap break-words font-mono text-sm text-emerald-300">{value}</pre>
    </div>
  );
}

function MarkdownBlock({
  content,
  className = "",
  courseLanguage,
  activeSourceId,
  blockId,
  onOpenCode,
}: {
  content: string;
  className?: string;
  courseLanguage?: string;
  activeSourceId?: string;
  blockId?: string;
  onOpenCode?: (code: string, lang?: string, index?: number) => void;
}) {
  const parts = useMemo(() => splitMarkdownWithDetails(content), [content]);
  let fenceCounter = 0;

  const renderPre = ({ children }: { children?: ReactNode }) => {
    const child = Array.isArray(children) ? children[0] : children;
    const rawClass = isValidElement<{ className?: string }>(child) ? child.props.className || "" : "";
    const langMatch = /language-([a-z0-9+#-]+)/i.exec(rawClass);
    const fenceLang = langMatch?.[1]?.toLowerCase();
    const codeText = extractCodeText(children).replace(/\n$/, "");

    if (!codeText.trim()) {
      return <pre>{children}</pre>;
    }

    const runnable = Boolean(onOpenCode) && isRunnableFence(codeText, fenceLang);
    const idx = fenceCounter++;
    const fenceSourceId = blockId ? `${blockId}-md-${idx}` : undefined;

    return (
      <LessonInlineCodeCard
        code={codeText}
        language={fenceLang || (runnable ? courseLanguage : "text")}
        isActiveInIde={Boolean(fenceSourceId && activeSourceId === fenceSourceId)}
        onOpenIde={runnable ? () => onOpenCode?.(codeText, fenceLang || courseLanguage, idx) : undefined}
      />
    );
  };

  return (
    <div className={`lesson-content max-w-none ${className}`}>
      {parts.map((part, idx) =>
        part.kind === "md" ? (
          <ReactMarkdown
            key={idx}
            remarkPlugins={[remarkGfm, remarkMath]}
            rehypePlugins={[rehypeKatex]}
            components={{ pre: renderPre }}
          >
            {part.content}
          </ReactMarkdown>
        ) : (
          <details
            key={idx}
            className="my-4 rounded-xl border border-amber-300/65 bg-amber-500/[0.07] p-3.5 dark:border-amber-800/60"
          >
            <summary className="flex cursor-pointer list-none items-center justify-between gap-2 text-sm font-semibold text-amber-900 dark:text-amber-200">
              <span className="inline-flex items-center gap-2">
                <Lightbulb className="size-4 text-amber-600 dark:text-amber-400" />
                {part.summary}
              </span>
              <ChevronDown className="size-4 shrink-0" />
            </summary>
            <div className="mt-3 border-t border-amber-300/50 pt-3 text-sm dark:border-amber-800/50">
              <ReactMarkdown
                remarkPlugins={[remarkGfm, remarkMath]}
                rehypePlugins={[rehypeKatex]}
                components={{ pre: renderPre }}
              >
                {part.body}
              </ReactMarkdown>
            </div>
          </details>
        ),
      )}
    </div>
  );
}

function MarkdownInline({ content }: { content: string }) {
  return (
    <span className="min-w-0">
      <ReactMarkdown remarkPlugins={[remarkGfm, remarkMath]} rehypePlugins={[rehypeKatex]} components={{ p: ({ children }) => <>{children}</> }}>
        {content}
      </ReactMarkdown>
    </span>
  );
}

/* ─── Utils ─── */
function cleanMistakeDescription(d: string, hasCode: boolean) {
  return hasCode ? d.replace(/```[\s\S]*?```/g, "").replace(/\n{3,}/g, "\n\n").trim() : d;
}

function isSummaryProseDuplicate(contentMd: string, keyPoints: string[]) {
  const norm = (s: string) => s.toLowerCase().replace(/^[\s\-*•]+/gm, "").replace(/[`*_#]/g, "").replace(/\s+/g, " ").trim();
  const prose = norm(contentMd);
  if (!prose) return true;
  const kpJoined = norm(keyPoints.join(" "));
  if (prose === kpJoined) return true;
  const lines = contentMd.split(/\n+/).map(norm).filter(Boolean);
  if (!lines.length) return true;
  const kpNorms = keyPoints.map(norm);
  const dupCount = lines.filter((line) => kpNorms.some((kp) => kp === line || (kp.length > 12 && (kp.includes(line) || line.includes(kp))))).length;
  return dupCount / lines.length >= 0.7;
}

function splitMiniChallengeAnswer(content: string) {
  const m = /(^|\n)\s*(?:\*\*)?Gợi ý đáp án:?(?:\*\*)?\s*/i.exec(content);
  return m ? { prompt: content.slice(0, m.index).trim(), answer: content.slice(m.index + m[0].length).trim() } : { prompt: content.trim(), answer: "" };
}

function structuredBlockId(b: { title?: string }, i: number) {
  return `block-${i}-${slugify(b.title || "section")}`;
}

function slugify(t: string) {
  return t.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").replace(/--+/g, "-");
}

function parseContentSegments(html: string): { type: "html" | "python_run" | "challenge"; content: string; code?: string; expected?: string }[] {
  const s: any[] = [];
  const r = /<!--(PYTHON_RUN|CHALLENGE)\s*({[^}]*})?\s*-->([\s\S]*?)<!--\/\1-->/g;
  let li = 0;
  let m: any;
  while ((m = r.exec(html)) !== null) {
    const b = html.slice(li, m.index).trim();
    if (b) s.push({ type: "html", content: b });
    const cm = m[3].match(/<pre[^>]*><code[^>]*>([\s\S]*?)<\/code><\/pre>/i);
    const code = decodeHtml(cm ? cm[1] : m[3]).trim();
    if (m[1] === "CHALLENGE") {
      let e = "";
      try { e = m[2] ? JSON.parse(m[2]).expected || "" : ""; } catch { /* ignore */ }
      s.push({ type: "challenge", content: m[3], code, expected: e });
    } else {
      s.push({ type: "python_run", content: m[3], code });
    }
    li = r.lastIndex;
  }
  const a = html.slice(li).trim();
  if (a) s.push({ type: "html", content: a });
  return s.length ? s : [{ type: "html", content: html }];
}

function decodeHtml(v: string) {
  return v.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&").replace(/&quot;/g, '"');
}
