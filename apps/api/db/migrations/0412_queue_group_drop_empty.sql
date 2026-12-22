-- DELTA(H46): a queue group exists only while it holds a challenge. Deleting a
-- challenge cascaded to its membership and stranded the group, which was still
-- listed but refused every read and mutation for having no fixture scope.
CREATE FUNCTION queue_group_drop_empty() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  -- Without the lock, two concurrent removals each see the other's membership
  -- and both keep the group.
  PERFORM 1 FROM queue_groups WHERE id = OLD.queue_group_id FOR UPDATE;

  DELETE FROM queue_groups qg
   WHERE qg.id = OLD.queue_group_id
     AND NOT EXISTS (SELECT 1 FROM queue_group_challenges qgc
                      WHERE qgc.queue_group_id = qg.id);

  RETURN NULL;
END;
$$;

CREATE TRIGGER queue_group_challenges_drop_empty_group
  AFTER DELETE ON queue_group_challenges
  FOR EACH ROW EXECUTE FUNCTION queue_group_drop_empty();

-- >>> cleanup:empty_queue_groups
DELETE FROM queue_groups qg
 WHERE NOT EXISTS (SELECT 1 FROM queue_group_challenges qgc
                    WHERE qgc.queue_group_id = qg.id);
-- <<< cleanup:empty_queue_groups
