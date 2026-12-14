import { describe, expect, it } from "vitest";
import type { PublicScheduleItem } from "@/lib/logistics";
import { currentAndNext } from "./schedule-now";

const at = (hour: number) => new Date(Date.UTC(2027, 1, 20, hour)).toISOString();
const item = (id: number, from: number, to: number) =>
  ({ id, startsAt: at(from), endsAt: at(to) }) as PublicScheduleItem;
const ids = (items: PublicScheduleItem[], hour: number) => {
  const { live, next } = currentAndNext(items, Date.parse(at(hour)));
  return [live.map((entry) => entry.id), next.map((entry) => entry.id)];
};

describe("currentAndNext (H47)", () => {
  const items = [
    item(1, 9, 11),
    item(2, 10, 12),
    item(3, 12, 13),
    item(4, 12, 14),
    item(5, 15, 16),
  ];

  it("returns everything on now and every activity sharing the next start", () => {
    expect(ids(items, 10)).toEqual([
      [1, 2],
      [3, 4],
    ]);
  });

  it("moves an activity from next to now at its start, and drops it at its end", () => {
    expect(ids(items, 12)).toEqual([[3, 4], [5]]);
    expect(ids(items, 14)).toEqual([[], [5]]);
  });

  it("is empty once the program is over or has no items", () => {
    expect(ids(items, 20)).toEqual([[], []]);
    expect(ids([], 10)).toEqual([[], []]);
  });
});
