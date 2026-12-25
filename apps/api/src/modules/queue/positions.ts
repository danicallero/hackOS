/**
 * H29, H38, H41: the queue position every surface shows, 1 = the next team to enter. The called
 * teams go first, in call order, then the queue. A team in the room is already inside and does
 * not count. Calling the next team therefore moves nobody.
 *
 * `position` counts the whole shared queue (H46), whichever room each team was called to.
 * `call_rank` counts only the teams still to be called before this one: estimates promise the
 * time until the call (H38), not until the door opens. It is null once called.
 *
 * One row per team and queue group, on the entry that holds its turn. A team already in a room or
 * judged for a sibling challenge has used that turn. Real and synthetic teams are numbered
 * apart (H54).
 *
 * `groupIds` is a SQL subquery or expression valid inside `= ANY (...)`.
 */
export const queuePositionsSql = (groupIds: string) => `
  SELECT turn.queue_group_id, turn.repo_id, turn.entry_id, turn.is_test_account, turn.status,
         (ROW_NUMBER() OVER (
           PARTITION BY turn.queue_group_id, turn.is_test_account
           ORDER BY turn.status = 'waiting', turn.called_at ASC NULLS LAST,
                    turn.position ASC NULLS LAST, turn.entry_id ASC
         ))::int AS position,
         CASE WHEN turn.status = 'waiting' THEN (ROW_NUMBER() OVER (
           PARTITION BY turn.queue_group_id, turn.is_test_account, turn.status
           ORDER BY turn.position ASC NULLS LAST, turn.entry_id ASC
         ))::int END AS call_rank
    FROM (
      SELECT DISTINCT ON (own.queue_group_id, qe.repo_id)
             own.queue_group_id, qe.repo_id, qe.id AS entry_id, qe.status, qe.position,
             CASE WHEN qe.status = 'called' THEN qe.called_at END AS called_at,
             team.is_test_account
        FROM queue_group_challenges own
        JOIN challenges challenge ON challenge.id = own.challenge_id
        JOIN queue_entries qe ON qe.challenge_id = own.challenge_id
        JOIN repos team ON team.id = qe.repo_id
                       AND team.is_test_account = challenge.is_test_account
       WHERE own.queue_group_id = ANY (${groupIds})
         AND qe.status IN ('waiting', 'called')
         AND (qe.status = 'called' OR NOT EXISTS (
           SELECT 1
             FROM queue_entries used
             JOIN queue_group_challenges used_group ON used_group.challenge_id = used.challenge_id
            WHERE used_group.queue_group_id = own.queue_group_id
              AND used.repo_id = qe.repo_id
              AND used.status IN ('in_room', 'presenting', 'completed')
         ))
       ORDER BY own.queue_group_id, qe.repo_id, qe.status = 'waiting',
                qe.position ASC NULLS LAST, qe.id ASC
    ) turn`;
