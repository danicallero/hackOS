-- H46, H54, #2163 (DELTA vs plan/schema-boceto.dbml): nothing reads `enterprise_judges`, but its rows
-- would still stop the deletion of an account or a company once account removal no longer cleans it.
-- The table itself is dropped in the release after this one.

-- Give up instead of queueing requests behind a long transaction; the deploy can be repeated.
SET LOCAL lock_timeout = '10s';

ALTER TABLE public.enterprise_judges
  DROP CONSTRAINT enterprise_judges_enterprise_id_fkey,
  DROP CONSTRAINT enterprise_judges_user_id_fkey,
  DROP CONSTRAINT enterprise_judges_added_by_fkey,
  ADD CONSTRAINT enterprise_judges_enterprise_id_fkey
    FOREIGN KEY (enterprise_id) REFERENCES public.enterprises(id) ON DELETE CASCADE,
  ADD CONSTRAINT enterprise_judges_user_id_fkey
    FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE,
  ADD CONSTRAINT enterprise_judges_added_by_fkey
    FOREIGN KEY (added_by) REFERENCES public.users(id) ON DELETE SET NULL;
