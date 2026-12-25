-- T027.1: the question-images bucket is private, image-only, and closed to clients.
begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(10);

-- 1-2. Private bucket exists with 5 MB limit and raster-image MIME allowlist only.
select results_eq(
  $$select public, file_size_limit from storage.buckets where id = 'question-images'$$,
  $$values (false, 5242880::bigint)$$,
  'The question-images bucket exists, is private, and caps files at 5 MB'
);

select ok(
  (select cardinality(allowed_mime_types) = 3
     and 'image/png' = any (allowed_mime_types)
     and 'image/jpeg' = any (allowed_mime_types)
     and 'image/webp' = any (allowed_mime_types)
     and not 'image/svg+xml' = any (allowed_mime_types)
     and not 'application/pdf' = any (allowed_mime_types)
     and not 'text/html' = any (allowed_mime_types)
   from storage.buckets where id = 'question-images'),
  'Only PNG, JPEG, and WebP raster images are allowed (SVG/PDF/HTML excluded)'
);

-- 3-4. No storage policy opens question-images or applies to anon/public.
select ok(
  not exists (
    select 1 from pg_catalog.pg_policies
    where schemaname = 'storage'
      and (coalesce(qual, '') ilike '%question-images%' or coalesce(with_check, '') ilike '%question-images%')
  ),
  'No storage policy opens the question-images bucket'
);

select ok(
  not exists (
    select 1 from pg_catalog.pg_policies
    where schemaname = 'storage' and tablename = 'objects'
      and ('anon' = any (roles) or 'public' = any (roles))
  ),
  'No storage object policy applies to anon or public'
);

-- Seed one object as the server would place it.
insert into storage.objects (bucket_id, name, owner_id)
values ('question-images', '00000000-0000-4000-8000-000000002791.png', null);

-- 5-6. Anon cannot read or upload objects in question-images.
set local role anon;
select is_empty(
  $$select name from storage.objects where bucket_id = 'question-images'$$,
  'Anon cannot list or read question-images objects'
);

select throws_ok(
  $$insert into storage.objects (bucket_id, name) values ('question-images', 'anon.png')$$,
  '42501', null, 'Anon cannot upload directly to question-images'
);
reset role;

-- 7-10. Signed-in user cannot read, upload, rename, or delete objects directly.
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000003"}';

select is_empty(
  $$select name from storage.objects where bucket_id = 'question-images'$$,
  'A signed-in user cannot list or read question-images objects directly'
);

select throws_ok(
  $$insert into storage.objects (bucket_id, name) values ('question-images', 'direct.png')$$,
  '42501', null, 'A signed-in user cannot upload directly to question-images'
);

select is_empty(
  $$update storage.objects set name = 'renamed.png' where bucket_id = 'question-images' returning name$$,
  'A signed-in user cannot rename a question-images object'
);

select throws_like(
  $$delete from storage.objects where bucket_id = 'question-images'$$,
  'Direct deletion from storage tables is not allowed%',
  'A signed-in user cannot delete a question-images object'
);

reset role;
reset request.jwt.claims;

select * from finish();
rollback;
