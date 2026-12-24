-- T023.5 (🔒): Verify Student and anon isolation across Question Bank RPCs,
-- core tables, private.question_answer_keys, and exposed schema `api`.
begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(20);

-- Setup one draft and one published question authored by Teacher One,
-- each with 4 options and an authoritative key in private.question_answer_keys.
do $$
declare
  v_teacher uuid := '00000000-0000-4000-8000-000000000003';
  v_subject uuid := (select id from core.subjects where code = 'math');
  v_draft_qid uuid := '00000000-0000-4000-8000-000000002551';
  v_draft_vid uuid := '00000000-0000-4000-8000-000000002561';
  v_pub_qid uuid := '00000000-0000-4000-8000-000000002552';
  v_pub_vid uuid := '00000000-0000-4000-8000-000000002562';
begin
  perform set_config('test.math_subject_id', v_subject::text, true);
  perform set_config('test.draft_qid', v_draft_qid::text, true);
  perform set_config('test.pub_qid', v_pub_qid::text, true);

  insert into core.questions (id, created_by, status)
  values
    (v_draft_qid, v_teacher, 'draft'),
    (v_pub_qid, v_teacher, 'published');

  insert into core.question_versions (id, question_id, version_no, subject_id, content, difficulty)
  values
    (v_draft_vid, v_draft_qid, 1, v_subject, 'Draft question isolation test', 'easy'),
    (v_pub_vid, v_pub_qid, 1, v_subject, 'Published question isolation test', 'medium');

  insert into core.question_options (id, question_version_id, content, sort_order)
  values
    ('00000000-0000-4000-8000-000000002571', v_draft_vid, 'A', 1),
    ('00000000-0000-4000-8000-000000002572', v_draft_vid, 'B', 2),
    ('00000000-0000-4000-8000-000000002573', v_draft_vid, 'C', 3),
    ('00000000-0000-4000-8000-000000002574', v_draft_vid, 'D', 4),
    ('00000000-0000-4000-8000-000000002581', v_pub_vid, 'A', 1),
    ('00000000-0000-4000-8000-000000002582', v_pub_vid, 'B', 2),
    ('00000000-0000-4000-8000-000000002583', v_pub_vid, 'C', 3),
    ('00000000-0000-4000-8000-000000002584', v_pub_vid, 'D', 4);

  insert into private.question_answer_keys (question_version_id, correct_option_id, scoring_rule_version)
  values
    (v_draft_vid, '00000000-0000-4000-8000-000000002572', 'v1'),
    (v_pub_vid, '00000000-0000-4000-8000-000000002583', 'v1');
end;
$$;

-- 1-7. Student is denied across authoring RPCs, private answer keys, and core tables.
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000001"}';

select throws_ok(
  $$select * from api.list_authoring_questions()$$,
  '42501',
  'teacher or admin role required',
  'Student cannot execute api.list_authoring_questions'
);

select throws_ok(
  $$select * from api.save_question_draft(
    current_setting('test.math_subject_id')::uuid,
    'Student create attempt',
    array['A', 'B'],
    1
  )$$,
  '42501',
  'teacher or admin role required',
  'Student cannot create a draft via api.save_question_draft'
);

select throws_ok(
  $$select * from api.save_question_draft(
    current_setting('test.math_subject_id')::uuid,
    'Student overwrite draft attempt',
    array['A', 'B'],
    1,
    current_setting('test.draft_qid')::uuid
  )$$,
  '42501',
  'teacher or admin role required',
  'Student cannot edit a teacher draft via api.save_question_draft'
);

select throws_ok(
  $$select * from api.save_question_draft(
    current_setting('test.math_subject_id')::uuid,
    'Student overwrite published attempt',
    array['A', 'B'],
    1,
    current_setting('test.pub_qid')::uuid
  )$$,
  '42501',
  'teacher or admin role required',
  'Student cannot edit a published question via api.save_question_draft'
);

select throws_ok(
  $$select * from private.question_answer_keys$$,
  '42501',
  null,
  'Student cannot read private.question_answer_keys'
);

select throws_ok(
  $$select * from core.questions$$,
  '42501',
  null,
  'Student cannot read core.questions directly'
);

select throws_ok(
  $$select * from core.question_versions$$,
  '42501',
  null,
  'Student cannot read core.question_versions directly'
);

select throws_ok(
  $$select * from core.question_options$$,
  '42501',
  null,
  'Student cannot read core.question_options directly'
);

-- 8-13. Anonymous callers are denied across RPCs, private answer keys, and core tables.
reset role;
reset request.jwt.claims;
set local role anon;

select throws_ok(
  $$select * from api.list_authoring_questions()$$,
  '42501',
  null,
  'anon cannot execute api.list_authoring_questions'
);

select throws_ok(
  $$select * from api.save_question_draft(
    current_setting('test.math_subject_id')::uuid,
    'Anon create attempt',
    array['A', 'B'],
    1
  )$$,
  '42501',
  null,
  'anon cannot execute api.save_question_draft'
);

select throws_ok(
  $$select * from private.question_answer_keys$$,
  '42501',
  null,
  'anon cannot read private.question_answer_keys'
);

select throws_ok(
  $$select * from core.questions$$,
  '42501',
  null,
  'anon cannot read core.questions directly'
);

select throws_ok(
  $$select * from core.question_versions$$,
  '42501',
  null,
  'anon cannot read core.question_versions directly'
);

select throws_ok(
  $$select * from core.question_options$$,
  '42501',
  null,
  'anon cannot read core.question_options directly'
);

-- 15-20. Schema and Data API catalog checks.
reset role;
reset request.jwt.claims;

select ok(
  not has_schema_privilege('anon', 'private', 'USAGE')
    and not has_schema_privilege('authenticated', 'private', 'USAGE'),
  'Neither anon nor authenticated has USAGE privilege on schema private'
);

select ok(
  not has_function_privilege(
    'anon',
    'api.save_question_draft(uuid, text, text[], integer, uuid, text, text, text, integer, text)',
    'EXECUTE'
  )
    and not has_function_privilege('anon', 'api.list_authoring_questions()', 'EXECUTE')
    and not has_function_privilege(
      'service_role',
      'api.save_question_draft(uuid, text, text[], integer, uuid, text, text, text, integer, text)',
      'EXECUTE'
    )
    and not has_function_privilege('service_role', 'api.list_authoring_questions()', 'EXECUTE'),
  'anon and service_role do not hold EXECUTE on question authoring RPCs'
);

select ok(
  not has_table_privilege('anon', 'private.question_answer_keys', 'SELECT')
    and not has_table_privilege('anon', 'private.question_answer_keys', 'INSERT')
    and not has_table_privilege('anon', 'private.question_answer_keys', 'UPDATE')
    and not has_table_privilege('anon', 'private.question_answer_keys', 'DELETE')
    and not has_table_privilege('authenticated', 'private.question_answer_keys', 'SELECT')
    and not has_table_privilege('authenticated', 'private.question_answer_keys', 'INSERT')
    and not has_table_privilege('authenticated', 'private.question_answer_keys', 'UPDATE')
    and not has_table_privilege('authenticated', 'private.question_answer_keys', 'DELETE')
    and not has_table_privilege('service_role', 'private.question_answer_keys', 'SELECT')
    and not has_table_privilege('service_role', 'private.question_answer_keys', 'INSERT')
    and not has_table_privilege('service_role', 'private.question_answer_keys', 'UPDATE')
    and not has_table_privilege('service_role', 'private.question_answer_keys', 'DELETE'),
  'No client or service role has direct privileges on private.question_answer_keys'
);

select is_empty(
  $$select table_name, column_name
    from information_schema.columns
    where table_schema = 'api'
      and column_name in ('correct_option_id', 'correct_option_index', 'scoring_rule_version', 'rubric')$$,
  'Schema api exposes no table or view columns named correct_option_id, correct_option_index, scoring_rule_version, or rubric'
);

select is_empty(
  $$select viewname
    from pg_catalog.pg_views
    where schemaname = 'api'
      and definition ilike '%question_answer_keys%'$$,
  'No view in schema api references private.question_answer_keys'
);

select is_empty(
  $$select distinct v.relname
    from pg_catalog.pg_class as v
    join pg_catalog.pg_namespace as vn on vn.oid = v.relnamespace
    join pg_catalog.pg_rewrite as rw on rw.ev_class = v.oid
    join pg_catalog.pg_depend as dep on dep.objid = rw.oid
    join pg_catalog.pg_class as ref on ref.oid = dep.refobjid
    join pg_catalog.pg_namespace as rn on rn.oid = ref.relnamespace
    where vn.nspname = 'api'
      and v.relkind in ('v', 'm')
      and rn.nspname = 'private'
      and ref.relkind in ('r', 'p', 'v', 'm')$$,
  'No view in schema api depends on any table or view in schema private'
);

select * from finish();
rollback;
