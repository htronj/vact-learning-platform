-- T054.1 & T054.3: Verify `api.start_mistake_review_attempt` creates
-- `MISTAKE_REVIEW` attempts with `exam_version_id = NULL`, pins exact released
-- wrong `question_version_id` (V1 stays V1 even after V2 is published), handles
-- deduplication + idempotent `start_key` replay/conflict, rejects unreleased
-- and cross-user questions with `P0002`, enforces least-privilege grants & RLS,
-- and completes full lifecycle through `get_attempt_payload`,
-- `save_attempt_answers`, `submit_attempt` (resolving `student_mistakes` and
-- advancing `review_schedules`), and `get_attempt_review`.
begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(13);

-- 1. Least-privilege grants on mistake_review_writer and RPC.
select ok(
  not has_function_privilege('anon', 'api.start_mistake_review_attempt(uuid[], text, text)', 'EXECUTE')
    and not has_function_privilege('service_role', 'api.start_mistake_review_attempt(uuid[], text, text)', 'EXECUTE')
    and has_function_privilege('authenticated', 'api.start_mistake_review_attempt(uuid[], text, text)', 'EXECUTE')
    and not has_table_privilege('mistake_review_writer', 'core.attempts', 'UPDATE,DELETE')
    and not has_table_privilege('mistake_review_writer', 'core.attempt_questions', 'UPDATE,DELETE')
    and not has_table_privilege('mistake_review_writer', 'core.student_mistakes', 'INSERT,UPDATE,DELETE')
    and not has_table_privilege('mistake_review_writer', 'core.review_schedules', 'SELECT,INSERT,UPDATE,DELETE')
    and not has_table_privilege('mistake_review_writer', 'private.question_answer_keys', 'SELECT,INSERT,UPDATE,DELETE'),
  'mistake_review_writer and start_mistake_review_attempt grants are strictly least-privilege'
);

do $$
declare
  v_math uuid;
  v_teacher uuid := '00000000-0000-4000-8000-000000000003';
  v_s1 uuid := '00000000-0000-4000-8000-000000541001';
  v_s2 uuid := '00000000-0000-4000-8000-000000541002';
  v_student_role uuid;
  v_topic uuid := '00000000-0000-4000-8000-000000541101';
  v_q1 uuid := '00000000-0000-4000-8000-000000541201';
  v_q2 uuid := '00000000-0000-4000-8000-000000541202';
  v_q3 uuid := '00000000-0000-4000-8000-000000541203';
  v_qv1_v1 uuid := '00000000-0000-4000-8000-000000541301';
  v_qv1_v2 uuid := '00000000-0000-4000-8000-000000541311';
  v_qv2 uuid := '00000000-0000-4000-8000-000000541302';
  v_qv3 uuid := '00000000-0000-4000-8000-000000541303';
  v_exam uuid := '00000000-0000-4000-8000-000000541601';
  v_ev uuid := '00000000-0000-4000-8000-000000541701';
  v_exam_unrel uuid := '00000000-0000-4000-8000-000000541602';
  v_ev_unrel uuid := '00000000-0000-4000-8000-000000541702';
  v_sec uuid;
  v_a1 uuid; v_a_unrel uuid;
  v_aq1 uuid; v_aq2 uuid; v_aq3 uuid;
begin
  select id into v_math from core.subjects where code = 'math';
  select id into v_student_role from core.roles where name = 'Student';

  insert into auth.users (id, aud, role, email) values
    (v_s1, 'authenticated', 'authenticated', 't0541-s1@example.test'),
    (v_s2, 'authenticated', 'authenticated', 't0541-s2@example.test');
  insert into core.profiles (user_id, full_name) values
    (v_s1, 'T054.1 Student 1'),
    (v_s2, 'T054.1 Student 2')
  on conflict (user_id) do update set full_name = excluded.full_name;
  insert into core.user_roles (user_id, role_id) values
    (v_s1, v_student_role),
    (v_s2, v_student_role)
  on conflict (user_id, role_id) do nothing;

  insert into core.topics (id, subject_id, name, sort_order, status)
  values (v_topic, v_math, 'T054.1 Topic', 741, 'published');

  insert into core.questions (id, created_by, status) values
    (v_q1, v_teacher, 'draft'),
    (v_q2, v_teacher, 'draft'),
    (v_q3, v_teacher, 'draft');
  insert into core.question_versions (id, question_id, version_no, subject_id, content, difficulty, version_status) values
    (v_qv1_v1, v_q1, 1, v_math, 'Q1 V1 ORIGINAL', 'medium', 'draft'),
    (v_qv2, v_q2, 1, v_math, 'Q2 V1', 'easy', 'draft'),
    (v_qv3, v_q3, 1, v_math, 'Q3 Unreleased', 'hard', 'draft');
  insert into core.question_options (id, question_version_id, content, sort_order) values
    ('00000000-0000-4000-8000-000000541401', v_qv1_v1, 'V1 A', 1),
    ('00000000-0000-4000-8000-000000541402', v_qv1_v1, 'V1 B', 2),
    ('00000000-0000-4000-8000-000000541403', v_qv2, 'A', 1),
    ('00000000-0000-4000-8000-000000541404', v_qv2, 'B', 2),
    ('00000000-0000-4000-8000-000000541405', v_qv3, 'A', 1),
    ('00000000-0000-4000-8000-000000541406', v_qv3, 'B', 2);
  insert into private.question_answer_keys (question_version_id, correct_option_id) values
    (v_qv1_v1, '00000000-0000-4000-8000-000000541401'),
    (v_qv2, '00000000-0000-4000-8000-000000541403'),
    (v_qv3, '00000000-0000-4000-8000-000000541405');
  insert into core.question_topics (question_version_id, topic_id, weight, is_primary) values
    (v_qv1_v1, v_topic, 1, true),
    (v_qv2, v_topic, 1, true),
    (v_qv3, v_topic, 1, true);
  update core.question_versions set version_status = 'published' where id in (v_qv1_v1, v_qv2, v_qv3);
  update core.questions set status = 'published' where id in (v_q1, v_q2, v_q3);

  insert into core.exams (id, title, exam_type, created_by, status) values (v_exam, 'T054.1 Exam', 'full_mock', v_teacher, 'draft');
  insert into core.exam_versions (id, exam_id, version_no, version_status, duration_minutes, scoring_method) values (v_ev, v_exam, 1, 'draft', 30, 'vact_standard');
  insert into core.exam_sections (exam_version_id, subject_id, title, sort_order) values (v_ev, v_math, 'Toán', 1) returning id into v_sec;
  insert into core.exam_questions (exam_section_id, question_version_id, points, sort_order) values (v_sec, v_qv1_v1, 10, 1), (v_sec, v_qv2, 10, 2);
  update core.exam_versions set version_status = 'published', published_at = now() where id = v_ev;
  update core.exams set status = 'published' where id = v_exam;

  insert into core.exams (id, title, exam_type, created_by, status) values (v_exam_unrel, 'T054.1 Unreleased', 'full_mock', v_teacher, 'draft');
  insert into core.exam_versions (id, exam_id, version_no, version_status, duration_minutes, scoring_method, score_release_at, feedback_release_at)
  values (v_ev_unrel, v_exam_unrel, 1, 'draft', 30, 'vact_standard', now() + interval '2 days', now() + interval '3 days');
  insert into core.exam_sections (exam_version_id, subject_id, title, sort_order) values (v_ev_unrel, v_math, 'Toán', 1) returning id into v_sec;
  insert into core.exam_questions (exam_section_id, question_version_id, points, sort_order) values (v_sec, v_qv3, 10, 1);
  update core.exam_versions set version_status = 'published', published_at = now() where id = v_ev_unrel;
  update core.exams set status = 'published' where id = v_exam_unrel;

  -- Student 1 misses Q1 V1 and Q2 (released), and Q3 (unreleased).
  perform set_config('request.jwt.claims', '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000541001"}', true);
  execute 'set local role authenticated';
  select attempt_id into v_a1 from api.start_attempt(v_exam, 'EXAM'::text, v_ev);
  execute 'reset role';
  select id into v_aq1 from core.attempt_questions where attempt_id = v_a1 and question_version_id = v_qv1_v1;
  select id into v_aq2 from core.attempt_questions where attempt_id = v_a1 and question_version_id = v_qv2;
  execute 'set local role authenticated';
  perform api.save_attempt_answers(v_a1, 0, jsonb_build_array(
    jsonb_build_object('attempt_question_id', v_aq1, 'selected_option_id', '00000000-0000-4000-8000-000000541402', 'is_marked', false),
    jsonb_build_object('attempt_question_id', v_aq2, 'selected_option_id', '00000000-0000-4000-8000-000000541404', 'is_marked', false)
  ), 't0541-a1-save', repeat('1', 64));
  perform api.submit_attempt(v_a1, 't0541-a1-sub', repeat('2', 64));
  execute 'reset role';

  -- Shift back so subsequent retry attempt is strictly newer.
  update core.student_mistakes set last_wrong_at = now() - interval '1 day' where user_id = v_s1;
  update core.review_schedules set next_review_at = now() - interval '1 hour' where user_id = v_s1;

  execute 'set local role authenticated';
  select attempt_id into v_a_unrel from api.start_attempt(v_exam_unrel, 'EXAM'::text, v_ev_unrel);
  execute 'reset role';
  select id into v_aq3 from core.attempt_questions where attempt_id = v_a_unrel and question_version_id = v_qv3;
  execute 'set local role authenticated';
  perform api.save_attempt_answers(v_a_unrel, 0, jsonb_build_array(
    jsonb_build_object('attempt_question_id', v_aq3, 'selected_option_id', '00000000-0000-4000-8000-000000541406', 'is_marked', false)
  ), 't0541-au-save', repeat('3', 64));
  perform api.submit_attempt(v_a_unrel, 't0541-au-sub', repeat('4', 64));
  execute 'reset role';

  -- Publish Q1 V2 AFTER Student 1 missed Q1 V1! (T054.3)
  insert into core.question_versions (id, question_id, version_no, subject_id, content, difficulty, version_status)
  values (v_qv1_v2, v_q1, 2, v_math, 'Q1 V2 NEWER', 'hard', 'draft');
  insert into core.question_options (id, question_version_id, content, sort_order) values
    ('00000000-0000-4000-8000-000000541421', v_qv1_v2, 'V2 A', 1),
    ('00000000-0000-4000-8000-000000541422', v_qv1_v2, 'V2 B', 2);
  insert into private.question_answer_keys (question_version_id, correct_option_id)
  values (v_qv1_v2, '00000000-0000-4000-8000-000000541421');
  insert into core.question_topics (question_version_id, topic_id, weight, is_primary)
  values (v_qv1_v2, v_topic, 1, true);
  update core.question_versions set version_status = 'published' where id = v_qv1_v2;
end $$;

-- 2. Input validation, unreleased/other-user rejection, deduplication, idempotency, V1 pinning, and full lifecycle.
do $$
declare
  v_null_uid boolean := false;
  v_empty_err boolean := false;
  v_too_many_err boolean := false;
  v_unrel_err boolean := false;
  v_other_err boolean := false;
  v_conflict_err boolean := false;
  v_list_has_mr boolean := false;
  v_created jsonb;
  v_replay jsonb;
  v_mr_id uuid;
  v_payload jsonb;
  v_mr_aq1 uuid;
  v_mr_aq2 uuid;
  v_submit_res record;
  v_review jsonb;
  v_list_attempts jsonb;
begin
  perform set_config('request.jwt.claims', '', true);
  execute 'set local role authenticated';
  begin perform api.start_mistake_review_attempt(array['00000000-0000-4000-8000-000000541201'::uuid]); exception when sqlstate '42501' then v_null_uid := true; end;

  perform set_config('request.jwt.claims', '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000541001"}', true);
  begin perform api.start_mistake_review_attempt(array[]::uuid[]); exception when sqlstate '22023' then v_empty_err := true; end;
  begin perform api.start_mistake_review_attempt(array_fill('00000000-0000-4000-8000-000000541201'::uuid, array[51])); exception when sqlstate '22023' then v_too_many_err := true; end;
  begin perform api.start_mistake_review_attempt(array['00000000-0000-4000-8000-000000541203'::uuid]); exception when sqlstate 'P0002' then v_unrel_err := true; end;

  -- Duplicate Q1 in input deduplicates to [Q1, Q2] (2 questions, preserving order) and pins Q1 V1 (NOT V2!).
  v_created := api.start_mistake_review_attempt(
    array[
      '00000000-0000-4000-8000-000000541201'::uuid,
      '00000000-0000-4000-8000-000000541202'::uuid,
      '00000000-0000-4000-8000-000000541201'::uuid
    ],
    't0541-mr-k1',
    repeat('a', 64)
  );
  v_replay := api.start_mistake_review_attempt(
    array['00000000-0000-4000-8000-000000541201'::uuid, '00000000-0000-4000-8000-000000541202'::uuid],
    't0541-mr-k1',
    repeat('a', 64)
  );
  begin
    perform api.start_mistake_review_attempt(
      array['00000000-0000-4000-8000-000000541201'::uuid],
      't0541-mr-k1',
      repeat('b', 64)
    );
  exception when sqlstate '23505' then
    v_conflict_err := true;
  end;

  v_mr_id := (v_created->>'attempt_id')::uuid;
  v_payload := api.get_attempt_payload(v_mr_id);
  execute 'reset role';

  -- Student 2 cannot start MISTAKE_REVIEW for Student 1 mistake.
  perform set_config('request.jwt.claims', '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000541002"}', true);
  execute 'set local role authenticated';
  begin perform api.start_mistake_review_attempt(array['00000000-0000-4000-8000-000000541201'::uuid]); exception when sqlstate 'P0002' then v_other_err := true; end;
  execute 'reset role';

  -- Complete full retry attempt as Student 1: answer Q1 V1 and Q2 BOTH CORRECT -> resolves both & advances schedules!
  select id into v_mr_aq1 from core.attempt_questions where attempt_id = v_mr_id and sort_order = 1;
  select id into v_mr_aq2 from core.attempt_questions where attempt_id = v_mr_id and sort_order = 2;
  perform set_config('request.jwt.claims', '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000541001"}', true);
  execute 'set local role authenticated';
  perform api.save_attempt_answers(v_mr_id, 0, jsonb_build_array(
    jsonb_build_object('attempt_question_id', v_mr_aq1, 'selected_option_id', '00000000-0000-4000-8000-000000541401', 'is_marked', false),
    jsonb_build_object('attempt_question_id', v_mr_aq2, 'selected_option_id', '00000000-0000-4000-8000-000000541403', 'is_marked', false)
  ), 't0541-mr-save', repeat('c', 64));
  select * into v_submit_res from api.submit_attempt(v_mr_id, 't0541-mr-sub', repeat('d', 64));
  v_review := api.get_attempt_review(v_mr_id);
  v_list_attempts := api.list_my_attempts(10, 0, null, 'MISTAKE_REVIEW');
  execute 'reset role';

  v_list_has_mr := exists (
    select 1 from jsonb_array_elements(v_list_attempts->'items') as elem
    where elem->>'attempt_id' = v_mr_id::text
      and elem->>'mode' = 'MISTAKE_REVIEW'
  );

  perform set_config('test.t0541_guards', (v_null_uid and v_empty_err and v_too_many_err and v_unrel_err and v_other_err and v_conflict_err)::text, true);
  perform set_config('test.t0541_list_has_mr', v_list_has_mr::text, true);
  perform set_config('test.t0541_created_mode', v_created->>'mode', true);
  perform set_config('test.t0541_null_ev', ((v_created->'exam_version_id') = 'null'::jsonb)::text, true);
  perform set_config('test.t0541_dedup', (v_created->>'question_count'), true);
  perform set_config('test.t0541_replay', ((v_replay->>'is_replay')::boolean and v_replay->>'attempt_id' = v_created->>'attempt_id')::text, true);
  perform set_config('test.t0541_v1_pinned', (
    (select question_version_id = '00000000-0000-4000-8000-000000541301'::uuid and exam_question_id is null and points = 1 from core.attempt_questions where attempt_id = v_mr_id and sort_order = 1)
    and v_payload->'questions'->0->>'content' = 'Q1 V1 ORIGINAL'
  )::text, true);
  perform set_config('test.t0541_payload_ok', (v_payload->>'mode' = 'MISTAKE_REVIEW' and (v_payload->'exam_version_id') = 'null'::jsonb and (v_payload->'expires_at') = 'null'::jsonb)::text, true);
  perform set_config('test.t0541_score_ok', (v_submit_res.raw_score = 2 and v_submit_res.max_score = 2 and v_submit_res.correct_count = 2)::text, true);
  perform set_config('test.t0541_review_ok', ((v_review->>'score_released')::boolean and (v_review->>'feedback_released')::boolean)::text, true);
  perform set_config('test.t0541_resolved_ok', (
    (select count(*) = 2 from core.student_mistakes where user_id = '00000000-0000-4000-8000-000000541001' and question_id in ('00000000-0000-4000-8000-000000541201', '00000000-0000-4000-8000-000000541202') and resolved_at is not null and wrong_count = 1)
    and (select count(*) = 2 from core.review_schedules where user_id = '00000000-0000-4000-8000-000000541001' and interval_days = 3 and repetition_count = 1)
  )::text, true);
  perform set_config('test.t0541_mr_id', v_mr_id::text, true);
end $$;

select is(current_setting('test.t0541_guards'), 'true', 'Guards reject null caller, empty array, unreleased Q3, cross-user, and idempotency hash conflict');
select is(current_setting('test.t0541_created_mode'), 'MISTAKE_REVIEW', 'Attempt mode is MISTAKE_REVIEW');
select is(current_setting('test.t0541_null_ev'), 'true', 'exam_version_id is NULL');
select is(current_setting('test.t0541_dedup'), '2', 'Duplicate question IDs deduplicate preserving order');
select is(current_setting('test.t0541_replay'), 'true', 'Same start_key + hash replays existing attempt');
select is(current_setting('test.t0541_v1_pinned'), 'true', 'Snapshot pins Q1 V1 (NOT V2) with exam_question_id NULL and 1 point');
select is(current_setting('test.t0541_payload_ok'), 'true', 'get_attempt_payload serves MISTAKE_REVIEW with null exam_version_id and null expires_at');
select is(current_setting('test.t0541_score_ok'), 'true', 'submit_attempt scores 2/2 (1 point per question)');
select is(current_setting('test.t0541_review_ok'), 'true', 'get_attempt_review immediately releases score and feedback');
select is(current_setting('test.t0541_resolved_ok'), 'true', 'Correct retry resolves both mistakes (wrong_count preserved) and advances review_schedules to 3d/rep=1');
select ok(
  (select count(*) = 0 from core.attempt_questions where attempt_id = current_setting('test.t0541_mr_id')::uuid and question_version_id = '00000000-0000-4000-8000-000000541311'::uuid),
  'Q1 V2 is never substituted into MISTAKE_REVIEW snapshot'
);
select is(current_setting('test.t0541_list_has_mr'), 'true', 'list_my_attempts returns the MISTAKE_REVIEW attempt');

select * from finish();
rollback;
