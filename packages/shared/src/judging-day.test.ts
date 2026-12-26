import { describe, expect, it } from "vitest";
import {
  adviseDoors,
  type DayInput,
  type DayQueue,
  inventDay,
  playDay,
  simulateDays,
  teamsByQueues,
} from "./judging-day";

const upTo = (count: number) => Array.from({ length: count }, (_, index) => index + 1);

type Options = Partial<DayInput> & { doorPlaces?: number; rooms?: number[] };

/** An invented event: everybody is in queue 1 and one team of every `step` in each of the others. */
function event(
  projects: number,
  steps: number[],
  { doorPlaces = 2, rooms = [1], ...own }: Options = {},
): DayInput {
  const queue = (id: number, members: number[]): DayQueue => ({
    id,
    teams: members.length,
    presentationMinutes: 5,
    preparationMinutes: 1,
    rooms: Array.from({ length: rooms[id - 1] ?? 1 }, () => ({ doorPlaces, busyFor: 0 })),
    placed: [],
    toPlace: members,
    inside: [],
  });
  return {
    projects,
    queues: [
      queue(1, upTo(projects)),
      ...steps.map((step, index) =>
        queue(
          index + 2,
          upTo(projects).filter((id) => (id + index) % step === 0),
        ),
      ),
    ],
    teams: upTo(projects).map((id) => ({ id, wish: "no_preference" })),
    sharedPeople: [],
    handoffMinutes: 5,
    late: 0,
    missing: 0,
    seed: 1,
    ...own,
  };
}

function run(input: DayInput) {
  const days = simulateDays(input);
  const progress: number[] = [];
  let step = days.next();
  while (!step.done) {
    progress.push(step.value);
    step = days.next();
  }
  return { summary: step.value, progress };
}

const membersOf = (input: DayInput) =>
  inventDay(input, 0).queues.map((queue) => [...queue.placed, ...queue.toPlace]);

describe("inventDay (H29)", () => {
  it("is the real event while nothing changes", () => {
    const input = event(30, [3]);
    expect(membersOf(input)).toEqual(input.queues.map((queue) => queue.toPlace));
  });

  it("has the teams of the plan in each queue, whatever is known", () => {
    for (const known of [event(30, [3, 5]), event(0, [3, 5])]) {
      const members = membersOf({
        ...known,
        projects: 50,
        queues: known.queues.map((queue, index) => ({ ...queue, teams: [50, 20, 7][index] ?? 0 })),
      });
      expect(members.map((ids) => new Set(ids).size)).toEqual([50, 20, 7]);
      expect(new Set(members.flat()).size).toBe(50);
    }
    const fewer = event(30, [3]);
    const queues = fewer.queues.map((queue, index) => ({ ...queue, teams: [12, 4][index] ?? 0 }));
    expect(membersOf({ ...fewer, projects: 12, queues }).map((ids) => ids.length)).toEqual([12, 4]);
  });

  it("counts the teams in several queues", () => {
    expect([...teamsByQueues(event(30, [3]))]).toEqual([
      [1, 20],
      [2, 10],
    ]);
  });
});

describe("playDay (H29, H30, H34)", () => {
  const orderOf = (input: DayInput) =>
    new Map(input.queues.map((queue) => [queue.id, [...queue.toPlace]]));

  it("never has the same people in two rooms, nor without their rest", () => {
    const input = event(24, [2, 3], { late: 0.3, sharedPeople: [[1, 2, 3]] });
    const { turns } = playDay(input, orderOf(input), input.sharedPeople, 0);
    const people = [
      [1, 2, 3],
      ...upTo(24)
        .slice(3)
        .map((id) => [id]),
    ];
    for (const ids of people) {
      const own = ids.flatMap((id) => turns.get(id) ?? []).sort((a, b) => a.start - b.start);
      own.slice(1).forEach((turn, index) => {
        expect(turn.start - own[index]!.end).toBeGreaterThanOrEqual(input.handoffMinutes);
      });
    }
    expect([...turns.values()].flat()).toHaveLength(24 + 12 + 8);
  });

  it("goes on without the teams that never come", () => {
    const input = event(10, [], { missing: 1 });
    const day = playDay(input, orderOf(input), [], 0);
    expect(day.turns.size).toBe(0);
    expect(day.queues[0]?.waiting).toEqual([]);
  });

  it("starts with the team that is inside", () => {
    const input = event(4, [], {});
    const queues = input.queues.map((queue) => ({
      ...queue,
      rooms: [{ doorPlaces: 1, busyFor: 6 }],
      inside: [{ teamId: 1, minutesLeft: 6 }],
    }));
    const { turns } = playDay({ ...input, queues }, new Map([[1, [2, 3, 4]]]), [], 0);
    expect(Math.min(...[...turns.values()].flat().map((turn) => turn.start))).toBe(6);
  });
});

describe("simulateDays (H29)", () => {
  it("repeats the same days with the same seed, and says how far it is", () => {
    const input = event(40, [3, 5], { late: 0.2, missing: 0.05 });
    const first = run(input);
    expect(run(input).summary).toEqual(first.summary);
    expect(run({ ...input, seed: 2 }).summary).not.toEqual(first.summary);
    expect(first.progress.at(-1)).toBe(1);
    expect(first.progress).toEqual([...first.progress].sort((a, b) => a - b));
    expect(first.summary.worstFinish).toBeGreaterThanOrEqual(first.summary.averageFinish);
    expect(first.summary.queues.map((queue) => queue.id)).toEqual([1, 2, 3]);
  });

  it("ends close to the estimate when everybody is on time", () => {
    // 60 teams of 6 minutes in 3 rooms are 120 minutes, plus the walk of the first ones.
    const { summary } = run(event(60, [], { rooms: [3] }));
    expect(summary.averageFinish).toBeGreaterThan(115);
    expect(summary.averageFinish).toBeLessThan(135);
  });

  it("saves time with a second place at the door when teams are late", () => {
    const at = (doorPlaces: number) =>
      run(event(60, [4], { rooms: [2, 1], late: 0.2, doorPlaces })).summary;
    const [one, two] = [at(1), at(2)];
    expect(two.averageFinish).toBeLessThan(one.averageFinish);
    expect(two.queues[0]!.idleMinutes).toBeLessThan(one.queues[0]!.idleMinutes);
  });
});

describe("invented projects of the same people (H30)", () => {
  const pairs = (own: Partial<DayInput>) =>
    inventDay({ ...event(0, []), projects: 60, ...own }, 0).sharedPeople;
  const general = { ...event(0, []).queues[0], teams: 60 } as DayQueue;
  const prize = { ...general, id: 2, teams: 20 };

  it("shares people as often as past years, usually across queues", () => {
    const shared = pairs({ queues: [general, prize], sharedProjects: 0.1 });
    expect(shared.flat()).toHaveLength(6);
    expect(new Set(shared.flat()).size).toBe(6);
    expect(pairs({ queues: [general, prize] })).toEqual([]);
  });

  it("keeps their turns apart, as the draw does", () => {
    const input: DayInput = {
      ...event(0, []),
      projects: 20,
      queues: [
        { ...general, teams: 20 },
        { ...prize, teams: 8 },
      ],
      sharedProjects: 0.5,
    };
    const day = inventDay(input, 0);
    const order = new Map(day.queues.map((queue) => [queue.id, queue.toPlace]));
    const { turns } = playDay(input, order, day.sharedPeople, 0);
    expect(day.sharedPeople.length).toBeGreaterThan(0);
    for (const ids of day.sharedPeople) {
      const own = ids.flatMap((id) => turns.get(id) ?? []).sort((a, b) => a.start - b.start);
      for (const [index, turn] of own.entries())
        expect(turn.start).toBeGreaterThanOrEqual(own[index - 1]?.end ?? 0);
    }
  });

  it("enters as many queues as past projects did", () => {
    const input = {
      ...event(0, []),
      projects: 60,
      queues: [prize, { ...prize, id: 3 }, { ...prize, id: 4 }],
      queuesPerProject: [[1, 1]] as [number, number][],
    };
    expect([...teamsByQueues(input)]).toEqual([[1, 60]]);
  });
});

describe("adviseDoors (H34)", () => {
  const advise = (own: Options) => {
    const steps = adviseDoors(event(60, [4], { rooms: [2, 1], ...own }));
    let step = steps.next();
    while (!step.done) step = steps.next();
    return step.value;
  };

  it("is one team when everybody comes on time, whatever the plan has now", () => {
    expect(advise({ late: 0, doorPlaces: 3 })).toMatchObject([
      { id: 1, places: 1, laterWithLess: null },
      { id: 2, places: 1, laterWithLess: null },
    ]);
  });

  it("is more when teams are late, and says what one less would cost", () => {
    const [general] = advise({ late: 0.3 });
    expect(general?.places).toBeGreaterThan(1);
    expect(general?.laterWithLess).toBeGreaterThan(10);
  });
});
