-- Queue calls rank second by default, right after staff activities: being called
-- into a room must not lose its slot to an opted-in schedule item.
--
-- Only an untouched ranking moves: when organizers already saved their own order
-- (any priority differs from the 0604 seed) it is left as they set it.
UPDATE live_activity_kind_settings
   SET priority = CASE kind
         WHEN 'activity' THEN 0
         WHEN 'queue' THEN 1
         WHEN 'attendee_activity' THEN 2
         WHEN 'accreditation' THEN 3
         WHEN 'deadline' THEN 4
       END
 WHERE (SELECT array_agg(kind ORDER BY priority) FROM live_activity_kind_settings)
       = ARRAY['activity', 'attendee_activity', 'queue', 'accreditation', 'deadline']::text[];
