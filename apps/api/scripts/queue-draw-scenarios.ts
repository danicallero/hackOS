import { queueMinutes } from "@hackos/shared/queue-estimate";
import type {
  DrawInput,
  DrawQueue,
  DrawResult,
  JudgingWish,
} from "../src/modules/queue/draw-engine.js";
import { firstWithin } from "../src/modules/queue/wish-hours.js";

/** Invented events to try the draw on (H29, H30). The same shape and number always give the same. */
export interface Scenario {
  teams: number;
  challenges: number;
  /** Rooms of the busiest queue; the rest get theirs in proportion to their teams. */
  rooms: number;
  maxChallengesPerTeam: number;
  /** 2: some challenges are popular. More: most teams are in a few and the others stay short. */
  unevenness: number;
  /** Share of the teams that ask for early, middle and late. */
  wishes: { early: number; middle: number; late: number };
}

const WISHES = { early: 0.45, middle: 0.1, late: 0.15 };

export const SCENARIOS: Record<string, Scenario> = {
  "20 teams, 3 challenges, 1 room": scenario(20, 3, 1),
  "60 teams, 6 challenges, 1 room": scenario(60, 6, 1),
  "60 teams, 6 challenges, up to 3 rooms": scenario(60, 6, 3),
  "150 teams, 10 challenges, 1 room": scenario(150, 10, 1),
  "150 teams, 10 challenges, up to 4 rooms": scenario(150, 10, 4),
  "60 teams, 6 very uneven challenges, 1 room": scenario(60, 6, 1, 4),
  "150 teams, 10 very uneven challenges, up to 3 rooms": scenario(150, 10, 3, 4),
};

function scenario(teams: number, challenges: number, rooms: number, unevenness = 2): Scenario {
  return {
    teams,
    challenges,
    rooms,
    maxChallengesPerTeam: Math.min(4, challenges),
    unevenness,
    wishes: WISHES,
  };
}

/**
 * Everybody presents to one mandatory challenge and picks up to three of twelve others. Two of the
 * companies have two rooms and another one judges its two challenges in one queue (H46).
 */
export interface MandatoryScenario {
  teams: number;
  mandatoryRooms: number;
}

export const MANDATORY_SCENARIOS: Record<string, MandatoryScenario> = Object.fromEntries(
  [60, 100, 150].flatMap((teams) =>
    [1, 3, 5, 8].map((mandatoryRooms) => [
      `${teams} teams, a mandatory challenge with ${mandatoryRooms} room${mandatoryRooms === 1 ? "" : "s"} and 12 more`,
      { teams, mandatoryRooms },
    ]),
  ),
);

export function inventMandatoryEvent(shape: MandatoryScenario, seed = 1): DrawInput {
  const random = inventedRandom(seed);
  const teams = Array.from({ length: shape.teams }, (_, index) => ({
    id: index + 1,
    wish: wishOf(random(), WISHES),
  }));
  // Eleven queues for the twelve challenges, because two of them share the first one.
  const optional: Set<number>[] = Array.from({ length: 11 }, () => new Set());
  for (const { id } of teams) {
    const wanted = Math.floor(random() * 4);
    const chosen = new Set<number>();
    while (chosen.size < wanted) chosen.add(Math.floor(random() ** 1.5 * 12));
    for (const challenge of chosen) optional[challenge % 11]?.add(id);
  }
  const times = { cycleMinutes: 10, preparationMinutes: 2, placed: [] };
  const queues = [
    { id: 1, rooms: shape.mandatoryRooms, ...times, toPlace: teams.map(({ id }) => id) },
    ...optional.map((ids, index) => ({
      id: index + 2,
      rooms: index === 1 || index === 2 ? 2 : 1,
      ...times,
      toPlace: [...ids],
    })),
  ];
  const sharedPeople = teams.flatMap(({ id }) =>
    id < shape.teams && random() < 0.1 ? [[id, id + 1]] : [],
  );
  return withHours({ queues, teams, sharedPeople, handoffMinutes: 5 });
}

/** A small generator, enough to invent data; the draw has its own. */
export function inventedRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

function wishOf(roll: number, wishes: Scenario["wishes"]): JudgingWish {
  if (roll < wishes.early) return "early";
  if (roll < wishes.early + wishes.middle) return "middle";
  if (roll < wishes.early + wishes.middle + wishes.late) return "late";
  return "no_preference";
}

export function inventEvent(shape: Scenario, seed = 1): DrawInput {
  const random = inventedRandom(seed);
  const teams = Array.from({ length: shape.teams }, (_, index) => ({
    id: index + 1,
    wish: wishOf(random(), shape.wishes),
  }));
  const queued: number[][] = Array.from({ length: shape.challenges }, () => []);
  for (const { id } of teams) {
    const wanted = 1 + Math.floor(random() ** 1.5 * shape.maxChallengesPerTeam);
    const chosen = new Set<number>();
    while (chosen.size < wanted)
      chosen.add(Math.floor(random() ** shape.unevenness * shape.challenges));
    for (const challenge of chosen) queued[challenge]?.push(id);
  }
  const busiest = Math.max(...queued.map((ids) => ids.length));
  const queues = queued.map((toPlace, index) => {
    const preparationMinutes = 2;
    return {
      id: index + 1,
      rooms: Math.max(1, Math.round((toPlace.length / busiest) * shape.rooms)),
      cycleMinutes: preparationMinutes + 3 + (index % 3),
      preparationMinutes,
      placed: [],
      toPlace,
    };
  });
  // One in ten teams shares a person with the next one.
  const sharedPeople = teams.flatMap(({ id }) =>
    id < shape.teams && random() < 0.1 ? [[id, id + 1]] : [],
  );
  return withHours({ queues, teams, sharedPeople, handoffMinutes: 5 });
}

/** The hours each team saw when it chose, from the teams of its queues. */
export function withHours(
  input: Omit<DrawInput, "teams"> & { teams: { id: number; wish: JudgingWish }[] },
): DrawInput {
  const minutes = (queue: DrawQueue) => {
    const room = { paused: false, capacity: 0, atDoor: 0, team: null };
    return queueMinutes(
      {
        presentationMinutes: queue.cycleMinutes - queue.preparationMinutes,
        preparationMinutes: queue.preparationMinutes,
        started: false,
        rooms: Array.from({ length: queue.rooms }, () => room),
      },
      queue.placed.length + queue.toPlace.length,
    );
  };
  const queues = input.queues.map((queue) => ({
    teams: new Set([...queue.placed, ...queue.toPlace]),
    minutes: minutes(queue),
  }));
  return {
    ...input,
    teams: input.teams.map((team) => {
      const own = queues.filter((queue) => queue.teams.has(team.id));
      return {
        ...team,
        firstWithin: own.length > 0 ? firstWithin(own.map((queue) => queue.minutes)) : null,
      };
    }),
  };
}

/** The order before the draw existed: by id, with early first, middle in the middle, late last. */
export function orderBeforeTheDraw(input: DrawInput): Map<number, number[]> {
  const wishes = new Map(input.teams.map((team) => [team.id, team.wish]));
  return new Map(
    input.queues.map((queue) => {
      const last = Math.max(queue.toPlace.length - 1, 0);
      const target = { early: -1, middle: last / 2, late: last + 1 };
      const keyed = queue.toPlace.map((id, index) => {
        const wish = wishes.get(id) ?? "no_preference";
        return { id, index, at: wish === "no_preference" ? index : target[wish] };
      });
      keyed.sort((a, b) => a.at - b.at || a.index - b.index);
      return [queue.id, keyed.map(({ id }) => id)];
    }),
  );
}

export function plainShuffle(input: DrawInput, seed: number): Map<number, number[]> {
  const random = inventedRandom(seed);
  return new Map(
    input.queues.map((queue) => {
      const keyed = queue.toPlace.map((id) => ({ id, key: random() }));
      return [queue.id, keyed.sort((a, b) => a.key - b.key).map(({ id }) => id)];
    }),
  );
}

/** Minutes between consecutive presentations of the same people. Negative is an overlap. */
export function gapsBetweenPresentations(
  input: DrawInput,
  timetable: DrawResult["timetable"],
): number[] {
  const turns = [...timetable.values()].flat();
  const groups = [...input.teams.map((team) => [team.id]), ...input.sharedPeople];
  return groups.flatMap((ids) => {
    const own = turns.filter((turn) => ids.includes(turn.teamId)).sort((a, b) => a.start - b.start);
    return own.slice(1).map((turn, index) => turn.start - (own[index]?.end ?? turn.start));
  });
}

/** When each team would present if a room never had to skip anybody. */
export function timetableWithoutSkips(
  input: DrawInput,
  order: ReadonlyMap<number, number[]>,
): DrawResult["timetable"] {
  return new Map(
    input.queues.map((queue) => [
      queue.id,
      (order.get(queue.id) ?? []).map((teamId, place) => {
        const start = Math.floor(place / queue.rooms) * queue.cycleMinutes;
        return { teamId, start, end: start + queue.cycleMinutes };
      }),
    ]),
  );
}
