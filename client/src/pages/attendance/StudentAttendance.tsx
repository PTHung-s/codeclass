import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Calendar, CalendarPlus, CheckCircle, Clock, FileText, Timer, XCircle } from "lucide-react";
import api from "../../lib/api";
import { useToast } from "../../hooks/useToast";
import { useConfirmContext } from "../../hooks/useConfirm";
import AttendanceHeatmap, { AttendanceLegend } from "../../components/attendance/AttendanceHeatmap";
import { socketSubscribe } from "../../lib/socket";
import { useAuthContext } from "../../contexts/AuthContext";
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
  WEEKDAY_LABELS,
  addDaysToDateKey,
  fmtTimer,
  formatTime,
  formatVnDateShort,
  formatWeekdayShort,
  useAttendanceCountdown,
  useServerClockOffset,
  useSessionExpiryRefetch,
  useVnToday,
  vnDateKey,
  weekdayOfDateKey,
} from "../../lib/attendanceTime";

interface UpcomingLeave {
  date: string;
  status: string;
  note: string | null;
}

interface StatusData {
  session: { id: string; sessionDate: string; startedAt: string; endsAt: string; status: string; automatic: boolean } | null;
  checkIn: { status: string | null; checkInAt: string | null; note: string | null } | null;
  autoRecorded?: boolean;
  canCheckIn: boolean;
  canRequestLeave: boolean;
  canRequestFutureLeave?: boolean;
  scheduledToday: boolean;
  scheduledWeekdays?: number[];
  upcomingLeaves?: UpcomingLeave[];
  today?: string;
  serverTime?: string;
}

const STATUS_INFO: Record<
  string,
  { icon: typeof CheckCircle; color: string; bg: string; label: string; desc: string }
> = {
  pending: {
    icon: Clock,
    color: "text-muted-foreground",
    bg: "bg-muted",
    label: "Đang chờ duyệt",
    desc: "Giáo viên sẽ duyệt điểm danh của bạn",
  },
  present: {
    icon: CheckCircle,
    color: "text-emerald-700 dark:text-emerald-400",
    bg: "bg-emerald-500/10",
    label: "Đã điểm danh",
    desc: "Bạn đã điểm danh thành công",
  },
  late: {
    icon: Clock,
    color: "text-amber-700 dark:text-amber-400",
    bg: "bg-amber-500/10",
    label: "Trễ",
    desc: "Bạn điểm danh trễ",
  },
  absent: {
    icon: XCircle,
    color: "text-red-700 dark:text-red-400",
    bg: "bg-red-500/10",
    label: "Vắng",
    desc: "Bạn chưa điểm danh",
  },
  excused: {
    icon: FileText,
    color: "text-sky-700 dark:text-sky-400",
    bg: "bg-sky-500/10",
    label: "Có phép",
    desc: "Bạn đã xin nghỉ có phép",
  },
};

function StatBox({
  value,
  label,
  sublabel,
  className,
  valueClassName,
}: {
  value: string | number;
  label: string;
  sublabel?: string;
  className: string;
  valueClassName: string;
}) {
  return (
    <div className={cn("rounded-lg p-3 text-center", className)}>
      <div className={cn("text-lg font-semibold tabular-nums", valueClassName)}>{value}</div>
      <div className="text-xs text-muted-foreground">{label}</div>
      {sublabel ? <div className="mt-0.5 text-[10px] text-muted-foreground/80">{sublabel}</div> : null}
    </div>
  );
}

function nextScheduledDateKey(fromDateKey: string, weekdays: number[]): string {
  for (let offset = 1; offset <= 14; offset++) {
    const candidate = addDaysToDateKey(fromDateKey, offset);
    if (weekdays.includes(weekdayOfDateKey(candidate))) return candidate;
  }
  return addDaysToDateKey(fromDateKey, 1);
}

export default function StudentAttendance() {
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [leaveMode, setLeaveMode] = useState<"current" | "future">("current");
  const [leaveDate, setLeaveDate] = useState("");
  const [leaveReason, setLeaveReason] = useState("");
  const [months, setMonths] = useState(3);

  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirmContext();
  const { user } = useAuthContext();

  useEffect(() => {
    const unsub = socketSubscribe((msg) => {
      if (
        msg.type === "attendance.session_started" ||
        msg.type === "attendance.session_ended" ||
        msg.type === "attendance.schedule_updated" ||
        msg.type === "attendance.roster_updated" ||
        msg.type === "attendance.reviewed" ||
        msg.type === "attendance.auto_recorded" ||
        msg.type === "__socket_open" ||
        (msg.type === "attendance.updated" && msg.payload?.studentId === user?.id)
      ) {
        void qc.invalidateQueries({ queryKey: ["my-attendance-status"] });
        void qc.invalidateQueries({ queryKey: ["my-attendance-history"] });
      }
    });
    return unsub;
  }, [qc, user?.id]);

  const statusQuery = useQuery<StatusData>({
    queryKey: ["my-attendance-status"],
    queryFn: () => api.get<StatusData>("/attendance/my-status").then((r) => r.data),
    refetchInterval: 60000,
  });

  const historyQuery = useQuery({
    queryKey: ["my-attendance-history", months],
    queryFn: () => api.get(`/attendance/my-history?months=${months}`).then((r: any) => r.data),
  });

  const checkInMutation = useMutation({
    mutationFn: () => api.post("/attendance/check-in"),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["my-attendance-status"] });
      void qc.invalidateQueries({ queryKey: ["my-attendance-history"] });
      toast.success({ title: "Đã gửi điểm danh, chờ duyệt" });
      window.dispatchEvent(new CustomEvent("codeclass:mascot", { detail: { type: "checkin" } }));
    },
    onError: (err: any) => toast.error({ title: err.response?.data?.error || "Có lỗi xảy ra" }),
  });

  const leaveMutation = useMutation({
    mutationFn: (body: { reason: string; date: string }) => api.post("/attendance/request-leave", body),
    onSuccess: (res: any) => {
      void qc.invalidateQueries({ queryKey: ["my-attendance-status"] });
      void qc.invalidateQueries({ queryKey: ["my-attendance-history"] });
      toast.success({
        title: res?.data?.converted ? "Đã chuyển sang đơn xin nghỉ, chờ duyệt" : "Đã gửi đơn xin nghỉ, chờ duyệt",
      });
      setLeaveOpen(false);
      setLeaveReason("");
    },
    onError: (err: any) => toast.error({ title: err.response?.data?.error || "Có lỗi xảy ra" }),
  });

  const status: StatusData = statusQuery.data || {
    session: null,
    checkIn: null,
    autoRecorded: false,
    canCheckIn: false,
    canRequestLeave: false,
    canRequestFutureLeave: false,
    scheduledToday: false,
    scheduledWeekdays: [],
    upcomingLeaves: [],
  };

  const today = useVnToday(status.today);
  const clockOffsetMs = useServerClockOffset(status.serverTime);
  const history = historyQuery.data || { days: [], stats: {} };
  const sessionDay = status.session ? vnDateKey(new Date(status.session.sessionDate)) : today;
  const countdown = useAttendanceCountdown(status.session?.endsAt, clockOffsetMs);
  const isSessionActive = status.session?.status === "active" && countdown > 0;
  const scheduledWeekdays = status.scheduledWeekdays ?? [];
  const upcomingLeaves = status.upcomingLeaves ?? [];

  const refetchStatus = statusQuery.refetch;
  useSessionExpiryRefetch(status.session?.endsAt, status.session?.status, clockOffsetMs, async () => {
    await refetchStatus();
    void qc.invalidateQueries({ queryKey: ["my-attendance-history"] });
  });

  const openLeaveDialog = (mode: "current" | "future") => {
    setLeaveMode(mode);
    setLeaveReason("");
    setLeaveDate(mode === "current" ? sessionDay : nextScheduledDateKey(today, scheduledWeekdays));
    setLeaveOpen(true);
  };

  const handleCheckIn = async () => {
    const ok = await confirm({
      title: "Xác nhận điểm danh",
      message: "Xác nhận điểm danh hôm nay?",
      confirmLabel: "Điểm danh",
    });
    if (ok) checkInMutation.mutate();
  };

  const minFutureDate = addDaysToDateKey(today, 1);
  const maxFutureDate = addDaysToDateKey(today, 14);
  const pickedWeekdayValid =
    leaveMode === "current" ||
    (Boolean(leaveDate) && scheduledWeekdays.includes(weekdayOfDateKey(leaveDate)));

  const handleRequestLeave = () => {
    if (!leaveReason.trim()) {
      toast.error({ title: "Vui lòng nhập lý do nghỉ" });
      return;
    }
    if (!leaveDate || !pickedWeekdayValid) {
      toast.error({ title: "Vui lòng chọn đúng ngày có lịch học của bạn" });
      return;
    }
    leaveMutation.mutate({ reason: leaveReason.trim(), date: leaveDate });
  };

  const currentStatus = status.checkIn?.status;
  const statusInfo =
    currentStatus === "pending" && !status.checkIn?.checkInAt
      ? { ...STATUS_INFO.pending, label: "Đơn xin nghỉ chờ duyệt", desc: "Giáo viên sẽ xem lý do nghỉ của bạn" }
      : currentStatus === "present" && status.autoRecorded
        ? {
            ...STATUS_INFO.present,
            label: "Đã điểm danh tự động",
            desc: "Hệ thống tự ghi nhận khi bạn vào web",
          }
        : currentStatus
          ? STATUS_INFO[currentStatus]
          : null;

  const scheduleSummary = WEEKDAY_LABELS.filter((_, i) => scheduledWeekdays.includes(i + 1)).join(" · ");

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader
        title="Điểm danh"
        description="Điểm danh hàng ngày và xin nghỉ có phép"
      />

      <Card className={cn(isSessionActive ? "border-emerald-500/30" : "border-border")}>
        <CardContent className="p-5 sm:p-6">
          {statusQuery.isPending ? (
            <p className="text-sm text-muted-foreground">Đang tải…</p>
          ) : statusQuery.isError ? (
            <Button variant="outline" onClick={() => void refetchStatus()}>Tải lại trạng thái</Button>
          ) : (
            <div className="space-y-4">
              {status.session || currentStatus ? (
                <>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="text-sm text-muted-foreground">
                        {sessionDay === today
                          ? `Hôm nay • ${formatVnDateShort(today)} (${formatWeekdayShort(today)})`
                          : `Buổi học ${formatVnDateShort(sessionDay)} (${formatWeekdayShort(sessionDay)})`}
                      </div>
                      <div className="mt-1 flex items-center gap-3">
                        {isSessionActive ? (
                          <>
                            <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-400">
                              <div className="h-2.5 w-2.5 animate-pulse rounded-full bg-emerald-500" />
                              <span className="text-sm font-semibold">
                                {status.session?.automatic ? "Điểm danh tự động" : "Đang mở"}
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5">
                              <Timer className="h-5 w-5 text-muted-foreground" />
                              <span
                                className={cn(
                                  "text-xl font-semibold tabular-nums",
                                  countdown < 60 ? "text-destructive" : "text-foreground",
                                )}
                              >
                                {fmtTimer(countdown)}
                              </span>
                            </div>
                          </>
                        ) : status.session?.status === "active" ? (
                          <div className="flex items-center gap-2 text-muted-foreground">
                            <div className="h-2.5 w-2.5 rounded-full bg-amber-500" />
                            <span className="text-sm font-semibold">Đang chốt phiên…</span>
                          </div>
                        ) : status.session ? (
                          <div className="flex items-center gap-2 text-muted-foreground">
                            <div className="h-2.5 w-2.5 rounded-full bg-muted-foreground/50" />
                            <span className="text-sm font-semibold">Đã kết thúc</span>
                          </div>
                        ) : null}
                      </div>
                    </div>
                  </div>

                  {currentStatus && statusInfo ? (
                    <div className="space-y-2.5">
                      <div className={cn("flex items-start gap-4 rounded-xl p-4", statusInfo.bg)}>
                        <statusInfo.icon className={cn("mt-0.5 h-8 w-8 shrink-0", statusInfo.color)} />
                        <div className="min-w-0">
                          <div className={cn("font-semibold", statusInfo.color)}>{statusInfo.label}</div>
                          <div className="mt-0.5 text-sm text-muted-foreground">{statusInfo.desc}</div>
                          {status.checkIn?.checkInAt ? (
                            <div className="mt-1 text-xs text-muted-foreground">
                              Thời gian: {formatTime(status.checkIn.checkInAt)}
                            </div>
                          ) : null}
                          {status.checkIn?.note ? (
                            <div className="mt-1 text-xs text-muted-foreground [overflow-wrap:anywhere]">
                              Ghi chú: {status.checkIn.note}
                            </div>
                          ) : null}
                        </div>
                      </div>
                      {status.canRequestLeave && status.autoRecorded ? (
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => openLeaveDialog("current")}
                          className="w-full"
                        >
                          <FileText className="h-4 w-4" /> Không học được? Chuyển sang xin nghỉ có phép
                        </Button>
                      ) : null}
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {status.canCheckIn && isSessionActive ? (
                        <Button
                          onClick={handleCheckIn}
                          disabled={checkInMutation.isPending}
                          size="lg"
                          className="h-14 w-full bg-emerald-600 text-base text-white hover:bg-emerald-700"
                        >
                          <CheckCircle className="h-5 w-5" />{" "}
                          {checkInMutation.isPending ? "Đang điểm danh..." : "Điểm danh ngay"}
                        </Button>
                      ) : isSessionActive ? (
                        <p className="text-sm text-muted-foreground">
                          {status.session?.automatic
                            ? "Đang chờ hệ thống xác nhận bạn đã vào web."
                            : "Tài khoản không có trong danh sách của phiên này."}
                        </p>
                      ) : null}

                      {status.canRequestLeave && !currentStatus ? (
                        <Button variant="outline" onClick={() => openLeaveDialog("current")} className="w-full">
                          <FileText className="h-4 w-4" /> Xin nghỉ có phép
                        </Button>
                      ) : null}
                    </div>
                  )}
                </>
              ) : (
                <div className="rounded-xl border border-dashed border-border bg-muted/40 px-4 py-8 text-center">
                  <Calendar className="mx-auto h-10 w-10 text-muted-foreground/40" />
                  <p className="mt-3 text-sm font-medium text-muted-foreground">
                    {status.scheduledToday ? "Chưa có phiên điểm danh nào đang mở" : "Bạn không có lịch học hôm nay"}
                  </p>
                  {scheduleSummary ? (
                    <p className="mt-1 text-xs text-muted-foreground">Lịch học của bạn: {scheduleSummary}</p>
                  ) : null}
                  {status.canRequestLeave ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="mt-4"
                      onClick={() => openLeaveDialog("current")}
                    >
                      <FileText className="h-4 w-4" /> Xin nghỉ hôm nay
                    </Button>
                  ) : null}
                </div>
              )}

              {status.canRequestFutureLeave || upcomingLeaves.length > 0 ? (
                <div className="flex flex-col gap-2 border-t border-border pt-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="space-y-1 text-xs text-muted-foreground">
                    {upcomingLeaves.length > 0 ? (
                      <>
                        <p className="font-medium text-foreground">Đơn xin nghỉ sắp tới:</p>
                        <div className="flex flex-wrap gap-1.5">
                          {upcomingLeaves.map((leave) => (
                            <span
                              key={leave.date}
                              title={leave.note || undefined}
                              className={cn(
                                "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium",
                                leave.status === "excused"
                                  ? "bg-sky-500/15 text-sky-700 dark:text-sky-300"
                                  : "bg-muted text-muted-foreground",
                              )}
                            >
                              {formatWeekdayShort(leave.date)} {formatVnDateShort(leave.date)} ·{" "}
                              {leave.status === "excused" ? "Đã duyệt" : "Chờ duyệt"}
                            </span>
                          ))}
                        </div>
                      </>
                    ) : (
                      <span>Bận buổi tới? Bạn có thể gửi đơn xin nghỉ trước tối đa 14 ngày.</span>
                    )}
                  </div>
                  {status.canRequestFutureLeave ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="shrink-0"
                      onClick={() => openLeaveDialog("future")}
                    >
                      <CalendarPlus className="h-4 w-4" /> Xin nghỉ trước
                    </Button>
                  ) : null}
                </div>
              ) : null}
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-0">
          <div className="flex items-center justify-between px-5 pb-3 pt-5">
            <h3 className="text-sm font-semibold text-foreground">Lịch sử điểm danh</h3>
            <select
              value={months}
              onChange={(e) => setMonths(Number(e.target.value))}
              className="h-8 rounded-lg border border-input bg-card px-2.5 text-xs outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30 dark:bg-input/30"
            >
              <option value={1}>1 tháng</option>
              <option value={3}>3 tháng</option>
              <option value={6}>6 tháng</option>
            </select>
          </div>
          <div className="border-t border-border px-5 pb-5 pt-4">
            {historyQuery.isError ? (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
                <span>Không thể tải lịch sử điểm danh.</span>
                <Button size="sm" variant="outline" onClick={() => void historyQuery.refetch()}>
                  Thử lại
                </Button>
              </div>
            ) : (
            <>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
              <StatBox
                value={history.stats.present || 0}
                label="Có mặt"
                className="bg-emerald-500/10"
                valueClassName="text-emerald-700 dark:text-emerald-400"
              />
              <StatBox
                value={history.stats.late || 0}
                label="Trễ"
                className="bg-amber-500/10"
                valueClassName="text-amber-700 dark:text-amber-400"
              />
              <StatBox
                value={history.stats.absent || 0}
                label="Vắng"
                className="bg-red-500/10"
                valueClassName="text-red-700 dark:text-red-400"
              />
              <StatBox
                value={history.stats.excused || 0}
                label="Có phép"
                className="bg-sky-500/10"
                valueClassName="text-sky-700 dark:text-sky-400"
              />
              <StatBox
                value={history.stats.rate == null ? "—" : `${history.stats.rate}%`}
                label="Tỷ lệ"
                sublabel="Không trừ CP"
                className="bg-primary/10"
                valueClassName="text-primary"
              />
            </div>
            <div className="mt-4">
              <AttendanceHeatmap days={history.days} cellSize={14} />
              <div className="mt-3">
                <AttendanceLegend />
              </div>
            </div>
            </>
            )}
          </div>
        </CardContent>
      </Card>

      <Dialog open={leaveOpen} onOpenChange={(open) => !leaveMutation.isPending && setLeaveOpen(open)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>{leaveMode === "future" ? "Xin nghỉ trước" : "Xin nghỉ có phép"}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <label htmlFor="leave-date" className="mb-1.5 block text-xs font-medium text-muted-foreground">
                Ngày nghỉ
              </label>
              {leaveMode === "current" ? (
                <Input
                  id="leave-date"
                  type="text"
                  value={leaveDate ? `${formatWeekdayShort(leaveDate)}, ${formatVnDateShort(leaveDate)}` : ""}
                  disabled
                />
              ) : (
                <>
                  <Input
                    id="leave-date"
                    type="date"
                    min={minFutureDate}
                    max={maxFutureDate}
                    value={leaveDate}
                    onChange={(e) => setLeaveDate(e.target.value)}
                  />
                  {scheduleSummary ? (
                    <p className={cn("mt-1 text-[11px]", pickedWeekdayValid ? "text-muted-foreground" : "text-destructive")}>
                      {pickedWeekdayValid
                        ? `Lịch học: ${scheduleSummary} (tối đa 14 ngày tới)`
                        : `Ngày đã chọn không nằm trong lịch học (${scheduleSummary}).`}
                    </p>
                  ) : null}
                </>
              )}
            </div>
            {leaveMode === "current" && status.autoRecorded ? (
              <p className="rounded-lg bg-amber-500/10 px-3 py-2 text-xs text-amber-900 dark:text-amber-200">
                Trạng thái “Đã điểm danh tự động” sẽ được chuyển thành đơn xin nghỉ chờ giáo viên duyệt.
              </p>
            ) : null}
            <div>
              <label htmlFor="leave-reason" className="mb-1.5 block text-xs font-medium text-muted-foreground">
                Lý do nghỉ
              </label>
              <textarea
                id="leave-reason"
                value={leaveReason}
                maxLength={500}
                onChange={(e) => setLeaveReason(e.target.value)}
                placeholder="Nhập lý do nghỉ..."
                className="min-h-[100px] w-full resize-none rounded-lg border border-input bg-card px-3 py-2 text-sm outline-none transition-colors placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30 dark:bg-input/30"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" disabled={leaveMutation.isPending} onClick={() => setLeaveOpen(false)}>
              Hủy
            </Button>
            <Button
              onClick={handleRequestLeave}
              disabled={leaveMutation.isPending || !leaveReason.trim() || !pickedWeekdayValid}
            >
              {leaveMutation.isPending ? "Đang gửi..." : "Xác nhận"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
