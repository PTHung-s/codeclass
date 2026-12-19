import { useMemo, useState } from "react";
import { Check, Copy, Grid2x2, Moon, Search, Sun, X } from "lucide-react";
import {
  SKY_BACKDROPS,
  SPRITE_CATEGORIES,
  SPRITE_LIST,
  type SpriteCategory,
  type SpriteMotion,
} from "../../lib/beanstalk/assets";
import { Input } from "../../components/ui/input";
import { CompactSelect } from "../../components/ui/compact-select";
import { cn } from "../../lib/utils";

type PreviewBg = "checker" | "day" | "night";

const MOTION_OPTIONS: Array<{ value: SpriteMotion; label: string }> = [
  { value: "none", label: "Chuyển động: Tĩnh" },
  { value: "sway", label: "Đung đưa (sway)" },
  { value: "swing", label: "Lắc đèn (swing)" },
  { value: "float", label: "Bay lơ lửng (float)" },
  { value: "pulse", label: "Nhấp nháy (pulse)" },
  { value: "flutter", label: "Cánh bướm (flutter)" },
  { value: "drift", label: "Trôi nhẹ (drift)" },
];

const MOTION_CLS: Record<SpriteMotion, string> = {
  none: "",
  sway: "bean-motion-sway",
  swing: "bean-motion-swing",
  float: "bean-motion-float",
  pulse: "bean-motion-pulse",
  drift: "bean-motion-drift",
  "drift-slow": "bean-motion-drift-slow",
  flutter: "bean-motion-flutter",
};

function formatKb(bytes: number): string {
  return `${(bytes / 1024).toFixed(1)} KB`;
}

export function SpriteGalleryTab() {
  const [category, setCategory] = useState<"all" | SpriteCategory>("all");
  const [query, setQuery] = useState("");
  const [bg, setBg] = useState<PreviewBg>("checker");
  const [motion, setMotion] = useState<SpriteMotion>("none");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const totalKb = useMemo(() => formatKb(SPRITE_LIST.reduce((acc, s) => acc + s.bytes, 0)), []);

  const counts = useMemo(() => {
    const map: Record<string, number> = { all: SPRITE_LIST.length };
    for (const s of SPRITE_LIST) map[s.category] = (map[s.category] ?? 0) + 1;
    return map;
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase().normalize("NFC");
    return SPRITE_LIST.filter((s) => {
      if (category !== "all" && s.category !== category) return false;
      if (!q) return true;
      return `${s.id} ${s.label} ${s.category}`.toLowerCase().normalize("NFC").includes(q);
    });
  }, [category, query]);

  async function copyText(key: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
    }
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey((cur) => (cur === key ? null : cur)), 1600);
  }

  const stageBgClass =
    bg === "checker"
      ? "bean-force-day bean-checker-bg"
      : bg === "day"
        ? "bean-force-day bg-gradient-to-b from-sky-300 via-sky-200 to-emerald-100"
        : "bean-force-night bg-gradient-to-b from-slate-950 via-indigo-950 to-slate-900";

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-muted/25 px-3.5 py-2.5 text-xs text-muted-foreground">
        <div>
          <strong className="text-foreground">Bộ đồ họa rời 2D ({SPRITE_LIST.length} phần tử · {totalKb})</strong>{" "}
          + 2 phông trời Ngày/Đêm tách riêng trong <code className="rounded bg-muted px-1 py-0.5 text-[11px]">/beanstalk/sprites/</code>.
          Chỉnh bố cục cảnh tại <code className="rounded bg-muted px-1 py-0.5 text-[11px]">lib/beanstalk/sceneConfig.ts</code>.
        </div>
      </div>

      {/* Controls row */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Lọc nhóm phần tử">
          {SPRITE_CATEGORIES.map((c) => (
            <button
              key={c.id}
              type="button"
              aria-pressed={category === c.id}
              onClick={() => setCategory(c.id)}
              className={cn(
                "h-7 rounded-md border px-2.5 text-xs font-medium transition-colors",
                category === c.id
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-card text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
            >
              {c.label} ({counts[c.id] ?? 0})
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <div className="inline-flex h-8 items-center rounded-md border border-border bg-card p-0.5" role="group" aria-label="Nền xem thử">
            {(
              [
                { id: "checker", label: "Caro", Icon: Grid2x2 },
                { id: "day", label: "Ngày", Icon: Sun },
                { id: "night", label: "Đêm", Icon: Moon },
              ] as const
            ).map(({ id, label, Icon }) => (
              <button
                key={id}
                type="button"
                aria-pressed={bg === id}
                onClick={() => setBg(id)}
                className={cn(
                  "inline-flex h-full items-center gap-1 rounded px-2 text-[11px] font-medium transition-colors",
                  bg === id ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground",
                )}
              >
                <Icon className="size-3" aria-hidden="true" />
                {label}
              </button>
            ))}
          </div>

          <CompactSelect
            ariaLabel="Chọn kiểu chuyển động xem thử"
            value={motion}
            onChange={(v) => setMotion(v as SpriteMotion)}
            options={MOTION_OPTIONS}
            active={motion !== "none"}
            align="right"
          />

          <div className="relative w-48">
            <Search className="pointer-events-none absolute left-2 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <Input
              aria-label="Tìm sprite theo tên hoặc mã"
              placeholder="Tìm tên hoặc ID..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="h-8 rounded-md pl-7 pr-7 text-xs md:text-xs"
            />
            {query && (
              <button
                type="button"
                aria-label="Xóa tìm kiếm sprite"
                onClick={() => setQuery("")}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <X className="size-3" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Sky Backdrops strip (only when showing all and no search filter) */}
      {category === "all" && !query.trim() && (
        <div className="grid gap-2.5 sm:grid-cols-2">
          {(
            [
              { key: "sky-day", label: "Phông trời ban ngày (trống)", src: SKY_BACKDROPS.day },
              { key: "sky-night", label: "Phông trời ban đêm đồng khớp (trống)", src: SKY_BACKDROPS.night },
            ] as const
          ).map((sky) => (
            <div key={sky.key} className="flex items-center gap-3 overflow-hidden rounded-xl border border-border bg-card p-2">
              <img
                src={sky.src}
                alt={sky.label}
                className="h-20 w-12 shrink-0 rounded-lg border border-border object-cover"
              />
              <div className="min-w-0 flex-1">
                <div className="truncate text-xs font-semibold text-foreground">{sky.label}</div>
                <div className="truncate font-mono text-[10px] text-muted-foreground">{sky.src}</div>
                <div className="text-[10px] tabular-nums text-muted-foreground">
                  {SKY_BACKDROPS.width}×{SKY_BACKDROPS.height} (9:16) · WebP
                </div>
              </div>
              <button
                type="button"
                onClick={() => void copyText(sky.key, sky.src)}
                className="inline-flex h-7 shrink-0 items-center gap-1 rounded-md border border-border px-2 text-[11px] font-medium text-foreground hover:bg-muted"
              >
                {copiedKey === sky.key ? <Check className="size-3 text-emerald-500" /> : <Copy className="size-3" />}
                {copiedKey === sky.key ? "Đã chép" : "Copy URL"}
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Sprite cards grid */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
        {filtered.map((s) => {
          const jsxSnippet =
            motion === "none"
              ? `<BeanstalkSprite id="${s.id}" x={50} y={50} widthPct={20} />`
              : `<BeanstalkSprite id="${s.id}" x={50} y={50} widthPct={20} motion="${motion}" />`;
          const isCopied = copiedKey === `jsx:${s.id}`;
          const isIdCopied = copiedKey === `id:${s.id}`;
          return (
            <div key={s.id} className="flex flex-col overflow-hidden rounded-xl border border-border bg-card">
              <div className={cn("relative flex h-32 items-center justify-center overflow-hidden p-3", stageBgClass)}>
                <img
                  src={s.src}
                  alt={s.label}
                  width={s.width}
                  height={s.height}
                  loading="lazy"
                  decoding="async"
                  className={cn(
                    "max-h-full max-w-full object-contain",
                    s.nightTone !== "none" && `bean-tone-${s.nightTone}`,
                    MOTION_CLS[motion],
                  )}
                />
              </div>
              <div className="flex flex-1 flex-col justify-between gap-1.5 p-2">
                <div className="min-w-0">
                  <div className="truncate text-xs font-semibold text-foreground" title={s.label}>
                    {s.label}
                  </div>
                  <div className="mt-0.5 flex items-center justify-between gap-1 text-[10px] text-muted-foreground">
                    <button
                      type="button"
                      onClick={() => void copyText(`id:${s.id}`, s.id)}
                      className="truncate font-mono hover:text-primary"
                      title={`Bấm để sao chép ID: ${s.id}`}
                    >
                      {isIdCopied ? "Đã chép ID!" : s.id}
                    </button>
                    <span className="shrink-0 tabular-nums">{s.width}×{s.height}</span>
                  </div>
                </div>
                <div className="flex items-center justify-between gap-1 pt-0.5">
                  <span className="text-[10px] tabular-nums text-muted-foreground">{formatKb(s.bytes)}</span>
                  <button
                    type="button"
                    onClick={() => void copyText(`jsx:${s.id}`, jsxSnippet)}
                    className="inline-flex h-6 items-center gap-1 rounded border border-border bg-muted/40 px-1.5 text-[10px] font-medium text-foreground hover:bg-muted"
                  >
                    {isCopied ? <Check className="size-2.5 text-emerald-500" /> : <Copy className="size-2.5" />}
                    {isCopied ? "Đã chép" : "Copy JSX"}
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {filtered.length === 0 && (
        <p className="rounded-xl border border-border bg-card py-8 text-center text-sm text-muted-foreground">
          Không tìm thấy phần tử đồ họa phù hợp.
        </p>
      )}
    </div>
  );
}
