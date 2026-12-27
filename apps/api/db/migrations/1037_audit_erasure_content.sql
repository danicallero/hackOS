-- H53, H54: the scrub of an account keeps what the person did to others, without them. Only that
-- transaction (hackos.audit_erasure) may also clean the content and the reason of an entry.

SET LOCAL lock_timeout = '5s';

CREATE OR REPLACE FUNCTION public.h53_protect_audit_entry() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  erasing boolean := current_setting('hackos.audit_erasure', true) IS NOT DISTINCT FROM 'on';
BEGIN
  IF (NEW.id, NEW.created_at, NEW.entity_type, NEW.entity_id, NEW.action, NEW.source, NEW.actor_kind)
     IS DISTINCT FROM
     (OLD.id, OLD.created_at, OLD.entity_type, OLD.entity_id, OLD.action, OLD.source, OLD.actor_kind)
     OR (NOT erasing AND (NEW.before, NEW.reason) IS DISTINCT FROM (OLD.before, OLD.reason))
     -- Removing an account clears who and from where; nobody else can take their place.
     OR (NEW.actor_id IS NOT NULL AND NEW.actor_id IS DISTINCT FROM OLD.actor_id)
     OR (NEW.initiated_by IS NOT NULL AND NEW.initiated_by IS DISTINCT FROM OLD.initiated_by)
     OR (NEW.subject_user_id IS NOT NULL AND NEW.subject_user_id IS DISTINCT FROM OLD.subject_user_id)
     OR (NEW.request_id IS NOT NULL AND NEW.request_id IS DISTINCT FROM OLD.request_id)
     OR (NEW.ip IS NOT NULL AND NEW.ip IS DISTINCT FROM OLD.ip)
     OR (NEW.user_agent IS NOT NULL AND NEW.user_agent IS DISTINCT FROM OLD.user_agent)
     -- Consecutive saves of one edit share an entry for 30 minutes.
     OR (NOT erasing
         AND (NEW.after, NEW.changed_fields, NEW.last_edited_at)
         IS DISTINCT FROM (OLD.after, OLD.changed_fields, OLD.last_edited_at)
         AND OLD.created_at < now() - interval '35 minutes')
  THEN
    RAISE EXCEPTION 'audit_log entries cannot be changed' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END;
$$;
