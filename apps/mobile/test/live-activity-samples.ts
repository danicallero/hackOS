import { type QueueLiveProps, queueLiveLabels } from "@hackos/shared/live-activities";

/** H38: a waiting team; `letIn` words a called one as told to enter (H31). */
export function queueProps({
  letIn = false,
  ...overrides
}: Partial<QueueLiveProps> & { letIn?: boolean } = {}): QueueLiveProps {
  const { phase = "waiting", position = 4, otherQueues = 0 } = overrides;
  return {
    v: 1,
    kind: "queue",
    phase: "waiting",
    entryId: 3,
    challengeTitle: "Open data",
    position: 4,
    etaMinutes: 12,
    roomName: null,
    roomLocation: null,
    otherQueues: 0,
    url: "hackos://queue",
    labels: queueLiveLabels("en", { phase, position, otherQueues, letIn }),
    updatedAt: "2026-02-20T10:00:00.000Z",
    ...overrides,
  };
}
