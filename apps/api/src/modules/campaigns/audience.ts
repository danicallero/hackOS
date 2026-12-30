import {
  CAMPAIGN_AUDIENCE_COUNT_STEP,
  CAMPAIGN_AUDIENCE_LEFT_OUT_REASONS,
  type CampaignAudience,
  type CampaignAudienceCount,
  type CampaignAudienceGroup,
  type CampaignAudienceLeftOutReason,
  type CampaignAudienceOptions,
  type CampaignAudienceRange,
  type CampaignEmailPurpose,
  campaignEmailPurpose,
} from "@hackos/shared/campaign-audience";
import type { CampaignRecipientPage } from "@hackos/shared/campaigns";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import type { Language } from "@hackos/shared/locale";
import type { PoolClient } from "pg";
import { pool, type Queryable } from "../../db/pool.js";
import { type AuthorizationContext, userHasCapability } from "../../lib/capabilities.js";
import { liveUserSql } from "../../lib/sql-predicates.js";
import { BadRequestError, ForbiddenError, NotFoundError } from "../../runtime/errors.js";
import { maskStatus } from "../applications/application-reads.js";
import { RESPONSE_STATUSES } from "../applications/response-list-query.js";
import { listAudienceRoles } from "../logistics/schedule.js";
import {
  promotionalAddressFailedSql,
  promotionalConsentSql,
} from "../notifications/promotional-consent.js";
import {
  assertCanUseEditions,
  canUsePastEditions,
  editionsRead,
  readEditions,
  readPastEditions,
} from "./audience-editions.js";
import { hasPlaceSql } from "./place-link.js";
import { getCampaign } from "./service.js";

export interface CampaignAudienceRecipient {
  userId: number;
  /** Lower case and trimmed: one entry per address. */
  email: string;
  language: Language;
}

/** The edition of a campaign and whether it belongs to a review account (H54). */
export interface AudienceScope {
  eventKey: string;
  synthetic: boolean;
}

type GroupType = CampaignAudienceGroup["type"];

/** The smallest thing a person can choose: one kind of one edition, one role, or one state of one form. */
interface SingleGroup {
  type: GroupType;
  id?: number;
  kind?: string;
  /** Absent is the campaign's. */
  edition?: string;
  statuses?: string[];
  people?: number[];
}

/** `g` is the chosen group and `$2` the campaign's edition. */
const MEMBERS_SQL: Record<GroupType, string> = {
  access: `JOIN roles r ON r.event_access AND r.deleted_at IS NULL
      JOIN user_roles k ON k.role_id = r.id AND (k.event_key IS NULL OR k.event_key = $2)`,
  place: `JOIN applications a ON a.event_key = $2
      JOIN application_responses k ON k.application_id = a.id AND ${hasPlaceSql("k")}`,
  attendance: `JOIN event_attendance_kinds k ON k.kind = g.kind
      AND k.event_key = COALESCE(g.edition, $2)`,
  application: `JOIN applications a ON a.id = g.id AND a.event_key = $2
      JOIN application_responses k ON k.application_id = a.id AND k.status::text = ANY(g.statuses)`,
  applied: `JOIN applications a ON a.event_key = $2
      JOIN application_responses k ON k.application_id = a.id AND k.status <> 'draft'`,
  role: `JOIN user_roles k ON k.role_id = g.id AND (k.event_key IS NULL OR k.event_key = $2)`,
  sponsor_company: `JOIN enterprises e ON e.event_key = $2
      JOIN sponsors k ON k.enterprise_id = e.id AND k.user_id IS NOT NULL`,
  checked_in: `JOIN check_in_logs k ON k.event_key = COALESCE(g.edition, $2) AND k.user_id IS NOT NULL`,
  // The edition does not matter here, but Postgres refuses a parameter that no query names.
  people: "JOIN LATERAL unnest(g.people) AS k(user_id) ON $2::text IS NOT NULL",
};

const ADDRESS_SQL = "lower(btrim(u.email))";

/**
 * Why `u` gets no campaign email, or null. The count, the recipients and the last check before each
 * message leaves read this same expression. Consent comes last, so it is only told of people who
 * could have received it, and before duplicates, so whoever said yes gets the message.
 */
const leftOutSql = (synthetic: "$2" | "$3", purpose: CampaignEmailPurpose) => `CASE
    WHEN u.is_test_account <> ${synthetic} THEN 'review_account'
    WHEN NOT (${liveUserSql()}) THEN 'account_closed'
    WHEN NOT u.email_verified THEN 'no_verified_address'
    WHEN ${promotionalAddressFailedSql()} THEN 'address_bounced'
    ${purpose === "event" ? "" : `WHEN NOT ${promotionalConsentSql()} THEN 'no_consent'`}
  END`;

function singleGroups(group: CampaignAudienceGroup): SingleGroup[] {
  switch (group.type) {
    case "attendance":
      return (group.editions ?? [undefined]).flatMap((edition) =>
        group.kinds.map((kind) => ({ type: group.type, kind, edition })),
      );
    case "checked_in":
      return (group.editions ?? [undefined]).map((edition) => ({ type: group.type, edition }));
    case "role":
      return group.roleIds.map((id) => ({ type: group.type, id }));
    case "application":
      return group.applicationIds.flatMap((id) =>
        group.statuses.map((status) => ({
          type: group.type,
          id,
          statuses: RESPONSE_STATUSES.filter((stored) => maskStatus(stored) === status),
        })),
      );
    case "people":
      return [{ type: group.type, people: group.userIds }];
    default:
      return [{ type: group.type }];
  }
}

/** `counted` limits the groups that take part; the recipients always use all of them. */
function audienceQuery(scope: AudienceScope, audience: CampaignAudience, counted: "all" | "large") {
  const groups = [
    ...audience.include.flatMap(singleGroups).map((group) => ({ ...group, excluded: false })),
    ...audience.exclude.flatMap(singleGroups).map((group) => ({ ...group, excluded: true })),
  ].map((group, n) => ({ ...group, n }));
  const members = [...new Set(groups.map((group) => group.type))].map(
    (type) => `SELECT g.n, g.excluded, k.user_id FROM groups g ${MEMBERS_SQL[type]}
      WHERE g.type = '${type}'`,
  );
  const sql = `WITH groups AS (
    SELECT * FROM jsonb_to_recordset($1::jsonb)
      AS g(n int, excluded boolean, type text, id int, kind text, edition text, statuses text[], people int[])
  ), members AS MATERIALIZED (${members.join(" UNION ALL ")}
  ), large_groups AS (
    -- H54: never a list chosen by hand. Four people who agreed and a fifth would tell if they did.
    SELECT m.n FROM members m JOIN users u ON u.id = m.user_id AND u.is_test_account = $3
      JOIN groups g ON g.n = m.n AND g.type <> 'people'
     GROUP BY m.n HAVING count(DISTINCT m.user_id) >= ${CAMPAIGN_AUDIENCE_COUNT_STEP}
  ), chosen AS (
    SELECT * FROM members ${counted === "large" ? "WHERE n IN (SELECT n FROM large_groups)" : ""}
  ), people AS (
    SELECT u.id, u.language, ${ADDRESS_SQL} AS email, ${leftOutSql("$3", campaignEmailPurpose(audience))} AS reason
      FROM users u
     WHERE u.id IN (SELECT user_id FROM chosen WHERE NOT excluded)
       -- H54: a review account's campaign never tells how many real people there are.
       AND (NOT $3 OR u.is_test_account)
       AND ($4::text[] IS NULL OR u.language = ANY($4))
       AND ${ADDRESS_SQL} NOT IN (
         SELECT ${ADDRESS_SQL} FROM users u JOIN chosen c ON c.user_id = u.id WHERE c.excluded)
  ), resolved AS (
    SELECT id, language, email,
           CASE WHEN reason IS NULL
                 AND row_number() OVER (PARTITION BY email, reason IS NULL ORDER BY id) > 1
                THEN 'duplicate_address' ELSE reason END AS reason
      FROM people
  )`;
  return {
    sql,
    params: [
      JSON.stringify(groups),
      scope.eventKey,
      scope.synthetic,
      audience.languages ?? null,
    ] as unknown[],
  };
}

/** The edition and the review-account side come from the campaign, not from the caller. */
export async function readScope(db: Queryable, campaignId: number): Promise<AudienceScope> {
  const { rows } = await db.query<AudienceScope>(
    `SELECT c.event_key AS "eventKey", COALESCE(author.is_test_account, false) AS synthetic
       FROM campaigns c LEFT JOIN users author ON author.id = c.created_by
      WHERE c.id = $1`,
    [campaignId],
  );
  if (!rows[0]) {
    throw new NotFoundError("Campaign not found", { code: ERROR_REASONS.CAMPAIGN_NOT_FOUND });
  }
  return rows[0];
}

async function readOptions(
  db: Queryable,
  eventKey: string,
): Promise<Pick<CampaignAudienceOptions, "applications" | "roles" | "pastEditions">> {
  const { rows: applications } = await db.query<{ id: number; name: string }>(
    "SELECT id, name FROM applications WHERE event_key = $1 ORDER BY name, id",
    [eventKey],
  );
  return {
    applications,
    roles: await listAudienceRoles(db),
    pastEditions: await readPastEditions(db, eventKey),
  };
}

function missing<T>(ids: T[], available: T[]): T[] {
  const known = new Set(available);
  return [...new Set(ids)].filter((id) => !known.has(id));
}

/** The forms, roles and editions of an audience that cannot be used, or null. */
async function unavailableGroups(
  db: Queryable,
  scope: AudienceScope,
  audience: CampaignAudience,
): Promise<{ applicationIds: number[]; roleIds: number[]; editions: string[] } | null> {
  const groups = [...audience.include, ...audience.exclude];
  const options = await readOptions(db, scope.eventKey);
  const applicationIds = missing(
    groups.flatMap((group) => (group.type === "application" ? group.applicationIds : [])),
    options.applications.map(({ id }) => id),
  );
  const roleIds = missing(
    groups.flatMap((group) => (group.type === "role" ? group.roleIds : [])),
    options.roles.map(({ id }) => id),
  );
  const editions = missing(editionsRead(groups, scope.eventKey), [
    scope.eventKey,
    ...options.pastEditions.map(({ eventKey }) => eventKey),
  ]);
  const isAvailable = applicationIds.length + roleIds.length + editions.length === 0;
  return isAvailable ? null : { applicationIds, roleIds, editions };
}

/** An unknown group is refused, never skipped: skipping an excluded one would email those people. */
export async function assertGroupsAvailable(
  db: Queryable,
  scope: AudienceScope,
  audience: CampaignAudience,
): Promise<void> {
  const unavailable = await unavailableGroups(db, scope, audience);
  if (!unavailable) return;
  throw new BadRequestError("The audience uses a form, role or edition that is not available", {
    code: ERROR_REASONS.CAMPAIGN_AUDIENCE_GROUP_UNAVAILABLE,
    ...unavailable,
  });
}

/** A form or a role can be deleted, or an edition moved, after the audience was chosen. */
export async function audienceProblem(
  db: Queryable,
  campaignId: number,
  audience: CampaignAudience | null,
): Promise<"audience_missing" | "audience_unavailable" | null> {
  if (!audience) return "audience_missing";
  const scope = await readScope(db, campaignId);
  return (await unavailableGroups(db, scope, audience)) && "audience_unavailable";
}

const NEEDS_APPLICATIONS: readonly GroupType[] = ["application", "applied", "place"];

const canUseApplications = (auth: AuthorizationContext) =>
  userHasCapability(auth, CAPABILITIES.APPLICATIONS_REVIEW);

/**
 * H54: two counts of overlapping groups can differ in one person, so choosing by application state
 * tells a decision to whoever compares them, however the numbers are rounded. Having applied is told
 * the same way.
 */
export async function assertCanUseAudience(
  auth: AuthorizationContext,
  scope: AudienceScope,
  audience: CampaignAudience,
): Promise<void> {
  await assertCanUseEditions(auth, scope, audience);
  const groups = [...audience.include, ...audience.exclude];
  if (!groups.some(({ type }) => NEEDS_APPLICATIONS.includes(type))) return;
  if (await canUseApplications(auth)) return;
  throw new ForbiddenError("Choosing people by their application needs applications:review", {
    code: ERROR_REASONS.CAMPAIGN_AUDIENCE_APPLICATION_FORBIDDEN,
  });
}

function range(count: number): CampaignAudienceRange {
  const from = count - (count % CAMPAIGN_AUDIENCE_COUNT_STEP);
  return { from, to: from + CAMPAIGN_AUDIENCE_COUNT_STEP - 1 };
}

const COUNTS_SQL = [
  "count(*) FILTER (WHERE reason IS NULL)::int AS recipients",
  ...CAMPAIGN_AUDIENCE_LEFT_OUT_REASONS.map(
    (reason) => `count(*) FILTER (WHERE reason = '${reason}')::int AS ${reason}`,
  ),
].join(", ");

export interface ExactAudience {
  recipients: number;
  leftOut: Record<CampaignAudienceLeftOutReason, number>;
}

/**
 * Exact numbers can tell what one person chose, so only whoever may send gets them; everybody else
 * has `countCampaignAudience`.
 */
export async function countExactAudience(
  db: Queryable,
  campaignId: number,
  audience: CampaignAudience,
): Promise<ExactAudience> {
  const scope = await readScope(db, campaignId);
  await assertGroupsAvailable(db, scope, audience);
  const { sql, params } = audienceQuery(scope, audience, "all");
  const { rows } = await db.query<Record<CampaignAudienceLeftOutReason | "recipients", number>>(
    `${sql} SELECT ${COUNTS_SQL} FROM resolved`,
    params,
  );
  const { recipients, ...leftOut } = rows[0]!;
  return { recipients, leftOut };
}

/** Their names, never their address: that is enough to notice who should not be there. */
export async function listAudienceRecipients(
  db: Queryable,
  campaignId: number,
  audience: CampaignAudience,
  { limit, offset }: { limit: number; offset: number },
): Promise<CampaignRecipientPage["items"]> {
  const { sql, params } = audienceQuery(await readScope(db, campaignId), audience, "all");
  const { rows } = await db.query<CampaignRecipientPage["items"][number]>(
    `${sql} SELECT u.name, u.surname, u.language FROM resolved r JOIN users u ON u.id = r.id
      WHERE r.reason IS NULL ORDER BY r.id LIMIT $5 OFFSET $6`,
    [...params, limit, offset],
  );
  return rows;
}

/** Asked again right before a message leaves: it was true when the send started, maybe not now. */
export async function leftOutNow(
  db: Queryable,
  userIds: number[],
  synthetic: boolean,
  purpose: CampaignEmailPurpose,
): Promise<Map<number, Exclude<CampaignAudienceLeftOutReason, "duplicate_address">>> {
  const { rows } = await db.query(
    `SELECT id, reason FROM (SELECT u.id, ${leftOutSql("$2", purpose)} AS reason FROM users u
      WHERE u.id = ANY($1::int[])) people WHERE reason IS NOT NULL`,
    [userIds, synthetic],
  );
  return new Map(rows.map(({ id, reason }) => [id, reason]));
}

export async function campaignAudienceOptions(
  auth: AuthorizationContext,
  actorId: number,
  campaignId: number,
): Promise<CampaignAudienceOptions> {
  await getCampaign(actorId, campaignId);
  const { eventKey } = await readScope(pool, campaignId);
  const [edition] = await readEditions(pool, [eventKey]);
  return {
    ...(await readOptions(pool, eventKey)),
    edition: edition!,
    canUsePastEditions: await canUsePastEditions(auth),
    canUseApplications: await canUseApplications(auth),
  };
}

/** Steps of five and ignoring small groups keep a single count from pointing at one person. */
export async function countCampaignAudience(
  auth: AuthorizationContext,
  actorId: number,
  campaignId: number,
  audience: CampaignAudience,
): Promise<CampaignAudienceCount> {
  await getCampaign(actorId, campaignId);
  const scope = await readScope(pool, campaignId);
  await assertCanUseAudience(auth, scope, audience);
  await assertGroupsAvailable(pool, scope, audience);
  const { sql, params } = audienceQuery(scope, audience, "large");
  const { rows } = await pool.query<
    Record<CampaignAudienceLeftOutReason | "recipients" | "small_groups", number>
  >(
    `${sql} SELECT ${COUNTS_SQL},
       ((SELECT count(*) FROM groups WHERE type <> 'people')
         - (SELECT count(*) FROM large_groups))::int AS small_groups
      FROM resolved`,
    params,
  );
  const counts = rows[0]!;
  return {
    recipients: range(counts.recipients),
    leftOut: {
      review_account: range(counts.review_account),
      account_closed: range(counts.account_closed),
      no_verified_address: range(counts.no_verified_address),
      address_bounced: range(counts.address_bounced),
      no_consent: range(counts.no_consent),
      duplicate_address: range(counts.duplicate_address),
    },
    smallGroups: counts.small_groups,
    promotionalConsentApplied: campaignEmailPurpose(audience) === "promotional",
  };
}

/**
 * Who gets the email, by account id, in batches. The cursor reads one snapshot, so a change made
 * while the caller writes a batch neither repeats nor skips anyone. It needs the caller's
 * transaction and ends with it; one audience at a time per transaction.
 */
export async function* campaignAudienceRecipients(
  client: PoolClient,
  campaignId: number,
  audience: CampaignAudience,
  batchSize = 500,
): AsyncGenerator<CampaignAudienceRecipient[]> {
  const scope = await readScope(client, campaignId);
  await assertGroupsAvailable(client, scope, audience);
  const { sql, params } = audienceQuery(scope, audience, "all");
  await client.query(
    `DECLARE campaign_audience NO SCROLL CURSOR FOR ${sql}
     SELECT id AS "userId", email, language FROM resolved WHERE reason IS NULL ORDER BY id`,
    params,
  );
  for (;;) {
    const { rows } = await client.query<CampaignAudienceRecipient>(
      `FETCH ${batchSize} FROM campaign_audience`,
    );
    if (rows.length === 0) break;
    yield rows;
  }
  await client.query("CLOSE campaign_audience");
}
