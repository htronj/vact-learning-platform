-- T038.2: Verify `api.start_attempt` -> `api.save_attempt_answers` ->
-- `api.submit_attempt` matches the hand-calculated 5-question uniform exam
-- (`UNIFORM_FIVE_QUESTION_EXAM`, 5 x 10.00 = 50.00) across all 4 scenarios:
--   - mixed_2c_2w_1b: 20.00 / 50.00 (2 correct, 2 wrong, 1 blank)
--   - all_correct:    50.00 / 50.00 (5 correct, 0 wrong, 0 blank)
--   - all_wrong:       0.00 / 50.00 (0 correct, 5 wrong, 0 blank)
--   - all_blank:       0.00 / 50.00 (0 correct, 0 wrong, 5 blank)
-- Expected values are hardcoded literals from docs/T038.1-Bang-diem-mau-tinh-tay.md.
begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(12);

do $$
declare
  v_math_subject_id uuid;
  v_teacher_id uuid := '00000000-0000-4000-8000-000000000003';
  v_exam_id uuid := '00000000-0000-4000-8000-000000382001';
  v_version_id uuid := '00000000-0000-4000-8000-000000382101';
  v_section_id uuid := '00000000-0000-4000-8000-000000382201';
begin
  select id into v_math_subject_id from core.subjects where code = 'math';

  insert into core.exams (id, title, description, exam_type, created_by, status)
  values (v_exam_id, 'T038.2 Uniform 5Q Fixture', '5 x 10.00 pts', 'full_mock', v_teacher_id, 'draft');

  insert into core.exam_versions (id, exam_id, version_no, version_status, duration_minutes, scoring_method, published_at)
  values (v_version_id, v_exam_id, 1, 'draft', 15, 'vact_standard', null);

  insert into core.exam_sections (id, exam_version_id, subject_id, title, sort_order)
  values (v_section_id, v_version_id, v_math_subject_id, 'Toán học', 1);

  -- Pin 5 distinct published math question versions from the seeded bank (10.00 pts each).
  insert into core.exam_questions (exam_section_id, question_version_id, points, sort_order)
  select v_section_id, picked.qv_id, 10.00, picked.rn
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
  where id = v_version_id;

  update core.exams
  set status = 'published'
  where id = v_exam_id;
end;
$$;

-- Helper: run one scenario as Student 1 and store resulting attempt_id in a config setting.
create function pg_temp.run_scenario(
  p_setting_name text,
  p_pattern text[] -- array[5] of 'correct' | 'wrong' | 'blank'
)
returns void
language plpgsql
as $$
declare
  v_exam_id uuid := '00000000-0000-4000-8000-000000382001';
  v_attempt_id uuid;
  v_items jsonb;
begin
  perform set_config('request.jwt.claims', '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000001"}', true);
  execute 'set local role authenticated';

  select attempt_id into v_attempt_id
  from api.start_attempt(v_exam_id, 'EXAM', null);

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
    repeat('a', 64)
  );
  execute 'reset role';

  perform set_config(p_setting_name, v_attempt_id::text, true);
end;
$$;

-- Scenario 1: mixed_2c_2w_1b -> 20.00 / 50.00 (2 correct, 2 wrong, 1 blank)
select pg_temp.run_scenario('test.a_mixed', array['correct', 'wrong', 'correct', 'wrong', 'blank']);

set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000001"}';

select results_eq(
  $$select status, raw_score, max_score, correct_count, wrong_count, blank_count, is_replay
    from api.submit_attempt(current_setting('test.a_mixed')::uuid, 't0382-mixed', repeat('1', 64))$$,
  $$values ('GRADED'::text, 20.00::numeric(8,2), 50.00::numeric(8,2), 2, 2, 1, false)$$,
  'mixed_2c_2w_1b submit_attempt matches hand-calculated 20.00 / 50.00 (2/2/1)'
);

reset role;
reset request.jwt.claims;

select results_eq(
  $$select aq.sort_order, (aa.selected_option_id is not null), aa.is_correct, aa.awarded_points
    from core.attempt_questions aq
    join core.attempt_answers aa on aa.attempt_question_id = aq.id
    where aq.attempt_id = current_setting('test.a_mixed')::uuid
    order by aq.sort_order$$,
  $$values
    (1, true,  true,  10.00::numeric(6,2)),
    (2, true,  false,  0.00::numeric(6,2)),
    (3, true,  true,  10.00::numeric(6,2)),
    (4, true,  false,  0.00::numeric(6,2)),
    (5, false, false,  0.00::numeric(6,2))$$,
  'mixed_2c_2w_1b persists exact per-question selected/is_correct/awarded_points keeping wrong vs blank distinct'
);

select results_eq(
  $$select status, raw_score, max_score from core.attempts where id = current_setting('test.a_mixed')::uuid$$,
  $$values ('GRADED'::text, 20.00::numeric(8,2), 50.00::numeric(8,2))$$,
  'mixed_2c_2w_1b core.attempts row stores 20.00 / 50.00'
);

-- Scenario 2: all_correct -> 50.00 / 50.00 (5/0/0)
select pg_temp.run_scenario('test.a_all_correct', array['correct', 'correct', 'correct', 'correct', 'correct']);

set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000001"}';

select results_eq(
  $$select status, raw_score, max_score, correct_count, wrong_count, blank_count, is_replay
    from api.submit_attempt(current_setting('test.a_all_correct')::uuid, 't0382-all-correct', repeat('2', 64))$$,
  $$values ('GRADED'::text, 50.00::numeric(8,2), 50.00::numeric(8,2), 5, 0, 0, false)$$,
  'all_correct submit_attempt matches hand-calculated 50.00 / 50.00 (5/0/0)'
);

reset role;
reset request.jwt.claims;

select results_eq(
  $$select aq.sort_order, (aa.selected_option_id is not null), aa.is_correct, aa.awarded_points
    from core.attempt_questions aq
    join core.attempt_answers aa on aa.attempt_question_id = aq.id
    where aq.attempt_id = current_setting('test.a_all_correct')::uuid
    order by aq.sort_order$$,
  $$values
    (1, true, true, 10.00::numeric(6,2)),
    (2, true, true, 10.00::numeric(6,2)),
    (3, true, true, 10.00::numeric(6,2)),
    (4, true, true, 10.00::numeric(6,2)),
    (5, true, true, 10.00::numeric(6,2))$$,
  'all_correct persists 5 correct rows at 10.00 each'
);

select results_eq(
  $$select status, raw_score, max_score from core.attempts where id = current_setting('test.a_all_correct')::uuid$$,
  $$values ('GRADED'::text, 50.00::numeric(8,2), 50.00::numeric(8,2))$$,
  'all_correct core.attempts row stores 50.00 / 50.00'
);

-- Scenario 3: all_wrong -> 0.00 / 50.00 (0/5/0)
select pg_temp.run_scenario('test.a_all_wrong', array['wrong', 'wrong', 'wrong', 'wrong', 'wrong']);

set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000001"}';

select results_eq(
  $$select status, raw_score, max_score, correct_count, wrong_count, blank_count, is_replay
    from api.submit_attempt(current_setting('test.a_all_wrong')::uuid, 't0382-all-wrong', repeat('3', 64))$$,
  $$values ('GRADED'::text, 0.00::numeric(8,2), 50.00::numeric(8,2), 0, 5, 0, false)$$,
  'all_wrong submit_attempt matches hand-calculated 0.00 / 50.00 (0/5/0)'
);

reset role;
reset request.jwt.claims;

select results_eq(
  $$select aq.sort_order, (aa.selected_option_id is not null), aa.is_correct, aa.awarded_points
    from core.attempt_questions aq
    join core.attempt_answers aa on aa.attempt_question_id = aq.id
    where aq.attempt_id = current_setting('test.a_all_wrong')::uuid
    order by aq.sort_order$$,
  $$values
    (1, true, false, 0.00::numeric(6,2)),
    (2, true, false, 0.00::numeric(6,2)),
    (3, true, false, 0.00::numeric(6,2)),
    (4, true, false, 0.00::numeric(6,2)),
    (5, true, false, 0.00::numeric(6,2))$$,
  'all_wrong persists 5 wrong rows with non-null selected_option_id and 0.00 points'
);

select results_eq(
  $$select status, raw_score, max_score from core.attempts where id = current_setting('test.a_all_wrong')::uuid$$,
  $$values ('GRADED'::text, 0.00::numeric(8,2), 50.00::numeric(8,2))$$,
  'all_wrong core.attempts row stores 0.00 / 50.00'
);

-- Scenario 4: all_blank -> 0.00 / 50.00 (0/0/5)
select pg_temp.run_scenario('test.a_all_blank', array['blank', 'blank', 'blank', 'blank', 'blank']);

set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000001"}';

select results_eq(
  $$select status, raw_score, max_score, correct_count, wrong_count, blank_count, is_replay
    from api.submit_attempt(current_setting('test.a_all_blank')::uuid, 't0382-all-blank', repeat('4', 64))$$,
  $$values ('GRADED'::text, 0.00::numeric(8,2), 50.00::numeric(8,2), 0, 0, 5, false)$$,
  'all_blank submit_attempt matches hand-calculated 0.00 / 50.00 (0/0/5)'
);

reset role;
reset request.jwt.claims;

select results_eq(
  $$select aq.sort_order, (aa.selected_option_id is not null), aa.is_correct, aa.awarded_points
    from core.attempt_questions aq
    join core.attempt_answers aa on aa.attempt_question_id = aq.id
    where aq.attempt_id = current_setting('test.a_all_blank')::uuid
    order by aq.sort_order$$,
  $$values
    (1, false, false, 0.00::numeric(6,2)),
    (2, false, false, 0.00::numeric(6,2)),
    (3, false, false, 0.00::numeric(6,2)),
    (4, false, false, 0.00::numeric(6,2)),
    (5, false, false, 0.00::numeric(6,2))$$,
  'all_blank persists 5 blank rows with null selected_option_id and 0.00 points'
);

select results_eq(
  $$select status, raw_score, max_score from core.attempts where id = current_setting('test.a_all_blank')::uuid$$,
  $$values ('GRADED'::text, 0.00::numeric(8,2), 50.00::numeric(8,2))$$,
  'all_blank core.attempts row stores 0.00 / 50.00'
);

select * from finish();
rollback;
