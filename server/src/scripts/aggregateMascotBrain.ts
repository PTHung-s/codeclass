/**
 * CLI tool to inspect anonymous class-wide Mochi RL cohort analytics & Bayesian pooled prior.
 * Never prints user IDs, emails, names, or personal payloads.
 *
 * Usage:
 *   cd server && node node_modules/tsx/dist/cli.mjs src/scripts/aggregateMascotBrain.ts
 */
import prisma from "../utils/prisma";
import { aggregateCohortBrains, BRAIN_INTENTS } from "../utils/mascotBrain";

async function main() {
  const rows = await prisma.user.findMany({
    where: { mascotBrain: { not: "" } },
    select: { mascotBrain: true },
  });
  const { prior, stats } = aggregateCohortBrains(rows.map((r) => r.mascotBrain));
  console.log("\n── Anonymous Mochi RL Cohort Report ──");
  console.log(JSON.stringify(stats, null, 2));
  if (prior) {
    console.log(`\nPooled Bayesian prior ACTIVE (${prior.contributors} contributors, ${prior.totalUpdates} total updates).`);
    console.log("Top pooled bias weights (w[intent][0]):");
    for (const intent of BRAIN_INTENTS) {
      console.log(`  ${intent.padEnd(12)} : ${prior.w[intent][0].toFixed(4)}`);
    }
  } else {
    console.log(`\nPooled Bayesian prior INACTIVE (need >= 3 contributors with >= 5 updates; currently ${stats.contributors}).`);
  }
}

main()
  .catch((err) => {
    console.error("aggregateMascotBrain failed:", err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
