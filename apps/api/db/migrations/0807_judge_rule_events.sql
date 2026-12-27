-- DELTA(H8, H46): every member of a company judges it, so becoming its judge and
-- joining it are one event. The rules move to the company events, which the
-- previous release also fires for members.
DELETE FROM public.role_grant_rules judge
 USING public.role_grant_rules company
 WHERE company.trigger_event = CASE judge.trigger_event
         WHEN 'judge.enterprise_assigned' THEN 'sponsor.enterprise_linked'
         WHEN 'judge.enterprise_removed' THEN 'sponsor.enterprise_unlinked'
       END
   AND company.role_id = judge.role_id
   AND company.action = judge.action
   AND company.enabled = judge.enabled
   AND company.enterprise_id IS NOT DISTINCT FROM judge.enterprise_id;

UPDATE public.role_grant_rules
   SET trigger_event = CASE trigger_event
         WHEN 'judge.enterprise_assigned' THEN 'sponsor.enterprise_linked'
         ELSE 'sponsor.enterprise_unlinked'
       END
 WHERE trigger_event IN ('judge.enterprise_assigned', 'judge.enterprise_removed');
