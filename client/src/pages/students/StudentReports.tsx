import { useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import { CalendarCheck, ChevronLeft, ChevronRight, ClipboardCheck, Code2, FileChartColumn, ListChecks, Search } from "lucide-react";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import { StudentName } from "../../components/ui/StudentName";
import { useAuthContext } from "../../contexts/AuthContext";
import api from "../../lib/api";
import { isStaff } from "../../lib/roles";
import { cn } from "../../lib/utils";
import StudentReportPreview from "./StudentReportPreview";
import { displayDay, displayTimestamp, periodTabs, type Notes, type Period, type Report, type Student } from "./studentReportDocument";

type RosterStudent = Student & { state: "published" | "changes" | "draft" | "none" };

const rosterStatus = {
  none: { text: "Chưa có", color: "text-muted-foreground" },
  draft: { text: "Nháp", color: "text-amber-700 dark:text-amber-300" },
  changes: { text: "Có nháp mới", color: "text-amber-700 dark:text-amber-300" },
  published: { text: "Đã chia sẻ", color: "text-emerald-700 dark:text-emerald-300" },
};
const emptyNotes: Notes = { comment: "", nextSteps: "" };

function errorMessage(error: unknown) {
  if (typeof error === "object" && error && "response" in error) {
    const response = error.response as { data?: { error?: string } } | undefined;
    if (response?.data?.error) return response.data.error;
  }
  return "Không tải được dữ liệu. Vui lòng thử lại.";
}

function Metric({ title, value, detail, icon, ratio }: {
  title: string; value: string | number; detail: string; icon: ReactNode; ratio?: number | null;
}) {
  return (
    <div className="flex min-w-0 flex-col rounded-lg border border-border bg-card px-3 py-2.5">
      <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">{icon}{title}</div>
      <p className="mt-1 text-xl font-semibold tabular-nums tracking-tight sm:text-2xl">{value}</p>
      <p className="text-[11px] text-muted-foreground">{detail}</p>
      {ratio != null && (
        <div className="mt-2 h-1 overflow-hidden rounded-full bg-muted" role="progressbar" aria-label={title} aria-valuenow={ratio} aria-valuemin={0} aria-valuemax={100}>
          <div className="h-full rounded-full bg-primary/70" style={{ width: `${ratio}%` }} />
        </div>
      )}
    </div>
  );
}

function TeacherFeedback({ report, canWrite, onSaved }: { report: Report; canWrite: boolean; onSaved: () => Promise<unknown> }) {
  const { feedback } = report;
  const [edit, setEdit] = useState<{ fields: Notes; revision: number } | null>(null);
  const [status, setStatus] = useState("");
  const fields = edit?.fields ?? feedback.draft ?? emptyNotes;
  const revision = edit?.revision ?? feedback.revision ?? 0;
  const hasText = !!(fields.comment.trim() || fields.nextSteps.trim());
  const published = feedback.published;
  const save = useMutation({
    mutationFn: (action: "save" | "publish" | "hide") => api.put("/student-reports/feedback", {
      studentId: report.student.id, period: report.period.type,
      anchor: report.period.type === "overall" ? undefined : report.period.key,
      action, fields, revision,
    }),
    onSuccess: async (_data, action) => {
      await onSaved();
      if (action === "hide" && edit) {
        setEdit({ ...edit, revision: (feedback.revision ?? revision) + 1 });
      } else {
        setEdit(null);
      }
      setStatus(action === "publish" ? "Đã chia sẻ với học sinh." : action === "hide" ? "Đã ẩn nhận xét." : "Đã lưu nháp.");
    },
    onError: () => setStatus(""),
  });

  if (!canWrite) {
    return (
      <section className="space-y-2 rounded-lg border border-border bg-card px-3.5 py-3">
        <h2 className="text-sm font-semibold">Nhận xét của giáo viên</h2>
        {published ? (
          <>
            {(published.author || published.at) && <p className="text-xs text-muted-foreground">{[published.author, published.at && displayTimestamp(published.at)].filter(Boolean).join(" · ")}</p>}
            {published.fields.comment && <p className="whitespace-pre-wrap break-words text-sm">{published.fields.comment}</p>}
            {published.fields.nextSteps && <div className="rounded-md bg-primary/5 p-2.5"><h3 className="mb-1 text-xs font-semibold text-primary">Mục tiêu tiếp theo</h3><p className="whitespace-pre-wrap break-words text-sm">{published.fields.nextSteps}</p></div>}
          </>
        ) : <p className="text-sm text-muted-foreground">Chưa có nhận xét cho kỳ này.</p>}
      </section>
    );
  }

  return (
    <section className="space-y-2.5 rounded-lg border border-border bg-card px-3.5 py-3">
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <h2 className="text-sm font-semibold">Nhận xét của giáo viên</h2>
        <span className={cn("text-xs font-medium", published ? rosterStatus.published.color : rosterStatus.draft.color)}>
          {published ? "Đã chia sẻ" : "Chưa chia sẻ"}
        </span>
      </div>
      {([["comment", "Nhận xét", 2500], ["nextSteps", "Mục tiêu tiếp theo", 1200]] as const).map(([key, label, max]) => (
        <label key={key} className="block space-y-1 text-xs font-medium">
          <span>{label}</span>
          <textarea
            value={fields[key]}
            disabled={save.isPending}
            rows={key === "comment" ? 3 : 2}
            maxLength={max}
            onChange={(event) => {
              setStatus("");
              setEdit({ revision, fields: { ...fields, [key]: event.target.value } });
            }}
            className="block w-full resize-y rounded-md border border-input bg-background px-2.5 py-2 text-sm font-normal outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
          />
        </label>
      ))}
      {save.isError && (
        <div role="alert" className="flex flex-wrap items-center gap-2 text-xs text-destructive">
          {errorMessage(save.error)}
          <Button type="button" size="xs" variant="outline" onClick={async () => {
            await onSaved();
            setEdit(null);
            save.reset();
          }}>Tải bản lưu</Button>
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span role="status" className="text-xs text-muted-foreground">{status || (published ? "Lưu nháp để chỉnh trước khi chia sẻ lại." : "Chỉ giáo viên xem được bản nháp.")}</span>
        <div className="flex flex-wrap items-center gap-1.5">
          {published && <Button size="sm" variant="ghost" disabled={save.isPending} onClick={() => save.mutate("hide")}>Ẩn nhận xét</Button>}
          <Button size="sm" variant="outline" disabled={save.isPending || (!hasText && !feedback.draft)} onClick={() => save.mutate("save")}>Lưu nháp</Button>
          <Button size="sm" disabled={!hasText || save.isPending} onClick={() => save.mutate("publish")}>Chia sẻ</Button>
        </div>
      </div>
    </section>
  );
}

function ReportBody({ report, canWrite, onSaved }: { report: Report; canWrite: boolean; onSaved: () => Promise<unknown> }) {
  const { attendance, assignments, practice, skills, streak } = report.metrics;
  const attendanceCount = attendance.present + attendance.late;
  const assignmentRate = assignments.total ? Math.round(100 * assignments.passed / assignments.total) : null;
  return (
    <div className="min-w-0 space-y-3">
      <div className="grid grid-cols-2 gap-2 xl:grid-cols-4">
        <Metric title="Chuyên cần" value={attendance.held ? `${attendanceCount}/${attendance.held}` : "—"} detail={attendance.held ? `${attendance.rate}% có mặt` : "Chưa có buổi điểm danh"} icon={<CalendarCheck className="size-3.5 shrink-0 text-primary" />} ratio={attendance.rate} />
        <Metric title="Bài được giao" value={`${assignments.passed}/${assignments.total}`} detail={assignments.overdueCount ? `${assignments.overdueCount} bài quá hạn` : "Bài đã hoàn thành"} icon={<ClipboardCheck className="size-3.5 shrink-0 text-primary" />} ratio={assignmentRate} />
        <Metric title="Đề luyện tập" value={practice.problemsSolvedInPeriod} detail={`${practice.submissionsInPeriod} lượt nộp`} icon={<Code2 className="size-3.5 shrink-0 text-primary" />} />
        <Metric title="Quiz đạt" value={`${practice.quizzesPassedInPeriod}/${practice.quizzesAttemptedInPeriod}`} detail={`${practice.lessonsCompletedInPeriod} bài học đã xong`} icon={<ListChecks className="size-3.5 shrink-0 text-primary" />} />
      </div>
      <div className="grid gap-2 md:grid-cols-2">
        <section className="rounded-lg border border-border bg-card px-3.5 py-3">
          <h2 className="mb-2 text-sm font-semibold">Chuyên cần và bài tập</h2>
          <dl className="grid grid-cols-2 gap-1.5 text-xs">
            {[["Đúng giờ", attendance.present], ["Đi muộn", attendance.late], ["Vắng", attendance.absent], ["Có phép", attendance.excused], ["Nộp muộn", assignments.lateCount], ["Quá hạn", assignments.overdueCount]].map(([label, value]) => (
              <div key={label} className="flex min-w-0 justify-between gap-1.5 rounded-md bg-muted/40 px-2 py-1.5"><dt className="text-muted-foreground">{label}</dt><dd className="font-semibold tabular-nums">{value}</dd></div>
            ))}
          </dl>
          {assignments.overdueTitles.length > 0 && <p className="mt-2 break-words text-xs text-muted-foreground">Quá hạn · {assignments.overdueTitles.slice(0, 3).join(", ")}{assignments.overdueTitles.length > 3 ? ` và ${assignments.overdueTitles.length - 3} bài khác` : ""}</p>}
        </section>
        <section className="rounded-lg border border-border bg-card px-3.5 py-3">
          <h2 className="mb-2 text-sm font-semibold">Kiểm tra và kỹ năng</h2>
          {practice.latestExam ? (
            <p className="mb-2 flex flex-wrap items-baseline justify-between gap-1 text-xs"><span className="min-w-0 break-words font-medium">{practice.latestExam.title}</span><span className="text-muted-foreground">{practice.latestExam.scoreText}</span></p>
          ) : <p className="mb-2 text-xs text-muted-foreground">Chưa có bài thi trong kỳ.</p>}
          {streak > 0 && <p className="mb-2 text-xs text-muted-foreground">Chuỗi học hiện tại · {streak} ngày</p>}
          <p className="text-[11px] font-medium text-muted-foreground">Kỹ năng hiện tại</p>
          {skills.strongest.length > 0 && <p className="mt-0.5 break-words text-xs"><strong className="font-medium text-emerald-700 dark:text-emerald-300">Vững</strong> · {skills.strongest.map((skill) => skill.name).join(", ")}</p>}
          {skills.weakest.length > 0 && <p className="mt-0.5 break-words text-xs"><strong className="font-medium text-amber-700 dark:text-amber-300">Cần ôn</strong> · {skills.weakest.map((skill) => skill.name).join(", ")}</p>}
          {skills.strongest.length === 0 && skills.weakest.length === 0 && <p className="mt-0.5 text-xs text-muted-foreground">Chưa có dữ liệu tổng hợp.</p>}
        </section>
      </div>
      <TeacherFeedback report={report} canWrite={canWrite} onSaved={onSaved} />
    </div>
  );
}

export default function StudentReports() {
  const { user } = useAuthContext();
  const staff = isStaff(user?.role);
  const canWrite = user?.role === "teacher" || user?.role === "admin";
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState("");
  const requestedPeriod = params.get("period");
  const period = periodTabs.find(([key]) => key === requestedPeriod)?.[0] ?? "week";
  const anchor = period === "overall" ? undefined : params.get("anchor") ?? undefined;
  const periodParams = { period, anchor };
  const cache = useQueryClient();
  const roster = useQuery({
    queryKey: ["student-report-roster", user?.id, period, anchor],
    queryFn: () => api.get<RosterStudent[]>("/student-reports/roster", { params: periodParams }).then((response) => response.data),
    enabled: staff,
  });
  const selectedId = params.get("studentId");
  const studentId = staff ? selectedId || roster.data?.[0]?.id : user?.id;
  const report = useQuery({
    queryKey: ["student-report", user?.id, studentId, period, anchor],
    queryFn: () => api.get<Report>("/student-reports", { params: { ...periodParams, studentId } }).then((response) => response.data),
    enabled: !!studentId,
  });
  const reportKey = report.data && `${report.data.student.id}:${report.data.period.type}:${report.data.period.key}`;
  const rosterResults = roster.data?.filter((student) => `${student.fullName} ${student.nickname ?? ""}`.toLowerCase().includes(search.trim().toLowerCase()));
  const selectStudent = (id: string) => setParams((previous) => {
    const next = new URLSearchParams(previous);
    next.set("studentId", id);
    return next;
  });
  const selectPeriod = (nextPeriod: Period, date?: string) => setParams((previous) => {
    const next = new URLSearchParams(previous);
    next.set("period", nextPeriod);
    if (date) next.set("anchor", date);
    else next.delete("anchor");
    return next;
  });

  return (
    <div className="mx-auto max-w-6xl space-y-3">
      <header className="flex flex-wrap items-center gap-2.5 rounded-lg border border-border bg-card px-3.5 py-3">
        <span className="grid size-9 place-items-center rounded-md bg-primary/10 text-primary"><FileChartColumn className="size-[18px]" /></span>
        <div className="min-w-0 flex-1">
          <h1 className="text-lg font-semibold tracking-tight">Phiếu báo cáo</h1>
          {report.data && <StudentName {...report.data.student} inline className="text-xs text-muted-foreground" />}
        </div>
        {report.data && <StudentReportPreview key={reportKey} report={report.data} canWrite={canWrite} />}
      </header>

      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <div role="group" aria-label="Kỳ báo cáo" className="flex gap-0.5 rounded-lg border border-border bg-card p-0.5">
          {periodTabs.map(([key, label]) => (
            <Button key={key} type="button" size="sm" aria-pressed={period === key} variant={period === key ? "secondary" : "ghost"} onClick={() => selectPeriod(key)}>{label}</Button>
          ))}
        </div>
        {report.data && (
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            {period !== "overall" && <Button type="button" size="icon-sm" variant="outline" aria-label="Kỳ trước" disabled={!report.data.period.previousAnchor} onClick={() => selectPeriod(period, report.data!.period.previousAnchor ?? undefined)}><ChevronLeft /></Button>}
            <span className="tabular-nums">{displayDay(report.data.period.startDay)} – {displayDay(report.data.period.endDay)}</span>
            {period !== "overall" && <Button type="button" size="icon-sm" variant="outline" aria-label="Kỳ sau" disabled={!report.data.period.nextAnchor} onClick={() => selectPeriod(period, report.data!.period.nextAnchor ?? undefined)}><ChevronRight /></Button>}
          </div>
        )}
      </div>

      <div className={cn("grid items-start gap-3", staff && "lg:grid-cols-[14rem_minmax(0,1fr)]")}>
        {staff && (
          <aside aria-label="Chọn học sinh" className="min-w-0 rounded-lg border border-border bg-card p-2">
            <div className="relative hidden lg:block">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input aria-label="Tìm học sinh" placeholder="Tìm học sinh" value={search} onChange={(event) => setSearch(event.target.value)} className="h-8 pl-8" />
            </div>
            {roster.isPending ? <p role="status" className="px-2 py-3 text-xs text-muted-foreground">Đang tải học sinh…</p>
              : roster.isError ? <Button size="sm" variant="ghost" onClick={() => void roster.refetch()}>Tải lại danh sách</Button>
              : !rosterResults?.length ? <p className="px-2 py-3 text-xs text-muted-foreground">Không tìm thấy học sinh.</p>
              : <>
                <select aria-label="Học sinh" value={studentId} onChange={(event) => selectStudent(event.target.value)} className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm lg:hidden">
                  {roster.data?.map((student) => <option key={student.id} value={student.id}>{student.fullName} · {rosterStatus[student.state].text}</option>)}
                </select>
                <div className="mt-1.5 hidden max-h-[24rem] space-y-0.5 overflow-y-auto overscroll-contain lg:block">
                {rosterResults.map((student) => (
                  <button
                    key={student.id}
                    type="button"
                    aria-pressed={student.id === studentId}
                    onClick={() => selectStudent(student.id)}
                    className={cn("flex w-full min-w-0 items-center justify-between gap-1.5 rounded-md px-2 py-1.5 text-left text-xs hover:bg-muted/75", student.id === studentId && "bg-primary/10 hover:bg-primary/10")}
                  >
                    <StudentName {...student} primaryClassName="font-medium" />
                    <span className={cn("shrink-0 text-[10px]", rosterStatus[student.state].color)}>{rosterStatus[student.state].text}</span>
                  </button>
                ))}
                </div>
              </>}
          </aside>
        )}
        {report.data ? (
          <ReportBody
            key={reportKey}
            report={report.data}
            canWrite={canWrite}
            onSaved={async () => {
              await report.refetch();
              void cache.invalidateQueries({ queryKey: ["student-report-roster", user?.id] });
            }}
          />
        ) : report.isError ? (
          <div role="alert" className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-card p-3 text-sm">
            {errorMessage(report.error)} <Button size="sm" variant="outline" onClick={() => void report.refetch()}>Thử lại</Button>
          </div>
        ) : studentId ? <p role="status" className="rounded-lg border border-border bg-card p-3 text-sm text-muted-foreground">Đang tải phiếu báo cáo…</p> : null}
      </div>
    </div>
  );
}
