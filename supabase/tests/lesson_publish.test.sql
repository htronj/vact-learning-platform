begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(15);

select ok(
  has_column_privilege('authenticated', 'api.authoring_lessons', 'status', 'UPDATE')
    and not has_column_privilege('authenticated', 'api.authoring_lessons', 'created_by', 'UPDATE')
    and not has_column_privilege('anon', 'api.authoring_lessons', 'status', 'UPDATE'),
  'Signed-in users may write status; author stays fixed; anon has no access'
);

-- Teacher B, a student and an admin; seed teacher A wrote draft 1901.
insert into auth.users (id, aud, role, email) values
  ('00000000-0000-4000-8000-000000001971', 'authenticated', 'authenticated', 'pub-teacher-b@example.test'),
  ('00000000-0000-4000-8000-000000001972', 'authenticated', 'authenticated', 'pub-student@example.test'),
  ('00000000-0000-4000-8000-000000001973', 'authenticated', 'authenticated', 'pub-admin@example.test');
delete from core.user_roles where user_id in (
  '00000000-0000-4000-8000-000000001971', '00000000-0000-4000-8000-000000001972',
  '00000000-0000-4000-8000-000000001973');
insert into core.user_roles (user_id, role_id)
select fixture.user_id, r.id
from (values
  ('00000000-0000-4000-8000-000000001971'::uuid, 'Teacher'),
  ('00000000-0000-4000-8000-000000001972'::uuid, 'Student'),
  ('00000000-0000-4000-8000-000000001973'::uuid, 'Admin')
) as fixture (user_id, role_name)
join core.roles as r on r.name = fixture.role_name;

insert into core.lessons (id, topic_id, title, content, created_by) values
  ('00000000-0000-4000-8000-000000001981', '00000000-0000-4000-8000-000000001702', 'Empty A', null, '00000000-0000-4000-8000-000000000003'),
  ('00000000-0000-4000-8000-000000001982', '00000000-0000-4000-8000-000000001702', 'Blank A', E' \n\t', '00000000-0000-4000-8000-000000000003');

-- The student cannot see the draft before it is published.
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000001972"}';
select is_empty(
  $$select id from api.lessons where id = '00000000-0000-4000-8000-000000001901'$$,
  'Before publishing, the student does not see the draft'
);
select is_empty(
  $$update api.authoring_lessons set status = 'published'
    where id = '00000000-0000-4000-8000-000000001901' returning id$$,
  'A student cannot publish'
);

-- Another teacher cannot publish it either.
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000001971"}';
select is_empty(
  $$update api.authoring_lessons set status = 'published'
    where id = '00000000-0000-4000-8000-000000001901' returning id$$,
  'Another teacher cannot publish the lesson'
);
select is_empty(
  $$update core.lessons set status = 'published'
    where id = '00000000-0000-4000-8000-000000001901' returning id$$,
  'Another teacher cannot publish it on the base table either'
);

-- The author publishes; lessons without content are refused.
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000003"}';
select throws_ok(
  $$update api.authoring_lessons set status = 'published'
    where id = '00000000-0000-4000-8000-000000001981'$$,
  '23514', null, 'A lesson without content cannot be published'
);
select throws_ok(
  $$update api.authoring_lessons set status = 'published'
    where id = '00000000-0000-4000-8000-000000001982'$$,
  '23514', null, 'A lesson with only whitespace cannot be published'
);
select results_eq(
  $$update api.authoring_lessons set status = 'published'
    where id = '00000000-0000-4000-8000-000000001901' returning status$$,
  $$values ('published'::text)$$,
  'The author publishes their lesson'
);
select throws_ok(
  $$update api.authoring_lessons set content = '' where id = '00000000-0000-4000-8000-000000001901'$$,
  '23514', null, 'A published lesson cannot lose its content'
);

-- A teacher cannot publish under a hidden topic.
reset role;
insert into core.topics (id, subject_id, name, status)
select '00000000-0000-4000-8000-000000001983', s.id, 'Hidden for publish', 'draft'
from core.subjects as s where s.code = 'math';
alter table core.lessons disable trigger lessons_touch;
insert into core.lessons (id, topic_id, title, content, created_by, created_at, updated_at) values
  ('00000000-0000-4000-8000-000000001984', '00000000-0000-4000-8000-000000001983', 'Under hidden', 'Body',
   '00000000-0000-4000-8000-000000000003', now(), now());
alter table core.lessons enable trigger lessons_touch;
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000003"}';
select throws_ok(
  $$update api.authoring_lessons set status = 'published'
    where id = '00000000-0000-4000-8000-000000001984'$$,
  '42501', null, 'A teacher cannot publish a lesson under a hidden topic'
);

-- Now every role reads it from the learner view.
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000001972"}';
select results_eq(
  $$select title from api.lessons where id = '00000000-0000-4000-8000-000000001901'$$,
  $$values ('Khoảng cách từ điểm đến đường thẳng'::text)$$,
  'After publishing, the student reads the lesson'
);
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000001971"}';
select is(
  (select count(*)::int from api.lessons where id = '00000000-0000-4000-8000-000000001901'),
  1, 'Another teacher reads the published lesson'
);

-- An admin can unpublish any lesson; it disappears for learners again.
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000001973"}';
select results_eq(
  $$update api.authoring_lessons set status = 'draft'
    where id = '00000000-0000-4000-8000-000000001901' returning status$$,
  $$values ('draft'::text)$$,
  'An admin returns the lesson to draft'
);
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000001972"}';
select is_empty(
  $$select id from api.lessons where id = '00000000-0000-4000-8000-000000001901'$$,
  'After unpublishing, the student no longer sees it'
);
reset role;
select throws_ok(
  $$update core.lessons set status = 'archived' where id = '00000000-0000-4000-8000-000000001901'$$,
  '23514', null, 'Only draft and published are valid'
);

select * from finish();
rollback;
