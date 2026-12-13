import { randomBytes } from "node:crypto";
import type pg from "pg";
import { pool, type Queryable } from "../../db/pool.js";
import { ForbiddenError, NotFoundError } from "../../lib/errors.js";
import { assertFixtureSubjectScope } from "../../lib/fixture-subject-scope.js";
import { hasEventAccess } from "../identity/role.js";
import { lockRoleGraph } from "../identity/role-authority.js";
import { PASS_TYPE_IDENTIFIER, voidTicketPasses, voidTicketPassesMany } from "./wallet-passes.js";

/**
 * Creates the permanent entrance credential for any attendee category. The
 * unique user key makes repeated role transitions safe (plan/07 invariant 7).
 */
export async function issueTicket(client: Queryable, userId: number): Promise<string> {
  // H54: ticket issuance is an identity-bearing credential mutation. The
  // caller may have resolved eligibility earlier, so re-check while sharing
  // the user row lock with account removal immediately before minting.
  const active = await client.query(
    `SELECT 1 FROM users
      WHERE id = $1 AND account_state = 'active' AND anonymized_at IS NULL
      FOR SHARE`,
    [userId],
  );
  if (!active.rows[0]) throw new NotFoundError("User not found");
  if (!(await hasEventAccess(client, userId))) {
    throw new ForbiddenError("This user has no role granting event access", { userId });
  }
  const token = randomBytes(32).toString("base64url");
  const { rows } = await client.query(
    `INSERT INTO tickets (user_id, token) VALUES ($1, $2)
     ON CONFLICT (user_id, event_key) DO NOTHING
     RETURNING token`,
    [userId, token],
  );
  if (rows[0]) return rows[0].token as string;
  const existing = await client.query(
    `SELECT token FROM tickets WHERE user_id = $1 AND event_key = current_edition()`,
    [userId],
  );
  return existing.rows[0].token as string;
}

export interface TicketAccessReconciliation {
  eventAccess: boolean;
  ticketToken: string | null;
  voidedPassIds: number[];
}

/**
 * Reconciles the identity-bearing ticket and its wallet representation with
 * the current role-derived entitlement. Call this after every role assignment
 * or removal that can change a user's access, inside the same transaction.
 * The historical `tickets` row is retained, but live ticket exposure,
 * check-in and wallet passes all follow the returned eventAccess value.
 */
export async function reconcileTicketAccess(
  client: pg.PoolClient,
  userId: number,
): Promise<TicketAccessReconciliation> {
  // Keep this invariant local to the shared reconciliation helper as well as
  // its current call sites: role changes and ticket issuance must serialize
  // before the user row is locked.
  await lockRoleGraph(client);
  const active = await client.query(
    `SELECT 1 FROM users
      WHERE id = $1 AND account_state = 'active' AND anonymized_at IS NULL
      FOR UPDATE`,
    [userId],
  );
  if (!active.rows[0]) throw new NotFoundError("User not found", { userId });

  const eventAccess = await hasEventAccess(client, userId);
  if (!eventAccess) {
    return {
      eventAccess: false,
      ticketToken: null,
      voidedPassIds: await voidTicketPasses(client, userId),
    };
  }

  return {
    eventAccess: true,
    ticketToken: await issueTicket(client, userId),
    voidedPassIds: [],
  };
}

/** Reconcile a role's holders while holding the same graph and user locks as individual reconciliation. */
export async function reconcileTicketAccessMany(
  client: pg.PoolClient,
  userIds: number[],
): Promise<number[]> {
  if (userIds.length === 0) return [];
  const ids = [...new Set(userIds)].sort((a, b) => a - b);
  await lockRoleGraph(client);
  const active = await client.query<{ id: number }>(
    `SELECT id FROM users WHERE id = ANY($1::int[]) AND account_state = 'active'
      AND anonymized_at IS NULL ORDER BY id FOR UPDATE`,
    [ids],
  );
  if (active.rows.length !== ids.length) {
    const found = new Set(active.rows.map((row) => row.id));
    throw new NotFoundError("User not found", { userId: ids.find((id) => !found.has(id)) });
  }
  const access = await client.query<{ user_id: number }>(
    `SELECT user_id FROM user_event_access WHERE user_id = ANY($1::int[])`,
    [ids],
  );
  const allowed = new Set(access.rows.map((row) => row.user_id));
  const withAccess = ids.filter((id) => allowed.has(id));
  if (withAccess.length) {
    await client.query(
      `INSERT INTO tickets (user_id, token)
       SELECT user_id, token FROM unnest($1::int[], $2::text[]) AS t(user_id, token)
       ON CONFLICT (user_id, event_key) DO NOTHING`,
      [withAccess, withAccess.map(() => randomBytes(32).toString("base64url"))],
    );
  }
  const withoutAccess = ids.filter((id) => !allowed.has(id));
  return voidTicketPassesMany(client, withoutAccess);
}

function passSerial(passes: { purpose: string; serial_number: string }[], purpose: string) {
  return passes.find((pass) => pass.purpose === purpose)?.serial_number ?? null;
}

export async function ticketQrPayload(userId: number, actorId?: number) {
  if (actorId != null) await assertFixtureSubjectScope(pool, actorId, userId);
  const [{ rows }, { rows: acceptedRows }, { rows: applePassRows }, eventAccess] =
    await Promise.all([
      pool.query(
        `SELECT u.id,
              CASE WHEN u.badge_event_key = current_edition() THEN u.badge_id END AS badge_id,
              t.token
       FROM users u
       LEFT JOIN tickets t ON t.user_id = u.id AND t.event_key = current_edition()
      WHERE u.id = $1 AND u.account_state = 'active' AND u.anonymized_at IS NULL`,
        [userId],
      ),
      pool.query(
        `SELECT r.id AS response_id, a.name AS application_name,
              (SELECT ro.name
                 FROM application_grants_roles agr
                 JOIN roles ro ON ro.id = agr.role_id AND ro.deleted_at IS NULL
                WHERE agr.application_id = a.id
                ORDER BY ro.position DESC
                LIMIT 1) AS granted_role_name,
              evt.expires_at
         FROM application_responses r
         JOIN applications a ON a.id = r.application_id
         LEFT JOIN email_verification_tokens evt ON evt.id = r.confirmation_token_id
        WHERE r.user_id = $1
          AND r.status = 'accepted'
          AND r.decision_sent_at IS NOT NULL
          AND a.event_key = current_edition()
        ORDER BY r.id DESC`,
        [userId],
      ),
      pool.query(
        `SELECT purpose, serial_number
         FROM wallet_passes
        WHERE user_id = $1 AND platform = 'apple' AND status <> 'voided'
          AND event_key = current_edition()`,
        [userId],
      ),
      hasEventAccess(pool, userId),
    ]);
  const row = rows[0];
  if (!row) throw new NotFoundError("User not found");
  return {
    userId: row.id as number,
    // A `tickets` row is permanent once issued (plan/07 invariant 7), but it
    // only gets served here while the person currently holds event access —
    // otherwise a declined/revoked spot would keep showing a live QR/ticket.
    ticketToken: eventAccess ? (row.token ?? null) : null,
    badgeId: eventAccess ? (row.badge_id ?? null) : null,
    applePassTypeIdentifier: PASS_TYPE_IDENTIFIER,
    // H28: the pass type identifier is shared by every attendee. The serial
    // number is the account-specific identity Wallet needs when more than one
    // hackOS pass is installed on the device.
    applePassSerialNumbers: {
      ticket: eventAccess ? passSerial(applePassRows, "ticket") : null,
      badge: eventAccess ? passSerial(applePassRows, "badge") : null,
    },
    acceptedSpots: acceptedRows.map((accepted) => ({
      responseId: accepted.response_id as number,
      applicationName: accepted.application_name as string,
      grantedRoleName: accepted.granted_role_name ?? null,
      expiresAt: accepted.expires_at ? (accepted.expires_at as Date).toISOString() : null,
    })),
  };
}
