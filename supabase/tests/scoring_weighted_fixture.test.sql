-- T038.3: Verify weighted-point exam scoring (`[10.00, 15.00, 20.00, 12.50, 7.50]`
-- -> `max_score = 65.00`) across real `api.start_attempt` -> `api.save_attempt_answers`
-- -> `api.submit_attempt`, plus snapshot weight immutability when v2 publishes
-- with different weights (`[1.00, 1.00, 1.00, 1.00, 1.00]`).
-- Expected values are hardcoded literals from docs/T038.1-Bang-diem-mau-tinh-tay.md.
begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(9);

do $$
declare
  v_math_subject_id uuid;
  v_teacher_id uuid := '00000000-0000-4000-8000-000000000003';
  v_exam_id uuid := '00000000-0000-4000-8000-000000383001';
  v_v1_id uuid := '00000000-0000-4000-8000-000000383101';
  v_v1_sec_id uuid := '00000000-0000-4000-8000-000000383201';
  v_weights numeric(6,2)[] := array[10.00, 15.00, 20.00, 12.50, 7.50];
begin
  select id into v_math_subject_id from core.subjects where code = 'math';

  insert into core.exams (id, title, description, exam_type, created_by, status)
  values (v_exam_id, 'T038.3 Weighted 5Q Fixture', '10/15/20/12.5/7.5 = 65.00', 'full_mock', v_teacher_id, 'draft');

  insert into core.exam_versions (id, exam_id, version_no, version_status, duration_minutes, scoring_method, published_at)
  values (v_v1_id, v_exam_id, 1, 'draft', 15, 'vact_standard', null);

  insert into core.exam_sections (id, exam_version_id, subject_id, title, sort_order)
  values (v_v1_sec_id, v_v1_id, v_math_subject_id, 'Toán học', 1);

  insert into core.exam_questions (exam_section_id, question_version_id, points, sort_order)
  select v_v1_sec_id, picked.qv_id, v_weights[picked.rn], picked.rn
  from (
    select qv.id as qv_id, row_number() over (order by qv.id) as rn
    from core.question_versions qv
    join core.questions q on q.id = qv.question_id
    where qv.subject_id = v_math_subject_id
      and qv.version_status = 'published'
      and q.status = 'published'
      and exists (
        select 1 from private.question_answer_keys qak
        where qak.question_version_id = qv.id
      )
    order by qv.id
    limit 5
  ) picked;

  update core.exam_versions
  set version_status = 'published', published_at = now()
  where id = v_v1_id;

  update core.exams
  set status = 'published'
  where id = v_exam_id;
end;
$$;

create function pg_temp.run_weighted_scenario(
  p_setting_name text,
  p_version_id uuid,
  p_pattern text[]
)
returns void
language plpgsql
as $$
declare
  v_exam_id uuid := '00000000-0000-4000-8000-000000383001';
  v_attempt_id uuid;
  v_items jsonb;
begin
  perform set_config('request.jwt.claims', '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000001"}', true);
  execute 'set local role authenticated';

  select attempt_id into v_attempt_id
  from api.start_attempt(v_exam_id, 'EXAM', p_version_id);

  execute 'reset role';

  select pg_catalog.jsonb_agg(
    pg_catalog.jsonb_build_object(
      'attempt_question_id', picked.aq_id,
      'selected_option_id', case p_pattern[picked.rn]
        when 'correct' then picked.correct_option_id
        when 'wrong' then picked.wrong_option_id
        else null
      end,
      'is_marked', false
    )
    order by picked.rn
  )
  into v_items
  from (
    select
      aq.id as aq_id,
      aq.sort_order as rn,
      qak.correct_option_id,
      (
        select qo.id
        from core.question_options qo
        where qo.question_version_id = aq.question_version_id
          and qo.id <> qak.correct_option_id
        order by qo.id
        limit 1
      ) as wrong_option_id
    from core.attempt_questions aq
    join private.question_answer_keys qak on qak.question_version_id = aq.question_version_id
    where aq.attempt_id = v_attempt_id
  ) picked;

  execute 'set local role authenticated';
  perform api.save_attempt_answers(
    v_attempt_id,
    0,
    v_items,
    p_setting_name || '-save',
    repeat('b', 64)
  );
  execute 'reset role';

  perform set_config(p_setting_name, v_attempt_id::text, true);
end;
$$;

-- Start an in-progress v1 attempt BEFORE publishing v2 to test snapshot immutability.
select pg_temp.run_weighted_scenario(
  'test.a_v1_in_progress',
  '00000000-0000-4000-8000-000000383101'::uuid,
  array['correct', 'wrong', 'correct', 'blank', 'correct']
);

-- Scenario 1: weighted_mixed -> 37.50 / 65.00 (3/1/1)
select pg_temp.run_weighted_scenario(
  'test.a_weighted_mixed',
  '00000000-0000-4000-8000-000000383101'::uuid,
  array['correct', 'wrong', 'correct', 'blank', 'correct']
);

set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000001"}';

select results_eq(
  $$select status, raw_score, max_score, correct_count, wrong_count, blank_count, is_replay
    from api.submit_attempt(current_setting('test.a_weighted_mixed')::uuid, 't0383-mixed', repeat('1', 64))$$,
  $$values ('GRADED'::text, 37.50::numeric(8,2), 65.00::numeric(8,2), 3, 1, 1, false)$$,
  'weighted_mixed submit_attempt matches hand-calculated 37.50 / 65.00 (3/1/1)'
);

reset role;
reset request.jwt.claims;

select results_eq(
  $$select aq.sort_order, aq.points, aa.is_correct, aa.awarded_points
    from core.attempt_questions aq
    join core.attempt_answers aa on aa.attempt_question_id = aq.id
    where aq.attempt_id = current_setting('test.a_weighted_mixed')::uuid
    order by aq.sort_order$$,
  $$values
    (1, 10.00::numeric(6,2), true,  10.00::numeric(6,2)),
    (2, 15.00::numeric(6,2), false,  0.00::numeric(6,2)),
    (3, 20.00::numeric(6,2), true,  20.00::numeric(6,2)),
    (4, 12.50::numeric(6,2), false,  0.00::numeric(6,2)),
    (5,  7.50::numeric(6,2), true,   7.50::numeric(6,2))$$,
  'weighted_mixed persists exact per-question points and awarded_points'
);

-- Scenario 2: weighted_decimal_edges -> 27.50 / 65.00 (2/2/1)
select pg_temp.run_weighted_scenario(
  'test.a_weighted_decimal',
  '00000000-0000-4000-8000-000000383101'::uuid,
  array['wrong', 'correct', 'wrong', 'correct', 'blank']
);

set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000001"}';

select results_eq(
  $$select status, raw_score, max_score, correct_count, wrong_count, blank_count, is_replay
    from api.submit_attempt(current_setting('test.a_weighted_decimal')::uuid, 't0383-decimal', repeat('2', 64))$$,
  $$values ('GRADED'::text, 27.50::numeric(8,2), 65.00::numeric(8,2), 2, 2, 1, false)$$,
  'weighted_decimal_edges submit_attempt matches hand-calculated 27.50 / 65.00 (2/2/1)'
);

reset role;
reset request.jwt.claims;

select results_eq(
  $$select aq.sort_order, aq.points, (aa.selected_option_id is not null), aa.is_correct, aa.awarded_points
    from core.attempt_questions aq
    join core.attempt_answers aa on aa.attempt_question_id = aq.id
    where aq.attempt_id = current_setting('test.a_weighted_decimal')::uuid
    order by aq.sort_order$$,
  $$values
    (1, 10.00::numeric(6,2), true,  false,  0.00::numeric(6,2)),
    (2, 15.00::numeric(6,2), true,  true,  15.00::numeric(6,2)),
    (3, 20.00::numeric(6,2), true,  false,  0.00::numeric(6,2)),
    (4, 12.50::numeric(6,2), true,  true,  12.50::numeric(6,2)),
    (5,  7.50::numeric(6,2), false, false,  0.00::numeric(6,2))$$,
  'weighted_decimal_edges persists exact per-question awarded_points with decimal weights'
);

-- Publish v2 of the same exam with uniform 1.00-point weights (max_score = 5.00).
do $$
declare
  v_math_subject_id uuid;
  v_exam_id uuid := '00000000-0000-4000-8000-000000383001';
  v_v2_id uuid := '00000000-0000-4000-8000-000000383102';
  v_v2_sec_id uuid := '00000000-0000-4000-8000-000000383202';
begin
  select id into v_math_subject_id from core.subjects where code = 'math';

  insert into core.exam_versions (id, exam_id, version_no, version_status, duration_minutes, scoring_method, published_at)
  values (v_v2_id, v_exam_id, 2, 'draft', 15, 'topic_unit', null);

  insert into core.exam_sections (id, exam_version_id, subject_id, title, sort_order)
  values (v_v2_sec_id, v_v2_id, v_math_subject_id, 'Toán học', 1);

  insert into core.exam_questions (exam_section_id, question_version_id, points, sort_order)
  select v_v2_sec_id, picked.qv_id, 1.00, picked.rn
  from (
    select qv.id as qv_id, row_number() over (order by qv.id) as rn
    from core.question_versions qv
    join core.questions q on q.id = qv.question_id
    where qv.subject_id = v_math_subject_id
      and qv.version_status = 'published'
      and q.status = 'published'
      and exists (
        select 1 from private.question_answer_keys qak
        where qak.question_version_id = qv.id
      )
    order by qv.id
    limit 5
  ) picked;

  update core.exam_versions
  set version_status = 'published', published_at = now()
  where id = v_v2_id;
end;
$$;

-- Submitting the in-progress v1 attempt after v2 publishes MUST still score 37.50 / 65.00.
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000001"}';

select results_eq(
  $$select status, raw_score, max_score, correct_count, wrong_count, blank_count, is_replay
    from api.submit_attempt(current_setting('test.a_v1_in_progress')::uuid, 't0383-v1-late', repeat('3', 64))$$,
  $$values ('GRADED'::text, 37.50::numeric(8,2), 65.00::numeric(8,2), 3, 1, 1, false)$$,
  'in-progress v1 attempt still grades against snapshotted v1 weights (37.50 / 65.00) after v2 publishes'
);

reset role;
reset request.jwt.claims;

-- Already-graded v1 attempt remains untouched.
select results_eq(
  $$select status, raw_score, max_score from core.attempts where id = current_setting('test.a_weighted_mixed')::uuid$$,
  $$values ('GRADED'::text, 37.50::numeric(8,2), 65.00::numeric(8,2))$$,
  'already-graded weighted_mixed attempt remains 37.50 / 65.00 after v2 publishes'
);

-- v1 snapshot points stay [10, 15, 20, 12.5, 7.5].
select results_eq(
  $$select aq.sort_order, aq.points
    from core.attempt_questions aq
    where aq.attempt_id = current_setting('test.a_v1_in_progress')::uuid
    order by aq.sort_order$$,
  $$values
    (1, 10.00::numeric(6,2)),
    (2, 15.00::numeric(6,2)),
    (3, 20.00::numeric(6,2)),
    (4, 12.50::numeric(6,2)),
    (5,  7.50::numeric(6,2))$$,
  'in-progress v1 snapshot points are unaffected by v2 weights'
);

-- New attempt on v2 uses v2 weights (5.00 max, 3.00 raw for 3 correct).
select pg_temp.run_weighted_scenario(
  'test.a_v2_new',
  '00000000-0000-4000-8000-000000383102'::uuid,
  array['correct', 'wrong', 'correct', 'blank', 'correct']
);

set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000001"}';

select results_eq(
  $$select status, raw_score, max_score, correct_count, wrong_count, blank_count, is_replay
    from api.submit_attempt(current_setting('test.a_v2_new')::uuid, 't0383-v2', repeat('4', 64))$$,
  $$values ('GRADED'::text, 3.00::numeric(8,2), 5.00::numeric(8,2), 3, 1, 1, false)$$,
  'new v2 attempt grades against v2 uniform 1.00 weights (3.00 / 5.00)'
);

reset role;
reset request.jwt.claims;

select is(
  (select coalesce(sum(points), 0)::numeric(8,2) from core.attempt_questions where attempt_id = current_setting('test.a_weighted_mixed')::uuid),
  65.00::numeric(8,2),
  'sum of v1 snapshot question points equals exact 65.00'
);

select * from finish();
rollback;
