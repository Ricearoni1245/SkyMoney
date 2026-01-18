import cron from "node-cron";
import { PrismaClient } from "@prisma/client";
import { processAutoPayments } from "../jobs/auto-payments.js";

const prisma = new PrismaClient();

// Default: run every 15 minutes to catch users at their local 9 AM across all timezones
// The job itself filters to only process users where local time >= 9 AM
const schedule =
  process.env.AUTO_PAYMENT_SCHEDULE_CRON && typeof process.env.AUTO_PAYMENT_SCHEDULE_CRON === "string"
    ? process.env.AUTO_PAYMENT_SCHEDULE_CRON
    : "*/15 * * * *";

async function runOnce() {
  const asOf = new Date();
  try {
    const reports = await processAutoPayments(prisma, asOf, { dryRun: false });
    console.log(
      `[auto-payments] ${asOf.toISOString()} processed=${reports.length} successful=${reports.filter(r => r.success).length}`
    );
    
    // Log any failures
    const failures = reports.filter(r => !r.success);
    if (failures.length > 0) {
      if (process.env.NODE_ENV === "production") {
        console.warn(`[auto-payments] ${failures.length} failed payments.`);
      } else {
        console.warn(
          `[auto-payments] ${failures.length} failed payments:`,
          failures.map(f => `${f.name}: ${f.error}`).join(", ")
        );
      }
    }
  } catch (err) {
    console.error("[auto-payments] job failed", err);
  }
}

console.log(`[auto-payments-worker] starting cron ${schedule}`);
cron.schedule(schedule, () => {
  runOnce().catch((err) => console.error("[auto-payments] schedule error", err));
});

if (process.env.RUN_ONCE === "1") {
  runOnce().finally(() => process.exit(0));
}
