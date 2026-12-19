-- DELTA(H43, H46): plan/schema-boceto.dbml has no cap on how many
-- representatives a company has. The organisation sets one per company (null
-- means unlimited); it only bounds links that the company's own
-- representatives create, so the column below records who issued each link.
-- Lowering the cap never removes existing representatives.
ALTER TABLE public.enterprises
  ADD COLUMN representative_limit integer
    CHECK (representative_limit IS NULL OR representative_limit > 0);

ALTER TABLE public.user_invite_links
  ADD COLUMN created_by_representative boolean NOT NULL DEFAULT false;
