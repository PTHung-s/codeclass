import { useEffect, useId, useRef, useState } from "react";
import { Check, ChevronDown } from "lucide-react";
import { cn } from "../../lib/utils";

export interface CompactSelectOption {
  value: string;
  label: string;
  count?: number;
  indent?: boolean;
}

interface CompactSelectProps {
  value: string;
  onChange: (value: string) => void;
  options: CompactSelectOption[];
  placeholder?: string;
  ariaLabel: string;
  active?: boolean;
  align?: "left" | "right";
  className?: string;
  menuClassName?: string;
}

/**
 * Lightweight, cross-browser select button + themed dropdown popover.
 * Avoids native `<select>` double-arrow / height / baseline / dark-mode quirks.
 */
export function CompactSelect({
  value,
  onChange,
  options,
  placeholder,
  ariaLabel,
  active,
  align = "left",
  className,
  menuClassName,
}: CompactSelectProps) {
  const [open, setOpen] = useState(false);
  const [highlight, setHighlight] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const listId = useId();

  const selectedIndex = options.findIndex((o) => o.value === value);
  const selected = selectedIndex >= 0 ? options[selectedIndex] : undefined;
  const isActive = active ?? Boolean(value);

  useEffect(() => {
    if (!open) return;
    setHighlight(selectedIndex >= 0 ? selectedIndex : 0);
    const onPointerDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open, selectedIndex]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (!open) {
        setOpen(true);
      } else {
        setHighlight((i) => (i + 1) % Math.max(1, options.length));
      }
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (!open) {
        setOpen(true);
      } else {
        setHighlight((i) => (i - 1 + options.length) % Math.max(1, options.length));
      }
    } else if (e.key === "Enter" || e.key === " ") {
      if (open && options[highlight]) {
        e.preventDefault();
        onChange(options[highlight].value);
        setOpen(false);
      }
    }
  };

  return (
    <div ref={rootRef} className={cn("relative inline-flex", className)}>
      <button
        type="button"
        role="combobox"
        aria-label={ariaLabel}
        aria-expanded={open}
        aria-controls={listId}
        aria-haspopup="listbox"
        onClick={() => setOpen((v) => !v)}
        onKeyDown={handleKeyDown}
        className={cn(
          "inline-flex h-8 w-full items-center justify-between gap-1.5 whitespace-nowrap rounded-md border border-input bg-card px-2.5 text-xs font-medium text-foreground outline-none transition-colors hover:border-primary/45 focus-visible:ring-2 focus-visible:ring-ring/30",
          isActive && "border-primary/45 bg-primary/5 text-primary",
          open && "border-primary/50",
        )}
      >
        <span className="truncate">{selected?.label ?? placeholder ?? ""}</span>
        <ChevronDown
          className={cn(
            "size-3.5 shrink-0 text-muted-foreground transition-transform duration-150",
            open && "rotate-180",
            isActive && "text-primary/80",
          )}
        />
      </button>

      {open && (
        <div
          id={listId}
          role="listbox"
          aria-label={ariaLabel}
          className={cn(
            "dropdown-in absolute top-full z-40 mt-1 max-h-64 min-w-[160px] overflow-y-auto rounded-lg border border-border bg-popover p-1 text-popover-foreground shadow-lg",
            align === "right" ? "right-0" : "left-0",
            menuClassName,
          )}
        >
          {options.map((opt, idx) => {
            const isSelected = opt.value === value;
            const isHighlighted = idx === highlight;
            return (
              <button
                key={`${opt.value}-${idx}`}
                type="button"
                role="option"
                aria-selected={isSelected}
                onMouseEnter={() => setHighlight(idx)}
                onClick={() => {
                  onChange(opt.value);
                  setOpen(false);
                }}
                className={cn(
                  "flex w-full items-center justify-between gap-3 rounded-[6px] py-1.5 pr-2 text-left text-xs transition-colors",
                  opt.indent ? "pl-5" : "pl-2",
                  isHighlighted && "bg-muted/80",
                  isSelected
                    ? "font-semibold text-primary"
                    : "font-normal text-popover-foreground",
                )}
              >
                <span className="flex min-w-0 items-center gap-1.5 truncate">
                  <Check
                    className={cn(
                      "size-3 shrink-0",
                      isSelected ? "opacity-100 text-primary" : "opacity-0",
                    )}
                  />
                  <span className="truncate">{opt.label}</span>
                </span>
                {typeof opt.count === "number" && (
                  <span className="shrink-0 text-[11px] tabular-nums text-muted-foreground">
                    {opt.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
