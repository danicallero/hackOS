/**
 * H32, H38, H39: the only queue estimate. A team's wait is the minutes until it is CALLED, which
 * happens when a place frees at a room's door, not when the team enters.
 */

export interface EstimateRoom {
  paused: boolean;
  /** H29: called teams that may wait at the door; with 0 the next is called once the room frees. */
  capacity: number;
  atDoor: number;
  /** In the room; `elapsedMinutes` counts the talk when presenting, the setup before it. */
  team: { presenting: boolean; elapsedMinutes: number } | null;
}

export interface EstimateQueue {
  presentationMinutes: number;
  preparationMinutes: number;
  /** 0 once the start time has passed, null when none is set. */
  startsInMinutes: number | null;
  /** H35: until the first call a paused room is one that has not opened; afterwards, one that stopped. */
  started: boolean;
  /** Every room that serves the queue. */
  rooms: EstimateRoom[];
}

/** Repeats every cycle from `next`; `places` calls more can be made as soon as the room opens. */
interface CallSlots {
  places: number;
  next: number;
}

const cycleMinutes = (queue: EstimateQueue) => queue.presentationMinutes + queue.preparationMinutes;

const roomsInUse = (queue: EstimateQueue) =>
  queue.rooms.filter((room) => !queue.started || !room.paused);

export const roomsInUseCount = (queue: EstimateQueue) => Math.max(1, roomsInUse(queue).length);

/** Never negative, so a talk that runs over holds the estimates still instead of raising them. */
export function teamMinutesLeft(queue: EstimateQueue, { team }: EstimateRoom): number {
  if (!team) return 0;
  if (team.presenting) return Math.max(0, queue.presentationMinutes - team.elapsedMinutes);
  return queue.presentationMinutes + Math.max(0, queue.preparationMinutes - team.elapsedMinutes);
}

/** When each room in use can take its next team. With none in use, the first paused room to finish. */
function freeRooms(queue: EstimateQueue): Array<{ room: EstimateRoom | null; freeIn: number }> {
  const opensIn = queue.startsInMinutes ?? 0;
  const freeIn = (room: EstimateRoom) => Math.max(opensIn, teamMinutesLeft(queue, room));
  const inUse = roomsInUse(queue);
  if (inUse.length > 0) return inUse.map((room) => ({ room, freeIn: freeIn(room) }));
  const paused = queue.rooms.map(freeIn);
  return [{ room: null, freeIn: paused.length > 0 ? Math.min(...paused) : opensIn }];
}

/** The first of equals; the list is never empty. */
const earliest = <T>(items: T[], at: (item: T) => number): T =>
  items.reduce((first, item) => (at(item) < at(first) ? item : first), items[0] as T);

/**
 * `callIn(1)` is the wait of the next team to be called. It never decreases with the rank. A resting
 * team (H30) is not called before its rest ends, whatever its rank.
 */
export function callEstimates(
  queue: EstimateQueue,
): (callRank: number, restMinutes?: number) => number {
  const cycle = cycleMinutes(queue);
  const opensIn = queue.startsInMinutes ?? 0;
  const slots = freeRooms(queue).map(({ room, freeIn }): CallSlots => {
    // Nothing says when a closed room opens, so its first call takes a full cycle.
    if (!room || (room.paused && queue.startsInMinutes === null)) {
      return { places: 0, next: freeIn + cycle };
    }
    const places = room.capacity - room.atDoor;
    return { places: Math.max(0, places), next: freeIn + Math.max(0, -places) * cycle };
  });
  const calls: number[] = [];
  const nextCall = (slot: CallSlots) => (slot.places > 0 ? opensIn : slot.next);
  return (callRank, restMinutes = 0) => {
    while (calls.length < callRank) {
      const slot = earliest(slots, nextCall);
      calls.push(nextCall(slot));
      if (slot.places > 0) slot.places -= 1;
      else slot.next += cycle;
    }
    return Math.max(calls[callRank - 1] as number, restMinutes);
  };
}

/**
 * #966: changes when the queue does and never with the clock, so a system surface can tell a real
 * change from a minute going by.
 */
export const queueStep = (queue: EstimateQueue, callRank: number) =>
  Math.round((callRank * cycleMinutes(queue)) / roomsInUseCount(queue));

/** The turns of each room in use, one after another from `freeIn`: teams go to the first one free. */
export function roomTurns(queue: EstimateQueue, pendingTeams: number) {
  const cycle = cycleMinutes(queue);
  const rooms = freeRooms(queue).map(({ freeIn }) => ({ freeIn, doneIn: freeIn, teams: 0 }));
  for (let i = 0; i < pendingTeams; i++) {
    const room = earliest(rooms, ({ doneIn }) => doneIn);
    room.doneIn += cycle;
    room.teams += 1;
  }
  return rooms;
}

/**
 * H39: when the last team is done, and the time per team that would fit before the close, never
 * above the target. ADVISORY ONLY: nothing ends a judging session on a clock.
 */
export function paceFigures(
  queue: EstimateQueue,
  input: { pendingTeams: number; remainingMinutes: number | null; targetMinutes: number },
) {
  const { pendingTeams, remainingMinutes, targetMinutes } = input;
  const rooms = roomTurns(queue, pendingTeams);
  const busy = rooms.filter((room) => room.teams > 0);
  const requiredMinutes = Math.max(
    0,
    ...queue.rooms.map((room) => teamMinutesLeft(queue, room)),
    ...busy.map((room) => room.doneIn),
  );
  const insufficientTime = remainingMinutes !== null && requiredMinutes > remainingMinutes;
  const suggestedMinutesPerTeam =
    remainingMinutes !== null && busy.length > 0
      ? Math.max(
          0,
          Math.min(...busy.map((room) => (remainingMinutes - room.freeIn) / room.teams)) -
            queue.preparationMinutes,
        )
      : null;
  const autoAdjusted = insufficientTime && suggestedMinutesPerTeam !== null;
  return {
    requiredMinutes,
    insufficientTime,
    suggestedMinutesPerTeam,
    autoAdjusted,
    effectiveMinutesPerTeam: autoAdjusted
      ? Math.min(targetMinutes, suggestedMinutesPerTeam)
      : targetMinutes,
  };
}

/** From the first call to the end of the last team. */
export const queueMinutes = (queue: Omit<EstimateQueue, "startsInMinutes">, teams: number) =>
  paceFigures(
    { ...queue, startsInMinutes: 0 },
    { pendingTeams: teams, remainingMinutes: null, targetMinutes: queue.presentationMinutes },
  ).requiredMinutes;

export const OPEN_ROOM: EstimateRoom = { paused: false, capacity: 0, atDoor: 0, team: null };

/** H39: how many rooms the queue needs to be done in `minutes`; null when no number is enough. */
export function roomsToEndWithin(
  queue: EstimateQueue,
  pendingTeams: number,
  minutes: number,
): number | null {
  for (let count = Math.max(1, queue.rooms.length); count <= pendingTeams; count += 1) {
    const added = Array.from({ length: count - queue.rooms.length }, () => OPEN_ROOM);
    const { requiredMinutes } = paceFigures(
      { ...queue, rooms: [...queue.rooms, ...added] },
      { pendingTeams, remainingMinutes: null, targetMinutes: queue.presentationMinutes },
    );
    if (requiredMinutes <= minutes) return count;
  }
  return null;
}
