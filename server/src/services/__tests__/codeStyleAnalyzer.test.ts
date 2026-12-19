import assert from "node:assert/strict";
import { analyzeCodeSamples, inferVerdictFromNote, type CodeArtifactSample } from "../codeStyleAnalyzer";

function run() {
  // 1) Empty cold-start
  const empty = analyzeCodeSamples([]);
  assert.equal(empty.sampleCount, 0);
  assert.equal(empty.debuggingHabit, "new_learner");
  assert.equal(empty.detectedMisconceptions.length, 0);

  // 2) Verdict inference from Vietnamese judge note
  assert.equal(inferVerdictFromNote(true, "AC"), "AC");
  assert.equal(inferVerdictFromNote(false, "Test 3 - lỗi biên dịch"), "CE");
  assert.equal(inferVerdictFromNote(false, "Test 2 - quá thời gian"), "TLE");
  assert.equal(inferVerdictFromNote(false, "Test 4 - lỗi khi chạy (SIGSEGV)"), "RE");
  assert.equal(inferVerdictFromNote(false, "Test 1 - sai kết quả"), "WA");

  // 3) Messy C++ coder with missing Fast I/O, endl in loop, int overflow risk, uninitialized accumulator, off-by-one WA->AC
  const messyCpp: CodeArtifactSample[] = [
    {
      id: "m1",
      source: "problem",
      title: "Sum Array",
      language: "cpp",
      verdict: "WA",
      code: `#include <iostream>
using namespace std;
int main() {
  int n;
  cin >> n;
  int sum;
  for (int i = 0; i <= n; i++) {
    int x;
    cin >> x;
    sum += x;
    cout << sum << endl;
  }
  return 0;
}`,
    },
    {
      id: "m2",
      source: "problem",
      title: "Sum Array",
      language: "cpp",
      verdict: "TLE",
      code: `#include <iostream>
using namespace std;
int main() {
  int n;
  cin >> n;
  int s = 0;
  for (int i = 0; i < n; i++) {
    int x;
    cin >> x;
    s += x;
    cout << s << endl;
  }
  return 0;
}`,
    },
    {
      id: "m3",
      source: "problem",
      title: "Sum Array",
      language: "cpp",
      verdict: "AC",
      code: `#include <iostream>
using namespace std;
int main() {
  int n;
  cin >> n;
  int s = 0;
  for (int i = 0; i < n; i++) {
    int x;
    cin >> x;
    s += x;
    cout << s << endl;
  }
  return 0;
}`,
    },
  ];

  const messyRes = analyzeCodeSamples(messyCpp, {
    totalAttempts: 6,
    solvedProblems: 2,
    avgAttemptsToAc: 3.5,
    firstTryAcRate: 0,
    quickResubmitRate: 70,
    hintRevealRate: 0,
    avgActiveSeconds: 120,
  });

  const codes = new Set(messyRes.detectedMisconceptions.map((m) => m.code));
  assert.equal(messyRes.preferredLanguage, "cpp");
  assert.equal(messyRes.structureStyle, "monolithic_main");
  assert.equal(messyRes.debuggingHabit, "trial_and_error_submitter");
  assert.ok(codes.has("int_overflow_risk"), "Should detect int overflow risk");
  assert.ok(codes.has("missing_fast_io"), "Should detect missing fast I/O");
  assert.ok(codes.has("endl_in_loop"), "Should detect endl in loop");
  assert.ok(codes.has("uninitialized_local_var"), "Should detect uninitialized local var");
  assert.ok(codes.has("off_by_one_boundary"), "Should detect off-by-one boundary fix");
  assert.ok(codes.has("rushed_submissions"), "Should detect rushed submissions");
  assert.ok(messyRes.codeExamples.length >= 2, "Should pick representative code excerpts");

  // 4) Clean modular C++ coder
  const cleanCpp: CodeArtifactSample[] = [
    {
      id: "c1",
      source: "problem",
      title: "Prefix Sum",
      language: "cpp",
      verdict: "AC",
      code: `#include <bits/stdc++.h>
using namespace std;

long long compute_total(const vector<long long>& values) {
    long long total_sum = 0;
    for (long long item_val : values) {
        total_sum += item_val;
    }
    return total_sum;
}

int main() {
    ios::sync_with_stdio(false);
    cin.tie(nullptr);
    int item_count;
    cin >> item_count;
    vector<long long> values(item_count);
    for (int idx = 0; idx < item_count; ++idx) cin >> values[idx];
    cout << compute_total(values) << '\\n';
    return 0;
}`,
    },
  ];
  const cleanRes = analyzeCodeSamples(cleanCpp, {
    totalAttempts: 1,
    solvedProblems: 1,
    avgAttemptsToAc: 1,
    firstTryAcRate: 100,
    quickResubmitRate: 0,
    hintRevealRate: 0,
    avgActiveSeconds: 240,
  });
  assert.equal(cleanRes.structureStyle, "clean_modular");
  assert.equal(cleanRes.namingStyle, "descriptive_snake");
  assert.equal(cleanRes.cppHabits.usesFastIoRate, 100);
  assert.equal(cleanRes.cppHabits.usesLongLongRate, 100);
  assert.equal(cleanRes.detectedMisconceptions.length, 0);

  // 5) Python slow input() in loop
  const pySamples: CodeArtifactSample[] = [
    {
      id: "p1",
      source: "problem",
      title: "Read N lines",
      language: "python",
      verdict: "TLE",
      code: `n = int(input())
total_value = 0
for _ in range(n):
    current_num = int(input())
    total_value += current_num
print(total_value)`,
    },
  ];
  const pyRes = analyzeCodeSamples(pySamples);
  assert.equal(pyRes.preferredLanguage, "python");
  assert.ok(pyRes.detectedMisconceptions.some((m) => m.code === "python_slow_input"));

  console.log("codeStyleAnalyzer tests passed!");
}

run();
