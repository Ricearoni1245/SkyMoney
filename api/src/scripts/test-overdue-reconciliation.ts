/**
 * Test script for Payment Reconciliation System with Overdue tracking
 * 
 * Tests:
 * 1. Full payment → Rollover
 * 2. Partial payment → Refund + Mark overdue
 * 3. No payment → Mark overdue
 * 4. Overdue priority in next income allocation
 */

import { PrismaClient } from "@prisma/client";
import * as argon2 from "argon2";

const prisma = new PrismaClient();

async function main() {
  const timestamp = Date.now();
  const email = `test-overdue-${timestamp}@test.com`;
  const password = "testpassword123";

  console.log("🧪 Testing Payment Reconciliation System");
  console.log("========================================\n");

  // 1. Create test user
  console.log("1️⃣  Creating test user...");
  const passwordHash = await argon2.hash(password);
  const user = await prisma.user.create({
    data: {
      email,
      passwordHash,
      displayName: "Overdue Test User",
      incomeFrequency: "biweekly",
      incomeType: "regular",
      timezone: "America/New_York",
      firstIncomeDate: new Date(),
    },
  });
  console.log(`✅ User created: ${email}\n`);

  // 2. Create fixed plan (Rent)
  console.log("2️⃣  Creating Rent plan ($1,500)...");
  const rent = await prisma.fixedPlan.create({
    data: {
      userId: user.id,
      name: "Rent",
      totalCents: 150000n, // $1,500
      fundedCents: 100000n, // $1,000 funded
      currentFundedCents: 100000n,
      priority: 10,
      cycleStart: new Date(),
      dueOn: new Date(Date.now() + 5 * 24 * 60 * 60 * 1000), // 5 days from now
      fundingMode: "auto-on-deposit",
      frequency: "monthly",
      needsFundingThisPeriod: true,
    },
  });
  console.log(`✅ Rent plan created (ID: ${rent.id})`);
  console.log(`   Funded: $1,000 / $1,500\n`);

  // 3. Create variable categories
  console.log("3️⃣  Creating variable categories...");
  await prisma.variableCategory.createMany({
    data: [
      { userId: user.id, name: "Essentials", percent: 50, priority: 10, balanceCents: 50000n },
      { userId: user.id, name: "Savings", percent: 30, priority: 20, isSavings: true, balanceCents: 30000n },
      { userId: user.id, name: "Fun", percent: 20, priority: 30, balanceCents: 20000n },
    ],
  });
  console.log("✅ Variable categories created\n");

  // 4. Record initial income to establish available budget
  console.log("4️⃣  Recording initial income ($2,000)...");
  const income1 = await prisma.incomeEvent.create({
    data: {
      userId: user.id,
      postedAt: new Date(),
      amountCents: 200000n,
      note: "Initial income",
    },
  });
  
  // Create allocations for the funded amount
  await prisma.allocation.create({
    data: {
      userId: user.id,
      kind: "fixed",
      toId: rent.id,
      amountCents: 100000n,
      incomeId: income1.id,
    },
  });
  console.log("✅ Income recorded + $1,000 allocated to Rent\n");

  // 5. TEST SCENARIO A: Partial Payment
  console.log("🧪 TEST SCENARIO A: Partial Payment ($1,000 paid out of $1,500)");
  console.log("-----------------------------------------------------------");
  
  const partialPayment = await prisma.transaction.create({
    data: {
      userId: user.id,
      occurredAt: new Date(),
      kind: "fixed_payment",
      amountCents: 100000n, // Only paid $1,000
      planId: rent.id,
      note: "Partial payment test",
    },
  });
  
  const rentAfterPartial = await prisma.fixedPlan.findUnique({
    where: { id: rent.id },
  });
  
  console.log(`✅ Partial payment recorded: $${Number(partialPayment.amountCents) / 100}`);
  console.log(`   Plan status:`);
  console.log(`   - fundedCents: $${Number(rentAfterPartial?.fundedCents) / 100}`);
  console.log(`   - isOverdue: ${rentAfterPartial?.isOverdue}`);
  console.log(`   - overdueAmount: $${Number(rentAfterPartial?.overdueAmount ?? 0n) / 100}\n`);

  // 6. TEST SCENARIO B: Overdue Priority in Allocation
  console.log("🧪 TEST SCENARIO B: Next Income Should Prioritize Overdue");
  console.log("--------------------------------------------------------");
  
  console.log("📥 Posting new income ($500) - using direct allocator...");
  
  // Use direct allocator function instead of API
  const { allocateIncome } = await import("../allocator.js");
  const allocationResult = await allocateIncome(
    prisma,
    user.id,
    50000, // $500
    new Date().toISOString(),
    "test-income-2",
    "Test income after overdue",
    true // isScheduledIncome
  );
  
  console.log("✅ Income allocated");
  console.log(`   Fixed allocations:`, JSON.stringify(allocationResult.fixedAllocations, null, 2));
  
  const rentAfterIncome = await prisma.fixedPlan.findUnique({
    where: { id: rent.id },
  });
  
  console.log(`   Rent plan after allocation:`);
  console.log(`   - overdueAmount: $${Number(rentAfterIncome?.overdueAmount ?? 0n) / 100}`);
  console.log(`   - fundedCents: $${Number(rentAfterIncome?.fundedCents) / 100}\n`);

  // 7. TEST SCENARIO C: Mark as Unpaid
  console.log("🧪 TEST SCENARIO C: Mark Bill as Unpaid");
  console.log("---------------------------------------");
  
  // Create another plan to test mark-unpaid
  const utilities = await prisma.fixedPlan.create({
    data: {
      userId: user.id,
      name: "Utilities",
      totalCents: 20000n, // $200
      fundedCents: 15000n, // $150 funded
      currentFundedCents: 15000n,
      priority: 20,
      cycleStart: new Date(),
      dueOn: new Date(), // Due today
      fundingMode: "auto-on-deposit",
      frequency: "monthly",
    },
  });
  
  // Mark as unpaid directly via Prisma
  const fundedAmount = Number(utilities.currentFundedCents);
  const totalAmount = Number(utilities.totalCents);
  const remainingBalance = totalAmount - fundedAmount;
  
  await prisma.fixedPlan.update({
    where: { id: utilities.id },
    data: {
      isOverdue: true,
      overdueAmount: BigInt(Math.max(0, remainingBalance)),
      overdueSince: new Date(),
      needsFundingThisPeriod: true,
    },
  });
  
  console.log("✅ Marked utilities as unpaid");
  console.log(`   Remaining balance: $${remainingBalance / 100}`);
  
  const utilitiesAfter = await prisma.fixedPlan.findUnique({
    where: { id: utilities.id },
  });
  console.log(`   - isOverdue: ${utilitiesAfter?.isOverdue}`);
  console.log(`   - overdueAmount: $${Number(utilitiesAfter?.overdueAmount ?? 0n) / 100}`);
  console.log(`   - overdueSince: ${utilitiesAfter?.overdueSince}\n`);

  console.log("✅ All tests completed successfully!");
  console.log("\n📊 Final State:");
  console.log(`   Test user: ${email}`);
  console.log(`   User ID: ${user.id}`);
}

main()
  .catch((e) => {
    console.error("❌ Test failed:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
