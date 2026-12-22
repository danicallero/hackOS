import type { FastifyInstance, FastifyRequest } from "fastify";
import { pool } from "../../db/pool.js";
import { assertFixtureQueueScopes } from "../../lib/fixture-queue-scope.js";

type Resource = "room" | "entry" | "queueGroup" | "challenge" | "repo";
type Target = { resource: Resource; id: number };

const BOUNDED_PREFIXES = ["/api/queue/", "/api/repos/", "/api/challenges/", "/api/projects/"];

const FIELD_RESOURCE: Record<string, Resource> = {
  roomId: "room",
  entryId: "entry",
  queueGroupId: "queueGroup",
  challengeId: "challenge",
  repoId: "repo",
};
const LIST_RESOURCE: Record<string, Resource> = {
  roomIds: "room",
  entryIds: "entry",
  queueGroupIds: "queueGroup",
  challengeIds: "challenge",
  repoIds: "repo",
};

function idResource(url: string): Resource | null {
  if (url.startsWith("/api/repos/:id") || url.startsWith("/api/projects/:id")) return "repo";
  if (url.startsWith("/api/challenges/:id")) return "challenge";
  return null;
}

const positiveInt = (value: unknown): number | null => {
  const id = typeof value === "string" && /^\d+$/.test(value) ? Number(value) : value;
  return typeof id === "number" && Number.isSafeInteger(id) && id > 0 ? id : null;
};

function collect(source: unknown, targets: Target[]): void {
  if (!source || typeof source !== "object") return;
  for (const [field, value] of Object.entries(source)) {
    const single = FIELD_RESOURCE[field];
    if (single) {
      const id = positiveInt(value);
      if (id !== null) targets.push({ resource: single, id });
      continue;
    }
    const list = LIST_RESOURCE[field];
    if (list && Array.isArray(value)) {
      for (const item of value.slice(0, 200)) {
        const id = positiveInt(item);
        if (id !== null) targets.push({ resource: list, id });
      }
    }
  }
}

function targetsOf(req: FastifyRequest, url: string): Target[] {
  const targets: Target[] = [];
  collect(req.params, targets);
  collect(req.query, targets);
  collect(req.body, targets);
  const named = idResource(url);
  const id = positiveInt((req.params as Record<string, unknown> | undefined)?.id);
  if (named && id !== null) targets.push({ resource: named, id });
  return targets;
}

/**
 * H18, H54: the one fixture check that does not depend on each route scoping itself. It
 * runs before body validation so an incomplete body cannot hide a mismatch. Unknown ids
 * pass for ordinary accounts, whose handler answers 404 itself.
 */
export function registerFixtureBoundaryGuard(app: FastifyInstance): void {
  app.addHook("preValidation", async (req) => {
    const userId = req.userId;
    if (userId == null) return;
    const url = req.routeOptions.url ?? "";
    if (!BOUNDED_PREFIXES.some((prefix) => url.startsWith(prefix))) return;
    const targets = targetsOf(req, url);
    if (targets.length === 0) return;
    await assertFixtureQueueScopes(pool, userId, targets);
  });
}
