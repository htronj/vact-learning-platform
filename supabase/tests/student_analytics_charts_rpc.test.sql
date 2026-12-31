-- T044.1-T044.4: Verify `api.get_student_analytics_charts(text)` owner
-- scoping, period windows (`day`, `week`, `month`, `all`), `score_release_at`
-- exclusion on both series, invalid period rejection, and empty-user payload.
begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(10);

-- 1. Function ownership and execute privileges match `dashboard_reader`.
select ok(
  not has_function_privilege('anon', 'api.get_student_analytics_charts(text)', 'EXECUTE')
    and not has_function_privilege('service_role', 'api.get_student_analytics_charts(text)', 'EXECUTE')
    and has_function_privilege('authenticated', 'api.get_student_analytics_charts(text)', 'EXECUTE')
    and exists (
      select 1
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'api'
        and p.proname = 'get_student_analytics_charts'
        and pg_get_userbyid(p.proowner) = 'dashboard_reader'
    ),
  'api.get_student_analytics_charts is owned by dashboard_reader and restricted to authenticated'
);

-- Seed two students, 2 exams (released & locked) reusing a published math question.
do $$
declare
  v_u1 uuid := '00000000-0000-4000-8000-000000441001';
  v_u2 uuid := '00000000-0000-4000-8000-000000441002';
  v_u3 uuid := '00000000-0000-4000-8000-000000441003';
  v_teacher uuid := '00000000-0000-4000-8000-000000000003';
  v_math uuid;
  v_role_student uuid;
  v_exam_rel uuid := '00000000-0000-4000-8000-000000441101';
  v_exam_lock uuid := '00000000-0000-4000-8000-000000441102';
  v_ev_rel uuid := '00000000-0000-4000-8000-000000441201';
  v_ev_lock uuid := '00000000-0000-4000-8000-000000441202';
  v_sec uuid;
  v_qv_id uuid;
  v_opt_id uuid;
  v_a_old uuid := '00000000-0000-4000-8000-000000441601';
  v_a_mid uuid := '00000000-0000-4000-8000-000000441602';
  v_a_recent uuid := '00000000-0000-4000-8000-000000441603';
  v_a_lock uuid := '00000000-0000-4000-8000-000000441604';
  v_aq1 uuid := '00000000-0000-4000-8000-000000441701';
  v_aq2 uuid := '00000000-0000-4000-8000-000000441702';
  v_aq3 uuid := '00000000-0000-4000-8000-000000441703';
  v_aq4 uuid := '00000000-0000-4000-8000-000000441704';
  v_now timestamptz := pg_catalog.clock_timestamp();
begin
  select id into v_math from core.subjects where code = 'math';
  select id into v_role_student from core.roles where name = 'Student';

  select qv.id into v_qv_id
  from core.question_versions qv
  join core.questions q on q.id = qv.question_id
  where qv.subject_id = v_math
    and qv.version_status = 'published'
    and q.status = 'published'
    and exists (select 1 from core.question_options o where o.question_version_id = qv.id)
  order by qv.id
  limit 1;

  select o.id into v_opt_id
  from core.question_options o
  where o.question_version_id = v_qv_id
  order by o.sort_order, o.id
  limit 1;

  insert into auth.users (id, aud, role, email) values
    (v_u1, 'authenticated', 'authenticated', 'charts-u1@example.test'),
    (v_u2, 'authenticated', 'authenticated', 'charts-u2@example.test'),
    (v_u3, 'authenticated', 'authenticated', 'charts-u3@example.test');
  insert into core.profiles (user_id, full_name) values
    (v_u1, 'Student Charts 1'),
    (v_u2, 'Student Charts 2'),
    (v_u3, 'Student Charts 3')
  on conflict (user_id) do update set full_name = excluded.full_name;
  insert into core.user_roles (user_id, role_id) values
    (v_u1, v_role_student),
    (v_u2, v_role_student),
    (v_u3, v_role_student)
  on conflict (user_id, role_id) do nothing;

  -- Student 3: released-only fast path with two daily rows in the same ISO week.
  insert into core.daily_learning_stats (
    user_id, study_date, questions_answered, correct_count, wrong_count, blank_count, study_seconds
  ) values
    (v_u3, pg_catalog.date_trunc('week', (v_now at time zone 'UTC')::date::timestamp)::date - 7, 10, 7, 3, 1, 600),
    (v_u3, pg_catalog.date_trunc('week', (v_now at time zone 'UTC')::date::timestamp)::date - 6, 15, 12, 3, 2, 900);

  for i in 1..2 loop
    declare
      v_eid uuid := case i when 1 then v_exam_rel else v_exam_lock end;
      v_vid uuid := case i when 1 then v_ev_rel else v_ev_lock end;
      v_sr timestamptz := case i when 1 then null else v_now + interval '3 hours' end;
    begin
      insert into core.exams (id, title, exam_type, created_by, status)
      values (v_eid, 'T044 Exam ' || i, 'full_mock', v_teacher, 'draft');
      insert into core.exam_versions (id, exam_id, version_no, version_status, duration_minutes, scoring_method, score_release_at)
      values (v_vid, v_eid, 1, 'draft', 150, 'vact_standard', v_sr);
      insert into core.exam_sections (exam_version_id, subject_id, title, sort_order)
      values (v_vid, v_math, 'Toán học', 1) returning id into v_sec;
      insert into core.exam_questions (exam_section_id, question_version_id, points, sort_order)
      values (v_sec, v_qv_id, 10.00, 1);
      update core.exam_versions set version_status = 'published', published_at = v_now where id = v_vid;
      update core.exams set status = 'published' where id = v_eid;
    end;
  end loop;

  -- 3 released attempts: 90 days ago, 15 days ago, 2 days ago + 1 locked attempt today.
  insert into core.attempts (
    id, user_id, exam_version_id, mode, status, started_at, expires_at, submitted_at, finalized_at, raw_score, max_score
  ) values
    (v_a_old, v_u1, v_ev_rel, 'EXAM', 'GRADED', v_now - interval '90 days', v_now - interval '90 days' + interval '150 minutes', v_now - interval '90 days', v_now - interval '90 days', 600, 1200),
    (v_a_mid, v_u1, v_ev_rel, 'EXAM', 'GRADED', v_now - interval '15 days', v_now - interval '15 days' + interval '150 minutes', v_now - interval '15 days', v_now - interval '15 days', 720, 1200),
    (v_a_recent, v_u1, v_ev_rel, 'EXAM', 'GRADED', v_now - interval '2 days', v_now - interval '2 days' + interval '150 minutes', v_now - interval '2 days', v_now - interval '2 days', 840, 1200),
    (v_a_lock, v_u1, v_ev_lock, 'EXAM', 'GRADED', v_now - interval '10 minutes', v_now + interval '140 minutes', v_now - interval '5 minutes', v_now - interval '5 minutes', 1200, 1200);

  insert into core.attempt_questions (id, attempt_id, question_version_id, sort_order, points) values
    (v_aq1, v_a_old, v_qv_id, 1, 10),
    (v_aq2, v_a_mid, v_qv_id, 1, 10),
    (v_aq3, v_a_recent, v_qv_id, 1, 10),
    (v_aq4, v_a_lock, v_qv_id, 1, 10);

  insert into core.attempt_answers (attempt_question_id, selected_option_id, is_correct, awarded_points, time_spent_seconds) values
    (v_aq1, v_opt_id, false, 0, 60),
    (v_aq2, v_opt_id, true, 10, 45),
    (v_aq3, v_opt_id, true, 10, 30),
    (v_aq4, v_opt_id, true, 10, 20);
end $$;

set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000441001"}';

-- 2. 'day' period returns only the 2-day-old released attempt (excludes locked, 15d, 90d).
select ok(
  (
    select d->>'period' = 'day'
      and d->>'bucket_unit' = 'day'
      and jsonb_array_length(d->'score_series') = 1
      and (d->'score_series'->0->>'raw_score')::numeric = 840
      and jsonb_array_length(d->'question_series') = 1
      and (d->'question_series'->0->>'answered_count')::integer = 1
      and (d->'question_series'->0->>'correct_count')::integer = 1
    from (select api.get_student_analytics_charts('day') as d) s
  ),
  'day period returns only recent 7-day released score & question counts (excludes locked attempt)'
);

-- 3. 'month' period returns 2 released attempts (15d and 2d) in chronological order.
select ok(
  (
    select d->>'period' = 'month'
      and d->>'bucket_unit' = 'day'
      and jsonb_array_length(d->'score_series') = 2
      and (d->'score_series'->0->>'raw_score')::numeric = 720
      and (d->'score_series'->1->>'raw_score')::numeric = 840
      and jsonb_array_length(d->'question_series') = 2
    from (select api.get_student_analytics_charts('month') as d) s
  ),
  'month period returns 30-day released attempts chronologically'
);

-- 4. 'week' period uses weekly buckets and excludes the 90-day-old attempt and locked attempt.
select ok(
  (
    select d->>'period' = 'week'
      and d->>'bucket_unit' = 'week'
      and jsonb_array_length(d->'score_series') = 2
      and (
        select coalesce(sum((item->>'answered_count')::integer), 0)
        from jsonb_array_elements(d->'question_series') item
      ) = 2
    from (select api.get_student_analytics_charts('week') as d) s
  ),
  'week period returns 8-week weekly buckets excluding locked and >8w attempts'
);

-- 5. 'all' period returns all 3 released attempts (600, 720, 840) and excludes locked (1200).
select ok(
  (
    select d->>'period' = 'all'
      and d->>'bucket_unit' = 'week'
      and jsonb_array_length(d->'score_series') = 3
      and (d->'score_series'->0->>'raw_score')::numeric = 600
      and (d->'score_series'->1->>'raw_score')::numeric = 720
      and (d->'score_series'->2->>'raw_score')::numeric = 840
      and (
        select coalesce(sum((item->>'answered_count')::integer), 0)
        from jsonb_array_elements(d->'question_series') item
      ) = 3
    from (select api.get_student_analytics_charts('all') as d) s
  ),
  'all period returns all released attempts and never leaks locked attempt into charts'
);

-- 6. Invalid period is rejected with SQLSTATE 22023.
select throws_ok(
  $$select api.get_student_analytics_charts('century')$$,
  '22023',
  'invalid analytics period',
  'invalid period raises 22023'
);

-- 7. Student 2 receives isolated empty chart arrays.
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000441002"}';
select ok(
  (
    select jsonb_array_length(d->'score_series') = 0
      and jsonb_array_length(d->'question_series') = 0
    from (select api.get_student_analytics_charts('all') as d) s
  ),
  'Student 2 receives empty isolated chart series'
);

-- 8. Populated payload (Student 1) never contains forbidden answer/grading keys.
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000441001"}';
select ok(
  (
    select jsonb_array_length(d->'score_series') = 3
      and not (d::text ~* '"(correct_option_id|is_correct|awarded_points|explanation|hint)"')
    from (select api.get_student_analytics_charts('all') as d) s
  ),
  'populated Student 1 payload contains zero forbidden keys'
);

-- 9. Fast path (Student 3, no unreleased attempts) sums daily_learning_stats into ISO-week buckets.
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000441003"}';
select ok(
  (
    select jsonb_array_length(d->'question_series') = 1
      and (d->'question_series'->0->>'answered_count')::integer = 25
      and (d->'question_series'->0->>'correct_count')::integer = 19
      and (d->'question_series'->0->>'wrong_count')::integer = 6
      and (d->'question_series'->0->>'blank_count')::integer = 3
    from (select api.get_student_analytics_charts('week') as d) s
  ),
  'fast path sums multiple daily_learning_stats rows in the same ISO week'
);

-- 10. Unauthenticated call raises 42501.
set local request.jwt.claims = '{"role":"authenticated"}';
select throws_ok(
  $$select api.get_student_analytics_charts('month')$$,
  '42501',
  'authentication required',
  'unauthenticated call raises 42501'
);

reset role;
reset request.jwt.claims;

select * from finish();
rollback;
