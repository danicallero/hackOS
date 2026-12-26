/**
 * H35: a room is paused exactly when its queue state is. The pump and every call read
 * `room_queue_state.is_paused`, so a room's status is derived from it and never stored.
 * For any statement over `rooms` without an alias, RETURNING included.
 */
export const ROOM_COLUMNS_SQL = `rooms.*, COALESCE(
  (SELECT CASE WHEN rqs.is_paused THEN 'paused' ELSE 'active' END
     FROM room_queue_state rqs WHERE rqs.room_id = rooms.id), 'paused') AS status`;
