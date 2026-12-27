-- H28, H38, H39, H45, H51, H53, H58 (#2079, docs/multi-edition-plan.md):
-- 1. Move the six remaining singleton settings tables (`queue_settings`, `wallet_settings`,
--    `certificate_settings`, `live_activity_settings`, `notification_automation_settings`,
--    `sponsor_faq`) to one row per edition, keyed by `event_key`.
--    DELTA vs plan/schema-boceto.dbml: `id` stays nullable and `UNIQUE (id)` with `id = 1` on the
--    current edition's row only, so the previous release (including `ON CONFLICT (id)`) keeps
--    reading and writing the current edition during rolling deploys and rollbacks.
-- 2. Give each new/other edition its own Google Wallet class ID instead of sharing one class
--    across every edition. The existing current edition keeps `google_class_per_edition = false`
--    so already-approved deployment class IDs continue serving saved tickets unchanged.

-- Give up instead of queueing requests behind a long transaction; the deploy can be repeated.
SET LOCAL lock_timeout = '10s';
LOCK TABLE
  public.editions,
  public.queue_settings,
  public.wallet_settings,
  public.certificate_settings,
  public.live_activity_settings,
  public.notification_automation_settings,
  public.sponsor_faq
IN ACCESS EXCLUSIVE MODE;

-- 1. Per-edition Google Wallet class opt-in (H28) -------------------------------------------

ALTER TABLE public.editions
  ADD COLUMN google_class_per_edition boolean NOT NULL DEFAULT true;

UPDATE public.editions SET google_class_per_edition = false WHERE is_current;

COMMENT ON COLUMN public.editions.google_class_per_edition IS
  'H28: false keeps this edition on the un-suffixed GOOGLE_WALLET_EVENT_TICKET_CLASS_ID and legacy generic class IDs; true derives edition-specific class IDs using event_key.';

-- H8: a deleted edition takes its hand-made role removals with it.
ALTER TABLE public.user_role_removals
  ADD CONSTRAINT user_role_removals_event_key_fkey FOREIGN KEY (event_key)
  REFERENCES public.editions(event_key) ON UPDATE CASCADE ON DELETE CASCADE;

-- 2. Key the six settings tables by event_key while keeping id = 1 on the current edition --

DO $$
DECLARE
  t text;
  current_key text;
BEGIN
  SELECT event_key INTO current_key FROM public.editions WHERE is_current;
  IF current_key IS NULL THEN
    RAISE EXCEPTION 'No edition has is_current = true'
      USING HINT = 'Mark the current edition in public.editions and run this migration again.';
  END IF;

  FOREACH t IN ARRAY ARRAY[
    'queue_settings',
    'wallet_settings',
    'certificate_settings',
    'live_activity_settings',
    'notification_automation_settings',
    'sponsor_faq'
  ] LOOP
    EXECUTE format('ALTER TABLE public.%I ADD COLUMN event_key text', t);
    EXECUTE format('UPDATE public.%I SET event_key = $1', t) USING current_key;
    EXECUTE format('ALTER TABLE public.%I DROP CONSTRAINT %I', t, t || '_pkey');
    EXECUTE format(
      'ALTER TABLE public.%I '
      'ALTER COLUMN event_key SET NOT NULL, '
      'ALTER COLUMN event_key SET DEFAULT public.current_edition(), '
      'ALTER COLUMN id DROP NOT NULL, '
      'ALTER COLUMN id DROP DEFAULT, '
      'ADD CONSTRAINT %I PRIMARY KEY (event_key), '
      'ADD CONSTRAINT %I UNIQUE (id), '
      'ADD CONSTRAINT %I FOREIGN KEY (event_key) '
      '  REFERENCES public.editions(event_key) ON UPDATE CASCADE ON DELETE CASCADE',
      t, t || '_pkey', t || '_id_key', t || '_event_key_fkey'
    );
    -- Every existing edition gets a row: the current edition keeps its saved row with id = 1;
    -- other editions start from defaults (NULL judging dates, NULL overrides, empty FAQ).
    EXECUTE format(
      'INSERT INTO public.%I (event_key, id) '
      'SELECT event_key, CASE WHEN is_current THEN 1 END FROM public.editions '
      'ON CONFLICT (event_key) DO NOTHING',
      t
    );
    -- Direct writes respect closed editions; triggers from `editions` moving `id = 1` or seeding
    -- a row bypass the guard because pg_trigger_depth() > 0.
    EXECUTE format(
      'CREATE TRIGGER %I BEFORE INSERT OR UPDATE OR DELETE ON public.%I '
      'FOR EACH ROW WHEN (pg_trigger_depth() = 0) '
      'EXECUTE FUNCTION public.edition_write_guard()',
      t || '_edition_write_guard', t
    );
  END LOOP;
END $$;

-- 3. Keep rows seeded and id = 1 pointing at the current edition ---------------------------

CREATE FUNCTION public.sync_edition_settings_rows() RETURNS trigger
  LANGUAGE plpgsql AS $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'queue_settings',
    'wallet_settings',
    'certificate_settings',
    'live_activity_settings',
    'notification_automation_settings',
    'sponsor_faq'
  ] LOOP
    IF NEW.is_current THEN
      EXECUTE format(
        'UPDATE public.%I SET id = NULL WHERE id = 1 AND event_key <> $1', t
      ) USING NEW.event_key;
    END IF;
    EXECUTE format(
      'INSERT INTO public.%I (event_key, id) VALUES ($1, $2) '
      'ON CONFLICT (event_key) DO UPDATE SET id = COALESCE(EXCLUDED.id, public.%I.id)',
      t, t
    ) USING NEW.event_key, CASE WHEN NEW.is_current THEN 1 END;
  END LOOP;
  RETURN NULL;
END $$;

COMMENT ON FUNCTION public.sync_edition_settings_rows() IS
  'H45, #2079: seeds per-edition settings rows and keeps id = 1 on the current edition for rolling-deploy compatibility.';

CREATE TRIGGER editions_seed_settings_rows
  AFTER INSERT ON public.editions
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_edition_settings_rows();

CREATE TRIGGER editions_move_settings_singleton
  AFTER UPDATE OF is_current ON public.editions
  FOR EACH ROW
  WHEN (NEW.is_current AND NOT OLD.is_current)
  EXECUTE FUNCTION public.sync_edition_settings_rows();
