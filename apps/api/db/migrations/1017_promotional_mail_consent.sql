-- DELTA(H51, #1420): promotional email needs recorded consent, so its preference row also says when
-- and where the person decided. Other categories leave these columns empty.
ALTER TABLE notification_preferences
  ADD COLUMN decided_at timestamptz,
  ADD COLUMN decided_via text,
  ADD COLUMN consented_at timestamptz;

-- The API stored any category name, so an earlier row with this one was never consent.
DELETE FROM notification_preferences WHERE category = 'promotional';

ALTER TABLE notification_preferences
  ADD CONSTRAINT notification_preferences_decided_via
    CHECK (decided_via IN ('settings', 'email_link', 'one_click')),
  ADD CONSTRAINT notification_preferences_promotional_evidence
    CHECK (
      category <> 'promotional'
      OR (
        channel = 'email'
        AND decided_at IS NOT NULL
        AND decided_via IS NOT NULL
        AND (NOT enabled OR consented_at IS NOT NULL)
      )
    );

COMMENT ON COLUMN notification_preferences.decided_at IS
  'H51: last change of a promotional choice; absent for other categories.';
COMMENT ON COLUMN notification_preferences.decided_via IS
  'H51: where that change was made: account settings, the link in an email, or the mail app''s one-click unsubscribe.';
COMMENT ON COLUMN notification_preferences.consented_at IS
  'H51: when the person last gave consent in their settings; kept after a withdrawal, and an undo restores it.';
