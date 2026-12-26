/**
 * H29: the room as the API gives it. Who lent it, its queue and its waiting limit have their own
 * fields where they are shown. For any statement over `rooms` without an alias, RETURNING included.
 */
export const ROOM_COLUMNS_SQL = `rooms.id, rooms.name, rooms.name_i18n, rooms.location,
  rooms.location_i18n, rooms.event_key, rooms.created_at, rooms.updated_at,
  CASE WHEN rooms.is_paused THEN 'paused' ELSE 'active' END AS status`;
