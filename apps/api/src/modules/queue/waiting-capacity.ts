import type { Queryable } from "../../db/pool.js";

/** H29, H46: called teams that may wait at a room's door. */
export const DEFAULT_WAITING_CAPACITY = 2;

/** Over `queue_groups qg`. The previous release can still write a NULL. */
export const QUEUE_WAITING_CAPACITY_SQL = `COALESCE(qg.max_in_waiting_area, ${DEFAULT_WAITING_CAPACITY})`;

/** Over `room_queue_groups rqg` and `queue_groups qg`, both possibly outer joined. */
export const ROOM_WAITING_CAPACITY_SQL = `COALESCE(rqg.max_in_waiting_area, ${QUEUE_WAITING_CAPACITY_SQL})`;

/**
 * Rooms with their own value keep it, except the only room of the queue: it has no other room to
 * differ from, so its value would silently cancel the edit. The caller holds the queue's lock.
 */
export async function setQueueWaitingCapacity(
  client: Queryable,
  queueGroupId: number,
  capacity: number,
): Promise<void> {
  await client.query(`UPDATE queue_groups SET max_in_waiting_area = $2 WHERE id = $1`, [
    queueGroupId,
    capacity,
  ]);
  if (await servedByOneRoom(client, queueGroupId)) {
    await client.query(
      `UPDATE room_queue_groups SET max_in_waiting_area = NULL WHERE queue_group_id = $1`,
      [queueGroupId],
    );
  }
}

/** NULL returns the room to the queue's value. The caller holds the queue's lock. */
export async function setRoomWaitingCapacity(
  client: Queryable,
  room: { roomId: number; queueGroupId: number },
  capacity: number | null,
): Promise<void> {
  if (capacity !== null && (await servedByOneRoom(client, room.queueGroupId))) {
    await setQueueWaitingCapacity(client, room.queueGroupId, capacity);
    return;
  }
  await client.query(`UPDATE room_queue_groups SET max_in_waiting_area = $2 WHERE room_id = $1`, [
    room.roomId,
    capacity,
  ]);
}

async function servedByOneRoom(client: Queryable, queueGroupId: number): Promise<boolean> {
  const { rows } = await client.query<{ rooms: number }>(
    `SELECT count(*)::int AS rooms FROM room_queue_groups WHERE queue_group_id = $1`,
    [queueGroupId],
  );
  return rows[0]?.rooms === 1;
}

/** Null when the room serves no queue. */
export async function roomWaitingCapacity(client: Queryable, roomId: number) {
  const { rows } = await client.query<{
    room_id: number;
    queue_group_id: number;
    max_in_waiting_area: number;
    room_max_in_waiting_area: number | null;
    queue_max_in_waiting_area: number;
  }>(
    `SELECT rqg.room_id, rqg.queue_group_id,
            ${ROOM_WAITING_CAPACITY_SQL} AS max_in_waiting_area,
            rqg.max_in_waiting_area AS room_max_in_waiting_area,
            ${QUEUE_WAITING_CAPACITY_SQL} AS queue_max_in_waiting_area
       FROM room_queue_groups rqg
       JOIN queue_groups qg ON qg.id = rqg.queue_group_id
      WHERE rqg.room_id = $1`,
    [roomId],
  );
  return rows[0] ?? null;
}
