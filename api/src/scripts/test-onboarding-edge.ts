#!/usr/bin/env tsx
import { PrismaClient } from "@prisma/client";
import * as argon2 from "argon2";
import { addDays, startOfDay } from "date-fns";

const prisma = new PrismaClient();

const PASSWORD = "password";

type Scenario = {
  name: string;
  timezone: string;
  incomeType: "regular" | "irregular";
  incomeFrequency: "weekly" | "biweekly" | "monthly" | null;
  firstIncomeDate: Date | null;
  fixedPlans: Array<{
    name: string;
    totalCents: number;
    dueOn: Date;
    frequency?: "weekly" | "biweekly" | "monthly" | "one-time";
    autoPayEnabled?: boolean;
    paymentSchedule?: Record<string, any> | null;
  }>;
  variableCategories: Array<{
    name: string;
    percent: number;
    isSavings?: boolean;
  }>;
};

async function createScenario(s: Scenario) {
  const timestamp = Date.now();
  const email = `test-onboarding-${s.name.toLowerCase().replace(/\s+/g, "-")}-${timestamp}@test.com`;
  const hashed = await argon2.hash(PASSWORD);

  const user = await prisma.user.create({
    data: {
      email,
      passwordHash: hashed,
      timezone: s.timezone,
      incomeType: s.incomeType,
      incomeFrequency: s.incomeFrequency ?? undefined,
      firstIncomeDate: s.firstIncomeDate ?? undefined,
      totalBudgetCents: 100000, // $1,000 placeholder
    },
  });

  for (const cat of s.variableCategories) {
    await prisma.variableCategory.create({
      data: {
        userId: user.id,
        name: cat.name,
        percent: cat.percent,
        isSavings: !!cat.isSavings,
      },
    });
  }

  for (const plan of s.fixedPlans) {
    await prisma.fixedPlan.create({
      data: {
        userId: user.id,
        name: plan.name,
        totalCents: plan.totalCents,
        fundedCents: 0,
        currentFundedCents: 0,
        cycleStart: new Date().toISOString(),
        dueOn: plan.dueOn.toISOString(),
        frequency: plan.frequency ?? null,
        autoPayEnabled: !!plan.autoPayEnabled,
        paymentSchedule: plan.paymentSchedule ?? undefined,
      },
    });
  }

  return { user, email };
}

async function main() {
  const today = startOfDay(new Date());
  const tomorrow = addDays(today, 1);

  const scenarios: Scenario[] = [
    {
      name: "Timezone Tomorrow",
      timezone: "America/Los_Angeles",
      incomeType: "regular",
      incomeFrequency: "weekly",
      firstIncomeDate: tomorrow,
      fixedPlans: [
        {
          name: "Rent",
          totalCents: 120000,
          dueOn: addDays(today, 29),
          frequency: "monthly",
          autoPayEnabled: true,
          paymentSchedule: { frequency: "monthly", minFundingPercent: 100 },
        },
      ],
      variableCategories: [
        { name: "Savings A", percent: 20, isSavings: true },
        { name: "Savings B", percent: 10, isSavings: true },
        { name: "Food", percent: 40 },
        { name: "Gas", percent: 30 },
      ],
    },
    {
      name: "Month End",
      timezone: "America/Chicago",
      incomeType: "regular",
      incomeFrequency: "monthly",
      firstIncomeDate: new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 31)),
      fixedPlans: [
        {
          name: "Insurance",
          totalCents: 50000,
          dueOn: new Date(Date.UTC(today.getUTCFullYear(), 0, 31)),
          frequency: "monthly",
          autoPayEnabled: true,
          paymentSchedule: { frequency: "monthly", dayOfMonth: 31, minFundingPercent: 100 },
        },
      ],
      variableCategories: [
        { name: "Savings", percent: 25, isSavings: true },
        { name: "Food", percent: 50 },
        { name: "Misc", percent: 25 },
      ],
    },
    {
      name: "Irregular No Auto",
      timezone: "America/New_York",
      incomeType: "irregular",
      incomeFrequency: null,
      firstIncomeDate: null,
      fixedPlans: [
        {
          name: "Subscription",
          totalCents: 1200,
          dueOn: addDays(today, 14),
          frequency: "monthly",
          autoPayEnabled: false,
          paymentSchedule: null,
        },
      ],
      variableCategories: [
        { name: "Savings", percent: 30, isSavings: true },
        { name: "Food", percent: 40 },
        { name: "Entertainment", percent: 30 },
      ],
    },
    {
      name: "Due Today Underfunded",
      timezone: "America/Chicago",
      incomeType: "regular",
      incomeFrequency: "biweekly",
      firstIncomeDate: tomorrow,
      fixedPlans: [
        {
          name: "Phone",
          totalCents: 25000,
          dueOn: today,
          frequency: "monthly",
          autoPayEnabled: true,
          paymentSchedule: { frequency: "monthly", minFundingPercent: 100 },
        },
      ],
      variableCategories: [
        { name: "Savings", percent: 20, isSavings: true },
        { name: "Food", percent: 40 },
        { name: "Gas", percent: 20 },
        { name: "Misc", percent: 20 },
      ],
    },
  ];

  console.log("\n=== Onboarding Edge Test Setup ===\n");

  for (const scenario of scenarios) {
    const { user, email } = await createScenario(scenario);
    console.log(`Scenario: ${scenario.name}`);
    console.log(`  Email: ${email}`);
    console.log(`  Password: ${PASSWORD}`);
    console.log(`  User ID: ${user.id}`);
    console.log(`  Timezone: ${scenario.timezone}`);
    console.log(`  Income: ${scenario.incomeType} ${scenario.incomeFrequency ?? ""}`.trim());
    console.log("");
  }

  console.log("Use these users to verify onboarding edge cases and dashboard follow-up behavior.");
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
