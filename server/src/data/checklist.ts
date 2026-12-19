export interface ChecklistItem {
  id: string;
  label: string;
  tagFilter: string; // primary keyword to match in problem tags
  tagAliases?: string[]; // normalized exact tags accepted (avoids substring false positives like "for" -> "bellman-ford")
  difficulty: 1 | 2 | 3 | 4 | 5;
}

export interface ChecklistGroup {
  title: string;
  icon: string;
  items: ChecklistItem[];
}

export const DIFFICULTY_ORDER: Record<string, number> = {
  easy: 1,
  medium: 2,
  hard: 3,
};

export function difficultyRank(difficulty: string | null | undefined): number {
  return DIFFICULTY_ORDER[(difficulty || "").toLowerCase()] ?? 2;
}

export function computeStars(completed: number, total: number): number {
  if (total === 0) return 0;
  const raw = Math.round((completed / total) * 10) / 2;
  return Math.min(5, raw);
}

export function matchesChecklistItem(tags: string[], item: ChecklistItem): boolean {
  const normalizedTags = tags.map((t) => t.normalize("NFC").trim().toLowerCase()).filter(Boolean);
  const aliases = (item.tagAliases && item.tagAliases.length > 0 ? item.tagAliases : [item.tagFilter])
    .map((a) => a.normalize("NFC").trim().toLowerCase());
  return normalizedTags.some((t) => aliases.includes(t));
}

/**
 * Specific topics match before generic ones so problems tagged both "Cơ bản" and "Rẽ nhánh"
 * land in If-Else instead of piling into Nhập/Xuất, while display order stays pedagogical.
 */
export const FOUNDATION_MATCH_ORDER: readonly string[] = [
  "dict-set",
  "if-else",
  "while-loop",
  "for-loop",
  "function",
  "string",
  "list",
  "variables",
  "print",
];

export function assignFoundationProblems<T extends { id: string; tags: string[] }>(
  problems: T[],
  foundationItems: ChecklistItem[],
): Map<string, T[]> {
  const byId = new Map(foundationItems.map((it) => [it.id, it]));
  const buckets = new Map<string, T[]>(foundationItems.map((it) => [it.id, []]));
  const seen = new Set<string>();
  const orderedIds = [
    ...FOUNDATION_MATCH_ORDER.filter((id) => byId.has(id)),
    ...foundationItems.map((it) => it.id).filter((id) => !FOUNDATION_MATCH_ORDER.includes(id)),
  ];
  for (const id of orderedIds) {
    const item = byId.get(id)!;
    const bucket = buckets.get(id)!;
    for (const p of problems) {
      if (seen.has(p.id)) continue;
      if (matchesChecklistItem(p.tags, item)) {
        seen.add(p.id);
        bucket.push(p);
      }
    }
  }
  return buckets;
}

export const CHECKLISTS: ChecklistGroup[] = [
  {
    title: "Cơ bản",
    icon: "📚",
    items: [
      { id: "print", label: "Nhập/Xuất", tagFilter: "Nhập xuất", tagAliases: ["nhập xuất", "input/output", "io", "cơ bản"], difficulty: 1 },
      { id: "variables", label: "Biến & Kiểu dữ liệu", tagFilter: "Biến", tagAliases: ["biến", "kiểu dữ liệu", "tính toán", "tính tiền", "thuế", "chia lấy dư", "tránh sai số thực"], difficulty: 1 },
      { id: "if-else", label: "If-Else & Rẽ nhánh", tagFilter: "If-Else", tagAliases: ["if-else", "rẽ nhánh", "điều kiện"], difficulty: 1 },
      { id: "for-loop", label: "Vòng lặp For", tagFilter: "For", tagAliases: ["for", "for-loop", "vòng lặp", "vòng lặp lồng nhau", "vẽ hình"], difficulty: 1 },
      { id: "while-loop", label: "Vòng lặp While", tagFilter: "While", tagAliases: ["while", "vòng lặp while", "chữ số", "số đối xứng"], difficulty: 2 },
      { id: "function", label: "Hàm (def, return)", tagFilter: "Hàm", tagAliases: ["hàm", "function", "kiểm tra", "số đặc biệt", "ước số"], difficulty: 2 },
      { id: "list", label: "List & Mảng", tagFilter: "Mảng", tagAliases: ["mảng", "list", "duyệt mảng", "mảng 2 chiều", "mảng đánh dấu", "dãy số"], difficulty: 1 },
      { id: "dict-set", label: "Dictionary & Set", tagFilter: "Dict", tagAliases: ["dict", "dictionary", "map", "set", "map-set", "hash map", "tập hợp", "tần suất", "khử trùng lặp"], difficulty: 2 },
      { id: "string", label: "String & Xử lý chuỗi", tagFilter: "Xâu", tagAliases: ["xâu", "xâu ký tự", "string", "xử lý xâu", "chuẩn hóa", "đếm từ"], difficulty: 2 },
    ],
  },
  {
    title: "Thuật toán",
    icon: "🔢",
    items: [
      { id: "brute-force", label: "Duyệt trâu (Brute Force)", tagFilter: "Duyệt", tagAliases: ["duyệt", "duyệt trâu", "duyệt mảng", "brute force", "quay lui", "cắt nhánh", "mô phỏng"], difficulty: 1 },
      { id: "sorting", label: "Sắp xếp", tagFilter: "Sắp xếp", tagAliases: ["sắp xếp", "sorting", "comparator", "nhiều tiêu chí"], difficulty: 2 },
      { id: "binary-search", label: "Tìm kiếm nhị phân", tagFilter: "Nhị phân", tagAliases: ["nhị phân", "tìm kiếm nhị phân", "binary search", "lower_bound", "upper_bound"], difficulty: 2 },
      { id: "two-pointers", label: "Hai con trỏ", tagFilter: "Hai con trỏ", tagAliases: ["hai con trỏ", "two pointers", "cửa sổ trượt", "sliding window"], difficulty: 3 },
      { id: "recursion", label: "Đệ quy", tagFilter: "Đệ quy", tagAliases: ["đệ quy", "recursion", "quay lui"], difficulty: 3 },
      { id: "dp", label: "Quy hoạch động", tagFilter: "Quy hoạch động", tagAliases: ["quy hoạch động", "quy hoạch động 1d", "dp", "ba lô", "digit dp"], difficulty: 4 },
      { id: "greedy", label: "Tham lam", tagFilter: "Tham lam", tagAliases: ["tham lam", "greedy", "lập lịch"], difficulty: 3 },
      { id: "math", label: "Số học & Toán", tagFilter: "Số học", tagAliases: ["số học", "toán học", "modulo", "ước bội", "gcd-lcm", "thừa số nguyên tố", "tổ hợp"], difficulty: 3 },
    ],
  },
  {
    title: "Cấu trúc dữ liệu",
    icon: "🌳",
    items: [
      { id: "stack-queue", label: "Stack & Queue", tagFilter: "Stack", tagAliases: ["stack", "ngăn xếp", "queue", "hàng đợi", "deque", "monotonic stack", "heap"], difficulty: 3 },
      { id: "tree", label: "Cây (Tree)", tagFilter: "Cây", tagAliases: ["cây", "tree", "lca", "binary lifting"], difficulty: 4 },
      { id: "graph", label: "Đồ thị", tagFilter: "Đồ thị", tagAliases: ["đồ thị", "graph", "bfs-dfs", "bfs/dfs", "topo sort", "mst", "tarjan", "scc"], difficulty: 4 },
      { id: "bit-fenwick", label: "Fenwick Tree (BIT)", tagFilter: "BIT", tagAliases: ["bit", "bit-fenwick", "fenwick", "fenwick tree"], difficulty: 4 },
      { id: "dsu", label: "Disjoint Set Union", tagFilter: "DSU", tagAliases: ["dsu", "disjoint set", "union find"], difficulty: 4 },
    ],
  },
  {
    title: "Nâng cao",
    icon: "⚡",
    items: [
      { id: "sieve", label: "Sàng nguyên tố", tagFilter: "Sàng", tagAliases: ["sàng", "sàng nguyên tố", "sieve"], difficulty: 3 },
      { id: "divide-conquer", label: "Chia để trị", tagFilter: "Chia để trị", tagAliases: ["chia để trị", "divide and conquer"], difficulty: 4 },
      { id: "segment-tree", label: "Segment Tree", tagFilter: "Segment", tagAliases: ["segment tree", "cây phân đoạn", "lazy propagation"], difficulty: 5 },
      { id: "dijkstra", label: "Dijkstra & Đường đi", tagFilter: "Dijkstra", tagAliases: ["dijkstra", "đường đi ngắn nhất", "bellman-ford"], difficulty: 5 },
      { id: "string-adv", label: "KMP & Xử lý xâu nâng cao", tagFilter: "KMP", tagAliases: ["kmp", "trie", "hash", "z-algorithm"], difficulty: 5 },
    ],
  },
];
