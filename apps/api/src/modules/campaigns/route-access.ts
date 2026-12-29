import { CAPABILITIES } from "@hackos/shared/capabilities";
import type { FastifyRequest } from "fastify";
import { requireCapability } from "../../lib/capabilities.js";
import { idempotencyGuard } from "../../lib/idempotency.js";
import { routeAccessOption as access } from "../../lib/route-policy.js";

/** Only behind one of the options below, which refuse anonymous callers. */
export function actorOf(req: FastifyRequest): number {
  return req.userId as number;
}

export const canApprove = {
  ...access({ kind: "capability", capability: CAPABILITIES.CAMPAIGNS_APPROVE }),
  preHandler: [requireCapability(CAPABILITIES.CAMPAIGNS_APPROVE), idempotencyGuard],
};

/** For what goes out at once, without the approval of another person. */
export const canApproveAndSend = {
  ...access({
    kind: "capability",
    allOf: [CAPABILITIES.CAMPAIGNS_APPROVE, CAPABILITIES.CAMPAIGNS_SEND],
  }),
  preHandler: [
    requireCapability(CAPABILITIES.CAMPAIGNS_APPROVE),
    requireCapability(CAPABILITIES.CAMPAIGNS_SEND),
    idempotencyGuard,
  ],
};

export const canRead = {
  ...access({ kind: "capability", capability: CAPABILITIES.CAMPAIGNS_READ }),
  preHandler: requireCapability(CAPABILITIES.CAMPAIGNS_READ),
};

export const canRender = {
  ...access({ kind: "capability", capability: CAPABILITIES.CAMPAIGNS_RENDER }),
  preHandler: [requireCapability(CAPABILITIES.CAMPAIGNS_RENDER), idempotencyGuard],
};

export const canSeeSend = {
  ...access({ kind: "capability", capability: CAPABILITIES.CAMPAIGNS_SEND }),
  preHandler: requireCapability(CAPABILITIES.CAMPAIGNS_SEND),
};

export const canSend = {
  ...access({ kind: "capability", capability: CAPABILITIES.CAMPAIGNS_SEND }),
  preHandler: [requireCapability(CAPABILITIES.CAMPAIGNS_SEND), idempotencyGuard],
};

export const canWrite = {
  ...access({ kind: "capability", capability: CAPABILITIES.CAMPAIGNS_WRITE }),
  preHandler: [requireCapability(CAPABILITIES.CAMPAIGNS_WRITE), idempotencyGuard],
};
