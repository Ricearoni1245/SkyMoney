import { PrismaClient } from "@prisma/client";
import * as argon2 from "argon2";

const prisma = new PrismaClient();

async function setupFrontendTestUser() {
  console.log("\n🔧 Setting up frontend test user...\n");

  const email = "test@skymoney.com";
  const password = "password123";
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  // Delete existing test user if exists
  await prisma.user.deleteMany({
    where: { email },
  });

  // Hash password
  const passwordHash = await argon2.hash(password);

  // Create user
  const user = await prisma.user.create({
    data: {
      email,
      passwordHash,
      displayName: "Test User",
      incomeType: "regular",
      incomeFrequency: "biweekly",
      totalBudgetCents: 200000n, // $2,000
      firstIncomeDate: today,
      timezone: "America/New_York",
    },
  });

  console.log(`✅ Created user: ${user.email}`);
  console.log(`   User ID: ${user.id}`);
  console.log(`   Password: ${password}\n`);

  // Create variable categories
  const savings = await prisma.variableCategory.create({
    data: {
      userId: user.id,
      name: "Savings",
      percent: 30,
      balanceCents: 60000n, // $600
      isSavings: true,
      priority: 1,
    },
  });

  const groceries = await prisma.variableCategory.create({
    data: {
      userId: user.id,
      name: "Groceries",
      percent: 40,
      balanceCents: 80000n, // $800
      isSavings: false,
      priority: 2,
    },
  });

  const entertainment = await prisma.variableCategory.create({
    data: {
      userId: user.id,
      name: "Entertainment",
      percent: 30,
      balanceCents: 60000n, // $600
      isSavings: false,
      priority: 3,
    },
  });

  console.log(`✅ Created variable categories:`);
  console.log(`   - Savings: 30% ($600 balance)`);
  console.log(`   - Groceries: 40% ($800 balance)`);
  console.log(`   - Entertainment: 30% ($600 balance)\n`);

  // Create fixed plans

  // Scenario 1: Rent - DUE TODAY, fully funded (test payment reconciliation)
  const dueToday = new Date(today);
  const rent = await prisma.fixedPlan.create({
    data: {
      userId: user.id,
      name: "Rent",
      totalCents: 150000n, // $1,500
      fundedCents: 150000n, // Fully funded
      currentFundedCents: 150000n,
      dueOn: dueToday,
      frequency: "monthly",
      autoPayEnabled: false,
      needsFundingThisPeriod: false,
      priority: 10,
      cycleStart: new Date(),
    },
  });

  console.log(`✅ Created Rent plan:`);
  console.log(`   - Total: $1,500`);
  console.log(`   - Funded: $1,500 (100%)`);
  console.log(`   - Due: TODAY (${dueToday.toDateString()})`);
  console.log(`   - Status: Ready for payment reconciliation!\n`);

  // Scenario 2: Car Insurance - DUE TODAY, partially funded (test final funding attempt)
  const carInsurance = await prisma.fixedPlan.create({
    data: {
      userId: user.id,
      name: "Car Insurance",
      totalCents: 40000n, // $400
      fundedCents: 25000n, // $250 funded
      currentFundedCents: 25000n,
      dueOn: dueToday,
      frequency: "monthly",
      autoPayEnabled: false,
      needsFundingThisPeriod: false,
      priority: 20,
      cycleStart: new Date(),
    },
  });

  console.log(`✅ Created Car Insurance plan:`);
  console.log(`   - Total: $400`);
  console.log(`   - Funded: $250 (62.5%)`);
  console.log(`   - Due: TODAY (${dueToday.toDateString()})`);
  console.log(`   - Status: Will test final funding attempt!\n`);

  // Scenario 3: Phone Bill - Not due yet, partially funded
  const nextWeek = new Date(today);
  nextWeek.setDate(nextWeek.getDate() + 7);
  const phoneBill = await prisma.fixedPlan.create({
    data: {
      userId: user.id,
      name: "Phone Bill",
      totalCents: 8000n, // $80
      fundedCents: 5000n, // $50 funded
      currentFundedCents: 5000n,
      dueOn: nextWeek,
      frequency: "monthly",
      autoPayEnabled: false,
      needsFundingThisPeriod: true,
      priority: 30,
      cycleStart: new Date(),
    },
  });

  console.log(`✅ Created Phone Bill plan:`);
  console.log(`   - Total: $80`);
  console.log(`   - Funded: $50 (62.5%)`);
  console.log(`   - Due: Next week (${nextWeek.toDateString()})\n`);

  // Create income event and allocations
  const incomeEvent = await prisma.incomeEvent.create({
    data: {
      userId: user.id,
      amountCents: 200000n, // $2,000
      postedAt: new Date(today.getTime() - 2 * 24 * 60 * 60 * 1000), // 2 days ago
      isScheduledIncome: true,
    },
  });

  console.log(`✅ Created income event:`);
  console.log(`   - Amount: $2,000`);
  console.log(`   - Posted: 2 days ago\n`);

  // Create allocations (showing where the money went)
  await prisma.allocation.create({
    data: {
      userId: user.id,
      kind: "fixed",
      toId: rent.id,
      amountCents: 150000n,
      incomeId: incomeEvent.id,
    },
  });

  await prisma.allocation.create({
    data: {
      userId: user.id,
      kind: "fixed",
      toId: carInsurance.id,
      amountCents: 25000n,
      incomeId: incomeEvent.id,
    },
  });

  await prisma.allocation.create({
    data: {
      userId: user.id,
      kind: "fixed",
      toId: phoneBill.id,
      amountCents: 5000n,
      incomeId: incomeEvent.id,
    },
  });

  await prisma.allocation.create({
    data: {
      userId: user.id,
      kind: "variable",
      toId: savings.id,
      amountCents: 6000n,
      incomeId: incomeEvent.id,
    },
  });

  await prisma.allocation.create({
    data: {
      userId: user.id,
      kind: "variable",
      toId: groceries.id,
      amountCents: 8000n,
      incomeId: incomeEvent.id,
    },
  });

  await prisma.allocation.create({
    data: {
      userId: user.id,
      kind: "variable",
      toId: entertainment.id,
      amountCents: 6000n,
      incomeId: incomeEvent.id,
    },
  });

  console.log(`✅ Created allocations (total $2,000 distributed)\n`);

  // Calculate available budget
  const totalIncome = 200000;
  const totalAllocated = 150000 + 25000 + 5000 + 6000 + 8000 + 6000;
  const availableBudget = totalIncome - totalAllocated;

  console.log(`📊 Budget Summary:`);
  console.log(`   - Total Income: $2,000`);
  console.log(`   - Total Allocated: $${totalAllocated / 100}`);
  console.log(`   - Available Budget: $${availableBudget / 100}\n`);

  console.log(`🎯 TEST SCENARIOS:\n`);
  console.log(`1️⃣ RENT - Payment Reconciliation Modal:`);
  console.log(`   - Navigate to Dashboard`);
  console.log(`   - Should see "Rent" with 100% funded, due TODAY`);
  console.log(`   - Modal should ask: "Was the full amount ($1,500) paid?"`);
  console.log(`   - Test: Click "Yes, Full Amount" → Should create transaction & rollover\n`);

  console.log(`2️⃣ CAR INSURANCE - Attempt Final Funding:`);
  console.log(`   - Should see "Car Insurance" with 62.5% funded, due TODAY`);
  console.log(`   - Modal should attempt to fund from available budget first`);
  console.log(`   - Available: $0, Needed: $150`);
  console.log(`   - Should mark as OVERDUE with $150 remaining`);
  console.log(`   - Modal should show: "Could not fully fund. $250/$400 funded."`);
  console.log(`   - Test: Click "Partial: $100" → Should refund $150 to available\n`);

  console.log(`3️⃣ PHONE BILL - Regular funding:`);
  console.log(`   - Due next week (not yet showing payment modal)`);
  console.log(`   - Add income to test allocation to overdue bills\n`);

  console.log(`📧 LOGIN CREDENTIALS:`);
  console.log(`   Email: ${email}`);
  console.log(`   Password: ${password}\n`);

  console.log(`🌐 Frontend URL: http://localhost:5174\n`);

  await prisma.$disconnect();
}

setupFrontendTestUser()
  .catch((e) => {
    console.error("❌ Error:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
