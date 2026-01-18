#!/usr/bin/env tsx
/**
 * Test script to simulate running scheduled jobs at different times/timezones
 * 
 * Usage:
 *   npx tsx src/scripts/test-timezone-jobs.ts
 */

import { PrismaClient } from "@prisma/client";
import { rolloverFixedPlans } from "../jobs/rollover.js";
import { processAutoPayments } from "../jobs/auto-payments.js";
import { toZonedTime } from "date-fns-tz";

const prisma = new PrismaClient();

function checkMidnight(date: Date | null, timezone: string, label: string) {
  if (!date) return { ok: true, label, reason: "missing" };
  const zoned = toZonedTime(date, timezone);
  const isMidnight =
    zoned.getHours() === 0 &&
    zoned.getMinutes() === 0 &&
    zoned.getSeconds() === 0 &&
    zoned.getMilliseconds() === 0;
  return {
    ok: isMidnight,
    label,
    zoned: zoned.toISOString(),
  };
}

async function main() {
  console.log("\n=== Timezone Job Testing ===\n");
  
  // Get test user
  const userId = process.argv[2];
  if (!userId) {
    console.error("Usage: npx tsx src/scripts/test-timezone-jobs.ts <userId>");
    process.exit(1);
  }
  
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { email: true, timezone: true, firstIncomeDate: true },
  });
  
  if (!user) {
    console.error(`User ${userId} not found`);
    process.exit(1);
  }
  
  console.log(`Testing for user: ${user.email}`);
  const userTimezone = user.timezone ?? "America/New_York";
  console.log(`User timezone: ${userTimezone}\n`);

  const plans = await prisma.fixedPlan.findMany({
    where: { userId },
    select: { id: true, name: true, dueOn: true, nextPaymentDate: true, cycleStart: true },
    orderBy: [{ priority: "asc" }, { dueOn: "asc" }],
  });

  console.log("=== DATE NORMALIZATION CHECKS (local midnight expected) ===\n");
  const checks = [
    checkMidnight(user.firstIncomeDate ?? null, userTimezone, "user.firstIncomeDate"),
  ];
  plans.forEach((plan) => {
    checks.push(checkMidnight(plan.dueOn, userTimezone, `plan:${plan.name}:dueOn`));
    checks.push(checkMidnight(plan.cycleStart, userTimezone, `plan:${plan.name}:cycleStart`));
    if (plan.nextPaymentDate) {
      checks.push(checkMidnight(plan.nextPaymentDate, userTimezone, `plan:${plan.name}:nextPaymentDate`));
    }
  });

  let hasIssues = false;
  for (const check of checks) {
    if (!check.ok) {
      hasIssues = true;
      console.log(`❌ ${check.label} not at local midnight (${check.zoned})`);
    }
  }
  if (!hasIssues) {
    console.log("✅ All date-only fields are stored at local midnight.\n");
  } else {
    console.log("\n⚠️  Some date-only fields are not normalized to local midnight.\n");
    process.exitCode = 1;
  }
  
  // Test different UTC times to see when jobs would run
  const testTimes = [
    "2025-12-17T00:00:00Z", // Midnight UTC
    "2025-12-17T06:00:00Z", // 6 AM UTC
    "2025-12-17T12:00:00Z", // Noon UTC
    "2025-12-17T18:00:00Z", // 6 PM UTC
    "2025-12-17T23:00:00Z", // 11 PM UTC
  ];
  
  console.log("=== ROLLOVER JOB (should run at 6 AM user time) ===\n");
  for (const utcTime of testTimes) {
    const asOf = new Date(utcTime);
    const userTime = toZonedTime(asOf, userTimezone);
    const userHour = userTime.getHours();
    const shouldRun = userHour >= 6;
    
    console.log(`UTC: ${utcTime}`);
    console.log(`  User time: ${userTime.toLocaleString('en-US', { timeZone: userTimezone })}`);
    console.log(`  User hour: ${userHour}`);
    console.log(`  Would run: ${shouldRun ? '✅ YES' : '❌ NO (before 6 AM)'}\n`);
  }
  
  console.log("\n=== AUTO-PAYMENT JOB (should run at 9 AM user time) ===\n");
  for (const utcTime of testTimes) {
    const asOf = new Date(utcTime);
    const userTime = toZonedTime(asOf, userTimezone);
    const userHour = userTime.getHours();
    const shouldRun = userHour >= 9;
    
    console.log(`UTC: ${utcTime}`);
    console.log(`  User time: ${userTime.toLocaleString('en-US', { timeZone: userTimezone })}`);
    console.log(`  User hour: ${userHour}`);
    console.log(`  Would run: ${shouldRun ? '✅ YES' : '❌ NO (before 9 AM)'}\n`);
  }
  
  // Actually test rollover with dry-run
  console.log("\n=== TESTING ROLLOVER (DRY RUN) ===\n");
  const rolloverTestTime = "2025-12-17T22:00:00Z"; // 7 AM Tokyo time (should run)
  console.log(`Testing at: ${rolloverTestTime}`);
  const rolloverResults = await rolloverFixedPlans(prisma, rolloverTestTime, { dryRun: true });
  console.log(`Plans found for rollover: ${rolloverResults.length}`);
  if (rolloverResults.length > 0) {
    console.log("Plans:", rolloverResults.map(r => ({ name: r.name, cycles: r.cyclesAdvanced })));
  }
  
  // Actually test auto-payment with dry-run
  console.log("\n=== TESTING AUTO-PAYMENT (DRY RUN) ===\n");
  const paymentTestTime = "2025-12-18T01:00:00Z"; // 10 AM Tokyo time (should run)
  console.log(`Testing at: ${paymentTestTime}`);
  const paymentResults = await processAutoPayments(prisma, paymentTestTime, { dryRun: true });
  console.log(`Plans found for auto-payment: ${paymentResults.length}`);
  if (paymentResults.length > 0) {
    console.log("Plans:", paymentResults.map(r => ({ name: r.name, success: r.success, error: r.error })));
  }
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
