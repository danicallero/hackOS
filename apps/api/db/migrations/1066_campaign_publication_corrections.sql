-- DELTA(H53): the text of a post that is already out can be corrected where the network allows it (#1420).
CREATE TABLE public.campaign_publication_corrections (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  event_key text NOT NULL DEFAULT public.current_edition()
    REFERENCES public.editions (event_key) ON UPDATE CASCADE,
  publication_id integer NOT NULL REFERENCES public.campaign_publications (id) ON DELETE CASCADE,
  -- As written. What was sent first stays in `campaign_publications.content`.
  text text NOT NULL,
  -- Null out of a forum.
  title text,
  -- Null while the network is being asked, and false if it did not answer.
  is_confirmed boolean,
  created_by integer REFERENCES public.users (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX campaign_publication_corrections_order_idx
  ON public.campaign_publication_corrections (publication_id, id DESC);
CREATE INDEX campaign_publication_corrections_created_by_idx
  ON public.campaign_publication_corrections (created_by);
CREATE TRIGGER campaign_publication_corrections_edition_inherit
  BEFORE INSERT ON public.campaign_publication_corrections
  FOR EACH ROW EXECUTE FUNCTION public.edition_inherit_from_parent(
    'campaign_publications', 'publication_id');
CREATE TRIGGER campaign_publication_corrections_edition_write_guard
  BEFORE INSERT OR UPDATE OR DELETE ON public.campaign_publication_corrections
  FOR EACH ROW EXECUTE FUNCTION public.edition_write_guard();
