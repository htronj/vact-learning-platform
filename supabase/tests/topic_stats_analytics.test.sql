-- T041.2: Verify `core.student_topic_stats` schema, CHECK `correct_weight <= total_weight`,
-- UNIQUE index `idx_student_topic`, RLS/least privilege, and atomic population of
-- `core.attempt_topic_results` + `core.student_topic_stats` on `api.submit_attempt`
-- (including multi-topic weighted splits 0.7 / 0.3, blank separation, and replay safety).
begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(13);

-- 1. Table exists in core with RLS enabled and UNIQUE index named `idx_student_topic`.
select ok(
  exists (
    select 1
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'core'
      and c.relname = 'student_topic_stats'
      and c.relrowsecurity = true
  ),
  'core.student_topic_stats exists with RLS enabled'
);

select ok(
  exists (
    select 1
    from pg_indexes
    where schemaname = 'core'
      and tablename = 'student_topic_stats'
      and indexname = 'idx_student_topic'
      and indexdef ilike '%UNIQUE%'
      and indexdef ilike '%(user_id, topic_id)%'
  ),
  'UNIQUE index idx_student_topic exists on (user_id, topic_id)'
);

-- 2. Direct Data API privileges and policies revoked for anon, authenticated, service_role.
select ok(
  not has_any_column_privilege('anon', 'core.student_topic_stats', 'SELECT')
    and not has_any_column_privilege('authenticated', 'core.student_topic_stats', 'SELECT')
    and not has_any_column_privilege('service_role', 'core.student_topic_stats', 'SELECT')
    and not has_table_privilege('anon', 'core.student_topic_stats', 'INSERT, UPDATE, DELETE')
    and not has_table_privilege('authenticated', 'core.student_topic_stats', 'INSERT, UPDATE, DELETE')
    and not has_table_privilege('service_role', 'core.student_topic_stats', 'INSERT, UPDATE, DELETE')
    and not exists (
      select 1
      from pg_policies
      where schemaname = 'core'
        and tablename = 'student_topic_stats'
        and roles && array['public', 'anon', 'authenticated', 'service_role']::name[]
    ),
  'Direct Data API privileges and policies are absent on core.student_topic_stats'
);

-- Seed 2 topics + 3 draft questions (Q1 split 0.7/0.3, Q2 1.0 on T2, Q3 split 0.4/0.6 blank) -> publish -> 1 exam.
do $$
declare
  v_math uuid;
  v_teacher uuid := '00000000-0000-4000-8000-000000000003';
  v_s1 uuid := '00000000-0000-4000-8000-000000412001';
  v_student_role uuid;
  v_t1 uuid := '00000000-0000-4000-8000-000000412101';
  v_t2 uuid := '00000000-0000-4000-8000-000000412102';
  v_q1 uuid := '00000000-0000-4000-8000-000000412201';
  v_qv1 uuid := '00000000-0000-4000-8000-000000412301';
  v_q1_o1 uuid := '00000000-0000-4000-8000-000000412401';
  v_q1_o2 uuid := '00000000-0000-4000-8000-000000412402';
  v_q2 uuid := '00000000-0000-4000-8000-000000412202';
  v_qv2 uuid := '00000000-0000-4000-8000-000000412302';
  v_q2_o1 uuid := '00000000-0000-4000-8000-000000412403';
  v_q2_o2 uuid := '00000000-0000-4000-8000-000000412404';
  v_q3 uuid := '00000000-0000-4000-8000-000000412203';
  v_qv3 uuid := '00000000-0000-4000-8000-000000412303';
  v_q3_o1 uuid := '00000000-0000-4000-8000-000000412405';
  v_q3_o2 uuid := '00000000-0000-4000-8000-000000412406';
  v_exam uuid := '00000000-0000-4000-8000-000000412501';
  v_ev uuid := '00000000-0000-4000-8000-000000412601';
  v_sec uuid;
  v_aid uuid;
  v_aq1 uuid;
  v_aq2 uuid;
  v_aq3 uuid;
begin
  select id into v_math from core.subjects where code = 'math';
  select id into v_student_role from core.roles where name = 'Student';

  insert into auth.users (id, aud, role, email)
  values (v_s1, 'authenticated', 'authenticated', 't0412-s1@example.test');
  insert into core.profiles (user_id, full_name)
  values (v_s1, 'T041.2 Student 1')
  on conflict (user_id) do update set full_name = excluded.full_name;
  insert into core.user_roles (user_id, role_id)
  values (v_s1, v_student_role)
  on conflict (user_id, role_id) do nothing;

  insert into core.topics (id, subject_id, name, sort_order, status)
  values
    (v_t1, v_math, 'T041.2 Topic A', 101, 'published'),
    (v_t2, v_math, 'T041.2 Topic B', 102, 'published');

  -- Q1: 0.7 T1 (primary) + 0.3 T2 (answered CORRECT)
  insert into core.questions (id, created_by, status) values (v_q1, v_teacher, 'draft');
  insert into core.question_versions (id, question_id, version_no, subject_id, content, difficulty, version_status)
  values (v_qv1, v_q1, 1, v_math, 'T041.2 Q1 (0.7/0.3)', 'medium', 'draft');
  insert into core.question_options (id, question_version_id, content, sort_order)
  values (v_q1_o1, v_qv1, 'A', 1), (v_q1_o2, v_qv1, 'B', 2);
  insert into private.question_answer_keys (question_version_id, correct_option_id) values (v_qv1, v_q1_o1);
  insert into core.question_topics (question_version_id, topic_id, weight, is_primary)
  values (v_qv1, v_t1, 0.7000, true), (v_qv1, v_t2, 0.3000, false);
  update core.question_versions set version_status = 'published' where id = v_qv1;
  update core.questions set status = 'published' where id = v_q1;

  -- Q2: 1.0 T2 (answered WRONG)
  insert into core.questions (id, created_by, status) values (v_q2, v_teacher, 'draft');
  insert into core.question_versions (id, question_id, version_no, subject_id, content, difficulty, version_status)
  values (v_qv2, v_q2, 1, v_math, 'T041.2 Q2 (1.0 T2)', 'medium', 'draft');
  insert into core.question_options (id, question_version_id, content, sort_order)
  values (v_q2_o1, v_qv2, 'A', 1), (v_q2_o2, v_qv2, 'B', 2);
  insert into private.question_answer_keys (question_version_id, correct_option_id) values (v_qv2, v_q2_o1);
  insert into core.question_topics (question_version_id, topic_id, weight, is_primary)
  values (v_qv2, v_t2, 1.0000, true);
  update core.question_versions set version_status = 'published' where id = v_qv2;
  update core.questions set status = 'published' where id = v_q2;

  -- Q3: 0.4 T1 + 0.6 T2 (left BLANK)
  insert into core.questions (id, created_by, status) values (v_q3, v_teacher, 'draft');
  insert into core.question_versions (id, question_id, version_no, subject_id, content, difficulty, version_status)
  values (v_qv3, v_q3, 1, v_math, 'T041.2 Q3 (blank)', 'easy', 'draft');
  insert into core.question_options (id, question_version_id, content, sort_order)
  values (v_q3_o1, v_qv3, 'A', 1), (v_q3_o2, v_qv3, 'B', 2);
  insert into private.question_answer_keys (question_version_id, correct_option_id) values (v_qv3, v_q3_o1);
  insert into core.question_topics (question_version_id, topic_id, weight, is_primary)
  values (v_qv3, v_t1, 0.4000, false), (v_qv3, v_t2, 0.6000, true);
  update core.question_versions set version_status = 'published' where id = v_qv3;
  update core.questions set status = 'published' where id = v_q3;

  -- Build & publish exam with Q1, Q2, Q3.
  insert into core.exams (id, title, exam_type, created_by, status)
  values (v_exam, 'T041.2 Multi-Topic Exam', 'full_mock', v_teacher, 'draft');
  insert into core.exam_versions (id, exam_id, version_no, version_status, duration_minutes, scoring_method)
  values (v_ev, v_exam, 1, 'draft', 15, 'vact_standard');
  insert into core.exam_sections (exam_version_id, subject_id, title, sort_order)
  values (v_ev, v_math, 'Toán học', 1) returning id into v_sec;
  insert into core.exam_questions (exam_section_id, question_version_id, points, sort_order)
  values (v_sec, v_qv1, 10.00, 1), (v_sec, v_qv2, 10.00, 2), (v_sec, v_qv3, 10.00, 3);
  update core.exam_versions set version_status = 'published', published_at = now() where id = v_ev;
  update core.exams set status = 'published' where id = v_exam;

  -- Start attempt, save Q1=correct, Q2=wrong, Q3=blank.
  perform set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', v_s1)::text, true);
  execute 'set local role authenticated';
  select attempt_id into v_aid from api.start_attempt(v_exam, 'EXAM', v_ev);
  execute 'reset role';

  select id into v_aq1 from core.attempt_questions where attempt_id = v_aid and question_version_id = v_qv1;
  select id into v_aq2 from core.attempt_questions where attempt_id = v_aid and question_version_id = v_qv2;
  select id into v_aq3 from core.attempt_questions where attempt_id = v_aid and question_version_id = v_qv3;

  execute 'set local role authenticated';
  perform api.save_attempt_answers(
    v_aid,
    0,
    pg_catalog.jsonb_build_array(
      pg_catalog.jsonb_build_object('attempt_question_id', v_aq1, 'selected_option_id', v_q1_o1, 'is_marked', false),
      pg_catalog.jsonb_build_object('attempt_question_id', v_aq2, 'selected_option_id', v_q2_o2, 'is_marked', false),
      pg_catalog.jsonb_build_object('attempt_question_id', v_aq3, 'selected_option_id', null, 'is_marked', false)
    ),
    't0412-save-1',
    repeat('a', 64)
  );
  execute 'reset role';

  perform set_config('test.s1', v_s1::text, true);
  perform set_config('test.t1', v_t1::text, true);
  perform set_config('test.t2', v_t2::text, true);
  perform set_config('test.aid', v_aid::text, true);
end;
$$;

-- 3. Submit writes one row per topic in attempt_topic_results and student_topic_stats.
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000412001"}';
select is(
  (select is_replay from api.submit_attempt(current_setting('test.aid')::uuid, 't0412-sub-1', repeat('b', 64))),
  false,
  'First submit succeeds (is_replay = false)'
);
reset role;

-- Hand calculation:
--   T1: Q1 correct (0.7) + Q3 blank (0.4) -> correct_weight=0.7000, total_weight=0.7000, blank_weight=0.4000, accuracy=100.00
--   T2: Q1 correct (0.3) + Q2 wrong (1.0) + Q3 blank (0.6) -> correct_weight=0.3000, total_weight=1.3000, blank_weight=0.6000, accuracy=23.08
select results_eq(
  $$select t.name, r.correct_weight, r.total_weight, r.blank_weight, r.accuracy
    from core.attempt_topic_results r
    join core.topics t on t.id = r.topic_id
    where r.attempt_id = current_setting('test.aid')::uuid
    order by t.name$$,
  $$values
    ('T041.2 Topic A'::text, 0.7000::numeric(12,4), 0.7000::numeric(12,4), 0.4000::numeric(12,4), 100.00::numeric(5,2)),
    ('T041.2 Topic B'::text, 0.3000::numeric(12,4), 1.3000::numeric(12,4), 0.6000::numeric(12,4), 23.08::numeric(5,2))$$,
  'attempt_topic_results records exact weighted totals, separate blank_weight, and rounded accuracy for each topic'
);

select results_eq(
  $$select t.name, st.correct_weight, st.total_weight, st.blank_weight, st.attempts_count, st.mastery_score
    from core.student_topic_stats st
    join core.topics t on t.id = st.topic_id
    where st.user_id = current_setting('test.s1')::uuid
    order by t.name$$,
  $$values
    ('T041.2 Topic A'::text, 0.7000::numeric(12,4), 0.7000::numeric(12,4), 0.4000::numeric(12,4), 1, null::numeric(5,2)),
    ('T041.2 Topic B'::text, 0.3000::numeric(12,4), 1.3000::numeric(12,4), 0.6000::numeric(12,4), 1, null::numeric(5,2))$$,
  'student_topic_stats records cumulative weighted totals and attempts_count = 1 for each topic'
);

select ok(
  (select bool_and(last_practiced_at is not null) from core.student_topic_stats where user_id = current_setting('test.s1')::uuid),
  'student_topic_stats sets last_practiced_at'
);

-- 4. Replay submit does NOT double-count attempt_topic_results or student_topic_stats.
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000412001"}';
select is(
  (select is_replay from api.submit_attempt(current_setting('test.aid')::uuid, 't0412-sub-2', repeat('c', 64))),
  true,
  'Second submit with new mutation_id replays'
);
reset role;

select results_eq(
  $$select t.name, st.correct_weight, st.total_weight, st.blank_weight, st.attempts_count
    from core.student_topic_stats st
    join core.topics t on t.id = st.topic_id
    where st.user_id = current_setting('test.s1')::uuid
    order by t.name$$,
  $$values
    ('T041.2 Topic A'::text, 0.7000::numeric(12,4), 0.7000::numeric(12,4), 0.4000::numeric(12,4), 1),
    ('T041.2 Topic B'::text, 0.3000::numeric(12,4), 1.3000::numeric(12,4), 0.6000::numeric(12,4), 1)$$,
  'Replay submit does not double-count student_topic_stats'
);

-- 5. CHECK rejects correct_weight > total_weight.
select throws_ok(
  $$update core.student_topic_stats
    set correct_weight = 2.0000, total_weight = 1.0000
    where user_id = current_setting('test.s1')::uuid
      and topic_id = current_setting('test.t1')::uuid$$,
  '23514', null, 'student_topic_stats rejects correct_weight > total_weight'
);

-- 6. UNIQUE index idx_student_topic rejects duplicate (user_id, topic_id).
select throws_ok(
  $$insert into core.student_topic_stats (user_id, topic_id, total_weight, correct_weight)
    values (current_setting('test.s1')::uuid, current_setting('test.t1')::uuid, 1.0000, 0.5000)$$,
  '23505', null, 'idx_student_topic rejects duplicate (user_id, topic_id)'
);

-- 7. Negative weights rejected.
select throws_ok(
  $$update core.student_topic_stats
    set blank_weight = -0.1000
    where user_id = current_setting('test.s1')::uuid
      and topic_id = current_setting('test.t1')::uuid$$,
  '23514', null, 'student_topic_stats rejects negative blank_weight'
);

-- 8. private.record_attempt_analytics remains uncallable by Data API roles.
select ok(
  not has_function_privilege('anon', 'private.record_attempt_analytics(uuid, timestamptz)', 'EXECUTE')
    and not has_function_privilege('authenticated', 'private.record_attempt_analytics(uuid, timestamptz)', 'EXECUTE')
    and not has_function_privilege('service_role', 'private.record_attempt_analytics(uuid, timestamptz)', 'EXECUTE')
    and has_function_privilege('attempt_grader', 'private.record_attempt_analytics(uuid, timestamptz)', 'EXECUTE'),
  'record_attempt_analytics remains restricted to attempt_grader'
);

reset role;
reset request.jwt.claims;

select * from finish();
rollback;
