import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Archive,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Clock,
  Copy,
  History,
  KeyRound,
  Layers,
  Loader2,
  Lock,
  PenTool,
  Pin,
  Plus,
  Presentation,
  Radio,
  RefreshCw,
  Search,
  Trash2,
  User,
  Users,
} from "lucide-react";
import api from "../../lib/api";
import { socketSubscribe } from "../../lib/socket";
import { useAuthContext } from "../../contexts/AuthContext";
import { TopbarActions, TopbarMeta } from "../../contexts/TopbarSlotContext";
import { usePersistedState } from "../../hooks/usePersistedState";
import { useToast } from "../../hooks/useToast";
import { useConfirmContext } from "../../hooks/useConfirm";
import { useDarkMode } from "../../hooks/useDarkMode";
import { isStaff as checkIsStaff } from "../../lib/roles";
import { cn } from "../../lib/utils";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import { CompactSelect } from "../../components/ui/compact-select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "../../components/ui/dialog";
import { EmptyState, ErrorState } from "../../components/ui/StateViews";
import { SkeletonBase } from "../../components/ui/skeletons";
import {
  WHITEBOARD_TEMPLATE_LIST,
  type WhiteboardAccessMode,
  type WhiteboardListItem,
  type WhiteboardStatus,
} from "./whiteboardTypes";
import { rememberBoardPin } from "./whiteboardHelpers";

function formatRelative(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const min = Math.floor(diff / 60_000);
  if (min < 1) return "Vừa xong";
  if (min < 60) return `${min} phút trước`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr} giờ trước`;
  const day = Math.floor(hr / 24);
  if (day < 7) return `${day} ngày trước`;
  return new Date(iso).toLocaleDateString("vi-VN");
}

function defaultBoardTitle(personal = false) {
  const now = new Date();
  const dd = String(now.getDate()).padStart(2, "0");
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  return personal ? `Bảng nháp ${dd}/${mm}` : `Bảng dạy ${dd}/${mm}`;
}

export default function WhiteboardList() {
  const { user } = useAuthContext();
  const { dark } = useDarkMode();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirmContext();
  const staff = checkIsStaff(user?.role);

  const [scope, setScope] = usePersistedState<"shared" | "personal">("wb:scope", "shared");
  const [search, setSearch] = usePersistedState("wb:search", "");
  const [statusFilter, setStatusFilter] = usePersistedState<string>("wb:status", "");
  const [courseFilter, setCourseFilter] = usePersistedState<string>("wb:course", "");

  // Create dialog state
  const [createOpen, setCreateOpen] = useState(false);
  const [newIsPersonal, setNewIsPersonal] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const [newCourseId, setNewCourseId] = useState("");
  const [newStatus, setNewStatus] = useState<"live" | "draft">("live");
  const [newTemplate, setNewTemplate] = useState("blank");
  const [newAccessMode, setNewAccessMode] = useState<WhiteboardAccessMode>("all");
  const [newPin, setNewPin] = useState("");
  const [newAllowAll, setNewAllowAll] = useState(false);
  const [newLockStaff, setNewLockStaff] = useState(true);
  const [newNotify, setNewNotify] = useState(true);

  const listQ = useQuery<{ boards: WhiteboardListItem[] }>({
    queryKey: ["whiteboards-list", scope, scope === "shared" ? statusFilter : "", scope === "shared" ? courseFilter : ""],
    queryFn: () =>
      api
        .get("/whiteboards", {
          params:
            scope === "personal"
              ? { scope: "personal" }
              : {
                  scope: "shared",
                  status: statusFilter || undefined,
                  courseId: courseFilter || undefined,
                },
        })
        .then((r) => r.data),
    staleTime: 10_000,
    refetchInterval: scope === "shared" ? 30_000 : false,
  });

  const coursesQ = useQuery<Array<{ id: string; title: string }>>({
    queryKey: ["wb-courses-select"],
    queryFn: () =>
      api.get("/courses").then((r) => {
        const raw = Array.isArray(r.data) ? r.data : r.data?.courses ?? [];
        return raw.map((c: any) => ({ id: c.id, title: c.title }));
      }),
    staleTime: 60_000,
  });

  // Live refresh whenever a board starts/stops/updates
  useEffect(() => {
    return socketSubscribe((msg) => {
      if (msg?.type === "wb_list_changed" || msg?.type === "wb_live_banner") {
        void qc.invalidateQueries({ queryKey: ["whiteboards-list"] });
      }
    });
  }, [qc]);

  const boards = useMemo(() => {
    const all = listQ.data?.boards ?? [];
    const q = search.trim().toLowerCase();
    if (!q) return all;
    return all.filter(
      (b) =>
        b.title.toLowerCase().includes(q) ||
        (b.description && b.description.toLowerCase().includes(q)) ||
        (b.course?.title && b.course.title.toLowerCase().includes(q)) ||
        (b.activeProblem?.title && b.activeProblem.title.toLowerCase().includes(q)),
    );
  }, [listQ.data, search]);

  const liveBoards = useMemo(() => boards.filter((b) => b.status === "live"), [boards]);
  const otherBoards = useMemo(() => boards.filter((b) => b.status !== "live"), [boards]);

  const createMut = useMutation({
    mutationFn: async () => {
      let initialScene: { elements: any[]; appState: any } | undefined;
      if (newTemplate === "grid") {
        initialScene = { elements: [], appState: { gridModeEnabled: true, gridSize: 20, gridStep: 5 } };
      } else if (newTemplate !== "blank") {
        // Lazy-load Excalidraw template builder only when a rich template is selected
        const mod = await import("./whiteboardTemplates");
        initialScene = mod.buildTemplateScene(newTemplate, dark);
      }
      const payload: Record<string, any> = {
        title: newTitle.trim() || defaultBoardTitle(newIsPersonal),
        description: newDesc.trim() || null,
        isPersonal: newIsPersonal,
        initialScene,
      };
      if (newIsPersonal) {
        payload.status = "draft";
      } else {
        payload.courseId = newCourseId || null;
        payload.status = newStatus;
        payload.accessMode = newAccessMode;
        if (newAccessMode === "pin") payload.pin = newPin.trim();
        payload.allowAllDraw = newAllowAll;
        payload.lockStaffElements = newLockStaff;
        payload.notifyStudents = newStatus === "live" && newNotify;
      }
      const { data } = await api.post<WhiteboardListItem>("/whiteboards", payload);
      if (!newIsPersonal && newAccessMode === "pin" && newPin.trim()) {
        rememberBoardPin(data.id, newPin.trim());
      }
      return data;
    },
    onSuccess: (created) => {
      setCreateOpen(false);
      void qc.invalidateQueries({ queryKey: ["whiteboards-list"] });
      void qc.invalidateQueries({ queryKey: ["whiteboards-live-summary"] });
      navigate(`/whiteboard/${created.id}`);
    },
    onError: (err: any) => {
      toast.error({ title: "Tạo bảng thất bại", message: err?.response?.data?.error || "Thử lại sau." });
    },
  });

  const openCreateDialog = (personal = !staff || scope === "personal") => {
    const isPers = staff ? personal : true;
    setNewIsPersonal(isPers);
    setNewTitle(defaultBoardTitle(isPers));
    setNewDesc("");
    setNewCourseId(courseFilter || "");
    setNewStatus("live");
    setNewTemplate("blank");
    setNewAccessMode("all");
    setNewPin("");
    setNewAllowAll(false);
    setNewLockStaff(true);
    setNewNotify(true);
    setCreateOpen(true);
  };

  const handleDuplicate = async (board: WhiteboardListItem) => {
    try {
      const { data } = await api.post(`/whiteboards/${encodeURIComponent(board.id)}/duplicate`);
      void qc.invalidateQueries({ queryKey: ["whiteboards-list"] });
      toast.success({ title: `Đã nhân bản "${board.title}"` });
      navigate(`/whiteboard/${data.id}`);
    } catch {
      toast.error({ title: "Nhân bản thất bại" });
    }
  };

  const handleToggleStatus = async (board: WhiteboardListItem, next: WhiteboardStatus) => {
    try {
      await api.patch(`/whiteboards/${encodeURIComponent(board.id)}`, { status: next });
      void qc.invalidateQueries({ queryKey: ["whiteboards-list"] });
      void qc.invalidateQueries({ queryKey: ["whiteboards-live-summary"] });
    } catch {
      toast.error({ title: "Cập nhật trạng thái thất bại" });
    }
  };

  const handleDelete = async (board: WhiteboardListItem) => {
    const ok = await confirm({
      title: `Xóa bảng "${board.title}"?`,
      message: "Toàn bộ nét vẽ và ảnh PDF/công thức trong bảng này sẽ bị xóa vĩnh viễn.",
      confirmLabel: "Xóa bảng",
      variant: "danger",
    });
    if (!ok) return;
    try {
      await api.delete(`/whiteboards/${encodeURIComponent(board.id)}`);
      void qc.invalidateQueries({ queryKey: ["whiteboards-list"] });
      void qc.invalidateQueries({ queryKey: ["whiteboards-live-summary"] });
      toast.success({ title: "Đã xóa bảng" });
    } catch {
      toast.error({ title: "Xóa bảng thất bại" });
    }
  };

  const courseOptions = useMemo(
    () => [
      { value: "", label: "Tất cả khóa học" },
      ...(coursesQ.data ?? []).map((c) => ({ value: c.id, label: c.title })),
    ],
    [coursesQ.data],
  );

  const statusOptions = useMemo(
    () =>
      staff
        ? [
            { value: "", label: "Đang hoạt động" },
            { value: "live", label: "Đang dạy (LIVE)" },
            { value: "published", label: "Đã lưu / Xem lại" },
            { value: "draft", label: "Bản nháp" },
            { value: "archived", label: "Lưu trữ" },
            { value: "all", label: "Tất cả trạng thái" },
          ]
        : [
            { value: "", label: "Tất cả bảng" },
            { value: "live", label: "Đang dạy (LIVE)" },
            { value: "published", label: "Bảng đã lưu" },
          ],
    [staff],
  );

  return (
    <div className="mx-auto max-w-[1360px] space-y-4">
      <TopbarMeta>
        <span className="inline-flex items-center gap-1.5">
          {scope === "shared" && liveBoards.length > 0 && (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
              <span className="size-1.5 animate-pulse rounded-full bg-emerald-500" />
              {liveBoards.length} đang dạy
            </span>
          )}
          <span className="tabular-nums">
            {scope === "personal"
              ? `${listQ.data?.boards.length ?? 0}/15 bảng nháp`
              : `${listQ.data?.boards.length ?? 0} bảng`}
          </span>
        </span>
      </TopbarMeta>

      <TopbarActions>
        <Button
          variant="outline"
          size="sm"
          className="h-8 gap-1.5 text-xs"
          onClick={() => void listQ.refetch()}
          disabled={listQ.isFetching}
        >
          <RefreshCw className={cn("size-3.5", listQ.isFetching && "animate-spin")} />
          Làm mới
        </Button>
        {scope === "personal" ? (
          <Button size="sm" className="h-8 gap-1.5 text-xs" onClick={() => openCreateDialog(true)}>
            <Plus className="size-3.5" /> Tạo bảng nháp
          </Button>
        ) : staff ? (
          <>
            <Button variant="outline" size="sm" className="hidden h-8 gap-1.5 text-xs sm:inline-flex" onClick={() => openCreateDialog(true)}>
              <User className="size-3.5" /> Tạo nháp riêng
            </Button>
            <Button size="sm" className="h-8 gap-1.5 text-xs" onClick={() => openCreateDialog(false)}>
              <Plus className="size-3.5" /> Tạo bảng mới
            </Button>
          </>
        ) : (
          <Button variant="outline" size="sm" className="h-8 gap-1.5 text-xs" onClick={() => openCreateDialog(true)}>
            <Plus className="size-3.5" /> Tạo bảng nháp
          </Button>
        )}
      </TopbarActions>

      {/* Filter toolbar */}
      <div className="flex flex-wrap items-center gap-2">
        {/* Scope segmented tabs */}
        <div className="inline-flex h-8 shrink-0 items-center rounded-lg border border-border bg-muted/50 p-0.5 text-xs">
          <button
            type="button"
            onClick={() => setScope("shared")}
            className={cn(
              "inline-flex h-7 items-center gap-1.5 rounded-md px-2.5 font-medium transition-colors",
              scope === "shared"
                ? "bg-background text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            <Presentation className="size-3.5" /> Bảng lớp học
          </button>
          <button
            type="button"
            onClick={() => setScope("personal")}
            className={cn(
              "inline-flex h-7 items-center gap-1.5 rounded-md px-2.5 font-medium transition-colors",
              scope === "personal"
                ? "bg-background text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            <User className="size-3.5" /> Bảng nháp của tôi
          </button>
        </div>

        <div className="relative min-w-[200px] flex-1 max-w-sm">
          <Search className="pointer-events-none absolute left-2.5 top-2 size-4 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={scope === "personal" ? "Tìm tên bảng nháp..." : "Tìm tên bảng, khóa học, đề bài..."}
            className="h-8 pl-8 text-xs"
          />
        </div>
        {scope === "shared" && (
          <>
            <CompactSelect
              value={statusFilter}
              onChange={setStatusFilter}
              options={statusOptions}
              ariaLabel="Lọc trạng thái"
              className="w-40"
            />
            <CompactSelect
              value={courseFilter}
              onChange={setCourseFilter}
              options={courseOptions}
              ariaLabel="Lọc khóa học"
              className="w-48"
            />
          </>
        )}
        {(search || (scope === "shared" && (statusFilter || courseFilter))) && (
          <Button
            variant="ghost"
            size="sm"
            className="h-8 px-2 text-xs text-muted-foreground"
            onClick={() => {
              setSearch("");
              if (scope === "shared") {
                setStatusFilter("");
                setCourseFilter("");
              }
            }}
          >
            Xóa lọc
          </Button>
        )}
      </div>

      {/* Content */}
      {listQ.isPending ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <SkeletonBase key={i} className="h-44 rounded-xl" />
          ))}
        </div>
      ) : listQ.isError ? (
        <ErrorState title="Không tải được danh sách bảng" onRetry={() => void listQ.refetch()} />
      ) : boards.length === 0 ? (
        <EmptyState
          icon={scope === "personal" ? <User className="size-8" /> : <Presentation className="size-8" />}
          title={
            scope === "personal"
              ? "Chưa có bảng nháp cá nhân nào"
              : staff
                ? "Chưa có bảng dạy học nào"
                : "Hiện chưa có bảng nào được mở"
          }
          text={
            scope === "personal"
              ? "Tạo bảng nháp riêng để vẽ mảng, mô phỏng đồ thị, ghi công thức LaTeX hoặc nháp ý tưởng trước khi nộp bài. Chỉ mình bạn xem được (tối đa 15 bảng)."
              : staff
                ? "Tạo bảng Excalidraw trực tiếp để giảng bài, chèn PDF đề thi, LaTeX, mảng/cây/đồ thị và chạy code C++/Python cùng lớp."
                : "Khi giáo viên mở bảng trực tiếp hoặc lưu lại bảng bài giảng, bạn sẽ thấy và theo dõi ngay tại đây."
          }
          action={
            scope === "personal" ? (
              <Button size="sm" onClick={() => openCreateDialog(true)}>
                <Plus className="mr-1.5 size-4" /> Tạo bảng nháp đầu tiên
              </Button>
            ) : staff ? (
              <Button size="sm" onClick={() => openCreateDialog(false)}>
                <Plus className="mr-1.5 size-4" /> Tạo bảng đầu tiên
              </Button>
            ) : (
              <Button size="sm" variant="outline" onClick={() => openCreateDialog(true)}>
                <Plus className="mr-1.5 size-4" /> Tạo bảng nháp cá nhân
              </Button>
            )
          }
        />
      ) : scope === "personal" ? (
        <section className="space-y-2.5">
          <p className="text-xs text-muted-foreground">
            Bảng nháp riêng tư ({listQ.data?.boards.length ?? 0}/15) — chỉ mình bạn xem, vẽ và chạy code.
          </p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {boards.map((board) => (
              <BoardCard
                key={board.id}
                board={board}
                staff={staff}
                currentUserId={user?.id}
                onDuplicate={handleDuplicate}
                onToggleStatus={handleToggleStatus}
                onDelete={handleDelete}
              />
            ))}
          </div>
        </section>
      ) : (
        <div className="space-y-5">
          {/* Live boards section */}
          {liveBoards.length > 0 && (
            <section className="space-y-2.5">
              <h2 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                <Radio className="size-3.5 animate-pulse" /> Đang dạy trực tiếp ({liveBoards.length})
              </h2>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
                {liveBoards.map((board) => (
                  <BoardCard
                    key={board.id}
                    board={board}
                    staff={staff}
                    currentUserId={user?.id}
                    featured
                    onDuplicate={handleDuplicate}
                    onToggleStatus={handleToggleStatus}
                    onDelete={handleDelete}
                  />
                ))}
              </div>
            </section>
          )}

          {/* Saved / Draft boards */}
          {otherBoards.length > 0 && (
            <section className="space-y-2.5">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                {staff ? "Bảng đã lưu & bản nháp" : "Bảng bài giảng đã lưu"} ({otherBoards.length})
              </h2>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {otherBoards.map((board) => (
                  <BoardCard
                    key={board.id}
                    board={board}
                    staff={staff}
                    currentUserId={user?.id}
                    onDuplicate={handleDuplicate}
                    onToggleStatus={handleToggleStatus}
                    onDelete={handleDelete}
                  />
                ))}
              </div>
            </section>
          )}
        </div>
      )}

      {/* Create Board Dialog */}
      <Dialog open={createOpen} onOpenChange={(v) => !v && setCreateOpen(false)}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              {newIsPersonal ? (
                <>
                  <User className="size-4 text-violet-600 dark:text-violet-400" /> Tạo bảng nháp cá nhân
                </>
              ) : (
                <>
                  <Presentation className="size-4 text-primary" /> Tạo bảng dạy học mới
                </>
              )}
            </DialogTitle>
            <DialogDescription>
              {newIsPersonal
                ? "Bảng riêng tư chỉ mình bạn xem và chỉnh sửa (tối đa 15 bảng). Có đầy đủ LaTeX, mảng/cây/đồ thị, lịch sử và Code live."
                : "Chọn mẫu khởi đầu phù hợp — bạn có thể thêm PDF, LaTeX, code và sơ đồ bất cứ lúc nào."}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 text-xs">
            <div className={cn("grid grid-cols-1 gap-2.5", !newIsPersonal && "sm:grid-cols-2")}>
              <label className="space-y-1">
                <span className="font-medium text-muted-foreground">{newIsPersonal ? "Tên bảng nháp" : "Tên bảng"}</span>
                <Input
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder={newIsPersonal ? "VD: Nháp ý tưởng bài Dijkstra" : "VD: Bài 5 - Tìm kiếm nhị phân"}
                  className="h-8 text-xs"
                  autoFocus
                />
              </label>
              {!newIsPersonal && (
                <label className="space-y-1">
                  <span className="font-medium text-muted-foreground">Khóa học (tuỳ chọn)</span>
                  <select
                    value={newCourseId}
                    onChange={(e) => setNewCourseId(e.target.value)}
                    className="h-8 w-full rounded-md border border-input bg-background px-2 text-xs"
                  >
                    <option value="">Chung (không gắn khóa)</option>
                    {(coursesQ.data ?? []).map((c) => (
                      <option key={c.id} value={c.id}>{c.title}</option>
                    ))}
                  </select>
                </label>
              )}
            </div>

            <label className="block space-y-1">
              <span className="font-medium text-muted-foreground">Mô tả ngắn (tuỳ chọn)</span>
              <Input
                value={newDesc}
                onChange={(e) => setNewDesc(e.target.value)}
                placeholder={newIsPersonal ? "VD: Vẽ lại cây phân đoạn & công thức truy hồi" : "VD: Chữa đề Chuyên Tin 2024 bài 1 & 2"}
                className="h-8 text-xs"
              />
            </label>

            <div className="space-y-1.5">
              <span className="block font-medium text-muted-foreground">Mẫu bảng khởi đầu</span>
              <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-5">
                {WHITEBOARD_TEMPLATE_LIST.map((tpl) => {
                  const active = newTemplate === tpl.id;
                  return (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => setNewTemplate(tpl.id)}
                      className={cn(
                        "flex flex-col items-start rounded-lg border p-2 text-left transition-colors",
                        active
                          ? "border-primary bg-primary/10 text-foreground"
                          : "border-border bg-muted/25 hover:border-primary/40 hover:bg-muted/50",
                      )}
                    >
                      <span className="text-[11px] font-semibold leading-tight">{tpl.name}</span>
                      <span className="mt-0.5 line-clamp-2 text-[10px] leading-snug text-muted-foreground">{tpl.shortDesc}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {!newIsPersonal && (
              <>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border border-border bg-muted/30 px-3 py-2">
                    <label className="flex cursor-pointer items-center gap-1.5">
                      <input
                        type="radio"
                        name="wb-status"
                        checked={newStatus === "live"}
                        onChange={() => setNewStatus("live")}
                      />
                      <span className="font-medium text-emerald-700 dark:text-emerald-400">Mở dạy ngay (LIVE)</span>
                    </label>
                    <label className="flex cursor-pointer items-center gap-1.5">
                      <input
                        type="radio"
                        name="wb-status"
                        checked={newStatus === "draft"}
                        onChange={() => setNewStatus("draft")}
                      />
                      <span>Bản nháp</span>
                    </label>
                  </div>

                  <div className="space-y-1">
                    <select
                      aria-label="Quyền truy cập bảng"
                      value={newAccessMode}
                      onChange={(e) => setNewAccessMode(e.target.value as WhiteboardAccessMode)}
                      className="h-9 w-full rounded-lg border border-input bg-background px-2.5 text-xs"
                    >
                      <option value="all">Truy cập: Mọi học sinh đều xem được</option>
                      <option value="course">Truy cập: Chỉ học sinh thuộc khóa học</option>
                      <option value="pin">Truy cập: Yêu cầu nhập mã PIN</option>
                    </select>
                  </div>
                </div>

                {newAccessMode === "pin" && (
                  <label className="block space-y-1">
                    <span className="font-medium text-muted-foreground">Mã PIN vào bảng (4–16 ký tự)</span>
                    <Input
                      value={newPin}
                      onChange={(e) => setNewPin(e.target.value)}
                      maxLength={16}
                      placeholder="VD: 2026 hoặc Cpp10"
                      className="h-8 max-w-xs text-xs"
                    />
                  </label>
                )}
                {newAccessMode === "course" && !newCourseId && (
                  <p className="text-[11px] text-amber-700 dark:text-amber-300">
                    Hãy chọn một khóa học phía trên để giới hạn truy cập theo khóa.
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5">
                  <label className="flex cursor-pointer items-center gap-1.5 select-none">
                    <input type="checkbox" checked={newLockStaff} onChange={(e) => setNewLockStaff(e.target.checked)} />
                    <span>Khóa nét vẽ của giáo viên</span>
                  </label>
                  <label className="flex cursor-pointer items-center gap-1.5 select-none">
                    <input type="checkbox" checked={newAllowAll} onChange={(e) => setNewAllowAll(e.target.checked)} />
                    <span>Cho phép cả lớp cùng vẽ</span>
                  </label>
                  {newStatus === "live" && (
                    <label className="flex cursor-pointer items-center gap-1.5 select-none">
                      <input type="checkbox" checked={newNotify} onChange={(e) => setNewNotify(e.target.checked)} />
                      <span>Gửi thông báo gọi học sinh</span>
                    </label>
                  )}
                </div>
              </>
            )}
          </div>

          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setCreateOpen(false)} disabled={createMut.isPending}>
              Hủy
            </Button>
            <Button
              size="sm"
              onClick={() => createMut.mutate()}
              disabled={
                createMut.isPending ||
                !newTitle.trim() ||
                (!newIsPersonal && newAccessMode === "pin" && newPin.trim().length < 4) ||
                (!newIsPersonal && newAccessMode === "course" && !newCourseId)
              }
            >
              {createMut.isPending && <Loader2 className="mr-1.5 size-3.5 animate-spin" />}
              Tạo & mở bảng
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function BoardCard({
  board,
  staff,
  currentUserId,
  featured = false,
  onDuplicate,
  onToggleStatus,
  onDelete,
}: {
  board: WhiteboardListItem;
  staff: boolean;
  currentUserId?: string;
  featured?: boolean;
  onDuplicate: (b: WhiteboardListItem) => void;
  onToggleStatus: (b: WhiteboardListItem, next: WhiteboardStatus) => void;
  onDelete: (b: WhiteboardListItem) => void;
}) {
  const isPersonal = Boolean(board.isPersonal);
  const isLive = !isPersonal && board.status === "live";
  const canManage = isPersonal ? board.ownerId === currentUserId : staff;
  const [thumbBroken, setThumbBroken] = useState(false);
  useEffect(() => {
    setThumbBroken(false);
  }, [board.thumbnailUrl]);
  const showThumb = Boolean(board.thumbnailUrl && !thumbBroken);

  return (
    <div
      className={cn(
        "group relative flex flex-col overflow-hidden rounded-xl border bg-card transition-colors",
        featured
          ? "border-emerald-500/40 bg-emerald-500/[0.03] hover:border-emerald-500/70"
          : "border-border hover:border-primary/40",
      )}
    >
      {/* Cached preview thumbnail or subtle dotted canvas header strip */}
      <Link
        to={`/whiteboard/${board.id}`}
        className={cn(
          "relative flex h-28 flex-col justify-between overflow-hidden border-b border-border/70 p-3",
          featured ? "bg-emerald-500/[0.06]" : "bg-muted/35",
        )}
        style={
          showThumb
            ? undefined
            : {
                backgroundImage: "radial-gradient(circle, rgba(120,120,128,0.22) 1px, transparent 1px)",
                backgroundSize: "16px 16px",
              }
        }
      >
        {showThumb && (
          <>
            <img
              src={board.thumbnailUrl!}
              alt=""
              loading="lazy"
              onError={() => setThumbBroken(true)}
              className="absolute inset-0 size-full bg-white object-cover transition-transform duration-300 group-hover:scale-[1.02]"
            />
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/25 via-transparent to-black/30" />
          </>
        )}

        <div className="relative z-10 flex items-center justify-between gap-2">
          {isPersonal ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-violet-600/90 px-2 py-0.5 text-[10px] font-semibold text-white backdrop-blur-sm">
              <User className="size-2.5" /> Nháp riêng
            </span>
          ) : (
            <span
              className={cn(
                "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold backdrop-blur-sm",
                isLive
                  ? "bg-emerald-600 text-white"
                  : board.status === "published"
                    ? "bg-card/95 text-sky-700 ring-1 ring-border dark:text-sky-300"
                    : board.status === "draft"
                      ? "bg-card/95 text-muted-foreground ring-1 ring-border"
                      : "bg-card/95 text-muted-foreground/70 ring-1 ring-border",
              )}
            >
              {isLive && <span className="size-1.5 animate-pulse rounded-full bg-white" />}
              {isLive ? "ĐANG DẠY" : board.status === "published" ? "Xem lại" : board.status === "draft" ? "Bản nháp" : "Lưu trữ"}
            </span>
          )}

          <div className="flex items-center gap-1">
            {!isPersonal && board.accessMode === "pin" && (
              <span className="inline-flex items-center gap-0.5 rounded-full bg-card/95 px-1.5 py-0.5 text-[10px] font-medium text-amber-700 ring-1 ring-border dark:text-amber-300" title="Yêu cầu mã PIN">
                <KeyRound className="size-2.5" /> PIN
              </span>
            )}
            {!isPersonal && board.accessMode === "course" && (
              <span className="inline-flex items-center gap-0.5 rounded-full bg-card/95 px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground ring-1 ring-border" title="Chỉ học sinh trong khóa">
                <Lock className="size-2.5" /> Khóa
              </span>
            )}
            {!isPersonal && board.allowAllDraw && (
              <span className="inline-flex items-center gap-0.5 rounded-full bg-card/95 px-1.5 py-0.5 text-[10px] font-medium text-primary ring-1 ring-border" title="Cả lớp cùng vẽ">
                <PenTool className="size-2.5" /> Cộng tác
              </span>
            )}
            {!isPersonal && board.onlineCount > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-card/95 px-2 py-0.5 text-[10px] font-semibold tabular-nums text-foreground ring-1 ring-border">
                <Users className="size-2.5 text-emerald-500" /> {board.onlineCount}
              </span>
            )}
          </div>
        </div>

        <div className="relative z-10 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1">
            <span className="inline-flex items-center gap-1 rounded-md bg-card/90 px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground backdrop-blur-sm">
              <Layers className="size-2.5" /> {board.elementCount}
            </span>
            {(board.snapshotCount ?? 0) > 0 && (
              <span className="inline-flex items-center gap-1 rounded-md bg-card/90 px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground backdrop-blur-sm" title="Số mốc lịch sử đã lưu">
                <History className="size-2.5" /> {board.snapshotCount} mốc
              </span>
            )}
          </div>
          {featured && (
            <span className="inline-flex items-center gap-1 rounded-md bg-primary px-2 py-0.5 text-[11px] font-semibold text-primary-foreground shadow-sm">
              {staff ? "Vào dạy" : "Vào theo dõi"} <ArrowRight className="size-3" />
            </span>
          )}
        </div>
      </Link>

      {/* Body */}
      <div className="flex flex-1 flex-col justify-between gap-2 p-3">
        <Link to={`/whiteboard/${board.id}`} className="min-w-0 space-y-1">
          <h3 className="truncate text-sm font-semibold text-foreground group-hover:text-primary">{board.title}</h3>
          {board.description && <p className="line-clamp-1 text-xs text-muted-foreground">{board.description}</p>}
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 pt-0.5 text-[11px] text-muted-foreground">
            {board.course && (
              <span className="inline-flex max-w-[160px] items-center gap-1 truncate">
                <BookOpen className="size-3 shrink-0" /> <span className="truncate">{board.course.title}</span>
              </span>
            )}
            {board.activeProblem && (
              <span className="inline-flex max-w-[160px] items-center gap-1 truncate text-primary">
                <Pin className="size-3 shrink-0" /> <span className="truncate">{board.activeProblem.title}</span>
              </span>
            )}
          </div>
        </Link>

        <div className="flex items-center justify-between gap-2 border-t border-border/60 pt-2 text-[11px] text-muted-foreground">
          <span className="inline-flex min-w-0 items-center gap-1 truncate">
            <Clock className="size-3 shrink-0" />
            <span className="truncate">{board.owner.fullName} · {formatRelative(board.lastActiveAt)}</span>
          </span>

          {canManage && (
            <div className="flex shrink-0 items-center gap-0.5">
              {staff && !isPersonal && (
                isLive ? (
                  <button
                    type="button"
                    onClick={() => onToggleStatus(board, "published")}
                    className="rounded p-1 hover:bg-muted hover:text-foreground"
                    title="Kết thúc & lưu để HS xem lại"
                  >
                    <CheckCircle2 className="size-3.5" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => onToggleStatus(board, "live")}
                    className="rounded p-1 hover:bg-emerald-500/15 hover:text-emerald-600"
                    title="Mở dạy trực tiếp (LIVE)"
                  >
                    <Radio className="size-3.5" />
                  </button>
                )
              )}
              <button
                type="button"
                onClick={() => onDuplicate(board)}
                className="rounded p-1 hover:bg-muted hover:text-foreground"
                title="Nhân bản bảng"
              >
                <Copy className="size-3.5" />
              </button>
              {staff && !isPersonal && board.status !== "archived" && (
                <button
                  type="button"
                  onClick={() => onToggleStatus(board, "archived")}
                  className="rounded p-1 hover:bg-muted hover:text-foreground"
                  title="Lưu trữ"
                >
                  <Archive className="size-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={() => onDelete(board)}
                className="rounded p-1 hover:bg-rose-500/15 hover:text-rose-600"
                title="Xóa bảng"
              >
                <Trash2 className="size-3.5" />
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
