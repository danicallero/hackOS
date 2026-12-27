import { CAPABILITIES } from "@hackos/shared/capabilities";
import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { requireCapability } from "../../lib/capabilities.js";
import { idempotencyGuard } from "../../lib/idempotency.js";
import { actor } from "./actor.js";
import { lastDrawReport } from "./draw-report.js";
import { redrawBody } from "./schemas.js";
import { generateAllQueues, redrawAllQueues } from "./service.js";

const admin = {
  config: {
    routeAccessPolicy: { kind: "capability" as const, capability: CAPABILITIES.QUEUE_ADMIN },
  },
  preHandler: [requireCapability(CAPABILITIES.QUEUE_ADMIN), idempotencyGuard],
};

export function registerOperationsRoutes(app: FastifyInstance): void {
  const typed = app.withTypeProvider<ZodTypeProvider>();

  typed.post(
    "/api/queue/challenges/enqueue-all",
    {
      ...admin,
      schema: {
        summary: "Draw the places of every judging queue",
        description:
          "Puts every submitted project in the queues of its challenges, all queues in one draw (H29): nobody is in two rooms at once (H30), the same people rest between presentations and do not wait long, and the time each team asked for is met when it fits. Chance decides the rest, from a seed kept in the audit entry `drawId`. Teams that already have a place keep it and new ones go after them. `drawId` is null when there was nobody new. 409 `queue_draw_changed` when the queues keep changing during the draw.",
      },
    },
    (req) => generateAllQueues(actor(req.userId)),
  );

  typed.get(
    "/api/queue/draw",
    {
      config: admin.config,
      preHandler: requireCapability(CAPABILITIES.QUEUE_ADMIN),
      schema: {
        summary: "Read how the last draw went",
        description:
          "`plan` is when each queue ends with the rooms it has, before and after the draw (H39): its teams, also those not placed yet and the drafts that can still be submitted, `rooms` (0 counts as one for the time), `freeRooms` of the company that serve no queue, whether it `endsLate`, after the judging ends, and the `roomsNeeded` to avoid it, null when more rooms would not. `plan.last` is the queue that ends over 30 minutes after all the others, with the rooms to end with the next one. `plan` is null once a team has been called. `finishesAt` is null when the event has no judging hours. `draw` has the wishes met and the teams left with a tight gap or a wait of over 90 minutes between presentations (H29). They are the figures of the draw, worked out again with the same places when `outdated`: the rooms or the times have changed since. `draw` is null with empty queues or when they were filled before draws existed; `canRedraw` is false once a team has been called.",
      },
    },
    (req) => lastDrawReport(actor(req.userId)),
  );

  typed.post(
    "/api/queue/draw/redo",
    {
      ...admin,
      schema: {
        body: redrawBody,
        summary: "Draw every place again",
        description:
          "Replaces the draw `drawId` (null when none is recorded): every waiting team may change place in every queue (H29). 409 `queue_draw_started` once a team has been called, and `queue_draw_replaced` when somebody else drew again first.",
      },
    },
    (req) => redrawAllQueues(actor(req.userId), req.body.drawId),
  );
}
