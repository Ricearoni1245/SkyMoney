// api/src/routes/transactions.ts
import fp from "fastify-plugin";
import { z } from "zod";
import { getUserDateRangeFromDateOnly } from "../allocator.js";

const Query = z.object({
  from: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(), // YYYY-MM-DD
  to: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  kind: z.enum(["variable_spend", "fixed_payment"]).optional(),
  q: z.string().trim().optional(),
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
});

export default fp(async function transactionsRoute(app) {
  app.get("/transactions", async (req, reply) => {
    if (typeof req.userId !== "string") {
      return reply.code(401).send({ message: "Unauthorized" });
    }
    const userId = req.userId;
    const userTimezone =
      (await app.prisma.user.findUnique({ where: { id: userId }, select: { timezone: true } }))?.timezone ??
      "America/New_York";

    const parsed = Query.safeParse(req.query);
    if (!parsed.success) {
      return reply
        .code(400)
        .send({ message: "Invalid query", issues: parsed.error.issues });
    }
    const { from, to, kind, q, page, limit } = parsed.data;

    const where: any = { userId };
    if (from || to) {
      where.occurredAt = getUserDateRangeFromDateOnly(userTimezone, from, to);
    }
    if (kind) where.kind = kind;

    if (typeof q === "string" && q.trim() !== "") {
  const ors: any[] = [];
  const asNumber = Number(q);
  if (Number.isFinite(asNumber)) {
    ors.push({ amountCents: BigInt(asNumber) });
  }
  if (ors.length > 0) {
    where.OR = ors;
  }
}

    const skip = (page - 1) * limit;

    const [total, items] = await Promise.all([
      app.prisma.transaction.count({ where }),
      app.prisma.transaction.findMany({
        where,
        orderBy: { occurredAt: "desc" },
        skip,
        take: limit,
        select: { id: true, kind: true, amountCents: true, occurredAt: true },
      }),
    ]);

    return { items, page, limit, total };
  });
});
