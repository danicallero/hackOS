-- H8, H20, H21, H29, H45, H46, H54, #2045 (DELTA vs plan/schema-boceto.dbml): drops the schema that
-- release 42863c95b9da no longer names. Nothing older can run after this.
--
-- `sponsor_activity_versions`, `enterprise_invite_links` and `enterprise_invite_link_redemptions`
-- stay: that release still cleans them when it deletes an account. They have to be empty, because
-- this release does not.

-- Give up instead of queueing requests behind a long transaction; the deploy can be repeated.
SET LOCAL lock_timeout = '10s';

DO $$
DECLARE
  found text;
BEGIN
  SELECT string_agg(format('%s (%s rows)', place, n), ', ' ORDER BY place) INTO found
    FROM (
      SELECT 'application_responses.referrer_user_id' AS place, count(*) AS n
        FROM public.application_responses WHERE referrer_user_id IS NOT NULL
      UNION ALL
      SELECT 'application_responses.referrer_application_id', count(*)
        FROM public.application_responses WHERE referrer_application_id IS NOT NULL
      UNION ALL
      SELECT 'enterprises.director_id', count(*)
        FROM public.enterprises WHERE director_id IS NOT NULL
      UNION ALL
      SELECT 'project_edit_requests', count(*) FROM public.project_edit_requests
      UNION ALL
      SELECT 'repos.eligibility_override', count(*)
        FROM public.repos WHERE eligibility_override IS NOT NULL
      UNION ALL
      SELECT 'repos.team_size_exception', count(*) FROM public.repos WHERE team_size_exception
      UNION ALL
      SELECT 'repos.lock_reason organizer_lock', count(*)
        FROM public.repos WHERE lock_reason = 'organizer_lock'
      UNION ALL
      SELECT 'users.gallery_show_photo', count(*) FROM public.users WHERE gallery_show_photo
      UNION ALL
      SELECT 'users.gallery_consented_at', count(*)
        FROM public.users WHERE gallery_consented_at IS NOT NULL
      UNION ALL
      SELECT 'users.anonymized_at', count(*) FROM public.users WHERE anonymized_at IS NOT NULL
      UNION ALL
      SELECT 'queue_entries.priority', count(*) FROM public.queue_entries WHERE priority <> 0
      UNION ALL
      SELECT 'check_in_logs.notes', count(*) FROM public.check_in_logs WHERE notes IS NOT NULL
      UNION ALL
      SELECT 'sponsor_activity_versions', count(*) FROM public.sponsor_activity_versions
      UNION ALL
      SELECT 'enterprise_invite_links', count(*) FROM public.enterprise_invite_links
      UNION ALL
      SELECT 'enterprise_invite_link_redemptions', count(*)
        FROM public.enterprise_invite_link_redemptions
    ) AS usage
   WHERE n > 0;
  IF found IS NOT NULL THEN
    RAISE EXCEPTION 'Migration 1045 retires unused schema, but this database holds data in it: %', found
      USING HINT = 'Export or clear those values, then run the migrations again. Nothing was changed.';
  END IF;
END $$;

-- H54
DROP TRIGGER h54_active_user_referrer_user_id ON public.application_responses;
ALTER TABLE public.application_responses
  DROP COLUMN referrer_user_id, DROP COLUMN referrer_application_id;
DROP TRIGGER h54_active_user_director_id ON public.enterprises;
ALTER TABLE public.enterprises DROP COLUMN director_id;
ALTER TABLE public.users
  DROP COLUMN gallery_show_photo, DROP COLUMN gallery_consented_at,
  DROP COLUMN gallery_show_name, DROP COLUMN anonymized_at;
ALTER TABLE public.check_in_logs DROP COLUMN notes;

-- H20, H21: the view must stop reading the two exceptions before they go.
CREATE OR REPLACE VIEW public.project_eligibility AS
SELECT r.id AS repo_id,
       r.submission_status = 'submitted'
       AND (e.project_max_team_size IS NULL
            OR (SELECT count(*) FROM public.submissions s
                 WHERE s.repo_id = r.id AND s.status = 'active') <= e.project_max_team_size) AS eligible
  FROM public.repos r JOIN public.editions e ON e.event_key = r.event_key;
ALTER TABLE public.repos
  DROP COLUMN submitted_via, DROP COLUMN locked_at, DROP COLUMN lock_reason,
  DROP COLUMN eligibility_override, DROP COLUMN team_size_exception;
DROP TABLE public.project_edit_requests;

-- H29, H46
ALTER TABLE public.queue_settings DROP COLUMN requeue_prompt_default;
ALTER TABLE public.queue_entries DROP COLUMN priority;
DROP TRIGGER challenges_copy_waiting_capacity ON public.challenges;
DROP FUNCTION public.copy_challenge_waiting_capacity_to_queue();
ALTER TABLE public.challenges DROP COLUMN max_in_waiting_area;
-- Whoever created the queue may be on their way out, which its triggers reject (H54).
ALTER TABLE public.queue_groups DISABLE TRIGGER USER;
UPDATE public.queue_groups SET max_in_waiting_area = 2 WHERE max_in_waiting_area IS NULL;
ALTER TABLE public.queue_groups ENABLE TRIGGER USER;
ALTER TABLE public.queue_groups ALTER COLUMN max_in_waiting_area SET NOT NULL;
COMMENT ON COLUMN public.queue_groups.max_in_waiting_area IS
  'Called teams that may wait at the door of each room of this queue (H29, H46).';

-- H45: each edition keeps its own settings, so the copy for the release before 1034 goes.
CREATE OR REPLACE FUNCTION public.lock_edition_settings() RETURNS void
  LANGUAGE sql AS $$ SELECT pg_advisory_xact_lock(603, 1) $$;
DROP TRIGGER editions_to_event_config ON public.editions;
DROP TABLE public.event_config;
DROP FUNCTION public.edition_to_event_config(), public.event_config_to_edition(),
              public.event_config_open_edition(), public.event_config_lock();
ALTER TABLE public.editions DROP COLUMN settings_snapshot;
