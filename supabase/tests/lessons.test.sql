begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(15);

select ok(
  (select relrowsecurity from pg_catalog.pg_class where oid = 'core.lessons'::regclass),
  'Lessons use RLS'
);
select ok(
  not has_table_privilege('anon', 'core.lessons', 'SELECT')
    and not has_table_privilege('authenticated', 'core.lessons', 'SELECT')
    and not has_table_privilege('authenticated', 'core.lessons', 'INSERT')
    and not has_table_privilege('authenticated', 'core.lessons', 'UPDATE')
    and not has_table_privilege('authenticated', 'core.lessons', 'DELETE'),
  'Lessons have no client grants until authoring and read access are added'
);
select ok(
  not has_table_privilege('anon', 'core.lessons', 'INSERT')
    and not has_table_privilege('anon', 'core.lessons', 'UPDATE')
    and not has_table_privilege('anon', 'core.lessons', 'DELETE')
    and not has_table_privilege('service_role', 'core.lessons', 'SELECT')
    and not has_table_privilege('service_role', 'core.lessons', 'INSERT'),
  'Anon and service_role have no lesson privileges either'
);
select is_empty(
  $$select 1 from pg_catalog.pg_policies where schemaname = 'core' and tablename = 'lessons'$$,
  'Lessons have no policies yet'
);

select results_eq(
  $$select title, status, topic_id from core.lessons
    where id = '00000000-0000-4000-8000-000000001901'$$,
  $$values ('Khoảng cách từ điểm đến đường thẳng'::text, 'draft'::text,
    '00000000-0000-4000-8000-000000001702'::uuid)$$,
  'The local seed has a sample draft lesson under a seeded topic'
);

insert into core.lessons (id, topic_id, title)
values ('00000000-0000-4000-8000-000000001911', '00000000-0000-4000-8000-000000001701', 'New lesson');
select results_eq(
  $$select status, sort_order, content, lesson_type from core.lessons
    where id = '00000000-0000-4000-8000-000000001911'$$,
  $$values ('draft'::text, 1, null::text, null::text)$$,
  'A new lesson defaults to draft with sort order 1'
);
select lives_ok(
  $$update core.lessons set status = 'published' where id = '00000000-0000-4000-8000-000000001911'$$,
  'A lesson can be published'
);

select throws_ok(
  $$insert into core.lessons (topic_id, title)
    values ('00000000-0000-4000-8000-0000000019ff', 'Orphan')$$,
  '23503', null, 'A lesson needs an existing topic'
);
select throws_ok(
  $$insert into core.lessons (topic_id, title) values (null, 'No topic')$$,
  '23502', null, 'A lesson needs a topic'
);
select throws_ok(
  $$insert into core.lessons (topic_id, title)
    values ('00000000-0000-4000-8000-000000001701', '  ')$$,
  '23514', null, 'A lesson title cannot be blank'
);
select throws_ok(
  $$insert into core.lessons (topic_id, title, status)
    values ('00000000-0000-4000-8000-000000001701', 'Bad status', 'archived')$$,
  '23514', null, 'Status is draft or published'
);
select throws_ok(
  $$insert into core.lessons (topic_id, title, status)
    values ('00000000-0000-4000-8000-000000001701', 'Null status', null)$$,
  '23502', null, 'Status cannot be null'
);
select throws_ok(
  $$insert into core.lessons (topic_id, title, sort_order)
    values ('00000000-0000-4000-8000-000000001701', 'Bad order', 0)$$,
  '23514', null, 'Sort order is positive'
);
-- A leaf topic created here, so only the lesson reference can block the delete.
insert into core.topics (id, subject_id, name)
select '00000000-0000-4000-8000-000000001912', id, 'Leaf with lesson'
from core.subjects where code = 'math';
insert into core.lessons (topic_id, title)
values ('00000000-0000-4000-8000-000000001912', 'Pinned lesson');
select throws_like(
  $$delete from core.topics where id = '00000000-0000-4000-8000-000000001912'$$,
  '%lessons_topic_id_fkey%', 'A topic with lessons cannot be deleted'
);

set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000001811"}';
select throws_ok(
  $$select id from core.lessons$$,
  '42501', null, 'Signed-in users cannot read lessons directly yet'
);
reset role;

select * from finish();
rollback;
