-- T020.3: starting uploads and the storage rule for pending objects.
begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(25);

insert into auth.users (id, aud, role, email) values
  ('00000000-0000-4000-8000-000000002101', 'authenticated', 'authenticated', 'upload-teacher-b@example.test'),
  ('00000000-0000-4000-8000-000000002102', 'authenticated', 'authenticated', 'upload-admin@example.test');
delete from core.user_roles where user_id in (
  '00000000-0000-4000-8000-000000002101', '00000000-0000-4000-8000-000000002102');
insert into core.user_roles (user_id, role_id)
select fixture.user_id, r.id
from (values
  ('00000000-0000-4000-8000-000000002101'::uuid, 'Teacher'),
  ('00000000-0000-4000-8000-000000002102'::uuid, 'Admin')
) as fixture (user_id, role_name)
join core.roles as r on r.name = fixture.role_name;

select results_eq(
  $$select public from storage.buckets where id = 'temporary-uploads'$$,
  $$values (false)$$,
  'The temporary-uploads bucket is private'
);
select ok(
  has_function_privilege('authenticated', 'api.start_resource_upload(text, text, text, text, bigint)', 'EXECUTE')
    and not has_function_privilege('anon', 'api.start_resource_upload(text, text, text, text, bigint)', 'EXECUTE'),
  'Only signed-in users may start uploads'
);
-- pgTAP runs in one session and cannot reproduce two concurrent transactions.
select ok(
  position('pg_advisory_xact_lock(' in definition) > 0
    and position('pg_advisory_xact_lock(' in definition)
      < position('select count(*) from core.resources' in definition),
  'Starting an upload takes the advisory transaction lock before counting pending uploads'
)
from (
  select pg_get_functiondef('api.start_resource_upload(text, text, text, text, bigint)'::regprocedure)
    as definition
) as upload_function;
select ok(
  not has_column_privilege('authenticated', 'core.resources', 'status', 'INSERT')
    and not has_column_privilege('authenticated', 'core.resources', 'uploaded_by', 'INSERT')
    and not has_table_privilege('authenticated', 'core.resources', 'UPDATE')
    and not has_table_privilege('authenticated', 'core.resources', 'DELETE'),
  'Clients cannot set status or uploader, nor change or delete resources'
);

-- The sample teacher starts a PDF upload.
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000003"}';
create temporary table started on commit drop as
select * from api.start_resource_upload('Đề cương', '', 'document', 'application/pdf', 120000);
select ok(
  (select object_key = resource_id::text || '.pdf' from started),
  'The object key is the generated resource id with its extension'
);
select results_eq(
  $$select r.status, r.uploaded_by, r.visibility, r.description from core.resources as r
    join started as s on s.resource_id = r.id$$,
  $$values ('pending'::text, '00000000-0000-4000-8000-000000000003'::uuid, 'private'::text, null::text)$$,
  'The upload is a private pending resource of the caller'
);
select throws_ok(
  $$select * from api.start_resource_upload('Exe', '', 'document', 'application/x-msdownload', 10)$$,
  '22023', null, 'Unsupported file types are refused'
);
select throws_ok(
  $$select * from api.start_resource_upload('Mismatch', '', 'document', 'image/png', 10)$$,
  '22023', null, 'A document must be a PDF'
);
select throws_ok(
  $$select * from api.start_resource_upload('Huge', '', 'document', 'application/pdf', 52428801)$$,
  '23514', null, 'Files over 50 MB are refused'
);
select throws_ok(
  $$insert into core.resources (id, title, resource_type, storage_path, file_type, file_size)
    values ('00000000-0000-4000-8000-000000002111', 'Chosen path', 'document',
      'documents/mine.pdf', 'application/pdf', 10)$$,
  '42501', null, 'A caller cannot pick their own object key'
);

select throws_ok(
  $$insert into core.resources (id, title, resource_type, storage_path, file_type, file_size)
    values ('00000000-0000-4000-8000-000000002112', 'Id mismatch', 'document',
      '00000000-0000-4000-8000-000000002113.pdf', 'application/pdf', 10)$$,
  '42501', null, 'The key must be the resource id'
);
select throws_ok(
  $$insert into core.resources (id, title, resource_type, storage_path, file_type, file_size)
    values ('00000000-0000-4000-8000-000000002114', 'Ext mismatch', 'document',
      '00000000-0000-4000-8000-000000002114.png', 'application/pdf', 10)$$,
  '42501', null, 'The key extension must match the file type'
);
grant select on started to authenticated;

-- Before the uploader acts, nobody else can create the object.
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000002101"}';
select throws_ok(
  $$insert into storage.objects (bucket_id, name) select 'temporary-uploads', object_key from started$$,
  '42501', null, 'Another teacher cannot upload to the pending key'
);
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000002102"}';
select throws_ok(
  $$insert into storage.objects (bucket_id, name) select 'temporary-uploads', object_key from started$$,
  '42501', null, 'An admin cannot upload to a teacher''s pending key'
);
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000003"}';

-- The storage rule: only the uploader, only their pending key, only here.
select lives_ok(
  $$insert into storage.objects (bucket_id, name)
    select 'temporary-uploads', object_key from started$$,
  'The uploader may create the object of their pending resource'
);
select throws_ok(
  $$insert into storage.objects (bucket_id, name)
    values ('temporary-uploads', '00000000-0000-4000-8000-0000000021ff.pdf')$$,
  '42501', null, 'No object can be created for a key without a pending resource'
);
select throws_ok(
  $$insert into storage.objects (bucket_id, name) select 'documents', object_key from started$$,
  '42501', null, 'The key cannot be used in another bucket'
);
-- No overwrite: a second object at the same key is a duplicate, and no
-- update policy exists for an upsert to fall back on.
select throws_ok(
  $$insert into storage.objects (bucket_id, name) select 'temporary-uploads', object_key from started$$,
  '23505', null, 'An existing object cannot be created again'
);
select is_empty(
  $$update storage.objects set metadata = '{}'::jsonb
    where bucket_id = 'temporary-uploads' returning name$$,
  'The uploader cannot overwrite the object'
);

-- Once the resource is no longer pending, no new object may be created.
reset role;
set local role authenticated;
create temporary table started2 on commit drop as
select * from api.start_resource_upload('Second', '', 'image', 'image/png', 100);
reset role;
update core.resources set status = 'rejected'
where id = (select resource_id from started2);
grant select on started2 to authenticated;
set local role authenticated;
select throws_ok(
  $$insert into storage.objects (bucket_id, name) select 'temporary-uploads', object_key from started2$$,
  '42501', null, 'A resource that is no longer pending accepts no object'
);

set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000002101"}';
select is_empty(
  $$select r.id from core.resources as r join started as s on s.resource_id = r.id$$,
  'Another teacher cannot see the upload'
);

-- Unfinished uploads are capped per person.
-- The sample teacher already holds one pending upload (the rejected one
-- no longer counts).
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000003"}';
select lives_ok(
  $$select api.start_resource_upload('Many ' || n, '', 'document', 'application/pdf', 10)
    from generate_series(1, 19) as n$$,
  'Up to 20 pending uploads are allowed'
);
select throws_ok(
  $$select * from api.start_resource_upload('One too many', '', 'document', 'application/pdf', 10)$$,
  '54000', null, 'The 21st pending upload is refused'
);

set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000001"}';
select throws_ok(
  $$select * from api.start_resource_upload('Student', '', 'document', 'application/pdf', 10)$$,
  '42501', null, 'A student cannot start uploads'
);

set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000002102"}';
select isnt_empty(
  $$select r.id from core.resources as r join started as s on s.resource_id = r.id$$,
  'An admin sees every upload'
);

select * from finish();
rollback;
