-- T037.3 (🔒): Verify `api.submit_attempt` replay idempotency across null and
-- paired `mutation_id` calls, post-grading answer-key change immunity, blocked
-- `save_attempt_answers`, and direct RLS immutability for `attempt_grader`.
begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(10);

-- Fixture A: attempt graded with p_mutation_id = null (1 right, 35 blank = 10.00 / 360.00).
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000001"}';

do $$
declare
  v_a uuid;
  v_b uuid;
begin
  select attempt_id into v_a
  from api.start_attempt('00000000-0000-4000-8000-000000310001', 'EXAM', null);
  select attempt_id into v_b
  from api.start_attempt('00000000-0000-4000-8000-000000310001', 'EXAM', null);
  perform set_config('test.attempt_a', v_a::text, true);
  perform set_config('test.attempt_b', v_b::text, true);
end;
$$;

reset role;
reset request.jwt.claims;

do $$
declare
  v_aq1_a uuid;
  v_aq1_b uuid;
  v_qv1 uuid;
  v_correct_opt uuid;
  v_wrong_opt uuid;
begin
  select aq.id, aq.question_version_id, qak.correct_option_id
  into v_aq1_a, v_qv1, v_correct_opt
  from core.attempt_questions aq
  join private.question_answer_keys qak on qak.question_version_id = aq.question_version_id
  where aq.attempt_id = current_setting('test.attempt_a')::uuid and aq.sort_order = 1;

  select aq.id into v_aq1_b
  from core.attempt_questions aq
  where aq.attempt_id = current_setting('test.attempt_b')::uuid and aq.question_version_id = v_qv1;

  select qo.id into v_wrong_opt
  from core.question_options qo
  where qo.question_version_id = v_qv1
    and qo.id <> v_correct_opt
  order by qo.id
  limit 1;

  insert into core.attempt_answers (attempt_question_id, selected_option_id, is_marked, time_spent_seconds, answered_at)
  values
    (v_aq1_a, v_correct_opt, false, 15, now()),
    (v_aq1_b, v_correct_opt, false, 20, now());

  perform set_config('test.aq1_a', v_aq1_a::text, true);
  perform set_config('test.aq1_b', v_aq1_b::text, true);
  perform set_config('test.qv1', v_qv1::text, true);
  perform set_config('test.correct_opt', v_correct_opt::text, true);
  perform set_config('test.wrong_opt', v_wrong_opt::text, true);
end;
$$;

-- 1. First submit (null mutation_id) grades 10.00 / 360.00.
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000001"}';

do $$
declare
  v_row record;
begin
  select * into v_row
  from api.submit_attempt(current_setting('test.attempt_a')::uuid, null, null);
  perform set_config('test.a_sub', v_row.submitted_at::text, true);
  perform set_config('test.a_fin', v_row.finalized_at::text, true);
  perform set_config('test.a_summary', format('%s|%s|%s|%s|%s|%s|%s|%s',
    v_row.status, v_row.raw_score, v_row.max_score, v_row.correct_count,
    v_row.wrong_count, v_row.blank_count, v_row.revision, v_row.is_replay), true);
end;
$$;

select is(
  current_setting('test.a_summary'),
  'GRADED|10.00|360.00|1|0|35|1|f',
  'first submit with null mutation_id grades 10.00 / 360.00 with is_replay=false'
);

-- 2. Second submit (null mutation_id) returns identical scores, counts, timestamps, and revision.
select results_eq(
  $$select status, raw_score, max_score, correct_count, wrong_count, blank_count, submitted_at, finalized_at, revision, is_replay
    from api.submit_attempt(current_setting('test.attempt_a')::uuid, null, null)$$,
  $$values (
    'GRADED'::text,
    10.00::numeric(8,2),
    360.00::numeric(8,2),
    1, 0, 35,
    current_setting('test.a_sub')::timestamptz,
    current_setting('test.a_fin')::timestamptz,
    1,
    true
  )$$,
  'second submit with null mutation_id replays exact frozen result without bumping revision'
);

-- 3. No-mutation_id submits produce 36 attempt_answers rows and 0 SUBMIT receipts.
reset role;
reset request.jwt.claims;

select ok(
  (select count(*) from core.attempt_answers aa join core.attempt_questions aq on aq.id = aa.attempt_question_id where aq.attempt_id = current_setting('test.attempt_a')::uuid) = 36
    and (select count(*) from core.attempt_mutations where attempt_id = current_setting('test.attempt_a')::uuid and operation = 'SUBMIT') = 0,
  'no-mutation_id repeated submits keep exact 36 attempt_answers rows and 0 SUBMIT receipts'
);

-- 5. Fixture B graded with paired mutation_id + hash, then replayed.
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000001"}';

do $$
declare
  v_first record;
  v_second record;
begin
  select * into v_first from api.submit_attempt(current_setting('test.attempt_b')::uuid, 'mut-idem-1', repeat('e', 64));
  select * into v_second from api.submit_attempt(current_setting('test.attempt_b')::uuid, 'mut-idem-1', repeat('e', 64));
  perform set_config('test.b_check', format('%s|%s|%s|%s|%s',
    v_first.is_replay, v_second.is_replay, v_first.raw_score, v_second.raw_score, v_second.revision), true);
end;
$$;

-- Flip authoritative private answer key AFTER both attempts are graded.
reset role;
reset request.jwt.claims;

alter table private.question_answer_keys disable trigger user;
update private.question_answer_keys
set correct_option_id = current_setting('test.wrong_opt')::uuid
where question_version_id = current_setting('test.qv1')::uuid;
alter table private.question_answer_keys enable trigger user;

-- 4. No-mutation_id replay remains immune to post-grading answer-key change.
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000001"}';

select results_eq(
  $$select status, raw_score, max_score, correct_count, wrong_count, blank_count, is_replay
    from api.submit_attempt(current_setting('test.attempt_a')::uuid, null, null)$$,
  $$values ('GRADED'::text, 10.00::numeric(8,2), 360.00::numeric(8,2), 1, 0, 35, true)$$,
  'null-mutation_id replay ignores post-grading answer-key change and preserves 10.00 / 360.00'
);

-- 5. Paired mutation_id first+replay recorded exact 1 receipt.
reset role;
reset request.jwt.claims;

select ok(
  current_setting('test.b_check') = 'f|t|10.00|10.00|1'
    and (select count(*) from core.attempt_mutations where attempt_id = current_setting('test.attempt_b')::uuid and operation = 'SUBMIT') = 1,
  'paired mutation_id submit+replay returns identical scores with exact 1 SUBMIT receipt'
);

-- 6. Paired mutation_id replay ignores post-grading answer-key change.
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000001"}';

select results_eq(
  $$select status, raw_score, max_score, correct_count, wrong_count, blank_count, is_replay
    from api.submit_attempt(current_setting('test.attempt_b')::uuid, 'mut-idem-1', repeat('e', 64))$$,
  $$values ('GRADED'::text, 10.00::numeric(8,2), 360.00::numeric(8,2), 1, 0, 35, true)$$,
  'paired-mutation_id replay ignores post-grading answer-key change'
);

-- 7. Calling save_attempt_answers after submit is rejected with 55000.
select throws_ok(
  $$select * from api.save_attempt_answers(
      current_setting('test.attempt_a')::uuid,
      1,
      pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
        'attempt_question_id', current_setting('test.aq1_a'),
        'selected_option_id', current_setting('test.wrong_opt'),
        'is_marked', true
      ))
    )$$,
  '55000', 'attempt already finalized', 'save_attempt_answers is blocked after submit_attempt'
);

-- 8. Blocked save left graded row and raw_score untouched.
reset role;
reset request.jwt.claims;

select results_eq(
  $$select aa.selected_option_id, aa.is_correct, aa.awarded_points, a.raw_score
    from core.attempt_answers aa
    join core.attempt_questions aq on aq.id = aa.attempt_question_id
    join core.attempts a on a.id = aq.attempt_id
    where aa.attempt_question_id = current_setting('test.aq1_a')::uuid$$,
  $$values (current_setting('test.correct_opt')::uuid, true, 10.00::numeric(6,2), 10.00::numeric(8,2))$$,
  'graded attempt_answers row and raw_score stay immutable after blocked save_attempt_answers'
);

-- 9-10. Direct RLS immutability check as attempt_grader on a GRADED attempt.
grant attempt_grader to current_user with set true;
set local role attempt_grader;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000001"}';

do $$
declare
  v_updated integer;
  v_insert_sqlstate text := 'NONE';
begin
  update core.attempt_answers
  set is_correct = false, awarded_points = 0.00
  where attempt_question_id = current_setting('test.aq1_a')::uuid;
  get diagnostics v_updated = row_count;
  perform set_config('test.grader_updated_count', v_updated::text, true);

  begin
    insert into core.attempt_answers (attempt_question_id, selected_option_id, is_correct, awarded_points, time_spent_seconds, is_marked, answered_at)
    values (current_setting('test.aq1_a')::uuid, null, false, 0.00, 0, false, null);
  exception when insufficient_privilege then
    v_insert_sqlstate := sqlstate;
  end;
  perform set_config('test.grader_insert_sqlstate', v_insert_sqlstate, true);
end;
$$;

reset role;
reset request.jwt.claims;

select is(
  current_setting('test.grader_updated_count'),
  '0',
  'attempt_grader RLS blocks direct UPDATE on GRADED attempt_answers (0 rows updated)'
);

select is(
  current_setting('test.grader_insert_sqlstate'),
  '42501',
  'attempt_grader RLS blocks direct INSERT on GRADED attempt_answers with 42501'
);

select * from finish();
rollback;
