-- H8, H10, H59 (DELTA vs plan/schema-boceto.dbml):
-- 1. `roles.seed_key` identifies a default role whatever an admin calls it.
--    Code used to look for the literal names, so renaming Participant or
--    Mentor broke attendee classification.
-- 2. The defaults become one role per area on top of Organizer: a lead holds
--    everything its team holds, and no role mixes areas. Media / Comms joins
--    Hacker Experience; Technical Team only repeated Event Director.
-- 3. A role taken away by hand stays away: automatic grants skip it until
--    somebody gives it back by hand.
-- On an installation already in use, each default role whose grants are still
-- exactly its old defaults moves to the new ones, and a role an admin edited
-- keeps its grants (its page offers "restore defaults"). Names shown to
-- attendees never change there. Every change is audited.

ALTER TABLE public.roles ADD COLUMN seed_key text;
CREATE UNIQUE INDEX roles_seed_key_idx ON public.roles (seed_key);
COMMENT ON COLUMN public.roles.seed_key IS 'H8: stable identity of a default role, independent of its editable name. NULL for roles created by an admin.';

-- Seed order is the only trace a renamed role keeps, and seeded rows are
-- never deleted, so it is trusted only while all fifteen are present.
WITH originals(ord, name, seed_key) AS (
  VALUES
    (1, 'Sponsor', 'sponsor'),
    (2, 'Event Director', 'event-director'),
    (3, 'Judging Coordinator', 'judging-coordinator'),
    (4, 'Applications Lead', 'applications-lead'),
    (5, 'Judging Team', 'judging-team'),
    (6, 'Applications Team', 'applications-team'),
    (7, 'Operations Team', 'logistics-team'),
    (8, 'Hacker Experience', 'hacker-experience'),
    (9, 'Sponsors Team', 'sponsors-team'),
    (10, 'Media / Comms', 'media-comms'),
    (11, 'Technical Team', 'technical-team'),
    (12, 'Organizer', 'organizer'),
    (13, 'Day Staff', 'volunteer'),
    (14, 'Mentor', 'mentor'),
    (15, 'Participant', 'participant')
), seeded AS (
  SELECT id, name, row_number() OVER (ORDER BY id) AS ord, count(*) OVER () AS total
    FROM public.roles WHERE is_seeded
), by_name AS (
  SELECT s.id, o.seed_key FROM seeded s JOIN originals o ON o.name = s.name
), by_order AS (
  SELECT s.id, o.seed_key
    FROM seeded s JOIN originals o ON o.ord = s.ord
   WHERE s.total = 15
     AND s.id NOT IN (SELECT id FROM by_name)
     AND o.seed_key NOT IN (SELECT seed_key FROM by_name)
)
UPDATE public.roles r SET seed_key = m.seed_key
  FROM (SELECT * FROM by_name UNION ALL SELECT * FROM by_order) m
 WHERE r.id = m.id;

-- A retired default is removed from a new installation, trashed where nobody
-- holds it, and becomes an ordinary role where somebody does.
DELETE FROM public.role_seed_defaults d USING public.roles r
 WHERE r.id = d.role_id AND r.seed_key IN ('media-comms', 'technical-team');
DELETE FROM public.roles
 WHERE seed_key IN ('media-comms', 'technical-team')
   AND NOT EXISTS (SELECT 1 FROM public.users);
WITH retired AS (
  UPDATE public.roles r SET deleted_at = now()
   WHERE r.seed_key IN ('media-comms', 'technical-team') AND r.deleted_at IS NULL
     AND NOT EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.role_id = r.id)
     AND NOT EXISTS (SELECT 1 FROM public.application_grants_roles g WHERE g.role_id = r.id)
  RETURNING r.id
)
INSERT INTO public.audit_log (actor_kind, entity_type, entity_id, action, source, reason)
SELECT 'system', 'role', id::text, 'soft_delete', 'migration', '1025_role_separation' FROM retired;
UPDATE public.roles SET is_seeded = false, seed_key = NULL
 WHERE seed_key IN ('media-comms', 'technical-team');

CREATE TEMP TABLE new_role_defaults ON COMMIT DROP AS
WITH defaults(seed_key, capabilities) AS (
  VALUES
    -- Everything but the wildcard.
    ('event-director', ARRAY['users:read', 'users:write', 'permissions:manage',
      'invites:manage', 'applications:manage', 'applications:review', 'applications:decide',
      'applications:confirm-override', 'applications:edit-response', 'statistics:manage',
      'projects:read', 'projects:edit', 'accredit:scan', 'presence:scan', 'activity:scan',
      'logistics:stats', 'intolerances:manage', 'meal-plans:export', 'meal-plans:manage',
      'queue:status', 'queue:operate', 'queue:admin', 'judge:panel', 'judging:export',
      'sponsors:manage', 'challenges:manage', 'schedule:read', 'schedule:manage',
      'announcements:manage', 'tv:control', 'event:manage', 'venue:manage', 'wallet:manage',
      'presence:manage', 'helpdesk:offer', 'helpdesk:request', 'helpdesk:coverage',
      'helpdesk:manage', 'notifications:send', 'audit:read', 'exports:run']),
    ('applications-lead', ARRAY['applications:manage', 'applications:review',
      'applications:decide', 'applications:edit-response']),
    ('applications-team', ARRAY['applications:review']),
    ('judging-coordinator', ARRAY['projects:read', 'projects:edit', 'queue:operate',
      'queue:admin', 'judge:panel', 'judging:export']),
    ('judging-team', ARRAY['projects:read', 'queue:operate', 'judge:panel']),
    ('logistics-team', ARRAY['accredit:scan', 'presence:scan', 'activity:scan',
      'logistics:stats', 'intolerances:manage', 'meal-plans:export', 'meal-plans:manage',
      'venue:manage', 'presence:manage']),
    ('hacker-experience', ARRAY['schedule:manage', 'announcements:manage', 'tv:control',
      'helpdesk:coverage', 'helpdesk:manage']),
    ('sponsors-team', ARRAY['sponsors:manage', 'challenges:manage']),
    ('organizer', ARRAY['users:read', 'projects:read', 'accredit:scan', 'presence:scan',
      'activity:scan', 'logistics:stats', 'helpdesk:offer', 'helpdesk:coverage']),
    ('volunteer', ARRAY['accredit:scan', 'presence:scan', 'activity:scan', 'helpdesk:offer']),
    ('mentor', ARRAY['helpdesk:offer']),
    ('sponsor', ARRAY['helpdesk:offer']),
    ('participant', ARRAY['queue:status', 'helpdesk:request'])
), live AS (
  SELECT r.id, r.seed_key,
         COALESCE(jsonb_object_agg(rc.capability, rc.state)
                    FILTER (WHERE rc.state <> 'inherit'), '{}'::jsonb) AS capabilities
    FROM public.roles r LEFT JOIN public.role_capabilities rc ON rc.role_id = r.id
   WHERE r.seed_key IS NOT NULL
   GROUP BY r.id
)
SELECT l.id AS role_id, l.seed_key, l.capabilities AS before,
       (SELECT jsonb_object_agg(c, 'allow') FROM unnest(n.capabilities) AS c) AS after,
       l.capabilities = d.capabilities AS untouched
  FROM live l
  JOIN defaults n ON n.seed_key = l.seed_key
  JOIN public.role_seed_defaults d ON d.role_id = l.id;

UPDATE public.role_seed_defaults d SET capabilities = n.after
  FROM new_role_defaults n WHERE n.role_id = d.role_id;

-- Organizer no longer opens applications. Whoever was already scoring them
-- joins Applications Team, so nobody is locked out halfway through a round.
WITH reviewers AS (
  INSERT INTO public.user_roles (user_id, role_id, source, event_key)
  SELECT DISTINCT ur.user_id, team.role_id, 'migration', ur.event_key
    FROM new_role_defaults organizer
    JOIN public.user_roles ur ON ur.role_id = organizer.role_id
    JOIN public.users u ON u.id = ur.user_id
     AND u.account_state = 'active' AND u.anonymized_at IS NULL
    JOIN public.editions e ON e.event_key = ur.event_key AND e.status <> 'closed'
    JOIN new_role_defaults team ON team.seed_key = 'applications-team'
    JOIN public.roles team_role ON team_role.id = team.role_id AND team_role.deleted_at IS NULL
   WHERE organizer.seed_key = 'organizer' AND organizer.untouched
     AND organizer.before ? 'applications:review'
     AND EXISTS (SELECT 1 FROM public.applicant_reviews ar
                   JOIN public.application_responses response ON response.id = ar.response_id
                   JOIN public.applications a ON a.id = response.application_id
                  WHERE ar.author_id = ur.user_id AND a.event_key = ur.event_key)
  ON CONFLICT DO NOTHING
  RETURNING user_id, role_id
)
INSERT INTO public.audit_log
  (actor_kind, entity_type, entity_id, action, source, reason, subject_user_id, after)
SELECT 'system', 'role', role_id::text, 'assign_user', 'migration', '1025_role_separation',
       user_id, jsonb_build_object('userId', user_id)
  FROM reviewers;

DELETE FROM public.role_capabilities rc USING new_role_defaults n
 WHERE n.role_id = rc.role_id AND n.untouched;
INSERT INTO public.role_capabilities (role_id, capability, state)
SELECT n.role_id, c.capability, 'allow'::public.permission_state
  FROM new_role_defaults n
 CROSS JOIN LATERAL jsonb_object_keys(n.after) AS c(capability)
 WHERE n.untouched;
INSERT INTO public.audit_log
  (actor_kind, entity_type, entity_id, action, source, reason, before, after)
SELECT 'system', 'role', role_id::text, 'set_capabilities', 'migration', '1025_role_separation',
       jsonb_build_object('capabilities', before), jsonb_build_object('capabilities', after)
  FROM new_role_defaults
 WHERE untouched AND before <> after AND EXISTS (SELECT 1 FROM public.users);

-- Volunteer and Hacker are printed on passes, so only a new installation
-- gets those names.
UPDATE public.roles r SET name = n.name
  FROM (VALUES ('logistics-team', 'Operations Team', 'Logistics Team'),
               ('volunteer', 'Day Staff', 'Volunteer'),
               ('participant', 'Participant', 'Hacker')) AS n(seed_key, old_name, name)
 WHERE r.seed_key = n.seed_key AND r.name = n.old_name
   AND (NOT r.is_visible OR NOT EXISTS (SELECT 1 FROM public.users))
   AND NOT EXISTS (SELECT 1 FROM public.roles taken WHERE taken.name = n.name);

CREATE TABLE public.user_role_removals (
  user_id integer NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  role_id integer NOT NULL REFERENCES public.roles(id) ON DELETE CASCADE,
  event_key text NOT NULL DEFAULT public.current_edition(),
  removed_by integer REFERENCES public.users(id) ON DELETE SET NULL,
  removed_at timestamp with time zone NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, role_id, event_key)
);
CREATE INDEX user_role_removals_role_id_idx ON public.user_role_removals (role_id);
CREATE INDEX user_role_removals_removed_by_idx ON public.user_role_removals (removed_by);
COMMENT ON TABLE public.user_role_removals IS 'H8: roles somebody took away from a person by hand in an edition. Automatic grants skip them; giving the role by hand clears the row.';

-- In the database so that no automatic grant, present or future, can miss it.
-- Sources a person decides are listed; any other counts as automatic. Runs
-- after user_roles_edition_scope, which settles the edition.
CREATE FUNCTION public.user_roles_respect_removal() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.source IN ('manual', 'invite', 'attendee_role_assigned') THEN
    DELETE FROM public.user_role_removals
     WHERE user_id = NEW.user_id AND role_id = NEW.role_id AND event_key = NEW.event_key;
  ELSIF EXISTS (
    SELECT 1 FROM public.user_role_removals
     WHERE user_id = NEW.user_id AND role_id = NEW.role_id AND event_key = NEW.event_key
  ) THEN
    RETURN NULL;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER user_roles_respect_removal BEFORE INSERT ON public.user_roles
  FOR EACH ROW EXECUTE FUNCTION public.user_roles_respect_removal();
