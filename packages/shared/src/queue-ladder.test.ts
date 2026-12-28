import { describe, expect, it } from "vitest";
import en from "../locales/en/common.json" with { type: "json" };
import es from "../locales/es/common.json" with { type: "json" };
import gl from "../locales/gl/common.json" with { type: "json" };
import { formatInZone } from "./event-time.js";
import { callEstimates } from "./queue-estimate.js";
import {
  callClock,
  compareQueueEntries,
  firstCalled,
  formatEta,
  formatEtaLine,
  formatEtaMinutes,
  hiddenPlacesText,
  isCallClose,
  nextToCall,
  QUEUE_STATUSES,
  QUEUE_STEP_ORDER,
  type QueueEntry,
  type QueueStep,
  queueStepOf,
  restMinutesLeft,
} from "./queue-ladder";

describe("hiddenPlacesText (H38)", () => {
  const format = { clock: () => "10:00", day: () => "domingo 10" };
  const say = (startsAt: string | null) =>
    hiddenPlacesText(
      { startsAt },
      (key, vars = {}) => es[key].replace(/\{(\w+)\}/g, (_, name) => vars[name] ?? ""),
      format,
    );

  it("gives the day and the hour, or only the moment while there is no hour", () => {
    expect(say("2027-01-10T09:00:00Z")).toBe("Veréis vuestro turno el domingo 10 a las 10:00.");
    expect(say(null)).toBe("Veréis vuestro turno cuando empiece la evaluación.");
  });
});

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

describe("the wait of a queue (H29, H38)", () => {
  // biome-ignore lint/suspicious/noExplicitAny: the English texts, filled in
  const t: any = (key: keyof typeof en, vars: Record<string, string> = {}) =>
    en[key].replace(/\{(\w+)\}/g, (_, name) => vars[name] ?? "");
  const read = Date.parse("2027-02-20T16:14:00Z");
  const at = (elapsed = 0, zone = "Europe/Madrid", from = read) => ({
    now: from + elapsed * 60_000,
    clock: (ms: number) => formatInZone(ms, zone, "en-GB", { hour: "2-digit", minute: "2-digit" }),
  });
  const wait = (etaMinutes: number | null, readAt = read) => ({ etaMinutes, readAt });

  it("reads minutes under an hour, hours and minutes up to three hours, then more than 3 h", () => {
    const short = (minutes: number | null) => formatEtaMinutes(wait(minutes), at(), t);
    expect([null, 0, 10, 60, 80, 180, 181].map(short)).toEqual([
      null,
      "Very soon",
      "~10 min",
      "~1 h",
      "~1 h 20 min",
      "~3 h",
      "More than 3 h",
    ]);
  });

  it("adds the event's time of day to the nearest five minutes, wherever the device is", () => {
    expect(formatEta(wait(24), at(), t)).toBe("~24 min, around 17:40");
    expect(formatEta(wait(28), at(), t)).toBe("~28 min, around 17:40");
    expect(formatEta(wait(29), at(), t)).toBe("~29 min, around 17:45");
    expect(formatEta(wait(24), at(0, "Atlantic/Canary"), t)).toBe("~24 min, around 16:40");
  });

  it("crosses midnight", () => {
    const late = Date.parse("2027-02-20T22:50:00Z");
    expect(formatEta(wait(12, late), at(0, "Europe/Madrid", late), t)).toBe(
      "~12 min, around 00:00",
    );
    expect(formatEta(wait(75, late), at(0, "Europe/Madrid", late), t)).toBe(
      "~1 h 15 min, around 01:05",
    );
  });

  it("gives no time of day when the call is close, a day away or unknown", () => {
    const full = (minutes: number | null) => formatEta(wait(minutes), at(), t);
    expect([null, 0, 4, 1440].map(full)).toEqual([null, "Very soon", "~4 min", "More than 3 h"]);
    expect(full(5)).toBe("~5 min, around 17:20");
  });

  it("says the time of the call alone, and when it is too close for one", () => {
    const waits = [null, 0, 4, 5, 24, 1440].map((minutes) => wait(minutes));
    const clocks = waits.map((each) => callClock(each, at()));
    expect(clocks).toEqual([null, null, null, "17:20", "17:40", null]);
    const close = waits.map((each) => isCallClose(each, at().now));
    expect(close).toEqual([false, true, true, false, false, false]);
  });

  it("finds the queue that calls first, not the one with the best place", () => {
    const [far, near, unknown] = [wait(30), wait(10), wait(null)];
    expect(firstCalled([unknown, far, near], at().now)).toBe(near);
    expect(firstCalled([unknown], at().now)).toBe(unknown);
    expect(firstCalled([], at().now)).toBeNull();
  });

  it("tells three waits over three hours apart by their time", () => {
    const line = (minutes: number) => formatEtaLine(wait(minutes), at(), t);
    expect([190, 215, 240].map(line)).toEqual([
      "More than 3 h, around 20:25",
      "More than 3 h, around 20:50",
      "More than 3 h, around 21:15",
    ]);
    expect(formatEtaLine(wait(190), at(20), t)).toBe("Wait ~2 h 50 min, around 20:25");
  });

  it.each([
    ["en", en, "More than 3 h, around 20:25", "Wait ~24 min, around 17:40"],
    ["es", es, "Más de 3 h, sobre las 20:25", "Espera ~24 min, sobre las 17:40"],
    ["gl", gl, "Máis de 3 h, sobre as 20:25", "Espera ~24 min, sobre as 17:40"],
  ])("says it is approximate only once (%s)", (_language, texts, long, short) => {
    // biome-ignore lint/suspicious/noExplicitAny: this language's texts, filled in
    const say: any = (key: keyof typeof en, vars: Record<string, string> = {}) =>
      texts[key].replace(/\{(\w+)\}/g, (_, name) => vars[name] ?? "");
    expect(formatEtaLine(wait(190), at(), say)).toBe(long);
    expect(formatEtaLine(wait(24), at(), say)).toBe(short);
  });

  it("times the call of a resting team after its rest (H30)", () => {
    const callIn = callEstimates({
      presentationMinutes: 5,
      preparationMinutes: 1,
      startsInMinutes: 0,
      started: true,
      rooms: [{ paused: false, capacity: 1, atDoor: 0, team: null }],
    });
    expect(formatEta(wait(callIn(1)), at(), t)).toBe("Very soon");
    expect(formatEta(wait(callIn(1, 11)), at(), t)).toBe("~11 min, around 17:25");
    expect(formatEta(wait(callIn(1, 11)), at(4), t)).toBe("~7 min, around 17:25");
  });

  it("counts the minutes down between reads and keeps the time of the call", () => {
    const later = (elapsed: number) => formatEta(wait(24), at(elapsed), t);
    expect(later(10)).toBe("~14 min, around 17:40");
    expect(later(20)).toBe("~4 min");
    expect(later(-3)).toBe("~24 min, around 17:40");
  });

  it("says nothing once the time has passed without a call, instead of promising one", () => {
    expect(formatEta(wait(24), at(24), t)).toBeNull();
    expect(formatEtaLine(wait(24), at(90), t)).toBeNull();
    expect(formatEta(wait(0), at(90), t)).toBe("Very soon");
    expect(formatEta({ etaMinutes: 24 }, at(), t)).toBeNull();
  });

  it("introduces a wait on its own line, but not one that is next", () => {
    expect(formatEtaLine(wait(null), at(), t)).toBeNull();
    expect(formatEtaLine(wait(0), at(), t)).toBe("Very soon");
    expect(formatEtaLine(wait(24), at(), t)).toBe("Wait ~24 min, around 17:40");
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
