import { EVENTS } from "@hackos/shared/events";
import type { LocalizedRoom } from "@hackos/shared/localized-text";
import type { Question } from "@hackos/shared/questions";
import { pool, type Queryable, withTransaction } from "../../db/pool.js";
import { audit } from "../../lib/audit.js";
import { isSyntheticOperator } from "../../lib/fixture-subject-scope.js";
import { BadRequestError, ConflictError, NotFoundError } from "../../runtime/errors.js";
import { broadcastQueueEventWithMarker } from "./broadcast.js";
import { challengePanels, mergeJudgingPanels } from "./criteria-merge.js";
import {
  anyEvaluationStarted,
  lockEvaluationEntriesForChallenges,
  lockEvaluationEntriesForGroup,
} from "./evaluation-lock.js";
import { queueGroupFixtureMarkers } from "./fixture-scope.js";
import { notifyQueueTopologyChanged } from "./notify.js";
import { compactQueueGroupPositions } from "./ordering.js";
import { queueTeamStatusesSql } from "./progress.js";
import { QUEUE_WAITING_CAPACITY_SQL, setQueueWaitingCapacity } from "./waiting-capacity.js";

/**
 * H46: merging an enterprise's challenges into one judging queue and splitting them.
 * - A group only holds challenges of its own enterprise; `queue_group_enterprise_guard`
 *   enforces it, and it is re-checked here to raise a business error.
 * - Merging is refused once any team involved has been evaluated, not merely once a queue
 *   exists: positions are renumbered and the judging form replaced, both of which
 *   organizers legitimately do minutes before the first team walks in.
 * - Rooms follow only when a source group is emptied, and are repointed rather than lost
 *   to the FK's `ON DELETE CASCADE`.
 */

interface QueueGroupChallenge {
  id: number;
  title: string;
  presentationSeconds: number;
  preparationSeconds: number;
}

export interface QueueGroupSummary {
  id: number;
  enterpriseId: number;
  enterpriseName: string;
  enterpriseLogoUrl: string | null;
  enterpriseLogoNegativeUrl: string | null;
  displayName: string;
  /** Of each room without a value of its own. */
  maxInWaitingArea: number;
  /** H39: the configured times the queue applies, from `queue_group_timing()`. */
  presentationSeconds: number;
  preparationSeconds: number;
  /** Each with its own times; without a target of its own a challenge takes the queue's. */
  challenges: QueueGroupChallenge[];
  /** `maxInWaitingArea` is null while the room uses the queue's. */
  rooms: Array<{ id: number; name: string; maxInWaitingArea: number | null }>;
  criteria: Question[] | null;
  /** A team that applied to two challenges of a shared queue counts once. */
  teams: number;
  /** H40: the judging desk's figures; the total keeps withdrawn and disqualified teams. */
  evaluatedTeams: number;
  totalTeams: number;
  shared: boolean;
  /** Merging, splitting and editing the merged form are refused once true. */
  evaluationStarted: boolean;
}

const TIMING_PRESENTATION_SECONDS = "round(timing.target_minutes * 60)::int";

const GROUP_SUMMARY_SQL = `
  SELECT qg.id, qg.enterprise_id, e.name AS enterprise_name,
         e.logo_url AS enterprise_logo_url,
         COALESCE(e.logo_negative_url, e.logo_url) AS enterprise_logo_negative_url,
         qg.display_name, qg.judging_panel_criteria,
         ${QUEUE_WAITING_CAPACITY_SQL} AS max_in_waiting_area,
         ${TIMING_PRESENTATION_SECONDS} AS presentation_seconds,
         round(timing.preparation_minutes * 60)::int AS preparation_seconds,
         COALESCE((SELECT jsonb_agg(jsonb_build_object('id', c.id, 'title', c.title,
                            'presentationSeconds',
                            COALESCE(c.target_seconds_per_team, ${TIMING_PRESENTATION_SECONDS}),
                            'preparationSeconds', c.preparation_seconds) ORDER BY c.id)
                     FROM queue_group_challenges qgc
                     JOIN challenges c ON c.id = qgc.challenge_id
                    WHERE qgc.queue_group_id = qg.id), '[]'::jsonb) AS challenges,
         COALESCE((SELECT jsonb_agg(jsonb_build_object('id', rm.id, 'name', rm.name, 'name_i18n', rm.name_i18n,
                                                        'maxInWaitingArea', rqg.max_in_waiting_area) ORDER BY rm.name)
                     FROM room_queue_groups rqg
                     JOIN rooms rm ON rm.id = rqg.room_id
                    WHERE rqg.queue_group_id = qg.id), '[]'::jsonb) AS rooms,
         (SELECT count(DISTINCT qe.repo_id)::int
            FROM queue_group_challenges qgc
            JOIN queue_entries qe ON qe.challenge_id = qgc.challenge_id
            JOIN repos r ON r.id = qe.repo_id AND r.is_test_account = false
           WHERE qgc.queue_group_id = qg.id
             AND qe.status NOT IN ('cancelled', 'disqualified')) AS teams,
         progress.evaluated AS evaluated_teams, progress.total AS total_teams,
         EXISTS (SELECT 1
                   FROM queue_group_challenges qgc
                   JOIN queue_entries qe ON qe.challenge_id = qgc.challenge_id
                   JOIN repos r ON r.id = qe.repo_id AND r.is_test_account = false
                   LEFT JOIN attempt_review ar ON ar.attempt_id = qe.id
                  WHERE qgc.queue_group_id = qg.id
                    AND (qe.status = 'completed' OR ar.status = 'submitted')) AS evaluation_started
    FROM queue_groups qg
    JOIN enterprises e ON e.id = qg.enterprise_id
   CROSS JOIN LATERAL queue_group_timing(qg.id) timing
   CROSS JOIN LATERAL (
     SELECT count(*)::int AS total,
            count(*) FILTER (WHERE team.status = 'completed')::int AS evaluated
       FROM (${queueTeamStatusesSql("qg.id", "false")}) team
   ) progress
   WHERE NOT EXISTS (
     SELECT 1
       FROM queue_group_challenges hidden_qgc
       JOIN challenges hidden_c ON hidden_c.id = hidden_qgc.challenge_id
      WHERE hidden_qgc.queue_group_id = qg.id
        AND hidden_c.is_test_account = true
   )`;

type QueueTopologySnapshot = {
  queueGroupIds: number[];
  challengeIds: number[];
};
type QueueTopologyPair = [QueueTopologySnapshot, QueueTopologySnapshot];

async function captureQueueTopology(
  client: Queryable,
  queueGroupIds: readonly number[],
): Promise<QueueTopologySnapshot> {
  const normalizedGroupIds = [...new Set(queueGroupIds)].filter(Number.isFinite);
  if (normalizedGroupIds.length === 0) {
    return { queueGroupIds: [], challengeIds: [] };
  }
  const { rows } = await client.query<{ queue_group_id: number; challenge_id: number }>(
    `SELECT queue_group_id, challenge_id
       FROM queue_group_challenges
      WHERE queue_group_id = ANY($1::int[])`,
    [normalizedGroupIds],
  );
  return {
    // Ids of groups about to lose their memberships, so participants are still refreshed.
    queueGroupIds: normalizedGroupIds,
    challengeIds: [...new Set(rows.map((row) => Number(row.challenge_id)))],
  };
}

async function broadcastQueueTopology(topology: QueueTopologySnapshot[]): Promise<void> {
  const queueGroupIds = [...new Set(topology.flatMap((snapshot) => snapshot.queueGroupIds))].filter(
    Number.isFinite,
  );
  if (queueGroupIds.length === 0) return;
  let markers: Map<number, boolean | null>;
  try {
    markers = await queueGroupFixtureMarkers(pool, queueGroupIds);
  } catch (err) {
    console.error("[queue] unable to scope queue group broadcasts", err);
    return;
  }
  await Promise.all(
    queueGroupIds.map((queueGroupId) =>
      broadcastQueueEventWithMarker(markers.get(queueGroupId) ?? null, EVENTS.QUEUE_ROOM_CHANGED, {
        queueGroupId,
      }),
    ),
  );
}

function toSummary(row: {
  id: number;
  enterprise_id: number;
  enterprise_name: string;
  enterprise_logo_url: string | null;
  enterprise_logo_negative_url: string | null;
  display_name: string;
  judging_panel_criteria: unknown;
  max_in_waiting_area: number;
  presentation_seconds: number;
  preparation_seconds: number;
  challenges: QueueGroupChallenge[];
  rooms: QueueGroupSummary["rooms"];
  teams: number;
  evaluated_teams: number;
  total_teams: number;
  evaluation_started: boolean;
}): QueueGroupSummary {
  return {
    id: Number(row.id),
    enterpriseId: Number(row.enterprise_id),
    enterpriseName: row.enterprise_name,
    enterpriseLogoUrl: row.enterprise_logo_url,
    enterpriseLogoNegativeUrl: row.enterprise_logo_negative_url,
    displayName: row.display_name,
    maxInWaitingArea: row.max_in_waiting_area,
    presentationSeconds: row.presentation_seconds,
    preparationSeconds: row.preparation_seconds,
    challenges: row.challenges ?? [],
    rooms: row.rooms ?? [],
    criteria: Array.isArray(row.judging_panel_criteria)
      ? (row.judging_panel_criteria as Question[])
      : null,
    teams: Number(row.teams ?? 0),
    evaluatedTeams: row.evaluated_teams,
    totalTeams: row.total_teams,
    shared: (row.challenges ?? []).length > 1,
    evaluationStarted: Boolean(row.evaluation_started),
  };
}

export async function listEnterpriseQueueGroups(
  enterpriseId: number,
): Promise<QueueGroupSummary[]> {
  const { rows } = await pool.query(
    `${GROUP_SUMMARY_SQL} AND qg.enterprise_id = $1 ORDER BY qg.display_name ASC, qg.id ASC`,
    [enterpriseId],
  );
  return rows.map(toSummary);
}

/**
 * The scope is the caller's authority: global queue/sponsor admins see every queue,
 * sponsor representatives only their enterprises'.
 */
export async function listManageableQueueGroups(
  userId: number,
  isAdmin: boolean,
): Promise<QueueGroupSummary[]> {
  // These counts are not marker-scoped, so synthetic operators fail closed.
  if (await isSyntheticOperator(pool, userId)) return [];
  const { rows } = await pool.query(
    `${GROUP_SUMMARY_SQL}
      AND qg.event_key = current_edition()
      AND ($1::boolean
         OR EXISTS (SELECT 1 FROM sponsors s
                     WHERE s.enterprise_id = qg.enterprise_id AND s.user_id = $2)
      )
      ORDER BY e.name ASC, qg.display_name ASC, qg.id ASC`,
    [isAdmin, userId],
  );
  return rows.map(toSummary);
}

/**
 * plan/07 §2: group locks in id order, then entry locks in id order, the same order as
 * review submission, so concurrent merge/split/submit cannot deadlock or act on a stale
 * evaluation check.
 */
async function lockEnterpriseGroups(client: Queryable, enterpriseId: number): Promise<void> {
  await client.query(
    `SELECT id FROM queue_groups WHERE enterprise_id = $1 ORDER BY id FOR UPDATE`,
    [enterpriseId],
  );
}

async function assertEnterpriseChallenges(
  client: Queryable,
  enterpriseId: number,
  challengeIds: number[],
): Promise<Array<{ id: number; queue_group_id: number }>> {
  const { rows } = await client.query(
    `SELECT c.id, s.enterprise_id, qgc.queue_group_id
       FROM challenges c
       JOIN sponsors s ON s.id = c.author
       LEFT JOIN queue_group_challenges qgc ON qgc.challenge_id = c.id
      WHERE c.id = ANY($1::int[])
        AND c.is_test_account = false
      FOR SHARE OF c, s`,
    [challengeIds],
  );
  const found = new Set(rows.map((row: { id: number }) => Number(row.id)));
  const missing = challengeIds.filter((id) => !found.has(id));
  if (missing.length) throw new NotFoundError("Challenge not found", { challengeIds: missing });

  const foreign = rows
    .filter((row: { enterprise_id: number }) => Number(row.enterprise_id) !== enterpriseId)
    .map((row: { id: number }) => Number(row.id));
  if (foreign.length) {
    // Surface the database trigger's rule as a business error.
    throw new BadRequestError("A shared queue cannot span companies", {
      enterpriseId,
      challengeIds: foreign,
    });
  }
  return rows as Array<{ id: number; queue_group_id: number }>;
}

export interface MergeQueueGroupsInput {
  enterpriseId: number;
  challengeIds: number[];
  displayName: string;
  actorId: number;
  request?: { ip?: string; userAgent?: string };
}

/**
 * Idempotent by outcome. The merged judging form is stored at once so judges never see
 * two forms for one group.
 */
export async function mergeQueueGroups(
  input: MergeQueueGroupsInput,
): Promise<QueueGroupSummary & { mergedPanel: { duplicatesDropped: number } }> {
  const { enterpriseId, challengeIds, displayName, actorId } = input;
  const unique = [...new Set(challengeIds)].sort((a, b) => a - b);
  const primary = unique[0];
  if (unique.length < 2 || primary === undefined) {
    throw new BadRequestError("A shared queue needs at least two challenges", { challengeIds });
  }

  const result = await withTransaction(async (client) => {
    await lockEnterpriseGroups(client, enterpriseId);
    const challenges = await assertEnterpriseChallenges(client, enterpriseId, unique);
    await lockEvaluationEntriesForChallenges(client, unique);
    if (await anyEvaluationStarted(client, unique)) {
      throw new ConflictError("Cannot merge queues once a team has been evaluated", {
        challengeIds,
      });
    }

    // Stable target, so a retried merge lands on the same group.
    const targetGroupId = Number(
      challenges.find((row) => Number(row.id) === primary)?.queue_group_id,
    );
    if (!Number.isFinite(targetGroupId)) {
      throw new NotFoundError("Challenge has no queue group", { challengeId: primary });
    }

    const sourceGroupIds = [
      ...new Set(
        challenges
          .map((row) => Number(row.queue_group_id))
          .filter((id) => Number.isFinite(id) && id !== targetGroupId),
      ),
    ];
    const beforeTopology = await captureQueueTopology(client, [targetGroupId, ...sourceGroupIds]);

    const before = (await client.query(`${GROUP_SUMMARY_SQL} AND qg.id = $1`, [targetGroupId]))
      .rows[0];

    const { rows: capacityRows } = await client.query<{ highest: number }>(
      `SELECT max(${QUEUE_WAITING_CAPACITY_SQL}) AS highest FROM queue_groups qg WHERE id = ANY($1::int[])`,
      [[targetGroupId, ...sourceGroupIds]],
    );

    await client.query(
      `UPDATE queue_group_challenges SET queue_group_id = $1 WHERE challenge_id = ANY($2::int[])`,
      [targetGroupId, unique],
    );

    // A source group may keep unselected challenges; only an emptied group gives up rooms.
    if (sourceGroupIds.length) {
      const { rows: emptiedSourceRows } = await client.query<{ id: number }>(
        `SELECT id
           FROM queue_groups qg
          WHERE qg.id = ANY($1::int[])
            AND NOT EXISTS (
              SELECT 1 FROM queue_group_challenges qgc
               WHERE qgc.queue_group_id = qg.id
            )
          ORDER BY id
          FOR UPDATE`,
        [sourceGroupIds],
      );
      const emptiedSourceGroupIds = emptiedSourceRows.map((row) => Number(row.id));
      if (emptiedSourceGroupIds.length) {
        await client.query(
          `UPDATE room_queue_groups SET queue_group_id = $1, assigned_at = now()
          WHERE queue_group_id = ANY($2::int[])
            AND room_id NOT IN (SELECT room_id FROM room_queue_groups WHERE queue_group_id = $1)`,
          [targetGroupId, emptiedSourceGroupIds],
        );
        // Drop duplicate links before removing the emptied source group.
        await client.query(`DELETE FROM room_queue_groups WHERE queue_group_id = ANY($1::int[])`, [
          emptiedSourceGroupIds,
        ]);
      }
      await client.query(
        `DELETE FROM queue_groups qg
          WHERE qg.id = ANY($1::int[])
            AND NOT EXISTS (SELECT 1 FROM queue_group_challenges qgc
                             WHERE qgc.queue_group_id = qg.id)`,
        [emptiedSourceGroupIds],
      );
    }

    // Each challenge numbered its own positions from 1, so merged rows collide.
    await compactQueueGroupPositions(client, primary);

    const merged = mergeJudgingPanels(await challengePanels(client, unique));
    await client.query(
      `UPDATE queue_groups
          SET display_name = $1, judging_panel_criteria = $2::jsonb, max_in_waiting_area = $4
        WHERE id = $3`,
      [displayName, JSON.stringify(merged.questions), targetGroupId, capacityRows[0]?.highest],
    );

    const afterTopology = await captureQueueTopology(client, [targetGroupId, ...sourceGroupIds]);

    const after = (await client.query(`${GROUP_SUMMARY_SQL} AND qg.id = $1`, [targetGroupId]))
      .rows[0];

    await audit(client, {
      actorId,
      entityType: "queue_group",
      entityId: targetGroupId,
      action: "queue_group.merge",
      before,
      after: { ...after, mergedFromGroupIds: sourceGroupIds },
      ip: input.request?.ip,
      userAgent: input.request?.userAgent,
    });

    return {
      summary: toSummary(after),
      duplicatesDropped: merged.duplicatesDropped,
      topology: [beforeTopology, afterTopology] as QueueTopologyPair,
    };
  });

  await broadcastQueueTopology(result.topology);
  await notifyQueueTopologyChanged(pool, {
    oldQueueGroupIds: result.topology[0].queueGroupIds,
    newQueueGroupIds: result.topology[1].queueGroupIds,
    oldChallengeIds: result.topology[0].challengeIds,
    newChallengeIds: result.topology[1].challengeIds,
  });
  return { ...result.summary, mergedPanel: { duplicatesDropped: result.duplicatesDropped } };
}

/** Entries are locked in id order first, as in ordering.ts. */
async function compactSplitGroupPositions(
  client: Queryable,
  challengeIds: readonly number[],
): Promise<void> {
  await client.query(
    `SELECT id FROM queue_entries
      WHERE challenge_id = ANY($1::int[]) AND status IN ('waiting', 'called')
      ORDER BY id
      FOR UPDATE`,
    [challengeIds],
  );
  await client.query(
    `UPDATE queue_entries qe
        SET position = ranked.position
       FROM (
         SELECT id, ROW_NUMBER() OVER (
                  PARTITION BY challenge_id
                  ORDER BY position ASC NULLS LAST, id ASC
                ) AS position
           FROM queue_entries
          WHERE challenge_id = ANY($1::int[]) AND status IN ('waiting', 'called')
       ) ranked
      WHERE qe.id = ranked.id AND qe.position IS DISTINCT FROM ranked.position`,
    [challengeIds],
  );
}

/** The challenge holding the original group keeps it, so no orphan group is left. */
export async function splitQueueGroup(input: {
  enterpriseId: number;
  queueGroupId: number;
  actorId: number;
  request?: { ip?: string; userAgent?: string };
}): Promise<QueueGroupSummary[]> {
  const { enterpriseId, queueGroupId, actorId } = input;

  const result = await withTransaction(async (client) => {
    await lockEnterpriseGroups(client, enterpriseId);
    const before = (await client.query(`${GROUP_SUMMARY_SQL} AND qg.id = $1`, [queueGroupId]))
      .rows[0];
    if (!before) throw new NotFoundError("Queue group not found", { queueGroupId });
    if (Number(before.enterprise_id) !== enterpriseId) {
      throw new NotFoundError("Queue group not found", { queueGroupId });
    }
    const memberIds = (before.challenges as Array<{ id: number }>).map((c) => Number(c.id));
    if (memberIds.length < 2) {
      throw new BadRequestError("Queue group is not shared", { queueGroupId });
    }
    await lockEvaluationEntriesForChallenges(client, memberIds);
    if (await anyEvaluationStarted(client, memberIds)) {
      throw new ConflictError("Cannot split a queue once a team has been evaluated", {
        queueGroupId,
      });
    }
    const beforeTopology = await captureQueueTopology(client, [queueGroupId]);

    const [kept, ...moved] = memberIds;
    if (kept === undefined) throw new BadRequestError("Queue group is empty", { queueGroupId });
    if (moved.length > 0) {
      await client.query(
        `WITH src AS (
           SELECT c.id AS challenge_id, c.title,
                  nextval(pg_get_serial_sequence('queue_groups', 'id'))::int AS group_id
             FROM challenges c
            WHERE c.id = ANY($3::int[])
         ), created AS (
           INSERT INTO queue_groups
             (id, enterprise_id, display_name, created_by, max_in_waiting_area)
           OVERRIDING SYSTEM VALUE
           SELECT group_id, $1::int, title, $2::int, $4::int FROM src
         )
         UPDATE queue_group_challenges qgc
            SET queue_group_id = src.group_id
           FROM src
          WHERE qgc.challenge_id = src.challenge_id`,
        [enterpriseId, actorId, moved, before.max_in_waiting_area],
      );
    }
    // The kept group is 1:1 again, so a merged judging form no longer applies.
    await client.query(
      `UPDATE queue_groups qg
          SET display_name = c.title, judging_panel_criteria = NULL
         FROM challenges c
        WHERE c.id = $1 AND qg.id = $2`,
      [kept, queueGroupId],
    );
    await compactSplitGroupPositions(client, memberIds);

    await audit(client, {
      actorId,
      entityType: "queue_group",
      entityId: queueGroupId,
      action: "queue_group.split",
      before,
      after: { challengeIds: memberIds },
      ip: input.request?.ip,
      userAgent: input.request?.userAgent,
    });

    const { rows: after } = await client.query(
      `${GROUP_SUMMARY_SQL}
        AND qg.id IN (SELECT queue_group_id FROM queue_group_challenges
                         WHERE challenge_id = ANY($1::int[]))
        ORDER BY qg.display_name ASC, qg.id ASC`,
      [memberIds],
    );
    const afterTopology = await captureQueueTopology(client, [
      queueGroupId,
      ...after.map((row) => Number(row.id)),
    ]);
    return {
      groups: after.map(toSummary),
      topology: [beforeTopology, afterTopology] as QueueTopologyPair,
    };
  });

  await broadcastQueueTopology(result.topology);
  await notifyQueueTopologyChanged(pool, {
    oldQueueGroupIds: result.topology[0].queueGroupIds,
    newQueueGroupIds: result.topology[1].queueGroupIds,
    oldChallengeIds: result.topology[0].challengeIds,
    newChallengeIds: result.topology[1].challengeIds,
  });
  return result.groups;
}

function assertGroupFormEditable(
  before: { challenges: unknown; evaluation_started: boolean },
  criteria: Question[] | undefined,
  queueGroupId: number,
): void {
  if (criteria === undefined) return;
  const shared = (before.challenges as unknown[]).length > 1;
  if (!shared) {
    throw new BadRequestError("Only shared queues have their own judging form", { queueGroupId });
  }
  if (before.evaluation_started) {
    throw new ConflictError("Judging form is locked: a team has already been evaluated", {
      queueGroupId,
      code: "panel_locked",
    });
  }
}

/** Only a shared group has a form of its own; a 1:1 group's form is its challenge's. */
export async function updateQueueGroup(input: {
  queueGroupId: number;
  displayName?: string;
  criteria?: Question[];
  maxInWaitingArea?: number;
  actorId: number;
  request?: { ip?: string; userAgent?: string };
}): Promise<QueueGroupSummary> {
  const { queueGroupId, displayName, criteria, maxInWaitingArea, actorId } = input;

  const result = await withTransaction(async (client) => {
    const locked = await client.query(`SELECT id FROM queue_groups WHERE id = $1 FOR UPDATE`, [
      queueGroupId,
    ]);
    if (!locked.rowCount) throw new NotFoundError("Queue group not found", { queueGroupId });
    if (criteria !== undefined) await lockEvaluationEntriesForGroup(client, queueGroupId);

    const before = (await client.query(`${GROUP_SUMMARY_SQL} AND qg.id = $1`, [queueGroupId]))
      .rows[0];
    if (!before) throw new NotFoundError("Queue group not found", { queueGroupId });
    assertGroupFormEditable(before, criteria, queueGroupId);
    const beforeTopology = await captureQueueTopology(client, [queueGroupId]);

    await client.query(
      `UPDATE queue_groups
          SET display_name = COALESCE($1, display_name),
              judging_panel_criteria = COALESCE($2::jsonb, judging_panel_criteria)
        WHERE id = $3`,
      [displayName ?? null, criteria ? JSON.stringify(criteria) : null, queueGroupId],
    );
    if (maxInWaitingArea !== undefined) {
      await setQueueWaitingCapacity(client, queueGroupId, maxInWaitingArea);
    }

    const after = (await client.query(`${GROUP_SUMMARY_SQL} AND qg.id = $1`, [queueGroupId]))
      .rows[0];
    await audit(client, {
      actorId,
      entityType: "queue_group",
      entityId: queueGroupId,
      action: "queue_group.update",
      before,
      after,
      ip: input.request?.ip,
      userAgent: input.request?.userAgent,
    });
    const afterTopology = await captureQueueTopology(client, [queueGroupId]);
    return {
      summary: toSummary(after),
      topology: [beforeTopology, afterTopology] as QueueTopologyPair,
    };
  });

  await broadcastQueueTopology(result.topology);
  await notifyQueueTopologyChanged(pool, {
    oldQueueGroupIds: result.topology[0].queueGroupIds,
    newQueueGroupIds: result.topology[1].queueGroupIds,
    oldChallengeIds: result.topology[0].challengeIds,
    newChallengeIds: result.topology[1].challengeIds,
  });
  return result.summary;
}

/**
 * The room to queue link is `UNIQUE(room_id)`, so this takes the named rooms from other
 * queues of the SAME enterprise. Moving a room between enterprises is a venue decision and
 * stays an admin action.
 */
export async function setQueueGroupRooms(input: {
  queueGroupId: number;
  roomIds: number[];
  actorId: number;
  request?: { ip?: string; userAgent?: string };
}): Promise<QueueGroupSummary> {
  const { queueGroupId, actorId } = input;
  const roomIds = [...new Set(input.roomIds)];

  const result = await withTransaction(async (client) => {
    const initial = (await client.query(`${GROUP_SUMMARY_SQL} AND qg.id = $1`, [queueGroupId]))
      .rows[0];
    if (!initial) throw new NotFoundError("Queue group not found", { queueGroupId });

    // Same group-before-room lock order as merge/split.
    const { rows: servingBefore } = await client.query<{
      room_id: number;
      queue_group_id: number;
    }>(
      `SELECT rqg.room_id, rqg.queue_group_id
         FROM room_queue_groups rqg
        WHERE rqg.room_id = ANY($1::int[])
        ORDER BY rqg.queue_group_id, rqg.room_id`,
      [roomIds],
    );
    const affectedGroupIds = [
      ...new Set([queueGroupId, ...servingBefore.map((row) => Number(row.queue_group_id))]),
    ]
      .filter(Number.isFinite)
      .sort((a, b) => a - b);
    await client.query(
      `SELECT id
         FROM queue_groups
        WHERE id = ANY($1::int[])
        ORDER BY id
        FOR UPDATE`,
      [affectedGroupIds],
    );
    const before = (await client.query(`${GROUP_SUMMARY_SQL} AND qg.id = $1`, [queueGroupId]))
      .rows[0];
    if (!before) throw new NotFoundError("Queue group not found", { queueGroupId });
    const enterpriseId = Number(before.enterprise_id);

    // H38, H46: rooms already serving the target must be locked too (an empty `roomIds`
    // clears them), or a concurrent replacement could commit unseen and its old group would
    // miss invalidation.
    const { rows: targetServingBefore } = await client.query<{ room_id: number }>(
      `SELECT room_id
         FROM room_queue_groups
        WHERE queue_group_id = $1
        ORDER BY room_id`,
      [queueGroupId],
    );

    // Id order avoids deadlocks between enterprises claiming the same room.
    const roomIdsToLock = [
      ...new Set([
        ...roomIds,
        ...servingBefore
          .filter((row) => Number(row.queue_group_id) === queueGroupId)
          .map((row) => Number(row.room_id)),
        ...targetServingBefore.map((row) => Number(row.room_id)),
      ]),
    ].sort((a, b) => a - b);
    if (roomIdsToLock.length) {
      await client.query(`SELECT id FROM rooms WHERE id = ANY($1::int[]) ORDER BY id FOR UPDATE`, [
        roomIdsToLock,
      ]);
    }
    // Serving links are stable only once rooms are locked, so re-read them.
    const { rows: servingAtLock } = await client.query<{
      room_id: number;
      queue_group_id: number;
    }>(
      `SELECT rqg.room_id, rqg.queue_group_id
         FROM room_queue_groups rqg
        WHERE rqg.room_id = ANY($1::int[])
        ORDER BY rqg.queue_group_id, rqg.room_id`,
      [roomIdsToLock],
    );
    const topologyGroupIds = [
      ...new Set([...affectedGroupIds, ...servingAtLock.map((row) => Number(row.queue_group_id))]),
    ]
      .filter(Number.isFinite)
      .sort((a, b) => a - b);
    const beforeTopology = await captureQueueTopology(client, topologyGroupIds);

    if (roomIds.length) {
      const { rows: found } = await client.query(`SELECT id FROM rooms WHERE id = ANY($1::int[])`, [
        roomIds,
      ]);
      if (found.length !== roomIds.length) {
        const known = new Set(found.map((row: { id: number }) => Number(row.id)));
        throw new NotFoundError("Room not found", {
          roomIds: roomIds.filter((id) => !known.has(id)),
        });
      }
      // Only rooms in this enterprise's pool; pooling a room is an admin action.
      const { rows: outsidePool } = await client.query(
        `SELECT r.id AS room_id
           FROM rooms r
           LEFT JOIN room_enterprises re ON re.room_id = r.id
          WHERE r.id = ANY($1::int[])
            AND re.enterprise_id IS DISTINCT FROM $2`,
        [roomIds, enterpriseId],
      );
      if (outsidePool.length) {
        throw new ConflictError("Room is not in this company's room pool", {
          roomIds: outsidePool.map((row: { room_id: number }) => Number(row.room_id)),
        });
      }
    }

    await client.query(
      `DELETE FROM room_queue_groups
        WHERE queue_group_id = $1 AND NOT (room_id = ANY($2::int[]))`,
      [queueGroupId, roomIds],
    );
    if (roomIds.length) {
      await client.query(
        `INSERT INTO room_queue_groups (room_id, queue_group_id, assigned_by)
         SELECT unnest($2::int[]), $1, $3
         ON CONFLICT (room_id) DO UPDATE
           SET queue_group_id = EXCLUDED.queue_group_id,
               assigned_by = EXCLUDED.assigned_by,
               assigned_at = now()`,
        [queueGroupId, roomIds, actorId],
      );
    }

    const after = (await client.query(`${GROUP_SUMMARY_SQL} AND qg.id = $1`, [queueGroupId]))
      .rows[0];
    await audit(client, {
      actorId,
      entityType: "queue_group",
      entityId: queueGroupId,
      action: "queue_group.set_rooms",
      before: { rooms: before.rooms },
      after: { rooms: after.rooms },
      ip: input.request?.ip,
      userAgent: input.request?.userAgent,
    });
    const afterTopology = await captureQueueTopology(client, topologyGroupIds);
    return {
      summary: toSummary(after),
      topology: [beforeTopology, afterTopology] as QueueTopologyPair,
    };
  });

  await broadcastQueueTopology(result.topology);
  await notifyQueueTopologyChanged(pool, {
    oldQueueGroupIds: result.topology[0].queueGroupIds,
    newQueueGroupIds: result.topology[1].queueGroupIds,
    oldChallengeIds: result.topology[0].challengeIds,
    newChallengeIds: result.topology[1].challengeIds,
  });
  return result.summary;
}

/** Only the enterprise's room pool (room_enterprises), not every unassigned room. */
export async function assignableRooms(
  enterpriseId: number,
): Promise<
  Array<Pick<LocalizedRoom, "name" | "name_i18n"> & { id: number; queueGroupId: number | null }>
> {
  const { rows } = await pool.query(
    `SELECT r.id, r.name, r.name_i18n, rqg.queue_group_id
       FROM rooms r
       JOIN room_enterprises re ON re.room_id = r.id AND re.enterprise_id = $1
       LEFT JOIN room_queue_groups rqg ON rqg.room_id = r.id
      ORDER BY r.name ASC`,
    [enterpriseId],
  );
  return rows.map((row: LocalizedRoom & { id: number; queue_group_id: number | null }) => ({
    id: Number(row.id),
    name: row.name,
    name_i18n: row.name_i18n,
    queueGroupId: row.queue_group_id === null ? null : Number(row.queue_group_id),
  }));
}

/** Writes nothing. */
export async function previewMergedPanel(enterpriseId: number, challengeIds: number[]) {
  return withTransaction(async (client) => {
    await assertEnterpriseChallenges(client, enterpriseId, challengeIds);
    const merged = mergeJudgingPanels(await challengePanels(client, challengeIds));
    return {
      questions: merged.questions,
      duplicatesDropped: merged.duplicatesDropped,
      renamedKeys: merged.renamedKeys,
    };
  });
}
