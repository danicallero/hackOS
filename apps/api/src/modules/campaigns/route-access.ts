import { CAPABILITIES } from "@hackos/shared/capabilities";
import type { FastifyRequest } from "fastify";
import { requireCapability } from "../../lib/capabilities.js";
import { idempotencyGuard } from "../../lib/idempotency.js";
import { routeAccessOption as access } from "../../lib/route-policy.js";

/** Only behind `canRead` or `canWrite`, which refuse anonymous callers. */
export function actorOf(req: FastifyRequest): number {
  return req.userId as number;
}

export const canRead = {
  ...access({ kind: "capability", capability: CAPABILITIES.CAMPAIGNS_READ }),
  preHandler: requireCapability(CAPABILITIES.CAMPAIGNS_READ),
};

export const canRender = {
  ...access({ kind: "capability", capability: CAPABILITIES.CAMPAIGNS_RENDER }),
  preHandler: [requireCapability(CAPABILITIES.CAMPAIGNS_RENDER), idempotencyGuard],
};

export const canWrite = {
  ...access({ kind: "capability", capability: CAPABILITIES.CAMPAIGNS_WRITE }),
  preHandler: [requireCapability(CAPABILITIES.CAMPAIGNS_WRITE), idempotencyGuard],
};
