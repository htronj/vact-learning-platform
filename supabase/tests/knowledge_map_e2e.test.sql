-- T078.7: end-to-end DB fixture for multi-branch DAG, cycle rejection, and
-- cross-user progress isolation on the knowledge map.
begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(10);

insert into auth.users (id, aud, role, email) values
  ('00000000-0000-4000-8000-000000007871', 'authenticated', 'authenticated', 't0787-student-a@example.test'),
  ('00000000-0000-4000-8000-000000007872', 'authenticated', 'authenticated', 't0787-student-b@example.test');

insert into core.topics (id, subject_id, parent_id, name, sort_order, status)
select fixture.id, s.id, null, fixture.name, fixture.sort_order, 'published'
from (values
  ('00000000-0000-4000-8000-000000007881'::uuid, 'T078.7 Node A', 101),
  ('00000000-0000-4000-8000-000000007882'::uuid, 'T078.7 Node B', 102),
  ('00000000-0000-4000-8000-000000007883'::uuid, 'T078.7 Node C', 103),
  ('00000000-0000-4000-8000-000000007884'::uuid, 'T078.7 Node D', 104)
) as fixture (id, name, sort_order)
join core.subjects as s on s.code = 'math';

-- Diamond DAG: A -> B, A -> C, B -> D, C -> D (multiple branches, acyclic).
select lives_ok(
  $$insert into core.topic_prerequisites (topic_id, prerequisite_topic_id) values
    ('00000000-0000-4000-8000-000000007882', '00000000-0000-4000-8000-000000007881'),
    ('00000000-0000-4000-8000-000000007883', '00000000-0000-4000-8000-000000007881'),
    ('00000000-0000-4000-8000-000000007884', '00000000-0000-4000-8000-000000007882'),
    ('00000000-0000-4000-8000-000000007884', '00000000-0000-4000-8000-000000007883')$$,
  'A multi-branch diamond DAG is accepted'
);

-- Closing a 4-node cycle D -> A must be rejected.
select throws_ok(
  $$insert into core.topic_prerequisites (topic_id, prerequisite_topic_id)
    values ('00000000-0000-4000-8000-000000007881', '00000000-0000-4000-8000-000000007884')$$,
  '23514', 'TOPIC_PREREQUISITE_CYCLE', 'Closing a 4-node cycle in the diamond DAG is rejected'
);

-- Self-reference is rejected.
select throws_ok(
  $$insert into core.topic_prerequisites (topic_id, prerequisite_topic_id)
    values ('00000000-0000-4000-8000-000000007881', '00000000-0000-4000-8000-000000007881')$$,
  '23514', null, 'Self-referencing prerequisite edge is rejected'
);

-- Multi-row 3-node cycle in a single statement is rejected.
insert into core.topics (id, subject_id, parent_id, name, sort_order, status)
select fixture.id, s.id, null, fixture.name, fixture.sort_order, 'published'
from (values
  ('00000000-0000-4000-8000-000000007885'::uuid, 'Cycle X', 105),
  ('00000000-0000-4000-8000-000000007886'::uuid, 'Cycle Y', 106),
  ('00000000-0000-4000-8000-000000007887'::uuid, 'Cycle Z', 107)
) as fixture (id, name, sort_order)
join core.subjects as s on s.code = 'math';

select throws_ok(
  $$insert into core.topic_prerequisites (topic_id, prerequisite_topic_id) values
    ('00000000-0000-4000-8000-000000007886', '00000000-0000-4000-8000-000000007885'),
    ('00000000-0000-4000-8000-000000007887', '00000000-0000-4000-8000-000000007886'),
    ('00000000-0000-4000-8000-000000007885', '00000000-0000-4000-8000-000000007887')$$,
  '23514', 'TOPIC_PREREQUISITE_CYCLE', 'A single-statement 3-node cycle is rejected'
);

-- Rejected cycles leave the 4 valid diamond edges intact.
select is(
  (select count(*)::int from core.topic_prerequisites
    where topic_id::text like '00000000-0000-4000-8000-00000000788%'),
  4, 'Rejected cycle inserts preserve the valid diamond edges'
);

insert into core.lessons (id, topic_id, title, content, sort_order, status, created_by) values
  ('00000000-0000-4000-8000-000000007891', '00000000-0000-4000-8000-000000007881', 'T078.7 Lesson A1', 'Body', 1, 'published', '00000000-0000-4000-8000-000000000003');

-- Student A completes Lesson A1 through the RPC.
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000007871"}';
select is(
  (select status from api.set_lesson_progress('00000000-0000-4000-8000-000000007891', 100, true)),
  'completed'::text, 'Student A records completion on Node A'
);
select is(
  (select count(*)::int from api.lesson_progress
    where lesson_id = '00000000-0000-4000-8000-000000007891' and status = 'completed'),
  1, 'Student A reads back their own completed lesson progress'
);
select is(
  (select count(*)::int from api.topic_prerequisites
    where topic_id::text like '00000000-0000-4000-8000-00000000788%'),
  4, 'Student A sees all 4 diamond prerequisite edges through api.topic_prerequisites'
);

-- Student B sees the same edges, but zero progress rows from Student A.
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000007872"}';
select is(
  (select count(*)::int from api.topic_prerequisites
    where topic_id::text like '00000000-0000-4000-8000-00000000788%'),
  4, 'Student B sees the same 4 diamond prerequisite edges'
);
select is_empty(
  $$select lesson_id from api.lesson_progress
    where lesson_id = '00000000-0000-4000-8000-000000007891'$$,
  'Student B cannot read Student A lesson progress on the map'
);
reset role;

select * from finish();
rollback;
