import { useState, useCallback } from "react";
import { matchPath, Outlet, useLocation } from "react-router-dom";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import Sidebar from "./Sidebar";
import Topbar from "./Topbar";
// AIChatWidget tạm ẩn toàn bộ — học sinh exploit để nhờ AI giải bài.
// import AIChatWidget from "../chat/AIChatWidget";
import PeerChatWidget from "../chat/PeerChatWidget";
import RecordingIndicator from "../monitor/RecordingIndicator";
import ToastContainer from "../ui/ToastContainer";
import { ErrorBoundary } from "../ui/ErrorBoundary";
import FloatingRewardContainer from "../ui/FloatingRewardContainer";
import PerfOverlay from "../ui/PerfOverlay";
import HonourOverlay from "../honour/HonourOverlay";
import ShieldFixAnnouncement from "../announcements/ShieldFixAnnouncement";
import useBalanceRewards from "../../hooks/useBalanceRewards";
import { useKeyboardShortcuts } from "../../hooks/useKeyboardShortcuts";
import { useTimeTracker } from "../../hooks/useTimeTracker";
import { usePresenceReporter } from "../../hooks/usePresenceReporter";
import { useSessionRecorder } from "../../hooks/useSessionRecorder";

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
  const location = useLocation();
  const reduceMotion = useReducedMotion();
  const isRobotRoom = Boolean(matchPath("/robot-arena/:roomId", location.pathname));
  const isVideoWatch = Boolean(matchPath("/materials/videos/:videoId", location.pathname)) && !matchPath("/materials/videos/manage", location.pathname);
  const compactNavigation = isRobotRoom || isVideoWatch;
  const arenaMatch = matchPath("/arena/:id", location.pathname) ?? matchPath("/quiz-arena/:id", location.pathname);
  const arenaId = arenaMatch?.params.id?.toLowerCase();
  const isArenaGame = !!arenaId && arenaId !== "new" && arenaId !== "history";
  const isFullBleedPage = isRobotRoom || isArenaGame || location.pathname.startsWith("/code-lab");
  useKeyboardShortcuts(); // Enable keyboard shortcuts

  const toggleMobileSidebar = useCallback(() => {
    setMobileSidebarOpen((prev) => !prev);
  }, []);

  const closeMobileSidebar = useCallback(() => {
    setMobileSidebarOpen(false);
  }, []);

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
    <>
      <RecordingIndicator active={isRecording} />
      <div className={`flex overflow-hidden bg-background text-foreground transition-colors ${isArenaGame ? "h-dvh" : "h-screen"}`}>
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

        <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
          <div className={compactNavigation ? "shrink-0 lg:hidden" : "contents"}>
            <Topbar onToggleMobileSidebar={toggleMobileSidebar} />
          </div>
          <main
            {...(isFullBleedPage ? {} : { "data-app-scroll-main": true })}
            className={
              isFullBleedPage
                ? "min-h-0 flex-1 overflow-hidden bg-background p-0 transition-colors"
                : isVideoWatch ? "min-h-0 flex-1 overflow-auto bg-background px-3 py-2 transition-colors md:px-4 md:py-3"
                : "min-h-0 flex-1 overflow-auto bg-background p-4 pb-20 transition-colors md:p-6 md:pb-20 lg:p-8 lg:pb-20"
            }
          >
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={location.pathname}
                className={isFullBleedPage ? "h-full" : undefined}
                initial={reduceMotion || isFullBleedPage ? { opacity: 0 } : { opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={reduceMotion || isFullBleedPage ? { opacity: 0 } : { opacity: 0, y: -4 }}
                transition={{ duration: reduceMotion ? 0.1 : 0.18, ease: [0.22, 1, 0.36, 1] }}
              >
                <ErrorBoundary key={location.pathname}>
                  <Outlet />
                </ErrorBoundary>
              </motion.div>
            </AnimatePresence>
          </main>
        </div>

        {/* AIChatWidget đã ẩn — học sinh exploit */}
        <PeerChatWidget compactLauncher={compactNavigation || isArenaGame} />
        <ToastContainer />
        <FloatingRewardContainer />
        <PerfOverlay />
        <HonourOverlay />
        {/* Thông báo một lần về sửa lỗi Khiên bảo vệ chuỗi */}
        <ShieldFixAnnouncement />
      </div>
    </>
  );
}
