-- DELTA(H53): campaign deliveries (#1420) are not in plan/schema-boceto.dbml.
-- `status` says only whether what goes out is approved. Scheduling and sending are other records
-- that will point at the delivery (docs/campaigns.md § What later parts add).
CREATE TABLE public.campaign_deliveries (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  event_key text NOT NULL DEFAULT public.current_edition()
    REFERENCES public.editions (event_key) ON UPDATE CASCADE,
  campaign_id integer NOT NULL REFERENCES public.campaigns (id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('email', 'social')),
  name text NOT NULL CHECK (length(btrim(name)) > 0),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'approved', 'canceled')),
  -- Raised by every change, so nobody edits or approves over something they have not seen.
  revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
  created_by integer REFERENCES public.users (id) ON DELETE SET NULL,
  -- Null in an approved delivery once the approver's account is removed (H54).
  approved_by integer REFERENCES public.users (id) ON DELETE SET NULL,
  approved_at timestamptz,
  -- H60: the approver confirmed that it tells a result that was not public.
  approved_unpublished_result boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, campaign_id),
  CONSTRAINT campaign_deliveries_approval_has_a_date
    CHECK ((status = 'approved') = (approved_at IS NOT NULL)),
  CONSTRAINT campaign_deliveries_approver_needs_approval
    CHECK (approved_by IS NULL OR status = 'approved'),
  CONSTRAINT campaign_deliveries_confirmation_needs_approval
    CHECK (status = 'approved' OR NOT approved_unpublished_result)
);
CREATE INDEX campaign_deliveries_campaign_order_idx
  ON public.campaign_deliveries (campaign_id, id DESC);
CREATE INDEX campaign_deliveries_created_by_idx ON public.campaign_deliveries (created_by);
CREATE INDEX campaign_deliveries_approved_by_idx ON public.campaign_deliveries (approved_by);
CREATE TRIGGER campaign_deliveries_edition_inherit BEFORE INSERT ON public.campaign_deliveries
  FOR EACH ROW EXECUTE FUNCTION public.edition_inherit_from_parent('campaigns', 'campaign_id');
CREATE TRIGGER campaign_deliveries_edition_write_guard
  BEFORE INSERT OR UPDATE OR DELETE ON public.campaign_deliveries
  FOR EACH ROW EXECUTE FUNCTION public.edition_write_guard();
CREATE TRIGGER campaign_deliveries_set_updated_at BEFORE UPDATE ON public.campaign_deliveries
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.campaign_assets
  ADD CONSTRAINT campaign_assets_id_campaign_id_key UNIQUE (id, campaign_id);

-- The files of a delivery, in order. `version_id` is what a rendered file was made from, and
-- null for an uploaded one.
CREATE TABLE public.campaign_delivery_items (
  delivery_id integer NOT NULL,
  position integer NOT NULL CHECK (position > 0),
  event_key text NOT NULL DEFAULT public.current_edition()
    REFERENCES public.editions (event_key) ON UPDATE CASCADE,
  -- Also makes a removed campaign take its items before its files, which they hold.
  campaign_id integer NOT NULL REFERENCES public.campaigns (id) ON DELETE CASCADE,
  asset_id integer NOT NULL,
  version_id integer REFERENCES public.campaign_piece_versions (id),
  PRIMARY KEY (delivery_id, position),
  UNIQUE (delivery_id, asset_id),
  FOREIGN KEY (delivery_id, campaign_id)
    REFERENCES public.campaign_deliveries (id, campaign_id) ON DELETE CASCADE,
  -- Without a delete action on purpose: a pinned file cannot disappear.
  FOREIGN KEY (asset_id, campaign_id) REFERENCES public.campaign_assets (id, campaign_id)
);
CREATE INDEX campaign_delivery_items_asset_idx ON public.campaign_delivery_items (asset_id);
CREATE INDEX campaign_delivery_items_version_idx ON public.campaign_delivery_items (version_id);
CREATE INDEX campaign_delivery_items_campaign_idx ON public.campaign_delivery_items (campaign_id);
CREATE TRIGGER campaign_delivery_items_edition_inherit
  BEFORE INSERT ON public.campaign_delivery_items
  FOR EACH ROW EXECUTE FUNCTION public.edition_inherit_from_parent(
    'campaign_deliveries', 'delivery_id');
CREATE TRIGGER campaign_delivery_items_edition_write_guard
  BEFORE INSERT OR UPDATE OR DELETE ON public.campaign_delivery_items
  FOR EACH ROW EXECUTE FUNCTION public.edition_write_guard();

-- What was approved only changes by losing the approval first. An account's removal (H54) can
-- always clear who created or approved it.
CREATE FUNCTION public.campaign_delivery_guard() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  IF (NEW.id, NEW.campaign_id, NEW.kind, NEW.created_at)
     IS DISTINCT FROM (OLD.id, OLD.campaign_id, OLD.kind, OLD.created_at) THEN
    RAISE EXCEPTION 'a campaign delivery keeps its campaign and kind' USING ERRCODE = '55006';
  END IF;
  IF OLD.status <> 'draft' AND NEW.status = OLD.status
     AND ((NEW.name, NEW.revision, NEW.approved_at, NEW.approved_unpublished_result)
            IS DISTINCT FROM
            (OLD.name, OLD.revision, OLD.approved_at, OLD.approved_unpublished_result)
          OR (NEW.approved_by IS NOT NULL AND NEW.approved_by IS DISTINCT FROM OLD.approved_by))
  THEN
    RAISE EXCEPTION 'an approved or canceled campaign delivery is immutable'
      USING ERRCODE = '55006';
  END IF;
  IF OLD.status = 'canceled' AND NEW.status <> 'canceled' THEN
    RAISE EXCEPTION 'a canceled campaign delivery is final' USING ERRCODE = '55006';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER campaign_deliveries_guard BEFORE UPDATE ON public.campaign_deliveries
  FOR EACH ROW EXECUTE FUNCTION public.campaign_delivery_guard();

CREATE FUNCTION public.campaign_delivery_item_guard() RETURNS trigger
  LANGUAGE plpgsql AS $$
DECLARE
  delivery_status text;
BEGIN
  -- Finds nothing while the campaign itself is being deleted.
  SELECT d.status INTO delivery_status
    FROM public.campaign_deliveries d JOIN public.campaigns c ON c.id = d.campaign_id
   WHERE d.id = COALESCE(NEW.delivery_id, OLD.delivery_id);
  IF TG_OP = 'UPDATE' OR delivery_status = 'approved'
     OR (TG_OP = 'INSERT' AND delivery_status = 'canceled') THEN
    RAISE EXCEPTION 'the items of a campaign delivery are immutable' USING ERRCODE = '55006';
  END IF;
  RETURN COALESCE(NEW, OLD);
END $$;
CREATE TRIGGER campaign_delivery_items_guard BEFORE INSERT OR DELETE
  OR UPDATE OF delivery_id, position, campaign_id, asset_id, version_id
  ON public.campaign_delivery_items
  FOR EACH ROW EXECUTE FUNCTION public.campaign_delivery_item_guard();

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
    'campaigns:write'::text, 'campaigns:render'::text, 'campaigns:approve'::text])));

-- H8: approving is the last word on what the organization says in public, so by default it is
-- only the Event Director's; the permissions UI can change it.
INSERT INTO public.role_capabilities (role_id, capability, state)
SELECT r.id, 'campaigns:approve', 'allow'::public.permission_state
  FROM public.roles r
 WHERE r.seed_key = 'event-director' AND r.is_seeded AND r.deleted_at IS NULL
ON CONFLICT DO NOTHING;

-- Seeded-role reset keeps the same defaults.
UPDATE public.role_seed_defaults d
   SET capabilities = d.capabilities || '{"campaigns:approve": "allow"}'::jsonb
  FROM public.roles r
 WHERE r.id = d.role_id AND r.seed_key = 'event-director' AND r.is_seeded AND r.deleted_at IS NULL;
