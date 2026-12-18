import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Check, ChevronLeft, ChevronRight, Clock3, Minus, ShieldCheck, X } from "lucide-react";
import api from "../../lib/api";
import { displayStudentName } from "../../lib/studentName";
import { formatWeekdayShort, vnDateKey } from "../../lib/attendanceTime";
import { Button } from "../../components/ui/button";

interface PublicSheetDay {
  date: string;
  status: string | null;
}

interface PublicSheetStudent {
  id: string;
  fullName: string;
  days: PublicSheetDay[];
}

interface PublicSheetResponse {
  month: string;
  dates: string[];
  students: PublicSheetStudent[];
}

const statusMeta: Record<string, { label: string; className: string; Icon: typeof Check }> = {
  present: {
    label: "Có mặt",
    className: "bg-emerald-500/15 text-emerald-700 ring-1 ring-emerald-500/35 dark:text-emerald-300",
    Icon: Check,
  },
  late: {
    label: "Đi trễ",
    className: "bg-amber-500/15 text-amber-800 ring-1 ring-amber-500/40 dark:text-amber-300",
    Icon: Clock3,
  },
  absent: {
    label: "Vắng",
    className: "bg-red-500/15 text-red-700 ring-1 ring-red-500/35 dark:text-red-300",
    Icon: X,
  },
  excused: {
    label: "Có phép",
    className: "bg-sky-500/15 text-sky-700 ring-1 ring-sky-500/35 dark:text-sky-300",
    Icon: ShieldCheck,
  },
};

function StatusCell({ status }: { status: string | null }) {
  const meta = status ? statusMeta[status] : null;
  if (!meta) {
    return (
      <span
        title="Chưa có dữ liệu"
        aria-label="Chưa có dữ liệu"
        className="inline-flex h-7 w-7 items-center justify-center rounded-full text-muted-foreground/50"
      >
        <Minus className="h-3.5 w-3.5" />
      </span>
    );
  }
  const Icon = meta.Icon;
  return (
    <span
      title={meta.label}
      aria-label={meta.label}
      className={`inline-flex h-7 w-7 items-center justify-center rounded-full ${meta.className}`}
    >
      <Icon className="h-4 w-4 stroke-[2.5]" />
    </span>
  );
}

function shiftMonth(monthKey: string, offset: number): string {
  const [year, month] = monthKey.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1 + offset, 1)).toISOString().slice(0, 7);
}

export default function PublicAttendance() {
  const currentMonth = vnDateKey(new Date()).slice(0, 7);
  const [month, setMonth] = useState(currentMonth);

  const { data, isLoading, isError, refetch } = useQuery<PublicSheetResponse>({
    queryKey: ["public-attendance", month],
    queryFn: () => api.get<PublicSheetResponse>(`/attendance/public-sheet?month=${month}`).then((r) => r.data),
  });

  const monthLabel = new Intl.DateTimeFormat("vi-VN", {
    year: "numeric",
    month: "long",
    timeZone: "UTC",
  }).format(new Date(`${month}-01T00:00:00Z`));

  const canGoNext = month < currentMonth;
  const students = data?.students ?? [];
  const dates = data?.dates ?? [];

  return (
    <main className="mx-auto min-h-screen max-w-7xl bg-background p-4 text-foreground sm:p-6">
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Điểm danh học sinh</h1>
          <p className="text-sm text-muted-foreground">Bảng xem công khai · {monthLabel}</p>
        </div>
        <div className="flex items-center gap-1">
          <Button
            type="button"
            variant="outline"
            size="icon-sm"
            onClick={() => setMonth((m) => shiftMonth(m, -1))}
            aria-label="Tháng trước"
          >
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <span className="inline-flex h-8 min-w-[132px] items-center justify-center rounded-lg border border-border bg-card px-3 text-sm font-medium capitalize">
            {monthLabel}
          </span>
          <Button
            type="button"
            variant="outline"
            size="icon-sm"
            disabled={!canGoNext}
            onClick={() => setMonth((m) => shiftMonth(m, 1))}
            aria-label="Tháng sau"
          >
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      </div>

      <div className="mb-4 flex flex-wrap gap-2 text-xs">
        {Object.values(statusMeta).map(({ label, className, Icon }) => (
          <span key={label} className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-medium ${className}`}>
            <Icon className="h-3.5 w-3.5" />
            {label}
          </span>
        ))}
        <span className="inline-flex items-center gap-1.5 rounded-full bg-muted px-2.5 py-1 font-medium text-muted-foreground">
          <Minus className="h-3.5 w-3.5" />
          Chưa có dữ liệu
        </span>
      </div>

      {isLoading ? (
        <div className="overflow-hidden rounded-xl border border-border bg-card">
          <div className="skeleton-shimmer h-64 bg-muted" />
        </div>
      ) : isError ? (
        <div className="rounded-xl border border-border bg-card p-8 text-center">
          <p className="text-sm text-muted-foreground">Không tải được bảng điểm danh. Vui lòng thử lại.</p>
          <Button type="button" variant="outline" className="mt-3" onClick={() => void refetch()}>
            Tải lại
          </Button>
        </div>
      ) : students.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border bg-muted/40 p-10 text-center text-sm text-muted-foreground">
          Chưa có dữ liệu điểm danh cho tháng này.
        </div>
      ) : (
        <div className="max-h-[calc(100vh-230px)] overflow-auto rounded-xl border border-border bg-card shadow-sm">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="border-b border-border">
                <th className="sticky left-0 top-0 z-30 min-w-[170px] bg-muted px-3 py-2.5 text-left font-semibold text-foreground">
                  Học sinh
                </th>
                {dates.map((d) => (
                  <th
                    key={d}
                    className="sticky top-0 z-20 min-w-[44px] bg-muted px-1.5 py-2 text-center font-semibold text-foreground"
                  >
                    <div className="text-xs tabular-nums">{d.slice(-2)}</div>
                    <div className="text-[10px] font-normal text-muted-foreground">{formatWeekdayShort(d)}</div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {students.map((s) => (
                <tr key={s.id} className="hover:bg-muted/40">
                  <td title={s.fullName} className="sticky left-0 z-10 bg-card px-3 py-2.5 font-medium text-foreground">
                    {displayStudentName(s.fullName)}
                  </td>
                  {s.days.map((d) => (
                    <td key={d.date} className="px-1.5 py-2 text-center">
                      <StatusCell status={d.status} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </main>
  );
}
