-- T052.1: Verify `core.student_mistakes` and `core.review_schedules` schema,
-- RLS enabled, zero direct API grants/policies, non-partial `idx_review_schedule`,
-- PK/UNIQUE/all CHECK constraints, and FK integrity.
begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(15);

-- 1. Both tables exist in core with RLS enabled, zero direct privileges, and zero API policies.
select ok(
  (
    select count(*) = 2
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'core'
      and c.relname in ('student_mistakes', 'review_schedules')
      and c.relrowsecurity = true
  )
  and not has_table_privilege('anon', 'core.student_mistakes', 'SELECT, INSERT, UPDATE, DELETE')
  and not has_table_privilege('authenticated', 'core.student_mistakes', 'SELECT, INSERT, UPDATE, DELETE')
  and not has_table_privilege('service_role', 'core.student_mistakes', 'SELECT, INSERT, UPDATE, DELETE')
  and not has_table_privilege('anon', 'core.review_schedules', 'SELECT, INSERT, UPDATE, DELETE')
  and not has_table_privilege('authenticated', 'core.review_schedules', 'SELECT, INSERT, UPDATE, DELETE')
  and not has_table_privilege('service_role', 'core.review_schedules', 'SELECT, INSERT, UPDATE, DELETE')
  and not exists (
    select 1
    from pg_policies
    where schemaname = 'core'
      and tablename in ('student_mistakes', 'review_schedules')
      and roles && array['public', 'anon', 'authenticated', 'service_role']::name[]
  ),
  'Both tables exist in core with RLS enabled, zero direct API privileges, and zero API policies'
);

-- 2. Non-partial idx_review_schedule exists on (user_id, next_review_at).
select ok(
  exists (
    select 1
    from pg_indexes
    where schemaname = 'core'
      and tablename = 'review_schedules'
      and indexname = 'idx_review_schedule'
      and indexdef like '%(user_id, next_review_at)%'
      and indexdef not ilike '% where %'
  ),
  'idx_review_schedule is a non-partial index on core.review_schedules (user_id, next_review_at)'
);

do $$
declare
  v_role_student uuid;
  v_s1 uuid := '00000000-0000-4000-8000-000000521001';
  v_s2 uuid := '00000000-0000-4000-8000-000000521002';
  v_q uuid;
begin
  select id into v_role_student from core.roles where name = 'Student';
  select id into v_q from core.questions limit 1;
  if v_q is null then
    raise exception 'expected at least one question in local DB';
  end if;

  insert into auth.users (id, aud, role, email) values
    (v_s1, 'authenticated', 'authenticated', 't0521-s1@example.test'),
    (v_s2, 'authenticated', 'authenticated', 't0521-s2@example.test');
  insert into core.profiles (user_id, full_name) values
    (v_s1, 'T052.1 Student 1'),
    (v_s2, 'T052.1 Student 2')
  on conflict (user_id) do update set full_name = excluded.full_name;
  insert into core.user_roles (user_id, role_id) values
    (v_s1, v_role_student),
    (v_s2, v_role_student)
  on conflict (user_id, role_id) do nothing;

  perform set_config('test.t0521_q', v_q::text, true);
end $$;

-- 3. Valid inserts.
select lives_ok(
  format(
    $$insert into core.student_mistakes (user_id, question_id, wrong_count, last_wrong_at, mistake_reason)
      values ('00000000-0000-4000-8000-000000521001', %L, 2, now(), 'Đọc nhầm đề')$$,
    current_setting('test.t0521_q')
  ),
  'Valid student_mistakes row inserts cleanly'
);

select lives_ok(
  format(
    $$insert into core.review_schedules (user_id, question_id, next_review_at, interval_days, repetition_count)
      values ('00000000-0000-4000-8000-000000521001', %L, now() + interval '1 day', 1, 0)$$,
    current_setting('test.t0521_q')
  ),
  'Valid review_schedules row inserts cleanly'
);

-- 4. Duplicate PK/UNIQUE rejected with 23505.
select throws_ok(
  format(
    $$insert into core.student_mistakes (user_id, question_id, wrong_count, last_wrong_at)
      values ('00000000-0000-4000-8000-000000521001', %L, 1, now())$$,
    current_setting('test.t0521_q')
  ),
  '23505', null, 'Duplicate student_mistakes (user_id, question_id) raises 23505'
);

select throws_ok(
  format(
    $$insert into core.review_schedules (user_id, question_id, next_review_at)
      values ('00000000-0000-4000-8000-000000521001', %L, now() + interval '2 days')$$,
    current_setting('test.t0521_q')
  ),
  '23505', null, 'Duplicate review_schedules (user_id, question_id) raises 23505'
);

-- 5. All 4 CHECK constraints isolated with valid FKs (v_s2 + real v_q).
select throws_ok(
  format(
    $$insert into core.student_mistakes (user_id, question_id, wrong_count, last_wrong_at)
      values ('00000000-0000-4000-8000-000000521002', %L, 0, now())$$,
    current_setting('test.t0521_q')
  ),
  '23514', null, 'wrong_count < 1 raises 23514'
);

select throws_ok(
  format(
    $$insert into core.student_mistakes (user_id, question_id, wrong_count, last_wrong_at, mistake_reason)
      values ('00000000-0000-4000-8000-000000521002', %L, 1, now(), '')$$,
    current_setting('test.t0521_q')
  ),
  '23514', null, 'Empty mistake_reason raises 23514'
);

select throws_ok(
  format(
    $$insert into core.student_mistakes (user_id, question_id, wrong_count, last_wrong_at, mistake_reason)
      values ('00000000-0000-4000-8000-000000521002', %L, 1, now(), '   ')$$,
    current_setting('test.t0521_q')
  ),
  '23514', null, 'Whitespace-only mistake_reason raises 23514'
);

select throws_ok(
  format(
    $$insert into core.review_schedules (user_id, question_id, next_review_at, interval_days)
      values ('00000000-0000-4000-8000-000000521002', %L, now() + interval '1 day', 0)$$,
    current_setting('test.t0521_q')
  ),
  '23514', null, 'interval_days < 1 raises 23514'
);

select throws_ok(
  format(
    $$insert into core.review_schedules (user_id, question_id, next_review_at, repetition_count)
      values ('00000000-0000-4000-8000-000000521002', %L, now() + interval '1 day', -1)$$,
    current_setting('test.t0521_q')
  ),
  '23514', null, 'repetition_count < 0 raises 23514'
);

-- 6. FK integrity (23503) for user_id, question_id, and latest_wrong_attempt_question_id.
select throws_ok(
  format(
    $$insert into core.student_mistakes (user_id, question_id, wrong_count, last_wrong_at)
      values ('00000000-0000-4000-8000-999999999999', %L, 1, now())$$,
    current_setting('test.t0521_q')
  ),
  '23503', null, 'Unknown user_id raises 23503 on student_mistakes'
);

select throws_ok(
  $$insert into core.student_mistakes (user_id, question_id, wrong_count, last_wrong_at)
    values ('00000000-0000-4000-8000-000000521002', '00000000-0000-4000-8000-999999999998', 1, now())$$,
  '23503', null, 'Unknown question_id raises 23503 on student_mistakes'
);

select throws_ok(
  format(
    $$insert into core.student_mistakes (user_id, question_id, latest_wrong_attempt_question_id, wrong_count, last_wrong_at)
      values ('00000000-0000-4000-8000-000000521002', %L, '00000000-0000-4000-8000-999999999997', 1, now())$$,
    current_setting('test.t0521_q')
  ),
  '23503', null, 'Unknown latest_wrong_attempt_question_id raises 23503 on student_mistakes'
);

select throws_ok(
  format(
    $$insert into core.review_schedules (user_id, question_id, next_review_at)
      values ('00000000-0000-4000-8000-999999999999', %L, now() + interval '1 day')$$,
    current_setting('test.t0521_q')
  ),
  '23503', null, 'Unknown user_id raises 23503 on review_schedules'
);

select * from finish();
rollback;
