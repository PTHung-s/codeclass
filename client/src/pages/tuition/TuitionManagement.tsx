import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  ChevronLeft,
  ChevronRight,
  Search,
  DollarSign,
  TrendingUp,
  Users,
  Calendar,
  UserX,
  StickyNote,
  Pencil,
  ReceiptText,
} from "lucide-react";
import api from "../../lib/api";
import { useAuthContext } from "../../contexts/AuthContext";
import { useToast } from "../../hooks/useToast";
import { isStaff } from "../../lib/roles";
import { StudentName } from "../../components/ui/StudentName";
import RosterRemovalDialog from "../../components/roster/RosterRemovalDialog";
import RosterExclusionsPanel from "../../components/roster/RosterExclusionsPanel";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import { Card, CardContent } from "../../components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../../components/ui/dialog";
import { cn } from "../../lib/utils";

interface TuitionRow {
  studentId: string;
  studentName: string;
  nickname?: string | null;
  months: Array<{ status: string; amount: number | null; note?: string | null }>;
}

interface TuitionStats {
  year: number;
  totalPaid: number;
  totalPartial: number;
  countPaid: number;
  countPartial: number;
  countUnpaid: number;
}

const STATUS_COLOR: Record<string, string> = {
  paid: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
  partial: "bg-amber-500/10 text-amber-800 dark:text-amber-300",
  unpaid: "bg-muted text-muted-foreground",
};

const STATUS_LABEL: Record<string, string> = {
  paid: "Đã đóng",
  partial: "Một phần",
  unpaid: "Chưa đóng",
};

const vnCalendar = new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", timeZone: "Asia/Ho_Chi_Minh" });
const [currentYear, currentMonth] = vnCalendar.format(new Date()).split("-").map(Number);

function normalizeName(name: string) {
  return name.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replace(/đ/g, "d");
}

const MONTHS = ["T1", "T2", "T3", "T4", "T5", "T6", "T7", "T8", "T9", "T10", "T11", "T12"];

function formatMoney(n: number): string {
  return n.toLocaleString("vi-VN") + " ₫";
}

export default function TuitionManagement() {
  const { user } = useAuthContext();
  const canManageTuition = isStaff(user?.role);
  const toast = useToast();
  const qc = useQueryClient();

  const [year, setYear] = useState(currentYear);
  const [month, setMonth] = useState(currentMonth - 1);
  const [statusFilter, setStatusFilter] = useState("all");
  const [searchTerm, setSearchTerm] = useState("");
  const [editDialog, setEditDialog] = useState<{
    studentId: string;
    studentName: string;
    nickname?: string | null;
    month: number;
    year: number;
  } | null>(null);
  const [formStatus, setFormStatus] = useState("unpaid");
  const [formAmount, setFormAmount] = useState("");
  const [formNote, setFormNote] = useState("");
  const [activeTab, setActiveTab] = useState<"month" | "sheet" | "stats">("month");
  const [removeStudent, setRemoveStudent] = useState<{
    id: string;
    name: string;
    nickname?: string | null;
  } | null>(null);
  const [showExclusions, setShowExclusions] = useState(false);

  const { data: sheet, isLoading, isError, refetch } = useQuery<{ rows: TuitionRow[] }>({
    queryKey: ["tuition-sheet", year],
    queryFn: () => api.get(`/tuition/sheet?year=${year}`).then((r: any) => r.data),
  });

  const statsQuery = useQuery<TuitionStats>({
    queryKey: ["tuition-stats", year],
    queryFn: () => api.get(`/tuition/stats?year=${year}`).then((r: any) => r.data),
    enabled: canManageTuition && activeTab === "stats",
  });

  const updateMutation = useMutation({
    mutationFn: (body: {
      userId: string;
      period: string;
      status: string;
      amount: number | null;
      note: string;
    }) => api.put("/tuition/update", body),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["tuition-sheet"] });
      qc.invalidateQueries({ queryKey: ["tuition-stats"] });
      toast.success({ title: "Đã cập nhật học phí" });
      setEditDialog(null);
    },
    onError: () => toast.error({ title: "Lỗi khi cập nhật" }),
  });

  const handleCellClick = (
    studentId: string,
    studentName: string,
    nickname: string | null | undefined,
    month: number,
    status: string,
    amount: number | null,
    note: string | null,
  ) => {
    if (!canManageTuition) return;
    setEditDialog({ studentId, studentName, nickname, month, year });
    setFormStatus(status);
    setFormAmount(amount?.toString() || "");
    // Nạp lại ghi chú cũ — trước đây luôn reset về "" nên mở ô rồi Lưu là mất ghi chú.
    setFormNote(note || "");
  };

  const handleSave = () => {
    if (!editDialog) return;
    const period = `${editDialog.year}-${String(editDialog.month + 1).padStart(2, "0")}`;
    const amount = formAmount.trim() ? Number(formAmount) : null;
    if (amount !== null && (!Number.isSafeInteger(amount) || amount < 0)) {
      toast.error({ title: "Số tiền phải là số nguyên không âm" });
      return;
    }
    updateMutation.mutate({
      userId: editDialog.studentId,
      period,
      status: formStatus,
      amount,
      note: formNote.trim(),
    });
  };

  const rows = sheet?.rows ?? [];
  const searchKey = normalizeName(searchTerm.trim());
  const filteredRows = rows.filter((row) => normalizeName(`${row.studentName} ${row.nickname || ""}`).includes(searchKey));
  const monthRows = filteredRows.filter((row) => statusFilter === "all" || row.months[month].status === statusFilter);
  const monthSummary = rows.reduce((summary, row) => {
    const cell = row.months[month];
    if (cell.status === "paid" || cell.status === "partial") summary.received += cell.amount ?? 0;
    if (cell.status === "paid") summary.paid += 1;
    return summary;
  }, { received: 0, paid: 0 });
  const stats = statsQuery.data;

  const openPayment = (row: TuitionRow, index: number) => {
    const cell = row.months[index];
    handleCellClick(row.studentId, row.studentName, row.nickname, index, cell.status, cell.amount, cell.note ?? null);
  };

  return (
    <div className="mx-auto min-w-0 max-w-7xl space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="grid size-10 place-items-center rounded-xl bg-primary/10 text-primary"><ReceiptText className="size-5" /></div>
          <h1 className="text-2xl font-semibold tracking-tight">Học phí</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center rounded-lg border bg-card px-1">
            <Button variant="ghost" size="icon-sm" onClick={() => setYear((value) => value - 1)} aria-label="Năm trước"><ChevronLeft /></Button>
            <span className="px-2 text-sm font-semibold tabular-nums">{year}</span>
            <Button variant="ghost" size="icon-sm" onClick={() => setYear((value) => value + 1)} disabled={year >= currentYear + 1} aria-label="Năm sau"><ChevronRight /></Button>
          </div>
          {canManageTuition && <Button variant="outline" size="sm" aria-expanded={showExclusions} onClick={() => setShowExclusions((value) => !value)}>Danh sách đã loại</Button>}
        </div>
      </header>

      {showExclusions && <RosterExclusionsPanel />}

      <nav aria-label="Chế độ xem học phí" className="flex gap-4 border-b border-border">
        {([{ value: "month", label: "Theo tháng" }, { value: "sheet", label: "Cả năm" }, { value: "stats", label: "Thống kê" }] as const)
          .filter((tab) => canManageTuition || tab.value !== "stats")
          .map((tab) => (
            <button type="button" key={tab.value} aria-pressed={activeTab === tab.value} onClick={() => setActiveTab(tab.value)}
              className={cn("border-b-2 px-1 pb-2.5 pt-1 text-sm font-medium", activeTab === tab.value ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground")}>
              {tab.label}
            </button>
          ))}
      </nav>

      {activeTab === "month" && <>
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 rounded-xl border border-border bg-card px-4 py-3">
          <label className="flex items-center gap-2 text-sm font-medium">
            <Calendar className="size-4 text-muted-foreground" aria-hidden="true" />
            <select aria-label="Tháng học phí" value={month} onChange={(event) => setMonth(Number(event.target.value))} className="h-9 rounded-lg border border-input bg-card px-3">
              {MONTHS.map((label, index) => <option key={label} value={index}>Tháng {index + 1}</option>)}
            </select>
          </label>
          {!isLoading && !isError && <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm text-muted-foreground">
            <span>Đã thu <strong className="ml-1 font-semibold tabular-nums text-foreground">{formatMoney(monthSummary.received)}</strong></span>
            <span>Đóng đủ <strong className="ml-1 font-semibold tabular-nums text-foreground">{monthSummary.paid}/{rows.length}</strong></span>
          </div>}
        </div>
        <section aria-label="Danh sách học phí theo tháng" className="overflow-hidden rounded-xl border border-border bg-card">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border p-3 sm:px-4">
            <div className="relative min-w-0 flex-1 sm:max-w-72">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input aria-label="Tìm học sinh" placeholder="Tìm học sinh…" value={searchTerm} onChange={(event) => setSearchTerm(event.target.value)} className="pl-9" />
            </div>
            <select aria-label="Lọc theo trạng thái" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} className="h-9 rounded-lg border border-input bg-card px-2 text-sm">
              <option value="all">Mọi trạng thái</option>
              {Object.entries(STATUS_LABEL).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </div>
          {isLoading ? <p className="p-8 text-center text-sm text-muted-foreground" role="status">Đang tải học phí…</p> : isError ? (
            <div className="p-8 text-center text-sm">Không tải được học phí. <Button variant="link" onClick={() => void refetch()}>Thử lại</Button></div>
          ) : monthRows.length === 0 ? <p className="p-8 text-center text-sm text-muted-foreground">{rows.length ? "Không tìm thấy học sinh phù hợp." : "Chưa có học sinh trong danh sách."}</p> : (
            <table className="w-full table-fixed text-left text-sm">
              <thead className="bg-muted/50 text-xs text-muted-foreground">
                <tr>
                  <th scope="col" className="px-3 py-2.5 font-medium sm:px-4">Học sinh</th>
                  <th scope="col" className="w-24 px-2 font-medium sm:w-36">Trạng thái</th>
                  <th scope="col" className="w-24 px-2 text-right font-medium sm:w-40">Đã thu</th>
                  {canManageTuition && <th scope="col" className="w-12 sm:w-28"><span className="sr-only">Thao tác</span></th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {monthRows.map((row) => {
                  const cell = row.months[month];
                  return <tr key={row.studentId} className="hover:bg-muted/30">
                    <td className="px-3 py-2.5 sm:px-4">
                      <StudentName fullName={row.studentName} nickname={row.nickname} primaryClassName="break-words font-medium" />
                      {cell.note && <p className="mt-0.5 truncate text-xs text-muted-foreground" title={cell.note}>{cell.note}</p>}
                    </td>
                    <td className="px-2"><span className={cn("inline-block rounded-md px-1.5 py-1 text-[11px] font-medium sm:text-xs", STATUS_COLOR[cell.status] || STATUS_COLOR.unpaid)}>{STATUS_LABEL[cell.status] || "Chưa rõ"}</span></td>
                    <td className="break-words px-2 text-right text-xs font-medium tabular-nums sm:text-sm">{cell.amount == null ? "—" : formatMoney(cell.amount)}</td>
                    {canManageTuition && <td className="px-1 text-right sm:px-3">
                      <Button variant="ghost" size="sm" aria-label={`Sửa học phí của ${row.studentName}`} onClick={() => openPayment(row, month)}>
                        <Pencil /><span className="hidden sm:inline">Sửa</span>
                      </Button>
                    </td>}
                  </tr>;
                })}
              </tbody>
            </table>
          )}
        </section>
      </>}

      {activeTab === "sheet" ? (
        <div className="space-y-4">
          {canManageTuition ? (
            <div className="relative max-w-xs">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                type="text"
                aria-label="Tìm học sinh"
                placeholder="Tìm học sinh…"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-9"
              />
            </div>
          ) : null}

          {isLoading ? (
            <div className="overflow-hidden rounded-xl border border-border bg-card">
              <div className="skeleton-shimmer h-64 bg-muted" />
            </div>
          ) : isError ? (
            <div className="p-8 text-center text-sm">Không tải được học phí. <Button variant="link" onClick={() => void refetch()}>Thử lại</Button></div>
          ) : filteredRows.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border bg-muted/40 p-12 text-center">
              <DollarSign className="mx-auto h-10 w-10 text-muted-foreground/40" />
              <p className="mt-3 text-sm text-muted-foreground">{rows.length ? "Không tìm thấy học sinh phù hợp." : "Chưa có học sinh trong danh sách."}</p>
            </div>
          ) : (
            <Card>
              <CardContent className="overflow-x-auto p-0">
                <table className="w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-border">
                      <th className="sticky left-0 top-0 z-30 min-w-[180px] bg-card px-4 py-3 font-semibold text-foreground">
                        Học sinh
                      </th>
                      {MONTHS.map((m, i) => (
                        <th
                          key={i}
                          className="sticky top-0 z-20 min-w-[70px] bg-card px-3 py-3 text-center font-semibold text-foreground"
                        >
                          {m}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {filteredRows.map((row: TuitionRow) => (
                      <tr key={row.studentId} className="hover:bg-muted/40">
                        <td className="sticky left-0 z-10 bg-card px-4 py-2.5 font-medium text-foreground">
                          <div className="flex items-center gap-2">
                            <div className="flex h-7 w-7 items-center justify-center rounded-full bg-primary/10 text-xs font-bold text-primary">
                              {row.studentName.charAt(0)}
                            </div>
                            <StudentName
                              fullName={row.studentName}
                              nickname={row.nickname}
                              className="min-w-0 flex-1"
                              primaryClassName="text-sm font-medium"
                            />
                            {canManageTuition ? (
                              <button
                                title="Loại khỏi danh sách"
                                onClick={() =>
                                  setRemoveStudent({
                                    id: row.studentId,
                                    name: row.studentName,
                                    nickname: row.nickname,
                                  })
                                }
                                className="shrink-0 text-muted-foreground hover:text-destructive"
                              >
                                <UserX className="h-3.5 w-3.5" />
                              </button>
                            ) : null}
                          </div>
                        </td>
                        {row.months.map((cell, i) => (
                          <td key={i} className="px-3 py-2.5 text-center">
                            <button
                              onClick={() => openPayment(row, i)}
                              aria-label={`${row.studentName}, tháng ${i + 1}, ${STATUS_LABEL[cell.status] || "chưa rõ"}`}
                              disabled={!canManageTuition}
                              className={cn(
                                "relative mx-auto h-8 w-full max-w-[60px] rounded text-xs font-semibold transition hover:opacity-80 disabled:cursor-default",
                                STATUS_COLOR[cell.status] || "bg-muted text-muted-foreground",
                              )}
                              title={[
                                cell.amount != null
                                  ? `${STATUS_LABEL[cell.status]}: ${formatMoney(cell.amount)}`
                                  : STATUS_LABEL[cell.status],
                                cell.note ? `Ghi chú: ${cell.note}` : null,
                              ]
                                .filter(Boolean)
                                .join("\n")}
                            >
                              {cell.amount != null ? formatMoney(cell.amount) : "—"}
                              {cell.note ? (
                                <span className="absolute -right-0.5 -top-0.5 flex h-3.5 w-3.5 items-center justify-center rounded-full bg-sky-500 text-[9px] font-bold text-white shadow-sm">
                                  <StickyNote className="h-2.5 w-2.5" />
                                </span>
                              ) : null}
                            </button>
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </CardContent>
            </Card>
          )}

          <div className="flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-3 rounded bg-emerald-500/30" /> Đã đóng
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-3 rounded bg-amber-500/30" /> Một phần
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-3 rounded bg-muted" /> Chưa đóng
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="relative inline-flex h-3 w-3 items-center justify-center rounded bg-muted">
                <span className="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full bg-sky-500" />
              </span>
              Có ghi chú
            </span>
          </div>
        </div>
      ) : null}

      {activeTab === "stats" ? statsQuery.isPending ? <p role="status" className="p-8 text-sm text-muted-foreground">Đang tải thống kê…</p> : statsQuery.isError ? <Button variant="outline" onClick={() => void statsQuery.refetch()}>Tải lại thống kê</Button> : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Card>
            <CardContent className="p-5">
              <div className="flex items-center justify-between">
                <p className="text-xs text-muted-foreground">Tổng thu</p>
                <DollarSign className="h-4 w-4 text-emerald-500" />
              </div>
              <p className="mt-1 text-2xl font-semibold tabular-nums text-foreground">
                {formatMoney((stats?.totalPaid ?? 0) + (stats?.totalPartial ?? 0))}
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">Gồm khoản đóng một phần</p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-5">
              <div className="flex items-center justify-between">
                <p className="text-xs text-muted-foreground">Đóng một phần</p>
                <TrendingUp className="h-4 w-4 text-amber-500" />
              </div>
              <p className="mt-1 text-2xl font-semibold tabular-nums text-foreground">
                {formatMoney(stats?.totalPartial || 0)}
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">{stats?.countPartial || 0} khoản</p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-5">
              <div className="flex items-center justify-between">
                <p className="text-xs text-muted-foreground">Đã hoàn thành</p>
                <Users className="h-4 w-4 text-emerald-500" />
              </div>
              <p className="mt-1 text-2xl font-semibold tabular-nums text-foreground">
                {stats?.countPaid || 0}
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">Khoản đã đóng</p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-5">
              <div className="flex items-center justify-between">
                <p className="text-xs text-muted-foreground">Chưa đóng</p>
                <Calendar className="h-4 w-4 text-red-500" />
              </div>
              <p className="mt-1 text-2xl font-semibold tabular-nums text-foreground">
                {stats?.countUnpaid || 0}
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">Tháng chưa ghi nhận đóng</p>
            </CardContent>
          </Card>
        </div>
      ) : null}

      <Dialog open={Boolean(editDialog)} onOpenChange={(open) => !open && !updateMutation.isPending && setEditDialog(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Cập nhật học phí</DialogTitle>
          </DialogHeader>
          {editDialog ? (
            <div className="space-y-3">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-muted-foreground">Học sinh</label>
                <StudentName
                  fullName={editDialog.studentName}
                  nickname={editDialog.nickname}
                  primaryClassName="text-sm text-foreground"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-muted-foreground">Tháng</label>
                <p className="text-sm text-foreground">
                  Tháng {editDialog.month + 1}/{editDialog.year}
                </p>
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-muted-foreground">Trạng thái</label>
                <select
                  value={formStatus}
                  onChange={(e) => setFormStatus(e.target.value)}
                  className="h-9 w-full rounded-lg border border-input bg-card px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30 dark:bg-input/30"
                >
                  <option value="unpaid">Chưa đóng</option>
                  <option value="partial">Đóng một phần</option>
                  <option value="paid">Đã đóng</option>
                </select>
              </div>
              <div>
                <label htmlFor="tuition-amount" className="mb-1.5 block text-xs font-medium text-muted-foreground">
                  Số tiền (VND)
                </label>
                <Input
                  id="tuition-amount"
                  type="number"
                  min={0}
                  step={1}
                  placeholder="500000"
                  value={formAmount}
                  onChange={(e) => setFormAmount(e.target.value)}
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-muted-foreground">Ghi chú</label>
                <Input
                  type="text"
                  placeholder="Ghi chú (tùy chọn)"
                  value={formNote}
                  onChange={(e) => setFormNote(e.target.value)}
                />

              </div>
            </div>
          ) : null}
          <DialogFooter>
            <Button variant="outline" disabled={updateMutation.isPending} onClick={() => setEditDialog(null)}>
              Hủy
            </Button>
            <Button onClick={handleSave} disabled={updateMutation.isPending}>
              {updateMutation.isPending ? "Đang lưu..." : "Lưu"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {removeStudent ? (
        <RosterRemovalDialog
          open
          studentId={removeStudent.id}
          studentName={removeStudent.name}
          studentNickname={removeStudent.nickname}
          onClose={() => setRemoveStudent(null)}
        />
      ) : null}
    </div>
  );
}
