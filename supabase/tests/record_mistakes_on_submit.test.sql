-- T052.2 (🔒): Verify wrong answers (never blanks or correct) are recorded
-- atomically inside attempt submit / expiry finalization, second wrong
-- increments `wrong_count`, preserves `mistake_reason`, clears `resolved_at`,
-- handles multi-version same-question rows and out-of-order timestamps, stays
-- idempotent on submit replay, rolls back the entire transaction on SQL error,
-- keeps unreleased exams masked, and enforces least-privilege grants and RLS.
begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(22);

-- 1. Execute privileges and column-level least privilege on student_mistakes.
select ok(
  not has_function_privilege('anon', 'private.record_attempt_mistakes(uuid, timestamptz)', 'EXECUTE')
    and not has_function_privilege('authenticated', 'private.record_attempt_mistakes(uuid, timestamptz)', 'EXECUTE')
    and not has_function_privilege('service_role', 'private.record_attempt_mistakes(uuid, timestamptz)', 'EXECUTE')
    and has_function_privilege('attempt_grader', 'private.record_attempt_mistakes(uuid, timestamptz)', 'EXECUTE')
    and not has_table_privilege('anon', 'core.student_mistakes', 'SELECT,INSERT,UPDATE,DELETE')
    and not has_table_privilege('authenticated', 'core.student_mistakes', 'SELECT,INSERT,UPDATE,DELETE')
    and not has_table_privilege('service_role', 'core.student_mistakes', 'SELECT,INSERT,UPDATE,DELETE')
    and has_column_privilege('attempt_grader', 'core.attempt_questions', 'sort_order', 'SELECT')
    and not has_column_privilege('attempt_grader', 'core.student_mistakes', 'mistake_reason', 'SELECT')
    and not has_column_privilege('attempt_grader', 'core.student_mistakes', 'mistake_reason', 'INSERT')
    and not has_column_privilege('attempt_grader', 'core.student_mistakes', 'mistake_reason', 'UPDATE')
    and not has_column_privilege('attempt_grader', 'core.student_mistakes', 'user_id', 'UPDATE')
    and not has_column_privilege('attempt_grader', 'core.student_mistakes', 'question_id', 'UPDATE')
    and not has_table_privilege('attempt_grader', 'core.student_mistakes', 'DELETE'),
  'record_attempt_mistakes and student_mistakes grants are strictly least-privilege'
);

do $$
declare
  v_math uuid;
  v_teacher uuid := '00000000-0000-4000-8000-000000000003';
  v_s1 uuid := '00000000-0000-4000-8000-000000522001';
  v_s2 uuid := '00000000-0000-4000-8000-000000522002';
  v_s3 uuid := '00000000-0000-4000-8000-000000522003';
  v_student_role uuid;
  v_topic uuid := '00000000-0000-4000-8000-000000522101';
  v_q1 uuid := '00000000-0000-4000-8000-000000522201';
  v_q2 uuid := '00000000-0000-4000-8000-000000522202';
  v_q3 uuid := '00000000-0000-4000-8000-000000522203';
  v_qv1 uuid := '00000000-0000-4000-8000-000000522301';
  v_qv1_v2 uuid := '00000000-0000-4000-8000-000000522304';
  v_qv2 uuid := '00000000-0000-4000-8000-000000522302';
  v_qv3 uuid := '00000000-0000-4000-8000-000000522303';
  v_o1_ok uuid := '00000000-0000-4000-8000-000000522401';
  v_o1_bad uuid := '00000000-0000-4000-8000-000000522402';
  v_o1v2_ok uuid := '00000000-0000-4000-8000-000000522407';
  v_o1v2_bad uuid := '00000000-0000-4000-8000-000000522408';
  v_o2_ok uuid := '00000000-0000-4000-8000-000000522403';
  v_o2_bad uuid := '00000000-0000-4000-8000-000000522404';
  v_o3_ok uuid := '00000000-0000-4000-8000-000000522405';
  v_o3_bad uuid := '00000000-0000-4000-8000-000000522406';
  v_exam uuid := '00000000-0000-4000-8000-000000522601';
  v_ev uuid := '00000000-0000-4000-8000-000000522701';
  v_exam_mv uuid := '00000000-0000-4000-8000-000000522602';
  v_ev_mv uuid := '00000000-0000-4000-8000-000000522702';
  v_exam_rel uuid := '00000000-0000-4000-8000-000000522603';
  v_ev_rel uuid := '00000000-0000-4000-8000-000000522703';
  v_sec uuid;
begin
  select id into v_math from core.subjects where code = 'math';
  select id into v_student_role from core.roles where name = 'Student';

  insert into auth.users (id, aud, role, email) values
    (v_s1, 'authenticated', 'authenticated', 't0522-s1@example.test'),
    (v_s2, 'authenticated', 'authenticated', 't0522-s2@example.test'),
    (v_s3, 'authenticated', 'authenticated', 't0522-s3@example.test');
  insert into core.profiles (user_id, full_name) values
    (v_s1, 'T052.2 Student 1'),
    (v_s2, 'T052.2 Student 2'),
    (v_s3, 'T052.2 Student 3')
  on conflict (user_id) do update set full_name = excluded.full_name;
  insert into core.user_roles (user_id, role_id) values
    (v_s1, v_student_role),
    (v_s2, v_student_role),
    (v_s3, v_student_role)
  on conflict (user_id, role_id) do nothing;

  insert into core.topics (id, subject_id, name, sort_order, status)
  values (v_topic, v_math, 'T052.2 Topic', 722, 'published');

  insert into core.questions (id, created_by, status) values
    (v_q1, v_teacher, 'draft'),
    (v_q2, v_teacher, 'draft'),
    (v_q3, v_teacher, 'draft');
  insert into core.question_versions (id, question_id, version_no, subject_id, content, difficulty, version_status) values
    (v_qv1, v_q1, 1, v_math, 'Q1 v1', 'medium', 'draft'),
    (v_qv2, v_q2, 1, v_math, 'Q2', 'medium', 'draft'),
    (v_qv3, v_q3, 1, v_math, 'Q3', 'medium', 'draft');
  insert into core.question_options (id, question_version_id, content, sort_order) values
    (v_o1_ok, v_qv1, 'A', 1), (v_o1_bad, v_qv1, 'B', 2),
    (v_o2_ok, v_qv2, 'A', 1), (v_o2_bad, v_qv2, 'B', 2),
    (v_o3_ok, v_qv3, 'A', 1), (v_o3_bad, v_qv3, 'B', 2);
  insert into private.question_answer_keys (question_version_id, correct_option_id) values
    (v_qv1, v_o1_ok), (v_qv2, v_o2_ok), (v_qv3, v_o3_ok);
  insert into core.question_topics (question_version_id, topic_id, weight, is_primary) values
    (v_qv1, v_topic, 1, true),
    (v_qv2, v_topic, 1, true),
    (v_qv3, v_topic, 1, true);
  update core.question_versions set version_status = 'published' where id in (v_qv1, v_qv2, v_qv3);

  insert into core.question_versions (id, question_id, version_no, subject_id, content, difficulty, version_status) values
    (v_qv1_v2, v_q1, 2, v_math, 'Q1 v2', 'medium', 'draft');
  insert into core.question_options (id, question_version_id, content, sort_order) values
    (v_o1v2_ok, v_qv1_v2, 'A', 1), (v_o1v2_bad, v_qv1_v2, 'B', 2);
  insert into private.question_answer_keys (question_version_id, correct_option_id) values
    (v_qv1_v2, v_o1v2_ok);
  insert into core.question_topics (question_version_id, topic_id, weight, is_primary) values
    (v_qv1_v2, v_topic, 1, true);
  update core.question_versions set version_status = 'published' where id = v_qv1_v2;
  update core.questions set status = 'published' where id in (v_q1, v_q2, v_q3);

  -- Exam 1: Q1 v1, Q2, Q3 (released immediately)
  insert into core.exams (id, title, exam_type, created_by, status)
  values (v_exam, 'T052.2 Exam', 'full_mock', v_teacher, 'draft');
  insert into core.exam_versions (id, exam_id, version_no, version_status, duration_minutes, scoring_method)
  values (v_ev, v_exam, 1, 'draft', 30, 'vact_standard');
  insert into core.exam_sections (exam_version_id, subject_id, title, sort_order)
  values (v_ev, v_math, 'Toán', 1) returning id into v_sec;
  insert into core.exam_questions (exam_section_id, question_version_id, points, sort_order) values
    (v_sec, v_qv1, 10, 1),
    (v_sec, v_qv2, 10, 2),
    (v_sec, v_qv3, 10, 3);
  update core.exam_versions set version_status = 'published', published_at = now() where id = v_ev;
  update core.exams set status = 'published' where id = v_exam;

  -- Exam 2: Two versions of Q1 in the same attempt (v1 at sort_order 1, v2 at sort_order 2)
  insert into core.exams (id, title, exam_type, created_by, status)
  values (v_exam_mv, 'T052.2 Multi-Version Exam', 'full_mock', v_teacher, 'draft');
  insert into core.exam_versions (id, exam_id, version_no, version_status, duration_minutes, scoring_method)
  values (v_ev_mv, v_exam_mv, 1, 'draft', 30, 'vact_standard');
  insert into core.exam_sections (exam_version_id, subject_id, title, sort_order)
  values (v_ev_mv, v_math, 'Toán', 1) returning id into v_sec;
  insert into core.exam_questions (exam_section_id, question_version_id, points, sort_order) values
    (v_sec, v_qv1, 10, 1),
    (v_sec, v_qv1_v2, 10, 2);
  update core.exam_versions set version_status = 'published', published_at = now() where id = v_ev_mv;
  update core.exams set status = 'published' where id = v_exam_mv;

  -- Exam 3: Unreleased score_release_at in the future
  insert into core.exams (id, title, exam_type, created_by, status)
  values (v_exam_rel, 'T052.2 Unreleased Exam', 'full_mock', v_teacher, 'draft');
  insert into core.exam_versions (id, exam_id, version_no, version_status, duration_minutes, scoring_method, score_release_at, feedback_release_at)
  values (v_ev_rel, v_exam_rel, 1, 'draft', 30, 'vact_standard', now() + interval '1 day', now() + interval '2 days');
  insert into core.exam_sections (exam_version_id, subject_id, title, sort_order)
  values (v_ev_rel, v_math, 'Toán', 1) returning id into v_sec;
  insert into core.exam_questions (exam_section_id, question_version_id, points, sort_order) values
    (v_sec, v_qv1, 10, 1);
  update core.exam_versions set version_status = 'published', published_at = now() where id = v_ev_rel;
  update core.exams set status = 'published' where id = v_exam_rel;
end $$;

grant attempt_grader to current_user with set true;

-- 2. Direct guard checks on private.record_attempt_mistakes.
do $$
declare
  v_null_uid boolean := false;
  v_null_arg boolean := false;
  v_bad_attempt boolean := false;
begin
  perform set_config('request.jwt.claims', '', true);
  execute 'set local role attempt_grader';
  begin
    perform private.record_attempt_mistakes('00000000-0000-4000-8000-000000522999'::uuid, now());
  exception when sqlstate '42501' then
    v_null_uid := true;
  end;

  perform set_config('request.jwt.claims', '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000522001"}', true);
  begin
    perform private.record_attempt_mistakes(null, now());
  exception when sqlstate '22023' then
    v_null_arg := true;
  end;

  begin
    perform private.record_attempt_mistakes('00000000-0000-4000-8000-000000522999'::uuid, now());
  exception when sqlstate '55000' then
    v_bad_attempt := true;
  end;
  execute 'reset role';

  perform set_config('test.t0522_guard_ok', (v_null_uid and v_null_arg and v_bad_attempt)::text, true);
end $$;
select is(current_setting('test.t0522_guard_ok'), 'true', 'Guard checks reject null caller (42501), null args (22023), and unknown attempt (55000)');

-- 3. Attempt 1: Q1 wrong, Q2 blank, Q3 correct -> only Q1 recorded; replay stays idempotent.
do $$
declare
  v_a1 uuid;
  v_aq1 uuid;
  v_aq2 uuid;
  v_aq3 uuid;
begin
  perform set_config('request.jwt.claims', '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000522001"}', true);
  execute 'set local role authenticated';
  select attempt_id into v_a1
  from api.start_attempt('00000000-0000-4000-8000-000000522601'::uuid, 'EXAM'::text, '00000000-0000-4000-8000-000000522701'::uuid);
  execute 'reset role';

  select id into v_aq1 from core.attempt_questions where attempt_id = v_a1 and question_version_id = '00000000-0000-4000-8000-000000522301';
  select id into v_aq2 from core.attempt_questions where attempt_id = v_a1 and question_version_id = '00000000-0000-4000-8000-000000522302';
  select id into v_aq3 from core.attempt_questions where attempt_id = v_a1 and question_version_id = '00000000-0000-4000-8000-000000522303';

  execute 'set local role authenticated';
  perform api.save_attempt_answers(
    v_a1,
    0,
    jsonb_build_array(
      jsonb_build_object('attempt_question_id', v_aq1, 'selected_option_id', '00000000-0000-4000-8000-000000522402', 'is_marked', false),
      jsonb_build_object('attempt_question_id', v_aq3, 'selected_option_id', '00000000-0000-4000-8000-000000522405', 'is_marked', false)
    ),
    't0522-m1',
    repeat('b', 64)
  );
  perform api.submit_attempt(v_a1, 't0522-s1', repeat('c', 64));
  -- Replay with same mutation_id AND distinct mutation_id.
  perform api.submit_attempt(v_a1, 't0522-s1', repeat('c', 64));
  perform api.submit_attempt(v_a1, 't0522-s1-replay', repeat('9', 64));
  execute 'reset role';

  perform set_config('test.t0522_a1', v_a1::text, true);
  perform set_config('test.t0522_a1_aq1', v_aq1::text, true);
  perform set_config('test.t0522_a1_aq2', v_aq2::text, true);
  perform set_config('test.t0522_a1_aq3', v_aq3::text, true);
end $$;

select is(
  (select count(*)::integer from core.student_mistakes where user_id = '00000000-0000-4000-8000-000000522001'),
  1,
  'Only wrong answer creates a student_mistakes row (blank and correct excluded)'
);

select ok(
  exists (
    select 1
    from core.student_mistakes m
    join core.attempts a on a.id = current_setting('test.t0522_a1')::uuid
    where m.user_id = '00000000-0000-4000-8000-000000522001'
      and m.question_id = '00000000-0000-4000-8000-000000522201'
      and m.wrong_count = 1
      and m.latest_wrong_attempt_question_id = current_setting('test.t0522_a1_aq1')::uuid
      and m.last_wrong_at = a.finalized_at
      and m.resolved_at is null
  ),
  'Wrong row records wrong_count = 1 (replay idempotent), latest_wrong_attempt_question_id, last_wrong_at = finalized_at, resolved_at null'
);

-- 4. Second wrong preserves mistake_reason, updates last_wrong_at, clears resolved_at.
update core.student_mistakes
set
  resolved_at = now() - interval '1 hour',
  last_wrong_at = now() - interval '2 hours',
  mistake_reason = 'Nhầm dấu'
where user_id = '00000000-0000-4000-8000-000000522001'
  and question_id = '00000000-0000-4000-8000-000000522201';

do $$
declare
  v_a2 uuid;
  v_aq1 uuid;
begin
  perform set_config('request.jwt.claims', '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000522001"}', true);
  execute 'set local role authenticated';
  select attempt_id into v_a2
  from api.start_attempt('00000000-0000-4000-8000-000000522601'::uuid, 'EXAM'::text, '00000000-0000-4000-8000-000000522701'::uuid);
  execute 'reset role';

  select id into v_aq1 from core.attempt_questions where attempt_id = v_a2 and question_version_id = '00000000-0000-4000-8000-000000522301';
  execute 'set local role authenticated';
  perform api.save_attempt_answers(
    v_a2,
    0,
    jsonb_build_array(
      jsonb_build_object('attempt_question_id', v_aq1, 'selected_option_id', '00000000-0000-4000-8000-000000522402', 'is_marked', false)
    ),
    't0522-m2',
    repeat('e', 64)
  );
  perform api.submit_attempt(v_a2, 't0522-s2', repeat('f', 64));
  execute 'reset role';
  perform set_config('test.t0522_a2', v_a2::text, true);
  perform set_config('test.t0522_a2_aq1', v_aq1::text, true);
end $$;

select ok(
  exists (
    select 1
    from core.student_mistakes m
    join core.attempts a on a.id = current_setting('test.t0522_a2')::uuid
    where m.user_id = '00000000-0000-4000-8000-000000522001'
      and m.question_id = '00000000-0000-4000-8000-000000522201'
      and m.wrong_count = 2
      and m.latest_wrong_attempt_question_id = current_setting('test.t0522_a2_aq1')::uuid
      and m.last_wrong_at = a.finalized_at
      and m.resolved_at is null
      and m.mistake_reason = 'Nhầm dấu'
  ),
  'Second wrong increments wrong_count to 2, updates latest_wrong_attempt_question_id and last_wrong_at, clears resolved_at, preserves mistake_reason'
);

-- 5. Multi-version same question_id in one attempt -> wrong_inc = 2 and picks highest sort_order (v2).
do $$
declare
  v_a_mv uuid;
  v_aq_v1 uuid;
  v_aq_v2 uuid;
begin
  perform set_config('request.jwt.claims', '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000522001"}', true);
  execute 'set local role authenticated';
  select attempt_id into v_a_mv
  from api.start_attempt('00000000-0000-4000-8000-000000522602'::uuid, 'EXAM'::text, '00000000-0000-4000-8000-000000522702'::uuid);
  execute 'reset role';

  select id into v_aq_v1 from core.attempt_questions where attempt_id = v_a_mv and question_version_id = '00000000-0000-4000-8000-000000522301';
  select id into v_aq_v2 from core.attempt_questions where attempt_id = v_a_mv and question_version_id = '00000000-0000-4000-8000-000000522304';
  execute 'set local role authenticated';
  perform api.save_attempt_answers(
    v_a_mv,
    0,
    jsonb_build_array(
      jsonb_build_object('attempt_question_id', v_aq_v1, 'selected_option_id', '00000000-0000-4000-8000-000000522402', 'is_marked', false),
      jsonb_build_object('attempt_question_id', v_aq_v2, 'selected_option_id', '00000000-0000-4000-8000-000000522408', 'is_marked', false)
    ),
    't0522-mv-save',
    repeat('4', 64)
  );
  perform api.submit_attempt(v_a_mv, 't0522-mv-sub', repeat('5', 64));
  execute 'reset role';
  perform set_config('test.t0522_amv_v2', v_aq_v2::text, true);
end $$;

select ok(
  exists (
    select 1
    from core.student_mistakes m
    where m.user_id = '00000000-0000-4000-8000-000000522001'
      and m.question_id = '00000000-0000-4000-8000-000000522201'
      and m.wrong_count = 4
      and m.latest_wrong_attempt_question_id = current_setting('test.t0522_amv_v2')::uuid
  ),
  'Two wrong versions of same question_id increment wrong_count by 2 and select highest sort_order row'
);

-- 6. Out-of-order older finalized_at preserves newer latest_wrong_attempt_question_id, last_wrong_at, and resolved_at.
update core.student_mistakes
set resolved_at = last_wrong_at + interval '10 minutes'
where user_id = '00000000-0000-4000-8000-000000522001'
  and question_id = '00000000-0000-4000-8000-000000522201';

do $$
begin
  perform set_config('request.jwt.claims', '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000522001"}', true);
  execute 'set local role attempt_grader';
  perform private.record_attempt_mistakes(current_setting('test.t0522_a1')::uuid, now() - interval '1 day');
  execute 'reset role';
end $$;

select ok(
  exists (
    select 1
    from core.student_mistakes m
    where m.user_id = '00000000-0000-4000-8000-000000522001'
      and m.question_id = '00000000-0000-4000-8000-000000522201'
      and m.wrong_count = 5
      and m.latest_wrong_attempt_question_id = current_setting('test.t0522_amv_v2')::uuid
      and m.resolved_at is not null
  ),
  'Out-of-order older wrong timestamp keeps newer latest_wrong_attempt_question_id and resolved_at'
);

-- 7. EXPIRED finalization path records mistakes; unreleased score_release_at stays masked.
do $$
declare
  v_a_exp uuid;
  v_aq_exp uuid;
  v_a_rel uuid;
  v_aq_rel uuid;
  v_rel_raw numeric;
  v_rel_wrong integer;
begin
  perform set_config('request.jwt.claims', '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000522003"}', true);
  execute 'set local role authenticated';
  select attempt_id into v_a_exp
  from api.start_attempt('00000000-0000-4000-8000-000000522601'::uuid, 'EXAM'::text, '00000000-0000-4000-8000-000000522701'::uuid);
  execute 'reset role';
  select id into v_aq_exp from core.attempt_questions where attempt_id = v_a_exp and question_version_id = '00000000-0000-4000-8000-000000522301';

  execute 'set local role authenticated';
  perform api.save_attempt_answers(
    v_a_exp,
    0,
    jsonb_build_array(
      jsonb_build_object('attempt_question_id', v_aq_exp, 'selected_option_id', '00000000-0000-4000-8000-000000522402', 'is_marked', false)
    ),
    't0522-exp-save',
    repeat('6', 64)
  );
  execute 'reset role';

  update core.attempts
  set started_at = now() - interval '2 hours', expires_at = now() - interval '1 minute'
  where id = v_a_exp;

  execute 'set local role attempt_grader';
  perform private.finalize_expired_attempt(v_a_exp);
  execute 'reset role';

  -- Unreleased exam attempt: submit returns null raw_score/wrong_count while mistake row exists internally.
  execute 'set local role authenticated';
  select attempt_id into v_a_rel
  from api.start_attempt('00000000-0000-4000-8000-000000522603'::uuid, 'EXAM'::text, '00000000-0000-4000-8000-000000522703'::uuid);
  execute 'reset role';
  select id into v_aq_rel from core.attempt_questions where attempt_id = v_a_rel and question_version_id = '00000000-0000-4000-8000-000000522301';

  execute 'set local role authenticated';
  perform api.save_attempt_answers(
    v_a_rel,
    0,
    jsonb_build_array(
      jsonb_build_object('attempt_question_id', v_aq_rel, 'selected_option_id', '00000000-0000-4000-8000-000000522402', 'is_marked', false)
    ),
    't0522-rel-save',
    repeat('7', 64)
  );
  select s.raw_score, s.wrong_count
  into v_rel_raw, v_rel_wrong
  from api.submit_attempt(v_a_rel, 't0522-rel-sub', repeat('8', 64)) as s;
  execute 'reset role';

  perform set_config('test.t0522_a_exp', v_a_exp::text, true);
  perform set_config('test.t0522_rel_masked', (v_rel_raw is null and v_rel_wrong is null)::text, true);
end $$;

select ok(
  (select status = 'EXPIRED' from core.attempts where id = current_setting('test.t0522_a_exp')::uuid)
  and exists (
    select 1 from core.student_mistakes
    where user_id = '00000000-0000-4000-8000-000000522003'
      and question_id = '00000000-0000-4000-8000-000000522201'
      and wrong_count = 2
  ),
  'EXPIRED finalization and unreleased exam both record internal student_mistakes rows'
);
select is(current_setting('test.t0522_rel_masked'), 'true', 'Unreleased score_release_at keeps api.submit_attempt score and wrong_count masked');

-- 8. Atomic rollback: grant temp schema usage so attempt_grader executes the trigger directly and assert exact error.
create function pg_temp.boom_on_mistake() returns trigger language plpgsql as $$
begin
  raise exception 'forced mistake write failure' using errcode = 'XX000';
end;
$$;
do $$
declare
  v_temp_schema text;
begin
  select nspname into v_temp_schema from pg_namespace where oid = pg_my_temp_schema();
  execute format('grant usage on schema %I to attempt_grader', v_temp_schema);
  execute 'grant execute on function pg_temp.boom_on_mistake() to attempt_grader';
end $$;
create trigger trg_boom_on_mistake
  before insert on core.student_mistakes
  for each row execute function pg_temp.boom_on_mistake();

do $$
declare
  v_a3 uuid;
  v_aq1 uuid;
  v_caught_exact boolean := false;
begin
  perform set_config('request.jwt.claims', '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000522002"}', true);
  execute 'set local role authenticated';
  select attempt_id into v_a3
  from api.start_attempt('00000000-0000-4000-8000-000000522601'::uuid, 'EXAM'::text, '00000000-0000-4000-8000-000000522701'::uuid);
  execute 'reset role';
  select id into v_aq1 from core.attempt_questions where attempt_id = v_a3 and question_version_id = '00000000-0000-4000-8000-000000522301';

  execute 'set local role authenticated';
  perform api.save_attempt_answers(
    v_a3,
    0,
    jsonb_build_array(
      jsonb_build_object('attempt_question_id', v_aq1, 'selected_option_id', '00000000-0000-4000-8000-000000522402', 'is_marked', false)
    ),
    't0522-m3',
    repeat('2', 64)
  );

  begin
    perform api.submit_attempt(v_a3, 't0522-s3', repeat('3', 64));
  exception when sqlstate 'XX000' then
    v_caught_exact := (sqlerrm = 'forced mistake write failure');
  end;
  execute 'reset role';

  perform set_config('test.t0522_a3', v_a3::text, true);
  perform set_config('test.t0522_a3_aq1', v_aq1::text, true);
  perform set_config('test.t0522_caught', v_caught_exact::text, true);
end $$;

select is(current_setting('test.t0522_caught'), 'true', 'Forced mistake write failure raises exact XX000 trigger error');
select ok(
  (select status = 'IN_PROGRESS' and raw_score is null from core.attempts where id = current_setting('test.t0522_a3')::uuid)
  and (select is_correct is null from core.attempt_answers where attempt_question_id = current_setting('test.t0522_a3_aq1')::uuid)
  and (select count(*) = 0 from core.attempt_mutations where attempt_id = current_setting('test.t0522_a3')::uuid and operation = 'SUBMIT')
  and (select count(*) = 0 from core.student_subject_stats where user_id = '00000000-0000-4000-8000-000000522002')
  and (select count(*) = 0 from core.attempt_topic_results where attempt_id = current_setting('test.t0522_a3')::uuid)
  and (select count(*) = 0 from core.student_topic_stats where user_id = '00000000-0000-4000-8000-000000522002')
  and (select count(*) = 0 from core.daily_learning_stats where user_id = '00000000-0000-4000-8000-000000522002')
  and (select count(*) = 0 from core.student_mistakes where user_id = '00000000-0000-4000-8000-000000522002'),
  'Forced mistake error rolls back attempt, grading flag, SUBMIT mutation, all analytics tables, and mistakes'
);

-- 9. Cross-user and policy hardening RLS checks under attempt_grader.
drop trigger trg_boom_on_mistake on core.student_mistakes;

-- Create a finalized attempt owned by Student 2 with raw_score = null (synthetic edge case for RLS check).
do $$
declare
  v_a_null uuid := '00000000-0000-4000-8000-000000522899';
  v_aq_null uuid := '00000000-0000-4000-8000-000000522898';
begin
  insert into core.attempts (id, user_id, exam_version_id, mode, status, started_at, expires_at, finalized_at, raw_score, max_score)
  values (v_a_null, '00000000-0000-4000-8000-000000522002', '00000000-0000-4000-8000-000000522701', 'EXAM', 'GRADED', now() - interval '5 minutes', now() + interval '25 minutes', now(), null, 30);
  insert into core.attempt_questions (id, attempt_id, question_version_id, points, sort_order)
  values (v_aq_null, v_a_null, '00000000-0000-4000-8000-000000522301', 10, 1);
  insert into core.attempt_answers (attempt_question_id, selected_option_id, is_correct)
  values (v_aq_null, '00000000-0000-4000-8000-000000522402', false);
  perform set_config('test.t0522_aq_null_score', v_aq_null::text, true);
end $$;

do $$
declare
  v_other_aq boolean := false;
  v_other_user boolean := false;
  v_in_progress boolean := false;
  v_mismatch_q boolean := false;
  v_correct_ans boolean := false;
  v_blank_ans boolean := false;
  v_null_score boolean := false;
  v_s2_visible integer := -1;
  v_delete_denied boolean := false;
  v_update_bad_aq boolean := false;
  v_update_correct boolean := false;
begin
  -- First check Student 1 UPDATE violations against own existing row.
  perform set_config('request.jwt.claims', '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000522001"}', true);
  execute 'set local role attempt_grader';
  begin
    update core.student_mistakes
    set latest_wrong_attempt_question_id = current_setting('test.t0522_a1_aq3')::uuid
    where user_id = '00000000-0000-4000-8000-000000522001'
      and question_id = '00000000-0000-4000-8000-000000522201';
  exception when sqlstate '42501' then
    v_update_correct := (sqlerrm like '%row-level security policy%');
  end;
  begin
    update core.student_mistakes
    set latest_wrong_attempt_question_id = current_setting('test.t0522_a3_aq1')::uuid
    where user_id = '00000000-0000-4000-8000-000000522001'
      and question_id = '00000000-0000-4000-8000-000000522201';
  exception when sqlstate '42501' then
    v_update_bad_aq := (sqlerrm like '%row-level security policy%');
  end;

  -- Check Student 1 INSERT violations: mismatched question_id, correct answer, blank answer.
  begin
    insert into core.student_mistakes (user_id, question_id, latest_wrong_attempt_question_id, wrong_count, last_wrong_at)
    values ('00000000-0000-4000-8000-000000522001', '00000000-0000-4000-8000-000000522202', current_setting('test.t0522_a1_aq1')::uuid, 1, now());
  exception when sqlstate '42501' then
    v_mismatch_q := (sqlerrm like '%row-level security policy%');
  end;
  begin
    insert into core.student_mistakes (user_id, question_id, latest_wrong_attempt_question_id, wrong_count, last_wrong_at)
    values ('00000000-0000-4000-8000-000000522001', '00000000-0000-4000-8000-000000522203', current_setting('test.t0522_a1_aq3')::uuid, 1, now());
  exception when sqlstate '42501' then
    v_correct_ans := (sqlerrm like '%row-level security policy%');
  end;
  begin
    insert into core.student_mistakes (user_id, question_id, latest_wrong_attempt_question_id, wrong_count, last_wrong_at)
    values ('00000000-0000-4000-8000-000000522001', '00000000-0000-4000-8000-000000522202', current_setting('test.t0522_a1_aq2')::uuid, 1, now());
  exception when sqlstate '42501' then
    v_blank_ans := (sqlerrm like '%row-level security policy%');
  end;
  execute 'reset role';

  -- Student 2 checks: SELECT isolation, cross-user aq, cross-user user_id, IN_PROGRESS, null raw_score, DELETE denied.
  perform set_config('request.jwt.claims', '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000522002"}', true);
  execute 'set local role attempt_grader';
  select count(*)::integer into v_s2_visible from core.student_mistakes;

  begin
    insert into core.student_mistakes (user_id, question_id, latest_wrong_attempt_question_id, wrong_count, last_wrong_at)
    values ('00000000-0000-4000-8000-000000522002', '00000000-0000-4000-8000-000000522201', current_setting('test.t0522_a1_aq1')::uuid, 1, now());
  exception when sqlstate '42501' then
    v_other_aq := (sqlerrm like '%row-level security policy%');
  end;
  begin
    insert into core.student_mistakes (user_id, question_id, latest_wrong_attempt_question_id, wrong_count, last_wrong_at)
    values ('00000000-0000-4000-8000-000000522001', '00000000-0000-4000-8000-000000522201', current_setting('test.t0522_a1_aq1')::uuid, 1, now());
  exception when sqlstate '42501' then
    v_other_user := (sqlerrm like '%row-level security policy%');
  end;
  begin
    insert into core.student_mistakes (user_id, question_id, latest_wrong_attempt_question_id, wrong_count, last_wrong_at)
    values ('00000000-0000-4000-8000-000000522002', '00000000-0000-4000-8000-000000522201', current_setting('test.t0522_a3_aq1')::uuid, 1, now());
  exception when sqlstate '42501' then
    v_in_progress := (sqlerrm like '%row-level security policy%');
  end;
  begin
    insert into core.student_mistakes (user_id, question_id, latest_wrong_attempt_question_id, wrong_count, last_wrong_at)
    values ('00000000-0000-4000-8000-000000522002', '00000000-0000-4000-8000-000000522201', current_setting('test.t0522_aq_null_score')::uuid, 1, now());
  exception when sqlstate '42501' then
    v_null_score := (sqlerrm like '%row-level security policy%');
  end;
  begin
    delete from core.student_mistakes;
  exception when sqlstate '42501' then
    v_delete_denied := true;
  end;
  execute 'reset role';

  perform set_config('test.t0522_s2_visible', v_s2_visible::text, true);
  perform set_config('test.t0522_other_aq', v_other_aq::text, true);
  perform set_config('test.t0522_other_user', v_other_user::text, true);
  perform set_config('test.t0522_in_progress', v_in_progress::text, true);
  perform set_config('test.t0522_mismatch_q', v_mismatch_q::text, true);
  perform set_config('test.t0522_correct_ans', v_correct_ans::text, true);
  perform set_config('test.t0522_blank_ans', v_blank_ans::text, true);
  perform set_config('test.t0522_null_score', v_null_score::text, true);
  perform set_config('test.t0522_update_bad_aq', v_update_bad_aq::text, true);
  perform set_config('test.t0522_update_correct', v_update_correct::text, true);
  perform set_config('test.t0522_delete_denied', v_delete_denied::text, true);
end $$;
reset request.jwt.claims;

select is(current_setting('test.t0522_s2_visible'), '0', 'SELECT RLS isolates Student 2 from Student 1 mistakes');
select is(current_setting('test.t0522_other_aq'), 'true', 'INSERT RLS blocks attaching another user attempt_question_id');
select is(current_setting('test.t0522_other_user'), 'true', 'INSERT RLS blocks writing student_mistakes for another user_id');
select is(current_setting('test.t0522_in_progress'), 'true', 'INSERT RLS blocks linking IN_PROGRESS attempt_question_id');
select is(current_setting('test.t0522_mismatch_q'), 'true', 'INSERT RLS blocks mismatched question_id');
select is(current_setting('test.t0522_correct_ans'), 'true', 'INSERT RLS blocks linking correct answer');
select is(current_setting('test.t0522_blank_ans'), 'true', 'INSERT RLS blocks linking blank answer');
select is(current_setting('test.t0522_null_score'), 'true', 'INSERT RLS blocks linking attempt with null raw_score');
select is(current_setting('test.t0522_update_bad_aq'), 'true', 'UPDATE RLS blocks attaching another user attempt_question_id');
select is(current_setting('test.t0522_update_correct'), 'true', 'UPDATE RLS blocks attaching correct answer');
select is(current_setting('test.t0522_delete_denied'), 'true', 'DELETE is denied to attempt_grader');

select * from finish();
rollback;
