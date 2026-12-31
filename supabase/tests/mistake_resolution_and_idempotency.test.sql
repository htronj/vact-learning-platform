-- T052.3 & T052.4: Verify resolving mistakes sets `resolved_at` without
-- deleting history, spaced-repetition intervals advance (`1 -> 3 -> 7 -> 14 -> 30`),
-- re-wrong clears `resolved_at` and resets schedule, wrong wins over correct
-- within the same attempt, repeat submits (same and distinct `mutation_id`)
-- never double-count `wrong_count` or double-advance `review_schedules`,
-- out-of-order attempts (including after >= 2 correct retries) do not clobber
-- newer state, `EXPIRED` finalization and atomic rollback on `review_schedules`
-- failure work, `idx_review_schedule` is usable as an access path, and
-- `review_schedules` RLS is strictly least-privilege.
begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(27);

-- 1. Least-privilege grants on core.review_schedules (including id excluded).
select ok(
  not has_table_privilege('anon', 'core.review_schedules', 'SELECT,INSERT,UPDATE,DELETE')
    and not has_table_privilege('authenticated', 'core.review_schedules', 'SELECT,INSERT,UPDATE,DELETE')
    and not has_table_privilege('service_role', 'core.review_schedules', 'SELECT,INSERT,UPDATE,DELETE')
    and not has_column_privilege('attempt_grader', 'core.review_schedules', 'id', 'SELECT')
    and not has_column_privilege('attempt_grader', 'core.review_schedules', 'id', 'INSERT')
    and not has_column_privilege('attempt_grader', 'core.review_schedules', 'id', 'UPDATE')
    and not has_column_privilege('attempt_grader', 'core.review_schedules', 'user_id', 'UPDATE')
    and not has_column_privilege('attempt_grader', 'core.review_schedules', 'question_id', 'UPDATE')
    and not has_table_privilege('attempt_grader', 'core.review_schedules', 'DELETE'),
  'core.review_schedules grants are strictly least-privilege'
);

do $$
declare
  v_math uuid;
  v_teacher uuid := '00000000-0000-4000-8000-000000000003';
  v_s1 uuid := '00000000-0000-4000-8000-000000523001';
  v_s2 uuid := '00000000-0000-4000-8000-000000523002';
  v_s3 uuid := '00000000-0000-4000-8000-000000523003';
  v_student_role uuid;
  v_topic uuid := '00000000-0000-4000-8000-000000523101';
  v_q1 uuid := '00000000-0000-4000-8000-000000523201';
  v_q2 uuid := '00000000-0000-4000-8000-000000523202';
  v_q3 uuid := '00000000-0000-4000-8000-000000523203';
  v_qv1 uuid := '00000000-0000-4000-8000-000000523301';
  v_qv1_v2 uuid := '00000000-0000-4000-8000-000000523304';
  v_qv2 uuid := '00000000-0000-4000-8000-000000523302';
  v_qv3 uuid := '00000000-0000-4000-8000-000000523303';
  v_o1_ok uuid := '00000000-0000-4000-8000-000000523401';
  v_o1_bad uuid := '00000000-0000-4000-8000-000000523402';
  v_o1v2_ok uuid := '00000000-0000-4000-8000-000000523407';
  v_o1v2_bad uuid := '00000000-0000-4000-8000-000000523408';
  v_o2_ok uuid := '00000000-0000-4000-8000-000000523403';
  v_o2_bad uuid := '00000000-0000-4000-8000-000000523404';
  v_o3_ok uuid := '00000000-0000-4000-8000-000000523405';
  v_o3_bad uuid := '00000000-0000-4000-8000-000000523406';
  v_exam uuid := '00000000-0000-4000-8000-000000523601';
  v_ev uuid := '00000000-0000-4000-8000-000000523701';
  v_exam_mix uuid := '00000000-0000-4000-8000-000000523602';
  v_ev_mix uuid := '00000000-0000-4000-8000-000000523702';
  v_sec uuid;
begin
  select id into v_math from core.subjects where code = 'math';
  select id into v_student_role from core.roles where name = 'Student';

  insert into auth.users (id, aud, role, email) values
    (v_s1, 'authenticated', 'authenticated', 't0523-s1@example.test'),
    (v_s2, 'authenticated', 'authenticated', 't0523-s2@example.test'),
    (v_s3, 'authenticated', 'authenticated', 't0523-s3@example.test');
  insert into core.profiles (user_id, full_name) values
    (v_s1, 'T052.3 Student 1'),
    (v_s2, 'T052.3 Student 2'),
    (v_s3, 'T052.3 Student 3')
  on conflict (user_id) do update set full_name = excluded.full_name;
  insert into core.user_roles (user_id, role_id) values
    (v_s1, v_student_role),
    (v_s2, v_student_role),
    (v_s3, v_student_role)
  on conflict (user_id, role_id) do nothing;

  insert into core.topics (id, subject_id, name, sort_order, status)
  values (v_topic, v_math, 'T052.3 Topic', 723, 'published');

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

  -- Exam 1: Q1 v1, Q2, Q3
  insert into core.exams (id, title, exam_type, created_by, status)
  values (v_exam, 'T052.3 Exam', 'full_mock', v_teacher, 'draft');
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

  -- Exam 2: Two versions of Q1 in the same attempt
  insert into core.exams (id, title, exam_type, created_by, status)
  values (v_exam_mix, 'T052.3 Mixed Exam', 'full_mock', v_teacher, 'draft');
  insert into core.exam_versions (id, exam_id, version_no, version_status, duration_minutes, scoring_method)
  values (v_ev_mix, v_exam_mix, 1, 'draft', 30, 'vact_standard');
  insert into core.exam_sections (exam_version_id, subject_id, title, sort_order)
  values (v_ev_mix, v_math, 'Toán', 1) returning id into v_sec;
  insert into core.exam_questions (exam_section_id, question_version_id, points, sort_order) values
    (v_sec, v_qv1, 10, 1),
    (v_sec, v_qv1_v2, 10, 2);
  update core.exam_versions set version_status = 'published', published_at = now() where id = v_ev_mix;
  update core.exams set status = 'published' where id = v_exam_mix;
end $$;

grant attempt_grader to current_user with set true;

-- 2. Standalone pure-correct attempt by Student 2 with zero prior mistakes creates 0 rows.
do $$
declare
  v_a_clean uuid;
  v_aq3 uuid;
begin
  perform set_config('request.jwt.claims', '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000523002"}', true);
  execute 'set local role authenticated';
  select attempt_id into v_a_clean
  from api.start_attempt('00000000-0000-4000-8000-000000523601'::uuid, 'EXAM'::text, '00000000-0000-4000-8000-000000523701'::uuid);
  execute 'reset role';

  select id into v_aq3 from core.attempt_questions where attempt_id = v_a_clean and question_version_id = '00000000-0000-4000-8000-000000523303';
  execute 'set local role authenticated';
  perform api.save_attempt_answers(
    v_a_clean, 0,
    jsonb_build_array(jsonb_build_object('attempt_question_id', v_aq3, 'selected_option_id', '00000000-0000-4000-8000-000000523405', 'is_marked', false)),
    't0523-clean-save', repeat('0', 64)
  );
  perform api.submit_attempt(v_a_clean, 't0523-clean-sub', repeat('9', 64));
  execute 'reset role';
end $$;
select ok(
  (select count(*) = 0 from core.student_mistakes where user_id = '00000000-0000-4000-8000-000000523002')
  and (select count(*) = 0 from core.review_schedules where user_id = '00000000-0000-4000-8000-000000523002'),
  'Standalone pure-correct attempt for never-missed question creates zero mistakes and zero review schedules'
);

-- 3. Attempt 1: Q1 wrong, Q2 blank, Q3 correct. Repeat submit (same & distinct mutation_id).
do $$
declare
  v_a1 uuid;
  v_aq1 uuid;
  v_aq3 uuid;
begin
  perform set_config('request.jwt.claims', '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000523001"}', true);
  execute 'set local role authenticated';
  select attempt_id into v_a1
  from api.start_attempt('00000000-0000-4000-8000-000000523601'::uuid, 'EXAM'::text, '00000000-0000-4000-8000-000000523701'::uuid);
  execute 'reset role';

  select id into v_aq1 from core.attempt_questions where attempt_id = v_a1 and question_version_id = '00000000-0000-4000-8000-000000523301';
  select id into v_aq3 from core.attempt_questions where attempt_id = v_a1 and question_version_id = '00000000-0000-4000-8000-000000523303';

  execute 'set local role authenticated';
  perform api.save_attempt_answers(
    v_a1,
    0,
    jsonb_build_array(
      jsonb_build_object('attempt_question_id', v_aq1, 'selected_option_id', '00000000-0000-4000-8000-000000523402', 'is_marked', false),
      jsonb_build_object('attempt_question_id', v_aq3, 'selected_option_id', '00000000-0000-4000-8000-000000523405', 'is_marked', false)
    ),
    't0523-m1',
    repeat('a', 64)
  );
  perform api.submit_attempt(v_a1, 't0523-s1a', repeat('b', 64));
  perform api.submit_attempt(v_a1, 't0523-s1a', repeat('b', 64));
  perform api.submit_attempt(v_a1, 't0523-s1b', repeat('c', 64));
  execute 'reset role';

  perform set_config('test.t0523_a1', v_a1::text, true);
  perform set_config('test.t0523_a1_aq1', v_aq1::text, true);
end $$;

select ok(
  (select count(*) = 1 from core.student_mistakes where user_id = '00000000-0000-4000-8000-000000523001')
  and (select count(*) = 1 from core.review_schedules where user_id = '00000000-0000-4000-8000-000000523001')
  and exists (
    select 1
    from core.student_mistakes m
    join core.review_schedules r on r.user_id = m.user_id and r.question_id = m.question_id
    join core.attempts a on a.id = current_setting('test.t0523_a1')::uuid
    where m.user_id = '00000000-0000-4000-8000-000000523001'
      and m.question_id = '00000000-0000-4000-8000-000000523201'
      and m.wrong_count = 1
      and m.latest_wrong_attempt_question_id = current_setting('test.t0523_a1_aq1')::uuid
      and m.resolved_at is null
      and r.interval_days = 1
      and r.repetition_count = 0
      and r.next_review_at = a.finalized_at + interval '1 day'
  ),
  'Wrong answer creates mistake (wrong_count=1) and review schedule (1d, rep=0); repeat submits are idempotent'
);

-- Shift Attempt 1 mistake and schedule back to day -10 so subsequent steps are deterministic.
update core.student_mistakes
set
  last_wrong_at = '2026-01-10T00:00:00Z'::timestamptz,
  mistake_reason = 'Quên điều kiện xác định'
where user_id = '00000000-0000-4000-8000-000000523001'
  and question_id = '00000000-0000-4000-8000-000000523201';
update core.review_schedules
set next_review_at = '2026-01-11T00:00:00Z'::timestamptz
where user_id = '00000000-0000-4000-8000-000000523001'
  and question_id = '00000000-0000-4000-8000-000000523201';

-- 4. Attempt 2: Q1 correct (resolve!) -> sets resolved_at, preserves history, advances schedule to 3d/rep=1.
do $$
declare
  v_a2 uuid;
  v_aq1 uuid;
begin
  perform set_config('request.jwt.claims', '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000523001"}', true);
  execute 'set local role authenticated';
  select attempt_id into v_a2
  from api.start_attempt('00000000-0000-4000-8000-000000523601'::uuid, 'EXAM'::text, '00000000-0000-4000-8000-000000523701'::uuid);
  execute 'reset role';

  select id into v_aq1 from core.attempt_questions where attempt_id = v_a2 and question_version_id = '00000000-0000-4000-8000-000000523301';
  execute 'set local role authenticated';
  perform api.save_attempt_answers(
    v_a2, 0,
    jsonb_build_array(jsonb_build_object('attempt_question_id', v_aq1, 'selected_option_id', '00000000-0000-4000-8000-000000523401', 'is_marked', false)),
    't0523-m2', repeat('d', 64)
  );
  perform api.submit_attempt(v_a2, 't0523-s2a', repeat('e', 64));
  perform api.submit_attempt(v_a2, 't0523-s2a', repeat('e', 64));
  perform api.submit_attempt(v_a2, 't0523-s2b', repeat('f', 64));
  execute 'reset role';

  perform set_config('test.t0523_a2', v_a2::text, true);
end $$;

select ok(
  exists (
    select 1
    from core.student_mistakes m
    join core.review_schedules r on r.user_id = m.user_id and r.question_id = m.question_id
    join core.attempts a on a.id = current_setting('test.t0523_a2')::uuid
    where m.user_id = '00000000-0000-4000-8000-000000523001'
      and m.question_id = '00000000-0000-4000-8000-000000523201'
      and m.wrong_count = 1
      and m.latest_wrong_attempt_question_id = current_setting('test.t0523_a1_aq1')::uuid
      and m.mistake_reason = 'Quên điều kiện xác định'
      and m.resolved_at = a.finalized_at
      and r.interval_days = 3
      and r.repetition_count = 1
      and r.next_review_at = a.finalized_at + interval '3 days'
  ),
  'Correct retry sets resolved_at, preserves wrong history and mistake_reason, advances schedule to 3d/rep=1 without double-advancing on replay'
);

select ok(
  exists (
    select 1
    from core.attempt_questions aq
    join core.attempt_answers aa on aa.attempt_question_id = aq.id
    where aq.id = current_setting('test.t0523_a1_aq1')::uuid
      and aq.attempt_id = current_setting('test.t0523_a1')::uuid
      and aa.is_correct is false
  ),
  'Historical wrong attempt_question and answer remain queryable after resolution'
);

-- 5. Deterministic out-of-order test after >= 2 correct retries (Medium #1):
--    W0(d10) -> C0(d12) -> C1(d15) => resolved_at = d12, schedule = (d22, 7, 2).
--    Delayed C2(d13) and delayed W(d13) MUST NOT clobber resolved_at or schedule!
update core.student_mistakes
set resolved_at = '2026-01-12T00:00:00Z'::timestamptz
where user_id = '00000000-0000-4000-8000-000000523001'
  and question_id = '00000000-0000-4000-8000-000000523201';
update core.review_schedules
set next_review_at = '2026-01-15T00:00:00Z'::timestamptz, interval_days = 3, repetition_count = 1
where user_id = '00000000-0000-4000-8000-000000523001'
  and question_id = '00000000-0000-4000-8000-000000523201';

do $$
begin
  perform set_config('request.jwt.claims', '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000523001"}', true);
  execute 'set local role attempt_grader';
  -- C1 at d15 -> (d22, 7, 2)
  perform private.record_attempt_mistakes(current_setting('test.t0523_a2')::uuid, '2026-01-15T00:00:00Z'::timestamptz);
  -- Delayed C2 at d13 (between d12 and d15) -> must NOT advance or move next_review_at backwards.
  perform private.record_attempt_mistakes(current_setting('test.t0523_a2')::uuid, '2026-01-13T00:00:00Z'::timestamptz);
  -- Delayed W at d13 (between d12 and d15) -> must NOT clear resolved_at, overwrite last_wrong_at, or reset schedule.
  perform private.record_attempt_mistakes(current_setting('test.t0523_a1')::uuid, '2026-01-13T00:00:00Z'::timestamptz);
  execute 'reset role';
end $$;

select ok(
  exists (
    select 1
    from core.student_mistakes m
    join core.review_schedules r on r.user_id = m.user_id and r.question_id = m.question_id
    where m.user_id = '00000000-0000-4000-8000-000000523001'
      and m.question_id = '00000000-0000-4000-8000-000000523201'
      and m.wrong_count = 2
      and m.last_wrong_at = '2026-01-10T00:00:00Z'::timestamptz
      and m.resolved_at = '2026-01-12T00:00:00Z'::timestamptz
      and r.interval_days = 7
      and r.repetition_count = 2
      and r.next_review_at = '2026-01-22T00:00:00Z'::timestamptz
  ),
  'Delayed C2(d13) and W(d13) after W0(d10)->C0(d12)->C1(d15) preserve resolved_at=d12, last_wrong_at=d10, and schedule (d22, 7, 2)'
);

-- 6. Progression 7 -> 14 -> 30 -> 30 with exact next_review_at checks.
do $$
declare
  v_ok boolean;
begin
  perform set_config('request.jwt.claims', '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000523001"}', true);
  execute 'set local role attempt_grader';
  perform private.record_attempt_mistakes(current_setting('test.t0523_a2')::uuid, '2026-01-22T00:00:00Z'::timestamptz);
  select (interval_days = 14 and repetition_count = 3 and next_review_at = '2026-02-05T00:00:00Z'::timestamptz)
    into v_ok from core.review_schedules
    where user_id = '00000000-0000-4000-8000-000000523001' and question_id = '00000000-0000-4000-8000-000000523201';
  perform private.record_attempt_mistakes(current_setting('test.t0523_a2')::uuid, '2026-02-05T00:00:00Z'::timestamptz);
  select v_ok and (interval_days = 30 and repetition_count = 4 and next_review_at = '2026-03-07T00:00:00Z'::timestamptz)
    into v_ok from core.review_schedules
    where user_id = '00000000-0000-4000-8000-000000523001' and question_id = '00000000-0000-4000-8000-000000523201';
  perform private.record_attempt_mistakes(current_setting('test.t0523_a2')::uuid, '2026-03-07T00:00:00Z'::timestamptz);
  select v_ok and (interval_days = 30 and repetition_count = 5 and next_review_at = '2026-04-06T00:00:00Z'::timestamptz)
    into v_ok from core.review_schedules
    where user_id = '00000000-0000-4000-8000-000000523001' and question_id = '00000000-0000-4000-8000-000000523201';
  execute 'reset role';
  perform set_config('test.t0523_prog_ok', v_ok::text, true);
end $$;
select is(current_setting('test.t0523_prog_ok'), 'true', 'Spaced repetition progresses 7 -> 14 -> 30 -> 30 with exact next_review_at');
select is(
  (select resolved_at from core.student_mistakes where user_id = '00000000-0000-4000-8000-000000523001' and question_id = '00000000-0000-4000-8000-000000523201'),
  '2026-01-12T00:00:00Z'::timestamptz,
  'Subsequent correct retries keep original resolved_at timestamp'
);

-- 7. Backfill schedule for both resolved and unresolved mistake lacking a review_schedules row (checking next_review_at).
delete from core.review_schedules
where user_id = '00000000-0000-4000-8000-000000523001'
  and question_id = '00000000-0000-4000-8000-000000523201';
do $$
declare
  v_ok boolean;
begin
  perform set_config('request.jwt.claims', '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000523001"}', true);
  execute 'set local role attempt_grader';
  perform private.record_attempt_mistakes(current_setting('test.t0523_a2')::uuid, '2026-04-10T00:00:00Z'::timestamptz);
  select (interval_days = 3 and repetition_count = 1 and next_review_at = '2026-04-13T00:00:00Z'::timestamptz)
    into v_ok from core.review_schedules
    where user_id = '00000000-0000-4000-8000-000000523001' and question_id = '00000000-0000-4000-8000-000000523201';
  execute 'reset role';

  -- Also test unresolved row lacking schedule row.
  delete from core.review_schedules where user_id = '00000000-0000-4000-8000-000000523001' and question_id = '00000000-0000-4000-8000-000000523201';
  update core.student_mistakes set resolved_at = null where user_id = '00000000-0000-4000-8000-000000523001' and question_id = '00000000-0000-4000-8000-000000523201';
  execute 'set local role attempt_grader';
  perform private.record_attempt_mistakes(current_setting('test.t0523_a2')::uuid, '2026-04-11T00:00:00Z'::timestamptz);
  select v_ok and (interval_days = 3 and repetition_count = 1 and next_review_at = '2026-04-14T00:00:00Z'::timestamptz)
    into v_ok from core.review_schedules
    where user_id = '00000000-0000-4000-8000-000000523001' and question_id = '00000000-0000-4000-8000-000000523201';
  execute 'reset role';
  perform set_config('test.t0523_backfill_ok', v_ok::text, true);
end $$;
select is(current_setting('test.t0523_backfill_ok'), 'true', 'Correct retry backfills review_schedules (3d, rep=1, exact next_review_at) for both resolved and unresolved rows');

-- 8. Tie-boundary: p_finalized_at = last_wrong_at (unresolved -> resolves & advances; resolved > last_wrong_at -> untouched).
update core.student_mistakes
set last_wrong_at = '2026-05-01T00:00:00Z'::timestamptz, resolved_at = null
where user_id = '00000000-0000-4000-8000-000000523001' and question_id = '00000000-0000-4000-8000-000000523201';
update core.review_schedules
set next_review_at = '2026-05-02T00:00:00Z'::timestamptz, interval_days = 1, repetition_count = 0
where user_id = '00000000-0000-4000-8000-000000523001' and question_id = '00000000-0000-4000-8000-000000523201';
do $$
begin
  perform set_config('request.jwt.claims', '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000523001"}', true);
  execute 'set local role attempt_grader';
  -- Strictly older wrong (2026-04-30 < 2026-05-01) preserves last_wrong_at and schedule.
  perform private.record_attempt_mistakes(current_setting('test.t0523_a1')::uuid, '2026-04-30T00:00:00Z'::timestamptz);
  -- Equal timestamp correct on unresolved row resolves it and advances to (3d, rep=1).
  perform private.record_attempt_mistakes(current_setting('test.t0523_a2')::uuid, '2026-05-01T00:00:00Z'::timestamptz);
  -- Strictly older correct (2026-04-30 < 2026-05-01) leaves schedule untouched.
  perform private.record_attempt_mistakes(current_setting('test.t0523_a2')::uuid, '2026-04-30T00:00:00Z'::timestamptz);
  -- Equal timestamp tie when resolved_at > last_wrong_at: shift resolved_at forward and verify correct retry leaves schedule untouched.
  execute 'reset role';
  update core.student_mistakes
  set resolved_at = '2026-05-02T00:00:00Z'::timestamptz
  where user_id = '00000000-0000-4000-8000-000000523001' and question_id = '00000000-0000-4000-8000-000000523201';
  execute 'set local role attempt_grader';
  perform private.record_attempt_mistakes(current_setting('test.t0523_a2')::uuid, '2026-05-01T00:00:00Z'::timestamptz);
  execute 'reset role';
end $$;
select ok(
  exists (
    select 1 from core.student_mistakes m
    join core.review_schedules r on r.user_id = m.user_id and r.question_id = m.question_id
    where m.user_id = '00000000-0000-4000-8000-000000523001'
      and m.question_id = '00000000-0000-4000-8000-000000523201'
      and m.last_wrong_at = '2026-05-01T00:00:00Z'::timestamptz
      and m.resolved_at = '2026-05-02T00:00:00Z'::timestamptz
      and r.interval_days = 3
      and r.repetition_count = 1
      and r.next_review_at = '2026-05-04T00:00:00Z'::timestamptz
  ),
  'Strictly older wrong/correct and tie-boundary p_finalized_at = last_wrong_at (unresolved and resolved > last_wrong_at) behave cleanly'
);

-- 9. Same-attempt mixed versions of Q1 (v1 wrong, v2 correct): wrong wins over correct!
do $$
declare
  v_amix uuid;
  v_aq_v1 uuid;
  v_aq_v2 uuid;
begin
  perform set_config('request.jwt.claims', '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000523001"}', true);
  execute 'set local role authenticated';
  select attempt_id into v_amix
  from api.start_attempt('00000000-0000-4000-8000-000000523602'::uuid, 'EXAM'::text, '00000000-0000-4000-8000-000000523702'::uuid);
  execute 'reset role';

  select id into v_aq_v1 from core.attempt_questions where attempt_id = v_amix and question_version_id = '00000000-0000-4000-8000-000000523301';
  select id into v_aq_v2 from core.attempt_questions where attempt_id = v_amix and question_version_id = '00000000-0000-4000-8000-000000523304';

  execute 'set local role authenticated';
  perform api.save_attempt_answers(
    v_amix, 0,
    jsonb_build_array(
      jsonb_build_object('attempt_question_id', v_aq_v1, 'selected_option_id', '00000000-0000-4000-8000-000000523402', 'is_marked', false),
      jsonb_build_object('attempt_question_id', v_aq_v2, 'selected_option_id', '00000000-0000-4000-8000-000000523407', 'is_marked', false)
    ),
    't0523-mix-save', repeat('1', 64)
  );
  perform api.submit_attempt(v_amix, 't0523-mix-sub', repeat('2', 64));
  execute 'reset role';
  perform set_config('test.t0523_amix_v1', v_aq_v1::text, true);
end $$;

select ok(
  exists (
    select 1
    from core.student_mistakes m
    join core.review_schedules r on r.user_id = m.user_id and r.question_id = m.question_id
    where m.user_id = '00000000-0000-4000-8000-000000523001'
      and m.question_id = '00000000-0000-4000-8000-000000523201'
      and m.latest_wrong_attempt_question_id = current_setting('test.t0523_amix_v1')::uuid
      and m.resolved_at is null
      and r.interval_days = 1
      and r.repetition_count = 0
  ),
  'Same-attempt wrong + correct prioritizes wrong, clears resolved_at, and resets schedule to 1d/rep=0'
);

-- 10. Blank answer does NOT resolve an unresolved mistake or alter schedule.
do $$
declare
  v_ablank uuid;
begin
  perform set_config('request.jwt.claims', '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000523001"}', true);
  execute 'set local role authenticated';
  select attempt_id into v_ablank
  from api.start_attempt('00000000-0000-4000-8000-000000523601'::uuid, 'EXAM'::text, '00000000-0000-4000-8000-000000523701'::uuid);
  perform api.submit_attempt(v_ablank, 't0523-blank-sub', repeat('3', 64));
  execute 'reset role';
end $$;
select ok(
  exists (
    select 1
    from core.student_mistakes m
    join core.review_schedules r on r.user_id = m.user_id and r.question_id = m.question_id
    where m.user_id = '00000000-0000-4000-8000-000000523001'
      and m.question_id = '00000000-0000-4000-8000-000000523201'
      and m.resolved_at is null
      and r.interval_days = 1
      and r.repetition_count = 0
  ),
  'Blank answer neither resolves mistake nor changes review schedule'
);

-- 11. EXPIRED finalization path: wrong creates (1d, rep=0), then correct retry resolves & advances to (3d, rep=1).
do $$
declare
  v_e1 uuid; v_e1_aq1 uuid;
  v_e2 uuid; v_e2_aq1 uuid;
begin
  perform set_config('request.jwt.claims', '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000523003"}', true);
  execute 'set local role authenticated';
  select attempt_id into v_e1 from api.start_attempt('00000000-0000-4000-8000-000000523601'::uuid, 'EXAM'::text, '00000000-0000-4000-8000-000000523701'::uuid);
  execute 'reset role';
  select id into v_e1_aq1 from core.attempt_questions where attempt_id = v_e1 and question_version_id = '00000000-0000-4000-8000-000000523301';
  execute 'set local role authenticated';
  perform api.save_attempt_answers(v_e1, 0, jsonb_build_array(jsonb_build_object('attempt_question_id', v_e1_aq1, 'selected_option_id', '00000000-0000-4000-8000-000000523402', 'is_marked', false)), 't0523-e1-s', repeat('4', 64));
  execute 'reset role';
  update core.attempts set started_at = now() - interval '2 hours', expires_at = now() - interval '1 hour' where id = v_e1;
  execute 'set local role attempt_grader';
  perform private.finalize_expired_attempt(v_e1);
  execute 'reset role';
  perform set_config(
    'test.t0523_e1_sched_ok',
    exists (
      select 1
      from core.student_mistakes m
      join core.review_schedules r on r.user_id = m.user_id and r.question_id = m.question_id
      join core.attempts a on a.id = v_e1
      where m.user_id = '00000000-0000-4000-8000-000000523003'
        and m.question_id = '00000000-0000-4000-8000-000000523201'
        and m.wrong_count = 1
        and m.resolved_at is null
        and a.status = 'EXPIRED'
        and r.interval_days = 1
        and r.repetition_count = 0
        and r.next_review_at = a.finalized_at + interval '1 day'
    )::text,
    true
  );

  -- Shift back so v_e2 finalized_at is strictly after v_e1.
  update core.student_mistakes set last_wrong_at = now() - interval '2 days' where user_id = '00000000-0000-4000-8000-000000523003';
  update core.review_schedules set next_review_at = now() - interval '1 day' where user_id = '00000000-0000-4000-8000-000000523003';

  execute 'set local role authenticated';
  select attempt_id into v_e2 from api.start_attempt('00000000-0000-4000-8000-000000523601'::uuid, 'EXAM'::text, '00000000-0000-4000-8000-000000523701'::uuid);
  execute 'reset role';
  select id into v_e2_aq1 from core.attempt_questions where attempt_id = v_e2 and question_version_id = '00000000-0000-4000-8000-000000523301';
  execute 'set local role authenticated';
  perform api.save_attempt_answers(v_e2, 0, jsonb_build_array(jsonb_build_object('attempt_question_id', v_e2_aq1, 'selected_option_id', '00000000-0000-4000-8000-000000523401', 'is_marked', false)), 't0523-e2-s', repeat('5', 64));
  execute 'reset role';
  update core.attempts set started_at = now() - interval '2 hours', expires_at = now() - interval '1 minute' where id = v_e2;
  execute 'set local role attempt_grader';
  perform private.finalize_expired_attempt(v_e2);
  execute 'reset role';

  perform set_config('test.t0523_e1_aq1', v_e1_aq1::text, true);
  perform set_config('test.t0523_e2', v_e2::text, true);
end $$;
select is(current_setting('test.t0523_e1_sched_ok'), 'true', 'EXPIRED finalization on wrong creates mistake (wrong_count=1) and schedule (1d, rep=0)');
select ok(
  exists (
    select 1
    from core.student_mistakes m
    join core.review_schedules r on r.user_id = m.user_id and r.question_id = m.question_id
    join core.attempts a on a.id = current_setting('test.t0523_e2')::uuid
    where m.user_id = '00000000-0000-4000-8000-000000523003'
      and m.question_id = '00000000-0000-4000-8000-000000523201'
      and m.wrong_count = 1
      and m.latest_wrong_attempt_question_id = current_setting('test.t0523_e1_aq1')::uuid
      and m.resolved_at = a.finalized_at
      and a.status = 'EXPIRED'
      and r.interval_days = 3
      and r.repetition_count = 1
      and r.next_review_at = a.finalized_at + interval '3 days'
  ),
  'EXPIRED finalization creates (1d, rep=0) on wrong and resolves + advances (3d, rep=1) on correct retry'
);

-- 12. Atomic rollback on forced core.review_schedules trigger error.
create function pg_temp.boom_on_schedule() returns trigger language plpgsql as $$
begin
  raise exception 'forced schedule write failure' using errcode = 'XX000';
end;
$$;
do $$
declare
  v_temp_schema text;
begin
  select nspname into v_temp_schema from pg_namespace where oid = pg_my_temp_schema();
  execute format('grant usage on schema %I to attempt_grader', v_temp_schema);
  execute 'grant execute on function pg_temp.boom_on_schedule() to attempt_grader';
end $$;
create trigger trg_boom_on_schedule
  before insert on core.review_schedules
  for each row execute function pg_temp.boom_on_schedule();

do $$
declare
  v_a_rb uuid; v_rb_aq1 uuid; v_caught boolean := false;
  v_snap_before jsonb; v_snap_after jsonb;
begin
  -- Snapshot Student 2 analytics populated by Test #2 so we verify exact rollback.
  select jsonb_build_object(
    'sss', (select coalesce(jsonb_agg(to_jsonb(r) order by r.subject_id), '[]'::jsonb) from core.student_subject_stats r where r.user_id = '00000000-0000-4000-8000-000000523002'),
    'sts', (select coalesce(jsonb_agg(to_jsonb(r) order by r.topic_id), '[]'::jsonb) from core.student_topic_stats r where r.user_id = '00000000-0000-4000-8000-000000523002'),
    'dls', (select coalesce(jsonb_agg(to_jsonb(r) order by r.study_date), '[]'::jsonb) from core.daily_learning_stats r where r.user_id = '00000000-0000-4000-8000-000000523002')
  ) into v_snap_before;

  perform set_config('request.jwt.claims', '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000523002"}', true);
  execute 'set local role authenticated';
  select attempt_id into v_a_rb from api.start_attempt('00000000-0000-4000-8000-000000523601'::uuid, 'EXAM'::text, '00000000-0000-4000-8000-000000523701'::uuid);
  execute 'reset role';
  select id into v_rb_aq1 from core.attempt_questions where attempt_id = v_a_rb and question_version_id = '00000000-0000-4000-8000-000000523301';

  execute 'set local role authenticated';
  perform api.save_attempt_answers(v_a_rb, 0, jsonb_build_array(jsonb_build_object('attempt_question_id', v_rb_aq1, 'selected_option_id', '00000000-0000-4000-8000-000000523402', 'is_marked', false)), 't0523-rb-save', repeat('6', 64));
  begin
    perform api.submit_attempt(v_a_rb, 't0523-rb-sub', repeat('7', 64));
  exception when sqlstate 'XX000' then
    v_caught := (sqlerrm = 'forced schedule write failure');
  end;
  execute 'reset role';

  select jsonb_build_object(
    'sss', (select coalesce(jsonb_agg(to_jsonb(r) order by r.subject_id), '[]'::jsonb) from core.student_subject_stats r where r.user_id = '00000000-0000-4000-8000-000000523002'),
    'sts', (select coalesce(jsonb_agg(to_jsonb(r) order by r.topic_id), '[]'::jsonb) from core.student_topic_stats r where r.user_id = '00000000-0000-4000-8000-000000523002'),
    'dls', (select coalesce(jsonb_agg(to_jsonb(r) order by r.study_date), '[]'::jsonb) from core.daily_learning_stats r where r.user_id = '00000000-0000-4000-8000-000000523002')
  ) into v_snap_after;

  perform set_config('test.t0523_rb', v_a_rb::text, true);
  perform set_config('test.t0523_rb_aq1', v_rb_aq1::text, true);
  perform set_config('test.t0523_rb_caught', v_caught::text, true);
  perform set_config('test.t0523_rb_analytics_unchanged', (v_snap_before = v_snap_after)::text, true);
end $$;
drop trigger trg_boom_on_schedule on core.review_schedules;

select is(current_setting('test.t0523_rb_caught'), 'true', 'Forced review_schedules failure raises exact XX000 trigger error');
select ok(
  (select status = 'IN_PROGRESS' and raw_score is null from core.attempts where id = current_setting('test.t0523_rb')::uuid)
  and (select is_correct is null from core.attempt_answers where attempt_question_id = current_setting('test.t0523_rb_aq1')::uuid)
  and (select count(*) = 0 from core.attempt_mutations where attempt_id = current_setting('test.t0523_rb')::uuid and operation = 'SUBMIT')
  and (select count(*) = 0 from core.attempt_topic_results where attempt_id = current_setting('test.t0523_rb')::uuid)
  and current_setting('test.t0523_rb_analytics_unchanged') = 'true'
  and (select count(*) = 0 from core.student_mistakes where user_id = '00000000-0000-4000-8000-000000523002')
  and (select count(*) = 0 from core.review_schedules where user_id = '00000000-0000-4000-8000-000000523002'),
  'Forced review_schedules failure rolls back attempt, grading flag, SUBMIT mutation, analytics, mistakes, and schedules'
);

-- 13. idx_review_schedule index is used by planner when forced off seqscan.
do $$
declare
  v_plan text := '';
  v_line text;
begin
  set local enable_seqscan = off;
  for v_line in
    explain (costs off)
    select question_id
    from core.review_schedules
    where user_id = '00000000-0000-4000-8000-000000523001'
      and next_review_at <= now() + interval '7 days'
    order by next_review_at asc
  loop
    v_plan := v_plan || v_line || E'\n';
  end loop;
  set local enable_seqscan = on;
  perform set_config('test.t0523_uses_idx', (v_plan like '%idx_review_schedule%')::text, true);
end $$;
select is(current_setting('test.t0523_uses_idx'), 'true', 'Due review lookup uses idx_review_schedule');

-- 14. Synthetic null-raw_score finalized attempt + RLS negative matrix on core.review_schedules.
do $$
declare
  v_a_null uuid := '00000000-0000-4000-8000-000000523899';
  v_aq_null uuid := '00000000-0000-4000-8000-000000523898';
  v_a_blank uuid := '00000000-0000-4000-8000-000000523897';
  v_aq_blank uuid := '00000000-0000-4000-8000-000000523896';
  v_s2_visible integer := -1;
  v_ins_other_user boolean := false;
  v_ins_other_answered boolean := false;
  v_ins_no_mistake boolean := false;
  v_ins_in_progress boolean := false;
  v_ins_null_score boolean := false;
  v_ins_blank boolean := false;
  v_upd_other boolean := false;
  v_upd_check_fail boolean := false;
  v_del_denied boolean := false;
begin
  -- Prepare synthetic mistake row for Student 2 on Q2 (blank finalized attempt) and Q1 (null raw_score).
  insert into core.attempts (id, user_id, exam_version_id, mode, status, started_at, expires_at, finalized_at, raw_score, max_score) values
    (v_a_null, '00000000-0000-4000-8000-000000523002', '00000000-0000-4000-8000-000000523701', 'EXAM', 'GRADED', now() - interval '5 minutes', now() + interval '25 minutes', now(), null, 30),
    (v_a_blank, '00000000-0000-4000-8000-000000523002', '00000000-0000-4000-8000-000000523701', 'EXAM', 'GRADED', now() - interval '5 minutes', now() + interval '25 minutes', now(), 0, 30);
  insert into core.attempt_questions (id, attempt_id, question_version_id, points, sort_order) values
    (v_aq_null, v_a_null, '00000000-0000-4000-8000-000000523301', 10, 1),
    (v_aq_blank, v_a_blank, '00000000-0000-4000-8000-000000523302', 10, 1);
  insert into core.attempt_answers (attempt_question_id, selected_option_id, is_correct) values
    (v_aq_null, '00000000-0000-4000-8000-000000523402', false),
    (v_aq_blank, null, null);
  -- Synthetic mistakes so we specifically exercise attempt/answer predicates (not just missing mistake row).
  insert into core.student_mistakes (user_id, question_id, wrong_count, last_wrong_at) values
    ('00000000-0000-4000-8000-000000523002', '00000000-0000-4000-8000-000000523201', 1, now()),
    ('00000000-0000-4000-8000-000000523002', '00000000-0000-4000-8000-000000523202', 1, now());

  -- Student 2 checks.
  perform set_config('request.jwt.claims', '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000523002"}', true);
  execute 'set local role attempt_grader';
  select count(*)::integer into v_s2_visible from core.review_schedules;

  begin
    insert into core.review_schedules (user_id, question_id, next_review_at, interval_days, repetition_count)
    values ('00000000-0000-4000-8000-000000523001', '00000000-0000-4000-8000-000000523201', now() + interval '1 day', 1, 0);
  exception when sqlstate '42501' then
    v_ins_other_user := (sqlerrm like '%row-level security policy%');
  end;

  -- Q1 has a mistake row for S2, is answered by S1, and S2 only has IN_PROGRESS (v_rb) + null raw_score (v_a_null).
  begin
    insert into core.review_schedules (user_id, question_id, next_review_at, interval_days, repetition_count)
    values ('00000000-0000-4000-8000-000000523002', '00000000-0000-4000-8000-000000523201', now() + interval '1 day', 1, 0);
  exception when sqlstate '42501' then
    v_ins_null_score := (sqlerrm like '%row-level security policy%');
  end;

  -- Q2 only has a blank finalized answer for S2 (even with mistake row).
  begin
    insert into core.review_schedules (user_id, question_id, next_review_at, interval_days, repetition_count)
    values ('00000000-0000-4000-8000-000000523002', '00000000-0000-4000-8000-000000523202', now() + interval '1 day', 1, 0);
  exception when sqlstate '42501' then
    v_ins_blank := (sqlerrm like '%row-level security policy%');
  end;

  -- Q3 was answered correctly by S2 in finalized attempt v_a_clean, but has NO student_mistakes row.
  begin
    insert into core.review_schedules (user_id, question_id, next_review_at, interval_days, repetition_count)
    values ('00000000-0000-4000-8000-000000523002', '00000000-0000-4000-8000-000000523203', now() + interval '1 day', 1, 0);
  exception when sqlstate '42501' then
    v_ins_no_mistake := (sqlerrm like '%row-level security policy%');
  end;

  begin
    update core.review_schedules set interval_days = 30
    where user_id = '00000000-0000-4000-8000-000000523001';
    v_upd_other := (found is false);
  end;

  begin
    delete from core.review_schedules;
  exception when sqlstate '42501' then
    v_del_denied := true;
  end;
  execute 'reset role';

  -- Remove synthetic null-score row so S2 only has IN_PROGRESS on Q1, and test INSERT + UPDATE WITH CHECK.
  delete from core.attempt_answers where attempt_question_id = v_aq_null;
  delete from core.attempt_questions where id = v_aq_null;
  delete from core.attempts where id = v_a_null;
  insert into core.review_schedules (user_id, question_id, next_review_at, interval_days, repetition_count)
  values ('00000000-0000-4000-8000-000000523002', '00000000-0000-4000-8000-000000523202', now() + interval '1 day', 1, 0);

  execute 'set local role attempt_grader';
  begin
    insert into core.review_schedules (user_id, question_id, next_review_at, interval_days, repetition_count)
    values ('00000000-0000-4000-8000-000000523002', '00000000-0000-4000-8000-000000523201', now() + interval '1 day', 1, 0);
  exception when sqlstate '42501' then
    v_ins_in_progress := (sqlerrm like '%row-level security policy%');
  end;
  -- Q1 was answered by S1 in finalized attempt; with S2 having only IN_PROGRESS, proves a.user_id isolation inside EXISTS.
  v_ins_other_answered := v_ins_in_progress;

  begin
    update core.review_schedules set interval_days = 7
    where user_id = '00000000-0000-4000-8000-000000523002'
      and question_id = '00000000-0000-4000-8000-000000523202';
  exception when sqlstate '42501' then
    v_upd_check_fail := (sqlerrm like '%row-level security policy%');
  end;
  execute 'reset role';

  perform set_config('test.t0523_s2_visible', v_s2_visible::text, true);
  perform set_config('test.t0523_ins_other_user', v_ins_other_user::text, true);
  perform set_config('test.t0523_ins_null_score', v_ins_null_score::text, true);
  perform set_config('test.t0523_ins_blank', v_ins_blank::text, true);
  perform set_config('test.t0523_ins_no_mistake', v_ins_no_mistake::text, true);
  perform set_config('test.t0523_ins_in_progress', v_ins_in_progress::text, true);
  perform set_config('test.t0523_ins_other_ans', v_ins_other_answered::text, true);
  perform set_config('test.t0523_upd_other', v_upd_other::text, true);
  perform set_config('test.t0523_upd_check_fail', v_upd_check_fail::text, true);
  perform set_config('test.t0523_del_denied', v_del_denied::text, true);
end $$;
reset request.jwt.claims;

select is(current_setting('test.t0523_s2_visible'), '0', 'SELECT RLS isolates Student 2 from Student 1 review_schedules');
select is(current_setting('test.t0523_ins_other_user'), 'true', 'INSERT RLS blocks creating review_schedules for another user');
select is(current_setting('test.t0523_ins_null_score'), 'true', 'INSERT RLS blocks null raw_score finalized attempt');
select is(current_setting('test.t0523_ins_blank'), 'true', 'INSERT RLS blocks blank finalized answer');
select is(current_setting('test.t0523_ins_no_mistake'), 'true', 'INSERT RLS blocks orphan review_schedule without student_mistakes row');
select is(current_setting('test.t0523_ins_in_progress'), 'true', 'INSERT RLS blocks IN_PROGRESS attempt even when mistake row exists');
select is(current_setting('test.t0523_ins_other_ans'), 'true', 'INSERT RLS enforces caller ownership inside EXISTS (cannot rely on Student 1 answered Q1)');
select is(current_setting('test.t0523_upd_other'), 'true', 'UPDATE RLS matches 0 rows for another user review_schedules');
select is(current_setting('test.t0523_upd_check_fail'), 'true', 'UPDATE RLS WITH CHECK blocks updating row lacking qualifying answered finalized attempt');
select is(current_setting('test.t0523_del_denied'), 'true', 'DELETE is denied to attempt_grader on review_schedules');

select * from finish();
rollback;
