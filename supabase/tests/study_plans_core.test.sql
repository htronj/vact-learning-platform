-- T049.1 / T049.3: Verify `core.study_plans`, `core.study_plan_items`,
-- `core.study_plan_item_attempts`, `core.recommendations` RLS & zero direct
-- Data API grants, least-privilege `study_plan_manager`, save/reload
-- persistence, archiving, partial unique active-plan index, branch visibility
-- on BOTH reads and writes, lesson visibility/topic ownership, strict JSONB
-- validation (`22023`), `score_release_at` non-leakage on inputs, cross-user
-- isolation, UNIQUE slot enforcement, and role checks.
begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(30);

-- 1. All 4 tables exist in core with RLS enabled and zero direct API privileges.
select ok(
  (
    select count(*) = 4
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'core'
      and c.relname in ('study_plans', 'study_plan_items', 'study_plan_item_attempts', 'recommendations')
      and c.relrowsecurity = true
  )
  and not has_any_column_privilege('anon', 'core.study_plans', 'SELECT')
  and not has_any_column_privilege('authenticated', 'core.study_plans', 'SELECT')
  and not has_any_column_privilege('authenticated', 'core.study_plans', 'INSERT')
  and not has_any_column_privilege('authenticated', 'core.study_plans', 'UPDATE')
  and not has_table_privilege('authenticated', 'core.study_plans', 'DELETE')
  and not has_any_column_privilege('authenticated', 'core.study_plan_items', 'SELECT')
  and not has_any_column_privilege('authenticated', 'core.study_plan_items', 'INSERT')
  and not has_any_column_privilege('authenticated', 'core.study_plan_items', 'UPDATE')
  and not has_table_privilege('authenticated', 'core.study_plan_items', 'DELETE')
  and not has_any_column_privilege('authenticated', 'core.study_plan_item_attempts', 'SELECT')
  and not has_any_column_privilege('authenticated', 'core.study_plan_item_attempts', 'INSERT')
  and not has_any_column_privilege('authenticated', 'core.study_plan_item_attempts', 'UPDATE')
  and not has_table_privilege('authenticated', 'core.study_plan_item_attempts', 'DELETE')
  and not has_any_column_privilege('authenticated', 'core.recommendations', 'SELECT')
  and not has_any_column_privilege('authenticated', 'core.recommendations', 'INSERT')
  and not has_any_column_privilege('authenticated', 'core.recommendations', 'UPDATE')
  and not has_table_privilege('authenticated', 'core.recommendations', 'DELETE'),
  'All 4 study-plan tables exist in core with RLS enabled and zero direct API grants'
);

-- 2. RPC execute restrictions: authenticated only; anon & service_role denied.
select ok(
  not has_function_privilege('anon', 'api.get_my_study_plan()', 'EXECUTE')
    and not has_function_privilege('service_role', 'api.get_my_study_plan()', 'EXECUTE')
    and has_function_privilege('authenticated', 'api.get_my_study_plan()', 'EXECUTE')
    and not has_function_privilege('anon', 'api.save_my_study_plan(text, date, date, text, jsonb, jsonb)', 'EXECUTE')
    and not has_function_privilege('service_role', 'api.save_my_study_plan(text, date, date, text, jsonb, jsonb)', 'EXECUTE')
    and has_function_privilege('authenticated', 'api.save_my_study_plan(text, date, date, text, jsonb, jsonb)', 'EXECUTE')
    and not has_function_privilege('anon', 'api.get_study_plan_inputs()', 'EXECUTE')
    and not has_function_privilege('service_role', 'api.get_study_plan_inputs()', 'EXECUTE')
    and has_function_privilege('authenticated', 'api.get_study_plan_inputs()', 'EXECUTE'),
  'Study plan RPCs are restricted to authenticated callers (denied to anon and service_role)'
);

do $$
declare
  v_math uuid;
  v_role_student uuid;
  v_s1 uuid := '00000000-0000-4000-8000-000000491001';
  v_s2 uuid := '00000000-0000-4000-8000-000000491002';
  v_norole uuid := '00000000-0000-4000-8000-000000491003';
  v_topic uuid := '00000000-0000-4000-8000-000000491101';
  v_topic_other uuid := '00000000-0000-4000-8000-000000491102';
  v_topic_draft uuid := '00000000-0000-4000-8000-000000491103';
  v_topic_hidden_parent uuid := '00000000-0000-4000-8000-000000491104';
  v_topic_under_hidden uuid := '00000000-0000-4000-8000-000000491105';
  v_lesson_pub uuid := '00000000-0000-4000-8000-000000491201';
  v_lesson_draft uuid := '00000000-0000-4000-8000-000000491202';
  v_lesson_other uuid := '00000000-0000-4000-8000-000000491203';
  v_exam uuid := '00000000-0000-4000-8000-000000491301';
  v_ev_future uuid := '00000000-0000-4000-8000-000000491302';
  v_att_unrel uuid := '00000000-0000-4000-8000-000000491303';
begin
  select id into v_math from core.subjects where code = 'math';
  select id into v_role_student from core.roles where name = 'Student';

  insert into auth.users (id, aud, role, email) values
    (v_s1, 'authenticated', 'authenticated', 't0491-s1@example.test'),
    (v_s2, 'authenticated', 'authenticated', 't0491-s2@example.test'),
    (v_norole, 'authenticated', 'authenticated', 't0491-norole@example.test');
  insert into core.profiles (user_id, full_name) values
    (v_s1, 'T049.1 Student 1'),
    (v_s2, 'T049.1 Student 2'),
    (v_norole, 'T049.1 No Role')
  on conflict (user_id) do update set full_name = excluded.full_name;
  insert into core.user_roles (user_id, role_id) values
    (v_s1, v_role_student),
    (v_s2, v_role_student)
  on conflict (user_id, role_id) do nothing;
  -- Ensure v_norole truly has zero roles (in case handle_new_user granted Student).
  delete from core.user_roles where user_id = v_norole;
  -- Ensure v_s2 has no student_settings row for null-settings check.
  delete from core.student_settings where user_id = v_s2;

  insert into core.student_settings (user_id, target_score, exam_date, daily_study_minutes)
  values (v_s1, 950, date '2027-05-09', 45)
  on conflict (user_id) do update
    set target_score = excluded.target_score,
        exam_date = excluded.exam_date,
        daily_study_minutes = excluded.daily_study_minutes;

  insert into core.topics (id, subject_id, name, sort_order, status, importance_score) values
    (v_topic, v_math, 'T049.1 Published Topic', 601, 'published', 85),
    (v_topic_other, v_math, 'T049.1 Other Published Topic', 602, 'published', 60),
    (v_topic_draft, v_math, 'T049.1 Draft Topic Secret', 603, 'draft', 90),
    (v_topic_hidden_parent, v_math, 'T049.1 Hidden Parent Secret', 604, 'archived', 70);
  insert into core.topics (id, subject_id, parent_id, name, sort_order, status, importance_score) values
    (v_topic_under_hidden, v_math, v_topic_hidden_parent, 'T049.1 Child Under Hidden Secret', 605, 'published', 80);

  insert into core.lessons (id, topic_id, title, content, status, created_by) values
    (v_lesson_pub, v_topic, 'T049.1 Published Lesson', 'Content ok', 'published', v_s1),
    (v_lesson_draft, v_topic, 'T049.1 Draft Lesson Secret', 'Draft content', 'draft', v_s1),
    (v_lesson_other, v_topic_other, 'T049.1 Other Topic Lesson', 'Other content', 'published', v_s1);

  -- Poison student_topic_stats for v_s1 alongside an unreleased finalized attempt
  -- to prove get_study_plan_inputs falls back to released-only computation.
  insert into core.student_topic_stats (user_id, topic_id, attempts_count, mastery_score, last_practiced_at)
  values (v_s1, v_topic, 1, 88.77, now() - interval '1 hour');

  insert into core.exams (id, title, exam_type, status, created_by)
  values (v_exam, 'T049.1 Unreleased Exam', 'full_mock', 'published', v_s1);
  insert into core.exam_versions (id, exam_id, version_no, version_status, published_at, duration_minutes, score_release_at)
  values (v_ev_future, v_exam, 1, 'published', now() - interval '3 hours', 150, now() + interval '7 days');
  insert into core.attempts (id, user_id, exam_version_id, mode, status, started_at, expires_at, submitted_at, finalized_at, raw_score, max_score)
  values (v_att_unrel, v_s1, v_ev_future, 'EXAM', 'GRADED', now() - interval '2 hours', now() + interval '1 hour', now() - interval '1 hour', now() - interval '1 hour', 50, 100);

  perform set_config('test.t0491_topic', v_topic::text, true);
  perform set_config('test.t0491_topic_other', v_topic_other::text, true);
  perform set_config('test.t0491_topic_draft', v_topic_draft::text, true);
  perform set_config('test.t0491_topic_under_hidden', v_topic_under_hidden::text, true);
  perform set_config('test.t0491_lesson_pub', v_lesson_pub::text, true);
  perform set_config('test.t0491_lesson_draft', v_lesson_draft::text, true);
  perform set_config('test.t0491_lesson_other', v_lesson_other::text, true);
end $$;

set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000491001"}';

-- 3. Save a 7-day plan with published lesson + recommendation and verify readback.
select ok(
  (
    select res->'plan'->>'title' = 'Lộ trình 7 ngày hướng tới 950 điểm'
      and jsonb_array_length(res->'plan'->'items') = 1
      and res->'plan'->'items'->0->>'lesson_id' = current_setting('test.t0491_lesson_pub')
      and res->'plan'->'items'->0->>'lesson_title' = 'T049.1 Published Lesson'
      and jsonb_array_length(res->'recommendations') = 1
      and (res->'settings'->>'daily_study_minutes')::integer = 45
    from (
      select api.save_my_study_plan(
        'Lộ trình 7 ngày hướng tới 950 điểm',
        date '2026-12-31',
        date '2027-01-06',
        'v1.0.0',
        jsonb_build_array(
          jsonb_build_object(
            'topic_id', current_setting('test.t0491_topic'),
            'lesson_id', current_setting('test.t0491_lesson_pub'),
            'task_type', 'theory',
            'scheduled_date', '2026-12-31',
            'target_questions', 0,
            'reason', 'Củng cố nền tảng chuyên đề ưu tiên.'
          )
        ),
        jsonb_build_array(
          jsonb_build_object(
            'topic_id', current_setting('test.t0491_topic'),
            'recommendation_type', 'diagnostic',
            'priority_score', null,
            'reason', 'Chưa đủ dữ liệu, cần làm chẩn đoán.'
          )
        )
      ) as res
    ) s
  ),
  'Student 1 can save a study plan with a published lesson and recommendation'
);

-- 4. Persisted plan survives subsequent read calls (reload).
select ok(
  (
    select api.get_my_study_plan()->'plan'->>'title' = 'Lộ trình 7 ngày hướng tới 950 điểm'
      and jsonb_array_length(api.get_my_study_plan()->'plan'->'items') = 1
  ),
  'api.get_my_study_plan returns persisted active plan'
);

-- 5. api.get_study_plan_inputs exposes published topic, excludes draft/hidden-branch topics,
--    and suppresses unreleased mastery_score & last_practiced_at.
select ok(
  exists (
    select 1
    from jsonb_array_elements(api.get_study_plan_inputs()->'topics') item
    where item->>'topic_id' = current_setting('test.t0491_topic')
      and (item->>'importance_score')::numeric = 85
      and jsonb_typeof(item->'mastery_score') = 'null'
      and jsonb_typeof(item->'last_practiced_at') = 'null'
  )
  and not exists (
    select 1
    from jsonb_array_elements(api.get_study_plan_inputs()->'topics') item
    where item->>'topic_id' in (
      current_setting('test.t0491_topic_draft'),
      current_setting('test.t0491_topic_under_hidden')
    )
  ),
  'api.get_study_plan_inputs enforces branch visibility and score_release_at non-leakage'
);

-- 6. Draft topic and child under hidden parent are rejected on write with 22023.
select throws_ok(
  format(
    $$select api.save_my_study_plan(
      'Bad draft topic', date '2026-12-31', date '2027-01-06', 'v1.0.0',
      jsonb_build_array(jsonb_build_object('topic_id', %L, 'task_type', 'theory', 'scheduled_date', '2026-12-31', 'target_questions', 0, 'reason', 'r1')),
      '[]'::jsonb
    )$$,
    current_setting('test.t0491_topic_draft')
  ),
  '22023',
  null,
  'Draft topic is rejected in save_my_study_plan with 22023'
);

select throws_ok(
  format(
    $$select api.save_my_study_plan(
      'Bad hidden child', date '2026-12-31', date '2027-01-06', 'v1.0.0',
      '[]'::jsonb,
      jsonb_build_array(jsonb_build_object('topic_id', %L, 'recommendation_type', 'diagnostic', 'priority_score', null, 'reason', 'r1'))
    )$$,
    current_setting('test.t0491_topic_under_hidden')
  ),
  '22023',
  null,
  'Topic under hidden parent is rejected in recommendation with 22023'
);

-- 7. Draft lesson and lesson belonging to another topic are rejected with 22023.
select throws_ok(
  format(
    $$select api.save_my_study_plan(
      'Bad draft lesson', date '2026-12-31', date '2027-01-06', 'v1.0.0',
      jsonb_build_array(jsonb_build_object('topic_id', %L, 'lesson_id', %L, 'task_type', 'theory', 'scheduled_date', '2026-12-31', 'target_questions', 0, 'reason', 'r1')),
      '[]'::jsonb
    )$$,
    current_setting('test.t0491_topic'),
    current_setting('test.t0491_lesson_draft')
  ),
  '22023',
  null,
  'Draft lesson is rejected in save_my_study_plan with 22023'
);

select throws_ok(
  format(
    $$select api.save_my_study_plan(
      'Bad other lesson', date '2026-12-31', date '2027-01-06', 'v1.0.0',
      jsonb_build_array(jsonb_build_object('topic_id', %L, 'lesson_id', %L, 'task_type', 'theory', 'scheduled_date', '2026-12-31', 'target_questions', 0, 'reason', 'r1')),
      '[]'::jsonb
    )$$,
    current_setting('test.t0491_topic'),
    current_setting('test.t0491_lesson_other')
  ),
  '22023',
  null,
  'Lesson belonging to another topic is rejected in save_my_study_plan with 22023'
);

-- 8. Unpublishing a previously linked lesson hides its lesson_id/title on read.
reset role;
update core.lessons set status = 'draft' where id = current_setting('test.t0491_lesson_pub')::uuid;
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000491001"}';

select ok(
  (
    select jsonb_typeof(api.get_my_study_plan()->'plan'->'items'->0->'lesson_id') = 'null'
      and jsonb_typeof(api.get_my_study_plan()->'plan'->'items'->0->'lesson_title') = 'null'
  ),
  'Unpublished lesson title and id are hidden on api.get_my_study_plan readback'
);

-- 9. Duplicate (plan_id, topic_id, scheduled_date, task_type) slot raises 23505.
select throws_ok(
  format(
    $$select api.save_my_study_plan(
      'Dup plan', date '2026-12-31', date '2027-01-06', 'v1.0.0',
      jsonb_build_array(
        jsonb_build_object('topic_id', %L, 'task_type', 'theory', 'scheduled_date', '2026-12-31', 'target_questions', 0, 'reason', 'r1'),
        jsonb_build_object('topic_id', %L, 'task_type', 'theory', 'scheduled_date', '2026-12-31', 'target_questions', 0, 'reason', 'r2')
      ),
      '[]'::jsonb
    )$$,
    current_setting('test.t0491_topic'),
    current_setting('test.t0491_topic')
  ),
  '23505',
  null,
  'Duplicate (plan_id, topic_id, scheduled_date, task_type) slot raises 23505'
);

-- 10. Invalid JSONB elements, out-of-range dates/scores/questions, and blank reasons raise 22023.
select throws_ok(
  $$select api.save_my_study_plan('Bad range', date '2027-01-06', date '2026-12-31', 'v1.0.0', '[]'::jsonb, '[]'::jsonb)$$,
  '22023', null, 'end_date < start_date raises 22023'
);

select throws_ok(
  $$select api.save_my_study_plan('Span > 90', date '2026-01-01', date '2026-06-01', 'v1.0.0', '[]'::jsonb, '[]'::jsonb)$$,
  '22023', null, 'Date span > 90 days raises 22023'
);

select throws_ok(
  $$select api.save_my_study_plan('Non-array', date '2026-12-31', date '2027-01-06', 'v1.0.0', '{}'::jsonb, '[]'::jsonb)$$,
  '22023', null, 'Non-array p_items raises 22023'
);

select throws_ok(
  $$select api.save_my_study_plan('Bad element', date '2026-12-31', date '2027-01-06', 'v1.0.0', '["not-an-object"]'::jsonb, '[]'::jsonb)$$,
  '22023', null, 'Non-object element in p_items raises 22023'
);

select throws_ok(
  $$select api.save_my_study_plan('Bad uuid', date '2026-12-31', date '2027-01-06', 'v1.0.0', '[{"topic_id":"not-a-uuid","task_type":"theory","scheduled_date":"2026-12-31","target_questions":0,"reason":"r1"}]'::jsonb, '[]'::jsonb)$$,
  '22023', null, 'Invalid UUID topic_id raises 22023'
);

select throws_ok(
  format(
    $$select api.save_my_study_plan(
      'Out of range date', date '2026-12-31', date '2027-01-06', 'v1.0.0',
      jsonb_build_array(jsonb_build_object('topic_id', %L, 'task_type', 'theory', 'scheduled_date', '2027-01-07', 'target_questions', 0, 'reason', 'r1')),
      '[]'::jsonb
    )$$,
    current_setting('test.t0491_topic')
  ),
  '22023', null, 'scheduled_date outside plan range raises 22023'
);

select throws_ok(
  format(
    $$select api.save_my_study_plan(
      'Neg questions', date '2026-12-31', date '2027-01-06', 'v1.0.0',
      jsonb_build_array(jsonb_build_object('topic_id', %L, 'task_type', 'practice', 'scheduled_date', '2026-12-31', 'target_questions', -1, 'reason', 'r1')),
      '[]'::jsonb
    )$$,
    current_setting('test.t0491_topic')
  ),
  '22023', null, 'Negative target_questions raises 22023'
);

select throws_ok(
  format(
    $$select api.save_my_study_plan(
      'Too many questions', date '2026-12-31', date '2027-01-06', 'v1.0.0',
      jsonb_build_array(jsonb_build_object('topic_id', %L, 'task_type', 'practice', 'scheduled_date', '2026-12-31', 'target_questions', 501, 'reason', 'r1')),
      '[]'::jsonb
    )$$,
    current_setting('test.t0491_topic')
  ),
  '22023', null, 'target_questions > 500 raises 22023'
);

select throws_ok(
  format(
    $$select api.save_my_study_plan(
      'Bad task_type', date '2026-12-31', date '2027-01-06', 'v1.0.0',
      jsonb_build_array(jsonb_build_object('topic_id', %L, 'task_type', 'invalid', 'scheduled_date', '2026-12-31', 'target_questions', 0, 'reason', 'r1')),
      '[]'::jsonb
    )$$,
    current_setting('test.t0491_topic')
  ),
  '22023', null, 'Invalid task_type raises 22023'
);

select throws_ok(
  format(
    $$select api.save_my_study_plan(
      'Blank reason', date '2026-12-31', date '2027-01-06', 'v1.0.0',
      jsonb_build_array(jsonb_build_object('topic_id', %L, 'task_type', 'theory', 'scheduled_date', '2026-12-31', 'target_questions', 0, 'reason', '   ')),
      '[]'::jsonb
    )$$,
    current_setting('test.t0491_topic')
  ),
  '22023', null, 'Blank item reason raises 22023'
);

select throws_ok(
  format(
    $$select api.save_my_study_plan(
      'Bad priority 100.004', date '2026-12-31', date '2027-01-06', 'v1.0.0',
      '[]'::jsonb,
      jsonb_build_array(jsonb_build_object('topic_id', %L, 'recommendation_type', 'priority', 'priority_score', 100.004, 'reason', 'r1'))
    )$$,
    current_setting('test.t0491_topic')
  ),
  '22023', null, 'priority_score 100.004 is rejected before rounding with 22023'
);

select throws_ok(
  format(
    $$select api.save_my_study_plan(
      'Bad priority NaN', date '2026-12-31', date '2027-01-06', 'v1.0.0',
      '[]'::jsonb,
      jsonb_build_array(jsonb_build_object('topic_id', %L, 'recommendation_type', 'priority', 'priority_score', 'NaN', 'reason', 'r1'))
    )$$,
    current_setting('test.t0491_topic')
  ),
  '22023', null, 'priority_score NaN raises 22023'
);

-- 11. Saving a 2nd plan archives old active plan and dismisses old active recommendations.
select ok(
  (
    select res->'plan'->>'title' = 'Second active plan'
      and jsonb_array_length(res->'recommendations') = 0
    from (
      select api.save_my_study_plan(
        'Second active plan', date '2027-01-01', date '2027-01-07', 'v1.0.0',
        '[]'::jsonb, '[]'::jsonb
      ) as res
    ) s
  ),
  'Saving a second plan supersedes the first active plan'
);

reset role;
select ok(
  (
    select count(*) = 1
    from core.study_plans
    where user_id = '00000000-0000-4000-8000-000000491001'
      and status = 'active'
  )
  and (
    select count(*) = 1
    from core.study_plans
    where user_id = '00000000-0000-4000-8000-000000491001'
      and status = 'archived'
  )
  and (
    select count(*) = 1
    from core.recommendations
    where user_id = '00000000-0000-4000-8000-000000491001'
      and status = 'dismissed'
  ),
  'Previous plan is archived and previous recommendation is dismissed'
);

-- 12. Partial unique index blocks two active plans for the same user.
select throws_ok(
  $$insert into core.study_plans (user_id, title, start_date, end_date, status, algorithm_version)
    values ('00000000-0000-4000-8000-000000491001', 'Illegal 2nd active', date '2027-01-01', date '2027-01-07', 'active', 'v1.0.0')$$,
  '23505', null, 'uq_study_plans_user_active prevents two active plans for the same user'
);

-- 13. Student 2 (no student_settings row) gets isolated empty plan & all-null settings.
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000491002"}';
select ok(
  (
    select jsonb_typeof(d->'plan') = 'null'
      and jsonb_array_length(d->'recommendations') = 0
      and jsonb_typeof(d->'settings'->'target_score') = 'null'
      and jsonb_typeof(d->'settings'->'exam_date') = 'null'
      and jsonb_typeof(d->'settings'->'daily_study_minutes') = 'null'
    from (select api.get_my_study_plan() as d) s
  ),
  'Student 2 receives isolated empty plan and all-null settings'
);

-- 14. Authenticated user with zero assigned roles is denied with 42501 on all 3 RPCs.
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000491003"}';
select throws_ok($$select api.get_my_study_plan()$$, '42501', 'assigned role required', 'No-role caller denied get_my_study_plan');
select throws_ok($$select api.save_my_study_plan('p', date '2026-12-31', date '2027-01-06', 'v1.0.0', '[]'::jsonb, '[]'::jsonb)$$, '42501', 'assigned role required', 'No-role caller denied save_my_study_plan');
select throws_ok($$select api.get_study_plan_inputs()$$, '42501', 'assigned role required', 'No-role caller denied get_study_plan_inputs');

reset role;
reset request.jwt.claims;

select * from finish();
rollback;
