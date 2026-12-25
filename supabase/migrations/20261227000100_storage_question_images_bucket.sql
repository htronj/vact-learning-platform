-- T027.1: private bucket for question illustrations (Word §13, §53, §55).
-- Mirrors T020.2 (`documents`): no public URL serves objects, and no policy on
-- storage.objects opens `question-images`, so anon and signed-in clients cannot
-- list, read, upload, rename, or delete objects directly via the Storage API.
-- Images are uploaded/read only via short-lived signed URLs issued by the server
-- after role/resource authorization and file signature checks.
-- Limits: 5 MB per image; raster formats only (excludes SVG/HTML/PDF to avoid XSS).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'question-images',
  'question-images',
  false,
  5242880,
  array['image/png', 'image/jpeg', 'image/webp']
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;
