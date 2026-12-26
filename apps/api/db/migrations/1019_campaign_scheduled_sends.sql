-- DELTA(H52, H53): scheduled campaign sends (#1420) are not in plan/schema-boceto.dbml.
-- When an approved email goes out by itself. One row per schedule, and the last one is what counts.
CREATE TABLE public.campaign_scheduled_sends (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  event_key text NOT NULL DEFAULT public.current_edition()
    REFERENCES public.editions (event_key) ON UPDATE CASCADE,
  delivery_id integer NOT NULL REFERENCES public.campaign_deliveries (id) ON DELETE CASCADE,
  -- The approved one. The delivery cannot change while it is scheduled.
  revision integer NOT NULL CHECK (revision > 0),
  status text NOT NULL DEFAULT 'scheduled'
    CHECK (status IN ('scheduled', 'started', 'failed', 'canceled')),
  send_at timestamptz NOT NULL,
  -- The zone the person chose the time in, only to show it again: the instant is `send_at`.
  time_zone text NOT NULL,
  -- How many people the person expected to reach, to notice a surprise when it starts.
  confirmed_recipients integer NOT NULL CHECK (confirmed_recipients > 0),
  -- Why it did not start.
  error text,
  -- Whoever decided this time and answers for it. Null once the account is removed (H54).
  scheduled_by integer REFERENCES public.users (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  CONSTRAINT campaign_scheduled_sends_failure_has_a_reason
    CHECK (CASE status WHEN 'failed' THEN error IS NOT NULL WHEN 'canceled' THEN true
           ELSE error IS NULL END),
  CONSTRAINT campaign_scheduled_sends_end_has_a_date
    CHECK ((status = 'scheduled') = (finished_at IS NULL))
);
CREATE UNIQUE INDEX campaign_scheduled_sends_one_alive_idx
  ON public.campaign_scheduled_sends (delivery_id) WHERE status IN ('scheduled', 'started');
CREATE INDEX campaign_scheduled_sends_delivery_order_idx
  ON public.campaign_scheduled_sends (delivery_id, id DESC);
CREATE INDEX campaign_scheduled_sends_due_idx
  ON public.campaign_scheduled_sends (send_at) WHERE status = 'scheduled';
CREATE INDEX campaign_scheduled_sends_scheduled_by_idx
  ON public.campaign_scheduled_sends (scheduled_by);
CREATE TRIGGER campaign_scheduled_sends_edition_inherit
  BEFORE INSERT ON public.campaign_scheduled_sends
  FOR EACH ROW EXECUTE FUNCTION public.edition_inherit_from_parent(
    'campaign_deliveries', 'delivery_id');
CREATE TRIGGER campaign_scheduled_sends_edition_write_guard
  BEFORE INSERT OR UPDATE OR DELETE ON public.campaign_scheduled_sends
  FOR EACH ROW EXECUTE FUNCTION public.edition_write_guard();
CREATE TRIGGER campaign_scheduled_sends_set_updated_at
  BEFORE UPDATE ON public.campaign_scheduled_sends
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Whatever the code does, a schedule that ended never comes back.
CREATE FUNCTION public.campaign_scheduled_send_guard() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  IF (NEW.delivery_id, NEW.revision) IS DISTINCT FROM (OLD.delivery_id, OLD.revision) THEN
    RAISE EXCEPTION 'a scheduled campaign send keeps its delivery' USING ERRCODE = '55006';
  END IF;
  IF OLD.status <> 'scheduled'
     AND (NEW.status, NEW.send_at, NEW.time_zone, NEW.confirmed_recipients, NEW.error)
         IS DISTINCT FROM
         (OLD.status, OLD.send_at, OLD.time_zone, OLD.confirmed_recipients, OLD.error) THEN
    RAISE EXCEPTION 'a scheduled campaign send that ended is fixed' USING ERRCODE = '55006';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER campaign_scheduled_sends_guard BEFORE UPDATE ON public.campaign_scheduled_sends
  FOR EACH ROW EXECUTE FUNCTION public.campaign_scheduled_send_guard();
