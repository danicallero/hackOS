import { CAPABILITIES } from "@hackos/shared/capabilities";
import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { pool, withTransaction } from "../../db/pool.js";
import { audit } from "../../lib/audit.js";
import { requireAuth, requireCapability } from "../../lib/capabilities.js";
import { registerDuplicateRoutes } from "../../lib/catalog-duplicates.js";
import { assertMergeTarget, mergeBody, resolveMerge } from "../../lib/catalog-merge.js";
import { normalizeCatalogName, proposedCatalogName } from "../../lib/catalog-name.js";
import { isUniqueViolation } from "../../lib/db-errors.js";
import { idempotencyGuard } from "../../lib/idempotency.js";
import { likeContains } from "../../lib/like.js";
import { keyByUser, rateLimitGuard } from "../../lib/rate-limit.js";
import {
  type RouteAccessPolicy,
  routeAccessOption as routeAccess,
} from "../../lib/route-policy.js";
import { ConflictError, NotFoundError } from "../../runtime/errors.js";
import { idParamSchema, PUBLIC_CATALOG_CACHE } from "./schemas.js";

/** H12 */
export interface NameCatalog {
  table: string;
  fieldKind: string;
  noun: string;
  auditEntityType: "university" | "university_degree";
  plural: "universities" | "degrees";
  proposalRateLimitName: string;
}

const COLUMNS = "id, name, proposed_by, created_at";
const nameBody = z.object({ name: z.string().min(1).max(200) });

// Answers of older form versions are immutable, so a malformed stored template
// must not break the lookup that protects them.
const TEMPLATE_FIELDS = `jsonb_array_elements(
  CASE WHEN jsonb_typeof(form.template) = 'array' THEN form.template ELSE '[]'::jsonb END
) field`;

async function createEntry(catalog: NameCatalog, actorId: number, name: string, suggested = false) {
  return withTransaction(async (client) => {
    const normalized = suggested ? proposedCatalogName(name) : normalizeCatalogName(name);
    // Serialize equivalent names (case/whitespace-insensitive) so concurrent
    // self-service proposals resolve to the same catalog row.
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended(lower($1), 0))", [
      normalized,
    ]);
    const existing = await client.query(
      `SELECT ${COLUMNS} FROM ${catalog.table}
        WHERE lower(regexp_replace(btrim(name), '\\s+', ' ', 'g')) = lower($1)
        ORDER BY id
        LIMIT 1`,
      [normalized],
    );
    if (existing.rows[0]) return { entry: existing.rows[0], created: false };
    const { rows } = await client.query(
      `INSERT INTO ${catalog.table} (name, proposed_by, suggested_by)
       VALUES ($1, $2, $3) RETURNING ${COLUMNS}`,
      [normalized, actorId, suggested ? actorId : null],
    );
    await audit(client, {
      actorId,
      entityType: catalog.auditEntityType,
      entityId: rows[0].id,
      action: "created",
      after: { name: normalized, suggested },
    });
    return { entry: rows[0], created: true };
  });
}

/** Every stored answer that points at an entry; `$1` is the field kind. */
const ANSWERS_CTE = `fields AS MATERIALIZED (
    SELECT DISTINCT form.id AS form_id, field->>'key' AS key
      FROM application_form_versions form
      CROSS JOIN LATERAL ${TEMPLATE_FIELDS}
     WHERE field->>'kind' = $1
  ), answers AS (
    SELECT response.id AS response_id, fields.key, response.responses ->> fields.key AS value
      FROM application_responses response
      JOIN fields ON fields.form_id = response.application_form_version_id
  )`;

async function listEntries(catalog: NameCatalog) {
  const { rows } = await pool.query<{ id: number; name: string; usage: number }>(
    `WITH ${ANSWERS_CTE},
          used AS (SELECT value, count(*)::int AS usage FROM answers GROUP BY value)
     SELECT entry.id, entry.name, COALESCE(used.usage, 0) AS usage
       FROM ${catalog.table} entry
       LEFT JOIN used ON used.value = entry.id::text
      ORDER BY lower(entry.name), entry.id`,
    [catalog.fieldKind],
  );
  return rows;
}

async function mergeEntries(
  catalog: NameCatalog,
  actorId: number,
  sourceIds: number[],
  targetId: number,
) {
  assertMergeTarget(sourceIds, targetId);
  return withTransaction(async (client) => {
    const { rows } = await client.query<{ id: number; name: string }>(
      `SELECT ${COLUMNS} FROM ${catalog.table}
        WHERE id = ANY($1::integer[]) ORDER BY id FOR UPDATE`,
      [[targetId, ...sourceIds]],
    );
    const { target, sources } = resolveMerge(rows, sourceIds, targetId);
    const mergedIds = sources.map((source) => source.id);

    // Locked before they are read again, so an answer changed meanwhile is not overwritten and
    // merges of two catalogs that share responses cannot deadlock.
    await client.query(
      `WITH ${ANSWERS_CTE}
       SELECT id FROM application_responses
        WHERE id IN (SELECT response_id FROM answers WHERE value = ANY($2::text[]))
        ORDER BY id FOR UPDATE`,
      [catalog.fieldKind, mergedIds.map(String)],
    );
    const { rows: moved } = await client.query<{ answers: number }>(
      `WITH ${ANSWERS_CTE},
            moving AS (SELECT response_id, key FROM answers WHERE value = ANY($2::text[])),
            patches AS (
              SELECT response_id, jsonb_object_agg(key, to_jsonb($3::integer)) AS patch
                FROM moving GROUP BY response_id
            ),
            updated AS (
              UPDATE application_responses response
                 SET responses = response.responses || patches.patch
                FROM patches
               WHERE response.id = patches.response_id
            )
       SELECT count(*)::int AS answers FROM moving`,
      [catalog.fieldKind, mergedIds.map(String), targetId],
    );
    await client.query(`DELETE FROM ${catalog.table} WHERE id = ANY($1::integer[])`, [mergedIds]);
    const result = { mergedIds, answersMoved: moved[0]?.answers ?? 0 };
    await audit(client, {
      actorId,
      entityType: catalog.auditEntityType,
      entityId: targetId,
      action: "merged",
      after: {
        names: sources.map((source) => source.name),
        mergedIds,
        moved: result.answersMoved,
      },
    });
    return { [catalog.noun]: target, ...result };
  });
}

async function renameEntry(catalog: NameCatalog, actorId: number, id: number, name: string) {
  return withTransaction(async (client) => {
    const { rows: current } = await client.query<{ name: string }>(
      `SELECT name FROM ${catalog.table} WHERE id = $1 FOR UPDATE`,
      [id],
    );
    const { rows } = await client.query(
      `UPDATE ${catalog.table} SET name = $2 WHERE id = $1 RETURNING ${COLUMNS}`,
      [id, normalizeCatalogName(name)],
    );
    if (!rows[0]) throw new NotFoundError(`${capitalize(catalog.noun)} not found`, { id });
    await audit(client, {
      actorId,
      entityType: catalog.auditEntityType,
      entityId: id,
      action: "updated",
      before: { name: current[0]?.name },
      after: { name: rows[0].name },
    });
    return rows[0];
  });
}

async function deleteEntry(catalog: NameCatalog, actorId: number, id: number) {
  await withTransaction(async (client) => {
    // Locked first: a merge into this entry may be moving answers to it right now.
    const { rows: current } = await client.query<{ name: string }>(
      `SELECT name FROM ${catalog.table} WHERE id = $1 FOR UPDATE`,
      [id],
    );
    if (!current[0]) throw new NotFoundError(`${capitalize(catalog.noun)} not found`, { id });
    // The answer lives in application responses, not on a profile, so no FK
    // protects it: refuse while any stored answer still points at the row.
    const { rowCount: answers } = await client.query(
      `WITH ${ANSWERS_CTE} SELECT 1 FROM answers WHERE value = $2::text LIMIT 1`,
      [catalog.fieldKind, id],
    );
    if (answers) {
      const reason = `${catalog.noun}_in_use`;
      throw new ConflictError(
        `This ${catalog.noun} is used in applications. Merge it into another ${catalog.noun} before deleting it.`,
        // `reason` is read by the web manager, `code` by the other clients.
        { reason, code: reason, id },
      );
    }
    await client.query(`DELETE FROM ${catalog.table} WHERE id = $1`, [id]);
    await audit(client, {
      actorId,
      entityType: catalog.auditEntityType,
      entityId: id,
      action: "deleted",
      before: { name: current[0].name },
    });
  });
}

async function searchEntries(catalog: NameCatalog, q?: string, idsParam?: string) {
  if (idsParam) {
    const ids = idsParam
      .split(",")
      .map((part) => Number(part.trim()))
      .filter((id) => Number.isInteger(id) && id > 0);
    if (ids.length === 0) return [];
    const { rows } = await pool.query(
      `SELECT id, name FROM ${catalog.table} WHERE id = ANY($1) ORDER BY name`,
      [ids],
    );
    return rows;
  }
  const { rows } = await pool.query(
    `SELECT id, name FROM ${catalog.table}
      ${q ? "WHERE unaccent(name) ILIKE unaccent($1)" : ""}
      ORDER BY name LIMIT 50`,
    q ? [likeContains(q)] : [],
  );
  return rows;
}

const capitalize = (word: string) => word.charAt(0).toUpperCase() + word.slice(1);

export function registerNameCatalogRoutes(app: FastifyInstance, catalog: NameCatalog): void {
  const r = app.withTypeProvider<ZodTypeProvider>();
  const { noun, plural } = catalog;
  const manage = requireCapability(CAPABILITIES.INTOLERANCES_MANAGE);
  const proposalRateLimit = rateLimitGuard(
    catalog.proposalRateLimitName,
    { windowSeconds: 60 * 60, max: 5 },
    keyByUser,
  );
  const publicContent = {
    kind: "public",
    anonymousCategory: "public-content",
  } as const satisfies RouteAccessPolicy;
  // Catalogs are global, not per edition.
  const authenticated = {
    kind: "authenticated",
    edition: "global",
  } as const satisfies RouteAccessPolicy;
  const manageAccess = {
    kind: "capability",
    capability: CAPABILITIES.INTOLERANCES_MANAGE,
    edition: "global",
  } as const satisfies RouteAccessPolicy;
  const staff = { ...routeAccess(manageAccess), preHandler: manage };

  // `ids` lets callers render a stored id that falls outside the top-50 page.
  r.get(
    `/api/public/${plural}`,
    {
      ...routeAccess(publicContent),
      schema: {
        summary: `Search the public ${noun} catalogue`,
        description: `Anonymous read-only autocomplete for ${noun} pickers. It accepts a case- and accent-insensitive name query or a comma-separated set of IDs.`,
      },
    },
    async (req, reply) => {
      reply.header("cache-control", PUBLIC_CATALOG_CACHE);
      const { q, ids } = req.query as { q?: string; ids?: string };
      return { [plural]: await searchEntries(catalog, q, ids) };
    },
  );

  r.post(
    `/api/public/${plural}/propose`,
    {
      ...routeAccess(authenticated),
      preHandler: [proposalRateLimit, requireAuth],
      schema: {
        summary: `Propose a ${noun}`,
        description: `Authenticated self-service proposal, limited to five attempts per hour and one active suggestion per account. Equivalent concurrent proposals resolve to the same catalog row. A new name is saved with a capital first letter, unless its first word already has one. The proposal is attributed to the current user; anonymous clients cannot create catalog rows. Staff can add catalog rows through the management endpoint.`,
        body: nameBody,
      },
    },
    async (req, reply) => {
      try {
        const result = await createEntry(catalog, req.userId as number, req.body.name, true);
        reply.code(result.created ? 201 : 200);
        return result.entry;
      } catch (err) {
        if (isUniqueViolation(err)) {
          const code = `${noun}_suggestion_exists`;
          throw new ConflictError(`You have already suggested a ${noun}`, { code });
        }
        throw err;
      }
    },
  );

  r.get(
    `/api/${plural}`,
    {
      ...routeAccess({ kind: "capability", capability: CAPABILITIES.INTOLERANCES_MANAGE }),
      preHandler: manage,
      schema: {
        summary: `List the ${noun} catalogue with its usage`,
        description: `Every ${noun} by name, with \`usage\`: how many draft and submitted application answers use it, in every edition. It is the number of answers a merge would move. A response that picks the ${noun} in two questions counts twice.`,
      },
    },
    async () => ({ [plural]: await listEntries(catalog) }),
  );

  r.post(
    `/api/${plural}`,
    {
      ...staff,
      schema: {
        summary: `Create a ${noun}`,
        description: `Adds a curated ${noun} to the catalog. A name equivalent to an existing one returns that row with 200.`,
        body: nameBody,
      },
    },
    async (req, reply) => {
      const result = await createEntry(catalog, req.userId as number, req.body.name);
      reply.code(result.created ? 201 : 200);
      return result.entry;
    },
  );

  r.post(
    `/api/${plural}/:id/merge`,
    {
      ...routeAccess(manageAccess),
      preHandler: [manage, idempotencyGuard],
      schema: {
        params: idParamSchema,
        body: mergeBody,
        summary: `Merge duplicate ${plural}`,
        description: `Merges every ${noun} in \`sourceIds\` into this one in a single transaction (H12, H53): each draft and submitted answer that uses a source is moved here, in every edition because answers store the ${noun} id, and the sources are deleted. Returns the retained ${noun}, \`mergedIds\` and \`answersMoved\`. 400 \`library_merge_target_selected\` when this ${noun} is among the sources; 404 \`library_value_not_found\` when any of them no longer exists, and then nothing changes. One audit entry; idempotent.`,
      },
    },
    async (req) => mergeEntries(catalog, req.userId as number, req.body.sourceIds, req.params.id),
  );

  registerDuplicateRoutes(app, {
    path: `/api/${plural}`,
    capability: CAPABILITIES.INTOLERANCES_MANAGE,
    library: plural,
    table: catalog.table,
  });

  r.patch(
    `/api/${plural}/:id`,
    {
      ...staff,
      schema: {
        params: idParamSchema,
        body: nameBody,
        summary: `Rename a ${noun}`,
        description: `Renames a curated ${noun}; the name is whitespace-normalized like on creation. Returns 409 when another ${noun} already has that name.`,
      },
    },
    async (req) => {
      try {
        return await renameEntry(catalog, req.userId as number, req.params.id, req.body.name);
      } catch (err) {
        if (isUniqueViolation(err)) {
          throw new ConflictError(`A ${noun} with that name already exists`, {
            name: req.body.name,
          });
        }
        throw err;
      }
    },
  );

  r.delete(
    `/api/${plural}/:id`,
    {
      ...staff,
      schema: {
        params: idParamSchema,
        summary: `Delete an unused ${noun}`,
        description: `Deletes a ${noun} and audits the mutation. Returns 409 with reason ${noun}_in_use when a draft or submitted application answer still references it; merge it into another ${noun} first.`,
      },
    },
    async (req, reply) => {
      await deleteEntry(catalog, req.userId as number, req.params.id);
      reply.code(204);
      return null;
    },
  );
}
