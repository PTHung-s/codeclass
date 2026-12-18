import crypto from "crypto";
import fs from "fs";
import path from "path";
import prisma from "../utils/prisma";
import type { JwtPayload } from "../utils/jwt";
import { isStaff } from "../utils/routeHelpers";

/**
 * Live collaborative whiteboard rooms backed by Excalidraw scenes.
 *
 * Transport note: messages are delivered to room participants' personal channels
 * (`user:<id>` via Centrifugo `/broadcast` and `/ws` in local dev) so production
 * does NOT require adding a new Centrifugo namespace.
 */

export interface WhiteboardWSMessage {
  type: string;
  payload?: any;
}

export interface WhiteboardDeps {
  sendToUser(userId: string, message: WhiteboardWSMessage): void;
  sendToUsers(userIds: Iterable<string>, message: WhiteboardWSMessage, excludeUserId?: string): void;
  broadcastToAll(message: WhiteboardWSMessage): void;
  resolveUserProfile(userId: string): Promise<{
    fullName: string;
    realName: string;
    nickname: string | null;
    role: string;
    avatarUrl: string | null;
  }>;
}

export interface WhiteboardFileMeta {
  id: string;
  mimeType: string;
  url: string;
  created: number;
  lastRetrieved?: number;
}

export interface WhiteboardAppState {
  viewBackgroundColor?: string;
  gridSize?: number | null;
  gridStep?: number;
  gridModeEnabled?: boolean;
}

export interface WhiteboardViewport {
  scrollX: number;
  scrollY: number;
  zoom: number;
  width: number;
  height: number;
  presenterId: string;
  presenterName: string;
  seq: number;
}

export interface WhiteboardSpotlight {
  active: boolean;
  x: number;
  y: number;
  radius: number;
  presenterId: string;
}

export interface WhiteboardCodePanel {
  open: boolean;
  language: "cpp" | "python";
  code: string;
  stdin: string;
  title: string;
  output?: string;
  stderr?: string;
  status?: string;
  durationMs?: number | null;
  allowStudentEdit?: boolean;
  updatedBy?: string;
  updatedAt: number;
}

export interface WhiteboardPinnedProblem {
  id: string;
  title: string;
  difficulty: string;
}

export interface WhiteboardTimer {
  durationSec: number;
  remainingSec: number;
  endAt: number | null;
  running: boolean;
  label: string;
}

export interface WhiteboardPoll {
  id: string;
  question: string;
  options: string[];
  anonymous: boolean;
  /** userId -> { optionIndex, name } */
  votes: Record<string, { optionIndex: number; name: string }>;
  open: boolean;
  createdAt: number;
  closedAt?: number | null;
}

export type HandRaiseReason = "question" | "draw";

export interface WhiteboardParticipant {
  userId: string;
  fullName: string;
  realName: string;
  nickname: string | null;
  role: string;
  avatarUrl: string | null;
  isStaff: boolean;
  canDraw: boolean;
  handRaised: boolean;
  handReason: HandRaiseReason | null;
  handRaisedAt: number | null;
  lastSeenAt: number;
  joinedAt: number;
}

export type SnapshotReason = "manual" | "auto" | "before_clear" | "before_end" | "before_restore";

interface LiveWhiteboardRoom {
  boardId: string;
  ownerId: string;
  courseId: string | null;
  status: string;
  isPersonal: boolean;
  accessMode: string;
  accessPinHash: string | null;
  unlockedUsers: Set<string>;
  elements: Map<string, any>;
  appState: WhiteboardAppState;
  files: Record<string, WhiteboardFileMeta>;
  allowAllDraw: boolean;
  lockStaffElements: boolean;
  editors: Set<string>;
  participants: Map<string, WhiteboardParticipant>;
  presenterId: string | null;
  viewport: WhiteboardViewport | null;
  viewportSeq: number;
  lockFollow: boolean;
  curtain: boolean;
  spotlight: WhiteboardSpotlight | null;
  codePanel: WhiteboardCodePanel | null;
  activeProblem: WhiteboardPinnedProblem | null;
  timer: WhiteboardTimer | null;
  poll: WhiteboardPoll | null;
  pollHistory: WhiteboardPoll[];
  revision: number;
  dirtyScene: boolean;
  dirtyCode: boolean;
  dirtyProblem: boolean;
  changesSinceAutoSnapshot: number;
  lastAutoSnapshotAt: number;
  firstDirtyAt: number;
  saveTimer: ReturnType<typeof setTimeout> | null;
  evictTimer: ReturnType<typeof setTimeout> | null;
  // Batched replay event buffer
  lastEventSeq: number | null;
  pendingEventElements: Map<string, any>;
  deferredEventIds: Set<string>;
  pendingEventActor: { id: string; name: string } | null;
  eventFlushTimer: ReturnType<typeof setTimeout> | null;
  // Throttles
  lastReactionAt: Map<string, number>;
  lastBroadcastCursorAt: Map<string, number>;
  lastBroadcastSpotlightAt: number;
}

const PARTICIPANT_TTL_MS = 70_000;
const SAVE_DEBOUNCE_MS = 6_000;
const MAX_SAVE_WAIT_MS = 18_000;
const EVENT_FLUSH_MS = 2_500;
const AUTO_SNAPSHOT_INTERVAL_MS = 10 * 60_000;
const MAX_AUTO_SNAPSHOTS = 30;
const MAX_TOTAL_SNAPSHOTS = 80;
const MAX_EVENTS_PER_BOARD = 3_000;
const MAX_UNLOCKED_USERS = 500;
const ROOM_EVICT_MS = 10 * 60_000;
const SWEEP_INTERVAL_MS = 20_000;
const REACTION_COOLDOWN_MS = 1_500;
const MAX_ELEMENTS = 8_000;
const ALLOWED_REACTIONS = new Set(["👍", "❤️", "💡", "❓", "👏", "🔥"]);

export const WHITEBOARD_UPLOADS_ROOT = path.resolve(__dirname, "../../uploads/whiteboards");
fs.mkdirSync(WHITEBOARD_UPLOADS_ROOT, { recursive: true });

const rooms = new Map<string, LiveWhiteboardRoom>();
const loadingRooms = new Map<string, Promise<LiveWhiteboardRoom | null>>();
/** Persistent (in-process) unlocked userIds per boardId even if room is evicted briefly */
const pinUnlocks = new Map<string, Set<string>>();
let deps: WhiteboardDeps | null = null;
let sweepTimer: ReturnType<typeof setInterval> | null = null;

export function initWhiteboard(injected: WhiteboardDeps): void {
  deps = injected;
  if (!sweepTimer) {
    sweepTimer = setInterval(sweepStaleParticipants, SWEEP_INTERVAL_MS);
    sweepTimer.unref();
  }
}

// ── PIN hashing helpers ──

export function hashBoardPin(pin: string): string {
  const salt = crypto.randomBytes(12).toString("hex");
  const derived = crypto.scryptSync(pin.trim(), salt, 24).toString("hex");
  return `${salt}:${derived}`;
}

export function verifyBoardPin(pin: string, storedHash: string | null | undefined): boolean {
  if (!storedHash || !pin) return false;
  const parts = storedHash.split(":");
  if (parts.length !== 2) return false;
  const [salt, hex] = parts;
  try {
    const actual = crypto.scryptSync(pin.trim(), salt, 24);
    const expected = Buffer.from(hex, "hex");
    if (actual.length !== expected.length) return false;
    return crypto.timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

function round1(n: number): number {
  return Number.isFinite(n) ? Math.round(n * 10) / 10 : 0;
}

/** Round sub-pixel float coordinates (0.1 px) to cut handwritten freedraw JSON size ~40% with zero visual loss. */
function compactElement(el: any): any {
  if (!el || typeof el !== "object") return el;
  const out: any = { ...el };
  if (typeof out.x === "number") out.x = round1(out.x);
  if (typeof out.y === "number") out.y = round1(out.y);
  if (typeof out.width === "number") out.width = round1(out.width);
  if (typeof out.height === "number") out.height = round1(out.height);
  if (typeof out.angle === "number" && Number.isFinite(out.angle)) {
    out.angle = Math.round(out.angle * 10_000) / 10_000;
  }
  if (Array.isArray(out.points)) {
    out.points = out.points.map((pt: any) =>
      Array.isArray(pt) && pt.length >= 2
        ? pt.length >= 3
          ? [round1(pt[0]), round1(pt[1]), Math.round(Number(pt[2] || 0) * 100) / 100]
          : [round1(pt[0]), round1(pt[1])]
        : pt,
    );
  }
  if (Array.isArray(out.pressures) && out.pressures.length > 0) {
    out.pressures = out.pressures.map((v: any) => (typeof v === "number" && Number.isFinite(v) ? Math.round(v * 100) / 100 : v));
  }
  if (Array.isArray(out.lastCommittedPoint) && out.lastCommittedPoint.length >= 2) {
    out.lastCommittedPoint = [round1(out.lastCommittedPoint[0]), round1(out.lastCommittedPoint[1])];
  }
  return out;
}

export async function markPinUnlocked(boardId: string, userId: string): Promise<void> {
  let set = pinUnlocks.get(boardId);
  if (!set) {
    set = new Set();
    pinUnlocks.set(boardId, set);
  }
  const already = set.has(userId);
  set.add(userId);
  if (set.size > MAX_UNLOCKED_USERS) {
    const oldest = set.values().next().value;
    if (oldest) set.delete(oldest);
  }
  const room = rooms.get(boardId);
  if (room) room.unlockedUsers.add(userId);
  if (!already) {
    try {
      const row = await prisma.whiteboard.findUnique({ where: { id: boardId }, select: { unlockedUsersJson: true } });
      const persisted = new Set(safeParseJson<string[]>(row?.unlockedUsersJson, []));
      persisted.add(userId);
      const list = [...persisted].slice(-MAX_UNLOCKED_USERS);
      for (const uid of list) set.add(uid);
      if (room) for (const uid of list) room.unlockedUsers.add(uid);
      await prisma.whiteboard.update({
        where: { id: boardId },
        data: { unlockedUsersJson: JSON.stringify(list) },
        select: { id: true },
      });
    } catch (err) {
      console.warn("[whiteboard] persist pin unlock failed:", err);
    }
  }
}

export function isPinUnlocked(boardId: string, userId: string): boolean {
  return Boolean(pinUnlocks.get(boardId)?.has(userId) || rooms.get(boardId)?.unlockedUsers.has(userId));
}

function safeParseJson<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function sanitizeAppState(raw: any): WhiteboardAppState {
  if (!raw || typeof raw !== "object") return {};
  const out: WhiteboardAppState = {};
  if (typeof raw.viewBackgroundColor === "string" && raw.viewBackgroundColor.length <= 40) {
    out.viewBackgroundColor = raw.viewBackgroundColor;
  }
  if (
    raw.gridSize === null ||
    (typeof raw.gridSize === "number" && Number.isFinite(raw.gridSize) && raw.gridSize >= 4 && raw.gridSize <= 200)
  ) {
    out.gridSize = raw.gridSize;
  }
  if (typeof raw.gridStep === "number" && Number.isFinite(raw.gridStep) && raw.gridStep >= 1 && raw.gridStep <= 50) {
    out.gridStep = Math.round(raw.gridStep);
  }
  if (typeof raw.gridModeEnabled === "boolean") {
    out.gridModeEnabled = raw.gridModeEnabled;
  }
  return out;
}

function shouldReplaceElement(existing: any, incoming: any): boolean {
  if (!existing) return true;
  const ev = typeof existing.version === "number" ? existing.version : -1;
  const iv = typeof incoming.version === "number" ? incoming.version : 0;
  if (iv !== ev) return iv > ev;
  const en = typeof existing.versionNonce === "number" ? existing.versionNonce : 0;
  const in_ = typeof incoming.versionNonce === "number" ? incoming.versionNonce : 0;
  if (in_ !== en) return in_ > en;
  const eu = typeof existing.updated === "number" ? existing.updated : 0;
  const iu = typeof incoming.updated === "number" ? incoming.updated : 0;
  return iu > eu;
}

function mergeElements(
  target: Map<string, any>,
  incoming: unknown[],
  actor?: { userId: string; fullName: string; isStaff: boolean; lockStaffElements: boolean },
): { accepted: any[]; rejectedAuthoritative: any[] } {
  const accepted: any[] = [];
  const rejectedAuthoritative: any[] = [];

  for (const rawEl of incoming) {
    if (!rawEl || typeof rawEl !== "object") continue;
    const el: any = rawEl;
    const id = el.id;
    if (typeof id !== "string" || id.length === 0 || id.length > 120) continue;
    const existing = target.get(id);
    if (!existing && target.size >= MAX_ELEMENTS) continue;
    if (!shouldReplaceElement(existing, el)) continue;

    // Protect staff-authored elements from edits/deletes by students
    if (actor && !actor.isStaff && actor.lockStaffElements && existing?.customData?.wbAuthor?.isStaff === true) {
      rejectedAuthoritative.push({
        ...existing,
        version: (typeof el.version === "number" ? Math.max(existing.version ?? 0, el.version) : existing.version ?? 0) + 1,
        versionNonce: Math.floor(Math.random() * 2_000_000_000),
      });
      continue;
    }

    let stamped = el;
    if (actor) {
      const existingAuthor = existing?.customData?.wbAuthor;
      if (existingAuthor) {
        // Preserve original author metadata (never allow student spoofing)
        const prevCustom = el.customData && typeof el.customData === "object" ? el.customData : {};
        stamped = { ...el, customData: { ...prevCustom, wbAuthor: existingAuthor } };
      } else {
        const prevCustom = el.customData && typeof el.customData === "object" ? el.customData : {};
        stamped = {
          ...el,
          customData: {
            ...prevCustom,
            wbAuthor: { id: actor.userId, name: actor.fullName, isStaff: actor.isStaff },
          },
        };
      }
    }

    const compacted = compactElement(stamped);
    target.set(id, compacted);
    accepted.push(compacted);
  }
  return { accepted, rejectedAuthoritative };
}

function countVisibleElements(elements: Map<string, any>): number {
  let count = 0;
  for (const el of elements.values()) {
    if (!el?.isDeleted) count += 1;
  }
  return count;
}

function buildSceneJsonString(room: LiveWhiteboardRoom): { json: string; elementCount: number } {
  const liveElements: any[] = [];
  for (const el of room.elements.values()) {
    if (!el?.isDeleted) liveElements.push(el);
  }
  return {
    json: JSON.stringify({
      elements: liveElements,
      appState: room.appState,
      files: room.files,
    }),
    elementCount: liveElements.length,
  };
}

function serializeParticipants(room: LiveWhiteboardRoom, forStaff = false): WhiteboardParticipant[] {
  return [...room.participants.values()]
    .sort((a, b) => {
      if (a.isStaff !== b.isStaff) return a.isStaff ? -1 : 1;
      if (a.handRaised !== b.handRaised) return a.handRaised ? -1 : 1;
      if (a.handRaised && b.handRaised && a.handRaisedAt && b.handRaisedAt) {
        return a.handRaisedAt - b.handRaisedAt;
      }
      if (a.canDraw !== b.canDraw) return a.canDraw ? -1 : 1;
      return a.fullName.localeCompare(b.fullName, "vi");
    })
    .map((p) => {
      if (forStaff) return p;
      const { realName: _realName, ...pub } = p;
      return pub as unknown as WhiteboardParticipant;
    });
}

function serializePoll(poll: WhiteboardPoll | null, includeVoters = false) {
  if (!poll) return null;
  const counts = poll.options.map(() => 0);
  const voters: string[][] | undefined = includeVoters && !poll.anonymous ? poll.options.map(() => []) : undefined;
  let total = 0;
  for (const v of Object.values(poll.votes)) {
    const idx = typeof v === "number" ? v : v?.optionIndex;
    const name = typeof v === "number" ? "" : v?.name || "";
    if (typeof idx === "number" && idx >= 0 && idx < counts.length) {
      counts[idx] += 1;
      total += 1;
      if (voters && name) voters[idx].push(name);
    }
  }
  return {
    id: poll.id,
    question: poll.question,
    options: poll.options,
    anonymous: Boolean(poll.anonymous),
    counts,
    total,
    open: poll.open,
    createdAt: poll.createdAt,
    closedAt: poll.closedAt ?? null,
    ...(voters ? { voters } : {}),
  };
}

function serializeRoomMeta(room: LiveWhiteboardRoom, forStaff = false) {
  return {
    boardId: room.boardId,
    status: room.status,
    isPersonal: room.isPersonal,
    accessMode: room.accessMode,
    allowAllDraw: room.allowAllDraw,
    lockStaffElements: room.lockStaffElements,
    editors: [...room.editors],
    participants: serializeParticipants(room, forStaff),
    presenterId: room.presenterId,
    lockFollow: room.lockFollow,
    curtain: room.curtain,
    spotlight: room.spotlight,
    viewport: room.viewport,
    timer: room.timer,
    poll: serializePoll(room.poll, forStaff),
    pollHistory: room.pollHistory.map((p) => serializePoll(p, forStaff)),
    activeProblem: room.activeProblem,
    revision: room.revision,
  };
}

function broadcastRoom(room: LiveWhiteboardRoom, message: WhiteboardWSMessage, excludeUserId?: string) {
  if (!deps || room.participants.size === 0) return;
  deps.sendToUsers(room.participants.keys(), message, excludeUserId);
}

function broadcastRoomStaff(room: LiveWhiteboardRoom, message: WhiteboardWSMessage) {
  if (!deps || room.participants.size === 0) return;
  const staffIds: string[] = [];
  for (const p of room.participants.values()) {
    if (p.isStaff) staffIds.push(p.userId);
  }
  if (staffIds.length > 0) deps.sendToUsers(staffIds, message);
}

function broadcastPresence(room: LiveWhiteboardRoom) {
  if (!deps || room.participants.size === 0) return;
  const staffIds: string[] = [];
  const otherIds: string[] = [];
  for (const p of room.participants.values()) {
    if (p.isStaff) staffIds.push(p.userId);
    else otherIds.push(p.userId);
  }
  const base = {
    boardId: room.boardId,
    presenterId: room.presenterId,
    allowAllDraw: room.allowAllDraw,
    lockStaffElements: room.lockStaffElements,
    editors: [...room.editors],
    lockFollow: room.lockFollow,
  };
  if (staffIds.length > 0) {
    deps.sendToUsers(staffIds, { type: "wb_presence", payload: { ...base, participants: serializeParticipants(room, true) } });
  }
  if (otherIds.length > 0) {
    deps.sendToUsers(otherIds, { type: "wb_presence", payload: { ...base, participants: serializeParticipants(room, false) } });
  }
}

function notifyListChanged(boardId?: string) {
  if (!deps) return;
  deps.broadcastToAll({ type: "wb_list_changed", payload: { boardId: boardId ?? null } });
}

function isPersonalOwner(room: Pick<LiveWhiteboardRoom, "isPersonal" | "ownerId">, userId: string): boolean {
  return room.isPersonal && room.ownerId === userId;
}

function canUserDraw(room: LiveWhiteboardRoom, userId: string, role: string): boolean {
  if (room.isPersonal) return room.ownerId === userId;
  return isStaff(role) || room.allowAllDraw || room.editors.has(userId);
}

function canUserManage(room: Pick<LiveWhiteboardRoom, "isPersonal" | "ownerId">, userId: string, role: string): boolean {
  if (room.isPersonal) return room.ownerId === userId;
  return isStaff(role);
}

export type BoardAccessResult =
  | { allowed: true; canManage: boolean }
  | { allowed: false; status: number; error: string; requiresPin?: boolean; title?: string; ownerName?: string };

export async function checkWhiteboardAccess(
  user: { userId: string; role: string },
  boardId: string,
): Promise<BoardAccessResult> {
  if (!boardId || boardId.length > 100) return { allowed: false, status: 400, error: "Mã bảng không hợp lệ." };
  const board = await prisma.whiteboard.findUnique({
    where: { id: boardId },
    select: {
      id: true,
      title: true,
      ownerId: true,
      courseId: true,
      status: true,
      isPersonal: true,
      accessMode: true,
      accessPinHash: true,
      unlockedUsersJson: true,
      owner: { select: { fullName: true } },
    },
  });
  if (!board) return { allowed: false, status: 404, error: "Không tìm thấy bảng dạy học." };
  if (board.isPersonal) {
    if (board.ownerId === user.userId) return { allowed: true, canManage: true };
    return { allowed: false, status: 403, error: "Đây là bảng nháp cá nhân của người khác." };
  }
  if (isStaff(user.role)) return { allowed: true, canManage: true };
  if (board.status !== "live" && board.status !== "published") {
    return { allowed: false, status: 403, error: "Bảng này chưa được mở cho học sinh." };
  }
  if (board.accessMode === "course" && board.courseId) {
    const member = await prisma.courseMember.findFirst({
      where: { courseId: board.courseId, userId: user.userId, status: "active" },
      select: { id: true },
    });
    if (!member) {
      return { allowed: false, status: 403, error: "Bảng này chỉ dành cho học sinh thuộc khóa học." };
    }
  }
  if (board.accessMode === "pin" && board.accessPinHash) {
    if (!isPinUnlocked(boardId, user.userId)) {
      const persisted = safeParseJson<string[]>(board.unlockedUsersJson, []);
      if (persisted.includes(user.userId)) {
        let set = pinUnlocks.get(boardId);
        if (!set) {
          set = new Set(persisted);
          pinUnlocks.set(boardId, set);
        } else {
          for (const uid of persisted) set.add(uid);
        }
        const room = rooms.get(boardId);
        if (room) room.unlockedUsers.add(user.userId);
      } else {
        return {
          allowed: false,
          status: 423,
          error: "Bảng này yêu cầu mã PIN để tham gia.",
          requiresPin: true,
          title: board.title,
          ownerName: board.owner.fullName,
        };
      }
    }
  }
  return { allowed: true, canManage: false };
}

async function loadOrGetRoom(boardId: string): Promise<LiveWhiteboardRoom | null> {
  const existing = rooms.get(boardId);
  if (existing) {
    if (existing.evictTimer) {
      clearTimeout(existing.evictTimer);
      existing.evictTimer = null;
    }
    return existing;
  }
  const inflight = loadingRooms.get(boardId);
  if (inflight) return inflight;

  const promise = (async () => {
    const row = await prisma.whiteboard.findUnique({ where: { id: boardId } });
    if (!row) return null;
    const parsedScene = safeParseJson<{ elements?: any[]; appState?: any; files?: Record<string, WhiteboardFileMeta> }>(
      row.sceneJson,
      { elements: [], appState: {}, files: {} },
    );
    const elements = new Map<string, any>();
    if (Array.isArray(parsedScene.elements)) {
      for (const el of parsedScene.elements) {
        if (el && typeof el.id === "string" && !el.isDeleted) {
          elements.set(el.id, compactElement(el));
        }
      }
    }
    const files: Record<string, WhiteboardFileMeta> = {};
    if (parsedScene.files && typeof parsedScene.files === "object") {
      for (const [fid, meta] of Object.entries(parsedScene.files)) {
        if (meta && typeof meta.url === "string" && meta.url.startsWith("/uploads/whiteboards/")) {
          files[fid] = meta;
        }
      }
    }
    const persistedUnlocked = safeParseJson<string[]>(row.unlockedUsersJson, []);
    const unlockedSet = new Set<string>([...persistedUnlocked, ...(pinUnlocks.get(row.id) ?? [])]);
    if (unlockedSet.size > 0) pinUnlocks.set(row.id, unlockedSet);
    const room: LiveWhiteboardRoom = {
      boardId: row.id,
      ownerId: row.ownerId,
      courseId: row.courseId,
      status: row.status,
      isPersonal: row.isPersonal,
      accessMode: row.accessMode || "all",
      accessPinHash: row.accessPinHash,
      unlockedUsers: new Set(unlockedSet),
      elements,
      appState: sanitizeAppState(parsedScene.appState),
      files,
      allowAllDraw: row.isPersonal ? false : row.allowAllDraw,
      lockStaffElements: row.lockStaffElements,
      editors: new Set(),
      participants: new Map(),
      presenterId: null,
      viewport: null,
      viewportSeq: 0,
      lockFollow: false,
      curtain: false,
      spotlight: null,
      codePanel: safeParseJson<WhiteboardCodePanel | null>(row.codePanelJson, null),
      activeProblem: safeParseJson<WhiteboardPinnedProblem | null>(row.problemJson, null),
      timer: null,
      poll: null,
      pollHistory: [],
      revision: row.revision,
      dirtyScene: false,
      dirtyCode: false,
      dirtyProblem: false,
      changesSinceAutoSnapshot: 0,
      lastAutoSnapshotAt: Date.now(),
      firstDirtyAt: 0,
      saveTimer: null,
      evictTimer: null,
      lastEventSeq: null,
      pendingEventElements: new Map(),
      deferredEventIds: new Set(),
      pendingEventActor: null,
      eventFlushTimer: null,
      lastReactionAt: new Map(),
      lastBroadcastCursorAt: new Map(),
      lastBroadcastSpotlightAt: 0,
    };
    rooms.set(boardId, room);
    return room;
  })().finally(() => {
    loadingRooms.delete(boardId);
  });

  loadingRooms.set(boardId, promise);
  return promise;
}

// ── Replay Event Logging (batched every 1.5s) ──

async function ensureEventSeq(room: LiveWhiteboardRoom): Promise<number> {
  if (room.lastEventSeq !== null) return room.lastEventSeq;
  const last = await prisma.whiteboardEvent.findFirst({
    where: { boardId: room.boardId },
    orderBy: { seq: "desc" },
    select: { seq: true },
  });
  room.lastEventSeq = last?.seq ?? 0;
  return room.lastEventSeq;
}

async function appendEventRow(
  room: LiveWhiteboardRoom,
  kind: "delta" | "clear" | "restore",
  payload: unknown,
  actor?: { id: string; name: string } | null,
): Promise<void> {
  try {
    const prev = await ensureEventSeq(room);
    if (prev >= MAX_EVENTS_PER_BOARD && kind === "delta") return;
    const seq = prev + 1;
    room.lastEventSeq = seq;
    await prisma.whiteboardEvent.create({
      data: {
        boardId: room.boardId,
        seq,
        kind,
        payloadJson: JSON.stringify(payload),
        actorId: actor?.id ?? null,
        actorName: actor?.name ?? null,
      },
    });
  } catch (err: any) {
    if (err?.code === "P2002") {
      room.lastEventSeq = null;
    } else if (err?.code !== "P2003" && err?.code !== "P2025") {
      console.warn("[whiteboard] event log failed:", err?.message || err);
    }
  }
}

function queueReplayElements(room: LiveWhiteboardRoom, elements: any[], actor: { id: string; name: string }, isFinal = true) {
  room.pendingEventActor = actor;
  if (!isFinal) {
    // Mid-stroke update: remember the element ID without scheduling a replay row yet
    // so only the completed stroke is logged (cuts replay DB volume ~2-3x).
    for (const el of elements) {
      if (el?.id) room.deferredEventIds.add(el.id);
    }
    return;
  }
  for (const id of room.deferredEventIds) {
    const cur = room.elements.get(id);
    if (cur) room.pendingEventElements.set(id, cur);
  }
  room.deferredEventIds.clear();
  for (const el of elements) {
    if (el?.id) room.pendingEventElements.set(el.id, el);
  }
  if (room.eventFlushTimer) return;
  room.eventFlushTimer = setTimeout(() => {
    room.eventFlushTimer = null;
    void flushReplayEvents(room);
  }, EVENT_FLUSH_MS);
  room.eventFlushTimer.unref?.();
}

async function flushReplayEvents(room: LiveWhiteboardRoom): Promise<void> {
  if (room.eventFlushTimer) {
    clearTimeout(room.eventFlushTimer);
    room.eventFlushTimer = null;
  }
  if (room.deferredEventIds.size > 0) {
    for (const id of room.deferredEventIds) {
      const cur = room.elements.get(id);
      if (cur) room.pendingEventElements.set(id, cur);
    }
    room.deferredEventIds.clear();
  }
  if (room.pendingEventElements.size === 0) return;
  const batch = [...room.pendingEventElements.values()];
  const actor = room.pendingEventActor;
  room.pendingEventElements.clear();
  await appendEventRow(room, "delta", batch, actor);
}

// ── Persistence & Auto-Snapshots ──

function scheduleSave(room: LiveWhiteboardRoom) {
  const now = Date.now();
  if (!room.firstDirtyAt) room.firstDirtyAt = now;
  const elapsed = now - room.firstDirtyAt;
  if (elapsed >= MAX_SAVE_WAIT_MS) {
    if (room.saveTimer) {
      clearTimeout(room.saveTimer);
      room.saveTimer = null;
    }
    void persistRoom(room);
    return;
  }
  // Trailing debounce: keep resetting while actively writing so we don't rewrite a 1MB SQLite row
  // every 2.5s mid-sentence, capped at MAX_SAVE_WAIT_MS for crash safety.
  if (room.saveTimer) clearTimeout(room.saveTimer);
  const delay = Math.min(SAVE_DEBOUNCE_MS, MAX_SAVE_WAIT_MS - elapsed);
  room.saveTimer = setTimeout(() => {
    room.saveTimer = null;
    void persistRoom(room);
  }, Math.max(250, delay));
  room.saveTimer.unref?.();
}

function scheduleEvictIfEmpty(room: LiveWhiteboardRoom) {
  if (room.participants.size > 0) return;
  if (room.evictTimer) clearTimeout(room.evictTimer);
  room.evictTimer = setTimeout(() => {
    room.evictTimer = null;
    if (room.participants.size > 0) return;
    void Promise.allSettled([flushReplayEvents(room), persistRoom(room)]).finally(() => {
      if (room.participants.size === 0) rooms.delete(room.boardId);
    });
  }, ROOM_EVICT_MS);
  room.evictTimer.unref?.();
}

function formatVnClock(date = new Date()): string {
  try {
    return date.toLocaleTimeString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", hour: "2-digit", minute: "2-digit" });
  } catch {
    return date.toISOString().slice(11, 16);
  }
}

async function persistRoom(room: LiveWhiteboardRoom): Promise<void> {
  if (!room.dirtyScene && !room.dirtyCode && !room.dirtyProblem) return;
  const saveScene = room.dirtyScene;
  const saveCode = room.dirtyCode;
  const saveProblem = room.dirtyProblem;
  room.dirtyScene = false;
  room.dirtyCode = false;
  room.dirtyProblem = false;
  room.firstDirtyAt = 0;

  const data: Record<string, any> = { lastActiveAt: new Date() };
  let builtScene: { json: string; elementCount: number } | null = null;
  if (saveScene) {
    builtScene = buildSceneJsonString(room);
    data.sceneJson = builtScene.json;
    data.elementCount = builtScene.elementCount;
    data.revision = room.revision;
  }
  if (saveCode) {
    data.codePanelJson = room.codePanel ? JSON.stringify(room.codePanel) : null;
  }
  if (saveProblem) {
    data.problemJson = room.activeProblem ? JSON.stringify(room.activeProblem) : null;
  }

  try {
    await prisma.whiteboard.update({ where: { id: room.boardId }, data, select: { id: true } });
    broadcastRoom(room, {
      type: "wb_saved",
      payload: { boardId: room.boardId, revision: room.revision, savedAt: Date.now() },
    });

    // Periodic automatic snapshot every 10 min of active editing
    if (
      saveScene &&
      builtScene &&
      builtScene.elementCount > 0 &&
      room.changesSinceAutoSnapshot >= 5 &&
      Date.now() - room.lastAutoSnapshotAt >= AUTO_SNAPSHOT_INTERVAL_MS
    ) {
      room.lastAutoSnapshotAt = Date.now();
      room.changesSinceAutoSnapshot = 0;
      void createWhiteboardSnapshot(room.boardId, {
        label: `Tự động · ${formatVnClock()}`,
        reason: "auto",
        createdById: room.presenterId ?? room.ownerId,
      }).catch(() => {});
    }
  } catch (err) {
    const code = (err as any)?.code;
    if (code !== "P2025") {
      if (saveScene) {
        room.dirtyScene = true;
        room.firstDirtyAt = Date.now();
        scheduleSave(room);
      }
      if (saveCode) room.dirtyCode = true;
      if (saveProblem) room.dirtyProblem = true;
      console.error("[whiteboard] persist failed:", room.boardId, err);
    }
  }
}

export async function createWhiteboardSnapshot(
  boardId: string,
  opts: { label?: string; reason: SnapshotReason; createdById?: string | null },
) {
  const room = await loadOrGetRoom(boardId);
  if (!room) return null;
  await persistRoom(room);
  const { json, elementCount } = buildSceneJsonString(room);
  const defaultLabel =
    opts.reason === "before_clear"
      ? `Trước khi xóa bảng · ${formatVnClock()}`
      : opts.reason === "before_end"
        ? `Kết thúc buổi · ${formatVnClock()}`
        : opts.reason === "before_restore"
          ? `Trước khi khôi phục · ${formatVnClock()}`
          : opts.reason === "auto"
            ? `Tự động · ${formatVnClock()}`
            : `Mốc lưu · ${formatVnClock()}`;

  const created = await prisma.whiteboardSnapshot.create({
    data: {
      boardId,
      label: (opts.label || defaultLabel).trim().slice(0, 120) || defaultLabel,
      reason: opts.reason,
      sceneJson: json,
      codePanelJson: room.codePanel ? JSON.stringify(room.codePanel) : null,
      elementCount,
      revision: room.revision,
      createdById: opts.createdById ?? null,
    },
    select: {
      id: true,
      boardId: true,
      label: true,
      reason: true,
      elementCount: true,
      revision: true,
      createdAt: true,
      createdBy: { select: { id: true, fullName: true } },
    },
  });

  // Prune oldest auto snapshots beyond cap
  if (opts.reason === "auto") {
    const autos = await prisma.whiteboardSnapshot.findMany({
      where: { boardId, reason: "auto" },
      orderBy: { createdAt: "desc" },
      skip: MAX_AUTO_SNAPSHOTS,
      select: { id: true },
    });
    if (autos.length > 0) {
      await prisma.whiteboardSnapshot.deleteMany({ where: { id: { in: autos.map((a) => a.id) } } });
    }
  }
  const excess = await prisma.whiteboardSnapshot.findMany({
    where: { boardId },
    orderBy: { createdAt: "desc" },
    skip: MAX_TOTAL_SNAPSHOTS,
    select: { id: true },
  });
  if (excess.length > 0) {
    await prisma.whiteboardSnapshot.deleteMany({ where: { id: { in: excess.map((e) => e.id) } } });
  }

  broadcastRoom(room, { type: "wb_snapshots_changed", payload: { boardId } });
  return created;
}

export async function restoreWhiteboardSnapshot(
  boardId: string,
  snapId: string,
  actor: { userId: string; fullName: string },
): Promise<{ ok: true; revision: number } | { ok: false; status: number; error: string }> {
  const snap = await prisma.whiteboardSnapshot.findFirst({ where: { id: snapId, boardId } });
  if (!snap) return { ok: false, status: 404, error: "Không tìm thấy mốc lịch sử." };
  const room = await loadOrGetRoom(boardId);
  if (!room) return { ok: false, status: 404, error: "Không tìm thấy bảng." };

  // Save current state as safety checkpoint before overwriting
  if (countVisibleElements(room.elements) > 0) {
    await createWhiteboardSnapshot(boardId, {
      label: `Trước khi khôi phục · ${formatVnClock()}`,
      reason: "before_restore",
      createdById: actor.userId,
    });
  }

  await flushReplayEvents(room);
  const parsed = safeParseJson<{ elements?: any[]; appState?: any; files?: Record<string, WhiteboardFileMeta> }>(
    snap.sceneJson,
    { elements: [], appState: {}, files: {} },
  );
  room.elements.clear();
  const restoredList: any[] = [];
  if (Array.isArray(parsed.elements)) {
    for (const el of parsed.elements) {
      if (el && typeof el.id === "string" && !el.isDeleted) {
        room.elements.set(el.id, el);
        restoredList.push(el);
      }
    }
  }
  room.appState = sanitizeAppState(parsed.appState);
  room.files = parsed.files && typeof parsed.files === "object" ? { ...parsed.files } : {};
  if (snap.codePanelJson !== undefined) {
    room.codePanel = safeParseJson<WhiteboardCodePanel | null>(snap.codePanelJson, null);
    room.dirtyCode = true;
  }
  room.revision += 1;
  room.dirtyScene = true;
  room.changesSinceAutoSnapshot = 0;
  await persistRoom(room);
  await appendEventRow(room, "restore", restoredList, { id: actor.userId, name: actor.fullName });

  broadcastRoom(room, {
    type: "wb_scene_sync_required",
    payload: { boardId, revision: room.revision, replace: true, senderId: actor.userId },
  });
  return { ok: true, revision: room.revision };
}

export async function flushAllWhiteboards(): Promise<void> {
  const tasks: Promise<void>[] = [];
  for (const room of rooms.values()) {
    if (room.saveTimer) {
      clearTimeout(room.saveTimer);
      room.saveTimer = null;
    }
    tasks.push(flushReplayEvents(room));
    if (room.dirtyScene || room.dirtyCode || room.dirtyProblem) {
      tasks.push(persistRoom(room));
    }
  }
  await Promise.allSettled(tasks);
}

/** Delete whiteboard upload files older than 7 days not referenced by any board or snapshot. */
export async function cleanupOrphanWhiteboardFiles(): Promise<{ removed: number }> {
  let removed = 0;
  const maxAgeMs = 7 * 24 * 3600_000;
  const now = Date.now();
  try {
    if (!fs.existsSync(WHITEBOARD_UPLOADS_ROOT)) return { removed: 0 };
    const entries = await fs.promises.readdir(WHITEBOARD_UPLOADS_ROOT, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const boardId = entry.name;
      const dir = path.join(WHITEBOARD_UPLOADS_ROOT, boardId);
      const board = await prisma.whiteboard.findUnique({ where: { id: boardId }, select: { sceneJson: true } });
      if (!board) {
        // Board no longer exists -> remove orphan folder
        const stat = await fs.promises.stat(dir).catch(() => null);
        if (stat && now - stat.mtimeMs > maxAgeMs) {
          await fs.promises.rm(dir, { recursive: true, force: true }).catch(() => {});
          removed += 1;
        }
        continue;
      }
      const snaps = await prisma.whiteboardSnapshot.findMany({ where: { boardId }, select: { sceneJson: true } });
      const referenced = new Set<string>();
      const collect = (raw: string) => {
        const parsed = safeParseJson<{ files?: Record<string, { url?: string }> }>(raw, {});
        if (parsed.files) {
          for (const meta of Object.values(parsed.files)) {
            if (typeof meta?.url === "string") referenced.add(path.basename(meta.url));
          }
        }
      };
      collect(board.sceneJson);
      for (const s of snaps) collect(s.sceneJson);
      const live = rooms.get(boardId);
      if (live) {
        for (const meta of Object.values(live.files)) referenced.add(path.basename(meta.url));
      }

      const files = await fs.promises.readdir(dir);
      for (const fn of files) {
        if (fn.startsWith("thumb.")) continue;
        if (referenced.has(fn)) continue;
        const fp = path.join(dir, fn);
        const st = await fs.promises.stat(fp).catch(() => null);
        if (st && st.isFile() && now - st.mtimeMs > maxAgeMs) {
          await fs.promises.unlink(fp).catch(() => {});
          removed += 1;
        }
      }
    }
  } catch (err) {
    console.warn("[whiteboard] orphan cleanup warning:", err);
  }
  return { removed };
}

function sweepStaleParticipants() {
  const cutoff = Date.now() - PARTICIPANT_TTL_MS;
  for (const room of rooms.values()) {
    let changed = false;
    for (const [userId, p] of room.participants) {
      if (p.lastSeenAt < cutoff) {
        room.participants.delete(userId);
        changed = true;
        if (room.presenterId === userId) {
          room.presenterId = pickNextPresenter(room);
        }
        broadcastRoom(room, { type: "wb_cursor_remove", payload: { boardId: room.boardId, userId } });
      }
    }
    if (changed) {
      broadcastPresence(room);
      scheduleEvictIfEmpty(room);
    }
  }
}

function pickNextPresenter(room: LiveWhiteboardRoom): string | null {
  for (const p of room.participants.values()) {
    if (p.isStaff) return p.userId;
  }
  return null;
}

// ── Public queries/helpers for REST routes ──

export function getWhiteboardOnlineCount(boardId: string): number {
  const room = rooms.get(boardId);
  if (!room) return 0;
  const cutoff = Date.now() - PARTICIPANT_TTL_MS;
  let count = 0;
  for (const p of room.participants.values()) {
    if (p.lastSeenAt >= cutoff) count += 1;
  }
  return count;
}

export function getWhiteboardLiveSnapshot(boardId: string, userId: string, role: string) {
  const room = rooms.get(boardId);
  if (!room) return null;
  const staff = isStaff(role);
  const meta = serializeRoomMeta(room, staff);
  const rawVote = room.poll?.votes?.[userId];
  const myVote = rawVote !== undefined ? (typeof rawVote === "number" ? rawVote : rawVote.optionIndex) : null;
  return {
    ...meta,
    elements: [...room.elements.values()].filter((e) => !e?.isDeleted),
    appState: room.appState,
    files: room.files,
    codePanel: room.codePanel,
    myVote,
  };
}

export async function canUserEditWhiteboard(user: { userId: string; role: string }, boardId: string): Promise<boolean> {
  const access = await checkWhiteboardAccess(user, boardId);
  if (!access.allowed) return false;
  const room = rooms.get(boardId);
  if (room) return canUserDraw(room, user.userId, user.role);
  const row = await prisma.whiteboard.findUnique({
    where: { id: boardId },
    select: { status: true, allowAllDraw: true, isPersonal: true, ownerId: true },
  });
  if (!row) return false;
  if (row.isPersonal) return row.ownerId === user.userId;
  if (isStaff(user.role)) return true;
  return row.status === "live" && row.allowAllDraw;
}

export async function canUserManageWhiteboard(user: { userId: string; role: string }, boardId: string): Promise<boolean> {
  const row = await prisma.whiteboard.findUnique({
    where: { id: boardId },
    select: { isPersonal: true, ownerId: true },
  });
  if (!row) return false;
  if (row.isPersonal) return row.ownerId === user.userId;
  return isStaff(user.role);
}

export async function applySceneFromHttp(
  boardId: string,
  user: { userId: string; role: string },
  payload: { elements?: unknown[]; appState?: any; files?: Record<string, WhiteboardFileMeta>; replace?: boolean; senderClientId?: string },
): Promise<{ ok: true; revision: number; elementCount: number } | { ok: false; status: number; error: string }> {
  const access = await checkWhiteboardAccess(user, boardId);
  if (!access.allowed) return { ok: false, status: access.status, error: access.error };
  const room = await loadOrGetRoom(boardId);
  if (!room) return { ok: false, status: 404, error: "Không tìm thấy bảng." };
  if (!canUserDraw(room, user.userId, user.role)) {
    return { ok: false, status: 403, error: "Bạn chưa có quyền vẽ trên bảng này." };
  }
  const staff = isStaff(user.role);
  if (payload.replace && canUserManage(room, user.userId, user.role)) {
    room.elements.clear();
  }
  const profile = deps ? await deps.resolveUserProfile(user.userId) : null;
  if (Array.isArray(payload.elements)) {
    const { accepted } = mergeElements(room.elements, payload.elements, {
      userId: user.userId,
      fullName: profile?.fullName || "Người dùng",
      isStaff: staff || isPersonalOwner(room, user.userId),
      lockStaffElements: room.lockStaffElements,
    });
    if (accepted.length > 0) {
      room.changesSinceAutoSnapshot += accepted.length;
      queueReplayElements(room, accepted, { id: user.userId, name: profile?.fullName || "Người dùng" });
    }
  }
  if (payload.appState) {
    room.appState = { ...room.appState, ...sanitizeAppState(payload.appState) };
  }
  if (payload.files && typeof payload.files === "object") {
    for (const [fid, meta] of Object.entries(payload.files)) {
      if (meta && typeof meta.url === "string" && meta.url.startsWith("/uploads/whiteboards/")) {
        room.files[fid] = meta;
      }
    }
  }
  room.revision += 1;
  room.dirtyScene = true;
  await persistRoom(room);

  broadcastRoom(room, {
    type: "wb_scene_sync_required",
    payload: {
      boardId: room.boardId,
      revision: room.revision,
      senderId: user.userId,
      senderClientId: payload.senderClientId ?? null,
    },
  });
  return { ok: true, revision: room.revision, elementCount: countVisibleElements(room.elements) };
}

export async function registerWhiteboardFile(boardId: string, file: WhiteboardFileMeta): Promise<void> {
  const room = await loadOrGetRoom(boardId);
  if (!room) return;
  room.files[file.id] = file;
  room.dirtyScene = true;
  scheduleSave(room);
  broadcastRoom(room, { type: "wb_file_added", payload: { boardId, file } });
}

export function syncWhiteboardMetadataUpdate(
  boardId: string,
  patch: {
    title?: string;
    status?: string;
    allowAllDraw?: boolean;
    lockStaffElements?: boolean;
    accessMode?: string;
    accessPinHash?: string | null;
    thumbnailUrl?: string | null;
  },
) {
  if (patch.accessPinHash !== undefined) {
    pinUnlocks.delete(boardId);
  }
  const room = rooms.get(boardId);
  if (room) {
    if (typeof patch.status === "string") room.status = patch.status;
    if (typeof patch.accessMode === "string") room.accessMode = patch.accessMode;
    if (patch.accessPinHash !== undefined) {
      room.accessPinHash = patch.accessPinHash;
      room.unlockedUsers.clear();
      pinUnlocks.delete(boardId);
    }
    if (typeof patch.lockStaffElements === "boolean") room.lockStaffElements = patch.lockStaffElements;
    if (typeof patch.allowAllDraw === "boolean") {
      room.allowAllDraw = room.isPersonal ? false : patch.allowAllDraw;
      for (const p of room.participants.values()) {
        p.canDraw = canUserDraw(room, p.userId, p.role);
      }
    }
    if (typeof patch.allowAllDraw === "boolean" || typeof patch.lockStaffElements === "boolean") {
      broadcastPresence(room);
    }
    broadcastRoom(room, {
      type: "wb_meta_updated",
      payload: {
        boardId,
        title: patch.title,
        status: patch.status,
        allowAllDraw: patch.allowAllDraw,
        lockStaffElements: patch.lockStaffElements,
        accessMode: patch.accessMode,
      },
    });
  }
  if (!room?.isPersonal) notifyListChanged(boardId);
}

export async function updateCodePanelFromHttp(boardId: string, panel: WhiteboardCodePanel) {
  const room = rooms.get(boardId);
  if (room) {
    room.codePanel = panel;
    room.dirtyCode = true;
    await persistRoom(room);
    broadcastRoom(room, { type: "wb_code_panel", payload: { boardId, panel, senderId: "http" } });
  } else {
    await prisma.whiteboard.update({
      where: { id: boardId },
      data: { codePanelJson: JSON.stringify(panel), lastActiveAt: new Date() },
      select: { id: true },
    });
  }
}

export function handleWhiteboardDeleted(boardId: string) {
  const room = rooms.get(boardId);
  const wasPersonal = Boolean(room?.isPersonal);
  pinUnlocks.delete(boardId);
  if (room) {
    if (room.saveTimer) clearTimeout(room.saveTimer);
    if (room.evictTimer) clearTimeout(room.evictTimer);
    if (room.eventFlushTimer) clearTimeout(room.eventFlushTimer);
    broadcastRoom(room, { type: "wb_deleted", payload: { boardId } });
    rooms.delete(boardId);
  }
  if (!wasPersonal) notifyListChanged(boardId);
}

export function broadcastWhiteboardLiveBanner(
  board: { id: string; title: string; hostName: string; courseTitle?: string | null },
  studentIds?: string[],
) {
  if (!deps) return;
  const msg: WhiteboardWSMessage = { type: "wb_live_banner", payload: board };
  if (studentIds && studentIds.length > 0) deps.sendToUsers(studentIds, msg);
  else deps.broadcastToAll(msg);
  notifyListChanged(board.id);
}

export function removeUserFromAllWhiteboards(userId: string) {
  for (const room of rooms.values()) {
    if (!room.participants.delete(userId)) continue;
    if (room.presenterId === userId) {
      room.presenterId = pickNextPresenter(room);
      if (room.spotlight?.presenterId === userId) {
        room.spotlight = null;
        broadcastRoom(room, { type: "wb_spotlight", payload: { boardId: room.boardId, spotlight: null } });
      }
    }
    broadcastRoom(room, { type: "wb_cursor_remove", payload: { boardId: room.boardId, userId } });
    broadcastPresence(room);
    if (room.participants.size === 0) {
      void Promise.allSettled([flushReplayEvents(room), persistRoom(room)]);
      scheduleEvictIfEmpty(room);
    }
  }
}

// ── Realtime message dispatcher ──

export async function handleWhiteboardMessage(user: JwtPayload, msg: WhiteboardWSMessage): Promise<boolean> {
  if (!msg.type.startsWith("wb_") || !deps) return false;
  const payload = msg.payload && typeof msg.payload === "object" ? msg.payload : {};
  const boardId = typeof payload.boardId === "string" ? payload.boardId : "";
  if (!boardId) return true;

  const staff = isStaff(user.role);

  switch (msg.type) {
    case "wb_join": {
      const access = await checkWhiteboardAccess(user, boardId);
      if (!access.allowed) {
        deps.sendToUser(user.userId, { type: "wb_error", payload: { boardId, message: access.error, requiresPin: access.requiresPin } });
        return true;
      }
      const room = await loadOrGetRoom(boardId);
      if (!room) {
        deps.sendToUser(user.userId, { type: "wb_error", payload: { boardId, message: "Bảng không tồn tại." } });
        return true;
      }
      const profile = await deps.resolveUserProfile(user.userId);
      const now = Date.now();
      const prev = room.participants.get(user.userId);
      room.participants.set(user.userId, {
        userId: user.userId,
        fullName: profile.fullName,
        realName: profile.realName,
        nickname: profile.nickname,
        role: profile.role,
        avatarUrl: profile.avatarUrl,
        isStaff: staff,
        canDraw: canUserDraw(room, user.userId, profile.role),
        handRaised: prev?.handRaised ?? false,
        handReason: prev?.handReason ?? null,
        handRaisedAt: prev?.handRaisedAt ?? null,
        lastSeenAt: now,
        joinedAt: prev?.joinedAt ?? now,
      });
      if (staff && !room.presenterId && !room.isPersonal) {
        room.presenterId = user.userId;
      }
      const rawVote = room.poll?.votes?.[user.userId];
      deps.sendToUser(user.userId, {
        type: "wb_joined",
        payload: {
          ...serializeRoomMeta(room, staff),
          myVote: rawVote !== undefined ? (typeof rawVote === "number" ? rawVote : rawVote.optionIndex) : null,
          codePanel: room.codePanel,
          files: room.files,
        },
      });
      broadcastPresence(room);
      return true;
    }

    case "wb_leave": {
      const room = rooms.get(boardId);
      if (!room) return true;
      if (room.participants.delete(user.userId)) {
        if (room.presenterId === user.userId) {
          room.presenterId = pickNextPresenter(room);
          if (room.spotlight?.presenterId === user.userId) {
            room.spotlight = null;
            broadcastRoom(room, { type: "wb_spotlight", payload: { boardId, spotlight: null } });
          }
        }
        broadcastRoom(room, { type: "wb_cursor_remove", payload: { boardId, userId: user.userId } });
        broadcastPresence(room);
        if (room.participants.size === 0) {
          void Promise.allSettled([flushReplayEvents(room), persistRoom(room)]);
          scheduleEvictIfEmpty(room);
        }
      }
      return true;
    }

    case "wb_ping": {
      const room = rooms.get(boardId);
      if (!room) return true;
      const p = room.participants.get(user.userId);
      if (p) p.lastSeenAt = Date.now();
      return true;
    }

    case "wb_scene_delta": {
      const room = rooms.get(boardId) ?? (await loadOrGetRoom(boardId));
      if (!room) return true;
      const p = room.participants.get(user.userId);
      if (p) {
        p.lastSeenAt = Date.now();
      } else {
        const access = await checkWhiteboardAccess(user, boardId);
        if (!access.allowed) {
          deps.sendToUser(user.userId, { type: "wb_error", payload: { boardId, message: access.error, requiresPin: access.requiresPin } });
          return true;
        }
      }
      if (!canUserDraw(room, user.userId, user.role)) return true;

      const actorName = p?.fullName || (await deps.resolveUserProfile(user.userId)).fullName;
      const incoming = Array.isArray(payload.elements) ? payload.elements : [];
      const { accepted, rejectedAuthoritative } = mergeElements(room.elements, incoming, {
        userId: user.userId,
        fullName: actorName,
        isStaff: staff || isPersonalOwner(room, user.userId),
        lockStaffElements: room.lockStaffElements,
      });

      // Push authoritative staff elements back to the student who tried to modify/delete them
      if (rejectedAuthoritative.length > 0) {
        deps.sendToUser(user.userId, {
          type: "wb_scene_delta",
          payload: {
            boardId,
            elements: rejectedAuthoritative,
            revision: room.revision,
            senderId: "server",
            senderClientId: null,
            protectedRevert: true,
          },
        });
      }

      const nextAppState = payload.appState ? sanitizeAppState(payload.appState) : null;
      let appStateChanged = false;
      if (nextAppState && Object.keys(nextAppState).length > 0) {
        for (const [k, v] of Object.entries(nextAppState)) {
          if ((room.appState as any)[k] !== v) {
            (room.appState as any)[k] = v;
            appStateChanged = true;
          }
        }
      }
      if (accepted.length === 0 && !appStateChanged) return true;

      room.revision += 1;
      room.dirtyScene = true;
      room.changesSinceAutoSnapshot += accepted.length;
      if (accepted.length > 0) {
        const isFinal = payload.isFinal !== false;
        queueReplayElements(room, accepted, { id: user.userId, name: actorName }, isFinal);
      }
      scheduleSave(room);

      broadcastRoom(room, {
        type: "wb_scene_delta",
        payload: {
          boardId,
          elements: accepted,
          appState: appStateChanged ? nextAppState : undefined,
          revision: room.revision,
          senderId: user.userId,
          senderClientId: typeof payload.senderClientId === "string" ? payload.senderClientId : null,
        },
      });
      return true;
    }

    case "wb_delete_by_author": {
      if (!staff) return true;
      const room = rooms.get(boardId) ?? (await loadOrGetRoom(boardId));
      if (!room || room.isPersonal) return true;
      const targetUserId = typeof payload.userId === "string" ? payload.userId : "";
      if (!targetUserId) return true;
      const deleted: any[] = [];
      const now = Date.now();
      for (const [id, el] of room.elements) {
        if (!el || el.isDeleted) continue;
        if (el.customData?.wbAuthor?.id === targetUserId) {
          const tomb = {
            ...el,
            isDeleted: true,
            version: (el.version ?? 0) + 1,
            versionNonce: Math.floor(Math.random() * 2_000_000_000),
            updated: now,
          };
          room.elements.set(id, tomb);
          deleted.push(tomb);
        }
      }
      if (deleted.length === 0) return true;
      room.revision += 1;
      room.dirtyScene = true;
      const actor = room.participants.get(user.userId);
      queueReplayElements(room, deleted, { id: user.userId, name: actor?.fullName || "Giáo viên" });
      scheduleSave(room);
      broadcastRoom(room, {
        type: "wb_scene_delta",
        payload: { boardId, elements: deleted, revision: room.revision, senderId: user.userId, senderClientId: null },
      });
      return true;
    }

    case "wb_cursor": {
      const room = rooms.get(boardId);
      if (!room || room.isPersonal) return true;
      const p = room.participants.get(user.userId);
      if (!p) return true;
      p.lastSeenAt = Date.now();
      if (!canUserDraw(room, user.userId, user.role)) return true;
      const now = Date.now();
      const prevAt = room.lastBroadcastCursorAt.get(user.userId) ?? 0;
      if (now - prevAt < 35) return true;
      room.lastBroadcastCursorAt.set(user.userId, now);

      const x = Number(payload.x);
      const y = Number(payload.y);
      if (!Number.isFinite(x) || !Number.isFinite(y)) return true;
      broadcastRoom(room, {
        type: "wb_cursor",
        payload: {
          boardId,
          userId: user.userId,
          username: p.fullName,
          isStaff: p.isStaff,
          x,
          y,
          tool: payload.tool === "laser" ? "laser" : "pointer",
          button: payload.button === "down" ? "down" : "up",
          senderClientId: typeof payload.senderClientId === "string" ? payload.senderClientId : null,
        },
      });
      return true;
    }

    case "wb_spotlight": {
      if (!staff) return true;
      const room = rooms.get(boardId);
      if (!room || room.isPersonal) return true;
      const active = Boolean(payload.active);
      if (!active) {
        room.spotlight = null;
        broadcastRoom(room, { type: "wb_spotlight", payload: { boardId, spotlight: null } });
        return true;
      }
      const now = Date.now();
      if (now - room.lastBroadcastSpotlightAt < 35) return true;
      room.lastBroadcastSpotlightAt = now;
      const x = Number(payload.x);
      const y = Number(payload.y);
      if (!Number.isFinite(x) || !Number.isFinite(y)) return true;
      const radius = Math.max(80, Math.min(480, Math.round(Number(payload.radius) || 190)));
      room.spotlight = { active: true, x, y, radius, presenterId: user.userId };
      broadcastRoom(room, {
        type: "wb_spotlight",
        payload: {
          boardId,
          spotlight: room.spotlight,
          senderClientId: typeof payload.senderClientId === "string" ? payload.senderClientId : null,
        },
      });
      return true;
    }

    case "wb_viewport": {
      if (!staff) return true;
      const room = rooms.get(boardId);
      if (!room || room.isPersonal) return true;
      const p = room.participants.get(user.userId);
      if (p) p.lastSeenAt = Date.now();
      if (room.presenterId && room.presenterId !== user.userId && !payload.force) return true;
      const scrollX = Number(payload.scrollX);
      const scrollY = Number(payload.scrollY);
      const zoom = Number(payload.zoom);
      const width = Number(payload.width);
      const height = Number(payload.height);
      if (![scrollX, scrollY, zoom, width, height].every(Number.isFinite) || zoom <= 0 || width <= 0 || height <= 0) {
        return true;
      }
      room.presenterId = user.userId;
      room.viewportSeq += 1;
      room.viewport = {
        scrollX,
        scrollY,
        zoom,
        width,
        height,
        presenterId: user.userId,
        presenterName: p?.fullName || "Giáo viên",
        seq: room.viewportSeq,
      };
      broadcastRoom(room, {
        type: "wb_viewport",
        payload: {
          boardId,
          viewport: room.viewport,
          summon: Boolean(payload.summon),
          senderClientId: typeof payload.senderClientId === "string" ? payload.senderClientId : null,
        },
      });
      return true;
    }

    case "wb_set_presenter": {
      if (!staff) return true;
      const room = rooms.get(boardId);
      if (!room) return true;
      room.presenterId = user.userId;
      broadcastPresence(room);
      return true;
    }

    case "wb_lock_follow": {
      if (!staff) return true;
      const room = rooms.get(boardId);
      if (!room) return true;
      room.lockFollow = Boolean(payload.locked);
      broadcastPresence(room);
      if (room.lockFollow && room.viewport) {
        broadcastRoom(room, {
          type: "wb_viewport",
          payload: { boardId, viewport: room.viewport, summon: true, senderClientId: payload.senderClientId ?? null },
        });
      }
      return true;
    }

    case "wb_toggle_editor": {
      if (!staff) return true;
      const room = rooms.get(boardId);
      if (!room || room.isPersonal) return true;
      const targetUserId = typeof payload.userId === "string" ? payload.userId : "";
      if (!targetUserId) return true;
      const allow = Boolean(payload.allow);
      if (allow) room.editors.add(targetUserId);
      else room.editors.delete(targetUserId);
      const target = room.participants.get(targetUserId);
      if (target) {
        target.canDraw = canUserDraw(room, target.userId, target.role);
        if (allow) {
          target.handRaised = false;
          target.handReason = null;
          target.handRaisedAt = null;
        }
      }
      broadcastPresence(room);
      if (!allow) {
        broadcastRoom(room, { type: "wb_cursor_remove", payload: { boardId, userId: targetUserId } });
      }
      return true;
    }

    case "wb_hand": {
      const room = rooms.get(boardId);
      if (!room || room.isPersonal) return true;
      const p = room.participants.get(user.userId);
      if (!p) return true;
      const raised = Boolean(payload.raised);
      const reason: HandRaiseReason = payload.reason === "draw" ? "draw" : "question";
      const wasRaised = p.handRaised;
      p.handRaised = raised;
      p.handReason = raised ? reason : null;
      p.handRaisedAt = raised ? Date.now() : null;
      p.lastSeenAt = Date.now();
      broadcastPresence(room);
      if (raised && !wasRaised) {
        broadcastRoomStaff(room, {
          type: "wb_hand_alert",
          payload: { boardId, userId: user.userId, fullName: p.fullName, reason },
        });
      }
      return true;
    }

    case "wb_lower_all_hands": {
      if (!staff) return true;
      const room = rooms.get(boardId);
      if (!room) return true;
      for (const p of room.participants.values()) {
        p.handRaised = false;
        p.handReason = null;
        p.handRaisedAt = null;
      }
      broadcastPresence(room);
      return true;
    }

    case "wb_reaction": {
      const room = rooms.get(boardId);
      if (!room || room.isPersonal) return true;
      const p = room.participants.get(user.userId);
      if (!p) return true;
      const emoji = typeof payload.emoji === "string" ? payload.emoji : "";
      if (!ALLOWED_REACTIONS.has(emoji)) return true;
      const now = Date.now();
      const prevAt = room.lastReactionAt.get(user.userId) ?? 0;
      if (now - prevAt < REACTION_COOLDOWN_MS) return true;
      room.lastReactionAt.set(user.userId, now);
      broadcastRoom(room, {
        type: "wb_reaction",
        payload: {
          boardId,
          id: `${now}-${Math.random().toString(36).slice(2, 7)}`,
          emoji,
          userId: user.userId,
          username: p.fullName,
        },
      });
      return true;
    }

    case "wb_curtain": {
      if (!staff) return true;
      const room = rooms.get(boardId);
      if (!room) return true;
      room.curtain = Boolean(payload.active);
      broadcastRoom(room, { type: "wb_curtain", payload: { boardId, active: room.curtain } });
      return true;
    }

    case "wb_clear": {
      const room = rooms.get(boardId) ?? (await loadOrGetRoom(boardId));
      if (!room) return true;
      if (!canUserManage(room, user.userId, user.role)) return true;
      // Automatic safety snapshot before wiping a non-empty board
      if (countVisibleElements(room.elements) > 0) {
        await createWhiteboardSnapshot(boardId, {
          label: `Trước khi xóa bảng · ${formatVnClock()}`,
          reason: "before_clear",
          createdById: user.userId,
        });
      }
      await flushReplayEvents(room);
      room.elements.clear();
      room.revision += 1;
      room.dirtyScene = true;
      room.changesSinceAutoSnapshot = 0;
      await persistRoom(room);
      const actor = room.participants.get(user.userId);
      await appendEventRow(room, "clear", [], { id: user.userId, name: actor?.fullName || "Giáo viên" });
      broadcastRoom(room, {
        type: "wb_cleared",
        payload: { boardId, revision: room.revision, senderId: user.userId },
      });
      return true;
    }

    case "wb_timer": {
      if (!staff) return true;
      const room = rooms.get(boardId);
      if (!room) return true;
      const action = payload.action;
      if (action === "clear") {
        room.timer = null;
      } else if (action === "start") {
        const seconds = Math.max(5, Math.min(4 * 3600, Math.round(Number(payload.seconds) || 300)));
        const label = typeof payload.label === "string" ? payload.label.trim().slice(0, 80) : "";
        room.timer = {
          durationSec: seconds,
          remainingSec: seconds,
          endAt: Date.now() + seconds * 1000,
          running: true,
          label,
        };
      } else if (action === "pause" && room.timer?.running && room.timer.endAt) {
        room.timer = {
          ...room.timer,
          remainingSec: Math.max(0, Math.ceil((room.timer.endAt - Date.now()) / 1000)),
          endAt: null,
          running: false,
        };
      } else if (action === "resume" && room.timer && !room.timer.running && room.timer.remainingSec > 0) {
        room.timer = {
          ...room.timer,
          endAt: Date.now() + room.timer.remainingSec * 1000,
          running: true,
        };
      }
      broadcastRoom(room, { type: "wb_timer", payload: { boardId, timer: room.timer } });
      return true;
    }

    case "wb_poll_create": {
      if (!staff) return true;
      const room = rooms.get(boardId);
      if (!room) return true;
      const question = typeof payload.question === "string" ? payload.question.trim().slice(0, 200) : "";
      const options = Array.isArray(payload.options)
        ? payload.options
            .map((o: unknown) => (typeof o === "string" ? o.trim().slice(0, 100) : ""))
            .filter(Boolean)
            .slice(0, 6)
        : [];
      if (!question || options.length < 2) return true;
      if (room.poll) {
        room.poll.open = false;
        room.poll.closedAt = Date.now();
        room.pollHistory = [room.poll, ...room.pollHistory].slice(0, 20);
      }
      room.poll = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        question,
        options,
        anonymous: Boolean(payload.anonymous),
        votes: {},
        open: true,
        createdAt: Date.now(),
      };
      broadcastRoom(room, {
        type: "wb_poll",
        payload: {
          boardId,
          poll: serializePoll(room.poll, false),
          pollHistory: room.pollHistory.map((h) => serializePoll(h, false)),
          resetVote: true,
        },
      });
      broadcastRoomStaff(room, {
        type: "wb_poll_detail",
        payload: {
          boardId,
          poll: serializePoll(room.poll, true),
          pollHistory: room.pollHistory.map((h) => serializePoll(h, true)),
        },
      });
      return true;
    }

    case "wb_poll_vote": {
      const room = rooms.get(boardId);
      if (!room || !room.poll || !room.poll.open) return true;
      const idx = Number(payload.optionIndex);
      if (!Number.isInteger(idx) || idx < 0 || idx >= room.poll.options.length) return true;
      const p = room.participants.get(user.userId);
      room.poll.votes[user.userId] = { optionIndex: idx, name: p?.fullName || "Học viên" };
      broadcastRoom(room, { type: "wb_poll", payload: { boardId, poll: serializePoll(room.poll, false) } });
      if (!room.poll.anonymous) {
        broadcastRoomStaff(room, { type: "wb_poll_detail", payload: { boardId, poll: serializePoll(room.poll, true) } });
      }
      return true;
    }

    case "wb_poll_close": {
      if (!staff) return true;
      const room = rooms.get(boardId);
      if (!room || !room.poll) return true;
      if (payload.clear) {
        room.poll.open = false;
        room.poll.closedAt = Date.now();
        if (!room.pollHistory.some((h) => h.id === room.poll!.id)) {
          room.pollHistory = [room.poll, ...room.pollHistory].slice(0, 20);
        }
        room.poll = null;
      } else {
        room.poll.open = false;
        room.poll.closedAt = Date.now();
      }
      broadcastRoom(room, {
        type: "wb_poll",
        payload: {
          boardId,
          poll: serializePoll(room.poll, false),
          pollHistory: room.pollHistory.map((h) => serializePoll(h, false)),
        },
      });
      broadcastRoomStaff(room, {
        type: "wb_poll_detail",
        payload: {
          boardId,
          poll: serializePoll(room.poll, true),
          pollHistory: room.pollHistory.map((h) => serializePoll(h, true)),
        },
      });
      return true;
    }

    case "wb_code_panel": {
      const room = rooms.get(boardId) ?? (await loadOrGetRoom(boardId));
      if (!room) return true;
      const canManage = canUserManage(room, user.userId, user.role);
      const canEditCode = canManage || (Boolean(room.codePanel?.allowStudentEdit) && canUserDraw(room, user.userId, user.role));
      if (!canEditCode) return true;
      const next = payload.panel;
      if (!next || typeof next !== "object") return true;
      const p = room.participants.get(user.userId);
      const prev = room.codePanel ?? {
        open: false,
        language: "cpp" as const,
        code: "",
        stdin: "",
        title: "main.cpp",
        updatedAt: Date.now(),
      };
      room.codePanel = {
        open: canManage && typeof next.open === "boolean" ? next.open : prev.open,
        language: next.language === "python" ? "python" : next.language === "cpp" ? "cpp" : prev.language,
        code: typeof next.code === "string" ? next.code.slice(0, 30_000) : prev.code,
        stdin: typeof next.stdin === "string" ? next.stdin.slice(0, 8_000) : prev.stdin,
        title: typeof next.title === "string" ? next.title.trim().slice(0, 80) || prev.title : prev.title,
        output: typeof next.output === "string" ? next.output.slice(0, 15_000) : prev.output,
        stderr: typeof next.stderr === "string" ? next.stderr.slice(0, 10_000) : prev.stderr,
        status: typeof next.status === "string" ? next.status.slice(0, 40) : prev.status,
        durationMs: typeof next.durationMs === "number" ? next.durationMs : next.durationMs === null ? null : prev.durationMs,
        allowStudentEdit: canManage && typeof next.allowStudentEdit === "boolean" ? next.allowStudentEdit : prev.allowStudentEdit,
        updatedBy: p?.fullName || prev.updatedBy,
        updatedAt: Date.now(),
      };
      room.dirtyCode = true;
      scheduleSave(room);
      broadcastRoom(room, {
        type: "wb_code_panel",
        payload: {
          boardId,
          panel: room.codePanel,
          senderId: user.userId,
          senderClientId: typeof payload.senderClientId === "string" ? payload.senderClientId : null,
        },
      });
      return true;
    }

    case "wb_pin_problem": {
      const room = rooms.get(boardId) ?? (await loadOrGetRoom(boardId));
      if (!room || !canUserManage(room, user.userId, user.role)) return true;
      if (!payload.problem) {
        room.activeProblem = null;
      } else {
        const pid = typeof payload.problem.id === "string" ? payload.problem.id : "";
        const prob = pid
          ? await prisma.problem.findUnique({ where: { id: pid }, select: { id: true, title: true, difficulty: true } })
          : null;
        if (!prob) return true;
        room.activeProblem = prob;
      }
      room.dirtyProblem = true;
      scheduleSave(room);
      broadcastRoom(room, { type: "wb_pin_problem", payload: { boardId, problem: room.activeProblem } });
      return true;
    }

    default:
      return true;
  }
}
