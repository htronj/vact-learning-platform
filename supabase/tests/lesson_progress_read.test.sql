-- T022.3: progress rows are scoped to the caller and visible lessons.
-- T022.4: two callers upsert the same lesson and reload their own progress.
begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(12);

insert into auth.users (id, aud, role, email) values
  ('00000000-0000-4000-8000-000000002401', 'authenticated', 'authenticated', 'progress-read-a@example.test'),
  ('00000000-0000-4000-8000-000000002402', 'authenticated', 'authenticated', 'progress-read-b@example.test');
insert into core.profiles (user_id, full_name) values
  ('00000000-0000-4000-8000-000000002401', 'Progress Reader A'),
  ('00000000-0000-4000-8000-000000002402', 'Progress Reader B')
on conflict (user_id) do nothing;
insert into core.user_roles (user_id, role_id)
select p.user_id, r.id
from core.profiles as p
cross join core.roles as r
where r.name = 'Student' and p.user_id in (
  '00000000-0000-4000-8000-000000002401',
  '00000000-0000-4000-8000-000000002402'
)
on conflict do nothing;

insert into core.lessons (id, topic_id, title, content, sort_order, status, created_by) values
  ('00000000-0000-4000-8000-000000002411', '00000000-0000-4000-8000-000000001702', 'Progress read first', 'Body', 41, 'published', '00000000-0000-4000-8000-000000000003'),
  ('00000000-0000-4000-8000-000000002412', '00000000-0000-4000-8000-000000001702', 'Progress read second', 'Body', 42, 'published', '00000000-0000-4000-8000-000000000003');

insert into core.lesson_progress (user_id, lesson_id, status, progress_percent) values
  ('00000000-0000-4000-8000-000000002402', '00000000-0000-4000-8000-000000002412', 'completed', 100);

set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000002401"}';

select is(
  (select progress_percent from api.set_lesson_progress('00000000-0000-4000-8000-000000002411', 35, false)),
  35::numeric, 'A starts the shared lesson'
);
select is(
  (select status from api.set_lesson_progress('00000000-0000-4000-8000-000000002411', 35, true)),
  'completed'::text, 'A completes the shared lesson on a repeat write'
);
select results_eq(
  $$select lesson_id, topic_id, status, progress_percent, completed_at, updated_at
    from api.lesson_progress$$,
  $$values ('00000000-0000-4000-8000-000000002411'::uuid,
           '00000000-0000-4000-8000-000000001702'::uuid, 'completed'::text, 100::numeric, now(), now())$$,
  'A sees only their own progress and timestamps'
);
select is(
  (select count(*) from api.lesson_progress where lesson_id = '00000000-0000-4000-8000-000000002412'),
  0::bigint, 'A cannot see a lesson row belonging only to B'
);

set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000002402"}';
select is_empty(
  $$select lesson_id from api.lesson_progress where lesson_id = '00000000-0000-4000-8000-000000002411'$$,
  'B sees no progress on the shared lesson before writing their own'
);
select is(
  (select progress_percent from api.set_lesson_progress('00000000-0000-4000-8000-000000002411', 10, false)),
  10::numeric, 'B starts the shared lesson independently'
);
select is(
  (select progress_percent from api.set_lesson_progress('00000000-0000-4000-8000-000000002411', 30, false)),
  30::numeric, 'B updates their own progress on a repeat write'
);
select results_eq(
  $$select progress_percent from api.lesson_progress order by lesson_id$$,
  $$values (30::numeric), (100::numeric)$$,
  'B sees their own progress, including on the shared lesson'
);

set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000002401"}';
select results_eq(
  $$select status, progress_percent, completed_at from api.lesson_progress
    where lesson_id = '00000000-0000-4000-8000-000000002411'$$,
  $$values ('completed'::text, 100::numeric, now())$$,
  'A reloads their saved completion after B updates the same lesson'
);

reset role;
update core.lessons set status = 'draft' where id = '00000000-0000-4000-8000-000000002412';
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000002402"}';
select results_eq(
  $$select lesson_id from api.lesson_progress$$,
  $$values ('00000000-0000-4000-8000-000000002411'::uuid)$$,
  'B can no longer read their progress for the unpublished lesson'
);

reset role;
select ok(
  not has_table_privilege('anon', 'api.lesson_progress', 'SELECT'),
  'Anon has no SELECT privilege on the progress view'
);
select ok(
  has_table_privilege('authenticated', 'api.lesson_progress', 'SELECT')
    and not has_any_column_privilege('authenticated', 'api.lesson_progress', 'INSERT')
    and not has_any_column_privilege('authenticated', 'api.lesson_progress', 'UPDATE')
    and not has_table_privilege('authenticated', 'api.lesson_progress', 'DELETE'),
  'Authenticated callers can only read through the progress view'
);

select * from finish();
rollback;
