export type VizTone = "primary" | "success" | "warning" | "error" | "neutral";

export interface VizPointer {
  label: string;
  tone?: VizTone;
}

export interface VizCell {
  id?: string;
  ptrSlotId?: string;
  value: string | number | null;
  label?: string;
  ptr?: VizPointer | null;
  tone?: VizTone | "done";
  dim?: boolean;
  struck?: boolean;
  /** Reserve fixed bottom lane underneath this square so Police `if` pops up with 0px shift */
  reservePolice?: boolean;
  size?: "sm" | "md";
}

export interface VizRow {
  label?: string;
  labelTone?: VizTone;
  /** Empty spacer tiles before the first tile (e.g. aligning a[1..n] above pref[0..n]) */
  offsetCells?: number;
  cells: VizCell[];
}

export interface VizGridCell {
  id: string;
  r: number;
  c: number;
  value: string | number | null;
  tone?: VizTone | "done";
  dim?: boolean;
  badge?: string;
}

export interface VizGrid {
  rowLabels?: string[];
  colLabels?: string[];
  rows: number;
  cols: number;
  cells: VizGridCell[];
}

export interface VizPtrMove {
  fromId: string;
  toId?: string | null;
  exitDx?: number;
  fromLabel?: string;
  toLabel: string;
  delta: string;
  tone: VizTone;
}

export interface VizPoliceCheck {
  targetId: string;
  cond: string;
  verdict: "pass" | "destroy";
  value: string | number;
  afterPtrMove?: VizPtrMove;
}

export interface VizFlight {
  from: string;
  to: string;
  value: string | number;
  tone?: VizTone;
  delay?: number;
}

export interface VizSwap {
  fromId: string;
  toId: string;
  valFrom: string | number;
  valTo: string | number;
  delay?: number;
}

export interface VizStageSnapshot {
  rows?: VizRow[];
  boxes?: VizCell[];
  grid?: VizGrid;
}

export interface BlockVizStep extends VizStageSnapshot {
  /** 0-based index of currently executing line in `scene.code` */
  line: number;
  chip: string;
  preChip?: string;
  tone?: VizTone;
  text: string;
  vars: Array<[string, string]>;
  preVars?: Array<[string, string]>;
  output?: Array<string | number>;
  done?: boolean;
  /** When true, keep pre-verdict neutral colors until animation arrival / police scan completes */
  deferVerdict?: boolean;
  /** Optional pre-animation snapshot (old pointer position / pre-swap / pre-verdict colors) */
  preState?: VizStageSnapshot;
  policeCheck?: VizPoliceCheck;
  ptrMove?: VizPtrMove;
  flights?: VizFlight[];
  swaps?: VizSwap[];
}

export interface BlockVizScene {
  title: string;
  badge?: string;
  language?: "cpp" | "python";
  code: string[];
  /** Runnable full code snippet for optional "Chạy thử code" button */
  runnableCode?: string;
  hasOutput?: boolean;
  emptyOutputHint?: string;
  steps: BlockVizStep[];
}
