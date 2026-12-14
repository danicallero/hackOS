import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { pool, type Queryable, withTransaction } from "../../db/pool.js";
import { audit } from "../../lib/audit.js";
import { ConflictError, NotFoundError, UnauthorizedError } from "../../lib/errors.js";
import { idempotencyGuard } from "../../lib/idempotency.js";
import { MAX_PAGE_SIZE } from "../../lib/pagination.js";
import { routeAccessOption as access } from "../../lib/route-policy.js";
import { requireEnterpriseAccess, requireSponsorPortalAccess } from "./access.js";
import {
  enterpriseParam,
  merchColumns,
  merchCompanies,
  ownerPolicy,
  recordMerchVersion,
} from "./merch.js";

const restoreParams = z.object({
  enterpriseId: z.coerce.number().int().positive(),
  id: z.coerce.number().int().positive(),
  versionId: z.coerce.number().int().positive(),
});

interface MerchSnapshot {
  location: string;
  item: string;
  observations: string;
  createdAt: string;
}

async function lockRow(db: Queryable, id: number, enterpriseId: number) {
  const { rows } = await db.query(
    `SELECT ${merchColumns} FROM sponsor_merch WHERE id = $1 AND enterprise_id = $2 AND event_key = current_edition() FOR UPDATE`,
    [id, enterpriseId],
  );
  return rows[0];
}

/** H74: puts one row back as a version had it, re-creating it under the same id if deleted. */
async function restoreMerchVersion(
  actorId: number,
  { enterpriseId, id, versionId }: z.infer<typeof restoreParams>,
) {
  return withTransaction(async (client) => {
    const version = await client.query<{ snapshot: MerchSnapshot }>(
      `SELECT snapshot FROM sponsor_merch_versions WHERE id = $1 AND enterprise_id = $2 AND merch_id = $3 AND event_key = current_edition()`,
      [versionId, enterpriseId, id],
    );
    const snapshot = version.rows[0]?.snapshot;
    if (!snapshot) throw new NotFoundError("Version not found", { versionId });
    const values = [id, enterpriseId, snapshot.location, snapshot.item, snapshot.observations];
    const entry = { actorId, entityType: "sponsor_merch", entityId: id, action: "restored" };

    let before = await lockRow(client, id, enterpriseId);
    if (!before) {
      const { rows } = await client.query(
        `INSERT INTO sponsor_merch (id, enterprise_id, location, item, observations, created_at) OVERRIDING SYSTEM VALUE VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT (id) DO NOTHING RETURNING ${merchColumns}`,
        [...values, snapshot.createdAt],
      );
      if (rows[0]) {
        await recordMerchVersion(client, actorId, "created", rows[0]);
        await audit(client, { ...entry, after: rows[0] });
        return rows[0];
      }
      // A concurrent restore inserted it first; this one now sees its row.
      before = await lockRow(client, id, enterpriseId);
      if (!before) throw new NotFoundError("Merchandising row not found");
    }
    if (
      before.location === snapshot.location &&
      before.item === snapshot.item &&
      before.observations === snapshot.observations
    )
      throw new ConflictError("This version matches the current content", {
        code: ERROR_REASONS.VERSION_MATCHES_CURRENT,
      });
    const { rows } = await client.query(
      `UPDATE sponsor_merch SET location = $3, item = $4, observations = $5 WHERE id = $1 AND enterprise_id = $2 RETURNING ${merchColumns}`,
      values,
    );
    await recordMerchVersion(client, actorId, "updated", rows[0]);
    await audit(client, { ...entry, before, after: rows[0] });
    return rows[0];
  });
}

export function registerMerchHistoryRoutes(app: FastifyInstance): void {
  const r = app.withTypeProvider<ZodTypeProvider>();
  r.get(
    "/api/sponsor-merch/versions",
    {
      ...access({ kind: "contextual", policy: "sponsor-portal-access" }),
      preHandler: requireSponsorPortalAccess,
      schema: {
        querystring: z.object({
          limit: z.coerce.number().int().min(1).max(MAX_PAGE_SIZE).default(50),
          offset: z.coerce.number().int().min(0).default(0),
          enterpriseId: z.coerce.number().int().positive().optional(),
          merchId: z.coerce.number().int().positive().optional(),
        }),
        summary: "List sponsor merchandising history",
        description:
          "Newest-first versions of merchandising rows in the viewed edition, with each row's previous snapshot and whether restoring would change it. Sponsor representatives see only their own companies; sponsors:manage sees all (H74).",
      },
    },
    async (req) => {
      const ids = (await merchCompanies(req)).map((e) => Number(e.id));
      const { rows } = await pool.query(
        `WITH history AS (
           SELECT id, merch_id, enterprise_id, editor_id, action, snapshot, created_at,
                  lag(snapshot) OVER (PARTITION BY merch_id ORDER BY id) AS previous_snapshot
             FROM sponsor_merch_versions
            WHERE event_key = current_edition() AND enterprise_id = ANY($1::int[])
              AND ($4::int IS NULL OR enterprise_id = $4)
              AND ($5::int IS NULL OR merch_id = $5)
         )
         SELECT v.id, v.merch_id AS "merchId", v.enterprise_id AS "enterpriseId", v.action,
                v.snapshot, v.previous_snapshot AS "previousSnapshot", v.created_at AS "createdAt",
                u.name, u.surname,
                m.id IS NULL OR (m.enterprise_id = v.enterprise_id
                  AND (m.location, m.item, m.observations) IS DISTINCT FROM
                  (v.snapshot->>'location', v.snapshot->>'item', v.snapshot->>'observations')) AS restorable,
                count(*) OVER ()::int AS total
           FROM history v
           LEFT JOIN sponsor_merch m ON m.id = v.merch_id
           LEFT JOIN users u ON u.id = v.editor_id
                AND u.account_state = 'active' AND u.anonymized_at IS NULL
          ORDER BY v.id DESC
          LIMIT $2 OFFSET $3`,
        [
          ids,
          req.query.limit,
          req.query.offset,
          req.query.enterpriseId ?? null,
          req.query.merchId ?? null,
        ],
      );
      return {
        total: rows[0]?.total ?? 0,
        versions: rows.map(({ total: _total, ...version }) => version),
      };
    },
  );
  r.post(
    "/api/enterprises/:enterpriseId/merch/:id/versions/:versionId/restore",
    {
      ...ownerPolicy,
      preHandler: [requireEnterpriseAccess(enterpriseParam), idempotencyGuard],
      schema: {
        params: restoreParams,
        summary: "Restore a sponsor merchandising version",
        description:
          "Puts one row back as it was in a version, re-creating it under the same id if it was deleted. Fails when nothing differs. Records a new version and audits it as restored (H74).",
      },
    },
    async (req) => {
      if (req.userId == null) throw new UnauthorizedError();
      return restoreMerchVersion(req.userId, req.params);
    },
  );
}
