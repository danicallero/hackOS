-- H1, H7: names saved before the API trimmed them keep the space a phone keyboard left at an end,
-- and show a gap between the name and the surname.
-- DELTA(H7): no schema change; data only.
UPDATE users
SET name = regexp_replace(name, '^\s+|\s+$', '', 'g'),
    surname = regexp_replace(surname, '^\s+|\s+$', '', 'g')
WHERE (name ~ '^\s|\s$' OR surname ~ '^\s|\s$')
  AND (name IS NULL OR name ~ '\S')
  AND (surname IS NULL OR surname ~ '\S');
