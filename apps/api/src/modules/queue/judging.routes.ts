import { CAPABILITIES } from "@hackos/shared/capabilities";
import { SSE_TOPICS } from "@hackos/shared/events";
import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { pool } from "../../db/pool.js";
import { getRequestAuthorizationContext, requireCapability } from "../../lib/capabilities.js";
import { sendCsv } from "../../lib/csv.js";
import { isSyntheticOperator } from "../../lib/fixture-subject-scope.js";
import { contentDisposition } from "../../lib/http-headers.js";
import { idempotencyGuard } from "../../lib/idempotency.js";
import { subscribe } from "../../lib/sse.js";
import { readablePhotoUrls } from "../directory/photo-links.js";
import { actor } from "./actor.js";
import { broadcastReviewChanged } from "./broadcast.js";
import {
  requireAllQueuesExport,
  requireChallengeExport,
  requireChallengeJudgeOrCapability,
  requireEntryJudgeOrCapability,
  requireReviewEntryAccess,
  requireReviewScopeAccess,
} from "./contextual-access.js";
import { exportAllQueuesCsv, exportEvaluationsCsv, exportQueueCsv } from "./exports.js";
import {
  getAttemptReview,
  joinJudgingSession,
  leaveJudgingSession,
  listActiveJudgingSessions,
  listAttemptReviewVersions,
  searchChallengeQueue,
  upsertAttemptReview,
} from "./judging.js";
import {
  acquireReviewFieldLease,
  listReviewFieldLeases,
  releaseReviewFieldLease,
  releaseReviewFieldLeases,
} from "./review-leases.js";
import {
  assertEntryInScope,
  exportReviewsCsv,
  getReviewDetail,
  listReviewFacets,
  listReviewsPage,
  resolveReviewScope,
  sendReviewMessage,
} from "./reviews.js";
import {
  challengeIdParam,
  entryIdParam,
  reviewLeaseBody,
  reviewMessageBody,
  reviewPatchBody,
  reviewsPageQuery,
  reviewsQuery,
  searchQuery,
  sessionJoinBody,
} from "./schemas.js";

/** H36, H37, H40 */
export function registerJudgingRoutes(app: FastifyInstance): void {
  const typed = app.withTypeProvider<ZodTypeProvider>();

  const judgePanel = requireEntryJudgeOrCapability(CAPABILITIES.JUDGE_PANEL);
  const judgeOrOperateEntry = requireEntryJudgeOrCapability(
    CAPABILITIES.JUDGE_PANEL,
    CAPABILITIES.QUEUE_OPERATE,
  );
  const judgeOrOperateChallenge = requireChallengeJudgeOrCapability(
    CAPABILITIES.JUDGE_PANEL,
    CAPABILITIES.QUEUE_OPERATE,
  );

  typed.get(
    "/api/queue/entries/:entryId/review",
    {
      preHandler: judgePanel,
      config: {
        routeAccessPolicy: {
          kind: "contextual",
          policy: "queue-entry-judge",
          resource: { source: "params", field: "entryId" },
        },
      },
      schema: {
        summary: "Read a team's evaluation",
        description:
          "The attempt's evaluation with its answers and notes, for the judge panel (H36).",
        params: entryIdParam,
      },
    },
    async (req) => getAttemptReview(req.params.entryId),
  );

  typed.get(
    "/api/queue/entries/:entryId/stream",
    {
      preHandler: judgePanel,
      config: {
        routeAccessPolicy: {
          kind: "contextual",
          policy: "queue-entry-judge",
          resource: { source: "params", field: "entryId" },
        },
      },
      schema: {
        params: entryIdParam,
        summary: "Collaborative judging stream for one queue entry",
        description:
          "Authenticated, entry-scoped SSE invalidations for collaborative judging. The client refetches the review and active judge sessions; no review payload crosses the stream.",
      },
    },
    async (req, reply) =>
      subscribe(`${SSE_TOPICS.QUEUE_REVIEW_PREFIX}${req.params.entryId}`, req, reply),
  );

  // #850: text answers and notes need a server-enforced editing lease; other answers keep
  // H36's field-level merge.
  typed.patch(
    "/api/queue/entries/:entryId/review",
    {
      preHandler: judgePanel,
      config: {
        routeAccessPolicy: {
          kind: "contextual",
          policy: "queue-entry-judge",
          resource: { source: "params", field: "entryId" },
        },
      },
      schema: {
        summary: "Save a team's evaluation",
        description:
          "Upserts answers and notes. Numeric and select answers merge per field (H36); text answers and notes need a short-lived editing lease held by the caller (#850).",
        params: entryIdParam,
        body: reviewPatchBody,
      },
    },
    async (req) =>
      upsertAttemptReview(req.params.entryId, actor(req.userId), req.body, {
        enforceFieldLeases: true,
      }),
  );

  typed.get(
    "/api/queue/entries/:entryId/review/leases",
    {
      preHandler: judgePanel,
      config: {
        routeAccessPolicy: {
          kind: "contextual",
          policy: "queue-entry-judge",
          resource: { source: "params", field: "entryId" },
        },
      },
      schema: {
        params: entryIdParam,
        summary: "Active text-field editing leases",
        description:
          "Lists unexpired editing leases for private notes and text answers on this evaluation. Leases expire automatically after inactivity.",
      },
    },
    async (req) => listReviewFieldLeases(req.params.entryId),
  );

  typed.put(
    "/api/queue/entries/:entryId/review/leases",
    {
      preHandler: judgePanel,
      config: {
        routeAccessPolicy: {
          kind: "contextual",
          policy: "queue-entry-judge",
          resource: { source: "params", field: "entryId" },
        },
      },
      schema: {
        params: entryIdParam,
        body: reviewLeaseBody,
        summary: "Acquire or refresh a text-field editing lease",
        description:
          "Claims one private-notes or text-answer field for this judge for a short lease. A different active owner receives a conflict; abandoned leases expire automatically.",
      },
    },
    async (req) => {
      const lease = await acquireReviewFieldLease(
        req.params.entryId,
        actor(req.userId),
        req.body.field,
      );
      await broadcastReviewChanged(req.params.entryId);
      return lease;
    },
  );

  typed.delete(
    "/api/queue/entries/:entryId/review/leases",
    {
      preHandler: judgePanel,
      config: {
        routeAccessPolicy: {
          kind: "contextual",
          policy: "queue-entry-judge",
          resource: { source: "params", field: "entryId" },
        },
      },
      schema: {
        params: entryIdParam,
        body: reviewLeaseBody,
        summary: "Release a text-field editing lease",
        description:
          "Releases the caller's lease for one private-notes or text-answer field. Releasing another judge's lease is a no-op.",
      },
    },
    async (req) => {
      const released = await releaseReviewFieldLease(
        req.params.entryId,
        actor(req.userId),
        req.body.field,
      );
      if (released) {
        await broadcastReviewChanged(req.params.entryId);
      }
      return released;
    },
  );

  typed.get(
    "/api/queue/entries/:entryId/review/versions",
    {
      preHandler: judgePanel,
      config: {
        routeAccessPolicy: {
          kind: "contextual",
          policy: "queue-entry-judge",
          resource: { source: "params", field: "entryId" },
        },
      },
      schema: {
        summary: "List evaluation versions",
        description: "Saved versions of the attempt's evaluation, for the judge panel (H36).",
        params: entryIdParam,
      },
    },
    async (req) => listAttemptReviewVersions(req.params.entryId),
  );

  // H36
  typed.post(
    "/api/queue/entries/:entryId/session",
    {
      preHandler: judgePanel,
      config: {
        routeAccessPolicy: {
          kind: "contextual",
          policy: "queue-entry-judge",
          resource: { source: "params", field: "entryId" },
        },
      },
      schema: {
        summary: "Join the judging session",
        description:
          "Registers the caller's presence on the team's evaluation so other judges see who is reviewing it (H36).",
        params: entryIdParam,
        body: sessionJoinBody,
      },
    },
    async (req) => joinJudgingSession(req.params.entryId, actor(req.userId), req.body.roomId),
  );

  typed.delete(
    "/api/queue/entries/:entryId/session",
    {
      preHandler: judgePanel,
      config: {
        routeAccessPolicy: {
          kind: "contextual",
          policy: "queue-entry-judge",
          resource: { source: "params", field: "entryId" },
        },
      },
      schema: {
        summary: "Leave the judging session",
        description:
          "Removes the caller's presence and releases their editing leases on the evaluation (H36).",
        params: entryIdParam,
      },
    },
    async (req) => {
      const judgeId = actor(req.userId);
      const session = await leaveJudgingSession(req.params.entryId, judgeId);
      const released = await releaseReviewFieldLeases(pool, req.params.entryId, judgeId);
      if (released.length && !session) {
        await broadcastReviewChanged(req.params.entryId);
      }
      return session;
    },
  );

  typed.get(
    "/api/queue/entries/:entryId/sessions",
    {
      preHandler: judgeOrOperateEntry,
      config: {
        routeAccessPolicy: {
          kind: "contextual",
          policy: "queue-entry-operate",
          resource: { source: "params", field: "entryId" },
        },
      },
      schema: {
        summary: "List active judging sessions",
        description:
          "Judges currently present on the team's evaluation (H36). `photoUrl` is null unless the caller may read that photo (GET /api/users/:id/photo).",
        params: entryIdParam,
      },
    },
    async (req) => {
      const sessions = await listActiveJudgingSessions(req.params.entryId);
      const photos = await readablePhotoUrls(
        getRequestAuthorizationContext(req),
        sessions.map((session) => session.judge_id),
      );
      return sessions.map((session) => ({
        ...session,
        photoUrl: photos.get(session.judge_id) ?? null,
      }));
    },
  );

  // H37: review existence lets the UI open the evaluation instead of creating a second one.
  typed.get(
    "/api/queue/challenges/:challengeId/search",
    {
      preHandler: judgeOrOperateChallenge,
      config: {
        routeAccessPolicy: {
          kind: "contextual",
          policy: "challenge-judge",
          resource: { source: "params", field: "challengeId" },
        },
      },
      schema: {
        summary: "Search a challenge queue",
        description:
          "Finds a team by project name, project id or entry id across the challenge and its sibling challenges. Results say whether an evaluation already exists, so the UI opens it instead of creating another (H37).",
        params: challengeIdParam,
        querystring: searchQuery,
      },
    },
    async (req) =>
      searchChallengeQueue(
        req.params.challengeId,
        req.query.q,
        await isSyntheticOperator(pool, req.userId!),
      ),
  );

  // H40
  typed.get(
    "/api/queue/challenges/:challengeId/export/queue.csv",
    {
      preHandler: requireChallengeExport(),
      config: {
        routeAccessPolicy: {
          kind: "contextual",
          policy: "challenge-export",
          resource: { source: "params", field: "challengeId" },
        },
      },
      schema: {
        summary: "Export the challenge queue as CSV",
        description: "CSV download of the challenge's queue entries (H40).",
        params: challengeIdParam,
      },
    },
    async (req, reply) => {
      reply.header("content-type", "text/csv; charset=utf-8");
      reply.header(
        "content-disposition",
        contentDisposition(`challenge-${req.params.challengeId}-queue.csv`),
      );
      return exportQueueCsv(req.params.challengeId, await isSyntheticOperator(pool, req.userId!));
    },
  );

  // H40
  typed.get(
    "/api/queue/export/queues.csv",
    {
      preHandler: requireAllQueuesExport,
      config: {
        routeAccessPolicy: { kind: "contextual", policy: "all-queues-export" },
      },
      schema: {
        summary: "Export every queue as CSV",
        description:
          "One CSV with every queue of the edition, as a paper fallback: queue, room (the assigned one, or every room that may call the team), position, project, status and estimated call time in the event's time zone. One row per team and queue. Needs the judging export plus queue administration or project reading, the grants that already open every challenge's export (H40).",
      },
    },
    async (req, reply) =>
      sendCsv(
        reply,
        "queues.csv",
        await exportAllQueuesCsv(await isSyntheticOperator(pool, req.userId!)),
      ),
  );

  typed.get(
    "/api/queue/challenges/:challengeId/export/evaluations.csv",
    {
      preHandler: requireChallengeExport(),
      config: {
        routeAccessPolicy: {
          kind: "contextual",
          policy: "challenge-export",
          resource: { source: "params", field: "challengeId" },
        },
      },
      schema: {
        summary: "Export challenge evaluations as CSV",
        description: "CSV download of the challenge's evaluations (H40).",
        params: challengeIdParam,
      },
    },
    async (req, reply) => {
      reply.header("content-type", "text/csv; charset=utf-8");
      reply.header(
        "content-disposition",
        contentDisposition(`challenge-${req.params.challengeId}-evaluations.csv`),
      );
      return exportEvaluationsCsv(
        req.params.challengeId,
        await isSyntheticOperator(pool, req.userId!),
      );
    },
  );

  // Scoping is enforced by resolveReviewScope/listReviews, not a capability flag (see
  // reviews.ts).
  typed.get(
    "/api/queue/reviews",
    {
      preHandler: requireReviewScopeAccess,
      config: {
        routeAccessPolicy: {
          kind: "contextual",
          policy: "review-list",
          resource: { source: "query", field: "challengeId" },
        },
      },
      schema: {
        summary: "List evaluations",
        description:
          "Evaluations of the viewed edition across challenges. Admins see every challenge inside their fixture boundary; sponsor representatives only their own enterprise's, enforced in the query rather than by a capability. Filters: `challengeId` (any challenge the project applied to), `queueGroupId`, `roomId`, `judgeId` (an author of the evaluation), `status` (`draft`, `submitted`, `none`) and `q` (accent-insensitive words matched against queue, challenges, project, room and judges). `sort` is a comma-separated list of `key:asc|desc` with keys `challenge`, `room`, `project`, `status`, `nota`; ties fall back to queue, project, entry. Without `limit` every evaluation is returned; with `limit` (1-200) and `offset` the response is one page and adds `total`, the number of evaluations all filters match, and `counts`, the matches of every filter except `status` split into `submitted`, `draft` and `none`. Never cached.",
        querystring: reviewsPageQuery,
      },
    },
    async (req, reply) => {
      reply.header("cache-control", "private, no-store");
      const scope = await resolveReviewScope(getRequestAuthorizationContext(req));
      const { reviews, total, counts } = await listReviewsPage(scope, req.query, req.query);
      return req.query.limit === undefined ? { reviews } : { reviews, total, counts };
    },
  );

  typed.get(
    "/api/queue/reviews/facets",
    {
      preHandler: requireReviewScopeAccess,
      config: {
        routeAccessPolicy: {
          kind: "contextual",
          policy: "review-list",
          resource: { source: "query", field: "challengeId" },
        },
      },
      schema: {
        summary: "List evaluation filter choices",
        description:
          "Queues, challenges, rooms and judges that appear in the evaluations the caller's scope reaches, for the filters of the evaluations list. Independent of any active filter. Never cached.",
      },
    },
    async (req, reply) => {
      reply.header("cache-control", "private, no-store");
      return listReviewFacets(await resolveReviewScope(getRequestAuthorizationContext(req)));
    },
  );

  typed.get(
    "/api/queue/reviews/:entryId",
    {
      preHandler: requireReviewEntryAccess,
      config: {
        routeAccessPolicy: {
          kind: "contextual",
          policy: "review",
          resource: { source: "params", field: "entryId" },
        },
      },
      schema: {
        params: entryIdParam,
        summary: "Review detail",
        description:
          "Project details, the queue name, every challenge the project applied to in that queue, the judging panel questions with the answers recorded for this entry, and the evaluation's edit history. Global queue administrators reach any entry in their fixture boundary; a sponsor rep only entries of their own enterprise's challenges (403 otherwise).",
      },
    },
    async (req, reply) => {
      reply.header("cache-control", "private, no-store");
      return getReviewDetail(
        await resolveReviewScope(getRequestAuthorizationContext(req)),
        req.params.entryId,
      );
    },
  );

  // H53: audited because this correction happens outside the room.
  typed.patch(
    "/api/queue/reviews/:entryId",
    {
      preHandler: [requireReviewEntryAccess, idempotencyGuard],
      config: {
        routeAccessPolicy: {
          kind: "contextual",
          policy: "review",
          resource: { source: "params", field: "entryId" },
        },
      },
      schema: {
        params: entryIdParam,
        body: reviewPatchBody,
        summary: "Update a review from the overview",
        description:
          "Edits an evaluation's answers, notes or submitted state out of band. Answers are validated against the challenge's judging panel; submitting requires every required question answered. Every save is versioned and audited.",
      },
    },
    async (req) => {
      const scope = await resolveReviewScope(getRequestAuthorizationContext(req));
      await assertEntryInScope(scope, req.params.entryId);
      return upsertAttemptReview(req.params.entryId, actor(req.userId), req.body, { audit: true });
    },
  );

  // H46: needs the comms capability on top of review visibility.
  typed.post(
    "/api/queue/reviews/:entryId/message",
    {
      preHandler: [
        requireReviewEntryAccess,
        requireCapability(CAPABILITIES.NOTIFICATIONS_SEND),
        idempotencyGuard,
      ],
      config: {
        routeAccessPolicy: {
          kind: "contextual",
          policy: "review-message",
          resource: { source: "params", field: "entryId" },
        },
      },
      schema: {
        params: entryIdParam,
        body: reviewMessageBody,
        summary: "Message the team of a review",
        description:
          "Sends a free-text message to every member of the evaluated team through the mandatory queue notification category (inbox, email and push), so it cannot be silenced by notification preferences. Audited. Returns the number of recipients reached.",
      },
    },
    async (req) => {
      const scope = await resolveReviewScope(getRequestAuthorizationContext(req));
      return sendReviewMessage(scope, req.params.entryId, actor(req.userId), req.body.message);
    },
  );

  typed.get(
    "/api/queue/reviews/export.csv",
    {
      preHandler: requireReviewScopeAccess,
      config: {
        routeAccessPolicy: {
          kind: "contextual",
          policy: "review-export",
          resource: { source: "query", field: "challengeId" },
        },
      },
      schema: {
        summary: "Export evaluations as CSV",
        description:
          "CSV download of the evaluations the caller's scope allows (H40). Accepts the same filters and `sort` as the evaluations list and is never paged.",
        querystring: reviewsQuery,
      },
    },
    async (req, reply) => {
      const scope = await resolveReviewScope(getRequestAuthorizationContext(req));
      reply.header("content-type", "text/csv; charset=utf-8");
      reply.header("content-disposition", contentDisposition("reviews.csv"));
      return exportReviewsCsv(scope, req.query);
    },
  );
}
