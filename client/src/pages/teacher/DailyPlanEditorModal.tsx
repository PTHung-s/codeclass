import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  BookOpen,
  Code2,
  Gamepad2,
  HelpCircle,
  Loader2,
  Pin,
  Plus,
  Search,
  Sparkles,
  Video,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../../components/ui/dialog";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import { Badge } from "../../components/ui/badge";
import {
  addStudentDailyPlanItem,
  fetchAssignableCatalog,
  type CatalogMissionItem,
} from "../../lib/supervisionApi";
import type { DailyStudyPlan } from "../../lib/api";
import { cn } from "../../lib/utils";
import { useToast } from "../../hooks/useToast";

const TABS = [
  { id: "problem", label: "Bài tập code", icon: Code2 },
  { id: "video", label: "Video bài giảng", icon: Video },
  { id: "lesson", label: "Bài học", icon: BookOpen },
  { id: "quiz", label: "Quiz", icon: HelpCircle },
  { id: "project", label: "Xưởng dự án", icon: Gamepad2 },
  { id: "custom", label: "Tự tạo", icon: Sparkles },
] as const;

type TabId = (typeof TABS)[number]["id"];

export default function DailyPlanEditorModal({
  open,
  onOpenChange,
  studentId,
  studentName,
  day,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  studentId: string;
  studentName: string;
  day?: string;
  onSaved: (plan: DailyStudyPlan) => void;
}) {
  const toast = useToast();
  const [tab, setTab] = useState<TabId>("problem");
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<CatalogMissionItem | null>(null);
  const [title, setTitle] = useState("");
  const [reason, setReason] = useState("");
  const [coachingTip, setCoachingTip] = useState("");
  const [actionUrl, setActionUrl] = useState("");
  const [estimatedMinutes, setEstimatedMinutes] = useState(10);
  const [pinned, setPinned] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) {
      setSelected(null);
      setQuery("");
      setTitle("");
      setReason("");
      setCoachingTip("");
      setActionUrl("");
      setEstimatedMinutes(10);
      setPinned(true);
    }
  }, [open]);

  const catalogQuery = useQuery({
    queryKey: ["supervision-catalog", tab, query],
    queryFn: () => fetchAssignableCatalog(query, tab),
    enabled: open && tab !== "custom",
    staleTime: 30_000,
  });

  const handlePick = (item: CatalogMissionItem) => {
    setSelected(item);
    setTitle(item.title);
    setActionUrl(item.actionUrl);
    setEstimatedMinutes(item.estimatedMinutes || 10);
    if (!reason) setReason(`Nhiệm vụ trọng tâm giáo viên giao cho ${studentName}.`);
  };

  const handleSubmit = async () => {
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      toast.error({ title: "Nhập tên nhiệm vụ trước khi giao." });
      return;
    }
    if (actionUrl.trim() && (!actionUrl.trim().startsWith("/") || actionUrl.trim().startsWith("//"))) {
      toast.error({ title: "Đường dẫn nội bộ phải bắt đầu bằng '/'." });
      return;
    }
    setSaving(true);
    try {
      const plan = await addStudentDailyPlanItem(studentId, {
        day,
        category: selected?.category || (tab === "custom" ? "custom" : tab === "problem" ? "practice" : tab),
        title: cleanTitle,
        reason: reason.trim() || undefined,
        coachingTip: coachingTip.trim() || undefined,
        actionUrl: actionUrl.trim() || null,
        estimatedMinutes: Math.max(2, Math.min(120, Number(estimatedMinutes) || 10)),
        problemId: selected?.problemId || null,
        lessonId: selected?.lessonId || null,
        quizId: selected?.quizId || null,
        videoKey: selected?.videoKey || null,
        projectId: selected?.projectId || null,
        projectStageId: selected?.projectStageId || null,
        skillId: selected?.skillId || null,
        difficulty: selected?.difficulty || null,
        pinnedByTeacher: pinned,
      });
      onSaved(plan);
      toast.success({ title: `Đã giao "${cleanTitle}" cho ${studentName}.` });
      onOpenChange(false);
    } catch (err: any) {
      toast.error({ title: err?.response?.data?.error || "Không thể giao nhiệm vụ." });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-hidden flex flex-col">
        <DialogHeader>
          <DialogTitle>Giao nhiệm vụ hôm nay cho {studentName}</DialogTitle>
          <DialogDescription>
            Chọn từ bài tập, 138 video bài giảng, bài học, quiz, màn Xưởng dự án hoặc tự tạo nhiệm vụ riêng.
          </DialogDescription>
        </DialogHeader>

        {/* Source tabs */}
        <div className="flex flex-wrap gap-1.5 border-b pb-2.5">
          {TABS.map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setTab(t.id);
                  setSelected(null);
                  if (t.id === "custom") {
                    setActionUrl("");
                  }
                }}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors",
                  active
                    ? "bg-primary text-primary-foreground shadow-sm"
                    : "bg-muted/70 text-muted-foreground hover:bg-muted hover:text-foreground",
                )}
              >
                <Icon className="size-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto pr-1">
          {tab !== "custom" && (
            <div className="space-y-2">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Tìm theo tên bài, chủ đề hoặc kỹ năng..."
                  className="pl-9"
                />
              </div>
              <div className="max-h-48 space-y-1 overflow-y-auto rounded-lg border bg-muted/20 p-1.5">
                {catalogQuery.isLoading ? (
                  <div className="flex items-center justify-center gap-2 py-8 text-xs text-muted-foreground">
                    <Loader2 className="size-4 animate-spin" /> Đang tải danh mục...
                  </div>
                ) : (catalogQuery.data || []).length === 0 ? (
                  <p className="py-6 text-center text-xs text-muted-foreground">Không tìm thấy mục phù hợp.</p>
                ) : (
                  (catalogQuery.data || []).map((item) => {
                    const isPicked = selected?.key === item.key;
                    return (
                      <button
                        key={item.key}
                        type="button"
                        onClick={() => handlePick(item)}
                        className={cn(
                          "flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-2 text-left text-xs transition-colors",
                          isPicked
                            ? "bg-primary/10 text-foreground ring-1 ring-primary"
                            : "hover:bg-muted/70",
                        )}
                      >
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-semibold">{item.title}</p>
                          <p className="truncate text-[11px] text-muted-foreground">{item.subtitle}</p>
                        </div>
                        <Badge variant="outline" className="shrink-0 font-mono text-[10px]">
                          ~{item.estimatedMinutes}p
                        </Badge>
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          )}

          {/* Mission configuration */}
          <div className="grid gap-3 rounded-lg border bg-card p-3 sm:grid-cols-2">
            <div className="space-y-1 sm:col-span-2">
              <label className="text-xs font-medium text-muted-foreground">Tên nhiệm vụ *</label>
              <Input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="VD: Ôn lại vòng lặp for và xử lý test biên"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-muted-foreground">Thời lượng (phút)</label>
              <Input
                type="number"
                min={2}
                max={120}
                value={estimatedMinutes}
                onChange={(e) => setEstimatedMinutes(Number(e.target.value) || 10)}
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-muted-foreground">Đường dẫn nội bộ (tùy chọn)</label>
              <Input
                value={actionUrl}
                onChange={(e) => setActionUrl(e.target.value)}
                placeholder="/problems/... hoặc /materials/videos/..."
              />
            </div>
            <div className="space-y-1 sm:col-span-2">
              <label className="text-xs font-medium text-muted-foreground">Lý do giao (hiển thị cho học sinh)</label>
              <Input
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Vì sao học sinh cần làm nhiệm vụ này hôm nay?"
              />
            </div>
            <div className="space-y-1 sm:col-span-2">
              <label className="text-xs font-medium text-muted-foreground">Mẹo theo style code của học sinh</label>
              <Input
                value={coachingTip}
                onChange={(e) => setCoachingTip(e.target.value)}
                placeholder="VD: Nhớ dùng long long cho biến tổng và thay endl bằng '\\n'!"
              />
            </div>
            <label className="flex cursor-pointer items-center gap-2 text-xs font-medium sm:col-span-2">
              <input
                type="checkbox"
                checked={pinned}
                onChange={(e) => setPinned(e.target.checked)}
                className="size-4 rounded accent-primary"
              />
              <Pin className="size-3.5 text-primary" />
              Ghim cố định (không bị AI thay thế khi tạo lại lộ trình)
            </label>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
            Hủy
          </Button>
          <Button onClick={() => void handleSubmit()} disabled={saving || !title.trim()}>
            {saving ? <Loader2 className="mr-1.5 size-4 animate-spin" /> : <Plus className="mr-1.5 size-4" />}
            Giao nhiệm vụ
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
