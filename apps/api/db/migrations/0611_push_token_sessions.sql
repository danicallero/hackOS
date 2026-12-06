-- A push token belongs to the mobile session that registered it: once that
-- session is revoked it goes with it, and once it expires the token stops
-- counting as a signed-in device (no push, and email goes back to its default).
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
