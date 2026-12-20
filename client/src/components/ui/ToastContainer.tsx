import { useState, useEffect, useCallback, useRef } from "react";
import { X, CheckCircle2, AlertTriangle, Info, AlertCircle } from "lucide-react";
import { triggerUiFeedback } from "../../lib/uiFeedback";

interface Toast {
  id: string;
  title: string;
  message: string;
  type: "success" | "warning" | "info" | "error";
  duration?: number;
}

const DEFAULT_DURATION = 5000;
const EXIT_MS = 180;

// Neutral frosted card for every toast — only the icon and GPU progress hairline carry color.
const typeConfig = {
  success: {
    icon: CheckCircle2,
    iconColor: "text-emerald-600 dark:text-emerald-400",
    progressBg: "bg-emerald-500/80",
  },
  warning: {
    icon: AlertTriangle,
    iconColor: "text-amber-600 dark:text-amber-400",
    progressBg: "bg-amber-500/80",
  },
  info: {
    icon: Info,
    iconColor: "text-primary",
    progressBg: "bg-primary/80",
  },
  error: {
    icon: AlertCircle,
    iconColor: "text-destructive",
    progressBg: "bg-destructive/80",
  },
};

function ToastItem({
  toast,
  onRemove,
}: {
  toast: Toast;
  onRemove: (id: string) => void;
}) {
  const duration = toast.duration ?? DEFAULT_DURATION;
  const [exiting, setExiting] = useState(false);
  const [paused, setPaused] = useState(false);
  const remainingRef = useRef(duration);
  const startedAtRef = useRef(Date.now());
  const removeTimerRef = useRef<number | null>(null);
  const exitTimerRef = useRef<number | null>(null);

  const startExit = useCallback(() => {
    setExiting((prev) => {
      if (prev) return prev;
      if (removeTimerRef.current) {
        window.clearTimeout(removeTimerRef.current);
        removeTimerRef.current = null;
      }
      exitTimerRef.current = window.setTimeout(() => onRemove(toast.id), EXIT_MS);
      return true;
    });
  }, [onRemove, toast.id]);

  // Pause-on-hover timer synced with the GPU scaleX progress bar
  useEffect(() => {
    if (exiting || paused) return;
    startedAtRef.current = Date.now();
    removeTimerRef.current = window.setTimeout(startExit, Math.max(0, remainingRef.current));
    return () => {
      if (removeTimerRef.current) {
        window.clearTimeout(removeTimerRef.current);
        removeTimerRef.current = null;
      }
      remainingRef.current = Math.max(0, remainingRef.current - (Date.now() - startedAtRef.current));
    };
  }, [exiting, paused, startExit]);

  useEffect(() => {
    return () => {
      if (removeTimerRef.current) window.clearTimeout(removeTimerRef.current);
      if (exitTimerRef.current) window.clearTimeout(exitTimerRef.current);
    };
  }, []);

  const config = typeConfig[toast.type];
  const Icon = config.icon;

  return (
    <div
      role={toast.type === "error" ? "alert" : "status"}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      className={`${exiting ? "toast-out" : "toast-in"} pointer-events-auto relative overflow-hidden rounded-xl border border-border/80 bg-card/95 shadow-elevated backdrop-blur-md transition-[border-color,box-shadow] duration-150 hover:border-foreground/20`}
    >
      <div className="flex items-start gap-3 p-3.5 sm:p-4">
        <Icon className={`toast-icon-pop mt-0.5 size-5 shrink-0 ${config.iconColor}`} />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold leading-snug text-foreground">{toast.title}</p>
          {toast.message && (
            <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">{toast.message}</p>
          )}
        </div>
        <button
          type="button"
          aria-label="Đóng thông báo"
          onClick={startExit}
          className="shrink-0 rounded-full p-1 text-muted-foreground opacity-65 transition-[opacity,background-color,color,transform] duration-150 hover:bg-muted hover:text-foreground hover:opacity-100 active:scale-90"
        >
          <X className="size-4" />
        </button>
      </div>
      {/* GPU-composited progress hairline (scaleX, zero layout thrash, pauses on hover) */}
      <div className="h-[2px] w-full overflow-hidden bg-muted/70">
        <div
          className={`toast-progress-bar h-full w-full ${config.progressBg}`}
          style={{
            animationDuration: `${duration}ms`,
            animationPlayState: paused || exiting ? "paused" : "running",
          }}
        />
      </div>
    </div>
  );
}

export default function ToastContainer() {
  const [toasts, setToasts] = useState<Toast[]>([]);

  const removeToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  useEffect(() => {
    const handler = (e: Event) => {
      const toast = (e as CustomEvent).detail as Toast;
      setToasts((prev) => {
        if (prev.some((t) => t.id === toast.id)) return prev;
        if (toast.type === "success") triggerUiFeedback("success");
        else if (toast.type === "error") triggerUiFeedback("error");
        else if (toast.type === "warning") triggerUiFeedback("warning");
        return [...prev.slice(-3), toast]; // cap visible stack at 4 crisp toasts
      });
    };

    window.addEventListener("codeclass:toast", handler);
    return () => window.removeEventListener("codeclass:toast", handler);
  }, []);

  if (toasts.length === 0) return null;

  return (
    <div className="pointer-events-none fixed right-3 top-14 z-[10000] flex w-full max-w-[calc(100vw-1.5rem)] flex-col gap-2 sm:right-4 sm:max-w-sm">
      {toasts.map((toast) => (
        <ToastItem key={toast.id} toast={toast} onRemove={removeToast} />
      ))}
    </div>
  );
}
