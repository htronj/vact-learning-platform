-- T037.4 (🔒): Verify atomic expiry finalization & grading across read
-- (`api.get_attempt_payload`), save (`api.save_attempt_answers`), and submit
-- (`api.submit_attempt`), plus strict least-privilege isolation of
-- `private.finalize_expired_attempt(uuid)`.
begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(10);

-- 1. Privilege isolation: readers/writers keep ZERO direct access to answer keys or scores,
--    and callers cannot execute private.finalize_expired_attempt directly.
select ok(
  not has_function_privilege('authenticated', 'private.finalize_expired_attempt(uuid)', 'EXECUTE')
    and not has_function_privilege('anon', 'private.finalize_expired_attempt(uuid)', 'EXECUTE')
    and not has_function_privilege('service_role', 'private.finalize_expired_attempt(uuid)', 'EXECUTE')
    and has_function_privilege('attempt_payload_reader', 'private.finalize_expired_attempt(uuid)', 'EXECUTE')
    and has_function_privilege('attempt_answer_writer', 'private.finalize_expired_attempt(uuid)', 'EXECUTE')
    and not has_any_column_privilege('attempt_payload_reader', 'private.question_answer_keys', 'SELECT')
    and not has_any_column_privilege('attempt_answer_writer', 'private.question_answer_keys', 'SELECT')
    and not has_column_privilege('attempt_payload_reader', 'core.attempts', 'raw_score', 'SELECT')
    and not has_column_privilege('attempt_answer_writer', 'core.attempts', 'raw_score', 'SELECT')
    and not has_column_privilege('attempt_payload_reader', 'core.attempt_answers', 'is_correct', 'SELECT')
    and not has_column_privilege('attempt_answer_writer', 'core.attempt_answers', 'is_correct', 'SELECT'),
  'private.finalize_expired_attempt keeps reader/writer roles isolated from answer keys and grading fields'
);

-- Create 3 attempts as Student 1, each with Q1 answered CORRECT (10.00 / 360.00):
--   read_exp: expired before api.get_attempt_payload
--   save_exp: expired before api.save_attempt_answers (late answer on Q2 must be ignored)
--   sub_exp : expired before api.submit_attempt (simulating offline expiry -> reconnect)
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000001"}';

do $$
declare
  v_read uuid;
  v_save uuid;
  v_sub uuid;
begin
  select attempt_id into v_read from api.start_attempt('00000000-0000-4000-8000-000000310001', 'EXAM', null);
  select attempt_id into v_save from api.start_attempt('00000000-0000-4000-8000-000000310001', 'EXAM', null);
  select attempt_id into v_sub from api.start_attempt('00000000-0000-4000-8000-000000310001', 'EXAM', null);
  perform set_config('test.read_exp', v_read::text, true);
  perform set_config('test.save_exp', v_save::text, true);
  perform set_config('test.sub_exp', v_sub::text, true);
end;
$$;

reset role;
reset request.jwt.claims;

do $$
declare
  v_id uuid;
  v_aq1 uuid;
  v_aq2 uuid;
  v_correct1 uuid;
  v_correct2 uuid;
begin
  foreach v_id in array array[
    current_setting('test.read_exp')::uuid,
    current_setting('test.save_exp')::uuid,
    current_setting('test.sub_exp')::uuid
  ] loop
    select aq.id, qak.correct_option_id into v_aq1, v_correct1
    from core.attempt_questions aq
    join private.question_answer_keys qak on qak.question_version_id = aq.question_version_id
    where aq.attempt_id = v_id and aq.sort_order = 1;

    insert into core.attempt_answers (attempt_question_id, selected_option_id, is_marked, time_spent_seconds, answered_at)
    values (v_aq1, v_correct1, false, 10, now() - interval '10 minutes');

    update core.attempts
    set started_at = now() - interval '50 minutes',
        expires_at = now() - interval '1 second'
    where id = v_id;
  end loop;

  select aq.id, qak.correct_option_id into v_aq2, v_correct2
  from core.attempt_questions aq
  join private.question_answer_keys qak on qak.question_version_id = aq.question_version_id
  where aq.attempt_id = current_setting('test.save_exp')::uuid and aq.sort_order = 2;

  perform set_config('test.save_aq2', v_aq2::text, true);
  perform set_config('test.save_correct2', v_correct2::text, true);
end;
$$;

-- 2-3. READ after expiry finalizes & grades atomically with zero secret/score leakage in JSON DTO.
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000001"}';

do $$
declare
  v_payload jsonb;
begin
  v_payload := api.get_attempt_payload(current_setting('test.read_exp')::uuid);
  perform set_config('test.read_payload', v_payload::text, true);
end;
$$;

select ok(
  (current_setting('test.read_payload')::jsonb)->>'status' = 'EXPIRED'
    and ((current_setting('test.read_payload')::jsonb)->>'revision')::integer = 1
    and not ((current_setting('test.read_payload')::jsonb) ? 'raw_score')
    and not ((current_setting('test.read_payload')::jsonb) ? 'correct_option_id')
    and not ((current_setting('test.read_payload')::jsonb) ? 'explanation')
    and not ((current_setting('test.read_payload')::jsonb) ? 'hint'),
  'get_attempt_payload after expiry returns status=EXPIRED, revision=1, and zero secret/score fields'
);

reset role;
reset request.jwt.claims;

select ok(
  (select status = 'EXPIRED' and raw_score = 10.00 and max_score = 360.00 and finalized_at is not null and revision = 1
     from core.attempts where id = current_setting('test.read_exp')::uuid)
    and (select count(*) from core.attempt_answers aa join core.attempt_questions aq on aq.id = aa.attempt_question_id
           where aq.attempt_id = current_setting('test.read_exp')::uuid and aa.is_correct is not null) = 36,
  'read-triggered expiry commits EXPIRED, raw_score=10.00/360.00, finalized_at, and 36 graded attempt_answers'
);

-- 4. Subsequent submit after read-triggered expiry replays already-committed EXPIRED scores without bumping revision.
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000001"}';

select results_eq(
  $$select status, raw_score, max_score, correct_count, wrong_count, blank_count, revision, is_replay
    from api.submit_attempt(current_setting('test.read_exp')::uuid, null, null)$$,
  $$values ('EXPIRED'::text, 10.00::numeric(8,2), 360.00::numeric(8,2), 1, 0, 35, 1, true)$$,
  'submit_attempt after read-triggered expiry replays frozen EXPIRED result with is_replay=true'
);

-- 5-7. SAVE after expiry ignores late answer on Q2, returns EXPIRED saved_count=0, and commits graded prior state.
select results_eq(
  $$select outcome, status, revision, saved_count, is_replay
    from api.save_attempt_answers(
      current_setting('test.save_exp')::uuid,
      0,
      pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
        'attempt_question_id', current_setting('test.save_aq2'),
        'selected_option_id', current_setting('test.save_correct2'),
        'is_marked', false
      ))
    )$$,
  $$values ('EXPIRED'::text, 'EXPIRED'::text, 1, 0, false)$$,
  'save_attempt_answers after expiry returns EXPIRED, revision=1, saved_count=0'
);

reset role;
reset request.jwt.claims;

select results_eq(
  $$select status, raw_score, max_score, revision from core.attempts where id = current_setting('test.save_exp')::uuid$$,
  $$values ('EXPIRED'::text, 10.00::numeric(8,2), 360.00::numeric(8,2), 1)$$,
  'save-triggered expiry commits EXPIRED with raw_score=10.00/360.00 (ignoring late Q2)'
);

select results_eq(
  $$select selected_option_id, is_correct, awarded_points from core.attempt_answers where attempt_question_id = current_setting('test.save_aq2')::uuid$$,
  $$values (null::uuid, false, 0.00::numeric(6,2))$$,
  'late Q2 answer was rejected and materialized as blank (0.00)'
);

-- 8-10. SUBMIT after expiry (offline expiry -> reconnect) commits EXPIRED + grades, then replays identically.
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000001"}';

select results_eq(
  $$select status, raw_score, max_score, correct_count, wrong_count, blank_count, revision, is_replay
    from api.submit_attempt(current_setting('test.sub_exp')::uuid, 'mut-exp-1', repeat('f', 64))$$,
  $$values ('EXPIRED'::text, 10.00::numeric(8,2), 360.00::numeric(8,2), 1, 0, 35, 1, false)$$,
  'submit_attempt after offline expiry commits EXPIRED and grades saved valid answers'
);

select results_eq(
  $$select status, raw_score, max_score, correct_count, wrong_count, blank_count, revision, is_replay
    from api.submit_attempt(current_setting('test.sub_exp')::uuid, 'mut-exp-1', repeat('f', 64))$$,
  $$values ('EXPIRED'::text, 10.00::numeric(8,2), 360.00::numeric(8,2), 1, 0, 35, 1, true)$$,
  'replaying expired SUBMIT mutation returns identical frozen result with is_replay=true'
);

reset role;
reset request.jwt.claims;

select is(
  (select count(*)::integer from core.attempt_answers aa join core.attempt_questions aq on aq.id = aa.attempt_question_id
     where aq.attempt_id = current_setting('test.sub_exp')::uuid and aa.is_correct is not null),
  36,
  'submit-triggered expiry persists graded attempt_answers for all 36 snapshot questions'
);

select * from finish();
rollback;
