#!/usr/bin/env tsx
/**
 * Test Script: Early Funding Feature
 * 
 * This script helps test the complete payment → early funding → refunding cycle
 * 
 * Usage:
 *   npx tsx src/scripts/test-early-funding.ts
 */

import { PrismaClient } from "@prisma/client";
import { randomUUID } from "crypto";
import argon2 from "argon2";

const prisma = new PrismaClient();

async function main() {
  console.log("\n=== 🧪 Early Funding Feature Test ===\n");
  
  // Step 1: Create test user with payment plan
  const userId = randomUUID();
  const email = `test-early-funding-${Date.now()}@test.com`;
  const password = "password";
  const passwordHash = await argon2.hash(password);
  
  console.log("📝 Step 1: Creating test user with payment plan...");
  await prisma.user.create({
    data: {
      id: userId,
      email,
      passwordHash,
      displayName: "Test User",
      incomeType: "regular",
      incomeFrequency: "biweekly",
      firstIncomeDate: new Date("2025-12-20"), // Next payday Dec 20
      timezone: "America/Chicago",
      totalBudgetCents: 300000n, // $3,000 monthly budget
    },
  });
  console.log(`✅ Created user: ${email} (${userId})`);
  console.log(`   Income: Biweekly, Next payday: Dec 20, 2025\n`);
  
  // Step 1.5: Create a variable category (needed for hasBudgetSetup)
  await prisma.variableCategory.create({
    data: {
      id: randomUUID(),
      userId,
      name: "Savings",
      percent: 100, // 100% of variable budget
      priority: 1,
      isSavings: true,
    },
  });
  console.log("💾 Created Savings category (100% variable budget)\n");
  
  // Step 2: Create recurring rent bill
  const rentId = randomUUID();
  await prisma.fixedPlan.create({
    data: {
      id: rentId,
      userId,
      name: "Rent",
      totalCents: 150000, // $1,500
      fundedCents: 0n,
      currentFundedCents: 0n,
      dueOn: new Date("2025-12-28"), // Due Dec 28
      cycleStart: new Date("2025-12-01"),
      frequency: "monthly",
      periodDays: 30,
      priority: 1,
      autoRollover: true,
      needsFundingThisPeriod: true, // Should be funded
      paymentSchedule: {
        frequency: "monthly",
        dayOfMonth: 28,
        minFundingPercent: 100,
      },
    },
  });
  console.log("🏠 Step 2: Created Rent bill");
  console.log(`   Amount: $1,500 | Due: Dec 28, 2025`);
  console.log(`   Status: needsFundingThisPeriod = true\n`);
  
  // Step 3: Fund the rent (simulate payday)
  const incomeId = randomUUID();
  await prisma.incomeEvent.create({
    data: {
      id: incomeId,
      userId,
      amountCents: 150000n, // $1,500
      postedAt: new Date("2025-12-17"),
      isScheduledIncome: true,
    },
  });
  
  await prisma.fixedPlan.update({
    where: { id: rentId },
    data: {
      fundedCents: 150000n,
      currentFundedCents: 150000n,
      needsFundingThisPeriod: false, // Fully funded, no longer needs funding
    },
  });
  
  await prisma.allocation.create({
    data: {
      userId,
      kind: "fixed",
      toId: rentId,
      amountCents: 150000n,
      incomeId,
    },
  });
  
  console.log("💰 Step 3: Funded rent with Dec 17 paycheck");
  console.log(`   Funded: $1,500 / $1,500 (100%)`);
  console.log(`   Status: needsFundingThisPeriod = false\n`);
  
  console.log("=" .repeat(70));
  console.log("\n🎯 TEST SCENARIOS:\n");
  
  console.log("📍 SCENARIO A: User opts for EARLY FUNDING");
  console.log("-".repeat(70));
  console.log("1. User sees modal: 'Start Funding Early?'");
  console.log("2. User clicks: 'Yes, Start Now'");
  console.log("3. API call: PATCH /fixed-plans/{rentId}/early-funding");
  console.log("   Body: { enableEarlyFunding: true }");
  console.log("4. Database: needsFundingThisPeriod = true");
  console.log("5. Next paycheck (Dec 20): Rent gets funded ✅");
  console.log("");
  
  console.log("📍 SCENARIO B: User opts to WAIT");
  console.log("-".repeat(70));
  console.log("1. User sees modal: 'Start Funding Early?'");
  console.log("2. User clicks: 'Wait Until Rollover'");
  console.log("3. No API call made");
  console.log("4. Database: needsFundingThisPeriod = false (unchanged)");
  console.log("5. Next paycheck (Dec 20): Rent NOT funded ❌");
  console.log("6. Jan 28 rollover: needsFundingThisPeriod = true");
  console.log("7. Paycheck after Jan 28: Rent gets funded ✅");
  console.log("");
  
  console.log("=" .repeat(70));
  console.log("\n🧪 MANUAL TESTING STEPS:\n");
  
  console.log("1️⃣  Login as: " + email);
  console.log("2️⃣  Go to Spend page");
  console.log("3️⃣  Select 'Pay Fixed Expense'");
  console.log("4️⃣  Select 'Rent' plan");
  console.log("5️⃣  Enter amount: $1,500");
  console.log("6️⃣  Click 'Record'");
  console.log("7️⃣  Modal should appear: 'Start Funding Early?'");
  console.log("8️⃣  Test both buttons:\n");
  
  console.log("   Option A: Click 'Yes, Start Now'");
  console.log("   → Check DB: needsFundingThisPeriod should be TRUE");
  console.log("   → Add income: $1,500 on Dec 20");
  console.log("   → Verify: Rent receives allocation\n");
  
  console.log("   Option B: Click 'Wait Until Rollover'");
  console.log("   → Check DB: needsFundingThisPeriod should be FALSE");
  console.log("   → Add income: $1,500 on Dec 20");
  console.log("   → Verify: Rent receives NO allocation");
  console.log("   → Rollover runs Jan 28");
  console.log("   → Add income after Jan 28");
  console.log("   → Verify: Rent receives allocation\n");
  
  console.log("=" .repeat(70));
  console.log("\n📊 DATABASE VERIFICATION COMMANDS:\n");
  
  console.log("-- Check plan status");
  console.log(`SELECT name, "fundedCents", "totalCents", "dueOn", "needsFundingThisPeriod"`);
  console.log(`FROM "FixedPlan" WHERE id = '${rentId}';`);
  console.log("");
  
  console.log("-- Check last allocation");
  console.log(`SELECT kind, "amountCents", "createdAt"`);
  console.log(`FROM "Allocation" WHERE "userId" = '${userId}'`);
  console.log(`ORDER BY "createdAt" DESC LIMIT 5;`);
  console.log("");
  
  console.log("-- Check transactions");
  console.log(`SELECT kind, "amountCents", "occurredAt", note`);
  console.log(`FROM "Transaction" WHERE "userId" = '${userId}'`);
  console.log(`ORDER BY "occurredAt" DESC;`);
  console.log("");
  
  console.log("=" .repeat(70));
  console.log("\n✅ Test user created successfully!");
  console.log(`📧 Email: ${email}`);
  console.log(`🔑 Password: ${password}`);
  console.log(`🆔 User ID: ${userId}`);
  console.log(`🏠 Rent Plan ID: ${rentId}`);
  console.log("");
  console.log("🚀 Ready to test in the UI!");
  console.log("");
}

main()
  .catch((err) => {
    console.error("❌ Error:", err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
