import { CAPABILITIES } from "@hackos/shared/capabilities";
import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { requireCapability } from "../../lib/capabilities.js";
import { idempotencyGuard } from "../../lib/idempotency.js";
import { actor, auditRequest } from "./actor.js";
import { readJudgingPlanner, readPastEditionShape } from "./planner.js";
import { applyJudgingPlan } from "./planner-apply.js";
import { applyPlanBody } from "./schemas.js";

const config = {
  routeAccessPolicy: { kind: "capability" as const, capability: CAPABILITIES.QUEUE_ADMIN },
};

export function registerPlannerRoutes(app: FastifyInstance): void {
  const typed = app.withTypeProvider<ZodTypeProvider>();

  typed.get(
    "/api/queue/planner",
    {
      config,
      preHandler: requireCapability(CAPABILITIES.QUEUE_ADMIN),
      schema: {
        summary: "Read what a judging plan starts from",
        description:
          "Writes nothing. The queues of the event with the teams still to be judged (`placed` in order and `toPlace`, drafts too while they can still be submitted; a mandatory challenge counts every project), their configured times and the `observed` ones, null before the first team; every room with its queue and the team inside; the wishes of the teams and which share a person (H20, H30); and `pastEditions` to start from. The plan is worked out in the browser with the shared estimate (H39).",
      },
    },
    (req) => readJudgingPlanner(actor(req.userId)),
  );

  typed.get(
    "/api/queue/planner/editions/:eventKey",
    {
      config,
      preHandler: requireCapability(CAPABILITIES.QUEUE_ADMIN),
      schema: {
        params: z.object({ eventKey: z.string().min(1).max(40) }),
        summary: "Read the queues of an earlier edition as a starting point",
        description:
          "Writes nothing. How many projects were submitted, the queues with their times and number of `rooms`, and which project entered what. Projects are numbers from 1, not their ids. 404 for the current edition, a draft one or one without projects.",
      },
    },
    (req) => readPastEditionShape(req.params.eventKey),
  );

  typed.post(
    "/api/queue/planner/apply",
    {
      config,
      preHandler: [requireCapability(CAPABILITIES.QUEUE_ADMIN), idempotencyGuard],
      schema: {
        body: applyPlanBody,
        summary: "Apply a judging plan to the event",
        description:
          "Saves everything or nothing, with the rules and audit entries of the routes that change each thing: the queue a room serves (its company changes too when the queue is of another one), rooms to create, places at the door, and seconds per team, which a shared queue gives to all its challenges. Each change carries what the organiser saw in `from`: 409 `judging_plan_changed` with `roomIds` and `queueIds` when it is no longer so, and 409 `judging_plan_room_busy` with `roomIds` when a room to move has a team inside or at its door.",
      },
    },
    (req) => applyJudgingPlan(actor(req.userId), req.body, auditRequest(req)),
  );
}
