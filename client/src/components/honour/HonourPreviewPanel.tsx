import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Loader2, PlayCircle, Sparkles, Trophy } from "lucide-react";
import api from "../../lib/api";
import { useAuthContext } from "../../contexts/AuthContext";
import { previewHonourCards, type HonourCard } from "../../hooks/useHonourCards";

/** Stand-ins used when the week has fewer than 3 ranked students yet. */
const PLACEHOLDERS: HonourCard[] = [
  {
    userId: "demo-1",
    fullName: "Nguyễn Văn A",
    rank: 1,
    xp: 320,
    avatarName: "Hổ Vằn",
    avatarUrl: "https://anonymous-animals.azurewebsites.net/animal/Tiger",
    selectedMascot: "wizard",
    selfCard: false,
    praiseRequired: false,
  },
  {
    userId: "demo-2",
    fullName: "Trần Thị B",
    rank: 2,
    xp: 275,
    avatarName: "Cáo Đỏ",
    avatarUrl: "https://anonymous-animals.azurewebsites.net/animal/Fox",
    selectedMascot: "knight",
    selfCard: false,
    praiseRequired: false,
  },
  {
    userId: "demo-3",
    fullName: "Lê Văn C",
    rank: 3,
    xp: 210,
    avatarName: "Gấu Trúc",
    avatarUrl: "https://anonymous-animals.azurewebsites.net/animal/Panda",
    selectedMascot: "astro",
    selfCard: false,
    praiseRequired: false,
  },
];

/**
 * Staff-only rehearsal panel for the non-blocking Top 3 classroom arrival parade.
 */
export default function HonourPreviewPanel() {
  const { user } = useAuthContext();
  const isStaff = user?.role === "admin" || user?.role === "teacher" || user?.role === "teaching_assistant";
  const [lastLabel, setLastLabel] = useState<string | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ["honour-top3"],
    queryFn: () => api.get("/honour/top3").then((r) => r.data),
    enabled: isStaff,
    staleTime: 60_000,
  });

  if (!isStaff) return null;

  const real: HonourCard[] = (data?.top3 || []).map((h: any) => ({
    userId: h.userId,
    fullName: h.fullName,
    rank: h.rank,
    xp: h.xp,
    avatarUrl: h.avatarUrl,
    avatarName: h.avatarName,
    selectedMascot: h.selectedMascot ?? null,
    selfCard: h.userId === user?.id,
    praiseRequired: false,
  }));

  const pickRank = (rank: 1 | 2 | 3): HonourCard => {
    const found = real.find((h) => h.rank === rank);
    if (found) return { ...found, praiseRequired: false };
    return { ...PLACEHOLDERS[rank - 1], rank, praiseRequired: false };
  };

  const showOne = (rank: 1 | 2 | 3) => {
    previewHonourCards([pickRank(rank)]);
    setLastLabel(`Top #${rank}`);
  };

  const showAll = () => {
    previewHonourCards([pickRank(1), pickRank(2), pickRank(3)]);
    setLastLabel("Cả Top 3");
  };

  return (
    <div className="rounded-xl border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-800">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-bold text-gray-900 dark:text-white">
            <Trophy className="h-4 w-4 text-amber-500" /> Thử hiệu ứng chào đón Top 3 vào lớp
          </h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Xem trước hiệu ứng học sinh Top chạy vào màn hình và mascot ra chào đón cổ vũ (không che màn hình, không bắt viết lời khen).
          </p>
        </div>
        {isLoading && <Loader2 className="mt-1 h-4 w-4 shrink-0 animate-spin text-muted-foreground" />}
      </div>

      <div className="mt-3 flex flex-wrap gap-2">
        {([1, 2, 3] as const).map((r) => (
          <button
            key={r}
            type="button"
            onClick={() => showOne(r)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300/70 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900 transition-colors hover:bg-amber-100 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-200 dark:hover:bg-amber-500/20"
          >
            <PlayCircle className="h-3.5 w-3.5" /> Top #{r}
          </button>
        ))}
        <button
          type="button"
          onClick={showAll}
          className="inline-flex items-center gap-1.5 rounded-lg bg-brand-600 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-brand-700"
        >
          <PlayCircle className="h-3.5 w-3.5" /> Cả Top 3
        </button>
      </div>

      <div className="mt-3 space-y-1 text-[11px] text-muted-foreground">
        {data?.dayKey && (
          <p>
            Ngày <span className="font-semibold text-gray-700 dark:text-gray-300">{data.dayKey}</span> ·{" "}
            {real.length > 0 ? (
              <>top 3 tuần này: {real.map((h) => `#${h.rank} ${h.fullName}`).join(" · ")}</>
            ) : (
              <>chưa có học sinh nào có XP tuần này — sẽ dùng nhân vật mẫu</>
            )}
          </p>
        )}
        {real.length > 0 && real.length < 3 && (
          <p>Chỉ có {real.length} học sinh xếp hạng, các hạng còn lại dùng mẫu.</p>
        )}
        {lastLabel && (
          <p className="flex items-center gap-1 text-sky-600 dark:text-sky-400">
            <Sparkles className="h-3 w-3" /> Đang chạy hiệu ứng chào đón {lastLabel} (tự động ẩn sau vài giây)
          </p>
        )}
      </div>
    </div>
  );
}
