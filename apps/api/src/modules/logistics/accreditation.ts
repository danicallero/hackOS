import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import { EVENTS, SSE_TOPICS } from "@hackos/shared/events";
import type pg from "pg";
import { pool, withTransaction } from "../../db/pool.js";
import { broadcastForActiveUser } from "../../lib/active-broadcast.js";
import { audit } from "../../lib/audit.js";
import { scannerCredentialDigest } from "../../lib/credential-tombstones.js";
import { isUniqueViolation } from "../../lib/db-errors.js";
import { assertFixtureSubjectScope } from "../../lib/fixture-subject-scope.js";
import { AppError, ConflictError, ForbiddenError, NotFoundError } from "../../runtime/errors.js";
import { assignAttendeeRole, hasEventAccess } from "../access/role.js";
import { lockRoleGraph } from "../access/role-authority.js";
import { reconcileTicketAccess } from "../wallet/tickets.js";
import { voidBadgePasses } from "../wallet/wallet-passes.js";
import { enqueueWalletSync } from "../wallet/wallet-sync-queue.js";
import { claimBadgeCode, pinBadgeAssignmentTime, recordReleasedBadge } from "./badge.js";
import { loadPersonCard } from "./cards.js";

async function assertTicketNotRevoked(
  client: pg.Pool | pg.PoolClient,
  token: string,
): Promise<void> {
  const revoked = await client.query(
    `SELECT 1 FROM scanner_revoked_tickets
      WHERE credential_digest = $1 AND event_key = current_edition()
      LIMIT 1`,
    [scannerCredentialDigest("ticket", token)],
  );
  if (revoked.rows[0]) {
    throw new AppError(409, "ticket_revoked", "This ticket has been revoked", {
      code: ERROR_REASONS.TICKET_REVOKED,
    });
  }
}

export type CheckInMethod = "qr" | "manual" | "nfc";

// H22

export async function resolveByTicket(db: pg.Pool | pg.PoolClient, token: string): Promise<number> {
  await assertTicketNotRevoked(db, token);
  // Ticket editions come from the row: another edition's token is refused clearly, not reported
  // as unknown (H22, multi-edition plan §9).
  const ticket = await db.query(
    `SELECT user_id, event_key = current_edition() AS in_current_edition
       FROM tickets WHERE token = $1`,
    [token],
  );
  if (!ticket.rows[0]) throw new NotFoundError("Ticket not recognized");
  if (!ticket.rows[0].in_current_edition) {
    throw new ConflictError("This ticket belongs to another edition");
  }
  return ticket.rows[0].user_id as number;
}

/** H22 */
export async function lookupByTicket(token: string, actorId?: number) {
  return lookupByUserId(await resolveByTicket(pool, token), actorId);
}

export async function lookupByUserId(userId: number, actorId?: number) {
  // Parallel: sequential round-trips made this card the slowest part of opening a profile.
  const [card, u, confirmed, eventAccess, ticket] = await Promise.all([
    (async () => {
      if (actorId != null) await assertFixtureSubjectScope(pool, actorId, userId);
      return loadPersonCard(pool, userId);
    })(),
    // H22: the badge goes to a physical person, so the card carries DNI, email and shirt size.
    pool.query(
      `SELECT CASE WHEN badge_event_key = current_edition() THEN badge_id END AS badge_id,
              email, dni, shirt_size
         FROM users
        WHERE id = $1 AND account_state = 'active' AND anonymized_at IS NULL`,
      [userId],
    ),
    pool.query(
      `SELECT 1 FROM application_responses ar
         JOIN applications a ON a.id = ar.application_id
        WHERE ar.user_id = $1 AND ar.status = 'confirmed' AND a.event_key = current_edition()
        LIMIT 1`,
      [userId],
    ),
    hasEventAccess(pool, userId),
    hasTicket(userId),
  ]);
  const row = u.rows[0] ?? {};
  const badge = (row.badge_id ?? null) as string | null;
  return {
    ...card,
    email: (row.email ?? null) as string | null,
    dni: (row.dni ?? null) as string | null,
    shirtSize: (row.shirt_size ?? null) as string | null,
    confirmed: confirmed.rows.length > 0,
    hasTicket: eventAccess && ticket,
    // Distinct from `confirmed`: a role can grant access without a confirmed application, and a
    // ticket outlives lost access. Surfaced so staff see it before the check-in is refused.
    hasEventAccess: eventAccess,
    alreadyAccredited: badge != null,
    currentBadge: badge,
  };
}

async function hasTicket(userId: number): Promise<boolean> {
  const ticket = await pool.query(
    `SELECT 1 FROM tickets WHERE user_id = $1 AND event_key = current_edition()`,
    [userId],
  );
  return ticket.rows.length > 0;
}

// H22

/**
 * H22: the scanner waits for this server confirmation; idempotency replays make retries safe.
 */
export async function checkIn(
  actorId: number,
  input: { ticketToken: string; badgeId: string; method: CheckInMethod; assignedAt?: Date },
) {
  await assertTicketNotRevoked(pool, input.ticketToken);
  const userId = await resolveByTicket(pool, input.ticketToken);
  return checkInUser(actorId, {
    userId,
    badgeId: input.badgeId,
    method: input.method,
    assignedAt: input.assignedAt,
  });
}

/** H22/H23: a ticket QR and a badge identify different physical items. */
async function assertNotTicketToken(client: pg.PoolClient, badgeId: string): Promise<void> {
  const ticket = await client.query(
    `SELECT 1
       FROM tickets
      WHERE token = $1
     UNION ALL
     SELECT 1
       FROM scanner_revoked_tickets
      WHERE credential_digest = $2 AND event_key = current_edition()
      LIMIT 1`,
    [badgeId, scannerCredentialDigest("ticket", badgeId)],
  );
  if (ticket.rows.length > 0) {
    throw new ConflictError("A ticket cannot be used as a badge", { badgeId });
  }
}

/** H54/F07: a credential retired with an account is never assigned again. */
async function assertBadgeNotRevoked(client: pg.PoolClient, badgeId: string): Promise<void> {
  const revoked = await client.query(
    `SELECT 1 FROM scanner_revoked_badges
      WHERE credential_digest = $1 AND event_key = current_edition()
      LIMIT 1`,
    [scannerCredentialDigest("badge", badgeId)],
  );
  if (revoked.rows.length > 0) {
    throw new AppError(409, "badge_revoked", "This badge has been revoked", {
      code: ERROR_REASONS.BADGE_REVOKED,
    });
  }
}

async function classifyAttendee(
  client: pg.PoolClient,
  actorId: number,
  userId: number,
  role: "participant" | "mentor",
) {
  const { rows: existingRole } = await client.query(
    `SELECT 1 FROM user_roles
      WHERE user_id = $1 AND (event_key IS NULL OR event_key = current_edition())
     UNION ALL SELECT 1 FROM application_responses ar
       JOIN applications a ON a.id = ar.application_id AND a.event_key = current_edition()
      WHERE ar.user_id = $1 AND ar.status <> 'draft'
     UNION ALL SELECT 1 FROM enterprise_judge_links j
       JOIN enterprises en ON en.id = j.enterprise_id AND en.event_key = current_edition()
      WHERE j.user_id = $1
     UNION ALL SELECT 1 FROM user_effective_capabilities WHERE user_id = $1
     LIMIT 1`,
    [userId],
  );
  if (existingRole.length > 0) {
    throw new ConflictError("Only an unassigned user can be classified during accreditation", {
      userId,
    });
  }
  await assignAttendeeRole(client, userId, role, actorId);
  await reconcileTicketAccess(client, userId);
  await audit(client, {
    actorId,
    entityType: "user",
    entityId: userId,
    action: "attendee_role_set",
    after: { role, source: "accreditation" },
  });
}

async function releaseKeptBadge(
  client: pg.PoolClient,
  userId: number,
  badgeId: string,
  badgeEventKey: string,
) {
  await client.query(`UPDATE users SET badge_id = NULL WHERE id = $1`, [userId]);
  await recordReleasedBadge(client, userId, badgeId, badgeEventKey);
}

async function setUserBadge(client: pg.PoolClient, userId: number, badgeId: string) {
  try {
    await client.query(`UPDATE users SET badge_id = $1 WHERE id = $2`, [badgeId, userId]);
  } catch (err) {
    if (!isUniqueViolation(err)) throw err;
    throw new ConflictError("This badge is in use in this edition", { badgeId });
  }
}

async function findCurrentBadgeHolder(
  client: pg.PoolClient,
  currentBadgeId: string | undefined,
): Promise<number> {
  const r = await client.query(
    `SELECT id FROM users
      WHERE badge_id = $1 AND badge_event_key = current_edition()
        AND account_state = 'active' AND anonymized_at IS NULL`,
    [currentBadgeId],
  );
  if (!r.rows[0]) throw new NotFoundError("No user holds that badge");
  return r.rows[0].id as number;
}

export async function checkInUser(
  actorId: number,
  input: {
    userId: number;
    badgeId: string;
    method: CheckInMethod;
    attendeeRole?: "participant" | "mentor";
    /** H54: when the offline operator assigned the badge; bounded by pinBadgeAssignmentTime. */
    assignedAt?: Date;
  },
) {
  const result = await withTransaction(async (client) => {
    await lockRoleGraph(client);
    const u = await client.query(
      `SELECT id, badge_id, badge_event_key, badge_event_key = current_edition() AS badge_current,
              name, surname
         FROM users
        WHERE id = $1 AND account_state = 'active' AND anonymized_at IS NULL
        FOR UPDATE`,
      [input.userId],
    );
    const user = u.rows[0];
    if (!user) throw new NotFoundError("User not found");
    await assertFixtureSubjectScope(client, actorId, input.userId);
    if (input.attendeeRole)
      await classifyAttendee(client, actorId, input.userId, input.attendeeRole);
    if (user.badge_id && user.badge_current) {
      throw new ConflictError("User already accredited", {
        userId: input.userId,
        currentBadge: user.badge_id,
      });
    }

    // The `tickets` row is permanent (plan/07 invariant 7), so a captured QR never expires: the
    // door is gated on current event access (H43).
    if (!(await hasEventAccess(client, input.userId))) {
      throw new ForbiddenError("This ticket's owner no longer has event access", {
        userId: input.userId,
      });
    }

    await assertNotTicketToken(client, input.badgeId);
    await assertBadgeNotRevoked(client, input.badgeId);

    // A badge kept from a previous edition is released to that edition's
    // history so the person can be accredited again in this one (H22, §9).
    if (user.badge_id && !user.badge_current)
      await releaseKeptBadge(client, input.userId, user.badge_id, user.badge_event_key);
    await claimBadgeCode(
      client,
      actorId,
      input.userId,
      input.badgeId,
      "This badge is in use in this edition",
    );

    await pinBadgeAssignmentTime(client, input.assignedAt, input.badgeId);
    await setUserBadge(client, input.userId, input.badgeId);

    const cin = await client.query(
      `INSERT INTO check_in_logs (user_id, badge_id, check_in_method, staff_id, checked_in_at)
       VALUES ($1, $2, $3, $4, COALESCE($5, now())) RETURNING id, checked_in_at`,
      [input.userId, input.badgeId, input.method, actorId, input.assignedAt ?? null],
    );

    // Event policy: accreditation is also the presence entry signal, never before the common
    // entry instant.
    const automaticPresence = await client.query(
      `INSERT INTO time_logs (user_id, kind, scanned_at, scanned_by, notes)
       SELECT $1, 'in', GREATEST($2::timestamptz, ec.presence_auto_entry_at), $3,
              'Automatic entry from accreditation'
         FROM event_config ec
        WHERE ec.id = 1
          AND ec.presence_auto_entry_at IS NOT NULL
          AND NOT EXISTS (SELECT 1 FROM time_logs WHERE user_id = $1 AND event_key = current_edition())
       RETURNING scanned_at`,
      [input.userId, cin.rows[0].checked_in_at, actorId],
    );

    await audit(client, {
      actorId,
      entityType: "accreditation",
      entityId: input.userId,
      action: "check_in",
      after: { badgeId: input.badgeId, method: input.method },
    });

    return {
      userId: input.userId,
      badgeId: input.badgeId,
      method: input.method,
      checkInLogId: cin.rows[0].id,
      checkedInAt: cin.rows[0].checked_in_at,
      presenceEntryAt: automaticPresence.rows[0]?.scanned_at ?? null,
      name: user.name,
      surname: user.surname,
    };
  });
  await broadcastForActiveUser(
    result.userId,
    SSE_TOPICS.LOGISTICS,
    EVENTS.LOGISTICS_ACCREDITED,
    result,
  );
  // H28: the wallet screen only refetches on this event.
  await broadcastForActiveUser(
    result.userId,
    `${SSE_TOPICS.USER_PREFIX}${result.userId}`,
    EVENTS.LOGISTICS_WALLET_PASS_UPDATED,
    {
      purpose: "badge",
      status: "assigned",
    },
  );
  return result;
}

// H23

/**
 * H23/H28: the old code stays in history so later scans of it read as revoked; badge passes are
 * voided.
 */
export async function rotateBadge(
  actorId: number,
  input: {
    userId?: number;
    currentBadgeId?: string;
    newBadgeId: string;
    reason?: string;
    assignedAt?: Date;
  },
) {
  let voidedPassIds: number[] = [];
  const result = await withTransaction(async (client) => {
    const userId = input.userId ?? (await findCurrentBadgeHolder(client, input.currentBadgeId));

    const u = await client.query(
      `SELECT id, badge_id, badge_event_key, badge_event_key = current_edition() AS badge_current,
              badge_assigned_at
         FROM users
        WHERE id = $1 AND account_state = 'active' AND anonymized_at IS NULL
        FOR UPDATE`,
      [userId],
    );
    if (!u.rows[0]) throw new NotFoundError("User not found");
    const user = u.rows[0];
    // H23
    let oldBadge = user.badge_id as string | null;
    await assertFixtureSubjectScope(client, actorId, userId);
    // H23: checked under the row lock, so only one rotation of a badge wins.
    if (
      input.currentBadgeId != null &&
      (!user.badge_current || oldBadge !== input.currentBadgeId)
    ) {
      throw new ConflictError("This badge is no longer assigned to this person", {
        userId,
        currentBadgeId: input.currentBadgeId,
      });
    }
    if (oldBadge && !user.badge_current) {
      await releaseKeptBadge(client, userId, oldBadge, user.badge_event_key);
      oldBadge = null;
    }

    await assertNotTicketToken(client, input.newBadgeId);
    await assertBadgeNotRevoked(client, input.newBadgeId);

    await claimBadgeCode(
      client,
      actorId,
      userId,
      input.newBadgeId,
      "This badge is in use in this edition",
    );

    await pinBadgeAssignmentTime(
      client,
      input.assignedAt,
      input.newBadgeId,
      user.badge_assigned_at as Date | null,
    );
    await setUserBadge(client, userId, input.newBadgeId);
    if (oldBadge && oldBadge !== input.newBadgeId) {
      await recordReleasedBadge(client, userId, oldBadge, user.badge_event_key as string);
    }

    // H28: voided passes are pushed to devices after commit.
    voidedPassIds = await voidBadgePasses(client, userId);

    await audit(client, {
      actorId,
      entityType: "badge",
      entityId: userId,
      action: "rotate",
      before: { badge_id: oldBadge },
      after: { badge_id: input.newBadgeId },
      reason: input.reason,
    });

    return {
      userId,
      oldBadge,
      newBadge: input.newBadgeId,
      voidedPasses: voidedPassIds.length,
    };
  });
  await broadcastForActiveUser(
    result.userId,
    SSE_TOPICS.LOGISTICS,
    EVENTS.LOGISTICS_BADGE_ROTATED,
    result,
  );
  await broadcastForActiveUser(
    result.userId,
    `${SSE_TOPICS.USER_PREFIX}${result.userId}`,
    EVENTS.LOGISTICS_WALLET_PASS_UPDATED,
    {
      purpose: "badge",
      status: "voided",
    },
  );
  await enqueueWalletSync(voidedPassIds);
  return result;
}

/** H23 */
export async function removeBadge(actorId: number, input: { userId: number; reason?: string }) {
  let voidedPassIds: number[] = [];
  const result = await withTransaction(async (client) => {
    const found = await client.query(
      `SELECT badge_id, badge_event_key, badge_event_key = current_edition() AS badge_current
         FROM users
        WHERE id = $1 AND account_state = 'active' AND anonymized_at IS NULL
        FOR UPDATE`,
      [input.userId],
    );
    if (!found.rows[0]) throw new NotFoundError("User not found");
    await assertFixtureSubjectScope(client, actorId, input.userId);
    const oldBadge = (found.rows[0].badge_current ? (found.rows[0].badge_id ?? null) : null) as
      | string
      | null;
    if (!oldBadge) throw new ConflictError("User has no active badge", { userId: input.userId });
    await client.query(`UPDATE users SET badge_id = NULL WHERE id = $1`, [input.userId]);
    await recordReleasedBadge(
      client,
      input.userId,
      oldBadge,
      found.rows[0].badge_event_key as string,
    );
    voidedPassIds = await voidBadgePasses(client, input.userId);
    await audit(client, {
      actorId,
      entityType: "badge",
      entityId: input.userId,
      action: "remove",
      before: { badge_id: oldBadge },
      after: { badge_id: null },
      reason: input.reason,
    });
    return { userId: input.userId, oldBadge, voidedPasses: voidedPassIds.length };
  });
  await broadcastForActiveUser(
    result.userId,
    SSE_TOPICS.LOGISTICS,
    EVENTS.LOGISTICS_BADGE_ROTATED,
    result,
  );
  await broadcastForActiveUser(
    result.userId,
    `${SSE_TOPICS.USER_PREFIX}${result.userId}`,
    EVENTS.LOGISTICS_WALLET_PASS_UPDATED,
    {
      purpose: "badge",
      status: "voided",
    },
  );
  await enqueueWalletSync(voidedPassIds);
  return result;
}
