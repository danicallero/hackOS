-- DELTA(H53, H55): the design of a campaign piece (#1420) is not in plan/schema-boceto.dbml.
-- A piece of the `design` template is laid out by whoever makes it. The texts and images of its
-- layers stay in `content`, by the id of the layer, so the languages share one design.
ALTER TABLE public.campaign_piece_versions
  ADD COLUMN design jsonb CHECK (jsonb_typeof(design) = 'object'),
  ADD CONSTRAINT campaign_piece_versions_design_template
    CHECK ((template_id = 'design') = (design IS NOT NULL));

DROP TRIGGER campaign_piece_versions_immutable ON public.campaign_piece_versions;
CREATE TRIGGER campaign_piece_versions_immutable
  BEFORE UPDATE OF id, piece_id, number, template_id, template_version, content, design, created_at
  ON public.campaign_piece_versions
  FOR EACH ROW EXECUTE FUNCTION public.campaign_piece_version_immutable();
