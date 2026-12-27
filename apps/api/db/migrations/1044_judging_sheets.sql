-- DELTA(H36) vs plan/schema-boceto.dbml: every judge fills in a sheet of their own, or the room's
-- scorer one for everybody. `attempt_review` stays as the team's result over its sheets, still 1:1
-- with the queue entry (plan/07 invariant 3), and is what lists and exports read.
-- The previous release writes `attempt_review` directly: an evaluation without sheets becomes a
-- shared sheet the first time this release touches it (`adoptEvaluations`).

SET LOCAL lock_timeout = '10s';

CREATE TABLE judging_sheets (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  -- Cascades because the previous release deletes queue entries without knowing this table.
  attempt_id integer NOT NULL REFERENCES queue_entries (id) ON DELETE CASCADE,
  judge_id integer REFERENCES users (id),
  shared boolean NOT NULL DEFAULT false,
  scores jsonb NOT NULL DEFAULT '{}'::jsonb,
  notes text,
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT judging_sheets_shared_has_no_judge CHECK (NOT shared OR judge_id IS NULL)
);
CREATE UNIQUE INDEX judging_sheets_shared ON judging_sheets (attempt_id) WHERE shared;
CREATE UNIQUE INDEX judging_sheets_judge ON judging_sheets (attempt_id, judge_id) WHERE NOT shared;
CREATE INDEX judging_sheets_by_judge ON judging_sheets (judge_id);

CREATE TRIGGER judging_sheets_updated_at BEFORE UPDATE ON judging_sheets
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER h54_active_user_judge_id
  BEFORE INSERT OR UPDATE OF judge_id ON judging_sheets
  FOR EACH ROW EXECUTE FUNCTION h54_require_active_user_reference('judge_id');

COMMENT ON TABLE judging_sheets IS 'H36: one evaluation sheet per judge and team, or one shared by the room.';
COMMENT ON COLUMN judging_sheets.shared IS 'H36: filled in by the room''s scorer. Next to a shared sheet, a judge''s own sheet only holds private notes.';
COMMENT ON COLUMN judging_sheets.completed_at IS 'H36: when every required and weighted question was answered.';

ALTER TABLE attempt_review ADD COLUMN total numeric;
COMMENT ON COLUMN attempt_review.total IS 'H44: weighted score out of 100, averaged over the complete sheets.';

ALTER TABLE attempt_review_versions
  ADD COLUMN sheet_id integer REFERENCES judging_sheets (id) ON DELETE SET NULL;
CREATE INDEX attempt_review_versions_sheet ON attempt_review_versions (sheet_id);
COMMENT ON COLUMN attempt_review_versions.sheet_id IS 'H36: NULL for a change made before sheets existed.';

-- DELTA(H44): who fills in the evaluation. A shared queue has its own value, like its form.
ALTER TABLE challenges ADD COLUMN scoring text NOT NULL DEFAULT 'each_judge'
  CONSTRAINT challenges_scoring_check CHECK (scoring IN ('none', 'each_judge', 'room_scorer'));
ALTER TABLE queue_groups ADD COLUMN scoring text
  CONSTRAINT queue_groups_scoring_check CHECK (scoring IN ('none', 'each_judge', 'room_scorer'));
COMMENT ON COLUMN queue_groups.scoring IS 'H46: only for a shared queue; NULL uses the challenge''s.';

ALTER TABLE rooms ADD COLUMN scorer_id integer REFERENCES users (id);
CREATE INDEX rooms_scorer ON rooms (scorer_id);
CREATE TRIGGER h54_active_user_scorer_id
  BEFORE INSERT OR UPDATE OF scorer_id ON rooms
  FOR EACH ROW EXECUTE FUNCTION h54_require_active_user_reference('scorer_id');
CREATE FUNCTION room_queue_clears_scorer() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.scorer_id := NULL;
  RETURN NEW;
END;
$$;
-- A room that changes queue may be judged by another company.
CREATE TRIGGER rooms_clear_scorer BEFORE UPDATE OF queue_group_id ON rooms
  FOR EACH ROW WHEN (OLD.queue_group_id IS DISTINCT FROM NEW.queue_group_id)
  EXECUTE FUNCTION room_queue_clears_scorer();
COMMENT ON COLUMN rooms.scorer_id IS 'H36: who fills in the shared sheet of the room''s teams.';

COMMENT ON TABLE judging_field_leases IS 'Unused: kept for the previous release. Sheets have one writer.';
