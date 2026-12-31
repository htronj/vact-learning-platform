-- T039.2 (🔒): Verify release-policy enforcement in `api.get_attempt_review`
-- and score-release gating in `api.list_my_attempts` per T001.5:
--   - Least-privilege `attempt_reviewer` isolation (zero auth/writes/DELETE)
--   - `IN_PROGRESS` rejected with `55000 attempt not finalized`
--   - Cross-user lookup rejected uniformly with `P0002 attempt not found`
--   - Pre-score release: score AND feedback keys physically absent from JSONB
--     and `api.list_my_attempts` suppresses score/counts to JSON null
--   - Score-only release: score present, feedback keys physically absent
--   - Full release (`GRADED` & `EXPIRED`): exact scores, keys, explanations,
--     hints, and distinct wrong vs blank
--   - Release-order CHECK constraint rejects `feedback_release_at < score_release_at`
begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(15);

-- 1. Least-privilege role boundaries.
select ok(
  has_function_privilege('authenticated', 'api.get_attempt_review(uuid)', 'EXECUTE')
    and not has_function_privilege('anon', 'api.get_attempt_review(uuid)', 'EXECUTE')
    and not has_function_privilege('service_role', 'api.get_attempt_review(uuid)', 'EXECUTE')
    and not has_schema_privilege('attempt_reviewer', 'auth', 'USAGE')
    and not has_schema_privilege('attempt_reviewer', 'api', 'CREATE')
    and not has_any_column_privilege('attempt_reviewer', 'private.question_answer_keys', 'INSERT')
    and not has_any_column_privilege('attempt_reviewer', 'private.question_answer_keys', 'UPDATE')
    and not has_table_privilege('attempt_reviewer', 'private.question_answer_keys', 'DELETE')
    and not has_any_column_privilege('attempt_reviewer', 'core.attempts', 'UPDATE')
    and not has_table_privilege('attempt_reviewer', 'core.attempts', 'DELETE')
    and not has_any_column_privilege('attempt_payload_reader', 'private.question_answer_keys', 'SELECT')
    and not has_column_privilege('attempt_payload_reader', 'core.question_versions', 'explanation', 'SELECT')
    and not has_column_privilege('attempt_payload_reader', 'core.question_versions', 'hint', 'SELECT')
    and not has_any_column_privilege('attempt_answer_writer', 'private.question_answer_keys', 'SELECT')
    and not has_table_privilege('attempt_answer_writer', 'core.question_versions', 'SELECT')
    and not has_any_column_privilege('attempt_history_reader', 'private.question_answer_keys', 'SELECT')
    and not has_table_privilege('attempt_history_reader', 'core.question_versions', 'SELECT'),
  'attempt_reviewer is read-only least-privilege and sibling roles stay isolated from keys/explanations/hints'
);

-- 2. CHECK constraint rejects feedback_release_at < score_release_at.
select throws_ok(
  $$insert into core.exam_versions (exam_id, version_no, version_status, duration_minutes, scoring_method, score_release_at, feedback_release_at)
    values ('00000000-0000-4000-8000-000000310001', 99, 'draft', 15, 'vact_standard', '2026-12-31T12:00:00Z', '2026-12-31T11:00:00Z')$$,
  '23514', null, 'feedback_release_at earlier than score_release_at is rejected'
);

-- Create 3 published exams with different release policies + 1 in-progress attempt.
do $$
declare
  v_math uuid;
  v_teacher uuid := '00000000-0000-4000-8000-000000000003';
  v_s1 uuid := '00000000-0000-4000-8000-000000000001';
  v_exam_pre uuid := '00000000-0000-4000-8000-000000392001';
  v_exam_score_only uuid := '00000000-0000-4000-8000-000000392002';
  v_exam_full uuid := '00000000-0000-4000-8000-000000392003';
  v_exam_pre_null_fb uuid := '00000000-0000-4000-8000-000000392004';
  v_v_pre uuid := '00000000-0000-4000-8000-000000392101';
  v_v_score_only uuid := '00000000-0000-4000-8000-000000392102';
  v_v_full uuid := '00000000-0000-4000-8000-000000392103';
  v_v_pre_null_fb uuid := '00000000-0000-4000-8000-000000392104';
  v_sec uuid;
  v_a_in_progress uuid;
  v_a_pre uuid;
  v_a_pre_null_fb uuid;
  v_a_score_only uuid;
  v_a_full uuid;
  v_a_expired uuid;
  v_a_offline_expired uuid;
  v_items jsonb;
begin
  select id into v_math from core.subjects where code = 'math';

  -- Build 4 minimal published 3-question exams (10.00 each = 30.00 max).
  for i in 1..4 loop
    declare
      v_eid uuid := case i when 1 then v_exam_pre when 2 then v_exam_score_only when 3 then v_exam_full else v_exam_pre_null_fb end;
      v_vid uuid := case i when 1 then v_v_pre when 2 then v_v_score_only when 3 then v_v_full else v_v_pre_null_fb end;
      v_sr timestamptz := case i
        when 1 then now() + interval '2 hours'
        when 2 then now() - interval '1 hour'
        when 3 then null
        else now() + interval '2 hours'
      end;
      v_fr timestamptz := case i
        when 1 then now() + interval '4 hours'
        when 2 then now() + interval '2 hours'
        else null
      end;
    begin
      insert into core.exams (id, title, exam_type, created_by, status)
      values (v_eid, 'T039.2 Exam ' || i, 'full_mock', v_teacher, 'draft');

      insert into core.exam_versions (id, exam_id, version_no, version_status, duration_minutes, scoring_method, published_at, score_release_at, feedback_release_at)
      values (v_vid, v_eid, 1, 'draft', 15, 'vact_standard', null, v_sr, v_fr);

      insert into core.exam_sections (exam_version_id, subject_id, title, sort_order)
      values (v_vid, v_math, 'Toán học', 1)
      returning id into v_sec;

      insert into core.exam_questions (exam_section_id, question_version_id, points, sort_order)
      select v_sec, picked.qv_id, 10.00, picked.rn
      from (
        select qv.id as qv_id, row_number() over (order by qv.id) as rn
        from core.question_versions qv
        join core.questions q on q.id = qv.question_id
        where qv.subject_id = v_math
          and qv.version_status = 'published'
          and q.status = 'published'
          and exists (select 1 from private.question_answer_keys qak where qak.question_version_id = qv.id)
        order by qv.id
        limit 3
      ) picked;

      update core.exam_versions set version_status = 'published', published_at = now() where id = v_vid;
      update core.exams set status = 'published' where id = v_eid;
    end;
  end loop;

  -- Helper logic: start and finalize 1 correct, 1 wrong, 1 blank (10.00 / 30.00).
  perform set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', v_s1)::text, true);
  execute 'set local role authenticated';
  select attempt_id into v_a_in_progress from api.start_attempt(v_exam_full, 'EXAM', v_v_full);
  select attempt_id into v_a_pre from api.start_attempt(v_exam_pre, 'EXAM', v_v_pre);
  select attempt_id into v_a_score_only from api.start_attempt(v_exam_score_only, 'EXAM', v_v_score_only);
  select attempt_id into v_a_full from api.start_attempt(v_exam_full, 'EXAM', v_v_full);
  select attempt_id into v_a_expired from api.start_attempt(v_exam_full, 'EXAM', v_v_full);
  select attempt_id into v_a_offline_expired from api.start_attempt(v_exam_full, 'EXAM', v_v_full);
  select attempt_id into v_a_pre_null_fb from api.start_attempt(v_exam_pre_null_fb, 'EXAM', v_v_pre_null_fb);
  execute 'reset role';

  -- Finalize offline-expired attempt via get_attempt_payload (leaves submitted_at IS NULL).
  update core.attempts
  set started_at = now() - interval '30 minutes', expires_at = now() - interval '1 minute'
  where id = v_a_offline_expired;
  execute 'set local role authenticated';
  perform api.get_attempt_payload(v_a_offline_expired);
  execute 'reset role';

  for i in 1..4 loop
    declare
      v_aid uuid := case i when 1 then v_a_score_only when 2 then v_a_full when 3 then v_a_expired else v_a_pre_null_fb end;
    begin
      select pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'attempt_question_id', p.aq_id,
          'selected_option_id', case p.rn when 1 then p.ok_id when 2 then p.bad_id else null end,
          'is_marked', p.rn = 2
        ) order by p.rn
      )
      into v_items
      from (
        select aq.id as aq_id, aq.sort_order as rn, qak.correct_option_id as ok_id,
          (select qo.id from core.question_options qo where qo.question_version_id = aq.question_version_id and qo.id <> qak.correct_option_id order by qo.id limit 1) as bad_id
        from core.attempt_questions aq
        join private.question_answer_keys qak on qak.question_version_id = aq.question_version_id
        where aq.attempt_id = v_aid
      ) p;

      execute 'set local role authenticated';
      perform api.save_attempt_answers(v_aid, 0, v_items, 't0392-save-' || i, repeat('a', 64));
      if i = 3 then
        execute 'reset role';
        update core.attempts set started_at = now() - interval '30 minutes', expires_at = now() - interval '1 minute' where id = v_aid;
        execute 'set local role authenticated';
      end if;
      perform api.submit_attempt(v_aid, 't0392-submit-' || i, repeat('b', 64));
      execute 'reset role';
    end;
  end loop;

  -- Save answers for v_a_pre; submit assertions below verify Option A masking on both first call & replay.
  select pg_catalog.jsonb_agg(
    pg_catalog.jsonb_build_object(
      'attempt_question_id', p.aq_id,
      'selected_option_id', case p.rn when 1 then p.ok_id when 2 then p.bad_id else null end,
      'is_marked', p.rn = 2
    ) order by p.rn
  )
  into v_items
  from (
    select aq.id as aq_id, aq.sort_order as rn, qak.correct_option_id as ok_id,
      (select qo.id from core.question_options qo where qo.question_version_id = aq.question_version_id and qo.id <> qak.correct_option_id order by qo.id limit 1) as bad_id
    from core.attempt_questions aq
    join private.question_answer_keys qak on qak.question_version_id = aq.question_version_id
    where aq.attempt_id = v_a_pre
  ) p;
  execute 'set local role authenticated';
  perform api.save_attempt_answers(v_a_pre, 0, v_items, 't0392-save-pre', repeat('a', 64));
  execute 'reset role';

  perform set_config('test.a_in_progress', v_a_in_progress::text, true);
  perform set_config('test.a_pre', v_a_pre::text, true);
  perform set_config('test.a_pre_null_fb', v_a_pre_null_fb::text, true);
  perform set_config('test.a_score_only', v_a_score_only::text, true);
  perform set_config('test.a_full', v_a_full::text, true);
  perform set_config('test.a_expired', v_a_expired::text, true);
  perform set_config('test.a_offline_expired', v_a_offline_expired::text, true);
end;
$$;

-- 3. api.submit_attempt masks score/counts before score_release_at on BOTH first submit and replay.
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000001"}';

select results_eq(
  $$select status, raw_score, max_score, correct_count, wrong_count, blank_count, is_replay
    from api.submit_attempt(current_setting('test.a_pre')::uuid, 't0392-pre-submit', repeat('c', 64))$$,
  $$values ('GRADED'::text, null::numeric(8,2), 30.00::numeric(8,2), null::integer, null::integer, null::integer, false)$$,
  'api.submit_attempt masks raw_score and counts to null before score_release_at on first submit'
);

select results_eq(
  $$select status, raw_score, max_score, correct_count, wrong_count, blank_count, is_replay
    from api.submit_attempt(current_setting('test.a_pre')::uuid, 't0392-pre-submit', repeat('c', 64))$$,
  $$values ('GRADED'::text, null::numeric(8,2), 30.00::numeric(8,2), null::integer, null::integer, null::integer, true)$$,
  'api.submit_attempt masks raw_score and counts to null before score_release_at on replay'
);

-- 4. IN_PROGRESS attempt cannot be reviewed (55000).
select throws_ok(
  $$select api.get_attempt_review(current_setting('test.a_in_progress')::uuid)$$,
  '55000', 'attempt not finalized', 'IN_PROGRESS attempt review is rejected with 55000'
);

-- 5. Pre-score release: BOTH score and feedback keys are physically absent.
select ok(
  (
    with d as (select api.get_attempt_review(current_setting('test.a_pre')::uuid) as p)
    select (p->>'score_released')::bool = false
       and (p->>'feedback_released')::bool = false
       and not (p ? 'raw_score')
       and not (p ? 'correct_count')
       and not (p ? 'wrong_count')
       and not (p ? 'blank_count')
       and (p->>'max_score')::numeric = 30.00
       and jsonb_array_length(p->'questions') = 3
       and not exists (
         select 1 from jsonb_array_elements(p->'questions') q
         where q ? 'correct_option_id'
            or q ? 'is_correct'
            or q ? 'awarded_points'
            or q ? 'explanation'
            or q ? 'hint'
       )
    from d
  ),
  'pre-score release physically omits score and feedback keys'
);

-- 5. api.list_my_attempts ALSO suppresses score/counts before score_release_at.
select ok(
  (
    with row as (
      select elem
      from jsonb_array_elements(api.list_my_attempts(20, 0, 'GRADED', null)->'items') elem
      where elem->>'attempt_id' = current_setting('test.a_pre')
    )
    select jsonb_typeof(elem->'raw_score') = 'null'
       and jsonb_typeof(elem->'correct_count') = 'null'
       and jsonb_typeof(elem->'wrong_count') = 'null'
       and jsonb_typeof(elem->'blank_count') = 'null'
    from row
  ),
  'api.list_my_attempts suppresses raw_score and counts before score_release_at'
);

-- 6. Score-only release: score present, feedback keys physically absent.
select ok(
  (
    with d as (select api.get_attempt_review(current_setting('test.a_score_only')::uuid) as p)
    select (p->>'score_released')::bool = true
       and (p->>'feedback_released')::bool = false
       and (p->>'raw_score')::numeric = 10.00
       and (p->>'correct_count')::int = 1
       and (p->>'wrong_count')::int = 1
       and (p->>'blank_count')::int = 1
       and not exists (
         select 1 from jsonb_array_elements(p->'questions') q
         where q ? 'correct_option_id'
            or q ? 'is_correct'
            or q ? 'awarded_points'
            or q ? 'explanation'
            or q ? 'hint'
       )
    from d
  ),
  'score-only release exposes scores while physically omitting answer keys and explanations'
);

-- 7. Full release (GRADED) returns exact scores, keys, explanations/hints, and distinct wrong vs blank.
select ok(
  (
    with d as (select api.get_attempt_review(current_setting('test.a_full')::uuid) as p)
    select (p->>'score_released')::bool = true
       and (p->>'feedback_released')::bool = true
       and (p->>'status') = 'GRADED'
       and (p->>'raw_score')::numeric = 10.00
       and (p->>'correct_count')::int = 1
       and (p->>'wrong_count')::int = 1
       and (p->>'blank_count')::int = 1
       and (p->'questions'->0 ? 'correct_option_id')
       and (p->'questions'->0 ? 'explanation')
       and (p->'questions'->0 ? 'hint')
       and (p->'questions'->0->>'is_correct')::bool = true
       and (p->'questions'->0->>'awarded_points')::numeric = 10.00
       and (p->'questions'->1->>'is_correct')::bool = false
       and (p->'questions'->1->>'selected_option_id') is not null
       and (p->'questions'->1->>'awarded_points')::numeric = 0.00
       and (p->'questions'->1->>'is_marked')::bool = true
       and (p->'questions'->2->>'is_correct')::bool = false
       and (p->'questions'->2->>'selected_option_id') is null
       and (p->'questions'->2->>'awarded_points')::numeric = 0.00
    from d
  ),
  'full release returns exact feedback and keeps wrong vs blank distinct'
);

-- 8. Full release works identically for EXPIRED finalized attempts.
select ok(
  (
    with d as (select api.get_attempt_review(current_setting('test.a_expired')::uuid) as p)
    select (p->>'status') = 'EXPIRED'
       and (p->>'score_released')::bool = true
       and (p->>'feedback_released')::bool = true
       and (p->>'raw_score')::numeric = 10.00
    from d
  ),
  'EXPIRED attempt follows the same release policy as GRADED'
);

-- 10. Offline-expired attempt (submitted_at IS NULL) can be reviewed cleanly.
select ok(
  (
    with d as (select api.get_attempt_review(current_setting('test.a_offline_expired')::uuid) as p)
    select (p->>'status') = 'EXPIRED'
       and jsonb_typeof(p->'submitted_at') = 'null'
       and (p->>'finalized_at') is not null
       and (p->>'score_released')::bool = true
       and (p->>'feedback_released')::bool = true
    from d
  ),
  'offline-expired attempt finalized via get_attempt_payload reviews cleanly with submitted_at = null'
);

-- 11. Future score_release_at with NULL feedback_release_at keeps BOTH flags false.
select ok(
  (
    with d as (select api.get_attempt_review(current_setting('test.a_pre_null_fb')::uuid) as p)
    select (p->>'score_released')::bool = false
       and (p->>'feedback_released')::bool = false
       and not (p ? 'raw_score')
       and not exists (
         select 1 from jsonb_array_elements(p->'questions') q
         where q ? 'correct_option_id' or q ? 'is_correct' or q ? 'awarded_points' or q ? 'explanation' or q ? 'hint'
       )
    from d
  ),
  'future score_release_at with null feedback_release_at suppresses both score and feedback'
);

-- 12-13. Cross-user access (finalized and IN_PROGRESS) is uniformly rejected with P0002.
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000002"}';
select throws_ok(
  $$select api.get_attempt_review(current_setting('test.a_full')::uuid)$$,
  'P0002', 'attempt not found', 'Student 2 cannot review Student 1 attempt'
);
select throws_ok(
  $$select api.get_attempt_review(current_setting('test.a_in_progress')::uuid)$$,
  'P0002', 'attempt not found', 'Student 2 reviewing Student 1 IN_PROGRESS attempt returns P0002 not 55000'
);

-- 14. Roleless user rejected with 42501.
reset role;
reset request.jwt.claims;

-- Also verify DB persisted raw_score=10.00 for v_a_pre even though submit_attempt masked it.
do $$
declare
  v_raw numeric(8,2);
  v_roleless uuid := '00000000-0000-4000-8000-000000392999';
begin
  select raw_score into v_raw from core.attempts where id = current_setting('test.a_pre')::uuid;
  if v_raw is distinct from 10.00 then
    raise exception 'expected persisted raw_score 10.00 for v_a_pre, got %', v_raw;
  end if;
  insert into auth.users (id, aud, role, email)
  values (v_roleless, 'authenticated', 'authenticated', 't0392-roleless@example.local');
  delete from core.user_roles where user_id = v_roleless;
end;
$$;

set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000392999"}';
select throws_ok(
  $$select api.get_attempt_review(current_setting('test.a_full')::uuid)$$,
  '42501', 'assigned role required', 'roleless user is rejected with 42501'
);

reset role;
reset request.jwt.claims;

select * from finish();
rollback;
