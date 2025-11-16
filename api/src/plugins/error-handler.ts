// api/src/plugins/error-handler.ts
import type { FastifyError, FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { ZodError } from "zod";

function isPrismaError(e: any, code: string) {
  return e && typeof e === "object" && e.code === code;
}

export function installErrorHandler(app: FastifyInstance) {
  app.setErrorHandler((err: FastifyError & { code?: string; statusCode?: number }, req: FastifyRequest, reply: FastifyReply) => {
    const requestId = (req as any).id as string | undefined;

    // Respect explicit statusCode + code (e.g., OVERDRAFT_CATEGORY/PLAN)
    if (err.statusCode && err.code) {
      return reply.code(err.statusCode).send({ ok: false, code: err.code, message: err.message, requestId });
    }

    // Zod validation
    if (err instanceof ZodError) {
      return reply.code(400).send({
        ok: false,
        code: "INVALID_INPUT",
        message: err.errors.map(e => e.message).join("; "),
        requestId,
      });
    }

    // Prisma common cases
    if (isPrismaError(err, "P2002")) {
      return reply.code(409).send({ ok: false, code: "UNIQUE_VIOLATION", message: "Duplicate value violates unique constraint", requestId });
    }
    if (isPrismaError(err, "P2003")) {
      return reply.code(400).send({ ok: false, code: "FK_CONSTRAINT", message: "Foreign key constraint violated", requestId });
    }

    // 404 produced by handlers
    if (err.statusCode === 404) {
      return reply.code(404).send({ ok: false, code: "NOT_FOUND", message: err.message || "Not found", requestId });
    }

    // Default
    const status = err.statusCode && err.statusCode >= 400 ? err.statusCode : 500;
    const code = status >= 500 ? "INTERNAL" : "BAD_REQUEST";
    // Log full error with request id for correlation
    app.log.error({ err, requestId }, "Request error");
    return reply.code(status).send({ ok: false, code, message: err.message || "Unexpected error", requestId });
  });
}
