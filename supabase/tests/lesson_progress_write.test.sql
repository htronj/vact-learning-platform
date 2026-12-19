-- T022.2: caller-scoped lesson progress writes and visibility.
begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(25);

insert into auth.users (id, aud, role, email) values
  ('00000000-0000-4000-8000-000000002301', 'authenticated', 'authenticated', 'progress-write-a@example.test'),
  ('00000000-0000-4000-8000-000000002302', 'authenticated', 'authenticated', 'progress-write-b@example.test');
insert into core.profiles (user_id, full_name) values
  ('00000000-0000-4000-8000-000000002301', 'Progress Learner A'),
  ('00000000-0000-4000-8000-000000002302', 'Progress Learner B')
on conflict (user_id) do nothing;
insert into core.user_roles (user_id, role_id)
select p.user_id, r.id
from core.profiles as p
cross join core.roles as r
where r.name = 'Student' and p.user_id in (
  '00000000-0000-4000-8000-000000002301',
  '00000000-0000-4000-8000-000000002302'
)
on conflict do nothing;

insert into core.topics (id, subject_id, name, status)
select '00000000-0000-4000-8000-000000002310', id, 'Progress hidden topic', 'draft'
from core.subjects where code = 'math';

insert into core.lessons (id, topic_id, title, content, sort_order, status, created_by) values
  ('00000000-0000-4000-8000-000000002311', '00000000-0000-4000-8000-000000001702', 'Progress write visible', 'Body', 31, 'published', '00000000-0000-4000-8000-000000000003'),
  ('00000000-0000-4000-8000-000000002312', '00000000-0000-4000-8000-000000001702', 'Progress write draft', 'Body', 32, 'draft', '00000000-0000-4000-8000-000000000003'),
  ('00000000-0000-4000-8000-000000002313', '00000000-0000-4000-8000-000000002310', 'Progress write hidden', 'Body', 1, 'published', '00000000-0000-4000-8000-000000000003'),
  ('00000000-0000-4000-8000-000000002314', '00000000-0000-4000-8000-000000001702', 'Progress write second visible', 'Body', 34, 'published', '00000000-0000-4000-8000-000000000003');

-- Fixtures with fixed past timestamps bypass the stamp trigger.
set local session_replication_role = replica;
insert into core.lesson_progress (user_id, lesson_id, progress_percent, updated_at)
values ('00000000-0000-4000-8000-000000002302', '00000000-0000-4000-8000-000000002311', 25, '2026-12-18 00:00:00+00');
set local session_replication_role = origin;

set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000002301"}';

select results_eq(
  $$select status, progress_percent, completed_at, updated_at
    from api.set_lesson_progress('00000000-0000-4000-8000-000000002311', 40, false)$$,
  $$values ('in_progress'::text, 40::numeric, null::timestamptz, now())$$,
  'First write stores 40 percent on a visible lesson'
);
select is(
  (select progress_percent from api.set_lesson_progress('00000000-0000-4000-8000-000000002311', 60, false)),
  60::numeric, 'Second write updates the progress to 60 percent'
);
select is(
  (select count(*) from core.lesson_progress where lesson_id = '00000000-0000-4000-8000-000000002311'),
  1::bigint, 'Repeated writes leave exactly one visible row for the caller and lesson'
);
select results_eq(
  $$select lesson_id, status, progress_percent, completed_at, updated_at
    from api.set_lesson_progress('00000000-0000-4000-8000-000000002311', 60, true)$$,
  $$values ('00000000-0000-4000-8000-000000002311'::uuid, 'completed'::text, 100::numeric, now(), now())$$,
  'Completion sets 100 percent and records the completion time'
);

-- Use an earlier timestamp so the assertion can detect a rewrite within
-- this transaction, where now() is constant.
reset role;
set local session_replication_role = replica;
update core.lesson_progress set completed_at = '2026-12-18 00:00:00+00'
where user_id = '00000000-0000-4000-8000-000000002301'
  and lesson_id = '00000000-0000-4000-8000-000000002311';
set local session_replication_role = origin;
set local role authenticated;
select results_eq(
  $$select status, progress_percent, completed_at
    from api.set_lesson_progress('00000000-0000-4000-8000-000000002311', 60, true)$$,
  $$values ('completed'::text, 100::numeric, '2026-12-18 00:00:00+00'::timestamptz)$$,
  'Repeated completion keeps the earlier completion time'
);

select throws_ok(
  $$select api.set_lesson_progress(
    p_lesson_id => '00000000-0000-4000-8000-000000002314',
    p_progress_percent => 90, p_completed => false,
    p_user_id => '00000000-0000-4000-8000-000000002302')$$,
  '42883', null, 'The RPC accepts no argument for overriding the caller'
);
select throws_ok(
  $$insert into core.lesson_progress (user_id, lesson_id, progress_percent)
    values ('00000000-0000-4000-8000-000000002302', '00000000-0000-4000-8000-000000002314', 90)$$,
  '42501', null, 'Learner A cannot directly insert progress for learner B'
);
select is_empty(
  $$update core.lesson_progress set progress_percent = 90
    where user_id = '00000000-0000-4000-8000-000000002302'
      and lesson_id = '00000000-0000-4000-8000-000000002311'
    returning user_id$$,
  'Learner A cannot update learner B progress'
);
select throws_ok(
  $$select api.set_lesson_progress('00000000-0000-4000-8000-000000002312', 40, false)$$,
  'P0002', 'Lesson not found', 'A draft lesson is unavailable for progress'
);
select throws_ok(
  $$select api.set_lesson_progress('00000000-0000-4000-8000-000000002313', 40, false)$$,
  'P0002', 'Lesson not found', 'A published lesson in a draft topic is unavailable for progress'
);
select throws_ok(
  $$select api.set_lesson_progress('00000000-0000-4000-8000-000000002311', 120, false)$$,
  '23514', null, 'The RPC rejects an out-of-range percent'
);
select throws_ok(
  $$insert into core.lesson_progress (user_id, lesson_id)
    values ('00000000-0000-4000-8000-000000002301', '00000000-0000-4000-8000-000000002312')$$,
  '42501', null, 'The insert policy also denies an own row for a draft'
);

select throws_ok(
  $$select api.set_lesson_progress('00000000-0000-4000-8000-000000002311', 100.004, false)$$,
  '23514', null, 'More than two decimals is rejected instead of rounded'
);
select throws_ok(
  $$select api.set_lesson_progress('00000000-0000-4000-8000-000000002311', 'NaN', false)$$,
  '23514', null, 'NaN is rejected'
);
select throws_ok(
  $$select api.set_lesson_progress('00000000-0000-4000-8000-000000002311', null, false)$$,
  '23514', null, 'A missing percent is rejected unless completing'
);
select throws_ok(
  $$select api.set_lesson_progress('00000000-0000-4000-8000-000000009999', 10, false)$$,
  'P0002', 'Lesson not found', 'An unknown lesson gives the same answer as a hidden one'
);
select throws_ok(
  $$update core.lesson_progress set completed_at = '2000-01-01'
    where lesson_id = '00000000-0000-4000-8000-000000002311'$$,
  '42501', null, 'A learner cannot set the completion time directly'
);
select results_eq(
  $$insert into core.lesson_progress (user_id, lesson_id, status, progress_percent)
    values ('00000000-0000-4000-8000-000000002301', '00000000-0000-4000-8000-000000002314', 'completed', 100)
    returning progress_percent, completed_at, updated_at$$,
  $$values (100::numeric, now(), now())$$,
  'A direct own write still gets server timestamps'
);
select results_eq(
  $$select status, progress_percent, completed_at
    from api.set_lesson_progress('00000000-0000-4000-8000-000000002314', 30, false)$$,
  $$values ('in_progress'::text, 30::numeric, null::timestamptz)$$,
  'Going back to in progress clears the completion time'
);
select is(
  (select completed_at from api.set_lesson_progress('00000000-0000-4000-8000-000000002314', null, true)),
  now(), 'Completing ignores the percent, even when it is missing'
);

set local request.jwt.claims = '{"role":"authenticated"}';
select throws_ok(
  $$select api.set_lesson_progress('00000000-0000-4000-8000-000000002311', 40, false)$$,
  '42501', 'Authentication required', 'The RPC requires a token subject'
);
reset role;

select results_eq(
  $$select user_id, count(*) from core.lesson_progress
    where user_id in ('00000000-0000-4000-8000-000000002301', '00000000-0000-4000-8000-000000002302')
    group by user_id order by user_id$$,
  $$values ('00000000-0000-4000-8000-000000002301'::uuid, 2::bigint),
           ('00000000-0000-4000-8000-000000002302'::uuid, 1::bigint)$$,
  'Each learner still has exactly one progress row per lesson'
);
select results_eq(
  $$select lesson_id, status, progress_percent, completed_at, updated_at from core.lesson_progress
    where user_id = '00000000-0000-4000-8000-000000002302'$$,
  $$values ('00000000-0000-4000-8000-000000002311'::uuid, 'in_progress'::text,
            25::numeric, null::timestamptz, '2026-12-18 00:00:00+00'::timestamptz)$$,
  'Learner B progress was left intact'
);
select ok(
  not has_function_privilege('anon', 'api.set_lesson_progress(uuid,numeric,boolean)', 'EXECUTE')
    and not has_function_privilege('service_role', 'api.set_lesson_progress(uuid,numeric,boolean)', 'EXECUTE'),
  'Anon and service_role have no RPC execute privilege'
);
select ok(
  not has_table_privilege('authenticated', 'core.lesson_progress', 'DELETE'),
  'Authenticated has no DELETE privilege'
);

select * from finish();
rollback;
