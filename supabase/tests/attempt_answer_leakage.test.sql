-- T039.4 (🔒): Exhaustive answer-key, explanation, hint, grading-flag, and
-- unreleased-score leakage audit across direct Data API table privileges and
-- EVERY learner-facing assessment RPC:
--   - `api.get_attempt_payload` (`IN_PROGRESS`, `GRADED`, `EXPIRED`)
--   - `api.list_my_attempts` (`IN_PROGRESS` & finalized pre-`score_release_at`)
--   - `api.submit_attempt` (pre-`score_release_at` first call & replay)
--   - `api.get_attempt_review` (`IN_PROGRESS`, cross-user, pre-score, score-only)
--   - `api.get_exam_detail` & `api.list_exams`
begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(12);

-- 1. Direct Data API / table access revoked across anon, authenticated, service_role.
select ok(
  not has_any_column_privilege('anon', 'private.question_answer_keys', 'SELECT')
    and not has_any_column_privilege('authenticated', 'private.question_answer_keys', 'SELECT')
    and not has_any_column_privilege('service_role', 'private.question_answer_keys', 'SELECT')
    and not has_any_column_privilege('anon', 'core.question_versions', 'SELECT')
    and not has_any_column_privilege('authenticated', 'core.question_versions', 'SELECT')
    and not has_any_column_privilege('service_role', 'core.question_versions', 'SELECT')
    and not has_any_column_privilege('anon', 'core.attempts', 'SELECT')
    and not has_any_column_privilege('authenticated', 'core.attempts', 'SELECT')
    and not has_any_column_privilege('service_role', 'core.attempts', 'SELECT')
    and not has_any_column_privilege('anon', 'core.attempt_answers', 'SELECT')
    and not has_any_column_privilege('authenticated', 'core.attempt_answers', 'SELECT')
    and not has_any_column_privilege('service_role', 'core.attempt_answers', 'SELECT')
    and not has_any_column_privilege('anon', 'core.attempt_questions', 'SELECT')
    and not has_any_column_privilege('authenticated', 'core.attempt_questions', 'SELECT')
    and not has_any_column_privilege('service_role', 'core.attempt_questions', 'SELECT')
    and not has_any_column_privilege('anon', 'core.attempt_mutations', 'SELECT')
    and not has_any_column_privilege('authenticated', 'core.attempt_mutations', 'SELECT')
    and not has_any_column_privilege('service_role', 'core.attempt_mutations', 'SELECT'),
  'Direct Data API SELECT privileges (table and column) stay revoked on answer keys, versions, and attempt tables'
);

-- 2. Helper function to recursively detect forbidden JSON object keys anywhere in a payload.
create function pg_temp.has_forbidden_key(p_doc jsonb, p_keys text[])
returns boolean
language sql
immutable
as $$
  with recursive walk(val) as (
    select p_doc
    union all
    select case jsonb_typeof(w.val)
      when 'object' then e.value
      when 'array' then a.value
      else null
    end
    from walk w
    left join lateral jsonb_each(case when jsonb_typeof(w.val) = 'object' then w.val else '{}'::jsonb end) e on true
    left join lateral jsonb_array_elements(case when jsonb_typeof(w.val) = 'array' then w.val else '[]'::jsonb end) a on true
    where jsonb_typeof(w.val) in ('object', 'array')
  )
  select exists (
    select 1
    from walk w
    cross join lateral jsonb_object_keys(case when jsonb_typeof(w.val) = 'object' then w.val else '{}'::jsonb end) k
    where k = any (p_keys)
  );
$$;

-- Seed 3 published 2-question exams: pre-score, score-only, and immediate release.
do $$
declare
  v_math uuid;
  v_teacher uuid := '00000000-0000-4000-8000-000000000003';
  v_s1 uuid := '00000000-0000-4000-8000-000000000001';
  v_e_pre uuid := '00000000-0000-4000-8000-000000394001';
  v_e_score uuid := '00000000-0000-4000-8000-000000394002';
  v_e_open uuid := '00000000-0000-4000-8000-000000394003';
  v_v_pre uuid := '00000000-0000-4000-8000-000000394101';
  v_v_score uuid := '00000000-0000-4000-8000-000000394102';
  v_v_open uuid := '00000000-0000-4000-8000-000000394103';
  v_sec uuid;
  v_a_inprog uuid;
  v_a_pre uuid;
  v_a_score uuid;
  v_a_graded uuid;
  v_a_expired uuid;
  v_items jsonb;
begin
  select id into v_math from core.subjects where code = 'math';

  for i in 1..3 loop
    declare
      v_eid uuid := case i when 1 then v_e_pre when 2 then v_e_score else v_e_open end;
      v_vid uuid := case i when 1 then v_v_pre when 2 then v_v_score else v_v_open end;
      v_sr timestamptz := case i when 1 then now() + interval '2 hours' when 2 then now() - interval '1 hour' else null end;
      v_fr timestamptz := case i when 1 then now() + interval '4 hours' when 2 then now() + interval '2 hours' else null end;
    begin
      insert into core.exams (id, title, exam_type, created_by, status)
      values (v_eid, 'T039.4 Leak Audit ' || i, 'full_mock', v_teacher, 'draft');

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
        limit 2
      ) picked;

      update core.exam_versions set version_status = 'published', published_at = now() where id = v_vid;
      update core.exams set status = 'published' where id = v_eid;
    end;
  end loop;

  perform set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', v_s1)::text, true);
  execute 'set local role authenticated';
  select attempt_id into v_a_inprog from api.start_attempt(v_e_pre, 'EXAM', v_v_pre);
  select attempt_id into v_a_pre from api.start_attempt(v_e_pre, 'EXAM', v_v_pre);
  select attempt_id into v_a_score from api.start_attempt(v_e_score, 'EXAM', v_v_score);
  select attempt_id into v_a_graded from api.start_attempt(v_e_open, 'EXAM', v_v_open);
  select attempt_id into v_a_expired from api.start_attempt(v_e_open, 'EXAM', v_v_open);
  execute 'reset role';

  -- Save answers & finalize score-only, graded, and offline-expired attempts.
  for i in 1..4 loop
    declare
      v_aid uuid := case i when 1 then v_a_pre when 2 then v_a_score when 3 then v_a_graded else v_a_expired end;
    begin
      select pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'attempt_question_id', p.aq_id,
          'selected_option_id', case p.rn when 1 then p.ok_id else null end,
          'is_marked', false
        ) order by p.rn
      )
      into v_items
      from (
        select aq.id as aq_id, aq.sort_order as rn, qak.correct_option_id as ok_id
        from core.attempt_questions aq
        join private.question_answer_keys qak on qak.question_version_id = aq.question_version_id
        where aq.attempt_id = v_aid
      ) p;

      execute 'set local role authenticated';
      perform api.save_attempt_answers(v_aid, 0, v_items, 't0394-save-' || i, repeat('a', 64));
      if i = 4 then
        execute 'reset role';
        update core.attempts set started_at = now() - interval '30 minutes', expires_at = now() - interval '1 minute' where id = v_aid;
        execute 'set local role authenticated';
        perform api.get_attempt_payload(v_aid);
      elsif i > 1 then
        perform api.submit_attempt(v_aid, 't0394-sub-' || i, repeat('b', 64));
      end if;
      execute 'reset role';
    end;
  end loop;

  perform set_config('test.e_pre', v_e_pre::text, true);
  perform set_config('test.a_inprog', v_a_inprog::text, true);
  perform set_config('test.a_pre', v_a_pre::text, true);
  perform set_config('test.a_score', v_a_score::text, true);
  perform set_config('test.a_graded', v_a_graded::text, true);
  perform set_config('test.a_expired', v_a_expired::text, true);
end;
$$;

set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000001"}';

-- 2. api.get_attempt_payload never leaks keys/scores/explanations in ANY status (IN_PROGRESS, GRADED, EXPIRED).
select ok(
  (
    select p->>'status' = 'IN_PROGRESS'
      and not pg_temp.has_forbidden_key(
        p,
        array['correct_option_id', 'is_correct', 'awarded_points', 'raw_score', 'explanation', 'hint']
      )
    from (select api.get_attempt_payload(current_setting('test.a_inprog')::uuid) as p) s
  ),
  'get_attempt_payload (IN_PROGRESS) leaks zero forbidden keys'
);
select ok(
  (
    select p->>'status' = 'GRADED'
      and not pg_temp.has_forbidden_key(
        p,
        array['correct_option_id', 'is_correct', 'awarded_points', 'raw_score', 'explanation', 'hint']
      )
    from (select api.get_attempt_payload(current_setting('test.a_graded')::uuid) as p) s
  ),
  'get_attempt_payload (GRADED) leaks zero forbidden keys'
);
select ok(
  (
    select p->>'status' = 'EXPIRED'
      and not pg_temp.has_forbidden_key(
        p,
        array['correct_option_id', 'is_correct', 'awarded_points', 'raw_score', 'explanation', 'hint']
      )
    from (select api.get_attempt_payload(current_setting('test.a_expired')::uuid) as p) s
  ),
  'get_attempt_payload (EXPIRED) leaks zero forbidden keys'
);

-- 3. api.submit_attempt masks score/counts before score_release_at on first call AND replay.
select results_eq(
  $$select raw_score, correct_count, wrong_count, blank_count, is_replay
    from api.submit_attempt(current_setting('test.a_pre')::uuid, 't0394-pre-sub', repeat('c', 64))$$,
  $$values (null::numeric(8,2), null::integer, null::integer, null::integer, false)$$,
  'submit_attempt (pre-score release, first call) leaks zero scores or counts'
);
select results_eq(
  $$select raw_score, correct_count, wrong_count, blank_count, is_replay
    from api.submit_attempt(current_setting('test.a_pre')::uuid, 't0394-pre-sub', repeat('c', 64))$$,
  $$values (null::numeric(8,2), null::integer, null::integer, null::integer, true)$$,
  'submit_attempt (pre-score release, replay) leaks zero scores or counts'
);

-- 4. api.list_my_attempts suppresses scores for IN_PROGRESS and pre-score attempts and has zero solution keys.
select ok(
  (
    with d as (select api.list_my_attempts(50, 0, null, null) as p)
    select not pg_temp.has_forbidden_key(p, array['correct_option_id', 'is_correct', 'awarded_points', 'explanation', 'hint'])
       and exists (
         select 1 from jsonb_array_elements(p->'items') elem
         where elem->>'attempt_id' = current_setting('test.a_inprog')
       )
       and exists (
         select 1 from jsonb_array_elements(p->'items') elem
         where elem->>'attempt_id' = current_setting('test.a_pre')
       )
       and not exists (
         select 1 from jsonb_array_elements(p->'items') elem
         where elem->>'attempt_id' in (current_setting('test.a_inprog'), current_setting('test.a_pre'))
           and (
             jsonb_typeof(elem->'raw_score') <> 'null'
             or jsonb_typeof(elem->'correct_count') <> 'null'
             or jsonb_typeof(elem->'wrong_count') <> 'null'
             or jsonb_typeof(elem->'blank_count') <> 'null'
           )
       )
    from d
  ),
  'list_my_attempts includes IN_PROGRESS and pre-score attempts, suppresses their scores, and contains zero solution keys'
);

-- 5. api.get_attempt_review blocks IN_PROGRESS, omits score+feedback before score_release_at, and omits feedback in score-only.
select throws_ok(
  $$select api.get_attempt_review(current_setting('test.a_inprog')::uuid)$$,
  '55000', 'attempt not finalized', 'get_attempt_review blocks IN_PROGRESS'
);
select ok(
  (
    select (r->>'score_released')::boolean = false
      and (r->>'feedback_released')::boolean = false
      and not pg_temp.has_forbidden_key(
        r,
        array['correct_option_id', 'is_correct', 'awarded_points', 'raw_score', 'correct_count', 'wrong_count', 'blank_count', 'explanation', 'hint']
      )
    from (select api.get_attempt_review(current_setting('test.a_pre')::uuid) as r) s
  ),
  'get_attempt_review (pre-score) physically omits all score and feedback keys'
);
select ok(
  (
    select (r->>'score_released')::boolean = true
      and (r->>'feedback_released')::boolean = false
      and not pg_temp.has_forbidden_key(
        r,
        array['correct_option_id', 'is_correct', 'awarded_points', 'explanation', 'hint']
      )
    from (select api.get_attempt_review(current_setting('test.a_score')::uuid) as r) s
  ),
  'get_attempt_review (score-only) physically omits all feedback keys'
);

-- 6. Cross-user access on api.get_attempt_review is rejected as not found.
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000002"}';
select throws_ok(
  $$select api.get_attempt_review(current_setting('test.a_graded')::uuid)$$,
  'P0002', 'attempt not found', 'get_attempt_review rejects cross-user access as not found'
);
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000001"}';

-- 7. Student exam discovery endpoints (get_exam_detail, list_exams) leak zero answer keys/explanations/hints.
select ok(
  not pg_temp.has_forbidden_key(
    api.get_exam_detail(current_setting('test.e_pre')::uuid),
    array['correct_option_id', 'is_correct', 'awarded_points', 'explanation', 'hint']
  )
  and not exists (
    select 1
    from api.list_exams('published', 50, 0) e
    where pg_temp.has_forbidden_key(
      to_jsonb(e),
      array['correct_option_id', 'is_correct', 'awarded_points', 'explanation', 'hint']
    )
  ),
  'get_exam_detail and list_exams leak zero answer keys, explanations, or hints'
);

reset role;
reset request.jwt.claims;

select * from finish();
rollback;
