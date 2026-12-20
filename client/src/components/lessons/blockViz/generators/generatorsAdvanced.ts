import type { BlockVizScene, BlockVizStep, VizCell, VizGrid, VizRow, VizTone } from "../types";

function cells(
  prefix: string,
  vals: Array<string | number | null>,
  opts?: {
    labels?: string[];
    tones?: Record<number, VizTone | "done">;
    ptrs?: Record<number, { label: string; tone?: VizTone }>;
    dims?: number[];
    size?: "sm" | "md";
  },
): VizCell[] {
  const dims = new Set(opts?.dims || []);
  return vals.map((value, i) => ({
    id: `${prefix}-${i}`,
    value,
    label: opts?.labels?.[i] ?? `${i}`,
    tone: opts?.tones?.[i],
    ptr: opts?.ptrs?.[i] ?? null,
    dim: dims.has(i),
    size: opts?.size ?? "sm",
  }));
}

function makeGrid(
  prefix: string,
  data: Array<Array<string | number | null>>,
  opts?: {
    rowLabels?: string[];
    colLabels?: string[];
    tones?: Record<string, VizTone | "done">;
    dims?: string[];
  },
): VizGrid {
  const dims = new Set(opts?.dims || []);
  const rows = data.length;
  const cols = data[0]?.length || 0;
  const flat = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const k = `${r},${c}`;
      flat.push({
        id: `${prefix}-${r}-${c}`,
        r,
        c,
        value: data[r][c],
        tone: opts?.tones?.[k],
        dim: dims.has(k),
      });
    }
  }
  return { rows, cols, rowLabels: opts?.rowLabels, colLabels: opts?.colLabels, cells: flat };
}

function step(
  line: number,
  chip: string,
  text: string,
  vars: Array<[string, string]>,
  snap: { rows?: VizRow[]; boxes?: VizCell[]; grid?: VizGrid },
  opts?: { tone?: VizTone; done?: boolean; output?: Array<string | number> },
): BlockVizStep {
  return {
    line,
    chip,
    text,
    vars,
    ...snap,
    tone: opts?.tone ?? "primary",
    done: opts?.done,
    output: opts?.output ?? [],
  };
}

function scene(
  cfg: Record<string, any>,
  defaultTitle: string,
  defaultBadge: string,
  lang: "cpp" | "python",
  code: string[],
  steps: BlockVizStep[],
  runnableCode?: string,
): BlockVizScene {
  return {
    title: cfg.title || defaultTitle,
    badge: cfg.badge || defaultBadge,
    language: lang,
    code,
    runnableCode,
    hasOutput: steps.some((s) => (s.output?.length || 0) > 0),
    steps,
  };
}

/* ═══════════ 1. CTDL & Đồ Thị — Ch1 STL & DSU ═══════════ */

export function genStlComparator(cfg: Record<string, any>, lang: "cpp" | "python"): BlockVizScene {
  const code = [
    "vector<pair<int,int>> a = {{7,3}, {9,5}, {9,2}, {7,1}};",
    "sort(a.begin(), a.end(), [](auto &x, auto &y) {",
    "    if (x.first != y.first) return x.first > y.first;",
    "    return x.second < y.second;",
    "});",
  ];
  const init = ["7,3", "9,5", "9,2", "7,1"];
  const s1 = ["9,5", "9,2", "7,3", "7,1"];
  const s2 = ["9,2", "9,5", "7,1", "7,3"];
  return scene(cfg, "Custom Comparator nhiều tiêu chí", "STL · Comparator", lang, code, [
    step(0, "Dữ liệu gốc", "4 cặp (điểm, thời gian) cần xếp: điểm giảm dần, bằng điểm thì thời gian tăng dần.", [["n", "4"]], {
      rows: [{ label: "a[]", cells: cells("sc", init, { tones: { 0: "neutral", 1: "neutral", 2: "neutral", 3: "neutral" } }) }],
    }),
    step(2, "Tiêu chí 1: first giảm", "Ưu tiên điểm lớn hơn đứng trước: nhóm 9 điểm lên trước nhóm 7 điểm.", [["cmp", "x.first > y.first"]], {
      rows: [{ label: "a[]", cells: cells("sc", s1, { tones: { 0: "primary", 1: "primary", 2: "warning", 3: "warning" } }) }],
    }),
    step(3, "Tiêu chí 2: second tăng", "Cùng 9 điểm: (9,2) đứng trước (9,5). Cùng 7 điểm: (7,1) đứng trước (7,3).", [["cmp", "x.second < y.second"]], {
      rows: [{ label: "a[]", cells: cells("sc", s2, { tones: { 0: "success", 1: "done", 2: "success", 3: "done" } }) }],
    }, { tone: "success", done: true, output: ["(9,2) (9,5) (7,1) (7,3)"] }),
  ]);
}

export function genMonotonicStack(cfg: Record<string, any>, lang: "cpp" | "python"): BlockVizScene {
  const code = [
    "int a[] = {2, 1, 5, 3, 6};",
    "for (int i = n - 1; i >= 0; i--) {",
    "    while (!st.empty() && st.top() <= a[i]) st.pop();",
    "    ans[i] = st.empty() ? -1 : st.top();",
    "    st.push(a[i]);",
    "}",
  ];
  const a = [2, 1, 5, 3, 6];
  const mk = (i: number, st: number[], ans: Array<number | null>, tone: VizTone = "primary") => ({
    rows: [
      { label: "a[]", cells: cells("ms-a", a, { ptrs: i >= 0 ? { [i]: { label: `i=${i}`, tone } } : undefined, tones: i >= 0 ? { [i]: tone } : undefined }) },
      { label: "st", labelTone: "primary" as const, cells: cells("ms-s", st.length ? st : ["rỗng"], { size: "sm" }) },
      { label: "ans[]", labelTone: "success" as const, cells: cells("ms-r", ans, { tones: ans.reduce<Record<number, VizTone | "done">>((acc, v, idx) => (v !== null ? { ...acc, [idx]: idx === i ? "success" : "done" } : acc), {}) }) },
    ],
  });
  return scene(cfg, "Monotonic Stack: Phần tử lớn hơn bên phải", "STL · Monotonic Stack", lang, code, [
    step(0, "Duyệt phải → trái", "Tìm phần tử đầu tiên lớn hơn a[i] ở bên phải bằng ngăn xếp giảm dần.", [["i", "4"]], mk(4, [], [null, null, null, null, null])),
    step(4, "i=4 (6): stack rỗng", "Không có phần tử bên phải ⇒ ans[4] = -1, push 6.", [["ans[4]", "-1"], ["st", "[6]"]], mk(4, [6], [null, null, null, null, -1], "success")),
    step(3, "i=3 (3): top=6 > 3", "6 > 3 ⇒ ans[3] = 6, push 3 vào stack.", [["ans[3]", "6"], ["st", "[6,3]"]], mk(3, [6, 3], [null, null, null, 6, -1])),
    step(2, "i=2 (5): pop 3", "3 ≤ 5 bị pop vì không bao giờ thắng 5 ở bên trái. top=6 ⇒ ans[2]=6, push 5.", [["pop", "3"], ["st", "[6,5]"]], mk(2, [6, 5], [null, null, 6, 6, -1], "warning")),
    step(1, "i=1 (1): top=5 > 1", "5 > 1 ⇒ ans[1] = 5, push 1.", [["ans[1]", "5"], ["st", "[6,5,1]"]], mk(1, [6, 5, 1], [null, 5, 6, 6, -1])),
    step(0, "i=0 (2): pop 1 ⇒ top=5", "1 ≤ 2 bị pop; top=5 ⇒ ans[0]=5. Hoàn tất trong O(N)!", [["ans", "5 5 6 6 -1"]], mk(0, [6, 5, 2], [5, 5, 6, 6, -1], "success"), { tone: "success", done: true, output: ["5 5 6 6 -1"] }),
  ]);
}

export function genDequeWindow(cfg: Record<string, any>, lang: "cpp" | "python"): BlockVizScene {
  const code = [
    "int a[] = {4, 2, 7, 1, 5}; int k = 3;",
    "for (int i = 0; i < n; i++) {",
    "    while (!dq.empty() && a[dq.back()] <= a[i]) dq.pop_back();",
    "    dq.push_back(i);",
    "    if (dq.front() <= i - k) dq.pop_front();",
    "    if (i >= k - 1) ans.push_back(a[dq.front()]);",
    "}",
  ];
  const a = [4, 2, 7, 1, 5];
  const mk = (win: [number, number], dq: number[], ans: Array<number | string>) => ({
    rows: [
      { label: "a[]", cells: cells("dq-a", a, { tones: a.reduce<Record<number, VizTone>>((acc, _, idx) => (idx >= win[0] && idx <= win[1] ? { ...acc, [idx]: idx === dq[0] ? "success" : "primary" } : acc), {}) }) },
      { label: "dq(idx)", labelTone: "primary" as const, cells: cells("dq-q", dq.map((idx) => `${idx}(${a[idx]})`)) },
      { label: "max[]", labelTone: "success" as const, cells: cells("dq-m", ans.length ? ans : ["—"]) },
    ],
  });
  return scene(cfg, "Deque: Max cửa sổ trượt k = 3 trong O(N)", "STL · Sliding Window Deque", lang, code, [
    step(0, "Khởi tạo", "Duy trì deque lưu chỉ số có giá trị giảm dần từ front → back.", [["k", "3"]], mk([0, 0], [0], [])),
    step(3, "i=1 (2 < 4)", "Thêm 1 vào cuối deque: [0(4), 1(2)].", [["dq", "[0,1]"]], mk([0, 1], [0, 1], [])),
    step(5, "i=2 (7): pop 1,0", "7 ≥ 2 và 4 ⇒ pop hết, push 2. Đủ cửa sổ [0..2]: max = 7!", [["max", "7"]], mk([0, 2], [2], [7]), { tone: "success" }),
    step(5, "i=3 (1): cửa sổ [1..3]", "Push 3. front=2 còn trong [1..3] ⇒ max = 7.", [["max", "7"]], mk([1, 3], [2, 3], [7, 7])),
    step(5, "i=4 (5): pop 3, front=2 hết hạn", "5 ≥ 1 pop 3; index 2 ≤ 4-3 bị pop_front ⇒ max = 5!", [["ans", "7 7 5"]], mk([2, 4], [4], [7, 7, 5]), { tone: "success", done: true, output: ["7 7 5"] }),
  ]);
}

export function genHeapPq(cfg: Record<string, any>, lang: "cpp" | "python"): BlockVizScene {
  const code = [
    "priority_queue<int> lo; // max-heap nửa trái",
    "priority_queue<int, vector<int>, greater<int>> hi; // min-heap",
    "lo.push(x); hi.push(lo.top()); lo.pop();",
    "if (hi.size() > lo.size()) { lo.push(hi.top()); hi.pop(); }",
    "median = lo.top();",
  ];
  const mk = (lo: number[], hi: number[], med: string) => ({
    rows: [
      { label: "lo(max)", labelTone: "primary" as const, cells: cells("hp-l", lo.length ? lo : ["—"], { tones: lo.length ? { 0: "primary" } : undefined }) },
      { label: "hi(min)", labelTone: "warning" as const, cells: cells("hp-h", hi.length ? hi : ["—"], { tones: hi.length ? { 0: "warning" } : undefined }) },
    ],
    boxes: [{ id: "med", value: med, label: "trung vị", tone: "success" as const }],
  });
  return scene(cfg, "Two Heaps: Tìm trung vị động O(log N)", "STL · Priority Queue", lang, code, [
    step(0, "Thêm 5", "Đưa vào lo rồi cân bằng: lo=[5], hi=[] ⇒ median = 5.", [["x", "5"]], mk([5], [], "5")),
    step(2, "Thêm 2", "lo=[2], hi=[5] ⇒ median = 2.", [["x", "2"]], mk([2], [5], "2")),
    step(3, "Thêm 8", "Cân bằng kích thước: lo=[5,2], hi=[8] ⇒ median = 5!", [["x", "8"], ["med", "5"]], mk([5, 2], [8], "5"), { tone: "success" }),
    step(3, "Thêm 1", "Nửa trái luôn ≤ nửa phải: lo=[2,1], hi=[5,8] ⇒ median = 2.", [["x", "1"], ["med", "2"]], mk([2, 1], [5, 8], "2")),
    step(4, "Thêm 10", "Hoàn tất 5 số: lo=[5,2,1], hi=[8,10] ⇒ median = 5!", [["med", "5"]], mk([5, 2, 1], [8, 10], "5"), { tone: "success", done: true, output: ["5 2 5 2 5"] }),
  ]);
}

export function genCoordCompress(cfg: Record<string, any>, lang: "cpp" | "python"): BlockVizScene {
  const code = [
    "vector<long long> a = {1000000000, -5, 42, -5};",
    "auto vals = a;",
    "sort(vals.begin(), vals.end());",
    "vals.erase(unique(vals.begin(), vals.end()), vals.end());",
    "for (auto &x : a) x = lower_bound(vals.begin(), vals.end(), x) - vals.begin();",
  ];
  return scene(cfg, "Nén tọa độ (Coordinate Compression)", "STL · Compression", lang, code, [
    step(0, "Giá trị rất lớn / âm", "Không thể tạo mảng freq[10⁹]. Ta giữ thứ tự tương đối bằng chỉ số nhỏ 0..2.", [["n", "4"]], {
      rows: [{ label: "a[]", cells: cells("cc-a", ["10⁹", "-5", "42", "-5"]) }],
    }),
    step(3, "sort + unique", "Sắp tăng và xóa trùng ⇒ vals = [-5, 42, 10⁹].", [["vals", "[-5,42,10⁹]"]], {
      rows: [
        { label: "a[]", cells: cells("cc-a", ["10⁹", "-5", "42", "-5"]) },
        { label: "vals[]", labelTone: "primary", cells: cells("cc-v", ["-5", "42", "10⁹"], { tones: { 0: "primary", 1: "primary", 2: "primary" } }) },
      ],
    }),
    step(4, "lower_bound ánh xạ", "Mỗi số đổi sang vị trí trong vals: [2, 0, 1, 0]. Thứ tự lớn-nhỏ giữ nguyên 100%!", [["kq", "2 0 1 0"]], {
      rows: [
        { label: "a nén", labelTone: "success", cells: cells("cc-r", [2, 0, 1, 0], { tones: { 0: "success", 1: "success", 2: "success", 3: "success" } }) },
        { label: "vals[]", cells: cells("cc-v", ["-5", "42", "10⁹"]) },
      ],
    }, { tone: "success", done: true, output: ["2 0 1 0"] }),
  ]);
}

export function genDsuViz(cfg: Record<string, any>, lang: "cpp" | "python"): BlockVizScene {
  const code = [
    "int find(int x) { return par[x] == x ? x : par[x] = find(par[x]); }",
    "void unite(int a, int b) {",
    "    a = find(a); b = find(b); if (a == b) return;",
    "    if (sz[a] < sz[b]) swap(a, b);",
    "    par[b] = a; sz[a] += sz[b];",
    "}",
  ];
  const mk = (par: number[], sz: number[], tones: Record<number, VizTone | "done">) => ({
    rows: [
      { label: "par[]", labelTone: "primary" as const, cells: cells("dsu-p", par, { labels: ["1", "2", "3", "4"], tones }) },
      { label: "sz[]", cells: cells("dsu-s", sz, { labels: ["1", "2", "3", "4"] }) },
    ],
  });
  return scene(cfg, "DSU: Gộp theo kích thước & Nén đường", "DSU · Union-Find", lang, code, [
    step(0, "Ban đầu 4 tập rời", "Mỗi đỉnh tự làm gốc của chính nó: par[i] = i, sz[i] = 1.", [["tập", "4"]], mk([1, 2, 3, 4], [1, 1, 1, 1], {})),
    step(4, "unite(1, 2)", "Gắn 2 dưới 1 ⇒ par[2]=1, sz[1]=2.", [["merge", "1←2"]], mk([1, 1, 3, 4], [2, 1, 1, 1], { 0: "primary", 1: "success" })),
    step(4, "unite(3, 4)", "Gắn 4 dưới 3 ⇒ par[4]=3, sz[3]=2.", [["merge", "3←4"]], mk([1, 1, 3, 3], [2, 1, 2, 1], { 2: "primary", 3: "success" })),
    step(4, "unite(2, 4)", "find(2)=1, find(4)=3 ⇒ gắn 3 dưới 1. Nén đường giúp find(4) trỏ thẳng về 1!", [["gốc", "1"], ["sz[1]", "4"]], mk([1, 1, 1, 1], [4, 1, 2, 1], { 0: "success", 1: "done", 2: "done", 3: "done" }), { tone: "success", done: true, output: ["find(4) = 1"] }),
  ]);
}

/* ═══════════ 2. Đồ Thị Ch2–Ch3 ═══════════ */

export function genGraphIntro(cfg: Record<string, any>, lang: "cpp" | "python"): BlockVizScene {
  const code = [
    "vector<int> adj[n + 1];",
    "adj[u].push_back(v); adj[v].push_back(u);",
    "int dx[] = {-1, 1, 0, 0}, dy[] = {0, 0, -1, 1};",
  ];
  return scene(cfg, "Danh sách kề & Lưới 4 hướng", "Graph · Representation", lang, code, [
    step(0, "Đồ thị 4 đỉnh", "Cạnh: (1-2), (1-3), (2-4). Lưu bằng adj[u] chỉ tốn O(N + M) bộ nhớ.", [["N,M", "4,3"]], {
      rows: [
        { label: "adj[1]", cells: cells("gi1", [2, 3]) },
        { label: "adj[2]", cells: cells("gi2", [1, 4]) },
        { label: "adj[3]", cells: cells("gi3", [1]) },
        { label: "adj[4]", cells: cells("gi4", [2]) },
      ],
    }),
    step(2, "Đồ thị lưới (dx, dy)", "Từ ô (1,1), cộng (dx,dy) đi đúng 4 ô kề trên/dưới/trái/phải.", [["ô tâm", "(1,1)"]], {
      grid: makeGrid("gg", [["·", "↑", "·"], ["←", "X", "→"], ["·", "↓", "·"]], {
        rowLabels: ["0", "1", "2"],
        colLabels: ["0", "1", "2"],
        tones: { "1,1": "primary", "0,1": "success", "2,1": "success", "1,0": "success", "1,2": "success" },
      }),
    }, { tone: "success", done: true }),
  ]);
}

export function genDfsViz(cfg: Record<string, any>, lang: "cpp" | "python"): BlockVizScene {
  const code = [
    "void dfs(int u) {",
    "    vis[u] = 1; tin[u] = ++timer;",
    "    for (int v : adj[u]) if (!vis[v]) dfs(v);",
    "    tout[u] = timer;",
    "}",
  ];
  const mk = (vis: number[], tin: Array<number | string>, tout: Array<number | string>, st: number[]) => ({
    rows: [
      { label: "tin[]", labelTone: "primary" as const, cells: cells("df-in", tin, { labels: ["1", "2", "3", "4"] }) },
      { label: "tout[]", labelTone: "warning" as const, cells: cells("df-out", tout, { labels: ["1", "2", "3", "4"] }) },
      { label: "vis[]", cells: cells("df-v", vis, { labels: ["1", "2", "3", "4"], tones: vis.reduce<Record<number, VizTone>>((a, v, i) => (v ? { ...a, [i]: "success" } : a), {}) }) },
      { label: "stack", cells: cells("df-s", st.length ? st : ["—"]) },
    ],
  });
  return scene(cfg, "DFS: Call Stack & thời điểm tin/tout", "Graph · DFS", lang, code, [
    step(1, "Vào đỉnh 1", "Đánh dấu vis[1]=1, gán tin[1]=1. Cây: 1-2, 1-3, 2-4.", [["timer", "1"]], mk([1, 0, 0, 0], [1, "·", "·", "·"], ["·", "·", "·", "·"], [1])),
    step(2, "Đi sâu 1 → 2 → 4", "Đánh dấu tin[2]=2, tin[4]=3. Đỉnh 4 là lá ⇒ quay lui!", [["timer", "3"]], mk([1, 1, 0, 1], [1, 2, "·", 3], ["·", "·", "·", 3], [1, 2, 4])),
    step(3, "Rời 2, sang 3", "tout[2]=3 (cây con của 2 là [2..3]). Thăm 3 ⇒ tin[3]=tout[3]=4.", [["timer", "4"]], mk([1, 1, 1, 1], [1, 2, 4, 3], ["·", 3, 4, 3], [1, 3])),
    step(3, "Rời 1 — Hoàn tất!", "tout[1]=4: mọi đỉnh con u có tin[v]..tout[v] nằm trọn trong [tin[u], tout[u]]!", [["thứ tự", "1 2 4 3"]], mk([1, 1, 1, 1], [1, 2, 4, 3], [4, 3, 4, 3], []), { tone: "success", done: true, output: ["1 2 4 3"] }),
  ]);
}

export function genBfsViz(cfg: Record<string, any>, lang: "cpp" | "python"): BlockVizScene {
  const code = [
    "queue<int> q; q.push(s); d[s] = 0;",
    "while (!q.empty()) {",
    "    int u = q.front(); q.pop();",
    "    for (int v : adj[u]) if (d[v] == -1) {",
    "        d[v] = d[u] + 1; q.push(v);",
    "    }",
    "}",
  ];
  const mk = (d: Array<number | string>, q: number[], tones: Record<number, VizTone | "done">) => ({
    rows: [
      { label: "d[]", labelTone: "success" as const, cells: cells("bf-d", d, { labels: ["1", "2", "3", "4", "5"], tones }) },
      { label: "queue", labelTone: "primary" as const, cells: cells("bf-q", q.length ? q : ["rỗng"]) },
    ],
  });
  return scene(cfg, "BFS: Loang từng tầng d = 0, 1, 2", "Graph · BFS", lang, code, [
    step(0, "Nguồn s=1", "Khởi tạo d[1]=0, đẩy 1 vào queue. Cạnh: 1-2, 1-3, 2-4, 3-4, 4-5.", [["q", "[1]"]], mk([0, "∞", "∞", "∞", "∞"], [1], { 0: "primary" })),
    step(4, "Tầng d=1: từ 1", "Pop 1 ⇒ thăm kề 2, 3 với d=1. Đẩy 2, 3 vào queue.", [["u", "1"]], mk([0, 1, 1, "∞", "∞"], [2, 3], { 0: "done", 1: "primary", 2: "primary" })),
    step(4, "Tầng d=2: từ 2 & 3", "Pop 2 ⇒ gán d[4]=2. Pop 3 ⇒ 4 đã thăm nên bỏ qua.", [["u", "2,3"]], mk([0, 1, 1, 2, "∞"], [4], { 0: "done", 1: "done", 2: "done", 3: "primary" })),
    step(4, "Tầng d=3: tới 5!", "Pop 4 ⇒ gán d[5]=3. Khoảng cách ngắn nhất theo số cạnh đã xong!", [["d[5]", "3"]], mk([0, 1, 1, 2, 3], [], { 0: "done", 1: "done", 2: "done", 3: "done", 4: "success" }), { tone: "success", done: true, output: ["0 1 1 2 3"] }),
  ]);
}

export function genBfs01Viz(cfg: Record<string, any>, lang: "cpp" | "python"): BlockVizScene {
  const code = [
    "deque<int> dq; dq.push_front(s); d[s] = 0;",
    "while (!dq.empty()) {",
    "    int u = dq.front(); dq.pop_front();",
    "    for (auto [v, w] : adj[u]) if (d[u] + w < d[v]) {",
    "        d[v] = d[u] + w;",
    "        if (w == 0) dq.push_front(v); else dq.push_back(v);",
    "    }",
    "}",
  ];
  const mk = (d: Array<number | string>, dq: number[]) => ({
    rows: [
      { label: "d[]", labelTone: "success" as const, cells: cells("b01-d", d, { labels: ["1", "2", "3", "4"] }) },
      { label: "deque", labelTone: "primary" as const, cells: cells("b01-q", dq.length ? dq : ["—"]) },
    ],
  });
  return scene(cfg, "0-1 BFS: Trọng số 0 đẩy đầu, 1 đẩy cuối", "Graph · 0-1 BFS", lang, code, [
    step(0, "Nguồn s=1", "Cạnh: 1→2(w=1), 1→3(w=0), 3→2(w=0), 2→4(w=1).", [["dq", "[1]"]], mk([0, "∞", "∞", "∞"], [1])),
    step(5, "Từ 1: push_front(3), push_back(2)", "w=0 ưu tiên đầu deque để giữ thứ tự tăng dần không cần heap!", [["dq", "[3, 2]"]], mk([0, 1, 0, "∞"], [3, 2])),
    step(5, "Pop 3: nới 3→2 (w=0)!", "d[2] cải thiện 1 → 0, đẩy 2 lên đầu deque.", [["d[2]", "0"]], mk([0, 0, 0, "∞"], [2, 2]), { tone: "warning" }),
    step(5, "Pop 2: tới 4 với w=1", "d[4] = 0 + 1 = 1! Toàn bộ chạy trong O(V + E)!", [["d[4]", "1"]], mk([0, 0, 0, 1], [], ), { tone: "success", done: true, output: ["0 0 0 1"] }),
  ]);
}

export function genCycleBipartiteViz(cfg: Record<string, any>, lang: "cpp" | "python"): BlockVizScene {
  const code = [
    "// 0: chưa thăm, 1: đang thăm (trên stack), 2: đã xong",
    "if (state[v] == 1) hasCycle = true;",
    "// Tô 2 màu BFS/DFS cho đồ thị hai phía:",
    "if (color[v] == -1) color[v] = color[u] ^ 1;",
    "else if (color[v] == color[u]) isBipartite = false;",
  ];
  return scene(cfg, "Chu trình 3 màu & Kiểm tra đồ thị hai phía", "Graph · Cycle & Bipartite", lang, code, [
    step(0, "3 màu phát hiện chu trình", "Nếu gặp cạnh hướng tới đỉnh đang có state=1 (trên call stack) ⇒ tồn tại chu trình!", [["1→2→3→1", "back-edge"]], {
      rows: [{ label: "state[]", labelTone: "primary", cells: cells("cb-s", [1, 1, 1, 0], { labels: ["1", "2", "3", "4"], tones: { 0: "warning", 1: "warning", 2: "error" } }) }],
    }),
    step(3, "Tô 2 màu hai phía (0/1)", "Cạnh 1-2-3: 1(màu 0), 2(màu 1), 3(màu 0) — hợp lệ.", [["màu", "0,1,0"]], {
      rows: [{ label: "color[]", labelTone: "success", cells: cells("cb-c", [0, 1, 0], { labels: ["1", "2", "3"], tones: { 0: "primary", 1: "warning", 2: "primary" } }) }],
    }),
    step(4, "Phát hiện xung đột màu!", "Nếu thêm cạnh (1,3): color[1]==color[3]==0 ⇒ chu trình lẻ ⇒ KHÔNG hai phía!", [["isBip", "false"]], {
      rows: [{ label: "color[]", cells: cells("cb-e", [0, 1, 0], { labels: ["1", "2", "3"], tones: { 0: "error", 1: "warning", 2: "error" } }) }],
    }, { tone: "error", done: true, output: ["NOT BIPARTITE"] }),
  ]);
}

export function genTopoDagViz(cfg: Record<string, any>, lang: "cpp" | "python"): BlockVizScene {
  const code = [
    "queue<int> q; // đẩy mọi đỉnh indeg[u] == 0",
    "while (!q.empty()) {",
    "    int u = q.front(); q.pop(); topo.push_back(u);",
    "    for (int v : adj[u]) {",
    "        dp[v] = max(dp[v], dp[u] + 1);",
    "        if (--indeg[v] == 0) q.push(v);",
    "    }",
    "}",
  ];
  const mk = (ind: number[], dp: number[], topo: number[]) => ({
    rows: [
      { label: "indeg[]", cells: cells("td-i", ind, { labels: ["1", "2", "3", "4"] }) },
      { label: "dp[]", labelTone: "warning" as const, cells: cells("td-d", dp, { labels: ["1", "2", "3", "4"] }) },
      { label: "topo[]", labelTone: "success" as const, cells: cells("td-t", topo.length ? topo : ["—"]) },
    ],
  });
  return scene(cfg, "Kahn Topo Sort & DP trên DAG", "Graph · Topo & DAG DP", lang, code, [
    step(0, "Đếm bán bậc vào", "DAG: 1→2, 1→3, 2→4, 3→4. Chỉ đỉnh 1 có indeg=0 ⇒ vào queue.", [["q", "[1]"]], mk([0, 1, 1, 2], [0, 0, 0, 0], [])),
    step(5, "Xử lý đỉnh 1", "Giảm indeg[2], indeg[3] về 0; cập nhật dp[2]=1, dp[3]=1.", [["q", "[2,3]"]], mk([0, 0, 0, 2], [0, 1, 1, 0], [1])),
    step(5, "Xử lý đỉnh 2 và 3", "dp[4] = max(dp[2], dp[3]) + 1 = 2; indeg[4] giảm 2 → 0.", [["q", "[4]"]], mk([0, 0, 0, 0], [0, 1, 1, 2], [1, 2, 3])),
    step(2, "Hoàn tất thứ tự Topo", "topo = [1,2,3,4], đủ N đỉnh ⇒ đồ thị không có chu trình!", [["dp[4]", "2"]], mk([0, 0, 0, 0], [0, 1, 1, 2], [1, 2, 3, 4]), { tone: "success", done: true, output: ["1 2 3 4"] }),
  ]);
}

export function genGraphAlgo(cfg: Record<string, any>, lang: "cpp" | "python"): BlockVizScene {
  const t = String(cfg.title || "").toLowerCase();
  if (t.includes("bellman")) {
    const code = [
      "d[s] = 0;",
      "for (int i = 1; i <= n; i++) {",
      "    for (auto [u, v, w] : edges)",
      "        if (d[u] < INF && d[u] + w < d[v]) d[v] = d[u] + w;",
      "}",
    ];
    return scene(cfg, "Bellman-Ford: N-1 lượt & bắt chu trình âm", "Graph · Bellman-Ford", lang, code, [
      step(0, "Khởi tạo", "Đồ thị có cạnh âm: 1→2(4), 1→3(5), 3→2(-3), 2→4(2).", [["lượt", "0"]], { rows: [{ label: "d[]", cells: cells("bf-0", [0, "∞", "∞", "∞"], { labels: ["1", "2", "3", "4"] }) }] }),
      step(3, "Lượt 1", "Nới 1→2, 1→3, 3→2 (d[2] từ 4 xuống 2!), 2→4.", [["lượt", "1"]], { rows: [{ label: "d[]", cells: cells("bf-1", [0, 2, 5, 4], { labels: ["1", "2", "3", "4"], tones: { 1: "warning", 3: "primary" } }) }] }),
      step(3, "Lượt 2..N-1 ổn định", "Không còn cạnh nào nới được ⇒ nếu lượt N vẫn đổi tức có chu trình âm!", [["âm?", "không"]], { rows: [{ label: "d[]", labelTone: "success", cells: cells("bf-2", [0, 2, 5, 4], { labels: ["1", "2", "3", "4"], tones: { 0: "done", 1: "done", 2: "done", 3: "success" } }) }] }, { tone: "success", done: true, output: ["0 2 5 4"] }),
    ]);
  }
  if (t.includes("kruskal")) {
    const code = [
      "sort(edges.begin(), edges.end()); // theo w tăng dần",
      "for (auto [w, u, v] : edges)",
      "    if (dsu.unite(u, v)) mstWeight += w;",
    ];
    return scene(cfg, "Kruskal + DSU: Chọn cạnh nhỏ nhất né chu trình", "MST · Kruskal", lang, code, [
      step(0, "Sắp xếp cạnh", "Thứ tự cạnh tăng dần: (1-2:1), (2-3:2), (1-3:3), (3-4:4).", [["MST", "0"]], { rows: [{ label: "cạnh", cells: cells("kr", ["1-2:1", "2-3:2", "1-3:3", "3-4:4"], { size: "md" }) }] }),
      step(2, "Chọn (1-2:1) & (2-3:2)", "Hai đỉnh khác gốc ⇒ gộp vào MST, tổng = 3.", [["MST", "3"]], { rows: [{ label: "cạnh", cells: cells("kr", ["✓1-2:1", "✓2-3:2", "1-3:3", "3-4:4"], { tones: { 0: "success", 1: "success" }, size: "md" }) }] }),
      step(2, "Bỏ (1-3:3) vì tạo chu trình!", "find(1) == find(3) ⇒ bỏ qua cạnh này.", [["bỏ", "1-3:3"]], { rows: [{ label: "cạnh", cells: cells("kr", ["✓1-2:1", "✓2-3:2", "✗1-3:3", "3-4:4"], { tones: { 0: "done", 1: "done", 2: "error" }, size: "md" }) }] }, { tone: "warning" }),
      step(2, "Chọn (3-4:4) ⇒ đủ N-1 cạnh!", "Cây khung nhỏ nhất có tổng trọng số = 7.", [["MST", "7"]], { rows: [{ label: "cạnh", cells: cells("kr", ["✓1-2:1", "✓2-3:2", "✗1-3:3", "✓3-4:4"], { tones: { 0: "done", 1: "done", 2: "error", 3: "success" }, dims: [2], size: "md" }) }] }, { tone: "success", done: true, output: ["7"] }),
    ]);
  }
  if (t.includes("prim")) {
    const code = [
      "pq.push({0, 1});",
      "while (!pq.empty()) {",
      "    auto [w, u] = pq.top(); pq.pop();",
      "    if (inMST[u]) continue;",
      "    inMST[u] = 1; mst += w;",
      "    for (auto [v, c] : adj[u]) if (!inMST[v]) pq.push({c, v});",
      "}",
    ];
    return scene(cfg, "Prim + Min-Heap: Mở rộng MST từ đỉnh 1", "MST · Prim", lang, code, [
      step(0, "Bắt đầu tại đỉnh 1", "Đẩy {0,1} vào min-heap. Cạnh: (1-2:1), (1-3:3), (2-3:2), (3-4:4).", [["MST", "0"]], { rows: [{ label: "inMST", cells: cells("pr", [0, 0, 0, 0], { labels: ["1", "2", "3", "4"] }) }] }),
      step(4, "Lấy 1 (w=0) ⇒ nạp 2(1), 3(3)", "Chốt đỉnh 1 vào cây khung, đẩy các cạnh ra ngoài lát cắt.", [["MST", "0"]], { rows: [{ label: "inMST", cells: cells("pr", [1, 0, 0, 0], { labels: ["1", "2", "3", "4"], tones: { 0: "success" } }) }] }),
      step(4, "Lấy 2 (w=1) ⇒ nạp 3(2)", "Đỉnh 2 nhỏ nhất trong heap ⇒ cộng 1, MST=1.", [["MST", "1"]], { rows: [{ label: "inMST", cells: cells("pr", [1, 1, 0, 0], { labels: ["1", "2", "3", "4"], tones: { 0: "done", 1: "success" } }) }] }),
      step(4, "Lấy 3 (w=2), bỏ 3(3), lấy 4 (w=4)", "Hoàn tất 4 đỉnh: MST = 1 + 2 + 4 = 7!", [["MST", "7"]], { rows: [{ label: "inMST", labelTone: "success", cells: cells("pr", [1, 1, 1, 1], { labels: ["1", "2", "3", "4"], tones: { 0: "done", 1: "done", 2: "done", 3: "success" } }) }] }, { tone: "success", done: true, output: ["7"] }),
    ]);
  }
  // Default: Dijkstra
  const code = [
    "d[s] = 0; pq.push({0, s});",
    "while (!pq.empty()) {",
    "    auto [du, u] = pq.top(); pq.pop();",
    "    if (du > d[u]) continue; // bỏ cặp cũ",
    "    for (auto [v, w] : adj[u])",
    "        if (d[u] + w < d[v]) { d[v] = d[u] + w; p[v] = u; pq.push({d[v], v}); }",
    "}",
  ];
  return scene(cfg, "Dijkstra + Min-Heap: Nới cạnh & bỏ cặp lỗi thời", "Graph · Dijkstra", lang, code, [
    step(0, "Nguồn s=1", "Cạnh: 1→2(4), 1→3(1), 3→2(2), 2→4(1).", [["pq", "(0,1)"]], { rows: [{ label: "d[]", cells: cells("dj", [0, "∞", "∞", "∞"], { labels: ["1", "2", "3", "4"], tones: { 0: "primary" } }) }] }),
    step(5, "Pop (0,1) ⇒ nới 2, 3", "d[2]=4, d[3]=1; đẩy (1,3), (4,2) vào min-heap.", [["u", "1"]], { rows: [{ label: "d[]", cells: cells("dj", [0, 4, 1, "∞"], { labels: ["1", "2", "3", "4"], tones: { 0: "done", 2: "primary", 1: "warning" } }) }] }),
    step(5, "Pop (1,3) ⇒ cải thiện d[2]=3!", "1+2 < 4 ⇒ cập nhật d[2]=3, p[2]=3; đẩy (3,2).", [["u", "3"], ["d[2]", "3"]], { rows: [{ label: "d[]", cells: cells("dj", [0, 3, 1, "∞"], { labels: ["1", "2", "3", "4"], tones: { 0: "done", 2: "done", 1: "success" } }) }] }, { tone: "warning" }),
    step(3, "Pop (3,2) ⇒ d[4]=4; bỏ (4,2) cũ!", "Khi pop cặp lỗi thời (4,2), vì 4 > d[2]=3 nên bỏ qua ngay.", [["truy vết", "1→3→2→4"]], { rows: [{ label: "d[]", labelTone: "success", cells: cells("dj", [0, 3, 1, 4], { labels: ["1", "2", "3", "4"], tones: { 0: "done", 1: "done", 2: "done", 3: "success" } }) }] }, { tone: "success", done: true, output: ["0 3 1 4"] }),
  ]);
}

/* ═══════════ 3. Range Queries Ch4 ═══════════ */

export function genSparseTable(cfg: Record<string, any>, lang: "cpp" | "python"): BlockVizScene {
  const code = [
    "for (int i = 0; i < n; i++) st[0][i] = a[i];",
    "for (int k = 1; (1 << k) <= n; k++)",
    "    for (int i = 0; i + (1 << k) <= n; i++)",
    "        st[k][i] = min(st[k-1][i], st[k-1][i + (1 << (k-1))]);",
    "int rmq(int L, int R) { int k = lg[R-L+1]; return min(st[k][L], st[k][R-(1<<k)+1]); }",
  ];
  const g1 = [[4, 2, 7, 1, 5, 3], ["·", "·", "·", "·", "·", "·"], ["·", "·", "·", "·", "·", "·"]];
  const g2 = [[4, 2, 7, 1, 5, 3], [2, 2, 1, 1, 3, "·"], [1, 1, 1, "·", "·", "·"]];
  return scene(cfg, "Sparse Table: RMQ(1, 5) trong O(1)", "Range · Sparse Table", lang, code, [
    step(0, "Tầng k=0 (dài 1)", "Điền trực tiếp a[] = [4, 2, 7, 1, 5, 3] vào st[0].", [["k", "0"]], { grid: makeGrid("st1", g1, { rowLabels: ["k=0", "k=1", "k=2"], colLabels: ["0", "1", "2", "3", "4", "5"] }) }),
    step(3, "Xây k=1 (dài 2), k=2 (dài 4)", "Gộp 2 nửa k-1: st[2][1] = min(st[1][1], st[1][3]) = min(2,1) = 1.", [["st[2][1]", "1"]], { grid: makeGrid("st2", g2, { rowLabels: ["k=0", "k=1", "k=2"], colLabels: ["0", "1", "2", "3", "4", "5"], tones: { "2,1": "primary", "1,1": "warning", "1,3": "warning" } }) }),
    step(4, "Truy vấn RMQ(1, 5)", "len=5 ⇒ k=2 (2²=4). Chồng 2 đoạn [1..4] và [2..5] ⇒ min(1, 1) = 1 trong O(1)!", [["RMQ(1,5)", "1"]], { grid: makeGrid("st3", g2, { rowLabels: ["k=0", "k=1", "k=2"], colLabels: ["0", "1", "2", "3", "4", "5"], tones: { "2,1": "success", "2,2": "success" } }) }, { tone: "success", done: true, output: ["1"] }),
  ]);
}

export function genFenwickTree(cfg: Record<string, any>, lang: "cpp" | "python"): BlockVizScene {
  const code = [
    "void add(int i, int delta) {",
    "    for (; i <= n; i += i & -i) bit[i] += delta;",
    "}",
    "int sum(int i) {",
    "    int s = 0; for (; i > 0; i -= i & -i) s += bit[i]; return s;",
    "}",
  ];
  return scene(cfg, "Fenwick Tree (BIT): Nhảy i ± (i & -i)", "Range · Fenwick BIT", lang, code, [
    step(1, "Cập nhật add(3, +5)", "3 = 011₂ ⇒ i & -i = 1 ⇒ nhảy 3 → 4 → 8.", [["nhảy", "3→4→8"]], {
      rows: [{ label: "bit[1..8]", labelTone: "primary", cells: cells("bt", [0, 0, 5, 5, 0, 0, 0, 5], { labels: ["1", "2", "3", "4", "5", "6", "7", "8"], tones: { 2: "primary", 3: "primary", 7: "primary" } }) }],
    }),
    step(4, "Tính sum(6)", "6 = 110₂ ⇒ cộng bit[6], nhảy 6 - 2 = 4 ⇒ cộng bit[4], về 0!", [["nhảy", "6→4→0"]], {
      rows: [{ label: "bit[1..8]", labelTone: "success", cells: cells("bt2", [0, 0, 5, 5, 0, 0, 0, 5], { labels: ["1", "2", "3", "4", "5", "6", "7", "8"], tones: { 3: "success", 5: "success" } }) }],
    }, { tone: "success", done: true, output: ["5"] }),
  ]);
}

export function genInversionBit(cfg: Record<string, any>, lang: "cpp" | "python"): BlockVizScene {
  const code = [
    "long long inv = 0;",
    "for (int i = n - 1; i >= 0; i--) {",
    "    inv += bit.sum(a[i] - 1); // đếm số nhỏ hơn đã xuất hiện bên phải",
    "    bit.add(a[i], 1);",
    "}",
  ];
  return scene(cfg, "Đếm cặp nghịch thế bằng BIT (phải → trái)", "Range · Inversion BIT", lang, code, [
    step(1, "a = [3, 1, 2]", "Bắt đầu i=2 (2): sum(1)=0, add(2,+1).", [["inv", "0"]], { rows: [{ label: "BIT freq", cells: cells("ib", [0, 1, 0], { labels: ["1", "2", "3"], tones: { 1: "primary" } }) }] }),
    step(2, "i=1 (1): sum(0)=0, add(1,+1)", "Chưa có số nào < 1 bên phải.", [["inv", "0"]], { rows: [{ label: "BIT freq", cells: cells("ib", [1, 1, 0], { labels: ["1", "2", "3"], tones: { 0: "primary" } }) }] }),
    step(2, "i=0 (3): sum(2) = 2!", "Có 2 số (1 và 2) nhỏ hơn 3 bên phải ⇒ cặp (3,1), (3,2). inv = 2!", [["inv", "2"]], { rows: [{ label: "BIT freq", labelTone: "success", cells: cells("ib", [1, 1, 1], { labels: ["1", "2", "3"], tones: { 0: "success", 1: "success", 2: "warning" } }) }] }, { tone: "success", done: true, output: ["2"] }),
  ]);
}

export function genSegmentTree(cfg: Record<string, any>, lang: "cpp" | "python"): BlockVizScene {
  const code = [
    "void update(int id, int l, int r, int pos, int val) {",
    "    if (l == r) { st[id] = val; return; }",
    "    int mid = (l + r) / 2;",
    "    if (pos <= mid) update(2*id, l, mid, pos, val);",
    "    else update(2*id+1, mid+1, r, pos, val);",
    "    st[id] = st[2*id] + st[2*id+1];",
    "}",
  ];
  return scene(cfg, "Segment Tree: Build, Update & Query O(log N)", "Range · Segment Tree", lang, code, [
    step(0, "Mảng a[1..4] = [2, 1, 5, 3]", "Mỗi nút cha lưu tổng hai con: nút [1..4] = 11.", [["root", "11"]], {
      rows: [
        { label: "nút [1..4]", labelTone: "primary", cells: cells("sg0", [11], { labels: ["id=1"], tones: { 0: "primary" } }) },
        { label: "tầng 2", cells: cells("sg1", [3, 8], { labels: ["[1..2]", "[3..4]"] }) },
        { label: "lá a[]", cells: cells("sg2", [2, 1, 5, 3], { labels: ["1", "2", "3", "4"] }) },
      ],
    }),
    step(5, "Cập nhật a[2] = 4 (+3)", "Chỉ cập nhật đúng O(log N) nút tổ tiên trên đường từ lá 2 lên gốc!", [["mới", "14"]], {
      rows: [
        { label: "nút [1..4]", labelTone: "success", cells: cells("sg0", [14], { labels: ["id=1"], tones: { 0: "success" } }) },
        { label: "tầng 2", cells: cells("sg1", [6, 8], { labels: ["[1..2]", "[3..4]"], tones: { 0: "success" } }) },
        { label: "lá a[]", cells: cells("sg2", [2, 4, 5, 3], { labels: ["1", "2", "3", "4"], tones: { 1: "warning" } }) },
      ],
    }, { tone: "success", done: true, output: ["14"] }),
  ]);
}

export function genSegmentTreeLazy(cfg: Record<string, any>, lang: "cpp" | "python"): BlockVizScene {
  const code = [
    "void push(int id, int l, int r) {",
    "    if (!lazy[id]) return;",
    "    int m = (l + r) / 2;",
    "    apply(2*id, l, m, lazy[id]);",
    "    apply(2*id+1, m+1, r, lazy[id]);",
    "    lazy[id] = 0;",
    "}",
  ];
  return scene(cfg, "Lazy Propagation: Ghi nợ & Đẩy xuống khi cần", "Range · Lazy SegTree", lang, code, [
    step(0, "Cộng +5 cả đoạn [1..4]", "Nút [1..4] nhận ngay +5×4 = +20 và ghi nợ lazy[1] = 5, chưa cần xuống lá!", [["lazy[1]", "5"]], {
      rows: [
        { label: "st[]", labelTone: "primary", cells: cells("lz-s", [20, 0, 0], { labels: ["[1..4]", "[1..2]", "[3..4]"], tones: { 0: "primary" } }) },
        { label: "lazy[]", labelTone: "warning", cells: cells("lz-l", [5, 0, 0], { labels: ["1", "2", "3"], tones: { 0: "warning" } }) },
      ],
    }),
    step(4, "Khi truy vấn con [1..2]: push(1)!", "Trả nợ lazy[1]=5 xuống hai con rồi xóa lazy[1]=0. Tổng chi phí vẫn O(log N)!", [["st[2]", "10"], ["st[3]", "10"]], {
      rows: [
        { label: "st[]", labelTone: "success", cells: cells("lz-s", [20, 10, 10], { labels: ["[1..4]", "[1..2]", "[3..4]"], tones: { 1: "success", 2: "success" } }) },
        { label: "lazy[]", cells: cells("lz-l", [0, 5, 5], { labels: ["1", "2", "3"], tones: { 1: "warning", 2: "warning" } }) },
      ],
    }, { tone: "success", done: true, output: ["10"] }),
  ]);
}

/* ═══════════ 4. DP Table & Graph DP (Floyd, LCS, Grid, Interval, Bitmask, Tree) ═══════════ */

export function genDpTable(cfg: Record<string, any>, lang: "cpp" | "python"): BlockVizScene {
  const t = String(cfg.title || "").toLowerCase();
  if (t.includes("floyd")) {
    const code = [
      "for (int k = 1; k <= n; k++)",
      "    for (int i = 1; i <= n; i++)",
      "        for (int j = 1; j <= n; j++)",
      "            d[i][j] = min(d[i][j], d[i][k] + d[k][j]);",
    ];
    return scene(cfg, "Floyd-Warshall: Đỉnh trung gian k", "DP · Floyd-Warshall", lang, code, [
      step(0, "Ban đầu (chưa qua trung gian)", "Cạnh: 1→2(3), 2→3(2), 1→3(10).", [["k", "0"]], {
        grid: makeGrid("fw0", [[0, 3, 10], ["∞", 0, 2], ["∞", "∞", 0]], { rowLabels: ["1", "2", "3"], colLabels: ["1", "2", "3"] }),
      }),
      step(3, "Qua k=2: cải thiện d[1][3]!", "d[1][2] + d[2][3] = 3 + 2 = 5 < 10 ⇒ cập nhật!", [["d[1][3]", "5"]], {
        grid: makeGrid("fw1", [[0, 3, 5], ["∞", 0, 2], ["∞", "∞", 0]], { rowLabels: ["1", "2", "3"], colLabels: ["1", "2", "3"], tones: { "0,2": "success", "0,1": "warning", "1,2": "warning" } }),
      }, { tone: "success", done: true, output: ["5"] }),
    ]);
  }
  if (t.includes("lưới") || t.includes("grid")) {
    const code = [
      "dp[0][0] = 1;",
      "for (int i = 0; i < n; i++) for (int j = 0; j < m; j++) {",
      "    if (grid[i][j] == '#') { dp[i][j] = 0; continue; }",
      "    if (i > 0) dp[i][j] += dp[i-1][j];",
      "    if (j > 0) dp[i][j] += dp[i][j-1];",
      "}",
    ];
    return scene(cfg, "DP trên lưới 2D có vật cản '#'", "DP · Grid 2D", lang, code, [
      step(0, "Gốc (0,0) = 1 cách", "Ô chặn '#' có dp = 0 (không thể đi qua).", [["start", "(0,0)"]], {
        grid: makeGrid("gr0", [[1, 1, 1], [1, "#", 1], [1, "·", "·"]], { rowLabels: ["0", "1", "2"], colLabels: ["0", "1", "2"], tones: { "1,1": "error", "0,0": "primary" } }),
      }),
      step(4, "Cộng từ trên & trái", "dp[2][1] = 0 + 1 = 1; dp[2][2] = 1 + 1 = 2 cách!", [["ans", "2"]], {
        grid: makeGrid("gr1", [[1, 1, 1], [1, "#", 1], [1, 1, 2]], { rowLabels: ["0", "1", "2"], colLabels: ["0", "1", "2"], tones: { "1,1": "error", "2,2": "success" } }),
      }, { tone: "success", done: true, output: ["2"] }),
    ]);
  }
  if (t.includes("interval") || t.includes("đoạn")) {
    const code = [
      "for (int len = 2; len <= n; len++)",
      "    for (int l = 1; l + len - 1 <= n; l++) {",
      "        int r = l + len - 1; dp[l][r] = INF;",
      "        for (int k = l; k < r; k++)",
      "            dp[l][r] = min(dp[l][r], dp[l][k] + dp[k+1][r] + sum(l,r));",
      "    }",
    ];
    return scene(cfg, "Interval DP: Gộp đá theo độ dài len tăng dần", "DP · Interval", lang, code, [
      step(0, "len=1: dp[i][i] = 0", "Đá [3, 2, 4]. Đoạn 1 đống tốn chi phí 0.", [["len", "1"]], {
        grid: makeGrid("iv0", [[0, "·", "·"], ["—", 0, "·"], ["—", "—", 0]], { rowLabels: ["1", "2", "3"], colLabels: ["1", "2", "3"] }),
      }),
      step(4, "len=2 ⇒ dp[1][2]=5, dp[2][3]=6", "Gộp 2 đống kề nhau tốn tổng trọng lượng 2 đống đó.", [["len", "2"]], {
        grid: makeGrid("iv1", [[0, 5, "·"], ["—", 0, 6], ["—", "—", 0]], { rowLabels: ["1", "2", "3"], colLabels: ["1", "2", "3"], tones: { "0,1": "primary", "1,2": "primary" } }),
      }),
      step(4, "len=3 ⇒ dp[1][3] = 14!", "min(0+6+9=15, 5+0+9=14) = 14!", [["ans", "14"]], {
        grid: makeGrid("iv2", [[0, 5, 14], ["—", 0, 6], ["—", "—", 0]], { rowLabels: ["1", "2", "3"], colLabels: ["1", "2", "3"], tones: { "0,2": "success" } }),
      }, { tone: "success", done: true, output: ["14"] }),
    ]);
  }
  // LCS default
  const code = [
    "for (int i = 1; i <= n; i++)",
    "    for (int j = 1; j <= m; j++)",
    "        if (S[i-1] == T[j-1]) dp[i][j] = dp[i-1][j-1] + 1;",
    "        else dp[i][j] = max(dp[i-1][j], dp[i][j-1]);",
  ];
  return scene(cfg, "LCS 2D: So khớp S=\"ABA\" và T=\"BAA\"", "DP · LCS 2D", lang, code, [
    step(0, "Hàng/cột 0 = 0", "Xâu rỗng có LCS = 0.", [["S,T", "ABA,BAA"]], {
      grid: makeGrid("lc0", [[0, 0, 0, 0], [0, "·", "·", "·"], [0, "·", "·", "·"], [0, "·", "·", "·"]], { rowLabels: ["∅", "A", "B", "A"], colLabels: ["∅", "B", "A", "A"] }),
    }),
    step(2, "Khớp chéo +1, lệch lấy max", "Khi ký tự giống nhau: đi chéo dp[i-1][j-1] + 1.", [["dp[2][1]", "1"]], {
      grid: makeGrid("lc1", [[0, 0, 0, 0], [0, 0, 1, 1], [0, 1, 1, 1], [0, 1, 2, 2]], { rowLabels: ["∅", "A", "B", "A"], colLabels: ["∅", "B", "A", "A"], tones: { "1,2": "warning", "2,1": "warning", "3,2": "primary", "3,3": "success" } }),
    }, { tone: "success", done: true, output: ["2 (\"BA\")"] }),
  ]);
}

export function genGraphDp(cfg: Record<string, any>, lang: "cpp" | "python"): BlockVizScene {
  const t = String(cfg.title || "").toLowerCase();
  if (t.includes("tree")) {
    const code = [
      "void dfs(int u, int p) {",
      "    dp[u][0] = 0; dp[u][1] = 1;",
      "    for (int v : adj[u]) if (v != p) {",
      "        dfs(v, u);",
      "        dp[u][0] += max(dp[v][0], dp[v][1]);",
      "        dp[u][1] += dp[v][0];",
      "    }",
      "}",
    ];
    return scene(cfg, "Tree DP: Tập độc lập cực đại (Post-order)", "DP · Tree DP", lang, code, [
      step(1, "Cây đường 1-2-3-4", "Tính từ lá lên gốc: dp[u][0] = không chọn u, dp[u][1] = chọn u.", [["lá 4", "(0,1)"]], {
        rows: [
          { label: "dp[u][0]", cells: cells("tr0", ["·", "·", "·", 0], { labels: ["1", "2", "3", "4"] }) },
          { label: "dp[u][1]", cells: cells("tr1", ["·", "·", "·", 1], { labels: ["1", "2", "3", "4"] }) },
        ],
      }),
      step(5, "Quay lui nút 3 rồi nút 2", "Nút 3: (1,1). Nút 2: (max(1,1)=1, 1+1=2).", [["nút 2", "(1,2)"]], {
        rows: [
          { label: "dp[u][0]", cells: cells("tr0", ["·", 1, 1, 0], { labels: ["1", "2", "3", "4"] }) },
          { label: "dp[u][1]", cells: cells("tr1", ["·", 2, 1, 1], { labels: ["1", "2", "3", "4"] }) },
        ],
      }),
      step(5, "Gốc 1 chốt đáp án!", "dp[1][0]=max(1,2)=2, dp[1][1]=1+1=2 ⇒ tối đa chọn 2 đỉnh không kề nhau!", [["ans", "2"]], {
        rows: [
          { label: "dp[u][0]", labelTone: "success", cells: cells("tr0", [2, 1, 1, 0], { labels: ["1", "2", "3", "4"], tones: { 0: "success" } }) },
          { label: "dp[u][1]", labelTone: "success", cells: cells("tr1", [2, 2, 1, 1], { labels: ["1", "2", "3", "4"], tones: { 0: "success" } }) },
        ],
      }, { tone: "success", done: true, output: ["2"] }),
    ]);
  }
  // Bitmask TSP DP
  const code = [
    "dp[1][0] = 0;",
    "for (int mask = 1; mask < (1 << n); mask++)",
    "    for (int u = 0; u < n; u++) if (mask >> u & 1)",
    "        for (int v = 0; v < n; v++) if (!(mask >> v & 1))",
    "            dp[mask|(1<<v)][v] = min(..., dp[mask][u] + cost[u][v]);",
  ];
  return scene(cfg, "Bitmask DP (TSP): Trạng thái dp[mask][u]", "DP · Bitmask TSP", lang, code, [
    step(0, "mask = 0001₂ (mới thăm 0)", "Chỉ bit 0 bật, chi phí = 0.", [["mask", "0001₂"]], {
      rows: [{ label: "mask→đỉnh", cells: cells("bm", ["0001→0: 0", "0011→1: 10", "0101→2: 15"], { size: "md" }) }],
    }),
    step(4, "Chuyển sang mask 0111₂", "Thêm đỉnh chưa thăm bằng mask | (1 << v)!", [["mask", "0111₂"]], {
      rows: [{ label: "mask→đỉnh", cells: cells("bm", ["0011→1: 10", "0111→2: 25", "1111→3: 35"], { tones: { 1: "warning", 2: "success" }, size: "md" }) }],
    }, { tone: "success", done: true, output: ["O(N²·2^N)"] }),
  ]);
}

/* ═══════════ 5. Trees & Advanced Graphs (Ch2 Advanced) ═══════════ */

export function genEulerTourViz(cfg: Record<string, any>, lang: "cpp" | "python"): BlockVizScene {
  const code = [
    "void dfs(int u, int p) {",
    "    tin[u] = ++timer; flat[timer] = val[u];",
    "    for (int v : adj[u]) if (v != p) dfs(v, u);",
    "    tout[u] = timer;",
    "}",
  ];
  return scene(cfg, "Euler Tour: Trải phẳng cây thành đoạn [tin, tout]", "Tree · Euler Tour", lang, code, [
    step(1, "Cây: 1→2, 1→3, 2→4, 2→5", "Mỗi lần thăm đỉnh u ghi vị trí tin[u] lên mảng flat[].", [["timer", "1..5"]], {
      rows: [
        { label: "flat[]", labelTone: "primary", cells: cells("et-f", [1, 2, 4, 5, 3], { labels: ["t=1", "t=2", "t=3", "t=4", "t=5"], tones: { 1: "success", 2: "success", 3: "success" } }) },
        { label: "[tin,tout]", cells: cells("et-r", ["[1,5]", "[2,4]", "[5,5]", "[3,3]", "[4,4]"], { labels: ["1", "2", "3", "4", "5"], tones: { 1: "success" }, size: "md" }) },
      ],
    }, { tone: "success", done: true, output: ["Subtree(2) = [2..4]"] }),
  ]);
}

export function genLcaViz(cfg: Record<string, any>, lang: "cpp" | "python"): BlockVizScene {
  const code = [
    "if (depth[u] < depth[v]) swap(u, v);",
    "for (int k = LOG - 1; k >= 0; k--)",
    "    if (depth[u] - (1 << k) >= depth[v]) u = up[u][k];",
    "if (u == v) return u;",
    "for (int k = LOG - 1; k >= 0; k--)",
    "    if (up[u][k] != up[v][k]) { u = up[u][k]; v = up[v][k]; }",
    "return up[u][0];",
  ];
  return scene(cfg, "LCA Binary Lifting: Nhảy theo lũy thừa 2^k", "Tree · LCA O(log N)", lang, code, [
    step(2, "Bước 1: Cân bằng độ sâu", "Đỉnh sâu hơn nhảy 2^k bậc cho tới khi depth[u] == depth[v].", [["u,v", "depth 3,3"]], {
      rows: [{ label: "nhảy", cells: cells("lc-u", ["k=2", "k=1 ✓", "k=0"], { tones: { 1: "primary" } }) }],
    }),
    step(5, "Bước 2: Nhảy song song", "Nhảy khi up[u][k] != up[v][k] để dừng ngay dưới LCA.", [["u≠v", "cùng lên"]], {
      rows: [{ label: "vị trí", cells: cells("lc-p", ["u'=2", "v'=3", "LCA=1"], { tones: { 2: "success" }, size: "md" }) }],
    }, { tone: "success", done: true, output: ["LCA = 1"] }),
  ]);
}

export function genTarjanBcViz(cfg: Record<string, any>, lang: "cpp" | "python"): BlockVizScene {
  const code = [
    "tin[u] = low[u] = ++timer;",
    "for (int v : adj[u]) if (v != p) {",
    "    if (tin[v]) low[u] = min(low[u], tin[v]);",
    "    else { dfs(v, u); low[u] = min(low[u], low[v]);",
    "           if (low[v] > tin[u]) bridges.push_back({u, v}); }",
    "}",
  ];
  return scene(cfg, "Tarjan Khớp & Cầu: So sánh low[v] và tin[u]", "Graph · Bridges", lang, code, [
    step(3, "Cạnh (u, v) có back-edge quay lên", "Nếu low[v] ≤ tin[u]: vẫn còn đường vòng về tổ tiên u ⇒ không phải cầu.", [["low[v]≤tin[u]", "an toàn"]], {
      rows: [{ label: "điều kiện", cells: cells("tb", ["tin=2", "low=1", "cầu? KHÔNG"], { tones: { 2: "neutral" }, size: "md" }) }],
    }),
    step(4, "Nếu low[v] > tin[u] ⇒ CẦU!", "Không có đường vòng nào thoát khỏi cây con v ⇒ cắt (u,v) làm rời đồ thị!", [["low[v]>tin[u]", "CẦU"]], {
      rows: [{ label: "điều kiện", cells: cells("tb2", ["tin=2", "low=3", "cầu? CÓ!"], { tones: { 2: "error" }, size: "md" }) }],
    }, { tone: "success", done: true, output: ["bridge(u, v)"] }),
  ]);
}

export function genTarjanSccViz(cfg: Record<string, any>, lang: "cpp" | "python"): BlockVizScene {
  const code = [
    "tin[u] = low[u] = ++timer; st.push(u); onStack[u] = 1;",
    "// ... duyệt kề v, cập nhật low[u] ...",
    "if (low[u] == tin[u]) {",
    "    while (true) { int v = st.top(); st.pop(); onStack[v] = 0; comp[v] = sccCnt; if (v == u) break; }",
    "}",
  ];
  return scene(cfg, "Tarjan SCC: Pop nhóm khi low[u] == tin[u]", "Graph · Tarjan SCC", lang, code, [
    step(0, "Đẩy 1, 2, 3 vào stack tích cực", "Cạnh 3→1 kéo low[3] = low[2] = low[1] = 1.", [["low", "1,1,1"]], {
      rows: [{ label: "stack", labelTone: "primary", cells: cells("sc-s", [1, 2, 3], { tones: { 0: "warning", 1: "warning", 2: "warning" } }) }],
    }),
    step(3, "low[1] == tin[1] ⇒ Pop cả SCC!", "Nhóm {1,2,3} tách thành 1 đỉnh trên đồ thị cô đặc (DAG).", [["SCC #1", "{1,2,3}"]], {
      rows: [{ label: "comp[]", labelTone: "success", cells: cells("sc-c", [1, 1, 1, 2], { labels: ["1", "2", "3", "4"], tones: { 0: "success", 1: "success", 2: "success", 3: "primary" } }) }],
    }, { tone: "success", done: true, output: ["2 SCC"] }),
  ]);
}

export function genHierholzerViz(cfg: Record<string, any>, lang: "cpp" | "python"): BlockVizScene {
  const code = [
    "while (!st.empty()) {",
    "    int u = st.top();",
    "    if (adj[u] còn cạnh chưa đi) { đi tiếp v, đánh dấu cạnh, st.push(v); }",
    "    else { circuit.push_back(u); st.pop(); }",
    "}",
    "reverse(circuit.begin(), circuit.end());",
  ];
  return scene(cfg, "Hierholzer: Stack duyệt cạnh & đảo ngược", "Graph · Euler Circuit", lang, code, [
    step(2, "Đi hết cạnh từ đỉnh 1", "Đẩy dần vào stack tới khi hết cạnh chưa dùng.", [["st", "[1,2,3,1]"]], {
      rows: [{ label: "stack", labelTone: "primary", cells: cells("hz-s", [1, 2, 3, 1]) }],
    }),
    step(3, "Bế tắc ⇒ pop ghi circuit", "Đỉnh hết cạnh được đẩy vào circuit[] rồi đảo ngược ở cuối.", [["circuit", "1→3→2→1"]], {
      rows: [{ label: "circuit", labelTone: "success", cells: cells("hz-c", [1, 3, 2, 1], { tones: { 0: "success", 1: "success", 2: "success", 3: "success" } }) }],
    }, { tone: "success", done: true, output: ["1 3 2 1"] }),
  ]);
}

/* ═══════════ 6. String Algorithms & Tries (Ch3 Advanced) ═══════════ */

export function genArrayHash(cfg: Record<string, any>, lang: "cpp" | "python"): BlockVizScene {
  const code = [
    "H[i] = (H[i-1] * BASE + s[i-1]) % MOD;",
    "P[i] = (P[i-1] * BASE) % MOD;",
    "ll getHash(int l, int r) {",
    "    return (H[r] - H[l-1] * P[r-l+1] % MOD + MOD) % MOD;",
    "}",
  ];
  return scene(cfg, "Rolling Hash: Tiền xử lý H[i] & so khớp O(1)", "String · Rolling Hash", lang, code, [
    step(0, "Xây mảng băm tiền tố", "Với s = \"abca\", H[i] lưu mã băm đoạn s[1..i].", [["BASE", "311"]], {
      rows: [
        { label: "s[]", cells: cells("hs-s", ["a", "b", "c", "a"], { labels: ["1", "2", "3", "4"] }) },
        { label: "H[]", labelTone: "primary", cells: cells("hs-h", ["0", "h(a)", "h(ab)", "h(abc)", "h(abca)"], { size: "md" }) },
      ],
    }),
    step(3, "So khớp s[1..1] và s[4..4] trong O(1)", "Lấy (H[r] - H[l-1]·P[len] + MOD) % MOD — nhớ cộng MOD tránh số âm!", [["bằng?", "true ✓"]], {
      rows: [{ label: "s[]", cells: cells("hs-s2", ["a", "b", "c", "a"], { labels: ["1", "2", "3", "4"], tones: { 0: "success", 3: "success" } }) }],
    }, { tone: "success", done: true, output: ["MATCH O(1)"] }),
  ]);
}

export function genArrayKmp(cfg: Record<string, any>, lang: "cpp" | "python"): BlockVizScene {
  const code = [
    "for (int i = 1; i < n; i++) {",
    "    int j = pi[i - 1];",
    "    while (j > 0 && s[i] != s[j]) j = pi[j - 1];",
    "    if (s[i] == s[j]) j++;",
    "    pi[i] = j;",
    "}",
  ];
  return scene(cfg, "KMP: Mảng tiền tố pi[] & nhảy lùi j = pi[j-1]", "String · KMP", lang, code, [
    step(0, "s = \"ababca\"", "pi[i] là độ dài tiền tố thực sự dài nhất bằng hậu tố của s[0..i].", [["i", "0..5"]], {
      rows: [
        { label: "s[]", cells: cells("km-s", ["a", "b", "a", "b", "c", "a"]) },
        { label: "pi[]", labelTone: "primary", cells: cells("km-p", [0, 0, 1, 2, "·", "·"]) },
      ],
    }),
    step(2, "i=4 ('c'): lệch s[2]='a' ⇒ nhảy lùi!", "j = pi[1] = 0 ⇒ không khớp ⇒ pi[4]=0; sau đó i=5 ('a') ⇒ pi[5]=1.", [["pi[]", "0 0 1 2 0 1"]], {
      rows: [
        { label: "s[]", cells: cells("km-s2", ["a", "b", "a", "b", "c", "a"], { tones: { 4: "error", 5: "success" } }) },
        { label: "pi[]", labelTone: "success", cells: cells("km-p2", [0, 0, 1, 2, 0, 1], { tones: { 2: "primary", 3: "primary", 5: "success" } }) },
      ],
    }, { tone: "success", done: true, output: ["0 0 1 2 0 1"] }),
  ]);
}

export function genArrayZ(cfg: Record<string, any>, lang: "cpp" | "python"): BlockVizScene {
  const code = [
    "int l = 0, r = 0;",
    "for (int i = 1; i < n; i++) {",
    "    if (i <= r) z[i] = min(r - i + 1, z[i - l]);",
    "    while (i + z[i] < n && s[z[i]] == s[i + z[i]]) z[i]++;",
    "    if (i + z[i] - 1 > r) { l = i; r = i + z[i] - 1; }",
    "}",
  ];
  return scene(cfg, "Z-Algorithm: Tái sử dụng Z-box [L, R]", "String · Z-Algorithm", lang, code, [
    step(2, "s = \"aabxaab\"", "Tại i=4, nằm trong Z-box mới mở rộng khớp \"aab\" ⇒ z[4] = 3!", [["[L,R]", "[4,6]"]], {
      rows: [
        { label: "s[]", cells: cells("za-s", ["a", "a", "b", "x", "a", "a", "b"], { tones: { 0: "primary", 1: "primary", 2: "primary", 4: "success", 5: "success", 6: "success" } }) },
        { label: "z[]", labelTone: "success", cells: cells("za-z", [0, 1, 0, 0, 3, 1, 0]) },
      ],
    }, { tone: "success", done: true, output: ["0 1 0 0 3 1 0"] }),
  ]);
}

export function genGraphTrie(cfg: Record<string, any>, lang: "cpp" | "python"): BlockVizScene {
  const code = [
    "void insert(const string &w) {",
    "    int u = 0;",
    "    for (char c : w) {",
    "        int x = c - 'a';",
    "        if (!nxt[u][x]) nxt[u][x] = ++nodes;",
    "        u = nxt[u][x]; cnt[u]++;",
    "    }",
    "    isEnd[u] = 1;",
    "}",
  ];
  return scene(cfg, "Trie: Chia sẻ tiền tố chung cat, car, cab", "Tree · Prefix Trie", lang, code, [
    step(5, "Chèn \"cat\", \"car\", \"cab\"", "Cả 3 từ dùng chung nhánh gốc → 'c' → 'a' (cnt = 3)!", [["cnt('ca')", "3"]], {
      rows: [
        { label: "đường dẫn", labelTone: "primary", cells: cells("tr-p", ["root", "c (3)", "a (3)", "t/r/b"], { tones: { 1: "primary", 2: "primary", 3: "success" }, size: "md" }) },
      ],
    }, { tone: "success", done: true, output: ["prefix('ca') = 3"] }),
  ]);
}

export function genGraphBinaryTrie(cfg: Record<string, any>, lang: "cpp" | "python"): BlockVizScene {
  const code = [
    "int maxXor(int x) {",
    "    int u = 0, ans = 0;",
    "    for (int b = MAXB; b >= 0; b--) {",
    "        int bit = (x >> b) & 1, want = bit ^ 1;",
    "        if (nxt[u][want]) { ans |= (1 << b); u = nxt[u][want]; }",
    "        else u = nxt[u][bit];",
    "    }",
    "    return ans;",
    "}",
  ];
  return scene(cfg, "Binary Trie: Chọn nhánh bit ngược để tối đa XOR", "Tree · Binary Trie", lang, code, [
    step(3, "Tập {3(011), 5(101), 6(110)} — tìm maxXor(3)", "Tại bit cao nhất (b=2): 3 có bit=0 ⇒ ưu tiên nhánh bit=1!", [["want", "1"]], {
      rows: [{ label: "bit b=2..0", cells: cells("bt-x", ["3=011", "5=101 (XOR=6)", "6=110 (XOR=5)"], { tones: { 1: "success" }, size: "md" }) }],
    }, { tone: "success", done: true, output: ["maxXor = 6 (3^5)"] }),
  ]);
}

/* ═══════════ 7. Math & Optimization (Ch4 Advanced) ═══════════ */

export function genAdvancedMath(cfg: Record<string, any>, lang: "cpp" | "python"): BlockVizScene {
  const t = String(cfg.title || "").toLowerCase();
  if (t.includes("euclid") || t.includes("⁻")) {
    const code = [
      "ll extGcd(ll a, ll b, ll &x, ll &y) {",
      "    if (b == 0) { x = 1; y = 0; return a; }",
      "    ll x1, y1, g = extGcd(b, a % b, x1, y1);",
      "    x = y1; y = x1 - (a / b) * y1; return g;",
      "}",
    ];
    return scene(cfg, "Nghịch đảo Modulo bằng Euclid mở rộng", "Math · Mod Inverse", lang, code, [
      step(2, "Tìm 3⁻¹ mod 11", "Giải 3x + 11y = 1: 11 = 3·3 + 2; 3 = 1·2 + 1.", [["a,b", "3,11"]], { rows: [{ label: "bước", cells: cells("mi", ["(3,11)", "(11,3)", "(3,2)", "(2,1)"], { size: "md" }) }] }),
      step(3, "Quay lui tính (x, y)", "Kết quả x = 4, kiểm chứng: 3 × 4 = 12 ≡ 1 (mod 11)!", [["3⁻¹", "4"]], { rows: [{ label: "nghiệm", cells: cells("mi2", ["x=4", "y=-1", "3·4%11=1 ✓"], { tones: { 2: "success" }, size: "md" }) }] }, { tone: "success", done: true, output: ["4"] }),
    ]);
  }
  if (t.includes("ncr") || t.includes("loại trừ")) {
    const code = [
      "ll C(int n, int k) {",
      "    if (k < 0 || k > n) return 0;",
      "    return fact[n] * invF[k] % MOD * invF[n - k] % MOD;",
      "}",
    ];
    return scene(cfg, "Tổ hợp nCr mod p & Bao hàm – Loại trừ", "Math · nCr & PIE", lang, code, [
      step(2, "Tiền xử lý fact[] & invF[]", "Tính C(n, k) trong O(1) sau O(N) tiền xử lý.", [["O(1)", "query"]], { rows: [{ label: "fact[]", cells: cells("nc", ["0!=1", "1!=1", "2!=2", "3!=6", "4!=24"], { size: "md" }) }] }),
      step(2, "Bao hàm – Loại trừ (PIE)", "Dùng |A∪B| = |A|+|B|−|A∩B| (lẻ cộng, chẵn trừ).", [["PIE", "+ / −"]], { rows: [{ label: "công thức", cells: cells("pi", ["+lẻ", "−chẵn", "+3 giao"], { tones: { 0: "success", 1: "error", 2: "success" }, size: "md" }) }] }, { tone: "success", done: true }),
    ]);
  }
  if (t.includes("matrix")) {
    const code = [
      "Matrix matPow(Matrix base, ll e) {",
      "    Matrix res = identity(k);",
      "    while (e > 0) { if (e & 1) res = mul(res, base); base = mul(base, base); e >>= 1; }",
      "    return res;",
      "}",
    ];
    return scene(cfg, "Nhân ma trận lũy thừa nhị phân O(k³ log N)", "Math · Matrix Exp", lang, code, [
      step(2, "Tính T⁵ với T = [[1,1],[1,0]]", "5 = 101₂ ⇒ nhân T¹ · T⁴ trong 3 bước thay vì N=10¹⁸!", [["5", "101₂"]], {
        grid: makeGrid("mx", [[1, 1], [1, 0]], { rowLabels: ["r0", "r1"], colLabels: ["c0", "c1"], tones: { "0,0": "primary", "0,1": "primary", "1,0": "primary" } }),
      }),
      step(3, "Kết quả F(6) = 8", "Ma trận T⁵ = [[8,5],[5,3]] ⇒ đọc ngay F(6) = 8!", [["F(6)", "8"]], {
        grid: makeGrid("mx2", [[8, 5], [5, 3]], { rowLabels: ["r0", "r1"], colLabels: ["c0", "c1"], tones: { "0,0": "success" } }),
      }, { tone: "success", done: true, output: ["8"] }),
    ]);
  }
  if (t.includes("meet")) {
    const code = [
      "genSubsets(a, 0, n/2, leftSums);",
      "genSubsets(a, n/2, n, rightSums);",
      "sort(rightSums.begin(), rightSums.end());",
      "for (ll x : leftSums) ans += countEqual(rightSums, S - x);",
    ];
    return scene(cfg, "Meet-in-the-Middle: Chia đôi N ≤ 40 thành 2 nửa ≤ 20", "Opt · Meet-in-the-Middle", lang, code, [
      step(1, "Tách [1, 2, 4, 5], S = 7", "Trái: {0, 1, 2, 3}. Phải: {0, 4, 5, 9}. Giảm 2⁴⁰ xuống 2·2²⁰!", [["S", "7"]], {
        rows: [
          { label: "leftSums", cells: cells("mm-l", [0, 1, 2, 3]) },
          { label: "rightSums", labelTone: "primary", cells: cells("mm-r", [0, 4, 5, 9]) },
        ],
      }),
      step(3, "Ghép S − x bằng Binary Search", "2+5=7 và 3+4=7 ⇒ 2 cách!", [["ans", "2"]], {
        rows: [
          { label: "leftSums", cells: cells("mm-l2", [0, 1, 2, 3], { tones: { 2: "success", 3: "success" } }) },
          { label: "rightSums", cells: cells("mm-r2", [0, 4, 5, 9], { tones: { 1: "success", 2: "success" } }) },
        ],
      }, { tone: "success", done: true, output: ["2"] }),
    ]);
  }
  // Binary Exponentiation
  const code = [
    "ll res = 1 % m; a %= m;",
    "while (b > 0) {",
    "    if (b & 1) res = res * a % m;",
    "    a = a * a % m; b >>= 1;",
    "}",
  ];
  return scene(cfg, "Lũy thừa nhị phân: 3¹³ mod 1000 (13 = 1101₂)", "Math · Binary Exp", lang, code, [
    step(0, "13 = 1101₂", "Chỉ cần 4 lần bình phương thay vì 13 lần nhân!", [["res,a,b", "1,3,13"]], { rows: [{ label: "bit b", cells: cells("be", ["1(×3)", "0", "1(×81)", "1(×561)"], { tones: { 0: "primary", 2: "primary", 3: "primary" }, size: "md" }) }] }),
    step(3, "bit 0=1: res=3, a=9, b=6", "Nhân vào res khi bit cuối của b là 1.", [["res,a,b", "3,9,6"]], { rows: [{ label: "b=110₂", cells: cells("be", ["res=3", "a=9", "b=6"], { tones: { 0: "success" }, size: "md" }) }] }),
    step(3, "bit 2=1: res=243; bit 3=1: res=323!", "Hoàn tất 3¹³ mod 1000 = 323 trong O(log b)!", [["ans", "323"]], { rows: [{ label: "kết quả", cells: cells("be", ["3¹³ mod 1000 = 323"], { tones: { 0: "success" }, size: "md" }) }] }, { tone: "success", done: true, output: ["323"] }),
  ]);
}

/* ═══════════ 8. Accurate Modes for TDTT & LTTĐ ═══════════ */

export function genDivisorList(cfg: Record<string, any>, lang: "cpp" | "python"): BlockVizScene {
  const n = Number(cfg.n ?? 12);
  const code = lang === "python"
    ? [`for i in range(1, int(${n}**0.5) + 1):`, `    if ${n} % i == 0:`, `        print(i, ${n} // i)`]
    : [`for (int i = 1; i * i <= ${n}; i++)`, `    if (${n} % i == 0) cout << i << " " << ${n}/i << "\\n";`];
  return scene(cfg, `Liệt kê ước của ${n} theo cặp (i, n/i)`, "Số học · Ước O(√N)", lang, code, [
    step(0, `Duyệt i đến √${n}`, `Ước luôn đi thành cặp (i, ${n}/i).`, [["n", `${n}`]], {
      rows: [{ label: "cặp ước", cells: cells("dv", ["(1,12)", "(2,6)", "(3,4)"], { tones: { 0: "primary", 1: "primary", 2: "success" }, size: "md" }) }],
    }, { tone: "success", done: true, output: ["1 2 3 4 6 12"] }),
  ]);
}

export function genPrimeCheckSqrt(cfg: Record<string, any>, lang: "cpp" | "python"): BlockVizScene {
  const n = Number(cfg.n ?? 29);
  const code = lang === "python"
    ? [`for i in range(2, isqrt(${n}) + 1):`, `    if ${n} % i == 0: return False`, `return True`]
    : [`for (int i = 2; i * i <= ${n}; i++)`, `    if (${n} % i == 0) return false;`, `return true;`];
  return scene(cfg, `Kiểm tra số nguyên tố ${n} trong O(√N)`, "Số học · Nguyên tố", lang, code, [
    step(0, `Chỉ thử i = 2..⌊√${n}⌋`, "Nếu có ước lớn hơn √N thì chắc chắn có ước đối ứng nhỏ hơn √N.", [["i", "2..5"]], {
      rows: [{ label: "thử chia", cells: cells("pr", ["2: dư 1", "3: dư 2", "4: dư 1", "5: dư 4"], { tones: { 0: "done", 1: "done", 2: "done", 3: "success" }, size: "md" }) }],
    }, { tone: "success", done: true, output: ["PRIME ✓"] }),
  ]);
}

export function genFactorizeNum(cfg: Record<string, any>, lang: "cpp" | "python"): BlockVizScene {
  const code = lang === "python"
    ? ["d = 2", "while d * d <= n:", "    while n % d == 0: factors.append(d); n //= d", "    d += 1", "if n > 1: factors.append(n)"]
    : ["for (int d = 2; d * d <= n; d++)", "    while (n % d == 0) { factors.push_back(d); n /= d; }", "if (n > 1) factors.push_back(n);"];
  return scene(cfg, "Phân tích thừa số nguyên tố (360)", "Số học · Thừa số NT", lang, code, [
    step(2, "Chia dần 2", "360 → 180 → 90 → 45 (ba thừa số 2).", [["n", "45"]], { rows: [{ label: "thừa số", cells: cells("fn", [2, 2, 2]) }] }),
    step(2, "Chia dần 3, còn lại 5", "45 → 15 → 5; n=5 > 1 là thừa số cuối!", [["kq", "2³·3²·5"]], { rows: [{ label: "thừa số", labelTone: "success", cells: cells("fn2", [2, 2, 2, 3, 3, 5], { tones: { 0: "done", 1: "done", 2: "done", 3: "primary", 4: "primary", 5: "success" } }) }] }, { tone: "success", done: true, output: ["2 2 2 3 3 5"] }),
  ]);
}

export function genPerfectSquareCheck(cfg: Record<string, any>, lang: "cpp" | "python"): BlockVizScene {
  const code = lang === "python"
    ? ["k = math.isqrt(n)", "print(k * k == n)"]
    : ["long long k = sqrt(n);", "cout << (k * k == n);"];
  return scene(cfg, "Kiểm tra số chính phương bằng k = isqrt(n)", "Số học · Chính phương", lang, code, [
    step(1, "So sánh k × k với n", "25 → k=5, 5×5=25 (Đúng!). 26 → k=5, 5×5=25 ≠ 26 (Sai).", [["n=25", "5²=25 ✓"]], {
      rows: [{ label: "test", cells: cells("ps", ["16: 4² ✓", "25: 5² ✓", "26: 5²≠26 ✗"], { tones: { 0: "success", 1: "success", 2: "error" }, size: "md" }) }],
    }, { tone: "success", done: true }),
  ]);
}

export function genActivitySelectViz(cfg: Record<string, any>, lang: "cpp" | "python"): BlockVizScene {
  const code = [
    "sort(a.begin(), a.end()); // theo thời điểm kết thúc r tăng",
    "int lastEnd = -1, cnt = 0;",
    "for (auto [r, l] : a) if (l >= lastEnd) { cnt++; lastEnd = r; }",
  ];
  return scene(cfg, "Activity Selection: Chọn đoạn kết thúc sớm nhất", "Greedy · Intervals", lang, code, [
    step(0, "Sắp xếp theo r tăng dần", "[1,3], [2,5], [3,6], [5,7].", [["lastEnd", "-1"]], {
      rows: [{ label: "đoạn", cells: cells("as", ["[1,3]", "[2,5]", "[3,6]", "[5,7]"], { size: "md" }) }],
    }),
    step(2, "Chọn [1,3], bỏ [2,5], chọn [3,6]", "Chừa nhiều thời gian nhất cho các hoạt động tiếp theo ⇒ tối đa 2 đoạn!", [["cnt", "2"]], {
      rows: [{ label: "đoạn", cells: cells("as2", ["✓[1,3]", "✗[2,5]", "✓[3,6]", "✗[5,7]"], { tones: { 0: "success", 1: "error", 2: "success", 3: "neutral" }, size: "md" }) }],
    }, { tone: "success", done: true, output: ["2"] }),
  ]);
}

export function genDpMinViz(cfg: Record<string, any>, lang: "cpp" | "python"): BlockVizScene {
  const code = [
    "dp[0] = 0;",
    "for (int i = 1; i <= S; i++)",
    "    for (int c : coins) if (c <= i)",
    "        dp[i] = min(dp[i], dp[i - c] + 1);",
  ];
  return scene(cfg, "DP Min: Đổi tiền ít tờ nhất (xu {1,3,4}, S=6)", "DP · Min Cost", lang, code, [
    step(3, "Điền bảng dp[0..6]", "dp[6] = min(dp[5], dp[3], dp[2]) + 1 = min(2,1,2)+1 = 2 (tức 3+3)!", [["dp[6]", "2"]], {
      rows: [{ label: "dp[]", labelTone: "success", cells: cells("dm", [0, 1, 2, 1, 1, 2, 2], { labels: ["0", "1", "2", "3", "4", "5", "6"], tones: { 3: "primary", 6: "success" } }) }],
    }, { tone: "success", done: true, output: ["2"] }),
  ]);
}

export function genKnapsack01Viz(cfg: Record<string, any>, lang: "cpp" | "python"): BlockVizScene {
  const code = [
    "// Bản 2D trực quan: dp[i][w] = max(bỏ i, lấy i)",
    "for (int i = 1; i <= n; i++)",
    "    for (int w = 0; w <= W; w++) {",
    "        dp[i][w] = dp[i-1][w];",
    "        if (w >= wt[i]) dp[i][w] = max(dp[i][w], dp[i-1][w-wt[i]] + val[i]);",
    "    }",
  ];
  return scene(cfg, "Knapsack 0/1: Bảng 2D dp[i][w] → tối ưu 1D", "DP · Knapsack 0/1", lang, code, [
    step(4, "2 món: (w=2,v=3), (w=3,v=4), sức chứa W=5", "Với W=5: lấy cả hai món được tổng giá trị 3 + 4 = 7!", [["ans", "7"]], {
      grid: makeGrid("kp", [[0, 0, 0, 0, 0, 0], [0, 0, 3, 3, 3, 3], [0, 0, 3, 4, 4, 7]], {
        rowLabels: ["i=0", "i=1", "i=2"],
        colLabels: ["0", "1", "2", "3", "4", "5"],
        tones: { "1,2": "primary", "2,3": "warning", "2,5": "success" },
      }),
    }, { tone: "success", done: true, output: ["7"] }),
  ]);
}

export function genStringCompareViz(cfg: Record<string, any>, lang: "cpp" | "python"): BlockVizScene {
  const code = ['s1 = "abc"', 's2 = "abd"', 'print(s1 < s2)  # so từng vị trí từ trái'];
  return scene(cfg, "So sánh chuỗi theo thứ tự từ điển (Lexicographical)", "Chuỗi · So sánh", lang, code, [
    step(2, "So vị trí 0, 1: bằng nhau", "'a'=='a', 'b'=='b' ⇒ đi tới vị trí 2.", [["i", "2"]], {
      rows: [
        { label: "s1", cells: cells("sc1", ["a", "b", "c"], { tones: { 0: "done", 1: "done", 2: "primary" } }) },
        { label: "s2", cells: cells("sc2", ["a", "b", "d"], { tones: { 0: "done", 1: "done", 2: "warning" } }) },
      ],
    }),
    step(2, "Vị trí 2: 'c' < 'd' ⇒ dừng ngay!", "Dựa vào mã ASCII: ord('c')=99 < ord('d')=100 ⇒ s1 < s2!", [["kết quả", "True"]], {
      rows: [
        { label: "s1", cells: cells("sc1b", ["a", "b", "c"], { tones: { 2: "success" } }) },
        { label: "s2", cells: cells("sc2b", ["a", "b", "d"], { tones: { 2: "error" } }) },
      ],
    }, { tone: "success", done: true, output: ["True"] }),
  ]);
}
