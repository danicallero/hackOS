-- H46, #2163 (DELTA vs plan/schema-boceto.dbml): everyone in `sponsors` judges for their company, so
-- the list of outside judges goes. Nothing older than the release that ships 0713 can run after this.

-- Give up instead of queueing requests behind a long transaction; the deploy can be repeated.
SET LOCAL lock_timeout = '10s';

DROP VIEW public.enterprise_judge_links;
DROP TABLE public.enterprise_judges;
