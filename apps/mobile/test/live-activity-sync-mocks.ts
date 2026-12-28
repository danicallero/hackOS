/** #966: the device identity and API that every Live Activity sync suite runs against. */
import type { MyLiveActivities, QueueLiveProps } from "@hackos/shared/live-activities";
import { queueLiveLabels } from "@hackos/shared/live-activities";

jest.mock("@/lib/api", () => {
  class ApiError extends Error {
    status: number;
    constructor(message: string, code: number) {
      super(message);
      this.status = code;
    }
  }
  return {
    ApiError,
    apiFetch: jest.fn(),
    getCurrentSessionCookie: jest.fn(() => "session=a"),
  };
});
jest.mock("expo-secure-store", () => ({
  AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 0,
  getItemAsync: jest.fn(async () => null),
  setItemAsync: jest.fn(async () => undefined),
}));
jest.mock("expo-crypto", () => ({ randomUUID: () => "device-1" }));

export function queueProps(overrides: Partial<QueueLiveProps> = {}): QueueLiveProps {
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
    labels: queueLiveLabels("en", {
      phase: "waiting",
      position: 4,
      otherQueues: 0,
      letIn: false,
    }),
    updatedAt: "2026-02-20T10:00:00.000Z",
    ...overrides,
  };
}

export function response(queue: QueueLiveProps | null): MyLiveActivities {
  return { judgingWindowOpen: true, queue, activities: [] };
}
