import { EVENTS } from "@hackos/shared/events";
import type { I18nText } from "@hackos/shared/questions";
import { pool, type Queryable, withTransaction } from "../../db/pool.js";
import { afterCommit } from "../../lib/after-commit.js";
import { audit } from "../../lib/audit.js";
import { isSyntheticOperator } from "../../lib/fixture-subject-scope.js";
import { NotFoundError } from "../../runtime/errors.js";
import { broadcastQueueEventWithMarker, queueRoomFixtureMarkers } from "./broadcast.js";
import { assertQueueRoomScope } from "./fixture-scope.js";
import { writeQueueHistories } from "./history.js";
import { notifyRoomQueueChanged } from "./notify.js";
import { placeGroupsOnTop } from "./ordering.js";
import type { QueueEntryRow } from "./types.js";

export interface RoomAssignment {
  id: number;
  name: string;
  name_i18n: I18nText | null;
  enterpriseId: number | null;
  /** The queue it serves. */
  queueId: number | null;
  /** Its own places at the door, null when it follows its queue. */
  doorPlaces: number | null;
  paused: boolean;
  /** Teams called to its door or inside. */
  busy: boolean;
}

/** The company, the queue and the state of every room of the current edition. */
export async function readRoomAssignments(client: Queryable): Promise<RoomAssignment[]> {
  const { rows } = await client.query<RoomAssignment>(
    `SELECT r.id, r.name, r.name_i18n, re.enterprise_id AS "enterpriseId", rqg.queue_group_id AS "queueId",
            rqg.max_in_waiting_area AS "doorPlaces", COALESCE(rqs.is_paused, true) AS paused,
            EXISTS (SELECT 1 FROM queue_entries qe WHERE qe.assigned_room_id = r.id
                       AND qe.status IN ('called', 'in_room', 'presenting')) AS busy
       FROM rooms r
       LEFT JOIN room_enterprises re ON re.room_id = r.id
       LEFT JOIN room_queue_groups rqg ON rqg.room_id = r.id
       LEFT JOIN room_queue_state rqs ON rqs.room_id = r.id
      WHERE r.event_key = current_edition()
      ORDER BY r.name, r.id`,
  );
  return rows;
}

/** The caller holds the room-state locks and passes only rooms whose state changes. */
async function setPaused(
  client: Queryable,
  actorId: number,
  roomIds: number[],
  isPaused: boolean,
): Promise<void> {
  await client.query(`UPDATE room_queue_state SET is_paused = $2 WHERE room_id = ANY($1::int[])`, [
    roomIds,
    isPaused,
  ]);
  for (const roomId of roomIds) {
    await audit(client, {
      actorId,
      entityType: "room",
      entityId: roomId,
      action: isPaused ? "pause" : "resume",
      before: { isPaused: !isPaused },
      after: { isPaused },
    });
  }
}

/**
 * H35, plan/07 §4: `called` entries return to the TOP of their shared queue, longest-called
 * topmost. in_room/presenting finish normally. No call_count penalty: this is the
 * organization's doing, not the team's.
 */
async function returnDoorToQueue(
  client: Queryable,
  actorId: number,
  roomIds: number[],
  fixtureMarker: boolean,
): Promise<void> {
  // Whole queues and in id order, as every transition locks them (docs/background-workers.md).
  await client.query(
    `WITH door AS (
       SELECT qe.id, qgc.queue_group_id
         FROM queue_entries qe
         LEFT JOIN queue_group_challenges qgc ON qgc.challenge_id = qe.challenge_id
        WHERE qe.assigned_room_id = ANY($1::int[]) AND qe.status = 'called'
     )
     SELECT qe.id
       FROM queue_entries qe
      WHERE qe.id IN (SELECT id FROM door)
         OR (qe.status IN ('waiting', 'called') AND qe.challenge_id IN (
              SELECT challenge_id FROM queue_group_challenges
               WHERE queue_group_id IN (SELECT queue_group_id FROM door)))
      ORDER BY qe.id
      FOR UPDATE OF qe`,
    [roomIds],
  );
  const { rows: calledEntries } = await client.query<
    QueueEntryRow & { queue_group_id: number | null }
  >(
    `SELECT qe.*, qgc.queue_group_id
       FROM queue_entries qe
       LEFT JOIN queue_group_challenges qgc ON qgc.challenge_id = qe.challenge_id
       JOIN challenges c ON c.id = qe.challenge_id AND c.is_test_account = $2
       JOIN repos r ON r.id = qe.repo_id AND r.is_test_account = $2
      WHERE qe.assigned_room_id = ANY($1::int[]) AND qe.status = 'called'
      ORDER BY qe.called_at ASC NULLS LAST, qe.id ASC`,
    [roomIds, fixtureMarker],
  );
  if (calledEntries.length === 0) return;

  // Positions live per queue_group, so "top" is relative to the group.
  const byGroup = new Map<number, number[]>();
  for (const entry of calledEntries) {
    // A negative key keeps an ungrouped entry from merging with other ungrouped ones.
    const key = entry.queue_group_id ?? -entry.challenge_id;
    byGroup.set(key, [...(byGroup.get(key) ?? []), entry.id]);
  }
  await placeGroupsOnTop(client, byGroup);
  await client.query(
    `UPDATE queue_entries
        SET status = 'waiting', assigned_room_id = NULL, called_at = NULL,
            precalled_at = NULL
      WHERE id = ANY($1::int[])`,
    [calledEntries.map((entry) => entry.id)],
  );
  // One broadcast for the pause, but one history row per reinjected entry (H34).
  await writeQueueHistories(
    client,
    calledEntries.map((entry) => ({
      entryId: entry.id,
      actorId,
      previousStatus: "called",
      newStatus: "waiting",
      action: "pause_room_requeue",
      metadata: { roomId: entry.assigned_room_id, position: "top" },
    })),
  );
}

async function announceRooms(
  roomIds: number[],
  isPaused: boolean,
  fixtureMarker: boolean | null,
): Promise<void> {
  for (const roomId of roomIds) {
    await afterCommit(`room ${roomId} ${isPaused ? "pause" : "resume"} broadcast`, () =>
      Promise.all([
        broadcastQueueEventWithMarker(fixtureMarker, EVENTS.QUEUE_ROOM_CHANGED, {
          roomId,
          isPaused,
        }),
        notifyRoomQueueChanged(pool, roomId, fixtureMarker),
      ]),
    );
  }
}

async function switchRoom(roomId: number, actorId: number, isPaused: boolean): Promise<void> {
  const marker = await withTransaction(async (client) => {
    const { rows } = await client.query<{ is_paused: boolean }>(
      `SELECT is_paused FROM room_queue_state WHERE room_id = $1 FOR UPDATE`,
      [roomId],
    );
    if (!rows[0]) throw new NotFoundError("Room not found", { roomId });
    const fixtureMarker = await assertQueueRoomScope(client, actorId, roomId);
    if (rows[0].is_paused !== isPaused) {
      await setPaused(client, actorId, [roomId], isPaused);
      if (isPaused) await returnDoorToQueue(client, actorId, [roomId], fixtureMarker);
    }
    return fixtureMarker;
  });
  await announceRooms([roomId], isPaused, marker);
}

export const pauseRoom = (roomId: number, actorId: number) => switchRoom(roomId, actorId, true);
export const resumeRoom = (roomId: number, actorId: number) => switchRoom(roomId, actorId, false);

/**
 * H35: every room of the edition in one transaction. Locks queue groups, then room states, then
 * entries (docs/background-workers.md), each in id order. Returns the rooms that changed.
 */
export async function switchAllRooms(actorId: number, isPaused: boolean): Promise<number[]> {
  const { roomIds, marker } = await withTransaction(async (client) => {
    const fixtureMarker = await isSyntheticOperator(client, actorId);
    await client.query(
      `SELECT id FROM queue_groups WHERE event_key = current_edition() ORDER BY id FOR UPDATE`,
    );
    const { rows } = await client.query<{ room_id: number }>(
      `SELECT rqs.room_id
         FROM room_queue_state rqs
         JOIN rooms r ON r.id = rqs.room_id
        WHERE r.event_key = current_edition() AND rqs.is_paused <> $1
        ORDER BY rqs.room_id
        FOR UPDATE OF rqs`,
      [isPaused],
    );
    const candidates = rows.map((row) => Number(row.room_id));
    const markers = await queueRoomFixtureMarkers(client, candidates);
    const changing = candidates.filter((id) => markers.get(id) === fixtureMarker);
    if (changing.length > 0) {
      await setPaused(client, actorId, changing, isPaused);
      if (isPaused) await returnDoorToQueue(client, actorId, changing, fixtureMarker);
    }
    return { roomIds: changing, marker: fixtureMarker };
  });
  await announceRooms(roomIds, isPaused, marker);
  return roomIds;
}
