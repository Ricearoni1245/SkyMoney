import cron from "node-cron";
import { PrismaClient } from "@prisma/client";
import { rolloverFixedPlans } from "../jobs/rollover.js";

const prisma = new PrismaClient();

// Default: run every 15 minutes to catch users at their local 6 AM across all timezones
// The job itself filters to only process users where local time >= 6 AM
const schedule =
  process.env.ROLLOVER_SCHEDULE_CRON && typeof process.env.ROLLOVER_SCHEDULE_CRON === "string"
    ? process.env.ROLLOVER_SCHEDULE_CRON
    : "*/15 * * * *";

async function runOnce() {
  const asOf = new Date();
  try {
    const results = await rolloverFixedPlans(prisma, asOf, { dryRun: false });
    if (process.env.NODE_ENV === "production") {
      console.log(`[rollover] ${asOf.toISOString()} processed=${results.length}`);
    } else {
      console.log(
        `[rollover] ${asOf.toISOString()} processed=${results.length} ids=${results
          .map((r) => r.planId)
          .join(",")}`
      );
    }
  } catch (err) {
    console.error("[rollover] job failed", err);
  }
}

console.log(`[rollover-worker] starting cron ${schedule}`);
cron.schedule(schedule, () => {
  runOnce().catch((err) => console.error("[rollover] schedule error", err));
});

if (process.env.RUN_ONCE === "1") {
  runOnce().finally(() => process.exit(0));
}
