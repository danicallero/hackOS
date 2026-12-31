-- H8, H11, H28, H55
-- Give up instead of queueing reads behind a long transaction; the deploy can be repeated.
SET LOCAL lock_timeout = '10s';

-- The kind follows the role a person holds, which is what their form gave them. The form editor
-- never asked for a kind, so every form says participant, and that used to win over the Mentor role.
-- What the form says is left for whoever holds no default role: a role made by an admin does not
-- tell which kind it is.
-- Same columns in the same order: the previous release keeps reading it.
CREATE OR REPLACE VIEW public.event_attendance_kinds AS
SELECT u.id AS user_id, e.event_key,
  CASE
    WHEN held.participant THEN 'participant'
    WHEN held.mentor THEN 'mentor'
    WHEN form.participant AND NOT held.seeded_access THEN 'participant'
    WHEN form.mentor AND NOT held.seeded_access THEN 'mentor'
    WHEN EXISTS (SELECT 1 FROM public.sponsors s JOIN public.enterprises en ON en.id = s.enterprise_id
      WHERE s.user_id = u.id AND en.event_key = e.event_key) THEN 'sponsor'
    WHEN form.staff OR held.access THEN 'staff'
    ELSE NULL
  END AS kind,
  CASE
    WHEN form.participant THEN 'confirmed_application'
    WHEN held.participant THEN 'attendee_role'
    ELSE 'other'
  END AS evidence
FROM public.users u CROSS JOIN public.editions e
CROSS JOIN LATERAL (
  SELECT COALESCE(bool_or(r.seed_key = 'participant'), false) AS participant,
         COALESCE(bool_or(r.seed_key = 'mentor'), false) AS mentor,
         COALESCE(bool_or(r.event_access AND r.seed_key IS NOT NULL), false) AS seeded_access,
         COALESCE(bool_or(r.event_access), false) AS access
    FROM public.user_roles ur JOIN public.roles r ON r.id = ur.role_id AND r.deleted_at IS NULL
   WHERE ur.user_id = u.id AND ur.event_key = e.event_key
) held
CROSS JOIN LATERAL (
  SELECT COALESCE(bool_or(a.attendance_kind = 'participant'), false) AS participant,
         COALESCE(bool_or(a.attendance_kind = 'mentor'), false) AS mentor,
         COALESCE(bool_or(a.attendance_kind = 'staff'), false) AS staff,
         count(*) > 0 AS confirmed
    FROM public.application_responses ar JOIN public.applications a ON a.id = ar.application_id
   WHERE ar.user_id = u.id AND ar.status = 'confirmed' AND a.event_key = e.event_key
) form
WHERE u.account_state = 'active' AND (held.access OR form.confirmed);

ALTER TABLE public.wallet_passes ADD COLUMN role_name text;
COMMENT ON COLUMN public.wallet_passes.role_name IS 'H28: role the installed pass was last told to show, empty for none. NULL on passes older than the column, which are refreshed once.';
