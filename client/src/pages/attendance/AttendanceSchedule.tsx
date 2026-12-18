import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Info, Pencil, RefreshCw, Search, Users } from "lucide-react";
import { Button } from "../../components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "../../components/ui/dialog";
import { Input } from "../../components/ui/input";
import { StudentName } from "../../components/ui/StudentName";
import { useToast } from "../../hooks/useToast";
import api from "../../lib/api";
import { WEEKDAY_LABELS } from "../../lib/attendanceTime";
import { cn } from "../../lib/utils";

interface ScheduleStudent {
  id: string;
  fullName: string;
  nickname: string | null;
  weekdays: number[];
  groupNames: string[];
  groupWeekdays: number[];
}

interface ClassGroupOption {
  id: string;
  name: string;
  weekdays: number[];
}

interface ScheduleResponse {
  students: ScheduleStudent[];
  classGroups: ClassGroupOption[];
  syncableCount: number;
  unscheduledCount: number;
}

interface AttendanceScheduleProps {
  rosterLocked?: boolean;
  rosterCount?: number;
  scheduledCount?: number;
  onSyncRoster?: () => void;
  syncingRoster?: boolean;
}

function formatWeekdays(days: number[]): string {
  return WEEKDAY_LABELS.filter((_, index) => days.includes(index + 1)).join(" · ");
}

const DEFAULT_PRESETS: Array<{ label: string; weekdays: number[] }> = [
  { label: "T2 · T4 · T6", weekdays: [1, 3, 5] },
  { label: "T3 · T5 · T7", weekdays: [2, 4, 6] },
];

export default function AttendanceSchedule({
  rosterLocked = false,
  rosterCount = 0,
  scheduledCount = 0,
  onSyncRoster,
  syncingRoster = false,
}: AttendanceScheduleProps) {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<"all" | "unscheduled" | "scheduled">("all");
  const [checkedIds, setCheckedIds] = useState<string[]>([]);
  const [editing, setEditing] = useState<ScheduleStudent | null>(null);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [selectedDays, setSelectedDays] = useState<number[]>([]);

  const queryClient = useQueryClient();
  const toast = useToast();

  const schedule = useQuery({
    queryKey: ["attendance-schedule"],
    queryFn: () => api.get<ScheduleResponse>("/attendance/schedule").then(({ data }) => data),
  });

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ["attendance-schedule"] });
    void queryClient.invalidateQueries({ queryKey: ["attendance-active-session"] });
  };

  const update = useMutation({
    mutationFn: (payload: { studentId: string; weekdays: number[] }) => api.put("/attendance/schedule", payload),
    onSuccess: () => {
      invalidate();
      setEditing(null);
      toast.success({ title: "Đã lưu lịch học" });
    },
    onError: () => toast.error({ title: "Không lưu được lịch học" }),
  });

  const bulkUpdate = useMutation({
    mutationFn: (payload: { studentIds: string[]; weekdays: number[] }) =>
      api.put<{ updatedCount: number }>("/attendance/schedule/bulk", payload).then((r) => r.data),
    onSuccess: (data) => {
      invalidate();
      setBulkOpen(false);
      setCheckedIds([]);
      toast.success({ title: `Đã cập nhật lịch cho ${data.updatedCount} học sinh` });
    },
    onError: (err: any) =>
      toast.error({ title: err.response?.data?.error || "Không lưu được lịch học hàng loạt" }),
  });

  const syncGroups = useMutation({
    mutationFn: () =>
      api
        .post<{ updatedCount: number; skippedAlreadySet: number; ungroupedCount: number }>(
          "/attendance/schedule/sync-from-groups",
          { overwrite: false },
        )
        .then((r) => r.data),
    onSuccess: (data) => {
      invalidate();
      if (data.updatedCount > 0) {
        toast.success({
          title: `Đã đồng bộ lịch cho ${data.updatedCount} học sinh`,
          message:
            data.ungroupedCount > 0
              ? `Còn ${data.ungroupedCount} em chưa thuộc nhóm lớp nào, cần xếp lịch thủ công.`
              : undefined,
        });
      } else {
        toast.info({ title: "Không có học sinh nào cần đồng bộ thêm từ nhóm lớp" });
      }
    },
    onError: (err: any) =>
      toast.error({ title: err.response?.data?.error || "Không đồng bộ được từ nhóm lớp" }),
  });

  const allStudents = schedule.data?.students ?? [];
  const classGroups = (schedule.data?.classGroups ?? []).filter((g) => g.weekdays.length > 0);
  const syncableCount = schedule.data?.syncableCount ?? 0;
  const unscheduledCount = schedule.data?.unscheduledCount ?? 0;
  const presets = classGroups.length > 0
    ? classGroups.map((g) => ({ label: g.name, weekdays: g.weekdays }))
    : DEFAULT_PRESETS;

  const searchKey = search.trim().toLocaleLowerCase("vi");
  const students = allStudents.filter((student) => {
    if (filter === "unscheduled" && student.weekdays.length > 0) return false;
    if (filter === "scheduled" && student.weekdays.length === 0) return false;
    if (!searchKey) return true;
    const haystack = `${student.fullName} ${student.nickname ?? ""} ${student.groupNames.join(" ")}`.toLocaleLowerCase("vi");
    return haystack.includes(searchKey);
  });

  const checkedSet = new Set(checkedIds);
  const visibleIds = students.map((s) => s.id);
  const allVisibleChecked = visibleIds.length > 0 && visibleIds.every((id) => checkedSet.has(id));

  const toggleAllVisible = () => {
    if (allVisibleChecked) {
      setCheckedIds((prev) => prev.filter((id) => !visibleIds.includes(id)));
    } else {
      setCheckedIds((prev) => [...new Set([...prev, ...visibleIds])]);
    }
  };

  const toggleOne = (id: string) => {
    setCheckedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const toggleDay = (day: number) => {
    setSelectedDays((prev) => (prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day].sort((a, b) => a - b)));
  };

  const rosterOutOfSync = rosterLocked && scheduledCount !== rosterCount;

  return (
    <section aria-label="Lịch học theo tuần" className="space-y-3">
      {rosterLocked ? (
        <div
          className={cn(
            "flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs",
            rosterOutOfSync
              ? "border-amber-500/40 bg-amber-500/10 text-amber-900 dark:text-amber-200"
              : "border-border bg-muted/40 text-muted-foreground",
          )}
        >
          <span className="inline-flex items-center gap-2">
            <Info className="h-4 w-4 shrink-0" />
            {rosterOutOfSync
              ? `Danh sách phiên hôm nay đang khóa ${rosterCount} em, trong khi lịch mới có ${scheduledCount} em.`
              : "Phiên hôm nay đã khóa danh sách. Nếu thay đổi lịch hôm nay, bấm Đồng bộ lịch để áp dụng ngay."}
          </span>
          {onSyncRoster ? (
            <Button
              type="button"
              size="xs"
              variant={rosterOutOfSync ? "default" : "outline"}
              disabled={syncingRoster}
              onClick={onSyncRoster}
            >
              <RefreshCw className={cn("h-3 w-3", syncingRoster && "animate-spin")} />
              Đồng bộ lịch hôm nay
            </Button>
          ) : null}
        </div>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-60">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              aria-label="Tìm học sinh"
              placeholder="Tìm học sinh hoặc lớp…"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              className="pl-9"
            />
          </div>
          <div className="inline-flex max-w-full flex-wrap gap-0.5 rounded-lg border border-border bg-card p-0.5 text-xs">
            {(
              [
                ["all", `Tất cả (${allStudents.length})`],
                ["unscheduled", `Chưa xếp lịch (${unscheduledCount})`],
                ["scheduled", `Đã xếp lịch (${allStudents.length - unscheduledCount})`],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilter(key)}
                className={cn(
                  "rounded-md px-2.5 py-1.5 font-medium transition-colors",
                  filter === key ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {syncableCount > 0 ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={syncGroups.isPending}
            onClick={() => syncGroups.mutate()}
          >
            <Users className="h-4 w-4" />
            {syncGroups.isPending ? "Đang đồng bộ…" : `Đồng bộ từ nhóm lớp (${syncableCount})`}
          </Button>
        ) : null}
      </div>

      {checkedIds.length > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-primary/30 bg-primary/5 px-3.5 py-2 text-xs">
          <span className="font-medium text-foreground">Đã chọn {checkedIds.length} học sinh</span>
          <div className="flex flex-wrap items-center gap-1.5">
            {presets.slice(0, 3).map((preset) => (
              <Button
                key={preset.label}
                type="button"
                size="xs"
                variant="outline"
                disabled={bulkUpdate.isPending}
                onClick={() => bulkUpdate.mutate({ studentIds: checkedIds, weekdays: preset.weekdays })}
              >
                Gán {preset.label}
              </Button>
            ))}
            <Button
              type="button"
              size="xs"
              disabled={bulkUpdate.isPending}
              onClick={() => {
                setSelectedDays([]);
                setBulkOpen(true);
              }}
            >
              Chọn ngày tùy chỉnh…
            </Button>
            <Button type="button" size="xs" variant="ghost" onClick={() => setCheckedIds([])}>
              Bỏ chọn
            </Button>
          </div>
        </div>
      ) : null}

      {schedule.isPending ? (
        <p className="p-4 text-sm text-muted-foreground">Đang tải lịch học…</p>
      ) : schedule.isError ? (
        <Button variant="outline" onClick={() => void schedule.refetch()}>
          Tải lại lịch học
        </Button>
      ) : students.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border bg-muted/40 p-8 text-center text-sm text-muted-foreground">
          Không tìm thấy học sinh phù hợp.
        </p>
      ) : (
        <div className="overflow-hidden rounded-xl border border-border bg-card">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-border bg-muted/40 text-xs text-muted-foreground">
              <tr>
                <th scope="col" className="w-10 px-3 py-2.5">
                  <input
                    type="checkbox"
                    aria-label="Chọn tất cả học sinh đang hiển thị"
                    className="accent-primary"
                    checked={allVisibleChecked}
                    onChange={toggleAllVisible}
                  />
                </th>
                <th scope="col" className="px-2 py-2.5 font-medium">Học sinh</th>
                <th scope="col" className="px-2 py-2.5 font-medium">Ngày học</th>
                <th scope="col" className="w-12"><span className="sr-only">Thao tác</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {students.map((student) => (
                <tr key={student.id} className="hover:bg-muted/30">
                  <td className="px-3 py-2.5">
                    <input
                      type="checkbox"
                      aria-label={`Chọn ${student.fullName}`}
                      className="accent-primary"
                      checked={checkedSet.has(student.id)}
                      onChange={() => toggleOne(student.id)}
                    />
                  </td>
                  <td className="px-2 py-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <StudentName fullName={student.fullName} nickname={student.nickname} />
                      {student.groupNames.map((name) => (
                        <span
                          key={name}
                          className="rounded-md bg-secondary px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground"
                        >
                          {name}
                        </span>
                      ))}
                    </div>
                  </td>
                  <td className="px-2 py-2.5 text-muted-foreground">
                    {student.weekdays.length > 0 ? (
                      <span className="text-foreground">{formatWeekdays(student.weekdays)}</span>
                    ) : (
                      <span className="text-amber-700 dark:text-amber-400">Chưa xếp lịch</span>
                    )}
                  </td>
                  <td className="px-2 text-right">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Sửa lịch của ${student.fullName}`}
                      onClick={() => {
                        setSelectedDays(student.weekdays);
                        setEditing(student);
                      }}
                    >
                      <Pencil className="h-4 w-4" />
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Dialog open={editing !== null || bulkOpen} onOpenChange={(open) => {
        if (!open && !update.isPending && !bulkUpdate.isPending) {
          setEditing(null);
          setBulkOpen(false);
        }
      }}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>
              {editing ? `Lịch học của ${editing.fullName}` : `Xếp lịch cho ${checkedIds.length} học sinh`}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="flex flex-wrap gap-1.5">
              {presets.map((preset) => (
                <Button
                  key={preset.label}
                  type="button"
                  size="xs"
                  variant="outline"
                  onClick={() => setSelectedDays([...preset.weekdays])}
                >
                  {preset.label}
                </Button>
              ))}
              {editing && editing.groupWeekdays.length > 0 ? (
                <Button
                  type="button"
                  size="xs"
                  variant="secondary"
                  onClick={() => setSelectedDays([...editing.groupWeekdays])}
                >
                  Theo nhóm ({formatWeekdays(editing.groupWeekdays)})
                </Button>
              ) : null}
            </div>
            <fieldset className="flex flex-wrap gap-2">
              <legend className="sr-only">Ngày học hằng tuần</legend>
              {WEEKDAY_LABELS.map((label, index) => (
                <label
                  key={label}
                  className={cn(
                    "flex cursor-pointer items-center gap-1.5 rounded-md border px-2.5 py-2 text-sm transition-colors",
                    selectedDays.includes(index + 1) ? "border-primary bg-primary/10 text-foreground" : "border-border",
                  )}
                >
                  <input
                    type="checkbox"
                    className="accent-primary"
                    checked={selectedDays.includes(index + 1)}
                    onChange={() => toggleDay(index + 1)}
                  />
                  {label}
                </label>
              ))}
            </fieldset>
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={update.isPending || bulkUpdate.isPending}
              onClick={() => {
                setEditing(null);
                setBulkOpen(false);
              }}
            >
              Hủy
            </Button>
            <Button
              type="button"
              disabled={update.isPending || bulkUpdate.isPending}
              onClick={() => {
                if (editing) {
                  update.mutate({ studentId: editing.id, weekdays: selectedDays });
                } else if (bulkOpen && checkedIds.length > 0) {
                  bulkUpdate.mutate({ studentIds: checkedIds, weekdays: selectedDays });
                }
              }}
            >
              {update.isPending || bulkUpdate.isPending ? "Đang lưu…" : "Lưu lịch"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
