-- DELTA(H1, H51, #1420): the sign-up form can also record consent to promotional email. The list
-- repeats 'complaint' from 1020, so the two migrations can merge in either order.
ALTER TABLE public.notification_preferences
  DROP CONSTRAINT notification_preferences_decided_via,
  ADD CONSTRAINT notification_preferences_decided_via
    CHECK (decided_via IN ('settings', 'sign_up', 'email_link', 'one_click', 'complaint'));
COMMENT ON COLUMN public.notification_preferences.decided_via IS
  'H51: where that change was made: account settings, the sign-up form, the link in an email, the mail app''s one-click unsubscribe, or a spam complaint.';
COMMENT ON COLUMN public.notification_preferences.consented_at IS
  'H51: when the person last gave consent, at sign-up or in their settings; kept after a withdrawal, and an undo restores it.';
