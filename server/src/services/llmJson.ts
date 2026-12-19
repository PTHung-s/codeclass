import { chatCompletion, hasLLM, type LLMMessage } from "../utils/llmClient";
import { loadLlmConfig } from "./systemSettings";
import { extractJsonObject } from "./examAiGenerator";
import prisma from "../utils/prisma";

const CIRCUIT_FAIL_THRESHOLD = 3;
const CIRCUIT_COOLDOWN_MS = 5 * 60 * 1000;

let consecutiveFailures = 0;
let circuitOpenUntil = 0;

export function isLlmCircuitOpen(): boolean {
  return Date.now() < circuitOpenUntil;
}

export async function canCallLlmSafely(): Promise<boolean> {
  if (isLlmCircuitOpen()) return false;
  await loadLlmConfig().catch(() => {});
  return hasLLM();
}

export async function callLlmJson<T>(options: {
  userId: string;
  mode: string;
  messages: LLMMessage[];
  temperature?: number;
  maxTokens?: number;
  timeoutMs?: number;
}): Promise<{ data: T; provider: string; model: string } | null> {
  if (!(await canCallLlmSafely())) return null;

  const promptPreview = options.messages
    .map((m) => `[${m.role}] ${m.content}`)
    .join("\n")
    .slice(0, 1200);

  try {
    const res = await chatCompletion(options.messages, {
      temperature: options.temperature ?? 0.25,
      max_tokens: options.maxTokens ?? 900,
      response_format: { type: "json_object" },
      timeoutMs: options.timeoutMs ?? 20_000,
    });

    if (!res?.content) {
      consecutiveFailures += 1;
      if (consecutiveFailures >= CIRCUIT_FAIL_THRESHOLD) {
        circuitOpenUntil = Date.now() + CIRCUIT_COOLDOWN_MS;
      }
      await prisma.aILog
        .create({
          data: {
            userId: options.userId,
            mode: options.mode,
            status: "skipped",
            prompt: promptPreview,
            result: "Empty LLM response",
          },
        })
        .catch(() => {});
      return null;
    }

    const parsed = extractJsonObject(res.content) as T;
    consecutiveFailures = 0;
    circuitOpenUntil = 0;

    await prisma.aILog
      .create({
        data: {
          userId: options.userId,
          mode: options.mode,
          status: "success",
          prompt: promptPreview,
          result: res.content.slice(0, 2000),
        },
      })
      .catch(() => {});

    return { data: parsed, provider: res.provider, model: res.model };
  } catch (err) {
    consecutiveFailures += 1;
    if (consecutiveFailures >= CIRCUIT_FAIL_THRESHOLD) {
      circuitOpenUntil = Date.now() + CIRCUIT_COOLDOWN_MS;
    }
    await prisma.aILog
      .create({
        data: {
          userId: options.userId,
          mode: options.mode,
          status: "error",
          prompt: promptPreview,
          result: err instanceof Error ? err.message.slice(0, 500) : "LLM error",
        },
      })
      .catch(() => {});
    return null;
  }
}
