import { useCallback, useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  BookmarkPlus,
  CopyPlus,
  Eye,
  History,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  SkipBack,
  SkipForward,
  Trash2,
  X,
} from "lucide-react";
import api from "../../lib/api";
import { cn } from "../../lib/utils";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import { useToast } from "../../hooks/useToast";
import { useConfirmContext } from "../../hooks/useConfirm";
import type {
  SnapshotReason,
  WhiteboardEventItem,
  WhiteboardSnapshotDetail,
  WhiteboardSnapshotItem,
} from "./whiteboardTypes";

const REASON_META: Record<SnapshotReason, { label: string; cls: string }> = {
  manual: { label: "Thủ công", cls: "bg-primary/15 text-primary" },
  auto: { label: "Tự động", cls: "bg-muted text-muted-foreground" },
  before_clear: { label: "Trước khi xóa", cls: "bg-amber-500/15 text-amber-800 dark:text-amber-300" },
  before_end: { label: "Kết thúc buổi", cls: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300" },
  before_restore: { label: "Trước khôi phục", cls: "bg-sky-500/15 text-sky-700 dark:text-sky-300" },
};

function formatDateTime(iso: string) {
  try {
    return new Date(iso).toLocaleString("vi-VN", {
      hour: "2-digit",
      minute: "2-digit",
      day: "2-digit",
      month: "2-digit",
    });
  } catch {
    return iso;
  }
}

interface WhiteboardHistoryDrawerProps {
  boardId: string;
  canManage: boolean;
  open: boolean;
  onClose: () => void;
  previewSnapshotId: string | null;
  onPreviewSnapshot: (snap: WhiteboardSnapshotDetail) => void;
  onRestored: () => Promise<void>;
  onForked: (newBoardId: string) => void;
  replayActive: boolean;
  onReplayFrame: (elements: any[], label: string, focusElements?: any[]) => void;
  onReplayExit: () => void;
}

export default function WhiteboardHistoryDrawer({
  boardId,
  canManage,
  open,
  onClose,
  previewSnapshotId,
  onPreviewSnapshot,
  onRestored,
  onForked,
  replayActive,
  onReplayFrame,
  onReplayExit,
}: WhiteboardHistoryDrawerProps) {
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirmContext();
  const [tab, setTab] = useState<"snapshots" | "replay">("snapshots");
  const [label, setLabel] = useState("");
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Replay state (paginated via afterSeq + keyframe cache every 50 steps)
  const [replayIdx, setReplayIdx] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<1 | 2 | 4>(2);
  const [followCamera, setFollowCamera] = useState(true);
  const [events, setEvents] = useState<WhiteboardEventItem[]>([]);
  const [eventsTotal, setEventsTotal] = useState(0);
  const [eventsLoaded, setEventsLoaded] = useState(false);
  const [eventsLoading, setEventsLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);

  const snapsQ = useQuery<{ snapshots: WhiteboardSnapshotItem[] }>({
    queryKey: ["wb-snapshots", boardId],
    queryFn: () => api.get(`/whiteboards/${encodeURIComponent(boardId)}/snapshots`).then((r) => r.data),
    enabled: open,
    staleTime: 10_000,
  });

  useEffect(() => {
    setEvents([]);
    setEventsTotal(0);
    setEventsLoaded(false);
    setReplayIdx(0);
    setPlaying(false);
  }, [boardId]);

  useEffect(() => {
    if (!open) setEventsLoaded(false);
  }, [open]);

  const fetchEventsPage = useCallback(
    async (afterSeq: number, append: boolean) => {
      if (append) setLoadingMore(true);
      else setEventsLoading(true);
      try {
        const { data } = await api.get<{ events: WhiteboardEventItem[]; total: number }>(
          `/whiteboards/${encodeURIComponent(boardId)}/events`,
          { params: { afterSeq, limit: 600 } },
        );
        const batch = Array.isArray(data.events) ? data.events : [];
        setEventsTotal(typeof data.total === "number" ? data.total : batch.length);
        setEvents((prev) => (append ? [...prev, ...batch] : batch));
        setEventsLoaded(true);
      } catch {
        toast.error({ title: "Không tải được dòng thời gian nét vẽ" });
      } finally {
        setEventsLoading(false);
        setLoadingMore(false);
      }
    },
    [boardId, toast],
  );

  useEffect(() => {
    if (open && tab === "replay" && !eventsLoaded && !eventsLoading) {
      void fetchEventsPage(0, false);
    }
  }, [open, tab, eventsLoaded, eventsLoading, fetchEventsPage]);

  // Build lightweight metadata + keyframe checkpoints every 50 steps (avoids O(N^2) cloning on long lessons)
  const KEYFRAME_STRIDE = 50;
  const replayIndex = useMemo(() => {
    const meta: Array<{ seq: number; kind: string; actorName: string | null; createdAt: string; count: number }> = [];
    const keyframes = new Map<number, any[]>();
    const map = new Map<string, any>();
    for (let i = 0; i < events.length; i++) {
      const ev = events[i];
      if (ev.kind === "clear") {
        map.clear();
      } else if (ev.kind === "restore") {
        map.clear();
        for (const el of ev.elements ?? []) {
          if (el?.id && !el.isDeleted) map.set(el.id, el);
        }
      } else {
        for (const el of ev.elements ?? []) {
          if (!el?.id) continue;
          if (el.isDeleted) map.delete(el.id);
          else map.set(el.id, el);
        }
      }
      meta.push({ seq: ev.seq, kind: ev.kind, actorName: ev.actorName, createdAt: ev.createdAt, count: map.size });
      if (i % KEYFRAME_STRIDE === 0 || i === events.length - 1) {
        keyframes.set(i, [...map.values()]);
      }
    }
    return { meta, keyframes };
  }, [events]);

  const reconstructFrame = useCallback(
    (idx: number): any[] => {
      if (idx < 0 || idx >= events.length) return [];
      const exact = replayIndex.keyframes.get(idx);
      if (exact) return exact;
      const baseIdx = Math.floor(idx / KEYFRAME_STRIDE) * KEYFRAME_STRIDE;
      const map = new Map<string, any>();
      for (const el of replayIndex.keyframes.get(baseIdx) ?? []) {
        map.set(el.id, el);
      }
      for (let i = baseIdx + 1; i <= idx; i++) {
        const ev = events[i];
        if (ev.kind === "clear") map.clear();
        else if (ev.kind === "restore") {
          map.clear();
          for (const el of ev.elements ?? []) if (el?.id && !el.isDeleted) map.set(el.id, el);
        } else {
          for (const el of ev.elements ?? []) {
            if (!el?.id) continue;
            if (el.isDeleted) map.delete(el.id);
            else map.set(el.id, el);
          }
        }
      }
      return [...map.values()];
    },
    [events, replayIndex.keyframes],
  );

  const replayFrames = replayIndex.meta;
  const hasMoreEvents = events.length < eventsTotal;

  const applyReplayAt = (idx: number) => {
    if (replayFrames.length === 0) return;
    const clamped = Math.max(0, Math.min(replayFrames.length - 1, idx));
    setReplayIdx(clamped);
    const f = replayFrames[clamped];
    const ev = events[clamped];
    const els = reconstructFrame(clamped);
    const focus =
      followCamera && ev?.kind === "delta"
        ? (ev.elements ?? []).filter((e) => e?.id && !e.isDeleted)
        : undefined;
    const kindLabel = f.kind === "clear" ? "Xóa bảng" : f.kind === "restore" ? "Khôi phục mốc" : "Vẽ/chỉnh sửa";
    onReplayFrame(
      els,
      `Bước ${clamped + 1}/${eventsTotal || replayFrames.length} · ${f.actorName || "Lớp"} · ${kindLabel} (${formatDateTime(f.createdAt)})`,
      focus && focus.length > 0 ? focus : undefined,
    );
  };

  useEffect(() => {
    if (!playing) return;
    if (replayFrames.length === 0 || replayIdx >= replayFrames.length - 1) {
      setPlaying(false);
      return;
    }
    const delay = Math.round(900 / speed);
    const t = setTimeout(() => {
      applyReplayAt(replayIdx + 1);
    }, delay);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, replayIdx, speed, replayFrames.length]);

  useEffect(() => {
    if (!open && playing) setPlaying(false);
  }, [open, playing]);

  const handleCreateSnapshot = async () => {
    if (!canManage || saving) return;
    setSaving(true);
    try {
      await api.post(`/whiteboards/${encodeURIComponent(boardId)}/snapshots`, { label: label.trim() || undefined });
      setLabel("");
      void qc.invalidateQueries({ queryKey: ["wb-snapshots", boardId] });
      toast.success({ title: "Đã lưu mốc lịch sử", duration: 2000 });
    } catch (err: any) {
      toast.error({ title: "Lưu mốc thất bại", message: err?.response?.data?.error || "Thử lại sau." });
    } finally {
      setSaving(false);
    }
  };

  const handlePreview = async (snap: WhiteboardSnapshotItem) => {
    setBusyId(snap.id);
    try {
      const { data } = await api.get<WhiteboardSnapshotDetail>(
        `/whiteboards/${encodeURIComponent(boardId)}/snapshots/${encodeURIComponent(snap.id)}`,
      );
      setPlaying(false);
      onPreviewSnapshot(data);
    } catch {
      toast.error({ title: "Không tải được mốc xem trước" });
    } finally {
      setBusyId(null);
    }
  };

  const handleRestore = async (snap: WhiteboardSnapshotItem) => {
    const ok = await confirm({
      title: `Khôi phục mốc "${snap.label}"?`,
      message: "Bảng hiện tại sẽ được tự động sao lưu thành 1 mốc an toàn trước khi khôi phục.",
      confirmLabel: "Khôi phục",
      variant: "primary",
    });
    if (!ok) return;
    setBusyId(snap.id);
    try {
      await api.post(`/whiteboards/${encodeURIComponent(boardId)}/snapshots/${encodeURIComponent(snap.id)}/restore`);
      await onRestored();
      void qc.invalidateQueries({ queryKey: ["wb-snapshots", boardId] });
      toast.success({ title: "Đã khôi phục bảng về mốc đã chọn" });
    } catch (err: any) {
      toast.error({ title: "Khôi phục thất bại", message: err?.response?.data?.error || "Thử lại sau." });
    } finally {
      setBusyId(null);
    }
  };

  const handleFork = async (snap: WhiteboardSnapshotItem) => {
    setBusyId(snap.id);
    try {
      const { data } = await api.post(`/whiteboards/${encodeURIComponent(boardId)}/snapshots/${encodeURIComponent(snap.id)}/fork`);
      toast.success({ title: "Đã tách thành bảng mới" });
      onForked(data.id);
    } catch {
      toast.error({ title: "Tách bảng thất bại" });
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (snap: WhiteboardSnapshotItem) => {
    const ok = await confirm({
      title: `Xóa mốc "${snap.label}"?`,
      message: "Mốc lịch sử này sẽ bị xóa khỏi danh sách.",
      confirmLabel: "Xóa mốc",
      variant: "danger",
    });
    if (!ok) return;
    setBusyId(snap.id);
    try {
      await api.delete(`/whiteboards/${encodeURIComponent(boardId)}/snapshots/${encodeURIComponent(snap.id)}`);
      void qc.invalidateQueries({ queryKey: ["wb-snapshots", boardId] });
    } catch {
      toast.error({ title: "Xóa mốc thất bại" });
    } finally {
      setBusyId(null);
    }
  };

  if (!open) return null;

  return (
    <aside className="absolute inset-y-0 right-0 z-30 flex w-full max-w-sm flex-col border-l border-border bg-card text-foreground shadow-2xl">
      <div className="flex h-10 shrink-0 items-center justify-between gap-2 border-b border-border px-3">
        <span className="flex items-center gap-1.5 text-xs font-semibold">
          <History className="size-4 text-primary" /> Lịch sử & Tua lại
        </span>
        <Button type="button" variant="ghost" size="icon-sm" className="size-7" onClick={onClose}>
          <X className="size-3.5" />
        </Button>
      </div>

      {/* Tabs */}
      <div className="flex gap-1 border-b border-border bg-muted/35 p-1.5 text-xs font-medium">
        <button
          type="button"
          onClick={() => {
            setPlaying(false);
            setTab("snapshots");
          }}
          className={cn(
            "flex-1 rounded-md py-1 transition-colors",
            tab === "snapshots" ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
          )}
        >
          Mốc phiên bản ({snapsQ.data?.snapshots.length ?? 0})
        </button>
        <button
          type="button"
          onClick={() => setTab("replay")}
          className={cn(
            "flex-1 rounded-md py-1 transition-colors",
            tab === "replay" ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
          )}
        >
          Tua lại nét vẽ
        </button>
      </div>

      {tab === "snapshots" ? (
        <div className="flex min-h-0 flex-1 flex-col">
          {canManage && (
            <div className="flex items-center gap-1.5 border-b border-border p-2.5">
              <Input
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") void handleCreateSnapshot(); }}
                placeholder="Tên mốc (VD: Xong bài 1)..."
                className="h-8 text-xs"
              />
              <Button size="sm" className="h-8 shrink-0 gap-1 px-2.5 text-xs" disabled={saving} onClick={() => void handleCreateSnapshot()}>
                {saving ? <Loader2 className="size-3.5 animate-spin" /> : <BookmarkPlus className="size-3.5" />}
                Lưu mốc
              </Button>
            </div>
          )}

          <p className="border-b border-border/60 bg-muted/20 px-3 py-1.5 text-[10px] leading-snug text-muted-foreground">
            Hệ thống tự chụp mốc mỗi 10 phút có vẽ, trước khi <b>Xóa sạch bảng</b>, trước khi <b>Kết thúc buổi</b> và trước khi <b>Khôi phục</b>.
          </p>

          <div className="wb-scroll min-h-0 flex-1 divide-y divide-border overflow-y-auto">
            {snapsQ.isPending ? (
              <div className="flex items-center justify-center gap-2 py-10 text-xs text-muted-foreground">
                <Loader2 className="size-4 animate-spin" /> Đang tải lịch sử...
              </div>
            ) : !snapsQ.data?.snapshots.length ? (
              <div className="px-4 py-10 text-center text-xs text-muted-foreground">
                Chưa có mốc lịch sử nào. Bấm <b>Lưu mốc</b> để đánh dấu trạng thái hiện tại.
              </div>
            ) : (
              snapsQ.data.snapshots.map((snap) => {
                const meta = REASON_META[snap.reason] ?? REASON_META.manual;
                const isPreviewing = previewSnapshotId === snap.id;
                const isBusy = busyId === snap.id;
                return (
                  <div key={snap.id} className={cn("space-y-1.5 p-3 text-xs transition-colors", isPreviewing && "bg-primary/5")}>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-foreground">{snap.label}</p>
                        <p className="mt-0.5 text-[10px] text-muted-foreground">
                          {formatDateTime(snap.createdAt)} · {snap.elementCount} đối tượng
                          {snap.createdBy?.fullName ? ` · ${snap.createdBy.fullName}` : ""}
                        </p>
                      </div>
                      <span className={cn("shrink-0 rounded-full px-1.5 py-0.5 text-[9px] font-semibold", meta.cls)}>
                        {meta.label}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1 pt-0.5">
                      <Button
                        type="button"
                        variant={isPreviewing ? "secondary" : "outline"}
                        size="sm"
                        className="h-6 gap-1 px-2 text-[10px]"
                        disabled={isBusy}
                        onClick={() => void handlePreview(snap)}
                      >
                        <Eye className="size-3" /> {isPreviewing ? "Đang xem" : "Xem trước"}
                      </Button>
                      {canManage && (
                        <>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-6 gap-1 px-2 text-[10px]"
                            disabled={isBusy}
                            onClick={() => void handleRestore(snap)}
                          >
                            <RotateCcw className="size-3" /> Khôi phục
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="h-6 gap-1 px-1.5 text-[10px]"
                            disabled={isBusy}
                            title="Tách mốc này thành bảng mới độc lập"
                            onClick={() => void handleFork(snap)}
                          >
                            <CopyPlus className="size-3" /> Tách
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-sm"
                            className="ml-auto size-6 text-muted-foreground hover:text-rose-600"
                            disabled={isBusy}
                            onClick={() => void handleDelete(snap)}
                          >
                            <Trash2 className="size-3" />
                          </Button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col gap-3 p-3 text-xs">
          {eventsLoading ? (
            <div className="flex items-center justify-center gap-2 py-10 text-muted-foreground">
              <Loader2 className="size-4 animate-spin" /> Đang tải dòng thời gian...
            </div>
          ) : replayFrames.length === 0 ? (
            <div className="py-10 text-center text-muted-foreground">
              Chưa có sự kiện vẽ nào được ghi lại cho bảng này.
            </div>
          ) : (
            <>
              <div className="rounded-xl border border-border bg-muted/30 p-3 space-y-2.5">
                <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                  <span className="font-medium text-foreground tabular-nums">
                    Bước {replayActive ? replayIdx + 1 : 0} / {replayFrames.length}
                    {hasMoreEvents && ` (tổng ${eventsTotal})`}
                  </span>
                  <span>
                    {replayActive && replayFrames[replayIdx]
                      ? formatDateTime(replayFrames[replayIdx].createdAt)
                      : `Tổng ${eventsTotal || replayFrames.length} bước`}
                  </span>
                </div>

                <input
                  type="range"
                  min={0}
                  max={Math.max(0, replayFrames.length - 1)}
                  value={replayActive ? replayIdx : 0}
                  onChange={(e) => {
                    setPlaying(false);
                    applyReplayAt(Number(e.target.value));
                  }}
                  className="w-full accent-primary"
                />

                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1">
                    <Button
                      type="button"
                      variant="outline"
                      size="icon-sm"
                      className="size-7"
                      onClick={() => { setPlaying(false); applyReplayAt(0); }}
                      title="Về bước đầu"
                    >
                      <SkipBack className="size-3.5" />
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      className="h-7 gap-1 px-3 text-xs"
                      onClick={() => {
                        if (!replayActive) {
                          applyReplayAt(0);
                          setPlaying(true);
                        } else if (replayIdx >= replayFrames.length - 1) {
                          applyReplayAt(0);
                          setPlaying(true);
                        } else {
                          setPlaying((v) => !v);
                        }
                      }}
                    >
                      {playing ? <Pause className="size-3.5" /> : <Play className="size-3.5" />}
                      {playing ? "Tạm dừng" : replayActive ? "Tiếp tục" : "Phát từ đầu"}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="icon-sm"
                      className="size-7"
                      onClick={() => { setPlaying(false); applyReplayAt(replayFrames.length - 1); }}
                      title="Tới bước cuối"
                    >
                      <SkipForward className="size-3.5" />
                    </Button>
                  </div>

                  <div className="inline-flex rounded-md border border-border bg-background p-0.5 text-[10px] font-semibold">
                    {([1, 2, 4] as const).map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => setSpeed(s)}
                        className={cn(
                          "rounded px-1.5 py-0.5",
                          speed === s ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground",
                        )}
                      >
                        {s}×
                      </button>
                    ))}
                  </div>
                </div>

                <label className="flex cursor-pointer items-center gap-1.5 text-[11px] text-muted-foreground select-none">
                  <input
                    type="checkbox"
                    checked={followCamera}
                    onChange={(e) => setFollowCamera(e.target.checked)}
                    className="size-3.5 accent-primary"
                  />
                  <span>Tự lia camera theo nét vẽ</span>
                </label>

                {replayActive && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-7 w-full text-xs"
                    onClick={() => {
                      setPlaying(false);
                      onReplayExit();
                    }}
                  >
                    Thoát Replay · Về bảng trực tiếp
                  </Button>
                )}
              </div>

              <div className="wb-scroll min-h-0 flex-1 divide-y divide-border overflow-y-auto rounded-lg border border-border">
                {replayFrames.map((f, idx) => (
                  <button
                    key={f.seq}
                    type="button"
                    onClick={() => { setPlaying(false); applyReplayAt(idx); }}
                    className={cn(
                      "flex w-full items-center justify-between gap-2 px-2.5 py-1.5 text-left text-[11px] hover:bg-muted/60",
                      replayActive && idx === replayIdx && "bg-primary/10 font-medium text-primary",
                    )}
                  >
                    <span className="min-w-0 truncate">
                      <span className="mr-1.5 tabular-nums text-muted-foreground">#{idx + 1}</span>
                      {f.kind === "clear" ? "Xóa bảng" : f.kind === "restore" ? "Khôi phục mốc" : `${f.actorName || "Lớp"}`}
                    </span>
                    <span className="shrink-0 tabular-nums text-[10px] text-muted-foreground">
                      {f.count} obj
                    </span>
                  </button>
                ))}
                {hasMoreEvents && (
                  <div className="p-2 text-center">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-7 w-full text-[11px]"
                      disabled={loadingMore}
                      onClick={() => {
                        const lastSeq = events[events.length - 1]?.seq ?? 0;
                        void fetchEventsPage(lastSeq, true);
                      }}
                    >
                      {loadingMore && <Loader2 className="mr-1.5 size-3 animate-spin" />}
                      Tải thêm ({eventsTotal - events.length} bước còn lại)
                    </Button>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      )}
    </aside>
  );
}
