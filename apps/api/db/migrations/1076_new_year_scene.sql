-- H55, #1420: the New Year template came with a first drawing, and an edition gets each ready-made
-- one only once. Letting go of those makes the one with the final scene available again. They are
-- archived, not deleted, because somebody can have written in them; what was made from them stays.
ALTER TABLE public.campaigns DISABLE TRIGGER USER;
UPDATE public.campaigns SET starter = NULL, status = 'archived' WHERE starter = 'new_year';
ALTER TABLE public.campaigns ENABLE TRIGGER USER;
