-- T032.6 (🔒): Verify `api.get_attempt_payload` enforces read-only minimal
-- privilege (`attempt_payload_reader`), owner-scoped anti-enumeration (`P0002`),
-- exact `sort_order` + shuffled `option_order`, saved answer state, and ZERO
-- leakage of answer keys, explanations, hints, or grading flags.
begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(12);

-- 1. Least-privilege matrix on attempt_payload_reader and EXECUTE grants.
select ok(
  to_regprocedure('api.get_attempt_payload(uuid)') is not null
    and has_function_privilege('authenticated', 'api.get_attempt_payload(uuid)', 'EXECUTE')
    and not has_function_privilege('anon', 'api.get_attempt_payload(uuid)', 'EXECUTE')
    and not has_function_privilege('service_role', 'api.get_attempt_payload(uuid)', 'EXECUTE')
    and not has_schema_privilege('attempt_payload_reader', 'auth', 'USAGE')
    and not has_table_privilege('attempt_payload_reader', 'private.question_answer_keys', 'SELECT')
    and not has_column_privilege('attempt_payload_reader', 'core.question_versions', 'explanation', 'SELECT')
    and not has_column_privilege('attempt_payload_reader', 'core.question_versions', 'hint', 'SELECT')
    and not has_column_privilege('attempt_payload_reader', 'core.attempt_answers', 'is_correct', 'SELECT')
    and not has_column_privilege('attempt_payload_reader', 'core.attempt_answers', 'awarded_points', 'SELECT')
    and not has_column_privilege('attempt_payload_reader', 'core.attempts', 'raw_score', 'SELECT')
    and not has_table_privilege('attempt_payload_reader', 'core.attempt_mutations', 'SELECT')
    and not has_table_privilege('attempt_payload_reader', 'core.attempts', 'INSERT')
    and not has_table_privilege('attempt_payload_reader', 'core.attempts', 'UPDATE')
    and not has_table_privilege('attempt_payload_reader', 'core.attempts', 'DELETE')
    and not has_table_privilege('attempt_payload_reader', 'core.attempt_answers', 'UPDATE')
    and not has_column_privilege('attempt_writer', 'core.question_versions', 'content', 'SELECT')
    and not has_table_privilege('attempt_writer', 'core.attempt_answers', 'SELECT'),
  'attempt_payload_reader is strictly read-only with zero secret/grading column access'
);

insert into auth.users (id, aud, role, email)
values ('00000000-0000-4000-8000-000000032601', 'authenticated', 'authenticated', 'vact-t326-roleless@example.test')
on conflict (id) do nothing;

insert into core.profiles (user_id, full_name)
values ('00000000-0000-4000-8000-000000032601', 'T32.6 Roleless')
on conflict (user_id) do nothing;

delete from core.user_roles
where user_id = '00000000-0000-4000-8000-000000032601'::uuid;

-- Start an attempt with reversed option_order on the seeded sample exam (...310001) as Student 0001.
do $$
declare
  v_order jsonb;
begin
  select pg_catalog.jsonb_agg(
    pg_catalog.jsonb_build_object(
      'exam_question_id', eq.id,
      'option_order', (
        select pg_catalog.jsonb_agg(qo.id order by qo.sort_order desc)
        from core.question_options as qo
        where qo.question_version_id = eq.question_version_id
      )
    )
    order by es.sort_order asc, eq.sort_order asc
  )
  into v_order
  from core.exam_sections as es
  join core.exam_questions as eq on eq.exam_section_id = es.id
  where es.exam_version_id = '00000000-0000-4000-8000-000000310101'::uuid;

  perform set_config('test.reversed_order', v_order::text, true);
end;
$$;

set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000001"}';

do $$
declare
  v_attempt_id uuid;
begin
  select attempt_id into v_attempt_id
  from api.start_attempt(
    '00000000-0000-4000-8000-000000310001',
    'EXAM',
    null,
    current_setting('test.reversed_order')::jsonb
  );
  perform set_config('test.attempt_id', v_attempt_id::text, true);
end;
$$;

reset role;
reset request.jwt.claims;

-- Seed a saved answer WITH grading columns populated (simulating post-submit data)
-- to verify get_attempt_payload NEVER returns is_correct / awarded_points / raw_score.
do $$
declare
  v_aq_id uuid;
  v_selected_opt uuid;
begin
  select id, option_order[1]
    into v_aq_id, v_selected_opt
  from core.attempt_questions
  where attempt_id = current_setting('test.attempt_id')::uuid
    and sort_order = 1;

  insert into core.attempt_answers (
    attempt_question_id, selected_option_id, is_correct, awarded_points, time_spent_seconds, is_marked, answered_at
  )
  values (
    v_aq_id, v_selected_opt, true, 10.00, 42, true, '2026-12-30T00:01:00Z'::timestamptz
  );

  update core.attempts
  set raw_score = 10.00
  where id = current_setting('test.attempt_id')::uuid;

  perform set_config('test.first_opt', v_selected_opt::text, true);
end;
$$;

-- 2-6. Auth, validation, missing, and cross-user anti-enumeration checks.
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated"}';
select throws_ok(
  $$select api.get_attempt_payload(current_setting('test.attempt_id')::uuid)$$,
  '42501', 'authentication required', 'Missing sub is rejected with 42501'
);

set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000032601"}';
select throws_ok(
  $$select api.get_attempt_payload(current_setting('test.attempt_id')::uuid)$$,
  '42501', 'assigned role required', 'Roleless user is rejected with 42501'
);

set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000001"}';
select throws_ok(
  $$select api.get_attempt_payload(null)$$,
  '22023', 'attempt_id is required', 'Null attempt_id is rejected with 22023'
);
select throws_ok(
  $$select api.get_attempt_payload('00000000-0000-4000-8000-000000326999')$$,
  'P0002', 'attempt not found', 'Missing attempt returns uniform P0002'
);

set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000002"}';
select throws_ok(
  $$select api.get_attempt_payload(current_setting('test.attempt_id')::uuid)$$,
  'P0002', 'attempt not found', 'Another student receives uniform P0002 for someone else attempt'
);

-- 7-12. Owner receives exact 36 questions, reversed option_order, saved learner state, and ZERO secret/grading keys.
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000001"}';

do $$
declare
  v_payload jsonb := api.get_attempt_payload(current_setting('test.attempt_id')::uuid);
begin
  perform set_config('test.payload', v_payload::text, true);
end;
$$;

reset role;
reset request.jwt.claims;

select is(
  (current_setting('test.payload')::jsonb->>'question_count')::integer,
  36,
  'Payload returns question_count = 36 matching the snapshot'
);

select is(
  pg_catalog.jsonb_array_length(current_setting('test.payload')::jsonb->'questions'),
  36,
  'Payload questions array has all 36 items'
);

select is(
  (current_setting('test.payload')::jsonb->'questions'->0->'options'->0->>'id'),
  current_setting('test.first_opt'),
  'Payload preserves shuffled (reversed) option_order from snapshot'
);

select ok(
  (current_setting('test.payload')::jsonb->'questions'->0->>'selected_option_id') = current_setting('test.first_opt')
    and (current_setting('test.payload')::jsonb->'questions'->0->>'is_marked')::boolean is true
    and (current_setting('test.payload')::jsonb->'questions'->0->>'time_spent_seconds')::integer = 42
    and (current_setting('test.payload')::jsonb->'questions'->1->>'selected_option_id') is null
    and (current_setting('test.payload')::jsonb->'questions'->1->>'is_marked')::boolean is false,
  'Payload includes saved learner selection/mark/time state and clean defaults for unanswered items'
);

select ok(
  not (current_setting('test.payload')::jsonb ?| array['raw_score', 'correct_option_id', 'explanation', 'hint', 'is_correct', 'awarded_points', 'scoring_rule_version'])
    and not exists (
      select 1
      from pg_catalog.jsonb_array_elements(current_setting('test.payload')::jsonb->'questions') as q
      where q ?| array['correct_option_id', 'explanation', 'hint', 'is_correct', 'awarded_points', 'scoring_rule_version', 'question_answer_keys']
         or exists (
           select 1
           from pg_catalog.jsonb_array_elements(q->'options') as o
           where o ?| array['is_correct', 'correct_option_id', 'explanation', 'hint']
         )
    ),
  'Payload contains ZERO answer keys, explanations, hints, raw_score, or grading flags at any level'
);

select is(
  (
    select pg_catalog.jsonb_agg((q->>'sort_order')::integer)
    from pg_catalog.jsonb_array_elements(current_setting('test.payload')::jsonb->'questions') as q
  ),
  (
    select pg_catalog.jsonb_agg(gs)
    from pg_catalog.generate_series(1, 36) as gs
  ),
  'Payload questions are ordered strictly by sort_order 1..36'
);

select * from finish();
rollback;
