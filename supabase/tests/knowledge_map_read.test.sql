-- T078.3: knowledge map edges respect topic visibility and progress stays owner-scoped.
begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(13);

select ok(
  not has_table_privilege('anon', 'api.topic_prerequisites', 'SELECT')
  and has_table_privilege('authenticated', 'api.topic_prerequisites', 'SELECT')
  and not has_table_privilege('authenticated', 'api.topic_prerequisites', 'INSERT')
  and not has_table_privilege('authenticated', 'api.topic_prerequisites', 'UPDATE')
  and not has_table_privilege('authenticated', 'api.topic_prerequisites', 'DELETE'),
  'api.topic_prerequisites is read-only for signed-in users and closed to anon'
);

insert into auth.users (id, aud, role, email) values
  ('00000000-0000-4000-8000-000000007831', 'authenticated', 'authenticated', 'km-student-a@example.test'),
  ('00000000-0000-4000-8000-000000007832', 'authenticated', 'authenticated', 'km-student-b@example.test'),
  ('00000000-0000-4000-8000-000000007833', 'authenticated', 'authenticated', 'km-norole@example.test'),
  ('00000000-0000-4000-8000-000000007834', 'authenticated', 'authenticated', 'km-admin@example.test');

delete from core.user_roles
where user_id in (
  '00000000-0000-4000-8000-000000007833',
  '00000000-0000-4000-8000-000000007834'
);
insert into core.user_roles (user_id, role_id)
select '00000000-0000-4000-8000-000000007834'::uuid, id from core.roles where name = 'Admin';

insert into core.topics (id, subject_id, parent_id, name, status)
select fixture.id, s.id, fixture.parent_id, fixture.name, fixture.status
from (values
  ('00000000-0000-4000-8000-000000007841'::uuid, null::uuid, 'KM Foundation', 'published'),
  ('00000000-0000-4000-8000-000000007842'::uuid, null::uuid, 'KM Target', 'published'),
  ('00000000-0000-4000-8000-000000007843'::uuid, null::uuid, 'KM Draft', 'draft'),
  ('00000000-0000-4000-8000-000000007844'::uuid, '00000000-0000-4000-8000-000000007843'::uuid, 'KM Child Under Draft', 'published')
) as fixture (id, parent_id, name, status)
join core.subjects as s on s.code = 'math';

insert into core.topic_prerequisites (topic_id, prerequisite_topic_id) values
  ('00000000-0000-4000-8000-000000007842', '00000000-0000-4000-8000-000000007841'),
  ('00000000-0000-4000-8000-000000007843', '00000000-0000-4000-8000-000000007841'),
  ('00000000-0000-4000-8000-000000007842', '00000000-0000-4000-8000-000000007843'),
  ('00000000-0000-4000-8000-000000007844', '00000000-0000-4000-8000-000000007841');

insert into core.lessons (id, topic_id, title, content, sort_order, status, created_by) values
  ('00000000-0000-4000-8000-000000007851', '00000000-0000-4000-8000-000000007841', 'KM Lesson 1', 'Body', 1, 'published', '00000000-0000-4000-8000-000000000003');

insert into core.lesson_progress (user_id, lesson_id, status, progress_percent, completed_at) values
  ('00000000-0000-4000-8000-000000007831', '00000000-0000-4000-8000-000000007851', 'completed', 100, now());

set local role anon;
select throws_ok(
  'select topic_id from api.topic_prerequisites',
  '42501', null, 'Anonymous users cannot read api.topic_prerequisites'
);
reset role;

set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000007833"}';
select is_empty(
  $$select topic_id from api.topic_prerequisites
    where topic_id::text like '00000000-0000-4000-8000-00000000784%'$$,
  'A user without a role reads no prerequisite edges'
);
reset role;

set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000007831"}';
select results_eq(
  $$select prerequisite_topic_id, topic_id from api.topic_prerequisites
    where topic_id::text like '00000000-0000-4000-8000-00000000784%'
    order by prerequisite_topic_id, topic_id$$,
  $$values (
    '00000000-0000-4000-8000-000000007841'::uuid,
    '00000000-0000-4000-8000-000000007842'::uuid
  )$$,
  'Student sees only prerequisite edges whose two endpoints are both visible'
);
select is(
  (select count(*)::int from api.topic_prerequisites where topic_id = '00000000-0000-4000-8000-000000007843' or prerequisite_topic_id = '00000000-0000-4000-8000-000000007843'),
  0, 'Edges touching a draft topic are excluded'
);
select is_empty(
  $$select topic_id from core.topic_prerequisites
    where topic_id in ('00000000-0000-4000-8000-000000007843', '00000000-0000-4000-8000-000000007844')
       or prerequisite_topic_id = '00000000-0000-4000-8000-000000007843'$$,
  'Base-table RLS hides edges touching draft topics or children under draft topics'
);
select is_empty(
  $$select topic_id from api.topic_prerequisites
    where topic_id = '00000000-0000-4000-8000-000000007844'$$,
  'Edges touching a published topic under a draft parent are excluded from api.topic_prerequisites'
);
select is(
  (select count(*)::int from api.lesson_progress where lesson_id = '00000000-0000-4000-8000-000000007851'),
  1, 'Student A sees their own progress row for the map node'
);
select throws_ok(
  $$insert into api.topic_prerequisites (topic_id, prerequisite_topic_id)
    values ('00000000-0000-4000-8000-000000007841', '00000000-0000-4000-8000-000000007842')$$,
  '55000', null, 'Student cannot write through the read-only api.topic_prerequisites view'
);
reset role;

set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000007832"}';
select is_empty(
  $$select lesson_id from api.lesson_progress where lesson_id = '00000000-0000-4000-8000-000000007851'$$,
  'Student B cannot read Student A progress'
);
select results_eq(
  $$select prerequisite_topic_id, topic_id from api.topic_prerequisites
    where topic_id::text like '00000000-0000-4000-8000-00000000784%'$$,
  $$values (
    '00000000-0000-4000-8000-000000007841'::uuid,
    '00000000-0000-4000-8000-000000007842'::uuid
  )$$,
  'Student B reads the same public prerequisite graph structure'
);
reset role;

update core.topics set status = 'hidden' where id = '00000000-0000-4000-8000-000000007841';
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000007831"}';
select is_empty(
  $$select topic_id from api.topic_prerequisites
    where topic_id = '00000000-0000-4000-8000-000000007842'$$,
  'Hiding the prerequisite topic hides the edge from the map'
);
reset role;

set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000007834"}';
select is_empty(
  $$select topic_id from api.topic_prerequisites
    where topic_id = '00000000-0000-4000-8000-000000007843'
       or prerequisite_topic_id = '00000000-0000-4000-8000-000000007843'$$,
  'The learner view hides edges touching draft topics from Admin as well'
);
reset role;

select * from finish();
rollback;
