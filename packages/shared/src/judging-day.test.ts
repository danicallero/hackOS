import { describe, expect, it } from "vitest";
import { type DayInput, inventDay, judgingOutlook, playDay } from "./judging-day";

const upTo = (count: number) => Array.from({ length: count }, (_, index) => index + 1);

type Options = Partial<DayInput> & { doorPlaces?: number; rooms?: number[]; planned?: number[] };

/** An invented event: everybody is in queue 1 and one team of every `step` in each of the others. */
function event(
  known: number,
  steps: number[],
  { doorPlaces = 2, rooms = [1], planned, ...own }: Options = {},
): DayInput {
  const members = [
    upTo(known),
    ...steps.map((step, index) => upTo(known).filter((id) => (id + index) % step === 0)),
  ];
  return {
    projects: known,
    queues: members.map((toPlace, index) => ({
      id: index + 1,
      mandatory: index === 0,
      presentationMinutes: 5,
      preparationMinutes: 1,
      rooms: upTo(rooms[index] ?? 1).map(() => ({ doorPlaces, busyFor: 0 })),
      placed: [],
      toPlace,
      inside: [],
    })),
    days: upTo(12).map(() => planned ?? members.map((ids) => ids.length)),
    teams: planned ?? members.map((ids) => ids.length),
    sharedPeople: [],
    sharedProjects: 0,
    byChallenges: [[1, 1]],
    handoffMinutes: 5,
    ...own,
  };
}

const sorted = (ids: number[]) => [...ids].sort((a, b) => a - b);

describe("inventDay (H29)", () => {
  it("has the real teams while nothing changes, the placed ones first", () => {
    const input = event(30, [3]);
    const [general] = input.queues;
    if (!general) throw new Error("no queue");
    general.placed = [9, 4];
    general.toPlace = general.toPlace.filter((id) => id !== 9 && id !== 4);
    const { order } = inventDay(input, 0);
    expect(order.get(1)?.slice(0, 2)).toEqual([9, 4]);
    expect(sorted(order.get(1) ?? [])).toEqual(upTo(30));
    expect(sorted(order.get(2) ?? [])).toEqual(input.queues[1]?.toPlace);
  });

  it("has the teams of each day in each queue, whatever is known", () => {
    for (const known of [0, 30]) {
      const input = event(known, [3, 5], { projects: 50, planned: [50, 20, 7] });
      const orders = [...inventDay(input, 0).order.values()];
      expect(orders.map((ids) => new Set(ids).size)).toEqual([50, 20, 7]);
      expect(new Set(orders.flat()).size).toBe(50);
    }
    const fewer = event(30, [3], { projects: 12, planned: [12, 4] });
    expect([...inventDay(fewer, 0).order.values()].map((ids) => ids.length)).toEqual([12, 4]);
  });

  it("gives invented projects the number of challenges they usually enter", () => {
    const input = event(0, [2, 2], { projects: 40, planned: [40, 20, 20] });
    const { order } = inventDay(input, 0);
    const others = [...(order.get(2) ?? []), ...(order.get(3) ?? [])];
    expect(new Set(others).size).toBe(40);
  });
});

describe("playDay (H29, H30)", () => {
  it("never has the same people in two rooms, nor without their rest", () => {
    const real = event(24, [2, 3], { sharedPeople: [[1, 2, 3]] });
    const invented = event(0, [2], { projects: 20, planned: [20, 8], sharedProjects: 0.5 });
    for (const input of [real, invented]) {
      const day = inventDay(input, 0);
      const { turns } = playDay(input, day, 0);
      expect(day.sharedPeople.length).toBeGreaterThan(0);
      const alone = [...turns.keys()].map((id) => [id]);
      for (const ids of [...day.sharedPeople, ...alone]) {
        const own = ids.flatMap((id) => turns.get(id) ?? []).sort((a, b) => a.start - b.start);
        own.slice(1).forEach((turn, index) => {
          const rest = turn.start - (own[index]?.end ?? 0);
          expect(rest).toBeGreaterThanOrEqual(input.handoffMinutes);
        });
      }
      expect([...turns.values()].flat()).toHaveLength([...day.order.values()].flat().length);
    }
  });

  it("starts with the team that is inside", () => {
    const input = event(4, []);
    const queues = input.queues.map((queue) => ({
      ...queue,
      toPlace: [2, 3, 4],
      rooms: [{ doorPlaces: 1, busyFor: 6 }],
      inside: [{ teamId: 1, minutesLeft: 6 }],
    }));
    const started = { ...input, queues, days: [[3]] };
    const { turns } = playDay(started, inventDay(started, 0), 0);
    const starts = [...turns.values()].flat().map((turn) => turn.start);
    expect(starts).toHaveLength(3);
    expect(Math.min(...starts)).toBeGreaterThanOrEqual(6);
  });
});

describe("judgingOutlook (H29, H34)", () => {
  it("is always the same for the same plan, with a bad day after the usual one", () => {
    const input = event(40, [3, 5]);
    const outlook = judgingOutlook(input);
    expect(judgingOutlook(input)).toEqual(outlook);
    expect(outlook.badEnd).toBeGreaterThanOrEqual(outlook.usualEnd);
    expect(outlook.queues.map((queue) => queue.id)).toEqual([1, 2, 3]);
  });

  it("ends with its last queue, and follows the teams each one shows", () => {
    const input = event(0, [2], { projects: 40, planned: [40, 15] });
    const days = input.days.map((_, day) => [40, 10 + day]);
    const outlookOf = (teams: number[]) => judgingOutlook({ ...input, days, teams });
    const [few, many] = [outlookOf([40, 12]), outlookOf([40, 45])];
    for (const { usualEnd, badEnd, queues } of [few, many]) {
      expect(usualEnd).toBe(Math.max(...queues.map((queue) => queue.usualEnd)));
      expect(badEnd).toBeGreaterThanOrEqual(usualEnd);
    }
    expect(few.queues[1]?.usualEnd).toBeLessThan(few.queues[0]?.usualEnd ?? 0);
    expect(many.queues[1]?.usualEnd).toBe(many.usualEnd);
    expect(many.queues.map((queue) => queue.places)).toEqual(few.queues.map((own) => own.places));
  });

  it("ends a little after the estimate", () => {
    // 60 teams of 6 minutes in 3 rooms are 120 minutes, plus the walk and the late ones.
    const { usualEnd } = judgingOutlook(event(60, [], { rooms: [3] }));
    expect(usualEnd).toBeGreaterThan(118);
    expect(usualEnd).toBeLessThan(145);
  });

  it("asks for a second team at the door when it saves time, whatever the plan has now", () => {
    const at = (doorPlaces: number) =>
      judgingOutlook(event(60, [6], { rooms: [2, 1], doorPlaces }));
    expect(at(2).usualEnd).toBeLessThan(at(1).usualEnd);
    expect(at(1).queues[0]?.places).toBe(2);
    expect(at(3).queues.map((queue) => queue.places)).toEqual(
      at(1).queues.map((queue) => queue.places),
    );
  });
});
