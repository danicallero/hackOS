-- H53: an entry stays as it was written. Enforced here, so a mistake in the code cannot rewrite or
-- empty the log.

SET LOCAL lock_timeout = '5s';

CREATE FUNCTION public.h53_protect_audit_entry() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF (NEW.id, NEW.created_at, NEW.entity_type, NEW.entity_id, NEW.action, NEW.source, NEW.actor_kind)
     IS DISTINCT FROM
     (OLD.id, OLD.created_at, OLD.entity_type, OLD.entity_id, OLD.action, OLD.source, OLD.actor_kind)
     OR NEW.before IS DISTINCT FROM OLD.before
     OR NEW.reason IS DISTINCT FROM OLD.reason
     -- Removing an account clears who and from where; nobody else can take their place.
     OR (NEW.actor_id IS NOT NULL AND NEW.actor_id IS DISTINCT FROM OLD.actor_id)
     OR (NEW.initiated_by IS NOT NULL AND NEW.initiated_by IS DISTINCT FROM OLD.initiated_by)
     OR (NEW.subject_user_id IS NOT NULL AND NEW.subject_user_id IS DISTINCT FROM OLD.subject_user_id)
     OR (NEW.request_id IS NOT NULL AND NEW.request_id IS DISTINCT FROM OLD.request_id)
     OR (NEW.ip IS NOT NULL AND NEW.ip IS DISTINCT FROM OLD.ip)
     OR (NEW.user_agent IS NOT NULL AND NEW.user_agent IS DISTINCT FROM OLD.user_agent)
     -- Consecutive saves of one edit share an entry for 30 minutes.
     OR ((NEW.after, NEW.changed_fields, NEW.last_edited_at)
         IS DISTINCT FROM (OLD.after, OLD.changed_fields, OLD.last_edited_at)
         AND OLD.created_at < now() - interval '35 minutes')
  THEN
    RAISE EXCEPTION 'audit_log entries cannot be changed' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER h53_protect_audit_entry
  BEFORE UPDATE ON public.audit_log
  FOR EACH ROW EXECUTE FUNCTION public.h53_protect_audit_entry();

-- H54: only the scrub of an account deletes entries, and it says so in its transaction
-- (account-removal/scrub.ts). The previous release does not, so an account in removal is accepted
-- too; the next release can drop that condition.
CREATE FUNCTION public.h53_protect_audit_log() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF current_setting('hackos.audit_erasure', true) IS DISTINCT FROM 'on'
     AND NOT EXISTS (SELECT 1 FROM public.users WHERE account_state = 'removal_pending')
  THEN
    RAISE EXCEPTION 'audit_log entries cannot be deleted' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NULL;
END;
$$;

CREATE TRIGGER h53_protect_audit_log
  BEFORE DELETE ON public.audit_log
  FOR EACH STATEMENT EXECUTE FUNCTION public.h53_protect_audit_log();
