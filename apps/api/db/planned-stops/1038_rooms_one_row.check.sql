-- Would migration 1038 accept this database? It changes nothing. A line that starts with STOP
-- makes the migration refuse; a line that starts with NOTE is only something to know.
--   psql -X -At -f 1038_rooms_one_row.check.sql
BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY;
SET LOCAL search_path = public;
WITH findings AS (
  -- begin findings
  SELECT blocks, finding, string_agg(place, ', ' ORDER BY n) AS places
    FROM (
      SELECT true AS blocks, 'team called, in a room or presenting' AS finding,
             format('entry %s in room %s', id, COALESCE(assigned_room_id::text, 'none')) AS place, id AS n
        FROM public.queue_entries
       WHERE status IN ('called', 'in_room', 'presenting') AND event_key = public.current_edition()
      UNION ALL
      SELECT true, 'room with a queue of another company, or without a company',
             format('room %s with queue %s', rqg.room_id, rqg.queue_group_id), rqg.room_id
        FROM public.room_queue_groups rqg
        JOIN public.queue_groups qg ON qg.id = rqg.queue_group_id
        LEFT JOIN public.room_enterprises re ON re.room_id = rqg.room_id
       WHERE re.enterprise_id IS DISTINCT FROM qg.enterprise_id
      UNION ALL
      SELECT true, 'room with two companies, two queues or two pause states', format('room %s', room_id), room_id
        FROM (SELECT room_id FROM public.room_enterprises GROUP BY room_id HAVING count(*) > 1
              UNION SELECT room_id FROM public.room_queue_groups GROUP BY room_id HAVING count(*) > 1
              UNION SELECT room_id FROM public.room_queue_state GROUP BY room_id HAVING count(*) > 1) twice
      UNION ALL
      SELECT true, 'link to a room, company, queue or person that does not exist',
             format('%s of room %s', link, room_id), room_id
        FROM (SELECT 'pause state' AS link, room_id, NULL::integer AS enterprise_id,
                     NULL::integer AS queue_group_id, NULL::integer AS assigned_by
                FROM public.room_queue_state
              UNION ALL SELECT 'company', room_id, enterprise_id, NULL, assigned_by
                FROM public.room_enterprises
              UNION ALL SELECT 'queue', room_id, NULL, queue_group_id, assigned_by
                FROM public.room_queue_groups) links
       WHERE NOT EXISTS (SELECT 1 FROM public.rooms r WHERE r.id = links.room_id)
          OR (enterprise_id IS NOT NULL
              AND NOT EXISTS (SELECT 1 FROM public.enterprises e WHERE e.id = links.enterprise_id))
          OR (queue_group_id IS NOT NULL
              AND NOT EXISTS (SELECT 1 FROM public.queue_groups qg WHERE qg.id = links.queue_group_id))
          OR (assigned_by IS NOT NULL
              AND NOT EXISTS (SELECT 1 FROM public.users u WHERE u.id = links.assigned_by))
      UNION ALL
      SELECT false, 'room whose unused status contradicts its pause; the pause stays, as the API shows it',
             format('room %s is %s, status says %s', r.id,
                    CASE WHEN rqs.is_paused THEN 'paused' ELSE 'active' END, r.status), r.id
        FROM public.rooms r
        JOIN public.room_queue_state rqs ON rqs.room_id = r.id
       WHERE r.status <> CASE WHEN rqs.is_paused THEN 'paused' ELSE 'active' END
      UNION ALL
      SELECT false, 'room without a pause state; it stays paused, as the API shows it',
             format('room %s', r.id), r.id
        FROM public.rooms r
       WHERE NOT EXISTS (SELECT 1 FROM public.room_queue_state rqs WHERE rqs.room_id = r.id)
    ) found
   GROUP BY blocks, finding
  -- end findings
)
SELECT line
  FROM (
    SELECT 1 AS part, CASE WHEN blocks THEN 'STOP: ' ELSE 'NOTE: ' END || finding || ': ' || places AS line
      FROM findings
    UNION ALL
    SELECT 2, CASE WHEN EXISTS (SELECT 1 FROM findings WHERE blocks)
                   THEN 'RESULT: the migration would refuse; nothing was changed'
                   ELSE 'RESULT: the migration would accept this database, with '
                        || (SELECT count(*) FROM public.rooms) || ' rooms' END
  ) report
 ORDER BY part, line DESC;
ROLLBACK;
