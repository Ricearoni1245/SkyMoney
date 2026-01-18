/**
 * Test script for attempt-final-funding endpoint
 * 
 * This tests the logic that runs when a payment modal opens:
 * 1. If bill not fully funded -> attempts to pull from available budget
 * 2. If available budget can cover -> fully funds it
 * 3. If available budget insufficient -> takes all available, marks overdue
 */

import { PrismaClient } from "@prisma/client";
import { allocateIncome } from "../allocator.js";

const prisma = new PrismaClient();

async function main() {
  const testEmail = `test-final-funding-${Date.now()}@test.com`;
  console.log(`\n🧪 Testing attempt-final-funding endpoint with user: ${testEmail}\n`);

  // 1. Create test user
  const user = await prisma.user.create({
    data: {
      email: testEmail,
      displayName: "Test Final Funding",
      incomeType: "regular",
      incomeFrequency: "biweekly",
      timezone: "America/New_York",
    },
  });
  console.log(`✅ Created test user: ${user.id}`);

  // 2. Create variable categories (for available budget calculation)
  await prisma.variableCategory.createMany({
    data: [
      { userId: user.id, name: "Essentials", percent: 50, priority: 10, isSavings: false, balanceCents: 0n },
      { userId: user.id, name: "Savings", percent: 30, priority: 20, isSavings: true, balanceCents: 0n },
      { userId: user.id, name: "Fun", percent: 20, priority: 30, isSavings: false, balanceCents: 0n },
    ],
  });
  console.log(`✅ Created variable categories`);

  // 3. Create test rent plan ($1,500, due tomorrow)
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  tomorrow.setUTCHours(0, 0, 0, 0);

  const rentPlan = await prisma.fixedPlan.create({
    data: {
      userId: user.id,
      name: "Rent",
      totalCents: 150000n, // $1,500
      fundedCents: 100000n, // $1,000 already funded
      currentFundedCents: 100000n,
      priority: 10,
      cycleStart: new Date(),
      dueOn: tomorrow,
      fundingMode: "auto-on-deposit",
      needsFundingThisPeriod: true,
    },
  });
  console.log(`✅ Created rent plan: $1,500 total, $1,000 funded, $500 remaining`);

  // 4. Add initial income to simulate funded amount
  await prisma.incomeEvent.create({
    data: {
      userId: user.id,
      amountCents: 200000n, // $2,000 income
      postedAt: new Date(),
    },
  });

  // Allocate to rent to simulate the $1,000 funded
  await prisma.allocation.create({
    data: {
      userId: user.id,
      kind: "fixed",
      toId: rentPlan.id,
      amountCents: 100000n, // $1,000 to rent
    },
  });

  // Allocate rest to variable categories to simulate spending/allocation
  const essentials = await prisma.variableCategory.findFirst({ where: { userId: user.id, name: "Essentials" } });
  await prisma.allocation.create({
    data: {
      userId: user.id,
      kind: "variable",
      toId: essentials!.id,
      amountCents: 70000n, // $700
    },
  });

  console.log(`✅ Created income event: $2,000`);
  console.log(`   Allocated: $1,000 to rent, $700 to essentials`);
  console.log(`   Available budget: $300\n`);

  // 5. TEST CASE 1: Available budget ($300) < Remaining ($500)
  console.log("📋 TEST CASE 1: Partial funding from available budget");
  console.log("   Remaining needed: $500");
  console.log("   Available budget: $300");
  console.log("   Expected: Take all $300, mark overdue with $200\n");

  const response1 = await fetch(`http://localhost:8080/api/fixed-plans/${rentPlan.id}/attempt-final-funding`, {
    method: "POST",
    headers: {
      "x-user-id": user.id,
      "Content-Type": "application/json",
    },
  });

  const result1 = await response1.json();
  console.log("Response:", JSON.stringify(result1, null, 2));

  if (result1.status === "overdue" && result1.fundedCents === 130000 && result1.overdueAmount === 20000) {
    console.log("✅ TEST 1 PASSED: Correctly funded $300 and marked $200 overdue\n");
  } else {
    console.log("❌ TEST 1 FAILED: Unexpected result\n");
  }

  // 6. TEST CASE 2: Available budget can fully fund
  // Add more income to create sufficient available budget
  await prisma.incomeEvent.create({
    data: {
      userId: user.id,
      amountCents: 50000n, // $500 more income
      postedAt: new Date(),
    },
  });
  console.log(`💰 Added $500 more income`);
  console.log(`   New available budget: $500`);
  console.log(`   Remaining on rent: $200 (overdue)\n`);

  console.log("📋 TEST CASE 2: Full funding from available budget");
  console.log("   Remaining needed: $200");
  console.log("   Available budget: $500");
  console.log("   Expected: Fund full $200, clear overdue\n");

  const response2 = await fetch(`http://localhost:8080/api/fixed-plans/${rentPlan.id}/attempt-final-funding`, {
    method: "POST",
    headers: {
      "x-user-id": user.id,
      "Content-Type": "application/json",
    },
  });

  const result2 = await response2.json();
  console.log("Response:", JSON.stringify(result2, null, 2));

  if (result2.status === "fully_funded" && result2.fundedCents === 150000 && result2.isOverdue === false) {
    console.log("✅ TEST 2 PASSED: Correctly fully funded and cleared overdue\n");
  } else {
    console.log("❌ TEST 2 FAILED: Unexpected result\n");
  }

  // 7. TEST CASE 3: Already fully funded
  console.log("📋 TEST CASE 3: Already fully funded");
  console.log("   Expected: No changes, return fully_funded status\n");

  const response3 = await fetch(`http://localhost:8080/api/fixed-plans/${rentPlan.id}/attempt-final-funding`, {
    method: "POST",
    headers: {
      "x-user-id": user.id,
      "Content-Type": "application/json",
    },
  });

  const result3 = await response3.json();
  console.log("Response:", JSON.stringify(result3, null, 2));

  if (result3.status === "fully_funded" && result3.fundedCents === 150000) {
    console.log("✅ TEST 3 PASSED: Correctly identified as fully funded\n");
  } else {
    console.log("❌ TEST 3 FAILED: Unexpected result\n");
  }

  console.log("\n🎉 All tests completed!");
  console.log(`\nTest user: ${testEmail}`);
  console.log(`User ID: ${user.id}`);
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
