-- T037.1 (🔒): Verify atomic `api.submit_attempt` RPC locking, hand-calculated
-- scoring from `private.question_answer_keys`, repeated-submit idempotency,
-- expired finalization, corrupt-option & missing-key fail-closed guards,
-- anti-enumeration, and strict least-privilege isolation.
begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(26);

-- 1. Privilege, isolation, and zero-leakage checks on attempt_grader and private.question_answer_keys.
select ok(
  has_function_privilege('authenticated', 'api.submit_attempt(uuid, text, text)', 'EXECUTE')
    and not has_function_privilege('anon', 'api.submit_attempt(uuid, text, text)', 'EXECUTE')
    and not has_function_privilege('service_role', 'api.submit_attempt(uuid, text, text)', 'EXECUTE')
    and not has_schema_privilege('attempt_grader', 'auth', 'USAGE')
    and not has_schema_privilege('attempt_grader', 'api', 'CREATE')
    and has_column_privilege('attempt_grader', 'private.question_answer_keys', 'correct_option_id', 'SELECT')
    and not has_any_column_privilege('attempt_grader', 'private.question_answer_keys', 'INSERT')
    and not has_any_column_privilege('attempt_grader', 'private.question_answer_keys', 'UPDATE')
    and not has_table_privilege('attempt_grader', 'private.question_answer_keys', 'DELETE')
    and has_column_privilege('attempt_grader', 'core.attempt_answers', 'is_correct', 'UPDATE')
    and has_column_privilege('attempt_grader', 'core.attempt_answers', 'awarded_points', 'UPDATE')
    and not has_column_privilege('attempt_grader', 'core.attempt_answers', 'selected_option_id', 'UPDATE')
    and not has_column_privilege('attempt_grader', 'core.attempt_answers', 'is_marked', 'UPDATE')
    and not has_column_privilege('attempt_grader', 'core.attempt_answers', 'time_spent_seconds', 'UPDATE')
    and not has_column_privilege('attempt_grader', 'core.attempt_answers', 'answered_at', 'UPDATE')
    and not has_table_privilege('attempt_grader', 'core.attempt_answers', 'DELETE')
    and not has_any_column_privilege('attempt_grader', 'core.attempt_mutations', 'UPDATE')
    and not has_table_privilege('attempt_grader', 'core.attempt_mutations', 'DELETE')
    and not has_table_privilege('attempt_grader', 'core.attempts', 'DELETE')
    and not has_table_privilege('attempt_grader', 'core.attempt_questions', 'DELETE')
    and not has_column_privilege('attempt_grader', 'core.question_versions', 'content', 'SELECT')
    and not has_column_privilege('attempt_grader', 'core.question_versions', 'explanation', 'SELECT')
    and not has_column_privilege('attempt_grader', 'core.question_versions', 'hint', 'SELECT')
    and not has_any_column_privilege('authenticated', 'private.question_answer_keys', 'SELECT')
    and not has_any_column_privilege('anon', 'private.question_answer_keys', 'SELECT')
    and not has_any_column_privilege('attempt_writer', 'private.question_answer_keys', 'SELECT')
    and not has_any_column_privilege('attempt_payload_reader', 'private.question_answer_keys', 'SELECT')
    and not has_any_column_privilege('attempt_answer_writer', 'private.question_answer_keys', 'SELECT'),
  'attempt_grader holds strict least-privilege SELECT on private answer keys with zero secret/write/auth leakage'
);

-- 2. Return signature contains zero answer-key, option-id, explanation, or hint columns.
select ok(
  pg_get_function_result('api.submit_attempt(uuid, text, text)'::regprocedure) !~* '(correct_option_id|selected_option_id|explanation|hint)',
  'submit_attempt return signature leaks zero answer-key or grading-secret fields'
);

-- Start a seeded 36-question EXAM attempt (360.00 max pts) as Student 1.
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000001"}';

do $$
declare
  v_attempt_id uuid;
begin
  select attempt_id into v_attempt_id
  from api.start_attempt('00000000-0000-4000-8000-000000310001', 'EXAM', null);
  perform set_config('test.attempt_id', v_attempt_id::text, true);
end;
$$;

reset role;
reset request.jwt.claims;

-- Hand-calculated fixture on the 36-question sample exam (10.00 pts each):
--   - First 10 questions: CORRECT option -> 10 * 10.00 = 100.00
--   - Next 6 questions: WRONG option    -> 6  * 0.00  =   0.00
--   - Remaining 20 questions: BLANK     -> 20 * 0.00  =   0.00
do $$
declare
  v_attempt_id uuid := current_setting('test.attempt_id')::uuid;
  v_items jsonb;
begin
  select pg_catalog.jsonb_agg(
    pg_catalog.jsonb_build_object(
      'attempt_question_id', picked.aq_id,
      'selected_option_id', picked.opt_id,
      'is_marked', picked.rn = 11
    )
    order by picked.rn
  )
  into v_items
  from (
    select
      aq.id as aq_id,
      row_number() over (order by aq.sort_order) as rn,
      case
        when row_number() over (order by aq.sort_order) <= 10 then qak.correct_option_id
        else (
          select qo.id
          from core.question_options as qo
          where qo.question_version_id = aq.question_version_id
            and qo.id <> qak.correct_option_id
          order by qo.id
          limit 1
        )
      end as opt_id
    from core.attempt_questions as aq
    join private.question_answer_keys as qak
      on qak.question_version_id = aq.question_version_id
    where aq.attempt_id = v_attempt_id
  ) as picked
  where picked.rn <= 16;

  perform set_config('test.items', v_items::text, true);
end;
$$;

set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000001"}';

do $$
begin
  perform api.save_attempt_answers(
    current_setting('test.attempt_id')::uuid,
    0,
    current_setting('test.items')::jsonb
  );
end;
$$;

-- 3-8. Input validation rejects null, unpaired (both directions), blank, oversized, and uppercase hex hash.
select throws_ok(
  $$select * from api.submit_attempt(null, null, null)$$,
  '22023', 'attempt_id is required', 'null attempt_id is rejected'
);
select throws_ok(
  $$select * from api.submit_attempt(current_setting('test.attempt_id')::uuid, 'mut-only', null)$$,
  '22023', 'mutation_id and payload_hash must be paired', 'mutation_id without payload_hash is rejected'
);
select throws_ok(
  $$select * from api.submit_attempt(current_setting('test.attempt_id')::uuid, null, repeat('a', 64))$$,
  '22023', 'mutation_id and payload_hash must be paired', 'payload_hash without mutation_id is rejected'
);
select throws_ok(
  $$select * from api.submit_attempt(current_setting('test.attempt_id')::uuid, '   ', repeat('a', 64))$$,
  '22023', 'invalid mutation_id', 'blank mutation_id is rejected'
);
select throws_ok(
  $$select * from api.submit_attempt(current_setting('test.attempt_id')::uuid, repeat('m', 129), repeat('a', 64))$$,
  '22023', 'invalid mutation_id', 'oversized mutation_id is rejected'
);
select throws_ok(
  $$select * from api.submit_attempt(current_setting('test.attempt_id')::uuid, 'mut-bad-hash', repeat('A', 64))$$,
  '22023', 'invalid payload_hash', 'uppercase hex payload_hash is rejected'
);

-- 9. Submit matches hand-calculated 100.00 / 360.00 (10 right, 6 wrong, 20 blank).
do $$
declare
  v_row record;
begin
  select * into v_row
  from api.submit_attempt(
    current_setting('test.attempt_id')::uuid,
    'mut-submit-1',
    repeat('a', 64)
  );
  perform set_config('test.first_status', v_row.status, true);
  perform set_config('test.first_raw', v_row.raw_score::text, true);
  perform set_config('test.first_max', v_row.max_score::text, true);
  perform set_config('test.first_correct', v_row.correct_count::text, true);
  perform set_config('test.first_wrong', v_row.wrong_count::text, true);
  perform set_config('test.first_blank', v_row.blank_count::text, true);
  perform set_config('test.first_rev', v_row.revision::text, true);
  perform set_config('test.first_replay', v_row.is_replay::text, true);
  perform set_config('test.first_submitted_at', v_row.submitted_at::text, true);
  perform set_config('test.first_finalized_at', v_row.finalized_at::text, true);
end;
$$;

select is(
  format(
    '%s|%s|%s|%s|%s|%s|%s|%s',
    current_setting('test.first_status'),
    current_setting('test.first_raw'),
    current_setting('test.first_max'),
    current_setting('test.first_correct'),
    current_setting('test.first_wrong'),
    current_setting('test.first_blank'),
    current_setting('test.first_rev'),
    current_setting('test.first_replay')
  ),
  'GRADED|100.00|360.00|10|6|20|2|false',
  'submit_attempt matches hand-calculated raw_score/max_score and counts (10 right, 6 wrong, 20 blank)'
);

-- 10. Same mutation_id + hash replays stored result without bumping revision.
select results_eq(
  $$select status, raw_score, max_score, correct_count, wrong_count, blank_count, revision, is_replay
    from api.submit_attempt(current_setting('test.attempt_id')::uuid, 'mut-submit-1', repeat('a', 64))$$,
  $$values ('GRADED'::text, 100.00::numeric(8,2), 360.00::numeric(8,2), 10, 6, 20, 2, true)$$,
  'replaying same SUBMIT mutation_id returns identical scores with is_replay=true and unchanged revision'
);

-- 11. Same mutation_id + different hash raises 55000 mutation payload conflict.
select throws_ok(
  $$select * from api.submit_attempt(current_setting('test.attempt_id')::uuid, 'mut-submit-1', repeat('b', 64))$$,
  '55000', 'mutation payload conflict', 'reusing SUBMIT mutation_id with different hash raises 55000'
);

-- 12. Repeated submit without mutation_id preserves scores, timestamps, and revision.
select results_eq(
  $$select status, raw_score, max_score, submitted_at, finalized_at, revision, is_replay
    from api.submit_attempt(current_setting('test.attempt_id')::uuid, null, null)$$,
  $$values (
    'GRADED'::text,
    100.00::numeric(8,2),
    360.00::numeric(8,2),
    current_setting('test.first_submitted_at')::timestamptz,
    current_setting('test.first_finalized_at')::timestamptz,
    2,
    true
  )$$,
  'repeated submit without mutation_id preserves scores, timestamps, and revision'
);

-- 13-14. New mutation_id on already-GRADED attempt records a receipt and rejects later hash conflict.
select results_eq(
  $$select status, raw_score, max_score, revision, is_replay
    from api.submit_attempt(current_setting('test.attempt_id')::uuid, 'mut-submit-2', repeat('c', 64))$$,
  $$values ('GRADED'::text, 100.00::numeric(8,2), 360.00::numeric(8,2), 2, true)$$,
  'new mutation_id on already-GRADED attempt returns stored score with is_replay=true'
);
select throws_ok(
  $$select * from api.submit_attempt(current_setting('test.attempt_id')::uuid, 'mut-submit-2', repeat('d', 64))$$,
  '55000', 'mutation payload conflict', 'reusing the post-grading mutation_id with different hash raises 55000'
);

-- 15-16. core.attempts persists GRADED, attempt_answers is populated, and receipt leaks zero secrets.
reset role;
reset request.jwt.claims;

select results_eq(
  $$select status, raw_score, max_score, revision from core.attempts where id = current_setting('test.attempt_id')::uuid$$,
  $$values ('GRADED'::text, 100.00::numeric(8,2), 360.00::numeric(8,2), 2)$$,
  'core.attempts persists GRADED status, raw_score=100.00, max_score=360.00, revision=2'
);

select ok(
  (select count(*)::integer from core.attempt_answers aa join core.attempt_questions aq on aq.id = aa.attempt_question_id where aq.attempt_id = current_setting('test.attempt_id')::uuid and aa.is_correct is not null and aa.awarded_points is not null) = 36
    and not exists (
      select 1
      from core.attempt_mutations m
      where m.attempt_id = current_setting('test.attempt_id')::uuid
        and m.operation = 'SUBMIT'
        and (m.result ? 'correct_option_id' or m.result ? 'selected_option_id' or m.result ? 'explanation' or m.result ? 'hint')
    ),
  'T037.2 populates is_correct/awarded_points for all 36 attempt_answers rows and stores zero secrets in SUBMIT receipt'
);

-- 17. All-blank attempt scores 0.00 / 360.00 with blank_count = 36.
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000001"}';

do $$
declare
  v_blank_id uuid;
begin
  select attempt_id into v_blank_id
  from api.start_attempt('00000000-0000-4000-8000-000000310001', 'EXAM', null);
  perform set_config('test.blank_attempt_id', v_blank_id::text, true);
end;
$$;

select results_eq(
  $$select status, raw_score, max_score, correct_count, wrong_count, blank_count, is_replay
    from api.submit_attempt(current_setting('test.blank_attempt_id')::uuid, null, null)$$,
  $$values ('GRADED'::text, 0.00::numeric(8,2), 360.00::numeric(8,2), 0, 0, 36, false)$$,
  'all-blank attempt grades as 0.00 / 360.00 with 36 blanks'
);

-- 18. Practice mode 1.00-pt fixture (T001.3 example 2: 7 right, 2 wrong, 1 blank = 7.00 / 10.00).
reset role;
reset request.jwt.claims;

do $$
declare
  v_prac_id uuid;
begin
  insert into core.attempts (user_id, mode, status, started_at, expires_at, max_score)
  values ('00000000-0000-4000-8000-000000000001', 'TOPIC_PRACTICE', 'IN_PROGRESS', now() - interval '5 minutes', now() + interval '25 minutes', 10.00)
  returning id into v_prac_id;

  insert into core.attempt_questions (attempt_id, question_version_id, sort_order, points, option_order)
  select
    v_prac_id,
    aq.question_version_id,
    row_number() over (order by aq.sort_order),
    1.00,
    aq.option_order
  from core.attempt_questions aq
  where aq.attempt_id = current_setting('test.attempt_id')::uuid
  order by aq.sort_order
  limit 10;

  insert into core.attempt_answers (attempt_question_id, selected_option_id, is_marked, time_spent_seconds, answered_at)
  select
    aq.id,
    case
      when aq.sort_order <= 7 then qak.correct_option_id
      else (
        select qo.id
        from core.question_options qo
        where qo.question_version_id = aq.question_version_id
          and qo.id <> qak.correct_option_id
        order by qo.id
        limit 1
      )
    end,
    false,
    5,
    now()
  from core.attempt_questions aq
  join private.question_answer_keys qak on qak.question_version_id = aq.question_version_id
  where aq.attempt_id = v_prac_id
    and aq.sort_order <= 9;

  perform set_config('test.prac_attempt_id', v_prac_id::text, true);
end;
$$;

set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000001"}';

select results_eq(
  $$select status, raw_score, max_score, correct_count, wrong_count, blank_count
    from api.submit_attempt(current_setting('test.prac_attempt_id')::uuid, null, null)$$,
  $$values ('GRADED'::text, 7.00::numeric(8,2), 10.00::numeric(8,2), 7, 2, 1)$$,
  'practice 1.00-pt fixture matches T001.3 example 2 (7.00 / 10.00: 7 right, 2 wrong, 1 blank)'
);

-- 19. EXPIRED attempt grades saved valid answers and preserves earlier finalized_at.
do $$
declare
  v_exp_id uuid;
begin
  select attempt_id into v_exp_id
  from api.start_attempt('00000000-0000-4000-8000-000000310001', 'EXAM', null);
  perform set_config('test.expired_attempt_id', v_exp_id::text, true);
end;
$$;

reset role;
reset request.jwt.claims;

do $$
declare
  v_exp_id uuid := current_setting('test.expired_attempt_id')::uuid;
  v_aq1 uuid;
  v_correct1 uuid;
begin
  select aq.id, qak.correct_option_id into v_aq1, v_correct1
  from core.attempt_questions aq
  join private.question_answer_keys qak on qak.question_version_id = aq.question_version_id
  where aq.attempt_id = v_exp_id and aq.sort_order = 1;

  insert into core.attempt_answers (attempt_question_id, selected_option_id, is_marked, time_spent_seconds, answered_at)
  values (v_aq1, v_correct1, false, 12, now());

  update core.attempts
  set status = 'EXPIRED', started_at = now() - interval '2 minutes', finalized_at = now() - interval '1 minute', expires_at = now() - interval '1 minute'
  where id = v_exp_id;

  perform set_config('test.expired_finalized_at', (select finalized_at::text from core.attempts where id = v_exp_id), true);
end;
$$;

set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000001"}';

select results_eq(
  $$select status, raw_score, max_score, correct_count, wrong_count, blank_count, finalized_at
    from api.submit_attempt(current_setting('test.expired_attempt_id')::uuid, null, null)$$,
  $$values ('EXPIRED'::text, 10.00::numeric(8,2), 360.00::numeric(8,2), 1, 0, 35, current_setting('test.expired_finalized_at')::timestamptz)$$,
  'EXPIRED attempt grades saved valid answers, keeps EXPIRED status, and preserves earlier finalized_at'
);

-- 20. Corrupt cross-version selected_option_id fails closed with 55000.
reset role;
reset request.jwt.claims;

do $$
declare
  v_corrupt_id uuid;
  v_aq1 uuid;
  v_other_opt uuid;
begin
  insert into core.attempts (user_id, mode, status, max_score)
  values ('00000000-0000-4000-8000-000000000001', 'TOPIC_PRACTICE', 'IN_PROGRESS', 2.00)
  returning id into v_corrupt_id;

  insert into core.attempt_questions (attempt_id, question_version_id, sort_order, points, option_order)
  select v_corrupt_id, aq.question_version_id, row_number() over (order by aq.sort_order), 1.00, aq.option_order
  from core.attempt_questions aq
  where aq.attempt_id = current_setting('test.attempt_id')::uuid
  order by aq.sort_order
  limit 2;

  select id into v_aq1 from core.attempt_questions where attempt_id = v_corrupt_id and sort_order = 1;
  select qo.id into v_other_opt
  from core.attempt_questions aq2
  join core.question_options qo on qo.question_version_id = aq2.question_version_id
  where aq2.attempt_id = v_corrupt_id and aq2.sort_order = 2
  limit 1;

  insert into core.attempt_answers (attempt_question_id, selected_option_id, is_marked, time_spent_seconds, answered_at)
  values (v_aq1, v_other_opt, false, 1, now());

  perform set_config('test.corrupt_attempt_id', v_corrupt_id::text, true);
end;
$$;

set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000001"}';

select throws_ok(
  $$select * from api.submit_attempt(current_setting('test.corrupt_attempt_id')::uuid, null, null)$$,
  '55000', 'invalid selected option', 'corrupt cross-version selected_option_id fails closed with 55000'
);

-- 21-22. Missing private answer key and empty attempt snapshot fail closed with 55000.
reset role;
reset request.jwt.claims;

do $$
declare
  v_missing_id uuid;
  v_empty_id uuid;
  v_q_id uuid;
  v_qv_id uuid;
  v_opt_id uuid;
  v_subject_id uuid;
begin
  select id into v_subject_id from core.subjects order by sort_order limit 1;
  insert into core.questions (created_by, status)
  values ('00000000-0000-4000-8000-000000000003', 'draft')
  returning id into v_q_id;
  insert into core.question_versions (question_id, version_no, subject_id, content)
  values (v_q_id, 1, v_subject_id, 'No key question')
  returning id into v_qv_id;
  insert into core.question_options (question_version_id, content, sort_order)
  values (v_qv_id, 'Only option', 1)
  returning id into v_opt_id;

  insert into core.attempts (user_id, mode, status, max_score)
  values ('00000000-0000-4000-8000-000000000001', 'TOPIC_PRACTICE', 'IN_PROGRESS', 1.00)
  returning id into v_missing_id;
  insert into core.attempt_questions (attempt_id, question_version_id, sort_order, points, option_order)
  values (v_missing_id, v_qv_id, 1, 1.00, array[v_opt_id]);

  insert into core.attempts (user_id, mode, status, max_score)
  values ('00000000-0000-4000-8000-000000000001', 'TOPIC_PRACTICE', 'IN_PROGRESS', 0.00)
  returning id into v_empty_id;

  perform set_config('test.missing_key_attempt_id', v_missing_id::text, true);
  perform set_config('test.empty_attempt_id', v_empty_id::text, true);
end;
$$;

set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000001"}';

select throws_ok(
  $$select * from api.submit_attempt(current_setting('test.missing_key_attempt_id')::uuid, null, null)$$,
  '55000', 'question answer key missing', 'missing private answer key fails closed with 55000'
);
select throws_ok(
  $$select * from api.submit_attempt(current_setting('test.empty_attempt_id')::uuid, null, null)$$,
  '55000', 'attempt has no questions', 'empty attempt snapshot fails closed with 55000'
);

-- 23-24. Cross-user and missing attempt return uniform P0002.
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000002"}';
select throws_ok(
  $$select * from api.submit_attempt(current_setting('test.attempt_id')::uuid, null, null)$$,
  'P0002', 'attempt not found', 'cross-user submit returns uniform P0002'
);
select throws_ok(
  $$select * from api.submit_attempt('00000000-0000-4000-8000-000000999999', null, null)$$,
  'P0002', 'attempt not found', 'non-existent attempt submit returns uniform P0002'
);

-- 25-26. Unauthenticated and roleless callers rejected with 42501.
reset role;
reset request.jwt.claims;
insert into auth.users (id, email)
values ('00000000-0000-4000-8000-000000371099', 'roleless-t037-1@example.test');
insert into core.profiles (user_id, full_name)
values ('00000000-0000-4000-8000-000000371099', 'Roleless T037.1')
on conflict (user_id) do nothing;
delete from core.user_roles
where user_id = '00000000-0000-4000-8000-000000371099';

set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000371099"}';
select throws_ok(
  $$select * from api.submit_attempt(current_setting('test.attempt_id')::uuid, null, null)$$,
  '42501', 'assigned role required', 'roleless user is rejected with 42501'
);

reset request.jwt.claims;
select throws_ok(
  $$select * from api.submit_attempt(current_setting('test.attempt_id')::uuid, null, null)$$,
  '42501', 'authentication required', 'unauthenticated submit is rejected with 42501'
);

reset role;
select * from finish();
rollback;
