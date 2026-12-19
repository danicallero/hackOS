import { randomBytes } from "node:crypto";
import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { pool, withTransaction } from "../../db/pool.js";
import { audit } from "../../lib/audit.js";
import { NotFoundError } from "../../lib/errors.js";
import { idempotencyGuard } from "../../lib/idempotency.js";
import { routeAccessOption as access } from "../../lib/route-policy.js";
import { requireEnterpriseAccess } from "./access.js";

const enterpriseParam = { source: "params", field: "enterpriseId" } as const;
const params = z.object({ enterpriseId: z.coerce.number().int().positive() });
const linkParams = params.extend({ linkId: z.coerce.number().int().positive() });
const linkResponse = z.object({
  id: z.number(),
  token: z.string(),
  expiresAt: z.string(),
  remainingRedeems: z.number(),
});
const policy = access({
  kind: "contextual",
  policy: "enterprise-access",
  resource: enterpriseParam,
});
const owner = requireEnterpriseAccess(enterpriseParam);

export function registerRepresentativeInviteRoutes(app: FastifyInstance): void {
  const r = app.withTypeProvider<ZodTypeProvider>();
  r.get(
    "/api/enterprises/:enterpriseId/invite-links",
    {
      ...policy,
      preHandler: owner,
      schema: {
        params,
        response: { 200: z.array(linkResponse) },
        summary: "List enterprise invite links",
        description:
          "Lists active sponsor links without assigned roles and with finite expiry and redemption limits for this enterprise, for its representatives and sponsor managers (H8, H43).",
      },
    },
    async (req) => {
      const { rows } = await pool.query(
        `SELECT id, token, expires_at, max_redeems - redeemed_count AS remaining
      FROM user_invite_links WHERE enterprise_id = $1 AND kind = 'sponsor' AND cardinality(role_ids) = 0
      AND revoked_at IS NULL AND expires_at > now() AND max_redeems > redeemed_count
      ORDER BY created_at DESC, id DESC`,
        [req.params.enterpriseId],
      );
      return rows.map((row) => ({
        id: Number(row.id),
        token: String(row.token),
        expiresAt: (row.expires_at as Date).toISOString(),
        remainingRedeems: Number(row.remaining),
      }));
    },
  );
  r.post(
    "/api/enterprises/:enterpriseId/invite-links",
    {
      ...policy,
      preHandler: [owner, idempotencyGuard],
      schema: {
        params,
        response: { 201: linkResponse },
        summary: "Create enterprise invite link",
        description:
          "Creates a role-free sponsor link for the authorized enterprise, valid for seven days and up to ten redemptions (H8, H43).",
      },
    },
    async (req, reply) => {
      const token = randomBytes(32).toString("base64url");
      const row = await withTransaction(async (client) => {
        const { rows } = await client.query(
          `INSERT INTO user_invite_links (token, kind, enterprise_id, created_by, role_ids, wildcard_authorized, max_redeems, expires_at)
        VALUES ($1, 'sponsor', $2, $3, '{}', false, 10, now() + interval '7 days') RETURNING id, expires_at`,
          [token, req.params.enterpriseId, req.userId],
        );
        await audit(client, {
          actorId: req.userId,
          entityType: "user_invite_link",
          entityId: rows[0].id,
          action: "create",
          source: "admin",
          after: {
            kind: "sponsor",
            enterpriseId: req.params.enterpriseId,
            roleIds: [],
            maxRedeems: 10,
            expiresInMinutes: 10080,
          },
        });
        return rows[0];
      });
      return reply.code(201).send({
        id: Number(row.id),
        token,
        expiresAt: (row.expires_at as Date).toISOString(),
        remainingRedeems: 10,
      });
    },
  );
  r.post(
    "/api/enterprises/:enterpriseId/invite-links/:linkId/withdraw",
    {
      ...policy,
      preHandler: owner,
      schema: {
        params: linkParams,
        response: { 200: z.object({ success: z.literal(true) }) },
        summary: "Withdraw enterprise invite link",
        description:
          "Withdraws a role-free sponsor link belonging to the authorized enterprise and preserves its redemption history (H8, H43).",
      },
    },
    async (req) => {
      await withTransaction(async (client) => {
        const { rows } = await client.query(
          `SELECT id, max_redeems, redeemed_count, expires_at FROM user_invite_links
        WHERE id = $1 AND enterprise_id = $2 AND kind = 'sponsor' AND cardinality(role_ids) = 0 AND revoked_at IS NULL FOR UPDATE`,
          [req.params.linkId, req.params.enterpriseId],
        );
        if (!rows[0]) throw new NotFoundError("Enterprise invite link not found");
        await client.query("UPDATE user_invite_links SET revoked_at = now() WHERE id = $1", [
          req.params.linkId,
        ]);
        await audit(client, {
          actorId: req.userId,
          entityType: "user_invite_link",
          entityId: req.params.linkId,
          action: "withdraw",
          source: "admin",
          before: {
            kind: "sponsor",
            enterpriseId: req.params.enterpriseId,
            roleIds: [],
            maxRedeems: rows[0].max_redeems,
            redeemedCount: rows[0].redeemed_count,
            expiresAt: (rows[0].expires_at as Date | null)?.toISOString() ?? null,
          },
        });
      });
      return { success: true as const };
    },
  );
}
