import { useLayoutEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { Lock, Play, Sparkles, Star } from "lucide-react";
import api from "../../lib/api";
import { useAuthContext } from "../../contexts/AuthContext";
import { isStaff } from "../../lib/roles";
import { useMascot } from "../../contexts/MascotContext";
import { MochiMascot } from "../../components/mascot/MochiMascot";
import { normalizeMascotId } from "../../lib/mascot/catalog";
import { Button } from "../../components/ui/button";
import { cn } from "../../lib/utils";
import type { ProjectSummary, UpcomingBlueprint } from "./types";

const DIFF_BADGE: Record<ProjectSummary["difficulty"], { text: string; cls: string }> = {
  beginner: { text: "Cơ bản", cls: "border-emerald-200/70 bg-emerald-600/90 text-white" },
  intermediate: { text: "Trung cấp", cls: "border-amber-200/75 bg-amber-600/90 text-amber-50" },
  advanced: { text: "Nâng cao", cls: "border-orange-200/75 bg-orange-600/90 text-white" },
};

const UPCOMING_VISUAL: Record<string, { gradient: string; emoji: string }> = {
  "lantern-maze": { gradient: "from-[#1d1610] via-[#2c2216] to-[#17322e]", emoji: "🏮" },
  "cloud-bakery": { gradient: "from-[#3a1f0e] via-[#5c2c12] to-[#3f1515]", emoji: "🥐" },
  "starlight-bastion": { gradient: "from-[#1e1530] via-[#2d1c47] to-[#1a1324]", emoji: "✨" },
};

const TIMBER_PILL =
  "border border-amber-200/35 bg-[#2a1b0e]/75 text-amber-50 shadow-[0_6px_18px_rgba(18,10,4,0.45)] backdrop-blur-md";

export default function ProjectsHubPage() {
  const { user } = useAuthContext();
  const { setAwayScene } = useMascot();
  const mascotId = normalizeMascotId(user?.selectedMascot);
  const [selectedId, setSelectedId] = useState<string>("sunlit-harvest");

  const listQ = useQuery({
    queryKey: ["projects-catalog", user?.id],
    queryFn: () =>
      api.get<{ projects: ProjectSummary[]; upcoming: UpcomingBlueprint[] }>("/projects").then((r) => r.data),
  });

  const projects = listQ.data?.projects ?? [];
  const upcoming = listQ.data?.upcoming ?? [];
  const activeProject = projects.find((p) => p.id === selectedId) ?? projects[0] ?? null;
  const activeUpcoming = !projects.some((p) => p.id === selectedId)
    ? upcoming.find((u) => u.id === selectedId) ?? null
    : null;

  const showingHeroMascot = Boolean(!listQ.isPending && !listQ.isError && activeProject && mascotId && !activeUpcoming);
  useLayoutEffect(() => {
    setAwayScene("projects-hub", showingHeroMascot ? "Đang ở Xưởng dự án" : null);
    return () => setAwayScene("projects-hub", null);
  }, [showingHeroMascot, setAwayScene]);

  if (listQ.isPending) {
    return (
      <div className="relative flex h-full w-full items-center justify-center overflow-hidden bg-[#1a120a]">
        <div className="h-10 w-10 animate-spin rounded-full border-4 border-amber-400/30 border-t-amber-400" />
      </div>
    );
  }

  if (listQ.isError || !activeProject) {
    return (
      <div className="flex h-full w-full flex-col items-center justify-center gap-3 bg-background p-6">
        <p className="text-sm text-muted-foreground">Không tải được bản đồ Xưởng Dự Án.</p>
        <Button type="button" size="sm" variant="outline" onClick={() => void listQ.refetch()}>
          Thử lại
        </Button>
      </div>
    );
  }

  const diff = DIFF_BADGE[activeUpcoming ? activeUpcoming.difficulty : activeProject.difficulty];
  const upVis = activeUpcoming
    ? UPCOMING_VISUAL[activeUpcoming.id] ?? { gradient: "from-[#2a1b0e] to-[#18100a]", emoji: "🗺️" }
    : null;

  const dailyMod = !activeUpcoming ? activeProject.dailyModifier ?? null : null;
  const activeEv = !activeUpcoming ? activeProject.activeEvent ?? null : null;
  const eventsUnlocked = isStaff(user?.role) || activeProject.clearedStages >= 2;
  const eventTarget = activeEv ? activeEv.nextTargetPoints ?? activeEv.nextTarget ?? 300 : 300;
  const eventHasClaimable = Boolean(
    activeEv && ((activeEv.claimableMilestones ?? 0) > 0 || activeEv.hasClaimable),
  );

  return (
    <div
      data-projects-hub
      className="relative flex h-full w-full flex-col justify-between overflow-hidden bg-[#1a120a] text-amber-50 select-none"
    >
      {/* Full-bleed edge-to-edge painted world artwork */}
      {activeUpcoming && upVis ? (
        <div className={cn("absolute inset-0 bg-gradient-to-br transition-all duration-500", upVis.gradient)}>
          <div className="absolute inset-0 flex items-center justify-center text-[140px] opacity-20">
            {upVis.emoji}
          </div>
        </div>
      ) : (
        <img
          src={activeProject.coverImage}
          alt={activeProject.title}
          draggable={false}
          className="absolute inset-0 size-full object-cover object-center transition-transform duration-700"
        />
      )}

      {/* Soft storybook cinematic scrim (keeps the painted valley bright & clear) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#1a1109]/85 via-[#1a1109]/15 to-transparent"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#1a1109]/60 via-[#1a1109]/10 to-transparent"
      />

      {/* Minimal top bar (2 pills total) */}
      <div className="relative z-10 flex items-center justify-between gap-2.5 px-5 pt-4 md:px-8 md:pt-6">
        <div
          className={cn(
            "inline-flex items-center gap-2 rounded-full px-3.5 py-1 text-xs font-extrabold tracking-wide text-amber-100",
            TIMBER_PILL,
          )}
        >
          <Sparkles className="size-3.5 text-amber-300" aria-hidden="true" />
          <span>XƯỞNG DỰ ÁN</span>
        </div>

        <div className="inline-flex items-center gap-1.5 rounded-full border border-amber-300/45 bg-[#2e1d0d]/75 px-3 py-1 text-xs font-extrabold tabular-nums text-amber-200 shadow-[0_6px_18px_rgba(18,10,4,0.4)] backdrop-blur-md">
          <Star className="size-3.5 fill-amber-400 text-amber-400" aria-hidden="true" />
          <span>
            {activeProject.earnedStars}/{activeProject.maxStars} · {activeProject.clearedStages}/{activeProject.stageCount} màn
          </span>
        </div>
      </div>

      {/* Bottom title-screen hero + sleek world switcher dock */}
      <div className="relative z-10 flex flex-col gap-5 px-5 pb-5 md:flex-row md:items-end md:justify-between md:px-8 md:pb-7">
        {/* Left: Minimal subtitle line, title + mascot, single clean action row */}
        <div className="max-w-xl space-y-3">
          <div className="flex items-center gap-2.5">
            <span className={cn("shrink-0 rounded-md border px-2 py-0.5 text-[11px] font-extrabold uppercase tracking-wide shadow", diff.cls)}>
              {diff.text}
            </span>
            <span className="truncate text-xs font-semibold text-amber-100/90 drop-shadow-[0_1px_4px_rgba(0,0,0,0.65)]">
              {activeUpcoming
                ? activeUpcoming.concepts.slice(0, 3).join(" · ")
                : "Python & C++ · Lập trình nông trại tự động"}
            </span>
          </div>

          <div className="flex items-end gap-4">
            <h1
              className="text-4xl font-black tracking-tight text-amber-50 drop-shadow-[0_4px_12px_rgba(0,0,0,0.75)] sm:text-5xl"
              style={{ lineHeight: 1.05 }}
            >
              {activeUpcoming ? activeUpcoming.title : activeProject.title}
            </h1>
            {mascotId && !activeUpcoming && (
              <div className="hidden shrink-0 drop-shadow-[0_6px_10px_rgba(0,0,0,0.55)] sm:block">
                <MochiMascot skin={mascotId} expr="happy" inline size={64} animated blinking />
              </div>
            )}
          </div>

          {activeUpcoming ? (
            <div className="inline-flex h-12 items-center gap-2 rounded-xl border border-amber-200/35 bg-[#2a1b0e]/75 px-5 text-sm font-bold text-amber-100/90 backdrop-blur-md">
              <Lock className="size-4 text-amber-300" aria-hidden="true" />
              Thế giới đang vẽ — sắp mở
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <Link
                to={`/projects/${activeProject.slug}`}
                data-project-card={activeProject.id}
                data-enter-project={activeProject.id}
                className="inline-flex h-12 items-center gap-2.5 rounded-xl border-2 border-amber-200/90 bg-gradient-to-b from-amber-400 to-orange-500 px-7 text-base font-black tracking-wide text-amber-950 shadow-[0_6px_0_#92400e,0_12px_28px_rgba(0,0,0,0.5)] transition-transform hover:-translate-y-0.5 hover:brightness-105 active:translate-y-1 active:shadow-[0_2px_0_#92400e]"
              >
                <Play className="size-5 fill-amber-950" aria-hidden="true" />
                VÀO ĐẢO
              </Link>

              {dailyMod && (
                eventsUnlocked ? (
                  <Link
                    to={`/projects/${activeProject.slug}?mode=daily`}
                    data-hub-daily-btn
                    title={`Đấu Ngày: ${dailyMod.name}`}
                    className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-amber-200/35 bg-[#2a1b0e]/65 px-3.5 text-sm font-bold text-amber-100 shadow-[0_6px_18px_rgba(18,10,4,0.35)] backdrop-blur-md transition-all hover:-translate-y-0.5 hover:border-amber-200/70 hover:bg-[#3a2411]/80"
                  >
                    <span className="text-sm leading-none" aria-hidden="true">
                      {dailyMod.emoji}
                    </span>
                    <span>Đấu Ngày</span>
                  </Link>
                ) : (
                  <button
                    type="button"
                    disabled
                    data-hub-daily-btn
                    data-locked="true"
                    title="Hoàn thành Màn 2 để mở khóa Đấu Ngày & Lễ Hội!"
                    className="inline-flex h-10 cursor-not-allowed items-center gap-1.5 rounded-xl border border-amber-200/20 bg-[#2a1b0e]/50 px-3.5 text-sm font-bold text-amber-100/65 opacity-75 backdrop-blur-md"
                  >
                    <Lock className="size-3.5 text-amber-300/80" aria-hidden="true" />
                    <span>Đấu Ngày</span>
                    <span className="rounded bg-amber-400/20 px-1.5 py-0.5 text-[10px] font-extrabold text-amber-200/90">
                      Màn 2
                    </span>
                  </button>
                )
              )}

              {activeEv && (
                eventsUnlocked ? (
                  <Link
                    to={`/projects/${activeProject.slug}?mode=festival`}
                    data-hub-festival-btn
                    title={`${activeEv.name} (${activeEv.totalClassPoints}/${eventTarget}đ)`}
                    className="relative inline-flex h-10 items-center gap-1.5 rounded-xl border border-amber-200/35 bg-[#2a1b0e]/65 px-3.5 text-sm font-bold text-amber-100 shadow-[0_6px_18px_rgba(18,10,4,0.35)] backdrop-blur-md transition-all hover:-translate-y-0.5 hover:border-amber-200/70 hover:bg-[#3a2411]/80"
                  >
                    <span className="text-sm leading-none" aria-hidden="true">
                      {activeEv.emoji}
                    </span>
                    <span>Lễ Hội</span>
                    {eventHasClaimable && (
                      <span
                        aria-label="Có quà lễ hội chưa nhận"
                        className="size-2 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.9)]"
                      />
                    )}
                  </Link>
                ) : (
                  <button
                    type="button"
                    disabled
                    data-hub-festival-btn
                    data-locked="true"
                    title="Hoàn thành Màn 2 để mở khóa Đấu Ngày & Lễ Hội!"
                    className="inline-flex h-10 cursor-not-allowed items-center gap-1.5 rounded-xl border border-amber-200/20 bg-[#2a1b0e]/50 px-3.5 text-sm font-bold text-amber-100/65 opacity-75 backdrop-blur-md"
                  >
                    <Lock className="size-3.5 text-amber-300/80" aria-hidden="true" />
                    <span>Lễ Hội</span>
                    <span className="rounded bg-amber-400/20 px-1.5 py-0.5 text-[10px] font-extrabold text-amber-200/90">
                      Màn 2
                    </span>
                  </button>
                )
              )}
            </div>
          )}
        </div>

        {/* Right: Sleek world switcher dock (kept clear of the floating Chat pill on the bottom-right) */}
        <div className="mb-10 flex shrink-0 items-center gap-2 overflow-x-auto pb-0.5 [scrollbar-width:none] md:mb-11">
          {projects.map((p) => {
            const selected = !activeUpcoming && activeProject.id === p.id;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => setSelectedId(p.id)}
                className={cn(
                  "group relative h-12 shrink-0 overflow-hidden rounded-xl border-2 text-left transition-all",
                  selected
                    ? "w-24 scale-105 border-amber-300 shadow-[0_0_18px_rgba(251,191,36,0.5)]"
                    : "w-20 border-amber-200/35 opacity-80 hover:opacity-100",
                )}
              >
                <img src={p.coverImage} alt={p.title} className="size-full object-cover" />
                <div className="absolute inset-0 bg-gradient-to-t from-[#1a1109]/85 via-[#1a1109]/20 to-transparent" />
                <span className="absolute bottom-1 left-1.5 right-1.5 truncate text-[10px] font-extrabold text-amber-50">
                  {p.title.replace(/^Thung Lũng\s+/i, "")}
                </span>
              </button>
            );
          })}

          {upcoming.map((u) => {
            const selected = activeUpcoming?.id === u.id;
            const vis = UPCOMING_VISUAL[u.id] ?? { gradient: "from-[#2a1b0e] to-[#18100a]", emoji: "🗺️" };
            return (
              <button
                key={u.id}
                type="button"
                title={`${u.title} (Sắp mở)`}
                onClick={() => setSelectedId(u.id)}
                className={cn(
                  "relative flex h-12 shrink-0 flex-col items-center justify-center overflow-hidden rounded-xl border-2 bg-gradient-to-br text-center transition-all",
                  vis.gradient,
                  selected
                    ? "w-24 scale-105 border-amber-300"
                    : "w-20 border-amber-200/30 opacity-75 hover:opacity-100",
                )}
              >
                <span className="text-base leading-none">{vis.emoji}</span>
                <span className="mt-0.5 line-clamp-1 px-1 text-[9.5px] font-bold text-amber-50/90">{u.title}</span>
                <Lock className="absolute right-1 top-1 size-2.5 text-amber-200/70" aria-hidden="true" />
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
