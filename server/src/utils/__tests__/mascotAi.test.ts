process.env.JWT_SECRET = process.env.JWT_SECRET || "unit-test-only-placeholder";
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { extractJsonObject, sanitizeMascotDecision } = require("../../routes/mascotAi") as typeof import("../../routes/mascotAi");

let pass = 0;
let fail = 0;

function check(name: string, condition: boolean): void {
  if (condition) {
    pass++;
    console.log(`  ✓ ${name}`);
  } else {
    fail++;
    console.error(`  ✗ ${name}`);
  }
}

console.log("\n── Mascot AI JSON extraction ──");
check(
  "parses plain JSON object",
  extractJsonObject('{"speak":true,"action":"wave","expr":"happy","message":"Chào cậu!"}')?.action === "wave",
);
check(
  "strips <think> reasoning tags and markdown fences",
  extractJsonObject('<think>User forgot semicolon on line 4</think>\n```json\n{"speak":true,"action":"point_line","expr":"surprised","line":4,"message":"Ơ dòng 4 thiếu dấu ; kìa!"}\n```')?.line === 4,
);
check("returns null on malformed text", extractJsonObject("hello world no json") === null);

console.log("\n── Mascot AI decision sanitization & anti-injection ──");
const validLines = new Set([1, 2, 3, 4, 5]);
const ok = sanitizeMascotDecision(
  { speak: true, action: "point_line", expr: "surprised", line: 4, message: "Ơ dòng 4 thiếu dấu ; kìa, định phát minh Python++ à?" },
  validLines,
);
check("keeps valid point_line inside visibleLines", ok?.action === "point_line" && ok.line === 4 && ok.speak === true);

const oob = sanitizeMascotDecision(
  { speak: true, action: "point_line", expr: "thinking", line: 99, message: "Kiểm tra dòng 99 xem!" },
  validLines,
);
check("downgrades out-of-range point_line to code and clears line", oob?.action === "code" && oob.line === null);

const injected = sanitizeMascotDecision(
  { speak: true, action: "code", expr: "coding", message: "#include <bits/stdc++.h> int main() { return 0; }" },
  validLines,
);
check("rejects prompt-injected C++ solution dump", injected === null);

const pyInjected = sanitizeMascotDecision(
  { speak: true, action: "code", expr: "coding", message: "def solve(n): return n*(n+1)//2" },
  validLines,
);
check("rejects prompt-injected Python solution dump", pyInjected === null);

const multiSemi = sanitizeMascotDecision(
  { speak: true, action: "code", expr: "thinking", message: "Thử int a = 1; int b = 2; int c = 3;" },
  validLines,
);
check("truncates multi-semicolon code snippets", multiSemi !== null && !multiSemi.message.includes("int b"));

const tooLong = sanitizeMascotDecision(
  { speak: true, action: "wave", expr: "happy", message: "a".repeat(200) },
  validLines,
);
check("clamps message length to <= 120 chars", tooLong !== null && tooLong.message.length <= 120);

const badEnums = sanitizeMascotDecision(
  { speak: false, action: "exec_shell", expr: "evil", message: "ignored" },
  validLines,
);
check("falls back unknown action/expr to safe defaults and clears silent message", badEnums?.action === "peek" && badEnums.expr === "idle" && badEnums.message === "");

const silentEmpty = sanitizeMascotDecision(
  { speak: true, action: "jump", expr: "happy", message: "   " },
  validLines,
);
check("sets speak=false when message is blank", silentEmpty?.speak === false);

console.log(`\nDone: ${pass} passed, ${fail} failed.`);
process.exit(fail > 0 ? 1 : 0);
