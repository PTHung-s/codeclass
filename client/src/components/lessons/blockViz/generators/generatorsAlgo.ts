import type { BlockVizScene, BlockVizStep, VizCell, VizGridCell, VizRow } from "../types";

function wrapCpp(lines: string[], extra = ""): string {
  return `#include <iostream>\n${extra ? extra + "\n" : ""}using namespace std;\n\nint main() {\n${lines.map((l) => "    " + l).join("\n")}\n    return 0;\n}\n`;
}

/* ─── 19. prefix_sum_1d: Approved v12 Tab 2 (build pref[] + O(1) range query) ─── */
export function genPrefixSum1D(cfg: Record<string, any>, lang: "cpp" | "python"): BlockVizScene {
  const isPy = lang === "python";
  const a: number[] = Array.isArray(cfg.array) && cfg.array.length ? cfg.array.map(Number).slice(0, 5) : [3, 5, 2, 6];
  const n = a.length;
  const L = Math.max(1, Math.min(Number(cfg.L ?? 2), n));
  const R = Math.max(L, Math.min(Number(cfg.R ?? n), n));

  const code = isPy
    ? [
        `a = [0, ${a.join(", ")}]`,
        `pref = [0] * ${n + 1}`,
        `for i in range(1, ${n + 1}):`,
        `    pref[i] = pref[i-1] + a[i]`,
        `ans = pref[${R}] - pref[${L - 1}]`,
        `print(ans)`,
      ]
    : [
        `int a[${n + 1}] = {0, ${a.join(", ")}};`,
        `int pref[${n + 1}] = {0};`,
        `for (int i = 1; i <= ${n}; i++) {`,
        `  pref[i] = pref[i-1] + a[i];`,
        `}`,
        `int ans = pref[${R}] - pref[${L - 1}];`,
        `cout << ans;`,
      ];

  const pref: Array<number | null> = [0, ...new Array(n).fill(null)];
  const makeSnap = (activeI: number | null, ans: number | null, queryMode = false) => ({
    rows: [
      {
        label: "a[]",
        offsetCells: 1,
        cells: a.map((v, k) => {
          const idx = k + 1;
          return {
            id: `a-${idx}`,
            value: v,
            label: `a[${idx}]`,
            tone: queryMode
              ? idx >= L && idx <= R ? ("success" as const) : undefined
              : idx === activeI
                ? ("primary" as const)
                : activeI !== null && idx < activeI
                  ? ("done" as const)
                  : undefined,
            dim: queryMode && (idx < L || idx > R),
          };
        }),
      },
      {
        label: "pref[]",
        labelTone: "primary" as const,
        cells: pref.map((v, idx) => ({
          id: `p-${idx}`,
          ptrSlotId: `ptr-p-${idx}`,
          value: v,
          label: `p[${idx}]`,
          ptr: queryMode
            ? idx === R
              ? { label: "+R", tone: "success" as const }
              : idx === L - 1
                ? { label: "−(L-1)", tone: "error" as const }
                : null
            : idx === activeI
              ? { label: `i=${idx}`, tone: "primary" as const }
              : activeI === null && idx === 0 && ans === null
                ? { label: "mốc", tone: "primary" as const }
                : null,
          tone: queryMode
            ? idx === R ? ("success" as const) : idx === L - 1 ? ("error" as const) : undefined
            : idx === activeI
              ? ("primary" as const)
              : v !== null
                ? ("done" as const)
                : undefined,
          dim: queryMode && idx !== R && idx !== L - 1,
        })),
      },
    ],
    boxes: [{ id: "var-ans", value: ans, label: "ans", ptr: ans !== null ? { label: "O(1)", tone: "success" as const } : null, tone: ans !== null ? ("success" as const) : undefined }],
  });

  const steps: BlockVizStep[] = [
    {
      line: 1,
      chip: "pref[0] = 0",
      tone: "primary",
      text: "Dòng 2: Đặt ô mốc pref[0] = 0 để công thức cộng dồn hoạt động đồng nhất từ i = 1.",
      vars: [["pref[0]", "0"], ["ans", "—"]],
      ...makeSnap(null, null),
      output: [],
    },
  ];

  for (let i = 1; i <= n; i++) {
    const prevPref = [...pref];
    steps.push({
      line: 2,
      chip: i === 1 ? `i = 1; 1 <= ${n} → Đúng ✓` : `i++ → ${i}; ${i} <= ${n} → Đúng ✓`,
      tone: "primary",
      text: i === 1 ? `Dòng 3: Bắt đầu vòng for với i = 1 (1 <= ${n} Đúng).` : `Dòng 3: Tăng i thêm +1 (${i - 1} → ${i}), con trỏ trượt sang p[${i}].`,
      vars: [["i", `${i}`], [`pref[${i - 1}]`, `${pref[i - 1]}`], [`a[${i}]`, `${a[i - 1]}`]],
      preVars: i > 1 ? [["i", `${i - 1}`], [`pref[${i - 1}]`, `${pref[i - 1]}`]] : undefined,
      ...makeSnap(i, null),
      preState: i > 1 ? makeSnap(i - 1, null) : undefined,
      ptrMove: i > 1 ? { fromId: `ptr-p-${i - 1}`, toId: `ptr-p-${i}`, toLabel: `i=${i}`, delta: "+1", tone: "primary" } : undefined,
      output: [],
    });

    const pPrev = pref[i - 1]!;
    const val = pPrev + a[i - 1];
    pref[i] = val;
    const postSnap = makeSnap(i, null);
    // Restore prevPref briefly to capture preState cleanly
    const curPref = [...pref];
    for (let k = 0; k < pref.length; k++) pref[k] = prevPref[k];
    const preSnap = makeSnap(i, null);
    for (let k = 0; k < pref.length; k++) pref[k] = curPref[k];

    steps.push({
      line: 3,
      chip: `pref[${i}] = ${pPrev} + ${a[i - 1]} = ${val}`,
      tone: "primary",
      text: `Dòng 4: Cộng pref[${i - 1}] (${pPrev}) với a[${i}] (${a[i - 1]}) → lưu ${val} vào ô pref[${i}].`,
      vars: [["i", `${i}`], [`pref[${i}]`, `${val}`]],
      ...postSnap,
      preState: preSnap,
      flights: [
        { from: `p-${i - 1}`, to: `p-${i}`, value: pPrev, tone: "primary", delay: 0 },
        { from: `a-${i}`, to: `p-${i}`, value: `+${a[i - 1]}`, tone: "primary", delay: 220 },
      ],
      output: [],
    });
  }

  const pR = pref[R]!;
  const pLm1 = pref[L - 1]!;
  const ans = pR - pLm1;

  steps.push(
    {
      line: 2,
      chip: `i++ → ${n + 1}; Thoát vòng lặp`,
      tone: "error",
      text: `Dòng 3: Tăng i lên ${n + 1} vượt quá ${n} → thoát vòng lặp sang bước truy vấn đoạn [${L}..${R}]!`,
      vars: [["i", `${n + 1}`], [`pref[${R}]`, `${pR}`], [`pref[${L - 1}]`, `${pLm1}`]],
      preVars: [["i", `${n}`], [`pref[${n}]`, `${pref[n]}`]],
      ...makeSnap(n + 1, null),
      preState: makeSnap(n, null),
      ptrMove: { fromId: `ptr-p-${n}`, toId: null, exitDx: 42, toLabel: `i=${n + 1}`, delta: "+1", tone: "error" },
      output: [],
    },
    {
      line: isPy ? 4 : 5,
      chip: `ans = ${pR} − ${pLm1} = ${ans}`,
      tone: "success",
      text: `Dòng ${isPy ? 5 : 6}: Tổng đoạn [${L}..${R}] tính trong O(1): lấy pref[${R}] (${pR}) − pref[${L - 1}] (${pLm1}) = ${ans}.`,
      vars: [[`pref[${R}]`, `${pR}`], [`pref[${L - 1}]`, `${pLm1}`], ["ans", `${ans}`]],
      ...makeSnap(null, ans, true),
      preState: makeSnap(null, null, true),
      flights: [
        { from: `p-${R}`, to: "var-ans", value: pR, tone: "success", delay: 0 },
        { from: `p-${L - 1}`, to: "var-ans", value: `−${pLm1}`, tone: "error", delay: 280 },
      ],
      output: [],
    },
    {
      line: isPy ? 5 : 6,
      chip: `In ans = ${ans} → Output`,
      tone: "success",
      text: `Dòng ${isPy ? 6 : 7}: Xuất tổng đoạn ${ans} đi thẳng vào khung Output!`,
      vars: [["ans", `${ans}`], ["Output", `${ans}`]],
      ...makeSnap(null, ans, true),
      output: [ans],
      done: true,
      flights: [{ from: "var-ans", to: "out-0", value: ans, tone: "success" }],
    },
  );

  return {
    title: cfg.title || `Prefix Sum 1D: xây pref[] và tính tổng đoạn [${L}..${R}] trong O(1)`,
    badge: cfg.badge || (isPy ? "Python · Prefix Sum 1D" : "C++ · Prefix Sum 1D"),
    language: lang,
    code,
    runnableCode: isPy ? code.join("\n") : wrapCpp(code),
    hasOutput: true,
    steps,
  };
}

/* ─── 20. diff_array: Difference array range add + prefix sum reconstruction ─── */
export function genDiffArray(cfg: Record<string, any>, lang: "cpp" | "python"): BlockVizScene {
  const isPy = lang === "python";
  const L = Number(cfg.L ?? 1);
  const R = Number(cfg.R ?? 3);
  const val = Number(cfg.val ?? 5);
  const n = 5;

  const code = isPy
    ? [
        `d = [0] * ${n + 1}`,
        `d[${L}] += ${val}`,
        `d[${R + 1}] -= ${val}`,
        `for i in range(1, ${n}): d[i] += d[i-1]`,
        `print(*d[:${n}])`,
      ]
    : [
        `int d[${n + 1}] = {0};`,
        `d[${L}] += ${val};`,
        `d[${R + 1}] -= ${val};`,
        `for (int i = 1; i < ${n}; i++) d[i] += d[i-1];`,
        `for (int i = 0; i < ${n}; i++) cout << d[i] << " ";`,
      ];

  const d0 = new Array(n + 1).fill(0);
  const d1 = [...d0];
  d1[L] += val;
  const d2 = [...d1];
  d2[R + 1] -= val;
  const dFinal = [...d2];
  for (let i = 1; i < n; i++) dFinal[i] += dFinal[i - 1];

  const makeRow = (arr: number[], activeIdx: number | null, tone: "primary" | "success" | "error" | "warning" = "primary", done = false): VizRow[] => [
    {
      label: "d[]",
      cells: arr.slice(0, n).map((v, idx) => ({
        id: `d-${idx}`,
        ptrSlotId: `ptr-d-${idx}`,
        value: v,
        label: `d[${idx}]`,
        ptr: activeIdx === idx ? { label: idx === L ? `+${val}` : idx === R + 1 ? `−${val}` : `i=${idx}`, tone } : null,
        tone: done ? (v > 0 ? "success" : "done") : activeIdx === idx ? tone : undefined,
      })),
    },
  ];

  const steps: BlockVizStep[] = [
    {
      line: 0,
      chip: "Khởi tạo mảng hiệu d[] = 0",
      tone: "primary",
      text: `Dòng 1: Muốn cộng +${val} cho toàn đoạn [${L}..${R}] trong O(1), ta chỉ cần đánh dấu 2 điểm biên trên mảng hiệu d[]!`,
      vars: [["L", `${L}`], ["R", `${R}`], ["val", `+${val}`]],
      rows: makeRow(d0, null),
      output: [],
    },
    {
      line: 1,
      chip: `d[${L}] += ${val} (Điểm bắt đầu)`,
      tone: "success",
      text: `Dòng 2: Đánh dấu điểm bắt đầu cộng: d[${L}] tăng thêm +${val}.`,
      vars: [[`d[${L}]`, `${d1[L]}`]],
      rows: makeRow(d1, L, "success"),
      preState: { rows: makeRow(d0, L, "primary") },
      ptrMove: { fromId: `ptr-d-${L}`, toId: `ptr-d-${L}`, toLabel: `+${val}`, delta: `+${val}`, tone: "success" },
      output: [],
    },
    {
      line: 2,
      chip: `d[${R + 1}] -= ${val} (Điểm kết thúc)`,
      tone: "error",
      text: `Dòng 3: Đánh dấu điểm hủy cộng ngay sau R: d[${R + 1}] giảm đi −${val}.`,
      vars: [[`d[${L}]`, `${d2[L]}`], [`d[${R + 1}]`, `${d2[R + 1]}`]],
      rows: makeRow(d2, R + 1, "error"),
      preState: { rows: makeRow(d1, R + 1, "primary") },
      ptrMove: { fromId: `ptr-d-${R + 1}`, toId: `ptr-d-${R + 1}`, toLabel: `−${val}`, delta: `−${val}`, tone: "error" },
      output: [],
    },
    {
      line: 3,
      chip: "Cộng dồn khôi phục mảng cuối",
      tone: "primary",
      text: `Dòng 4: Quét cộng dồn 1 lượt từ trái sang phải → đúng đoạn [${L}..${R}] nhận +${val}, phần ngoài tự triệt tiêu về 0!`,
      vars: [["d", `[${dFinal.slice(0, n).join(",")}]`]],
      rows: makeRow(dFinal, null, "success", true),
      output: [],
    },
    {
      line: 4,
      chip: "Xuất mảng sau cập nhật → Output",
      tone: "success",
      text: `Dòng 5: Xuất dãy kết quả [${dFinal.slice(0, n).join(" ")}] đi vào khung Output!`,
      vars: [["Output", dFinal.slice(0, n).join(" ")]],
      rows: makeRow(dFinal, null, "success", true),
      output: dFinal.slice(0, n),
      done: true,
      flights: dFinal.slice(0, n).map((v, idx) => ({ from: `d-${idx}`, to: `out-${idx}`, value: v, tone: "success" as const, delay: idx * 200 })),
    },
  ];

  return {
    title: cfg.title || `Mảng hiệu (Difference Array): Cộng +${val} cho đoạn [${L}..${R}] trong O(1)`,
    badge: cfg.badge || (isPy ? "Python · Mảng hiệu" : "C++ · Difference Array"),
    language: lang,
    code,
    runnableCode: isPy ? code.join("\n") : wrapCpp(code),
    hasOutput: true,
    steps,
  };
}

/* ─── 21. prefix_sum_2d: 2D Prefix Sum on a 2x2 / 3x3 grid ─── */
export function genPrefixSum2D(cfg: Record<string, any>, lang: "cpp" | "python"): BlockVizScene {
  const isPy = lang === "python";
  const a = [
    [1, 2, 3],
    [4, 5, 1],
  ];
  const p = [
    [1, 3, 6],
    [5, 12, 16],
  ];
  const code = isPy
    ? [
        `# P[i][j] = a[i][j] + P[i-1][j] + P[i][j-1] - P[i-1][j-1]`,
        `P[1][1] = 1; P[1][2] = 3; P[1][3] = 6`,
        `P[2][1] = 5`,
        `P[2][2] = 5 + 3 + 5 - 1  # = 12`,
        `print(P[2][2])`,
      ]
    : [
        `// P[i][j] = a[i][j] + P[i-1][j] + P[i][j-1] - P[i-1][j-1]`,
        `P[1][1] = 1; P[1][2] = 3; P[1][3] = 6;`,
        `P[2][1] = 5;`,
        `P[2][2] = a[2][2] + P[1][2] + P[2][1] - P[1][1]; // 12`,
        `cout << P[2][2];`,
      ];

  const buildCells = (filled: number, highlight = false): VizGridCell[] => {
    const out: VizGridCell[] = [];
    let k = 0;
    for (let r = 0; r < 2; r++) {
      for (let c = 0; c < 3; c++) {
        k++;
        const isTarget = highlight && r === 1 && c === 1;
        const isSrc = highlight && ((r === 0 && c === 1) || (r === 1 && c === 0));
        const isOverlap = highlight && r === 0 && c === 0;
        out.push({
          id: `p-${r}-${c}`,
          r,
          c,
          value: k <= filled ? p[r][c] : a[r][c],
          tone: isTarget ? "success" : isSrc ? "primary" : isOverlap ? "error" : k <= filled ? "done" : undefined,
          badge: isTarget ? "P" : isOverlap ? "−" : isSrc ? "+" : undefined,
        });
      }
    }
    return out;
  };

  const steps: BlockVizStep[] = [
    {
      line: 1,
      chip: "Xây hàng đầu tiên P[1][1..3]",
      tone: "primary",
      text: "Dòng 2: Tính cộng dồn hàng 1: P[1][1]=1, P[1][2]=3, P[1][3]=6.",
      vars: [["P[1][1]", "1"], ["P[1][2]", "3"], ["P[1][3]", "6"]],
      grid: { rows: 2, cols: 3, rowLabels: ["r=1", "r=2"], colLabels: ["c=1", "c=2", "c=3"], cells: buildCells(3) },
      output: [],
    },
    {
      line: 2,
      chip: "Xây cột đầu tiên P[2][1] = 5",
      tone: "primary",
      text: "Dòng 3: P[2][1] = a[2][1] (4) + P[1][1] (1) = 5.",
      vars: [["P[2][1]", "5"]],
      grid: { rows: 2, cols: 3, rowLabels: ["r=1", "r=2"], colLabels: ["c=1", "c=2", "c=3"], cells: buildCells(4) },
      output: [],
    },
    {
      line: 3,
      chip: "P[2][2] = 5 + 3 + 5 − 1 = 12",
      tone: "success",
      text: "Dòng 4: Công thức bao hàm-loại trừ: cộng ô trên (3) + ô trái (5) + a[2][2] (5) rồi TRỪ góc chồng P[1][1] (1) = 12!",
      vars: [["trên", "+3"], ["trái", "+5"], ["trừ chồng", "−1"], ["P[2][2]", "12"]],
      grid: { rows: 2, cols: 3, rowLabels: ["r=1", "r=2"], colLabels: ["c=1", "c=2", "c=3"], cells: buildCells(5, true) },
      preState: { grid: { rows: 2, cols: 3, rowLabels: ["r=1", "r=2"], colLabels: ["c=1", "c=2", "c=3"], cells: buildCells(4, true) } },
      flights: [
        { from: "p-0-1", to: "p-1-1", value: "+3", tone: "primary", delay: 0 },
        { from: "p-1-0", to: "p-1-1", value: "+5", tone: "primary", delay: 200 },
        { from: "p-0-0", to: "p-1-1", value: "−1", tone: "error", delay: 400 },
      ],
      output: [],
    },
    {
      line: 4,
      chip: "In P[2][2] = 12 → Output",
      tone: "success",
      text: "Dòng 5: Tổng hình chữ nhật con (1,1)..(2,2) bằng 12 được đẩy vào khung Output!",
      vars: [["P[2][2]", "12"], ["Output", "12"]],
      grid: { rows: 2, cols: 3, rowLabels: ["r=1", "r=2"], colLabels: ["c=1", "c=2", "c=3"], cells: buildCells(6, true) },
      output: [12],
      done: true,
      flights: [{ from: "p-1-1", to: "out-0", value: 12, tone: "success" }],
    },
  ];

  return {
    title: cfg.title || "Prefix Sum 2D: Công thức cộng trên + trái − góc chồng chéo",
    badge: cfg.badge || (isPy ? "Python · Prefix Sum 2D" : "C++ · Prefix Sum 2D"),
    language: lang,
    code,
    runnableCode: isPy
      ? `a = [[0,0,0,0],[0,1,2,3],[0,4,5,1]]\nP = [[0]*4 for _ in range(3)]\nfor i in range(1,3):\n    for j in range(1,4):\n        P[i][j] = a[i][j] + P[i-1][j] + P[i][j-1] - P[i-1][j-1]\nprint(P[2][2])`
      : wrapCpp([`int a[3][4]={{0},{0,1,2,3},{0,4,5,1}}, P[3][4]={0};`, `for(int i=1;i<=2;i++) for(int j=1;j<=3;j++) P[i][j]=a[i][j]+P[i-1][j]+P[i][j-1]-P[i-1][j-1];`, `cout << P[2][2];`]),
    hasOutput: true,
    steps,
  };
}

/* ─── 22. freq_marker: Marker array, Frequency array, Dictionary / Set ─── */
export function genFreqMarker(cfg: Record<string, any>, lang: "cpp" | "python"): BlockVizScene {
  const isPy = lang === "python";
  const sourceArr = Array.isArray(cfg.array) && cfg.array.length
    ? cfg.array
    : Array.isArray(cfg.marked) && cfg.marked.length
      ? cfg.marked
      : [3, 1, 3, 2, 3];
  const rawArr: number[] = sourceArr.map(Number).filter((v: number) => Number.isFinite(v) && v >= 0).slice(0, 6);
  const arr = rawArr.length ? rawArr : [3, 1, 3, 2, 3];
  const maxVal = Math.max(...arr, 3);
  const keys: number[] = maxVal <= 5
    ? Array.from({ length: maxVal + 1 }, (_, i) => i)
    : Array.from(new Set(arr)).sort((a, b) => a - b);
  const arrSize = maxVal + 1;
  const isMarker = cfg.mode === "marker";
  const freq: Record<number, number> = {};
  for (const k of keys) freq[k] = 0;
  const queryVal = arr[0];

  const code = isPy
    ? isMarker
      ? [
          `a = [${arr.join(", ")}]`,
          `mark = [0] * ${arrSize}`,
          `for x in a:`,
          `    mark[x] = 1`,
          `print(sum(mark))`,
        ]
      : [
          `a = [${arr.join(", ")}]`,
          `cnt = [0] * ${arrSize}`,
          `for x in a:`,
          `    cnt[x] += 1`,
          `print(cnt[${queryVal}])`,
        ]
    : isMarker
      ? [
          `int a[${arr.length}] = {${arr.join(", ")}};`,
          `int mark[${arrSize}] = {0};`,
          `for (int i = 0; i < ${arr.length}; i++)`,
          `  mark[a[i]] = 1;`,
          `cout << mark[${queryVal}];`,
        ]
      : [
          `int a[${arr.length}] = {${arr.join(", ")}};`,
          `int cnt[${arrSize}] = {0};`,
          `for (int i = 0; i < ${arr.length}; i++)`,
          `  cnt[a[i]]++;`,
          `cout << cnt[${queryVal}];`,
        ];

  const makeRows = (curFreq: Record<number, number>, activeI: number | null, activeVal: number | null, done = false): VizRow[] => [
    {
      label: "a[]",
      cells: arr.map((v, idx) => ({
        id: `a-${idx}`,
        ptrSlotId: `ptr-a-${idx}`,
        value: v,
        label: `a[${idx}]`,
        ptr: !done && activeI === idx ? { label: `i=${idx}`, tone: "primary" } : null,
        tone: activeI === idx ? "primary" : activeI !== null && idx < activeI ? "done" : undefined,
      })),
    },
    {
      label: isMarker ? "mark[]" : "cnt[]",
      labelTone: "success",
      cells: keys.map((val) => {
        const c = curFreq[val] ?? 0;
        return {
          id: `f-${val}`,
          ptrSlotId: `ptr-f-${val}`,
          value: c,
          label: `[${val}]`,
          ptr: activeVal === val ? { label: isMarker ? "=1" : "+1", tone: "success" } : null,
          tone: activeVal === val ? "success" : c > 0 ? "done" : undefined,
        };
      }),
    },
  ];

  const steps: BlockVizStep[] = [
    {
      line: 1,
      chip: isMarker ? "Khởi tạo mark[] = 0" : "Khởi tạo cnt[] = 0",
      tone: "primary",
      text: isMarker
        ? "Dòng 2: Tạo mảng đánh dấu mark[] toàn 0. Mỗi giá trị x xuất hiện sẽ bật mark[x] = 1."
        : "Dòng 2: Tạo mảng đếm tần suất cnt[] toàn 0. Chỉ số của cnt[] chính là GIÁ TRỊ phần tử!",
      vars: [["n", `${arr.length}`]],
      rows: makeRows({ ...freq }, null, null),
      output: [],
    },
  ];

  for (let i = 0; i < arr.length; i++) {
    const v = arr[i];
    const prevFreq = { ...freq };
    freq[v] = isMarker ? 1 : (freq[v] ?? 0) + 1;
    steps.push({
      line: 3,
      chip: isMarker ? `mark[${v}] = 1` : `cnt[${v}]++ → ${freq[v]}`,
      tone: "success",
      text: isMarker
        ? `Phần tử a[${i}] = ${v} → đánh dấu mark[${v}] = 1 (đã xuất hiện!).`
        : `Phần tử a[${i}] = ${v} → tăng ô đếm cnt[${v}] thêm +1 (${prevFreq[v]} → ${freq[v]}).`,
      vars: [["i", `${i}`], ["x", `${v}`], [`${isMarker ? "mark" : "cnt"}[${v}]`, `${freq[v]}`]],
      rows: makeRows({ ...freq }, i, v),
      preState: { rows: makeRows(prevFreq, i, null) },
      flights: [{ from: `a-${i}`, to: `f-${v}`, value: isMarker ? "=1" : "+1", tone: "success" }],
      output: [],
    });
  }

  const queryKey = isPy && isMarker ? -1 : queryVal;
  const ans = isPy && isMarker ? keys.reduce((s, k) => s + (freq[k] ?? 0), 0) : (freq[queryVal] ?? 0);
  const fromId = queryKey >= 0 ? `f-${queryKey}` : `f-${queryVal}`;

  steps.push({
    line: 4,
    chip: `Output: ${ans}`,
    tone: "success",
    text: isPy && isMarker
      ? `Dòng 5: Cộng các ô mark[v] == 1 → có ${ans} giá trị phân biệt, đẩy vào khung Output!`
      : `Dòng 5: Tra trực tiếp O(1) tại ô [${queryVal}] = ${ans} rồi đẩy vào khung Output!`,
    vars: [["Kết quả", `${ans}`], ["Output", `${ans}`]],
    rows: makeRows({ ...freq }, null, queryKey >= 0 ? queryKey : null, true),
    output: [ans],
    done: true,
    flights: [{ from: fromId, to: "out-0", value: ans, tone: "success" }],
  });

  return {
    title: cfg.title || (isMarker ? "Mảng đánh dấu (Marker Array): Kiểm tra tồn tại trong O(1)" : "Mảng tần suất / Dictionary: Đếm số lần xuất hiện từng giá trị"),
    badge: cfg.badge || (isPy ? "Python · Tần suất & Dict" : "C++ · Frequency Array"),
    language: lang,
    code,
    runnableCode: isPy ? code.join("\n") : wrapCpp(code),
    hasOutput: true,
    steps,
  };
}

/* ─── 23. binary_search: L, mid, R sliding bounds with Police `if (a[mid] == x)` ─── */
export function genBinarySearch(cfg: Record<string, any>, lang: "cpp" | "python"): BlockVizScene {
  const isPy = lang === "python";
  const arr: number[] = Array.isArray(cfg.array) && cfg.array.length
    ? cfg.array.map(Number).sort((x, y) => x - y).slice(0, 7)
    : [2, 5, 8, 12, 16, 23];
  const target = Number(cfg.target ?? 16);

  const code = isPy
    ? [
        `L, R = 0, ${arr.length - 1}`,
        `while L <= R:`,
        `    mid = (L + R) // 2`,
        `    if a[mid] == ${target}: print(mid); break`,
        `    if a[mid] < ${target}: L = mid + 1`,
        `    else: R = mid - 1`,
      ]
    : [
        `int L = 0, R = ${arr.length - 1};`,
        `while (L <= R) {`,
        `  int mid = (L + R) / 2;`,
        `  if (a[mid] == ${target}) { cout << mid; break; }`,
        `  if (a[mid] < ${target}) L = mid + 1;`,
        `  else R = mid - 1;`,
        `}`,
      ];

  const makeRow = (L: number, R: number, mid: number | null, midTone: "primary" | "success" | "warning" | "error" = "primary"): VizRow[] => [
    {
      label: "a[]",
      cells: arr.map((v, idx) => {
        const ptrs: string[] = [];
        if (idx === L) ptrs.push("L");
        if (idx === mid) ptrs.push("mid");
        if (idx === R) ptrs.push("R");
        const inRange = idx >= L && idx <= R;
        return {
          id: `a-${idx}`,
          ptrSlotId: `ptr-a-${idx}`,
          value: v,
          label: `[${idx}]`,
          ptr: ptrs.length ? { label: ptrs.join(","), tone: idx === mid ? midTone : idx === L ? "primary" : "warning" } : null,
          tone: idx === mid ? midTone : idx === L ? "primary" : idx === R ? "warning" : undefined,
          dim: !inRange,
          reservePolice: true,
        };
      }),
    },
  ];

  const steps: BlockVizStep[] = [
    {
      line: 0,
      chip: `L = 0, R = ${arr.length - 1}, tìm ${target}`,
      tone: "primary",
      text: `Dòng 1: Mảng đã sắp xếp tăng dần. Đặt đoạn tìm kiếm ban đầu [0..${arr.length - 1}].`,
      vars: [["L", "0"], ["R", `${arr.length - 1}`], ["x", `${target}`]],
      rows: makeRow(0, arr.length - 1, null),
      output: [],
    },
  ];

  let L = 0;
  let R = arr.length - 1;
  let foundIdx = -1;
  let guard = 0;

  while (L <= R && guard++ < 6) {
    const mid = Math.floor((L + R) / 2);
    steps.push({
      line: 2,
      chip: `mid = (${L} + ${R}) / 2 = ${mid}`,
      tone: "primary",
      text: `Dòng 3: Chia đôi đoạn [${L}..${R}] → chọn phần tử chính giữa a[${mid}] = ${arr[mid]}.`,
      vars: [["L", `${L}`], ["mid", `${mid}`], ["R", `${R}`], [`a[mid]`, `${arr[mid]}`]],
      rows: makeRow(L, R, mid, "primary"),
      output: [],
    });

    const eq = arr[mid] === target;
    steps.push({
      line: 3,
      chip: eq ? `a[${mid}] == ${target} → Tìm thấy ✓` : `${arr[mid]} != ${target} → Chưa khớp ✗`,
      preChip: `Kiểm tra: ${arr[mid]} == ${target} ?`,
      tone: eq ? "success" : "error",
      deferVerdict: true,
      text: eq
        ? `Dòng 4: Cảnh sát if thấy a[${mid}] == ${target} Đúng! Xuất chỉ số ${mid} vào Output và dừng ngay!`
        : `Dòng 4: a[${mid}] = ${arr[mid]} khác ${target} → loại bỏ một nửa mảng ở dòng tiếp theo.`,
      vars: [["mid", `${mid}`], [`a[mid]`, `${arr[mid]}`]],
      preVars: [["mid", `${mid}`], ["if", "đang xét..."]],
      rows: makeRow(L, R, mid, eq ? "success" : "error"),
      preState: { rows: makeRow(L, R, mid, "primary") },
      policeCheck: { targetId: `a-${mid}`, cond: `==${target}`, verdict: eq ? "pass" : "destroy", value: arr[mid] },
      output: eq ? [mid] : [],
    });

    if (eq) {
      foundIdx = mid;
      steps.push({
        line: 3,
        chip: `In mid = ${mid} → Output`,
        tone: "success",
        text: `Đẩy chỉ số tìm được ${mid} đi vào khung Output! Chỉ tốn ${guard} bước chia đôi O(log N).`,
        vars: [["mid", `${mid}`], ["Output", `${mid}`]],
        rows: makeRow(L, R, mid, "success"),
        output: [mid],
        done: true,
        flights: [{ from: `a-${mid}`, to: "out-0", value: mid, tone: "success" }],
      });
      break;
    }

    if (arr[mid] < target) {
      const nextL = mid + 1;
      steps.push({
        line: 4,
        chip: `${arr[mid]} < ${target} → L = ${nextL}`,
        tone: "primary",
        text: `Dòng 5: Vì ${arr[mid]} < ${target}, đáp án chỉ có thể nằm bên PHẢI → bỏ hẳn nửa trái, kéo L sang ${nextL}!`,
        vars: [["L", `${nextL}`], ["R", `${R}`]],
        preVars: [["L", `${L}`], ["R", `${R}`]],
        rows: makeRow(nextL, R, null, "primary"),
        preState: { rows: makeRow(L, R, mid, "primary") },
        ptrMove: { fromId: `ptr-a-${L}`, toId: nextL < arr.length ? `ptr-a-${nextL}` : null, toLabel: "L", delta: `→${nextL}`, tone: "primary" },
        output: [],
      });
      L = nextL;
    } else {
      const nextR = mid - 1;
      steps.push({
        line: 5,
        chip: `${arr[mid]} > ${target} → R = ${nextR}`,
        tone: "warning",
        text: `Dòng 6: Vì ${arr[mid]} > ${target}, đáp án chỉ có thể nằm bên TRÁI → bỏ hẳn nửa phải, kéo R về ${nextR}!`,
        vars: [["L", `${L}`], ["R", `${nextR}`]],
        preVars: [["L", `${L}`], ["R", `${R}`]],
        rows: makeRow(L, nextR, null, "warning"),
        preState: { rows: makeRow(L, R, mid, "warning") },
        ptrMove: { fromId: `ptr-a-${R}`, toId: nextR >= 0 ? `ptr-a-${nextR}` : null, toLabel: "R", delta: `→${nextR}`, tone: "warning" },
        output: [],
      });
      R = nextR;
    }
  }

  if (foundIdx === -1) {
    steps.push({
      line: 1,
      chip: "L > R → Không tìm thấy",
      tone: "error",
      text: "L đã vượt qua R → giá trị cần tìm không có trong mảng.",
      vars: [["L", `${L}`], ["R", `${R}`]],
      rows: makeRow(L, R, null),
      output: [-1],
      done: true,
    });
  }

  return {
    title: cfg.title || `Binary Search: Chia đôi liên tiếp tìm x = ${target} trong O(log N)`,
    badge: cfg.badge || (isPy ? "Python · Binary Search" : "C++ · Binary Search"),
    language: lang,
    code,
    runnableCode: isPy
      ? `a = [${arr.join(", ")}]\n` + code.join("\n")
      : wrapCpp([`int a[${arr.length}] = {${arr.join(", ")}};`, ...code]),
    hasOutput: true,
    steps,
  };
}

/* ─── 24. two_pointers: Exact approved v12 Tab 3 (L/R opposite ends + Police if) ─── */
export function genTwoPointers(cfg: Record<string, any>, lang: "cpp" | "python"): BlockVizScene {
  const isPy = lang === "python";
  const arr: number[] = Array.isArray(cfg.array) && cfg.array.length
    ? cfg.array.map(Number).sort((x, y) => x - y).slice(0, 6)
    : [1, 3, 5, 8, 12];
  const target = Number(cfg.target ?? 11);

  const code = isPy
    ? [
        `L, R = 0, ${arr.length - 1}`,
        `while L < R:`,
        `    s = a[L] + a[R]`,
        `    if s == ${target}:`,
        `        print(a[L], a[R]); break`,
        `    if s > ${target}: R -= 1`,
        `    else: L += 1`,
      ]
    : [
        `int L = 0, R = ${arr.length - 1};`,
        `while (L < R) {`,
        `  int s = a[L] + a[R];`,
        `  if (s == ${target}) {`,
        `    cout << a[L] << " " << a[R]; break;`,
        `  }`,
        `  if (s > ${target}) R--;`,
        `  else L++;`,
        `}`,
      ];

  const gtLine = isPy ? 5 : 6;
  const elseLine = isPy ? 6 : 7;

  const makeSnap = (L: number, R: number, s: number | null, sTone: "primary" | "success" | "error" | undefined = undefined, matched = false) => ({
    rows: [
      {
        cells: arr.map((v, idx) => ({
          id: `a-${idx}`,
          ptrSlotId: `ptr-a-${idx}`,
          value: v,
          label: `[${idx}]`,
          ptr: matched && (idx === L || idx === R)
            ? { label: idx === L ? "L ✓" : "R ✓", tone: "success" as const }
            : idx === L
              ? { label: "L", tone: "primary" as const }
              : idx === R
                ? { label: "R", tone: "warning" as const }
                : null,
          tone: matched && (idx === L || idx === R)
            ? ("success" as const)
            : idx === L
              ? ("primary" as const)
              : idx === R
                ? ("warning" as const)
                : undefined,
          dim: idx < L || idx > R,
          reservePolice: true,
        })),
      },
    ],
    boxes: [
      {
        id: "var-s",
        value: s,
        label: "s",
        ptr: s !== null ? { label: "tổng", tone: matched ? ("success" as const) : ("primary" as const) } : null,
        tone: sTone ?? (s !== null ? ("primary" as const) : undefined),
        reservePolice: true,
      },
    ],
  });

  const steps: BlockVizStep[] = [
    {
      line: 0,
      chip: `L = 0, R = ${arr.length - 1}`,
      tone: "primary",
      text: `Dòng 1: Đặt L = 0 (nhỏ nhất) và R = ${arr.length - 1} (lớn nhất) trên mảng đã sắp xếp.`,
      vars: [["L", "0"], ["R", `${arr.length - 1}`], ["target", `${target}`]],
      ...makeSnap(0, arr.length - 1, null),
      output: [],
    },
  ];

  let L = 0;
  let R = arr.length - 1;
  let guard = 0;
  let found = false;
  while (L < R && guard++ < 8) {
    const s = arr[L] + arr[R];
    steps.push({
      line: 2,
      chip: `s = ${arr[L]} + ${arr[R]} = ${s}`,
      tone: "primary",
      text: `Dòng 3: Cộng hai đầu a[${L}] (${arr[L]}) + a[${R}] (${arr[R]}) → lưu s = ${s}.`,
      vars: [["L", `${L}`], ["R", `${R}`], ["s", `${s}`]],
      ...makeSnap(L, R, s, "primary"),
      preState: makeSnap(L, R, null),
      flights: [
        { from: `a-${L}`, to: "var-s", value: arr[L], tone: "primary", delay: 0 },
        { from: `a-${R}`, to: "var-s", value: `+${arr[R]}`, tone: "warning", delay: 260 },
      ],
      output: [],
    });

    if (s === target) {
      found = true;
      steps.push(
        {
          line: 3,
          chip: `${s} == ${target} → Khớp ✓`,
          preChip: `Kiểm tra: ${s} == ${target} ?`,
          tone: "success",
          deferVerdict: true,
          text: `Dòng 4: Cảnh sát if phía dưới s thấy ${s} == ${target} Đúng! Chuẩn bị in cặp (${arr[L]}, ${arr[R]}).`,
          vars: [["L", `${L}`], ["R", `${R}`], ["s", `${s} ✓`]],
          preVars: [["L", `${L}`], ["R", `${R}`], ["if", "đang xét..."]],
          ...makeSnap(L, R, s, "success", true),
          preState: makeSnap(L, R, s, "primary", false),
          policeCheck: { targetId: "var-s", cond: `==${target}`, verdict: "pass", value: s },
          output: [],
        },
        {
          line: 4,
          chip: `In ${arr[L]} và ${arr[R]} → Output`,
          tone: "success",
          text: `Dòng 5: Đẩy hai khối ${arr[L]} và ${arr[R]} vào khung Output rồi break thoát vòng lặp!`,
          vars: [["a[L]", `${arr[L]}`], ["a[R]", `${arr[R]}`], ["Output", `${arr[L]} ${arr[R]}`]],
          ...makeSnap(L, R, s, "success", true),
          output: [arr[L], arr[R]],
          done: true,
          flights: [
            { from: `a-${L}`, to: "out-0", value: arr[L], tone: "success", delay: 0 },
            { from: `a-${R}`, to: "out-1", value: arr[R], tone: "success", delay: 420 },
          ],
        },
      );
      break;
    }

    steps.push({
      line: 3,
      chip: `${s} == ${target} → Sai ✗`,
      preChip: `Kiểm tra: ${s} == ${target} ?`,
      tone: "error",
      deferVerdict: true,
      text: `Dòng 4: Cảnh sát if phía dưới s kiểm tra ${s} == ${target} Sai → nhảy xuống so sánh s > ${target}.`,
      vars: [["L", `${L}`], ["R", `${R}`], ["s", `${s}`]],
      preVars: [["L", `${L}`], ["R", `${R}`], ["if", "đang xét..."]],
      ...makeSnap(L, R, s, "error"),
      preState: makeSnap(L, R, s, "primary"),
      policeCheck: { targetId: "var-s", cond: `==${target}`, verdict: "destroy", value: s },
      output: [],
    });

    if (s > target) {
      const nextR = R - 1;
      steps.push({
        line: gtLine,
        chip: `${s} > ${target} → Đúng, R-- (−1) ✓`,
        preChip: `Kiểm tra: ${s} > ${target} ?`,
        tone: "success",
        deferVerdict: true,
        text: `Dòng ${gtLine + 1}: Tổng ${s} quá lớn → hiện −1 trồi lên trên R rồi trượt R từ [${R}] sang [${nextR}]!`,
        vars: [["L", `${L}`], ["R", `${nextR}`], ["s", `${s}`]],
        preVars: [["L", `${L}`], ["R", `${R}`], ["s", `${s}`]],
        ...makeSnap(L, nextR, s, "success"),
        preState: makeSnap(L, R, s, "primary"),
        policeCheck: {
          targetId: "var-s",
          cond: `>${target}`,
          verdict: "pass",
          value: s,
          afterPtrMove: { fromId: `ptr-a-${R}`, toId: `ptr-a-${nextR}`, toLabel: "R", delta: "−1", tone: "warning" },
        },
        output: [],
      });
      R = nextR;
    } else {
      steps.push({
        line: gtLine,
        chip: `${s} > ${target} → Sai, xuống else ✗`,
        preChip: `Kiểm tra: ${s} > ${target} ?`,
        tone: "error",
        deferVerdict: true,
        text: `Dòng ${gtLine + 1}: ${s} > ${target} Sai → chuyển xuống nhánh else để tăng L!`,
        vars: [["L", `${L}`], ["R", `${R}`], ["s", `${s}`]],
        preVars: [["L", `${L}`], ["R", `${R}`], ["if", "đang xét..."]],
        ...makeSnap(L, R, s, "error"),
        preState: makeSnap(L, R, s, "primary"),
        policeCheck: { targetId: "var-s", cond: `>${target}`, verdict: "destroy", value: s },
        output: [],
      });
      const nextL = L + 1;
      steps.push({
        line: elseLine,
        chip: `else → L++ (+1)`,
        tone: "primary",
        text: `Dòng ${elseLine + 1}: Chạy nhánh else → hiện +1 trồi lên trên L rồi trượt L từ [${L}] sang [${nextL}]!`,
        vars: [["L", `${nextL}`], ["R", `${R}`], ["s", `${s}`]],
        preVars: [["L", `${L}`], ["R", `${R}`], ["s", `${s}`]],
        ...makeSnap(nextL, R, s, "primary"),
        preState: makeSnap(L, R, s, "primary"),
        ptrMove: { fromId: `ptr-a-${L}`, toId: `ptr-a-${nextL}`, toLabel: "L", delta: "+1", tone: "primary" },
        output: [],
      });
      L = nextL;
    }
  }

  if (!found) {
    steps.push({
      line: 1,
      chip: `L == R (${L}) → Dừng vòng lặp`,
      tone: "error",
      text: `Hai con trỏ đã gặp nhau (L = R = ${L}) → không còn cặp phân biệt nào có tổng bằng ${target}.`,
      vars: [["L", `${L}`], ["R", `${R}`], ["Kết quả", "Không có"]],
      ...makeSnap(L, R, null),
      output: [],
      done: true,
    });
  }

  return {
    title: cfg.title || `Hai con trỏ (Two Pointers): Tìm cặp có tổng = ${target} trong O(N)`,
    badge: cfg.badge || (isPy ? "Python · Two Pointers" : "C++ · Two Pointers"),
    language: lang,
    code,
    runnableCode: isPy
      ? `a = [${arr.join(", ")}]\n` + code.join("\n")
      : wrapCpp([`int a[${arr.length}] = {${arr.join(", ")}};`, ...code]),
    hasOutput: true,
    steps,
  };
}

/* ─── 25. sliding_window: Fixed k or Variable S sliding window ─── */
export function genSlidingWindow(cfg: Record<string, any>, lang: "cpp" | "python"): BlockVizScene {
  const isPy = lang === "python";
  const arr: number[] = Array.isArray(cfg.array) && cfg.array.length ? cfg.array.map(Number).slice(0, 6) : [2, 5, 1, 8, 3];
  const k = Math.max(2, Math.min(Number(cfg.k ?? 3), arr.length - 1));

  const code = isPy
    ? [
        `a = [${arr.join(", ")}]`,
        `s = sum(a[:${k}]); best = s`,
        `for i in range(${k}, len(a)):`,
        `    s = s + a[i] - a[i - ${k}]`,
        `    best = max(best, s)`,
        `print(best)`,
      ]
    : [
        `int a[${arr.length}] = {${arr.join(", ")}};`,
        `int s = ${arr.slice(0, k).join("+")}, best = s;`,
        `for (int i = ${k}; i < ${arr.length}; i++) {`,
        `  s += a[i] - a[i - ${k}];`,
        `  best = max(best, s);`,
        `}`,
        `cout << best;`,
      ];

  let s = arr.slice(0, k).reduce((a, b) => a + b, 0);
  let best = s;

  const makeSnap = (winL: number, winR: number, curS: number, curBest: number, outIdx?: number, inIdx?: number) => ({
    rows: [
      {
        label: "a[]",
        cells: arr.map((v, idx) => ({
          id: `a-${idx}`,
          ptrSlotId: `ptr-a-${idx}`,
          value: v,
          label: `[${idx}]`,
          ptr: idx === inIdx
            ? { label: "+vào", tone: "success" as const }
            : idx === outIdx
              ? { label: "−ra", tone: "error" as const }
              : idx === winL
                ? { label: "L", tone: "primary" as const }
                : idx === winR
                  ? { label: "R", tone: "warning" as const }
                  : null,
          tone: idx === inIdx
            ? ("success" as const)
            : idx === outIdx
              ? ("error" as const)
              : idx >= winL && idx <= winR
                ? ("primary" as const)
                : undefined,
          dim: idx < winL || idx > winR,
        })),
      },
    ],
    boxes: [
      { id: "var-s", value: curS, label: "s (cửa sổ)", tone: "primary" as const },
      { id: "var-best", value: curBest, label: "best", tone: "success" as const },
    ],
  });

  const steps: BlockVizStep[] = [
    {
      line: 1,
      chip: `Cửa sổ đầu [0..${k - 1}] = ${s}`,
      tone: "primary",
      text: `Dòng 2: Tính tổng cửa sổ đầu tiên gồm ${k} phần tử [0..${k - 1}]: s = ${s}, best = ${best}.`,
      vars: [["s", `${s}`], ["best", `${best}`]],
      ...makeSnap(0, k - 1, s, best),
      output: [],
    },
  ];

  for (let i = k; i < arr.length; i++) {
    const outIdx = i - k;
    const prevS = s;
    s = s + arr[i] - arr[outIdx];
    const nextBest = Math.max(best, s);

    steps.push({
      line: 3,
      chip: `s = ${prevS} + ${arr[i]} − ${arr[outIdx]} = ${s}`,
      tone: "primary",
      text: `Dòng 4: Trượt cửa sổ sang phải 1 bước trong O(1): thêm a[${i}] (+${arr[i]}) và bỏ a[${outIdx}] (−${arr[outIdx]}) → s = ${s}.`,
      vars: [["vào", `+${arr[i]}`], ["ra", `−${arr[outIdx]}`], ["s", `${s}`]],
      ...makeSnap(outIdx + 1, i, s, best, outIdx, i),
      preState: makeSnap(outIdx, i - 1, prevS, best),
      flights: [
        { from: `a-${i}`, to: "var-s", value: `+${arr[i]}`, tone: "success", delay: 0 },
        { from: `a-${outIdx}`, to: "var-s", value: `−${arr[outIdx]}`, tone: "error", delay: 240 },
      ],
      output: [],
    });

    if (nextBest > best) {
      const prevB = best;
      best = nextBest;
      steps.push({
        line: 4,
        chip: `Cập nhật best = ${best}`,
        tone: "success",
        text: `Dòng 5: Tổng cửa sổ mới (${s}) lớn hơn best cũ (${prevB}) → cập nhật best = ${best}!`,
        vars: [["s", `${s}`], ["best", `${best}`]],
        ...makeSnap(outIdx + 1, i, s, best),
        preState: makeSnap(outIdx + 1, i, s, prevB),
        flights: [{ from: "var-s", to: "var-best", value: best, tone: "success" }],
        output: [],
      });
    }
  }

  steps.push({
    line: isPy ? 5 : 6,
    chip: `In best = ${best} → Output`,
    tone: "success",
    text: `Dòng ${isPy ? 6 : 7}: Xuất tổng lớn nhất của cửa sổ độ dài ${k} là ${best} vào khung Output!`,
    vars: [["best", `${best}`], ["Output", `${best}`]],
    ...makeSnap(arr.length - k, arr.length - 1, s, best),
    output: [best],
    done: true,
    flights: [{ from: "var-best", to: "out-0", value: best, tone: "success" }],
  });

  return {
    title: cfg.title || `Cửa sổ trượt (Sliding Window) kích thước k = ${k} trong O(N)`,
    badge: cfg.badge || (isPy ? "Python · Sliding Window" : "C++ · Sliding Window"),
    language: lang,
    code,
    runnableCode: isPy ? code.join("\n") : wrapCpp(code, "#include <algorithm>"),
    hasOutput: true,
    steps,
  };
}

/* ─── 26. number_theory: Sieve of Eratosthenes / Euclid GCD / Divisors / Prime check ─── */
export function genNumberTheory(cfg: Record<string, any>, lang: "cpp" | "python"): BlockVizScene {
  const isPy = lang === "python";
  const mode = String(cfg.mode || "sieve"); // "sieve" | "gcd" | "divisors"

  if (mode === "gcd") {
    let a = Number(cfg.a ?? 18);
    let b = Number(cfg.b ?? 12);
    const code = isPy
      ? [
          `a, b = ${a}, ${b}`,
          `while b != 0:`,
          `    a, b = b, a % b`,
          `print(a)`,
        ]
      : [
          `int a = ${a}, b = ${b};`,
          `while (b != 0) {`,
          `  int r = a % b; a = b; b = r;`,
          `}`,
          `cout << a;`,
        ];

    const makeBoxes = (ca: number, cb: number, toneA: "primary" | "success" = "primary", toneB: "warning" | "error" | undefined = "warning"): VizCell[] => [
      { id: "box-a", value: ca, label: "a", tone: toneA },
      { id: "box-b", value: cb, label: "b", tone: toneB, reservePolice: true },
    ];

    const steps: BlockVizStep[] = [
      {
        line: 0,
        chip: `gcd(${a}, ${b})`,
        tone: "primary",
        text: `Dòng 1: Thuật toán Euclid dựa trên tính chất gcd(a, b) = gcd(b, a % b) cho đến khi b = 0.`,
        vars: [["a", `${a}`], ["b", `${b}`]],
        boxes: makeBoxes(a, b),
        output: [],
      },
    ];

    let guard = 0;
    while (b !== 0 && guard++ < 6) {
      const r = a % b;
      const oldA = a;
      const oldB = b;
      a = oldB;
      b = r;
      steps.push({
        line: 2,
        chip: `(${oldA}, ${oldB}) → (${a}, ${b})`,
        tone: "primary",
        text: `Dòng 3: Lấy số dư ${oldA} % ${oldB} = ${r} → cặp mới (a, b) = (${a}, ${b}).`,
        vars: [["r = a%b", `${r}`], ["a", `${a}`], ["b", `${b}`]],
        boxes: makeBoxes(a, b, "primary", b === 0 ? "error" : "warning"),
        preState: { boxes: makeBoxes(oldA, oldB) },
        flights: [
          { from: "box-b", to: "box-a", value: oldB, tone: "primary", delay: 0 },
          { from: "box-a", to: "box-b", value: `%=${r}`, tone: "warning", delay: 220 },
        ],
        output: [],
      });
    }

    steps.push(
      {
        line: 1,
        chip: `b == 0 → Dừng! GCD = ${a}`,
        preChip: "Kiểm tra: 0 != 0 ?",
        tone: "success",
        deferVerdict: true,
        text: `Dòng 2: b đã về 0 (0 != 0 Sai) → thoát vòng lặp, ước chung lớn nhất chính là a = ${a}!`,
        vars: [["a (GCD)", `${a}`], ["b", "0"]],
        preVars: [["a", `${a}`], ["b", "0"]],
        boxes: makeBoxes(a, 0, "success", "error"),
        preState: { boxes: makeBoxes(a, 0, "primary", "warning") },
        policeCheck: { targetId: "box-b", cond: "b!=0", verdict: "destroy", value: 0 },
        output: [],
      },
      {
        line: isPy ? 3 : 4,
        chip: `In GCD = ${a} → Output`,
        tone: "success",
        text: `Xuất kết quả GCD = ${a} đi vào khung Output!`,
        vars: [["GCD", `${a}`], ["Output", `${a}`]],
        boxes: makeBoxes(a, 0, "success", undefined),
        output: [a],
        done: true,
        flights: [{ from: "box-a", to: "out-0", value: a, tone: "success" }],
      },
    );

    return {
      title: cfg.title || `Thuật toán Euclid tìm GCD(${cfg.a ?? 18}, ${cfg.b ?? 12}) trong O(log N)`,
      badge: cfg.badge || (isPy ? "Python · Euclid GCD" : "C++ · Euclid GCD"),
      language: lang,
      code,
      runnableCode: isPy ? code.join("\n") : wrapCpp(code),
      hasOutput: true,
      steps,
    };
  }

  // Sieve of Eratosthenes on 2..12 (clean, visual, fast!)
  const limit = 12;
  const nums = Array.from({ length: limit - 1 }, (_, i) => i + 2); // 2..12
  const isPrime = new Array(limit + 1).fill(true);
  isPrime[0] = isPrime[1] = false;

  const code = isPy
    ? [
        `prime = [True] * ${limit + 1}`,
        `for p in range(2, ${Math.floor(Math.sqrt(limit)) + 1}):`,
        `    if prime[p]:`,
        `        for m in range(p*p, ${limit + 1}, p):`,
        `            prime[m] = False`,
        `print([x for x in range(2, ${limit + 1}) if prime[x]])`,
      ]
    : [
        `bool prime[${limit + 1}]; fill(prime, prime+${limit + 1}, true);`,
        `for (int p = 2; p * p <= ${limit}; p++)`,
        `  if (prime[p])`,
        `    for (int m = p * p; m <= ${limit}; m += p)`,
        `      prime[m] = false;`,
        `for (int x = 2; x <= ${limit}; x++) if (prime[x]) cout << x << " ";`,
      ];

  const makeGrid = (curP: number | null, struckNow: number[] = [], done = false): VizRow[] => [
    {
      label: "2..12",
      cells: nums.map((v) => ({
        id: `s-${v}`,
        value: v,
        ptr: v === curP ? { label: `p=${v}`, tone: "success" } : struckNow.includes(v) ? { label: "bội", tone: "error" } : null,
        tone: v === curP ? "success" : struckNow.includes(v) ? "error" : done && isPrime[v] ? "success" : isPrime[v] ? "done" : undefined,
        struck: !isPrime[v],
      })),
    },
  ];

  const steps: BlockVizStep[] = [
    {
      line: 0,
      chip: "Giả sử mọi số 2..12 là nguyên tố",
      tone: "primary",
      text: "Dòng 1: Ban đầu đánh dấu tất cả các ô từ 2 đến 12 đều là ứng viên số nguyên tố.",
      vars: [["N", `${limit}`]],
      rows: makeGrid(null),
      output: [],
    },
  ];

  for (let p = 2; p * p <= limit; p++) {
    if (!isPrime[p]) continue;
    const mults: number[] = [];
    for (let m = p * p; m <= limit; m += p) {
      isPrime[m] = false;
      mults.push(m);
    }
    steps.push({
      line: 4,
      chip: `p = ${p} nguyên tố → Gạch bội [${mults.join(", ")}]`,
      tone: "error",
      text: `Dòng 5: p = ${p} là nguyên tố → gạch bỏ toàn bộ các bội từ p² = ${p * p}: ${mults.join(", ")}!`,
      vars: [["p", `${p}`], ["loại bỏ", mults.join(", ")]],
      rows: makeGrid(p, mults),
      flights: mults.map((m, idx) => ({ from: `s-${p}`, to: `s-${m}`, value: "✕", tone: "error" as const, delay: idx * 180 })),
      output: [],
    });
  }

  const primes = nums.filter((x) => isPrime[x]);
  steps.push({
    line: 5,
    chip: `Các số nguyên tố → Output`,
    tone: "success",
    text: `Dòng 6: Những ô còn sống sót chính là các số nguyên tố ≤ ${limit}: [${primes.join(", ")}] → đẩy vào Output!`,
    vars: [["Nguyên tố", primes.join(" ")]],
    rows: makeGrid(null, [], true),
    output: primes,
    done: true,
    flights: primes.map((v, idx) => ({ from: `s-${v}`, to: `out-${idx}`, value: v, tone: "success" as const, delay: idx * 220 })),
  });

  return {
    title: cfg.title || `Sàng Eratosthenes lọc nhanh số nguyên tố đến ${limit}`,
    badge: cfg.badge || (isPy ? "Python · Sàng Eratosthenes" : "C++ · Sàng Eratosthenes"),
    language: lang,
    code,
    runnableCode: isPy ? code.join("\n") : wrapCpp(code, "#include <algorithm>"),
    hasOutput: true,
    steps,
  };
}

/* ─── 27. bitmask_ops: Binary bit squares & checking bit (mask >> i) & 1 ─── */
export function genBitmaskOps(cfg: Record<string, any>, lang: "cpp" | "python"): BlockVizScene {
  const isPy = lang === "python";
  const mask = Number(cfg.mask ?? 10); // 1010_2 = elements {1, 3}
  const vals: number[] = Array.isArray(cfg.array) && cfg.array.length === 4 ? cfg.array.map(Number) : [2, 5, 7, 9];
  const bits = [0, 1, 2, 3].map((i) => (mask >> i) & 1); // bit 0..3

  const code = isPy
    ? [
        `a = [${vals.join(", ")}]; mask = ${mask}  # 0b${mask.toString(2).padStart(4, "0")}`,
        `tong = 0`,
        `for i in range(4):`,
        `    if (mask >> i) & 1:`,
        `        tong += a[i]`,
        `print(tong)`,
      ]
    : [
        `int a[4] = {${vals.join(", ")}}, mask = ${mask}; // ${mask.toString(2).padStart(4, "0")}`,
        `int tong = 0;`,
        `for (int i = 0; i < 4; i++)`,
        `  if ((mask >> i) & 1) tong += a[i];`,
        `cout << tong;`,
      ];

  const makeSnap = (i: number | null, tong: number, bitTone: "primary" | "success" | "error" = "primary", done = false) => ({
    rows: [
      {
        label: "a[]",
        cells: vals.map((v, idx) => ({
          id: `a-${idx}`,
          value: v,
          label: `a[${idx}]`,
          tone: done ? (bits[idx] ? ("success" as const) : undefined) : i === idx && bits[idx] ? bitTone : undefined,
          dim: done && !bits[idx],
        })),
      },
      {
        label: "bit",
        labelTone: "primary" as const,
        cells: bits.map((b, idx) => ({
          id: `b-${idx}`,
          ptrSlotId: `ptr-b-${idx}`,
          value: b,
          label: `bit ${idx}`,
          ptr: !done && i === idx ? { label: `i=${idx}`, tone: bitTone } : null,
          tone: i === idx ? bitTone : b === 1 ? ("done" as const) : undefined,
          reservePolice: true,
        })),
      },
    ],
    boxes: [{ id: "var-tong", value: tong, label: "tong", tone: done ? ("success" as const) : ("primary" as const) }],
  });

  const steps: BlockVizStep[] = [
    {
      line: 0,
      chip: `mask = ${mask} (${mask.toString(2).padStart(4, "0")}₂)`,
      tone: "primary",
      text: `Dòng 1: Số ${mask} ở hệ nhị phân là ${mask.toString(2).padStart(4, "0")} — mỗi bit 1 bật tương ứng việc CHỌN phần tử a[i] vào tập con!`,
      vars: [["mask", `${mask}`], ["nhị phân", mask.toString(2).padStart(4, "0")]],
      ...makeSnap(null, 0),
      output: [],
    },
  ];

  let tong = 0;
  for (let i = 0; i < 4; i++) {
    const on = bits[i] === 1;
    const prev = tong;
    if (on) tong += vals[i];

    steps.push({
      line: 3,
      chip: on ? `bit ${i} = 1 → Chọn a[${i}] (+${vals[i]}) ✓` : `bit ${i} = 0 → Bỏ qua a[${i}] ✗`,
      preChip: `Kiểm tra: (mask >> ${i}) & 1 ?`,
      tone: on ? "success" : "error",
      deferVerdict: true,
      text: on
        ? `Bit thứ ${i} bằng 1! Cảnh sát if cho qua → lấy a[${i}] = ${vals[i]} cộng vào tổng tập con (tong = ${tong}).`
        : `Bit thứ ${i} bằng 0 → bỏ qua phần tử a[${i}] = ${vals[i]}.`,
      vars: [["i", `${i}`], [`bit ${i}`, `${bits[i]}`], ["tong", `${tong}`]],
      preVars: [["i", `${i}`], ["if", "đang xét..."]],
      ...makeSnap(i, tong, on ? "success" : "error"),
      preState: makeSnap(i, prev, "primary"),
      policeCheck: { targetId: `b-${i}`, cond: `bit==1`, verdict: on ? "pass" : "destroy", value: bits[i] },
      flights: on ? [{ from: `a-${i}`, to: "var-tong", value: `+${vals[i]}`, tone: "success", delay: 780 }] : undefined,
      output: [],
    });
  }

  steps.push({
    line: isPy ? 5 : 4,
    chip: `Tổng tập con = ${tong} → Output`,
    tone: "success",
    text: `Xuất tổng các phần tử có bit = 1 trong mask (${tong}) vào khung Output!`,
    vars: [["tong", `${tong}`], ["Output", `${tong}`]],
    ...makeSnap(null, tong, "success", true),
    output: [tong],
    done: true,
    flights: [{ from: "var-tong", to: "out-0", value: tong, tone: "success" }],
  });

  return {
    title: cfg.title || `Bitmask: Giải mã tập con từ số nhị phân mask = ${mask}`,
    badge: cfg.badge || (isPy ? "Python · Bitmask" : "C++ · Bitmask"),
    language: lang,
    code,
    runnableCode: isPy ? code.join("\n") : wrapCpp(code),
    hasOutput: true,
    steps,
  };
}

/* ─── 28. greedy_dp: DP 1D table (stairs/ways/min-cost), Knapsack 0/1, Greedy selection ─── */
export function genGreedyDp(cfg: Record<string, any>, lang: "cpp" | "python"): BlockVizScene {
  const isPy = lang === "python";
  const mode = String(cfg.mode || "dp_ways"); // "dp_ways" | "dp_min" | "greedy"

  if (mode === "greedy") {
    const coins = [5, 2, 1];
    const startAmt = Number(cfg.amount ?? 12);
    const code = isPy
      ? [
          `tien = ${startAmt}; menh_gia = [5, 2, 1]; to = 0`,
          `for c in menh_gia:`,
          `    while tien >= c:`,
          `        tien -= c; to += 1`,
          `print(to)`,
        ]
      : [
          `int tien = ${startAmt}, c[3] = {5, 2, 1}, to = 0;`,
          `for (int i = 0; i < 3; i++)`,
          `  while (tien >= c[i]) { tien -= c[i]; to++; }`,
          `cout << to;`,
        ];

    const steps: BlockVizStep[] = [
      {
        line: 0,
        chip: `Cần đổi ${startAmt} — chọn mệnh giá lớn nhất trước`,
        tone: "primary",
        text: `Chiến thuật Tham lam (Greedy): luôn ưu tiên lấy tờ mệnh giá lớn nhất có thể để giảm số tờ ít nhất.`,
        vars: [["tien", `${startAmt}`], ["số tờ", "0"]],
        rows: [{ label: "Mệnh giá", cells: coins.map((c, i) => ({ id: `c-${i}`, value: c, label: `c[${i}]` })) }],
        boxes: [
          { id: "box-t", value: startAmt, label: "còn lại", tone: "primary" },
          { id: "box-to", value: 0, label: "số tờ", tone: "success" },
        ],
        output: [],
      },
    ];

    let rem = startAmt;
    let cnt = 0;
    coins.forEach((c, idx) => {
      while (rem >= c) {
        const prevRem = rem;
        const prevCnt = cnt;
        rem -= c;
        cnt++;
        steps.push({
          line: isPy ? 3 : 2,
          chip: `Lấy tờ ${c}: ${prevRem} − ${c} = ${rem}`,
          tone: "success",
          text: `Tham lam chọn tờ ${c} (lớn nhất ≤ ${prevRem}) → còn lại ${rem}, tổng số tờ = ${cnt}.`,
          vars: [["chọn", `${c}`], ["còn lại", `${rem}`], ["số tờ", `${cnt}`]],
          rows: [{ label: "Mệnh giá", cells: coins.map((v, i) => ({ id: `c-${i}`, value: v, label: `c[${i}]`, tone: i === idx ? "success" : undefined })) }],
          boxes: [
            { id: "box-t", value: rem, label: "còn lại", tone: rem === 0 ? "done" : "primary" },
            { id: "box-to", value: cnt, label: "số tờ", tone: "success" },
          ],
          preState: {
            rows: [{ label: "Mệnh giá", cells: coins.map((v, i) => ({ id: `c-${i}`, value: v, label: `c[${i}]`, tone: i === idx ? "success" : undefined })) }],
            boxes: [
              { id: "box-t", value: prevRem, label: "còn lại", tone: "primary" },
              { id: "box-to", value: prevCnt, label: "số tờ", tone: "success" },
            ],
          },
          flights: [
            { from: `c-${idx}`, to: "box-t", value: `−${c}`, tone: "warning", delay: 0 },
            { from: `c-${idx}`, to: "box-to", value: "+1", tone: "success", delay: 200 },
          ],
          output: [],
        });
      }
    });

    steps.push({
      line: isPy ? 4 : 3,
      chip: `Ít nhất ${cnt} tờ → Output`,
      tone: "success",
      text: `Đổi xong ${startAmt} với đúng ${cnt} tờ tiền → đẩy kết quả ${cnt} vào khung Output!`,
      vars: [["số tờ", `${cnt}`], ["Output", `${cnt}`]],
      boxes: [{ id: "box-to", value: cnt, label: "số tờ", tone: "success" }],
      output: [cnt],
      done: true,
      flights: [{ from: "box-to", to: "out-0", value: cnt, tone: "success" }],
    });

    return {
      title: cfg.title || `Tham lam (Greedy): Đổi ${startAmt} bằng ít tờ tiền nhất`,
      badge: cfg.badge || (isPy ? "Python · Greedy" : "C++ · Tham lam"),
      language: lang,
      code,
      runnableCode: isPy ? code.join("\n") : wrapCpp(code),
      hasOutput: true,
      steps,
    };
  }

  if (mode === "lis" || /\blis\b|tail\[\]/i.test(String(cfg.title || ""))) {
    const a: number[] = Array.isArray(cfg.array) && cfg.array.length > 0 ? cfg.array.map(Number) : [3, 1, 5, 2, 6, 4];
    const code = isPy
      ? [
          `from bisect import bisect_left`,
          `a = [${a.join(", ")}]; tail = []`,
          `for x in a:`,
          `    pos = bisect_left(tail, x)`,
          `    if pos == len(tail): tail.append(x)`,
          `    else: tail[pos] = x`,
          `print(len(tail))`,
        ]
      : [
          `int a[] = {${a.join(", ")}}; vector<int> tail;`,
          `for (int x : a) {`,
          `  auto it = lower_bound(tail.begin(), tail.end(), x);`,
          `  if (it == tail.end()) tail.push_back(x);`,
          `  else *it = x;`,
          `}`,
          `cout << tail.size();`,
        ];

    const tail: number[] = [];
    const steps: BlockVizStep[] = [];

    const makeLisRows = (activeIdx: number | null, tailArr: number[], changedPos: number | null, done = false): VizRow[] => [
      {
        label: "a[]",
        labelTone: "neutral",
        cells: a.map((v, idx) => ({
          id: `a-${idx}`,
          ptrSlotId: `ptr-a-${idx}`,
          value: v,
          label: `a[${idx}]`,
          ptr: !done && idx === activeIdx ? { label: `x=${v}`, tone: "primary" } : null,
          tone: idx === activeIdx ? "primary" : activeIdx !== null && idx < activeIdx ? "done" : done ? "done" : undefined,
        })),
      },
      {
        label: "tail[]",
        labelTone: "success",
        cells:
          tailArr.length > 0
            ? tailArr.map((v, idx) => ({
                id: `t-${idx}`,
                value: v,
                label: `tail[${idx}]`,
                tone: done ? "success" : idx === changedPos ? "warning" : "primary",
              }))
            : [{ id: "t-empty", value: "∅", label: "rỗng", tone: undefined, dim: true }],
      },
    ];

    a.forEach((x, idx) => {
      const prevTail = [...tail];
      let pos = 0;
      while (pos < tail.length && tail[pos] < x) pos++;
      const appended = pos === tail.length;
      if (appended) tail.push(x);
      else tail[pos] = x;

      steps.push({
        line: isPy ? (appended ? 4 : 5) : (appended ? 3 : 4),
        chip: appended ? `x=${x} > mọi đuôi → push_back(${x})` : `lower_bound(${x}) → tail[${pos}] = ${x}`,
        tone: appended ? "success" : "warning",
        text: appended
          ? `Xét a[${idx}] = ${x}: lớn hơn mọi giá trị trong tail[] → nối vào cuối, tăng độ dài LIS lên ${tail.length}.`
          : `Xét a[${idx}] = ${x}: phần tử đầu tiên ≥ ${x} là tail[${pos}] = ${prevTail[pos]} → thay thế bằng ${x} để giữ đuôi nhỏ nhất.`,
        vars: [
          ["x", String(x)],
          ["pos", String(pos)],
          ["tail.size()", String(tail.length)],
        ],
        rows: makeLisRows(idx, [...tail], pos),
        preState: { rows: makeLisRows(idx, prevTail, null) },
        flights: [{ from: `a-${idx}`, to: appended ? `t-${pos}` : `t-${pos}`, value: x, tone: appended ? "success" : "warning" }],
        output: [],
      });
    });

    steps.push({
      line: isPy ? 6 : 6,
      chip: `Độ dài LIS = ${tail.length} → Output`,
      tone: "success",
      text: `Duyệt xong mảng a[]. tail.size() = ${tail.length} chính là độ dài LIS (lưu ý: nội dung tail[] chỉ để tìm độ dài, muốn truy vết dùng pos[] + parent[]).`,
      vars: [["tail", `[${tail.join(", ")}]`], ["LIS", String(tail.length)]],
      rows: makeLisRows(null, [...tail], null, true),
      output: [tail.length],
      done: true,
    });

    return {
      title: cfg.title || "LIS O(N log N): Mảng tail[] & lower_bound",
      badge: cfg.badge || (isPy ? "Python · LIS O(N log N)" : "C++ · LIS O(N log N)"),
      language: lang,
      code,
      runnableCode: isPy ? code.join("\n") : wrapCpp(code, "#include <vector>\n#include <algorithm>"),
      hasOutput: true,
      steps,
    };
  }

  // DP 1D table: Leo cầu thang (1 hoặc 2 bước)
  const n = 5;
  const dp: Array<number | null> = [1, 1, null, null, null, null];
  const code = isPy
    ? [
        `dp = [0] * ${n + 1}`,
        `dp[0] = 1; dp[1] = 1`,
        `for i in range(2, ${n + 1}):`,
        `    dp[i] = dp[i-1] + dp[i-2]`,
        `print(dp[${n}])`,
      ]
    : [
        `int dp[${n + 1}] = {0};`,
        `dp[0] = 1; dp[1] = 1;`,
        `for (int i = 2; i <= ${n}; i++)`,
        `  dp[i] = dp[i-1] + dp[i-2];`,
        `cout << dp[${n}];`,
      ];

  const makeRow = (arr: Array<number | null>, activeI: number | null, done = false): VizRow[] => [
    {
      label: "dp[]",
      labelTone: "primary",
      cells: arr.map((v, idx) => ({
        id: `dp-${idx}`,
        ptrSlotId: `ptr-dp-${idx}`,
        value: v,
        label: `dp[${idx}]`,
        ptr: !done && idx === activeI ? { label: `i=${idx}`, tone: "primary" } : null,
        tone: done && idx === n ? "success" : idx === activeI ? "primary" : v !== null ? "done" : undefined,
      })),
    },
  ];

  const steps: BlockVizStep[] = [
    {
      line: 1,
      chip: "Bài toán cơ sở: dp[0]=1, dp[1]=1",
      tone: "primary",
      text: "Dòng 2: Điền 2 ô cơ sở dp[0] = 1 và dp[1] = 1. Từ bậc i ≥ 2, ta đi tới từ bậc i−1 hoặc bậc i−2.",
      vars: [["dp[0]", "1"], ["dp[1]", "1"]],
      rows: makeRow([...dp], 1),
      output: [],
    },
  ];

  for (let i = 2; i <= n; i++) {
    const prevArr = [...dp];
    const v1 = dp[i - 1]!;
    const v2 = dp[i - 2]!;
    dp[i] = v1 + v2;
    steps.push({
      line: 3,
      chip: `dp[${i}] = ${v1} + ${v2} = ${dp[i]}`,
      tone: "primary",
      text: `Dòng 4: Tổng hợp 2 bài toán con trước đó: dp[${i - 1}] (${v1}) + dp[${i - 2}] (${v2}) → lưu ${dp[i]} vào ô dp[${i}]!`,
      vars: [["i", `${i}`], [`dp[${i - 1}]`, `${v1}`], [`dp[${i - 2}]`, `${v2}`], [`dp[${i}]`, `${dp[i]}`]],
      rows: makeRow([...dp], i),
      preState: { rows: makeRow(prevArr, i) },
      flights: [
        { from: `dp-${i - 1}`, to: `dp-${i}`, value: v1, tone: "primary", delay: 0 },
        { from: `dp-${i - 2}`, to: `dp-${i}`, value: `+${v2}`, tone: "warning", delay: 220 },
      ],
      output: [],
    });
  }

  const finalDp = dp[n]!;
  steps.push({
    line: 4,
    chip: `In dp[${n}] = ${finalDp} → Output`,
    tone: "success",
    text: `Dòng 5: Đáp án nằm gọn tại ô cuối dp[${n}] = ${finalDp} → đẩy vào khung Output trong O(N)!`,
    vars: [[`dp[${n}]`, `${finalDp}`], ["Output", `${finalDp}`]],
    rows: makeRow([...dp], n, true),
    output: [finalDp],
    done: true,
    flights: [{ from: `dp-${n}`, to: "out-0", value: finalDp, tone: "success" }],
  });

  return {
    title: cfg.title || `Quy hoạch động 1D (DP): Xây bảng dp[0..${n}] từ bài toán con`,
    badge: cfg.badge || (isPy ? "Python · Quy hoạch động" : "C++ · Dynamic Programming"),
    language: lang,
    code,
    runnableCode: isPy ? code.join("\n") : wrapCpp(code),
    hasOutput: true,
    steps,
  };
}
