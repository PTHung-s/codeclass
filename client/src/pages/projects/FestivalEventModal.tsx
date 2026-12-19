/**
 * Weekly Class Co-op Festival Modal (`Lễ Hội Hợp Tác Cả Lớp`) in Storybook Timber & Parchment style.
 *
 * - Displays active festival countdown, shared class milestone bar (tier 1/2/3), and claimable rewards.
 * - Interactive 5-crop visual donation panel (card-picker UI, no native select) highlighting the ×2 bonus species.
 * - Live Class Hall of Fame (`Bảng Vàng Cả Lớp`) with `StudentAvatar`.
 * - Staff-only 1-click festival switcher at the bottom.
 */

import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CheckCircle2,
  Clock,
  Coins,
  Gift,
  HeartHandshake,
  Loader2,
  Lock,
  Minus,
  PartyPopper,
  Plus,
  Sparkles,
  Trophy,
  Users,
  Wand2,
} from "lucide-react";
import api from "../../lib/api";
import { cn } from "../../lib/utils";
import StudentAvatar from "../../components/ui/StudentAvatar";
import { StorybookModal } from "./StorybookModal";
import type { GridThemePack } from "./themePacks";
import type { IslandBundle } from "./types";

const FESTIVAL_SPRITE = "/projects/sunlit-harvest/world/festival-pavilion.webp";
const SPECIES_IDS = [1, 2, 3, 4, 5] as const;

export interface WorldEventMilestone {
  tier: 1 | 2 | 3;
  title: string;
  targetPoints: number;
  coins: number;
  tokens: number;
  fertilizer: number;
  reached: boolean;
  claimed: boolean;
  canClaim: boolean;
}

export interface WorldEventContributor {
  rank: number;
  userId: string;
  displayName: string;
  avatarUrl: string | null;
  selectedMascot: string | null;
  points: number;
  donatedCrops: number;
}

export interface WorldEventDonationRate {
  speciesId: number;
  name: string;
  pointsPerUnit: number;
  coinsPerUnit: number;
  isBonus: boolean;
}

export interface WorldEventCatalogItem {
  id: string;
  name: string;
  emoji: string;
  tagline: string;
  accent: string;
  bonusSpeciesId: number;
}

export interface WorldEventData {
  eventKey: string;
  id: string;
  name: string;
  emoji: string;
  tagline: string;
  accent: string;
  bonusSpeciesId: number;
  endsAt: string;
  source: "schedule" | "teacher";
  triggeredByName?: string;
  totalClassPoints: number;
  participantCount: number;
  myPoints: number;
  myDonatedCrops: number;
  milestones: WorldEventMilestone[];
  topContributors: WorldEventContributor[];
  donationRates: WorldEventDonationRate[];
  catalog: WorldEventCatalogItem[];
  inventory: Record<string, number>;
}

function formatTimeRemaining(endsAtIso: string, nowMs: number): string {
  const diffSec = Math.max(0, Math.floor((Date.parse(endsAtIso) - nowMs) / 1000));
  if (!Number.isFinite(diffSec) || diffSec <= 0) return "Sắp kết thúc";
  const days = Math.floor(diffSec / 86400);
  const hours = Math.floor((diffSec % 86400) / 3600);
  const mins = Math.floor((diffSec % 3600) / 60);
  if (days > 0) return `Còn ${days} ngày ${hours}g`;
  if (hours > 0) return `Còn ${hours}g ${mins}p`;
  return `Còn ${Math.max(1, mins)} phút`;
}

export function FestivalEventModal({
  projectId,
  theme,
  isStaff,
  onBundleUpdate,
  onToast,
  onClose,
}: {
  projectId: string;
  theme: GridThemePack;
  isStaff: boolean;
  onBundleUpdate: (b: IslandBundle) => void;
  onToast: (text: string, tone?: "ok" | "warn") => void;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const [selectedSpecies, setSelectedSpecies] = useState<number>(1);
  const [qty, setQty] = useState<number>(1);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [spriteFailed, setSpriteFailed] = useState(false);

  // Verify pavilion sprite exists cleanly; if unavailable, fall back to golden medallion icon.
  useEffect(() => {
    let alive = true;
    const img = new Image();
    img.onerror = () => {
      if (alive) setSpriteFailed(true);
    };
    img.src = FESTIVAL_SPRITE;
    return () => {
      alive = false;
    };
  }, []);

  // Update countdown every 30s while open.
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  const q = useQuery({
    queryKey: ["project-festival-event", projectId],
    queryFn: () => api.get<WorldEventData>(`/projects/${projectId}/events/current`).then((r) => r.data),
  });

  const event = q.data ?? null;

  // Auto-select the bonus species on initial load if the user has stock of it (otherwise first owned species).
  useEffect(() => {
    if (!event) return;
    const bonusId = event.bonusSpeciesId;
    if ((event.inventory[String(bonusId)] ?? 0) > 0) {
      setSelectedSpecies(bonusId);
      setQty(1);
      return;
    }
    const firstOwned = SPECIES_IDS.find((id) => (event.inventory[String(id)] ?? 0) > 0);
    setSelectedSpecies(firstOwned ?? bonusId ?? 1);
    setQty(1);
  }, [event?.eventKey, event?.id]);

  const rateMap = useMemo(() => {
    const m = new Map<number, WorldEventDonationRate>();
    for (const r of event?.donationRates ?? []) {
      m.set(r.speciesId, r);
    }
    return m;
  }, [event?.donationRates]);

  const donateMut = useMutation({
    mutationFn: ({ speciesId, donateQty }: { speciesId: number; donateQty: number }) =>
      api
        .post<
          IslandBundle & {
            ok: boolean;
            pointsAdded: number;
            coinsEarned: number;
            isBonus?: boolean;
            event: WorldEventData;
          }
        >(`/projects/${projectId}/events/donate`, { speciesId, qty: donateQty })
        .then((r) => r.data),
    onSuccess: (res) => {
      if (res.event) {
        qc.setQueryData<WorldEventData>(["project-festival-event", projectId], res.event);
        const left = res.event.inventory[String(selectedSpecies)] ?? 0;
        setQty((cur) => Math.max(1, Math.min(Math.max(1, left), cur)));
      }
      if (res.island) onBundleUpdate(res);
      onToast(
        `Đã góp Lễ Hội: +${res.pointsAdded} điểm · +${res.coinsEarned} Xu${res.isBonus ? " (×2 đặc sản!)" : ""}`,
        "ok",
      );
    },
    onError: (err: unknown) => {
      const msg = (err as { response?: { data?: { error?: string } } })?.response?.data?.error || "Chưa đóng góp được nông sản.";
      onToast(msg, "warn");
    },
  });

  const claimMut = useMutation({
    mutationFn: (tier: 1 | 2 | 3) =>
      api
        .post<
          IslandBundle & {
            ok: boolean;
            coinsAwarded: number;
            tokensAwarded: number;
            fertilizerAwarded: number;
            event: WorldEventData;
          }
        >(`/projects/${projectId}/events/claim/${tier}`)
        .then((r) => r.data),
    onSuccess: (res, tier) => {
      if (res.event) {
        qc.setQueryData<WorldEventData>(["project-festival-event", projectId], res.event);
      }
      if (res.island) onBundleUpdate(res);
      const parts: string[] = [];
      if (res.coinsAwarded > 0) parts.push(`+${res.coinsAwarded} Xu`);
      if (res.tokensAwarded > 0) parts.push(`+${res.tokensAwarded} Token`);
      if (res.fertilizerAwarded > 0) parts.push(`+${res.fertilizerAwarded} Phân bón`);
      onToast(`Đã nhận thưởng Mốc ${tier}: ${parts.join(" · ") || "Thành công!"}`, "ok");
    },
    onError: (err: unknown) => {
      const msg = (err as { response?: { data?: { error?: string } } })?.response?.data?.error || "Chưa nhận được thưởng mốc này.";
      onToast(msg, "warn");
    },
  });

  const triggerMut = useMutation({
    mutationFn: (eventId: string) =>
      api
        .post<{ ok: boolean; event: WorldEventData }>(`/projects/${projectId}/events/trigger`, { eventId })
        .then((r) => r.data),
    onSuccess: (res) => {
      if (res.event) {
        qc.setQueryData<WorldEventData>(["project-festival-event", projectId], res.event);
        onToast(`Đã kích hoạt lễ hội "${res.event.name}"!`, "ok");
      }
    },
    onError: (err: unknown) => {
      const msg = (err as { response?: { data?: { error?: string } } })?.response?.data?.error || "Không chuyển được lễ hội.";
      onToast(msg, "warn");
    },
  });

  const maxTarget = useMemo(() => {
    if (!event || event.milestones.length === 0) return 1800;
    return Math.max(...event.milestones.map((m) => m.targetPoints), 1);
  }, [event]);

  const progressPct = event ? Math.min(100, Math.round((event.totalClassPoints / maxTarget) * 100)) : 0;
  const inv = event?.inventory ?? {};
  const selectedStock = inv[String(selectedSpecies)] ?? 0;
  const clampedQty = Math.max(1, Math.min(Math.max(1, selectedStock), qty));
  const selectedRate = rateMap.get(selectedSpecies);
  const previewPoints = (selectedRate?.pointsPerUnit ?? 0) * (selectedStock > 0 ? clampedQty : 0);
  const previewCoins = (selectedRate?.coinsPerUnit ?? 0) * (selectedStock > 0 ? clampedQty : 0);
  const bonusSpecies = event ? theme.species[event.bonusSpeciesId] : null;
  const countdownText = event ? formatTimeRemaining(event.endsAt, nowMs) : "";

  return (
    <StorybookModal
      awning="market"
      spriteSrc={spriteFailed ? undefined : FESTIVAL_SPRITE}
      icon={<PartyPopper className="size-5" aria-hidden="true" />}
      title={event ? `${event.emoji} ${event.name}` : "Lễ Hội Hợp Tác Cả Lớp"}
      subtitle={event ? event.tagline : "Chung tay chạy Bot & đóng góp nông sản để mở rương thưởng cả lớp!"}
      closeLabel="Đóng lễ hội"
      maxWidthClass="max-w-3xl"
      maxHeightClass="max-h-[90vh]"
      modalProps={{ "data-festival-modal": true }}
      headerRight={
        event && (
          <div className="hidden items-center gap-1.5 sm:flex">
            <span className="inline-flex items-center gap-1 rounded-full border-2 border-[#3a2110] bg-gradient-to-b from-[#ffe28a] to-[#e9a52b] px-2.5 py-0.5 text-[11px] font-black text-[#3a2110] shadow-[0_2px_0_#3a2110]">
              <Clock className="size-3" aria-hidden="true" />
              {countdownText}
            </span>
          </div>
        )
      }
      onClose={onClose}
    >
      <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-5">
        {q.isPending ? (
          <div className="flex items-center justify-center py-14 text-xs font-bold text-[var(--sb-muted)]">
            <Loader2 className="mr-2 size-4 animate-spin" /> Đang mở Quảng trường Lễ Hội...
          </div>
        ) : q.isError || !event ? (
          <div className="sb-well rounded-2xl p-6 text-center text-xs font-bold text-rose-700 dark:text-rose-300">
            Không tải được dữ liệu Lễ Hội lúc này. Thử mở lại sau nhé!
          </div>
        ) : (
          <div className="space-y-4">
            {/* 1. Active Festival Banner + Shared Class Milestone Bar */}
            <div className="sb-card relative overflow-hidden rounded-2xl p-4">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 top-0 h-1.5"
                style={{ backgroundColor: event.accent || "#d97706" }}
              />
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="inline-flex items-center gap-1 rounded-full border border-[#3a2110]/30 bg-amber-400/25 px-2.5 py-0.5 text-[10.5px] font-black text-[var(--sb-ink)]">
                      <Users className="size-3" aria-hidden="true" />
                      {event.participantCount} bạn cùng góp
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full border border-[#3a2110]/25 bg-[var(--sb-well)] px-2.5 py-0.5 text-[10.5px] font-extrabold text-[var(--sb-muted)] sm:hidden">
                      <Clock className="size-3" aria-hidden="true" />
                      {countdownText}
                    </span>
                    {event.source === "teacher" && (
                      <span className="rounded-full border border-rose-700/35 bg-rose-500/15 px-2 py-0.5 text-[10px] font-black text-rose-800 dark:text-rose-200">
                        {event.triggeredByName ? `GV ${event.triggeredByName} mở` : "Sự kiện đặc biệt"}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-baseline gap-2 pt-0.5">
                    <span className="text-2xl font-black tabular-nums text-[var(--sb-ink)]">
                      {event.totalClassPoints.toLocaleString("vi-VN")}
                    </span>
                    <span className="text-xs font-extrabold text-[var(--sb-muted)]">
                      / {maxTarget.toLocaleString("vi-VN")} điểm toàn lớp
                    </span>
                  </div>
                </div>

                {/* Personal Contribution + Bonus Crop Pill */}
                <div className="flex flex-wrap items-center gap-2">
                  {bonusSpecies && (
                    <div className="flex items-center gap-1.5 rounded-xl border-2 border-[#d98a1c] bg-amber-400/20 px-2.5 py-1.5">
                      <img
                        src={bonusSpecies.sprite}
                        alt={bonusSpecies.name}
                        draggable={false}
                        className="size-6 object-contain drop-shadow-sm"
                      />
                      <div className="leading-tight">
                        <div className="text-[9.5px] font-black uppercase tracking-wide text-[#9e5415] dark:text-[#ffd466]">
                          Đặc sản ×2 điểm
                        </div>
                        <div className="text-[11px] font-black text-[var(--sb-ink)]">{bonusSpecies.name}</div>
                      </div>
                    </div>
                  )}
                  <div className="sb-well rounded-xl px-3 py-1.5 text-right">
                    <div className="text-[9.5px] font-extrabold uppercase tracking-wide text-[var(--sb-subtle)]">
                      Đóng góp của bạn
                    </div>
                    <div className="font-mono text-xs font-black tabular-nums text-[var(--sb-ink)]">
                      {event.myPoints} điểm · {event.myDonatedCrops} quả
                    </div>
                  </div>
                </div>
              </div>

              {/* Shared Class Progress Bar spanning Milestones 1..3 */}
              <div className="mt-3.5 space-y-1.5">
                <div className="relative h-4 overflow-hidden rounded-full border-2 border-[#3a2110]/40 bg-[var(--sb-well)] shadow-inner">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[#f59e0b] via-[#fbbf24] to-[#22c55e] transition-all duration-500"
                    style={{ width: `${progressPct}%` }}
                  />
                  {event.milestones.map((m) => {
                    const pinPct = Math.min(98, Math.max(4, Math.round((m.targetPoints / maxTarget) * 100)));
                    return (
                      <div
                        key={m.tier}
                        title={`Mốc ${m.tier}: ${m.targetPoints} điểm`}
                        className="pointer-events-none absolute top-0 bottom-0 w-0.5 bg-[#3a2110]/45"
                        style={{ left: `${pinPct}%` }}
                      />
                    );
                  })}
                </div>
                <div className="flex items-center justify-between text-[10px] font-extrabold text-[var(--sb-subtle)]">
                  <span>0đ</span>
                  {event.milestones.map((m) => (
                    <span
                      key={m.tier}
                      className={cn(
                        "tabular-nums",
                        m.reached && "font-black text-emerald-700 dark:text-emerald-300",
                      )}
                    >
                      Mốc {m.tier}: {m.targetPoints}đ
                    </span>
                  ))}
                </div>
              </div>

              {/* 3 Milestone Reward Cards */}
              <div className="mt-3.5 grid gap-2.5 sm:grid-cols-3">
                {event.milestones.map((m) => {
                  const claiming = claimMut.isPending && claimMut.variables === m.tier;
                  const needMore = Math.max(0, m.targetPoints - event.totalClassPoints);
                  return (
                    <div
                      key={m.tier}
                      data-festival-milestone={m.tier}
                      className={cn(
                        "flex flex-col justify-between gap-2.5 rounded-2xl border-2 p-3 transition-all",
                        m.claimed
                          ? "border-emerald-700/40 bg-emerald-500/10"
                          : m.canClaim
                            ? "border-[#d98a1c] bg-amber-400/20 shadow-[0_2px_0_#8a4b0b]"
                            : "border-[var(--sb-border)] bg-[var(--sb-well)]",
                      )}
                    >
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="inline-flex items-center gap-1 rounded-md bg-[#3a2110] px-1.5 py-0.5 font-mono text-[10px] font-black text-[#ffe9a8]">
                            <Gift className="size-3" aria-hidden="true" />
                            Mốc {m.tier}
                          </span>
                          <span className="font-mono text-[10.5px] font-black tabular-nums text-[var(--sb-muted)]">
                            {m.targetPoints}đ
                          </span>
                        </div>
                        <div className="text-xs font-black text-[var(--sb-ink)]">{m.title}</div>
                        <div className="flex flex-wrap gap-1 pt-0.5 text-[10px] font-black">
                          {m.coins > 0 && (
                            <span className="rounded-md border border-amber-700/30 bg-amber-400/20 px-1.5 py-0.5 text-amber-900 dark:text-amber-200">
                              +{m.coins} Xu
                            </span>
                          )}
                          {m.tokens > 0 && (
                            <span className="rounded-md border border-sky-700/30 bg-sky-500/15 px-1.5 py-0.5 text-sky-900 dark:text-sky-200">
                              +{m.tokens} Token
                            </span>
                          )}
                          {m.fertilizer > 0 && (
                            <span className="rounded-md border border-emerald-700/30 bg-emerald-500/15 px-1.5 py-0.5 text-emerald-900 dark:text-emerald-200">
                              +{m.fertilizer} Phân bón
                            </span>
                          )}
                        </div>
                      </div>

                      {m.claimed ? (
                        <div className="inline-flex h-8 items-center justify-center gap-1 rounded-xl border border-emerald-700/35 bg-emerald-500/15 text-[11px] font-black text-emerald-800 dark:text-emerald-200">
                          <CheckCircle2 className="size-3.5" aria-hidden="true" />
                          Đã nhận
                        </div>
                      ) : m.canClaim ? (
                        <button
                          type="button"
                          data-claim-event-tier={m.tier}
                          disabled={claimMut.isPending}
                          onClick={() => claimMut.mutate(m.tier)}
                          className="sb-btn sb-btn-gold h-8 w-full text-[11px]"
                        >
                          {claiming ? <Loader2 className="size-3.5 animate-spin" /> : <Gift className="size-3.5" />}
                          Nhận thưởng
                        </button>
                      ) : m.reached ? (
                        <div className="rounded-xl border border-amber-700/30 bg-amber-400/15 px-2 py-1.5 text-center text-[10px] font-extrabold text-[var(--sb-muted)]">
                          Góp ≥ 1 điểm để mở khóa nhận
                        </div>
                      ) : (
                        <div className="inline-flex h-8 items-center justify-center gap-1 rounded-xl border border-[var(--sb-border)] bg-[var(--sb-card)] text-[10.5px] font-extrabold text-[var(--sb-subtle)]">
                          <Lock className="size-3" aria-hidden="true" />
                          Thiếu {needMore}đ
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* 2. Đóng góp nông sản Panel — interactive illustrated crop cards */}
            <div className="sb-well space-y-3 rounded-2xl p-3.5 sm:p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-black text-[var(--sb-ink)]">
                  <HeartHandshake className="size-4 text-[#b2452b] dark:text-[#f59c7e]" aria-hidden="true" />
                  <span>Đóng góp nông sản vào Lễ Hội</span>
                </div>
                <span className="text-[10.5px] font-semibold text-[var(--sb-muted)]">
                  Mọi nông sản góp đều nhận điểm cả lớp + thưởng Xu ngay!
                </span>
              </div>

              {/* 5 Clickable Illustrated Crop Cards */}
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                {SPECIES_IDS.map((id) => {
                  const sp = theme.species[id];
                  const rate = rateMap.get(id);
                  const cnt = inv[String(id)] ?? 0;
                  const isBonus = Boolean(rate?.isBonus ?? event.bonusSpeciesId === id);
                  const selected = selectedSpecies === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      data-festival-crop-card={id}
                      onClick={() => {
                        setSelectedSpecies(id);
                        setQty((cur) => Math.max(1, Math.min(Math.max(1, cnt), cur)));
                      }}
                      className={cn(
                        "relative flex flex-col items-center gap-1 rounded-2xl border-2 px-2 py-2.5 text-center transition-all",
                        selected
                          ? "border-[#3a2110] bg-gradient-to-b from-[#fff3cf] to-[#f7d887] text-[#3a2110] shadow-[0_3px_0_#8a4b0b] -translate-y-0.5"
                          : isBonus
                            ? "border-[#d98a1c] bg-[var(--sb-card)] text-[var(--sb-ink)] hover:bg-[var(--sb-card-hover)]"
                            : "border-[var(--sb-border)] bg-[var(--sb-card)] text-[var(--sb-ink)] hover:bg-[var(--sb-card-hover)]",
                        cnt === 0 && !selected && "opacity-65",
                      )}
                    >
                      {isBonus && (
                        <span className="absolute -top-2 right-1.5 rounded-full border border-[#3a2110] bg-gradient-to-b from-[#ffd466] to-[#f1a825] px-1.5 py-px text-[9px] font-black text-[#3a2110] shadow-sm">
                          ×2 điểm
                        </span>
                      )}
                      <div className={cn("grid size-10 place-items-center rounded-xl", selected ? "bg-[#3a2110]/10" : "bg-black/5 dark:bg-white/5")}>
                        {sp && <img src={sp.sprite} alt={sp.name} draggable={false} className="size-9 object-contain drop-shadow-sm" />}
                      </div>
                      <span
                        className={cn(
                          "w-full truncate text-[11px] font-black leading-tight",
                          selected ? "text-[#3a2110]" : "text-[var(--sb-ink)]",
                        )}
                      >
                        {rate?.name ?? sp?.name ?? `#${id}`}
                      </span>
                      <span
                        className={cn(
                          "font-mono text-[9.5px] font-extrabold",
                          selected ? "text-[#6b340a]" : "text-[#9e5415] dark:text-[#ffd466]",
                        )}
                      >
                        +{rate?.pointsPerUnit ?? 0}đ · +{rate?.coinsPerUnit ?? 0} Xu
                      </span>
                      <span
                        className={cn(
                          "rounded-full px-1.5 py-px font-mono text-[9.5px] font-black leading-none",
                          cnt > 0
                            ? selected
                              ? "bg-[#3a2110] text-[#ffe9a8]"
                              : "bg-emerald-600/15 text-emerald-800 dark:bg-emerald-400/20 dark:text-emerald-200"
                            : selected
                              ? "bg-[#3a2110]/15 text-[#5c3214]"
                              : "bg-black/10 dark:bg-white/10 text-[var(--sb-subtle)]",
                        )}
                      >
                        kho: {cnt}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Quantity Stepper + Donate Submit */}
              <div className="flex flex-wrap items-end justify-between gap-3 pt-1">
                <div className="space-y-1">
                  <span className="block text-[10.5px] font-extrabold text-[var(--sb-muted)]">
                    Số lượng đóng góp ({theme.species[selectedSpecies]?.name ?? `#${selectedSpecies}`})
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      aria-label="Giảm số lượng góp"
                      disabled={selectedStock <= 0 || clampedQty <= 1}
                      onClick={() => setQty((v) => Math.max(1, v - 1))}
                      className="sb-card grid size-8 place-items-center rounded-lg text-[var(--sb-ink)] hover:bg-[var(--sb-card-hover)] disabled:opacity-45"
                    >
                      <Minus className="size-3.5" />
                    </button>
                    <input
                      data-slot="storybook"
                      type="number"
                      aria-label="Số lượng nông sản góp"
                      min={1}
                      max={Math.max(1, selectedStock)}
                      value={selectedStock > 0 ? clampedQty : 0}
                      disabled={selectedStock <= 0}
                      onChange={(e) => {
                        const val = Number.parseInt(e.target.value, 10);
                        setQty(Number.isFinite(val) ? Math.max(1, Math.min(Math.max(1, selectedStock), val)) : 1);
                      }}
                      className="sb-input h-8 w-14 rounded-lg text-center font-mono text-xs font-black tabular-nums disabled:opacity-50"
                    />
                    <button
                      type="button"
                      aria-label="Tăng số lượng góp"
                      disabled={selectedStock <= 0 || clampedQty >= selectedStock}
                      onClick={() => setQty((v) => Math.min(Math.max(1, selectedStock), v + 1))}
                      className="sb-card grid size-8 place-items-center rounded-lg text-[var(--sb-ink)] hover:bg-[var(--sb-card-hover)] disabled:opacity-45"
                    >
                      <Plus className="size-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={selectedStock <= 0}
                      onClick={() => setQty(Math.max(1, selectedStock))}
                      className="sb-card h-8 rounded-lg px-2.5 text-[10.5px] font-black text-[var(--sb-muted)] hover:text-[var(--sb-ink)] disabled:opacity-45"
                    >
                      Max
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  {selectedStock > 0 ? (
                    <div className="text-right text-[11px] font-black">
                      <div className="text-emerald-800 dark:text-emerald-300">+{previewPoints} điểm lớp</div>
                      <div className="inline-flex items-center gap-0.5 text-amber-800 dark:text-amber-300">
                        <Coins className="size-3" aria-hidden="true" />+{previewCoins} Xu
                      </div>
                    </div>
                  ) : (
                    <span className="text-[11px] font-semibold text-[var(--sb-subtle)]">
                      Chưa có loại này trong kho — hãy chạy Bot thu hoạch thêm nhé!
                    </span>
                  )}
                  <button
                    type="button"
                    data-event-donate-btn
                    disabled={donateMut.isPending || selectedStock <= 0}
                    onClick={() => donateMut.mutate({ speciesId: selectedSpecies, donateQty: clampedQty })}
                    className="sb-btn sb-btn-gold h-9 px-4 text-xs"
                  >
                    {donateMut.isPending ? <Loader2 className="size-3.5 animate-spin" /> : <Sparkles className="size-3.5" />}
                    Góp vào Lễ Hội
                  </button>
                </div>
              </div>
            </div>

            {/* 3. Bảng Vàng Cả Lớp */}
            <div className="sb-card rounded-2xl p-3.5 sm:p-4">
              <div className="mb-2.5 flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-black text-[var(--sb-ink)]">
                  <Trophy className="size-4 text-amber-600 dark:text-amber-300" aria-hidden="true" />
                  <span>Bảng Vàng Cả Lớp</span>
                </div>
                <span className="text-[10.5px] font-bold text-[var(--sb-subtle)]">
                  Chạy Bot, tưới bạn, xay máy &amp; góp nông sản đều cộng điểm!
                </span>
              </div>

              {event.topContributors.length === 0 ? (
                <div className="sb-well rounded-xl px-4 py-5 text-center text-xs font-semibold text-[var(--sb-muted)]">
                  Chưa có đóng góp nào trong tuần này — hãy là người mở màn cho cả lớp nhé!
                </div>
              ) : (
                <ul className="space-y-1.5">
                  {event.topContributors.map((c) => {
                    const rankBadge =
                      c.rank === 1
                        ? "border-amber-600 bg-amber-400/30 text-amber-900 dark:text-amber-200"
                        : c.rank === 2
                          ? "border-slate-500/50 bg-slate-400/20 text-[var(--sb-ink)]"
                          : c.rank === 3
                            ? "border-orange-700/45 bg-orange-500/20 text-orange-900 dark:text-orange-200"
                            : "border-[var(--sb-border)] bg-[var(--sb-well)] text-[var(--sb-muted)]";
                    return (
                      <li
                        key={c.userId}
                        className="flex items-center justify-between gap-2.5 rounded-xl border border-[var(--sb-border)] bg-[var(--sb-well)] px-3 py-2 text-xs"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span
                            className={cn(
                              "grid size-6 shrink-0 place-items-center rounded-lg border font-mono text-[10.5px] font-black tabular-nums",
                              rankBadge,
                            )}
                          >
                            #{c.rank}
                          </span>
                          <StudentAvatar
                            fullName={c.displayName}
                            avatarUrl={c.avatarUrl}
                            mascotId={c.selectedMascot}
                            size="sm"
                            showName={false}
                            clickable={false}
                          />
                          <span className="truncate font-black text-[var(--sb-ink)]">{c.displayName}</span>
                        </div>
                        <div className="flex shrink-0 items-center gap-2.5 text-[11px]">
                          {c.donatedCrops > 0 && (
                            <span className="hidden font-semibold text-[var(--sb-subtle)] sm:inline">
                              {c.donatedCrops} nông sản
                            </span>
                          )}
                          <span className="rounded-lg border border-amber-700/30 bg-amber-400/20 px-2 py-0.5 font-mono font-black tabular-nums text-[var(--sb-ink)]">
                            {c.points}đ
                          </span>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            {/* 4. Staff-Only 1-Click Festival Switcher */}
            {isStaff && event.catalog.length > 0 && (
              <div className="sb-well space-y-2 rounded-2xl p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wide text-[var(--sb-muted)]">
                    <Wand2 className="size-3.5" aria-hidden="true" />
                    Giáo viên đổi nhanh Lễ Hội (1-click)
                  </span>
                  {triggerMut.isPending && <Loader2 className="size-3.5 animate-spin text-[var(--sb-muted)]" />}
                </div>
                <div className="grid gap-2 sm:grid-cols-2">
                  {event.catalog.map((cat) => {
                    const active = cat.id === event.id;
                    const sp = theme.species[cat.bonusSpeciesId];
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        data-trigger-festival={cat.id}
                        disabled={triggerMut.isPending}
                        onClick={() => triggerMut.mutate(cat.id)}
                        className={cn(
                          "sb-card flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-left transition-all hover:bg-[var(--sb-card-hover)]",
                          active && "border-[#d98a1c] bg-amber-400/20",
                        )}
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <span className="text-lg leading-none">{cat.emoji}</span>
                          <div className="min-w-0">
                            <div className="truncate text-xs font-black text-[var(--sb-ink)]">{cat.name}</div>
                            <div className="truncate text-[10px] font-semibold text-[var(--sb-muted)]">
                              Đặc sản ×2: {sp?.name ?? `#${cat.bonusSpeciesId}`}
                            </div>
                          </div>
                        </div>
                        <span
                          className={cn(
                            "shrink-0 rounded-lg px-2 py-0.5 text-[10px] font-black",
                            active
                              ? "bg-[#3a2110] text-[#ffe9a8]"
                              : "border border-[var(--sb-border)] bg-[var(--sb-well)] text-[var(--sb-muted)]",
                          )}
                        >
                          {active ? "Đang bật" : "Kích hoạt"}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </StorybookModal>
  );
}
