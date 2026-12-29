-- DELTA(H53): the brand colors of an edition (#2138) are not in plan/schema-boceto.dbml.
-- One row per color of packages/shared/src/brand-colors.ts that the edition has chosen.
CREATE TABLE public.edition_brand_colors (
  event_key text NOT NULL DEFAULT public.current_edition()
    REFERENCES public.editions (event_key) ON UPDATE CASCADE,
  color text NOT NULL CHECK (color ~ '^[a-z]+$'),
  value text NOT NULL CHECK (value ~ '^#[0-9a-f]{6}$'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (event_key, color)
);
CREATE TRIGGER edition_brand_colors_edition_write_guard
  BEFORE INSERT OR UPDATE OR DELETE ON public.edition_brand_colors
  FOR EACH ROW EXECUTE FUNCTION public.edition_write_guard();
CREATE TRIGGER edition_brand_colors_set_updated_at BEFORE UPDATE ON public.edition_brand_colors
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
