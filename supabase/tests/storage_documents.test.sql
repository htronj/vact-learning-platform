-- T020.2: the documents bucket is private and closed to clients.
begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(11);

select results_eq(
  $$select public, file_size_limit from storage.buckets where id = 'documents'$$,
  $$values (false, 52428800::bigint)$$,
  'The documents bucket exists, is private and caps files at 50 MB'
);
select ok(
  (select 'application/pdf' = any (allowed_mime_types)
     and not 'text/html' = any (allowed_mime_types)
     and not 'application/x-msdownload' = any (allowed_mime_types)
   from storage.buckets where id = 'documents'),
  'Only document and image types are allowed'
);
select ok(
  not exists (
    select 1 from pg_catalog.pg_policies
    where schemaname = 'storage'
      and (coalesce(qual, '') ilike '%documents%' or coalesce(with_check, '') ilike '%documents%')
  ),
  'No storage policy opens the documents bucket'
);
select ok(
  not exists (
    select 1 from pg_catalog.pg_policies
    where schemaname = 'storage' and tablename = 'objects'
      and ('anon' = any (roles) or 'public' = any (roles))
  ),
  'No storage object policy applies to anon or public'
);
-- Only the narrow temporary-uploads insert rule (T020.3) exists, so no
-- generic rule that never names 'documents' can open this bucket.
select results_eq(
  $$select policyname::text collate "C", cmd::text collate "C" from pg_catalog.pg_policies
    where schemaname = 'storage' and tablename = 'objects'$$,
  $$values ('temporary_uploads_insert_pending'::text collate "C", 'INSERT'::text collate "C")$$,
  'storage.objects has only the pending-upload insert policy'
);

-- A stored object, as the server would place it.
insert into storage.objects (bucket_id, name, owner_id)
values ('documents', '6f2b1c3e-1a2b-4c3d-8e9f-0a1b2c3d4e5f.pdf', null);

set local role anon;
select is_empty(
  $$select name from storage.objects where bucket_id = 'documents'$$,
  'Anon cannot see document objects'
);
reset role;

set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000003"}';
select is_empty(
  $$select name from storage.objects where bucket_id = 'documents'$$,
  'A signed-in user cannot see document objects directly'
);
select throws_ok(
  $$insert into storage.objects (bucket_id, name) values ('documents', 'x.pdf')$$,
  '42501', null, 'A signed-in user cannot upload directly'
);
select is_empty(
  $$update storage.objects set name = 'renamed.pdf' where bucket_id = 'documents' returning name$$,
  'A signed-in user cannot rename a document object'
);
-- Storage itself refuses SQL deletes; RLS would also leave nothing to delete.
select throws_like(
  $$delete from storage.objects where bucket_id = 'documents'$$,
  'Direct deletion from storage tables is not allowed%',
  'A signed-in user cannot delete a document object'
);
reset role;

set local role anon;
select throws_ok(
  $$insert into storage.objects (bucket_id, name) values ('documents', 'y.pdf')$$,
  '42501', null, 'Anon cannot upload directly'
);

select * from finish();
rollback;
