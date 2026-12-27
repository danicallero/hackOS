-- DELTA(H53): the Discord server of each edition (#1420) is not in plan/schema-boceto.dbml.
-- The bot belongs to the deployment and its token never reaches the database. Which of the servers
-- it is in belongs to the event, so each edition chooses its own.
CREATE TABLE public.discord_settings (
  event_key text PRIMARY KEY DEFAULT public.current_edition()
    REFERENCES public.editions (event_key) ON UPDATE CASCADE,
  guild_id text CHECK (guild_id ~ '^[0-9]{15,20}$'),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TRIGGER discord_settings_set_updated_at BEFORE UPDATE ON public.discord_settings
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER discord_settings_edition_write_guard
  BEFORE INSERT OR UPDATE OR DELETE ON public.discord_settings
  FOR EACH ROW EXECUTE FUNCTION public.edition_write_guard();

ALTER TABLE public.campaign_delivery_posts
  DROP CONSTRAINT campaign_delivery_posts_network_check,
  ADD CONSTRAINT campaign_delivery_posts_network_check
    CHECK (network IN ('instagram', 'linkedin', 'x', 'discord'));
