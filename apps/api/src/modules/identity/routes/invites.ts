import { randomBytes } from "node:crypto";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { TRIGGER_EVENTS } from "@hackos/shared/role-grant-triggers";
import { hashPassword } from "better-auth/crypto";
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { pool, withTransaction } from "../../../db/pool.js";
import { audit, auditMany } from "../../../lib/audit.js";
import { requireAuth, requireCapability } from "../../../lib/capabilities.js";
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from "../../../lib/errors.js";
import { idempotencyGuard } from "../../../lib/idempotency.js";
import { optionalPageQuery, pageClause } from "../../../lib/pagination.js";
import { keyByIp, rateLimitGuard } from "../../../lib/rate-limit.js";
import { routeAccessConfig as routeAccess } from "../../../lib/route-policy.js";
import { grantLinkLateSubmission } from "../../applications/late-grants.js";
import { getEventName } from "../../event/service.js";
import { languageSchema } from "../../logistics/schemas.js";
import { reconcileTicketAccess } from "../../logistics/tickets.js";
import {
  assertRepresentativeSeat,
  atRepresentativeLimit,
  representativeSeats,
} from "../../sponsors/representative-limit.js";
import { createVerificationReminderLink } from "../auth.js";
import {
  inviteContainsWildcardRole,
  lockRoleGraph,
  requireInviteRoleAuthority,
} from "../invite-role-authority.js";
import { enqueueAuthEmail } from "../outbox.js";
import { applyRoleGrantRule } from "../role-grants.js";
import {
  findEnterpriseInviteLink,
  registerEnterpriseInviteLinkRoutes,
} from "./enterprise-invite-links.js";
import { registerInviteDirectoryRoute } from "./invite-directory.js";
import {
  inviteClaimUrl,
  inviteLinkIsExpired,
  remainingLinkRedeems,
} from "./invite-link-response.js";
import { findUserInviteLink, registerUserInviteLinkRoutes } from "./user-invite-links.js";

/**
 * Whether an invited sponsor/staff account is asked for a shirt size and/or
 * dietary restrictions before claiming — event-configurable per kind, since
 * not every event caters on-site sponsors/staff (H10). `requireShirtSize`
 * blocks the claim when missing; `requireDietary` only controls whether the
 * claim form shows the dietary fields for this kind — like everywhere else
 * in the app (H12), dietary answers are never a hard block, since an
 * invitee may simply have none. Participants are unaffected: their shirt
 * size is always required, their dietary fields always shown.
 */
async function inviteRequirements(
  kind: "staff" | "sponsor" | "participant",
): Promise<{ requireShirtSize: boolean; requireDietary: boolean }> {
  if (kind === "participant") return { requireShirtSize: true, requireDietary: true };
  const { rows } = await pool.query(
    `SELECT require_sponsor_shirt_size, require_sponsor_dietary,
            require_staff_shirt_size, require_staff_dietary
       FROM event_config WHERE id = 1`,
  );
  const row = rows[0] ?? {
    require_sponsor_shirt_size: false,
    require_sponsor_dietary: false,
    require_staff_shirt_size: false,
    require_staff_dietary: false,
  };
  return kind === "sponsor"
    ? {
        requireShirtSize: row.require_sponsor_shirt_size,
        requireDietary: row.require_sponsor_dietary,
      }
    : { requireShirtSize: row.require_staff_shirt_size, requireDietary: row.require_staff_dietary };
}

/**
 * Invitations (H9, H10): admin creates an invite by email + kind
 * (staff | sponsor | participant); the invited person follows the link and
 * creates their OWN account (name, surname, password, food intolerances,
 * shirt size where applicable) — the admin never fills anyone's data in.
 *
 * Token storage: email_verification_tokens with type 'sponsor_invite'
 * (kind=sponsor, carries enterprise_id) or 'account_claim' (staff /
 * participant). The `kind` column tells acceptance which
 * profile fields to demand. Expired invite -> the org regenerates
 * (POST /:id/regenerate): new token row, old one stamped used (H9).
 * Reusable links live in enterprise_invite_links (the company-scoped H43
 * flow) or user_invite_links (the H10 staff/sponsor/participant flow); both
 * use the same acceptance endpoint and row-locked redemption rules.
 *
 * The invite email is queued through notification_outbox like every other
 * auth email. The invitee has no user row yet, and outbox.user_id is NOT
 * NULL -> the row is attached to the INVITING admin with the real recipient
 * in payload.recipient (see brief: payload carries template, recipient,
 * language, url; the notifications workstream owns delivery and must honor
 * payload.recipient over the user's own address for category 'auth' invites).
 */

const INVITE_TTL_HOURS = 24 * 7;
// Same lifetime as Better Auth's own sign-up verification link.
const VERIFY_LINK_SECONDS = 3600;

async function inviteEnterpriseName(enterpriseId: number | null): Promise<string | null> {
  if (enterpriseId === null) return null;
  const { rows } = await pool.query<{ name: string }>(
    "SELECT name FROM enterprises WHERE id = $1",
    [enterpriseId],
  );
  return rows.at(0)?.name ?? null;
}

async function roleNamesOf(roleIds: number[]): Promise<string[]> {
  const { rows } = await pool.query<{ name: string }>(
    "SELECT name FROM roles WHERE id = ANY($1::int[]) AND deleted_at IS NULL ORDER BY position DESC, id",
    [roleIds],
  );
  return rows.map((role) => role.name);
}

const inviteKind = z.enum(["staff", "sponsor", "participant"]);
const inviteListStatus = z.enum(["active", "expired", "used", "withdrawn"]);

const inviteResponse = z.object({
  id: z.number(),
  email: z.string(),
  kind: inviteKind,
  enterpriseId: z.number().nullable(),
  // Roles the invitee is added to on acceptance (H8/H10). Values are roles.id.
  roleIds: z.array(z.number()),
  expiresAt: z.string(),
  usedAt: z.string().nullable(),
  // token returned to the admin so the link can also be handed over manually
  token: z.string().nullable(),
});

function statusForInvite(row: TokenRow): z.infer<typeof inviteListStatus> {
  if (row.used_at !== null) return row.user_id === null ? "withdrawn" : "used";
  return row.expires_at <= new Date() ? "expired" : "active";
}

interface TokenRow {
  id: number;
  token: string;
  type: string;
  email: string;
  user_id: number | null;
  enterprise_id: number | null;
  expires_at: Date;
  used_at: Date | null;
  kind: Kind | null;
  role_ids: number[];
  wildcard_authorized: boolean;
  created_at: Date;
}

async function loadInviteForUpdate(
  client: Parameters<typeof lockRoleGraph>[0],
  id: number,
): Promise<TokenRow | undefined> {
  const { rows } = await client.query(
    `SELECT * FROM email_verification_tokens
     WHERE id = $1 AND type IN ('sponsor_invite', 'account_claim') FOR UPDATE`,
    [id],
  );
  return rows[0] as TokenRow | undefined;
}

async function enqueueInviteEmail(
  db: Parameters<typeof audit>[0],
  actorId: number,
  recipient: string,
  language: string,
  invite: TokenRow,
): Promise<void> {
  const { rows: actors } = await db.query<{ name: string; surname: string | null }>(
    "SELECT name, surname FROM users WHERE id = $1",
    [actorId],
  );
  const { rows: roles } = await db.query<{ name: string }>(
    "SELECT name FROM roles WHERE id = ANY($1::int[]) AND deleted_at IS NULL ORDER BY position DESC, id",
    [invite.role_ids],
  );
  const { rows: enterprises } = await db.query<{ name: string }>(
    "SELECT name FROM enterprises WHERE id = $1",
    [invite.enterprise_id],
  );
  const inviterName = [actors[0]?.name, actors[0]?.surname].filter(Boolean).join(" ").trim();
  await db.query(
    `INSERT INTO notification_outbox (user_id, category, channel, payload)
     VALUES ($1, 'auth', 'email', $2::jsonb)`,
    [
      actorId,
      JSON.stringify({
        template: "auth.invite",
        recipient,
        language,
        vars: {
          claimUrl: inviteClaimUrl(invite.token),
          inviterName,
          eventName: await getEventName(db),
          roleNames: roles.map((role) => role.name),
          enterpriseName: enterprises[0]?.name ?? "",
        },
      }),
    ],
  );
}

type Kind = "staff" | "sponsor" | "participant";

interface RedeemableInvite {
  invite: TokenRow | undefined;
  enterpriseLink: Awaited<ReturnType<typeof findEnterpriseInviteLink>>;
  userLink: Awaited<ReturnType<typeof findUserInviteLink>>;
  kind: Kind;
}

/**
 * Locks and validates the invite behind `token` (H9/H10): one-use tokens and
 * bounded reusable links serialize on the row lock so exactly one redeemer wins.
 * Shared by account creation and linking an existing account.
 */
async function loadRedeemableInvite(
  client: Parameters<typeof lockRoleGraph>[0],
  token: string,
): Promise<RedeemableInvite> {
  await lockRoleGraph(client);
  const { rows } = await client.query<TokenRow>(
    `SELECT * FROM email_verification_tokens
     WHERE token = $1 AND type IN ('sponsor_invite', 'account_claim')
     FOR UPDATE`,
    [token],
  );
  const invite = rows.at(0);
  if (invite) return redeemableTokenInvite(client, invite);
  return redeemableInviteLink(client, token);
}

async function redeemableTokenInvite(
  client: Parameters<typeof lockRoleGraph>[0],
  invite: TokenRow,
): Promise<RedeemableInvite> {
  if (invite.used_at !== null) {
    throw new ConflictError("Invite already used", { inviteId: invite.id });
  }
  if (invite.expires_at < new Date()) throw expiredInviteError();
  await assertInviteWildcardAuthorized(client, invite);
  const kind = invite.kind ?? (invite.type === "sponsor_invite" ? "sponsor" : "staff");
  return { invite, enterpriseLink: undefined, userLink: undefined, kind };
}

async function redeemableInviteLink(
  client: Parameters<typeof lockRoleGraph>[0],
  token: string,
): Promise<RedeemableInvite> {
  const enterpriseLink = await findEnterpriseInviteLink(client, token, true);
  const userLink = enterpriseLink ? undefined : await findUserInviteLink(client, token, true);
  const link = enterpriseLink ?? userLink;
  if (!link) throw new NotFoundError("Invite not found");
  if (inviteLinkIsExpired(link)) throw expiredInviteError();
  if (userLink) await assertInviteWildcardAuthorized(client, userLink);
  return { invite: undefined, enterpriseLink, userLink, kind: userLink?.kind ?? "sponsor" };
}

function expiredInviteError(): ConflictError {
  return new ConflictError("Invite expired — ask the organization to send a new one", {
    expired: true,
  });
}

async function assertInviteWildcardAuthorized(
  client: Parameters<typeof lockRoleGraph>[0],
  invite: Pick<TokenRow, "role_ids" | "wildcard_authorized">,
): Promise<void> {
  if (!invite.wildcard_authorized && (await inviteContainsWildcardRole(client, invite.role_ids))) {
    throw new ForbiddenError("This invitation was not authorized to grant the wildcard capability");
  }
}

interface RedeemTarget {
  userId: number;
  email: string;
  name: string;
  req: FastifyRequest;
}

type InviteClient = Parameters<typeof lockRoleGraph>[0];

/** H9/H43: a sponsor invite links the account to its enterprise and fires the enterprise rules. */
async function linkSponsorToEnterprise(
  client: InviteClient,
  userId: number,
  enterpriseId: number,
): Promise<void> {
  await client.query(
    `INSERT INTO sponsors (enterprise_id, user_id)
     SELECT $1, $2
     WHERE NOT EXISTS (
       SELECT 1 FROM sponsors WHERE enterprise_id = $1 AND user_id = $2
     )`,
    [enterpriseId, userId],
  );
  // H8: the Sponsor role is granted through the generic
  // role_grant_rules mechanism, not an ad hoc user_roles write. The
  // enterprise is passed as context so an admin can additionally (or
  // instead) configure a rule scoped to this one enterprise.
  await applyRoleGrantRule(client, userId, TRIGGER_EVENTS.SPONSOR_ENTERPRISE_LINKED, null, {
    enterpriseId,
  });
  await applyRoleGrantRule(client, userId, TRIGGER_EVENTS.JUDGE_ENTERPRISE_ASSIGNED, null, {
    enterpriseId,
  });
}

/** The two reusable-link tables share one redemption shape (H9, H10, H43). */
const LINK_TABLES = {
  enterprise: {
    redemptions: "enterprise_invite_link_redemptions",
    links: "enterprise_invite_links",
  },
  user: { redemptions: "user_invite_link_redemptions", links: "user_invite_links" },
} as const;

async function recordLinkRedemption(
  client: InviteClient,
  table: (typeof LINK_TABLES)[keyof typeof LINK_TABLES],
  linkId: number,
  { userId, email, name, req }: RedeemTarget,
): Promise<void> {
  const userAgent =
    typeof req.headers["user-agent"] === "string" ? req.headers["user-agent"] : null;
  await client.query(
    `INSERT INTO ${table.redemptions}
       (link_id, user_id, email, name, redeemed_ip, redeemed_user_agent)
     VALUES ($1, $2, $3, $4, $5::inet, $6)`,
    [linkId, userId, email, name, req.ip, userAgent],
  );
  await client.query(
    `UPDATE ${table.links} SET redeemed_count = redeemed_count + 1 WHERE id = $1`,
    [linkId],
  );
}

/**
 * H8/H10: pre-assigned roles (`role_ids` holds roles.id), assigned in the
 * active edition at redemption time (user_roles.event_key defaults to
 * current_edition(); protected roles stay global). Authority was checked when
 * the invitation was issued. A deleted role is skipped, implication rules
 * included: deletion revokes deferred grants.
 */
async function grantInviteRoles(
  client: InviteClient,
  userId: number,
  roleIds: number[],
): Promise<void> {
  if (!roleIds.length) return;
  const { rows } = await client.query<{ role_id: number; source: string }>(
    `WITH invited AS (
       SELECT r.id, requested.ordinality
         FROM unnest($2::int[]) WITH ORDINALITY AS requested(id, ordinality)
         JOIN roles r ON r.id = requested.id AND r.deleted_at IS NULL
     ), candidates AS (
       SELECT id AS role_id, 'invite'::text AS source, ordinality, 0 AS priority, 0 AS rule_id
         FROM invited
       UNION ALL
       SELECT rule.role_id, 'role_assigned:' || invited.id::text, invited.ordinality, 1, rule.id
         FROM invited JOIN role_grant_rules rule ON rule.source_role_id = invited.id
        WHERE rule.action = 'grant' AND rule.enabled = true AND rule.enterprise_id IS NULL
     ), first_grants AS (
       SELECT DISTINCT ON (role_id) role_id, source, ordinality, priority
         FROM candidates ORDER BY role_id, ordinality, priority, rule_id
     )
     INSERT INTO user_roles (user_id, role_id, assigned_by, source)
     SELECT $1, role_id, NULL, source FROM first_grants ORDER BY ordinality, priority, role_id
     ON CONFLICT (user_id, role_id, event_key) DO NOTHING
     RETURNING role_id, source`,
    [userId, roleIds],
  );
  await auditMany(
    client,
    rows
      .filter((row) => row.source.startsWith("role_assigned:"))
      .map((row) => ({
        actorId: null,
        entityType: "role",
        entityId: row.role_id,
        action: "assign_user",
        source: "system",
        after: { userId, sourceRoleId: Number(row.source.slice("role_assigned:".length)) },
      })),
  );
}

function acceptedEntity({ invite, enterpriseLink, userLink }: RedeemableInvite): {
  entityType: string;
  entityId: number;
} {
  if (enterpriseLink) return { entityType: "enterprise_invite_link", entityId: enterpriseLink.id };
  if (userLink) return { entityType: "user_invite_link", entityId: userLink.id };
  return { entityType: "invite", entityId: invite?.id ?? 0 };
}

function redeemableEnterpriseId({ invite, enterpriseLink, userLink }: RedeemableInvite) {
  return invite?.enterprise_id ?? enterpriseLink?.enterprise_id ?? userLink?.enterprise_id ?? null;
}

async function recordRedeemedLinks(
  client: InviteClient,
  { enterpriseLink, userLink }: RedeemableInvite,
  target: RedeemTarget,
): Promise<void> {
  if (enterpriseLink) {
    await recordLinkRedemption(client, LINK_TABLES.enterprise, enterpriseLink.id, target);
  }
  if (userLink) await recordLinkRedemption(client, LINK_TABLES.user, userLink.id, target);
}

/**
 * Applies a validated invite to `userId`: consumes it, links the sponsor to
 * the enterprise, records link redemptions, grants the pre-assigned roles and
 * audits it (H8/H9/H10/H43). Runs on the caller's transaction so a freshly
 * created account and an existing account get identical entitlements.
 */
async function redeemInvite(
  client: InviteClient,
  redeemable: RedeemableInvite,
  target: RedeemTarget,
  linkedExistingAccount: boolean,
): Promise<void> {
  const { invite, enterpriseLink, userLink, kind } = redeemable;
  const { userId } = target;
  if (invite) {
    await client.query(
      `UPDATE email_verification_tokens SET used_at = now(), user_id = $2 WHERE id = $1`,
      [invite.id, userId],
    );
  }

  const enterpriseId = redeemableEnterpriseId(redeemable);
  if (kind === "sponsor" && enterpriseId !== null) {
    if (userLink?.created_by_representative) {
      await assertRepresentativeSeat(client, enterpriseId, userId);
    }
    await linkSponsorToEnterprise(client, userId, enterpriseId);
  }
  await recordRedeemedLinks(client, redeemable, target);
  if (userLink?.application_id != null) {
    await grantLinkLateSubmission(client, userLink.application_id, userId, userLink.created_by);
  }

  const roleIds = invite?.role_ids ?? userLink?.role_ids ?? [];
  await grantInviteRoles(client, userId, roleIds);

  // Every invite kind follows the same role-derived entitlement rule.
  // This runs after both enterprise-triggered and pre-assigned role
  // grants, so one invite cannot issue a ticket before its complete role
  // set is visible to the reconciliation query.
  await reconcileTicketAccess(client, userId);

  await audit(client, {
    actorId: userId,
    ...acceptedEntity(redeemable),
    action: "accept",
    source: invite ? "email" : "link",
    after: {
      userId,
      kind,
      enterpriseId,
      roleIds,
      reusable: Boolean(enterpriseLink || userLink),
      linkedExistingAccount,
    },
  });
}

function assertInviteAddressedToAccount(
  invite: TokenRow | undefined,
  user: { email: string; email_verified: boolean },
): void {
  if (invite && (invite.email.toLowerCase() !== user.email.toLowerCase() || !user.email_verified)) {
    throw new ForbiddenError("This invitation was sent to a different, verified email address", {
      field: "email",
    });
  }
}

async function assertLinkNotRedeemedBy(
  client: InviteClient,
  { enterpriseLink, userLink }: RedeemableInvite,
  userId: number,
): Promise<void> {
  const link = enterpriseLink ?? userLink;
  if (!link) return;
  const table = enterpriseLink
    ? "enterprise_invite_link_redemptions"
    : "user_invite_link_redemptions";
  const { rowCount } = await client.query(
    `SELECT 1 FROM ${table} WHERE link_id = $1 AND user_id = $2`,
    [link.id, userId],
  );
  if (rowCount) throw new ConflictError("This account already used this invite link");
}

async function requireAndStoreShirtSize(
  client: InviteClient,
  kind: Kind,
  userId: number,
  currentSize: string | null,
  providedSize: string | null | undefined,
): Promise<void> {
  const { requireShirtSize } = await inviteRequirements(kind);
  if (requireShirtSize && !currentSize && !providedSize) {
    throw new BadRequestError("Shirt size is required", { field: "shirtSize" });
  }
  if (providedSize && !currentSize) {
    await client.query(`UPDATE users SET shirt_size = $2 WHERE id = $1`, [userId, providedSize]);
  }
}

async function createCredentialUser(
  client: InviteClient,
  {
    email,
    name,
    surname,
    password,
  }: { email: string; name: string; surname?: string | null; password: string },
): Promise<number> {
  const { rows: clash } = await client.query(`SELECT id FROM users WHERE email = $1`, [email]);
  if (clash.length > 0) {
    throw new ConflictError("An account with this email already exists", { email });
  }

  // The rows Better Auth sign-in expects (user + credential account),
  // written on this transaction so a failure leaves nothing behind (H10).
  const { rows: createdUsers } = await client.query<{ id: number }>(
    `INSERT INTO users (email, name, surname) VALUES ($1, $2, $3)
     ON CONFLICT (email) DO NOTHING
     RETURNING id`,
    [email, name, surname],
  );
  const userId = createdUsers[0]?.id;
  if (userId === undefined) {
    throw new ConflictError("An account with this email already exists", { email });
  }
  await client.query(
    `INSERT INTO accounts (user_id, account_id, provider_id, password)
     VALUES ($1, $2, 'credential', $3)`,
    [userId, String(userId), await hashPassword(password)],
  );
  return userId;
}

async function applyInviteProfile(
  client: InviteClient,
  userId: number,
  body: {
    language?: string | null;
    foodIntolerances?: number[] | null;
    foodIntoleranceNotes?: string | null;
    shirtSize?: string | null;
  },
  emailBound: boolean,
): Promise<void> {
  // An email-bound link proves mailbox ownership. A reusable link does
  // not, so it gets the sign-up verification email.
  await client.query(
    `UPDATE users
     SET email_verified = CASE WHEN $6 THEN true ELSE email_verified END,
         language = COALESCE($2, language),
         food_intolerances = COALESCE($3, food_intolerances),
         food_intolerance_notes = COALESCE($4, food_intolerance_notes),
         dietary_data_state = CASE
           WHEN cardinality(COALESCE($3, food_intolerances)) > 0
             OR NULLIF(BTRIM(COALESCE($4, food_intolerance_notes)), '') IS NOT NULL
           THEN 'present'
           ELSE 'not_provided'
         END,
         dietary_confirmed_at = CASE WHEN $7 THEN now() ELSE dietary_confirmed_at END,
         shirt_size = COALESCE($5, shirt_size)
     WHERE id = $1`,
    [
      userId,
      body.language ?? null,
      body.foodIntolerances ?? null,
      body.foodIntoleranceNotes ?? null,
      body.shirtSize ?? null,
      emailBound,
      body.foodIntolerances !== undefined || body.foodIntoleranceNotes !== undefined,
    ],
  );
}

const inviteListItem = z.object({
  id: z.number(),
  email: z.string(),
  kind: inviteKind,
  enterpriseId: z.number().nullable(),
  roleIds: z.array(z.number()),
  expiresAt: z.string(),
  usedAt: z.string().nullable(),
  usedByName: z.string().nullable(),
  usedByEmail: z.string().nullable(),
  status: inviteListStatus,
  createdAt: z.string(),
  token: z.string(),
});

const inviteListResponse = z.union([
  z.array(inviteListItem),
  z.object({ items: z.array(inviteListItem), total: z.number() }),
]);

export function registerInviteRoutes(app: FastifyInstance): void {
  const api = app.withTypeProvider<ZodTypeProvider>();
  const manage = requireCapability(CAPABILITIES.INVITES_MANAGE);

  registerEnterpriseInviteLinkRoutes(app);
  registerUserInviteLinkRoutes(app);
  registerInviteDirectoryRoute(app);

  // ── create (H10; H9/H43 use kind=sponsor + enterpriseId) ─────────────────

  api.post(
    "/api/invites",
    {
      preHandler: [manage, idempotencyGuard],
      config: routeAccess({ kind: "capability", capability: CAPABILITIES.INVITES_MANAGE }),
      schema: {
        summary: "Create an invite",
        description:
          "Creates a single-use email invite with pre-assigned roles and sends it. Every pre-assigned role must exist, sit below the caller's highest role and grant only capabilities the caller holds. Sponsor invites require an enterprise; an email that already has an account is a conflict (H8/H10).",
        body: z.object({
          email: z.string().email(),
          kind: inviteKind,
          enterpriseId: z.number().int().optional(),
          // Roles pre-assigned on acceptance (H8/H10). Values are roles.id.
          roleIds: z.array(z.number().int()).default([]),
        }),
        response: { 201: inviteResponse },
      },
    },
    async (req, reply) => {
      const email = req.body.email.trim().toLowerCase();
      const { kind, enterpriseId, roleIds } = req.body;

      if (kind === "sponsor" && enterpriseId === undefined) {
        throw new BadRequestError("Sponsor invites require enterpriseId");
      }
      if (kind !== "sponsor" && enterpriseId !== undefined) {
        throw new BadRequestError("enterpriseId is only valid for sponsor invites");
      }

      const { rows: existingUser } = await pool.query(`SELECT id FROM users WHERE email = $1`, [
        email,
      ]);
      if (existingUser.length > 0) {
        // Admin-facing endpoint — enumeration safety doesn't apply here (H10
        // admins hold INVITES_MANAGE); an explicit conflict beats a dead invite.
        throw new ConflictError("A user with this email already exists", { email });
      }
      if (enterpriseId !== undefined) {
        const { rows } = await pool.query(`SELECT id FROM enterprises WHERE id = $1`, [
          enterpriseId,
        ]);
        if (rows.length === 0) throw new NotFoundError("Enterprise not found", { enterpriseId });
      }

      const token = randomBytes(32).toString("base64url");
      const type = kind === "sponsor" ? "sponsor_invite" : "account_claim";

      const row = await withTransaction(async (client) => {
        // An invitation is a deferred membership assignment. Validate its
        // targets while the graph is locked (H8/H10, H53).
        await lockRoleGraph(client);
        const wildcardAuthorized = await requireInviteRoleAuthority(
          client,
          req.userId as number,
          roleIds,
          { requireExisting: true },
        );
        const { rows } = await client.query(
          `INSERT INTO email_verification_tokens
             (token, type, email, enterprise_id, kind, role_ids, wildcard_authorized, expires_at)
           VALUES ($1, $2::token_type, $3, $4, $5, $6, $7, now() + make_interval(hours => $8))
           RETURNING *`,
          [
            token,
            type,
            email,
            enterpriseId ?? null,
            kind,
            roleIds,
            wildcardAuthorized,
            INVITE_TTL_HOURS,
          ],
        );
        const created = rows[0] as TokenRow;
        await enqueueInviteEmail(client, req.userId as number, email, "en", created);
        await audit(client, {
          actorId: req.userId,
          entityType: "invite",
          entityId: created.id,
          action: "create",
          source: "admin",
          after: { email, kind, enterpriseId: enterpriseId ?? null, roleIds },
        });
        return created;
      });

      return reply.code(201).send({
        id: row.id,
        email: row.email,
        kind,
        enterpriseId: row.enterprise_id,
        roleIds: row.role_ids,
        expiresAt: row.expires_at.toISOString(),
        usedAt: null,
        token,
      });
    },
  );

  // ── list invites, including their terminal audit states (H9/H10) ─────────

  api.get(
    "/api/invites",
    {
      preHandler: manage,
      config: routeAccess({ kind: "capability", capability: CAPABILITIES.INVITES_MANAGE }),
      schema: {
        querystring: z.object({
          status: inviteListStatus.or(z.literal("all")).default("active"),
          ...optionalPageQuery,
        }),
        response: {
          200: inviteListResponse,
        },
        summary: "List account invitations",
        description:
          "Lists active, expired, used, or withdrawn email invitations, newest first. Used invitations include their redemption time and resulting account for traceability. Without `limit` the response is the plain array of every match; with `limit` (1-200) and `offset` it is `{ items, total }` for one page, `total` counting the whole status filter (H9, H10).",
      },
    },
    async (req) => {
      const { status } = req.query;
      const where = `t.type IN ('sponsor_invite', 'account_claim')
            AND (
              $1 = 'all'
              OR ($1 = 'active' AND t.used_at IS NULL AND t.expires_at > now())
              OR ($1 = 'expired' AND t.used_at IS NULL AND t.expires_at <= now())
              OR ($1 = 'used' AND t.used_at IS NOT NULL AND t.user_id IS NOT NULL)
              OR ($1 = 'withdrawn' AND t.used_at IS NOT NULL AND t.user_id IS NULL)
            )`;
      const params: unknown[] = [status];
      const { rows } = await pool.query(
        `SELECT t.*, NULLIF(BTRIM(CONCAT_WS(' ', used_by.name, used_by.surname)), '') AS used_by_name,
                used_by.email AS used_by_email
           FROM email_verification_tokens t
           LEFT JOIN users used_by ON used_by.id = t.user_id
          WHERE ${where}
         ORDER BY t.created_at DESC, t.id DESC ${pageClause(req.query, params)}`,
        params,
      );
      const items = rows.map(
        (row: TokenRow & { used_by_name: string | null; used_by_email: string | null }) => ({
          id: row.id,
          email: row.email,
          kind: (row.kind ?? "staff") as z.infer<typeof inviteKind>,
          enterpriseId: row.enterprise_id,
          roleIds: row.role_ids,
          expiresAt: row.expires_at.toISOString(),
          usedAt: row.used_at?.toISOString() ?? null,
          usedByName: row.used_by_name,
          usedByEmail: row.used_by_email,
          status: statusForInvite(row),
          createdAt: row.created_at.toISOString(),
          token: row.token,
        }),
      );
      if (req.query.limit === undefined) return items;
      const { rows: counted } = await pool.query(
        `SELECT count(*)::int AS total FROM email_verification_tokens t WHERE ${where}`,
        [status],
      );
      return { items, total: counted[0].total as number };
    },
  );

  // ── regenerate an expired/lost invite (H9) ───────────────────────────────

  api.post(
    "/api/invites/:id/regenerate",
    {
      preHandler: [manage, idempotencyGuard],
      config: routeAccess({ kind: "capability", capability: CAPABILITIES.INVITES_MANAGE }),
      schema: {
        summary: "Regenerate an invite",
        description:
          "Expires the current token and issues a new one for the same email and roles, then re-sends the email. Needs the same role authority as creating it; refuses accepted invites (H8, H9).",
        params: z.object({ id: z.coerce.number().int() }),
        response: { 201: inviteResponse },
      },
    },
    async (req, reply) => {
      const { id } = req.params;
      const result = await withTransaction(async (client) => {
        await lockRoleGraph(client);
        const old = await loadInviteForUpdate(client, id);
        if (!old) throw new NotFoundError("Invite not found", { id });
        if (old.used_at !== null && old.user_id !== null) {
          // user_id gets stamped on acceptance; used_at alone can also mean
          // "superseded by an earlier regeneration"
          throw new ConflictError("Invite already accepted — nothing to regenerate", { id });
        }
        const currentWildcard = await requireInviteRoleAuthority(
          client,
          req.userId as number,
          old.role_ids,
        );
        const wildcardAuthorized = old.wildcard_authorized || currentWildcard;

        // Old token stops working immediately (H9: "si el enlace caducó, la
        // organización puede generar otro" — one live link at a time).
        await client.query(
          `UPDATE email_verification_tokens SET used_at = now() WHERE id = $1 AND used_at IS NULL`,
          [id],
        );

        const token = randomBytes(32).toString("base64url");
        const { rows: newRows } = await client.query(
          `INSERT INTO email_verification_tokens
             (token, type, email, enterprise_id, kind, role_ids, wildcard_authorized, expires_at)
           VALUES ($1, $2::token_type, $3, $4, $5, $6, $7, now() + make_interval(hours => $8))
           RETURNING *`,
          [
            token,
            old.type,
            old.email,
            old.enterprise_id,
            old.kind,
            old.role_ids,
            wildcardAuthorized,
            INVITE_TTL_HOURS,
          ],
        );
        const created = newRows[0] as TokenRow;
        await enqueueInviteEmail(client, req.userId as number, old.email, "en", created);
        await audit(client, {
          actorId: req.userId,
          entityType: "invite",
          entityId: created.id,
          action: "regenerate",
          source: "admin",
          before: { previousTokenId: id },
          after: { email: old.email, kind: old.kind },
        });
        return { created, token };
      });

      return reply.code(201).send({
        id: result.created.id,
        email: result.created.email,
        kind: (result.created.kind ?? "staff") as z.infer<typeof inviteKind>,
        enterpriseId: result.created.enterprise_id,
        roleIds: result.created.role_ids,
        expiresAt: result.created.expires_at.toISOString(),
        usedAt: null,
        token: result.token,
      });
    },
  );

  // ── expire — immediately invalidate an invite ─────────────────────────

  api.post(
    "/api/invites/:id/expire",
    {
      preHandler: [manage, idempotencyGuard],
      config: routeAccess({ kind: "capability", capability: CAPABILITIES.INVITES_MANAGE }),
      schema: {
        summary: "Expire an invite",
        description:
          "Immediately invalidates an unused invite. A repeat withdrawal leaves the original timestamp and audit entry intact (H9/H53).",
        params: z.object({ id: z.coerce.number().int() }),
        response: { 200: z.object({ success: z.literal(true) }) },
      },
    },
    async (req, reply) => {
      const { id } = req.params;
      await withTransaction(async (client) => {
        const invite = await loadInviteForUpdate(client, id);
        if (!invite) throw new NotFoundError("Invite not found", { id });
        if (invite.user_id !== null) {
          throw new ConflictError("Invite already accepted — cannot expire", { id });
        }
        if (invite.used_at !== null) return;
        await client.query(`UPDATE email_verification_tokens SET used_at = now() WHERE id = $1`, [
          id,
        ]);
        await audit(client, {
          actorId: req.userId,
          entityType: "invite",
          entityId: id,
          action: "expire",
          source: "admin",
          before: { email: invite.email, kind: invite.kind },
        });
      });
      return reply.code(200).send({ success: true });
    },
  );

  // ── renew — extend the existing token's window ────────────────────────

  api.post(
    "/api/invites/:id/renew",
    {
      preHandler: [manage, idempotencyGuard],
      config: routeAccess({ kind: "capability", capability: CAPABILITIES.INVITES_MANAGE }),
      schema: {
        summary: "Renew an invite",
        description:
          "Extends the validity of an unused invite from now. Needs the same role authority as creating it (H8, H9).",
        params: z.object({ id: z.coerce.number().int() }),
        response: { 200: z.object({ expiresAt: z.string() }) },
      },
    },
    async (req, reply) => {
      const { id } = req.params;
      const result = await withTransaction(async (client) => {
        await lockRoleGraph(client);
        const invite = await loadInviteForUpdate(client, id);
        if (!invite) throw new NotFoundError("Invite not found", { id });
        if (invite.used_at !== null) {
          throw new ConflictError("Invite already used — cannot renew", { id });
        }
        if (invite.user_id !== null) {
          throw new ConflictError("Invite already accepted — cannot renew", { id });
        }
        const containsWildcard = await requireInviteRoleAuthority(
          client,
          req.userId as number,
          invite.role_ids,
        );
        const { rows: updated } = await client.query(
          `UPDATE email_verification_tokens
           SET expires_at = now() + make_interval(hours => $2),
               wildcard_authorized = wildcard_authorized OR $3
           WHERE id = $1
           RETURNING expires_at`,
          [id, INVITE_TTL_HOURS, containsWildcard],
        );
        await audit(client, {
          actorId: req.userId,
          entityType: "invite",
          entityId: id,
          action: "renew",
          source: "admin",
          before: { email: invite.email, expiresAt: invite.expires_at.toISOString() },
          after: { expiresAt: (updated[0] as { expires_at: Date }).expires_at.toISOString() },
        });
        return (updated[0] as { expires_at: Date }).expires_at;
      });
      return reply.code(200).send({ expiresAt: result.toISOString() });
    },
  );

  // ── resend — re-queue the invite email with the same token ───────────

  api.post(
    "/api/invites/:id/resend",
    {
      preHandler: [manage, idempotencyGuard],
      config: routeAccess({ kind: "capability", capability: CAPABILITIES.INVITES_MANAGE }),
      schema: {
        summary: "Resend an invite email",
        description:
          "Re-queues the invite email with the same token. Needs the same role authority as creating it; refuses used invites (H8, H9).",
        params: z.object({ id: z.coerce.number().int() }),
        response: { 200: z.object({ success: z.literal(true) }) },
      },
    },
    async (req, reply) => {
      const { id } = req.params;
      await withTransaction(async (client) => {
        await lockRoleGraph(client);
        const invite = await loadInviteForUpdate(client, id);
        if (!invite) throw new NotFoundError("Invite not found", { id });
        if (invite.used_at !== null) {
          throw new ConflictError("Invite already used — cannot resend", { id });
        }
        if (invite.user_id !== null) {
          throw new ConflictError("Invite already accepted — cannot resend", { id });
        }
        const containsWildcard = await requireInviteRoleAuthority(
          client,
          req.userId as number,
          invite.role_ids,
        );
        if (containsWildcard) {
          await client.query(
            `UPDATE email_verification_tokens SET wildcard_authorized = true WHERE id = $1`,
            [id],
          );
        }
        await enqueueInviteEmail(client, req.userId as number, invite.email, "en", invite);
        await audit(client, {
          actorId: req.userId,
          entityType: "invite",
          entityId: id,
          action: "resend",
          source: "admin",
          before: { email: invite.email },
        });
      });
      return reply.code(200).send({ success: true });
    },
  );

  // ── public: inspect an invite before accepting ───────────────────────────

  api.get(
    "/api/invites/lookup",
    {
      config: routeAccess({ kind: "token", policy: "invite-lookup" }),
      // #538: unauthenticated, token-guarded — rate limited per IP against
      // token-enumeration scanning.
      preHandler: rateLimitGuard("invite-lookup", { windowSeconds: 60, max: 30 }, keyByIp),
      schema: {
        summary: "Look up an invite",
        description:
          "Inspect an invite token before accepting it (H9/H10) — resolves an email-bound invite or a reusable account link. `representativeLimitReached` is true for a link a company representative created while the company is at the representative limit the organisation set (H43); redeeming it fails with `representative_limit_reached`. Public, unauthenticated; rate limited to 30/min per IP (#538).",
        querystring: z.object({ token: z.string().min(1) }),
        response: {
          200: z.object({
            email: z.string().nullable(),
            kind: inviteKind,
            enterpriseName: z.string().nullable(),
            reusable: z.boolean(),
            maxRedeems: z.number().nullable(),
            redeemedCount: z.number(),
            remainingRedeems: z.number().nullable(),
            expired: z.boolean(),
            representativeLimitReached: z.boolean(),
            requireShirtSize: z.boolean(),
            requireDietary: z.boolean(),
            roleNames: z.array(z.string()),
          }),
        },
      },
    },
    async (req) => {
      const { rows } = await pool.query(
        `SELECT * FROM email_verification_tokens
         WHERE token = $1 AND type IN ('sponsor_invite', 'account_claim')`,
        [req.query.token],
      );
      const row = rows[0] as TokenRow | undefined;
      if (row && row.used_at === null) {
        const kind = row.kind ?? "staff";
        return {
          email: row.email,
          kind,
          enterpriseName: await inviteEnterpriseName(row.enterprise_id),
          reusable: false,
          maxRedeems: null,
          redeemedCount: 0,
          remainingRedeems: null,
          expired: row.expires_at < new Date(),
          representativeLimitReached: false,
          roleNames: await roleNamesOf(row.role_ids),
          ...(await inviteRequirements(kind)),
        };
      }

      const enterpriseLink = await findEnterpriseInviteLink(pool, req.query.token);
      const userLink = enterpriseLink ? undefined : await findUserInviteLink(pool, req.query.token);
      const link = enterpriseLink ?? userLink;
      if (!link) throw new NotFoundError("Invite not found or already used");

      const kind = userLink?.kind ?? "sponsor";
      return {
        email: null,
        kind,
        enterpriseName: await inviteEnterpriseName(link.enterprise_id),
        reusable: true,
        maxRedeems: link.max_redeems,
        redeemedCount: link.redeemed_count,
        remainingRedeems: remainingLinkRedeems(link),
        expired: inviteLinkIsExpired(link),
        representativeLimitReached:
          userLink?.created_by_representative === true &&
          userLink.enterprise_id !== null &&
          atRepresentativeLimit(await representativeSeats(pool, userLink.enterprise_id)),
        roleNames: await roleNamesOf(userLink?.role_ids ?? []),
        ...(await inviteRequirements(kind)),
      };
    },
  );

  // ── public: accept (H9/H10 — the invitee fills their own data) ───────────

  api.post(
    "/api/invites/accept",
    {
      config: routeAccess({ kind: "token", policy: "invite-accept" }),
      // #538: unauthenticated, token-guarded account creation — rate limited
      // per IP against token brute-forcing.
      preHandler: rateLimitGuard("invite-accept", { windowSeconds: 3600, max: 20 }, keyByIp),
      schema: {
        summary: "Accept an invite",
        description:
          "Redeem an invite token and create the invitee's account (H9/H10). A link a company representative created fails with 409 `representative_limit_reached` while the company is at its representative limit (H43). An explicitly supplied dietary answer records confirmation. Public and rate limited to 20/hour per IP (#538).",
        body: z.object({
          token: z.string().min(1),
          email: z.string().email().optional(),
          name: z.string().min(1).max(200),
          surname: z.string().min(1).max(200),
          password: z.string().min(8).max(128),
          language: languageSchema.optional(),
          foodIntolerances: z.array(z.number().int()).optional(),
          foodIntoleranceNotes: z.string().max(2000).nullable().optional(),
          // Optional: only participants must supply a shirt size (enforced in the
          // handler once we know the invite kind). Staff/sponsors can skip it.
          shirtSize: z.string().min(1).max(10).nullish(),
        }),
        response: {
          201: z.object({
            userId: z.number(),
            email: z.string(),
            kind: inviteKind,
          }),
        },
      },
    },
    async (req, reply) => {
      const { token, name, surname, password } = req.body;

      // The whole acceptance, account creation included, runs in ONE
      // transaction holding a FOR UPDATE lock on the email token or
      // reusable-link row, so concurrent submits serialize: exactly one winner
      // consumes a one-use invite (or advances a bounded redemption count), and
      // the loser gets a 409 (plan/07 §2: one winner per transition).
      const result = await withTransaction(async (client) => {
        const { invite, enterpriseLink, userLink, kind } = await loadRedeemableInvite(
          client,
          token,
        );
        const email = invite ? invite.email : req.body.email?.trim().toLowerCase();
        if (!email) {
          throw new BadRequestError("Email is required for a reusable invite link", {
            field: "email",
          });
        }

        // Participants always require a shirt size (logistics — H12). Whether
        // an invited sponsor/staff account must supply one too is
        // event-configurable (H10). Dietary restrictions are collected
        // whenever the event asks for them but — like everywhere else in the
        // app (H12) — are never a hard block: an invitee may simply have none.
        const { requireShirtSize } = await inviteRequirements(kind);
        if (requireShirtSize && !req.body.shirtSize) {
          throw new BadRequestError("Shirt size is required", { field: "shirtSize" });
        }

        const userId = await createCredentialUser(client, { email, name, surname, password });
        await applyInviteProfile(client, userId, req.body, Boolean(invite));
        if (!invite) {
          await enqueueAuthEmail(client, userId, "auth.verify", {
            name,
            verifyUrl: await createVerificationReminderLink(email, VERIFY_LINK_SECONDS),
          });
        }
        await redeemInvite(
          client,
          { invite, enterpriseLink, userLink, kind },
          { userId, email, name: [name, surname].filter(Boolean).join(" "), req },
          false,
        );

        return { userId, email, kind };
      });

      return reply.code(201).send(result);
    },
  );

  // ── authenticated: accept onto an existing account ───────────────────────

  api.post(
    "/api/invites/link-account",
    {
      config: routeAccess({ kind: "authenticated" }),
      preHandler: requireAuth,
      schema: {
        summary: "Accept an invite with the signed-in account",
        description:
          "Redeem an invite token on the caller's existing account instead of creating a new one (H9/H10): sponsor enterprise link, pre-assigned roles and the entitlements they derive. An email-bound invite only links to the verified account holding that address; a reusable link links any signed-in account once. A shirt size is required when the invite kind demands one and the account has none. `enterpriseId` is the company a sponsor invite linked the account to (null for other kinds), so the client can open that company's page (H44). A representative-created link fails with 409 `representative_limit_reached` while the company is at its representative limit, unless the account already represents it (H43).",
        body: z.object({
          token: z.string().min(1),
          shirtSize: z.string().min(1).max(10).nullish(),
        }),
        response: {
          200: z.object({
            userId: z.number(),
            email: z.string(),
            kind: inviteKind,
            enterpriseId: z.number().nullable(),
          }),
        },
      },
    },
    async (req) => {
      const userId = req.userId as number;
      return withTransaction(async (client) => {
        const redeemable = await loadRedeemableInvite(client, req.body.token);
        const { invite, kind } = redeemable;

        const { rows: users } = await client.query<{
          email: string;
          name: string;
          surname: string | null;
          email_verified: boolean;
          shirt_size: string | null;
        }>(
          `SELECT email, name, surname, email_verified, shirt_size
             FROM users WHERE id = $1 FOR UPDATE`,
          [userId],
        );
        const user = users[0];
        if (!user) throw new NotFoundError("User not found");

        assertInviteAddressedToAccount(invite, user);
        await assertLinkNotRedeemedBy(client, redeemable, userId);
        await requireAndStoreShirtSize(client, kind, userId, user.shirt_size, req.body.shirtSize);

        await redeemInvite(
          client,
          redeemable,
          {
            userId,
            email: user.email,
            name: [user.name, user.surname].filter(Boolean).join(" "),
            req,
          },
          true,
        );
        const enterpriseId = kind === "sponsor" ? redeemableEnterpriseId(redeemable) : null;
        return { userId, email: user.email, kind, enterpriseId };
      });
    },
  );
}
