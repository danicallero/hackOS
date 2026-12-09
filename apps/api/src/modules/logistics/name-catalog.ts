import { CAPABILITIES } from "@hackos/shared/capabilities";
import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { pool, withTransaction } from "../../db/pool.js";
import { audit } from "../../lib/audit.js";
import { requireAuth, requireCapability } from "../../lib/capabilities.js";
import { isUniqueViolation } from "../../lib/db-errors.js";
import { BadRequestError, ConflictError, NotFoundError } from "../../lib/errors.js";
import { likeContains } from "../../lib/like.js";
import { keyByUser, rateLimitGuard } from "../../lib/rate-limit.js";
import {
  type RouteAccessPolicy,
  routeAccessOption as routeAccess,
} from "../../lib/route-policy.js";
import { idParamSchema, PUBLIC_CATALOG_CACHE } from "./schemas.js";

/**
 * A catalog of curated names (universities, degrees) that application answers
 * reference by id (H12). One definition keeps both catalogs behaving alike.
 */
export interface NameCatalog {
  table: string;
  /** Application form field kind whose answers store this catalog's ids. */
  fieldKind: string;
  /** Singular noun in messages and in the audit entity type prefix. */
  noun: string;
  auditEntityType: string;
  /** Plural noun used in route paths and the list response key. */
  plural: string;
  proposalRateLimitName: string;
}

const COLUMNS = "id, name, proposed_by, created_at";
const nameBody = z.object({ name: z.string().min(1).max(200) });
const normalizeBody = z.object({ targetId: z.number().int().positive() });

const normalizeName = (name: string) => name.trim().replace(/\s+/g, " ");

// Answers of older form versions are immutable, so a malformed stored template
// must not break the lookup that protects them.
const TEMPLATE_FIELDS = `jsonb_array_elements(
  CASE WHEN jsonb_typeof(form.template) = 'array' THEN form.template ELSE '[]'::jsonb END
) field`;

async function createEntry(catalog: NameCatalog, actorId: number, name: string, suggested = false) {
  return withTransaction(async (client) => {
    const normalized = normalizeName(name);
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

async function mergeEntries(
  catalog: NameCatalog,
  actorId: number,
  sourceId: number,
  targetId: number,
) {
  if (sourceId === targetId) {
    throw new BadRequestError(`Choose a different ${catalog.noun} to consolidate into`);
  }
  return withTransaction(async (client) => {
    const { rows } = await client.query(
      `SELECT ${COLUMNS} FROM ${catalog.table}
        WHERE id = ANY($1::integer[]) ORDER BY id FOR UPDATE`,
      [[sourceId, targetId]],
    );
    const source = rows.find((row) => row.id === sourceId);
    const target = rows.find((row) => row.id === targetId);
    if (!source || !target) throw new NotFoundError(`${capitalize(catalog.noun)} not found`);

    const responses = await client.query(
      `WITH catalog_fields AS (
         SELECT response.id, jsonb_object_agg(field->>'key', to_jsonb($2::integer)) AS patch
           FROM application_responses response
           JOIN application_form_versions form ON form.id = response.application_form_version_id
           CROSS JOIN LATERAL ${TEMPLATE_FIELDS}
          WHERE field->>'kind' = $3
            AND response.responses ->> (field->>'key') = $1::text
          GROUP BY response.id
       )
       UPDATE application_responses response
          SET responses = response.responses || catalog_fields.patch
         FROM catalog_fields
        WHERE response.id = catalog_fields.id
       RETURNING response.id`,
      [sourceId, targetId, catalog.fieldKind],
    );
    await client.query(`DELETE FROM ${catalog.table} WHERE id = $1`, [sourceId]);
    const merged = { id: sourceId, applicationResponsesUpdated: responses.rowCount };
    await audit(client, {
      actorId,
      entityType: catalog.auditEntityType,
      entityId: targetId,
      action: "normalized",
      after: {
        [mergedKey(catalog)]: merged.id,
        applicationResponsesUpdated: merged.applicationResponsesUpdated,
      },
    });
    return {
      [catalog.noun]: target,
      [mergedKey(catalog)]: merged.id,
      applicationResponsesUpdated: merged.applicationResponsesUpdated,
    };
  });
}

async function renameEntry(catalog: NameCatalog, actorId: number, id: number, name: string) {
  return withTransaction(async (client) => {
    const { rows } = await client.query(
      `UPDATE ${catalog.table} SET name = $2 WHERE id = $1 RETURNING ${COLUMNS}`,
      [id, normalizeName(name)],
    );
    if (!rows[0]) throw new NotFoundError(`${capitalize(catalog.noun)} not found`, { id });
    await audit(client, {
      actorId,
      entityType: catalog.auditEntityType,
      entityId: id,
      action: "updated",
      after: { name: rows[0].name },
    });
    return rows[0];
  });
}

async function deleteEntry(catalog: NameCatalog, actorId: number, id: number) {
  await withTransaction(async (client) => {
    // The answer lives in application responses, not on a profile, so no FK
    // protects it: refuse while any stored answer still points at the row.
    const { rowCount: answers } = await client.query(
      `SELECT 1
         FROM application_responses response
         JOIN application_form_versions form ON form.id = response.application_form_version_id
         CROSS JOIN LATERAL ${TEMPLATE_FIELDS}
        WHERE field->>'kind' = $2
          AND response.responses ->> (field->>'key') = $1::text
        LIMIT 1`,
      [id, catalog.fieldKind],
    );
    if (answers) {
      const reason = `${catalog.noun}_in_use`;
      throw new ConflictError(
        `This ${catalog.noun} is used in applications. Merge it into another ${catalog.noun} before deleting it.`,
        // `reason` is read by the web manager, `code` by the other clients.
        { reason, code: reason, id },
      );
    }
    const { rowCount } = await client.query(`DELETE FROM ${catalog.table} WHERE id = $1`, [id]);
    if (rowCount === 0) throw new NotFoundError(`${capitalize(catalog.noun)} not found`, { id });
    await audit(client, {
      actorId,
      entityType: catalog.auditEntityType,
      entityId: id,
      action: "deleted",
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
const mergedKey = (catalog: NameCatalog) => `merged${capitalize(catalog.noun)}Id`;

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
  // Catalogs are global: their edits never touch an edition's rows.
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

  // `ids` resolves stored ids by NAME so callers (staff response view, a
  // reloaded draft) can render an id that falls outside the top-50 page.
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
        description: `Authenticated self-service proposal, limited to five attempts per hour and one active suggestion per account. Equivalent concurrent proposals resolve to the same catalog row. The proposal is attributed to the current user; anonymous clients cannot create catalog rows. Staff can add catalog rows through the management endpoint.`,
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
    `/api/${plural}/:id/normalize`,
    {
      ...staff,
      schema: {
        params: idParamSchema,
        body: normalizeBody,
        summary: `Consolidate duplicate ${plural}`,
        description: `Staff-only consolidation of two ${noun} catalog rows. Every affected application response is reassigned to the retained ${noun} before the duplicate row is deleted.`,
      },
    },
    async (req) => mergeEntries(catalog, req.userId as number, req.params.id, req.body.targetId),
  );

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
        description: `Deletes a ${noun} and audits the mutation. Returns 409 with reason ${noun}_in_use when a draft or submitted application answer still references it; consolidate it into another ${noun} first.`,
      },
    },
    async (req, reply) => {
      await deleteEntry(catalog, req.userId as number, req.params.id);
      reply.code(204);
      return null;
    },
  );
}
