-- T043.1: Verify `api.get_student_dashboard()` least-privilege role
-- (`dashboard_reader`), cross-user isolation, unreleased score masking,
-- exact 5 metric groups on fixture data, and empty new-student onboarding state.
begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(8);

-- 1. `dashboard_reader` is least-privilege and cannot touch private keys, awarded_points, explanations, hints, is_primary, or writes.
select ok(
  not has_any_column_privilege('dashboard_reader', 'private.question_answer_keys', 'SELECT')
    and not has_column_privilege('dashboard_reader', 'core.attempt_answers', 'awarded_points', 'SELECT')
    and not has_column_privilege('dashboard_reader', 'core.question_versions', 'explanation', 'SELECT')
    and not has_column_privilege('dashboard_reader', 'core.question_versions', 'hint', 'SELECT')
    and not has_column_privilege('dashboard_reader', 'core.question_topics', 'is_primary', 'SELECT')
    and not has_column_privilege('dashboard_reader', 'core.student_topic_stats', 'total_weight', 'SELECT')
    and not has_table_privilege('dashboard_reader', 'core.attempts', 'INSERT, UPDATE, DELETE')
    and not has_table_privilege('dashboard_reader', 'core.student_settings', 'INSERT, UPDATE, DELETE')
    and not has_table_privilege('dashboard_reader', 'core.student_subject_stats', 'INSERT, UPDATE, DELETE')
    and not has_table_privilege('dashboard_reader', 'core.student_topic_stats', 'INSERT, UPDATE, DELETE')
    and not has_table_privilege('dashboard_reader', 'core.daily_learning_stats', 'INSERT, UPDATE, DELETE'),
  'dashboard_reader has zero access to answer keys, awarded_points, explanations, hints, is_primary, unused columns, or writes'
);

-- 2. RPC is not callable by anon/service_role and owned by dashboard_reader.
select ok(
  not has_function_privilege('anon', 'api.get_student_dashboard()', 'EXECUTE')
    and not has_function_privilege('service_role', 'api.get_student_dashboard()', 'EXECUTE')
    and has_function_privilege('authenticated', 'api.get_student_dashboard()', 'EXECUTE')
    and exists (
      select 1
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'api'
        and p.proname = 'get_student_dashboard'
        and pg_get_userbyid(p.proowner) = 'dashboard_reader'
    ),
  'api.get_student_dashboard is owned by dashboard_reader and restricted to authenticated'
);

-- Seed:
--   Student 1: settings (target 950, exam_date 2027-05-09), 2 released exams (10/20 and 20/20),
--              1 unreleased exam (20/20, score_release_at = +2h), 1 active IN_PROGRESS attempt.
--   Student 2: brand new empty student (zero attempts, zero stats, zero settings).
do $$
declare
  v_math uuid;
  v_teacher uuid := '00000000-0000-4000-8000-000000000003';
  v_s1 uuid := '00000000-0000-4000-8000-000000431001';
  v_s2 uuid := '00000000-0000-4000-8000-000000431002';
  v_student_role uuid;
  v_e_open uuid := '00000000-0000-4000-8000-000000431101';
  v_v_open uuid := '00000000-0000-4000-8000-000000431201';
  v_e_lock uuid := '00000000-0000-4000-8000-000000431102';
  v_v_lock uuid := '00000000-0000-4000-8000-000000431202';
  v_sec uuid;
  v_a1 uuid;
  v_a2 uuid;
  v_a_lock uuid;
  v_a_inprog uuid;
  v_items jsonb;
begin
  select id into v_math from core.subjects where code = 'math';
  select id into v_student_role from core.roles where name = 'Student';

  insert into auth.users (id, aud, role, email)
  values
    (v_s1, 'authenticated', 'authenticated', 't0431-s1@example.test'),
    (v_s2, 'authenticated', 'authenticated', 't0431-s2@example.test');
  insert into core.profiles (user_id, full_name)
  values (v_s1, 'T043.1 Student 1'), (v_s2, 'T043.1 Student 2')
  on conflict (user_id) do update set full_name = excluded.full_name;
  insert into core.user_roles (user_id, role_id)
  values (v_s1, v_student_role), (v_s2, v_student_role)
  on conflict (user_id, role_id) do nothing;

  insert into core.student_settings (user_id, target_score, exam_date, daily_study_minutes)
  values (v_s1, 950, date '2027-05-09', 45)
  on conflict (user_id) do update
    set target_score = excluded.target_score,
        exam_date = excluded.exam_date,
        daily_study_minutes = excluded.daily_study_minutes;

  -- Create open exam (2 math questions, 10 pts each) and locked exam (score_release_at = +2h).
  for i in 1..2 loop
    declare
      v_eid uuid := case i when 1 then v_e_open else v_e_lock end;
      v_vid uuid := case i when 1 then v_v_open else v_v_lock end;
      v_sr timestamptz := case i when 1 then null else now() + interval '2 hours' end;
    begin
      insert into core.exams (id, title, exam_type, created_by, status)
      values (v_eid, 'T043.1 Exam ' || i, 'full_mock', v_teacher, 'draft');
      insert into core.exam_versions (id, exam_id, version_no, version_status, duration_minutes, scoring_method, score_release_at)
      values (v_vid, v_eid, 1, 'draft', 30, 'vact_standard', v_sr);
      insert into core.exam_sections (exam_version_id, subject_id, title, sort_order)
      values (v_vid, v_math, 'Toán học', 1) returning id into v_sec;
      insert into core.exam_questions (exam_section_id, question_version_id, points, sort_order)
      select v_sec, p.qv_id, 10.00, p.rn
      from (
        select qv.id as qv_id, row_number() over (order by qv.id) as rn
        from core.question_versions qv
        join core.questions q on q.id = qv.question_id
        where qv.subject_id = v_math
          and qv.version_status = 'published'
          and q.status = 'published'
          and exists (select 1 from private.question_answer_keys k where k.question_version_id = qv.id)
        order by qv.id
        limit 2
      ) p;
      update core.exam_versions set version_status = 'published', published_at = now() where id = v_vid;
      update core.exams set status = 'published' where id = v_eid;
    end;
  end loop;

  perform set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', v_s1)::text, true);
  execute 'set local role authenticated';
  select attempt_id into v_a1 from api.start_attempt(v_e_open, 'EXAM', v_v_open);
  select attempt_id into v_a2 from api.start_attempt(v_e_open, 'EXAM', v_v_open);
  select attempt_id into v_a_lock from api.start_attempt(v_e_lock, 'EXAM', v_v_lock);
  select attempt_id into v_a_inprog from api.start_attempt(v_e_open, 'EXAM', v_v_open);
  execute 'reset role';

  -- Submit A1 (2/2 -> 20/20), A2 (1/2 -> 10/20), A_LOCK (2/2 -> unreleased).
  for i in 1..3 loop
    declare
      v_aid uuid := case i when 1 then v_a1 when 2 then v_a2 else v_a_lock end;
      v_ok_lim integer := case i when 2 then 1 else 2 end;
    begin
      select pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'attempt_question_id', p.aq_id,
          'selected_option_id', case when p.rn <= v_ok_lim then p.ok_id else p.wrong_id end,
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
      perform api.save_attempt_answers(v_aid, 0, v_items, 't0431-save-' || i, repeat('a', 64));
      perform api.submit_attempt(v_aid, 't0431-sub-' || i, repeat('b', 64));
      execute 'reset role';
    end;
  end loop;

  perform set_config('test.a1', v_a1::text, true);
  perform set_config('test.a2', v_a2::text, true);
  perform set_config('test.a_lock', v_a_lock::text, true);
  perform set_config('test.a_inprog', v_a_inprog::text, true);
end;
$$;

-- 3. Unauthenticated caller is rejected with 42501.
reset role;
reset request.jwt.claims;
select throws_ok(
  $$select api.get_student_dashboard()$$,
  '42501', 'authentication required', 'Unauthenticated call to get_student_dashboard is rejected'
);

-- 4. Student 1 sees exact scores, practiced summary, settings, active attempt, and 4 subjects.
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000431001"}';

select ok(
  (
    select (d->>'has_data')::boolean = true
      and d->'latest_score'->>'attempt_id' = current_setting('test.a2')
      and (d->'latest_score'->>'raw_score')::numeric = 10.00
      and d->'highest_score'->>'attempt_id' = current_setting('test.a1')
      and (d->'highest_score'->>'raw_score')::numeric = 20.00
      -- Only released attempts A1 (2/2) + A2 (1/2) count; locked A_LOCK (2/2) leaks zero bits.
      and (d->'summary'->>'total_practiced_questions')::integer = 4
      and (d->'summary'->>'total_correct')::integer = 3
      and (d->'summary'->>'total_wrong')::integer = 1
      and (d->'summary'->>'total_blank')::integer = 0
      and (d->'summary'->>'overall_accuracy')::numeric = 75.00
      and (d->'summary'->>'streak_days')::integer >= 1
      and (d->'settings'->>'target_score')::numeric = 950
      and d->'settings'->>'exam_date' = '2027-05-09'
      and d->'in_progress_attempt'->>'attempt_id' = current_setting('test.a_inprog')
      and jsonb_array_length(d->'subjects') = 4
      and exists (
        select 1
        from jsonb_array_elements(d->'subjects') subj
        where subj->>'code' = 'math'
          and (subj->>'total_answered')::integer = 4
          and (subj->>'total_correct')::integer = 3
          and (subj->>'accuracy')::numeric = 75.00
      )
    from (select api.get_student_dashboard() as d) s
  ),
  'Student 1 dashboard excludes unreleased A_LOCK from summary and subjects aggregates'
);

-- 5. Unreleased score_release_at attempt has raw_score masked to JSON null in recent_activity.
select ok(
  (
    select exists (
      select 1
      from jsonb_array_elements(api.get_student_dashboard()->'recent_activity') item
      where item->>'attempt_id' = current_setting('test.a_lock')
        and jsonb_typeof(item->'raw_score') = 'null'
    )
  ),
  'Unreleased attempt raw_score is masked to null in recent_activity'
);

-- 6. In-progress attempt raw_score is masked to JSON null in recent_activity.
select ok(
  (
    select exists (
      select 1
      from jsonb_array_elements(api.get_student_dashboard()->'recent_activity') item
      where item->>'attempt_id' = current_setting('test.a_inprog')
        and jsonb_typeof(item->'raw_score') = 'null'
    )
  ),
  'In-progress attempt raw_score is masked to null in recent_activity'
);

-- 7. Student 2 (new empty student) gets isolated has_data = false with null scores/settings.
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000431002"}';
select ok(
  (
    select (d->>'has_data')::boolean = false
      and jsonb_typeof(d->'latest_score') = 'null'
      and jsonb_typeof(d->'highest_score') = 'null'
      and jsonb_typeof(d->'in_progress_attempt') = 'null'
      and (d->'summary'->>'total_practiced_questions')::integer = 0
      and jsonb_typeof(d->'summary'->'overall_accuracy') = 'null'
      and (d->'summary'->>'streak_days')::integer = 0
      and jsonb_typeof(d->'settings'->'target_score') = 'null'
      and jsonb_typeof(d->'settings'->'exam_date') = 'null'
      and jsonb_array_length(d->'recent_activity') = 0
      and jsonb_array_length(d->'subjects') = 4
    from (select api.get_student_dashboard() as d) s
  ),
  'New Student 2 receives isolated has_data = false dashboard with zero leakage from Student 1'
);

-- 8. Dashboard RPC never includes forbidden answer/grading keys.
select ok(
  not (
    api.get_student_dashboard()::text ~* '"(correct_option_id|is_correct|awarded_points|explanation|hint)"'
  ),
  'api.get_student_dashboard payload contains zero answer/grading/explanation keys'
);

reset role;
reset request.jwt.claims;

select * from finish();
rollback;
