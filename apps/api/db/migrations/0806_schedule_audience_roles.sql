-- DELTA(H59): a schedule item's audience is only publicly visible roles
-- ("role:<id>"); an item without audience is for everyone once shown, so staff-only
-- is no longer a state (staff see every item through their capabilities).
-- `participant` used to be the universal slice, so an item that carried it is now
-- an item for everyone; sponsor / mentor become the seeded roles of the same name.
ALTER TABLE public.schedule DROP CONSTRAINT schedule_visibility_requires_audience;
ALTER TABLE public.schedule DROP CONSTRAINT schedule_audiences_valid;
DROP FUNCTION public.schedule_audiences_valid(text[]);

UPDATE public.schedule SET audiences = '{}' WHERE 'participant' = ANY (audiences);

UPDATE public.schedule s
   SET audiences = ARRAY(
     SELECT DISTINCT CASE tag
              WHEN 'sponsor' THEN 'role:' || (SELECT id FROM public.roles WHERE name = 'Sponsor' AND is_seeded AND deleted_at IS NULL LIMIT 1)
              WHEN 'mentor' THEN 'role:' || (SELECT id FROM public.roles WHERE name = 'Mentor' AND is_seeded AND deleted_at IS NULL LIMIT 1)
              ELSE tag
            END
       FROM unnest(s.audiences) AS tag)
 WHERE s.audiences && ARRAY['sponsor', 'mentor'];

ALTER TABLE public.schedule
  ADD CONSTRAINT schedule_audiences_valid
  CHECK (array_to_string(audiences, ',') ~ '^(role:[0-9]+(,role:[0-9]+)*)?$');

-- DELTA(H48): staff order an item's companies as they do its speakers; links that
-- were never ordered share position 0 and keep falling back to the name.
ALTER TABLE public.schedule_enterprises ADD COLUMN position integer NOT NULL DEFAULT 0;
