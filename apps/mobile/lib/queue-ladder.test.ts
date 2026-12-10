import {
  compareQueueEntries,
  QUEUE_STATUSES,
  QUEUE_STEP_ORDER,
  type QueueEntry,
  type QueueStep,
  queueStepOf,
} from "@/lib/queue-ladder";

const none = { precalled: false, enterNotified: false };

const entry = (id: number, position: number | null = null): QueueEntry => ({
  entryId: id,
  repoId: id,
  challengeTitle: "Open source",
  repoName: `Project ${id}`,
  status: "waiting",
  position,
  etaMinutes: null,
  room: null,
  rooms: [],
});

describe("queue ladder (H29, H30, H31, H38)", () => {
  it("maps every queue_status to exactly one step", () => {
    for (const status of QUEUE_STATUSES) {
      for (const precalled of [false, true]) {
        for (const enterNotified of [false, true]) {
          const step = queueStepOf(status, { precalled, enterNotified });
          expect(QUEUE_STEP_ORDER.filter((candidate) => candidate === step)).toHaveLength(1);
        }
      }
    }
  });

  it("reaches every step of the ladder from real states", () => {
    const reached = new Set<QueueStep>();
    for (const status of QUEUE_STATUSES) {
      for (const precalled of [false, true]) {
        for (const enterNotified of [false, true]) {
          reached.add(queueStepOf(status, { precalled, enterNotified }));
        }
      }
    }
    expect([...reached].sort()).toEqual([...QUEUE_STEP_ORDER].sort());
  });

  it("walks waiting, get ready, door, enter, presenting and done", () => {
    expect(queueStepOf("waiting", none)).toBe("waiting");
    expect(queueStepOf("waiting", { ...none, precalled: true })).toBe("getReady");
    expect(queueStepOf("called", none)).toBe("goToDoor");
    expect(queueStepOf("called", { ...none, enterNotified: true })).toBe("enterNow");
    expect(queueStepOf("in_room", none)).toBe("presenting");
    expect(queueStepOf("presenting", none)).toBe("presenting");
    expect(queueStepOf("completed", none)).toBe("done");
  });

  it("ignores stale pushes once the status has moved on", () => {
    expect(queueStepOf("presenting", { precalled: true, enterNotified: true })).toBe("presenting");
    expect(queueStepOf("completed", { precalled: true, enterNotified: true })).toBe("done");
  });

  it("sorts the door first, then by position, judged teams last", () => {
    const rows = [
      { step: "done" as const, entry: entry(1) },
      { step: "waiting" as const, entry: entry(2, 5) },
      { step: "waiting" as const, entry: entry(3, 2) },
      { step: "goToDoor" as const, entry: entry(4) },
      { step: "enterNow" as const, entry: entry(5) },
      { step: "getReady" as const, entry: entry(6, 1) },
      { step: "presenting" as const, entry: entry(7) },
    ];
    expect(rows.sort(compareQueueEntries).map((row) => row.entry.entryId)).toEqual([
      5, 4, 7, 6, 3, 2, 1,
    ]);
  });
});
