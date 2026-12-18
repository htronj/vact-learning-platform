-- T020.4: only the server can transition a checked file out of pending.
begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(20);

insert into auth.users (id, aud, role, email) values
  ('00000000-0000-4000-8000-000000002201', 'authenticated', 'authenticated', 'check-teacher@example.test'),
  ('00000000-0000-4000-8000-000000002202', 'authenticated', 'authenticated', 'check-admin@example.test');
insert into core.user_roles (user_id, role_id)
select fixture.user_id, r.id
from (values
  ('00000000-0000-4000-8000-000000002201'::uuid, 'Teacher'),
  ('00000000-0000-4000-8000-000000002202'::uuid, 'Admin')
) as fixture (user_id, role_name)
join core.roles as r on r.name = fixture.role_name;

select ok(
  has_function_privilege('service_role', 'api.finish_resource_upload(uuid, uuid, boolean, text, bigint)', 'EXECUTE')
    and not has_function_privilege('authenticated', 'api.finish_resource_upload(uuid, uuid, boolean, text, bigint)', 'EXECUTE')
    and not has_function_privilege('anon', 'api.finish_resource_upload(uuid, uuid, boolean, text, bigint)', 'EXECUTE'),
  'Only the service role can execute the finish RPC'
);
select ok(
  not has_any_column_privilege('authenticated', 'core.resources', 'UPDATE'),
  'Authenticated callers have no resource update privileges'
);

set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000003"}';
create temporary table checks on commit drop as
select label, started.*, auth.uid() as uploader
from (values ('accepted'), ('rejected')) as fixtures (label)
cross join lateral api.start_resource_upload(label, '', 'document', 'application/pdf', 999) as started;
grant select on checks to authenticated, service_role;
insert into storage.objects (bucket_id, name)
select 'temporary-uploads', object_key from checks;

-- Enable SQL deletes only in this test transaction so the Storage guard
-- does not mask the DELETE RLS behavior that the Storage API uses.
set local storage.allow_delete_query = 'true';
select results_eq(
  $$select * from api.get_pending_resource_upload(
      (select resource_id from checks where label = 'accepted'))$$,
  $$select object_key, 'application/pdf'::text from checks where label = 'accepted'$$,
  'The uploader can look up their pending key and type'
);
select is_empty(
  $$select name from storage.objects where bucket_id = 'temporary-uploads'
    and name in (select object_key from checks)$$,
  'The uploader cannot read their own temporary object'
);
select is_empty(
  $$delete from storage.objects where bucket_id = 'temporary-uploads'
    and name in (select object_key from checks) returning name$$,
  'The uploader cannot delete their own temporary object'
);
select throws_ok(
  $$insert into storage.objects (bucket_id, name)
    select 'documents', object_key from checks where label = 'accepted'$$,
  '42501', null, 'The uploader cannot insert the pending key into documents'
);
select throws_ok(
  $$select api.finish_resource_upload(resource_id, uploader, true, 'application/pdf', 123)
    from checks where label = 'accepted'$$,
  '42501', null, 'The uploader cannot call the finish RPC'
);
select throws_ok(
  $$update core.resources set status = 'ready'
    where id = (select resource_id from checks where label = 'accepted')$$,
  '42501', null, 'The uploader cannot set a pending resource to ready directly'
);

set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000002201"}';
select is_empty(
  $$select r.* from checks cross join lateral api.get_pending_resource_upload(resource_id) as r$$,
  'Another teacher cannot look up the uploader pending resources'
);
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000002202"}';
select is_empty(
  $$select r.* from checks cross join lateral api.get_pending_resource_upload(resource_id) as r$$,
  'An admin cannot confirm a resource on behalf of its uploader'
);

reset role;
-- Give the acceptance fixture stale type metadata to show that the checked
-- details replace both the declared size and the stored MIME.
update core.resources set file_type = 'image/png'
where id = (select resource_id from checks where label = 'accepted');

set local role service_role;
set local request.jwt.claims = '{"role":"service_role"}';
select throws_ok(
  $$select api.finish_resource_upload(
      resource_id, '00000000-0000-4000-8000-000000002201', true, 'application/pdf', 123)
    from checks where label = 'accepted'$$,
  'P0002', null, 'The finish RPC refuses the wrong uploader'
);
select throws_ok(
  $$select api.finish_resource_upload(resource_id, uploader, true, 'image/png', 123)
    from checks where label = 'accepted'$$,
  '22023', null, 'The finish RPC refuses a type that does not match the key extension'
);
select throws_ok(
  $$select api.finish_resource_upload(resource_id, uploader, true, 'application/pdf', 52428801)
    from checks where label = 'accepted'$$,
  '23514', null, 'The finish RPC refuses checked bytes over 50 MB'
);
select throws_ok(
  $$select api.finish_resource_upload(resource_id, uploader, true, 'application/pdf', 0)
    from checks where label = 'accepted'$$,
  '23514', null, 'The finish RPC refuses a zero checked size'
);
select lives_ok(
  $$select api.finish_resource_upload(resource_id, uploader, true, 'application/pdf', 123)
    from checks where label = 'accepted'$$,
  'The server can accept a pending resource'
);
select results_eq(
  $$select status, file_type, file_size from core.resources
    where id = (select resource_id from checks where label = 'accepted')$$,
  $$values ('ready'::text, 'application/pdf'::text, 123::bigint)$$,
  'Acceptance records the checked type and size'
);
select throws_ok(
  $$select api.finish_resource_upload(resource_id, uploader, false)
    from checks where label = 'accepted'$$,
  'P0002', null, 'The finish RPC refuses a second transition'
);
select lives_ok(
  $$select api.finish_resource_upload(resource_id, uploader, false)
    from checks where label = 'rejected'$$,
  'The server can reject a pending resource'
);
select results_eq(
  $$select status, file_type, file_size from core.resources
    where id = (select resource_id from checks where label = 'rejected')$$,
  $$values ('rejected'::text, 'application/pdf'::text, 999::bigint)$$,
  'Rejection preserves the original metadata'
);

reset role;
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000003"}';
select is_empty(
  $$select r.* from checks cross join lateral api.get_pending_resource_upload(resource_id) as r$$,
  'The uploader cannot look up resources after either transition'
);

select * from finish();
rollback;
