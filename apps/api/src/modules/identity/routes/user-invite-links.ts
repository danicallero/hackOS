import { randomBytes } from "node:crypto";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { pool, type Queryable, withTransaction } from "../../../db/pool.js";
import { audit } from "../../../lib/audit.js";
import {
  getRequestAuthorizationContext,
  requireAnyCapability,
  requireCapability,
  userHasCapability,
} from "../../../lib/capabilities.js";
import { idempotencyGuard } from "../../../lib/idempotency.js";
import { routeAccessConfig as routeAccess } from "../../../lib/route-policy.js";
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from "../../../runtime/errors.js";
import {
  lockRoleGraph,
  requireInviteRoleAuthority,
  roleIdsGrantCapability,
  rolesOutsideInviteAuthority,
} from "../invite-role-authority.js";
import {
  inviteLinkIsExpired,
  inviteLinkResponse,
  serializeInviteLink,
} from "./invite-link-response.js";

export type UserInviteLinkKind = "staff" | "sponsor" | "participant";

export interface UserInviteLinkRow {
  id: number;
  token: string;
  kind: UserInviteLinkKind;
  enterprise_id: number | null;
  application_id: number | null;
  created_by: number | null;
  created_by_representative: boolean;
  role_ids: number[];
  wildcard_authorized: boolean;
  max_redeems: number | null;
  redeemed_count: number;
  expires_at: Date | null;
  revoked_at: Date | null;
  created_at: Date;
}

export async function findUserInviteLink(
  db: Queryable,
  token: string,
  lock = false,
): Promise<UserInviteLinkRow | undefined> {
  const { rows } = await db.query(
    `SELECT id, token, kind, enterprise_id, application_id, created_by, created_by_representative,
            role_ids, wildcard_authorized, max_redeems, redeemed_count, expires_at, revoked_at, created_at
       FROM user_invite_links
      WHERE token = $1${lock ? " FOR UPDATE" : ""}`,
    [token],
  );
  return rows[0] as UserInviteLinkRow | undefined;
}

const inviteKind = z.enum(["staff", "sponsor", "participant"]);

const userInviteLinkResponse = inviteLinkResponse.extend({
  kind: inviteKind,
  enterpriseId: z.number().nullable(),
  enterpriseName: z.string().nullable(),
  applicationId: z.number().nullable(),
  applicationName: z.string().nullable(),
  roleIds: z.array(z.number()),
});

type UserInviteLinkResponse = z.infer<typeof userInviteLinkResponse>;

const listedUserInviteLink = userInviteLinkResponse.extend({
  token: z.string().nullable(),
  url: z.string().nullable(),
});

function toResponse(row: Record<string, unknown>): UserInviteLinkResponse {
  return {
    ...serializeInviteLink(row),
    kind: row.kind as UserInviteLinkKind,
    enterpriseId: row.enterprise_id == null ? null : Number(row.enterprise_id),
    enterpriseName: (row.enterprise_name as string | null) ?? null,
    applicationId: row.application_id == null ? null : Number(row.application_id),
    applicationName: (row.application_name as string | null) ?? null,
    roleIds: (row.role_ids as number[]) ?? [],
  };
}

async function listLinks(
  actorId: number,
  sponsorOnly: boolean,
): Promise<z.infer<typeof listedUserInviteLink>[]> {
  const outside = new Set(await rolesOutsideInviteAuthority(pool, actorId));
  const { rows } = await pool.query(
    `SELECT l.id, l.token, l.kind, l.enterprise_id, e.name AS enterprise_name,
            l.application_id, a.name AS application_name,
            NULLIF(BTRIM(CONCAT_WS(' ', creator.name, creator.surname)), '') AS created_by_name,
            l.role_ids, l.max_redeems, l.redeemed_count, l.expires_at,
            l.revoked_at, l.created_at,
            COALESCE(
              json_agg(
                json_build_object(
                  'id', r.id,
                  'user_id', r.user_id,
                  'email', r.email,
                  'name', r.name,
                  'redeemed_at', r.redeemed_at,
                  'redeemed_ip', r.redeemed_ip,
                  'redeemed_user_agent', r.redeemed_user_agent
                ) ORDER BY r.redeemed_at DESC
              ) FILTER (WHERE r.id IS NOT NULL),
              '[]'::json
            ) AS redemptions
       FROM user_invite_links l
       LEFT JOIN enterprises e ON e.id = l.enterprise_id
       LEFT JOIN applications a ON a.id = l.application_id
       LEFT JOIN users creator ON creator.id = l.created_by
       LEFT JOIN user_invite_link_redemptions r ON r.link_id = l.id
      WHERE NOT $1::boolean OR l.kind = 'sponsor'
      GROUP BY l.id, e.name, a.name, creator.name, creator.surname
      ORDER BY l.created_at DESC`,
    [sponsorOnly],
  );
  return rows.map((row: Record<string, unknown>) => {
    const link = toResponse(row);
    const manageable = sponsorOnly
      ? link.roleIds.length === 0
      : !link.roleIds.some((roleId) => outside.has(roleId));
    return manageable ? link : { ...link, token: null, url: null };
  });
}

/** H8, H43, #929 */
export async function sponsorOnlyCaller(req: FastifyRequest): Promise<boolean> {
  return !(await userHasCapability(
    getRequestAuthorizationContext(req),
    CAPABILITIES.INVITES_MANAGE,
  ));
}

function assertSponsorScope(
  sponsorOnly: boolean,
  link: { kind: UserInviteLinkKind; roleIds: readonly number[] },
): void {
  if (sponsorOnly && (link.kind !== "sponsor" || link.roleIds.length > 0)) {
    throw new ForbiddenError("Sponsor managers can only manage sponsor links without roles", {
      capability: CAPABILITIES.INVITES_MANAGE,
    });
  }
}

/** H10 */
async function requireLinkApplication(
  client: Queryable,
  kind: UserInviteLinkKind,
  applicationId: number | null,
): Promise<string | null> {
  if ((kind === "participant") !== (applicationId !== null)) {
    throw new BadRequestError(
      "Participant invite links require applicationId; other invite links cannot have one",
    );
  }
  if (applicationId === null) return null;
  const { rows } = await client.query<{ name: string }>(
    `SELECT name FROM applications WHERE id = $1 AND event_key = current_edition() FOR SHARE`,
    [applicationId],
  );
  if (!rows[0]) throw new NotFoundError("Form not found", { applicationId });
  return rows[0].name;
}

export function registerUserInviteLinkRoutes(app: FastifyInstance): void {
  const api = app.withTypeProvider<ZodTypeProvider>();
  const manage = requireAnyCapability(CAPABILITIES.INVITES_MANAGE, CAPABILITIES.SPONSORS_MANAGE);
  const policy = routeAccess({
    kind: "capability",
    anyOf: [CAPABILITIES.INVITES_MANAGE, CAPABILITIES.SPONSORS_MANAGE],
  });

  api.get(
    "/api/invites/application-options",
    {
      preHandler: requireCapability(CAPABILITIES.INVITES_MANAGE),
      config: routeAccess({ kind: "capability", capability: CAPABILITIES.INVITES_MANAGE }),
      schema: {
        response: {
          200: z.object({
            applications: z.array(z.object({ id: z.number(), name: z.string() })),
          }),
        },
        summary: "List form options for participant links",
        description:
          "Lists current-edition form names a participant invite link can open late, without exposing form administration (H10).",
      },
    },
    async () => {
      const { rows } = await pool.query<{ id: number; name: string }>(
        `SELECT id, name FROM applications WHERE event_key = current_edition() ORDER BY name, id`,
      );
      return { applications: rows };
    },
  );

  api.get(
    "/api/invites/user-links",
    {
      preHandler: manage,
      config: policy,
      schema: {
        response: { 200: z.array(listedUserInviteLink) },
        summary: "List reusable user invite links",
        description:
          "Lists reusable account-creation links for staff, sponsors, or participants with their limits, status, and redemptions. Sponsor managers without invites:manage see only sponsor links. `token` and `url` are null on a link whose roles the caller could not have assigned (H8, H10, H43).",
      },
    },
    async (req) => listLinks(req.userId as number, await sponsorOnlyCaller(req)),
  );

  api.post(
    "/api/invites/user-links",
    {
      preHandler: [manage, idempotencyGuard],
      config: policy,
      schema: {
        body: z.object({
          kind: inviteKind,
          enterpriseId: z.number().int().positive().optional(),
          applicationId: z.number().int().positive().optional(),
          roleIds: z.array(z.number().int().positive()).default([]),
          maxRedeems: z.number().int().positive().nullable().default(null),
          expiresInMinutes: z
            .number()
            .int()
            .positive()
            .nullable()
            .default(7 * 24 * 60),
        }),
        response: { 201: userInviteLinkResponse },
        summary: "Create a reusable user invite link",
        description:
          "Creates a reusable account-creation link. Each claimant supplies their own email; any kind of link can pre-assign roles on acceptance, a sponsor link auto-links to an enterprise, and a participant link lets each account submit its one form outside the window, into review (no waitlist, no auto-confirmation). Sponsor managers without invites:manage may create only sponsor links without roles. Every pre-assigned role must sit below the caller's highest role and grant only capabilities the caller holds (H8, H10, H43).",
      },
    },
    async (req, reply) => {
      const { kind, enterpriseId, maxRedeems, expiresInMinutes } = req.body;
      const applicationId = req.body.applicationId ?? null;
      const roleIds = [...new Set(req.body.roleIds)];
      assertSponsorScope(await sponsorOnlyCaller(req), { kind, roleIds });

      if (kind === "sponsor" && enterpriseId === undefined) {
        throw new BadRequestError("Sponsor invite links require enterpriseId");
      }
      if (kind !== "sponsor" && enterpriseId !== undefined) {
        throw new BadRequestError("enterpriseId is only valid for sponsor invite links");
      }
      // H10: a bare staff link exists only to grant roles.
      if (kind === "staff" && roleIds.length === 0) {
        throw new BadRequestError("Staff invite links require at least one role");
      }

      const token = randomBytes(32).toString("base64url");
      const result = await withTransaction(async (client) => {
        await lockRoleGraph(client);
        const wildcardAuthorized = await requireInviteRoleAuthority(
          client,
          req.userId as number,
          roleIds,
          { requireExisting: true },
        );
        if (kind === "staff" && !(await roleIdsGrantCapability(client, roleIds))) {
          throw new BadRequestError("Staff invite links require a role with capabilities");
        }

        let enterprise: { id: number; name: string } | undefined;
        if (enterpriseId !== undefined) {
          const { rows } = await client.query(
            `SELECT id, name FROM enterprises WHERE id = $1 AND event_key = current_edition() FOR SHARE`,
            [enterpriseId],
          );
          enterprise = rows[0] as { id: number; name: string } | undefined;
          if (!enterprise) throw new NotFoundError("Company not found", { enterpriseId });
        }

        const applicationName = await requireLinkApplication(client, kind, applicationId);

        const { rows } = await client.query(
          `INSERT INTO user_invite_links
             (token, kind, enterprise_id, created_by, role_ids, wildcard_authorized,
              max_redeems, expires_at, application_id)
           VALUES ($1, $2, $3, $4, $5, $6, $7,
                   CASE WHEN $8::integer IS NULL THEN NULL
                        ELSE now() + ($8::integer * interval '1 minute') END, $9)
           RETURNING id, token, kind, enterprise_id, application_id, role_ids, wildcard_authorized,
                     max_redeems, redeemed_count, expires_at, revoked_at, created_at`,
          [
            token,
            kind,
            enterpriseId ?? null,
            req.userId,
            roleIds,
            wildcardAuthorized,
            maxRedeems,
            expiresInMinutes,
            applicationId,
          ],
        );
        const created = rows[0] as UserInviteLinkRow;
        await audit(client, {
          actorId: req.userId,
          entityType: "user_invite_link",
          entityId: created.id,
          action: "create",
          source: "admin",
          after: {
            kind,
            enterpriseId: enterpriseId ?? null,
            applicationId,
            roleIds,
            maxRedeems,
            expiresInMinutes,
          },
        });
        return {
          ...created,
          enterprise_name: enterprise?.name ?? null,
          application_name: applicationName,
          redemptions: [],
        };
      });

      return reply.code(201).send(toResponse(result));
    },
  );

  api.put(
    "/api/invites/user-links/:id",
    {
      preHandler: [manage, idempotencyGuard],
      config: policy,
      schema: {
        params: z.object({ id: z.coerce.number().int().positive() }),
        body: z.object({
          kind: inviteKind,
          enterpriseId: z.number().int().positive().nullable(),
          applicationId: z.number().int().positive().nullable().default(null),
          roleIds: z.array(z.number().int().positive()),
          maxRedeems: z.number().int().positive().nullable(),
          expiresInMinutes: z.number().int().positive().nullable(),
        }),
        response: { 200: userInviteLinkResponse },
        summary: "Edit an unused reusable user invite link",
        description:
          "Changes a reusable invite link's grants, limit, and expiry only before its first redemption and while it is active. Every pre-assigned role, both the link's current ones and the new ones, must sit below the caller's highest role and grant only capabilities the caller holds (H8, H10, #777).",
      },
    },
    async (req) => {
      const { kind, enterpriseId, applicationId, maxRedeems, expiresInMinutes } = req.body;
      const roleIds = [...new Set(req.body.roleIds)];
      const sponsorOnly = await sponsorOnlyCaller(req);
      assertSponsorScope(sponsorOnly, { kind, roleIds });
      if ((kind === "sponsor") !== (enterpriseId !== null)) {
        throw new BadRequestError(
          "Sponsor invite links require enterpriseId; other invite links cannot have one",
        );
      }
      if (kind === "staff" && roleIds.length === 0) {
        throw new BadRequestError("Staff invite links require at least one role");
      }
      const updated = await withTransaction(async (client) => {
        await lockRoleGraph(client);
        const { rows } = await client.query(
          `SELECT id, token, kind, enterprise_id, application_id, role_ids, wildcard_authorized,
                  max_redeems, redeemed_count, expires_at, revoked_at, created_at
             FROM user_invite_links WHERE id = $1 FOR UPDATE`,
          [req.params.id],
        );
        const link = rows[0] as UserInviteLinkRow | undefined;
        if (!link) throw new NotFoundError("User invite link not found", { id: req.params.id });
        assertSponsorScope(sponsorOnly, { kind: link.kind, roleIds: link.role_ids });
        if (link.redeemed_count > 0 || inviteLinkIsExpired(link)) {
          throw new ConflictError("Only active, unused user invite links can be edited", {
            id: req.params.id,
          });
        }
        await requireInviteRoleAuthority(client, req.userId as number, link.role_ids);
        const wildcardAuthorized = await requireInviteRoleAuthority(
          client,
          req.userId as number,
          roleIds,
          { requireExisting: true },
        );
        if (kind === "staff" && !(await roleIdsGrantCapability(client, roleIds))) {
          throw new BadRequestError("Staff invite links require a role with capabilities");
        }
        let enterpriseName: string | null = null;
        if (enterpriseId !== null) {
          const enterprise = await client.query(
            `SELECT name FROM enterprises WHERE id = $1 AND event_key = current_edition() FOR SHARE`,
            [enterpriseId],
          );
          if (!enterprise.rows[0]) throw new NotFoundError("Company not found", { enterpriseId });
          enterpriseName = (enterprise.rows[0] as { name: string }).name;
        }
        const applicationName = await requireLinkApplication(client, kind, applicationId);
        const result = await client.query(
          `UPDATE user_invite_links
              SET kind = $2, enterprise_id = $3, role_ids = $4, wildcard_authorized = $5,
                  max_redeems = $6, application_id = $8,
                  expires_at = CASE WHEN $7::integer IS NULL THEN NULL
                                    ELSE now() + ($7::integer * interval '1 minute') END
            WHERE id = $1
          RETURNING id, token, kind, enterprise_id, application_id, role_ids, wildcard_authorized, max_redeems,
                    redeemed_count, expires_at, revoked_at, created_at`,
          [
            req.params.id,
            kind,
            enterpriseId,
            roleIds,
            wildcardAuthorized,
            maxRedeems,
            expiresInMinutes,
            applicationId,
          ],
        );
        const row = result.rows[0] as UserInviteLinkRow;
        await audit(client, {
          actorId: req.userId,
          entityType: "user_invite_link",
          entityId: row.id,
          action: "update",
          source: "admin",
          before: {
            kind: link.kind,
            enterpriseId: link.enterprise_id,
            applicationId: link.application_id,
            roleIds: link.role_ids,
            maxRedeems: link.max_redeems,
            expiresAt: link.expires_at?.toISOString() ?? null,
          },
          after: { kind, enterpriseId, applicationId, roleIds, maxRedeems, expiresInMinutes },
        });
        return {
          ...row,
          enterprise_name: enterpriseName,
          application_name: applicationName,
          redemptions: [],
        };
      });
      return toResponse(updated);
    },
  );

  api.post(
    "/api/invites/user-links/:id/withdraw",
    {
      preHandler: manage,
      config: policy,
      schema: {
        params: z.object({ id: z.coerce.number().int().positive() }),
        response: { 200: z.object({ success: z.literal(true) }) },
        summary: "Withdraw a reusable user invite link",
        description:
          "Immediately prevents further account creation from a reusable user invite link while preserving its redemption history (H10).",
      },
    },
    async (req) => {
      const sponsorOnly = await sponsorOnlyCaller(req);
      await withTransaction(async (client) => {
        const { rows } = await client.query(
          `SELECT id, kind, enterprise_id, role_ids, max_redeems, redeemed_count,
                  expires_at, revoked_at
             FROM user_invite_links WHERE id = $1 FOR UPDATE`,
          [req.params.id],
        );
        const link = rows[0] as UserInviteLinkRow | undefined;
        if (!link) throw new NotFoundError("User invite link not found", { id: req.params.id });
        assertSponsorScope(sponsorOnly, { kind: link.kind, roleIds: link.role_ids });
        if (link.revoked_at !== null) {
          throw new ConflictError("User invite link is already withdrawn", { id: req.params.id });
        }
        await client.query(`UPDATE user_invite_links SET revoked_at = now() WHERE id = $1`, [
          req.params.id,
        ]);
        await audit(client, {
          actorId: req.userId,
          entityType: "user_invite_link",
          entityId: req.params.id,
          action: "withdraw",
          source: "admin",
          before: {
            kind: link.kind,
            enterpriseId: link.enterprise_id,
            applicationId: link.application_id,
            roleIds: link.role_ids,
            maxRedeems: link.max_redeems,
            redeemedCount: link.redeemed_count,
            expiresAt: link.expires_at?.toISOString() ?? null,
          },
        });
      });
      return { success: true as const };
    },
  );
}
