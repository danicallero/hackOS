import { type DayInput, onBadDay, type QueueOutlook } from "@hackos/shared/judging-day";
import {
  type JudgingPlan,
  type JudgingPlannerData,
  judgingPlan,
  type PlanChanges,
  type PlannerQueue,
  type PlannerRoom,
  scaledTeams,
} from "@hackos/shared/judging-plan";
import {
  challengesOf,
  randomFrom,
  type Spread,
  spreadTeams,
  USUAL_SPREAD,
} from "@hackos/shared/judging-spread";
import type { PlanOutlook } from "./use-outlook";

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

interface TrialQueue extends Record<EventField, number> {
  id: number;
  name: string;
  /** Null until they are typed. */
  teams: number | null;
}

export interface PlanDraft {
  projects: number | null;
  /** ISO; null follows the event. */
  startsAt: string | null;
  endsAt: string | null;
  queues: Record<number, Partial<Record<QueueField, Edit<number>>>>;
  rooms: Record<number, Edit<number | null>>;
  trialQueues: TrialQueue[];
  trialRooms: { id: number; name: string; queueId: number | null }[];
  /** Queues that usually fill up. */
  popular: number[];
  /** Which of the possible spreads is shown. */
  seed: number;
}

export const EMPTY_PLAN: PlanDraft = {
  projects: null,
  startsAt: null,
  endsAt: null,
  queues: {},
  rooms: {},
  trialQueues: [],
  trialRooms: [],
  popular: [],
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
  trial: boolean;
  mandatory: boolean;
  /** The figures of the event that the plan changes. */
  real: Partial<Record<QueueField, number>>;
  /** Its teams are part of the simulated spread. */
  simulated: boolean;
  popular: boolean;
  /** The teams it has when it fills up. */
  fullTeams: number;
  rooms: PlanRoomView[];
}

export interface PlanView {
  queues: PlanQueueView[];
  /** Without a queue. */
  spareRooms: PlanRoomView[];
  projects: number;
  /** Projects are still to come, so their queues are simulated. */
  simulated: boolean;
  /** The teams of each queue in many possible events, or the ones there are in all of them. */
  days: number[][];
  spread: Spread;
  peoplePerTeam: number;
  /** ISO of minute 0: the start, or now once it has started. Null without hours. */
  origin: string | null;
  endsAt: string | null;
  /** From the origin to the end. Null without an end. */
  length: number | null;
  plan: JudgingPlan;
}

/** Events tried for each plan: enough for the figures to hold still, and still at once. */
const DAYS = 40;
/** What is left free before the end of the judging. */
const MARGIN_SHARE = 1 / 6;

const minutesBetween = (from: string, to: string) =>
  (new Date(to).getTime() - new Date(from).getTime()) / 60_000;

function hoursOf(data: JudgingPlannerData, draft: PlanDraft) {
  const startsAt = draft.startsAt ?? data.startsAt;
  const underWay = data.started || (startsAt !== null && startsAt <= data.now);
  const origin = underWay ? data.now : startsAt;
  const endsAt = draft.endsAt ?? data.endsAt;
  const length = origin && endsAt ? Math.max(0, minutesBetween(origin, endsAt)) : null;
  return { origin, endsAt, length };
}

const countTeams = (queue: PlannerQueue) => queue.placed.length + queue.toPlace.length;

/** The value now, or the plan's while the two differ. */
const edited = <T>(edit: Edit<T> | undefined, now: T) =>
  edit && edit.to !== now ? edit.to : undefined;

type BareQueue = Omit<PlanQueueView, "rooms" | "fullTeams">;

function realQueue(queue: PlannerQueue, draft: PlanDraft, simulated: number | null): BareQueue {
  const edits = draft.queues[queue.id] ?? {};
  const configured: Record<QueueField, number> = {
    teams: countTeams(queue),
    doorPlaces: queue.doorPlaces,
    presentationMinutes: queue.presentationMinutes,
    preparationMinutes: queue.preparationMinutes,
  };
  const pace = queue.observed ?? queue;
  const now: Record<QueueField, number> = {
    ...configured,
    teams: simulated ?? configured.teams,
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
    trial: false,
    mandatory: queue.mandatory,
    popular: draft.popular.includes(queue.id),
    simulated: simulated !== null && edited(edits.teams, configured.teams) === undefined,
    real,
  };
}

const roundTo = (value: number, step: number) => Math.round(value / step) * step;

/** The projects there are, or the ones typed. */
const plannedProjects = (data: JudgingPlannerData, draft: PlanDraft) =>
  data.started ? data.projects : (draft.projects ?? data.projects);

/** What the people of the event would make while more can come. Null when there are as many. */
export function expectedProjects(data: JudgingPlannerData): number | null {
  if (data.started || !data.submissionsOpen || data.people === null) return null;
  const { peoplePerTeam } = data.past ?? USUAL_SPREAD;
  const expected = roundTo(data.people / peoplePerTeam, 5);
  return expected > data.projects ? expected : null;
}

/** The queues with one spread of the projects, and their teams in many others. */
function queueViews(
  data: JudgingPlannerData,
  draft: PlanDraft,
  spread: Spread,
  expected: number,
): { queues: BareQueue[]; days: number[][] } {
  const known = data.projects;
  const simulated = expected > known;
  const popular = (id: number) => draft.popular.includes(id);
  const all = [
    ...data.queues.map((queue) => ({ ...queue, teams: countTeams(queue) })),
    ...draft.trialQueues.map(({ id }) => ({ id, mandatory: false, teams: 0 })),
  ].map(({ id, mandatory, teams }) => ({ mandatory, teams, popular: popular(id) }));
  const spreadOf = (...seed: number[]) =>
    simulated ? spreadTeams(spread, all, { known, expected }, randomFrom(...seed)) : null;
  const shown = spreadOf(draft.seed);
  const queues = [
    ...data.queues.map((queue, index) => {
      const own = realQueue(queue, draft, shown?.[index] ?? null);
      if (simulated || data.started || own.real.teams !== undefined) return own;
      const teams = scaledTeams(own, known, expected);
      return teams === own.teams ? own : { ...own, teams, real: { ...own.real, teams: own.teams } };
    }),
    ...draft.trialQueues.map(
      (queue, index): BareQueue => ({
        ...queue,
        teams: queue.teams ?? shown?.[data.queues.length + index] ?? 0,
        trial: true,
        mandatory: false,
        popular: popular(queue.id),
        simulated: simulated && queue.teams === null,
        real: {},
      }),
    ),
  ];
  const days = Array.from({ length: DAYS }, (_, day) => {
    const drawn = spreadOf(day, DAYS);
    return queues.map((queue, index) =>
      queue.simulated ? (drawn?.[index] ?? queue.teams) : queue.teams,
    );
  });
  return { queues, days };
}

function roomViews(
  data: JudgingPlannerData,
  draft: PlanDraft,
  nameOf: (room: PlannerRoom) => string,
  queues: Map<number, BareQueue>,
): PlanRoomView[] {
  const placedIn = (id: number | null) => (id !== null && queues.has(id) ? id : null);
  const real = data.rooms.map((room) => {
    const to = edited(draft.rooms[room.id], room.queueId);
    // A room with teams stays where it is, whatever the plan said before they were called.
    const queueId = placedIn(to === undefined || room.busy ? room.queueId : to);
    const moved = queueId !== room.queueId;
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
  draft: PlanDraft,
  nameOf: (room: PlannerRoom) => string,
): PlanView {
  const spread = data.past ?? USUAL_SPREAD;
  const projects = plannedProjects(data, draft);
  const { queues: bare, days } = queueViews(data, draft, spread, projects);
  const rooms = roomViews(data, draft, nameOf, new Map(bare.map((queue) => [queue.id, queue])));
  const queues = bare.map((queue, index) => ({
    ...queue,
    fullTeams: onBadDay(days.map((teams) => teams[index] ?? 0)),
    rooms: rooms.filter((room) => room.queueId === queue.id),
  }));
  const hours = hoursOf(data, draft);
  const minutes = hours.length === null ? null : hours.length * (1 - MARGIN_SHARE);
  return {
    queues,
    spareRooms: rooms.filter((room) => room.queueId === null),
    projects,
    simulated: projects > data.projects,
    days,
    spread,
    peoplePerTeam: data.peoplePerTeam ?? spread.peoplePerTeam,
    ...hours,
    plan: judgingPlan(queues.map(planInput), minutes),
  };
}

/** Some queue has fewer rooms than it needs to end in time. */
export const lacksRooms = (view: PlanView) =>
  view.queues.some(
    (queue) => (view.plan.queues.get(queue.id)?.roomsNeeded ?? 0) > servingRooms(queue).length,
  );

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
        queue.id === id ? { ...queue, [field]: to } : queue,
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

export function addTrialQueue(draft: PlanDraft, queue: Omit<TrialQueue, "id">): PlanDraft {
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

/** The same days with `count` rooms in the queue, to compare before choosing. */
export function withRoomCount(input: DayInput, queue: PlanQueueView, count: number): DayInput {
  const open = { doorPlaces: queue.doorPlaces, busyFor: 0 };
  return {
    ...input,
    queues: input.queues.map((own) => {
      if (own.id !== queue.id) return own;
      const kept = [...own.rooms].sort((a, b) => b.busyFor - a.busyFor).slice(0, count);
      return { ...own, rooms: Array.from({ length: count }, (_, index) => kept[index] ?? open) };
    }),
  };
}

/**
 * When the queue usually ends, from the same days as the answer for the whole judging. Null when
 * there is nothing to say, undefined while it is worked out.
 */
export function queueEnd(
  view: PlanView,
  id: number,
  { status, plans: [outlook] }: PlanOutlook,
): number | null | undefined {
  // Null without a room, and 0 when nobody is left.
  if (!view.plan.queues.get(id)?.finishesIn) return null;
  const own = outlook?.queues.find((queue) => queue.id === id);
  // The last days may be from before it had a room.
  if (own && own.rooms > 0) return own.usualEnd;
  return status === "failed" ? null : undefined;
}

/** What a queue lacks, said while the whole may end late, so the rows add up to the answer. */
export function queueLack(
  view: PlanView,
  queue: PlanQueueView,
  outlook: PlanOutlook,
): { missing: number; needed: number; late: boolean } | null {
  const { length, plan } = view;
  const { finishesIn, roomsNeeded } = plan.queues.get(queue.id) ?? {};
  const needed = roomsNeeded ?? 0;
  const missing = needed - servingRooms(queue).length;
  const withoutRoom = finishesIn === null;
  const mayBeLate = length !== null && (outlook.plans[0]?.badEnd ?? 0) > length;
  if (missing <= 0 || !(withoutRoom || mayBeLate)) return null;
  const end = queueEnd(view, queue.id, outlook) ?? 0;
  return { missing, needed, late: withoutRoom || end > (length ?? end) };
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

export const markPopular = (draft: PlanDraft, id: number, popular: boolean): PlanDraft => ({
  ...draft,
  popular: [...draft.popular.filter((own) => own !== id), ...(popular ? [id] : [])],
});

/** Each queue with the places its doors need, where they are known. */
export const withDoorPlaces = (
  draft: PlanDraft,
  data: JudgingPlannerData,
  view: PlanView,
  outlook: ReadonlyMap<number, QueueOutlook> | undefined,
): PlanDraft =>
  view.queues.reduce((next, queue) => {
    const places = outlook?.get(queue.id)?.places;
    return places === undefined || places === queue.doorPlaces
      ? next
      : editQueue(next, data, queue.id, "doorPlaces", places);
  }, draft);

export function dayInput(data: JudgingPlannerData, view: PlanView): DayInput {
  const real = new Map(data.queues.map((queue) => [queue.id, queue]));
  const insideOf = new Map(
    data.rooms.flatMap((room) => (room.inside ? [[room.id, room.inside]] : [])),
  );
  return {
    projects: view.projects,
    days: view.days,
    teams: view.queues.map((queue) => queue.teams),
    sharedPeople: data.sharedPeople,
    sharedProjects: view.spread.sharedProjects,
    byChallenges: challengesOf(view.spread, view.queues),
    handoffMinutes: data.handoffMinutes,
    queues: view.queues.map((queue) => {
      const rooms = servingRooms(queue);
      return {
        id: queue.id,
        mandatory: queue.mandatory,
        presentationMinutes: queue.presentationMinutes,
        preparationMinutes: queue.preparationMinutes,
        rooms: rooms.map(({ doorPlaces, busyFor }) => ({ doorPlaces, busyFor })),
        placed: real.get(queue.id)?.placed ?? [],
        toPlace: real.get(queue.id)?.toPlace ?? [],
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

const differs = <T>(own: T | null, now: T | null) => own !== null && own !== now;

/** The draft says something the event does not. An edit that went back to its value is no plan. */
export const hasPlan = (draft: PlanDraft, data: JudgingPlannerData) =>
  draft.trialQueues.length > 0 ||
  draft.trialRooms.length > 0 ||
  differs(draft.endsAt, data.endsAt) ||
  (!data.started &&
    (differs(draft.projects, data.projects) || differs(draft.startsAt, data.startsAt))) ||
  data.queues.some(
    (queue) => edited(draft.queues[queue.id]?.teams, countTeams(queue)) !== undefined,
  ) ||
  eventChanges(data, draft).length > 0;
