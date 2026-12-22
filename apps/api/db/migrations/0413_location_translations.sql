-- 0413_location_translations.sql — per-language places (H29, H48, H50).
--
-- DELTA(H29, H48): plan/schema-boceto.dbml has one text per place. Activity locations and judging
-- room names and locations are now edited per language (es/gl/en). The plain column stays as the
-- fallback text, mirrored from the first non-empty translation (en, es, gl) on save, as
-- `event_config.tagline` does; null translations mean one text for every language.
ALTER TABLE schedule ADD COLUMN location_i18n jsonb;
ALTER TABLE rooms
  ADD COLUMN name_i18n jsonb,
  ADD COLUMN location_i18n jsonb;

COMMENT ON COLUMN schedule.location_i18n IS
  'H48: {"en","es","gl"} location; location mirrors the first non-empty one.';
COMMENT ON COLUMN rooms.name_i18n IS
  'H29: {"en","es","gl"} name; name mirrors the first non-empty one.';
COMMENT ON COLUMN rooms.location_i18n IS
  'H29: {"en","es","gl"} location; location mirrors the first non-empty one.';
