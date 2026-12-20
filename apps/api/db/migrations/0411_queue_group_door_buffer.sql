-- DELTA(H46): shared queues may override each room's waiting-area capacity.
ALTER TABLE queue_groups
  ADD COLUMN max_in_waiting_area integer,
  ADD CONSTRAINT queue_groups_max_in_waiting_area_check
    CHECK (max_in_waiting_area IS NULL OR max_in_waiting_area >= 1);

COMMENT ON COLUMN queue_groups.max_in_waiting_area IS
  'Optional per-room called-team buffer for this queue; NULL uses each room''s existing limit.';
