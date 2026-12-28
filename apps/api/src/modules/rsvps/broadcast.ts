import { EVENTS, SSE_TOPICS } from "@hackos/shared/events";
import { broadcast } from "../../lib/sse.js";

/** docs/product/rules.md invariant 5: ids only, panels refetch. */
export async function broadcastRsvpSettings(activityIds: number[]): Promise<void> {
  await broadcast(SSE_TOPICS.LOGISTICS, EVENTS.LOGISTICS_RSVP_UPDATED, { activityIds });
}
