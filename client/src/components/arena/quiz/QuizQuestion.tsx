import { useCallback, useEffect, useRef, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Eye, Send } from "lucide-react";
import api from "../../../lib/api";
import { cn } from "../../../lib/utils";
import { Button } from "../../ui/button";
import { ArenaMarkdown } from "../ArenaMarkdown";
import type { ArenaState } from "../../../lib/arenaTypes";

export const LETTERS = ["A", "B", "C", "D", "E", "F"];

/**
 * The live quiz question: statement on top, options below, submit bar pinned to
 * the bottom of the shell. Same skeleton as DebugQuestion so both arenas feel
 * like the same product.
 */
export function QuizQuestion({
  state,
  arenaId,
  isPlayer,
}: {
  state: ArenaState;
  arenaId: string;
  isPlayer: boolean;
}) {
  const q = state.question;
  const [selected, setSelected] = useState<number | null>(state.myAnswer?.selectedIndex ?? null);
  const [changes, setChanges] = useState(0);
  const [message, setMessage] = useState<string | null>(null);
  const startedAt = useRef(performance.now());
  const autoFiredRef = useRef<string | null>(null);
  const submitted = !!state.myAnswer?.answeredAt;
  const [locked, setLocked] = useState(false);

  const submitMu = useMutation({
    mutationFn: (selectedIndex: number) =>
      api
        .post(`/arenas/${arenaId}/questions/${q?.id}/answer`, {
          selectedIndex,
          responseTimeMs: Math.round(performance.now() - startedAt.current),
          activeTimeMs: Math.round(performance.now() - startedAt.current),
          changeCount: changes,
        })
        .then((response) => response.data as { ok: boolean }),
  });

  useEffect(() => {
    startedAt.current = performance.now();
    setSelected(state.myAnswer?.selectedIndex ?? null);
    setChanges(0);
    setMessage(null);
    setLocked(false);
    autoFiredRef.current = null;
  }, [q?.id, state.myAnswer?.selectedIndex]);

  const effLocked = submitted || locked || submitMu.isPending;
  const mutateAnswer = submitMu.mutateAsync;

  const choose = useCallback((index: number) => {
    if (index === selected) return;
    setSelected(index);
    setChanges((value) => value + 1);
    setMessage(null);
  }, [selected]);

  const submitAnswer = useCallback(async (index: number, { auto = false } = {}) => {
    if (effLocked || !isPlayer || !q) return;
    if (!auto && state.remainingSeconds <= 0) return;
    try {
      const result = await mutateAnswer(index);
      if (result.ok) {
        setLocked(true);
        setMessage(auto ? "⏰ Hết giờ — hệ thống tự nộp đáp án." : "Đã chốt đáp án");
      } else {
        setMessage("Câu này đã đóng.");
      }
    } catch (error: any) {
      if (!auto) {
        setMessage(error?.response?.data?.error || "Không thể nộp đáp án");
      }
    }
  }, [effLocked, isPlayer, mutateAnswer, q, state.remainingSeconds]);

  const submit = useCallback(async () => {
    if (selected === null) return;
    await submitAnswer(selected);
  }, [selected, submitAnswer]);

  useEffect(() => {
    if (!isPlayer || !q || effLocked || state.remainingSeconds <= 0) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.repeat || event.defaultPrevented || event.isComposing || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      if (event.target instanceof HTMLElement && event.target.closest("input, textarea, select, [contenteditable], [role=dialog]")) return;

      if (/^[1-4]$/.test(event.key)) {
        const index = Number(event.key) - 1;
        if (index >= (q.options?.length ?? 0)) return;
        event.preventDefault();
        choose(index);
      } else if (event.key === "Enter" && selected !== null) {
        if (event.target instanceof HTMLElement && event.target.closest("a, summary, button:not([data-quiz-option])")) return;
        event.preventDefault();
        void submit();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [choose, effLocked, isPlayer, q, selected, state.remainingSeconds, submit]);

  const latestQuizRef = useRef({ selected, effLocked, submitAnswer });
  latestQuizRef.current = { selected, effLocked, submitAnswer };

  // Auto-submit the current pick on the final tick (<= 1s), once per question.
  useEffect(() => {
    if (!isPlayer || !q || effLocked || selected === null) return;
    if (state.remainingSeconds > 1) return;
    if (autoFiredRef.current === q.id) return;
    autoFiredRef.current = q.id;
    void submitAnswer(selected, { auto: true });
  }, [state.remainingSeconds, q?.id, selected, effLocked, isPlayer, submitAnswer]);

  // Fallback timer from 2s so a dropped/jittered 1s tick never cancels auto-submit.
  useEffect(() => {
    if (!isPlayer || !q || effLocked || state.remainingSeconds !== 2) return;
    if (autoFiredRef.current === q.id) return;
    const timer = window.setTimeout(() => {
      const { selected: curSelected, effLocked: curLocked, submitAnswer: doSubmit } = latestQuizRef.current;
      if (curLocked || curSelected === null || autoFiredRef.current === q.id) return;
      autoFiredRef.current = q.id;
      void doSubmit(curSelected, { auto: true });
    }, 1100);
    return () => window.clearTimeout(timer);
  }, [state.remainingSeconds, q?.id, effLocked, isPlayer]);

  if (!q) return <div className="flex flex-1 items-center justify-center text-sm text-slate-400">Đang tải câu hỏi...</div>;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="shrink-0 border-b border-slate-800 bg-[#0E1728]">
        <div className="mx-auto flex max-w-5xl items-start justify-between gap-3 px-3 py-2.5 sm:px-4">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-blue-300">
              Câu {q.orderIndex + 1}/{state.match.questionCount}
            </p>
            <h2 className="break-words text-base font-bold text-slate-50">{q.title}</h2>
          </div>
          <span className="shrink-0 rounded-full bg-slate-800 px-2 py-1 text-[10px] font-semibold text-slate-300">
            Độ khó {Number(q.effectiveDifficulty || q.difficulty || 3).toFixed(2)}
          </span>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-5xl space-y-2.5 px-3 py-3 sm:px-4">
          <div className="rounded-xl border border-slate-800 bg-[#0E1728] p-3">
            <ArenaMarkdown content={q.statement} />
          </div>

          {isPlayer ? (
            <div className="grid gap-2 lg:grid-cols-2">
              {(q.options || []).map((option, index) => (
                <button
                  key={`${q.id}-${index}`}
                  type="button"
                  disabled={effLocked || state.remainingSeconds <= 0}
                  aria-pressed={selected === index}
                  aria-keyshortcuts={index < 4 ? String(index + 1) : undefined}
                  data-quiz-option
                  onClick={() => choose(index)}
                  className={cn(
                    "flex min-w-0 items-start gap-2.5 rounded-xl border px-3 py-2.5 text-left transition",
                    selected === index
                      ? "border-blue-400/70 bg-blue-500/15"
                      : "border-slate-800 bg-[#0E1728] hover:border-slate-700 hover:bg-slate-800/60",
                    effLocked && "cursor-default opacity-80",
                  )}
                >
                  <span
                    className={cn(
                      "flex size-7 shrink-0 items-center justify-center rounded-full border text-xs font-bold",
                      selected === index
                        ? "border-blue-400 bg-blue-500 text-white"
                        : "border-slate-600 text-slate-400",
                    )}
                  >
                    {LETTERS[index]}
                  </span>
                  <ArenaMarkdown content={option} className="flex-1 self-center" />
                </button>
              ))}
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-slate-800 bg-[#0E1728] p-8 text-center text-sm text-slate-400">
              <Eye className="size-8 opacity-40" />
              Giáo viên và khán giả chỉ thấy tiến độ. Đáp án sẽ hiện sau khi hết giờ.
            </div>
          )}
        </div>
      </div>

      {isPlayer && (
        <div className="shrink-0 border-t border-slate-800 bg-[#0E1728]">
          <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-3 py-2 sm:px-4">
            <span className="min-w-0 flex-1 truncate text-xs text-slate-400">
              {submitMu.isPending ? "Đang nộp…" : message || (effLocked ? "Đã chốt đáp án" : state.remainingSeconds <= 0 ? "Hết giờ" : <span className="hidden sm:inline">1–4 chọn · Enter chốt</span>)}
            </span>
            <Button
              onClick={submit}
              disabled={selected === null || effLocked || state.remainingSeconds <= 0}
              aria-keyshortcuts="Enter"
              size="sm"
              className="shrink-0 gap-1 bg-blue-600 hover:bg-blue-500"
            >
              <Send className="h-4 w-4" /> Chốt đáp án
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
