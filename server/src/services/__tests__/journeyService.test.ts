import assert from "node:assert/strict";
import {
  buildAuthorshipBreakdown,
  classifyCoderPersona,
  classifySubmissionVerdict,
  computeJourneyPillars,
  normalizeJourneyPeriod,
  resolvePeriodStart,
} from "../journeyService";

// ── classifySubmissionVerdict ──
assert.equal(classifySubmissionVerdict(true, "Auto-judge (10/10)"), "ac");
assert.equal(classifySubmissionVerdict(false, "Test 2: FAIL - Runtime Error"), "re");
assert.equal(classifySubmissionVerdict(false, "Test 1: FAIL - lỗi chạy code"), "re");
assert.equal(classifySubmissionVerdict(false, "Time Limit Exceeded"), "tle");
assert.equal(classifySubmissionVerdict(false, "Quá thời gian chạy"), "tle");
assert.equal(classifySubmissionVerdict(false, "Memory Limit Exceeded"), "mle");
assert.equal(classifySubmissionVerdict(false, "Quá bộ nhớ cho phép"), "mle");
assert.equal(classifySubmissionVerdict(false, "Compile Error: missing semicolon"), "ce");
assert.equal(classifySubmissionVerdict(false, "SyntaxError: invalid syntax"), "ce");
assert.equal(classifySubmissionVerdict(false, "Auto-judge (4/24) - Test 3: FAIL"), "wa");
assert.equal(classifySubmissionVerdict(false, null), "wa");

// ── computeJourneyPillars: brand-new zero-data safety ──
const empty = computeJourneyPillars({
  attendanceRate: null,
  acRate: 0,
  problemsSolved: 0,
  totalSubmissions: 0,
  dailyPlanRate: 0,
  dailyItemsTotal: 0,
  longestStreak: 0,
  avgTabOutsPerSession: 0,
  examViolations: 0,
  hasSessions: false,
  authenticityScore: 0,
  hasAuthorshipAudits: false,
  avgMastery: 0,
  hasSkills: false,
});
assert.equal(empty.balancedScore, 0);
assert.ok(Object.values(empty.pillars).every((v) => Number.isFinite(v) && v >= 0 && v <= 100));

// ── computeJourneyPillars: clamping extremes ──
const clamped = computeJourneyPillars({
  attendanceRate: 150,
  acRate: 120,
  problemsSolved: 200,
  totalSubmissions: 200,
  dailyPlanRate: 110,
  dailyItemsTotal: 20,
  longestStreak: 99,
  avgTabOutsPerSession: 100,
  examViolations: 50,
  hasSessions: true,
  authenticityScore: 100,
  hasAuthorshipAudits: true,
  avgMastery: 95,
  hasSkills: true,
});
assert.equal(clamped.pillars.attendance, 100);
assert.equal(clamped.pillars.solving, 100);
assert.equal(clamped.pillars.discipline, 100);
assert.equal(clamped.pillars.focus, 0);
assert.equal(clamped.pillars.authenticity, 100);
assert.equal(clamped.pillars.mastery, 95);
assert.ok(clamped.balancedScore >= 70 && clamped.balancedScore <= 100);

// ── classifyCoderPersona ──
assert.equal(
  classifyCoderPersona({
    totalSubmissions: 0,
    problemsSolved: 0,
    acRate: 0,
    firstTryAcRate: 0,
    lessonsCompleted: 0,
    longestStreak: 0,
    activeDays: 0,
    peakHour: null,
    failedAttempts: 0,
    bossSolved: false,
    arenaMatches: 0,
    duelMatches: 0,
    arenaWins: 0,
    duelWins: 0,
    gachaPulls: 0,
    mythicPulls: 0,
    legendaryPulls: 0,
    attendanceRate: null,
  }).key,
  "fresh_explorer",
);

assert.equal(
  classifyCoderPersona({
    totalSubmissions: 20,
    problemsSolved: 15,
    acRate: 90,
    firstTryAcRate: 80,
    lessonsCompleted: 10,
    longestStreak: 5,
    activeDays: 8,
    peakHour: 20,
    failedAttempts: 2,
    bossSolved: false,
    arenaMatches: 0,
    duelMatches: 0,
    arenaWins: 0,
    duelWins: 0,
    gachaPulls: 0,
    mythicPulls: 0,
    legendaryPulls: 0,
    attendanceRate: 100,
  }).key,
  "perfectionist_sniper",
);

assert.equal(
  classifyCoderPersona({
    totalSubmissions: 15,
    problemsSolved: 6,
    acRate: 45,
    firstTryAcRate: 30,
    lessonsCompleted: 5,
    longestStreak: 4,
    activeDays: 6,
    peakHour: 23,
    failedAttempts: 6,
    bossSolved: false,
    arenaMatches: 0,
    duelMatches: 0,
    arenaWins: 0,
    duelWins: 0,
    gachaPulls: 3,
    mythicPulls: 0,
    legendaryPulls: 0,
    attendanceRate: 80,
  }).key,
  "night_owl",
);

assert.equal(
  classifyCoderPersona({
    totalSubmissions: 60,
    problemsSolved: 40,
    acRate: 68,
    firstTryAcRate: 50,
    lessonsCompleted: 30,
    longestStreak: 22,
    activeDays: 25,
    peakHour: 19,
    failedAttempts: 18,
    bossSolved: true,
    arenaMatches: 1,
    duelMatches: 0,
    arenaWins: 0,
    duelWins: 0,
    gachaPulls: 10,
    mythicPulls: 0,
    legendaryPulls: 0,
    attendanceRate: 95,
  }).key,
  "unstoppable_grinder",
);

assert.equal(
  classifyCoderPersona({
    totalSubmissions: 12,
    problemsSolved: 5,
    acRate: 55,
    firstTryAcRate: 30,
    lessonsCompleted: 6,
    longestStreak: 3,
    activeDays: 6,
    peakHour: 15,
    failedAttempts: 5,
    bossSolved: false,
    arenaMatches: 1,
    duelMatches: 0,
    arenaWins: 0,
    duelWins: 0,
    gachaPulls: 30,
    mythicPulls: 1,
    legendaryPulls: 2,
    attendanceRate: 90,
  }).key,
  "lucky_collector",
);

// ── resolvePeriodStart & normalizeJourneyPeriod ──
assert.equal(normalizeJourneyPeriod("invalid"), "all");
assert.equal(normalizeJourneyPeriod("30d"), "30d");
assert.equal(normalizeJourneyPeriod("90d"), "90d");
assert.equal(normalizeJourneyPeriod("year"), "year");

const ref = new Date("2026-12-20T07:00:00.000Z"); // 2026-12-20 14:00 ICT
assert.equal(resolvePeriodStart("all", ref), null);
assert.equal(Math.round((ref.getTime() - resolvePeriodStart("30d", ref)!.getTime()) / 86400000), 30);
assert.equal(Math.round((ref.getTime() - resolvePeriodStart("90d", ref)!.getTime()) / 86400000), 90);
assert.equal(resolvePeriodStart("year", ref)!.toISOString(), "2025-12-31T17:00:00.000Z");

// ── buildAuthorshipBreakdown (aligned with codeAuthorship.ts penalty formula) ──
const auth = buildAuthorshipBreakdown([
  { verdict: "authentic", suspicionScore: 5 },
  { verdict: "watch", suspicionScore: 30 }, // -4
  { verdict: "suspected_copy", suspicionScore: 80 }, // -round(80*0.22)=-18
  { verdict: "suspected_ai", suspicionScore: 85 }, // -round(85*0.22)=-19
]);
assert.equal(auth.total, 4);
assert.equal(auth.cleanRate, 50);
assert.equal(auth.authenticityScore, 59); // 100 - (4 + 18 + 19)

const authOverrides = buildAuthorshipBreakdown([
  { verdict: "suspected_copy", suspicionScore: 90, teacherStatus: "confirmed_authentic" }, // 0 penalty
  { verdict: "watch", suspicionScore: 40, teacherStatus: "dismissed" }, // 0 penalty
  { verdict: "authentic", suspicionScore: 10, teacherStatus: "confirmed_cheating" }, // -18 penalty
]);
assert.equal(authOverrides.authenticityScore, 82);

console.log("journeyService tests passed!");
