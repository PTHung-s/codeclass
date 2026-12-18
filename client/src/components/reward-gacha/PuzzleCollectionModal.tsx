import { useState } from "react";
import api from "../../lib/api";
import { useToast } from "../../hooks/useToast";
import { useConfirmContext } from "../../hooks/useConfirm";
import type { PuzzleProgress } from "../../types/gacha";
import { PuzzleBoard } from "./PuzzlePieceDisplay";
import { Button } from "../ui/button";
import { Gift, Sparkles, Loader2, ArrowRight, Puzzle } from "lucide-react";
import { cn } from "../../lib/utils";

const RARITY_META: Record<string, { label: string; cls: string }> = {
  common: { label: "Thường", cls: "border-border bg-muted text-muted-foreground" },
  rare: { label: "Hiếm", cls: "border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-400" },
  epic: { label: "Sử thi", cls: "border-violet-500/30 bg-violet-500/10 text-violet-700 dark:text-violet-400" },
  legendary: { label: "Huyền thoại", cls: "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-400" },
  mythic: { label: "Thần thoại", cls: "border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-400" },
};

export function PuzzleCollectionModal({
  puzzleProgress,
  onClaimSuccess,
  onOpenGacha,
}: {
  puzzleProgress: PuzzleProgress[];
  onClaimSuccess?: () => void;
  onOpenGacha?: () => void;
}) {
  const toast = useToast();
  const confirm = useConfirmContext();
  const [claimingId, setClaimingId] = useState<string | null>(null);

  const handleClaim = async (rewardId: string, name: string) => {
    const ok = await confirm({
      title: "Đổi mảnh ghép",
      message: `Xác nhận đổi 4 mảnh ghép lấy phần thưởng hiện vật "${name}"?`,
      confirmLabel: "Đổi quà",
    });
    if (!ok) return;

    setClaimingId(rewardId);
    try {
      const res = await api.post(`/gacha/claim-puzzle/${rewardId}`, { note: "Đổi tại web học tập" });
      toast.success({
        title: "Đổi quà thành công",
        message: res.data.message || "Hãy liên hệ giáo viên tại lớp để nhận quà thực tế.",
      });
      onClaimSuccess?.();
    } catch (err: any) {
      toast.error({
        title: "Lỗi đổi quà",
        message: err.response?.data?.error || "Không thể thực hiện",
      });
    } finally {
      setClaimingId(null);
    }
  };

  if (!puzzleProgress || puzzleProgress.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-border bg-card/60 px-6 py-12 text-center">
        <Puzzle className="mx-auto mb-2.5 h-8 w-8 text-muted-foreground/40" />
        <p className="text-sm font-semibold text-foreground">Chưa có bộ mảnh ghép quà hiện vật</p>
        <p className="mx-auto mt-1 max-w-sm text-xs text-muted-foreground">
          Khi giáo viên mở đợt quà hiện vật mới, mở gói thẻ may mắn để thu thập đủ 4 mảnh ghép và đổi quà tại lớp.
        </p>
        {onOpenGacha && (
          <Button size="sm" variant="outline" onClick={onOpenGacha} className="mt-4 h-8 gap-1.5 text-xs">
            <Sparkles className="h-3.5 w-3.5" /> Mở gói thẻ may mắn <ArrowRight className="h-3.5 w-3.5" />
          </Button>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">
          Thu thập đủ <strong className="font-semibold text-foreground">4 mảnh ghép</strong> từ Gói thẻ may mắn để đổi quà hiện vật tại lớp.
        </p>
        {onOpenGacha && (
          <Button size="sm" variant="outline" onClick={onOpenGacha} className="h-8 gap-1.5 text-xs">
            <Sparkles className="h-3.5 w-3.5" /> Săn thêm mảnh
          </Button>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {puzzleProgress.map((item) => {
          const { reward, pieces, collectedCount, totalRequired, isComplete } = item;
          const rarity = RARITY_META[reward.rarity.toLowerCase()] || RARITY_META.epic;
          const pct = totalRequired > 0 ? Math.min(100, Math.round((collectedCount / totalRequired) * 100)) : 0;

          return (
            <div
              key={reward.id}
              className={cn(
                "flex flex-col justify-between rounded-xl border bg-card p-4 shadow-card transition-colors",
                isComplete ? "border-emerald-500/40 ring-1 ring-emerald-500/15" : "border-border hover:border-primary/35",
              )}
            >
              <div>
                <div className="mb-2.5 flex items-center justify-between gap-2">
                  <span className={cn("rounded-md border px-2 py-0.5 text-[10px] font-semibold", rarity.cls)}>
                    {rarity.label}
                  </span>
                  <span className="text-xs font-medium tabular-nums text-muted-foreground">
                    <strong className="font-semibold text-foreground">{collectedCount}</strong>/{totalRequired} mảnh
                  </span>
                </div>

                <h4 className="truncate text-sm font-semibold text-foreground">{reward.name}</h4>
                {reward.description && (
                  <p className="mt-0.5 line-clamp-1 text-xs text-muted-foreground">{reward.description}</p>
                )}

                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-muted">
                  <div
                    className={cn("h-full rounded-full transition-all duration-500", isComplete ? "bg-emerald-500" : "bg-primary")}
                    style={{ width: `${pct}%` }}
                  />
                </div>

                <div className="my-3.5 flex h-[216px] w-full items-center justify-center overflow-visible rounded-lg border border-border/70 bg-muted/35 p-2">
                  <PuzzleBoard imageUrl={reward.imageUrl} pieces={pieces} size={196} showCount={true} />
                </div>
              </div>

              <Button
                size="sm"
                variant={isComplete ? "default" : "secondary"}
                disabled={!isComplete || claimingId === reward.id}
                onClick={() => handleClaim(reward.id, reward.name)}
                className="h-9 w-full gap-1.5 text-xs"
              >
                {claimingId === reward.id ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>Đang gửi yêu cầu...</span>
                  </>
                ) : isComplete ? (
                  <>
                    <Gift className="h-3.5 w-3.5" />
                    <span>Đổi quà hiện vật ngay</span>
                  </>
                ) : (
                  <span>Còn thiếu {Math.max(0, totalRequired - collectedCount)} mảnh</span>
                )}
              </Button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
