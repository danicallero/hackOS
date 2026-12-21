import type { Queryable } from "../../db/pool.js";

/**
 * H46: rooms link to a `queue_groups` row, which gathers 1..N of one enterprise's
 * challenges.
 */

/** A missing membership is a malformed graph and resolves to no rows. */
export const GROUP_SIBLING_CHALLENGE_IDS_SQL = `
  SELECT sibling.challenge_id
    FROM queue_group_challenges self
    JOIN queue_group_challenges sibling ON sibling.queue_group_id = self.queue_group_id
   WHERE self.challenge_id = $1`;

const ROOM_CHALLENGE_IDS_SQL = `
  SELECT qgc.challenge_id
    FROM room_queue_groups rqg
    JOIN queue_group_challenges qgc ON qgc.queue_group_id = rqg.queue_group_id
    JOIN challenges c ON c.id = qgc.challenge_id AND c.is_test_account = false
   WHERE rqg.room_id = $1`;

const ROOM_CHALLENGE_IDS_FOR_MARKER_SQL = `
  SELECT qgc.challenge_id
    FROM room_queue_groups rqg
    JOIN queue_group_challenges qgc ON qgc.queue_group_id = rqg.queue_group_id
    JOIN challenges c ON c.id = qgc.challenge_id AND c.is_test_account = $2
   WHERE rqg.room_id = $1`;

/** The COALESCE covers a challenge with no group row. */
export const QUEUE_GROUP_LABEL_JOIN = `
  LEFT JOIN queue_group_challenges qgc_label ON qgc_label.challenge_id = c.id
  LEFT JOIN queue_groups qg_label ON qg_label.id = qgc_label.queue_group_id`;
export const QUEUE_GROUP_LABEL_SQL = `COALESCE(qg_label.display_name, c.title)`;

export async function roomChallengeIds(
  client: Queryable,
  roomId: number,
  fixtureMarker = false,
): Promise<number[]> {
  const sql = fixtureMarker ? ROOM_CHALLENGE_IDS_FOR_MARKER_SQL : ROOM_CHALLENGE_IDS_SQL;
  const params = fixtureMarker ? [roomId, fixtureMarker] : [roomId];
  const { rows } = await client.query(`${sql} ORDER BY qgc.challenge_id ASC`, params);
  return rows.map((row: { challenge_id: number }) => Number(row.challenge_id));
}

export async function challengeQueueGroupId(
  client: Queryable,
  challengeId: number,
): Promise<number | null> {
  const { rows } = await client.query(
    `SELECT queue_group_id FROM queue_group_challenges WHERE challenge_id = $1`,
    [challengeId],
  );
  return rows[0] ? Number(rows[0].queue_group_id) : null;
}

export async function queueGroupEnterpriseId(
  client: Queryable,
  queueGroupId: number,
): Promise<number | null> {
  const { rows } = await client.query(`SELECT enterprise_id FROM queue_groups WHERE id = $1`, [
    queueGroupId,
  ]);
  return rows[0] ? Number(rows[0].enterprise_id) : null;
}
