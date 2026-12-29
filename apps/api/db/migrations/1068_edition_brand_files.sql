-- DELTA(H53): the brand files of an edition (#2138) are not in plan/schema-boceto.dbml.
-- One row per slot of packages/shared/src/brand.ts that the edition has filled.
CREATE TABLE public.edition_brand_files (
  event_key text NOT NULL DEFAULT public.current_edition()
    REFERENCES public.editions (event_key) ON UPDATE CASCADE,
  slot text NOT NULL CHECK (slot ~ '^[a-z]+[.][A-Za-z0-9-]+$'),
  mime_type text NOT NULL CHECK (mime_type IN ('image/png', 'image/svg+xml')),
  size_bytes integer NOT NULL CHECK (size_bytes > 0),
  -- An SVG measures its view box, which can have decimals.
  width double precision NOT NULL CHECK (width > 0),
  height double precision NOT NULL CHECK (height > 0),
  sha256 text NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
  storage_key text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (event_key, slot)
);
CREATE TRIGGER edition_brand_files_edition_write_guard
  BEFORE INSERT OR UPDATE OR DELETE ON public.edition_brand_files
  FOR EACH ROW EXECUTE FUNCTION public.edition_write_guard();
CREATE TRIGGER edition_brand_files_set_updated_at BEFORE UPDATE ON public.edition_brand_files
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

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
    'campaigns:write'::text, 'campaigns:render'::text, 'campaigns:approve'::text,
    'campaigns:send'::text, 'campaigns:past-editions'::text, 'brand:manage'::text])));

-- H8: whoever directs the event keeps every permission of its settings; the permissions UI can change it.
INSERT INTO public.role_capabilities (role_id, capability, state)
SELECT id, 'brand:manage', 'allow'::public.permission_state
  FROM public.roles WHERE seed_key = 'event-director' AND is_seeded AND deleted_at IS NULL
ON CONFLICT DO NOTHING;

-- Seeded-role reset keeps the same defaults.
UPDATE public.role_seed_defaults d
   SET capabilities = d.capabilities || '{"brand:manage": "allow"}'::jsonb
  FROM public.roles r
 WHERE r.id = d.role_id AND r.seed_key = 'event-director'
   AND r.is_seeded AND r.deleted_at IS NULL;
