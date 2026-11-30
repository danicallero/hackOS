-- DELTA(H14): allocating a fresh wave must not depend on which wave is active.
ALTER TABLE applications ADD COLUMN last_decision_wave integer NOT NULL DEFAULT 1;

UPDATE applications SET last_decision_wave = active_decision_wave;

ALTER TABLE applications ADD CHECK (last_decision_wave >= active_decision_wave);

-- Keep the counter in sync when an older application build advances the wave.
CREATE FUNCTION keep_application_decision_wave_counter() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  NEW.last_decision_wave := GREATEST(OLD.last_decision_wave, NEW.active_decision_wave);
  RETURN NEW;
END;
$$;

CREATE TRIGGER application_decision_wave_counter
BEFORE UPDATE OF active_decision_wave ON applications
FOR EACH ROW EXECUTE FUNCTION keep_application_decision_wave_counter();
