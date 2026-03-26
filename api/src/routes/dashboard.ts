import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { getUserMidnightFromDateOnly } from "../allocator.js";
import { getUserTimezone } from "../services/user-context.js";

const DAY_MS = 24 * 60 * 60 * 1000;
const ONBOARDING_SEED_NOTE_MARKER = "[onboarding-seed]";

const monthKey = (date: Date) =>
  `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;

const monthLabel = (date: Date) =>
  date.toLocaleString("en-US", { month: "short", year: "numeric" });

function buildMonthBuckets(count: number, pageOffset: number, now = new Date()) {
  const buckets: Array<{ key: string; label: string; start: Date; end: Date }> = [];
  const current = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - pageOffset * count, 1)
  );
  for (let i = count - 1; i >= 0; i--) {
    const start = new Date(Date.UTC(current.getUTCFullYear(), current.getUTCMonth() - i, 1));
    const end = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 1));
    buckets.push({ key: monthKey(start), label: monthLabel(start), start, end });
  }
  return buckets;
}

const dashboardRoutes: FastifyPluginAsync = async (app) => {
  app.get("/dashboard", async (req, reply) => {
    const Query = z.object({
      trendPage: z.coerce.number().int().min(0).default(0),
      trendMonths: z.coerce.number().int().min(1).max(12).default(6),
    });
    const parsedQuery = Query.safeParse(req.query ?? {});
    if (!parsedQuery.success) {
      return reply.code(400).send({ message: "Invalid dashboard query" });
    }

    const userId = req.userId;
    const { trendPage, trendMonths } = parsedQuery.data;
    const now = new Date();
    const buckets = buildMonthBuckets(trendMonths, trendPage, now);
    const rangeStart = buckets[0]?.start ?? new Date();
    const rangeEnd =
      buckets[buckets.length - 1]?.end ??
      new Date(rangeStart.getTime() + 31 * DAY_MS);
    const defaultSixMonthStart = buildMonthBuckets(6, 0, now)[0]?.start ?? rangeStart;
    const dashboardTxKinds = ["variable_spend", "fixed_payment"];

    const [cats, plans, recentTxs, agg, allocAgg, incomeEvents, firstIncomeEvent, spendTxs, earliestSpendTx, user] = await Promise.all([
      app.prisma.variableCategory.findMany({
        where: { userId },
        orderBy: [{ priority: "asc" }, { name: "asc" }],
      }),
      app.prisma.fixedPlan.findMany({
        where: { userId },
        orderBy: [{ priority: "asc" }, { dueOn: "asc" }],
      }),
      app.prisma.transaction.findMany({
        where: { userId, kind: { in: dashboardTxKinds } },
        orderBy: { occurredAt: "desc" },
        take: 20,
        select: { id: true, kind: true, amountCents: true, occurredAt: true },
      }),
      app.prisma.incomeEvent.aggregate({
        where: { userId },
        _sum: { amountCents: true },
      }),
      app.prisma.allocation.aggregate({
        where: { userId },
        _sum: { amountCents: true },
      }),
      app.prisma.incomeEvent.findMany({
        where: {
          userId,
          postedAt: { gte: rangeStart, lt: rangeEnd },
        },
        select: { id: true, postedAt: true, amountCents: true, note: true },
      }),
      app.prisma.incomeEvent.findFirst({
        where: { userId },
        orderBy: { postedAt: "asc" },
        select: { id: true },
      }),
      app.prisma.transaction.findMany({
        where: {
          userId,
          kind: { in: dashboardTxKinds },
          occurredAt: { gte: rangeStart, lt: rangeEnd },
        },
        select: { occurredAt: true, amountCents: true },
      }),
      app.prisma.transaction.findFirst({
        where: {
          userId,
          kind: { in: dashboardTxKinds },
        },
        orderBy: { occurredAt: "asc" },
        select: { occurredAt: true },
      }),
      app.prisma.user.findUnique({
        where: { id: userId },
        select: {
          email: true,
          displayName: true,
          incomeFrequency: true,
          incomeType: true,
          timezone: true,
          firstIncomeDate: true,
          fixedExpensePercentage: true,
        },
      }),
    ]);

    const totalIncomeCents = Number(agg._sum?.amountCents ?? 0n);
    const totalAllocatedCents = Number(allocAgg._sum?.amountCents ?? 0n);
    const availableBudgetCents = Math.max(0, totalIncomeCents - totalAllocatedCents);

    const { getUserMidnight, calculateNextPayday } = await import("../allocator.js");
    const userTimezone = user?.timezone || "America/New_York";
    const userNow = getUserMidnight(userTimezone, now);
    const upcomingCutoff = new Date(userNow.getTime() + 14 * DAY_MS);

    const fixedPlans = plans.map((plan) => {
      const funded = Number(plan.currentFundedCents ?? plan.fundedCents ?? 0n);
      const total = Number(plan.totalCents ?? 0n);
      const remainingCents = Math.max(0, total - funded);
      const userDueDate = getUserMidnightFromDateOnly(userTimezone, plan.dueOn);
      const daysUntilDue = Math.max(0, Math.ceil((userDueDate.getTime() - userNow.getTime()) / DAY_MS));
      const percentFunded = total > 0 ? Math.min(100, Math.round((funded / total) * 100)) : 0;
      const fundedPercent = total > 0 ? (funded / total) * 100 : 100;

      const CRISIS_MINIMUM_CENTS = 1000;
      const isPaymentPlanUser = user?.incomeType === "regular" && plan.paymentSchedule !== null;
      let isCrisis = false;

      if (remainingCents >= CRISIS_MINIMUM_CENTS) {
        if (isPaymentPlanUser && user?.firstIncomeDate) {
          const nextPayday = calculateNextPayday(user.firstIncomeDate, user.incomeFrequency, now, userTimezone);
          const daysUntilPayday = Math.max(0, Math.ceil((nextPayday.getTime() - userNow.getTime()) / DAY_MS));
          isCrisis = daysUntilDue < daysUntilPayday && fundedPercent < 90;
        } else {
          isCrisis = fundedPercent < 70 && daysUntilDue <= 14;
        }
      }

      return {
        ...plan,
        fundedCents: funded,
        currentFundedCents: funded,
        remainingCents,
        daysUntilDue,
        percentFunded,
        isCrisis,
      };
    });

    const variableBalanceCents = Number(
      cats.reduce((sum, cat) => sum + (cat.balanceCents ?? 0n), 0n)
    );
    const fixedFundedCents = Number(
      fixedPlans.reduce((sum, plan) => sum + plan.fundedCents, 0)
    );
    const currentTotalBalance = variableBalanceCents + fixedFundedCents;

    const totals = {
      incomeCents: currentTotalBalance,
      availableBudgetCents,
      variableBalanceCents,
      fixedRemainingCents: Number(
        fixedPlans.reduce((sum, plan) => sum + Math.max(0, plan.remainingCents), 0)
      ),
    };
    const percentTotal = cats.reduce((sum, cat) => sum + cat.percent, 0);

    const filteredIncomeEvents = incomeEvents.filter((evt) => {
      if (evt.id.startsWith("onboarding-")) return false;
      const note = evt.note?.trim().toLowerCase() ?? "";
      if (note.includes(ONBOARDING_SEED_NOTE_MARKER)) return false;
      // Legacy onboarding seed for regular users before explicit marker.
      if (evt.id === firstIncomeEvent?.id && note.includes("initial budget setup")) return false;
      return true;
    });

    const incomeByMonth = new Map<string, number>();
    filteredIncomeEvents.forEach((evt) => {
      const key = monthKey(evt.postedAt);
      incomeByMonth.set(key, (incomeByMonth.get(key) ?? 0) + Number(evt.amountCents ?? 0n));
    });
    const spendByMonth = new Map<string, number>();
    spendTxs.forEach((tx) => {
      const key = monthKey(tx.occurredAt);
      spendByMonth.set(key, (spendByMonth.get(key) ?? 0) + Number(tx.amountCents ?? 0n));
    });
    const monthlyTrend = buckets.map((bucket) => ({
      monthKey: bucket.key,
      label: bucket.label,
      incomeCents: incomeByMonth.get(bucket.key) ?? 0,
      spendCents: spendByMonth.get(bucket.key) ?? 0,
    }));
    const hasTransactionsOlderThanSixMonths =
      !!earliestSpendTx?.occurredAt &&
      earliestSpendTx.occurredAt.getTime() < defaultSixMonthStart.getTime();
    const hasOlderTrendWindow =
      hasTransactionsOlderThanSixMonths &&
      !!earliestSpendTx?.occurredAt &&
      earliestSpendTx.occurredAt.getTime() < rangeStart.getTime();
    const startLabel = buckets[0]?.label ?? "";
    const endLabel = buckets[buckets.length - 1]?.label ?? "";
    const rangeLabel =
      startLabel && endLabel
        ? startLabel === endLabel
          ? startLabel
          : `${startLabel} - ${endLabel}`
        : "Trend window";
    const upcomingPlans = fixedPlans
      .map((plan) => ({ ...plan, due: getUserMidnightFromDateOnly(userTimezone, plan.dueOn) }))
      .filter(
        (plan) =>
          plan.remainingCents > 0 &&
          plan.due >= userNow &&
          plan.due <= upcomingCutoff
      )
      .sort((a, b) => a.due.getTime() - b.due.getTime())
      .map((plan) => ({
        id: plan.id,
        name: plan.name,
        dueOn: plan.due.toISOString(),
        remainingCents: plan.remainingCents,
        percentFunded: plan.percentFunded,
        daysUntilDue: plan.daysUntilDue,
        isCrisis: plan.isCrisis,
      }));

    const savingsTargets = cats
      .filter((cat) => cat.isSavings && (cat.savingsTargetCents ?? 0n) > 0n)
      .map((cat) => {
        const target = Number(cat.savingsTargetCents ?? 0n);
        const current = Number(cat.balanceCents ?? 0n);
        const percent = target > 0 ? Math.min(100, Math.round((current / target) * 100)) : 0;
        return {
          id: cat.id,
          name: cat.name,
          balanceCents: current,
          targetCents: target,
          percent,
        };
      });

    const crisisAlerts = fixedPlans
      .filter((plan) => plan.isCrisis && plan.remainingCents > 0)
      .sort((a, b) => {
        if (a.priority !== b.priority) return a.priority - b.priority;
        if (a.daysUntilDue !== b.daysUntilDue) return a.daysUntilDue - b.daysUntilDue;
        return a.name.localeCompare(b.name);
      })
      .map((plan) => ({
        id: plan.id,
        name: plan.name,
        remainingCents: plan.remainingCents,
        daysUntilDue: plan.daysUntilDue,
        percentFunded: plan.percentFunded,
      }));

    function shouldFundFixedPlans(
      userType: string,
      incomeFrequency: string,
      currentPlans: any[],
      crisisActive: boolean
    ) {
      if (crisisActive) return true;

      if (userType === "irregular") {
        return currentPlans.some((plan) => {
          const remaining = Number(plan.remainingCents ?? 0);
          return remaining > 0;
        });
      }

      return currentPlans.some((plan) => {
        const remaining = Number(plan.remainingCents ?? 0);
        if (remaining <= 0) return false;
        return plan.needsFundingThisPeriod === true;
      });
    }

    const needsFixedFunding = shouldFundFixedPlans(
      user?.incomeType ?? "regular",
      user?.incomeFrequency ?? "biweekly",
      fixedPlans,
      crisisAlerts.length > 0
    );

    const hasBudgetSetup = cats.length > 0 && percentTotal === 100;

    return {
      totals,
      variableCategories: cats,
      fixedPlans: fixedPlans.map((plan) => ({
        ...plan,
        dueOn: getUserMidnightFromDateOnly(userTimezone, plan.dueOn).toISOString(),
        lastFundingDate: plan.lastFundingDate ? new Date(plan.lastFundingDate).toISOString() : null,
      })),
      recentTransactions: recentTxs,
      percentTotal,
      hasBudgetSetup,
      user: {
        id: userId,
        email: user?.email ?? null,
        displayName: user?.displayName ?? null,
        incomeFrequency: user?.incomeFrequency ?? "biweekly",
        incomeType: user?.incomeType ?? "regular",
        timezone: user?.timezone ?? "America/New_York",
        firstIncomeDate: user?.firstIncomeDate
          ? getUserMidnightFromDateOnly(userTimezone, user.firstIncomeDate).toISOString()
          : null,
        fixedExpensePercentage: user?.fixedExpensePercentage ?? 40,
      },
      monthlyTrend,
      trendWindow: {
        page: trendPage,
        months: trendMonths,
        canGoNewer: trendPage > 0,
        canGoOlder: hasOlderTrendWindow,
        hasTransactionsOlderThanSixMonths,
        startLabel,
        endLabel,
        label: rangeLabel,
      },
      upcomingPlans,
      savingsTargets,
      crisis: {
        active: crisisAlerts.length > 0,
        plans: crisisAlerts,
      },
      needsFixedFunding,
    };
  });

  app.get("/crisis-status", async (req) => {
    const userId = req.userId;
    const now = new Date();
    const userTimezone = await getUserTimezone(app.prisma, userId);
    const { getUserMidnight } = await import("../allocator.js");
    const userNow = getUserMidnight(userTimezone, now);

    const plans = await app.prisma.fixedPlan.findMany({
      where: { userId },
      orderBy: [{ priority: "asc" }, { dueOn: "asc" }],
      select: {
        id: true,
        name: true,
        totalCents: true,
        fundedCents: true,
        currentFundedCents: true,
        dueOn: true,
        priority: true,
      },
    });

    const crisisPlans = plans
      .map((plan) => {
        const funded = Number(plan.currentFundedCents ?? plan.fundedCents ?? 0n);
        const total = Number(plan.totalCents ?? 0n);
        const remainingCents = Math.max(0, total - funded);
        const userDueDate = getUserMidnightFromDateOnly(userTimezone, plan.dueOn);
        const daysUntilDue = Math.max(
          0,
          Math.ceil((userDueDate.getTime() - userNow.getTime()) / (24 * 60 * 60 * 1000))
        );
        const percentFunded = total > 0 ? Math.min(100, Math.round((funded / total) * 100)) : 0;
        const isCrisis = remainingCents > 0 && daysUntilDue <= 7;

        return {
          id: plan.id,
          name: plan.name,
          remainingCents,
          daysUntilDue,
          percentFunded,
          priority: plan.priority,
          isCrisis,
        };
      })
      .filter((plan) => plan.isCrisis)
      .sort((a, b) => {
        if (a.priority !== b.priority) return a.priority - b.priority;
        if (a.daysUntilDue !== b.daysUntilDue) return a.daysUntilDue - b.daysUntilDue;
        return a.name.localeCompare(b.name);
      });

    return {
      active: crisisPlans.length > 0,
      plans: crisisPlans,
    };
  });
};

export default dashboardRoutes;
