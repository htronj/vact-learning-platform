-- T031.3 (🔒): Safe exam list/detail RPCs (`api.list_exams`, `api.get_exam_detail`),
-- draft visibility matrix, roleless rejection, anti-enumeration 404 for Students,
-- and zero leakage of answer keys, explanations, hints, or scoring rules.
begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(34);

-- Extra synthetic users: Teacher Two (...31301), Admin (...31302), Roleless (...31303).
insert into auth.users (id, aud, role, email)
values
  ('00000000-0000-4000-8000-000000031301', 'authenticated', 'authenticated', 'vact-t313-teacher2@example.test'),
  ('00000000-0000-4000-8000-000000031302', 'authenticated', 'authenticated', 'vact-t313-admin@example.test'),
  ('00000000-0000-4000-8000-000000031303', 'authenticated', 'authenticated', 'vact-t313-roleless@example.test')
on conflict (id) do nothing;

insert into core.profiles (user_id, full_name)
values
  ('00000000-0000-4000-8000-000000031301', 'T31.3 Teacher Two'),
  ('00000000-0000-4000-8000-000000031302', 'T31.3 Admin'),
  ('00000000-0000-4000-8000-000000031303', 'T31.3 Roleless')
on conflict (user_id) do nothing;

delete from core.user_roles
where user_id in (
  '00000000-0000-4000-8000-000000031301'::uuid,
  '00000000-0000-4000-8000-000000031302'::uuid,
  '00000000-0000-4000-8000-000000031303'::uuid
);
insert into core.user_roles (user_id, role_id)
select '00000000-0000-4000-8000-000000031301'::uuid, id from core.roles where name = 'Teacher'
union all
select '00000000-0000-4000-8000-000000031302'::uuid, id from core.roles where name = 'Admin';

-- 1. Least-privilege check: no answer keys, explanation, hint, unused columns, or anon/service_role execute.
select ok(
  not has_table_privilege('exam_author_writer', 'private.question_answer_keys', 'SELECT')
    and not has_column_privilege('exam_author_writer', 'core.question_versions', 'explanation', 'SELECT')
    and not has_column_privilege('exam_author_writer', 'core.question_versions', 'hint', 'SELECT')
    and not has_column_privilege('exam_author_writer', 'core.exam_versions', 'created_at', 'SELECT')
    and not has_table_privilege('exam_author_writer', 'core.subjects', 'INSERT')
    and not has_table_privilege('exam_author_writer', 'core.subjects', 'UPDATE')
    and not has_table_privilege('exam_author_writer', 'core.subjects', 'DELETE')
    and not has_table_privilege('exam_author_writer', 'core.question_options', 'INSERT')
    and not has_table_privilege('exam_author_writer', 'core.question_options', 'UPDATE')
    and not has_table_privilege('exam_author_writer', 'core.question_options', 'DELETE')
    and has_function_privilege('authenticated', 'api.list_exams(text, integer, integer)', 'EXECUTE')
    and has_function_privilege('authenticated', 'api.get_exam_detail(uuid, uuid)', 'EXECUTE')
    and not has_function_privilege('anon', 'api.list_exams(text, integer, integer)', 'EXECUTE')
    and not has_function_privilege('service_role', 'api.list_exams(text, integer, integer)', 'EXECUTE')
    and not has_function_privilege('anon', 'api.get_exam_detail(uuid, uuid)', 'EXECUTE')
    and not has_function_privilege('service_role', 'api.get_exam_detail(uuid, uuid)', 'EXECUTE'),
  'exam_author_writer has minimal read-only grants with zero answer-key/explanation/hint access'
);

do $$
declare
  v_math uuid := (select id from core.subjects where code = 'math');
  v_owner uuid := '00000000-0000-4000-8000-000000000003';
begin
  -- Published shared-stimulus group + published question with secret answer key/explanation/hint.
  insert into core.question_groups (id, created_by, status)
  values ('00000000-0000-4000-8000-000000313101', v_owner, 'published');

  insert into core.question_group_versions (id, group_id, version_no, version_status, title, content)
  values ('00000000-0000-4000-8000-000000313111', '00000000-0000-4000-8000-000000313101', 1, 'published', 'Shared Stimulus Title', 'Shared Stimulus Body');

  insert into core.questions (id, created_by, status)
  values ('00000000-0000-4000-8000-000000313201', v_owner, 'draft');

  insert into core.question_versions (
    id, question_id, version_no, version_status, subject_id, group_version_id,
    content, difficulty, estimated_seconds, explanation, hint
  )
  values (
    '00000000-0000-4000-8000-000000313301', '00000000-0000-4000-8000-000000313201',
    1, 'draft', v_math, '00000000-0000-4000-8000-000000313111',
    'Solve 2 + 2', 'easy', 60, 'SECRET_EXPLANATION', 'SECRET_HINT'
  );

  insert into core.question_options (id, question_version_id, content, sort_order)
  values
    ('00000000-0000-4000-8000-000000313311', '00000000-0000-4000-8000-000000313301', '4', 1),
    ('00000000-0000-4000-8000-000000313312', '00000000-0000-4000-8000-000000313301', '5', 2);

  insert into private.question_answer_keys (question_version_id, correct_option_id, scoring_rule_version)
  values ('00000000-0000-4000-8000-000000313301', '00000000-0000-4000-8000-000000313311', 'v1');

  update core.question_versions
  set version_status = 'published'
  where id = '00000000-0000-4000-8000-000000313301';
  update core.questions
  set status = 'published'
  where id = '00000000-0000-4000-8000-000000313201';

  -- Exams owned by Teacher One (...0003):
  --  ...313401: published (+ published v1 + draft v2)
  --  ...313402: draft-only (with draft v1)
  --  ...313403: archived (with archived v1)
  --  ...313404: published status but ONLY draft v1 (must be hidden from Student/other Teacher)
  --  ...313405: draft exam with 0 versions (visible to Owner/Admin in list with null version_id)
  insert into core.exams (id, title, created_by, status)
  values
    ('00000000-0000-4000-8000-000000313401', 'T31.3 Published With Draft V2', v_owner, 'published'),
    ('00000000-0000-4000-8000-000000313402', 'T31.3 Draft Only', v_owner, 'draft'),
    ('00000000-0000-4000-8000-000000313403', 'T31.3 Archived Exam', v_owner, 'archived'),
    ('00000000-0000-4000-8000-000000313404', 'T31.3 Published But Draft Version Only', v_owner, 'published'),
    ('00000000-0000-4000-8000-000000313405', 'T31.3 Draft Zero Versions', v_owner, 'draft');

  insert into core.exam_versions (id, exam_id, version_no, version_status, duration_minutes, published_at)
  values
    ('00000000-0000-4000-8000-000000313501', '00000000-0000-4000-8000-000000313401', 1, 'draft', 45, null),
    ('00000000-0000-4000-8000-000000313503', '00000000-0000-4000-8000-000000313402', 1, 'draft', 30, null),
    ('00000000-0000-4000-8000-000000313504', '00000000-0000-4000-8000-000000313403', 1, 'archived', 30, null),
    ('00000000-0000-4000-8000-000000313505', '00000000-0000-4000-8000-000000313404', 1, 'draft', 30, null);

  insert into core.exam_sections (id, exam_version_id, subject_id, title, sort_order)
  values
    ('00000000-0000-4000-8000-000000313601', '00000000-0000-4000-8000-000000313501', v_math, 'Math Section', 1);

  insert into core.exam_questions (id, exam_section_id, question_version_id, points, sort_order)
  values
    ('00000000-0000-4000-8000-000000313701', '00000000-0000-4000-8000-000000313601', '00000000-0000-4000-8000-000000313301', 10, 1);

  update core.exam_versions
  set version_status = 'published', published_at = now() - interval '1 hour'
  where id = '00000000-0000-4000-8000-000000313501';

  insert into core.exam_versions (id, exam_id, version_no, version_status, duration_minutes, published_at)
  values ('00000000-0000-4000-8000-000000313502', '00000000-0000-4000-8000-000000313401', 2, 'draft', 60, null);
end;
$$;

-- 2-9. Auth, roleless user, and input validation checks.
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated"}';
select throws_ok(
  $$select * from api.list_exams()$$,
  '42501', 'authentication required', 'Missing sub cannot list exams'
);

set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000031303"}';
select throws_ok(
  $$select * from api.list_exams()$$,
  '42501', 'assigned role required', 'Roleless authenticated user cannot list exams'
);
select throws_ok(
  $$select api.get_exam_detail('00000000-0000-4000-8000-000000313401')$$,
  '42501', 'assigned role required', 'Roleless authenticated user cannot read exam detail'
);

set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000001"}';
select throws_ok(
  $$select * from api.list_exams(null, 0, 0)$$,
  '22023', 'limit must be between 1 and 50', 'limit=0 is rejected'
);
select throws_ok(
  $$select * from api.list_exams(null, 51, 0)$$,
  '22023', 'limit must be between 1 and 50', 'limit=51 is rejected'
);
select throws_ok(
  $$select * from api.list_exams(null, 10, -1)$$,
  '22023', 'offset must be non-negative', 'offset=-1 is rejected'
);
select throws_ok(
  $$select * from api.list_exams('bogus', 10, 0)$$,
  '22023', 'invalid status filter', 'Invalid status filter is rejected'
);
select throws_ok(
  $$select api.get_exam_detail(null)$$,
  '22023', 'exam_id is required', 'Null exam_id is rejected'
);

-- 10-19. Student visibility & anti-enumeration & key-based zero secret leakage.
select results_eq(
  $$select exam_id, version_no, version_status::text
    from api.list_exams(null, 50, 0)
    where exam_id in (
      '00000000-0000-4000-8000-000000313401'::uuid,
      '00000000-0000-4000-8000-000000313402'::uuid,
      '00000000-0000-4000-8000-000000313403'::uuid,
      '00000000-0000-4000-8000-000000313404'::uuid,
      '00000000-0000-4000-8000-000000313405'::uuid
    )$$,
  $$values ('00000000-0000-4000-8000-000000313401'::uuid, 1, 'published'::text)$$,
  'Student list_exams returns only published exam at published v1 (hides draft, archived, draft-only published, zero-version draft, and draft v2)'
);

select is(
  (select count(*)::integer from api.list_exams('draft', 50, 0)),
  0,
  'Student filtering by draft receives 0 rows'
);

select is(
  (select count(*)::integer from api.list_exams('archived', 50, 0)),
  0,
  'Student filtering by archived receives 0 rows'
);

select throws_ok(
  $$select api.get_exam_detail('00000000-0000-4000-8000-000000313402')$$,
  'P0002', 'exam not found', 'Student reading draft exam gets 404'
);

select throws_ok(
  $$select api.get_exam_detail('00000000-0000-4000-8000-000000313403')$$,
  'P0002', 'exam not found', 'Student reading archived exam gets 404'
);

select throws_ok(
  $$select api.get_exam_detail('00000000-0000-4000-8000-000000313404')$$,
  'P0002', 'exam not found', 'Student reading published exam with draft-only version gets 404'
);

select throws_ok(
  $$select api.get_exam_detail('00000000-0000-4000-8000-000000313401', '00000000-0000-4000-8000-000000313502')$$,
  'P0002', 'exam not found', 'Student requesting draft v2 on published exam gets 404'
);

select throws_ok(
  $$select api.get_exam_detail('00000000-0000-4000-8000-000000313401', '00000000-0000-4000-8000-000000313503')$$,
  'P0002', 'exam not found', 'Student passing cross-exam version_id gets identical P0002 exam not found'
);

select throws_ok(
  $$select api.get_exam_detail('00000000-0000-4000-8000-000000313401', '00000000-0000-4000-8000-000000313999')$$,
  'P0002', 'exam not found', 'Student requesting nonexistent version gets identical P0002 exam not found'
);

select ok(
  (
    with d as (
      select api.get_exam_detail('00000000-0000-4000-8000-000000313401') as payload
    )
    select (payload->>'version_no')::int = 1
       and (payload->>'version_status') = 'published'
       and (payload->>'section_count')::int = 1
       and (payload->>'question_count')::int = 1
       and (payload->>'total_points')::numeric = 10
       and (payload->'sections'->0->>'subject_code') = 'math'
       and (payload->'sections'->0->'questions'->0->>'group_title') = 'Shared Stimulus Title'
       and (payload->'sections'->0->'questions'->0->>'group_content') = 'Shared Stimulus Body'
       and jsonb_array_length(payload->'sections'->0->'questions'->0->'options') = 2
       and not pg_catalog.jsonb_path_exists(payload, '$.**.correct_option_id')
       and not pg_catalog.jsonb_path_exists(payload, '$.**.explanation')
       and not pg_catalog.jsonb_path_exists(payload, '$.**.hint')
       and not pg_catalog.jsonb_path_exists(payload, '$.**.scoring_rule_version')
       and (payload::text not like '%SECRET_EXPLANATION%')
       and (payload::text not like '%SECRET_HINT%')
    from d
  ),
  'Student get_exam_detail returns safe ordered v1 DTO with stimulus/options and zero secret keys or values'
);

-- 20-23. Non-owner Teacher Two visibility & 403 on drafts.
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000031301"}';

select results_eq(
  $$select exam_id, version_no, version_status::text
    from api.list_exams(null, 50, 0)
    where exam_id in (
      '00000000-0000-4000-8000-000000313401'::uuid,
      '00000000-0000-4000-8000-000000313402'::uuid,
      '00000000-0000-4000-8000-000000313403'::uuid,
      '00000000-0000-4000-8000-000000313404'::uuid,
      '00000000-0000-4000-8000-000000313405'::uuid
    )$$,
  $$values ('00000000-0000-4000-8000-000000313401'::uuid, 1, 'published'::text)$$,
  'Other Teacher list_exams sees published v1 only and hides another teacher draft/archived/draft-only/v2 draft'
);

select throws_ok(
  $$select api.get_exam_detail('00000000-0000-4000-8000-000000313402')$$,
  '42501', 'cannot view another teacher draft exam', 'Other Teacher reading draft exam gets 42501'
);

select throws_ok(
  $$select api.get_exam_detail('00000000-0000-4000-8000-000000313401', '00000000-0000-4000-8000-000000313502')$$,
  '42501', 'cannot view another teacher draft exam', 'Other Teacher requesting draft v2 gets 42501'
);

select is(
  (api.get_exam_detail('00000000-0000-4000-8000-000000313401')->>'version_no')::int,
  1,
  'Other Teacher default detail returns published v1'
);

-- 24-29. Owner Teacher One sees all own exams (including zero-version draft), draft v2 by default, and published v1 by version_id.
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000003"}';

select results_eq(
  $$select exam_id, version_no, version_status::text
    from api.list_exams(null, 50, 0)
    where exam_id in (
      '00000000-0000-4000-8000-000000313401'::uuid,
      '00000000-0000-4000-8000-000000313402'::uuid,
      '00000000-0000-4000-8000-000000313403'::uuid,
      '00000000-0000-4000-8000-000000313404'::uuid,
      '00000000-0000-4000-8000-000000313405'::uuid
    )
    order by exam_id$$,
  $$values
    ('00000000-0000-4000-8000-000000313401'::uuid, 2, 'draft'::text),
    ('00000000-0000-4000-8000-000000313402'::uuid, 1, 'draft'::text),
    ('00000000-0000-4000-8000-000000313403'::uuid, 1, 'archived'::text),
    ('00000000-0000-4000-8000-000000313404'::uuid, 1, 'draft'::text),
    ('00000000-0000-4000-8000-000000313405'::uuid, null::integer, null::text)$$,
  'Owner Teacher sees all own exams including zero-version draft'
);

select is(
  (api.get_exam_detail('00000000-0000-4000-8000-000000313401')->>'version_no')::int,
  2,
  'Owner Teacher default detail returns latest draft v2'
);

select is(
  (api.get_exam_detail('00000000-0000-4000-8000-000000313401', '00000000-0000-4000-8000-000000313501')->>'version_no')::int,
  1,
  'Owner Teacher can explicitly read published v1 by version_id'
);

select throws_ok(
  $$select api.get_exam_detail('00000000-0000-4000-8000-000000313401', '00000000-0000-4000-8000-000000313999')$$,
  'P0002', 'exam version not found', 'Owner Teacher requesting unknown version_id gets exam version not found'
);

select throws_ok(
  $$select api.get_exam_detail('00000000-0000-4000-8000-000000313405')$$,
  'P0002', 'exam version not found', 'Owner Teacher reading zero-version draft gets exam version not found'
);

select ok(
  (select section_count = 0 and question_count = 0 and total_points = 0
   from api.list_exams('draft', 50, 0)
   where exam_id = '00000000-0000-4000-8000-000000313405'),
  'Owner Teacher zero-version draft reports zero counts and points'
);

-- 30-34. Admin sees all exams/versions and draft v2, and pagination matches.
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000031302"}';

select results_eq(
  $$select exam_id, version_no
    from api.list_exams(null, 50, 0)
    where exam_id in (
      '00000000-0000-4000-8000-000000313401'::uuid,
      '00000000-0000-4000-8000-000000313402'::uuid,
      '00000000-0000-4000-8000-000000313403'::uuid,
      '00000000-0000-4000-8000-000000313404'::uuid,
      '00000000-0000-4000-8000-000000313405'::uuid
    )
    order by exam_id$$,
  $$values
    ('00000000-0000-4000-8000-000000313401'::uuid, 2),
    ('00000000-0000-4000-8000-000000313402'::uuid, 1),
    ('00000000-0000-4000-8000-000000313403'::uuid, 1),
    ('00000000-0000-4000-8000-000000313404'::uuid, 1),
    ('00000000-0000-4000-8000-000000313405'::uuid, null::integer)$$,
  'Admin sees all exams including another teacher draft, zero-version draft, and draft v2'
);

select is(
  (api.get_exam_detail('00000000-0000-4000-8000-000000313402')->>'status'),
  'draft',
  'Admin can inspect another teacher draft exam detail'
);

select is(
  (api.get_exam_detail('00000000-0000-4000-8000-000000313401', '00000000-0000-4000-8000-000000313502')->>'version_no')::int,
  2,
  'Admin can inspect another teacher draft v2 detail'
);

select ok(
  (select count(*) = 1 from api.list_exams(null, 1, 0))
    and (select total_count >= 5 from api.list_exams(null, 1, 0) limit 1),
  'Pagination limit=1 returns 1 row with total_count >= 5'
);

select is(
  (select count(*)::integer from api.list_exams(null, 10, 500)),
  0,
  'Pagination offset past total returns 0 rows cleanly'
);

reset role;
reset request.jwt.claims;

select * from finish();
rollback;
