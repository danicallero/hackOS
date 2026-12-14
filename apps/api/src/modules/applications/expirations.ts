import { withTransaction } from "../../db/pool.js";

import { auditMany } from "../../lib/audit.js";

import { isScopedEditionClosed } from "../../lib/edition.js";

import { lockRoleGraph } from "../identity/role-authority.js";

import { reconcileTicketAccessMany } from "../logistics/tickets.js";

import { pushTicketVoid, revokeApplicationGrantedRolesMany } from "./internal.js";

import type { ResponseRow } from "./types.js";

// ── expirer (plan/07 §5.2) ────────────────────────────────────────────────────

/**
 * Mark accepted responses whose confirmation window has elapsed as expired,
 * one audit row each. Directly invokable so tests don't wait on BullMQ repeat
 * timing.
 */
export async function expireDueConfirmations(): Promise<{ expired: number }> {
  const voided: { userId: number; passIds: number[] }[] = [];
  const result = await withTransaction(async (client) => {
    // Workers ignore a closed edition and only touch the current one.
    if (await isScopedEditionClosed(client)) return { expired: 0 };
    // Resolve candidates without locking responses, then acquire each owner
    // first. Removal uses user -> application_response ordering; expiring a
    // response must follow that order too or it can race the scrub.
    const { rows: candidates } = await client.query<{ id: number; user_id: number }>(
      `SELECT r.id, r.user_id FROM application_responses r
       JOIN applications a ON a.id = r.application_id
       JOIN users u ON u.id = r.user_id
       WHERE r.status = 'accepted'
         AND a.event_key = current_edition()
         AND r.decision_sent_at IS NOT NULL
         AND r.decision_sent_at + make_interval(hours => a.confirmation_window_hours) < now()
         AND u.account_state = 'active' AND u.anonymized_at IS NULL
         AND u.is_test_account = false
       ORDER BY u.id, r.id`,
    );
    if (candidates.length === 0) return { expired: 0 };
    await lockRoleGraph(client);
    const userIds = [...new Set(candidates.map((candidate) => candidate.user_id))];
    const { rows: users } = await client.query<{ id: number }>(
      `SELECT id FROM users WHERE id = ANY($1::int[]) AND account_state = 'active'
        AND anonymized_at IS NULL ORDER BY id FOR UPDATE SKIP LOCKED`,
      [userIds],
    );
    if (users.length === 0) return { expired: 0 };
    const { rows } = await client.query<ResponseRow>(
      `SELECT r.* FROM application_responses r JOIN applications a ON a.id = r.application_id
       WHERE r.id = ANY($1::int[]) AND r.user_id = ANY($2::int[]) AND r.status = 'accepted'
         AND r.decision_sent_at IS NOT NULL
         AND r.decision_sent_at + make_interval(hours => a.confirmation_window_hours) < clock_timestamp()
       ORDER BY r.user_id, r.id FOR UPDATE OF r`,
      [candidates.map((candidate) => candidate.id), users.map((user) => user.id)],
    );
    if (rows.length === 0) return { expired: 0 };
    await client.query(
      `UPDATE application_responses SET status = 'expired' WHERE id = ANY($1::int[])`,
      [rows.map((row) => row.id)],
    );
    const tokenIds = rows.flatMap((row) =>
      row.confirmation_token_id === null ? [] : [row.confirmation_token_id],
    );
    if (tokenIds.length)
      await client.query(
        `UPDATE email_verification_tokens SET used_at = now() WHERE id = ANY($1::int[]) AND used_at IS NULL`,
        [tokenIds],
      );
    await auditMany(
      client,
      rows.map((row) => ({
        actorId: null,
        entityType: "application_response",
        entityId: row.id,
        action: "expired",
        source: "system",
        before: { status: "accepted" },
        after: { status: "expired" },
      })),
    );
    await revokeApplicationGrantedRolesMany(
      client,
      rows.map((row) => ({ userId: row.user_id, applicationId: row.application_id })),
      null,
    );
    const passIds = await reconcileTicketAccessMany(
      client,
      rows.map((row) => row.user_id),
    );
    if (passIds.length) {
      const passes = await client.query<{ id: number; user_id: number }>(
        `SELECT id, user_id FROM wallet_passes WHERE id = ANY($1::int[])`,
        [passIds],
      );
      const byUser = new Map<number, number[]>();
      for (const pass of passes.rows) {
        const ids = byUser.get(pass.user_id) ?? [];
        ids.push(pass.id);
        byUser.set(pass.user_id, ids);
      }
      for (const [userId, ids] of byUser) voided.push({ userId, passIds: ids });
    }
    return { expired: rows.length };
  });
  for (const { userId, passIds } of voided) await pushTicketVoid(userId, passIds);
  return result;
}
