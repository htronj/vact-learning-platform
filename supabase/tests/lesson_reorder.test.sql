begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(13);

select ok(
  has_function_privilege('authenticated', 'api.reorder_lessons(uuid, uuid[])', 'EXECUTE')
    and not has_function_privilege('anon', 'api.reorder_lessons(uuid, uuid[])', 'EXECUTE'),
  'Only signed-in users may call reorder_lessons'
);

insert into auth.users (id, aud, role, email) values
  ('00000000-0000-4000-8000-000000001991', 'authenticated', 'authenticated', 'order-teacher-b@example.test'),
  ('00000000-0000-4000-8000-000000001992', 'authenticated', 'authenticated', 'order-student@example.test'),
  ('00000000-0000-4000-8000-000000001993', 'authenticated', 'authenticated', 'order-admin@example.test');
delete from core.user_roles where user_id in (
  '00000000-0000-4000-8000-000000001991', '00000000-0000-4000-8000-000000001992',
  '00000000-0000-4000-8000-000000001993');
insert into core.user_roles (user_id, role_id)
select fixture.user_id, r.id
from (values
  ('00000000-0000-4000-8000-000000001991'::uuid, 'Teacher'),
  ('00000000-0000-4000-8000-000000001992'::uuid, 'Student'),
  ('00000000-0000-4000-8000-000000001993'::uuid, 'Admin')
) as fixture (user_id, role_name)
join core.roles as r on r.name = fixture.role_name;

-- Topic 1702: teacher A owns 1901 (seed, order 1), 1994 (order 2) and
-- 1995 (order 4); teacher B owns 1996 (order 3).
insert into core.lessons (id, topic_id, title, content, sort_order, created_by) values
  ('00000000-0000-4000-8000-000000001994', '00000000-0000-4000-8000-000000001702', 'A second', 'Body', 2, '00000000-0000-4000-8000-000000000003'),
  ('00000000-0000-4000-8000-000000001995', '00000000-0000-4000-8000-000000001702', 'A third', 'Body', 4, '00000000-0000-4000-8000-000000000003'),
  ('00000000-0000-4000-8000-000000001996', '00000000-0000-4000-8000-000000001702', 'B lesson', 'Body', 3, '00000000-0000-4000-8000-000000001991');
update core.lessons set created_by = '00000000-0000-4000-8000-000000001991'
where id = '00000000-0000-4000-8000-000000001996';

set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000003"}';
select lives_ok(
  $$select api.reorder_lessons('00000000-0000-4000-8000-000000001702', array[
    '00000000-0000-4000-8000-000000001995', '00000000-0000-4000-8000-000000001901',
    '00000000-0000-4000-8000-000000001994']::uuid[])$$,
  'The author reorders their lessons'
);
reset role;
select results_eq(
  $$select id::text, sort_order from core.lessons
    where topic_id = '00000000-0000-4000-8000-000000001702' order by sort_order, id$$,
  $$values ('00000000-0000-4000-8000-000000001995', 1), ('00000000-0000-4000-8000-000000001901', 2),
    ('00000000-0000-4000-8000-000000001996', 3), ('00000000-0000-4000-8000-000000001994', 4)$$,
  'The listed lessons swap slots; the other teacher''s lesson keeps its place'
);

set local role authenticated;
select throws_ok(
  $$select api.reorder_lessons('00000000-0000-4000-8000-000000001702', array[
    '00000000-0000-4000-8000-000000001996', '00000000-0000-4000-8000-000000001901']::uuid[])$$,
  'P0002', null, 'A teacher cannot move another teacher''s lesson'
);
select throws_ok(
  $$select api.reorder_lessons('00000000-0000-4000-8000-000000001703', array[
    '00000000-0000-4000-8000-000000001901']::uuid[])$$,
  'P0002', null, 'A lesson from another topic is refused'
);
select throws_ok(
  $$select api.reorder_lessons('00000000-0000-4000-8000-000000001702', array[
    '00000000-0000-4000-8000-000000001901', '00000000-0000-4000-8000-000000001901']::uuid[])$$,
  '22023', null, 'Duplicate ids are refused'
);
select throws_ok(
  $$select api.reorder_lessons('00000000-0000-4000-8000-000000001702', array[]::uuid[])$$,
  '22023', null, 'An empty list is refused'
);
reset role;
select is(
  (select sort_order from core.lessons where id = '00000000-0000-4000-8000-000000001996'),
  3, 'Refused calls change nothing'
);

set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000001992"}';
select throws_ok(
  $$select api.reorder_lessons('00000000-0000-4000-8000-000000001702', array[
    '00000000-0000-4000-8000-000000001901']::uuid[])$$,
  'P0002', null, 'A student cannot reorder'
);

set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000001993"}';
select lives_ok(
  $$select api.reorder_lessons('00000000-0000-4000-8000-000000001702', array[
    '00000000-0000-4000-8000-000000001996', '00000000-0000-4000-8000-000000001995',
    '00000000-0000-4000-8000-000000001901', '00000000-0000-4000-8000-000000001994']::uuid[])$$,
  'An admin reorders every lesson of the topic'
);
reset role;
select results_eq(
  $$select id::text from core.lessons
    where topic_id = '00000000-0000-4000-8000-000000001702' order by sort_order, id$$,
  $$values ('00000000-0000-4000-8000-000000001996'), ('00000000-0000-4000-8000-000000001995'),
    ('00000000-0000-4000-8000-000000001901'), ('00000000-0000-4000-8000-000000001994')$$,
  'The admin''s order is stored'
);

-- Lessons that share a value still take the new order.
update core.lessons set sort_order = 1
where id in ('00000000-0000-4000-8000-000000001994', '00000000-0000-4000-8000-000000001995');
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000003"}';
select lives_ok(
  $$select api.reorder_lessons('00000000-0000-4000-8000-000000001702', array[
    '00000000-0000-4000-8000-000000001995', '00000000-0000-4000-8000-000000001994']::uuid[])$$,
  'Tied lessons can be reordered'
);
reset role;
select results_eq(
  $$select id::text, sort_order from core.lessons
    where id in ('00000000-0000-4000-8000-000000001994', '00000000-0000-4000-8000-000000001995')
    order by sort_order, id$$,
  $$values ('00000000-0000-4000-8000-000000001995', 1), ('00000000-0000-4000-8000-000000001994', 2)$$,
  'Tied slots are spread so the new order is stored'
);

select * from finish();
rollback;
