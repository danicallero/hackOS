import { pool } from "../../db/pool.js";
import { afterCommit } from "../../lib/after-commit.js";
import { likeContains } from "../../lib/like.js";
import { NotFoundError } from "../../runtime/errors.js";
import { broadcastReviewChanged } from "./broadcast.js";
import { assertQueueChallengeReadScope } from "./fixture-scope.js";
import { GROUP_SIBLING_CHALLENGE_IDS_SQL } from "./groups.js";
import { REPO_MEMBER_RELATION_SQL } from "./membership.js";
import { queuePositionsSql } from "./positions.js";
import { RESTING_TEAMS_SQL } from "./rest.js";

// H36

export async function joinJudgingSession(entryId: number, judgeId: number, roomId?: number) {
  if (roomId !== undefined) {
    const room = await pool.query(
      `SELECT 1 FROM rooms WHERE id = $1 AND event_key = current_edition()`,
      [roomId],
    );
    if (room.rowCount === 0) throw new NotFoundError("Room not found", { roomId });
  }
  const { rows } = await pool.query(
    `INSERT INTO judging_session (judge_id, queue_entry_id, room_id)
     VALUES ($1, $2, $3)
     ON CONFLICT (judge_id, queue_entry_id) WHERE ended_at IS NULL DO NOTHING
     RETURNING *`,
    [judgeId, entryId, roomId ?? null],
  );
  if (rows.length > 0) {
    await afterCommit(`session ${entryId} join broadcast`, () => broadcastReviewChanged(entryId));
    return rows[0];
  }
  const existing = await pool.query(
    `SELECT * FROM judging_session WHERE judge_id = $1 AND queue_entry_id = $2 AND ended_at IS NULL`,
    [judgeId, entryId],
  );
  return existing.rows[0];
}

export async function leaveJudgingSession(entryId: number, judgeId: number) {
  const { rows } = await pool.query(
    `UPDATE judging_session SET ended_at = now()
      WHERE judge_id = $1 AND queue_entry_id = $2 AND ended_at IS NULL
      RETURNING *`,
    [judgeId, entryId],
  );
  if (rows[0]) {
    await afterCommit(`session ${entryId} leave broadcast`, () => broadcastReviewChanged(entryId));
  }
  return rows[0] ?? null;
}

export async function listActiveJudgingSessions(entryId: number) {
  const { rows } = await pool.query(
    `SELECT js.*, u.name, u.surname
       FROM judging_session js
       JOIN queue_entries qe ON qe.id = js.queue_entry_id AND qe.event_key = current_edition()
       JOIN repos r ON r.id = qe.repo_id AND r.is_test_account = false
       JOIN users u ON u.id = js.judge_id
          AND u.account_state = 'active'
      WHERE js.queue_entry_id = $1 AND js.ended_at IS NULL
      ORDER BY js.started_at ASC`,
    [entryId],
  );
  return rows;
}

// H37

export async function searchChallengeQueue(challengeId: number, q: string, fixtureMarker: boolean) {
  await assertQueueChallengeReadScope(pool, challengeId, fixtureMarker);
  const like = likeContains(q);
  // H46: search every challenge of the shared queue.
  const { rows } = await pool.query(
    `SELECT qe.*, r.name AS repo_name,
            CASE WHEN qe.status IN ('waiting', 'called') THEN p.position END AS position,
            (ar.attempt_id IS NOT NULL) AS has_review, ar.status AS review_status,
            busy.room_id AS blocked_by_room_id,
            busy.room_name AS blocked_by_room_name,
            busy.room_name_i18n AS blocked_by_room_name_i18n,
            busy.team_name AS blocked_by_team_name,
            busy.status AS blocked_by_status,
            CASE WHEN qe.status = 'waiting' THEN rest.rest_ends_at END AS rest_ends_at
       FROM queue_entries qe
       JOIN repos r ON r.id = qe.repo_id AND r.is_test_account = $4
       JOIN challenges c ON c.id = qe.challenge_id AND c.is_test_account = $4
       LEFT JOIN attempt_review ar ON ar.attempt_id = qe.id
       LEFT JOIN (${RESTING_TEAMS_SQL}) rest ON rest.repo_id = qe.repo_id
       LEFT JOIN (${queuePositionsSql(
         "SELECT queue_group_id FROM queue_group_challenges WHERE challenge_id = $1",
       )}) p ON p.repo_id = qe.repo_id
       LEFT JOIN LATERAL (
         SELECT br.id AS room_id, br.name AS room_name, br.name_i18n AS room_name_i18n, brepo.name AS team_name, bqe.status
           FROM (${REPO_MEMBER_RELATION_SQL}) s1
           JOIN (${REPO_MEMBER_RELATION_SQL}) s2 ON s2.user_id = s1.user_id
           JOIN users scoped_member
             ON scoped_member.id = s1.user_id AND scoped_member.is_test_account = $4
           JOIN queue_entries bqe ON bqe.repo_id = s2.repo_id
                                  AND bqe.status IN ('called', 'in_room', 'presenting')
                                  AND bqe.id <> qe.id
                                  AND bqe.event_key = qe.event_key
           JOIN challenges bchallenge
             ON bchallenge.id = bqe.challenge_id AND bchallenge.is_test_account = $4
           JOIN rooms br ON br.id = bqe.assigned_room_id
           JOIN repos brepo ON brepo.id = bqe.repo_id AND brepo.is_test_account = $4
          WHERE s1.repo_id = qe.repo_id
          ORDER BY bqe.id
          LIMIT 1
       ) busy ON true
      WHERE qe.challenge_id IN (${GROUP_SIBLING_CHALLENGE_IDS_SQL})
        AND (unaccent(r.name) ILIKE unaccent($2) OR CAST(r.id AS text) = $3 OR CAST(qe.id AS text) = $3)
      ORDER BY p.position ASC NULLS LAST, qe.id ASC
      LIMIT 500`,
    [challengeId, like, q, fixtureMarker],
  );
  return rows;
}
