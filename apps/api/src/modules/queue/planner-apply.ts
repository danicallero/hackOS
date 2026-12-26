import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import type { PlanChanges } from "@hackos/shared/judging-plan";
import type { PoolClient } from "pg";
import { withTransaction } from "../../db/pool.js";
import { assertFixtureQueueScopes } from "../../lib/fixture-queue-scope.js";
import { ConflictError } from "../../runtime/errors.js";
import type { auditRequest } from "./actor.js";
import {
  announceQueueTopologies,
  changeQueueGroup,
  type QueueTopologyPair,
  replaceQueueGroupRooms,
} from "./group-merge.js";
import { scheduleTopUps } from "./pump.js";
import { insertRoom, moveRoomToEnterprise } from "./room-moves.js";
import { setChallengeTiming } from "./timing.routes.js";
import { QUEUE_WAITING_CAPACITY_SQL } from "./waiting-capacity.js";

type RequestAudit = ReturnType<typeof auditRequest>;

interface QueueNow {
  id: number;
  enterprise_id: number;
  door_places: number;
  presentation_seconds: number;
  preparation_seconds: number;
  challenge_ids: number[];
}

interface RoomNow {
  id: number;
  queue_id: number | null;
  busy: boolean;
}

/**
 * Companies, queues, rooms and challenges, each lowest id first: the order of the routes that change
 * one of them. The queue locks also hold the calls, so nobody can be called to a room being moved.
 */
async function lockPlan(client: PoolClient, queueIds: number[], roomIds: number[]) {
  await client.query(
    `SELECT id FROM enterprises
      WHERE id IN (SELECT enterprise_id FROM queue_groups WHERE id = ANY($1::int[]))
      ORDER BY id FOR UPDATE`,
    [queueIds],
  );
  // Every queue of those companies: giving a room to a company may link it to its only queue.
  await client.query(
    `SELECT id FROM queue_groups
      WHERE event_key = current_edition()
        AND (enterprise_id IN (SELECT enterprise_id FROM queue_groups WHERE id = ANY($1::int[]))
             OR id IN (SELECT queue_group_id FROM room_queue_groups WHERE room_id = ANY($2::int[])))
      ORDER BY id FOR UPDATE`,
    [queueIds, roomIds],
  );
  await client.query(`SELECT id FROM rooms WHERE id = ANY($1::int[]) ORDER BY id FOR UPDATE`, [
    roomIds,
  ]);
  await client.query(
    `SELECT c.id FROM challenges c JOIN queue_group_challenges qgc ON qgc.challenge_id = c.id
      WHERE qgc.queue_group_id = ANY($1::int[]) ORDER BY c.id FOR UPDATE OF c`,
    [queueIds],
  );
}

async function readNow(client: PoolClient, queueIds: number[], roomIds: number[]) {
  const queues = await client.query<QueueNow>(
    `SELECT qg.id, qg.enterprise_id, ${QUEUE_WAITING_CAPACITY_SQL} AS door_places,
            round(timing.target_minutes * 60)::int AS presentation_seconds,
            round(timing.preparation_minutes * 60)::int AS preparation_seconds,
            ARRAY(SELECT challenge_id FROM queue_group_challenges
                   WHERE queue_group_id = qg.id ORDER BY challenge_id) AS challenge_ids
       FROM queue_groups qg CROSS JOIN LATERAL queue_group_timing(qg.id) timing
      WHERE qg.id = ANY($1::int[]) AND qg.event_key = current_edition()`,
    [queueIds],
  );
  const rooms = await client.query<RoomNow>(
    `SELECT r.id, rqg.queue_group_id AS queue_id,
            EXISTS (SELECT 1 FROM queue_entries qe WHERE qe.assigned_room_id = r.id
                       AND qe.status IN ('called', 'in_room', 'presenting')) AS busy
       FROM rooms r LEFT JOIN room_queue_groups rqg ON rqg.room_id = r.id
      WHERE r.id = ANY($1::int[]) AND r.event_key = current_edition()`,
    [roomIds],
  );
  return {
    queues: new Map(queues.rows.map((queue) => [queue.id, queue])),
    rooms: new Map(rooms.rows.map((room) => [room.id, room])),
  };
}

type Now = Awaited<ReturnType<typeof readNow>>;

/** What is no longer as the organiser saw it. */
function changedMeanwhile(plan: PlanChanges, { queues, rooms }: Now, queueIds: number[]) {
  const roomIds = plan.rooms.flatMap(({ roomId, from }) => {
    const room = rooms.get(roomId);
    return room && room.queue_id === from ? [] : roomId;
  });
  const changedQueues = new Set(queueIds.filter((id) => !queues.has(id)));
  for (const { queueId, from } of plan.doorPlaces)
    if (queues.get(queueId)?.door_places !== from) changedQueues.add(queueId);
  for (const { queueId, from } of plan.times) {
    const queue = queues.get(queueId);
    if (
      queue?.presentation_seconds !== from.presentationSeconds ||
      queue.preparation_seconds !== from.preparationSeconds
    )
      changedQueues.add(queueId);
  }
  return { roomIds, queueIds: [...changedQueues] };
}

function assertStillTrue(plan: PlanChanges, now: Now, queueIds: number[]) {
  const changed = changedMeanwhile(plan, now, queueIds);
  if (changed.roomIds.length + changed.queueIds.length > 0)
    throw new ConflictError("The event changed since the plan was opened", {
      code: ERROR_REASONS.JUDGING_PLAN_CHANGED,
      ...changed,
    });
  const busy = plan.rooms.flatMap(({ roomId }) => (now.rooms.get(roomId)?.busy ? roomId : []));
  if (busy.length > 0)
    throw new ConflictError("A room with teams cannot change queue", {
      code: ERROR_REASONS.JUDGING_PLAN_ROOM_BUSY,
      roomIds: busy,
    });
}

async function roomsServing(client: PoolClient, queueId: number): Promise<number[]> {
  const { rows } = await client.query<{ room_id: number }>(
    `SELECT room_id FROM room_queue_groups WHERE queue_group_id = $1 ORDER BY room_id`,
    [queueId],
  );
  return rows.map((row) => row.room_id);
}

/** The rooms leave first, so that each one takes the places at the door of its new queue. */
async function moveRooms(
  client: PoolClient,
  moves: { roomId: number; from: number | null; to: number | null }[],
  now: Now,
  actorId: number,
  request: RequestAudit,
): Promise<QueueTopologyPair[]> {
  const topologies: QueueTopologyPair[] = [];
  const serve = async (queueGroupId: number, roomIds: number[]) => {
    const { topology } = await replaceQueueGroupRooms(client, {
      queueGroupId,
      roomIds,
      actorId,
      request,
    });
    topologies.push(topology);
  };
  const queuesOf = (side: "from" | "to") =>
    [...new Set(moves.flatMap((move) => move[side] ?? []))].sort((a, b) => a - b);

  const moved = new Set(moves.map((move) => move.roomId));
  for (const queueId of queuesOf("from"))
    await serve(
      queueId,
      (await roomsServing(client, queueId)).filter((id) => !moved.has(id)),
    );
  for (const { roomId, to } of moves) {
    const enterpriseId = to === null ? undefined : now.queues.get(to)?.enterprise_id;
    if (enterpriseId === undefined) continue;
    const change = await moveRoomToEnterprise(client, actorId, roomId, enterpriseId, request);
    if (change) topologies.push([change.beforeTopology, change.afterTopology]);
  }
  for (const queueId of queuesOf("to")) {
    const serving = await roomsServing(client, queueId);
    const added = moves.flatMap(({ roomId, to }) =>
      to === queueId && !serving.includes(roomId) ? roomId : [],
    );
    if (added.length > 0) await serve(queueId, [...serving, ...added]);
  }
  return topologies;
}

/**
 * H29, H32, H46: writes a plan with the rules of the routes that change each thing, all of it or
 * nothing. What only exists in the plan never gets here, except a room that the organiser chose to
 * create.
 */
export async function applyJudgingPlan(
  actorId: number,
  plan: PlanChanges,
  request: RequestAudit,
): Promise<{ createdRooms: { id: number; name: string }[] }> {
  const roomIds = plan.rooms.map((room) => room.roomId);
  const queueIds = [
    ...new Set([
      ...plan.rooms.flatMap(({ from, to }) => [from ?? [], to ?? []].flat()),
      ...plan.newRooms.flatMap(({ queueId }) => queueId ?? []),
      ...[...plan.doorPlaces, ...plan.times].map(({ queueId }) => queueId),
    ]),
  ];
  const result = await withTransaction(async (client) => {
    await lockPlan(client, queueIds, roomIds);
    const now = await readNow(client, queueIds, roomIds);
    assertStillTrue(plan, now, queueIds);
    await assertFixtureQueueScopes(client, actorId, [
      ...queueIds.map((id) => ({ resource: "queueGroup" as const, id })),
      ...roomIds.map((id) => ({ resource: "room" as const, id })),
    ]);

    const createdRooms: { id: number; name: string }[] = [];
    const moves = [...plan.rooms];
    for (const { name, queueId } of plan.newRooms) {
      const { id } = await insertRoom(client, actorId, { name }, request);
      createdRooms.push({ id, name });
      if (queueId !== null) moves.push({ roomId: id, from: null, to: queueId });
    }
    const topologies = await moveRooms(client, moves, now, actorId, request);
    for (const { queueId, to } of plan.doorPlaces) {
      const { topology } = await changeQueueGroup(client, {
        queueGroupId: queueId,
        maxInWaitingArea: to,
        actorId,
        request,
      });
      topologies.push(topology);
    }
    // A shared queue applies one time to all its challenges, so each of them takes it.
    for (const { queueId, to } of plan.times)
      for (const challengeId of now.queues.get(queueId)?.challenge_ids ?? [])
        await setChallengeTiming(client, actorId, challengeId, {
          targetSeconds: to.presentationSeconds,
          preparationSeconds: to.preparationSeconds,
        });
    const timed = plan.times.map(({ queueId }) => ({
      queueGroupIds: [queueId],
      challengeIds: now.queues.get(queueId)?.challenge_ids ?? [],
    }));
    topologies.push(...timed.map((queue): QueueTopologyPair => [queue, queue]));
    return { createdRooms, topologies, moved: moves.map((move) => move.roomId) };
  });

  await announceQueueTopologies(result.topologies);
  await scheduleTopUps(result.moved);
  return { createdRooms: result.createdRooms };
}
