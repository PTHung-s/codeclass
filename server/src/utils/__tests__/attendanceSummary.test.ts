import {
  mergeAttendanceRecords,
  mergeGroupWeekdays,
  parseRosterIds,
  parseWeekdays,
  sortAttendanceStats,
  summarizeAttendance,
} from "../attendanceSummary";

let pass = 0;
let fail = 0;

function check(name: string, condition: boolean): void {
  if (condition) {
    pass++;
    console.log(`  ✓ ${name}`);
  } else {
    fail++;
    console.log(`  ✗ ${name}`);
  }
}

console.log("\n── Attendance weekday & roster parsing ──");
check(
  "parseWeekdays filters invalid entries, deduplicates, and sorts",
  JSON.stringify(parseWeekdays("[5, 1, 8, 0, 3, 1, \"2\", 2.5, 7]")) === "[1,3,5,7]",
);
check(
  "parseWeekdays returns empty array for null/malformed JSON",
  parseWeekdays(null).length === 0 && parseWeekdays("{bad").length === 0 && parseWeekdays("{}").length === 0,
);
check(
  "parseRosterIds keeps unique non-empty strings",
  JSON.stringify(parseRosterIds('["a","b","a","",123,null]')) === '["a","b"]',
);
check(
  "mergeGroupWeekdays unions multiple class groups cleanly",
  JSON.stringify(mergeGroupWeekdays(["[2,4,6]", "[1,3,5]", "[2,4]", null])) === "[1,2,3,4,5,6]",
);

console.log("\n── Legacy + DailyCheckIn merging ──");
const merged = mergeAttendanceRecords(
  [
    // Same VN day 2026-12-10: two legacy rows (absent and late -> late wins)
    { date: new Date("2026-12-10T12:00:00+07:00"), status: "absent", courseTitle: "T3-5-7" },
    { date: new Date("2026-12-10T18:00:00+07:00"), status: "late", courseTitle: "T3-5-7", note: "Trễ 5p" },
    // Same VN day 2026-12-12: legacy absent, overridden by daily excused
    { date: new Date("2026-12-12T19:00:00+07:00"), status: "absent", courseTitle: "T3-5-7" },
  ],
  [
    { date: new Date("2026-12-12T00:00:00+07:00"), status: "excused", note: "Ốm" },
    // Pending rows must be ignored in finalized history
    { date: new Date("2026-12-16T00:00:00+07:00"), status: "pending", note: null },
    // Daily-only row
    { date: new Date("2026-12-15T17:00:00.000Z"), status: "present", note: null },
  ],
);
check(
  "sorts newest VN day first and drops pending",
  JSON.stringify(merged.map((m) => m.dayKey)) === '["2026-12-16","2026-12-12","2026-12-10"]',
);
check(
  "dailyCheckIn overrides legacy attendanceRecord on same VN day",
  merged[1].status === "excused" && merged[1].source === "daily" && merged[1].note === "Ốm",
);
check(
  "best legacy status wins when multiple legacy rows share a day",
  merged[2].status === "late" && merged[2].source === "legacy" && merged[2].courseTitle === "T3-5-7",
);

console.log("\n── Attendance summary & sorting ──");
const sMix = summarizeAttendance(["present", "late", "excused", "excused", "absent", "pending"]);
check(
  "excludes excused and pending from rate denominator while keeping held count",
  sMix.held === 5 && sMix.present === 1 && sMix.late === 1 && sMix.absent === 1 && sMix.excused === 2 &&
    sMix.attended === 2 && sMix.counted === 3 && sMix.rate === 67,
);
const sExcusedOnly = summarizeAttendance(["excused", "excused"]);
check(
  "returns null rate when all finalized days are excused",
  sExcusedOnly.held === 2 && sExcusedOnly.counted === 0 && sExcusedOnly.rate === null,
);
const sAllAbsent = summarizeAttendance(["absent", "absent"]);
check("returns 0% when student missed all counted sessions", sAllAbsent.rate === 0 && sAllAbsent.counted === 2);

const sorted = sortAttendanceStats([
  { fullName: "C", rate: null },
  { fullName: "B", rate: 0 },
  { fullName: "A", rate: null },
  { fullName: "D", rate: 100 },
  { fullName: "E", rate: 50 },
]);
check(
  "sorts null rates strictly below 0% with Vietnamese name tie-break",
  JSON.stringify(sorted.map((s) => s.fullName)) === '["D","E","B","A","C"]',
);

console.log(`\nattendanceSummary tests: ${pass} passed, ${fail} failed.`);
if (fail > 0) process.exit(1);
