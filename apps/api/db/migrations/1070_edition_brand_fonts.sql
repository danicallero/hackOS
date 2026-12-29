-- DELTA(H53): the brand files of an edition (#2138) can be typefaces, which have no size.
ALTER TABLE public.edition_brand_files
  ALTER COLUMN width DROP NOT NULL,
  ALTER COLUMN height DROP NOT NULL,
  DROP CONSTRAINT edition_brand_files_mime_type_check,
  ADD CONSTRAINT edition_brand_files_mime_type_check
    CHECK (mime_type IN ('image/png', 'image/svg+xml', 'font/ttf', 'font/otf')),
  ADD CONSTRAINT edition_brand_files_measures_check CHECK (
    (width IS NULL) = (mime_type LIKE 'font/%') AND (height IS NULL) = (width IS NULL));
