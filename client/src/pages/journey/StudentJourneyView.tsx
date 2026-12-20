import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import confetti from "canvas-confetti";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Award,
  BookOpen,
  Bug,
  CalendarCheck,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Code2,
  Compass,
  Copy,
  Cpu,
  EyeOff,
  Flame,
  HeartCrack,
  LayoutGrid,
  ListX,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  Printer,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Skull,
  Sparkles,
  Swords,
  Target,
  ThumbsDown,
  ThumbsUp,
  TrendingDown,
  TrendingUp,
  Trophy,
  Zap,
} from "lucide-react";
import {
  fetchMyJourney,
  fetchStudentJourney,
  JOURNEY_PERIOD_OPTIONS,
  type JourneyPeriod,
  type StudentJourneyPayload,
} from "../../lib/journeyApi";
import {
  AnimatedCounter,
  CodingRhythmChart,
  MonthlyGrowthChart,
  SegmentedRatioBar,
  SixPillarRadarSvg,
  type RatioSegment,
} from "../../components/journey/JourneyVisuals";
import { MochiMascot } from "../../components/mascot/MochiMascot";
import { Button } from "../../components/ui/button";
import { Card, CardContent } from "../../components/ui/card";
import { Badge } from "../../components/ui/badge";
import { cn } from "../../lib/utils";

const CHAPTER_COUNT = 7;
const AUTO_PLAY_MS = 8500;

const CHAPTERS = [
  { id: "opening", label: "Khởi hành", bg: "from-[#071a33] via-[#0e2e56] to-[#081527]", accent: "text-sky-300" },
  { id: "khen", label: "Bảng vàng Khen", bg: "from-[#052920] via-[#0b4536] to-[#051d17]", accent: "text-emerald-300" },
  { id: "integrity", label: "Tự code · Copy · AI", bg: "from-[#2d0c16] via-[#4a1524] to-[#1f0810]", accent: "text-rose-300" },
  { id: "boss", label: "Boss & Thói quen xấu", bg: "from-[#261124] via-[#3f1c3b] to-[#1a0b19]", accent: "text-amber-300" },
  { id: "data", label: "Nhịp độ & Năng lực", bg: "from-[#0b1f38] via-[#123354] to-[#081829]", accent: "text-cyan-300" },
  { id: "fun", label: "Mochi · Gacha · Arena", bg: "from-[#240f3d] via-[#3a1960] to-[#180a29]", accent: "text-violet-300" },
  { id: "finale", label: "Tổng kết Khen & Chê", bg: "from-[#0d2238] via-[#18334e] to-[#271b40]", accent: "text-amber-200" },
] as const;

const INTEGRITY_CLEAN_BG = "from-[#052b22] via-[#0a4a3a] to-[#061f19]";

const SHORT_PERIODS: Record<JourneyPeriod, string> = {
  all: "Tất cả",
  year: "Năm nay",
  "90d": "90n",
  "30d": "30n",
};

const RARITY_STYLES: Record<string, { border: string; bg: string; badge: string; label: string }> = {
  mythic: { border: "border-rose-400/50", bg: "from-rose-500/20 via-amber-500/15 to-violet-500/20", badge: "bg-rose-500/25 text-rose-100 border-rose-300/40", label: "Mythic" },
  legendary: { border: "border-amber-400/50", bg: "from-amber-500/20 to-orange-500/15", badge: "bg-amber-500/25 text-amber-100 border-amber-300/40", label: "Legendary" },
  epic: { border: "border-violet-400/45", bg: "from-violet-500/20 to-indigo-500/15", badge: "bg-violet-500/25 text-violet-100 border-violet-300/40", label: "Epic" },
  rare: { border: "border-sky-400/40", bg: "from-sky-500/20 to-cyan-500/10", badge: "bg-sky-500/25 text-sky-100 border-sky-300/40", label: "Rare" },
  common: { border: "border-white/20", bg: "from-white/10 to-white/5", badge: "bg-white/15 text-slate-100 border-white/25", label: "Common" },
};

function TrophyGlyph({ name, className }: { name: string; className?: string }) {
  switch (name) {
    case "code": return <Code2 className={className} />;
    case "flame": return <Flame className={className} />;
    case "book": return <BookOpen className={className} />;
    case "trophy": return <Trophy className={className} />;
    case "calendar": return <CalendarCheck className={className} />;
    case "award": return <Award className={className} />;
    case "swords": return <Swords className={className} />;
    case "sparkles": return <Sparkles className={className} />;
    default: return <Zap className={className} />;
  }
}

function ReflectionGlyph({ name, className }: { name: string; className?: string }) {
  switch (name) {
    case "skull": return <Skull className={className} />;
    case "bug": return <Bug className={className} />;
    case "eye_off": return <EyeOff className={className} />;
    case "clock": return <Clock className={className} />;
    case "heart_crack": return <HeartCrack className={className} />;
    case "list_x": return <ListX className={className} />;
    case "shield_alert": return <ShieldAlert className={className} />;
    default: return <AlertTriangle className={className} />;
  }
}

function formatVnDate(isoOrDay: string): string {
  const [y, m, d] = isoOrDay.slice(0, 10).split("-");
  return y && m && d ? `${d}/${m}/${y}` : isoOrDay;
}

function buildVerdictSegments(v: StudentJourneyPayload["verdictBreakdown"]): RatioSegment[] {
  return [
    { key: "ac", label: "AC (Đúng)", value: v.ac, color: "#10b981" },
    { key: "wa", label: "WA (Sai KQ)", value: v.wa, color: "#f43f5e" },
    { key: "re", label: "RE (Lỗi chạy)", value: v.re, color: "#f97316" },
    { key: "tle", label: "TLE (Quá giờ)", value: v.tle, color: "#eab308" },
    { key: "ce", label: "CE (Biên dịch)", value: v.ce, color: "#a855f7" },
    { key: "mle", label: "MLE (Bộ nhớ)", value: v.mle, color: "#64748b" },
  ].filter((s) => s.value > 0);
}

function buildAttendanceSegments(h: StudentJourneyPayload["highlights"]): RatioSegment[] {
  return [
    { key: "present", label: "Đúng giờ", value: h.attendancePresent, color: "#10b981" },
    { key: "late", label: "Muộn", value: h.attendanceLate, color: "#f59e0b" },
    { key: "absent", label: "Vắng", value: h.attendanceAbsent, color: "#f43f5e" },
    { key: "excused", label: "Có phép", value: h.attendanceExcused, color: "#64748b" },
  ].filter((s) => s.value > 0);
}

function buildAuthorshipSegments(a: StudentJourneyPayload["authorshipSummary"]): RatioSegment[] {
  return [
    { key: "authentic", label: "Tự code sạch", value: a.authentic, color: "#10b981" },
    { key: "watch", label: "Cần theo dõi", value: a.watch, color: "#0ea5e9" },
    { key: "copy", label: "Nghi Copy code", value: a.suspectedCopy, color: "#f59e0b" },
    { key: "ai", label: "Nghi Code AI", value: a.suspectedAi, color: "#f43f5e" },
  ].filter((s) => s.value > 0);
}

function buildGachaSegments(g: StudentJourneyPayload["gachaSummary"]): RatioSegment[] {
  return [
    { key: "common", label: "Common", value: g.byRarity.common, color: "#94a3b8" },
    { key: "rare", label: "Rare", value: g.byRarity.rare, color: "#38bdf8" },
    { key: "epic", label: "Epic", value: g.byRarity.epic, color: "#a78bfa" },
    { key: "legendary", label: "Legendary", value: g.byRarity.legendary, color: "#fbbf24" },
    { key: "mythic", label: "Mythic", value: g.byRarity.mythic, color: "#fb7185" },
  ].filter((s) => s.value > 0);
}

const SPARKLES = [
  { top: "12%", left: "6%", delay: "0s" },
  { top: "20%", right: "8%", delay: "0.7s" },
  { top: "76%", left: "10%", delay: "1.3s" },
  { top: "68%", right: "6%", delay: "0.4s" },
  { top: "42%", left: "95%", delay: "1.9s" },
  { top: "48%", left: "3%", delay: "1.1s" },
];

export default function StudentJourneyView({
  studentId,
  viewingAsTeacher = false,
  onBackToCohort,
}: {
  studentId?: string;
  viewingAsTeacher?: boolean;
  onBackToCohort?: () => void;
}) {
  const reduceMotion = useReducedMotion();
  const [period, setPeriod] = useState<JourneyPeriod>("all");
  const [viewMode, setViewMode] = useState<"stage" | "scroll">("stage");
  const [chapter, setChapter] = useState(0);
  const [direction, setDirection] = useState(1);
  const [autoPlay, setAutoPlay] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const confettiRef = useRef(false);

  const journeyQ = useQuery<StudentJourneyPayload>({
    queryKey: ["journey-student", studentId || "me", period],
    queryFn: () => (studentId ? fetchStudentJourney(studentId, period) : fetchMyJourney(period)),
    staleTime: 60_000,
  });

  const data = journeyQ.data;

  const goChapter = useCallback((idx: number) => {
    setChapter((prev) => {
      const next = Math.max(0, Math.min(CHAPTER_COUNT - 1, idx));
      if (next !== prev) setDirection(next > prev ? 1 : -1);
      return next;
    });
  }, []);

  useEffect(() => {
    if (viewMode !== "stage") return;
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === "ArrowRight") goChapter(chapter + 1);
      else if (e.key === "ArrowLeft") goChapter(chapter - 1);
      else if (e.key === " ") {
        e.preventDefault();
        setAutoPlay((p) => !p);
      } else if (e.key === "Escape" && fullscreen) {
        setFullscreen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [viewMode, chapter, goChapter, fullscreen]);

  useEffect(() => {
    if (viewMode !== "stage" || !autoPlay) return;
    const t = window.setTimeout(() => {
      if (chapter >= CHAPTER_COUNT - 1) setAutoPlay(false);
      else {
        setDirection(1);
        setChapter((p) => Math.min(CHAPTER_COUNT - 1, p + 1));
      }
    }, AUTO_PLAY_MS);
    return () => window.clearTimeout(t);
  }, [viewMode, autoPlay, chapter]);

  useEffect(() => {
    if (chapter !== CHAPTER_COUNT - 1) {
      confettiRef.current = false;
      return;
    }
    if (viewMode === "stage" && data && !reduceMotion && !confettiRef.current) {
      confettiRef.current = true;
      confetti({
        particleCount: 85,
        spread: 85,
        origin: { y: 0.56 },
        colors: ["#fbbf24", "#34d399", "#38bdf8", "#fb7185", "#a78bfa"],
      });
    }
  }, [chapter, viewMode, data, reduceMotion]);

  const verdictSegs = useMemo(() => (data ? buildVerdictSegments(data.verdictBreakdown) : []), [data]);
  const attendanceSegs = useMemo(() => (data ? buildAttendanceSegments(data.highlights) : []), [data]);
  const authSegs = useMemo(() => (data ? buildAuthorshipSegments(data.authorshipSummary) : []), [data]);
  const gachaSegs = useMemo(() => (data ? buildGachaSegments(data.gachaSummary) : []), [data]);

  if (journeyQ.isLoading) {
    return (
      <div className="flex min-h-[calc(100dvh-3rem)] w-full items-center justify-center bg-slate-950 p-6">
        <div className="skeleton-shimmer h-[70vh] w-full max-w-6xl rounded-3xl bg-white/10" />
      </div>
    );
  }

  if (journeyQ.isError || !data) {
    return (
      <div className="flex min-h-[calc(100dvh-3rem)] w-full items-center justify-center bg-background p-6">
        <div className="flex max-w-md flex-col items-center gap-3 rounded-2xl border border-border bg-card p-10 text-center shadow-sm">
          <Compass className="size-8 text-muted-foreground" />
          <p className="text-sm font-semibold text-foreground">Chưa thể tải hành trình học tập</p>
          <div className="flex gap-2">
            {onBackToCohort && (
              <Button size="sm" variant="outline" onClick={onBackToCohort}>Quay lại tổng quan</Button>
            )}
            <Button size="sm" onClick={() => void journeyQ.refetch()}>Thử lại</Button>
          </div>
        </div>
      </div>
    );
  }

  const displayName = data.profile.nickname || data.profile.fullName;
  const flaggedCount = data.authorshipSummary.suspectedCopy + data.authorshipSummary.suspectedAi;
  const isCleanIntegrity = flaggedCount === 0 && data.authorshipSummary.authenticityScore >= 80;
  const meta = CHAPTERS[chapter] ?? CHAPTERS[0];
  const bgClass = chapter === 2 && isCleanIntegrity ? INTEGRITY_CLEAN_BG : meta.bg;

  /* ─── Scrollable Full-Width Overview Mode ─── */
  if (viewMode === "scroll") {
    return (
      <div className="min-h-[calc(100dvh-3rem)] w-full bg-background px-4 py-4 pb-12 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-[1400px] space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-border bg-card p-3 shadow-sm">
            <div className="flex items-center gap-2">
              {viewingAsTeacher && onBackToCohort && (
                <Button size="sm" variant="outline" onClick={onBackToCohort} className="gap-1.5">
                  <ArrowLeft className="size-3.5" /> Tổng quan lớp
                </Button>
              )}
              <Button size="sm" onClick={() => { setChapter(0); setViewMode("stage"); }} className="gap-1.5">
                <Sparkles className="size-3.5" /> Trình chiếu Full màn hình
              </Button>
              <Button size="sm" variant="outline" onClick={() => window.print()} className="gap-1.5">
                <Printer className="size-3.5" /> Lưu PDF
              </Button>
            </div>
            <div className="flex items-center rounded-lg border border-border bg-muted/40 p-0.5">
              {JOURNEY_PERIOD_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => { setPeriod(opt.id); setChapter(0); }}
                  className={cn(
                    "whitespace-nowrap rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors",
                    period === opt.id ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <FullScrollOverview
            data={data}
            displayName={displayName}
            verdictSegs={verdictSegs}
            attendanceSegs={attendanceSegs}
            authSegs={authSegs}
            gachaSegs={gachaSegs}
          />
        </div>
      </div>
    );
  }

  /* ─── True Edge-to-Edge Full-Viewport 7-Chapter Stage ─── */
  return (
    <div
      className={cn(
        "relative flex w-full flex-col justify-between overflow-x-hidden bg-gradient-to-br text-white transition-colors duration-500",
        fullscreen ? "fixed inset-0 z-[70] h-dvh overflow-y-auto" : "min-h-[calc(100dvh-3rem)]",
        bgClass,
      )}
    >
      {/* Subtle ambient stars */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
        {SPARKLES.map((pos, idx) => (
          <span
            key={idx}
            style={{ top: pos.top, left: pos.left, right: pos.right, animationDelay: pos.delay }}
            className={cn("absolute size-1.5 rounded-full bg-white/45", !reduceMotion && "winter-bulb")}
          />
        ))}
      </div>

      {/* ─── Top Glass Chrome Strip ─── */}
      <header
        className={cn(
          "relative z-20 flex shrink-0 flex-col gap-2 border-b border-white/10 bg-black/20 px-4 pb-2.5 backdrop-blur-sm sm:px-6 lg:px-8",
          fullscreen ? "pt-2.5" : "pt-4",
        )}
      >
        <div className="grid grid-cols-7 gap-1.5">
          {CHAPTERS.map((c, idx) => (
            <button
              key={c.id}
              type="button"
              title={`${idx + 1}. ${c.label}`}
              aria-label={`Chương ${idx + 1}: ${c.label}`}
              onClick={() => goChapter(idx)}
              className="group h-1.5 overflow-hidden rounded-full bg-white/20 transition-colors hover:bg-white/35"
            >
              {idx < chapter && <div className="h-full w-full rounded-full bg-white" />}
              {idx === chapter && !autoPlay && <div className="h-full w-full rounded-full bg-white" />}
              {idx === chapter && autoPlay && (
                <motion.div
                  key={`prog-${chapter}-${period}`}
                  initial={{ width: "0%" }}
                  animate={{ width: "100%" }}
                  transition={{ duration: AUTO_PLAY_MS / 1000, ease: "linear" }}
                  className="h-full rounded-full bg-white"
                />
              )}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            {viewingAsTeacher && onBackToCohort && (
              <button
                type="button"
                onClick={onBackToCohort}
                className="inline-flex h-7 items-center gap-1 rounded-full border border-white/25 bg-white/10 px-2.5 text-[11px] font-semibold text-white transition-colors hover:bg-white/20"
              >
                <ArrowLeft className="size-3" />
                Tổng quan lớp · {data.profile.fullName}
              </button>
            )}
            <span className={cn("text-xs font-bold uppercase tracking-widest", chapter === 2 && isCleanIntegrity ? "text-emerald-300" : meta.accent)}>
              Chương {chapter + 1}/{CHAPTER_COUNT} · {meta.label}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <div className="flex items-center rounded-full border border-white/15 bg-black/25 p-0.5">
              {JOURNEY_PERIOD_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => { setPeriod(opt.id); setChapter(0); setAutoPlay(false); }}
                  className={cn(
                    "whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium transition-colors",
                    period === opt.id ? "bg-white text-slate-950" : "text-white/75 hover:text-white",
                  )}
                >
                  {SHORT_PERIODS[opt.id]}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setAutoPlay((v) => !v)}
              className="inline-flex h-7 items-center gap-1 rounded-full border border-white/20 bg-white/10 px-2.5 text-[11px] font-semibold text-white transition-colors hover:bg-white/20"
            >
              {autoPlay ? <Pause className="size-3" /> : <Play className="size-3" />}
              <span className="hidden sm:inline">{autoPlay ? "Tạm dừng" : "Tự chạy"}</span>
            </button>
            <button
              type="button"
              onClick={() => { setAutoPlay(false); setViewMode("scroll"); }}
              className="inline-flex h-7 items-center gap-1 rounded-full border border-white/20 bg-white/10 px-2.5 text-[11px] font-semibold text-white transition-colors hover:bg-white/20"
            >
              <LayoutGrid className="size-3" />
              <span className="hidden sm:inline">Toàn cảnh cuộn</span>
            </button>
            <button
              type="button"
              aria-label={fullscreen ? "Thoát toàn màn hình" : "Toàn màn hình"}
              title={fullscreen ? "Thoát toàn màn hình (Esc)" : "Mở toàn màn hình"}
              onClick={() => setFullscreen((v) => !v)}
              className="inline-flex size-7 items-center justify-center rounded-full border border-white/20 bg-white/10 text-white transition-colors hover:bg-white/20"
            >
              {fullscreen ? <Minimize2 className="size-3.5" /> : <Maximize2 className="size-3.5" />}
            </button>
          </div>
        </div>
      </header>

      {/* ─── Full-Width Content Spread ─── */}
      <main className="relative z-10 flex flex-1 items-center px-4 py-5 sm:px-6 lg:px-10">
        <div className="mx-auto w-full max-w-[1440px]">
          <AnimatePresence mode="wait" custom={direction}>
            <motion.div
              key={`${period}-${chapter}`}
              custom={direction}
              initial={reduceMotion ? { opacity: 0 } : { opacity: 0, x: direction * 28 }}
              animate={{ opacity: 1, x: 0 }}
              exit={reduceMotion ? { opacity: 0 } : { opacity: 0, x: direction * -28 }}
              transition={{ duration: reduceMotion ? 0.12 : 0.3, ease: [0.22, 1, 0.36, 1] }}
            >
              {chapter === 0 && <StageOpening data={data} displayName={displayName} />}
              {chapter === 1 && <StageKhenTrophies data={data} />}
              {chapter === 2 && <StageIntegrityCopyAi data={data} authSegs={authSegs} />}
              {chapter === 3 && <StageBossAndHabits data={data} verdictSegs={verdictSegs} attendanceSegs={attendanceSegs} />}
              {chapter === 4 && <StageDataAndSkills data={data} displayName={displayName} />}
              {chapter === 5 && <StageFunQuests data={data} gachaSegs={gachaSegs} />}
              {chapter === 6 && (
                <StageFinaleKhenChe
                  data={data}
                  displayName={displayName}
                  onRestart={() => goChapter(0)}
                  onOpenScroll={() => { setAutoPlay(false); setViewMode("scroll"); }}
                />
              )}
            </motion.div>
          </AnimatePresence>
        </div>
      </main>

      {/* ─── Bottom Chapter Navigation Strip ─── */}
      <footer className="relative z-20 flex shrink-0 items-center justify-between gap-2 border-t border-white/10 bg-black/25 px-4 py-3 backdrop-blur-sm sm:px-6 lg:px-8">
        <Button
          size="sm"
          variant="ghost"
          disabled={chapter === 0}
          onClick={() => goChapter(chapter - 1)}
          className="gap-1.5 text-white hover:bg-white/15 hover:text-white disabled:opacity-35"
        >
          <ChevronLeft className="size-4" />
          Chương trước
        </Button>

        <div className="hidden items-center gap-1.5 md:flex">
          {CHAPTERS.map((c, idx) => (
            <button
              key={c.id}
              type="button"
              onClick={() => goChapter(idx)}
              className={cn(
                "rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors",
                idx === chapter ? "bg-white/20 font-bold text-white" : "text-white/55 hover:bg-white/10 hover:text-white/90",
              )}
            >
              {idx + 1}. {c.label}
            </button>
          ))}
        </div>

        {chapter < CHAPTER_COUNT - 1 ? (
          <Button
            size="sm"
            onClick={() => goChapter(chapter + 1)}
            className="gap-1.5 bg-white text-slate-950 hover:bg-white/90"
          >
            {chapter === CHAPTER_COUNT - 2 ? "Xem Tổng kết" : "Chương tiếp"}
            <ChevronRight className="size-4" />
          </Button>
        ) : (
          <Button
            size="sm"
            onClick={() => { setAutoPlay(false); setViewMode("scroll"); }}
            className="gap-1.5 bg-amber-400 text-slate-950 hover:bg-amber-300"
          >
            Toàn cảnh cuộn
            <ArrowRight className="size-4" />
          </Button>
        )}
      </footer>
    </div>
  );
}

/* ─── CHAPTER 1: Widescreen Opening Hero ─── */
function StageOpening({ data, displayName }: { data: StudentJourneyPayload; displayName: string }) {
  const { profile, highlights, persona } = data;
  return (
    <div className="grid items-center gap-8 lg:grid-cols-12">
      <div className="space-y-6 lg:col-span-7">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-sky-300/35 bg-sky-400/15 px-3.5 py-1 text-xs font-bold text-sky-200">
            <Sparkles className="size-3.5" /> Hành trình CodeClass · {formatVnDate(profile.joinedAt)}
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-300/35 bg-amber-400/15 px-3 py-1 text-xs font-bold text-amber-200">
            {persona.title}
          </span>
        </div>

        <div className="space-y-2">
          <h1 className="text-4xl font-black leading-[1.08] tracking-tight sm:text-5xl xl:text-6xl">
            Xin chào, <span className="text-amber-300">{displayName}</span>!
          </h1>
          <p className="text-2xl font-bold text-sky-200 sm:text-3xl">
            <AnimatedCounter value={profile.daysOnPlatform} /> ngày cùng CodeClass
          </p>
          <p className="max-w-2xl pt-1 text-sm leading-relaxed text-sky-100/85 sm:text-base">
            {persona.tagline} Hành trình này nhìn thẳng vào tất cả số liệu thật: từ chiến tích AC, huy hiệu hiếm cho tới{" "}
            <strong className="text-rose-300">cảnh báo Copy code, Code AI, rời tab và trận Boss</strong>.
          </p>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <GlassTile label="Ngày hoạt động" value={<AnimatedCounter value={highlights.activeDays} />} sub="ngày có học" accent="text-white" />
          <GlassTile label="Giờ tập trung" value={<AnimatedCounter value={highlights.totalActiveHours} decimals={1} suffix="h" />} sub={`${highlights.totalActiveMinutes.toLocaleString("vi-VN")} phút`} accent="text-sky-300" />
          <GlassTile label="Tổng XP & Cấp" value={<AnimatedCounter value={profile.xp} />} sub={`Cấp độ ${profile.level}`} accent="text-amber-300" />
          <GlassTile label="Giờ sung sức" value={persona.peakHour !== null ? `${String(persona.peakHour).padStart(2, "0")}:00` : "—"} sub={persona.peakHourLabel} accent="text-emerald-300" />
        </div>
      </div>

      <div className="flex flex-col items-center justify-center gap-4 lg:col-span-5">
        <div className="relative flex size-60 items-center justify-center rounded-full border border-white/20 bg-white/10 shadow-2xl sm:size-72">
          <MochiMascot skin={profile.selectedMascot} expr="wave" inline animated size={146} />
        </div>
        <div className="rounded-2xl border border-white/15 bg-black/30 px-5 py-3 text-center">
          <p className="text-[11px] font-bold uppercase tracking-wider text-sky-300">{profile.rankTitle}</p>
          <p className="mt-0.5 text-lg font-extrabold text-white">
            {profile.classRank ? `Hạng #${profile.classRank}/${profile.totalClassStudents} · Top ${Math.max(1, 100 - (profile.classPercentile ?? 50))}%` : `Điểm cân bằng: ${data.balancedScore}/100`}
          </p>
        </div>
      </div>
    </div>
  );
}

/* ─── CHAPTER 2: Khen — Code, Learning & Trophy Grid ─── */
function StageKhenTrophies({ data }: { data: StudentJourneyPayload }) {
  const { highlights, profile, goodAchievements } = data;
  return (
    <div className="grid items-start gap-6 lg:grid-cols-12">
      <div className="space-y-5 lg:col-span-5">
        <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-300/35 bg-emerald-400/15 px-3 py-1 text-xs font-bold uppercase tracking-wider text-emerald-200">
          <ThumbsUp className="size-3.5" /> Phần Khen · Thành tựu nổi bật
        </div>
        <div>
          <p className="text-6xl font-black leading-none tracking-tight text-emerald-300 sm:text-7xl">
            <AnimatedCounter value={highlights.problemsSolved} />
          </p>
          <p className="mt-1 text-xl font-extrabold text-white">bài AC đã chinh phục</p>
          <p className="mt-1.5 text-sm text-emerald-100/80">
            Viết tổng cộng <strong className="text-white">{highlights.totalLinesOfCode.toLocaleString("vi-VN")}</strong> dòng code ·{" "}
            <strong className="text-white">{highlights.acRate}%</strong> lượt nộp đúng ·{" "}
            <strong className="text-white">{highlights.firstTryAcCount}</strong> bài AC ngay lần đầu!
          </p>
        </div>

        <div className="rounded-2xl border border-white/15 bg-black/25 p-4 space-y-2.5">
          <p className="text-xs font-bold uppercase tracking-wider text-emerald-200">Ngôn ngữ đồng hành</p>
          <SegmentedRatioBar
            darkSurface
            segments={[
              { key: "cpp", label: "C++", value: highlights.cppSubmissions, color: "#38bdf8" },
              { key: "py", label: "Python", value: highlights.pythonSubmissions, color: "#fbbf24" },
            ].filter((s) => s.value > 0)}
            emptyLabel="Chưa nộp bài code nào trong giai đoạn này."
          />
        </div>

        <div className="grid grid-cols-3 gap-2.5">
          <GlassTile label="Bài học" value={<AnimatedCounter value={highlights.lessonsCompleted} />} sub={`${highlights.challengePassed} thử thách`} accent="text-white" />
          <GlassTile label="Quiz đạt" value={`${highlights.quizzesPassed}/${highlights.quizzesTaken}`} sub={`${highlights.perfectQuizCount} điểm 10`} accent="text-emerald-300" />
          <GlassTile label="Thi tốt nhất" value={highlights.bestExamPct !== null ? `${highlights.bestExamPct}%` : "—"} sub={`${highlights.examsTaken} kỳ thi`} accent="text-amber-300" />
        </div>
      </div>

      <div className="space-y-4 lg:col-span-7">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-extrabold text-white sm:text-2xl">Bảng vàng danh dự ({goodAchievements.length})</h2>
          <MochiMascot skin={profile.selectedMascot} expr="excited" inline animated size={64} />
        </div>

        {goodAchievements.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-white/25 bg-black/20 p-10 text-center">
            <Trophy className="mx-auto mb-2 size-9 text-amber-300/80" />
            <p className="text-base font-bold text-white">Chiếc cúp đầu tiên đang chờ bạn!</p>
            <p className="mt-1 text-xs text-white/75">Hoàn thành bài học, giải AC đầu tiên hoặc giữ chuỗi 3 ngày nhé.</p>
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {goodAchievements.slice(0, 6).map((t, idx) => {
              const rs = RARITY_STYLES[t.rarity] || RARITY_STYLES.rare;
              return (
                <motion.div
                  key={t.id}
                  initial={{ opacity: 0, y: 14 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: idx * 0.05, duration: 0.28 }}
                  className={cn("rounded-2xl border bg-gradient-to-br p-4 shadow-lg", rs.border, rs.bg)}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="grid size-9 place-items-center rounded-xl bg-white/15 text-amber-200">
                      <TrophyGlyph name={t.icon} className="size-4.5" />
                    </span>
                    <span className={cn("rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase", rs.badge)}>
                      {rs.label}
                    </span>
                  </div>
                  <p className="mt-2.5 text-sm font-bold text-white">{t.title}</p>
                  <p className="text-lg font-black text-amber-200">{t.metricLabel}</p>
                  <p className="mt-1 text-xs leading-relaxed text-white/80">{t.detail}</p>
                </motion.div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

/* ─── CHAPTER 3: DEDICATED COPY CODE & CODE AI INTEGRITY ─── */
function StageIntegrityCopyAi({
  data,
  authSegs,
}: {
  data: StudentJourneyPayload;
  authSegs: RatioSegment[];
}) {
  const { authorshipSummary, profile, highlights } = data;
  const flaggedItems = authorshipSummary.flaggedItems ?? [];
  const totalFlagged = authorshipSummary.suspectedCopy + authorshipSummary.suspectedAi;
  const isClean = totalFlagged === 0 && authorshipSummary.authenticityScore >= 80;

  return (
    <div className="grid items-start gap-6 lg:grid-cols-12">
      {/* Left: Big Verdict & Breakdown */}
      <div className="space-y-5 lg:col-span-6">
        <div
          className={cn(
            "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold uppercase tracking-wider",
            isClean
              ? "border-emerald-300/40 bg-emerald-400/15 text-emerald-200"
              : "border-rose-300/45 bg-rose-500/20 text-rose-100",
          )}
        >
          {isClean ? <ShieldCheck className="size-3.5" /> : <ShieldAlert className="size-3.5" />}
          Kiểm định thực lực · Tự code vs Copy / Code AI
        </div>

        <div>
          <p className={cn("text-6xl font-black leading-none tracking-tight sm:text-7xl", isClean ? "text-emerald-300" : "text-rose-300")}>
            <AnimatedCounter value={authorshipSummary.authenticityScore} />
            <span className="text-3xl font-bold text-white/60">/100</span>
          </p>
          <p className="mt-1.5 text-xl font-extrabold text-white">
            {isClean
              ? "Code sạch & rất đáng tự hào!"
              : `Phát hiện ${totalFlagged} bài nghi vấn Copy code / Code AI`}
          </p>
          <p className="mt-1 text-sm text-white/80">
            {authorshipSummary.total > 0
              ? `Dựa trên ${authorshipSummary.total} bài đã phân tích vân tay code, tốc độ gõ & độ giống nhau với lớp.`
              : "Chưa có bài nộp nào được phân tích dấu vết tự lập trong giai đoạn này."}
          </p>
        </div>

        <div className="rounded-2xl border border-white/15 bg-black/30 p-4 space-y-3">
          <p className="text-xs font-bold uppercase tracking-wider text-white/80">Tỉ lệ nguồn gốc code</p>
          <SegmentedRatioBar darkSurface segments={authSegs} emptyLabel="Chưa có dữ liệu kiểm tra Copy/AI." />
        </div>

        <div className="grid grid-cols-3 gap-2.5">
          <GlassTile
            label="Tự code sạch"
            value={authorshipSummary.authentic}
            sub={authorshipSummary.total > 0 ? `${Math.round((authorshipSummary.authentic / authorshipSummary.total) * 100)}% tổng bài` : "chưa có dữ liệu"}
            accent="text-emerald-300"
          />
          <GlassTile label="Nghi Copy code" value={authorshipSummary.suspectedCopy} sub="giống bài bạn" accent={authorshipSummary.suspectedCopy > 0 ? "text-amber-300" : "text-white"} />
          <GlassTile label="Nghi Code AI" value={authorshipSummary.suspectedAi} sub="dán / burst AI" accent={authorshipSummary.suspectedAi > 0 ? "text-rose-300" : "text-white"} />
        </div>

        <div
          className={cn(
            "rounded-2xl border px-4 py-3 text-sm leading-relaxed",
            isClean
              ? "border-emerald-400/35 bg-emerald-500/12 text-emerald-50"
              : "border-rose-400/40 bg-rose-500/15 text-rose-50",
          )}
        >
          {isClean ? (
            <><strong>Lời khen:</strong> Em giữ phong độ tự code rất vững vàng! Kiến thức thật sự là thứ không bao giờ mất đi khi vào phòng thi.</>
          ) : (
            <><strong>Nhắc nhở thẳng thắn:</strong> Đi thi thật không có bạn bên cạnh, cũng không có AI code hộ. Hãy tự gõ lại những bài bị gắn cờ bên cạnh để biến kiến thức thành của mình nhé!</>
          )}
        </div>
      </div>

      {/* Right: Mochi Reaction + Concrete Flagged Submissions */}
      <div className="space-y-4 lg:col-span-6">
        <div className="flex items-center gap-4 rounded-2xl border border-white/15 bg-black/25 p-4">
          <div className="flex size-20 shrink-0 items-center justify-center rounded-2xl bg-white/10">
            <MochiMascot skin={profile.selectedMascot} expr={isClean ? "love" : "surprised"} inline animated size={68} />
          </div>
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-amber-300">Góc nhìn của Mochi</p>
            <p className="mt-0.5 text-sm font-semibold leading-snug text-white">
              {isClean
                ? "Đỉnh quá! Từng dòng code đều mang dấu ấn của riêng em!"
                : "Suỵt! Mochi phát hiện vài bài hơi lạ... mình cùng tự code lại cho chắc nhé!"}
            </p>
          </div>
        </div>

        {flaggedItems.length > 0 ? (
          <div className="space-y-2.5">
            <p className="text-xs font-bold uppercase tracking-wider text-rose-200">
              {flaggedItems.length < totalFlagged
                ? `Các bài nộp bị gắn cờ (${flaggedItems.length}/${totalFlagged})`
                : `Các bài nộp bị gắn cờ (${flaggedItems.length})`}
            </p>
            {flaggedItems.map((item, idx) => {
              const isAi = item.verdict === "suspected_ai";
              return (
                <div
                  key={idx}
                  className={cn(
                    "rounded-2xl border p-3.5",
                    isAi ? "border-rose-400/45 bg-rose-950/55" : "border-amber-400/40 bg-amber-950/40",
                  )}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="truncate text-sm font-bold text-white">{item.problemTitle}</p>
                    <span
                      className={cn(
                        "inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase",
                        isAi ? "bg-rose-500/30 text-rose-100" : "bg-amber-500/30 text-amber-100",
                      )}
                    >
                      {isAi ? <Cpu className="size-3" /> : <Copy className="size-3" />}
                      {isAi ? "Nghi Code AI" : "Nghi Copy"}
                      {item.peerSimilarity !== null && !isAi ? ` · ${item.peerSimilarity}% giống` : ""}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-white/80">{item.reason}</p>
                  <div className="mt-1.5 flex items-center justify-between text-[11px] text-white/60">
                    <span>Điểm nghi vấn: <strong className="text-white">{item.suspicionScore}/100</strong></span>
                    <span>{formatVnDate(item.submittedAt)}</span>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="rounded-3xl border border-emerald-400/35 bg-gradient-to-br from-emerald-500/20 to-cyan-500/10 p-6 text-center space-y-3">
            <ShieldCheck className="mx-auto size-12 text-emerald-300" />
            <h3 className="text-xl font-extrabold text-white">Chứng nhận Code Sạch</h3>
            <p className="mx-auto max-w-sm text-xs leading-relaxed text-emerald-100/85">
              Không phát hiện bài nào có dấu hiệu sao chép hay nhờ AI code hộ. Em có {highlights.firstTryAcCount} bài AC ngay lần đầu và {highlights.codeLabSnippets} bản nháp Code Lab!
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

/* ─── CHAPTER 4: Boss Problem, Verdict Errors & 4 Honest Habit Audits ─── */
function StageBossAndHabits({
  data,
  verdictSegs,
  attendanceSegs,
}: {
  data: StudentJourneyPayload;
  verdictSegs: RatioSegment[];
  attendanceSegs: RatioSegment[];
}) {
  const { bossProblem, highlights, verdictBreakdown, examViolationTypes, honestReflections } = data;
  const errTip = honestReflections.find((r) => r.id === "top_error")?.advice;
  const weaknessRef = honestReflections.find((r) => r.id === "weakness");

  return (
    <div className="grid items-start gap-6 lg:grid-cols-12">
      {/* Left: Raid Boss + Submission Verdicts */}
      <div className="space-y-4 lg:col-span-6">
        <div className="inline-flex items-center gap-1.5 rounded-full border border-rose-300/40 bg-rose-500/20 px-3 py-1 text-xs font-bold uppercase tracking-wider text-rose-200">
          <ThumbsDown className="size-3.5" /> Phần Chê thẳng · Cú vấp & Lỗi thường gặp
        </div>

        {bossProblem ? (
          <div className="rounded-3xl border border-rose-400/45 bg-gradient-to-br from-rose-950/75 to-amber-950/45 p-5 shadow-xl">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-500/30 px-2.5 py-0.5 text-[10px] font-bold uppercase text-rose-100">
                <Skull className="size-3.5" /> Raid Boss · {bossProblem.difficulty}
              </span>
              <span className={cn("rounded-full px-2.5 py-0.5 text-[11px] font-bold", bossProblem.solved ? "bg-emerald-500/25 text-emerald-200" : "bg-rose-500/30 text-rose-100")}>
                {bossProblem.solved ? "Đã hạ gục!" : "Chờ phục thù"}
              </span>
            </div>
            <h2 className="mt-3 text-xl font-black text-white sm:text-2xl">{bossProblem.title}</h2>
            <p className="mt-1 text-3xl font-black tabular-nums text-rose-300">
              {bossProblem.failedAttempts} lần trượt <span className="text-base font-bold text-white/70">/ {bossProblem.attempts} lần nộp</span>
            </p>
          </div>
        ) : (
          <div className="rounded-3xl border border-white/15 bg-black/25 p-5">
            <p className="text-base font-bold text-white">Chưa gặp trận Boss khó nào</p>
            <p className="mt-1 text-xs text-white/70">Thử sức thêm các bài Medium/Hard để rèn bản lĩnh debug nhé!</p>
          </div>
        )}

        <div className="rounded-2xl border border-white/15 bg-black/30 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <p className="text-xs font-bold uppercase tracking-wider text-amber-200">Tỉ lệ kết quả nộp bài</p>
            <span className="text-xs text-white/70">{verdictBreakdown.total} lượt nộp</span>
          </div>
          <SegmentedRatioBar darkSurface segments={verdictSegs} />
          {errTip && <p className="text-xs text-amber-200/95">→ {errTip}</p>}
        </div>
      </div>

      {/* Right: 4 Honest Habit Audit Cards */}
      <div className="grid gap-3 sm:grid-cols-2 lg:col-span-6">
        <div className="rounded-2xl border border-white/15 bg-black/25 p-4 space-y-2">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-rose-200">
            <EyeOff className="size-4" /> Tập trung & Phòng thi
          </div>
          <p className="text-2xl font-black tabular-nums text-white">
            {highlights.avgTabOutsPerSession} <span className="text-xs font-medium text-white/70">lần rời tab/buổi</span>
          </p>
          <p className="text-xs text-white/80">
            Tổng {highlights.totalTabOuts} rời tab · <strong className={highlights.examViolationsCount > 0 ? "text-rose-300" : "text-emerald-300"}>{highlights.examViolationsCount}</strong> cảnh báo thi
          </p>
          {examViolationTypes && examViolationTypes.length > 0 && (
            <div className="flex flex-wrap gap-1 pt-1">
              {examViolationTypes.map((v) => (
                <span key={v.type} className="rounded-full bg-rose-500/20 px-2 py-0.5 text-[10px] text-rose-100">
                  {v.type}: {v.count}
                </span>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-white/15 bg-black/25 p-4 space-y-2">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-200">
            <Clock className="size-4" /> Chuyên cần
          </div>
          <p className="text-2xl font-black tabular-nums text-white">
            {highlights.attendanceRate !== null ? `${highlights.attendanceRate}%` : "—"}
          </p>
          <SegmentedRatioBar darkSurface heightClass="h-2" segments={attendanceSegs} emptyLabel="Chưa có dữ liệu điểm danh." />
        </div>

        <div className="rounded-2xl border border-white/15 bg-black/25 p-4 space-y-2">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-indigo-200">
            <HeartCrack className="size-4" /> Kỷ luật chuỗi & Lộ trình
          </div>
          <p className="text-2xl font-black tabular-nums text-white">
            {highlights.streakBreaks} <span className="text-xs font-medium text-white/70">lần đứt chuỗi</span>
          </p>
          <p className="text-xs text-white/80">
            Lộ trình ngày: <strong>{highlights.dailyItemsCompleted}/{highlights.dailyItemsTotal}</strong> ({highlights.dailyPlanRate}%) · Bỏ qua {highlights.dailyItemsSkipped} việc
          </p>
        </div>

        <div className="rounded-2xl border border-white/15 bg-black/25 p-4 space-y-2">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-cyan-200">
            <AlertTriangle className="size-4" /> Lỗ hổng cần vá sớm
          </div>
          {weaknessRef ? (
            <>
              <p className="text-sm font-bold text-white">{weaknessRef.metricLabel}</p>
              <p className="text-xs leading-relaxed text-white/80">{weaknessRef.detail}</p>
            </>
          ) : (
            <p className="text-xs text-white/75">
              {data.skillsSnapshot.weakest[0]
                ? `Kỹ năng cần ưu tiên nhất: ${data.skillsSnapshot.weakest[0].name} (${data.skillsSnapshot.weakest[0].value}%).`
                : "Chưa ghi nhận lỗ hổng lặp lại đáng kể."}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

/* ─── CHAPTER 5: 24h Rhythm, 6-Month Growth & Skills Radar ─── */
function StageDataAndSkills({ data, displayName }: { data: StudentJourneyPayload; displayName: string }) {
  const { activityPatterns, persona, pillars, balancedScore, skillsSnapshot } = data;
  return (
    <div className="grid items-start gap-6 lg:grid-cols-12">
      <div className="rounded-3xl border border-white/15 bg-black/25 p-5 lg:col-span-5">
        <div className="mb-2 flex items-center justify-between">
          <p className="text-xs font-bold uppercase tracking-wider text-cyan-300">Bản đồ 6 trụ cột</p>
          <span className="rounded-full bg-cyan-400/20 px-2.5 py-0.5 text-xs font-bold text-cyan-200">
            {balancedScore}/100
          </span>
        </div>
        <SixPillarRadarSvg
          darkSurface
          size={230}
          series={[{ id: "s", label: displayName, color: "#22d3ee", fill: "rgba(34,211,238,0.26)", pillars }]}
        />
        <div className="mt-3 grid grid-cols-2 gap-3 text-xs">
          <div className="space-y-1">
            <p className="flex items-center gap-1 font-bold text-emerald-300"><TrendingUp className="size-3.5" /> Mạnh nhất</p>
            {skillsSnapshot.strongest.slice(0, 3).map((s) => (
              <div key={s.skillId} className="flex justify-between gap-1 text-white/90">
                <span className="truncate">{s.name}</span><strong className="text-emerald-300">{s.value}%</strong>
              </div>
            ))}
          </div>
          <div className="space-y-1">
            <p className="flex items-center gap-1 font-bold text-rose-300"><TrendingDown className="size-3.5" /> Yếu nhất</p>
            {skillsSnapshot.weakest.slice(0, 3).map((s) => (
              <div key={s.skillId} className="flex justify-between gap-1 text-white/90">
                <span className="truncate">{s.name}</span><strong className="text-rose-300">{s.value}%</strong>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="space-y-4 lg:col-span-7">
        <div className="rounded-2xl border border-white/15 bg-black/25 p-4 sm:p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-bold uppercase tracking-wider text-indigo-200">Nhịp độ code 24 giờ (Giờ VN)</p>
            <span className="text-xs text-amber-300">Đỉnh cao: {persona.peakHourLabel}</span>
          </div>
          <CodingRhythmChart byHour={activityPatterns.byHour} peakHour={persona.peakHour} darkSurface />
        </div>

        <div className="rounded-2xl border border-white/15 bg-black/25 p-4 sm:p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-bold uppercase tracking-wider text-indigo-200">Tăng trưởng 6 tháng gần nhất</p>
            {activityPatterns.bestDay && (
              <span className="text-xs text-emerald-300">
                Ngày đỉnh nhất: {formatVnDate(activityPatterns.bestDay.date)} ({activityPatterns.bestDay.xp} XP)
              </span>
            )}
          </div>
          <MonthlyGrowthChart data={activityPatterns.byMonth} darkSurface />
        </div>
      </div>
    </div>
  );
}

/* ─── CHAPTER 6: Mochi, Gacha & Arena ─── */
function StageFunQuests({ data, gachaSegs }: { data: StudentJourneyPayload; gachaSegs: RatioSegment[] }) {
  const { gachaSummary, highlights, profile } = data;
  return (
    <div className="grid items-center gap-6 lg:grid-cols-12">
      <div className="space-y-5 lg:col-span-6">
        <p className="text-xs font-bold uppercase tracking-wider text-violet-300">Thế giới phụ · Mochi, Gacha & Đấu trường</p>
        <div>
          <p className="text-6xl font-black leading-none text-violet-200 sm:text-7xl">
            <AnimatedCounter value={gachaSummary.totalPulls} />
          </p>
          <p className="mt-1 text-xl font-extrabold text-white">lượt quay Gacha · {gachaSummary.luckyPct}% Epic+</p>
        </div>
        {gachaSummary.rarestItemName && (
          <div className="inline-block rounded-2xl border border-amber-300/45 bg-gradient-to-r from-amber-500/20 to-rose-500/20 px-4 py-2.5">
            <p className="text-[10px] font-bold uppercase text-amber-200">Món hiếm nhất · {gachaSummary.rarestRarity}</p>
            <p className="text-base font-extrabold text-white">{gachaSummary.rarestItemName}</p>
          </div>
        )}
        <div className="rounded-2xl border border-white/15 bg-black/25 p-4 space-y-2.5">
          <p className="text-xs font-bold uppercase tracking-wider text-violet-200">Phân bổ độ hiếm Gacha</p>
          <SegmentedRatioBar darkSurface segments={gachaSegs} emptyLabel="Chưa quay Gacha trong giai đoạn này." />
        </div>
      </div>

      <div className="space-y-4 lg:col-span-6">
        <div className="flex justify-center">
          <div className="flex size-40 items-center justify-center rounded-full border border-white/20 bg-white/10">
            <MochiMascot skin={profile.selectedMascot} expr="dance" inline animated size={108} />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <GlassTile label="Debug Arena" value={`${highlights.arenaMatches} trận`} sub={`${highlights.arenaWins} lần Top 1`} accent="text-emerald-300" />
          <GlassTile label="Code Duel" value={`${highlights.duelMatches} trận`} sub={`${highlights.duelWins} chiến thắng`} accent="text-sky-300" />
          <GlassTile label="Bộ sưu tập" value={`${profile.unlockedMascotsCount} skin`} sub={`${highlights.badgesUnlocked} huy hiệu`} accent="text-amber-300" />
          <GlassTile label="Thân thiết & Xu" value={`${profile.mascotAffection}`} sub={`Kiếm ${highlights.tokensEarned.toLocaleString("vi-VN")} tokens`} accent="text-pink-300" />
        </div>
      </div>
    </div>
  );
}

/* ─── CHAPTER 7: Grand Finale Khen vs Chê Summary + Passport ─── */
function StageFinaleKhenChe({
  data,
  displayName,
  onRestart,
  onOpenScroll,
}: {
  data: StudentJourneyPayload;
  displayName: string;
  onRestart: () => void;
  onOpenScroll: () => void;
}) {
  const { profile, persona, highlights, balancedScore, authorshipSummary, nextGoal } = data;
  const flaggedCount = authorshipSummary.suspectedCopy + authorshipSummary.suspectedAi;

  const khenList: string[] = data.goodAchievements.slice(0, 3).map((t) => `${t.title}: ${t.metricLabel}`);
  if (flaggedCount === 0 && authorshipSummary.total > 0 && khenList.length < 3) {
    khenList.push(`Code sạch 100%: Tự lập ${authorshipSummary.authenticityScore}/100`);
  }
  if (khenList.length === 0) khenList.push(`Đã đồng hành ${profile.daysOnPlatform} ngày cùng CodeClass`);

  const cheList: string[] = [];
  if (flaggedCount > 0) {
    cheList.push(`Nghi vấn ${authorshipSummary.suspectedCopy} bài Copy code & ${authorshipSummary.suspectedAi} bài Code AI — cần tự viết lại!`);
  }
  for (const r of data.honestReflections) {
    if (r.id === "authorship") continue;
    cheList.push(`${r.title}: ${r.metricLabel}`);
    if (cheList.length >= 3) break;
  }
  if (cheList.length === 0) cheList.push("Không có cảnh báo lớn — hãy tiếp tục nâng độ khó bài tập!");

  return (
    <div className="space-y-5">
      {/* Top Identity Banner */}
      <div className="flex flex-col items-center justify-between gap-4 rounded-3xl border border-amber-300/35 bg-black/30 p-5 sm:flex-row sm:p-6">
        <div className="flex flex-col items-center gap-4 sm:flex-row">
          <div className="flex size-24 shrink-0 items-center justify-center rounded-2xl border border-amber-300/40 bg-white/10">
            <MochiMascot skin={profile.selectedMascot} expr={persona.mochiExpr} inline animated size={74} />
          </div>
          <div className="text-center sm:text-left">
            <span className="inline-flex items-center gap-1 rounded-full border border-amber-300/40 bg-amber-400/15 px-2.5 py-0.5 text-[10px] font-bold uppercase text-amber-200">
              <Trophy className="size-3" /> {persona.title}
            </span>
            <h2 className="mt-1 text-2xl font-black text-white sm:text-3xl">{displayName}</h2>
            <p className="text-xs text-white/75">
              Lv.{profile.level} · {profile.xp.toLocaleString("vi-VN")} XP · {highlights.problemsSolved} AC · Chuỗi max {highlights.longestStreak} ngày
            </p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <div className="rounded-2xl border border-amber-300/40 bg-amber-400/15 px-5 py-2.5 text-center">
            <p className="text-[10px] font-bold uppercase text-amber-200">Điểm cân bằng</p>
            <p className="text-3xl font-black tabular-nums text-amber-300">{balancedScore}</p>
          </div>
        </div>
      </div>

      {/* 2-Column Khen vs Chê Final Verdict */}
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-3xl border border-emerald-400/35 bg-emerald-950/45 p-5 space-y-3">
          <p className="flex items-center gap-2 text-sm font-black uppercase tracking-wider text-emerald-300">
            <ThumbsUp className="size-4" /> 3 Điều đáng khen nhất
          </p>
          <ul className="space-y-2">
            {khenList.map((txt, i) => (
              <li key={i} className="flex items-start gap-2.5 rounded-xl bg-black/25 px-3.5 py-2.5 text-sm text-emerald-50">
                <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-400" />
                <span>{txt}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="rounded-3xl border border-rose-400/40 bg-rose-950/45 p-5 space-y-3">
          <p className="flex items-center gap-2 text-sm font-black uppercase tracking-wider text-rose-300">
            <ThumbsDown className="size-4" /> 3 Điều cần cải thiện ngay
          </p>
          <ul className="space-y-2">
            {cheList.map((txt, i) => (
              <li key={i} className="flex items-start gap-2.5 rounded-xl bg-black/25 px-3.5 py-2.5 text-sm text-rose-50">
                <AlertTriangle className="mt-0.5 size-4 shrink-0 text-rose-300" />
                <span>{txt}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* Next Quest + Action Strip */}
      <div className="flex flex-col items-start justify-between gap-4 rounded-2xl border border-white/15 bg-black/25 px-5 py-4 sm:flex-row sm:items-center">
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-emerald-300">
            <Target className="size-3.5" /> Mục tiêu chặng tới
          </p>
          <p className="mt-0.5 text-sm font-medium text-white">{nextGoal}</p>
        </div>
        <div className="flex shrink-0 flex-wrap gap-2">
          <Button size="sm" variant="secondary" onClick={onRestart} className="gap-1.5">
            <RotateCcw className="size-3.5" /> Xem lại
          </Button>
          <Button size="sm" variant="outline" onClick={() => window.print()} className="gap-1.5 border-white/25 bg-white/10 text-white hover:bg-white/20 hover:text-white">
            <Printer className="size-3.5" /> In / Lưu PDF
          </Button>
          <Button size="sm" onClick={onOpenScroll} className="gap-1.5 bg-amber-400 text-slate-950 hover:bg-amber-300">
            <LayoutGrid className="size-3.5" /> Cuộn toàn cảnh
          </Button>
        </div>
      </div>
    </div>
  );
}

function GlassTile({
  label,
  value,
  sub,
  accent,
}: {
  label: string;
  value: React.ReactNode;
  sub: string;
  accent: string;
}) {
  return (
    <div className="rounded-2xl border border-white/15 bg-black/25 p-3.5">
      <p className="text-[11px] font-medium text-white/70">{label}</p>
      <p className={cn("mt-1 text-2xl font-black tabular-nums", accent)}>{value}</p>
      <p className="mt-0.5 truncate text-[10px] text-white/65">{sub}</p>
    </div>
  );
}

/* ─── Full Scrollable Overview Mode (includes Copy/AI Integrity section) ─── */
function FullScrollOverview({
  data,
  displayName,
  verdictSegs,
  attendanceSegs,
  authSegs,
  gachaSegs,
}: {
  data: StudentJourneyPayload;
  displayName: string;
  verdictSegs: RatioSegment[];
  attendanceSegs: RatioSegment[];
  authSegs: RatioSegment[];
  gachaSegs: RatioSegment[];
}) {
  const { profile, highlights, persona, pillars, balancedScore, authorshipSummary } = data;
  const flaggedItems = authorshipSummary.flaggedItems ?? [];
  const totalFlagged = authorshipSummary.suspectedCopy + authorshipSummary.suspectedAi;

  return (
    <div className="space-y-4">
      <Card className="border-primary/20 bg-gradient-to-r from-primary/10 via-card to-amber-500/10">
        <CardContent className="p-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <div className="flex size-20 items-center justify-center rounded-2xl border border-border bg-card shadow-sm">
                <MochiMascot skin={profile.selectedMascot} expr={persona.mochiExpr} inline animated size={64} />
              </div>
              <div>
                <div className="flex flex-wrap gap-1.5">
                  <Badge className="text-[10px]">{persona.title}</Badge>
                  <Badge variant="outline" className="text-[10px]">{profile.rankTitle}</Badge>
                </div>
                <h2 className="mt-1 text-xl font-extrabold text-foreground sm:text-2xl">{displayName}</h2>
                <p className="text-xs text-muted-foreground">
                  {profile.daysOnPlatform} ngày đồng hành · {highlights.activeDays} ngày hoạt động · {highlights.totalActiveHours.toLocaleString("vi-VN")}h học
                </p>
              </div>
            </div>
            <div className="rounded-xl border border-primary/25 bg-card px-5 py-2 text-center shadow-sm">
              <p className="text-[10px] font-semibold uppercase text-muted-foreground">Cân bằng</p>
              <p className="text-2xl font-black tabular-nums text-primary">{balancedScore}/100</p>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Integrity Callout */}
      <Card className={totalFlagged > 0 ? "border-rose-500/35 bg-rose-500/5" : "border-emerald-500/30 bg-emerald-500/5"}>
        <CardContent className="p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="flex items-center gap-2 text-sm font-bold text-foreground">
              {totalFlagged > 0 ? <ShieldAlert className="size-4 text-rose-500" /> : <ShieldCheck className="size-4 text-emerald-500" />}
              Kiểm định Tự code vs Copy code / Code AI ({authorshipSummary.authenticityScore}/100)
            </p>
            <Badge variant="outline" className={totalFlagged > 0 ? "border-rose-500/40 text-rose-600 dark:text-rose-400" : "border-emerald-500/40 text-emerald-600 dark:text-emerald-400"}>
              {totalFlagged > 0 ? `${authorshipSummary.suspectedCopy} Copy · ${authorshipSummary.suspectedAi} AI` : "Code sạch 100%"}
            </Badge>
          </div>
          <SegmentedRatioBar segments={authSegs} />
          {flaggedItems.length > 0 && (
            <div className="grid gap-2 sm:grid-cols-2">
              {flaggedItems.map((it, idx) => (
                <div key={idx} className="rounded-lg border border-border bg-card p-3 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-bold text-foreground">{it.problemTitle}</span>
                    <span className={it.verdict === "suspected_ai" ? "font-bold text-rose-600 dark:text-rose-400" : "font-bold text-amber-600 dark:text-amber-400"}>
                      {it.verdict === "suspected_ai" ? "Nghi AI" : "Nghi Copy"}
                    </span>
                  </div>
                  <p className="mt-0.5 text-muted-foreground">{it.reason}</p>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardContent className="p-5 space-y-2.5">
            <p className="flex items-center gap-1.5 text-sm font-bold text-emerald-600 dark:text-emerald-400">
              <ThumbsUp className="size-4" /> Thành tựu đáng khen ({data.goodAchievements.length})
            </p>
            {data.goodAchievements.map((t) => (
              <div key={t.id} className="flex items-start gap-2.5 rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-3">
                <TrophyGlyph name={t.icon} className="mt-0.5 size-4 shrink-0 text-emerald-500" />
                <div className="min-w-0 flex-1">
                  <div className="flex justify-between gap-2 text-xs font-bold">
                    <span>{t.title}</span><span className="text-emerald-600 dark:text-emerald-400">{t.metricLabel}</span>
                  </div>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">{t.detail}</p>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5 space-y-2.5">
            <p className="flex items-center gap-1.5 text-sm font-bold text-rose-600 dark:text-rose-400">
              <ThumbsDown className="size-4" /> Cú vấp & Điểm cần sửa ({data.honestReflections.length})
            </p>
            {data.honestReflections.map((r) => (
              <div key={r.id} className="rounded-xl border border-rose-500/20 bg-rose-500/5 p-3 text-xs">
                <div className="flex justify-between gap-2 font-bold">
                  <span className="inline-flex items-center gap-1.5"><ReflectionGlyph name={r.icon} className="size-3.5 text-rose-500" />{r.title}</span>
                  <span className="text-rose-600 dark:text-rose-400">{r.metricLabel}</span>
                </div>
                <p className="mt-0.5 text-[11px] text-muted-foreground">{r.detail}</p>
                <p className="mt-1 text-[11px] font-medium text-foreground">→ {r.advice}</p>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <Card><CardContent className="p-4 space-y-2"><p className="text-xs font-bold">Tỉ lệ nộp bài</p><SegmentedRatioBar segments={verdictSegs} /></CardContent></Card>
        <Card><CardContent className="p-4 space-y-2"><p className="text-xs font-bold">Chuyên cần</p><SegmentedRatioBar segments={attendanceSegs} /></CardContent></Card>
        <Card><CardContent className="p-4 space-y-2"><p className="text-xs font-bold">Gacha ({data.gachaSummary.totalPulls})</p><SegmentedRatioBar segments={gachaSegs} /></CardContent></Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-12">
        <Card className="lg:col-span-5">
          <CardContent className="p-5">
            <p className="mb-2 text-xs font-bold">Biểu đồ 6 trụ cột</p>
            <SixPillarRadarSvg
              size={240}
              series={[{ id: "s", label: displayName, color: "#0ea5e9", fill: "rgba(14,165,233,0.22)", pillars }]}
            />
          </CardContent>
        </Card>
        <Card className="lg:col-span-7">
          <CardContent className="p-5 space-y-5">
            <div><p className="mb-2 text-xs font-bold">Nhịp độ 24 giờ</p><CodingRhythmChart byHour={data.activityPatterns.byHour} peakHour={persona.peakHour} /></div>
            <div><p className="mb-2 text-xs font-bold">Xu hướng 6 tháng</p><MonthlyGrowthChart data={data.activityPatterns.byMonth} /></div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
