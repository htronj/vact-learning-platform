-- T031.1: Schema, constraints, RLS, least-privilege revokes, and touch
-- trigger checks for core.exams, core.exam_versions, core.exam_sections,
-- and core.exam_questions. Self-contained fixtures (rolls back cleanly).
begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(29);

-- 1. RLS enabled, zero anon policies, and direct access revoked across roles.
select ok(
  (select relrowsecurity from pg_catalog.pg_class where oid = 'core.exams'::regclass)
    and (select relrowsecurity from pg_catalog.pg_class where oid = 'core.exam_versions'::regclass)
    and (select relrowsecurity from pg_catalog.pg_class where oid = 'core.exam_sections'::regclass)
    and (select relrowsecurity from pg_catalog.pg_class where oid = 'core.exam_questions'::regclass)
    and not exists (
      select 1 from pg_catalog.pg_policies
      where schemaname = 'core'
        and tablename in ('exams', 'exam_versions', 'exam_sections', 'exam_questions')
        and 'anon' = any (roles)
    )
    and not has_table_privilege('anon', 'core.exams', 'SELECT')
    and not has_table_privilege('authenticated', 'core.exams', 'SELECT')
    and not has_table_privilege('service_role', 'core.exams', 'SELECT')
    and not has_table_privilege('authenticated', 'core.exams', 'INSERT')
    and not has_table_privilege('anon', 'core.exam_versions', 'SELECT')
    and not has_table_privilege('authenticated', 'core.exam_versions', 'INSERT')
    and not has_table_privilege('service_role', 'core.exam_versions', 'UPDATE')
    and not has_table_privilege('anon', 'core.exam_sections', 'SELECT')
    and not has_table_privilege('authenticated', 'core.exam_sections', 'INSERT')
    and not has_table_privilege('service_role', 'core.exam_sections', 'DELETE')
    and not has_table_privilege('anon', 'core.exam_questions', 'SELECT')
    and not has_table_privilege('authenticated', 'core.exam_questions', 'INSERT')
    and not has_table_privilege('service_role', 'core.exam_questions', 'DELETE')
    and not has_function_privilege('anon', 'private.touch_exam()', 'EXECUTE')
    and not has_function_privilege('authenticated', 'private.touch_exam()', 'EXECUTE')
    and not has_function_privilege('service_role', 'private.touch_exam()', 'EXECUTE'),
  'All exam tables use RLS with direct grants revoked and touch_exam internal'
);

do $$
begin
  perform set_config(
    'test.math_subject_id',
    (select id::text from core.subjects where code = 'math'),
    true
  );
  perform set_config(
    'test.vi_subject_id',
    (select id::text from core.subjects where code = 'vi'),
    true
  );
end;
$$;

-- Self-contained question fixtures inside this rolled-back transaction.
insert into core.questions (id, created_by, status)
values
  ('00000000-0000-4000-8000-000000319801', '00000000-0000-4000-8000-000000000003', 'published'),
  ('00000000-0000-4000-8000-000000319802', '00000000-0000-4000-8000-000000000003', 'published');

insert into core.question_versions (id, question_id, version_no, version_status, subject_id, content, difficulty)
values
  ('00000000-0000-4000-8000-000000319901', '00000000-0000-4000-8000-000000319801', 1, 'published', current_setting('test.math_subject_id')::uuid, 'T031.1 fixture Q1', 'easy'),
  ('00000000-0000-4000-8000-000000319902', '00000000-0000-4000-8000-000000319802', 1, 'published', current_setting('test.math_subject_id')::uuid, 'T031.1 fixture Q2', 'medium');

-- 2. Valid inserts: timed draft exam + untimed exam + archived versions (null & non-null published_at) + section + pinned question version.
insert into core.exams (id, title, description, exam_type, created_by, status)
values
  ('00000000-0000-4000-8000-000000319001', 'Đề thử nghiệm T031.1', 'Mô tả', 'full_mock', '00000000-0000-4000-8000-000000000003', 'draft'),
  ('00000000-0000-4000-8000-000000319002', 'Luyện chuyên đề không giới hạn', null, 'topic_practice', '00000000-0000-4000-8000-000000000003', 'draft');

insert into core.exam_versions (id, exam_id, version_no, version_status, duration_minutes, scoring_method, published_at)
values
  ('00000000-0000-4000-8000-000000319101', '00000000-0000-4000-8000-000000319001', 1, 'draft', 150, 'vact_standard', null),
  ('00000000-0000-4000-8000-000000319102', '00000000-0000-4000-8000-000000319002', 1, 'draft', null, 'topic_unit', null),
  ('00000000-0000-4000-8000-000000319103', '00000000-0000-4000-8000-000000319002', 2, 'archived', 30, 'vact_standard', null),
  ('00000000-0000-4000-8000-000000319104', '00000000-0000-4000-8000-000000319002', 3, 'archived', 30, 'vact_standard', now());

insert into core.exam_sections (id, exam_version_id, subject_id, title, sort_order)
values
  ('00000000-0000-4000-8000-000000319201', '00000000-0000-4000-8000-000000319101', current_setting('test.math_subject_id')::uuid, 'Toán học', 1);

insert into core.exam_questions (id, exam_section_id, question_version_id, points, sort_order)
values
  ('00000000-0000-4000-8000-000000319301', '00000000-0000-4000-8000-000000319201', '00000000-0000-4000-8000-000000319901', 10.00, 1);

select is(
  (select count(*)::integer from core.exam_questions where id = '00000000-0000-4000-8000-000000319301'),
  1,
  'Valid exam, timed/untimed/archived versions, section, and pinned question insert cleanly'
);

-- 3-5. CHECK constraints on core.exams.
select throws_ok(
  $$insert into core.exams (title, created_by) values ('   ', '00000000-0000-4000-8000-000000000003')$$,
  '23514', null, 'Blank exam title is rejected'
);

select throws_ok(
  $$insert into core.exams (title, exam_type, created_by) values ('Bad type', 'invalid_type', '00000000-0000-4000-8000-000000000003')$$,
  '23514', null, 'Invalid exam_type is rejected'
);

select throws_ok(
  $$insert into core.exams (title, status, created_by) values ('Bad status', 'pending', '00000000-0000-4000-8000-000000000003')$$,
  '23514', null, 'Invalid exam status is rejected'
);

-- 6-14. CHECK & UNIQUE constraints on core.exam_versions.
select throws_ok(
  $$insert into core.exam_versions (exam_id, version_no, duration_minutes)
    values ('00000000-0000-4000-8000-000000319001', 2, 0)$$,
  '23514', null, 'duration_minutes = 0 is rejected'
);

select throws_ok(
  $$insert into core.exam_versions (exam_id, version_no, duration_minutes)
    values ('00000000-0000-4000-8000-000000319001', 2, -15)$$,
  '23514', null, 'Negative duration_minutes is rejected'
);

select throws_ok(
  $$insert into core.exam_versions (exam_id, version_no, scoring_method)
    values ('00000000-0000-4000-8000-000000319001', 0, 'vact_standard')$$,
  '23514', null, 'version_no <= 0 is rejected'
);

select throws_ok(
  $$insert into core.exam_versions (exam_id, version_no, version_status)
    values ('00000000-0000-4000-8000-000000319001', 2, 'invalid_status')$$,
  '23514', null, 'Invalid version_status is rejected'
);

select throws_ok(
  $$insert into core.exam_versions (exam_id, version_no, scoring_method)
    values ('00000000-0000-4000-8000-000000319001', 2, 'invalid_method')$$,
  '23514', null, 'Invalid scoring_method is rejected'
);

select throws_ok(
  $$insert into core.exam_versions (exam_id, version_no, version_status, published_at)
    values ('00000000-0000-4000-8000-000000319001', 2, 'published', null)$$,
  '23514', null, 'Published exam version without published_at is rejected'
);

select throws_ok(
  $$insert into core.exam_versions (exam_id, version_no, version_status, published_at)
    values ('00000000-0000-4000-8000-000000319001', 2, 'draft', now())$$,
  '23514', null, 'Draft exam version with published_at is rejected'
);

select throws_ok(
  $$insert into core.exam_versions (exam_id, version_no, version_status)
    values ('00000000-0000-4000-8000-000000319001', 1, 'archived')$$,
  '23505', null, 'Duplicate (exam_id, version_no) is rejected'
);

select throws_ok(
  $$insert into core.exam_versions (exam_id, version_no, version_status)
    values ('00000000-0000-4000-8000-000000319001', 2, 'draft')$$,
  '23505', null, 'Second concurrent draft exam version is rejected'
);

-- 15-17. CHECK & UNIQUE constraints on core.exam_sections.
select throws_ok(
  $$insert into core.exam_sections (exam_version_id, subject_id, title, sort_order)
    values ('00000000-0000-4000-8000-000000319101', current_setting('test.vi_subject_id')::uuid, '   ', 2)$$,
  '23514', null, 'Blank section title is rejected'
);

select throws_ok(
  $$insert into core.exam_sections (exam_version_id, subject_id, title, sort_order)
    values ('00000000-0000-4000-8000-000000319101', current_setting('test.vi_subject_id')::uuid, 'Tiếng Việt', 0)$$,
  '23514', null, 'section sort_order <= 0 is rejected'
);

select throws_ok(
  $$insert into core.exam_sections (exam_version_id, subject_id, title, sort_order)
    values ('00000000-0000-4000-8000-000000319101', current_setting('test.vi_subject_id')::uuid, 'Tiếng Việt', 1)$$,
  '23505', null, 'Duplicate (exam_version_id, sort_order) is rejected'
);

-- 18-22. CHECK & UNIQUE constraints on core.exam_questions.
select throws_ok(
  $$insert into core.exam_questions (exam_section_id, question_version_id, points, sort_order)
    values ('00000000-0000-4000-8000-000000319201', '00000000-0000-4000-8000-000000319902', 0, 2)$$,
  '23514', null, 'points = 0 is rejected'
);

select throws_ok(
  $$insert into core.exam_questions (exam_section_id, question_version_id, points, sort_order)
    values ('00000000-0000-4000-8000-000000319201', '00000000-0000-4000-8000-000000319902', -5, 2)$$,
  '23514', null, 'Negative points is rejected'
);

select throws_ok(
  $$insert into core.exam_questions (exam_section_id, question_version_id, points, sort_order)
    values ('00000000-0000-4000-8000-000000319201', '00000000-0000-4000-8000-000000319902', 10, 0)$$,
  '23514', null, 'question sort_order <= 0 is rejected'
);

select throws_ok(
  $$insert into core.exam_questions (exam_section_id, question_version_id, points, sort_order)
    values ('00000000-0000-4000-8000-000000319201', '00000000-0000-4000-8000-000000319902', 10, 1)$$,
  '23505', null, 'Duplicate (exam_section_id, sort_order) is rejected'
);

select throws_ok(
  $$insert into core.exam_questions (exam_section_id, question_version_id, points, sort_order)
    values ('00000000-0000-4000-8000-000000319201', '00000000-0000-4000-8000-000000319901', 10, 2)$$,
  '23505', null, 'Duplicate (exam_section_id, question_version_id) is rejected'
);

-- 23-26. private.touch_exam() authorship spoofing, defaults, and timestamp pinning.
select throws_ok(
  $$insert into core.exams (title) values ('No author and no JWT')$$,
  '23502', null, 'Insert without created_by or JWT is rejected'
);

set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000003"}';

insert into core.exams (id, title, created_by, created_at, updated_at)
values (
  '00000000-0000-4000-8000-000000319003',
  'Spoofed author insert',
  '00000000-0000-4000-8000-000000000001',
  '2000-01-01 00:00:00+00',
  '2000-01-01 00:00:00+00'
);

select ok(
  (select created_by = '00000000-0000-4000-8000-000000000003'::uuid
      and created_at = now()
      and updated_at = now()
   from core.exams
   where id = '00000000-0000-4000-8000-000000319003'),
  'touch_exam overrides spoofed created_by and pins timestamps on INSERT'
);

update core.exams
set title = 'Updated title', created_at = '2000-01-01 00:00:00+00'
where id = '00000000-0000-4000-8000-000000319003';

select ok(
  (select created_at = now() and updated_at = now() and title = 'Updated title'
   from core.exams
   where id = '00000000-0000-4000-8000-000000319003'),
  'touch_exam preserves created_at and stamps updated_at on UPDATE'
);

select throws_ok(
  $$update core.exams set created_by = '00000000-0000-4000-8000-000000000001'
    where id = '00000000-0000-4000-8000-000000319003'$$,
  '42501', 'exam author cannot change', 'Exam author cannot be reassigned'
);

reset request.jwt.claims;

-- 27-29. No-cascade FK protection across exam -> version -> section -> question.
select throws_ok(
  $$delete from core.exams where id = '00000000-0000-4000-8000-000000319001'$$,
  '23503', null, 'Deleting an exam with existing versions is blocked'
);

select throws_ok(
  $$delete from core.exam_versions where id = '00000000-0000-4000-8000-000000319101'$$,
  '23503', null, 'Deleting an exam version with sections is blocked'
);

select throws_ok(
  $$delete from core.exam_sections where id = '00000000-0000-4000-8000-000000319201'$$,
  '23503', null, 'Deleting an exam section with questions is blocked'
);

select * from finish();
rollback;
