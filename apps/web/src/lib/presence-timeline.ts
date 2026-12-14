export {
  durationMinutes,
  guaranteedMinutes,
  provisionalMinutes,
} from "@hackos/shared/presence-timeline";

import type {
  PresenceCertaintyWindow,
  PresenceConflict,
  PresenceTimelineSignal,
} from "./logistics";

export interface PresenceTimelineRow {
  signal: PresenceTimelineSignal;
  window: PresenceCertaintyWindow | null;
}

/**
 * Newest first, each signal with the certainty window it opened. Matching by
 * instant and kind because exits and help checkpoints (H66) may open none.
 */
export function timelineRows(
  signals: PresenceTimelineSignal[],
  windows: PresenceCertaintyWindow[],
): PresenceTimelineRow[] {
  const unmatched = [...windows];
  return signals
    .map((signal) => {
      const index = unmatched.findIndex(
        (window) => window.start === signal.occurredAt && window.openedBy === signal.kind,
      );
      return { signal, window: index < 0 ? null : (unmatched.splice(index, 1)[0] ?? null) };
    })
    .reverse();
}

export function conflictBounds(conflict: PresenceConflict): { min: Date; max: Date } {
  return { min: new Date(conflict.from), max: new Date(conflict.to) };
}
