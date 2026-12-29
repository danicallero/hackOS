-- DELTA(H51, H52, H53): campaign sends (#1420) are not in plan/schema-boceto.dbml.
-- Who an email delivery is for: the filters, never a list of people. No row, nobody chosen yet.
CREATE TABLE public.campaign_delivery_audiences (
  delivery_id integer PRIMARY KEY,
  event_key text NOT NULL DEFAULT public.current_edition()
    REFERENCES public.editions (event_key) ON UPDATE CASCADE,
  -- Only so that the foreign key refuses an audience in a social delivery.
  kind text NOT NULL DEFAULT 'email' CHECK (kind = 'email'),
  audience jsonb NOT NULL CHECK (jsonb_typeof(audience) = 'object'),
  FOREIGN KEY (delivery_id, kind)
    REFERENCES public.campaign_deliveries (id, kind) ON DELETE CASCADE
);
CREATE TRIGGER campaign_delivery_audiences_edition_inherit
  BEFORE INSERT ON public.campaign_delivery_audiences
  FOR EACH ROW EXECUTE FUNCTION public.edition_inherit_from_parent(
    'campaign_deliveries', 'delivery_id');
CREATE TRIGGER campaign_delivery_audiences_edition_write_guard
  BEFORE INSERT OR UPDATE OR DELETE ON public.campaign_delivery_audiences
  FOR EACH ROW EXECUTE FUNCTION public.edition_write_guard();
-- The same guard as the items: never updated, and fixed while the delivery is approved.
CREATE TRIGGER campaign_delivery_audiences_guard BEFORE INSERT OR DELETE
  OR UPDATE OF delivery_id, kind, audience
  ON public.campaign_delivery_audiences
  FOR EACH ROW EXECUTE FUNCTION public.campaign_delivery_item_guard();

CREATE TABLE public.campaign_sends (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  event_key text NOT NULL DEFAULT public.current_edition()
    REFERENCES public.editions (event_key) ON UPDATE CASCADE,
  -- Unique: a delivery is sent at most once, whatever is retried.
  delivery_id integer NOT NULL UNIQUE
    REFERENCES public.campaign_deliveries (id) ON DELETE CASCADE,
  revision integer NOT NULL CHECK (revision > 0),
  -- People of the audience left out from the start, by reason. Only numbers.
  left_out jsonb NOT NULL CHECK (jsonb_typeof(left_out) = 'object'),
  created_by integer REFERENCES public.users (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  stopped_at timestamptz,
  stop_reason text
    CHECK (stop_reason IN ('requested', 'campaign_archived', 'edition_closed', 'not_public')),
  CONSTRAINT campaign_sends_stop_has_a_reason
    CHECK ((stopped_at IS NULL) = (stop_reason IS NULL))
);
CREATE INDEX campaign_sends_created_by_idx ON public.campaign_sends (created_by);
CREATE TRIGGER campaign_sends_edition_inherit BEFORE INSERT ON public.campaign_sends
  FOR EACH ROW EXECUTE FUNCTION public.edition_inherit_from_parent(
    'campaign_deliveries', 'delivery_id');
CREATE TRIGGER campaign_sends_edition_write_guard
  BEFORE INSERT OR UPDATE OR DELETE ON public.campaign_sends
  FOR EACH ROW EXECUTE FUNCTION public.edition_write_guard();

-- Who was going to receive it, frozen when the send started. No name and no address: both are
-- read from the account right before its message leaves.
CREATE TABLE public.campaign_send_recipients (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  event_key text NOT NULL DEFAULT public.current_edition()
    REFERENCES public.editions (event_key) ON UPDATE CASCADE,
  send_id integer NOT NULL REFERENCES public.campaign_sends (id) ON DELETE CASCADE,
  -- Null once the account is removed (H54); the row stays for the counts.
  user_id integer REFERENCES public.users (id) ON DELETE SET NULL,
  -- `sending` is the moment the relay has the message; whoever finds it there never sends again.
  status text NOT NULL DEFAULT 'waiting'
    CHECK (status IN ('waiting', 'sending', 'accepted', 'unconfirmed', 'failed', 'left_out')),
  reason text,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (send_id, user_id),
  CONSTRAINT campaign_send_recipients_left_out_has_a_reason
    CHECK ((status = 'left_out') = (reason IS NOT NULL))
);
CREATE INDEX campaign_send_recipients_user_idx ON public.campaign_send_recipients (user_id);
CREATE TRIGGER campaign_send_recipients_edition_inherit
  BEFORE INSERT ON public.campaign_send_recipients
  FOR EACH ROW EXECUTE FUNCTION public.edition_inherit_from_parent('campaign_sends', 'send_id');
CREATE TRIGGER campaign_send_recipients_edition_write_guard
  BEFORE INSERT OR UPDATE OR DELETE ON public.campaign_send_recipients
  FOR EACH ROW EXECUTE FUNCTION public.edition_write_guard();
CREATE TRIGGER campaign_send_recipients_set_updated_at
  BEFORE UPDATE ON public.campaign_send_recipients
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- H52: thousands of campaign rows can wait for hours. Each lane of the dispatcher reads only its
-- own, so account mail never pays for them.
CREATE INDEX notification_outbox_operational_idx ON public.notification_outbox (id)
  WHERE status = 'queued' AND category <> 'promotional';
CREATE INDEX notification_outbox_promotional_idx ON public.notification_outbox (id)
  WHERE status = 'queued' AND category = 'promotional';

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

-- H8: a send reaches real people and cannot be taken back, so by default it is only the Event
-- Director's; the permissions UI can change it.
INSERT INTO public.role_capabilities (role_id, capability, state)
SELECT r.id, 'campaigns:send', 'allow'::public.permission_state
  FROM public.roles r
 WHERE r.seed_key = 'event-director' AND r.is_seeded AND r.deleted_at IS NULL
ON CONFLICT DO NOTHING;

-- Seeded-role reset keeps the same defaults.
UPDATE public.role_seed_defaults d
   SET capabilities = d.capabilities || '{"campaigns:send": "allow"}'::jsonb
  FROM public.roles r
 WHERE r.id = d.role_id AND r.seed_key = 'event-director' AND r.is_seeded AND r.deleted_at IS NULL;
