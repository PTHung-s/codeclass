import { useState, useMemo, useRef, useEffect } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useQueries, useQuery } from "@tanstack/react-query";
import { useAuthContext } from "../../contexts/AuthContext";
import { useTopbarSlot } from "../../contexts/TopbarSlotContext";
import { useMascot } from "../../contexts/MascotContext";
import { useSeasonalTheme } from "../../contexts/SeasonalThemeContext";
import { isStaff } from "../../lib/roles";
import {
  Activity,
  Bell,
  BookOpen,
  Brain,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Code2,
  Gamepad2,
  Menu,
  MonitorPlay,
  Moon,
  Snowflake,
  Sparkles,
  Sun,
  Trophy,
  Users,
} from "lucide-react";
import { APP_THEMES, nextAppTheme, useDarkMode } from "../../hooks/useDarkMode";
import { useNotifications } from "../../hooks/useNotifications";
import { usePresence, type PresenceStudent } from "../../hooks/usePresence";
import { useMaterialLibrary } from "../../pages/materials/materialLibrary";
import { useVideoLibrary } from "../../pages/materials/learningVideos";
import { getRememberedRouteUrl } from "../../lib/navigationState";
import NotificationDropdown from "../ui/NotificationDropdown";
import ProfileDropdown from "../profile/ProfileDropdown";
import GlobalSearch from "../ui/GlobalSearch";
import { StudentName } from "../ui/StudentName";
import { TopbarMascotAvatar } from "../mascot/TopbarMascotAvatar";
import { TopbarSnackButton } from "../mascot/TopbarSnackButton";
import { UserAvatar } from "../mascot/UserAvatar";
import { WinterHeaderDecor } from "../seasonal/WinterHeaderDecor";
import { cn } from "../../lib/utils";
import api from "../../lib/api";

interface BreadcrumbItem {
  label: string;
  path?: string;
  rememberUrl?: boolean;
  restoreScroll?: boolean;
}

interface ProblemOriginState {
  fromMaterials?: boolean;
  fromPackTitle?: string;
  fromPackPath?: string;
  fromPaperTitle?: string;
  fromPaperPath?: string;
  fromRoadmap?: boolean;
  fromRoadmapStage?: string;
  fromRoadmapTopic?: string;
}

const routeLabels: Record<string, string> = {
  dashboard: "Bảng tin",
  journey: "Hành trình",
  courses: "Khóa học",
  problems: "Thư viện đề bài",
  contests: "Phòng thi",
  exams: "Phòng thi",
  materials: "Tài nguyên",
  videos: "Thư viện video",
  manage: "Quản lý",
  settings: "Cài đặt",
  admin: "Quản trị hệ thống",
  "ai-tools": "Công cụ AI",
  content: "Quản lý nội dung",
  server: "Hiệu năng server",
  "skill-tags": "Duyệt tag kỹ năng",
  "quiz-bank": "Ngân hàng câu hỏi",
  "engine-config": "Cấu hình engine",
  "rec-logs": "Log gợi ý",
  "skill-heatmap": "Bản đồ kỹ năng",
  students: "Học viên",
  lessons: "Bài học",
  grades: "Sổ điểm",
  curriculum: "Nội dung khóa học",
  leaderboard: "Bảng xếp hạng",
  achievements: "Thành tích",
  overview: "Tổng quan",
  reviews: "Nhận xét",
  review: "Xem lại",
  "code-duel": "Code Duel",
  game: "Thi đấu",
  authoring: "Soạn câu hỏi",
  monitor: "Giám sát",
  access: "Quyền truy cập",
  history: "Lịch sử",
  "quiz-arena": "Quiz Arena",
  arena: "Đấu trường",
  "code-lab": "Code Lab",
  projects: "Xưởng dự án",
  "sunlit-harvest": "Thung Lũng Mùa Màng",
  "bug-reports": "Báo lỗi",
  help: "Trợ giúp",
  course: "Khóa học",
  student: "Học viên",
  teacher: "Giáo viên",
  tracking: "Theo dõi",
  edit: "Chỉnh sửa",
  new: "Tạo mới",
  tokens: "Ví & Hộp quà",
  attendance: "Điểm danh",
  "my-attendance": "Điểm danh",
  "student-reports": "Phiếu báo cáo",
  "lesson-notes": "Ghi chú buổi học",
  tuition: "Học phí",
  checklist: "Lộ trình",
  "gamification-settings": "Cấu hình Gamification",
  "adaptive-test": "Bài kiểm tra thích ứng",
  "adaptive-history": "Lịch sử thích ứng",
  quiz: "Bài kiểm tra",
  assignments: "Bài tập",
  "my-assignments": "Bài tập của tôi",
  lesson: "Buổi học",
  video: "Video bài giảng",
  reading: "Tài liệu đọc",
  code: "Thực hành code",
  result: "Kết quả",
  grading: "Chấm bài",
  ranking: "Bảng xếp hạng",
  testcases: "Bộ test",
  take: "Làm bài",
  preview: "Xem trước",
  quests: "Nhiệm vụ",
  games: "Sảnh trò chơi",
  "robot-arena": "Đấu trường robot",
  meet: "Phòng học",
  whiteboard: "Bảng dạy học",
};

function getLabelForSegment(segment: string): string {
  return routeLabels[segment] || segment;
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const breadcrumbResources: Record<string, { endpoint: (id: string) => string; fallback: string }> = {
  courses: { endpoint: (id) => `/courses/${id}`, fallback: "Khóa học" },
  course: { endpoint: (id) => `/courses/${id}`, fallback: "Khóa học" },
  lesson: { endpoint: (id) => `/session-course/lesson/${id}`, fallback: "Buổi học" },
  lessons: { endpoint: (id) => `/lessons/${id}`, fallback: "Bài học" },
  problems: { endpoint: (id) => `/problems/${id}`, fallback: "Bài tập" },
  contests: { endpoint: (id) => `/contests/${id}`, fallback: "Phòng thi" },
  exams: { endpoint: (id) => `/exams/${id}`, fallback: "Phòng thi" },
  arena: { endpoint: (id) => `/arena/${id}`, fallback: "Đấu trường" },
  "quiz-arena": { endpoint: (id) => `/quiz-arena/${id}`, fallback: "Quiz Arena" },
  students: { endpoint: (id) => `/students/${id}`, fallback: "Học viên" },
  "code-duel": { endpoint: (id) => `/code-duel/${id}`, fallback: "Trận Code Duel" },
  "bug-reports": { endpoint: (id) => `/bug-reports/${id}`, fallback: "Báo lỗi" },
  whiteboard: { endpoint: (id) => `/whiteboards/${id}`, fallback: "Bảng dạy học" },
};

function isDynamicResourceSegment(segment: string, parentSegment?: string): boolean {
  if (!parentSegment || !breadcrumbResources[parentSegment]) return false;
  if (UUID_PATTERN.test(segment)) return true;
  return !routeLabels[segment] && segment !== "new" && segment !== "edit" && segment.length >= 3;
}

function entityTitle(data: any, fallback: string): string {
  const value =
    data?.title ||
    data?.name ||
    data?.user?.nickname ||
    data?.user?.fullName ||
    data?.student?.nickname ||
    data?.student?.fullName ||
    data?.fullName ||
    data?.exam?.title ||
    data?.lesson?.title ||
    data?.match?.title ||
    data?.course?.title ||
    data?.problem?.title ||
    data?.arena?.title;
  return typeof value === "string" && value.trim() ? value : fallback;
}

export default function Topbar({
  onToggleMobileSidebar,
}: {
  onToggleMobileSidebar: () => void;
}) {
  const { user } = useAuthContext();
  const topbarSlot = useTopbarSlot();
  const { unreadCount } = useNotifications();
  const { setPlacingSnack } = useMascot();
  const { serverConfig, isWinter, showDecorations, userPref, cycleUserPref } = useSeasonalTheme();
  const { theme, cycleTheme } = useDarkMode();
  const navigate = useNavigate();
  const location = useLocation();
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);

  const pathSegments = location.pathname.split("/").filter(Boolean);
  const searchParams = useMemo(() => new URLSearchParams(location.search), [location.search]);
  const staff = isStaff(user?.role);
  const isAdmin = user?.role === "admin";
  const roleLabel = staff ? "Bảng tin giáo viên" : "Bảng tin học viên";

  const materialId = pathSegments[0] === "materials" && pathSegments[1] !== "videos" ? pathSegments[1] : undefined;
  const videoId =
    pathSegments[0] === "materials" && pathSegments[1] === "videos" && pathSegments[2] && pathSegments[2] !== "manage"
      ? pathSegments[2]
      : undefined;
  const lessonNoteId = pathSegments[0] === "lesson-notes" ? searchParams.get("note") : null;
  const lessonNoteMode = pathSegments[0] === "lesson-notes" ? searchParams.get("mode") : null;
  const adaptiveCourseId =
    (pathSegments[0] === "adaptive-test" || pathSegments[0] === "adaptive-history")
      ? searchParams.get("courseId")
      : null;

  const { data: library } = useMaterialLibrary(Boolean(materialId));
  const { data: videoLibrary } = useVideoLibrary(Boolean(videoId));

  const dynamicSegments = useMemo(
    () =>
      pathSegments.flatMap((segment, index) => {
        const parentSegment = pathSegments[index - 1];
        const resource = breadcrumbResources[parentSegment];
        return resource && isDynamicResourceSegment(segment, parentSegment)
          ? [{ segment, index, resource, parentSegment }]
          : [];
      }),
    [location.pathname],
  );

  const dynamicQueries = useQueries({
    queries: dynamicSegments.map(({ segment, resource }) => ({
      queryKey: ["breadcrumb", resource.endpoint(segment)],
      queryFn: () => api.get(resource.endpoint(segment)).then((response) => response.data),
      staleTime: 60_000,
      retry: false,
    })),
  });

  // Resolve parent course for /lessons/:lessonId[/quiz] and /adaptive-*(?courseId=...)
  const lessonQueryData = useMemo(() => {
    const idx = dynamicSegments.findIndex((item) => item.parentSegment === "lessons");
    return idx >= 0 ? dynamicQueries[idx]?.data : undefined;
  }, [dynamicSegments, dynamicQueries]);
  const parentCourseId: string | undefined =
    lessonQueryData?.courseId || adaptiveCourseId || undefined;

  const { data: parentCourseData } = useQuery({
    queryKey: ["breadcrumb", `/courses/${parentCourseId}`],
    queryFn: () => api.get(`/courses/${parentCourseId}`).then((r) => r.data),
    enabled: Boolean(parentCourseId),
    staleTime: 60_000,
    retry: false,
  });

  const { data: lessonNoteData } = useQuery<{ title?: string }>({
    queryKey: ["lesson-note", user?.id, lessonNoteId],
    queryFn: () => api.get(`/lesson-notes/${encodeURIComponent(lessonNoteId!)}`).then((r) => r.data),
    enabled: Boolean(lessonNoteId && user && lessonNoteMode !== "new"),
    staleTime: 60_000,
    retry: false,
  });

  const resolvedNames = useMemo(() => {
    const names = new Map<string, string>();
    dynamicSegments.forEach(({ segment, resource }, index) => {
      names.set(segment, entityTitle(dynamicQueries[index]?.data, resource.fallback));
    });
    return names;
  }, [dynamicSegments, dynamicQueries]);

  const problemOrigin = (location.state as ProblemOriginState | null) ?? null;

  const breadcrumbs = useMemo<BreadcrumbItem[]>(() => {
    const segments = pathSegments;
    if (segments.length === 0) return [];

    // 1. /lessons/:lessonId[/quiz] -> Khóa học > <Course> > <Lesson> [> Bài kiểm tra]
    if (segments[0] === "lessons" && segments[1]) {
      const lessonId = segments[1];
      const crumbs: BreadcrumbItem[] = [{ label: "Khóa học", path: "/courses" }];
      if (parentCourseId) {
        crumbs.push({
          label: entityTitle(parentCourseData, "Khóa học"),
          path: `/courses/${parentCourseId}/curriculum`,
        });
      }
      crumbs.push({
        label: resolvedNames.get(lessonId) || "Bài học",
        path: `/lessons/${lessonId}`,
        rememberUrl: false,
      });
      if (segments[2]) {
        crumbs.push({ label: getLabelForSegment(segments[2]), path: "/" + segments.join("/") });
      }
      return crumbs;
    }

    // 2. /adaptive-test or /adaptive-history with ?courseId=...
    if ((segments[0] === "adaptive-test" || segments[0] === "adaptive-history") && adaptiveCourseId) {
      return [
        { label: "Khóa học", path: "/courses" },
        {
          label: entityTitle(parentCourseData, "Khóa học"),
          path: `/courses/${adaptiveCourseId}/curriculum`,
        },
        { label: getLabelForSegment(segments[0]), path: "/" + segments[0] },
      ];
    }

    // 3. /courses/:courseId[/curriculum|/tracking|/edit]
    if (segments[0] === "courses" && segments[1] && segments[1] !== "new") {
      const courseId = segments[1];
      const courseTitle = resolvedNames.get(courseId) || "Khóa học";
      const sub = segments[2];
      const crumbs: BreadcrumbItem[] = [
        { label: "Khóa học", path: "/courses" },
        { label: courseTitle, path: `/courses/${courseId}/curriculum` },
      ];
      if (sub && sub !== "curriculum") {
        crumbs.push({ label: getLabelForSegment(sub), path: "/" + segments.join("/") });
      }
      return crumbs;
    }

    // 4. /course/:courseId[/lesson/:lessonId[/(video|reading|code|quiz)]]
    if (segments[0] === "course" && segments[1]) {
      const courseId = segments[1];
      const crumbs: BreadcrumbItem[] = [
        { label: "Khóa học", path: "/courses" },
        { label: resolvedNames.get(courseId) || "Khóa học", path: `/course/${courseId}` },
      ];
      if (segments[2] === "lesson" && segments[3]) {
        const lessonId = segments[3];
        crumbs.push({
          label: resolvedNames.get(lessonId) || "Buổi học",
          path: `/course/${courseId}/lesson/${lessonId}`,
        });
        if (segments[4]) {
          crumbs.push({ label: getLabelForSegment(segments[4]), path: "/" + segments.join("/") });
        }
      }
      return crumbs;
    }

    // 5. /teacher/course/:courseId/lesson/:lessonId & /teacher/skill-heatmap
    if (segments[0] === "teacher") {
      if (segments[1] === "course" && segments[2] && segments[3] === "lesson" && segments[4]) {
        const courseId = segments[2];
        const lessonId = segments[4];
        return [
          { label: "Khóa học", path: "/courses" },
          { label: resolvedNames.get(courseId) || "Khóa học", path: `/course/${courseId}` },
          { label: resolvedNames.get(lessonId) || "Buổi học", path: `/course/${courseId}/lesson/${lessonId}` },
          { label: "Chuẩn bị buổi học" },
        ];
      }
      if (segments[1] === "skill-heatmap") {
        return [{ label: getLabelForSegment("skill-heatmap"), path: "/teacher/skill-heatmap" }];
      }
    }

    // 6. /problems/:problemId opened from Materials
    if (segments[0] === "problems" && segments[1] && segments[1] !== "new" && !segments[2] && problemOrigin?.fromMaterials) {
      const crumbs: BreadcrumbItem[] = [{ label: "Tài nguyên", path: "/materials" }];
      if (problemOrigin.fromPackPath && problemOrigin.fromPackTitle) {
        crumbs.push({ label: problemOrigin.fromPackTitle, path: problemOrigin.fromPackPath });
      }
      if (problemOrigin.fromPaperPath && problemOrigin.fromPaperTitle) {
        crumbs.push({
          label: problemOrigin.fromPaperTitle,
          path: problemOrigin.fromPaperPath,
          rememberUrl: false,
        });
      }
      crumbs.push({ label: resolvedNames.get(segments[1]) || "Bài tập" });
      return crumbs;
    }

    // 6b. /problems/:problemId opened from Roadmap (/checklist)
    if (segments[0] === "problems" && segments[1] && segments[1] !== "new" && !segments[2] && problemOrigin?.fromRoadmap) {
      const crumbs: BreadcrumbItem[] = [{ label: "Lộ trình", path: "/checklist" }];
      if (problemOrigin.fromRoadmapStage) {
        crumbs.push({ label: problemOrigin.fromRoadmapStage });
      }
      if (problemOrigin.fromRoadmapTopic) {
        crumbs.push({ label: problemOrigin.fromRoadmapTopic });
      }
      crumbs.push({ label: resolvedNames.get(segments[1]) || "Bài tập" });
      return crumbs;
    }

    // 7. /lesson-notes with ?note= / ?mode=
    if (segments[0] === "lesson-notes") {
      if (lessonNoteMode === "new") {
        return [
          { label: "Ghi chú buổi học", path: "/lesson-notes" },
          { label: "Ghi chú mới" },
        ];
      }
      if (lessonNoteId) {
        const noteLabel = lessonNoteData?.title || "Ghi chú";
        if (lessonNoteMode === "edit") {
          return [
            { label: "Ghi chú buổi học", path: "/lesson-notes" },
            { label: noteLabel, path: `/lesson-notes?note=${encodeURIComponent(lessonNoteId)}`, rememberUrl: false },
            { label: "Chỉnh sửa" },
          ];
        }
        return [
          { label: "Ghi chú buổi học", path: "/lesson-notes" },
          { label: noteLabel },
        ];
      }
      return [{ label: "Ghi chú buổi học", path: "/lesson-notes" }];
    }

    // 8. /robot-arena[/:roomId] -> Sảnh trò chơi > Đấu trường robot [> Phòng đấu]
    if (segments[0] === "robot-arena") {
      const crumbs: BreadcrumbItem[] = [
        { label: "Sảnh trò chơi", path: "/games" },
        { label: "Đấu trường robot", path: "/robot-arena" },
      ];
      if (segments[1]) {
        crumbs.push({ label: "Phòng đấu" });
      }
      return crumbs;
    }

    // 9. /arena/:id/review and /quiz-arena/:id/review -> Arena > Lịch sử > Xem lại
    if ((segments[0] === "arena" || segments[0] === "quiz-arena") && segments[2] === "review") {
      const isQuiz = segments[0] === "quiz-arena";
      return [
        { label: getLabelForSegment(segments[0]), path: `/${segments[0]}` },
        {
          label: "Lịch sử",
          path: isQuiz ? "/quiz-arena/history?type=quiz" : "/arena/history",
          rememberUrl: !isQuiz,
        },
        { label: "Xem lại" },
      ];
    }

    // 10. /exams/:examId/... -> smart exam parent link for staff vs student
    if (segments[0] === "exams" && segments[1] && segments[1] !== "new") {
      const examId = segments[1];
      const sub = segments[2];
      const examTitle = resolvedNames.get(examId) || "Phòng thi";
      const crumbs: BreadcrumbItem[] = [{ label: "Phòng thi", path: "/exams" }];
      if (!sub) {
        crumbs.push({ label: examTitle, path: `/exams/${examId}` });
        return crumbs;
      }
      const examParentPath =
        staff && sub !== "edit"
          ? `/exams/${examId}/edit`
          : !staff && sub === "ranking"
            ? `/exams/${examId}/result`
            : `/exams/${examId}`;
      crumbs.push({ label: examTitle, path: examParentPath, rememberUrl: false });
      crumbs.push({ label: getLabelForSegment(sub), path: "/" + segments.join("/") });
      return crumbs;
    }

    // 11. /code-duel/dashboard & /code-duel/:id/access
    if (segments[0] === "code-duel") {
      if (segments[1] === "dashboard") {
        return [
          { label: "Code Duel", path: "/code-duel" },
          { label: "Bảng điều khiển", path: "/code-duel/dashboard" },
        ];
      }
      if (segments[1] && segments[1] !== "new" && segments[2] === "access") {
        const matchId = segments[1];
        return [
          { label: "Code Duel", path: "/code-duel" },
          { label: resolvedNames.get(matchId) || "Trận Code Duel", path: `/code-duel/${matchId}`, rememberUrl: false },
          { label: "Giám sát", path: `/code-duel/${matchId}/monitor`, rememberUrl: false },
          { label: "Quyền truy cập" },
        ];
      }
    }

    // 12. /students/:studentId -> non-clickable "Học viên" + student name
    if (segments[0] === "students" && segments[1]) {
      return [
        { label: "Học viên" },
        { label: resolvedNames.get(segments[1]) || "Học viên" },
      ];
    }

    // Default generic builder (handles /materials/..., /problems/..., /bug-reports/..., /admin/..., etc.)
    const crumbs: BreadcrumbItem[] = [];
    for (let i = 0; i < segments.length; i++) {
      const segment = segments[i];
      const parentSegment = segments[i - 1];
      const path = "/" + segments.slice(0, i + 1).join("/");

      if (materialId && segments[2] === "papers" && i === 2) {
        continue;
      } else if (materialId && segments[2] === "papers" && i === 3) {
        const collection = library?.collections.find((item) => item.slug === materialId || item.id === materialId);
        const paper = collection?.items.find((item) => item.id === segment);
        crumbs.push({ label: paper?.title || "Đọc đề", path });
      } else if (materialId && parentSegment === "materials") {
        const collection = library?.collections.find((item) => item.slug === materialId || item.id === materialId);
        const material = library?.materials.find((item) => item.id === materialId);
        crumbs.push({ label: collection?.title || material?.title || "Chi tiết", path });
      } else if (videoId && parentSegment === "videos" && segment === videoId) {
        const video = videoLibrary?.videos.find((item) => item.id === videoId);
        crumbs.push({ label: video?.title || "Video", path });
      } else if (segment === "admin" && i === 0 && segments.length > 1 && !isAdmin) {
        crumbs.push({ label: getLabelForSegment(segment) });
      } else if (isDynamicResourceSegment(segment, parentSegment)) {
        crumbs.push({ label: resolvedNames.get(segment) || "Chi tiết", path });
      } else if (segment === "new" || segment === "edit") {
        crumbs.push({ label: segment === "new" ? "Tạo mới" : "Chỉnh sửa", path });
      } else {
        crumbs.push({ label: getLabelForSegment(segment), path });
      }
    }
    return crumbs;
  }, [
    location.pathname,
    resolvedNames,
    library,
    videoLibrary,
    materialId,
    videoId,
    parentCourseId,
    parentCourseData,
    adaptiveCourseId,
    problemOrigin,
    lessonNoteId,
    lessonNoteMode,
    lessonNoteData,
    staff,
    isAdmin,
  ]);

  const activePageTitle = breadcrumbs.length > 0 ? breadcrumbs[breadcrumbs.length - 1].label : roleLabel;
  useEffect(() => {
    document.title = activePageTitle ? `${activePageTitle} — CodeClass` : "CodeClass";
  }, [activePageTitle]);

  const handleCrumbClick = (crumb: BreadcrumbItem) => {
    if (!crumb.path) return;
    const target = crumb.rememberUrl === false ? crumb.path : getRememberedRouteUrl(crumb.path, user?.id);
    navigate(target, { state: { restoreScroll: crumb.restoreScroll !== false } });
  };

  // Nearest clickable ancestor for compact mobile back button (< sm)
  const mobileParentCrumb = useMemo(() => {
    for (let i = breadcrumbs.length - 2; i >= 0; i--) {
      if (breadcrumbs[i].path) return breadcrumbs[i];
    }
    return null;
  }, [breadcrumbs]);
  const showMobileStudentBack = breadcrumbs.length > 1 && !mobileParentCrumb && pathSegments[0] === "students";

  return (
    <header
      className={cn(
        "relative z-30 flex h-12 shrink-0 items-center justify-between gap-1.5 overflow-visible border-b border-border bg-card/95 px-2.5 backdrop-blur-sm transition-colors sm:gap-2 sm:px-3 md:gap-3 md:px-4",
        isWinter && showDecorations && "winter-fairy-lights",
      )}
    >
      <WinterHeaderDecor />
      <div className="relative z-20 flex min-w-0 flex-1 items-center gap-1.5 sm:gap-2">
        <button
          type="button"
          onClick={onToggleMobileSidebar}
          className="-ml-1 inline-flex size-8 shrink-0 items-center justify-center rounded-[7px] text-muted-foreground hover:bg-muted hover:text-foreground lg:hidden"
          aria-label="Mở menu"
        >
          <Menu className="size-4" />
        </button>

        {/* Mobile back button when inside nested routes */}
        {(mobileParentCrumb || showMobileStudentBack) && (
          <button
            type="button"
            onClick={() => {
              if (mobileParentCrumb) {
                handleCrumbClick(mobileParentCrumb);
              } else if (window.history.length > 1) {
                navigate(-1);
              } else {
                navigate("/dashboard");
              }
            }}
            className="inline-flex size-8 shrink-0 items-center justify-center rounded-[7px] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground sm:hidden"
            aria-label={mobileParentCrumb ? `Quay lại ${mobileParentCrumb.label}` : "Quay lại"}
            title={mobileParentCrumb ? mobileParentCrumb.label : "Quay lại"}
          >
            <ChevronLeft className="size-4" />
          </button>
        )}

        {/* Breadcrumb */}
        <nav aria-label="Breadcrumb" className="hidden min-w-0 shrink sm:block">
          <ol className="flex min-w-0 items-center gap-1 text-[13px]">
            {breadcrumbs.length === 0 ? (
              <li>
                <h1 className="whitespace-nowrap font-semibold text-foreground">{roleLabel}</h1>
              </li>
            ) : (
              breadcrumbs.map((crumb, i) => {
                const isLast = i === breadcrumbs.length - 1;
                return (
                  <li key={`${crumb.path ?? crumb.label}-${i}`} className="flex min-w-0 items-center gap-1">
                    {i > 0 && <ChevronRight className="size-3.5 shrink-0 text-muted-foreground/50" />}
                    {isLast ? (
                      <h1 className="max-w-[260px] truncate font-semibold text-foreground lg:max-w-[340px]">{crumb.label}</h1>
                    ) : crumb.path ? (
                      <button
                        type="button"
                        onClick={() => handleCrumbClick(crumb)}
                        className="max-w-[140px] truncate rounded px-1 py-0.5 font-medium text-muted-foreground transition-colors hover:bg-muted/70 hover:text-foreground md:max-w-[200px]"
                      >
                        {crumb.label}
                      </button>
                    ) : (
                      <span className="max-w-[140px] truncate font-medium text-muted-foreground/80">
                        {crumb.label}
                      </span>
                    )}
                  </li>
                );
              })
            )}
          </ol>
        </nav>

        {/* Page-specific inline metadata slot (stats, counts, status pills) */}
        <div
          ref={topbarSlot?.setMetaEl}
          className="hidden min-w-0 items-center gap-1.5 truncate border-l border-border pl-2.5 text-xs text-muted-foreground empty:hidden xl:flex"
        />

        {/* Mobile title */}
        <span className="truncate text-sm font-semibold text-foreground sm:hidden">
          {breadcrumbs.length > 0 ? breadcrumbs[breadcrumbs.length - 1].label : roleLabel}
        </span>
      </div>

      <div className="relative z-20 flex shrink-0 items-center gap-0.5 sm:gap-1.5">
        {/* Page-specific primary action buttons slot */}
        <div
          ref={topbarSlot?.setActionsEl}
          className="hidden shrink-0 items-center gap-1.5 border-r border-border pr-2 empty:hidden lg:flex"
        />

        <GlobalSearch compact={Boolean(topbarSlot?.hasActions)} />

        {/* Staff online students indicator (replaces floating bottom-right widget) */}
        {staff && <TopbarPresenceButton />}

        {/* Celebratory Journey Recap shortcut button for students */}
        {!staff && user && (
          <Link
            to="/journey"
            aria-label="Hành trình CodeClass"
            title="Hành trình CodeClass của em"
            className={cn(
              "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-2.5 text-xs font-semibold transition-all active:scale-95 sm:px-3",
              location.pathname.startsWith("/journey")
                ? "border-primary bg-primary text-primary-foreground shadow-sm"
                : "border-amber-500/35 bg-gradient-to-r from-amber-500/15 via-rose-500/10 to-primary/15 text-foreground hover:border-amber-500/60 hover:shadow-sm",
            )}
          >
            <Sparkles
              className={cn(
                "size-3.5 shrink-0",
                location.pathname.startsWith("/journey") ? "text-amber-200" : "text-amber-500",
              )}
            />
            <span className="hidden whitespace-nowrap sm:inline">Hành trình</span>
          </Link>
        )}

        {/* One-click seasonal Winter/Christmas toggle when admin enables it */}
        {serverConfig.activeTheme === "winter_christmas" && (
          <button
            type="button"
            onClick={cycleUserPref}
            aria-label={
              userPref === "auto"
                ? "Lễ hội: Đầy đủ (bấm để tắt tuyết)"
                : userPref === "minimal"
                  ? "Lễ hội: Tĩnh (bấm để tắt)"
                  : "Lễ hội: Đang tắt (bấm để bật)"
            }
            title={
              userPref === "auto"
                ? "Mùa đông: Đầy đủ hiệu ứng (bấm để tắt tuyết rơi)"
                : userPref === "minimal"
                  ? "Mùa đông: Tĩnh không tuyết (bấm để tắt hẳn)"
                  : "Đang tắt giao diện mùa đông (bấm để bật lại)"
            }
            className={cn(
              "inline-flex size-8 items-center justify-center rounded-[7px] transition-colors hover:bg-muted active:scale-95",
              userPref === "auto"
                ? "text-sky-600 dark:text-sky-300"
                : userPref === "minimal"
                  ? "text-primary"
                  : "text-muted-foreground/60 hover:text-foreground",
            )}
          >
            <Snowflake className={cn("size-4", userPref === "off" && "opacity-55")} />
          </button>
        )}

        {/* One-click theme cycler: light -> dark -> warm */}
        {(() => {
          const currentLabel = APP_THEMES.find((t) => t.id === theme)?.label ?? "Sáng";
          const nextLabel = APP_THEMES.find((t) => t.id === nextAppTheme(theme))?.label ?? "Tối";
          return (
            <button
              type="button"
              onClick={cycleTheme}
              aria-label={`Giao diện ${currentLabel}, bấm để chuyển sang ${nextLabel}`}
              title={`Giao diện: ${currentLabel} (bấm để chuyển sang ${nextLabel})`}
              className="inline-flex size-8 items-center justify-center rounded-[7px] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground active:scale-95"
            >
              {theme === "dark" ? (
                <Moon className="size-4" />
              ) : theme === "warm" ? (
                <BookOpen className="size-4" />
              ) : (
                <Sun className="size-4" />
              )}
            </button>
          );
        })()}

        {/* Quick Mochi snack tray (click or drag to drop onto the page) */}
        <TopbarSnackButton
          onOpen={() => {
            setNotifOpen(false);
            setProfileOpen(false);
          }}
        />

        {/* Notification bell */}
        <div className="relative">
          <button
            type="button"
            onClick={() => {
              setPlacingSnack(null);
              setProfileOpen(false);
              setNotifOpen((v) => !v);
            }}
            className="relative inline-flex size-8 items-center justify-center rounded-[7px] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            aria-label="Thông báo"
            title="Thông báo"
          >
            <Bell className="size-4" />
            {unreadCount > 0 && (
              <span className="absolute right-0.5 top-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-destructive px-1 text-[9px] font-bold text-destructive-foreground ring-2 ring-card">
                {unreadCount > 99 ? "99+" : unreadCount}
              </span>
            )}
          </button>
          <NotificationDropdown open={notifOpen} onClose={() => setNotifOpen(false)} />
        </div>

        {/* Profile avatar + menu (includes Mochi wardrobe, Settings & Logout) */}
        <div className="relative ml-1.5 flex items-center overflow-visible">
          <TopbarMascotAvatar
            unreadCount={unreadCount}
            size={34}
            expanded={profileOpen}
            onClick={() => {
              setPlacingSnack(null);
              setNotifOpen(false);
              setProfileOpen((v) => !v);
            }}
          />
          <ProfileDropdown open={profileOpen} onClose={() => setProfileOpen(false)} />
        </div>
      </div>
    </header>
  );
}

const STATUS_DOT = {
  online: "bg-emerald-500",
  idle: "bg-amber-500",
  away: "bg-rose-500",
  offline: "bg-muted-foreground/50",
} as const;

const ACTIVITY_ICON: Record<string, typeof Code2> = {
  problem: Code2,
  problems: Code2,
  lesson: BookOpen,
  course: BookOpen,
  quiz: Brain,
  arena: Gamepad2,
  assignment: ClipboardList,
  assignments: ClipboardList,
  leaderboard: Trophy,
  dashboard: Activity,
  monitor: MonitorPlay,
};

function timeAgo(ts: number, now: number) {
  const s = Math.max(0, Math.round((now - ts) / 1000));
  if (s < 5) return "vừa xong";
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}ph`;
  return `${Math.floor(m / 60)}h`;
}

function TopbarPresenceButton() {
  const { user } = useAuthContext();
  const students = usePresence();
  const { registerPeers, awayLabel, presence } = useMascot();
  const [open, setOpen] = useState(false);
  const [now, setNow] = useState(Date.now());
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const peers = students
      .filter((s) => s.status === "online" && Boolean(s.selectedMascot))
      .map((s) => ({ id: s.userId, skin: s.selectedMascot!, name: s.nickname || s.fullName }));
    registerPeers("presence", peers);
    return () => registerPeers("presence", []);
  }, [registerPeers, students]);

  useEffect(() => {
    if (!open) return;
    const t = setInterval(() => setNow(Date.now()), 3000);
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      clearInterval(t);
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const onlineCount = students.filter((s) => s.status === "online").length;
  const idleCount = students.filter((s) => s.status === "idle").length;
  const awayCount = students.filter((s) => s.status === "away").length;

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        title="Học sinh đang trực tuyến"
        aria-label={`${onlineCount} học sinh đang trực tuyến`}
        className={cn(
          "inline-flex h-8 items-center gap-1.5 rounded-[7px] border px-2 text-xs font-medium transition-colors",
          open
            ? "border-primary/30 bg-primary/10 text-primary"
            : "border-transparent text-muted-foreground hover:bg-muted hover:text-foreground",
        )}
      >
        <span className={cn("size-1.5 rounded-full", onlineCount > 0 ? "bg-emerald-500" : "bg-muted-foreground/40")} />
        <Users className="size-3.5" />
        <span className="tabular-nums">{onlineCount}</span>
      </button>

      {open && (
        <div className="dropdown-in fixed inset-x-3 top-14 z-50 mx-auto max-w-[20rem] overflow-hidden rounded-xl border border-border bg-popover text-popover-foreground shadow-lg sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mx-0 sm:mt-1.5 sm:w-72">
          <div className="flex items-center justify-between border-b border-border px-3 py-2">
            <span className="text-xs font-semibold">Học sinh trực tuyến</span>
            <div className="flex items-center gap-2 text-[10px] text-muted-foreground">
              <span className="inline-flex items-center gap-1">
                <span className="size-1.5 rounded-full bg-emerald-500" /> {onlineCount}
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="size-1.5 rounded-full bg-amber-500" /> {idleCount}
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="size-1.5 rounded-full bg-rose-500" /> {awayCount}
              </span>
            </div>
          </div>

          <div className="max-h-64 overflow-y-auto p-1.5">
            {students.length === 0 ? (
              <p className="py-6 text-center text-xs text-muted-foreground">Chưa có học sinh online</p>
            ) : (
              students.map((s) => (
                <PresenceRow
                  key={s.userId}
                  student={s}
                  now={now}
                  hideMascot={s.userId === user?.id && (Boolean(awayLabel) || presence === "outside")}
                />
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function PresenceRow({ student, now, hideMascot = false }: { student: PresenceStudent; now: number; hideMascot?: boolean }) {
  const ActivityIcon = ACTIVITY_ICON[student.activityType] || Activity;
  const dotCls = STATUS_DOT[student.status] || STATUS_DOT.offline;

  return (
    <div className="flex items-center gap-2 rounded-lg px-2 py-1.5 transition-colors hover:bg-muted/60">
      <span className="relative shrink-0 overflow-visible">
        <UserAvatar
          name={student.fullName}
          avatarUrl={student.avatarUrl}
          mascotId={hideMascot ? "" : student.selectedMascot}
          frameId={student.selectedFrame}
          frameRim={student.selectedFrameRim}
          frameMood={student.selectedFrameMood}
          size={28}
        />
        <span className={cn("absolute -bottom-0.5 -right-0.5 z-30 size-2.5 rounded-full border-2 border-popover", dotCls)} />
      </span>
      <div className="min-w-0 flex-1">
        <StudentName fullName={student.fullName} nickname={student.nickname} primaryClassName="text-xs font-medium leading-tight" />
        <p className="flex items-center gap-1 truncate text-[10px] text-muted-foreground">
          <ActivityIcon className="size-2.5 shrink-0" />
          <span className="truncate">{student.activityLabel}</span>
        </p>
      </div>
      <span className="shrink-0 text-[10px] tabular-nums text-muted-foreground">{timeAgo(student.lastActiveAt, now)}</span>
    </div>
  );
}
