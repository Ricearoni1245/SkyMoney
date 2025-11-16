import fp from "fastify-plugin";
import { prisma } from "../prisma.js";

declare module "fastify" {
  interface FastifyRequest {
    userId: string;
  }
}

export default fp(async (app) => {
  app.addHook("onRequest", async (req) => {
    // Dev-only stub: use header if provided, else default
    const hdr = req.headers["x-user-id"];
    req.userId = typeof hdr === "string" && hdr.trim() ? hdr.trim() : "demo-user-1";

    // Ensure the user exists (avoids FK P2003 on first write)
    await prisma.user.upsert({
      where: { id: req.userId },
      update: {},
      create: { id: req.userId, email: `${req.userId}@demo.local` },
    });
  });
});