-- DELTA(H1, H51, #1420): the sign-up form can also record consent to promotional email. The list
-- includes 'complaint' from 1059, so the two migrations can merge in either order.
ALTER TABLE public.notification_preferences
  DROP CONSTRAINT notification_preferences_decided_via,
  ADD CONSTRAINT notification_preferences_decided_via
    CHECK (decided_via IN ('settings', 'sign_up', 'email_link', 'one_click', 'complaint'));
COMMENT ON COLUMN public.notification_preferences.decided_via IS
  'H51: where that change was made: account settings, the sign-up form, the link in an email, the mail app''s one-click unsubscribe, or a spam complaint.';
COMMENT ON COLUMN public.notification_preferences.consented_at IS
  'H51: when the person last gave consent, in their settings or by verifying the address they signed up with; kept after a withdrawal, and an undo restores it.';

ALTER TABLE public.users ADD COLUMN promotional_mail_asked_at timestamptz;
COMMENT ON COLUMN public.users.promotional_mail_asked_at IS
  'H1, H51: the sign-up form asked for promotional email and the address is not verified yet, so it is not consent. Cleared when it is verified, or by another sign-up that does not ask.';
