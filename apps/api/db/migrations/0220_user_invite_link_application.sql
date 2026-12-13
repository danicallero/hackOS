-- DELTA(H10): a reusable participant link names the one form its accounts may
-- submit late; redemption turns it into an application_late_grants row.
ALTER TABLE user_invite_links
  ADD COLUMN application_id integer REFERENCES applications(id) ON DELETE SET NULL;
