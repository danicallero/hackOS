import { Queue } from "bullmq";
import { Redis } from "ioredis";
import { lockRoleGraph, requireEmailFlag, withClientTransaction } from "./superadmin-cli.mjs";

/**
 * Revokes superadmin (system:superadmin) from an EXISTING user account (H8).
 * system:superadmin is CLI-only — it can never be granted or revoked through
 * the HTTP API (apps/api/src/modules/identity/routes/roles.ts refuses it
 * unconditionally, even for a '*'-holding actor) — this script, grant-
 * superadmin.mjs, and create-superadmin.ts are the only way to change it.
 *
 * Refuses to run if it would leave zero active superadmins, mirroring the
 * "at least one wildcard holder" invariant enforced elsewhere
 * (role-authority.ts's assertActiveWildcardHolder) by replicating the same
 * resolved-tri-state-chain query, scoped to system:superadmin specifically
 * and excluding the target user's own membership.
 *
 * Production-safe execution (no tsx/pnpm needed):
 *   node scripts/revoke-superadmin.mjs --email user@example.com
 */

const email = requireEmailFlag();

/** Same queue and job shape as enqueueWalletSync (wallet/wallet-sync-queue.ts, H28). */
async function enqueueWalletInvalidation(passIds) {
  if (passIds.length === 0) return;
  const url = process.env.VALKEY_URL;
  if (!url) {
    throw new Error(
      `Superadmin revoked, but VALKEY_URL is not set: wallet passes ${passIds.join(",")} were voided without notifying devices.`,
    );
  }
  const connection = new Redis(url, { maxRetriesPerRequest: 1, retryStrategy: () => null });
  const queue = new Queue("logistics.wallet-sync", { connection });
  try {
    await queue.add(
      `sync:invalidate:${passIds.join(",")}`,
      { passIds, action: "invalidate" },
      {
        attempts: 5,
        backoff: { type: "exponential", delay: 5_000 },
        removeOnComplete: true,
        removeOnFail: { age: 24 * 60 * 60, count: 1_000 },
      },
    );
  } finally {
    await queue.close();
    connection.disconnect();
  }
}

const { message, voidedPassIds } = await withClientTransaction(async (client) => {
  await lockRoleGraph(client);
  const { rows: users } = await client.query(`SELECT id FROM users WHERE email = $1`, [email]);
  if (!users[0]) {
    throw new Error(`User not found: ${email}`);
  }
  const userId = users[0].id;

  const { rows: roles } = await client.query(
    `SELECT id FROM roles WHERE name = 'system:superadmin' AND deleted_at IS NULL`,
  );
  const role = roles[0];
  if (!role) {
    throw new Error("No system:superadmin role exists.");
  }
  const roleId = role.id;

  const { rows: membership } = await client.query(
    `SELECT 1 FROM user_roles WHERE user_id = $1 AND role_id = $2`,
    [userId, roleId],
  );
  if (membership.length === 0) {
    throw new Error(`User ${email} does not hold system:superadmin.`);
  }

  // At-least-one-active-superadmin guard: resolve every OTHER active user's
  // tri-state chain over system:superadmin's capabilities and require at
  // least one ALLOW to survive after this user's membership is removed.
  const { rows: remaining } = await client.query(
    `WITH candidate AS (
       SELECT ur.user_id, r.position, COALESCE(rc.state, 'inherit') AS state
         FROM user_roles ur
         JOIN roles r ON r.id = ur.role_id
         JOIN users u ON u.id = ur.user_id
         LEFT JOIN role_capabilities rc ON rc.role_id = r.id AND rc.capability = '*'
        WHERE u.account_state = 'active' AND u.anonymized_at IS NULL
          AND r.deleted_at IS NULL
          AND (ur.event_key IS NULL OR ur.event_key = current_edition())
          AND ur.user_id <> $1
     ), resolved AS (
       SELECT DISTINCT ON (user_id) user_id, state
         FROM candidate
        WHERE state <> 'inherit'
        ORDER BY user_id, position DESC
     )
     SELECT 1 FROM resolved WHERE state = 'allow' LIMIT 1`,
    [userId],
  );
  if (remaining.length === 0) {
    throw new Error(
      "Refusing: this would leave zero active superadmins. Grant another account superadmin first.",
    );
  }

  await client.query(`DELETE FROM user_roles WHERE user_id = $1 AND role_id = $2`, [
    userId,
    roleId,
  ]);

  // A CLI role mutation is outside the HTTP reconciliation path. Keep the
  // same live-ticket invariant here: historical `tickets` rows remain for
  // audit, while active ticket wallet passes are voided if this was the
  // user's last event-bearing role.
  const { rows: voided } = await client.query(
    `UPDATE wallet_passes
        SET status = 'voided', last_updated_at = now(),
            update_tag = ((extract(epoch FROM now()) * 1000)::bigint)::text
      WHERE user_id = $1 AND purpose = 'ticket' AND status <> 'voided'
        AND event_key = current_edition()
        AND NOT EXISTS (
          SELECT 1 FROM user_event_access uea WHERE uea.user_id = $1
        )
      RETURNING id`,
    [userId],
  );

  await client.query(
    `INSERT INTO audit_log (actor_id, entity_type, entity_id, action, source, before)
     VALUES ($1::int, 'user', $1::text, 'revoke_superadmin', 'system', $2::jsonb)`,
    [userId, JSON.stringify({ email, capability: "*", roleId })],
  );

  return {
    message: `Revoked superadmin from user #${userId} (${email}) (role #${roleId}).`,
    voidedPassIds: voided.map((row) => row.id).sort((a, b) => a - b),
  };
});
console.log(message);
await enqueueWalletInvalidation(voidedPassIds);
