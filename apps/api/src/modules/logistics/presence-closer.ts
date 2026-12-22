import { EVENTS, SSE_TOPICS } from "@hackos/shared/events";
import { config } from "../../config.js";
import { type Queryable, withTransaction } from "../../db/pool.js";
import { broadcastForActiveUsers } from "../../lib/active-broadcast.js";
import { auditMany } from "../../lib/audit.js";
import { isScopedEditionClosed } from "../../lib/edition.js";
import { getQueue, registerWorker } from "../../lib/queues.js";
import {
  type AccountRemovalAction,
  removalVenueStates,
  runAccountRemoval,
} from "../account-removal/removal.js";

/**
 * H24, product override of "the system never closes a session": at event_ends_at open door
 * sessions get an `out` (scanned_by NULL), which restores in/out alternation and lets pending
 * removals finalize. An out past the certainty window credits nothing. Sessions opened after
 * the end are staff teardown activity and are left alone.
 */

const QUEUE_NAME = "presence-event-end-closer";

async function finalizePendingRemoval(
  userId: number,
  action: AccountRemovalAction,
  scheduleRetry = true,
): Promise<boolean> {
  try {
    const result = await runAccountRemoval({
      targetId: userId,
      actorId: null,
      source: "presence_exit_completion",
      requestedAction: action,
      scheduleRetry,
    });
    return result.status === "completed";
  } catch (err) {
    // The pending row remains inaccessible and all writers remain blocked; a
    // later closer tick retries it (H54).
    console.error("[account-removal] closer finalization failed", err);
    return false;
  }
}

type PendingRemoval = { userId: number; action: AccountRemovalAction };

function addPendingOnce(pending: PendingRemoval[], userId: number, action: AccountRemovalAction) {
  if (!pending.some((row) => row.userId === userId)) pending.push({ userId, action });
}

// Candidates are locked and re-checked so a concurrent account removal (same user row lock) is
// a no-op instead of aborting the whole closer. Closed editions are read-only; pending removals
// are global and still finalize (multi-edition plan §3).
async function lockSessionsToClose(client: Queryable) {
  const editionClosed = await isScopedEditionClosed(client);
  const { rows: candidates } = await client.query<{
    user_id: number;
    event_ends_at: Date;
  }>(
    `SELECT DISTINCT ON (tl.user_id) tl.user_id, ec.event_ends_at
       FROM event_config ec
       JOIN time_logs tl ON tl.scanned_at <= now() AND tl.event_key = current_edition()
       JOIN users u ON u.id = tl.user_id
      WHERE ec.id = 1 AND ec.event_ends_at IS NOT NULL AND ec.event_ends_at <= now()
        AND NOT $1::boolean
        AND (
          u.account_state = 'active'
          OR (u.account_state = 'removal_pending' AND u.removal_requires_exit = true)
        )
        AND u.anonymized_at IS NULL
      ORDER BY tl.user_id, tl.scanned_at DESC, tl.id DESC`,
    [editionClosed],
  );

  // Ascending id order avoids deadlocks.
  const { rows: lockedRows } = await client.query<{ id: number }>(
    `SELECT id
       FROM users
      WHERE id = ANY($1::int[])
        AND (
          account_state = 'active'
          OR (account_state = 'removal_pending' AND removal_requires_exit = true)
        )
        AND anonymized_at IS NULL
      ORDER BY id
        FOR UPDATE`,
    [candidates.map((candidate) => candidate.user_id)],
  );
  const lockedIds = new Set(lockedRows.map((row) => row.id));
  const lockedList = [...lockedIds];
  const { rows: latestRows } = lockedList.length
    ? await client.query<{ user_id: number; kind: string; scanned_at: Date }>(
        `SELECT DISTINCT ON (user_id) user_id, kind, scanned_at
           FROM time_logs
          WHERE user_id = ANY($1::int[]) AND event_key = current_edition()
          ORDER BY user_id, scanned_at DESC, id DESC`,
        [lockedList],
      )
    : { rows: [] };
  const latestByUser = new Map(latestRows.map((row) => [row.user_id, row]));
  return candidates.filter((candidate) => {
    if (!lockedIds.has(candidate.user_id)) return false;
    const latest = latestByUser.get(candidate.user_id);
    return latest?.kind === "in" && latest.scanned_at <= candidate.event_ends_at;
  });
}

async function closeSessions(
  client: Queryable,
  toClose: { user_id: number; event_ends_at: Date }[],
  pendingIds: PendingRemoval[],
): Promise<number[]> {
  if (toClose.length === 0) return [];
  await client.query(
    `INSERT INTO time_logs (user_id, kind, scanned_at, scanned_by, notes)
     SELECT t.user_id, 'out', t.scanned_at, NULL, 'Automatic exit at event end'
       FROM unnest($1::int[], $2::timestamptz[]) WITH ORDINALITY AS t(user_id, scanned_at, ord)
      ORDER BY t.ord`,
    [toClose.map((c) => c.user_id), toClose.map((c) => c.event_ends_at)],
  );
  const { rows: stateRows } = await client.query<{
    id: number;
    account_state: "active" | "removal_pending";
    removal_action: AccountRemovalAction | null;
  }>(`SELECT id, account_state, removal_action FROM users WHERE id = ANY($1::int[])`, [
    toClose.map((c) => c.user_id),
  ]);
  const stateByUser = new Map(stateRows.map((row) => [row.id, row]));
  for (const candidate of toClose) {
    const state = stateByUser.get(candidate.user_id);
    if (state?.account_state === "removal_pending" && state.removal_action)
      pendingIds.push({ userId: candidate.user_id, action: state.removal_action });
  }
  await auditMany(
    client,
    toClose.map((candidate) => ({
      actorId: null,
      source: "system",
      entityType: "presence",
      entityId: candidate.user_id,
      action: "event_end_auto_exit",
      after: { kind: "out", scannedAt: candidate.event_ends_at },
    })),
  );
  return toClose.map((candidate) => candidate.user_id);
}

// H24: a raw session can stay open after its certainty window expired; that still counts as a
// valid removal exit.
async function releaseVenueGatedRemovals(client: Queryable, pendingIds: PendingRemoval[]) {
  const { rows: pendingRows } = await client.query<{
    id: number;
    removal_action: AccountRemovalAction;
  }>(
    `SELECT id, removal_action
       FROM users
      WHERE account_state = 'removal_pending'
        AND removal_requires_exit = true
        AND anonymized_at IS NULL
      FOR UPDATE`,
  );
  const releasedIds: number[] = [];
  const venueStates = await removalVenueStates(
    client,
    pendingRows.map((row) => row.id),
  );
  for (const row of pendingRows) {
    if (venueStates.get(row.id)?.requiresExit) continue;
    releasedIds.push(row.id);
    addPendingOnce(pendingIds, row.id, row.removal_action);
  }
  if (releasedIds.length === 0) return;
  await client.query(`UPDATE users SET removal_requires_exit = false WHERE id = ANY($1::int[])`, [
    releasedIds,
  ]);
}

// The recovery deadline is fixed when removal is requested: after it, finalize even with an
// unreconciled door session.
async function collectExpiredRemovals(client: Queryable, pendingIds: PendingRemoval[]) {
  const { rows } = await client.query<{ id: number; removal_action: AccountRemovalAction }>(
    `SELECT id, removal_action
       FROM users
      WHERE account_state = 'removal_pending'
        AND removal_expires_at IS NOT NULL
        AND removal_expires_at <= clock_timestamp()
        AND anonymized_at IS NULL
      FOR UPDATE`,
  );
  for (const row of rows) addPendingOnce(pendingIds, row.id, row.removal_action);
}

// H54: removals past the exit gate whose finalization failed. The update
// bumps updated_at, which spaces the retries ten minutes apart.
async function claimStalledRemovals(client: Queryable, pendingIds: PendingRemoval[]) {
  const { rows } = await client.query<{ id: number; removal_action: AccountRemovalAction }>(
    `UPDATE users SET removal_requires_exit = false
      WHERE account_state = 'removal_pending'
        AND removal_requires_exit = false
        AND anonymized_at IS NULL
        AND updated_at <= clock_timestamp() - interval '10 minutes'
      RETURNING id, removal_action`,
  );
  return rows.filter((row) => !pendingIds.some((pendingRow) => pendingRow.userId === row.id));
}

export async function runPresenceEventEndCloserOnce(): Promise<{
  closed: number[];
  finalized: number[];
}> {
  const { closed, pending, stalled } = await withTransaction(async (client) => {
    const toClose = await lockSessionsToClose(client);
    const pendingIds: PendingRemoval[] = [];
    const closedIds = await closeSessions(client, toClose, pendingIds);
    await releaseVenueGatedRemovals(client, pendingIds);
    await collectExpiredRemovals(client, pendingIds);
    const stalled = await claimStalledRemovals(client, pendingIds);
    return { closed: closedIds, pending: pendingIds, stalled };
  });
  const finalized: number[] = [];
  for (const row of pending) {
    if (await finalizePendingRemoval(row.userId, row.action)) finalized.push(row.userId);
  }
  // H54: the closer is their retry, so no retry job is queued.
  for (const row of stalled) {
    if (await finalizePendingRemoval(row.id, row.removal_action, false)) finalized.push(row.id);
  }
  if (closed.length > 0) {
    await broadcastForActiveUsers(
      closed,
      SSE_TOPICS.LOGISTICS,
      EVENTS.LOGISTICS_PRESENCE_SCAN,
      (activeUserIds) => ({
        autoEventEndExit: true,
        userIds: activeUserIds,
      }),
    );
  }
  return { closed, finalized };
}

registerWorker(QUEUE_NAME, async () => {
  await runPresenceEventEndCloserOnce();
});

export async function schedulePresenceEventEndCloser(): Promise<void> {
  if (config.isTest) return;
  await getQueue(QUEUE_NAME).add(
    QUEUE_NAME,
    {},
    { repeat: { every: 60_000 }, jobId: QUEUE_NAME, removeOnComplete: true, removeOnFail: true },
  );
}
