import { describe, expect, it } from "vitest";
import {
  compareQueueEntries,
  formatEtaLine,
  formatEtaMinutes,
  nextToCall,
  QUEUE_STATUSES,
  QUEUE_STEP_ORDER,
  type QueueEntry,
  type QueueStep,
  queueStepOf,
  restMinutesLeft,
} from "./queue-ladder";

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

describe("formatEtaMinutes (H29)", () => {
  const t = (key: string, vars?: Record<string, string>) =>
    `${key}${vars ? JSON.stringify(vars) : ""}`;
  // biome-ignore lint/suspicious/noExplicitAny: a key-echoing translator
  const eta = (minutes: number | null) => formatEtaMinutes(minutes, t as any);
  it("reads minutes under an hour, hours and minutes up to three hours, then +3 h", () => {
    expect(eta(null)).toBeNull();
    expect(eta(0)).toBe("queueAnyMoment");
    expect(eta(10)).toBe('queueEtaMinutes{"minutes":"10"}');
    expect(eta(60)).toBe('queueEtaHours{"hours":"1"}');
    expect(eta(80)).toBe('queueEtaHoursMinutes{"hours":"1","minutes":"20"}');
    expect(eta(180)).toBe('queueEtaHours{"hours":"3"}');
    expect(eta(181)).toBe('queueEtaHours{"hours":"+3"}');
  });
  it("introduces a wait on its own line, but not a call that can come at any moment", () => {
    // biome-ignore lint/suspicious/noExplicitAny: a key-echoing translator
    const line = (minutes: number | null) => formatEtaLine(minutes, t as any);
    expect(line(null)).toBeNull();
    expect(line(0)).toBe("queueAnyMoment");
    expect(line(60)).toBe(`queueEtaLine${JSON.stringify({ eta: eta(60) })}`);
  });
});

describe("the rest between rooms (H30)", () => {
  const now = Date.parse("2027-02-28T10:00:00Z");
  const resting = (id: number, seconds: number) => ({
    id,
    rest_ends_at: new Date(now + seconds * 1000).toISOString(),
  });

  it("counts the minutes left, and none once it ended", () => {
    expect(restMinutesLeft(resting(1, 121), now)).toBe(3);
    expect(restMinutesLeft(resting(1, 0), now)).toBe(0);
    expect(restMinutesLeft(resting(1, -60), now)).toBe(0);
    expect(restMinutesLeft({ rest_ends_at: null }, now)).toBe(0);
    expect(restMinutesLeft({}, now)).toBe(0);
  });

  it("names the first team that can be called", () => {
    expect(nextToCall([resting(1, 60), { id: 2 }, { id: 3 }], now)?.id).toBe(2);
    expect(nextToCall([resting(1, -1), { id: 2 }], now)?.id).toBe(1);
  });

  it("names the team whose rest ends first when all rest", () => {
    expect(nextToCall([resting(1, 240), resting(2, 60), resting(3, 60)], now)?.id).toBe(2);
    expect(nextToCall([], now)).toBeNull();
  });
});
