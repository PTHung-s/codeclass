import assert from "node:assert/strict";
import {
  buildStudentBaseline,
  evaluateCodeSampleAuthorship,
  mergeJevDecisionIntoEvaluation,
  type AuthorshipSampleInput,
  type JevAuthorshipDecisionSummary,
} from "../codeAuthorship";

const SIMPLE_PY_BASELINE: AuthorshipSampleInput[] = [
  {
    id: "b1",
    problemTitle: "Tổng 2 số",
    language: "python",
    difficulty: "easy",
    passed: true,
    code: "a,b=map(int,input().split())\nprint(a+b)",
    telemetry: { typingSpeed: 120, activeTimeSeconds: 30 },
  },
  {
    id: "b2",
    problemTitle: "Chẵn lẻ",
    language: "python",
    difficulty: "easy",
    passed: true,
    code: "n=int(input())\nif n%2==0:\n    print('YES')\nelse:\n    print('NO')",
    telemetry: { typingSpeed: 135, activeTimeSeconds: 45 },
  },
  {
    id: "b3",
    problemTitle: "Tổng dãy",
    language: "python",
    difficulty: "easy",
    passed: true,
    code: "n=int(input())\na=list(map(int,input().split()))\ns=0\nfor i in range(n):\n    s+=a[i]\nprint(s)",
    telemetry: { typingSpeed: 140, activeTimeSeconds: 60 },
  },
  {
    id: "b4",
    problemTitle: "Đếm số dương",
    language: "python",
    difficulty: "easy",
    passed: true,
    code: "n=int(input())\na=list(map(int,input().split()))\nc=0\nfor x in a:\n    if x>0:\n        c+=1\nprint(c)",
    telemetry: { typingSpeed: 150, activeTimeSeconds: 55 },
  },
  {
    id: "b5",
    problemTitle: "Max dãy",
    language: "python",
    difficulty: "easy",
    passed: true,
    code: "n=int(input())\na=list(map(int,input().split()))\nm=a[0]\nfor x in a:\n    if x>m:\n        m=x\nprint(m)",
    telemetry: { typingSpeed: 145, activeTimeSeconds: 50 },
  },
];

const CHATGPT_SEGTREE_PY = `import sys

# -------------------------------------------------
# Segment tree lưu giá trị nhỏ nhất của đoạn
# Bước 1: Xây dựng class quản lý cây
# -------------------------------------------------
class SegmentTree:
    def __init__(self, n: int):
        self.size = 1
        while self.size < n:
            self.size <<= 1
        self.tree = [0] * (self.size << 1)

    def update(self, position: int, value: int) -> None:
        index = self.size + position
        self.tree[index] = value
        while index > 1:
            index >>= 1
            self.tree[index] = min(self.tree[index << 1], self.tree[index << 1 | 1])

    def query_min(self, left_bound: int, right_bound: int) -> int:
        # Bước 2: Truy vấn đoạn [left_bound, right_bound]
        result = 10**18
        left_ptr = self.size + left_bound
        right_ptr = self.size + right_bound
        while left_ptr <= right_ptr:
            if left_ptr & 1:
                result = min(result, self.tree[left_ptr])
                left_ptr += 1
            if not (right_ptr & 1):
                result = min(result, self.tree[right_ptr])
                right_ptr -= 1
            left_ptr >>= 1
            right_ptr >>= 1
        return result


def solve() -> None:
    # Đọc dữ liệu nhanh bằng sys.stdin.buffer
    input_data = sys.stdin.buffer.readline
    num_items, num_queries = map(int, input_data().split())
    values = list(map(int, input_data().split()))
    seg_tree = SegmentTree(num_items)
    for idx, val in enumerate(values):
        seg_tree.update(idx, val)
    for _ in range(num_queries):
        l_idx, r_idx = map(int, input_data().split())
        print(seg_tree.query_min(l_idx, r_idx))


if __name__ == "__main__":
    solve()
`;

const AUTHENTIC_NEW_PY: AuthorshipSampleInput = {
  id: "auth1",
  problemTitle: "Tổng số chẵn",
  language: "python",
  difficulty: "easy",
  passed: true,
  code: "n=int(input())\na=list(map(int,input().split()))\ns=0\nfor x in a:\n    if x%2==0:\n        s+=x\nprint(s)",
  telemetry: { typingSpeed: 130, activeTimeSeconds: 50, pasteCount: 0, pastedChars: 0, editCount: 40 },
};

// 1) Baseline + matching authentic submission -> authentic (< 35)
const contaminatedInput: AuthorshipSampleInput[] = [
  ...SIMPLE_PY_BASELINE,
  {
    id: "bad1",
    problemTitle: "SegTree Paste",
    language: "python",
    difficulty: "hard",
    passed: true,
    code: CHATGPT_SEGTREE_PY,
    telemetry: { typingSpeed: 90000, activeTimeSeconds: 2, pasteCount: 1, pastedChars: CHATGPT_SEGTREE_PY.length, largestBurstChars: CHATGPT_SEGTREE_PY.length, editCount: 1 },
  },
];

// 2) Baseline contamination protection: clean baseline still mirrors the 5 simple submissions
const baseline = buildStudentBaseline(contaminatedInput);
assert.equal(baseline.overall.sampleCount, 5, "AI-pasted submission must be excluded from baseline");
assert.equal(baseline.excludedSampleCount, 1);
assert.ok(baseline.overall.avgIdentifierLen <= 2.2, `Expected short avg id len, got ${baseline.overall.avgIdentifierLen}`);
assert.equal(baseline.overall.classRate, 0);

const authResult = evaluateCodeSampleAuthorship(AUTHENTIC_NEW_PY, baseline);
assert.equal(authResult.verdict, "authentic", `Expected authentic, got ${authResult.verdict} (${authResult.suspicionScore})`);
assert.ok(authResult.suspicionScore < 35, `Expected score < 35, got ${authResult.suspicionScore}`);

// 3) ChatGPT-style pasted Python -> suspected_ai (>= 75)
const pastedAiResult = evaluateCodeSampleAuthorship(
  {
    id: "ai_paste",
    problemTitle: "Truy vấn đoạn",
    language: "python",
    difficulty: "hard",
    passed: true,
    passedFirstTry: true,
    code: CHATGPT_SEGTREE_PY,
    telemetry: {
      typingSpeed: 90000,
      activeTimeSeconds: 2,
      pasteCount: 1,
      pastedChars: CHATGPT_SEGTREE_PY.length,
      largestBurstChars: CHATGPT_SEGTREE_PY.length,
      editCount: 1,
    },
  },
  baseline,
);
assert.equal(pastedAiResult.verdict, "suspected_ai", `Expected suspected_ai, got ${pastedAiResult.verdict}`);
assert.ok(pastedAiResult.suspicionScore >= 75, `Expected score >= 75, got ${pastedAiResult.suspicionScore}`);

// 4) Carefully re-typed AI code (normal typingSpeed, 0 paste!) -> STILL flagged (>= 60)!
const retypedAiResult = evaluateCodeSampleAuthorship(
  {
    id: "ai_retype",
    problemTitle: "Truy vấn đoạn",
    language: "python",
    difficulty: "hard",
    passed: true,
    passedFirstTry: true,
    code: CHATGPT_SEGTREE_PY,
    telemetry: { typingSpeed: 110, activeTimeSeconds: 600, pasteCount: 0, pastedChars: 0, editCount: 250 },
  },
  baseline,
);
assert.equal(retypedAiResult.verdict, "suspected_ai", `Retyped AI code must still be flagged, got ${retypedAiResult.verdict} (${retypedAiResult.suspicionScore})`);
assert.ok(retypedAiResult.suspicionScore >= 60, `Expected retyped AI score >= 60, got ${retypedAiResult.suspicionScore}`);

// 5) Genuine local-IDE paste matching student's own clean style -> watch (<= 45, NOT suspected_ai)
const localIdePaste = evaluateCodeSampleAuthorship(
  {
    id: "local_ide",
    problemTitle: "Tổng các phần tử lẻ",
    language: "python",
    difficulty: "easy",
    passed: true,
    code: "n=int(input())\na=list(map(int,input().split()))\ns=0\nk=0\nfor i in range(n):\n    if a[i]%2==1:\n        s+=a[i]\n        k+=1\nprint(s,k)\nprint(s+k)\n",
    telemetry: { typingSpeed: 4000, activeTimeSeconds: 2, pasteCount: 1, pastedChars: 120, largestBurstChars: 120, editCount: 1 },
  },
  baseline,
);
assert.equal(localIdePaste.verdict, "watch", `Local IDE paste matching baseline should be watch, got ${localIdePaste.verdict} (${localIdePaste.suspicionScore})`);
assert.ok(localIdePaste.suspicionScore <= 46, `Expected <= 46, got ${localIdePaste.suspicionScore}`);
assert.ok(localIdePaste.reasons.some((r) => r.code === "context_local_ide"), "Should include local IDE protection note");

// 6a) Offline trivial easy intro code (<= 7 lines, < 160 chars) -> watch (NOT false suspected_copy!)
const trivialOverlapResult = evaluateCodeSampleAuthorship(AUTHENTIC_NEW_PY, baseline, {
  similarity: 0.92,
  matchedStudentId: "peer-0",
  matchedStudentName: "Bạn An",
  peerSubmittedEarlier: true,
});
assert.equal(trivialOverlapResult.verdict, "watch", `Trivial intro overlap offline should be watch, got ${trivialOverlapResult.verdict}`);
assert.ok(trivialOverlapResult.reasons.some((r) => r.code === "peer_trivial_intro_overlap"));

// 6b) Non-trivial peer copy (Winnowing similarity >= 0.80, peer submitted earlier) -> suspected_copy (>= 75)
const NON_TRIVIAL_SAMPLE: AuthorshipSampleInput = {
  id: "nontrivial_1",
  problemTitle: "Đếm cặp nghịch thế",
  language: "python",
  difficulty: "medium",
  passed: true,
  code: `n = int(input())
arr = list(map(int, input().split()))
vals = sorted(set(arr))
rank = {v: i + 1 for i, v in enumerate(vals)}
bit = [0] * (len(vals) + 2)
def add(i, d):
    while i < len(bit):
        bit[i] += d
        i += i & -i
def qry(i):
    s = 0
    while i > 0:
        s += bit[i]
        i -= i & -i
    return s
ans = 0
for x in reversed(arr):
    r = rank[x]
    ans += qry(r - 1)
    add(r, 1)
print(ans)
`,
  telemetry: { typingSpeed: 130, activeTimeSeconds: 180, pasteCount: 0, pastedChars: 0, editCount: 80 },
};

const peerCopyResult = evaluateCodeSampleAuthorship(NON_TRIVIAL_SAMPLE, baseline, {
  similarity: 0.88,
  matchedStudentId: "peer-1",
  matchedStudentName: "Bạn Minh",
  peerSubmittedEarlier: true,
});
assert.equal(peerCopyResult.verdict, "suspected_copy");
assert.ok(peerCopyResult.suspicionScore >= 75);
assert.equal(peerCopyResult.matchedStudentName, "Bạn Minh");

// 7) Original author submitted BEFORE matching peer -> watch (NOT suspected_copy!)
const originalAuthorResult = evaluateCodeSampleAuthorship(NON_TRIVIAL_SAMPLE, baseline, {
  similarity: 0.88,
  matchedStudentId: "peer-2",
  matchedStudentName: "Bạn Hùng",
  peerSubmittedEarlier: false,
});
assert.equal(originalAuthorResult.verdict, "watch", `Original author should be watch, got ${originalAuthorResult.verdict}`);
assert.ok(originalAuthorResult.suspicionScore < 60);
assert.ok(originalAuthorResult.reasons.some((r) => r.code === "peer_overlap_earlier_author"));

// 8) Jev 1.16 Decision Fusion tests
const baseJev: JevAuthorshipDecisionSummary = {
  model: "typesafe/jev-1.16",
  authorshipChoice: "authentic",
  authorshipProb: 0.94,
  peerChoice: null,
  peerProb: null,
  copiedFromPeerProb: null,
  rubricScore: 0.2,
  decidedAt: new Date().toISOString(),
};

// 8a) Textbook convergence rescue: 96% overlap -> authentic
const rescued = mergeJevDecisionIntoEvaluation(
  trivialOverlapResult,
  { ...baseJev, peerChoice: "textbook_convergence", peerProb: 0.98, copiedFromPeerProb: 0.15 },
  { similarity: 0.96, matchedStudentId: "peer-0", matchedStudentName: "Bạn An", peerSubmittedEarlier: true },
);
assert.equal(rescued.verdict, "authentic", `Expected textbook rescue -> authentic, got ${rescued.verdict}`);
assert.ok(rescued.suspicionScore <= 22);
assert.ok(rescued.reasons.some((r) => r.code === "jev_textbook_convergence"));
assert.equal(rescued.comparison.jevDecision?.peerChoice, "textbook_convergence");

// 8b) Confirmed peer copy (later submitter) -> suspected_copy
const confirmedCopy = mergeJevDecisionIntoEvaluation(
  peerCopyResult,
  { ...baseJev, authorshipChoice: "peer_copied", authorshipProb: 0.97, peerChoice: "peer_copy", peerProb: 0.98, rubricScore: 2.9 },
  { similarity: 0.91, matchedStudentId: "peer-1", matchedStudentName: "Bạn Minh", peerSubmittedEarlier: true },
);
assert.equal(confirmedCopy.verdict, "suspected_copy");
assert.ok(confirmedCopy.suspicionScore >= 95);
assert.ok(confirmedCopy.reasons.some((r) => r.code === "jev_peer_copy"));

// 8c) Original author stays protected even when Jev detects peer_copy
const earlierAuthorJev = mergeJevDecisionIntoEvaluation(
  originalAuthorResult,
  { ...baseJev, authorshipChoice: "peer_copied", authorshipProb: 0.95, peerChoice: "peer_copy", peerProb: 0.96, rubricScore: 2.8 },
  { similarity: 0.91, matchedStudentId: "peer-2", matchedStudentName: "Bạn Hùng", peerSubmittedEarlier: false },
);
assert.equal(earlierAuthorJev.verdict, "watch", "Original author must stay watch");
assert.ok(earlierAuthorJev.suspicionScore <= 55);

// 8d) AI-generated confirmation promotes borderline submission -> suspected_ai
const aiConfirmed = mergeJevDecisionIntoEvaluation(
  authResult,
  { ...baseJev, authorshipChoice: "ai_generated", authorshipProb: 0.99, rubricScore: 2.95 },
  null,
);
assert.equal(aiConfirmed.verdict, "suspected_ai");
assert.ok(aiConfirmed.suspicionScore >= 90);

// 8e) Local IDE paste protection caps at watch <= 45
const ideProtected = mergeJevDecisionIntoEvaluation(
  localIdePaste,
  { ...baseJev, authorshipChoice: "local_ide_paste", authorshipProb: 0.88, rubricScore: 0.8 },
  null,
);
assert.equal(ideProtected.verdict, "watch");
assert.ok(ideProtected.suspicionScore <= 45);

console.log("codeAuthorship tests passed!");
