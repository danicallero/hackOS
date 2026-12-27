-- DELTA(H36): every judge has private notes, so they no longer share a column with the evaluation's.
SET LOCAL lock_timeout = '10s';

ALTER TABLE judging_sheets ADD COLUMN private_notes text;

UPDATE judging_sheets own
   SET private_notes = own.notes, notes = NULL
 WHERE NOT own.shared
   AND own.notes IS NOT NULL
   AND EXISTS (SELECT 1 FROM judging_sheets s WHERE s.attempt_id = own.attempt_id AND s.shared);

COMMENT ON COLUMN judging_sheets.private_notes IS 'H36: only the sheet''s judge reads them; never part of the result, its history or an export.';
