begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(26);

select ok(
  not has_table_privilege('anon', 'api.topics', 'SELECT')
  and has_table_privilege('authenticated', 'api.topics', 'SELECT')
  and not has_table_privilege('authenticated', 'api.topics', 'INSERT')
  and not has_table_privilege('authenticated', 'api.topics', 'UPDATE')
  and not has_table_privilege('authenticated', 'api.topics', 'DELETE'),
  'api.topics is read-only for signed-in users and closed to anon'
);

select is_empty(
  $$select 1 from information_schema.columns
    where table_schema = 'api' and table_name = 'topics' and column_name = 'status'$$,
  'api.topics does not expose the status column'
);

insert into core.topics (id, subject_id, parent_id, name, status)
select fixture.id, s.id, fixture.parent_id, fixture.name, fixture.status
from (values
  ('00000000-0000-4000-8000-000000001801'::uuid, null::uuid, 'Read root', 'published'),
  ('00000000-0000-4000-8000-000000001802'::uuid, '00000000-0000-4000-8000-000000001801'::uuid, 'Read branch', null),
  ('00000000-0000-4000-8000-000000001803'::uuid, '00000000-0000-4000-8000-000000001802'::uuid, 'Read leaf', null),
  ('00000000-0000-4000-8000-000000001804'::uuid, '00000000-0000-4000-8000-000000001801'::uuid, 'Draft child', 'draft')
) as fixture (id, parent_id, name, status)
join core.subjects as s on s.code = 'math';

select is(
  (select status from core.topics where id = '00000000-0000-4000-8000-000000001701'),
  'published', 'Existing seed topics are backfilled to published'
);

insert into core.topics (id, subject_id, parent_id, name)
select '00000000-0000-4000-8000-000000001805', id, '00000000-0000-4000-8000-000000001801', 'Default topic'
from core.subjects where code = 'math';

select is(
  (select status from core.topics where id = '00000000-0000-4000-8000-000000001805'),
  'published', 'A new topic is published by default'
);

insert into auth.users (id, aud, role, email) values
  ('00000000-0000-4000-8000-000000001811', 'authenticated', 'authenticated', 'read-student@example.test'),
  ('00000000-0000-4000-8000-000000001812', 'authenticated', 'authenticated', 'read-teacher@example.test'),
  ('00000000-0000-4000-8000-000000001813', 'authenticated', 'authenticated', 'read-admin@example.test'),
  ('00000000-0000-4000-8000-000000001814', 'authenticated', 'authenticated', 'read-norole@example.test');

delete from core.user_roles
where user_id in (
  '00000000-0000-4000-8000-000000001812',
  '00000000-0000-4000-8000-000000001813',
  '00000000-0000-4000-8000-000000001814'
);

insert into core.user_roles (user_id, role_id)
select '00000000-0000-4000-8000-000000001812'::uuid, id from core.roles where name = 'Teacher'
union all
select '00000000-0000-4000-8000-000000001813'::uuid, id from core.roles where name = 'Admin';

set local role anon;
select throws_ok(
  'select id from api.topics',
  '42501', null, 'Anonymous users cannot read api.topics'
);
reset role;

set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000001811"}';

select results_eq(
  $$select name, subject_code from api.topics
    where id::text like '00000000-0000-4000-8000-00000000180%' order by id$$,
  $$values ('Read root'::text, 'math'::text), ('Read branch', 'math'), ('Read leaf', 'math'),
    ('Default topic', 'math')$$,
  'Student reads published and unset-status topics with the subject code'
);
select is_empty(
  $$select id from api.topics where id = '00000000-0000-4000-8000-000000001804'$$,
  'Student cannot see a draft topic'
);
reset role;
update core.topics set status = 'hidden' where id = '00000000-0000-4000-8000-000000001805';
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000001811"}';
select is_empty(
  $$select id from api.topics where id = '00000000-0000-4000-8000-000000001805'$$,
  'A topic changed to another status is hidden from students'
);
select is_empty(
  $$select id from core.topics where id = '00000000-0000-4000-8000-000000001804'$$,
  'RLS hides the draft topic from a student on the base table too'
);
select is_empty('select id from api.admin_topics', 'Student still cannot read the admin view');
update api.admin_topics set name = 'Student renamed' where id = '00000000-0000-4000-8000-000000001801';
reset role;
select is(
  (select name from core.topics where id = '00000000-0000-4000-8000-000000001801'),
  'Read root', 'Student update through the admin view changes no row'
);
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000001811"}';
select throws_ok(
  $$insert into api.topics (subject_id, name)
    select id, 'Denied' from api.subjects where code = 'math'$$,
  '55000', null, 'Student cannot write through the read-only api.topics view'
);
reset role;

set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000001812"}';
select is(
  (select count(*)::int from api.topics where id::text like '00000000-0000-4000-8000-00000000180%'),
  3, 'Teacher reads the same published topics'
);
select is_empty('select id from api.admin_topics', 'Teacher cannot read the admin view');
reset role;

set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000001814"}';
select is_empty(
  $$select id from api.topics where id::text like '00000000-0000-4000-8000-00000000180%'$$,
  'A user without a role reads no topics'
);
reset role;

set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000001813"}';
select is_empty(
  $$select id from api.topics where id = '00000000-0000-4000-8000-000000001804'$$,
  'The learner view hides drafts from Admin as well'
);
select is(
  (select status from api.admin_topics where id = '00000000-0000-4000-8000-000000001804'),
  'draft', 'Admin still reads drafts through the admin view'
);
select lives_ok(
  $$update api.admin_topics set name = 'Draft child renamed'
    where id = '00000000-0000-4000-8000-000000001804'$$,
  'Admin can still update through the admin view'
);
select is(
  (select name from api.admin_topics where id = '00000000-0000-4000-8000-000000001804'),
  'Draft child renamed', 'The admin update changed the row'
);
select lives_ok(
  $$insert into api.admin_topics (subject_id, name)
    select id, 'Admin insert' from api.subjects where code = 'math'$$,
  'Admin can insert through the admin view'
);
select lives_ok(
  $$delete from api.admin_topics where name = 'Admin insert'$$,
  'Admin can delete through the admin view'
);
reset role;

-- Hiding a parent hides its whole branch (1804 is a draft child of 1801).
insert into core.topics (id, subject_id, parent_id, name)
select fixture.id, s.id, fixture.parent_id, fixture.name
from (values
  ('00000000-0000-4000-8000-000000001807'::uuid, '00000000-0000-4000-8000-000000001804'::uuid, 'Under draft'),
  ('00000000-0000-4000-8000-000000001808'::uuid, '00000000-0000-4000-8000-000000001807'::uuid, 'Grandchild under draft')
) as fixture (id, parent_id, name)
join core.subjects as s on s.code = 'math';

set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000001811"}';
select is_empty(
  $$select id from api.topics where id in (
    '00000000-0000-4000-8000-000000001807', '00000000-0000-4000-8000-000000001808')$$,
  'A hidden parent hides its published child and grandchild from students'
);
select is(
  (select count(*)::int from core.topics where id in (
    '00000000-0000-4000-8000-000000001807', '00000000-0000-4000-8000-000000001808')),
  2, 'Base-table RLS alone still allows the published rows, so the view must filter the branch'
);
reset role;

set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000001813"}';
select is(
  (select count(*)::int from api.admin_topics where id in (
    '00000000-0000-4000-8000-000000001807', '00000000-0000-4000-8000-000000001808')),
  2, 'Admin still sees the hidden branch through the admin view'
);
select is_empty(
  $$select id from api.topics where id = '00000000-0000-4000-8000-000000001808'$$,
  'The learner view hides the branch from Admin as well'
);
reset role;

update core.topics set status = 'published' where id = '00000000-0000-4000-8000-000000001804';

set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000001811"}';
select is(
  (select count(*)::int from api.topics where id in (
    '00000000-0000-4000-8000-000000001804',
    '00000000-0000-4000-8000-000000001807',
    '00000000-0000-4000-8000-000000001808')),
  3, 'Re-publishing the parent restores the whole branch'
);
reset role;

select * from finish();
rollback;
