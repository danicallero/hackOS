-- 0712_event_tagline_i18n.sql — per-language event tagline (H49).
--
-- DELTA(H49): plan/schema-boceto.dbml has no translated tagline. It is now
-- edited per language (es/gl/en) in `tagline_i18n`; `tagline` stays as the
-- fallback text, mirrored from the first non-empty translation (en, es, gl) on
-- save, as company descriptions do.
ALTER TABLE event_config ADD COLUMN tagline_i18n jsonb;

COMMENT ON COLUMN event_config.tagline_i18n IS
  'H49: {"en","es","gl"} tagline; tagline mirrors the first non-empty one.';
