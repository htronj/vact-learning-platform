-- T031.5: End-to-end matrix tests for exam draft visibility across roles
-- (`anon`, `Student`, other `Teacher`, owner `Teacher`, `Admin`) and full
-- post-publish immutability (versions, sections, questions, bidirectional
-- reparenting, repeat publish, and v2 clone preserving v1 intact).
begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(42);

insert into auth.users (id, aud, role, email)
values
  ('00000000-0000-4000-8000-000000031501', 'authenticated', 'authenticated', 'vact-t315-teacher2@example.test'),
  ('00000000-0000-4000-8000-000000031502', 'authenticated', 'authenticated', 'vact-t315-admin@example.test')
on conflict (id) do nothing;

insert into core.profiles (user_id, full_name)
values
  ('00000000-0000-4000-8000-000000031501', 'T31.5 Teacher Two'),
  ('00000000-0000-4000-8000-000000031502', 'T31.5 Admin')
on conflict (user_id) do nothing;

delete from core.user_roles
where user_id in (
  '00000000-0000-4000-8000-000000031501'::uuid,
  '00000000-0000-4000-8000-000000031502'::uuid
);
insert into core.user_roles (user_id, role_id)
select '00000000-0000-4000-8000-000000031501'::uuid, id from core.roles where name = 'Teacher'
union all
select '00000000-0000-4000-8000-000000031502'::uuid, id from core.roles where name = 'Admin';

-- 1. anon denied execute on all 4 exam RPCs.
select ok(
  not has_function_privilege('anon', 'api.list_exams(text, integer, integer)', 'EXECUTE')
    and not has_function_privilege('anon', 'api.get_exam_detail(uuid, uuid)', 'EXECUTE')
    and not has_function_privilege('anon', 'api.publish_exam(uuid)', 'EXECUTE')
    and not has_function_privilege('anon', 'api.create_exam_version(uuid)', 'EXECUTE'),
  'anon is denied execute on all exam list/detail/publish/version RPCs'
);

do $$
declare
  v_math uuid := (select id from core.subjects where code = 'math');
  v_owner uuid := '00000000-0000-4000-8000-000000000003';
begin
  perform set_config('test.math_id', v_math::text, true);

  insert into core.questions (id, created_by, status)
  values ('00000000-0000-4000-8000-000000315201', v_owner, 'draft');

  insert into core.question_versions (
    id, question_id, version_no, version_status, subject_id,
    content, difficulty, explanation, hint
  )
  values (
    '00000000-0000-4000-8000-000000315301', '00000000-0000-4000-8000-000000315201',
    1, 'draft', v_math, 'Matrix Question 1', 'easy', 'MATRIX_SECRET_EXPL', 'MATRIX_SECRET_HINT'
  );

  insert into core.question_options (id, question_version_id, content, sort_order)
  values
    ('00000000-0000-4000-8000-000000315311', '00000000-0000-4000-8000-000000315301', 'A', 1),
    ('00000000-0000-4000-8000-000000315312', '00000000-0000-4000-8000-000000315301', 'B', 2);

  insert into private.question_answer_keys (question_version_id, correct_option_id, scoring_rule_version)
  values ('00000000-0000-4000-8000-000000315301', '00000000-0000-4000-8000-000000315311', 'v1');

  update core.question_versions set version_status = 'published' where id = '00000000-0000-4000-8000-000000315301';
  update core.questions set status = 'published' where id = '00000000-0000-4000-8000-000000315201';

  insert into core.exams (id, title, created_by, status)
  values
    ('00000000-0000-4000-8000-000000315401', 'T31.5 Exam Pub', v_owner, 'draft'),
    ('00000000-0000-4000-8000-000000315402', 'T31.5 Exam Draft', v_owner, 'draft'),
    ('00000000-0000-4000-8000-000000315403', 'T31.5 Exam Archived', v_owner, 'archived');

  insert into core.exam_versions (id, exam_id, version_no, version_status, duration_minutes)
  values
    ('00000000-0000-4000-8000-000000315501', '00000000-0000-4000-8000-000000315401', 1, 'draft', 45),
    ('00000000-0000-4000-8000-000000315502', '00000000-0000-4000-8000-000000315402', 1, 'draft', 30),
    ('00000000-0000-4000-8000-000000315503', '00000000-0000-4000-8000-000000315403', 1, 'archived', 30);

  insert into core.exam_sections (id, exam_version_id, subject_id, title, sort_order)
  values
    ('00000000-0000-4000-8000-000000315601', '00000000-0000-4000-8000-000000315501', v_math, 'Pub Math', 1),
    ('00000000-0000-4000-8000-000000315602', '00000000-0000-4000-8000-000000315502', v_math, 'Draft Math', 1);

  insert into core.exam_questions (id, exam_section_id, question_version_id, points, sort_order)
  values
    ('00000000-0000-4000-8000-000000315701', '00000000-0000-4000-8000-000000315601', '00000000-0000-4000-8000-000000315301', 10, 1),
    ('00000000-0000-4000-8000-000000315702', '00000000-0000-4000-8000-000000315602', '00000000-0000-4000-8000-000000315301', 10, 1);
end;
$$;

-- 2-3. Owner Teacher publishes Exam 1 v1 and repeat publish is rejected.
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000003"}';

select results_eq(
  $$select version_no, version_status::text, exam_status::text, (published_at is not null)
    from api.publish_exam('00000000-0000-4000-8000-000000315401')$$,
  $$values (1, 'published'::text, 'published'::text, true)$$,
  'Owner Teacher publishes Exam 1 v1'
);

select throws_ok(
  $$select * from api.publish_exam('00000000-0000-4000-8000-000000315401')$$,
  '55000', 'no draft exam version to publish', 'Repeat publish without draft is rejected'
);

-- 4-6. Student visibility matrix.
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000001"}';

select throws_ok(
  $$select api.get_exam_detail('00000000-0000-4000-8000-000000315402')$$,
  'P0002', 'exam not found', 'Student cannot read draft exam (404 anti-enumeration)'
);

select throws_ok(
  $$select api.get_exam_detail('00000000-0000-4000-8000-000000315403')$$,
  'P0002', 'exam not found', 'Student cannot read archived exam (404 anti-enumeration)'
);

select results_eq(
  $$select exam_id, version_no
    from api.list_exams(null, 50, 0)
    where exam_id in (
      '00000000-0000-4000-8000-000000315401'::uuid,
      '00000000-0000-4000-8000-000000315402'::uuid,
      '00000000-0000-4000-8000-000000315403'::uuid
    )$$,
  $$values ('00000000-0000-4000-8000-000000315401'::uuid, 1)$$,
  'Student list_exams returns only published Exam 1 v1'
);

-- 7-9. Other Teacher visibility matrix.
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000031501"}';

select throws_ok(
  $$select api.get_exam_detail('00000000-0000-4000-8000-000000315402')$$,
  '42501', 'cannot view another teacher draft exam', 'Other Teacher blocked from draft exam (403)'
);

select throws_ok(
  $$select api.get_exam_detail('00000000-0000-4000-8000-000000315403')$$,
  '42501', 'cannot view another teacher draft exam', 'Other Teacher blocked from archived exam (403)'
);

select results_eq(
  $$select exam_id, version_no
    from api.list_exams(null, 50, 0)
    where exam_id in (
      '00000000-0000-4000-8000-000000315401'::uuid,
      '00000000-0000-4000-8000-000000315402'::uuid,
      '00000000-0000-4000-8000-000000315403'::uuid
    )$$,
  $$values ('00000000-0000-4000-8000-000000315401'::uuid, 1)$$,
  'Other Teacher list_exams returns only published Exam 1 v1'
);

-- 10-12. Owner Teacher sees all 3 own exams and can inspect draft/archived details.
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000003"}';
select results_eq(
  $$select exam_id, status::text, version_no, version_status::text
    from api.list_exams(null, 50, 0)
    where exam_id in (
      '00000000-0000-4000-8000-000000315401'::uuid,
      '00000000-0000-4000-8000-000000315402'::uuid,
      '00000000-0000-4000-8000-000000315403'::uuid
    )
    order by exam_id$$,
  $$values
    ('00000000-0000-4000-8000-000000315401'::uuid, 'published'::text, 1, 'published'::text),
    ('00000000-0000-4000-8000-000000315402'::uuid, 'draft'::text, 1, 'draft'::text),
    ('00000000-0000-4000-8000-000000315403'::uuid, 'archived'::text, 1, 'archived'::text)$$,
  'Owner Teacher list_exams sees published, draft, and archived own exams with versions'
);
select is(
  api.get_exam_detail('00000000-0000-4000-8000-000000315402')->>'status',
  'draft',
  'Owner Teacher can read own draft exam detail'
);
select is(
  api.get_exam_detail('00000000-0000-4000-8000-000000315403')->>'status',
  'archived',
  'Owner Teacher can read own archived exam detail'
);

-- 13-15. Admin sees all 3 exams and can inspect draft/archived details.
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000031502"}';
select results_eq(
  $$select exam_id, status::text, version_no, version_status::text
    from api.list_exams(null, 50, 0)
    where exam_id in (
      '00000000-0000-4000-8000-000000315401'::uuid,
      '00000000-0000-4000-8000-000000315402'::uuid,
      '00000000-0000-4000-8000-000000315403'::uuid
    )
    order by exam_id$$,
  $$values
    ('00000000-0000-4000-8000-000000315401'::uuid, 'published'::text, 1, 'published'::text),
    ('00000000-0000-4000-8000-000000315402'::uuid, 'draft'::text, 1, 'draft'::text),
    ('00000000-0000-4000-8000-000000315403'::uuid, 'archived'::text, 1, 'archived'::text)$$,
  'Admin list_exams sees all exams regardless of owner or status'
);
select is(
  api.get_exam_detail('00000000-0000-4000-8000-000000315402')->>'status',
  'draft',
  'Admin can read another teacher draft exam detail'
);
select is(
  api.get_exam_detail('00000000-0000-4000-8000-000000315403')->>'status',
  'archived',
  'Admin can read another teacher archived exam detail'
);

reset role;
reset request.jwt.claims;

-- 16-29. Full post-publish immutability matrix on Exam 1 v1 (including bidirectional reparenting).
select throws_ok(
  $$update core.exam_versions set duration_minutes = 99
    where id = '00000000-0000-4000-8000-000000315501'$$,
  '55000', 'published exam version is immutable', 'Cannot UPDATE duration on published version'
);
select throws_ok(
  $$update core.exam_versions set version_status = 'draft', published_at = null
    where id = '00000000-0000-4000-8000-000000315501'$$,
  '55000', 'published exam version is immutable', 'Cannot revert published version to draft'
);
select throws_ok(
  $$update core.exam_versions set published_at = now() + interval '1 day'
    where id = '00000000-0000-4000-8000-000000315501'$$,
  '55000', 'published exam version is immutable', 'Cannot UPDATE published_at on published version'
);
select throws_ok(
  $$delete from core.exam_versions where id = '00000000-0000-4000-8000-000000315501'$$,
  '55000', 'published exam version is immutable', 'Cannot DELETE published version'
);
select throws_ok(
  $$insert into core.exam_sections (exam_version_id, subject_id, title, sort_order)
    values ('00000000-0000-4000-8000-000000315501', current_setting('test.math_id')::uuid, 'Extra', 2)$$,
  '55000', 'published exam version is immutable', 'Cannot INSERT section into published version'
);
select throws_ok(
  $$update core.exam_sections set title = 'Tampered'
    where id = '00000000-0000-4000-8000-000000315601'$$,
  '55000', 'published exam version is immutable', 'Cannot UPDATE section on published version'
);
select throws_ok(
  $$update core.exam_sections set exam_version_id = '00000000-0000-4000-8000-000000315502'
    where id = '00000000-0000-4000-8000-000000315601'$$,
  '55000', 'published exam version is immutable', 'Cannot reparent section away from published version'
);
select throws_ok(
  $$update core.exam_sections set exam_version_id = '00000000-0000-4000-8000-000000315501', sort_order = 2
    where id = '00000000-0000-4000-8000-000000315602'$$,
  '55000', 'published exam version is immutable', 'Cannot reparent draft section into published version'
);
select throws_ok(
  $$delete from core.exam_sections where id = '00000000-0000-4000-8000-000000315601'$$,
  '55000', 'published exam version is immutable', 'Cannot DELETE section from published version'
);
select throws_ok(
  $$insert into core.exam_questions (exam_section_id, question_version_id, points, sort_order)
    values ('00000000-0000-4000-8000-000000315601', '00000000-0000-4000-8000-000000315301', 10, 2)$$,
  '55000', 'published exam version is immutable', 'Cannot INSERT question into published section'
);
select throws_ok(
  $$update core.exam_questions set points = 999
    where id = '00000000-0000-4000-8000-000000315701'$$,
  '55000', 'published exam version is immutable', 'Cannot UPDATE points on published question'
);
select throws_ok(
  $$update core.exam_questions set exam_section_id = '00000000-0000-4000-8000-000000315602'
    where id = '00000000-0000-4000-8000-000000315701'$$,
  '55000', 'published exam version is immutable', 'Cannot reparent question away from published section'
);
select throws_ok(
  $$update core.exam_questions set exam_section_id = '00000000-0000-4000-8000-000000315601', sort_order = 2
    where id = '00000000-0000-4000-8000-000000315702'$$,
  '55000', 'published exam version is immutable', 'Cannot reparent draft question into published section'
);
select throws_ok(
  $$delete from core.exam_questions where id = '00000000-0000-4000-8000-000000315701'$$,
  '55000', 'published exam version is immutable', 'Cannot DELETE question from published section'
);

-- 30-31. Clone v1 -> editable draft v2 while v1 stays untouched.
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000003"}';
select results_eq(
  $$select version_no, version_status::text, source_version_id
    from api.create_exam_version('00000000-0000-4000-8000-000000315401')$$,
  $$values (2, 'draft'::text, '00000000-0000-4000-8000-000000315501'::uuid)$$,
  'Owner clones published v1 into draft v2'
);

reset role;
reset request.jwt.claims;

select lives_ok(
  $$update core.exam_versions set duration_minutes = 90
    where exam_id = '00000000-0000-4000-8000-000000315401' and version_no = 2$$,
  'Draft v2 duration can be edited while published v1 stays locked'
);

do $$
begin
  perform set_config(
    'test.v2_id',
    (select id::text from core.exam_versions where exam_id = '00000000-0000-4000-8000-000000315401' and version_no = 2),
    true
  );
end;
$$;

-- 32-40. Draft v2 open visibility matrix across all 4 roles, then Admin publishes v2.
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000001"}';

select results_eq(
  $$select version_no, version_status::text
    from api.list_exams(null, 50, 0)
    where exam_id = '00000000-0000-4000-8000-000000315401'::uuid$$,
  $$values (1, 'published'::text)$$,
  'Student list_exams still shows published v1 while draft v2 is open'
);
select throws_ok(
  $$select api.get_exam_detail('00000000-0000-4000-8000-000000315401', current_setting('test.v2_id')::uuid)$$,
  'P0002', 'exam not found', 'Student cannot view draft v2 on published exam'
);
select is(
  (api.get_exam_detail('00000000-0000-4000-8000-000000315401')->>'duration_minutes')::int,
  45,
  'Student default detail continues serving published v1 (45m)'
);

set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000031501"}';
select results_eq(
  $$select version_no, version_status::text
    from api.list_exams(null, 50, 0)
    where exam_id = '00000000-0000-4000-8000-000000315401'::uuid$$,
  $$values (1, 'published'::text)$$,
  'Other Teacher list_exams still shows published v1 while draft v2 is open'
);
select throws_ok(
  $$select api.get_exam_detail('00000000-0000-4000-8000-000000315401', current_setting('test.v2_id')::uuid)$$,
  '42501', 'cannot view another teacher draft exam', 'Other Teacher blocked from draft v2 on published exam'
);
select is(
  (api.get_exam_detail('00000000-0000-4000-8000-000000315401')->>'duration_minutes')::int,
  45,
  'Other Teacher default detail continues serving published v1 (45m)'
);

set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000003"}';
select is(
  (api.get_exam_detail('00000000-0000-4000-8000-000000315401')->>'duration_minutes')::int,
  90,
  'Owner Teacher default detail sees editable draft v2 (90m)'
);

set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000031502"}';
select is(
  (api.get_exam_detail('00000000-0000-4000-8000-000000315401', current_setting('test.v2_id')::uuid)->>'duration_minutes')::int,
  90,
  'Admin can inspect draft v2 (90m)'
);
select is(
  (select version_no from api.publish_exam('00000000-0000-4000-8000-000000315401')),
  2,
  'Admin publishes draft v2'
);

reset role;
reset request.jwt.claims;

-- 41-42. Both v1 and v2 remain intact (sections, questions, points, scoring_method, published_at); Student sees populated safe DTO.
select results_eq(
  $$select
      ev.version_no,
      ev.version_status::text,
      ev.duration_minutes,
      ev.scoring_method::text,
      (ev.published_at is not null),
      count(distinct es.id)::integer,
      count(eq.id)::integer,
      coalesce(sum(eq.points), 0)::numeric
    from core.exam_versions as ev
    left join core.exam_sections as es on es.exam_version_id = ev.id
    left join core.exam_questions as eq on eq.exam_section_id = es.id
      and eq.question_version_id = '00000000-0000-4000-8000-000000315301'::uuid
    where ev.exam_id = '00000000-0000-4000-8000-000000315401'::uuid
    group by ev.id, ev.version_no, ev.version_status, ev.duration_minutes, ev.scoring_method, ev.published_at
    order by ev.version_no$$,
  $$values
    (1, 'published'::text, 45, 'vact_standard'::text, true, 1, 1, 10.00::numeric),
    (2, 'published'::text, 90, 'vact_standard'::text, true, 1, 1, 10.00::numeric)$$,
  'Published v1 (45m) and v2 (90m) both preserve scoring_method, published_at, sections, pinned questions, and points'
);

set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000001"}';

select ok(
  (
    with d as (
      select api.get_exam_detail('00000000-0000-4000-8000-000000315401') as payload
    )
    select (payload->>'version_no')::int = 2
       and (payload->>'duration_minutes')::int = 90
       and jsonb_array_length(payload->'sections') = 1
       and jsonb_array_length(payload->'sections'->0->'questions') = 1
       and jsonb_array_length(payload->'sections'->0->'questions'->0->'options') = 2
       and not pg_catalog.jsonb_path_exists(payload, '$.**.correct_option_id')
       and not pg_catalog.jsonb_path_exists(payload, '$.**.explanation')
       and not pg_catalog.jsonb_path_exists(payload, '$.**.hint')
       and not pg_catalog.jsonb_path_exists(payload, '$.**.scoring_rule_version')
       and (payload::text not like '%MATRIX_SECRET_EXPL%')
       and (payload::text not like '%MATRIX_SECRET_HINT%')
    from d
  ),
  'Student sees populated newly published v2 with zero secret key or value leakage'
);

reset role;
reset request.jwt.claims;

select * from finish();
rollback;
