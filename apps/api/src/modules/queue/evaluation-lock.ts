import { pool, type Queryable } from "../../db/pool.js";
import { GROUP_SIBLING_CHALLENGE_IDS_SQL } from "./groups.js";

/**
 * H46: the judging form and the shared-vs-per-challenge choice stay editable until the
 * first submitted evaluation, not the scheduled start: organizers routinely fix both just
 * before the first team walks in. The scope is the queue group, which a judging form
 * belongs to. A `completed` entry also counts, for presentations closed by hand without a
 * review.
 */
export async function evaluationStarted(client: Queryable, challengeId: number): Promise<boolean> {
  const { rows } = await client.query(
    `SELECT 1
       FROM queue_entries qe
       LEFT JOIN attempt_review ar ON ar.attempt_id = qe.id
      WHERE qe.challenge_id IN (${GROUP_SIBLING_CHALLENGE_IDS_SQL})
        AND (qe.status = 'completed' OR ar.status = 'submitted')
      LIMIT 1`,
    [challengeId],
  );
  return rows.length > 0;
}

export async function anyEvaluationStarted(
  client: Queryable,
  challengeIds: number[],
): Promise<boolean> {
  if (challengeIds.length === 0) return false;
  const { rows } = await client.query(
    `SELECT 1
       FROM queue_entries qe
       LEFT JOIN attempt_review ar ON ar.attempt_id = qe.id
      WHERE qe.challenge_id = ANY($1::int[])
        AND (qe.status = 'completed' OR ar.status = 'submitted')
      LIMIT 1`,
    [challengeIds],
  );
  return rows.length > 0;
}

/**
 * H46, docs/product/rules.md §2: queue-group configuration takes group locks then these entry locks,
 * the same order as evaluation submission (`lockQueueGroupForEntry`), so the following
 * `anyEvaluationStarted` check cannot go stale before commit.
 */
export async function lockEvaluationEntriesForChallenges(
  client: Queryable,
  challengeIds: number[],
): Promise<void> {
  if (challengeIds.length === 0) return;
  await client.query(
    `SELECT qe.id
       FROM queue_entries qe
      WHERE qe.challenge_id = ANY($1::int[])
      ORDER BY qe.id
      FOR UPDATE`,
    [challengeIds],
  );
}

export async function lockEvaluationEntriesForGroup(
  client: Queryable,
  queueGroupId: number,
): Promise<void> {
  await client.query(
    `SELECT qe.id
       FROM queue_group_challenges qgc
       JOIN queue_entries qe ON qe.challenge_id = qgc.challenge_id
      WHERE qgc.queue_group_id = $1
      ORDER BY qe.id
      FOR UPDATE OF qe`,
    [queueGroupId],
  );
}

/**
 * A concurrent merge may delete the former group while this waits, returning no row from
 * the old snapshot, hence the single retry. A missing entry is the caller's not-found check.
 */
export async function lockQueueGroupForEntry(
  client: Queryable,
  entryId: number,
  /** SHARE lets the judges of several rooms save at once and still waits for a change of the form. */
  strength: "UPDATE" | "SHARE" = "UPDATE",
): Promise<void> {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const result = await client.query(
      `SELECT qg.id
         FROM queue_entries qe
         JOIN queue_group_challenges qgc ON qgc.challenge_id = qe.challenge_id
         JOIN queue_groups qg ON qg.id = qgc.queue_group_id
        WHERE qe.id = $1
        FOR ${strength} OF qg`,
      [entryId],
    );
    if (result.rowCount) return;
  }
}

export function challengePanelLocked(challengeId: number): Promise<boolean> {
  return evaluationStarted(pool, challengeId);
}
