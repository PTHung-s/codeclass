import prisma from "../utils/prisma";

export type SupportedCodeLang = "cpp" | "python";
export type NamingStyle =
  | "single_letter"
  | "short_abbreviated"
  | "descriptive_snake"
  | "camel_case"
  | "mixed"
  | "unknown";

export type StructureStyle =
  | "monolithic_main"
  | "helper_functions"
  | "clean_modular"
  | "unknown";

export type DebuggingHabit =
  | "careful_tester"
  | "iterative_debugger"
  | "trial_and_error_submitter"
  | "hint_reliant"
  | "speed_solver"
  | "new_learner";

export type MisconceptionCategory =
  | "syntax"
  | "logic"
  | "edge_case"
  | "complexity"
  | "style"
  | "concept";

export interface CodeArtifactSample {
  id: string;
  source:
    | "problem"
    | "exam"
    | "code_duel"
    | "challenge"
    | "project"
    | "codelab"
    | "debug_arena";
  title: string;
  language: SupportedCodeLang;
  code: string;
  verdict?: "AC" | "WA" | "TLE" | "RE" | "CE" | "MLE" | "UNKNOWN";
  passed?: boolean | null;
  skillId?: string | null;
  difficulty?: string | null;
  note?: string | null;
  stderr?: string | null;
  activeTimeSeconds?: number | null;
  typingSpeed?: number | null;
  attempts?: number | null;
  createdAt?: Date | string;
}

export interface SubmissionTelemetrySummary {
  avgAttemptsToAc: number;
  firstTryAcRate: number; // 0..100
  quickResubmitRate: number; // 0..100 (<45s between consecutive submits)
  hintRevealRate: number; // 0..100 (hints revealed / attempted problems)
  avgActiveSeconds: number;
  totalAttempts: number;
  solvedProblems: number;
}

export interface DetectedMisconception {
  code: string;
  label: string;
  category: MisconceptionCategory;
  severity: number; // 1..5
  occurrences: number;
  skillId?: string | null;
  evidenceSummary: string;
  coachingFix: string;
}

export interface CodeExampleExcerpt {
  source: string;
  title: string;
  language: SupportedCodeLang;
  verdict: string;
  snippet: string;
  observation: string;
}

export interface CppHabits {
  usesBitsStdcppRate: number;
  usesFastIoRate: number;
  usesLongLongRate: number;
  usesUsingNamespaceStdRate: number;
  usesCinCoutRate: number;
  usesScanfPrintfRate: number;
  usesEndlInLoopCount: number;
  usesGlobalArraysRate: number;
  recursionRate: number;
  stlUsageRate: number;
  uninitializedVarCount: number;
}

export interface PythonHabits {
  usesSysStdinRate: number;
  usesListCompRate: number;
  usesFunctionsRate: number;
  usesTypeHintsRate: number;
  usesInputInLoopCount: number;
}

export interface CodeStyleAnalysis {
  sampleCount: number;
  languages: { cpp: number; python: number };
  preferredLanguage: "cpp" | "python" | "mixed";
  namingStyle: NamingStyle;
  avgIdentifierLen: number;
  meaningfulNameRatio: number;
  structureStyle: StructureStyle;
  helperFunctionRate: number;
  avgLinesPerSolution: number;
  indentationConsistency: number; // 0..100
  commentRate: number; // 0..100
  cppHabits: CppHabits;
  pythonHabits: PythonHabits;
  debuggingHabit: DebuggingHabit;
  telemetry: SubmissionTelemetrySummary;
  verdictCounts: { ac: number; wa: number; tle: number; re: number; ce: number; mle: number };
  signatureHabits: string[];
  styleHeadline: string;
  detectedMisconceptions: DetectedMisconception[];
  codeExamples: CodeExampleExcerpt[];
}

const CPP_KEYWORDS = new Set([
  "int", "long", "double", "float", "char", "bool", "void", "string", "auto",
  "const", "static", "unsigned", "signed", "short", "return", "if", "else",
  "for", "while", "do", "switch", "case", "break", "continue", "default",
  "true", "false", "nullptr", "null", "struct", "class", "public", "private",
  "namespace", "using", "std", "include", "define", "bits", "stdc", "iostream",
  "vector", "map", "set", "unordered_map", "unordered_set", "pair", "tuple",
  "queue", "stack", "deque", "priority_queue", "sort", "reverse", "min", "max",
  "cin", "cout", "endl", "ios", "sync_with_stdio", "tie", "main", "push_back",
  "emplace_back", "size", "begin", "end", "first", "second", "printf", "scanf",
  "freopen", "stdin", "stdout", "cmath", "algorithm", "cstring", "memset",
  "pair", "ll", "pb", "fi", "se", "gcd", "lcm", "sqrt", "pow", "abs", "max_element",
  "min_element", "lower_bound", "upper_bound", "swap", "sizeof", "typedef",
  "new", "delete", "template", "typename", "inline", "constexpr",
]);

const PY_KEYWORDS = new Set([
  "def", "class", "return", "if", "elif", "else", "for", "while", "break",
  "continue", "pass", "import", "from", "as", "in", "not", "and", "or", "is",
  "True", "False", "None", "lambda", "with", "try", "except", "finally",
  "raise", "yield", "global", "nonlocal", "assert", "del", "print", "input",
  "int", "float", "str", "bool", "list", "dict", "set", "tuple", "len", "range",
  "sum", "min", "max", "abs", "sorted", "reversed", "enumerate", "zip", "map",
  "filter", "any", "all", "sys", "stdin", "readline", "split", "append", "pop",
  "extend", "insert", "sort", "reverse", "math", "collections", "deque",
  "Counter", "defaultdict", "bisect", "heapq", "itertools", "functools",
]);

const DEFAULT_TELEMETRY: SubmissionTelemetrySummary = {
  avgAttemptsToAc: 0,
  firstTryAcRate: 0,
  quickResubmitRate: 0,
  hintRevealRate: 0,
  avgActiveSeconds: 0,
  totalAttempts: 0,
  solvedProblems: 0,
};

function pct(count: number, total: number): number {
  if (total <= 0) return 0;
  return Math.round((count / total) * 100);
}

function normalizeLang(raw?: string | null, code?: string): SupportedCodeLang {
  const lower = (raw || "").toLowerCase();
  if (lower.includes("py")) return "python";
  if (lower.includes("cpp") || lower.includes("c++") || lower === "c") return "cpp";
  if (code && (/#include\b|\bint\s+main\s*\(/.test(code) || /;\s*$/m.test(code))) {
    return "cpp";
  }
  return "python";
}

export function inferVerdictFromNote(
  passed: boolean | null | undefined,
  note?: string | null,
  stderr?: string | null,
): "AC" | "WA" | "TLE" | "RE" | "CE" | "MLE" | "UNKNOWN" {
  if (passed === true) return "AC";
  const text = `${note || ""} ${stderr || ""}`.toLowerCase();
  if (
    text.includes("lỗi biên dịch") ||
    text.includes("compile error") ||
    text.includes("syntaxerror") ||
    text.includes("indentationerror") ||
    text.includes("error:") ||
    text.includes("compilation terminated")
  ) {
    return "CE";
  }
  if (text.includes("quá thời gian") || text.includes("time limit") || /\btle\b/.test(text)) {
    return "TLE";
  }
  if (text.includes("quá bộ nhớ") || text.includes("memory limit") || /\bmle\b/.test(text)) {
    return "MLE";
  }
  if (
    text.includes("lỗi khi chạy") ||
    text.includes("runtime error") ||
    text.includes("segmentation fault") ||
    text.includes("indexerror") ||
    text.includes("zerodivision") ||
    text.includes("sigsegv") ||
    text.includes("sigfpe") ||
    text.includes("core dumped")
  ) {
    return "RE";
  }
  if (passed === false || text.includes("sai kết quả") || text.includes("wrong answer") || /\bwa\b/.test(text)) {
    return "WA";
  }
  return "UNKNOWN";
}

function stripCommentsAndStrings(code: string, lang: SupportedCodeLang): string {
  if (lang === "cpp") {
    return code
      .replace(/\/\*[\s\S]*?\*\//g, " ")
      .replace(/\/\/[^\n]*/g, " ")
      .replace(/"(?:\\.|[^"\\])*"/g, '""')
      .replace(/'(?:\\.|[^'\\])*'/g, "''");
  }
  return code
    .replace(/"""[\s\S]*?"""/g, " ")
    .replace(/'''[\s\S]*?'''/g, " ")
    .replace(/#[^\n]*/g, " ")
    .replace(/"(?:\\.|[^"\\])*"/g, '""')
    .replace(/'(?:\\.|[^'\\])*'/g, "''");
}

function extractIdentifiers(cleanCode: string, lang: SupportedCodeLang): string[] {
  const kw = lang === "cpp" ? CPP_KEYWORDS : PY_KEYWORDS;
  const ids: string[] = [];
  if (lang === "cpp") {
    const declRe = /\b(?:int|long\s+long|long|double|float|char|bool|string|auto)\s+([^;{}()]+)/g;
    let m: RegExpExecArray | null;
    while ((m = declRe.exec(cleanCode)) !== null) {
      const part = m[1];
      for (const seg of part.split(",")) {
        const nameMatch = seg.trim().match(/^[&*\s]*([A-Za-z_][A-Za-z0-9_]*)/);
        if (nameMatch) {
          const name = nameMatch[1];
          if (!kw.has(name) && !kw.has(name.toLowerCase())) ids.push(name);
        }
      }
    }
    const fnRe = /\b[A-Za-z_][A-Za-z0-9_<>,\s*&]*\s+([A-Za-z_][A-Za-z0-9_]*)\s*\([^;]*\)\s*\{/g;
    while ((m = fnRe.exec(cleanCode)) !== null) {
      const name = m[1];
      if (!kw.has(name)) ids.push(name);
    }
  } else {
    const assignRe = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*(?::[^=]+)?=(?!=)/gm;
    let m: RegExpExecArray | null;
    while ((m = assignRe.exec(cleanCode)) !== null) {
      const name = m[1];
      if (!kw.has(name)) ids.push(name);
    }
    const forRe = /\bfor\s+([A-Za-z_][A-Za-z0-9_]*)\s+in\b/g;
    while ((m = forRe.exec(cleanCode)) !== null) {
      const name = m[1];
      if (!kw.has(name)) ids.push(name);
    }
  }
  return ids;
}

function detectIndentationConsistency(code: string): number {
  const lines = code.split(/\r?\n/);
  let indented = 0;
  let tabs = 0;
  let spaces2 = 0;
  let spaces4 = 0;
  let other = 0;
  for (const line of lines) {
    if (!line.trim()) continue;
    const match = line.match(/^([ \t]+)/);
    if (!match) continue;
    indented += 1;
    const ws = match[1];
    if (ws.includes("\t")) tabs += 1;
    else if (ws.length % 4 === 0) spaces4 += 1;
    else if (ws.length % 2 === 0) spaces2 += 1;
    else other += 1;
  }
  if (indented === 0) return 100;
  const dominant = Math.max(tabs, spaces4, spaces2);
  const ratio = (dominant - other * 0.5) / indented;
  return Math.max(0, Math.min(100, Math.round(ratio * 100)));
}

function hasComment(code: string, lang: SupportedCodeLang): boolean {
  if (lang === "cpp") return /\/\/|\/\*/.test(code);
  return /^\s*#|\s+#/m.test(code);
}

function countEndlInLoop(cleanCode: string): number {
  let count = 0;
  const loopRe = /\b(?:for|while)\s*\([^)]*\)\s*(\{[\s\S]{0,600}?\}|[^;\n]{0,180};)/g;
  let m: RegExpExecArray | null;
  while ((m = loopRe.exec(cleanCode)) !== null) {
    if (/\bendl\b/.test(m[1])) count += 1;
  }
  return count;
}

function countUninitializedAccumulators(cleanCode: string): number {
  // Check only inside function bodies (roughly after main/function brace) to ignore globals
  const mainIdx = cleanCode.search(/\bint\s+main\s*\(/);
  const body = mainIdx >= 0 ? cleanCode.slice(mainIdx) : cleanCode;
  const suspiciousRe =
    /\b(?:int|long\s+long|ll)\s+((?:sum|tong|ans|kq|res|result|cnt|dem|count|total|mx|mn|max_val|min_val|s)\b)(?!\s*=|\s*\[|\s*\(|\s*>>)/g;
  let hits = 0;
  let m: RegExpExecArray | null;
  while ((m = suspiciousRe.exec(body)) !== null) {
    const varName = m[1];
    // Make sure it isn't immediately read with cin >> varName
    const after = body.slice(m.index, m.index + 120);
    if (new RegExp(`cin\\s*>>[^;]*\\b${varName}\\b`).test(after)) continue;
    // Or assigned right after before being used on RHS
    const assignBeforeUse = new RegExp(`;\\s*${varName}\\s*=\\s*[^;=]+;`).test(after.slice(0, 80));
    if (assignBeforeUse) continue;
    hits += 1;
  }
  return hits;
}

function countCppHelperFunctions(cleanCode: string): number {
  const fnRe = /\b(?:int|long\s+long|ll|void|bool|double|string|auto|pair<[^>]+>|vector<[^>]+>)\s+([A-Za-z_][A-Za-z0-9_]*)\s*\([^;]*\)\s*\{/g;
  let count = 0;
  let m: RegExpExecArray | null;
  while ((m = fnRe.exec(cleanCode)) !== null) {
    if (m[1] !== "main") count += 1;
  }
  return count;
}

function hasCppRecursion(cleanCode: string): boolean {
  const fnRe = /\b(?:int|long\s+long|ll|void|bool|double|string)\s+([A-Za-z_][A-Za-z0-9_]*)\s*\([^;]*\)\s*\{/g;
  let m: RegExpExecArray | null;
  while ((m = fnRe.exec(cleanCode)) !== null) {
    const name = m[1];
    if (name === "main") continue;
    const body = cleanCode.slice(m.index + m[0].length, m.index + m[0].length + 600);
    if (new RegExp(`\\b${name}\\s*\\(`).test(body)) return true;
  }
  return false;
}

function countPythonInputInLoop(cleanCode: string): number {
  let hits = 0;
  const lines = cleanCode.split(/\r?\n/);
  let inLoopIndent = -1;
  for (const raw of lines) {
    if (!raw.trim()) continue;
    const indent = raw.match(/^([ \t]*)/)?.[1].length ?? 0;
    if (/^\s*(?:for|while)\b/.test(raw)) {
      inLoopIndent = indent;
      continue;
    }
    if (inLoopIndent >= 0 && indent <= inLoopIndent) {
      inLoopIndent = -1;
    }
    if (inLoopIndent >= 0 && /\binput\s*\(/.test(raw) && !/stdin\.readline/.test(cleanCode)) {
      hits += 1;
    }
  }
  return hits;
}

function detectIntOverflowRisk(cleanCode: string, verdict?: string): boolean {
  if (/\blong\s+long\b|\bll\b|\bint64_t\b/.test(cleanCode)) return false;
  const hasAccumulator = /\b(?:sum|tong|ans|res|total|prod|tich|kq|cnt|dem)\b\s*(?:\+=|\*=|=\s*[^;]*[+*])/.test(
    cleanCode,
  );
  const hasLoop = /\b(?:for|while)\s*\(/.test(cleanCode);
  return hasAccumulator && (hasLoop || verdict === "WA");
}

function detectOffByOneFixes(samples: CodeArtifactSample[]): number {
  const byTitle = new Map<string, CodeArtifactSample[]>();
  for (const s of samples) {
    const list = byTitle.get(s.title) || [];
    list.push(s);
    byTitle.set(s.title, list);
  }
  let fixes = 0;
  for (const list of byTitle.values()) {
    const hasWa = list.some((x) => x.verdict === "WA");
    const hasAc = list.some((x) => x.verdict === "AC");
    if (!hasWa || !hasAc) continue;
    const waCode = list.find((x) => x.verdict === "WA")?.code || "";
    const acCode = list.find((x) => x.verdict === "AC")?.code || "";
    const waLeq = (waCode.match(/<=/g) || []).length;
    const acLeq = (acCode.match(/<=/g) || []).length;
    const waLt = (waCode.match(/<(?!=|<)/g) || []).length;
    const acLt = (acCode.match(/<(?!=|<)/g) || []).length;
    const waMinus1 = (waCode.match(/-\s*1\b/g) || []).length;
    const acMinus1 = (acCode.match(/-\s*1\b/g) || []).length;
    const waPlus1 = (waCode.match(/\+\s*1\b/g) || []).length;
    const acPlus1 = (acCode.match(/\+\s*1\b/g) || []).length;
    if (waLeq !== acLeq || waLt !== acLt || waMinus1 !== acMinus1 || waPlus1 !== acPlus1) {
      fixes += 1;
    }
  }
  return fixes;
}

function trimSnippet(code: string, maxLines = 16): string {
  const lines = code.replace(/\r\n/g, "\n").split("\n");
  while (lines.length > 0 && !lines[0].trim()) lines.shift();
  while (lines.length > 0 && !lines[lines.length - 1].trim()) lines.pop();
  if (lines.length <= maxLines) return lines.join("\n").slice(0, 900);
  return [...lines.slice(0, maxLines - 1), "// ..."].join("\n").slice(0, 900);
}

export function analyzeCodeSamples(
  samples: CodeArtifactSample[],
  telemetryInput?: Partial<SubmissionTelemetrySummary>,
): CodeStyleAnalysis {
  const telemetry: SubmissionTelemetrySummary = { ...DEFAULT_TELEMETRY, ...telemetryInput };
  const valid = samples.filter((s) => typeof s.code === "string" && s.code.trim().length >= 8);

  const verdictCounts = { ac: 0, wa: 0, tle: 0, re: 0, ce: 0, mle: 0 };
  for (const s of samples) {
    const v = s.verdict && s.verdict !== "UNKNOWN" ? s.verdict : inferVerdictFromNote(s.passed, s.note, s.stderr);
    if (v === "AC") verdictCounts.ac += 1;
    else if (v === "WA") verdictCounts.wa += 1;
    else if (v === "TLE") verdictCounts.tle += 1;
    else if (v === "RE") verdictCounts.re += 1;
    else if (v === "CE") verdictCounts.ce += 1;
    else if (v === "MLE") verdictCounts.mle += 1;
  }

  if (valid.length === 0) {
    return {
      sampleCount: 0,
      languages: { cpp: 0, python: 0 },
      preferredLanguage: "cpp",
      namingStyle: "unknown",
      avgIdentifierLen: 0,
      meaningfulNameRatio: 0,
      structureStyle: "unknown",
      helperFunctionRate: 0,
      avgLinesPerSolution: 0,
      indentationConsistency: 0,
      commentRate: 0,
      cppHabits: {
        usesBitsStdcppRate: 0,
        usesFastIoRate: 0,
        usesLongLongRate: 0,
        usesUsingNamespaceStdRate: 0,
        usesCinCoutRate: 0,
        usesScanfPrintfRate: 0,
        usesEndlInLoopCount: 0,
        usesGlobalArraysRate: 0,
        recursionRate: 0,
        stlUsageRate: 0,
        uninitializedVarCount: 0,
      },
      pythonHabits: {
        usesSysStdinRate: 0,
        usesListCompRate: 0,
        usesFunctionsRate: 0,
        usesTypeHintsRate: 0,
        usesInputInLoopCount: 0,
      },
      debuggingHabit: "new_learner",
      telemetry,
      verdictCounts,
      signatureHabits: ["Chưa có mẫu code để phân tích phong cách — hãy hoàn thành bài tập đầu tiên."],
      styleHeadline: "Chưa đủ dữ liệu code",
      detectedMisconceptions: [],
      codeExamples: [],
    };
  }

  const languages = { cpp: 0, python: 0 };
  const allIds: string[] = [];
  let totalLines = 0;
  let totalIndentScore = 0;
  let commentCount = 0;
  let modularCount = 0;
  let monolithicLongCount = 0;

  let cppCount = 0;
  let cppBits = 0;
  let cppFastIo = 0;
  let cppLongLong = 0;
  let cppUsingNs = 0;
  let cppCinCout = 0;
  let cppScanf = 0;
  let cppEndlInLoopTotal = 0;
  let cppGlobalArr = 0;
  let cppRecursion = 0;
  let cppStl = 0;
  let cppUninitTotal = 0;
  let cppOverflowRiskCount = 0;
  let cppMissingFastIoLargeLoop = 0;

  let pyCount = 0;
  let pySysStdin = 0;
  let pyListComp = 0;
  let pyFuncs = 0;
  let pyTypeHints = 0;
  let pyInputInLoopTotal = 0;

  for (const rawSample of valid) {
    const lang = normalizeLang(rawSample.language, rawSample.code);
    languages[lang] += 1;
    const verdict =
      rawSample.verdict && rawSample.verdict !== "UNKNOWN"
        ? rawSample.verdict
        : inferVerdictFromNote(rawSample.passed, rawSample.note, rawSample.stderr);

    const clean = stripCommentsAndStrings(rawSample.code, lang);
    const lines = rawSample.code.replace(/\r\n/g, "\n").split("\n").filter((l) => l.trim().length > 0);
    totalLines += lines.length;
    totalIndentScore += detectIndentationConsistency(rawSample.code);
    if (hasComment(rawSample.code, lang)) commentCount += 1;

    const ids = extractIdentifiers(clean, lang);
    allIds.push(...ids);

    if (lang === "cpp") {
      cppCount += 1;
      if (/#include\s*<bits\/stdc\+\+\.h>/.test(rawSample.code)) cppBits += 1;
      const usesFast =
        /sync_with_stdio\s*\(\s*(?:false|0)\s*\)/.test(clean) || /cin\.tie\s*\(/.test(clean);
      if (usesFast) cppFastIo += 1;
      if (/\blong\s+long\b|\btypedef\s+long\s+long\s+ll\b|\busing\s+ll\b|\bint64_t\b/.test(clean)) {
        cppLongLong += 1;
      }
      if (/\busing\s+namespace\s+std\s*;/.test(clean)) cppUsingNs += 1;
      const usesCin = /\b(?:cin|cout)\b/.test(clean);
      if (usesCin) cppCinCout += 1;
      if (/\b(?:scanf|printf)\s*\(/.test(clean)) cppScanf += 1;

      const endlLoops = countEndlInLoop(clean);
      cppEndlInLoopTotal += endlLoops;

      if (usesCin && !usesFast && (verdict === "TLE" || endlLoops > 0 || /\b(?:for|while)\s*\(/.test(clean))) {
        if (verdict === "TLE" || endlLoops > 0) cppMissingFastIoLargeLoop += 1;
      }

      const beforeMain = clean.split(/\bint\s+main\s*\(/)[0] || "";
      if (/\b(?:int|long\s+long|ll|bool|char|double|string)\s+[A-Za-z_][A-Za-z0-9_]*\s*\[/.test(beforeMain)) {
        cppGlobalArr += 1;
      }
      const helpers = countCppHelperFunctions(clean);
      if (helpers > 0) modularCount += 1;
      else if (lines.length >= 42) monolithicLongCount += 1;

      if (hasCppRecursion(clean)) cppRecursion += 1;
      if (/\b(?:vector|map|unordered_map|set|unordered_set|pair|queue|stack|deque|priority_queue|sort|lower_bound|upper_bound)\b/.test(clean)) {
        cppStl += 1;
      }
      cppUninitTotal += countUninitializedAccumulators(clean);
      if (detectIntOverflowRisk(clean, verdict)) cppOverflowRiskCount += 1;
    } else {
      pyCount += 1;
      if (/sys\.stdin/.test(clean)) pySysStdin += 1;
      if (/\[[^\]]+\bfor\b[^\]]+\bin\b[^\]]+\]/.test(clean)) pyListComp += 1;
      const hasDef = /^\s*def\s+[A-Za-z_][A-Za-z0-9_]*\s*\(/m.test(clean);
      if (hasDef) {
        pyFuncs += 1;
        modularCount += 1;
      } else if (lines.length >= 40) {
        monolithicLongCount += 1;
      }
      if (/def\s+\w+\s*\([^)]*:[^)]*\)\s*(?:->|:)/.test(clean)) pyTypeHints += 1;
      pyInputInLoopTotal += countPythonInputInLoop(clean);
    }
  }

  const preferredLanguage: "cpp" | "python" | "mixed" =
    cppCount > 0 && pyCount > 0
      ? cppCount >= pyCount * 2
        ? "cpp"
        : pyCount >= cppCount * 2
          ? "python"
          : "mixed"
      : cppCount >= pyCount
        ? "cpp"
        : "python";

  // Naming style
  const uniqueIds = allIds;
  const avgIdentifierLen =
    uniqueIds.length > 0
      ? Number((uniqueIds.reduce((sum, id) => sum + id.length, 0) / uniqueIds.length).toFixed(1))
      : 0;
  const singleLetterCount = uniqueIds.filter((id) => id.length === 1).length;
  const snakeCount = uniqueIds.filter((id) => /_[a-zA-Z]/.test(id) && id.length >= 4).length;
  const camelCount = uniqueIds.filter((id) => /^[a-z][a-zA-Z0-9]*[A-Z]/.test(id) && !id.includes("_")).length;
  const meaningfulCount = uniqueIds.filter((id) => id.length >= 4).length;
  const meaningfulNameRatio = pct(meaningfulCount, uniqueIds.length);

  let namingStyle: NamingStyle = "unknown";
  if (uniqueIds.length >= 3) {
    if (singleLetterCount / uniqueIds.length >= 0.65) namingStyle = "single_letter";
    else if (snakeCount / uniqueIds.length >= 0.3) namingStyle = "descriptive_snake";
    else if (camelCount / uniqueIds.length >= 0.3) namingStyle = "camel_case";
    else if (avgIdentifierLen <= 3.1) namingStyle = "short_abbreviated";
    else namingStyle = "mixed";
  }

  const helperFunctionRate = pct(modularCount, valid.length);
  const avgLinesPerSolution = Math.round(totalLines / valid.length);
  const indentationConsistency = Math.round(totalIndentScore / valid.length);
  const commentRate = pct(commentCount, valid.length);

  let structureStyle: StructureStyle = "unknown";
  if (helperFunctionRate >= 50) structureStyle = "clean_modular";
  else if (helperFunctionRate >= 20) structureStyle = "helper_functions";
  else structureStyle = "monolithic_main";

  // Debugging habit
  let debuggingHabit: DebuggingHabit = "iterative_debugger";
  if (telemetry.totalAttempts < 2 && valid.length < 2) debuggingHabit = "new_learner";
  else if (telemetry.hintRevealRate >= 50) debuggingHabit = "hint_reliant";
  else if (telemetry.quickResubmitRate >= 45 && telemetry.avgAttemptsToAc >= 3) {
    debuggingHabit = "trial_and_error_submitter";
  } else if (telemetry.firstTryAcRate >= 70 && telemetry.avgAttemptsToAc <= 1.5) {
    debuggingHabit = telemetry.avgActiveSeconds > 0 && telemetry.avgActiveSeconds <= 180
      ? "speed_solver"
      : "careful_tester";
  } else if (telemetry.firstTryAcRate >= 50) {
    debuggingHabit = "careful_tester";
  }

  const cppHabits: CppHabits = {
    usesBitsStdcppRate: pct(cppBits, cppCount),
    usesFastIoRate: pct(cppFastIo, cppCount),
    usesLongLongRate: pct(cppLongLong, cppCount),
    usesUsingNamespaceStdRate: pct(cppUsingNs, cppCount),
    usesCinCoutRate: pct(cppCinCout, cppCount),
    usesScanfPrintfRate: pct(cppScanf, cppCount),
    usesEndlInLoopCount: cppEndlInLoopTotal,
    usesGlobalArraysRate: pct(cppGlobalArr, cppCount),
    recursionRate: pct(cppRecursion, cppCount),
    stlUsageRate: pct(cppStl, cppCount),
    uninitializedVarCount: cppUninitTotal,
  };

  const pythonHabits: PythonHabits = {
    usesSysStdinRate: pct(pySysStdin, pyCount),
    usesListCompRate: pct(pyListComp, pyCount),
    usesFunctionsRate: pct(pyFuncs, pyCount),
    usesTypeHintsRate: pct(pyTypeHints, pyCount),
    usesInputInLoopCount: pyInputInLoopTotal,
  };

  // Detect concrete misconceptions
  const detectedMisconceptions: DetectedMisconception[] = [];
  const offByOneFixes = detectOffByOneFixes(samples);

  if (cppCount >= 1 && cppOverflowRiskCount >= 1 && cppHabits.usesLongLongRate < 50) {
    detectedMisconceptions.push({
      code: "int_overflow_risk",
      label: "Nguy cơ tràn số int (thiếu long long)",
      category: "edge_case",
      severity: cppOverflowRiskCount >= 2 || verdictCounts.wa >= 2 ? 4 : 3,
      occurrences: cppOverflowRiskCount,
      skillId: "cpp.types",
      evidenceSummary: `${cppOverflowRiskCount} bài C++ cộng dồn/nhân trong vòng lặp chỉ dùng int (${cppHabits.usesLongLongRate}% bài dùng long long).`,
      coachingFix: "Kiểm tra ràng buộc đầu bài; với biến tổng, tích hoặc đáp án có thể vượt 2×10⁹ hãy dùng long long.",
    });
  }

  if (cppCount >= 1 && (cppMissingFastIoLargeLoop >= 1 || (verdictCounts.tle >= 1 && cppHabits.usesFastIoRate < 50))) {
    detectedMisconceptions.push({
      code: "missing_fast_io",
      label: "Thiếu Fast I/O trong C++",
      category: "complexity",
      severity: verdictCounts.tle >= 1 ? 4 : 2,
      occurrences: Math.max(cppMissingFastIoLargeLoop, verdictCounts.tle),
      skillId: "cpp.io",
      evidenceSummary: `${cppHabits.usesFastIoRate}% bài C++ dùng sync_with_stdio(false)/cin.tie(nullptr); ghi nhận ${verdictCounts.tle} lần TLE.`,
      coachingFix: "Thêm ios::sync_with_stdio(false); cin.tie(nullptr); ở đầu hàm main() và dùng '\\n' thay vì endl.",
    });
  }

  if (cppEndlInLoopTotal >= 1) {
    detectedMisconceptions.push({
      code: "endl_in_loop",
      label: "Dùng endl trong vòng lặp",
      category: "complexity",
      severity: cppEndlInLoopTotal >= 2 ? 3 : 2,
      occurrences: cppEndlInLoopTotal,
      skillId: "cpp.io",
      evidenceSummary: `Phát hiện ${cppEndlInLoopTotal} vòng lặp gọi endl (flush bộ đệm liên tục làm chậm chương trình).`,
      coachingFix: "Thay endl bằng '\\n' khi in nhiều dòng trong vòng lặp for/while.",
    });
  }

  if (cppUninitTotal >= 1) {
    detectedMisconceptions.push({
      code: "uninitialized_local_var",
      label: "Biến cục bộ chưa khởi tạo giá trị",
      category: "logic",
      severity: cppUninitTotal >= 2 ? 4 : 3,
      occurrences: cppUninitTotal,
      skillId: "cpp.vars",
      evidenceSummary: `Phát hiện ${cppUninitTotal} vị trí khai báo biến tổng/đếm cục bộ (sum/ans/cnt...) không gán = 0.`,
      coachingFix: "Luôn khởi tạo tường minh (long long sum = 0; int cnt = 0;) khi khai báo biến cục bộ trong hàm.",
    });
  }

  if (offByOneFixes >= 1 || (verdictCounts.wa >= 3 && verdictCounts.ac >= 1)) {
    const occ = Math.max(offByOneFixes, verdictCounts.wa >= 3 ? 1 : 0);
    detectedMisconceptions.push({
      code: "off_by_one_boundary",
      label: "Sai biên vòng lặp (off-by-one)",
      category: "edge_case",
      severity: offByOneFixes >= 2 || verdictCounts.wa >= 4 ? 4 : 3,
      occurrences: occ,
      skillId: preferredLanguage === "python" ? "py.loop_for" : "cpp.loop_for",
      evidenceSummary:
        offByOneFixes >= 1
          ? `${offByOneFixes} cặp bài WA→AC có sửa điều kiện biên (< / <= hoặc ±1).`
          : `Có ${verdictCounts.wa} lần WA trước khi đạt kết quả đúng — dễ sai ở biên N=0, N=1 hoặc chỉ số cuối.`,
      coachingFix: "Tự chạy tay test biên nhỏ nhất (n=1, phần tử đầu & cuối) trước khi bấm nộp bài.",
    });
  }

  if (verdictCounts.ce >= 2) {
    detectedMisconceptions.push({
      code: "compile_syntax_errors",
      label: "Lỗi cú pháp / biên dịch lặp lại",
      category: "syntax",
      severity: verdictCounts.ce >= 4 ? 4 : 3,
      occurrences: verdictCounts.ce,
      skillId: preferredLanguage === "python" ? "py.var_basic" : "cpp.vars",
      evidenceSummary: `Ghi nhận ${verdictCounts.ce} lần lỗi biên dịch/cú pháp (CE).`,
      coachingFix: "Đọc kỹ dòng báo lỗi đầu tiên của trình biên dịch và kiểm tra dấu ';', ngoặc '{}' và kiểu dữ liệu.",
    });
  }

  if (verdictCounts.re >= 1) {
    detectedMisconceptions.push({
      code: "runtime_bounds_error",
      label: "Lỗi khi chạy (tràn mảng / chia 0)",
      category: "edge_case",
      severity: verdictCounts.re >= 2 ? 4 : 3,
      occurrences: verdictCounts.re,
      skillId: preferredLanguage === "python" ? "py.list" : "cpp.array_1d",
      evidenceSummary: `Ghi nhận ${verdictCounts.re} lần lỗi runtime (RE).`,
      coachingFix: "Kiểm tra kích thước mảng tối đa, chỉ số âm/vượt N-1 và trường hợp chia cho 0 trước khi truy cập.",
    });
  }

  if (telemetry.quickResubmitRate >= 45 && telemetry.avgAttemptsToAc >= 3) {
    detectedMisconceptions.push({
      code: "rushed_submissions",
      label: "Nộp vội thử-sai (ít tự kiểm thử)",
      category: "style",
      severity: 3,
      occurrences: Math.round(telemetry.totalAttempts * (telemetry.quickResubmitRate / 100)),
      evidenceSummary: `${telemetry.quickResubmitRate}% lần nộp lại cách nhau dưới 45 giây (TB ${telemetry.avgAttemptsToAc.toFixed(1)} lần nộp/bài AC).`,
      coachingFix: "Dừng 1 phút tự nghĩ 2 test biên và dry-run trước mỗi lần bấm nộp lại.",
    });
  }

  if (
    monolithicLongCount >= 2 ||
    (avgLinesPerSolution >= 40 && structureStyle === "monolithic_main" && namingStyle === "single_letter") ||
    indentationConsistency < 65
  ) {
    detectedMisconceptions.push({
      code: "monolithic_unreadable_code",
      label: "Code dài dồn main / khó đọc",
      category: "style",
      severity: indentationConsistency < 55 ? 3 : 2,
      occurrences: Math.max(monolithicLongCount, 1),
      evidenceSummary: `TB ${avgLinesPerSolution} dòng/bài, ${helperFunctionRate}% tách hàm phụ, độ đều thụt lề ${indentationConsistency}%.`,
      coachingFix: "Tách logic thành hàm nhỏ có tên rõ nghĩa và thống nhất thụt lề 4 dấu cách.",
    });
  }

  if (
    pyCount >= 1 &&
    (pyInputInLoopTotal >= 2 || (pyInputInLoopTotal >= 1 && verdictCounts.tle >= 1)) &&
    pythonHabits.usesSysStdinRate < 50
  ) {
    detectedMisconceptions.push({
      code: "python_slow_input",
      label: "Đọc input() chậm trong vòng lặp Python",
      category: "complexity",
      severity: verdictCounts.tle >= 1 ? 3 : 2,
      occurrences: pyInputInLoopTotal,
      skillId: "py.io",
      evidenceSummary: `Phát hiện ${pyInputInLoopTotal} chỗ gọi input() lặp lại mà chưa dùng sys.stdin.readline.`,
      coachingFix: "Dùng `input = sys.stdin.readline` ở đầu file khi đọc nhiều dòng dữ liệu.",
    });
  }

  detectedMisconceptions.sort((a, b) => b.severity - a.severity || b.occurrences - a.occurrences);

  // Build readable signature habits
  const signatureHabits: string[] = [];
  if (cppCount > 0 && cppCount >= pyCount) {
    signatureHabits.push(
      `Ưa chuộng C++ (${cppCount}/${valid.length} mẫu code)${cppHabits.usesBitsStdcppRate >= 50 ? ", quen dùng bits/stdc++.h" : ""}.`,
    );
    if (cppHabits.usesFastIoRate >= 70) {
      signatureHabits.push("Thói quen tốt: luôn bật Fast I/O.");
    } else if (cppHabits.usesCinCoutRate >= 50) {
      signatureHabits.push(`Mới ${cppHabits.usesFastIoRate}% bài C++ có Fast I/O.`);
    }
    if (cppHabits.usesEndlInLoopCount > 0) {
      signatureHabits.push(`Hay dùng endl trong vòng lặp (${cppHabits.usesEndlInLoopCount} chỗ).`);
    }
    if (cppHabits.usesLongLongRate >= 60) {
      signatureHabits.push("Có ý thức chống tràn số với long long.");
    }
    if (cppHabits.stlUsageRate >= 50) {
      signatureHabits.push("Sử dụng STL khá chủ động (vector/map/sort...).");
    }
  } else {
    signatureHabits.push(
      `Ưa chuộng Python (${pyCount}/${valid.length} mẫu code)${pythonHabits.usesListCompRate >= 40 ? ", hay dùng list comprehension" : ""}.`,
    );
    if (pythonHabits.usesSysStdinRate >= 50) {
      signatureHabits.push("Thói quen tốt: tối ưu đọc dữ liệu bằng sys.stdin.");
    }
  }

  const namingLabel: Record<NamingStyle, string> = {
    single_letter: "đặt tên biến 1 ký tự (a, b, x, i)",
    short_abbreviated: `tên biến viết tắt ngắn (TB ${avgIdentifierLen} ký tự)`,
    descriptive_snake: "tên biến rõ nghĩa kiểu snake_case",
    camel_case: "tên biến rõ nghĩa kiểu camelCase",
    mixed: `phong cách đặt tên pha trộn (TB ${avgIdentifierLen} ký tự)`,
    unknown: "chưa đủ biến để kết luận cách đặt tên",
  };
  signatureHabits.push(`Đặt tên biến: ${namingLabel[namingStyle]}.`);

  const structureLabel: Record<StructureStyle, string> = {
    clean_modular: `Tư duy mô-đun tốt (${helperFunctionRate}% bài có tách hàm).`,
    helper_functions: `Có bắt đầu tách hàm phụ (${helperFunctionRate}% bài).`,
    monolithic_main: `Thường viết toàn bộ logic trong 1 khối chính (TB ${avgLinesPerSolution} dòng).`,
    unknown: "Chưa đủ dữ liệu cấu trúc code.",
  };
  signatureHabits.push(structureLabel[structureStyle]);

  const debugLabel: Record<DebuggingHabit, string> = {
    careful_tester: "Kiểm tra kỹ trước khi nộp (tỉ lệ AC lần đầu tốt).",
    speed_solver: "Tốc độ giải nhanh và chính xác cao.",
    iterative_debugger: "Sửa dần từng bước theo kết quả test.",
    trial_and_error_submitter: "Thường nộp liên tiếp nhanh để thử-sai.",
    hint_reliant: "Phụ thuộc nhiều vào gợi ý trước khi tự debug.",
    new_learner: "Đang làm quen với môi trường luyện code.",
  };
  signatureHabits.push(debugLabel[debuggingHabit]);

  const langTag =
    preferredLanguage === "cpp" ? "C++" : preferredLanguage === "python" ? "Python" : "C++/Python";
  const styleHeadline =
    namingStyle === "single_letter" && structureStyle === "monolithic_main"
      ? `${langTag} · Viết gọn trong main`
      : structureStyle === "clean_modular"
        ? `${langTag} · Cấu trúc mô-đun sạch`
        : debuggingHabit === "trial_and_error_submitter"
          ? `${langTag} · Cần giảm nộp thử-sai`
          : debuggingHabit === "speed_solver"
            ? `${langTag} · Giải nhanh, chính xác`
            : `${langTag} · ${namingStyle === "descriptive_snake" || namingStyle === "camel_case" ? "Tên biến rõ nghĩa" : "Đang rèn phong cách"}`;

  // Pick up to 3 representative excerpts (preferring interesting error + AC contrast)
  const codeExamples: CodeExampleExcerpt[] = [];
  const errored = valid.find((s) => s.verdict && s.verdict !== "AC" && s.verdict !== "UNKNOWN");
  const passedSample = valid.find((s) => s.verdict === "AC" && s.id !== errored?.id);
  const thirdSample = valid.find((s) => s.id !== errored?.id && s.id !== passedSample?.id);

  for (const s of [errored, passedSample, thirdSample]) {
    if (!s) continue;
    const obsParts: string[] = [];
    const clean = stripCommentsAndStrings(s.code, normalizeLang(s.language, s.code));
    if (s.language === "cpp" && countEndlInLoop(clean) > 0) obsParts.push("Có endl trong vòng lặp");
    if (s.language === "cpp" && !/sync_with_stdio/.test(clean) && /\bcin\b/.test(clean)) obsParts.push("Chưa có Fast I/O");
    if (s.language === "cpp" && countUninitializedAccumulators(clean) > 0) obsParts.push("Biến cục bộ chưa gán = 0");
    if (s.verdict === "AC" && countCppHelperFunctions(clean) > 0) obsParts.push("Tách hàm phụ gọn gàng");
    if (obsParts.length === 0) {
      obsParts.push(s.verdict === "AC" ? "Bài giải đạt AC gần đây" : `Trạng thái ${s.verdict || "đã nộp"} — cần rà soát thêm`);
    }
    codeExamples.push({
      source: s.source,
      title: s.title,
      language: normalizeLang(s.language, s.code),
      verdict: s.verdict || "N/A",
      snippet: trimSnippet(s.code),
      observation: obsParts.join(" · "),
    });
  }

  return {
    sampleCount: valid.length,
    languages,
    preferredLanguage,
    namingStyle,
    avgIdentifierLen,
    meaningfulNameRatio,
    structureStyle,
    helperFunctionRate,
    avgLinesPerSolution,
    indentationConsistency,
    commentRate,
    cppHabits,
    pythonHabits,
    debuggingHabit,
    telemetry,
    verdictCounts,
    signatureHabits: signatureHabits.slice(0, 6),
    styleHeadline,
    detectedMisconceptions,
    codeExamples,
  };
}

export async function analyzeStudentCodeStyle(studentId: string): Promise<CodeStyleAnalysis> {
  const [
    problemSubs,
    examAnswers,
    duelSubs,
    challenges,
    projects,
    snippets,
    debugAnswers,
    hintRevealCount,
  ] = await Promise.all([
    prisma.problemSubmission.findMany({
      where: { studentId, code: { not: null } },
      include: { problem: { select: { title: true, skillId: true, difficulty: true } } },
      orderBy: { createdAt: "desc" },
      take: 25,
    }),
    prisma.examAnswer.findMany({
      where: { attempt: { studentId }, codeAnswer: { not: null } },
      include: { question: { select: { stem: true, skillIdsJson: true } } },
      orderBy: { updatedAt: "desc" },
      take: 10,
    }),
    prisma.codeDuelSubmission.findMany({
      where: { userId: studentId },
      include: { round: { select: { skillId: true, topic: true } } },
      orderBy: { submittedAt: "desc" },
      take: 10,
    }),
    prisma.challengeAttempt.findMany({
      where: { userId: studentId },
      orderBy: { lastRunAt: "desc" },
      take: 10,
    }),
    prisma.projectProgress.findMany({
      where: { userId: studentId },
      orderBy: { updatedAt: "desc" },
      take: 8,
    }),
    prisma.codeLabSnippet.findMany({
      where: { userId: studentId },
      orderBy: { updatedAt: "desc" },
      take: 6,
    }),
    prisma.debugArenaAnswer.findMany({
      where: { userId: studentId, submittedCode: { not: null } },
      include: { question: { select: { title: true, language: true } } },
      orderBy: { answeredAt: "desc" },
      take: 6,
    }),
    prisma.hintReveal.count({ where: { userId: studentId } }),
  ]);

  const samples: CodeArtifactSample[] = [];

  for (const sub of problemSubs) {
    if (!sub.code?.trim()) continue;
    samples.push({
      id: sub.id,
      source: "problem",
      title: sub.problem.title,
      language: normalizeLang(sub.language, sub.code),
      code: sub.code,
      verdict: inferVerdictFromNote(sub.passed, sub.note),
      passed: sub.passed,
      skillId: sub.problem.skillId,
      difficulty: sub.problem.difficulty,
      note: sub.note,
      activeTimeSeconds: sub.activeTimeSeconds,
      typingSpeed: sub.typingSpeed,
      createdAt: sub.createdAt,
    });
  }

  for (const ans of examAnswers) {
    if (!ans.codeAnswer?.trim()) continue;
    let verdict: CodeArtifactSample["verdict"] = "UNKNOWN";
    let stderr: string | null = null;
    if (ans.autoDetailJson) {
      try {
        const detail = JSON.parse(ans.autoDetailJson) as {
          passed?: boolean;
          results?: Array<{ status?: string; stderr?: string }>;
        };
        if (detail.passed) verdict = "AC";
        else if (detail.results?.some((r) => (r.status || "").toUpperCase().includes("CE") || r.stderr)) {
          stderr = detail.results.find((r) => r.stderr)?.stderr || null;
          verdict = inferVerdictFromNote(false, detail.results[0]?.status, stderr);
        } else {
          verdict = ans.autoScore && ans.maxScore && ans.autoScore >= ans.maxScore ? "AC" : "WA";
        }
      } catch {
        /* ignore malformed detail json */
      }
    }
    let skillId: string | null = null;
    try {
      const ids = JSON.parse(ans.question.skillIdsJson || "[]") as string[];
      skillId = Array.isArray(ids) && ids[0] ? ids[0] : null;
    } catch {
      /* ignore */
    }
    samples.push({
      id: ans.id,
      source: "exam",
      title: (ans.question.stem || "Câu hỏi thi code").slice(0, 60),
      language: normalizeLang(ans.codeLanguage, ans.codeAnswer),
      code: ans.codeAnswer,
      verdict,
      stderr,
      skillId,
      createdAt: ans.updatedAt,
    });
  }

  for (const ds of duelSubs) {
    if (!ds.code?.trim()) continue;
    const upper = (ds.verdict || "").toUpperCase();
    const verdict: CodeArtifactSample["verdict"] =
      upper === "AC" || upper === "WA" || upper === "TLE" || upper === "RE" || upper === "CE" || upper === "MLE"
        ? upper
        : "UNKNOWN";
    samples.push({
      id: ds.id,
      source: "code_duel",
      title: ds.round.topic || "Code Duel",
      language: normalizeLang(ds.language, ds.code),
      code: ds.code,
      verdict,
      skillId: ds.round.skillId,
      createdAt: ds.submittedAt,
    });
  }

  for (const ch of challenges) {
    const code = ch.latestCode || ch.firstPassCode || "";
    if (!code.trim()) continue;
    samples.push({
      id: ch.id,
      source: "challenge",
      title: ch.challengeKey,
      language: normalizeLang(ch.language, code),
      code,
      verdict: ch.passed === true ? "AC" : ch.passed === false ? "WA" : "UNKNOWN",
      passed: ch.passed,
      attempts: ch.runCount,
      createdAt: ch.lastRunAt,
    });
  }

  for (const pr of projects) {
    const code = pr.bestCode || pr.code || "";
    if (!code.trim()) continue;
    samples.push({
      id: pr.id,
      source: "project",
      title: `Xưởng dự án · ${pr.stageId}`,
      language: normalizeLang(pr.bestLanguage || pr.language, code),
      code,
      verdict: pr.passed ? "AC" : "WA",
      passed: pr.passed,
      attempts: pr.attempts,
      createdAt: pr.updatedAt,
    });
  }

  for (const sn of snippets) {
    if (!sn.code?.trim()) continue;
    samples.push({
      id: sn.id,
      source: "codelab",
      title: sn.title || "Code Lab",
      language: normalizeLang(sn.language, sn.code),
      code: sn.code,
      verdict: "UNKNOWN",
      createdAt: sn.updatedAt,
    });
  }

  for (const da of debugAnswers) {
    if (!da.submittedCode?.trim()) continue;
    samples.push({
      id: da.id,
      source: "debug_arena",
      title: da.question.title,
      language: normalizeLang(da.question.language, da.submittedCode),
      code: da.submittedCode,
      verdict: da.fixed ? "AC" : "WA",
      passed: da.fixed,
      createdAt: da.answeredAt ?? undefined,
    });
  }

  // Compute submission telemetry across problem submissions
  const byProblem = new Map<string, typeof problemSubs>();
  let quickResubmits = 0;
  let consecutivePairs = 0;
  const activeSecs: number[] = [];
  for (const sub of problemSubs) {
    const list = byProblem.get(sub.problemId) || [];
    list.push(sub);
    byProblem.set(sub.problemId, list);
    if (sub.activeTimeSeconds && sub.activeTimeSeconds > 0 && sub.activeTimeSeconds < 7200) {
      activeSecs.push(sub.activeTimeSeconds);
    }
  }

  let solvedCount = 0;
  let firstTryAcCount = 0;
  let attemptsOnSolved = 0;
  for (const list of byProblem.values()) {
    const sorted = [...list].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
    for (let i = 1; i < sorted.length; i += 1) {
      consecutivePairs += 1;
      const diffMs = sorted[i].createdAt.getTime() - sorted[i - 1].createdAt.getTime();
      if (diffMs >= 0 && diffMs < 45_000) quickResubmits += 1;
    }
    const firstAcIdx = sorted.findIndex((s) => s.passed);
    if (firstAcIdx >= 0) {
      solvedCount += 1;
      attemptsOnSolved += firstAcIdx + 1;
      if (firstAcIdx === 0) firstTryAcCount += 1;
    }
  }

  const telemetry: SubmissionTelemetrySummary = {
    avgAttemptsToAc: solvedCount > 0 ? Number((attemptsOnSolved / solvedCount).toFixed(2)) : 0,
    firstTryAcRate: pct(firstTryAcCount, solvedCount),
    quickResubmitRate: pct(quickResubmits, consecutivePairs),
    hintRevealRate: pct(hintRevealCount, Math.max(byProblem.size, 1)),
    avgActiveSeconds:
      activeSecs.length > 0 ? Math.round(activeSecs.reduce((a, b) => a + b, 0) / activeSecs.length) : 0,
    totalAttempts: problemSubs.length,
    solvedProblems: solvedCount,
  };

  return analyzeCodeSamples(samples.slice(0, 40), telemetry);
}
