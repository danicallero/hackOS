-- H12, H44, H46, H59, #2045 (DELTA vs plan/schema-boceto.dbml): drops what was kept for the release
-- before 72aa9e4185af. Nothing older can run after this.

-- Give up instead of queueing requests behind a long transaction; the deploy can be repeated.
SET LOCAL lock_timeout = '10s';

DO $$
DECLARE
  found text;
BEGIN
  SELECT string_agg(format('%s (%s rows)', place, n), ', ' ORDER BY place) INTO found
    FROM (
      SELECT 'sponsor_activity_versions' AS place, count(*) AS n
        FROM public.sponsor_activity_versions
      UNION ALL
      SELECT 'enterprise_invite_links', count(*) FROM public.enterprise_invite_links
      UNION ALL
      SELECT 'enterprise_invite_link_redemptions', count(*)
        FROM public.enterprise_invite_link_redemptions
    ) AS usage
   WHERE n > 0;
  IF found IS NOT NULL THEN
    RAISE EXCEPTION 'Migration 1050 retires unused tables, but this database holds data in them: %', found
      USING HINT = 'Activity changes are also in audit_log. Export or delete those rows, then run the migrations again. Nothing was changed.';
  END IF;
END $$;

-- H59, H12
DROP TABLE public.sponsor_activity_versions;
DROP TABLE public.enterprise_invite_link_redemptions;
DROP TABLE public.enterprise_invite_links;

-- H44: `challenges.enterprise_id` alone says whose a challenge is.
DROP TRIGGER challenges_author_sync ON public.challenges;
DROP TRIGGER review_fixture_queues_sponsor_sync ON public.review_fixture_queues;
DROP FUNCTION public.challenge_author_sync(), public.review_fixture_sponsor_sync();
ALTER TABLE public.challenges DROP COLUMN author;
ALTER TABLE public.review_fixture_queues DROP COLUMN sponsor_id;
-- The rows with no person only existed to be an `author`.
DELETE FROM public.sponsors WHERE user_id IS NULL;
ALTER TABLE public.sponsors ALTER COLUMN user_id SET NOT NULL;
