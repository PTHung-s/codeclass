import { spawnSync } from "node:child_process";
import path from "node:path";

const tsxCli = path.resolve(__dirname, "../node_modules/tsx/dist/cli.mjs");

const testFiles = [
  "src/utils/__tests__/adaptiveEngine.test.ts",
  "src/utils/__tests__/adaptiveSessionSafety.test.ts",
  "src/utils/__tests__/attendanceSummary.test.ts",
  "src/utils/__tests__/skillGraph.test.ts",
  "src/services/__tests__/skillMastery.test.ts",
  "src/services/__tests__/crossFeatureLogic.test.ts",
  "src/services/__tests__/assignmentService.test.ts",
  "src/services/__tests__/dbBackupAndReport.test.ts",
  "src/services/__tests__/examAndGameLogic.test.ts",
  "src/services/__tests__/robotArena.test.ts",
  "src/services/__tests__/meetingIntegration.test.ts",
  "src/services/__tests__/recordingService.test.ts",
  "src/services/__tests__/problemPackService.test.ts",
  "src/utils/__tests__/sandboxAndFeatures.test.ts",
  "src/utils/__tests__/mascotGacha.test.ts",
  "src/utils/__tests__/upgradeFixes.test.ts",
  "src/services/__tests__/codeStyleAnalyzer.test.ts",
  "src/services/__tests__/codeAuthorship.test.ts",
  "src/services/__tests__/jevDecisionClient.test.ts",
  "src/services/__tests__/dailyStudyPlan.test.ts",
  "src/services/__tests__/journeyService.test.ts",
];

let failedSuites = 0;

for (const file of testFiles) {
  console.log(`\n=== Running ${file} ===`);
  const res = spawnSync(process.execPath, [tsxCli, file], {
    cwd: path.resolve(__dirname, ".."),
    stdio: "inherit",
    env: process.env,
  });
  if (res.status !== 0) {
    failedSuites += 1;
    console.error(`FAIL: ${file} exited with code ${res.status}`);
  }
}

console.log(`\nTest summary: ${testFiles.length - failedSuites}/${testFiles.length} suites passed.`);
if (failedSuites > 0) process.exit(1);
