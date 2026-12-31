-- T041.3: Hand-calculated multi-attempt reconciliation for questions split 0.7 / 0.3
-- across two topics (Topic A & Topic B), verifying `core.attempt_topic_results`,
-- `core.student_topic_stats`, blank exclusion, all-blank NULL accuracy, monotonic
-- `last_practiced_at`, and PK/privilege invariants (`idx_student_topic`, no `is_primary`).
begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(9);

-- 1. `idx_student_topic` backs the primary key directly (no duplicate index) and
--    `attempt_grader` cannot read `core.question_topics.is_primary`.
select ok(
  exists (
    select 1
    from pg_constraint c
    join pg_class t on t.oid = c.conrelid
    join pg_namespace n on n.oid = t.relnamespace
    join pg_class i on i.oid = c.conindid
    where n.nspname = 'core'
      and t.relname = 'student_topic_stats'
      and c.contype = 'p'
      and i.relname = 'idx_student_topic'
  )
  and (
    select count(*) = 1
    from pg_indexes
    where schemaname = 'core'
      and tablename = 'student_topic_stats'
  ),
  'idx_student_topic directly backs student_topic_stats PK with no duplicate index'
);

select ok(
  not has_column_privilege('attempt_grader', 'core.question_topics', 'is_primary', 'SELECT')
    and has_column_privilege('attempt_grader', 'core.question_topics', 'weight', 'SELECT'),
  'attempt_grader can read question_topics.weight but not is_primary'
);

-- Seed 2 topics + 3 published questions each split 0.7 (Topic A) / 0.3 (Topic B) + 1 exam.
do $$
declare
  v_math uuid;
  v_teacher uuid := '00000000-0000-4000-8000-000000000003';
  v_s1 uuid := '00000000-0000-4000-8000-000000413001';
  v_student_role uuid;
  v_ta uuid := '00000000-0000-4000-8000-000000413101';
  v_tb uuid := '00000000-0000-4000-8000-000000413102';
  v_exam uuid := '00000000-0000-4000-8000-000000413501';
  v_ev uuid := '00000000-0000-4000-8000-000000413601';
  v_sec uuid;
  v_qid uuid;
  v_qvid uuid;
  v_o1 uuid;
  v_o2 uuid;
  v_qvs uuid[] := '{}'::uuid[];
begin
  select id into v_math from core.subjects where code = 'math';
  select id into v_student_role from core.roles where name = 'Student';

  insert into auth.users (id, aud, role, email)
  values (v_s1, 'authenticated', 'authenticated', 't0413-s1@example.test');
  insert into core.profiles (user_id, full_name)
  values (v_s1, 'T041.3 Student 1')
  on conflict (user_id) do update set full_name = excluded.full_name;
  insert into core.user_roles (user_id, role_id)
  values (v_s1, v_student_role)
  on conflict (user_id, role_id) do nothing;

  insert into core.topics (id, subject_id, name, sort_order, status)
  values
    (v_ta, v_math, 'T041.3 Topic A (0.7)', 201, 'published'),
    (v_tb, v_math, 'T041.3 Topic B (0.3)', 202, 'published');

  for i in 1..3 loop
    v_qid := ('00000000-0000-4000-8000-00000041320' || i)::uuid;
    v_qvid := ('00000000-0000-4000-8000-00000041330' || i)::uuid;
    v_o1 := ('00000000-0000-4000-8000-00000041341' || i)::uuid;
    v_o2 := ('00000000-0000-4000-8000-00000041342' || i)::uuid;

    insert into core.questions (id, created_by, status) values (v_qid, v_teacher, 'draft');
    insert into core.question_versions (id, question_id, version_no, subject_id, content, difficulty, version_status)
    values (v_qvid, v_qid, 1, v_math, 'T041.3 Q' || i, 'medium', 'draft');
    insert into core.question_options (id, question_version_id, content, sort_order)
    values (v_o1, v_qvid, 'A', 1), (v_o2, v_qvid, 'B', 2);
    insert into private.question_answer_keys (question_version_id, correct_option_id)
    values (v_qvid, v_o1);
    insert into core.question_topics (question_version_id, topic_id, weight, is_primary)
    values (v_qvid, v_ta, 0.7000, true), (v_qvid, v_tb, 0.3000, false);
    update core.question_versions set version_status = 'published' where id = v_qvid;
    update core.questions set status = 'published' where id = v_qid;

    v_qvs := array_append(v_qvs, v_qvid);
  end loop;

  insert into core.exams (id, title, exam_type, created_by, status)
  values (v_exam, 'T041.3 0.7/0.3 Exam', 'full_mock', v_teacher, 'draft');
  insert into core.exam_versions (id, exam_id, version_no, version_status, duration_minutes, scoring_method)
  values (v_ev, v_exam, 1, 'draft', 15, 'vact_standard');
  insert into core.exam_sections (exam_version_id, subject_id, title, sort_order)
  values (v_ev, v_math, 'Toán học', 1) returning id into v_sec;
  insert into core.exam_questions (exam_section_id, question_version_id, points, sort_order)
  values (v_sec, v_qvs[1], 10.00, 1), (v_sec, v_qvs[2], 10.00, 2), (v_sec, v_qvs[3], 10.00, 3);
  update core.exam_versions set version_status = 'published', published_at = now() where id = v_ev;
  update core.exams set status = 'published' where id = v_exam;

  perform set_config('test.s1', v_s1::text, true);
  perform set_config('test.exam', v_exam::text, true);
  perform set_config('test.ev', v_ev::text, true);
end;
$$;

create function pg_temp.run_split_attempt(
  p_tag text,
  p_outcomes text[]
)
returns uuid
language plpgsql
as $$
declare
  v_aid uuid;
  v_items jsonb;
begin
  perform set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', current_setting('test.s1'))::text, true);
  execute 'set local role authenticated';
  select attempt_id into v_aid from api.start_attempt(current_setting('test.exam')::uuid, 'EXAM', current_setting('test.ev')::uuid);
  execute 'reset role';

  select pg_catalog.jsonb_agg(
    pg_catalog.jsonb_build_object(
      'attempt_question_id', p.aq_id,
      'selected_option_id', case p_outcomes[p.rn]
        when 'correct' then p.ok_id
        when 'wrong' then p.wrong_id
        else null
      end,
      'is_marked', false
    ) order by p.rn
  )
  into v_items
  from (
    select
      aq.id as aq_id,
      aq.sort_order as rn,
      k.correct_option_id as ok_id,
      (
        select qo.id from core.question_options qo
        where qo.question_version_id = aq.question_version_id
          and qo.id <> k.correct_option_id
        limit 1
      ) as wrong_id
    from core.attempt_questions aq
    join private.question_answer_keys k on k.question_version_id = aq.question_version_id
    where aq.attempt_id = v_aid
  ) p;

  execute 'set local role authenticated';
  perform api.save_attempt_answers(v_aid, 0, v_items, 't0413-save-' || p_tag, repeat('a', 64));
  perform api.submit_attempt(v_aid, 't0413-sub-' || p_tag, repeat('b', 64));
  execute 'reset role';
  return v_aid;
end;
$$;

-- Attempt 1: correct, wrong, blank -> A: 0.7/1.4/0.7 (50.00%), B: 0.3/0.6/0.3 (50.00%)
select set_config('test.a1', pg_temp.run_split_attempt('1', array['correct', 'wrong', 'blank'])::text, true);
select set_config(
  'test.lp1',
  (select max(last_practiced_at)::text from core.student_topic_stats where user_id = current_setting('test.s1')::uuid),
  true
);

select results_eq(
  $$select t.name, r.correct_weight, r.total_weight, r.blank_weight, r.accuracy
    from core.attempt_topic_results r
    join core.topics t on t.id = r.topic_id
    where r.attempt_id = current_setting('test.a1')::uuid
    order by t.name$$,
  $$values
    ('T041.3 Topic A (0.7)'::text, 0.7000::numeric(12,4), 1.4000::numeric(12,4), 0.7000::numeric(12,4), 50.00::numeric(5,2)),
    ('T041.3 Topic B (0.3)'::text, 0.3000::numeric(12,4), 0.6000::numeric(12,4), 0.3000::numeric(12,4), 50.00::numeric(5,2))$$,
  'Attempt 1 matches hand-calculated 0.7 / 0.3 weights and 50.00% accuracy'
);

-- Attempt 2: correct, correct, wrong -> A: 1.4/2.1/0.0 (66.67%), B: 0.6/0.9/0.0 (66.67%)
select set_config('test.a2', pg_temp.run_split_attempt('2', array['correct', 'correct', 'wrong'])::text, true);

select results_eq(
  $$select t.name, r.correct_weight, r.total_weight, r.blank_weight, r.accuracy
    from core.attempt_topic_results r
    join core.topics t on t.id = r.topic_id
    where r.attempt_id = current_setting('test.a2')::uuid
    order by t.name$$,
  $$values
    ('T041.3 Topic A (0.7)'::text, 1.4000::numeric(12,4), 2.1000::numeric(12,4), 0.0000::numeric(12,4), 66.67::numeric(5,2)),
    ('T041.3 Topic B (0.3)'::text, 0.6000::numeric(12,4), 0.9000::numeric(12,4), 0.0000::numeric(12,4), 66.67::numeric(5,2))$$,
  'Attempt 2 matches hand-calculated 0.7 / 0.3 weights and 66.67% accuracy'
);

-- Cumulative (Attempts 1 + 2): A: 2.1/3.5/0.7 (60.00%), B: 0.9/1.5/0.3 (60.00%)
select results_eq(
  $$select t.name, st.correct_weight, st.total_weight, st.blank_weight, st.attempts_count
    from core.student_topic_stats st
    join core.topics t on t.id = st.topic_id
    where st.user_id = current_setting('test.s1')::uuid
    order by t.name$$,
  $$values
    ('T041.3 Topic A (0.7)'::text, 2.1000::numeric(12,4), 3.5000::numeric(12,4), 0.7000::numeric(12,4), 2),
    ('T041.3 Topic B (0.3)'::text, 0.9000::numeric(12,4), 1.5000::numeric(12,4), 0.3000::numeric(12,4), 2)$$,
  'Cumulative student_topic_stats across 2 attempts matches exact hand-calculated 0.7 / 0.3 totals'
);

select ok(
  (
    select bool_and(st.last_practiced_at >= current_setting('test.lp1')::timestamptz)
    from core.student_topic_stats st
    where st.user_id = current_setting('test.s1')::uuid
  ),
  'last_practiced_at advances monotonically across attempts'
);

-- Attempt 3: all-blank -> attempt accuracy NULL, blank_weight += 2.1 / 0.9, correct/total unchanged
select set_config('test.a3', pg_temp.run_split_attempt('3', array['blank', 'blank', 'blank'])::text, true);

select results_eq(
  $$select t.name, r.correct_weight, r.total_weight, r.blank_weight, r.accuracy
    from core.attempt_topic_results r
    join core.topics t on t.id = r.topic_id
    where r.attempt_id = current_setting('test.a3')::uuid
    order by t.name$$,
  $$values
    ('T041.3 Topic A (0.7)'::text, 0.0000::numeric(12,4), 0.0000::numeric(12,4), 2.1000::numeric(12,4), null::numeric(5,2)),
    ('T041.3 Topic B (0.3)'::text, 0.0000::numeric(12,4), 0.0000::numeric(12,4), 0.9000::numeric(12,4), null::numeric(5,2))$$,
  'All-blank attempt stores NULL accuracy with exact blank_weight (2.1 / 0.9)'
);

select results_eq(
  $$select t.name, st.correct_weight, st.total_weight, st.blank_weight, st.attempts_count
    from core.student_topic_stats st
    join core.topics t on t.id = st.topic_id
    where st.user_id = current_setting('test.s1')::uuid
    order by t.name$$,
  $$values
    ('T041.3 Topic A (0.7)'::text, 2.1000::numeric(12,4), 3.5000::numeric(12,4), 2.8000::numeric(12,4), 3),
    ('T041.3 Topic B (0.3)'::text, 0.9000::numeric(12,4), 1.5000::numeric(12,4), 1.2000::numeric(12,4), 3)$$,
  'All-blank attempt increments blank_weight and attempts_count without altering correct/total weight'
);

-- Verify source question_topics sum = 1.0000 for every question in the attempt snapshot.
select is(
  (
    select count(*)::integer
    from (
      select aq.id, sum(qt.weight) as w_sum
      from core.attempt_questions aq
      join core.question_topics qt on qt.question_version_id = aq.question_version_id
      where aq.attempt_id = current_setting('test.a1')::uuid
      group by aq.id
    ) s
    where s.w_sum = 1.0000
  ),
  3,
  'Every snapshot question preserves exact source weight sum 0.7 + 0.3 = 1.0000'
);

reset role;
reset request.jwt.claims;

select * from finish();
rollback;
