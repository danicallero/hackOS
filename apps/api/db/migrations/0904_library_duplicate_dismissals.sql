-- DELTA(H12,H16,H61): pairs of library values that an organiser said are different, so they are not
-- suggested as duplicates again (#1866). Ids point at the table of each library, so a trigger
-- forgets them with their values instead of a foreign key.
CREATE TABLE library_duplicate_dismissals (
  library text NOT NULL
    CHECK (library IN ('universities', 'degrees', 'help_topics', 'form_library_values')),
  first_id integer NOT NULL,
  second_id integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (library, first_id, second_id),
  CHECK (first_id < second_id)
);
CREATE INDEX library_duplicate_dismissals_second
  ON library_duplicate_dismissals (library, second_id);

CREATE FUNCTION forget_library_duplicate_dismissals() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  DELETE FROM library_duplicate_dismissals
   WHERE library = TG_ARGV[0]
     AND (first_id IN (SELECT id FROM removed) OR second_id IN (SELECT id FROM removed));
  RETURN NULL;
END;
$$;

CREATE TRIGGER forget_duplicate_dismissals AFTER DELETE ON universities
  REFERENCING OLD TABLE AS removed
  FOR EACH STATEMENT EXECUTE FUNCTION forget_library_duplicate_dismissals('universities');
CREATE TRIGGER forget_duplicate_dismissals AFTER DELETE ON university_degrees
  REFERENCING OLD TABLE AS removed
  FOR EACH STATEMENT EXECUTE FUNCTION forget_library_duplicate_dismissals('degrees');
CREATE TRIGGER forget_duplicate_dismissals AFTER DELETE ON help_topics
  REFERENCING OLD TABLE AS removed
  FOR EACH STATEMENT EXECUTE FUNCTION forget_library_duplicate_dismissals('help_topics');
CREATE TRIGGER forget_duplicate_dismissals AFTER DELETE ON form_library_values
  REFERENCING OLD TABLE AS removed
  FOR EACH STATEMENT EXECUTE FUNCTION forget_library_duplicate_dismissals('form_library_values');
