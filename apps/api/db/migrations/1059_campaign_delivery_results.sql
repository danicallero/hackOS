-- DELTA(H51, H52, H53): what the mail service reports about a campaign email (#1420) is not in
-- plan/schema-boceto.dbml.
ALTER TABLE public.campaign_send_recipients
  -- Travels with the message, so a report about it is recognized before its id is saved, or when
  -- the mail service took the message and never answered. Null once the account is removed (H54).
  ADD COLUMN message_key uuid DEFAULT gen_random_uuid(),
  -- The id the mail service gave to the message. Null when it reports nothing about it.
  ADD COLUMN provider_message_id text,
  -- The most serious thing the mail service reported. Null, no evidence of anything.
  ADD COLUMN result text CHECK (result IN
    ('delivered', 'bounced_temporary', 'bounced_permanent', 'rejected', 'complained')),
  -- It only reports on messages it took.
  ADD CONSTRAINT campaign_send_recipients_result_was_accepted
    CHECK (result IS NULL OR status = 'accepted');
CREATE UNIQUE INDEX campaign_send_recipients_message_key_idx
  ON public.campaign_send_recipients (message_key);
CREATE UNIQUE INDEX campaign_send_recipients_provider_message_idx
  ON public.campaign_send_recipients (provider_message_id);

-- H51: marking a promotional email as spam takes the consent back.
ALTER TABLE public.notification_preferences
  DROP CONSTRAINT notification_preferences_decided_via,
  ADD CONSTRAINT notification_preferences_decided_via
    CHECK (decided_via IN ('settings', 'sign_up', 'email_link', 'one_click', 'complaint')),
  ADD COLUMN address_failed_at timestamptz,
  ADD CONSTRAINT notification_preferences_only_promotional_address_fails
    CHECK (address_failed_at IS NULL OR category = 'promotional');
COMMENT ON COLUMN public.notification_preferences.decided_via IS
  'H51: where that change was made: account settings, the sign-up form, the link in an email, the mail app''s one-click unsubscribe, or a spam complaint.';
COMMENT ON COLUMN public.notification_preferences.address_failed_at IS
  'H51: when the current address of the account bounced for good; no promotional email goes to it. Cleared when the address changes.';

-- A trigger because an address changes in several places, and a new one has not failed.
CREATE FUNCTION public.promotional_address_changed() RETURNS trigger
  LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  UPDATE notification_preferences SET address_failed_at = NULL
   WHERE user_id = NEW.id AND address_failed_at IS NOT NULL;
  RETURN NULL;
END;
$$;
CREATE TRIGGER users_promotional_address_changed AFTER UPDATE OF email ON public.users
  FOR EACH ROW WHEN (lower(btrim(OLD.email)) IS DISTINCT FROM lower(btrim(NEW.email)))
  EXECUTE FUNCTION public.promotional_address_changed();
