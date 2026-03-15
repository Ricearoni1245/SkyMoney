import type { FastifyPluginAsync } from "fastify";

type HealthRoutesOptions = {
  nodeEnv: string;
};

const healthRoutes: FastifyPluginAsync<HealthRoutesOptions> = async (
  app,
  opts
) => {
  app.get("/health", async () => ({ ok: true }));

  if (opts.nodeEnv !== "production") {
    app.get("/health/db", async () => {
      const start = Date.now();
      const [{ now }] =
        await app.prisma.$queryRaw<{ now: Date }[]>`SELECT now() as now`;
      const latencyMs = Date.now() - start;
      return { ok: true, nowISO: now.toISOString(), latencyMs };
    });
  }
};

export default healthRoutes;
