-- DELTA(H29, H46): how many called teams wait at a room's door has one default per
-- queue and an optional value per room. Every challenge has exactly one queue, so
-- challenges.max_in_waiting_area and room_queue_state.max_in_waiting_area are not
-- read any more. They stay until no deployed version names them.
-- Give up instead of queueing calls behind a long transaction; the deploy can be repeated.
SET LOCAL lock_timeout = '10s';

ALTER TABLE queue_groups
  DROP CONSTRAINT queue_groups_max_in_waiting_area_check,
  ADD CONSTRAINT queue_groups_max_in_waiting_area_check CHECK (max_in_waiting_area >= 0),
  ALTER COLUMN max_in_waiting_area SET DEFAULT 2;

ALTER TABLE room_queue_groups
  ADD COLUMN max_in_waiting_area integer
    CONSTRAINT room_queue_groups_max_in_waiting_area_check CHECK (max_in_waiting_area >= 0);

-- No version ever read it.
ALTER TABLE challenges DROP COLUMN IF EXISTS auto_call_count;

-- The backfill does not touch who assigned the room or created the queue, and that
-- account may be on its way out, which these triggers reject (H54).
ALTER TABLE queue_groups DISABLE TRIGGER USER;
ALTER TABLE room_queue_groups DISABLE TRIGGER USER;

-- >>> backfill:waiting_room_capacity
-- A queue with its own value already applied it to all its rooms. In the others each
-- room applied its own, so a room that differs from the new default keeps it.
WITH inherited AS (
  SELECT qg.id, COALESCE(max(c.max_in_waiting_area), 2) AS capacity
    FROM queue_groups qg
    LEFT JOIN queue_group_challenges qgc ON qgc.queue_group_id = qg.id
    LEFT JOIN challenges c ON c.id = qgc.challenge_id
   WHERE qg.max_in_waiting_area IS NULL
   GROUP BY qg.id
), rooms_with_their_own AS (
  UPDATE room_queue_groups rqg
     SET max_in_waiting_area = rqs.max_in_waiting_area
    FROM inherited, room_queue_state rqs
   WHERE inherited.id = rqg.queue_group_id
     AND rqs.room_id = rqg.room_id
     AND rqs.max_in_waiting_area <> inherited.capacity
)
UPDATE queue_groups qg
   SET max_in_waiting_area = inherited.capacity
  FROM inherited
 WHERE inherited.id = qg.id;
-- <<< backfill:waiting_room_capacity

ALTER TABLE queue_groups ENABLE TRIGGER USER;
ALTER TABLE room_queue_groups ENABLE TRIGGER USER;

-- A room's own value belongs to the queue it was set for. In the database so that the
-- previous release, which does not know the column, clears it too.
CREATE FUNCTION clear_room_waiting_capacity() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  NEW.max_in_waiting_area := NULL;
  RETURN NEW;
END;
$$;
CREATE TRIGGER room_queue_groups_clear_waiting_capacity
  BEFORE UPDATE OF queue_group_id ON room_queue_groups
  FOR EACH ROW WHEN (OLD.queue_group_id IS DISTINCT FROM NEW.queue_group_id)
  EXECUTE FUNCTION clear_room_waiting_capacity();

-- The previous release saves a challenge's capacity here but applies the queue's when
-- it has one, and now every queue has one. Goes away with the column.
CREATE FUNCTION copy_challenge_waiting_capacity_to_queue() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  UPDATE queue_groups qg
     SET max_in_waiting_area = NEW.max_in_waiting_area
    FROM queue_group_challenges own
   WHERE own.challenge_id = NEW.id
     AND own.queue_group_id = qg.id
     AND NOT EXISTS (SELECT 1 FROM queue_group_challenges other
                      WHERE other.queue_group_id = qg.id AND other.challenge_id <> NEW.id);
  RETURN NULL;
END;
$$;
CREATE TRIGGER challenges_copy_waiting_capacity
  AFTER UPDATE OF max_in_waiting_area ON challenges
  FOR EACH ROW EXECUTE FUNCTION copy_challenge_waiting_capacity_to_queue();

-- The same for the judging desk, which saves the room's. With several rooms the previous
-- release cannot tell them apart any more: they all follow the queue.
CREATE FUNCTION copy_only_room_waiting_capacity_to_queue() RETURNS trigger
  LANGUAGE plpgsql AS $$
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
CREATE TRIGGER room_queue_state_copy_waiting_capacity
  AFTER UPDATE OF max_in_waiting_area ON room_queue_state
  FOR EACH ROW EXECUTE FUNCTION copy_only_room_waiting_capacity_to_queue();

COMMENT ON COLUMN queue_groups.max_in_waiting_area IS
  'Called teams that may wait at the door of each room of this queue (H29, H46). NULL only until the previous release is gone: it counts as 2.';
COMMENT ON COLUMN room_queue_groups.max_in_waiting_area IS
  'This room''s own capacity while it serves this queue (H46); NULL uses the queue''s.';
COMMENT ON COLUMN challenges.max_in_waiting_area IS
  'Unused: the capacity is in queue_groups.max_in_waiting_area.';
COMMENT ON COLUMN room_queue_state.max_in_waiting_area IS
  'Unused: the capacity is in queue_groups and room_queue_groups.';
