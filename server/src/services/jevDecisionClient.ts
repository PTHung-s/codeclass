/**
 * OpenRouter Decisions API client for TypeSafe Jev 1.16 (`typesafe/jev-1.16`).
 *
 * Calls POST https://openrouter.ai/api/v1/decisions (System One decision endpoint,
 * NOT /api/v1/chat/completions) with typed `noul`, `choice`, and `score` questions
 * and returns calibrated probabilities / choices / rubric scores.
 *
 * Features:
 * - Reuses `loadDecisionAiConfig()` (decision.ai.apiKey > mascot.ai.apiKey > OPENROUTER_API_KEY)
 * - In-memory TTL LRU cache (500 entries, 15 min TTL)
 * - Independent circuit breaker (3 consecutive transport/auth/5xx failures -> 3 min cooldown)
 * - Fail-closed typed answer accessors (refusal / missing / wrong type => null)
 * - Non-blocking AILog telemetry (never crashes runtime or tests)
 */
import crypto from "crypto";
import prisma from "../utils/prisma";
import { loadDecisionAiConfig } from "./systemSettings";

export interface JevNoulQuestion {
  type: "noul";
  instructions: string;
  criteria?: {
    true: string;
    false: string;
  };
}

export interface JevChoiceQuestion {
  type: "choice";
  instructions: string;
  criteria: Record<string, string>;
}

export interface JevScoreQuestion {
  type: "score";
  instructions: string;
  criteria: string[];
}

export type JevQuestion = JevNoulQuestion | JevChoiceQuestion | JevScoreQuestion;

export interface JevNoulAnswer {
  type: "noul";
  noul: number;
  confidence?: number;
}

export interface JevChoiceAnswer {
  type: "choice";
  choice: string;
  probabilities?: Record<string, number>;
  confidence?: number;
}

export interface JevScoreAnswer {
  type: "score";
  score: number;
  probabilities?: Record<string, number>;
  legend?: Record<string, string>;
  confidence?: number;
}

export interface JevRefusalAnswer {
  type: "refusal";
}

export type JevAnswer = JevNoulAnswer | JevChoiceAnswer | JevScoreAnswer | JevRefusalAnswer;

export interface JevDecisionsUsage {
  input_tokens: number;
  output_tokens: number;
  cost?: number;
}

export interface JevDecisionsResult {
  id: string;
  model: string;
  provider: string;
  answers: Record<string, JevAnswer>;
  usage: JevDecisionsUsage;
  latencyMs: number;
  fromCache: boolean;
}

export interface AskJevOptions {
  mode: string;
  userId?: string;
  state: string | Record<string, unknown> | Array<unknown>;
  questions: Record<string, JevQuestion>;
  timeoutMs?: number;
  skipCache?: boolean;
  modelOverride?: string;
}

const KEY_RE = /^[A-Za-z0-9_-]{1,64}$/;
const CACHE_MAX_ENTRIES = 500;
const CACHE_TTL_MS = 15 * 60_000;
const CB_FAILURE_THRESHOLD = 3;
const CB_COOLDOWN_MS = 3 * 60_000;

interface CacheEntry {
  value: JevDecisionsResult;
  expiresAt: number;
}

const responseCache = new Map<string, CacheEntry>();

let consecutiveFailures = 0;
let circuitOpenUntil = 0;

type FetchLike = (
  input: string | URL | Request,
  init?: RequestInit,
) => Promise<Response>;

let fetchImpl: FetchLike | null = null;
let configLoaderOverride: (() => Promise<{
  enabled: boolean;
  apiKey: string;
  baseUrl: string;
  model: string;
}>) | null = null;
let disableAiLogging = false;

export function setJevFetchForTests(fn: FetchLike | null) {
  fetchImpl = fn;
}

export function setJevConfigLoaderForTests(
  fn:
    | (() => Promise<{
        enabled: boolean;
        apiKey: string;
        baseUrl: string;
        model: string;
      }>)
    | null,
) {
  configLoaderOverride = fn;
}

export function setJevDisableLoggingForTests(disabled: boolean) {
  disableAiLogging = disabled;
}

export function resetJevCircuitBreakerForTests() {
  consecutiveFailures = 0;
  circuitOpenUntil = 0;
}

export function clearJevCacheForTests() {
  responseCache.clear();
}

function isCircuitOpen(): boolean {
  if (circuitOpenUntil === 0) return false;
  if (Date.now() >= circuitOpenUntil) {
    circuitOpenUntil = 0;
    consecutiveFailures = 0;
    return false;
  }
  return true;
}

function recordSuccess() {
  consecutiveFailures = 0;
  circuitOpenUntil = 0;
}

function recordFailure() {
  consecutiveFailures += 1;
  if (consecutiveFailures >= CB_FAILURE_THRESHOLD) {
    circuitOpenUntil = Date.now() + CB_COOLDOWN_MS;
    console.warn(
      `[jev-decision] circuit breaker OPEN for ${CB_COOLDOWN_MS / 1000}s after ${consecutiveFailures} failures`,
    );
  }
}

async function getConfig() {
  if (configLoaderOverride) return configLoaderOverride();
  return loadDecisionAiConfig();
}

export async function isDecisionAiAvailable(): Promise<boolean> {
  if (isCircuitOpen()) return false;
  const cfg = await getConfig();
  return Boolean(cfg.enabled && cfg.apiKey);
}

function validateQuestions(questions: Record<string, JevQuestion>): boolean {
  const entries = Object.entries(questions || {});
  if (entries.length === 0) return false;
  for (const [key, q] of entries) {
    if (!KEY_RE.test(key) || !q || typeof q.instructions !== "string" || !q.instructions.trim()) {
      return false;
    }
    if (q.type === "choice") {
      const cKeys = Object.keys(q.criteria || {});
      if (cKeys.length < 2) return false;
      for (const ck of cKeys) {
        if (!KEY_RE.test(ck)) return false;
      }
    } else if (q.type === "score") {
      if (!Array.isArray(q.criteria) || q.criteria.length < 2) return false;
    } else if (q.type !== "noul") {
      return false;
    }
  }
  return true;
}

function buildCacheKey(model: string, state: AskJevOptions["state"], questions: Record<string, JevQuestion>): string {
  const payload = JSON.stringify({ model, state, questions });
  return crypto.createHash("sha256").update(payload).digest("hex");
}

function getCached(key: string): JevDecisionsResult | null {
  const entry = responseCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    responseCache.delete(key);
    return null;
  }
  // LRU bump
  responseCache.delete(key);
  responseCache.set(key, entry);
  return { ...entry.value, fromCache: true };
}

function setCached(key: string, value: JevDecisionsResult) {
  if (responseCache.size >= CACHE_MAX_ENTRIES) {
    const oldestKey = responseCache.keys().next().value;
    if (oldestKey) responseCache.delete(oldestKey);
  }
  responseCache.set(key, {
    value: { ...value, fromCache: false },
    expiresAt: Date.now() + CACHE_TTL_MS,
  });
}

function logAiCall(params: {
  userId?: string;
  mode: string;
  model: string;
  tokensIn: number;
  tokensOut: number;
  latencyMs: number;
  cost?: number;
  status: "success" | "error";
  error?: string;
}) {
  if (disableAiLogging || !params.userId) return;
  try {
    const costStr = typeof params.cost === "number" ? ` cost=$${params.cost.toFixed(6)}` : "";
    const prompt = `[openrouter-decisions] model=${params.model} tokensIn=${params.tokensIn} tokensOut=${params.tokensOut} latencyMs=${params.latencyMs}${costStr}`;
    void prisma.aILog
      .create({
        data: {
          userId: params.userId,
          mode: params.mode,
          status: params.status,
          prompt: prompt.slice(0, 1200),
          result: (params.error ? params.error : `ok (${params.latencyMs}ms)`).slice(0, 2000),
        },
      })
      .catch(() => {});
  } catch {
    // Ignore DB logging errors
  }
}

function shouldTripCircuit(status: number): boolean {
  return status === 401 || status === 402 || status === 429 || status >= 500;
}

export async function askJevDecisions(options: AskJevOptions): Promise<JevDecisionsResult | null> {
  if (!validateQuestions(options.questions)) {
    return null;
  }
  if (isCircuitOpen()) return null;

  const cfg = await getConfig();
  if (!cfg.enabled || !cfg.apiKey) return null;

  const model = options.modelOverride?.trim() || cfg.model;
  const cacheKey = buildCacheKey(model, options.state, options.questions);

  if (!options.skipCache) {
    const hit = getCached(cacheKey);
    if (hit) return hit;
  }

  const startedAt = Date.now();
  const activeFetch = fetchImpl || globalThis.fetch;
  if (typeof activeFetch !== "function") return null;

  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), options.timeoutMs ?? 8000);
    let res: Response;
    try {
      res = await activeFetch(cfg.baseUrl, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${cfg.apiKey}`,
          "Content-Type": "application/json",
          "HTTP-Referer": "https://codeclass.vnotemate.com",
          "X-Title": "CodeClass Decision Engine",
        },
        body: JSON.stringify({
          model,
          state: options.state,
          questions: options.questions,
        }),
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timeoutId);
    }

    const latencyMs = Date.now() - startedAt;

    if (!res.ok) {
      if (shouldTripCircuit(res.status)) {
        recordFailure();
      }
      const errText = await res.text().catch(() => "");
      console.warn(`[jev-decision] HTTP ${res.status} (${options.mode}): ${errText.slice(0, 180)}`);
      logAiCall({
        userId: options.userId,
        mode: options.mode,
        model,
        tokensIn: 0,
        tokensOut: 0,
        latencyMs,
        status: "error",
        error: `HTTP ${res.status}: ${errText.slice(0, 200)}`,
      });
      return null;
    }

    const json = (await res.json()) as Partial<JevDecisionsResult> | null;
    if (!json || typeof json !== "object" || !json.answers || typeof json.answers !== "object") {
      recordFailure();
      logAiCall({
        userId: options.userId,
        mode: options.mode,
        model,
        tokensIn: 0,
        tokensOut: 0,
        latencyMs,
        status: "error",
        error: "Invalid decisions response shape",
      });
      return null;
    }

    const result: JevDecisionsResult = {
      id: typeof json.id === "string" ? json.id : "",
      model: typeof json.model === "string" && json.model ? json.model : model,
      provider: typeof json.provider === "string" && json.provider ? json.provider : "TypeSafe",
      answers: json.answers as Record<string, JevAnswer>,
      usage: {
        input_tokens: Number(json.usage?.input_tokens) || 0,
        output_tokens: Number(json.usage?.output_tokens) || 0,
        cost: typeof json.usage?.cost === "number" ? json.usage.cost : undefined,
      },
      latencyMs,
      fromCache: false,
    };

    recordSuccess();
    if (!options.skipCache) {
      setCached(cacheKey, result);
    }

    logAiCall({
      userId: options.userId,
      mode: options.mode,
      model: result.model,
      tokensIn: result.usage.input_tokens,
      tokensOut: result.usage.output_tokens,
      latencyMs,
      cost: result.usage.cost,
      status: "success",
    });

    return result;
  } catch (err: unknown) {
    const latencyMs = Date.now() - startedAt;
    recordFailure();
    const message = err instanceof Error ? err.message : String(err);
    console.warn(`[jev-decision] request failed (${options.mode}):`, message);
    logAiCall({
      userId: options.userId,
      mode: options.mode,
      model,
      tokensIn: 0,
      tokensOut: 0,
      latencyMs,
      status: "error",
      error: message,
    });
    return null;
  }
}

function clamp01(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(1, n));
}

export function readChoiceAnswer(
  result: JevDecisionsResult | null | undefined,
  key: string,
): { choice: string; confidence: number; probabilities: Record<string, number> } | null {
  const ans = result?.answers?.[key];
  if (!ans || ans.type !== "choice" || typeof ans.choice !== "string" || !ans.choice) {
    return null;
  }
  const probs: Record<string, number> = {};
  if (ans.probabilities && typeof ans.probabilities === "object") {
    for (const [k, v] of Object.entries(ans.probabilities)) {
      if (typeof v === "number" && Number.isFinite(v)) probs[k] = clamp01(v);
    }
  }
  const confidence =
    typeof ans.confidence === "number" && Number.isFinite(ans.confidence)
      ? clamp01(ans.confidence)
      : probs[ans.choice] ?? 0;
  return { choice: ans.choice, confidence, probabilities: probs };
}

export function readNoulAnswer(
  result: JevDecisionsResult | null | undefined,
  key: string,
): { probability: number; confidence: number } | null {
  const ans = result?.answers?.[key] as (JevNoulAnswer & { probability?: number }) | JevRefusalAnswer | undefined;
  if (!ans || ans.type !== "noul") return null;
  const rawProb =
    typeof ans.noul === "number" && Number.isFinite(ans.noul)
      ? ans.noul
      : typeof ans.probability === "number" && Number.isFinite(ans.probability)
        ? ans.probability
        : Number.NaN;
  if (!Number.isFinite(rawProb)) return null;
  const probability = clamp01(rawProb);
  const confidence =
    typeof ans.confidence === "number" && Number.isFinite(ans.confidence)
      ? clamp01(ans.confidence)
      : Math.max(probability, 1 - probability);
  return { probability, confidence };
}

export function readScoreAnswer(
  result: JevDecisionsResult | null | undefined,
  key: string,
  maxLevelIndex: number,
): { score: number; normalized01: number; confidence: number; probabilities: Record<string, number> } | null {
  const ans = result?.answers?.[key];
  if (!ans || ans.type !== "score" || typeof ans.score !== "number" || !Number.isFinite(ans.score)) {
    return null;
  }
  const maxIdx = Math.max(1, maxLevelIndex);
  const score = Math.max(0, Math.min(maxIdx, ans.score));
  const probs: Record<string, number> = {};
  if (ans.probabilities && typeof ans.probabilities === "object") {
    for (const [k, v] of Object.entries(ans.probabilities)) {
      if (typeof v === "number" && Number.isFinite(v)) probs[k] = clamp01(v);
    }
  }
  const confidence =
    typeof ans.confidence === "number" && Number.isFinite(ans.confidence)
      ? clamp01(ans.confidence)
      : 0;
  return {
    score,
    normalized01: clamp01(score / maxIdx),
    confidence,
    probabilities: probs,
  };
}
