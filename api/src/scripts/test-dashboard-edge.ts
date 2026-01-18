#!/usr/bin/env tsx
import { PrismaClient } from "@prisma/client";
import * as argon2 from "argon2";
import { addDays, startOfDay } from "date-fns";

const prisma = new PrismaClient();
const PASSWORD = "password";

type Scenario = {
  name: string;
  timezone: string;
  incomeFrequency: "weekly" | "biweekly" | "monthly";
  firstIncomeDate: Date;
  incomeCents: number;
  variableCats: Array<{ name: string; percent: number; isSavings?: boolean }>;
  fixedPlans: Array<{
    name: string;
    totalCents: number;
    fundedCents: number;
    dueOn: Date;
    frequency: "monthly" | "weekly" | "biweekly";
    autoPayEnabled?: boolean;
    paymentSchedule?: Record<string, any>;
    isOverdue?: boolean;
    overdueAmount?: number;
    overdueSince?: Date | null;
  }>;
};

function zonedStartOfDay(date: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const getPart = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  const year = Number(getPart("year"));
  const month = Number(getPart("month"));
  const day = Number(getPart("day"));
  const utcMidnight = new Date(Date.UTC(year, month - 1, day, 0, 0, 0));
  const tzDateStr = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour12: false,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).format(utcMidnight);
  const [mdy, hms] = tzDateStr.split(", ");
  const [mm, dd, yyyy] = mdy.split("/");
  const [hh, mi, ss] = hms.split(":");
  const tzAsUtc = Date.UTC(Number(yyyy), Number(mm) - 1, Number(dd), Number(hh), Number(mi), Number(ss));
  const offsetMs = tzAsUtc - utcMidnight.getTime();
  return new Date(utcMidnight.getTime() - offsetMs);
}

async function createScenario(s: Scenario) {
  const timestamp = Date.now();
  const email = `test-dashboard-${s.name.toLowerCase().replace(/\s+/g, "-")}-${timestamp}@test.com`;
  const hashed = await argon2.hash(PASSWORD);

  const user = await prisma.user.create({
    data: {
      email,
      passwordHash: hashed,
      timezone: s.timezone,
      incomeType: "regular",
      incomeFrequency: s.incomeFrequency,
      firstIncomeDate: s.firstIncomeDate,
      totalBudgetCents: BigInt(0),
    },
  });

  const cats = [];
  for (const cat of s.variableCats) {
    const created = await prisma.variableCategory.create({
      data: {
        userId: user.id,
        name: cat.name,
        percent: cat.percent,
        isSavings: !!cat.isSavings,
        balanceCents: 0n,
      },
    });
    cats.push(created);
  }

  // Seed income and allocate to variable balances
  await prisma.incomeEvent.create({
    data: {
      userId: user.id,
      amountCents: BigInt(s.incomeCents),
      postedAt: startOfDay(new Date()),
      note: "Seed income",
    },
  });

  const catTotalPercent = s.variableCats.reduce((sum, c) => sum + c.percent, 0);
  for (const cat of cats) {
    const percent = s.variableCats.find((c) => c.name === cat.name)?.percent ?? 0;
    const share = Math.floor((s.incomeCents * percent) / catTotalPercent);
    await prisma.allocation.create({
      data: {
        userId: user.id,
        kind: "variable",
        toId: cat.id,
        amountCents: BigInt(share),
      },
    });
    await prisma.variableCategory.update({
      where: { id: cat.id },
      data: { balanceCents: BigInt(share) },
    });
  }

  for (const plan of s.fixedPlans) {
    await prisma.fixedPlan.create({
      data: {
        userId: user.id,
        name: plan.name,
        totalCents: BigInt(plan.totalCents),
        fundedCents: BigInt(plan.fundedCents),
        currentFundedCents: BigInt(plan.fundedCents),
        cycleStart: startOfDay(new Date()),
        dueOn: plan.dueOn,
        frequency: plan.frequency,
        autoPayEnabled: plan.autoPayEnabled ?? true,
        paymentSchedule: plan.paymentSchedule ?? { frequency: plan.frequency, minFundingPercent: 100 },
        isOverdue: plan.isOverdue ?? false,
        overdueAmount: BigInt(plan.overdueAmount ?? 0),
        overdueSince: plan.overdueSince ?? null,
        needsFundingThisPeriod: true,
      },
    });
  }

  return { user, email };
}

async function main() {
  const today = startOfDay(new Date());
  const tomorrow = addDays(today, 1);
  const laToday = zonedStartOfDay(new Date(), "America/Los_Angeles");

  const scenarios: Scenario[] = [
    {
      name: "Multi Due Same Day",
      timezone: "America/Chicago",
      incomeFrequency: "weekly",
      firstIncomeDate: tomorrow,
      incomeCents: 150000,
      variableCats: [
        { name: "Savings", percent: 30, isSavings: true },
        { name: "Food", percent: 40 },
        { name: "Misc", percent: 30 },
      ],
      fixedPlans: [
        { name: "Rent", totalCents: 120000, fundedCents: 0, dueOn: today, frequency: "monthly" },
        { name: "Phone", totalCents: 8000, fundedCents: 0, dueOn: today, frequency: "monthly" },
      ],
    },
    {
      name: "Due+Overdue",
      timezone: "America/Chicago",
      incomeFrequency: "biweekly",
      firstIncomeDate: tomorrow,
      incomeCents: 80000,
      variableCats: [
        { name: "Savings", percent: 20, isSavings: true },
        { name: "Food", percent: 50 },
        { name: "Gas", percent: 30 },
      ],
      fixedPlans: [
        {
          name: "Insurance",
          totalCents: 50000,
          fundedCents: 20000,
          dueOn: addDays(today, -2),
          frequency: "monthly",
          isOverdue: true,
          overdueAmount: 30000,
          overdueSince: addDays(today, -2),
        },
        {
          name: "Utilities",
          totalCents: 10000,
          fundedCents: 0,
          dueOn: today,
          frequency: "monthly",
        },
      ],
    },
    {
      name: "Income+Due Same Day",
      timezone: "America/Los_Angeles",
      incomeFrequency: "weekly",
      firstIncomeDate: laToday,
      incomeCents: 120000,
      variableCats: [
        { name: "Savings", percent: 30, isSavings: true },
        { name: "Food", percent: 40 },
        { name: "Misc", percent: 30 },
      ],
      fixedPlans: [
        { name: "Car", totalCents: 40000, fundedCents: 0, dueOn: laToday, frequency: "monthly" },
      ],
    },
    {
      name: "Fully Funded Due",
      timezone: "America/Chicago",
      incomeFrequency: "biweekly",
      firstIncomeDate: tomorrow,
      incomeCents: 60000,
      variableCats: [
        { name: "Savings", percent: 20, isSavings: true },
        { name: "Food", percent: 40 },
        { name: "Misc", percent: 40 },
      ],
      fixedPlans: [
        { name: "Internet", totalCents: 12000, fundedCents: 12000, dueOn: today, frequency: "monthly" },
      ],
    },
    {
      name: "Partial Available",
      timezone: "America/New_York",
      incomeFrequency: "weekly",
      firstIncomeDate: tomorrow,
      incomeCents: 20000,
      variableCats: [
        { name: "Savings", percent: 20, isSavings: true },
        { name: "Food", percent: 50 },
        { name: "Gas", percent: 30 },
      ],
      fixedPlans: [
        { name: "Subscription", totalCents: 25000, fundedCents: 0, dueOn: today, frequency: "monthly" },
      ],
    },
  ];

  console.log("\n=== Dashboard Edge Test Setup ===\n");

  for (const scenario of scenarios) {
    const { user, email } = await createScenario(scenario);
    console.log(`Scenario: ${scenario.name}`);
    console.log(`  Email: ${email}`);
    console.log(`  Password: ${PASSWORD}`);
    console.log(`  User ID: ${user.id}`);
    console.log(`  Timezone: ${scenario.timezone}`);
    console.log(`  Income: regular ${scenario.incomeFrequency}`);
    console.log("");
  }

  console.log("Use these users to validate dashboard edge flows.");
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
