-- T053.1 / T053.3 (backend) / T053.4: Verify `api.list_my_mistakes`,
-- `api.get_my_mistake_detail`, and `api.set_my_mistake_reason` enforce
-- least-privilege grants, strict `score_release_at` & `feedback_release_at`
-- gating (physical omission + RLS defense-in-depth on answer keys), V1 version
-- pinning after V2 publication, filters/sorting/pagination (cap <= 50),
-- cross-user isolation, reason validation, and similar-question candidate
-- filtering (no self, no drafts, no unpublished topic branches, no keys).
begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(26);

-- 1. Zero direct Data API grants & strict role/function execute grants.
select ok(
  not has_function_privilege('anon', 'api.list_my_mistakes(uuid, uuid, text, integer, text, integer, integer)', 'EXECUTE')
    and not has_function_privilege('anon', 'api.get_my_mistake_detail(uuid)', 'EXECUTE')
    and not has_function_privilege('anon', 'api.set_my_mistake_reason(uuid, text)', 'EXECUTE')
    and not has_function_privilege('service_role', 'api.list_my_mistakes(uuid, uuid, text, integer, text, integer, integer)', 'EXECUTE')
    and has_function_privilege('authenticated', 'api.list_my_mistakes(uuid, uuid, text, integer, text, integer, integer)', 'EXECUTE')
    and has_function_privilege('authenticated', 'api.get_my_mistake_detail(uuid)', 'EXECUTE')
    and has_function_privilege('authenticated', 'api.set_my_mistake_reason(uuid, text)', 'EXECUTE')
    and not has_table_privilege('mistakes_manager', 'core.student_mistakes', 'INSERT,DELETE')
    and not has_column_privilege('mistakes_manager', 'core.student_mistakes', 'wrong_count', 'UPDATE')
    and not has_column_privilege('mistakes_manager', 'core.student_mistakes', 'wrong_count', 'SELECT')
    and not has_column_privilege('mistakes_manager', 'core.student_mistakes', 'latest_wrong_attempt_question_id', 'SELECT')
    and not has_column_privilege('mistakes_manager', 'core.student_mistakes', 'last_wrong_at', 'SELECT')
    and not has_column_privilege('mistakes_manager', 'core.student_mistakes', 'resolved_at', 'SELECT')
    and has_column_privilege('mistakes_manager', 'core.student_mistakes', 'mistake_reason', 'UPDATE'),
  'mistakes_manager and RPC execute grants are strictly least-privilege'
);

do $$
declare
  v_math uuid;
  v_vi uuid;
  v_teacher uuid := '00000000-0000-4000-8000-000000000003';
  v_s1 uuid := '00000000-0000-4000-8000-000000531001';
  v_s2 uuid := '00000000-0000-4000-8000-000000531002';
  v_student_role uuid;
  v_topic_a uuid := '00000000-0000-4000-8000-000000531101';
  v_topic_b uuid := '00000000-0000-4000-8000-000000531102';
  v_topic_draft_parent uuid := '00000000-0000-4000-8000-000000531103';
  v_topic_hidden_child uuid := '00000000-0000-4000-8000-000000531104';

  -- Q1 (Math Topic A, V1 wrong then V2 published)
  v_q1 uuid := '00000000-0000-4000-8000-000000531201';
  v_qv1_v1 uuid := '00000000-0000-4000-8000-000000531301';
  v_qv1_v2 uuid := '00000000-0000-4000-8000-000000531311';
  -- Q2 (Math Topic A, similar published medium)
  v_q2 uuid := '00000000-0000-4000-8000-000000531202';
  v_qv2 uuid := '00000000-0000-4000-8000-000000531302';
  -- Q3 (Math Topic A, draft question -> excluded from similar)
  v_q3 uuid := '00000000-0000-4000-8000-000000531203';
  v_qv3 uuid := '00000000-0000-4000-8000-000000531303';
  -- Q4 (Vi Topic B, resolved + not due)
  v_q4 uuid := '00000000-0000-4000-8000-000000531204';
  v_qv4 uuid := '00000000-0000-4000-8000-000000531304';
  -- Q5 (Math Topic A, ONLY wrong in unreleased exam -> completely invisible!)
  v_q5 uuid := '00000000-0000-4000-8000-000000531205';
  v_qv5 uuid := '00000000-0000-4000-8000-000000531305';
  -- Q6 (Math hidden child under draft parent -> wrong released? test excluded from similar)
  v_q6 uuid := '00000000-0000-4000-8000-000000531206';
  v_qv6 uuid := '00000000-0000-4000-8000-000000531306';
  -- Q7 (Math Topic A, feedback_release_at in future, score_release_at passed)
  v_q7 uuid := '00000000-0000-4000-8000-000000531207';
  v_qv7 uuid := '00000000-0000-4000-8000-000000531307';

  v_ev_rel uuid := '00000000-0000-4000-8000-000000531701';
  v_ev_unrel uuid := '00000000-0000-4000-8000-000000531702';
  v_ev_score_only uuid := '00000000-0000-4000-8000-000000531703';
  v_e_rel uuid := '00000000-0000-4000-8000-000000531601';
  v_e_unrel uuid := '00000000-0000-4000-8000-000000531602';
  v_e_score_only uuid := '00000000-0000-4000-8000-000000531603';
  v_sec uuid;
  v_a1 uuid; v_a2 uuid; v_a3 uuid; v_a4 uuid;
  v_aq uuid;
  v_bad uuid; v_ok uuid;
begin
  select id into v_math from core.subjects where code = 'math';
  select id into v_vi from core.subjects where code = 'vi';
  select id into v_student_role from core.roles where name = 'Student';

  insert into auth.users (id, aud, role, email) values
    (v_s1, 'authenticated', 'authenticated', 't0531-s1@example.test'),
    (v_s2, 'authenticated', 'authenticated', 't0531-s2@example.test');
  insert into core.profiles (user_id, full_name) values
    (v_s1, 'T053.1 Student 1'),
    (v_s2, 'T053.1 Student 2')
  on conflict (user_id) do update set full_name = excluded.full_name;
  insert into core.user_roles (user_id, role_id) values
    (v_s1, v_student_role),
    (v_s2, v_student_role)
  on conflict (user_id, role_id) do nothing;

  insert into core.topics (id, subject_id, parent_id, name, sort_order, status) values
    (v_topic_a, v_math, null, 'Hàm số T053.1', 731, 'published'),
    (v_topic_b, v_vi, null, 'Đọc hiểu T053.1', 732, 'published'),
    (v_topic_draft_parent, v_math, null, 'Draft Parent T053.1', 733, 'draft'),
    (v_topic_hidden_child, v_math, v_topic_draft_parent, 'Hidden Child T053.1', 734, 'published');

  insert into core.questions (id, created_by, status) values
    (v_q1, v_teacher, 'draft'),
    (v_q2, v_teacher, 'draft'),
    (v_q3, v_teacher, 'draft'),
    (v_q4, v_teacher, 'draft'),
    (v_q5, v_teacher, 'draft'),
    (v_q6, v_teacher, 'draft'),
    (v_q7, v_teacher, 'draft');

  insert into core.question_versions (id, question_id, version_no, subject_id, content, difficulty, explanation, hint, version_status) values
    (v_qv1_v1, v_q1, 1, v_math, 'Q1 V1 content', 'medium', 'Q1 V1 explanation', 'Q1 V1 hint', 'draft'),
    (v_qv2, v_q2, 1, v_math, 'Q2 similar content', 'medium', 'Secret Q2 exp', 'Secret Q2 hint', 'draft'),
    (v_qv3, v_q3, 1, v_math, 'Q3 draft content', 'medium', 'Draft exp', null, 'draft'),
    (v_qv4, v_q4, 1, v_vi, 'Q4 Vi content', 'easy', 'Q4 exp', null, 'draft'),
    (v_qv5, v_q5, 1, v_math, 'Q5 unreleased-only content', 'hard', 'Q5 exp', null, 'draft'),
    (v_qv6, v_q6, 1, v_math, 'Q6 hidden branch content', 'medium', 'Q6 exp', null, 'draft'),
    (v_qv7, v_q7, 1, v_math, 'Q7 score-only content', 'medium', 'Q7 secret explanation', 'Q7 secret hint', 'draft');

  -- Options & keys
  insert into core.question_options (id, question_version_id, content, sort_order) values
    ('00000000-0000-4000-8000-000000531401', v_qv1_v1, 'A', 1), ('00000000-0000-4000-8000-000000531402', v_qv1_v1, 'B', 2),
    ('00000000-0000-4000-8000-000000531403', v_qv2, 'A', 1), ('00000000-0000-4000-8000-000000531404', v_qv2, 'B', 2),
    ('00000000-0000-4000-8000-000000531405', v_qv3, 'A', 1), ('00000000-0000-4000-8000-000000531406', v_qv3, 'B', 2),
    ('00000000-0000-4000-8000-000000531407', v_qv4, 'A', 1), ('00000000-0000-4000-8000-000000531408', v_qv4, 'B', 2),
    ('00000000-0000-4000-8000-000000531409', v_qv5, 'A', 1), ('00000000-0000-4000-8000-000000531410', v_qv5, 'B', 2),
    ('00000000-0000-4000-8000-000000531411', v_qv6, 'A', 1), ('00000000-0000-4000-8000-000000531412', v_qv6, 'B', 2),
    ('00000000-0000-4000-8000-000000531413', v_qv7, 'A', 1), ('00000000-0000-4000-8000-000000531414', v_qv7, 'B', 2);

  insert into private.question_answer_keys (question_version_id, correct_option_id) values
    (v_qv1_v1, '00000000-0000-4000-8000-000000531401'),
    (v_qv2, '00000000-0000-4000-8000-000000531403'),
    (v_qv3, '00000000-0000-4000-8000-000000531405'),
    (v_qv4, '00000000-0000-4000-8000-000000531407'),
    (v_qv5, '00000000-0000-4000-8000-000000531409'),
    (v_qv6, '00000000-0000-4000-8000-000000531411'),
    (v_qv7, '00000000-0000-4000-8000-000000531413');

  insert into core.question_topics (question_version_id, topic_id, weight, is_primary) values
    (v_qv1_v1, v_topic_a, 1, true),
    (v_qv2, v_topic_a, 1, true),
    (v_qv3, v_topic_a, 1, true),
    (v_qv4, v_topic_b, 1, true),
    (v_qv5, v_topic_a, 1, true),
    (v_qv6, v_topic_hidden_child, 1, true),
    (v_qv7, v_topic_a, 1, true);

  -- Publish Q1 v1, Q2, Q4, Q5, Q6, Q7 (keep Q3 DRAFT!).
  update core.question_versions set version_status = 'published' where id in (v_qv1_v1, v_qv2, v_qv4, v_qv5, v_qv6, v_qv7);
  update core.questions set status = 'published' where id in (v_q1, v_q2, v_q4, v_q5, v_q6, v_q7);

  -- Exam 1: Released (Q1 v1, Q4)
  insert into core.exams (id, title, exam_type, created_by, status) values (v_e_rel, 'T053.1 Released', 'full_mock', v_teacher, 'draft');
  insert into core.exam_versions (id, exam_id, version_no, version_status, duration_minutes, scoring_method) values (v_ev_rel, v_e_rel, 1, 'draft', 30, 'vact_standard');
  insert into core.exam_sections (exam_version_id, subject_id, title, sort_order) values (v_ev_rel, v_math, 'Toán', 1) returning id into v_sec;
  insert into core.exam_questions (exam_section_id, question_version_id, points, sort_order) values (v_sec, v_qv1_v1, 10, 1), (v_sec, v_qv4, 10, 2);
  update core.exam_versions set version_status = 'published', published_at = now() where id = v_ev_rel;
  update core.exams set status = 'published' where id = v_e_rel;

  -- Exam 2: Unreleased score_release_at (Q1 v1, Q5)
  insert into core.exams (id, title, exam_type, created_by, status) values (v_e_unrel, 'T053.1 Unreleased', 'full_mock', v_teacher, 'draft');
  insert into core.exam_versions (id, exam_id, version_no, version_status, duration_minutes, scoring_method, score_release_at, feedback_release_at)
  values (v_ev_unrel, v_e_unrel, 1, 'draft', 30, 'vact_standard', now() + interval '2 days', now() + interval '3 days');
  insert into core.exam_sections (exam_version_id, subject_id, title, sort_order) values (v_ev_unrel, v_math, 'Toán', 1) returning id into v_sec;
  insert into core.exam_questions (exam_section_id, question_version_id, points, sort_order) values (v_sec, v_qv1_v1, 10, 1), (v_sec, v_qv5, 10, 2);
  update core.exam_versions set version_status = 'published', published_at = now() where id = v_ev_unrel;
  update core.exams set status = 'published' where id = v_e_unrel;

  -- Exam 3: Score released, feedback NOT released (Q7)
  insert into core.exams (id, title, exam_type, created_by, status) values (v_e_score_only, 'T053.1 Score Only', 'full_mock', v_teacher, 'draft');
  insert into core.exam_versions (id, exam_id, version_no, version_status, duration_minutes, scoring_method, score_release_at, feedback_release_at)
  values (v_ev_score_only, v_e_score_only, 1, 'draft', 30, 'vact_standard', now() - interval '1 hour', now() + interval '1 day');
  insert into core.exam_sections (exam_version_id, subject_id, title, sort_order) values (v_ev_score_only, v_math, 'Toán', 1) returning id into v_sec;
  insert into core.exam_questions (exam_section_id, question_version_id, points, sort_order) values (v_sec, v_qv7, 10, 1);
  update core.exam_versions set version_status = 'published', published_at = now() where id = v_ev_score_only;
  update core.exams set status = 'published' where id = v_e_score_only;

  -- Student 1 Attempt 1 (Released): Q1 wrong, Q4 wrong
  perform set_config('request.jwt.claims', '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000531001"}', true);
  execute 'set local role authenticated';
  select attempt_id into v_a1 from api.start_attempt(v_e_rel, 'EXAM'::text, v_ev_rel);
  execute 'reset role';
  select id into v_aq from core.attempt_questions where attempt_id = v_a1 and question_version_id = v_qv1_v1;
  select id into v_bad from core.attempt_questions where attempt_id = v_a1 and question_version_id = v_qv4;
  execute 'set local role authenticated';
  perform api.save_attempt_answers(v_a1, 0, jsonb_build_array(
    jsonb_build_object('attempt_question_id', v_aq, 'selected_option_id', '00000000-0000-4000-8000-000000531402', 'is_marked', false),
    jsonb_build_object('attempt_question_id', v_bad, 'selected_option_id', '00000000-0000-4000-8000-000000531408', 'is_marked', false)
  ), 't0531-a1-save', repeat('1', 64));
  perform api.submit_attempt(v_a1, 't0531-a1-sub', repeat('2', 64));
  execute 'reset role';

  -- Shift Q4 back so Attempt 2 resolves Q4 cleanly.
  update core.student_mistakes set last_wrong_at = now() - interval '5 days' where user_id = v_s1;
  update core.attempts set finalized_at = now() - interval '5 days' where id = v_a1;

  -- Student 1 Attempt 2 (Released): Q4 correct (resolved, not due), Q1 wrong again (wrong_count=2)
  execute 'set local role authenticated';
  select attempt_id into v_a2 from api.start_attempt(v_e_rel, 'EXAM'::text, v_ev_rel);
  execute 'reset role';
  select id into v_aq from core.attempt_questions where attempt_id = v_a2 and question_version_id = v_qv1_v1;
  select id into v_ok from core.attempt_questions where attempt_id = v_a2 and question_version_id = v_qv4;
  execute 'set local role authenticated';
  perform api.save_attempt_answers(v_a2, 0, jsonb_build_array(
    jsonb_build_object('attempt_question_id', v_aq, 'selected_option_id', '00000000-0000-4000-8000-000000531402', 'is_marked', false),
    jsonb_build_object('attempt_question_id', v_ok, 'selected_option_id', '00000000-0000-4000-8000-000000531407', 'is_marked', false)
  ), 't0531-a2-save', repeat('3', 64));
  perform api.submit_attempt(v_a2, 't0531-a2-sub', repeat('4', 64));
  execute 'reset role';

  -- Student 1 Attempt 3 (Unreleased): Q1 wrong (must NOT inflate wrong_count!), Q5 wrong (must be invisible!)
  execute 'set local role authenticated';
  select attempt_id into v_a3 from api.start_attempt(v_e_unrel, 'EXAM'::text, v_ev_unrel);
  execute 'reset role';
  select id into v_aq from core.attempt_questions where attempt_id = v_a3 and question_version_id = v_qv1_v1;
  select id into v_bad from core.attempt_questions where attempt_id = v_a3 and question_version_id = v_qv5;
  execute 'set local role authenticated';
  perform api.save_attempt_answers(v_a3, 0, jsonb_build_array(
    jsonb_build_object('attempt_question_id', v_aq, 'selected_option_id', '00000000-0000-4000-8000-000000531402', 'is_marked', false),
    jsonb_build_object('attempt_question_id', v_bad, 'selected_option_id', '00000000-0000-4000-8000-000000531410', 'is_marked', false)
  ), 't0531-a3-save', repeat('5', 64));
  perform api.submit_attempt(v_a3, 't0531-a3-sub', repeat('6', 64));
  execute 'reset role';

  -- Student 1 Attempt 4 (Score released, feedback NOT released): Q7 wrong
  execute 'set local role authenticated';
  select attempt_id into v_a4 from api.start_attempt(v_e_score_only, 'EXAM'::text, v_ev_score_only);
  execute 'reset role';
  select id into v_aq from core.attempt_questions where attempt_id = v_a4 and question_version_id = v_qv7;
  execute 'set local role authenticated';
  perform api.save_attempt_answers(v_a4, 0, jsonb_build_array(
    jsonb_build_object('attempt_question_id', v_aq, 'selected_option_id', '00000000-0000-4000-8000-000000531414', 'is_marked', false)
  ), 't0531-a4-save', repeat('7', 64));
  perform api.submit_attempt(v_a4, 't0531-a4-sub', repeat('8', 64));
  execute 'reset role';

  -- Publish Q1 V2 AFTER Attempt 1/2/3 -> detail for Q1 MUST still pin V1!
  insert into core.question_versions (id, question_id, version_no, subject_id, content, difficulty, explanation, version_status)
  values (v_qv1_v2, v_q1, 2, v_math, 'Q1 V2 UPDATED content', 'hard', 'Q1 V2 exp', 'draft');
  insert into core.question_options (id, question_version_id, content, sort_order) values
    ('00000000-0000-4000-8000-000000531421', v_qv1_v2, 'New A', 1),
    ('00000000-0000-4000-8000-000000531422', v_qv1_v2, 'New B', 2);
  insert into private.question_answer_keys (question_version_id, correct_option_id)
  values (v_qv1_v2, '00000000-0000-4000-8000-000000531421');
  insert into core.question_topics (question_version_id, topic_id, weight, is_primary)
  values (v_qv1_v2, v_topic_a, 1, true);
  update core.question_versions set version_status = 'published' where id = v_qv1_v2;
end $$;

-- 2. Parameter validation & auth guards.
do $$
declare
  v_null_uid boolean := false;
  v_bad_status boolean := false;
  v_bad_sort boolean := false;
  v_cap_limit boolean := false;
  v_bad_offset boolean := false;
begin
  perform set_config('request.jwt.claims', '', true);
  execute 'set local role authenticated';
  begin perform api.list_my_mistakes(); exception when sqlstate '42501' then v_null_uid := true; end;

  perform set_config('request.jwt.claims', '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000531001"}', true);
  begin perform api.list_my_mistakes(null, null, 'bogus'); exception when sqlstate '22023' then v_bad_status := true; end;
  begin perform api.list_my_mistakes(null, null, 'all', 1, 'bogus'); exception when sqlstate '22023' then v_bad_sort := true; end;
  begin perform api.list_my_mistakes(null, null, 'all', 1, 'last_wrong_desc', 51, 0); exception when sqlstate '22023' then v_cap_limit := true; end;
  begin perform api.list_my_mistakes(null, null, 'all', 1, 'last_wrong_desc', 20, -1); exception when sqlstate '22023' then v_bad_offset := true; end;
  execute 'reset role';
  perform set_config('test.t0531_guards', (v_null_uid and v_bad_status and v_bad_sort and v_cap_limit and v_bad_offset)::text, true);
end $$;
select is(current_setting('test.t0531_guards'), 'true', 'Auth and validation guards reject null caller, invalid filter/sort, limit>50, offset<0');

-- 3. Unfiltered list shows ONLY released mistakes (Q1, Q4, Q7 = 3 items; Q5 unreleased-only hidden!).
do $$
declare
  v_all jsonb;
  v_q1_item jsonb;
  v_unresolved jsonb;
  v_resolved jsonb;
  v_due jsonb;
  v_min2 jsonb;
  v_topic_a jsonb;
  v_subject_vi jsonb;
  v_page jsonb;
  v_sort_wrong jsonb;
begin
  perform set_config('request.jwt.claims', '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000531001"}', true);
  execute 'set local role authenticated';
  v_all := api.list_my_mistakes();
  v_unresolved := api.list_my_mistakes(null, null, 'unresolved');
  v_resolved := api.list_my_mistakes(null, null, 'resolved');
  v_due := api.list_my_mistakes(null, null, 'due');
  v_min2 := api.list_my_mistakes(null, null, 'all', 2);
  v_topic_a := api.list_my_mistakes('00000000-0000-4000-8000-000000531101'::uuid);
  v_subject_vi := api.list_my_mistakes(null, (select id from core.subjects where code = 'vi'));
  v_page := api.list_my_mistakes(null, null, 'all', 1, 'wrong_count_desc', 1, 1);
  v_sort_wrong := api.list_my_mistakes(null, null, 'all', 1, 'wrong_count_desc');
  execute 'reset role';

  select elem into v_q1_item
  from jsonb_array_elements(v_all->'items') as elem
  where elem->>'question_id' = '00000000-0000-4000-8000-000000531201';

  perform set_config('test.t0531_total', (v_all->>'total'), true);
  perform set_config('test.t0531_q5_hidden', (not exists (select 1 from jsonb_array_elements(v_all->'items') e where e->>'question_id' = '00000000-0000-4000-8000-000000531205'))::text, true);
  perform set_config('test.t0531_q1_count', (v_q1_item->>'wrong_count'), true);
  perform set_config('test.t0531_q1_sched_hidden', ((v_q1_item->'next_review_at') = 'null'::jsonb and (v_q1_item->'interval_days') = 'null'::jsonb)::text, true);
  perform set_config('test.t0531_unresolved', (v_unresolved->>'total'), true);
  perform set_config('test.t0531_resolved', (v_resolved->>'total'), true);
  perform set_config('test.t0531_due', (v_due->>'total'), true);
  perform set_config('test.t0531_min2', (v_min2->>'total'), true);
  perform set_config('test.t0531_topic_a', (v_topic_a->>'total'), true);
  perform set_config('test.t0531_subject_vi', (v_subject_vi->>'total'), true);
  perform set_config('test.t0531_page_len', jsonb_array_length(v_page->'items')::text, true);
  perform set_config('test.t0531_sort_top', (v_sort_wrong->'items'->0->>'question_id'), true);
end $$;

select is(current_setting('test.t0531_total'), '3', 'Unfiltered list returns exactly 3 released mistakes');
select is(current_setting('test.t0531_q5_hidden'), 'true', 'Unreleased-only mistake Q5 is hidden from list_my_mistakes');
select is(current_setting('test.t0531_q1_count'), '2', 'Q1 wrong_count excludes unreleased Attempt 3 (stays 2, not 3)');
select is(current_setting('test.t0531_q1_sched_hidden'), 'true', 'Q1 hides schedule metadata while touched by an unreleased exam');
select is(current_setting('test.t0531_unresolved'), '2', 'status=unresolved returns Q1 and Q7');
select is(current_setting('test.t0531_resolved'), '1', 'status=resolved returns Q4');
select is(current_setting('test.t0531_due'), '2', 'status=due returns Q1 and Q7 (excludes resolved future Q4)');
select is(current_setting('test.t0531_min2'), '1', 'min_wrong_count=2 returns only Q1');
select is(current_setting('test.t0531_topic_a'), '2', 'topic_id filter returns Q1 and Q7');
select is(current_setting('test.t0531_subject_vi'), '1', 'subject_id filter returns Q4');
select is(current_setting('test.t0531_page_len'), '1', 'Pagination limit=1, offset=1 returns 1 item');
select is(current_setting('test.t0531_sort_top'), '00000000-0000-4000-8000-000000531201', 'sort=wrong_count_desc places Q1 first');

-- 4. Detail pins V1 after V2 published, includes feedback when released, and filters similar candidates.
do $$
declare
  v_d1 jsonb;
  v_d7 jsonb;
  v_q5_404 boolean := false;
  v_s2_404 boolean := false;
  v_s2_list jsonb;
  v_rls_key_blocked boolean := false;
begin
  perform set_config('request.jwt.claims', '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000531001"}', true);
  execute 'set local role authenticated';
  v_d1 := api.get_my_mistake_detail('00000000-0000-4000-8000-000000531201'::uuid);
  v_d7 := api.get_my_mistake_detail('00000000-0000-4000-8000-000000531207'::uuid);
  begin
    perform api.get_my_mistake_detail('00000000-0000-4000-8000-000000531205'::uuid);
  exception when sqlstate 'P0002' then
    v_q5_404 := true;
  end;
  execute 'reset role';

  -- Defense-in-depth RLS on private.question_answer_keys under mistakes_manager for unreleased Q7.
  grant mistakes_manager to current_user with set true;
  execute 'set local role mistakes_manager';
  v_rls_key_blocked := not exists (
    select 1 from private.question_answer_keys where question_version_id = '00000000-0000-4000-8000-000000531307'
  );
  execute 'reset role';

  -- Student 2 cross-user isolation.
  perform set_config('request.jwt.claims', '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000531002"}', true);
  execute 'set local role authenticated';
  v_s2_list := api.list_my_mistakes();
  begin
    perform api.get_my_mistake_detail('00000000-0000-4000-8000-000000531201'::uuid);
  exception when sqlstate 'P0002' then
    v_s2_404 := true;
  end;
  execute 'reset role';

  perform set_config('test.t0531_d1_v1', ((v_d1->>'version_no')::int = 1 and v_d1->>'content' = 'Q1 V1 content' and (v_d1->>'feedback_released')::boolean and v_d1->>'correct_option_id' = '00000000-0000-4000-8000-000000531401' and v_d1->>'explanation' = 'Q1 V1 explanation')::text, true);
  perform set_config('test.t0531_d1_sim', (
    jsonb_array_length(v_d1->'similar_candidates') = 3
    and not exists (select 1 from jsonb_array_elements(v_d1->'similar_candidates') e where e->>'question_id' in ('00000000-0000-4000-8000-000000531201', '00000000-0000-4000-8000-000000531203', '00000000-0000-4000-8000-000000531204', '00000000-0000-4000-8000-000000531206'))
    and exists (select 1 from jsonb_array_elements(v_d1->'similar_candidates') e where e->>'question_id' = '00000000-0000-4000-8000-000000531202')
    and not (v_d1->'similar_candidates'->0 ? 'correct_option_id')
    and not (v_d1->'similar_candidates'->0 ? 'explanation')
    and not (v_d1->'similar_candidates'->0 ? 'hint')
  )::text, true);
  perform set_config('test.t0531_d7_gated', (
    (v_d7->>'feedback_released')::boolean = false
    and not (v_d7 ? 'correct_option_id')
    and not (v_d7 ? 'explanation')
    and not (v_d7 ? 'hint')
  )::text, true);
  perform set_config('test.t0531_rls_key', v_rls_key_blocked::text, true);
  perform set_config('test.t0531_q5_404', v_q5_404::text, true);
  perform set_config('test.t0531_s2_iso', ((v_s2_list->>'total')::int = 0 and v_s2_404)::text, true);
end $$;

select is(current_setting('test.t0531_d1_v1'), 'true', 'get_my_mistake_detail pins V1 content and explanation even after V2 is published');
select is(current_setting('test.t0531_d1_sim'), 'true', 'Similar candidates include only published Topic A questions (exclude self Q1, draft Q3, Topic B Q4, hidden branch Q6) with zero keys/explanations/hints');
select is(current_setting('test.t0531_d7_gated'), 'true', 'Unreleased feedback_release_at physically omits correct_option_id, explanation, and hint');
select is(current_setting('test.t0531_rls_key'), 'true', 'RLS on private.question_answer_keys blocks reading Q7 key before feedback_release_at');
select is(current_setting('test.t0531_q5_404'), 'true', 'Unreleased-only Q5 raises P0002 (zero existence oracle)');
select is(current_setting('test.t0531_s2_iso'), 'true', 'Student 2 sees zero mistakes and gets P0002 on Student 1 mistake detail');

-- 5. set_my_mistake_reason validates, trims, clears, and blocks unreleased/other-user.
do $$
declare
  v_saved jsonb;
  v_cleared jsonb;
  v_blank_err boolean := false;
  v_long_err boolean := false;
  v_q5_err boolean := false;
begin
  perform set_config('request.jwt.claims', '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000531001"}', true);
  execute 'set local role authenticated';
  v_saved := api.set_my_mistake_reason('00000000-0000-4000-8000-000000531201'::uuid, '  Đọc thiếu từ phủ định  ');
  v_cleared := api.set_my_mistake_reason('00000000-0000-4000-8000-000000531201'::uuid, null);
  begin perform api.set_my_mistake_reason('00000000-0000-4000-8000-000000531201'::uuid, '   '); exception when sqlstate '22023' then v_blank_err := true; end;
  begin perform api.set_my_mistake_reason('00000000-0000-4000-8000-000000531201'::uuid, repeat('a', 501)); exception when sqlstate '22023' then v_long_err := true; end;
  begin perform api.set_my_mistake_reason('00000000-0000-4000-8000-000000531205'::uuid, 'Lý do'); exception when sqlstate 'P0002' then v_q5_err := true; end;
  execute 'reset role';

  perform set_config('test.t0531_reason_ok', (
    v_saved->>'mistake_reason' = 'Đọc thiếu từ phủ định'
    and (v_cleared->'mistake_reason') = 'null'::jsonb
    and v_blank_err and v_long_err and v_q5_err
  )::text, true);
end $$;
select is(current_setting('test.t0531_reason_ok'), 'true', 'set_my_mistake_reason trims, clears, rejects blank/>500, and hides unreleased Q5');

-- 6. Additional reviewer checks:
--    a) score_release_at > now() with feedback_release_at IS NULL blocks private.question_answer_keys RLS.
--    b) caller_hist in similar_candidates hides unreleased Q5 (has_attempted = false).
--    c) topic_mastery_score is null while an unreleased attempt touches Topic A.
--    d) Resolved-and-due item appears in status=due and sorts first in sort=next_review_asc.
--    e) Zero-role authenticated caller raises 42501.
do $$
declare
  v_ev_score_null_fb uuid := '00000000-0000-4000-8000-000000531704';
  v_e_score_null_fb uuid := '00000000-0000-4000-8000-000000531604';
  v_q8 uuid := '00000000-0000-4000-8000-000000531208';
  v_qv8 uuid := '00000000-0000-4000-8000-000000531308';
  v_teacher uuid := '00000000-0000-4000-8000-000000000003';
  v_math uuid;
  v_sec uuid;
  v_a5 uuid; v_aq5 uuid;
  v_s3 uuid := '00000000-0000-4000-8000-000000531003';
  v_rls_blocked_null_fb boolean := false;
  v_d1 jsonb;
  v_q5_cand jsonb;
  v_due_list jsonb;
  v_zero_role_err boolean := false;
begin
  select id into v_math from core.subjects where code = 'math';

  -- Q8 in exam with score_release_at in future and feedback_release_at NULL.
  insert into core.questions (id, created_by, status) values (v_q8, v_teacher, 'draft');
  insert into core.question_versions (id, question_id, version_no, subject_id, content, difficulty, version_status)
  values (v_qv8, v_q8, 1, v_math, 'Q8 null-diff', null, 'draft');
  insert into core.question_options (id, question_version_id, content, sort_order) values
    ('00000000-0000-4000-8000-000000531431', v_qv8, 'A', 1),
    ('00000000-0000-4000-8000-000000531432', v_qv8, 'B', 2);
  insert into private.question_answer_keys (question_version_id, correct_option_id)
  values (v_qv8, '00000000-0000-4000-8000-000000531431');
  insert into core.question_topics (question_version_id, topic_id, weight, is_primary)
  values (v_qv8, '00000000-0000-4000-8000-000000531101', 1, true);
  update core.question_versions set version_status = 'published' where id = v_qv8;
  update core.questions set status = 'published' where id = v_q8;

  insert into core.exams (id, title, exam_type, created_by, status) values (v_e_score_null_fb, 'T053.1 Null FB', 'full_mock', v_teacher, 'draft');
  insert into core.exam_versions (id, exam_id, version_no, version_status, duration_minutes, scoring_method, score_release_at, feedback_release_at)
  values (v_ev_score_null_fb, v_e_score_null_fb, 1, 'draft', 30, 'vact_standard', now() + interval '1 day', null);
  insert into core.exam_sections (exam_version_id, subject_id, title, sort_order) values (v_ev_score_null_fb, v_math, 'Toán', 1) returning id into v_sec;
  insert into core.exam_questions (exam_section_id, question_version_id, points, sort_order) values (v_sec, v_qv8, 10, 1);
  update core.exam_versions set version_status = 'published', published_at = now() where id = v_ev_score_null_fb;
  update core.exams set status = 'published' where id = v_e_score_null_fb;

  perform set_config('request.jwt.claims', '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000531001"}', true);
  execute 'set local role authenticated';
  select attempt_id into v_a5 from api.start_attempt(v_e_score_null_fb, 'EXAM'::text, v_ev_score_null_fb);
  execute 'reset role';
  select id into v_aq5 from core.attempt_questions where attempt_id = v_a5 and question_version_id = v_qv8;
  execute 'set local role authenticated';
  perform api.save_attempt_answers(v_a5, 0, jsonb_build_array(jsonb_build_object('attempt_question_id', v_aq5, 'selected_option_id', '00000000-0000-4000-8000-000000531432', 'is_marked', false)), 't0531-a5-s', repeat('9', 64));
  perform api.submit_attempt(v_a5, 't0531-a5-sub', repeat('a', 64));
  execute 'reset role';

  execute 'set local role mistakes_manager';
  v_rls_blocked_null_fb := not exists (select 1 from private.question_answer_keys where question_version_id = v_qv8);
  execute 'reset role';

  -- Check Q1 detail: Q5 has_attempted=false (unreleased), topic_mastery_score=null (unreleased touches Topic A), Q8 with null difficulty present.
  execute 'set local role authenticated';
  v_d1 := api.get_my_mistake_detail('00000000-0000-4000-8000-000000531201'::uuid);
  execute 'reset role';

  select elem into v_q5_cand
  from jsonb_array_elements(v_d1->'similar_candidates') as elem
  where elem->>'question_id' = '00000000-0000-4000-8000-000000531205';

  -- Make resolved Q4 overdue (next_review_at in past) -> appears in status=due and sorts first in next_review_asc!
  update core.review_schedules
  set next_review_at = now() - interval '2 days'
  where user_id = '00000000-0000-4000-8000-000000531001'
    and question_id = '00000000-0000-4000-8000-000000531204';
  execute 'set local role authenticated';
  v_due_list := api.list_my_mistakes(null, null, 'due', 1, 'next_review_asc');
  execute 'reset role';

  -- Zero-role authenticated caller raises 42501.
  insert into auth.users (id, aud, role, email) values (v_s3, 'authenticated', 'authenticated', 't0531-norole@example.test');
  delete from core.user_roles where user_id = v_s3;
  perform set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', v_s3)::text, true);
  execute 'set local role authenticated';
  begin
    perform api.list_my_mistakes();
  exception when sqlstate '42501' then
    v_zero_role_err := true;
  end;
  execute 'reset role';

  perform set_config('test.t0531_rls_null_fb', v_rls_blocked_null_fb::text, true);
  perform set_config('test.t0531_q5_hist_gated', (v_q5_cand is not null and (v_q5_cand->>'has_attempted')::boolean = false and (v_q5_cand->>'ever_wrong')::boolean = false)::text, true);
  perform set_config('test.t0531_mastery_gated', ((v_d1->'topic_mastery_score') = 'null'::jsonb)::text, true);
  perform set_config('test.t0531_due_resolved_first', ((v_due_list->>'total')::int = 3 and v_due_list->'items'->0->>'question_id' = '00000000-0000-4000-8000-000000531204')::text, true);
  perform set_config('test.t0531_zero_role', v_zero_role_err::text, true);
end $$;

select is(current_setting('test.t0531_rls_null_fb'), 'true', 'RLS blocks private.question_answer_keys when score_release_at > now() even if feedback_release_at is NULL');
select is(current_setting('test.t0531_q5_hist_gated'), 'true', 'caller_hist in similar_candidates hides unreleased Q5 (has_attempted=false, ever_wrong=false)');
select is(current_setting('test.t0531_mastery_gated'), 'true', 'topic_mastery_score is null while an unreleased attempt touches Topic A');
select is(current_setting('test.t0531_due_resolved_first'), 'true', 'Overdue resolved Q4 appears in status=due and sorts first under next_review_asc');
select is(current_setting('test.t0531_zero_role'), 'true', 'Zero-role authenticated caller raises 42501');

select * from finish();
rollback;
