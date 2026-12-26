import { describe, expect, it } from "vitest";
import {
  callEstimates,
  type EstimateQueue,
  type EstimateRoom,
  paceFigures,
  queueStep,
  roomsToEndWithin,
} from "./queue-estimate.js";

/** H32, H38, H39: properties of the estimate; the cases live in the API's estimates.test.ts. */

const room = (over: Partial<EstimateRoom> = {}): EstimateRoom => ({
  paused: false,
  capacity: 1,
  atDoor: 0,
  team: null,
  ...over,
});
const queue = (over: Partial<EstimateQueue> = {}): EstimateQueue => ({
  presentationMinutes: 8,
  preparationMinutes: 2,
  startsInMinutes: 0,
  started: true,
  rooms: [room()],
  ...over,
});
const waits = (of: EstimateQueue, teams = 12) =>
  Array.from({ length: teams }, (_, i) => callEstimates(of)(i + 1));

describe("callEstimates", () => {
  const teams = [
    null,
    { presenting: false, elapsedMinutes: 1 },
    { presenting: true, elapsedMinutes: 3 },
    { presenting: true, elapsedMinutes: 40 },
  ];
  const states = teams.flatMap((team) =>
    [0, 1, 3].flatMap((capacity) =>
      [0, 2].flatMap((atDoor) =>
        [true, false].flatMap((paused) =>
          [null, 0, 15].map((startsInMinutes) =>
            queue({
              startsInMinutes,
              started: startsInMinutes !== 15,
              rooms: [room({ team, capacity, atDoor, paused }), room({ paused })],
            }),
          ),
        ),
      ),
    ),
  );

  it("is never negative nor before the start, and keeps the order of the queue", () => {
    for (const state of states) {
      const shown = waits(state);
      expect(shown[0]).toBeGreaterThanOrEqual(state.startsInMinutes ?? 0);
      expect(shown).toEqual([...shown].sort((a, b) => a - b));
    }
  });

  it("never calls a resting team before its rest ends, nor earlier than its turn (H30)", () => {
    for (const state of states) {
      const callIn = callEstimates(state);
      for (const [i, turn] of waits(state).entries()) {
        expect(callIn(i + 1, 25)).toBe(Math.max(turn, 25));
        expect(callIn(i + 1, 0)).toBe(turn);
      }
    }
  });

  it("never rises as the minutes go by", () => {
    for (const state of states) {
      const later: EstimateQueue = {
        ...state,
        startsInMinutes: state.startsInMinutes && state.startsInMinutes - 1,
        rooms: state.rooms.map((r) => ({
          ...r,
          team: r.team && { ...r.team, elapsedMinutes: r.team.elapsedMinutes + 1 },
        })),
      };
      const before = waits(state);
      for (const [index, minutes] of waits(later).entries()) {
        expect(minutes).toBeLessThanOrEqual(before[index] as number);
      }
    }
  });

  it("works for a queue without rooms", () => {
    expect(waits(queue({ rooms: [] }), 2)).toEqual([10, 20]);
    expect(waits(queue({ rooms: [], startsInMinutes: 30, started: false }), 2)).toEqual([40, 50]);
  });
});

describe("queueStep", () => {
  it("ignores the clock and follows the rank and the rooms in use", () => {
    const at = (elapsedMinutes: number) =>
      queue({ rooms: [room({ team: { presenting: true, elapsedMinutes } }), room()] });
    expect(queueStep(at(1), 3)).toBe(queueStep(at(7), 3));
    expect(queueStep(at(1), 3)).toBe(15);
    expect(queueStep(queue(), 3)).toBe(30);
  });
});

describe("paceFigures", () => {
  it("ends with the last team, not at an average between rooms", () => {
    const figures = paceFigures(queue({ rooms: [room(), room(), room()] }), {
      pendingTeams: 4,
      remainingMinutes: 16,
      targetMinutes: 8,
    });
    expect(figures).toMatchObject({ requiredMinutes: 20, insufficientTime: true });
    expect(figures.effectiveMinutesPerTeam).toBe(6);
  });

  it("asks for no change when nothing is pending or no close is set", () => {
    const none = { pendingTeams: 0, remainingMinutes: 0, targetMinutes: 8 };
    expect(paceFigures(queue(), none)).toMatchObject({
      requiredMinutes: 0,
      suggestedMinutesPerTeam: null,
      effectiveMinutesPerTeam: 8,
    });
    const open = { pendingTeams: 9, remainingMinutes: null, targetMinutes: 8 };
    expect(paceFigures(queue(), open)).toMatchObject({ requiredMinutes: 90, autoAdjusted: false });
  });
});

describe("roomsToEndWithin", () => {
  it("counts from the rooms the queue has, and one when it has none", () => {
    expect(roomsToEndWithin(queue({ rooms: [] }), 12, 60)).toBe(2);
    expect(roomsToEndWithin(queue(), 12, 60)).toBe(2);
    expect(roomsToEndWithin(queue({ rooms: [room(), room(), room()] }), 12, 60)).toBe(3);
  });

  it("agrees with the end of the queue, and no smaller number is enough", () => {
    const rooms = roomsToEndWithin(queue(), 23, 50) as number;
    const endWith = (count: number) =>
      paceFigures(queue({ rooms: Array.from({ length: count }, () => room()) }), {
        pendingTeams: 23,
        remainingMinutes: null,
        targetMinutes: 8,
      }).requiredMinutes;
    expect(endWith(rooms)).toBeLessThanOrEqual(50);
    expect(endWith(rooms - 1)).toBeGreaterThan(50);
  });

  it("is null when not even one turn fits", () => {
    expect(roomsToEndWithin(queue({ startsInMinutes: 30 }), 4, 39)).toBeNull();
    expect(roomsToEndWithin(queue({ startsInMinutes: 30 }), 4, 40)).toBe(4);
  });
});
