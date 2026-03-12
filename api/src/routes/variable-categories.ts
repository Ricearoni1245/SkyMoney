
import { FastifyPluginAsync } from "fastify";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../prisma.js";

const NewCat = z.object({
  name: z.string().min(1).max(100),
  percent: z.number().int().min(0).max(100),
  isSavings: z.boolean().default(false),
  priority: z.number().int().min(0).max(10_000),
});
const PatchCat = NewCat.partial();
const IdParam = z.object({ id: z.string().min(1) });
const ManualRebalanceBody = z.object({
  targets: z.array(
    z.object({
      id: z.string().min(1),
      targetCents: z.number().int().min(0),
    })
  ),
  forceLowerSavings: z.boolean().optional(),
});

function computeBalanceTargets(
  categories: Array<{ id: string; percent: number }>,
  totalBalance: number
) {
  const percentTotal = categories.reduce((sum, c) => sum + (c.percent || 0), 0);
  if (percentTotal <= 0) {
    return { ok: false as const, reason: "no_percent" };
  }

  const targets = categories.map((cat) => {
    const raw = (totalBalance * cat.percent) / percentTotal;
    const floored = Math.floor(raw);
    return {
      id: cat.id,
      target: floored,
      frac: raw - floored,
    };
  });

  let remainder = totalBalance - targets.reduce((sum, t) => sum + t.target, 0);
  targets
    .slice()
    .sort((a, b) => b.frac - a.frac)
    .forEach((t) => {
      if (remainder > 0) {
        t.target += 1;
        remainder -= 1;
      }
    });

  return { ok: true as const, targets };
}

async function assertPercentTotal100(tx: Prisma.TransactionClient, userId: string) {
  const g = await tx.variableCategory.groupBy({
    by: ["userId"],
    where: { userId },
    _sum: { percent: true },
  });
  const sum = g[0]?._sum.percent ?? 0;
  
  // Allow partial states during onboarding (< 100%), but enforce exact 100% when sum would be >= 100%
  if (sum > 100) {
    const err = new Error(`Percents cannot exceed 100 (got ${sum}).`) as any;
    err.statusCode = 400;
    err.code = "PERCENT_TOTAL_OVER_100";
    throw err;
  }
  
  // For now, allow partial completion during onboarding
  // The frontend will ensure 100% total before finishing onboarding
}

async function getLatestBudgetSession(userId: string) {
  return prisma.budgetSession.findFirst({
    where: { userId },
    orderBy: { periodStart: "desc" },
  });
}

const plugin: FastifyPluginAsync = async (app) => {
  // CREATE
  app.post("/variable-categories", async (req, reply) => {
    const userId = req.userId;
    const body = NewCat.safeParse(req.body);
    if (!body.success) return reply.status(400).send({ error: "INVALID_BODY", details: body.error.flatten() });

    const normalizedName = body.data.name.trim().toLowerCase();
    try {
      const result = await prisma.variableCategory.create({
        data: { ...body.data, userId, name: normalizedName },
        select: { id: true },
      });
      return reply.status(201).send(result);
    } catch (error: any) {
      if (error.code === 'P2002') {
        return reply.status(400).send({ error: 'DUPLICATE_NAME', message: `Category name '${body.data.name}' already exists` });
      }
      throw error;
    }
  });

  // UPDATE
  app.patch("/variable-categories/:id", async (req, reply) => {
    const userId = req.userId;
    const pid = IdParam.safeParse(req.params);
    const patch = PatchCat.safeParse(req.body);
    if (!pid.success) return reply.status(400).send({ error: "INVALID_ID", details: pid.error.flatten() });
    if (!patch.success) return reply.status(400).send({ error: "INVALID_BODY", details: patch.error.flatten() });

    const exists = await prisma.variableCategory.findFirst({ where: { id: pid.data.id, userId } });
    if (!exists) return reply.status(404).send({ error: "NOT_FOUND" });
    
    const updateData = {
      ...patch.data,
      ...(patch.data.name !== undefined ? { name: patch.data.name.trim().toLowerCase() } : {}),
    };
    const updated = await prisma.variableCategory.updateMany({
      where: { id: pid.data.id, userId },
      data: updateData,
    });
    if (updated.count === 0) return reply.status(404).send({ error: "NOT_FOUND" });
    return reply.send({ ok: true });
  });



  // DELETE
  app.delete("/variable-categories/:id", async (req, reply) => {
    const userId = req.userId;
    const pid = IdParam.safeParse(req.params);
    if (!pid.success) return reply.status(400).send({ error: "INVALID_ID", details: pid.error.flatten() });

    const exists = await prisma.variableCategory.findFirst({ where: { id: pid.data.id, userId } });
    if (!exists) return reply.status(404).send({ error: "NOT_FOUND" });
    
    const deleted = await prisma.variableCategory.deleteMany({
      where: { id: pid.data.id, userId },
    });
    if (deleted.count === 0) return reply.status(404).send({ error: "NOT_FOUND" });

    return reply.send({ ok: true });
  });

  // REBALANCE balances based on current percents
  app.post("/variable-categories/rebalance", async (req, reply) => {
    const userId = req.userId;
    const categories = await prisma.variableCategory.findMany({
      where: { userId },
      select: { id: true, percent: true, balanceCents: true },
      orderBy: [{ priority: "asc" }, { name: "asc" }],
    });

    if (categories.length === 0) {
      return reply.send({ ok: true, applied: false });
    }

    const hasNegative = categories.some(
      (c) => Number(c.balanceCents ?? 0n) < 0
    );
    if (hasNegative) {
      return reply.code(400).send({
        ok: false,
        code: "NEGATIVE_BALANCE",
        message: "Cannot rebalance while a category has a negative balance.",
      });
    }

    const totalBalance = categories.reduce(
      (sum, c) => sum + Number(c.balanceCents ?? 0n),
      0
    );
    if (totalBalance <= 0) {
      return reply.send({ ok: true, applied: false });
    }

    const targetResult = computeBalanceTargets(categories, totalBalance);
    if (!targetResult.ok) {
      return reply.code(400).send({
        ok: false,
        code: "NO_PERCENT",
        message: "No percent totals available to rebalance.",
      });
    }

    await prisma.$transaction(
      targetResult.targets.map((t) =>
        prisma.variableCategory.update({
          where: { id: t.id },
          data: { balanceCents: BigInt(t.target) },
        })
      )
    );

    return reply.send({ ok: true, applied: true, totalBalance });
  });

  // MANUAL REBALANCE: set explicit dollar targets for variable balances
  app.get("/variable-categories/manual-rebalance", async (req, reply) => {
    const userId = req.userId;
    const session = await getLatestBudgetSession(userId);
    if (!session) {
      return reply.code(400).send({ ok: false, code: "NO_BUDGET_SESSION" });
    }
    const cats = await prisma.variableCategory.findMany({
      where: { userId },
      orderBy: [{ priority: "asc" }, { name: "asc" }],
      select: { id: true, name: true, percent: true, isSavings: true, balanceCents: true },
    });
    return reply.send({
      ok: true,
      availableCents: Number(session.availableCents ?? 0n),
      categories: cats.map((c) => ({ ...c, balanceCents: Number(c.balanceCents ?? 0n) })),
    });
  });

  app.post("/variable-categories/manual-rebalance", async (req, reply) => {
    const userId = req.userId;
    const body = ManualRebalanceBody.safeParse(req.body);
    if (!body.success || body.data.targets.length === 0) {
      return reply.code(400).send({ ok: false, code: "INVALID_BODY" });
    }

    const session = await getLatestBudgetSession(userId);
    if (!session) {
      return reply.code(400).send({ ok: false, code: "NO_BUDGET_SESSION", message: "No active budget session found." });
    }

    const availableCents = Number(session.availableCents ?? 0n);
    const cats = await prisma.variableCategory.findMany({
      where: { userId },
      orderBy: [{ priority: "asc" }, { name: "asc" }],
      select: { id: true, name: true, percent: true, isSavings: true, balanceCents: true },
    });
    if (cats.length === 0) {
      return reply.code(400).send({ ok: false, code: "NO_CATEGORIES" });
    }

    const targetMap = new Map<string, number>();
    for (const t of body.data.targets) {
      if (targetMap.has(t.id)) {
        return reply.code(400).send({ ok: false, code: "DUPLICATE_ID" });
      }
      targetMap.set(t.id, t.targetCents);
    }

    if (targetMap.size !== cats.length || cats.some((c) => !targetMap.has(c.id))) {
      return reply.code(400).send({ ok: false, code: "MISSING_CATEGORY", message: "Targets must include every category." });
    }

    const targets = cats.map((c) => ({
      ...c,
      target: targetMap.get(c.id)!,
      currentBalance: Number(c.balanceCents ?? 0n),
    }));

    if (targets.some((t) => t.target < 0)) {
      return reply.code(400).send({ ok: false, code: "NEGATIVE_TARGET" });
    }

    const sumTargets = targets.reduce((s, t) => s + t.target, 0);
    if (sumTargets !== availableCents) {
      return reply
        .code(400)
        .send({ ok: false, code: "SUM_MISMATCH", message: `Targets must sum to available (${availableCents}).` });
    }

    const maxAllowed = Math.floor(availableCents * 0.8);
    if (availableCents > 0 && targets.some((t) => t.target > maxAllowed)) {
      return reply.code(400).send({ ok: false, code: "OVER_80_PERCENT", message: "No category can exceed 80% of available." });
    }

    const totalSavingsBefore = targets
      .filter((t) => t.isSavings)
      .reduce((s, t) => s + t.currentBalance, 0);
    const totalSavingsAfter = targets.filter((t) => t.isSavings).reduce((s, t) => s + t.target, 0);

    const savingsFloor = Math.floor(availableCents * 0.2);
    const loweringSavings = totalSavingsAfter < totalSavingsBefore;
    const belowFloor = totalSavingsAfter < savingsFloor;
    if ((loweringSavings || belowFloor) && !body.data.forceLowerSavings) {
      return reply.code(400).send({
        ok: false,
        code: "SAVINGS_FLOOR",
        message: "Lowering savings requires confirmation.",
      });
    }

    await prisma.$transaction(async (tx) => {
      for (const t of targets) {
        await tx.variableCategory.update({
          where: { id: t.id },
          data: { balanceCents: BigInt(t.target) },
        });
      }

      await tx.transaction.create({
        data: {
          userId,
          kind: "rebalance",
          amountCents: 0n,
          occurredAt: new Date(),
          note: JSON.stringify({
            availableCents,
            before: targets.map((t) => ({ id: t.id, balanceCents: t.currentBalance })),
            after: targets.map((t) => ({ id: t.id, balanceCents: t.target })),
            totalSavingsBefore,
            totalSavingsAfter,
          }),
        },
      });
    });

    return reply.send({
      ok: true,
      availableCents,
      categories: targets.map((t) => ({ id: t.id, balanceCents: t.target })),
    });
  });
};

export default plugin;
