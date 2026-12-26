/** One line per team: the entry furthest along, so a team in a room never shows as waiting. */
export const FURTHEST_ENTRY_SQL = `CASE qe.status
  WHEN 'presenting' THEN 0 WHEN 'in_room' THEN 1 WHEN 'called' THEN 2 WHEN 'completed' THEN 3
  WHEN 'waiting' THEN 4 WHEN 'disqualified' THEN 5 ELSE 6 END`;

/**
 * H40, H46: the teams of a queue with their status, read by the judging desk and the list of
 * queues so both count the same. A withdrawn or disqualified team still belongs to the queue; one
 * taken out by clearing it does not, because generating again brings it back as new.
 */
export const queueTeamStatusesSql = (queueGroupId: string, fixtureMarker: string) => `
  SELECT DISTINCT ON (qe.repo_id) qe.repo_id, qe.status
    FROM queue_group_challenges member
    JOIN queue_entries qe ON qe.challenge_id = member.challenge_id
    JOIN repos team ON team.id = qe.repo_id AND team.is_test_account = ${fixtureMarker}
   WHERE member.queue_group_id = ${queueGroupId}
     AND (qe.status <> 'cancelled' OR 'queue_clear' IS DISTINCT FROM (
       SELECT h.action FROM queue_history h
        WHERE h.queue_entry_id = qe.id ORDER BY h.id DESC LIMIT 1
     ))
   ORDER BY qe.repo_id, ${FURTHEST_ENTRY_SQL}`;
