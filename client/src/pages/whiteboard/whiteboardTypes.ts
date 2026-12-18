export type WhiteboardStatus = "live" | "published" | "draft" | "archived";
export type WhiteboardAccessMode = "all" | "course" | "pin";
export type HandRaiseReason = "question" | "draw";
export type SnapshotReason = "manual" | "auto" | "before_clear" | "before_end" | "before_restore";

export interface WhiteboardCourseRef {
  id: string;
  title: string;
}

export interface WhiteboardOwnerRef {
  id: string;
  fullName: string;
  avatarUrl: string | null;
  role: string;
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

export interface WhiteboardPollView {
  id: string;
  question: string;
  options: string[];
  anonymous?: boolean;
  counts: number[];
  total: number;
  open: boolean;
  createdAt: number;
  closedAt?: number | null;
  /** Staff-only voter names per option (omitted when anonymous) */
  voters?: string[][];
}

export interface WhiteboardSnapshotItem {
  id: string;
  boardId: string;
  label: string;
  reason: SnapshotReason;
  elementCount: number;
  revision: number;
  createdAt: string;
  createdBy: { id: string; fullName: string } | null;
}

export interface WhiteboardSnapshotDetail extends WhiteboardSnapshotItem {
  elements: any[];
  appState: WhiteboardAppState;
  files: Record<string, WhiteboardFileMeta>;
  codePanel: WhiteboardCodePanel | null;
}

export interface WhiteboardEventItem {
  seq: number;
  kind: "delta" | "clear" | "restore";
  elements: any[];
  actorName: string | null;
  createdAt: string;
}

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
  handReason?: HandRaiseReason | null;
  handRaisedAt: number | null;
  lastSeenAt: number;
  joinedAt: number;
}

export interface WhiteboardListItem {
  id: string;
  title: string;
  description: string | null;
  courseId: string | null;
  course: WhiteboardCourseRef | null;
  ownerId: string;
  owner: WhiteboardOwnerRef;
  status: WhiteboardStatus;
  isPersonal: boolean;
  accessMode: WhiteboardAccessMode;
  allowAllDraw: boolean;
  lockStaffElements: boolean;
  thumbnailUrl: string | null;
  elementCount: number;
  snapshotCount?: number;
  revision: number;
  activeProblem: WhiteboardPinnedProblem | null;
  onlineCount: number;
  createdAt: string;
  updatedAt: string;
  lastActiveAt: string;
}

export interface WhiteboardDetail extends Omit<WhiteboardListItem, "elementCount" | "onlineCount" | "snapshotCount"> {
  elements: any[];
  appState: WhiteboardAppState;
  files: Record<string, WhiteboardFileMeta>;
  codePanel: WhiteboardCodePanel | null;
  participants: WhiteboardParticipant[];
  editors: string[];
  presenterId: string | null;
  lockFollow: boolean;
  curtain: boolean;
  spotlight: WhiteboardSpotlight | null;
  viewport: WhiteboardViewport | null;
  timer: WhiteboardTimer | null;
  poll: WhiteboardPollView | null;
  pollHistory: WhiteboardPollView[];
  myVote: number | null;
}

export interface WhiteboardTemplateMeta {
  id: string;
  name: string;
  shortDesc: string;
  badge?: string;
}

export const WHITEBOARD_TEMPLATE_LIST: WhiteboardTemplateMeta[] = [
  { id: "blank", name: "Bảng trắng", shortDesc: "Canvas vô hạn trống, vẽ tự do" },
  { id: "grid", name: "Lưới ô ly", shortDesc: "Có sẵn lưới căn thẳng hình vẽ" },
  { id: "slides", name: "3 Slide bài giảng", shortDesc: "Đề bài · Ý tưởng · Cài đặt & O()", badge: "Dạy học" },
  { id: "array", name: "Mảng 1D & con trỏ", shortDesc: "Ô mảng kèm chỉ số và mũi tên l / r / mid" },
  { id: "dp", name: "Bảng DP / Ma trận", shortDesc: "Lưới 2 chiều có hàng & cột chỉ số" },
  { id: "tree", name: "Cây nhị phân", shortDesc: "Sơ đồ cây 3 tầng sẵn nút & cạnh nối" },
  { id: "graph", name: "Đồ thị có trọng số", shortDesc: "5 đỉnh có trọng số cho BFS/Dijkstra" },
  { id: "compare", name: "So sánh 2 cách làm", shortDesc: "Vét cạn O(n²) vs Tối ưu O(n log n)" },
  { id: "oxy", name: "Hệ trục tọa độ Oxy", shortDesc: "Trục x/y có vạch chia cho hình học" },
  { id: "lined", name: "Giấy kẻ ngang", shortDesc: "Trang vở có dòng kẻ khóa sẵn nền" },
];

export interface FloatingReaction {
  id: string;
  emoji: string;
  username: string;
  leftPct: number;
}

export type BoardSurface = "light" | "warm" | "sage" | "dark" | "chalk";
export type BoardSurfacePref = "auto" | BoardSurface;

export const BOARD_SURFACES: Array<{
  id: BoardSurface;
  label: string;
  desc: string;
  isDark: boolean;
  bg: string;
  ink: string;
  accent: string;
}> = [
  { id: "light", label: "Sáng dịu", desc: "Giấy trắng ngà, đỡ chói mắt", isDark: false, bg: "#faf9f5", ink: "#1c1c1e", accent: "#0064c4" },
  { id: "warm", label: "Giấy ấm", desc: "Sepia lọc ánh sáng xanh", isDark: false, bg: "#f4ecd8", ink: "#1c1b1a", accent: "#005ead" },
  { id: "sage", label: "Xanh dịu mắt", desc: "Nền vở chống lóa khi học lâu", isDark: false, bg: "#e9f2ea", ink: "#1a1c1c", accent: "#047250" },
  { id: "dark", label: "Tối dịu", desc: "Nền than mềm cho ban đêm", isDark: true, bg: "#1c1c1c", ink: "#ccccce", accent: "#5aaaf9" },
  { id: "chalk", label: "Bảng xanh phấn", desc: "Xanh rêu & nét phấn trắng", isDark: true, bg: "#183028", ink: "#d5d9da", accent: "#55bea2" },
];
