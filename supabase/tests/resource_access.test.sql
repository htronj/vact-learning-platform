begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(19);

insert into auth.users (id, aud, role, email) values
  ('00000000-0000-4000-8000-000000002901', 'authenticated', 'authenticated', 'resource-access-student@example.test'),
  ('00000000-0000-4000-8000-000000002902', 'authenticated', 'authenticated', 'resource-access-teacher@example.test'),
  ('00000000-0000-4000-8000-000000002903', 'authenticated', 'authenticated', 'resource-access-other-teacher@example.test'),
  ('00000000-0000-4000-8000-000000002904', 'authenticated', 'authenticated', 'resource-access-admin@example.test');

delete from core.user_roles where user_id in (
  '00000000-0000-4000-8000-000000002902',
  '00000000-0000-4000-8000-000000002903',
  '00000000-0000-4000-8000-000000002904'
);
insert into core.user_roles (user_id, role_id)
select fixture.user_id, r.id
from (values
  ('00000000-0000-4000-8000-000000002902'::uuid, 'Teacher'),
  ('00000000-0000-4000-8000-000000002903'::uuid, 'Teacher'),
  ('00000000-0000-4000-8000-000000002904'::uuid, 'Admin')
) as fixture(user_id, role_name)
join core.roles as r on r.name = fixture.role_name;

insert into core.subjects (id, code, name, sort_order) values
  ('00000000-0000-4000-8000-000000002910', 'access-fixtures', 'Access fixtures', 59);
insert into core.topics (id, subject_id, name, status) values
  ('00000000-0000-4000-8000-000000002911', '00000000-0000-4000-8000-000000002910', 'Visible topic', 'published'),
  ('00000000-0000-4000-8000-000000002912', '00000000-0000-4000-8000-000000002910', 'Draft topic', 'draft');

insert into core.resources (id, title, resource_type, storage_path, file_type,
  file_size, uploaded_by, status, visibility)
select ('00000000-0000-4000-8000-00000000' || resource)::uuid,
  title, 'document', 'access-' || resource || '.pdf', 'application/pdf', 1024,
  ('00000000-0000-4000-8000-00000000' || uploader)::uuid, status, visibility
from (values
  ('2921', 'Published for learners', '2902', 'published', 'learners'),
  ('2922', 'Pending', '2902', 'pending', 'learners'),
  ('2923', 'Ready for learners after publication', '2902', 'ready', 'learners'),
  ('2924', 'Private publication', '2902', 'published', 'private'),
  ('2925', 'Publication under a draft topic', '2902', 'published', 'learners'),
  ('2926', 'Archived', '2902', 'archived', 'learners'),
  ('2927', 'Rejected', '2902', 'rejected', 'learners'),
  ('2928', 'Another teacher''s ready resource', '2903', 'ready', 'private'),
  ('2929', 'Publication without a topic', '2902', 'published', 'learners'),
  ('2930', 'Publication under draft and visible topics', '2902', 'published', 'learners')
) as fixture(resource, title, uploader, status, visibility);

insert into core.topic_resources (topic_id, resource_id) values
  ('00000000-0000-4000-8000-000000002911', '00000000-0000-4000-8000-000000002921'),
  ('00000000-0000-4000-8000-000000002912', '00000000-0000-4000-8000-000000002925'),
  ('00000000-0000-4000-8000-000000002912', '00000000-0000-4000-8000-000000002930'),
  ('00000000-0000-4000-8000-000000002911', '00000000-0000-4000-8000-000000002930');

select throws_ok(
  $$update core.resources set status = 'draft' where id = '00000000-0000-4000-8000-000000002922'$$,
  '23514', null, 'Resources use pending instead of draft before the file check'
);
select ok(
  has_function_privilege('authenticated', 'api.get_resource_access(uuid)', 'EXECUTE')
    and not has_function_privilege('service_role', 'api.get_resource_access(uuid)', 'EXECUTE'),
  'Authenticated callers may execute the RPC; the server role may not'
);
set local role anon;
select throws_ok(
  $$select * from api.get_resource_access('00000000-0000-4000-8000-000000002921')$$,
  '42501', null, 'Anonymous callers cannot execute the RPC'
);
reset role;

set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000002901"}';
select is(
  (select storage_path from api.get_resource_access('00000000-0000-4000-8000-000000002921')),
  'access-2921.pdf', 'Student sees a publication for learners on a visible topic'
);
select is_empty(
  $$select * from api.get_resource_access('00000000-0000-4000-8000-000000002922')$$,
  'Student cannot access a pending upload'
);
select is_empty(
  $$select * from api.get_resource_access('00000000-0000-4000-8000-000000002923')$$,
  'Student cannot access a ready but unpublished resource'
);
select is_empty(
  $$select * from api.get_resource_access('00000000-0000-4000-8000-000000002924')$$,
  'Student cannot access a private publication'
);
select is_empty(
  $$select * from api.get_resource_access('00000000-0000-4000-8000-000000002925')$$,
  'Student cannot access a resource linked only to a draft topic'
);
select is_empty(
  $$select * from api.get_resource_access('00000000-0000-4000-8000-000000002926')$$,
  'Student cannot access an archived resource'
);
select is_empty(
  $$select * from api.get_resource_access('00000000-0000-4000-8000-000000002927')$$,
  'Student cannot access a rejected resource'
);
select is(
  (select storage_path from api.get_resource_access('00000000-0000-4000-8000-000000002929')),
  'access-2929.pdf', 'Student sees a publication for learners that has no topic'
);
select is(
  (select storage_path from api.get_resource_access('00000000-0000-4000-8000-000000002930')),
  'access-2930.pdf', 'One visible topic is enough even when another topic is a draft'
);

set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000002903"}';
select is(
  (select storage_path from api.get_resource_access('00000000-0000-4000-8000-000000002921')),
  'access-2921.pdf', 'Another teacher sees a publication for learners like any learner'
);

set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000002902"}';
select is(
  (select storage_path from api.get_resource_access('00000000-0000-4000-8000-000000002923')),
  'access-2923.pdf', 'Teacher can access their own ready resource'
);
select is_empty(
  $$select * from api.get_resource_access('00000000-0000-4000-8000-000000002928')$$,
  'Teacher cannot access another teacher''s ready resource'
);
select is_empty(
  $$select id from api.get_resource_access('00000000-0000-4000-8000-000000002922')
    union all select id from api.get_resource_access('00000000-0000-4000-8000-000000002927')$$,
  'Teacher cannot access their own pending or rejected resources'
);

set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000002904"}';
select is(
  (select storage_path from api.get_resource_access('00000000-0000-4000-8000-000000002928')),
  'access-2928.pdf', 'Admin can access a ready resource from any teacher'
);
select is(
  (select storage_path from api.get_resource_access('00000000-0000-4000-8000-000000002924')),
  'access-2924.pdf', 'Admin can access a private published resource'
);
select is_empty(
  $$select id from api.get_resource_access('00000000-0000-4000-8000-000000002922')
    union all select id from api.get_resource_access('00000000-0000-4000-8000-000000002927')
    union all select id from api.get_resource_access('00000000-0000-4000-8000-000000002926')$$,
  'Even Admin cannot access pending, rejected, or archived resources'
);
reset role;

select * from finish();
rollback;
