import type { JudgingWish } from "@hackos/shared/judging-wish";
import { queueMinutes } from "@hackos/shared/queue-estimate";

/**
 * H29, H30: the draw that gives every waiting team its place, in all the queues at once. Pure: the
 * same input and random numbers always give the same places. The API draws with a stored seed and
 * the planner plays invented days with it in the browser.
 *
 * Times are minutes from the moment the judging starts (or from now once it has).
 */

export interface DrawQueue {
  id: number;
  /** Teams judged at the same time. */
  rooms: number;
  /** Preparation plus presentation. */
  cycleMinutes: number;
  preparationMinutes: number;
  /** Teams that already have a place, in order. The draw never moves them. */
  placed: number[];
  /** Teams to place after them. */
  toPlace: number[];
}

export interface DrawInput {
  queues: DrawQueue[];
  /** `firstWithin`: minutes it has for its first presentation (`firstWithin`); null, no wish. */
  teams: { id: number; wish: JudgingWish; firstWithin: number | null }[];
  /** Teams that share a person, who can only be in one of them at a time (H30). */
  sharedPeople: number[][];
  /** H30: from the end of a presentation until its people can be called again (H30). */
  handoffMinutes: number;
}

export interface PlannedTurn {
  teamId: number;
  start: number;
  end: number;
}

export interface DrawSummary {
  teams: number;
  wishes: { asked: number; met: number };
  /** Teams with less rest than the margin between two presentations of the same people. */
  tightTeams: number;
  /** Teams that wait longer than `LONG_WAIT_MINUTES` between two presentations. */
  longWaitTeams: number;
  queues: { id: number; teams: number; finish: number }[];
}

export interface DrawResult {
  /** The teams of `toPlace`, in their new order. */
  order: Map<number, number[]>;
  timetable: Map<number, PlannedTurn[]>;
  summary: DrawSummary;
}

export const LONG_WAIT_MINUTES = 90;

const LONG_WAIT_STARTS = 60;
/** How much slower or faster than planned the rooms may go before a wish that was met is missed. */
const RUNS_LATE = 1.3;
const RUNS_EARLY = 0.85;
const RESTARTS = 2;
const SWAPS_PER_TURN = 1_000;
const MAX_SWAPS = 300_000;
const SWAPS_PER_STEP = 4_000;

/** Tuned with `scripts/simulate-queue-draw.ts`; each rule outweighs the ones after it. */
const WEIGHTS = {
  overlap: 100_000,
  overlapPerMinute: 1_000,
  tight: 500,
  belowIdealRest: 6,
  longWait: 60,
  longWaitPerMinute: 3,
  growingWait: 40,
  wish: 20,
  farFromWish: 40,
  nearTheEdge: 10,
  evenWait: 4,
};

export type Random = () => number;

/** sfc32: uniform, small and the same everywhere. Each number of the seed is 32 bits. */
export function randomFrom([one, two, three, start]: readonly [
  number,
  number,
  number,
  number,
]): Random {
  let a = one;
  let b = two;
  let c = three;
  let counter = start;
  const next = () => {
    // `>>> 0` keeps every sum in 32 bits, which is part of the algorithm.
    const t = (a + b + counter) >>> 0;
    counter = (counter + 1) >>> 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) >>> 0;
    c = (c << 21) | (c >>> 11);
    c = (c + t) >>> 0;
    return t / 4_294_967_296;
  };
  for (let i = 0; i < 16; i += 1) next();
  return next;
}

/**
 * The time a team has for its FIRST presentation: until the first of its queues ends. The others
 * come after it, so in several challenges only this stays true whatever their lengths are.
 */
export const firstWithin = (minutesOfItsQueues: number[]) => Math.min(...minutesOfItsQueues);

export function thirdsOf(minutes: number) {
  const third = minutes / 3;
  return {
    early: { from: 0, to: third },
    middle: { from: third, to: 2 * third },
    late: { from: 2 * third, to: minutes },
  };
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

function shuffle<T>(items: T[], random: Random): T[] {
  for (let i = items.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [items[i], items[j]] = [items[j]!, items[i]!];
  }
  return items;
}

/** One team in one queue. A shared queue (H46) judges the team once, so it is one turn. */
interface Turn {
  team: number;
  queue: number;
  start: number;
}

interface Problem {
  teamIds: number[];
  queues: {
    id: number;
    cycle: number;
    rest: number;
    rooms: number;
    placed: number[];
    free: number[];
  }[];
  turns: Turn[];
  /** Turns that need the same people, in groups of two or more. */
  agendas: number[][];
  agendasOfTurn: number[][];
  turnsOfTeam: number[][];
  /** The third each team asked for, or null. */
  wanted: ({ from: number; to: number } | null)[];
  /** Drawn at random: who wins a time that too many teams want. */
  luck: number[];
}

/** The outer thirds are open: a team called past the end of its hours is still late. */
function wantedTimes({ wish, firstWithin }: DrawInput["teams"][number]) {
  if (wish === "no_preference" || firstWithin === null) return null;
  const { from, to } = thirdsOf(firstWithin)[wish];
  return {
    from: wish === "early" ? Number.NEGATIVE_INFINITY : from,
    to: wish === "late" ? Number.POSITIVE_INFINITY : to,
  };
}

function agendasFor(input: DrawInput, teamIndex: Map<number, number>, turnsOfTeam: number[][]) {
  const groups = [
    ...input.teams.map((team) => [team.id]),
    ...input.sharedPeople.map((ids) => [...ids].sort((a, b) => a - b)),
  ];
  const distinct = new Map(groups.map((ids) => [ids.join(), ids]));
  return [...distinct]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([, ids]) => ids.flatMap((id) => turnsOfTeam[teamIndex.get(id) ?? -1] ?? []))
    .filter((turns) => turns.length > 1);
}

/** Everything is put in id order and then shuffled, so no id or date can favour a team. */
function buildProblem(input: DrawInput, random: Random): Problem {
  const teams = shuffle(
    [...input.teams].sort((a, b) => a.id - b.id),
    random,
  );
  const teamIndex = new Map(teams.map((team, index) => [team.id, index]));
  const turns: Turn[] = [];
  const turnsOfTeam: number[][] = teams.map(() => []);
  const addTurns = (teamIds: readonly number[], queue: number) =>
    teamIds.map((id) => {
      const team = teamIndex.get(id);
      if (team === undefined) throw new Error(`Team ${id} is in a queue but not in the draw`);
      turns.push({ team, queue, start: 0 });
      turnsOfTeam[team]?.push(turns.length - 1);
      return turns.length - 1;
    });
  const queues = [...input.queues]
    .sort((a, b) => a.id - b.id)
    .map((queue, index) => ({
      id: queue.id,
      cycle: queue.cycleMinutes,
      rest: input.handoffMinutes,
      rooms: queue.rooms,
      placed: addTurns(queue.placed, index),
      free: addTurns(
        [...queue.toPlace].sort((a, b) => (teamIndex.get(a) ?? 0) - (teamIndex.get(b) ?? 0)),
        index,
      ),
    }));
  const agendas = agendasFor(input, teamIndex, turnsOfTeam);
  const agendasOfTurn: number[][] = turns.map(() => []);
  for (const [index, agenda] of agendas.entries()) {
    for (const turn of agenda) agendasOfTurn[turn]?.push(index);
  }
  return {
    teamIds: teams.map((team) => team.id),
    queues,
    turns,
    agendas,
    agendasOfTurn,
    turnsOfTeam,
    wanted: teams.map(wantedTimes),
    luck: teams.map((_, index) => 0.5 + (index + 1) / teams.length),
  };
}

function gapCost(gap: number, rest: number, cycle: number): number {
  if (gap < 0) return WEIGHTS.overlap - gap * WEIGHTS.overlapPerMinute;
  if (gap < rest) return WEIGHTS.tight * (2 - gap / rest);
  let cost = WEIGHTS.evenWait * (gap / LONG_WAIT_STARTS) ** 2;
  const ideal = 2 * cycle;
  if (gap < ideal && ideal > rest)
    cost += (WEIGHTS.belowIdealRest * (ideal - gap)) / (ideal - rest);
  if (gap > LONG_WAIT_STARTS) {
    const grown = Math.min(1, (gap - LONG_WAIT_STARTS) / (LONG_WAIT_MINUTES - LONG_WAIT_STARTS));
    cost += WEIGHTS.growingWait * grown * grown;
  }
  if (gap > LONG_WAIT_MINUTES)
    cost += WEIGHTS.longWait + WEIGHTS.longWaitPerMinute * (gap - LONG_WAIT_MINUTES);
  return cost;
}

/** Calls `visit` with the rest before each turn that follows another one of the same people. */
function eachGap(
  problem: Problem,
  agenda: number[],
  visit: (gap: number, before: number, after: number) => void,
) {
  const { turns, queues } = problem;
  const startOf = (turn: number) => turns[turn]!.start;
  for (let i = 1; i < agenda.length; i += 1) {
    const moving = agenda[i]!;
    let j = i - 1;
    while (j >= 0 && startOf(agenda[j]!) > startOf(moving)) {
      agenda[j + 1] = agenda[j]!;
      j -= 1;
    }
    agenda[j + 1] = moving;
  }
  let previous = agenda[0]!;
  let free = startOf(previous) + queues[turns[previous]!.queue]!.cycle;
  for (let i = 1; i < agenda.length; i += 1) {
    const turn = agenda[i]!;
    const start = startOf(turn);
    visit(start - free, previous, turn);
    const end = start + queues[turns[turn]!.queue]!.cycle;
    if (end > free) {
      free = end;
      previous = turn;
    }
  }
}

function agendaCost(problem: Problem, index: number): number {
  let cost = 0;
  eachGap(problem, problem.agendas[index]!, (gap, _before, after) => {
    const queue = problem.queues[problem.turns[after]!.queue]!;
    cost += gapCost(gap, queue.rest, queue.cycle);
  });
  return cost;
}

/** What the wish is about: the middle of the first presentation of the team. */
function firstTurn(problem: Problem, team: number): number {
  let first = Number.POSITIVE_INFINITY;
  for (const index of problem.turnsOfTeam[team]!) {
    const turn = problem.turns[index]!;
    first = Math.min(first, turn.start + problem.queues[turn.queue]!.cycle / 2);
  }
  return first;
}

function minutesFromWish(problem: Problem, team: number): number {
  const wanted = problem.wanted[team]!;
  if (!wanted || problem.turnsOfTeam[team]!.length === 0) return 0;
  const first = firstTurn(problem, team);
  return Math.max(0, wanted.from - first, first - wanted.to);
}

/** From 0, safe if the rooms run early or late by the allowance, to 1, on the edge of the third. */
function edgeRisk(problem: Problem, team: number): number {
  const wanted = problem.wanted[team]!;
  if (!wanted || problem.turnsOfTeam[team]!.length === 0) return 0;
  const first = firstTurn(problem, team);
  const latest = wanted.to / RUNS_LATE;
  const earliest = wanted.from / RUNS_EARLY;
  if (wanted.to > 0 && first > latest) return (first - latest) / (wanted.to - latest);
  if (wanted.from > 0 && first < earliest) return (earliest - first) / (earliest - wanted.from);
  return 0;
}

/** Grows with the distance but never past a fixed amount, so no wish can outweigh a rest. */
function wishCost(problem: Problem, team: number): number {
  const away = minutesFromWish(problem, team);
  const cost =
    away === 0
      ? WEIGHTS.nearTheEdge * edgeRisk(problem, team)
      : WEIGHTS.wish + (WEIGHTS.farFromWish * away) / (away + 120);
  return problem.luck[team]! * cost;
}

function totalCost(problem: Problem): number {
  let cost = 0;
  for (let i = 0; i < problem.agendas.length; i += 1) cost += agendaCost(problem, i);
  for (let i = 0; i < problem.wanted.length; i += 1) cost += wishCost(problem, i);
  return cost;
}

/** Fills the places in order, as if nobody ever had to be in two rooms. */
function setDenseTimes(problem: Problem, free: number[][]) {
  for (const [index, queue] of problem.queues.entries()) {
    for (const [place, turn] of [...queue.placed, ...free[index]!].entries()) {
      problem.turns[turn]!.start = Math.floor(place / queue.rooms) * queue.cycle;
    }
  }
}

/**
 * Bounded search by swapping two teams of a queue. It accepts small losses at first and none at
 * the end. Yields between steps so that a server can attend other requests.
 */
function* improve(problem: Problem, free: number[][], random: Random): Generator<void> {
  const { turns } = problem;
  const swappable = free.flatMap((queue, index) =>
    queue.length > 1 ? queue.map((_, place) => ({ queue: index, place })) : [],
  );
  if (swappable.length === 0) return;
  const agendaCosts = problem.agendas.map((_, index) => agendaCost(problem, index));
  const wishCosts = problem.wanted.map((_, index) => wishCost(problem, index));
  const swaps = Math.min(MAX_SWAPS, swappable.length * SWAPS_PER_TURN);

  const touchedAgendas: number[] = [];
  for (let step = 0; step < swaps; step += 1) {
    if (step > 0 && step % SWAPS_PER_STEP === 0) yield;
    const pick = swappable[Math.floor(random() * swappable.length)]!;
    const queue = free[pick.queue]!;
    const other = Math.floor(random() * queue.length);
    const one = queue[pick.place]!;
    const two = queue[other]!;
    const turnOne = turns[one]!;
    const turnTwo = turns[two]!;
    if (turnOne.start === turnTwo.start) continue;

    touchedAgendas.length = 0;
    for (const index of problem.agendasOfTurn[one]!) touchedAgendas.push(index);
    for (const index of problem.agendasOfTurn[two]!) {
      if (!touchedAgendas.includes(index)) touchedAgendas.push(index);
    }
    let before = wishCosts[turnOne.team]! + wishCosts[turnTwo.team]!;
    for (const index of touchedAgendas) before += agendaCosts[index]!;

    const exchange = () => {
      const start = turnOne.start;
      turnOne.start = turnTwo.start;
      turnTwo.start = start;
    };
    exchange();
    const wishOne = wishCost(problem, turnOne.team);
    const wishTwo = wishCost(problem, turnTwo.team);
    let after = wishOne + wishTwo;
    const costs: number[] = [];
    for (const index of touchedAgendas) {
      const cost = agendaCost(problem, index);
      costs.push(cost);
      after += cost;
    }
    const tolerance = Math.max(0, 1 - step / (swaps * 0.8)) * 40;
    if (after - before > tolerance * random()) {
      exchange();
      continue;
    }
    queue[pick.place] = two;
    queue[other] = one;
    wishCosts[turnOne.team] = wishOne;
    wishCosts[turnTwo.team] = wishTwo;
    for (const [i, index] of touchedAgendas.entries()) agendaCosts[index] = costs[i]!;
  }
}

/**
 * H30: plays the queues as they will be called. A room that gets free takes the first team whose
 * people are not in another room, and waits when there is none, so nobody is ever in two places.
 */
function playQueues(problem: Problem, free: number[][], restMinutes = 0): number[][] {
  const busyUntil = problem.agendas.map(() => 0);
  const waiting = problem.queues.map((queue, index) => [...queue.placed, ...free[index]!]);
  const roomFreeAt = problem.queues.map((queue) => new Array<number>(queue.rooms).fill(0));
  const played: number[][] = problem.queues.map(() => []);
  const freeAt = (turn: number) =>
    Math.max(0, ...problem.agendasOfTurn[turn]!.map((agenda) => busyUntil[agenda]!));
  for (;;) {
    let queue = -1;
    let room = -1;
    let now = Number.POSITIVE_INFINITY;
    for (const [index, rooms] of roomFreeAt.entries()) {
      if (waiting[index]!.length === 0) continue;
      for (const [roomIndex, time] of rooms.entries()) {
        if (time < now) {
          now = time;
          queue = index;
          room = roomIndex;
        }
      }
    }
    if (queue === -1) return played;
    const line = waiting[queue]!;
    const next = line.findIndex((turn) => freeAt(turn) <= now);
    if (next === -1) {
      roomFreeAt[queue]![room] = Math.min(...line.map(freeAt));
      continue;
    }
    const [turn] = line.splice(next, 1) as [number];
    const end = now + problem.queues[queue]!.cycle;
    problem.turns[turn]!.start = now;
    for (const agenda of problem.agendasOfTurn[turn]!) busyUntil[agenda] = end + restMinutes;
    roomFreeAt[queue]![room] = end;
    played[queue]!.push(turn);
  }
}

function summarize(problem: Problem): DrawSummary {
  const tight = new Set<number>();
  const long = new Set<number>();
  for (const agenda of problem.agendas) {
    eachGap(problem, agenda, (gap, before, after) => {
      const turn = problem.turns[after]!;
      const teams = [problem.turns[before]!.team, turn.team];
      for (const team of teams) {
        // Sums of fractional minutes can fall a hair short of an exact rest.
        if (gap < problem.queues[turn.queue]!.rest - 0.001) tight.add(team);
        if (gap > LONG_WAIT_MINUTES) long.add(team);
      }
    });
  }
  const asking = problem.wanted.flatMap((wanted, team) =>
    wanted && problem.turnsOfTeam[team]!.length > 0 ? [team] : [],
  );
  return {
    teams: problem.turnsOfTeam.filter((turns) => turns.length > 0).length,
    wishes: {
      asked: asking.length,
      met: asking.filter((team) => minutesFromWish(problem, team) === 0).length,
    },
    tightTeams: tight.size,
    longWaitTeams: long.size,
    queues: problem.queues.map((queue) => {
      const turns = [...queue.placed, ...queue.free];
      return {
        id: queue.id,
        teams: turns.length,
        finish: Math.max(0, ...turns.map((turn) => problem.turns[turn]!.start + queue.cycle)),
      };
    }),
  };
}

/** The draw in small steps; the last value is the result. */
export function* drawSteps(input: DrawInput, random: Random): Generator<void, DrawResult> {
  const problem = buildProblem(input, random);
  let best: { cost: number; played: number[][]; starts: number[] } | null = null;
  for (let restart = 0; restart < RESTARTS; restart += 1) {
    const free = problem.queues.map((queue) => shuffle([...queue.free], random));
    setDenseTimes(problem, free);
    yield* improve(problem, free, random);
    const played = playQueues(problem, free);
    const cost = totalCost(problem);
    if (!best || cost < best.cost)
      best = { cost, played, starts: problem.turns.map((turn) => turn.start) };
    yield;
  }
  if (!best) throw new Error("The draw ran no attempts");
  for (const [index, turn] of problem.turns.entries()) turn.start = best.starts[index]!;
  return resultOf(problem, best.played);
}

function resultOf(problem: Problem, played: number[][]): DrawResult {
  const order = new Map<number, number[]>();
  const timetable = new Map<number, PlannedTurn[]>();
  for (const [index, queue] of problem.queues.entries()) {
    const planned = played[index]!.map((turn) => problem.turns[turn]!);
    const placed = new Set(queue.placed.map((turn) => problem.turns[turn]!));
    order.set(
      queue.id,
      planned.filter((turn) => !placed.has(turn)).map((turn) => problem.teamIds[turn.team]!),
    );
    timetable.set(
      queue.id,
      planned.map(({ team, start }) => ({
        teamId: problem.teamIds[team]!,
        start,
        end: start + queue.cycle,
      })),
    );
  }
  return { order, timetable, summary: summarize(problem) };
}

/** The whole draw at once. It holds the thread, so a server uses `drawSteps`. */
export function draw(input: DrawInput, random: Random): DrawResult {
  const steps = drawSteps(input, random);
  for (;;) {
    const step = steps.next();
    if (step.done) return step.value;
  }
}

/** The timetable and figures of an order decided elsewhere, to compare it with a draw. */
export function playOrder(
  input: DrawInput,
  order: ReadonlyMap<number, number[]>,
  /** As the automatic calls do, which pass over a resting team (H30). */
  { skipResting = false } = {},
): DrawResult {
  const problem = buildProblem(input, randomFrom([0, 0, 0, 0]));
  const teamIndex = new Map(problem.teamIds.map((id, index) => [id, index]));
  const free = problem.queues.map((queue) => {
    const turnOf = new Map(queue.free.map((turn) => [problem.turns[turn]!.team, turn]));
    return (order.get(queue.id) ?? []).map((id) => turnOf.get(teamIndex.get(id)!)!);
  });
  return resultOf(problem, playQueues(problem, free, skipResting ? input.handoffMinutes : 0));
}
