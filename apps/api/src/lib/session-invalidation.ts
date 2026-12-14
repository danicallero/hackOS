import { EVENTS, SSE_TOPICS } from "@hackos/shared/events";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { pool } from "../db/pool.js";
import { pathOf } from "./request-path.js";
import { broadcast } from "./sse.js";

const positiveId = (value: unknown): number | null => {
  const id = Number(value);
  return Number.isInteger(id) && id > 0 && id <= 2147483647 ? id : null;
};

interface TargetContext {
  path: string;
  body: Record<string, unknown>;
  userId: number | null | undefined;
  add: (value: unknown) => void;
  query: (sql: string, values?: unknown[]) => Promise<void>;
}

const SELF_EXCLUDED = /\/(push-tokens|live-activities|notifications|ui-prefs)(?:$|\/)/;
const PROFILE_PATH =
  /^\/api\/users\/([1-9]\d*)(?:$|\/(attendee-role|primary-email|anonymize|removal)(?:$|\/))/;

async function addSelf({ path, userId, add }: TargetContext): Promise<void> {
  if (/^\/api\/me(?:$|\/)/.test(path) && !SELF_EXCLUDED.test(path)) add(userId);
}

async function addProfileTarget({ path, add }: TargetContext): Promise<void> {
  const profile = PROFILE_PATH.exec(path);
  if (profile) add(profile[1]);
}

async function addRepoSubmitters({ path, query }: TargetContext): Promise<void> {
  const repo =
    /^\/api\/(?:repos|me\/projects)\/([1-9]\d*)(?:$|\/)/.exec(path) ??
    /^\/api\/me\/projects\/invites\/([1-9]\d*)(?:$|\/)/.exec(path);
  if (repo) await query(`SELECT user_id FROM submissions WHERE repo_id = $1`, [repo[1]]);
}

async function addNamedMembers({ path, body, add }: TargetContext): Promise<void> {
  if (path !== "/api/repos" && !/^\/api\/repos\/\d+\/members$/.test(path)) return;
  add(body.userId);
  if (Array.isArray(body.memberUserIds)) for (const id of body.memberUserIds) add(id);
}

async function addResponseOwners({ path, body, query }: TargetContext): Promise<void> {
  const response = /^\/api\/responses\/([1-9]\d*)(?:$|\/)/.exec(path);
  if (response) {
    await query("SELECT user_id FROM application_responses WHERE id = $1", [response[1]]);
  }
  if (path.startsWith("/api/responses/batch/") && Array.isArray(body.response_ids)) {
    const responseIds = body.response_ids.map(positiveId).filter((id) => id !== null);
    await query("SELECT DISTINCT user_id FROM application_responses WHERE id = ANY($1::int[])", [
      responseIds,
    ]);
  }
}

async function addApplicationOwners({ path, body, query }: TargetContext): Promise<void> {
  if (path === "/api/event/dates" && Array.isArray(body.applications)) {
    await query(
      "SELECT DISTINCT user_id FROM application_responses WHERE application_id = ANY($1::int[])",
      [body.applications.map((form) => positiveId(form?.id)).filter((id) => id !== null)],
    );
    return;
  }
  const application = /^\/api\/applications\/([1-9]\d*)(?:$|\/)/.exec(path);
  if (!application) return;
  await query("SELECT DISTINCT user_id FROM application_responses WHERE application_id = $1", [
    application[1],
  ]);
}

async function addStatisticsRoleHolders({ path, body, query }: TargetContext): Promise<void> {
  if (!path.startsWith("/api/statistics/access")) return;
  const roleId = positiveId(body.role_id) ?? positiveId(path.split("/")[4]);
  if (roleId) await query("SELECT user_id FROM user_roles WHERE role_id = $1", [roleId]);
}

async function addEventAccessHolders({ path, query }: TargetContext): Promise<void> {
  if (["/api/event", "/api/event/config", "/api/event/dates"].includes(path)) {
    await query("SELECT user_id FROM user_event_access");
  }
}

const TARGET_COLLECTORS = [
  addSelf,
  addProfileTarget,
  addRepoSubmitters,
  addNamedMembers,
  addResponseOwners,
  addApplicationOwners,
  addStatisticsRoleHolders,
  addEventAccessHolders,
];

/** Account facts outside role/enterprise services: snapshot both sides of removals (#892). */
async function targets(req: FastifyRequest): Promise<number[]> {
  const ids = new Set<number>();
  const add = (value: unknown) => {
    const id = positiveId(value);
    if (id !== null) ids.add(id);
  };
  const query = async (sql: string, values: unknown[] = []) => {
    const { rows } = await pool.query<{ user_id: number }>(sql, values);
    for (const row of rows) add(row.user_id);
  };
  const context: TargetContext = {
    path: pathOf(req.url),
    body: (req.body ?? {}) as Record<string, unknown>,
    userId: req.userId,
    add,
    query,
  };
  for (const collect of TARGET_COLLECTORS) await collect(context);
  return [...ids];
}

/** Existing role and sponsor services retain their explicit, transactional subject snapshots. */
export function registerSessionInvalidations(app: FastifyInstance): void {
  const before = new WeakMap<FastifyRequest, number[]>();
  const isMutation = (req: FastifyRequest) =>
    ["POST", "PUT", "PATCH", "DELETE"].includes(req.method);
  app.addHook("preHandler", async (req) => {
    if (!isMutation(req)) return;
    // Best-effort freshness must not replace a business error or block a durable write.
    try {
      before.set(req, await targets(req));
    } catch (error) {
      req.log.warn({ err: error }, "Session target snapshot failed");
    }
  });
  app.addHook("onResponse", async (req, reply) => {
    if (!isMutation(req) || reply.statusCode >= 300 || req.idempotency?.replayed) return;
    try {
      const ids = new Set([...(before.get(req) ?? []), ...(await targets(req))]);
      await Promise.all(
        [...ids].map((id) =>
          broadcast(`${SSE_TOPICS.USER_PREFIX}${id}`, EVENTS.USER_SESSION_CHANGED, {}),
        ),
      );
    } catch (error) {
      req.log.warn({ err: error }, "Session invalidation failed");
    }
  });
}
