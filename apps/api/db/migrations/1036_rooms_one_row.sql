-- H29, H35, H46: a room, its company, its queue, its waiting limit and its pause are one row.
-- DELTA vs plan/schema-boceto.dbml: `room_queue_state`, `room_enterprises` and `room_queue_groups`
-- held at most one row per room, so a room took four tables and a trigger kept two of them apart.
-- The previous release still reads and writes them. Until they are dropped, triggers copy both ways.

-- Give up instead of queueing calls behind a long transaction; the deploy can be repeated.
SET LOCAL lock_timeout = '10s';
-- The order in which a call takes them.
LOCK TABLE public.users, public.enterprises IN SHARE ROW EXCLUSIVE MODE;
LOCK TABLE public.queue_groups, public.room_queue_groups, public.room_queue_state, public.rooms,
           public.room_enterprises IN ACCESS EXCLUSIVE MODE;

DO $$
DECLARE
  bad_rooms text;
BEGIN
  SELECT string_agg(rqg.room_id::text, ', ' ORDER BY rqg.room_id) INTO bad_rooms
    FROM public.room_queue_groups rqg
    JOIN public.queue_groups qg ON qg.id = rqg.queue_group_id
    LEFT JOIN public.room_enterprises re ON re.room_id = rqg.room_id
   WHERE re.enterprise_id IS DISTINCT FROM qg.enterprise_id;
  IF bad_rooms IS NOT NULL THEN
    RAISE EXCEPTION 'These rooms serve a queue of a company that is not theirs: %', bad_rooms
      USING HINT = 'Give each room the company of its queue or take it out of the queue, and run this migration again.';
  END IF;

  SELECT string_agg(r.id::text, ', ' ORDER BY r.id) INTO bad_rooms
    FROM public.rooms r
   WHERE NOT EXISTS (SELECT 1 FROM public.room_queue_state rqs WHERE rqs.room_id = r.id);
  IF bad_rooms IS NOT NULL THEN
    RAISE NOTICE 'These rooms had no pause state and stay paused, as the API showed them: %', bad_rooms;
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
INSERT INTO public.room_queue_state (room_id)
SELECT id FROM public.rooms ON CONFLICT (room_id) DO NOTHING;

-- H46: the pair replaces the trigger that refused a queue of another company.
ALTER TABLE public.queue_groups
  ADD CONSTRAINT queue_groups_id_enterprise_unique UNIQUE (id, enterprise_id);
ALTER TABLE public.rooms
  ADD CONSTRAINT rooms_enterprise_fkey
    FOREIGN KEY (enterprise_id) REFERENCES public.enterprises (id),
  ADD CONSTRAINT rooms_queue_group_fkey
    FOREIGN KEY (queue_group_id, enterprise_id) REFERENCES public.queue_groups (id, enterprise_id)
    ON DELETE SET NULL (queue_group_id) DEFERRABLE,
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

DO $$
DECLARE
  bad_rooms text;
BEGIN
  SELECT string_agg(r.id::text, ', ' ORDER BY r.id) INTO bad_rooms
    FROM public.rooms r
    JOIN public.room_queue_state rqs ON rqs.room_id = r.id
    LEFT JOIN public.room_enterprises re ON re.room_id = r.id
    LEFT JOIN public.room_queue_groups rqg ON rqg.room_id = r.id
   WHERE (r.is_paused, r.enterprise_id, r.enterprise_assigned_at, r.enterprise_assigned_by,
          r.queue_group_id, r.queue_assigned_at, r.queue_assigned_by, r.max_in_waiting_area)
         IS DISTINCT FROM
         (rqs.is_paused, re.enterprise_id, re.assigned_at, re.assigned_by,
          rqg.queue_group_id, rqg.assigned_at, rqg.assigned_by, rqg.max_in_waiting_area);
  IF bad_rooms IS NOT NULL THEN
    RAISE EXCEPTION 'These rooms were not copied correctly: %', bad_rooms;
  END IF;
END $$;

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

-- The previous release locks room_queue_state to call a team or to pause. Taking that row first
-- keeps the calls of both releases one after another, and in one order, so they cannot deadlock.
CREATE FUNCTION public.lock_rooms(room_ids integer[]) RETURNS SETOF public.rooms
  LANGUAGE plpgsql AS $$
BEGIN
  PERFORM 1 FROM public.room_queue_state
    WHERE room_id = ANY(room_ids) ORDER BY room_id FOR UPDATE;
  RETURN QUERY SELECT * FROM public.rooms
    WHERE id = ANY(room_ids) ORDER BY id FOR NO KEY UPDATE;
END $$;
COMMENT ON FUNCTION public.lock_rooms(integer[]) IS 'H29, H35: the lock for calling into rooms or changing them. NO KEY, so rows that reference the room do not wait for it.';

-- Depth 0 is a direct write: what a trigger or a cascade changed is not copied back.
CREATE FUNCTION public.room_to_previous_tables() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.is_paused IS DISTINCT FROM OLD.is_paused THEN
    INSERT INTO public.room_queue_state (room_id, is_paused) VALUES (NEW.id, NEW.is_paused)
    ON CONFLICT (room_id) DO UPDATE SET is_paused = EXCLUDED.is_paused;
  END IF;
  IF NEW.queue_group_id IS NULL AND OLD.queue_group_id IS NOT NULL THEN
    DELETE FROM public.room_queue_groups WHERE room_id = NEW.id;
  END IF;
  IF NEW.enterprise_id IS NULL AND OLD.enterprise_id IS NOT NULL THEN
    DELETE FROM public.room_enterprises WHERE room_id = NEW.id;
  ELSIF (NEW.enterprise_id, NEW.enterprise_assigned_at, NEW.enterprise_assigned_by)
        IS DISTINCT FROM
        (OLD.enterprise_id, OLD.enterprise_assigned_at, OLD.enterprise_assigned_by) THEN
    INSERT INTO public.room_enterprises (room_id, enterprise_id, assigned_at, assigned_by)
    VALUES (NEW.id, NEW.enterprise_id, COALESCE(NEW.enterprise_assigned_at, now()),
            NEW.enterprise_assigned_by)
    ON CONFLICT (room_id) DO UPDATE
      SET enterprise_id = EXCLUDED.enterprise_id, assigned_at = EXCLUDED.assigned_at,
          assigned_by = EXCLUDED.assigned_by;
  END IF;
  IF NEW.queue_group_id IS NOT NULL
     AND (NEW.queue_group_id, NEW.queue_assigned_at, NEW.queue_assigned_by, NEW.max_in_waiting_area)
         IS DISTINCT FROM
         (OLD.queue_group_id, OLD.queue_assigned_at, OLD.queue_assigned_by, OLD.max_in_waiting_area)
  THEN
    INSERT INTO public.room_queue_groups
      (room_id, queue_group_id, assigned_at, assigned_by, max_in_waiting_area)
    VALUES (NEW.id, NEW.queue_group_id, COALESCE(NEW.queue_assigned_at, now()),
            NEW.queue_assigned_by, NEW.max_in_waiting_area)
    ON CONFLICT (room_id) DO UPDATE
      SET queue_group_id = EXCLUDED.queue_group_id, assigned_at = EXCLUDED.assigned_at,
          assigned_by = EXCLUDED.assigned_by, max_in_waiting_area = EXCLUDED.max_in_waiting_area;
  END IF;
  RETURN NULL;
END $$;

-- The previous release creates the room first and its state after, without expecting a row.
CREATE FUNCTION public.room_queue_state_replace() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  DELETE FROM public.room_queue_state WHERE room_id = NEW.room_id;
  RETURN NEW;
END $$;

CREATE FUNCTION public.room_queue_state_to_room() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  UPDATE public.rooms SET is_paused = NEW.is_paused
   WHERE id = NEW.room_id AND is_paused <> NEW.is_paused;
  RETURN NULL;
END $$;

CREATE FUNCTION public.room_enterprise_to_room() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  -- The previous release changes the company before the queue, in one transaction.
  SET CONSTRAINTS public.rooms_queue_group_fkey DEFERRED;
  IF TG_OP = 'DELETE' THEN
    UPDATE public.rooms
       SET enterprise_id = NULL, enterprise_assigned_at = NULL, enterprise_assigned_by = NULL
     WHERE id = OLD.room_id;
  ELSE
    UPDATE public.rooms
       SET enterprise_id = NEW.enterprise_id, enterprise_assigned_at = NEW.assigned_at,
           enterprise_assigned_by = NEW.assigned_by
     WHERE id = NEW.room_id;
  END IF;
  RETURN NULL;
END $$;

CREATE FUNCTION public.room_queue_group_to_room() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    UPDATE public.rooms SET queue_group_id = NULL WHERE id = OLD.room_id;
  ELSE
    UPDATE public.rooms
       SET queue_group_id = NEW.queue_group_id, queue_assigned_at = NEW.assigned_at,
           queue_assigned_by = NEW.assigned_by, max_in_waiting_area = NEW.max_in_waiting_area
     WHERE id = NEW.room_id;
  END IF;
  RETURN NULL;
END $$;

CREATE TRIGGER rooms_to_previous_tables
  AFTER INSERT OR UPDATE OF is_paused, enterprise_id, enterprise_assigned_at,
    enterprise_assigned_by, queue_group_id, queue_assigned_at, queue_assigned_by,
    max_in_waiting_area ON public.rooms
  FOR EACH ROW WHEN (pg_trigger_depth() = 0) EXECUTE FUNCTION public.room_to_previous_tables();
CREATE TRIGGER room_queue_state_replace BEFORE INSERT ON public.room_queue_state
  FOR EACH ROW WHEN (pg_trigger_depth() = 0) EXECUTE FUNCTION public.room_queue_state_replace();
CREATE TRIGGER room_queue_state_to_room AFTER INSERT OR UPDATE OF is_paused ON public.room_queue_state
  FOR EACH ROW WHEN (pg_trigger_depth() = 0) EXECUTE FUNCTION public.room_queue_state_to_room();
CREATE TRIGGER room_enterprises_to_room AFTER INSERT OR UPDATE OR DELETE ON public.room_enterprises
  FOR EACH ROW WHEN (pg_trigger_depth() = 0) EXECUTE FUNCTION public.room_enterprise_to_room();
CREATE TRIGGER room_queue_groups_to_room AFTER INSERT OR UPDATE OR DELETE ON public.room_queue_groups
  FOR EACH ROW WHEN (pg_trigger_depth() = 0) EXECUTE FUNCTION public.room_queue_group_to_room();

COMMENT ON TABLE public.room_queue_state IS 'Unused: a copy of rooms.is_paused for the previous release.';
COMMENT ON TABLE public.room_enterprises IS 'Unused: a copy of rooms.enterprise_id for the previous release.';
COMMENT ON TABLE public.room_queue_groups IS 'Unused: a copy of rooms.queue_group_id for the previous release.';
COMMENT ON COLUMN public.rooms.status IS 'H35: unused. is_paused says whether a room is paused; the API derives the status from it.';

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
