-- H8, H55 (DELTA vs plan/schema-boceto.dbml): attendance kinds follow the default
-- role, not its name. The view looked for roles called Participant and Mentor, so
-- once renamed their holders counted as staff.
-- Same columns in the same order: the previous release keeps reading it.
-- Give up instead of queueing reads behind a long transaction; the deploy can be repeated.
SET LOCAL lock_timeout = '10s';

-- 1025 finds a renamed default by its place among the fifteen it was seeded with, and
-- skips it when one of those rows is missing. Only the exact name 1025 gives this role
-- is accepted here, and only on a seeded role: any other name would be a guess.
UPDATE public.roles SET seed_key = 'participant'
 WHERE name = 'Hacker' AND is_seeded AND seed_key IS NULL
   AND NOT EXISTS (SELECT 1 FROM public.roles WHERE seed_key = 'participant');

CREATE OR REPLACE VIEW public.event_attendance_kinds AS
SELECT u.id AS user_id, e.event_key,
  CASE
    WHEN EXISTS (SELECT 1 FROM public.application_responses ar JOIN public.applications a ON a.id = ar.application_id
      WHERE ar.user_id = u.id AND ar.status = 'confirmed' AND a.attendance_kind = 'participant' AND a.event_key = e.event_key)
      OR EXISTS (SELECT 1 FROM public.user_roles ur JOIN public.roles r ON r.id = ur.role_id
        WHERE ur.user_id = u.id AND ur.event_key = e.event_key AND r.seed_key = 'participant' AND r.deleted_at IS NULL)
      THEN 'participant'
    WHEN EXISTS (SELECT 1 FROM public.application_responses ar JOIN public.applications a ON a.id = ar.application_id
      WHERE ar.user_id = u.id AND ar.status = 'confirmed' AND a.attendance_kind = 'mentor' AND a.event_key = e.event_key)
      OR EXISTS (SELECT 1 FROM public.user_roles ur JOIN public.roles r ON r.id = ur.role_id
        WHERE ur.user_id = u.id AND ur.event_key = e.event_key AND r.seed_key = 'mentor' AND r.deleted_at IS NULL)
      THEN 'mentor'
    WHEN EXISTS (SELECT 1 FROM public.sponsors s JOIN public.enterprises en ON en.id = s.enterprise_id
      WHERE s.user_id = u.id AND en.event_key = e.event_key) THEN 'sponsor'
    WHEN EXISTS (SELECT 1 FROM public.application_responses ar JOIN public.applications a ON a.id = ar.application_id
      WHERE ar.user_id = u.id AND ar.status = 'confirmed' AND a.attendance_kind = 'staff' AND a.event_key = e.event_key)
      OR EXISTS (SELECT 1 FROM public.user_roles ur JOIN public.roles r ON r.id = ur.role_id
        WHERE ur.user_id = u.id AND ur.event_key = e.event_key AND r.event_access AND r.deleted_at IS NULL)
      THEN 'staff'
    ELSE NULL
  END AS kind,
  CASE
    WHEN EXISTS (SELECT 1 FROM public.application_responses ar JOIN public.applications a ON a.id = ar.application_id
      WHERE ar.user_id = u.id AND ar.status = 'confirmed' AND a.attendance_kind = 'participant' AND a.event_key = e.event_key)
      THEN 'confirmed_application'
    WHEN EXISTS (SELECT 1 FROM public.user_roles ur JOIN public.roles r ON r.id = ur.role_id
      WHERE ur.user_id = u.id AND ur.event_key = e.event_key AND r.seed_key = 'participant' AND r.deleted_at IS NULL)
      THEN 'attendee_role'
    ELSE 'other'
  END AS evidence
FROM public.users u CROSS JOIN public.editions e
WHERE u.account_state = 'active' AND u.anonymized_at IS NULL
  AND (EXISTS (SELECT 1 FROM public.user_roles ur JOIN public.roles r ON r.id = ur.role_id
        WHERE ur.user_id = u.id AND ur.event_key = e.event_key AND r.event_access AND r.deleted_at IS NULL)
   OR EXISTS (SELECT 1 FROM public.application_responses ar JOIN public.applications a ON a.id = ar.application_id
        WHERE ar.user_id = u.id AND ar.status = 'confirmed' AND a.event_key = e.event_key));
