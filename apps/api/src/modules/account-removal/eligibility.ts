import type pg from "pg";

import type { Queryable } from "../../db/pool.js";

import { audit } from "../../lib/audit.js";
import {
  buildCertaintyWindows,
  DEFAULT_SUSPICIOUS_GAP_MS,
  type PresenceEvent,
} from "../../lib/estimate.js";
import { BadRequestError, ConflictError, NotFoundError } from "../../runtime/errors.js";
import { userResolvesCapabilityRegardlessOfState } from "../access/role-authority.js";
import { matchesCredentialPassword } from "../identity/credential-password.js";

import type {
  AccountRemovalAction,
  AccountRemovalEligibility,
  OperationalSignals,
  PendingAccountRemovalStatus,
  RemovalVenueState,
  UserRemovalRow,
} from "./types.js";

export const VERIFIED_PRESENCE_AUDIT_FIELD = "guaranteed venue-presence time";

/**
 * Only `check_in_logs` proves accreditation. Door, activity and badge rows must not turn a
 * non-accredited account into a permanent audit case.
 */
async function readOperationalSignals(
  client: Queryable,
  userId: number,
): Promise<OperationalSignals> {
  const { rows } = await client.query<{
    accredited: boolean;
    has_integrity_signals: boolean;
  }>(
    `SELECT
       EXISTS (SELECT 1 FROM check_in_logs WHERE user_id = $1) AS accredited,
       (
         EXISTS (SELECT 1 FROM time_logs WHERE user_id = $1)
         OR EXISTS (SELECT 1 FROM activity_logs WHERE user_id = $1)
         OR EXISTS (SELECT 1 FROM users WHERE id = $1 AND badge_id IS NOT NULL)
         OR EXISTS (SELECT 1 FROM badge_id_history WHERE user_id = $1)
       ) AS has_integrity_signals`,
    [userId],
  );
  return {
    accredited: Boolean(rows[0]?.accredited),
    hasIntegritySignals: Boolean(rows[0]?.has_integrity_signals),
  };
}

/**
 * H24 keeps a raw `in` session open for staff reconciliation, but once its certainty window
 * expires it no longer proves presence, so removal may complete.
 */
export async function removalVenueStates(
  client: Queryable,
  userIds: readonly number[],
): Promise<Map<number, RemovalVenueState>> {
  const result = new Map<number, RemovalVenueState>();
  if (!userIds.length) return result;
  const { rows: sessions } = await client.query<{ user_id: number; kind: "in" | "out" }>(
    `SELECT DISTINCT ON (user_id) user_id, kind
       FROM time_logs
      WHERE user_id = ANY($1::int[]) AND kind IN ('in', 'out')
        AND scanned_at <= clock_timestamp()
      ORDER BY user_id, scanned_at DESC, id DESC`,
    [userIds],
  );
  const openIds = sessions.filter((row) => row.kind === "in").map((row) => row.user_id);
  for (const userId of userIds)
    result.set(userId, { open: false, requiresExit: false, expired: false });
  if (!openIds.length) return result;
  const { rows: configRows } = await client.query<{
    now: Date;
    presence_certainty_window_minutes: number | null;
  }>(
    `SELECT clock_timestamp() AS now, presence_certainty_window_minutes
       FROM event_config WHERE id = 1`,
  );
  const now = configRows[0]?.now ?? new Date();
  const gapMs =
    Number(configRows[0]?.presence_certainty_window_minutes ?? DEFAULT_SUSPICIOUS_GAP_MS / 60_000) *
    60_000;
  const { rows: signalRows } = await client.query<{
    user_id: number;
    t: string;
    kind: PresenceEvent["kind"];
  }>(
    `SELECT user_id, extract(epoch FROM scanned_at) * 1000 AS t, kind
       FROM time_logs
      WHERE user_id = ANY($1::int[]) AND kind IN ('in', 'out')
     UNION ALL
     SELECT user_id, extract(epoch FROM logged_at) * 1000 AS t, 'activity' AS kind
       FROM activity_logs
      WHERE user_id = ANY($1::int[])
     ORDER BY user_id, t ASC`,
    [openIds],
  );
  const signals = new Map<number, PresenceEvent[]>();
  for (const row of signalRows) {
    const userSignals = signals.get(row.user_id) ?? [];
    userSignals.push({ t: Number(row.t), kind: row.kind });
    signals.set(row.user_id, userSignals);
  }
  for (const userId of openIds) {
    const windows = buildCertaintyWindows(signals.get(userId) ?? [], now.getTime(), {
      suspiciousGapMs: gapMs,
    });
    const latest = windows[windows.length - 1];
    const expired = latest != null && latest.deadline < now.getTime();
    result.set(userId, { open: true, requiresExit: !expired, expired });
  }
  return result;
}

export async function removalVenueState(
  client: Queryable,
  userId: number,
): Promise<RemovalVenueState> {
  return (await removalVenueStates(client, [userId])).get(userId) as RemovalVenueState;
}

async function eventIsActive(client: Queryable): Promise<boolean> {
  const { rows } = await client.query<{
    current_time: Date;
    event_starts_at: Date | null;
    event_ends_at: Date | null;
  }>(
    `SELECT clock_timestamp() AS current_time, event_starts_at, event_ends_at
       FROM event_config WHERE id = 1`,
  );
  const config = rows[0];
  // A missing event window is not evidence of a live event; this only drives an extra warning.
  if (!config || config.event_starts_at == null || config.event_ends_at == null) return false;
  const now = config.current_time.getTime();
  return now >= config.event_starts_at.getTime() && now <= config.event_ends_at.getTime();
}

/**
 * Accreditation writes check_in_logs first; a badge, door signal or activity without it is an
 * inconsistency, not operational history.
 */
export async function getAccountRemovalEligibility(
  client: Queryable,
  userId: number,
): Promise<AccountRemovalEligibility> {
  const { rows: users } = await client.query<{
    id: number;
    email_verified: boolean;
    is_test_account: boolean;
  }>(`SELECT id, email_verified, is_test_account FROM users WHERE id = $1`, [userId]);
  if (!users[0]) throw new NotFoundError("User not found", { userId });

  const signals = await readOperationalSignals(client, userId);
  const hasOperationalRows = signals.accredited || signals.hasIntegritySignals;
  const venue = hasOperationalRows
    ? await removalVenueState(client, userId)
    : { open: false, requiresExit: false, expired: false };
  const eventActive = hasOperationalRows ? await eventIsActive(client) : false;
  if (signals.accredited) {
    return {
      action: "anonymize",
      reasonCode: "operational_history",
      accessRevoked: true,
      operationalHistoryRetained: true,
      activeEventConsequences: eventActive,
      requiresVenueExit: venue.requiresExit,
      integrityWarning: false,
      securityPinRequired: Boolean(users[0].email_verified),
      reauthenticationRequired: !users[0].email_verified && !users[0].is_test_account,
    };
  }
  return {
    action: "delete",
    reasonCode: signals.hasIntegritySignals
      ? "inconsistent_operational_reference"
      : "fresh_account",
    accessRevoked: true,
    operationalHistoryRetained: false,
    activeEventConsequences: eventActive,
    requiresVenueExit: venue.requiresExit,
    integrityWarning: signals.hasIntegritySignals,
    securityPinRequired: Boolean(users[0].email_verified),
    reauthenticationRequired: !users[0].email_verified && !users[0].is_test_account,
  };
}

export async function loadUserForRemoval(
  client: pg.PoolClient,
  userId: number,
): Promise<UserRemovalRow> {
  const { rows } = await client.query<UserRemovalRow>(
    `SELECT id, email, email_verified, name, surname, dni, is_test_account,
            badge_id, badge_event_key,
            account_state, removal_action,
            removal_requires_exit, removal_expires_at, removal_idempotency_key
       FROM users WHERE id = $1 FOR UPDATE`,
    [userId],
  );
  const user = rows[0];
  if (!user) throw new NotFoundError("User not found", { userId });
  return user;
}

/**
 * An unverified account cannot receive the email PIN. Neither password nor hash may reach
 * idempotency rows, retry jobs, audit or responses. H54.
 */
export async function verifyUnverifiedSelfServicePassword(
  client: pg.PoolClient,
  user: Pick<UserRemovalRow, "email_verified" | "is_test_account" | "id">,
  password: string | undefined,
  allowPasswordless = false,
): Promise<void> {
  if (user.email_verified || user.is_test_account) return;
  if (allowPasswordless) {
    const { rowCount } = await client.query(
      `SELECT 1 FROM accounts
        WHERE user_id = $1 AND provider_id = 'credential' AND password IS NOT NULL`,
      [user.id],
    );
    if (!rowCount) return;
  }
  if (!password) {
    throw new BadRequestError("Re-enter your current password to continue.", {
      code: "removal_reauthentication_required",
    });
  }

  const valid = await matchesCredentialPassword(client, user.id, password);
  if (!valid) {
    throw new BadRequestError("The current password is incorrect.", {
      code: "removal_reauthentication_invalid",
    });
  }
}

/**
 * The deadline is captured once so later sign-ins cannot extend it. The bounded fallback covers
 * admin and legacy calls without a session token.
 */
export async function pendingRecoveryExpiry(
  client: pg.PoolClient,
  userId: number,
  sessionToken?: string | null,
): Promise<Date> {
  const { rows } = await client.query<{ expires_at: Date }>(
    `SELECT COALESCE(
       (
         SELECT expires_at
           FROM sessions
          WHERE user_id = $1 AND token = $2 AND expires_at > clock_timestamp()
       ),
       LEAST(
         COALESCE(
           (
             SELECT min(expires_at)
               FROM sessions
              WHERE user_id = $1 AND expires_at > clock_timestamp()
           ),
           clock_timestamp() + interval '1 hour'
         ),
         clock_timestamp() + interval '1 hour'
       )
     ) AS expires_at`,
    [userId, sessionToken ?? null],
  );
  return rows[0]?.expires_at ?? new Date(Date.now() + 60 * 60 * 1000);
}

export async function removalDeadlineExpired(
  client: Queryable,
  expiresAt: Date | null,
): Promise<boolean> {
  if (!expiresAt) return false;
  const { rows } = await client.query<{ expired: boolean }>(
    `SELECT clock_timestamp() >= $1::timestamptz AS expired`,
    [expiresAt],
  );
  return Boolean(rows[0]?.expired);
}

async function isAwaitingVenueExit(
  client: Queryable,
  userId: number,
  expiresAt: Date,
): Promise<boolean> {
  const venue = await removalVenueState(client, userId);
  return venue.requiresExit && !(await removalDeadlineExpired(client, expiresAt));
}

export async function getPendingAccountRemovalStatus(
  client: Queryable,
  userId: number,
): Promise<PendingAccountRemovalStatus> {
  const { rows } = await client.query<{
    account_state: "active" | "removal_pending";
    removal_action: AccountRemovalAction | null;
    removal_requires_exit: boolean;
    removal_expires_at: Date | null;
  }>(
    `SELECT account_state, removal_action, removal_requires_exit, removal_expires_at
       FROM users
      WHERE id = $1 AND anonymized_at IS NULL`,
    [userId],
  );
  const user = rows[0];
  if (!user) throw new NotFoundError("User not found", { userId });
  if (user.account_state === "active") return { status: "active" };
  if (
    user.removal_action === "anonymize" &&
    user.removal_requires_exit &&
    user.removal_expires_at &&
    (await isAwaitingVenueExit(client, userId, user.removal_expires_at))
  ) {
    return {
      status: "pending_exit",
      action: "anonymize",
      expiresAt: user.removal_expires_at.toISOString(),
      canCancel: true,
    };
  }
  return {
    status: "processing",
    action: user.removal_action ?? "anonymize",
    expiresAt: user.removal_expires_at?.toISOString() ?? null,
    canCancel: false,
  };
}

function assertCancellableRemoval(user: UserRemovalRow): void {
  if (
    user.account_state !== "removal_pending" ||
    user.removal_action !== "anonymize" ||
    !user.removal_requires_exit
  ) {
    throw new ConflictError("This account-removal request can no longer be canceled.", {
      code: "removal_not_cancellable",
    });
  }
}

async function cancellationRaceLost(
  client: pg.PoolClient,
  expiresAt: Date,
): Promise<ConflictError> {
  if (await removalDeadlineExpired(client, expiresAt)) {
    return new ConflictError("The account-removal recovery window has expired.", {
      code: "removal_expired",
    });
  }
  return new ConflictError("This account-removal request can no longer be canceled.", {
    code: "removal_not_cancellable",
  });
}

export async function cancelPendingAccountRemoval(
  client: pg.PoolClient,
  userId: number,
  actorId: number,
): Promise<{ status: "cancelled" }> {
  const user = await loadUserForRemoval(client, userId);
  assertCancellableRemoval(user);
  // Admin-originated requests carry no idempotency marker, and the target must not be able to
  // reverse them.
  if (!user.removal_idempotency_key) {
    throw new ConflictError("This account-removal request was initiated by an administrator.", {
      code: "removal_not_cancellable",
    });
  }
  if (!user.removal_expires_at || (await removalDeadlineExpired(client, user.removal_expires_at))) {
    throw new ConflictError("The account-removal recovery window has expired.", {
      code: "removal_expired",
    });
  }
  const venue = await removalVenueState(client, userId);
  if (!venue.requiresExit) {
    throw new ConflictError("The venue exit has already been recorded.", {
      code: "removal_exit_recorded",
    });
  }

  // The deadline can pass while venue state is read, so the UPDATE rechecks it.
  const restored = await client.query(
    `UPDATE users
        SET account_state = 'active',
            removal_action = NULL,
            removal_requires_exit = false,
            removal_expires_at = NULL,
            removal_started_at = NULL,
            removal_idempotency_key = NULL
      WHERE id = $1
        AND account_state = 'removal_pending'
        AND removal_action = 'anonymize'
        AND removal_requires_exit = true
        AND removal_idempotency_key = $2
        AND removal_expires_at IS NOT NULL
        AND clock_timestamp() < removal_expires_at
      RETURNING id`,
    [userId, user.removal_idempotency_key],
  );
  if (restored.rowCount !== 1) {
    throw await cancellationRaceLost(client, user.removal_expires_at);
  }
  if (user.removal_idempotency_key) {
    await client.query(
      `DELETE FROM idempotency_keys
        WHERE key = $1 AND scope = 'POST /api/me/anonymize removal-complete'`,
      [user.removal_idempotency_key],
    );
  }
  await audit(client, {
    actorId,
    entityType: "user",
    entityId: userId,
    action: "account_removal_cancelled",
    source: "self_service",
  });
  return { status: "cancelled" };
}

export async function userHasWildcardRegardlessOfState(
  client: pg.PoolClient,
  userId: number,
): Promise<boolean> {
  return userResolvesCapabilityRegardlessOfState(client, userId, "*");
}
