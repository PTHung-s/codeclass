import { Link, NavLink, useLocation } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import { useAuthContext } from "../../contexts/AuthContext";
import { useSeasonalTheme } from "../../contexts/SeasonalThemeContext";
import { usePendingAttendance } from "../../hooks/usePendingAttendance";
import { useLiveWhiteboards } from "../../hooks/useLiveWhiteboards";
import { useEffect, useState } from "react";
import api from "../../lib/api";
import { cn } from "../../lib/utils";
import {
  Activity,
  Award,
  BookOpen,
  Brain,
  Bug,
  CalendarCheck,
  Clapperboard,
  ChevronDown,
  ChevronRight,
  ClipboardCheck,
  ClipboardList,
  Code,
  Coins,
  Compass,
  Database,
  DollarSign,
  FileEdit,
  FileChartColumn,
  FileText,
  FolderKanban,
  Gamepad2,
  LayoutDashboard,
  Map,
  NotebookPen,
  PanelLeftClose,
  PanelLeftOpen,
  Presentation,
  Radar,
  Settings as SettingsIcon,
  SlidersHorizontal,
  Sparkles,
  Swords,
  Tag,
  Terminal,
  Trophy,
  Video,
  Wand2,
  X,
} from "lucide-react";

interface LinkItem {
  to: string;
  icon: any;
  label: string;
  badgeKey?: string;
  /** Chỉ những link pinned mới xuất hiện trên rail thu gọn. */
  pinned?: boolean;
}

const videoLibraryLink: LinkItem = { to: "/materials/videos", icon: Clapperboard, label: "Thư viện video", pinned: true };
const studentReportLink: LinkItem = { to: "/student-reports", icon: FileChartColumn, label: "Phiếu báo cáo", pinned: true };
const lessonNotesLink: LinkItem = { to: "/lesson-notes", icon: NotebookPen, label: "Ghi chú buổi học", pinned: true };
const whiteboardLink: LinkItem = { to: "/whiteboard", icon: Presentation, label: "Bảng dạy học", badgeKey: "liveWhiteboards", pinned: true };

function navLinkEndsAtBase(to: string, pathname: string) {
  return to === "/dashboard" || (to === "/materials" && /^\/materials\/videos(?:\/|$)/.test(pathname));
}

const teacherLinks: LinkItem[] = [
  { to: "/dashboard", icon: LayoutDashboard, label: "Bảng tin", pinned: true },
  { to: "/journey", icon: Compass, label: "Hành trình", pinned: true },
  studentReportLink,
  lessonNotesLink,
  { to: "/courses", icon: BookOpen, label: "Khóa học", pinned: true },
  { to: "/assignments", icon: ClipboardCheck, label: "Bài tập", pinned: true },
  { to: "/code-lab", icon: Terminal, label: "Code Lab", pinned: true },
  { to: "/projects", icon: FolderKanban, label: "Xưởng dự án", pinned: true },
  { to: "/problems", icon: Code, label: "Thư viện đề", pinned: true },
  { to: "/materials", icon: FileText, label: "Tài nguyên" },
  videoLibraryLink,
  { to: "/checklist", icon: Map, label: "Lộ trình" },
  { to: "/meet", icon: Video, label: "Meeting" },
  whiteboardLink,
  { to: "/exams", icon: ClipboardList, label: "Phòng thi", pinned: true },
  { to: "/attendance", icon: CalendarCheck, label: "Điểm danh", badgeKey: "pendingAttendance", pinned: true },
  { to: "/monitor", icon: Radar, label: "Giám sát học sinh" },
  { to: "/teacher/skill-heatmap", icon: Brain, label: "Bản đồ kỹ năng", pinned: true },
  { to: "/tuition", icon: DollarSign, label: "Học phí" },
  { to: "/admin/content", icon: FileEdit, label: "Quản lý nội dung" },
  { to: "/admin/quiz-bank", icon: Database, label: "Quiz Bank" },
  { to: "/games", icon: Gamepad2, label: "Sảnh trò chơi", pinned: true },
  { to: "/arena", icon: Gamepad2, label: "Debug Arena" },
  { to: "/quiz-arena", icon: Sparkles, label: "Quiz Arena" },
  { to: "/code-duel", icon: Swords, label: "Code Duel" },
  { to: "/leaderboard", icon: Trophy, label: "Bảng xếp hạng", pinned: true },
  { to: "/achievements", icon: Award, label: "Thành tích", pinned: true },
  { to: "/bug-reports", icon: Bug, label: "Báo cáo lỗi" },
  { to: "/tokens", icon: Coins, label: "Ví & Hộp quà" },
  { to: "/gamification-settings", icon: SlidersHorizontal, label: "Cấu hình điểm" },
  { to: "/admin/ai-tools", icon: Wand2, label: "AI Playground" },
  { to: "/admin/server", icon: Activity, label: "Hiệu năng server" },
  { to: "/settings", icon: SettingsIcon, label: "Cài đặt", pinned: true },
];

const studentLinks: LinkItem[] = [
  { to: "/dashboard", icon: LayoutDashboard, label: "Bảng tin", pinned: true },
  studentReportLink,
  lessonNotesLink,
  { to: "/courses", icon: BookOpen, label: "Khóa học", pinned: true },
  { to: "/my-assignments", icon: ClipboardCheck, label: "Bài tập của tôi", pinned: true },
  { to: "/code-lab", icon: Terminal, label: "Code Lab", pinned: true },
  { to: "/projects", icon: FolderKanban, label: "Xưởng dự án", pinned: true },
  { to: "/problems", icon: Code, label: "Luyện tập", pinned: true },
  { to: "/materials", icon: FileText, label: "Tài liệu" },
  videoLibraryLink,
  { to: "/checklist", icon: Map, label: "Lộ trình" },
  { to: "/meet", icon: Video, label: "Meeting" },
  whiteboardLink,
  { to: "/exams", icon: ClipboardList, label: "Phòng thi", pinned: true },
  { to: "/my-attendance", icon: CalendarCheck, label: "Điểm danh", pinned: true },
  { to: "/games", icon: Gamepad2, label: "Sảnh trò chơi", pinned: true },
  { to: "/arena", icon: Gamepad2, label: "Debug Arena" },
  { to: "/quiz-arena", icon: Sparkles, label: "Quiz Arena" },
  { to: "/code-duel", icon: Swords, label: "Code Duel" },
  { to: "/leaderboard", icon: Trophy, label: "Bảng xếp hạng", pinned: true },
  { to: "/achievements", icon: Award, label: "Thành tích", pinned: true },
  { to: "/bug-reports", icon: Bug, label: "Báo cáo lỗi" },
  { to: "/tokens", icon: Coins, label: "Ví & Hộp quà" },
  { to: "/settings", icon: SettingsIcon, label: "Cài đặt", pinned: true },
];

const adminLinks: LinkItem[] = [
  { to: "/dashboard", icon: LayoutDashboard, label: "Bảng tin", pinned: true },
  { to: "/journey", icon: Compass, label: "Hành trình", pinned: true },
  studentReportLink,
  lessonNotesLink,
  { to: "/courses", icon: BookOpen, label: "Khóa học", pinned: true },
  { to: "/assignments", icon: ClipboardCheck, label: "Bài tập", pinned: true },
  { to: "/code-lab", icon: Terminal, label: "Code Lab", pinned: true },
  { to: "/projects", icon: FolderKanban, label: "Xưởng dự án", pinned: true },
  { to: "/problems", icon: Code, label: "Thư viện đề", pinned: true },
  { to: "/materials", icon: FileText, label: "Tài nguyên" },
  videoLibraryLink,
  { to: "/checklist", icon: Map, label: "Lộ trình" },
  { to: "/meet", icon: Video, label: "Meeting" },
  whiteboardLink,
  { to: "/exams", icon: ClipboardList, label: "Phòng thi", pinned: true },
  { to: "/attendance", icon: CalendarCheck, label: "Điểm danh", badgeKey: "pendingAttendance", pinned: true },
  { to: "/monitor", icon: Radar, label: "Giám sát học sinh" },
  { to: "/teacher/skill-heatmap", icon: Brain, label: "Bản đồ kỹ năng", pinned: true },
  { to: "/tuition", icon: DollarSign, label: "Học phí" },
  { to: "/admin/content", icon: FileEdit, label: "Quản lý nội dung" },
  { to: "/admin/quiz-bank", icon: Database, label: "Quiz Bank" },
  { to: "/admin/skill-tags", icon: Tag, label: "Duyệt tag kỹ năng" },
  { to: "/games", icon: Gamepad2, label: "Sảnh trò chơi", pinned: true },
  { to: "/arena", icon: Gamepad2, label: "Debug Arena" },
  { to: "/quiz-arena", icon: Sparkles, label: "Quiz Arena" },
  { to: "/code-duel", icon: Swords, label: "Code Duel" },
  { to: "/leaderboard", icon: Trophy, label: "Bảng xếp hạng", pinned: true },
  { to: "/achievements", icon: Award, label: "Thành tích", pinned: true },
  { to: "/bug-reports", icon: Bug, label: "Báo cáo lỗi" },
  { to: "/tokens", icon: Coins, label: "Ví & Hộp quà" },
  { to: "/gamification-settings", icon: SlidersHorizontal, label: "Cấu hình điểm" },
  { to: "/admin", icon: SettingsIcon, label: "Quản trị" },
  { to: "/admin/ai-tools", icon: Wand2, label: "AI Playground" },
  { to: "/admin/server", icon: Activity, label: "Hiệu năng server" },
  { to: "/settings", icon: SettingsIcon, label: "Cài đặt", pinned: true },
];

const navigationSections = [
  { id: "overview", label: "Tổng quan", collapsible: false, routes: ["/dashboard", "/journey", studentReportLink.to] },
  {
    id: "learning",
    label: "Học tập",
    collapsible: true,
    routes: ["/courses", lessonNotesLink.to, "/assignments", "/my-assignments", "/code-lab", "/projects", "/problems", "/materials", videoLibraryLink.to, "/checklist", "/meet", whiteboardLink.to],
  },
  {
    id: "classroom",
    label: "Lớp học & Quản lý",
    collapsible: true,
    routes: ["/exams", "/attendance", "/my-attendance", "/monitor", "/teacher/skill-heatmap", "/tuition", "/admin/content", "/admin/quiz-bank", "/admin/skill-tags"],
  },
  { id: "arena", label: "Đấu trường", collapsible: true, routes: ["/arena", "/quiz-arena", "/code-duel"] },
  { id: "community", label: "Cộng đồng", collapsible: true, routes: ["/leaderboard", "/achievements", "/bug-reports"] },
  {
    id: "system",
    label: "Tài khoản & Hệ thống",
    collapsible: true,
    routes: ["/tokens", "/gamification-settings", "/admin", "/admin/ai-tools", "/admin/server", "/settings"],
  },
];

const COLLAPSED_SECTIONS_KEY = "codeclass.sidebarSections.v1";
const SPRING = { type: "spring", stiffness: 420, damping: 34 } as const;

interface SidebarProps {
  mobileOpen: boolean;
  onCloseMobile: () => void;
  onToggleDesktop?: () => void;
  collapsed?: boolean;
}

export default function Sidebar({ mobileOpen, onCloseMobile, onToggleDesktop, collapsed = false }: SidebarProps) {
  const { user } = useAuthContext();
  const isStaff = Boolean(
    user && (user.role === "admin" || user.role === "teacher" || user.role === "teaching_assistant"),
  );
  const pendingAttendanceCount = usePendingAttendance(isStaff);
  const { data: liveWb } = useLiveWhiteboards(Boolean(user));
  const liveWbCount = liveWb?.liveCount ?? 0;

  const links =
    user?.role === "admin"
      ? adminLinks
      : user?.role === "teacher" || user?.role === "teaching_assistant"
        ? teacherLinks
        : studentLinks;

  return (
    <>
      <div
        className={`hidden h-full shrink-0 overflow-hidden border-r border-border bg-sidebar transition-[width] duration-200 ease-out lg:block ${
          collapsed ? "w-[56px]" : "w-56"
        }`}
      >
        {collapsed ? (
          <CollapsedRail links={links} pendingAttendanceCount={pendingAttendanceCount} liveWbCount={liveWbCount} onToggleDesktop={onToggleDesktop} />
        ) : (
          <ExpandedSidebar
            links={links}
            pendingAttendanceCount={pendingAttendanceCount}
            liveWbCount={liveWbCount}
            onCloseMobile={onCloseMobile}
            onToggleDesktop={onToggleDesktop}
            animated
          />
        )}
      </div>

      <div
        className={`fixed inset-y-0 left-0 z-[70] w-56 transform transition-transform duration-200 ease-in-out lg:hidden ${
          mobileOpen ? "translate-x-0 shadow-elevated" : "-translate-x-full"
        }`}
      >
        <ExpandedSidebar
          links={links}
          pendingAttendanceCount={pendingAttendanceCount}
          liveWbCount={liveWbCount}
          onCloseMobile={onCloseMobile}
          onToggleDesktop={onToggleDesktop}
        />
      </div>
    </>
  );
}

function ExpandedSidebar({
  links,
  pendingAttendanceCount,
  liveWbCount = 0,
  onCloseMobile,
  onToggleDesktop,
  animated = false,
}: {
  links: LinkItem[];
  pendingAttendanceCount: number;
  liveWbCount?: number;
  onCloseMobile: () => void;
  onToggleDesktop?: () => void;
  animated?: boolean;
}) {
  const { user } = useAuthContext();
  const { isWinter, showDecorations } = useSeasonalTheme();
  const location = useLocation();
  const [collapsedSections, setCollapsedSections] = useState<Record<string, boolean>>(() => {
    try {
      const raw = localStorage.getItem(COLLAPSED_SECTIONS_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  });

  const toggleSection = (id: string) => {
    setCollapsedSections((prev) => {
      const next = { ...prev, [id]: !prev[id] };
      try {
        localStorage.setItem(COLLAPSED_SECTIONS_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  return (
    <aside className="flex h-full w-56 flex-col bg-sidebar">
      {/* Brand + collapse button (48px matching Topbar) */}
      <div className="flex h-12 shrink-0 items-center justify-between border-b border-sidebar-border px-3">
        <div className="flex min-w-0 items-center gap-2">
          <div className="relative shrink-0">
            <img src="/codeclass-mark-round.png?v=round-1" alt="" className="size-6 shrink-0 select-none" />
            {isWinter && showDecorations && (
              <img
                src="/winter/sprites/santa-hat.webp"
                alt=""
                aria-hidden="true"
                className="pointer-events-none absolute left-[5px] -top-[7px] z-10 h-[15px] w-[22px] rotate-[8deg] select-none object-contain drop-shadow-sm"
              />
            )}
          </div>
          <div className="flex min-w-0 items-center gap-1.5">
            <span className="truncate text-sm font-semibold tracking-tight text-foreground">CodeClass</span>
            {isWinter && showDecorations && (
              <img
                src="/winter/sprites/holly-sprig.webp"
                alt=""
                aria-hidden="true"
                className="pointer-events-none h-3.5 w-auto shrink-0 select-none object-contain"
              />
            )}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-0.5">
          <button
            type="button"
            onClick={onToggleDesktop}
            className="hidden size-7 items-center justify-center rounded-[6px] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground lg:inline-flex"
            aria-label="Thu gọn sidebar"
            title="Thu gọn sidebar"
          >
            <PanelLeftClose className="size-4" />
          </button>
          <button
            type="button"
            onClick={onCloseMobile}
            className="inline-flex size-7 items-center justify-center rounded-[6px] text-muted-foreground hover:bg-muted hover:text-foreground lg:hidden"
            aria-label="Đóng menu"
            title="Đóng menu"
          >
            <X className="size-4" />
          </button>
        </div>
      </div>

      <nav className="scrollbar-none flex-1 space-y-3 overflow-y-auto px-2.5 py-2.5">
        {navigationSections.map((section) => {
          const sectionLinks = links.filter((link) => section.routes.includes(link.to));
          if (sectionLinks.length === 0) return null;

          const hasActiveRoute = sectionLinks.some((link) =>
            navLinkEndsAtBase(link.to, location.pathname)
              ? location.pathname === link.to
              : location.pathname.startsWith(link.to),
          );
          const isClosed = section.collapsible && collapsedSections[section.id] && !hasActiveRoute;

          return (
            <section key={section.id} aria-label={section.label}>
              {section.collapsible ? (
                <button
                  type="button"
                  onClick={() => toggleSection(section.id)}
                  className="mb-1 flex w-full items-center justify-between rounded px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground/70 transition-colors hover:text-foreground"
                >
                  <span>{section.label}</span>
                  <ChevronDown className={cn("size-3 transition-transform duration-150", isClosed && "-rotate-90")} />
                </button>
              ) : (
                <p className="mb-1 px-2 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground/70">
                  {section.label}
                </p>
              )}

              <AnimatePresence initial={false}>
                {!isClosed && (
                  <motion.div
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: "auto", opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                    className="space-y-0.5 overflow-hidden"
                  >
                    {sectionLinks.map((link) => (
                      <NavLink
                        key={link.to}
                        to={link.to}
                        end={navLinkEndsAtBase(link.to, location.pathname)}
                        onClick={onCloseMobile}
                        className={({ isActive }) =>
                          cn(
                            "relative flex items-center justify-between rounded-[7px] px-2 py-1.5 text-[13px] transition-colors duration-150",
                            isActive
                              ? "font-medium text-foreground"
                              : "font-normal text-muted-foreground hover:bg-muted/60 hover:text-foreground",
                          )
                        }
                      >
                        {({ isActive }) => (
                          <>
                            {isActive &&
                              (animated ? (
                                <motion.span
                                  layoutId="sidebar-nav-active"
                                  className="absolute inset-0 rounded-[7px] bg-sidebar-accent"
                                  transition={SPRING}
                                />
                              ) : (
                                <span className="absolute inset-0 rounded-[7px] bg-sidebar-accent" />
                              ))}
                            <span className="relative z-10 flex min-w-0 items-center gap-2">
                              <link.icon className={cn("size-4 shrink-0", isActive ? "text-primary" : "opacity-80")} />
                              <span className="truncate">{link.label}</span>
                            </span>
                            {link.badgeKey === "pendingAttendance" && pendingAttendanceCount > 0 && (
                              <span className="relative z-10">
                                <Badge count={pendingAttendanceCount} />
                              </span>
                            )}
                            {link.badgeKey === "liveWhiteboards" && liveWbCount > 0 && (
                              <span className="relative z-10 inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-1.5 py-0.5 text-[9px] font-bold text-emerald-700 dark:text-emerald-400">
                                <span className="size-1.5 animate-pulse rounded-full bg-emerald-500" />
                                LIVE
                              </span>
                            )}
                          </>
                        )}
                      </NavLink>
                    ))}
                  </motion.div>
                )}
              </AnimatePresence>
            </section>
          );
        })}
      </nav>

      {isWinter && showDecorations && (
        <div
          aria-hidden="true"
          className="pointer-events-none relative mx-2.5 mb-1.5 h-[84px] shrink-0 overflow-hidden rounded-xl border border-primary/20 shadow-sm select-none"
        >
          {/* Hand-painted winter village sky backdrop */}
          <img
            src="/winter/winter-backdrop.webp"
            alt=""
            loading="lazy"
            decoding="async"
            className="absolute inset-0 h-full w-full object-cover object-bottom opacity-85 dark:opacity-65"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-white/55 via-sky-50/15 to-slate-900/20 dark:from-[#0f1f30]/80 dark:via-[#142a40]/30 dark:to-[#09131f]/55" />

          {/* Tiny festive badge */}
          <div className="absolute inset-x-0 top-1.5 flex justify-center">
            <span className="rounded-full bg-white/80 px-2 py-0.5 text-[9px] font-bold leading-normal tracking-wide text-rose-700 shadow-sm backdrop-blur-[2px] dark:bg-slate-900/75 dark:text-amber-300">
              Merry Christmas ✦
            </span>
          </div>

          {/* Continuous snow ridge along the base */}
          <div className="absolute inset-x-0 bottom-0 h-3 rounded-t-[100%] bg-gradient-to-t from-white via-sky-50 to-white/80 dark:from-slate-200/85 dark:via-sky-100/70 dark:to-sky-200/45" />

          {/* Full-width village props — zero empty gap */}
          <div className="absolute inset-x-0 bottom-[2px] flex items-end justify-between px-1">
            <img
              src="/winter/sprites/christmas-tree.webp"
              alt=""
              loading="lazy"
              decoding="async"
              className="h-[54px] w-auto shrink-0 object-contain drop-shadow-sm"
            />
            <img
              src="/winter/sprites/gift-pile.webp"
              alt=""
              loading="lazy"
              decoding="async"
              className="-ml-2 h-[28px] w-auto shrink-0 object-contain drop-shadow-sm"
            />
            <img
              src="/winter/sprites/gingerbread-house.webp"
              alt=""
              loading="lazy"
              decoding="async"
              className="-mx-1 h-[42px] w-auto shrink-0 object-contain drop-shadow-sm"
            />
            <img
              src="/winter/sprites/reindeer-cute.webp"
              alt=""
              loading="lazy"
              decoding="async"
              className="-mr-1 h-[38px] w-auto shrink-0 object-contain drop-shadow-sm"
            />
            <img
              src="/winter/sprites/snowman-mochi.webp"
              alt=""
              loading="lazy"
              decoding="async"
              className="h-[46px] w-auto shrink-0 object-contain drop-shadow-sm"
            />
          </div>
        </div>
      )}

      <UserBlock user={user} />
    </aside>
  );
}

function CollapsedRail({
  links,
  pendingAttendanceCount,
  liveWbCount = 0,
  onToggleDesktop,
}: {
  links: LinkItem[];
  pendingAttendanceCount: number;
  liveWbCount?: number;
  onToggleDesktop?: () => void;
}) {
  const [logoHover, setLogoHover] = useState(false);
  const { isWinter, showDecorations } = useSeasonalTheme();
  const location = useLocation();

  // Only show pinned links + currently active route so the rail stays clean & uncluttered
  const visibleLinks = links.filter(
    (link) =>
      link.pinned ||
      (navLinkEndsAtBase(link.to, location.pathname) ? location.pathname === link.to : location.pathname.startsWith(link.to)),
  );

  return (
    <aside className="flex h-full w-[56px] flex-col items-center bg-sidebar py-2">
      <div
        className="relative mb-2 flex h-8 w-8 shrink-0 items-center justify-center"
        onMouseEnter={() => setLogoHover(true)}
        onMouseLeave={() => setLogoHover(false)}
      >
        <img
          src="/codeclass-mark-round.png?v=round-1"
          alt=""
          className={cn("size-7 select-none transition-opacity duration-150", logoHover ? "opacity-0" : "opacity-100")}
        />
        {isWinter && showDecorations && !logoHover && (
          <img
            src="/winter/sprites/santa-hat.webp"
            alt=""
            aria-hidden="true"
            className="pointer-events-none absolute left-[8px] -top-[7px] z-10 h-[18px] w-[25px] rotate-[8deg] select-none object-contain drop-shadow-sm"
          />
        )}
        <button
          type="button"
          onClick={onToggleDesktop}
          aria-label="Mở rộng sidebar"
          title="Mở rộng sidebar"
          className={cn(
            "absolute inset-0 grid place-items-center rounded-[7px] text-muted-foreground transition-opacity duration-150 hover:bg-muted hover:text-foreground",
            logoHover ? "opacity-100" : "pointer-events-none opacity-0",
          )}
        >
          <PanelLeftOpen className="size-4" />
        </button>
      </div>

      <nav className="scrollbar-none no-scrollbar flex flex-1 flex-col items-center gap-1.5 overflow-y-auto px-1.5 py-1">
        {visibleLinks.map((link) => (
          <NavLink
            key={link.to}
            to={link.to}
            end={navLinkEndsAtBase(link.to, location.pathname)}
            title={link.label}
            className={({ isActive }) =>
              cn(
                "relative flex size-9 items-center justify-center rounded-[8px] transition-colors duration-150",
                isActive ? "text-primary" : "text-muted-foreground hover:bg-muted/60 hover:text-foreground",
              )
            }
          >
            {({ isActive }) => (
              <>
                {isActive && (
                  <motion.span
                    layoutId="rail-nav-active"
                    className="absolute inset-0 rounded-[8px] bg-sidebar-accent"
                    transition={SPRING}
                  />
                )}
                <link.icon className="relative z-10 size-[18px]" />
                {link.badgeKey === "pendingAttendance" && pendingAttendanceCount > 0 && (
                  <span className="absolute right-1 top-1 z-20 size-2 rounded-full border-2 border-sidebar bg-destructive" />
                )}
                {link.badgeKey === "liveWhiteboards" && liveWbCount > 0 && (
                  <span className="absolute right-1 top-1 z-20 size-2 animate-pulse rounded-full border-2 border-sidebar bg-emerald-500" />
                )}
              </>
            )}
          </NavLink>
        ))}
      </nav>
    </aside>
  );
}

function UserBlock({ user }: { user: any }) {
  const [tokenBalance, setTokenBalance] = useState<number | null>(null);
  useEffect(() => {
    setTokenBalance(null);
    if (!user?.id) return;
    api.get("/tokens/balance").then((r) => setTokenBalance(r.data.balance)).catch(() => {});
    const onBalance = (e: Event) => {
      const next = (e as CustomEvent<number>).detail;
      if (typeof next === "number" && Number.isFinite(next)) setTokenBalance(next);
    };
    window.addEventListener("codeclass:token-balance", onBalance);
    return () => window.removeEventListener("codeclass:token-balance", onBalance);
  }, [user?.id]);
  return (
    <div className="shrink-0 border-t border-sidebar-border px-3 py-2">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-xs font-semibold text-foreground">{user?.fullName}</p>
          <p className="text-[11px] text-muted-foreground">{roleLabel(user?.role)}</p>
        </div>
        {tokenBalance != null && (
          <Link
            to="/tokens"
            title="Mở Ví & Hộp quà"
            className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-500/10 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-amber-700 transition-colors hover:bg-amber-500/20 dark:text-amber-400"
          >
            <Coins className="size-3" />
            {tokenBalance.toLocaleString("vi-VN")}
          </Link>
        )}
      </div>
    </div>
  );
}

function Badge({ count }: { count: number }) {
  return (
    <span className="flex h-4 min-w-[16px] items-center justify-center rounded-full bg-destructive px-1 text-[9px] font-bold text-destructive-foreground">
      {count > 99 ? "99+" : count}
    </span>
  );
}

function roleLabel(role?: string) {
  if (role === "teacher") return "Giáo viên";
  if (role === "student") return "Học viên";
  if (role === "admin") return "Quản trị";
  if (role === "teaching_assistant") return "Trợ giảng";
  return role || "";
}
