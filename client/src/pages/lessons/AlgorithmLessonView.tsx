import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import "katex/dist/katex.min.css";
import {
  ArrowLeft, ArrowRight, BookOpen, CheckCircle2, ChevronDown, ChevronRight,
  ClipboardList, Clock, Code2, Eye, FileText, ImageIcon, Layers3, Lightbulb,
  ListChecks, Lock, Maximize2, Menu, Minimize2, PlayCircle, Target, Video,
} from "lucide-react";
import PythonRunner from "../../components/ui/PythonRunner";
import { BlockStageVisualizer, resolveBlockVizScene } from "../../components/lessons/blockViz";
import LessonVideoPlayer from "../../components/lessons/LessonVideoPlayer";
import { DiffEditor } from "@monaco-editor/react";
import { exerciseLevels, languageForCourse, type ExerciseLevelKey } from "../../lib/courseExperience";
import {
  useStructuredCourseContent, useStructuredLesson,
  type StructuredBlock, type StructuredExercise, type StructuredLesson,
} from "../../hooks/useAlgorithmCourseContent";
import { Button } from "../../components/ui/button";
import { Badge } from "../../components/ui/badge";
import { Sheet, SheetContent, SheetTrigger } from "../../components/ui/sheet";
import { useDarkMode } from "../../hooks/useDarkMode";
import { cn } from "../../lib/utils";

/* ─── types ─── */
interface FlatLesson { id: string; title: string; moduleId: string; moduleTitle: string; estimatedDuration: number; completed: boolean; hasQuiz?: boolean; quizPassed?: boolean; locked?: boolean; }
interface TocItem { level: 2 | 3; text: string; id: string; }
interface Figure { src: string; alt?: string; caption?: string; imagePrompt?: string }
interface StageCode { code: string; stdin: string; expectedOutput?: string; label: string; readOnly: boolean; highlightLines?: number[]; revealAfterRun?: boolean }
type ReadMode = "steps" | "article";

const READ_MODE_KEY = "codeclass.lessonReadMode";

const PYTHON_SCRATCH = `# Sân khấu code — thử ngay ý tưởng của bài này.
# Ctrl+Enter để chạy.

print("Xin chào!")
`;

const CPP_SCRATCH = `#include <iostream>
using namespace std;

int main() {
    // Sân khấu code — thử ngay ý tưởng của bài này.
    cout << "Xin chao!" << endl;
    return 0;
}
`;

function readStoredMode(): ReadMode {
  try {
    const v = localStorage.getItem(READ_MODE_KEY);
    if (v === "steps" || v === "article") return v;
  } catch { /* ignore */ }
  return "steps";
}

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

function shortStepLabel(text: string, maxLen = 22): string {
  const clean = stripLeadingEmoji(text).replace(/^Từ\s+/, "");
  const colonIdx = clean.indexOf(":");
  const base = colonIdx > 0 && colonIdx <= 18 ? clean.slice(0, colonIdx) : clean;
  if (base.length <= maxLen) return base;
  return base.slice(0, maxLen - 1).trimEnd() + "…";
}

/* ─── Markdown preprocessing (display math $$ + <details> hint accordions) ─── */
type MdPart =
  | { kind: "md"; content: string }
  | { kind: "details"; summary: string; body: string };

/**
 * Ensures `$$...$$` display equations sit on their own blank-line-separated block
 * so `remark-math` renders centered KaTeX display boxes instead of cramped inline formulas.
 */
function normalizeDisplayMath(md: string): string {
  // Handle single-line $$expr$$ inside prose
  let out = md.replace(/\$\$([^\n$]+?)\$\$/g, (_m, expr: string) => `\n\n$$\n${expr.trim()}\n$$\n\n`);
  // Handle multi-line $$ ... $$ blocks that aren't surrounded by blank lines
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

/* ─── main component ─── */
export default function AlgorithmLessonView({ lesson, flatLessons, lessonId, course, markRead }: {
  lesson: any; flatLessons?: FlatLesson[]; lessonId?: string; course?: any;
  markRead: { mutate: () => void; isPending: boolean };
}) {
  const navigate = useNavigate();
  const [scrollProgress, setScrollProgress] = useState(0);
  const [hasScrolledToBottom, setHasScrolledToBottom] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [readMode, setReadModeState] = useState<ReadMode>(readStoredMode);
  const [videoOpen, setVideoOpen] = useState(false);
  const [drawerWorkbench, setDrawerWorkbench] = useState<{
    mode: "code" | "diff";
    title: string;
    code?: string;
    stdin?: string;
    expectedOutput?: string;
    mistakes?: Array<{ wrongCode?: string; correctCode?: string; title?: string }>;
    selectedIdx?: number;
  } | null>(null);
  const bottomSentinelRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const articleRef = useRef<HTMLDivElement>(null);

  const { data: courseContent, isLoading: courseContentLoading } = useStructuredCourseContent(course, true);
  const structuredMatch = useStructuredLesson(courseContent, lesson);
  const courseLanguage = courseContent?.course?.language || languageForCourse(course) || "python";
  const structuredLesson = structuredMatch?.lesson || null;

  const setReadMode = useCallback((mode: ReadMode) => {
    setReadModeState(mode);
    try { localStorage.setItem(READ_MODE_KEY, mode); } catch { /* ignore */ }
  }, []);

  const tocItems = useMemo(() => {
    if (structuredLesson) {
      return structuredLesson.blocks
        .filter((b) => b.title)
        .map((b, i) => ({ level: 2 as const, text: stripLeadingEmoji(b.title), id: structuredBlockId(b, i) }));
    }
    return parseToc(lesson?.content || "");
  }, [structuredLesson, lesson?.content]);

  const currentIndex = flatLessons ? flatLessons.findIndex(l => l.id === lessonId) : -1;
  const prevLesson = currentIndex > 0 ? flatLessons![currentIndex - 1] : null;
  const nextLesson = flatLessons && currentIndex >= 0 && currentIndex < flatLessons.length - 1 ? flatLessons[currentIndex + 1] : null;
  const totalLessons = flatLessons?.length || 0;
  const completedLessons = flatLessons?.filter(l => l.completed).length || 0;
  const currentFlat = flatLessons?.find(l => l.id === lessonId);
  const isCompleted = currentFlat?.completed || false;
  const hasQuiz = !!currentFlat?.hasQuiz;
  const quizPassed = !!currentFlat?.quizPassed;
  const isLocked = !!currentFlat?.locked;
  const nextLocked = !!nextLesson?.locked;
  const effectiveCompleted = isCompleted || quizPassed;

  const [activeBlockIdx, setActiveBlockIdx] = useState(0);
  const [stageOverride, setStageOverride] = useState<(StageCode & { nonce: number }) | null>(null);
  const [selectedMistakeIdx, setSelectedMistakeIdx] = useState(0);
  const [stageWide, setStageWide] = useState(false);

  const blockCount = structuredLesson?.blocks.length || 0;
  const totalSlides = structuredLesson ? blockCount + 1 : 0;
  const isFinalSlide = !!structuredLesson && activeBlockIdx >= blockCount;
  const activeBlock = (structuredLesson?.blocks[activeBlockIdx] as StructuredBlock & { figures?: Figure[] }) || null;
  const hasVideo = Boolean(structuredLesson?.video?.url || structuredLesson?.video?.youtubeId);
  const videoDurationLabel = formatVideoDur(structuredLesson?.video?.durationSeconds);

  useEffect(() => {
    setActiveBlockIdx(0);
    setStageWide(false);
    setVideoOpen(false);
    setDrawerWorkbench(null);
  }, [lessonId]);
  useEffect(() => { setStageOverride(null); }, [lessonId, activeBlockIdx]);
  useEffect(() => { setSelectedMistakeIdx(0); }, [lessonId, activeBlockIdx]);

  const goToSlide = useCallback((i: number) => {
    setActiveBlockIdx(Math.max(0, Math.min(totalSlides - 1, i)));
  }, [totalSlides]);

  // ←/→ chuyển slide (chỉ trong chế độ Từng bước)
  useEffect(() => {
    if (!structuredLesson || readMode !== "steps") return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t?.closest("input, textarea, select, video, [role=slider], [role=dialog], [contenteditable=true], .monaco-editor")) return;
      e.preventDefault();
      setActiveBlockIdx(i => Math.max(0, Math.min(totalSlides - 1, i + (e.key === "ArrowLeft" ? -1 : 1))));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [structuredLesson, totalSlides, readMode]);

  // Track scroll inside app main scroll container
  useEffect(() => {
    const el = articleRef.current?.closest("main");
    if (!el) return;
    if (readMode === "steps") el.scrollTop = 0;
    const handler = () => {
      const h = el.scrollHeight - el.clientHeight;
      setScrollProgress(h <= 4 ? 100 : Math.min((el.scrollTop / h) * 100, 100));
    };
    el.addEventListener("scroll", handler, { passive: true });
    handler();
    return () => el.removeEventListener("scroll", handler);
  }, [lessonId, activeBlockIdx, structuredLesson, isLocked, readMode]);

  useEffect(() => {
    setHasScrolledToBottom(false);
    const root = articleRef.current?.closest("main");
    const el = bottomSentinelRef.current;
    if (!root || !el) return;
    const obs = new IntersectionObserver(([e]) => e.isIntersecting && setHasScrolledToBottom(true), { root, threshold: 0.4 });
    obs.observe(el);
    return () => obs.disconnect();
  }, [lessonId, lesson?.content, isFinalSlide, structuredLesson, isLocked, readMode]);

  const effectiveStage = useMemo(() => {
    const raw = (activeBlock as any)?.stage;
    if (raw?.mode !== "inherit") return raw;
    const blocks = structuredLesson?.blocks || [];
    for (let i = activeBlockIdx - 1; i >= 0; i--) {
      const prevStage = (blocks[i] as any)?.stage;
      if (prevStage && prevStage.mode !== "inherit") return prevStage;
    }
    return undefined;
  }, [activeBlock, activeBlockIdx, structuredLesson]);

  const blockFigures = effectiveStage?.figures?.length ? effectiveStage.figures : null;
  const stageMode = effectiveStage?.mode;
  const stageVizScene = useMemo(() => {
    if (stageMode !== "viz" || !effectiveStage?.kind) return null;
    return resolveBlockVizScene(effectiveStage.kind, effectiveStage.config, courseLanguage);
  }, [stageMode, effectiveStage, courseLanguage]);

  const isCommonMistakes = activeBlock?.type === "common_mistakes";
  const showStageViz = !stageOverride && Boolean(stageVizScene);
  const isMissingViz = stageMode === "viz" && !stageVizScene;
  const isReadingOnlySlide =
    !stageOverride &&
    !isCommonMistakes &&
    !showStageViz &&
    !blockFigures &&
    Boolean(structuredLesson) &&
    (isFinalSlide || stageMode === "none" || isMissingViz || activeBlock?.type === "quiz_gate");
  const showCodeRunner = Boolean(stageOverride) || (!isReadingOnlySlide && stageMode !== "figure" && !showStageViz);
  const derivedStage = useMemo(() => resolveStageCode(activeBlock, courseLanguage), [activeBlock, courseLanguage]);
  const stage = stageOverride ?? derivedStage;
  const stageKey = `${lessonId}-${structuredLesson?.slug || "raw"}-${courseLanguage}-${activeBlockIdx}-${stageOverride ? `ovr${stageOverride.nonce}` : "base"}`;
  const stageSaveKey = stageOverride || stage.readOnly || !lessonId ? undefined : `${lessonId}_stage_${activeBlockIdx}`;

  const tryCode = useCallback((code: string, label: string, stdin = "", expectedOutput?: string) => {
    const cleanLabel = stripLeadingEmoji(label);
    if (readMode === "article") {
      setDrawerWorkbench({ mode: "code", title: cleanLabel, code, stdin, expectedOutput });
      return;
    }
    setStageOverride({ code, stdin, expectedOutput, label: cleanLabel, readOnly: false, nonce: Date.now() });
  }, [readMode]);

  useEffect(() => {
    if (stageOverride && readMode === "steps") {
      stageRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }
  }, [stageOverride, readMode]);

  if (isLocked && flatLessons) {
    return (
      <div className="flex flex-col items-center justify-center px-4 py-20 text-center">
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

  const nextSlideTitle = structuredLesson
    ? activeBlockIdx + 1 < blockCount
      ? stripLeadingEmoji(structuredLesson.blocks[activeBlockIdx + 1].title)
      : activeBlockIdx + 1 === blockCount
        ? "Luyện tập & Hoàn thành"
        : null
    : null;

  const langLabel = courseLanguage === "cpp" || courseLanguage === "c++" ? "C++17" : "Python";
  const stepPct = totalSlides > 1 ? Math.round(((activeBlockIdx + 1) / totalSlides) * 100) : 100;

  return (
    <div className="course-reader min-h-full bg-background">
      {/* ── Cohesive Sticky Studio Header ── */}
      <header className="sticky top-0 z-20 border-b border-border bg-card/90 backdrop-blur-md">
        <div className="mx-auto max-w-[1440px] px-4 py-2.5 sm:px-6 lg:px-8">
          {/* Row 1: Breadcrumb + Mode & Video Controls */}
          <div className="flex flex-wrap items-center justify-between gap-2">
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
            </div>

            <div className="flex shrink-0 items-center gap-2">
              {hasVideo && (
                <button
                  type="button"
                  onClick={() => setVideoOpen(v => !v)}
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

              {structuredLesson && (
                <div className="inline-flex rounded-lg border border-border bg-muted/60 p-0.5" role="group" aria-label="Chế độ đọc">
                  <button
                    type="button"
                    onClick={() => setReadMode("steps")}
                    className={cn(
                      "inline-flex h-7 items-center gap-1 rounded-md px-2.5 text-xs font-semibold transition-all",
                      readMode === "steps" ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    <Layers3 className="size-3.5" />
                    <span className="hidden sm:inline">Từng bước</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setReadMode("article")}
                    className={cn(
                      "inline-flex h-7 items-center gap-1 rounded-md px-2.5 text-xs font-semibold transition-all",
                      readMode === "article" ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    <FileText className="size-3.5" />
                    <span className="hidden sm:inline">Toàn bài</span>
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Row 2: Clean Title + Concise Metadata Badges */}
          <div className="mt-2.5 flex flex-wrap items-baseline justify-between gap-2">
            <h1 className="min-w-0 break-words text-lg font-bold leading-snug tracking-tight text-foreground sm:text-[1.35rem]">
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

          {/* Row 3: Numbered Horizontal Stepper (Step Mode, Desktop/Tablet) */}
          {structuredLesson && readMode === "steps" && totalSlides > 1 && (
            <div className="mt-2.5 border-t border-border/60 pt-2">
              {/* Desktop horizontal pill stepper */}
              <div className="hidden items-center gap-1.5 overflow-x-auto pb-0.5 sm:flex" role="tablist" aria-label="Các phần trong bài">
                {structuredLesson.blocks.map((b, i) => {
                  const active = i === activeBlockIdx;
                  const passed = i < activeBlockIdx;
                  return (
                    <button
                      key={i}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => goToSlide(i)}
                      title={stripLeadingEmoji(b.title)}
                      className={cn(
                        "inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-all",
                        active
                          ? "border-primary bg-primary text-primary-foreground shadow-sm"
                          : passed
                            ? "border-primary/25 bg-primary/10 text-primary hover:bg-primary/15"
                            : "border-border bg-background text-muted-foreground hover:border-foreground/30 hover:text-foreground",
                      )}
                    >
                      <span className={cn("font-mono text-[10px] font-bold tabular-nums", active ? "text-primary-foreground/90" : "opacity-75")}>
                        {i + 1}
                      </span>
                      <span className="max-w-[140px] truncate">{shortStepLabel(b.title, 20)}</span>
                    </button>
                  );
                })}
                <button
                  type="button"
                  role="tab"
                  aria-selected={isFinalSlide}
                  onClick={() => goToSlide(blockCount)}
                  className={cn(
                    "inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-all",
                    isFinalSlide
                      ? "border-primary bg-primary text-primary-foreground shadow-sm"
                      : "border-border bg-background text-muted-foreground hover:border-foreground/30 hover:text-foreground",
                  )}
                >
                  <span className="font-mono text-[10px] font-bold tabular-nums">{totalSlides}</span>
                  <span>Luyện tập</span>
                </button>
              </div>

              {/* Mobile compact step select */}
              <div className="flex items-center gap-1.5 sm:hidden">
                <Button variant="outline" size="icon-sm" aria-label="Phần trước" disabled={activeBlockIdx === 0} onClick={() => goToSlide(activeBlockIdx - 1)}>
                  <ArrowLeft className="size-3.5" />
                </Button>
                <select
                  className="h-8 min-w-0 flex-1 rounded-md border border-border bg-background px-2 text-xs font-medium"
                  aria-label="Chọn phần trong bài"
                  value={activeBlockIdx}
                  onChange={e => goToSlide(Number(e.target.value))}
                >
                  {structuredLesson.blocks.map((b, i) => (
                    <option key={i} value={i}>{i + 1}. {stripLeadingEmoji(b.title)}</option>
                  ))}
                  <option value={blockCount}>{totalSlides}. Luyện tập & Kiểm tra</option>
                </select>
                <Button variant="outline" size="icon-sm" aria-label="Phần tiếp" disabled={isFinalSlide} onClick={() => goToSlide(activeBlockIdx + 1)}>
                  <ArrowRight className="size-3.5" />
                </Button>
              </div>
            </div>
          )}
        </div>
      </header>

      {/* Expandable Video Player (only visible when toggled!) */}
      {hasVideo && videoOpen && structuredLesson?.video && (
        <div className="border-b border-border bg-muted/30 px-4 py-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-4xl">
            <LessonVideoPlayer
              video={structuredLesson.video}
              lessonTitle={lesson.title}
              lessonKey={lessonId || structuredLesson.slug}
              slideIndex={activeBlockIdx}
              defaultExpanded
              onClose={() => setVideoOpen(false)}
            />
          </div>
        </div>
      )}

      {/* ── Main Content Area ── */}
      <div className="mx-auto max-w-[1440px] px-4 py-5 pb-14 sm:px-6 lg:px-8">
        {structuredLesson && readMode === "article" ? (
          /* ════ FULL ARTICLE EDITORIAL MODE ════ */
          <div className="mx-auto max-w-6xl lg:grid lg:grid-cols-[minmax(0,1fr)_230px] lg:gap-8">
            <div ref={articleRef} className="min-w-0 max-w-[780px] space-y-6">
              {structuredLesson.objectives && structuredLesson.objectives.length > 0 && (
                <ObjectivesCard objectives={structuredLesson.objectives} />
              )}

              {structuredLesson.blocks.map((blk, i) => {
                const blockId = structuredBlockId(blk, i);
                const rawStage = (blk as any).stage;
                const vizScene =
                  rawStage?.mode === "viz" && rawStage?.kind
                    ? resolveBlockVizScene(rawStage.kind, rawStage.config, courseLanguage)
                    : null;
                return (
                  <div key={blockId} className={i > 0 ? "cv-auto space-y-4" : "space-y-4"}>
                    <StructuredBlockView
                      block={blk as StructuredBlock & { figures?: Figure[] }}
                      id={blockId}
                      onTryCode={tryCode}
                      lessonId={lessonId}
                      selectedMistakeIdx={0}
                      onSelectMistake={(idx) => {
                        if (blk.type === "common_mistakes") {
                          setDrawerWorkbench({
                            mode: "diff",
                            title: `So sánh SAI vs ĐÚNG — ${stripLeadingEmoji(blk.title)}`,
                            mistakes: blk.mistakes || [],
                            selectedIdx: idx,
                          });
                        }
                      }}
                      courseLanguage={courseLanguage}
                      articleMode
                      onOpenStage={
                        rawStage?.mode === "code" && rawStage?.code
                          ? () => setDrawerWorkbench({
                              mode: "code",
                              title: stripLeadingEmoji(blk.title),
                              code: rawStage.code,
                              stdin: rawStage.stdin || "",
                              expectedOutput: rawStage.expectedOutput,
                            })
                          : rawStage?.mode === "compare" && blk.type === "common_mistakes"
                            ? () => setDrawerWorkbench({
                                mode: "diff",
                                title: `So sánh SAI vs ĐÚNG`,
                                mistakes: blk.mistakes || [],
                                selectedIdx: 0,
                              })
                            : undefined
                      }
                    />
                    {vizScene && (
                      <BlockStageVisualizer
                        scene={vizScene}
                        layout="wide"
                        onTryCode={tryCode}
                      />
                    )}
                  </div>
                );
              })}

              {/* Practice & Completion */}
              <section id="section-practice" className="scroll-mt-28 rounded-xl border border-border bg-card p-5 shadow-sm">
                <div className="mb-3 flex items-center gap-2.5">
                  <div className="flex size-8 items-center justify-center rounded-lg bg-primary/10 text-primary">
                    <ClipboardList className="size-4" />
                  </div>
                  <h2 className="text-base font-bold text-foreground sm:text-lg">Bài tập luyện</h2>
                </div>
                <ExerciseTabs lesson={lesson} structuredLesson={structuredLesson} onOpen={(id) => navigate(`/assignments/${id}`)} onTryCode={tryCode} />
              </section>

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

              <LessonNavRow prevLesson={prevLesson} nextLesson={nextLesson} nextLocked={nextLocked} onOpen={(id) => navigate(`/lessons/${id}`)} />
            </div>

            {/* Sticky Right Table of Contents */}
            <aside className="hidden lg:block">
              <div className="sticky top-32 rounded-xl border border-border bg-card/80 p-4 shadow-sm backdrop-blur-sm">
                <p className="mb-2.5 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  Mục lục bài học
                </p>
                <nav className="space-y-1">
                  {tocItems.map((it, idx) => (
                    <button
                      key={it.id}
                      type="button"
                      onClick={() => document.getElementById(it.id)?.scrollIntoView({ behavior: "smooth", block: "start" })}
                      className="flex w-full items-start gap-2 rounded-md px-2 py-1.5 text-left text-xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                    >
                      <span className="mt-0.5 shrink-0 font-mono text-[10px] font-semibold opacity-65">{idx + 1}.</span>
                      <span className="line-clamp-2 leading-snug">{it.text}</span>
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => document.getElementById("section-practice")?.scrollIntoView({ behavior: "smooth", block: "start" })}
                    className="flex w-full items-start gap-2 rounded-md border-t border-border/60 px-2 pb-1 pt-2.5 text-left text-xs font-semibold text-primary transition-colors hover:bg-primary/5"
                  >
                    <ClipboardList className="mt-0.5 size-3.5 shrink-0" />
                    <span>Luyện tập & Kiểm tra</span>
                  </button>
                </nav>
              </div>
            </aside>
          </div>
        ) : (
          /* ════ STEP-BY-STEP READING-FIRST STUDIO MODE ════ */
          <>
            <div
              className={cn(
                "grid min-w-0 items-start gap-5",
                !isReadingOnlySlide && !stageWide && "lg:grid-cols-[minmax(0,1fr)_minmax(0,1.06fr)]",
              )}
            >
              {/* READING COLUMN — LEFT (natural reading order!) */}
              <div
                ref={articleRef}
                className={cn(
                  "min-w-0 space-y-5",
                  stageWide ? "order-2 mx-auto w-full max-w-4xl" : "order-1 lg:order-1",
                  isReadingOnlySlide && "mx-auto w-full max-w-3xl",
                )}
              >
                {/* Learning objectives on Step 0 */}
                {structuredLesson && activeBlockIdx === 0 && structuredLesson.objectives && structuredLesson.objectives.length > 0 && (
                  <ObjectivesCard objectives={structuredLesson.objectives} />
                )}

                <div className="space-y-5">
                  {structuredLesson ? (
                    activeBlock && (
                      <StructuredBlockView
                        key={`${activeBlock.type}-${activeBlockIdx}`}
                        block={activeBlock}
                        id={structuredBlockId(activeBlock, activeBlockIdx)}
                        onTryCode={tryCode}
                        lessonId={lessonId}
                        selectedMistakeIdx={selectedMistakeIdx}
                        onSelectMistake={setSelectedMistakeIdx}
                        courseLanguage={courseLanguage}
                      />
                    )
                  ) : lesson?.content ? (
                    <div className="rounded-xl border border-border bg-card p-5 shadow-sm sm:p-7">
                      <div className="lesson-content">
                        {parseContentSegments(lesson.content).map((seg, i) => {
                          if (seg.type === "html") return <div key={i} dangerouslySetInnerHTML={{ __html: seg.content }} />;
                          return (
                            <PythonRunner
                              key={i}
                              initialCode={seg.code || ""}
                              expectedOutput={seg.type === "challenge" ? seg.expected : undefined}
                              saveKey={lessonId ? `${lessonId}_algorithm_${i}` : undefined}
                              className="my-5"
                              language={courseLanguage}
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
                </div>

                {/* Final Slide: Practice Card + Single Completion/Quiz Card + Clean Nav */}
                {(isFinalSlide || !structuredLesson) && (
                  <>
                    <section className="rounded-xl border border-border bg-card p-5 shadow-sm">
                      <div className="mb-3 flex items-center gap-2.5">
                        <div className="flex size-8 items-center justify-center rounded-lg bg-primary/10 text-primary">
                          <ClipboardList className="size-4" />
                        </div>
                        <h2 className="text-base font-bold text-foreground sm:text-lg">Bài tập luyện</h2>
                      </div>
                      <ExerciseTabs lesson={lesson} structuredLesson={structuredLesson} onOpen={(id) => navigate(`/assignments/${id}`)} onTryCode={tryCode} />
                    </section>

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

                    <LessonNavRow prevLesson={prevLesson} nextLesson={nextLesson} nextLocked={nextLocked} onOpen={(id) => navigate(`/lessons/${id}`)} />
                  </>
                )}
              </div>

              {/* INTERACTIVE WORKBENCH — RIGHT (sticky while reading!) */}
              {!isReadingOnlySlide && (
                <div
                  ref={stageRef}
                  className={cn(
                    "min-w-0 space-y-2.5",
                    stageWide ? "order-1" : "order-2 lg:sticky lg:top-[132px] lg:order-2",
                  )}
                >
                  {courseContentLoading && !structuredLesson ? (
                    <div className="flex min-h-[260px] items-center justify-center rounded-xl border border-border bg-card text-sm text-muted-foreground shadow-sm">
                      Đang tải sân khấu code...
                    </div>
                  ) : isCommonMistakes && !stageOverride ? (
                    <MistakeDiffView
                      mistakes={(activeBlock as any).mistakes || []}
                      selectedIdx={selectedMistakeIdx}
                      language={courseLanguage}
                      wide={stageWide}
                      onToggleWide={() => setStageWide(v => !v)}
                    />
                  ) : showStageViz && stageVizScene ? (
                    <BlockStageVisualizer
                      key={`stage-viz-${lessonId}-${activeBlockIdx}`}
                      scene={stageVizScene}
                      layout="stage"
                      onTryCode={tryCode}
                    />
                  ) : !showCodeRunner && blockFigures ? (
                    <div className="h-[clamp(16rem,54dvh,34rem)]">
                      <FigureDisplay figures={blockFigures} title={stripLeadingEmoji(activeBlock?.title || "")} />
                    </div>
                  ) : (
                    <>
                      {blockFigures && <FigureStrip figures={blockFigures} title={stripLeadingEmoji(activeBlock?.title || "")} />}
                      {showCodeRunner && (
                        <div className="h-[clamp(22rem,68dvh,46rem)]">
                          <PythonRunner
                            key={stageKey}
                            fill
                            title={stripLeadingEmoji(stage.label)}
                            initialCode={stage.code}
                            stdin={stage.stdin}
                            expectedOutput={stage.expectedOutput}
                            readOnly={stage.readOnly}
                            saveKey={stageSaveKey}
                            highlightLines={stage.highlightLines}
                            revealAfterRun={stage.revealAfterRun}
                            language={courseLanguage}
                            headerExtra={
                              <div className="flex items-center gap-1.5">
                                {stageOverride && (
                                  <button
                                    onClick={() => setStageOverride(null)}
                                    className="rounded-md border border-border bg-card px-2 py-1 text-[11px] font-semibold text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                                  >
                                    {stageVizScene
                                      ? "← Minh họa"
                                      : stageMode === "none" || isFinalSlide || activeBlock?.type === "quiz_gate"
                                        ? "← Đóng"
                                        : "← Code bài"}
                                  </button>
                                )}
                                <button
                                  type="button"
                                  data-stage-wide-btn
                                  onClick={() => setStageWide(v => !v)}
                                  title={stageWide ? "Thu gọn khung code" : "Mở rộng khung code"}
                                  className="hidden items-center gap-1 rounded-md border border-border bg-card px-2 py-1 text-[11px] font-semibold text-muted-foreground transition-colors hover:bg-muted hover:text-foreground lg:inline-flex"
                                >
                                  {stageWide ? <Minimize2 className="h-3 w-3" /> : <Maximize2 className="h-3 w-3" />}
                                  <span>{stageWide ? "Thu gọn" : "Mở rộng"}</span>
                                </button>
                              </div>
                            }
                          />
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}
            </div>

            {/* Sleek Bottom Step Navigation Bar */}
            {structuredLesson && blockCount > 0 && (
              <nav
                aria-label="Điều hướng phần"
                className="mx-auto mt-7 flex max-w-full flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3 shadow-sm"
              >
                <Button
                  variant="outline"
                  size="sm"
                  disabled={!activeBlockIdx}
                  onClick={() => goToSlide(activeBlockIdx - 1)}
                  className="gap-1.5"
                >
                  <ArrowLeft className="size-4" /> Phần trước
                </Button>

                <div className="flex min-w-[140px] flex-1 flex-col items-center gap-1.5 px-2">
                  <div className="flex items-center gap-2 text-xs text-muted-foreground tabular-nums">
                    <span className="font-semibold text-foreground">Bước {activeBlockIdx + 1} / {totalSlides}</span>
                    {nextSlideTitle && (
                      <span className="hidden max-w-[260px] truncate md:inline">· Tiếp: {nextSlideTitle}</span>
                    )}
                  </div>
                  <div className="h-1.5 w-full max-w-[240px] overflow-hidden rounded-full bg-muted">
                    <div
                      className="h-full rounded-full bg-primary transition-[width] duration-300"
                      style={{ width: `${stepPct}%` }}
                    />
                  </div>
                </div>

                <Button
                  variant={isFinalSlide ? "outline" : "default"}
                  size="sm"
                  disabled={isFinalSlide}
                  onClick={() => goToSlide(activeBlockIdx + 1)}
                  className="gap-1.5"
                >
                  {isFinalSlide ? "Cuối bài" : activeBlockIdx + 1 === blockCount ? "Sang Luyện tập" : "Phần tiếp"}
                  {!isFinalSlide && <ArrowRight className="size-4" />}
                </Button>
              </nav>
            )}
          </>
        )}
      </div>

      {/* Right-Side Sheet Workbench for Full Article Mode */}
      <Sheet open={Boolean(drawerWorkbench)} onOpenChange={(v) => { if (!v) setDrawerWorkbench(null); }}>
        <SheetContent side="right" className="w-[min(95vw,680px)] p-4 sm:max-w-[680px]">
          {drawerWorkbench && (
            <div className="flex h-full flex-col gap-3 pt-4">
              {drawerWorkbench.mode === "code" ? (
                <div className="min-h-0 flex-1">
                  <PythonRunner
                    fill
                    title={drawerWorkbench.title}
                    initialCode={drawerWorkbench.code || ""}
                    stdin={drawerWorkbench.stdin || ""}
                    expectedOutput={drawerWorkbench.expectedOutput}
                    language={courseLanguage}
                  />
                </div>
              ) : (
                <div className="min-h-0 flex-1">
                  <MistakeDiffView
                    fill
                    mistakes={drawerWorkbench.mistakes || []}
                    selectedIdx={drawerWorkbench.selectedIdx || 0}
                    language={courseLanguage}
                  />
                </div>
              )}
            </div>
          )}
        </SheetContent>
      </Sheet>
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

/* ─── Figure strip above the stage ─── */
function FigureStrip({ figures, title }: { figures: Figure[]; title: string }) {
  const [open, setOpen] = useState<number | null>(null);
  const [imgError, setImgError] = useState<Set<number>>(new Set());

  const handleImageError = (index: number) => {
    setImgError(prev => new Set(prev).add(index));
  };

  return (
    <div className="shrink-0 rounded-xl border border-border bg-card/70 p-2">
      <div className="flex items-center gap-2 overflow-x-auto">
        <ImageIcon className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
        {figures.map((f, i) => {
          const hasError = imgError.has(i);
          const showPrompt = hasError && f.imagePrompt;
          return (
            <button key={i} onClick={() => setOpen(open === i ? null : i)} title={f.caption || f.alt || title}
              className={cn("h-12 shrink-0 overflow-hidden rounded-lg border transition-all", open === i ? "border-primary ring-2 ring-primary/30" : "border-border hover:border-primary/50", showPrompt ? "w-32 bg-amber-500/10 dark:bg-amber-950/20" : "w-16")}>
              {showPrompt ? (
                <div className="flex h-full items-center justify-center px-1 text-[9px] leading-tight text-amber-700 dark:text-amber-400">
                  Prompt
                </div>
              ) : (
                <img src={f.src} alt={f.alt || title} className="h-full w-full object-cover" loading="lazy" onError={() => handleImageError(i)} />
              )}
            </button>
          );
        })}
      </div>
      {open !== null && (
        <figure className="mt-2">
          {imgError.has(open) && figures[open].imagePrompt ? (
            <div className="rounded-lg border-2 border-dashed border-amber-300 bg-amber-500/10 p-4 dark:border-amber-700 dark:bg-amber-950/20">
              <div className="mb-2 flex items-center gap-2">
                <ImageIcon className="h-5 w-5 text-amber-600" />
                <span className="text-sm font-bold text-amber-900 dark:text-amber-400">Image Prompt (Chưa có ảnh)</span>
              </div>
              <p className="text-xs leading-relaxed text-amber-800 dark:text-amber-300">{figures[open].imagePrompt}</p>
              {figures[open].caption && <p className="mt-2 text-xs font-semibold text-amber-700 dark:text-amber-500">Caption: {figures[open].caption}</p>}
            </div>
          ) : (
            <>
              <img src={figures[open].src} alt={figures[open].alt || title} className="max-h-64 w-full rounded-lg object-contain" onError={() => handleImageError(open)} />
              {figures[open].caption && <figcaption className="mt-1 text-center text-xs font-semibold text-muted-foreground">{figures[open].caption}</figcaption>}
            </>
          )}
        </figure>
      )}
    </div>
  );
}

/* ─── Full-size figure display ─── */
function FigureDisplay({ figures, title }: { figures: Figure[]; title: string }) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [imgError, setImgError] = useState<Set<number>>(new Set());
  const activeFigure = figures[activeIndex];
  const hasError = imgError.has(activeIndex);
  const showPrompt = hasError && activeFigure.imagePrompt;

  return (
    <div className="flex h-full flex-col gap-2">
      {figures.length > 1 && (
        <div className="flex items-center gap-2 overflow-x-auto rounded-xl border border-border bg-card/70 p-2">
          <ImageIcon className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
          {figures.map((f, i) => (
            <button
              key={i}
              onClick={() => setActiveIndex(i)}
              title={f.caption || f.alt || title}
              className={cn("h-10 w-14 shrink-0 overflow-hidden rounded-lg border transition-all", activeIndex === i ? "border-primary ring-2 ring-primary/30" : "border-border hover:border-primary/50")}
            >
              <img src={f.src} alt={f.alt || title} className="h-full w-full object-cover" loading="lazy" />
            </button>
          ))}
        </div>
      )}
      <div className="flex min-h-0 flex-1 items-center justify-center overflow-hidden rounded-xl border border-border bg-card/70">
        {showPrompt ? (
          <div className="m-6 rounded-lg border-2 border-dashed border-amber-300 bg-amber-500/10 p-6 dark:border-amber-700 dark:bg-amber-950/20">
            <div className="mb-3 flex items-center gap-2">
              <ImageIcon className="h-6 w-6 text-amber-600" />
              <span className="text-base font-bold text-amber-900 dark:text-amber-400">Image Prompt (Chưa có ảnh)</span>
            </div>
            <p className="text-sm leading-relaxed text-amber-800 dark:text-amber-300">{activeFigure.imagePrompt}</p>
            {activeFigure.caption && <p className="mt-3 text-sm font-semibold text-amber-700 dark:text-amber-500">Caption: {activeFigure.caption}</p>}
          </div>
        ) : (
          <img
            src={activeFigure.src}
            alt={activeFigure.alt || title}
            className="h-full w-full object-contain"
            onError={() => setImgError(prev => new Set(prev).add(activeIndex))}
          />
        )}
      </div>
    </div>
  );
}

/* ─── Lesson sidebar sheet content ─── */
function LessonSheetContent({ course, flatLessons, lessonId, completedLessons, totalLessons, onOpen, onBack }: {
  course: any; flatLessons?: FlatLesson[]; lessonId?: string; completedLessons: number; totalLessons: number; onOpen: (id: string) => void; onBack: () => void;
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
                {l.locked ? <Lock className="h-3.5 w-3.5 shrink-0" /> : l.completed ? <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-500" /> : <span className="h-3.5 w-3.5 shrink-0 rounded-full border border-muted-foreground/30" />}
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
  block, id, onTryCode, lessonId, selectedMistakeIdx = 0, onSelectMistake, courseLanguage, articleMode = false, onOpenStage,
}: {
  block: StructuredBlock & { figures?: Figure[] };
  id: string;
  onTryCode: (code: string, label: string) => void;
  lessonId?: string;
  selectedMistakeIdx?: number;
  onSelectMistake?: (idx: number) => void;
  courseLanguage?: string;
  articleMode?: boolean;
  onOpenStage?: () => void;
}) {
  const navigate = useNavigate();
  const b = block as any;
  const cleanTitle = stripLeadingEmoji(block.title);
  const stageAction = articleMode && onOpenStage ? (
    <Button type="button" variant="outline" size="xs" onClick={onOpenStage} className="shrink-0 gap-1.5 text-xs">
      <PlayCircle className="size-3.5 text-primary" /> Mở sân khấu code
    </Button>
  ) : null;

  if (block.type === "visualization") {
    return <VisualizationCard kind={block.kind} title={cleanTitle} config={block.config} id={id} language={courseLanguage} onTryCode={onTryCode} />;
  }

  if (block.type === "code_runner" || block.type === "code_anatomy") return (
    <BlockWrapper id={id} icon={Code2} title={cleanTitle} tone="code" action={stageAction}>
      {block.contentMd && <MarkdownBlock content={block.contentMd} />}
      {!articleMode && <StageHint />}
      {block.expectedOutput && (
        <div className="mt-3"><IoPanel title="Output mong đợi" value={block.expectedOutput} /></div>
      )}
    </BlockWrapper>
  );

  if (block.type === "example") return (
    <BlockWrapper id={id} icon={Eye} title={cleanTitle} tone="example" action={stageAction}>
      {block.contentMd && <MarkdownBlock content={block.contentMd} />}
      {(block.stdin || block.expectedOutput) && (
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          {block.stdin && <IoPanel title="Input" value={block.stdin} />}
          {block.expectedOutput && <IoPanel title="Output" value={block.expectedOutput} />}
        </div>
      )}
    </BlockWrapper>
  );

  if (block.type === "common_mistakes") {
    const mistakes = block.mistakes || [];
    return (
      <BlockWrapper id={id} icon={Target} title={cleanTitle} tone="mistakes" action={stageAction}>
        {block.contentMd && <MarkdownBlock className="mb-4" content={block.contentMd} />}
        <div className="space-y-2.5">
          {mistakes.map((m, i) => {
            const isSelected = articleMode ? true : i === selectedMistakeIdx;
            return (
              <div
                key={i}
                className={cn(
                  "overflow-hidden rounded-xl border transition-colors",
                  isSelected
                    ? "border-rose-400/70 bg-rose-500/[0.04] ring-1 ring-rose-400/20 dark:border-rose-700/70"
                    : "border-border bg-card hover:border-rose-300/70",
                )}
              >
                <button
                  type="button"
                  onClick={() => onSelectMistake?.(i)}
                  className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className={cn("grid size-5 shrink-0 place-items-center rounded-full text-[10px] font-bold", isSelected ? "bg-rose-500 text-white" : "bg-muted text-muted-foreground")}>
                      {i + 1}
                    </span>
                    <span className="text-sm font-semibold text-foreground">{m.title}</span>
                  </div>
                  <ChevronDown className={cn("size-4 shrink-0 text-muted-foreground transition-transform", isSelected && "rotate-180 text-rose-600 dark:text-rose-400")} />
                </button>
                {isSelected && (
                  <div className="space-y-3 border-t border-rose-200/70 px-4 pb-4 pt-3 dark:border-rose-900/40">
                    {m.description && (
                      <MarkdownBlock
                        className="text-sm text-foreground/85"
                        content={cleanMistakeDescription(m.description, Boolean(m.wrongCode || m.correctCode))}
                      />
                    )}
                    {(m.wrongCode || m.correctCode) && (
                      <div className="grid gap-2.5">
                        {m.wrongCode && <CodePanel title="Sai" code={m.wrongCode} tone="bad" onTry={() => onTryCode(m.wrongCode!, `Code SAI — ${m.title}`)} tryLabel="Chạy thử lỗi" />}
                        {m.correctCode && <CodePanel title="Đúng" code={m.correctCode} tone="good" onTry={() => onTryCode(m.correctCode!, `Code ĐÚNG — ${m.title}`)} tryLabel="Chạy bản đúng" />}
                      </div>
                    )}
                  </div>
                )}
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
      (!block.keyPoints?.length ||
        !isSummaryProseDuplicate(block.contentMd!, block.keyPoints));
    return (
      <BlockWrapper id={id} icon={CheckCircle2} title={cleanTitle} tone="summary">
        {showSummaryProse && <MarkdownBlock className={block.keyPoints?.length ? "mb-4" : ""} content={block.contentMd!} />}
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
        {block.contentMd && <MarkdownBlock content={block.contentMd} />}
        <Button variant="default" size="sm" className="mt-4 gap-2" onClick={() => lessonId && navigate(`/lessons/${lessonId}/quiz`)}>
          <ClipboardList className="h-4 w-4" /> Làm bài kiểm tra
        </Button>
      </BlockWrapper>
    );
  }

  if (block.type === "mini_challenge") {
    const { prompt, answer } = splitMiniChallengeAnswer(block.contentMd || "");
    return (
      <BlockWrapper id={id} icon={ClipboardList} title={cleanTitle} tone="challenge" action={stageAction}>
        {prompt && <MarkdownBlock content={prompt} />}
        {!articleMode && <StageHint label="Làm thử trực tiếp ở khung thực hành bên phải." />}
        {answer && (
          <details className="mt-4 rounded-xl border border-amber-300/60 bg-amber-500/[0.07] p-3.5 dark:border-amber-800/60">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-sm font-semibold text-amber-900 dark:text-amber-200">
              <span className="inline-flex items-center gap-2">
                <Lightbulb className="size-4 text-amber-600 dark:text-amber-400" /> Xem gợi ý đáp án
              </span>
              <ChevronDown className="h-4 w-4 shrink-0" />
            </summary>
            <MarkdownBlock className="mt-3 border-t border-amber-300/50 pt-3 text-sm dark:border-amber-800/50" content={answer} />
          </details>
        )}
      </BlockWrapper>
    );
  }

  return (
    <BlockWrapper id={id} icon={block.type === "concept" ? Layers3 : BookOpen} title={cleanTitle} tone="concept" action={stageAction}>
      {block.contentMd && <MarkdownBlock content={block.contentMd} />}
      {b.codeSnippets?.length > 1 && (
        <div className="mt-4 space-y-2.5">
          {b.codeSnippets.slice(1).map((s: string, i: number) => (
            <CodePanel key={i} title={`Đoạn ${i + 2}`} code={s} tone="good" onTry={() => onTryCode(s, `${cleanTitle} — đoạn ${i + 2}`)} tryLabel="Mở ở sân khấu" />
          ))}
        </div>
      )}
    </BlockWrapper>
  );
}

function StageHint({ label = "Code minh họa đã mở sẵn ở khung bên phải — bấm Run để chạy." }: { label?: string }) {
  return (
    <p className="mt-4 inline-flex items-center gap-1.5 rounded-lg border border-border/70 bg-muted/50 px-3 py-1.5 text-xs font-medium text-muted-foreground">
      <PlayCircle className="h-3.5 w-3.5 shrink-0 text-primary" /> {label}
    </p>
  );
}

function BlockWrapper({
  id, icon: Icon, title, children, tone = "concept", action,
}: {
  id: string; icon: any; title: string; children: React.ReactNode;
  tone?: "concept" | "example" | "code" | "mistakes" | "summary" | "challenge";
  action?: React.ReactNode;
}) {
  const toneStyles: Record<string, { iconBg: string; heading: string }> = {
    concept:  { iconBg: "bg-primary/10 text-primary", heading: "text-foreground" },
    example:  { iconBg: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300", heading: "text-foreground" },
    code:     { iconBg: "bg-slate-500/15 text-slate-700 dark:text-slate-300", heading: "text-foreground" },
    mistakes: { iconBg: "bg-rose-500/15 text-rose-700 dark:text-rose-300", heading: "text-foreground" },
    summary:  { iconBg: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300", heading: "text-foreground" },
    challenge:{ iconBg: "bg-amber-500/15 text-amber-700 dark:text-amber-300", heading: "text-foreground" },
  };
  const s = toneStyles[tone];

  return (
    <section id={id} className="scroll-mt-32 rounded-xl border border-border bg-card p-5 shadow-sm sm:p-6">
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
function ExerciseTabs({ lesson, structuredLesson, onOpen, onTryCode }: { lesson: any; structuredLesson?: StructuredLesson | null; onOpen: (id: string) => void; onTryCode: (code: string, label: string, stdin?: string, expectedOutput?: string) => void }) {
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
  const level = exerciseLevels.find(l => l.key === active)!;

  return (
    <div>
      <div className="mb-3 flex w-fit rounded-lg bg-muted p-1">
        {exerciseLevels.map(l => (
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
        <div className="grid gap-3">{structuredExercises.map(ex => <StructuredExerciseCard key={ex.slug} exercise={ex} onTryCode={onTryCode} />)}</div>
      ) : activeAssignments.length > 0 ? (
        <div className="grid gap-3">
          {activeAssignments.map((a: any) => (
            <button key={a.id} onClick={() => onOpen(a.id)} className="flex items-center gap-3 rounded-xl border border-border bg-background p-4 text-left transition-colors hover:border-primary/50 hover:bg-muted/40">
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

function StructuredExerciseCard({ exercise, onTryCode }: { exercise: StructuredExercise; onTryCode: (code: string, label: string, stdin?: string, expectedOutput?: string) => void }) {
  const sample = exercise.sampleTests?.[0];
  return (
    <details className="rounded-xl border border-border bg-background/60 transition-colors open:bg-card">
      <summary className="cursor-pointer list-none p-4">
        <div className="flex items-start gap-3">
          <ClipboardList className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-bold text-foreground">{exercise.title}</h3>
              {exercise.estimatedMinutes ? <Badge variant="secondary" className="text-[11px]">{exercise.estimatedMinutes}p</Badge> : null}
            </div>
            {exercise.tags?.length ? (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {exercise.tags.slice(0, 5).map(t => (
                  <span key={t} className="rounded-md bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary">{t}</span>
                ))}
              </div>
            ) : null}
          </div>
          <ChevronDown className="mt-0.5 h-4 w-4 text-muted-foreground" />
        </div>
      </summary>
      <div className="mx-4 space-y-4 border-t border-border px-1 pb-4 pt-4">
        {exercise.statement && <MarkdownBlock content={exercise.statement} />}
        {sample && <div className="grid gap-3 md:grid-cols-2"><IoPanel title="Input mẫu" value={sample.input} /><IoPanel title="Output mẫu" value={sample.output} /></div>}
        {exercise.starterCode && (
          <Button variant="outline" size="sm" className="gap-1.5 text-xs" onClick={() => onTryCode(exercise.starterCode!, `Bài tập — ${exercise.title}`, sample?.input || "", sample?.output)}>
            <PlayCircle className="h-3.5 w-3.5" /> Mở ở sân khấu code
          </Button>
        )}
        {exercise.hints?.length ? (
          <details className="rounded-lg border border-amber-300/60 bg-amber-500/[0.07] p-3 dark:border-amber-800/60">
            <summary className="cursor-pointer text-sm font-semibold text-amber-800 dark:text-amber-300">Gợi ý</summary>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-amber-900 dark:text-amber-200">
              {exercise.hints.map((h, i) => <li key={i}><MarkdownInline content={h} /></li>)}
            </ul>
          </details>
        ) : null}
      </div>
    </details>
  );
}

/* ─── Completion ─── */
function CompletionCard({ isCompleted, hasScrolledToBottom, scrollProgress, saving, hasQuiz, quizPassed, onComplete, onTakeQuiz, nextLesson, onNext }: {
  isCompleted: boolean; hasScrolledToBottom: boolean; scrollProgress: number; saving: boolean; hasQuiz?: boolean; quizPassed?: boolean;
  onComplete: () => void; onTakeQuiz?: () => void; nextLesson: FlatLesson | null | undefined; onNext: (id: string) => void;
}) {
  if (isCompleted) return (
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
  if (hasQuiz && !quizPassed) return (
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
  const remaining = Math.max(0, Math.round(100 - scrollProgress));
  return (
    <div className="rounded-xl border border-dashed border-primary/35 bg-primary/[0.04] p-6 text-center">
      <h3 className="text-base font-bold text-foreground">Hoàn thành bài học</h3>
      <p className="mt-1 text-sm text-muted-foreground">{hasScrolledToBottom ? "Bạn đã đọc đến cuối bài." : `Còn khoảng ${remaining}% nội dung.`}</p>
      <Button variant="default" onClick={onComplete} disabled={!hasScrolledToBottom || saving} className="mt-4 gap-2">
        <CheckCircle2 className="h-4 w-4" />{saving ? "Đang lưu..." : "Đánh dấu đã hoàn thành"}
      </Button>
    </div>
  );
}

/* ─── Bottom lesson prev/next cards (no awkward blank half) ─── */
function LessonNavRow({ prevLesson, nextLesson, nextLocked, onOpen }: {
  prevLesson: FlatLesson | null; nextLesson: FlatLesson | null; nextLocked: boolean; onOpen: (id: string) => void;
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

function NavCard({ direction, lesson, onClick, locked, className }: { direction: "prev" | "next"; lesson: FlatLesson; onClick: () => void; locked?: boolean; className?: string }) {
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
function VisualizationCard({ kind, title, config, id, language, onTryCode }: { kind: string; title: string; config?: Record<string, any>; id?: string; language?: string; onTryCode?: (code: string, label: string) => void }) {
  const animatedScene = useMemo(() => resolveBlockVizScene(kind, { ...(config || {}), title: config?.title || title }, language), [kind, config, title, language]);
  const body = useMemo(() => (animatedScene ? null : buildVisualization(kind, config || {})), [animatedScene, kind, config]);

  if (animatedScene) {
    return (
      <section id={id} className="scroll-mt-32">
        <BlockStageVisualizer scene={animatedScene} layout="wide" onTryCode={onTryCode} />
      </section>
    );
  }

  return (
    <section id={id} className="scroll-mt-32 rounded-xl border border-border bg-card p-5 shadow-sm">
      <div className="mb-4 flex items-center gap-2"><Layers3 className="h-5 w-5 text-primary" /><h2 className="text-sm font-bold text-foreground">{title || "Minh họa"}</h2></div>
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
        <p className="text-sm text-muted-foreground">Minh họa <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs">{kind}</code> — xem code chạy ở khung thực hành.</p>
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
    const rows: VizBody["rows"] = [{
      label: "Sàng 2..n",
      cells: Array.from({ length: n - 1 }, (_, i) => ({ value: i + 2, tone: isPrime[i + 2] ? "on" as const : "off" as const })),
    }];
    if (kind !== "sieve") {
      let run = 0;
      rows.push({
        label: "Số nguyên tố ≤ i (cộng dồn)",
        cells: Array.from({ length: n - 1 }, (_, i) => { if (isPrime[i + 2]) run++; return { index: i + 2, value: run }; }),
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
        { label: "prefix[i] = prefix[i-1] + a[i]", cells: base.map((v, i) => { run += v; return { index: i, value: run, tone: "on" as const }; }) },
      ],
      legend: "Tổng đoạn [l..r] = prefix[r] − prefix[l−1] → chỉ 1 phép trừ.",
    };
  }
  return null;
}

/* ─── Smaller components ─── */
function IoPanel({ title, value }: { title: string; value: string }) {
  return (
    <div className="rounded-lg bg-slate-950 p-3">
      <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-400">{title}</p>
      <pre className="whitespace-pre-wrap break-words font-mono text-sm text-emerald-300">{value}</pre>
    </div>
  );
}

function CodePanel({ title, code, tone, onTry, tryLabel }: { title: string; code: string; tone: "bad" | "good"; onTry?: () => void; tryLabel?: string }) {
  return (
    <div className="rounded-lg bg-slate-950 p-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <p className={`text-[11px] font-bold uppercase tracking-wide ${tone === "bad" ? "text-rose-300" : "text-emerald-300"}`}>{title}</p>
        {onTry && (
          <button
            onClick={onTry}
            className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[10px] font-bold transition-colors ${tone === "bad" ? "bg-rose-500/20 text-rose-200 hover:bg-rose-500/30" : "bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500/30"}`}
          >
            <PlayCircle className="h-3 w-3" /> {tryLabel || "Chạy thử"}
          </button>
        )}
      </div>
      <pre className="whitespace-pre-wrap break-words font-mono text-sm leading-5 text-slate-200">{code}</pre>
    </div>
  );
}

function MarkdownBlock({ content, className = "" }: { content: string; className?: string }) {
  const parts = useMemo(() => splitMarkdownWithDetails(content), [content]);
  return (
    <div className={`lesson-content max-w-none ${className}`}>
      {parts.map((part, idx) =>
        part.kind === "md" ? (
          <ReactMarkdown key={idx} remarkPlugins={[remarkGfm, remarkMath]} rehypePlugins={[rehypeKatex]}>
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
              <ReactMarkdown remarkPlugins={[remarkGfm, remarkMath]} rehypePlugins={[rehypeKatex]}>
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
function scratchFor(language?: string) {
  return language === "cpp" || language === "c++" || language === "c" ? CPP_SCRATCH : PYTHON_SCRATCH;
}

function resolveStageCode(block: (StructuredBlock & { figures?: Figure[] }) | null, language?: string): StageCode {
  const b = block as any;
  const scratch = scratchFor(language);
  if (!b) return { code: scratch, stdin: "", label: "Sân khấu code", readOnly: false };

  const stg = b.stage;
  if (stg?.mode === "code" && stg.code) {
    return { code: stg.code, stdin: stg.stdin || "", expectedOutput: stg.expectedOutput, label: stg.label || b.title || "Chạy thử", readOnly: stg.editable === false, highlightLines: stg.highlightLines, revealAfterRun: stg.revealAfterRun };
  }
  if (stg?.mode === "predict" && stg.code) {
    return { code: stg.code, stdin: stg.stdin || "", label: stg.label || b.title || "Đoán trước", readOnly: false, revealAfterRun: stg.revealAfterRun ?? true };
  }
  if (stg?.mode === "compare") {
    const firstMistake = (b.mistakes || [])[0];
    if (firstMistake?.wrongCode) {
      return { code: firstMistake.wrongCode, stdin: "", label: stg.label || "So sánh SAI vs ĐÚNG", readOnly: false };
    }
  }
  if (b.type === "code_runner" && b.code) {
    return { code: b.code, stdin: b.stdin || "", expectedOutput: b.expectedOutput || undefined, label: b.title || "Chạy thử", readOnly: b.editable === false };
  }
  const fenced = firstCodeFence(b.contentMd, language);
  if (fenced) return { code: fenced, stdin: b.stdin || "", label: b.title || "Code trong bài", readOnly: false };
  if (Array.isArray(b.codeSnippets) && b.codeSnippets.length > 0) {
    return { code: String(b.codeSnippets[0]).trim(), stdin: b.stdin || "", label: b.title || "Code trong bài", readOnly: false };
  }
  if (b.type === "common_mistakes") {
    const fix = (b.mistakes || []).find((m: any) => m.correctCode)?.correctCode;
    if (fix) return { code: fix, stdin: "", label: "Bản viết đúng", readOnly: false };
  }
  if (b.type === "example" && (b.stdin || b.expectedOutput)) {
    return { code: scratch, stdin: b.stdin || "", expectedOutput: b.expectedOutput || undefined, label: b.title || "Thử lại ví dụ", readOnly: false };
  }
  return { code: scratch, stdin: "", label: b.title ? `Nháp — ${b.title}` : "Sân khấu code", readOnly: false };
}

function firstCodeFence(md?: string, language?: string): string | null {
  if (!md) return null;
  const isCpp = language === "cpp" || language === "c++" || language === "c";
  const pattern = isCpp ? /```(?:cpp|c\+\+|c)\b[^\n]*\n([\s\S]*?)```/i : /```(?:python|py)\b[^\n]*\n([\s\S]*?)```/i;
  const m = pattern.exec(md) ?? /```\s*\n([\s\S]*?)```/.exec(md);
  const code = m?.[1]?.trim();
  if (!code || /[├└│┌┐┘─]/.test(code)) return null;
  return code;
}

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
function structuredBlockId(b: { title?: string }, i: number) { return `block-${i}-${slugify(b.title || "section")}`; }
function slugify(t: string) { return t.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").replace(/--+/g, "-"); }
function parseToc(html: string): TocItem[] { const d = document.createElement("div"); d.innerHTML = html; return Array.from(d.querySelectorAll("h2,h3")).map(h => ({ level: (h.tagName === "H2" ? 2 : 3) as 2 | 3, text: h.textContent?.trim() || "", id: h.id || slugify(h.textContent?.trim() || "section") })); }
function parseContentSegments(html: string): { type: "html" | "python_run" | "challenge"; content: string; code?: string; expected?: string }[] {
  const s: any[] = []; const r = /<!--(PYTHON_RUN|CHALLENGE)\s*({[^}]*})?\s*-->([\s\S]*?)<!--\/\1-->/g; let li = 0, m: any;
  while ((m = r.exec(html)) !== null) {
    const b = html.slice(li, m.index).trim(); if (b) s.push({ type: "html", content: b });
    const cm = m[3].match(/<pre[^>]*><code[^>]*>([\s\S]*?)<\/code><\/pre>/i);
    const code = decodeHtml(cm ? cm[1] : m[3]).trim();
    if (m[1] === "CHALLENGE") { let e = ""; try { e = m[2] ? JSON.parse(m[2]).expected || "" : ""; } catch {} s.push({ type: "challenge", content: m[3], code, expected: e }); }
    else s.push({ type: "python_run", content: m[3], code });
    li = r.lastIndex;
  }
  const a = html.slice(li).trim(); if (a) s.push({ type: "html", content: a });
  return s.length ? s : [{ type: "html", content: html }];
}
function decodeHtml(v: string) { return v.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&").replace(/&quot;/g, '"'); }

/* ── MistakeDiffView: Monaco diff editor cho common_mistakes ── */
function MistakeDiffView({ mistakes, selectedIdx, language, wide = false, onToggleWide, fill = false }: { mistakes: Array<{ wrongCode?: string; correctCode?: string; title?: string }>; selectedIdx: number; language?: string; wide?: boolean; onToggleWide?: () => void; fill?: boolean }) {
  const { dark } = useDarkMode();
  const m = mistakes[selectedIdx] || mistakes[0] || {};
  const original = (m.wrongCode || "").trimEnd();
  const modified = (m.correctCode || "").trimEnd();
  const title = m.title || `Lỗi ${selectedIdx + 1}`;
  const diffLanguage = language === "python" || language === "py" ? "python" : "cpp";
  const origLines = original ? original.split("\n").length : 1;
  const modLines = modified ? modified.split("\n").length : 1;
  const estLines = wide ? Math.max(origLines, modLines) : origLines + modLines;
  const compactHeight = Math.min(420, Math.max(150, estLines * 24 + 36));

  return (
    <div className={cn("flex min-h-0 flex-col overflow-hidden rounded-xl border border-border bg-card shadow-sm", fill && "h-full")}>
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border bg-muted/40 px-4 py-2.5">
        <span className="truncate text-xs font-semibold text-foreground">
          So sánh <span className="text-rose-600 dark:text-rose-400">SAI</span> vs <span className="text-emerald-600 dark:text-emerald-400">ĐÚNG</span>
        </span>
        <div className="flex items-center gap-2">
          <span className="max-w-[200px] truncate text-[11px] font-medium text-muted-foreground">{title}</span>
          {onToggleWide && (
            <button
              type="button"
              data-stage-wide-btn
              onClick={onToggleWide}
              title={wide ? "Thu gọn khung so sánh" : "Mở rộng khung so sánh"}
              className="hidden items-center gap-1 rounded-md border border-border bg-card px-2 py-0.5 text-[11px] font-semibold text-muted-foreground transition-colors hover:bg-muted hover:text-foreground lg:inline-flex"
            >
              {wide ? <Minimize2 className="h-3 w-3" /> : <Maximize2 className="h-3 w-3" />}
              <span>{wide ? "Thu gọn" : "Mở rộng"}</span>
            </button>
          )}
        </div>
      </div>
      <div className={fill ? "min-h-0 flex-1" : "w-full shrink-0"} style={fill ? undefined : { height: compactHeight }}>
        <DiffEditor
          height={fill ? "100%" : compactHeight}
          keepCurrentOriginalModel
          keepCurrentModifiedModel
          onMount={editor => {
            const models = editor.getModel();
            editor.onDidDispose(() => queueMicrotask(() => {
              models?.original.dispose();
              models?.modified.dispose();
            }));
          }}
          original={original}
          modified={modified}
          language={diffLanguage}
          theme={dark ? "vs-dark" : "vs"}
          options={{
            readOnly: true,
            renderSideBySide: wide,
            automaticLayout: true,
            wordWrap: "on",
            minimap: { enabled: false },
            fontSize: 13,
            lineHeight: 22,
            padding: { top: 10, bottom: 10 },
            scrollBeyondLastLine: false,
            renderOverviewRuler: false,
            overviewRulerBorder: false,
            hideCursorInOverviewRuler: true,
            scrollbar: { vertical: "auto", horizontal: "auto", alwaysConsumeMouseWheel: false },
          }}
        />
      </div>
    </div>
  );
}
