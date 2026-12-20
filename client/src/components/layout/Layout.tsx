import { lazy, Suspense, useState, useCallback, useEffect, useLayoutEffect, useRef, type RefObject } from "react";
import { Link, matchPath, Outlet, useLocation, useNavigationType } from "react-router-dom";
import { motion, useReducedMotion } from "framer-motion";
import { Presentation, X } from "lucide-react";
import Sidebar from "./Sidebar";
import Topbar from "./Topbar";
// AIChatWidget tạm ẩn toàn bộ — học sinh exploit để nhờ AI giải bài.
// import AIChatWidget from "../chat/AIChatWidget";
import RecordingIndicator from "../monitor/RecordingIndicator";
import ToastContainer from "../ui/ToastContainer";
import { ErrorBoundary } from "../ui/ErrorBoundary";
import FloatingRewardContainer from "../ui/FloatingRewardContainer";
import useBalanceRewards from "../../hooks/useBalanceRewards";
import { useKeyboardShortcuts } from "../../hooks/useKeyboardShortcuts";
import { useTimeTracker } from "../../hooks/useTimeTracker";
import { usePresenceReporter } from "../../hooks/usePresenceReporter";
import { useSessionRecorder } from "../../hooks/useSessionRecorder";
import { useAuthContext } from "../../contexts/AuthContext";
import { TopbarSlotProvider } from "../../contexts/TopbarSlotContext";
import { MascotProvider } from "../../contexts/MascotContext";
import { socketSubscribe } from "../../lib/socket";

// Lazy-load heavy shell overlays/widgets out of the main layout bundle.
const PeerChatWidget = lazy(() => import("../chat/PeerChatWidget"));
const PerfOverlay = lazy(() => import("../ui/PerfOverlay"));
const HonourOverlay = lazy(() => import("../honour/HonourOverlay"));
const ShieldFixAnnouncement = lazy(() => import("../announcements/ShieldFixAnnouncement"));
const MascotStageOverlay = lazy(() =>
  import("../mascot/MascotStageOverlay").then((m) => ({ default: m.MascotStageOverlay })),
);
const WinterSnowOverlay = lazy(() =>
  import("../seasonal/WinterSnowOverlay").then((m) => ({ default: m.WinterSnowOverlay })),
);
const WinterViewportDecor = lazy(() =>
  import("../seasonal/WinterViewportDecor").then((m) => ({ default: m.WinterViewportDecor })),
);
import {
  getSavedScrollPosition,
  recordRouteVisit,
  saveScrollPosition,
  setNavigationStateUser,
} from "../../lib/navigationState";

function RouteScrollManager({
  mainRef,
  disabled,
  userId,
}: {
  mainRef: RefObject<HTMLElement | null>;
  disabled: boolean;
  userId?: string;
}) {
  const location = useLocation();
  const navigationType = useNavigationType();
  const originRef = useRef({
    key: location.key,
    pathname: location.pathname,
    navigationType,
    restoreScroll: Boolean((location.state as { restoreScroll?: boolean } | null)?.restoreScroll),
  });
  const restoringRef = useRef(false);

  // Track scroll position while this route is active (not during exit animation or pending restore).
  useEffect(() => {
    const main = mainRef.current;
    if (!main || disabled) return;
    const { key, pathname } = originRef.current;

    let rafId = 0;
    const persist = () => {
      if (restoringRef.current || window.location.pathname !== pathname) return;
      saveScrollPosition(key, pathname, main.scrollTop, userId);
    };
    const onScroll = () => {
      if (restoringRef.current) return;
      if (rafId) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = 0;
        persist();
      });
    };

    main.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      persist();
      main.removeEventListener("scroll", onScroll);
    };
  }, [mainRef, disabled, userId]);

  // Restore saved scroll offset on POP (browser Back/Forward) or breadcrumb return,
  // and scroll to top on fresh forward navigation.
  useLayoutEffect(() => {
    const main = mainRef.current;
    if (!main || disabled) return;
    const { key, pathname, navigationType: navType, restoreScroll } = originRef.current;

    const shouldRestore = navType === "POP" || restoreScroll;
    if (!shouldRestore) {
      restoringRef.current = false;
      main.scrollTop = 0;
      return;
    }

    const target = getSavedScrollPosition(key, pathname, navType === "POP" ? "key" : "path", userId);
    if (target === null || target <= 0) {
      restoringRef.current = false;
      main.scrollTop = 0;
      return;
    }

    let cancelled = false;
    restoringRef.current = true;
    const cancel = () => {
      cancelled = true;
      cleanup();
    };

    const tryApply = () => {
      if (cancelled || window.location.pathname !== pathname) return true;
      main.scrollTop = target;
      const maxReachable = Math.max(0, main.scrollHeight - main.clientHeight);
      return maxReachable >= target && Math.abs(main.scrollTop - target) <= 2;
    };

    let ro: ResizeObserver | null = null;
    let timeoutId = 0;
    let rafId = 0;

    const cleanup = () => {
      restoringRef.current = false;
      if (ro) {
        ro.disconnect();
        ro = null;
      }
      if (timeoutId) {
        window.clearTimeout(timeoutId);
        timeoutId = 0;
      }
      if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
      main.removeEventListener("wheel", cancel);
      main.removeEventListener("touchstart", cancel);
      main.removeEventListener("pointerdown", cancel);
    };

    if (tryApply()) {
      restoringRef.current = false;
      return;
    }

    main.addEventListener("wheel", cancel, { passive: true });
    main.addEventListener("touchstart", cancel, { passive: true });
    main.addEventListener("pointerdown", cancel, { passive: true });

    const scheduleTry = () => {
      if (cancelled) return;
      if (rafId) window.cancelAnimationFrame(rafId);
      rafId = window.requestAnimationFrame(() => {
        rafId = 0;
        if (tryApply()) cleanup();
      });
    };

    if (typeof ResizeObserver !== "undefined") {
      ro = new ResizeObserver(scheduleTry);
      ro.observe(main);
      if (main.firstElementChild) {
        ro.observe(main.firstElementChild);
      }
    }

    // Re-check once after initial paint in case layout settled without ResizeObserver firing.
    scheduleTry();
    timeoutId = window.setTimeout(cleanup, 1800);

    return cleanup;
  }, [mainRef, disabled, userId]);

  return null;
}

export default function Layout() {
  useTimeTracker();
  usePresenceReporter();
  useBalanceRewards(); // float "+N EXP"/"+N vàng" on any balance change (universal backbone)
  const isRecording = useSessionRecorder();
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [workspaceSidebarExpanded, setWorkspaceSidebarExpanded] = useState(false);
  // Persist desktop sidebar rail preference across reloads.
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => {
    try {
      return localStorage.getItem("codeclass.sidebarCollapsed") === "true";
    } catch {
      return false;
    }
  });
  const { user } = useAuthContext();
  const mainRef = useRef<HTMLElement>(null);
  const location = useLocation();
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    setNavigationStateUser(user?.id);
  }, [user?.id]);

  useEffect(() => {
    recordRouteVisit(location.pathname, location.search, user?.id);
  }, [location.pathname, location.search, user?.id]);
  const isRobotRoom = Boolean(matchPath("/robot-arena/:roomId", location.pathname));
  const isWhiteboardRoom = Boolean(matchPath("/whiteboard/:id", location.pathname));
  const isVideoWatch = Boolean(matchPath("/materials/videos/:videoId", location.pathname)) && !matchPath("/materials/videos/manage", location.pathname);
  const isLesson = Boolean(matchPath("/lessons/:lessonId", location.pathname));
  const isAchievements = location.pathname === "/achievements" || location.pathname.startsWith("/achievements/");
  const isJourney = location.pathname === "/journey" || location.pathname.startsWith("/journey/");
  const isProjectsHub = Boolean(matchPath("/projects", location.pathname));
  const isProjectStudio = Boolean(matchPath("/projects/:projectId", location.pathname));
  const compactNavigation = isRobotRoom || isVideoWatch || isLesson || isWhiteboardRoom || isProjectStudio;
  const arenaMatch = matchPath("/arena/:id", location.pathname) ?? matchPath("/quiz-arena/:id", location.pathname);
  const arenaId = arenaMatch?.params.id?.toLowerCase();
  const isArenaGame = !!arenaId && arenaId !== "new" && arenaId !== "history";
  const isFullBleedPage = isRobotRoom || isArenaGame || isWhiteboardRoom || isProjectStudio || isProjectsHub || location.pathname.startsWith("/code-lab");
  useKeyboardShortcuts(); // Enable keyboard shortcuts

  const toggleMobileSidebar = useCallback(() => {
    setMobileSidebarOpen((prev) => !prev);
  }, []);

  const closeMobileSidebar = useCallback(() => {
    setMobileSidebarOpen(false);
  }, []);

  useEffect(() => {
    if (!mobileSidebarOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileSidebarOpen(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [mobileSidebarOpen]);

  const toggleSidebarCollapse = useCallback(() => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("codeclass.sidebarCollapsed", String(next));
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  return (
    <MascotProvider>
      <RecordingIndicator active={isRecording} />
      <div className={`flex overflow-hidden bg-background text-foreground transition-colors ${(isArenaGame || isLesson || isWhiteboardRoom || isProjectStudio || isProjectsHub || isJourney) ? "h-dvh" : "h-screen"}`}>
        {/* Mobile backdrop overlay */}
        {mobileSidebarOpen && (
          <div
            className="sidebar-overlay"
            onClick={closeMobileSidebar}
            aria-hidden="true"
          />
        )}

        <Sidebar
          mobileOpen={mobileSidebarOpen}
          onCloseMobile={closeMobileSidebar}
          onToggleDesktop={compactNavigation ? () => setWorkspaceSidebarExpanded((expanded) => !expanded) : toggleSidebarCollapse}
          collapsed={compactNavigation ? !workspaceSidebarExpanded : sidebarCollapsed}
        />

        <TopbarSlotProvider topbarHiddenOnDesktop={compactNavigation}>
        <div className="relative flex min-w-0 flex-1 flex-col overflow-hidden">
          <Suspense fallback={null}>
            <WinterViewportDecor />
          </Suspense>
          <div className={compactNavigation ? "shrink-0 lg:hidden" : "contents"}>
            <Topbar onToggleMobileSidebar={toggleMobileSidebar} />
          </div>
          <main
            ref={mainRef}
            {...(isFullBleedPage ? {} : { "data-app-scroll-main": true })}
            className={
              isFullBleedPage
                ? "min-h-0 flex-1 overflow-hidden bg-background p-0 transition-colors"
                : isLesson || isAchievements || isJourney ? "min-h-0 flex-1 overflow-auto bg-background p-0"
                : isVideoWatch ? "min-h-0 flex-1 overflow-auto bg-background px-3 py-2 transition-colors md:px-4 md:py-3"
                : "min-h-0 flex-1 overflow-auto bg-background px-3.5 py-3 pb-24 transition-colors md:px-5 md:py-4 md:pb-24 lg:px-6 lg:py-4 lg:pb-24"
            }
          >
            <motion.div
              key={location.pathname}
              className={isFullBleedPage || isLesson ? "h-full" : undefined}
              initial={reduceMotion || isFullBleedPage || isAchievements || isLesson || isJourney ? { opacity: 0 } : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: reduceMotion ? 0.08 : 0.16, ease: [0.22, 1, 0.36, 1] }}
            >
              <RouteScrollManager
                mainRef={mainRef}
                disabled={isFullBleedPage || isLesson || isAchievements || isJourney}
                userId={user?.id}
              />
              <ErrorBoundary key={location.pathname}>
                <Outlet />
              </ErrorBoundary>
            </motion.div>
          </main>
        </div>
        </TopbarSlotProvider>

        {/* AIChatWidget đã ẩn — học sinh exploit */}
        {!isJourney && (
          <Suspense fallback={null}>
            <PeerChatWidget compactLauncher={compactNavigation || isArenaGame} />
          </Suspense>
        )}
        <ToastContainer />
        <WhiteboardLiveBanner currentPath={location.pathname} />
        <FloatingRewardContainer />
        <Suspense fallback={null}>
          <PerfOverlay />
          <HonourOverlay />
          {/* Thông báo toàn cục — mặc định tắt trong systemSettings.ts, admin có thể bật lại */}
          <ShieldFixAnnouncement />
        </Suspense>
      </div>
      <Suspense fallback={null}>
        <WinterSnowOverlay />
        {!(isRobotRoom || isArenaGame || isWhiteboardRoom || isAchievements || isJourney || isProjectStudio || isProjectsHub) && (
          <MascotStageOverlay hidden={false} />
        )}
      </Suspense>
    </MascotProvider>
  );
}

function WhiteboardLiveBanner({ currentPath }: { currentPath: string }) {
  const [banner, setBanner] = useState<{ id: string; title: string; hostName: string; courseTitle?: string | null } | null>(null);
  const pathRef = useRef(currentPath);
  pathRef.current = currentPath;

  useEffect(() => {
    let hideTimer: ReturnType<typeof setTimeout> | null = null;
    const unsub = socketSubscribe((msg) => {
      if (msg?.type !== "wb_live_banner" || !msg.payload?.id) return;
      if (pathRef.current === `/whiteboard/${msg.payload.id}`) return;
      setBanner({
        id: String(msg.payload.id),
        title: String(msg.payload.title || "Bảng dạy học"),
        hostName: String(msg.payload.hostName || "Giáo viên"),
        courseTitle: msg.payload.courseTitle ?? null,
      });
      if (hideTimer) clearTimeout(hideTimer);
      hideTimer = setTimeout(() => setBanner(null), 15_000);
    });
    return () => {
      unsub();
      if (hideTimer) clearTimeout(hideTimer);
    };
  }, []);

  if (!banner || currentPath === `/whiteboard/${banner.id}`) return null;
  return (
    <div className="fixed bottom-4 inset-x-3 z-[65] flex items-center gap-3 rounded-xl border border-emerald-500/40 bg-card/95 p-3 text-xs text-foreground shadow-elevated backdrop-blur-md sm:inset-x-auto sm:left-4 sm:max-w-sm">
      <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
        <Presentation className="size-4" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="font-semibold leading-tight text-foreground">
          {banner.hostName} vừa mở bảng dạy
        </p>
        <p className="mt-0.5 truncate text-muted-foreground">
          {banner.title}{banner.courseTitle ? ` · ${banner.courseTitle}` : ""}
        </p>
        <Link
          to={`/whiteboard/${banner.id}`}
          onClick={() => setBanner(null)}
          className="mt-1.5 inline-flex items-center rounded-md bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700"
        >
          Vào theo dõi ngay
        </Link>
      </div>
      <button
        type="button"
        onClick={() => setBanner(null)}
        className="self-start rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
        aria-label="Đóng thông báo"
      >
        <X className="size-3.5" />
      </button>
    </div>
  );
}
