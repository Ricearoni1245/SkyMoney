import { PrismaClient } from "@prisma/client";
import { fromZonedTime, toZonedTime } from "date-fns-tz";
import { getUserMidnight, getUserMidnightFromDateOnly } from "../allocator.js";

const addDaysInTimezone = (date: Date, days: number, timezone: string) => {
  const zoned = toZonedTime(date, timezone);
  // Advance by calendar days in the user's local timezone, then normalize
  // to local midnight before converting back to UTC for storage.
  zoned.setDate(zoned.getDate() + days);
  zoned.setHours(0, 0, 0, 0);
  return fromZonedTime(zoned, timezone);
};

export type RolloverReport = {
  planId: string;
  userId: string;
  name: string;
  cyclesAdvanced: number;
  deficitCents: number;
  carryForwardCents: number;
  nextDueOn: string;
};

const isProd = process.env.NODE_ENV === "production";

/**
 * Check if rollover should run for a user based on their timezone
 * Rollover runs at 6 AM in the user's timezone
 */
function shouldProcessRolloverForUser(userTimezone: string, asOf: Date): boolean {
  const zonedTime = toZonedTime(asOf, userTimezone);
  const hour = zonedTime.getHours();
  // Process if we're past 6 AM in user's timezone
  return hour >= 6;
}

export async function rolloverFixedPlans(
  prisma: PrismaClient,
  asOfInput?: Date | string,
  { dryRun = false }: { dryRun?: boolean } = {}
): Promise<RolloverReport[]> {
  const asOf = asOfInput ? new Date(asOfInput) : new Date();

  // First, get all candidate plans with user timezone
  const candidates = await prisma.fixedPlan.findMany({
    where: {
      autoRollover: true,
      periodDays: { gt: 0 },
      dueOn: { lte: asOf },
    },
    orderBy: { dueOn: "asc" },
    select: {
      id: true,
      userId: true,
      name: true,
      dueOn: true,
      cycleStart: true,
      periodDays: true,
      totalCents: true,
      fundedCents: true,
      user: {
        select: {
          timezone: true,
        },
      },
    },
  });

  const reports: RolloverReport[] = [];

  for (const plan of candidates) {
    // Check if it's time for rollover in this user's timezone
    const userTimezone = plan.user.timezone ?? "America/New_York";
    if (!shouldProcessRolloverForUser(userTimezone, asOf)) {
      if (!isProd) {
        console.log(
          `[rollover] Skipping plan ${plan.id} for user ${plan.userId} - not yet 6 AM in ${userTimezone}`
        );
      }
      continue;
    }

    const asOfUser = getUserMidnight(userTimezone, asOf);
    let dueOn = getUserMidnightFromDateOnly(userTimezone, plan.dueOn);
    let cycleStart = getUserMidnightFromDateOnly(userTimezone, plan.cycleStart);
    let funded = plan.fundedCents ?? 0n;
    const total = plan.totalCents ?? 0n;
    const period = Math.max(plan.periodDays ?? 30, 1);
    let cycles = 0;
    let finalDeficit = 0n;
    let finalCarry = 0n;

    while (dueOn <= asOfUser) {
      const deficit = funded < total ? total - funded : 0n;
      const carry = funded > total ? funded - total : 0n;
      finalDeficit = deficit;
      finalCarry = carry;
      funded = carry;
      cycleStart = dueOn;
      dueOn = addDaysInTimezone(dueOn, period, userTimezone);
      cycles += 1;
    }

    if (cycles === 0) continue;

    reports.push({
      planId: plan.id,
      userId: plan.userId,
      name: plan.name,
      cyclesAdvanced: cycles,
      deficitCents: Number(finalDeficit),
      carryForwardCents: Number(finalCarry),
      nextDueOn: dueOn.toISOString(),
    });

    if (!dryRun) {
      await prisma.fixedPlan.update({
        where: { id: plan.id },
        data: {
          fundedCents: funded,
          cycleStart,
          dueOn,
          lastRollover: asOf,
          needsFundingThisPeriod: true, // Reset flag for new cycle
        },
      });
    }
  }

  return reports;
}
