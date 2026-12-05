import type { BlockVizScene, BlockVizStep, VizCell, VizRow } from "../types";

function wrapCpp(lines: string[], extraInclude = ""): string {
  return `#include <iostream>\n${extraInclude ? extraInclude + "\n" : ""}using namespace std;\n\nint main() {\n${lines.map((l) => "    " + l).join("\n")}\n    return 0;\n}\n`;
}

/* ─── 11. array_ops: Array/List basics, indexing, modify, append ─── */
export function genArrayOps(cfg: Record<string, any>, lang: "cpp" | "python"): BlockVizScene {
  const isPy = lang === "python";
  const base: number[] = Array.isArray(cfg.array) && cfg.array.length ? cfg.array.map(Number).slice(0, 5) : [10, 25, 8, 40];
  const editIdx = Math.min(Number(cfg.editIdx ?? 1), base.length - 1);
  const newVal = Number(cfg.newVal ?? 99);
  const mode = String(cfg.mode || "index_edit"); // "index_edit" | "append"

  if (mode === "append" && isPy) {
    const pushVal = Number(cfg.pushVal ?? 50);
    const code = [
      `a = [${base.join(", ")}]`,
      `a[${editIdx}] = ${newVal}`,
      `a.append(${pushVal})`,
      `print(a[-1])`,
    ];
    const modified = [...base];
    modified[editIdx] = newVal;
    const appended = [...modified, pushVal];

    const makeRow = (arr: number[], activeIdx: number | null, tone: "primary" | "warning" | "success" = "primary"): VizRow[] => [
      {
        label: "a[]",
        cells: arr.map((v, idx) => ({
          id: `a-${idx}`,
          value: v,
          label: `[${idx}]`,
          ptr: activeIdx === idx ? { label: idx === arr.length - 1 && arr.length > base.length ? "-1" : `[${idx}]`, tone } : null,
          tone: activeIdx === idx ? tone : undefined,
        })),
      },
    ];

    const steps: BlockVizStep[] = [
      {
        line: 0,
        chip: `Tạo list ${base.length} phần tử`,
        tone: "primary",
        text: `Dòng 1: Tạo list a = [${base.join(", ")}] với chỉ số bắt đầu từ 0.`,
        vars: [["len(a)", `${base.length}`]],
        rows: makeRow(base, null),
        output: [],
      },
      {
        line: 1,
        chip: `Sửa a[${editIdx}] → ${newVal}`,
        tone: "warning",
        text: `Dòng 2: Ghi đè phần tử tại chỉ số ${editIdx}: ${base[editIdx]} đổi thành ${newVal}.`,
        vars: [[`a[${editIdx}]`, `${newVal}`], ["len(a)", `${base.length}`]],
        rows: makeRow(modified, editIdx, "warning"),
        output: [],
      },
      {
        line: 2,
        chip: `append(${pushVal}) vào cuối`,
        tone: "primary",
        text: `Dòng 3: a.append(${pushVal}) thêm ô mới chứa ${pushVal} vào cuối list (chỉ số ${appended.length - 1}, hay a[-1]).`,
        vars: [["len(a)", `${appended.length}`], ["a[-1]", `${pushVal}`]],
        rows: makeRow(appended, appended.length - 1, "primary"),
        output: [],
      },
      {
        line: 3,
        chip: `print(a[-1]) → ${pushVal}`,
        tone: "success",
        text: `Dòng 4: Xuất phần tử cuối a[-1] = ${pushVal} đi vào khung Output!`,
        vars: [["a[-1]", `${pushVal}`], ["Output", `${pushVal}`]],
        rows: makeRow(appended, appended.length - 1, "success"),
        output: [pushVal],
        done: true,
        flights: [{ from: `a-${appended.length - 1}`, to: "out-0", value: pushVal, tone: "success" }],
      },
    ];
    return {
      title: cfg.title || "Thao tác trên List: sửa phần tử và append() vào cuối",
      badge: cfg.badge || "Python · List cơ bản",
      language: "python",
      code,
      runnableCode: code.join("\n"),
      hasOutput: true,
      steps,
    };
  }

  const modified = [...base];
  modified[editIdx] = newVal;
  const code = isPy
    ? [
        `a = [${base.join(", ")}]`,
        `print(a[0])`,
        `a[${editIdx}] = ${newVal}`,
        `print(a[${editIdx}])`,
      ]
    : [
        `int a[${base.length}] = {${base.join(", ")}};`,
        `cout << a[0] << " ";`,
        `a[${editIdx}] = ${newVal};`,
        `cout << a[${editIdx}];`,
      ];

  const makeRow = (arr: number[], activeIdx: number | null, tone: "primary" | "warning" | "success" = "primary"): VizRow[] => [
    {
      label: "a[]",
      cells: arr.map((v, idx) => ({
        id: `a-${idx}`,
        value: v,
        label: `a[${idx}]`,
        ptr: activeIdx === idx ? { label: `[${idx}]`, tone } : null,
        tone: activeIdx === idx ? tone : undefined,
      })),
    },
  ];

  const steps: BlockVizStep[] = [
    {
      line: 0,
      chip: `Cấp ${base.length} ô liên tiếp`,
      tone: "primary",
      text: `Dòng 1: Tạo mảng ${base.length} ô vuông liên tiếp, đánh chỉ số từ 0 đến ${base.length - 1}.`,
      vars: [["n", `${base.length}`], ["chỉ số", `0..${base.length - 1}`]],
      rows: makeRow(base, null),
      output: [],
    },
    {
      line: 1,
      chip: `Truy cập O(1): a[0] = ${base[0]}`,
      tone: "success",
      text: `Dòng 2: Đọc trực tiếp ô đầu tiên a[0] = ${base[0]} rồi đẩy vào khung Output.`,
      vars: [["a[0]", `${base[0]}`], ["Output", `${base[0]}`]],
      rows: makeRow(base, 0, "success"),
      output: [base[0]],
      flights: [{ from: "a-0", to: "out-0", value: base[0], tone: "success" }],
    },
    {
      line: 2,
      chip: `Ghi đè a[${editIdx}] = ${newVal}`,
      tone: "warning",
      text: `Dòng 3: Sửa trực tiếp giá trị trong ô a[${editIdx}] từ ${base[editIdx]} thành ${newVal}.`,
      vars: [[`a[${editIdx}]`, `${newVal}`]],
      rows: makeRow(modified, editIdx, "warning"),
      output: [base[0]],
    },
    {
      line: 3,
      chip: `In a[${editIdx}] = ${newVal}`,
      tone: "success",
      text: `Dòng 4: Xuất giá trị mới của a[${editIdx}] (${newVal}) vào khung Output!`,
      vars: [[`a[${editIdx}]`, `${newVal}`], ["Output", `${base[0]} ${newVal}`]],
      rows: makeRow(modified, editIdx, "success"),
      output: [base[0], newVal],
      done: true,
      flights: [{ from: `a-${editIdx}`, to: "out-1", value: newVal, tone: "success" }],
    },
  ];

  return {
    title: cfg.title || `Chỉ số mảng (0-based) và truy cập / sửa phần tử trong O(1)`,
    badge: cfg.badge || (isPy ? "Python · List & Chỉ số" : "C++ · Mảng 1 chiều"),
    language: lang,
    code,
    runnableCode: isPy ? code.join("\n") : wrapCpp(code),
    hasOutput: true,
    steps,
  };
}

/* ─── 12. max_min_scan: Find max/min (and position) with Police `if (a[i] > best)` ─── */
export function genMaxMinScan(cfg: Record<string, any>, lang: "cpp" | "python"): BlockVizScene {
  const isPy = lang === "python";
  const arr: number[] = Array.isArray(cfg.array) && cfg.array.length ? cfg.array.map(Number).slice(0, 6) : [4, 9, 2, 11, 6];
  const findMin = cfg.mode === "min";
  const op = findMin ? "<" : ">";
  const varName = findMin ? "mn" : "mx";

  const code = isPy
    ? [
        `a = [${arr.join(", ")}]`,
        `${varName} = a[0]`,
        `for i in range(1, ${arr.length}):`,
        `    if a[i] ${op} ${varName}:`,
        `        ${varName} = a[i]`,
        `print(${varName})`,
      ]
    : [
        `int a[${arr.length}] = {${arr.join(", ")}};`,
        `int ${varName} = a[0];`,
        `for (int i = 1; i < ${arr.length}; i++) {`,
        `  if (a[i] ${op} ${varName})`,
        `    ${varName} = a[i];`,
        `}`,
        `cout << ${varName};`,
      ];

  const makeSnap = (i: number | null, best: number | null, activeTone: "primary" | "success" | "warning" | "error" = "primary", done = false) => ({
    rows: [
      {
        cells: arr.map((v, idx) => ({
          id: `a-${idx}`,
          ptrSlotId: `ptr-a-${idx}`,
          value: v,
          label: `a[${idx}]`,
          ptr: !done && i === idx ? { label: `i=${idx}`, tone: activeTone } : null,
          tone: done
            ? v === best ? ("success" as const) : ("done" as const)
            : i === idx
              ? activeTone
              : i !== null && idx < i
                ? ("done" as const)
                : undefined,
          reservePolice: true,
        })),
      },
    ],
    boxes: [{ id: "var-best", value: best, label: varName, tone: done ? ("success" as const) : best !== null ? ("warning" as const) : undefined }],
  });

  const steps: BlockVizStep[] = [
    {
      line: 1,
      chip: `${varName} = a[0] = ${arr[0]}`,
      tone: "warning",
      text: `Dòng 2: Đặt ứng cử viên đầu tiên ${varName} = a[0] = ${arr[0]} (tránh gán 0 kẻo sai khi mảng toàn số âm!).`,
      vars: [[varName, `${arr[0]}`]],
      ...makeSnap(0, arr[0], "warning"),
      preState: makeSnap(0, null, "primary"),
      flights: [{ from: "a-0", to: "var-best", value: arr[0], tone: "warning" }],
      output: [],
    },
  ];

  let best = arr[0];
  for (let i = 1; i < arr.length; i++) {
    const v = arr[i];
    const wins = findMin ? v < best : v > best;

    steps.push({
      line: 2,
      chip: i === 1 ? `i = 1; Xét a[1] = ${v}` : `i++ → ${i}; Xét a[${i}] = ${v}`,
      tone: "primary",
      text: i === 1
        ? `Dòng 3: Bắt đầu duyệt từ i = 1 để so sánh a[1] = ${v} với ${varName} = ${best}.`
        : `Dòng 3: Tăng i thêm +1 (${i - 1} → ${i}), trượt sang a[${i}] = ${v}.`,
      vars: [["i", `${i}`], [`a[${i}]`, `${v}`], [varName, `${best}`]],
      preVars: i > 1 ? [["i", `${i - 1}`], [varName, `${best}`]] : undefined,
      ...makeSnap(i, best, "primary"),
      preState: i > 1 ? makeSnap(i - 1, best, "primary") : undefined,
      ptrMove: i > 1 ? { fromId: `ptr-a-${i - 1}`, toId: `ptr-a-${i}`, toLabel: `i=${i}`, delta: "+1", tone: "primary" } : undefined,
      output: [],
    });

    steps.push({
      line: 3,
      chip: wins ? `${v} ${op} ${best} → Cập nhật ✓` : `${v} ${op} ${best} → Sai, giữ ${best} ✗`,
      preChip: `Kiểm tra: ${v} ${op} ${best} ?`,
      tone: wins ? "success" : "error",
      deferVerdict: true,
      text: wins
        ? `Dòng 4: Cảnh sát if thấy ${v} ${op} ${best} Đúng! Chuẩn bị thay ngôi kỷ lục ${varName}.`
        : `Dòng 4: Cảnh sát if thấy ${v} ${op} ${best} Sai → giữ nguyên ${varName} = ${best}.`,
      vars: [["i", `${i}`], [`a[${i}]`, `${v}`], [varName, `${best}`]],
      preVars: [["i", `${i}`], ["if", "đang xét..."]],
      ...makeSnap(i, best, wins ? "success" : "error"),
      preState: makeSnap(i, best, "primary"),
      policeCheck: { targetId: `a-${i}`, cond: `${op}${best}`, verdict: wins ? "pass" : "destroy", value: v },
      output: [],
    });

    if (wins) {
      const prevBest = best;
      best = v;
      steps.push({
        line: 4,
        chip: `${varName} = ${best}`,
        tone: "success",
        text: `Dòng 5: Chép giá trị a[${i}] = ${best} vào ô ${varName} thay cho ${prevBest}!`,
        vars: [["i", `${i}`], [varName, `${best}`]],
        ...makeSnap(i, best, "success"),
        preState: makeSnap(i, prevBest, "success"),
        flights: [{ from: `a-${i}`, to: "var-best", value: best, tone: "success" }],
        output: [],
      });
    }
  }

  steps.push({
    line: isPy ? 5 : 6,
    chip: `In ${varName} = ${best} → Output`,
    tone: "success",
    text: `Dòng ${isPy ? 6 : 7}: Duyệt xong cả mảng → đẩy kỷ lục ${varName} = ${best} đi vào khung Output!`,
    vars: [[varName, `${best}`], ["Output", `${best}`]],
    ...makeSnap(arr.length, best, "success", true),
    output: [best],
    done: true,
    flights: [{ from: "var-best", to: "out-0", value: best, tone: "success" }],
  });

  return {
    title: cfg.title || (findMin ? "Tìm giá trị nhỏ nhất (Min) trong mảng" : "Tìm giá trị lớn nhất (Max) trong mảng"),
    badge: cfg.badge || (isPy ? "Python · Tìm Max/Min" : "C++ · Tìm Max/Min"),
    language: lang,
    code,
    runnableCode: isPy ? code.join("\n") : wrapCpp(code),
    hasOutput: true,
    steps,
  };
}

/* ─── 13. linear_search: Scan a[] with Police if (a[i] == target) + early break ─── */
export function genLinearSearch(cfg: Record<string, any>, lang: "cpp" | "python"): BlockVizScene {
  const isPy = lang === "python";
  const arr: number[] = Array.isArray(cfg.array) && cfg.array.length ? cfg.array.map(Number).slice(0, 6) : [5, 2, 9, 4, 7];
  const target = Number(cfg.target ?? 9);

  const code = isPy
    ? [
        `a = [${arr.join(", ")}]; x = ${target}`,
        `pos = -1`,
        `for i in range(${arr.length}):`,
        `    if a[i] == x:`,
        `        pos = i; break`,
        `print(pos)`,
      ]
    : [
        `int a[${arr.length}] = {${arr.join(", ")}}, x = ${target};`,
        `int pos = -1;`,
        `for (int i = 0; i < ${arr.length}; i++) {`,
        `  if (a[i] == x) { pos = i; break; }`,
        `}`,
        `cout << pos;`,
      ];

  const makeSnap = (i: number | null, pos: number, tone: "primary" | "success" | "error" = "primary", done = false) => ({
    rows: [
      {
        cells: arr.map((v, idx) => ({
          id: `a-${idx}`,
          ptrSlotId: `ptr-a-${idx}`,
          value: v,
          label: `a[${idx}]`,
          ptr: !done && i === idx ? { label: `i=${idx}`, tone } : null,
          tone: pos === idx ? ("success" as const) : i === idx ? tone : i !== null && idx < i ? ("done" as const) : undefined,
          dim: i !== null && idx < i && pos !== idx,
          reservePolice: true,
        })),
      },
    ],
    boxes: [{ id: "var-pos", value: pos, label: "pos", tone: pos >= 0 ? ("success" as const) : undefined }],
  });

  const steps: BlockVizStep[] = [
    {
      line: 1,
      chip: `Tìm x = ${target}, pos = -1`,
      tone: "primary",
      text: `Dòng 2: Đặt mặc định pos = -1 (chưa tìm thấy) rồi quét tuần tự từ chỉ số 0.`,
      vars: [["x", `${target}`], ["pos", "-1"]],
      ...makeSnap(null, -1),
      output: [],
    },
  ];

  let foundPos = -1;
  for (let i = 0; i < arr.length; i++) {
    const v = arr[i];
    const ok = v === target;

    steps.push({
      line: 2,
      chip: i === 0 ? `i = 0 → Xét a[0] = ${v}` : `i++ → ${i} → Xét a[${i}] = ${v}`,
      tone: "primary",
      text: i === 0 ? `Dòng 3: Bắt đầu ở i = 0 (a[0] = ${v}).` : `Dòng 3: Tăng i thêm +1 (${i - 1} → ${i}), trượt sang a[${i}] = ${v}.`,
      vars: [["i", `${i}`], [`a[${i}]`, `${v}`], ["x", `${target}`]],
      preVars: i > 0 ? [["i", `${i - 1}`], ["x", `${target}`]] : undefined,
      ...makeSnap(i, -1, "primary"),
      preState: i > 0 ? makeSnap(i - 1, -1, "primary") : undefined,
      ptrMove: i > 0 ? { fromId: `ptr-a-${i - 1}`, toId: `ptr-a-${i}`, toLabel: `i=${i}`, delta: "+1", tone: "primary" } : undefined,
      output: [],
    });

    steps.push({
      line: 3,
      chip: ok ? `${v} == ${target} → Tìm thấy ở [${i}] ✓` : `${v} != ${target} → Đi tiếp ✗`,
      preChip: `Kiểm tra: ${v} == ${target} ?`,
      tone: ok ? "success" : "error",
      deferVerdict: true,
      text: ok
        ? `Dòng 4: Cảnh sát if thấy a[${i}] == ${target} Đúng! Lưu pos = ${i} và break dừng tìm ngay.`
        : `Dòng 4: a[${i}] = ${v} khác ${target} → bỏ qua, tiếp tục tăng i.`,
      vars: [["i", `${i}`], ["pos", ok ? `${i}` : "-1"]],
      preVars: [["i", `${i}`], ["if", "đang xét..."]],
      ...makeSnap(i, ok ? i : -1, ok ? "success" : "error"),
      preState: makeSnap(i, -1, "primary"),
      policeCheck: { targetId: `a-${i}`, cond: `==${target}`, verdict: ok ? "pass" : "destroy", value: v },
      output: [],
    });

    if (ok) {
      foundPos = i;
      break;
    }
  }

  steps.push({
    line: 5,
    chip: `In pos = ${foundPos} → Output`,
    tone: "success",
    text: `Dòng 6: Xuất vị trí tìm được pos = ${foundPos} đi vào khung Output!`,
    vars: [["pos", `${foundPos}`], ["Output", `${foundPos}`]],
    ...makeSnap(foundPos >= 0 ? foundPos : arr.length, foundPos, "success", true),
    output: [foundPos],
    done: true,
    flights: [{ from: "var-pos", to: "out-0", value: foundPos, tone: "success" }],
  });

  return {
    title: cfg.title || `Tìm kiếm tuyến tính (Linear Search) tìm x = ${target}`,
    badge: cfg.badge || (isPy ? "Python · Linear Search" : "C++ · Linear Search"),
    language: lang,
    code,
    runnableCode: isPy ? code.join("\n") : wrapCpp(code),
    hasOutput: true,
    steps,
  };
}

/* ─── 14. sort_trace: Bubble / Selection sort with physical dual-arc swaps ─── */
export function genSortTrace(cfg: Record<string, any>, lang: "cpp" | "python"): BlockVizScene {
  const isPy = lang === "python";
  const initial: number[] = Array.isArray(cfg.array) && cfg.array.length ? cfg.array.map(Number).slice(0, 5) : [7, 3, 9, 2];
  const desc = cfg.order === "desc";
  const op = desc ? "<" : ">";

  const code = isPy
    ? [
        `a = [${initial.join(", ")}]`,
        `for i in range(len(a)):`,
        `    for j in range(len(a) - 1 - i):`,
        `        if a[j] ${op} a[j+1]:`,
        `            a[j], a[j+1] = a[j+1], a[j]`,
        `print(*a)`,
      ]
    : [
        `int a[${initial.length}] = {${initial.join(", ")}};`,
        `for (int i = 0; i < ${initial.length}; i++)`,
        `  for (int j = 0; j < ${initial.length} - 1 - i; j++)`,
        `    if (a[j] ${op} a[j+1])`,
        `      swap(a[j], a[j+1]);`,
        `for (int x : a) cout << x << " ";`,
      ];

  const arr = [...initial];
  const makeRow = (a: number[], j: number | null, lockedFrom: number, tone: "primary" | "warning" | "success" | "error" = "primary"): VizRow[] => [
    {
      label: "a[]",
      cells: a.map((v, idx) => ({
        id: `a-${idx}`,
        value: v,
        label: `[${idx}]`,
        ptr: j === idx ? { label: "j", tone } : j !== null && idx === j + 1 ? { label: "j+1", tone: "warning" } : null,
        tone: idx >= lockedFrom ? "success" : j === idx ? tone : j !== null && idx === j + 1 ? "warning" : undefined,
        reservePolice: true,
      })),
    },
  ];

  const steps: BlockVizStep[] = [
    {
      line: 0,
      chip: "Mảng ban đầu chưa sắp xếp",
      tone: "primary",
      text: `Dòng 1: Khởi tạo mảng [${arr.join(", ")}]. Ta so sánh từng cặp kề nhau và hoán đổi khi sai thứ tự.`,
      vars: [["a", `[${arr.join(",")}]`]],
      rows: makeRow(arr, null, arr.length),
      output: [],
    },
  ];

  const n = arr.length;
  for (let i = 0; i < n - 1; i++) {
    for (let j = 0; j < n - 1 - i; j++) {
      const needSwap = desc ? arr[j] < arr[j + 1] : arr[j] > arr[j + 1];
      steps.push({
        line: 3,
        chip: needSwap ? `${arr[j]} ${op} ${arr[j + 1]} → Hoán đổi ✓` : `${arr[j]} ${op} ${arr[j + 1]} → Đúng thứ tự ✗`,
        preChip: `So sánh: ${arr[j]} ${op} ${arr[j + 1]} ?`,
        tone: needSwap ? "warning" : "primary",
        deferVerdict: true,
        text: needSwap
          ? `Dòng 4: Cảnh sát if thấy a[${j}] (${arr[j]}) ${op} a[${j + 1}] (${arr[j + 1]}) Đúng → hoán đổi 2 khối!`
          : `Dòng 4: Cặp (${arr[j]}, ${arr[j + 1]}) đã đúng thứ tự → không cần đổi chỗ.`,
        vars: [["i", `${i}`], ["j", `${j}`], ["cặp", `(${arr[j]}, ${arr[j + 1]})`]],
        preVars: [["i", `${i}`], ["j", `${j}`], ["if", "đang xét..."]],
        rows: makeRow(arr, j, n - i, needSwap ? "warning" : "error"),
        preState: { rows: makeRow(arr, j, n - i, "primary") },
        policeCheck: { targetId: `a-${j}`, cond: `${op}a[${j + 1}]`, verdict: needSwap ? "pass" : "destroy", value: arr[j] },
        output: [],
      });

      if (needSwap) {
        const before = [...arr];
        const vA = arr[j];
        const vB = arr[j + 1];
        arr[j] = vB;
        arr[j + 1] = vA;
        steps.push({
          line: 4,
          chip: `Swap(${vA}, ${vB})`,
          tone: "success",
          text: `Dòng 5: Hai khối ${vA} và ${vB} đổi vị trí cho nhau → mảng trở thành [${arr.join(", ")}].`,
          vars: [["a", `[${arr.join(",")}]`]],
          rows: makeRow(arr, j, n - i, "success"),
          preState: { rows: makeRow(before, j, n - i, "warning") },
          swaps: [{ fromId: `a-${j}`, toId: `a-${j + 1}`, valFrom: vA, valTo: vB }],
          output: [],
        });
      }
    }
  }

  steps.push({
    line: 5,
    chip: `Mảng đã sắp xếp → Output`,
    tone: "success",
    text: `Dòng 6: Sắp xếp hoàn tất! Xuất dãy đã sắp xếp [${arr.join(", ")}] vào khung Output.`,
    vars: [["a", `[${arr.join(",")}]`], ["Output", arr.join(" ")]],
    rows: makeRow(arr, null, 0, "success"),
    output: [...arr],
    done: true,
    flights: arr.map((v, idx) => ({ from: `a-${idx}`, to: `out-${idx}`, value: v, tone: "success" as const, delay: idx * 240 })),
  });

  return {
    title: cfg.title || (desc ? "Sắp xếp giảm dần bằng hoán đổi từng cặp khối" : "Sắp xếp tăng dần bằng hoán đổi từng cặp khối"),
    badge: cfg.badge || (isPy ? "Python · Sắp xếp" : "C++ · Sắp xếp"),
    language: lang,
    code,
    runnableCode: isPy ? code.join("\n") : wrapCpp(code, "#include <algorithm>"),
    hasOutput: true,
    steps,
  };
}

/* ─── 15. string_ops: String as character square blocks (index / palindrome / slice / count) ─── */
export function genStringOps(cfg: Record<string, any>, lang: "cpp" | "python"): BlockVizScene {
  const isPy = lang === "python";
  const text = String(cfg.text || "radar").slice(0, 6);
  const mode = String(cfg.mode || "palindrome"); // "palindrome" | "count_char" | "slice"
  const chars = text.split("");

  if (mode === "palindrome") {
    const code = isPy
      ? [
          `s = "${text}"`,
          `L, R = 0, len(s) - 1`,
          `while L < R:`,
          `    if s[L] != s[R]: print("Khong"); break`,
          `    L += 1; R -= 1`,
          `else: print("Doi xung")`,
        ]
      : [
          `string s = "${text}";`,
          `int L = 0, R = s.size() - 1; bool ok = true;`,
          `while (L < R) {`,
          `  if (s[L] != s[R]) { ok = false; break; }`,
          `  L++; R--;`,
          `}`,
          `cout << (ok ? "Doi xung" : "Khong");`,
        ];

    const makeRow = (L: number, R: number, tone: "primary" | "success" | "error" = "primary"): VizRow[] => [
      {
        label: "s[]",
        cells: chars.map((ch, idx) => ({
          id: `c-${idx}`,
          ptrSlotId: `ptr-c-${idx}`,
          value: `'${ch}'`,
          label: `[${idx}]`,
          ptr: idx === L ? { label: "L", tone } : idx === R ? { label: "R", tone: "warning" } : null,
          tone: idx === L ? tone : idx === R ? (tone === "error" ? "error" : "warning") : idx < L || idx > R ? "done" : undefined,
          reservePolice: true,
        })),
      },
    ];

    const steps: BlockVizStep[] = [
      {
        line: 1,
        chip: `L = 0, R = ${chars.length - 1}`,
        tone: "primary",
        text: `Dòng 2: Mỗi ký tự nằm trong 1 ô vuông. Đặt L ở đầu (0) và R ở cuối (${chars.length - 1}) để so đối xứng.`,
        vars: [["s", `"${text}"`], ["L", "0"], ["R", `${chars.length - 1}`]],
        rows: makeRow(0, chars.length - 1),
        output: [],
      },
    ];

    let L = 0;
    let R = chars.length - 1;
    let ok = true;
    while (L < R) {
      const diff = chars[L] !== chars[R];
      steps.push({
        line: 3,
        chip: diff ? `'${chars[L]}' != '${chars[R]}' → Không đối xứng ✗` : `'${chars[L]}' == '${chars[R]}' → Khớp ✓`,
        preChip: `So sánh: '${chars[L]}' != '${chars[R]}' ?`,
        tone: diff ? "error" : "success",
        deferVerdict: true,
        text: diff
          ? `Dòng 4: Hai ký tự đầu-cuối khác nhau ('${chars[L]}' != '${chars[R]}') → không đối xứng, dừng ngay!`
          : `Dòng 4: '${chars[L]}' bằng '${chars[R]}' → khớp đối xứng, thu hẹp L++ và R--!`,
        vars: [["L", `${L}`], ["R", `${R}`], ["cặp", `'${chars[L]}' vs '${chars[R]}'`]],
        preVars: [["L", `${L}`], ["R", `${R}`], ["if", "đang xét..."]],
        rows: makeRow(L, R, diff ? "error" : "success"),
        preState: { rows: makeRow(L, R, "primary") },
        policeCheck: { targetId: `c-${L}`, cond: `!=${chars[R]}`, verdict: diff ? "pass" : "destroy", value: `'${chars[L]}'` },
        output: [],
      });
      if (diff) {
        ok = false;
        break;
      }
      const nextL = L + 1;
      const nextR = R - 1;
      steps.push({
        line: 4,
        chip: `L++ (${nextL}), R-- (${nextR})`,
        tone: "primary",
        text: `Dòng 5: Tiến L thêm +1 (${L} → ${nextL}) và lùi R đi −1 (${R} → ${nextR}) vào giữa chuỗi.`,
        vars: [["L", `${nextL}`], ["R", `${nextR}`]],
        preVars: [["L", `${L}`], ["R", `${R}`]],
        rows: makeRow(nextL, nextR, "primary"),
        preState: { rows: makeRow(L, R, "primary") },
        ptrMove: { fromId: `ptr-c-${L}`, toId: `ptr-c-${nextL}`, toLabel: "L", delta: "+1", tone: "primary" },
        output: [],
      });
      L = nextL;
      R = nextR;
    }

    const ansStr = ok ? "Doi xung" : "Khong";
    steps.push({
      line: isPy ? (ok ? 5 : 3) : 6,
      chip: `Output: "${ansStr}"`,
      tone: ok ? "success" : "error",
      text: ok ? `Mọi cặp ký tự đều khớp đối xứng → xuất "Doi xung" vào khung Output!` : `Xuất "Khong" vào khung Output!`,
      vars: [["Kết quả", ansStr]],
      rows: [{ label: "s[]", cells: chars.map((ch, idx) => ({ id: `c-${idx}`, value: `'${ch}'`, label: `[${idx}]`, tone: ok ? "success" : "error" })) }],
      output: [ansStr],
      done: true,
      flights: [{ from: "c-0", to: "out-0", value: ansStr, tone: ok ? "success" : "error" }],
    });

    return {
      title: cfg.title || `Kiểm tra chuỗi "${text}" bằng hai con trỏ ký tự`,
      badge: cfg.badge || (isPy ? "Python · Chuỗi (str)" : "C++ · Chuỗi (string)"),
      language: lang,
      code,
      runnableCode: isPy ? code.join("\n") : wrapCpp(code, "#include <string>"),
      hasOutput: true,
      steps,
    };
  }

  // Count target character / traverse string
  const targetChar = String(cfg.targetChar || chars[0] || "a");
  const code = isPy
    ? [
        `s = "${text}"; dem = 0`,
        `for i in range(len(s)):`,
        `    if s[i] == "${targetChar}":`,
        `        dem += 1`,
        `print(dem)`,
      ]
    : [
        `string s = "${text}"; int dem = 0;`,
        `for (int i = 0; i < (int)s.size(); i++) {`,
        `  if (s[i] == '${targetChar}') dem++;`,
        `}`,
        `cout << dem;`,
      ];

  const makeSnap = (i: number | null, dem: number, tone: "primary" | "success" | "error" = "primary", done = false) => ({
    rows: [
      {
        label: "s[]",
        cells: chars.map((ch, idx) => ({
          id: `c-${idx}`,
          ptrSlotId: `ptr-c-${idx}`,
          value: `'${ch}'`,
          label: `[${idx}]`,
          ptr: !done && i === idx ? { label: `i=${idx}`, tone } : null,
          tone: done ? (ch === targetChar ? ("success" as const) : ("done" as const)) : i === idx ? tone : i !== null && idx < i ? ("done" as const) : undefined,
          reservePolice: true,
        })),
      },
    ],
    boxes: [{ id: "var-dem", value: dem, label: "dem", tone: done ? ("success" as const) : ("primary" as const) }],
  });

  const steps: BlockVizStep[] = [
    {
      line: 0,
      chip: `s = "${text}", dem = 0`,
      tone: "primary",
      text: `Dòng 1: Chuỗi "${text}" gồm ${chars.length} ô ký tự liên tiếp, chỉ số từ 0 đến ${chars.length - 1}.`,
      vars: [["s", `"${text}"`], ["dem", "0"]],
      ...makeSnap(null, 0),
      output: [],
    },
  ];
  let dem = 0;
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    const ok = ch === targetChar;
    steps.push({
      line: 1,
      chip: i === 0 ? `i = 0 → s[0] = '${ch}'` : `i++ → ${i} → s[${i}] = '${ch}'`,
      tone: "primary",
      text: i === 0 ? `Dòng 2: Bắt đầu ở ký tự đầu s[0] = '${ch}'.` : `Dòng 2: Tăng i thêm +1 (${i - 1} → ${i}), trượt sang s[${i}] = '${ch}'.`,
      vars: [["i", `${i}`], [`s[${i}]`, `'${ch}'`], ["dem", `${dem}`]],
      preVars: i > 0 ? [["i", `${i - 1}`], ["dem", `${dem}`]] : undefined,
      ...makeSnap(i, dem, "primary"),
      preState: i > 0 ? makeSnap(i - 1, dem, "primary") : undefined,
      ptrMove: i > 0 ? { fromId: `ptr-c-${i - 1}`, toId: `ptr-c-${i}`, toLabel: `i=${i}`, delta: "+1", tone: "primary" } : undefined,
      output: [],
    });
    const prev = dem;
    if (ok) dem++;
    steps.push({
      line: 2,
      chip: ok ? `'${ch}' == '${targetChar}' → dem = ${dem} ✓` : `'${ch}' != '${targetChar}' → Bỏ qua ✗`,
      preChip: `Kiểm tra: '${ch}' == '${targetChar}' ?`,
      tone: ok ? "success" : "error",
      deferVerdict: true,
      text: ok
        ? `Dòng 3: Cảnh sát if thấy s[${i}] == '${targetChar}' Đúng → tăng dem từ ${prev} lên ${dem}!`
        : `Dòng 3: Ký tự '${ch}' khác '${targetChar}' → giữ nguyên dem = ${dem}.`,
      vars: [["i", `${i}`], ["dem", `${dem}`]],
      preVars: [["i", `${i}`], ["if", "đang xét..."]],
      ...makeSnap(i, dem, ok ? "success" : "error"),
      preState: makeSnap(i, prev, "primary"),
      policeCheck: { targetId: `c-${i}`, cond: `=='${targetChar}'`, verdict: ok ? "pass" : "destroy", value: `'${ch}'` },
      output: [],
    });
  }
  steps.push({
    line: 4,
    chip: `In dem = ${dem} → Output`,
    tone: "success",
    text: `Dòng 5: Duyệt hết chuỗi → đẩy số lần xuất hiện ${dem} đi vào khung Output!`,
    vars: [["dem", `${dem}`], ["Output", `${dem}`]],
    ...makeSnap(chars.length, dem, "success", true),
    output: [dem],
    done: true,
    flights: [{ from: "var-dem", to: "out-0", value: dem, tone: "success" }],
  });

  return {
    title: cfg.title || `Duyệt chuỗi "${text}" và đếm ký tự '${targetChar}'`,
    badge: cfg.badge || (isPy ? "Python · Chuỗi ký tự" : "C++ · Chuỗi ký tự"),
    language: lang,
    code,
    runnableCode: isPy ? code.join("\n") : wrapCpp(code, "#include <string>"),
    hasOutput: true,
    steps,
  };
}

/* ─── 16. function_call: Functions, params, return, pass-by-value vs pass-by-reference ─── */
export function genFunctionCall(cfg: Record<string, any>, lang: "cpp" | "python"): BlockVizScene {
  const isPy = lang === "python";
  const mode = String(cfg.mode || "return"); // "return" | "reference"
  const x = Number(cfg.x ?? 6);

  if (mode === "reference" && !isPy) {
    const res = x + 10;
    const code = [
      `void tang(int &k) {`,
      `  k += 10;`,
      `}`,
      `int x = ${x};`,
      `tang(x);`,
      `cout << x;`,
    ];
    const steps: BlockVizStep[] = [
      {
        line: 3,
        chip: `main(): x = ${x}`,
        tone: "primary",
        text: `Dòng 4: Tạo biến x = ${x} trong hàm main().`,
        vars: [["main.x", `${x}`]],
        boxes: [{ id: "box-x", ptrSlotId: "ptr-x", value: x, label: "x (main)", ptr: { label: "gốc", tone: "primary" }, tone: "primary" }],
        output: [],
      },
      {
        line: 4,
        chip: `Gọi tang(x) — truyền tham chiếu &k`,
        tone: "warning",
        text: `Dòng 5: Tham số int &k gắn thẳng nhãn bí danh vào CHÍNH ô nhớ x (không tạo bản sao!).`,
        vars: [["main.x", `${x}`], ["&k", "trỏ tới x"]],
        boxes: [{ id: "box-x", ptrSlotId: "ptr-x", value: x, label: "x / &k (cùng ô!)", ptr: { label: "&k = x", tone: "warning" }, tone: "warning" }],
        output: [],
      },
      {
        line: 1,
        chip: `k += 10 → x đổi thành ${res}`,
        tone: "success",
        text: `Dòng 2: Cộng +10 vào k làm thay đổi TRỰC TIẾP ô nhớ gốc x từ ${x} thành ${res}!`,
        vars: [["&k (=x)", `${res}`]],
        preVars: [["&k (=x)", `${x}`]],
        boxes: [{ id: "box-x", ptrSlotId: "ptr-x", value: res, label: "x / &k", ptr: { label: `=${res}`, tone: "success" }, tone: "success" }],
        preState: { boxes: [{ id: "box-x", ptrSlotId: "ptr-x", value: x, label: "x / &k", ptr: { label: `=${x}`, tone: "warning" }, tone: "warning" }] },
        ptrMove: { fromId: "ptr-x", toId: "ptr-x", toLabel: `=${res}`, delta: "+10", tone: "success" },
        output: [],
      },
      {
        line: 5,
        chip: `cout << x (${res}) → Output`,
        tone: "success",
        text: `Dòng 6: Quay về main(), x đã giữ giá trị mới ${res} và được đẩy vào khung Output!`,
        vars: [["main.x", `${res}`], ["Output", `${res}`]],
        boxes: [{ id: "box-x", value: res, label: "x (main)", tone: "success" }],
        output: [res],
        done: true,
        flights: [{ from: "box-x", to: "out-0", value: res, tone: "success" }],
      },
    ];
    return {
      title: cfg.title || "Truyền tham chiếu (&): Sửa trực tiếp ô nhớ gốc",
      badge: cfg.badge || "C++ · Pass by Reference",
      language: "cpp",
      code,
      runnableCode: `#include <iostream>\nusing namespace std;\nvoid tang(int &k) { k += 10; }\nint main() {\n    int x = ${x};\n    tang(x);\n    cout << x << endl;\n    return 0;\n}\n`,
      hasOutput: true,
      steps,
    };
  }

  const res = x * x;
  const code = isPy
    ? [
        `def binh_phuong(n):`,
        `    return n * n`,
        `x = ${x}`,
        `kq = binh_phuong(x)`,
        `print(kq)`,
      ]
    : [
        `int binhPhuong(int n) {`,
        `  return n * n;`,
        `}`,
        `int x = ${x};`,
        `int kq = binhPhuong(x);`,
        `cout << kq;`,
      ];

  const mainXLine = isPy ? 2 : 3;
  const callLine = isPy ? 3 : 4;
  const printLine = isPy ? 4 : 5;

  const steps: BlockVizStep[] = [
    {
      line: mainXLine,
      chip: `x = ${x}`,
      tone: "primary",
      text: `Dòng ${mainXLine + 1}: Tạo biến x = ${x} ở chương trình chính.`,
      vars: [["x", `${x}`]],
      boxes: [
        { id: "box-x", value: x, label: "x (main)", tone: "primary" },
        { id: "box-n", value: null, label: "n (hàm)" },
        { id: "box-kq", value: null, label: "kq (main)" },
      ],
      output: [],
    },
    {
      line: callLine,
      chip: `Truyền x = ${x} vào tham số n`,
      tone: "warning",
      text: `Dòng ${callLine + 1}: Gọi hàm → bản sao của x (${x}) bay vào ô tham số n của hàm.`,
      vars: [["x", `${x}`], ["n", `${x}`]],
      boxes: [
        { id: "box-x", value: x, label: "x (main)", tone: "done" },
        { id: "box-n", value: x, label: "n (hàm)", tone: "warning" },
        { id: "box-kq", value: null, label: "kq (main)" },
      ],
      preState: {
        boxes: [
          { id: "box-x", value: x, label: "x (main)", tone: "primary" },
          { id: "box-n", value: null, label: "n (hàm)" },
          { id: "box-kq", value: null, label: "kq (main)" },
        ],
      },
      flights: [{ from: "box-x", to: "box-n", value: x, tone: "warning" }],
      output: [],
    },
    {
      line: 1,
      chip: `return ${x} * ${x} = ${res}`,
      tone: "success",
      text: `Dòng 2: Hàm tính ${x} × ${x} = ${res} rồi dùng return ném giá trị ${res} trả về ô kq!`,
      vars: [["n", `${x}`], ["return", `${res}`], ["kq", `${res}`]],
      boxes: [
        { id: "box-x", value: x, label: "x (main)", tone: "done" },
        { id: "box-n", value: x, label: "n (hàm)", dim: true },
        { id: "box-kq", value: res, label: "kq (main)", tone: "success" },
      ],
      preState: {
        boxes: [
          { id: "box-x", value: x, label: "x (main)", tone: "done" },
          { id: "box-n", value: x, label: "n (hàm)", tone: "warning" },
          { id: "box-kq", value: null, label: "kq (main)" },
        ],
      },
      flights: [{ from: "box-n", to: "box-kq", value: res, tone: "success" }],
      output: [],
    },
    {
      line: printLine,
      chip: `In kq = ${res} → Output`,
      tone: "success",
      text: `Dòng ${printLine + 1}: Đẩy kết quả kq = ${res} nhận được từ hàm đi vào khung Output!`,
      vars: [["kq", `${res}`], ["Output", `${res}`]],
      boxes: [
        { id: "box-x", value: x, label: "x (main)", dim: true },
        { id: "box-kq", value: res, label: "kq (main)", tone: "success" },
      ],
      output: [res],
      done: true,
      flights: [{ from: "box-kq", to: "out-0", value: res, tone: "success" }],
    },
  ];

  return {
    title: cfg.title || `Luồng gọi hàm: truyền tham số → tính toán → trả kết quả (return)`,
    badge: cfg.badge || (isPy ? "Python · Hàm (def & return)" : "C++ · Hàm & Return"),
    language: lang,
    code,
    runnableCode: isPy
      ? code.join("\n")
      : `#include <iostream>\nusing namespace std;\nint binhPhuong(int n) { return n * n; }\nint main() {\n    int x = ${x};\n    int kq = binhPhuong(x);\n    cout << kq << endl;\n    return 0;\n}\n`,
    hasOutput: true,
    steps,
  };
}

/* ─── 17. recursion_stack: Factorial / Fibonacci / Memoization call stack ─── */
export function genRecursionStack(cfg: Record<string, any>, lang: "cpp" | "python"): BlockVizScene {
  const isPy = lang === "python";
  const mode = String(cfg.mode || "fact"); // "fact" | "memo"
  const n = Math.min(Math.max(Number(cfg.n ?? 4), 3), 5);

  if (mode === "memo") {
    const code = isPy
      ? [
          `memo = [-1] * 6`,
          `def fib(n):`,
          `    if n <= 1: return n`,
          `    if memo[n] != -1: return memo[n]`,
          `    memo[n] = fib(n-1) + fib(n-2)`,
          `    return memo[n]`,
          `print(fib(5))`,
        ]
      : [
          `int memo[6] = {-1,-1,-1,-1,-1,-1};`,
          `int fib(int n) {`,
          `  if (n <= 1) return n;`,
          `  if (memo[n] != -1) return memo[n];`,
          `  return memo[n] = fib(n-1) + fib(n-2);`,
          `}`,
          `cout << fib(5);`,
        ];

    const vals: Array<number | null> = [0, 1, null, null, null, null];
    const makeRow = (m: Array<number | null>, active: number, tone: "primary" | "success" = "primary"): VizRow[] => [
      {
        label: "memo[]",
        labelTone: "primary",
        cells: m.map((v, idx) => ({
          id: `m-${idx}`,
          value: v,
          label: `f(${idx})`,
          ptr: idx === active ? { label: `n=${idx}`, tone } : null,
          tone: idx === active ? tone : v !== null ? "done" : undefined,
        })),
      },
    ];

    const steps: BlockVizStep[] = [
      {
        line: 2,
        chip: "Cơ sở: f(0)=0, f(1)=1",
        tone: "primary",
        text: "Dòng 3: Hai trường hợp cơ sở f(0) = 0 và f(1) = 1 trả về ngay không cần gọi đệ quy tiếp.",
        vars: [["f(0)", "0"], ["f(1)", "1"]],
        rows: makeRow([...vals], 1, "primary"),
        output: [],
      },
    ];

    const fibSeq = [0, 1, 1, 2, 3, 5];
    for (let k = 2; k <= 5; k++) {
      const prev = [...vals];
      vals[k] = fibSeq[k];
      steps.push({
        line: 4,
        chip: `memo[${k}] = ${fibSeq[k - 1]} + ${fibSeq[k - 2]} = ${fibSeq[k]}`,
        tone: "primary",
        text: `Dòng 5: Tính f(${k}) = f(${k - 1}) + f(${k - 2}) = ${fibSeq[k - 1]} + ${fibSeq[k - 2]} = ${fibSeq[k]} rồi lưu vào bảng nhớ memo[${k}] để dùng lại trong O(1)!`,
        vars: [["n", `${k}`], [`memo[${k}]`, `${fibSeq[k]}`]],
        rows: makeRow([...vals], k, "success"),
        preState: { rows: makeRow(prev, k, "primary") },
        flights: [
          { from: `m-${k - 1}`, to: `m-${k}`, value: fibSeq[k - 1], tone: "primary", delay: 0 },
          { from: `m-${k - 2}`, to: `m-${k}`, value: `+${fibSeq[k - 2]}`, tone: "primary", delay: 220 },
        ],
        output: [],
      });
    }

    steps.push({
      line: 6,
      chip: `In fib(5) = 5 → Output`,
      tone: "success",
      text: "Dòng 7: Kết quả fib(5) = 5 được lấy ra và đẩy thẳng vào khung Output (mỗi trạng thái chỉ tính đúng 1 lần!).",
      vars: [["fib(5)", "5"], ["Output", "5"]],
      rows: makeRow([...vals], 5, "success"),
      output: [5],
      done: true,
      flights: [{ from: "m-5", to: "out-0", value: 5, tone: "success" }],
    });

    return {
      title: cfg.title || "Đệ quy có nhớ (Memoization): Lưu kết quả con vào bảng memo[]",
      badge: cfg.badge || (isPy ? "Python · Memoization" : "C++ · Đệ quy có nhớ"),
      language: lang,
      code,
      runnableCode: isPy
        ? code.join("\n")
        : `#include <iostream>\nusing namespace std;\nint memo[6] = {-1,-1,-1,-1,-1,-1};\nint fib(int n){ if(n<=1) return n; if(memo[n]!=-1) return memo[n]; return memo[n]=fib(n-1)+fib(n-2); }\nint main(){ cout << fib(5) << endl; return 0; }\n`,
      hasOutput: true,
      steps,
    };
  }

  // Factorial call stack going down then returning back up!
  const code = isPy
    ? [
        `def gt(n):`,
        `    if n <= 1: return 1`,
        `    return n * gt(n - 1)`,
        `print(gt(${n}))`,
      ]
    : [
        `int gt(int n) {`,
        `  if (n <= 1) return 1;`,
        `  return n * gt(n - 1);`,
        `}`,
        `cout << gt(${n});`,
      ];

  const frames = Array.from({ length: n }, (_, k) => n - k); // e.g. [4, 3, 2, 1]
  const results: Array<number | null> = new Array(n).fill(null);

  const makeRow = (depth: number, activeIdx: number, tone: "primary" | "success" | "warning" = "primary"): VizRow[] => [
    {
      label: "Stack",
      cells: frames.map((val, idx) => ({
        id: `st-${idx}`,
        value: idx > depth ? null : results[idx] !== null ? `${results[idx]}` : `gt(${val})`,
        label: `n=${val}`,
        ptr: idx === activeIdx ? { label: results[idx] !== null ? "trả về" : "gọi", tone } : null,
        tone: idx === activeIdx ? tone : results[idx] !== null ? "success" : idx < depth ? "done" : undefined,
        dim: idx > depth,
        reservePolice: true,
      })),
    },
  ];

  const steps: BlockVizStep[] = [];
  for (let d = 0; d < n - 1; d++) {
    const curN = frames[d];
    steps.push({
      line: 2,
      chip: `gt(${curN}) gọi gt(${curN - 1})`,
      tone: "primary",
      text: `Dòng 3: gt(${curN}) chưa tới điều kiện dừng → xếp gt(${curN - 1}) vào ngăn xếp lời gọi (Call Stack).`,
      vars: [["n", `${curN}`], ["chờ", `${curN} × gt(${curN - 1})`]],
      rows: makeRow(d + 1, d + 1, "primary"),
      preState: { rows: makeRow(d, d, "primary") },
      flights: [{ from: `st-${d}`, to: `st-${d + 1}`, value: `n-1`, tone: "primary" }],
      output: [],
    });
  }

  // Base case n == 1
  results[n - 1] = 1;
  steps.push({
    line: 1,
    chip: `Điều kiện dừng: gt(1) = 1 ✓`,
    preChip: `Kiểm tra: 1 <= 1 ?`,
    tone: "success",
    deferVerdict: true,
    text: `Dòng 2: Chạm điều kiện dừng n <= 1! Khối cảnh sát xác nhận Đúng → gt(1) trả về 1 (không gọi sâu thêm nữa).`,
    vars: [["n", "1"], ["return", "1"]],
    preVars: [["n", "1"], ["if", "đang xét..."]],
    rows: makeRow(n - 1, n - 1, "success"),
    preState: { rows: makeRow(n - 1, n - 1, "primary") },
    policeCheck: { targetId: `st-${n - 1}`, cond: "n<=1", verdict: "pass", value: 1 },
    output: [],
  });

  // Unwind stack returning back up
  for (let d = n - 2; d >= 0; d--) {
    const prevResults = [...results];
    const curN = frames[d];
    const childVal = results[d + 1]!;
    results[d] = curN * childVal;
    steps.push({
      line: 2,
      chip: `gt(${curN}) = ${curN} × ${childVal} = ${results[d]}`,
      tone: "warning",
      text: `Dòng 3 (quay lui): Nhận ${childVal} từ gt(${curN - 1}) → nhân với ${curN} được ${results[d]} trả về khung trên!`,
      vars: [["n", `${curN}`], ["trả về", `${results[d]}`]],
      rows: makeRow(n - 1, d, "warning"),
      preState: {
        rows: [
          {
            label: "Stack",
            cells: frames.map((val, idx) => ({
              id: `st-${idx}`,
              value: prevResults[idx] !== null ? `${prevResults[idx]}` : `gt(${val})`,
              label: `n=${val}`,
              tone: prevResults[idx] !== null ? "success" : "done",
              reservePolice: true,
            })),
          },
        ],
      },
      flights: [{ from: `st-${d + 1}`, to: `st-${d}`, value: `×${childVal}`, tone: "warning" }],
      output: [],
    });
  }

  const finalAns = results[0]!;
  steps.push({
    line: isPy ? 3 : 4,
    chip: `In gt(${n}) = ${finalAns} → Output`,
    tone: "success",
    text: `Dòng ${isPy ? 4 : 5}: Ngăn xếp đệ quy trả xong về gt(${n}) = ${finalAns} → đẩy vào khung Output!`,
    vars: [[`gt(${n})`, `${finalAns}`], ["Output", `${finalAns}`]],
    rows: makeRow(n - 1, 0, "success"),
    output: [finalAns],
    done: true,
    flights: [{ from: "st-0", to: "out-0", value: finalAns, tone: "success" }],
  });

  return {
    title: cfg.title || `Ngăn xếp đệ quy tính giai thừa gt(${n}) = ${finalAns}`,
    badge: cfg.badge || (isPy ? "Python · Đệ quy" : "C++ · Đệ quy"),
    language: lang,
    code,
    runnableCode: isPy
      ? code.join("\n")
      : `#include <iostream>\nusing namespace std;\nint gt(int n){ if(n<=1) return 1; return n * gt(n-1); }\nint main(){ cout << gt(${n}) << endl; return 0; }\n`,
    hasOutput: true,
    steps,
  };
}

/* ─── 18. backtracking_tree: Backtracking binary strings / combinations / permutations ─── */
export function genBacktrackingTree(cfg: Record<string, any>, lang: "cpp" | "python"): BlockVizScene {
  const isPy = lang === "python";
  const code = isPy
    ? [
        `x = ["?", "?"]`,
        `def thu(i):`,
        `    if i == 2: print("".join(x)); return`,
        `    for v in ["0", "1"]:`,
        `        x[i] = v`,
        `        thu(i + 1)`,
        `thu(0)`,
      ]
    : [
        `int x[2];`,
        `void thu(int i) {`,
        `  if (i == 2) { cout << x[0] << x[1] << " "; return; }`,
        `  for (int v = 0; v <= 1; v++) {`,
        `    x[i] = v;`,
        `    thu(i + 1);`,
        `  }`,
        `}`,
      ];

  const makeSnap = (x0: string | null, x1: string | null, activeIdx: number | null, tone: "primary" | "success" | "warning" = "primary"): VizRow[] => [
    {
      label: "x[]",
      cells: [
        { id: "x-0", value: x0, label: "x[0]", ptr: activeIdx === 0 ? { label: "i=0", tone } : null, tone: activeIdx === 0 ? tone : x0 !== null ? "done" : undefined },
        { id: "x-1", value: x1, label: "x[1]", ptr: activeIdx === 1 ? { label: "i=1", tone } : null, tone: activeIdx === 1 ? tone : x1 !== null ? "done" : undefined },
      ],
    },
  ];

  const combos: Array<[string, string]> = [
    ["0", "0"],
    ["0", "1"],
    ["1", "0"],
    ["1", "1"],
  ];

  const steps: BlockVizStep[] = [
    {
      line: 0,
      chip: "Bắt đầu quay lui thu(0)",
      tone: "primary",
      text: "Khởi tạo 2 ô trống x[0], x[1]. Tại mỗi ô, ta lần lượt thử gán 0 rồi quay lui thử 1.",
      vars: [["i", "0"], ["x", "[?, ?]"]],
      rows: makeSnap(null, null, 0),
      output: [],
    },
  ];

  const out: string[] = [];
  let prevX0: string | null = null;
  combos.forEach(([a, b], idx) => {
    if (a !== prevX0) {
      steps.push({
        line: 4,
        chip: `Thử x[0] = ${a}`,
        tone: "primary",
        text: `Tại i = 0: Chọn x[0] = ${a}, rồi gọi đệ quy thu(1) để điền tiếp x[1].`,
        vars: [["i", "0"], ["x[0]", a]],
        rows: makeSnap(a, null, 0, "primary"),
        output: [...out],
      });
      prevX0 = a;
    }
    steps.push({
      line: 4,
      chip: `Thử x[1] = ${b}`,
      tone: "warning",
      text: `Tại i = 1: Chọn x[1] = ${b} → đủ độ dài 2 với cấu hình "${a}${b}".`,
      vars: [["i", "1"], ["x", `[${a}, ${b}]`]],
      rows: makeSnap(a, b, 1, "warning"),
      output: [...out],
    });
    const str = `${a}${b}`;
    out.push(str);
    steps.push({
      line: 2,
      chip: `i == 2 → Xuất "${str}"`,
      tone: "success",
      text: `Dòng 3: Đủ 2 vị trí (i == 2) → đẩy cấu hình "${str}" vào Output rồi quay lui thử nhánh tiếp theo!`,
      vars: [["i", "2"], ["Output", out.join(" ")]],
      rows: makeSnap(a, b, null, "success"),
      output: [...out],
      done: idx === combos.length - 1,
      flights: [{ from: "x-1", to: `out-${idx}`, value: str, tone: "success" }],
    });
  });

  return {
    title: cfg.title || "Quay lui (Backtracking) sinh mọi dãy nhị phân độ dài 2",
    badge: cfg.badge || (isPy ? "Python · Quay lui" : "C++ · Quay lui"),
    language: lang,
    code,
    runnableCode: isPy
      ? code.join("\n")
      : `#include <iostream>\nusing namespace std;\nint x[2];\nvoid thu(int i){ if(i==2){ cout<<x[0]<<x[1]<<" "; return; } for(int v=0;v<=1;v++){ x[i]=v; thu(i+1); } }\nint main(){ thu(0); return 0; }\n`,
    hasOutput: true,
    steps,
  };
}
