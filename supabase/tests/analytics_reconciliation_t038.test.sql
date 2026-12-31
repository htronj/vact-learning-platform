-- T040.3: Reconcile SQL `core.student_subject_stats` and `core.daily_learning_stats`
-- directly against T038 hand-calculated fixture scenarios (`mixed_2c_2w_1b`,
-- `all_correct`, `all_wrong`, `all_blank`, and `weighted_mixed`) executed via
-- `api.submit_attempt`, proving section accuracy, raw_score/max_score, and blank
-- counts match identically across SQL and `subject-accuracy.ts`.
begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(10);

do $$
declare
  v_student_role uuid;
  v_teacher uuid := '00000000-0000-4000-8000-000000000003';
  v_vi uuid;
  v_en uuid;
  v_math uuid;
  v_sci uuid;
  v_e_uniform uuid := '00000000-0000-4000-8000-000000403101';
  v_v_uniform uuid := '00000000-0000-4000-8000-000000403201';
  v_e_weighted uuid := '00000000-0000-4000-8000-000000403102';
  v_v_weighted uuid := '00000000-0000-4000-8000-000000403202';
  v_sec uuid;
  v_pts numeric(6,2)[] := array[10.00, 15.00, 20.00, 12.50, 7.50];
  v_subjects text[] := array['vi', 'en', 'math', 'math', 'sci'];
  v_sids uuid[];
  v_qvs uuid[] := '{}'::uuid[];
  v_qv uuid;
begin
  select id into v_student_role from core.roles where name = 'Student';
  select id into v_vi from core.subjects where code = 'vi';
  select id into v_en from core.subjects where code = 'en';
  select id into v_math from core.subjects where code = 'math';
  select id into v_sci from core.subjects where code = 'sci';
  v_sids := array[v_vi, v_en, v_math, v_math, v_sci];

  -- Pick 5 published questions matching slot order [vi, en, math, math, sci].
  for i in 1..5 loop
    select qv.id into v_qv
    from core.question_versions qv
    join core.questions q on q.id = qv.question_id
    where qv.subject_id = v_sids[i]
      and qv.version_status = 'published'
      and q.status = 'published'
      and exists (select 1 from private.question_answer_keys k where k.question_version_id = qv.id)
      and not (qv.id = any (v_qvs))
    order by qv.id
    limit 1;

    if v_qv is null then
      raise exception 'missing published question for subject slot % (%)', i, v_subjects[i];
    end if;
    v_qvs := array_append(v_qvs, v_qv);
  end loop;

  -- Uniform 5x10 = 50.00 exam (matching UNIFORM_FIVE_QUESTION_EXAM).
  insert into core.exams (id, title, exam_type, created_by, status)
  values (v_e_uniform, 'T040.3 Uniform 5Q', 'full_mock', v_teacher, 'draft');
  insert into core.exam_versions (id, exam_id, version_no, version_status, duration_minutes, scoring_method)
  values (v_v_uniform, v_e_uniform, 1, 'draft', 30, 'vact_standard');
  for i in 1..5 loop
    insert into core.exam_sections (exam_version_id, subject_id, title, sort_order)
    values (v_v_uniform, v_sids[i], 'Slot ' || i, i)
    returning id into v_sec;
    insert into core.exam_questions (exam_section_id, question_version_id, points, sort_order)
    values (v_sec, v_qvs[i], 10.00, 1);
  end loop;
  update core.exam_versions set version_status = 'published', published_at = now() where id = v_v_uniform;
  update core.exams set status = 'published' where id = v_e_uniform;

  -- Weighted [10, 15, 20, 12.5, 7.5] = 65.00 exam (matching WEIGHTED_FIVE_QUESTION_EXAM).
  insert into core.exams (id, title, exam_type, created_by, status)
  values (v_e_weighted, 'T040.3 Weighted 5Q', 'full_mock', v_teacher, 'draft');
  insert into core.exam_versions (id, exam_id, version_no, version_status, duration_minutes, scoring_method)
  values (v_v_weighted, v_e_weighted, 1, 'draft', 30, 'vact_standard');
  for i in 1..5 loop
    insert into core.exam_sections (exam_version_id, subject_id, title, sort_order)
    values (v_v_weighted, v_sids[i], 'WSlot ' || i, i)
    returning id into v_sec;
    insert into core.exam_questions (exam_section_id, question_version_id, points, sort_order)
    values (v_sec, v_qvs[i], v_pts[i], 1);
  end loop;
  update core.exam_versions set version_status = 'published', published_at = now() where id = v_v_weighted;
  update core.exams set status = 'published' where id = v_e_weighted;

  -- Create 5 isolated student accounts (one per scenario) so totals never mix.
  for i in 1..5 loop
    declare
      v_uid uuid := ('00000000-0000-4000-8000-00000040390' || i)::uuid;
    begin
      insert into auth.users (id, aud, role, email)
      values (v_uid, 'authenticated', 'authenticated', 't0403-s' || i || '@example.test');
      insert into core.profiles (user_id, full_name)
      values (v_uid, 'T040.3 Student ' || i)
      on conflict (user_id) do update set full_name = excluded.full_name;
      insert into core.user_roles (user_id, role_id)
      values (v_uid, v_student_role)
      on conflict (user_id, role_id) do nothing;
    end;
  end loop;

  perform set_config('test.e_uniform', v_e_uniform::text, true);
  perform set_config('test.v_uniform', v_v_uniform::text, true);
  perform set_config('test.e_weighted', v_e_weighted::text, true);
  perform set_config('test.v_weighted', v_v_weighted::text, true);
end;
$$;

-- Helper: run one 5-question scenario under an isolated student user.
-- p_outcomes: array of 5 text values in ('correct', 'wrong', 'blank') ordered by aq.sort_order.
create function pg_temp.run_reconcile_scenario(
  p_student_idx integer,
  p_exam_id uuid,
  p_version_id uuid,
  p_outcomes text[]
)
returns uuid
language plpgsql
as $$
declare
  v_uid uuid := ('00000000-0000-4000-8000-00000040390' || p_student_idx)::uuid;
  v_aid uuid;
  v_items jsonb;
begin
  perform set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', v_uid)::text, true);
  execute 'set local role authenticated';
  select attempt_id into v_aid from api.start_attempt(p_exam_id, 'EXAM', p_version_id);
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
        order by qo.id
        limit 1
      ) as wrong_id
    from core.attempt_questions aq
    join private.question_answer_keys k on k.question_version_id = aq.question_version_id
    where aq.attempt_id = v_aid
  ) p;

  execute 'set local role authenticated';
  perform api.save_attempt_answers(v_aid, 0, v_items, 't0403-save-' || p_student_idx, repeat('a', 64));
  perform api.submit_attempt(v_aid, 't0403-sub-' || p_student_idx, repeat('b', 64));
  execute 'reset role';
  return v_aid;
end;
$$;

-- Scenario 1: mixed_2c_2w_1b (vi=correct, en=wrong, math=correct+wrong, sci=blank -> 20/50)
select pg_temp.run_reconcile_scenario(
  1,
  current_setting('test.e_uniform')::uuid,
  current_setting('test.v_uniform')::uuid,
  array['correct', 'wrong', 'correct', 'wrong', 'blank']
);

select results_eq(
  $$select s.code, st.total_answered, st.total_correct, st.total_wrong, st.total_blank, st.accuracy
    from core.student_subject_stats st
    join core.subjects s on s.id = st.subject_id
    where st.user_id = '00000000-0000-4000-8000-000000403901'
    order by s.code$$,
  $$values
    ('en'::text, 1, 0, 1, 0, 0.00::numeric(5,2)),
    ('math'::text, 2, 1, 1, 0, 50.00::numeric(5,2)),
    ('sci'::text, 0, 0, 0, 1, null::numeric(5,2)),
    ('vi'::text, 1, 1, 0, 0, 100.00::numeric(5,2))$$,
  'mixed_2c_2w_1b SQL per-subject accuracy matches hand-calculated T038/subject-accuracy expectations'
);

select ok(
  (
    select sum(st.total_correct) = d.correct_count
      and sum(st.total_wrong) = d.wrong_count
      and sum(st.total_blank) = d.blank_count
      and sum(st.total_answered) = d.questions_answered
      and a.raw_score = 20.00
      and a.max_score = 50.00
    from core.student_subject_stats st
    join core.daily_learning_stats d on d.user_id = st.user_id
    join core.attempts a on a.user_id = st.user_id
    where st.user_id = '00000000-0000-4000-8000-000000403901'
    group by d.correct_count, d.wrong_count, d.blank_count, d.questions_answered, a.raw_score, a.max_score
  ),
  'mixed_2c_2w_1b sums across subjects reconcile with daily stats and attempt raw/max score'
);

-- Scenario 2: all_correct (5/0/0 -> 50/50)
select pg_temp.run_reconcile_scenario(
  2,
  current_setting('test.e_uniform')::uuid,
  current_setting('test.v_uniform')::uuid,
  array['correct', 'correct', 'correct', 'correct', 'correct']
);

select ok(
  (
    select sum(st.total_correct) = 5
      and sum(st.total_wrong) = 0
      and sum(st.total_blank) = 0
      and bool_and(st.accuracy is not distinct from 100.00)
      and a.raw_score = 50.00
      and a.max_score = 50.00
    from core.student_subject_stats st
    join core.attempts a on a.user_id = st.user_id
    where st.user_id = '00000000-0000-4000-8000-000000403902'
    group by a.raw_score, a.max_score
  ),
  'all_correct reconciles to 5/0/0, 100% per subject, and 50.00/50.00'
);

-- Scenario 3: all_wrong (0/5/0 -> 0/50, accuracy 0.00 not NULL)
select pg_temp.run_reconcile_scenario(
  3,
  current_setting('test.e_uniform')::uuid,
  current_setting('test.v_uniform')::uuid,
  array['wrong', 'wrong', 'wrong', 'wrong', 'wrong']
);

select ok(
  (
    select sum(st.total_correct) = 0
      and sum(st.total_wrong) = 5
      and sum(st.total_blank) = 0
      and bool_and(st.accuracy is not distinct from 0.00)
      and a.raw_score = 0.00
      and a.max_score = 50.00
    from core.student_subject_stats st
    join core.attempts a on a.user_id = st.user_id
    where st.user_id = '00000000-0000-4000-8000-000000403903'
    group by a.raw_score, a.max_score
  ),
  'all_wrong reconciles to 0/5/0, 0.00% per subject (distinct from blank NULL), and 0.00/50.00'
);

-- Scenario 4: all_blank (0/0/5 -> 0/50, accuracy NULL on every subject)
select pg_temp.run_reconcile_scenario(
  4,
  current_setting('test.e_uniform')::uuid,
  current_setting('test.v_uniform')::uuid,
  array['blank', 'blank', 'blank', 'blank', 'blank']
);

select ok(
  (
    select sum(st.total_correct) = 0
      and sum(st.total_wrong) = 0
      and sum(st.total_blank) = 5
      and sum(st.total_answered) = 0
      and bool_and(st.accuracy is null)
      and a.raw_score = 0.00
      and a.max_score = 50.00
    from core.student_subject_stats st
    join core.attempts a on a.user_id = st.user_id
    where st.user_id = '00000000-0000-4000-8000-000000403904'
    group by a.raw_score, a.max_score
  ),
  'all_blank reconciles to 0/0/5, NULL accuracy per subject, and 0.00/50.00'
);

-- Scenario 5: weighted_mixed (Q1=10 OK, Q2=15 WRONG, Q3=20 OK, Q4=12.5 BLANK, Q5=7.5 OK -> 37.50/65.00)
select pg_temp.run_reconcile_scenario(
  5,
  current_setting('test.e_weighted')::uuid,
  current_setting('test.v_weighted')::uuid,
  array['correct', 'wrong', 'correct', 'blank', 'correct']
);

select results_eq(
  $$select s.code, st.total_answered, st.total_correct, st.total_wrong, st.total_blank, st.accuracy
    from core.student_subject_stats st
    join core.subjects s on s.id = st.subject_id
    where st.user_id = '00000000-0000-4000-8000-000000403905'
    order by s.code$$,
  $$values
    ('en'::text, 1, 0, 1, 0, 0.00::numeric(5,2)),
    ('math'::text, 1, 1, 0, 1, 100.00::numeric(5,2)),
    ('sci'::text, 1, 1, 0, 0, 100.00::numeric(5,2)),
    ('vi'::text, 1, 1, 0, 0, 100.00::numeric(5,2))$$,
  'weighted_mixed per-subject stats match hand-calculated T038/subject-accuracy expectations'
);

select ok(
  (
    select a.raw_score = 37.50
      and a.max_score = 65.00
      and d.questions_answered = 4
      and d.correct_count = 3
      and d.wrong_count = 1
      and d.blank_count = 1
    from core.attempts a
    join core.daily_learning_stats d on d.user_id = a.user_id
    where a.user_id = '00000000-0000-4000-8000-000000403905'
  ),
  'weighted_mixed raw_score 37.50/65.00 reconciles with daily counts (3/1/1)'
);

-- Verify blank never inflates wrong_count across all 5 scenarios in daily_learning_stats.
select is(
  (
    select count(*)::integer
    from core.daily_learning_stats
    where user_id::text like '00000000-0000-4000-8000-00000040390%'
      and correct_count + wrong_count + blank_count = 5
      and correct_count + wrong_count = questions_answered
  ),
  5,
  'All 5 T038 scenarios satisfy correct + wrong + blank = 5 and correct + wrong = questions_answered'
);

-- Verify sum of per-subject totals matches daily_learning_stats for every student.
select is(
  (
    select count(*)::integer
    from (
      select
        st.user_id,
        sum(st.total_answered) as sa,
        sum(st.total_correct) as sc,
        sum(st.total_wrong) as sw,
        sum(st.total_blank) as sb
      from core.student_subject_stats st
      where st.user_id::text like '00000000-0000-4000-8000-00000040390%'
      group by st.user_id
    ) agg
    join core.daily_learning_stats d on d.user_id = agg.user_id
    where agg.sa = d.questions_answered
      and agg.sc = d.correct_count
      and agg.sw = d.wrong_count
      and agg.sb = d.blank_count
  ),
  5,
  'Subject stats sum identically to daily_learning_stats across all 5 scenarios'
);

-- Verify overall all_blank attempt has 0 raw_score without marking any question wrong.
select is(
  (
    select count(*)::integer
    from core.attempt_answers aa
    join core.attempt_questions aq on aq.id = aa.attempt_question_id
    join core.attempts a on a.id = aq.attempt_id
    where a.user_id = '00000000-0000-4000-8000-000000403904'
      and aa.selected_option_id is null
      and aa.is_correct is false
      and aa.awarded_points = 0.00
  ),
  5,
  'all_blank attempt stores 5 NULL selected_option_id rows with 0.00 awarded_points'
);

reset role;
reset request.jwt.claims;

select * from finish();
rollback;
