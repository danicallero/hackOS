-- #2207, H44: a company that approves a post about it before it goes out. The row is the request, and
-- while it is not approved the post cannot be approved or published.
CREATE TABLE public.campaign_company_reviews (
  delivery_id integer NOT NULL REFERENCES public.campaign_deliveries (id) ON DELETE CASCADE,
  enterprise_id integer NOT NULL REFERENCES public.enterprises (id) ON DELETE CASCADE,
  event_key text NOT NULL DEFAULT public.current_edition()
    REFERENCES public.editions (event_key) ON UPDATE CASCADE,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'changes_requested')),
  comment text CHECK (length(btrim(comment)) BETWEEN 1 AND 1000),
  -- Null once their account is removed (H54).
  requested_by integer REFERENCES public.users (id) ON DELETE SET NULL,
  requested_at timestamptz NOT NULL DEFAULT now(),
  decided_by integer REFERENCES public.users (id) ON DELETE SET NULL,
  decided_at timestamptz,
  PRIMARY KEY (delivery_id, enterprise_id),
  CONSTRAINT campaign_company_reviews_decision_has_a_date
    CHECK ((status = 'pending') = (decided_at IS NULL)),
  CONSTRAINT campaign_company_reviews_decider_needs_decision
    CHECK (decided_by IS NULL OR status <> 'pending'),
  CONSTRAINT campaign_company_reviews_changes_are_said
    CHECK ((status = 'changes_requested') = (comment IS NOT NULL))
);
CREATE INDEX campaign_company_reviews_enterprise_idx
  ON public.campaign_company_reviews (enterprise_id);
CREATE INDEX campaign_company_reviews_requested_by_idx
  ON public.campaign_company_reviews (requested_by);
CREATE INDEX campaign_company_reviews_decided_by_idx
  ON public.campaign_company_reviews (decided_by);
CREATE TRIGGER campaign_company_reviews_edition_inherit
  BEFORE INSERT ON public.campaign_company_reviews
  FOR EACH ROW EXECUTE FUNCTION public.edition_inherit_from_parent(
    'campaign_deliveries', 'delivery_id');
CREATE TRIGGER campaign_company_reviews_edition_write_guard
  BEFORE INSERT OR UPDATE OR DELETE ON public.campaign_company_reviews
  FOR EACH ROW EXECUTE FUNCTION public.edition_write_guard();
