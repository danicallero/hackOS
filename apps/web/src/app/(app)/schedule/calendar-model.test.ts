import { describe, expect, it } from "vitest";
import type { PublicScheduleItem } from "@/lib/logistics";
import {
  calendarDays,
  calendarLanes,
  createdRange,
  draggedRange,
  eventDays,
  instantAt,
  nudgedRange,
  rowSpan,
} from "./calendar-model";

const item = (id: number, startsAt: string, endsAt: string) =>
  ({ id, startsAt, endsAt }) as PublicScheduleItem;
const madrid = "Europe/Madrid";

describe("schedule calendar layout", () => {
  it("separates overlaps, reuses lanes and splits overnight activities", () => {
    const rows = calendarLanes(
      [
        item(1, "2026-10-10T09:00:00Z", "2026-10-10T11:00:00Z"),
        item(2, "2026-10-10T10:00:00Z", "2026-10-10T12:00:00Z"),
        item(3, "2026-10-10T11:00:00Z", "2026-10-10T12:00:00Z"),
        item(4, "2026-10-10T23:00:00Z", "2026-10-11T01:00:00Z"),
      ],
      ["2026-10-10", "2026-10-11"],
      "UTC",
    );
    expect(rows[0].map((p) => [p.item.id, p.lane])).toEqual([
      [1, 0],
      [2, 1],
      [3, 0],
      [4, 0],
    ]);
    expect(rows[1].map((p) => [p.item.id, p.start, p.end])).toEqual([[4, 0, 60]]);
  });

  it("draws short pieces 30 minutes wide inside the day and lanes them by that width", () => {
    const [row] = calendarLanes(
      [
        item(1, "2026-10-10T10:00:00Z", "2026-10-10T10:05:00Z"),
        item(2, "2026-10-10T10:10:00Z", "2026-10-10T10:15:00Z"),
        item(3, "2026-10-10T23:50:00Z", "2026-10-11T00:00:00Z"),
      ],
      ["2026-10-10"],
      "UTC",
    );
    expect(row.map((p) => [p.item.id, p.start, p.end, p.lane])).toEqual([
      [1, 600, 630, 0],
      [2, 610, 640, 1],
      [3, 1410, 1440, 0],
    ]);
  });

  it("draws an activity whose autumn wall-clock end precedes its start", () => {
    // 02:45 CEST to 02:15 CET.
    const repeated = item(1, "2026-10-25T00:45:00Z", "2026-10-25T01:15:00Z");
    const days = calendarDays([repeated], [], "", madrid);
    expect(days).toEqual(["2026-10-25"]);
    expect(calendarLanes([repeated], days, madrid)[0]).toMatchObject([{ start: 165, end: 195 }]);
  });
});

describe("schedule calendar days", () => {
  it("lists only event, activity and picked days", () => {
    const event = { eventStartsAt: "2026-10-10T08:00:00Z", eventEndsAt: "2026-10-12T00:00:00Z" };
    expect(
      calendarDays(
        [item(1, "2027-03-01T10:00:00Z", "2027-03-01T11:00:00Z")],
        eventDays(event, "UTC"),
        "2026-10-20",
        "UTC",
      ),
    ).toEqual(["2026-10-10", "2026-10-11", "2026-10-20", "2027-03-01"]);
    expect(eventDays(null, "UTC")).toEqual([]);
    expect(eventDays({ eventStartsAt: null, eventEndsAt: null }, "UTC")).toEqual([]);
  });

  it("ignores a picked date before 2000", () => {
    expect(calendarDays([], [], "0002-10-20", "UTC")).toEqual([]);
    expect(calendarDays([], [], "2000-01-01", "UTC")).toEqual(["2000-01-01"]);
  });

  it("maps minutes through the day list and ends 24:00 on the next calendar date", () => {
    const days = ["2026-10-10", "2026-10-20"];
    const late = item(1, "2026-10-20T23:00:00Z", "2026-10-21T00:00:00Z");
    expect(rowSpan(late, days, "UTC")).toEqual({ start: 2820, end: 2880 });
    expect(instantAt(1440, days, "UTC", "end")).toBe("2026-10-11T00:00:00.000Z");
    expect(instantAt(1440, days, "UTC")).toBe("2026-10-20T00:00:00.000Z");
    expect(createdRange({ start: 1380, end: 1440 }, days, "UTC")).toEqual({
      startsAt: "2026-10-10T23:00:00.000Z",
      endsAt: "2026-10-11T00:00:00.000Z",
    });
  });
});

describe("schedule calendar edits", () => {
  const days = ["2026-03-28", "2026-03-29"];
  // 23:00 to 01:00 event time, the night before the spring change.
  const night = item(1, "2026-03-28T22:00:00Z", "2026-03-29T00:00:00Z");

  it("refuses a wall time skipped by daylight saving", () => {
    expect(instantAt(1590, days, madrid)).toBeNull();
    expect(createdRange({ start: 1590, end: 1620 }, days, madrid)).toBeNull();
  });

  it("keeps the real duration of a move across daylight saving", () => {
    const span = rowSpan(night, days, madrid);
    expect(
      draggedRange(night, "move", { start: span.start + 120, end: span.end + 120 }, days, madrid),
    ).toEqual({ startsAt: "2026-03-29T00:00:00.000Z", endsAt: "2026-03-29T02:00:00.000Z" });
  });

  it("converts only the resized edge", () => {
    const repeated = item(2, "2026-10-25T01:15:00Z", "2026-10-25T03:00:00Z");
    const span = rowSpan(repeated, ["2026-10-25"], madrid);
    expect(
      draggedRange(repeated, "end", { ...span, end: span.end + 30 }, ["2026-10-25"], madrid),
    ).toEqual({ startsAt: repeated.startsAt, endsAt: "2026-10-25T03:30:00.000Z" });
  });

  it("steps real time across the spring gap and past the last row", () => {
    // 01:30 event time; the next half hour on the clock is 03:00.
    const before = item(3, "2026-03-29T00:30:00Z", "2026-03-29T00:45:00Z");
    expect(nudgedRange(before, "move", 30)).toEqual({
      startsAt: "2026-03-29T01:00:00.000Z",
      endsAt: "2026-03-29T01:15:00.000Z",
    });
    expect(nudgedRange(night, "move", 1440).startsAt).toBe("2026-03-29T22:00:00.000Z");
  });

  it("never shortens a short activity past its length nor lengthens it", () => {
    const short = item(4, "2026-10-10T10:00:00.000Z", "2026-10-10T10:15:00.000Z");
    const same = { startsAt: short.startsAt, endsAt: short.endsAt };
    expect(nudgedRange(short, "end", -30)).toEqual(same);
    expect(nudgedRange(short, "start", 30)).toEqual(same);
    expect(nudgedRange(night, "end", -600).endsAt).toBe("2026-03-28T22:30:00.000Z");
  });
});
