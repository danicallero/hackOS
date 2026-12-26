-- DELTA(H53): campaign images and videos (#1420) are not in plan/schema-boceto.dbml.
-- Uploaded and generated files share this table; `origin` tells them apart.
CREATE TABLE public.campaign_assets (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  event_key text NOT NULL DEFAULT public.current_edition()
    REFERENCES public.editions (event_key) ON UPDATE CASCADE,
  campaign_id integer NOT NULL REFERENCES public.campaigns (id) ON DELETE CASCADE,
  origin text NOT NULL CHECK (origin IN ('uploaded', 'generated')),
  kind text NOT NULL CHECK (kind IN ('image', 'video')),
  mime_type text NOT NULL,
  size_bytes integer NOT NULL CHECK (size_bytes > 0),
  width integer NOT NULL CHECK (width > 0),
  height integer NOT NULL CHECK (height > 0),
  duration_ms integer CHECK (duration_ms > 0),
  sha256 text NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
  file_name text NOT NULL CHECK (length(btrim(file_name)) > 0),
  storage_key text NOT NULL UNIQUE,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
  created_by integer REFERENCES public.users (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT campaign_assets_type_matches_kind CHECK (
    (kind = 'image' AND mime_type IN ('image/png', 'image/jpeg', 'image/webp'))
    OR (kind = 'video' AND mime_type = 'video/mp4')),
  CONSTRAINT campaign_assets_only_videos_last CHECK ((kind = 'video') = (duration_ms IS NOT NULL))
);
CREATE INDEX campaign_assets_campaign_order_idx
  ON public.campaign_assets (campaign_id, created_at DESC, id DESC);
CREATE INDEX campaign_assets_created_by_idx ON public.campaign_assets (created_by);
CREATE TRIGGER campaign_assets_edition_inherit BEFORE INSERT ON public.campaign_assets
  FOR EACH ROW EXECUTE FUNCTION public.edition_inherit_from_parent('campaigns', 'campaign_id');
CREATE TRIGGER campaign_assets_edition_write_guard
  BEFORE INSERT OR UPDATE OR DELETE ON public.campaign_assets
  FOR EACH ROW EXECUTE FUNCTION public.edition_write_guard();
CREATE TRIGGER campaign_assets_set_updated_at BEFORE UPDATE ON public.campaign_assets
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
