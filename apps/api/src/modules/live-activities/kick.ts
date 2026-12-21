import { getQueue } from "../../lib/queues.js";

/**
 * #966: separate from worker.ts so domain modules can enqueue without importing the worker,
 * which imports them.
 */

export const LIVE_ACTIVITIES_QUEUE = "live-activities";
export const LIVE_ACTIVITIES_KICK_JOB = "kick";
export const LIVE_ACTIVITIES_BOUNDARY_JOB = "boundary";
/**
 * The delay lets the caller's transaction commit; a request made while a tick runs schedules
 * another.
 */
export const LIVE_ACTIVITIES_KICK_DEBOUNCE_MS = 2_000;

/**
 * Failures are only logged: the change is already committed and the repeatable tick converges
 * anyway.
 */
export async function requestLiveActivitySync(): Promise<void> {
  try {
    await getQueue(LIVE_ACTIVITIES_QUEUE).add(
      LIVE_ACTIVITIES_KICK_JOB,
      {},
      {
        delay: LIVE_ACTIVITIES_KICK_DEBOUNCE_MS,
        deduplication: {
          id: `${LIVE_ACTIVITIES_QUEUE}-${LIVE_ACTIVITIES_KICK_JOB}`,
          ttl: LIVE_ACTIVITIES_KICK_DEBOUNCE_MS,
        },
        removeOnComplete: true,
        removeOnFail: true,
      },
    );
  } catch (err) {
    console.warn("live-activities: could not schedule an early sync", {
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

/**
 * H25, H26, H59: phase changes go out on time instead of at the next repetition; the margin
 * keeps the tick's clock past the instant.
 */
export const LIVE_ACTIVITIES_BOUNDARY_MARGIN_MS = 500;

export function liveActivityBoundaryJobId(at: Date): string {
  return `${LIVE_ACTIVITIES_QUEUE}-${LIVE_ACTIVITIES_BOUNDARY_JOB}-${at.getTime()}`;
}

/** Deduplicated by job id, so every tick can request the same boundaries again. */
export async function scheduleLiveActivityBoundaries(instants: Date[]): Promise<void> {
  for (const at of instants) {
    try {
      await getQueue(LIVE_ACTIVITIES_QUEUE).add(
        LIVE_ACTIVITIES_BOUNDARY_JOB,
        {},
        {
          delay: Math.max(0, at.getTime() - Date.now()) + LIVE_ACTIVITIES_BOUNDARY_MARGIN_MS,
          jobId: liveActivityBoundaryJobId(at),
          removeOnComplete: true,
          removeOnFail: true,
        },
      );
    } catch (err) {
      console.warn("live-activities: could not schedule a boundary tick", {
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }
}
