-- T051.1 / T051.3 / T051.4: Verify attempt finalization links into
-- `core.study_plan_item_attempts`, links ONLY the earliest open item per topic,
-- ignores all-blank attempts, advances `pending` -> `in_progress` -> `completed`,
-- stays idempotent on repeat sync, works with unreleased exam attempts without
-- score leakage, completes `target_questions = 0` on >=1 answered, runs end-to-end
-- through `private.record_attempt_analytics`, enforces privilege/auth checks,
-- and isolates users.
begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(12);

-- 1. Function execute restrictions.
select ok(
  not has_function_privilege('anon', 'private.sync_study_plan_progress(uuid)', 'EXECUTE')
    and not has_function_privilege('authenticated', 'private.sync_study_plan_progress(uuid)', 'EXECUTE')
    and not has_function_privilege('service_role', 'private.sync_study_plan_progress(uuid)', 'EXECUTE')
    and has_function_privilege('attempt_grader', 'private.sync_study_plan_progress(uuid)', 'EXECUTE'),
  'private.sync_study_plan_progress is restricted to attempt_grader'
);

-- 2. Auth and null-argument checks.
set local request.jwt.claims = '{"role":"authenticated"}';
select throws_ok(
  $$select private.sync_study_plan_progress('00000000-0000-4000-8000-000000510401')$$,
  '42501', 'authentication required',
  'Null caller raises 42501'
);
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000510001"}';
select throws_ok(
  $$select private.sync_study_plan_progress(null)$$,
  '22023', 'attempt_id is required',
  'Null attempt_id raises 22023'
);

do $$
declare
  v_math uuid;
  v_role_student uuid;
  v_s1 uuid := '00000000-0000-4000-8000-000000510001';
  v_s2 uuid := '00000000-0000-4000-8000-000000510002';
  v_s_archived uuid := '00000000-0000-4000-8000-000000510003';
  v_topic uuid;
  v_plan uuid := '00000000-0000-4000-8000-000000510201';
  v_plan_s2 uuid := '00000000-0000-4000-8000-000000510202';
  v_plan_arch uuid := '00000000-0000-4000-8000-000000510203';
  v_item_practice uuid := '00000000-0000-4000-8000-000000510301';
  v_item_review uuid := '00000000-0000-4000-8000-000000510302';
  v_item_retest uuid := '00000000-0000-4000-8000-000000510303';
  v_item_theory uuid := '00000000-0000-4000-8000-000000510304';
  v_item_skipped uuid := '00000000-0000-4000-8000-000000510305';
  v_item_s2 uuid := '00000000-0000-4000-8000-000000510306';
  v_item_arch uuid := '00000000-0000-4000-8000-000000510307';
  v_qv uuid;
  v_opt uuid;
  v_exam uuid := '00000000-0000-4000-8000-000000510601';
  v_ev_future uuid := '00000000-0000-4000-8000-000000510602';
  v_a1 uuid := '00000000-0000-4000-8000-000000510401';
  v_a2 uuid := '00000000-0000-4000-8000-000000510402';
  v_a_blank uuid := '00000000-0000-4000-8000-000000510403';
  v_a_unrel uuid := '00000000-0000-4000-8000-000000510404';
  v_a_arch uuid := '00000000-0000-4000-8000-000000510405';
  v_a_s2 uuid := '00000000-0000-4000-8000-000000510406';
  v_a_e2e uuid := '00000000-0000-4000-8000-000000510407';
begin
  select id into v_math from core.subjects where code = 'math';
  select id into v_role_student from core.roles where name = 'Student';

  select qv.id, qo.id, qt.topic_id
  into v_qv, v_opt, v_topic
  from core.question_versions qv
  join core.question_options qo on qo.question_version_id = qv.id
  join core.question_topics qt on qt.question_version_id = qv.id
  where qv.subject_id = v_math
    and qv.version_status = 'published'
  limit 1;
  if v_qv is null or v_opt is null or v_topic is null then
    raise exception 'expected at least one published math question with a topic in local DB';
  end if;

  insert into auth.users (id, aud, role, email) values
    (v_s1, 'authenticated', 'authenticated', 't051-s1@example.test'),
    (v_s2, 'authenticated', 'authenticated', 't051-s2@example.test'),
    (v_s_archived, 'authenticated', 'authenticated', 't051-arch@example.test');
  insert into core.profiles (user_id, full_name) values
    (v_s1, 'T051 Student 1'),
    (v_s2, 'T051 Student 2'),
    (v_s_archived, 'T051 Archived')
  on conflict (user_id) do update set full_name = excluded.full_name;
  insert into core.user_roles (user_id, role_id) values
    (v_s1, v_role_student),
    (v_s2, v_role_student),
    (v_s_archived, v_role_student)
  on conflict (user_id, role_id) do nothing;

  insert into core.exams (id, title, exam_type, status, created_by)
  values (v_exam, 'T051 Unreleased Exam', 'full_mock', 'published', v_s1);
  insert into core.exam_versions (id, exam_id, version_no, version_status, published_at, duration_minutes, score_release_at)
  values (v_ev_future, v_exam, 1, 'published', now() - interval '2 hours', 150, now() + interval '7 days');

  insert into core.study_plans (id, user_id, title, start_date, end_date, status, algorithm_version) values
    (v_plan, v_s1, 'T051 Plan S1', date '2026-12-31', date '2027-01-06', 'active', 'v1.0.0'),
    (v_plan_s2, v_s2, 'T051 Plan S2', date '2026-12-31', date '2027-01-06', 'active', 'v1.0.0'),
    (v_plan_arch, v_s_archived, 'T051 Archived Plan', date '2026-12-01', date '2026-12-07', 'archived', 'v1.0.0');

  -- Multi-item same-topic schedule: Day 1 practice (2q), Day 3 review (1q), Day 5 retest (0q -> completes on >=1 answered).
  insert into core.study_plan_items (id, plan_id, topic_id, task_type, scheduled_date, target_questions, reason, status) values
    (v_item_practice, v_plan, v_topic, 'practice', date '2026-12-31', 2, 'Day 1 Practice', 'pending'),
    (v_item_review, v_plan, v_topic, 'review', date '2027-01-02', 1, 'Day 3 Review', 'pending'),
    (v_item_retest, v_plan, v_topic, 'retest', date '2027-01-04', 0, 'Day 5 Retest', 'pending'),
    (v_item_theory, v_plan, v_topic, 'theory', date '2026-12-31', 0, 'Theory', 'pending'),
    (v_item_skipped, v_plan, v_topic, 'review', date '2027-01-01', 1, 'Skipped', 'skipped'),
    (v_item_s2, v_plan_s2, v_topic, 'practice', date '2026-12-31', 1, 'S2 Practice', 'pending'),
    (v_item_arch, v_plan_arch, v_topic, 'practice', date '2026-12-01', 1, 'Archived Practice', 'pending');

  insert into core.attempts (id, user_id, exam_version_id, mode, status, started_at, finalized_at, raw_score, max_score) values
    (v_a1, v_s1, null, 'TOPIC_PRACTICE', 'GRADED', now() - interval '20 min', now() - interval '15 min', 1, 1),
    (v_a2, v_s1, null, 'TOPIC_PRACTICE', 'GRADED', now() - interval '14 min', now() - interval '12 min', 1, 1),
    (v_a_blank, v_s1, null, 'TOPIC_PRACTICE', 'GRADED', now() - interval '11 min', now() - interval '10 min', 0, 1),
    (v_a_unrel, v_s1, v_ev_future, 'EXAM', 'GRADED', now() - interval '9 min', now() - interval '8 min', 10, 10),
    (v_a_arch, v_s_archived, null, 'TOPIC_PRACTICE', 'GRADED', now() - interval '7 min', now() - interval '6 min', 1, 1),
    (v_a_s2, v_s2, null, 'TOPIC_PRACTICE', 'GRADED', now() - interval '5 min', now() - interval '4 min', 1, 1),
    (v_a_e2e, v_s1, null, 'TOPIC_PRACTICE', 'GRADED', now() - interval '3 min', now() - interval '1 min', 1, 1);

  insert into core.attempt_topic_results (attempt_id, topic_id, correct_weight, total_weight, blank_weight, accuracy) values
    (v_a1, v_topic, 1, 1, 0, 100),
    (v_a2, v_topic, 1, 1, 0, 100),
    (v_a_blank, v_topic, 0, 0, 1, null),
    (v_a_unrel, v_topic, 1, 1, 0, 100),
    (v_a_arch, v_topic, 1, 1, 0, 100),
    (v_a_s2, v_topic, 1, 1, 0, 100);

  insert into core.attempt_questions (id, attempt_id, question_version_id, sort_order, points) values
    ('00000000-0000-4000-8000-000000510501', v_a1, v_qv, 1, 1),
    ('00000000-0000-4000-8000-000000510502', v_a2, v_qv, 1, 1),
    ('00000000-0000-4000-8000-000000510503', v_a_blank, v_qv, 1, 1),
    ('00000000-0000-4000-8000-000000510504', v_a_unrel, v_qv, 1, 10),
    ('00000000-0000-4000-8000-000000510505', v_a_arch, v_qv, 1, 1),
    ('00000000-0000-4000-8000-000000510506', v_a_s2, v_qv, 1, 1),
    ('00000000-0000-4000-8000-000000510507', v_a_e2e, v_qv, 1, 1);

  insert into core.attempt_answers (attempt_question_id, selected_option_id, is_correct, awarded_points) values
    ('00000000-0000-4000-8000-000000510501', v_opt, true, 1),
    ('00000000-0000-4000-8000-000000510502', v_opt, true, 1),
    ('00000000-0000-4000-8000-000000510503', null, null, 0),
    ('00000000-0000-4000-8000-000000510504', v_opt, true, 10),
    ('00000000-0000-4000-8000-000000510505', v_opt, true, 1),
    ('00000000-0000-4000-8000-000000510506', v_opt, true, 1),
    ('00000000-0000-4000-8000-000000510507', v_opt, true, 1);
end $$;

grant attempt_grader to current_user with set true;

-- 3. All-blank attempt creates zero link rows and leaves items pending.
set local role attempt_grader;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000510001"}';
select private.sync_study_plan_progress('00000000-0000-4000-8000-000000510403');
reset role;
select ok(
  (select count(*) = 0 from core.study_plan_item_attempts where attempt_id = '00000000-0000-4000-8000-000000510403')
  and (select status = 'pending' from core.study_plan_items where id = '00000000-0000-4000-8000-000000510301'),
  'All-blank attempt creates zero links and leaves items pending'
);

-- 4. Student 1 syncing Student 2 attempt links nothing.
set local role attempt_grader;
select private.sync_study_plan_progress('00000000-0000-4000-8000-000000510406');
reset role;
select ok(
  (select count(*) = 0 from core.study_plan_item_attempts where attempt_id = '00000000-0000-4000-8000-000000510406')
  and (select count(*) = 0 from core.study_plan_item_attempts where plan_item_id = '00000000-0000-4000-8000-000000510306'),
  'Cross-user attempt sync links nothing'
);

-- 5. First attempt (1/2q) links ONLY earliest open item (Day 1 practice -> in_progress).
set local role attempt_grader;
select private.sync_study_plan_progress('00000000-0000-4000-8000-000000510401');
reset role;
select ok(
  (select status = 'in_progress' from core.study_plan_items where id = '00000000-0000-4000-8000-000000510301')
  and (select status = 'pending' from core.study_plan_items where id = '00000000-0000-4000-8000-000000510302')
  and (select status = 'pending' from core.study_plan_items where id = '00000000-0000-4000-8000-000000510303')
  and (select count(*) = 1 from core.study_plan_item_attempts where attempt_id = '00000000-0000-4000-8000-000000510401'),
  'First attempt links ONLY earliest open item (Day 1 practice) and sets in_progress'
);

-- 6. Repeat sync is idempotent.
set local role attempt_grader;
select private.sync_study_plan_progress('00000000-0000-4000-8000-000000510401');
reset role;
select ok(
  (select count(*) = 1 from core.study_plan_item_attempts where plan_item_id = '00000000-0000-4000-8000-000000510301')
  and (select status = 'in_progress' from core.study_plan_items where id = '00000000-0000-4000-8000-000000510301'),
  'Repeat sync on same attempt creates zero duplicate links'
);

-- 7. Second attempt (2/2q) completes Day 1 practice while keeping Day 3 review pending.
set local role attempt_grader;
select private.sync_study_plan_progress('00000000-0000-4000-8000-000000510402');
reset role;
select ok(
  (select status = 'completed' from core.study_plan_items where id = '00000000-0000-4000-8000-000000510301')
  and (select status = 'pending' from core.study_plan_items where id = '00000000-0000-4000-8000-000000510302'),
  'Second attempt completes Day 1 practice without advancing Day 3 review'
);

-- 7b. Replaying completed attempt v_a2 does NOT spill onto Day 3 review.
set local role attempt_grader;
select private.sync_study_plan_progress('00000000-0000-4000-8000-000000510402');
reset role;
select ok(
  (select status = 'pending' from core.study_plan_items where id = '00000000-0000-4000-8000-000000510302')
  and (select count(*) = 0 from core.study_plan_item_attempts where plan_item_id = '00000000-0000-4000-8000-000000510302' and attempt_id = '00000000-0000-4000-8000-000000510402')
  and (select count(*) = 1 from core.study_plan_item_attempts where attempt_id = '00000000-0000-4000-8000-000000510402'),
  'Replaying v_a2 after Day 1 practice completes does not spill onto Day 3 review'
);

-- 8. Unreleased exam attempt advances next open item (Day 3 review -> completed) without reading scores.
set local role attempt_grader;
select private.sync_study_plan_progress('00000000-0000-4000-8000-000000510404');
reset role;
select ok(
  (select status = 'completed' from core.study_plan_items where id = '00000000-0000-4000-8000-000000510302')
  and (select status = 'pending' from core.study_plan_items where id = '00000000-0000-4000-8000-000000510303'),
  'Unreleased exam attempt advances Day 3 review without score leakage'
);

-- 9. End-to-end private.record_attempt_analytics completes Day 5 retest (target_questions = 0, >=1 answered)
--    while leaving theory, skipped, and Student 2 untouched.
set local role attempt_grader;
select private.record_attempt_analytics('00000000-0000-4000-8000-000000510407', now() - interval '1 min');
reset role;
select ok(
  (select status = 'completed' from core.study_plan_items where id = '00000000-0000-4000-8000-000000510303')
  and (select status = 'pending' from core.study_plan_items where id = '00000000-0000-4000-8000-000000510304')
  and (select status = 'skipped' from core.study_plan_items where id = '00000000-0000-4000-8000-000000510305')
  and (select status = 'pending' from core.study_plan_items where id = '00000000-0000-4000-8000-000000510306')
  and (select count(*) = 0 from core.study_plan_item_attempts where plan_item_id = '00000000-0000-4000-8000-000000510306'),
  'End-to-end record_attempt_analytics completes retest (0q target) and leaves theory/skipped/S2 untouched'
);

-- 10. User with only archived plan returns cleanly without linking.
set local role attempt_grader;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000510003"}';
select private.sync_study_plan_progress('00000000-0000-4000-8000-000000510405');
reset role;
select ok(
  (select count(*) = 0 from core.study_plan_item_attempts where plan_item_id = '00000000-0000-4000-8000-000000510307'),
  'User with only archived plan returns cleanly with zero links'
);

reset request.jwt.claims;
select * from finish();
rollback;
