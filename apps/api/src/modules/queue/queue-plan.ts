import { paceFigures, roomsToEndWithin } from "@hackos/shared/queue-estimate";
import type { Queryable } from "../../db/pool.js";
import type { DrawState } from "./draw-state.js";
import { finishTime, type QueueEstimate, readQueueEstimates } from "./estimates.js";
import { countPendingTeams } from "./reads.js";
import { readDrafts } from "./wish-hours.js";

/** A smaller lead over the next queue is not worth another room. */
const LEAD_WORTH_A_ROOM_MINUTES = 30;

/** Rooms of the company that serve none of its queues, by queue. */
async function freeRoomsOf(client: Queryable, queueGroupIds: number[]) {
  const { rows } = await client.query<{ id: number; rooms: number }>(
    `SELECT qg.id, count(*)::int AS rooms
       FROM queue_groups qg
       JOIN room_enterprises pooled ON pooled.enterprise_id = qg.enterprise_id
      WHERE qg.id = ANY($1::int[])
        AND NOT EXISTS (SELECT 1 FROM room_queue_groups rqg WHERE rqg.room_id = pooled.room_id)
      GROUP BY qg.id`,
    [queueGroupIds],
  );
  return new Map(rows.map((row) => [row.id, row.rooms]));
}

/**
 * H29, H39: when each queue ends with the rooms it has, before and after the draw, and the rooms
 * that would be enough. It is the estimate of the judging desk, so both screens give the same time.
 */
export async function queuePlan(client: Queryable, state: DrawState) {
  const ids = state.targets.map((group) => group.id);
  const estimates = await readQueueEstimates(client, ids);
  const drafts = await readDrafts(client, ids);
  const freeRooms = await freeRoomsOf(client, ids);
  const toPlace = new Map(state.input.queues.map((queue) => [queue.id, queue.toPlace.length]));
  const minutesToClose =
    state.scheduled && state.endsAt
      ? (state.endsAt.getTime() - state.now.getTime()) / 60_000
      : null;

  const planned = [];
  for (const { id, challengeIds } of state.targets) {
    const pending = await countPendingTeams(client, challengeIds, state.fixtureMarker);
    const teams = pending + (toPlace.get(id) ?? 0) + (drafts.get(id)?.length ?? 0);
    if (teams === 0) continue;
    const { queue, timing } = estimates.get(id) as QueueEstimate;
    const { requiredMinutes, insufficientTime } = paceFigures(queue, {
      pendingTeams: teams,
      remainingMinutes: minutesToClose,
      targetMinutes: timing.targetMinutes,
    });
    planned.push({ id, teams, queue, requiredMinutes, insufficientTime });
  }

  const [last, next] = [...planned].sort((a, b) => b.requiredMinutes - a.requiredMinutes);
  const holdsUp =
    last && next && last.requiredMinutes - next.requiredMinutes > LEAD_WORTH_A_ROOM_MINUTES;
  const roomsToCatchUp = holdsUp
    ? roomsToEndWithin(last.queue, last.teams, next.requiredMinutes)
    : null;
  return {
    queues: planned.map(({ id, teams, queue, requiredMinutes, insufficientTime }) => ({
      queueGroupId: id,
      teams,
      rooms: queue.rooms.length,
      freeRooms: freeRooms.get(id) ?? 0,
      minutes: Math.round(requiredMinutes - (queue.startsInMinutes ?? 0)),
      finishesAt:
        queue.startsInMinutes === null ? null : finishTime(state.now.getTime(), requiredMinutes),
      endsLate: insufficientTime,
      roomsNeeded:
        insufficientTime && minutesToClose !== null
          ? roomsToEndWithin(queue, teams, minutesToClose)
          : null,
    })),
    /** The queue that everybody waits for, and the rooms with which it would end with the next. */
    last: last && roomsToCatchUp !== null ? { queueGroupId: last.id, roomsToCatchUp } : null,
  };
}
