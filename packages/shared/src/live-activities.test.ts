import { describe, expect, it } from "vitest";
import {
  accreditationLiveLabels,
  activityLiveLabels,
  attendeeActivityLiveLabels,
  LIVE_ETA_MAX_MINUTES,
  type LiveActivityProps,
  liveActivityStaleDate,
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
  // The thin space before a unit is `duration.test.ts`'s.
  const plain = (text: string | null) => text?.replaceAll("\u2009", " ") ?? null;
  const text = (language: Language, etaMinutes: number | null) =>
    plain(queueWaitText({ etaMinutes, labels: queueLiveLabels(language, waiting(3)) }));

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
    expect(plain(queueWaitText({ etaMinutes: 12, labels: older }))).toBe("~12 min");
    expect(queueWaitText({ etaMinutes: null, labels: older })).toBeNull();
  });
});

describe("activity labels", () => {
  const LANGUAGES = ["en", "es", "gl"] as const;
  const startsAt = "2026-10-11T11:00:00Z";
  const staff = (accredited: number | null) =>
    LANGUAGES.map((language) =>
      activityLiveLabels(language, { startsAt, accredited }, "Europe/Madrid"),
    );

  it("gives the start on the event's clock, the same to staff and attendees (H45, H47)", () => {
    for (const [index, labels] of staff(null).entries()) {
      const { now: _now, ...attendee } = attendeeActivityLiveLabels(
        LANGUAGES[index]!,
        startsAt,
        "Europe/Madrid",
      );
      expect(labels).toMatchObject(attendee);
      expect(labels.startTime).toBe("13:00");
    }
  });

  it("words the time around the countdown (H25)", () => {
    const words = staff(null).map(({ timeLeft, startsInShort }) => [timeLeft, startsInShort]);
    expect(words).toEqual([
      ["{time} left", "In {time}"],
      ["Quedan {time}", "En {time}"],
      ["Quedan {time}", "En {time}"],
    ]);
  });

  it("counts people in the plural, and nobody not at all (H24, H25)", () => {
    const people = (accredited: number) => staff(accredited).map((labels) => labels.ofPeople);
    expect(people(180)).toEqual(["of 180 people", "de 180 personas", "de 180 persoas"]);
    expect(people(1)).toEqual(["of 1 person", "de 1 persona", "de 1 persoa"]);
    expect(people(0)).toEqual([null, null, null]);
    const short = [180, 0].map((total) => staff(total).map((labels) => labels.ofTotal));
    expect(short).toEqual([
      ["of 180", "de 180", "de 180"],
      [null, null, null],
    ]);
  });

  it("says of how many, and the time left, at the desk (H22)", () => {
    expect(accreditationLiveLabels("en", 600)).toMatchObject({
      ofPeople: "of 600 people",
      ofTotal: "of 600",
      timeLeft: "{time} left",
    });
  });
});

describe("liveActivityStaleDate (H25, H59)", () => {
  const START = Date.parse("2027-02-26T13:00:00.000Z");
  const upcoming = {
    kind: "activity",
    phase: "upcoming",
    startsAt: new Date(START).toISOString(),
    endsAt: new Date(START + 3_600_000).toISOString(),
  } as LiveActivityProps;
  const secondsAhead = (now: number) =>
    (liveActivityStaleDate(upcoming, now).getTime() - now) / 1000;

  it("asks for a minute before the start", () => {
    expect(liveActivityStaleDate(upcoming, START - 900_000).getTime()).toBe(START - 60_000);
  });

  it.each([60, 30, 1])("is never past %i s before the start", (left) => {
    expect(secondsAhead(START - left * 1000)).toBe(10);
  });
});
