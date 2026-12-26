import type { DayInput, DoorAdvice } from "@hackos/shared/judging-day";
import {
  expectedTeams,
  type Guess,
  guessJudging,
  type JudgingGuess,
  type PastYear,
} from "@hackos/shared/judging-guess";
import {
  type JudgingPlan,
  type JudgingPlannerData,
  judgingPlan,
  type PastEditionShape,
  type PlanChanges,
  type PlannerQueue,
  type PlannerRoom,
  type PlannerShape,
  scaledTeams,
} from "@hackos/shared/judging-plan";

/**
 * H29, H39: the plan kept in the browser. It only holds what differs from the event, so everything
 * else follows the event as it changes. Trial queues and rooms have negative ids.
 */

/** `from` is the value of the event when it was changed. */
interface Edit<T> {
  from: T;
  to: T;
}

const QUEUE_FIELDS = ["teams", "doorPlaces", "presentationMinutes", "preparationMinutes"] as const;
export type QueueField = (typeof QUEUE_FIELDS)[number];
/** The ones that belong to the event and can be applied to it. */
const EVENT_FIELDS = ["doorPlaces", "presentationMinutes", "preparationMinutes"] as const;
type EventField = (typeof EVENT_FIELDS)[number];

interface TrialQueue extends Record<QueueField, number> {
  id: number;
  name: string;
  /** The queue of an earlier edition it copies, while its teams follow the number of projects. */
  pastId?: number;
  teamsTyped?: boolean;
}

export interface PlanDraft {
  /** An earlier edition to take the queues from, instead of this event's. */
  source: string | null;
  projects: number | null;
  /** ISO; null follows the event. */
  startsAt: string | null;
  endsAt: string | null;
  marginMinutes: number | null;
  queues: Record<number, Partial<Record<QueueField, Edit<number>>>>;
  rooms: Record<number, Edit<number | null>>;
  trialQueues: TrialQueue[];
  trialRooms: { id: number; name: string; queueId: number | null }[];
  seed: number;
}

export const EMPTY_PLAN: PlanDraft = {
  source: null,
  projects: null,
  startsAt: null,
  endsAt: null,
  marginMinutes: null,
  queues: {},
  rooms: {},
  trialQueues: [],
  trialRooms: [],
  seed: 1,
};

export interface PlanRoomView {
  id: number;
  name: string;
  trial: boolean;
  queueId: number | null;
  /** The queue it serves in the event, when the plan moves it. */
  movedFrom: number | null | undefined;
  busy: boolean;
  stopped: boolean;
  busyFor: number;
  doorPlaces: number;
}

export interface PlanQueueView extends Record<QueueField, number> {
  id: number;
  name: string;
  enterpriseName: string | null;
  trial: boolean;
  mandatory: boolean;
  shared: boolean;
  /** Its times are those of the teams already judged. */
  observed: boolean;
  /** The figures of the event that the plan changes. */
  real: Partial<Record<QueueField, number>>;
  /** The teams come from past years, not from a typed number. */
  guess?: Guess;
  rooms: PlanRoomView[];
}

export interface PlanView {
  queues: PlanQueueView[];
  /** Without a queue. */
  spareRooms: PlanRoomView[];
  projects: number;
  /** Of the event or of the earlier edition. Null when nobody has entered yet. */
  knownProjects: number;
  /** Fills in what is still to come, until there are as many projects or somebody types. */
  guess: JudgingGuess | null;
  peoplePerTeam: number | null;
  /** ISO of minute 0: the start, or now once it has started. Null without hours. */
  origin: string | null;
  endsAt: string | null;
  /** From the origin to the end. Null without an end. */
  length: number | null;
  marginMinutes: number;
  plan: JudgingPlan;
}

const MARGIN_SHARE = 1 / 6;
const MARGIN_STEP = 5;
export const defaultMargin = (length: number) =>
  Math.round((length * MARGIN_SHARE) / MARGIN_STEP) * MARGIN_STEP;

const minutesBetween = (from: string, to: string) =>
  (new Date(to).getTime() - new Date(from).getTime()) / 60_000;

function hoursOf(data: JudgingPlannerData, draft: PlanDraft) {
  const startsAt = draft.startsAt ?? data.startsAt;
  const underWay = data.started || (startsAt !== null && startsAt <= data.now);
  const origin = underWay ? data.now : startsAt;
  const endsAt = draft.endsAt ?? data.endsAt;
  const length = origin && endsAt ? Math.max(0, minutesBetween(origin, endsAt)) : null;
  return {
    origin,
    endsAt,
    length,
    marginMinutes: draft.marginMinutes ?? defaultMargin(length ?? 0),
  };
}

const countTeams = (queue: PlannerQueue) => queue.placed.length + queue.toPlace.length;

/** The value now, or the plan's while the two differ. */
const edited = <T>(edit: Edit<T> | undefined, now: T) =>
  edit && edit.to !== now ? edit.to : undefined;

function realQueue(
  queue: PlannerQueue,
  edits: PlanDraft["queues"][number] = {},
  teams: number,
): Omit<PlanQueueView, "rooms"> {
  const configured: Record<QueueField, number> = {
    teams: countTeams(queue),
    doorPlaces: queue.doorPlaces,
    presentationMinutes: queue.presentationMinutes,
    preparationMinutes: queue.preparationMinutes,
  };
  const pace = queue.observed ?? queue;
  const now: Record<QueueField, number> = {
    ...configured,
    teams,
    presentationMinutes: pace.presentationMinutes,
    preparationMinutes: pace.preparationMinutes,
  };
  const real: PlanQueueView["real"] = {};
  const values = { ...now };
  for (const field of QUEUE_FIELDS) {
    const to = edited(edits[field], configured[field]);
    if (to !== undefined) values[field] = to;
    if (values[field] !== now[field] || (field === "teams" && values.teams !== configured.teams))
      real[field] = configured[field];
  }
  return {
    ...values,
    id: queue.id,
    name: queue.name,
    enterpriseName: queue.enterpriseName,
    trial: false,
    mandatory: queue.mandatory,
    shared: queue.challenges > 1,
    observed:
      queue.observed !== null &&
      values.presentationMinutes === now.presentationMinutes &&
      values.preparationMinutes === now.preparationMinutes,
    real,
  };
}

/** Null once there are as many projects as past years say, or no more can come. */
export function activeGuess(data: JudgingPlannerData, years: PastYear[]): JudgingGuess | null {
  if (data.started || !data.submissionsOpen) return null;
  const guess = guessJudging(years, {
    people: data.people,
    projects: data.projects,
    queues: data.queues.map((queue) => ({ ...queue, teams: countTeams(queue) })),
  });
  return guess && guess.projects.value > data.projects ? guess : null;
}

const shapeOf = (data: JudgingPlannerData, past: PastEditionShape | null): PlannerShape =>
  past ?? data;

function queueViews(
  data: JudgingPlannerData,
  past: PastEditionShape | null,
  draft: PlanDraft,
  projects: number,
  guess: JudgingGuess | null,
): Omit<PlanQueueView, "rooms">[] {
  const known = shapeOf(data, past).projects;
  const scaled = (queue: PlannerQueue) =>
    data.started && !past
      ? countTeams(queue)
      : scaledTeams({ teams: countTeams(queue), mandatory: queue.mandatory }, known, projects);
  const real = draft.source
    ? []
    : data.queues.map((queue) => {
        const share = projects > known ? guess?.shares.get(queue.id) : undefined;
        const expected =
          share && expectedTeams(share, { teams: countTeams(queue), projects: known }, projects);
        const own = realQueue(queue, draft.queues[queue.id], expected?.value ?? scaled(queue));
        return own.teams === expected?.value ? { ...own, guess: expected } : own;
      });
  const trial = draft.trialQueues.map((queue) => {
    const copied = past?.queues.find((own) => own.id === queue.pastId);
    return {
      id: queue.id,
      name: queue.name,
      teams: copied && !queue.teamsTyped ? scaled(copied) : queue.teams,
      doorPlaces: queue.doorPlaces,
      presentationMinutes: queue.presentationMinutes,
      preparationMinutes: queue.preparationMinutes,
      enterpriseName: null,
      trial: true,
      mandatory: copied?.mandatory ?? false,
      shared: false,
      observed: false,
      real: {},
    };
  });
  return [...real, ...trial];
}

function roomViews(
  data: JudgingPlannerData,
  draft: PlanDraft,
  nameOf: (room: PlannerRoom) => string,
  queues: Map<number, Omit<PlanQueueView, "rooms">>,
): PlanRoomView[] {
  const placedIn = (id: number | null) => (id !== null && queues.has(id) ? id : null);
  const real = data.rooms.map((room) => {
    const to = edited(draft.rooms[room.id], room.queueId);
    // A room with teams stays where it is, whatever the plan said before they were called.
    const queueId = placedIn(to === undefined || room.busy ? room.queueId : to);
    const moved = queueId !== room.queueId && !draft.source;
    return {
      id: room.id,
      name: nameOf(room),
      trial: false,
      queueId,
      movedFrom: moved ? room.queueId : undefined,
      busy: room.busy,
      stopped: room.stopped,
      busyFor: room.inside?.minutesLeft ?? 0,
      doorPlaces: moved || room.doorPlaces === null ? -1 : room.doorPlaces,
    };
  });
  const trial = draft.trialRooms.map((room) => ({
    id: room.id,
    name: room.name,
    trial: true,
    queueId: placedIn(room.queueId),
    movedFrom: undefined,
    busy: false,
    stopped: false,
    busyFor: 0,
    doorPlaces: -1,
  }));
  const all = [...real, ...trial];
  return all.map((room) => {
    const queue = room.queueId === null ? undefined : queues.get(room.queueId);
    const alone = all.filter((other) => other.queueId === room.queueId).length === 1;
    const follows =
      room.doorPlaces < 0 || (alone && queue !== undefined && queue.real.doorPlaces !== undefined);
    return { ...room, doorPlaces: follows ? (queue?.doorPlaces ?? 0) : room.doorPlaces };
  });
}

/** Stopped rooms take nobody, so they count only while they finish with the team inside. */
export const servingRooms = (queue: Pick<PlanQueueView, "rooms">) =>
  queue.rooms.filter((room) => !room.stopped);

export const planInput = (queue: PlanQueueView) => ({ ...queue, rooms: servingRooms(queue) });

export function planView(
  data: JudgingPlannerData,
  past: PastEditionShape | null,
  draft: PlanDraft,
  nameOf: (room: PlannerRoom) => string,
  fromYears: JudgingGuess | null = null,
): PlanView {
  const guess = draft.source ? null : fromYears;
  const shape = shapeOf(data, past);
  const knownProjects = shape.projects;
  const projects =
    data.started && !past
      ? knownProjects
      : (draft.projects ?? guess?.projects.value ?? knownProjects);
  const bare = queueViews(data, past, draft, projects, guess);
  const rooms = roomViews(data, draft, nameOf, new Map(bare.map((queue) => [queue.id, queue])));
  const queues = bare.map((queue) => ({
    ...queue,
    rooms: rooms.filter((room) => room.queueId === queue.id),
  }));
  const hours = hoursOf(data, draft);
  const minutes = hours.length === null ? null : Math.max(0, hours.length - hours.marginMinutes);
  return {
    queues,
    spareRooms: rooms.filter((room) => room.queueId === null),
    projects,
    knownProjects,
    guess,
    peoplePerTeam: shape.peoplePerTeam ?? data.peoplePerTeam ?? fromYears?.peoplePerTeam ?? null,
    ...hours,
    plan: judgingPlan(queues.map(planInput), minutes),
  };
}

const nextTrialId = (draft: PlanDraft) =>
  Math.min(0, ...draft.trialQueues.map(({ id }) => id), ...draft.trialRooms.map(({ id }) => id)) -
  1;

export function editQueue(
  draft: PlanDraft,
  data: JudgingPlannerData,
  id: number,
  field: QueueField,
  to: number,
): PlanDraft {
  if (id < 0)
    return {
      ...draft,
      trialQueues: draft.trialQueues.map((queue) =>
        queue.id === id
          ? { ...queue, [field]: to, teamsTyped: queue.teamsTyped || field === "teams" }
          : queue,
      ),
    };
  const queue = data.queues.find((own) => own.id === id);
  if (!queue) return draft;
  const from = field === "teams" ? countTeams(queue) : queue[field];
  return {
    ...draft,
    queues: { ...draft.queues, [id]: { ...draft.queues[id], [field]: { from, to } } },
  };
}

export function addTrialQueue(
  draft: PlanDraft,
  queue: { name: string } & Record<QueueField, number>,
): PlanDraft {
  return { ...draft, trialQueues: [...draft.trialQueues, { ...queue, id: nextTrialId(draft) }] };
}

export function addTrialRoom(draft: PlanDraft, name: string, queueId: number | null): PlanDraft {
  return {
    ...draft,
    trialRooms: [...draft.trialRooms, { id: nextTrialId(draft), name, queueId }],
  };
}

const sameName = (one: string, other: string) =>
  one.trim().localeCompare(other.trim(), undefined, { sensitivity: "base" }) === 0;

const firstFreeName = (taken: { name: string }[], nameOf: (number: number) => string) => {
  let number = 1;
  while (taken.some(({ name }) => sameName(name, nameOf(number)))) number += 1;
  return nameOf(number);
};

/** The first "Trial room 1" that no room is called yet. */
export const newRoomName = (
  draft: PlanDraft,
  data: JudgingPlannerData,
  roomName: (number: number) => string,
) => firstFreeName([...data.rooms, ...draft.trialRooms], roomName);

export const newQueueName = (
  draft: PlanDraft,
  data: JudgingPlannerData,
  queueName: (number: number) => string,
) => firstFreeName([...data.queues, ...draft.trialQueues], queueName);

/** Two rooms, or two queues, with one name could not be told apart. */
export function isNameTaken(
  draft: PlanDraft,
  data: JudgingPlannerData,
  id: number,
  name: string,
): boolean {
  const alike = draft.trialQueues.some((queue) => queue.id === id)
    ? [...data.queues, ...draft.trialQueues]
    : [...data.rooms, ...draft.trialRooms];
  return alike.some((other) => other.id !== id && sameName(other.name, name));
}

export function rename(draft: PlanDraft, id: number, name: string): PlanDraft {
  const renamed = <T extends { id: number }>(items: T[]) =>
    items.map((item) => (item.id === id ? { ...item, name } : item));
  return {
    ...draft,
    trialQueues: renamed(draft.trialQueues),
    trialRooms: renamed(draft.trialRooms),
  };
}

/** The rooms of a queue that goes are left without one. */
export function removeTrial(draft: PlanDraft, id: number): PlanDraft {
  const others = <T extends { id: number }>(items: T[]) => items.filter((item) => item.id !== id);
  return {
    ...draft,
    trialQueues: others(draft.trialQueues),
    trialRooms: others(draft.trialRooms).map((room) =>
      room.queueId === id ? { ...room, queueId: null } : room,
    ),
    rooms: Object.fromEntries(Object.entries(draft.rooms).filter(([, edit]) => edit.to !== id)),
  };
}

export function moveRoom(
  draft: PlanDraft,
  data: JudgingPlannerData,
  id: number,
  queueId: number | null,
): PlanDraft {
  if (id < 0)
    return {
      ...draft,
      trialRooms: draft.trialRooms.map((room) => (room.id === id ? { ...room, queueId } : room)),
    };
  const room = data.rooms.find((own) => own.id === id);
  if (!room || room.busy) return draft;
  return { ...draft, rooms: { ...draft.rooms, [id]: { from: room.queueId, to: queueId } } };
}

/** A trial room disappears; a real one is left without a queue. */
export const leaveRoom = (draft: PlanDraft, data: JudgingPlannerData, id: number) =>
  id < 0 ? removeTrial(draft, id) : moveRoom(draft, data, id, null);

/** Rooms with a team stay in their queue. */
export const fewestPossible = (queue: PlanQueueView) =>
  servingRooms(queue).filter((room) => room.busy).length;

/**
 * Gives a queue `count` rooms. To add, first the ones it had, then real ones nobody uses, then trial
 * ones; to take away, trial ones first.
 */
export function setRoomCount(
  draft: PlanDraft,
  data: JudgingPlannerData,
  view: PlanView,
  queue: PlanQueueView,
  count: number,
  roomName: (number: number) => string,
): PlanDraft {
  const rooms = servingRooms(queue);
  const leaving = rooms
    .filter((room) => !room.busy)
    .reverse()
    .sort((a, b) => Number(b.trial) - Number(a.trial))
    .slice(0, Math.max(0, rooms.length - count));
  const spare = view.spareRooms
    .filter((room) => !room.busy && !room.stopped)
    .sort(
      (a, b) =>
        Number(b.movedFrom === queue.id) - Number(a.movedFrom === queue.id) ||
        Number(a.trial) - Number(b.trial),
    );
  let next = leaving.reduce((plan, room) => leaveRoom(plan, data, room.id), draft);
  for (let have = rooms.length; have < count; have += 1) {
    const room = spare.shift();
    next = room
      ? moveRoom(next, data, room.id, queue.id)
      : addTrialRoom(next, newRoomName(next, data, roomName), queue.id);
  }
  return next;
}

/** What the queue would be like with `count` rooms, to compare before choosing. */
export function withRoomCount(queue: PlanQueueView, count: number) {
  const { rooms, ...input } = planInput(queue);
  const open = { doorPlaces: queue.doorPlaces, busyFor: 0 };
  const kept = [...rooms].sort((a, b) => b.busyFor - a.busyFor).slice(0, count);
  return {
    ...input,
    rooms: Array.from({ length: count }, (_, index) => kept[index] ?? open),
  };
}

/**
 * The fewest rooms with which each queue ends in time: rooms that are not needed leave, the ones
 * without a queue are used first and trial rooms cover the rest.
 */
export function suggestRooms(
  draft: PlanDraft,
  data: JudgingPlannerData,
  view: PlanView,
  roomName: (number: number) => string,
): PlanDraft {
  const missing: number[] = [];
  const spare = [...view.spareRooms];
  let next = draft;
  for (const queue of view.queues) {
    const needed = view.plan.queues.get(queue.id)?.roomsNeeded;
    if (needed === null || needed === undefined) continue;
    const rooms = servingRooms(queue);
    const removable = [...rooms.filter((room) => !room.busy)].sort((a, b) => a.id - b.id);
    const extra = removable.slice(0, Math.max(0, rooms.length - needed));
    spare.push(...extra);
    for (const room of extra) next = moveRoom(next, data, room.id, null);
    for (let count = rooms.length; count < needed; count += 1) missing.push(queue.id);
  }
  // Real rooms before trial ones.
  spare.sort((a, b) => Number(a.trial) - Number(b.trial) || a.id - b.id);
  for (const queueId of missing) {
    const room = spare.shift();
    if (room) next = moveRoom(next, data, room.id, queueId);
    else next = addTrialRoom(next, newRoomName(next, data, roomName), queueId);
  }
  const unused = spare.filter((room) => room.trial).map((room) => room.id);
  return unused.reduce((current, id) => removeTrial(current, id), next);
}

/** Each queue with the places its doors need, where they are known. */
export const withDoorPlaces = (
  draft: PlanDraft,
  data: JudgingPlannerData,
  view: PlanView,
  advice: ReadonlyMap<number, DoorAdvice> | undefined,
): PlanDraft =>
  view.queues.reduce((next, queue) => {
    const places = advice?.get(queue.id)?.places;
    return places === undefined || places === queue.doorPlaces
      ? next
      : editQueue(next, data, queue.id, "doorPlaces", places);
  }, draft);

/** A number typed by hand always wins over the guess. */
export const hidesGuess = (draft: PlanDraft) =>
  draft.projects !== null || Object.values(draft.queues).some((edits) => edits.teams);

export const backToGuess = (draft: PlanDraft): PlanDraft => ({
  ...draft,
  projects: null,
  queues: Object.fromEntries(
    Object.entries(draft.queues).map(([id, { teams: _typed, ...edits }]) => [id, edits]),
  ),
});

/** Starts again from the queues and rooms of an earlier edition, all of them on trial. */
export function planFromPast(
  eventKey: string,
  past: PastEditionShape,
  roomName: (number: number) => string,
): PlanDraft {
  let draft: PlanDraft = { ...EMPTY_PLAN, source: eventKey };
  let number = 0;
  for (const queue of past.queues) {
    const id = nextTrialId(draft);
    draft = {
      ...draft,
      trialQueues: [
        ...draft.trialQueues,
        {
          id,
          pastId: queue.id,
          name: queue.name,
          teams: countTeams(queue),
          doorPlaces: queue.doorPlaces,
          presentationMinutes: queue.presentationMinutes,
          preparationMinutes: queue.preparationMinutes,
        },
      ],
    };
    for (let room = 0; room < (past.rooms[queue.id] ?? 0); room += 1) {
      number += 1;
      draft = addTrialRoom(draft, roomName(number), id);
    }
  }
  return draft;
}

export function dayInput(
  data: JudgingPlannerData,
  past: PastEditionShape | null,
  view: PlanView,
  draft: PlanDraft,
  luck: { late: number; missing: number },
): DayInput {
  const shape = shapeOf(data, past);
  const membersOf = (id: number) => {
    const pastId = draft.trialQueues.find((queue) => queue.id === id)?.pastId;
    const known = id > 0 ? data.queues : pastId === undefined ? [] : (past?.queues ?? []);
    return known.find((queue) => queue.id === (pastId ?? id));
  };
  const insideOf = new Map(
    data.rooms.flatMap((room) => (room.inside ? [[room.id, room.inside]] : [])),
  );
  return {
    projects: view.projects,
    teams: shape.teams,
    sharedPeople: shape.sharedPeople,
    sharedProjects: view.guess?.sharedProjects,
    // Past years are counted without the challenge everybody presents to.
    queuesPerProject: view.guess?.byChallenges.map(([challenges, share]) => [
      challenges + (view.queues.some((queue) => queue.mandatory) ? 1 : 0),
      share,
    ]),
    handoffMinutes: data.handoffMinutes,
    ...luck,
    seed: draft.seed,
    queues: view.queues.map((queue) => {
      const rooms = servingRooms(queue);
      return {
        id: queue.id,
        teams: queue.teams,
        presentationMinutes: queue.presentationMinutes,
        preparationMinutes: queue.preparationMinutes,
        rooms: rooms.map(({ doorPlaces, busyFor }) => ({ doorPlaces, busyFor })),
        placed: membersOf(queue.id)?.placed ?? [],
        toPlace: membersOf(queue.id)?.toPlace ?? [],
        inside: rooms
          .flatMap((room) => insideOf.get(room.id) ?? [])
          .sort((a, b) => b.minutesLeft - a.minutesLeft),
      };
    }),
  };
}

export type PlanChange =
  | { kind: "room"; roomId: number; from: number | null; to: number | null; now: number | null }
  | { kind: "queue"; queueId: number; field: EventField; from: number; to: number; now: number };

/** What applying would write. `now` differs from `from` when the event changed after the edit. */
export function eventChanges(data: JudgingPlannerData, draft: PlanDraft): PlanChange[] {
  if (draft.source) return [];
  const queueIds = new Set(data.queues.map((queue) => queue.id));
  const rooms = data.rooms.flatMap((room): PlanChange[] => {
    const edit = draft.rooms[room.id];
    if (!edit || room.busy || edit.to === room.queueId) return [];
    // In a trial queue the real room keeps its place in the event.
    if (edit.to !== null && !queueIds.has(edit.to)) return [];
    return [{ kind: "room", roomId: room.id, ...edit, now: room.queueId }];
  });
  const queues = data.queues.flatMap((queue) =>
    EVENT_FIELDS.flatMap((field): PlanChange[] => {
      const edit = draft.queues[queue.id]?.[field];
      if (!edit || edit.to === queue[field]) return [];
      return [{ kind: "queue", queueId: queue.id, field, ...edit, now: queue[field] }];
    }),
  );
  return [...rooms, ...queues];
}

export const isConflict = (change: PlanChange) => change.from !== change.now;

const TIMES = {
  presentationMinutes: "presentationSeconds",
  preparationMinutes: "preparationSeconds",
} as const;

/** The changes chosen in the review, as the API takes them. */
export function changesToApply(
  data: JudgingPlannerData,
  draft: PlanDraft,
  trialRoomIds: ReadonlySet<number>,
): PlanChanges {
  const changes = eventChanges(data, draft).filter((change) => !isConflict(change));
  const times = new Map<number, PlanChanges["times"][number]>();
  const request: PlanChanges = { rooms: [], newRooms: [], doorPlaces: [], times: [] };
  for (const change of changes) {
    if (change.kind === "room") {
      const { roomId, from, to } = change;
      request.rooms.push({ roomId, from, to });
    } else if (change.field === "doorPlaces") {
      const { queueId, from, to } = change;
      request.doorPlaces.push({ queueId, from, to });
    } else {
      const queue = data.queues.find((own) => own.id === change.queueId)!;
      const now = {
        presentationSeconds: Math.round(queue.presentationMinutes * 60),
        preparationSeconds: Math.round(queue.preparationMinutes * 60),
      };
      const time = times.get(change.queueId) ?? { queueId: change.queueId, from: now, to: now };
      const seconds = Math.round(change.to * 60);
      times.set(change.queueId, { ...time, to: { ...time.to, [TIMES[change.field]]: seconds } });
    }
  }
  request.times = [...times.values()];
  request.newRooms = draft.trialRooms
    .filter((room) => trialRoomIds.has(room.id))
    .map(({ name, queueId }) => ({
      name,
      queueId: queueId !== null && queueId > 0 ? queueId : null,
    }));
  return request;
}

/** Settles what the event changed meanwhile: the plan keeps its value, or takes the event's. */
export function settleConflicts(
  draft: PlanDraft,
  data: JudgingPlannerData,
  keep: "plan" | "event",
): PlanDraft {
  const rooms = { ...draft.rooms };
  const queues = { ...draft.queues };
  for (const change of eventChanges(data, draft).filter(isConflict)) {
    if (change.kind === "room") {
      if (keep === "event") delete rooms[change.roomId];
      else rooms[change.roomId] = { from: change.now, to: change.to };
    } else {
      const { [change.field]: _old, ...others } = queues[change.queueId] ?? {};
      queues[change.queueId] =
        keep === "event"
          ? others
          : { ...others, [change.field]: { from: change.now, to: change.to } };
    }
  }
  return { ...draft, rooms, queues };
}

/** After applying: what was written is the event's now, and the rooms created are no longer trial. */
export function withoutApplied(draft: PlanDraft, created: ReadonlySet<number>): PlanDraft {
  const queues = Object.entries(draft.queues).flatMap(([id, edits]) =>
    edits.teams ? [[id, { teams: edits.teams }] as const] : [],
  );
  return {
    ...draft,
    rooms: Object.fromEntries(Object.entries(draft.rooms).filter(([, edit]) => (edit.to ?? 0) < 0)),
    queues: Object.fromEntries(queues),
    trialRooms: draft.trialRooms.filter((room) => !created.has(room.id)),
  };
}

export const hasPlan = (draft: PlanDraft) =>
  JSON.stringify({ ...draft, seed: EMPTY_PLAN.seed }) !== JSON.stringify(EMPTY_PLAN);
