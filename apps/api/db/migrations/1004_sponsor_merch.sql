-- DELTA(H72, H74): edition-scoped sponsor merchandising and its versions.
CREATE TABLE public.sponsor_merch (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  event_key text NOT NULL DEFAULT public.current_edition() REFERENCES public.editions(event_key) ON UPDATE CASCADE,
  enterprise_id integer NOT NULL REFERENCES public.enterprises(id) ON DELETE CASCADE,
  location text NOT NULL CHECK (location IN ('totebag', 'stand')),
  item text NOT NULL CHECK (length(btrim(item)) > 0),
  observations text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX sponsor_merch_enterprise_idx ON public.sponsor_merch (enterprise_id);
CREATE TRIGGER sponsor_merch_inherit_edition BEFORE INSERT OR UPDATE OF enterprise_id ON public.sponsor_merch
  FOR EACH ROW EXECUTE FUNCTION public.edition_inherit_from_parent('enterprises', 'enterprise_id');
CREATE TRIGGER sponsor_merch_write_guard BEFORE INSERT OR UPDATE OR DELETE ON public.sponsor_merch
  FOR EACH ROW EXECUTE FUNCTION public.edition_write_guard();
CREATE TRIGGER sponsor_merch_updated_at BEFORE UPDATE ON public.sponsor_merch
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.sponsor_merch_versions (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  event_key text NOT NULL REFERENCES public.editions(event_key) ON UPDATE CASCADE,
  enterprise_id integer NOT NULL REFERENCES public.enterprises(id) ON DELETE CASCADE,
  merch_id integer NOT NULL,
  editor_id integer REFERENCES public.users(id) ON DELETE SET NULL,
  action text NOT NULL CHECK (action IN ('created', 'updated', 'deleted')),
  snapshot jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX sponsor_merch_versions_record_idx ON public.sponsor_merch_versions (merch_id, id);
CREATE INDEX sponsor_merch_versions_editor_idx ON public.sponsor_merch_versions (editor_id);
CREATE TRIGGER sponsor_merch_versions_write_guard BEFORE INSERT OR UPDATE OR DELETE ON public.sponsor_merch_versions
  FOR EACH ROW EXECUTE FUNCTION public.edition_write_guard();

-- Page keys let other edition-scoped sponsor planning pages reuse instructions.
CREATE TABLE public.sponsor_page_instructions (
  event_key text NOT NULL DEFAULT public.current_edition() REFERENCES public.editions(event_key) ON UPDATE CASCADE,
  page_key text NOT NULL,
  body jsonb NOT NULL DEFAULT '{}'::jsonb,
  PRIMARY KEY (event_key, page_key)
);
CREATE TRIGGER sponsor_page_instructions_write_guard BEFORE INSERT OR UPDATE OR DELETE ON public.sponsor_page_instructions
  FOR EACH ROW EXECUTE FUNCTION public.edition_write_guard();
