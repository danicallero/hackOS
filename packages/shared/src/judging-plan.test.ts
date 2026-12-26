import { describe, expect, it } from "vitest";
import {
  fewestRooms,
  judgingPlan,
  type PlanQueue,
  scaledTeams,
  turnsOfRooms,
  turnWaits,
} from "./judging-plan";

const queue = (teams: number, rooms: number, own: Partial<PlanQueue> = {}): PlanQueue => ({
  id: 1,
  teams,
  presentationMinutes: 5,
  preparationMinutes: 1,
  rooms: Array.from({ length: rooms }, () => ({ doorPlaces: 2, busyFor: 0 })),
  ...own,
});

describe("judgingPlan (H29, H39)", () => {
  it("says when each queue and the whole judging end, and the rooms that would be enough", () => {
    const plan = judgingPlan([queue(100, 3), queue(28, 1, { id: 2, preparationMinutes: 2 })], 200);
    expect(plan.queues.get(1)).toEqual({ id: 1, finishesIn: 204, roomsNeeded: 4, fits: false });
    expect(plan.queues.get(2)).toEqual({ id: 2, finishesIn: 196, roomsNeeded: 1, fits: true });
    expect(plan).toMatchObject({ rooms: 4, finishesIn: 204, roomsNeeded: 5, teamsAtDoors: 8 });
  });

  it("needs a room more just after the last team that fits", () => {
    for (const [presentationMinutes, preparationMinutes, perRoom] of [
      [5, 1, 33],
      [5, 2, 28],
      [8, 2, 20],
    ] as const)
      for (const rooms of [1, 2, 3, 4, 5, 6]) {
        const own = { presentationMinutes, preparationMinutes };
        expect(fewestRooms(queue(perRoom * rooms, 0, own), 200)).toBe(rooms);
        expect(fewestRooms(queue(perRoom * rooms + 1, 0, own), 200)).toBe(rooms + 1);
      }
  });

  it("has no end while a queue with teams has no room, and asks for none without teams", () => {
    const plan = judgingPlan([queue(10, 0), queue(0, 0, { id: 2 })], 60);
    expect(plan.finishesIn).toBeNull();
    expect(plan.queues.get(1)).toMatchObject({ finishesIn: null, roomsNeeded: 1, fits: false });
    expect(plan.queues.get(2)).toMatchObject({ finishesIn: 0, roomsNeeded: 0, fits: true });
  });

  it("does not say whether it fits without an end, nor promises rooms that would not help", () => {
    expect(judgingPlan([queue(10, 1)], null).queues.get(1)).toMatchObject({
      fits: null,
      roomsNeeded: null,
    });
    expect(judgingPlan([queue(10, 1)], 5).roomsNeeded).toBeNull();
  });

  it("counts what the team inside has left before the next one", () => {
    const rooms = [
      { doorPlaces: 1, busyFor: 4 },
      { doorPlaces: 0, busyFor: 0 },
    ];
    const under = queue(3, 0, { rooms });
    expect(turnsOfRooms(under)).toEqual([
      { freeIn: 4, doneIn: 10, teams: 1 },
      { freeIn: 0, doneIn: 12, teams: 2 },
    ]);
    expect(judgingPlan([{ ...under, teams: 0 }], 60).finishesIn).toBe(4);
  });
});

describe("turnWaits (H39)", () => {
  it("counts each team's wait from the start, and a second room halves it", () => {
    const one = queue(4, 1);
    const [cycle] = turnsOfRooms(queue(1, 1)).map((room) => room.doneIn);
    if (cycle === undefined) throw new Error("no room");
    expect(turnWaits(one)).toEqual({ average: 1.5 * cycle, longest: 3 * cycle });
    expect(turnWaits({ ...one, rooms: [...one.rooms, ...one.rooms] })).toEqual({
      average: 0.5 * cycle,
      longest: cycle,
    });
  });

  it("has no wait without a room or without teams", () => {
    expect(turnWaits(queue(4, 0))).toBeNull();
    expect(turnWaits(queue(0, 2))).toBeNull();
  });
});

describe("scaledTeams (H29)", () => {
  it("keeps the share of each queue, and every project in the mandatory one", () => {
    const prize = { teams: 12, mandatory: false };
    expect(scaledTeams(prize, 40, 100)).toBe(30);
    expect(scaledTeams(prize, 40, 40)).toBe(12);
    expect(scaledTeams({ teams: 1, mandatory: false }, 40, 5)).toBe(1);
    expect(scaledTeams({ teams: 38, mandatory: true }, 40, 100)).toBe(100);
    expect(scaledTeams({ teams: 0, mandatory: false }, 0, 100)).toBe(0);
    expect(scaledTeams({ teams: 0, mandatory: true }, 0, 100)).toBe(100);
  });
});
