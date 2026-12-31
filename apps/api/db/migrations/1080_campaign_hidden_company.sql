-- DELTA(H53): the approver confirmed that it shows a company that was hidden (H45, #2207), as they do
-- with a result that is not public (H60). The previous release leaves it false.
ALTER TABLE public.campaign_deliveries
  ADD COLUMN approved_hidden_company boolean NOT NULL DEFAULT false,
  ADD CONSTRAINT campaign_deliveries_hidden_company_needs_approval
    CHECK (status = 'approved' OR NOT approved_hidden_company);

CREATE FUNCTION public.campaign_delivery_hidden_company_guard() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'an approved campaign delivery is immutable' USING ERRCODE = '55006';
END $$;
CREATE TRIGGER campaign_deliveries_hidden_company_guard
  BEFORE UPDATE ON public.campaign_deliveries FOR EACH ROW
  WHEN (OLD.status = 'approved' AND NEW.status = 'approved'
        AND NEW.approved_hidden_company IS DISTINCT FROM OLD.approved_hidden_company)
  EXECUTE FUNCTION public.campaign_delivery_hidden_company_guard();
