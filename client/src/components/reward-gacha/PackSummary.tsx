import type { CSSProperties } from "react";
import type { GachaReward } from "../../types/gacha";
import { rarityConfig } from "../../lib/gacha/rarityConfig";
import { MochiMascot } from "../mascot/MochiMascot";
import { AvatarHomeFrame } from "../mascot/AvatarHomeFrame";

export function PackSummary({ cards, onDone }: { cards: GachaReward[]; onDone: () => void }) {
  return (
    <section className="pack-summary">
      <span>ĐÃ THU THẬP VÀO TÀI KHOẢN</span>
      <h2>{cards.length} Phần Thưởng</h2>
      <div className={`summary-grid summary-size-${cards.length}`}>
        {cards.map((card, idx) => {
          const config = rarityConfig[card.rarity] || rarityConfig.common;
          const isSticker = card.rewardType === "sticker" && card.stickerUrl;
          const isMascot = card.rewardType === "mascot_skin" && Boolean(card.mascotId);
          const isFrame = card.rewardType === "avatar_frame" && Boolean(card.frameId);
          return (
            <div
              key={card.uniqueId || `${card.id}-${idx}`}
              style={{ "--summary-color": config.color } as CSSProperties}
            >
              {isSticker ? (
                <img src={card.stickerUrl!} alt={card.name} className="w-10 h-10 object-contain drop-shadow-lg" />
              ) : isMascot ? (
                <div className="mochi-on-dark flex h-11 items-center justify-center overflow-visible">
                  <MochiMascot skin={card.mascotId} inline size={42} expr="happy" />
                </div>
              ) : isFrame ? (
                <div className="flex h-11 items-center justify-center overflow-visible p-1.5">
                  <AvatarHomeFrame frameId={card.frameId} showMascot={false} occupied={false} mood="theme" size={32} />
                </div>
              ) : (
                <i>{card.icon}</i>
              )}
              <b>{card.name}</b>
              <small>{config.label}</small>
              {card.gemsEarned && card.gemsEarned > 0 ? (
                <span className="card-gem-badge mt-1">💎 +{card.gemsEarned}</span>
              ) : (isMascot || isFrame) ? (
                <span className="card-new-badge mt-1">MỚI!</span>
              ) : null}
            </div>
          );
        })}
      </div>
      <button onClick={onDone}>Tiếp tục mở</button>
    </section>
  );
}
