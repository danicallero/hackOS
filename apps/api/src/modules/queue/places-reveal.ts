import { EVENTS, SSE_TOPICS } from "@hackos/shared/events";
import { pool } from "../../db/pool.js";
import { requestLiveActivitySync } from "../../lib/live-activities-kick.js";
import { getQueue, registerWorker } from "../../lib/queues.js";
import { broadcast } from "../../lib/sse.js";
import { valkey } from "../../lib/valkey.js";
import { affectedParticipantIds, broadcastQueueChanged } from "./notify.js";
import { readPlaces } from "./places.js";

export const QUEUE_PLACES_REVEAL = "queue-places-reveal";

/**
 * H38: the start is a moment, not an event, so the pump looks for the change and tells every open
 * screen: at the start, when it is moved, and at the first call of an event without one. A lost key
 * only tells them once more.
 */
export async function announcePlaces(): Promise<void> {
  const { event, hidden } = await readPlaces(pool);
  const key = `queue:places:${event}`;
  const state = hidden ? `hidden:${hidden.startsAt ?? ""}` : "shown";
  if ((await valkey.get(key)) === state) return;
  await getQueue(QUEUE_PLACES_REVEAL).add(
    "changed",
    {},
    { removeOnComplete: true, removeOnFail: true },
  );
  await valkey.set(key, state);
}

export async function publishPlacesChanged(): Promise<void> {
  const { rows } = await pool.query<{ challenge_id: number }>(
    `SELECT DISTINCT challenge_id FROM queue_entries
      WHERE event_key = current_edition() AND status = 'waiting'`,
  );
  await requestLiveActivitySync();
  await broadcast(SSE_TOPICS.PUBLIC_TV, EVENTS.DATA_CHANGED, {});
  const people = await affectedParticipantIds(
    rows.map((row) => row.challenge_id),
    false,
  );
  await broadcastQueueChanged(people, {});
}

registerWorker(QUEUE_PLACES_REVEAL, publishPlacesChanged);
