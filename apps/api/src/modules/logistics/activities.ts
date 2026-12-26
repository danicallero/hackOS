import { isMealActivityKind } from "@hackos/shared/activity-kinds";
import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import { EVENTS, SSE_TOPICS } from "@hackos/shared/events";
import { pool, type Queryable, withTransaction } from "../../db/pool.js";
import { broadcastForActiveUser } from "../../lib/active-broadcast.js";
import { audit } from "../../lib/audit.js";
import { isImplausiblyFuture } from "../../lib/clock.js";
import { assertFixtureSubjectScope } from "../../lib/fixture-subject-scope.js";
import { isScannableActivity } from "../../lib/scannable.js";
import { AppError, BadRequestError, ConflictError, NotFoundError } from "../../runtime/errors.js";
import { resolveByTicket } from "./accreditation.js";
import { assertBadgeScanTimestamp, resolveByBadge } from "./badge.js";
import type { PersonCard } from "./cards.js";

interface ScanResult {
  status: number;
  body: {
    registered: boolean;
    firstTime: boolean;
    repeat: boolean;
    timesEaten: number;
    card: PersonCard;
    message?: string;
    error?: { code: string; message: string; details: { code: string } };
  };
}

// H25, H26

interface ScanInput {
  badgeId?: string;
  ticketToken?: string;
  /** H54: the person the operator saw offline; a different badge owner rejects the scan. */
  expectedUserId?: number;
  allowRepeat: boolean;
  /** H25/H26: the serving already happened and nobody confirmed it, so a repeat is recorded and audited as such. */
  takenOffline?: boolean;
  scannedAt?: Date;
  sourceDeviceId?: string;
  sourceScanId?: string;
}

type Db = Queryable;

async function assertScannableActivity(activityId: number): Promise<boolean> {
  const act = await pool.query(
    `SELECT id, category, requires_scan, event_key = current_edition() AS in_current_edition
       FROM activities WHERE id = $1`,
    [activityId],
  );
  if (!act.rows[0]) throw new NotFoundError("Activity not found");
  // A scan only counts in the activity's own edition.
  if (!act.rows[0].in_current_edition) {
    throw new ConflictError("This activity belongs to another edition", { activityId });
  }
  if (!isScannableActivity(act.rows[0])) {
    throw new BadRequestError("Activity is not scannable", { activityId });
  }
  return isMealActivityKind(act.rows[0].category);
}

async function resolveScanSubject(input: ScanInput): Promise<number> {
  if ((input.badgeId == null) === (input.ticketToken == null)) {
    throw new BadRequestError("Provide either a badge or a ticket");
  }
  const userId = input.ticketToken
    ? await resolveByTicket(pool, input.ticketToken)
    : await resolveByBadge(pool, input.badgeId!);
  if (input.expectedUserId != null && input.expectedUserId !== userId) {
    // The offline accreditation this scan relied on did not hold (the badge went to
    // someone else), so the entry is rejected instead of crediting its real owner.
    throw new AppError(409, "badge_owner_mismatch", "This badge belongs to someone else", {
      code: ERROR_REASONS.BADGE_OWNER_MISMATCH,
    });
  }
  if (input.scannedAt && isImplausiblyFuture(input.scannedAt)) {
    throw new BadRequestError("Offline scan timestamp must be in the past", {
      code: ERROR_REASONS.SCAN_TIMESTAMP_IN_FUTURE,
    });
  }
  return userId;
}

interface LockedUser {
  id: number;
  name: string | null;
  surname: string | null;
  food_intolerances: number[] | null;
  food_intolerance_notes: string | null;
  notes: string | null;
  badge_id: string | null;
  badge_assigned_at: Date | null;
}

// Serialize with account removal: the badge was resolved before the transaction, so this locked
// row is authoritative for stale or offline scans. Its filter matches loadPersonCard, so no
// second user read.
async function lockScannedUser(client: Db, userId: number, input: ScanInput): Promise<LockedUser> {
  const activeUser = await client.query<LockedUser>(
    `SELECT id, name, surname, food_intolerances, food_intolerance_notes, notes,
            CASE WHEN badge_event_key = current_edition() THEN badge_id END AS badge_id,
            badge_assigned_at FROM users
      WHERE id = $1 AND account_state = 'active' AND anonymized_at IS NULL
      FOR UPDATE`,
    [userId],
  );
  const lockedUser = activeUser.rows[0];
  if (!lockedUser) throw new NotFoundError("Badge not recognized");
  // A badge rotation can race the earlier resolveByBadge: re-check under the row lock.
  if (input.ticketToken) {
    // H25/H26: revalidate the scanned ticket under the account lock, also on offline replay.
    if ((await resolveByTicket(client, input.ticketToken)) !== userId) {
      throw new NotFoundError("Ticket not recognized");
    }
  } else {
    if (lockedUser.badge_id !== input.badgeId) {
      throw new AppError(409, "badge_revoked", "This badge has been revoked", {
        code: ERROR_REASONS.BADGE_REVOKED,
      });
    }
    assertBadgeScanTimestamp(input.scannedAt, lockedUser.badge_assigned_at);
  }
  return lockedUser;
}

async function cardOf(client: Db, user: LockedUser): Promise<PersonCard> {
  const ids = user.food_intolerances ?? [];
  const labels =
    ids.length > 0
      ? await client.query<{ id: number; label: unknown }>(
          `SELECT id, label FROM food_intolerances WHERE id = ANY($1)`,
          [ids],
        )
      : { rows: [] };
  return {
    userId: user.id,
    name: user.name,
    surname: user.surname,
    intolerances: labels.rows.map((x) => ({ id: x.id, label: x.label })),
    foodIntoleranceNotes: user.food_intolerance_notes,
    notes: user.notes,
  };
}

// One read under the (user, activity) advisory lock, so the replay probe and the count describe
// the same moment.
async function scanState(
  client: Db,
  input: ScanInput,
  userId: number,
  activityId: number,
): Promise<{ replayed: boolean; count: number }> {
  const hasSource = Boolean(input.sourceDeviceId && input.sourceScanId);
  const { rows } = await client.query<{ same_scan: boolean | null; n: number }>(
    `SELECT (SELECT user_id = $1 AND activity_id = $2 FROM activity_logs
              WHERE source_device_id = $3::text AND source_scan_id = $4::text) AS same_scan,
            (SELECT count(*)::int FROM activity_logs
              WHERE user_id = $1 AND activity_id = $2) AS n`,
    [
      userId,
      activityId,
      hasSource ? input.sourceDeviceId : null,
      hasSource ? input.sourceScanId : null,
    ],
  );
  const row = rows[0]!;
  if (row.same_scan === false) throw scanSourceMismatch();
  return { replayed: row.same_scan === true, count: row.n };
}

function scanSourceMismatch(): ConflictError {
  return new ConflictError("This device scan is already recorded for another person or activity", {
    code: ERROR_REASONS.IDEMPOTENCY_PAYLOAD_MISMATCH,
  });
}

async function insertScanLog(
  client: Db,
  actorId: number | null,
  userId: number,
  activityId: number,
  input: ScanInput,
) {
  const inserted = await client.query(
    `INSERT INTO activity_logs
       (user_id, activity_id, logged_by, logged_at, source_device_id, source_scan_id)
     VALUES ($1, $2, $3, COALESCE($4, now()), $5, $6)
     ON CONFLICT (source_device_id, source_scan_id)
     WHERE source_device_id IS NOT NULL AND source_scan_id IS NOT NULL
     DO NOTHING`,
    [
      userId,
      activityId,
      actorId,
      input.scannedAt ?? null,
      input.sourceDeviceId ?? null,
      input.sourceScanId ?? null,
    ],
  );
  // The (user, activity) lock does not cover the same device scan arriving for someone else.
  if (inserted.rowCount === 0) throw scanSourceMismatch();
}

/**
 * H25, H26: everyone has the right to eat, so no entitlement gates meals. Repeat scans are
 * recorded on purpose: the log is an event log, not a one-serving entitlement (#775).
 */
export async function activityScan(
  actorId: number | null,
  activityId: number,
  input: ScanInput,
): Promise<ScanResult> {
  const isMeal = await assertScannableActivity(activityId);
  const userId = await resolveScanSubject(input);

  const result = await withTransaction(async (client): Promise<ScanResult> => {
    // H25
    await client.query(`SELECT pg_advisory_xact_lock($1, $2)`, [userId, activityId]);
    const lockedUser = await lockScannedUser(client, userId, input);
    if (actorId != null) await assertFixtureSubjectScope(client, actorId, userId);

    const card = await cardOf(client, lockedUser);
    const { replayed, count: timesBefore } = await scanState(client, input, userId, activityId);

    if (replayed) {
      return {
        status: 200,
        body: {
          registered: true,
          firstTime: false,
          repeat: timesBefore > 1,
          timesEaten: timesBefore,
          card,
        },
      };
    }

    const firstTime = timesBefore === 0;

    if (!firstTime && !input.allowRepeat && !input.takenOffline) {
      const message = isMeal
        ? "Already served; confirm to register a repetition"
        : "Already registered for this activity; confirm to register a repetition";
      return {
        status: 409,
        body: {
          registered: false,
          firstTime: false,
          repeat: true,
          timesEaten: timesBefore,
          card,
          message,
          error: {
            code: "conflict",
            message,
            details: { code: ERROR_REASONS.SCAN_REPEAT_UNCONFIRMED },
          },
        },
      };
    }

    await insertScanLog(client, actorId, userId, activityId, input);

    if (!firstTime) {
      await audit(client, {
        actorId,
        entityType: isMeal ? "meal" : "activity",
        entityId: userId,
        action: "repeat_override",
        after: {
          activityId,
          timesEaten: timesBefore + 1,
          ...(input.takenOffline ? { takenOffline: true } : {}),
        },
      });
    }

    return {
      status: 200,
      body: {
        registered: true,
        firstTime,
        repeat: !firstTime,
        timesEaten: timesBefore + 1,
        card,
      },
    };
  });

  if (result.status === 200) {
    await broadcastForActiveUser(userId, SSE_TOPICS.LOGISTICS, EVENTS.LOGISTICS_ACTIVITY_SCAN, {
      activityId,
      userId,
      firstTime: result.body.firstTime,
      repeat: result.body.repeat,
      scannedAt: (input.scannedAt ?? new Date()).toISOString(),
    });
  }

  return result;
}
