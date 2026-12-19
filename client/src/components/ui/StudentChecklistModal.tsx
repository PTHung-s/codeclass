import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import api from "../../lib/api";
import { X, Star, ChevronRight, ChevronDown, ExternalLink, Map as MapIcon, User, Check, Clock } from "lucide-react";
import { StudentName } from "./StudentName";
import { Button } from "./button";

interface StudentChecklistModalProps {
  open: boolean;
  onClose: () => void;
  studentId: string;
  studentName: string;
  studentNickname?: string | null;
  studentEmail: string;
}

interface ChecklistProblem {
  id: string;
  title: string;
  difficulty: "easy" | "medium" | "hard" | string;
  passed: boolean;
  attempted?: boolean;
}

interface ChecklistItem {
  id: string;
  label: string;
  problems?: ChecklistProblem[];
  linkedTotal?: number;
  linkedPassed?: number;
}

interface ChecklistGroup {
  title: string;
  items: ChecklistItem[];
  stars?: number;
  completed?: number;
  total?: number;
}

interface ChecklistResponse {
  groups?: ChecklistGroup[];
  summary?: {
    totalUnique: number;
    passedUnique: number;
    attemptedUnique?: number;
  };
}

function StarDisplay({ stars }: { stars: number }) {
  const full = Math.floor(stars);
  const half = stars - full >= 0.4;
  const empty = Math.max(0, 5 - full - (half ? 1 : 0));
  return (
    <span className="inline-flex shrink-0 items-center gap-0.5" aria-label={`${stars} trên 5 sao`}>
      {Array.from({ length: full }).map((_, i) => (
        <Star key={`f${i}`} className="w-3.5 h-3.5 fill-amber-400 text-amber-400" aria-hidden="true" />
      ))}
      {half && (
        <span className="relative" aria-hidden="true">
          <Star className="w-3.5 h-3.5 text-muted-foreground/25 fill-muted-foreground/25" />
          <span className="absolute inset-0 overflow-hidden w-[50%]">
            <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
          </span>
        </span>
      )}
      {Array.from({ length: empty }).map((_, i) => (
        <Star key={`e${i}`} className="w-3.5 h-3.5 text-muted-foreground/25 fill-muted-foreground/25" aria-hidden="true" />
      ))}
    </span>
  );
}

export default function StudentChecklistModal({ open, onClose, studentId, studentName, studentNickname, studentEmail }: StudentChecklistModalProps) {
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, onClose]);

  const { data, isLoading, isError, refetch } = useQuery<ChecklistResponse>({
    queryKey: ["student-checklist", studentId],
    queryFn: () => api.get(`/teacher/students/${studentId}/checklist`).then((r) => r.data),
    enabled: open,
  });

  if (!open) return null;

  let overallTotal = data?.summary?.totalUnique;
  let overallPassed = data?.summary?.passedUnique;
  if (overallTotal === undefined || overallPassed === undefined) {
    const uniqueIds = new Set<string>();
    const passedIds = new Set<string>();
    for (const g of data?.groups ?? []) {
      for (const item of g.items ?? []) {
        for (const p of item.problems ?? []) {
          uniqueIds.add(p.id);
          if (p.passed) passedIds.add(p.id);
        }
      }
    }
    overallTotal = uniqueIds.size;
    overallPassed = passedIds.size;
  }
  const overallPct = overallTotal > 0 ? Math.round((overallPassed / overallTotal) * 100) : 0;

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-4">
      <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={onClose} aria-hidden="true" />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Lộ trình của học sinh"
        className="relative flex max-h-[85vh] w-full max-w-2xl flex-col rounded-2xl border border-border bg-card text-foreground shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-border px-4 py-3.5 shrink-0 sm:px-6 sm:py-4">
          <div className="min-w-0">
            <div className="mb-1 flex items-center gap-2">
              <MapIcon className="w-5 h-5 shrink-0 text-primary" aria-hidden="true" />
              <h2 className="text-base font-bold text-foreground sm:text-lg">Lộ trình của học sinh</h2>
            </div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
              <div className="flex min-w-0 items-center gap-1.5 text-muted-foreground">
                <User className="w-4 h-4 shrink-0" aria-hidden="true" />
                <StudentName fullName={studentName} nickname={studentNickname} primaryClassName="text-sm font-semibold text-foreground" />
              </div>
              <span className="truncate text-xs text-muted-foreground">{studentEmail}</span>
              <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-xs font-semibold tabular-nums text-primary">
                {overallPassed}/{overallTotal} bài ({overallPct}%)
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="shrink-0 rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-auto px-4 py-3 sm:px-6 sm:py-4">
          {isLoading ? (
            <div role="status" className="py-8 text-center text-sm text-muted-foreground">Đang tải...</div>
          ) : isError ? (
            <div role="alert" className="flex flex-col items-center justify-center gap-2.5 py-8 text-center text-sm text-muted-foreground">
              <span>Không tải được lộ trình của học sinh.</span>
              <Button type="button" size="sm" variant="outline" onClick={() => void refetch()}>Thử lại</Button>
            </div>
          ) : data?.groups?.map((group) => {
            const groupTotal = group.total ?? 0;
            const groupCompleted = group.completed ?? 0;
            return (
              <div key={group.title}>
                <div className="flex items-center gap-3 py-3">
                  <span className="text-sm font-medium tracking-wide text-muted-foreground">{group.title}</span>
                  <span className="flex-1 border-t border-border" />
                  {groupTotal > 0 && (
                    <span className="inline-flex items-center gap-2 text-xs tabular-nums text-muted-foreground">
                      <span>{groupCompleted}/{groupTotal}</span>
                      {typeof group.stars === "number" && <StarDisplay stars={group.stars} />}
                    </span>
                  )}
                </div>

                {group.items.map((item) => {
                  const isExpanded = expanded[item.id] || false;
                  const problems = item.problems ?? [];
                  const hasProblems = problems.length > 0;
                  const total = item.linkedTotal || 0;
                  const passed = item.linkedPassed || 0;
                  const pct = hasProblems && total > 0 ? Math.round((passed / total) * 100) : 0;
                  const isComplete = hasProblems && total > 0 && passed >= total;
                  const stars = total === 0 ? 0 : Math.min(5, Math.round((passed / total) * 10) / 2);

                  return (
                    <div key={item.id}>
                      <button
                        type="button"
                        disabled={!hasProblems}
                        aria-expanded={hasProblems ? isExpanded : undefined}
                        onClick={() => hasProblems && setExpanded((prev) => ({ ...prev, [item.id]: !prev[item.id] }))}
                        className={`flex w-full items-center gap-3 rounded-lg px-2 py-2.5 text-left transition-colors ${hasProblems ? "cursor-pointer hover:bg-muted/60" : "cursor-default opacity-50"}`}
                      >
                        <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-xs ${
                          isComplete
                            ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                            : pct > 0
                              ? "bg-amber-500/15 text-amber-600 dark:text-amber-400"
                              : "bg-muted text-muted-foreground"
                        }`}>
                          {isComplete ? "✓" : pct > 0 ? "◐" : "○"}
                        </span>
                        <span className="min-w-0 flex-1 text-sm text-foreground">{item.label}</span>
                        <StarDisplay stars={stars} />
                        <span className={`w-12 shrink-0 text-right text-xs font-medium tabular-nums ${
                          isComplete
                            ? "text-emerald-600 dark:text-emerald-400"
                            : pct > 0
                              ? "text-amber-600 dark:text-amber-400"
                              : "text-muted-foreground"
                        }`}>
                          {hasProblems ? `${passed}/${total}` : ""}
                        </span>
                        {hasProblems && (isExpanded
                          ? <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                          : <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                        )}
                      </button>

                      {isExpanded && hasProblems && (
                        <div className="ml-6 space-y-0.5 border-l-2 border-border py-1 pl-3 sm:ml-8 sm:pl-4">
                          {problems.map((p, i) => (
                            <Link
                              key={p.id}
                              to={`/problems/${p.id}`}
                              onClick={onClose}
                              className={`group flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 transition-colors hover:bg-muted/70 ${
                                p.passed
                                  ? "bg-emerald-500/10"
                                  : p.attempted
                                    ? "bg-amber-500/10"
                                    : ""
                              }`}
                            >
                              <span
                                title={p.passed ? "Đã giải" : p.attempted ? "Đã thử" : "Chưa làm"}
                                className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border text-[9px] ${
                                  p.passed
                                    ? "border-emerald-500 bg-emerald-500 text-white"
                                    : p.attempted
                                      ? "border-amber-500 bg-amber-500/15 text-amber-600 dark:text-amber-400"
                                      : "border-border text-muted-foreground"
                                }`}
                              >
                                {p.passed ? <Check className="h-2.5 w-2.5" aria-hidden="true" /> : p.attempted ? <Clock className="h-2.5 w-2.5" aria-hidden="true" /> : i + 1}
                              </span>
                              <span className={`min-w-0 flex-1 truncate text-sm ${
                                p.passed
                                  ? "font-medium text-emerald-700 dark:text-emerald-300"
                                  : p.attempted
                                    ? "text-amber-700 dark:text-amber-300"
                                    : "text-foreground/85"
                              }`}>
                                {p.title}
                              </span>
                              <span className={`shrink-0 text-[10px] font-medium ${
                                p.difficulty === "easy"
                                  ? "text-emerald-600 dark:text-emerald-400"
                                  : p.difficulty === "medium"
                                    ? "text-amber-600 dark:text-amber-400"
                                    : "text-rose-600 dark:text-rose-400"
                              }`}>
                                {p.difficulty === "easy" ? "Dễ" : p.difficulty === "medium" ? "TB" : "Khó"}
                              </span>
                              <ExternalLink className="h-3 w-3 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" aria-hidden="true" />
                            </Link>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
