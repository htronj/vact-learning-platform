begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(28);

-- Sample teacher (seed) authored lesson 1901; add another teacher, a student
-- and an admin.
insert into auth.users (id, aud, role, email) values
  ('00000000-0000-4000-8000-000000001921', 'authenticated', 'authenticated', 'author-teacher-b@example.test'),
  ('00000000-0000-4000-8000-000000001922', 'authenticated', 'authenticated', 'author-student@example.test'),
  ('00000000-0000-4000-8000-000000001923', 'authenticated', 'authenticated', 'author-admin@example.test');
delete from core.user_roles where user_id in (
  '00000000-0000-4000-8000-000000001921', '00000000-0000-4000-8000-000000001922',
  '00000000-0000-4000-8000-000000001923');
insert into core.user_roles (user_id, role_id)
select fixture.user_id, r.id
from (values
  ('00000000-0000-4000-8000-000000001921'::uuid, 'Teacher'),
  ('00000000-0000-4000-8000-000000001922'::uuid, 'Student'),
  ('00000000-0000-4000-8000-000000001923'::uuid, 'Admin')
) as fixture (user_id, role_name)
join core.roles as r on r.name = fixture.role_name;

select ok(
  not has_table_privilege('anon', 'api.authoring_lessons', 'SELECT')
    and has_table_privilege('authenticated', 'api.authoring_lessons', 'SELECT')
    and has_column_privilege('authenticated', 'api.authoring_lessons', 'title', 'UPDATE')
    and not has_column_privilege('authenticated', 'api.authoring_lessons', 'created_by', 'INSERT')
    and not has_column_privilege('authenticated', 'api.authoring_lessons', 'status', 'INSERT')
    and not has_table_privilege('service_role', 'api.authoring_lessons', 'SELECT'),
  'The authoring view is closed to anon, keeps the author fixed and inserts drafts only'
);

set local role anon;
select throws_ok($$select id from api.authoring_lessons$$, '42501', null, 'Anon cannot read authoring lessons');
reset role;

-- Teacher A (seed author).
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000003"}';
select results_eq(
  $$select id from api.authoring_lessons$$,
  $$values ('00000000-0000-4000-8000-000000001901'::uuid)$$,
  'A teacher sees their own lessons'
);
insert into api.authoring_lessons (topic_id, title, content)
values ('00000000-0000-4000-8000-000000001702', 'Teacher A draft', 'Body');
select results_eq(
  $$select created_by, status from api.authoring_lessons where title = 'Teacher A draft'$$,
  $$values ('00000000-0000-4000-8000-000000000003'::uuid, 'draft'::text)$$,
  'A teacher creates drafts under their own name'
);
select throws_ok(
  $$insert into api.authoring_lessons (topic_id, title, created_by)
    values ('00000000-0000-4000-8000-000000001702', 'Spoof', '00000000-0000-4000-8000-000000001921')$$,
  '42501', null, 'A teacher cannot set the author'
);
select throws_ok(
  $$update api.authoring_lessons set created_at = now() where title = 'Teacher A draft'$$,
  '42501', null, 'A teacher cannot change timestamps through CRUD'
);
update api.authoring_lessons set title = 'Teacher A edited' where title = 'Teacher A draft';
select is(
  (select count(*)::int from api.authoring_lessons where title = 'Teacher A edited'),
  1, 'A teacher can edit their own lesson'
);
select throws_ok(
  $$insert into api.authoring_lessons (topic_id, title)
    values ('00000000-0000-4000-8000-0000000019ff', 'Missing topic')$$,
  '42501', null, 'For a teacher a missing topic fails like a hidden one'
);
reset role;

-- A hidden branch: 1931 is hidden, 1932 is published under it.
insert into core.topics (id, subject_id, parent_id, name, status)
select fixture.id, s.id, fixture.parent_id, fixture.name, fixture.status
from (values
  ('00000000-0000-4000-8000-000000001931'::uuid, null::uuid, 'Hidden root', 'draft'),
  ('00000000-0000-4000-8000-000000001932'::uuid, '00000000-0000-4000-8000-000000001931'::uuid, 'Under hidden', 'published')
) as fixture (id, parent_id, name, status)
join core.subjects as s on s.code = 'math';

set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000003"}';
select throws_ok(
  $$insert into api.authoring_lessons (topic_id, title)
    values ('00000000-0000-4000-8000-000000001931', 'Into hidden topic')$$,
  '42501', null, 'A teacher cannot add a lesson under a hidden topic'
);
select throws_ok(
  $$insert into api.authoring_lessons (topic_id, title)
    values ('00000000-0000-4000-8000-000000001932', 'Into hidden branch')$$,
  '42501', null, 'A teacher cannot add a lesson under a hidden branch'
);
select throws_ok(
  $$update api.authoring_lessons set topic_id = '00000000-0000-4000-8000-000000001931'
    where title = 'Teacher A edited'$$,
  '42501', null, 'A teacher cannot move a lesson under a hidden topic'
);
reset role;

-- Teacher B.
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000001921"}';
select is_empty($$select id from api.authoring_lessons$$, 'A teacher does not see other teachers'' lessons');
update api.authoring_lessons set title = 'Hijacked' where id = '00000000-0000-4000-8000-000000001901';
delete from api.authoring_lessons where title = 'Teacher A edited';
insert into api.authoring_lessons (topic_id, title, content)
values ('00000000-0000-4000-8000-000000001703', 'Teacher B draft', 'Body');
reset role;
select is(
  (select title from core.lessons where id = '00000000-0000-4000-8000-000000001901'),
  'Khoảng cách từ điểm đến đường thẳng', 'Another teacher cannot change the lesson'
);
select is(
  (select count(*)::int from core.lessons where title = 'Teacher A edited'),
  1, 'Another teacher cannot delete the lesson'
);

-- Student.
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000001922"}';
select is_empty($$select id from api.authoring_lessons$$, 'A student sees no authoring lessons');
update api.authoring_lessons set content = 'Student edit' where id = '00000000-0000-4000-8000-000000001901';
delete from api.authoring_lessons where id = '00000000-0000-4000-8000-000000001901';
select throws_ok(
  $$insert into api.authoring_lessons (topic_id, title)
    values ('00000000-0000-4000-8000-000000001702', 'Student lesson')$$,
  '42501', null, 'A student cannot create lessons'
);
reset role;
select results_eq(
  $$select content from core.lessons where id = '00000000-0000-4000-8000-000000001901'$$,
  $$values ('Nội dung minh họa cho môi trường local.'::text)$$,
  'A student cannot change or delete a lesson'
);

-- Admin.
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000001923"}';
select is(
  (select count(*)::int from api.authoring_lessons),
  3, 'An admin sees every lesson'
);
update api.authoring_lessons set sort_order = 5 where title = 'Teacher B draft';
select is(
  (select sort_order from api.authoring_lessons where title = 'Teacher B draft'),
  5, 'An admin can edit any lesson'
);
insert into api.authoring_lessons (topic_id, title)
values ('00000000-0000-4000-8000-000000001704', 'Admin draft');
select is(
  (select created_by from api.authoring_lessons where title = 'Admin draft'),
  '00000000-0000-4000-8000-000000001923'::uuid,
  'An admin authors their own lessons'
);
select lives_ok(
  $$insert into api.authoring_lessons (topic_id, title)
    values ('00000000-0000-4000-8000-000000001931', 'Admin hidden draft')$$,
  'An admin can prepare a lesson under a hidden topic'
);
reset role;

-- Publish directly to test the delete rule (publishing itself: lesson_publish).
update core.lessons set status = 'published' where title = 'Teacher B draft';

set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000001923"}';
delete from api.authoring_lessons where title = 'Teacher B draft';
delete from api.authoring_lessons where title = 'Admin draft';
reset role;
select is(
  (select count(*)::int from core.lessons where title = 'Teacher B draft'),
  1, 'Published lessons cannot be deleted, even by an admin'
);
select is_empty(
  $$select 1 from core.lessons where title = 'Admin draft'$$,
  'An admin can delete a draft'
);

set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000001921"}';
delete from api.authoring_lessons where title = 'Teacher B draft';
reset role;
select is(
  (select count(*)::int from core.lessons where title = 'Teacher B draft'),
  1, 'The author cannot delete a published lesson'
);

set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000003"}';
delete from api.authoring_lessons where title = 'Teacher A edited';
reset role;
select is_empty(
  $$select 1 from core.lessons where title = 'Teacher A edited'$$,
  'A teacher can delete their own draft'
);

-- A user who lost the Teacher role keeps nothing.
delete from core.user_roles where user_id = '00000000-0000-4000-8000-000000000003';
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000003"}';
select is_empty($$select id from api.authoring_lessons$$, 'A former teacher cannot read their lessons');
update api.authoring_lessons set title = 'After role removal' where id = '00000000-0000-4000-8000-000000001901';
reset role;
select is_empty(
  $$select 1 from core.lessons where title = 'After role removal'$$,
  'A former teacher cannot edit their lessons'
);

select ok(
  (select count(*) = 1 from core.lessons where id = '00000000-0000-4000-8000-000000001901'),
  'The seed lesson survives every unauthorized delete'
);

select * from finish();
rollback;
