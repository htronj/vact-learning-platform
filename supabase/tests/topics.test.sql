begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(23);

select ok(
  (select relrowsecurity from pg_catalog.pg_class where oid = 'core.topics'::regclass)
    and not has_function_privilege('authenticated', 'private.check_topic_cycle()', 'EXECUTE')
    and not has_table_privilege('authenticated', 'private.topic_tree_locks', 'UPDATE'),
  'Topics use RLS and the tree checker and lock table are internal'
);

select results_eq(
  $$select t.name, coalesce(p.name, ''), t.sort_order
    from core.topics as t
    join core.subjects as s on s.id = t.subject_id
    left join core.topics as p on p.id = t.parent_id
    where s.code = 'math'
    order by t.parent_id nulls first, t.sort_order, t.id$$,
  $$values
    ('Hình học tọa độ Oxy'::text, ''::text, 1),
    ('Mũ – logarit', '', 2),
    ('Xác suất', '', 3),
    ('Phương trình đường thẳng', 'Hình học tọa độ Oxy', 1),
    ('Phương trình đường tròn', 'Hình học tọa độ Oxy', 2)$$,
  'The local seed has three Math roots and two ordered geometry children'
);

insert into core.topics (id, subject_id, parent_id, name)
select fixture.id, s.id, fixture.parent_id, fixture.name
from (values
  ('00000000-0000-4000-8000-000000001761'::uuid, null::uuid, 'math', 'Test root'),
  ('00000000-0000-4000-8000-000000001762'::uuid, '00000000-0000-4000-8000-000000001761'::uuid, 'math', 'Test branch'),
  ('00000000-0000-4000-8000-000000001763'::uuid, '00000000-0000-4000-8000-000000001762'::uuid, 'math', 'Test leaf'),
  ('00000000-0000-4000-8000-000000001764'::uuid, null::uuid, 'en', 'Other root')
) as fixture (id, parent_id, code, name)
join core.subjects as s on s.code = fixture.code;

select results_eq(
  $$with recursive chain(id, parent_id, name, depth) as (
      select id, parent_id, name, 0
      from core.topics where id = '00000000-0000-4000-8000-000000001763'
      union all
      select p.id, p.parent_id, p.name, c.depth + 1
      from core.topics as p join chain as c on p.id = c.parent_id
    )
    select name, depth from chain order by depth$$,
  $$values ('Test leaf'::text, 0), ('Test branch', 1), ('Test root', 2)$$,
  'A three-level tree can be traversed from leaf to root'
);

select throws_ok(
  $$insert into core.topics (subject_id, parent_id, name)
    select id, '00000000-0000-4000-8000-000000001764', 'Wrong-part child'
    from core.subjects where code = 'math'$$,
  '23503', null, 'Cannot insert a child under another subject'
);

select throws_ok(
  $$update core.topics set parent_id = '00000000-0000-4000-8000-000000001764'
    where id = '00000000-0000-4000-8000-000000001763'$$,
  '23503', null, 'Cannot reparent a child to another subject'
);

select throws_ok(
  $$update core.topics set subject_id = (select id from core.subjects where code = 'en')
    where id = '00000000-0000-4000-8000-000000001761'$$,
  '23503', null, 'Cannot move a parent to another subject while it has children'
);

select throws_ok(
  $$update core.topics set parent_id = id where id = '00000000-0000-4000-8000-000000001761'$$,
  '23514', 'TOPIC_CYCLE', 'Cannot parent a topic to itself'
);

select throws_ok(
  $$update core.topics set parent_id = '00000000-0000-4000-8000-000000001762'
    where id = '00000000-0000-4000-8000-000000001761'$$,
  '23514', 'TOPIC_CYCLE', 'Cannot create a cycle between two topics'
);

select throws_ok(
  $$update core.topics set parent_id = '00000000-0000-4000-8000-000000001763'
    where id = '00000000-0000-4000-8000-000000001761'$$,
  '23514', 'TOPIC_CYCLE', 'Cannot create an indirect cycle'
);

select throws_ok(
  $$insert into core.topics (id, subject_id, parent_id, name)
    select fixture.id, s.id, fixture.parent_id, 'Cyclic topic'
    from core.subjects as s cross join (values
      ('00000000-0000-4000-8000-000000001765'::uuid, '00000000-0000-4000-8000-000000001766'::uuid),
      ('00000000-0000-4000-8000-000000001766'::uuid, '00000000-0000-4000-8000-000000001765'::uuid)
    ) as fixture (id, parent_id)
    where s.code = 'math'$$,
  '23514', 'TOPIC_CYCLE', 'Cannot insert a multi-row cycle in one statement'
);

select results_eq(
  $$select t.name, p.name, s.code
    from core.topics as t
    join core.subjects as s on s.id = t.subject_id
    left join core.topics as p on p.id = t.parent_id
    where t.id::text like '00000000-0000-4000-8000-00000000176%'
    order by t.id$$,
  $$values
    ('Test root'::text, null::text, 'math'::text),
    ('Test branch', 'Test root', 'math'),
    ('Test leaf', 'Test branch', 'math'),
    ('Other root', null, 'en')$$,
  'The rejected mutations leave all fixture topics unchanged'
);

insert into auth.users (id, aud, role, email) values
  ('00000000-0000-4000-8000-000000001771', 'authenticated', 'authenticated', 'topics-student@example.test'),
  ('00000000-0000-4000-8000-000000001772', 'authenticated', 'authenticated', 'topics-teacher@example.test'),
  ('00000000-0000-4000-8000-000000001773', 'authenticated', 'authenticated', 'topics-admin@example.test');

delete from core.user_roles
where user_id in ('00000000-0000-4000-8000-000000001772', '00000000-0000-4000-8000-000000001773');

insert into core.user_roles (user_id, role_id)
select '00000000-0000-4000-8000-000000001772'::uuid, id from core.roles where name = 'Teacher'
union all
select '00000000-0000-4000-8000-000000001773'::uuid, id from core.roles where name = 'Admin';

set local role anon;
select throws_ok(
  'select id from api.admin_topics',
  '42501', null, 'Anonymous users cannot access the admin view'
);
reset role;

set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000001771"}';

select is_empty('select id from api.admin_topics', 'Student cannot read the admin view');
select throws_ok(
  $$insert into api.admin_topics (subject_id, name)
    select id, 'Denied topic' from api.subjects where code = 'math'$$,
  '42501', null, 'Student cannot create a topic through the Data API view'
);

update api.admin_topics set name = 'Student changed topic'
where id = '00000000-0000-4000-8000-000000001763';
delete from api.admin_topics where id = '00000000-0000-4000-8000-000000001763';
reset role;

select is(
  (select name from core.topics where id = '00000000-0000-4000-8000-000000001763'),
  'Test leaf', 'Student update and delete leave the protected row intact'
);

set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000001772"}';

select is_empty('select id from api.admin_topics', 'Teacher cannot read the admin view');
select throws_ok(
  $$insert into api.admin_topics (subject_id, name)
    select id, 'Denied to teacher' from api.subjects where code = 'math'$$,
  '42501', null, 'Teacher cannot create a topic through the Data API view'
);

set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000001773"}';

select lives_ok(
  $$insert into api.admin_topics (subject_id, parent_id, name)
    select id, '00000000-0000-4000-8000-000000001763', 'Admin test child'
    from api.subjects where code = 'math'$$,
  'Admin can create a child through the view'
);
select is(
  (select parent_id from api.admin_topics where name = 'Admin test child'),
  '00000000-0000-4000-8000-000000001763'::uuid,
  'Admin can read the created child'
);
select lives_ok(
  $$update api.admin_topics set name = 'Admin renamed child' where name = 'Admin test child'$$,
  'Admin can update a topic through the view'
);
select throws_ok(
  $$delete from api.admin_topics where id = '00000000-0000-4000-8000-000000001763'$$,
  '23503', null, 'Even Admin cannot delete a topic with children'
);
select lives_ok(
  $$delete from api.admin_topics where name = 'Admin renamed child'$$,
  'Admin can delete an unreferenced topic'
);
select is_empty(
  $$select id from api.admin_topics where name in ('Admin test child', 'Admin renamed child')$$,
  'The deleted topic is no longer visible'
);

reset role;
select * from finish();
rollback;
