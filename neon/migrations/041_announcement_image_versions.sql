-- Return a small image revision with announcement metadata. Existing clients
-- keep using the original image_url column under the same row-level policies.
ALTER TABLE public.announcements
  ADD COLUMN IF NOT EXISTS image_version text
  GENERATED ALWAYS AS (pg_catalog.md5(image_url)) STORED;
