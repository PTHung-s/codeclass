import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import api from "../lib/api";
import { socketSubscribe } from "../lib/socket";
import { useAuthContext } from "../contexts/AuthContext";

const RELEVANT_EVENTS = new Set([
  "attendance.updated",
  "attendance.reviewed",
  "attendance.auto_recorded",
  "attendance.session_started",
  "attendance.session_ended",
  "attendance.roster_updated",
  "__socket_open",
]);

/**
 * Live count of pending attendance / leave requests for staff sidebar badges.
 */
export function usePendingAttendance(enabled = true): number {
  const { user } = useAuthContext();
  const qc = useQueryClient();
  const isStaff =
    enabled &&
    Boolean(user && (user.role === "admin" || user.role === "teacher" || user.role === "teaching_assistant"));

  useEffect(() => {
    if (!isStaff) return;
    return socketSubscribe((msg) => {
      if (typeof msg?.type === "string" && RELEVANT_EVENTS.has(msg.type)) {
        void qc.invalidateQueries({ queryKey: ["attendance-pending-count"] });
      }
    });
  }, [isStaff, qc]);

  const query = useQuery<{ count: number }>({
    queryKey: ["attendance-pending-count"],
    queryFn: () => api.get<{ count: number }>("/attendance/pending-count").then((r) => r.data),
    enabled: isStaff,
    staleTime: 15_000,
    refetchInterval: 60_000,
  });

  return isStaff ? (query.data?.count ?? 0) : 0;
}
