-- DELTA(H43): sponsors ask for their role in the edition's Discord server (#1420).
ALTER TABLE public.discord_settings
  ADD COLUMN sponsor_channel_id text,
  ADD COLUMN sponsor_role_id text,
  -- The message with the button, to take it away when the channel changes.
  ADD COLUMN sponsor_message_id text,
  ADD CONSTRAINT discord_settings_sponsors_whole CHECK (
    num_nonnulls(sponsor_channel_id, sponsor_role_id, sponsor_message_id) IN (0, 3)
    AND (sponsor_role_id IS NULL OR guild_id IS NOT NULL)
  );

-- One row per Discord account that asked. Who should have the role is never stored: it follows from
-- `sponsors`, and the worker gives it or takes it away until both say the same.
CREATE TABLE public.discord_sponsors (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  event_key text NOT NULL DEFAULT public.current_edition()
    REFERENCES public.editions (event_key) ON UPDATE CASCADE,
  -- Null once the person has gone or uses another Discord account: the role still has to go.
  user_id integer REFERENCES public.users (id) ON DELETE SET NULL,
  discord_user_id text NOT NULL CHECK (discord_user_id ~ '^[0-9]{15,20}$'),
  -- The role this account has from us.
  given_guild_id text,
  given_role_id text,
  attempts integer NOT NULL DEFAULT 0,
  next_try_at timestamptz NOT NULL DEFAULT now(),
  -- While it lasts, only one process talks to Discord about this row.
  leased_until timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (num_nonnulls(given_guild_id, given_role_id) IN (0, 2)),
  UNIQUE (event_key, user_id),
  UNIQUE (event_key, discord_user_id)
);
CREATE INDEX discord_sponsors_user_id_idx ON public.discord_sponsors (user_id);
CREATE TRIGGER discord_sponsors_edition_write_guard
  BEFORE INSERT OR UPDATE OR DELETE ON public.discord_sponsors
  FOR EACH ROW EXECUTE FUNCTION public.edition_write_guard();
