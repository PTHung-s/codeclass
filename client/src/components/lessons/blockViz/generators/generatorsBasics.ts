import type { BlockVizScene, BlockVizStep, VizCell, VizGridCell, VizRow } from "../types";

export type GeneratorFn = (cfg: Record<string, any>, lang: "cpp" | "python") => BlockVizScene;

function makeWrapCpp(lines: string[]): string {
  return `#include <iostream>\nusing namespace std;\n\nint main() {\n${lines.map((l) => "    " + l).join("\n")}\n    return 0;\n}\n`;
}

/* ─── 1. io_print: Hello World, sequential execution, cout/print, formatting ─── */
export function genIoPrint(cfg: Record<string, any>, lang: "cpp" | "python"): BlockVizScene {
  const isPy = lang === "python";
  const items: Array<string | number> = Array.isArray(cfg.items) && cfg.items.length
    ? cfg.items
    : ["Xin chao", "CodeClass", 2026];
  const title = cfg.title || (isPy ? "Chạy tuần tự từng lệnh print() từ trên xuống dưới" : "Chạy tuần tự các lệnh xuất cout ra Output");
  const badge = cfg.badge || (isPy ? "Python · Xuất dữ liệu" : "C++ · Xuất dữ liệu");

  const code = items.map((it) => {
    const lit = typeof it === "string" ? `"${it}"` : String(it);
    return isPy ? `print(${lit})` : `cout << ${lit} << endl;`;
  });

  const makeRow = (activeIdx: number, doneBefore: number): VizRow[] => [
    {
      label: "Lệnh",
      cells: items.map((val, idx) => ({
        id: `stmt-${idx}`,
        value: val,
        label: `dòng ${idx + 1}`,
        ptr: idx === activeIdx ? { label: "chạy", tone: "primary" } : null,
        tone: idx === activeIdx ? "success" : idx < doneBefore ? "done" : undefined,
      })),
    },
  ];

  const steps: BlockVizStep[] = [
    {
      line: 0,
      chip: "Bắt đầu chương trình",
      tone: "primary",
      text: `Chương trình chuẩn bị chạy lần lượt ${items.length} câu lệnh từ trên xuống dưới. Khung Output đang trống.`,
      vars: [["dòng", "1"], ["Output", "trống"]],
      rows: makeRow(0, 0),
      output: [],
    },
  ];

  const acc: Array<string | number> = [];
  items.forEach((val, idx) => {
    const prevOut = [...acc];
    acc.push(val);
    const isLast = idx === items.length - 1;
    steps.push({
      line: idx,
      chip: isPy ? `print(${val}) → Output` : `cout << ${val} → Output`,
      tone: "success",
      text: `Dòng ${idx + 1}: Thực thi lệnh xuất → đẩy khối "${val}" đi thẳng vào khung Output.`,
      vars: [["dòng", `${idx + 1}`], ["đã in", `${acc.length}/${items.length}`]],
      preVars: [["dòng", `${idx + 1}`], ["đã in", `${prevOut.length}/${items.length}`]],
      rows: makeRow(idx, idx),
      output: [...acc],
      done: isLast,
      flights: [{ from: `stmt-${idx}`, to: `out-${idx}`, value: val, tone: "success" }],
    });
  });

  return {
    title,
    badge,
    language: lang,
    code,
    runnableCode: isPy ? code.join("\n") : makeWrapCpp(code),
    hasOutput: true,
    steps,
  };
}

/* ─── 2. io_input: cin / input(), freopen, type casting ─── */
export function genIoInput(cfg: Record<string, any>, lang: "cpp" | "python"): BlockVizScene {
  const isPy = lang === "python";
  const varName = String(cfg.varName || "x");
  const rawVal = cfg.rawVal !== undefined ? cfg.rawVal : "15";
  const numVal = Number(cfg.numVal ?? (Number.isNaN(Number(rawVal)) ? 15 : Number(rawVal)));
  const addVal = Number(cfg.addVal ?? 5);
  const resVal = numVal + addVal;
  const title = cfg.title || (isPy ? `Nhập input(), ép kiểu int() và in kết quả` : `Đọc dữ liệu bằng cin vào RAM rồi xuất cout`);

  const code = isPy
    ? [
        `s = input()          # nhận "${rawVal}"`,
        `${varName} = int(s)         # ép chuỗi -> số`,
        `kq = ${varName} + ${addVal}`,
        `print(kq)`,
      ]
    : [
        `int ${varName};`,
        `cin >> ${varName};          // đọc ${numVal}`,
        `int kq = ${varName} + ${addVal};`,
        `cout << kq;`,
      ];

  const steps: BlockVizStep[] = isPy
    ? [
        {
          line: 0,
          chip: `Input: "${rawVal}"`,
          tone: "primary",
          text: `Dòng 1: input() đọc dữ liệu bàn phím "${rawVal}" (kiểu chuỗi str) rồi cất vào ô s.`,
          vars: [["input", `"${rawVal}"`], ["s", `"${rawVal}"`]],
          boxes: [
            { id: "in-0", value: `"${rawVal}"`, label: "Bàn phím", tone: "primary" },
            { id: "box-s", value: `"${rawVal}"`, label: "s (str)", tone: "primary" },
            { id: "box-x", value: null, label: `${varName} (int)` },
            { id: "box-kq", value: null, label: "kq" },
          ],
          preState: {
            boxes: [
              { id: "in-0", value: `"${rawVal}"`, label: "Bàn phím", tone: "primary" },
              { id: "box-s", value: null, label: "s (str)" },
              { id: "box-x", value: null, label: `${varName} (int)` },
              { id: "box-kq", value: null, label: "kq" },
            ],
          },
          flights: [{ from: "in-0", to: "box-s", value: `"${rawVal}"`, tone: "primary" }],
          output: [],
        },
        {
          line: 1,
          chip: `int("${rawVal}") → ${numVal}`,
          tone: "warning",
          text: `Dòng 2: Hàm int(s) chuyển chuỗi "${rawVal}" thành số nguyên ${numVal} để tính toán được.`,
          vars: [["s", `"${rawVal}"`], [varName, `${numVal}`]],
          boxes: [
            { id: "in-0", value: `"${rawVal}"`, label: "Bàn phím", dim: true },
            { id: "box-s", value: `"${rawVal}"`, label: "s (str)", tone: "done" },
            { id: "box-x", value: numVal, label: `${varName} (int)`, tone: "warning" },
            { id: "box-kq", value: null, label: "kq" },
          ],
          preState: {
            boxes: [
              { id: "in-0", value: `"${rawVal}"`, label: "Bàn phím", dim: true },
              { id: "box-s", value: `"${rawVal}"`, label: "s (str)", tone: "done" },
              { id: "box-x", value: null, label: `${varName} (int)` },
              { id: "box-kq", value: null, label: "kq" },
            ],
          },
          flights: [{ from: "box-s", to: "box-x", value: numVal, tone: "warning" }],
          output: [],
        },
        {
          line: 2,
          chip: `${numVal} + ${addVal} = ${resVal}`,
          tone: "primary",
          text: `Dòng 3: Lấy ${varName} = ${numVal} cộng thêm ${addVal} → lưu ${resVal} vào ô kq.`,
          vars: [[varName, `${numVal}`], ["kq", `${resVal}`]],
          boxes: [
            { id: "in-0", value: `"${rawVal}"`, label: "Bàn phím", dim: true },
            { id: "box-s", value: `"${rawVal}"`, label: "s (str)", dim: true },
            { id: "box-x", value: numVal, label: `${varName} (int)`, tone: "done" },
            { id: "box-kq", value: resVal, label: "kq", tone: "success" },
          ],
          preState: {
            boxes: [
              { id: "in-0", value: `"${rawVal}"`, label: "Bàn phím", dim: true },
              { id: "box-s", value: `"${rawVal}"`, label: "s (str)", dim: true },
              { id: "box-x", value: numVal, label: `${varName} (int)`, tone: "done" },
              { id: "box-kq", value: null, label: "kq" },
            ],
          },
          flights: [{ from: "box-x", to: "box-kq", value: `+${addVal}`, tone: "primary" }],
          output: [],
        },
        {
          line: 3,
          chip: `print(${resVal}) → Output`,
          tone: "success",
          text: `Dòng 4: Thực thi print(kq) → đẩy ô kết quả ${resVal} đi vào khung Output!`,
          vars: [["kq", `${resVal}`], ["Output", `${resVal}`]],
          boxes: [
            { id: "in-0", value: `"${rawVal}"`, label: "Bàn phím", dim: true },
            { id: "box-s", value: `"${rawVal}"`, label: "s (str)", dim: true },
            { id: "box-x", value: numVal, label: `${varName} (int)`, tone: "done" },
            { id: "box-kq", value: resVal, label: "kq", tone: "success" },
          ],
          output: [resVal],
          done: true,
          flights: [{ from: "box-kq", to: "out-0", value: resVal, tone: "success" }],
        },
      ]
    : [
        {
          line: 0,
          chip: `Cấp ô RAM "${varName}"`,
          tone: "primary",
          text: `Dòng 1: Khai báo biến int ${varName} → tạo sẵn một ô trống trong RAM chờ nhận số.`,
          vars: [[varName, "?"], ["kq", "—"]],
          boxes: [
            { id: "in-0", value: numVal, label: "Input (cin)", tone: "primary" },
            { id: "box-x", value: null, label: `${varName} (int)`, tone: "primary" },
            { id: "box-kq", value: null, label: "kq" },
          ],
          output: [],
        },
        {
          line: 1,
          chip: `cin >> ${varName} (${numVal})`,
          tone: "primary",
          text: `Dòng 2: Lệnh cin đọc số ${numVal} từ luồng Input và đổ thẳng vào ô RAM ${varName}.`,
          vars: [[varName, `${numVal}`], ["kq", "—"]],
          boxes: [
            { id: "in-0", value: numVal, label: "Input (cin)", dim: true },
            { id: "box-x", value: numVal, label: `${varName} (int)`, tone: "success" },
            { id: "box-kq", value: null, label: "kq" },
          ],
          preState: {
            boxes: [
              { id: "in-0", value: numVal, label: "Input (cin)", tone: "primary" },
              { id: "box-x", value: null, label: `${varName} (int)` },
              { id: "box-kq", value: null, label: "kq" },
            ],
          },
          flights: [{ from: "in-0", to: "box-x", value: numVal, tone: "primary" }],
          output: [],
        },
        {
          line: 2,
          chip: `kq = ${numVal} + ${addVal} = ${resVal}`,
          tone: "primary",
          text: `Dòng 3: Lấy giá trị từ ô ${varName} (${numVal}) cộng ${addVal} → lưu ${resVal} vào ô kq.`,
          vars: [[varName, `${numVal}`], ["kq", `${resVal}`]],
          boxes: [
            { id: "in-0", value: numVal, label: "Input (cin)", dim: true },
            { id: "box-x", value: numVal, label: `${varName} (int)`, tone: "done" },
            { id: "box-kq", value: resVal, label: "kq", tone: "success" },
          ],
          preState: {
            boxes: [
              { id: "in-0", value: numVal, label: "Input (cin)", dim: true },
              { id: "box-x", value: numVal, label: `${varName} (int)`, tone: "done" },
              { id: "box-kq", value: null, label: "kq" },
            ],
          },
          flights: [{ from: "box-x", to: "box-kq", value: `+${addVal}`, tone: "primary" }],
          output: [],
        },
        {
          line: 3,
          chip: `cout << ${resVal} → Output`,
          tone: "success",
          text: `Dòng 4: Thực thi cout << kq → khối ${resVal} di chuyển vào khung Output!`,
          vars: [["kq", `${resVal}`], ["Output", `${resVal}`]],
          boxes: [
            { id: "in-0", value: numVal, label: "Input (cin)", dim: true },
            { id: "box-x", value: numVal, label: `${varName} (int)`, tone: "done" },
            { id: "box-kq", value: resVal, label: "kq", tone: "success" },
          ],
          output: [resVal],
          done: true,
          flights: [{ from: "box-kq", to: "out-0", value: resVal, tone: "success" }],
        },
      ];

  return {
    title,
    badge: cfg.badge || (isPy ? "Python · Nhập & Ép kiểu" : "C++ · Luồng cin/cout"),
    language: lang,
    code,
    runnableCode: isPy
      ? `${varName} = int("${rawVal}")\nkq = ${varName} + ${addVal}\nprint(kq)`
      : makeWrapCpp([`int ${varName} = ${numVal};`, `int kq = ${varName} + ${addVal};`, `cout << kq << endl;`]),
    hasOutput: true,
    steps,
  };
}

/* ─── 3. vars_memory: RAM boxes, types, assignment & updates (+=, -=, overflow) ─── */
export function genVarsMemory(cfg: Record<string, any>, lang: "cpp" | "python"): BlockVizScene {
  const isPy = lang === "python";
  const mode = String(cfg.mode || "assign");
  const title = cfg.title || (mode === "types" ? "Các kiểu dữ liệu lưu trong ô nhớ RAM" : "Biến như ô nhớ RAM: khởi tạo và cập nhật giá trị");

  if (mode === "types") {
    const items: Array<{ name: string; type: string; value: string | number; bytes?: string }> =
      Array.isArray(cfg.items) && cfg.items.length
        ? cfg.items
        : isPy
          ? [
              { name: "tuoi", type: "int", value: 15 },
              { name: "diem", type: "float", value: 8.5 },
              { name: "ten", type: "str", value: '"An"' },
              { name: "dat", type: "bool", value: "True" },
            ]
          : [
              { name: "tuoi", type: "int", value: 15, bytes: "4B" },
              { name: "diem", type: "double", value: 8.5, bytes: "8B" },
              { name: "xep", type: "char", value: "'A'", bytes: "1B" },
              { name: "dat", type: "bool", value: "true", bytes: "1B" },
            ];

    const code = items.map((it) => (isPy ? `${it.name} = ${it.value}` : `${it.type} ${it.name} = ${it.value};`));
    code.push(isPy ? `print(${items[0].name}, ${items[1].name})` : `cout << ${items[0].name} << " " << ${items[1].name};`);

    const makeBoxes = (upto: number): VizCell[] =>
      items.map((it, idx) => ({
        id: `var-${idx}`,
        value: idx <= upto ? it.value : null,
        label: it.bytes ? `${it.name} (${it.type}, ${it.bytes})` : `${it.name} (${it.type})`,
        ptr: idx === upto ? { label: it.type, tone: "primary" } : null,
        tone: idx === upto ? "primary" : idx < upto ? "done" : undefined,
      }));

    const steps: BlockVizStep[] = items.map((it, idx) => ({
      line: idx,
      chip: `${it.name} = ${it.value}`,
      tone: "primary",
      text: `Dòng ${idx + 1}: Cấp ô nhớ kiểu ${it.type} tên "${it.name}" và ghi giá trị ${it.value}.`,
      vars: items.slice(0, idx + 1).map((x) => [x.name, String(x.value)]),
      boxes: makeBoxes(idx),
      output: [],
    }));

    const outVals = [items[0].value, items[1].value];
    steps.push({
      line: code.length - 1,
      chip: isPy ? "print(...) → Output" : "cout → Output",
      tone: "success",
      text: `Dòng ${code.length}: Đọc giá trị từ ô ${items[0].name} và ${items[1].name} rồi đẩy vào khung Output.`,
      vars: items.map((x) => [x.name, String(x.value)]),
      boxes: makeBoxes(items.length - 1).map((b, i) => (i <= 1 ? { ...b, tone: "success" } : b)),
      output: outVals,
      done: true,
      flights: [
        { from: "var-0", to: "out-0", value: outVals[0], tone: "success", delay: 0 },
        { from: "var-1", to: "out-1", value: outVals[1], tone: "success", delay: 320 },
      ],
    });

    return {
      title,
      badge: cfg.badge || (isPy ? "Python · Kiểu dữ liệu" : "C++ · Ô nhớ & Kiểu"),
      language: lang,
      code,
      runnableCode: isPy ? code.join("\n") : makeWrapCpp(code),
      hasOutput: true,
      steps,
    };
  }

  // Default: variable creation + mutation (+= / -= / *=)
  const vName = String(cfg.varName || "diem");
  const initVal = Number(cfg.initVal ?? 10);
  const delta1 = Number(cfg.delta1 ?? 5);
  const delta2 = Number(cfg.delta2 ?? -3);
  const after1 = initVal + delta1;
  const after2 = after1 + delta2;
  const op1 = delta1 >= 0 ? `${vName} += ${delta1}` : `${vName} -= ${Math.abs(delta1)}`;
  const op2 = delta2 >= 0 ? `${vName} += ${delta2}` : `${vName} -= ${Math.abs(delta2)}`;

  const code = isPy
    ? [`${vName} = ${initVal}`, op1, op2, `print(${vName})`]
    : [`int ${vName} = ${initVal};`, `${op1};`, `${op2};`, `cout << ${vName};`];

  const steps: BlockVizStep[] = [
    {
      line: 0,
      chip: `${vName} = ${initVal}`,
      tone: "primary",
      text: `Dòng 1: Tạo ô nhớ "${vName}" và đặt giá trị ban đầu là ${initVal}.`,
      vars: [[vName, `${initVal}`]],
      boxes: [{ id: "box-v", ptrSlotId: "ptr-v", value: initVal, label: vName, ptr: { label: "khởi tạo", tone: "primary" }, tone: "primary" }],
      output: [],
    },
    {
      line: 1,
      chip: `${initVal} ${delta1 >= 0 ? "+" : "−"} ${Math.abs(delta1)} = ${after1}`,
      tone: "primary",
      text: `Dòng 2: Cập nhật tại chỗ: lấy ${initVal} ${delta1 >= 0 ? "cộng" : "trừ"} ${Math.abs(delta1)} → ghi đè ${after1} vào ô ${vName}.`,
      vars: [[vName, `${after1}`]],
      preVars: [[vName, `${initVal}`]],
      boxes: [{ id: "box-v", ptrSlotId: "ptr-v", value: after1, label: vName, ptr: { label: `=${after1}`, tone: "primary" }, tone: "primary" }],
      preState: {
        boxes: [{ id: "box-v", ptrSlotId: "ptr-v", value: initVal, label: vName, ptr: { label: `=${initVal}`, tone: "primary" }, tone: "primary" }],
      },
      ptrMove: { fromId: "ptr-v", toId: "ptr-v", toLabel: `=${after1}`, delta: `${delta1 >= 0 ? "+" : "−"}${Math.abs(delta1)}`, tone: "primary" },
      output: [],
    },
    {
      line: 2,
      chip: `${after1} ${delta2 >= 0 ? "+" : "−"} ${Math.abs(delta2)} = ${after2}`,
      tone: "warning",
      text: `Dòng 3: Tiếp tục cập nhật: ${after1} ${delta2 >= 0 ? "+" : "−"} ${Math.abs(delta2)} → giá trị mới trong ô ${vName} là ${after2}.`,
      vars: [[vName, `${after2}`]],
      preVars: [[vName, `${after1}`]],
      boxes: [{ id: "box-v", ptrSlotId: "ptr-v", value: after2, label: vName, ptr: { label: `=${after2}`, tone: "warning" }, tone: "warning" }],
      preState: {
        boxes: [{ id: "box-v", ptrSlotId: "ptr-v", value: after1, label: vName, ptr: { label: `=${after1}`, tone: "primary" }, tone: "primary" }],
      },
      ptrMove: { fromId: "ptr-v", toId: "ptr-v", toLabel: `=${after2}`, delta: `${delta2 >= 0 ? "+" : "−"}${Math.abs(delta2)}`, tone: "warning" },
      output: [],
    },
    {
      line: 3,
      chip: isPy ? `print(${after2}) → Output` : `cout << ${after2} → Output`,
      tone: "success",
      text: `Dòng 4: Xuất giá trị hiện tại của biến ${vName} (${after2}) đi vào khung Output!`,
      vars: [[vName, `${after2}`], ["Output", `${after2}`]],
      boxes: [{ id: "box-v", ptrSlotId: "ptr-v", value: after2, label: vName, ptr: { label: "in ra", tone: "success" }, tone: "success" }],
      output: [after2],
      done: true,
      flights: [{ from: "box-v", to: "out-0", value: after2, tone: "success" }],
    },
  ];

  return {
    title,
    badge: cfg.badge || (isPy ? "Python · Biến & Gán" : "C++ · Biến & Gán"),
    language: lang,
    code,
    runnableCode: isPy ? code.join("\n") : makeWrapCpp(code),
    hasOutput: true,
    steps,
  };
}

/* ─── 4. arithmetic_ops: +, -, *, /, %, //, **, operator precedence ─── */
export function genArithmeticOps(cfg: Record<string, any>, lang: "cpp" | "python"): BlockVizScene {
  const isPy = lang === "python";
  const a = Number(cfg.a ?? 17);
  const b = Number(cfg.b ?? 5);
  const mode = String(cfg.mode || "divmod");

  if (mode === "precedence") {
    const x = Number(cfg.x ?? 2);
    const y = Number(cfg.y ?? 3);
    const z = Number(cfg.z ?? 4);
    const prod = y * z;
    const total = x + prod;
    const code = isPy
      ? [`kq = ${x} + ${y} * ${z}`, `print(kq)`]
      : [`int kq = ${x} + ${y} * ${z};`, `cout << kq;`];
    const steps: BlockVizStep[] = [
      {
        line: 0,
        chip: `Ưu tiên nhân (*) trước`,
        tone: "warning",
        text: `Dòng 1: Trong biểu thức ${x} + ${y} * ${z}, phép nhân (*) ưu tiên cao hơn nên máy tính ${y} * ${z} = ${prod} trước!`,
        vars: [["bước 1", `${y} * ${z} = ${prod}`], ["kq", "?"]],
        boxes: [
          { id: "b-x", value: x, label: "số 1", dim: true },
          { id: "b-y", value: y, label: "nhân 1", tone: "warning" },
          { id: "b-z", value: z, label: "nhân 2", tone: "warning" },
          { id: "b-p", value: prod, label: `${y}*${z}`, tone: "warning" },
          { id: "b-kq", value: null, label: "kq" },
        ],
        preState: {
          boxes: [
            { id: "b-x", value: x, label: "số 1" },
            { id: "b-y", value: y, label: "nhân 1", tone: "warning" },
            { id: "b-z", value: z, label: "nhân 2", tone: "warning" },
            { id: "b-p", value: null, label: `${y}*${z}` },
            { id: "b-kq", value: null, label: "kq" },
          ],
        },
        flights: [
          { from: "b-y", to: "b-p", value: y, tone: "warning", delay: 0 },
          { from: "b-z", to: "b-p", value: `×${z}`, tone: "warning", delay: 220 },
        ],
        output: [],
      },
      {
        line: 0,
        chip: `${x} + ${prod} = ${total}`,
        tone: "primary",
        text: `Dòng 1 (tiếp): Sau khi có ${prod}, mới cộng với ${x} → được kq = ${total}.`,
        vars: [["bước 2", `${x} + ${prod} = ${total}`], ["kq", `${total}`]],
        boxes: [
          { id: "b-x", value: x, label: "số 1", tone: "primary" },
          { id: "b-y", value: y, label: "nhân 1", dim: true },
          { id: "b-z", value: z, label: "nhân 2", dim: true },
          { id: "b-p", value: prod, label: `${y}*${z}`, tone: "primary" },
          { id: "b-kq", value: total, label: "kq", tone: "success" },
        ],
        preState: {
          boxes: [
            { id: "b-x", value: x, label: "số 1", tone: "primary" },
            { id: "b-y", value: y, label: "nhân 1", dim: true },
            { id: "b-z", value: z, label: "nhân 2", dim: true },
            { id: "b-p", value: prod, label: `${y}*${z}`, tone: "done" },
            { id: "b-kq", value: null, label: "kq" },
          ],
        },
        flights: [
          { from: "b-x", to: "b-kq", value: x, tone: "primary", delay: 0 },
          { from: "b-p", to: "b-kq", value: `+${prod}`, tone: "primary", delay: 220 },
        ],
        output: [],
      },
      {
        line: 1,
        chip: isPy ? `print(${total}) → Output` : `cout << ${total} → Output`,
        tone: "success",
        text: `Dòng 2: Đẩy kết quả kq = ${total} đi vào khung Output!`,
        vars: [["kq", `${total}`], ["Output", `${total}`]],
        boxes: [
          { id: "b-x", value: x, label: "số 1", dim: true },
          { id: "b-p", value: prod, label: `${y}*${z}`, dim: true },
          { id: "b-kq", value: total, label: "kq", tone: "success" },
        ],
        output: [total],
        done: true,
        flights: [{ from: "b-kq", to: "out-0", value: total, tone: "success" }],
      },
    ];
    return {
      title: cfg.title || `Thứ tự ưu tiên toán tử: ${x} + ${y} * ${z}`,
      badge: cfg.badge || (isPy ? "Python · Ưu tiên toán tử" : "C++ · Ưu tiên toán tử"),
      language: lang,
      code,
      runnableCode: isPy ? code.join("\n") : makeWrapCpp(code),
      hasOutput: true,
      steps,
    };
  }

  const q = Math.floor(a / b);
  const r = a % b;
  const code = isPy
    ? [`a, b = ${a}, ${b}`, `thuong = a // b`, `du = a % b`, `print(thuong, du)`]
    : [`int a = ${a}, b = ${b};`, `int thuong = a / b;`, `int du = a % b;`, `cout << thuong << " " << du;`];

  const steps: BlockVizStep[] = [
    {
      line: 0,
      chip: `a = ${a}, b = ${b}`,
      tone: "primary",
      text: `Dòng 1: Lưu hai số nguyên a = ${a} và b = ${b} vào hai ô nhớ trong RAM.`,
      vars: [["a", `${a}`], ["b", `${b}`]],
      boxes: [
        { id: "box-a", value: a, label: "a", tone: "primary" },
        { id: "box-b", value: b, label: "b", tone: "primary" },
        { id: "box-q", value: null, label: "thuong" },
        { id: "box-r", value: null, label: "du" },
      ],
      output: [],
    },
    {
      line: 1,
      chip: `${a} ${isPy ? "//" : "/"} ${b} = ${q}`,
      tone: "primary",
      text: `Dòng 2: Chia lấy nguyên ${a} cho ${b} được thương nguyên = ${q} (bỏ phần thập phân).`,
      vars: [["a", `${a}`], ["b", `${b}`], ["thuong", `${q}`]],
      boxes: [
        { id: "box-a", value: a, label: "a", tone: "done" },
        { id: "box-b", value: b, label: "b", tone: "done" },
        { id: "box-q", value: q, label: "thuong", tone: "success" },
        { id: "box-r", value: null, label: "du" },
      ],
      preState: {
        boxes: [
          { id: "box-a", value: a, label: "a", tone: "primary" },
          { id: "box-b", value: b, label: "b", tone: "primary" },
          { id: "box-q", value: null, label: "thuong" },
          { id: "box-r", value: null, label: "du" },
        ],
      },
      flights: [
        { from: "box-a", to: "box-q", value: a, tone: "primary", delay: 0 },
        { from: "box-b", to: "box-q", value: `÷${b}`, tone: "primary", delay: 220 },
      ],
      output: [],
    },
    {
      line: 2,
      chip: `${a} % ${b} = ${r}`,
      tone: "warning",
      text: `Dòng 3: Chia lấy dư (${a} = ${b}×${q} + ${r}) → lưu số dư ${r} vào ô du.`,
      vars: [["thuong", `${q}`], ["du", `${r}`]],
      boxes: [
        { id: "box-a", value: a, label: "a", tone: "done" },
        { id: "box-b", value: b, label: "b", tone: "done" },
        { id: "box-q", value: q, label: "thuong", tone: "done" },
        { id: "box-r", value: r, label: "du", tone: "warning" },
      ],
      preState: {
        boxes: [
          { id: "box-a", value: a, label: "a", tone: "done" },
          { id: "box-b", value: b, label: "b", tone: "done" },
          { id: "box-q", value: q, label: "thuong", tone: "done" },
          { id: "box-r", value: null, label: "du" },
        ],
      },
      flights: [
        { from: "box-a", to: "box-r", value: a, tone: "warning", delay: 0 },
        { from: "box-b", to: "box-r", value: `%${b}`, tone: "warning", delay: 220 },
      ],
      output: [],
    },
    {
      line: 3,
      chip: `In ${q} và ${r} → Output`,
      tone: "success",
      text: `Dòng 4: Xuất lần lượt thương (${q}) và số dư (${r}) đi vào khung Output!`,
      vars: [["thuong", `${q}`], ["du", `${r}`], ["Output", `${q} ${r}`]],
      boxes: [
        { id: "box-a", value: a, label: "a", dim: true },
        { id: "box-b", value: b, label: "b", dim: true },
        { id: "box-q", value: q, label: "thuong", tone: "success" },
        { id: "box-r", value: r, label: "du", tone: "success" },
      ],
      output: [q, r],
      done: true,
      flights: [
        { from: "box-q", to: "out-0", value: q, tone: "success", delay: 0 },
        { from: "box-r", to: "out-1", value: r, tone: "success", delay: 360 },
      ],
    },
  ];

  return {
    title: cfg.title || `Phép chia lấy nguyên và chia lấy dư: ${a} và ${b}`,
    badge: cfg.badge || (isPy ? "Python · Toán tử số học" : "C++ · Toán tử số học"),
    language: lang,
    code,
    runnableCode: isPy ? code.join("\n") : makeWrapCpp(code),
    hasOutput: true,
    steps,
  };
}

/* ─── 5. compare_logic: Comparison & Boolean logic with Police `if` ─── */
export function genCompareLogic(cfg: Record<string, any>, lang: "cpp" | "python"): BlockVizScene {
  const isPy = lang === "python";
  const x = Number(cfg.x ?? 8);
  const low = Number(cfg.low ?? 5);
  const high = Number(cfg.high ?? 10);
  const ok1 = x >= low;
  const ok2 = x <= high;
  const both = ok1 && ok2;

  const code = isPy
    ? [
        `x = ${x}`,
        `if x >= ${low} and x <= ${high}:`,
        `    print("Hop le")`,
        `else:`,
        `    print("Khong hop le")`,
      ]
    : [
        `int x = ${x};`,
        `if (x >= ${low} && x <= ${high})`,
        `    cout << "Hop le";`,
        `else`,
        `    cout << "Khong hop le";`,
      ];

  const steps: BlockVizStep[] = [
    {
      line: 0,
      chip: `x = ${x}`,
      tone: "primary",
      text: `Dòng 1: Lưu x = ${x}. Cần kiểm tra đồng thời x >= ${low} và x <= ${high}.`,
      vars: [["x", `${x}`]],
      boxes: [{ id: "box-x", value: x, label: "x", tone: "primary", reservePolice: true }],
      output: [],
    },
    {
      line: 1,
      chip: both ? `${low} <= ${x} <= ${high} → Đúng ✓` : `Điều kiện → Sai ✗`,
      preChip: `Kiểm tra: ${x}>=${low} ${isPy ? "and" : "&&"} ${x}<=${high} ?`,
      tone: both ? "success" : "error",
      deferVerdict: true,
      text: `Dòng 2: Khối cảnh sát kiểm tra (${x} >= ${low} là ${ok1 ? "Đúng" : "Sai"}) và (${x} <= ${high} là ${ok2 ? "Đúng" : "Sai"}) → kết quả chung là ${both ? "Đúng!" : "Sai!"}`,
      vars: [["x", `${x}`], ["kết quả", both ? "Đúng ✓" : "Sai ✗"]],
      preVars: [["x", `${x}`], ["if", "đang xét..."]],
      boxes: [{ id: "box-x", value: x, label: "x", tone: both ? "success" : "error", reservePolice: true }],
      preState: { boxes: [{ id: "box-x", value: x, label: "x", tone: "primary", reservePolice: true }] },
      policeCheck: { targetId: "box-x", cond: `${low}<=x<=${high}`, verdict: both ? "pass" : "destroy", value: x },
      output: [],
    },
    {
      line: both ? 2 : 4,
      chip: both ? `In "Hop le"` : `In "Khong hop le"`,
      tone: "success",
      text: both
        ? `Dòng 3: Điều kiện Đúng → chạy nhánh if và xuất "Hop le" vào khung Output.`
        : `Dòng 5: Điều kiện Sai → bỏ qua dòng 3, nhảy sang nhánh else xuất "Khong hop le".`,
      vars: [["x", `${x}`], ["Output", both ? "Hop le" : "Khong hop le"]],
      boxes: [{ id: "box-x", value: x, label: "x", tone: both ? "success" : "warning", reservePolice: true }],
      output: [both ? "Hop le" : "Khong hop le"],
      done: true,
      flights: [{ from: "box-x", to: "out-0", value: both ? "Hop le" : "Khong hop le", tone: "success" }],
    },
  ];

  return {
    title: cfg.title || `So sánh và kết hợp điều kiện logic (${isPy ? "and / or" : "&& / ||"})`,
    badge: cfg.badge || (isPy ? "Python · Logic" : "C++ · Toán tử Logic"),
    language: lang,
    code,
    runnableCode: isPy ? code.join("\n") : makeWrapCpp(code),
    hasOutput: true,
    steps,
  };
}

/* ─── 6. branch_if: if, if-else, else-if / elif, nested-if, switch-case ─── */
export function genBranchIf(cfg: Record<string, any>, lang: "cpp" | "python"): BlockVizScene {
  const isPy = lang === "python";
  const score = Number(cfg.score ?? 7);
  const mode = String(cfg.mode || "elif");

  if (mode === "switch" && !isPy) {
    const day = Number(cfg.day ?? 2);
    const fallThrough = Boolean(cfg.fallThrough);
    const code = fallThrough
      ? [
          `int d = ${day};`,
          `switch (d) {`,
          `  case 1: cout << "T2 ";`,
          `  case 2: cout << "T3 ";`,
          `  case 3: cout << "T4 ";`,
          `}`,
        ]
      : [
          `int d = ${day};`,
          `switch (d) {`,
          `  case 1: cout << "T2"; break;`,
          `  case 2: cout << "T3"; break;`,
          `  default: cout << "Khac";`,
          `}`,
        ];

    const steps: BlockVizStep[] = [
      {
        line: 0,
        chip: `d = ${day}`,
        tone: "primary",
        text: `Dòng 1: Lưu giá trị d = ${day} vào ô RAM để đưa vào lệnh switch.`,
        vars: [["d", `${day}`]],
        boxes: [{ id: "box-d", value: day, label: "d", tone: "primary", reservePolice: true }],
        output: [],
      },
      {
        line: 2,
        chip: day === 1 ? "case 1 → Khớp ✓" : "case 1 → Không khớp ✗",
        preChip: `Kiểm tra case 1 (d == 1)?`,
        tone: day === 1 ? "success" : "error",
        deferVerdict: true,
        text: `Dòng 3: Kiểm tra case 1: d = ${day} ${day === 1 ? "khớp!" : "không khớp → đi tiếp xuống case 2."}`,
        vars: [["d", `${day}`], ["case 1", day === 1 ? "Khớp ✓" : "Sai ✗"]],
        preVars: [["d", `${day}`], ["case 1", "đang xét..."]],
        boxes: [{ id: "box-d", value: day, label: "d", tone: day === 1 ? "success" : "error", reservePolice: true }],
        preState: { boxes: [{ id: "box-d", value: day, label: "d", tone: "primary", reservePolice: true }] },
        policeCheck: { targetId: "box-d", cond: "d==1", verdict: day === 1 ? "pass" : "destroy", value: day },
        output: [],
      },
      {
        line: 3,
        chip: "case 2 → Khớp ✓",
        preChip: `Kiểm tra case 2 (d == 2)?`,
        tone: "success",
        deferVerdict: true,
        text: `Dòng 4: Kiểm tra case 2: d == 2 Đúng → vào thực thi lệnh in "T3"!`,
        vars: [["d", `${day}`], ["case 2", "Khớp ✓"]],
        preVars: [["d", `${day}`], ["case 2", "đang xét..."]],
        boxes: [{ id: "box-d", value: day, label: "d", tone: "success", reservePolice: true }],
        preState: { boxes: [{ id: "box-d", value: day, label: "d", tone: "primary", reservePolice: true }] },
        policeCheck: { targetId: "box-d", cond: "d==2", verdict: "pass", value: day },
        output: [],
      },
      {
        line: 3,
        chip: `cout << "T3" → Output`,
        tone: "success",
        text: fallThrough
          ? `Dòng 4: In "T3" vào Output, nhưng thiếu break nên chương trình tiếp tục trôi xuống case 3!`
          : `Dòng 4: In "T3" vào Output rồi gặp break → thoát switch ngay lập tức!`,
        vars: [["d", `${day}`], ["Output", "T3"]],
        boxes: [{ id: "box-d", value: day, label: "d", tone: "success", reservePolice: true }],
        output: ["T3"],
        done: !fallThrough,
        flights: [{ from: "box-d", to: "out-0", value: "T3", tone: "success" }],
      },
    ];

    if (fallThrough) {
      steps.push({
        line: 4,
        chip: `Fall-through → In thêm "T4"!`,
        tone: "warning",
        text: `Dòng 5: Vì case 2 không có break, máy chạy luôn lệnh của case 3 và in thêm "T4" vào Output!`,
        vars: [["d", `${day}`], ["Output", "T3 T4"]],
        boxes: [{ id: "box-d", value: day, label: "d", tone: "warning", reservePolice: true }],
        output: ["T3", "T4"],
        done: true,
        flights: [{ from: "box-d", to: "out-1", value: "T4", tone: "warning" }],
      });
    }

    return {
      title: cfg.title || (fallThrough ? "Hiệu ứng Fall-Through khi thiếu break trong switch" : "Cấu trúc switch-case và lệnh break"),
      badge: cfg.badge || "C++ · Switch-Case",
      language: "cpp",
      code,
      runnableCode: makeWrapCpp(code),
      hasOutput: true,
      steps,
    };
  }

  // Multi-branch if / elif / else using contextual Police `if` below `diem`
  const code = isPy
    ? [
        `diem = ${score}`,
        `if diem >= 8:`,
        `    print("Gioi")`,
        `elif diem >= 5:`,
        `    print("Dat")`,
        `else:`,
        `    print("Chua dat")`,
      ]
    : [
        `int diem = ${score};`,
        `if (diem >= 8)`,
        `    cout << "Gioi";`,
        `else if (diem >= 5)`,
        `    cout << "Dat";`,
        `else`,
        `    cout << "Chua dat";`,
      ];

  const steps: BlockVizStep[] = [
    {
      line: 0,
      chip: `diem = ${score}`,
      tone: "primary",
      text: `Dòng 1: Lưu diem = ${score} vào ô nhớ. Chương trình sẽ xét từng điều kiện từ trên xuống dưới.`,
      vars: [["diem", `${score}`]],
      boxes: [{ id: "box-s", value: score, label: "diem", tone: "primary", reservePolice: true }],
      output: [],
    },
  ];

  if (score >= 8) {
    steps.push(
      {
        line: 1,
        chip: `${score} >= 8 → Đúng ✓`,
        preChip: `Kiểm tra: ${score} >= 8 ?`,
        tone: "success",
        deferVerdict: true,
        text: `Dòng 2: Khối cảnh sát kiểm tra ${score} >= 8 → Đúng! Chạy nhánh đầu và bỏ qua các nhánh còn lại.`,
        vars: [["diem", `${score}`], ["nhánh", "Gioi ✓"]],
        preVars: [["diem", `${score}`], ["if", "đang xét..."]],
        boxes: [{ id: "box-s", value: score, label: "diem", tone: "success", reservePolice: true }],
        preState: { boxes: [{ id: "box-s", value: score, label: "diem", tone: "primary", reservePolice: true }] },
        policeCheck: { targetId: "box-s", cond: ">=8", verdict: "pass", value: score },
        output: [],
      },
      {
        line: 2,
        chip: `In "Gioi" → Output`,
        tone: "success",
        text: `Dòng 3: Xuất "Gioi" đi vào khung Output và kết thúc cấu trúc rẽ nhánh!`,
        vars: [["diem", `${score}`], ["Output", "Gioi"]],
        boxes: [{ id: "box-s", value: score, label: "diem", tone: "success", reservePolice: true }],
        output: ["Gioi"],
        done: true,
        flights: [{ from: "box-s", to: "out-0", value: "Gioi", tone: "success" }],
      },
    );
  } else if (score >= 5) {
    steps.push(
      {
        line: 1,
        chip: `${score} >= 8 → Sai ✗`,
        preChip: `Kiểm tra: ${score} >= 8 ?`,
        tone: "error",
        deferVerdict: true,
        text: `Dòng 2: Khối cảnh sát kiểm tra ${score} >= 8 → Sai! Bỏ qua dòng 3, chuyển xuống kiểm tra nhánh tiếp theo ở dòng 4.`,
        vars: [["diem", `${score}`], ["if 1", "Sai ✗"]],
        preVars: [["diem", `${score}`], ["if 1", "đang xét..."]],
        boxes: [{ id: "box-s", value: score, label: "diem", tone: "error", reservePolice: true }],
        preState: { boxes: [{ id: "box-s", value: score, label: "diem", tone: "primary", reservePolice: true }] },
        policeCheck: { targetId: "box-s", cond: ">=8", verdict: "destroy", value: score },
        output: [],
      },
      {
        line: 3,
        chip: `${score} >= 5 → Đúng ✓`,
        preChip: `Kiểm tra: ${score} >= 5 ?`,
        tone: "success",
        deferVerdict: true,
        text: `Dòng 4: Khối cảnh sát kiểm tra ${score} >= 5 → Đúng! Đi vào dòng 5 để in "Dat".`,
        vars: [["diem", `${score}`], ["if 2", "Đúng ✓"]],
        preVars: [["diem", `${score}`], ["if 2", "đang xét..."]],
        boxes: [{ id: "box-s", value: score, label: "diem", tone: "success", reservePolice: true }],
        preState: { boxes: [{ id: "box-s", value: score, label: "diem", tone: "primary", reservePolice: true }] },
        policeCheck: { targetId: "box-s", cond: ">=5", verdict: "pass", value: score },
        output: [],
      },
      {
        line: 4,
        chip: `In "Dat" → Output`,
        tone: "success",
        text: `Dòng 5: Xuất "Dat" vào khung Output rồi bỏ qua nhánh else!`,
        vars: [["diem", `${score}`], ["Output", "Dat"]],
        boxes: [{ id: "box-s", value: score, label: "diem", tone: "success", reservePolice: true }],
        output: ["Dat"],
        done: true,
        flights: [{ from: "box-s", to: "out-0", value: "Dat", tone: "success" }],
      },
    );
  } else {
    steps.push(
      {
        line: 1,
        chip: `${score} >= 8 → Sai ✗`,
        preChip: `Kiểm tra: ${score} >= 8 ?`,
        tone: "error",
        deferVerdict: true,
        text: `Dòng 2: Kiểm tra ${score} >= 8 Sai → chuyển xuống dòng 4.`,
        vars: [["diem", `${score}`], ["if 1", "Sai ✗"]],
        preVars: [["diem", `${score}`], ["if 1", "đang xét..."]],
        boxes: [{ id: "box-s", value: score, label: "diem", tone: "error", reservePolice: true }],
        preState: { boxes: [{ id: "box-s", value: score, label: "diem", tone: "primary", reservePolice: true }] },
        policeCheck: { targetId: "box-s", cond: ">=8", verdict: "destroy", value: score },
        output: [],
      },
      {
        line: 3,
        chip: `${score} >= 5 → Sai ✗`,
        preChip: `Kiểm tra: ${score} >= 5 ?`,
        tone: "error",
        deferVerdict: true,
        text: `Dòng 4: Kiểm tra ${score} >= 5 cũng Sai → rơi xuống nhánh mặc định else ở dòng 7.`,
        vars: [["diem", `${score}`], ["if 2", "Sai ✗"]],
        preVars: [["diem", `${score}`], ["if 2", "đang xét..."]],
        boxes: [{ id: "box-s", value: score, label: "diem", tone: "error", reservePolice: true }],
        preState: { boxes: [{ id: "box-s", value: score, label: "diem", tone: "primary", reservePolice: true }] },
        policeCheck: { targetId: "box-s", cond: ">=5", verdict: "destroy", value: score },
        output: [],
      },
      {
        line: 6,
        chip: `else → In "Chua dat"`,
        tone: "warning",
        text: `Dòng 7: Chạy nhánh else cuối cùng → xuất "Chua dat" vào khung Output.`,
        vars: [["diem", `${score}`], ["Output", "Chua dat"]],
        boxes: [{ id: "box-s", value: score, label: "diem", tone: "warning", reservePolice: true }],
        output: ["Chua dat"],
        done: true,
        flights: [{ from: "box-s", to: "out-0", value: "Chua dat", tone: "warning" }],
      },
    );
  }

  return {
    title: cfg.title || (isPy ? "Rẽ nhánh if / elif / else theo thứ tự từ trên xuống" : "Rẽ nhánh if / else if / else theo thứ tự từ trên xuống"),
    badge: cfg.badge || (isPy ? "Python · Rẽ nhánh" : "C++ · Điều kiện"),
    language: lang,
    code,
    runnableCode: isPy ? code.join("\n") : makeWrapCpp(code),
    hasOutput: true,
    steps,
  };
}

/* ─── 7. loop_for_filter: Approved v12 Tab 1 (for + Police if filter / sum / count) ─── */
export function genLoopForFilter(cfg: Record<string, any>, lang: "cpp" | "python"): BlockVizScene {
  const isPy = lang === "python";
  const arr: number[] = Array.isArray(cfg.array) && cfg.array.length ? cfg.array.map(Number).slice(0, 6) : [4, 7, 2, 8];
  const mode = String(cfg.mode || "even_print"); // "even_print" | "sum" | "count_gt"
  const threshold = Number(cfg.threshold ?? 5);

  if (mode === "sum") {
    const code = isPy
      ? [
          `a = [${arr.join(", ")}]`,
          `tong = 0`,
          `for i in range(${arr.length}):`,
          `    tong += a[i]`,
          `print(tong)`,
        ]
      : [
          `int a[${arr.length}] = {${arr.join(", ")}};`,
          `int tong = 0;`,
          `for (int i = 0; i < ${arr.length}; i++) {`,
          `  tong += a[i];`,
          `}`,
          `cout << tong;`,
        ];

    const makeSnap = (i: number | null, tong: number | null, done = false) => ({
      rows: [
        {
          cells: arr.map((v, idx) => ({
            id: `a-${idx}`,
            ptrSlotId: `ptr-a-${idx}`,
            value: v,
            label: `a[${idx}]`,
            ptr: !done && i === idx ? { label: `i=${idx}`, tone: "primary" as const } : null,
            tone: done ? ("done" as const) : i === idx ? ("primary" as const) : i !== null && idx < i ? ("done" as const) : undefined,
          })),
        },
      ],
      boxes: [{ id: "var-tong", value: tong, label: "tong", tone: done ? ("success" as const) : tong !== null ? ("primary" as const) : undefined }],
    });

    const steps: BlockVizStep[] = [
      {
        line: 0,
        chip: `Khởi tạo mảng a[]`,
        tone: "primary",
        text: `Dòng 1: Tạo ${arr.length} ô vuông lưu dãy [${arr.join(", ")}].`,
        vars: [["n", `${arr.length}`]],
        ...makeSnap(null, null),
        output: [],
      },
      {
        line: 1,
        chip: `tong = 0`,
        tone: "primary",
        text: `Dòng 2: Đặt biến tích lũy tong = 0 để cộng dồn từng phần tử.`,
        vars: [["tong", "0"]],
        ...makeSnap(null, 0),
        output: [],
      },
    ];

    let running = 0;
    for (let i = 0; i < arr.length; i++) {
      steps.push({
        line: 2,
        chip: i === 0 ? `i = 0; 0 < ${arr.length} → Đúng ✓` : `i++ → ${i}; ${i} < ${arr.length} → Đúng ✓`,
        tone: "primary",
        text: i === 0
          ? `Dòng 3: Bắt đầu vòng for với i = 0 (0 < ${arr.length} Đúng) → cộng a[0] = ${arr[0]}.`
          : `Dòng 3: Tăng i thêm +1 (${i - 1} → ${i}), con trỏ trượt sang a[${i}] = ${arr[i]}.`,
        vars: [["i", `${i}`], [`a[${i}]`, `${arr[i]}`], ["tong", `${running}`]],
        preVars: i > 0 ? [["i", `${i - 1}`], ["tong", `${running}`]] : undefined,
        ...makeSnap(i, running),
        preState: i > 0 ? makeSnap(i - 1, running) : undefined,
        ptrMove: i > 0 ? { fromId: `ptr-a-${i - 1}`, toId: `ptr-a-${i}`, toLabel: `i=${i}`, delta: "+1", tone: "primary" } : undefined,
        output: [],
      });

      const prev = running;
      running += arr[i];
      steps.push({
        line: 3,
        chip: `${prev} + ${arr[i]} = ${running}`,
        tone: "success",
        text: `Dòng 4: Lấy a[${i}] = ${arr[i]} cộng dồn vào ô tong (${prev} + ${arr[i]} = ${running}).`,
        vars: [["i", `${i}`], ["tong", `${running}`]],
        ...makeSnap(i, running),
        preState: makeSnap(i, prev),
        flights: [{ from: `a-${i}`, to: "var-tong", value: `+${arr[i]}`, tone: "primary" }],
        output: [],
      });
    }

    steps.push(
      {
        line: 2,
        chip: `i++ → ${arr.length}; Dừng vòng lặp`,
        tone: "error",
        text: `Dòng 3: Tăng i lên ${arr.length} vượt giới hạn → thoát vòng lặp!`,
        vars: [["i", `${arr.length}`], ["tong", `${running}`]],
        preVars: [["i", `${arr.length - 1}`], ["tong", `${running}`]],
        ...makeSnap(arr.length, running, true),
        preState: makeSnap(arr.length - 1, running, false),
        ptrMove: { fromId: `ptr-a-${arr.length - 1}`, toId: null, exitDx: 42, toLabel: `i=${arr.length}`, delta: "+1", tone: "error" },
        output: [],
      },
      {
        line: isPy ? 4 : 5,
        chip: `In tong = ${running} → Output`,
        tone: "success",
        text: `Dòng ${isPy ? 5 : 6}: Xuất tổng cuối cùng ${running} từ ô tong đi vào khung Output!`,
        vars: [["tong", `${running}`], ["Output", `${running}`]],
        ...makeSnap(arr.length, running, true),
        output: [running],
        done: true,
        flights: [{ from: "var-tong", to: "out-0", value: running, tone: "success" }],
      },
    );

    return {
      title: cfg.title || `Vòng lặp for duyệt mảng và cộng dồn tổng`,
      badge: cfg.badge || (isPy ? "Python · Vòng lặp for" : "C++ · Vòng lặp for"),
      language: lang,
      code,
      runnableCode: isPy ? code.join("\n") : makeWrapCpp(code),
      hasOutput: true,
      steps,
    };
  }

  // Exact approved v12 Tab 1: for + Police if filter (even numbers OR > threshold)
  const isGt = mode === "count_gt";
  const condStr = isGt ? `a[i] > ${threshold}` : `a[i] % 2 == 0`;
  const shortCond = isGt ? `>${threshold}` : `%2==0`;
  const check = (v: number) => (isGt ? v > threshold : v % 2 === 0);

  const code = isPy
    ? [
        `a = [${arr.join(", ")}]`,
        `for i in range(${arr.length}):`,
        `    if ${condStr}:`,
        `        print(a[i], end=" ")`,
      ]
    : [
        `int a[${arr.length}] = {${arr.join(", ")}};`,
        `for (int i = 0; i < ${arr.length}; i++) {`,
        `  if (${condStr}) {`,
        `    cout << a[i] << " ";`,
        `  }`,
        `}`,
      ];

  const makeRow = (activeI: number | null, activeTone: "primary" | "success" | "error" = "primary", done = false): VizRow[] => [
    {
      cells: arr.map((v, idx) => ({
        id: `a-${idx}`,
        ptrSlotId: `ptr-a-${idx}`,
        value: v,
        label: `a[${idx}]`,
        ptr: !done && activeI === idx ? { label: `i=${idx}`, tone: activeTone } : null,
        tone: done
          ? check(v) ? "done" : undefined
          : activeI === idx
            ? activeTone
            : activeI !== null && idx < activeI
              ? check(v) ? "done" : undefined
              : undefined,
        dim: done ? !check(v) : activeI !== null && idx < activeI && !check(v),
        reservePolice: true,
      })),
    },
  ];

  const steps: BlockVizStep[] = [
    {
      line: 0,
      chip: "Khởi tạo mảng a[]",
      tone: "primary",
      text: `Dòng 1: Tạo ${arr.length} khối vuông [${arr.join(", ")}]. Hàng dưới chừa sẵn cho cảnh sát if nên không xê dịch vị trí.`,
      vars: [["n", `${arr.length}`], ["i", "—"]],
      rows: makeRow(null),
      output: [],
    },
  ];

  const out: number[] = [];
  for (let i = 0; i < arr.length; i++) {
    const v = arr[i];
    const ok = check(v);

    steps.push({
      line: 1,
      chip: i === 0 ? `i = 0; 0 < ${arr.length} → Đúng ✓` : `i++ → ${i}; ${i} < ${arr.length} → Đúng ✓`,
      tone: "primary",
      text: i === 0
        ? `Dòng 2: Đặt i = 0, kiểm tra 0 < ${arr.length} Đúng → bước vào kiểm tra a[0] = ${v}.`
        : `Dòng 2: Tăng i thêm +1 (${i - 1} → ${i}), con trỏ trượt sang a[${i}] = ${v}.`,
      vars: [["i", `${i}`], [`a[${i}]`, `${v}`]],
      preVars: i > 0 ? [["i", `${i - 1}`], [`a[${i - 1}]`, `${arr[i - 1]}`]] : undefined,
      rows: makeRow(i, "primary"),
      preState: i > 0 ? { rows: makeRow(i - 1, "primary") } : undefined,
      ptrMove: i > 0 ? { fromId: `ptr-a-${i - 1}`, toId: `ptr-a-${i}`, toLabel: `i=${i}`, delta: "+1", tone: "primary" } : undefined,
      output: [...out],
    });

    steps.push({
      line: 2,
      chip: ok ? `${v} thỏa ${shortCond} → Cho qua ✓` : `${v} không thỏa → Tiêu diệt ✗`,
      preChip: `Kiểm tra: ${isGt ? `${v} > ${threshold}` : `${v} % 2 == 0`} ?`,
      tone: ok ? "success" : "error",
      deferVerdict: true,
      text: ok
        ? `Dòng 3: Cảnh sát if hiện phía dưới a[${i}] = ${v} → Đúng! Bật đèn xanh cho qua lệnh in.`
        : `Dòng 3: Cảnh sát if hiện phía dưới a[${i}] = ${v} → Sai! Chớp còi tiêu diệt và bỏ qua dòng 4.`,
      vars: [["i", `${i}`], [`a[${i}]`, `${v}`], ["if", ok ? "Đúng ✓" : "Sai ✗"]],
      preVars: [["i", `${i}`], [`a[${i}]`, `${v}`], ["if", "đang xét..."]],
      rows: makeRow(i, ok ? "success" : "error"),
      preState: { rows: makeRow(i, "primary") },
      policeCheck: { targetId: `a-${i}`, cond: shortCond, verdict: ok ? "pass" : "destroy", value: v },
      output: [...out],
    });

    if (ok) {
      const outIdx = out.length;
      out.push(v);
      steps.push({
        line: 3,
        chip: isPy ? `print(${v}) → Output` : `cout << ${v} → Output`,
        tone: "success",
        text: `Dòng 4: Thực thi lệnh in → khối số ${v} di chuyển từ a[${i}] vào khung Output.`,
        vars: [["i", `${i}`], ["Output", out.join(" ")]],
        rows: makeRow(i, "success"),
        output: [...out],
        flights: [{ from: `a-${i}`, to: `out-${outIdx}`, value: v, tone: "success" }],
      });
    }
  }

  steps.push({
    line: 1,
    chip: `i++ → ${arr.length}; Dừng vòng lặp`,
    tone: "error",
    text: `Dòng 2: Tăng i lên ${arr.length} vượt giới hạn → thoát vòng lặp! Kết quả Output: ${out.join(" ") || "(trống)"}.`,
    vars: [["i", `${arr.length}`], ["Output", out.join(" ") || "—"]],
    preVars: [["i", `${arr.length - 1}`], ["Output", out.join(" ") || "—"]],
    rows: makeRow(arr.length, "primary", true),
    preState: { rows: makeRow(arr.length - 1, "primary", false) },
    ptrMove: { fromId: `ptr-a-${arr.length - 1}`, toId: null, exitDx: 42, toLabel: `i=${arr.length}`, delta: "+1", tone: "error" },
    output: [...out],
    done: true,
  });

  return {
    title: cfg.title || (isGt ? `Lọc các số lớn hơn ${threshold} ra Output` : `Duyệt mảng và lọc số chẵn ra Output`),
    badge: cfg.badge || (isPy ? "Python · Vòng lặp for + if" : "C++ · Vòng lặp for + if"),
    language: lang,
    code,
    runnableCode: isPy ? code.join("\n") : makeWrapCpp(code),
    hasOutput: true,
    steps,
  };
}

/* ─── 8. loop_while: while, do-while, break & continue ─── */
export function genLoopWhile(cfg: Record<string, any>, lang: "cpp" | "python"): BlockVizScene {
  const isPy = lang === "python";
  const mode = String(cfg.mode || "while"); // "while" | "break_continue"
  const limit = Number(cfg.limit ?? 4);

  if (mode === "break_continue") {
    const skipVal = Number(cfg.skipVal ?? 2);
    const stopVal = Number(cfg.stopVal ?? 4);
    const code = isPy
      ? [
          `for i in range(1, 6):`,
          `    if i == ${skipVal}: continue`,
          `    if i == ${stopVal}: break`,
          `    print(i, end=" ")`,
        ]
      : [
          `for (int i = 1; i <= 5; i++) {`,
          `  if (i == ${skipVal}) continue;`,
          `  if (i == ${stopVal}) break;`,
          `  cout << i << " ";`,
          `}`,
        ];

    const nums = [1, 2, 3, 4, 5];
    const makeRow = (activeIdx: number | null, tone: "primary" | "success" | "warning" | "error" = "primary", done = false): VizRow[] => [
      {
        cells: nums.map((v, idx) => ({
          id: `n-${idx}`,
          ptrSlotId: `ptr-n-${idx}`,
          value: v,
          label: `i=${v}`,
          ptr: !done && activeIdx === idx ? { label: `i=${v}`, tone } : null,
          tone: activeIdx === idx ? tone : activeIdx !== null && idx < activeIdx ? "done" : undefined,
          dim: (done && idx >= stopVal - 1) || (v === skipVal && activeIdx !== null && idx < activeIdx),
          reservePolice: true,
        })),
      },
    ];

    const steps: BlockVizStep[] = [];
    const out: number[] = [];

    for (let idx = 0; idx < nums.length; idx++) {
      const v = nums[idx];
      steps.push({
        line: 0,
        chip: idx === 0 ? `i = 1 → Bắt đầu` : `i++ → ${v}`,
        tone: "primary",
        text: idx === 0 ? `Dòng 1: Bắt đầu vòng lặp với i = 1.` : `Dòng 1: Tăng i thêm +1 (${v - 1} → ${v}).`,
        vars: [["i", `${v}`]],
        preVars: idx > 0 ? [["i", `${v - 1}`]] : undefined,
        rows: makeRow(idx, "primary"),
        preState: idx > 0 ? { rows: makeRow(idx - 1, "primary") } : undefined,
        ptrMove: idx > 0 ? { fromId: `ptr-n-${idx - 1}`, toId: `ptr-n-${idx}`, toLabel: `i=${v}`, delta: "+1", tone: "primary" } : undefined,
        output: [...out],
      });

      const isSkip = v === skipVal;
      steps.push({
        line: 1,
        chip: isSkip ? `i == ${skipVal} → continue (Bỏ qua!)` : `${v} == ${skipVal} → Sai`,
        preChip: `Kiểm tra continue: ${v} == ${skipVal}?`,
        tone: isSkip ? "warning" : "primary",
        deferVerdict: true,
        text: isSkip
          ? `Dòng 2: Đúng i == ${skipVal}! Lệnh continue bỏ qua phần còn lại của lượt này và quay ngay lên tăng i.`
          : `Dòng 2: ${v} != ${skipVal} → không continue, đi xuống dòng 3.`,
        vars: [["i", `${v}`], ["continue", isSkip ? "Nhảy lượt!" : "Không"]],
        preVars: [["i", `${v}`], ["if", "đang xét..."]],
        rows: makeRow(idx, isSkip ? "warning" : "primary"),
        preState: { rows: makeRow(idx, "primary") },
        policeCheck: { targetId: `n-${idx}`, cond: `==${skipVal}`, verdict: isSkip ? "pass" : "destroy", value: v },
        output: [...out],
      });
      if (isSkip) continue;

      const isStop = v === stopVal;
      steps.push({
        line: 2,
        chip: isStop ? `i == ${stopVal} → break (Thoát ngay!)` : `${v} == ${stopVal} → Sai`,
        preChip: `Kiểm tra break: ${v} == ${stopVal}?`,
        tone: isStop ? "error" : "primary",
        deferVerdict: true,
        text: isStop
          ? `Dòng 3: Đúng i == ${stopVal}! Lệnh break dừng hẳn vòng lặp ngay lập tức (không chạy tới 5).`
          : `Dòng 3: ${v} != ${stopVal} → không break, đi xuống dòng 4 in ra Output.`,
        vars: [["i", `${v}`], ["break", isStop ? "Dừng ngay!" : "Không"]],
        preVars: [["i", `${v}`], ["if", "đang xét..."]],
        rows: makeRow(idx, isStop ? "error" : "primary", isStop),
        preState: { rows: makeRow(idx, "primary") },
        policeCheck: { targetId: `n-${idx}`, cond: `==${stopVal}`, verdict: isStop ? "pass" : "destroy", value: v },
        output: [...out],
        done: isStop,
      });
      if (isStop) break;

      const oi = out.length;
      out.push(v);
      steps.push({
        line: 3,
        chip: `In ${v} → Output`,
        tone: "success",
        text: `Dòng 4: Không bị continue hay break → đẩy số ${v} đi vào khung Output.`,
        vars: [["i", `${v}`], ["Output", out.join(" ")]],
        rows: makeRow(idx, "success"),
        output: [...out],
        flights: [{ from: `n-${idx}`, to: `out-${oi}`, value: v, tone: "success" }],
      });
    }

    return {
      title: cfg.title || `Phân biệt continue (bỏ qua 1 lượt) và break (thoát hẳn vòng lặp)`,
      badge: cfg.badge || (isPy ? "Python · break / continue" : "C++ · break / continue"),
      language: lang,
      code,
      runnableCode: isPy ? code.join("\n") : makeWrapCpp(code),
      hasOutput: true,
      steps,
    };
  }

  // Standard while countdown/countup
  const code = isPy
    ? [`i = 1`, `while i <= ${limit}:`, `    print(i, end=" ")`, `    i += 1`]
    : [`int i = 1;`, `while (i <= ${limit}) {`, `  cout << i << " ";`, `  i++;`, `}`];

  const steps: BlockVizStep[] = [
    {
      line: 0,
      chip: "i = 1",
      tone: "primary",
      text: `Dòng 1: Khởi tạo biến đếm i = 1 trước khi bước vào vòng while.`,
      vars: [["i", "1"]],
      boxes: [{ id: "box-i", ptrSlotId: "ptr-i", value: 1, label: "i", ptr: { label: "i=1", tone: "primary" }, tone: "primary", reservePolice: true }],
      output: [],
    },
  ];
  const out: number[] = [];
  for (let i = 1; i <= limit; i++) {
    steps.push({
      line: 1,
      chip: `${i} <= ${limit} → Đúng ✓`,
      preChip: `Kiểm tra while: ${i} <= ${limit}?`,
      tone: "success",
      deferVerdict: true,
      text: `Dòng 2: Kiểm tra điều kiện while (${i} <= ${limit}) Đúng → bước vào thân vòng lặp.`,
      vars: [["i", `${i}`], ["while", "Đúng ✓"]],
      preVars: [["i", `${i}`], ["while", "đang xét..."]],
      boxes: [{ id: "box-i", ptrSlotId: "ptr-i", value: i, label: "i", ptr: { label: `i=${i}`, tone: "success" }, tone: "success", reservePolice: true }],
      preState: { boxes: [{ id: "box-i", ptrSlotId: "ptr-i", value: i, label: "i", ptr: { label: `i=${i}`, tone: "primary" }, tone: "primary", reservePolice: true }] },
      policeCheck: { targetId: "box-i", cond: `<=${limit}`, verdict: "pass", value: i },
      output: [...out],
    });
    const oi = out.length;
    out.push(i);
    steps.push({
      line: 2,
      chip: `In ${i} → Output`,
      tone: "success",
      text: `Dòng 3: Xuất giá trị hiện tại i = ${i} đi vào khung Output.`,
      vars: [["i", `${i}`], ["Output", out.join(" ")]],
      boxes: [{ id: "box-i", ptrSlotId: "ptr-i", value: i, label: "i", ptr: { label: `i=${i}`, tone: "success" }, tone: "success", reservePolice: true }],
      output: [...out],
      flights: [{ from: "box-i", to: `out-${oi}`, value: i, tone: "success" }],
    });
    const nxt = i + 1;
    steps.push({
      line: 3,
      chip: `i += 1 → ${nxt}`,
      tone: "warning",
      text: `Dòng 4: Tăng i thêm +1 (${i} → ${nxt}) để tiến gần tới điều kiện dừng (tránh lặp vô hạn!).`,
      vars: [["i", `${nxt}`]],
      preVars: [["i", `${i}`]],
      boxes: [{ id: "box-i", ptrSlotId: "ptr-i", value: nxt, label: "i", ptr: { label: `i=${nxt}`, tone: "warning" }, tone: "warning", reservePolice: true }],
      preState: { boxes: [{ id: "box-i", ptrSlotId: "ptr-i", value: i, label: "i", ptr: { label: `i=${i}`, tone: "primary" }, tone: "primary", reservePolice: true }] },
      ptrMove: { fromId: "ptr-i", toId: "ptr-i", toLabel: `i=${nxt}`, delta: "+1", tone: "warning" },
      output: [...out],
    });
  }
  steps.push({
    line: 1,
    chip: `${limit + 1} <= ${limit} → Dừng ✗`,
    preChip: `Kiểm tra while: ${limit + 1} <= ${limit}?`,
    tone: "error",
    deferVerdict: true,
    text: `Dòng 2: Kiểm tra ${limit + 1} <= ${limit} Sai → thoát vòng while! Kết quả Output: ${out.join(" ")}.`,
    vars: [["i", `${limit + 1}`], ["Output", out.join(" ")]],
    preVars: [["i", `${limit + 1}`], ["while", "đang xét..."]],
    boxes: [{ id: "box-i", ptrSlotId: "ptr-i", value: limit + 1, label: "i", ptr: { label: `i=${limit + 1}`, tone: "error" }, tone: "error", reservePolice: true }],
    preState: { boxes: [{ id: "box-i", ptrSlotId: "ptr-i", value: limit + 1, label: "i", ptr: { label: `i=${limit + 1}`, tone: "primary" }, tone: "primary", reservePolice: true }] },
    policeCheck: { targetId: "box-i", cond: `<=${limit}`, verdict: "destroy", value: limit + 1 },
    output: [...out],
    done: true,
  });

  return {
    title: cfg.title || `Vòng lặp while chạy đến khi điều kiện dừng thành Sai`,
    badge: cfg.badge || (isPy ? "Python · Vòng lặp while" : "C++ · Vòng lặp while"),
    language: lang,
    code,
    runnableCode: isPy ? code.join("\n") : makeWrapCpp(code),
    hasOutput: true,
    steps,
  };
}

/* ─── 9. digit_process: Peel digits using n % 10 and n / 10 (count / sum / reverse) ─── */
export function genDigitProcess(cfg: Record<string, any>, lang: "cpp" | "python"): BlockVizScene {
  const isPy = lang === "python";
  const startN = Number(cfg.n ?? 472);
  const mode = String(cfg.mode || "sum"); // "sum" | "count" | "reverse"
  const ansName = mode === "count" ? "dem" : mode === "reverse" ? "dao" : "tong";

  const updateLine =
    mode === "count"
      ? isPy ? `    dem += 1` : `  dem++;`
      : mode === "reverse"
        ? isPy ? `    dao = dao * 10 + d` : `  dao = dao * 10 + d;`
        : isPy ? `    tong += d` : `  tong += d;`;

  const code = isPy
    ? [
        `n, ${ansName} = ${startN}, 0`,
        `while n > 0:`,
        `    d = n % 10`,
        updateLine,
        `    n //= 10`,
        `print(${ansName})`,
      ]
    : [
        `int n = ${startN}, ${ansName} = 0;`,
        `while (n > 0) {`,
        `  int d = n % 10;`,
        updateLine,
        `  n /= 10;`,
        `}`,
        `cout << ${ansName};`,
      ];

  const makeBoxes = (n: number, d: number | null, ans: number, nTone?: "primary" | "success" | "error", dTone?: "warning" | "done", aTone?: "primary" | "success"): VizCell[] => [
    { id: "box-n", ptrSlotId: "ptr-n", value: n, label: "n", ptr: n > 0 ? { label: "n>0", tone: nTone || "primary" } : { label: "n=0", tone: "error" }, tone: nTone, reservePolice: true },
    { id: "box-d", value: d, label: "d = n%10", tone: dTone },
    { id: "box-ans", value: ans, label: ansName, tone: aTone },
  ];

  const steps: BlockVizStep[] = [
    {
      line: 0,
      chip: `n = ${startN}, ${ansName} = 0`,
      tone: "primary",
      text: `Dòng 1: Khởi tạo n = ${startN} và ${ansName} = 0. Ta sẽ tách từng chữ số từ phải sang trái.`,
      vars: [["n", `${startN}`], [ansName, "0"]],
      boxes: makeBoxes(startN, null, 0, "primary"),
      output: [],
    },
  ];

  let n = startN;
  let ans = 0;
  while (n > 0) {
    const d = n % 10;
    const prevAns = ans;
    const nextAns = mode === "count" ? ans + 1 : mode === "reverse" ? ans * 10 + d : ans + d;
    const nextN = Math.floor(n / 10);

    steps.push({
      line: 2,
      chip: `Tách chữ số cuối: ${n} % 10 = ${d}`,
      tone: "warning",
      text: `Dòng 3: Phép % 10 tách chữ số hàng đơn vị d = ${d} ra khỏi n = ${n}.`,
      vars: [["n", `${n}`], ["d", `${d}`], [ansName, `${ans}`]],
      boxes: makeBoxes(n, d, ans, "primary", "warning"),
      preState: { boxes: makeBoxes(n, null, ans, "primary") },
      flights: [{ from: "box-n", to: "box-d", value: d, tone: "warning" }],
      output: [],
    });

    ans = nextAns;
    steps.push({
      line: 3,
      chip: mode === "count" ? `dem = ${prevAns} + 1 = ${ans}` : mode === "reverse" ? `dao = ${prevAns}×10 + ${d} = ${ans}` : `tong = ${prevAns} + ${d} = ${ans}`,
      tone: "success",
      text: `Dòng 4: Đẩy chữ số d = ${d} vào ô ${ansName} → cập nhật ${ansName} = ${ans}.`,
      vars: [["n", `${n}`], ["d", `${d}`], [ansName, `${ans}`]],
      boxes: makeBoxes(n, d, ans, "primary", "done", "success"),
      preState: { boxes: makeBoxes(n, d, prevAns, "primary", "warning") },
      flights: [{ from: "box-d", to: "box-ans", value: mode === "count" ? "+1" : mode === "reverse" ? `→${ans}` : `+${d}`, tone: "success" }],
      output: [],
    });

    steps.push({
      line: 4,
      chip: `Cắt chữ số cuối: ${n} → ${nextN}`,
      tone: "primary",
      text: `Dòng 5: Chia nguyên cho 10 (${n} → ${nextN}) để bỏ chữ số ${d} vừa xử lý.`,
      vars: [["n", `${nextN}`], [ansName, `${ans}`]],
      preVars: [["n", `${n}`], [ansName, `${ans}`]],
      boxes: makeBoxes(nextN, null, ans, nextN > 0 ? "primary" : "error", undefined, "primary"),
      preState: { boxes: makeBoxes(n, d, ans, "primary", "done", "primary") },
      ptrMove: { fromId: "ptr-n", toId: "ptr-n", toLabel: `n=${nextN}`, delta: "÷10", tone: "primary" },
      output: [],
    });

    n = nextN;
  }

  steps.push(
    {
      line: 1,
      chip: `n = 0 → Dừng vòng while`,
      preChip: `Kiểm tra: 0 > 0 ?`,
      tone: "error",
      deferVerdict: true,
      text: `Dòng 2: n đã về 0 (0 > 0 Sai) → thoát vòng while và chuẩn bị in kết quả!`,
      vars: [["n", "0"], [ansName, `${ans}`]],
      preVars: [["n", "0"], ["while", "đang xét..."]],
      boxes: makeBoxes(0, null, ans, "error", undefined, "success"),
      preState: { boxes: makeBoxes(0, null, ans, "primary", undefined, "primary") },
      policeCheck: { targetId: "box-n", cond: "n>0", verdict: "destroy", value: 0 },
      output: [],
    },
    {
      line: isPy ? 5 : 6,
      chip: `In ${ansName} = ${ans} → Output`,
      tone: "success",
      text: `Dòng ${isPy ? 6 : 7}: Xuất kết quả ${ans} đi vào khung Output!`,
      vars: [[ansName, `${ans}`], ["Output", `${ans}`]],
      boxes: makeBoxes(0, null, ans, undefined, undefined, "success"),
      output: [ans],
      done: true,
      flights: [{ from: "box-ans", to: "out-0", value: ans, tone: "success" }],
    },
  );

  return {
    title: cfg.title || (mode === "count" ? `Đếm chữ số của ${startN} bằng % 10 và chia 10` : mode === "reverse" ? `Đảo ngược số ${startN} từng chữ số` : `Tính tổng các chữ số của ${startN}`),
    badge: cfg.badge || (isPy ? "Python · Tách chữ số" : "C++ · Tách chữ số"),
    language: lang,
    code,
    runnableCode: isPy ? code.join("\n") : makeWrapCpp(code),
    hasOutput: true,
    steps,
  };
}

/* ─── 10. nested_loop_grid: Nested for (i, j) & 2D array grid traversal ─── */
export function genNestedLoopGrid(cfg: Record<string, any>, lang: "cpp" | "python"): BlockVizScene {
  const isPy = lang === "python";
  const mat: number[][] = Array.isArray(cfg.matrix) && cfg.matrix.length
    ? cfg.matrix
    : [
        [2, 5, 1],
        [4, 3, 6],
      ];
  const R = mat.length;
  const C = mat[0].length;

  const code = isPy
    ? [
        `tong = 0`,
        `for i in range(${R}):`,
        `    for j in range(${C}):`,
        `        tong += a[i][j]`,
        `print(tong)`,
      ]
    : [
        `int tong = 0;`,
        `for (int i = 0; i < ${R}; i++)`,
        `  for (int j = 0; j < ${C}; j++)`,
        `    tong += a[i][j];`,
        `cout << tong;`,
      ];

  const makeGrid = (curR: number, curC: number, done = false): VizGridCell[] => {
    const cells: VizGridCell[] = [];
    for (let r = 0; r < R; r++) {
      for (let c = 0; c < C; c++) {
        const visited = done || r < curR || (r === curR && c < curC);
        const active = !done && r === curR && c === curC;
        cells.push({
          id: `g-${r}-${c}`,
          r,
          c,
          value: mat[r][c],
          tone: active ? "primary" : visited ? "done" : undefined,
          badge: active ? `${r},${c}` : undefined,
        });
      }
    }
    return cells;
  };

  const steps: BlockVizStep[] = [
    {
      line: 0,
      chip: "tong = 0",
      tone: "primary",
      text: `Dòng 1: Khởi tạo tong = 0. Vòng ngoài i duyệt từng hàng (0..${R - 1}), vòng trong j duyệt từng cột (0..${C - 1}).`,
      vars: [["tong", "0"]],
      grid: { rows: R, cols: C, rowLabels: Array.from({ length: R }, (_, i) => `i=${i}`), colLabels: Array.from({ length: C }, (_, j) => `j=${j}`), cells: makeGrid(-1, -1) },
      boxes: [{ id: "var-tong", value: 0, label: "tong", tone: "primary" }],
      output: [],
    },
  ];

  let tong = 0;
  for (let r = 0; r < R; r++) {
    for (let c = 0; c < C; c++) {
      const prev = tong;
      tong += mat[r][c];
      steps.push({
        line: 3,
        chip: `a[${r}][${c}] = ${mat[r][c]} → tong = ${tong}`,
        tone: "primary",
        text: `Hàng i=${r}, cột j=${c}: Lấy ô a[${r}][${c}] = ${mat[r][c]} cộng vào tong (${prev} + ${mat[r][c]} = ${tong}).`,
        vars: [["i", `${r}`], ["j", `${c}`], ["tong", `${tong}`]],
        grid: { rows: R, cols: C, rowLabels: Array.from({ length: R }, (_, i) => `i=${i}`), colLabels: Array.from({ length: C }, (_, j) => `j=${j}`), cells: makeGrid(r, c) },
        boxes: [{ id: "var-tong", value: tong, label: "tong", tone: "success" }],
        preState: {
          grid: { rows: R, cols: C, rowLabels: Array.from({ length: R }, (_, i) => `i=${i}`), colLabels: Array.from({ length: C }, (_, j) => `j=${j}`), cells: makeGrid(r, c) },
          boxes: [{ id: "var-tong", value: prev, label: "tong", tone: "primary" }],
        },
        flights: [{ from: `g-${r}-${c}`, to: "var-tong", value: `+${mat[r][c]}`, tone: "primary" }],
        output: [],
      });
    }
  }

  steps.push({
    line: 4,
    chip: `In tong = ${tong} → Output`,
    tone: "success",
    text: `Dòng 5: Duyệt hết lưới ${R}×${C} → đẩy tổng ${tong} vào khung Output!`,
    vars: [["tong", `${tong}`], ["Output", `${tong}`]],
    grid: { rows: R, cols: C, rowLabels: Array.from({ length: R }, (_, i) => `i=${i}`), colLabels: Array.from({ length: C }, (_, j) => `j=${j}`), cells: makeGrid(R, C, true) },
    boxes: [{ id: "var-tong", value: tong, label: "tong", tone: "success" }],
    output: [tong],
    done: true,
    flights: [{ from: "var-tong", to: "out-0", value: tong, tone: "success" }],
  });

  return {
    title: cfg.title || `Vòng lặp lồng nhau duyệt lưới 2 chiều ${R}×${C}`,
    badge: cfg.badge || (isPy ? "Python · Lưới 2D" : "C++ · Mảng 2 chiều"),
    language: lang,
    code,
    runnableCode: isPy
      ? `a = ${JSON.stringify(mat)}\n` + code.join("\n")
      : makeWrapCpp([`int a[${R}][${C}] = {${mat.map((row) => `{${row.join(", ")}}`).join(", ")}};`, ...code]),
    hasOutput: true,
    steps,
  };
}
