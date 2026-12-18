import type { CSSProperties } from "react";
import { useEffect, useMemo, useState } from "react";
import { Cat, Sparkles, Coins, Flame, Info, Layers, Gem, Smile } from "lucide-react";
import { useCardPack } from "../../hooks/useCardPack";
import { useAuthContext } from "../../contexts/AuthContext";
import { rarityConfig } from "../../lib/gacha/rarityConfig";
import { CardGrid } from "./CardGrid";
import { PackSummary } from "./PackSummary";
import { FoilPack } from "./FoilPack";
import { RewardsCatalogModal } from "./RewardsCatalogModal";
import { GemShopModal } from "./GemShopModal";
import type { GachaBanner } from "../../types/gacha";
import "./reward-gacha.css";

export function RewardGacha({
  initialBanner,
  onBalanceChange,
  onInfoSync,
}: {
  initialBanner?: GachaBanner;
  onBalanceChange?: (balance: number) => void;
  onInfoSync?: (info: { gemBalance: number; puzzleProgress?: import("../../types/gacha").PuzzleProgress[] }) => void;
} = {}) {
  const pack = useCardPack(onBalanceChange);
  const { refreshUser } = useAuthContext();
  const accent = rarityConfig[pack.bestRarity] || rarityConfig.common;
  const [showCatalog, setShowCatalog] = useState(false);
  const [showGemShop, setShowGemShop] = useState(false);
  const [banner, setBanner] = useState<GachaBanner>(initialBanner || "booster");

  useEffect(() => {
    if (pack.info && onInfoSync) {
      onInfoSync({ gemBalance: pack.info.gemBalance ?? 0, puzzleProgress: pack.info.puzzleProgress });
    }
  }, [pack.info, onInfoSync]);

  useEffect(() => {
    if (initialBanner && pack.state === "idle" && !pack.loading) {
      setBanner(initialBanner);
    }
  }, [initialBanner, pack.loading, pack.state]);

  const isHeheCat = banner === "hehe-cat";
  const isMochi = banner === "mochi";
  const pool = isHeheCat ? pack.info?.heheCatPool : isMochi ? pack.info?.mochiPool : pack.info?.rewardsPool;
  const featuredCat = pack.info?.heheCatPool?.find((reward) => reward.rarity === "mythic");
  const canOpen = !pack.loading && ((!isHeheCat && !isMochi) || !!pool?.length);
  const canSwitch = pack.state === "idle" && !pack.loading;
  const BannerIcon = isHeheCat ? Cat : isMochi ? Smile : Sparkles;

  const mochiOwnedCount = useMemo(() => {
    const mp = pack.info?.mochiPool ?? [];
    if (!mp.length) return 0;
    const ownedM = new Set(pack.info?.unlockedMascots ?? []);
    const ownedF = new Set(pack.info?.unlockedFrames ?? []);
    return mp.filter(
      (item) =>
        (item.rewardType === "mascot_skin" && item.mascotId && ownedM.has(item.mascotId)) ||
        (item.rewardType === "avatar_frame" && item.frameId && ownedF.has(item.frameId)),
    ).length;
  }, [pack.info?.mochiPool, pack.info?.unlockedFrames, pack.info?.unlockedMascots]);

  return (
    <div className="space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="inline-flex flex-wrap items-center gap-1 rounded-lg border border-border bg-muted/50 p-0.5" role="group" aria-label="Chọn gói thẻ">
        {([
          { id: "booster", name: "Booster Pack", Icon: Sparkles, count: pack.info?.rewardsPool?.length },
          { id: "mochi", name: "Mochi & Khung", Icon: Smile, count: pack.info?.mochiPool?.length ? `${mochiOwnedCount}/${pack.info.mochiPool.length}` : undefined },
          { id: "hehe-cat", name: "Hehe Cat", Icon: Cat, count: pack.info?.heheCatPool?.length },
        ] as const).map(({ id, name, Icon, count }) => (
          <button
            key={id}
            type="button"
            aria-pressed={banner === id}
            disabled={!canSwitch}
            onClick={() => setBanner(id)}
            className={`inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-xs font-medium transition-colors disabled:opacity-60 ${banner === id ? "bg-card text-foreground shadow-sm ring-1 ring-border/70" : "text-muted-foreground hover:text-foreground"}`}
          >
            <Icon className="size-3.5" aria-hidden="true" />
            <span>{name}</span>
            {count !== undefined && (
              <span className="rounded bg-muted px-1 py-px text-[10px] font-semibold tabular-nums text-muted-foreground">
                {count}
              </span>
            )}
          </button>
        ))}
      </div>
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => setShowCatalog(true)}
          disabled={pack.state !== "idle"}
          className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border bg-card px-2.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground disabled:opacity-50"
        >
          <Layers className="size-3.5" /> Kho thẻ & tỉ lệ
        </button>
        <button
          type="button"
          onClick={() => setShowGemShop(true)}
          className="inline-flex h-8 items-center gap-1.5 rounded-md border border-cyan-500/30 bg-cyan-500/10 px-2.5 text-xs font-semibold tabular-nums text-cyan-700 transition-colors hover:bg-cyan-500/15 dark:text-cyan-400"
        >
          <Gem className="size-3.5" /> {(pack.info?.gemBalance ?? 0).toLocaleString("vi-VN")} Gems
        </button>
      </div>
    </div>
    <section
      className={`gacha-page pack-state-${pack.state} pack-rarity-${pack.bestRarity}${isHeheCat ? " gacha-page-hehe-cat" : isMochi ? " gacha-page-mochi" : ""}`}
      style={
        {
          "--accent": isHeheCat && pack.state === "idle" ? "#f3bf72" : isMochi && pack.state === "idle" ? "#818cf8" : accent.color,
          "--accent-2": isHeheCat && pack.state === "idle" ? "#c97a43" : isMochi && pack.state === "idle" ? "#f59e0b" : accent.color2,
        } as CSSProperties
      }
    >
      <div className="page-grid" aria-hidden="true" />
      <div className="page-glow" aria-hidden="true" />

      {/* Floating Status Bar */}
      <header className="gacha-floating-bar">
        <div className="bar-tag">
          <BannerIcon className={`h-3.5 w-3.5 ${isHeheCat ? "text-amber-300" : isMochi ? "text-indigo-300" : "text-sky-400"}`} />
          <span>{isHeheCat ? "HEHE CAT" : isMochi ? "MOCHI & KHUNG" : "BOOSTER PACK"}</span>
        </div>

        <div className="bar-stats">
          <div className="stat-pill">
            <Coins className="h-3.5 w-3.5 text-amber-400" />
            <span>{pack.tokenBalance.toLocaleString("vi-VN")}</span>
          </div>

          <div className="stat-pill">
            <Flame className="h-3.5 w-3.5 text-orange-400" />
            <span>
              Pity <b>{pack.pity}</b>/{pack.hardPity}
            </span>
          </div>

          <div className="stat-pill cursor-pointer" onClick={() => setShowGemShop(true)} title="Gem Shop">
            <Gem className="h-3.5 w-3.5 text-cyan-400" />
            <span>{pack.info?.gemBalance ?? 0}</span>
          </div>

          <details className="rate-details-compact">
            <summary title="Xem tỉ lệ rơi thẻ">
              <Info className="h-3.5 w-3.5" />
            </summary>
            <div className="rate-popover">
              <div className="rate-popover-title">Tỉ lệ rơi thẻ</div>
              <p><i className="dot-common" /> Common <b>60%</b></p>
              <p><i className="dot-rare" /> Rare <b>25%</b></p>
              <p><i className="dot-epic" /> Epic <b>10%</b></p>
              <p><i className="dot-legendary" /> Legendary <b>4%</b></p>
              <p><i className="dot-mythic" /> Mythic <b>1%</b></p>
              <small>Bảo hiểm: Chắc chắn Legendary+ sau {pack.hardPity} lượt mở</small>
            </div>
          </details>
        </div>
      </header>

      {/* Stage chính - Gói thẻ Foil Pack */}
      <section className="pack-stage">
        {pack.state === "idle" && (
          <div className="idle-view">
            {/* Foil Pack Hero */}
            <div className="pack-hero-wrapper">
              <FoilPack opening={false} banner={banner} heheCat={isHeheCat} cover={featuredCat?.stickerUrl} />
            </div>

            {isHeheCat && (
              <p className="m-0 text-xs text-amber-100/80">
                {pool?.length ? `${pool.length} sticker mèo` : pack.info ? "Gói tạm thời chưa mở" : "Đang tải gói…"}
              </p>
            )}
            {isMochi && (
              <p className="m-0 text-xs text-indigo-100/85">
                {pool?.length
                  ? `Đã sở hữu ${mochiOwnedCount}/${pool.length} · 100% Bé Mochi & Khung Avatar`
                  : pack.info
                  ? "Gói tạm thời chưa mở"
                  : "Đang tải gói…"}
              </p>
            )}

            {/* Nút bấm tinh gọn, thanh lịch, chuyên nghiệp */}
            <div className="open-actions-compact">
              <button
                className="btn-pill-x1"
                disabled={!canOpen}
                onClick={() => pack.openPack(1, banner)}
              >
                <span>Mở x1</span>
                <span className="pill-cost">
                  <Coins className="h-3 w-3" /> {pack.costs.x1}
                </span>
              </button>

              <button
                className="btn-pill-x10"
                disabled={!canOpen}
                onClick={() => pack.openPack(10, banner)}
              >
                <span>Mở x10</span>
                <span className="pill-cost">
                  <Coins className="h-3 w-3" /> {pack.costs.x10}
                </span>
                <span className="pill-badge">-10%</span>
              </button>
            </div>

            {/* Xem tất cả quà */}
            <button
              className="btn-catalog"
              onClick={() => setShowCatalog(true)}
              disabled={pack.state !== "idle"}
            >
              <Layers className="h-3.5 w-3.5" />
              <span>Xem tất cả quà</span>
            </button>
          </div>
        )}

        {pack.state === "opening" && (
          <div className="opening-view">
            <FoilPack opening count={pack.packSize} banner={banner} heheCat={isHeheCat} cover={featuredCat?.stickerUrl} />
            <span className="opening-pulse-text">
              {pack.packSize === 10 ? "ĐANG KHUI 10 THẺ..." : "ĐANG KHUI GÓI THẺ..."}
            </span>
          </div>
        )}

        {pack.state === "cards" && (
          <CardGrid
            cards={pack.cards}
            revealed={pack.revealed}
            onReveal={pack.revealCard}
            onRevealAll={pack.revealAll}
            onCollect={pack.collect}
          />
        )}

        {pack.state === "summary" && <PackSummary cards={pack.cards} onDone={pack.reset} />}
      </section>

      {/* Modal xem toàn bộ quà */}
      <RewardsCatalogModal
        open={showCatalog}
        onClose={() => setShowCatalog(false)}
        pool={pool}
        ownedMascots={pack.info?.unlockedMascots}
        ownedFrames={pack.info?.unlockedFrames}
      />

      {/* Modal Gem Shop */}
      <GemShopModal
        open={showGemShop}
        onClose={() => setShowGemShop(false)}
        onPurchase={() => {
          void pack.loadInfo();
          void refreshUser();
        }}
      />
    </section>
    </div>
  );
}
