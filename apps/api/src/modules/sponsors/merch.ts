import { CAPABILITIES } from "@hackos/shared/capabilities";
import { i18nTextSchema } from "@hackos/shared/questions";
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { pool, type Queryable, withTransaction } from "../../db/pool.js";
import { audit } from "../../lib/audit.js";
import {
  getRequestAuthorizationContext,
  requireCapability,
  userHasCapability,
} from "../../lib/capabilities.js";
import { NotFoundError, UnauthorizedError } from "../../lib/errors.js";
import { idempotencyGuard } from "../../lib/idempotency.js";
import { routeAccessOption as access } from "../../lib/route-policy.js";
import {
  assertCanEditEnterprise,
  requireEnterpriseAccess,
  requireSponsorPortalAccess,
} from "./access.js";
import { isSponsorPageShared } from "./pages.js";
import { listEnterprises, listUserEnterprises } from "./service.js";

export const enterpriseParam = { source: "params", field: "enterpriseId" } as const;
const params = z.object({
  enterpriseId: z.coerce.number().int().positive(),
  id: z.coerce.number().int().positive(),
});
const enterpriseParams = params.pick({ enterpriseId: true });
const input = z
  .object({
    location: z.enum(["totebag", "stand"]),
    item: z.string().trim().min(1).max(500),
    observations: z.string().max(5000),
  })
  .strict();
const update = input.partial().extend({ enterpriseId: z.number().int().positive().optional() });
export const merchColumns = `id, enterprise_id AS "enterpriseId", location, item, observations, created_at AS "createdAt", updated_at AS "updatedAt"`;
export const ownerPolicy = access({
  kind: "contextual",
  policy: "enterprise-access",
  resource: enterpriseParam,
});

/** H74: one immutable snapshot per write, inside that write's transaction. */
export async function recordMerchVersion(
  db: Queryable,
  actorId: number,
  action: "created" | "updated" | "deleted",
  row: { id: number; enterpriseId: number },
): Promise<void> {
  await db.query(
    `INSERT INTO sponsor_merch_versions (event_key, enterprise_id, merch_id, editor_id, action, snapshot) VALUES (current_edition(), $1, $2, $3, $4, $5::jsonb)`,
    [row.enterpriseId, row.id, actorId, action, JSON.stringify(row)],
  );
}

/** Companies whose merchandising the caller reads: all for sponsor managers, else their own. */
export async function merchCompanies(req: FastifyRequest) {
  if (req.userId == null) throw new UnauthorizedError();
  const admin = await userHasCapability(
    getRequestAuthorizationContext(req),
    CAPABILITIES.SPONSORS_MANAGE,
  );
  return admin ? listEnterprises(req.userId) : listUserEnterprises(req.userId, req.userId);
}

export function registerMerchRoutes(app: FastifyInstance): void {
  const r = app.withTypeProvider<ZodTypeProvider>();
  const owner = requireEnterpriseAccess(enterpriseParam);
  r.get(
    "/api/sponsor-merch",
    {
      ...access({ kind: "contextual", policy: "sponsor-portal-access" }),
      preHandler: requireSponsorPortalAccess,
      schema: {
        querystring: z.object({ location: z.enum(["totebag", "stand"]).optional() }),
        summary: "List sponsor merchandising",
        description:
          "Lists merchandising for the caller's companies, or all companies for sponsor managers, in the viewed edition (H72).",
      },
    },
    async (req) => {
      if (req.userId == null) throw new UnauthorizedError();
      const admin = await userHasCapability(
        getRequestAuthorizationContext(req),
        CAPABILITIES.SPONSORS_MANAGE,
      );
      const enterprises = admin
        ? await listEnterprises(req.userId)
        : await listUserEnterprises(req.userId, req.userId);
      const ownIds = enterprises.map((e) => Number(e.id));
      const readableIds =
        !admin && (await isSponsorPageShared("merch"))
          ? [
              ...new Set([
                ...ownIds,
                ...(await listEnterprises(req.userId)).map((e) => Number(e.id)),
              ]),
            ]
          : ownIds;
      // Same order as the public sponsor listing, so rows group the way sponsors rank.
      const { rows: companies } = await pool.query(
        `SELECT id, name FROM enterprises WHERE id = ANY($1::int[])
          ORDER BY priority ASC NULLS LAST, position ASC NULLS LAST, id ASC`,
        [enterprises.map((e) => Number(e.id))],
      );
      const { rows } = await pool.query(
        `SELECT m.id, m.enterprise_id AS "enterpriseId", m.location, m.item, m.observations,
                m.created_at AS "createdAt", m.updated_at AS "updatedAt",
                e.name AS "enterpriseName"
           FROM sponsor_merch m JOIN enterprises e ON e.id = m.enterprise_id
          WHERE m.event_key = current_edition() AND m.enterprise_id = ANY($1::int[])
            AND ($2::text IS NULL OR m.location = $2) ORDER BY m.id`,
        [readableIds, req.query.location ?? null],
      );
      return {
        enterprises: companies.map((e) => ({ id: Number(e.id), name: e.name })),
        items: rows,
      };
    },
  );
  r.post(
    "/api/enterprises/:enterpriseId/merch",
    {
      ...ownerPolicy,
      preHandler: [owner, idempotencyGuard],
      schema: {
        params: enterpriseParams,
        body: input,
        summary: "Create sponsor merchandising",
        description:
          "Creates a company-owned merchandising row and records its initial version (H72).",
      },
    },
    async (req, reply) => {
      const actorId = req.userId;
      if (actorId == null) throw new UnauthorizedError();
      const row = await withTransaction(async (client) => {
        const { rows } = await client.query(
          `INSERT INTO sponsor_merch (enterprise_id, location, item, observations) VALUES ($1, $2, $3, $4) RETURNING ${merchColumns}`,
          [req.params.enterpriseId, req.body.location, req.body.item, req.body.observations],
        );
        const row = rows[0];
        await recordMerchVersion(client, actorId, "created", row);
        await audit(client, {
          actorId,
          entityType: "sponsor_merch",
          entityId: row.id,
          action: "created",
          after: row,
        });
        return row;
      });
      return reply.code(201).send(row);
    },
  );
  r.patch(
    "/api/enterprises/:enterpriseId/merch/:id",
    {
      ...ownerPolicy,
      preHandler: [
        owner,
        async (req) => {
          const target = (req.body as z.infer<typeof update>).enterpriseId;
          if (target !== undefined) {
            await assertCanEditEnterprise(getRequestAuthorizationContext(req), target);
          }
        },
      ],
      schema: {
        params,
        body: update,
        summary: "Update sponsor merchandising",
        description:
          "Changes the given fields of a company-owned row and records its new version. Moving it with `enterpriseId` needs access to both companies (H72).",
      },
    },
    async (req) => {
      const actorId = req.userId;
      if (actorId == null) throw new UnauthorizedError();
      return withTransaction(async (client) => {
        const before = await client.query(
          `SELECT ${merchColumns} FROM sponsor_merch WHERE id = $1 AND enterprise_id = $2 AND event_key = current_edition() FOR UPDATE`,
          [req.params.id, req.params.enterpriseId],
        );
        if (!before.rows[0]) throw new NotFoundError("Merchandising row not found");
        const next = { ...before.rows[0], ...req.body };
        const { rows } = await client.query(
          `UPDATE sponsor_merch SET enterprise_id = $2, location = $3, item = $4, observations = $5 WHERE id = $1 RETURNING ${merchColumns}`,
          [req.params.id, next.enterpriseId, next.location, next.item, next.observations],
        );
        const row = rows[0];
        await recordMerchVersion(client, actorId, "updated", row);
        await audit(client, {
          actorId,
          entityType: "sponsor_merch",
          entityId: row.id,
          action: "updated",
          before: before.rows[0],
          after: row,
        });
        return row;
      });
    },
  );
  r.delete(
    "/api/enterprises/:enterpriseId/merch/:id",
    {
      ...ownerPolicy,
      preHandler: owner,
      schema: {
        params,
        summary: "Delete sponsor merchandising",
        description: "Deletes a company-owned row while retaining its final version (H72).",
      },
    },
    async (req) => {
      const actorId = req.userId;
      if (actorId == null) throw new UnauthorizedError();
      return withTransaction(async (client) => {
        const { rows } = await client.query(
          `DELETE FROM sponsor_merch WHERE id = $1 AND enterprise_id = $2 AND event_key = current_edition() RETURNING ${merchColumns}`,
          [req.params.id, req.params.enterpriseId],
        );
        const row = rows[0];
        if (!row) throw new NotFoundError("Merchandising row not found");
        await recordMerchVersion(client, actorId, "deleted", row);
        await audit(client, {
          actorId,
          entityType: "sponsor_merch",
          entityId: row.id,
          action: "deleted",
          before: row,
        });
        return { deleted: true };
      });
    },
  );
  r.get(
    "/api/sponsor-merch/instructions",
    {
      ...access({ kind: "contextual", policy: "sponsor-portal-access" }),
      preHandler: requireSponsorPortalAccess,
      schema: {
        summary: "Read merchandising instructions",
        description:
          "Reads the organisation's trilingual instructions for the viewed edition (H72).",
      },
    },
    async () => {
      const { rows } = await pool.query(
        `SELECT body FROM sponsor_page_instructions WHERE event_key = current_edition() AND page_key = 'merch'`,
      );
      return { body: rows[0]?.body ?? { en: "", es: "", gl: "" } };
    },
  );
  r.put(
    "/api/sponsor-merch/instructions",
    {
      ...access({ kind: "capability", capability: CAPABILITIES.SPONSORS_MANAGE }),
      preHandler: requireCapability(CAPABILITIES.SPONSORS_MANAGE),
      schema: {
        body: z.object({ body: i18nTextSchema }).strict(),
        summary: "Update merchandising instructions",
        description:
          "Replaces the organisation's trilingual instructions for the viewed edition; sponsor managers only (H72).",
      },
    },
    async (req) => {
      const actorId = req.userId;
      if (actorId == null) throw new UnauthorizedError();
      return withTransaction(async (client) => {
        const { rows } = await client.query(
          `INSERT INTO sponsor_page_instructions (page_key, body) VALUES ('merch', $1::jsonb) ON CONFLICT (event_key, page_key) DO UPDATE SET body = EXCLUDED.body RETURNING body`,
          [JSON.stringify(req.body.body)],
        );
        await audit(client, {
          actorId,
          entityType: "sponsor_page_instructions",
          entityId: "merch",
          action: "updated",
          after: rows[0],
        });
        return rows[0];
      });
    },
  );
}
