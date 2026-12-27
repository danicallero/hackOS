-- DELTA(H53): campaign publications (#1420) are not in plan/schema-boceto.dbml.
-- One row per attempt to publish a social delivery: docs/campaigns/social-provider.md § Contract.
CREATE TABLE public.campaign_publications (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  event_key text NOT NULL DEFAULT public.current_edition()
    REFERENCES public.editions (event_key) ON UPDATE CASCADE,
  delivery_id integer NOT NULL REFERENCES public.campaign_deliveries (id) ON DELETE CASCADE,
  -- The approved one. The delivery cannot change while this attempt is alive.
  revision integer NOT NULL CHECK (revision > 0),
  status text NOT NULL DEFAULT 'scheduled' CHECK (status IN
    ('scheduled', 'publishing', 'accepted', 'published', 'failed', 'unknown', 'canceled')),
  publish_at timestamptz NOT NULL,
  -- The zone the person chose the time in; null when they asked for it to go out at once.
  time_zone text,
  -- What makes a retry the same post for the provider, which also finds it by this.
  attempt_key uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  -- The exact request, with the provider's reference of each file: a retry repeats it.
  content jsonb CHECK (jsonb_typeof(content) = 'object'),
  -- Saved before calling the provider. From then on, only an answer proves it is not published.
  called_at timestamptz,
  provider_post_id text,
  url text,
  error text,
  -- The provider's words, which may quote the post: never in a log or the audit.
  provider_reason text,
  -- When a worker has something to do with it, or when the one that holds it is taken for dead.
  due_at timestamptz DEFAULT now(),
  lease_token uuid,
  -- Whoever can publish was told once that nobody knows if it is out.
  is_doubt_told boolean NOT NULL DEFAULT false,
  -- A person looked at the network and said how it ended.
  is_declared boolean NOT NULL DEFAULT false,
  created_by integer REFERENCES public.users (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  CONSTRAINT campaign_publications_calls_what_it_saved
    CHECK (called_at IS NULL OR content IS NOT NULL),
  CONSTRAINT campaign_publications_called_or_not CHECK (CASE
    WHEN status IN ('scheduled', 'canceled') THEN called_at IS NULL
    WHEN status IN ('accepted', 'published', 'unknown') THEN called_at IS NOT NULL
    ELSE true END),
  CONSTRAINT campaign_publications_nothing_left_to_do
    CHECK (due_at IS NULL OR status NOT IN ('failed', 'canceled')),
  CONSTRAINT campaign_publications_end_has_a_date
    CHECK ((status IN ('published', 'failed', 'canceled')) = (finished_at IS NOT NULL))
);
-- At most one post per delivery: another attempt needs the last one to be certainly not published.
CREATE UNIQUE INDEX campaign_publications_one_alive_idx
  ON public.campaign_publications (delivery_id) WHERE status NOT IN ('failed', 'canceled');
CREATE INDEX campaign_publications_delivery_order_idx
  ON public.campaign_publications (delivery_id, id DESC);
CREATE INDEX campaign_publications_due_idx
  ON public.campaign_publications (due_at) WHERE due_at IS NOT NULL;
CREATE INDEX campaign_publications_created_by_idx ON public.campaign_publications (created_by);
CREATE TRIGGER campaign_publications_edition_inherit BEFORE INSERT ON public.campaign_publications
  FOR EACH ROW EXECUTE FUNCTION public.edition_inherit_from_parent(
    'campaign_deliveries', 'delivery_id');
CREATE TRIGGER campaign_publications_edition_write_guard
  BEFORE INSERT OR UPDATE OR DELETE ON public.campaign_publications
  FOR EACH ROW EXECUTE FUNCTION public.edition_write_guard();
CREATE TRIGGER campaign_publications_set_updated_at BEFORE UPDATE ON public.campaign_publications
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER campaign_publications_social_guard BEFORE INSERT ON public.campaign_publications
  FOR EACH ROW EXECUTE FUNCTION public.campaign_delivery_social_guard();

-- The states of the contract, whatever the code does: nothing the provider may have goes back to
-- waiting, and a retry cannot say something else.
CREATE FUNCTION public.campaign_publication_guard() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  IF (NEW.delivery_id, NEW.revision, NEW.created_at)
     IS DISTINCT FROM (OLD.delivery_id, OLD.revision, OLD.created_at) THEN
    RAISE EXCEPTION 'a campaign publication keeps its delivery' USING ERRCODE = '55006';
  END IF;
  IF OLD.called_at IS NOT NULL
     AND (NEW.attempt_key, NEW.content, NEW.publish_at, NEW.time_zone)
         IS DISTINCT FROM (OLD.attempt_key, OLD.content, OLD.publish_at, OLD.time_zone) THEN
    RAISE EXCEPTION 'what was sent to the social provider is fixed' USING ERRCODE = '55006';
  END IF;
  IF NEW.status IN ('scheduled', 'publishing') AND NEW.status <> OLD.status
     AND OLD.provider_post_id IS NOT NULL THEN
    RAISE EXCEPTION 'a post the social provider has is never sent again' USING ERRCODE = '55006';
  END IF;
  IF NEW.status <> OLD.status AND (OLD.status || ' ' || NEW.status) NOT IN (
       'scheduled publishing', 'scheduled failed', 'scheduled canceled',
       'publishing scheduled', 'publishing accepted', 'publishing published',
       'publishing failed', 'publishing unknown',
       'accepted published', 'accepted failed', 'accepted unknown',
       'unknown publishing', 'unknown accepted', 'unknown published', 'unknown failed',
       -- The provider can correct a result later.
       'published failed') THEN
    RAISE EXCEPTION 'a campaign publication cannot go from % to %', OLD.status, NEW.status
      USING ERRCODE = '55006';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER campaign_publications_guard BEFORE UPDATE ON public.campaign_publications
  FOR EACH ROW EXECUTE FUNCTION public.campaign_publication_guard();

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
    'campaigns:send'::text])));

-- H8: what goes out reaches real people and cannot be taken back, so by default it is only the
-- Event Director's; the permissions UI can change it. When the permission is already among the
-- defaults, whatever someone decided about it since then stays.
INSERT INTO public.role_capabilities (role_id, capability, state)
SELECT r.id, 'campaigns:send', 'allow'::public.permission_state
  FROM public.roles r
 WHERE r.seed_key = 'event-director' AND r.is_seeded AND r.deleted_at IS NULL
   AND NOT EXISTS (SELECT 1 FROM public.role_seed_defaults d
                    WHERE d.role_id = r.id AND d.capabilities ? 'campaigns:send')
ON CONFLICT DO NOTHING;

-- Seeded-role reset keeps the same defaults.
UPDATE public.role_seed_defaults d
   SET capabilities = d.capabilities || '{"campaigns:send": "allow"}'::jsonb
  FROM public.roles r
 WHERE r.id = d.role_id AND r.seed_key = 'event-director' AND r.is_seeded AND r.deleted_at IS NULL;
