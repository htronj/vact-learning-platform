-- T020.2: private bucket for learning documents (Word §53, §55).
-- The bucket is private: no public URL serves its objects. No policy on
-- storage.objects mentions it, so anon and signed-in users can neither list,
-- read, upload, change nor delete objects there through the Storage API.
-- Access arrives only through short-lived signed URLs that the server issues
-- after its own permission checks (T020.3 upload, T020.7 download), each of
-- which adds the narrowest policy or server path it needs.
-- Limits match core.resources: 50 MB per file (Supabase Free per-file cap)
-- and the document and image types the library accepts; content checks
-- (magic bytes) follow in T020.4.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'documents',
  'documents',
  false,
  52428800,
  array['application/pdf', 'image/png', 'image/jpeg', 'image/webp']
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;
