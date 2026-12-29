-- 0108_public_profile_discord_visibility.sql — let each member show the Discord account
-- they linked on their public profile.
--
-- DELTA(H43, #935): people linked Discord to get a role, never to publish it, so unlike
-- GitHub it stays hidden until they choose to show it.
ALTER TABLE user_public_profiles
  ADD COLUMN show_discord boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN user_public_profiles.show_discord IS
  '#935: expose the linked Discord account to profile readers.';
