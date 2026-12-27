-- DELTA(H53): communication campaigns (#1420) are not in plan/schema-boceto.dbml.
-- A campaign belongs to one edition; its pieces, assets and deliveries hang from it.
CREATE TABLE public.campaigns (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  event_key text NOT NULL DEFAULT public.current_edition()
    REFERENCES public.editions (event_key) ON UPDATE CASCADE,
  name text NOT NULL CHECK (length(btrim(name)) > 0),
  objective text,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
  created_by integer REFERENCES public.users (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX campaigns_edition_order_idx ON public.campaigns (event_key, created_at DESC, id DESC);
CREATE INDEX campaigns_created_by_idx ON public.campaigns (created_by);
CREATE TRIGGER campaigns_set_updated_at BEFORE UPDATE ON public.campaigns
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER campaigns_edition_write_guard
  BEFORE INSERT OR UPDATE OR DELETE ON public.campaigns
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
    'campaigns:write'::text])));

-- H8: the seeded roles that prepare communication; the permissions UI can change them.
INSERT INTO public.role_capabilities (role_id, capability, state)
SELECT r.id, c.capability, 'allow'::public.permission_state
  FROM public.roles r
 CROSS JOIN (VALUES ('campaigns:read'), ('campaigns:write')) AS c(capability)
 WHERE r.seed_key IN ('event-director', 'hacker-experience') AND r.is_seeded AND r.deleted_at IS NULL
ON CONFLICT DO NOTHING;

-- Seeded-role reset keeps the same defaults.
UPDATE public.role_seed_defaults d
   SET capabilities = d.capabilities
       || '{"campaigns:read": "allow", "campaigns:write": "allow"}'::jsonb
  FROM public.roles r
 WHERE r.id = d.role_id AND r.seed_key IN ('event-director', 'hacker-experience')
   AND r.is_seeded AND r.deleted_at IS NULL;
