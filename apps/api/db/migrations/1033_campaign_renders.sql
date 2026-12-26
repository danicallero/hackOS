-- DELTA(H53): renders of campaign pieces (#1420) are not in plan/schema-boceto.dbml.
-- One row is one file asked for, and also the job a worker leases to make it.
CREATE TABLE public.campaign_renders (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  event_key text NOT NULL DEFAULT public.current_edition()
    REFERENCES public.editions (event_key) ON UPDATE CASCADE,
  campaign_id integer NOT NULL REFERENCES public.campaigns (id) ON DELETE CASCADE,
  version_id integer NOT NULL
    REFERENCES public.campaign_piece_versions (id) ON DELETE CASCADE,
  language text NOT NULL CHECK (language IN ('es', 'gl', 'en')),
  format text NOT NULL,
  output text NOT NULL CHECK (output IN ('png', 'mp4')),
  status text NOT NULL DEFAULT 'queued'
    CHECK (status IN ('queued', 'running', 'succeeded', 'failed', 'canceled')),
  progress smallint NOT NULL DEFAULT 0 CHECK (progress BETWEEN 0 AND 100),
  -- Tries that broke. Waiting for a busy or stopped render worker is not one.
  attempts smallint NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  -- Whoever holds the token is the only one that may write the outcome.
  lease_token uuid,
  leased_until timestamptz,
  error text,
  asset_id integer UNIQUE REFERENCES public.campaign_assets (id) ON DELETE SET NULL,
  -- Brand files with their hashes and engine version: what made this file besides its version.
  made_with jsonb,
  created_by integer REFERENCES public.users (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  started_at timestamptz,
  finished_at timestamptz,
  CONSTRAINT campaign_renders_lease_has_an_end
    CHECK ((lease_token IS NULL) = (leased_until IS NULL)),
  CONSTRAINT campaign_renders_running_is_leased
    CHECK (status <> 'running' OR lease_token IS NOT NULL),
  CONSTRAINT campaign_renders_final_is_finished
    CHECK ((status IN ('queued', 'running')) = (finished_at IS NULL)),
  CONSTRAINT campaign_renders_final_is_free
    CHECK (status IN ('queued', 'running') OR lease_token IS NULL),
  CONSTRAINT campaign_renders_file_needs_success
    CHECK (asset_id IS NULL OR status = 'succeeded')
);
-- Asking twice for the same file while it is pending gives the same render.
CREATE UNIQUE INDEX campaign_renders_one_pending
  ON public.campaign_renders (version_id, language, format, output)
  WHERE status IN ('queued', 'running');
CREATE INDEX campaign_renders_version_idx ON public.campaign_renders (version_id);
CREATE INDEX campaign_renders_campaign_order_idx
  ON public.campaign_renders (campaign_id, id DESC);
CREATE INDEX campaign_renders_pending_idx
  ON public.campaign_renders (id) WHERE status IN ('queued', 'running');
-- Fair turns: when each person was last served.
CREATE INDEX campaign_renders_created_by_idx
  ON public.campaign_renders (created_by, started_at DESC);
CREATE TRIGGER campaign_renders_edition_inherit BEFORE INSERT ON public.campaign_renders
  FOR EACH ROW EXECUTE FUNCTION public.edition_inherit_from_parent('campaigns', 'campaign_id');
CREATE TRIGGER campaign_renders_edition_write_guard
  BEFORE INSERT OR UPDATE OR DELETE ON public.campaign_renders
  FOR EACH ROW EXECUTE FUNCTION public.edition_write_guard();

-- H8 capability catalogue.
ALTER TABLE public.role_capabilities DROP CONSTRAINT role_capabilities_known_catalogue;
ALTER TABLE public.role_capabilities
  ADD CONSTRAINT role_capabilities_known_catalogue CHECK ((capability = ANY (ARRAY[
    '*'::text, 'users:read'::text, 'users:write'::text, 'permissions:manage'::text,
    'invites:manage'::text, 'applications:manage'::text, 'applications:review'::text,
    'applications:decide'::text, 'applications:confirm-override'::text,
    'applications:edit-response'::text, 'statistics:manage'::text, 'projects:read'::text,
    'projects:import'::text, 'projects:edit'::text, 'accredit:scan'::text,
    'presence:scan'::text, 'activity:scan'::text, 'logistics:stats'::text,
    'intolerances:manage'::text, 'meal-plans:export'::text, 'meal-plans:manage'::text,
    'queue:status'::text, 'queue:operate'::text, 'queue:admin'::text, 'judge:panel'::text,
    'judging:export'::text, 'sponsors:manage'::text, 'challenges:manage'::text,
    'schedule:read'::text, 'schedule:manage'::text, 'announcements:manage'::text,
    'tv:control'::text, 'notifications:send'::text, 'audit:read'::text, 'exports:run'::text,
    'event:manage'::text, 'venue:manage'::text, 'wallet:manage'::text,
    'presence:manage'::text, 'helpdesk:offer'::text, 'helpdesk:request'::text,
    'helpdesk:coverage'::text, 'helpdesk:manage'::text, 'campaigns:read'::text,
    'campaigns:write'::text, 'campaigns:render'::text])));

-- H8: the seeded roles that prepare communication; the permissions UI can change them.
INSERT INTO public.role_capabilities (role_id, capability, state)
SELECT r.id, c.capability, 'allow'::public.permission_state
  FROM public.roles r
 CROSS JOIN (VALUES ('campaigns:render')) AS c(capability)
 WHERE r.seed_key IN ('event-director', 'hacker-experience') AND r.is_seeded AND r.deleted_at IS NULL
ON CONFLICT DO NOTHING;

-- Seeded-role reset keeps the same defaults.
UPDATE public.role_seed_defaults d
   SET capabilities = d.capabilities
       || '{"campaigns:render": "allow"}'::jsonb
  FROM public.roles r
 WHERE r.id = d.role_id AND r.seed_key IN ('event-director', 'hacker-experience')
   AND r.is_seeded AND r.deleted_at IS NULL;
