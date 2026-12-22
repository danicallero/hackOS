import { CAPABILITIES } from "@hackos/shared/capabilities";
import { EVENTS, SSE_TOPICS } from "@hackos/shared/events";
import { TRIGGER_EVENTS } from "@hackos/shared/role-grant-triggers";
import { pool, type Queryable, withTransaction } from "../../db/pool.js";
import { audit, auditMany } from "../../lib/audit.js";
import { type AuthorizationContext, userHasCapability } from "../../lib/capabilities.js";
import { isUniqueViolation } from "../../lib/db-errors.js";
import { ConflictError, ForbiddenError, NotFoundError } from "../../lib/errors.js";
import {
  assertFixtureEnterpriseScope,
  assertFixtureEnterpriseScopes,
} from "../../lib/fixture-queue-scope.js";
import { assertFixtureSubjectScope, isSyntheticOperator } from "../../lib/fixture-subject-scope.js";
import { likeTokens, matchesAllTokens } from "../../lib/like.js";
import type { LocalizedContentSource } from "../../lib/localized-content.js";
import { type OptionalPage, pageClause } from "../../lib/pagination.js";
import { photoUrl } from "../../lib/profile-files.js";
import { broadcast } from "../../lib/sse.js";
import { lockRoleGraph } from "../identity/role-authority.js";
import { applyRoleGrantRule } from "../identity/role-grants.js";
import { broadcastForActiveUser } from "../logistics/active-broadcast.js";
import { type CallerScheduleAudience, listScheduleForAudiences } from "../logistics/schedule.js";
import { reconcileTicketAccess } from "../logistics/tickets.js";
import { enqueueWalletSync } from "../logistics/wallet-sync.js";
import type {
  CreateEnterpriseBody,
  EnterpriseKind,
  FaqItem,
  UpdateEnterpriseBody,
} from "./schemas.js";

const COLUMNS = `id, name, website, logo_url,
  COALESCE(logo_negative_url, logo_url) AS logo_negative_url, description, description_i18n, priority, kind, position,
  visibility, available_from, director_id, stand_scannable, representative_limit, created_at`;

const COLUMN_FOR: Record<string, string> = {
  name: "name",
  website: "website",
  logoUrl: "logo_url",
  logoNegativeUrl: "logo_negative_url",
  description: "description",
  descriptionI18n: "description_i18n",
  priority: "priority",
  kind: "kind",
  visibility: "visibility",
  availableFrom: "available_from",
  representativeLimit: "representative_limit",
};

// Enterprises have no fixture marker of their own; it is inherited from sponsor users or authored
// challenges. List and public queries share this boundary so a global operator cannot discover a
// fixture.
export const ENTERPRISE_HAS_SYNTHETIC = `(
  EXISTS (
    SELECT 1 FROM sponsors marker_sponsor
    JOIN users marker_user ON marker_user.id = marker_sponsor.user_id
    WHERE marker_sponsor.enterprise_id = e.id AND marker_user.is_test_account = true
  )
  OR EXISTS (
    SELECT 1 FROM sponsors marker_author
    JOIN challenges marker_challenge ON marker_challenge.author = marker_author.id
    WHERE marker_author.enterprise_id = e.id AND marker_challenge.is_test_account = true
  )
)`;

export const ENTERPRISE_HAS_REAL = `(
  EXISTS (
    SELECT 1 FROM sponsors marker_sponsor
    JOIN users marker_user ON marker_user.id = marker_sponsor.user_id
    WHERE marker_sponsor.enterprise_id = e.id AND marker_user.is_test_account = false
  )
  OR EXISTS (
    SELECT 1 FROM sponsors marker_author
    JOIN challenges marker_challenge ON marker_challenge.author = marker_author.id
    WHERE marker_author.enterprise_id = e.id AND marker_challenge.is_test_account = false
  )
)`;

async function assertEnterpriseScope(
  db: Queryable,
  actorId: number | null,
  enterpriseId: number,
): Promise<void> {
  if (actorId != null) await assertFixtureEnterpriseScope(db, actorId, enterpriseId);
}

async function assertEnterpriseScopes(
  db: Queryable,
  actorId: number | null,
  enterpriseIds: readonly number[],
): Promise<void> {
  if (actorId != null) await assertFixtureEnterpriseScopes(db, actorId, enterpriseIds);
}

async function publishTicketAccess(
  userId: number,
  access: { eventAccess: boolean; voidedPassIds: number[] },
): Promise<void> {
  await broadcastForActiveUser(
    userId,
    `${SSE_TOPICS.USER_PREFIX}${userId}`,
    EVENTS.LOGISTICS_WALLET_PASS_UPDATED,
    { purpose: "ticket", status: access.eventAccess ? "updated" : "voided" },
  );
  await enqueueWalletSync(access.voidedPassIds);
}

const DESCRIPTION_ORDER = ["en", "es", "gl"] as const;

/** H44 */
export function descriptionTranslations(i18n: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (i18n && typeof i18n === "object" && !Array.isArray(i18n)) {
    for (const [lang, value] of Object.entries(i18n as Record<string, unknown>)) {
      if (typeof value === "string" && value.trim()) out[lang] = value;
    }
  }
  return out;
}

/** H44: `description` mirrors the first translation for clients that read only it. */
function withDescriptionMirror<
  T extends { description?: string | null; descriptionI18n?: unknown },
>(input: T): Omit<T, "descriptionI18n"> & { descriptionI18n?: string | null } {
  const { descriptionI18n, ...rest } = input;
  if (descriptionI18n === undefined) return rest;
  if (descriptionI18n === null) return { ...rest, descriptionI18n: null };
  const trimmed = Object.fromEntries(
    DESCRIPTION_ORDER.map((lang) => [
      lang,
      String((descriptionI18n as Record<string, unknown>)[lang] ?? "").trim(),
    ]),
  );
  const first = DESCRIPTION_ORDER.map((lang) => trimmed[lang]).find(Boolean) ?? null;
  return {
    ...rest,
    description: first,
    descriptionI18n: first ? JSON.stringify(trimmed) : null,
  };
}

export async function getEnterprise(id: number) {
  const { rows } = await pool.query(
    `SELECT ${COLUMNS} FROM enterprises WHERE id = $1 AND event_key = current_edition()`,
    [id],
  );
  if (!rows[0]) throw new NotFoundError("Enterprise not found", { id });
  return rows[0];
}

const SUMMARY_MAX = 240;

/**
 * H44, H45, H59: a hidden company is 404 except to SPONSORS_MANAGE and its own representatives, so it
 * cannot be probed. Unrelated capabilities reveal nothing hidden. A member's photo is linked only
 * while shared publicly (#934). Addressed by id across editions so shared links keep working
 * (docs/multi-edition-plan.md §4).
 */
export async function getEnterpriseProfile(
  enterpriseId: number,
  viewerId: number,
  caller: CallerScheduleAudience,
  context: AuthorizationContext,
) {
  const [canManage, canManageChallenges] = await Promise.all([
    userHasCapability(context, CAPABILITIES.SPONSORS_MANAGE),
    userHasCapability(context, CAPABILITIES.CHALLENGES_MANAGE),
  ]);
  const seesHiddenChallenges = canManage || canManageChallenges;
  const { rows } = await pool.query(
    `SELECT e.id, e.name, e.website, e.logo_url,
            COALESCE(e.logo_negative_url, e.logo_url) AS logo_negative_url, e.description,
            e.description_i18n
       FROM enterprises e
      WHERE e.id = $1
        AND ($2::boolean
             OR (e.visibility = 'visible' AND NOT ${ENTERPRISE_HAS_SYNTHETIC})
             OR EXISTS (SELECT 1 FROM sponsors own WHERE own.enterprise_id = e.id AND own.user_id = $3))`,
    [enterpriseId, canManage, viewerId],
  );
  const enterprise = rows[0];
  if (!enterprise) throw new NotFoundError("Enterprise not found", { id: enterpriseId });
  if (canManage) await assertEnterpriseScope(pool, viewerId, enterpriseId);

  const [{ rows: people }, { rows: challengeRows }, activities] = await Promise.all([
    pool.query(
      `SELECT u.id AS user_id, btrim(u.name || ' ' || COALESCE(u.surname, '')) AS name,
              u.name AS first_name, NULLIF(btrim(u.surname), '') AS surname,
              CASE WHEN p.directory_visible AND p.show_photo
                        AND u.is_test_account = false
                        AND EXISTS (SELECT 1 FROM user_event_access a WHERE a.user_id = u.id)
                   THEN u.photo_key END AS photo_key
         FROM sponsors sp
         JOIN users u ON u.id = sp.user_id
          AND u.account_state = 'active' AND u.anonymized_at IS NULL
         LEFT JOIN user_public_profiles p ON p.user_id = u.id
        WHERE sp.enterprise_id = $1
        ORDER BY sp.id`,
      [enterpriseId],
    ),
    pool.query(
      `SELECT c.id, c.title, c.description
         FROM challenges c
         JOIN sponsors sp ON sp.id = c.author
        WHERE sp.enterprise_id = $1
          AND ($2::boolean OR (c.visibility = 'visible' AND c.is_test_account = false))
        ORDER BY c.title, c.id`,
      [enterpriseId, seesHiddenChallenges],
    ),
    listScheduleForAudiences(caller, { enterpriseId }),
  ]);
  return {
    id: Number(enterprise.id),
    name: String(enterprise.name),
    logoUrl: (enterprise.logo_url as string | null) ?? null,
    logoNegativeUrl: (enterprise.logo_negative_url as string | null) ?? null,
    website: (enterprise.website as string | null) ?? null,
    description: (enterprise.description as string | null) ?? null,
    descriptionTranslations: descriptionTranslations(enterprise.description_i18n),
    representatives: people.map((row: Record<string, unknown>) => ({
      userId: Number(row.user_id),
      name: String(row.name),
      firstName: String(row.first_name),
      surname: (row.surname as string | null) ?? null,
      avatarUrl: photoUrl(Number(row.user_id), (row.photo_key as string | null) ?? null),
    })),
    challenges: challengeRows.map((row: Record<string, unknown>) => {
      const summary = ((row.description as string | null) ?? "").trim();
      return {
        id: Number(row.id),
        title: String(row.title),
        summary: summary === "" ? null : summary.slice(0, SUMMARY_MAX),
      };
    }),
    activities,
  };
}

export async function listEnterprises(actorId: number) {
  const syntheticOperator = await isSyntheticOperator(pool, actorId);
  const { rows } = await pool.query(
    `SELECT ${COLUMNS} FROM enterprises e
      WHERE e.event_key = current_edition()
        AND (($1::boolean AND ${ENTERPRISE_HAS_SYNTHETIC} AND NOT ${ENTERPRISE_HAS_REAL})
         OR (NOT $1::boolean AND NOT ${ENTERPRISE_HAS_SYNTHETIC}))
      ORDER BY name`,
    [syntheticOperator],
  );
  return rows;
}

export async function createEnterprise(body: CreateEnterpriseBody, actorId: number | null) {
  const input = withDescriptionMirror(body);
  if (actorId != null && (await isSyntheticOperator(pool, actorId))) {
    throw new ForbiddenError("Synthetic operators cannot create real sponsor enterprises.", {
      code: "review_fixture_scope",
    });
  }
  try {
    return await withTransaction(async (client) => {
      const { rows } = await client.query(
        `INSERT INTO enterprises
           (name, website, logo_url, logo_negative_url, description, description_i18n, priority,
            kind, visibility, available_from)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
         RETURNING ${COLUMNS}`,
        [
          input.name,
          input.website ?? null,
          input.logoUrl ?? null,
          input.logoNegativeUrl ?? null,
          input.description ?? null,
          input.descriptionI18n ?? null,
          input.priority ?? null,
          input.kind,
          input.visibility,
          input.availableFrom ?? null,
        ],
      );
      await audit(client, {
        actorId,
        entityType: "enterprise",
        entityId: rows[0].id,
        action: "created",
        after: { name: input.name },
      });
      return rows[0];
    });
  } catch (err) {
    // enterprises_edition_name_key: unique per edition (H43, H44).
    if (isUniqueViolation(err))
      throw new ConflictError("An enterprise with that name already exists", { name: input.name });
    throw err;
  }
}

export async function updateEnterprise(
  id: number,
  body: UpdateEnterpriseBody,
  actorId: number | null,
) {
  const patch = withDescriptionMirror(body);
  const sets: string[] = [];
  const values: unknown[] = [];
  let i = 1;
  for (const [key, col] of Object.entries(COLUMN_FOR)) {
    const val = (patch as Record<string, unknown>)[key];
    if (val !== undefined) {
      sets.push(`${col} = $${i}`);
      values.push(val ?? null);
      i += 1;
    }
  }
  values.push(id);
  try {
    return await withTransaction(async (client) => {
      const { rows } = await client.query(
        `UPDATE enterprises SET ${sets.join(", ")}
          WHERE id = $${i} AND event_key = current_edition() RETURNING ${COLUMNS}`,
        values,
      );
      if (!rows[0]) throw new NotFoundError("Enterprise not found", { id });
      await audit(client, {
        actorId,
        entityType: "enterprise",
        entityId: id,
        action: "updated",
        after: {
          fields: Object.keys(body),
          ...(body.representativeLimit !== undefined
            ? { representativeLimit: body.representativeLimit }
            : {}),
        },
      });
      return rows[0];
    });
  } catch (err) {
    if (isUniqueViolation(err))
      throw new ConflictError("An enterprise with that name already exists");
    throw err;
  }
}

/** H45: clears `available_from` so the scheduled publisher cannot undo the choice. */
export async function setEnterprisesVisibility(
  ids: number[],
  visible: boolean,
  actorId: number | null,
) {
  if (ids.length === 0) return { updated: [] as number[] };
  return withTransaction(async (client) => {
    const existing = await client.query<{ id: number }>(
      `SELECT id FROM enterprises WHERE id = ANY($1::int[]) AND event_key = current_edition()`,
      [ids],
    );
    await assertEnterpriseScopes(
      client,
      actorId,
      existing.rows.map((row) => Number(row.id)),
    );
    const visibility = visible ? "visible" : "hidden";
    const { rows } = await client.query(
      `UPDATE enterprises
          SET visibility = $2,
              available_from = NULL
        WHERE id = ANY($1::int[]) AND event_key = current_edition()
        RETURNING id`,
      [ids, visibility],
    );
    await auditMany(
      client,
      rows.map((row) => ({
        actorId,
        entityType: "enterprise",
        entityId: Number(row.id),
        action: "updated",
        after: { visibility },
      })),
    );
    return { updated: rows.map((r) => Number(r.id)) };
  });
}

/** H45: without `priority` all ids must share one, so reordering a tier never shifts another. */
export async function reorderEnterprises(
  ids: number[],
  priority: number | undefined,
  actorId: number | null,
) {
  return withTransaction(async (client) => {
    const { rows } = await client.query<{ id: number; priority: number | null }>(
      `SELECT id, priority FROM enterprises
        WHERE id = ANY($1::int[]) AND event_key = current_edition() ORDER BY id FOR UPDATE`,
      [ids],
    );
    if (rows.length !== new Set(ids).size) throw new NotFoundError("Enterprise not found", { ids });
    const [first] = rows;
    if (!first) throw new NotFoundError("Enterprise not found", { ids });
    if (priority === undefined && rows.some((r) => r.priority !== first.priority))
      throw new ConflictError("Only enterprises with the same priority can be reordered");
    await assertEnterpriseScopes(
      client,
      actorId,
      rows.map((row) => Number(row.id)),
    );
    await client.query(
      `UPDATE enterprises e SET position = o.pos, priority = COALESCE($2::int, e.priority)
         FROM unnest($1::int[]) WITH ORDINALITY AS o(id, pos)
        WHERE e.id = o.id`,
      [ids, priority ?? null],
    );
    await audit(client, {
      actorId,
      entityType: "enterprise",
      entityId: first.id,
      action: "reordered",
      after: { ids, priority: priority ?? null },
    });
    return { ids };
  });
}

export async function setEnterpriseLogo(
  id: number,
  logoUrl: string,
  variant: "default" | "negative",
  actorId: number | null,
) {
  const sets = variant === "negative" ? "logo_negative_url = $1" : "logo_url = $1";
  return withTransaction(async (client) => {
    await assertEnterpriseScope(client, actorId, id);
    const { rows } = await client.query(
      `UPDATE enterprises SET ${sets}
        WHERE id = $2 AND event_key = current_edition() RETURNING ${COLUMNS}`,
      [logoUrl, id],
    );
    if (!rows[0]) throw new NotFoundError("Enterprise not found", { id });
    await audit(client, {
      actorId,
      entityType: "enterprise",
      entityId: id,
      action: variant === "negative" ? "negative_logo_updated" : "logo_updated",
      after: { logoUrl, variant },
    });
    return rows[0];
  });
}

export interface EnterpriseMember {
  sponsorId: number;
  userId: number;
  name: string | null;
  surname: string | null;
  email: string;
  joinedAt: Date;
}

export async function listEnterpriseMembers(
  enterpriseId: number,
  actorId: number | null,
): Promise<EnterpriseMember[]> {
  await assertEnterpriseScope(pool, actorId, enterpriseId);
  await getEnterprise(enterpriseId);
  const { rows } = await pool.query(
    `SELECT s.id AS sponsor_id, s.user_id, u.name, u.surname, u.email, s.joined_at
       FROM sponsors s
       JOIN users u ON u.id = s.user_id
      WHERE s.enterprise_id = $1
        AND u.account_state = 'active' AND u.anonymized_at IS NULL
      ORDER BY u.name NULLS LAST, u.email`,
    [enterpriseId],
  );
  return rows.map((r: Record<string, unknown>) => ({
    sponsorId: Number(r.sponsor_id),
    userId: Number(r.user_id),
    name: (r.name as string | null) ?? null,
    surname: (r.surname as string | null) ?? null,
    email: String(r.email),
    joinedAt: r.joined_at as Date,
  }));
}

export async function listUserEnterprises(userId: number, actorId: number | null) {
  let markerFilter = "";
  const params: unknown[] = [userId];
  if (actorId != null) {
    await assertFixtureSubjectScope(pool, actorId, userId);
    const syntheticOperator = await isSyntheticOperator(pool, actorId);
    params.push(syntheticOperator);
    markerFilter = `
        AND (($2::boolean AND ${ENTERPRISE_HAS_SYNTHETIC} AND NOT ${ENTERPRISE_HAS_REAL})
          OR (NOT $2::boolean AND NOT ${ENTERPRISE_HAS_SYNTHETIC}))`;
  }
  const { rows } = await pool.query(
    `SELECT ${COLUMNS} FROM enterprises e
      WHERE id IN (SELECT enterprise_id FROM sponsors WHERE user_id = $1)
        AND e.event_key = current_edition()
        ${markerFilter}
      ORDER BY name`,
    params,
  );
  return rows;
}

/**
 * H54: a pending-removal account must not gain or lose an enterprise relation, ticket or audit row
 * while being scrubbed.
 */
async function lockActiveUser(client: Parameters<typeof lockRoleGraph>[0], userId: number) {
  await lockRoleGraph(client);
  const { rows } = await client.query(
    `SELECT id, name, surname, email FROM users
      WHERE id = $1 AND account_state = 'active' AND anonymized_at IS NULL
      FOR UPDATE`,
    [userId],
  );
  if (!rows[0]) throw new NotFoundError("User not found", { userId });
  return rows[0];
}

async function publishEnterprisePersonChange(
  userId: number,
  ticketAccess: Parameters<typeof publishTicketAccess>[1],
): Promise<void> {
  await publishTicketAccess(userId, ticketAccess);
  await Promise.all([
    broadcast(SSE_TOPICS.SPONSORS, EVENTS.DOMAIN_CHANGED, {}),
    broadcast(`${SSE_TOPICS.USER_PREFIX}${userId}`, EVENTS.USER_SESSION_CHANGED, {}),
  ]);
}

/** 409 if already linked. */
export async function addEnterpriseMember(
  enterpriseId: number,
  userId: number,
  actorId: number | null,
): Promise<EnterpriseMember> {
  await assertEnterpriseScope(pool, actorId, enterpriseId);
  await getEnterprise(enterpriseId);
  const { member, user, ticketAccess } = await withTransaction(async (client) => {
    const user = await lockActiveUser(client, userId);
    if (actorId != null) await assertFixtureSubjectScope(client, actorId, userId);
    const { rows: existing } = await client.query(
      `SELECT id FROM sponsors WHERE enterprise_id = $1 AND user_id = $2`,
      [enterpriseId, userId],
    );
    if (existing[0]) {
      throw new ConflictError("User is already affiliated with this enterprise", {
        enterpriseId,
        userId,
      });
    }
    const { rows } = await client.query(
      `INSERT INTO sponsors (enterprise_id, user_id) VALUES ($1, $2) RETURNING id, joined_at`,
      [enterpriseId, userId],
    );

    // H8: granted through role_grant_rules so an admin can also scope a rule to one enterprise.
    await applyRoleGrantRule(client, userId, TRIGGER_EVENTS.SPONSOR_ENTERPRISE_LINKED, actorId, {
      enterpriseId,
    });
    await applyRoleGrantRule(client, userId, TRIGGER_EVENTS.JUDGE_ENTERPRISE_ASSIGNED, actorId, {
      enterpriseId,
    });
    const ticketAccess = await reconcileTicketAccess(client, userId);
    await audit(client, {
      actorId,
      entityType: "enterprise",
      entityId: enterpriseId,
      action: "member_added",
      after: { userId },
    });
    return { member: rows[0], user, ticketAccess };
  });
  await publishEnterprisePersonChange(userId, ticketAccess);
  return {
    sponsorId: Number(member.id),
    userId,
    name: (user.name as string | null) ?? null,
    surname: (user.surname as string | null) ?? null,
    email: String(user.email),
    joinedAt: member.joined_at as Date,
  };
}

export async function removeEnterpriseMember(
  enterpriseId: number,
  userId: number,
  actorId: number | null,
): Promise<void> {
  await assertEnterpriseScope(pool, actorId, enterpriseId);
  await getEnterprise(enterpriseId);
  if (actorId != null) await assertFixtureSubjectScope(pool, actorId, userId);
  const ticketAccess = await withTransaction(async (client) => {
    await lockActiveUser(client, userId);
    // H43: a row that authors challenges stays as the enterprise's unlinked anchor.
    const { rowCount: anchored } = await client.query(
      `UPDATE sponsors SET user_id = NULL
        WHERE enterprise_id = $1 AND user_id = $2
          AND EXISTS (SELECT 1 FROM challenges WHERE author = sponsors.id)`,
      [enterpriseId, userId],
    );
    const { rowCount: deleted } = await client.query(
      `DELETE FROM sponsors WHERE enterprise_id = $1 AND user_id = $2`,
      [enterpriseId, userId],
    );
    if (!anchored && !deleted) {
      throw new NotFoundError("User is not affiliated with this enterprise", {
        enterpriseId,
        userId,
      });
    }
    // H46: leaving the company ends judging it, including a former outside entry.
    await client.query(`DELETE FROM enterprise_judges WHERE enterprise_id = $1 AND user_id = $2`, [
      enterpriseId,
      userId,
    ]);
    await revokeJudgeRuleIfUnlinked(client, userId, enterpriseId, actorId);
    // H8: a representative of several companies keeps the role while any remains.
    const { rows: remaining } = await client.query(
      `SELECT 1 FROM sponsors s JOIN enterprises e ON e.id = s.enterprise_id
        WHERE s.user_id = $1 AND e.event_key = current_edition() LIMIT 1`,
      [userId],
    );
    if (remaining.length === 0) {
      await applyRoleGrantRule(
        client,
        userId,
        TRIGGER_EVENTS.SPONSOR_ENTERPRISE_UNLINKED,
        actorId,
        {
          enterpriseId,
        },
      );
    }
    const ticketAccess = await reconcileTicketAccess(client, userId);
    await audit(client, {
      actorId,
      entityType: "enterprise",
      entityId: enterpriseId,
      action: "member_removed",
      after: { userId },
    });
    return ticketAccess;
  });
  await publishEnterprisePersonChange(userId, ticketAccess);
}

// H46

export interface EnterpriseJudge {
  userId: number;
  name: string | null;
  surname: string | null;
  email: string;
  addedAt: Date;
  addedBy: number | null;
  /** Without portal access. */
  external: boolean;
}

function judgeRow(r: Record<string, unknown>): EnterpriseJudge {
  return {
    userId: Number(r.user_id),
    name: (r.name as string | null) ?? null,
    surname: (r.surname as string | null) ?? null,
    email: String(r.email),
    addedAt: r.added_at as Date,
    addedBy: r.added_by == null ? null : Number(r.added_by),
    external: r.external === true,
  };
}

/** H46 */
export async function listEnterpriseJudges(
  enterpriseId: number,
  actorId: number | null,
): Promise<EnterpriseJudge[]> {
  await assertEnterpriseScope(pool, actorId, enterpriseId);
  await getEnterprise(enterpriseId);
  const { rows } = await pool.query(
    `SELECT j.user_id, u.name, u.surname, u.email, j.added_at, j.added_by,
            NOT j.member AS external
       FROM enterprise_judge_links j
       JOIN users u ON u.id = j.user_id
      WHERE j.enterprise_id = $1
        AND u.account_state = 'active' AND u.anonymized_at IS NULL
      ORDER BY u.name NULLS LAST, u.surname NULLS LAST, u.email`,
    [enterpriseId],
  );
  return rows.map(judgeRow);
}

/** Any account can be added, silently: no invitation or consent step. */
export async function addEnterpriseJudge(
  enterpriseId: number,
  userId: number,
  actorId: number | null,
): Promise<EnterpriseJudge> {
  await assertEnterpriseScope(pool, actorId, enterpriseId);
  await getEnterprise(enterpriseId);
  const { judge, ticketAccess } = await withTransaction(async (client) => {
    await lockActiveUser(client, userId);
    if (actorId != null) await assertFixtureSubjectScope(client, actorId, userId);
    const { rows } = await client.query(
      `INSERT INTO enterprise_judges (enterprise_id, user_id, added_by)
       VALUES ($1, $2, $3)
       ON CONFLICT (enterprise_id, user_id) DO NOTHING
       RETURNING user_id`,
      [enterpriseId, userId, actorId],
    );
    if (!rows[0]) {
      throw new ConflictError("User is already a judge for this enterprise", {
        enterpriseId,
        userId,
      });
    }
    // H8: a genuine "became a judge" event fires the grant rule. Anonymization and event reset delete
    // enterprise_judges rows incidentally and deliberately do not.
    await applyRoleGrantRule(client, userId, TRIGGER_EVENTS.JUDGE_ENTERPRISE_ASSIGNED, actorId, {
      enterpriseId,
    });
    const ticketAccess = await reconcileTicketAccess(client, userId);
    await audit(client, {
      actorId,
      entityType: "enterprise",
      entityId: enterpriseId,
      action: "judge_added",
      after: { userId },
    });
    const { rows: judges } = await client.query(
      `SELECT j.user_id, u.name, u.surname, u.email, j.added_at, j.added_by,
              NOT j.member AS external
         FROM enterprise_judge_links j
         JOIN users u ON u.id = j.user_id
        WHERE j.enterprise_id = $1 AND j.user_id = $2
          AND u.account_state = 'active' AND u.anonymized_at IS NULL`,
      [enterpriseId, userId],
    );
    return { judge: judgeRow(judges[0]), ticketAccess };
  });
  await publishEnterprisePersonChange(userId, ticketAccess);
  return judge;
}

/** H8 */
async function revokeJudgeRuleIfUnlinked(
  client: Parameters<typeof lockRoleGraph>[0],
  userId: number,
  enterpriseId: number,
  actorId: number | null,
): Promise<void> {
  const { rowCount } = await client.query(
    `SELECT 1 FROM enterprise_judge_links j JOIN enterprises e ON e.id = j.enterprise_id
      WHERE j.user_id = $1 AND e.event_key = current_edition() LIMIT 1`,
    [userId],
  );
  if (rowCount) return;
  await applyRoleGrantRule(client, userId, TRIGGER_EVENTS.JUDGE_ENTERPRISE_REMOVED, actorId, {
    enterpriseId,
  });
}

export async function removeEnterpriseJudge(
  enterpriseId: number,
  userId: number,
  actorId: number | null,
): Promise<void> {
  await assertEnterpriseScope(pool, actorId, enterpriseId);
  await getEnterprise(enterpriseId);
  if (actorId != null) await assertFixtureSubjectScope(pool, actorId, userId);
  const ticketAccess = await withTransaction(async (client) => {
    await lockActiveUser(client, userId);
    const { rowCount } = await client.query(
      `DELETE FROM enterprise_judges WHERE enterprise_id = $1 AND user_id = $2`,
      [enterpriseId, userId],
    );
    if (!rowCount) {
      throw new NotFoundError("User is not a judge for this enterprise", { enterpriseId, userId });
    }
    await revokeJudgeRuleIfUnlinked(client, userId, enterpriseId, actorId);
    const ticketAccess = await reconcileTicketAccess(client, userId);
    await audit(client, {
      actorId,
      entityType: "enterprise",
      entityId: enterpriseId,
      action: "judge_removed",
      before: { userId },
    });
    return ticketAccess;
  });
  await publishEnterprisePersonChange(userId, ticketAccess);
}

/** Unscoped: judges need not be representatives or participants. */
export async function listJudgeCandidates(
  actorId: number,
  page: OptionalPage,
  search?: string,
): Promise<{ users: Array<Record<string, unknown>>; total?: number }> {
  const syntheticOperator = await isSyntheticOperator(pool, actorId);
  const params: unknown[] = [syntheticOperator, search ? likeTokens(search) : null];
  const filter = `FROM users
      WHERE account_state = 'active' AND anonymized_at IS NULL
        AND is_test_account = $1
        AND ($2::text IS NULL OR ${matchesAllTokens("concat_ws(' ', email, name, surname)", "$2")})`;
  // Unpaged callers keep the 500-row cap.
  const { rows } = await pool.query(
    `SELECT id, email, name, surname ${filter}
      ORDER BY name ASC NULLS LAST, surname ASC NULLS LAST, email ASC, id ASC
      ${page.limit === undefined ? "LIMIT 500" : pageClause(page, params)}`,
    params,
  );
  if (page.limit === undefined) return { users: rows };
  const { rows: counted } = await pool.query(`SELECT count(*)::int AS total ${filter}`, [
    syntheticOperator,
    params[1],
  ]);
  return { users: rows, total: counted[0].total as number };
}

export interface PublicSponsor {
  enterpriseId: number;
  name: string;
  website: string | null;
  logoUrl: string | null;
  logoNegativeUrl: string | null;
  priority: number;
  kind: EnterpriseKind;
}

/** H45: ties in priority and position fall back to creation order. */
export async function listPublicSponsors(
  kind?: EnterpriseKind,
  client: Queryable = pool,
): Promise<PublicSponsor[]> {
  const { rows } = await client.query(
    `SELECT e.id AS enterprise_id, e.name, e.website, e.logo_url,
            COALESCE(e.logo_negative_url, e.logo_url) AS logo_negative_url,
            COALESCE(e.priority, 9999) AS priority, e.kind
      FROM enterprises e
      WHERE e.visibility = 'visible'
        AND e.event_key = current_edition()
        AND ($1::text IS NULL OR e.kind = $1)
        AND NOT ${ENTERPRISE_HAS_SYNTHETIC}
      ORDER BY priority ASC, e.position ASC NULLS LAST, e.id ASC`,
    [kind ?? null],
  );
  return rows.map((r: Record<string, unknown>) => ({
    enterpriseId: Number(r.enterprise_id),
    name: String(r.name),
    website: (r.website as string | null) ?? null,
    logoUrl: (r.logo_url as string | null) ?? null,
    logoNegativeUrl: (r.logo_negative_url as string | null) ?? null,
    priority: Number(r.priority),
    kind: r.kind as EnterpriseKind,
  }));
}

/** H45: `available_from` is only a trigger; visible rows stay visible even with a future one. */
export async function revealDueEnterprises(client: Queryable = pool): Promise<number[]> {
  const { rows } = await client.query(
    `UPDATE enterprises
        SET visibility = 'visible',
            available_from = NULL
      WHERE visibility = 'hidden'
        AND event_key = current_edition()
        AND event_key NOT IN (SELECT event_key FROM editions WHERE status = 'closed')
        AND available_from IS NOT NULL
        AND available_from <= now()
      RETURNING id`,
  );
  return rows.map((r: { id: number }) => Number(r.id));
}

/** H58: singleton row. */
export async function getSponsorFaq(): Promise<{ items: FaqItem[] }> {
  const { rows } = await pool.query(`SELECT items FROM sponsor_faq WHERE id = 1`);
  return { items: rows[0]?.items ?? [] };
}

export async function updateSponsorFaq(
  actorId: number,
  items: FaqItem[],
): Promise<{ items: FaqItem[] }> {
  return withTransaction(async (client) => {
    const { rows } = await client.query(
      `INSERT INTO sponsor_faq (id, items) VALUES (1, $1::jsonb)
       ON CONFLICT (id) DO UPDATE SET items = EXCLUDED.items
       RETURNING items`,
      [JSON.stringify(items)],
    );
    await audit(client, {
      actorId,
      entityType: "sponsor_faq",
      entityId: 1,
      action: "updated",
      after: { items: rows[0].items },
    });
    return { items: rows[0].items };
  });
}

export const enterpriseTexts: LocalizedContentSource = {
  type: "enterprise",
  async list(db) {
    const { rows } = await db.query(
      `SELECT e.id, e.name, e.description_i18n FROM enterprises e
        WHERE e.event_key = current_edition() AND e.description_i18n IS NOT NULL
          AND NOT ${ENTERPRISE_HAS_SYNTHETIC}
        ORDER BY e.name, e.id`,
    );
    return rows.map((row) => ({
      id: String(row.id),
      label: row.name,
      content: { description: row.description_i18n },
    }));
  },
  async edit(actorId, id, change) {
    await withTransaction(async (client) => {
      const { rows } = await client.query(
        `SELECT description_i18n FROM enterprises
          WHERE id = $1 AND event_key = current_edition() FOR UPDATE`,
        [id],
      );
      if (!rows[0]) throw new NotFoundError("Enterprise not found", { id });
      const next = change({ description: rows[0].description_i18n });
      const { description, descriptionI18n } = withDescriptionMirror({
        descriptionI18n: next.description,
      } as { description?: string | null; descriptionI18n: unknown });
      await client.query(
        `UPDATE enterprises SET description = $2, description_i18n = $3 WHERE id = $1`,
        [id, description, descriptionI18n],
      );
      await audit(client, {
        actorId,
        entityType: "enterprise",
        entityId: id,
        action: "updated",
        after: { fields: ["descriptionI18n"] },
      });
    });
  },
};

export const sponsorFaqTexts: LocalizedContentSource = {
  type: "sponsor_faq",
  currentEditionOnly: true,
  async list(db) {
    const { rows } = await db.query(`SELECT items FROM sponsor_faq WHERE id = 1`);
    return rows.map((row) => ({ id: "1", label: "", content: { items: row.items } }));
  },
  async edit(actorId, id, change) {
    await withTransaction(async (client) => {
      const { rows } = await client.query(
        `SELECT items FROM sponsor_faq WHERE id = $1 FOR UPDATE`,
        [id],
      );
      if (!rows[0]) throw new NotFoundError("Sponsor FAQ not found");
      const next = change({ items: rows[0].items });
      await client.query(`UPDATE sponsor_faq SET items = $2::jsonb WHERE id = $1`, [
        id,
        JSON.stringify(next.items),
      ]);
      await audit(client, {
        actorId,
        entityType: "sponsor_faq",
        entityId: 1,
        action: "updated",
        before: { items: rows[0].items },
        after: { items: next.items },
      });
    });
  },
};
