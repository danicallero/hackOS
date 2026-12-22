import { EVENTS, SSE_TOPICS } from "@hackos/shared/events";

import type pg from "pg";

import { auditMany } from "../../lib/audit.js";

import { assertVerifiedPrimaryEmail } from "../../lib/email-verification.js";
import { assertFixtureSubjectScope } from "../../lib/fixture-subject-scope.js";
import { broadcast } from "../../lib/sse.js";
import { ConflictError, NotFoundError } from "../../runtime/errors.js";

import { applyRoleAssignmentRevokeRulesMany } from "../access/role-grants.js";

import { enqueueWalletSync } from "../wallet/wallet-sync-queue.js";

import type { ResponseRow } from "./types.js";

export type ConfirmVia = "email_link" | "web" | "admin_override";

export async function lockResponse(
  client: pg.PoolClient,
  responseId: number,
  actorId?: number,
): Promise<ResponseRow> {
  // H28: another edition's response is "not found"; token flows do not come through here.
  // The owner is resolved without locking the response: account removal locks users before their
  // application rows, and staff transitions must follow that order or race the scrub.
  const { rows: targetRows } = await client.query(
    `SELECT r.user_id FROM application_responses r
       JOIN applications a ON a.id = r.application_id
      WHERE r.id = $1 AND a.event_key = current_edition()`,
    [responseId],
  );
  if (!targetRows[0]) throw new NotFoundError("Response not found");
  const targetUserId = Number(targetRows[0].user_id);
  const { rows: userRows } = await client.query(
    `SELECT id FROM users
      WHERE id = $1 AND account_state = 'active' AND anonymized_at IS NULL
      FOR UPDATE`,
    [targetUserId],
  );
  if (!userRows[0]) throw new NotFoundError("Response not found");
  if (actorId != null) {
    await assertFixtureSubjectScope(client, actorId, targetUserId);
  }
  const { rows } = await client.query(
    `SELECT * FROM application_responses WHERE id = $1 FOR UPDATE`,
    [responseId],
  );
  if (!rows[0]) throw new NotFoundError("Response not found");
  return rows[0];
}

/**
 * H1/H15: user before response, the same order as submit, so a submit racing a token confirmation
 * cannot deadlock.
 */
export async function lockVerifiedResponseByToken(
  client: pg.PoolClient,
  token: string,
  action: "confirmation" | "decline",
): Promise<ResponseRow> {
  const { rows: tokenRows } = await client.query(
    `SELECT used_at, expires_at FROM email_verification_tokens
     WHERE token = $1 AND type = 'spot_confirmation'`,
    [token],
  );
  if (!tokenRows[0]) throw new NotFoundError(`Invalid ${action} token`);
  if (tokenRows[0].used_at) {
    throw new ConflictError("This confirmation link has already been used", {
      code: "confirmation_used",
    });
  }
  if (new Date(tokenRows[0].expires_at).getTime() <= Date.now()) {
    throw new ConflictError("This confirmation link has expired", { code: "confirmation_expired" });
  }
  const { rows: targetRows } = await client.query(
    `SELECT r.id, r.user_id FROM email_verification_tokens t
     JOIN application_responses r ON r.id =
       (SELECT id FROM application_responses WHERE confirmation_token_id = t.id)
     WHERE t.token = $1 AND t.type = 'spot_confirmation' AND t.user_id = r.user_id`,
    [token],
  );
  const target = targetRows[0] as { id: number; user_id: number } | undefined;
  if (!target) throw new NotFoundError(`Invalid ${action} token`);
  await assertVerifiedPrimaryEmail(client, target.user_id, { forUpdate: true });

  const { rows } = await client.query(
    `SELECT r.*, t.used_at AS token_used_at, t.expires_at AS token_expires_at,
            t.email AS token_email, u.email AS current_email
     FROM email_verification_tokens t
     JOIN application_responses r ON r.id =
       (SELECT id FROM application_responses WHERE confirmation_token_id = t.id)
     JOIN users u ON u.id = r.user_id
     WHERE t.token = $1 AND t.type = 'spot_confirmation' AND r.id = $2
       AND t.user_id = r.user_id
     FOR UPDATE OF r, t`,
    [token, target.id],
  );
  if (!rows[0]) throw new NotFoundError(`Invalid ${action} token`);
  if (rows[0].token_email.toLowerCase() !== rows[0].current_email.toLowerCase()) {
    throw new NotFoundError(`Invalid ${action} token`);
  }
  if (rows[0].token_used_at) {
    throw new ConflictError("This confirmation link has already been used", {
      code: "confirmation_used",
    });
  }
  if (new Date(rows[0].token_expires_at).getTime() <= Date.now()) {
    throw new ConflictError("This confirmation link has expired", { code: "confirmation_expired" });
  }
  return rows[0];
}

export async function invalidateConfirmationToken(
  client: pg.PoolClient,
  tokenId: number,
): Promise<void> {
  await client.query(
    `UPDATE email_verification_tokens SET used_at = now() WHERE id = $1 AND used_at IS NULL`,
    [tokenId],
  );
}

/**
 * Takes the loaded capacity because callers lock the application row differently; re-reading it
 * unlocked here would weaken decide's FOR UPDATE.
 */
export async function assertCapacityAvailable(
  client: pg.PoolClient,
  applicationId: number,
  capacity: number,
  excludeResponseId?: number,
): Promise<void> {
  const { rows: countRows } = await client.query(
    excludeResponseId === undefined
      ? `SELECT count(*)::int AS n FROM application_responses
         JOIN users u ON u.id = application_responses.user_id
         WHERE application_responses.application_id = $1 AND u.is_test_account = false
           AND application_responses.status IN ('accepted_internal', 'accepted', 'confirmed')`
      : `SELECT count(*)::int AS n FROM application_responses
         JOIN users u ON u.id = application_responses.user_id
         WHERE application_responses.application_id = $1 AND u.is_test_account = false
           AND application_responses.id <> $2
           AND application_responses.status IN ('accepted_internal', 'accepted', 'confirmed')`,
    excludeResponseId === undefined ? [applicationId] : [applicationId, excludeResponseId],
  );
  if (countRows[0].n >= capacity) {
    throw new ConflictError("Capacity reached for this application", {
      code: "capacity_full",
      capacity,
    });
  }
}

/**
 * H15: only rows still tagged `source = 'application_confirmed'` are removed, so a role an admin
 * later assigned by hand stays. Revoke-rule cascade included.
 */
export async function revokeApplicationGrantedRoles(
  client: pg.PoolClient,
  userId: number,
  applicationId: number,
  actorId: number | null,
): Promise<number> {
  return revokeApplicationGrantedRolesMany(client, [{ userId, applicationId }], actorId);
}

/**
 * Callers hold the role-graph lock and the owners' user locks, so one DELETE replaces a statement
 * per response.
 */
export async function revokeApplicationGrantedRolesMany(
  client: pg.PoolClient,
  items: ReadonlyArray<{ userId: number; applicationId: number }>,
  actorId: number | null,
): Promise<number> {
  if (items.length === 0) return 0;
  const { rows: revoked } = await client.query<{ user_id: number; role_id: number }>(
    `DELETE FROM user_roles ur
      USING unnest($1::int[], $2::int[]) AS target(user_id, application_id)
       JOIN applications app ON app.id = target.application_id
       JOIN application_grants_roles granted ON granted.application_id = target.application_id
      WHERE ur.user_id = target.user_id
        AND ur.role_id = granted.role_id
        AND ur.source = 'application_confirmed'
        AND ur.event_key = app.event_key
        AND NOT EXISTS (
          SELECT 1
            FROM application_responses other_response
            JOIN applications other_app ON other_app.id = other_response.application_id
            JOIN application_grants_roles other_grant
              ON other_grant.application_id = other_response.application_id
           WHERE other_response.user_id = target.user_id
             AND other_response.status = 'confirmed'
             AND other_response.application_id <> target.application_id
             AND other_app.event_key = ur.event_key
             AND other_grant.role_id = ur.role_id
        )
     RETURNING ur.user_id, ur.role_id`,
    [items.map((item) => item.userId), items.map((item) => item.applicationId)],
  );
  if (revoked.length === 0) return 0;
  const { rows: ruled } = await client.query<{ source_role_id: number }>(
    `SELECT DISTINCT source_role_id FROM role_grant_rules
      WHERE source_role_id = ANY($1::int[]) AND action = 'revoke' AND enabled = true
        AND enterprise_id IS NULL`,
    [[...new Set(revoked.map((row) => row.role_id))]],
  );
  const cascading = new Set(ruled.map((row) => row.source_role_id));
  await applyRoleAssignmentRevokeRulesMany(
    client,
    revoked
      .filter((row) => cascading.has(row.role_id))
      .map((row) => ({ userId: row.user_id, removedRoleId: row.role_id })),
    actorId,
  );
  await auditMany(
    client,
    revoked.map((row) => ({
      actorId,
      entityType: "role",
      entityId: row.role_id,
      action: "remove_user",
      source: "system",
      before: { userId: row.user_id },
      reason: "application spot lost",
    })),
  );
  return revoked.length;
}

export async function pushTicketVoid(userId: number, voidedPassIds: number[]): Promise<void> {
  if (voidedPassIds.length === 0) return;
  await broadcast(`${SSE_TOPICS.USER_PREFIX}${userId}`, EVENTS.LOGISTICS_WALLET_PASS_UPDATED, {
    purpose: "ticket",
    status: "voided",
  });
  await enqueueWalletSync(voidedPassIds);
}

/** H13/H14: call before the UPDATE that turns the response into a draft. */
export async function recordRejection(
  client: pg.PoolClient,
  response: Pick<ResponseRow, "id" | "status" | "rejection_reason" | "decision_sent_at">,
  actorId: number,
  returned: boolean,
): Promise<void> {
  if (response.status !== "rejected" && response.status !== "rejected_internal") return;
  const notified = response.status === "rejected" || returned;
  await client.query(
    `INSERT INTO application_response_rejections
       (response_id, reason, notified, returned, rejected_by, created_at)
     VALUES ($1, $2, $3, $4, $5, COALESCE($6, now()))`,
    [
      response.id,
      response.rejection_reason,
      notified,
      returned,
      actorId,
      response.status === "rejected" && !returned ? response.decision_sent_at : null,
    ],
  );
}
