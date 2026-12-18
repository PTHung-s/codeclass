import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import api from "../lib/api";
import { socketSubscribe } from "../lib/socket";
import { useAuthContext } from "../contexts/AuthContext";

export interface LiveWhiteboardSummaryItem {
  id: string;
  title: string;
  courseTitle: string | null;
  ownerName: string;
  onlineCount: number;
  lastActiveAt: string;
}

export interface LiveWhiteboardSummary {
  liveCount: number;
  boards: LiveWhiteboardSummaryItem[];
}

export function useLiveWhiteboards(enabled = true) {
  const { user } = useAuthContext();
  const qc = useQueryClient();

  useEffect(() => {
    if (!user || !enabled) return;
    return socketSubscribe((msg) => {
      if (msg?.type === "wb_list_changed" || msg?.type === "wb_live_banner") {
        void qc.invalidateQueries({ queryKey: ["whiteboards-live-summary"] });
        void qc.invalidateQueries({ queryKey: ["whiteboards-list"] });
      }
    });
  }, [user, enabled, qc]);

  return useQuery<LiveWhiteboardSummary>({
    queryKey: ["whiteboards-live-summary"],
    queryFn: () => api.get("/whiteboards/live-summary").then((r) => r.data),
    enabled: Boolean(user) && enabled,
    staleTime: 30_000,
    refetchInterval: 60_000,
    retry: false,
  });
}
