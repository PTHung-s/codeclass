import { useCallback, useEffect, useState } from "react";
import api from "../../lib/api";
import { useToast } from "../../hooks/useToast";
import { useAuthContext } from "../../contexts/AuthContext";
import { isStaff } from "../../lib/roles";
import { Button } from "../ui/button";
import { cn } from "../../lib/utils";
import {
  Coins, Loader2, Check, Clock, Plus, Pencil, CalendarClock, Target, Gift, Calendar, X, CheckCircle2,
} from "lucide-react";

interface Quest {
  id: string;
  title: string;
  description: string | null;
  type: string;
  metric: string;
  target: number;
  tokenReward: number;
  icon: string | null;
  current: number;
  completed: boolean;
  claimed: boolean;
  eventId: string | null;
}

interface GameEvent {
  id: string;
  name: string;
  subtitle: string | null;
  icon: string;
  theme: string;
  startsAt: string;
  endsAt: string | null;
  quests: Quest[];
}

interface QuestData {
  daily: Quest[];
  weekly: Quest[];
  achievement: Quest[];
  events: GameEvent[];
  dailyResetAt: string | null;
  weeklyResetAt: string | null;
}

const THEMES: Record<string, { chip: string; bar: string; dot: string }> = {
  indigo: { chip: "bg-primary/10 text-primary", bar: "bg-primary", dot: "bg-primary" },
  emerald: { chip: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400", bar: "bg-emerald-500", dot: "bg-emerald-500" },
  rose: { chip: "bg-rose-500/10 text-rose-700 dark:text-rose-400", bar: "bg-rose-500", dot: "bg-rose-500" },
  amber: { chip: "bg-amber-500/10 text-amber-700 dark:text-amber-400", bar: "bg-amber-500", dot: "bg-amber-500" },
  sky: { chip: "bg-sky-500/10 text-sky-700 dark:text-sky-400", bar: "bg-sky-500", dot: "bg-sky-500" },
  purple: { chip: "bg-violet-500/10 text-violet-700 dark:text-violet-400", bar: "bg-violet-500", dot: "bg-violet-500" },
};

const QUEST_TYPE_LABELS: Record<string, string> = {
  daily: "Hằng ngày",
  weekly: "Hằng tuần",
  achievement: "Thành tựu",
  event: "Sự kiện",
};

function fmtCountdown(iso: string | null): string {
  if (!iso) return "";
  const diff = new Date(iso).getTime() - Date.now();
  if (diff <= 0) return "Sắp reset";
  const h = Math.floor(diff / 3600000);
  const m = Math.floor((diff % 3600000) / 60000);
  if (h > 24) return `${Math.floor(h / 24)} ngày`;
  return `${h}h ${m}m`;
}

function eventStatus(ev: GameEvent): { label: string; cls: string; live: boolean } {
  const now = Date.now();
  const start = new Date(ev.startsAt).getTime();
  const end = ev.endsAt ? new Date(ev.endsAt).getTime() : Infinity;
  if (now < start) return { label: "Sắp diễn ra", cls: "bg-muted text-muted-foreground", live: false };
  if (now > end) return { label: "Đã kết thúc", cls: "bg-muted text-muted-foreground", live: false };
  return { label: "Đang diễn ra", cls: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/40", live: true };
}

export function EventScreen({
  embedded = false,
  onClaimed,
}: {
  /** Omit redundant hero header card when embedded inside the Wallet & Tokens page. */
  embedded?: boolean;
  onClaimed?: (tokenReward: number) => void;
} = {}) {
  const toast = useToast();
  const { user } = useAuthContext();
  const isAdmin = isStaff(user?.role);

  const [data, setData] = useState<QuestData | null>(null);
  const [loading, setLoading] = useState(true);
  const [claiming, setClaiming] = useState<string | null>(null);

  // Selected event tab
  const [selectedId, setSelectedId] = useState<string | null>(null);

  // Admin modals
  const [showEventModal, setShowEventModal] = useState(false);
  const [editingEvent, setEditingEvent] = useState<GameEvent | null>(null);
  const [showTaskModal, setShowTaskModal] = useState(false);
  const [taskEvent, setTaskEvent] = useState<GameEvent | null>(null);
  const [editingTask, setEditingTask] = useState<Quest | null>(null);

  const [loadError, setLoadError] = useState(false);

  const load = useCallback(async () => {
    try {
      setLoadError(false);
      const res = await api.get("/quests");
      setData(res.data);
    } catch {
      setLoadError(true);
      toast.error({ title: "Không tải được nhiệm vụ" });
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => { load(); }, [load]);

  // Auto-select first live event (fallback: first event) when data loads
  useEffect(() => {
    const events = data?.events ?? [];
    if (!events.length) return;
    setSelectedId((cur) =>
      cur && events.some((e) => e.id === cur)
        ? cur
        : (events.find((e) => eventStatus(e).live)?.id ?? events[0].id)
    );
  }, [data]);

  const handleClaim = async (questId: string) => {
    setClaiming(questId);
    try {
      const res = await api.post(`/quests/${questId}/claim`);
      const reward = Number(res.data.tokenReward) || 0;
      toast.success({ title: `+${reward} tokens` });
      if (typeof res.data.tokenBalance === "number") {
        window.dispatchEvent(new CustomEvent<number>("codeclass:token-balance", { detail: res.data.tokenBalance }));
      }
      window.dispatchEvent(new CustomEvent("codeclass:mascot", { detail: { type: "reward", gold: reward, xp: 0 } }));
      onClaimed?.(reward);
      await load();
    } catch (err: any) {
      toast.error({ title: err.response?.data?.error || "Không thể nhận thưởng" });
    } finally {
      setClaiming(null);
    }
  };

  if (loading) {
    return (
      <div className="space-y-3">
        <div className="h-9 w-64 rounded-lg bg-muted/60 skeleton-shimmer" />
        <div className="grid gap-4 md:grid-cols-[240px_1fr]">
          <div className="h-24 rounded-xl border border-border bg-card skeleton-shimmer" />
          <div className="h-64 rounded-xl border border-border bg-card skeleton-shimmer" />
        </div>
      </div>
    );
  }

  if (loadError && !data) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-border bg-card px-6 py-10 text-center">
        <p className="text-sm font-semibold text-foreground">Không tải được danh sách nhiệm vụ</p>
        <p className="text-xs text-muted-foreground">Vui lòng kiểm tra kết nối và thử lại.</p>
        <Button size="sm" variant="outline" onClick={() => { setLoading(true); void load(); }}>
          Thử lại
        </Button>
      </div>
    );
  }

  // Include any active standalone quests not linked to an event so none are silently hidden
  const baseEvents = data?.events ?? [];
  const standaloneQuests = data
    ? [...data.daily, ...data.weekly, ...data.achievement].filter((q) => !q.eventId)
    : [];
  const events: GameEvent[] = standaloneQuests.length > 0
    ? [
        ...baseEvents,
        {
          id: "__standalone__",
          name: "Nhiệm vụ chung",
          subtitle: "Nhiệm vụ hằng ngày, hằng tuần và thành tựu",
          icon: "",
          theme: "emerald",
          startsAt: new Date(0).toISOString(),
          endsAt: null,
          quests: standaloneQuests,
        },
      ]
    : baseEvents;

  const uniqueQuests = Array.from(new Map(events.flatMap((e) => e.quests).map((q) => [q.id, q])).values());
  const claimableList = uniqueQuests.filter((q) => q.completed && !q.claimed);
  const totalClaimable = claimableList.length;
  const totalReward = claimableList.reduce((s, q) => s + q.tokenReward, 0);
  const activeEvents = events.filter((e) => eventStatus(e).live).length;
  const selectedEvent = events.find((e) => e.id === selectedId) ?? events[0] ?? null;

  return (
    <div className="space-y-3.5">
      {embedded ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-2.5 py-1 font-medium text-muted-foreground">
              <Calendar className="h-3.5 w-3.5 text-primary" />
              <strong className="font-semibold text-foreground">{activeEvents}</strong> sự kiện đang mở
            </span>
            {totalClaimable > 0 && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 font-semibold text-amber-700 dark:text-amber-400">
                <Gift className="h-3.5 w-3.5" />
                {totalClaimable} sẵn sàng nhận · +{totalReward.toLocaleString("vi-VN")}
              </span>
            )}
          </div>
          {isAdmin && (
            <Button size="sm" variant="outline" onClick={() => { setEditingEvent(null); setShowEventModal(true); }} className="h-8 gap-1.5 text-xs">
              <Plus className="h-3.5 w-3.5" /> Tạo sự kiện
            </Button>
          )}
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3.5 shadow-card">
          <div className="flex items-center gap-3">
            <div className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
              <Target className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold tracking-tight text-foreground">Sự kiện & Nhiệm vụ</h2>
              <p className="text-xs text-muted-foreground">Hoàn thành nhiệm vụ để nhận token đổi thưởng.</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-muted px-2.5 py-1 text-xs font-medium text-muted-foreground">
              <Calendar className="h-3.5 w-3.5 text-primary" /> {activeEvents} đang mở
            </span>
            {totalClaimable > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/10 px-2.5 py-1 text-xs font-semibold text-amber-700 dark:text-amber-400">
                <Coins className="h-3.5 w-3.5" /> +{totalReward.toLocaleString("vi-VN")}
              </span>
            )}
            {isAdmin && (
              <Button size="sm" onClick={() => { setEditingEvent(null); setShowEventModal(true); }} className="h-8 gap-1.5 text-xs">
                <Plus className="h-3.5 w-3.5" /> Tạo sự kiện
              </Button>
            )}
          </div>
        </div>
      )}

      {/* Event list (left) + selected event tasks (right) */}
      {events.length > 0 && selectedEvent ? (
        <div className={cn("grid gap-4", events.length > 1 && "md:grid-cols-[248px_minmax(0,1fr)]")}>
          {events.length > 1 && (
            <div className="flex gap-2 overflow-x-auto pb-1 no-scrollbar md:flex-col md:overflow-visible md:pb-0">
              {events.map((ev) => {
                const selected = ev.id === selectedEvent.id;
                const theme = THEMES[ev.theme] || THEMES.indigo;
                const status = eventStatus(ev);
                const claimableHere = ev.quests.filter((q) => q.completed && !q.claimed).length;
                const doneCount = ev.quests.filter((q) => q.completed).length;
                return (
                  <button
                    key={ev.id}
                    type="button"
                    onClick={() => setSelectedId(ev.id)}
                    className={cn(
                      "group relative flex shrink-0 items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left transition-colors md:w-full",
                      selected
                        ? "border-primary/40 bg-card shadow-card ring-1 ring-primary/15"
                        : "border-border/70 bg-card/60 hover:border-border hover:bg-muted/40",
                    )}
                  >
                    <span className={cn("grid h-8 w-8 shrink-0 place-items-center rounded-lg text-sm", theme.chip)}>
                      {ev.icon ? <span>{ev.icon}</span> : <Target className="h-4 w-4" />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13px] font-semibold text-foreground">{ev.name}</span>
                      <span className="mt-0.5 flex items-center gap-1.5 text-[11px] text-muted-foreground">
                        <span className={cn("inline-block h-1.5 w-1.5 rounded-full", status.live ? "bg-emerald-500" : "bg-muted-foreground/40")} />
                        <span className="tabular-nums">{doneCount}/{ev.quests.length}</span>
                        {claimableHere > 0 && (
                          <span className="ml-auto rounded-full bg-amber-500 px-1.5 py-px text-[10px] font-bold text-amber-950 tabular-nums">
                            {claimableHere}
                          </span>
                        )}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {/* Selected event detail & quests */}
          <div className="min-w-0">
            {(() => {
              const ev = selectedEvent;
              const isVirtual = ev.id === "__standalone__";
              const theme = THEMES[ev.theme] || THEMES.indigo;
              const status = eventStatus(ev);
              const doneHere = ev.quests.filter((q) => q.completed && !q.claimed).length;
              const completedCount = ev.quests.filter((q) => q.completed).length;
              const overall = ev.quests.length ? Math.round((completedCount / ev.quests.length) * 100) : 0;
              const totalRewardHere = ev.quests.filter((q) => q.completed && !q.claimed).reduce((s, q) => s + q.tokenReward, 0);
              return (
                <section className="overflow-hidden rounded-xl border border-border bg-card shadow-card">
                  {/* Event header */}
                  <div className="flex flex-wrap items-center gap-3 border-b border-border px-4 py-3.5">
                    <div className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-lg", theme.chip)}>
                      {ev.icon ? <span>{ev.icon}</span> : <Target className="h-4 w-4" />}
                    </div>
                    <div className="min-w-[160px] flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-sm font-semibold text-foreground">{ev.name}</h3>
                        <span className={cn("rounded-full px-2 py-0.5 text-[10px] font-semibold", status.cls)}>{status.label}</span>
                        {doneHere > 0 && (
                          <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-400">
                            {doneHere} sẵn sàng nhận
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
                        {ev.subtitle && <span className="truncate">{ev.subtitle}</span>}
                        <span className="inline-flex items-center gap-1 whitespace-nowrap">
                          {ev.endsAt ? <><Clock className="h-3 w-3" /> Còn {fmtCountdown(ev.endsAt)}</> : <><CalendarClock className="h-3 w-3" /> Không giới hạn</>}
                        </span>
                        <span className="tabular-nums whitespace-nowrap">{completedCount}/{ev.quests.length} hoàn thành</span>
                      </div>
                    </div>
                    {isAdmin && !isVirtual && (
                      <div className="flex shrink-0 items-center gap-1">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => { setTaskEvent(ev); setEditingTask(null); setShowTaskModal(true); }}
                          className="h-8 gap-1 px-2.5 text-xs"
                        >
                          <Plus className="h-3.5 w-3.5" /> Thêm nhiệm vụ
                        </Button>
                        <Button
                          size="icon-sm"
                          variant="ghost"
                          onClick={() => { setEditingEvent(ev); setShowEventModal(true); }}
                          title="Sửa sự kiện"
                          aria-label="Sửa sự kiện"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    )}
                  </div>

                  {/* Overall progress strip */}
                  {ev.quests.length > 0 && (
                    <div className="flex items-center gap-3 border-b border-border bg-muted/35 px-4 py-2">
                      <span className="text-[11px] font-medium text-muted-foreground">Tiến độ</span>
                      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
                        <div className={cn("h-full rounded-full transition-all duration-500", theme.bar)} style={{ width: `${overall}%` }} />
                      </div>
                      <span className="text-xs font-semibold tabular-nums text-foreground">{overall}%</span>
                      {totalRewardHere > 0 && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-400">
                          <Coins className="h-3 w-3" /> +{totalRewardHere}
                        </span>
                      )}
                    </div>
                  )}

                  {/* Quest rows */}
                  <div className="divide-y divide-border">
                    {ev.quests.map((q) => (
                      <QuestCard key={q.id} quest={q} barCls={theme.bar} onClaim={handleClaim} claiming={claiming} />
                    ))}
                    {ev.quests.length === 0 && (
                      <p className="py-8 text-center text-xs text-muted-foreground">
                        Chưa có nhiệm vụ nào trong sự kiện này.{isAdmin && !isVirtual ? " Bấm Thêm nhiệm vụ ở góc phải." : ""}
                      </p>
                    )}
                  </div>
                </section>
              );
            })()}
          </div>
        </div>
      ) : (
        <div className="rounded-xl border border-dashed border-border bg-card/50 py-12 text-center">
          <Target className="mx-auto mb-2 h-8 w-8 text-muted-foreground/40" />
          <p className="text-sm font-medium text-foreground">Chưa có sự kiện nào đang mở</p>
          <p className="mt-0.5 text-xs text-muted-foreground">Quay lại sau hoặc khám phá các mục khác trong ví.</p>
        </div>
      )}

      {showEventModal && <EventModal editing={editingEvent} onClose={() => setShowEventModal(false)} onSaved={load} />}
      {showTaskModal && taskEvent && <TaskModal event={taskEvent} editing={editingTask} onClose={() => setShowTaskModal(false)} onSaved={load} />}
    </div>
  );
}

function QuestCard({
  quest,
  barCls,
  onClaim,
  claiming,
}: {
  quest: Quest;
  barCls: string;
  onClaim: (id: string) => void;
  claiming: string | null;
}) {
  const pct = Math.min(100, quest.target > 0 ? Math.round((quest.current / quest.target) * 100) : 0);
  const canClaim = quest.completed && !quest.claimed;
  const typeLabel = QUEST_TYPE_LABELS[quest.type] || quest.type;

  return (
    <div
      className={cn(
        "flex flex-col gap-3 px-4 py-3.5 transition-colors sm:flex-row sm:items-center",
        quest.claimed ? "bg-muted/20 opacity-65" : canClaim ? "bg-emerald-500/[0.04]" : "hover:bg-muted/25",
      )}
    >
      <div className="flex min-w-0 flex-1 items-start gap-3">
        <div
          className={cn(
            "flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border text-base",
            quest.completed
              ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
              : "border-border bg-muted/50 text-muted-foreground",
          )}
        >
          {quest.claimed ? (
            <Check className="h-4 w-4" />
          ) : quest.icon ? (
            <span className="text-sm leading-none">{quest.icon}</span>
          ) : (
            <Target className="h-4 w-4" />
          )}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <h4 className="truncate text-sm font-semibold text-foreground">{quest.title}</h4>
            <span className="rounded bg-muted px-1.5 py-px text-[10px] font-medium text-muted-foreground">
              {typeLabel}
            </span>
          </div>
          {quest.description && (
            <p className="mt-0.5 text-xs leading-snug text-muted-foreground">{quest.description}</p>
          )}
          <div className="mt-2 flex max-w-md items-center gap-2.5">
            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
              <div
                className={cn("h-full rounded-full transition-all duration-500", quest.completed ? "bg-emerald-500" : barCls)}
                style={{ width: `${pct}%` }}
              />
            </div>
            <span className="shrink-0 text-[11px] font-semibold tabular-nums text-muted-foreground">
              {quest.current}/{quest.target}
            </span>
          </div>
        </div>
      </div>

      <div className="flex shrink-0 items-center justify-between gap-3 pl-12 sm:justify-end sm:pl-0">
        <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/25 bg-amber-500/10 px-2.5 py-0.5 text-xs font-semibold tabular-nums text-amber-700 dark:text-amber-400">
          <Coins className="h-3 w-3" />+{quest.tokenReward}
        </span>
        <div className="flex min-w-[96px] justify-end">
          {quest.claimed ? (
            <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-600 dark:text-emerald-400">
              <CheckCircle2 className="h-3.5 w-3.5" /> Đã nhận
            </span>
          ) : canClaim ? (
            <Button
              size="sm"
              onClick={() => onClaim(quest.id)}
              disabled={claiming === quest.id}
              className="h-8 gap-1 px-3 text-xs"
            >
              {claiming === quest.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Gift className="h-3.5 w-3.5" />}
              Nhận ngay
            </Button>
          ) : (
            <span className="text-xs font-medium tabular-nums text-muted-foreground">{pct}%</span>
          )}
        </div>
      </div>
    </div>
  );
}

// ── Admin modals ──

const THEME_LIST = ["indigo", "emerald", "rose", "amber", "sky", "purple"];

function Field({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) {
  return (
    <div>
      <label className="mb-1 block text-xs font-medium text-muted-foreground">{label}</label>
      {children}
      {hint && <p className="mt-1 text-[10px] text-muted-foreground">{hint}</p>}
    </div>
  );
}

const inputCls = "w-full rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20";

function EventModal({ editing, onClose, onSaved }: { editing: GameEvent | null; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [name, setName] = useState(editing?.name || "");
  const [subtitle, setSubtitle] = useState(editing?.subtitle || "");
  const [icon, setIcon] = useState(editing?.icon || "");
  const [theme, setTheme] = useState(editing?.theme || "indigo");
  const [startsAt, setStartsAt] = useState(editing ? new Date(editing.startsAt).toISOString().slice(0, 16) : "");
  const [endsAt, setEndsAt] = useState(editing?.endsAt ? new Date(editing.endsAt).toISOString().slice(0, 16) : "");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) { toast.error({ title: "Nhập tên sự kiện" }); return; }
    setSubmitting(true);
    try {
      const payload: any = { name: name.trim(), subtitle: subtitle.trim() || null, icon, theme, startsAt: startsAt ? new Date(startsAt).toISOString() : new Date().toISOString(), endsAt: endsAt ? new Date(endsAt).toISOString() : null };
      if (editing) await api.put(`/quests/events/${editing.id}`, payload);
      else await api.post("/quests/events", payload);
      toast.success({ title: editing ? "Đã cập nhật sự kiện!" : "Đã tạo sự kiện!" });
      onClose(); onSaved();
    } catch (err: any) {
      toast.error({ title: err.response?.data?.error || "Lỗi lưu sự kiện" });
    } finally { setSubmitting(false); }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label={editing ? "Sửa sự kiện" : "Tạo sự kiện mới"} className="relative w-full max-w-md rounded-xl border border-border bg-card p-5 text-card-foreground shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-center justify-between gap-2">
          <h3 className="text-base font-semibold">{editing ? "Sửa sự kiện" : "Tạo sự kiện mới"}</h3>
          <Button type="button" variant="ghost" size="icon-sm" onClick={onClose} aria-label="Đóng"><X className="h-4 w-4" /></Button>
        </div>
        <form onSubmit={handleSave} className="space-y-3.5">
          <Field label="Tên sự kiện *"><input value={name} onChange={(e) => setName(e.target.value)} className={inputCls} placeholder="VD: Sự kiện Mùa Xuân" /></Field>
          <Field label="Mô tả ngắn"><input value={subtitle} onChange={(e) => setSubtitle(e.target.value)} className={inputCls} placeholder="VD: Thử thách đặc biệt của tháng" /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Icon"><input value={icon} onChange={(e) => setIcon(e.target.value)} className={inputCls} /></Field>
            <Field label="Màu chủ đạo">
              <div className="flex gap-1.5 pt-1">
                {THEME_LIST.map((t) => (
                  <button type="button" key={t} onClick={() => setTheme(t)} className={cn("h-7 w-7 rounded-full border-2 transition", theme === t ? "border-background ring-2 ring-primary" : "border-transparent")} style={{ background: { indigo: "#0066cc", emerald: "#10b981", rose: "#f43f5e", amber: "#f59e0b", sky: "#0ea5e9", purple: "#8b5cf6" }[t] }} />
                ))}
              </div>
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Bắt đầu"><input type="datetime-local" value={startsAt} onChange={(e) => setStartsAt(e.target.value)} className={inputCls} /></Field>
            <Field label="Kết thúc (để trống = mãi)"><input type="datetime-local" value={endsAt} onChange={(e) => setEndsAt(e.target.value)} className={inputCls} /></Field>
          </div>
          <div className="flex items-center justify-end gap-2 border-t border-border pt-3">
            <Button type="button" variant="outline" size="sm" onClick={onClose}>Hủy</Button>
            <Button type="submit" size="sm" disabled={submitting}>{submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : "Lưu"}</Button>
          </div>
        </form>
      </div>
    </div>
  );
}

const METRICS = [
  ["problems_solved", "Giải bài tập"], ["lessons_completed", "Hoàn thành bài học"],
  ["assignments_submitted", "Nộp bài tập"], ["quizzes_passed", "Đỗ quiz"],
  ["study_minutes", "Phút học tập trung"], ["first_pass_solved", "Đỗ bài ngay lần đầu"],
  ["daily_claim", "Nhận thưởng hàng ngày"], ["current_streak", "Chuỗi ngày hiện tại"],
  ["current_level", "Cấp độ hiện tại"], ["total_problems", "Tổng bài đã giải"],
];

function TaskModal({ event, editing, onClose, onSaved }: { event: GameEvent; editing: Quest | null; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [title, setTitle] = useState(editing?.title || "");
  const [description, setDescription] = useState(editing?.description || "");
  const [metric, setMetric] = useState(editing?.metric || "problems_solved");
  const [target, setTarget] = useState(editing?.target || 1);
  const [tokenReward, setTokenReward] = useState(editing?.tokenReward || 10);
  const [icon, setIcon] = useState(editing?.icon || "");
  const [type, setType] = useState(editing?.type || "achievement");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !metric) { toast.error({ title: "Điền tên và loại nhiệm vụ" }); return; }
    setSubmitting(true);
    try {
      const payload = { title: title.trim(), description: description.trim() || null, type, metric, target: Number(target) || 1, tokenReward: Number(tokenReward) || 0, icon, eventId: event.id };
      if (editing) await api.put(`/quests/${editing.id}`, payload);
      else await api.post("/quests", payload);
      toast.success({ title: editing ? "Đã cập nhật nhiệm vụ!" : "Đã thêm nhiệm vụ!" });
      onClose(); onSaved();
    } catch (err: any) {
      toast.error({ title: err.response?.data?.error || "Lỗi lưu nhiệm vụ" });
    } finally { setSubmitting(false); }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label={editing ? "Sửa nhiệm vụ" : "Thêm nhiệm vụ"} className="relative w-full max-w-md rounded-xl border border-border bg-card p-5 text-card-foreground shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="mb-1 flex items-center justify-between gap-2">
          <h3 className="text-base font-semibold">{editing ? "Sửa nhiệm vụ" : "Thêm nhiệm vụ"}</h3>
          <Button type="button" variant="ghost" size="icon-sm" onClick={onClose} aria-label="Đóng"><X className="h-4 w-4" /></Button>
        </div>
        <p className="mb-4 text-xs text-muted-foreground">Trong sự kiện: <strong className="font-medium text-foreground">{event.name}</strong></p>
        <form onSubmit={handleSave} className="space-y-3.5">
          <Field label="Tên nhiệm vụ *"><input value={title} onChange={(e) => setTitle(e.target.value)} className={inputCls} placeholder="VD: Chinh phục 5 bài khó" /></Field>
          <Field label="Yêu cầu (hướng dẫn cho học sinh)"><input value={description} onChange={(e) => setDescription(e.target.value)} className={inputCls} placeholder="VD: Yêu cầu: Đỗ 5 bài tập ngay lần chạy đầu" /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Loại chỉ tiêu">
              <select value={metric} onChange={(e) => setMetric(e.target.value)} className={inputCls}>
                {METRICS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </Field>
            <Field label="Chỉ tiêu"><input type="number" min={1} value={target} onChange={(e) => setTarget(Number(e.target.value))} className={inputCls} /></Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Phần thưởng (token)"><input type="number" min={0} value={tokenReward} onChange={(e) => setTokenReward(Number(e.target.value))} className={inputCls} /></Field>
            <Field label="Icon"><input value={icon} onChange={(e) => setIcon(e.target.value)} className={inputCls} /></Field>
          </div>
          <div className="flex items-center justify-end gap-2 border-t border-border pt-3">
            <Button type="button" variant="outline" size="sm" onClick={onClose}>Hủy</Button>
            <Button type="submit" size="sm" disabled={submitting}>{submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : "Lưu"}</Button>
          </div>
        </form>
      </div>
    </div>
  );
}