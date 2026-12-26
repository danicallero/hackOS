-- DELTA(H53): campaign pieces and their versions (#1420) are not in plan/schema-boceto.dbml.
CREATE TABLE public.campaign_pieces (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  event_key text NOT NULL DEFAULT public.current_edition()
    REFERENCES public.editions (event_key) ON UPDATE CASCADE,
  campaign_id integer NOT NULL REFERENCES public.campaigns (id) ON DELETE CASCADE,
  name text NOT NULL CHECK (length(btrim(name)) > 0),
  template_id text NOT NULL,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
  latest_version integer NOT NULL DEFAULT 1 CHECK (latest_version > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, template_id)
);
CREATE INDEX campaign_pieces_campaign_order_idx
  ON public.campaign_pieces (campaign_id, created_at DESC, id DESC);
CREATE TRIGGER campaign_pieces_edition_inherit BEFORE INSERT ON public.campaign_pieces
  FOR EACH ROW EXECUTE FUNCTION public.edition_inherit_from_parent('campaigns', 'campaign_id');
CREATE TRIGGER campaign_pieces_edition_write_guard
  BEFORE INSERT OR UPDATE OR DELETE ON public.campaign_pieces
  FOR EACH ROW EXECUTE FUNCTION public.edition_write_guard();
CREATE TRIGGER campaign_pieces_set_updated_at BEFORE UPDATE ON public.campaign_pieces
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.campaign_piece_versions (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  event_key text NOT NULL DEFAULT public.current_edition()
    REFERENCES public.editions (event_key) ON UPDATE CASCADE,
  piece_id integer NOT NULL,
  number integer NOT NULL CHECK (number > 0),
  template_id text NOT NULL,
  template_version integer NOT NULL CHECK (template_version > 0),
  content jsonb NOT NULL CHECK (jsonb_typeof(content) = 'object'),
  created_by integer REFERENCES public.users (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (piece_id, number),
  -- Every version of a piece is written for the piece's template.
  FOREIGN KEY (piece_id, template_id)
    REFERENCES public.campaign_pieces (id, template_id) ON DELETE CASCADE
);
CREATE INDEX campaign_piece_versions_created_by_idx ON public.campaign_piece_versions (created_by);
CREATE TRIGGER campaign_piece_versions_edition_inherit
  BEFORE INSERT ON public.campaign_piece_versions
  FOR EACH ROW EXECUTE FUNCTION public.edition_inherit_from_parent('campaign_pieces', 'piece_id');
CREATE TRIGGER campaign_piece_versions_edition_write_guard
  BEFORE INSERT OR UPDATE OR DELETE ON public.campaign_piece_versions
  FOR EACH ROW EXECUTE FUNCTION public.edition_write_guard();

-- Deliveries and renders point at a version. Only its author (H54) and a renamed edition can change.
CREATE FUNCTION public.campaign_piece_version_immutable() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'campaign piece versions are immutable' USING ERRCODE = '55006';
END $$;
CREATE TRIGGER campaign_piece_versions_immutable
  BEFORE UPDATE OF id, piece_id, number, template_id, template_version, content, created_at
  ON public.campaign_piece_versions
  FOR EACH ROW EXECUTE FUNCTION public.campaign_piece_version_immutable();
