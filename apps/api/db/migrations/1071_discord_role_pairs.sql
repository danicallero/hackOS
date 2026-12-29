-- DELTA(H43): each role of hackOS (H8) can have its own role in the edition's Discord server (#1420).
-- The role columns of `discord_settings` and the table `discord_given_roles` are kept only for the
-- previous release, which still runs while this one is deployed.
CREATE TABLE public.discord_role_pairs (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  event_key text NOT NULL DEFAULT public.current_edition()
    REFERENCES public.editions (event_key) ON UPDATE CASCADE,
  -- Null for who represents a company, which `sponsors` says and not a role.
  hackos_role_id integer REFERENCES public.roles (id) ON DELETE CASCADE,
  guild_id text NOT NULL CHECK (guild_id ~ '^[0-9]{15,20}$'),
  role_id text NOT NULL CHECK (role_id ~ '^[0-9]{15,20}$'),
  -- As Discord had them the last time that hackOS asked.
  role_name text NOT NULL,
  role_color text CHECK (role_color ~ '^#[0-9a-f]{6}$'),
  -- Turned off, it gives no more, and who already has the role keeps it while it corresponds.
  is_on boolean NOT NULL DEFAULT true,
  UNIQUE NULLS NOT DISTINCT (event_key, hackos_role_id)
);
CREATE INDEX discord_role_pairs_hackos_role_id_idx ON public.discord_role_pairs (hackos_role_id);
CREATE TRIGGER discord_role_pairs_edition_write_guard
  BEFORE INSERT OR UPDATE OR DELETE ON public.discord_role_pairs
  FOR EACH ROW EXECUTE FUNCTION public.edition_write_guard();

-- One row for each role of the server, because two roles of hackOS can give the same one, and it only
-- goes away when neither corresponds. Who should have it is never stored: the worker compares.
CREATE TABLE public.discord_held_roles (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  event_key text NOT NULL DEFAULT public.current_edition()
    REFERENCES public.editions (event_key) ON UPDATE CASCADE,
  -- Not a reference: once the account is unlinked, the role still has to go.
  discord_user_id text NOT NULL,
  user_id integer REFERENCES public.users (id) ON DELETE SET NULL,
  guild_id text NOT NULL,
  role_id text NOT NULL,
  role_name text NOT NULL,
  -- Written before Discord is asked and confirmed after, so a role whose answer was lost is still
  -- taken away one day.
  is_held boolean NOT NULL DEFAULT false,
  is_confirmed boolean NOT NULL DEFAULT false,
  -- The person was not in the server the last time.
  is_outside boolean NOT NULL DEFAULT false,
  attempts integer NOT NULL DEFAULT 0,
  next_try_at timestamptz NOT NULL DEFAULT now(),
  -- While it lasts, only one process talks to Discord about this row.
  leased_until timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (is_held OR NOT is_confirmed),
  UNIQUE (event_key, discord_user_id, guild_id, role_id)
);
CREATE INDEX discord_held_roles_user_id_idx ON public.discord_held_roles (user_id);
CREATE TRIGGER discord_held_roles_edition_write_guard
  BEFORE INSERT OR UPDATE OR DELETE ON public.discord_held_roles
  FOR EACH ROW EXECUTE FUNCTION public.edition_write_guard();

-- What finished editions gave is copied too: it is in the data export of each person (H54).
SELECT set_config('hackos.edition_write_override', 'on', true);

-- The names come from Discord within the hour.
INSERT INTO public.discord_role_pairs (event_key, hackos_role_id, guild_id, role_id, role_name)
SELECT event_key, NULL, guild_id, sponsor_role_id, 'Sponsor'
  FROM public.discord_settings WHERE sponsor_role_id IS NOT NULL
UNION ALL
SELECT s.event_key, r.id, s.guild_id, s.organizer_role_id, r.name
  FROM public.discord_settings s
  JOIN public.roles r ON r.id = ANY (s.organizer_from)
 WHERE s.organizer_role_id IS NOT NULL;

INSERT INTO public.discord_held_roles
  (event_key, discord_user_id, user_id, guild_id, role_id, role_name, is_held, is_confirmed, created_at)
SELECT event_key, discord_user_id, user_id, guild_id, role_id,
       CASE kind WHEN 'sponsor' THEN 'Sponsor' ELSE 'Organizer' END, true, is_confirmed, created_at
  FROM public.discord_given_roles WHERE role_id IS NOT NULL
ON CONFLICT DO NOTHING;

SELECT set_config('hackos.edition_write_override', '', true);
