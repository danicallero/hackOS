-- DELTA(H14): each form has an active wave for new internal decisions.
ALTER TABLE applications
  ADD COLUMN active_decision_wave integer NOT NULL DEFAULT 1 CHECK (active_decision_wave > 0);

ALTER TABLE application_responses
  ADD COLUMN decision_wave integer CHECK (decision_wave > 0);

UPDATE application_responses
SET decision_wave = 1
WHERE status IN ('accepted_internal', 'rejected_internal', 'waitlist_internal');

CREATE FUNCTION assign_application_decision_wave() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.status IN ('accepted_internal', 'rejected_internal', 'waitlist_internal') THEN
    IF TG_OP = 'INSERT' OR OLD.status NOT IN ('accepted_internal', 'rejected_internal', 'waitlist_internal') THEN
      SELECT active_decision_wave INTO NEW.decision_wave
      FROM applications
      WHERE id = NEW.application_id
      FOR SHARE;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER application_response_decision_wave
BEFORE INSERT OR UPDATE OF status ON application_responses
FOR EACH ROW EXECUTE FUNCTION assign_application_decision_wave();
