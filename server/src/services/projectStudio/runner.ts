/**
 * Authoritative Project Studio runner.
 *
 * Reuses CodeClass's existing sandboxed `judgePythonCode` and `judgeCppCode`
 * (so C++ compiles ONCE per submission across visible + hidden cases, and all
 * OS isolation / memory / time / blocked-import checks stay in one place).
 */

import { judgeCppCode, validateCppCode } from "../../utils/cppRunner";
import { judgePythonCode } from "../../utils/pythonRunner";
import { getRuleSet } from "./catalog";
import {
  adjustPythonStderr,
  CPP_GRID_PREAMBLE,
  parseStdoutCommands,
  PYTHON_GRID_PREAMBLE,
  serializeGridInput,
} from "./preambles";
import { cloneWorldState, createEmptyTraceStats } from "./rules/gridHarvest";
import type {
  EvaluationCheck,
  ProjectDef,
  ReplayEvent,
  StageCaseDef,
  StageDef,
  StudioLanguage,
  WorldState,
} from "./types";

export interface CaseRunSummary {
  id: string;
  label: string;
  hidden: boolean;
  passed: boolean;
  status: string;
  stars: 0 | 1 | 2 | 3;
  score: number;
  steps: number;
  durationMs: number;
  summary: string;
  checks: EvaluationCheck[];
}

export interface StudioRunResponse {
  ok: boolean;
  mode: "run" | "submit";
  language: StudioLanguage;
  passed: boolean;
  stars: 0 | 1 | 2 | 3;
  score: number;
  steps: number;
  durationMs: number;
  status: string;
  error: string | null;
  console: string[];
  truncated: boolean;
  initialState: WorldState;
  events: ReplayEvent[];
  cases: CaseRunSummary[];
  visibleFinalState?: WorldState;
  visibleStats?: {
    counters: Record<string, number>;
    harvestedMutations: Array<{ variant: number; mutation: string; value: number }>;
    clusterCombos: number;
    harvestedTypes: number[];
    milledBatches: Array<{ speciesId: number; inputQty: number; coinsEarned: number }>;
    fertilizerUsed: number;
  };
}

const MAX_REPLAY_EVENTS = 1600;
const MAX_CODE_CHARS = 32_000;

export function buildInitialPreview(project: ProjectDef<any>, stage: StageDef<any>): WorldState {
  const rules = getRuleSet(project.ruleSetId);
  if (!rules) throw new Error(`Unknown ruleSetId: ${project.ruleSetId}`);
  const visible = stage.cases.find((c) => !c.hidden) ?? stage.cases[0];
  return rules.createInitialState(visible, stage);
}

export function sanitizeCodeError(language: StudioLanguage, raw: string | undefined, extraPyOffset = 0): string {
  if (!raw) return "Lỗi thực thi chương trình.";
  const cleaned = language === "python" ? adjustPythonStderr(raw, extraPyOffset) : raw;
  return cleaned.trim().slice(0, 4000);
}

export async function runProjectStage(params: {
  project: ProjectDef<any>;
  stage: StageDef<any>;
  language: StudioLanguage;
  code: string;
  mode: "run" | "submit";
  extraPreamble?: string;
}): Promise<StudioRunResponse> {
  const { project, stage, language, mode } = params;
  const extraPreamble = String(params.extraPreamble ?? "");
  const extraPyLines = language === "python" && extraPreamble ? extraPreamble.split("\n").length - 1 : 0;
  const code = String(params.code ?? "");
  const rules = getRuleSet(project.ruleSetId);
  if (!rules) {
    throw new Error(`Unknown ruleSetId: ${project.ruleSetId}`);
  }

  const visibleCase = stage.cases.find((c) => !c.hidden) ?? stage.cases[0];
  const visibleInitial = rules.createInitialState(visibleCase, stage);

  if (code.length === 0 || code.trim().length === 0) {
    return {
      ok: true,
      mode,
      language,
      passed: false,
      stars: 0,
      score: 0,
      steps: 0,
      durationMs: 0,
      status: "empty",
      error: "Hãy viết ít nhất một dòng lệnh trước khi chạy.",
      console: [],
      truncated: false,
      initialState: visibleInitial,
      events: [],
      cases: [],
    };
  }

  if (code.length > MAX_CODE_CHARS) {
    return {
      ok: true,
      mode,
      language,
      passed: false,
      stars: 0,
      score: 0,
      steps: 0,
      durationMs: 0,
      status: "blocked",
      error: `Mã nguồn vượt quá giới hạn ${MAX_CODE_CHARS} ký tự.`,
      console: [],
      truncated: false,
      initialState: visibleInitial,
      events: [],
      cases: [],
    };
  }

  if (language === "cpp") {
    const blocked = validateCppCode(code) || (extraPreamble ? validateCppCode(extraPreamble) : null);
    if (blocked) {
      return {
        ok: true,
        mode,
        language,
        passed: false,
        stars: 0,
        score: 0,
        steps: 0,
        durationMs: 0,
        status: "blocked",
        error: blocked,
        console: [],
        truncated: false,
        initialState: visibleInitial,
        events: [],
        cases: [],
      };
    }
  }

  const targetCases: StageCaseDef<any>[] = mode === "submit" ? stage.cases : [visibleCase];
  const initials = targetCases.map((c) => rules.createInitialState(c, stage));
  // Pass `hidden: false` internally so judge*Code returns stdout/stderr; we sanitize before returning HTTP JSON.
  const judgeInputs = initials.map((st) => ({
    input: serializeGridInput(st),
    output: "",
    hidden: false,
  }));

  const fullCode =
    language === "python"
      ? `${PYTHON_GRID_PREAMBLE}${extraPreamble}${code}\n`
      : `${CPP_GRID_PREAMBLE}${extraPreamble}${code}\n`;

  if (fullCode.length > 64_000) {
    return {
      ok: true,
      mode,
      language,
      passed: false,
      stars: 0,
      score: 0,
      steps: 0,
      durationMs: 0,
      status: "blocked",
      error: "Tổng dung lượng mã nguồn và module máy vượt giới hạn 64 KB.",
      console: [],
      truncated: false,
      initialState: visibleInitial,
      events: [],
      cases: [],
    };
  }

  const judgeRes =
    language === "python"
      ? await judgePythonCode(fullCode, judgeInputs, undefined, {
          timeLimitMs: 2500,
          memoryLimitMb: 256,
          maxConsecutiveHeavyFails: targetCases.length + 2,
        })
      : await judgeCppCode(fullCode, judgeInputs, undefined, {
          timeLimitMs: 2000,
          memoryLimitMb: 256,
          maxConsecutiveHeavyFails: targetCases.length + 2,
        });

  const caseSummaries: CaseRunSummary[] = [];
  let visibleEvents: ReplayEvent[] = [];
  let visibleConsole: string[] = [];
  let visibleTruncated = false;
  let visibleScore = 0;
  let visibleSteps = 0;
  let visibleStars: 0 | 1 | 2 | 3 = 0;
  let visibleFinalState: WorldState | undefined;
  let visibleStats: StudioRunResponse["visibleStats"];
  let firstError: string | null = null;
  let overallStatus = "success";
  let totalDurationMs = 0;

  for (let i = 0; i < targetCases.length; i++) {
    const cDef = targetCases[i];
    const initState = initials[i];
    const jr = judgeRes.results[i];
    const dur = jr?.durationMs ?? 0;
    totalDurationMs += dur;

    if (!jr || jr.status !== "success") {
      const st = jr?.status ?? "runtime_error";
      const errMsg =
        st === "compile_error"
          ? sanitizeCodeError(language, jr?.stderr, extraPyLines)
          : st === "time_limit"
            ? "Quá thời gian cho phép (kiểm tra vòng lặp vô hạn)."
            : st === "memory_limit"
              ? "Vượt quá giới hạn bộ nhớ (256 MB)."
              : st === "blocked"
                ? jr?.stderr || "Lệnh bị chặn bởi sandbox lớp học."
                : sanitizeCodeError(language, jr?.stderr || "Lỗi khi chạy chương trình.", extraPyLines);

      if (!firstError) {
        firstError =
          cDef.hidden && st !== "compile_error"
            ? "Lỗi thực thi trên bộ test ẩn (kiểm tra biên mảng, kiểu dữ liệu hoặc chia cho 0)."
            : errMsg;
        overallStatus = st;
      }
      caseSummaries.push({
        id: cDef.id,
        label: cDef.label,
        hidden: cDef.hidden,
        passed: false,
        status: st,
        stars: 0,
        score: 0,
        steps: 0,
        durationMs: dur,
        summary: st === "compile_error" ? "Lỗi biên dịch" : st === "time_limit" ? "Quá thời gian" : "Lỗi thực thi",
        checks: [],
      });
      continue;
    }

    const parsed = parseStdoutCommands(jr.stdout ?? "", stage.maxCommands);
    const simState = cloneWorldState(initState);
    const stats = createEmptyTraceStats();
    stats.commandCount = parsed.commands.length;
    stats.truncated = parsed.truncated;

    let seq = 0;
    const nextSeq = () => ++seq;
    const events: ReplayEvent[] = [];

    for (const cmd of parsed.commands) {
      const emitted = rules.applyCommand(simState, cmd, cDef, stage, stats, nextSeq);
      for (const ev of emitted) {
        if (events.length < MAX_REPLAY_EVENTS) events.push(ev);
      }
    }

    const evaluation = rules.evaluate(initState, simState, cDef, stage, stats);

    caseSummaries.push({
      id: cDef.id,
      label: cDef.label,
      hidden: cDef.hidden,
      passed: evaluation.passed,
      status: "success",
      stars: evaluation.stars,
      score: evaluation.score,
      steps: simState.steps,
      durationMs: dur,
      summary: evaluation.summary,
      // On hidden cases, keep labels & ok status without leaking concrete map answers
      checks: evaluation.checks,
    });

    if (!cDef.hidden || i === 0) {
      visibleEvents = events;
      visibleConsole = parsed.consoleLines;
      visibleTruncated = parsed.truncated;
      visibleScore = evaluation.score;
      visibleSteps = simState.steps;
      visibleStars = evaluation.stars;
      visibleFinalState = cloneWorldState(simState);
      visibleStats = {
        counters: { ...simState.counters },
        harvestedMutations: [...stats.harvestedMutations],
        clusterCombos: stats.clusterCombos,
        harvestedTypes: [...stats.harvestedTypes],
        milledBatches: [...stats.milledBatches],
        fertilizerUsed: stats.fertilizerUsed,
      };
    }
  }

  const allPassed = caseSummaries.length === targetCases.length && caseSummaries.every((c) => c.passed);
  const minStars = allPassed
    ? (Math.min(...caseSummaries.map((c) => c.stars)) as 0 | 1 | 2 | 3)
    : 0;
  // On ranked stages (1 visible optimization map), show visible score directly; on multi-case stages, stars = min across all cases
  const finalStars: 0 | 1 | 2 | 3 = stage.ranked && allPassed ? visibleStars : minStars;

  return {
    ok: true,
    mode,
    language,
    passed: allPassed,
    stars: finalStars,
    score: visibleScore,
    steps: visibleSteps,
    durationMs: totalDurationMs,
    status: firstError ? overallStatus : allPassed ? "passed" : "failed",
    error: firstError,
    console: visibleConsole,
    truncated: visibleTruncated,
    initialState: visibleInitial,
    events: visibleEvents,
    cases: caseSummaries,
    visibleFinalState,
    visibleStats,
  };
}
