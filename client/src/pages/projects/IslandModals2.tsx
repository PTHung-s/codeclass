/**
 * Chặng 2A–2C Storybook Timber & Parchment overlays for the 2D Free Island:
 * - `StoryIntroModal` (3-slide intro, shown once with skip button)
 * - `DailyQuestsModal` (Streak, Shields, Offline Shift, Daily 3-tier + Chest, Weekly)
 * - `BestiaryModal` (5×5 species × mutation collection + milestone claims)
 * - `AscensionModal` (No-wipe Ascension 1–5 + 5 Lighthouse Relics)
 * - `NpcDialogueModal` (Portrait, 0→5♥ bar, talk, gift, heart rewards, shortcut)
 * - `WeatherPopover` (Active weather info + staff-only live weather trigger, flex-centered)
 */

import { useState } from "react";
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Clock,
  CloudSun,
  Coins,
  Crown,
  Flame,
  Gift,
  Heart,
  Loader2,
  Lock,
  MessageCircle,
  Shield,
  Sparkles,
  Trophy,
  X,
} from "lucide-react";
import { cn } from "../../lib/utils";
import { StorybookModal } from "./StorybookModal";
import type { GridThemePack } from "./themePacks";
import type {
  ActiveWeather,
  BestiaryData,
  IslandData,
  IslandQuestItem,
  MasteryMilestoneItem,
  MutationDefItem,
  NpcId,
  NpcItem,
  StorySlide,
  WeatherDefItem,
  WeatherId,
} from "./types";

export function StoryIntroModal({
  slides,
  onDone,
}: {
  slides: StorySlide[];
  onDone: () => void;
}) {
  const [idx, setIdx] = useState(0);
  const cur = slides[idx];
  if (!cur) return null;
  const isLast = idx >= slides.length - 1;

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-[#180f07]/70 p-4 backdrop-blur-sm">
      <div
        data-story-modal
        className="sb-scope sb-frame proj-pop-in w-full max-w-lg overflow-hidden rounded-[26px]"
      >
        <div className="sb-awning-village" aria-hidden="true" />
        <div className="flex flex-col items-center gap-4 p-6 text-center sm:flex-row sm:text-left">
          <div className="sb-card relative flex size-28 shrink-0 items-end justify-center overflow-hidden rounded-2xl p-1.5">
            <img src={cur.npcSprite} alt={cur.speaker} draggable={false} className="h-full w-auto object-contain drop-shadow-md" />
          </div>
          <div className="space-y-1.5">
            <span className="inline-block rounded-full border border-[#3a2110] bg-[#ffd466] px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-[#3a2110]">
              {cur.badge}
            </span>
            <h2 className="text-xl font-black tracking-tight text-[var(--sb-ink)]">{cur.title}</h2>
            <p className="text-xs font-medium leading-relaxed text-[var(--sb-muted)]">{cur.text}</p>
            <div className="pt-0.5 text-[11px] font-black text-[#9e5415] dark:text-[#ffd466]">— {cur.speaker}</div>
          </div>
        </div>
        <div className="flex items-center justify-between border-t-2 border-[var(--sb-border)] bg-[var(--sb-well)] px-5 py-3">
          <button type="button" onClick={onDone} className="text-xs font-extrabold text-[var(--sb-muted)] hover:text-[var(--sb-ink)]">
            Bỏ qua
          </button>
          <div className="flex items-center gap-1.5">
            {slides.map((_, i) => (
              <span
                key={i}
                className={cn(
                  "h-2 rounded-full border border-[#3a2110]/30 transition-all",
                  i === idx ? "w-5 bg-[#f1a825]" : "w-2 bg-[var(--sb-card)]",
                )}
              />
            ))}
          </div>
          <button
            type="button"
            data-story-next
            onClick={() => (isLast ? onDone() : setIdx((i) => i + 1))}
            className="sb-btn sb-btn-gold h-9 px-4 text-xs"
          >
            {isLast ? "Bắt đầu!" : "Tiếp theo"}
            <ArrowRight className="size-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}

export function DailyQuestsModal({
  island,
  quests,
  busyId,
  milestones = [],
  busyMilestoneId = null,
  onClaimQuest,
  onClaimMilestone,
  onClaimOffline,
  onBuyShield,
  onClose,
}: {
  island: IslandData;
  quests: IslandQuestItem[];
  busyId: string | null;
  milestones?: MasteryMilestoneItem[];
  busyMilestoneId?: string | null;
  onClaimQuest: (questId: string) => void;
  onClaimMilestone?: (milestoneId: string) => void;
  onClaimOffline: () => void;
  onBuyShield: () => void;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<"daily" | "weekly" | "milestones">("daily");
  const daily = quests.filter((q) => !q.isWeekly);
  const weekly = quests.filter((q) => q.isWeekly);
  const list = tab === "daily" ? daily : weekly;
  const claimableMilestones = milestones.filter((m) => m.canClaim).length;
  const claimedMilestones = milestones.filter((m) => m.claimed).length;
  const off = island.offlinePending;
  const minsLeft = Math.ceil(off.minClaimSecondsLeft / 60);

  return (
    <StorybookModal
      spriteSrc="/projects/sunlit-harvest/world/quest-board.webp"
      title="Nhiệm Vụ & Ca Offline"
      subtitle="Hoàn thành bằng code để nhận Xu & Token (trần 22t/ngày)"
      closeLabel="Đóng nhiệm vụ"
      maxWidthClass="max-w-xl"
      modalProps={{ "data-quests-modal": true }}
      onClose={onClose}
    >
      {/* Streak & Offline Shift cards */}
      <div className="grid gap-2.5 border-b-2 border-[var(--sb-border)] bg-[var(--sb-well)] px-4 py-3 sm:grid-cols-2 sm:px-5">
        <div className="sb-card flex items-center justify-between gap-2 rounded-2xl p-3">
          <div>
            <div className="inline-flex items-center gap-1 text-xs font-black text-orange-700 dark:text-orange-300">
              <Flame className="size-4 fill-orange-500 text-orange-600" />
              Chuỗi {island.streak.days} ngày
            </div>
            <div className="mt-0.5 text-[10.5px] font-semibold text-[var(--sb-muted)]">
              Khiên: {island.streak.shields}/{island.streak.maxShields} · Kỷ lục {island.streak.best}
            </div>
          </div>
          <button
            type="button"
            disabled={busyId === "shield" || island.streak.shields >= island.streak.maxShields || island.coins < island.streak.shieldCost}
            onClick={onBuyShield}
            className="sb-btn sb-btn-gold h-8 shrink-0 px-2.5 text-[11px]"
          >
            <Shield className="size-3" /> {island.streak.shieldCost} Xu
          </button>
        </div>

        <div className="sb-card flex items-center justify-between gap-2 rounded-2xl p-3">
          <div>
            <div className="inline-flex items-center gap-1 text-xs font-black text-sky-800 dark:text-sky-300">
              <Clock className="size-4" />
              Ca Offline ({off.ratePerHour} Xu/h)
            </div>
            <div className="mt-0.5 text-[10.5px] font-semibold text-[var(--sb-muted)]">
              {off.coins > 0
                ? `Tích ${off.hours}h · Sẵn sàng thu!`
                : island.deployed.bestScore > 0
                  ? `Chờ ~${Math.max(1, minsLeft)} phút (tối đa 8h)`
                  : "Cử Mochi làm 1 ca để bật"}
            </div>
          </div>
          <button
            type="button"
            data-claim-offline-btn
            disabled={busyId === "offline" || off.coins <= 0}
            onClick={onClaimOffline}
            className="sb-btn sb-btn-sky h-8 shrink-0 px-2.5 text-[11px] tabular-nums"
          >
            {busyId === "offline" ? <Loader2 className="size-3 animate-spin" /> : <Coins className="size-3" />}
            +{off.coins}
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-1.5 border-b border-[var(--sb-border)] px-4 py-2.5 sm:px-5">
        <button
          type="button"
          data-quests-tab="daily"
          onClick={() => setTab("daily")}
          className={cn(
            "rounded-xl border-2 px-3 py-1.5 text-xs font-black transition-all",
            tab === "daily"
              ? "border-[#3a2110] bg-gradient-to-b from-[#ffd466] to-[#f1a825] text-[#3a2110] shadow-[0_2px_0_#8a4b0b]"
              : "border-[var(--sb-border)] bg-[var(--sb-card)] text-[var(--sb-muted)] hover:text-[var(--sb-ink)]",
          )}
        >
          Hằng ngày ({daily.filter((q) => q.claimed).length}/{daily.length})
        </button>
        <button
          type="button"
          data-quests-tab="weekly"
          onClick={() => setTab("weekly")}
          className={cn(
            "rounded-xl border-2 px-3 py-1.5 text-xs font-black transition-all",
            tab === "weekly"
              ? "border-[#3a2110] bg-gradient-to-b from-[#ffd466] to-[#f1a825] text-[#3a2110] shadow-[0_2px_0_#8a4b0b]"
              : "border-[var(--sb-border)] bg-[var(--sb-card)] text-[var(--sb-muted)] hover:text-[var(--sb-ink)]",
          )}
        >
          Hằng tuần ({weekly.filter((q) => q.claimed).length}/{weekly.length})
        </button>
        <button
          type="button"
          data-quests-tab="milestones"
          onClick={() => setTab("milestones")}
          className={cn(
            "inline-flex items-center gap-1.5 rounded-xl border-2 px-3 py-1.5 text-xs font-black transition-all",
            tab === "milestones"
              ? "border-[#3a2110] bg-gradient-to-b from-[#ffd466] to-[#f1a825] text-[#3a2110] shadow-[0_2px_0_#8a4b0b]"
              : "border-[var(--sb-border)] bg-[var(--sb-card)] text-[var(--sb-muted)] hover:text-[var(--sb-ink)]",
          )}
        >
          <Trophy className="size-3.5" aria-hidden="true" />
          <span>
            Kỷ Lục Đảo ({claimedMilestones}/{milestones.length})
          </span>
          {claimableMilestones > 0 && (
            <span className="grid min-w-[18px] place-items-center rounded-full bg-rose-600 px-1 py-px font-mono text-[10px] font-black leading-none text-white">
              {claimableMilestones}
            </span>
          )}
        </button>
      </div>

      {/* Quest / Milestones list */}
      <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto p-4 sm:p-5">
        {tab === "milestones" ? (
          milestones.length === 0 ? (
            <div className="sb-well rounded-2xl px-4 py-8 text-center text-xs font-semibold text-[var(--sb-muted)]">
              Chưa có cột mốc Kỷ Lục Đảo nào được tải.
            </div>
          ) : (
            milestones.map((m) => {
              const pct = Math.min(100, Math.round((m.progress / Math.max(1, m.target)) * 100));
              const done = m.progress >= m.target;
              const busy = busyMilestoneId === m.id || busyId === m.id;
              return (
                <div
                  key={m.id}
                  data-milestone-id={m.id}
                  className={cn(
                    "sb-card flex items-center justify-between gap-3 rounded-2xl p-3.5",
                    m.claimed && "opacity-75 border-emerald-700/40 bg-emerald-500/10",
                    !m.claimed && m.canClaim && "border-[#d98a1c] bg-amber-400/15",
                  )}
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-1.5 text-sm font-black text-[var(--sb-ink)]">
                      {m.emoji ? (
                        <span className="text-base leading-none">{m.emoji}</span>
                      ) : (
                        <Trophy className="size-4 shrink-0 text-amber-600 dark:text-amber-300" aria-hidden="true" />
                      )}
                      <span className="truncate">{m.title}</span>
                    </div>
                    <p className="text-[11px] font-medium text-[var(--sb-muted)]">{m.desc}</p>
                    <div className="flex items-center gap-2 pt-0.5">
                      <div className="h-2 flex-1 overflow-hidden rounded-full border border-[#3a2110]/20 bg-[var(--sb-well)]">
                        <div
                          className={cn(
                            "h-full rounded-full transition-all",
                            done ? "bg-emerald-500" : "bg-gradient-to-r from-[#f1a825] to-[#ffd466]",
                          )}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <span className="font-mono text-[10.5px] font-black tabular-nums text-[var(--sb-ink)]">
                        {m.progress}/{m.target}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1.5 pt-0.5 text-[10px] font-black">
                      {m.rewardCoins > 0 && (
                        <span className="rounded-md bg-[#3a2110] px-1.5 py-px text-[#ffe9a8]">+{m.rewardCoins} Xu</span>
                      )}
                      {m.rewardTokens > 0 && (
                        <span className="rounded-md bg-emerald-600/15 px-1.5 py-px text-emerald-900 dark:bg-emerald-400/20 dark:text-emerald-200">
                          +{m.rewardTokens} Token
                        </span>
                      )}
                    </div>
                  </div>
                  {m.claimed ? (
                    <span className="inline-flex h-8 shrink-0 items-center gap-1 rounded-xl border border-emerald-700/30 bg-emerald-500/20 px-2.5 text-[11px] font-black text-emerald-900 dark:text-emerald-200">
                      <Check className="size-3.5" /> Đã nhận
                    </span>
                  ) : (
                    <button
                      type="button"
                      data-claim-milestone={m.id}
                      disabled={!m.canClaim || !onClaimMilestone || busy}
                      onClick={() => onClaimMilestone?.(m.id)}
                      className="sb-btn sb-btn-gold h-8 shrink-0 px-3 text-xs"
                    >
                      {busy ? <Loader2 className="size-3.5 animate-spin" /> : "Nhận"}
                    </button>
                  )}
                </div>
              );
            })
          )
        ) : (
          list.map((q) => {
            const pct = Math.min(100, Math.round((q.progress / Math.max(1, q.target)) * 100));
            const done = q.progress >= q.target;
            const busy = busyId === q.id;
            return (
              <div
                key={q.id}
                data-quest-slot={q.slot}
                className={cn(
                  "sb-card flex items-center justify-between gap-3 rounded-2xl p-3.5",
                  q.claimed && "opacity-70 border-emerald-700/40 bg-emerald-500/10",
                  !q.claimed && done && "border-[#d98a1c] bg-amber-400/15",
                  !q.claimed && !done && q.isChest && "border-sky-600/40",
                )}
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center gap-1.5 text-sm font-black text-[var(--sb-ink)]">
                    {q.isChest && <Gift className="size-4 text-amber-600 dark:text-amber-300" />}
                    <span className="truncate">{q.title}</span>
                  </div>
                  <p className="text-[11px] font-medium text-[var(--sb-muted)]">{q.desc}</p>
                  <div className="flex items-center gap-2 pt-0.5">
                    <div className="h-2 flex-1 overflow-hidden rounded-full border border-[#3a2110]/20 bg-[var(--sb-well)]">
                      <div
                        className={cn("h-full rounded-full", done ? "bg-emerald-500" : "bg-gradient-to-r from-[#f1a825] to-[#ffd466]")}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <span className="font-mono text-[10.5px] font-black tabular-nums text-[var(--sb-ink)]">
                      {q.progress}/{q.target}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5 pt-0.5 text-[10px] font-black">
                    {q.rewardCoins > 0 && <span className="rounded-md bg-[#3a2110] px-1.5 py-px text-[#ffe9a8]">+{q.rewardCoins} Xu</span>}
                    {q.rewardTokens > 0 && (
                      <span className="rounded-md bg-emerald-600/15 px-1.5 py-px text-emerald-900 dark:bg-emerald-400/20 dark:text-emerald-200">
                        +{q.rewardTokens} Token
                      </span>
                    )}
                    {q.isChest && (
                      <span className="rounded-md bg-sky-600/15 px-1.5 py-px text-sky-900 dark:bg-sky-400/20 dark:text-sky-200">
                        +1 Phân Bón
                      </span>
                    )}
                  </div>
                </div>
                {q.claimed ? (
                  <span className="inline-flex h-8 shrink-0 items-center gap-1 rounded-xl border border-emerald-700/30 bg-emerald-500/20 px-2.5 text-[11px] font-black text-emerald-900 dark:text-emerald-200">
                    <Check className="size-3.5" /> Đã nhận
                  </span>
                ) : (
                  <button
                    type="button"
                    data-claim-quest-slot={q.slot}
                    disabled={!done || busy}
                    onClick={() => onClaimQuest(q.id)}
                    className="sb-btn sb-btn-gold h-8 shrink-0 px-3 text-xs"
                  >
                    {busy ? <Loader2 className="size-3.5 animate-spin" /> : "Nhận"}
                  </button>
                )}
              </div>
            );
          })
        )}
      </div>
    </StorybookModal>
  );
}

export function BestiaryModal({
  bestiary,
  mutations,
  theme,
  busyCount,
  onClaimMilestone,
  onClose,
}: {
  bestiary: BestiaryData;
  mutations: MutationDefItem[];
  theme: GridThemePack;
  busyCount: number | null;
  onClaimMilestone: (count: number) => void;
  onClose: () => void;
}) {
  const entryMap = new Map(bestiary.entries.map((e) => [`${e.speciesId}:${e.mutation}`, e]));
  const speciesIds = [1, 2, 3, 4, 5];

  return (
    <StorybookModal
      spriteSrc="/projects/sunlit-harvest/sprites/prop-basket.webp"
      title={`Sổ Tay Nông Sản (${bestiary.totalUnlocked}/${bestiary.totalPossible})`}
      subtitle="Thu nông sản trong các kiểu thời tiết khác nhau để mở đủ 25 ô"
      closeLabel="Đóng sổ tay"
      maxWidthClass="max-w-2xl"
      modalProps={{ "data-bestiary-modal": true }}
      onClose={onClose}
    >
      {/* Milestones */}
      <div className="flex flex-wrap gap-2 border-b-2 border-[var(--sb-border)] bg-[var(--sb-well)] px-4 py-3 sm:px-5">
        {bestiary.milestones.map((m) => (
          <div
            key={m.count}
            className={cn(
              "sb-card flex min-w-[125px] flex-1 items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-[11px]",
              m.claimed && "border-emerald-700/45 bg-emerald-500/15",
              !m.claimed && m.canClaim && "border-[#d98a1c] bg-amber-400/20",
            )}
          >
            <div>
              <div className="font-black text-[var(--sb-ink)]">{m.count}/25 ô</div>
              <div className="text-[10px] font-bold text-[var(--sb-muted)]">+{m.coins} Xu · +{m.tokens}t</div>
            </div>
            {m.claimed ? (
              <CheckCircle2 className="size-4 text-emerald-700 dark:text-emerald-300" />
            ) : m.canClaim ? (
              <button
                type="button"
                disabled={busyCount === m.count}
                onClick={() => onClaimMilestone(m.count)}
                className="sb-btn sb-btn-gold h-7 px-2 text-[10px]"
              >
                Nhận
              </button>
            ) : (
              <Lock className="size-3.5 text-[var(--sb-subtle)]" />
            )}
          </div>
        ))}
      </div>

      {/* 5x5 Matrix */}
      <div className="min-h-0 flex-1 overflow-auto p-4">
        <table className="w-full border-separate border-spacing-1.5 text-center text-[11px]">
          <thead>
            <tr>
              <th className="p-1 text-left text-[10px] font-black uppercase text-[var(--sb-subtle)]">Giống</th>
              {mutations.map((m) => (
                <th key={m.id} className="p-0.5">
                  <div className="inline-flex flex-col items-center rounded-lg border border-[#3a2110] bg-[#3a2110] px-2 py-1">
                    <span className="text-[10.5px] font-black leading-none" style={{ color: m.color }}>
                      {m.badge || "Thường"}
                    </span>
                    <span className="mt-0.5 text-[9px] font-bold text-[#f3dfb8]">{m.name}</span>
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {speciesIds.map((sid) => {
              const sp = theme.species[sid];
              return (
                <tr key={sid}>
                  <td className="whitespace-nowrap pr-2 text-left font-black text-[var(--sb-ink)]">{sp?.name ?? `#${sid}`}</td>
                  {mutations.map((m) => {
                    const entry = entryMap.get(`${sid}:${m.id}`);
                    return (
                      <td
                        key={m.id}
                        className={cn(
                          "rounded-xl border-2 p-2",
                          entry ? "border-[var(--sb-border-strong)] bg-[var(--sb-card)] shadow-sm" : "border-[var(--sb-border)] bg-[var(--sb-well)] opacity-55",
                        )}
                        style={entry && m.id !== "normal" ? { borderColor: m.color, boxShadow: `inset 0 0 12px ${m.color}30` } : undefined}
                      >
                        <div className="flex flex-col items-center gap-0.5">
                          {sp && (
                            <img
                              src={sp.sprite}
                              alt={sp.name}
                              draggable={false}
                              className={cn("size-8 object-contain", !entry && "opacity-30 grayscale")}
                            />
                          )}
                          {entry ? (
                            <span className="font-mono text-[9.5px] font-black text-[var(--sb-ink)]">
                              max {entry.bestValue} · ×{entry.count}
                            </span>
                          ) : (
                            <span className="text-[10px] font-black text-[var(--sb-subtle)]">?</span>
                          )}
                        </div>
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </StorybookModal>
  );
}

export function AscensionModal({
  island,
  relics,
  busy,
  error,
  onAscend,
  onClose,
}: {
  island: IslandData;
  relics: Array<{ id: string; name: string; source: string }>;
  busy: boolean;
  error: string | null;
  onAscend: () => void;
  onClose: () => void;
}) {
  const next = island.catalog.ascension.find((t) => t.level === island.ascensionLevel + 1) ?? null;
  const ownedRelics = new Set(island.unlockedRelics);
  const reqs = next
    ? [
        { label: "Hoàn thành màn nhiệm vụ", cur: island.clearedStages, need: next.reqStages },
        { label: "Kỷ lục điểm/ca của Mochi", cur: island.deployed.bestScore, need: next.reqScore },
        { label: "Cấp mở rộng đất", cur: island.levels.plot, need: next.reqPlotLevel },
        { label: "Ô Sổ Tay Nông Sản", cur: island.bestiaryCount, need: next.reqBestiary },
      ].filter((r) => r.need > 0)
    : [];
  const canAscend = Boolean(next && reqs.every((r) => r.cur >= r.need));

  return (
    <StorybookModal
      spriteSrc="/projects/sunlit-harvest/sprites/prop-lantern.webp"
      title={`Nâng Đời Đảo · Bậc ${island.ascensionLevel} (${island.ascensionName})`}
      subtitle="Giữ nguyên toàn bộ đất & đồ trang trí — không bao giờ xóa tiến độ!"
      closeLabel="Đóng nâng đời đảo"
      maxWidthClass="max-w-lg"
      modalProps={{ "data-ascension-modal": true }}
      onClose={onClose}
    >
      <div className="space-y-4 overflow-y-auto p-4 sm:p-5">
        {error && (
          <div className="rounded-xl border-2 border-rose-700/40 bg-rose-100 px-3 py-2 text-xs font-bold text-rose-900 dark:bg-rose-950/70 dark:text-rose-200">
            {error}
          </div>
        )}

        {next ? (
          <div className="sb-well space-y-3 rounded-2xl p-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-[10.5px] font-black uppercase text-[var(--sb-subtle)]">Bậc kế tiếp</div>
                <div className="text-lg font-black text-[var(--sb-ink)]">Bậc {next.level}: {next.name}</div>
              </div>
              <span className="rounded-xl border border-[#3a2110] bg-[#3a2110] px-2.5 py-1 font-mono text-[11px] font-black text-[#ffe9a8]">
                +{next.rewardCoins} Xu · +{next.rewardTokens}t
              </span>
            </div>
            <div className="sb-card rounded-xl px-3 py-2 text-xs font-black text-[var(--sb-ink)]">
              ✨ {next.perkLabel}
            </div>
            <ul className="space-y-1.5 text-xs">
              {reqs.map((r, i) => {
                const ok = r.cur >= r.need;
                return (
                  <li key={i} className="sb-card flex items-center justify-between gap-2 rounded-xl px-3 py-1.5">
                    <span className="flex items-center gap-1.5 font-bold">
                      {ok ? (
                        <CheckCircle2 className="size-4 text-emerald-700 dark:text-emerald-400" />
                      ) : (
                        <Lock className="size-3.5 text-[var(--sb-subtle)]" />
                      )}
                      <span className={ok ? "text-emerald-900 dark:text-emerald-200" : "text-[var(--sb-muted)]"}>{r.label}</span>
                    </span>
                    <span className={cn("font-mono text-[11px] font-black", ok ? "text-emerald-800 dark:text-emerald-300" : "text-[#9e5415] dark:text-[#ffd466]")}>
                      {r.cur}/{r.need}
                    </span>
                  </li>
                );
              })}
            </ul>
            <button
              type="button"
              data-ascend-btn
              disabled={!canAscend || busy}
              onClick={onAscend}
              className="sb-btn sb-btn-gold h-10 w-full text-xs"
            >
              {busy ? <Loader2 className="size-4 animate-spin" /> : <Crown className="size-4" />}
              {canAscend ? `Nâng lên Bậc ${next.level}` : "Chưa đủ điều kiện"}
            </button>
          </div>
        ) : (
          <div className="sb-card rounded-2xl border-[#d98a1c] bg-amber-400/20 p-4 text-center text-sm font-black text-[var(--sb-ink)]">
            👑 Chúc mừng! Đảo của bạn đã đạt Bậc Huyền Thoại tối đa!
          </div>
        )}

        {/* 5 Lighthouse Relics */}
        <div className="space-y-2">
          <div className="text-[11px] font-black uppercase tracking-wide text-[var(--sb-muted)]">
            5 Mảnh Hải Đăng Ánh Sao ({island.unlockedRelics.length}/{relics.length})
          </div>
          <div className="grid grid-cols-5 gap-1.5">
            {relics.map((rl) => {
              const got = ownedRelics.has(rl.id);
              return (
                <div
                  key={rl.id}
                  title={`${rl.name} — ${rl.source}`}
                  className={cn(
                    "flex flex-col items-center gap-1 rounded-xl border-2 p-2 text-center",
                    got
                      ? "border-[#3a2110] bg-gradient-to-b from-[#fff2c6] to-[#f7d57e] text-[#3a2110]"
                      : "border-[var(--sb-border)] bg-[var(--sb-well)] text-[var(--sb-subtle)] opacity-60",
                  )}
                >
                  <Sparkles className={cn("size-4", got ? "text-[#b86f12]" : "text-[var(--sb-subtle)]")} />
                  <span className="line-clamp-2 text-[9px] font-black leading-tight">{rl.name}</span>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </StorybookModal>
  );
}

export function NpcDialogueModal({
  npc,
  inventory,
  theme,
  busy,
  onTalk,
  onGift,
  onClaimHeart,
  onShortcut,
  onClose,
}: {
  npc: NpcItem;
  inventory: Record<string, number>;
  theme: GridThemePack;
  busy: boolean;
  onTalk: (npcId: NpcId) => void;
  onGift: (npcId: NpcId, speciesId: number) => void;
  onClaimHeart: (npcId: NpcId, heart: number) => void;
  onShortcut?: (station: string) => void;
  onClose: () => void;
}) {
  const fav = theme.species[npc.favoriteSpecies];
  const greeting = npc.greetings[npc.points % npc.greetings.length] ?? npc.greetings[0];
  const latestStoryHeart = [5, 3, 1].find((h) => npc.hearts >= h && npc.storyByHeart[h]);
  const invItems = [1, 2, 3, 4, 5].filter((sid) => (inventory[String(sid)] ?? 0) > 0);

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-[#180f07]/60 p-3 backdrop-blur-sm" onClick={onClose}>
      <div
        data-npc-modal={npc.id}
        onClick={(e) => e.stopPropagation()}
        className="sb-scope sb-frame proj-pop-in flex max-h-[88vh] w-full max-w-lg flex-col overflow-hidden rounded-[26px]"
      >
        <div className="sb-header flex items-start gap-4 p-4 sm:p-5">
          <div className="flex size-24 shrink-0 items-end justify-center overflow-hidden rounded-2xl border-2 border-[#3a2110] bg-gradient-to-b from-[#fff5dc] to-[#ead19e] p-1 shadow-[0_2px_0_#3a2110]">
            <img src={npc.sprite} alt={npc.name} draggable={false} className="h-full w-auto object-contain drop-shadow-md" />
          </div>
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-lg font-black leading-tight text-[#fff8e7]">{npc.name}</h2>
                <div className="text-[11px] font-black" style={{ color: npc.accent }}>{npc.role}</div>
              </div>
              <button
                type="button"
                aria-label="Đóng hội thoại"
                onClick={onClose}
                className="grid size-8 place-items-center rounded-xl border-2 border-[#3a2110] bg-gradient-to-b from-[#b25840] to-[#873626] text-[#fff6e5] shadow-[0_2px_0_#3a2110]"
              >
                <X className="size-4 stroke-[2.6]" />
              </button>
            </div>
            <div className="flex items-center gap-1 pt-0.5">
              {[1, 2, 3, 4, 5].map((h) => (
                <Heart
                  key={h}
                  className={cn("size-4", h <= npc.hearts ? "fill-rose-400 text-rose-300" : "text-[#fff8e7]/25")}
                />
              ))}
              <span className="ml-1 font-mono text-[10.5px] font-bold text-[#f3dfb8]">
                {npc.points}/{npc.nextHeartPoints}
              </span>
            </div>
            <p className="text-[11px] font-medium leading-snug text-[#f3dfb8]">{npc.bio}</p>
          </div>
        </div>

        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4 text-xs sm:p-5">
          <div className="sb-card rounded-2xl p-3 font-semibold leading-relaxed text-[var(--sb-ink)]">
            “{greeting}”
          </div>
          {latestStoryHeart && (
            <div className="sb-well rounded-2xl p-3 text-[11px] font-semibold italic text-[var(--sb-muted)]">
              ♥ ({latestStoryHeart} tim): “{npc.storyByHeart[latestStoryHeart]}”
            </div>
          )}

          {/* Actions: Talk & Shortcut */}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              data-npc-talk-btn
              disabled={busy || npc.talkedToday}
              onClick={() => onTalk(npc.id)}
              className={cn(
                "sb-btn h-9 flex-1 px-3 text-xs",
                npc.talkedToday ? "sb-btn-green" : "sb-btn-gold",
              )}
            >
              <MessageCircle className="size-3.5" />
              {npc.talkedToday ? "Đã trò chuyện hôm nay ✓" : "Trò chuyện (+8♥)"}
            </button>
            {onShortcut && npc.station !== "pond" && (
              <button
                type="button"
                onClick={() => { onClose(); onShortcut(npc.station); }}
                className="sb-btn sb-btn-wood h-9 px-3 text-xs"
              >
                Mở trạm →
              </button>
            )}
          </div>

          {/* Gift from inventory */}
          <div className="sb-well space-y-1.5 rounded-2xl p-3">
            <div className="flex items-center justify-between text-[11px] font-black">
              <span className="inline-flex items-center gap-1 text-rose-800 dark:text-rose-300">
                <Gift className="size-3.5" /> Tặng quà (1 lần/ngày)
              </span>
              {fav && <span className="text-[10px] text-[#9e5415] dark:text-[#ffd466]">Thích: {fav.name} (+22♥)</span>}
            </div>
            {npc.giftedToday ? (
              <div className="text-[11px] font-bold text-emerald-800 dark:text-emerald-300">Hôm nay đã tặng quà rồi ✓</div>
            ) : invItems.length === 0 ? (
              <div className="text-[11px] font-medium text-[var(--sb-muted)]">Kho đang trống — cử Mochi đi gặt để có nông sản tặng!</div>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {invItems.map((sid) => {
                  const sp = theme.species[sid];
                  const isFav = sid === npc.favoriteSpecies;
                  return (
                    <button
                      key={sid}
                      type="button"
                      disabled={busy}
                      onClick={() => onGift(npc.id, sid)}
                      className={cn(
                        "sb-card inline-flex items-center gap-1 rounded-xl px-2.5 py-1 text-[11px] font-black hover:bg-[var(--sb-card-hover)]",
                        isFav && "border-[#d98a1c] bg-amber-300/25",
                      )}
                    >
                      {sp && <img src={sp.sprite} alt="" draggable={false} className="size-5 object-contain" />}
                      <span>×{inventory[String(sid)]}</span>
                      <span className="text-[9.5px] text-rose-700 dark:text-rose-300">{isFav ? "+22♥" : "+12♥"}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Heart milestone rewards */}
          <div className="space-y-1.5">
            <div className="text-[10.5px] font-black uppercase tracking-wide text-[var(--sb-subtle)]">Quà mốc thân thiết</div>
            {npc.rewards.map((rw) => {
              const unlocked = npc.hearts >= rw.heart;
              const claimed = npc.claimedHearts.includes(rw.heart);
              return (
                <div
                  key={rw.heart}
                  className={cn(
                    "sb-card flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-[11px]",
                    claimed && "border-emerald-700/40 bg-emerald-500/10",
                    !claimed && unlocked && "border-[#d98a1c] bg-amber-400/15",
                  )}
                >
                  <span>
                    <strong className="mr-1.5 text-rose-700 dark:text-rose-300">{rw.heart}♥</strong>
                    <span className="font-black text-[var(--sb-ink)]">{rw.label}</span>
                  </span>
                  {claimed ? (
                    <span className="font-black text-emerald-800 dark:text-emerald-300">✓</span>
                  ) : unlocked ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onClaimHeart(npc.id, rw.heart)}
                      className="sb-btn sb-btn-gold h-7 px-2.5 text-[10.5px]"
                    >
                      Nhận
                    </button>
                  ) : (
                    <Lock className="size-3.5 text-[var(--sb-subtle)]" />
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

export function WeatherPopover({
  weather,
  catalog,
  isStaff,
  busy,
  onTrigger,
  onClose,
}: {
  weather: ActiveWeather;
  catalog: WeatherDefItem[];
  isStaff: boolean;
  busy: boolean;
  onTrigger: (weatherId: WeatherId, mins: number) => void;
  onClose: () => void;
}) {
  const [mins, setMins] = useState(15);
  const leftMin = Math.max(1, Math.ceil((Date.parse(weather.endsAt) - Date.now()) / 60000));

  return (
    <div className="pointer-events-none absolute inset-x-0 top-14 z-[45] flex justify-start px-3 lg:justify-center">
      <div
        data-weather-popover
        className="sb-scope sb-frame proj-pop-in pointer-events-auto w-[min(92vw,340px)] overflow-hidden rounded-2xl text-xs"
      >
        <div className="sb-header flex items-start justify-between gap-2 px-4 py-2.5">
          <div className="flex items-center gap-2">
            <span className="text-2xl leading-none">{weather.emoji}</span>
            <div>
              <div className="text-sm font-black text-[#fff8e7]">{weather.name}</div>
              <div className="text-[10.5px] font-semibold text-[#f3dfb8]">
                {weather.source === "teacher" ? `Do ${weather.triggeredByName} gọi · ` : "Theo lịch 2h · "}
                còn ~{leftMin} phút
              </div>
            </div>
          </div>
          <button
            type="button"
            aria-label="Đóng thời tiết"
            onClick={onClose}
            className="grid size-7 place-items-center rounded-lg border border-[#3a2110] bg-[#9b4432] text-[#fff6e5]"
          >
            <X className="size-3.5" />
          </button>
        </div>

        <div className="space-y-3 p-3.5">
          <p className="sb-well rounded-xl p-2.5 text-[11px] font-semibold leading-relaxed text-[var(--sb-ink)]">
            {weather.tip}
          </p>

          {isStaff && (
            <div className="space-y-2 border-t border-[var(--sb-border)] pt-2.5">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1 text-[10.5px] font-black uppercase text-[var(--sb-muted)]">
                  <CloudSun className="size-3.5" /> Giáo viên gọi thời tiết
                </span>
                <div className="flex gap-1">
                  {[15, 30, 45].map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setMins(m)}
                      className={cn(
                        "rounded-md border px-1.5 py-0.5 text-[10px] font-black",
                        mins === m ? "border-[#3a2110] bg-[#3a2110] text-[#ffe9a8]" : "border-[var(--sb-border)] bg-[var(--sb-card)] text-[var(--sb-muted)]",
                      )}
                    >
                      {m}p
                    </button>
                  ))}
                </div>
              </div>
              <div className="grid grid-cols-5 gap-1">
                {catalog.map((w) => (
                  <button
                    key={w.id}
                    type="button"
                    data-trigger-weather={w.id}
                    disabled={busy}
                    title={w.name}
                    onClick={() => onTrigger(w.id, mins)}
                    className={cn(
                      "sb-card flex flex-col items-center gap-0.5 rounded-xl p-1.5 text-[9.5px] font-black transition-colors hover:bg-[var(--sb-card-hover)]",
                      w.id === weather.id && "border-[#d98a1c] bg-amber-300/35",
                    )}
                  >
                    <span className="text-base">{w.emoji}</span>
                    <span className="w-full truncate text-center text-[var(--sb-ink)]">{w.name.split(" ")[0]}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
