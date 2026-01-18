#!/usr/bin/env tsx
import { PrismaClient } from "@prisma/client";
import * as argon2 from "argon2";
import { addDays, startOfDay } from "date-fns";

const prisma = new PrismaClient();

async function main() {
  console.log("\n=== 🧪 Payment Flow Test Setup ===\n");

  const timestamp = Date.now();
  const email = `test-payment-flow-${timestamp}@test.com`;
  const password = "password";
  const hashedPassword = await argon2.hash(password);

  // Calculate dates
  const today = startOfDay(new Date());
  const nextPayday = addDays(today, 3); // Dec 20
  const rentDue = addDays(today, 11); // Dec 28

  console.log("📝 Step 1: Creating test user...");
  const user = await prisma.user.create({
    data: {
      email,
      passwordHash: hashedPassword,
      timezone: "America/Los_Angeles",
      incomeType: "regular",
      incomeFrequency: "biweekly",
      firstIncomeDate: nextPayday.toISOString(),
      totalBudgetCents: 300000, // $3,000 total budget
    },
  });
  console.log(`✅ Created user: ${email} (${user.id})`);
  console.log(`   Total Budget: $3,000 | Next payday: ${nextPayday.toLocaleDateString()}\n`);

  console.log("💾 Step 2: Creating budget categories...");
  
  // Create variable categories
  const savingsCategory = await prisma.variableCategory.create({
    data: {
      userId: user.id,
      name: "Savings",
      percent: 20,
      isSavings: true,
    },
  });

  const groceriesCategory = await prisma.variableCategory.create({
    data: {
      userId: user.id,
      name: "Groceries",
      percent: 50,
      isSavings: false,
    },
  });

  const entertainmentCategory = await prisma.variableCategory.create({
    data: {
      userId: user.id,
      name: "Entertainment",
      percent: 30,
      isSavings: false,
    },
  });

  console.log(`✅ Created 3 variable categories`);
  console.log(`   - Savings: 20%`);
  console.log(`   - Groceries: 50%`);
  console.log(`   - Entertainment: 30%\n`);

  console.log("🏠 Step 3: Creating fixed expense (Rent)...");
  const rentPlan = await prisma.fixedPlan.create({
    data: {
      userId: user.id,
      name: "Rent",
      totalCents: 150000, // $1,500
      fundedCents: 75000, // $750 (50% funded)
      cycleStart: today.toISOString(),
      dueOn: rentDue.toISOString(),
      frequency: "monthly",
      needsFundingThisPeriod: true,
    },
  });
  console.log(`✅ Created Rent bill`);
  console.log(`   Amount: $1,500 | Funded: $750 (50%)`);
  console.log(`   Due: ${rentDue.toLocaleDateString()}`);
  console.log(`   Status: needsFundingThisPeriod = true\n`);

  console.log("💰 Step 4: Adding income to create available budget...");
  
  // Add income event (not transaction - backend checks IncomeEvent table!)
  const incomeAmount = 200000; // $2,000
  await prisma.incomeEvent.create({
    data: {
      userId: user.id,
      amountCents: incomeAmount,
      postedAt: today,
      note: "Test paycheck",
    },
  });

  // Calculate allocations (simplified - in real flow this is done by allocator)
  // Rent needs $750 more, gets funded
  // Variable gets: $2,000 - $750 = $1,250
  
  await prisma.allocation.create({
    data: {
      userId: user.id,
      kind: "fixed",
      toId: rentPlan.id,
      amountCents: 75000, // Fund the remaining $750
    },
  });

  await prisma.fixedPlan.update({
    where: { id: rentPlan.id },
    data: { 
      fundedCents: 150000, // Now 100% funded
      currentFundedCents: 150000, // Dashboard reads from this
    },
  });

  // Variable allocation: $1,250
  const variableAmount = 125000;
  const savingsAmount = Math.floor(variableAmount * 0.20); // $250
  const groceriesAmount = Math.floor(variableAmount * 0.50); // $625
  const entertainmentAmount = Math.floor(variableAmount * 0.30); // $375
  
  await prisma.allocation.create({
    data: {
      userId: user.id,
      kind: "variable",
      toId: savingsCategory.id,
      amountCents: savingsAmount,
    },
  });

  await prisma.allocation.create({
    data: {
      userId: user.id,
      kind: "variable",
      toId: groceriesCategory.id,
      amountCents: groceriesAmount,
    },
  });

  await prisma.allocation.create({
    data: {
      userId: user.id,
      kind: "variable",
      toId: entertainmentCategory.id,
      amountCents: entertainmentAmount,
    },
  });

  // Update variable category balances (dashboard reads from these)
  await prisma.variableCategory.update({
    where: { id: savingsCategory.id },
    data: { balanceCents: savingsAmount },
  });

  await prisma.variableCategory.update({
    where: { id: groceriesCategory.id },
    data: { balanceCents: groceriesAmount },
  });

  await prisma.variableCategory.update({
    where: { id: entertainmentCategory.id },
    data: { balanceCents: entertainmentAmount },
  });

  console.log(`✅ Recorded income: $${(incomeAmount / 100).toFixed(2)}`);
  console.log(`   Rent funded: +$750 → 100% complete`);
  console.log(`   Variable budget: $1,250`);
  console.log(`     - Savings: $250 (20%)`);
  console.log(`     - Groceries: $625 (50%)`);
  console.log(`     - Entertainment: $375 (30%)\n`);

  console.log("======================================================================\n");
  console.log("🎯 TEST SCENARIOS:\n");

  console.log("📍 SCENARIO 1: Pay Rent from fundedCents + available");
  console.log("----------------------------------------------------------------------");
  console.log("Current state:");
  console.log("  - Rent: $1,500 total, $1,500 funded (100%)");
  console.log("  - Available budget: $1,250 (all in variable categories)");
  console.log("");
  console.log("Action: Pay Rent $1,500");
  console.log("Expected behavior:");
  console.log("  ✅ Takes $1,500 from fundedCents");
  console.log("  ✅ Takes $0 from available");
  console.log("  ✅ Modal appears: 'Start funding early?'");
  console.log("  ✅ No confirmation needed (not depleting variable)\n");

  console.log("📍 SCENARIO 2: Pay more than funded (triggers confirmation)");
  console.log("----------------------------------------------------------------------");
  console.log("Setup: Reset rent to $500 funded");
  console.log("");
  console.log("Action: Pay Rent $1,500");
  console.log("Expected behavior:");
  console.log("  ✅ Takes $500 from fundedCents");
  console.log("  ✅ Needs $1,000 from available ($1,250 total)");
  console.log("  ⚠️  Would deplete 80% of variable balance");
  console.log("  ⚠️  CONFIRMATION_REQUIRED modal appears");
  console.log("  ✅ User confirms → payment succeeds");
  console.log("  ✅ Negative allocation tracks -$1,000 from variable\n");

  console.log("📍 SCENARIO 3: Add income that brings bill to 100%");
  console.log("----------------------------------------------------------------------");
  console.log("Setup: Create new bill '$400 Car Insurance' with $0 funded");
  console.log("");
  console.log("Action: Record income $500");
  console.log("Expected behavior:");
  console.log("  ✅ Allocator funds Car Insurance: $400");
  console.log("  ✅ Bill reaches 100% funded");
  console.log("  ✅ Modal appears: 'Start funding early for Car Insurance?'");
  console.log("  ✅ Remaining $100 goes to variable\n");

  // Create the car insurance bill for testing scenario 3
  console.log("🚗 Creating Car Insurance bill for Scenario 3...");
  const carInsurance = await prisma.fixedPlan.create({
    data: {
      userId: user.id,
      name: "Car Insurance",
      totalCents: 40000, // $400
      fundedCents: 0,
      cycleStart: today.toISOString(),
      dueOn: addDays(today, 15).toISOString(),
      frequency: "monthly",
      needsFundingThisPeriod: true,
    },
  });
  console.log(`✅ Created Car Insurance: $400, $0 funded\n`);

  console.log("======================================================================\n");
  console.log("🧪 MANUAL TESTING INSTRUCTIONS:\n");

  console.log("1️⃣  Login at http://localhost:5174");
  console.log(`    Email: ${email}`);
  console.log(`    Password: ${password}\n`);

  console.log("2️⃣  SCENARIO 1: Test normal payment");
  console.log("    → Go to Spend page");
  console.log("    → Pay 'Rent' $1,500");
  console.log("    → Should see early funding modal only (no warning)\n");

  console.log("3️⃣  SCENARIO 2: Test confirmation modal");
  console.log("    → First, manually reset rent funded amount to $500:");
  console.log(`       UPDATE "FixedPlan" SET "fundedCents" = 50000 WHERE id = '${rentPlan.id}';`);
  console.log("    → Pay 'Rent' $1,500");
  console.log("    → Should see CONFIRMATION modal first");
  console.log("    → Confirm payment");
  console.log("    → Then see early funding modal\n");

  console.log("4️⃣  SCENARIO 3: Test income modal");
  console.log("    → Go to Income page");
  console.log("    → Record income $500");
  console.log("    → Should see early funding modal for 'Car Insurance'\n");

  console.log("======================================================================\n");
  console.log("📊 DATABASE VERIFICATION:\n");

  console.log("-- Check rent status");
  console.log(`SELECT name, "fundedCents", "totalCents", "needsFundingThisPeriod"`);
  console.log(`FROM "FixedPlan" WHERE id = '${rentPlan.id}';\n`);

  console.log("-- Check available budget (should decrease after payment from available)");
  console.log(`SELECT kind, "categoryId", "amountCents"`);
  console.log(`FROM "Allocation" WHERE "userId" = '${user.id}'`);
  console.log(`ORDER BY "createdAt" DESC LIMIT 10;\n`);

  console.log("-- Check transactions");
  console.log(`SELECT kind, "amountCents", "planId", note`);
  console.log(`FROM "Transaction" WHERE "userId" = '${user.id}'`);
  console.log(`ORDER BY "occurredAt" DESC;\n`);

  console.log("======================================================================\n");
  console.log("✅ Test user created successfully!");
  console.log(`📧 Email: ${email}`);
  console.log(`🔑 Password: ${password}`);
  console.log(`🆔 User ID: ${user.id}`);
  console.log(`🏠 Rent ID: ${rentPlan.id}`);
  console.log(`🚗 Car Insurance ID: ${carInsurance.id}`);
  console.log("\n🚀 Ready to test all payment scenarios!\n");
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
