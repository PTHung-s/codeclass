import { useEffect, useState, useCallback } from "react";
import api from "../lib/api";
import { CodeDuelState } from "../lib/codeDuelTypes";
import { useCodeDuelSocket } from "./useCodeDuelSocket";

/**
 * Merge the live WS state with a REST snapshot so a page has data even before
 * the socket joins (or if WebSockets are unavailable). The WS payload is
 * authoritative; the REST snapshot fills the gap on first load.
 */
export function useCodeDuelMatch(matchId: string | null, viewerUserId?: string) {
  const { connected, state, panelStates, tabEvents, readyStates, lock, clearLock, sendMessage, sendTransientMessage, judgingResults, judgingTotal, liveTestResults, clearLiveTests, kicked } =
    useCodeDuelSocket(matchId, viewerUserId);
  const [snapshot, setSnapshot] = useState<CodeDuelState | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!matchId) return;
    try {
      const res = await api.get<CodeDuelState>(`/code-duel/${matchId}`);
      if (res.data?.match?.id !== matchId) throw new Error("Invalid Code Duel snapshot");
      setSnapshot(res.data);
      setError(null);
    } catch (err: any) {
      setError(err?.response?.data?.error || "Không thể tải trận đấu.");
    } finally {
      setLoading(false);
    }
  }, [matchId]);

  useEffect(() => {
    setLoading(true);
    refresh();
  }, [refresh]);

  useEffect(() => {
    if (connected || !matchId) return;
    const timer = window.setInterval(() => void refresh(), 3_000);
    return () => window.clearInterval(timer);
  }, [connected, matchId, refresh]);

  // Merge WS dynamic state with REST role-scoped snapshot:
  // WS broadcasts public state (stripped of unverified code for privacy),
  // while REST snapshot carries the viewer's private/staff view (full code, mySubmission, isStaff).
  const live = connected && state?.match?.id === matchId ? state : null;
  const matchState = live
    ? {
        ...live,
        players: snapshot?.isStaff ? snapshot.players : live.players,
        isStaff: snapshot?.isStaff ?? live.isStaff,
        mySubmission: live.mySubmission ?? (snapshot?.match.currentRoundIndex === live.match.currentRoundIndex ? snapshot?.mySubmission : undefined),
        reveal: snapshot?.reveal?.round.id === live.reveal?.round.id ? snapshot?.reveal ?? live.reveal : live.reveal,
      }
    : snapshot;

  return {
    connected,
    loading,
    error,
    state: matchState,
    isStaff: matchState?.isStaff ?? false,
    panelStates,
    tabEvents,
    readyStates,
    lock,
    clearLock,
    sendMessage,
    sendTransientMessage,
    refresh,
    judgingResults,
    judgingTotal,
    liveTestResults,
    clearLiveTests,
    kicked,
  };
}
