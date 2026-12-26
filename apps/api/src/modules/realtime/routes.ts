import { CAPABILITIES } from "@hackos/shared/capabilities";
import { REALTIME_LIMITS, REALTIME_SCOPES, SSE_TOPICS } from "@hackos/shared/events";
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { pool } from "../../db/pool.js";
import { campaignsTopicForFixture, logisticsTopicForFixture } from "../../lib/active-broadcast.js";
import {
  assertActiveAuthenticatedUser,
  createAuthorizationContext,
  userHasCapability,
} from "../../lib/capabilities.js";
import { type SseSubscription, subscribeMany } from "../../lib/sse.js";
import { BadRequestError, ForbiddenError, UnauthorizedError } from "../../runtime/errors.js";
import { requireScopedRefreshAccess, scopedRefreshTopic } from "../access/access.js";
import { queueTopicForFixture } from "../queue/broadcast.js";
import { assertEntryJudgeAccess } from "../queue/contextual-access.js";

const REVIEW_SCOPE_PATTERN = /^review:[1-9]\d{0,9}$/;
const MAX_INT4 = 2147483647;

const scopeSchema = z.union([
  z.enum([
    REALTIME_SCOPES.PERSONAL,
    REALTIME_SCOPES.QUEUE,
    REALTIME_SCOPES.LOGISTICS,
    REALTIME_SCOPES.EXPORTS,
    REALTIME_SCOPES.CAMPAIGNS,
    REALTIME_SCOPES.PUBLIC_TV,
    REALTIME_SCOPES.PUBLIC_CONTENT,
  ]),
  z.templateLiteral([REALTIME_SCOPES.DOMAIN_PREFIX, scopedRefreshTopic]),
  z
    .string()
    .regex(REVIEW_SCOPE_PATTERN)
    .refine((scope) => Number(scope.slice(REALTIME_SCOPES.REVIEW_PREFIX.length)) <= MAX_INT4),
]);
const querySchema = z.object({
  scopes: z
    .string()
    .min(1)
    .max(REALTIME_LIMITS.MAX_QUERY_LENGTH)
    .transform((value) => value.split(","))
    .pipe(z.array(scopeSchema).min(1).max(REALTIME_LIMITS.MAX_SCOPES)),
});

/** #892: scope names never expose broker topics. */
export async function authorizeRealtimeScopes(
  req: FastifyRequest,
  scopes: readonly string[],
): Promise<SseSubscription[]> {
  await assertActiveAuthenticatedUser(req);
  if (req.sessionToken) {
    const { rowCount } = await pool.query(
      `SELECT 1 FROM sessions WHERE token = $1 AND user_id = $2 AND expires_at > now()`,
      [req.sessionToken, req.userId],
    );
    if (!rowCount) throw new UnauthorizedError();
  }
  // Long-lived connections are reauthorized, so each check needs a fresh snapshot.
  const fresh = Object.create(req) as FastifyRequest;
  fresh.authorizationContext = createAuthorizationContext(req.userId);
  const context = fresh.authorizationContext;
  const env: ScopeEnv = {
    req,
    fresh,
    context,
    synthetic: await context.actorIsSyntheticOperator,
  };
  const subscriptions: SseSubscription[] = [];
  for (const scope of new Set(scopes)) {
    subscriptions.push({ topic: await resolveScopeTopic(scope, env), scope });
  }
  return subscriptions;
}

type ScopeEnv = {
  req: FastifyRequest;
  fresh: FastifyRequest;
  context: ReturnType<typeof createAuthorizationContext>;
  synthetic: boolean;
};

type Capability = (typeof CAPABILITIES)[keyof typeof CAPABILITIES];

async function requireAnyCapability(
  env: ScopeEnv,
  capabilities: readonly Capability[],
): Promise<void> {
  for (const capability of capabilities) {
    if (await userHasCapability(env.context, capability)) return;
  }
  throw new ForbiddenError("Missing realtime scope capability");
}

const FIXED_SCOPE_TOPICS = new Map<string, (env: ScopeEnv) => string>(
  Object.entries({
    [REALTIME_SCOPES.PERSONAL]: ({ req }) => `${SSE_TOPICS.USER_PREFIX}${req.userId}`,
    [REALTIME_SCOPES.PUBLIC_TV]: () => SSE_TOPICS.PUBLIC_TV,
    [REALTIME_SCOPES.PUBLIC_CONTENT]: () => SSE_TOPICS.PUBLIC_CONTENT,
  }),
);

const CAPABILITY_SCOPES = new Map<
  string,
  { capabilities: readonly Capability[]; topic: (env: ScopeEnv) => string }
>(
  Object.entries({
    [REALTIME_SCOPES.QUEUE]: {
      capabilities: [
        CAPABILITIES.QUEUE_OPERATE,
        CAPABILITIES.QUEUE_ADMIN,
        CAPABILITIES.JUDGE_PANEL,
      ],
      topic: ({ synthetic }) => queueTopicForFixture(synthetic),
    },
    [REALTIME_SCOPES.LOGISTICS]: {
      capabilities: [
        CAPABILITIES.ACCREDIT_SCAN,
        CAPABILITIES.PRESENCE_SCAN,
        CAPABILITIES.ACTIVITY_SCAN,
        CAPABILITIES.LOGISTICS_STATS,
        CAPABILITIES.SCHEDULE_READ,
        CAPABILITIES.SCHEDULE_MANAGE,
      ],
      topic: ({ synthetic }) => logisticsTopicForFixture(synthetic),
    },
    [REALTIME_SCOPES.EXPORTS]: {
      capabilities: [CAPABILITIES.EXPORTS_RUN],
      topic: () => SSE_TOPICS.EXPORTS,
    },
    [REALTIME_SCOPES.CAMPAIGNS]: {
      capabilities: [CAPABILITIES.CAMPAIGNS_READ],
      topic: ({ synthetic }) => campaignsTopicForFixture(synthetic),
    },
  }),
);

async function resolveScopeTopic(scope: string, env: ScopeEnv): Promise<string> {
  const fixed = FIXED_SCOPE_TOPICS.get(scope);
  if (fixed) return fixed(env);
  const guarded = CAPABILITY_SCOPES.get(scope);
  if (guarded) {
    await requireAnyCapability(env, guarded.capabilities);
    return guarded.topic(env);
  }
  if (scope.startsWith(REALTIME_SCOPES.DOMAIN_PREFIX)) {
    const domain = scopedRefreshTopic.parse(scope.slice(REALTIME_SCOPES.DOMAIN_PREFIX.length));
    await requireScopedRefreshAccess(env.req.userId, domain, env.context);
    return domain === SSE_TOPICS.LOGISTICS ? logisticsTopicForFixture(env.synthetic) : domain;
  }
  if (REVIEW_SCOPE_PATTERN.test(scope)) {
    const entryId = Number(scope.slice(REALTIME_SCOPES.REVIEW_PREFIX.length));
    await assertEntryJudgeAccess(env.fresh, entryId);
    return `${SSE_TOPICS.QUEUE_REVIEW_PREFIX}${entryId}`;
  }
  throw new BadRequestError("Unknown realtime scope");
}

export function registerRealtimeRoutes(app: FastifyInstance): void {
  app.withTypeProvider<ZodTypeProvider>().get(
    "/api/realtime/stream",
    {
      config: { routeAccessPolicy: { kind: "authenticated" } },
      schema: {
        querystring: querySchema,
        summary: "Multiplexed authenticated realtime stream",
        description:
          "One SSE connection for up to 16 comma-separated, independently authorized scopes. Personal scope derives the account from the session; review:<entryId> retains contextual judging and fixture guards. Envelopes contain the requested logical topic and a per-topic sequence, never a global resume cursor. No replay: reconnects and gaps require scoped authoritative refetches. Access is rechecked before each delivery batch and every 25 seconds; revocation closes the connection. Legacy endpoints remain supported.",
      },
    },
    async (req, reply) => {
      if (req.url.length > REALTIME_LIMITS.MAX_QUERY_LENGTH)
        throw new BadRequestError("Realtime query too large");
      const subscriptions = await authorizeRealtimeScopes(req, req.query.scopes);
      await subscribeMany(subscriptions, req, reply, async () => {
        const current = await authorizeRealtimeScopes(req, req.query.scopes);
        if (current.some((entry, index) => entry.topic !== subscriptions[index]?.topic)) {
          throw new ForbiddenError("Realtime scope changed");
        }
      });
    },
  );
}
