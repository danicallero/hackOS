import { CAPABILITIES } from "@hackos/shared/capabilities";
import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { pool } from "../../../db/pool.js";
import {
  getRequestAuthorizationContext,
  requireAnyCapability,
  userHasCapability,
} from "../../../lib/capabilities.js";
import { likeTokens, matchesAllTokens } from "../../../lib/like.js";
import { MAX_PAGE_SIZE } from "../../../lib/pagination.js";
import { routeAccessConfig as routeAccess } from "../../../lib/route-policy.js";
import { rolesOutsideInviteAuthority } from "../invite-role-authority.js";
import { inviteClaimUrl } from "./invite-link-response.js";
import { sponsorOnlyCaller } from "./user-invite-links.js";

const SOURCES = ["email", "user-link", "enterprise-link"] as const;
const STATUSES = ["active", "expired", "used", "withdrawn", "exhausted"] as const;
const SORTS = ["created", "recipient", "status", "expires"] as const;

const redemption = z.object({
  id: z.number(),
  userId: z.number().nullable(),
  email: z.string(),
  name: z.string().nullable(),
  redeemedAt: z.string(),
  redeemedIp: z.string().nullable(),
  redeemedUserAgent: z.string().nullable(),
});

const directoryItem = z.object({
  source: z.enum(SOURCES),
  id: z.number(),
  email: z.string().nullable(),
  url: z.string().nullable(),
  token: z.string().nullable(),
  kind: z.enum(["staff", "sponsor", "participant"]),
  enterpriseId: z.number().nullable(),
  enterpriseName: z.string().nullable(),
  applicationName: z.string().nullable(),
  roleIds: z.array(z.number()),
  maxRedeems: z.number().nullable(),
  redeemedCount: z.number(),
  status: z.enum(STATUSES),
  expiresAt: z.string().nullable(),
  usedAt: z.string().nullable(),
  usedByName: z.string().nullable(),
  usedByEmail: z.string().nullable(),
  createdAt: z.string(),
  createdByName: z.string().nullable(),
  redemptions: z.array(redemption),
});

type Status = (typeof STATUSES)[number];
type Source = (typeof SOURCES)[number];

const STATUS_RANK = `CASE status WHEN 'active' THEN 0 WHEN 'expired' THEN 1 WHEN 'exhausted' THEN 2
  WHEN 'used' THEN 3 ELSE 4 END`;

// The sort expression is interpolated into SQL, so it must come from this whitelist.
const SORT_EXPRESSIONS: Record<(typeof SORTS)[number], string> = {
  created: "created_at",
  recipient: "lower(email)",
  status: STATUS_RANK,
  expires: "expires_at",
};

const LINK_STATUS = `CASE
  WHEN l.revoked_at IS NOT NULL THEN 'withdrawn'
  WHEN l.max_redeems IS NOT NULL AND l.redeemed_count >= l.max_redeems THEN 'exhausted'
  WHEN l.expires_at IS NOT NULL AND l.expires_at <= now() THEN 'expired'
  ELSE 'active' END`;

/**
 * $1 includes email invitations, $2 limits user links to sponsor links, $3 is the claim URL
 * prefix used in search, $5 the roles the caller could not have put on an invitation. A token
 * hidden for them must not be searchable either.
 */
const EMAIL_TOKEN = "CASE WHEN t.role_ids && $5::int[] THEN NULL ELSE t.token END";
const USER_LINK_TOKEN = `CASE WHEN l.role_ids && $5::int[]
  OR ($2::boolean AND cardinality(l.role_ids) > 0) THEN NULL ELSE l.token END`;

const UNIFIED = `
  SELECT 'email'::text AS source, t.id, t.email, NULL::text AS url, ${EMAIL_TOKEN} AS token,
         COALESCE(t.kind::text, 'staff') AS kind, t.enterprise_id, e.name AS enterprise_name,
         NULL::text AS application_name, t.role_ids, NULL::int AS max_redeems, 0 AS redeemed_count,
         CASE WHEN t.used_at IS NOT NULL THEN (CASE WHEN t.user_id IS NULL THEN 'withdrawn' ELSE 'used' END)
              WHEN t.expires_at <= now() THEN 'expired' ELSE 'active' END AS status,
         t.expires_at, t.used_at,
         NULLIF(BTRIM(CONCAT_WS(' ', ub.name, ub.surname)), '') AS used_by_name,
         ub.email AS used_by_email, t.created_at, NULL::text AS created_by_name,
         CONCAT_WS(' ', t.email, e.name) AS search_text
    FROM email_verification_tokens t
    LEFT JOIN enterprises e ON e.id = t.enterprise_id
    LEFT JOIN users ub ON ub.id = t.user_id
   WHERE $1::boolean AND t.type IN ('sponsor_invite', 'account_claim')
  UNION ALL
  SELECT 'user-link', l.id, NULL, $3::text || ${USER_LINK_TOKEN}, ${USER_LINK_TOKEN}, l.kind::text, l.enterprise_id, e.name,
         a.name, l.role_ids, l.max_redeems, l.redeemed_count, ${LINK_STATUS}, l.expires_at, NULL,
         NULL, NULL, l.created_at, NULLIF(BTRIM(CONCAT_WS(' ', c.name, c.surname)), ''),
         CONCAT_WS(' ', $3::text || ${USER_LINK_TOKEN}, e.name)
    FROM user_invite_links l
    LEFT JOIN enterprises e ON e.id = l.enterprise_id
    LEFT JOIN applications a ON a.id = l.application_id
    LEFT JOIN users c ON c.id = l.created_by
   WHERE NOT $2::boolean OR l.kind = 'sponsor'
  UNION ALL
  SELECT 'enterprise-link', l.id, NULL, $3::text || l.token, l.token, 'sponsor', l.enterprise_id, e.name,
         NULL, '{}'::int[], l.max_redeems, l.redeemed_count, ${LINK_STATUS}, l.expires_at, NULL, NULL, NULL,
         l.created_at, NULLIF(BTRIM(CONCAT_WS(' ', c.name, c.surname)), ''),
         CONCAT_WS(' ', $3::text || l.token, e.name)
    FROM enterprise_invite_links l
    JOIN enterprises e ON e.id = l.enterprise_id
    LEFT JOIN users c ON c.id = l.created_by`;

type DirectoryRow = {
  source: Source;
  id: number;
  email: string | null;
  url: string | null;
  token: string | null;
  kind: "staff" | "sponsor" | "participant";
  enterprise_id: number | null;
  enterprise_name: string | null;
  application_name: string | null;
  role_ids: number[];
  max_redeems: number | null;
  redeemed_count: number;
  status: Status;
  expires_at: Date | null;
  used_at: Date | null;
  used_by_name: string | null;
  used_by_email: string | null;
  created_at: Date;
  created_by_name: string | null;
};

type RedemptionRow = {
  link_id: number;
  id: number;
  user_id: number | null;
  email: string;
  name: string | null;
  redeemed_at: Date;
  redeemed_ip: string | null;
  redeemed_user_agent: string | null;
};

async function redemptionsFor(
  table: "user_invite_link_redemptions" | "enterprise_invite_link_redemptions",
  linkIds: number[],
): Promise<Map<number, z.infer<typeof redemption>[]>> {
  const byLink = new Map<number, z.infer<typeof redemption>[]>();
  if (linkIds.length === 0) return byLink;
  const { rows } = await pool.query<RedemptionRow>(
    `SELECT link_id, id, user_id, email, name, redeemed_at, host(redeemed_ip) AS redeemed_ip,
            redeemed_user_agent
       FROM ${table}
      WHERE link_id = ANY($1::int[])
      ORDER BY redeemed_at DESC, id DESC`,
    [linkIds],
  );
  for (const row of rows) {
    const list = byLink.get(row.link_id) ?? [];
    list.push({
      id: row.id,
      userId: row.user_id,
      email: row.email,
      name: row.name,
      redeemedAt: row.redeemed_at.toISOString(),
      redeemedIp: row.redeemed_ip,
      redeemedUserAgent: row.redeemed_user_agent,
    });
    byLink.set(row.link_id, list);
  }
  return byLink;
}

/** H9, H10, H43 */
export function registerInviteDirectoryRoute(app: FastifyInstance): void {
  const api = app.withTypeProvider<ZodTypeProvider>();
  const manage = requireAnyCapability(CAPABILITIES.INVITES_MANAGE, CAPABILITIES.SPONSORS_MANAGE);

  api.get(
    "/api/invites/directory",
    {
      preHandler: manage,
      config: routeAccess({
        kind: "capability",
        anyOf: [CAPABILITIES.INVITES_MANAGE, CAPABILITIES.SPONSORS_MANAGE],
      }),
      schema: {
        querystring: z.object({
          status: z.enum(STATUSES).or(z.literal("all")).default("all"),
          q: z.string().trim().max(200).optional(),
          sort: z.enum(SORTS).default("created"),
          dir: z.enum(["asc", "desc"]).default("desc"),
          limit: z.coerce.number().int().min(1).max(MAX_PAGE_SIZE).default(50),
          offset: z.coerce.number().int().min(0).default(0),
        }),
        response: {
          200: z.object({
            items: z.array(directoryItem),
            total: z.number(),
            counts: z.object({
              all: z.number(),
              active: z.number(),
              expired: z.number(),
              used: z.number(),
              withdrawn: z.number(),
              exhausted: z.number(),
            }),
          }),
        },
        summary: "List invitations and invite links",
        description:
          "One page of email invitations, reusable user links and enterprise links, newest first by default. `status` filters, `q` searches the email, claim link and enterprise name (accent-insensitive, every word must match), and `sort` (created, recipient, status, expires) with `dir` orders the page; ties break on source and id so pages never overlap. `total` counts the status filter and `counts` the per-status sizes of the same search, so tab counts cover the whole list. Email invitations are included only for callers with invites:manage; sponsor managers without it see sponsor user links and enterprise links. `token` and `url` are null, and not searchable, on an invitation whose roles the caller could not have assigned (H8, H9, H10, H43).",
      },
    },
    async (req) => {
      const { status, q, sort, dir, limit, offset } = req.query;
      const includeEmail = await userHasCapability(
        getRequestAuthorizationContext(req),
        CAPABILITIES.INVITES_MANAGE,
      );
      const base: unknown[] = [
        includeEmail,
        await sponsorOnlyCaller(req),
        inviteClaimUrl(""),
        likeTokens(q ?? ""),
        await rolesOutsideInviteAuthority(pool, req.userId as number),
      ];
      const searched = `WITH u AS (${UNIFIED}) SELECT * FROM u WHERE ${matchesAllTokens("search_text", "$4")}`;

      const { rows: countRows } = await pool.query<{ status: Status; n: number }>(
        `SELECT status, count(*)::int AS n FROM (${searched}) s GROUP BY status`,
        base,
      );
      const counts = { all: 0, active: 0, expired: 0, used: 0, withdrawn: 0, exhausted: 0 };
      for (const row of countRows) {
        counts[row.status] = row.n;
        counts.all += row.n;
      }

      const { rows } = await pool.query<DirectoryRow>(
        `SELECT * FROM (${searched}) s
          WHERE $6 = 'all' OR status = $6
          ORDER BY ${SORT_EXPRESSIONS[sort]} ${dir === "asc" ? "ASC" : "DESC"} NULLS LAST,
                   created_at DESC, source, id DESC
          LIMIT $7 OFFSET $8`,
        [...base, status, limit, offset],
      );

      const idsOf = (source: Source) => rows.filter((r) => r.source === source).map((r) => r.id);
      const [userRedemptions, enterpriseRedemptions] = await Promise.all([
        redemptionsFor("user_invite_link_redemptions", idsOf("user-link")),
        redemptionsFor("enterprise_invite_link_redemptions", idsOf("enterprise-link")),
      ]);

      return {
        items: rows.map((row) => ({
          source: row.source,
          id: row.id,
          email: row.email,
          url: row.url,
          token: row.token,
          kind: row.kind,
          enterpriseId: row.enterprise_id,
          enterpriseName: row.enterprise_name,
          applicationName: row.application_name,
          roleIds: row.role_ids,
          maxRedeems: row.max_redeems,
          redeemedCount: row.redeemed_count,
          status: row.status,
          expiresAt: row.expires_at?.toISOString() ?? null,
          usedAt: row.used_at?.toISOString() ?? null,
          usedByName: row.used_by_name,
          usedByEmail: row.used_by_email,
          createdAt: row.created_at.toISOString(),
          createdByName: row.created_by_name,
          redemptions:
            row.source === "user-link"
              ? (userRedemptions.get(row.id) ?? [])
              : row.source === "enterprise-link"
                ? (enterpriseRedemptions.get(row.id) ?? [])
                : [],
        })),
        total: status === "all" ? counts.all : counts[status],
        counts,
      };
    },
  );
}
