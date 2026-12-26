import type { JudgingWish } from "@hackos/shared/judging-wish";
import type { LocalizedRoom } from "@hackos/shared/localized-text";
import {
  type EstimateRoom,
  OPEN_ROOM,
  queueMinutes,
  roomsToEndWithin,
  roomTurns,
} from "@hackos/shared/queue-estimate";

/** H29, H39: the figures of the judging planner. Only the shared estimate gives times. */

/** A room of the event, with a queue or without one. */
export interface PlannerRoom extends Pick<LocalizedRoom, "name" | "name_i18n"> {
  id: number;
  enterpriseId: number | null;
  queueId: number | null;
  /** Its own places at the door, null when it follows its queue. */
  doorPlaces: number | null;
  /** Teams called to its door or inside: it cannot change queue. */
  busy: boolean;
  /** Stopped once the judging has started, so it takes nobody. */
  stopped: boolean;
  /** The team inside and what it has left. */
  inside: { teamId: number; minutesLeft: number } | null;
}

/** A judging queue as it is, with the teams still to be judged. */
export interface PlannerQueue {
  id: number;
  name: string;
  enterpriseId: number;
  enterpriseName: string;
  /** Every project is in it. */
  mandatory: boolean;
  /** More than one: a shared queue (H46). */
  challenges: number;
  /** As configured. */
  presentationMinutes: number;
  preparationMinutes: number;
  /** Presentation and preparation at the pace of the teams already judged, null before the first. */
  observed: { presentationMinutes: number; preparationMinutes: number } | null;
  doorPlaces: number;
  /** In queue order, without the teams inside a room. */
  placed: number[];
  /** Entered and with no place yet. */
  toPlace: number[];
}

/** Who enters what, of the edition being run or of an earlier one. */
export interface PlannerShape {
  projects: number;
  queues: PlannerQueue[];
  teams: { id: number; wish: JudgingWish }[];
  /** Teams that share a person (H30). */
  sharedPeople: number[][];
  /** Accepted or confirmed to take part, null when nobody is. */
  people: number | null;
  peoplePerTeam: number | null;
}

export interface JudgingPlannerData extends PlannerShape {
  eventKey: string;
  /** Earlier editions with projects, the newest first. */
  pastEditions: { eventKey: string; name: string; year: number }[];
  startsAt: string | null;
  endsAt: string | null;
  now: string;
  /** A team has been called, so only what is left counts. */
  started: boolean;
  handoffMinutes: number;
  /** Of `projects`, those not submitted yet. */
  drafts: number;
  /** More projects can still come. */
  submissionsOpen: boolean;
  /** What a new queue starts with. */
  defaults: { presentationMinutes: number; preparationMinutes: number; doorPlaces: number };
  rooms: PlannerRoom[];
}

export interface PastEditionShape extends PlannerShape {
  /** Rooms each queue had, by queue id. */
  rooms: Record<number, number>;
}

/** What a plan changes in the event. `from` is what the organiser saw, checked before writing. */
export interface PlanChanges {
  rooms: { roomId: number; from: number | null; to: number | null }[];
  /** Trial rooms to create for real. */
  newRooms: { name: string; queueId: number | null }[];
  doorPlaces: { queueId: number; from: number; to: number }[];
  times: {
    queueId: number;
    from: { presentationSeconds: number; preparationSeconds: number };
    to: { presentationSeconds: number; preparationSeconds: number };
  }[];
}

export interface PlanQueue {
  id: number;
  teams: number;
  presentationMinutes: number;
  preparationMinutes: number;
  /** The rooms that serve it: places at the door, and the minutes the team inside has left. */
  rooms: { doorPlaces: number; busyFor: number }[];
}

export interface PlannedQueue {
  id: number;
  /** From the start, or from now once it has started. Null without a room. */
  finishesIn: number | null;
  /** To end within the margin. Null when no number is enough or there is no end. */
  roomsNeeded: number | null;
  /** Null when there is no end. */
  fits: boolean | null;
}

const OPEN = { doorPlaces: 0, busyFor: 0 };

/** The team inside is counted as presenting: only what it has left matters. */
function estimateOf(queue: PlanQueue, rooms = queue.rooms) {
  const { presentationMinutes, preparationMinutes } = queue;
  return {
    presentationMinutes,
    preparationMinutes,
    startsInMinutes: 0,
    started: false,
    rooms: rooms.map(
      ({ busyFor }): EstimateRoom => ({
        ...OPEN_ROOM,
        team:
          busyFor > 0 ? { presenting: true, elapsedMinutes: presentationMinutes - busyFor } : null,
      }),
    ),
  };
}

/** The fewest rooms with which the queue ends in `minutes`; null when no number is enough. */
export function fewestRooms(queue: PlanQueue, minutes: number): number | null {
  const occupied = queue.rooms.filter((room) => room.busyFor > 0);
  if (queue.teams === 0) return occupied.length;
  return roomsToEndWithin(estimateOf(queue, occupied), queue.teams, minutes);
}

/** The turns of each room, in the order of `queue.rooms`, for the timeline. */
export const turnsOfRooms = (queue: PlanQueue) =>
  queue.rooms.length === 0 ? [] : roomTurns(estimateOf(queue), queue.teams);

/** How long the teams of a queue wait for their turn, counted from the start: the usual and the most. */
export function turnWaits(queue: PlanQueue): { average: number; longest: number } | null {
  const cycle = queue.presentationMinutes + queue.preparationMinutes;
  const waits = turnsOfRooms(queue).flatMap(({ freeIn, teams }) =>
    Array.from({ length: teams }, (_, turn) => freeIn + turn * cycle),
  );
  if (waits.length === 0) return null;
  return {
    average: waits.reduce((sum, wait) => sum + wait, 0) / waits.length,
    longest: Math.max(...waits),
  };
}

export function planQueue(queue: PlanQueue, minutes: number | null): PlannedQueue {
  const hasRoom = queue.rooms.length > 0;
  const finishesIn =
    hasRoom || queue.teams === 0
      ? queueMinutes(estimateOf(queue, hasRoom ? queue.rooms : [OPEN]), queue.teams)
      : null;
  return {
    id: queue.id,
    finishesIn,
    roomsNeeded: minutes === null ? null : fewestRooms(queue, minutes),
    fits: minutes === null ? null : finishesIn !== null && finishesIn <= minutes,
  };
}

export interface JudgingPlan {
  queues: Map<number, PlannedQueue>;
  rooms: number;
  /** When the last queue ends. Null while a queue with teams has no room. */
  finishesIn: number | null;
  /** The rooms with which every queue ends in time, null when some queue cannot. */
  roomsNeeded: number | null;
  /** Called teams outside the doors when every place is taken. */
  teamsAtDoors: number;
}

const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);

/** `minutes`: from the start to the end of the judging, less the margin. Null without an end. */
export function judgingPlan(queues: PlanQueue[], minutes: number | null): JudgingPlan {
  const planned = queues.map((queue) => planQueue(queue, minutes));
  const needed = planned.flatMap(({ roomsNeeded }) => roomsNeeded ?? []);
  const ends = planned.flatMap(({ finishesIn }) => finishesIn ?? []);
  return {
    queues: new Map(planned.map((queue) => [queue.id, queue])),
    rooms: sum(queues.map((queue) => queue.rooms.length)),
    finishesIn: ends.length < planned.length ? null : Math.max(0, ...ends),
    roomsNeeded: needed.length < planned.length ? null : sum(needed),
    teamsAtDoors: sum(
      queues.map((queue) => Math.min(queue.teams, sum(queue.rooms.map((room) => room.doorPlaces)))),
    ),
  };
}

/** The teams of a queue if there were `expected` projects, with the shape of the `known` ones. */
export function scaledTeams(
  queue: { teams: number; mandatory: boolean },
  known: number,
  expected: number,
): number {
  if (expected === known) return queue.teams;
  if (queue.mandatory) return expected;
  if (known === 0 || queue.teams === 0) return 0;
  return Math.max(1, Math.round((queue.teams * expected) / known));
}
