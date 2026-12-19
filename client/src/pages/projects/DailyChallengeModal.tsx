/**
 * Daily Code Sprint Modal (`Đấu Trường Code Hằng Ngày`) in Storybook Timber & Parchment style.
 *
 * - Loads today's deterministic seeded challenge (`GET /projects/:projectId/daily-challenge`).
 * - Displays today's date, rotating modifier card (emoji, rules, concepts, reward pills),
 *   the student's best score & stars, a primary launch CTA, and today's BXH with Replay buttons.
 */

import { useQuery } from "@tanstack/react-query";
import {
  BatteryCharging,
  Calendar,
  CheckCircle2,
  Coins,
  Grid3x3,
  Loader2,
  Play,
  Rocket,
  Sparkles,
  Star,
  Swords,
  Trophy,
  Zap,
} from "lucide-react";
import api from "../../lib/api";
import { cn } from "../../lib/utils";
import StudentAvatar from "../../components/ui/StudentAvatar";
import { StorybookModal } from "./StorybookModal";
import type { StageItem, StudioLanguage } from "./types";

export interface DailyModifierInfo {
  id: string;
  weekday: number;
  name: string;
  emoji: string;
  tagline: string;
  desc: string;
  accent: string;
  weatherId: string;
  gridSize: 5 | 6;
  rules: string[];
  concepts: string[];
}

export interface DailyChallengeRewards {
  participateCoins: number;
  threeStarCoins: number;
  threeStarTokens: number;
  xp: number;
}

export interface DailyChallengeMyEntry {
  id: string;
  language: StudioLanguage;
  code: string;
  score: number;
  steps: number;
  stars: number;
  rewardClaimed: boolean;
  updatedAt: string;
}

export interface DailyChallengeLeaderboardItem {
  id: string;
  rank: number;
  userId: string;
  displayName: string;
  avatarUrl: string | null;
  selectedMascot: string | null;
  score: number;
  steps: number;
  stars: number;
  language: StudioLanguage;
  hasReplay: boolean;
  updatedAt: string;
}

export interface DailyChallengeData {
  dayKey: string;
  modifier: DailyModifierInfo;
  stage: StageItem;
  rewards: DailyChallengeRewards;
  myEntry: DailyChallengeMyEntry | null;
  leaderboard: DailyChallengeLeaderboardItem[];
}

const WEEKDAY_LABELS = [
  "Chủ Nhật",
  "Thứ Hai",
  "Thứ Ba",
  "Thứ Tư",
  "Thứ Năm",
  "Thứ Sáu",
  "Thứ Bảy",
] as const;

function formatDayKeyVi(dayKey: string, weekday?: number): string {
  const parts = dayKey.split("-");
  const dateStr = parts.length === 3 ? `${parts[2]}/${parts[1]}/${parts[0]}` : dayKey;
  if (typeof weekday === "number" && weekday >= 0 && weekday <= 6) {
    return `${WEEKDAY_LABELS[weekday]} · ${dateStr}`;
  }
  const parsed = Date.parse(`${dayKey}T00:00:00Z`);
  if (Number.isFinite(parsed)) {
    const wd = new Date(parsed).getUTCDay();
    return `${WEEKDAY_LABELS[wd]} · ${dateStr}`;
  }
  return dateStr;
}

export function DailyChallengeModal({
  projectId,
  onPlayDaily,
  onWatchDailyReplay,
  onClose,
}: {
  projectId: string;
  onPlayDaily: (stage: StageItem, modifier: DailyModifierInfo, dayKey: string) => void;
  onWatchDailyReplay: (entryId: string) => void;
  onClose: () => void;
}) {
  const q = useQuery({
    queryKey: ["project-daily-challenge", projectId],
    queryFn: () => api.get<DailyChallengeData>(`/projects/${projectId}/daily-challenge`).then((r) => r.data),
  });

  const data = q.data ?? null;
  const dateLabel = data ? formatDayKeyVi(data.dayKey, data.modifier.weekday) : "Hôm nay";
  const rulesList = data ? (data.modifier.rules.length > 0 ? data.modifier.rules : data.stage.rules) : [];

  return (
    <StorybookModal
      awning="barn"
      spriteSrc="/projects/sunlit-harvest/world/quest-board.webp"
      icon={<Swords className="size-5" aria-hidden="true" />}
      title="Đấu Trường Code Hằng Ngày"
      subtitle="Mỗi ngày 1 bản đồ & luật chơi xoay vòng — cả lớp cùng chung 1 seed!"
      closeLabel="Đóng đấu trường hằng ngày"
      maxWidthClass="max-w-2xl"
      maxHeightClass="max-h-[90vh]"
      modalProps={{ "data-daily-challenge-modal": true }}
      headerRight={
        <span className="hidden items-center gap-1 rounded-full border-2 border-[#3a2110] bg-gradient-to-b from-[#ffe28a] to-[#e9a52b] px-2.5 py-0.5 text-[11px] font-black text-[#3a2110] shadow-[0_2px_0_#3a2110] sm:inline-flex">
          <Calendar className="size-3" aria-hidden="true" />
          {dateLabel}
        </span>
      }
      onClose={onClose}
    >
      <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-5">
        {q.isPending ? (
          <div className="flex items-center justify-center py-14 text-xs font-bold text-[var(--sb-muted)]">
            <Loader2 className="mr-2 size-4 animate-spin" /> Đang tải Thử Thách Hằng Ngày...
          </div>
        ) : q.isError || !data ? (
          <div className="sb-well rounded-2xl p-6 text-center text-xs font-bold text-rose-700 dark:text-rose-300">
            Không tải được Đấu Trường Hằng Ngày lúc này. Thử mở lại sau nhé!
          </div>
        ) : (
          <div className="space-y-4">
            {/* 1. Today's Modifier Card */}
            <div className="sb-card relative overflow-hidden rounded-2xl p-4">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 top-0 h-1.5"
                style={{ backgroundColor: data.modifier.accent || "#f59e0b" }}
              />

              <div className="flex flex-wrap items-start gap-3">
                <div className="grid size-14 shrink-0 place-items-center rounded-2xl border-2 border-[#3a2110] bg-gradient-to-b from-[#fff5dc] to-[#ecd29e] text-3xl shadow-[0_2px_0_#3a2110]">
                  {data.modifier.emoji}
                </div>
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="inline-flex items-center gap-1 rounded-full border border-[#3a2110]/25 bg-[var(--sb-well)] px-2 py-0.5 text-[10px] font-black text-[var(--sb-muted)] sm:hidden">
                      <Calendar className="size-3" aria-hidden="true" />
                      {dateLabel}
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full border border-amber-700/35 bg-amber-400/20 px-2 py-0.5 text-[10px] font-black text-amber-900 dark:text-amber-200">
                      <Grid3x3 className="size-3" aria-hidden="true" />
                      {data.modifier.gridSize}×{data.modifier.gridSize}
                    </span>
                    {data.stage.initialState.energy > 0 && (
                      <span className="inline-flex items-center gap-1 rounded-full border border-sky-700/35 bg-sky-500/15 px-2 py-0.5 text-[10px] font-black text-sky-900 dark:text-sky-200">
                        <BatteryCharging className="size-3" aria-hidden="true" />
                        {data.stage.initialState.energy} sức
                      </span>
                    )}
                    {data.modifier.concepts.map((c) => (
                      <span
                        key={c}
                        className="rounded-full border border-[var(--sb-border)] bg-[var(--sb-well)] px-2 py-0.5 text-[10px] font-extrabold text-[var(--sb-muted)]"
                      >
                        {c}
                      </span>
                    ))}
                  </div>
                  <h3 className="text-base font-black tracking-tight text-[var(--sb-ink)] sm:text-lg">
                    {data.modifier.name}
                  </h3>
                  <p className="text-xs font-bold text-[#9e5415] dark:text-[#ffd466]">{data.modifier.tagline}</p>
                  {data.modifier.desc && (
                    <p className="text-[11.5px] font-medium leading-relaxed text-[var(--sb-muted)]">
                      {data.modifier.desc}
                    </p>
                  )}
                </div>
              </div>

              {/* Rules List */}
              {rulesList.length > 0 && (
                <div className="sb-well mt-3 space-y-1 rounded-xl p-3">
                  <div className="text-[10px] font-black uppercase tracking-wide text-[var(--sb-subtle)]">
                    Luật đấu hôm nay
                  </div>
                  <ul className="space-y-1 text-[11.5px] font-semibold text-[var(--sb-ink)]">
                    {rulesList.map((r, idx) => (
                      <li key={idx} className="flex items-start gap-1.5">
                        <span className="mt-1 size-1.5 shrink-0 rounded-full bg-[#d98a1c]" />
                        <span>{r}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Reward Pills */}
              <div className="mt-3 flex flex-wrap items-center gap-1.5 text-[11px] font-black">
                <span className="inline-flex items-center gap-1 rounded-xl border border-amber-700/35 bg-amber-400/20 px-2.5 py-1 text-amber-900 dark:text-amber-200">
                  <Coins className="size-3.5" aria-hidden="true" />
                  Hoàn thành: +{data.rewards.participateCoins} Xu
                </span>
                <span className="inline-flex items-center gap-1 rounded-xl border border-emerald-700/35 bg-emerald-500/15 px-2.5 py-1 text-emerald-900 dark:text-emerald-200">
                  <Sparkles className="size-3.5" aria-hidden="true" />
                  Đạt 3★: +{data.rewards.threeStarCoins} Xu · +{data.rewards.threeStarTokens} Token
                </span>
                <span className="inline-flex items-center gap-1 rounded-xl border border-violet-700/35 bg-violet-500/15 px-2.5 py-1 text-violet-900 dark:text-violet-200">
                  <Zap className="size-3.5" aria-hidden="true" />
                  +{data.rewards.xp} XP
                </span>
              </div>
            </div>

            {/* 2. Personal Best + Primary Launch CTA */}
            <div className="sb-well flex flex-wrap items-center justify-between gap-3 rounded-2xl p-3.5 sm:p-4">
              <div className="min-w-0 space-y-1">
                <div className="text-[10.5px] font-black uppercase tracking-wide text-[var(--sb-subtle)]">
                  Thành tích hôm nay của bạn
                </div>
                {data.myEntry ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-lg font-black tabular-nums text-[var(--sb-ink)]">
                      {data.myEntry.score} điểm
                    </span>
                    <div className="flex items-center gap-0.5" aria-label={`${data.myEntry.stars} sao`}>
                      {[1, 2, 3].map((n) => (
                        <Star
                          key={n}
                          className={cn(
                            "size-4",
                            n <= data.myEntry!.stars
                              ? "fill-amber-400 text-amber-600 dark:text-amber-300"
                              : "text-[var(--sb-border)]",
                          )}
                        />
                      ))}
                    </div>
                    <span className="rounded-md border border-[var(--sb-border)] bg-[var(--sb-card)] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[var(--sb-muted)]">
                      {data.myEntry.steps} bước · {data.myEntry.language === "cpp" ? "C++" : "PY"}
                    </span>
                    {data.myEntry.rewardClaimed && (
                      <span className="inline-flex items-center gap-1 text-[10.5px] font-black text-emerald-700 dark:text-emerald-300">
                        <CheckCircle2 className="size-3.5" aria-hidden="true" />
                        Đã nhận quà ngày
                      </span>
                    )}
                  </div>
                ) : (
                  <p className="text-xs font-bold text-[var(--sb-muted)]">
                    Chưa có bài nộp hôm nay — nộp bài để nhận +{data.rewards.participateCoins} Xu &amp; +35 điểm Lễ Hội!
                  </p>
                )}
              </div>

              <button
                type="button"
                data-start-daily-btn
                onClick={() => onPlayDaily(data.stage, data.modifier, data.dayKey)}
                className="sb-btn sb-btn-gold h-10 shrink-0 px-5 text-xs sm:text-sm"
              >
                <Rocket className="size-4" aria-hidden="true" />
                Vào Sân Đấu Code Ngay!
              </button>
            </div>

            {/* 3. BXH Đấu Ngày Hôm Nay */}
            <div className="sb-card rounded-2xl p-3.5 sm:p-4">
              <div className="mb-2.5 flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-black text-[var(--sb-ink)]">
                  <Trophy className="size-4 text-amber-600 dark:text-amber-300" aria-hidden="true" />
                  <span>BXH Đấu Ngày Hôm Nay</span>
                </div>
                <span className="text-[10.5px] font-bold text-[var(--sb-subtle)]">
                  Chỉ xem Replay chuyển động — ẩn mã nguồn
                </span>
              </div>

              {data.leaderboard.length === 0 ? (
                <div className="sb-well rounded-xl px-4 py-6 text-center text-xs font-semibold text-[var(--sb-muted)]">
                  Chưa có ai ghi danh hôm nay — bấm <strong>Vào Sân Đấu Code Ngay!</strong> để lên Top 1!
                </div>
              ) : (
                <ul className="space-y-1.5">
                  {data.leaderboard.map((entry) => {
                    const isMine = data.myEntry?.id === entry.id;
                    const rankStyle =
                      entry.rank === 1
                        ? "border-amber-600 bg-amber-400/30 text-amber-900 dark:text-amber-200"
                        : entry.rank === 2
                          ? "border-slate-500/50 bg-slate-400/20 text-[var(--sb-ink)]"
                          : entry.rank === 3
                            ? "border-orange-700/45 bg-orange-500/20 text-orange-900 dark:text-orange-200"
                            : "border-[var(--sb-border)] bg-[var(--sb-card)] text-[var(--sb-muted)]";
                    return (
                      <li
                        key={entry.id}
                        className={cn(
                          "flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs",
                          isMine
                            ? "border-[#d98a1c] bg-amber-400/20"
                            : "border-[var(--sb-border)] bg-[var(--sb-well)]",
                        )}
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <span
                            className={cn(
                              "grid size-6 shrink-0 place-items-center rounded-lg border font-mono text-[10.5px] font-black tabular-nums",
                              rankStyle,
                            )}
                          >
                            #{entry.rank}
                          </span>
                          <StudentAvatar
                            fullName={entry.displayName}
                            avatarUrl={entry.avatarUrl}
                            mascotId={entry.selectedMascot}
                            size="sm"
                            showName={false}
                            clickable={false}
                          />
                          <span className="truncate font-black text-[var(--sb-ink)]">{entry.displayName}</span>
                          <span className="rounded bg-black/10 px-1.5 py-px font-mono text-[9.5px] font-black uppercase text-[var(--sb-muted)]">
                            {entry.language === "cpp" ? "C++" : "PY"}
                          </span>
                        </div>

                        <div className="flex shrink-0 items-center gap-2">
                          <span className="font-mono font-black tabular-nums text-[var(--sb-ink)]">
                            {entry.score}đ
                          </span>
                          <span className="hidden font-mono text-[10px] font-bold text-[var(--sb-subtle)] sm:inline">
                            {entry.steps}b
                          </span>
                          <span className="text-[11px] tracking-tighter text-amber-600 dark:text-amber-300">
                            {"★".repeat(Math.max(0, Math.min(3, entry.stars)))}
                          </span>
                          {entry.hasReplay && (
                            <button
                              type="button"
                              data-watch-daily-replay={entry.id}
                              onClick={() => onWatchDailyReplay(entry.id)}
                              className="sb-btn sb-btn-sky h-7 px-2.5 text-[10.5px]"
                            >
                              <Play className="size-2.5 fill-current" aria-hidden="true" />
                              Xem
                            </button>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>
        )}
      </div>
    </StorybookModal>
  );
}
