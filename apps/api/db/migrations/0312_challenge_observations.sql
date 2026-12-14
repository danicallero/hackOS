-- DELTA(H44, H71): a sponsor's notes to the organisation on the challenge. Never
-- public; other companies read them only while the page is shared.
ALTER TABLE public.challenges
  ADD COLUMN observations text NOT NULL DEFAULT '';
