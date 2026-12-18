begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(22);

select ok(
  not has_table_privilege('anon', 'api.lessons', 'SELECT')
    and has_table_privilege('authenticated', 'api.lessons', 'SELECT')
    and not has_table_privilege('authenticated', 'api.lessons', 'INSERT')
    and not has_table_privilege('authenticated', 'api.lessons', 'UPDATE')
    and not has_table_privilege('authenticated', 'api.lessons', 'DELETE')
    and not has_table_privilege('service_role', 'api.lessons', 'SELECT'),
  'api.lessons is read-only for signed-in users and closed to anon'
);
select is_empty(
  $$select 1 from information_schema.columns
    where table_schema = 'api' and table_name = 'lessons'
      and column_name in ('status', 'created_by', 'created_at', 'updated_at')$$,
  'api.lessons exposes no status or author columns'
);

-- Users: seed teacher A (author of draft 1901), teacher B, a student, an
-- admin and a user with no role.
insert into auth.users (id, aud, role, email) values
  ('00000000-0000-4000-8000-000000001941', 'authenticated', 'authenticated', 'read-teacher-b@example.test'),
  ('00000000-0000-4000-8000-000000001942', 'authenticated', 'authenticated', 'read-student@example.test'),
  ('00000000-0000-4000-8000-000000001943', 'authenticated', 'authenticated', 'read-admin@example.test'),
  ('00000000-0000-4000-8000-000000001944', 'authenticated', 'authenticated', 'read-norole@example.test');
delete from core.user_roles where user_id in (
  '00000000-0000-4000-8000-000000001941', '00000000-0000-4000-8000-000000001942',
  '00000000-0000-4000-8000-000000001943', '00000000-0000-4000-8000-000000001944');
insert into core.user_roles (user_id, role_id)
select fixture.user_id, r.id
from (values
  ('00000000-0000-4000-8000-000000001941'::uuid, 'Teacher'),
  ('00000000-0000-4000-8000-000000001942'::uuid, 'Student'),
  ('00000000-0000-4000-8000-000000001943'::uuid, 'Admin')
) as fixture (user_id, role_name)
join core.roles as r on r.name = fixture.role_name;

-- A hidden branch with a published lesson inside it.
insert into core.topics (id, subject_id, parent_id, name, status)
select fixture.id, s.id, fixture.parent_id, fixture.name, fixture.status
from (values
  ('00000000-0000-4000-8000-000000001951'::uuid, null::uuid, 'Hidden root', 'draft'),
  ('00000000-0000-4000-8000-000000001952'::uuid, '00000000-0000-4000-8000-000000001951'::uuid, 'Under hidden', 'published')
) as fixture (id, parent_id, name, status)
join core.subjects as s on s.code = 'math';

-- Lessons by teacher A: 1901 draft (seed), 1961 published, 1962 published
-- under the hidden branch. Teacher B: 1963 published, 1964 draft.
insert into core.lessons (id, topic_id, title, content, sort_order, status, created_by) values
  ('00000000-0000-4000-8000-000000001961', '00000000-0000-4000-8000-000000001702', 'Published A', 'Body', 2, 'published', '00000000-0000-4000-8000-000000000003'),
  ('00000000-0000-4000-8000-000000001962', '00000000-0000-4000-8000-000000001952', 'Hidden branch A', 'Body', 1, 'published', '00000000-0000-4000-8000-000000000003'),
  ('00000000-0000-4000-8000-000000001963', '00000000-0000-4000-8000-000000001703', 'Published B', 'Body', 1, 'published', '00000000-0000-4000-8000-000000001941'),
  ('00000000-0000-4000-8000-000000001964', '00000000-0000-4000-8000-000000001703', 'Draft B', 'Body', 2, 'draft', '00000000-0000-4000-8000-000000001941');

set local role anon;
select throws_ok($$select id from api.lessons$$, '42501', null, 'Anon cannot read lessons');
reset role;

-- Student.
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000001942"}';
select results_eq(
  $$select title from api.lessons order by title$$,
  $$values ('Published A'::text), ('Published B'::text)$$,
  'A student reads only published lessons under visible topics'
);
select is_empty(
  $$select 1 from api.lessons where id in (
    '00000000-0000-4000-8000-000000001901', '00000000-0000-4000-8000-000000001964')$$,
  'A student cannot read drafts by id'
);
select is_empty(
  $$select 1 from api.lessons where id = '00000000-0000-4000-8000-000000001962'$$,
  'A student cannot read a published lesson under a hidden branch'
);
select is_empty($$select id from api.authoring_lessons$$, 'A student sees nothing in the authoring view');
select is_empty(
  $$select 1 from core.lessons where status = 'draft'$$,
  'Row security hides drafts from a student even on the base table'
);
reset role;

-- Teacher A (author).
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000003"}';
select results_eq(
  $$select title from api.lessons order by title$$,
  $$values ('Published A'::text), ('Published B'::text)$$,
  'A teacher reads the same published lessons as a student'
);
select results_eq(
  $$select title from api.authoring_lessons order by title$$,
  $$values ('Hidden branch A'::text), ('Khoảng cách từ điểm đến đường thẳng'::text), ('Published A'::text)$$,
  'A teacher sees only their own lessons, drafts included, in the authoring view'
);
select is_empty(
  $$select 1 from api.authoring_lessons where id in (
    '00000000-0000-4000-8000-000000001963', '00000000-0000-4000-8000-000000001964')$$,
  'A teacher cannot see other teachers'' lessons, published or not, in the authoring view'
);
update api.authoring_lessons set title = 'Hijacked' where id = '00000000-0000-4000-8000-000000001963';
-- The base table is not exposed, but it holds the grants: row security there
-- must still block writes to lessons the teacher can now read.
select is_empty(
  $$update core.lessons set title = 'Hijacked' where id = '00000000-0000-4000-8000-000000001963' returning id$$,
  'Reading a published lesson does not allow updating it on the base table'
);
select is_empty(
  $$delete from core.lessons where id = '00000000-0000-4000-8000-000000001963' returning id$$,
  'Reading a published lesson does not allow deleting it on the base table'
);
reset role;
select is(
  (select title from core.lessons where id = '00000000-0000-4000-8000-000000001963'),
  'Published B', 'Reading a published lesson does not let another teacher edit it'
);

-- Teacher B cannot see teacher A's draft.
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000001941"}';
select is_empty(
  $$select 1 from api.lessons where id = '00000000-0000-4000-8000-000000001901'
    union all
    select 1 from api.authoring_lessons where id = '00000000-0000-4000-8000-000000001901'
    union all
    select 1 from core.lessons where id = '00000000-0000-4000-8000-000000001901'$$,
  'Another teacher cannot read a draft through any path'
);
reset role;

-- Admin.
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000001943"}';
select is(
  (select count(*)::int from api.lessons), 2,
  'The learner view hides drafts from an admin too'
);
select is(
  (select count(*)::int from api.authoring_lessons), 5,
  'An admin sees every lesson in the authoring view'
);
reset role;

-- No role.
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000001944"}';
select is_empty($$select id from api.lessons$$, 'A user without a role reads no lessons');
select is_empty($$select id from api.authoring_lessons$$, 'A user without a role sees no authoring lessons');
reset role;

-- Publishing and hiding change what learners see.
update core.lessons set status = 'published' where id = '00000000-0000-4000-8000-000000001964';
update core.topics set status = 'draft' where id = '00000000-0000-4000-8000-000000001702';
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000001942"}';
select results_eq(
  $$select title from api.lessons order by title$$,
  $$values ('Draft B'::text), ('Published B'::text)$$,
  'A newly published lesson appears and lessons under a newly hidden topic disappear'
);
reset role;

update core.lessons set status = 'draft' where id = '00000000-0000-4000-8000-000000001963';
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000001942"}';
select results_eq(
  $$select title from api.lessons$$,
  $$values ('Draft B'::text)$$,
  'Moving a lesson back to draft hides it again'
);
select is_empty(
  $$select 1 from core.lessons where id = '00000000-0000-4000-8000-000000001963'$$,
  'An unpublished lesson is not readable from the base table either'
);
reset role;

select * from finish();
rollback;
