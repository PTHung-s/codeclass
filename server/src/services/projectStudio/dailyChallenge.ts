/**
 * Daily Code Challenge service for CodeClass Project Studio.
 *
 * - 7 rotating daily modifiers (Mon..Sun ICT), each teaching a distinct algorithmic idea
 *   (energy budgeting, mutation hunting, thaw-then-harvest, 2×2 cluster merge, mud avoidance,
 *   starfall treasure hunt, and programmable machine AOE combos).
 * - Deterministic seeded 5×5 / 6×6 `StageDef<GridHarvestCaseConfig>` generated via mulberry32
 *   from `(projectId, dayKey)` so every student in the class solves the exact same board today
 *   and verified replays reconstruct identically without storing giant world snapshots.
 * - Clean student C++ starters (always `using namespace std;`, never qualified standard namespace prefixes).
 */

import { getTodayKey } from "./island";
import type { GridHarvestCaseConfig, GridHarvestCellSpec } from "./rules/gridHarvest";
import type { ApiDocItem, StageDef } from "./types";
import type { WeatherId } from "./weather";

export const DAILY_CHALLENGE_REWARDS = {
  participateCoins: 35,
  threeStarCoins: 65,
  threeStarTokens: 8,
  xp: 20,
} as const;

export type DailyModifierId =
  | "energy-saver"
  | "storm-surge"
  | "frost-thaw"
  | "pumpkin-cluster"
  | "deep-mud"
  | "starfall-hunt"
  | "super-machines";

export interface DailyModifierInfo {
  id: DailyModifierId;
  weekday: number; // 1=Mon..6=Sat, 0=Sun
  name: string;
  emoji: string;
  tagline: string;
  desc: string;
  accent: string;
  weatherId: WeatherId;
  gridSize: 5 | 6;
  rules: string[];
  concepts: string[];
}

export const DAILY_MODIFIERS: DailyModifierInfo[] = [
  {
    id: "energy-saver",
    weekday: 1,
    name: "Tiết Kiệm Sức",
    emoji: "⚡",
    tagline: "Năng lượng siêu tiết kiệm — ưu tiên ô giá trị cao!",
    desc: "Sân 5×5 chỉ có 20 sức. Đừng đi hết mọi ô — hãy quét bảng, chọn đường ngắn nhất gom các ô giá trị lớn và đủ 5 giống cây (+50 điểm)!",
    accent: "#f59e0b",
    weatherId: "sunny",
    gridSize: 5,
    rules: [
      "Sân 5×5 với giới hạn 20 sức (di chuyển 1 ô tốn 1 sức, harvest() tốn 1 sức).",
      "Gom đủ 5 loại nông sản (1..5) để nhận ngay +50 điểm thưởng bộ sưu tập.",
      "Ưu tiên những ô có cell_value(x, y) cao gần vị trí hiện tại.",
    ],
    concepts: ["Mảng 2D", "Tham lam", "Tối ưu năng lượng"],
  },
  {
    id: "storm-surge",
    weekday: 2,
    name: "Bão Tích Điện ×4",
    emoji: "⛈️",
    tagline: "Sấm chớp rạch trời — săn nông sản Tích Điện ×4!",
    desc: "Cơn bão tạo ra 5–6 cây đột biến Tích Điện (×4 giá trị) rải rác trên sân 5×5 kèm vài vũng bùn tốn 2 sức. Kiểm tra cell_mutation(x, y) để săn thưởng lớn!",
    accent: "#eab308",
    weatherId: "storm",
    gridSize: 5,
    rules: [
      "Kiểm tra cell_mutation(x, y) == \"shocked\" để tìm các ô nhân ×4 giá trị.",
      "Một vài ô bùn ướt tốn 2 sức bước vào — đọc cell_cost(x, y) để tính toán.",
      "Tránh đâm vào tảng đá (cell_blocked(x, y)).",
    ],
    concepts: ["Đọc đột biến", "Mảng 2D", "Chọn mục tiêu"],
  },
  {
    id: "frost-thaw",
    weekday: 3,
    name: "Đóng Băng Rã Đông",
    emoji: "❄️",
    tagline: "Sương giá phủ trắng — water() rã đông rồi mới harvest()!",
    desc: "Nhiều cây quý bị Đóng Băng (×3 giá trị). Gọi water() để rã đông (+5 điểm, 1 sức) rồi gọi harvest() ngay để thu trọn giá trị ×3!",
    accent: "#38bdf8",
    weatherId: "frost",
    gridSize: 5,
    rules: [
      "Ô có cell_state(x, y) == \"frozen\" KHÔNG thể harvest() ngay — phải gọi water() trước!",
      "Mỗi lần rã đông thưởng +5 điểm và cây lập tức chín với giá trị ×3.",
      "Cân nhắc khoảng cách để rã đông & gặt nhiều cây băng nhất trong 34 sức.",
    ],
    concepts: ["Điều kiện rẽ nhánh", "Trạng thái ô", "Mảng 2D"],
  },
  {
    id: "pumpkin-cluster",
    weekday: 4,
    name: "Săn Cụm Bí 2×2",
    emoji: "🎃",
    tagline: "Phát hiện cụm Bí Ngô 2×2 để gặt gộp nhân ×3 điểm!",
    desc: "Trên sân 6×6 ẩn giấu 2 cụm Bí Ngô (mã loại #3) xếp vuông 2×2. Chỉ cần đứng vào 1 ô trong cụm và harvest(), cả 4 quả gộp nổ ×3 điểm chỉ tốn 1 sức!",
    accent: "#ea580c",
    weatherId: "sunny",
    gridSize: 6,
    rules: [
      "Khi 4 ô vuông 2×2 cùng là Bí Ngô chín (cell_type == 3), gọi harvest() ở 1 ô sẽ gặt gộp cả 4 ô với hệ số ×3!",
      "Đừng gặt lẻ từng quả Bí nếu làm vỡ hình vuông 2×2.",
      "Gom thêm đủ 5 loại nông sản để cộng thêm +60 điểm bộ sưu tập.",
    ],
    concepts: ["Quét cửa sổ 2×2", "Mảng 2D", "Tối ưu combo"],
  },
  {
    id: "deep-mud",
    weekday: 5,
    name: "Đầm Lầy Bùn Sâu",
    emoji: "🌧️",
    tagline: "Mưa lớn hóa bùn — né ô tốn 2 sức bằng cell_cost(x, y)!",
    desc: "Cơn mưa biến nhiều ô đất thành bùn lầy (cell_cost == 2) nhưng cũng tặng đột biến Ướt Sương (×2). Tính đường khôn khéo né bùn hoặc chỉ bước vào khi phần thưởng xứng đáng!",
    accent: "#0ea5e9",
    weatherId: "rain",
    gridSize: 5,
    rules: [
      "Ô bùn ướt có cell_cost(x, y) == 2 (tốn gấp đôi năng lượng khi bước vào).",
      "Cây Ướt Sương (cell_mutation == \"wet\") nhân ×2 giá trị Xu.",
      "Kiểm tra cell_cost(x, y) và cell_blocked(x, y) trước mỗi bước đi.",
    ],
    concepts: ["Chi phí bước đi", "Tìm đường thông minh", "Mảng 2D"],
  },
  {
    id: "starfall-hunt",
    weekday: 6,
    name: "Mưa Sao Băng ×6",
    emoji: "🌠",
    tagline: "Cuối tuần rực sáng — săn cây Ánh Sao nhân ×6!",
    desc: "Mưa Sao Băng rơi xuống sân 6×6 tạo 5 cây Ánh Sao (×6 giá trị)! Lập danh sách tọa độ các ô starlight và đi gom theo thứ tự gần nhất để bứt phá BXH!",
    accent: "#a855f7",
    weatherId: "starfall",
    gridSize: 6,
    rules: [
      "5 ô đặc biệt có cell_mutation(x, y) == \"starlight\" mang giá trị ×6 siêu khủng!",
      "Dùng vòng lặp tìm toàn bộ tọa độ starlight trước rồi di chuyển lần lượt.",
      "Gom đủ 5 giống cây (1..5) tặng thêm +60 điểm.",
    ],
    concepts: ["Lọc danh sách tọa độ", "Khoảng cách Manhattan", "Tham lam"],
  },
  {
    id: "super-machines",
    weekday: 0,
    name: "Dây Chuyền Siêu Máy",
    emoji: "⚙️",
    tagline: "Mượn miễn phí Máy Phun Lv.2 + Máy Gặt Lv.3 — gặt siêu tốc!",
    desc: "Hôm nay sân đấu trang bị sẵn Máy Phun Sương Lv.2 (tưới hình chữ thập 5 ô, 1 sức) và Máy Gặt Lv.3 (gặt 2 ô ngang cùng lúc, 1 sức). Dùng may_tuoi() và may_gat() để quét sạch sân!",
    accent: "#10b981",
    weatherId: "sunny",
    gridSize: 5,
    rules: [
      "may_tuoi() (Lv.2) tưới 5 ô hình dấu '+' quanh Bot chỉ tốn 1 sức (+5 điểm mỗi cây khô!).",
      "may_gat() (Lv.3) gặt đồng thời ô (x, y) và ô bên phải (x+1, y) chỉ tốn 1 sức!",
      "Tìm tâm dấu '+' có nhiều cây khô nhất để phun 1 phát chín cả cụm rồi gặt đôi!",
    ],
    concepts: ["Tối ưu vùng tác động", "Kết hợp hàm máy", "Mảng 2D"],
  },
];

const DAILY_API_BASE: ApiDocItem[] = [
  { sigPy: "grid_w(), grid_h()", sigCpp: "grid_w(), grid_h()", desc: "Kích thước sân đấu (5×5 hoặc 6×6)", category: "read" },
  { sigPy: "my_x(), my_y(), get_energy()", sigCpp: "my_x(), my_y(), get_energy()", desc: "Tọa độ hiện tại & sức còn lại của Bot", category: "read" },
  { sigPy: "cell_kind(x, y), cell_state(x, y)", sigCpp: "cell_kind(x, y), cell_state(x, y)", desc: "Loại ô (\"crop\"/\"weed\"/\"rock\") & trạng thái (\"ripe\"/\"dry\"/\"frozen\")", category: "read" },
  { sigPy: "cell_type(x, y), cell_value(x, y)", sigCpp: "cell_type(x, y), cell_value(x, y)", desc: "Mã giống cây (1..5) & điểm thưởng khi gặt ô (x, y)", category: "read" },
  { sigPy: "cell_mutation(x, y), cell_cost(x, y)", sigCpp: "cell_mutation(x, y), cell_cost(x, y)", desc: "Đột biến (\"wet\"/\"shocked\"/\"frozen\"/\"starlight\") & sức bước vào ô", category: "read" },
  { sigPy: "cell_blocked(x, y)", sigCpp: "cell_blocked(x, y)", desc: "True nếu ô có đá chắn đường", category: "read" },
  { sigPy: "move_right()/left/up/down()", sigCpp: "move_right()/left/up/down();", desc: "Di chuyển 1 ô theo 4 hướng", category: "move" },
  { sigPy: "harvest(), water(), clear()", sigCpp: "harvest(); water(); clear();", desc: "Thu hoạch cây chín, tưới/rã đông cây khô-băng, hoặc nhổ cỏ", category: "act" },
  { sigPy: 'say("...")', sigCpp: 'say("...");', desc: "Hiện bóng thoại ngắn trên đầu Bot", category: "visual" },
];

const DAILY_API_MACHINES: ApiDocItem[] = [
  ...DAILY_API_BASE,
  { sigPy: "may_tuoi()", sigCpp: "may_tuoi();", desc: "Máy Phun Sương Lv.2: tưới hình '+' 5 ô chỉ tốn 1 sức!", category: "act" },
  { sigPy: "may_gat()", sigCpp: "may_gat();", desc: "Máy Gặt Lv.3: gặt đồng thời (x, y) và (x+1, y) chỉ tốn 1 sức!", category: "act" },
  { sigPy: 'machine_level("...")', sigCpp: 'machine_level("...");', desc: "Đọc cấp máy được trang bị trong sân đấu", category: "read" },
];

const BASE_VALUE_BY_VARIANT: Record<number, [number, number]> = {
  1: [10, 14],
  2: [14, 18],
  3: [18, 24],
  4: [22, 28],
  5: [26, 34],
};

function fnv1a(str: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

function mulberry32(seed: number): () => number {
  let a = (seed >>> 0) || 1;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randInt(rng: () => number, lo: number, hi: number): number {
  return lo + Math.floor(rng() * (hi - lo + 1));
}

function roundTo5(n: number): number {
  return Math.max(5, Math.round(n / 5) * 5);
}

/** Resolve Mon..Sun ICT modifier deterministically from YYYY-MM-DD dayKey. */
export function getDailyModifierForDay(dayKey = getTodayKey()): DailyModifierInfo {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dayKey);
  let dow = 1;
  if (m) {
    const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
    dow = dt.getUTCDay(); // 0=Sun, 1=Mon..6=Sat
  }
  const idx = dow === 0 ? 6 : dow - 1;
  return DAILY_MODIFIERS[idx] ?? DAILY_MODIFIERS[0];
}

function isAllReachable(cells: GridHarvestCellSpec[][], size: number): boolean {
  const visited = Array.from({ length: size }, () => Array<boolean>(size).fill(false));
  const queue: Array<[number, number]> = [[0, 0]];
  visited[0][0] = true;
  let reached = 0;
  let totalOpen = 0;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (!cells[y][x].blocked && cells[y][x].kind !== "rock") totalOpen++;
    }
  }
  while (queue.length > 0) {
    const [cx, cy] = queue.shift()!;
    reached++;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx < 0 || nx >= size || ny < 0 || ny >= size || visited[ny][nx]) continue;
      if (cells[ny][nx].blocked || cells[ny][nx].kind === "rock") continue;
      visited[ny][nx] = true;
      queue.push([nx, ny]);
    }
  }
  return reached === totalOpen;
}

function tryPlaceRocks(
  cells: GridHarvestCellSpec[][],
  size: number,
  count: number,
  rng: () => number,
  protectedKeys: Set<string>,
) {
  let placed = 0;
  for (let attempt = 0; attempt < 40 && placed < count; attempt++) {
    const x = randInt(rng, 0, size - 1);
    const y = randInt(rng, 0, size - 1);
    const key = `${x},${y}`;
    if ((x <= 1 && y <= 1) || protectedKeys.has(key)) continue;
    if (cells[y][x].blocked || cells[y][x].kind === "rock") continue;
    const prev = cells[y][x];
    cells[y][x] = { terrain: "grass", kind: "rock", blocked: true, cost: 1 };
    if (isAllReachable(cells, size)) {
      placed++;
    } else {
      cells[y][x] = prev;
    }
  }
}

function ensureAllFiveSpecies(cells: GridHarvestCellSpec[][], size: number, protectedKeys: Set<string>) {
  const present = new Set<number>();
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const c = cells[y][x];
      if (c.kind === "crop" && c.variant) present.add(c.variant);
    }
  }
  const missing = [1, 2, 3, 4, 5].filter((v) => !present.has(v));
  for (const mv of missing) {
    let placed = false;
    for (let y = size - 1; y >= 0 && !placed; y--) {
      for (let x = size - 1; x >= 0 && !placed; x--) {
        if ((x === 0 && y === 0) || protectedKeys.has(`${x},${y}`)) continue;
        const c = cells[y][x];
        if (c.kind === "crop" && !c.mutation && c.state === "ripe") {
          const [lo] = BASE_VALUE_BY_VARIANT[mv] ?? [14];
          cells[y][x] = { ...c, variant: mv, value: lo + 2 };
          placed = true;
        }
      }
    }
  }
}

/**
 * Lightweight greedy simulator on the generated board to derive calibrated,
 * always-achievable `minScore` and `starThresholds` for any seeded dayKey.
 */
function calibrateDailyThresholds(
  cells: GridHarvestCellSpec[][],
  size: number,
  energy: number,
  modifier: DailyModifierId,
  hasCollectionBonus: number,
): { minScore: number; two: number; three: number } {
  const sim = cells.map((row) =>
    row.map((c) => ({
      kind: c.kind ?? "",
      variant: c.variant ?? 0,
      state: c.state ?? "",
      value: c.value ?? 0,
      blocked: Boolean(c.blocked || c.kind === "rock"),
      cost: Math.max(1, c.cost ?? 1),
    })),
  );

  // Shortest path cost table via Dijkstra from any (sx, sy)
  const shortest = (sx: number, sy: number) => {
    const dist = Array.from({ length: size }, () => Array<number>(size).fill(9999));
    dist[sy][sx] = 0;
    const pq: Array<[number, number, number]> = [[0, sx, sy]];
    while (pq.length > 0) {
      pq.sort((a, b) => a[0] - b[0]);
      const [d, cx, cy] = pq.shift()!;
      if (d > dist[cy][cx]) continue;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const nx = cx + dx;
        const ny = cy + dy;
        if (nx < 0 || nx >= size || ny < 0 || ny >= size || sim[ny][nx].blocked) continue;
        const nd = d + sim[ny][nx].cost;
        if (nd < dist[ny][nx]) {
          dist[ny][nx] = nd;
          pq.push([nd, nx, ny]);
        }
      }
    }
    return dist;
  };

  let x = 0;
  let y = 0;
  let rem = energy;
  let score = 0;
  const collected = new Set<number>();
  let bonusGot = false;

  for (let iter = 0; iter < 60 && rem > 0; iter++) {
    const dist = shortest(x, y);
    let bestAction: { tx: number; ty: number; kind: "harvest" | "thaw_harvest" | "sprinkler" | "harvester2"; cost: number; gain: number; ratio: number } | null = null;

    for (let ty = 0; ty < size; ty++) {
      for (let tx = 0; tx < size; tx++) {
        const d = dist[ty][tx];
        if (d >= 9999) continue;

        if (modifier === "super-machines") {
          // Check Lv.2 sprinkler cross at (tx, ty)
          let dryHits = 0;
          for (const [dx, dy] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
            const nx = tx + dx;
            const ny = ty + dy;
            if (nx >= 0 && nx < size && ny >= 0 && ny < size) {
              const cc = sim[ny][nx];
              if (cc.kind === "crop" && cc.state === "dry") dryHits++;
            }
          }
          if (dryHits >= 2 && d + 1 <= rem) {
            const gain = dryHits * 15; // immediate +5 each + unlocks ripe harvest
            const ratio = gain / Math.max(1, d + 1);
            if (!bestAction || ratio > bestAction.ratio) {
              bestAction = { tx, ty, kind: "sprinkler", cost: d + 1, gain: dryHits * 5, ratio };
            }
          }
          // Check Lv.3 harvester 2-tile horizontal
          const c0 = sim[ty][tx];
          const c1 = tx + 1 < size ? sim[ty][tx + 1] : null;
          let hGain = 0;
          if (c0.kind === "crop" && c0.state === "ripe") hGain += c0.value;
          if (c1 && c1.kind === "crop" && c1.state === "ripe") hGain += c1.value;
          if (hGain > 0 && d + 1 <= rem) {
            const ratio = hGain / Math.max(1, d + 1);
            if (!bestAction || ratio > bestAction.ratio) {
              bestAction = { tx, ty, kind: "harvester2", cost: d + 1, gain: hGain, ratio };
            }
          }
          continue;
        }

        const c = sim[ty][tx];
        if (c.kind !== "crop") continue;
        if (c.state === "ripe") {
          let gain = c.value;
          if (modifier === "pumpkin-cluster" && c.variant === 3) {
            // Check if part of a 2×2 ripe pumpkin cluster
            for (let oy = Math.max(0, ty - 1); oy <= Math.min(size - 2, ty); oy++) {
              for (let ox = Math.max(0, tx - 1); ox <= Math.min(size - 2, tx); ox++) {
                const pts = [[ox, oy], [ox + 1, oy], [ox, oy + 1], [ox + 1, oy + 1]];
                if (pts.every(([px, py]) => sim[py][px].kind === "crop" && sim[py][px].state === "ripe" && sim[py][px].variant === 3)) {
                  const sum = pts.reduce((acc, [px, py]) => acc + sim[py][px].value, 0);
                  gain = Math.max(gain, sum * 3);
                }
              }
            }
          }
          const totalCost = d + 1;
          if (totalCost <= rem) {
            const bonusHint = hasCollectionBonus > 0 && !collected.has(c.variant) ? 14 : 0;
            const ratio = (gain + bonusHint) / Math.max(1, totalCost);
            if (!bestAction || ratio > bestAction.ratio) {
              bestAction = { tx, ty, kind: "harvest", cost: totalCost, gain, ratio };
            }
          }
        } else if (c.state === "frozen") {
          const totalCost = d + 2;
          if (totalCost <= rem) {
            const gain = c.value + 5;
            const ratio = gain / Math.max(1, totalCost);
            if (!bestAction || ratio > bestAction.ratio) {
              bestAction = { tx, ty, kind: "thaw_harvest", cost: totalCost, gain, ratio };
            }
          }
        }
      }
    }

    if (!bestAction) break;
    x = bestAction.tx;
    y = bestAction.ty;
    rem -= bestAction.cost;

    if (bestAction.kind === "sprinkler") {
      for (const [dx, dy] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx >= 0 && nx < size && ny >= 0 && ny < size) {
          const cc = sim[ny][nx];
          if (cc.kind === "crop" && cc.state === "dry") {
            cc.state = "ripe";
            score += 5;
          }
        }
      }
    } else if (bestAction.kind === "harvester2") {
      for (const [tx, ty] of [[x, y], [x + 1, y]] as const) {
        if (tx >= 0 && tx < size && sim[ty][tx].kind === "crop" && sim[ty][tx].state === "ripe") {
          score += sim[ty][tx].value;
          collected.add(sim[ty][tx].variant);
          sim[ty][tx].kind = "";
          sim[ty][tx].state = "";
          sim[ty][tx].value = 0;
        }
      }
    } else if (bestAction.kind === "thaw_harvest") {
      score += 5 + sim[y][x].value;
      collected.add(sim[y][x].variant);
      sim[y][x].kind = "";
      sim[y][x].state = "";
      sim[y][x].value = 0;
    } else {
      // harvest (with 2×2 pumpkin cluster check)
      let clustered = false;
      if (modifier === "pumpkin-cluster" && sim[y][x].variant === 3) {
        for (let oy = Math.max(0, y - 1); oy <= Math.min(size - 2, y) && !clustered; oy++) {
          for (let ox = Math.max(0, x - 1); ox <= Math.min(size - 2, x) && !clustered; ox++) {
            const pts = [[ox, oy], [ox + 1, oy], [ox, oy + 1], [ox + 1, oy + 1]];
            if (pts.every(([px, py]) => sim[py][px].kind === "crop" && sim[py][px].state === "ripe" && sim[py][px].variant === 3)) {
              const sum = pts.reduce((acc, [px, py]) => acc + sim[py][px].value, 0);
              score += sum * 3;
              collected.add(3);
              for (const [px, py] of pts) {
                sim[py][px].kind = "";
                sim[py][px].state = "";
                sim[py][px].value = 0;
              }
              clustered = true;
            }
          }
        }
      }
      if (!clustered) {
        score += sim[y][x].value;
        collected.add(sim[y][x].variant);
        sim[y][x].kind = "";
        sim[y][x].state = "";
        sim[y][x].value = 0;
      }
    }

    if (hasCollectionBonus > 0 && !bonusGot && [1, 2, 3, 4, 5].every((v) => collected.has(v))) {
      bonusGot = true;
      score += hasCollectionBonus;
    }
  }

  const refScore = Math.max(120, score);
  const minScore = roundTo5(Math.max(40, refScore * 0.36));
  const two = roundTo5(Math.max(minScore + 25, refScore * 0.65));
  const three = roundTo5(Math.max(two + 30, refScore * 0.86));
  return { minScore, two, three };
}

function buildStarters(mod: DailyModifierInfo): { python: string; cpp: string; hints: string[] } {
  if (mod.id === "super-machines") {
    return {
      python: `# Thử Thách Hằng Ngày: ${mod.name} (${mod.emoji})
# Hôm nay Bot được trang bị sẵn Máy Phun Lv.2 (chữ thập 5 ô) & Máy Gặt Lv.3 (gặt 2 ô ngang)!
# Gợi ý: gọi may_tuoi() tại tâm cụm cây khô, rồi dùng may_gat() quét các hàng cây chín.

say("Bật siêu máy thôi!")
w = grid_w()
h = grid_h()

for y in range(h):
    cols = range(w) if y % 2 == 0 else range(w - 1, -1, -1)
    for x in cols:
        while my_x() < x and get_energy() > 0 and move_right(): pass
        while my_x() > x and get_energy() > 0 and move_left(): pass
        while my_y() < y and get_energy() > 0 and move_down(): pass
        while my_y() > y and get_energy() > 0 and move_up(): pass
        if get_energy() <= 0:
            break
        cx, cy = my_x(), my_y()
        if cell_kind(cx, cy) == "crop":
            if cell_state(cx, cy) == "dry":
                may_tuoi()
            if cell_state(cx, cy) == "ripe":
                may_gat()
`,
      cpp: `// Thu Thach Hang Ngay: Day Chuyen Sieu May
// Hom nay Bot duoc trang bi san May Phun Lv.2 (chu thap 5 o) & May Gat Lv.3 (gat 2 o ngang)!
using namespace std;

int main() {
    say("Bat sieu may thoi!");
    int w = grid_w();
    int h = grid_h();
    for (int y = 0; y < h; y++) {
        int start = (y % 2 == 0) ? 0 : w - 1;
        int end = (y % 2 == 0) ? w : -1;
        int step = (y % 2 == 0) ? 1 : -1;
        for (int x = start; x != end; x += step) {
            while (my_x() < x && get_energy() > 0 && move_right()) {}
            while (my_x() > x && get_energy() > 0 && move_left()) {}
            while (my_y() < y && get_energy() > 0 && move_down()) {}
            while (my_y() > y && get_energy() > 0 && move_up()) {}
            if (get_energy() <= 0) break;
            int cx = my_x(), cy = my_y();
            if (cell_kind(cx, cy) == "crop") {
                if (cell_state(cx, cy) == "dry") may_tuoi();
                if (cell_state(cx, cy) == "ripe") may_gat();
            }
        }
    }
    return 0;
}
`,
      hints: [
        "Đếm số cây khô quanh mỗi ô (tâm + 4 hướng): chỉ gọi may_tuoi() tại các tâm có nhiều cây khô nhất để tiết kiệm sức!",
        "Sau khi gọi may_gat() ở (x, y), cả (x, y) lẫn (x+1, y) đều đã gặt — hãy bỏ qua ô (x+1, y) để khỏi tốn bước!",
      ],
    };
  }

  if (mod.id === "frost-thaw") {
    return {
      python: `# Thử Thách Hằng Ngày: ${mod.name} (${mod.emoji})
# Cây đóng băng (cell_state == "frozen") cần gọi water() rã đông trước khi harvest()!

say("Rã đông thu hoạch!")
w = grid_w()
h = grid_h()

for y in range(h):
    cols = range(w) if y % 2 == 0 else range(w - 1, -1, -1)
    for x in cols:
        if cell_blocked(x, y) or get_energy() <= 0:
            continue
        # Hãy cải tiến đường đi tránh đá & ưu tiên cây đóng băng (×3) để đạt 3 sao!
        while my_x() < x and not cell_blocked(my_x() + 1, my_y()) and get_energy() > 0:
            if not move_right(): break
        while my_x() > x and not cell_blocked(my_x() - 1, my_y()) and get_energy() > 0:
            if not move_left(): break
        while my_y() < y and not cell_blocked(my_x(), my_y() + 1) and get_energy() > 0:
            if not move_down(): break
        while my_y() > y and not cell_blocked(my_x(), my_y() - 1) and get_energy() > 0:
            if not move_up(): break
        cx, cy = my_x(), my_y()
        if cell_kind(cx, cy) == "crop":
            if cell_state(cx, cy) == "frozen" and get_energy() >= 2:
                water()
                harvest()
            elif cell_state(cx, cy) == "ripe" and get_energy() >= 1:
                harvest()
`,
      cpp: `// Thu Thach Hang Ngay: Dong Bang Ra Dong
// Cay dong bang (cell_state == "frozen") can goi water() ra dong truoc khi harvest()!
using namespace std;

int main() {
    say("Ra dong thu hoach!");
    int w = grid_w();
    int h = grid_h();
    for (int y = 0; y < h; y++) {
        int start = (y % 2 == 0) ? 0 : w - 1;
        int end = (y % 2 == 0) ? w : -1;
        int step = (y % 2 == 0) ? 1 : -1;
        for (int x = start; x != end; x += step) {
            if (cell_blocked(x, y) || get_energy() <= 0) continue;
            while (my_x() < x && !cell_blocked(my_x() + 1, my_y()) && get_energy() > 0) { if (!move_right()) break; }
            while (my_x() > x && !cell_blocked(my_x() - 1, my_y()) && get_energy() > 0) { if (!move_left()) break; }
            while (my_y() < y && !cell_blocked(my_x(), my_y() + 1) && get_energy() > 0) { if (!move_down()) break; }
            while (my_y() > y && !cell_blocked(my_x(), my_y() - 1) && get_energy() > 0) { if (!move_up()) break; }
            int cx = my_x(), cy = my_y();
            if (cell_kind(cx, cy) == "crop") {
                if (cell_state(cx, cy) == "frozen" && get_energy() >= 2) {
                    water();
                    harvest();
                } else if (cell_state(cx, cy) == "ripe" && get_energy() >= 1) {
                    harvest();
                }
            }
        }
    }
    return 0;
}
`,
      hints: [
        "Cây đóng băng nhân ×3 giá trị + 5 điểm rã đông — hãy tìm danh sách tất cả ô frozen trước rồi đi săn chúng trước!",
        "Nếu gặp tảng đá chắn đường, hãy thử đi vòng lên/xuống 1 ô hoặc dùng BFS ngắn.",
      ],
    };
  }

  return {
    python: `# Thử Thách Hằng Ngày: ${mod.name} (${mod.emoji})
# ${mod.tagline}
# Mẹo: đọc cell_value(x, y), cell_mutation(x, y), cell_cost(x, y), cell_type(x, y) để tối ưu điểm!

say("Xung trận thôi!")
w = grid_w()
h = grid_h()

# Khung quét 2D cơ bản — hãy nâng cấp thành thuật toán ưu tiên ô điểm cao nhất!
for y in range(h):
    cols = range(w) if y % 2 == 0 else range(w - 1, -1, -1)
    for x in cols:
        if cell_blocked(x, y) or get_energy() <= 0:
            continue
        while my_x() < x and not cell_blocked(my_x() + 1, my_y()) and get_energy() > 0:
            if not move_right(): break
        while my_x() > x and not cell_blocked(my_x() - 1, my_y()) and get_energy() > 0:
            if not move_left(): break
        while my_y() < y and not cell_blocked(my_x(), my_y() + 1) and get_energy() > 0:
            if not move_down(): break
        while my_y() > y and not cell_blocked(my_x(), my_y() - 1) and get_energy() > 0:
            if not move_up(): break
        cx, cy = my_x(), my_y()
        if cell_kind(cx, cy) == "crop" and cell_state(cx, cy) == "ripe":
            harvest()
        elif cell_kind(cx, cy) == "crop" and cell_state(cx, cy) == "frozen" and get_energy() >= 2:
            water()
            harvest()
`,
    cpp: `// Thu Thach Hang Ngay: ${mod.id}
// Meo: doc cell_value(x, y), cell_mutation(x, y), cell_cost(x, y), cell_type(x, y) de toi uu diem!
using namespace std;

int main() {
    say("Xung tran thoi!");
    int w = grid_w();
    int h = grid_h();
    for (int y = 0; y < h; y++) {
        int start = (y % 2 == 0) ? 0 : w - 1;
        int end = (y % 2 == 0) ? w : -1;
        int step = (y % 2 == 0) ? 1 : -1;
        for (int x = start; x != end; x += step) {
            if (cell_blocked(x, y) || get_energy() <= 0) continue;
            while (my_x() < x && !cell_blocked(my_x() + 1, my_y()) && get_energy() > 0) { if (!move_right()) break; }
            while (my_x() > x && !cell_blocked(my_x() - 1, my_y()) && get_energy() > 0) { if (!move_left()) break; }
            while (my_y() < y && !cell_blocked(my_x(), my_y() + 1) && get_energy() > 0) { if (!move_down()) break; }
            while (my_y() > y && !cell_blocked(my_x(), my_y() - 1) && get_energy() > 0) { if (!move_up()) break; }
            int cx = my_x(), cy = my_y();
            if (cell_kind(cx, cy) == "crop" && cell_state(cx, cy) == "ripe") {
                harvest();
            } else if (cell_kind(cx, cy) == "crop" && cell_state(cx, cy) == "frozen" && get_energy() >= 2) {
                water();
                harvest();
            }
        }
    }
    return 0;
}
`,
    hints: [
      `Đọc kỹ luật hôm nay (${mod.name}): ưu tiên đi thẳng tới những ô mang giá trị đột biến hoặc cụm thưởng lớn trước!`,
      "Dùng vòng lặp tìm ô chưa hái có tỉ số (giá trị / số bước cần đi) cao nhất để tối đa điểm trong giới hạn sức.",
    ],
  };
}

/** Build today's deterministic seeded Daily Challenge stage definition. */
export function buildDailyChallengeStage(
  projectId: string,
  dayKey = getTodayKey(),
  seedSuffix = "",
): {
  dayKey: string;
  modifier: DailyModifierInfo;
  stage: StageDef<GridHarvestCaseConfig>;
} {
  const modifier = getDailyModifierForDay(dayKey);
  const size = modifier.gridSize;
  const rng = mulberry32(fnv1a(`${projectId}:daily:${dayKey}:${modifier.id}${seedSuffix}`));
  const protectedKeys = new Set<string>(["0,0", "1,0", "0,1"]);

  const cells: GridHarvestCellSpec[][] = Array.from({ length: size }, (_, y) =>
    Array.from({ length: size }, (_, x) => {
      if (x === 0 && y === 0) return { terrain: "path", kind: "" };
      const variant = randInt(rng, 1, 5);
      const [lo, hi] = BASE_VALUE_BY_VARIANT[variant] ?? [10, 14];
      return {
        terrain: "soil",
        kind: "crop",
        variant,
        state: "ripe",
        value: randInt(rng, lo, hi),
        cost: 1,
      };
    }),
  );

  let energy = 26;
  let collectionBonus: { types: number[]; bonus: number } | undefined;
  let clusterBonus: { size: number; variant?: number; mult: number; label?: string } | undefined;
  let machineLevels: Record<string, number> | undefined;

  if (modifier.id === "energy-saver") {
    energy = 20;
    collectionBonus = { types: [1, 2, 3, 4, 5], bonus: 50 };
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        if (x === 0 && y === 0) continue;
        const r = rng();
        if (r < 0.34) {
          const v = randInt(rng, 3, 5);
          cells[y][x] = { terrain: "soil", kind: "crop", variant: v, state: "ripe", value: randInt(rng, 26, 44), cost: 1 };
        } else if (r < 0.44 && !(x <= 1 && y <= 1)) {
          cells[y][x] = { terrain: "soil", kind: "weed", value: 4, cost: 1 };
        } else {
          const v = randInt(rng, 1, 2);
          cells[y][x] = { terrain: "soil", kind: "crop", variant: v, state: "ripe", value: randInt(rng, 8, 13), cost: 1 };
        }
      }
    }
    tryPlaceRocks(cells, size, 2, rng, protectedKeys);
    ensureAllFiveSpecies(cells, size, protectedKeys);
  } else if (modifier.id === "storm-surge") {
    energy = 28;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        if (x === 0 && y === 0) continue;
        if (rng() < 0.18 && !(x <= 1 && y <= 1)) {
          cells[y][x].terrain = "wet";
          cells[y][x].cost = 2;
        }
      }
    }
    let shockedPlaced = 0;
    for (let attempt = 0; attempt < 50 && shockedPlaced < 6; attempt++) {
      const x = randInt(rng, 0, size - 1);
      const y = randInt(rng, 0, size - 1);
      if (x === 0 && y === 0) continue;
      if (cells[y][x].mutation === "shocked") continue;
      const v = randInt(rng, 2, 5);
      const [lo, hi] = BASE_VALUE_BY_VARIANT[v] ?? [14, 18];
      cells[y][x] = {
        terrain: cells[y][x].terrain,
        kind: "crop",
        variant: v,
        state: "ripe",
        mutation: "shocked",
        value: randInt(rng, lo, hi) * 4,
        cost: cells[y][x].cost ?? 1,
      };
      protectedKeys.add(`${x},${y}`);
      shockedPlaced++;
    }
    tryPlaceRocks(cells, size, 2, rng, protectedKeys);
  } else if (modifier.id === "frost-thaw") {
    energy = 34;
    let frozenPlaced = 0;
    for (let attempt = 0; attempt < 60 && frozenPlaced < 7; attempt++) {
      const x = randInt(rng, 0, size - 1);
      const y = randInt(rng, 0, size - 1);
      if (x === 0 && y === 0) continue;
      if (cells[y][x].state === "frozen") continue;
      const v = randInt(rng, 2, 5);
      const [lo, hi] = BASE_VALUE_BY_VARIANT[v] ?? [14, 18];
      cells[y][x] = {
        terrain: "soil",
        kind: "crop",
        variant: v,
        state: "frozen",
        mutation: "frozen",
        value: randInt(rng, lo, hi) * 3,
        cost: 1,
      };
      protectedKeys.add(`${x},${y}`);
      frozenPlaced++;
    }
    tryPlaceRocks(cells, size, 2, rng, protectedKeys);
  } else if (modifier.id === "pumpkin-cluster") {
    energy = 30;
    clusterBonus = { size: 2, variant: 3, mult: 3, label: "Cụm Bí 2×2 ×3!" };
    collectionBonus = { types: [1, 2, 3, 4, 5], bonus: 60 };
    // Reset non-cluster cells to variants 1,2,4,5 first so only our 2 clusters are giant 2×2
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        if (x === 0 && y === 0) continue;
        const pool = [1, 2, 4, 5];
        const v = pool[randInt(rng, 0, pool.length - 1)];
        const [lo, hi] = BASE_VALUE_BY_VARIANT[v] ?? [12, 16];
        cells[y][x] = { terrain: "soil", kind: "crop", variant: v, state: "ripe", value: randInt(rng, lo, hi), cost: 1 };
      }
    }
    // Place 2 non-overlapping 2×2 ripe pumpkin clusters
    const clusterOrigins: Array<[number, number]> = [];
    for (let attempt = 0; attempt < 60 && clusterOrigins.length < 2; attempt++) {
      const ox = randInt(rng, 1, size - 2);
      const oy = randInt(rng, 0, size - 2);
      if (ox === 0 && oy === 0) continue;
      const overlaps = clusterOrigins.some(([ax, ay]) => Math.abs(ax - ox) <= 2 && Math.abs(ay - oy) <= 2);
      if (overlaps) continue;
      clusterOrigins.push([ox, oy]);
      for (let dy = 0; dy < 2; dy++) {
        for (let dx = 0; dx < 2; dx++) {
          cells[oy + dy][ox + dx] = {
            terrain: "soil",
            kind: "crop",
            variant: 3,
            state: "ripe",
            value: randInt(rng, 20, 24),
            cost: 1,
          };
          protectedKeys.add(`${ox + dx},${oy + dy}`);
        }
      }
    }
    tryPlaceRocks(cells, size, 3, rng, protectedKeys);
    ensureAllFiveSpecies(cells, size, protectedKeys);
  } else if (modifier.id === "deep-mud") {
    energy = 26;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        if (x === 0 && y === 0) continue;
        const isMud = !(x <= 1 && y === 0) && rng() < 0.34;
        const v = randInt(rng, 1, 5);
        const [lo, hi] = BASE_VALUE_BY_VARIANT[v] ?? [12, 16];
        const isWetMut = rng() < 0.3;
        cells[y][x] = {
          terrain: isMud ? "wet" : "soil",
          kind: "crop",
          variant: v,
          state: "ripe",
          ...(isWetMut ? { mutation: "wet" } : {}),
          value: randInt(rng, lo, hi) * (isWetMut ? 2 : 1),
          cost: isMud ? 2 : 1,
        };
      }
    }
    // Guarantee at least 4 dry-path wet-mutated rewards
    for (let i = 0; i < 4; i++) {
      const tx = randInt(rng, 1, size - 1);
      const ty = randInt(rng, 0, size - 1);
      if (tx === 0 && ty === 0) continue;
      const v = randInt(rng, 3, 5);
      const [lo, hi] = BASE_VALUE_BY_VARIANT[v] ?? [18, 24];
      cells[ty][tx] = {
        terrain: "soil",
        kind: "crop",
        variant: v,
        state: "ripe",
        mutation: "wet",
        value: randInt(rng, lo, hi) * 2,
        cost: 1,
      };
      protectedKeys.add(`${tx},${ty}`);
    }
    tryPlaceRocks(cells, size, 2, rng, protectedKeys);
  } else if (modifier.id === "starfall-hunt") {
    energy = 30;
    collectionBonus = { types: [1, 2, 3, 4, 5], bonus: 60 };
    let starPlaced = 0;
    for (let attempt = 0; attempt < 60 && starPlaced < 5; attempt++) {
      const x = randInt(rng, 0, size - 1);
      const y = randInt(rng, 0, size - 1);
      if (x === 0 && y === 0) continue;
      if (cells[y][x].mutation === "starlight") continue;
      const v = randInt(rng, 2, 5);
      const [lo, hi] = BASE_VALUE_BY_VARIANT[v] ?? [14, 20];
      cells[y][x] = {
        terrain: "soil",
        kind: "crop",
        variant: v,
        state: "ripe",
        mutation: "starlight",
        value: randInt(rng, lo, hi) * 6,
        cost: 1,
      };
      protectedKeys.add(`${x},${y}`);
      starPlaced++;
    }
    tryPlaceRocks(cells, size, 3, rng, protectedKeys);
    ensureAllFiveSpecies(cells, size, protectedKeys);
  } else if (modifier.id === "super-machines") {
    energy = 24;
    machineLevels = { scanner: 2, sprinkler: 2, planter: 2, harvester: 3 };
    // Start with ripe crops across the 5×5 grid
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        if (x === 0 && y === 0) continue;
        const v = randInt(rng, 1, 4);
        const [lo, hi] = BASE_VALUE_BY_VARIANT[v] ?? [12, 18];
        cells[y][x] = { terrain: "soil", kind: "crop", variant: v, state: "ripe", value: randInt(rng, lo + 4, hi + 6), cost: 1 };
      }
    }
    // Place 2 rich '+' dry-crop clusters for Lv.2 sprinkler AOE
    const centers: Array<[number, number]> = [
      [1, 1],
      [3, 3],
    ];
    if (rng() < 0.5) {
      centers[0] = [1, 3];
      centers[1] = [3, 1];
    }
    for (const [cx, cy] of centers) {
      for (const [dx, dy] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const nx = cx + dx;
        const ny = cy + dy;
        if (nx === 0 && ny === 0) continue;
        if (nx >= 0 && nx < size && ny >= 0 && ny < size) {
          const v = randInt(rng, 2, 5);
          const [lo, hi] = BASE_VALUE_BY_VARIANT[v] ?? [16, 22];
          cells[ny][nx] = {
            terrain: "soil",
            kind: "crop",
            variant: v,
            state: "dry",
            value: randInt(rng, lo + 4, hi + 8),
            cost: 1,
          };
          protectedKeys.add(`${nx},${ny}`);
        }
      }
    }
  }

  // Guarantee (1, 0) is always a welcoming non-rock crop
  if (cells[0][1].blocked || cells[0][1].kind === "rock") {
    cells[0][1] = { terrain: "soil", kind: "crop", variant: 1, state: "ripe", value: 14, cost: 1 };
  }

  const thresholds = calibrateDailyThresholds(
    cells,
    size,
    energy,
    modifier.id,
    collectionBonus?.bonus ?? 0,
  );

  const cfg: GridHarvestCaseConfig = {
    width: size,
    height: size,
    startX: 0,
    startY: 0,
    energy,
    paramK: 0,
    cells,
    weather: modifier.weatherId,
    ...(machineLevels ? { machineLevels } : {}),
    display: {
      showCoords: true,
      showValues: true,
      showSpecies: true,
      showEnergy: true,
      showCollection: Boolean(collectionBonus),
      ...(collectionBonus ? { collectionTargetTypes: collectionBonus.types } : {}),
    },
    objectives: {
      minScore: thresholds.minScore,
      ...(collectionBonus ? { collectionBonus } : {}),
      ...(clusterBonus ? { clusterBonus } : {}),
      starThresholds: {
        two: thresholds.two,
        three: thresholds.three,
      },
    },
  };

  const starters = buildStarters(modifier);
  const stage: StageDef<GridHarvestCaseConfig> = {
    id: `daily-${dayKey}`,
    index: 99,
    title: `Thử Thách Ngày ${dayKey.slice(8, 10)}/${dayKey.slice(5, 7)} — ${modifier.name}`,
    subtitle: modifier.tagline,
    concepts: modifier.concepts,
    difficultyTier: "intermediate",
    goalText: `Đạt ít nhất **${thresholds.minScore} điểm** để qua màn (★★ từ **${thresholds.two}**, ★★★ từ **${thresholds.three}** để rinh +${DAILY_CHALLENGE_REWARDS.threeStarCoins} Xu & +${DAILY_CHALLENGE_REWARDS.threeStarTokens} Token!).`,
    rules: modifier.rules,
    hints: starters.hints,
    apiDocs: modifier.id === "super-machines" ? DAILY_API_MACHINES : DAILY_API_BASE,
    allowTeleport: false,
    maxCommands: 500,
    rewardXp: DAILY_CHALLENGE_REWARDS.xp,
    rewardTokens: DAILY_CHALLENGE_REWARDS.threeStarTokens,
    ranked: true,
    starterPython: starters.python,
    starterCpp: starters.cpp,
    cases: seedSuffix
      ? [
          {
            id: `daily-case-${dayKey}${seedSuffix}`,
            label: `Sân Đấu Ẩn ${dayKey}`,
            hidden: true,
            config: cfg,
          },
        ]
      : [
          {
            id: `daily-case-${dayKey}`,
            label: `Sân Đấu ${dayKey}`,
            hidden: false,
            config: cfg,
          },
          buildDailyChallengeStage(projectId, dayKey, ":hidden").stage.cases[0],
        ],
  };

  return { dayKey, modifier, stage };
}
