-- DELTA(H39, H44): one presentation time per track. plan/schema-boceto.dbml's
-- challenges.max_presentation_seconds is folded into target_seconds_per_team
-- (the timer already used the lower of the two).
UPDATE challenges
   SET target_seconds_per_team =
         LEAST(7200, GREATEST(30, LEAST(target_seconds_per_team, max_presentation_seconds)))
 WHERE max_presentation_seconds IS NOT NULL;

ALTER TABLE challenges DROP COLUMN max_presentation_seconds;
