import { CAPABILITIES, type Capability } from "@hackos/shared/capabilities";
import type { FastifyReply, FastifyRequest, preHandlerHookHandler } from "fastify";
import { pool } from "../../db/pool.js";
import { getRequestAuthorizationContext, userHasCapability } from "../../lib/capabilities.js";
import { fixtureRoomIds } from "../../lib/fixture-queue-scope.js";
import { ForbiddenError, UnauthorizedError } from "../../runtime/errors.js";
import {
  assertQueueChallengeScope,
  assertQueueEntryScope,
  assertQueueRepoScope,
  assertQueueRoomScope,
} from "./fixture-scope.js";
import { assertEntryInScope, markEntryScopeVerified, resolveReviewScope } from "./reviews.js";

type ParamName = "roomId" | "challengeId" | "entryId" | "repoId";

function numberParam(req: FastifyRequest, name: ParamName): number {
  const params = req.params as Partial<Record<ParamName, unknown>>;
  return Number(params[name]);
}

async function requireUser(req: FastifyRequest): Promise<number> {
  if (req.userId == null) throw new UnauthorizedError();
  return req.userId;
}

async function hasAnyCapability(
  req: FastifyRequest,
  capabilities: readonly Capability[],
): Promise<boolean> {
  const context = getRequestAuthorizationContext(req);
  for (const capability of capabilities) {
    if (await userHasCapability(context, capability)) return true;
  }
  return false;
}

/** H46 */
async function judgesChallenge(userId: number, challengeId: number): Promise<boolean> {
  const { rowCount } = await pool.query(
    `SELECT 1
       FROM challenges c
       JOIN sponsors author ON author.id = c.author
       JOIN enterprise_judge_links j
         ON j.enterprise_id = author.enterprise_id AND j.user_id = $1
      WHERE c.id = $2
      LIMIT 1`,
    [userId, challengeId],
  );
  return rowCount !== 0;
}

/** A room with no queue_group grants nobody contextual access. */
async function judgesRoomEnterprise(userId: number, roomId: number): Promise<boolean> {
  const { rowCount } = await pool.query(
    `SELECT 1
       FROM room_queue_groups rqg
       JOIN queue_groups qg ON qg.id = rqg.queue_group_id
       JOIN enterprise_judge_links j
         ON j.enterprise_id = qg.enterprise_id AND j.user_id = $1
      WHERE rqg.room_id = $2
      LIMIT 1`,
    [userId, roomId],
  );
  return rowCount !== 0;
}

/**
 * Sponsor ownership follows the room's pool (`room_enterprises`), not its serving queue:
 * a room belongs to an enterprise even while serving none of its queues.
 */
async function ownsRoomEnterprise(userId: number, roomId: number): Promise<boolean> {
  const { rowCount } = await pool.query(
    `SELECT 1
       FROM room_enterprises re
       JOIN sponsors mine ON mine.enterprise_id = re.enterprise_id
      WHERE re.room_id = $2 AND mine.user_id = $1
      LIMIT 1`,
    [userId, roomId],
  );
  return rowCount !== 0;
}

async function judgesEntry(userId: number, entryId: number): Promise<boolean> {
  const { rowCount } = await pool.query(
    `SELECT 1
       FROM queue_entries qe
       JOIN challenges c ON c.id = qe.challenge_id
       JOIN sponsors author ON author.id = c.author
       JOIN enterprise_judge_links j
         ON j.enterprise_id = author.enterprise_id AND j.user_id = $1
      WHERE qe.id = $2
      LIMIT 1`,
    [userId, entryId],
  );
  return rowCount !== 0;
}

async function judgesRepoChallenge(userId: number, repoId: number): Promise<boolean> {
  const { rowCount } = await pool.query(
    `SELECT 1
       FROM queue_entries qe
       JOIN challenges c ON c.id = qe.challenge_id
       JOIN sponsors author ON author.id = c.author
       JOIN enterprise_judge_links j
         ON j.enterprise_id = author.enterprise_id AND j.user_id = $1
      WHERE qe.repo_id = $2
      LIMIT 1`,
    [userId, repoId],
  );
  return rowCount !== 0;
}

function actorMarker(req: FastifyRequest): Promise<boolean> {
  return getRequestAuthorizationContext(req).actorIsSyntheticOperator;
}

/** A lookup started early must not surface as unhandled if an earlier check throws first. */
function started<T>(promise: Promise<T>): Promise<T> {
  promise.catch(() => undefined);
  return promise;
}

function denied(resource: string, details: Record<string, unknown> = {}): never {
  throw new ForbiddenError(`Not allowed to access this ${resource}`, details);
}

/**
 * H29-H46: relationship access is bound to the loaded target row, never a caller-supplied
 * parent identifier.
 */
/** The fixture-scope verdict wins over any grant. */
function judgeOrCapabilityGuard(
  param: ParamName,
  resource: string,
  assertScope: (userId: number, id: number, marker: Promise<boolean>) => Promise<unknown>,
  hasRelationship: (userId: number, id: number) => Promise<boolean>,
): (...capabilities: Capability[]) => preHandlerHookHandler {
  return (...capabilities) =>
    async (req: FastifyRequest, _reply: FastifyReply) => {
      const userId = await requireUser(req);
      const id = numberParam(req, param);
      const granted = started(hasAnyCapability(req, capabilities));
      await assertScope(userId, id, actorMarker(req));
      if (await granted) return;
      if (await hasRelationship(userId, id)) return;
      denied(resource, { [param]: id, capabilities });
    };
}

export const requireRoomJudgeOrCapability = judgeOrCapabilityGuard(
  "roomId",
  "room",
  (userId, id, marker) => assertQueueRoomScope(pool, userId, id, marker),
  judgesRoomEnterprise,
);

/** H46: the owning sponsor representative may read the room. */
export const requireRoomAccessOrCapability = judgeOrCapabilityGuard(
  "roomId",
  "room",
  (userId, id, marker) => assertQueueRoomScope(pool, userId, id, marker),
  async (userId, roomId) =>
    (await judgesRoomEnterprise(userId, roomId)) || ownsRoomEnterprise(userId, roomId),
);

/** H46 */
export const requireRoomAssignmentsAccess: preHandlerHookHandler = async (req) => {
  const userId = await requireUser(req);
  const roomId = numberParam(req, "roomId");
  const isAdmin = started(
    userHasCapability(getRequestAuthorizationContext(req), CAPABILITIES.QUEUE_ADMIN),
  );
  await assertQueueRoomScope(pool, userId, roomId, actorMarker(req));
  if (await isAdmin) return;
  if (await ownsRoomEnterprise(userId, roomId)) return;
  denied("room assignments", { roomId });
};

export const requireChallengeJudgeOrCapability = judgeOrCapabilityGuard(
  "challengeId",
  "challenge",
  (userId, id, marker) => assertQueueChallengeScope(pool, userId, id, marker),
  judgesChallenge,
);

export const requireRepoJudgeOrCapability = judgeOrCapabilityGuard(
  "repoId",
  "repo's queue entries",
  (userId, id, marker) => assertQueueRepoScope(pool, userId, id, marker),
  judgesRepoChallenge,
);

export function requireEntryJudgeOrCapability(
  ...capabilities: Capability[]
): preHandlerHookHandler {
  return async (req: FastifyRequest, _reply: FastifyReply) => {
    await assertEntryJudgeAccess(req, numberParam(req, "entryId"), capabilities);
  };
}

const accessibleRoomIdsByRequest = new WeakMap<FastifyRequest, Promise<number[] | null>>();

/** An association never turns into global room access. */
export function accessibleRoomIds(req: FastifyRequest): Promise<number[] | null> {
  let result = accessibleRoomIdsByRequest.get(req);
  if (!result) {
    result = loadAccessibleRoomIds(req);
    accessibleRoomIdsByRequest.set(req, result);
  }
  return result;
}

async function loadAccessibleRoomIds(req: FastifyRequest): Promise<number[] | null> {
  const roomIds = await loadAccessibleRoomIdsAnyEdition(req);
  if (roomIds === null || roomIds.length === 0) return roomIds;
  // Multi-edition: only the viewed edition's rooms.
  const { rows } = await pool.query<{ id: number }>(
    `SELECT id FROM rooms WHERE id = ANY($1::int[]) AND event_key = current_edition() ORDER BY id`,
    [roomIds],
  );
  return rows.map((row) => row.id);
}

async function loadAccessibleRoomIdsAnyEdition(req: FastifyRequest): Promise<number[] | null> {
  const userId = await requireUser(req);
  const context = getRequestAuthorizationContext(req);
  const [scopedRoomIds, isOperator, isAdmin] = await Promise.all([
    fixtureRoomIds(pool, userId, context.actorIsSyntheticOperator),
    userHasCapability(context, CAPABILITIES.QUEUE_OPERATE),
    userHasCapability(context, CAPABILITIES.QUEUE_ADMIN),
  ]);
  if (isOperator || isAdmin) return scopedRoomIds;
  if (scopedRoomIds.length === 0) return [];
  const { rows } = await pool.query(
    `SELECT DISTINCT rqg.room_id
       FROM room_queue_groups rqg
       JOIN queue_groups qg ON qg.id = rqg.queue_group_id
       JOIN enterprise_judge_links j
         ON j.enterprise_id = qg.enterprise_id AND j.user_id = $1
      WHERE rqg.room_id = ANY($2::int[])
      ORDER BY rqg.room_id ASC`,
    [userId, scopedRoomIds],
  );
  return rows.map((row: { room_id: number }) => row.room_id);
}

export const requireRoomListAccess: preHandlerHookHandler = async (req) => {
  const roomIds = await accessibleRoomIds(req);
  if (roomIds !== null && roomIds.length === 0) {
    // Global queue admins/operators must reach the empty-state screen to create the first
    // room; contextual callers with no relationship are denied rather than shown an empty list.
    const context = getRequestAuthorizationContext(req);
    if (
      (await userHasCapability(context, CAPABILITIES.QUEUE_ADMIN)) ||
      (await userHasCapability(context, CAPABILITIES.QUEUE_OPERATE))
    ) {
      return;
    }
    denied("queue rooms");
  }
};

/** H40: whoever may export any challenge, whatever they judge. */
export const requireAllQueuesExport: preHandlerHookHandler = async (req) => {
  await requireUser(req);
  if (
    !(await hasAnyCapability(req, [CAPABILITIES.JUDGING_EXPORT])) ||
    !(await hasAnyCapability(req, [CAPABILITIES.QUEUE_ADMIN, CAPABILITIES.PROJECTS_READ]))
  )
    denied("queue export", { capability: CAPABILITIES.JUDGING_EXPORT });
};

/** H40 */
export function requireChallengeExport(): preHandlerHookHandler {
  return async (req) => {
    const userId = await requireUser(req);
    if (
      !(await userHasCapability(getRequestAuthorizationContext(req), CAPABILITIES.JUDGING_EXPORT))
    ) {
      denied("challenge export", { capability: CAPABILITIES.JUDGING_EXPORT });
    }
    await assertQueueChallengeScope(
      pool,
      userId,
      numberParam(req, "challengeId"),
      actorMarker(req),
    );
    if (
      (await hasAnyCapability(req, [CAPABILITIES.QUEUE_ADMIN, CAPABILITIES.PROJECTS_READ])) ||
      (await judgesChallenge(userId, numberParam(req, "challengeId")))
    ) {
      return;
    }
    denied("challenge export", { challengeId: numberParam(req, "challengeId") });
  };
}

/** H46 */
export const requireReviewScopeAccess: preHandlerHookHandler = async (req) => {
  const userId = await requireUser(req);
  const scope = started(resolveReviewScope(getRequestAuthorizationContext(req)));
  const query = req.query as Partial<{ challengeId: number; roomId: number }>;
  const marker = actorMarker(req);
  // Outsiders must get Forbidden before the filters are validated.
  await scope;
  if (query.challengeId != null) {
    await assertQueueChallengeScope(pool, userId, query.challengeId, marker);
  }
  if (query.roomId != null) {
    await assertQueueRoomScope(pool, userId, query.roomId, marker);
  }
};

export const requireReviewEntryAccess: preHandlerHookHandler = async (req) => {
  const userId = await requireUser(req);
  const entryId = numberParam(req, "entryId");
  const scope = started(resolveReviewScope(getRequestAuthorizationContext(req)));
  await assertQueueEntryScope(pool, userId, entryId, actorMarker(req));
  const resolved = await scope;
  // The assert above is authoritative for this request.
  markEntryScopeVerified(resolved, entryId);
  await assertEntryInScope(resolved, entryId);
};

/** H46, #892: shared by HTTP and multiplexed entry subscriptions. */
export async function assertEntryJudgeAccess(
  req: FastifyRequest,
  entryId: number,
  capabilities: readonly Capability[] = [CAPABILITIES.JUDGE_PANEL],
): Promise<void> {
  const userId = await requireUser(req);
  const granted = started(hasAnyCapability(req, capabilities));
  await assertQueueEntryScope(pool, userId, entryId, actorMarker(req));
  if (await granted) return;
  if (await judgesEntry(userId, entryId)) return;
  denied("queue entry", { entryId, capabilities });
}
