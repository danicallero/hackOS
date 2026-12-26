import type { JudgingWish } from "@hackos/shared/judging-wish";
import { type DrawInput, type DrawQueue, playOrder, withHours } from "@hackos/shared/queue-draw";
import { describe, expect, it } from "vitest";
import {
  seededDraw as draw,
  gapsBetweenPresentations,
  inventEvent,
  inventMandatoryEvent,
  MANDATORY_SCENARIOS,
  orderBeforeTheDraw,
  SCENARIOS,
} from "../../scripts/queue-draw-scenarios.js";

/** H29, H30: the draw itself, without the database. Fixed seeds, so nothing here is left to luck. */

const seeds = (count: number) => Array.from({ length: count }, (_, index) => `seed ${index}`);
const range = (from: number, count: number) => Array.from({ length: count }, (_, i) => from + i);

function queue(id: number, toPlace: number[], over: Partial<DrawQueue> = {}): DrawQueue {
  return {
    id,
    rooms: 1,
    cycleMinutes: 10,
    preparationMinutes: 2,
    placed: [],
    toPlace,
    ...over,
  };
}

type Wishes = { id: number; wish: JudgingWish }[];

function event(
  queues: DrawQueue[],
  over: Partial<Omit<DrawInput, "teams">> & { teams?: Wishes } = {},
): DrawInput {
  const ids = [...new Set(queues.flatMap((q) => [...q.placed, ...q.toPlace]))];
  return withHours({
    queues,
    teams: ids.map((id) => ({ id, wish: "no_preference" })),
    sharedPeople: [],
    handoffMinutes: 5,
    ...over,
  });
}

const wishing = (ids: number[], wishes: Record<number, JudgingWish>) =>
  ids.map((id) => ({ id, wish: wishes[id] ?? ("no_preference" as const) }));

describe("nobody in two places at once (H30)", () => {
  it.each(Object.entries(SCENARIOS))("%s", (_name, shape) => {
    const input = inventEvent(shape, 3);
    const { timetable, order } = draw(input, "hard rule");
    expect(Math.min(...gapsBetweenPresentations(input, timetable))).toBeGreaterThanOrEqual(0);
    for (const { id, toPlace } of input.queues)
      expect([...(order.get(id) ?? [])].sort((a, b) => a - b)).toEqual(toPlace);
  });

  it("holds when it is impossible to rest, and counts who is left", () => {
    const { timetable, summary } = draw(event([queue(1, [1]), queue(2, [1]), queue(3, [1])]), "x");
    const starts = [...timetable.values()].flat().map((turn) => turn.start);
    expect(starts.sort((a, b) => a - b)).toEqual([0, 10, 20]);
    expect(summary.tightTeams).toBe(1);
  });

  it("treats two projects that share a person as the same people", () => {
    const people = { sharedPeople: [[1, 2]] };
    for (const seed of seeds(20)) {
      const input = event([queue(1, [1, 3, 4, 5, 6]), queue(2, [2, 7, 8, 9, 10])], people);
      const { timetable, summary } = draw(input, seed);
      expect(Math.min(...gapsBetweenPresentations(input, timetable))).toBeGreaterThanOrEqual(5);
      expect(summary.tightTeams).toBe(0);
    }
  });

  it("does not put them in two rooms of the same queue", () => {
    const input = event([queue(1, range(1, 8), { rooms: 2 })], { sharedPeople: [[1, 2]] });
    for (const seed of seeds(20))
      expect(
        Math.min(...gapsBetweenPresentations(input, draw(input, seed).timetable)),
      ).toBeGreaterThanOrEqual(5);
  });
});

describe("rest and waits", () => {
  it("leaves the margin and avoids long waits when there is room for both", () => {
    // The first ten teams are in the three queues, which take four hours.
    const queues = [1, 2, 3].map((id) => queue(id, [...range(1, 10), ...range(id * 100, 14)]));
    const input = event(queues);
    for (const seed of seeds(5)) {
      const gaps = gapsBetweenPresentations(input, draw(input, seed).timetable);
      expect(Math.min(...gaps)).toBeGreaterThanOrEqual(5);
      expect(Math.max(...gaps)).toBeLessThanOrEqual(90);
    }
    const before = gapsBetweenPresentations(
      input,
      playOrder(input, orderBeforeTheDraw(input)).timetable,
    );
    expect(Math.min(...before)).toBeLessThan(5);
  });

  it("puts the rest before the wish", () => {
    // Both turns would fit in the first third only back to back.
    const early = event([queue(1, [1, 2, 3]), queue(2, [1, 4, 5])], {
      teams: wishing([1, 2, 3, 4, 5], { 1: "early" }),
    });
    for (const seed of seeds(20)) expect(draw(early, seed).summary.tightTeams).toBe(0);
  });
});

describe("the wish", () => {
  it("gives everybody their time when there is room", () => {
    const ids = range(1, 30);
    const wishes = Object.fromEntries(
      ids.map((id) => [id, (["early", "middle", "late"] as const)[id % 3]!]),
    );
    const { summary } = draw(event([queue(1, ids)], { teams: wishing(ids, wishes) }), "fits");
    expect(summary.wishes).toEqual({ asked: 30, met: 30 });
  });

  it("measures each team by its own queue, however long the others are", () => {
    const short = range(1, 9);
    const input = event([queue(1, short), queue(2, range(100, 60))], {
      teams: wishing([...short, ...range(100, 60)], { 1: "early", 2: "middle", 3: "late" }),
    });
    for (const seed of seeds(5)) {
      const { summary, timetable } = draw(input, seed);
      const startOf = (id: number) => timetable.get(1)!.find((turn) => turn.teamId === id)!.start;
      expect(summary.wishes).toEqual({ asked: 3, met: 3 });
      expect([startOf(1) < 30, startOf(2) >= 30 && startOf(2) < 60, startOf(3) >= 60]).toEqual([
        true,
        true,
        true,
      ]);
    }
  });

  it("leaves nobody with less than the rest when calls pass over resting teams", () => {
    const input = inventEvent(SCENARIOS["60 teams, 6 challenges, up to 3 rooms"]!, 101);
    const uneven = {
      ...input,
      queues: input.queues.map((q) => ({
        ...q,
        cycleMinutes: q.cycleMinutes * (q.id % 2 ? 1.3 : 0.85),
      })),
    };
    const { order } = draw(input, "uneven rooms");
    expect(playOrder(uneven, order).summary.tightTeams).toBeGreaterThan(0);
    const called = playOrder(uneven, order, { skipResting: true });
    expect(called.summary.tightTeams).toBe(0);
    expect(called.order.get(1)).toHaveLength(input.queues[0]!.toPlace.length);
  });

  it("still meets most wishes when the rooms run 30% late", () => {
    const shape = SCENARIOS["60 teams, 6 challenges, 1 room"]!;
    const rates = range(101, 5).map((number) => {
      const input = inventEvent(shape, number);
      const { order } = draw(input, "late rooms");
      const late = input.queues.map((q) => ({ ...q, cycleMinutes: q.cycleMinutes * 1.3 }));
      const { wishes } = playOrder({ ...input, queues: late }, order).summary;
      return wishes.met / wishes.asked;
    });
    expect(rates.reduce((a, b) => a + b, 0) / rates.length).toBeGreaterThan(0.78);
  }, 30_000);

  it("searches long enough for an event with a mandatory challenge", () => {
    const shape = MANDATORY_SCENARIOS["100 teams, a mandatory challenge with 5 rooms and 12 more"]!;
    const met = [102, 103, 104, 105].map(
      (seed) => draw(inventMandatoryEvent(shape, seed), "x").summary.wishes.met,
    );
    // Of 276 wishes; a search of 100,000 swaps stops at 252.
    expect(met.reduce((sum, wishes) => sum + wishes, 0)).toBeGreaterThanOrEqual(256);
  });

  it("looks at the first presentation of a team in a short and a long queue", () => {
    const others = [...range(2, 8), ...range(20, 40)];
    const input = event([queue(1, range(1, 9)), queue(2, [1, ...range(20, 40)])], {
      teams: wishing([1, ...others], { 1: "late" }),
    });
    for (const seed of seeds(10)) {
      const { summary, timetable } = draw(input, seed);
      const turns = [...timetable.values()].flat().filter((turn) => turn.teamId === 1);
      // The short queue takes 90 minutes, so the last third of what it can choose starts at 60.
      expect(Math.min(...turns.map((turn) => turn.start))).toBeGreaterThanOrEqual(60);
      expect(summary).toMatchObject({ wishes: { asked: 1, met: 1 }, tightTeams: 0 });
      expect(summary.longWaitTeams).toBe(0);
    }
  });

  it("shares a contested time by chance, not by id", () => {
    const ids = range(1, 24);
    const input = event([queue(1, ids)], {
      teams: ids.map((id) => ({ id, wish: "early" })),
    });
    const draws = 300;
    const wins = new Map(ids.map((id) => [id, 0]));
    for (const seed of seeds(draws)) {
      const { timetable } = draw(input, seed);
      for (const turn of timetable.get(1)!)
        if (turn.end <= 80) wins.set(turn.teamId, wins.get(turn.teamId)! + 1);
    }
    const rates = ids.map((id) => wins.get(id)! / draws);
    // A third of the places: 33 %, with a standard deviation of 2.7 points over 300 draws.
    for (const rate of rates) expect(Math.abs(rate - 1 / 3)).toBeLessThan(0.1);
    const half = (from: number) => rates.slice(from, from + 12).reduce((a, b) => a + b, 0) / 12;
    expect(Math.abs(half(0) - half(12))).toBeLessThan(0.04);
  }, 30_000);
});

describe("chance", () => {
  it("gives the same result for the same seed, whatever the order of the data", () => {
    const input = inventEvent(SCENARIOS["60 teams, 6 challenges, 1 room"]!, 2);
    const reversed: DrawInput = {
      ...input,
      teams: [...input.teams].reverse(),
      queues: [...input.queues].reverse().map((q) => ({ ...q, toPlace: [...q.toPlace].reverse() })),
      sharedPeople: [...input.sharedPeople].reverse().map((ids) => [...ids].reverse()),
    };
    const first = draw(input, "again");
    const again = draw(reversed, "again");
    expect([...again.order].sort()).toEqual([...first.order].sort());
    expect(draw(input, "another").order).not.toEqual(first.order);
  });

  it("is not the order of the ids when nobody asks for anything", () => {
    const input = event([queue(1, range(1, 40))]);
    expect(draw(input, "ids").order.get(1)).not.toEqual(range(1, 40));
  });
});

describe("queues that already have teams", () => {
  it("places the new ones after them and around their people", () => {
    const input = event([
      queue(1, [], { placed: [1, 2, 3, 4, 5, 6] }),
      queue(2, [1, 10, 11, 12, 13, 14], { placed: [9] }),
    ]);
    for (const seed of seeds(20)) {
      const { order, timetable, summary } = draw(input, seed);
      expect(order.get(1)).toEqual([]);
      expect(timetable.get(1)!.map((turn) => turn.teamId)).toEqual([1, 2, 3, 4, 5, 6]);
      expect(timetable.get(2)![0]!.teamId).toBe(9);
      expect(summary.tightTeams).toBe(0);
    }
  });

  it("does nothing with nothing to place", () => {
    const { order, summary } = draw(event([queue(1, [])]), "empty");
    expect(order.get(1)).toEqual([]);
    expect(summary).toMatchObject({ teams: 0, tightTeams: 0, longWaitTeams: 0 });
  });
});
