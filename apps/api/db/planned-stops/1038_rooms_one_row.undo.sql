-- The way back from migration 1038: the previous tables again, filled from `rooms` as it is now,
-- so what was written after the migration stays. Stop every API and worker first; then
--   psql -X -v ON_ERROR_STOP=1 --single-transaction -f 1038_rooms_one_row.undo.sql
-- and start the previous release. incus-deploy.sh does all of it (deploy/README.md, "Parada
-- planificada"). Lost, because nothing read them: the old `rooms.status`,
-- `room_queue_state.started_at` and its waiting limit. The dump taken before the migration has them.

SET LOCAL lock_timeout = '10s';
DO $$
DECLARE
  others integer;
BEGIN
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
LOCK TABLE public.users, public.enterprises IN SHARE ROW EXCLUSIVE MODE;
LOCK TABLE public.queue_groups, public.rooms IN ACCESS EXCLUSIVE MODE;

DROP TRIGGER h54_active_user_enterprise_assigned_by ON public.rooms;
DROP TRIGGER h54_active_user_queue_assigned_by ON public.rooms;
DROP TRIGGER rooms_change_queue ON public.rooms;
DROP FUNCTION public.room_change_queue();

CREATE TABLE public.room_enterprises (
    room_id integer NOT NULL,
    enterprise_id integer NOT NULL,
    assigned_at timestamp with time zone DEFAULT now() NOT NULL,
    assigned_by integer
);
CREATE TABLE public.room_queue_groups (
    room_id integer NOT NULL,
    assigned_at timestamp with time zone DEFAULT now() NOT NULL,
    assigned_by integer,
    queue_group_id integer NOT NULL,
    max_in_waiting_area integer,
    CONSTRAINT room_queue_groups_max_in_waiting_area_check CHECK ((max_in_waiting_area >= 0))
);
CREATE TABLE public.room_queue_state (
    room_id integer NOT NULL,
    is_paused boolean DEFAULT true NOT NULL,
    max_in_waiting_area integer DEFAULT 2 NOT NULL,
    started_at timestamp with time zone,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);

INSERT INTO public.room_queue_state (room_id, is_paused, updated_at)
SELECT id, is_paused, updated_at FROM public.rooms;
INSERT INTO public.room_enterprises (room_id, enterprise_id, assigned_at, assigned_by)
SELECT id, enterprise_id, COALESCE(enterprise_assigned_at, updated_at), enterprise_assigned_by
  FROM public.rooms WHERE enterprise_id IS NOT NULL;
INSERT INTO public.room_queue_groups
  (room_id, queue_group_id, assigned_at, assigned_by, max_in_waiting_area)
SELECT id, queue_group_id, COALESCE(queue_assigned_at, updated_at), queue_assigned_by, max_in_waiting_area
  FROM public.rooms WHERE queue_group_id IS NOT NULL;

ALTER TABLE public.rooms ADD COLUMN status text DEFAULT 'paused'::text NOT NULL;
ALTER TABLE public.rooms DISABLE TRIGGER USER;
UPDATE public.rooms SET status = 'active' WHERE NOT is_paused;
ALTER TABLE public.rooms ENABLE TRIGGER USER;
COMMENT ON COLUMN public.rooms.status IS 'H35: unused. room_queue_state.is_paused says whether a room is paused; the API derives the status from it.';

COMMENT ON COLUMN public.room_queue_groups.max_in_waiting_area IS 'This room''s own capacity while it serves this queue (H46); NULL uses the queue''s.';
COMMENT ON COLUMN public.room_queue_state.max_in_waiting_area IS 'Unused: the capacity is in queue_groups and room_queue_groups.';
ALTER TABLE ONLY public.room_enterprises
    ADD CONSTRAINT room_enterprises_pkey PRIMARY KEY (room_id);
ALTER TABLE ONLY public.room_queue_groups
    ADD CONSTRAINT room_queue_groups_pkey PRIMARY KEY (room_id, queue_group_id);
ALTER TABLE ONLY public.room_queue_groups
    ADD CONSTRAINT room_queue_groups_room_id_unique UNIQUE (room_id);
ALTER TABLE ONLY public.room_queue_state
    ADD CONSTRAINT room_queue_state_pkey PRIMARY KEY (room_id);
CREATE INDEX room_enterprises_enterprise ON public.room_enterprises USING btree (enterprise_id);
CREATE INDEX room_queue_groups_group ON public.room_queue_groups USING btree (queue_group_id);
ALTER TABLE ONLY public.room_queue_groups
    ADD CONSTRAINT room_challenges_assigned_by_fkey FOREIGN KEY (assigned_by) REFERENCES public.users(id);
ALTER TABLE ONLY public.room_queue_groups
    ADD CONSTRAINT room_challenges_room_id_fkey FOREIGN KEY (room_id) REFERENCES public.rooms(id);
ALTER TABLE ONLY public.room_enterprises
    ADD CONSTRAINT room_enterprises_assigned_by_fkey FOREIGN KEY (assigned_by) REFERENCES public.users(id);
ALTER TABLE ONLY public.room_enterprises
    ADD CONSTRAINT room_enterprises_enterprise_id_fkey FOREIGN KEY (enterprise_id) REFERENCES public.enterprises(id);
ALTER TABLE ONLY public.room_enterprises
    ADD CONSTRAINT room_enterprises_room_id_fkey FOREIGN KEY (room_id) REFERENCES public.rooms(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.room_queue_groups
    ADD CONSTRAINT room_queue_groups_queue_group_id_fk FOREIGN KEY (queue_group_id) REFERENCES public.queue_groups(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.room_queue_state
    ADD CONSTRAINT room_queue_state_room_id_fkey FOREIGN KEY (room_id) REFERENCES public.rooms(id) ON DELETE CASCADE;

CREATE FUNCTION public.clear_room_waiting_capacity() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  NEW.max_in_waiting_area := NULL;
  RETURN NEW;
END;
$$;

CREATE FUNCTION public.copy_only_room_waiting_capacity_to_queue() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  UPDATE queue_groups qg
     SET max_in_waiting_area = NEW.max_in_waiting_area
    FROM room_queue_groups own
   WHERE own.room_id = NEW.room_id
     AND own.queue_group_id = qg.id
     AND NOT EXISTS (SELECT 1 FROM room_queue_groups other
                      WHERE other.queue_group_id = qg.id AND other.room_id <> NEW.room_id)
     AND (SELECT count(*) FROM queue_group_challenges member
           WHERE member.queue_group_id = qg.id) = 1;
  RETURN NULL;
END;
$$;

CREATE FUNCTION public.room_queue_group_enterprise_guard() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  pooled_enterprise integer;
  group_enterprise integer;
BEGIN
  SELECT enterprise_id INTO pooled_enterprise
    FROM room_enterprises WHERE room_id = NEW.room_id;

  SELECT enterprise_id INTO group_enterprise
    FROM queue_groups WHERE id = NEW.queue_group_id;

  IF pooled_enterprise IS DISTINCT FROM group_enterprise THEN
    RAISE EXCEPTION
      'room % cannot serve queue_group %: it is pooled into a different enterprise',
      NEW.room_id, NEW.queue_group_id
      USING ERRCODE = 'check_violation';
  END IF;

  RETURN NULL;
END;
$$;

CREATE TRIGGER h54_active_user_assigned_by BEFORE INSERT OR UPDATE ON public.room_enterprises FOR EACH ROW EXECUTE FUNCTION public.h54_require_active_user_reference('assigned_by');
CREATE TRIGGER h54_active_user_assigned_by BEFORE INSERT OR UPDATE ON public.room_queue_groups FOR EACH ROW EXECUTE FUNCTION public.h54_require_active_user_reference('assigned_by');
CREATE TRIGGER room_queue_groups_clear_waiting_capacity BEFORE UPDATE OF queue_group_id ON public.room_queue_groups FOR EACH ROW WHEN ((old.queue_group_id IS DISTINCT FROM new.queue_group_id)) EXECUTE FUNCTION public.clear_room_waiting_capacity();
CREATE CONSTRAINT TRIGGER room_queue_groups_enterprise_guard AFTER INSERT OR UPDATE ON public.room_queue_groups DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION public.room_queue_group_enterprise_guard();
CREATE TRIGGER room_queue_state_copy_waiting_capacity AFTER UPDATE OF max_in_waiting_area ON public.room_queue_state FOR EACH ROW EXECUTE FUNCTION public.copy_only_room_waiting_capacity_to_queue();
CREATE TRIGGER room_queue_state_updated_at BEFORE UPDATE ON public.room_queue_state FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE OR REPLACE FUNCTION public.queue_group_pace(group_id integer) RETURNS TABLE(target_minutes numeric, preparation_minutes numeric, sample_count bigint, observed_presentation_minutes numeric, observed_preparation_minutes numeric, estimated_cycle_minutes numeric, active_rooms integer, minutes_per_slot numeric)
    LANGUAGE sql STABLE
    AS $$
SELECT t.target_minutes,t.preparation_minutes,t.sample_count,
 t.observed_presentation_minutes,t.observed_preparation_minutes,
 t.estimated_cycle_minutes,r.n,t.estimated_cycle_minutes/GREATEST(1,r.n)
FROM queue_group_timing(group_id) t
CROSS JOIN (
 SELECT count(*)::integer AS n FROM room_queue_groups rqg
 JOIN room_queue_state rqs ON rqs.room_id=rqg.room_id AND NOT rqs.is_paused
 WHERE rqg.queue_group_id=group_id
) r;
$$;

DO $$
BEGIN
  IF (SELECT count(*) FROM public.rooms) <> (SELECT count(*) FROM public.room_queue_state)
     OR EXISTS (
       SELECT 1 FROM public.rooms r
         JOIN public.room_queue_state rqs ON rqs.room_id = r.id
         LEFT JOIN public.room_enterprises re ON re.room_id = r.id
         LEFT JOIN public.room_queue_groups rqg ON rqg.room_id = r.id
        WHERE (r.is_paused, r.enterprise_id, r.enterprise_assigned_by, r.queue_group_id,
               r.queue_assigned_by, r.max_in_waiting_area)
              IS DISTINCT FROM
              (rqs.is_paused, re.enterprise_id, re.assigned_by, rqg.queue_group_id,
               rqg.assigned_by, rqg.max_in_waiting_area)) THEN
    RAISE EXCEPTION 'The rooms were not copied back correctly' USING HINT = 'Nothing was changed.';
  END IF;
END $$;

ALTER TABLE public.rooms
  DROP COLUMN is_paused, DROP COLUMN enterprise_id, DROP COLUMN enterprise_assigned_at,
  DROP COLUMN enterprise_assigned_by, DROP COLUMN queue_group_id, DROP COLUMN queue_assigned_at,
  DROP COLUMN queue_assigned_by, DROP COLUMN max_in_waiting_area;
ALTER TABLE public.queue_groups DROP CONSTRAINT queue_groups_id_enterprise_unique;

-- 1042 drops queue_group_pace(), which this file and 1038 create: it has to run again after 1038.
DELETE FROM public._migrations
 WHERE name IN ('1038_rooms_one_row.sql', '1042_drop_queue_group_pace.sql');
