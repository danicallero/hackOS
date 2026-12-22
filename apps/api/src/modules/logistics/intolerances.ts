import { CAPABILITIES } from "@hackos/shared/capabilities";
import { i18nTextSchema } from "@hackos/shared/questions";
import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { pool, withTransaction } from "../../db/pool.js";
import { audit } from "../../lib/audit.js";
import { requireCapability } from "../../lib/capabilities.js";
import type { LocalizedContentSource } from "../../lib/localized-content.js";
import {
  type RouteAccessPolicy,
  routeAccessOption as routeAccess,
} from "../../lib/route-policy.js";
import { NotFoundError } from "../../runtime/errors.js";
import { idParamSchema, PUBLIC_CATALOG_CACHE } from "./schemas.js";

/**
 * H12/H25: no FK from users.food_intolerances (integer[]), so removing an entry is safe: stale
 * ids stop resolving.
 */

const idParam = idParamSchema;

const createBody = z.object({
  label: i18nTextSchema,
  description: i18nTextSchema.nullish(),
});

const updateBody = z
  .object({
    label: i18nTextSchema.optional(),
    description: i18nTextSchema.nullish(),
  })
  .strict()
  .refine((b) => Object.keys(b).length > 0, { message: "no fields to update" });

const COLUMNS = "id, label, description, proposed_by, created_at";

export function registerIntoleranceRoutes(app: FastifyInstance): void {
  const r = app.withTypeProvider<ZodTypeProvider>();
  const manage = requireCapability(CAPABILITIES.INTOLERANCES_MANAGE);
  const publicContent = {
    kind: "public",
    anonymousCategory: "public-content",
  } as const satisfies RouteAccessPolicy;
  // The catalog is global: edits never touch an edition's rows.
  const manageAccess = {
    kind: "capability",
    capability: CAPABILITIES.INTOLERANCES_MANAGE,
    edition: "global",
  } as const satisfies RouteAccessPolicy;

  r.get(
    "/api/public/food-intolerances",
    {
      ...routeAccess(publicContent),
      schema: {
        summary: "List public food-intolerance options",
        description:
          "Anonymous read-only catalog used by application and profile pickers; staff maintain it through the protected management endpoints.",
      },
    },
    async (_req, reply) => {
      reply.header("cache-control", PUBLIC_CATALOG_CACHE);
      const { rows } = await pool.query(
        `SELECT id, label, description FROM food_intolerances ORDER BY id`,
      );
      return { intolerances: rows };
    },
  );

  r.post(
    "/api/food-intolerances",
    { ...routeAccess(manageAccess), preHandler: manage, schema: { body: createBody } },
    async (req, reply) => {
      const userId = req.userId as number;
      const row = await withTransaction(async (client) => {
        const { rows } = await client.query(
          `INSERT INTO food_intolerances (label, description, proposed_by)
         VALUES ($1::jsonb, $2::jsonb, $3) RETURNING ${COLUMNS}`,
          [
            JSON.stringify(req.body.label),
            req.body.description ? JSON.stringify(req.body.description) : null,
            userId,
          ],
        );
        await audit(client, {
          actorId: userId,
          entityType: "food_intolerance",
          entityId: rows[0].id,
          action: "created",
          after: { label: req.body.label },
        });
        return rows[0];
      });
      reply.code(201);
      return row;
    },
  );

  r.patch(
    "/api/food-intolerances/:id",
    {
      ...routeAccess(manageAccess),
      preHandler: manage,
      schema: { params: idParam, body: updateBody },
    },
    async (req) => {
      return await withTransaction(async (client) => {
        const sets: string[] = [];
        const values: unknown[] = [];
        let i = 1;
        if (req.body.label !== undefined) {
          sets.push(`label = $${i}::jsonb`);
          values.push(JSON.stringify(req.body.label));
          i += 1;
        }
        if (req.body.description !== undefined) {
          sets.push(`description = $${i}::jsonb`);
          values.push(req.body.description === null ? null : JSON.stringify(req.body.description));
          i += 1;
        }
        values.push(req.params.id);
        const { rows } = await client.query(
          `UPDATE food_intolerances SET ${sets.join(", ")} WHERE id = $${i} RETURNING ${COLUMNS}`,
          values,
        );
        if (!rows[0]) throw new NotFoundError("Food intolerance not found", { id: req.params.id });
        await audit(client, {
          actorId: req.userId,
          entityType: "food_intolerance",
          entityId: req.params.id,
          action: "updated",
          after: req.body,
        });
        return rows[0];
      });
    },
  );

  r.delete(
    "/api/food-intolerances/:id",
    { ...routeAccess(manageAccess), preHandler: manage, schema: { params: idParam } },
    async (req, reply) => {
      await withTransaction(async (client) => {
        const { rows } = await client.query(
          `DELETE FROM food_intolerances WHERE id = $1 RETURNING label`,
          [req.params.id],
        );
        if (!rows[0]) throw new NotFoundError("Food intolerance not found", { id: req.params.id });
        await audit(client, {
          actorId: req.userId,
          entityType: "food_intolerance",
          entityId: req.params.id,
          action: "deleted",
          before: { label: rows[0].label },
        });
      });
      reply.code(204);
      return null;
    },
  );
}

export const intoleranceTexts: LocalizedContentSource = {
  type: "food_intolerance",
  async list(db) {
    const { rows } = await db.query(
      `SELECT id, label, description FROM food_intolerances ORDER BY id`,
    );
    return rows.map(({ id, label, description }) => ({
      id: String(id),
      label: label.es || label.en || label.gl,
      content: { label, description },
    }));
  },
  async edit(actorId, id, change) {
    await withTransaction(async (client) => {
      const { rows } = await client.query(
        `SELECT label, description FROM food_intolerances WHERE id = $1 FOR UPDATE`,
        [id],
      );
      if (!rows[0]) throw new NotFoundError("Food intolerance not found", { id });
      const next = change(rows[0]);
      await client.query(
        `UPDATE food_intolerances SET label = $2::jsonb, description = $3::jsonb WHERE id = $1`,
        [
          id,
          JSON.stringify(next.label),
          next.description ? JSON.stringify(next.description) : null,
        ],
      );
      await audit(client, {
        actorId,
        entityType: "food_intolerance",
        entityId: id,
        action: "updated",
        before: rows[0],
        after: next,
      });
    });
  },
};
