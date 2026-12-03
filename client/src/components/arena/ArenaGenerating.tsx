import type { ReactNode } from "react";
import { motion } from "framer-motion";
import { AlertTriangle, RotateCw } from "lucide-react";
import { Button } from "../ui/button";

/**
 * The wait while the AI writes the questions.
 *
 * `error` is the important part: the server broadcasts `arena_generation_failed`
 * and rolls the match back to the lobby when generation gives up, but nothing
 * listened for it, so the room sat on this spinner forever. Now the failure is
 * shown, with a retry for whoever can start the match.
 */
export function ArenaGenerating({
  icon,
  error,
  onRetry,
  retrying,
}: {
  icon: ReactNode;
  error?: string | null;
  onRetry?: () => void;
  retrying?: boolean;
}) {
  if (error) {
    return (
      <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 px-6 text-center">
        <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-amber-500/15">
          <AlertTriangle className="h-8 w-8 text-amber-400" />
        </div>
        <p className="text-lg font-bold text-slate-100">Chưa tạo được câu hỏi</p>
        <p className="max-w-md text-sm text-slate-400">{error}</p>
        {onRetry && (
          <Button onClick={onRetry} disabled={retrying} className="mt-1 gap-2 bg-blue-600 hover:bg-blue-500">
            <RotateCw className={retrying ? "h-4 w-4 animate-spin" : "h-4 w-4"} /> Thử lại
          </Button>
        )}
      </div>
    );
  }

  return (
    <div role="status" className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 px-6 text-center">
      <span aria-hidden="true" className="motion-safe:animate-[spin_2s_linear_infinite]">{icon}</span>
      <p className="text-base font-semibold text-slate-100">Đang chuẩn bị câu hỏi…</p>
    </div>
  );
}

export function ArenaCountdown({ seconds }: { seconds: number }) {
  const n = Math.max(1, seconds);
  return (
    <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3">
      <p className="text-sm font-semibold uppercase tracking-widest text-blue-300">Chuẩn bị</p>
      <motion.div
        key={n}
        initial={{ scale: 1.6, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        exit={{ scale: 0.5, opacity: 0 }}
        className="text-8xl font-black tabular-nums text-blue-400"
      >
        {n}
      </motion.div>
      <p className="text-sm text-slate-400">Câu hỏi đầu tiên sắp xuất hiện!</p>
    </div>
  );
}
