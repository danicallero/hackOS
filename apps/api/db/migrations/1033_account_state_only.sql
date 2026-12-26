-- H54 (DELTA vs plan/schema-boceto.dbml): an account is live when `account_state = 'active'`.
-- Removing or anonymizing an account deletes its row, so nothing sets `users.anonymized_at`.
-- The objects below stop reading it. The column stays for the previous release, which still
-- names it; dropping it is #2045.

-- Give up instead of queueing requests behind a long transaction; the deploy can be repeated.
SET LOCAL lock_timeout = '10s';

-- An account carrying the old mark would become visible again.
DO $$
DECLARE
  marked bigint;
BEGIN
  SELECT count(*) INTO marked FROM public.users WHERE anonymized_at IS NOT NULL;
  IF marked > 0 THEN
    RAISE EXCEPTION '% accounts have users.anonymized_at set', marked
      USING HINT = 'Remove those accounts before running this migration again.';
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.h54_require_active_user_reference() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  referenced_user_id bigint;
  old_referenced_user_id bigint;
  cutoff timestamptz;
  removal_started_at_value timestamptz;
  latest_id bigint;
  latest_kind text;
BEGIN
  referenced_user_id := NULLIF(to_jsonb(NEW)->>TG_ARGV[0], '')::bigint;
  -- Detaching an identity is always safe.  In particular, ON DELETE SET NULL
  -- and the removal scrub deliberately clear references while the old user is
  -- already `removal_pending`; do not make that cleanup depend on the old row
  -- still passing the active-account gate.
  IF referenced_user_id IS NULL THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    old_referenced_user_id := NULLIF(to_jsonb(OLD)->>TG_ARGV[0], '')::bigint;
    -- Never transfer a row from a pending identity to another identity.  A
    -- NULL destination is allowed for the removal scrub below.
    IF old_referenced_user_id IS NOT NULL
       AND old_referenced_user_id IS DISTINCT FROM referenced_user_id THEN
      PERFORM 1
        FROM users
       WHERE id = old_referenced_user_id
         AND account_state = 'active'
       FOR SHARE;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'user account is closed or being removed'
          USING ERRCODE = '23514',
                HINT = 'Retry after reloading the current account state';
      END IF;
    END IF;
  END IF;

  -- The only identity-bearing write permitted after removal starts is the
  -- exit row for the already-open venue session.  It must retain the same
  -- user_id on UPDATE and is serialized by the user-row lock.
  IF TG_TABLE_NAME = 'time_logs'
     AND TG_ARGV[0] = 'user_id'
     AND to_jsonb(NEW)->>'kind' = 'out'
     AND (TG_OP <> 'UPDATE' OR old_referenced_user_id IS NOT DISTINCT FROM referenced_user_id) THEN
    cutoff := NULLIF(to_jsonb(NEW)->>'scanned_at', '')::timestamptz;
    SELECT id, kind
      INTO latest_id, latest_kind
      FROM time_logs
     WHERE user_id = referenced_user_id
       AND kind IN ('in', 'out')
       AND scanned_at <= cutoff
     ORDER BY scanned_at DESC, id DESC
     LIMIT 1;
    SELECT removal_started_at
      INTO removal_started_at_value
      FROM users
     WHERE id = referenced_user_id
       AND account_state = 'removal_pending'
       AND removal_requires_exit = true
     FOR SHARE;
    IF FOUND
       AND latest_kind = 'in'
       AND (TG_OP <> 'UPDATE' OR latest_id = NULLIF(to_jsonb(NEW)->>'id', '')::bigint)
       AND removal_started_at_value IS NOT NULL
       AND (
         cutoff >= removal_started_at_value
         OR (
           TG_OP = 'INSERT'
           AND to_jsonb(NEW)->>'scanned_by' IS NULL
           AND to_jsonb(NEW)->>'notes' = 'Automatic exit at event end'
           AND EXISTS (
             SELECT 1
               FROM event_config
              WHERE id = 1
                AND event_ends_at = cutoff
                AND event_ends_at <= clock_timestamp()
           )
         )
       ) THEN
      RETURN NEW;
    END IF;
  END IF;

  -- Recovery sign-in and session refresh remain available during a reversible
  -- exit, but a session must never outlive the already-captured deadline.
  IF TG_TABLE_NAME = 'sessions'
     AND TG_ARGV[0] = 'user_id'
     AND (TG_OP <> 'UPDATE' OR old_referenced_user_id IS NOT DISTINCT FROM referenced_user_id)
     AND NULLIF(to_jsonb(NEW)->>'expires_at', '')::timestamptz <= (
       SELECT removal_expires_at
         FROM users
        WHERE id = referenced_user_id
          AND account_state = 'removal_pending'
          AND removal_action = 'anonymize'
          AND removal_requires_exit = true
          AND removal_expires_at IS NOT NULL
          AND removal_expires_at > clock_timestamp()
        FOR SHARE
     ) THEN
    RETURN NEW;
  END IF;

  PERFORM 1
    FROM users
   WHERE id = referenced_user_id
     AND account_state = 'active'
   FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'user account is closed or being removed'
      USING ERRCODE = '23514',
            HINT = 'Retry after reloading the current account state';
  END IF;
  RETURN NEW;
END;
$$;

COMMENT ON FUNCTION public.h54_require_active_user_reference() IS 'H54: reject identity-bearing rows for accounts being removed; permit only the locked pending exit time log and bounded recovery sessions.';

CREATE OR REPLACE VIEW public.user_event_access AS
SELECT DISTINCT ur.user_id
  FROM public.user_roles ur
  JOIN public.roles r ON r.id = ur.role_id
  JOIN public.users u ON u.id = ur.user_id
 WHERE u.account_state = 'active'
   AND r.event_access = true AND r.deleted_at IS NULL
   AND (ur.event_key IS NULL OR ur.event_key = public.current_edition());

COMMENT ON VIEW public.user_event_access IS 'H8: canonical event-access projection. A user is admitted only when active and assigned at least one non-deleted role with event_access=true. Access is an OR across qualifying roles and is independent of visibility/capabilities.';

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
WHERE u.account_state = 'active'
  AND (EXISTS (SELECT 1 FROM public.user_roles ur JOIN public.roles r ON r.id = ur.role_id
        WHERE ur.user_id = u.id AND ur.event_key = e.event_key AND r.event_access AND r.deleted_at IS NULL)
   OR EXISTS (SELECT 1 FROM public.application_responses ar JOIN public.applications a ON a.id = ar.application_id
        WHERE ar.user_id = u.id AND ar.status = 'confirmed' AND a.event_key = e.event_key));

CREATE OR REPLACE FUNCTION public.certificate_revoke_lost_access(p_user integer) RETURNS void
  LANGUAGE sql AS $$
  WITH revoked AS (
    UPDATE attendance_certificates c
       SET revoked_at = now(), revoked_reason = 'event_access_lost'
     WHERE c.revoked_at IS NULL AND c.user_id IS NOT NULL
       AND (p_user IS NULL OR c.user_id = p_user)
       AND c.type_id = (SELECT id FROM certificate_types WHERE legacy_variant = 'accepted_spot')
       AND EXISTS (SELECT 1 FROM editions e WHERE e.event_key = c.event_key AND e.status <> 'closed')
       AND NOT EXISTS (
         SELECT 1 FROM user_roles ur
           JOIN roles r ON r.id = ur.role_id
           JOIN users u ON u.id = ur.user_id
          WHERE ur.user_id = c.user_id AND r.event_access AND r.deleted_at IS NULL
            AND u.account_state = 'active'
            AND (ur.event_key IS NULL OR ur.event_key = c.event_key))
    RETURNING c.id
  )
  INSERT INTO audit_log (actor_id, entity_type, entity_id, action, source, reason)
  SELECT NULL, 'attendance_certificate', id::text, 'certificate.revoke', 'system', 'event_access_lost'
    FROM revoked;
$$;

DROP TRIGGER certificate_access_users ON public.users;
CREATE CONSTRAINT TRIGGER certificate_access_users
  AFTER UPDATE OF account_state ON public.users
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.certificate_access_changed();
