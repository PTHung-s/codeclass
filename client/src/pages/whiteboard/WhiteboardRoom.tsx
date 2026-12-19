import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CaptureUpdateAction,
  Excalidraw,
  FONT_FAMILY,
  MainMenu,
  WelcomeScreen,
  exportToBlob,
  getCommonBounds,
  languages,
  reconcileElements,
  restoreElements,
} from "@excalidraw/excalidraw";
import "@excalidraw/excalidraw/index.css";
import type { ExcalidrawImperativeAPI, SocketId } from "@excalidraw/excalidraw/types";
import {
  BarChart3,
  BellRing,
  BookmarkPlus,
  Check,
  ChevronLeft,
  Clock,
  Code2,
  Compass,
  Copy,
  Eye,
  EyeOff,
  FileDown,
  FileText,
  GitBranch,
  Hand,
  History,
  KeyRound,
  Link2,
  Loader2,
  Lock,
  Maximize2,
  Minimize2,
  Moon,
  MoreHorizontal,
  NotebookPen,
  Palette,
  Pause,
  PenTool,
  Pin,
  Play,
  Plus,
  Radio,
  RotateCcw,
  Save,
  Settings,
  Sigma,
  Smile,
  Sun,
  Trash2,
  Unlock,
  User,
  Users,
  Volume2,
  VolumeX,
  Workflow,
  X,
} from "lucide-react";
import api from "../../lib/api";
import { socketIsOpen, socketSend, socketSendIfOpen, socketSubscribe } from "../../lib/socket";
import { openInCodeLab } from "../../lib/codeLabBridge";
import { useAuthContext } from "../../contexts/AuthContext";
import { useDarkMode } from "../../hooks/useDarkMode";
import { useToast } from "../../hooks/useToast";
import { useConfirmContext } from "../../hooks/useConfirm";
import { isStaff as checkIsStaff } from "../../lib/roles";
import { cn, getAnimalAvatarUrl, getAvatarBgColor } from "../../lib/utils";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import ProblemViewer from "../../components/ui/ProblemViewer";
import { ErrorState } from "../../components/ui/StateViews";
import "./whiteboard.css";
import {
  BOARD_SURFACES,
  type BoardSurface,
  type BoardSurfacePref,
  type FloatingReaction,
  type HandRaiseReason,
  type WhiteboardAccessMode,
  type WhiteboardCodePanel,
  type WhiteboardDetail,
  type WhiteboardFileMeta,
  type WhiteboardParticipant,
  type WhiteboardPinnedProblem,
  type WhiteboardPollView,
  type WhiteboardSnapshotDetail,
  type WhiteboardSpotlight,
  type WhiteboardStatus,
  type WhiteboardTimer,
  type WhiteboardViewport,
} from "./whiteboardTypes";
import {
  blobToDataUrl,
  chunkElementsByBytes,
  colorForUser,
  compactElementForSync,
  computeFollowViewport,
  createClientTabId,
  diffChangedElements,
  elementVersionKey,
  ensureUploadableImageBlob,
  exportWhiteboardToPdf,
  getRememberedBoardPin,
  getViewportCenter,
  hydrateWhiteboardFile,
  makeImageElement,
  playSoftChime,
  recordElementVersions,
  renderBoardPagesToBlobs,
  renderCodeCardToPng,
  uploadWhiteboardImage,
  uploadWhiteboardThumbnail,
} from "./whiteboardHelpers";
import { buildSlideFrame } from "./whiteboardTemplates";
import WhiteboardCodeDrawer, { createDefaultCodePanel } from "./WhiteboardCodeDrawer";
import WhiteboardHistoryDrawer from "./WhiteboardHistoryDrawer";
import { WhiteboardQuickDock, WhiteboardSpotlightOverlay } from "./WhiteboardQuickDock";
import {
  BoardSettingsDialog,
  CodeCardInsertDialog,
  DataStructureDialog,
  LatexInsertDialog,
  MermaidInsertDialog,
  PdfInsertDialog,
  PollCreateDialog,
  ProblemPickerDialog,
  SaveToLessonNoteDialog,
  TimerSetupDialog,
  type WhiteboardDialogKind,
} from "./WhiteboardToolDialogs";

// Serve Excalidraw bundled fonts locally (copied/served by Vite plugin) so school firewalls & offline work.
if (typeof window !== "undefined") {
  (window as any).EXCALIDRAW_ASSET_PATH = "/excalidraw-assets/";
}
// Excalidraw hides locales below its default completion threshold even though vi-VN.json is bundled;
// register it so `langCode="vi-VN"` activates Vietnamese UI (untranslated strings fall back to English).
if (Array.isArray(languages) && !languages.some((l) => l.code === "vi-VN")) {
  languages.push({ code: "vi-VN", label: "Tiếng Việt" });
}

const REACTIONS = ["👍", "❤️", "💡", "❓", "👏", "🔥"];
const SCENE_DEBOUNCE_MS = 75;
const VIEWPORT_THROTTLE_MS = 160;
const POINTER_THROTTLE_MS = 45;
const HEARTBEAT_MS = 25_000;
const MAX_WS_SCENE_BYTES = 110_000; // Above this, save over HTTP so large pastes never drop
const AUTO_THUMB_INTERVAL_MS = 150_000; // 2.5 min, captured only when idle
const AUTO_THUMB_IDLE_MS = 4_000;

function formatTimer(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, "0")}:${String(rem).padStart(2, "0")}`;
}

export default function WhiteboardRoom() {
  const { id: boardId = "" } = useParams<{ id: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { user } = useAuthContext();
  const { dark: appDark, theme: appTheme, setTheme: setAppTheme } = useDarkMode();
  const [surfacePref, setSurfacePref] = useState<BoardSurfacePref>(() => {
    try {
      const saved = localStorage.getItem("codeclass.wb.surface");
      if (saved === "auto" || saved === "light" || saved === "warm" || saved === "sage" || saved === "dark" || saved === "chalk") {
        return saved;
      }
    } catch { /* ignore */ }
    return "auto";
  });
  const [softMedia, setSoftMedia] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem("codeclass.wb.softMedia");
      return saved === null ? true : saved === "true";
    } catch {
      return true;
    }
  });
  const effectiveSurface: BoardSurface = useMemo(() => {
    if (surfacePref !== "auto") {
      const prefDark = surfacePref === "dark" || surfacePref === "chalk";
      // Keep board surface aligned with global dark/light polarity if the user changed
      // app theme from another page, avoiding mismatched portals/sidebars.
      if (prefDark === appDark) return surfacePref;
    }
    if (appTheme === "warm") return "warm";
    if (appDark) return "dark";
    return "light";
  }, [surfacePref, appTheme, appDark]);
  const dark = effectiveSurface === "dark" || effectiveSurface === "chalk";

  const handleSelectSurface = (next: BoardSurfacePref) => {
    setSurfacePref(next);
    try { localStorage.setItem("codeclass.wb.surface", next); } catch { /* ignore */ }
    if (next === "warm" && appTheme !== "warm") {
      setAppTheme("warm");
    } else if ((next === "light" || next === "sage") && (appDark || appTheme === "warm")) {
      setAppTheme("light");
    } else if ((next === "dark" || next === "chalk") && !appDark) {
      setAppTheme("dark");
    }
  };
  const toast = useToast();
  const confirm = useConfirmContext();
  const staff = checkIsStaff(user?.role);

  const clientTabIdRef = useRef<string>(createClientTabId());
  const rootRef = useRef<HTMLDivElement>(null);
  const canvasWrapRef = useRef<HTMLDivElement>(null);
  const [excalidrawAPI, setExcalidrawAPI] = useState<ExcalidrawImperativeAPI | null>(null);
  const apiRef = useRef<ExcalidrawImperativeAPI | null>(null);
  apiRef.current = excalidrawAPI;

  // Room state
  const [title, setTitle] = useState("");
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState("");
  const [status, setStatus] = useState<WhiteboardStatus>("live");
  const [ownerId, setOwnerId] = useState<string>("");
  const [courseId, setCourseId] = useState<string | null>(null);
  const [isPersonal, setIsPersonal] = useState(false);
  const [accessMode, setAccessMode] = useState<WhiteboardAccessMode>("all");
  const [allowAllDraw, setAllowAllDraw] = useState(false);
  const [lockStaffElements, setLockStaffElements] = useState(true);
  const [editors, setEditors] = useState<string[]>([]);
  const [participants, setParticipants] = useState<WhiteboardParticipant[]>([]);
  const [presenterId, setPresenterId] = useState<string | null>(null);
  const [lockFollow, setLockFollow] = useState(false);
  const [curtain, setCurtain] = useState(false);
  const [spotlight, setSpotlight] = useState<WhiteboardSpotlight | null>(null);
  const [spotlightActive, setSpotlightActive] = useState(false);
  const [timer, setTimer] = useState<WhiteboardTimer | null>(null);
  const [timerDisplaySec, setTimerDisplaySec] = useState<number>(0);
  const [poll, setPoll] = useState<WhiteboardPollView | null>(null);
  const [pollHistory, setPollHistory] = useState<WhiteboardPollView[]>([]);
  const [myVote, setMyVote] = useState<number | null>(null);
  const [codePanel, setCodePanel] = useState<WhiteboardCodePanel | null>(null);
  const [studentCodeDrawerOpen, setStudentCodeDrawerOpen] = useState(true);
  const [codeDrawerWidth, setCodeDrawerWidth] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem("codeclass.wb.codeWidth"));
      return Number.isFinite(saved) && saved >= 320 && saved <= 760 ? saved : 420;
    } catch {
      return 420;
    }
  });
  const [activeProblem, setActiveProblem] = useState<WhiteboardPinnedProblem | null>(null);
  const [problemDrawerOpen, setProblemDrawerOpen] = useState(false);
  const [historyDrawerOpen, setHistoryDrawerOpen] = useState(false);
  const [previewSnapshot, setPreviewSnapshot] = useState<WhiteboardSnapshotDetail | null>(null);
  const [replayLabel, setReplayLabel] = useState<string | null>(null);
  const [pinInput, setPinInput] = useState("");
  const [pinError, setPinError] = useState("");
  const [pinBusy, setPinBusy] = useState(false);
  const [initialPdf, setInitialPdf] = useState<{ title: string; url: string } | null>(null);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [savingNote, setSavingNote] = useState(false);
  const [muted, setMuted] = useState<boolean>(() => {
    try { return localStorage.getItem("codeclass.wb.muted") === "true"; } catch { return false; }
  });
  const [selectedAuthor, setSelectedAuthor] = useState<{ id: string; name: string } | null>(null);

  // Local UI state
  const [followTeacher, setFollowTeacher] = useState(!staff);
  const [handRaised, setHandRaised] = useState(false);
  const [connected, setConnected] = useState(socketIsOpen());
  const [saveState, setSaveState] = useState<"saved" | "saving" | "dirty">("saved");
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [activeDialog, setActiveDialog] = useState<WhiteboardDialogKind>(null);
  const [openMenu, setOpenMenu] = useState<null | "insert" | "more" | "people" | "reactions" | "hand" | "theme">(null);
  const [reactions, setReactions] = useState<FloatingReaction[]>([]);
  const [frames, setFrames] = useState<Array<{ id: string; name: string }>>([]);
  const [activeFrameIdx, setActiveFrameIdx] = useState(0);
  const [selectedCodeCard, setSelectedCodeCard] = useState<{ code: string; language: "cpp" | "python"; title?: string } | null>(null);
  const [notifying, setNotifying] = useState(false);
  const [initialDataReady, setInitialDataReady] = useState(false);
  const initialSceneRef = useRef<{ elements: any[]; appState: any } | null>(null);

  // Sync refs
  const localRevisionRef = useRef(0);
  const applyingRemoteRef = useRef(false);
  const lastRemoteViewportApplyRef = useRef(0);
  const latestPresenterViewportRef = useRef<WhiteboardViewport | null>(null);
  const sentVersionsRef = useRef<Map<string, string>>(new Map());
  const ackedVersionsRef = useRef<Map<string, string>>(new Map());
  const pendingIsFinalRef = useRef<boolean>(true);
  const lastLocalEditAtRef = useRef<number>(0);
  const lastUnackedSinceRef = useRef<number>(0);
  const wasDisconnectedRef = useRef<boolean>(false);
  const syncingUnackedRef = useRef<boolean>(false);
  const idleThumbTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saveStateRef = useRef(saveState);
  saveStateRef.current = saveState;
  const lastSentAppStateRef = useRef<string>("");
  const pendingSceneTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingElementsRef = useRef<Map<string, any>>(new Map());
  const pendingAppStateRef = useRef<Record<string, any> | null>(null);
  const lastViewportSentAtRef = useRef(0);
  const lastViewportKeyRef = useRef("");
  const viewportTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastPointerSentAtRef = useRef(0);
  const uploadedFileIdsRef = useRef<Set<string>>(new Set());
  const uploadingFileIdsRef = useRef<Set<string>>(new Set());
  const hydratedFileIdsRef = useRef<Set<string>>(new Set());
  const knownFilesMetaRef = useRef<Record<string, WhiteboardFileMeta>>({});
  const collaboratorsRef = useRef<Map<SocketId, any>>(new Map());
  const codeSyncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingCodePatchRef = useRef<Partial<WhiteboardCodePanel>>({});
  const followTeacherRef = useRef(followTeacher);
  followTeacherRef.current = followTeacher;
  const lockFollowRef = useRef(lockFollow);
  lockFollowRef.current = lockFollow;
  const staffRef = useRef(staff);
  staffRef.current = staff;
  const isPersonalRef = useRef(isPersonal);
  isPersonalRef.current = isPersonal;
  const isTimeTravel = Boolean(previewSnapshot || replayLabel);
  const isTimeTravelRef = useRef(isTimeTravel);
  isTimeTravelRef.current = isTimeTravel;
  const spotlightActiveRef = useRef(spotlightActive);
  spotlightActiveRef.current = spotlightActive;
  const lastSpotlightSentRef = useRef(0);
  const lastThumbAtRef = useRef(0);
  const lastProtectToastRef = useRef(0);
  const prevTimerSecRef = useRef<number>(0);
  const insertStackRef = useRef<{ viewCx: number; viewCy: number; nextY: number } | null>(null);

  const canManage = isPersonal ? ownerId === user?.id : staff;
  const canManageRef = useRef(canManage);
  canManageRef.current = canManage;

  const canDraw = !isTimeTravel && (isPersonal ? ownerId === user?.id : staff || allowAllDraw || (Boolean(user?.id) && editors.includes(user!.id)));
  const canDrawRef = useRef(canDraw);
  canDrawRef.current = canDraw;

  const isPresenter = staff && !isPersonal && (presenterId === null || presenterId === user?.id);
  const isPresenterRef = useRef(isPresenter);
  isPresenterRef.current = isPresenter;

  const raisedHandCount = useMemo(() => participants.filter((p) => p.handRaised).length, [participants]);

  // Reset per-board state when switching boardId
  useEffect(() => {
    setInitialDataReady(false);
    initialSceneRef.current = null;
    localRevisionRef.current = 0;
    sentVersionsRef.current.clear();
    ackedVersionsRef.current.clear();
    wasDisconnectedRef.current = false;
    lastUnackedSinceRef.current = 0;
    lastLocalEditAtRef.current = 0;
    if (idleThumbTimerRef.current) {
      clearTimeout(idleThumbTimerRef.current);
      idleThumbTimerRef.current = null;
    }
    uploadedFileIdsRef.current.clear();
    uploadingFileIdsRef.current.clear();
    hydratedFileIdsRef.current.clear();
    knownFilesMetaRef.current = {};
    collaboratorsRef.current.clear();
    latestPresenterViewportRef.current = null;
    setOpenMenu(null);
    setActiveDialog(null);
    setProblemDrawerOpen(false);
    setHistoryDrawerOpen(false);
    setPreviewSnapshot(null);
    setReplayLabel(null);
    setSpotlight(null);
    setSpotlightActive(false);
    setSelectedAuthor(null);
    setPinInput("");
    setPinError("");
    setHandRaised(false);
    insertStackRef.current = null;
    lastThumbAtRef.current = 0;
    setFollowTeacher(!staffRef.current);
  }, [boardId]);

  // Open PdfInsertDialog automatically when arriving from PaperReader ("Giảng trên bảng")
  useEffect(() => {
    const pdfUrl = searchParams.get("pdfUrl");
    const pdfTitle = searchParams.get("pdfTitle") || "Đề thi PDF";
    if (pdfUrl && initialDataReady && canDrawRef.current) {
      setInitialPdf({ url: pdfUrl, title: pdfTitle });
      setActiveDialog("pdf");
      const next = new URLSearchParams(searchParams);
      next.delete("pdfUrl");
      next.delete("pdfTitle");
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams, initialDataReady]);

  // Initial HTTP fetch
  const boardQ = useQuery<WhiteboardDetail>({
    queryKey: ["whiteboard-detail", boardId],
    queryFn: () => api.get<WhiteboardDetail>(`/whiteboards/${encodeURIComponent(boardId)}`).then((r) => r.data),
    enabled: Boolean(boardId && user),
    staleTime: 0,
    retry: false,
  });

  // Fetch full problem details only when user opens the pinned problem drawer
  const pinnedProblemQ = useQuery({
    queryKey: ["wb-pinned-problem", activeProblem?.id],
    queryFn: () =>
      api.get(`/problems/${encodeURIComponent(activeProblem!.id)}`).then((r) => r.data?.problem ?? r.data),
    enabled: Boolean(problemDrawerOpen && activeProblem?.id),
    staleTime: 60_000,
  });

  const hydrateMissingFiles = useCallback(async (filesMap: Record<string, WhiteboardFileMeta>, targetApi?: ExcalidrawImperativeAPI | null) => {
    const inst = targetApi ?? apiRef.current;
    if (!inst) return;
    const existing = inst.getFiles?.() ?? {};
    const toFetch = Object.values(filesMap).filter(
      (f) => f?.id && f.url && !existing[f.id] && !hydratedFileIdsRef.current.has(f.id),
    );
    if (toFetch.length === 0) return;
    const fetched: any[] = [];
    await Promise.allSettled(
      toFetch.map(async (meta) => {
        hydratedFileIdsRef.current.add(meta.id);
        uploadedFileIdsRef.current.add(meta.id);
        const data = await hydrateWhiteboardFile(meta);
        if (data) fetched.push(data);
        else hydratedFileIdsRef.current.delete(meta.id);
      }),
    );
    if (fetched.length > 0 && apiRef.current) {
      apiRef.current.addFiles(fetched);
    }
  }, []);

  const refreshFramesList = useCallback((elements: readonly any[]) => {
    const next = elements
      .filter((el) => el && !el.isDeleted && el.type === "frame")
      .sort((a, b) => (Math.abs(a.y - b.y) > 120 ? a.y - b.y : a.x - b.x))
      .map((el, idx) => ({ id: el.id as string, name: (el.name || `Slide ${idx + 1}`).trim() }));
    setFrames((prev) => {
      if (prev.length === next.length && prev.every((p, i) => p.id === next[i].id && p.name === next[i].name)) {
        return prev;
      }
      return next;
    });
  }, []);

  // Populate state once initial fetch arrives
  useEffect(() => {
    const data = boardQ.data;
    if (!data || initialDataReady) return;
    setTitle(data.title);
    setTitleDraft(data.title);
    setStatus(data.status);
    setOwnerId(data.ownerId);
    setCourseId(data.courseId ?? null);
    setIsPersonal(Boolean(data.isPersonal));
    setAccessMode(data.accessMode || "all");
    setAllowAllDraw(data.allowAllDraw);
    setLockStaffElements(data.lockStaffElements !== false);
    setEditors(data.editors ?? []);
    setParticipants(data.participants ?? []);
    setPresenterId(data.presenterId ?? null);
    setLockFollow(Boolean(data.lockFollow));
    setCurtain(Boolean(data.curtain));
    setSpotlight(data.spotlight ?? null);
    setTimer(data.timer ?? null);
    setPoll(data.poll ?? null);
    setPollHistory(Array.isArray(data.pollHistory) ? data.pollHistory : []);
    setMyVote(data.myVote ?? null);
    setCodePanel(data.codePanel ?? null);
    setActiveProblem(data.activeProblem ?? null);
    if (data.isPersonal) setFollowTeacher(false);
    if (data.viewport) latestPresenterViewportRef.current = data.viewport;
    localRevisionRef.current = data.revision ?? 0;

    const restored = restoreElements(data.elements as any, null, { refreshDimensions: false, repairBindings: true }) as any[];
    recordElementVersions(sentVersionsRef.current, restored);
    recordElementVersions(ackedVersionsRef.current, restored);
    refreshFramesList(restored);
    knownFilesMetaRef.current = { ...(data.files ?? {}) };
    for (const fid of Object.keys(knownFilesMetaRef.current)) uploadedFileIdsRef.current.add(fid);

    const savedApp = data.appState ?? {};
    initialSceneRef.current = {
      elements: restored,
      appState: {
        gridSize: savedApp.gridSize ?? 20,
        gridStep: savedApp.gridStep ?? 5,
        gridModeEnabled: Boolean(savedApp.gridModeEnabled),
        ...(savedApp.viewBackgroundColor ? { viewBackgroundColor: savedApp.viewBackgroundColor } : {}),
        currentItemFontFamily: FONT_FAMILY.Nunito,
        currentItemRoughness: 0,
        currentItemStrokeColor: "#1d1d1f",
      },
      ...(restored.length > 0 && !data.viewport ? { scrollToContent: true } : {}),
    } as any;
    lastSentAppStateRef.current = JSON.stringify({
      viewBackgroundColor: savedApp.viewBackgroundColor,
      gridSize: savedApp.gridSize ?? 20,
      gridModeEnabled: Boolean(savedApp.gridModeEnabled),
    });
    setInitialDataReady(true);
  }, [boardQ.data, initialDataReady, refreshFramesList]);

  // Apply remote presenter viewport cleanly on follower screens
  const applyFollowViewport = useCallback((vp: WhiteboardViewport) => {
    const inst = apiRef.current;
    if (!inst) return;
    const appState = inst.getAppState();
    const target = computeFollowViewport(vp, appState.width || window.innerWidth, appState.height || window.innerHeight);
    lastRemoteViewportApplyRef.current = Date.now();
    applyingRemoteRef.current = true;
    try {
      inst.updateScene({
        appState: {
          scrollX: target.scrollX,
          scrollY: target.scrollY,
          zoom: { value: target.zoom as any },
        },
        captureUpdate: CaptureUpdateAction.NEVER,
      });
    } finally {
      applyingRemoteRef.current = false;
    }
  }, []);

  // Once Excalidraw API mounts, hydrate stored files and snap student to presenter viewport if available
  useEffect(() => {
    if (!excalidrawAPI || !initialDataReady) return;
    void hydrateMissingFiles(knownFilesMetaRef.current, excalidrawAPI);
    if (!staffRef.current && followTeacherRef.current && latestPresenterViewportRef.current) {
      const t = setTimeout(() => {
        if (latestPresenterViewportRef.current) applyFollowViewport(latestPresenterViewportRef.current);
      }, 80);
      return () => clearTimeout(t);
    }
  }, [excalidrawAPI, initialDataReady, hydrateMissingFiles, applyFollowViewport]);

  // Sync full scene from HTTP (on reconnect gap, large paste, snapshot restore, or exiting replay)
  const resyncSceneFromServer = useCallback(async (replace = false) => {
    if (!boardId || !apiRef.current) return;
    try {
      const { data } = await api.get<WhiteboardDetail>(`/whiteboards/${encodeURIComponent(boardId)}`);
      localRevisionRef.current = replace ? (data.revision ?? 0) : Math.max(localRevisionRef.current, data.revision ?? 0);
      knownFilesMetaRef.current = replace ? { ...(data.files ?? {}) } : { ...knownFilesMetaRef.current, ...(data.files ?? {}) };
      for (const fid of Object.keys(knownFilesMetaRef.current)) uploadedFileIdsRef.current.add(fid);
      void hydrateMissingFiles(knownFilesMetaRef.current);
      const local = apiRef.current.getSceneElementsIncludingDeleted();
      const remote = restoreElements(data.elements as any, null, { refreshDimensions: false, repairBindings: true }) as any[];
      const merged = replace ? remote : reconcileElements(local as any, remote as any, apiRef.current.getAppState());
      if (replace) {
        sentVersionsRef.current.clear();
        ackedVersionsRef.current.clear();
        lastUnackedSinceRef.current = 0;
      }
      recordElementVersions(sentVersionsRef.current, merged);
      recordElementVersions(ackedVersionsRef.current, remote);
      refreshFramesList(merged);
      applyingRemoteRef.current = true;
      try {
        const nextApp: Record<string, any> = {};
        if (data.appState?.viewBackgroundColor !== undefined) nextApp.viewBackgroundColor = data.appState.viewBackgroundColor;
        if (data.appState?.gridSize !== undefined) nextApp.gridSize = data.appState.gridSize;
        if (data.appState?.gridModeEnabled !== undefined) nextApp.gridModeEnabled = data.appState.gridModeEnabled;
        apiRef.current.updateScene({
          elements: merged,
          ...(Object.keys(nextApp).length > 0 ? { appState: nextApp as any } : {}),
          captureUpdate: CaptureUpdateAction.NEVER,
        });
      } finally {
        applyingRemoteRef.current = false;
      }
      setCodePanel(data.codePanel ?? null);
      setActiveProblem(data.activeProblem ?? null);
    } catch {
      /* ignore transient fetch failure */
    }
  }, [boardId, hydrateMissingFiles, refreshFramesList]);

  // Capture & upload a tiny JPEG preview thumbnail only when idle (never interrupts handwriting)
  const runThumbnailCapture = useCallback(async () => {
    const inst = apiRef.current;
    if (!inst || !boardId || !canManageRef.current || isTimeTravelRef.current) return;
    const live = inst.getSceneElements().filter((e) => !e.isDeleted);
    if (live.length === 0) return;
    lastThumbAtRef.current = Date.now();
    try {
      const appState = inst.getAppState();
      const frameEls = live
        .filter((e) => e.type === "frame")
        .sort((a, b) => (Math.abs(a.y - b.y) > 120 ? a.y - b.y : a.x - b.x));
      let sample: readonly any[];
      if (frameEls.length > 0) {
        const first = frameEls[0];
        sample = [first, ...live.filter((e) => e.frameId === first.id)].slice(0, 1_200);
      } else {
        // Keep the latest 1,200 elements so dense handwritten boards never drop recent strokes
        sample = live.length > 1_200 ? live.slice(-1_200) : live;
      }
      const blob = await exportToBlob({
        elements: sample,
        appState: {
          ...appState,
          exportBackground: true,
          exportWithDarkMode: false,
          viewBackgroundColor: appState.viewBackgroundColor || "#ffffff",
        },
        files: inst.getFiles(),
        mimeType: "image/jpeg",
        quality: 0.72,
        maxWidthOrHeight: 520,
        exportPadding: 20,
      } as any);
      await uploadWhiteboardThumbnail(boardId, blob);
    } catch {
      /* fail soft */
    }
  }, [boardId]);

  const captureAndUploadThumbnail = useCallback(async (force = false) => {
    if (!apiRef.current || !boardId || !canManageRef.current || isTimeTravelRef.current) return;
    const now = Date.now();
    if (!force && now - lastThumbAtRef.current < AUTO_THUMB_INTERVAL_MS) return;
    if (force) {
      if (idleThumbTimerRef.current) {
        clearTimeout(idleThumbTimerRef.current);
        idleThumbTimerRef.current = null;
      }
      await runThumbnailCapture();
      return;
    }
    const sinceEdit = now - lastLocalEditAtRef.current;
    const waitMs = Math.max(0, AUTO_THUMB_IDLE_MS - sinceEdit);
    if (idleThumbTimerRef.current) clearTimeout(idleThumbTimerRef.current);
    idleThumbTimerRef.current = setTimeout(() => {
      idleThumbTimerRef.current = null;
      if (Date.now() - lastLocalEditAtRef.current < AUTO_THUMB_IDLE_MS - 200) return;
      const ric = (window as any).requestIdleCallback as ((cb: () => void, opts?: { timeout: number }) => void) | undefined;
      if (ric) ric(() => void runThumbnailCapture(), { timeout: 3_000 });
      else void runThumbnailCapture();
    }, waitMs);
  }, [boardId, runThumbnailCapture]);

  // Push any elements not yet acknowledged by the server over HTTP (recovers from offline gaps or dropped RPCs)
  const pushUnackedElementsViaHttp = useCallback(async (useKeepalive = false) => {
    const inst = apiRef.current;
    if (!inst || !boardId || !canDrawRef.current || isTimeTravelRef.current || syncingUnackedRef.current) return;
    const all = inst.getSceneElementsIncludingDeleted();
    const unacked = all.filter((el) => el?.id && elementVersionKey(el) !== ackedVersionsRef.current.get(el.id));
    if (unacked.length === 0) {
      lastUnackedSinceRef.current = 0;
      if (pendingElementsRef.current.size === 0 && !pendingAppStateRef.current) setSaveState("saved");
      return;
    }
    const compacted = unacked.map(compactElementForSync);
    const payload = {
      elements: compacted,
      appState: pendingAppStateRef.current ?? undefined,
      senderClientId: clientTabIdRef.current,
    };
    if (useKeepalive) {
      try {
        const body = JSON.stringify(payload);
        if (body.length < 58_000) {
          const token = localStorage.getItem("token");
          void fetch(`/api/whiteboards/${encodeURIComponent(boardId)}/scene`, {
            method: "POST",
            keepalive: true,
            headers: {
              "Content-Type": "application/json",
              ...(token ? { Authorization: `Bearer ${token}` } : {}),
            },
            body,
          });
        }
      } catch {
        /* ignore unload errors */
      }
      return;
    }
    syncingUnackedRef.current = true;
    setSaveState("saving");
    try {
      const res = await api.post(`/whiteboards/${encodeURIComponent(boardId)}/scene`, payload);
      localRevisionRef.current = Math.max(localRevisionRef.current, res.data?.revision ?? 0);
      recordElementVersions(sentVersionsRef.current, unacked);
      recordElementVersions(ackedVersionsRef.current, unacked);
      for (const el of unacked) pendingElementsRef.current.delete(el.id);
      pendingAppStateRef.current = null;
      lastUnackedSinceRef.current = 0;
      setSaveState("saved");
    } catch {
      setSaveState("dirty");
    } finally {
      syncingUnackedRef.current = false;
    }
  }, [boardId]);

  // Broadcast buffered local scene deltas (compacted to 0.1 px; never overflows Centrifugo's offline queue)
  const flushPendingScene = useCallback(async () => {
    pendingSceneTimerRef.current = null;
    if (!boardId || !canDrawRef.current) {
      pendingElementsRef.current.clear();
      pendingAppStateRef.current = null;
      return;
    }
    const rawElements = [...pendingElementsRef.current.values()];
    const appState = pendingAppStateRef.current;
    const isFinal = pendingIsFinalRef.current;
    pendingElementsRef.current.clear();
    pendingAppStateRef.current = null;
    pendingIsFinalRef.current = true;
    if (rawElements.length === 0 && !appState) return;

    const elements = rawElements.map(compactElementForSync);
    const { chunks, totalBytes } = chunkElementsByBytes(elements, 34_000);
    setSaveState("saving");

    if (totalBytes > MAX_WS_SCENE_BYTES || (elements.length > 0 && chunks.length === 0)) {
      // Large paste or element exceeding WS frame size -> send over HTTP
      try {
        const res = await api.post(`/whiteboards/${encodeURIComponent(boardId)}/scene`, {
          elements,
          appState: appState ?? undefined,
          senderClientId: clientTabIdRef.current,
        });
        localRevisionRef.current = Math.max(localRevisionRef.current, res.data?.revision ?? 0);
        recordElementVersions(ackedVersionsRef.current, rawElements);
        lastUnackedSinceRef.current = 0;
        setSaveState("saved");
      } catch {
        for (const el of rawElements) pendingElementsRef.current.set(el.id, el);
        if (appState) pendingAppStateRef.current = appState;
        setSaveState("dirty");
      }
      return;
    }

    // When offline, hold locally instead of flooding Centrifugo's 100-item FIFO queue;
    // `wb_joined` on reconnect will immediately flush all unacked strokes over HTTP.
    if (!socketIsOpen()) {
      for (const el of rawElements) pendingElementsRef.current.set(el.id, el);
      if (appState) pendingAppStateRef.current = appState;
      setSaveState("dirty");
      return;
    }

    if (chunks.length === 0 && appState) {
      socketSend("wb_scene_delta", {
        boardId,
        elements: [],
        appState,
        isFinal,
        senderClientId: clientTabIdRef.current,
      });
      return;
    }

    chunks.forEach((chunk, idx) => {
      socketSend("wb_scene_delta", {
        boardId,
        elements: chunk,
        appState: idx === 0 && appState ? appState : undefined,
        isFinal: isFinal && idx === chunks.length - 1,
        senderClientId: clientTabIdRef.current,
      });
    });
  }, [boardId]);

  const sendCurrentViewport = useCallback(
    (summon = false, force = false) => {
      if (!boardId || !staffRef.current || !apiRef.current) return;
      if (!force && !isPresenterRef.current) return;
      const appState = apiRef.current.getAppState();
      const payload = {
        boardId,
        scrollX: Math.round(appState.scrollX * 10) / 10,
        scrollY: Math.round(appState.scrollY * 10) / 10,
        zoom: Math.round((appState.zoom?.value || 1) * 1000) / 1000,
        width: Math.round(appState.width || window.innerWidth),
        height: Math.round(appState.height || window.innerHeight),
        summon,
        force,
        senderClientId: clientTabIdRef.current,
      };
      const key = `${payload.scrollX}|${payload.scrollY}|${payload.zoom}|${payload.width}|${payload.height}`;
      if (!summon && !force && key === lastViewportKeyRef.current) return;
      lastViewportKeyRef.current = key;
      lastViewportSentAtRef.current = Date.now();
      socketSendIfOpen("wb_viewport", payload);
    },
    [boardId],
  );

  // Realtime socket subscription + join/leave + heartbeat
  useEffect(() => {
    if (!boardId || !user || !initialDataReady) return;
    const join = () => {
      socketSend("wb_join", { boardId });
    };
    join();
    setConnected(socketIsOpen());

    const unsub = socketSubscribe((msg) => {
      if (!msg || typeof msg.type !== "string") return;
      if (msg.type === "__socket_open") {
        setConnected(true);
        join();
        return;
      }
      if (msg.type === "__socket_close") {
        setConnected(false);
        wasDisconnectedRef.current = true;
        return;
      }
      if (!msg.type.startsWith("wb_")) return;
      const p = msg.payload ?? {};
      if (p.boardId && p.boardId !== boardId) return;

      switch (msg.type) {
        case "wb_joined": {
          setStatus(p.status ?? "live");
          setAllowAllDraw(Boolean(p.allowAllDraw));
          if (typeof p.lockStaffElements === "boolean") setLockStaffElements(p.lockStaffElements);
          setEditors(Array.isArray(p.editors) ? p.editors : []);
          setParticipants(Array.isArray(p.participants) ? p.participants : []);
          setPresenterId(p.presenterId ?? null);
          setLockFollow(Boolean(p.lockFollow));
          setCurtain(Boolean(p.curtain));
          setSpotlight(p.spotlight ?? null);
          setTimer(p.timer ?? null);
          setPoll(p.poll ?? null);
          if (Array.isArray(p.pollHistory)) setPollHistory(p.pollHistory);
          if (p.myVote !== undefined) setMyVote(p.myVote);
          if (p.codePanel !== undefined) setCodePanel(p.codePanel);
          if (p.activeProblem !== undefined) setActiveProblem(p.activeProblem);
          if (p.files && typeof p.files === "object") {
            knownFilesMetaRef.current = { ...knownFilesMetaRef.current, ...p.files };
            void hydrateMissingFiles(knownFilesMetaRef.current);
          }
          if (p.viewport) {
            latestPresenterViewportRef.current = p.viewport;
            if (!staffRef.current && (followTeacherRef.current || p.lockFollow)) {
              applyFollowViewport(p.viewport);
            }
          }
          const reconnected = wasDisconnectedRef.current;
          wasDisconnectedRef.current = false;
          const serverAhead = typeof p.revision === "number" && p.revision > localRevisionRef.current;
          if (serverAhead) {
            void resyncSceneFromServer().then(() => {
              if (reconnected && canDrawRef.current) void pushUnackedElementsViaHttp();
            });
          } else if (reconnected && canDrawRef.current) {
            void pushUnackedElementsViaHttp();
          }
          if (staffRef.current) {
            setTimeout(() => sendCurrentViewport(false, false), 150);
          }
          break;
        }
        case "wb_presence": {
          setParticipants(Array.isArray(p.participants) ? p.participants : []);
          setPresenterId(p.presenterId ?? null);
          setAllowAllDraw(Boolean(p.allowAllDraw));
          if (typeof p.lockStaffElements === "boolean") setLockStaffElements(p.lockStaffElements);
          setEditors(Array.isArray(p.editors) ? p.editors : []);
          setLockFollow(Boolean(p.lockFollow));
          if (p.lockFollow && !staffRef.current) setFollowTeacher(true);
          const me = (p.participants as WhiteboardParticipant[] | undefined)?.find((x) => x.userId === user.id);
          if (me) setHandRaised(Boolean(me.handRaised));
          break;
        }
        case "wb_scene_delta": {
          if (p.senderClientId && p.senderClientId === clientTabIdRef.current) {
            if (typeof p.revision === "number") localRevisionRef.current = Math.max(localRevisionRef.current, p.revision);
            if (Array.isArray(p.elements) && p.elements.length > 0) {
              recordElementVersions(ackedVersionsRef.current, p.elements);
            }
            return;
          }
          if (p.protectedRevert) {
            const now = Date.now();
            if (now - lastProtectToastRef.current > 4000) {
              lastProtectToastRef.current = now;
              toast.info({ title: "Nét vẽ của giáo viên đang được khóa", message: "Bạn chỉ có thể chỉnh sửa/xóa nét của chính mình.", duration: 2500 });
            }
          }
          if (isTimeTravelRef.current) return;
          const inst = apiRef.current;
          if (!inst) return;
          if (typeof p.revision === "number") localRevisionRef.current = Math.max(localRevisionRef.current, p.revision);
          const incoming = Array.isArray(p.elements) ? p.elements : [];
          const local = inst.getSceneElementsIncludingDeleted();
          const merged = incoming.length > 0 ? reconcileElements(local as any, incoming as any, inst.getAppState()) : local;
          recordElementVersions(sentVersionsRef.current, merged);
          recordElementVersions(ackedVersionsRef.current, incoming);
          if (incoming.length > 0) refreshFramesList(merged);
          applyingRemoteRef.current = true;
          try {
            inst.updateScene({
              ...(incoming.length > 0 ? { elements: merged } : {}),
              ...(p.appState ? { appState: { ...p.appState } } : {}),
              captureUpdate: CaptureUpdateAction.NEVER,
            });
          } finally {
            applyingRemoteRef.current = false;
          }
          break;
        }
        case "wb_scene_sync_required": {
          if (p.senderClientId && p.senderClientId === clientTabIdRef.current) return;
          if (isTimeTravelRef.current) return;
          void resyncSceneFromServer(Boolean(p.replace));
          break;
        }
        case "wb_file_added": {
          if (p.file?.id) {
            knownFilesMetaRef.current[p.file.id] = p.file;
            uploadedFileIdsRef.current.add(p.file.id);
            void hydrateMissingFiles({ [p.file.id]: p.file });
          }
          break;
        }
        case "wb_cursor": {
          if (p.senderClientId && p.senderClientId === clientTabIdRef.current) return;
          if (p.userId === user.id) return;
          const inst = apiRef.current;
          if (!inst) return;
          const sid = String(p.userId) as SocketId;
          const nextMap = new Map(collaboratorsRef.current);
          nextMap.set(sid, {
            id: p.userId,
            socketId: sid,
            username: p.username || "Người dùng",
            color: colorForUser(p.userId, Boolean(p.isStaff)),
            pointer: {
              x: p.x,
              y: p.y,
              tool: p.tool === "laser" ? "laser" : "pointer",
              renderCursor: true,
              laserColor: p.isStaff ? "#ff2d55" : colorForUser(p.userId).background,
            },
            button: p.button === "down" ? "down" : "up",
          });
          collaboratorsRef.current = nextMap;
          inst.updateScene({ collaborators: nextMap, captureUpdate: CaptureUpdateAction.NEVER });
          break;
        }
        case "wb_cursor_remove": {
          const inst = apiRef.current;
          if (!inst || !p.userId) return;
          const sid = String(p.userId) as SocketId;
          if (collaboratorsRef.current.delete(sid)) {
            const nextMap = new Map(collaboratorsRef.current);
            collaboratorsRef.current = nextMap;
            inst.updateScene({ collaborators: nextMap, captureUpdate: CaptureUpdateAction.NEVER });
          }
          break;
        }
        case "wb_viewport": {
          if (p.senderClientId && p.senderClientId === clientTabIdRef.current) return;
          const vp = p.viewport as WhiteboardViewport | undefined;
          if (!vp) return;
          latestPresenterViewportRef.current = vp;
          if (p.summon && !staffRef.current) {
            setFollowTeacher(true);
            applyFollowViewport(vp);
            return;
          }
          if (!staffRef.current && (followTeacherRef.current || lockFollowRef.current)) {
            applyFollowViewport(vp);
          }
          break;
        }
        case "wb_curtain": {
          setCurtain(Boolean(p.active));
          break;
        }
        case "wb_cleared": {
          localRevisionRef.current = Math.max(localRevisionRef.current, p.revision ?? 0);
          sentVersionsRef.current.clear();
          ackedVersionsRef.current.clear();
          lastUnackedSinceRef.current = 0;
          if (isTimeTravelRef.current) break;
          const inst = apiRef.current;
          if (!inst) return;
          refreshFramesList([]);
          applyingRemoteRef.current = true;
          try {
            inst.updateScene({ elements: [], captureUpdate: CaptureUpdateAction.NEVER });
          } finally {
            applyingRemoteRef.current = false;
          }
          setSaveState("saved");
          break;
        }
        case "wb_saved": {
          if (typeof p.revision === "number") localRevisionRef.current = Math.max(localRevisionRef.current, p.revision);
          setSaveState("saved");
          void captureAndUploadThumbnail(false);
          break;
        }
        case "wb_snapshots_changed": {
          void qc.invalidateQueries({ queryKey: ["wb-snapshots", boardId] });
          break;
        }
        case "wb_spotlight": {
          if (p.senderClientId && p.senderClientId === clientTabIdRef.current) return;
          setSpotlight(p.spotlight ?? null);
          break;
        }
        case "wb_hand_alert": {
          if (staffRef.current && p.userId !== user.id) {
            playSoftChime("hand");
            toast.info({
              title: `${p.fullName || "Học sinh"} vừa giơ tay`,
              message: p.reason === "draw" ? "Muốn xin lên bảng vẽ." : "Có câu hỏi cần giải đáp.",
              duration: 3500,
            });
          }
          break;
        }
        case "wb_timer": {
          setTimer(p.timer ?? null);
          break;
        }
        case "wb_poll": {
          setPoll((prev) => {
            if (!p.poll) return null;
            if (staffRef.current && prev?.id === p.poll.id && prev?.voters && !p.poll.voters) {
              return { ...p.poll, voters: prev.voters };
            }
            return p.poll;
          });
          if (Array.isArray(p.pollHistory)) setPollHistory(p.pollHistory);
          if (p.resetVote || !p.poll) setMyVote(null);
          break;
        }
        case "wb_poll_detail": {
          if (!staffRef.current) break;
          if (p.poll !== undefined) setPoll(p.poll);
          if (Array.isArray(p.pollHistory)) setPollHistory(p.pollHistory);
          break;
        }
        case "wb_code_panel": {
          if (p.senderClientId && p.senderClientId === clientTabIdRef.current) return;
          const next = p.panel as WhiteboardCodePanel | null;
          setCodePanel(next);
          if (next?.open) setStudentCodeDrawerOpen(true);
          break;
        }
        case "wb_pin_problem": {
          setActiveProblem(p.problem ?? null);
          if (!p.problem) setProblemDrawerOpen(false);
          break;
        }
        case "wb_reaction": {
          if (!p.emoji) return;
          const item: FloatingReaction = {
            id: p.id || `${Date.now()}-${Math.random()}`,
            emoji: p.emoji,
            username: p.username || "",
            leftPct: 68 + Math.random() * 24,
          };
          setReactions((prev) => [...prev.slice(-14), item]);
          setTimeout(() => {
            setReactions((prev) => prev.filter((r) => r.id !== item.id));
          }, 2700);
          break;
        }
        case "wb_meta_updated": {
          if (typeof p.title === "string") {
            setTitle(p.title);
            setTitleDraft(p.title);
          }
          if (typeof p.status === "string") setStatus(p.status as WhiteboardStatus);
          if (typeof p.allowAllDraw === "boolean") setAllowAllDraw(p.allowAllDraw);
          if (typeof p.lockStaffElements === "boolean") setLockStaffElements(p.lockStaffElements);
          if (typeof p.accessMode === "string") setAccessMode(p.accessMode as WhiteboardAccessMode);
          break;
        }
        case "wb_deleted": {
          toast.info({ title: "Bảng đã bị xóa", message: "Giáo viên vừa xóa bảng dạy học này." });
          navigate("/whiteboard", { replace: true });
          break;
        }
        case "wb_error": {
          toast.error({ title: "Không thể vào bảng", message: p.message || "Lỗi kết nối bảng." });
          break;
        }
      }
    });

    const heartbeat = setInterval(() => {
      socketSendIfOpen("wb_ping", { boardId });
    }, HEARTBEAT_MS);

    return () => {
      unsub();
      clearInterval(heartbeat);
      if (pendingSceneTimerRef.current) {
        clearTimeout(pendingSceneTimerRef.current);
        void flushPendingScene();
      }
      if (viewportTimerRef.current) clearTimeout(viewportTimerRef.current);
      if (codeSyncTimerRef.current) clearTimeout(codeSyncTimerRef.current);
      if (idleThumbTimerRef.current) clearTimeout(idleThumbTimerRef.current);
      socketSendIfOpen("wb_leave", { boardId });
    };
  }, [
    boardId,
    user,
    initialDataReady,
    applyFollowViewport,
    captureAndUploadThumbnail,
    flushPendingScene,
    hydrateMissingFiles,
    navigate,
    pushUnackedElementsViaHttp,
    qc,
    refreshFramesList,
    resyncSceneFromServer,
    sendCurrentViewport,
    toast,
  ]);

  // Countdown timer ticker (with gentle chime when hitting 00:00)
  useEffect(() => {
    if (!timer) {
      prevTimerSecRef.current = 0;
      setTimerDisplaySec(0);
      return;
    }
    const tick = () => {
      const next =
        timer.running && timer.endAt
          ? Math.max(0, Math.ceil((timer.endAt - Date.now()) / 1000))
          : Math.max(0, timer.remainingSec);
      if (timer.running && prevTimerSecRef.current > 0 && next === 0) {
        playSoftChime("timer");
      }
      prevTimerSecRef.current = next;
      setTimerDisplaySec(next);
    };
    tick();
    if (!timer.running) return;
    const iv = setInterval(tick, 500);
    return () => clearInterval(iv);
  }, [timer]);

  // Close popovers on outside click / Escape
  useEffect(() => {
    if (!openMenu) return;
    const onDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest("[data-wb-menu-root]")) return;
      setOpenMenu(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpenMenu(null);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [openMenu]);

  // Fullscreen listener
  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onFs);
    return () => document.removeEventListener("fullscreenchange", onFs);
  }, []);

  // Student manual pan/zoom pauses follow mode (unless lockFollow is on)
  useEffect(() => {
    const el = canvasWrapRef.current;
    if (!el || staff) return;
    const pauseIfFree = () => {
      if (Date.now() - lastRemoteViewportApplyRef.current < 280) return;
      if (!lockFollowRef.current && followTeacherRef.current) {
        setFollowTeacher(false);
      }
    };
    el.addEventListener("wheel", pauseIfFree, { passive: true, capture: true });
    let dragging = false;
    let startX = 0;
    let startY = 0;
    const onDown = (e: PointerEvent) => {
      dragging = true;
      startX = e.clientX;
      startY = e.clientY;
    };
    const onMove = (e: PointerEvent) => {
      if (!dragging) return;
      if (Math.hypot(e.clientX - startX, e.clientY - startY) > 10) {
        dragging = false;
        pauseIfFree();
      }
    };
    const onUp = () => { dragging = false; };
    el.addEventListener("pointerdown", onDown, { passive: true, capture: true });
    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("pointerup", onUp, { passive: true });
    return () => {
      el.removeEventListener("wheel", pauseIfFree, { capture: true } as any);
      el.removeEventListener("pointerdown", onDown, { capture: true } as any);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
  }, [staff, initialDataReady]);

  // Ctrl+S manual save shortcut
  const handleManualSave = useCallback(async () => {
    if (!boardId || !canDrawRef.current || !apiRef.current) return;
    setSaveState("saving");
    try {
      const elements = apiRef.current.getSceneElementsIncludingDeleted().map(compactElementForSync);
      const rawElements = apiRef.current.getSceneElementsIncludingDeleted();
      const appState = apiRef.current.getAppState();
      const res = await api.post(`/whiteboards/${encodeURIComponent(boardId)}/scene`, {
        elements,
        appState: {
          viewBackgroundColor: appState.viewBackgroundColor,
          gridSize: appState.gridSize,
          gridModeEnabled: Boolean(appState.gridModeEnabled),
        },
        senderClientId: clientTabIdRef.current,
      });
      localRevisionRef.current = Math.max(localRevisionRef.current, res.data?.revision ?? 0);
      recordElementVersions(sentVersionsRef.current, rawElements);
      recordElementVersions(ackedVersionsRef.current, rawElements);
      pendingElementsRef.current.clear();
      pendingAppStateRef.current = null;
      lastUnackedSinceRef.current = 0;
      setSaveState("saved");
      void captureAndUploadThumbnail(true);
      toast.success({ title: "Đã lưu bảng", duration: 2000 });
    } catch (err: any) {
      setSaveState("dirty");
      toast.error({ title: "Lưu thất bại", message: err?.response?.data?.error || "Thử lại sau." });
    }
  }, [boardId, captureAndUploadThumbnail, toast]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        void handleManualSave();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [handleManualSave]);

  // Warn before closing/reloading tab if local strokes are still unsaved, and flush on tab hide
  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (canDrawRef.current && saveStateRef.current !== "saved") {
        void pushUnackedElementsViaHttp(true);
        e.preventDefault();
        e.returnValue = "";
      }
    };
    const onVisibility = () => {
      if (document.visibilityState === "hidden" && canDrawRef.current && saveStateRef.current !== "saved") {
        void pushUnackedElementsViaHttp(true);
      }
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [pushUnackedElementsViaHttp]);

  // Periodic safety net: if a Centrifugo RPC was silently dropped, retry unacked elements via HTTP
  useEffect(() => {
    if (!connected || saveState === "saved") return;
    const iv = setInterval(() => {
      if (!canDrawRef.current || syncingUnackedRef.current) return;
      if (lastUnackedSinceRef.current > 0 && Date.now() - lastUnackedSinceRef.current >= 6_000) {
        void pushUnackedElementsViaHttp(false);
      }
    }, 8_000);
    return () => clearInterval(iv);
  }, [connected, saveState, pushUnackedElementsViaHttp]);

  // Excalidraw onChange handler
  const handleExcalidrawChange = useCallback(
    (elements: readonly any[], appState: any, files: Record<string, any>) => {
      refreshFramesList(elements);

      // Detect selected Code Card for 1-click Code Lab / Code live handoff
      const selectedIds = appState?.selectedElementIds ? Object.keys(appState.selectedElementIds).filter((k) => appState.selectedElementIds[k]) : [];
      if (selectedIds.length === 1) {
        const sel = elements.find((el) => el.id === selectedIds[0]);
        const cc = sel?.customData?.codeclassCode;
        if (cc && typeof cc.code === "string") {
          setSelectedCodeCard((prev) => (prev?.code === cc.code && prev?.title === cc.title ? prev : cc));
        } else {
          setSelectedCodeCard((prev) => (prev ? null : prev));
        }
        const author = sel?.customData?.wbAuthor;
        if (staffRef.current && !isPersonalRef.current && author && !author.isStaff && author.id && author.name) {
          setSelectedAuthor((prev) => (prev?.id === author.id ? prev : { id: author.id, name: author.name }));
        } else {
          setSelectedAuthor((prev) => (prev ? null : prev));
        }
      } else {
        setSelectedCodeCard((prev) => (prev ? null : prev));
        setSelectedAuthor((prev) => (prev ? null : prev));
      }

      // Broadcast staff viewport when presenter pans/zooms
      if (staffRef.current && isPresenterRef.current && !applyingRemoteRef.current) {
        const now = Date.now();
        if (now - lastViewportSentAtRef.current >= VIEWPORT_THROTTLE_MS) {
          sendCurrentViewport(false, false);
        } else if (!viewportTimerRef.current) {
          viewportTimerRef.current = setTimeout(() => {
            viewportTimerRef.current = null;
            sendCurrentViewport(false, false);
          }, VIEWPORT_THROTTLE_MS);
        }
      }

      if (applyingRemoteRef.current || !canDrawRef.current) return;

      // Auto-upload newly pasted images from clipboard
      if (files && typeof files === "object") {
        for (const [fid, fdata] of Object.entries(files)) {
          if (!fdata?.dataURL || uploadedFileIdsRef.current.has(fid) || uploadingFileIdsRef.current.has(fid)) continue;
          uploadingFileIdsRef.current.add(fid);
          void ensureUploadableImageBlob(fdata.dataURL, fdata.mimeType)
            .then((blob) => uploadWhiteboardImage(boardId, blob, fid, `${fid}.png`))
            .then((meta) => {
              uploadedFileIdsRef.current.add(fid);
              knownFilesMetaRef.current[fid] = meta;
            })
            .catch(() => {
              /* retry on next change if transient */
            })
            .finally(() => {
              uploadingFileIdsRef.current.delete(fid);
            });
        }
      }

      // Diff changed elements & shared appState
      const changed = diffChangedElements(sentVersionsRef.current, elements);
      if (changed.length > 0) {
        const now = Date.now();
        lastLocalEditAtRef.current = now;
        if (!lastUnackedSinceRef.current) lastUnackedSinceRef.current = now;
        for (const el of changed) {
          pendingElementsRef.current.set(el.id, el);
        }
        recordElementVersions(sentVersionsRef.current, changed);
        const isMidDraw = Boolean(
          appState?.newElement || appState?.draggingElement || appState?.resizingElement || appState?.multiElement,
        );
        pendingIsFinalRef.current = !isMidDraw;
      }

      const sharedApp = {
        viewBackgroundColor: appState?.viewBackgroundColor,
        gridSize: appState?.gridSize ?? 20,
        gridModeEnabled: Boolean(appState?.gridModeEnabled),
      };
      const sharedAppKey = JSON.stringify(sharedApp);
      if (sharedAppKey !== lastSentAppStateRef.current) {
        lastSentAppStateRef.current = sharedAppKey;
        pendingAppStateRef.current = sharedApp;
      }

      if (pendingElementsRef.current.size > 0 || pendingAppStateRef.current) {
        setSaveState("dirty");
        if (!pendingSceneTimerRef.current) {
          pendingSceneTimerRef.current = setTimeout(() => {
            void flushPendingScene();
          }, SCENE_DEBOUNCE_MS);
        }
      }
    },
    [boardId, flushPendingScene, refreshFramesList, sendCurrentViewport],
  );

  // Excalidraw pointer/laser & spotlight broadcast
  const handlePointerUpdate = useCallback(
    (payload: { pointer: { x: number; y: number; tool: "pointer" | "laser" }; button: "down" | "up" }) => {
      if (!boardId || !canDrawRef.current || isPersonalRef.current) return;
      const now = Date.now();
      const px = Math.round(payload.pointer.x * 10) / 10;
      const py = Math.round(payload.pointer.y * 10) / 10;
      if (staffRef.current && spotlightActiveRef.current && now - lastSpotlightSentRef.current >= 35) {
        lastSpotlightSentRef.current = now;
        setSpotlight({ active: true, x: px, y: py, radius: 190, presenterId: user?.id || "" });
        socketSendIfOpen("wb_spotlight", { boardId, active: true, x: px, y: py, radius: 190, senderClientId: clientTabIdRef.current });
      }
      if (now - lastPointerSentAtRef.current < POINTER_THROTTLE_MS) return;
      lastPointerSentAtRef.current = now;
      socketSendIfOpen("wb_cursor", {
        boardId,
        x: px,
        y: py,
        tool: payload.pointer.tool,
        button: payload.button,
        senderClientId: clientTabIdRef.current,
      });
    },
    [boardId, user?.id],
  );

  // Append newly generated elements with smart vertical stacking when inserting consecutively without panning
  const appendElements = useCallback((newElements: any[], opts?: { centerInView?: boolean; autoStack?: boolean; select?: boolean }) => {
    const inst = apiRef.current;
    if (!inst || newElements.length === 0) return;
    let placed = newElements;
    const [minX, minY, maxX, maxY] = getCommonBounds(newElements as any);
    const boxH = Math.max(20, maxY - minY);
    const center = getViewportCenter(inst.getAppState());

    if (opts?.autoStack) {
      const prev = insertStackRef.current;
      const sameView = prev && Math.hypot(center.x - prev.viewCx, center.y - prev.viewCy) < 120;
      const hasExisting = inst.getSceneElements().some((e) => !e.isDeleted);
      const dx = Math.round(center.x - (minX + maxX) / 2);
      const targetTopY = sameView && hasExisting ? prev.nextY : Math.round(center.y - Math.min(boxH / 2, 220));
      const dy = targetTopY - minY;
      placed = newElements.map((el) => ({ ...el, x: el.x + dx, y: el.y + dy }));
      insertStackRef.current = { viewCx: center.x, viewCy: center.y, nextY: targetTopY + boxH + 40 };
    } else if (opts?.centerInView) {
      const dx = Math.round(center.x - (minX + maxX) / 2);
      const dy = Math.round(center.y - (minY + maxY) / 2);
      placed = newElements.map((el) => ({ ...el, x: el.x + dx, y: el.y + dy }));
    }
    const existing = inst.getSceneElementsIncludingDeleted();
    const restored = restoreElements(placed as any, null, { refreshDimensions: false, repairBindings: true }) as any[];
    const next = [...existing, ...restored];
    const selectedElementIds: Record<string, true> = {};
    if (opts?.select !== false) {
      for (const el of restored) {
        if (!el.locked) selectedElementIds[el.id] = true;
      }
    }
    inst.updateScene({
      elements: next,
      ...(Object.keys(selectedElementIds).length > 0 ? { appState: { selectedElementIds } } : {}),
    });
  }, []);

  // Upload & insert single image blob (LaTeX formula or Code card)
  const handleInsertImageBlob = useCallback(
    async (
      blob: Blob,
      width: number,
      height: number,
      filename: string,
      customData?: Record<string, any>,
    ) => {
      const inst = apiRef.current;
      if (!inst || !boardId) return;
      const fileId = `f_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 9)}`;
      uploadingFileIdsRef.current.add(fileId);
      try {
        const [meta, dataURL] = await Promise.all([
          uploadWhiteboardImage(boardId, blob, fileId, filename),
          blobToDataUrl(blob),
        ]);
        uploadedFileIdsRef.current.add(meta.id);
        hydratedFileIdsRef.current.add(meta.id);
        knownFilesMetaRef.current[meta.id] = meta;
        inst.addFiles([
          {
            id: meta.id as any,
            mimeType: meta.mimeType as any,
            dataURL: dataURL as any,
            created: meta.created,
            lastRetrieved: Date.now(),
          },
        ]);
        const center = getViewportCenter(inst.getAppState());
        const imgEl = makeImageElement({
          fileId: meta.id,
          x: Math.round(center.x - width / 2),
          y: Math.round(center.y - height / 2),
          width,
          height,
          customData,
        });
        appendElements([imgEl], { autoStack: true, select: true });
      } finally {
        uploadingFileIdsRef.current.delete(fileId);
      }
    },
    [appendElements, boardId],
  );

  // Insert PDF pages
  const handleInsertPdfPages = useCallback(
    async (
      pages: Array<{ page: number; blob: Blob; width: number; height: number }>,
      opts: { layout: "vertical" | "horizontal"; locked: boolean; withFrames: boolean; labelPrefix: string },
    ) => {
      const inst = apiRef.current;
      if (!inst || !boardId || pages.length === 0) return;
      const center = getViewportCenter(inst.getAppState());
      const gap = 36;
      const startX = Math.round(center.x - pages[0].width / 2);
      const startY = Math.round(center.y - Math.min(pages[0].height / 2, 320));
      let cursorX = startX;
      let cursorY = startY;
      const createdElements: any[] = [];
      const binaryFiles: any[] = [];

      for (const p of pages) {
        const fileId = `pdf_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
        uploadingFileIdsRef.current.add(fileId);
        try {
          const [meta, dataURL] = await Promise.all([
            uploadWhiteboardImage(boardId, p.blob, fileId, `page-${p.page}.png`),
            blobToDataUrl(p.blob),
          ]);
          uploadedFileIdsRef.current.add(meta.id);
          hydratedFileIdsRef.current.add(meta.id);
          knownFilesMetaRef.current[meta.id] = meta;
          binaryFiles.push({
            id: meta.id as any,
            mimeType: meta.mimeType as any,
            dataURL: dataURL as any,
            created: meta.created,
            lastRetrieved: Date.now(),
          });
          if (opts.withFrames) {
            const pad = 28;
            const frameEls = buildSlideFrame(`${opts.labelPrefix.slice(0, 28)} · Tr.${p.page}`, {
              x: cursorX - pad,
              y: cursorY - pad,
              width: p.width + pad * 2,
              height: p.height + pad * 2,
            });
            createdElements.push(...frameEls);
            const frameId = frameEls[0]?.id ?? null;
            const imgEl = makeImageElement({ fileId: meta.id, x: cursorX, y: cursorY, width: p.width, height: p.height, locked: opts.locked });
            imgEl.frameId = frameId;
            createdElements.push(imgEl);
          } else {
            createdElements.push(
              makeImageElement({ fileId: meta.id, x: cursorX, y: cursorY, width: p.width, height: p.height, locked: opts.locked }),
            );
          }
          if (opts.layout === "horizontal") cursorX += p.width + gap + (opts.withFrames ? 56 : 0);
          else cursorY += p.height + gap + (opts.withFrames ? 56 : 0);
        } finally {
          uploadingFileIdsRef.current.delete(fileId);
        }
      }
      if (binaryFiles.length > 0) inst.addFiles(binaryFiles);
      if (createdElements.length > 0) {
        appendElements(createdElements, { select: false });
        toast.success({ title: `Đã chèn ${pages.length} trang PDF`, message: opts.locked ? "Ảnh nền đã được khóa để vẽ đè." : undefined });
      }
    },
    [appendElements, boardId, toast],
  );

  // Stamp code card onto board
  const handleStampCodeCard = useCallback(
    async (opts: { code: string; language: "cpp" | "python"; title: string; output?: string; theme?: "dark" | "light" }) => {
      const { blob, width, height } = await renderCodeCardToPng(opts);
      await handleInsertImageBlob(blob, width, height, `${opts.title || "code"}.png`, {
        codeclassCode: { code: opts.code, language: opts.language, title: opts.title },
      });
      toast.success({ title: "Đã dán thẻ code lên bảng", duration: 2000 });
    },
    [handleInsertImageBlob, toast],
  );

  // Live code panel sync
  const handleCodePanelChange = useCallback(
    (patch: Partial<WhiteboardCodePanel>, immediate = false) => {
      setCodePanel((prev) => {
        const base = prev ?? createDefaultCodePanel(true);
        return { ...base, ...patch };
      });
      pendingCodePatchRef.current = { ...pendingCodePatchRef.current, ...patch };
      const emit = () => {
        codeSyncTimerRef.current = null;
        const payloadPatch = pendingCodePatchRef.current;
        pendingCodePatchRef.current = {};
        socketSend("wb_code_panel", {
          boardId,
          panel: payloadPatch,
          senderClientId: clientTabIdRef.current,
        });
      };
      if (immediate) {
        if (codeSyncTimerRef.current) clearTimeout(codeSyncTimerRef.current);
        emit();
      } else if (!codeSyncTimerRef.current) {
        codeSyncTimerRef.current = setTimeout(emit, 180);
      }
    },
    [boardId],
  );

  const handleToggleCodePanel = () => {
    if (canManage) {
      if (!codePanel) {
        const initial = createDefaultCodePanel(true);
        setHistoryDrawerOpen(false);
        setCodePanel(initial);
        socketSend("wb_code_panel", { boardId, panel: initial, senderClientId: clientTabIdRef.current });
      } else {
        const nextOpen = !codePanel.open;
        if (nextOpen) setHistoryDrawerOpen(false);
        handleCodePanelChange({ open: nextOpen }, true);
      }
    } else if (codePanel?.open) {
      setStudentCodeDrawerOpen((v) => {
        if (!v) setHistoryDrawerOpen(false);
        return !v;
      });
    }
  };

  // Drag-resize left edge of Code live drawer
  const handleCodeDrawerResizeStart = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const startX = e.clientX;
    const startW = codeDrawerWidth;
    const onMove = (ev: PointerEvent) => {
      const maxW = Math.min(1200, Math.round(window.innerWidth * 0.85));
      const next = Math.max(320, Math.min(maxW, Math.round(startW + (startX - ev.clientX))));
      setCodeDrawerWidth(next);
    };
    const onUp = (ev: PointerEvent) => {
      const maxW = Math.min(1200, Math.round(window.innerWidth * 0.85));
      const next = Math.max(320, Math.min(maxW, Math.round(startW + (startX - ev.clientX))));
      try { localStorage.setItem("codeclass.wb.codeWidth", String(next)); } catch { /* ignore */ }
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  }, [codeDrawerWidth]);

  // Add / duplicate / delete Slide (Frame)
  const handleAddSlide = useCallback(() => {
    const inst = apiRef.current;
    if (!inst) return;
    const existingFrames = inst.getSceneElements().filter((el) => !el.isDeleted && el.type === "frame");
    let x = 0;
    let y = 0;
    if (existingFrames.length > 0) {
      const rightmost = existingFrames.reduce((a, b) => (b.x + b.width > a.x + a.width ? b : a));
      x = Math.round(rightmost.x + rightmost.width + 100);
      y = Math.round(rightmost.y);
    } else {
      const c = getViewportCenter(inst.getAppState());
      x = Math.round(c.x - 640);
      y = Math.round(c.y - 360);
    }
    const nextNum = existingFrames.length + 1;
    const created = buildSlideFrame(`Slide ${nextNum}`, { x, y, dark });
    appendElements(created, { select: false });
    const frameEl = created[0];
    if (frameEl) {
      setTimeout(() => {
        inst.scrollToContent(frameEl, { fitToViewport: true, animate: true, viewportZoomFactor: 0.92 });
        if (staffRef.current && !isPersonalRef.current) setTimeout(() => sendCurrentViewport(true, true), 260);
      }, 60);
    }
  }, [appendElements, dark, sendCurrentViewport]);

  const handleDuplicateSlide = useCallback((frameId: string) => {
    const inst = apiRef.current;
    if (!inst) return;
    const live = inst.getSceneElements().filter((el) => !el.isDeleted);
    const frame = live.find((el) => el.id === frameId && el.type === "frame");
    if (!frame) return;
    const existingFrames = live.filter((el) => el.type === "frame");
    const rightmost = existingFrames.reduce((a, b) => (b.x + b.width > a.x + a.width ? b : a));
    const dx = Math.round(rightmost.x + rightmost.width + 100 - frame.x);
    const dy = Math.round(rightmost.y - frame.y);
    const newFrameId = `frame_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
    const inside = live.filter((el) => el.id !== frame.id && el.frameId === frame.id);
    const now = Date.now();
    const cloned = [
      { ...frame, id: newFrameId, name: `${(frame as any).name || "Slide"} (sao)`, x: frame.x + dx, y: frame.y + dy, version: 1, versionNonce: Math.floor(Math.random() * 2e9), seed: Math.floor(Math.random() * 2e9), updated: now },
      ...inside.map((el) => ({
        ...el,
        id: `el_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 9)}`,
        frameId: newFrameId,
        x: el.x + dx,
        y: el.y + dy,
        boundElements: null,
        version: 1,
        versionNonce: Math.floor(Math.random() * 2e9),
        seed: Math.floor(Math.random() * 2e9),
        updated: now,
      })),
    ];
    appendElements(cloned, { select: false });
    setTimeout(() => {
      inst.scrollToContent(cloned[0] as any, { fitToViewport: true, animate: true, viewportZoomFactor: 0.92 });
    }, 60);
  }, [appendElements]);

  const handleDeleteSlide = useCallback((frameId: string) => {
    const inst = apiRef.current;
    if (!inst) return;
    const now = Date.now();
    const next = inst.getSceneElementsIncludingDeleted().map((el) => {
      if (el.id === frameId) return { ...el, isDeleted: true, version: (el.version ?? 0) + 1, versionNonce: Math.floor(Math.random() * 2e9), updated: now };
      if (el.frameId === frameId) return { ...el, frameId: null, version: (el.version ?? 0) + 1, versionNonce: Math.floor(Math.random() * 2e9), updated: now };
      return el;
    });
    inst.updateScene({ elements: next });
  }, []);

  // Slide (Frame) navigation
  const jumpToFrame = useCallback(
    (idx: number) => {
      const inst = apiRef.current;
      if (!inst || frames.length === 0) return;
      const clamped = Math.max(0, Math.min(frames.length - 1, idx));
      const target = inst.getSceneElements().find((el) => el.id === frames[clamped].id);
      if (!target) return;
      setActiveFrameIdx(clamped);
      inst.scrollToContent(target, { fitToViewport: true, animate: true, viewportZoomFactor: 0.92 });
      if (staffRef.current && !isPersonalRef.current) {
        setTimeout(() => sendCurrentViewport(true, true), 260);
      } else if (!lockFollowRef.current && !isPersonalRef.current) {
        setFollowTeacher(false);
      }
    },
    [frames, sendCurrentViewport],
  );

  // Staff metadata actions
  const handleRenameSubmit = async () => {
    setEditingTitle(false);
    const trimmed = titleDraft.trim();
    if (!trimmed || trimmed === title) {
      setTitleDraft(title);
      return;
    }
    try {
      await api.patch(`/whiteboards/${encodeURIComponent(boardId)}`, { title: trimmed });
      setTitle(trimmed);
      void qc.invalidateQueries({ queryKey: ["whiteboards-list"] });
    } catch {
      setTitleDraft(title);
      toast.error({ title: "Đổi tên thất bại" });
    }
  };

  const handleStatusChange = async (next: WhiteboardStatus) => {
    try {
      if (next === "published") await captureAndUploadThumbnail(true);
      await api.patch(`/whiteboards/${encodeURIComponent(boardId)}`, { status: next });
      setStatus(next);
      void qc.invalidateQueries({ queryKey: ["whiteboards-list"] });
      void qc.invalidateQueries({ queryKey: ["whiteboards-live-summary"] });
      void qc.invalidateQueries({ queryKey: ["wb-snapshots", boardId] });
      toast.success({
        title: next === "live" ? "Đã bật chế độ dạy trực tiếp" : next === "published" ? "Đã lưu mốc & mở cho học sinh xem lại" : "Đã chuyển sang bản nháp",
        duration: 2400,
      });
    } catch {
      toast.error({ title: "Không thể đổi trạng thái" });
    }
  };

  const handleToggleLockStaff = async () => {
    const next = !lockStaffElements;
    try {
      await api.patch(`/whiteboards/${encodeURIComponent(boardId)}`, { lockStaffElements: next });
      setLockStaffElements(next);
    } catch {
      toast.error({ title: "Cập nhật thất bại" });
    }
  };

  const handleQuickCheckpoint = async () => {
    try {
      await api.post(`/whiteboards/${encodeURIComponent(boardId)}/snapshots`, {});
      void qc.invalidateQueries({ queryKey: ["wb-snapshots", boardId] });
      void captureAndUploadThumbnail(true);
      toast.success({ title: "Đã lưu mốc lịch sử mới", duration: 2000 });
    } catch {
      toast.error({ title: "Lưu mốc thất bại" });
    }
  };

  const handleExportPdf = async () => {
    const inst = apiRef.current;
    if (!inst || exportingPdf) return;
    setExportingPdf(true);
    try {
      const pageCount = await exportWhiteboardToPdf({
        title,
        elements: inst.getSceneElements(),
        appState: inst.getAppState(),
        files: inst.getFiles(),
      });
      toast.success({ title: `Đã xuất PDF (${pageCount} trang)`, duration: 2500 });
    } catch (err: any) {
      toast.error({ title: "Xuất PDF thất bại", message: err?.message || "Thử lại sau." });
    } finally {
      setExportingPdf(false);
    }
  };

  const handleCopyInviteLink = async () => {
    const url = `${window.location.origin}/whiteboard/${boardId}`;
    const pin = accessMode === "pin" ? getRememberedBoardPin(boardId) : null;
    const text = pin ? `Link bảng dạy học: ${url}\nMã PIN: ${pin}` : url;
    try {
      await navigator.clipboard.writeText(text);
      toast.success({
        title: pin ? "Đã chép link bảng kèm mã PIN" : "Đã chép link mời vào bảng",
        message: accessMode === "pin" && !pin ? "Bảng đang khóa PIN — nhớ gửi kèm mã PIN cho học sinh." : undefined,
        duration: 2400,
      });
    } catch {
      toast.error({ title: "Không thể sao chép vào clipboard" });
    }
  };

  const handleSaveToLessonNotes = async (opts: {
    courseId: string;
    title: string;
    lessonDay: string;
    includeCode: boolean;
    publish: boolean;
  }) => {
    const inst = apiRef.current;
    if (!inst || !staff || savingNote) return;
    setSavingNote(true);
    try {
      const live = inst.getSceneElements().filter((e) => !e.isDeleted);
      const imageMarkdown: string[] = [];
      if (live.length > 0) {
        const pages = await renderBoardPagesToBlobs({
          title: opts.title,
          elements: live,
          appState: inst.getAppState(),
          files: inst.getFiles(),
          mimeType: "image/png",
          maxWidthOrHeight: 1500,
          maxPages: 16,
        });
        for (let i = 0; i < pages.length; i++) {
          const pg = pages[i];
          const form = new FormData();
          form.append("file", pg.blob, `whiteboard-page-${i + 1}.png`);
          const up = await api.post<{ fileUrl: string }>("/upload", form, { headers: { "Content-Type": "multipart/form-data" } });
          imageMarkdown.push(`### ${pg.label}\n\n![${pg.label}](${up.data.fileUrl})`);
        }
      }
      const parts = [
        `> Xuất từ bảng dạy học: [${title}](/whiteboard/${boardId})`,
        activeProblem ? `> Đề bài liên quan: [${activeProblem.title}](/problems/${activeProblem.id})` : "",
        ...imageMarkdown,
        opts.includeCode && codePanel?.code?.trim()
          ? `### Code mẫu (${codePanel.title || codePanel.language})\n\n\`\`\`${codePanel.language}\n${codePanel.code.trimEnd()}\n\`\`\``
          : "",
      ].filter(Boolean);
      const { data: note } = await api.post<{ id: string }>("/lesson-notes", {
        courseId: opts.courseId,
        title: opts.title.slice(0, 160),
        lessonDay: opts.lessonDay,
        markdown: parts.join("\n\n"),
        allStudents: opts.publish,
        publish: opts.publish,
      });
      setActiveDialog(null);
      toast.success({ title: opts.publish ? "Đã xuất bản vào Ghi chú buổi học" : "Đã tạo bản nháp trong Ghi chú buổi học" });
      navigate(`/lesson-notes?note=${encodeURIComponent(note.id)}&mode=edit`);
    } catch (err: any) {
      toast.error({ title: "Lưu sang ghi chú thất bại", message: err?.response?.data?.error || err?.message || "Thử lại sau." });
    } finally {
      setSavingNote(false);
    }
  };

  const handleToggleSpotlight = () => {
    const next = !spotlightActive;
    setSpotlightActive(next);
    if (!next) {
      setSpotlight(null);
      socketSendIfOpen("wb_spotlight", { boardId, active: false, senderClientId: clientTabIdRef.current });
    } else if (apiRef.current) {
      const c = getViewportCenter(apiRef.current.getAppState());
      setSpotlight({ active: true, x: c.x, y: c.y, radius: 190, presenterId: user?.id || "" });
      socketSendIfOpen("wb_spotlight", { boardId, active: true, x: c.x, y: c.y, radius: 190, senderClientId: clientTabIdRef.current });
    }
  };

  const handleDeleteByAuthor = async (targetUserId: string, name: string) => {
    const ok = await confirm({
      title: `Xóa toàn bộ nét vẽ của ${name}?`,
      message: "Các nét vẽ của giáo viên và học sinh khác vẫn được giữ nguyên.",
      confirmLabel: "Xóa nét",
      variant: "danger",
    });
    if (!ok) return;
    socketSend("wb_delete_by_author", { boardId, userId: targetUserId });
    setSelectedAuthor(null);
  };

  const handleToggleMute = () => {
    setMuted((prev) => {
      const next = !prev;
      try { localStorage.setItem("codeclass.wb.muted", String(next)); } catch { /* ignore */ }
      return next;
    });
  };

  const handleUnlockPin = async () => {
    if (!pinInput.trim() || pinBusy) return;
    setPinBusy(true);
    setPinError("");
    try {
      await api.post(`/whiteboards/${encodeURIComponent(boardId)}/unlock`, { pin: pinInput.trim() });
      await boardQ.refetch();
    } catch (err: any) {
      setPinError(err?.response?.data?.error || "Mã PIN không đúng.");
    } finally {
      setPinBusy(false);
    }
  };

  const handleExitTimeTravel = useCallback(async () => {
    setPreviewSnapshot(null);
    setReplayLabel(null);
    await resyncSceneFromServer(true);
  }, [resyncSceneFromServer]);

  const handleToggleAllowAll = async () => {
    const next = !allowAllDraw;
    try {
      await api.patch(`/whiteboards/${encodeURIComponent(boardId)}`, { allowAllDraw: next });
      setAllowAllDraw(next);
    } catch {
      toast.error({ title: "Cập nhật quyền vẽ thất bại" });
    }
  };

  const handleNotifyClass = async () => {
    if (notifying) return;
    setNotifying(true);
    try {
      const { data } = await api.post(`/whiteboards/${encodeURIComponent(boardId)}/notify`);
      toast.success({
        title: "Đã gửi thông báo vào bảng",
        message: `Đã thông báo tới ${data.notifiedCount ?? 0} học sinh.`,
      });
    } catch {
      toast.error({ title: "Gửi thông báo thất bại" });
    } finally {
      setNotifying(false);
    }
  };

  const handleDuplicate = async () => {
    try {
      const { data } = await api.post(`/whiteboards/${encodeURIComponent(boardId)}/duplicate`);
      toast.success({ title: "Đã tạo bản sao bảng" });
      navigate(`/whiteboard/${data.id}`);
    } catch {
      toast.error({ title: "Nhân bản bảng thất bại" });
    }
  };

  const handleClearCanvas = async () => {
    const ok = await confirm({
      title: "Xóa sạch toàn bộ bảng?",
      message: "Mọi nét vẽ và hình trên bảng này sẽ bị xóa (hệ thống tự lưu 1 mốc an toàn trong Lịch sử trước khi xóa).",
      confirmLabel: "Xóa sạch",
      variant: "danger",
    });
    if (!ok) return;
    socketSend("wb_clear", { boardId });
  };

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) await rootRef.current?.requestFullscreen();
      else await document.exitFullscreen();
    } catch {
      /* ignore */
    }
  };

  const showCodeDrawer = Boolean(codePanel?.open && (canManage || studentCodeDrawerOpen) && !historyDrawerOpen);
  const insertOrigin = excalidrawAPI ? getViewportCenter(excalidrawAPI.getAppState()) : { x: 0, y: 0 };

  if (boardQ.isPending || (!initialDataReady && !boardQ.isError)) {
    return (
      <div className="flex h-full items-center justify-center gap-2 bg-background text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin text-primary" /> Đang mở bảng dạy học...
      </div>
    );
  }

  if (boardQ.isError || !boardQ.data) {
    const errStatus = (boardQ.error as any)?.response?.status;
    const errData = (boardQ.error as any)?.response?.data;
    if (errStatus === 423 || errData?.requiresPin) {
      return (
        <div className="flex h-full items-center justify-center bg-background p-6">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleUnlockPin();
            }}
            className="w-full max-w-sm space-y-4 rounded-2xl border border-border bg-card p-6 shadow-sm"
          >
            <div className="flex items-center gap-3">
              <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
                <KeyRound className="size-5" />
              </div>
              <div className="min-w-0">
                <h1 className="truncate text-sm font-semibold text-foreground">{errData?.title || "Bảng được bảo vệ bằng PIN"}</h1>
                <p className="text-xs text-muted-foreground">
                  {errData?.ownerName ? `${errData.ownerName} · ` : ""}Nhập mã PIN do giáo viên cung cấp để vào bảng.
                </p>
              </div>
            </div>
            <div className="space-y-1.5">
              <Input
                type="password"
                value={pinInput}
                onChange={(e) => {
                  setPinInput(e.target.value);
                  setPinError("");
                }}
                placeholder="Nhập mã PIN..."
                autoFocus
                className="h-9 text-sm"
              />
              {pinError && <p className="text-xs text-rose-600 dark:text-rose-400">{pinError}</p>}
            </div>
            <div className="flex items-center justify-end gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => navigate("/whiteboard")}>
                Quay lại
              </Button>
              <Button type="submit" size="sm" disabled={pinBusy || !pinInput.trim()}>
                {pinBusy && <Loader2 className="mr-1.5 size-3.5 animate-spin" />}
                Mở khóa
              </Button>
            </div>
          </form>
        </div>
      );
    }
    return (
      <div className="flex h-full items-center justify-center p-6">
        <ErrorState
          title="Không mở được bảng dạy học"
          message={errData?.error || "Bảng không tồn tại hoặc chưa được mở cho bạn."}
          onRetry={() => navigate("/whiteboard")}
          retryLabel="Quay lại danh sách"
        />
      </div>
    );
  }

  return (
    <div ref={rootRef} className="relative flex h-full w-full flex-col overflow-hidden bg-background text-foreground">
      {/* ── Slim Classroom Topbar (44px) ── */}
      <header className="relative z-30 flex min-h-11 shrink-0 flex-wrap items-center justify-between gap-x-2 gap-y-1 border-b border-border bg-card/95 px-2.5 py-1 backdrop-blur-sm sm:h-11 sm:flex-nowrap sm:py-0">
        {/* Left: Breadcrumb + Title + Status + Pinned Problem */}
        <div className="flex w-full min-w-0 basis-full items-center gap-1.5 overflow-hidden sm:w-auto sm:basis-0 sm:flex-1">
          <Link
            to="/whiteboard"
            className="inline-flex h-7 shrink-0 items-center gap-1 rounded-md px-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            title="Về danh sách bảng"
          >
            <ChevronLeft className="size-3.5" />
            <span className="hidden sm:inline">Bảng dạy</span>
          </Link>
          <span className="hidden text-muted-foreground/40 sm:inline">/</span>

          {canManage && editingTitle ? (
            <input
              value={titleDraft}
              onChange={(e) => setTitleDraft(e.target.value)}
              onBlur={() => void handleRenameSubmit()}
              onKeyDown={(e) => {
                if (e.key === "Enter") void handleRenameSubmit();
                if (e.key === "Escape") { setTitleDraft(title); setEditingTitle(false); }
              }}
              autoFocus
              className="h-7 min-w-0 flex-1 rounded-md border border-primary bg-background px-2 text-xs font-semibold outline-none sm:w-64 sm:flex-none"
            />
          ) : (
            <button
              type="button"
              onClick={() => canManage && setEditingTitle(true)}
              title={canManage ? "Bấm để đổi tên bảng" : title}
              className={cn(
                "max-w-[160px] truncate rounded px-1 py-0.5 text-xs font-semibold text-foreground sm:max-w-[260px]",
                canManage && "hover:bg-muted",
              )}
            >
              {title}
            </button>
          )}

          {/* Status / personal pill */}
          {isPersonal ? (
            <span
              className="inline-flex shrink-0 items-center gap-1 rounded-full bg-violet-500/15 px-2 py-0.5 text-[10px] font-semibold text-violet-700 dark:text-violet-300"
              title="Bảng nháp riêng tư — chỉ mình bạn xem và chỉnh sửa"
            >
              <User className="size-2.5" /> Nháp riêng
            </span>
          ) : (
            <span
              className={cn(
                "inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold",
                status === "live"
                  ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400"
                  : status === "published"
                    ? "bg-sky-500/15 text-sky-700 dark:text-sky-300"
                    : "bg-muted text-muted-foreground",
              )}
            >
              {status === "live" && <span className="size-1.5 animate-pulse rounded-full bg-emerald-500" />}
              {status === "live" ? "LIVE" : status === "published" ? "Xem lại" : status === "draft" ? "Nháp" : "Lưu trữ"}
            </span>
          )}

          {/* Student draw-permission badge inline in topbar (never overlaps Excalidraw toolbar) */}
          {!staff && !isPersonal && canDraw && (
            <span
              className="hidden shrink-0 items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300 md:inline-flex"
              title="Giáo viên đã bật quyền vẽ cho bạn trên bảng này"
            >
              <PenTool className="size-2.5" /> Được vẽ
            </span>
          )}

          {/* Connection / Save indicator */}
          <span
            className="hidden items-center gap-1 text-[11px] text-muted-foreground xl:inline-flex"
            title={connected ? "Đã kết nối realtime" : "Đang kết nối lại..."}
          >
            <span className={cn("size-1.5 rounded-full", connected ? "bg-emerald-500" : "bg-amber-500 animate-pulse")} />
            {canDraw ? (saveState === "saving" ? "Đang lưu..." : saveState === "dirty" ? "Chưa lưu" : "Đã lưu") : "Đã đồng bộ"}
          </span>

          {/* Pinned problem chip */}
          {activeProblem && (
            <div className="ml-1 hidden items-center overflow-hidden rounded-full border border-primary/25 bg-primary/10 text-[11px] font-medium text-primary lg:inline-flex">
              <button
                type="button"
                onClick={() => setProblemDrawerOpen((v) => !v)}
                className="flex max-w-[190px] items-center gap-1 px-2 py-0.5 transition-colors hover:bg-primary/15"
                title={`Xem đề: ${activeProblem.title}`}
              >
                <Pin className="size-3 shrink-0" />
                <span className="truncate">{activeProblem.title}</span>
              </button>
              {canManage && (
                <button
                  type="button"
                  onClick={() => socketSend("wb_pin_problem", { boardId, problem: null })}
                  className="px-1.5 py-0.5 hover:bg-primary/20"
                  title="Bỏ ghim đề"
                >
                  <X className="size-3" />
                </button>
              )}
            </div>
          )}
        </div>

        {/* Center: Live Timer pill (when active) */}
        {timer && (
          <div
            className={cn(
              "hidden shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold tabular-nums md:inline-flex",
              timerDisplaySec === 0
                ? "animate-pulse border-rose-500/40 bg-rose-500/15 text-rose-600 dark:text-rose-400"
                : "border-amber-500/35 bg-amber-500/10 text-amber-800 dark:text-amber-300",
            )}
          >
            <Clock className="size-3.5" />
            <span>{formatTimer(timerDisplaySec)}</span>
            {timer.label && <span className="max-w-[120px] truncate font-normal opacity-85">{timer.label}</span>}
            {staff && (
              <span className="ml-0.5 flex items-center gap-0.5">
                {timer.running ? (
                  <button type="button" onClick={() => socketSend("wb_timer", { boardId, action: "pause" })} className="rounded p-0.5 hover:bg-black/10" title="Tạm dừng">
                    <Pause className="size-3" />
                  </button>
                ) : (
                  <button type="button" onClick={() => socketSend("wb_timer", { boardId, action: "resume" })} className="rounded p-0.5 hover:bg-black/10" title="Tiếp tục">
                    <Play className="size-3" />
                  </button>
                )}
                <button type="button" onClick={() => socketSend("wb_timer", { boardId, action: "clear" })} className="rounded p-0.5 hover:bg-black/10" title="Tắt đồng hồ">
                  <X className="size-3" />
                </button>
              </span>
            )}
          </div>
        )}

        {/* Right: Controls */}
        <div className="flex w-full flex-wrap items-center justify-end gap-1 sm:w-auto sm:shrink-0 sm:flex-nowrap">
          {/* Staff Insert Menu */}
          {canDraw && (
            <div className="relative" data-wb-menu-root>
              <Button
                type="button"
                size="sm"
                className="h-7 gap-1 px-2.5 text-xs"
                onClick={() => setOpenMenu((m) => (m === "insert" ? null : "insert"))}
              >
                <Plus className="size-3.5" />
                <span>Chèn</span>
              </Button>
              {openMenu === "insert" && (
                <div className="dropdown-in fixed inset-x-3 top-full z-50 mt-1.5 w-auto rounded-xl border border-border bg-popover p-1 text-xs text-popover-foreground shadow-lg sm:absolute sm:inset-x-auto sm:right-0 sm:w-60">
                  <MenuItem icon={Sigma} label="Công thức LaTeX" desc="KaTeX sắc nét (∑, dp, O(n))" onClick={() => { setOpenMenu(null); setActiveDialog("latex"); }} />
                  <MenuItem icon={GitBranch} label="Cấu trúc dữ liệu / Oxy" desc="Mảng, Stack/Queue, DP, Cây, Đồ thị, Oxy" onClick={() => { setOpenMenu(null); setActiveDialog("ds"); }} />
                  <MenuItem icon={Workflow} label="Sơ đồ Mermaid" desc="Flowchart, cây đệ quy sửa được" onClick={() => { setOpenMenu(null); setActiveDialog("mermaid"); }} />
                  <MenuItem icon={FileText} label="Trang PDF đề bài" desc="Từ máy hoặc kho Tài nguyên" onClick={() => { setOpenMenu(null); setActiveDialog("pdf"); }} />
                  <MenuItem icon={Code2} label="Thẻ Code tô màu" desc="C++/Python + output chạy thử" onClick={() => { setOpenMenu(null); setActiveDialog("codecard"); }} />
                  {canManage && (
                    <MenuItem icon={Pin} label="Ghim đề từ Thư viện" desc="Mở đề trực tiếp trong phòng" onClick={() => { setOpenMenu(null); setActiveDialog("problem"); }} />
                  )}
                </div>
              )}
            </div>
          )}

          {/* Live Code Split-Screen Toggle */}
          {(canManage || codePanel?.open) && (
            <Button
              type="button"
              variant={showCodeDrawer ? "secondary" : "outline"}
              size="sm"
              className={cn("h-7 gap-1 px-2 text-xs", showCodeDrawer && "border-primary/30 bg-primary/10 text-primary")}
              onClick={handleToggleCodePanel}
              title="Mở/đóng khung chạy code C++/Python đồng bộ"
            >
              <Code2 className="size-3.5" />
              <span className="hidden md:inline">Code live</span>
            </Button>
          )}

          {/* History & Replay Drawer Toggle */}
          <Button
            type="button"
            variant={historyDrawerOpen ? "secondary" : "ghost"}
            size="icon-sm"
            className={cn("size-7", (historyDrawerOpen || isTimeTravel) && "bg-primary/15 text-primary")}
            onClick={() => {
              if (historyDrawerOpen) {
                if (previewSnapshot || replayLabel) void handleExitTimeTravel();
                setHistoryDrawerOpen(false);
              } else {
                setOpenMenu(null);
                setHistoryDrawerOpen(true);
              }
            }}
            title="Lịch sử phiên bản & tua lại nét vẽ"
          >
            <History className="size-3.5" />
          </Button>

          {/* Staff: Summon & Lock Follow */}
          {staff && !isPersonal && (
            <>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="hidden h-7 gap-1 px-2 text-xs sm:inline-flex"
                onClick={() => {
                  sendCurrentViewport(true, true);
                  toast.info({ title: "Đã kéo cả lớp về góc nhìn của bạn", duration: 1800 });
                }}
                title="Đưa góc nhìn toàn bộ học sinh về đúng vị trí hiện tại"
              >
                <Compass className="size-3.5" />
                <span className="hidden xl:inline">Gọi lớp về đây</span>
              </Button>
              <Button
                type="button"
                variant={lockFollow ? "secondary" : "ghost"}
                size="icon-sm"
                className={cn("hidden size-7 sm:inline-flex", lockFollow && "bg-primary/15 text-primary")}
                onClick={() => {
                  const next = !lockFollow;
                  socketSend("wb_lock_follow", { boardId, locked: next, senderClientId: clientTabIdRef.current });
                  if (next) sendCurrentViewport(true, true);
                }}
                title={lockFollow ? "Đang khóa góc nhìn học sinh theo giáo viên (bấm để mở)" : "Khóa góc nhìn học sinh luôn theo giáo viên"}
              >
                {lockFollow ? <Lock className="size-3.5" /> : <Unlock className="size-3.5" />}
              </Button>
            </>
          )}

          {/* Student: Follow toggle, Raise hand, Reactions */}
          {!staff && !isPersonal && (
            <>
              <Button
                type="button"
                variant={followTeacher ? "secondary" : "outline"}
                size="sm"
                disabled={lockFollow}
                className={cn(
                  "h-7 gap-1 px-2 text-xs",
                  followTeacher
                    ? "border-emerald-500/30 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                    : "border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300",
                )}
                onClick={() => {
                  const next = !followTeacher;
                  setFollowTeacher(next);
                  if (next && latestPresenterViewportRef.current) {
                    applyFollowViewport(latestPresenterViewportRef.current);
                  }
                }}
                title={lockFollow ? "Giáo viên đang khóa góc nhìn" : followTeacher ? "Đang tự động theo dõi góc nhìn giáo viên" : "Bấm để quay lại góc nhìn giáo viên"}
              >
                {lockFollow ? <Lock className="size-3" /> : <Compass className="size-3.5" />}
                <span className="hidden sm:inline">{followTeacher ? "Đang theo dõi GV" : "Theo dõi lại GV"}</span>
              </Button>

              <div className="relative" data-wb-menu-root>
                <Button
                  type="button"
                  variant={handRaised ? "secondary" : "ghost"}
                  size="icon-sm"
                  className={cn("size-7", handRaised && "bg-amber-500/20 text-amber-700 dark:text-amber-300")}
                  onClick={() => {
                    if (handRaised) {
                      socketSend("wb_hand", { boardId, raised: false });
                      setOpenMenu(null);
                    } else {
                      setOpenMenu((m) => (m === "hand" ? null : "hand"));
                    }
                  }}
                  title={handRaised ? "Hạ tay" : "Giơ tay hỏi bài / xin lên bảng"}
                >
                  <Hand className="size-3.5" />
                </Button>
                {openMenu === "hand" && !handRaised && (
                  <div className="dropdown-in fixed inset-x-3 top-full z-50 mt-1.5 w-auto rounded-xl border border-border bg-popover p-1 text-xs text-popover-foreground shadow-lg sm:absolute sm:inset-x-auto sm:right-0 sm:w-52">
                    <MenuItem
                      icon={Hand}
                      label="Hỏi bài / thắc mắc"
                      desc="Báo giáo viên bạn có câu hỏi"
                      onClick={() => {
                        socketSend("wb_hand", { boardId, raised: true, reason: "question" as HandRaiseReason });
                        setOpenMenu(null);
                      }}
                    />
                    <MenuItem
                      icon={PenTool}
                      label="Xin lên bảng vẽ"
                      desc="Đề nghị giáo viên cấp quyền vẽ"
                      onClick={() => {
                        socketSend("wb_hand", { boardId, raised: true, reason: "draw" as HandRaiseReason });
                        setOpenMenu(null);
                      }}
                    />
                  </div>
                )}
              </div>

              <div className="relative" data-wb-menu-root>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  className="size-7"
                  onClick={() => setOpenMenu((m) => (m === "reactions" ? null : "reactions"))}
                  title="Thả cảm xúc nhanh"
                >
                  <Smile className="size-3.5" />
                </Button>
                {openMenu === "reactions" && (
                  <div className="dropdown-in fixed inset-x-3 top-full z-50 mx-auto mt-1.5 flex w-fit max-w-[calc(100vw-1.5rem)] items-center justify-center gap-1 rounded-full border border-border bg-popover px-2 py-1 shadow-lg sm:absolute sm:inset-x-auto sm:right-0 sm:mx-0">
                    {REACTIONS.map((emoji) => (
                      <button
                        key={emoji}
                        type="button"
                        onClick={() => {
                          socketSendIfOpen("wb_reaction", { boardId, emoji });
                          setOpenMenu(null);
                        }}
                        className="grid size-8 place-items-center rounded-full text-lg transition-transform hover:scale-125 hover:bg-muted"
                      >
                        {emoji}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}

          {/* Participants Popover */}
          {!isPersonal && (
          <div className="relative" data-wb-menu-root>
            <Button
              type="button"
              variant={openMenu === "people" ? "secondary" : "outline"}
              size="sm"
              className="relative h-7 gap-1 px-2 text-xs tabular-nums"
              onClick={() => setOpenMenu((m) => (m === "people" ? null : "people"))}
              title="Người đang trong phòng"
            >
              <Users className="size-3.5" />
              <span>{participants.length}</span>
              {staff && raisedHandCount > 0 && (
                <span className="ml-0.5 inline-flex items-center gap-0.5 rounded-full bg-amber-500 px-1.5 text-[10px] font-bold text-white">
                  <Hand className="size-2.5" /> {raisedHandCount}
                </span>
              )}
            </Button>

            {openMenu === "people" && (
              <div className="dropdown-in fixed inset-x-3 top-full z-50 mt-1.5 w-auto overflow-hidden rounded-xl border border-border bg-popover text-popover-foreground shadow-lg sm:absolute sm:inset-x-auto sm:right-0 sm:w-80">
                <div className="flex items-center justify-between gap-2 border-b border-border px-3 py-2">
                  <span className="text-xs font-semibold">Đang xem bảng ({participants.length})</span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleCopyInviteLink()}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground hover:text-primary"
                      title="Sao chép link mời vào bảng"
                    >
                      <Link2 className="size-3" /> Chép link
                    </button>
                    {staff && raisedHandCount > 0 && (
                      <button
                        type="button"
                        onClick={() => socketSend("wb_lower_all_hands", { boardId })}
                        className="text-[11px] font-medium text-primary hover:underline"
                      >
                        Hạ tất cả tay
                      </button>
                    )}
                  </div>
                </div>

                {staff && (
                  <div className="divide-y divide-border border-b border-border bg-muted/35">
                    <label className="flex cursor-pointer items-center justify-between gap-2 px-3 py-2 text-xs">
                      <div>
                        <p className="font-medium">Cho cả lớp cùng vẽ</p>
                        <p className="text-[10px] text-muted-foreground">Mọi học sinh trong phòng đều có thể chỉnh sửa</p>
                      </div>
                      <input type="checkbox" checked={allowAllDraw} onChange={() => void handleToggleAllowAll()} className="size-4 accent-primary" />
                    </label>
                    <label className="flex cursor-pointer items-center justify-between gap-2 px-3 py-2 text-xs">
                      <div>
                        <p className="font-medium">Khóa nét vẽ của giáo viên</p>
                        <p className="text-[10px] text-muted-foreground">Chặn học sinh xóa hoặc sửa nhầm bài giảng</p>
                      </div>
                      <input type="checkbox" checked={lockStaffElements} onChange={() => void handleToggleLockStaff()} className="size-4 accent-primary" />
                    </label>
                  </div>
                )}

                <div className="wb-scroll max-h-72 overflow-y-auto p-1.5">
                  {participants.length === 0 ? (
                    <p className="py-5 text-center text-xs text-muted-foreground">Chưa có người tham gia</p>
                  ) : (
                    participants.map((p) => (
                      <div key={p.userId} className="flex items-center justify-between gap-2 rounded-lg px-2 py-1.5 hover:bg-muted/50">
                        <div className="flex min-w-0 items-center gap-2">
                          <span
                            className="relative inline-flex size-6 shrink-0 items-center justify-center overflow-hidden rounded-full text-[10px] font-bold text-white"
                            style={{ backgroundColor: getAvatarBgColor(p.fullName) }}
                          >
                            <img
                              src={p.avatarUrl || getAnimalAvatarUrl(p.fullName)}
                              alt=""
                              className="absolute inset-0 size-full object-cover"
                              onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = "none"; }}
                            />
                            <span>{p.fullName.charAt(0).toUpperCase()}</span>
                          </span>
                          <div className="min-w-0">
                            <p className="truncate text-xs font-medium">
                              {p.fullName}
                              {p.userId === user?.id && <span className="ml-1 text-[10px] text-muted-foreground">(bạn)</span>}
                            </p>
                            <p className="text-[10px] text-muted-foreground">
                              {p.isStaff ? (presenterId === p.userId ? "Giáo viên · Đang dẫn" : "Giáo viên") : p.canDraw ? "Được phép vẽ" : "Chỉ xem"}
                            </p>
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-1">
                          {p.handRaised && (
                            <span
                              className="inline-flex items-center gap-0.5 rounded-full bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-medium text-amber-700 dark:text-amber-300"
                              title={p.handReason === "draw" ? "Xin lên bảng vẽ" : "Đang giơ tay hỏi bài"}
                            >
                              <Hand className="size-3" />
                              {p.handReason === "draw" ? "Xin vẽ" : "Hỏi"}
                            </span>
                          )}
                          {staff && !p.isStaff && (
                            <>
                              <Button
                                type="button"
                                variant={editors.includes(p.userId) ? "secondary" : "outline"}
                                size="sm"
                                className={cn(
                                  "h-6 gap-1 px-2 text-[10px]",
                                  editors.includes(p.userId) && "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
                                )}
                                onClick={() =>
                                  socketSend("wb_toggle_editor", {
                                    boardId,
                                    userId: p.userId,
                                    allow: !editors.includes(p.userId),
                                  })
                                }
                              >
                                <PenTool className="size-2.5" />
                                {editors.includes(p.userId) ? "Thu hồi" : "Gọi lên bảng"}
                              </Button>
                              <button
                                type="button"
                                onClick={() => {
                                  setOpenMenu(null);
                                  void handleDeleteByAuthor(p.userId, p.fullName);
                                }}
                                className="rounded p-1 text-muted-foreground hover:bg-rose-500/15 hover:text-rose-600"
                                title={`Xóa toàn bộ nét vẽ của ${p.fullName}`}
                              >
                                <Trash2 className="size-3" />
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>
          )}

          {/* More Menu (available to all users; teaching/management items gated by role) */}
          <div className="relative" data-wb-menu-root>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="size-7"
              onClick={() => setOpenMenu((m) => (m === "more" ? null : "more"))}
              title="Tiện ích, xuất file & cài đặt bảng"
            >
              <MoreHorizontal className="size-4" />
            </Button>
            {openMenu === "more" && (
              <div className="dropdown-in wb-scroll absolute right-0 top-full z-50 mt-1.5 max-h-[80vh] w-64 overflow-y-auto rounded-xl border border-border bg-popover p-1 text-xs text-popover-foreground shadow-lg">
                {staff && !isPersonal && (
                  <>
                    <MenuItem icon={BarChart3} label="Tạo bình chọn nhanh" desc="Kiểm tra nhanh mức độ hiểu bài" onClick={() => { setOpenMenu(null); setActiveDialog("poll"); }} />
                    <MenuItem icon={Clock} label="Đồng hồ đếm ngược" desc="Hẹn giờ làm bài cho cả lớp" onClick={() => { setOpenMenu(null); setActiveDialog("timer"); }} />
                    <MenuItem
                      icon={curtain ? Eye : EyeOff}
                      label={curtain ? "Mở màn che bảng" : "Tạm che bảng với HS"}
                      desc="Giáo viên vẫn xem/viết được đáp án"
                      onClick={() => { setOpenMenu(null); socketSend("wb_curtain", { boardId, active: !curtain }); }}
                    />
                    <div className="my-1 h-px bg-border" />
                  </>
                )}

                <MenuItem
                  icon={FileDown}
                  label={exportingPdf ? "Đang xuất PDF..." : "Xuất PDF bài giảng"}
                  desc="1 Slide/trang hoặc tự cắt nhiều trang A4"
                  onClick={() => { setOpenMenu(null); void handleExportPdf(); }}
                />
                {staff && (
                  <MenuItem
                    icon={NotebookPen}
                    label="Lưu sang Ghi chú buổi học"
                    desc="Chọn khóa học & xuất ảnh rõ nét từng trang"
                    onClick={() => { setOpenMenu(null); setActiveDialog("savenote"); }}
                  />
                )}
                <MenuItem
                  icon={muted ? VolumeX : Volume2}
                  label={muted ? "Bật âm báo chuông" : "Tắt âm báo chuông"}
                  desc="Tiếng chuông khi giơ tay hoặc hết giờ"
                  onClick={() => { handleToggleMute(); setOpenMenu(null); }}
                />

                {canManage && (
                  <>
                    <div className="my-1 h-px bg-border" />
                    <MenuItem icon={BookmarkPlus} label="Lưu mốc lịch sử" desc="Tạo điểm khôi phục đặt tên ngay" onClick={() => { setOpenMenu(null); void handleQuickCheckpoint(); }} />
                    <MenuItem icon={Save} label="Lưu ngay (Ctrl+S)" onClick={() => { setOpenMenu(null); void handleManualSave(); }} />
                    <MenuItem icon={Copy} label="Nhân bản bảng này" onClick={() => { setOpenMenu(null); void handleDuplicate(); }} />
                  </>
                )}

                {staff && !isPersonal && (
                  <>
                    <div className="my-1 h-px bg-border" />
                    <MenuItem
                      icon={Link2}
                      label="Chép link mời lớp"
                      desc={accessMode === "pin" ? "Tự kèm mã PIN nếu vừa đặt trong phiên" : "Sao chép đường dẫn mở bảng nhanh"}
                      onClick={() => { setOpenMenu(null); void handleCopyInviteLink(); }}
                    />
                    <MenuItem
                      icon={BellRing}
                      label={notifying ? "Đang gửi thông báo..." : "Gửi thông báo gọi lớp"}
                      desc="Báo chuông cho học sinh vào bảng"
                      onClick={() => { setOpenMenu(null); void handleNotifyClass(); }}
                    />
                    <MenuItem
                      icon={Settings}
                      label="Cài đặt truy cập & PIN"
                      desc={accessMode === "pin" ? "Đang khóa bằng mã PIN" : accessMode === "course" ? "Chỉ học sinh trong khóa" : "Mọi học sinh đều xem được"}
                      onClick={() => { setOpenMenu(null); setActiveDialog("settings"); }}
                    />
                    {status !== "live" ? (
                      <MenuItem icon={Radio} label="Chuyển sang Đang dạy (LIVE)" onClick={() => { setOpenMenu(null); void handleStatusChange("live"); }} />
                    ) : (
                      <MenuItem icon={Check} label="Kết thúc & lưu để HS xem lại" desc="Tự lưu 1 mốc lịch sử kết thúc buổi" onClick={() => { setOpenMenu(null); void handleStatusChange("published"); }} />
                    )}
                  </>
                )}

                {canManage && (
                  <>
                    <div className="my-1 h-px bg-border" />
                    <MenuItem icon={Trash2} label="Xóa sạch toàn bộ bảng" desc="Tự lưu 1 mốc an toàn trước khi xóa" danger onClick={() => { setOpenMenu(null); void handleClearCanvas(); }} />
                  </>
                )}
              </div>
            )}
          </div>

          {/* Local Eye-Comfort Surface Picker (per-viewer only) */}
          <div className="relative" data-wb-menu-root>
            <Button
              type="button"
              variant={openMenu === "theme" ? "secondary" : "ghost"}
              size="icon-sm"
              className="size-7"
              onClick={() => setOpenMenu((m) => (m === "theme" ? null : "theme"))}
              title={`Chế độ mắt: ${BOARD_SURFACES.find((s) => s.id === effectiveSurface)?.label ?? "Sáng dịu"}`}
            >
              {effectiveSurface === "chalk" || effectiveSurface === "sage" ? (
                <Palette className="size-3.5" />
              ) : dark ? (
                <Moon className="size-3.5" />
              ) : (
                <Sun className="size-3.5" />
              )}
            </Button>
            {openMenu === "theme" && (
              <div className="dropdown-in absolute right-0 top-full z-50 mt-1.5 w-64 rounded-xl border border-border bg-popover p-1.5 text-xs text-popover-foreground shadow-lg">
                <div className="flex items-center justify-between px-2 py-1">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Chế độ mặt bảng
                  </span>
                  {surfacePref !== "auto" && (
                    <button
                      type="button"
                      onClick={() => handleSelectSurface("auto")}
                      className="text-[10px] font-medium text-primary hover:underline"
                    >
                      Theo web
                    </button>
                  )}
                </div>
                <div className="space-y-0.5">
                  {BOARD_SURFACES.map((opt) => {
                    const active = effectiveSurface === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          handleSelectSurface(opt.id);
                          setOpenMenu(null);
                        }}
                        className={cn(
                          "flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left transition-colors",
                          active ? "bg-primary/10 text-foreground" : "hover:bg-muted",
                        )}
                      >
                        <span
                          className="relative flex size-6 shrink-0 items-center justify-center rounded-md ring-1 ring-border"
                          style={{ backgroundColor: opt.bg }}
                        >
                          <span className="h-0.5 w-3 rounded-full" style={{ backgroundColor: opt.ink }} />
                          <span
                            className="absolute bottom-0.5 right-0.5 size-1.5 rounded-full"
                            style={{ backgroundColor: opt.accent }}
                          />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block font-medium leading-tight">{opt.label}</span>
                          <span className="block text-[10px] text-muted-foreground">{opt.desc}</span>
                        </span>
                        {active && <Check className="size-3.5 shrink-0 text-primary" />}
                      </button>
                    );
                  })}
                </div>
                {dark && (
                  <>
                    <div className="my-1.5 h-px bg-border" />
                    <label className="flex cursor-pointer items-center justify-between gap-2 rounded-lg px-2 py-1.5 select-none hover:bg-muted/60">
                      <span>
                        <span className="block font-medium leading-tight">Giảm chói ảnh / PDF</span>
                        <span className="block text-[10px] text-muted-foreground">Hạ nhẹ độ sáng trang đề trắng</span>
                      </span>
                      <input
                        type="checkbox"
                        checked={softMedia}
                        onChange={(e) => {
                          const v = e.target.checked;
                          setSoftMedia(v);
                          try { localStorage.setItem("codeclass.wb.softMedia", String(v)); } catch { /* ignore */ }
                        }}
                        className="size-3.5 accent-primary"
                      />
                    </label>
                  </>
                )}
                <p className="mt-1 border-t border-border px-2 pt-1.5 text-[10px] text-muted-foreground">
                  Chỉ đổi trên màn hình của bạn — không ảnh hưởng học sinh hay file PDF xuất ra.
                </p>
              </div>
            )}
          </div>
          <Button type="button" variant="ghost" size="icon-sm" className="size-7" onClick={() => void toggleFullscreen()} title={isFullscreen ? "Thoát toàn màn hình" : "Toàn màn hình"}>
            {isFullscreen ? <Minimize2 className="size-3.5" /> : <Maximize2 className="size-3.5" />}
          </Button>
        </div>
      </header>

      {/* Snapshot preview / Replay top banners */}
      {previewSnapshot && (
        <div className="z-20 flex h-8 shrink-0 items-center justify-center gap-2.5 border-b border-sky-500/30 bg-sky-500/15 px-3 text-xs font-medium text-sky-900 dark:text-sky-200">
          <Eye className="size-3.5 shrink-0" />
          <span className="truncate">Đang xem trước mốc: <strong>{previewSnapshot.label}</strong> (chỉ xem)</span>
          {canManage && (
            <button
              type="button"
              onClick={async () => {
                const ok = await confirm({
                  title: `Khôi phục mốc "${previewSnapshot.label}"?`,
                  message: "Hệ thống sẽ tự lưu 1 mốc an toàn cho trạng thái hiện tại trước khi khôi phục.",
                  confirmLabel: "Khôi phục",
                });
                if (!ok) return;
                try {
                  await api.post(`/whiteboards/${encodeURIComponent(boardId)}/snapshots/${encodeURIComponent(previewSnapshot.id)}/restore`);
                  void qc.invalidateQueries({ queryKey: ["wb-snapshots", boardId] });
                  await handleExitTimeTravel();
                  toast.success({ title: "Đã khôi phục mốc lịch sử" });
                } catch {
                  toast.error({ title: "Khôi phục thất bại" });
                }
              }}
              className="inline-flex shrink-0 items-center gap-1 rounded-md bg-sky-600 px-2 py-0.5 text-[11px] font-semibold text-white hover:bg-sky-700"
            >
              <RotateCcw className="size-3" /> Khôi phục mốc này
            </button>
          )}
          <button
            type="button"
            onClick={() => void handleExitTimeTravel()}
            className="shrink-0 rounded-md border border-sky-600/30 bg-background/70 px-2 py-0.5 text-[11px] font-semibold hover:bg-background"
          >
            Quay lại bản trực tiếp
          </button>
        </div>
      )}
      {!previewSnapshot && replayLabel && (
        <div className="z-20 flex h-8 shrink-0 items-center justify-center gap-2.5 border-b border-violet-500/30 bg-violet-500/15 px-3 text-xs font-medium text-violet-900 dark:text-violet-200">
          <History className="size-3.5 shrink-0" />
          <span className="truncate">Đang tua lại nét vẽ: <strong>{replayLabel}</strong></span>
          <button
            type="button"
            onClick={() => void handleExitTimeTravel()}
            className="shrink-0 rounded-md bg-violet-600 px-2 py-0.5 text-[11px] font-semibold text-white hover:bg-violet-700"
          >
            Thoát Replay
          </button>
        </div>
      )}

      {/* Staff curtain banner */}
      {staff && !isPersonal && curtain && (
        <div className="z-20 flex h-8 shrink-0 items-center justify-center gap-3 bg-amber-500/15 px-3 text-xs font-medium text-amber-800 dark:text-amber-200 border-b border-amber-500/30">
          <EyeOff className="size-3.5" />
          <span>Bảng đang được che với học sinh — bạn vẫn có thể viết/vẽ đáp án trước.</span>
          <button
            type="button"
            onClick={() => socketSend("wb_curtain", { boardId, active: false })}
            className="rounded-md bg-amber-600 px-2 py-0.5 text-[11px] font-semibold text-white hover:bg-amber-700"
          >
            Mở cho lớp xem
          </button>
        </div>
      )}

      {/* ── Main Split Area: Excalidraw Canvas + Optional Live Code Drawer ── */}
      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        <div
          ref={canvasWrapRef}
          data-wb-surface={effectiveSurface}
          data-wb-soft-media={dark && softMedia ? "true" : undefined}
          className={cn(
            "codeclass-excalidraw min-w-0 flex-1",
            !canDraw && "codeclass-excalidraw--readonly",
            (showCodeDrawer || historyDrawerOpen) && "codeclass-excalidraw--split",
          )}
        >
          <Excalidraw
            excalidrawAPI={(inst) => setExcalidrawAPI(inst)}
            initialData={initialSceneRef.current}
            theme={dark ? "dark" : "light"}
            langCode="vi-VN"
            name={title || "CodeClass Whiteboard"}
            viewModeEnabled={!canDraw}
            isCollaborating={true}
            onChange={handleExcalidrawChange}
            onPointerUpdate={handlePointerUpdate}
            UIOptions={{
              canvasActions: {
                loadScene: canManage,
                saveToActiveFile: false,
                export: { saveFileToDisk: true },
                saveAsImage: true,
                changeViewBackgroundColor: canDraw,
                clearCanvas: canManage,
                toggleTheme: false,
              },
            }}
          >
            <MainMenu>
              {canManage && <MainMenu.DefaultItems.LoadScene />}
              <MainMenu.DefaultItems.Export />
              <MainMenu.DefaultItems.SaveAsImage />
              <MainMenu.DefaultItems.SearchMenu />
              {canManage && <MainMenu.DefaultItems.ClearCanvas />}
              <MainMenu.Separator />
              <MainMenu.Item
                onSelect={() => {
                  const inst = apiRef.current;
                  if (!inst) return;
                  const cur = Boolean(inst.getAppState().gridModeEnabled);
                  inst.updateScene({ appState: { gridModeEnabled: !cur } });
                }}
              >
                Bật / tắt lưới ô ly
              </MainMenu.Item>
              <MainMenu.DefaultItems.Help />
              <MainMenu.Separator />
              <MainMenu.DefaultItems.ChangeCanvasBackground />
            </MainMenu>
            <WelcomeScreen>
              <WelcomeScreen.Hints.ToolbarHint>
                {canDraw ? "Chọn công cụ vẽ, gõ chữ (T), bút laser (K) hoặc tạo Slide (F)" : "Bạn đang ở chế độ xem bảng trực tiếp"}
              </WelcomeScreen.Hints.ToolbarHint>
              <WelcomeScreen.Center>
                <WelcomeScreen.Center.Heading>
                  {canDraw ? "Bảng dạy học CodeClass" : "Chờ giáo viên bắt đầu vẽ..."}
                </WelcomeScreen.Center.Heading>
                <p className="mt-1 max-w-sm text-center text-xs text-muted-foreground">
                  {canDraw
                    ? "Bấm nút + Chèn phía trên để dán công thức LaTeX, mảng/cây/đồ thị, sơ đồ Mermaid hoặc trang PDF đề thi. Có thể Ctrl+V ảnh trực tiếp."
                    : "Bấm nút Giơ tay nếu muốn hỏi bài hoặc xin quyền vẽ lên bảng."}
                </p>
              </WelcomeScreen.Center>
            </WelcomeScreen>
          </Excalidraw>

          {/* Synced spotlight dim overlay */}
          <WhiteboardSpotlightOverlay api={excalidrawAPI} spotlight={spotlight} />

          {/* Student curtain overlay */}
          {!staff && !isPersonal && curtain && (
            <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-2 bg-background/90 backdrop-blur-md">
              <div className="grid size-12 place-items-center rounded-2xl bg-muted text-muted-foreground">
                <EyeOff className="size-6" />
              </div>
              <p className="text-sm font-semibold text-foreground">Giáo viên đang tạm che bảng</p>
              <p className="text-xs text-muted-foreground">Vui lòng chờ trong giây lát...</p>
            </div>
          )}

          {/* Selected Code Card action pill */}
          {selectedCodeCard && (
            <div className="absolute left-1/2 top-16 z-20 flex -translate-x-1/2 items-center gap-1.5 rounded-full border border-border bg-popover/95 px-2.5 py-1 text-xs shadow-lg backdrop-blur-sm">
              <Code2 className="size-3.5 text-primary" />
              <span className="max-w-[140px] truncate font-medium">{selectedCodeCard.title || "Thẻ code"}</span>
              {canManage && (
                <button
                  type="button"
                  onClick={() => {
                    setHistoryDrawerOpen(false);
                    handleCodePanelChange(
                      {
                        open: true,
                        code: selectedCodeCard.code,
                        language: selectedCodeCard.language,
                        title: selectedCodeCard.title || (selectedCodeCard.language === "cpp" ? "main.cpp" : "main.py"),
                      },
                      true,
                    );
                  }}
                  className="rounded-full bg-primary px-2 py-0.5 text-[11px] font-medium text-primary-foreground hover:opacity-90"
                >
                  Đưa vào Code live
                </button>
              )}
              {user && (
                <button
                  type="button"
                  onClick={() =>
                    openInCodeLab(navigate, user.id, {
                      code: selectedCodeCard.code,
                      language: selectedCodeCard.language,
                      fileName: selectedCodeCard.title,
                      sourceLabel: "Bảng dạy học",
                    })
                  }
                  className="rounded-full border border-border bg-muted/60 px-2 py-0.5 text-[11px] font-medium hover:bg-muted"
                >
                  Mở Code Lab
                </button>
              )}
            </div>
          )}

          {/* Selected student author inspector pill (staff only) */}
          {staff && !isPersonal && selectedAuthor && !selectedCodeCard && (
            <div className="absolute left-1/2 top-16 z-20 flex -translate-x-1/2 items-center gap-2 rounded-full border border-border bg-popover/95 px-3 py-1 text-xs shadow-lg backdrop-blur-sm">
              <User className="size-3.5 text-muted-foreground" />
              <span>Vẽ bởi <strong className="font-semibold">{selectedAuthor.name}</strong></span>
              <button
                type="button"
                onClick={() => void handleDeleteByAuthor(selectedAuthor.id, selectedAuthor.name)}
                className="inline-flex items-center gap-1 rounded-full bg-rose-500/15 px-2 py-0.5 text-[11px] font-medium text-rose-600 hover:bg-rose-500/25 dark:text-rose-400"
              >
                <Trash2 className="size-3" /> Xóa hết nét
              </button>
            </div>
          )}

          {/* Bottom-center Quick Pen Dock + Slide Navigator */}
          <WhiteboardQuickDock
            api={excalidrawAPI}
            canDraw={canDraw}
            canManage={canManage}
            isStaff={staff}
            isPersonal={isPersonal}
            dark={dark}
            spotlightActive={spotlightActive}
            onToggleSpotlight={handleToggleSpotlight}
            frames={frames}
            activeFrameIdx={activeFrameIdx}
            onJumpFrame={jumpToFrame}
            onAddSlide={handleAddSlide}
            onDuplicateSlide={handleDuplicateSlide}
            onDeleteSlide={handleDeleteSlide}
          />

          {/* Live Poll Floating Card (bottom-left above zoom bar) */}
          {poll && (
            <div className="absolute bottom-28 left-3 z-20 w-72 max-w-[calc(100vw-1.5rem)] rounded-xl border border-border bg-popover/95 p-3 text-xs text-popover-foreground shadow-lg backdrop-blur-sm md:bottom-16">
              <div className="mb-2 flex items-start justify-between gap-2">
                <div className="flex items-start gap-1.5">
                  <BarChart3 className="mt-0.5 size-3.5 shrink-0 text-primary" />
                  <p className="font-semibold leading-snug">{poll.question}</p>
                </div>
                {staff && (
                  <button
                    type="button"
                    onClick={() => socketSend("wb_poll_close", { boardId, clear: true })}
                    className="rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                    title="Đóng thẻ bình chọn"
                  >
                    <X className="size-3.5" />
                  </button>
                )}
              </div>
              <div className="space-y-1.5">
                {poll.options.map((opt, idx) => {
                  const count = poll.counts[idx] ?? 0;
                  const pct = poll.total > 0 ? Math.round((count / poll.total) * 100) : 0;
                  const chosen = myVote === idx;
                  const showBar = staff || !poll.open || myVote !== null;
                  const voters = staff && !poll.anonymous ? poll.voters?.[idx] : undefined;
                  return (
                    <div key={idx} className="space-y-0.5">
                      <button
                        type="button"
                        disabled={!poll.open}
                        onClick={() => {
                          setMyVote(idx);
                          socketSend("wb_poll_vote", { boardId, optionIndex: idx });
                        }}
                        className={cn(
                          "relative flex w-full items-center justify-between overflow-hidden rounded-lg border px-2.5 py-1.5 text-left transition-colors",
                          chosen ? "border-primary bg-primary/10 font-medium" : "border-border bg-background/70 hover:border-primary/40",
                          !poll.open && "cursor-default",
                        )}
                      >
                        {showBar && (
                          <span
                            className={cn(
                              "pointer-events-none absolute inset-y-0 left-0 transition-all duration-300",
                              chosen ? "bg-primary/20" : "bg-muted",
                            )}
                            style={{ width: `${pct}%` }}
                          />
                        )}
                        <span className="relative z-10 truncate pr-2">{opt}</span>
                        {showBar && (
                          <span className="relative z-10 shrink-0 tabular-nums text-[10px] font-semibold text-muted-foreground">
                            {pct}% ({count})
                          </span>
                        )}
                      </button>
                      {voters && voters.length > 0 && (
                        <p className="truncate px-1.5 text-[10px] text-muted-foreground" title={voters.join(", ")}>
                          {voters.join(", ")}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
              <div className="mt-2 flex items-center justify-between text-[10px] text-muted-foreground">
                <span>
                  {poll.total} lượt chọn · {poll.open ? "Đang mở" : "Đã chốt"}
                  {poll.anonymous ? " · Ẩn danh" : ""}
                </span>
                {staff && poll.open && (
                  <button
                    type="button"
                    onClick={() => socketSend("wb_poll_close", { boardId, clear: false })}
                    className="font-medium text-primary hover:underline"
                  >
                    Chốt kết quả
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Floating student reactions */}
          <div className="pointer-events-none absolute inset-0 z-20 overflow-hidden">
            {reactions.map((r) => (
              <div
                key={r.id}
                className="wb-reaction-bubble absolute bottom-12 flex flex-col items-center"
                style={{ left: `${r.leftPct}%` }}
              >
                <span className="text-2xl drop-shadow">{r.emoji}</span>
                {r.username && (
                  <span className="rounded-full bg-popover/90 px-1.5 py-0.5 text-[9px] font-medium text-foreground shadow">
                    {r.username.split(" ").slice(-1)[0]}
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* Split-screen Live Code Drawer */}
        {showCodeDrawer && codePanel && user && (
          <div
            className="absolute inset-y-0 right-0 z-20 w-full max-w-[min(100vw,640px)] shadow-xl lg:static lg:z-auto lg:w-[var(--wb-code-w)] lg:max-w-none lg:shrink-0 lg:shadow-none"
            style={{ "--wb-code-w": `${codeDrawerWidth}px` } as React.CSSProperties}
          >
            <WhiteboardCodeDrawer
              panel={codePanel}
              userId={user.id}
              canManage={canManage}
              canDraw={canDraw}
              dark={dark}
              activeProblem={activeProblem}
              onResizeStart={handleCodeDrawerResizeStart}
              onChange={handleCodePanelChange}
              onClose={() => (canManage ? handleCodePanelChange({ open: false }, true) : setStudentCodeDrawerOpen(false))}
              onStampToBoard={handleStampCodeCard}
            />
          </div>
        )}

        {/* History & Replay Drawer */}
        <WhiteboardHistoryDrawer
          boardId={boardId}
          canManage={canManage}
          open={historyDrawerOpen}
          onClose={() => {
            if (previewSnapshot || replayLabel) void handleExitTimeTravel();
            setHistoryDrawerOpen(false);
          }}
          previewSnapshotId={previewSnapshot?.id ?? null}
          onPreviewSnapshot={(snap) => {
            setReplayLabel(null);
            setPreviewSnapshot(snap);
            const inst = apiRef.current;
            if (!inst) return;
            if (snap.files) {
              Object.assign(knownFilesMetaRef.current, snap.files);
              void hydrateMissingFiles(snap.files, inst);
            }
            const restored = restoreElements(snap.elements as any, null, { refreshDimensions: false, repairBindings: true });
            applyingRemoteRef.current = true;
            try {
              inst.updateScene({
                elements: restored,
                appState: {
                  selectedElementIds: {},
                  ...(snap.appState?.viewBackgroundColor ? { viewBackgroundColor: snap.appState.viewBackgroundColor } : {}),
                } as any,
                captureUpdate: CaptureUpdateAction.NEVER,
              });
            } finally {
              applyingRemoteRef.current = false;
            }
          }}
          onRestored={handleExitTimeTravel}
          onForked={(newId) => {
            setHistoryDrawerOpen(false);
            setPreviewSnapshot(null);
            setReplayLabel(null);
            navigate(`/whiteboard/${newId}`);
          }}
          replayActive={Boolean(replayLabel)}
          onReplayFrame={(els, label, focusEls) => {
            setPreviewSnapshot(null);
            setReplayLabel(label);
            const inst = apiRef.current;
            if (!inst) return;
            const restored = restoreElements(els as any, null, { refreshDimensions: false, repairBindings: true });
            applyingRemoteRef.current = true;
            try {
              inst.updateScene({
                elements: restored,
                appState: { selectedElementIds: {} } as any,
                captureUpdate: CaptureUpdateAction.NEVER,
              });
              if (focusEls && focusEls.length > 0) {
                const idSet = new Set(focusEls.map((e: any) => e.id));
                const targets = restored.filter((e: any) => idSet.has(e.id));
                if (targets.length > 0) {
                  inst.scrollToContent(targets, { fitToViewport: false, animate: true });
                }
              }
            } finally {
              applyingRemoteRef.current = false;
            }
          }}
          onReplayExit={() => void handleExitTimeTravel()}
        />

        {/* Pinned Problem Statement Slide-Over */}
        {problemDrawerOpen && activeProblem && (
          <aside className="absolute inset-y-0 left-0 z-30 flex w-full max-w-lg flex-col border-r border-border bg-card shadow-2xl">
            <div className="flex h-10 shrink-0 items-center justify-between gap-2 border-b border-border px-3">
              <div className="flex min-w-0 items-center gap-1.5">
                <Pin className="size-3.5 shrink-0 text-primary" />
                <span className="truncate text-xs font-semibold">{activeProblem.title}</span>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <a
                  href={`/problems/${activeProblem.id}`}
                  target="_blank"
                  rel="noreferrer"
                  className="rounded-md border border-border px-2 py-1 text-[11px] font-medium hover:bg-muted"
                >
                  Mở trang nộp bài
                </a>
                <Button type="button" variant="ghost" size="icon-sm" className="size-7" onClick={() => setProblemDrawerOpen(false)}>
                  <X className="size-3.5" />
                </Button>
              </div>
            </div>
            <div className="wb-scroll min-h-0 flex-1 overflow-y-auto p-4">
              {pinnedProblemQ.isPending ? (
                <div className="flex items-center justify-center gap-2 py-12 text-xs text-muted-foreground">
                  <Loader2 className="size-4 animate-spin" /> Đang tải đề bài...
                </div>
              ) : pinnedProblemQ.data ? (
                <ProblemViewer problem={pinnedProblemQ.data} title={activeProblem.title} showTeacherSolution={staff} fontSize="sm" />
              ) : (
                <p className="py-8 text-center text-xs text-muted-foreground">Không tải được nội dung đề bài.</p>
              )}
            </div>
          </aside>
        )}
      </div>

      {/* ── Teaching Tool Dialogs ── */}
      <LatexInsertDialog
        open={activeDialog === "latex"}
        onClose={() => setActiveDialog(null)}
        dark={dark}
        onInsertBlob={(blob, w, h, name) => handleInsertImageBlob(blob, w, h, name)}
      />
      <MermaidInsertDialog
        open={activeDialog === "mermaid"}
        onClose={() => setActiveDialog(null)}
        onInsertElements={(els) => appendElements(els, { autoStack: true, select: true })}
      />
      <PdfInsertDialog
        open={activeDialog === "pdf"}
        onClose={() => {
          setActiveDialog(null);
          setInitialPdf(null);
        }}
        initialPdf={initialPdf}
        onInsertPages={handleInsertPdfPages}
      />
      <DataStructureDialog
        open={activeDialog === "ds"}
        onClose={() => setActiveDialog(null)}
        dark={dark}
        origin={insertOrigin}
        onInsertElements={(els) => appendElements(els, { autoStack: true, select: true })}
      />
      <ProblemPickerDialog
        open={activeDialog === "problem"}
        onClose={() => setActiveDialog(null)}
        dark={dark}
        origin={insertOrigin}
        onPin={(prob) => socketSend("wb_pin_problem", { boardId, problem: prob })}
        onInsertElements={(els) => appendElements(els, { autoStack: true, select: true })}
      />
      <CodeCardInsertDialog
        open={activeDialog === "codecard"}
        onClose={() => setActiveDialog(null)}
        dark={dark}
        onInsertCodeCard={handleStampCodeCard}
      />
      <PollCreateDialog
        open={activeDialog === "poll"}
        onClose={() => setActiveDialog(null)}
        pollHistory={pollHistory}
        onCreate={(question, options, anonymous) => socketSend("wb_poll_create", { boardId, question, options, anonymous })}
      />
      <TimerSetupDialog
        open={activeDialog === "timer"}
        onClose={() => setActiveDialog(null)}
        onStart={(seconds, label) => socketSend("wb_timer", { boardId, action: "start", seconds, label })}
      />
      {staff && (
        <SaveToLessonNoteDialog
          open={activeDialog === "savenote"}
          onClose={() => setActiveDialog(null)}
          defaultCourseId={courseId}
          defaultTitle={title}
          hasCode={Boolean(codePanel?.code?.trim())}
          saving={savingNote}
          onConfirm={handleSaveToLessonNotes}
        />
      )}
      {staff && !isPersonal && (
        <BoardSettingsDialog
          open={activeDialog === "settings"}
          onClose={() => setActiveDialog(null)}
          boardId={boardId}
          initial={{ accessMode, courseId, lockStaffElements }}
          onSaved={(next) => {
            setAccessMode(next.accessMode);
            setCourseId(next.courseId);
            setLockStaffElements(next.lockStaffElements);
            void qc.invalidateQueries({ queryKey: ["whiteboards-list"] });
          }}
        />
      )}
    </div>
  );
}

function MenuItem({
  icon: Icon,
  label,
  desc,
  danger,
  onClick,
}: {
  icon: any;
  label: string;
  desc?: string;
  danger?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors",
        danger ? "text-rose-600 hover:bg-rose-500/10 dark:text-rose-400" : "hover:bg-muted",
      )}
    >
      <Icon className={cn("mt-0.5 size-3.5 shrink-0", danger ? "text-rose-500" : "text-primary")} />
      <span className="min-w-0">
        <span className="block font-medium leading-tight">{label}</span>
        {desc && <span className="mt-0.5 block text-[10px] leading-snug text-muted-foreground">{desc}</span>}
      </span>
    </button>
  );
}
