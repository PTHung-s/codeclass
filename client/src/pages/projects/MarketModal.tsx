import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeftRight, CheckCircle2, Coins, Flame, Loader2, Lock, Minus, PackageCheck, Plus, ShoppingBag, Store, Trash2 } from "lucide-react";
import api from "../../lib/api";
import { cn } from "../../lib/utils";
import { StorybookCoinBadge, StorybookEmptyState, StorybookModal } from "./StorybookModal";
import type { GridThemePack } from "./themePacks";
import type { IslandBundle, MarketData } from "./types";

const SPECIES_IDS = [1, 2, 3, 4, 5] as const;

export function MarketModal({
  projectId,
  theme,
  onBundleUpdate,
  onToast,
  onClose,
}: {
  projectId: string;
  theme: GridThemePack;
  onBundleUpdate: (bundle: IslandBundle) => void;
  onToast: (text: string, tone?: "ok" | "warn") => void;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const [tab, setTab] = useState<"market" | "trade" | "mine">("market");
  const [sellSpecies, setSellSpecies] = useState(1);
  const [sellQty, setSellQty] = useState(1);
  const [sellPrice, setSellPrice] = useState(12);
  const [offerSpecies, setOfferSpecies] = useState(1);
  const [offerQty, setOfferQty] = useState(1);
  const [wantSpecies, setWantSpecies] = useState(2);
  const [wantQty, setWantQty] = useState(1);
  const [targetUserId, setTargetUserId] = useState("");

  const q = useQuery({
    queryKey: ["project-market", projectId],
    queryFn: () => api.get<MarketData>(`/projects/${projectId}/market`).then((r) => r.data),
  });

  const bandMap = useMemo(() => {
    const m = new Map<number, { refPrice: number; minPrice: number; maxPrice: number }>();
    for (const b of q.data?.priceBands ?? []) m.set(b.speciesId, b);
    return m;
  }, [q.data?.priceBands]);

  const curBand = bandMap.get(sellSpecies) ?? { refPrice: 12, minPrice: 8, maxPrice: 16 };
  const clampedPrice = Math.max(curBand.minPrice, Math.min(curBand.maxPrice, sellPrice));
  const priceDiffPct = curBand.refPrice > 0 ? Math.round(((clampedPrice - curBand.refPrice) / curBand.refPrice) * 100) : 0;

  const inv = q.data?.inventory ?? {};
  const unlockedSet = useMemo(() => new Set(q.data?.unlockedVariants ?? [1, 2, 3, 4, 5]), [q.data?.unlockedVariants]);
  const sellStock = inv[String(sellSpecies)] ?? 0;
  const offerStock = inv[String(offerSpecies)] ?? 0;
  const offerRefPrice = bandMap.get(offerSpecies)?.refPrice ?? 12;
  const wantRefPrice = bandMap.get(wantSpecies)?.refPrice ?? 12;
  const offerTotalVal = offerQty * offerRefPrice;
  const wantTotalVal = wantQty * wantRefPrice;
  const tradeParityOk = offerTotalVal >= wantTotalVal * 0.7 && offerTotalVal <= wantTotalVal * 1.3;
  const tradeSpeciesUnlocked = unlockedSet.has(offerSpecies) && unlockedSet.has(wantSpecies);

  const syncAfter = (bundle?: IslandBundle) => {
    if (bundle?.island) onBundleUpdate(bundle);
    void qc.invalidateQueries({ queryKey: ["project-market", projectId] });
  };

  const actMut = useMutation({
    mutationFn: async (fn: () => Promise<IslandBundle & { ok?: boolean }>) => fn(),
    onSuccess: (res) => {
      syncAfter(res);
    },
    onError: (err: unknown) => {
      const msg = (err as { response?: { data?: { error?: string } } })?.response?.data?.error || "Giao dịch chưa thực hiện được.";
      onToast(msg, "warn");
    },
  });

  const myCount = (q.data?.myListings.length ?? 0) + (q.data?.myTrades.length ?? 0);

  return (
    <StorybookModal
      awning="market"
      spriteSrc="/projects/sunlit-harvest/world/market-stall.webp"
      title="Chợ Phiên & Trao Đổi 1-1"
      subtitle="Chỉ dùng Xu Mùa Màng (±30% giá gốc) — không chuyển Token web"
      closeLabel="Đóng chợ phiên"
      maxWidthClass="max-w-3xl"
      modalProps={{ "data-market-modal": true }}
      headerRight={<StorybookCoinBadge coins={q.data?.coins ?? 0} />}
      onClose={onClose}
    >
      {/* Ribbon Tabs + Compact Inventory Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-[var(--sb-border)] bg-[var(--sb-well)] px-4 py-2.5 sm:px-5">
        <div className="flex flex-wrap gap-1.5">
          {[
            { id: "market" as const, label: `Sàn Chợ (${q.data?.listings.length ?? 0})`, icon: ShoppingBag },
            { id: "trade" as const, label: `Đổi 1-1 (${q.data?.trades.length ?? 0})`, icon: ArrowLeftRight },
            { id: "mine" as const, label: `Quầy của tôi (${myCount})`, icon: Store },
          ].map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                data-market-tab={t.id}
                onClick={() => setTab(t.id)}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-xl border-2 px-3 py-1.5 text-xs font-black transition-all",
                  active
                    ? "border-[#3a2110] bg-gradient-to-b from-[#d9694a] to-[#b2452b] text-[#fff8e7] shadow-[0_2px_0_#3a2110]"
                    : "border-[var(--sb-border)] bg-[var(--sb-card)] text-[var(--sb-muted)] hover:text-[var(--sb-ink)]",
                )}
              >
                <Icon className="size-3.5" aria-hidden="true" />
                {t.label}
              </button>
            );
          })}
        </div>

        {/* Compact Inventory Counter Strip */}
        <div className="hidden items-center gap-1.5 rounded-xl border border-[var(--sb-border)] bg-[var(--sb-card)] px-2.5 py-1 sm:flex">
          <span className="mr-0.5 text-[10px] font-black uppercase tracking-wide text-[var(--sb-subtle)]">Kho:</span>
          {SPECIES_IDS.map((id) => {
            const sp = theme.species[id];
            const cnt = inv[String(id)] ?? 0;
            return (
              <span
                key={id}
                title={`${sp?.name}: ${cnt}`}
                className={cn(
                  "inline-flex items-center gap-0.5 font-mono text-[11px] font-black tabular-nums",
                  cnt > 0 ? "text-[var(--sb-ink)]" : "text-[var(--sb-subtle)] opacity-55",
                )}
              >
                {sp && <img src={sp.sprite} alt={sp.name} draggable={false} className="size-4 object-contain" />}
                {cnt}
              </span>
            );
          })}
        </div>
      </div>

      {/* Scrollable Body */}
      <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-5">
        {q.isPending ? (
          <div className="flex items-center justify-center py-12 text-xs font-bold text-[var(--sb-muted)]">
            <Loader2 className="mr-2 size-4 animate-spin" /> Đang bày sạp chợ...
          </div>
        ) : tab === "market" ? (
          <div className="space-y-4">
            {/* Daily Hot Crop Banner (+30% harvest Xu) */}
            {q.data?.hotCrop && (() => {
              const hc = q.data.hotCrop;
              const hsp = theme.species[hc.speciesId];
              return (
                <div
                  data-hot-crop-banner
                  className="sb-card flex flex-wrap items-center justify-between gap-3 rounded-2xl border-[#d98a1c] bg-amber-400/15 p-3"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <div className="grid size-11 shrink-0 place-items-center rounded-xl border-2 border-[#d98a1c] bg-[var(--sb-card)] p-1 shadow-sm">
                      {hsp && <img src={hsp.sprite} alt={hc.name} draggable={false} className="size-9 object-contain drop-shadow-sm" />}
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="inline-flex items-center gap-1 rounded-full bg-gradient-to-b from-[#e76c5d] to-[#c04438] px-2 py-0.5 text-[10px] font-black text-white shadow-sm">
                          <Flame className="size-3" aria-hidden="true" />
                          Sốt giá +{hc.bonusPct}% Xu
                        </span>
                        <span className="truncate text-xs font-black text-[var(--sb-ink)]">
                          Hôm nay: {hc.name}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[11px] font-semibold text-[var(--sb-muted)]">{hc.headline}</p>
                    </div>
                  </div>
                  <div className="shrink-0 rounded-xl border border-[var(--sb-border)] bg-[var(--sb-well)] px-2.5 py-1 text-right">
                    <div className="text-[9.5px] font-extrabold uppercase tracking-wide text-[var(--sb-subtle)]">Mẹo Code Bot</div>
                    <code className="font-mono text-[11px] font-black text-[#9e5415] dark:text-[#ffd466]">
                      hot_crop() == {hc.speciesId}
                    </code>
                  </div>
                </div>
              );
            })()}

            {/* 3 Daily NPC Merchant Standing Orders */}
            {q.data?.merchantOrders && q.data.merchantOrders.length > 0 && (
              <div data-merchant-orders className="sb-well space-y-2.5 rounded-2xl p-3.5 sm:p-4">
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <div className="flex items-center gap-1.5 text-xs font-black text-[var(--sb-ink)]">
                    <PackageCheck className="size-4 text-emerald-700 dark:text-emerald-300" aria-hidden="true" />
                    <span>Đơn Hàng Thương Lái Hôm Nay (3 đơn cố định)</span>
                  </div>
                  <span className="text-[10.5px] font-semibold text-[var(--sb-muted)]">
                    Giao đủ nông sản nhận ngay Xu, điểm Lễ Hội &amp; Phân bón!
                  </span>
                </div>
                <div className="grid gap-2.5 sm:grid-cols-3">
                  {q.data.merchantOrders.map((ord) => (
                    <div
                      key={ord.id}
                      className={cn(
                        "sb-card flex flex-col justify-between gap-2.5 rounded-2xl p-3",
                        ord.claimed && "border-emerald-700/40 bg-emerald-500/10 opacity-80",
                        !ord.claimed && ord.canFulfill && "border-[#d98a1c] bg-amber-400/15",
                      )}
                    >
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-1">
                          <span className="truncate text-xs font-black text-[var(--sb-ink)]">
                            {ord.emoji} {ord.title}
                          </span>
                        </div>
                        <div className="text-[10px] font-bold text-[var(--sb-subtle)]">{ord.npcName}</div>
                        <div className="flex flex-wrap gap-1 pt-0.5">
                          {ord.items.map((it) => {
                            const sp = theme.species[it.speciesId];
                            const owned = inv[String(it.speciesId)] ?? 0;
                            const enough = owned >= it.qty;
                            return (
                              <span
                                key={it.speciesId}
                                title={`${sp?.name ?? `#${it.speciesId}`}: có ${owned}/${it.qty}`}
                                className={cn(
                                  "inline-flex items-center gap-1 rounded-lg border px-1.5 py-0.5 font-mono text-[10px] font-black tabular-nums",
                                  enough
                                    ? "border-emerald-700/35 bg-emerald-500/15 text-emerald-900 dark:text-emerald-200"
                                    : "border-[var(--sb-border)] bg-[var(--sb-well)] text-[var(--sb-muted)]",
                                )}
                              >
                                {sp && <img src={sp.sprite} alt={sp.name} draggable={false} className="size-4 object-contain" />}
                                {owned}/{it.qty}
                              </span>
                            );
                          })}
                        </div>
                        <div className="flex flex-wrap gap-1 text-[9.5px] font-black">
                          <span className="rounded-md bg-[#3a2110] px-1.5 py-px text-[#ffe9a8]">+{ord.rewardCoins} Xu</span>
                          {ord.festivalPoints > 0 && (
                            <span className="rounded-md bg-orange-600/15 px-1.5 py-px text-orange-900 dark:bg-orange-400/20 dark:text-orange-200">
                              +{ord.festivalPoints}đ Lễ Hội
                            </span>
                          )}
                          {ord.bonusFertilizer > 0 && (
                            <span className="rounded-md bg-emerald-600/15 px-1.5 py-px text-emerald-900 dark:bg-emerald-400/20 dark:text-emerald-200">
                              +{ord.bonusFertilizer} Phân bón
                            </span>
                          )}
                        </div>
                      </div>

                      {ord.claimed ? (
                        <div className="inline-flex h-8 items-center justify-center gap-1 rounded-xl border border-emerald-700/35 bg-emerald-500/15 text-[11px] font-black text-emerald-800 dark:text-emerald-200">
                          <CheckCircle2 className="size-3.5" aria-hidden="true" />
                          Đã giao
                        </div>
                      ) : (
                        <button
                          type="button"
                          data-fulfill-order={ord.id}
                          disabled={actMut.isPending || !ord.canFulfill}
                          onClick={() =>
                            actMut.mutate(async () => {
                              const r = await api
                                .post<IslandBundle & { coinsEarned?: number; festivalPoints?: number; bonusFertilizer?: number }>(
                                  `/projects/${projectId}/market/orders/${ord.id}/fulfill`,
                                  {},
                                )
                                .then((d) => d.data);
                              void qc.invalidateQueries({ queryKey: ["project-festival-event", projectId] });
                              const extra = [
                                `+${r.coinsEarned ?? ord.rewardCoins} Xu`,
                                (r.festivalPoints ?? ord.festivalPoints) > 0 ? `+${r.festivalPoints ?? ord.festivalPoints}đ Lễ Hội` : "",
                                (r.bonusFertilizer ?? ord.bonusFertilizer) > 0 ? `+${r.bonusFertilizer ?? ord.bonusFertilizer} Phân bón` : "",
                              ].filter(Boolean);
                              onToast(`Đã giao "${ord.title}": ${extra.join(" · ")}!`, "ok");
                              return r;
                            })
                          }
                          className="sb-btn sb-btn-gold h-8 w-full text-[11px]"
                        >
                          Giao hàng ngay
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Quick Sell Illustrated Panel — ZERO native select elements! */}
            <div className="sb-well space-y-3 rounded-2xl p-3.5 sm:p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-black text-[var(--sb-ink)]">
                  <Store className="size-4 text-[#b2452b] dark:text-[#f59c7e]" aria-hidden="true" />
                  <span>Đăng bán nhanh (biên độ ±30%)</span>
                </div>
                <span className="rounded-full border border-[var(--sb-border)] bg-[var(--sb-card)] px-2.5 py-0.5 font-mono text-[10.5px] font-extrabold text-[var(--sb-muted)]">
                  Giá chuẩn: {curBand.refPrice} Xu · Kho đang chọn: {sellStock}
                </span>
              </div>

              {/* 5 Visual Crop Cards */}
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
                {SPECIES_IDS.map((id) => {
                  const sp = theme.species[id];
                  const cnt = inv[String(id)] ?? 0;
                  const unlocked = unlockedSet.has(id);
                  const selected = sellSpecies === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      data-sell-crop-card={id}
                      title={!unlocked && cnt === 0 ? "Chưa mở khóa giống cây này (Nâng cấp Hạt Giống)" : sp?.name}
                      onClick={() => {
                        setSellSpecies(id);
                        setSellPrice(bandMap.get(id)?.refPrice ?? 12);
                        setSellQty((cur) => Math.max(1, Math.min(Math.max(1, cnt), cur)));
                      }}
                      className={cn(
                        "relative flex flex-col items-center gap-1 rounded-2xl border-2 px-2 py-2 text-center transition-all",
                        selected
                          ? "border-[#3a2110] bg-gradient-to-b from-[#fff3cf] to-[#f7d887] text-[#3a2110] shadow-[0_3px_0_#8a4b0b] -translate-y-0.5"
                          : "border-[var(--sb-border)] bg-[var(--sb-card)] text-[var(--sb-ink)] hover:bg-[var(--sb-card-hover)]",
                        cnt === 0 && !selected && "opacity-60",
                      )}
                    >
                      {!unlocked && cnt === 0 && (
                        <Lock className="absolute right-1.5 top-1.5 size-3 text-[var(--sb-subtle)]" aria-hidden="true" />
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
                        {sp?.name ?? `#${id}`}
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

              {/* Quantity Stepper + Brass Price Slider + Submit */}
              <div className="grid gap-3 pt-1 lg:grid-cols-[auto_1fr_auto] lg:items-end">
                {/* Qty Stepper */}
                <div className="space-y-1">
                  <span className="block text-[10.5px] font-extrabold text-[var(--sb-muted)]">Số lượng</span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      aria-label="Giảm số lượng"
                      onClick={() => setSellQty((v) => Math.max(1, v - 1))}
                      className="sb-card grid size-8 place-items-center rounded-lg text-[var(--sb-ink)] hover:bg-[var(--sb-card-hover)]"
                    >
                      <Minus className="size-3.5" />
                    </button>
                    <input
                      data-slot="storybook"
                      type="number"
                      aria-label="Số lượng bán"
                      min={1}
                      max={99}
                      value={sellQty}
                      onChange={(e) => setSellQty(Math.max(1, Math.min(99, Number(e.target.value) || 1)))}
                      className="sb-input h-8 w-12 rounded-lg text-center font-mono text-xs font-black tabular-nums"
                    />
                    <button
                      type="button"
                      aria-label="Tăng số lượng"
                      onClick={() => setSellQty((v) => Math.min(99, v + 1))}
                      className="sb-card grid size-8 place-items-center rounded-lg text-[var(--sb-ink)] hover:bg-[var(--sb-card-hover)]"
                    >
                      <Plus className="size-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={sellStock < 1}
                      onClick={() => setSellQty(Math.max(1, Math.min(99, sellStock)))}
                      className="sb-card h-8 rounded-lg px-2 text-[10.5px] font-black text-[var(--sb-muted)] hover:text-[var(--sb-ink)] disabled:opacity-45"
                    >
                      Max
                    </button>
                  </div>
                </div>

                {/* Brass Price Slider */}
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-1 text-[10.5px] font-extrabold text-[var(--sb-muted)]">
                    <span>Giá/quả ({curBand.minPrice}–{curBand.maxPrice} Xu)</span>
                    <div className="flex items-center gap-1">
                      {[
                        { label: "-30%", val: curBand.minPrice },
                        { label: "Chuẩn", val: curBand.refPrice },
                        { label: "+30%", val: curBand.maxPrice },
                      ].map((p) => (
                        <button
                          key={p.label}
                          type="button"
                          onClick={() => setSellPrice(p.val)}
                          className={cn(
                            "rounded-md border px-1.5 py-px text-[9.5px] font-black transition-colors",
                            clampedPrice === p.val
                              ? "border-[#3a2110] bg-[#3a2110] text-[#ffe9a8]"
                              : "border-[var(--sb-border)] bg-[var(--sb-card)] text-[var(--sb-muted)] hover:text-[var(--sb-ink)]",
                          )}
                        >
                          {p.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="flex h-8 items-center gap-2">
                    <input
                      data-slot="storybook"
                      type="range"
                      aria-label="Thanh trượt giá bán mỗi quả"
                      min={curBand.minPrice}
                      max={curBand.maxPrice}
                      value={clampedPrice}
                      onChange={(e) => setSellPrice(Number(e.target.value) || curBand.refPrice)}
                      className="sb-range min-w-0 flex-1"
                    />
                    <input
                      data-slot="storybook"
                      type="number"
                      aria-label="Giá bán mỗi quả"
                      min={curBand.minPrice}
                      max={curBand.maxPrice}
                      value={clampedPrice}
                      onChange={(e) => setSellPrice(Number(e.target.value) || curBand.refPrice)}
                      className="sb-input h-8 w-14 rounded-lg text-center font-mono text-xs font-black tabular-nums"
                    />
                  </div>
                </div>

                {/* Submit Button */}
                <button
                  type="button"
                  data-market-sell-btn
                  disabled={actMut.isPending || sellStock < sellQty}
                  onClick={() =>
                    actMut.mutate(async () => {
                      const r = await api
                        .post<IslandBundle>(`/projects/${projectId}/market/listings`, {
                          speciesId: sellSpecies,
                          qty: sellQty,
                          unitPrice: clampedPrice,
                        })
                        .then((d) => d.data);
                      onToast("Đã đăng bán lên Chợ Phiên!", "ok");
                      return r;
                    })
                  }
                  className="sb-btn sb-btn-gold h-9 shrink-0 whitespace-nowrap px-4 text-xs"
                >
                  <Coins className="size-3.5" aria-hidden="true" />
                  <span>Đăng bán (+{sellQty * clampedPrice} Xu)</span>
                </button>
              </div>
              {priceDiffPct !== 0 && (
                <div className="text-right text-[10px] font-bold text-[var(--sb-muted)]">
                  Đang đặt {priceDiffPct > 0 ? `cao hơn giá chuẩn +${priceDiffPct}%` : `rẻ hơn giá chuẩn ${Math.abs(priceDiffPct)}%`}
                </div>
              )}
            </div>

            {/* Open Market Listings */}
            {(q.data?.listings ?? []).length === 0 ? (
              <StorybookEmptyState
                spriteSrc="/projects/sunlit-harvest/world/market-stall.webp"
                title="Chợ hôm nay còn thưa khách"
                subtitle="Chưa có sạp hàng nào từ bạn bè đang mở. Bạn có thể đăng bán nông sản dư ở trên để các bạn khác ghé mua!"
              />
            ) : (
              <div className="grid gap-2.5 sm:grid-cols-2">
                {q.data!.listings.map((l) => {
                  const sp = theme.species[l.speciesId];
                  const band = bandMap.get(l.speciesId);
                  const diff = band && band.refPrice > 0 ? Math.round(((l.unitPrice - band.refPrice) / band.refPrice) * 100) : 0;
                  const canAfford = (q.data?.coins ?? 0) >= l.totalPrice;
                  const unlocked = unlockedSet.has(l.speciesId);
                  return (
                    <div key={l.id} className="sb-card flex items-center justify-between gap-2.5 rounded-2xl p-3">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <div className="grid size-12 shrink-0 place-items-center rounded-xl border border-[var(--sb-border)] bg-[var(--sb-well)] p-1">
                          {sp && <img src={sp.sprite} alt={sp.name} draggable={false} className="size-full object-contain drop-shadow-sm" />}
                        </div>
                        <div className="min-w-0">
                          <div className="truncate text-xs font-black text-[var(--sb-ink)]">
                            ×{l.qty} {sp?.name ?? `#${l.speciesId}`}
                          </div>
                          <div className="truncate text-[10.5px] font-semibold text-[var(--sb-muted)]">
                            {l.sellerName} · {l.unitPrice} Xu/quả
                          </div>
                          <span
                            className={cn(
                              "mt-0.5 inline-block rounded-md px-1.5 py-px text-[9.5px] font-black",
                              diff < 0
                                ? "bg-emerald-600/15 text-emerald-800 dark:bg-emerald-400/20 dark:text-emerald-200"
                                : diff > 0
                                  ? "bg-amber-600/15 text-amber-800 dark:bg-amber-400/20 dark:text-amber-200"
                                  : "bg-black/10 text-[var(--sb-muted)]",
                            )}
                          >
                            {diff === 0 ? "Giá chuẩn" : diff < 0 ? `Rẻ hơn ${Math.abs(diff)}%` : `+${diff}%`}
                          </span>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={actMut.isPending || !canAfford || !unlocked}
                        title={!unlocked ? "Nâng cấp Hạt Giống để mua nông sản này!" : undefined}
                        onClick={() =>
                          actMut.mutate(async () => {
                            const r = await api.post<IslandBundle>(`/projects/${projectId}/market/listings/${l.id}/buy`, {}).then((d) => d.data);
                            onToast(`Đã mua ×${l.qty} ${sp?.name ?? ""}!`, "ok");
                            return r;
                          })
                        }
                        className="sb-btn sb-btn-green h-8 shrink-0 px-3 text-[11px] tabular-nums"
                      >
                        {unlocked ? (
                          <>
                            <Coins className="size-3" /> Mua · {l.totalPrice}
                          </>
                        ) : (
                          <>
                            <Lock className="size-3" /> Chưa mở giống
                          </>
                        )}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ) : tab === "trade" ? (
          <div className="space-y-4">
            {/* Dual-Tray Illustrated 1-1 Barter Builder — ZERO native select elements! */}
            <div className="sb-well space-y-3 rounded-2xl p-3.5 sm:p-4">
              <div className="flex items-center gap-1.5 text-xs font-black text-[var(--sb-ink)]">
                <ArrowLeftRight className="size-4 text-[#2a8fc4]" aria-hidden="true" />
                <span>Tạo lời mời đổi nông sản 1-1</span>
              </div>

              <div className="grid gap-3 md:grid-cols-[1fr_auto_1fr] md:items-center">
                {/* Offer Tray */}
                <div className="sb-card space-y-2 rounded-2xl p-3">
                  <div className="flex items-center justify-between text-[11px] font-black text-[var(--sb-ink)]">
                    <span>Đưa ra</span>
                    <span className="font-mono text-[10px] text-[var(--sb-muted)]">kho: {offerStock}</span>
                  </div>
                  <div className="grid grid-cols-5 gap-1">
                    {SPECIES_IDS.map((id) => {
                      const sp = theme.species[id];
                      const cnt = inv[String(id)] ?? 0;
                      const unlocked = unlockedSet.has(id);
                      const sel = offerSpecies === id;
                      return (
                        <button
                          key={id}
                          type="button"
                          disabled={!unlocked && cnt === 0}
                          title={!unlocked && cnt === 0 ? "Chưa mở khóa giống cây này (Nâng cấp Hạt Giống)" : `${sp?.name} (kho: ${cnt})`}
                          onClick={() => setOfferSpecies(id)}
                          className={cn(
                            "relative flex flex-col items-center rounded-xl border-2 p-1 transition-all",
                            sel
                              ? "border-[#3a2110] bg-gradient-to-b from-[#fff3cf] to-[#f7d887] text-[#3a2110] shadow-[0_2px_0_#8a4b0b]"
                              : "border-[var(--sb-border)] bg-[var(--sb-well)] text-[var(--sb-ink)] hover:bg-[var(--sb-card-hover)]",
                            !unlocked && cnt === 0 ? "cursor-not-allowed opacity-45" : cnt === 0 && !sel && "opacity-55",
                          )}
                        >
                          {!unlocked && cnt === 0 && (
                            <Lock className="absolute right-0.5 top-0.5 size-2.5 text-[var(--sb-subtle)]" aria-hidden="true" />
                          )}
                          {sp && <img src={sp.sprite} alt={sp.name} draggable={false} className="size-7 object-contain" />}
                          <span className={cn("font-mono text-[9px] font-black", sel ? "text-[#3a2110]" : "text-[var(--sb-ink)]")}>{cnt}</span>
                        </button>
                      );
                    })}
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-[11px] font-extrabold text-[var(--sb-muted)]">
                      {theme.species[offerSpecies]?.name}
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        aria-label="Giảm số lượng đưa ra"
                        onClick={() => setOfferQty((v) => Math.max(1, v - 1))}
                        className="sb-card grid size-7 place-items-center rounded-lg"
                      >
                        <Minus className="size-3" />
                      </button>
                      <input
                        data-slot="storybook"
                        type="number"
                        min={1}
                        max={99}
                        value={offerQty}
                        onChange={(e) => setOfferQty(Math.max(1, Math.min(99, Number(e.target.value) || 1)))}
                        className="sb-input h-7 w-11 rounded-lg text-center font-mono text-xs font-black"
                      />
                      <button
                        type="button"
                        aria-label="Tăng số lượng đưa ra"
                        onClick={() => setOfferQty((v) => Math.min(99, v + 1))}
                        className="sb-card grid size-7 place-items-center rounded-lg"
                      >
                        <Plus className="size-3" />
                      </button>
                    </div>
                  </div>
                </div>

                {/* Center Brass Medallion */}
                <div className="mx-auto grid size-10 place-items-center rounded-full border-2 border-[#3a2110] bg-gradient-to-b from-[#ffe28a] to-[#e9a52b] text-[#3a2110] shadow-[0_2px_0_#3a2110]">
                  <ArrowLeftRight className="size-4 stroke-[2.5]" />
                </div>

                {/* Want Tray */}
                <div className="sb-card space-y-2 rounded-2xl p-3">
                  <div className="flex items-center justify-between text-[11px] font-black text-[var(--sb-ink)]">
                    <span>Nhận về</span>
                    <span className="font-mono text-[10px] text-[var(--sb-muted)]">chọn 1 loại</span>
                  </div>
                  <div className="grid grid-cols-5 gap-1">
                    {SPECIES_IDS.map((id) => {
                      const sp = theme.species[id];
                      const unlocked = unlockedSet.has(id);
                      const sel = wantSpecies === id;
                      return (
                        <button
                          key={id}
                          type="button"
                          disabled={!unlocked}
                          title={!unlocked ? "Chưa mở khóa giống cây này (Nâng cấp Hạt Giống)" : sp?.name}
                          onClick={() => setWantSpecies(id)}
                          className={cn(
                            "relative flex flex-col items-center rounded-xl border-2 p-1 transition-all",
                            sel
                              ? "border-[#1d3c52] bg-gradient-to-b from-[#d8f3ff] to-[#98dcfa] text-[#102d42] shadow-[0_2px_0_#1b5b80]"
                              : "border-[var(--sb-border)] bg-[var(--sb-well)] hover:bg-[var(--sb-card-hover)]",
                            !unlocked && "cursor-not-allowed opacity-45",
                          )}
                        >
                          {!unlocked && (
                            <Lock className="absolute right-0.5 top-0.5 size-2.5 text-[var(--sb-subtle)]" aria-hidden="true" />
                          )}
                          {sp && <img src={sp.sprite} alt={sp.name} draggable={false} className="size-7 object-contain" />}
                          <span className={cn("font-mono text-[9px] font-black", sel ? "text-[#102d42]" : "text-[var(--sb-muted)]")}>#{id}</span>
                        </button>
                      );
                    })}
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-[11px] font-extrabold text-[var(--sb-muted)]">
                      {theme.species[wantSpecies]?.name}
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        aria-label="Giảm số lượng nhận về"
                        onClick={() => setWantQty((v) => Math.max(1, v - 1))}
                        className="sb-card grid size-7 place-items-center rounded-lg"
                      >
                        <Minus className="size-3" />
                      </button>
                      <input
                        data-slot="storybook"
                        type="number"
                        min={1}
                        max={99}
                        value={wantQty}
                        onChange={(e) => setWantQty(Math.max(1, Math.min(99, Number(e.target.value) || 1)))}
                        className="sb-input h-7 w-11 rounded-lg text-center font-mono text-xs font-black"
                      />
                      <button
                        type="button"
                        aria-label="Tăng số lượng nhận về"
                        onClick={() => setWantQty((v) => Math.min(99, v + 1))}
                        className="sb-card grid size-7 place-items-center rounded-lg"
                      >
                        <Plus className="size-3" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {/* Live ±30% Barter Parity Pill */}
              {offerSpecies !== wantSpecies && (
                <div
                  data-trade-parity-pill
                  data-parity-ok={tradeParityOk ? "true" : "false"}
                  className={cn(
                    "inline-flex flex-wrap items-center gap-1.5 rounded-xl border px-3 py-1.5 text-[11px] font-black",
                    tradeParityOk
                      ? "border-emerald-700/30 bg-emerald-500/15 text-emerald-900 dark:border-emerald-400/30 dark:bg-emerald-500/15 dark:text-emerald-200"
                      : "border-rose-700/30 bg-rose-500/15 text-rose-900 dark:border-rose-400/30 dark:bg-rose-500/15 dark:text-rose-200",
                  )}
                >
                  <span>
                    {tradeParityOk
                      ? `Tỷ giá hợp lệ: ${offerTotalVal} Xu ⇄ ${wantTotalVal} Xu (trong ±30%)`
                      : `Lệch tỷ giá: ${offerTotalVal} Xu ⇄ ${wantTotalVal} Xu — cần chênh tối đa ±30%`}
                  </span>
                </div>
              )}

              {/* Recipient Chip Strip + Submit */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
                  <span className="text-[10.5px] font-extrabold text-[var(--sb-muted)]">Gửi tới:</span>
                  <button
                    type="button"
                    onClick={() => setTargetUserId("")}
                    className={cn(
                      "rounded-full border px-2.5 py-1 text-[10.5px] font-black transition-colors",
                      targetUserId === ""
                        ? "border-[#3a2110] bg-[#3a2110] text-[#fff6e0]"
                        : "border-[var(--sb-border)] bg-[var(--sb-card)] text-[var(--sb-muted)] hover:text-[var(--sb-ink)]",
                    )}
                  >
                    Công khai cả lớp
                  </button>
                  {(q.data?.classmates ?? []).map((cm) => (
                    <button
                      key={cm.userId}
                      type="button"
                      onClick={() => setTargetUserId(cm.userId)}
                      className={cn(
                        "rounded-full border px-2.5 py-1 text-[10.5px] font-black transition-colors",
                        targetUserId === cm.userId
                          ? "border-[#1d3c52] bg-[#2a8fc4] text-white"
                          : "border-[var(--sb-border)] bg-[var(--sb-card)] text-[var(--sb-muted)] hover:text-[var(--sb-ink)]",
                      )}
                    >
                      {cm.displayName}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  data-trade-create-btn
                  disabled={actMut.isPending || offerSpecies === wantSpecies || offerStock < offerQty || !tradeParityOk || !tradeSpeciesUnlocked}
                  onClick={() =>
                    actMut.mutate(async () => {
                      const r = await api
                        .post<IslandBundle>(`/projects/${projectId}/market/trades`, {
                          offerSpeciesId: offerSpecies,
                          offerQty,
                          wantSpeciesId: wantSpecies,
                          wantQty,
                          targetUserId: targetUserId || undefined,
                        })
                        .then((d) => d.data);
                      onToast("Đã gửi lời mời trao đổi!", "ok");
                      return r;
                    })
                  }
                  className="sb-btn sb-btn-sky h-9 shrink-0 px-4 text-xs"
                >
                  Gửi lời mời
                </button>
              </div>
              {offerSpecies === wantSpecies && (
                <p className="text-[10.5px] font-bold text-rose-700 dark:text-rose-300">
                  Chọn 2 loại nông sản khác nhau để đổi nhé!
                </p>
              )}
            </div>

            {(q.data?.trades ?? []).length === 0 ? (
              <StorybookEmptyState
                spriteSrc="/projects/sunlit-harvest/sprites/prop-basket.webp"
                title="Chưa có lời mời đổi đồ nào"
                subtitle="Hãy rủ bạn bè trao đổi nông sản đặc sản để hoàn thành công thức Máy Xay nhanh hơn!"
              />
            ) : (
              <div className="space-y-2">
                {q.data!.trades.map((t) => {
                  const osp = theme.species[t.offerSpeciesId];
                  const wsp = theme.species[t.wantSpeciesId];
                  const canAccept = (inv[String(t.wantSpeciesId)] ?? 0) >= t.wantQty;
                  const offerUnlocked = unlockedSet.has(t.offerSpeciesId);
                  return (
                    <div key={t.id} className="sb-card flex flex-wrap items-center justify-between gap-2.5 rounded-2xl p-3">
                      <div className="flex flex-wrap items-center gap-2 text-xs font-black">
                        <span className="text-[var(--sb-muted)]">{t.senderName}:</span>
                        <span className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-700/30 bg-emerald-500/15 px-2.5 py-1 text-[var(--sb-ink)]">
                          {osp && <img src={osp.sprite} alt={osp.name} draggable={false} className="size-6 object-contain" />}
                          <span>×{t.offerQty} {osp?.name}</span>
                        </span>
                        <ArrowLeftRight className="size-4 text-[var(--sb-subtle)]" />
                        <span className="inline-flex items-center gap-1.5 rounded-xl border border-amber-700/30 bg-amber-500/15 px-2.5 py-1 text-[var(--sb-ink)]">
                          {wsp && <img src={wsp.sprite} alt={wsp.name} draggable={false} className="size-6 object-contain" />}
                          <span>×{t.wantQty} {wsp?.name}</span>
                        </span>
                        {t.targetName && (
                          <span className="rounded-full bg-[#3a2110] px-2 py-0.5 text-[10px] font-black text-[#ffe9a8]">
                            Riêng cho bạn
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        disabled={actMut.isPending || !canAccept || !offerUnlocked}
                        title={!offerUnlocked ? "Nâng cấp Hạt Giống để nhận nông sản này!" : undefined}
                        onClick={() =>
                          actMut.mutate(async () => {
                            const r = await api.post<IslandBundle>(`/projects/${projectId}/market/trades/${t.id}/accept`, {}).then((d) => d.data);
                            onToast("Trao đổi thành công!", "ok");
                            return r;
                          })
                        }
                        className="sb-btn sb-btn-sky h-8 shrink-0 px-3.5 text-[11px]"
                      >
                        {offerUnlocked ? (
                          "Đổi ngay"
                        ) : (
                          <>
                            <Lock className="size-3" /> Chưa mở giống
                          </>
                        )}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            <div className="space-y-2">
              <div className="text-xs font-black text-[var(--sb-muted)]">Đơn bán đang mở</div>
              {(q.data?.myListings ?? []).length === 0 ? (
                <div className="sb-well rounded-2xl px-4 py-5 text-center text-xs font-semibold text-[var(--sb-muted)]">
                  Chưa có đơn bán nào đang treo.
                </div>
              ) : (
                <div className="space-y-2">
                  {q.data!.myListings.map((l) => {
                    const sp = theme.species[l.speciesId];
                    return (
                      <div key={l.id} className="sb-card flex items-center justify-between gap-2 rounded-2xl px-3.5 py-2.5 text-xs">
                        <span className="inline-flex items-center gap-2 font-black text-[var(--sb-ink)]">
                          {sp && <img src={sp.sprite} alt={sp.name} draggable={false} className="size-7 object-contain" />}
                          ×{l.qty} {sp?.name} · {l.unitPrice} Xu/quả
                        </span>
                        <button
                          type="button"
                          disabled={actMut.isPending}
                          onClick={() =>
                            actMut.mutate(async () => {
                              const r = await api.post<IslandBundle>(`/projects/${projectId}/market/listings/${l.id}/cancel`, {}).then((d) => d.data);
                              onToast("Đã hủy & hoàn lại nông sản về kho!", "ok");
                              return r;
                            })
                          }
                          className="sb-btn sb-btn-rose h-7 px-2.5 text-[11px]"
                        >
                          <Trash2 className="size-3" /> Hủy
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="space-y-2">
              <div className="text-xs font-black text-[var(--sb-muted)]">Lời mời đổi đồ đã gửi</div>
              {(q.data?.myTrades ?? []).length === 0 ? (
                <div className="sb-well rounded-2xl px-4 py-5 text-center text-xs font-semibold text-[var(--sb-muted)]">
                  Chưa có lời mời đổi đồ nào đang chờ.
                </div>
              ) : (
                <div className="space-y-2">
                  {q.data!.myTrades.map((t) => {
                    const osp = theme.species[t.offerSpeciesId];
                    const wsp = theme.species[t.wantSpeciesId];
                    return (
                      <div key={t.id} className="sb-card flex items-center justify-between gap-2 rounded-2xl px-3.5 py-2.5 text-xs">
                        <span className="inline-flex flex-wrap items-center gap-1.5 font-black text-[var(--sb-ink)]">
                          {osp && <img src={osp.sprite} alt="" draggable={false} className="size-6 object-contain" />}
                          ×{t.offerQty} {osp?.name}
                          <ArrowLeftRight className="size-3.5 text-[var(--sb-subtle)]" />
                          {wsp && <img src={wsp.sprite} alt="" draggable={false} className="size-6 object-contain" />}
                          ×{t.wantQty} {wsp?.name}
                          {t.targetName && <span className="text-[10.5px] font-bold text-[var(--sb-muted)]">({t.targetName})</span>}
                        </span>
                        <button
                          type="button"
                          disabled={actMut.isPending}
                          onClick={() =>
                            actMut.mutate(async () => {
                              const r = await api.post<IslandBundle>(`/projects/${projectId}/market/trades/${t.id}/cancel`, {}).then((d) => d.data);
                              onToast("Đã hủy & hoàn lại đồ về kho!", "ok");
                              return r;
                            })
                          }
                          className="sb-btn sb-btn-rose h-7 px-2.5 text-[11px]"
                        >
                          <Trash2 className="size-3" /> Hủy
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </StorybookModal>
  );
}
