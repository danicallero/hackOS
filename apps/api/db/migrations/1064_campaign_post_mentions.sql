-- DELTA(H53): a post in Discord can notify roles and people (#1420).
ALTER TABLE public.campaign_delivery_posts
  -- [{ kind, id, name }], with the names kept to show them while Discord does not answer.
  ADD COLUMN mentions jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(mentions) = 'array'),
  ADD CONSTRAINT campaign_delivery_posts_mentions_in_discord
    CHECK (network = 'discord' OR mentions = '[]');

DROP TRIGGER campaign_delivery_posts_guard ON public.campaign_delivery_posts;
CREATE TRIGGER campaign_delivery_posts_guard BEFORE INSERT OR DELETE
  OR UPDATE OF delivery_id, channel_id, network, channel_name, placement, language, text, title,
    tags, mentions
  ON public.campaign_delivery_posts
  FOR EACH ROW EXECUTE FUNCTION public.campaign_delivery_item_guard();
