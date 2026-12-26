-- T032.5: Verify `api.get_attempt_shuffle_seed` enforces least privilege,
-- uniform `P0002` anti-enumeration for all roles, selects the latest published
-- version even when Admin/owner has a newer draft v2, and exposes only IDs.
begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(13);

-- 1. Execute restricted to authenticated; attempt_writer stays minimal-privilege.
select ok(
  to_regprocedure('api.get_attempt_shuffle_seed(uuid, uuid)') is not null
    and has_function_privilege('authenticated', 'api.get_attempt_shuffle_seed(uuid, uuid)', 'EXECUTE')
    and not has_function_privilege('anon', 'api.get_attempt_shuffle_seed(uuid, uuid)', 'EXECUTE')
    and not has_function_privilege('service_role', 'api.get_attempt_shuffle_seed(uuid, uuid)', 'EXECUTE')
    and not has_column_privilege('attempt_writer', 'core.question_versions', 'content', 'SELECT')
    and not has_column_privilege('attempt_writer', 'core.question_versions', 'explanation', 'SELECT')
    and not has_column_privilege('attempt_writer', 'core.question_versions', 'hint', 'SELECT')
    and not has_column_privilege('attempt_writer', 'core.question_options', 'content', 'SELECT')
    and not has_table_privilege('attempt_writer', 'private.question_answer_keys', 'SELECT'),
  'api.get_attempt_shuffle_seed is EXECUTE-restricted to authenticated with zero extra attempt_writer grants'
);

insert into auth.users (id, aud, role, email)
values
  ('00000000-0000-4000-8000-000000032501', 'authenticated', 'authenticated', 'vact-t325-roleless@example.test'),
  ('00000000-0000-4000-8000-000000032502', 'authenticated', 'authenticated', 'vact-t325-admin@example.test')
on conflict (id) do nothing;

insert into core.profiles (user_id, full_name)
values
  ('00000000-0000-4000-8000-000000032501', 'T32.5 Roleless'),
  ('00000000-0000-4000-8000-000000032502', 'T32.5 Admin')
on conflict (user_id) do nothing;

delete from core.user_roles
where user_id = '00000000-0000-4000-8000-000000032501'::uuid;

insert into core.user_roles (user_id, role_id)
select '00000000-0000-4000-8000-000000032502'::uuid, id
from core.roles
where name = 'Admin'
on conflict do nothing;

-- Seed a draft exam owned by teacher 0004 and add a draft v2 on seeded published exam (...310001).
insert into core.exams (id, title, created_by, status)
values
  ('00000000-0000-4000-8000-000000325401', 'T32.5 Draft Exam', '00000000-0000-4000-8000-000000000004', 'draft'),
  ('00000000-0000-4000-8000-000000325402', 'T32.5 Archived Exam', '00000000-0000-4000-8000-000000000004', 'archived');

insert into core.exam_versions (id, exam_id, version_no, version_status, duration_minutes)
values
  ('00000000-0000-4000-8000-000000325501', '00000000-0000-4000-8000-000000325401', 1, 'draft', 30),
  ('00000000-0000-4000-8000-000000325502', '00000000-0000-4000-8000-000000325402', 1, 'archived', 30),
  ('00000000-0000-4000-8000-000000325503', '00000000-0000-4000-8000-000000310001', 2, 'draft', 60);

-- 2-4. Auth & validation checks.
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated"}';
select throws_ok(
  $$select api.get_attempt_shuffle_seed('00000000-0000-4000-8000-000000310001')$$,
  '42501', 'authentication required', 'Missing sub is rejected with 42501'
);

set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000032501"}';
select throws_ok(
  $$select api.get_attempt_shuffle_seed('00000000-0000-4000-8000-000000310001')$$,
  '42501', 'assigned role required', 'Roleless user is rejected with 42501'
);

set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000001"}';
select throws_ok(
  $$select api.get_attempt_shuffle_seed(null)$$,
  '22023', 'exam_id is required', 'Null exam_id is rejected with 22023'
);

-- 5-8. Uniform P0002 across Student and other Teacher for draft, archived, missing, and draft v2.
select throws_ok(
  $$select api.get_attempt_shuffle_seed('00000000-0000-4000-8000-000000325401')$$,
  'P0002', 'exam not found', 'Student gets P0002 for draft exam'
);
select throws_ok(
  $$select api.get_attempt_shuffle_seed('00000000-0000-4000-8000-000000325402')$$,
  'P0002', 'exam not found', 'Student gets P0002 for archived exam'
);

set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000003"}';
select throws_ok(
  $$select api.get_attempt_shuffle_seed('00000000-0000-4000-8000-000000325401')$$,
  'P0002', 'exam not found', 'Other Teacher gets uniform P0002 (not 42501) for another teacher draft exam'
);
select throws_ok(
  $$select api.get_attempt_shuffle_seed('00000000-0000-4000-8000-000000310001', '00000000-0000-4000-8000-000000325503')$$,
  'P0002', 'exam not found', 'Explicit draft v2 returns uniform P0002'
);

-- 9-10. Owning Teacher (0004) and Admin (0005) still resolve published v1 (...310101), ignoring draft v2.
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000004"}';
select is(
  (api.get_attempt_shuffle_seed('00000000-0000-4000-8000-000000310001')->>'exam_version_id'),
  '00000000-0000-4000-8000-000000310101',
  'Owning Teacher resolves published v1 even when newer draft v2 exists'
);

set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000032502"}';
select is(
  (api.get_attempt_shuffle_seed('00000000-0000-4000-8000-000000310001')->>'exam_version_id'),
  '00000000-0000-4000-8000-000000310101',
  'Admin resolves published v1 even when newer draft v2 exists'
);

-- 11-13. Shape check: 4 sections, 36 questions total, and zero content/explanation/hint/answer keys.
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000001"}';
select is(
  pg_catalog.jsonb_array_length(api.get_attempt_shuffle_seed('00000000-0000-4000-8000-000000310001')->'sections'),
  4,
  'Shuffle seed returns all 4 sections of the seeded sample exam'
);

select is(
  (
    select sum(pg_catalog.jsonb_array_length(sec->'questions'))::integer
    from pg_catalog.jsonb_array_elements(
      api.get_attempt_shuffle_seed('00000000-0000-4000-8000-000000310001')->'sections'
    ) as sec
  ),
  36,
  'Shuffle seed returns all 36 questions of the seeded sample exam'
);

select ok(
  not exists (
    select 1
    from pg_catalog.jsonb_array_elements(
      api.get_attempt_shuffle_seed('00000000-0000-4000-8000-000000310001')->'sections'
    ) as sec,
    pg_catalog.jsonb_array_elements(sec->'questions') as q
    where (q ? 'content')
       or (q ? 'explanation')
       or (q ? 'hint')
       or (q ? 'correct_option_id')
       or (q ? 'options')
  ),
  'Shuffle seed contains only structural IDs with zero content/explanation/hint/answer fields'
);

reset role;
reset request.jwt.claims;

select * from finish();
rollback;
