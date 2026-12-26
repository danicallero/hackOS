import { describe, expect, it } from "vitest";
import { queueEntry, roomView } from "@/test/room-view";
import {
  operatorRows,
  operatorRowsForRooms,
  queuedTeams,
  sortOperatorRows,
} from "./operator-console-model";

const entry = (
  id: number,
  status: string,
  position: number | null = null,
  calledAt = null as string | null,
) => queueEntry(id, status, { position, called_at: calledAt });

describe("queue operator console model", () => {
  it("keeps the attention view focused on called teams and the next waiting team", () => {
    const view = roomView(1, {
      called: [entry(20, "called")],
      next: [entry(21, "waiting", 1), entry(22, "waiting", 2)],
    });

    expect(operatorRows(view, "attention").map((row) => [row.entry.id, row.kind])).toEqual([
      [20, "called"],
      [21, "waiting"],
    ]);
    expect(operatorRows(view, "waiting").map((row) => row.entry.id)).toEqual([21, 22]);
  });

  it("orders called teams before waiting teams and live work", () => {
    const view = roomView(1, {
      active: entry(30, "presenting"),
      called: [entry(31, "called")],
      next: [entry(32, "waiting", 1)],
    });

    expect(sortOperatorRows(operatorRows(view, "all")).map((row) => row.entry.id)).toEqual([
      31, 32, 30,
    ]);
  });

  it("orders called teams by call time, not position (which is null once called)", () => {
    const view = roomView(1, {
      called: [
        entry(50, "called", null, "2026-01-01T00:02:00.000Z"),
        entry(51, "called", null, "2026-01-01T00:01:00.000Z"),
      ],
    });

    expect(sortOperatorRows(operatorRows(view, "all")).map((row) => row.entry.id)).toEqual([
      51, 50,
    ]);
  });

  it("deduplicates waiting teams across rooms serving one shared queue", () => {
    const sharedRoom = roomView(2, {
      challenge: { id: 2, title: "Challenge 2", enterprise_name: "Sponsor", queue_group_id: 9 },
      next: [entry(41, "waiting", 2)],
    });
    const firstRoom = roomView(1, {
      challenge: { id: 1, title: "Challenge 1", enterprise_name: "Sponsor", queue_group_id: 9 },
      next: [entry(40, "waiting", 1), entry(41, "waiting", 2)],
    });

    const rows = operatorRowsForRooms([firstRoom, sharedRoom], "waiting");
    expect(rows.map((row) => row.entry.id)).toEqual([40, 41]);
    expect(rows[0]?.destinationRooms?.map((item) => item.room.id)).toEqual([1, 2]);
  });

  it("counts a team once however many rooms and queues list it, and not the one inside", () => {
    const rooms = [
      roomView(1, {
        active: entry(9, "presenting"),
        called: [entry(1, "called")],
        next: [entry(2, "waiting", 1)],
      }),
      roomView(2, { next: [entry(2, "waiting", 1), entry(3, "waiting", 2)] }),
    ];
    expect(queuedTeams(rooms)).toBe(3);
  });
});
