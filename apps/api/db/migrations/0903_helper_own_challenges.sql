-- H65: a sponsor representative may take only requests about their own company's
-- challenges. A rule rather than a list of challenges, so it covers the ones the
-- company adds later and can be chosen before it has any.
ALTER TABLE helper_profiles ADD COLUMN own_challenges_only boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN helper_profiles.own_challenges_only IS
  'DELTA(H65) limits a sponsor representative to requests about their company''s challenges; takes precedence over helper_profile_challenges and has no effect for anyone else.';
