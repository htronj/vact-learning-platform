-- T045.1, T045.2, T045.3: Verify repeat-submit idempotency (zero double
-- counting), UNIQUE/PK constraints across all 5 analytics tables, and
-- `private.rebuild_student_topic_stats(uuid)` parity with incremental
-- `private.record_attempt_analytics` on multi-topic `0.7`/`0.3` weighted
-- questions (including blanks, >= 10 distinct mastery, and < 10 NULL mastery).
begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(10);

-- 1. `private.rebuild_student_topic_stats(uuid)` is strictly denied to API roles.
select ok(
  not has_function_privilege('anon', 'private.rebuild_student_topic_stats(uuid)', 'EXECUTE')
    and not has_function_privilege('authenticated', 'private.rebuild_student_topic_stats(uuid)', 'EXECUTE')
    and not has_function_privilege('service_role', 'private.rebuild_student_topic_stats(uuid)', 'EXECUTE'),
  'private.rebuild_student_topic_stats is not executable by anon, authenticated, or service_role'
);

-- Seed:
--   Topic A (11 distinct questions, Q1..Q5 weighted 0.7/0.3 with Topic B, Q6..Q11 weighted 1.0)
--   Topic B (5 distinct questions, < 10 threshold -> mastery_score MUST stay NULL)
--   Exam 1: Q1..Q11 (answer Q1..Q9 correct, Q10 wrong, Q11 blank)
--   Exam 2: Q1 (repeat correct), Q2 (repeat blank) -> submitted TWICE (same + different mutation_id)
--   Empty Student 2: zero attempts
do $$
declare
  v_math uuid;
  v_teacher uuid := '00000000-0000-4000-8000-000000000003';
  v_s1 uuid := '00000000-0000-4000-8000-000000451001';
  v_s2 uuid := '00000000-0000-4000-8000-000000451002';
  v_student_role uuid;
  v_ta uuid := '00000000-0000-4000-8000-000000451101';
  v_tb uuid := '00000000-0000-4000-8000-000000451102';
  v_qvs uuid[] := '{}'::uuid[];
  v_qid uuid;
  v_qvid uuid;
  v_o1 uuid;
  v_o2 uuid;
  v_e1 uuid := '00000000-0000-4000-8000-000000451601';
  v_ev1 uuid := '00000000-0000-4000-8000-000000451701';
  v_e2 uuid := '00000000-0000-4000-8000-000000451602';
  v_ev2 uuid := '00000000-0000-4000-8000-000000451702';
  v_sec uuid;
  v_a1 uuid;
  v_a2 uuid;
  v_items jsonb;
  v_snap_before jsonb;
  v_snap_after jsonb;
  v_inc_topic_stats jsonb;
  v_reb_topic_stats jsonb;
  v_rebuilt_rows integer;
  v_empty_rows integer;
begin
  select id into v_math from core.subjects where code = 'math';
  select id into v_student_role from core.roles where name = 'Student';

  insert into auth.users (id, aud, role, email) values
    (v_s1, 'authenticated', 'authenticated', 't045-s1@example.test'),
    (v_s2, 'authenticated', 'authenticated', 't045-s2@example.test');
  insert into core.profiles (user_id, full_name) values
    (v_s1, 'T045 Student 1'),
    (v_s2, 'T045 Student 2')
  on conflict (user_id) do update set full_name = excluded.full_name;
  insert into core.user_roles (user_id, role_id) values
    (v_s1, v_student_role),
    (v_s2, v_student_role)
  on conflict (user_id, role_id) do nothing;

  insert into core.topics (id, subject_id, name, sort_order, status) values
    (v_ta, v_math, 'T045 Topic A', 401, 'published'),
    (v_tb, v_math, 'T045 Topic B', 402, 'published');

  for i in 1..11 loop
    v_qid := ('00000000-0000-4000-8000-0000004512' || lpad(i::text, 2, '0'))::uuid;
    v_qvid := ('00000000-0000-4000-8000-0000004513' || lpad(i::text, 2, '0'))::uuid;
    v_o1 := ('00000000-0000-4000-8000-0000004514' || lpad(i::text, 2, '0'))::uuid;
    v_o2 := ('00000000-0000-4000-8000-0000004515' || lpad(i::text, 2, '0'))::uuid;

    insert into core.questions (id, created_by, status) values (v_qid, v_teacher, 'draft');
    insert into core.question_versions (id, question_id, version_no, subject_id, content, difficulty, version_status)
    values (v_qvid, v_qid, 1, v_math, 'T045 Q' || i, 'medium', 'draft');
    insert into core.question_options (id, question_version_id, content, sort_order)
    values (v_o1, v_qvid, 'A', 1), (v_o2, v_qvid, 'B', 2);
    insert into private.question_answer_keys (question_version_id, correct_option_id)
    values (v_qvid, v_o1);

    if i <= 5 then
      insert into core.question_topics (question_version_id, topic_id, weight, is_primary) values
        (v_qvid, v_ta, 0.7000, true),
        (v_qvid, v_tb, 0.3000, false);
    else
      insert into core.question_topics (question_version_id, topic_id, weight, is_primary) values
        (v_qvid, v_ta, 1.0000, true);
    end if;

    update core.question_versions set version_status = 'published' where id = v_qvid;
    update core.questions set status = 'published' where id = v_qid;
    v_qvs := array_append(v_qvs, v_qvid);
  end loop;

  -- Exam 1: Q1..Q11 (11 distinct questions for Topic A, 5 distinct for Topic B).
  insert into core.exams (id, title, exam_type, created_by, status)
  values (v_e1, 'T045 Exam 1', 'full_mock', v_teacher, 'draft');
  insert into core.exam_versions (id, exam_id, version_no, version_status, duration_minutes, scoring_method)
  values (v_ev1, v_e1, 1, 'draft', 30, 'vact_standard');
  insert into core.exam_sections (exam_version_id, subject_id, title, sort_order)
  values (v_ev1, v_math, 'Toán học', 1) returning id into v_sec;
  for j in 1..11 loop
    insert into core.exam_questions (exam_section_id, question_version_id, points, sort_order)
    values (v_sec, v_qvs[j], 10.00, j);
  end loop;
  update core.exam_versions set version_status = 'published', published_at = now() where id = v_ev1;
  update core.exams set status = 'published' where id = v_e1;

  -- Exam 2: Q1 (repeat), Q2 (repeat blank) for repeat-submit test.
  insert into core.exams (id, title, exam_type, created_by, status)
  values (v_e2, 'T045 Exam 2', 'full_mock', v_teacher, 'draft');
  insert into core.exam_versions (id, exam_id, version_no, version_status, duration_minutes, scoring_method)
  values (v_ev2, v_e2, 1, 'draft', 15, 'vact_standard');
  insert into core.exam_sections (exam_version_id, subject_id, title, sort_order)
  values (v_ev2, v_math, 'Toán học', 1) returning id into v_sec;
  insert into core.exam_questions (exam_section_id, question_version_id, points, sort_order) values
    (v_sec, v_qvs[1], 10.00, 1),
    (v_sec, v_qvs[2], 10.00, 2);
  update core.exam_versions set version_status = 'published', published_at = now() where id = v_ev2;
  update core.exams set status = 'published' where id = v_e2;

  perform set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', v_s1)::text, true);
  -- Start & submit Attempt 1: Q1..Q9 correct, Q10 wrong, Q11 blank -> Topic A has 10 distinct answered (>= 10).
  execute 'set local role authenticated';
  select attempt_id into v_a1 from api.start_attempt(v_e1, 'EXAM', v_ev1);
  execute 'reset role';
  select pg_catalog.jsonb_agg(
    pg_catalog.jsonb_build_object(
      'attempt_question_id', p.aq_id,
      'selected_option_id', case
        when p.rn <= 9 then p.ok_id
        when p.rn = 10 then p.bad_id
        else null
      end,
      'is_marked', false
    ) order by p.rn
  )
  into v_items
  from (
    select
      aq.id as aq_id,
      row_number() over (order by aq.sort_order) as rn,
      k.correct_option_id as ok_id,
      (select o.id from core.question_options o where o.question_version_id = aq.question_version_id and o.id <> k.correct_option_id order by o.sort_order limit 1) as bad_id
    from core.attempt_questions aq
    join private.question_answer_keys k on k.question_version_id = aq.question_version_id
    where aq.attempt_id = v_a1
  ) p;
  execute 'set local role authenticated';
  perform api.save_attempt_answers(v_a1, 0, v_items, 'mut-t045-save-1', repeat('a', 64));
  perform api.submit_attempt(v_a1, 'mut-t045-submit-1', repeat('b', 64));

  -- Start & submit Attempt 2: Q1 correct, Q2 blank.
  select attempt_id into v_a2 from api.start_attempt(v_e2, 'EXAM', v_ev2);
  execute 'reset role';
  select pg_catalog.jsonb_agg(
    pg_catalog.jsonb_build_object(
      'attempt_question_id', p.aq_id,
      'selected_option_id', case when p.rn = 1 then p.ok_id else null end,
      'is_marked', false
    ) order by p.rn
  )
  into v_items
  from (
    select
      aq.id as aq_id,
      row_number() over (order by aq.sort_order) as rn,
      k.correct_option_id as ok_id
    from core.attempt_questions aq
    join private.question_answer_keys k on k.question_version_id = aq.question_version_id
    where aq.attempt_id = v_a2
  ) p;
  execute 'set local role authenticated';
  perform api.save_attempt_answers(v_a2, 0, v_items, 'mut-t045-save-2', repeat('a', 64));
  perform api.submit_attempt(v_a2, 'mut-t045-submit-2a', repeat('c', 64));
  execute 'reset role';

  -- Snapshot all 5 analytics tables before repeat submits.
  select pg_catalog.jsonb_build_object(
    'atr', (select pg_catalog.jsonb_agg(to_jsonb(r) order by r.attempt_id, r.topic_id) from core.attempt_topic_results r where r.attempt_id in (v_a1, v_a2)),
    'sss', (select pg_catalog.jsonb_agg(to_jsonb(r) order by r.subject_id) from core.student_subject_stats r where r.user_id = v_s1),
    'sts', (select pg_catalog.jsonb_agg(to_jsonb(r) order by r.topic_id) from core.student_topic_stats r where r.user_id = v_s1),
    'dls', (select pg_catalog.jsonb_agg(to_jsonb(r) order by r.study_date) from core.daily_learning_stats r where r.user_id = v_s1),
    'ms',  (select pg_catalog.jsonb_agg(to_jsonb(r) order by r.topic_id, r.snapshot_date) from core.mastery_snapshots r where r.user_id = v_s1)
  ) into v_snap_before;

  -- T045.1: Submit Attempt 2 again with SAME mutation_id AND with a DIFFERENT mutation_id.
  execute 'set local role authenticated';
  perform api.submit_attempt(v_a2, 'mut-t045-submit-2a', repeat('c', 64));
  perform api.submit_attempt(v_a2, 'mut-t045-submit-2b', repeat('d', 64));
  execute 'reset role';

  select pg_catalog.jsonb_build_object(
    'atr', (select pg_catalog.jsonb_agg(to_jsonb(r) order by r.attempt_id, r.topic_id) from core.attempt_topic_results r where r.attempt_id in (v_a1, v_a2)),
    'sss', (select pg_catalog.jsonb_agg(to_jsonb(r) order by r.subject_id) from core.student_subject_stats r where r.user_id = v_s1),
    'sts', (select pg_catalog.jsonb_agg(to_jsonb(r) order by r.topic_id) from core.student_topic_stats r where r.user_id = v_s1),
    'dls', (select pg_catalog.jsonb_agg(to_jsonb(r) order by r.study_date) from core.daily_learning_stats r where r.user_id = v_s1),
    'ms',  (select pg_catalog.jsonb_agg(to_jsonb(r) order by r.topic_id, r.snapshot_date) from core.mastery_snapshots r where r.user_id = v_s1)
  ) into v_snap_after;

  perform set_config('test.t045_repeat_equal', (v_snap_before = v_snap_after)::text, true);
  perform set_config('test.t045_a1', v_a1::text, true);
  perform set_config('test.t045_ta', v_ta::text, true);
  perform set_config('test.t045_tb', v_tb::text, true);
  perform set_config('test.t045_s1', v_s1::text, true);
  perform set_config('test.t045_math', v_math::text, true);
  perform set_config(
    'test.t045_study_date',
    (select study_date::text from core.daily_learning_stats where user_id = v_s1 order by study_date limit 1),
    true
  );
  perform set_config(
    'test.t045_snapshot_date',
    (select snapshot_date::text from core.mastery_snapshots where user_id = v_s1 and topic_id = v_ta order by snapshot_date limit 1),
    true
  );

  -- Capture incremental student_topic_stats columns before wiping & rebuilding.
  select pg_catalog.jsonb_agg(
    pg_catalog.jsonb_build_object(
      'topic_id', st.topic_id,
      'total_weight', st.total_weight,
      'correct_weight', st.correct_weight,
      'blank_weight', st.blank_weight,
      'attempts_count', st.attempts_count,
      'mastery_score', st.mastery_score,
      'last_practiced_at', st.last_practiced_at
    ) order by st.topic_id
  ) into v_inc_topic_stats
  from core.student_topic_stats st
  where st.user_id = v_s1;

  -- Corrupt row then rebuild from attempts.
  update core.student_topic_stats
  set total_weight = 999, correct_weight = 1, attempts_count = 99, mastery_score = 1
  where user_id = v_s1 and topic_id = v_ta;

  select private.rebuild_student_topic_stats(v_s1) into v_rebuilt_rows;
  select private.rebuild_student_topic_stats(v_s1) into v_rebuilt_rows; -- idempotent 2nd run

  select pg_catalog.jsonb_agg(
    pg_catalog.jsonb_build_object(
      'topic_id', st.topic_id,
      'total_weight', st.total_weight,
      'correct_weight', st.correct_weight,
      'blank_weight', st.blank_weight,
      'attempts_count', st.attempts_count,
      'mastery_score', st.mastery_score,
      'last_practiced_at', st.last_practiced_at
    ) order by st.topic_id
  ) into v_reb_topic_stats
  from core.student_topic_stats st
  where st.user_id = v_s1;

  select private.rebuild_student_topic_stats(v_s2) into v_empty_rows;

  perform set_config('test.t045_rebuild_equal', (v_inc_topic_stats = v_reb_topic_stats)::text, true);
  perform set_config('test.t045_rebuilt_rows', v_rebuilt_rows::text, true);
  perform set_config('test.t045_empty_rows', v_empty_rows::text, true);
  perform set_config('test.t045_inc_stats', v_inc_topic_stats::text, true);
end $$;

-- 2. T045.1: Repeat submit (same and distinct mutation_id) leaves all 5 analytics tables unchanged.
select ok(
  current_setting('test.t045_repeat_equal')::boolean,
  'Repeat submit with same or distinct mutation_id does not double-count any analytics table'
);

-- 3. T045.3: Incremental vs rebuilt student_topic_stats match exactly (and empty user returns 0).
select ok(
  current_setting('test.t045_rebuild_equal')::boolean
    and current_setting('test.t045_rebuilt_rows')::integer = 2
    and current_setting('test.t045_empty_rows')::integer = 0,
  'private.rebuild_student_topic_stats matches incremental student_topic_stats column-for-column and is idempotent'
);

-- 4. T045.3: Topic A has exact mastery_score = 88.77 (>= 10 distinct), Topic B has NULL (< 10 distinct).
select ok(
  (
    select (ta->>'mastery_score')::numeric = 88.77
      and (ta->>'attempts_count')::integer = 2
      and jsonb_typeof(tb->'mastery_score') = 'null'
      and (tb->>'attempts_count')::integer = 2
      and (ta->>'total_weight')::numeric = 9.2000
      and (ta->>'correct_weight')::numeric = 8.2000
      and (ta->>'blank_weight')::numeric = 1.7000
      and (tb->>'total_weight')::numeric = 1.8000
      and (tb->>'correct_weight')::numeric = 1.8000
      and (tb->>'blank_weight')::numeric = 0.3000
    from (
      select
        (select e from jsonb_array_elements(current_setting('test.t045_inc_stats')::jsonb) e where e->>'topic_id' = current_setting('test.t045_ta')) as ta,
        (select e from jsonb_array_elements(current_setting('test.t045_inc_stats')::jsonb) e where e->>'topic_id' = current_setting('test.t045_tb')) as tb
    ) s
  ),
  'Multi-topic 0.7/0.3 weights, blanks, attempts_count, and mastery_score (88.77 / null) match expected values'
);

-- 5-9. T045.2: PK/UNIQUE constraints reject duplicate rows on all 5 analytics tables.
select throws_ok(
  format(
    'insert into core.attempt_topic_results (attempt_id, topic_id, correct_weight, total_weight, blank_weight, accuracy) values (%L, %L, 0, 0, 0, null)',
    current_setting('test.t045_a1'), current_setting('test.t045_ta')
  ),
  '23505',
  null,
  'core.attempt_topic_results rejects duplicate (attempt_id, topic_id)'
);

select throws_ok(
  format(
    'insert into core.student_subject_stats (user_id, subject_id) values (%L, %L)',
    current_setting('test.t045_s1'), current_setting('test.t045_math')
  ),
  '23505',
  null,
  'core.student_subject_stats rejects duplicate (user_id, subject_id)'
);

select throws_ok(
  format(
    'insert into core.student_topic_stats (user_id, topic_id) values (%L, %L)',
    current_setting('test.t045_s1'), current_setting('test.t045_ta')
  ),
  '23505',
  null,
  'core.student_topic_stats rejects duplicate (user_id, topic_id)'
);

select throws_ok(
  format(
    'insert into core.daily_learning_stats (user_id, study_date) values (%L, %L)',
    current_setting('test.t045_s1'), current_setting('test.t045_study_date')::date
  ),
  '23505',
  null,
  'core.daily_learning_stats rejects duplicate (user_id, study_date)'
);

select throws_ok(
  format(
    'insert into core.mastery_snapshots (user_id, topic_id, snapshot_date, mastery_score, distinct_questions_count) values (%L, %L, %L, 50, 10)',
    current_setting('test.t045_s1'), current_setting('test.t045_ta'), current_setting('test.t045_snapshot_date')::date
  ),
  '23505',
  null,
  'core.mastery_snapshots rejects duplicate (user_id, topic_id, snapshot_date)'
);

-- 10. Null user_id is rejected with SQLSTATE 22023.
select throws_ok(
  $$select private.rebuild_student_topic_stats(null)$$,
  '22023',
  'user_id is required',
  'private.rebuild_student_topic_stats(null) raises 22023'
);

select * from finish();
rollback;
