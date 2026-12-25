-- T025.1: Verify core.question_groups, core.question_group_versions, FK from
-- core.question_versions.group_version_id, constraints, triggers, RLS, and grants.
begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(22);

-- 1-2. Both tables exist in core with RLS enabled.
select ok(
  (select c.relrowsecurity
   from pg_catalog.pg_class as c
   join pg_catalog.pg_namespace as n on n.oid = c.relnamespace
   where n.nspname = 'core' and c.relname = 'question_groups'),
  'core.question_groups has RLS enabled'
);

select ok(
  (select c.relrowsecurity
   from pg_catalog.pg_class as c
   join pg_catalog.pg_namespace as n on n.oid = c.relnamespace
   where n.nspname = 'core' and c.relname = 'question_group_versions'),
  'core.question_group_versions has RLS enabled'
);

-- 3. Direct privileges revoked from anon, authenticated, and service_role.
select ok(
  not has_table_privilege('anon', 'core.question_groups', 'SELECT')
    and not has_table_privilege('authenticated', 'core.question_groups', 'SELECT')
    and not has_table_privilege('service_role', 'core.question_groups', 'SELECT')
    and not has_table_privilege('anon', 'core.question_group_versions', 'SELECT')
    and not has_table_privilege('authenticated', 'core.question_group_versions', 'SELECT')
    and not has_table_privilege('service_role', 'core.question_group_versions', 'SELECT'),
  'Direct table access on question_groups and question_group_versions is revoked'
);

-- 4. Seed stimulus group + V1 (title + passage/table content) and attach two questions.
do $$
begin
  perform set_config(
    'test.math_subject_id',
    (select id::text from core.subjects where code = 'math'),
    true
  );
end;
$$;

insert into core.question_groups (id, created_by, status)
values ('00000000-0000-4000-8000-000000002501', '00000000-0000-4000-8000-000000000003', 'draft');

insert into core.question_group_versions (id, group_id, version_no, version_status, title, content)
values (
  '00000000-0000-4000-8000-000000002511',
  '00000000-0000-4000-8000-000000002501',
  1,
  'draft',
  'Dữ kiện bảng số liệu quý I',
  '| Tháng | Sản lượng |\n| --- | --- |\n| 1 | 120 |\n| 2 | 150 |'
);

insert into core.questions (id, created_by, status)
values
  ('00000000-0000-4000-8000-000000002521', '00000000-0000-4000-8000-000000000003', 'draft'),
  ('00000000-0000-4000-8000-000000002522', '00000000-0000-4000-8000-000000000003', 'draft'),
  ('00000000-0000-4000-8000-000000002523', '00000000-0000-4000-8000-000000000003', 'draft');

select lives_ok(
  $$insert into core.question_versions (id, question_id, version_no, version_status, subject_id, group_version_id, content)
    values
      ('00000000-0000-4000-8000-000000002531', '00000000-0000-4000-8000-000000002521', 1, 'draft', current_setting('test.math_subject_id')::uuid, '00000000-0000-4000-8000-000000002511', 'Câu 1 theo bảng số liệu.'),
      ('00000000-0000-4000-8000-000000002532', '00000000-0000-4000-8000-000000002522', 1, 'draft', current_setting('test.math_subject_id')::uuid, '00000000-0000-4000-8000-000000002511', 'Câu 2 theo bảng số liệu.')$$,
  'Multiple question versions can attach to the same question_group_version'
);

-- 5-6. Verify attached count and nullable group_version_id for standalone questions.
select is(
  (select count(*)::integer
   from core.question_versions
   where group_version_id = '00000000-0000-4000-8000-000000002511'),
  2,
  'Querying by group_version_id returns both attached questions'
);

select lives_ok(
  $$insert into core.question_versions (id, question_id, version_no, version_status, subject_id, group_version_id, content)
    values ('00000000-0000-4000-8000-000000002533', '00000000-0000-4000-8000-000000002523', 1, 'draft', current_setting('test.math_subject_id')::uuid, null, 'Câu hỏi độc lập.')$$,
  'Standalone question version with null group_version_id remains valid'
);

-- 7-8. Group status check and immutable created_by trigger.
select throws_ok(
  $$insert into core.question_groups (created_by, status)
    values ('00000000-0000-4000-8000-000000000003', 'deleted')$$,
  '23514',
  null,
  'question_groups rejects invalid status values'
);

select throws_ok(
  $$update core.question_groups
    set created_by = '00000000-0000-4000-8000-000000000001'
    where id = '00000000-0000-4000-8000-000000002501'$$,
  '42501',
  'question group author cannot change',
  'question_groups blocks reassigning created_by'
);

-- 9. Trigger stamps created_by from JWT claims and ignores spoofed created_by.
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000003"}';
insert into core.question_groups (id, created_by, status, created_at, updated_at)
values (
  '00000000-0000-4000-8000-000000002502',
  '00000000-0000-4000-8000-000000000001',
  'draft',
  '2000-01-01T00:00:00Z',
  '2000-01-01T00:00:00Z'
);
reset request.jwt.claims;

select ok(
  (select created_by = '00000000-0000-4000-8000-000000000003'
          and created_at > '2020-01-01T00:00:00Z'::timestamptz
          and updated_at = created_at
   from core.question_groups
   where id = '00000000-0000-4000-8000-000000002502'),
  'touch_question_group records JWT author and database timestamps on insert'
);

-- 10-16. question_group_versions CHECK, UNIQUE, partial draft UNIQUE, and FK constraints.
select lives_ok(
  $$insert into core.question_group_versions (id, group_id, version_no, version_status, title, content)
    values ('00000000-0000-4000-8000-000000002512', '00000000-0000-4000-8000-000000002502', 1, 'published', null, 'Đoạn văn không tiêu đề.')$$,
  'question_group_versions permits null title with non-blank content'
);

select throws_ok(
  $$insert into core.question_group_versions (group_id, version_no, version_status, content)
    values ('00000000-0000-4000-8000-000000002502', 0, 'archived', 'Bad version_no')$$,
  '23514',
  null,
  'question_group_versions rejects version_no <= 0'
);

select throws_ok(
  $$insert into core.question_group_versions (group_id, version_no, version_status, content)
    values ('00000000-0000-4000-8000-000000002502', 2, 'pending', 'Bad status')$$,
  '23514',
  null,
  'question_group_versions rejects invalid version_status'
);

select throws_ok(
  $$insert into core.question_group_versions (group_id, version_no, version_status, title, content)
    values ('00000000-0000-4000-8000-000000002502', 2, 'archived', '   ', 'Blank title')$$,
  '23514',
  null,
  'question_group_versions rejects blank title'
);

select throws_ok(
  $$insert into core.question_group_versions (group_id, version_no, version_status, content)
    values ('00000000-0000-4000-8000-000000002502', 2, 'archived', '   ')$$,
  '23514',
  null,
  'question_group_versions rejects blank content'
);

select throws_ok(
  $$insert into core.question_group_versions (group_id, version_no, version_status, content)
    values ('00000000-0000-4000-8000-000000002501', 1, 'archived', 'Duplicate version_no')$$,
  '23505',
  null,
  'UNIQUE(group_id, version_no) rejects duplicate group version numbers'
);

select throws_ok(
  $$insert into core.question_group_versions (group_id, version_no, version_status, content)
    values ('00000000-0000-4000-8000-000000002501', 2, 'draft', 'Second draft')$$,
  '23505',
  null,
  'Partial unique index blocks creating a second draft version for the same group'
);

-- 17-20. Foreign keys and no-cascade delete protection.
select throws_ok(
  $$insert into core.question_group_versions (group_id, version_no, version_status, content)
    values ('00000000-0000-4000-8000-000000009999', 1, 'draft', 'Orphan group')$$,
  '23503',
  null,
  'question_group_versions requires an existing group_id'
);

select throws_ok(
  $$insert into core.question_versions (question_id, version_no, version_status, subject_id, group_version_id, content)
    values ('00000000-0000-4000-8000-000000002523', 2, 'archived', current_setting('test.math_subject_id')::uuid, '00000000-0000-4000-8000-000000009999', 'Bad group_version_id')$$,
  '23503',
  null,
  'question_versions.group_version_id FK rejects nonexistent group version'
);

select throws_ok(
  $$delete from core.question_group_versions
    where id = '00000000-0000-4000-8000-000000002511'$$,
  '23503',
  null,
  'Deleting a referenced question_group_version is blocked (no cascade)'
);

select throws_ok(
  $$delete from core.question_groups
    where id = '00000000-0000-4000-8000-000000002501'$$,
  '23503',
  null,
  'Deleting a question_group with versions is blocked (no cascade)'
);

-- 21-22. Updating status preserves created_at and advances updated_at cleanly.
select lives_ok(
  $$update core.question_groups
    set status = 'published', created_at = '2000-01-01T00:00:00Z'
    where id = '00000000-0000-4000-8000-000000002501'$$,
  'Updating question_groups status succeeds via trigger'
);

select ok(
  (select status = 'published'
          and created_at > '2020-01-01T00:00:00Z'::timestamptz
          and updated_at >= created_at
   from core.question_groups
   where id = '00000000-0000-4000-8000-000000002501'),
  'touch_question_group preserves original created_at and refreshes updated_at on update'
);

select * from finish();
rollback;
