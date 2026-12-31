-- T050.2: Verify `time_zone` is exposed cleanly in `api.get_my_study_plan()` and
-- `api.get_study_plan_inputs()` (defaulting to `'Asia/Ho_Chi_Minh'`), while
-- keeping `study_plan_manager` ownership, `SECURITY DEFINER`, fixed
-- `search_path`, and zero direct grants.
begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(7);

-- 1. Ownership, SECURITY DEFINER, search_path, and execute restrictions preserved.
select ok(
  (
    select count(*) = 2
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'api'
      and p.proname in ('get_my_study_plan', 'get_study_plan_inputs')
      and p.proowner = 'study_plan_manager'::regrole
      and p.prosecdef = true
      and 'search_path=""' = any(p.proconfig)
  )
  and not has_function_privilege('anon', 'api.get_my_study_plan()', 'EXECUTE')
  and not has_function_privilege('anon', 'api.get_study_plan_inputs()', 'EXECUTE'),
  'Both RPCs preserve study_plan_manager owner, SECURITY DEFINER, fixed search_path, and anon denial'
);

-- 2. Column-level privilege preserved and direct table access denied.
select ok(
  has_column_privilege('study_plan_manager', 'core.student_settings', 'time_zone', 'SELECT')
    and not has_table_privilege('anon', 'core.student_settings', 'SELECT')
    and not has_table_privilege('authenticated', 'core.student_settings', 'SELECT'),
  'study_plan_manager has column SELECT on time_zone while anon/authenticated are denied'
);

do $$
declare
  v_role_student uuid;
  v_s_vn uuid := '00000000-0000-4000-8000-000000500001';
  v_s_la uuid := '00000000-0000-4000-8000-000000500002';
  v_s_none uuid := '00000000-0000-4000-8000-000000500003';
  v_s_null uuid := '00000000-0000-4000-8000-000000500004';
begin
  select id into v_role_student from core.roles where name = 'Student';

  insert into auth.users (id, aud, role, email) values
    (v_s_vn, 'authenticated', 'authenticated', 't050-vn@example.test'),
    (v_s_la, 'authenticated', 'authenticated', 't050-la@example.test'),
    (v_s_none, 'authenticated', 'authenticated', 't050-none@example.test'),
    (v_s_null, 'authenticated', 'authenticated', 't050-null@example.test');
  insert into core.profiles (user_id, full_name) values
    (v_s_vn, 'T050 VN'),
    (v_s_la, 'T050 LA'),
    (v_s_none, 'T050 None'),
    (v_s_null, 'T050 Null')
  on conflict (user_id) do update set full_name = excluded.full_name;
  insert into core.user_roles (user_id, role_id) values
    (v_s_vn, v_role_student),
    (v_s_la, v_role_student),
    (v_s_none, v_role_student),
    (v_s_null, v_role_student)
  on conflict (user_id, role_id) do nothing;

  insert into core.student_settings (user_id, daily_study_minutes, time_zone)
  values
    (v_s_vn, 45, '   '),
    (v_s_la, 60, 'America/Los_Angeles'),
    (v_s_null, 30, null)
  on conflict (user_id) do update
    set daily_study_minutes = excluded.daily_study_minutes,
        time_zone = excluded.time_zone;
  delete from core.student_settings where user_id = v_s_none;
end $$;

set local role authenticated;

set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000500001"}';
select is(
  api.get_my_study_plan()->'settings'->>'time_zone',
  'Asia/Ho_Chi_Minh',
  'Blank time_zone defaults to Asia/Ho_Chi_Minh in get_my_study_plan'
);

set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000500002"}';
select is(
  api.get_study_plan_inputs()->'settings'->>'time_zone',
  'America/Los_Angeles',
  'Configured time_zone is returned in get_study_plan_inputs'
);
select is(
  api.get_my_study_plan()->'settings'->>'time_zone',
  'America/Los_Angeles',
  'Configured time_zone is returned in get_my_study_plan'
);

set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000500003"}';
select is(
  api.get_study_plan_inputs()->'settings'->>'time_zone',
  'Asia/Ho_Chi_Minh',
  'Missing student_settings row defaults time_zone to Asia/Ho_Chi_Minh'
);

set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000500004"}';
select is(
  api.get_my_study_plan()->'settings'->>'time_zone',
  'Asia/Ho_Chi_Minh',
  'NULL time_zone defaults to Asia/Ho_Chi_Minh in get_my_study_plan'
);

reset role;
reset request.jwt.claims;

select * from finish();
rollback;
