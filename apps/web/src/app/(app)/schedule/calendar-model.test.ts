import { describe, expect, it } from "vitest";
import type { PublicScheduleItem } from "@/lib/logistics";
import { calendarLanes, instantAt, minutesFrom } from "./calendar-model";

const item = (id: number, startsAt: string, endsAt: string) =>
  ({ id, startsAt, endsAt }) as PublicScheduleItem;

describe("schedule calendar geometry", () => {
  it("separates overlaps, reuses lanes and splits overnight activities", () => {
    const rows = calendarLanes(
      [
        item(1, "2026-10-10T09:00:00Z", "2026-10-10T11:00:00Z"),
        item(2, "2026-10-10T10:00:00Z", "2026-10-10T12:00:00Z"),
        item(3, "2026-10-10T11:00:00Z", "2026-10-10T12:00:00Z"),
        item(4, "2026-10-10T23:00:00Z", "2026-10-11T01:00:00Z"),
      ],
      "2026-10-10",
      2,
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
  it("converts event-zone wall time across days and refuses missing DST time", () => {
    expect(minutesFrom("2026-03-29T01:30:00Z", "2026-03-28", "Europe/Madrid")).toBe(1650);
    expect(instantAt(1650, "2026-03-28", "Europe/Madrid")).toBe("2026-03-29T01:30:00.000Z");
    expect(instantAt(1590, "2026-03-28", "Europe/Madrid")).toBeNull();
  });
});
