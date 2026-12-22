import { EVENTS, SSE_TOPICS } from "@hackos/shared/events";
import { broadcast } from "../../../lib/sse.js";

/** H50, H51: the outbox row is the inbox item, so this only fans it out over SSE. */
export async function dispatchInApp(row: {
  id: number;
  user_id: number;
  category: string;
  payload: unknown;
  created_at?: string | Date;
}): Promise<void> {
  await broadcast(`${SSE_TOPICS.USER_PREFIX}${row.user_id}`, EVENTS.USER_NOTIFICATION, {
    id: row.id,
    category: row.category,
    payload: row.payload,
    createdAt:
      row.created_at instanceof Date
        ? row.created_at.toISOString()
        : (row.created_at ?? new Date().toISOString()),
  });
}
