-- DELTA(H71): per-page, per-edition switch that lets sponsor reps read other companies' entries.
ALTER TABLE public.sponsor_page_instructions ADD COLUMN shared boolean NOT NULL DEFAULT false;
