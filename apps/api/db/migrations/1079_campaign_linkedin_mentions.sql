-- DELTA(H53): a post on LinkedIn links to the companies and people it names (#1420). On Instagram and
-- X the handle in the text is enough.
ALTER TABLE public.campaign_delivery_posts
  DROP CONSTRAINT campaign_delivery_posts_mentions_in_discord,
  ADD CONSTRAINT campaign_delivery_posts_mentions_by_network
    CHECK (network IN ('discord', 'linkedin') OR mentions = '[]');
