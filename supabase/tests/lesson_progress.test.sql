-- T022.1: lesson progress constraints, keys and owner-only reads.
begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(14);

insert into auth.users (id, aud, role, email) values
  ('00000000-0000-4000-8000-000000002201', 'authenticated', 'authenticated', 'progress-owner@example.test'),
  ('00000000-0000-4000-8000-000000002202', 'authenticated', 'authenticated', 'progress-other@example.test');
insert into core.profiles (user_id, full_name) values
  ('00000000-0000-4000-8000-000000002201', 'Progress Owner'),
  ('00000000-0000-4000-8000-000000002202', 'Progress Other')
on conflict (user_id) do nothing;
insert into core.lessons (id, topic_id, title, content, sort_order, status, created_by) values
  ('00000000-0000-4000-8000-000000002211', '00000000-0000-4000-8000-000000001702', 'Progress A', 'Body', 21, 'published', '00000000-0000-4000-8000-000000000003'),
  ('00000000-0000-4000-8000-000000002212', '00000000-0000-4000-8000-000000001702', 'Progress B', 'Body', 22, 'published', '00000000-0000-4000-8000-000000000003');

select col_is_pk('core', 'lesson_progress', array['user_id', 'lesson_id'],
  'The learner and lesson pair is the primary key');
select fk_ok('core', 'lesson_progress', 'user_id', 'core', 'profiles', 'user_id',
  'Progress belongs to a profile');
select fk_ok('core', 'lesson_progress', 'lesson_id', 'core', 'lessons', 'id',
  'Progress belongs to a lesson');

select throws_ok(
  $$insert into core.lesson_progress (user_id, lesson_id, progress_percent)
    values ('00000000-0000-4000-8000-000000002201', '00000000-0000-4000-8000-000000002211', 120)$$,
  '23514', null, 'A progress of 120 is rejected'
);
select throws_ok(
  $$insert into core.lesson_progress (user_id, lesson_id, progress_percent)
    values ('00000000-0000-4000-8000-000000002201', '00000000-0000-4000-8000-000000002211', -1)$$,
  '23514', null, 'A negative progress is rejected'
);
-- The T022.2 stamp trigger normalises completed rows; switch it off to show
-- the CHECK itself still guards the table.
set local session_replication_role = replica;
select throws_ok(
  $$insert into core.lesson_progress (user_id, lesson_id, status, progress_percent)
    values ('00000000-0000-4000-8000-000000002201', '00000000-0000-4000-8000-000000002211', 'completed', 80)$$,
  '23514', null, 'Completed means 100 % with a completion time'
);
set local session_replication_role = origin;
select throws_ok(
  $$insert into core.lesson_progress (user_id, lesson_id, status)
    values ('00000000-0000-4000-8000-000000002201', '00000000-0000-4000-8000-000000002211', 'started')$$,
  '23514', null, 'Unknown statuses are rejected'
);
select throws_ok(
  $$insert into core.lesson_progress (user_id, lesson_id)
    values ('00000000-0000-4000-8000-000000002201', '00000000-0000-4000-8000-000000009999')$$,
  '23503', null, 'Progress needs an existing lesson'
);

insert into core.lesson_progress (user_id, lesson_id, progress_percent) values
  ('00000000-0000-4000-8000-000000002201', '00000000-0000-4000-8000-000000002211', 40),
  ('00000000-0000-4000-8000-000000002202', '00000000-0000-4000-8000-000000002211', 10);
-- The upsert key keeps one row per learner and lesson.
insert into core.lesson_progress (user_id, lesson_id, status, progress_percent, completed_at)
values ('00000000-0000-4000-8000-000000002201', '00000000-0000-4000-8000-000000002211', 'completed', 100, now())
on conflict (user_id, lesson_id) do update
  set status = excluded.status, progress_percent = excluded.progress_percent,
      completed_at = excluded.completed_at;
select results_eq(
  $$select status, progress_percent from core.lesson_progress
    where user_id = '00000000-0000-4000-8000-000000002201'$$,
  $$values ('completed'::text, 100.00::numeric(5, 2))$$,
  'An upsert updates the single row for that learner and lesson'
);

select ok(
  has_table_privilege('authenticated', 'core.lesson_progress', 'SELECT')
    and not has_table_privilege('authenticated', 'core.lesson_progress', 'INSERT')
    and not has_table_privilege('authenticated', 'core.lesson_progress', 'UPDATE')
    and not has_table_privilege('authenticated', 'core.lesson_progress', 'DELETE')
    and not has_table_privilege('anon', 'core.lesson_progress', 'SELECT'),
  'Authenticated writes have no table-wide grants, and anon cannot read'
);

set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000002201"}';
select results_eq(
  $$select user_id from core.lesson_progress$$,
  $$values ('00000000-0000-4000-8000-000000002201'::uuid)$$,
  'A learner sees only their own progress'
);
select throws_ok(
  $$update core.lesson_progress
    set user_id = '00000000-0000-4000-8000-000000002202'
    where lesson_id = '00000000-0000-4000-8000-000000002211'$$,
  '42501', null, 'A learner cannot reassign an owned progress row'
);
reset role;

delete from core.lessons where id = '00000000-0000-4000-8000-000000002211';
select is_empty(
  $$select 1 from core.lesson_progress where lesson_id = '00000000-0000-4000-8000-000000002211'$$,
  'Deleting a lesson removes its progress rows'
);
select ok(
  (select count(*) = 1 and bool_and(c.relname = 'lesson_progress' and c.relkind = 'v')
    from pg_catalog.pg_namespace n
    join pg_catalog.pg_class c on c.relnamespace = n.oid
    where n.nspname = 'api' and c.relname like '%progress%'),
  'The Data API exposes progress through the approved view only'
);

select * from finish();
rollback;
