import assert from "node:assert/strict";
import {
  askJevDecisions,
  clearJevCacheForTests,
  isDecisionAiAvailable,
  readChoiceAnswer,
  readNoulAnswer,
  readScoreAnswer,
  resetJevCircuitBreakerForTests,
  setJevConfigLoaderForTests,
  setJevDisableLoggingForTests,
  setJevFetchForTests,
} from "../jevDecisionClient";

async function main() {
  setJevDisableLoggingForTests(true);
  clearJevCacheForTests();
  resetJevCircuitBreakerForTests();

  setJevConfigLoaderForTests(async () => ({
    enabled: true,
    apiKey: "test-key-never-logged",
    baseUrl: "https://openrouter.ai/api/v1/decisions",
    model: "typesafe/jev-1.16",
  }));

  // 1) Request format + typed response parsing (noul, choice, score, refusal)
  let fetchCalls = 0;
  let lastUrl = "";
  let lastBody: Record<string, unknown> | null = null;
  setJevFetchForTests(async (url, init) => {
    fetchCalls += 1;
    lastUrl = String(url);
    lastBody = JSON.parse(String(init?.body || "{}"));
    return new Response(
      JSON.stringify({
        id: "gen-dec-test-1",
        model: "typesafe/jev-1.16-20261216",
        provider: "TypeSafe",
        answers: {
          verdict: {
            type: "choice",
            choice: "textbook_convergence",
            probabilities: { textbook_convergence: 0.96, peer_copy: 0.03, uncertain: 0.01 },
            confidence: 0.96,
          },
          copied: {
            type: "noul",
            noul: 0.14,
          },
          severity: {
            type: "score",
            score: 0.25,
            probabilities: { "0": 0.8, "1": 0.15, "2": 0.05, "3": 0 },
            confidence: 0.8,
          },
          blocked_q: {
            type: "refusal",
          },
        },
        usage: {
          input_tokens: 320,
          output_tokens: 55,
          cost: 0.00000672,
        },
      }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
  });

  assert.equal(await isDecisionAiAvailable(), true);

  const reqOpts = {
    mode: "unit_test",
    state: { problem: "Tìm ước", code_a: "for i in range(n): pass", code_b: "for j in range(m): pass" },
    questions: {
      verdict: {
        type: "choice" as const,
        instructions: "Classify overlap.",
        criteria: {
          textbook_convergence: "Common beginner code.",
          peer_copy: "Copied quirks.",
          uncertain: "Ambiguous.",
        },
      },
      copied: {
        type: "noul" as const,
        instructions: "Copied?",
        criteria: { true: "Yes", false: "No" },
      },
      severity: {
        type: "score" as const,
        instructions: "Severity",
        criteria: ["None", "Low", "Medium", "High"],
      },
      blocked_q: {
        type: "noul" as const,
        instructions: "Refusal test",
      },
    },
  };

  const res1 = await askJevDecisions(reqOpts);
  assert.ok(res1, "Expected valid decisions result");
  assert.equal(lastUrl, "https://openrouter.ai/api/v1/decisions");
  assert.equal(lastBody?.["model"], "typesafe/jev-1.16");
  assert.equal(res1.fromCache, false);
  assert.equal(res1.usage.input_tokens, 320);

  const choiceAns = readChoiceAnswer(res1, "verdict");
  assert.ok(choiceAns);
  assert.equal(choiceAns.choice, "textbook_convergence");
  assert.equal(choiceAns.confidence, 0.96);

  const noulAns = readNoulAnswer(res1, "copied");
  assert.ok(noulAns);
  assert.equal(noulAns.probability, 0.14);

  const scoreAns = readScoreAnswer(res1, "severity", 3);
  assert.ok(scoreAns);
  assert.equal(scoreAns.score, 0.25);
  assert.ok(Math.abs(scoreAns.normalized01 - 0.25 / 3) < 1e-6);

  // Fail-closed refusal & missing-key checks
  assert.equal(readNoulAnswer(res1, "blocked_q"), null, "Refusal must return null");
  assert.equal(readChoiceAnswer(res1, "blocked_q"), null, "Refusal must return null");
  assert.equal(readScoreAnswer(res1, "missing_key", 3), null, "Missing key must return null");
  assert.equal(readChoiceAnswer(res1, "copied"), null, "Type mismatch must return null");

  // 2) LRU cache hit: second identical call skips fetch
  const res2 = await askJevDecisions(reqOpts);
  assert.ok(res2);
  assert.equal(res2.fromCache, true);
  assert.equal(fetchCalls, 1, "Second identical call must hit cache");

  // 3) Invalid question keys (e.g., dotted skillId) must be rejected before network call
  const badKeyRes = await askJevDecisions({
    mode: "bad_key_test",
    state: "test",
    questions: {
      "bad.dotted.key": {
        type: "noul",
        instructions: "Invalid key",
      },
    },
  });
  assert.equal(badKeyRes, null);
  assert.equal(fetchCalls, 1, "Invalid key must not call network");

  // 4) Circuit breaker opens after 3 consecutive 500s
  clearJevCacheForTests();
  resetJevCircuitBreakerForTests();
  let errCalls = 0;
  setJevFetchForTests(async () => {
    errCalls += 1;
    return new Response("upstream error", { status: 500 });
  });

  for (let i = 0; i < 3; i += 1) {
    const r = await askJevDecisions({
      mode: "cb_test",
      skipCache: true,
      state: `fail-${i}`,
      questions: { q: { type: "noul", instructions: "Test" } },
    });
    assert.equal(r, null);
  }
  assert.equal(errCalls, 3);
  assert.equal(await isDecisionAiAvailable(), false, "Circuit breaker must open after 3 failures");

  const blocked = await askJevDecisions({
    mode: "cb_test",
    skipCache: true,
    state: "fail-4",
    questions: { q: { type: "noul", instructions: "Test" } },
  });
  assert.equal(blocked, null);
  assert.equal(errCalls, 3, "Open circuit breaker must short-circuit fetch");

  // Cleanup globals
  setJevFetchForTests(null);
  setJevConfigLoaderForTests(null);
  resetJevCircuitBreakerForTests();
  clearJevCacheForTests();
  console.log("jevDecisionClient tests passed!");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
