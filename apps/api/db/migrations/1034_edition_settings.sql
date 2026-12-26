-- H45, H53 (docs/multi-edition-plan.md): each edition keeps its own settings in its `editions` row.
-- DELTA vs plan/schema-boceto.dbml: `event_config` had one row for whichever edition was current,
-- so changing edition kept the venue, the team size or the pass texts of the one before.
-- The previous release still reads and writes `event_config`. Until that table is dropped, triggers
-- keep its row equal to the current edition.

-- Give up instead of queueing requests behind a long transaction; the deploy can be repeated.
SET LOCAL lock_timeout = '10s';
LOCK TABLE public.event_config, public.editions IN ACCESS EXCLUSIVE MODE;

ALTER TABLE public.editions
  ADD COLUMN is_current boolean NOT NULL DEFAULT false,
  ADD COLUMN name_is_placeholder boolean NOT NULL DEFAULT false,
  ADD COLUMN tagline text,
  ADD COLUMN tagline_i18n jsonb,
  ADD COLUMN timezone text NOT NULL DEFAULT 'Europe/Madrid',
  ADD COLUMN hacking_starts_at timestamptz,
  ADD COLUMN hacking_ends_at timestamptz,
  ADD COLUMN show_start_countdown boolean NOT NULL DEFAULT false,
  ADD COLUMN venue_name text,
  ADD COLUMN venue_latitude double precision,
  ADD COLUMN venue_longitude double precision,
  ADD COLUMN wifi_ssid text,
  ADD COLUMN wifi_password text,
  ADD COLUMN tv_language text CHECK (tv_language IN ('es', 'gl', 'en')),
  ADD COLUMN pass_front_fields jsonb NOT NULL DEFAULT '[]',
  ADD COLUMN pass_back_fields jsonb NOT NULL DEFAULT '[]',
  ADD COLUMN pass_field_labels jsonb NOT NULL DEFAULT '{}',
  ADD COLUMN pass_field_visibility jsonb NOT NULL DEFAULT '{}',
  ADD COLUMN presence_auto_entry_at timestamptz,
  ADD COLUMN presence_certainty_window_minutes integer NOT NULL DEFAULT 720
    CHECK (presence_certainty_window_minutes BETWEEN 15 AND 10080),
  ADD COLUMN require_sponsor_shirt_size boolean NOT NULL DEFAULT false,
  ADD COLUMN require_sponsor_dietary boolean NOT NULL DEFAULT false,
  ADD COLUMN require_staff_shirt_size boolean NOT NULL DEFAULT false,
  ADD COLUMN require_staff_dietary boolean NOT NULL DEFAULT false,
  ADD COLUMN shirt_sizes text[] NOT NULL DEFAULT '{XS,S,M,L,XL,XXL}',
  ADD COLUMN meal_plan_cutoff_hours integer NOT NULL DEFAULT 24
    CHECK (meal_plan_cutoff_hours BETWEEN 0 AND 168),
  ADD COLUMN helpdesk_event_access_only boolean NOT NULL DEFAULT true,
  ADD COLUMN project_drafts_open_at timestamptz,
  ADD COLUMN project_submissions_close_at timestamptz,
  ADD COLUMN project_draft_visibility text NOT NULL DEFAULT 'team_only'
    CHECK (project_draft_visibility IN ('team_only', 'attendees', 'public')),
  ADD COLUMN project_gallery_opens_at timestamptz,
  ADD COLUMN project_gallery_audience text NOT NULL DEFAULT 'staff'
    CHECK (project_gallery_audience IN ('staff', 'attendees', 'public')),
  ADD COLUMN project_max_team_size integer CHECK (project_max_team_size > 0),
  ADD COLUMN project_github_required boolean NOT NULL DEFAULT false,
  ADD COLUMN onboarding_config jsonb NOT NULL DEFAULT '{}',
  ADD COLUMN onboarding_revision integer NOT NULL DEFAULT 1 CHECK (onboarding_revision > 0),
  ADD CONSTRAINT editions_hacking_window CHECK (
    hacking_starts_at IS NULL OR hacking_ends_at IS NULL OR hacking_ends_at > hacking_starts_at),
  ADD CONSTRAINT editions_venue_coords_paired
    CHECK ((venue_latitude IS NULL) = (venue_longitude IS NULL));

-- Partial, so changing the current edition does not wait for rows that reference it.
CREATE UNIQUE INDEX editions_one_current ON public.editions (is_current) WHERE is_current;

COMMENT ON COLUMN public.editions.is_current IS 'The edition the installation is running. At most one.';
COMMENT ON COLUMN public.editions.name_is_placeholder IS 'H45: nobody named the event, so `name` only labels the edition; passes and emails use the organisation name.';
COMMENT ON COLUMN public.editions.tagline_i18n IS 'H49: {"en","es","gl"} tagline; tagline mirrors the first non-empty one.';
COMMENT ON COLUMN public.editions.meal_plan_cutoff_hours IS '#933: meal plans lock this many hours before each meal starts.';
COMMENT ON COLUMN public.editions.wifi_password IS 'H42: only the current edition has one; it is erased when another becomes current.';
COMMENT ON COLUMN public.editions.settings_snapshot IS 'Unused: each edition keeps its settings in its own columns.';
COMMENT ON TABLE public.event_config IS 'Unused: a copy of the current edition for the previous release. The settings are in editions.';

CREATE VIEW public.edition_settings AS
SELECT event_key, is_current,
       CASE WHEN name_is_placeholder THEN NULL ELSE name END AS name,
       starts_at AS event_starts_at, ends_at AS event_ends_at,
       tagline, tagline_i18n, timezone, hacking_starts_at, hacking_ends_at, show_start_countdown,
       venue_name, venue_latitude, venue_longitude, wifi_ssid, wifi_password, tv_language,
       pass_front_fields, pass_back_fields, pass_field_labels, pass_field_visibility,
       presence_auto_entry_at, presence_certainty_window_minutes, require_sponsor_shirt_size,
       require_sponsor_dietary, require_staff_shirt_size, require_staff_dietary, shirt_sizes,
       meal_plan_cutoff_hours, helpdesk_event_access_only, project_drafts_open_at,
       project_submissions_close_at, project_draft_visibility, project_gallery_opens_at,
       project_gallery_audience, project_max_team_size, project_github_required,
       onboarding_config, onboarding_revision
  FROM public.editions;
COMMENT ON VIEW public.edition_settings IS 'H45: the settings of every edition. Filter by is_current, by current_edition() or by the edition of the row at hand.';

DROP TRIGGER event_config_ensure_edition ON public.event_config;
DROP TRIGGER event_config_mirror_edition ON public.event_config;
DROP FUNCTION public.event_config_ensure_edition();
DROP FUNCTION public.event_config_mirror_edition();

-- The previous release locks event_config before a trigger reaches editions. Everyone who writes
-- settings takes these locks first and in this order, so the two releases cannot deadlock.
CREATE FUNCTION public.lock_edition_settings() RETURNS void
  LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(603, 1);
  PERFORM 1 FROM public.event_config FOR UPDATE;
END $$;
COMMENT ON FUNCTION public.lock_edition_settings() IS 'H45, H53: serializes edits of event settings and edition changes. Call it before locking a row of editions.';

-- The previous release saves some settings with an upsert and no other lock.
CREATE FUNCTION public.event_config_lock() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(603, 1);
  RETURN NULL;
END $$;

-- The previous release changes edition by writing another key. It only knows how to bring back some
-- settings, so the row takes all of them from the edition it now points at.
CREATE FUNCTION public.event_config_open_edition() RETURNS trigger
  LANGUAGE plpgsql AS $$
DECLARE
  saved public.edition_settings;
BEGIN
  -- An upsert that ends as an update also passes here, with the default key.
  IF TG_OP = 'INSERT' AND EXISTS (SELECT 1 FROM public.event_config) THEN
    RETURN NEW;
  END IF;
  SELECT * INTO saved FROM public.edition_settings WHERE event_key = NEW.event_key;
  IF NOT FOUND THEN
    INSERT INTO public.editions (event_key, name, status)
    VALUES (NEW.event_key, COALESCE(NULLIF(btrim(NEW.name), ''), NEW.event_key), 'active');
  ELSIF TG_OP = 'UPDATE' AND NEW.event_key <> OLD.event_key THEN
    NEW := jsonb_populate_record(NEW, to_jsonb(saved));
  END IF;
  RETURN NEW;
END $$;

CREATE FUNCTION public.event_config_to_edition() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  UPDATE public.editions SET is_current = false, wifi_password = NULL
   WHERE is_current AND event_key <> NEW.event_key;
  UPDATE public.editions
     SET is_current = true,
         name = COALESCE(NULLIF(btrim(NEW.name), ''), name),
         name_is_placeholder = NULLIF(btrim(NEW.name), '') IS NULL,
         starts_at = NEW.event_starts_at, ends_at = NEW.event_ends_at,
         (
         tagline, tagline_i18n, timezone, hacking_starts_at, hacking_ends_at,
         show_start_countdown, venue_name, venue_latitude, venue_longitude, wifi_ssid,
         wifi_password, tv_language, pass_front_fields, pass_back_fields, pass_field_labels,
         pass_field_visibility, presence_auto_entry_at, presence_certainty_window_minutes,
         require_sponsor_shirt_size, require_sponsor_dietary, require_staff_shirt_size,
         require_staff_dietary, shirt_sizes, meal_plan_cutoff_hours, helpdesk_event_access_only,
         project_drafts_open_at, project_submissions_close_at, project_draft_visibility,
         project_gallery_opens_at, project_gallery_audience, project_max_team_size,
         project_github_required, onboarding_config, onboarding_revision
         ) = (
         NEW.tagline, NEW.tagline_i18n, NEW.timezone, NEW.hacking_starts_at, NEW.hacking_ends_at,
         NEW.show_start_countdown, NEW.venue_name, NEW.venue_latitude, NEW.venue_longitude,
         NEW.wifi_ssid, NEW.wifi_password, NEW.tv_language, NEW.pass_front_fields,
         NEW.pass_back_fields, NEW.pass_field_labels, NEW.pass_field_visibility,
         NEW.presence_auto_entry_at, NEW.presence_certainty_window_minutes,
         NEW.require_sponsor_shirt_size, NEW.require_sponsor_dietary,
         NEW.require_staff_shirt_size, NEW.require_staff_dietary, NEW.shirt_sizes,
         NEW.meal_plan_cutoff_hours, NEW.helpdesk_event_access_only, NEW.project_drafts_open_at,
         NEW.project_submissions_close_at, NEW.project_draft_visibility,
         NEW.project_gallery_opens_at, NEW.project_gallery_audience, NEW.project_max_team_size,
         NEW.project_github_required, NEW.onboarding_config, NEW.onboarding_revision
         )
   WHERE event_key = NEW.event_key;
  RETURN NULL;
END $$;

CREATE FUNCTION public.edition_to_event_config() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  UPDATE public.event_config
     SET (
         event_key, name, event_starts_at, event_ends_at,
         tagline, tagline_i18n, timezone, hacking_starts_at, hacking_ends_at,
         show_start_countdown, venue_name, venue_latitude, venue_longitude, wifi_ssid,
         wifi_password, tv_language, pass_front_fields, pass_back_fields, pass_field_labels,
         pass_field_visibility, presence_auto_entry_at, presence_certainty_window_minutes,
         require_sponsor_shirt_size, require_sponsor_dietary, require_staff_shirt_size,
         require_staff_dietary, shirt_sizes, meal_plan_cutoff_hours, helpdesk_event_access_only,
         project_drafts_open_at, project_submissions_close_at, project_draft_visibility,
         project_gallery_opens_at, project_gallery_audience, project_max_team_size,
         project_github_required, onboarding_config, onboarding_revision
         ) = (SELECT
         event_key, name, event_starts_at, event_ends_at,
         tagline, tagline_i18n, timezone, hacking_starts_at, hacking_ends_at,
         show_start_countdown, venue_name, venue_latitude, venue_longitude, wifi_ssid,
         wifi_password, tv_language, pass_front_fields, pass_back_fields, pass_field_labels,
         pass_field_visibility, presence_auto_entry_at, presence_certainty_window_minutes,
         require_sponsor_shirt_size, require_sponsor_dietary, require_staff_shirt_size,
         require_staff_dietary, shirt_sizes, meal_plan_cutoff_hours, helpdesk_event_access_only,
         project_drafts_open_at, project_submissions_close_at, project_draft_visibility,
         project_gallery_opens_at, project_gallery_audience, project_max_team_size,
         project_github_required, onboarding_config, onboarding_revision
         FROM public.edition_settings WHERE event_key = NEW.event_key);
  RETURN NULL;
END $$;

CREATE TRIGGER event_config_lock BEFORE INSERT ON public.event_config
  FOR EACH STATEMENT EXECUTE FUNCTION public.event_config_lock();
-- Depth 0 is a direct write: what a trigger or a cascade copied is not copied back.
CREATE TRIGGER event_config_open_edition BEFORE INSERT OR UPDATE OF event_key ON public.event_config
  FOR EACH ROW WHEN (pg_trigger_depth() = 0) EXECUTE FUNCTION public.event_config_open_edition();
CREATE TRIGGER event_config_to_edition AFTER INSERT OR UPDATE ON public.event_config
  FOR EACH ROW WHEN (pg_trigger_depth() = 0) EXECUTE FUNCTION public.event_config_to_edition();
CREATE TRIGGER editions_to_event_config AFTER INSERT OR UPDATE ON public.editions
  FOR EACH ROW WHEN (NEW.is_current AND pg_trigger_depth() = 0)
  EXECUTE FUNCTION public.edition_to_event_config();

DO $$
DECLARE
  setting_columns text[];
  fallback public.event_config;
  used_edition record;
BEGIN
  -- The trigger above copies the row to the current edition.
  UPDATE public.event_config SET id = id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'event_config has no row, so no edition is the current one'
      USING HINT = 'Insert its row with the key of the current edition and run this migration again.';
  END IF;

  SELECT array_agg(column_name::text ORDER BY column_name) INTO setting_columns
    FROM information_schema.columns
   WHERE table_schema = 'public' AND table_name = 'event_config' AND column_name NOT IN
         ('id', 'event_key', 'name', 'event_starts_at', 'event_ends_at', 'updated_at');

  -- What activating an edition gave it until now for a setting it had not saved: its own dates and
  -- onboarding empty, the rest from the current edition. The Wi-Fi password was never saved.
  SELECT * INTO fallback FROM public.event_config;
  fallback.wifi_password := NULL;
  fallback.hacking_starts_at := NULL;
  fallback.hacking_ends_at := NULL;
  fallback.show_start_countdown := false;
  fallback.presence_auto_entry_at := NULL;
  fallback.project_drafts_open_at := NULL;
  fallback.project_submissions_close_at := NULL;
  fallback.project_gallery_opens_at := NULL;
  fallback.onboarding_config := '{}';
  fallback.onboarding_revision := 1;

  -- Never used: the rules a new edition copies (apps/api/src/modules/editions/service.ts).
  UPDATE public.editions
     SET (
         timezone, tv_language, pass_field_labels, pass_field_visibility,
         presence_certainty_window_minutes, require_sponsor_shirt_size, require_sponsor_dietary,
         require_staff_shirt_size, require_staff_dietary, shirt_sizes, meal_plan_cutoff_hours,
         helpdesk_event_access_only, project_draft_visibility, project_gallery_audience,
         project_max_team_size, project_github_required
         ) = (SELECT
         timezone, tv_language, pass_field_labels, pass_field_visibility,
         presence_certainty_window_minutes, require_sponsor_shirt_size, require_sponsor_dietary,
         require_staff_shirt_size, require_staff_dietary, shirt_sizes, meal_plan_cutoff_hours,
         helpdesk_event_access_only, project_draft_visibility, project_gallery_audience,
         project_max_team_size, project_github_required
         FROM public.edition_settings WHERE is_current)
   WHERE NOT is_current;

  FOR used_edition IN
    SELECT e.event_key,
           (SELECT string_agg(c, ', ') FROM unnest(setting_columns) c
             WHERE c <> 'wifi_password' AND NOT COALESCE(e.settings_snapshot, '{}') ? c) AS missing
      FROM public.editions e
     WHERE NOT e.is_current
       AND (e.settings_snapshot IS NOT NULL
            OR EXISTS (SELECT 1 FROM public.edition_participation p WHERE p.event_key = e.event_key)
            OR EXISTS (SELECT 1 FROM public.repos r WHERE r.event_key = e.event_key))
     ORDER BY e.event_key
  LOOP
    EXECUTE format(
      'UPDATE public.editions e SET (%1$s) = (SELECT %1$s FROM jsonb_populate_record(
         $1, COALESCE(e.settings_snapshot, ''{}'') - ''wifi_password'')) WHERE e.event_key = $2',
      array_to_string(setting_columns, ', '))
      USING fallback, used_edition.event_key;
    IF used_edition.missing IS NOT NULL THEN
      RAISE NOTICE 'Edition % had not saved these settings. Its dates and onboarding stay empty and the others are copied from the current edition: %',
        used_edition.event_key, used_edition.missing;
    END IF;
  END LOOP;
END $$;

CREATE OR REPLACE FUNCTION public.current_edition() RETURNS text
  LANGUAGE sql STABLE AS $$
  SELECT COALESCE(NULLIF(current_setting('hackos.edition', true), ''),
                  (SELECT event_key FROM public.editions WHERE is_current),
                  'default')
$$;

-- H20, H21: a project is judged by the team size of its own edition.
CREATE OR REPLACE VIEW public.project_eligibility AS
SELECT r.id AS repo_id,
       r.submission_status = 'submitted' AND r.eligibility_override IS DISTINCT FROM false
       AND (r.team_size_exception OR e.project_max_team_size IS NULL
            OR (SELECT count(*) FROM public.submissions s
                 WHERE s.repo_id = r.id AND s.status = 'active') <= e.project_max_team_size) AS eligible
  FROM public.repos r JOIN public.editions e ON e.event_key = r.event_key;

-- H54: only the check of the event's end changes: it reads the current edition.
CREATE OR REPLACE FUNCTION public.h54_require_active_user_reference() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  referenced_user_id bigint;
  old_referenced_user_id bigint;
  cutoff timestamptz;
  removal_started_at_value timestamptz;
  latest_id bigint;
  latest_kind text;
BEGIN
  referenced_user_id := NULLIF(to_jsonb(NEW)->>TG_ARGV[0], '')::bigint;
  -- Detaching an identity is always safe.  In particular, ON DELETE SET NULL
  -- and the removal scrub deliberately clear references while the old user is
  -- already `removal_pending`; do not make that cleanup depend on the old row
  -- still passing the active-account gate.
  IF referenced_user_id IS NULL THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    old_referenced_user_id := NULLIF(to_jsonb(OLD)->>TG_ARGV[0], '')::bigint;
    -- Never transfer a row from a pending identity to another identity.  A
    -- NULL destination is allowed for the removal scrub below.
    IF old_referenced_user_id IS NOT NULL
       AND old_referenced_user_id IS DISTINCT FROM referenced_user_id THEN
      PERFORM 1
        FROM users
       WHERE id = old_referenced_user_id
         AND account_state = 'active'
       FOR SHARE;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'user account is closed or being removed'
          USING ERRCODE = '23514',
                HINT = 'Retry after reloading the current account state';
      END IF;
    END IF;
  END IF;

  -- The only identity-bearing write permitted after removal starts is the
  -- exit row for the already-open venue session.  It must retain the same
  -- user_id on UPDATE and is serialized by the user-row lock.
  IF TG_TABLE_NAME = 'time_logs'
     AND TG_ARGV[0] = 'user_id'
     AND to_jsonb(NEW)->>'kind' = 'out'
     AND (TG_OP <> 'UPDATE' OR old_referenced_user_id IS NOT DISTINCT FROM referenced_user_id) THEN
    cutoff := NULLIF(to_jsonb(NEW)->>'scanned_at', '')::timestamptz;
    SELECT id, kind
      INTO latest_id, latest_kind
      FROM time_logs
     WHERE user_id = referenced_user_id
       AND kind IN ('in', 'out')
       AND scanned_at <= cutoff
     ORDER BY scanned_at DESC, id DESC
     LIMIT 1;
    SELECT removal_started_at
      INTO removal_started_at_value
      FROM users
     WHERE id = referenced_user_id
       AND account_state = 'removal_pending'
       AND removal_requires_exit = true
     FOR SHARE;
    IF FOUND
       AND latest_kind = 'in'
       AND (TG_OP <> 'UPDATE' OR latest_id = NULLIF(to_jsonb(NEW)->>'id', '')::bigint)
       AND removal_started_at_value IS NOT NULL
       AND (
         cutoff >= removal_started_at_value
         OR (
           TG_OP = 'INSERT'
           AND to_jsonb(NEW)->>'scanned_by' IS NULL
           AND to_jsonb(NEW)->>'notes' = 'Automatic exit at event end'
           AND EXISTS (
             SELECT 1
               FROM editions
              WHERE is_current
                AND ends_at = cutoff
                AND ends_at <= clock_timestamp()
           )
         )
       ) THEN
      RETURN NEW;
    END IF;
  END IF;

  -- Recovery sign-in and session refresh remain available during a reversible
  -- exit, but a session must never outlive the already-captured deadline.
  IF TG_TABLE_NAME = 'sessions'
     AND TG_ARGV[0] = 'user_id'
     AND (TG_OP <> 'UPDATE' OR old_referenced_user_id IS NOT DISTINCT FROM referenced_user_id)
     AND NULLIF(to_jsonb(NEW)->>'expires_at', '')::timestamptz <= (
       SELECT removal_expires_at
         FROM users
        WHERE id = referenced_user_id
          AND account_state = 'removal_pending'
          AND removal_action = 'anonymize'
          AND removal_requires_exit = true
          AND removal_expires_at IS NOT NULL
          AND removal_expires_at > clock_timestamp()
        FOR SHARE
     ) THEN
    RETURN NEW;
  END IF;

  PERFORM 1
    FROM users
   WHERE id = referenced_user_id
     AND account_state = 'active'
   FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'user account is closed or being removed'
      USING ERRCODE = '23514',
            HINT = 'Retry after reloading the current account state';
  END IF;
  RETURN NEW;
END;
$$;
