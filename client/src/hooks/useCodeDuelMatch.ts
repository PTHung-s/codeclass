import { useEffect, useState, useCallback, useRef, useMemo } from "react";
import api from "../lib/api";
import { CodeDuelState, CodeDuelSubmissionPublic } from "../lib/codeDuelTypes";
import { useCodeDuelSocket } from "./useCodeDuelSocket";

function mergeReveal(
  liveReveal: CodeDuelState["reveal"],
  snapshotReveal: CodeDuelState["reveal"] | undefined,
  isStaffView: boolean,
): CodeDuelState["reveal"] {
  if (!liveReveal) return null;
  if (!snapshotReveal || snapshotReveal.round.id !== liveReveal.round.id) return liveReveal;

  const snapById = new Map<string, CodeDuelSubmissionPublic>();
  for (const s of snapshotReveal.all || []) snapById.set(s.id, s);
  for (const s of snapshotReveal.top3 || []) {
    if (!snapById.has(s.id)) snapById.set(s.id, s);
  }

  const mergeSub = (liveSub: CodeDuelSubmissionPublic): CodeDuelSubmissionPublic => {
    const snapSub = snapById.get(liveSub.id);
    if (!snapSub) return liveSub;
    return {
      ...snapSub,
      ...liveSub,
      fullName: isStaffView ? (snapSub.fullName || liveSub.fullName) : liveSub.fullName,
      code: liveSub.code || snapSub.code,
      isVerified: liveSub.isVerified || snapSub.isVerified,
      verifiedComment: liveSub.isVerified
        ? (liveSub.verifiedComment ?? snapSub.verifiedComment)
        : (snapSub.verifiedComment ?? liveSub.verifiedComment),
      testPerTest: liveSub.testPerTest?.length ? liveSub.testPerTest : snapSub.testPerTest,
    };
  };

  return {
    round: liveReveal.round,
    top3: (liveReveal.top3 || []).map(mergeSub),
    all: (liveReveal.all || []).map(mergeSub),
  };
}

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
  const [restKicked, setRestKicked] = useState(false);
  const requestedUnknownIdsRef = useRef<Set<string>>(new Set());

  const refresh = useCallback(async () => {
    if (!matchId) return;
    try {
      const res = await api.get<CodeDuelState>(`/code-duel/${matchId}`);
      if (res.data?.match?.id !== matchId) throw new Error("Invalid Code Duel snapshot");
      setSnapshot(res.data);
      setError(null);
      setRestKicked(false);
    } catch (err: any) {
      if (err?.response?.status === 403 && err?.response?.data?.kicked) {
        setRestKicked(true);
      }
      setError(err?.response?.data?.error || "Không thể tải trận đấu.");
    } finally {
      setLoading(false);
    }
  }, [matchId]);

  useEffect(() => {
    setSnapshot(null);
    setError(null);
    setRestKicked(false);
    requestedUnknownIdsRef.current.clear();
    setLoading(true);
    refresh();
  }, [matchId, refresh]);

  useEffect(() => {
    if (connected || !matchId) return;
    const timer = window.setInterval(() => void refresh(), 3_000);
    return () => window.clearInterval(timer);
  }, [connected, matchId, refresh]);

  // Merge WS dynamic state with REST role-scoped snapshot:
  // WS broadcasts public state (stripped of unverified code for privacy),
  // while REST snapshot carries the viewer's private/staff view (full code, mySubmission, isStaff).
  const live = connected && state?.match?.id === matchId ? state : null;
  const isStaffView = snapshot?.isStaff ?? live?.isStaff ?? false;

  // When staff is viewing and a newly joined userId appears in live.players that
  // isn't in snapshot.players yet, refresh once to obtain their real fullName.
  useEffect(() => {
    if (!snapshot?.isStaff || !live?.players?.length) return;
    const known = new Set((snapshot.players || []).map((p) => p.userId));
    const unknown = live.players.filter(
      (p) => !known.has(p.userId) && !requestedUnknownIdsRef.current.has(p.userId),
    );
    if (unknown.length > 0) {
      unknown.forEach((p) => requestedUnknownIdsRef.current.add(p.userId));
      void refresh();
    }
  }, [live?.players, snapshot?.isStaff, snapshot?.players, refresh]);

  const matchState = useMemo(() => {
    if (!live) return snapshot;
    const snapPlayersById = new Map((snapshot?.players || []).map((p) => [p.userId, p]));
    const mergedPlayers = (live.players || []).map((p) => {
      if (!isStaffView) return p;
      const snapP = snapPlayersById.get(p.userId);
      if (!snapP) return p;
      return {
        ...p,
        fullName: snapP.fullName || p.fullName,
        nickname: snapP.nickname ?? p.nickname,
      };
    });
    return {
      ...live,
      players: mergedPlayers,
      isStaff: isStaffView,
      mySubmission: live.mySubmission ?? (snapshot?.match.currentRoundIndex === live.match.currentRoundIndex ? snapshot?.mySubmission : undefined),
      reveal: mergeReveal(live.reveal, snapshot?.reveal, isStaffView),
    };
  }, [live, snapshot, isStaffView]);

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
    kicked: kicked || restKicked,
  };
}
