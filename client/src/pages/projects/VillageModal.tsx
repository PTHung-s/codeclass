import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Droplets, Heart, Loader2, Search } from "lucide-react";
import api from "../../lib/api";
import StudentAvatar from "../../components/ui/StudentAvatar";
import { StorybookEmptyState, StorybookModal } from "./StorybookModal";
import type { GridThemePack } from "./themePacks";
import type { VillageIslandSummary, VisitorLogEntry } from "./types";

function formatRelativeVi(iso: string): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 1000));
  if (!Number.isFinite(diffSec) || diffSec < 60) return "vừa xong";
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)} phút trước`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)} giờ trước`;
  return `${Math.floor(diffSec / 86400)} ngày trước`;
}

export function VillageModal({
  projectId,
  theme,
  onVisit,
  onClose,
}: {
  projectId: string;
  theme: GridThemePack;
  onVisit: (targetUserId: string) => void;
  onClose: () => void;
}) {
  const [search, setSearch] = useState("");
  const q = useQuery({
    queryKey: ["project-village", projectId],
    queryFn: () =>
      api
        .get<{
          islands: VillageIslandSummary[];
          friendWater: { usedToday: number; dailyLimit: number; rewardCoins: number };
          myVisitorLog?: VisitorLogEntry[];
        }>(`/projects/${projectId}/village`)
        .then((r) => r.data),
  });

  const filtered = useMemo(() => {
    const list = q.data?.islands ?? [];
    const term = search.trim().toLowerCase();
    if (!term) return list;
    return list.filter(
      (it) => it.displayName.toLowerCase().includes(term) || it.islandName.toLowerCase().includes(term),
    );
  }, [q.data?.islands, search]);

  const fw = q.data?.friendWater;
  const waterLeft = fw ? Math.max(0, fw.dailyLimit - fw.usedToday) : 5;
  const visitorLog = (q.data?.myVisitorLog ?? []).slice(0, 5);

  return (
    <StorybookModal
      awning="village"
      spriteSrc="/projects/sunlit-harvest/world/village-portal.webp"
      title="Cổng Làng — Thăm Vườn Bạn Bè"
      subtitle="Ghé thăm cách bố trí & tưới phụ giúp bạn (ẩn mã nguồn)"
      closeLabel="Đóng danh sách làng"
      maxWidthClass="max-w-2xl"
      maxHeightClass="max-h-[86vh]"
      modalProps={{ "data-village-modal": true }}
      headerRight={
        <span className="inline-flex items-center gap-1 rounded-full border-2 border-[#1d3c52] bg-gradient-to-b from-[#9be2ff] to-[#52b8e8] px-2.5 py-1 text-[11px] font-black text-[#123047] shadow-[0_2px_0_#1d3c52]">
          <Droplets className="size-3.5" aria-hidden="true" />
          Còn {waterLeft}/{fw?.dailyLimit ?? 5} · +{fw?.rewardCoins ?? 6} Xu
        </span>
      }
      onClose={onClose}
    >
      <div className="border-b-2 border-[var(--sb-border)] bg-[var(--sb-well)] px-4 py-2.5 sm:px-5">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[var(--sb-subtle)]" />
          <input
            data-slot="storybook"
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Tìm bạn bè hoặc tên đảo..."
            className="sb-input h-9 w-full rounded-xl pl-9 pr-3 text-xs font-bold placeholder:text-[var(--sb-subtle)]"
          />
        </div>
      </div>

      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4 sm:p-5">
        {!q.isPending && !q.isError && (
          <div data-visitor-guestbook className="sb-well space-y-2 rounded-2xl p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-black text-[var(--sb-ink)]">
                <Heart className="size-3.5 fill-rose-500 text-rose-600 dark:text-rose-400" aria-hidden="true" />
                Sổ Khách Thăm Vườn Bạn
              </span>
              {visitorLog.length > 0 && (
                <span className="font-mono text-[10px] font-bold text-[var(--sb-subtle)]">
                  {visitorLog.length} lượt gần nhất
                </span>
              )}
            </div>
            {visitorLog.length === 0 ? (
              <p className="text-[11px] font-semibold text-[var(--sb-muted)]">
                Chưa có bạn bè ghé tưới phụ hôm nay — hãy ghé vườn các bạn bên dưới để giao lưu và nhận +6 Xu nhé!
              </p>
            ) : (
              <ul className="space-y-1.5">
                {visitorLog.map((entry, idx) => {
                  const sp = theme.species[entry.speciesId];
                  return (
                    <li
                      key={`${entry.userId}-${entry.at}-${idx}`}
                      className="sb-card flex items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 text-[11px]"
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <StudentAvatar
                          fullName={entry.displayName}
                          avatarUrl={entry.avatarUrl}
                          mascotId={entry.selectedMascot}
                          size="sm"
                          showName={false}
                          clickable={false}
                        />
                        <div className="min-w-0 leading-snug">
                          <span className="font-black text-[var(--sb-ink)]">{entry.displayName}</span>{" "}
                          <span className="font-semibold text-[var(--sb-muted)]">
                            {entry.wasFrozen ? "đã rã đông giúp bạn" : "vừa tưới phụ giúp bạn"}
                          </span>
                          {sp && (
                            <span className="ml-1 inline-flex items-center gap-0.5 align-middle font-bold text-[var(--sb-ink)]">
                              <img src={sp.sprite} alt={sp.name} draggable={false} className="inline size-3.5 object-contain" />
                              {sp.name}
                            </span>
                          )}
                          <span className="ml-1.5 text-[10px] font-semibold text-[var(--sb-subtle)]">
                            · {formatRelativeVi(entry.at)}
                          </span>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onVisit(entry.userId)}
                        className="sb-btn sb-btn-sky h-7 shrink-0 px-2.5 text-[10.5px]"
                      >
                        Ghé tưới lại
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}

        {q.isPending ? (
          <div className="flex items-center justify-center py-12 text-xs font-bold text-[var(--sb-muted)]">
            <Loader2 className="mr-2 size-4 animate-spin" /> Đang tải danh sách làng...
          </div>
        ) : q.isError ? (
          <p className="py-10 text-center text-xs font-bold text-rose-700 dark:text-rose-300">
            Không tải được danh sách Làng bạn bè.
          </p>
        ) : filtered.length === 0 ? (
          <StorybookEmptyState
            spriteSrc="/projects/sunlit-harvest/world/village-portal.webp"
            title="Chưa có vườn bạn bè nào phù hợp"
            subtitle="Khi các bạn trong lớp mở Đảo Tự Do, vườn của các bạn sẽ hiện ngay tại đây để bạn ghé thăm & tưới phụ!"
          />
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {filtered.map((item) => {
              const sp = theme.species[item.specialtyType] ?? theme.species[1];
              return (
                <div
                  key={item.userId}
                  data-village-card={item.userId}
                  className="sb-card flex flex-col justify-between gap-2.5 rounded-2xl p-3.5 transition-colors hover:bg-[var(--sb-card-hover)]"
                >
                  <div className="flex items-center gap-2.5">
                    <StudentAvatar
                      fullName={item.displayName}
                      avatarUrl={item.avatarUrl}
                      mascotId={item.selectedMascot}
                      frameId={item.selectedFrame}
                      size="md"
                      showName={false}
                      clickable={false}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-black text-[var(--sb-ink)]">{item.displayName}</div>
                      <div className="truncate text-[10.5px] font-semibold text-[var(--sb-muted)]">
                        {item.islandName} · {item.plotSize}×{item.plotSize} · Bậc {item.ascensionLevel}
                      </div>
                    </div>
                    {sp && (
                      <div className="grid size-9 shrink-0 place-items-center rounded-xl border border-[var(--sb-border)] bg-[var(--sb-well)] p-1" title={`Đặc sản: ${sp.name}`}>
                        <img src={sp.sprite} alt={sp.name} draggable={false} className="size-full object-contain" />
                      </div>
                    )}
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[10.5px]">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded-lg border border-amber-700/25 bg-amber-500/15 px-2 py-0.5 font-extrabold text-[var(--sb-ink)]">
                        🌾 {item.readyCount} chín
                      </span>
                      <span className="rounded-lg border border-sky-700/25 bg-sky-500/15 px-2 py-0.5 font-extrabold text-[var(--sb-ink)]">
                        💧 {item.dryCount} cần tưới
                      </span>
                    </div>
                    <button
                      type="button"
                      data-visit-btn={item.userId}
                      onClick={() => onVisit(item.userId)}
                      className="sb-btn sb-btn-green h-7 shrink-0 px-3 text-[11px]"
                    >
                      Ghé thăm
                    </button>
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
