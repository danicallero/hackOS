-- DELTA(H53): what a social delivery says and where (#1420) is not in plan/schema-boceto.dbml.
-- One row per delivery: a delivery is one post on one channel, so each one is approved, retried
-- and fails alone. Its files are `campaign_delivery_items`, in the same order.
CREATE TABLE public.campaign_delivery_posts (
  delivery_id integer PRIMARY KEY
    REFERENCES public.campaign_deliveries (id) ON DELETE CASCADE,
  event_key text NOT NULL DEFAULT public.current_edition()
    REFERENCES public.editions (event_key) ON UPDATE CASCADE,
  -- The provider's id. The network and the name are kept to check and show the post while the
  -- provider does not answer.
  channel_id text NOT NULL CHECK (length(channel_id) BETWEEN 1 AND 200),
  network text NOT NULL CHECK (network IN ('instagram', 'linkedin', 'x')),
  channel_name text NOT NULL,
  placement text NOT NULL CHECK (placement IN ('feed', 'story', 'reel')),
  language text NOT NULL CHECK (language IN ('es', 'gl', 'en')),
  text text NOT NULL CHECK (length(text) <= 3000)
);
CREATE TRIGGER campaign_delivery_posts_edition_inherit
  BEFORE INSERT ON public.campaign_delivery_posts
  FOR EACH ROW EXECUTE FUNCTION public.edition_inherit_from_parent(
    'campaign_deliveries', 'delivery_id');
CREATE TRIGGER campaign_delivery_posts_edition_write_guard
  BEFORE INSERT OR UPDATE OR DELETE ON public.campaign_delivery_posts
  FOR EACH ROW EXECUTE FUNCTION public.edition_write_guard();
-- The same guard as the items: never updated, and fixed while the delivery is approved.
CREATE TRIGGER campaign_delivery_posts_guard BEFORE INSERT OR DELETE
  OR UPDATE OF delivery_id, channel_id, network, channel_name, placement, language, text
  ON public.campaign_delivery_posts
  FOR EACH ROW EXECUTE FUNCTION public.campaign_delivery_item_guard();

ALTER TABLE public.campaign_delivery_items
  ADD COLUMN alt_text text CHECK (length(alt_text) BETWEEN 1 AND 1000);
DROP TRIGGER campaign_delivery_items_guard ON public.campaign_delivery_items;
CREATE TRIGGER campaign_delivery_items_guard BEFORE INSERT OR DELETE
  OR UPDATE OF delivery_id, position, campaign_id, asset_id, version_id, alt_text
  ON public.campaign_delivery_items
  FOR EACH ROW EXECUTE FUNCTION public.campaign_delivery_item_guard();

-- The kind of a delivery never changes, so checking it once is enough.
CREATE FUNCTION public.campaign_delivery_social_guard() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.campaign_deliveries d
                  WHERE d.id = NEW.delivery_id AND d.kind = 'social') THEN
    RAISE EXCEPTION 'only a social delivery has a post' USING ERRCODE = '55006';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER campaign_delivery_posts_social_guard BEFORE INSERT ON public.campaign_delivery_posts
  FOR EACH ROW EXECUTE FUNCTION public.campaign_delivery_social_guard();
CREATE TRIGGER campaign_delivery_items_social_guard BEFORE INSERT ON public.campaign_delivery_items
  FOR EACH ROW WHEN (NEW.alt_text IS NOT NULL)
  EXECUTE FUNCTION public.campaign_delivery_social_guard();

-- H54: a photo or a phone video can say where it was taken. The API answers false only for what
-- it has cleaned or looked into; true, for an upload, means it cannot go out.
ALTER TABLE public.campaign_assets
  ADD COLUMN may_carry_location boolean NOT NULL DEFAULT true;
