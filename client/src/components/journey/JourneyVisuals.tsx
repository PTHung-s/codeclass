import { useEffect, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { PILLAR_LABELS, type JourneyPillars } from "../../lib/journeyApi";
import { cn } from "../../lib/utils";

/* ─── Animated Counter ─── */
export function AnimatedCounter({
  value,
  decimals = 0,
  suffix = "",
  prefix = "",
  durationMs = 850,
  className,
}: {
  value: number;
  decimals?: number;
  suffix?: string;
  prefix?: string;
  durationMs?: number;
  className?: string;
}) {
  const reduceMotion = useReducedMotion();
  const [display, setDisplay] = useState(reduceMotion ? value : 0);

  useEffect(() => {
    if (reduceMotion) {
      setDisplay(value);
      return;
    }
    const target = Number.isFinite(value) ? value : 0;
    const start = performance.now();
    let rafId = 0;

    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / durationMs);
      const eased = 1 - Math.pow(1 - t, 3);
      setDisplay(target * eased);
      if (t < 1) rafId = window.requestAnimationFrame(tick);
      else setDisplay(target);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [value, durationMs, reduceMotion]);

  const formatted =
    decimals > 0
      ? display.toLocaleString("vi-VN", { minimumFractionDigits: decimals, maximumFractionDigits: decimals })
      : Math.round(display).toLocaleString("vi-VN");

  return (
    <span className={cn("tabular-nums", className)}>
      {prefix}
      {formatted}
      {suffix}
    </span>
  );
}

/* ─── 6-Pillar Radar SVG (supports 1..3 series + dashed benchmark) ─── */
export interface RadarSeries {
  id: string;
  label: string;
  color: string;
  fill: string;
  pillars: JourneyPillars;
}

export function SixPillarRadarSvg({
  series,
  benchmark,
  darkSurface = false,
  size = 290,
}: {
  series: RadarSeries[];
  benchmark?: { label: string; pillars: JourneyPillars };
  darkSurface?: boolean;
  size?: number;
}) {
  const reduceMotion = useReducedMotion();
  const pad = 54;
  const vb = size + pad * 2;
  const cx = vb / 2;
  const cy = vb / 2;
  const radius = size / 2 - 6;
  const count = PILLAR_LABELS.length;

  const pointAt = (index: number, pct: number): [number, number] => {
    const angle = (Math.PI * 2 * index) / count - Math.PI / 2;
    const r = (Math.max(0, Math.min(100, pct)) / 100) * radius;
    return [cx + Math.cos(angle) * r, cy + Math.sin(angle) * r];
  };

  const polygonPoints = (pillars: JourneyPillars) =>
    PILLAR_LABELS.map((p, idx) => pointAt(idx, pillars[p.key]).map((v) => v.toFixed(1)).join(",")).join(" ");

  const ringLevels = [25, 50, 75, 100];
  const gridColor = darkSurface ? "rgba(255,255,255,0.16)" : "hsl(var(--border))";
  const labelColor = darkSurface ? "rgba(241,245,249,0.92)" : "hsl(var(--foreground))";
  const mutedColor = darkSurface ? "rgba(203,213,225,0.7)" : "hsl(var(--muted-foreground))";

  return (
    <div className="flex flex-col items-center">
      <svg
        viewBox={`0 0 ${vb} ${vb}`}
        className="w-full max-w-[360px] select-none overflow-visible"
        role="img"
        aria-label="Biểu đồ radar 6 trụ cột"
      >
        {/* Concentric rings */}
        {ringLevels.map((lvl) => (
          <polygon
            key={lvl}
            points={PILLAR_LABELS.map((_, idx) => pointAt(idx, lvl).map((v) => v.toFixed(1)).join(",")).join(" ")}
            fill="none"
            stroke={gridColor}
            strokeWidth={lvl === 100 ? 1.25 : 0.8}
            strokeDasharray={lvl === 100 ? undefined : "3 3"}
          />
        ))}

        {/* Axis spokes */}
        {PILLAR_LABELS.map((p, idx) => {
          const [x, y] = pointAt(idx, 100);
          return <line key={p.key} x1={cx} y1={cy} x2={x} y2={y} stroke={gridColor} strokeWidth={0.8} />;
        })}

        {/* Benchmark dashed overlay */}
        {benchmark && (
          <polygon
            points={polygonPoints(benchmark.pillars)}
            fill={darkSurface ? "rgba(255,255,255,0.06)" : "rgba(100,116,139,0.08)"}
            stroke={darkSurface ? "rgba(226,232,240,0.65)" : "#64748b"}
            strokeWidth={1.6}
            strokeDasharray="5 4"
          />
        )}

        {/* Active series polygons */}
        {series.map((s, sIdx) => (
          <motion.g
            key={s.id}
            initial={reduceMotion ? undefined : { opacity: 0, scale: 0.85 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.45, delay: sIdx * 0.08, ease: [0.22, 1, 0.36, 1] }}
            style={{ transformOrigin: `${cx}px ${cy}px` }}
          >
            <polygon points={polygonPoints(s.pillars)} fill={s.fill} stroke={s.color} strokeWidth={2.2} strokeLinejoin="round" />
            {PILLAR_LABELS.map((p, idx) => {
              const [px, py] = pointAt(idx, s.pillars[p.key]);
              return <circle key={p.key} cx={px} cy={py} r={3.6} fill={s.color} stroke={darkSurface ? "#0f172a" : "#ffffff"} strokeWidth={1.4} />;
            })}
          </motion.g>
        ))}

        {/* Labels */}
        {PILLAR_LABELS.map((p, idx) => {
          const [lx, ly] = pointAt(idx, 118);
          const anchor = lx < cx - 12 ? "end" : lx > cx + 12 ? "start" : "middle";
          const valText =
            series.length === 1 ? `${series[0].pillars[p.key]}%` : undefined;
          return (
            <g key={p.key}>
              <text
                x={lx}
                y={ly - (valText ? 3 : -4)}
                textAnchor={anchor}
                fill={labelColor}
                fontSize={12.5}
                fontWeight={650}
              >
                {p.label}
              </text>
              {valText && (
                <text x={lx} y={ly + 12} textAnchor={anchor} fill={mutedColor} fontSize={11} fontWeight={600}>
                  {valText}
                </text>
              )}
            </g>
          );
        })}
      </svg>

      {/* Legend */}
      {(series.length > 1 || benchmark) && (
        <div className="mt-2 flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 text-xs">
          {series.map((s) => (
            <span key={s.id} className={cn("inline-flex items-center gap-1.5 font-medium", darkSurface ? "text-slate-100" : "text-foreground")}>
              <span className="size-2.5 rounded-full" style={{ backgroundColor: s.color }} />
              {s.label}
            </span>
          ))}
          {benchmark && (
            <span className={cn("inline-flex items-center gap-1.5", darkSurface ? "text-slate-300" : "text-muted-foreground")}>
              <span className="h-0 w-4 border-t-2 border-dashed border-slate-500" />
              {benchmark.label}
            </span>
          )}
        </div>
      )}
    </div>
  );
}

/* ─── Segmented Ratio Bar ─── */
export interface RatioSegment {
  key: string;
  label: string;
  value: number;
  color: string;
  hint?: string;
}

export function SegmentedRatioBar({
  segments,
  darkSurface = false,
  heightClass = "h-3.5",
  emptyLabel = "Chưa có dữ liệu trong giai đoạn này",
}: {
  segments: RatioSegment[];
  darkSurface?: boolean;
  heightClass?: string;
  emptyLabel?: string;
}) {
  const reduceMotion = useReducedMotion();
  const total = segments.reduce((acc, s) => acc + Math.max(0, s.value), 0);

  if (total <= 0) {
    return (
      <div className={cn("rounded-lg border border-dashed px-3 py-2.5 text-center text-xs", darkSurface ? "border-white/20 text-slate-300" : "border-border text-muted-foreground")}>
        {emptyLabel}
      </div>
    );
  }

  return (
    <div className="space-y-2.5">
      <div
        className={cn(
          "flex w-full overflow-hidden rounded-full",
          heightClass,
          darkSurface ? "bg-white/10" : "bg-muted",
        )}
      >
        {segments.map((seg, idx) => {
          const pct = (Math.max(0, seg.value) / total) * 100;
          if (pct <= 0) return null;
          return (
            <motion.div
              key={seg.key}
              title={`${seg.label}: ${seg.value.toLocaleString("vi-VN")} (${Math.round(pct)}%)`}
              initial={reduceMotion ? undefined : { width: 0 }}
              animate={{ width: `${pct}%` }}
              transition={{ duration: 0.55, delay: idx * 0.06, ease: [0.22, 1, 0.36, 1] }}
              style={{ backgroundColor: seg.color }}
              className="h-full first:rounded-l-full last:rounded-r-full"
            />
          );
        })}
      </div>

      <div className="flex flex-wrap gap-x-3.5 gap-y-1.5 text-xs">
        {segments.map((seg) => {
          const pct = Math.round((Math.max(0, seg.value) / total) * 100);
          return (
            <div key={seg.key} className="inline-flex items-center gap-1.5" title={seg.hint}>
              <span className="size-2.5 shrink-0 rounded-sm" style={{ backgroundColor: seg.color }} />
              <span className={cn(darkSurface ? "text-slate-200" : "text-foreground/90")}>{seg.label}</span>
              <span className={cn("font-semibold tabular-nums", darkSurface ? "text-white" : "text-foreground")}>
                {seg.value.toLocaleString("vi-VN")}
              </span>
              <span className={cn("tabular-nums", darkSurface ? "text-slate-300" : "text-muted-foreground")}>
                ({pct}%)
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ─── 24h Coding Rhythm Bar Chart ─── */
export function CodingRhythmChart({
  byHour,
  peakHour,
  darkSurface = false,
}: {
  byHour: number[];
  peakHour: number | null;
  darkSurface?: boolean;
}) {
  const max = Math.max(1, ...byHour);
  const hasData = byHour.some((v) => v > 0);
  const reduceMotion = useReducedMotion();

  if (!hasData) {
    return (
      <div className={cn("rounded-xl border border-dashed px-4 py-8 text-center text-xs", darkSurface ? "border-white/20 text-slate-300" : "border-border text-muted-foreground")}>
        Chưa có dữ liệu nộp bài theo khung giờ.
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <div className="flex h-28 items-end gap-[3px] sm:gap-1">
        {byHour.map((count, hour) => {
          const pct = Math.max(count > 0 ? 10 : 3, (count / max) * 100);
          const isPeak = peakHour === hour && count > 0;
          const isNight = hour >= 22 || hour <= 4;
          const barColor = isPeak
            ? "#f59e0b"
            : isNight
              ? darkSurface
                ? "#818cf8"
                : "#6366f1"
              : darkSurface
                ? "#34d399"
                : "#10b981";
          return (
            <div key={hour} className="group relative flex h-full flex-1 flex-col items-center justify-end" title={`${String(hour).padStart(2, "0")}:00 — ${count} lần nộp`}>
              <motion.div
                initial={reduceMotion ? undefined : { height: 0 }}
                animate={{ height: `${pct}%` }}
                transition={{ duration: 0.45, delay: hour * 0.015, ease: [0.22, 1, 0.36, 1] }}
                style={{
                  backgroundColor: count > 0 ? barColor : darkSurface ? "rgba(255,255,255,0.1)" : "hsl(var(--muted))",
                }}
                className="w-full rounded-t-sm transition-opacity group-hover:opacity-80"
              />
            </div>
          );
        })}
      </div>
      <div className={cn("flex justify-between text-[10px] tabular-nums", darkSurface ? "text-slate-300" : "text-muted-foreground")}>
        <span>00h</span>
        <span>06h</span>
        <span>12h</span>
        <span>18h</span>
        <span>23h</span>
      </div>
      <div className={cn("flex flex-wrap gap-3 text-[11px]", darkSurface ? "text-slate-300" : "text-muted-foreground")}>
        <span className="inline-flex items-center gap-1"><span className="size-2 rounded-sm bg-emerald-500" /> Ban ngày/tối</span>
        <span className="inline-flex items-center gap-1"><span className="size-2 rounded-sm bg-indigo-500" /> Đêm khuya (22h–4h)</span>
        <span className="inline-flex items-center gap-1"><span className="size-2 rounded-sm bg-amber-500" /> Khung giờ sung sức nhất</span>
      </div>
    </div>
  );
}

/* ─── Monthly Growth Chart (SVG bar + line) ─── */
export function MonthlyGrowthChart({
  data,
  primaryKey = "submissions",
  primaryLabel = "Lần nộp",
  secondaryKey = "acCount",
  secondaryLabel = "Bài AC",
  darkSurface = false,
}: {
  data: Array<Record<string, any> & { label: string }>;
  primaryKey?: string;
  primaryLabel?: string;
  secondaryKey?: string;
  secondaryLabel?: string;
  darkSurface?: boolean;
}) {
  const maxVal = Math.max(
    1,
    ...data.map((d) => Math.max(Number(d[primaryKey] || 0), Number(d[secondaryKey] || 0))),
  );
  const w = 520;
  const h = 180;
  const padL = 34;
  const padR = 14;
  const padT = 16;
  const padB = 30;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;
  const slotW = plotW / Math.max(1, data.length);
  const barW = Math.min(34, slotW * 0.42);

  const linePts = data
    .map((d, i) => {
      const x = padL + i * slotW + slotW / 2;
      const val = Number(d[secondaryKey] || 0);
      const y = padT + plotH - (val / maxVal) * plotH;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");

  const gridStroke = darkSurface ? "rgba(255,255,255,0.12)" : "hsl(var(--border))";
  const textFill = darkSurface ? "rgba(226,232,240,0.85)" : "hsl(var(--muted-foreground))";

  return (
    <div className="space-y-2">
      <svg viewBox={`0 0 ${w} ${h}`} className="w-full overflow-visible" role="img" aria-label="Biểu đồ xu hướng theo tháng">
        {[0, 0.5, 1].map((t) => {
          const y = padT + plotH * (1 - t);
          return (
            <g key={t}>
              <line x1={padL} y1={y} x2={w - padR} y2={y} stroke={gridStroke} strokeDasharray={t === 0 ? undefined : "3 3"} />
              <text x={padL - 6} y={y + 4} textAnchor="end" fontSize={10} fill={textFill}>
                {Math.round(maxVal * t)}
              </text>
            </g>
          );
        })}

        {data.map((d, i) => {
          const cx = padL + i * slotW + slotW / 2;
          const pVal = Number(d[primaryKey] || 0);
          const sVal = Number(d[secondaryKey] || 0);
          const bh = (pVal / maxVal) * plotH;
          const by = padT + plotH - bh;
          return (
            <g key={d.label + i}>
              <rect
                x={cx - barW / 2}
                y={by}
                width={barW}
                height={Math.max(2, bh)}
                rx={4}
                fill={darkSurface ? "rgba(56,189,248,0.45)" : "rgba(14,165,233,0.32)"}
                stroke={darkSurface ? "#38bdf8" : "#0284c7"}
                strokeWidth={1}
              >
                <title>{`${d.label}: ${primaryLabel} ${pVal}, ${secondaryLabel} ${sVal}`}</title>
              </rect>
              <text x={cx} y={h - 10} textAnchor="middle" fontSize={11} fontWeight={600} fill={textFill}>
                {d.label}
              </text>
            </g>
          );
        })}

        {data.length > 1 && (
          <polyline
            points={linePts}
            fill="none"
            stroke="#10b981"
            strokeWidth={2.5}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}

        {data.map((d, i) => {
          const cx = padL + i * slotW + slotW / 2;
          const sVal = Number(d[secondaryKey] || 0);
          const cy = padT + plotH - (sVal / maxVal) * plotH;
          return (
            <circle key={"pt-" + i} cx={cx} cy={cy} r={4} fill="#10b981" stroke={darkSurface ? "#0f172a" : "#ffffff"} strokeWidth={1.6}>
              <title>{`${d.label} — ${secondaryLabel}: ${sVal}`}</title>
            </circle>
          );
        })}
      </svg>

      <div className={cn("flex flex-wrap items-center gap-4 text-[11px]", darkSurface ? "text-slate-300" : "text-muted-foreground")}>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-3 rounded-sm border border-sky-600 bg-sky-500/40" /> {primaryLabel}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2.5 rounded-full bg-emerald-500" /> {secondaryLabel}
        </span>
      </div>
    </div>
  );
}
