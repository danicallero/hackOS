-- DELTA(H20, H53): from when a team can choose when it would like to present. NULL, the default,
-- is what the previous release does: from the moment the project exists.
-- Give up instead of queueing calls behind a long transaction; the deploy can be repeated.
SET LOCAL lock_timeout = '10s';

ALTER TABLE queue_settings ADD COLUMN wish_opens_at timestamptz;

COMMENT ON COLUMN queue_settings.wish_opens_at IS
  'From when teams can choose when to present (H20); NULL means from the creation of the project.';
