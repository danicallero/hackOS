import { CAPABILITIES } from "@hackos/shared/capabilities";
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { pool } from "../../db/pool.js";
import { getRequestAuthorizationContext, userHasCapability } from "../../lib/capabilities.js";
import { idempotencyGuard } from "../../lib/idempotency.js";
import { idParams } from "../../lib/schemas.js";
import { ForbiddenError, NotFoundError } from "../../runtime/errors.js";
import {
  assertCanManageEnterpriseJudging,
  requireEnterpriseJudgeManager,
} from "../sponsor-access/access.js";
import { actor, auditRequest } from "./actor.js";
import { assertQueueGroupScope } from "./fixture-scope.js";
import {
  assignableRooms,
  listEnterpriseQueueGroups,
  mergeQueueGroups,
  previewMergedPanel,
  setQueueGroupRooms,
  splitQueueGroup,
  updateQueueGroup,
} from "./group-merge.js";
import { queueGroupEnterpriseId } from "./groups.js";
import { queueGroupQueue } from "./reads.js";
import {
  enterpriseQueueGroupParam,
  mergeQueueGroupsBody,
  previewMergeBody,
  queueGroupIdParam,
  queueGroupRoomsBody,
  updateQueueGroupBody,
} from "./schemas.js";
import { clearQueueGroup, enqueueQueueGroup } from "./service.js";
import { roomWaitingCapacity } from "./waiting-capacity.js";

const enterpriseParam = { source: "params", field: "id" } as const;
const enterpriseIdParam = idParams;

async function authorizeQueueGroup(req: FastifyRequest, queueGroupId: number): Promise<boolean> {
  const fixtureMarker = await assertQueueGroupScope(pool, req.userId as number, queueGroupId);
  const enterpriseId = await queueGroupEnterpriseId(pool, queueGroupId);
  if (enterpriseId == null) throw new NotFoundError("Queue group not found", { queueGroupId });
  await assertCanManageEnterpriseJudging(req, enterpriseId);
  return fixtureMarker;
}

/**
 * H46: whoever may edit the queue may edit the rooms serving it. Returns that queue, which the
 * caller compares again once it holds the room's lock; null when the room serves none.
 */
export async function authorizeRoomCapacity(
  req: FastifyRequest,
  roomId: number,
): Promise<number | null> {
  const serving = await roomWaitingCapacity(pool, roomId);
  if (serving) {
    await authorizeQueueGroup(req, serving.queue_group_id);
    return serving.queue_group_id;
  }
  if (!(await userHasCapability(getRequestAuthorizationContext(req), CAPABILITIES.QUEUE_ADMIN))) {
    throw new ForbiddenError("Not allowed to edit this room's waiting capacity", { roomId });
  }
  return null;
}

/**
 * H46: gated like the list of judges, to global queue/sponsor admins or the enterprise's
 * own reps.
 */
export function registerQueueGroupRoutes(app: FastifyInstance): void {
  const typed = app.withTypeProvider<ZodTypeProvider>();

  const enterprisePolicy = {
    kind: "contextual",
    policy: "enterprise-judge-manage",
    resource: enterpriseParam,
  } as const;
  const enterprisePreviewPolicy = {
    ...enterprisePolicy,
    emailVerification: "none",
  } as const;

  typed.get(
    "/api/enterprises/:id/queue-groups",
    {
      preHandler: requireEnterpriseJudgeManager(enterpriseParam),
      config: { routeAccessPolicy: enterprisePolicy },
      schema: {
        params: enterpriseIdParam,
        summary: "List the enterprise's judging queues",
        description:
          "Every queue group the enterprise runs, with the challenges feeding each one, the rooms serving it, its merged judging form, and whether judging has already started for it. An enterprise with a single challenge has exactly one group and no choice to make; more than one group, or a group with more than one challenge, is what the shared-queue configuration screen edits.",
      },
    },
    async (req) => ({ groups: await listEnterpriseQueueGroups(req.params.id) }),
  );

  typed.post(
    "/api/enterprises/:id/queue-groups/preview-merge",
    {
      preHandler: requireEnterpriseJudgeManager(enterpriseParam),
      config: { routeAccessPolicy: enterprisePreviewPolicy },
      schema: {
        params: enterpriseIdParam,
        body: previewMergeBody,
        summary: "Preview a merged judging form",
        description:
          "The judging form merging this enterprise's challenges would produce, without writing anything: the de-duplicated union of their questions, how many duplicates were folded away, any question key renamed because two different questions claimed it, and the `scoring` the shared queue would take. Challenges outside the authorized enterprise are refused. Feeds the review step shown before the merge is confirmed.",
      },
    },
    async (req) => previewMergedPanel(req.params.id, req.body.challengeIds),
  );

  typed.post(
    "/api/enterprises/:id/queue-groups/merge",
    {
      preHandler: [requireEnterpriseJudgeManager(enterpriseParam), idempotencyGuard],
      config: { routeAccessPolicy: enterprisePolicy },
      schema: {
        params: enterpriseIdParam,
        body: mergeQueueGroupsBody,
        summary: "Merge challenges into one shared judging queue",
        description:
          "Moves the named challenges into a single queue group called `displayName`, renumbers their queues into one shared ordering, hands the rooms that served the absorbed queues to the merged one (without the waiting capacity they had of their own), keeps the highest waiting capacity of the merged queues, and stores the de-duplicated union of their judging forms as the group's own. Teams queued for more than one of the merged challenges are called once from then on, not once per challenge. Every challenge must belong to this enterprise, and the merge is refused once judging has started for any of them.",
      },
    },
    async (req, reply) => {
      const result = await mergeQueueGroups({
        enterpriseId: req.params.id,
        challengeIds: req.body.challengeIds,
        displayName: req.body.displayName,
        actorId: actor(req.userId),
        request: auditRequest(req),
      });
      reply.code(201);
      return result;
    },
  );

  typed.post(
    "/api/enterprises/:id/queue-groups/:queueGroupId/split",
    {
      preHandler: [requireEnterpriseJudgeManager(enterpriseParam), idempotencyGuard],
      config: { routeAccessPolicy: enterprisePolicy },
      schema: {
        params: enterpriseQueueGroupParam,
        summary: "Split a shared queue back into one queue per challenge",
        description:
          "Gives every challenge in the group its own queue again, each named after its challenge and scored with its own judging form; the merged form is discarded and every queue keeps the shared waiting capacity. Rooms keep serving the group that remains. Refused once judging has started for any of the group's challenges.",
      },
    },
    async (req) => ({
      groups: await splitQueueGroup({
        enterpriseId: req.params.id,
        queueGroupId: req.params.queueGroupId,
        actorId: actor(req.userId),
        request: auditRequest(req),
      }),
    }),
  );

  typed.get(
    "/api/queue/groups/:queueGroupId/queue",
    {
      config: {
        routeAccessPolicy: {
          kind: "contextual",
          policy: "queue-group-manage",
          resource: { source: "params", field: "queueGroupId" },
        },
      },
      schema: {
        params: queueGroupIdParam,
        summary: "Read a judging queue in order",
        description:
          "Every team in the queue, with its status, the room it was called into and its position: 1 is the next team to enter, the `called` teams come before the waiting ones, and a team already in a room or judged has none. `firstWaitingPosition` is the first number behind the called teams. A team queued for several challenges of a shared queue is one line, at its best position, naming every challenge it is in — the same dedupe the callable queue applies. Unlike a room's view this is keyed by the queue itself, so it also covers a queue no room serves yet and shows a queue served by two rooms once.",
      },
    },
    async (req) => {
      const fixtureMarker = await authorizeQueueGroup(req, req.params.queueGroupId);
      return queueGroupQueue(req.params.queueGroupId, fixtureMarker);
    },
  );

  typed.post(
    "/api/queue/groups/:queueGroupId/generate",
    {
      preHandler: idempotencyGuard,
      config: {
        routeAccessPolicy: {
          kind: "contextual",
          policy: "queue-group-manage",
          resource: { source: "params", field: "queueGroupId" },
        },
      },
      schema: {
        params: queueGroupIdParam,
        summary: "Generate one judging queue",
        description:
          "Adds the submitted projects of every challenge in this queue, with places drawn as in the draw of every queue (H29): the other queues keep their places, and the draw works around the people who are busy in them. Teams that already have a place here keep it and new ones go after them. `drawId` is null when there was nobody new.",
      },
    },
    async (req) => {
      await authorizeQueueGroup(req, req.params.queueGroupId);
      return enqueueQueueGroup(req.params.queueGroupId, actor(req.userId));
    },
  );

  typed.delete(
    "/api/queue/groups/:queueGroupId/entries",
    {
      preHandler: idempotencyGuard,
      config: {
        routeAccessPolicy: {
          kind: "contextual",
          policy: "queue-group-manage",
          resource: { source: "params", field: "queueGroupId" },
        },
      },
      schema: {
        params: queueGroupIdParam,
        summary: "Clear one judging queue",
        description:
          "Removes waiting and called teams from this queue while preserving the queue group and its configuration. It is refused after the first evaluation or while a team is in a judging room; a later generation can restore entries cleared by this action at the end of the queue.",
      },
    },
    async (req) => {
      await authorizeQueueGroup(req, req.params.queueGroupId);
      return clearQueueGroup(req.params.queueGroupId, actor(req.userId));
    },
  );

  typed.get(
    "/api/enterprises/:id/assignable-rooms",
    {
      preHandler: requireEnterpriseJudgeManager(enterpriseParam),
      config: { routeAccessPolicy: enterprisePolicy },
      schema: {
        params: enterpriseIdParam,
        summary: "List rooms this enterprise can route a queue to",
        description:
          "Rooms already serving one of the enterprise's queues, plus every room serving nothing yet, each with the queue it currently serves. Rooms held by another enterprise are excluded: moving a room between enterprises is a venue decision made on the rooms screen, not from a queue.",
      },
    },
    async (req) => ({ rooms: await assignableRooms(req.params.id) }),
  );

  typed.put(
    "/api/queue/groups/:queueGroupId/rooms",
    {
      preHandler: idempotencyGuard,
      config: {
        routeAccessPolicy: {
          kind: "contextual",
          policy: "queue-group-manage",
          resource: { source: "params", field: "queueGroupId" },
        },
      },
      schema: {
        params: queueGroupIdParam,
        body: queueGroupRoomsBody,
        summary: "Set which rooms serve this queue",
        description:
          "Replaces the queue's whole room set: rooms named here start serving it, rooms it held and are not named stop serving anything. A room serves one queue at a time, so naming a room takes it from another queue of the same enterprise; a room serving a different enterprise is refused. This is how a sponsor routes their own queues — an enterprise with two rooms can put both, one, or neither behind a given queue.",
      },
    },
    async (req) => {
      await authorizeQueueGroup(req, req.params.queueGroupId);
      return setQueueGroupRooms({
        queueGroupId: req.params.queueGroupId,
        roomIds: req.body.roomIds,
        actorId: actor(req.userId),
        request: auditRequest(req),
      });
    },
  );

  typed.patch(
    "/api/queue/groups/:queueGroupId",
    {
      config: {
        routeAccessPolicy: {
          kind: "contextual",
          policy: "queue-group-manage",
          resource: { source: "params", field: "queueGroupId" },
        },
      },
      schema: {
        params: queueGroupIdParam,
        body: updateQueueGroupBody,
        summary: "Update a judging queue",
        description:
          "Saves the queue name judges, teams and venue screens see. A shared queue may also update its single judging form and `scoring`: `none` runs the queue without a form, `each_judge` gives every judge a sheet and `room_scorer` one per room. After the first complete evaluation only the weights of the form can change, which recalculates every total; another `scoring` applies to the teams nobody has scored yet (H44). `maxInWaitingArea` is how many called teams each serving room holds at its door, in any queue, shared or not; rooms with their own value keep it, except when the queue has a single room. Permitted for a global queue/sponsor administrator or a representative of the group's enterprise.",
      },
    },
    async (req) => {
      await authorizeQueueGroup(req, req.params.queueGroupId);
      return updateQueueGroup({
        queueGroupId: req.params.queueGroupId,
        displayName: req.body.displayName,
        criteria: req.body.criteria,
        scoring: req.body.scoring,
        maxInWaitingArea: req.body.maxInWaitingArea,
        actorId: actor(req.userId),
        request: auditRequest(req),
      });
    },
  );
}
