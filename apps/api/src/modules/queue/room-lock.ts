import type { LocalizedRoom } from "@hackos/shared/localized-text";
import type { Queryable } from "../../db/pool.js";
import { NotFoundError } from "../../runtime/errors.js";

export interface RoomRow extends Required<LocalizedRoom> {
  id: number;
  event_key: string;
  is_paused: boolean;
  enterprise_id: number | null;
  enterprise_assigned_at: Date | null;
  enterprise_assigned_by: number | null;
  queue_group_id: number | null;
  queue_assigned_at: Date | null;
  queue_assigned_by: number | null;
  max_in_waiting_area: number | null;
  scorer_id: number | null;
}

/**
 * H29, H35: rooms are locked in id order, after queue groups and before entries
 * (docs/api/background-workers.md). NO KEY, so an entry that references the room does not wait for it.
 */
export async function lockRooms(client: Queryable, roomIds: number[]): Promise<RoomRow[]> {
  const { rows } = await client.query<RoomRow>(
    `SELECT * FROM rooms WHERE id = ANY($1::int[]) ORDER BY id FOR NO KEY UPDATE`,
    [roomIds],
  );
  return rows;
}

export async function lockRoom(client: Queryable, roomId: number): Promise<RoomRow> {
  const { rows } = await client.query<RoomRow>(
    `SELECT * FROM rooms WHERE id = $1 AND event_key = current_edition() FOR NO KEY UPDATE`,
    [roomId],
  );
  if (!rows[0]) throw new NotFoundError("Room not found", { roomId });
  return rows[0];
}

/** The caller holds the locks of the queues, so no room joins or leaves them meanwhile. */
export async function lockRoomsServing(
  client: Queryable,
  queueGroupIds: number[],
): Promise<RoomRow[]> {
  const { rows } = await client.query<RoomRow>(
    `SELECT * FROM rooms WHERE queue_group_id = ANY($1::int[]) ORDER BY id FOR NO KEY UPDATE`,
    [queueGroupIds],
  );
  return rows;
}
