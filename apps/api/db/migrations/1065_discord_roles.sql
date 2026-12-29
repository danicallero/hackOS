-- DELTA(H43): sponsors and organizers get their role in the edition's Discord server (#1420, #2155).
ALTER TABLE public.discord_settings
  ADD COLUMN sponsor_role_id text,
  ADD COLUMN organizer_role_id text,
  -- The roles of hackOS (H8) that make somebody an organizer in Discord.
  ADD COLUMN organizer_from integer[] NOT NULL DEFAULT '{}',
  ADD CONSTRAINT discord_settings_roles_server CHECK (
    guild_id IS NOT NULL OR num_nonnulls(sponsor_role_id, organizer_role_id) = 0
  ),
  ADD CONSTRAINT discord_settings_roles_differ CHECK (sponsor_role_id <> organizer_role_id),
  ADD CONSTRAINT discord_settings_organizer_whole CHECK (
    (organizer_role_id IS NULL) = (organizer_from = '{}')
  );

-- A person's Discord account, proved by signing in there. It belongs to the person, not to an edition.
CREATE TABLE public.discord_accounts (
  user_id integer PRIMARY KEY REFERENCES public.users (id) ON DELETE CASCADE,
  discord_user_id text NOT NULL UNIQUE CHECK (discord_user_id ~ '^[0-9]{15,20}$'),
  username text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- What hackOS has given in Discord. Who should have it is never stored: it follows from `sponsors` and
-- `user_roles`, and the worker gives or takes until both say the same.
CREATE TABLE public.discord_given_roles (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  event_key text NOT NULL DEFAULT public.current_edition()
    REFERENCES public.editions (event_key) ON UPDATE CASCADE,
  -- Not a reference: once the account is unlinked, the role still has to go.
  discord_user_id text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('sponsor', 'organizer')),
  user_id integer REFERENCES public.users (id) ON DELETE SET NULL,
  guild_id text,
  role_id text,
  -- Written before Discord is asked and confirmed after, so a role whose answer was lost is still
  -- taken away one day.
  is_confirmed boolean NOT NULL DEFAULT false,
  -- The person was not in the server the last time.
  is_outside boolean NOT NULL DEFAULT false,
  attempts integer NOT NULL DEFAULT 0,
  next_try_at timestamptz NOT NULL DEFAULT now(),
  -- While it lasts, only one process talks to Discord about this row.
  leased_until timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((guild_id IS NULL) = (role_id IS NULL)),
  UNIQUE (event_key, discord_user_id, kind)
);
CREATE INDEX discord_given_roles_user_id_idx ON public.discord_given_roles (user_id);
CREATE TRIGGER discord_given_roles_edition_write_guard
  BEFORE INSERT OR UPDATE OR DELETE ON public.discord_given_roles
  FOR EACH ROW EXECUTE FUNCTION public.edition_write_guard();
