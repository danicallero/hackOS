import { QUEUE_CARD_STEPS, queueStepOf } from "@hackos/shared/queue-ladder";
import type { ProjectQueueEntry } from "./projects";

const NO_SIGNALS = { precalled: false, enterNotified: false };

/**
 * H38: the Project tab opens with My queue while a team has a turn left in the judging. Its places
 * show once it starts, and a team already at a room outlasts its hours.
 */
export function opensWithQueue(
  entries: Pick<ProjectQueueEntry, "status" | "hidden">[],
  judgingEndsAt: string | null,
  now: number,
): boolean {
  const over = judgingEndsAt !== null && now >= Date.parse(judgingEndsAt);
  return entries.some(({ status, hidden }) => {
    const step = queueStepOf(status, NO_SIGNALS);
    return QUEUE_CARD_STEPS.includes(step) || (step === "waiting" && !hidden && !over);
  });
}
