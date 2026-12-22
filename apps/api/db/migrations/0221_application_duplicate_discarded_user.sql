-- DELTA(H13,H54): the account a duplicate merge or removal discards. Its
-- response is deleted with the answer, so this is what lets the account
-- removal be started again when it could not start.
ALTER TABLE application_duplicate_cases
  ADD COLUMN discarded_user_id integer REFERENCES users(id) ON DELETE SET NULL;
