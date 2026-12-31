-- T039.1: Verify owner-scoped paginated `api.list_my_attempts` RPC,
-- least-privilege `attempt_history_reader` isolation (zero access to private
-- answer keys, explanations, hints, or writes), score suppression for
-- non-finalized attempts, filters, and stable sort ordering.
begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(13);

-- 1. Least-privilege grants and execute boundaries.
select ok(
  has_function_privilege('authenticated', 'api.list_my_attempts(integer, integer, text, text)', 'EXECUTE')
    and not has_function_privilege('anon', 'api.list_my_attempts(integer, integer, text, text)', 'EXECUTE')
    and not has_function_privilege('service_role', 'api.list_my_attempts(integer, integer, text, text)', 'EXECUTE')
    and not has_schema_privilege('attempt_history_reader', 'auth', 'USAGE')
    and not has_schema_privilege('attempt_history_reader', 'api', 'CREATE')
    and not has_any_column_privilege('attempt_history_reader', 'private.question_answer_keys', 'SELECT')
    and not has_table_privilege('attempt_history_reader', 'core.question_versions', 'SELECT')
    and not has_table_privilege('attempt_history_reader', 'core.question_options', 'SELECT')
    and not has_table_privilege('attempt_history_reader', 'core.attempt_mutations', 'SELECT')
    and not has_any_column_privilege('attempt_history_reader', 'core.attempts', 'UPDATE')
    and not has_table_privilege('attempt_history_reader', 'core.attempts', 'DELETE')
    and not has_column_privilege('attempt_payload_reader', 'core.attempts', 'raw_score', 'SELECT'),
  'attempt_history_reader has strict read-only least-privilege grants and attempt_payload_reader still cannot read raw_score'
);

-- Seed 3 attempts for Student 1 (1 GRADED EXAM, 1 EXPIRED EXAM, 1 IN_PROGRESS TOPIC_PRACTICE)
-- and 1 GRADED EXAM attempt for Student 2 inside this rolled-back transaction.
do $$
declare
  v_s1 uuid := '00000000-0000-4000-8000-000000000001';
  v_s2 uuid := '00000000-0000-4000-8000-000000000002';
  v_exam uuid := '00000000-0000-4000-8000-000000310001';
  v_a_graded uuid;
  v_a_expired uuid;
  v_a_in_progress uuid;
  v_a_s2 uuid;
  v_qv uuid;
  v_opt_ok uuid;
  v_opt_bad uuid;
begin
  -- Student 1 graded attempt (oldest submitted_at).
  perform set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', v_s1)::text, true);
  execute 'set local role authenticated';
  select attempt_id into v_a_graded from api.start_attempt(v_exam, 'EXAM', null);
  select attempt_id into v_a_expired from api.start_attempt(v_exam, 'EXAM', null);
  execute 'reset role';

  -- Student 2 graded attempt.
  perform set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', v_s2)::text, true);
  execute 'set local role authenticated';
  select attempt_id into v_a_s2 from api.start_attempt(v_exam, 'EXAM', null);
  execute 'reset role';

  -- Backdate & finalize timestamps cleanly as table owner inside tx.
  select aq.question_version_id, qak.correct_option_id,
    (select qo.id from core.question_options qo where qo.question_version_id = aq.question_version_id and qo.id <> qak.correct_option_id order by qo.id limit 1)
  into v_qv, v_opt_ok, v_opt_bad
  from core.attempt_questions aq
  join private.question_answer_keys qak on qak.question_version_id = aq.question_version_id
  where aq.attempt_id = v_a_graded
  order by aq.sort_order
  limit 1;

  -- Mark 1 correct on graded, 1 wrong on expired (rest blank).
  insert into core.attempt_answers (attempt_question_id, selected_option_id, is_correct, awarded_points)
  values (
    (select id from core.attempt_questions where attempt_id = v_a_graded and sort_order = 1),
    v_opt_ok, true, 10.00
  );
  insert into core.attempt_answers (attempt_question_id, selected_option_id, is_correct, awarded_points)
  values (
    (select id from core.attempt_questions where attempt_id = v_a_expired and sort_order = 1),
    v_opt_bad, false, 0.00
  );

  update core.attempts
  set status = 'GRADED',
      started_at = '2026-12-01T08:00:00Z',
      expires_at = '2026-12-01T08:45:00Z',
      submitted_at = '2026-12-01T08:30:00Z',
      finalized_at = '2026-12-01T08:30:00Z',
      raw_score = 10.00,
      max_score = 360.00,
      revision = 2
  where id = v_a_graded;

  update core.attempts
  set status = 'EXPIRED',
      started_at = '2026-12-02T08:00:00Z',
      expires_at = '2026-12-02T08:45:00Z',
      submitted_at = '2026-12-02T08:45:00Z',
      finalized_at = '2026-12-02T08:45:00Z',
      raw_score = 0.00,
      max_score = 360.00,
      revision = 2
  where id = v_a_expired;

  update core.attempts
  set status = 'GRADED',
      started_at = '2026-12-04T08:00:00Z',
      expires_at = '2026-12-04T08:45:00Z',
      submitted_at = '2026-12-04T08:20:00Z',
      finalized_at = '2026-12-04T08:20:00Z',
      raw_score = 50.00,
      max_score = 360.00,
      revision = 2
  where id = v_a_s2;

  -- Student 1 in-progress TOPIC_PRACTICE attempt (newest started_at).
  insert into core.attempts (user_id, mode, status, started_at, expires_at, raw_score, max_score, revision)
  values (v_s1, 'TOPIC_PRACTICE', 'IN_PROGRESS', '2026-12-03T09:00:00Z', null, null, 5.00, 0)
  returning id into v_a_in_progress;

  perform set_config('test.a_graded', v_a_graded::text, true);
  perform set_config('test.a_expired', v_a_expired::text, true);
  perform set_config('test.a_in_progress', v_a_in_progress::text, true);
  perform set_config('test.a_s2', v_a_s2::text, true);
end;
$$;

-- 2. Student 1 sees only own 3 attempts ordered newest first (IN_PROGRESS, EXPIRED, GRADED).
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000001"}';

select ok(
  (
    with d as (select api.list_my_attempts(20, 0, null, null) as payload)
    select (payload->>'total')::int = 3
       and (payload->>'limit')::int = 20
       and (payload->>'offset')::int = 0
       and jsonb_array_length(payload->'items') = 3
       and (payload->'items'->0->>'attempt_id') = current_setting('test.a_in_progress')
       and (payload->'items'->1->>'attempt_id') = current_setting('test.a_expired')
       and (payload->'items'->2->>'attempt_id') = current_setting('test.a_graded')
       and not (payload::text like '%' || current_setting('test.a_s2') || '%')
    from d
  ),
  'Student 1 sees only own 3 attempts in stable descending order with zero Student 2 leakage'
);

-- 3. Non-finalized IN_PROGRESS attempt suppresses raw_score and grading counts to JSON null.
select ok(
  (
    with item as (
      select api.list_my_attempts(20, 0, 'IN_PROGRESS', null)->'items'->0 as row
    )
    select (row->>'status') = 'IN_PROGRESS'
       and (row->>'mode') = 'TOPIC_PRACTICE'
       and jsonb_typeof(row->'raw_score') = 'null'
       and jsonb_typeof(row->'correct_count') = 'null'
       and jsonb_typeof(row->'wrong_count') = 'null'
       and jsonb_typeof(row->'blank_count') = 'null'
       and (row->>'max_score')::numeric = 5.00
    from item
  ),
  'IN_PROGRESS attempt suppresses raw_score and counts as null while preserving max_score'
);

-- 4. GRADED attempt returns exact score and counts (1 correct, 0 wrong, 35 blank).
select results_eq(
  $$select
      (row->>'status')::text,
      (row->>'raw_score')::numeric(8,2),
      (row->>'max_score')::numeric(8,2),
      (row->>'correct_count')::int,
      (row->>'wrong_count')::int,
      (row->>'blank_count')::int,
      (row->>'question_count')::int
    from (select api.list_my_attempts(20, 0, 'GRADED', 'EXAM')->'items'->0 as row) s$$,
  $$values ('GRADED'::text, 10.00::numeric(8,2), 360.00::numeric(8,2), 1, 0, 35, 36)$$,
  'GRADED attempt returns exact raw_score, max_score, and correct/wrong/blank counts'
);

-- 5. EXPIRED attempt keeps wrong vs blank distinct (0 correct, 1 wrong, 35 blank).
select results_eq(
  $$select
      (row->>'status')::text,
      (row->>'raw_score')::numeric(8,2),
      (row->>'correct_count')::int,
      (row->>'wrong_count')::int,
      (row->>'blank_count')::int
    from (select api.list_my_attempts(20, 0, 'EXPIRED', null)->'items'->0 as row) s$$,
  $$values ('EXPIRED'::text, 0.00::numeric(8,2), 0, 1, 35)$$,
  'EXPIRED attempt keeps wrong vs blank counts distinct'
);

-- 6. Pagination limit=1, offset=1 returns EXPIRED attempt with total=3.
select ok(
  (
    with d as (select api.list_my_attempts(1, 1, null, null) as payload)
    select (payload->>'total')::int = 3
       and (payload->>'limit')::int = 1
       and (payload->>'offset')::int = 1
       and jsonb_array_length(payload->'items') = 1
       and (payload->'items'->0->>'attempt_id') = current_setting('test.a_expired')
    from d
  ),
  'Pagination limit=1 offset=1 returns exact middle attempt and total=3'
);

-- 7. Student 2 sees only own 1 attempt (cannot see Student 1).
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000002"}';
select ok(
  (
    with d as (select api.list_my_attempts(20, 0, null, null) as payload)
    select (payload->>'total')::int = 1
       and jsonb_array_length(payload->'items') = 1
       and (payload->'items'->0->>'attempt_id') = current_setting('test.a_s2')
    from d
  ),
  'Student 2 sees only own 1 attempt'
);

-- 8-12. Input validation rejects out-of-range limit, negative offset, bad status, bad mode.
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000001"}';

select throws_ok(
  $$select api.list_my_attempts(51, 0, null, null)$$,
  '22023', 'limit must be between 1 and 50', 'limit > 50 rejected'
);
select throws_ok(
  $$select api.list_my_attempts(0, 0, null, null)$$,
  '22023', 'limit must be between 1 and 50', 'limit < 1 rejected'
);
select throws_ok(
  $$select api.list_my_attempts(10, -1, null, null)$$,
  '22023', 'offset must be non-negative', 'negative offset rejected'
);
select throws_ok(
  $$select api.list_my_attempts(10, 0, 'INVALID', null)$$,
  '22023', 'invalid status filter', 'invalid status filter rejected'
);
select throws_ok(
  $$select api.list_my_attempts(10, 0, null, 'INVALID')$$,
  '22023', 'invalid mode filter', 'invalid mode filter rejected'
);

-- 13. User without assigned role is rejected with 42501.
reset role;
reset request.jwt.claims;

do $$
declare
  v_roleless uuid := '00000000-0000-4000-8000-000000391999';
begin
  insert into auth.users (id, aud, role, email)
  values (v_roleless, 'authenticated', 'authenticated', 't0391-roleless@example.local');
  delete from core.user_roles where user_id = v_roleless;
end;
$$;

set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000391999"}';

select throws_ok(
  $$select api.list_my_attempts(20, 0, null, null)$$,
  '42501', 'assigned role required', 'roleless user is rejected with 42501'
);

reset role;
reset request.jwt.claims;

select * from finish();
rollback;
