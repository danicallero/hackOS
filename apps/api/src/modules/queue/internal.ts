import { ERROR_REASONS } from "@hackos/shared/error-reasons";

import { EVENTS } from "@hackos/shared/events";

import type pg from "pg";

import { pool, withTransaction } from "../../db/pool.js";

import { afterCommit } from "../../lib/after-commit.js";

import { ConflictError, NotFoundError } from "../../runtime/errors.js";

import { broadcastQueueEventWithMarker } from "./broadcast.js";

import { assertQueueEntryScope } from "./fixture-scope.js";

import { findBusyMemberEntry } from "./guard.js";

import { notifyChallengeQueueChanged } from "./notify.js";

import type { QueueEntryRow } from "./types.js";

/**
 * A transition renumbers the whole queue_group, so its active entries are locked with the
 * entry in one id-ordered statement: locking the entry first and the group second
 * deadlocks two operators moving two teams of one queue. `qe.id = $1` covers an entry that
 * is not active.
 */
export async function lockEntry(client: pg.PoolClient, entryId: number): Promise<QueueEntryRow> {
  const { rows } = await client.query(
    `SELECT qe.*
       FROM queue_entries qe
      WHERE qe.event_key = current_edition()
        AND (qe.id = $1
             OR (qe.status IN ('waiting', 'called')
                 AND qe.challenge_id IN (
                   SELECT sibling.challenge_id
                     FROM queue_group_challenges self
                     JOIN queue_group_challenges sibling
                       ON sibling.queue_group_id = self.queue_group_id
                    WHERE self.challenge_id = (SELECT challenge_id FROM queue_entries WHERE id = $1)
                 )))
      ORDER BY qe.id
      FOR UPDATE`,
    [entryId],
  );
  const entry = rows.find((row: QueueEntryRow) => Number(row.id) === entryId);
  if (!entry) throw new NotFoundError("Queue entry not found", { entryId });
  return entry;
}

/**
 * Route middleware rejects early; this check under the locks is the one that protects the
 * mutation.
 */
export async function assertEntryFixtureScope(
  client: pg.PoolClient,
  actorId: number,
  entryId: number,
): Promise<boolean> {
  const marker = await assertQueueEntryScope(client, actorId, entryId);
  scopeMarkers.set(client, marker);
  return marker;
}

/**
 * The assertion proves it equals the entry's challenge, repo and group marker, so the
 * post-commit broadcast needs no second lookup.
 */
const scopeMarkers = new WeakMap<pg.PoolClient, boolean>();

/** A callback that asserts no scope leaves a null marker, which fails closed. */
export async function transitionEntry(
  work: (client: pg.PoolClient) => Promise<QueueEntryRow>,
): Promise<QueueEntryRow> {
  let marker: boolean | null = null;
  const entry = await withTransaction(async (client) => {
    scopeMarkers.delete(client);
    const result = await work(client);
    marker = scopeMarkers.get(client) ?? null;
    scopeMarkers.delete(client);
    return result;
  });
  return broadcastEntry(entry, marker);
}

/** Post-commit: the write is durable and the response must not wait on Valkey round trips. */
export async function broadcastEntry(
  entry: QueueEntryRow,
  marker: boolean | null,
): Promise<QueueEntryRow> {
  await afterCommit(`queue entry ${entry.id} broadcast`, () =>
    Promise.all([
      broadcastQueueEventWithMarker(marker, EVENTS.QUEUE_ENTRY_CHANGED, entry),
      notifyChallengeQueueChanged(pool, entry.challenge_id),
    ]),
  );
  return entry;
}

/** Signals participant invalidation once per challenge, not once per entry. */
export async function broadcastEntries(
  entries: readonly QueueEntryRow[],
  marker: boolean | null,
): Promise<void> {
  if (entries.length === 0) return;
  await afterCommit(`queue entries ${entries.length} broadcast`, async () => {
    const challengeIds = [...new Set(entries.map((entry) => Number(entry.challenge_id)))];
    let groups: Map<number, number> | undefined;
    try {
      const { rows } = await pool.query<{ challenge_id: number; queue_group_id: number }>(
        `SELECT challenge_id, queue_group_id FROM queue_group_challenges
          WHERE challenge_id = ANY($1::int[])`,
        [challengeIds],
      );
      groups = new Map(rows.map((row) => [Number(row.challenge_id), Number(row.queue_group_id)]));
    } catch (err) {
      console.error("[queue] unable to resolve entry invalidation groups", err);
    }
    await Promise.all([
      ...entries.map((entry) =>
        broadcastQueueEventWithMarker(marker, EVENTS.QUEUE_ENTRY_CHANGED, entry),
      ),
      ...challengeIds.map((id) =>
        notifyChallengeQueueChanged(
          pool,
          id,
          undefined,
          [],
          groups ? (groups.get(id) ?? null) : undefined,
        ),
      ),
    ]);
  });
}

/**
 * For callers that already broadcast on the queue topic: docs/product/rules.md invariant 5 allows one
 * queue-topic broadcast per action.
 */
export async function signalChallengeQueueChanged(entry: QueueEntryRow): Promise<QueueEntryRow> {
  await afterCommit(`queue entry ${entry.id} participant signal`, () =>
    notifyChallengeQueueChanged(pool, entry.challenge_id),
  );
  return entry;
}

export function assertFrom(entry: QueueEntryRow, allowed: string[], action: string): void {
  if (!allowed.includes(entry.status)) {
    throw new ConflictError(`Cannot ${action} from status "${entry.status}"`, {
      status: entry.status,
      allowed,
    });
  }
}

/**
 * A pre-call is per team, so calling one entry clears the warning on its waiting siblings
 * and a later requeue starts a fresh cycle.
 */
export async function clearWaitingSiblingPrecall(
  client: pg.PoolClient,
  entry: Pick<QueueEntryRow, "challenge_id" | "repo_id">,
): Promise<void> {
  await client.query(
    `UPDATE queue_entries sibling
        SET precalled_at = NULL
      WHERE sibling.repo_id = $1
        AND sibling.status = 'waiting'
        AND sibling.challenge_id IN (
          SELECT qgc.challenge_id
            FROM queue_group_challenges qgc
           WHERE qgc.queue_group_id = (
             SELECT own.queue_group_id
               FROM queue_group_challenges own
              WHERE own.challenge_id = $2
           )
        )`,
    [entry.repo_id, entry.challenge_id],
  );
}

const EVALUATING_STATUSES = ["in_room", "presenting"];

/**
 * #931: a called entry may still leave its own waiting room, so it is excluded from the
 * shared-member guard. Eligibility is a call-time rule and does not block a move.
 */
export async function assertEntryCanMove(
  client: pg.PoolClient,
  entry: QueueEntryRow,
  fixtureMarker?: boolean,
): Promise<void> {
  const busy = await findBusyMemberEntry(client, entry.repo_id, {
    excludeEntryId: entry.id,
    statuses: EVALUATING_STATUSES,
    fixtureMarker,
  });
  if (!busy) return;
  throw new ConflictError(
    busy.roomName ? `Busy in ${busy.roomName}` : "Team has a member busy in another room (H30)",
    {
      entryId: entry.id,
      repoId: entry.repo_id,
      code: ERROR_REASONS.TEAM_MEMBER_BUSY,
      ...(busy.roomName ? { roomName: busy.roomName } : {}),
      status: busy.status,
    },
  );
}
