-- T037.2: Verify per-question `is_correct` and `awarded_points` persistence in
-- `core.attempt_answers` (keeping wrong vs blank distinct and preserving user
-- fields), column-level privilege boundaries, and replay isolation without
-- dependency on live `private.question_answer_keys`.
begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(8);

-- 1. Privilege boundaries on attempt_grader and attempt_payload_reader.
select ok(
  has_column_privilege('attempt_grader', 'core.attempt_answers', 'is_correct', 'UPDATE')
    and has_column_privilege('attempt_grader', 'core.attempt_answers', 'awarded_points', 'UPDATE')
    and not has_column_privilege('attempt_grader', 'core.attempt_answers', 'selected_option_id', 'UPDATE')
    and not has_column_privilege('attempt_grader', 'core.attempt_answers', 'is_marked', 'UPDATE')
    and not has_column_privilege('attempt_grader', 'core.attempt_answers', 'time_spent_seconds', 'UPDATE')
    and not has_column_privilege('attempt_grader', 'core.attempt_answers', 'answered_at', 'UPDATE')
    and not has_table_privilege('attempt_grader', 'core.attempt_answers', 'DELETE')
    and not has_column_privilege('attempt_payload_reader', 'core.attempt_answers', 'is_correct', 'SELECT')
    and not has_column_privilege('attempt_payload_reader', 'core.attempt_answers', 'awarded_points', 'SELECT'),
  'attempt_grader can UPDATE only (is_correct, awarded_points) and attempt_payload_reader cannot read grading flags'
);

-- Create a 4-question practice fixture (1.00 pt each):
--   Q1: correct, is_marked=true, time_spent_seconds=12 -> is_correct=true, awarded_points=1.00
--   Q2: wrong, is_marked=false, time_spent_seconds=25  -> is_correct=false, awarded_points=0.00, selected_option_id IS NOT NULL
--   Q3: marked blank (selected_option_id=null, is_marked=true, time_spent_seconds=8) -> is_correct=false, awarded_points=0.00, selected_option_id IS NULL, is_marked=true
--   Q4: untouched (no prior row) -> inserted with selected_option_id=null, is_correct=false, awarded_points=0.00, is_marked=false, time_spent_seconds=0, answered_at=null
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000001"}';

do $$
declare
  v_seed_attempt_id uuid;
begin
  select attempt_id into v_seed_attempt_id
  from api.start_attempt('00000000-0000-4000-8000-000000310001', 'EXAM', null);
  perform set_config('test.seed_attempt_id', v_seed_attempt_id::text, true);
end;
$$;

reset role;
reset request.jwt.claims;

do $$
declare
  v_attempt_id uuid;
  v_aq1 uuid;
  v_aq2 uuid;
  v_aq3 uuid;
  v_opt1_right uuid;
  v_opt2_wrong uuid;
begin
  insert into core.attempts (user_id, mode, status, started_at, expires_at, max_score)
  values ('00000000-0000-4000-8000-000000000001', 'TOPIC_PRACTICE', 'IN_PROGRESS', now() - interval '5 minutes', now() + interval '25 minutes', 4.00)
  returning id into v_attempt_id;

  insert into core.attempt_questions (attempt_id, question_version_id, sort_order, points, option_order)
  select v_attempt_id, aq.question_version_id, row_number() over (order by aq.sort_order), 1.00, aq.option_order
  from core.attempt_questions aq
  where aq.attempt_id = current_setting('test.seed_attempt_id')::uuid
  order by aq.sort_order
  limit 4;

  select aq.id, qak.correct_option_id into v_aq1, v_opt1_right
  from core.attempt_questions aq
  join private.question_answer_keys qak on qak.question_version_id = aq.question_version_id
  where aq.attempt_id = v_attempt_id and aq.sort_order = 1;

  select aq.id, qo.id into v_aq2, v_opt2_wrong
  from core.attempt_questions aq
  join private.question_answer_keys qak on qak.question_version_id = aq.question_version_id
  join core.question_options qo on qo.question_version_id = aq.question_version_id and qo.id <> qak.correct_option_id
  where aq.attempt_id = v_attempt_id and aq.sort_order = 2
  order by qo.id
  limit 1;

  select aq.id into v_aq3
  from core.attempt_questions aq
  where aq.attempt_id = v_attempt_id and aq.sort_order = 3;

  insert into core.attempt_answers (attempt_question_id, selected_option_id, is_marked, time_spent_seconds, answered_at)
  values
    (v_aq1, v_opt1_right, true, 12, '2026-12-30T08:01:00Z'),
    (v_aq2, v_opt2_wrong, false, 25, '2026-12-30T08:02:00Z'),
    (v_aq3, null, true, 8, null);

  perform set_config('test.attempt_id', v_attempt_id::text, true);
  perform set_config('test.opt1_right', v_opt1_right::text, true);
  perform set_config('test.opt2_wrong', v_opt2_wrong::text, true);
end;
$$;

-- 2. Submit with null mutation_id returns hand-calculated 1.00 / 4.00 (1 right, 1 wrong, 2 blank).
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000001"}';

select results_eq(
  $$select status, raw_score, max_score, correct_count, wrong_count, blank_count, is_replay
    from api.submit_attempt(current_setting('test.attempt_id')::uuid, null, null)$$,
  $$values ('GRADED'::text, 1.00::numeric(8,2), 4.00::numeric(8,2), 1, 1, 2, false)$$,
  'submit_attempt returns 1.00 / 4.00 (1 right, 1 wrong, 2 blank)'
);

reset role;
reset request.jwt.claims;

-- 3-6. Verify every row in core.attempt_answers matches expected values & preserves user fields.
select results_eq(
  $$select aa.selected_option_id, aa.is_correct, aa.awarded_points, aa.is_marked, aa.time_spent_seconds, aa.answered_at
    from core.attempt_answers aa join core.attempt_questions aq on aq.id = aa.attempt_question_id
    where aq.attempt_id = current_setting('test.attempt_id')::uuid and aq.sort_order = 1$$,
  $$values (current_setting('test.opt1_right')::uuid, true, 1.00::numeric(6,2), true, 12, '2026-12-30T08:01:00Z'::timestamptz)$$,
  'Q1 right answer keeps user fields and records is_correct=true, awarded_points=1.00'
);

select results_eq(
  $$select aa.selected_option_id, aa.is_correct, aa.awarded_points, aa.is_marked, aa.time_spent_seconds, aa.answered_at
    from core.attempt_answers aa join core.attempt_questions aq on aq.id = aa.attempt_question_id
    where aq.attempt_id = current_setting('test.attempt_id')::uuid and aq.sort_order = 2$$,
  $$values (current_setting('test.opt2_wrong')::uuid, false, 0.00::numeric(6,2), false, 25, '2026-12-30T08:02:00Z'::timestamptz)$$,
  'Q2 wrong answer keeps selected_option_id non-null and records is_correct=false, awarded_points=0.00'
);

select results_eq(
  $$select aa.selected_option_id, aa.is_correct, aa.awarded_points, aa.is_marked, aa.time_spent_seconds, aa.answered_at
    from core.attempt_answers aa join core.attempt_questions aq on aq.id = aa.attempt_question_id
    where aq.attempt_id = current_setting('test.attempt_id')::uuid and aq.sort_order = 3$$,
  $$values (null::uuid, false, 0.00::numeric(6,2), true, 8, null::timestamptz)$$,
  'Q3 marked-blank row keeps selected_option_id=null and is_marked=true while recording is_correct=false, awarded_points=0.00'
);

select results_eq(
  $$select aa.selected_option_id, aa.is_correct, aa.awarded_points, aa.is_marked, aa.time_spent_seconds, aa.answered_at
    from core.attempt_answers aa join core.attempt_questions aq on aq.id = aa.attempt_question_id
    where aq.attempt_id = current_setting('test.attempt_id')::uuid and aq.sort_order = 4$$,
  $$values (null::uuid, false, 0.00::numeric(6,2), false, 0, null::timestamptz)$$,
  'Q4 untouched question is inserted as blank (selected_option_id=null, is_correct=false, awarded_points=0.00)'
);

-- 7. Sum of awarded_points equals raw_score and every snapshot question has an attempt_answers row.
select ok(
  (select sum(aa.awarded_points) from core.attempt_answers aa join core.attempt_questions aq on aq.id = aa.attempt_question_id where aq.attempt_id = current_setting('test.attempt_id')::uuid)
    = (select raw_score from core.attempts where id = current_setting('test.attempt_id')::uuid)
  and (select count(*) from core.attempt_answers aa join core.attempt_questions aq on aq.id = aa.attempt_question_id where aq.attempt_id = current_setting('test.attempt_id')::uuid)
    = (select count(*) from core.attempt_questions where attempt_id = current_setting('test.attempt_id')::uuid),
  'sum(awarded_points) matches raw_score and every attempt_question has one attempt_answers row'
);

-- 8. Post-grading replay with null mutation_id derives frozen counts from attempt_answers (zero dependency on live keys).
alter table private.question_answer_keys disable trigger user;
delete from private.question_answer_keys
where question_version_id in (
  select question_version_id from core.attempt_questions
  where attempt_id = current_setting('test.attempt_id')::uuid
);
alter table private.question_answer_keys enable trigger user;

set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000001"}';

select results_eq(
  $$select status, raw_score, max_score, correct_count, wrong_count, blank_count, is_replay
    from api.submit_attempt(current_setting('test.attempt_id')::uuid, null, null)$$,
  $$values ('GRADED'::text, 1.00::numeric(8,2), 4.00::numeric(8,2), 1, 1, 2, true)$$,
  'post-grading replay reads frozen counts from attempt_answers even if live keys were removed'
);

reset role;
select * from finish();
rollback;
