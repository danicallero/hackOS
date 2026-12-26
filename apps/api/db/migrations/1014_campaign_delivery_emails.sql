-- DELTA(H52): what a campaign email says (#1420) is not in plan/schema-boceto.dbml.
ALTER TABLE public.campaign_deliveries
  ADD CONSTRAINT campaign_deliveries_id_kind_key UNIQUE (id, kind);

-- One row per language. A draft can be half written: what is missing is said by `problems`.
CREATE TABLE public.campaign_delivery_emails (
  delivery_id integer NOT NULL,
  language text NOT NULL CHECK (language IN ('es', 'gl', 'en')),
  event_key text NOT NULL DEFAULT public.current_edition()
    REFERENCES public.editions (event_key) ON UPDATE CASCADE,
  -- Only so that the foreign key refuses the content in a social delivery.
  kind text NOT NULL DEFAULT 'email' CHECK (kind = 'email'),
  -- Both end up in one line of the message: a line break could add a header.
  subject text NOT NULL CHECK (length(subject) <= 150 AND subject !~ '[[:cntrl:]]'),
  preheader text CHECK (length(preheader) <= 200 AND preheader !~ '[[:cntrl:]]'),
  format text NOT NULL CHECK (format IN ('markdown', 'html')),
  body text NOT NULL CHECK (length(body) <= 100000),
  PRIMARY KEY (delivery_id, language),
  FOREIGN KEY (delivery_id, kind)
    REFERENCES public.campaign_deliveries (id, kind) ON DELETE CASCADE
);
CREATE TRIGGER campaign_delivery_emails_edition_inherit
  BEFORE INSERT ON public.campaign_delivery_emails
  FOR EACH ROW EXECUTE FUNCTION public.edition_inherit_from_parent(
    'campaign_deliveries', 'delivery_id');
CREATE TRIGGER campaign_delivery_emails_edition_write_guard
  BEFORE INSERT OR UPDATE OR DELETE ON public.campaign_delivery_emails
  FOR EACH ROW EXECUTE FUNCTION public.edition_write_guard();
-- The same guard as the items: never updated, and fixed while the delivery is approved.
CREATE TRIGGER campaign_delivery_emails_guard BEFORE INSERT OR DELETE
  OR UPDATE OF delivery_id, language, kind, subject, preheader, format, body
  ON public.campaign_delivery_emails
  FOR EACH ROW EXECUTE FUNCTION public.campaign_delivery_item_guard();
