-- DELTA(H53): campaign templates (#1420) are not in plan/schema-boceto.dbml.
-- A template is a campaign that never goes out: it has the same emails, posts, pieces and files, and
-- the same editors, and using it copies them to a new campaign.
ALTER TABLE public.campaigns
  ADD COLUMN is_template boolean NOT NULL DEFAULT false,
  -- The ready-made template of hackOS it began as, so that an edition gets each one once.
  ADD COLUMN starter text CHECK (starter IN ('new_year')),
  ADD CONSTRAINT campaigns_starter_is_a_template CHECK (starter IS NULL OR is_template);
