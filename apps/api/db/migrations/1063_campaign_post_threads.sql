-- DELTA(H53): a post in a Discord forum has a title and tags (#1420).
ALTER TABLE public.campaign_delivery_posts
  -- Only in a forum, where it can be blank while the post is a draft.
  ADD COLUMN title text CHECK (length(title) <= 100),
  -- [{ id, name }], with the names kept to show them while Discord does not answer.
  ADD COLUMN tags jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(tags) = 'array'),
  ADD CONSTRAINT campaign_delivery_posts_tags_in_forum CHECK (title IS NOT NULL OR tags = '[]');

DROP TRIGGER campaign_delivery_posts_guard ON public.campaign_delivery_posts;
CREATE TRIGGER campaign_delivery_posts_guard BEFORE INSERT OR DELETE
  OR UPDATE OF delivery_id, channel_id, network, channel_name, placement, language, text, title, tags
  ON public.campaign_delivery_posts
  FOR EACH ROW EXECUTE FUNCTION public.campaign_delivery_item_guard();
