import {
  callEstimates,
  type EstimateQueue,
  type EstimateRoom,
  queueStep,
} from "@hackos/shared/queue-estimate";
import type { Queryable } from "../../db/pool.js";
import { ROOM_WAITING_CAPACITY_SQL } from "./waiting-capacity.js";

/** What `queue_group_timing()` applies and has learned (H32, H38), in minutes. */
export interface QueueTiming {
  targetMinutes: number;
  configuredPreparationMinutes: number;
  estimatedCycleMinutes: number;
  sampleCount: number;
  observedPresentationMinutes: number | null;
  observedPreparationMinutes: number | null;
}

type RoomRow = EstimateRoom & { roomId: number; teamId: number | null; teamEntryId: number | null };

type EstimateRow = {
  queue_group_id: number | null;
  target_minutes: string;
  preparation_minutes: string;
  estimated_cycle_minutes: string;
  sample_count: string;
  observed_presentation_minutes: string | null;
  observed_preparation_minutes: string | null;
  starts_in_minutes: number | null;
  called: boolean;
  rooms: RoomRow[];
};

const nullableNumber = (value: string | null) => (value === null ? null : Number(value));

const minutesUntil = (at: Date | null) =>
  at ? Math.max(0, Math.ceil((at.getTime() - Date.now()) / 60_000)) : 0;

function estimateOf(row: EstimateRow, startingEntryId: number | undefined) {
  const timing: QueueTiming = {
    targetMinutes: Number(row.target_minutes),
    configuredPreparationMinutes: Number(row.preparation_minutes),
    estimatedCycleMinutes: Number(row.estimated_cycle_minutes),
    sampleCount: Number(row.sample_count),
    observedPresentationMinutes: nullableNumber(row.observed_presentation_minutes),
    observedPreparationMinutes: nullableNumber(row.observed_preparation_minutes),
  };
  // The presentation half of the cycle, with the five-team prior of queue_group_timing().
  const presentationMinutes =
    (5 * timing.targetMinutes +
      timing.sampleCount * (timing.observedPresentationMinutes ?? timing.targetMinutes)) /
    (5 + timing.sampleCount);
  const queue: EstimateQueue = {
    presentationMinutes,
    preparationMinutes: timing.estimatedCycleMinutes - presentationMinutes,
    startsInMinutes: row.starts_in_minutes,
    started: row.called && !row.starts_in_minutes,
    rooms: row.rooms.map(({ roomId: _room, teamId: _team, teamEntryId, ...room }) =>
      // #926: the entry being started has finished preparing.
      teamEntryId !== null && teamEntryId === startingEntryId
        ? { ...room, team: { presenting: true, elapsedMinutes: 0 } }
        : room,
    ),
  };
  const callIn = callEstimates(queue);
  return {
    queue,
    timing,
    /** The team inside each of `queue.rooms`, in the same order. */
    inside: row.rooms.map(({ roomId, teamId }) => ({ roomId, teamId })),
    /**
     * Minutes until the team with this `call_rank` (positions.ts) is called; null once called.
     * `restEndsAt` comes from rest.ts, null when the team is not resting.
     */
    etaMinutes: (callRank: number | null, restEndsAt: Date | null) =>
      callRank === null ? null : Math.round(callIn(callRank, minutesUntil(restEndsAt))),
    step: (callRank: number | null) => (callRank === null ? null : queueStep(queue, callRank)),
  };
}

export type QueueEstimate = ReturnType<typeof estimateOf>;

/**
 * One query for any number of queues; a null id reads the defaults of a room without a queue.
 *
 * A queue has started once a team is called after the start time or, with none set, today: teams
 * lose `called_at` when a pause returns them, so the call is read from the history.
 */
export async function readQueueEstimates(
  db: Queryable,
  queueGroupIds: Array<number | null>,
  startingEntryId?: number,
): Promise<Map<number | null, QueueEstimate>> {
  const ids = [...new Set(queueGroupIds)];
  if (ids.length === 0) return new Map();
  const { rows } = await db.query<EstimateRow>(
    `SELECT g.id AS queue_group_id, t.*,
            CASE WHEN qs.schedule_start_at IS NOT NULL
              THEN GREATEST(0, EXTRACT(EPOCH FROM qs.schedule_start_at - now()) / 60)::float8
            END AS starts_in_minutes,
            EXISTS (
              SELECT 1
                FROM queue_group_challenges qgc
                JOIN queue_entries qe ON qe.challenge_id = qgc.challenge_id
                JOIN queue_history h ON h.queue_entry_id = qe.id
               WHERE qgc.queue_group_id = g.id
                 AND h.new_status = 'called'
                 AND h.created_at >= COALESCE(
                   qs.schedule_start_at,
                   date_trunc('day', now() AT TIME ZONE zone.name) AT TIME ZONE zone.name)
            ) AS called,
            serving.rooms
       FROM unnest($1::int[]) AS g(id)
      CROSS JOIN (SELECT schedule_start_at FROM queue_settings WHERE id = 1) qs
      CROSS JOIN (
        SELECT (SELECT timezone FROM editions WHERE event_key = current_edition()) AS name
      ) zone
      CROSS JOIN LATERAL queue_group_timing(g.id) t
      CROSS JOIN LATERAL (
        SELECT COALESCE(jsonb_agg(jsonb_build_object(
                 'paused', COALESCE(rqs.is_paused, true),
                 'capacity', ${ROOM_WAITING_CAPACITY_SQL},
                 'atDoor', (SELECT count(*) FROM queue_entries door
                             WHERE door.assigned_room_id = rqg.room_id AND door.status = 'called'),
                 'roomId', rqg.room_id,
                 'teamId', inside.repo_id,
                 'teamEntryId', inside.id,
                 'team', inside.team)), '[]'::jsonb) AS rooms
          FROM room_queue_groups rqg
          JOIN queue_groups qg ON qg.id = rqg.queue_group_id
          LEFT JOIN room_queue_state rqs ON rqs.room_id = rqg.room_id
          LEFT JOIN LATERAL (
            SELECT qe.id, qe.repo_id, jsonb_build_object(
                     'presenting', qe.status = 'presenting',
                     'elapsedMinutes', GREATEST(0, COALESCE(EXTRACT(EPOCH FROM
                       CASE WHEN qe.status = 'presenting'
                         THEN COALESCE(qe.presentation_paused_at, now()) - qe.presentation_started_at
                              - make_interval(secs => qe.presentation_paused_seconds::float8)
                         ELSE now() - COALESCE(qe.room_entered_at, qe.called_at) END), 0)) / 60
                   ) AS team
              FROM queue_entries qe
             WHERE qe.assigned_room_id = rqg.room_id AND qe.status IN ('in_room', 'presenting')
             LIMIT 1
          ) inside ON true
         WHERE rqg.queue_group_id = g.id
      ) serving`,
    [ids],
  );
  return new Map(rows.map((row) => [row.queue_group_id, estimateOf(row, startingEntryId)]));
}

/** H39: on the whole minute, or a clock that drops the seconds shows 14:19 for 14:19:59.999. */
export const finishTime = (now: number, minutes: number) =>
  new Date(Math.round(now / 60_000 + minutes) * 60_000).toISOString();
