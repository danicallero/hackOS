-- H29, H35, H46: a room, its company, its queue, its waiting limit and its pause are one row.
-- DELTA vs plan/schema-boceto.dbml: `room_queue_state`, `room_enterprises` and `room_queue_groups`
-- held at most one row per room, so a room took four tables and a trigger kept two of them apart.
-- They go here, with `rooms.status`, which nothing read. The previous release cannot run on this
-- schema: the deploy stops it first, and db/planned-stops has the check and the way back
-- (deploy/README.md, "Parada planificada").

SET LOCAL lock_timeout = '10s';

-- A new installation, or one without rooms, has nobody to stop.
DO $$
DECLARE
  others integer;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.rooms) THEN RETURN; END IF;
  IF current_setting('hackos.node_env', true) = 'production'
     AND current_setting('hackos.services_stopped', true) IS DISTINCT FROM 'on' THEN
    RAISE EXCEPTION 'Migration 1038 needs a planned stop: the previous release cannot run after it'
      USING HINT = 'Deploy with the incus-deploy.sh of this release, which stops the API and the worker first. Nothing was changed.';
  END IF;
  -- A connection waiting for the migration lock is another migration runner, not a release.
  SELECT count(*) INTO others FROM pg_stat_activity
   WHERE datname = current_database() AND backend_type = 'client backend'
     AND pid <> pg_backend_pid() AND application_name <> 'psql'
     AND query NOT LIKE 'SELECT pg_advisory_lock(%';
  IF others > 0 THEN
    RAISE EXCEPTION '% other connections use this database', others
      USING HINT = 'Stop every API and worker first. Nothing was changed.';
  END IF;
END $$;

LOCK TABLE public.users, public.enterprises, public.queue_entries IN SHARE ROW EXCLUSIVE MODE;
LOCK TABLE public.queue_groups, public.room_queue_groups, public.room_queue_state, public.rooms,
           public.room_enterprises IN ACCESS EXCLUSIVE MODE;

DO $$
DECLARE
  item record;
  refused text;
BEGIN
  FOR item IN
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
     ORDER BY finding
  LOOP
    IF item.blocks THEN
      refused := concat_ws('; ', refused, item.finding || ': ' || item.places);
    ELSE
      RAISE NOTICE '%: %', item.finding, item.places;
    END IF;
  END LOOP;
  IF refused IS NOT NULL THEN
    RAISE EXCEPTION 'Migration 1038 refuses this database: %', refused
      USING HINT = 'Finish or correct what it lists and run it again. Nothing was changed.';
  END IF;
END $$;

ALTER TABLE public.rooms
  ADD COLUMN is_paused boolean NOT NULL DEFAULT true,
  ADD COLUMN enterprise_id integer,
  ADD COLUMN enterprise_assigned_at timestamptz,
  ADD COLUMN enterprise_assigned_by integer,
  ADD COLUMN queue_group_id integer,
  ADD COLUMN queue_assigned_at timestamptz,
  ADD COLUMN queue_assigned_by integer,
  ADD COLUMN max_in_waiting_area integer;

-- Rooms of closed editions too, and without changing `updated_at`.
ALTER TABLE public.rooms DISABLE TRIGGER USER;
UPDATE public.rooms r
   SET is_paused = COALESCE(rqs.is_paused, true),
       enterprise_id = re.enterprise_id,
       enterprise_assigned_at = re.assigned_at,
       enterprise_assigned_by = re.assigned_by,
       queue_group_id = rqg.queue_group_id,
       queue_assigned_at = rqg.assigned_at,
       queue_assigned_by = rqg.assigned_by,
       max_in_waiting_area = rqg.max_in_waiting_area
  FROM public.rooms own
  LEFT JOIN public.room_queue_state rqs ON rqs.room_id = own.id
  LEFT JOIN public.room_enterprises re ON re.room_id = own.id
  LEFT JOIN public.room_queue_groups rqg ON rqg.room_id = own.id
 WHERE own.id = r.id;
ALTER TABLE public.rooms ENABLE TRIGGER USER;

-- H46: the pair replaces the trigger that refused a queue of another company.
ALTER TABLE public.queue_groups
  ADD CONSTRAINT queue_groups_id_enterprise_unique UNIQUE (id, enterprise_id);
ALTER TABLE public.rooms
  ADD CONSTRAINT rooms_enterprise_fkey
    FOREIGN KEY (enterprise_id) REFERENCES public.enterprises (id),
  ADD CONSTRAINT rooms_queue_group_fkey
    FOREIGN KEY (queue_group_id, enterprise_id) REFERENCES public.queue_groups (id, enterprise_id)
    ON DELETE SET NULL (queue_group_id),
  ADD CONSTRAINT rooms_enterprise_assigned_by_fkey
    FOREIGN KEY (enterprise_assigned_by) REFERENCES public.users (id),
  ADD CONSTRAINT rooms_queue_assigned_by_fkey
    FOREIGN KEY (queue_assigned_by) REFERENCES public.users (id),
  -- The pair is not checked while one of its two columns is empty.
  ADD CONSTRAINT rooms_queue_needs_enterprise
    CHECK (queue_group_id IS NULL OR enterprise_id IS NOT NULL),
  ADD CONSTRAINT rooms_max_in_waiting_area_check CHECK (max_in_waiting_area >= 0);
CREATE INDEX rooms_enterprise ON public.rooms (enterprise_id);
CREATE INDEX rooms_queue_group ON public.rooms (queue_group_id);

COMMENT ON COLUMN public.rooms.is_paused IS 'H35: a paused room takes no calls.';
COMMENT ON COLUMN public.rooms.enterprise_id IS 'H46: the company the room is lent to.';
COMMENT ON COLUMN public.rooms.queue_group_id IS 'H46: the queue the room serves now, always one of its company.';
COMMENT ON COLUMN public.rooms.max_in_waiting_area IS
  'H29, H46: called teams that wait at this door. NULL uses the one of the queue.';

-- Every value of the four tables, before anything is dropped.
DO $$
DECLARE
  bad_rooms text;
BEGIN
  SELECT string_agg(COALESCE(copied.id, original.id)::text, ', ' ORDER BY COALESCE(copied.id, original.id))
    INTO bad_rooms
    FROM (SELECT id, is_paused, enterprise_id, enterprise_assigned_at, enterprise_assigned_by,
                 queue_group_id, queue_assigned_at, queue_assigned_by, max_in_waiting_area
            FROM public.rooms) copied
    FULL JOIN (
      SELECT id, COALESCE(rqs.is_paused, true) AS is_paused, re.enterprise_id,
             re.assigned_at AS enterprise_assigned_at, re.assigned_by AS enterprise_assigned_by,
             rqg.queue_group_id, rqg.assigned_at AS queue_assigned_at,
             rqg.assigned_by AS queue_assigned_by, rqg.max_in_waiting_area
        FROM (SELECT id FROM public.rooms UNION SELECT room_id FROM public.room_queue_state
              UNION SELECT room_id FROM public.room_enterprises
              UNION SELECT room_id FROM public.room_queue_groups) every_room
        LEFT JOIN public.room_queue_state rqs ON rqs.room_id = id
        LEFT JOIN public.room_enterprises re ON re.room_id = id
        LEFT JOIN public.room_queue_groups rqg ON rqg.room_id = id) original
      ON original.id = copied.id
   WHERE copied IS DISTINCT FROM original;
  IF bad_rooms IS NOT NULL THEN
    RAISE EXCEPTION 'These rooms were not copied correctly: %', bad_rooms
      USING HINT = 'Nothing was changed.';
  END IF;
END $$;

DROP TABLE public.room_queue_groups, public.room_enterprises, public.room_queue_state;
DROP FUNCTION public.room_queue_group_enterprise_guard();
DROP FUNCTION public.clear_room_waiting_capacity();
DROP FUNCTION public.copy_only_room_waiting_capacity_to_queue();
ALTER TABLE public.rooms DROP COLUMN status;

-- H54
CREATE TRIGGER h54_active_user_enterprise_assigned_by
  BEFORE INSERT OR UPDATE OF enterprise_assigned_by ON public.rooms
  FOR EACH ROW EXECUTE FUNCTION public.h54_require_active_user_reference('enterprise_assigned_by');
CREATE TRIGGER h54_active_user_queue_assigned_by
  BEFORE INSERT OR UPDATE OF queue_assigned_by ON public.rooms
  FOR EACH ROW EXECUTE FUNCTION public.h54_require_active_user_reference('queue_assigned_by');

-- H46: also when the queue is deleted and its foreign key empties only `queue_group_id`.
CREATE FUNCTION public.room_change_queue() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  NEW.max_in_waiting_area := NULL;
  IF NEW.queue_group_id IS NULL THEN
    NEW.queue_assigned_at := NULL;
    NEW.queue_assigned_by := NULL;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER rooms_change_queue BEFORE UPDATE OF queue_group_id ON public.rooms
  FOR EACH ROW WHEN (OLD.queue_group_id IS DISTINCT FROM NEW.queue_group_id)
  EXECUTE FUNCTION public.room_change_queue();

CREATE OR REPLACE FUNCTION public.queue_group_pace(group_id integer)
RETURNS TABLE(target_minutes numeric, preparation_minutes numeric, sample_count bigint,
  observed_presentation_minutes numeric, observed_preparation_minutes numeric,
  estimated_cycle_minutes numeric, active_rooms integer, minutes_per_slot numeric)
LANGUAGE sql STABLE AS $$
SELECT t.target_minutes,t.preparation_minutes,t.sample_count,
 t.observed_presentation_minutes,t.observed_preparation_minutes,
 t.estimated_cycle_minutes,r.n,t.estimated_cycle_minutes/GREATEST(1,r.n)
FROM queue_group_timing(group_id) t
CROSS JOIN (
 SELECT count(*)::integer AS n FROM rooms
  WHERE rooms.queue_group_id = group_id AND NOT rooms.is_paused
) r;
$$;
