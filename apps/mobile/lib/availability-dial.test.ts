import { validAvailability } from "@hackos/shared/help-desk";
import {
  type DialDay,
  dialDays,
  dialIntervals,
  type Edge,
  follow,
  HOUR,
  heldAt,
  LAP,
  lapped,
  roomFor,
  type Stretch,
  settled,
  usualHours,
  withAnother,
  without,
  withStretch,
} from "./availability-dial";

const zone = "Europe/Madrid"; // UTC+1 in November
// Friday 20:00 to Sunday 16:00: both ends cut their day.
const event = { startsAt: "2026-11-27T19:00:00.000Z", endsAt: "2026-11-29T15:00:00.000Z" };
const at = (day: number, clock: string) => Date.parse(`2026-11-${day}T${clock}:00+01:00`);
const stretch = (day: number, from: string, to: string, endDay = day): Stretch => ({
  start: at(day, from),
  end: at(endDay, to),
});
const hours = (...args: Parameters<typeof stretch>) => {
  const { start, end } = stretch(...args);
  return { startsAt: new Date(start).toISOString(), endsAt: new Date(end).toISOString() };
};
const plan = (...intervals: ReturnType<typeof hours>[]) => dialDays(intervals, event, "en", zone);
const [friday, saturday, sunday] = plan();
const having = (day: DialDay, ...stretches: Stretch[]): DialDay => ({ ...day, stretches });
const dragged = (day: DialDay, index: number, part: Edge | "whole", to: number) =>
  follow(roomFor(day, index), part, to, day.stretches[index]);

describe("the days of the dial (H62)", () => {
  it("runs each day from its midnight to the next, cut where the support team starts and ends", () => {
    expect(plan().map(({ key }) => key)).toEqual(["2026-11-27", "2026-11-28", "2026-11-29"]);
    expect([friday.floor, friday.ceiling]).toEqual([at(27, "20:00"), at(28, "00:00")]);
    expect([saturday.floor, saturday.ceiling]).toEqual([at(28, "00:00"), at(29, "00:00")]);
    expect([sunday.floor, sunday.ceiling]).toEqual([at(29, "00:00"), at(29, "16:00")]);
  });
  it("puts a night on both its days, and states it as one", () => {
    const night = hours(27, "22:00", "03:00", 28);
    const days = plan(night);
    expect(days.map((day) => day.stretches)).toEqual([
      [stretch(27, "22:00", "00:00", 28)],
      [stretch(28, "00:00", "03:00")],
      [],
    ]);
    expect(dialIntervals(days)).toEqual([night]);
  });
  it("states days on end within the 24 hours the API takes", () => {
    const days = plan(hours(28, "00:00", "00:00", 29), hours(29, "00:00", "12:00"));
    expect(dialIntervals(days)).toHaveLength(2);
    expect(validAvailability(dialIntervals(days))).toBe(true);
  });
  it("leaves out hours stated before the event's dates moved, which the API refuses", () => {
    const kept = hours(28, "10:00", "14:00");
    expect(dialIntervals(plan(hours(20, "10:00", "11:00"), kept))).toEqual([kept]);
  });
  it("shows the days of the hours when the event has no dates", () => {
    const own = dialDays([hours(29, "22:00", "11:00", 30)], null, "en", zone);
    expect(own.map(({ key }) => key)).toEqual(["2026-11-29", "2026-11-30"]);
  });
});

describe("dragging the dial (H62)", () => {
  it("stops an edge where hacking starts, and at that day's midnight", () => {
    const evening = having(friday, stretch(27, "21:00", "23:00"));
    expect(dragged(evening, 0, "start", at(27, "17:10")).landed.start).toBe(at(27, "20:00"));
    expect(dragged(evening, 0, "end", at(28, "05:00")).landed.end).toBe(at(28, "00:00"));
  });
  it("draws an edge under the finger, lands it on the quarter and barely lets it past a stop", () => {
    const evening = having(friday, stretch(27, "21:00", "23:00"));
    const free = dragged(evening, 0, "start", at(27, "21:10"));
    expect([free.drawn.start, free.landed.start]).toEqual([at(27, "21:10"), at(27, "21:15")]);
    expect(free.stopped).toBe(false);
    const past = dragged(evening, 0, "start", at(27, "15:00"));
    expect(past.stopped).toBe(true);
    expect(past.drawn.start).toBeLessThan(at(27, "20:00"));
    expect(past.drawn.start).toBeGreaterThan(at(27, "19:30"));
  });
  it("takes the other edge along an hour before meeting it, up to the end of the day", () => {
    const day = having(saturday, stretch(28, "10:00", "14:00"));
    const landed = (part: Edge, clock: string) => dragged(day, 0, part, at(28, clock)).landed;
    expect(landed("start", "18:00")).toEqual(stretch(28, "18:00", "19:00"));
    expect(landed("end", "07:00")).toEqual(stretch(28, "06:00", "07:00"));
    expect(dragged(day, 0, "start", at(29, "03:00")).landed).toEqual(
      stretch(28, "23:00", "00:00", 29),
    );
  });
  it("stays within its day however far the finger goes round, and follows it back", () => {
    const day = having(saturday, stretch(28, "10:00", "14:00"));
    const room = roomFor(day, 0);
    let wanted = at(28, "14:00");
    const turn = (by: number) => {
      wanted = lapped(room, wanted + by);
      const { landed } = dragged(day, 0, "end", wanted);
      expect(landed.start).toBeGreaterThanOrEqual(saturday.turn);
      expect(landed.end).toBeLessThanOrEqual(saturday.next);
      return landed.end;
    };
    for (let eighth = 0; eighth < 3 * 8; eighth++) turn(LAP / 8);
    expect(turn(10 * HOUR)).toBe(saturday.next);
    expect(turn(-2 * HOUR)).toBe(at(28, "22:00"));
  });
  it("stops at the stretch beside it, and joins it on touching", () => {
    const day = having(saturday, stretch(28, "10:00", "12:00"), stretch(28, "17:00", "20:00"));
    expect(dragged(day, 0, "end", at(28, "19:00")).landed.end).toBe(at(28, "17:00"));
    expect(dragged(day, 1, "whole", at(28, "08:00")).landed.start).toBe(at(28, "12:00"));
    const touching = withStretch(day, 0, stretch(28, "10:00", "17:00"));
    expect(settled(touching).stretches).toEqual([stretch(28, "10:00", "20:00")]);
  });
  it("only ever states hours of that day the API takes", () => {
    const [before, , after] = plan(hours(27, "22:00", "00:00", 28), hours(29, "00:00", "12:00"));
    const day = having(saturday, stretch(28, "12:00", "18:00"), stretch(28, "20:00", "23:00"));
    for (const index of [0, 1]) {
      for (const part of ["start", "end", "whole"] as const) {
        for (let hour = -40; hour < 40; hour++) {
          const { landed } = dragged(day, index, part, at(28, "12:10") + hour * HOUR);
          const moved = settled(withStretch(day, index, landed));
          expect(validAvailability(dialIntervals([before, moved, after]))).toBe(true);
        }
      }
    }
  });
  it("takes the nearest edge in reach, or the stretch under the finger", () => {
    const stretches = [stretch(28, "10:00", "14:00"), stretch(28, "15:00", "20:00")];
    const taken = (clock: string) => heldAt(stretches, at(28, clock), HOUR);
    expect(taken("14:20")).toEqual({ index: 0, part: "end" });
    expect(taken("14:40")).toEqual({ index: 1, part: "start" });
    expect(taken("17:30")).toEqual({ index: 1, part: "whole" });
    expect(taken("22:00")).toBeNull();
    const whole = [stretch(28, "00:00", "00:00", 29)];
    expect(heldAt(whole, at(28, "00:20"), HOUR)?.part).toBe("start");
    expect(heldAt(whole, at(28, "23:40"), HOUR)?.part).toBe("end");
  });
});

describe("a day's break and usual hours (H62)", () => {
  it("adds a stretch in the free hours with the most daylight, touching nothing", () => {
    const added = (day: DialDay) =>
      withAnother(day)?.stretches.find(
        ({ start }) => !day.stretches.some((stated) => stated.start === start),
      );
    expect(added(having(saturday, stretch(28, "08:00", "20:00")))).toEqual(
      stretch(28, "21:00", "23:00"),
    );
    expect(added(having(saturday, stretch(28, "14:00", "20:00")))).toEqual(
      stretch(28, "10:00", "12:00"),
    );
    const two = [stretch(28, "08:00", "14:00"), stretch(28, "17:00", "19:00")];
    expect(added(having(saturday, ...two))).toEqual(stretch(28, "20:30", "22:30"));
    expect(added(having(friday, stretch(27, "20:00", "22:30")))).toEqual(
      stretch(27, "22:45", "23:45"),
    );
  });
  it("adds none without room or past four, and removes the one asked for", () => {
    expect(withAnother(having(saturday, stretch(28, "00:00", "00:00", 29)))).toBeNull();
    expect(withAnother(having(friday, stretch(27, "20:00", "23:00")))).toBeNull();
    const four = having(
      saturday,
      stretch(28, "01:00", "02:00"),
      stretch(28, "08:00", "09:00"),
      stretch(28, "12:00", "13:00"),
      stretch(28, "16:00", "17:00"),
    );
    expect(withAnother(four)).toBeNull();
    expect(without(four, 1).stretches).toHaveLength(3);
    expect(without(four, 1).stretches).not.toContainEqual(stretch(28, "08:00", "09:00"));
  });
  it("starts a day at 8:00, within the event", () => {
    expect(usualHours(friday, event)).toEqual(stretch(27, "20:00", "00:00", 28));
    expect(usualHours(saturday, event)).toEqual(stretch(28, "08:00", "20:00"));
    expect(usualHours(sunday, event)).toEqual(stretch(29, "08:00", "16:00"));
    const early = { ...event, endsAt: new Date(at(29, "09:00")).toISOString() };
    expect(usualHours(sunday, early)).toEqual(stretch(29, "07:00", "09:00"));
  });
});
