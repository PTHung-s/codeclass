import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import {
  Archive,
  ArrowRight,
  BookOpen,
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  FlaskConical,
  Loader2,
  Plus,
  Search,
  X,
} from "lucide-react";
import {
  getCourseTrackMeta,
  getStructuredCourseSlug,
  stripCourseMetaMarkers,
} from "../../lib/courseExperience";
import { ErrorState } from "../../components/ui/StateViews";
import { Button } from "../../components/ui/button";
import { Card } from "../../components/ui/card";
import { Input } from "../../components/ui/input";
import { Skeleton } from "../../components/ui/skeleton";
import { CourseStatusBadge } from "../../components/courses/CourseStatusBadge";
import { useAuthContext } from "../../contexts/AuthContext";
import { TopbarActions, TopbarMeta } from "../../contexts/TopbarSlotContext";
import { usePersistedState } from "../../hooks/usePersistedState";
import { hasRole, isStaff } from "../../lib/roles";
import { useConfirmContext } from "../../hooks/useConfirm";
import { useToast } from "../../hooks/useToast";
import { cn } from "../../lib/utils";
import api from "../../lib/api";
import { getCourseCoverUrl } from "../../lib/courseCovers";

const STATUS_OPTIONS = [
  { value: "current", label: "Đang mở" },
  { value: "draft", label: "Bản nháp" },
  { value: "archived", label: "Đã lưu trữ" },
  { value: "all", label: "Tất cả" },
] as const;

const COVER_GRADIENTS = [
  "from-zinc-900 via-blue-950 to-zinc-950",
  "from-zinc-900 via-indigo-950 to-zinc-950",
  "from-zinc-900 via-emerald-950 to-zinc-950",
  "from-zinc-900 via-amber-950 to-zinc-950",
  "from-zinc-900 via-sky-950 to-zinc-950",
];

const PAGE_SIZE = 24;

export default function CourseList() {
  const { user } = useAuthContext();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const confirm = useConfirmContext();
  const toast = useToast();

  const staff = isStaff(user?.role);
  const canCreate = hasRole(user?.role, "admin", "teacher");

  const [search, setSearch] = usePersistedState("courses:search", "");
  const [statusFilter, setStatusFilter] = usePersistedState("courses:statusFilter", "current");
  const [page, setPage] = usePersistedState("courses:page", 1);

  const effectiveStatus = staff ? statusFilter : "active";

  const { data, isLoading, isFetching, isError, refetch } = useQuery<{
    courses: any[];
    total: number;
    totalPages: number;
  }>({
    queryKey: ["courses", search, effectiveStatus, page],
    placeholderData: (prev) => prev,
    queryFn: () =>
      api
        .get("/courses", {
          params: {
            search: search || undefined,
            status: effectiveStatus,
            page,
            limit: PAGE_SIZE,
          },
        })
        .then((r) => {
          if (Array.isArray(r.data)) {
            return { courses: r.data, total: r.data.length, totalPages: 1 };
          }
          return {
            courses: Array.isArray(r.data?.courses) ? r.data.courses : [],
            total: typeof r.data?.total === "number" ? r.data.total : 0,
            totalPages: Math.max(1, r.data?.totalPages || 1),
          };
        }),
  });

  const courses = [...(data?.courses ?? [])].sort((a, b) => {
    const oa = getCourseTrackMeta(a).order;
    const ob = getCourseTrackMeta(b).order;
    if (oa !== ob) return oa - ob;
    return 0;
  });
  const total = data?.total ?? 0;
  const totalPages = data?.totalPages ?? 1;

  const trackCourseBySlug = new Map<string, any>();
  for (const c of courses) {
    const s = getStructuredCourseSlug(c);
    if (s && !trackCourseBySlug.has(s)) trackCourseBySlug.set(s, c);
  }
  const showRoadmapStrip =
    !search.trim() &&
    (!staff || statusFilter === "current" || statusFilter === "all") &&
    trackCourseBySlug.size >= 2;

  const archiveMutation = useMutation({
    mutationFn: (id: string) => api.delete(`/courses/${id}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["courses"] });
      toast.success({ title: "Đã lưu trữ", message: "Khóa học đã được ẩn khỏi danh sách đang dùng." });
    },
    onError: (err: any) => {
      toast.error({
        title: "Không lưu trữ được",
        message: err.response?.data?.error || "Vui lòng thử lại.",
      });
    },
  });

  const statusMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) => api.patch(`/courses/${id}`, { status }),
    onSuccess: (_res, { status }) => {
      qc.invalidateQueries({ queryKey: ["courses"] });
      const label = status === "active" ? "Đã kích hoạt" : status === "draft" ? "Đã chuyển về nháp" : "Đã lưu trữ";
      toast.success({
        title: label,
        message: status === "active" ? "Học sinh có thể thấy khóa học này." : "Khóa học đã được cập nhật trạng thái.",
      });
    },
    onError: (err: any) => {
      toast.error({ title: "Không cập nhật được", message: err.response?.data?.error || "Vui lòng thử lại." });
    },
  });

  const createSessionCourse = useMutation({
    mutationFn: () =>
      api
        .post("/courses", {
          title: "Lập trình thi đấu nhập môn",
          description:
            "Khóa học theo buổi — giáo viên thêm từng buổi sau khi dạy, học sinh hoàn thành quiz để mở khóa buổi tiếp theo.",
          kind: "session",
          visibility: "private",
        })
        .then((r) => r.data),
    onSuccess: (course) => {
      qc.invalidateQueries({ queryKey: ["courses"] });
      toast.success({
        title: "Đã tạo",
        message: "Khóa học lập trình thi đấu đã được tạo. Mở nó để thêm buổi học đầu tiên.",
      });
      navigate(`/course/${course.id}`);
    },
    onError: (err: any) => {
      toast.error({ title: "Không tạo được", message: err.response?.data?.error || "Vui lòng thử lại." });
    },
  });

  const activeStatusLabel = STATUS_OPTIONS.find((o) => o.value === statusFilter)?.label ?? "Đang mở";
  const hasActiveFilter = Boolean(search.trim()) || (staff && statusFilter !== "current" && statusFilter !== "all");

  return (
    <div className="mx-auto max-w-[1440px] space-y-4">
      <TopbarMeta>
        <span className="inline-flex items-center gap-2 whitespace-nowrap text-xs tabular-nums text-muted-foreground">
          <span>
            <strong className="font-semibold text-foreground">{total.toLocaleString("vi-VN")}</strong> khóa học
          </span>
          {staff && (
            <>
              <span className="opacity-35">·</span>
              <span>{activeStatusLabel}</span>
            </>
          )}
          {totalPages > 1 && (
            <>
              <span className="opacity-35">·</span>
              <span>
                Trang {page}/{totalPages}
              </span>
            </>
          )}
        </span>
      </TopbarMeta>

      {canCreate && (
        <TopbarActions className="justify-end">
          <Button
            variant="outline"
            size="sm"
            onClick={() => createSessionCourse.mutate()}
            disabled={createSessionCourse.isPending}
            className="h-8 gap-1.5 rounded-md px-2.5 text-xs"
          >
            {createSessionCourse.isPending ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <FlaskConical className="h-3.5 w-3.5" />
            )}
            Tạo khóa thi đấu
          </Button>
          <Button size="sm" onClick={() => navigate("/courses/new")} className="h-8 gap-1.5 rounded-md px-3 text-xs">
            <Plus className="h-3.5 w-3.5" />
            Tạo khóa học
          </Button>
        </TopbarActions>
      )}

      {/* Toolbar: underline status tabs (staff) + inline search */}
      {(staff || courses.length > 0 || search) && (
        <div
          className={cn(
            "flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between",
            staff && "border-b border-border",
          )}
        >
          {staff ? (
            <nav className="-mb-px flex items-center gap-1 overflow-x-auto no-scrollbar" aria-label="Trạng thái khóa học">
              {STATUS_OPTIONS.map((option) => {
                const active = statusFilter === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    onClick={() => {
                      setStatusFilter(option.value);
                      setPage(1);
                    }}
                    className={cn(
                      "inline-flex shrink-0 items-center border-b-2 px-3 py-2.5 text-xs font-medium transition-colors focus:outline-none focus-visible:rounded-t-md focus-visible:ring-2 focus-visible:ring-ring/40 sm:text-[13px]",
                      active
                        ? "border-primary text-foreground"
                        : "border-transparent text-muted-foreground hover:border-border hover:text-foreground",
                    )}
                  >
                    {option.label}
                  </button>
                );
              })}
            </nav>
          ) : (
            <p className="text-xs text-muted-foreground tabular-nums">
              {total > 0 ? `${total.toLocaleString("vi-VN")} khóa học đang mở` : ""}
            </p>
          )}

          <div className={cn("flex items-center gap-2", staff && "pb-2 sm:pb-1.5")}>
            {isFetching && !isLoading && <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-muted-foreground" />}
            <div className="relative min-w-[200px] flex-1 sm:w-64 sm:flex-none" role="search">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              <label htmlFor="course-search" className="sr-only">
                Tìm kiếm khóa học
              </label>
              <Input
                id="course-search"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Tìm kiếm khóa học..."
                className="h-8 pl-8 pr-7 text-xs"
              />
              {search && (
                <button
                  type="button"
                  aria-label="Xóa tìm kiếm"
                  onClick={() => {
                    setSearch("");
                    setPage(1);
                  }}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {showRoadmapStrip && (
        <div className="grid gap-3 rounded-xl border border-border bg-card p-3.5 shadow-card md:grid-cols-2">
          {[
            {
              label: "Nhánh Python (Tư duy nền tảng)",
              tone: "text-emerald-700 dark:text-emerald-300",
              dot: "bg-emerald-500",
              steps: [
                { slug: "python-co-ban", short: "1. Python Cơ Bản" },
                { slug: "tu-duy-thuat-toan-co-ban", short: "2. Tư Duy Thuật Toán" },
              ],
            },
            {
              label: "Nhánh C++17 (Lập trình thi đấu)",
              tone: "text-sky-700 dark:text-sky-300",
              dot: "bg-sky-500",
              steps: [
                { slug: "cpp-co-ban", short: "1. C++ Cơ Bản" },
                { slug: "lap-trinh-thi-dau-nhap-mon", short: "2. LTTĐ Nhập Môn" },
                { slug: "cau-truc-du-lieu-va-do-thi", short: "3. CTDL & Đồ Thị" },
                { slug: "thuat-toan-nang-cao", short: "4. Thuật Toán NC" },
              ],
            },
          ].map((track) => (
            <div key={track.label} className="flex flex-col gap-2 rounded-lg border border-border/70 bg-muted/30 px-3 py-2.5">
              <div className="flex items-center gap-2 text-[11px] font-semibold">
                <span className={cn("h-2 w-2 rounded-full", track.dot)} />
                <span className={track.tone}>{track.label}</span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {track.steps.map((step, idx) => {
                  const matched = trackCourseBySlug.get(step.slug);
                  return (
                    <div key={step.slug} className="inline-flex items-center gap-1.5">
                      {idx > 0 && <ArrowRight className="h-3 w-3 shrink-0 text-muted-foreground/60" />}
                      {matched ? (
                        <button
                          type="button"
                          onClick={() =>
                            navigate(matched.kind === "session" ? `/course/${matched.id}` : `/courses/${matched.id}`)
                          }
                          className="rounded-md border border-border bg-card px-2 py-0.5 text-[11px] font-medium text-foreground transition-colors hover:border-primary/50 hover:text-primary"
                        >
                          {step.short}
                        </button>
                      ) : (
                        <span className="rounded-md border border-dashed border-border/80 px-2 py-0.5 text-[11px] text-muted-foreground">
                          {step.short}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}

      {isLoading ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
            <Card key={i} className="p-0">
              <Skeleton className="h-36 w-full rounded-none" />
              <div className="space-y-2 p-3.5">
                <Skeleton className="h-4 w-3/4" />
                <Skeleton className="h-3 w-full" />
                <Skeleton className="h-3 w-1/2" />
              </div>
            </Card>
          ))}
        </div>
      ) : isError ? (
        <ErrorState
          title="Không tải được danh sách khóa học"
          message="Đã có lỗi khi kết nối tới máy chủ. Vui lòng thử lại."
          onRetry={() => refetch()}
        />
      ) : courses.length === 0 ? (
        <Card className="items-center justify-center gap-2.5 px-6 py-16 text-center">
          <span className="grid h-11 w-11 place-items-center rounded-xl border border-border bg-muted/40 text-muted-foreground">
            <BookOpen className="h-5 w-5" />
          </span>
          <p className="text-sm font-semibold text-foreground">
            {hasActiveFilter ? "Không tìm thấy khóa học phù hợp" : "Chưa có khóa học nào"}
          </p>
          <p className="max-w-sm text-xs text-muted-foreground">
            {hasActiveFilter
              ? "Thử thay đổi từ khóa tìm kiếm hoặc chuyển sang trạng thái khác."
              : canCreate
              ? "Tạo khóa học đầu tiên để bắt đầu tổ chức bài giảng, bài tập và theo dõi học viên."
              : "Các khóa học đang mở sẽ xuất hiện tại đây khi giáo viên xuất bản."}
          </p>
          <div className="mt-1 flex flex-wrap items-center justify-center gap-2">
            {hasActiveFilter ? (
              <Button
                variant="outline"
                size="sm"
                className="h-8 gap-1.5 text-xs"
                onClick={() => {
                  setSearch("");
                  setStatusFilter("current");
                  setPage(1);
                }}
              >
                <X className="h-3.5 w-3.5" /> Xóa bộ lọc
              </Button>
            ) : canCreate ? (
              <>
                <Button size="sm" className="h-8 gap-1.5 text-xs" onClick={() => navigate("/courses/new")}>
                  <Plus className="h-3.5 w-3.5" /> Tạo khóa học
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-8 gap-1.5 text-xs"
                  onClick={() => createSessionCourse.mutate()}
                  disabled={createSessionCourse.isPending}
                >
                  <FlaskConical className="h-3.5 w-3.5" /> Tạo khóa thi đấu
                </Button>
              </>
            ) : null}
          </div>
        </Card>
      ) : (
        <div
          className={cn(
            "grid grid-cols-1 gap-4 transition-opacity sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4",
            isFetching && "opacity-75",
          )}
        >
          {courses.map((course: any) => (
            <CourseCard
              key={course.id}
              course={course}
              canManage={staff}
              isArchiving={archiveMutation.isPending && archiveMutation.variables === course.id}
              isUpdatingStatus={statusMutation.isPending && statusMutation.variables?.id === course.id}
              onOpen={() => navigate(course.kind === "session" ? `/course/${course.id}` : `/courses/${course.id}`)}
              onArchive={async () => {
                const ok = await confirm({
                  title: "Lưu trữ khóa học",
                  message:
                    "Khóa học sẽ được ẩn khỏi danh sách đang dùng. Dữ liệu học viên, bài học và bài nộp vẫn được giữ lại.",
                  variant: "danger",
                });
                if (ok) archiveMutation.mutate(course.id);
              }}
              onStatusChange={(status) => statusMutation.mutate({ id: course.id, status })}
            />
          ))}
        </div>
      )}

      {totalPages > 1 && (
        <div className="flex items-center justify-center gap-3 pt-1">
          <Button
            variant="outline"
            size="sm"
            className="h-8 gap-1 text-xs"
            disabled={page <= 1 || isLoading}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
          >
            <ChevronLeft className="h-3.5 w-3.5" /> Trước
          </Button>
          <span className="text-xs font-medium tabular-nums text-muted-foreground">
            Trang {page} / {totalPages}
          </span>
          <Button
            variant="outline"
            size="sm"
            className="h-8 gap-1 text-xs"
            disabled={page >= totalPages || isLoading}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
          >
            Sau <ChevronRight className="h-3.5 w-3.5" />
          </Button>
        </div>
      )}
    </div>
  );
}

function CourseCard({
  course,
  canManage,
  isArchiving,
  isUpdatingStatus,
  onOpen,
  onArchive,
  onStatusChange,
}: {
  course: any;
  canManage: boolean;
  isArchiving: boolean;
  isUpdatingStatus: boolean;
  onOpen: () => void;
  onArchive: () => void;
  onStatusChange: (status: string) => void;
}) {
  const archived = course.status === "archived";
  const isSession = course.kind === "session";
  const coverUrl = getCourseCoverUrl(course);
  const cleanDescription = stripCourseMetaMarkers(course.description);
  const trackMeta = getCourseTrackMeta(course);
  const levelPillTone =
    trackMeta.levelTone === "emerald"
      ? "bg-emerald-500/85 text-white"
      : trackMeta.levelTone === "sky"
        ? "bg-sky-500/85 text-white"
        : trackMeta.levelTone === "amber"
          ? "bg-amber-500/90 text-white"
          : trackMeta.levelTone === "violet"
            ? "bg-violet-500/85 text-white"
            : "bg-slate-600/85 text-white";
  const gradIdx =
    Math.abs(String(course.title || "").split("").reduce((s, ch) => s + ch.charCodeAt(0), 0)) %
    COVER_GRADIENTS.length;

  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={`Mở khóa học ${course.title || ""}`}
      className={cn(
        "group flex cursor-pointer flex-col overflow-hidden rounded-xl border border-border bg-card shadow-card transition-colors hover:border-muted-foreground/35 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring/40",
        archived && "opacity-75",
      )}
      onClick={onOpen}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onOpen();
        }
      }}
    >
      <div className="relative h-36 overflow-hidden bg-muted">
        {coverUrl ? (
          <img
            src={coverUrl}
            alt=""
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
            loading="lazy"
            decoding="async"
          />
        ) : (
          <div
            className={cn(
              "flex h-full w-full flex-col items-center justify-center gap-1.5 bg-gradient-to-br px-4 text-center text-white",
              COVER_GRADIENTS[gradIdx],
            )}
          >
            <BookOpen className="h-6 w-6 text-white/40" />
            <span className="line-clamp-2 text-xs font-semibold tracking-wide text-white/90">{course.title}</span>
          </div>
        )}

        <div className="absolute inset-x-2.5 top-2.5 flex flex-wrap items-center gap-1.5 pr-8">
          {trackMeta.languageLabel && (
            <span className="inline-flex items-center rounded-md bg-black/65 px-2 py-0.5 text-[10px] font-semibold text-white backdrop-blur-sm">
              {trackMeta.languageLabel}
            </span>
          )}
          {trackMeta.levelLabel && (
            <span className={cn("inline-flex items-center rounded-md px-2 py-0.5 text-[10px] font-semibold backdrop-blur-sm", levelPillTone)}>
              {trackMeta.levelLabel}
            </span>
          )}
          {isSession && (
            <span className="inline-flex items-center gap-1 rounded-md bg-black/60 px-2 py-0.5 text-[10px] font-medium text-white backdrop-blur-sm">
              <CalendarClock className="h-3 w-3" /> Theo buổi
            </span>
          )}
          {!canManage && <CourseStatusBadge status={course.status} onImage />}
        </div>

        {canManage && !archived && (
          <Button
            onClick={(event) => {
              event.stopPropagation();
              onArchive();
            }}
            disabled={isArchiving}
            variant="ghost"
            size="icon-sm"
            className="absolute right-2.5 top-2.5 h-7 w-7 bg-card/90 text-muted-foreground opacity-0 shadow-sm backdrop-blur-sm transition-opacity hover:bg-card hover:text-destructive focus-visible:opacity-100 group-hover:opacity-100"
            title="Lưu trữ khóa học"
            aria-label="Lưu trữ khóa học"
          >
            <Archive className="h-3.5 w-3.5" />
          </Button>
        )}
      </div>

      <div className="flex flex-1 flex-col p-3.5">
        <h3 className="line-clamp-1 text-sm font-semibold text-foreground transition-colors group-hover:text-primary">
          {course.title}
        </h3>
        <p className="mt-1 line-clamp-2 min-h-[32px] text-xs leading-relaxed text-muted-foreground">
          {cleanDescription || "Chưa có mô tả"}
        </p>
        <p className="mt-2 truncate text-[11px] font-medium text-muted-foreground/90">
          {trackMeta.prerequisiteLabel}
        </p>

        <div className="mt-auto flex items-center justify-between gap-2 border-t border-border/70 pt-2.5">
          <p className="truncate text-[11px] text-muted-foreground">bởi {course.owner?.fullName || "CodeClass"}</p>
          {canManage ? (
            <select
              data-slot="course-status-select"
              aria-label={`Trạng thái khóa học ${course.title || ""}`}
              value={course.status || "draft"}
              disabled={isUpdatingStatus}
              onClick={(event) => event.stopPropagation()}
              onChange={(event) => {
                event.stopPropagation();
                onStatusChange(event.target.value);
              }}
              className="h-6 max-w-[128px] rounded-md border border-input bg-background px-1.5 text-[11px] font-medium text-muted-foreground outline-none focus:border-ring disabled:opacity-60"
            >
              <option value="draft">Nháp</option>
              <option value="active">Đang hoạt động</option>
              <option value="archived">Lưu trữ</option>
            </select>
          ) : (
            <span className="inline-flex shrink-0 items-center gap-0.5 text-[11px] font-medium text-primary transition-transform group-hover:translate-x-0.5">
              Vào học <ArrowRight className="h-3 w-3" />
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
