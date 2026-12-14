-- Sponsor slots and activities (H68, H69).
--
-- DELTA(H68): plan/schema-boceto.dbml has no notion of a slot a company claims.
-- A slot is an ordinary schedule item (the organisation's time and place);
-- `claimed_enterprise_id` is the single winner of the claim. `slot_template`
-- is set while claimed: whether the company was already listed on the item,
-- and what the item said before an activity was placed into it.
ALTER TABLE schedule
  ADD COLUMN sponsor_slot boolean NOT NULL DEFAULT false,
  ADD COLUMN claimed_enterprise_id integer REFERENCES enterprises (id) ON DELETE SET NULL,
  ADD COLUMN slot_template jsonb,
  -- DELTA(H69): speakers without an account are listed by name only.
  ADD COLUMN guest_speakers text[] NOT NULL DEFAULT '{}',
  ADD CONSTRAINT schedule_claim_requires_slot
    CHECK (claimed_enterprise_id IS NULL OR sponsor_slot),
  -- DELTA(H68): an item staff pick to appear in the companies' slot agenda as
  -- context (meals, ceremonies). It is never claimable.
  ADD COLUMN sponsor_reference boolean NOT NULL DEFAULT false,
  ADD CONSTRAINT schedule_reference_not_slot
    CHECK (NOT (sponsor_reference AND sponsor_slot));

CREATE INDEX schedule_claimed_enterprise_id_idx ON schedule (claimed_enterprise_id);

-- DELTA(H68): optional per-company cap that replaces `claim_limit` for that company.
ALTER TABLE enterprises
  ADD COLUMN slot_claim_limit integer CHECK (slot_claim_limit IS NULL OR slot_claim_limit > 0);

CREATE TABLE sponsor_slot_settings (
  event_key text PRIMARY KEY DEFAULT public.current_edition()
    REFERENCES editions (event_key) ON UPDATE CASCADE,
  claim_limit integer NOT NULL DEFAULT 1 CHECK (claim_limit > 0),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TRIGGER sponsor_slot_settings_set_updated_at BEFORE UPDATE ON sponsor_slot_settings
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER sponsor_slot_settings_edition_write_guard
  BEFORE INSERT OR UPDATE OR DELETE ON sponsor_slot_settings
  FOR EACH ROW EXECUTE FUNCTION public.edition_write_guard();

-- DELTA(H68, H69): a company's content, independent of where it is placed.
-- While `schedule_id` is set, its content columns mirror the schedule item.
CREATE TABLE sponsor_activities (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  event_key text NOT NULL DEFAULT public.current_edition()
    REFERENCES editions (event_key) ON UPDATE CASCADE,
  enterprise_id integer NOT NULL REFERENCES enterprises (id) ON DELETE CASCADE,
  schedule_id integer UNIQUE REFERENCES schedule (id) ON DELETE SET NULL,
  title text NOT NULL,
  description text,
  type text,
  primary_language text NOT NULL DEFAULT 'es' CHECK (primary_language IN ('es', 'gl', 'en')),
  title_i18n jsonb NOT NULL DEFAULT '{}',
  description_i18n jsonb NOT NULL DEFAULT '{}',
  guest_speakers text[] NOT NULL DEFAULT '{}',
  speaker_user_ids integer[] NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX sponsor_activities_enterprise_id_idx ON sponsor_activities (enterprise_id);
CREATE INDEX sponsor_activities_event_key_idx ON sponsor_activities (event_key);
CREATE TRIGGER sponsor_activities_edition_inherit BEFORE INSERT ON sponsor_activities
  FOR EACH ROW EXECUTE FUNCTION public.edition_inherit_from_parent('enterprises', 'enterprise_id');
CREATE TRIGGER sponsor_activities_set_updated_at BEFORE UPDATE ON sponsor_activities
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER sponsor_activities_edition_write_guard
  BEFORE INSERT OR UPDATE OR DELETE ON sponsor_activities
  FOR EACH ROW EXECUTE FUNCTION public.edition_write_guard();

-- H74: what an activity said after each change.
CREATE TABLE sponsor_activity_versions (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  activity_id integer NOT NULL REFERENCES sponsor_activities (id) ON DELETE CASCADE,
  editor_id integer REFERENCES users (id) ON DELETE SET NULL,
  action text NOT NULL CHECK (action IN ('create', 'edit', 'place', 'release')),
  snapshot jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX sponsor_activity_versions_activity_id_idx
  ON sponsor_activity_versions (activity_id, id);
