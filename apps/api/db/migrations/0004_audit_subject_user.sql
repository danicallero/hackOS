-- DELTA(H53): audit_log.subject_user_id names the person an entry is about, so
-- a person's trail is one indexed read instead of a scan of every payload. Most
-- entries about a person are stored under another entity (their application
-- response, role grant, badge, pass, certificate or help request).

CREATE FUNCTION audit_int_ref(value text) RETURNS integer
LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN value ~ '^[0-9]{1,9}$' THEN value::integer END
$$;

CREATE FUNCTION audit_subject_user_id(
  p_entity_type text, p_entity_id text, p_before jsonb, p_after jsonb
) RETURNS integer
LANGUAGE plpgsql STABLE AS $$
BEGIN
  -- plpgsql resolves the domain tables at call time: they are created by later migrations.
  RETURN (SELECT u.id FROM users u WHERE u.id = COALESCE(
    CASE
      WHEN p_entity_type IN ('user', 'user_public_profile', 'mentor_profile', 'helper_profile',
                             'github_account', 'badge', 'accreditation', 'presence',
                             'certificate_approval')
        THEN audit_int_ref(p_entity_id)
      WHEN p_entity_type = 'onboarding_step_state'
        THEN audit_int_ref(split_part(p_entity_id, ':', 1))
      WHEN p_entity_type = 'application_late_grant'
        THEN audit_int_ref(split_part(p_entity_id, ':', 2))
      WHEN p_entity_type = 'application_response'
        THEN (SELECT user_id FROM application_responses WHERE id = audit_int_ref(p_entity_id))
      WHEN p_entity_type IN ('wallet_pass', 'wallet_pass_device')
        THEN (SELECT user_id FROM wallet_passes WHERE id = audit_int_ref(p_entity_id))
      WHEN p_entity_type = 'attendance_certificate'
        THEN (SELECT user_id FROM attendance_certificates WHERE id = audit_int_ref(p_entity_id))
      WHEN p_entity_type = 'presence_activity'
        THEN (SELECT user_id FROM activity_logs WHERE id = audit_int_ref(p_entity_id))
      WHEN p_entity_type = 'help_request'
        THEN (SELECT requester_id FROM help_requests WHERE id = audit_int_ref(p_entity_id))
      WHEN p_entity_type = 'data_subject_request'
        THEN (SELECT subject_user_id FROM data_subject_requests WHERE id = audit_int_ref(p_entity_id))
    END,
    audit_int_ref(p_after ->> 'userId'),
    audit_int_ref(p_after ->> 'user_id'),
    audit_int_ref(p_after ->> 'subjectUserId'),
    audit_int_ref(p_before ->> 'userId'),
    audit_int_ref(p_before ->> 'user_id'),
    audit_int_ref(p_before ->> 'subjectUserId')
  ));
END
$$;

ALTER TABLE audit_log ADD COLUMN subject_user_id integer REFERENCES users(id) ON DELETE SET NULL;
COMMENT ON COLUMN audit_log.subject_user_id IS 'Person the entry is about; absent for intentionally identity-free events.';

-- Fixture markers outlive their subject on purpose (identity-free, see identity/scrub.ts).
UPDATE audit_log
   SET subject_user_id = audit_subject_user_id(entity_type, entity_id, before, after)
 WHERE action <> 'fixture_scope_marked';

CREATE INDEX audit_log_subject ON audit_log (subject_user_id, id DESC)
  WHERE subject_user_id IS NOT NULL;

-- A person's whole trail (about, by or initiated by them) needs each side indexed.
CREATE INDEX audit_log_initiated_by ON audit_log (initiated_by) WHERE initiated_by IS NOT NULL;
