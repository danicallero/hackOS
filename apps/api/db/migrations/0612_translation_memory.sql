-- 0612_translation_memory.sql: which text each translation came from (H50).
--
-- DELTA(H50): plan/schema-boceto.dbml keeps only the localized texts. Pairs are
-- keyed by content, not by record, so every form and list shares them: they
-- spare paying twice for the same text and reveal a translation whose original
-- changed afterwards. Global: the same words mean the same in every edition.
CREATE TABLE translation_memory (
  source_language text NOT NULL CHECK (source_language IN ('es', 'gl', 'en')),
  target_language text NOT NULL CHECK (target_language IN ('es', 'gl', 'en')),
  source_hash bytea NOT NULL,
  target_hash bytea NOT NULL,
  target_text text NOT NULL,
  origin text NOT NULL CHECK (origin IN ('machine', 'staff', 'sponsor')),
  -- False for a fragment of a longer text, which says nothing about a record.
  is_whole boolean NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (source_language, target_language, source_hash, target_hash),
  CHECK (source_language <> target_language)
);
CREATE INDEX translation_memory_target_idx
  ON translation_memory (target_language, target_hash) WHERE is_whole;
CREATE TRIGGER translation_memory_set_updated_at BEFORE UPDATE ON translation_memory
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
