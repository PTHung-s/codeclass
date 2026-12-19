/**
 * Floating Storybook Timber & Parchment modals for the Free Island:
 * - `UpgradeModal`: purchase Plot, Energy, Seed, Bot Speed tiers & 6 real-sprite decor props with Xu Mùa Màng.
 * - `StationPreviewModal`: kept exported for compatibility (unused in active flow).
 * - `QuestPickerModal`: quick 6-stage adventure picker opened from the Bảng Nhiệm Vụ signpost.
 */

import { useState } from "react";
import {
  BatteryCharging,
  Check,
  Coins,
  Cpu,
  Gauge,
  Grid3x3,
  Loader2,
  Lock,
  Sprout,
  Star,
  Store,
  Trophy,
  Users,
} from "lucide-react";
import { cn } from "../../lib/utils";
import { DECOR_SPRITE_MAP, StorybookCoinBadge, StorybookModal } from "./StorybookModal";
import type { GridThemePack } from "./themePacks";
import type { DecorId, IslandData, StageItem } from "./types";

export function UpgradeModal({
  island,
  pendingKey,
  error,
  onBuy,
  onOpenMachines,
  onClose,
}: {
  island: IslandData;
  pendingKey: string | null;
  error: string | null;
  onBuy: (payload: { kind: "plot" | "energy" | "seed" | "botSpeed" | "decor"; decorId?: DecorId }) => void;
  onOpenMachines?: () => void;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<"farm" | "decor">("farm");
  const ownedDecor = new Set(island.unlockedDecor);

  const statCards = [
    {
      kind: "plot" as const,
      title: "Mở rộng đất",
      desc: "Thêm ô trồng để Bot gặt nhiều Xu hơn (cần code vòng lặp 2D!)",
      icon: Grid3x3,
      accent: "text-amber-700 dark:text-amber-300",
      level: island.levels.plot,
      tiers: island.catalog.plot,
      currentLabel: `${island.stats.plotSize}×${island.stats.plotSize}`,
    },
    {
      kind: "energy" as const,
      title: "Bình năng lượng",
      desc: "Tăng số bước & thao tác tối đa của Bot mỗi ca làm việc",
      icon: BatteryCharging,
      accent: "text-sky-700 dark:text-sky-300",
      level: island.levels.energy,
      tiers: island.catalog.energy,
      currentLabel: `${island.stats.maxEnergy} sức`,
    },
    {
      kind: "seed" as const,
      title: "Hạt giống quý",
      desc: "Mở cây giá trị cao (đủ 5 loại sẽ kích hoạt thưởng +60 Xu!)",
      icon: Sprout,
      accent: "text-emerald-700 dark:text-emerald-300",
      level: island.levels.seed,
      tiers: island.catalog.seed,
      currentLabel: `${island.stats.unlockedVariants.length}/5 loại`,
    },
    {
      kind: "botSpeed" as const,
      title: "Động cơ Bot",
      desc: "Bot chạy nhanh hơn trên đảo và tăng hệ số thưởng Xu/ca",
      icon: Gauge,
      accent: "text-violet-700 dark:text-violet-300",
      level: island.levels.botSpeed,
      tiers: island.catalog.botSpeed,
      currentLabel: `${island.stats.speedMult}× (${Math.round(island.stats.yieldMult * 100)}% Xu)`,
    },
  ];

  return (
    <StorybookModal
      awning="barn"
      spriteSrc="/projects/sunlit-harvest/world/upgrade-barn.webp"
      title="Xưởng Nâng Cấp Đảo"
      subtitle="Dùng Xu Mùa Màng kiếm từ Bot để mở rộng & trang trí"
      closeLabel="Đóng xưởng nâng cấp"
      maxWidthClass="max-w-xl"
      modalProps={{ "data-upgrade-modal": true }}
      headerRight={<StorybookCoinBadge coins={island.coins} />}
      onClose={onClose}
    >
      {/* Tabs */}
      <div className="flex gap-1.5 border-b-2 border-[var(--sb-border)] bg-[var(--sb-well)] px-4 py-2.5 sm:px-5">
        <button
          type="button"
          onClick={() => setTab("farm")}
          className={cn(
            "rounded-xl border-2 px-3.5 py-1.5 text-xs font-black transition-all",
            tab === "farm"
              ? "border-[#3a2110] bg-gradient-to-b from-[#ffd466] to-[#f1a825] text-[#3a2110] shadow-[0_2px_0_#8a4b0b]"
              : "border-[var(--sb-border)] bg-[var(--sb-card)] text-[var(--sb-muted)] hover:text-[var(--sb-ink)]",
          )}
        >
          Nâng cấp Bot & Đất
        </button>
        <button
          type="button"
          data-upgrade-tab-decor
          onClick={() => setTab("decor")}
          className={cn(
            "rounded-xl border-2 px-3.5 py-1.5 text-xs font-black transition-all",
            tab === "decor"
              ? "border-[#3a2110] bg-gradient-to-b from-[#ffd466] to-[#f1a825] text-[#3a2110] shadow-[0_2px_0_#8a4b0b]"
              : "border-[var(--sb-border)] bg-[var(--sb-card)] text-[var(--sb-muted)] hover:text-[var(--sb-ink)]",
          )}
        >
          Trang trí ({island.unlockedDecor.length}/{island.catalog.decor.length})
        </button>
      </div>

      {error && (
        <div className="mx-5 mt-3 rounded-xl border-2 border-rose-700/40 bg-rose-100 px-3 py-2 text-xs font-bold text-rose-900 dark:bg-rose-950/70 dark:text-rose-200">
          {error}
        </div>
      )}

      {/* Body */}
      <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-5">
        {tab === "farm" ? (
          <div className="space-y-3">
            {onOpenMachines && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 border-[#3a2110] bg-gradient-to-r from-[#5e3819] via-[#6e431f] to-[#4a2b13] p-3.5 text-[#fff6e2] shadow-[0_3px_0_#3a2110,inset_0_1px_0_rgba(255,228,178,0.28)]">
                <div className="flex min-w-0 items-center gap-3">
                  <div className="grid size-11 shrink-0 place-items-center overflow-hidden rounded-xl border-2 border-[#3a2110] bg-[#fff4da] p-1">
                    <img src="/projects/sunlit-harvest/world/bot-station.webp" alt="" draggable={false} className="size-full object-contain" />
                  </div>
                  <div className="min-w-0">
                    <div className="truncate text-xs font-black text-[#ffe6a3]">Xưởng Máy Module — Nâng cấp bằng Code</div>
                    <p className="text-[10.5px] font-medium text-[#edd4aa]">
                      Viết hàm Python/C++ cho 5 máy tự động &amp; Xay chế biến nông sản
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  data-open-machines-from-upgrade
                  onClick={onOpenMachines}
                  className="sb-btn sb-btn-sky h-8 shrink-0 px-3 text-[11px]"
                >
                  <Cpu className="size-3.5" aria-hidden="true" />
                  Mở Xưởng Máy
                </button>
              </div>
            )}

            <div className="grid gap-3 sm:grid-cols-2">
              {statCards.map((card) => {
                const Icon = card.icon;
                const next = card.tiers.find((t) => t.level === card.level + 1);
                const canAfford = Boolean(next && island.coins >= next.cost);
                const busy = pendingKey === card.kind;
                return (
                  <div key={card.kind} className="sb-card flex flex-col justify-between gap-3 rounded-2xl p-3.5">
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-sm font-black text-[var(--sb-ink)]">
                          <Icon className={cn("size-4", card.accent)} aria-hidden="true" />
                          {card.title}
                        </span>
                        <span className="rounded-md bg-[#3a2110] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#ffe9a8]">
                          Lv {card.level}/{card.tiers.length}
                        </span>
                      </div>
                      <p className="text-[11px] font-medium leading-snug text-[var(--sb-muted)]">{card.desc}</p>
                      <div className="flex items-center gap-1 pt-1">
                        {card.tiers.map((t) => (
                          <span
                            key={t.level}
                            className={cn(
                              "h-2 flex-1 rounded-full border border-[#3a2110]/25",
                              t.level <= card.level ? "bg-gradient-to-b from-[#ffd466] to-[#e59a1a]" : "bg-[var(--sb-well)]",
                            )}
                          />
                        ))}
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-1">
                      <span className="text-[11px] font-extrabold text-[var(--sb-ink)]">
                        {next ? `${card.currentLabel} → ${next.label}` : `${card.currentLabel} (Tối đa)`}
                      </span>
                      {next ? (
                        <button
                          type="button"
                          data-buy-upgrade={card.kind}
                          disabled={!canAfford || busy}
                          onClick={() => onBuy({ kind: card.kind })}
                          className="sb-btn sb-btn-gold h-8 shrink-0 px-3 text-xs tabular-nums"
                        >
                          {busy ? <Loader2 className="size-3.5 animate-spin" /> : <Coins className="size-3" />}
                          {next.cost}
                        </button>
                      ) : (
                        <span className="inline-flex h-8 items-center gap-1 rounded-xl border border-emerald-700/30 bg-emerald-500/15 px-2.5 text-[11px] font-black text-emerald-800 dark:text-emerald-200">
                          <Check className="size-3.5" /> Max
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {island.catalog.decor.map((item) => {
              const owned = ownedDecor.has(item.id);
              const canAfford = island.coins >= item.cost;
              const busy = pendingKey === `decor:${item.id}`;
              const decorSrc = DECOR_SPRITE_MAP[item.id];
              return (
                <div
                  key={item.id}
                  className={cn(
                    "sb-card flex flex-col justify-between gap-2.5 rounded-2xl p-3.5",
                    owned && "border-emerald-700/50 bg-emerald-500/10",
                  )}
                >
                  <div className="flex items-start gap-3">
                    <div className="grid size-14 shrink-0 place-items-center overflow-hidden rounded-2xl border-2 border-[var(--sb-border)] bg-[var(--sb-well)] p-1">
                      {decorSrc ? (
                        <img src={decorSrc} alt={item.name} draggable={false} className="size-full object-contain drop-shadow-sm" />
                      ) : (
                        <span className="text-2xl">{item.emoji}</span>
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="truncate text-sm font-black text-[var(--sb-ink)]">{item.name}</div>
                      <p className="text-[11px] font-medium leading-snug text-[var(--sb-muted)]">{item.desc}</p>
                    </div>
                  </div>
                  <div className="flex justify-end">
                    {owned ? (
                      <span className="inline-flex h-8 items-center gap-1 rounded-xl border border-emerald-700/30 bg-emerald-500/20 px-3 text-[11px] font-black text-emerald-900 dark:text-emerald-200">
                        <Check className="size-3.5" /> Đã đặt trên đảo
                      </span>
                    ) : (
                      <button
                        type="button"
                        data-buy-decor={item.id}
                        disabled={!canAfford || busy}
                        onClick={() => onBuy({ kind: "decor", decorId: item.id })}
                        className="sb-btn sb-btn-gold h-8 px-3 text-xs tabular-nums"
                      >
                        {busy ? <Loader2 className="size-3.5 animate-spin" /> : <Coins className="size-3" />}
                        {item.cost} Xu
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </StorybookModal>
  );
}

export function StationPreviewModal({
  station,
  island,
  theme,
  onClose,
}: {
  station: "market-stall" | "village-portal";
  island: IslandData;
  theme: GridThemePack;
  onClose: () => void;
}) {
  const isMarket = station === "market-stall";
  const specialty = theme.species[island.specialtyType] ?? theme.species[1];
  const invEntries = Object.entries(island.inventory).filter(([, qty]) => qty > 0);

  return (
    <StorybookModal
      awning={isMarket ? "market" : "village"}
      icon={isMarket ? <Store className="size-5" /> : <Users className="size-5" />}
      title={isMarket ? "Quầy Chợ Phiên" : "Cổng Quảng Trường Làng"}
      subtitle="Sắp mở ở Chặng 3"
      maxWidthClass="max-w-md"
      onClose={onClose}
    >
      <div className="space-y-3 p-5 text-xs leading-relaxed text-[var(--sb-ink)]">
        {isMarket ? (
          <>
            <p className="inline-flex items-center gap-1 font-bold text-[var(--sb-muted)]">
              <Lock className="size-3" /> Đã sẵn sàng trong menu Chợ Phiên!
            </p>
            <div className="sb-card flex items-center gap-2.5 rounded-2xl p-3">
              {specialty && <img src={specialty.sprite} alt={specialty.name} className="size-9 object-contain" />}
              <div>
                <div className="text-[10.5px] font-bold uppercase tracking-wide text-[var(--sb-subtle)]">Đặc sản đảo</div>
                <div className="text-sm font-black">{specialty?.name ?? "Lúa vàng"}</div>
              </div>
            </div>
            {invEntries.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {invEntries.map(([vid, qty]) => {
                  const sp = theme.species[Number(vid)];
                  return (
                    <span key={vid} className="sb-card inline-flex items-center gap-1 rounded-xl px-2 py-1 font-mono text-[11px] font-bold">
                      {sp && <img src={sp.sprite} alt="" className="size-4 object-contain" />}
                      ×{qty}
                    </span>
                  );
                })}
              </div>
            )}
          </>
        ) : (
          <p className="font-medium text-[var(--sb-muted)]">Bước qua cổng để gặp gỡ và ghé thăm vườn các bạn trong lớp!</p>
        )}
        <div className="flex justify-end pt-1">
          <button type="button" onClick={onClose} className="sb-btn sb-btn-gold h-8 px-4 text-xs">
            Đã hiểu
          </button>
        </div>
      </div>
    </StorybookModal>
  );
}

export function QuestPickerModal({
  stages,
  onPickStage,
  onClose,
}: {
  stages: StageItem[];
  onPickStage: (st: StageItem) => void;
  onClose: () => void;
}) {
  const chapters = [
    {
      id: "ch-1",
      title: "Chương 1 · Nền Tảng (Màn 1–5)",
      subtitle: "Vòng lặp 1D, rẽ nhánh, mảng & cửa sổ trượt",
      items: stages.filter((s) => s.index <= 5),
    },
    {
      id: "ch-2",
      title: "Chương 2 · Chiến Thuật & Máy (Màn 6–10)",
      subtitle: "Vòng lặp 2D, né bùn đá, thời tiết, siêu máy & đấu trường",
      items: stages.filter((s) => s.index > 5),
    },
  ].filter((ch) => ch.items.length > 0);

  return (
    <StorybookModal
      spriteSrc="/projects/sunlit-harvest/world/quest-board.webp"
      title="Bảng Nhiệm Vụ (Nhận XP & Token)"
      subtitle={`Hoàn thành ${stages.length} thử thách thuật toán trên đảo`}
      closeLabel="Đóng bảng nhiệm vụ"
      maxWidthClass="max-w-lg"
      maxHeightClass="max-h-[86vh]"
      onClose={onClose}
    >
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4 sm:p-5">
        {chapters.map((ch) => {
          const clearedCount = ch.items.filter((s) => Boolean(s.progress?.passed)).length;
          const starsEarned = ch.items.reduce((acc, s) => acc + (s.progress?.stars ?? 0), 0);
          const maxStars = ch.items.length * 3;
          return (
            <section key={ch.id} data-quest-chapter={ch.id} className="space-y-2">
              <div className="sb-well flex flex-wrap items-center justify-between gap-2 rounded-xl px-3 py-2">
                <div className="min-w-0">
                  <h3 className="truncate text-xs font-black text-[var(--sb-ink)]">{ch.title}</h3>
                  <p className="truncate text-[10px] font-semibold text-[var(--sb-muted)]">{ch.subtitle}</p>
                </div>
                <div className="flex shrink-0 items-center gap-1.5 font-mono text-[10.5px] font-black tabular-nums">
                  <span className="rounded-lg border border-emerald-700/30 bg-emerald-500/15 px-2 py-0.5 text-emerald-900 dark:text-emerald-200">
                    {clearedCount}/{ch.items.length} màn
                  </span>
                  <span className="inline-flex items-center gap-0.5 rounded-lg border border-amber-700/30 bg-amber-400/20 px-2 py-0.5 text-amber-900 dark:text-amber-200">
                    <Star className="size-3 fill-amber-400 text-amber-700 dark:text-amber-300" aria-hidden="true" />
                    {starsEarned}/{maxStars}
                  </span>
                </div>
              </div>

              <div className="space-y-2">
                {ch.items.map((s) => {
                  const passed = Boolean(s.progress?.passed);
                  const stars = s.progress?.stars ?? 0;
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => onPickStage(s)}
                      className={cn(
                        "sb-card flex w-full items-center justify-between gap-3 rounded-2xl p-3 text-left transition-all hover:-translate-y-0.5 hover:bg-[var(--sb-card-hover)]",
                        passed && "border-emerald-700/50 bg-emerald-500/10",
                      )}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 text-sm font-black text-[var(--sb-ink)]">
                          <span className="grid size-6 shrink-0 place-items-center rounded-lg border border-[#3a2110] bg-gradient-to-b from-[#ffd466] to-[#f1a825] text-xs font-black text-[#3a2110]">
                            {s.ranked ? <Trophy className="size-3.5" /> : s.index}
                          </span>
                          <span className="truncate">{s.title}</span>
                        </div>
                        <div className="mt-1.5 flex flex-wrap gap-1">
                          <span
                            className={cn(
                              "rounded-md px-1.5 py-px text-[9.5px] font-black uppercase",
                              s.difficultyTier === "intermediate"
                                ? "bg-sky-600/15 text-sky-900 dark:bg-sky-400/20 dark:text-sky-200"
                                : "bg-emerald-600/15 text-emerald-900 dark:bg-emerald-400/20 dark:text-emerald-200",
                            )}
                          >
                            {s.difficultyTier === "intermediate" ? "Tầm trung" : "Cơ bản"}
                          </span>
                          {s.concepts.map((c) => (
                            <span key={c} className="rounded-md bg-[var(--sb-well)] px-1.5 py-px text-[10px] font-bold text-[var(--sb-muted)]">
                              {c}
                            </span>
                          ))}
                        </div>
                      </div>
                      <div className="flex shrink-0 flex-col items-end gap-1">
                        <div className="flex items-center gap-0.5">
                          {[1, 2, 3].map((n) => (
                            <Star
                              key={n}
                              className={cn("size-3.5", n <= stars ? "fill-amber-400 text-amber-700" : "text-[var(--sb-border)]")}
                            />
                          ))}
                        </div>
                        <span className="rounded-md bg-[#3a2110] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#ffe9a8]">
                          +{s.rewardXp} XP · +{s.rewardTokens}t
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>
    </StorybookModal>
  );
}
