import { useCallback, useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { usePersistedState } from "../../hooks/usePersistedState";
import {
  BarChart3,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  FileText,
  Play,
  RefreshCw,
  Search,
  Square,
  Timer,
  Trash2,
  UserCheck,
  UserX,
  X,
} from "lucide-react";
import api from "../../lib/api";
import { useAuthContext } from "../../contexts/AuthContext";
import { useToast } from "../../hooks/useToast";
import { useConfirmContext } from "../../hooks/useConfirm";
import { StudentName } from "../../components/ui/StudentName";
import { socketSubscribe } from "../../lib/socket";
import RosterRemovalDialog from "../../components/roster/RosterRemovalDialog";
import RosterExclusionsPanel from "../../components/roster/RosterExclusionsPanel";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import { Card, CardContent } from "../../components/ui/card";
import { PageHeader } from "../../components/ui/page-header";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../../components/ui/dialog";
import { cn } from "../../lib/utils";
import {
  fmtTimer,
  formatTime,
  formatVnDateShort,
  formatWeekdayShort,
  useAttendanceCountdown,
  useServerClockOffset,
  useSessionExpiryRefetch,
  useVnToday,
  vnDateKey,
} from "../../lib/attendanceTime";
import AttendanceSchedule from "./AttendanceSchedule";

interface SheetDay {
  date: string;
  status: string | null;
  note?: string | null;
}

interface Student {
  id: string;
  fullName: string;
  nickname?: string | null;
  avatarUrl: string | null;
  days: SheetDay[];
}

interface SheetResponse {
  month: string;
  dates: string[];
  students: Student[];
  pendingCount: number;
}

interface PendingItem {
  id: string;
  studentId: string;
  fullName: string;
  nickname?: string | null;
  avatarUrl: string | null;
  date: string;
  checkInAt: string | null;
  note: string | null;
}

interface ActiveSession {
  id: string;
  sessionDate: string;
  startedAt: string;
  endsAt: string;
  status: string;
  automatic: boolean;
}

interface ActiveSessionResponse {
  session: ActiveSession | null;
  rosterCount: number;
  presentCount: number;
  pendingCount: number;
  scheduledCount: number;
  rosterLocked: boolean;
  hasEndedToday: boolean;
  serverTime?: string;
}

interface StudentStatRow {
  studentId: string;
  fullName: string;
  nickname?: string | null;
  present: number;
  late: number;
  absent: number;
  excused: number;
  total: number;
  counted: number;
  rate: number | null;
}

const automaticDurations = [
  [15, "15 phút"], [30, "30 phút"], [60, "1 giờ"], [120, "2 giờ"],
] as const;
const manualDurations = [
  [10, "10 phút"], [20, "20 phút"], [30, "30 phút"], [45, "45 phút"], [60, "1 giờ"],
] as const;

const statusCellClass = (status: string | null) => {
  if (status === "present") return "bg-emerald-600 text-white";
  if (status === "late") return "bg-amber-500 text-amber-950";
  if (status === "absent") return "bg-red-600 text-white";
  if (status === "excused") return "bg-sky-600 text-white";
  if (status === "pending") return "bg-muted text-foreground ring-1 ring-inset ring-border";
  return "bg-muted/60 text-muted-foreground/70";
};

const statusLabel = (status: string | null) => {
  if (status === "present") return "CM";
  if (status === "late") return "T";
  if (status === "absent") return "V";
  if (status === "excused") return "CP";
  if (status === "pending") return "?";
  return "—";
};

const statusFullLabel = (status: string | null) => {
  if (status === "present") return "Có mặt";
  if (status === "late") return "Trễ";
  if (status === "absent") return "Vắng";
  if (status === "excused") return "Có phép";
  if (status === "pending") return "Chờ duyệt";
  return "Chưa có dữ liệu";
};

export default function TeacherAttendance() {
  const [activeTab, setActiveTab] = usePersistedState<"sheet" | "pending" | "stats" | "schedule">("teacher-attendance:tab", "sheet");
  const [monthKey, setMonthKey] = usePersistedState("teacher-attendance:month", () => vnDateKey(new Date()).slice(0, 7));
  const [search, setSearch] = usePersistedState("teacher-attendance:search", "");
  const [editCell, setEditCell] = useState<{
    studentId: string;
    studentName: string;
    date: string;
    currentStatus: string | null;
    note: string;
  } | null>(null);
  const [automatic, setAutomatic] = useState(true);
  const [scope, setScope] = useState<"schedule" | "all">("schedule");
  const [automaticDuration, setAutomaticDuration] = useState(120);
  const [manualDuration, setManualDuration] = useState(30);
  const [removeStudent, setRemoveStudent] = useState<{ id: string; name: string } | null>(null);
  const [showExclusions, setShowExclusions] = useState(false);

  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirmContext();
  const { user } = useAuthContext();
  const isTeacher =
    user?.role === "teacher" || user?.role === "admin" || user?.role === "teaching_assistant";

  const invalidateAttendance = useCallback(
    (includeSchedule = false) => {
      void qc.invalidateQueries({ queryKey: ["attendance-active-session"] });
      void qc.invalidateQueries({ queryKey: ["attendance-sheet"] });
      void qc.invalidateQueries({ queryKey: ["attendance-stats"] });
      if (isTeacher) {
        void qc.invalidateQueries({ queryKey: ["attendance-pending"] });
        void qc.invalidateQueries({ queryKey: ["attendance-pending-count"] });
      }
      if (includeSchedule) {
        void qc.invalidateQueries({ queryKey: ["attendance-schedule"] });
      }
    },
    [qc, isTeacher],
  );

  useEffect(() => {
    const unsub = socketSubscribe((msg) => {
      if (typeof msg.type !== "string" || !(msg.type.startsWith("attendance.") || msg.type === "__socket_open")) return;
      void qc.invalidateQueries({ queryKey: ["attendance-active-session"] });
      if (msg.type === "attendance.schedule_updated" || msg.type === "__socket_open") {
        void qc.invalidateQueries({ queryKey: ["attendance-schedule"] });
      }
      if (msg.type === "attendance.schedule_updated") return;
      void qc.invalidateQueries({ queryKey: ["attendance-sheet"] });
      if (isTeacher) {
        void qc.invalidateQueries({ queryKey: ["attendance-pending"] });
        void qc.invalidateQueries({ queryKey: ["attendance-pending-count"] });
      }
      if (activeTab === "stats") void qc.invalidateQueries({ queryKey: ["attendance-stats", monthKey] });
    });
    return unsub;
  }, [qc, isTeacher, activeTab, monthKey]);

  const sessionQuery = useQuery({
    queryKey: ["attendance-active-session"],
    queryFn: () => api.get<ActiveSessionResponse>("/attendance/active-session").then(({ data }) => data),
    refetchInterval: 30000,
  });

  const sheetQuery = useQuery({
    queryKey: ["attendance-sheet", monthKey, search],
    queryFn: () => {
      const params = new URLSearchParams({ month: monthKey });
      if (search) params.set("search", search);
      return api.get<SheetResponse>(`/attendance/sheet?${params}`).then((r) => r.data);
    },
    refetchInterval: 60000,
  });

  const pendingQuery = useQuery({
    queryKey: ["attendance-pending"],
    queryFn: () => api.get<{ pending: PendingItem[] }>("/attendance/pending").then((r) => r.data),
    enabled: isTeacher,
    refetchInterval: isTeacher ? 60000 : false,
  });

  const statsQuery = useQuery({
    queryKey: ["attendance-stats", monthKey],
    queryFn: () =>
      api
        .get<{ totalStudents: number; avgRate: number | null; stats: StudentStatRow[] }>(`/attendance/stats?month=${monthKey}`)
        .then((r) => r.data),
    enabled: isTeacher && activeTab === "stats",
  });

  const startMutation = useMutation({
    mutationFn: () =>
      api.post("/attendance/start", {
        automatic,
        scope,
        durationMinutes: automatic ? automaticDuration : manualDuration,
      }),
    onSuccess: (res: any) => {
      invalidateAttendance();
      const count = res?.data?.rosterCount;
      toast.success({
        title: "Đã bắt đầu phiên điểm danh",
        message: typeof count === "number" ? `${count} học sinh trong phiên.` : undefined,
      });
    },
    onError: (error: any) => {
      void sessionQuery.refetch();
      toast.error({ title: error.response?.data?.error || "Không mở được phiên" });
    },
  });

  const endMutation = useMutation({
    mutationFn: (session: ActiveSession) => api.post("/attendance/end", { sessionId: session.id, startedAt: session.startedAt }),
    onSuccess: () => {
      invalidateAttendance();
      toast.success({ title: "Đã kết thúc phiên điểm danh" });
    },
    onError: (error: any) => {
      void sessionQuery.refetch();
      toast.error({ title: error.response?.data?.error || "Không kết thúc được phiên" });
    },
  });

  const syncRosterMutation = useMutation({
    mutationFn: (mode: "schedule" | "all" = "schedule") =>
      api
        .post<{
          sessionStatus: string;
          rosterCount: number;
          addedCount: number;
          removedCount: number;
          autoMarkedCount: number;
        }>("/attendance/sync-roster", { mode })
        .then((r) => r.data),
    onSuccess: (data) => {
      invalidateAttendance();
      const parts: string[] = [];
      if (data.addedCount > 0) parts.push(`thêm ${data.addedCount}`);
      if (data.removedCount > 0) parts.push(`bớt ${data.removedCount}`);
      if (data.autoMarkedCount > 0) parts.push(`tự chấm ${data.autoMarkedCount} em đang online`);
      const suffix = data.sessionStatus === "ended" ? " Bấm Mở lại nếu muốn điểm danh bổ sung." : "";
      toast.success({
        title: `Đã đồng bộ danh sách (${data.rosterCount} học sinh)`,
        message: `${parts.length ? parts.join(", ") + "." : "Không có thay đổi."}${suffix}`,
      });
    },
    onError: (error: any) => {
      toast.error({ title: error.response?.data?.error || "Không đồng bộ được danh sách phiên" });
    },
  });

  const approveMutation = useMutation({
    mutationFn: (body: { checkInIds: string[]; action: string }) => api.post("/attendance/approve", body),
    onSuccess: (_, variables) => {
      invalidateAttendance();
      toast.success({ title: variables.action === "approve" ? "Đã duyệt yêu cầu" : "Đã từ chối yêu cầu" });
    },
    onError: (error: any) => {
      void pendingQuery.refetch();
      toast.error({ title: error.response?.data?.error || "Không xử lý được yêu cầu" });
    },
  });

  const overrideMutation = useMutation({
    mutationFn: (body: { studentId: string; date: string; status: string; note: string }) =>
      api.put("/attendance/override", body),
    onSuccess: () => {
      invalidateAttendance();
      toast.success({ title: "Đã cập nhật điểm danh" });
      setEditCell(null);
    },
    onError: (error: any) => toast.error({ title: error.response?.data?.error || "Lỗi khi cập nhật" }),
  });

  const clearMutation = useMutation({
    mutationFn: (body: { studentId: string; date: string }) =>
      api.delete("/attendance/override", { data: body }),
    onSuccess: () => {
      invalidateAttendance();
      toast.success({ title: "Đã xóa trạng thái điểm danh" });
      setEditCell(null);
    },
    onError: (error: any) => toast.error({ title: error.response?.data?.error || "Không xóa được trạng thái" }),
  });

  const session = sessionQuery.data?.session ?? null;
  const rosterCount = sessionQuery.data?.rosterCount ?? 0;
  const presentCount = sessionQuery.data?.presentCount ?? 0;
  const sessionPendingCount = sessionQuery.data?.pendingCount ?? 0;
  const scheduledCount = sessionQuery.data?.scheduledCount ?? 0;
  const rosterLocked = Boolean(sessionQuery.data?.rosterLocked);
  const rosterOutOfSync = rosterLocked && scheduledCount !== rosterCount;

  const clockOffsetMs = useServerClockOffset(sessionQuery.data?.serverTime);
  const countdown = useAttendanceCountdown(session?.endsAt, clockOffsetMs);
  const isSessionActive = session?.status === "active" && countdown > 0;
  const refetchSession = sessionQuery.refetch;
  useSessionExpiryRefetch(session?.endsAt, session?.status, clockOffsetMs, async () => {
    await refetchSession();
    void qc.invalidateQueries({ queryKey: ["attendance-sheet"] });
  });

  const students: Student[] = sheetQuery.data?.students || [];
  const pending: PendingItem[] = pendingQuery.data?.pending || [];
  const pendingCount = pending.length;
  const today = useVnToday(sessionQuery.data?.serverTime ? vnDateKey(new Date(sessionQuery.data.serverTime)) : null);
  const dates: string[] = sheetQuery.data?.dates ?? (students.length > 0 ? students[0].days.map((d) => d.date) : []);

  const moveMonth = (offset: number) => {
    const [year, month] = monthKey.split("-").map(Number);
    setMonthKey(new Date(Date.UTC(year, month - 1 + offset, 1)).toISOString().slice(0, 7));
  };

  const handleApprove = async (ids: string[], action: "approve" | "reject") => {
    if (!ids.length || approveMutation.isPending) return;
    if (
      action === "reject" &&
      ids.length > 1 &&
      !(await confirm({
        title: "Từ chối yêu cầu",
        message: `Ghi vắng cho ${ids.length} yêu cầu đã chọn?`,
        confirmLabel: "Từ chối",
        variant: "danger",
      }))
    ) {
      return;
    }
    approveMutation.mutate({ checkInIds: ids, action });
  };

  const handleOverride = (status: string) => {
    if (!editCell || overrideMutation.isPending || clearMutation.isPending) return;
    overrideMutation.mutate({
      studentId: editCell.studentId,
      date: editCell.date,
      status,
      note: editCell.note,
    });
  };

  const handleClearCell = () => {
    if (!editCell || !editCell.currentStatus || overrideMutation.isPending || clearMutation.isPending) return;
    clearMutation.mutate({ studentId: editCell.studentId, date: editCell.date });
  };

  const handleEndSession = async () => {
    if (!session) return;
    const ok = await confirm({
      title: "Kết thúc phiên điểm danh",
      message: session.automatic
        ? "Học sinh trong phiên chưa được điểm danh hoặc chưa gửi đơn xin nghỉ sẽ được ghi vắng."
        : "Học sinh trong phiên chưa gửi yêu cầu sẽ được ghi vắng. Bạn vẫn có thể duyệt các yêu cầu đã gửi.",
      confirmLabel: "Kết thúc",
      variant: "danger",
    });
    if (ok) endMutation.mutate(session);
  };

  const monthLabel = new Intl.DateTimeFormat("vi-VN", {
    year: "numeric",
    month: "long",
    timeZone: "UTC",
  }).format(new Date(`${monthKey}-01T00:00:00Z`));

  const tabs = isTeacher
    ? [
        { key: "sheet" as const, icon: FileText, label: "Bảng điểm danh" },
        { key: "pending" as const, icon: Clock, label: "Chờ duyệt", badge: pendingCount },
        { key: "stats" as const, icon: BarChart3, label: "Thống kê" },
        { key: "schedule" as const, icon: CalendarDays, label: "Lịch học" },
      ]
    : [{ key: "sheet" as const, icon: FileText, label: "Bảng điểm danh" }];

  const canStartSession =
    !startMutation.isPending &&
    !sessionQuery.isPending &&
    !sessionQuery.isError &&
    !session &&
    (scope === "all" || rosterCount > 0);

  const editPending = overrideMutation.isPending || clearMutation.isPending;

  return (
    <div className="mx-auto max-w-7xl space-y-5">
      <PageHeader
        title="Điểm danh"
        description="Quản lý điểm danh học sinh hàng ngày"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1">
              <Button variant="outline" size="icon-sm" onClick={() => moveMonth(-1)} aria-label="Tháng trước">
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <span className="inline-flex h-8 min-w-[120px] items-center justify-center rounded-lg border border-border bg-card px-3 text-sm font-medium capitalize">
                {monthLabel}
              </span>
              <Button variant="outline" size="icon-sm" onClick={() => moveMonth(1)} aria-label="Tháng sau">
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
            <Button variant="outline" size="sm" onClick={() => setShowExclusions((v) => !v)}>
              {showExclusions ? "Ẩn danh sách loại" : "Danh sách đã loại"}
            </Button>
          </div>
        }
      />

      {showExclusions ? <RosterExclusionsPanel /> : null}

      {isTeacher ? (
        <Card className={cn(isSessionActive ? "border-emerald-500/30" : "border-border")}>
          <CardContent className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-4">
              {isSessionActive ? (
                <>
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-emerald-500/15">
                    <div className="h-3 w-3 animate-pulse rounded-full bg-emerald-500" />
                  </div>
                  <div>
                    <div className="text-sm font-semibold text-emerald-700 dark:text-emerald-400">
                      {session.automatic ? "Đang điểm danh tự động" : "Phiên đang mở (có duyệt)"}
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {presentCount}/{rosterCount} đã có mặt
                      {sessionPendingCount > 0 ? ` · ${sessionPendingCount} chờ duyệt` : ""}
                      {rosterOutOfSync ? (
                        <span className="ml-1.5 text-amber-700 dark:text-amber-400">
                          (lịch mới: {scheduledCount} em)
                        </span>
                      ) : null}
                    </p>
                    <div className="mt-1 flex items-center gap-2">
                      <Timer className="h-5 w-5 text-muted-foreground" />
                      <span
                        className={cn(
                          "text-2xl font-semibold tabular-nums",
                          countdown < 60 ? "text-destructive" : "text-foreground",
                        )}
                      >
                        {fmtTimer(countdown)}
                      </span>
                    </div>
                  </div>
                </>
              ) : (
                <>
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-muted">
                    <Timer className="h-5 w-5 text-muted-foreground" />
                  </div>
                  <div>
                    <div className="text-sm font-semibold text-foreground">
                      {sessionQuery.isPending
                        ? "Đang tải phiên…"
                        : sessionQuery.isError
                          ? "Không tải được phiên"
                          : session
                            ? "Đang chốt phiên…"
                            : "Chưa mở phiên điểm danh"}
                    </div>
                    {sessionQuery.isError ? (
                      <Button size="xs" variant="ghost" onClick={() => void refetchSession()}>
                        Thử lại
                      </Button>
                    ) : null}
                    {sessionQuery.data && !session ? (
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {rosterCount
                          ? `${rosterCount} học sinh ${rosterLocked ? "trong phiên hôm nay" : "có lịch hôm nay"}`
                          : "Chưa có học sinh có lịch hôm nay"}
                        {rosterOutOfSync ? (
                          <span className="ml-1.5 font-medium text-amber-700 dark:text-amber-400">
                            · Lịch mới có {scheduledCount} em
                          </span>
                        ) : null}
                      </p>
                    ) : null}
                  </div>
                </>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {rosterLocked && (rosterOutOfSync || isSessionActive) ? (
                <Button
                  type="button"
                  variant={rosterOutOfSync ? "secondary" : "outline"}
                  size="sm"
                  disabled={syncRosterMutation.isPending}
                  onClick={() => syncRosterMutation.mutate("schedule")}
                  title="Cập nhật danh sách phiên hôm nay theo lịch học hiện tại (giữ nguyên các em đã điểm danh)"
                >
                  <RefreshCw className={cn("h-4 w-4", syncRosterMutation.isPending && "animate-spin")} />
                  Đồng bộ lịch
                </Button>
              ) : null}

              {isSessionActive ? (
                <Button variant="destructive" onClick={handleEndSession} disabled={endMutation.isPending}>
                  <Square className="h-4 w-4" /> Kết thúc
                </Button>
              ) : (
                <>
                  <select
                    aria-label="Phạm vi học sinh"
                    value={scope}
                    onChange={(e) => setScope(e.target.value as "schedule" | "all")}
                    className="h-9 rounded-lg border border-input bg-card px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30 dark:bg-input/30"
                  >
                    <option value="schedule">Theo lịch ({rosterCount})</option>
                    <option value="all">Tất cả HS</option>
                  </select>
                  <select
                    aria-label="Chế độ điểm danh"
                    value={automatic ? "automatic" : "manual"}
                    onChange={(e) => setAutomatic(e.target.value === "automatic")}
                    className="h-9 rounded-lg border border-input bg-card px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30 dark:bg-input/30"
                  >
                    <option value="automatic">Tự động</option>
                    <option value="manual">Có duyệt</option>
                  </select>
                  <select
                    aria-label="Thời lượng điểm danh"
                    value={automatic ? automaticDuration : manualDuration}
                    onChange={(e) => (automatic ? setAutomaticDuration : setManualDuration)(Number(e.target.value))}
                    className="h-9 rounded-lg border border-input bg-card px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30 dark:bg-input/30"
                  >
                    {(automatic ? automaticDurations : manualDurations).map(([minutes, label]) => (
                      <option key={minutes} value={minutes}>{label}</option>
                    ))}
                  </select>
                  <Button
                    onClick={() => startMutation.mutate()}
                    disabled={!canStartSession}
                    className="bg-emerald-600 text-white hover:bg-emerald-700"
                  >
                    <Play className="h-4 w-4" /> {rosterLocked ? "Mở lại" : "Bắt đầu"}
                  </Button>
                </>
              )}
            </div>
          </CardContent>
        </Card>
      ) : null}

      <div className="flex w-fit flex-wrap gap-1 rounded-xl border border-border bg-card p-1 shadow-card">
        {tabs.map((tab) => (
          <button
            key={tab.key}
            onClick={() => setActiveTab(tab.key)}
            className={cn(
              "inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition-colors",
              activeTab === tab.key
                ? "bg-secondary text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            <tab.icon className="h-4 w-4" /> {tab.label}
            {tab.badge && tab.badge > 0 ? (
              <span className="ml-0.5 rounded-full bg-destructive px-1.5 py-0.5 text-[10px] font-bold text-destructive-foreground">
                {tab.badge}
              </span>
            ) : null}
          </button>
        ))}
      </div>

      {activeTab === "sheet" ? (
        <div className="space-y-4">
          {isTeacher ? (
            <div className="relative max-w-xs">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                type="text"
                placeholder="Tìm học sinh..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-9"
              />
            </div>
          ) : null}

          {sheetQuery.isError ? (
            <Button variant="outline" onClick={() => void sheetQuery.refetch()}>Tải lại bảng điểm danh</Button>
          ) : sheetQuery.isLoading ? (
            <div className="overflow-hidden rounded-xl border border-border bg-card">
              <div className="skeleton-shimmer h-64 bg-muted" />
            </div>
          ) : students.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border bg-muted/40 p-12 text-center">
              <FileText className="mx-auto h-10 w-10 text-muted-foreground/40" />
              <p className="mt-3 text-sm font-medium text-muted-foreground">
                {search.trim() ? "Không tìm thấy học sinh khớp từ khóa" : "Chưa có dữ liệu điểm danh"}
              </p>
            </div>
          ) : (
            <Card>
              <CardContent className="overflow-x-auto p-0">
                <table className="w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-border">
                      <th className="sticky left-0 top-0 z-30 min-w-[170px] bg-card px-4 py-3 font-semibold text-foreground">
                        Học sinh
                      </th>
                      {dates.map((date) => (
                        <th
                          key={date}
                          className={cn(
                            "sticky top-0 z-20 min-w-[60px] bg-card px-2 py-3 text-center font-semibold text-foreground",
                            date === today && "bg-primary/5 text-primary",
                          )}
                        >
                          <div className="text-xs tabular-nums">{date.slice(8, 10)}</div>
                          <div className="text-[10px] font-normal text-muted-foreground">{formatWeekdayShort(date)}</div>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {students.map((student) => (
                      <tr key={student.id} className="hover:bg-muted/40">
                        <td className="sticky left-0 z-10 bg-card px-4 py-2.5 font-medium text-foreground">
                          <div className="flex items-center gap-2">
                            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-bold text-primary">
                              {student.fullName.charAt(0)}
                            </div>
                            <StudentName
                              fullName={student.fullName}
                              nickname={student.nickname}
                              className="flex-1"
                              primaryClassName="text-sm font-medium"
                            />
                            {isTeacher ? (
                              <button
                                title="Loại khỏi danh sách"
                                aria-label={`Loại ${student.fullName} khỏi danh sách`}
                                onClick={() => setRemoveStudent({ id: student.id, name: student.fullName })}
                                className="text-muted-foreground hover:text-destructive"
                              >
                                <UserX className="h-3.5 w-3.5" />
                              </button>
                            ) : null}
                          </div>
                        </td>
                        {student.days.map((day) => {
                          const clickable = isTeacher && (day.date <= today || Boolean(day.status));
                          const tooltip = day.note
                            ? `${statusFullLabel(day.status)} — ${day.note}`
                            : statusFullLabel(day.status);
                          return (
                            <td key={day.date} className={cn("px-2 py-2.5 text-center", day.date === today && "bg-primary/5")}>
                              <button
                                disabled={!clickable}
                                title={tooltip}
                                onClick={() =>
                                  clickable &&
                                  setEditCell({
                                    studentId: student.id,
                                    studentName: student.fullName,
                                    date: day.date,
                                    currentStatus: day.status,
                                    note: day.note ?? "",
                                  })
                                }
                                className={cn(
                                  "relative mx-auto h-8 w-full max-w-[54px] rounded text-xs font-semibold transition enabled:hover:opacity-85 disabled:cursor-default",
                                  statusCellClass(day.status),
                                )}
                              >
                                {statusLabel(day.status)}
                                {day.note ? (
                                  <span
                                    aria-hidden="true"
                                    className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-current opacity-75"
                                  />
                                ) : null}
                              </button>
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </CardContent>
            </Card>
          )}

          <div className="flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-3 rounded bg-emerald-600" /> Có mặt
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-3 rounded bg-amber-500" /> Trễ
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-3 rounded bg-red-600" /> Vắng
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-3 rounded bg-sky-600" /> Có phép
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-3 rounded bg-muted ring-1 ring-border" /> Chờ duyệt
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-3 rounded bg-muted/60" /> Chưa có
            </span>
          </div>
        </div>
      ) : null}

      {activeTab === "pending" && isTeacher ? (
        <div className="space-y-4">
          {pendingQuery.isPending ? (
            <p className="p-4 text-sm text-muted-foreground">Đang tải…</p>
          ) : pendingQuery.isError ? (
            <Button variant="outline" onClick={() => void pendingQuery.refetch()}>Tải lại yêu cầu</Button>
          ) : pending.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border bg-muted/40 p-12 text-center">
              <Clock className="mx-auto h-10 w-10 text-muted-foreground/40" />
              <p className="mt-3 text-sm font-medium text-muted-foreground">Không có yêu cầu chờ duyệt</p>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap gap-2">
                <Button
                  disabled={approveMutation.isPending}
                  onClick={() => handleApprove(pending.map((p) => p.id), "approve")}
                  className="bg-emerald-600 text-white hover:bg-emerald-700"
                >
                  <Check className="h-4 w-4" /> Duyệt tất cả ({pending.length})
                </Button>
                <Button
                  variant="outline"
                  disabled={approveMutation.isPending}
                  onClick={() => handleApprove(pending.map((p) => p.id), "reject")}
                >
                  <X className="h-4 w-4" /> Từ chối tất cả
                </Button>
              </div>
              <Card>
                <CardContent className="divide-y divide-border p-0">
                  {pending.map((item) => (
                    <div key={item.id} className="flex items-start justify-between gap-3 px-4 py-3">
                      <div className="flex min-w-0 items-start gap-3">
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-bold text-primary">
                          {item.fullName.charAt(0)}
                        </div>
                        <div className="min-w-0">
                          <StudentName
                            fullName={item.fullName}
                            nickname={item.nickname}
                            primaryClassName="text-sm font-medium text-foreground"
                          />
                          <div className="text-xs text-muted-foreground">
                            {formatVnDateShort(item.date)} ({formatWeekdayShort(item.date)}) ·{" "}
                            {item.checkInAt ? `Điểm danh lúc ${formatTime(item.checkInAt)}` : "Đơn xin nghỉ"}
                          </div>
                          {item.note ? <p className="mt-1 text-sm [overflow-wrap:anywhere]">{item.note}</p> : null}
                        </div>
                      </div>
                      <div className="flex shrink-0 gap-1.5">
                        <Button
                          size="icon-sm"
                          className="bg-emerald-600 text-white hover:bg-emerald-700"
                          disabled={approveMutation.isPending}
                          onClick={() => handleApprove([item.id], "approve")}
                          aria-label="Duyệt"
                        >
                          <Check className="h-4 w-4" />
                        </Button>
                        <Button
                          size="icon-sm"
                          variant="outline"
                          disabled={approveMutation.isPending}
                          onClick={() => handleApprove([item.id], "reject")}
                          aria-label="Từ chối"
                          className="hover:border-destructive/40 hover:bg-destructive/10 hover:text-destructive"
                        >
                          <X className="h-4 w-4" />
                        </Button>
                      </div>
                    </div>
                  ))}
                </CardContent>
              </Card>
            </>
          )}
        </div>
      ) : null}

      {activeTab === "stats" && isTeacher ? (
        <div className="space-y-4">
          {statsQuery.isError ? (
            <Button variant="outline" onClick={() => void statsQuery.refetch()}>Tải lại thống kê</Button>
          ) : statsQuery.isLoading ? (
            <div className="skeleton-shimmer h-48 rounded-xl border border-border bg-card" />
          ) : (
            <>
              <div className="grid gap-4 sm:grid-cols-2">
                <Card>
                  <CardContent className="p-5">
                    <p className="text-xs text-muted-foreground">Tổng học sinh</p>
                    <p className="mt-1 text-2xl font-semibold tabular-nums text-foreground">
                      {statsQuery.data?.totalStudents || 0}
                    </p>
                  </CardContent>
                </Card>
                <Card>
                  <CardContent className="p-5">
                    <p className="text-xs text-muted-foreground">Tỷ lệ trung bình</p>
                    <p className="mt-1 text-2xl font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                      {statsQuery.data?.avgRate == null ? "—" : `${statsQuery.data.avgRate}%`}
                    </p>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">Không trừ buổi nghỉ có phép</p>
                  </CardContent>
                </Card>
              </div>
              <Card>
                <CardContent className="overflow-x-auto p-0">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="border-b border-border">
                        <th className="px-4 py-3 font-semibold text-foreground">Học sinh</th>
                        <th className="px-3 py-3 text-center font-semibold text-foreground">CM</th>
                        <th className="px-3 py-3 text-center font-semibold text-foreground">Trễ</th>
                        <th className="px-3 py-3 text-center font-semibold text-foreground">Vắng</th>
                        <th className="px-3 py-3 text-center font-semibold text-foreground">CP</th>
                        <th className="px-3 py-3 text-center font-semibold text-foreground">Tỷ lệ</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {statsQuery.data?.stats?.map((s) => (
                        <tr key={s.studentId} className="hover:bg-muted/40">
                          <td className="px-4 py-2.5 font-medium text-foreground">
                            <StudentName
                              fullName={s.fullName}
                              nickname={s.nickname}
                              primaryClassName="text-sm font-medium text-foreground"
                            />
                          </td>
                          <td className="px-3 py-2.5 text-center tabular-nums">{s.present}</td>
                          <td className="px-3 py-2.5 text-center tabular-nums">{s.late}</td>
                          <td className="px-3 py-2.5 text-center tabular-nums">{s.absent}</td>
                          <td className="px-3 py-2.5 text-center tabular-nums">{s.excused}</td>
                          <td className="px-3 py-2.5 text-center font-semibold tabular-nums">
                            {s.rate == null ? "—" : `${s.rate}%`}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </CardContent>
              </Card>
              <p className="text-xs text-muted-foreground">
                Tỷ lệ = (Có mặt + Trễ) / (Có mặt + Trễ + Vắng). Học sinh chưa có buổi tính tỷ lệ hiển thị “—”.
              </p>
            </>
          )}
        </div>
      ) : null}

      {activeTab === "schedule" && isTeacher ? (
        <AttendanceSchedule
          rosterLocked={rosterLocked}
          rosterCount={rosterCount}
          scheduledCount={scheduledCount}
          onSyncRoster={() => syncRosterMutation.mutate("schedule")}
          syncingRoster={syncRosterMutation.isPending}
        />
      ) : null}

      <Dialog open={Boolean(editCell)} onOpenChange={(open) => !open && !editPending && setEditCell(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Cập nhật điểm danh</DialogTitle>
          </DialogHeader>
          {editCell ? (
            <div className="space-y-3">
              <div className="space-y-0.5 text-sm text-muted-foreground">
                <p className="font-medium text-foreground">{editCell.studentName}</p>
                <p>
                  {formatWeekdayShort(editCell.date)}, {formatVnDateShort(editCell.date)} · Hiện tại:{" "}
                  <span className="font-medium text-foreground">{statusFullLabel(editCell.currentStatus)}</span>
                </p>
              </div>

              {editCell.date <= today ? (
                <>
                  <div>
                    <label htmlFor="override-note" className="mb-1 block text-xs font-medium text-muted-foreground">
                      Ghi chú (không bắt buộc)
                    </label>
                    <Input
                      id="override-note"
                      value={editCell.note}
                      maxLength={500}
                      disabled={editPending}
                      onChange={(e) => setEditCell((prev) => (prev ? { ...prev, note: e.target.value } : null))}
                      placeholder="VD: Xin nghỉ ốm, vào muộn do mạng..."
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <Button
                      disabled={editPending}
                      onClick={() => handleOverride("present")}
                      className={cn(
                        "bg-emerald-600 text-white hover:bg-emerald-700",
                        editCell.currentStatus === "present" && "ring-2 ring-emerald-600/40 ring-offset-2 ring-offset-background",
                      )}
                    >
                      <UserCheck className="h-4 w-4" /> Có mặt
                    </Button>
                    <Button
                      disabled={editPending}
                      onClick={() => handleOverride("late")}
                      className={cn(
                        "bg-amber-500 text-amber-950 hover:bg-amber-600",
                        editCell.currentStatus === "late" && "ring-2 ring-amber-500/50 ring-offset-2 ring-offset-background",
                      )}
                    >
                      <Clock className="h-4 w-4" /> Trễ
                    </Button>
                    <Button
                      disabled={editPending}
                      onClick={() => handleOverride("absent")}
                      className={cn(
                        "bg-red-600 text-white hover:bg-red-700",
                        editCell.currentStatus === "absent" && "ring-2 ring-red-600/40 ring-offset-2 ring-offset-background",
                      )}
                    >
                      <UserX className="h-4 w-4" /> Vắng
                    </Button>
                    <Button
                      disabled={editPending}
                      onClick={() => handleOverride("excused")}
                      className={cn(
                        "bg-sky-600 text-white hover:bg-sky-700",
                        editCell.currentStatus === "excused" && "ring-2 ring-sky-600/40 ring-offset-2 ring-offset-background",
                      )}
                    >
                      <FileText className="h-4 w-4" /> Có phép
                    </Button>
                  </div>
                  <p className="text-[11px] text-muted-foreground">
                    Chọn Có mặt/Trễ sẽ tự động cộng token chuyên cần (tối đa 1 lần/ngày).
                  </p>
                </>
              ) : (
                <div className="rounded-lg border border-border bg-muted/40 p-3 text-xs text-muted-foreground">
                  Ngày trong tương lai. Bạn có thể duyệt đơn ở tab <strong>Chờ duyệt</strong> hoặc xóa trạng thái bên dưới.
                  {editCell.note ? <p className="mt-1.5 text-foreground">Lý do: {editCell.note}</p> : null}
                </div>
              )}
            </div>
          ) : null}
          <DialogFooter className="flex-col gap-2 sm:flex-col">
            {editCell?.currentStatus ? (
              <Button
                type="button"
                variant="outline"
                disabled={editPending}
                onClick={handleClearCell}
                className="w-full text-destructive hover:border-destructive/40 hover:bg-destructive/10 hover:text-destructive"
              >
                <Trash2 className="h-4 w-4" /> {clearMutation.isPending ? "Đang xóa…" : "Xóa trạng thái"}
              </Button>
            ) : null}
            <Button variant="outline" disabled={editPending} onClick={() => setEditCell(null)} className="w-full">
              Đóng
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {removeStudent ? (
        <RosterRemovalDialog
          open
          studentId={removeStudent.id}
          studentName={removeStudent.name}
          onClose={() => setRemoveStudent(null)}
        />
      ) : null}
    </div>
  );
}
