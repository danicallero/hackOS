import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import { EVENTS, SSE_TOPICS } from "@hackos/shared/events";
import { pool, type Queryable, withTransaction } from "../../db/pool.js";
import { audit } from "../../lib/audit.js";
import { isImplausiblyFuture } from "../../lib/clock.js";
import { AppError, BadRequestError, ConflictError, NotFoundError } from "../../lib/errors.js";
import {
  assertFixtureSubjectScope,
  fixtureReadFilter,
  isSyntheticOperator,
} from "../../lib/fixture-subject-scope.js";
import { type AccountRemovalAction, runAccountRemoval } from "../identity/removal.js";
import { broadcastForActiveUser } from "./active-broadcast.js";
import { assertBadgeScanTimestamp, resolveByBadge } from "./badge.js";
import { loadPersonCard } from "./cards.js";
import {
  buildCertaintyWindows,
  buildPresenceBreakdown,
  buildPresenceIntervals,
  DEFAULT_SUSPICIOUS_GAP_MS,
  guaranteedPresenceMs,
  isPresentAt,
  type PresenceBreakdownEntry,
  type PresenceEvent,
  totalPresenceMs,
} from "./estimate.js";
import { scannableActivitySql, scannableCategoriesParam } from "./scannable.js";

const MS_PER_HOUR = 3_600_000;
// Advisory-lock namespace for presence writes; -1 can't collide with a real
// activityId (see activities.ts's per-(user, activity) lock).
const PRESENCE_LOCK_NS = -1;

type PendingDoorRemoval = {
  action: AccountRemovalAction;
  startedAt: Date;
};

type LockedDoorParticipant = {
  badgeId: string | null;
  badgeAssignedAt: Date | null;
  pendingRemoval: PendingDoorRemoval | null;
};

/** PostgreSQL timestamps presence signals, so live cutoffs must use its clock too. */
async function databaseNow(client: Queryable = pool): Promise<Date> {
  const { rows } = await client.query(`SELECT clock_timestamp() AS now`);
  return rows[0].now as Date;
}

/**
 * Presence writes must serialize with H54 account closure.  The lock is
 * deliberately on the user row, not just on a badge or advisory key: an
 * offline/stale scanner may have resolved the badge before anonymization
 * started.
 */
async function lockActiveParticipant(client: Queryable, userId: number): Promise<void> {
  const { rows } = await client.query(
    `SELECT id FROM users
      WHERE id = $1 AND account_state = 'active' AND anonymized_at IS NULL
      FOR UPDATE`,
    [userId],
  );
  if (!rows[0]) throw new NotFoundError("Participant is no longer active");
}

async function lockDoorParticipant(
  client: Queryable,
  userId: number,
  kind: "in" | "out",
): Promise<LockedDoorParticipant> {
  const { rows } = await client.query<{
    id: number;
    badge_id: string | null;
    badge_assigned_at: Date | null;
    account_state: "active" | "removal_pending";
    removal_action: string | null;
    removal_requires_exit: boolean;
    removal_started_at: Date | null;
  }>(
    `SELECT id,
            CASE WHEN badge_event_key = current_edition() THEN badge_id END AS badge_id,
            badge_assigned_at, account_state, removal_action,
            removal_requires_exit, removal_started_at
       FROM users
      WHERE id = $1 AND anonymized_at IS NULL
        AND (
          account_state = 'active'
          OR ($2::text = 'out'
              AND account_state = 'removal_pending'
              AND removal_requires_exit = true)
        )
      FOR UPDATE`,
    [userId, kind],
  );
  const user = rows[0];
  if (!user) throw new NotFoundError("Participant is no longer active");
  if (user.account_state !== "removal_pending") {
    return {
      badgeId: user.badge_id,
      badgeAssignedAt: user.badge_assigned_at,
      pendingRemoval: null,
    };
  }
  if (user.removal_action !== "delete" && user.removal_action !== "anonymize") {
    throw new ConflictError("This account-removal request is missing its action.");
  }
  if (!user.removal_started_at) {
    throw new ConflictError("This account-removal request is missing its start time.");
  }
  return {
    badgeId: user.badge_id,
    badgeAssignedAt: user.badge_assigned_at,
    pendingRemoval: { action: user.removal_action, startedAt: user.removal_started_at },
  };
}

function assertPendingExitTimestamp(scannedAt: Date, startedAt: Date): void {
  if (scannedAt.getTime() < startedAt.getTime()) {
    throw new ConflictError("The exit must be recorded after account removal was requested.", {
      code: "pending_exit_before_removal",
    });
  }
}

async function completePendingRemoval(userId: number, action: AccountRemovalAction): Promise<void> {
  try {
    await runAccountRemoval({
      targetId: userId,
      actorId: null,
      source: "presence_exit_completion",
      requestedAction: action,
    });
  } catch (err) {
    // The exit is already committed and the account stays removal_pending; the
    // event-end closer picks it up again (H54).
    console.error("[account-removal] finalization after exit failed", err);
  }
}

async function certaintyWindowMs(): Promise<number> {
  const { rows } = await pool.query(
    `SELECT presence_certainty_window_minutes FROM event_config WHERE id = 1`,
  );
  return (
    Number(rows[0]?.presence_certainty_window_minutes ?? DEFAULT_SUSPICIOUS_GAP_MS / 60_000) *
    60_000
  );
}

// ── H24: raw session ground truth — never inferred, only closed by a real `out` ──

/**
 * Whether `userId`'s door session is open as of `asOf` (default: now) — i.e.
 * their most recent door scan at or before `asOf` is an `in` with no `out`
 * after it. This is ground truth, not an estimate: it stays true until an
 * `out` is recorded — live, backdated/manual, or the single automatic one the
 * event-end closer inserts at event_ends_at (presence-closer.ts).
 */
async function openSessionAsOf(
  client: Queryable,
  userId: number,
  asOf: Date,
): Promise<{ open: boolean; since: Date | null }> {
  const { rows } = await client.query(
    `SELECT kind, scanned_at FROM time_logs
      WHERE user_id = $1 AND kind IN ('in', 'out') AND scanned_at <= $2
        AND event_key = current_edition()
      ORDER BY scanned_at DESC, id DESC LIMIT 1`,
    [userId, asOf],
  );
  const last = rows[0] as { kind: "in" | "out"; scanned_at: Date } | undefined;
  return { open: last?.kind === "in", since: last?.kind === "in" ? last.scanned_at : null };
}

// ── H24: badge lookup — person card + current presence status ─────────────

/**
 * Resolve a scanned badge to the door operator's person card: the estimated
 * likelihood they're currently inside (`present`), plus the raw ground-truth
 * session state (`openSince`) so staff can tell whether an `in` scan will be
 * accepted or needs reconciliation first — mirrors the accreditation lookup
 * UX. Never a mutation.
 */
export async function presenceLookup(badgeId: string, actorId: number | null) {
  const userId = await resolveByBadge(pool, badgeId, { allowPendingExit: true });
  if (actorId != null) await assertFixtureSubjectScope(pool, actorId, userId);
  const card = await loadPersonCard(pool, userId, {
    allowPendingExit: true,
    includePendingExitMarker: true,
  });
  const events = (await loadEvents(userId)).get(userId) ?? [];
  const now = await databaseNow();
  const session = await openSessionAsOf(pool, userId, now);
  const suspiciousGapMs = await certaintyWindowMs();
  const { userId: _userId, pendingExit, ...sanitizedCard } = card;
  return {
    ...(pendingExit ? sanitizedCard : { userId: _userId, ...sanitizedCard }),
    badgeId,
    ...(pendingExit ? { pendingExit: true } : {}),
    // Pending-exit rows are intentionally omitted from normal event reads, so
    // for them the raw open door session is the only state.
    present: pendingExit ? session.open : isPresentAt(events, now.getTime(), { suspiciousGapMs }),
    openSince: session.since?.toISOString() ?? null,
  };
}

// ── H24: door scan (in/out), optional backdated manual entry ──────────────

// Resolve live scan time after taking the lock. clock_timestamp(), unlike
// transaction-stable now(), cannot predate a scan whose transaction just
// released the same lock.
async function resolveScanTime(client: Queryable, manualAt: Date | undefined): Promise<Date> {
  const dbNow = await databaseNow(client);
  const scannedAt = manualAt ?? dbNow;
  if (manualAt && isImplausiblyFuture(scannedAt, dbNow.getTime())) {
    throw new BadRequestError("Backdated scan must be in the past");
  }
  return scannedAt;
}

// A real earlier door scan supersedes an accreditation-created future
// entry, avoiding two consecutive `in` signals for the same person.
async function supersedeAutomaticEntry(client: Queryable, userId: number, scannedAt: Date) {
  await client.query(
    `DELETE FROM time_logs
      WHERE user_id = $1 AND scanned_at > $2
        AND event_key = current_edition()
        AND notes = 'Automatic entry from accreditation'`,
    [userId, scannedAt],
  );
}

function assertSessionAllowsScan(
  kind: "in" | "out",
  session: { open: boolean; since?: Date | null },
  userId: number,
) {
  if (kind === "in" && session.open) {
    throw new ConflictError(
      "This person already has an open presence session; close it with a manual exit before recording a new entry.",
      { userId, openSince: session.since?.toISOString() ?? null },
    );
  }
  if (kind === "out" && !session.open) {
    throw new ConflictError("This person has no open presence session to close.", { userId });
  }
}

/**
 * Record a door in/out (H24). `scannedAt` in the past allows a manual
 * backdated entry (e.g. logged after a Wi-Fi outage, or to close a stale
 * session before re-admitting the same person), audited as manual.
 *
 * Enforces the session invariant at write time: an `in` is rejected while a
 * session is already open, and an `out` is rejected when there's nothing
 * open to close. During the event the system never closes a session on its
 * own — if a scan is rejected, staff must first record the missing `out`
 * (backdated if needed) via this same endpoint. The one exception is the
 * event-end closer (presence-closer.ts), which force-closes whatever is
 * still open once event_ends_at passes.
 */
export async function presenceScan(
  actorId: number,
  input: { badgeId: string; kind: "in" | "out"; scannedAt?: Date },
) {
  const userId = await resolveByBadge(pool, input.badgeId, {
    allowPendingExit: input.kind === "out",
  });
  const manual = input.scannedAt != null;

  const result = await withTransaction(async (client) => {
    // Serialize concurrent scans for the same person (H24 concurrency).
    await client.query(`SELECT pg_advisory_xact_lock($1, $2)`, [PRESENCE_LOCK_NS, userId]);
    const lockedParticipant = await lockDoorParticipant(client, userId, input.kind);
    if (lockedParticipant.badgeId !== input.badgeId) {
      throw new AppError(409, "badge_revoked", "This badge has been revoked", {
        code: ERROR_REASONS.BADGE_REVOKED,
      });
    }
    assertBadgeScanTimestamp(input.scannedAt, lockedParticipant.badgeAssignedAt);
    const pendingDoorRemoval = lockedParticipant.pendingRemoval;
    await assertFixtureSubjectScope(client, actorId, userId);
    const pendingRemovalAction = pendingDoorRemoval?.action ?? null;

    const scannedAt = await resolveScanTime(client, input.scannedAt);
    if (pendingDoorRemoval) {
      assertPendingExitTimestamp(scannedAt, pendingDoorRemoval.startedAt);
    }
    if (input.kind === "in") await supersedeAutomaticEntry(client, userId, scannedAt);
    assertSessionAllowsScan(input.kind, await openSessionAsOf(client, userId, scannedAt), userId);

    const r = await client.query(
      `INSERT INTO time_logs (user_id, kind, scanned_at, scanned_by)
       VALUES ($1, $2, $3, $4) RETURNING id, scanned_at`,
      [userId, input.kind, scannedAt, actorId],
    );
    if (manual) {
      await audit(client, {
        actorId,
        entityType: "presence",
        entityId: userId,
        action: "manual_time_log",
        after: { kind: input.kind, scannedAt },
        source: "admin",
      });
    }
    return {
      logged: true,
      timeLogId: r.rows[0].id,
      userId,
      kind: input.kind,
      scannedAt: r.rows[0].scanned_at,
      manual,
      pendingRemovalAction,
    };
  });
  if (result.pendingRemovalAction && result.kind === "out") {
    await completePendingRemoval(result.userId, result.pendingRemovalAction);
  }
  // The scanner's idempotency response is persisted after this function
  // returns. Once a pending participant has exited, do not let that response
  // become another identity-bearing copy of the user id. The user row and raw
  // time log are removed by completePendingRemoval; the scanner only needs a
  // successful, identity-free acknowledgment.
  const publicResult =
    result.pendingRemovalAction && result.kind === "out"
      ? {
          logged: result.logged,
          kind: result.kind,
          scannedAt: result.scannedAt,
          manual: result.manual,
        }
      : (() => {
          const { pendingRemovalAction: _ignored, ...rest } = result;
          void _ignored;
          return rest;
        })();
  await broadcastForActiveUser(
    result.userId,
    SSE_TOPICS.LOGISTICS,
    EVENTS.LOGISTICS_PRESENCE_SCAN,
    publicResult,
  );
  return publicResult;
}

// ── H24: staff reconciliation — open sessions with no recent signal ───────

/**
 * Everyone with a currently open door session (an `in` with no `out` yet),
 * newest-signal-last so staff can find the ones that have gone quiet. `stale`
 * flags sessions with no supporting signal (door or activity) for longer
 * than the suspicious-gap window — i.e. the system's estimate no longer
 * finds it plausible the person is still on site — but the session stays
 * genuinely open until staff record a real `out`, or until the event-end
 * closer force-closes it at event_ends_at (presence-closer.ts).
 */
export async function openSessions(opts: { actorId: number | null; at?: number }) {
  const { actorId, at } = opts;
  const now = at ?? (await databaseNow()).getTime();
  const windowMs = await certaintyWindowMs();
  const fixtureFilter = await fixtureReadFilter(pool, actorId ?? undefined, "u");
  const { rows } = await pool.query(
    `SELECT tl.id AS session_id, tl.user_id, tl.scanned_at AS since, u.name, u.surname, u.account_state,
            GREATEST(tl.scanned_at, COALESCE(la.last_activity, tl.scanned_at)) AS last_signal
       FROM (
         SELECT DISTINCT ON (user_id) id, user_id, kind, scanned_at
           FROM time_logs
      WHERE scanned_at <= now() AND kind IN ('in', 'out') AND event_key = current_edition()
          ORDER BY user_id, scanned_at DESC, id DESC
       ) tl
       JOIN users u ON u.id = tl.user_id
       LEFT JOIN LATERAL (
         SELECT max(signal_at) AS last_activity FROM (
           SELECT al.logged_at AS signal_at FROM activity_logs al
             JOIN activities a ON a.id = al.activity_id AND a.event_key = current_edition()
            WHERE al.user_id = tl.user_id AND al.logged_at >= tl.scanned_at
           UNION ALL
           SELECT hc.resolved_at FROM (${HELP_CHECKPOINTS_SQL}) hc
            WHERE hc.user_id = tl.user_id AND hc.resolved_at >= tl.scanned_at
         ) s
       ) la ON true
      WHERE tl.kind = 'in'
        AND (
          u.account_state = 'active'
          OR (u.account_state = 'removal_pending' AND u.removal_requires_exit = true)
        )
        AND u.anonymized_at IS NULL${fixtureFilter}
      ORDER BY last_signal ASC, tl.user_id`,
  );
  return (
    rows as {
      session_id: number;
      user_id: number;
      since: Date;
      name: string | null;
      surname: string | null;
      account_state: "active" | "removal_pending";
      last_signal: Date;
    }[]
  ).map((r) => {
    const staleMs = now - r.last_signal.getTime();
    return {
      // This is the latest time-log row, not a user identity. It keeps
      // identity-free pending rows stable and distinct in clients.
      sessionId: r.session_id,
      ...(r.account_state === "removal_pending" ? {} : { userId: r.user_id }),
      name: r.name,
      surname: r.surname,
      since: r.since.toISOString(),
      lastSignal: r.last_signal.toISOString(),
      stale: staleMs > windowMs,
      ...(r.account_state === "removal_pending" ? { pendingExit: true } : {}),
    };
  });
}

/**
 * Every person whose history holds two entries with nothing in between (H24),
 * the same pair `presenceTimeline` reports per person, so staff can find the
 * ones to repair without opening each timeline.
 */
export async function presenceConflicts(opts: { actorId: number | null }) {
  const fixtureFilter = await fixtureReadFilter(pool, opts.actorId ?? undefined, "u");
  const { rows } = await pool.query(
    `WITH signals AS (
       SELECT user_id, id, kind, scanned_at AS occurred_at
         FROM time_logs
        WHERE event_key = current_edition()
       UNION ALL
       SELECT al.user_id, al.id, 'activity', al.logged_at
         FROM activity_logs al
         JOIN activities a ON a.id = al.activity_id AND a.event_key = current_edition()
     ), ordered AS (
       SELECT user_id, id, kind, occurred_at,
              lag(id) OVER w AS previous_id,
              lag(kind) OVER w AS previous_kind,
              lag(occurred_at) OVER w AS previous_at
         FROM signals
       WINDOW w AS (PARTITION BY user_id ORDER BY occurred_at, id)
     )
     SELECT o.user_id, o.previous_id, o.id, o.previous_at, o.occurred_at, u.name, u.surname
       FROM ordered o
       JOIN users u ON u.id = o.user_id
      WHERE o.kind = 'in' AND o.previous_kind = 'in'
        AND u.account_state = 'active' AND u.anonymized_at IS NULL${fixtureFilter}
      ORDER BY o.occurred_at DESC, o.id DESC`,
  );
  return (
    rows as {
      user_id: number;
      previous_id: number;
      id: number;
      previous_at: Date;
      occurred_at: Date;
      name: string | null;
      surname: string | null;
    }[]
  ).map((r) => ({
    userId: r.user_id,
    name: r.name,
    surname: r.surname,
    firstLogId: r.previous_id,
    secondLogId: r.id,
    from: r.previous_at.toISOString(),
    to: r.occurred_at.toISOString(),
  }));
}

// ── presence estimation reads (H24) ───────────────────────────────────────

/**
 * H66: a help request resolved (never canceled) is an in-person checkpoint at
 * `resolved_at` for the helper who claimed it and the person who asked. It is
 * a third presence source next to door scans and activity scans (see
 * `PresenceEvent` kind `help`): it can secure a window a door entry opened but
 * never opens presence by itself.
 */
const HELP_CHECKPOINTS_SQL = `
  SELECT requester_id AS user_id, id, resolved_at FROM help_requests
   WHERE status = 'resolved' AND resolved_at IS NOT NULL AND requester_id IS NOT NULL
     AND event_key = current_edition()
  UNION ALL
  SELECT claimed_by, id, resolved_at FROM help_requests
   WHERE status = 'resolved' AND resolved_at IS NOT NULL AND claimed_by IS NOT NULL
     AND event_key = current_edition()`;

const TEST_ACCOUNT_FILTERS = {
  real: " AND u.is_test_account = false",
  synthetic: " AND u.is_test_account = true",
  all: "",
} as const;

/**
 * Load raw presence signals (door in/out + activity scans) grouped per user.
 * Passing a single userId or a userIds array scopes the query accordingly;
 * omitted, every active participant's signals are loaded (bulk endpoints).
 */
async function loadEvents(
  userIds?: number | number[],
  options: { accountScope?: "real" | "synthetic" | "all" } = {},
): Promise<Map<number, PresenceEvent[]>> {
  const scoped = userIds != null;
  const testAccountFilter = TEST_ACCOUNT_FILTERS[options.accountScope ?? "all"];
  const idCondition = Array.isArray(userIds) ? "= ANY($1)" : "= $1";
  const activeUserExists = (alias: string) =>
    `EXISTS (SELECT 1 FROM users u WHERE u.id = ${alias}.user_id
          AND u.account_state = 'active' AND u.anonymized_at IS NULL${testAccountFilter})`;
  // Help checkpoints are already non-null per user by construction.
  const signalFilter = (alias: string, nullGuard = true) => {
    if (scoped) return `WHERE ${alias}.user_id ${idCondition} AND ${activeUserExists(alias)}`;
    const guard = nullGuard ? `${alias}.user_id IS NOT NULL AND ` : "";
    return `WHERE ${guard}${activeUserExists(alias)}`;
  };
  const timeFilter = signalFilter("tl");
  const activityFilter = signalFilter("al");
  const helpFilter = signalFilter("hc", false);
  const params = scoped ? [userIds] : [];
  const { rows } = await pool.query(
    `SELECT tl.user_id, extract(epoch from tl.scanned_at) * 1000 AS t, tl.kind,
            NULL::text AS activity_name
       FROM time_logs tl ${timeFilter} AND tl.kind IN ('in', 'out')
        AND tl.event_key = current_edition()
     UNION ALL
     SELECT al.user_id, extract(epoch from al.logged_at) * 1000 AS t, 'activity' AS kind,
            a.name AS activity_name
       FROM activity_logs al
       JOIN activities a ON a.id = al.activity_id AND a.event_key = current_edition()
       ${activityFilter}
     UNION ALL
     SELECT hc.user_id, extract(epoch from hc.resolved_at) * 1000 AS t, 'help' AS kind,
            NULL::text AS activity_name
       FROM (${HELP_CHECKPOINTS_SQL}) hc ${helpFilter}`,
    params,
  );

  const map = new Map<number, PresenceEvent[]>();
  for (const row of rows as {
    user_id: number;
    t: string;
    kind: PresenceEvent["kind"];
    activity_name: string | null;
  }[]) {
    const arr = map.get(row.user_id) ?? [];
    arr.push({
      t: Number(row.t),
      kind: row.kind,
      ...(row.activity_name != null ? { activityName: row.activity_name } : {}),
    });
    map.set(row.user_id, arr);
  }
  return map;
}

/** No actor (system caller) reads the real partition; a synthetic operator reads the synthetic one (H54). */
async function isSyntheticActor(actorId: number | null): Promise<boolean> {
  return actorId != null && (await isSyntheticOperator(pool, actorId));
}

/** H24/H27: how many people are estimated to be in the venue right now. */
export async function occupancyEstimate(opts: { actorId: number | null; cutoff?: number }) {
  const at = opts.cutoff ?? (await databaseNow()).getTime();
  const map = await loadEvents(undefined, {
    accountScope: (await isSyntheticActor(opts.actorId)) ? "synthetic" : "real",
  });
  const suspiciousGapMs = await certaintyWindowMs();
  const present: number[] = [];
  for (const [userId, events] of map) {
    if (isPresentAt(events, at, { suspiciousGapMs })) present.push(userId);
  }
  present.sort((a, b) => a - b);
  return { at: new Date(at).toISOString(), presentCount: present.length, present };
}

/** H24: estimated attendance hours for one user (e.g. university-credit minimum). */
export async function userHours(
  userId: number,
  opts: { actorId: number | null; cutoff?: number; verifiedOnly?: boolean },
) {
  if (opts.actorId != null) await assertFixtureSubjectScope(pool, opts.actorId, userId);
  const now = opts.cutoff ?? (await databaseNow()).getTime();
  const events = (await loadEvents(userId)).get(userId) ?? [];
  const suspiciousGapMs = await certaintyWindowMs();
  const intervals = buildPresenceIntervals(events, now, { suspiciousGapMs });
  return {
    userId,
    hours: round2(
      (opts.verifiedOnly ? guaranteedPresenceMs : totalPresenceMs)(events, now, {
        suspiciousGapMs,
      }) / MS_PER_HOUR,
    ),
    intervals: intervals.map((i) => ({
      start: new Date(i.start).toISOString(),
      end: new Date(i.end).toISOString(),
      confirmed: i.confirmed,
    })),
  };
}

interface RosterPerson {
  name: string | null;
  surname: string | null;
  dni: string | null;
}

/** Active people in the caller's account partition (H54), keyed by user id. */
async function loadRoster(
  userIds: number[],
  actorId: number | null,
  syntheticOperator: boolean,
): Promise<Map<number, RosterPerson>> {
  const fixtureFilter = await fixtureReadFilter(pool, actorId ?? undefined, "u");
  const { rows } = await pool.query(
    `SELECT u.id, u.name, u.surname, u.dni FROM users u
      WHERE u.id = ANY($1) AND u.account_state = 'active' AND u.anonymized_at IS NULL
        ${syntheticOperator ? fixtureFilter : "AND u.is_test_account = false"}`,
    [userIds],
  );
  return new Map(
    (rows as (RosterPerson & { id: number })[]).map((p) => [
      p.id,
      { name: p.name, surname: p.surname, dni: p.dni },
    ]),
  );
}

/** H24: estimated hours for every user with presence signals (bulk, admin display). */
export async function allHours(opts: {
  actorId: number | null;
  cutoff?: number;
  verifiedOnly?: boolean;
}) {
  const { actorId } = opts;
  const now = opts.cutoff ?? (await databaseNow()).getTime();
  const syntheticOperator = await isSyntheticActor(actorId);
  const map = await loadEvents(undefined, {
    accountScope: syntheticOperator ? "synthetic" : "real",
  });
  const suspiciousGapMs = await certaintyWindowMs();
  const userIds = [...map.keys()];
  if (userIds.length === 0) return [];

  const nameById = await loadRoster(userIds, actorId, syntheticOperator);

  return userIds
    .map((userId) => {
      const events = map.get(userId) ?? [];
      return {
        userId,
        name: nameById.get(userId)?.name ?? null,
        surname: nameById.get(userId)?.surname ?? null,
        hours: round2(
          (opts.verifiedOnly ? guaranteedPresenceMs : totalPresenceMs)(events, now, {
            suspiciousGapMs,
          }) / MS_PER_HOUR,
        ),
      };
    })
    .sort((a, b) => a.userId - b.userId);
}

/**
 * H24/H54: bulk hours WITH per-record breakdown, for CSV export. `userIds`
 * scopes to a subset (e.g. the caller's currently-filtered hours table) —
 * omitted, every user with presence signals is included. Reuses the same
 * certainty-window math as `userHours`/`allHours` instead of duplicating it,
 * but surfaces every window (including ones that expired unconfirmed) via
 * `buildPresenceBreakdown` so the export can show why a stretch didn't count.
 */
export async function hoursWithBreakdown(
  userIds: number[] | undefined,
  opts: { actorId: number | null; cutoff?: number },
) {
  const { actorId } = opts;
  const now = opts.cutoff ?? (await databaseNow()).getTime();
  const syntheticOperator = await isSyntheticActor(actorId);
  // Scope the signals query itself when a subset is requested (e.g. the
  // single-participant export) instead of loading every participant's whole
  // event history and filtering in memory — that made even a one-person
  // export as slow as the full bulk export.
  const map = await loadEvents(userIds, {
    accountScope: syntheticOperator ? "synthetic" : "real",
  });
  const suspiciousGapMs = await certaintyWindowMs();
  const allIds = [...map.keys()];
  if (allIds.length === 0) return [];

  const byId = await loadRoster(allIds, actorId, syntheticOperator);

  return allIds
    .flatMap((userId) => {
      const person = byId.get(userId);
      if (!person) return [];
      const events = map.get(userId) ?? [];
      return [
        {
          userId,
          name: person.name,
          surname: person.surname,
          dni: person.dni,
          hours: round2(totalPresenceMs(events, now, { suspiciousGapMs }) / MS_PER_HOUR),
          intervals: buildPresenceBreakdown(events, now, { suspiciousGapMs }).map(
            breakdownInterval,
          ),
        },
      ];
    })
    .sort((a, b) => a.userId - b.userId);
}

function breakdownInterval(entry: PresenceBreakdownEntry) {
  return {
    activity: entry.activityName,
    start: new Date(entry.start).toISOString(),
    end: new Date(entry.end).toISOString(),
    confirmed: entry.confirmed,
    expired: entry.expired,
    contributedHours: entry.expired ? 0 : round2((entry.end - entry.start) / MS_PER_HOUR),
  };
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

// ── raw scan admin — view/correct individual time_logs (H24 usability) ─────

/** List every raw door scan for a user, oldest first, for admin review/edit. */
export async function listTimeLogs(userId: number, actorId: number | null) {
  if (actorId != null) await assertFixtureSubjectScope(pool, actorId, userId);
  const { rows } = await pool.query(
    `SELECT tl.id, tl.kind, tl.scanned_at, tl.scanned_by, tl.notes,
            u.name AS scanned_by_name, u.surname AS scanned_by_surname
       FROM time_logs tl
       LEFT JOIN users u ON u.id = tl.scanned_by
        AND u.account_state = 'active' AND u.anonymized_at IS NULL
      WHERE tl.user_id = $1
        AND tl.event_key = current_edition()
        AND EXISTS (SELECT 1 FROM users subject
                     WHERE subject.id = tl.user_id
                       AND subject.account_state = 'active'
                       AND subject.anonymized_at IS NULL)
      ORDER BY tl.scanned_at ASC, tl.id ASC`,
    [userId],
  );
  return rows.map((r) => ({
    id: r.id as number,
    kind: r.kind as "in" | "out",
    scannedAt: (r.scanned_at as Date).toISOString(),
    notes: (r.notes as string | null) ?? null,
    // scanned_by NULL = system-generated log (event-end auto exit)
    scannedBy:
      r.scanned_by == null
        ? null
        : {
            userId: r.scanned_by as number,
            name: (r.scanned_by_name as string | null) ?? null,
            surname: (r.scanned_by_surname as string | null) ?? null,
          },
  }));
}

async function lockEditedParticipant(
  client: Queryable,
  userId: number,
  kind: "in" | "out",
): Promise<PendingDoorRemoval | null> {
  if (kind === "out") return (await lockDoorParticipant(client, userId, "out")).pendingRemoval;
  await lockActiveParticipant(client, userId);
  return null;
}

async function lockSignalParticipant(
  client: Queryable,
  userId: number,
  kind: "in" | "out" | "activity",
): Promise<PendingDoorRemoval | null> {
  if (kind === "activity") {
    await lockActiveParticipant(client, userId);
    return null;
  }
  return (await lockDoorParticipant(client, userId, kind)).pendingRemoval;
}

// A correction may close only the current open session, not an
// arbitrary historical `in` row.  This keeps a stale/manual edit from
// satisfying the pending-exit transition without a valid exit event.
async function assertLatestOpenSession(
  client: Queryable,
  before: { id: number; user_id: number; kind: string },
  scannedAt: Date,
) {
  const session = await openSessionAsOf(client, before.user_id, scannedAt);
  const { rows: latestDoorRows } = await client.query<{ id: number }>(
    `SELECT id FROM time_logs
      WHERE user_id = $1 AND kind IN ('in', 'out') AND scanned_at <= $2
        AND event_key = current_edition()
      ORDER BY scanned_at DESC, id DESC
      LIMIT 1`,
    [before.user_id, scannedAt],
  );
  if (!session.open || before.kind !== "in" || latestDoorRows[0]?.id !== before.id) {
    throw new ConflictError("This correction is not the participant's current open exit.", {
      code: "pending_exit_requires_latest_open_session",
    });
  }
}

async function insertManualActivity(
  client: Queryable,
  actorId: number,
  userId: number,
  input: { activityId: number; occurredAt: Date; notes?: string | null },
): Promise<number> {
  const activity = await client.query(
    `SELECT id FROM activities WHERE id = $1 AND event_key = current_edition()`,
    [input.activityId],
  );
  if (!activity.rows[0]) throw new NotFoundError("Activity not found");
  const { rows } = await client.query(
    `INSERT INTO activity_logs (user_id, activity_id, notes, logged_at, logged_by)
     VALUES ($1, $2, $3, $4, $5) RETURNING id, logged_at`,
    [userId, input.activityId, input.notes ?? null, input.occurredAt, actorId],
  );
  await audit(client, {
    actorId,
    entityType: "presence_activity",
    entityId: rows[0].id,
    action: "manual_create",
    after: { userId, activityId: input.activityId, occurredAt: input.occurredAt },
    source: "admin",
  });
  return rows[0].id as number;
}

/** Correct a wrong door scan (H24): admin fixes kind/time on an existing time_log. */
export async function updateTimeLog(
  actorId: number,
  id: number,
  input: { kind?: "in" | "out"; scannedAt?: Date; notes?: string | null },
) {
  if (input.scannedAt != null && isImplausiblyFuture(input.scannedAt)) {
    throw new BadRequestError("Scan time must be in the past");
  }

  const result = await withTransaction(async (client) => {
    const { rows } = await client.query(
      `SELECT id, user_id, kind, scanned_at, notes FROM time_logs WHERE id = $1 FOR UPDATE`,
      [id],
    );
    const before = rows[0];
    if (!before) throw new NotFoundError("Time log not found");
    if (before.user_id == null) throw new NotFoundError("Time log participant is no longer active");
    await assertFixtureSubjectScope(client, actorId, before.user_id as number);
    const kind = input.kind ?? before.kind;
    const pendingDoorRemoval = await lockEditedParticipant(client, before.user_id, kind);
    const pendingRemovalAction = pendingDoorRemoval?.action ?? null;
    const scannedAt = input.scannedAt ?? before.scanned_at;
    const notes = input.notes === undefined ? before.notes : input.notes;
    if (pendingDoorRemoval) {
      assertPendingExitTimestamp(scannedAt, pendingDoorRemoval.startedAt);
      await assertLatestOpenSession(client, before, scannedAt);
    }

    const { rows: updated } = await client.query(
      `UPDATE time_logs SET kind = $1, scanned_at = $2, notes = $3
        WHERE id = $4 RETURNING id, user_id, kind, scanned_at, notes`,
      [kind, scannedAt, notes, id],
    );

    await audit(client, {
      actorId,
      entityType: "presence",
      entityId: before.user_id,
      action: "edit_time_log",
      before: {
        id,
        kind: before.kind,
        scannedAt: before.scanned_at,
      },
      after: { id, kind, scannedAt, notes },
      source: "admin",
    });

    return { ...updated[0], pendingRemovalAction };
  });

  if (result.pendingRemovalAction && result.kind === "out") {
    await completePendingRemoval(result.user_id as number, result.pendingRemovalAction);
  }

  const pendingExit = result.pendingRemovalAction && result.kind === "out";
  const publicResult = pendingExit
    ? {
        id: result.id as number,
        kind: result.kind as "in" | "out",
        scannedAt: (result.scanned_at as Date).toISOString(),
        notes: (result.notes as string | null) ?? null,
      }
    : {
        id: result.id as number,
        userId: result.user_id as number,
        kind: result.kind as "in" | "out",
        scannedAt: (result.scanned_at as Date).toISOString(),
        notes: (result.notes as string | null) ?? null,
      };

  await broadcastForActiveUser(
    result.user_id as number,
    SSE_TOPICS.LOGISTICS,
    EVENTS.LOGISTICS_PRESENCE_SCAN,
    {
      edited: true,
      timeLogId: result.id,
      ...(pendingExit ? {} : { userId: result.user_id }),
    },
  );
  return publicResult;
}

export async function createPresenceSignal(
  actorId: number,
  userId: number,
  input:
    | { kind: "in" | "out"; occurredAt: Date; notes?: string | null }
    | { kind: "activity"; occurredAt: Date; activityId: number; notes?: string | null },
) {
  if (input.occurredAt.getTime() > Date.now()) {
    throw new BadRequestError("Presence signals cannot be in the future");
  }
  const result = await withTransaction(async (client) => {
    await assertFixtureSubjectScope(client, actorId, userId);
    const pendingDoorRemoval = await lockSignalParticipant(client, userId, input.kind);
    const pendingRemovalAction = pendingDoorRemoval?.action ?? null;
    if (pendingDoorRemoval && input.kind === "out") {
      assertPendingExitTimestamp(input.occurredAt, pendingDoorRemoval.startedAt);
      // A pending account may record exactly one thing: the exit that closes
      // the session which was open when removal was requested.  The database
      // trigger rejects other pending-user time logs, but this service-level
      // check also rejects a fabricated/manual `out` when no session exists.
      const session = await openSessionAsOf(client, userId, input.occurredAt);
      if (!session.open) {
        throw new ConflictError("This person has no open presence session to close.", { userId });
      }
    }
    if (input.kind === "activity") {
      const id = await insertManualActivity(client, actorId, userId, input);
      return { source: "activity" as const, id, pendingRemovalAction: null };
    }
    const { rows } = await client.query(
      `INSERT INTO time_logs (user_id, kind, scanned_at, scanned_by, notes)
       VALUES ($1, $2, $3, $4, $5) RETURNING id`,
      [userId, input.kind, input.occurredAt, actorId, input.notes ?? null],
    );
    await audit(client, {
      actorId,
      entityType: "presence",
      entityId: userId,
      action: "manual_time_log",
      after: { id: rows[0].id, kind: input.kind, occurredAt: input.occurredAt },
      source: "admin",
    });
    return {
      source: "door" as const,
      id: rows[0].id as number,
      pendingRemovalAction,
    };
  });
  if (result.pendingRemovalAction && result.source === "door") {
    await completePendingRemoval(userId, result.pendingRemovalAction);
  }
  const pendingExit = result.pendingRemovalAction && result.source === "door";
  const publicResult = pendingExit
    ? { source: result.source as "door" }
    : (() => {
        const { pendingRemovalAction: _ignored, ...rest } = result;
        void _ignored;
        return rest;
      })();
  await broadcastForActiveUser(userId, SSE_TOPICS.LOGISTICS, EVENTS.LOGISTICS_PRESENCE_SCAN, {
    created: true,
    ...(pendingExit ? {} : { userId }),
    ...publicResult,
  });
  return publicResult;
}

export async function updatePresenceActivity(
  actorId: number,
  id: number,
  input: { activityId?: number; occurredAt?: Date; notes?: string | null },
) {
  if (input.occurredAt && input.occurredAt.getTime() > Date.now()) {
    throw new BadRequestError("Presence signals cannot be in the future");
  }
  const result = await withTransaction(async (client) => {
    const { rows } = await client.query(
      `SELECT id, user_id, activity_id, logged_at, notes FROM activity_logs WHERE id = $1 FOR UPDATE`,
      [id],
    );
    const before = rows[0];
    if (!before) throw new NotFoundError("Activity log not found");
    if (before.user_id == null)
      throw new NotFoundError("Activity log participant is no longer active");
    await assertFixtureSubjectScope(client, actorId, before.user_id as number);
    await lockActiveParticipant(client, before.user_id as number);
    const activityId = input.activityId ?? before.activity_id;
    const exists = await client.query(
      `SELECT 1 FROM activities WHERE id = $1 AND event_key = current_edition()`,
      [activityId],
    );
    if (!exists.rows[0]) throw new NotFoundError("Activity not found");
    const { rows: updated } = await client.query(
      `UPDATE activity_logs
          SET activity_id = $1, logged_at = $2, notes = $3
        WHERE id = $4 RETURNING id, user_id`,
      [
        activityId,
        input.occurredAt ?? before.logged_at,
        input.notes === undefined ? before.notes : input.notes,
        id,
      ],
    );
    await audit(client, {
      actorId,
      entityType: "presence_activity",
      entityId: id,
      action: "manual_update",
      before,
      after: input,
      source: "admin",
    });
    return updated[0] as { id: number; user_id: number };
  });
  await broadcastForActiveUser(
    result.user_id,
    SSE_TOPICS.LOGISTICS,
    EVENTS.LOGISTICS_ACTIVITY_SCAN,
    {
      edited: true,
      activityLogId: result.id,
      userId: result.user_id,
    },
  );
  return { id: result.id, userId: result.user_id };
}

export async function deletePresenceActivity(actorId: number, id: number) {
  const result = await withTransaction(async (client) => {
    const { rows } = await client.query(
      `SELECT id, user_id, activity_id, logged_at, notes FROM activity_logs WHERE id = $1 FOR UPDATE`,
      [id],
    );
    const before = rows[0];
    if (!before) throw new NotFoundError("Activity log not found");
    if (before.user_id == null)
      throw new NotFoundError("Activity log participant is no longer active");
    await assertFixtureSubjectScope(client, actorId, before.user_id as number);
    await lockActiveParticipant(client, before.user_id as number);
    await client.query(`DELETE FROM activity_logs WHERE id = $1`, [id]);
    await audit(client, {
      actorId,
      entityType: "presence_activity",
      entityId: id,
      action: "manual_delete",
      before,
      source: "admin",
    });
    return { id, userId: before.user_id as number };
  });
  await broadcastForActiveUser(
    result.userId,
    SSE_TOPICS.LOGISTICS,
    EVENTS.LOGISTICS_ACTIVITY_SCAN,
    {
      deleted: true,
      activityLogId: id,
      userId: result.userId,
    },
  );
  return { deleted: true as const };
}

export async function presenceTimeline(
  userId: number,
  opts: { actorId: number | null; cutoff?: number },
) {
  if (opts.actorId != null) await assertFixtureSubjectScope(pool, opts.actorId, userId);
  const now = opts.cutoff ?? (await databaseNow()).getTime();
  const suspiciousGapMs = await certaintyWindowMs();
  const [{ rows }, { rows: activityRows }, { rows: subjectRows }] = await Promise.all([
    pool.query(
      `SELECT tl.id, 'door' AS source, tl.kind, tl.scanned_at AS occurred_at,
            NULL::integer AS activity_id, NULL::text AS activity_name,
            NULL::text AS category, tl.notes, tl.scanned_by AS recorded_by,
            u.name AS recorded_by_name, u.surname AS recorded_by_surname
       FROM time_logs tl
       LEFT JOIN users u ON u.id = tl.scanned_by
        AND u.account_state = 'active' AND u.anonymized_at IS NULL
      WHERE tl.user_id = $1
        AND tl.event_key = current_edition()
        AND EXISTS (SELECT 1 FROM users subject
                     WHERE subject.id = tl.user_id
                       AND subject.account_state = 'active'
                       AND subject.anonymized_at IS NULL)
     UNION ALL
     SELECT al.id, 'activity', 'activity', al.logged_at, a.id, a.name, a.category,
            al.notes, al.logged_by, u.name, u.surname
       FROM activity_logs al
       JOIN activities a ON a.id = al.activity_id AND a.event_key = current_edition()
       LEFT JOIN users u ON u.id = al.logged_by
        AND u.account_state = 'active' AND u.anonymized_at IS NULL
      WHERE al.user_id = $1
        AND EXISTS (SELECT 1 FROM users subject
                     WHERE subject.id = al.user_id
                       AND subject.account_state = 'active'
                       AND subject.anonymized_at IS NULL)
     UNION ALL
     SELECT hc.id, 'help', 'help', hc.resolved_at, NULL::integer, NULL::text, 'helpdesk',
            NULL::text, NULL::integer, NULL::text, NULL::text
       FROM (${HELP_CHECKPOINTS_SQL}) hc
      WHERE hc.user_id = $1
        AND EXISTS (SELECT 1 FROM users subject
                     WHERE subject.id = hc.user_id
                       AND subject.account_state = 'active'
                       AND subject.anonymized_at IS NULL)
     ORDER BY occurred_at ASC, id ASC`,
      [userId],
    ),
    // Only activities an operator could have scanned (H25 meals + H26
    // `requires_scan`) are offerable as a manual activity signal — the same
    // set as /api/activities/scannable. Anything this person already has a
    // log against stays listed regardless, so editing an existing signal
    // never loses its own activity from the picker.
    pool.query(
      `SELECT a.id, a.name, a.category
         FROM activities a
         LEFT JOIN schedule s ON s.id = a.schedule_id
        WHERE a.event_key = current_edition()
          AND (${scannableActivitySql("a", 2)}
           OR EXISTS (SELECT 1 FROM activity_logs al
                       WHERE al.activity_id = a.id AND al.user_id = $1))
        ORDER BY s.starts_at ASC NULLS LAST, a.name ASC, a.id ASC`,
      [userId, scannableCategoriesParam()],
    ),
    pool.query(
      `SELECT name, surname FROM users
        WHERE id = $1 AND account_state = 'active' AND anonymized_at IS NULL`,
      [userId],
    ),
  ]);
  const signals = rows.map((row) => ({
    id: Number(row.id),
    source: row.source as "door" | "activity" | "help",
    kind: row.kind as PresenceEvent["kind"],
    occurredAt: (row.occurred_at as Date).toISOString(),
    activityId: row.activity_id == null ? null : Number(row.activity_id),
    activityName: (row.activity_name as string | null) ?? null,
    category: (row.category as string | null) ?? null,
    notes: (row.notes as string | null) ?? null,
    // recorded_by NULL = system-generated log (event-end auto exit)
    recordedBy:
      row.recorded_by == null
        ? null
        : {
            userId: Number(row.recorded_by),
            name: (row.recorded_by_name as string | null) ?? null,
            surname: (row.recorded_by_surname as string | null) ?? null,
          },
  }));
  const events = signals.map((signal) => ({
    t: Date.parse(signal.occurredAt),
    kind: signal.kind,
  }));
  // Illegal in→in (H24): two door entries with no exit/activity between them.
  // Only reachable through manual log edits — presenceScan rejects it live.
  // The bounds let the client constrain the fix strictly between both scans.
  const conflicts: Array<{
    firstLogId: number;
    secondLogId: number;
    from: string;
    to: string;
  }> = [];
  // Help checkpoints are not door state, so they never separate two entries.
  const doorAndActivity = signals.filter((signal) => signal.source !== "help");
  for (let i = 1; i < doorAndActivity.length; i++) {
    const prev = doorAndActivity[i - 1];
    const curr = doorAndActivity[i];
    if (prev && curr && prev.kind === "in" && curr.kind === "in") {
      conflicts.push({
        firstLogId: prev.id,
        secondLogId: curr.id,
        from: prev.occurredAt,
        to: curr.occurredAt,
      });
    }
  }
  return {
    person: {
      name: (subjectRows[0]?.name as string | null) ?? null,
      surname: (subjectRows[0]?.surname as string | null) ?? null,
    },
    certaintyWindowMinutes: suspiciousGapMs / 60_000,
    activities: activityRows.map((row) => ({
      id: Number(row.id),
      name: String(row.name),
      category: String(row.category),
    })),
    signals,
    conflicts,
    windows: buildCertaintyWindows(events, now, { suspiciousGapMs }).map((window) => ({
      ...window,
      start: new Date(window.start).toISOString(),
      deadline: new Date(window.deadline).toISOString(),
      securedUntil:
        window.securedUntil == null ? null : new Date(window.securedUntil).toISOString(),
    })),
  };
}

/** Remove a bad door scan (H24): e.g. a mis-scanned badge or duplicate entry. */
export async function deleteTimeLog(actorId: number, id: number) {
  const userId = await withTransaction(async (client) => {
    const { rows } = await client.query(
      `SELECT id, user_id, kind, scanned_at FROM time_logs WHERE id = $1 FOR UPDATE`,
      [id],
    );
    const before = rows[0];
    if (!before) throw new NotFoundError("Time log not found");
    if (before.user_id == null) throw new NotFoundError("Time log participant is no longer active");
    await assertFixtureSubjectScope(client, actorId, before.user_id as number);
    await lockActiveParticipant(client, before.user_id as number);

    await client.query(`DELETE FROM time_logs WHERE id = $1`, [id]);

    await audit(client, {
      actorId,
      entityType: "presence",
      entityId: before.user_id,
      action: "delete_time_log",
      before: {
        id,
        kind: before.kind,
        scannedAt: before.scanned_at,
      },
      source: "admin",
    });

    return before.user_id as number;
  });

  await broadcastForActiveUser(userId, SSE_TOPICS.LOGISTICS, EVENTS.LOGISTICS_PRESENCE_SCAN, {
    deleted: true,
    timeLogId: id,
    userId,
  });
  return { deleted: true as const };
}
