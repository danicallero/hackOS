import type { FastifyRequest } from "fastify";
import { UnauthorizedError } from "../../runtime/errors.js";

export function actor(userId: number | null): number {
  if (userId == null) throw new UnauthorizedError();
  return userId;
}

export function auditRequest(req: FastifyRequest) {
  return {
    ip: req.ip,
    userAgent:
      typeof req.headers["user-agent"] === "string" ? req.headers["user-agent"] : undefined,
  };
}
