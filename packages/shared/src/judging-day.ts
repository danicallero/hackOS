import type { PlanQueue } from "@hackos/shared/judging-plan";
import type { JudgingWish } from "@hackos/shared/judging-wish";
import {
  type DrawInput,
  drawSteps,
  LONG_WAIT_MINUTES,
  type Random,
  randomFrom,
  withHours,
} from "@hackos/shared/queue-draw";

/**
 * H29, H30: plays the judging minute by minute, with teams that arrive late or never and talks that
 * run short or long. The estimate says when the queues end if everything goes as planned; this says
 * how far off that may be.
 */

export interface DayQueue extends PlanQueue {
  /** Known teams with a place, in order, and without one. */
  placed: number[];
  toPlace: number[];
  /** Teams inside its rooms now. */
  inside: { teamId: number; minutesLeft: number }[];
}

export interface DayInput {
  projects: number;
  queues: DayQueue[];
  teams: { id: number; wish: JudgingWish }[];
  sharedPeople: number[][];
  /** Share of the projects with people of another one, for invented teams. Else, as in the known. */
  sharedProjects?: number;
  /** How many projects enter each number of queues, when no team is known to copy. */
  queuesPerProject?: [queues: number, projects: number][];
  handoffMinutes: number;
  /** Shares of the teams, from 0 to 1. */
  late: number;
  missing: number;
  /** The same seed and plan always give the same days. */
  seed: number;
}

export interface QueueDays {
  id: number;
  averageFinish: number;
  worstFinish: number;
  /** Minutes in which one of its rooms was empty with teams left, on average. */
  idleMinutes: number;
  /** From the call to the start of the presentation. */
  doorMinutes: number;
}

export interface DaySummary {
  /** Minutes from the start, or from now once it has started. */
  averageFinish: number;
  worstFinish: number;
  /** Teams that wait over an hour and a half between two presentations, on average. */
  longWaitTeams: number;
  days: number;
  queues: QueueDays[];
}

/** What the simulation takes for granted, shown beside its results. */
export const DAY_RULES = {
  walkMinutes: [2, 4],
  lateMinutes: 10,
  /** At the door, before another team takes the place of one that does not come. */
  patienceMinutes: 10,
  /** Each talk lasts this share of the planned time. */
  talk: [0.8, 1.2],
  days: 12,
} as const;

/** The orders are drawn a few times and each is played on several days: drawing is the slow part. */
const DRAWS = 3;
const DAYS_PER_DRAW = DAY_RULES.days / DRAWS;
/** Nothing lasts this long; it only stops a plan that would never end. */
const LONGEST_DAY = 4_000;

const numbered = (...[a = 0, b = 0, c = 0, d = 0]: number[]): Random => randomFrom([a, b, c, d]);

const between = ([least, most]: readonly [number, number], share: number) =>
  least + (most - least) * share;

function takeOut<T>(items: T[], random: Random): T {
  const [taken] = items.splice(Math.floor(random() * items.length), 1);
  return taken as T;
}

interface InventedTeam {
  id: number;
  wish: JudgingWish;
  queues: Set<number>;
  /** Queues it should enter, when there was no team to copy. */
  wanted?: number;
}

function pickNumber(shares: [value: number, share: number][], random: Random) {
  let left = random() * shares.reduce((total, [, share]) => total + share, 0);
  for (const [value, share] of shares) {
    left -= share;
    if (left < 0) return value;
  }
  return undefined;
}

/** The known teams, some of them left out or repeated until there are `projects`. */
function inventTeams(input: DayInput, random: Random): InventedTeam[] {
  const { projects, queues, teams } = input;
  const entered = new Map(teams.map(({ id }) => [id, new Set<number>()]));
  for (const queue of queues)
    for (const id of [...queue.placed, ...queue.toPlace]) entered.get(id)?.add(queue.id);
  const known = teams.map(
    ({ id, wish }): InventedTeam => ({ id, wish, queues: new Set(entered.get(id)) }),
  );
  const chosen = [...known];
  const total = Math.max(projects, ...queues.map((queue) => queue.teams));
  while (chosen.length > total) takeOut(chosen, random);
  let nextId = Math.max(0, ...teams.map((team) => team.id)) + 1;
  while (chosen.length < total) {
    const like = known[Math.floor(random() * known.length)];
    chosen.push({
      id: nextId,
      wish: like?.wish ?? "no_preference",
      queues: new Set(like?.queues),
      wanted: like ? undefined : pickNumber(input.queuesPerProject ?? [], random),
    });
    nextId += 1;
  }
  return chosen;
}

/** Teams enter or leave a queue at random until it has the number of the plan. */
function fitQueues(teams: InventedTeam[], queues: DayQueue[], random: Random) {
  for (const { id, teams: planned } of queues) {
    const members = teams.filter((team) => team.queues.has(id));
    const others = teams.filter((team) => !team.queues.has(id));
    while (members.length > planned) takeOut(members, random).queues.delete(id);
    const eager = others.filter((team) => (team.wanted ?? 0) > team.queues.size);
    const calm = others.filter((team) => (team.wanted ?? 0) <= team.queues.size);
    for (let missing = planned - members.length; missing > 0; missing -= 1)
      takeOut(eager.length > 0 ? eager : calm, random).queues.add(id);
  }
}

/**
 * Invented teams that are the same people with a second project, usually for another queue. Their
 * turns clash like those of any real pair.
 */
function inventSharedPeople(input: DayInput, teams: InventedTeam[], random: Random): number[][] {
  const known = new Set(input.teams.map((team) => team.id));
  const present = new Set(teams.map((team) => team.id));
  const real = input.sharedPeople
    .map((ids) => ids.filter((id) => present.has(id)))
    .filter((ids) => ids.length > 1);
  const share =
    input.sharedProjects ?? new Set(input.sharedPeople.flat()).size / Math.max(1, known.size);
  const pool = teams.filter((team) => !known.has(team.id));
  const everyone = new Set(
    input.queues.flatMap((queue) => (queue.teams >= teams.length ? queue.id : [])),
  );
  const pairs: number[][] = [];
  for (let left = Math.round((share * pool.length) / 2); left > 0 && pool.length > 1; left -= 1) {
    const one = takeOut(pool, random);
    const elsewhere = pool.filter((other) =>
      [...other.queues].every((id) => everyone.has(id) || !one.queues.has(id)),
    );
    const other = takeOut(elsewhere.length > 0 ? elsewhere : [...pool], random);
    pool.splice(pool.indexOf(other), 1);
    pairs.push([one.id, other.id]);
  }
  return [...real, ...pairs];
}

/** One possible event with the numbers of the plan. */
export function inventDay(input: DayInput, draw: number): DrawInput {
  const random = numbered(input.seed, draw, 1);
  const teams = inventTeams(input, random);
  fitQueues(teams, input.queues, random);
  return withHours({
    teams: teams.map(({ id, wish }) => ({ id, wish })),
    sharedPeople: inventSharedPeople(input, teams, random),
    handoffMinutes: input.handoffMinutes,
    queues: input.queues.map((queue) => {
      const members = new Set(teams.flatMap((team) => (team.queues.has(queue.id) ? team.id : [])));
      const placed = queue.placed.filter((id) => members.delete(id));
      return {
        id: queue.id,
        rooms: Math.max(1, queue.rooms.length),
        cycleMinutes: queue.presentationMinutes + queue.preparationMinutes,
        preparationMinutes: queue.preparationMinutes,
        placed,
        toPlace: [...members],
      };
    }),
  });
}

/** How many teams are in each number of queues, in one possible event of the plan. */
export function teamsByQueues(input: DayInput): Map<number, number> {
  const times = new Map<number, number>();
  for (const queue of inventDay(input, 0).queues)
    for (const id of [...queue.placed, ...queue.toPlace]) times.set(id, (times.get(id) ?? 0) + 1);
  const counts = new Map<number, number>();
  for (const queues of times.values()) counts.set(queues, (counts.get(queues) ?? 0) + 1);
  return new Map([...counts].sort(([a], [b]) => a - b));
}

interface CalledTeam {
  id: number;
  calledAt: number;
  arrivesAt: number;
}

interface PlayedRoom {
  doorPlaces: number;
  door: CalledTeam[];
  inside: { id: number; until: number } | null;
}

interface PlayedQueue {
  id: number;
  cycle: number;
  waiting: number[];
  rooms: PlayedRoom[];
  finish: number;
  idleMinutes: number;
  doorMinutes: number[];
}

/** The rules of one day: who arrives when, how long each talk takes and whose people are free. */
class Day {
  readonly queues: PlayedQueue[];
  readonly turns = new Map<number, { start: number; end: number }[]>();
  private readonly busy = new Set<number>();
  private readonly restsUntil = new Map<number, number>();
  private readonly missedOnce = new Set<string>();
  private readonly linked = new Map<number, Set<number>>();

  constructor(
    private readonly input: DayInput,
    order: ReadonlyMap<number, number[]>,
    sharedPeople: number[][],
    private readonly day: number,
  ) {
    for (const ids of sharedPeople)
      for (const id of ids)
        this.linked.set(id, new Set([...(this.linked.get(id) ?? [id]), ...ids]));
    this.queues = input.queues.map((queue) => {
      const inside = queue.inside.map(({ teamId, minutesLeft }) => {
        this.busy.add(teamId);
        return { id: teamId, until: Math.ceil(minutesLeft) };
      });
      const rooms = [...queue.rooms].sort((a, b) => b.busyFor - a.busyFor);
      return {
        id: queue.id,
        cycle: queue.presentationMinutes + queue.preparationMinutes,
        waiting: [...(order.get(queue.id) ?? [])],
        rooms: rooms.map((room, index) => ({
          doorPlaces: room.doorPlaces,
          door: [],
          inside: inside[index] ?? null,
        })),
        finish: 0,
        idleMinutes: 0,
        doorMinutes: [],
      };
    });
  }

  /** The same team has the same luck in every plan, so two plans differ only in what changed. */
  private luck(kind: number, queue: number, team: number) {
    return randomFrom([this.input.seed * 1_000 + this.day, kind, queue, team])();
  }

  private arrival(queue: number, team: number, now: number) {
    if (this.luck(1, queue, team) < this.input.missing) return Number.POSITIVE_INFINITY;
    const walk = Math.round(between(DAY_RULES.walkMinutes, this.luck(2, queue, team)));
    const late = this.luck(3, queue, team) < this.input.late ? DAY_RULES.lateMinutes : 0;
    return now + walk + late;
  }

  private isFree(team: number, now: number) {
    for (const id of this.linked.get(team) ?? [team])
      if (this.busy.has(id) || (this.restsUntil.get(id) ?? 0) > now) return false;
    return true;
  }

  private finishTalk(queue: PlayedQueue, room: PlayedRoom, now: number) {
    if (!room.inside || room.inside.until > now) return;
    this.busy.delete(room.inside.id);
    this.restsUntil.set(room.inside.id, now + this.input.handoffMinutes);
    queue.finish = now;
    room.inside = null;
  }

  /** H34: a team that does not come goes to the end of the queue, and out of it the second time. */
  private giveUpOnMissing(queue: PlayedQueue, room: PlayedRoom, now: number) {
    if (room.inside) return;
    const hasGone = (team: CalledTeam) =>
      team.arrivesAt === Number.POSITIVE_INFINITY &&
      now - team.calledAt >= DAY_RULES.patienceMinutes;
    for (const { id } of room.door.filter(hasGone)) {
      this.busy.delete(id);
      const key = `${queue.id}:${id}`;
      if (!this.missedOnce.has(key)) queue.waiting.push(id);
      this.missedOnce.add(key);
    }
    room.door = room.door.filter((team) => !hasGone(team));
  }

  private callNext(queue: PlayedQueue, room: PlayedRoom, now: number): boolean {
    // With no places at the door, a team is called once the room is free.
    const places = Math.max(room.doorPlaces, room.inside ? 0 : 1);
    if (room.door.length >= places) return false;
    const next = queue.waiting.findIndex((team) => this.isFree(team, now));
    if (next === -1) return false;
    const [id] = queue.waiting.splice(next, 1) as [number];
    this.busy.add(id);
    room.door.push({ id, calledAt: now, arrivesAt: this.arrival(queue.id, id, now) });
    return true;
  }

  /** The judges take whichever team is there. */
  private letIn(queue: PlayedQueue, room: PlayedRoom, now: number): boolean {
    if (room.inside) return false;
    const here = room.door.findIndex((team) => team.arrivesAt <= now);
    if (here === -1) return false;
    const [team] = room.door.splice(here, 1) as [CalledTeam];
    const share = between(DAY_RULES.talk, this.luck(4, queue.id, team.id));
    const end = now + Math.max(1, Math.round(queue.cycle * share));
    room.inside = { id: team.id, until: end };
    queue.doorMinutes.push(now - team.calledAt);
    this.turns.set(team.id, [...(this.turns.get(team.id) ?? []), { start: now, end }]);
    return true;
  }

  /** False once nobody is left. */
  minute(now: number): boolean {
    const rooms = this.queues.flatMap((queue) => queue.rooms.map((room) => ({ queue, room })));
    for (const { queue, room } of rooms) {
      this.finishTalk(queue, room, now);
      this.giveUpOnMissing(queue, room, now);
    }
    let moved = true;
    while (moved) {
      moved = false;
      for (const { queue, room } of rooms) {
        while (this.callNext(queue, room, now)) moved = true;
        if (this.letIn(queue, room, now)) moved = true;
      }
    }
    let goesOn = false;
    for (const { queue, room } of rooms) {
      const left = queue.waiting.length > 0 || room.door.length > 0;
      if (left && !room.inside) queue.idleMinutes += 1;
      if (left || room.inside) goesOn = true;
    }
    return goesOn;
  }
}

/** `order`: every team of each queue, the first one first. */
export function playDay(
  input: DayInput,
  order: ReadonlyMap<number, number[]>,
  sharedPeople: number[][],
  day: number,
) {
  const played = new Day(input, order, sharedPeople, day);
  let now = 0;
  while (now < LONGEST_DAY && played.minute(now)) now += 1;
  const waitsLong = (own: { start: number; end: number }[]) =>
    own.some((turn, index) => {
      const before = own[index - 1];
      return before !== undefined && turn.start - before.end > LONG_WAIT_MINUTES;
    });
  return {
    finish: Math.max(0, ...played.queues.map((queue) => queue.finish)),
    longWaitTeams: [...played.turns.values()].filter(waitsLong).length,
    turns: played.turns,
    queues: played.queues,
  };
}

interface DrawnEvent {
  order: ReadonlyMap<number, number[]>;
  sharedPeople: number[][];
}

/** The order of the queues in a few possible events. Yields the share done, from 0 to 1. */
function* drawEvents(input: DayInput): Generator<number, DrawnEvent[]> {
  const events: DrawnEvent[] = [];
  for (let draw = 0; draw < DRAWS; draw += 1) {
    const event = inventDay(input, draw);
    const steps = drawSteps(event, numbered(input.seed, draw, 2));
    let step = steps.next();
    while (!step.done) {
      yield draw / DRAWS;
      step = steps.next();
    }
    const drawn = step.value.order;
    events.push({
      order: new Map(
        event.queues.map(({ id, placed }) => [id, [...placed, ...(drawn.get(id) ?? [])]]),
      ),
      sharedPeople: event.sharedPeople,
    });
    yield (draw + 1) / DRAWS;
  }
  return events;
}

const playEvents = (input: DayInput, events: DrawnEvent[]) =>
  summarize(
    input,
    events.flatMap(({ order, sharedPeople }, draw) =>
      Array.from({ length: DAYS_PER_DRAW }, (_, day) =>
        playDay(input, order, sharedPeople, draw * DAYS_PER_DRAW + day),
      ),
    ),
  );

/** Yields the share done, from 0 to 1, so that the caller can show it and stop. */
export function* simulateDays(input: DayInput): Generator<number, DaySummary> {
  return playEvents(input, yield* drawEvents(input));
}

const DOOR_OPTIONS = [1, 2, 3];
/** Ending this much later, or less, is not worth more people standing at every door. */
const SAME_END_MINUTES = 10;

export interface DoorAdvice {
  id: number;
  /** The fewest teams at each door with which the queue does not end later. */
  places: number;
  /** How much later it would end with one team less at each door. Null when there is no less. */
  laterWithLess: number | null;
}

/**
 * How many teams should wait at each door. Every number is played on the same days. More teams at a
 * door are also more teams that no other room can call, so the smallest that is enough wins.
 */
export function* adviseDoors(input: DayInput): Generator<number, DoorAdvice[]> {
  const events = yield* drawEvents(input);
  const played = DOOR_OPTIONS.map((places) => {
    const queues = input.queues.map((queue) => ({
      ...queue,
      rooms: queue.rooms.map((room) => ({ ...room, doorPlaces: places })),
    }));
    return playEvents({ ...input, queues }, events).queues;
  });
  return input.queues.map(({ id }, index) => {
    const ends = played.map((queues) => queues[index]?.averageFinish ?? 0);
    const best = Math.min(...ends);
    const chosen = ends.findIndex((end) => end - best <= SAME_END_MINUTES);
    const less = ends[chosen - 1];
    return {
      id,
      places: DOOR_OPTIONS[chosen] ?? 1,
      laterWithLess: less === undefined ? null : Math.round(less - (ends[chosen] ?? 0)),
    };
  });
}

const mean = (values: number[]) =>
  values.reduce((sum, value) => sum + value, 0) / Math.max(1, values.length);

function summarize(input: DayInput, days: ReturnType<typeof playDay>[]): DaySummary {
  const spread = (ends: number[]) => ({
    averageFinish: mean(ends),
    worstFinish: Math.max(0, ...ends),
  });
  return {
    ...spread(days.map((day) => day.finish)),
    longWaitTeams: mean(days.map((day) => day.longWaitTeams)),
    days: days.length,
    queues: input.queues.map(({ id }, index) => {
      const own = days.flatMap((day) => day.queues[index] ?? []);
      return {
        id,
        ...spread(own.map((queue) => queue.finish)),
        idleMinutes: mean(own.map((queue) => queue.idleMinutes)),
        doorMinutes: mean(own.flatMap((queue) => queue.doorMinutes)),
      };
    }),
  };
}
