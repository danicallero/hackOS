import { CAPABILITIES } from "@hackos/shared/capabilities";
import type { FastifyRequest, preHandlerHookHandler } from "fastify";
import { pool } from "../../db/pool.js";
import {
  type AuthorizationContext,
  getRequestAuthorizationContext,
  userHasCapability,
} from "../../lib/capabilities.js";
import { isSyntheticOperator } from "../../lib/fixture-subject-scope.js";
import type {
  ContextualPolicyResolver,
  ContextualResourceLocator,
} from "../../lib/route-policy.js";
import { ForbiddenError, NotFoundError, UnauthorizedError } from "../../runtime/errors.js";

export type ChallengeAccess = "admin" | "owner" | "assigned_judge";

export interface ChallengeResource {
  id: number;
  enterpriseId: number;
}

const editAccesses = new WeakMap<FastifyRequest, ChallengeAccess>();

function challengeIdFrom(request: FastifyRequest, locator: ContextualResourceLocator): number {
  const source = request[locator.source] as Record<string, unknown> | undefined;
  return Number(source?.[locator.field]);
}

/**
 * H44: ownership is challenges.author -> sponsors.id -> sponsors.enterprise_id; the user needs a
 * sponsor row on that enterprise.
 */
async function ownsChallenge(userId: number, challengeId: number): Promise<boolean> {
  const fixtureMarker = await isSyntheticOperator(pool, userId);
  const { rowCount } = await pool.query(
    `SELECT 1
       FROM challenges c
       JOIN sponsors author ON author.id = c.author
       JOIN sponsors mine ON mine.enterprise_id = author.enterprise_id
      WHERE c.id = $1 AND mine.user_id = $2 AND c.is_test_account = $3`,
    [challengeId, userId, fixtureMarker],
  );
  return (rowCount ?? 0) > 0;
}

async function ensureExists(challengeId: number, fixtureMarker: boolean): Promise<void> {
  const { rowCount } = await pool.query(
    `SELECT 1 FROM challenges WHERE id = $1 AND is_test_account = $2`,
    [challengeId, fixtureMarker],
  );
  if (rowCount === 0) throw new NotFoundError("Challenge not found", { challengeId });
}

/** H8 */
export async function isChallengeAdmin(context: AuthorizationContext): Promise<boolean> {
  return (
    (await userHasCapability(context, CAPABILITIES.QUEUE_ADMIN)) ||
    (await userHasCapability(context, CAPABILITIES.SPONSORS_MANAGE)) ||
    (await userHasCapability(context, CAPABILITIES.CHALLENGES_MANAGE))
  );
}

async function requireActiveChallengeUser(userId: number | null): Promise<number> {
  if (userId == null) throw new UnauthorizedError();
  const { rowCount } = await pool.query(
    `SELECT 1 FROM users WHERE id = $1 AND account_state = 'active' AND anonymized_at IS NULL`,
    [userId],
  );
  if (!rowCount) throw new UnauthorizedError("This account is closed or being removed");
  return userId;
}

/**
 * H44/H8: ownership alone grants a rep access, whatever their permissions. Challenge existence is
 * public, so a missing one 404s before any permission check. The service applies the publish gate
 * on general fields.
 */
export async function assertCanEditChallenge(
  context: AuthorizationContext,
  challengeId: number,
): Promise<ChallengeAccess> {
  const userId = await requireActiveChallengeUser(context.userId);
  const fixtureMarker = await isSyntheticOperator(pool, userId);
  await ensureExists(challengeId, fixtureMarker);

  if (await isChallengeAdmin(context)) return "admin";
  if (await ownsChallenge(userId, challengeId)) return "owner";
  throw new ForbiddenError("Not allowed to edit this challenge", { challengeId });
}

/** H44: sponsors preview the panel before judging, as do the people who judge or run the queue. */
async function assertCanViewPanel(
  context: AuthorizationContext,
  challengeId: number,
): Promise<void> {
  const userId = await requireActiveChallengeUser(context.userId);
  const fixtureMarker = await isSyntheticOperator(pool, userId);
  await ensureExists(challengeId, fixtureMarker);
  if (await isChallengeAdmin(context)) return;
  if (
    (await userHasCapability(context, CAPABILITIES.JUDGE_PANEL)) ||
    (await userHasCapability(context, CAPABILITIES.QUEUE_OPERATE))
  ) {
    return;
  }
  const assigned = await pool.query(
    `SELECT 1
       FROM challenges c
       JOIN sponsors author ON author.id = c.author
       JOIN enterprise_judge_links j
         ON j.enterprise_id = author.enterprise_id AND j.user_id = $1
      WHERE c.id = $2 AND c.is_test_account = $3
      LIMIT 1`,
    [userId, challengeId, fixtureMarker],
  );
  if (assigned.rowCount) return;
  throw new ForbiddenError("Not allowed to view this panel", { challengeId });
}

/** H44/H46: admin access is global; sponsor and judge links are exact. */
export const challengeAccessPolicy: ContextualPolicyResolver<ChallengeResource> = {
  name: "challenge-access",
  async resolve(request, locator) {
    const id = challengeIdFrom(request, locator);
    const fixtureMarker =
      request.userId == null ? false : await isSyntheticOperator(pool, request.userId);
    const { rows } = await pool.query(
      `SELECT c.id, author.enterprise_id
         FROM challenges c JOIN sponsors author ON author.id = c.author
        WHERE c.id = $1 AND c.is_test_account = $2`,
      [id, fixtureMarker],
    );
    if (!rows[0]) throw new NotFoundError("Challenge not found", { challengeId: id });
    return { id: Number(rows[0].id), enterpriseId: Number(rows[0].enterprise_id) };
  },
  async authorize(request, challenge) {
    await assertCanViewPanel(getRequestAuthorizationContext(request), challenge.id);
  },
};

/** Assigned judges may view, never alter, a challenge. */
export function requireChallengeEdit(locator: ContextualResourceLocator): preHandlerHookHandler {
  return async (request) => {
    const challenge = await challengeAccessPolicy.resolve(request, locator);
    editAccesses.set(
      request,
      await assertCanEditChallenge(getRequestAuthorizationContext(request), challenge.id),
    );
  };
}

export function challengeEditAccessFor(request: FastifyRequest): ChallengeAccess {
  const result = editAccesses.get(request);
  if (!result)
    throw new Error("Challenge edit access missing: requireChallengeEdit must run first");
  return result;
}

export function requireChallengeAccess(locator: ContextualResourceLocator): preHandlerHookHandler {
  return async (request) => {
    const challenge = await challengeAccessPolicy.resolve(request, locator);
    await challengeAccessPolicy.authorize(request, challenge);
  };
}

export const requireChallengeListAccess: preHandlerHookHandler = async (request) => {
  const userId = await requireActiveChallengeUser(request.userId);
  if (await isChallengeAdmin(getRequestAuthorizationContext(request))) return;
  const relationship = await pool.query(
    `SELECT 1 FROM enterprise_judge_links j JOIN enterprises e ON e.id = j.enterprise_id
      WHERE j.user_id = $1 AND e.event_key = current_edition()
     LIMIT 1`,
    [userId],
  );
  if (!relationship.rowCount) throw new ForbiddenError("Not allowed to list challenges");
};
