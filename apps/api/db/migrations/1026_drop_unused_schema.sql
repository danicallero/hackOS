-- H8, H44, H54, #1083 (DELTA vs plan/schema-boceto.dbml): drops the schema no
-- release reads or writes any more, and gives the certificate that requires a
-- challenge a foreign key to it.

-- The previous release keeps serving while this runs. Waiting longer than this
-- for a lock would queue its requests behind the migration; failing leaves the
-- database as it was and the deploy can be repeated.
SET LOCAL lock_timeout = '10s';

-- Everything dropped below was empty or at its default when it was retired. An
-- installation that did store something keeps it: nothing is dropped.
DO $$
DECLARE
  found text;
BEGIN
  SELECT string_agg(format('%s (%s rows)', place, n), ', ' ORDER BY place) INTO found
    FROM (
      SELECT 'capability_grant_quarantine' AS place, count(*) AS n
        FROM public.capability_grant_quarantine
      UNION ALL
      SELECT 'activity_rsvps.option_key', count(*)
        FROM public.activity_rsvps WHERE option_key IS NOT NULL
      UNION ALL
      SELECT 'activity_rsvp_settings.options', count(*)
        FROM public.activity_rsvp_settings WHERE options <> '[]'::jsonb
      UNION ALL
      SELECT 'activities.color', count(*)
        FROM public.activities WHERE color IS NOT NULL
      UNION ALL
      SELECT 'judging_session.submitted_at', count(*)
        FROM public.judging_session WHERE submitted_at IS NOT NULL
      UNION ALL
      SELECT 'form_libraries.profile', count(*)
        FROM public.form_libraries WHERE profile
      UNION ALL
      SELECT 'role_capabilities projects:import', count(*)
        FROM public.role_capabilities WHERE capability = 'projects:import'
    ) AS usage
   WHERE n > 0;
  IF found IS NOT NULL THEN
    RAISE EXCEPTION 'Migration 1026 drops unused schema, but this database holds data in it: %', found
      USING HINT = 'Export or clear those values, then run the migrations again. Nothing was changed.';
  END IF;
END $$;

DROP TABLE public.capability_grant_quarantine;
DROP VIEW public.user_role_event_evidence;

-- Takes activity_rsvps_check, which only constrained option_key, with it.
ALTER TABLE public.activity_rsvps DROP COLUMN option_key;
ALTER TABLE public.activity_rsvp_settings DROP COLUMN options;
ALTER TABLE public.activities DROP COLUMN color;
ALTER TABLE public.judging_session DROP COLUMN submitted_at;

ALTER TABLE public.form_libraries DROP CONSTRAINT form_libraries_scope_check;
DROP INDEX public.form_libraries_profile_field;
ALTER TABLE public.form_libraries DROP COLUMN profile;
ALTER TABLE public.form_libraries ADD CONSTRAINT form_libraries_scope_check
  CHECK ((application_id IS NOT NULL) <> project);

-- The first four repeat the leading columns of a unique index on the same
-- table; no query filters by the other two.
DROP INDEX public.queue_group_challenges_group,
  public.schedule_owners_schedule_id_idx,
  public.statistics_scope_panel_role_access_scope_idx,
  public.enterprises_event_key,
  public.user_email_history_email,
  public.anonymous_participant_fields_dimension;

-- Looked up by these columns on every push, invitation and form screen, and
-- they grow with each edition.
CREATE INDEX push_tokens_user_id_idx ON public.push_tokens (user_id);
CREATE INDEX email_verification_tokens_user_id_idx ON public.email_verification_tokens (user_id);
CREATE INDEX application_responses_application_id_idx
  ON public.application_responses (application_id);

-- H8: the catalogue of packages/shared/src/capabilities.ts, without projects:import.
ALTER TABLE public.role_capabilities DROP CONSTRAINT role_capabilities_known_catalogue;
ALTER TABLE public.role_capabilities ADD CONSTRAINT role_capabilities_known_catalogue CHECK (
  capability = ANY (ARRAY[
    '*', 'users:read', 'users:write', 'permissions:manage', 'invites:manage',
    'applications:manage', 'applications:review', 'applications:decide',
    'applications:confirm-override', 'applications:edit-response', 'statistics:manage',
    'projects:read', 'projects:edit', 'accredit:scan', 'presence:scan', 'activity:scan',
    'logistics:stats', 'intolerances:manage', 'meal-plans:export', 'meal-plans:manage',
    'queue:status', 'queue:operate', 'queue:admin', 'judge:panel', 'judging:export',
    'sponsors:manage', 'challenges:manage', 'schedule:read', 'schedule:manage',
    'announcements:manage', 'tv:control', 'notifications:send', 'audit:read', 'exports:run',
    'event:manage', 'venue:manage', 'wallet:manage', 'presence:manage',
    'helpdesk:offer', 'helpdesk:request', 'helpdesk:coverage', 'helpdesk:manage'
  ]::text[])
);

-- #1083: a certificate whose challenge is already gone could not be earned by
-- anybody. It stays that way until staff choose another requirement; the audit
-- log keeps which challenge it was.
WITH dangling AS (
  SELECT ct.id, ct.demo_challenge_id FROM public.certificate_types ct
   WHERE ct.demo_challenge_id IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM public.challenges c WHERE c.id = ct.demo_challenge_id)
), cleared AS (
  UPDATE public.certificate_types ct SET demo_challenge_id = NULL, revision = ct.revision + 1
    FROM dangling d WHERE d.id = ct.id
  RETURNING ct.id, d.demo_challenge_id
)
INSERT INTO public.audit_log
  (actor_kind, entity_type, entity_id, action, source, reason, before, after)
SELECT 'system', 'certificate_type', id::text, 'certificate_type.update', 'migration',
       '1026_drop_unused_schema', jsonb_build_object('demoChallengeId', demo_challenge_id),
       jsonb_build_object('demoChallengeId', NULL)
  FROM cleared;
ALTER TABLE public.certificate_types ADD CONSTRAINT certificate_types_demo_challenge_id_fkey
  FOREIGN KEY (demo_challenge_id) REFERENCES public.challenges(id);
COMMENT ON COLUMN public.certificate_types.demo_challenge_id IS '#1083: the challenge demo_requirement = challenge asks for. It cannot be deleted while a certificate requires it. NULL with that requirement means the challenge was deleted before the foreign key existed: nobody meets it until staff choose another.';

-- H54: these columns go in the next release, and the code that detached them
-- goes now. Until then the database detaches them when their target is deleted.
ALTER TABLE public.enterprises
  DROP CONSTRAINT enterprises_director_id_fkey,
  ADD CONSTRAINT enterprises_director_id_fkey
    FOREIGN KEY (director_id) REFERENCES public.users(id) ON DELETE SET NULL;
ALTER TABLE public.application_responses
  DROP CONSTRAINT application_responses_referrer_user_id_fkey,
  DROP CONSTRAINT application_responses_referrer_application_id_fkey,
  ADD CONSTRAINT application_responses_referrer_user_id_fkey
    FOREIGN KEY (referrer_user_id) REFERENCES public.users(id) ON DELETE SET NULL,
  ADD CONSTRAINT application_responses_referrer_application_id_fkey
    FOREIGN KEY (referrer_application_id) REFERENCES public.application_responses(id)
    ON DELETE SET NULL;

COMMENT ON COLUMN public.role_grant_rules.source_role_id IS 'H8: alternative to trigger_event: the rule fires when this role is assigned to a user (action = grant) or taken away (action = revoke). Exactly one of the two columns is set.';
COMMENT ON TABLE public.role_seed_defaults IS 'H8: one row per is_seeded role with the ALLOW capabilities it is seeded with. GET /api/roles/:roleId/seed-diff compares them with the live role_capabilities and POST /api/roles/:roleId/reset-to-default restores them.';
COMMENT ON COLUMN public.roles.is_protected IS 'H8: every HTTP mutation of a protected role (rename, reorder, capabilities, delete, restore, assign, unassign) is refused whatever the actor holds. Only changed directly in the database; system:superadmin carries it.';
COMMENT ON VIEW public.user_effective_role_name IS 'H8: the name of the highest visible role of each user, for bulk queries. No row means the user holds no visible role.';
COMMENT ON VIEW public.user_effective_capabilities IS 'H8: the (user_id, capability) pairs that resolve to ALLOW through the roles a user holds, for bulk checks.';
COMMENT ON COLUMN public.rooms.status IS 'H35: unused. room_queue_state.is_paused says whether a room is paused; the API derives the status from it.';
