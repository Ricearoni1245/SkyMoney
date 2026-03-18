import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { allocateBudget, applyIrregularIncome } from "../allocator.js";

type RateLimitRouteOptions = {
  config: {
    rateLimit: {
      max: number;
      timeWindow: number;
      keyGenerator?: (req: any) => string;
    };
  };
};

type PercentCategory = {
  id: string;
  percent: number;
  balanceCents: bigint | null;
};

type ShareResult =
  | { ok: true; shares: Array<{ id: string; share: number }> }
  | { ok: false; reason: string };

type BudgetRoutesOptions = {
  mutationRateLimit: RateLimitRouteOptions;
  computeDepositShares: (categories: PercentCategory[], amountCents: number) => ShareResult;
  computeWithdrawShares: (categories: PercentCategory[], amountCents: number) => ShareResult;
  isProd: boolean;
};

const BudgetBody = z.object({
  newIncomeCents: z.number().int().nonnegative(),
  fixedExpensePercentage: z.number().min(0).max(100).default(30),
  postedAtISO: z.string().datetime().optional(),
});

const ReconcileBody = z.object({
  bankTotalCents: z.number().int().nonnegative(),
});

const budgetRoutes: FastifyPluginAsync<BudgetRoutesOptions> = async (app, opts) => {
  app.post("/budget/allocate", opts.mutationRateLimit, async (req, reply) => {
    const parsed = BudgetBody.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ message: "Invalid budget data" });
    }

    const userId = req.userId;

    try {
      const result = await allocateBudget(
        app.prisma,
        userId,
        parsed.data.newIncomeCents,
        parsed.data.fixedExpensePercentage,
        parsed.data.postedAtISO
      );
      return result;
    } catch (error: any) {
      app.log.error(
        { error, userId, body: opts.isProd ? undefined : parsed.data },
        "Budget allocation failed"
      );
      return reply.code(500).send({ message: "Budget allocation failed" });
    }
  });

  app.post("/budget/fund", opts.mutationRateLimit, async (req, reply) => {
    const parsed = BudgetBody.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ message: "Invalid budget data" });
    }

    const userId = req.userId;
    const incomeId = `onboarding-${userId}-${Date.now()}`;

    try {
      const result = await applyIrregularIncome(
        app.prisma,
        userId,
        parsed.data.newIncomeCents,
        parsed.data.fixedExpensePercentage,
        parsed.data.postedAtISO || new Date().toISOString(),
        incomeId,
        "Initial budget setup"
      );
      return result;
    } catch (error: any) {
      app.log.error(
        { error, userId, body: opts.isProd ? undefined : parsed.data },
        "Budget funding failed"
      );
      return reply.code(500).send({ message: "Budget funding failed" });
    }
  });

  app.post("/budget/reconcile", opts.mutationRateLimit, async (req, reply) => {
    const parsed = ReconcileBody.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ message: "Invalid reconciliation data" });
    }

    const userId = req.userId;
    const desiredTotal = parsed.data.bankTotalCents;

    return await app.prisma.$transaction(async (tx) => {
      const categories = await tx.variableCategory.findMany({
        where: { userId },
        select: { id: true, percent: true, balanceCents: true },
      });
      if (categories.length === 0) {
        return reply.code(400).send({
          ok: false,
          code: "NO_CATEGORIES",
          message: "Create at least one expense category before reconciling.",
        });
      }

      const plans = await tx.fixedPlan.findMany({
        where: { userId },
        select: { fundedCents: true, currentFundedCents: true },
      });
      const fixedFundedCents = plans.reduce(
        (sum, plan) =>
          sum + Number(plan.currentFundedCents ?? plan.fundedCents ?? 0n),
        0
      );
      const variableTotal = categories.reduce(
        (sum, cat) => sum + Number(cat.balanceCents ?? 0n),
        0
      );
      const currentTotal = variableTotal + fixedFundedCents;
      const delta = desiredTotal - currentTotal;

      if (delta === 0) {
        return {
          ok: true,
          deltaCents: 0,
          currentTotalCents: currentTotal,
          newTotalCents: currentTotal,
        };
      }

      if (desiredTotal < fixedFundedCents) {
        return reply.code(400).send({
          ok: false,
          code: "BELOW_FIXED_FUNDED",
          message: `Bank total cannot be below funded fixed expenses (${fixedFundedCents} cents).`,
        });
      }

      if (delta > 0) {
        const shareResult = opts.computeDepositShares(categories, delta);
        if (!shareResult.ok) {
          return reply.code(400).send({
            ok: false,
            code: "NO_PERCENT",
            message: "No category percentages available.",
          });
        }
        for (const share of shareResult.shares) {
          if (share.share <= 0) continue;
          await tx.variableCategory.update({
            where: { id: share.id },
            data: { balanceCents: { increment: BigInt(share.share) } },
          });
        }
      } else {
        const amountToRemove = Math.abs(delta);
        if (amountToRemove > variableTotal) {
          return reply.code(400).send({
            ok: false,
            code: "INSUFFICIENT_BALANCE",
            message: "Available budget is lower than the adjustment amount.",
          });
        }
        const shareResult = opts.computeWithdrawShares(categories, amountToRemove);
        if (!shareResult.ok) {
          return reply.code(400).send({
            ok: false,
            code: "INSUFFICIENT_BALANCE",
            message: "Available budget is lower than the adjustment amount.",
          });
        }
        for (const share of shareResult.shares) {
          if (share.share <= 0) continue;
          await tx.variableCategory.update({
            where: { id: share.id },
            data: { balanceCents: { decrement: BigInt(share.share) } },
          });
        }
      }

      await tx.transaction.create({
        data: {
          userId,
          occurredAt: new Date(),
          kind: "balance_adjustment",
          amountCents: BigInt(Math.abs(delta)),
          note:
            delta > 0
              ? "Balance reconciliation: increase"
              : "Balance reconciliation: decrease",
          isReconciled: true,
        },
      });

      return {
        ok: true,
        deltaCents: delta,
        currentTotalCents: currentTotal,
        newTotalCents: desiredTotal,
      };
    });
  });
};

export default budgetRoutes;
