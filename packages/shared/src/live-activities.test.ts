import { describe, expect, it } from "vitest";
import {
  accreditationLiveLabels,
  activityLiveLabels,
  attendeeActivityLiveLabels,
  LIVE_ETA_MAX_MINUTES,
  LIVE_TIME_SLOT,
  liveDuration,
  type QueueLiveCopyState,
  queueLiveLabels,
  queueWaitText,
} from "./live-activities.js";
import type { Language } from "./locale.js";

const waiting = (position: number | null, otherQueues = 0): QueueLiveCopyState => ({
  phase: "waiting",
  position,
  otherQueues,
  letIn: false,
});

describe("queueLiveLabels (H38)", () => {
  it.each<[Language, string[]]>([
    ["en", ["You're next", "1 team ahead of you", "3 teams ahead of you"]],
    ["es", ["Sois los siguientes", "1 equipo por delante", "3 equipos por delante"]],
    ["gl", ["Sodes os seguintes", "1 equipo por diante", "3 equipos por diante"]],
  ])("%s: says how many teams are ahead", (language, expected) => {
    const ahead = [1, 2, 4].map((position) => queueLiveLabels(language, waiting(position)).ahead);
    expect(ahead).toEqual(expected);
  });

  it.each<[Language, string, string, string]>([
    ["en", "4th", "and 1 more queue", "and 2 more queues"],
    ["es", "4.º", "y 1 cola más", "y 2 colas más"],
    ["gl", "4.º", "e 1 cola máis", "e 2 colas máis"],
  ])("%s: writes the place and the other queues", (language, place, one, two) => {
    expect(queueLiveLabels(language, waiting(4)).place).toBe(place);
    expect(queueLiveLabels(language, waiting(4)).moreQueues).toBeNull();
    expect(queueLiveLabels(language, waiting(4, 1)).moreQueues).toBe(one);
    expect(queueLiveLabels(language, waiting(4, 2)).moreQueues).toBe(two);
  });

  it("says nothing about a place it does not know", () => {
    expect(queueLiveLabels("en", waiting(null))).toMatchObject({ ahead: null, place: null });
  });

  it.each<[Language, string, string, string]>([
    ["en", "Go to", "Wait at the door", "Go into"],
    ["es", "Id a", "Esperad en la puerta", "Entrad en"],
    ["gl", "Ide a", "Agardade na porta", "Entrade en"],
  ])("%s: waits at the door only until the judges let the team in (H31)", (language, ...copy) => {
    const [goTo, door, goInto] = copy;
    const called = { phase: "called", position: null, otherQueues: 0 } as const;
    const waits = queueLiveLabels(language, { ...called, letIn: false });
    expect(waits).toMatchObject({ goTo, door, ahead: null, place: null });
    const enters = queueLiveLabels(language, { ...called, letIn: true });
    expect(enters).toMatchObject({ goTo: goInto, door: null });
  });

  it("has no door instruction before the call or in the room", () => {
    expect(queueLiveLabels("en", waiting(1)).door).toBeNull();
    const inRoom = { phase: "in_room", position: null, otherQueues: 0, letIn: false } as const;
    expect(queueLiveLabels("en", inRoom).door).toBeNull();
  });
});

describe("queueWaitText (H38)", () => {
  const text = (language: Language, etaMinutes: number | null) =>
    queueWaitText({ etaMinutes, labels: queueLiveLabels(language, waiting(3)) });

  it("agrees with the unit it counts in", () => {
    expect([text("es", 34), text("es", 120), text("es", 154)]).toEqual([
      "Unos 34 min",
      "Unas 2 h",
      "Unas 2 h 34 min",
    ]);
    expect([text("gl", 34), text("gl", 120)]).toEqual(["Uns 34 min", "Unhas 2 h"]);
    expect(text("en", 154)).toBe("About 2 h 34 min");
  });

  it("says it is next, unknown or too far to count", () => {
    expect(text("en", 0)).toBe("Very soon");
    expect(text("en", null)).toBe("Estimating…");
    expect(text("en", LIVE_ETA_MAX_MINUTES)).toBe("About 3 h");
    expect(text("en", LIVE_ETA_MAX_MINUTES + 1)).toBe("More than 3 h");
  });

  it("invents no copy for an older server", () => {
    const labels = { position: "Posición", minutes: "min", goTo: "Ve a", inRoom: "En sala" };
    const older = { ...labels, wait: "Espera", moreQueues: null };
    expect(queueWaitText({ etaMinutes: 12, labels: older })).toBe("~12 min");
    expect(queueWaitText({ etaMinutes: null, labels: older })).toBeNull();
  });

  it("writes a duration without empty parts", () => {
    expect([1, 60, 61].map(liveDuration)).toEqual(["1 min", "1 h", "1 h 1 min"]);
  });
});

describe("activity labels", () => {
  const at = (startsAt: string, endsAt: string, accredited: number | null = null) =>
    (["en", "es", "gl"] as const).map((language) => {
      const labels = activityLiveLabels(
        language,
        { startsAt, endsAt, accredited },
        "Europe/Madrid",
      );
      return [labels.startsAt, labels.until, labels.ofPeople];
    });

  it("gives the hours on the event's clock, one o'clock in the singular (H45, H47)", () => {
    expect(at("2026-10-11T11:00:00Z", "2026-10-11T12:30:00Z")).toEqual([
      ["Starts at 13:00", "Until 14:30", null],
      ["Empieza a las 13:00", "Hasta las 14:30", null],
      ["Comeza ás 13:00", "Ata as 14:30", null],
    ]);
    expect(at("2026-10-10T23:00:00Z", "2026-10-10T23:30:00Z").slice(1)).toEqual([
      ["Empieza a la 01:00", "Hasta la 01:30", null],
      ["Comeza á 01:00", "Ata a 01:30", null],
    ]);
    expect(attendeeActivityLiveLabels("en", "2026-10-11T16:00:00Z", "Europe/Madrid")).toMatchObject(
      { startTime: "18:00" },
    );
  });

  it("counts people in the plural, and nobody not at all (H24, H25)", () => {
    const people = (accredited: number) =>
      at("2026-10-11T11:00:00Z", "2026-10-11T12:30:00Z", accredited).map((labels) => labels[2]);
    expect(people(180)).toEqual(["of 180 people", "de 180 personas", "de 180 persoas"]);
    expect(people(1)).toEqual(["of 1 person", "de 1 persona", "de 1 persoa"]);
    expect(people(0)).toEqual([null, null, null]);
  });

  it("words the pace of the desk (H22)", () => {
    const labels = accreditationLiveLabels("en", { eligible: 600, recentArrivals: 18 });
    expect(labels).toMatchObject({ ofPeople: "of 600 people", pace: "18 in the last 10 min" });
    expect(JSON.stringify(labels)).not.toContain(LIVE_TIME_SLOT);
  });
});
