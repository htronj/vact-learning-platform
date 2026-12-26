-- T031.2 (🔒): Atomic exam publish RPC (`api.publish_exam`), version clone RPC
-- (`api.create_exam_version`), least-privilege `exam_author_writer` grants, and
-- post-publish immutability triggers. Self-contained rolled-back fixtures.
begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(36);

-- Extra synthetic users: Teacher Two (...31201) and Admin (...31202).
insert into auth.users (id, aud, role, email)
values
  ('00000000-0000-4000-8000-000000031201', 'authenticated', 'authenticated', 'vact-t312-teacher2@example.test'),
  ('00000000-0000-4000-8000-000000031202', 'authenticated', 'authenticated', 'vact-t312-admin@example.test')
on conflict (id) do nothing;

insert into core.profiles (user_id, full_name)
values
  ('00000000-0000-4000-8000-000000031201', 'T31.2 Teacher Two'),
  ('00000000-0000-4000-8000-000000031202', 'T31.2 Admin')
on conflict (user_id) do nothing;

delete from core.user_roles
where user_id in ('00000000-0000-4000-8000-000000031201', '00000000-0000-4000-8000-000000031202');
insert into core.user_roles (user_id, role_id)
select '00000000-0000-4000-8000-000000031201'::uuid, id from core.roles where name = 'Teacher'
union all
select '00000000-0000-4000-8000-000000031202'::uuid, id from core.roles where name = 'Admin';

-- 1. Least-privilege check on exam_author_writer and RPC execute grants.
select ok(
  not has_schema_privilege('exam_author_writer', 'auth', 'USAGE')
    and not has_table_privilege('exam_author_writer', 'private.question_answer_keys', 'SELECT')
    and not has_table_privilege('exam_author_writer', 'private.question_answer_keys', 'INSERT')
    and not has_table_privilege('exam_author_writer', 'private.question_answer_keys', 'UPDATE')
    and not has_table_privilege('exam_author_writer', 'private.question_answer_keys', 'DELETE')
    and not has_table_privilege('exam_author_writer', 'core.exams', 'INSERT')
    and not has_table_privilege('exam_author_writer', 'core.exams', 'DELETE')
    and not has_column_privilege('exam_author_writer', 'core.exams', 'created_by', 'UPDATE')
    and not has_table_privilege('exam_author_writer', 'core.questions', 'INSERT')
    and not has_table_privilege('exam_author_writer', 'core.questions', 'UPDATE')
    and not has_table_privilege('exam_author_writer', 'core.questions', 'DELETE')
    and not has_table_privilege('exam_author_writer', 'core.question_versions', 'INSERT')
    and not has_table_privilege('exam_author_writer', 'core.question_versions', 'UPDATE')
    and not has_table_privilege('exam_author_writer', 'core.question_versions', 'DELETE')
    and not has_table_privilege('exam_author_writer', 'core.question_groups', 'INSERT')
    and not has_table_privilege('exam_author_writer', 'core.question_groups', 'UPDATE')
    and not has_table_privilege('exam_author_writer', 'core.question_groups', 'DELETE')
    and not has_table_privilege('exam_author_writer', 'core.question_group_versions', 'INSERT')
    and not has_table_privilege('exam_author_writer', 'core.question_group_versions', 'UPDATE')
    and not has_table_privilege('exam_author_writer', 'core.question_group_versions', 'DELETE')
    and not has_table_privilege('exam_author_writer', 'core.subjects', 'SELECT')
    and not has_table_privilege('exam_author_writer', 'core.exam_versions', 'DELETE')
    and not has_table_privilege('exam_author_writer', 'core.exam_sections', 'DELETE')
    and not has_table_privilege('exam_author_writer', 'core.exam_questions', 'DELETE')
    and has_function_privilege('authenticated', 'api.publish_exam(uuid)', 'EXECUTE')
    and has_function_privilege('authenticated', 'api.create_exam_version(uuid)', 'EXECUTE')
    and not has_function_privilege('anon', 'api.publish_exam(uuid)', 'EXECUTE')
    and not has_function_privilege('service_role', 'api.publish_exam(uuid)', 'EXECUTE')
    and not has_function_privilege('anon', 'api.create_exam_version(uuid)', 'EXECUTE')
    and not has_function_privilege('service_role', 'api.create_exam_version(uuid)', 'EXECUTE'),
  'exam_author_writer has minimal grants with zero auth/answer-key/DELETE/table-wide subjects access'
);

do $$
declare
  v_math uuid := (select id from core.subjects where code = 'math');
  v_vi uuid := (select id from core.subjects where code = 'vi');
  v_owner uuid := '00000000-0000-4000-8000-000000000003';
begin
  perform set_config('test.math_id', v_math::text, true);
  perform set_config('test.vi_id', v_vi::text, true);

  -- Question fixtures
  insert into core.question_groups (id, created_by, status)
  values
    ('00000000-0000-4000-8000-000000312101', v_owner, 'draft'),
    ('00000000-0000-4000-8000-000000312102', v_owner, 'archived');
  insert into core.question_group_versions (id, group_id, version_no, version_status, title, content)
  values
    ('00000000-0000-4000-8000-000000312111', '00000000-0000-4000-8000-000000312101', 1, 'draft', 'Draft Group', 'Content'),
    ('00000000-0000-4000-8000-000000312112', '00000000-0000-4000-8000-000000312102', 1, 'published', 'Archived Parent Group', 'Content');

  insert into core.questions (id, created_by, status)
  values
    ('00000000-0000-4000-8000-000000312201', v_owner, 'published'),
    ('00000000-0000-4000-8000-000000312202', v_owner, 'draft'),
    ('00000000-0000-4000-8000-000000312203', v_owner, 'published'),
    ('00000000-0000-4000-8000-000000312204', v_owner, 'published'),
    ('00000000-0000-4000-8000-000000312205', v_owner, 'published'),
    ('00000000-0000-4000-8000-000000312206', v_owner, 'published'),
    ('00000000-0000-4000-8000-000000312207', v_owner, 'archived');

  insert into core.question_versions (id, question_id, version_no, version_status, subject_id, group_version_id, content)
  values
    ('00000000-0000-4000-8000-000000312301', '00000000-0000-4000-8000-000000312201', 1, 'published', v_math, null, 'Q1 v1 pub math'),
    ('00000000-0000-4000-8000-000000312302', '00000000-0000-4000-8000-000000312201', 2, 'draft', v_math, null, 'Q1 v2 draft math'),
    ('00000000-0000-4000-8000-000000312303', '00000000-0000-4000-8000-000000312202', 1, 'draft', v_math, null, 'Q2 v1 draft math'),
    ('00000000-0000-4000-8000-000000312304', '00000000-0000-4000-8000-000000312203', 1, 'published', v_math, '00000000-0000-4000-8000-000000312111', 'Q3 pub math draft group'),
    ('00000000-0000-4000-8000-000000312305', '00000000-0000-4000-8000-000000312204', 1, 'published', v_vi, null, 'Q4 v1 pub vi'),
    ('00000000-0000-4000-8000-000000312306', '00000000-0000-4000-8000-000000312205', 1, 'published', v_math, '00000000-0000-4000-8000-000000312112', 'Q5 pub math archived parent group'),
    ('00000000-0000-4000-8000-000000312307', '00000000-0000-4000-8000-000000312206', 1, 'published', v_math, null, 'Q6 v1 pub math'),
    ('00000000-0000-4000-8000-000000312308', '00000000-0000-4000-8000-000000312206', 2, 'published', v_math, null, 'Q6 v2 pub math'),
    ('00000000-0000-4000-8000-000000312309', '00000000-0000-4000-8000-000000312207', 1, 'published', v_math, null, 'Q7 pub version archived parent');

  insert into core.exams (id, title, created_by, status)
  values
    ('00000000-0000-4000-8000-000000312401', 'T31.2 Valid Exam', v_owner, 'draft'),
    ('00000000-0000-4000-8000-000000312402', 'T31.2 No Sections', v_owner, 'draft'),
    ('00000000-0000-4000-8000-000000312403', 'T31.2 Empty Section', v_owner, 'draft'),
    ('00000000-0000-4000-8000-000000312404', 'T31.2 Draft Question', v_owner, 'draft'),
    ('00000000-0000-4000-8000-000000312405', 'T31.2 Draft Group', v_owner, 'draft'),
    ('00000000-0000-4000-8000-000000312406', 'T31.2 Subject Mismatch', v_owner, 'draft'),
    ('00000000-0000-4000-8000-000000312407', 'T31.2 Duplicate Question Versions', v_owner, 'draft'),
    ('00000000-0000-4000-8000-000000312408', 'T31.2 Archived Exam', v_owner, 'archived'),
    ('00000000-0000-4000-8000-000000312409', 'T31.2 Archived Parent Group', v_owner, 'draft'),
    ('00000000-0000-4000-8000-000000312410', 'T31.2 Archived Parent Question', v_owner, 'draft');

  insert into core.exam_versions (id, exam_id, version_no, version_status, duration_minutes, scoring_method)
  values
    ('00000000-0000-4000-8000-000000312501', '00000000-0000-4000-8000-000000312401', 1, 'draft', 45, 'vact_standard'),
    ('00000000-0000-4000-8000-000000312502', '00000000-0000-4000-8000-000000312402', 1, 'draft', 30, 'vact_standard'),
    ('00000000-0000-4000-8000-000000312503', '00000000-0000-4000-8000-000000312403', 1, 'draft', 30, 'vact_standard'),
    ('00000000-0000-4000-8000-000000312504', '00000000-0000-4000-8000-000000312404', 1, 'draft', 30, 'vact_standard'),
    ('00000000-0000-4000-8000-000000312505', '00000000-0000-4000-8000-000000312405', 1, 'draft', 30, 'vact_standard'),
    ('00000000-0000-4000-8000-000000312506', '00000000-0000-4000-8000-000000312406', 1, 'draft', 30, 'vact_standard'),
    ('00000000-0000-4000-8000-000000312507', '00000000-0000-4000-8000-000000312407', 1, 'draft', 30, 'vact_standard'),
    ('00000000-0000-4000-8000-000000312508', '00000000-0000-4000-8000-000000312408', 1, 'draft', 30, 'vact_standard'),
    ('00000000-0000-4000-8000-000000312509', '00000000-0000-4000-8000-000000312409', 1, 'draft', 30, 'vact_standard'),
    ('00000000-0000-4000-8000-000000312510', '00000000-0000-4000-8000-000000312410', 1, 'draft', 30, 'vact_standard');

  insert into core.exam_sections (id, exam_version_id, subject_id, title, sort_order)
  values
    ('00000000-0000-4000-8000-000000312601', '00000000-0000-4000-8000-000000312501', v_math, 'Math', 1),
    ('00000000-0000-4000-8000-000000312602', '00000000-0000-4000-8000-000000312501', v_vi, 'VI', 2),
    ('00000000-0000-4000-8000-000000312603', '00000000-0000-4000-8000-000000312503', v_math, 'Empty', 1),
    ('00000000-0000-4000-8000-000000312604', '00000000-0000-4000-8000-000000312504', v_math, 'Math Draft Q', 1),
    ('00000000-0000-4000-8000-000000312605', '00000000-0000-4000-8000-000000312505', v_math, 'Math Draft G', 1),
    ('00000000-0000-4000-8000-000000312606', '00000000-0000-4000-8000-000000312506', v_vi, 'Wrong Sub', 1),
    ('00000000-0000-4000-8000-000000312607', '00000000-0000-4000-8000-000000312507', v_math, 'Dup Sec 1', 1),
    ('00000000-0000-4000-8000-000000312608', '00000000-0000-4000-8000-000000312507', v_math, 'Dup Sec 2', 2),
    ('00000000-0000-4000-8000-000000312609', '00000000-0000-4000-8000-000000312509', v_math, 'Math Arch G', 1),
    ('00000000-0000-4000-8000-000000312610', '00000000-0000-4000-8000-000000312510', v_math, 'Math Arch Q', 1);

  insert into core.exam_questions (id, exam_section_id, question_version_id, points, sort_order)
  values
    ('00000000-0000-4000-8000-000000312701', '00000000-0000-4000-8000-000000312601', '00000000-0000-4000-8000-000000312301', 10, 1),
    ('00000000-0000-4000-8000-000000312702', '00000000-0000-4000-8000-000000312602', '00000000-0000-4000-8000-000000312305', 15, 1),
    ('00000000-0000-4000-8000-000000312704', '00000000-0000-4000-8000-000000312604', '00000000-0000-4000-8000-000000312303', 10, 1),
    ('00000000-0000-4000-8000-000000312705', '00000000-0000-4000-8000-000000312605', '00000000-0000-4000-8000-000000312304', 10, 1),
    ('00000000-0000-4000-8000-000000312706', '00000000-0000-4000-8000-000000312606', '00000000-0000-4000-8000-000000312301', 10, 1),
    ('00000000-0000-4000-8000-000000312707', '00000000-0000-4000-8000-000000312607', '00000000-0000-4000-8000-000000312307', 10, 1),
    ('00000000-0000-4000-8000-000000312708', '00000000-0000-4000-8000-000000312608', '00000000-0000-4000-8000-000000312308', 10, 1),
    ('00000000-0000-4000-8000-000000312709', '00000000-0000-4000-8000-000000312609', '00000000-0000-4000-8000-000000312306', 10, 1),
    ('00000000-0000-4000-8000-000000312710', '00000000-0000-4000-8000-000000312610', '00000000-0000-4000-8000-000000312309', 10, 1);
end;
$$;

-- 2-4. Unauthorized & null-subject callers blocked.
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated"}';
select throws_ok(
  $$select * from api.publish_exam('00000000-0000-4000-8000-000000312401')$$,
  '42501', 'authentication required', 'Missing sub cannot publish exams'
);

set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000001"}';
select throws_ok(
  $$select * from api.publish_exam('00000000-0000-4000-8000-000000312401')$$,
  '42501', 'teacher or admin role required', 'Student cannot publish exams'
);

set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000031201"}';
select throws_ok(
  $$select * from api.publish_exam('00000000-0000-4000-8000-000000312401')$$,
  '42501', 'cannot publish another teacher exam', 'Other teacher cannot publish exam'
);

-- 5-15. Owner Teacher publish integrity guards.
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000003"}';

select throws_ok(
  $$select * from api.publish_exam(null)$$,
  '22023', 'exam_id is required', 'Null exam_id returns 22023'
);

select throws_ok(
  $$select * from api.publish_exam('00000000-0000-4000-8000-000000312999')$$,
  'P0002', 'exam not found', 'Missing exam returns P0002'
);

select throws_ok(
  $$select * from api.publish_exam('00000000-0000-4000-8000-000000312408')$$,
  '55000', 'archived exams cannot be published', 'Archived exam cannot be published'
);

select throws_ok(
  $$select * from api.publish_exam('00000000-0000-4000-8000-000000312402')$$,
  '55000', 'exam version must have at least one section', 'Exam without sections cannot be published'
);

select throws_ok(
  $$select * from api.publish_exam('00000000-0000-4000-8000-000000312403')$$,
  '55000', 'exam section must have at least one question', 'Exam with empty section cannot be published'
);

select throws_ok(
  $$select * from api.publish_exam('00000000-0000-4000-8000-000000312404')$$,
  '55000', 'exam contains unpublished question version', 'Exam with draft question cannot be published'
);

select throws_ok(
  $$select * from api.publish_exam('00000000-0000-4000-8000-000000312410')$$,
  '55000', 'exam contains unpublished question version', 'Exam with archived parent question cannot be published'
);

select throws_ok(
  $$select * from api.publish_exam('00000000-0000-4000-8000-000000312405')$$,
  '55000', 'exam contains unpublished question group version', 'Exam with draft stimulus group cannot be published'
);

select throws_ok(
  $$select * from api.publish_exam('00000000-0000-4000-8000-000000312409')$$,
  '55000', 'exam contains unpublished question group version', 'Exam with archived parent stimulus group cannot be published'
);

select throws_ok(
  $$select * from api.publish_exam('00000000-0000-4000-8000-000000312406')$$,
  '55000', 'exam question subject does not match section subject', 'Mismatched subject cannot be published'
);

select throws_ok(
  $$select * from api.publish_exam('00000000-0000-4000-8000-000000312407')$$,
  '55000', 'exam version contains duplicate question', 'Duplicate question_id across two distinct published versions is rejected'
);

-- 16. Valid publish succeeds and stamps published_at + totals.
select results_eq(
  $$select version_no, version_status::text, exam_status::text,
           (published_at is not null), section_count, question_count, total_points
    from api.publish_exam('00000000-0000-4000-8000-000000312401')$$,
  $$values (1, 'published'::text, 'published'::text, true, 2, 2, 25.00::numeric)$$,
  'Valid exam publishes with published_at, section_count=2, question_count=2, total_points=25.00'
);

-- 17. Failed draft stays draft; repeat publish fails with no draft version.
select throws_ok(
  $$select * from api.publish_exam('00000000-0000-4000-8000-000000312401')$$,
  '55000', 'no draft exam version to publish', 'Repeat publish without draft is rejected'
);

reset role;
reset request.jwt.claims;

select is(
  (select version_status from core.exam_versions where id = '00000000-0000-4000-8000-000000312504'),
  'draft',
  'Rejected publish leaves exam version in draft state'
);

-- 19-28. Post-publish immutability triggers block edits, deletes, status flips, and reparenting.
select throws_ok(
  $$update core.exam_versions set duration_minutes = 99
    where id = '00000000-0000-4000-8000-000000312501'$$,
  '55000', 'published exam version is immutable', 'Cannot mutate duration on published exam version'
);

select throws_ok(
  $$update core.exam_versions set version_status = 'draft', published_at = null
    where id = '00000000-0000-4000-8000-000000312501'$$,
  '55000', 'published exam version is immutable', 'Cannot revert published exam version to draft'
);

select throws_ok(
  $$update core.exam_versions set published_at = now() + interval '1 day'
    where id = '00000000-0000-4000-8000-000000312501'$$,
  '55000', 'published exam version is immutable', 'Cannot mutate published_at on published exam version'
);

select throws_ok(
  $$delete from core.exam_versions where id = '00000000-0000-4000-8000-000000312501'$$,
  '55000', 'published exam version is immutable', 'Cannot delete published exam version'
);

select throws_ok(
  $$insert into core.exam_sections (exam_version_id, subject_id, title, sort_order)
    values ('00000000-0000-4000-8000-000000312501', current_setting('test.math_id')::uuid, 'Extra', 3)$$,
  '55000', 'published exam version is immutable', 'Cannot add section to published exam version'
);

select throws_ok(
  $$update core.exam_sections set exam_version_id = '00000000-0000-4000-8000-000000312502'
    where id = '00000000-0000-4000-8000-000000312601'$$,
  '55000', 'published exam version is immutable', 'Cannot reparent section away from published exam version'
);

select throws_ok(
  $$delete from core.exam_sections where id = '00000000-0000-4000-8000-000000312601'$$,
  '55000', 'published exam version is immutable', 'Cannot delete section from published exam version'
);

select throws_ok(
  $$update core.exam_questions set points = 99
    where exam_section_id = '00000000-0000-4000-8000-000000312601'$$,
  '55000', 'published exam version is immutable', 'Cannot change points on published exam question'
);

select throws_ok(
  $$update core.exam_questions set exam_section_id = '00000000-0000-4000-8000-000000312603'
    where id = '00000000-0000-4000-8000-000000312701'$$,
  '55000', 'published exam version is immutable', 'Cannot reparent question away from published section'
);

select throws_ok(
  $$delete from core.exam_questions where id = '00000000-0000-4000-8000-000000312701'$$,
  '55000', 'published exam version is immutable', 'Cannot delete question from published exam section'
);

-- 29-30. Pure published -> archived is allowed on a spare version, then archived -> draft is blocked (no 2-step bypass).
insert into core.exams (id, title, created_by, status)
values ('00000000-0000-4000-8000-000000312411', 'T31.2 Archive Guard', '00000000-0000-4000-8000-000000000003', 'published');
insert into core.exam_versions (id, exam_id, version_no, version_status, duration_minutes, published_at)
values ('00000000-0000-4000-8000-000000312511', '00000000-0000-4000-8000-000000312411', 1, 'published', 30, now());

select lives_ok(
  $$update core.exam_versions set version_status = 'archived'
    where id = '00000000-0000-4000-8000-000000312511'$$,
  'Pure published -> archived status flip is allowed'
);

select throws_ok(
  $$update core.exam_versions set version_status = 'draft'
    where id = '00000000-0000-4000-8000-000000312511'$$,
  '55000', 'published exam version is immutable', 'Two-step archived -> draft bypass is rejected'
);

-- 31-36. create_exam_version authz, guards, full clone verification, and Admin publish v2 preserving v1.
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000001"}';
select throws_ok(
  $$select * from api.create_exam_version('00000000-0000-4000-8000-000000312401')$$,
  '42501', 'teacher or admin role required', 'Student cannot clone exam version'
);

set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000003"}';
select throws_ok(
  $$select * from api.create_exam_version('00000000-0000-4000-8000-000000312402')$$,
  '55000', 'exam already has an active draft version', 'Cannot clone exam that already has a draft'
);

select results_eq(
  $$select version_no, version_status::text, source_version_id
    from api.create_exam_version('00000000-0000-4000-8000-000000312401')$$,
  $$values (2, 'draft'::text, '00000000-0000-4000-8000-000000312501'::uuid)$$,
  'create_exam_version clones published v1 into draft v2'
);

reset role;
reset request.jwt.claims;

select ok(
  exists (
    select 1
    from core.exam_versions as ev
    where ev.exam_id = '00000000-0000-4000-8000-000000312401'
      and ev.version_no = 2
      and ev.version_status = 'draft'
      and ev.duration_minutes = 45
      and ev.scoring_method = 'vact_standard'
      and ev.published_at is null
      and (
        select count(*) from core.exam_sections as es where es.exam_version_id = ev.id
      ) = 2
      and (
        select coalesce(sum(eq.points), 0)
        from core.exam_sections as es
        join core.exam_questions as eq on eq.exam_section_id = es.id
        where es.exam_version_id = ev.id
      ) = 25.00
  ),
  'Cloned draft v2 preserves duration, scoring_method, null published_at, 2 sections, and 25.00 points'
);

set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000031202"}';
select is(
  (select version_no from api.publish_exam('00000000-0000-4000-8000-000000312401')),
  2,
  'Admin can publish cloned v2'
);

reset role;
reset request.jwt.claims;

select results_eq(
  $$select version_no, version_status::text
    from core.exam_versions
    where exam_id = '00000000-0000-4000-8000-000000312401'
    order by version_no$$,
  $$values (1, 'published'::text), (2, 'published'::text)$$,
  'Both v1 and v2 remain published after Admin publishes v2'
);

select * from finish();
rollback;
