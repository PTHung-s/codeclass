import { useCallback, useEffect, useState } from "react";
import { Activity, Brain, Clock, Compass, RefreshCw, ShieldCheck, Users } from "lucide-react";
import api from "../../lib/api";
import { Button } from "../../components/ui/button";
import { Card } from "../../components/ui/card";
import { cn } from "../../lib/utils";

interface AnonymousCohortStats {
  totalBrains: number;
  contributors: number;
  totalUpdates: number;
  totalDecisions: number;
  avgReward: number;
  avgPacing: number;
  avgDaysTogether: number;
  totalAcTogether: number;
  archetypes: Record<string, number>;
  preferredZones: Record<"top" | "left" | "right" | "bottom", number>;
  signalCounts: Record<string, number>;
  hasPopulationPrior: boolean;
  computedAt: number;
}

const ZONE_META: ReadonlyArray<{ key: "top" | "left" | "right" | "bottom"; label: string }> = [
  { key: "top", label: "Cạnh trên" },
  { key: "left", label: "Cạnh trái" },
  { key: "right", label: "Cạnh phải" },
  { key: "bottom", label: "Cạnh dưới" },
];

const SIGNAL_LABELS: Record<string, string> = {
  poke: "Chọc / vuốt ve",
  double_click: "Bấm đúp nhảy",
  hover_long: "Di chuột ngắm",
  drag_gentle: "Kéo thả nhẹ",
  drag_shake: "Lắc mạnh",
  stayed_peacefully: "Ngồi yên hòa thuận",
  ignored_noisy: "Lờ lúc ồn",
  typed_over_noisy: "Đang gõ bị chen",
  return_home_quick: "Gọi về ngay",
  return_home_normal: "Gọi về bình thường",
  mode_to_calm: "Chuyển Trong khung",
  mode_to_active: "Chuyển Dạo web",
  ac_after_action: "AC sau khi cổ vũ",
  ai_spoken_kept: "Đọc lời AI",
  poke_nap: "Đánh thức lúc ngủ",
};

export default function MochiCohortPanel() {
  const [stats, setStats] = useState<AnonymousCohortStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (forceRefresh = false) => {
    try {
      setError(null);
      if (forceRefresh) setRefreshing(true);
      else setLoading(true);
      const res = await api.get<AnonymousCohortStats>("/mascot-ai/cohort-stats", {
        params: forceRefresh ? { refresh: "1" } : undefined,
      });
      setStats(res.data);
    } catch (err: any) {
      setError(err.response?.data?.error || "Không thể tải thống kê Mochi RL toàn lớp.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void load(false);
  }, [load]);

  if (loading && !stats) {
    return (
      <Card className="p-8 text-center text-sm text-muted-foreground">
        Đang tổng hợp thống kê ẩn danh của các bé Mochi...
      </Card>
    );
  }

  if (error && !stats) {
    return (
      <Card className="flex flex-col items-center justify-center gap-3 p-8 text-center">
        <p className="text-sm text-destructive">{error}</p>
        <Button size="sm" variant="outline" onClick={() => void load(true)}>
          Thử lại
        </Button>
      </Card>
    );
  }

  if (!stats) return null;

  const archetypeEntries = Object.entries(stats.archetypes ?? {}).sort((a, b) => b[1] - a[1]);
  const maxArchetype = Math.max(1, archetypeEntries[0]?.[1] ?? 1);
  const topSignals = Object.entries(stats.signalCounts ?? {})
    .filter(([, count]) => count > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6);
  const maxSignal = Math.max(1, topSignals[0]?.[1] ?? 1);
  const totalZoneVotes = ZONE_META.reduce((acc, z) => acc + (stats.preferredZones?.[z.key] ?? 0), 0);

  return (
    <div data-testid="mochi-cohort-panel" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-foreground">Tổng quan Mochi RL toàn lớp</h2>
          <p className="text-xs text-muted-foreground">
            Cập nhật lần cuối: {new Date(stats.computedAt).toLocaleString("vi-VN")}
          </p>
        </div>
        <Button
          size="sm"
          variant="outline"
          disabled={refreshing}
          onClick={() => void load(true)}
          className="h-8 gap-1.5 rounded-md px-2.5 text-xs"
        >
          <RefreshCw className={cn("h-3.5 w-3.5", refreshing && "animate-spin")} />
          Làm mới tổng hợp
        </Button>
      </div>

      {/* 4-cell KPI strip */}
      <Card className="p-0">
        <div className="grid grid-cols-2 sm:grid-cols-4">
          <div className="flex flex-col justify-center border-b border-r border-border px-4 py-3 sm:border-b-0">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
              <span className="grid h-5 w-5 place-items-center rounded-md bg-primary/10 text-primary">
                <Brain className="h-3.5 w-3.5" />
              </span>
              Bé Mochi đang học
            </span>
            <p className="mt-1 text-xl font-semibold tabular-nums tracking-tight text-foreground">
              {stats.totalBrains.toLocaleString("vi-VN")}
            </p>
            <p className="text-[11px] tabular-nums text-muted-foreground">
              {stats.totalUpdates.toLocaleString("vi-VN")} lượt học · TB {stats.avgDaysTogether.toFixed(1)} ngày
            </p>
          </div>

          <div className="flex flex-col justify-center border-b border-border px-4 py-3 sm:border-b-0 sm:border-r">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
              <span className="grid h-5 w-5 place-items-center rounded-md bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                <Activity className="h-3.5 w-3.5" />
              </span>
              Điểm thưởng TB
            </span>
            <p className="mt-1 text-xl font-semibold tabular-nums tracking-tight text-foreground">
              {stats.avgReward >= 0 ? "+" : ""}
              {stats.avgReward.toFixed(2)}
            </p>
            <p className="text-[11px] tabular-nums text-muted-foreground">
              {stats.totalDecisions.toLocaleString("vi-VN")} quyết định · {stats.totalAcTogether} AC chung
            </p>
          </div>

          <div className="flex flex-col justify-center border-r border-border px-4 py-3">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
              <span className="grid h-5 w-5 place-items-center rounded-md bg-amber-500/15 text-amber-600 dark:text-amber-400">
                <Clock className="h-3.5 w-3.5" />
              </span>
              Nhịp nghỉ TB
            </span>
            <p className="mt-1 text-xl font-semibold tabular-nums tracking-tight text-foreground">
              {stats.avgPacing.toFixed(2)}×
            </p>
            <p className="text-[11px] text-muted-foreground">0.70× năng động · 1.85× yên tĩnh</p>
          </div>

          <div className="flex flex-col justify-center px-4 py-3">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
              <span className="grid h-5 w-5 place-items-center rounded-md bg-violet-500/15 text-violet-600 dark:text-violet-400">
                <Users className="h-3.5 w-3.5" />
              </span>
              Học chéo toàn lớp
            </span>
            <p
              className={cn(
                "mt-1 text-lg font-semibold tracking-tight",
                stats.hasPopulationPrior
                  ? "text-emerald-600 dark:text-emerald-400"
                  : "text-foreground",
              )}
            >
              {stats.hasPopulationPrior ? `Đang bật (${stats.contributors})` : "Chờ đủ 3 bạn"}
            </p>
            <p className="text-[11px] tabular-nums text-muted-foreground">
              {stats.contributors} hồ sơ đủ điều kiện gộp prior
            </p>
          </div>
        </div>
      </Card>

      {/* 2-column distribution grid */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="space-y-3 p-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-foreground">Phân bố tính cách cả lớp</h3>
            <span className="text-xs tabular-nums text-muted-foreground">{archetypeEntries.length} nhóm</span>
          </div>
          {archetypeEntries.length === 0 ? (
            <p className="py-6 text-center text-xs text-muted-foreground">
              Chưa có bé Mochi nào đồng bộ dữ liệu tính cách.
            </p>
          ) : (
            <div className="space-y-2.5">
              {archetypeEntries.map(([title, count]) => {
                const pct = Math.round((count / maxArchetype) * 100);
                const share = stats.totalBrains > 0 ? Math.round((count / stats.totalBrains) * 100) : 0;
                return (
                  <div key={title} className="space-y-1">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="truncate font-medium text-foreground">{title}</span>
                      <span className="shrink-0 tabular-nums text-muted-foreground">
                        {count} bé ({share}%)
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                      <div
                        className="h-full rounded-full bg-primary transition-all duration-300"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Card>

        <Card className="space-y-4 p-4">
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="inline-flex items-center gap-1.5 text-sm font-semibold text-foreground">
                <Compass className="h-4 w-4 text-primary" />
                Góc đậu ưa thích & Tín hiệu gần đây
              </h3>
              <span className="text-xs tabular-nums text-muted-foreground">{totalZoneVotes} lượt</span>
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {ZONE_META.map((z) => {
                const count = stats.preferredZones?.[z.key] ?? 0;
                const share = totalZoneVotes > 0 ? Math.round((count / totalZoneVotes) * 100) : 0;
                return (
                  <div key={z.key} className="rounded-lg border border-border/80 bg-muted/40 px-2.5 py-2 text-center">
                    <div className="text-[11px] font-medium text-muted-foreground">{z.label}</div>
                    <div className="mt-0.5 text-base font-semibold tabular-nums text-foreground">{count}</div>
                    <div className="text-[10px] tabular-nums text-muted-foreground">{share}%</div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="space-y-2 border-t border-border/70 pt-3">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Tín hiệu phản hồi nhiều nhất
            </h4>
            {topSignals.length === 0 ? (
              <p className="py-3 text-center text-xs text-muted-foreground">Chưa có tín hiệu tương tác nào.</p>
            ) : (
              <div className="space-y-1.5">
                {topSignals.map(([sig, count]) => (
                  <div key={sig} className="flex items-center gap-2.5 text-xs">
                    <span className="w-36 shrink-0 truncate text-muted-foreground">
                      {SIGNAL_LABELS[sig] ?? sig}
                    </span>
                    <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
                      <div
                        className="h-full rounded-full bg-emerald-500/80 transition-all duration-300"
                        style={{ width: `${Math.round((count / maxSignal) * 100)}%` }}
                      />
                    </div>
                    <span className="w-10 shrink-0 text-right font-semibold tabular-nums text-foreground">
                      {count}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </Card>
      </div>

      <div className="flex items-center gap-2 rounded-lg border border-border/80 bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
        <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
        <span>Hoàn toàn ẩn danh — không lưu mã nguồn, nội dung hay danh tính học viên.</span>
      </div>
    </div>
  );
}
