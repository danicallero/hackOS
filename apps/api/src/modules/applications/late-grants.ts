import type { Queryable } from "../../db/pool.js";
import { pool, withTransaction } from "../../db/pool.js";
import { audit } from "../../lib/audit.js";
import { assertFixtureSubjectScope, fixtureReadFilter } from "../../lib/fixture-subject-scope.js";
import { BadRequestError, ConflictError, NotFoundError } from "../../runtime/errors.js";
import { requireApplication } from "./forms.js";

/** H10/H12 */
export const ACTIVE_LATE_GRANT = `(g.expires_at IS NULL OR g.expires_at > now())`;

export async function activeLateGrant(
  db: Queryable,
  applicationId: number,
  userId: number,
): Promise<{ auto_accept: boolean } | undefined> {
  const { rows } = await db.query<{ auto_accept: boolean }>(
    `SELECT g.auto_accept FROM application_late_grants g
      WHERE g.application_id = $1 AND g.user_id = $2 AND ${ACTIVE_LATE_GRANT}`,
    [applicationId, userId],
  );
  return rows[0];
}

export async function lateGrantedFormIds(db: Queryable, userId: number): Promise<Set<number>> {
  const { rows } = await db.query<{ application_id: number }>(
    `SELECT g.application_id FROM application_late_grants g
      WHERE g.user_id = $1 AND ${ACTIVE_LATE_GRANT}`,
    [userId],
  );
  return new Set(rows.map((row) => Number(row.application_id)));
}

export async function listLateGrants(actorId: number, applicationId: number) {
  await requireApplication(pool, applicationId);
  const scope = await fixtureReadFilter(pool, actorId, "u");
  const { rows } = await pool.query(
    `SELECT g.user_id, u.name, u.surname, u.email, g.auto_accept, g.expires_at, g.created_at,
            NOT ${ACTIVE_LATE_GRANT} AS expired,
            EXISTS (SELECT 1 FROM application_responses r
                     WHERE r.application_id = g.application_id AND r.user_id = g.user_id) AS has_draft
       FROM application_late_grants g
       JOIN users u ON u.id = g.user_id
      WHERE g.application_id = $1${scope}
      ORDER BY g.created_at DESC, g.user_id`,
    [applicationId],
  );
  return rows;
}

export async function searchLateGrantCandidates(
  actorId: number,
  applicationId: number,
  query: string,
) {
  await requireApplication(pool, applicationId);
  const pattern = `%${query.replace(/[\\%_]/g, "\\$&")}%`;
  const scope = await fixtureReadFilter(pool, actorId, "u");
  const { rows } = await pool.query(
    `SELECT u.id, u.name, u.surname, u.email
       FROM users u
      WHERE u.account_state = 'active' AND u.anonymized_at IS NULL
        AND concat_ws(' ', u.name, u.surname, u.email) ILIKE $2${scope}
        AND NOT EXISTS (SELECT 1 FROM application_responses r
                         WHERE r.application_id = $1 AND r.user_id = u.id AND r.status <> 'draft')
      ORDER BY u.name, u.surname, u.id
      LIMIT 20`,
    [applicationId, pattern],
  );
  return rows;
}

async function lockSubject(client: Queryable, actorId: number, userId: number) {
  const { rows } = await client.query(
    `SELECT id FROM users
      WHERE id = $1 AND account_state = 'active' AND anonymized_at IS NULL
      FOR UPDATE`,
    [userId],
  );
  if (!rows[0]) throw new NotFoundError("User not found");
  await assertFixtureSubjectScope(client, actorId, userId);
}

export async function grantLateSubmission(
  actorId: number,
  applicationId: number,
  userId: number,
  input: { auto_accept?: boolean; expires_at?: string | null },
): Promise<void> {
  await withTransaction(async (client) => {
    await lockSubject(client, actorId, userId);
    await requireApplication(client, applicationId);
    const { rows: responses } = await client.query<{ status: string }>(
      `SELECT status FROM application_responses
        WHERE application_id = $1 AND user_id = $2 FOR UPDATE`,
      [applicationId, userId],
    );
    if (responses[0] && responses[0].status !== "draft") {
      throw new ConflictError("This account has already submitted this form", {
        code: "already_submitted",
      });
    }
    const { rows: before } = await client.query<{ auto_accept: boolean; expires_at: Date | null }>(
      `SELECT auto_accept, expires_at FROM application_late_grants
        WHERE application_id = $1 AND user_id = $2 FOR UPDATE`,
      [applicationId, userId],
    );
    const terms = {
      auto_accept: input.auto_accept ?? before[0]?.auto_accept ?? false,
      expires_at:
        input.expires_at === undefined
          ? (before[0]?.expires_at?.toISOString() ?? null)
          : input.expires_at,
    };
    if (terms.expires_at && new Date(terms.expires_at) <= new Date()) {
      throw new BadRequestError("The expiry date must be in the future", { code: "expiry_past" });
    }
    await client.query(
      `INSERT INTO application_late_grants
         (application_id, user_id, auto_accept, expires_at, created_by)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (application_id, user_id)
       DO UPDATE SET auto_accept = $3, expires_at = $4, created_by = $5`,
      [applicationId, userId, terms.auto_accept, terms.expires_at, actorId],
    );
    await audit(client, {
      actorId,
      entityType: "application_late_grant",
      entityId: `${applicationId}:${userId}`,
      action: "granted",
      before: before[0],
      after: { applicationId, userId, ...terms },
    });
  });
}

/** H10: an account that already submitted the form gets nothing. */
export async function grantLinkLateSubmission(
  client: Queryable,
  applicationId: number,
  userId: number,
  createdBy: number | null,
): Promise<void> {
  const { rows } = await client.query(
    `INSERT INTO application_late_grants (application_id, user_id, created_by)
     SELECT $1::integer, $2::integer, $3::integer
      WHERE NOT EXISTS (SELECT 1 FROM application_responses
                         WHERE application_id = $1 AND user_id = $2 AND status <> 'draft')
     ON CONFLICT (application_id, user_id) DO UPDATE SET expires_at = NULL
     RETURNING auto_accept, expires_at`,
    [applicationId, userId, createdBy],
  );
  if (!rows[0]) return;
  await audit(client, {
    actorId: userId,
    entityType: "application_late_grant",
    entityId: `${applicationId}:${userId}`,
    action: "granted",
    source: "link",
    after: { applicationId, userId, ...rows[0] },
  });
}

export async function revokeLateSubmission(
  actorId: number,
  applicationId: number,
  userId: number,
): Promise<void> {
  await withTransaction(async (client) => {
    await lockSubject(client, actorId, userId);
    await requireApplication(client, applicationId);
    const { rows } = await client.query(
      `DELETE FROM application_late_grants
        WHERE application_id = $1 AND user_id = $2 RETURNING auto_accept, expires_at`,
      [applicationId, userId],
    );
    if (!rows[0]) throw new NotFoundError("This account has no late submission permit");
    await audit(client, {
      actorId,
      entityType: "application_late_grant",
      entityId: `${applicationId}:${userId}`,
      action: "revoked",
      before: { applicationId, userId, ...rows[0] },
    });
  });
}
