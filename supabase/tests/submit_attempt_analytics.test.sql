-- T040.2 (🔒): Verify atomic analytics persistence across `api.submit_attempt`
-- and `private.finalize_expired_attempt`:
--   1. Multi-subject attempt records exact answered/correct/wrong/blank/accuracy
--      and daily stats (blanks tracked separately, never counted as wrong).
--   2. All-blank subject records `accuracy IS NULL` (NOT 0.00).
--   3. Replay submissions (same and different `mutation_id`) never double-count.
--   4. Offline-expired finalization records analytics once; later submit replay does not double-count.
--   5. Simulated SQL error in `daily_learning_stats` rolls back grading, attempt status,
--      mutation receipt, `student_subject_stats`, and `daily_learning_stats` atomically.
--   6. Ownership stays `attempt_grader` and helper is uncallable by Data API roles.
begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(14);

-- Use a fresh student UUID so pre-existing analytics rows (if any) never interfere.
do $$
declare
  v_s_id uuid := '00000000-0000-4000-8000-000000402001';
  v_s2_id uuid := '00000000-0000-4000-8000-000000402002';
  v_student_role uuid;
  v_teacher uuid := '00000000-0000-4000-8000-000000000003';
  v_math uuid;
  v_eng uuid;
  v_e_multi uuid := '00000000-0000-4000-8000-000000402101';
  v_v_multi uuid := '00000000-0000-4000-8000-000000402201';
  v_e_blank uuid := '00000000-0000-4000-8000-000000402102';
  v_v_blank uuid := '00000000-0000-4000-8000-000000402202';
  v_sec_math uuid;
  v_sec_eng uuid;
  v_sec_blank uuid;
  v_a_multi uuid;
  v_a_blank uuid;
  v_a_expired uuid;
  v_a_fail uuid;
  v_items jsonb;
begin
  select id into v_student_role from core.roles where name = 'Student';
  select id into v_math from core.subjects where code = 'math';
  select id into v_eng from core.subjects where code = 'en';

  -- Create synthetic auth users + profiles + Student role.
  insert into auth.users (id, aud, role, email)
  values
    (v_s_id, 'authenticated', 'authenticated', 't0402-s1@example.test'),
    (v_s2_id, 'authenticated', 'authenticated', 't0402-s2@example.test');
  insert into core.profiles (user_id, full_name)
  values (v_s_id, 'T040.2 Student 1'), (v_s2_id, 'T040.2 Student 2')
  on conflict (user_id) do update set full_name = excluded.full_name;
  insert into core.user_roles (user_id, role_id)
  values (v_s_id, v_student_role), (v_s2_id, v_student_role)
  on conflict (user_id, role_id) do nothing;

  -- Exam 1: 3 math questions + 1 english question.
  insert into core.exams (id, title, exam_type, created_by, status)
  values (v_e_multi, 'T040.2 Multi Subject', 'full_mock', v_teacher, 'draft');
  insert into core.exam_versions (id, exam_id, version_no, version_status, duration_minutes, scoring_method)
  values (v_v_multi, v_e_multi, 1, 'draft', 30, 'vact_standard');
  insert into core.exam_sections (exam_version_id, subject_id, title, sort_order)
  values (v_v_multi, v_math, 'Toán học', 1) returning id into v_sec_math;
  insert into core.exam_sections (exam_version_id, subject_id, title, sort_order)
  values (v_v_multi, v_eng, 'Tiếng Anh', 2) returning id into v_sec_eng;

  insert into core.exam_questions (exam_section_id, question_version_id, points, sort_order)
  select v_sec_math, p.qv_id, 10.00, p.rn
  from (
    select qv.id as qv_id, row_number() over (order by qv.id) as rn
    from core.question_versions qv
    join core.questions q on q.id = qv.question_id
    where qv.subject_id = v_math
      and qv.version_status = 'published'
      and q.status = 'published'
      and exists (select 1 from private.question_answer_keys k where k.question_version_id = qv.id)
    order by qv.id
    limit 3
  ) p;

  insert into core.exam_questions (exam_section_id, question_version_id, points, sort_order)
  select v_sec_eng, p.qv_id, 10.00, p.rn
  from (
    select qv.id as qv_id, row_number() over (order by qv.id) as rn
    from core.question_versions qv
    join core.questions q on q.id = qv.question_id
    where qv.subject_id = v_eng
      and qv.version_status = 'published'
      and q.status = 'published'
      and exists (select 1 from private.question_answer_keys k where k.question_version_id = qv.id)
    order by qv.id
    limit 1
  ) p;

  update core.exam_versions set version_status = 'published', published_at = now() where id = v_v_multi;
  update core.exams set status = 'published' where id = v_e_multi;

  -- Exam 2: 2 math questions (used for all-blank test).
  insert into core.exams (id, title, exam_type, created_by, status)
  values (v_e_blank, 'T040.2 All Blank', 'full_mock', v_teacher, 'draft');
  insert into core.exam_versions (id, exam_id, version_no, version_status, duration_minutes, scoring_method)
  values (v_v_blank, v_e_blank, 1, 'draft', 15, 'vact_standard');
  insert into core.exam_sections (exam_version_id, subject_id, title, sort_order)
  values (v_v_blank, v_math, 'Toán học', 1) returning id into v_sec_blank;

  insert into core.exam_questions (exam_section_id, question_version_id, points, sort_order)
  select v_sec_blank, p.qv_id, 10.00, p.rn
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

  update core.exam_versions set version_status = 'published', published_at = now() where id = v_v_blank;
  update core.exams set status = 'published' where id = v_e_blank;

  -- Start attempts as student 1 (multi, expired, fail) and student 2 (blank).
  perform set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', v_s_id)::text, true);
  execute 'set local role authenticated';
  select attempt_id into v_a_multi from api.start_attempt(v_e_multi, 'EXAM', v_v_multi);
  select attempt_id into v_a_expired from api.start_attempt(v_e_blank, 'EXAM', v_v_blank);
  select attempt_id into v_a_fail from api.start_attempt(v_e_multi, 'EXAM', v_v_multi);
  execute 'reset role';

  -- Save answers for v_a_multi: math Q1=correct, Q2=wrong, Q3=blank; english Q4=correct.
  select pg_catalog.jsonb_agg(
    pg_catalog.jsonb_build_object(
      'attempt_question_id', p.aq_id,
      'selected_option_id', case p.rn
        when 1 then p.ok_id
        when 2 then p.wrong_id
        when 3 then null
        when 4 then p.ok_id
      end,
      'is_marked', false,
      'time_spent_seconds', case p.rn when 1 then 45 when 2 then 30 when 3 then 15 else 60 end
    ) order by p.rn
  )
  into v_items
  from (
    select
      aq.id as aq_id,
      row_number() over (order by s.code desc, aq.sort_order asc) as rn,
      k.correct_option_id as ok_id,
      (
        select qo.id from core.question_options qo
        where qo.question_version_id = aq.question_version_id
          and qo.id <> k.correct_option_id
        order by qo.id
        limit 1
      ) as wrong_id
    from core.attempt_questions aq
    join core.question_versions qv on qv.id = aq.question_version_id
    join core.subjects s on s.id = qv.subject_id
    join private.question_answer_keys k on k.question_version_id = aq.question_version_id
    where aq.attempt_id = v_a_multi
  ) p;

  execute 'set local role authenticated';
  perform api.save_attempt_answers(v_a_multi, 0, v_items, 't0402-save-multi', repeat('a', 64));
  execute 'reset role';

  -- Start all-blank attempt for student 2.
  perform set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', v_s2_id)::text, true);
  execute 'set local role authenticated';
  select attempt_id into v_a_blank from api.start_attempt(v_e_blank, 'EXAM', v_v_blank);
  execute 'reset role';

  perform set_config('test.s1', v_s_id::text, true);
  perform set_config('test.s2', v_s2_id::text, true);
  perform set_config('test.math', v_math::text, true);
  perform set_config('test.eng', v_eng::text, true);
  perform set_config('test.a_multi', v_a_multi::text, true);
  perform set_config('test.a_blank', v_a_blank::text, true);
  perform set_config('test.a_expired', v_a_expired::text, true);
  perform set_config('test.a_fail', v_a_fail::text, true);
end;
$$;

-- 1. Ownership and helper privilege hygiene.
select ok(
  (
    select count(*) = 2
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where pg_get_userbyid(p.proowner) = 'attempt_grader'
      and (
        (n.nspname = 'api' and p.proname = 'submit_attempt')
        or (n.nspname = 'private' and p.proname = 'finalize_expired_attempt')
      )
  ),
  'Both finalization RPCs retain attempt_grader ownership'
);

select ok(
  not has_function_privilege('anon', 'private.record_attempt_analytics(uuid, timestamptz)', 'EXECUTE')
    and not has_function_privilege('authenticated', 'private.record_attempt_analytics(uuid, timestamptz)', 'EXECUTE')
    and not has_function_privilege('service_role', 'private.record_attempt_analytics(uuid, timestamptz)', 'EXECUTE')
    and has_function_privilege('attempt_grader', 'private.record_attempt_analytics(uuid, timestamptz)', 'EXECUTE'),
  'record_attempt_analytics is executable only by attempt_grader'
);

-- 2. Multi-subject submit populates student_subject_stats & daily_learning_stats accurately.
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000402001"}';
select is(
  (select is_replay from api.submit_attempt(current_setting('test.a_multi')::uuid, 't0402-sub-1', repeat('b', 64))),
  false,
  'First submit of multi-subject attempt succeeds (is_replay = false)'
);
reset role;

select results_eq(
  $$select s.code, st.total_answered, st.total_correct, st.total_wrong, st.total_blank, st.accuracy
    from core.student_subject_stats st
    join core.subjects s on s.id = st.subject_id
    where st.user_id = current_setting('test.s1')::uuid
    order by s.code$$,
  $$values
    ('en'::text, 1, 1, 0, 0, 100.00::numeric(5,2)),
    ('math'::text, 2, 1, 1, 1, 50.00::numeric(5,2))$$,
  'student_subject_stats separates blanks from wrong and computes exact per-subject accuracy'
);

select results_eq(
  $$select questions_answered, correct_count, wrong_count, blank_count, study_seconds
    from core.daily_learning_stats
    where user_id = current_setting('test.s1')::uuid$$,
  $$values (3, 2, 1, 1, 150)$$,
  'daily_learning_stats tracks answered/correct/wrong/blank and recorded study_seconds'
);

-- 3. Replay with SAME mutation_id and DIFFERENT mutation_id never double-counts.
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000402001"}';
select is(
  (select is_replay from api.submit_attempt(current_setting('test.a_multi')::uuid, 't0402-sub-1', repeat('b', 64))),
  true,
  'Same mutation_id submit replays'
);
select is(
  (select is_replay from api.submit_attempt(current_setting('test.a_multi')::uuid, 't0402-sub-2', repeat('c', 64))),
  true,
  'Different mutation_id on already-graded attempt replays'
);
reset role;

select results_eq(
  $$select questions_answered, correct_count, wrong_count, blank_count, study_seconds
    from core.daily_learning_stats
    where user_id = current_setting('test.s1')::uuid$$,
  $$values (3, 2, 1, 1, 150)$$,
  'Repeated submits do not double-count daily_learning_stats'
);

-- 4. Offline-expired finalization records analytics once; later submit replay does not double-count.
update core.attempts
set started_at = now() - interval '20 minutes', expires_at = now() - interval '1 minute'
where id = current_setting('test.a_expired')::uuid;

set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000402001"}';
select is(
  (api.get_attempt_payload(current_setting('test.a_expired')::uuid)->>'status'),
  'EXPIRED',
  'Expired attempt finalizes via get_attempt_payload'
);
select is(
  (select is_replay from api.submit_attempt(current_setting('test.a_expired')::uuid, 't0402-exp-replay', repeat('d', 64))),
  true,
  'Later submit on already-finalized EXPIRED attempt replays'
);
reset role;

select results_eq(
  $$select total_answered, total_correct, total_wrong, total_blank, accuracy
    from core.student_subject_stats
    where user_id = current_setting('test.s1')::uuid
      and subject_id = current_setting('test.math')::uuid$$,
  $$values (2, 1, 1, 3, 50.00::numeric(5,2))$$,
  'Offline-expired all-blank math attempt adds to total_blank without altering answered/accuracy or double-counting'
);

-- 5. All-blank student records accuracy IS NULL (NOT 0.00).
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000402002"}';
select count(*) from api.submit_attempt(current_setting('test.a_blank')::uuid, 't0402-blank-sub', repeat('e', 64));
reset role;

select results_eq(
  $$select total_answered, total_correct, total_wrong, total_blank, accuracy
    from core.student_subject_stats
    where user_id = current_setting('test.s2')::uuid
      and subject_id = current_setting('test.math')::uuid$$,
  $$values (0, 0, 0, 2, null::numeric(5,2))$$,
  'All-blank subject produces NULL accuracy (chưa đủ dữ liệu) rather than 0.00'
);

-- 6. Simulated SQL error in daily_learning_stats rolls back grading AND student_subject_stats atomically.
create function pg_temp.fail_daily_stats()
returns trigger
language plpgsql
as $$
begin
  raise exception 'simulated daily_learning_stats failure' using errcode = 'XX000';
end;
$$;

create trigger trg_fail_daily_stats
  before insert or update on core.daily_learning_stats
  for each row execute function pg_temp.fail_daily_stats();

do $$
declare
  v_err text;
begin
  set local role authenticated;
  set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000402001"}';
  begin
    perform api.submit_attempt(current_setting('test.a_fail')::uuid, 't0402-fail-sub', repeat('f', 64));
  exception when others then
    v_err := sqlerrm;
  end;
  reset role;

  if v_err is distinct from 'simulated daily_learning_stats failure' then
    raise exception 'expected simulated failure, got: %', coalesce(v_err, '<null>');
  end if;
end;
$$;

drop trigger trg_fail_daily_stats on core.daily_learning_stats;

select ok(
  (
    select a.status = 'IN_PROGRESS'
      and a.raw_score is null
      and a.revision = 0
      and not exists (
        select 1 from core.attempt_answers aa
        join core.attempt_questions aq on aq.id = aa.attempt_question_id
        where aq.attempt_id = a.id
          and (aa.is_correct is not null or aa.awarded_points is not null)
      )
      and not exists (
        select 1 from core.attempt_mutations m
        where m.attempt_id = a.id and m.operation = 'SUBMIT'
      )
    from core.attempts a
    where a.id = current_setting('test.a_fail')::uuid
  ),
  'SQL error in daily_learning_stats rolls back attempt status, grading, and SUBMIT mutation receipt'
);

select results_eq(
  $$select total_answered, total_correct, total_wrong, total_blank, accuracy
    from core.student_subject_stats
    where user_id = current_setting('test.s1')::uuid
      and subject_id = current_setting('test.math')::uuid$$,
  $$values (2, 1, 1, 3, 50.00::numeric(5,2))$$,
  'SQL error in daily_learning_stats also rolls back prior student_subject_stats upsert'
);

reset role;
reset request.jwt.claims;

select * from finish();
rollback;
