import { useCallback, useEffect, useRef, useState } from "react";
import { Check, Copy } from "lucide-react";
import { cn } from "../../lib/utils";
import { triggerUiFeedback } from "../../lib/uiFeedback";

interface CopyButtonProps {
  value: string;
  label?: string;
  copiedLabel?: string;
  className?: string;
  size?: "xs" | "sm" | "icon";
  title?: string;
}

/**
 * Inline morphing Copy -> Checkmark button (Emil Kowalski / Rauno Freiberg pattern).
 * Gives local, immediate tactile feedback directly on the trigger with zero layout shift.
 */
export function CopyButton({
  value,
  label,
  copiedLabel = "Đã chép",
  className,
  size = "sm",
  title = "Sao chép",
}: CopyButtonProps) {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, []);

  const handleCopy = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = value;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand("copy");
      } finally {
        document.body.removeChild(ta);
      }
    }
    triggerUiFeedback("success");
    setCopied(true);
    if (timerRef.current) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => setCopied(false), 1800);
  }, [value]);

  const sizeClass =
    size === "icon"
      ? "size-7"
      : size === "xs"
        ? "h-6 gap-1 px-2 text-[11px]"
        : "h-7 gap-1.5 px-2.5 text-xs";

  return (
    <button
      type="button"
      onClick={() => void handleCopy()}
      aria-label={copied ? copiedLabel : title}
      title={copied ? copiedLabel : title}
      className={cn(
        "relative inline-flex shrink-0 items-center justify-center rounded-md border border-border bg-card font-medium transition-[color,background-color,border-color,transform] duration-150 ease-[cubic-bezier(0.16,1,0.3,1)] hover:border-foreground/20 hover:bg-muted active:scale-[0.95]",
        copied ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300" : "text-muted-foreground hover:text-foreground",
        sizeClass,
        className,
      )}
    >
      <span className="relative grid size-3.5 shrink-0 place-items-center">
        <Copy
          className={cn(
            "absolute size-3.5 transition-[opacity,transform] duration-150 ease-[cubic-bezier(0.16,1,0.3,1)]",
            copied ? "scale-50 opacity-0" : "scale-100 opacity-100",
          )}
        />
        <Check
          className={cn(
            "absolute size-3.5 text-emerald-600 transition-[opacity,transform] duration-200 ease-[cubic-bezier(0.34,1.56,0.64,1)] dark:text-emerald-400",
            copied ? "scale-100 opacity-100" : "scale-50 opacity-0",
          )}
        />
      </span>
      {label && <span>{copied ? copiedLabel : label}</span>}
    </button>
  );
}
