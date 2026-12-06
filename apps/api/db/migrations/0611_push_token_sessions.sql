-- A push token belongs to the mobile session that registered it and goes when
-- that session is deleted: sign-out, revocation from the devices panel, opening
-- the app on an expired session, or the expired-session purge
-- (notifications/expired-sessions.ts). Without a token the person has no device,
-- so push stops and email goes back to its default.
--
-- DELTA(H51): push_tokens.session_id. NULL only for tokens registered before
-- this migration; the app re-registers its token on every launch, which sets it.
ALTER TABLE push_tokens
  ADD COLUMN session_id integer REFERENCES sessions (id) ON DELETE CASCADE;

CREATE INDEX push_tokens_session_id_idx ON push_tokens (session_id);

-- Tokens of people with no live session cannot belong to a signed-in app.
DELETE FROM push_tokens pt
 WHERE NOT EXISTS (
   SELECT 1 FROM sessions s WHERE s.user_id = pt.user_id AND s.expires_at > now()
 );
