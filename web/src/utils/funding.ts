export type IncomeFrequency = "weekly" | "biweekly" | "monthly";
export type UserType = "regular" | "irregular";

export interface FixedPlanClient {
  id: string;
  name?: string;
  totalCents: number;
  fundedCents?: number;
  currentFundedCents?: number;
  dueOn: string | Date;
  cycleStart?: string | Date | null;
  autoPayEnabled?: boolean;
}

export function computeFixedFundingStatus(
  userType: UserType | string | undefined,
  incomeFrequency: IncomeFrequency | string | undefined,
  fixedPlans: FixedPlanClient[] = [],
  now = new Date(),
  crisisActive = false,
  bufferCents = 100
) {
  // Crisis: always flag
  if (crisisActive) return { needsFunding: true, plans: fixedPlans.map((p) => ({ id: p.id, needsFunding: true })) };

  // Irregular users: prompt if any remaining > 0
  if (userType === "irregular") {
    const eligiblePlans = fixedPlans.filter((p) => p.autoPayEnabled);
    const any = eligiblePlans.some((p) => {
      const funded = Number(p.currentFundedCents ?? p.fundedCents ?? 0);
      return Math.max(0, Number(p.totalCents) - funded) > 0;
    });
    return {
      needsFunding: any,
      plans: fixedPlans.map((p) => ({
        id: p.id,
        needsFunding: p.autoPayEnabled
          ? Math.max(0, Number(p.totalCents) - Number(p.currentFundedCents ?? p.fundedCents ?? 0)) > 0
          : false,
      })),
    };
  }

  const DAY_MS = 24 * 60 * 60 * 1000;
  const daysPerPaycheck = incomeFrequency === "weekly" ? 7 : incomeFrequency === "biweekly" ? 14 : 30;

  const eligiblePlans = fixedPlans.filter((p) => p.autoPayEnabled);
  const planResults = fixedPlans.map((plan) => {
    if (!plan.autoPayEnabled) {
      return { id: plan.id, needsFunding: false, reason: "auto_fund_disabled" };
    }
    const funded = Math.max(0, Math.floor(Number(plan.currentFundedCents ?? plan.fundedCents ?? 0)));
    const total = Math.max(0, Math.floor(Number(plan.totalCents ?? 0)));
    const due = new Date(plan.dueOn);
    const cycleStart = plan.cycleStart ? new Date(plan.cycleStart as any) : null;

    const daysUntilDue = Math.max(0, Math.ceil((due.getTime() - now.getTime()) / DAY_MS));
    const remainingCents = Math.max(0, total - funded);

    if (remainingCents <= 0) {
      return { id: plan.id, needsFunding: false, reason: "already_funded" };
    }

    // Determine funding window using cycleStart when available
    const start = cycleStart ?? new Date(due.getTime() - Math.max(1, daysUntilDue) * DAY_MS);
    const totalWindowDays = Math.max(1, Math.ceil((due.getTime() - start.getTime()) / DAY_MS));

    const totalPaychecks = Math.max(1, Math.ceil(totalWindowDays / daysPerPaycheck));
    const daysSinceStart = Math.max(0, Math.ceil((now.getTime() - start.getTime()) / DAY_MS));
    const elapsedPaychecks = Math.min(totalPaychecks, Math.floor(daysSinceStart / daysPerPaycheck));

    const expectedCumulative = Math.round((total * elapsedPaychecks) / totalPaychecks);
    const needsFunding = funded < Math.max(0, expectedCumulative - bufferCents);

    return {
      id: plan.id,
      needsFunding,
      reason: needsFunding ? "behind_schedule" : "on_schedule",
      funded,
      expectedCumulative,
      totalPaychecks,
      elapsedPaychecks,
      remainingCents,
      daysUntilDue,
    };
  });

  const overallNeeds = eligiblePlans.length > 0 && planResults.some((r) => r.needsFunding);
  return { needsFunding: overallNeeds, plans: planResults };
}

export function computeNeedsFixedFunding(
  userType: UserType | string | undefined,
  incomeFrequency: IncomeFrequency | string | undefined,
  fixedPlans: FixedPlanClient[] = [],
  now = new Date(),
  crisisActive = false,
  bufferCents = 100
) {
  return computeFixedFundingStatus(userType, incomeFrequency, fixedPlans, now, crisisActive, bufferCents).needsFunding;
}
