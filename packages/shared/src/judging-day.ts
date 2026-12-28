import type { PlanQueue } from "@hackos/shared/judging-plan";
import { type Random, randomFrom } from "@hackos/shared/judging-spread";

/**
 * H29, H30: plays the judging minute by minute on many invented days, with some teams late and talks
 * that run short or long. The estimate says when the queues end if everything goes as planned; this
 * says when they usually end, and when on a bad day.
 */

export interface DayQueue extends Omit<PlanQueue, "teams" | "fullTeams"> {
  mandatory: boolean;
  /** Known teams with a place, in order, and without one. */
  placed: number[];
  toPlace: number[];
  /** Teams inside its rooms now. */
  inside: { teamId: number; minutesLeft: number }[];
}

export interface DayInput {
  projects: number;
  queues: DayQueue[];
  /** The teams of each queue on each day: one possible spread of the projects. */
  days: number[][];
  /** The teams each queue shows. Its end is worked out for these. */
  teams: number[];
  sharedPeople: number[][];
  /** Share of the invented projects with people of another one. */
  sharedProjects: number;
  /** How many invented projects enter each number of queues, besides the mandatory ones. */
  byChallenges: [challenges: number, projects: number][];
  handoffMinutes: number;
}

export interface QueueOutlook {
  id: number;
  rooms: number;
  /** Half of the days it ends later. */
  usualEnd: number;
  /** The fewest teams at each door with which the queue does not end later. */
  places: number;
}

/** Minutes from the start, or from now once it has started. */
export interface Outlook {
  /** The one of the last queue, so the whole and its queues say the same. */
  usualEnd: number;
  /** One day in ten ends later, whatever the spread. */
  badEnd: number;
  queues: QueueOutlook[];
}

/** What every invented day takes for granted, explained in `docs/features/queue-operator.md`. */
const RULES = {
  /** From the call to the door. */
  walkMinutes: [2, 4],
  lateTeams: 0.2,
  lateMinutes: 10,
  /** Each talk lasts this share of the planned time. */
  talk: [0.8, 1.2],
  usualDay: 0.5,
  badDay: 0.9,
} as const;

/** Nothing lasts this long; it only stops a plan that would never end. */
const LONGEST_DAY = 4_000;

const DOOR_OPTIONS = [1, 2, 3];
/** Ending this much later, or less, is not worth more people standing at every door. */
const SAME_END_MINUTES = 10;

const between = ([least, most]: readonly [number, number], share: number) =>
  least + (most - least) * share;

function takeOut<T>(items: T[], random: Random): T {
  const [taken] = items.splice(Math.floor(random() * items.length), 1);
  return taken as T;
}

interface Team {
  id: number;
  known: boolean;
  queues: Set<number>;
  /** Queues an invented team should enter. */
  wanted: number;
}

function pickNumber(shares: [value: number, share: number][], random: Random) {
  let left = random() * shares.reduce((total, [, share]) => total + share, 0);
  for (const [value, share] of shares) {
    left -= share;
    if (left < 0) return value;
  }
  return 0;
}

/** The known teams, some of them left out or others invented until there are `projects`. */
function inventTeams({ projects, queues, byChallenges }: DayInput, most: number, random: Random) {
  const known = new Map<number, Team>();
  for (const queue of queues)
    for (const id of [...queue.placed, ...queue.toPlace]) {
      const team = known.get(id) ?? { id, known: true, queues: new Set(), wanted: 0 };
      team.queues.add(queue.id);
      known.set(id, team);
    }
  const teams = [...known.values()];
  const total = Math.max(projects, most);
  while (teams.length > total) takeOut(teams, random);
  const everybody = queues.filter((queue) => queue.mandatory).length;
  let nextId = Math.max(0, ...known.keys()) + 1;
  while (teams.length < total) {
    const wanted = everybody + pickNumber(byChallenges, random);
    teams.push({ id: nextId, known: false, queues: new Set(), wanted });
    nextId += 1;
  }
  return teams;
}

/** Teams enter or leave a queue at random until it has the number of the day. */
function fitQueue(teams: Team[], id: number, planned: number, random: Random) {
  const members = teams.filter((team) => team.queues.has(id));
  const others = teams.filter((team) => !team.queues.has(id));
  while (members.length > planned) takeOut(members, random).queues.delete(id);
  const eager = others.filter((team) => team.wanted > team.queues.size);
  const calm = others.filter((team) => team.wanted <= team.queues.size);
  for (let missing = planned - members.length; missing > 0; missing -= 1)
    takeOut(eager.length > 0 ? eager : calm, random).queues.add(id);
}

/** Invented teams that are the same people with a second project, usually for another queue. */
function inventSharedPeople(input: DayInput, teams: Team[], random: Random): number[][] {
  const everybody = new Set(input.queues.flatMap((queue) => (queue.mandatory ? queue.id : [])));
  const pool = teams.filter((team) => !team.known);
  const pairs: number[][] = [];
  for (let left = Math.round((input.sharedProjects * pool.length) / 2); left > 0; left -= 1) {
    if (pool.length < 2) break;
    const one = takeOut(pool, random);
    const elsewhere = pool.filter((other) =>
      [...other.queues].every((id) => everybody.has(id) || !one.queues.has(id)),
    );
    const other = takeOut(elsewhere.length > 0 ? elsewhere : [...pool], random);
    pool.splice(pool.indexOf(other), 1);
    pairs.push([one.id, other.id]);
  }
  return pairs;
}

export interface InventedDay {
  /** Every team of each queue, the first one first. */
  order: ReadonlyMap<number, number[]>;
  sharedPeople: number[][];
}

/**
 * One possible event. Teams without a place come in any order: the draw spares them long waits, but
 * the queues end at the same time.
 */
export function inventDay(input: DayInput, day: number): InventedDay {
  const random = randomFrom(day, 1);
  const planned = input.days[day] ?? [];
  const teams = inventTeams(input, Math.max(0, ...planned), random);
  input.queues.forEach(({ id }, index) => {
    fitQueue(teams, id, planned[index] ?? 0, random);
  });
  const order = input.queues.map(({ id, placed }): [number, number[]] => {
    const members = new Set(teams.flatMap((team) => (team.queues.has(id) ? team.id : [])));
    const first = placed.filter((team) => members.delete(team));
    const rest = [...members];
    while (rest.length > 0) first.push(takeOut(rest, random));
    return [id, first];
  });
  return {
    order: new Map(order),
    sharedPeople: [...input.sharedPeople, ...inventSharedPeople(input, teams, random)],
  };
}

interface PlayedRoom {
  doorPlaces: number;
  door: { id: number; arrivesAt: number }[];
  inside: { id: number; until: number } | null;
}

interface PlayedQueue {
  id: number;
  cycle: number;
  waiting: number[];
  rooms: PlayedRoom[];
  finish: number;
}

/** The rules of one day: who arrives when, how long each talk takes and whose people are free. */
class Day {
  readonly queues: PlayedQueue[];
  readonly turns = new Map<number, { start: number; end: number }[]>();
  private readonly busy = new Set<number>();
  private readonly restsUntil = new Map<number, number>();
  private readonly linked = new Map<number, Set<number>>();

  constructor(
    private readonly input: DayInput,
    { order, sharedPeople }: InventedDay,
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
      };
    });
  }

  /** The same team has the same luck in every plan, so two plans differ only in what changed. */
  private luck(kind: number, queue: number, team: number) {
    return randomFrom(this.day, kind, queue, team)();
  }

  private arrival(queue: number, team: number, now: number) {
    const walk = Math.round(between(RULES.walkMinutes, this.luck(2, queue, team)));
    const late = this.luck(3, queue, team) < RULES.lateTeams ? RULES.lateMinutes : 0;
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

  private callNext(queue: PlayedQueue, room: PlayedRoom, now: number): boolean {
    // With no places at the door, a team is called once the room is free.
    const places = Math.max(room.doorPlaces, room.inside ? 0 : 1);
    if (room.door.length >= places) return false;
    const next = queue.waiting.findIndex((team) => this.isFree(team, now));
    if (next === -1) return false;
    const [id] = queue.waiting.splice(next, 1) as [number];
    this.busy.add(id);
    room.door.push({ id, arrivesAt: this.arrival(queue.id, id, now) });
    return true;
  }

  /** The judges take whichever team is there. */
  private letIn(queue: PlayedQueue, room: PlayedRoom, now: number): boolean {
    if (room.inside) return false;
    const here = room.door.findIndex((team) => team.arrivesAt <= now);
    if (here === -1) return false;
    const [{ id }] = room.door.splice(here, 1) as [PlayedRoom["door"][number]];
    const share = between(RULES.talk, this.luck(4, queue.id, id));
    const end = now + Math.max(1, Math.round(queue.cycle * share));
    room.inside = { id, until: end };
    this.turns.set(id, [...(this.turns.get(id) ?? []), { start: now, end }]);
    return true;
  }

  /** False once nobody is left. */
  minute(now: number): boolean {
    const rooms = this.queues.flatMap((queue) => queue.rooms.map((room) => ({ queue, room })));
    for (const { queue, room } of rooms) this.finishTalk(queue, room, now);
    let moved = true;
    while (moved) {
      moved = false;
      for (const { queue, room } of rooms) {
        while (this.callNext(queue, room, now)) moved = true;
        if (this.letIn(queue, room, now)) moved = true;
      }
    }
    return rooms.some(
      ({ queue, room }) => queue.waiting.length > 0 || room.door.length > 0 || room.inside,
    );
  }
}

export function playDay(input: DayInput, invented: InventedDay, day: number) {
  const played = new Day(input, invented, day);
  let now = 0;
  while (now < LONGEST_DAY && played.minute(now)) now += 1;
  return { ends: played.queues.map((queue) => queue.finish), turns: played.turns };
}

const mean = (values: number[]) =>
  values.reduce((sum, value) => sum + value, 0) / Math.max(1, values.length);

const passedBy = (values: number[], share: number) =>
  [...values].sort((a, b) => a - b)[Math.ceil(values.length * share) - 1] ?? 0;

const onUsualDay = (values: number[]) => passedBy(values, RULES.usualDay);
/** The value that only the worst days pass. */
export const onBadDay = (values: number[]) => passedBy(values, RULES.badDay);

/** Every number of places at the door is played on the same days, so only the doors differ. */
export function judgingOutlook(input: DayInput): Outlook {
  const days = input.days.map((_, day) => inventDay(input, day));
  const play = (queues: DayQueue[], invented = days) =>
    invented.map((day, index) => playDay({ ...input, queues }, day, index).ends);
  const anySpread = play(input.queues);
  // Only the projects still to come make the days differ from what is shown.
  const known = input.days.every((teams) =>
    teams.every((own, index) => own === input.teams[index]),
  );
  const shown = known
    ? anySpread
    : play(
        input.queues,
        input.days.map((_, day) =>
          inventDay({ ...input, days: input.days.map(() => input.teams) }, day),
        ),
      );
  const withDoors = DOOR_OPTIONS.map((doorPlaces) =>
    play(
      input.queues.map((queue) => ({
        ...queue,
        rooms: queue.rooms.map((room) => ({ ...room, doorPlaces })),
      })),
    ),
  );
  const endsOf = (played: number[][], index: number) => played.map((ends) => ends[index] ?? 0);
  const badEnd = (played: number[][]) => onBadDay(played.map((ends) => Math.max(0, ...ends)));
  const usualEnds = input.queues.map((_, index) => onUsualDay(endsOf(shown, index)));
  return {
    usualEnd: Math.max(0, ...usualEnds),
    badEnd: Math.max(badEnd(anySpread), badEnd(shown)),
    queues: input.queues.map(({ id, rooms }, index) => {
      const doors = withDoors.map((played) => mean(endsOf(played, index)));
      const best = Math.min(...doors);
      const enough = doors.findIndex((end) => end - best <= SAME_END_MINUTES);
      return {
        id,
        rooms: rooms.length,
        usualEnd: usualEnds[index] ?? 0,
        places: DOOR_OPTIONS[enough] ?? 1,
      };
    }),
  };
}
