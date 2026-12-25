begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(31);

-- 1. RLS enabled on all three Question Bank core tables.
select ok(
  (select relrowsecurity from pg_catalog.pg_class where oid = 'core.questions'::regclass)
    and (select relrowsecurity from pg_catalog.pg_class where oid = 'core.question_versions'::regclass)
    and (select relrowsecurity from pg_catalog.pg_class where oid = 'core.question_options'::regclass),
  'Question Bank tables enable RLS'
);

-- 2-4. Deny-by-default privileges on all three tables.
select ok(
  not has_table_privilege('anon', 'core.questions', 'SELECT')
    and not has_table_privilege('anon', 'core.questions', 'INSERT')
    and not has_table_privilege('anon', 'core.questions', 'UPDATE')
    and not has_table_privilege('anon', 'core.questions', 'DELETE')
    and not has_table_privilege('authenticated', 'core.questions', 'SELECT')
    and not has_table_privilege('authenticated', 'core.questions', 'INSERT')
    and not has_table_privilege('authenticated', 'core.questions', 'UPDATE')
    and not has_table_privilege('authenticated', 'core.questions', 'DELETE')
    and not has_table_privilege('service_role', 'core.questions', 'SELECT')
    and not has_table_privilege('service_role', 'core.questions', 'INSERT'),
  'core.questions denies direct privileges to anon, authenticated, and service_role'
);

select ok(
  not has_table_privilege('anon', 'core.question_versions', 'SELECT')
    and not has_table_privilege('anon', 'core.question_versions', 'INSERT')
    and not has_table_privilege('authenticated', 'core.question_versions', 'SELECT')
    and not has_table_privilege('authenticated', 'core.question_versions', 'INSERT')
    and not has_table_privilege('authenticated', 'core.question_versions', 'UPDATE')
    and not has_table_privilege('authenticated', 'core.question_versions', 'DELETE')
    and not has_table_privilege('service_role', 'core.question_versions', 'SELECT')
    and not has_table_privilege('service_role', 'core.question_versions', 'INSERT'),
  'core.question_versions denies direct privileges to anon, authenticated, and service_role'
);

select ok(
  not has_table_privilege('anon', 'core.question_options', 'SELECT')
    and not has_table_privilege('anon', 'core.question_options', 'INSERT')
    and not has_table_privilege('authenticated', 'core.question_options', 'SELECT')
    and not has_table_privilege('authenticated', 'core.question_options', 'INSERT')
    and not has_table_privilege('authenticated', 'core.question_options', 'UPDATE')
    and not has_table_privilege('authenticated', 'core.question_options', 'DELETE')
    and not has_table_privilege('service_role', 'core.question_options', 'SELECT')
    and not has_table_privilege('service_role', 'core.question_options', 'INSERT'),
  'core.question_options denies direct privileges to anon, authenticated, and service_role'
);

-- 5. No policy exposes any of the three tables to anon.
select ok(
  not exists (
    select 1 from pg_catalog.pg_policies
    where schemaname = 'core'
      and tablename in ('questions', 'question_versions', 'question_options')
      and 'anon' = any(roles)
  ),
  'No Question Bank policy applies to anon'
);

-- 6-12. Authoring defaults, spoofing prevention, and timestamp pinning on core.questions.
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000003"}';

insert into core.questions (id)
values ('00000000-0000-4000-8000-000000002301');

select is(
  (select created_by from core.questions where id = '00000000-0000-4000-8000-000000002301'),
  '00000000-0000-4000-8000-000000000003'::uuid,
  'A new question records the signed-in caller as created_by'
);

select ok(
  (select status = 'draft' and created_at = now() and updated_at = now()
   from core.questions
   where id = '00000000-0000-4000-8000-000000002301'),
  'A new question defaults to draft with database timestamps'
);

insert into core.questions (id, created_by, created_at)
values (
  '00000000-0000-4000-8000-000000002302',
  '00000000-0000-4000-8000-000000000001',
  now() - interval '1 year'
);

select is(
  (select created_by from core.questions where id = '00000000-0000-4000-8000-000000002302'),
  '00000000-0000-4000-8000-000000000003'::uuid,
  'A signed-in caller cannot spoof created_by on insert'
);

select is_empty(
  $$select 1 from core.questions
    where id = '00000000-0000-4000-8000-000000002302' and created_at <> now()$$,
  'A caller cannot backdate created_at on insert'
);

alter table core.questions disable trigger questions_touch;
update core.questions
set created_at = now() - interval '1 day', updated_at = now() - interval '1 day'
where id = '00000000-0000-4000-8000-000000002301';
alter table core.questions enable trigger questions_touch;

select lives_ok(
  $$update core.questions set status = 'published', created_at = now()
    where id = '00000000-0000-4000-8000-000000002301'$$,
  'A question status can be updated to published'
);

select ok(
  (select updated_at = now() and created_at = now() - interval '1 day'
   from core.questions
   where id = '00000000-0000-4000-8000-000000002301'),
  'An update refreshes updated_at and preserves created_at'
);

select throws_ok(
  $$update core.questions set created_by = '00000000-0000-4000-8000-000000000001'
    where id = '00000000-0000-4000-8000-000000002301'$$,
  '42501',
  'question author cannot change',
  'The question author cannot be reassigned'
);

-- 13-15. Author required, valid author FK, and status check.
reset request.jwt.claims;

select throws_ok(
  $$insert into core.questions (id) values ('00000000-0000-4000-8000-000000002303')$$,
  '23502',
  null,
  'A question requires created_by when no JWT is present'
);

select throws_ok(
  $$insert into core.questions (created_by) values ('00000000-0000-4000-8000-000000009999')$$,
  '23503',
  null,
  'A question requires an existing profile as created_by'
);

select throws_ok(
  $$insert into core.questions (created_by, status)
    values ('00000000-0000-4000-8000-000000000003', 'invalid')$$,
  '23514',
  null,
  'A question rejects invalid status values'
);

-- 16. Happy path: create one question version with 4 options via SQL.
insert into core.question_versions (
  id, question_id, version_no, version_status, subject_id, content, difficulty, explanation, hint, estimated_seconds
)
select
  '00000000-0000-4000-8000-000000002311'::uuid,
  '00000000-0000-4000-8000-000000002301'::uuid,
  1,
  'draft',
  s.id,
  'Tính giá trị của $2 + 2$.',
  'easy',
  'Ta có $2 + 2 = 4$.',
  'Cộng hai số nguyên dương.',
  60
from core.subjects as s
where s.code = 'math';

insert into core.question_options (id, question_version_id, content, sort_order)
values
  ('00000000-0000-4000-8000-000000002321', '00000000-0000-4000-8000-000000002311', '$2$', 1),
  ('00000000-0000-4000-8000-000000002322', '00000000-0000-4000-8000-000000002311', '$3$', 2),
  ('00000000-0000-4000-8000-000000002323', '00000000-0000-4000-8000-000000002311', '$4$', 3),
  ('00000000-0000-4000-8000-000000002324', '00000000-0000-4000-8000-000000002311', '$5$', 4);

select is(
  (select count(*)::integer from core.question_options
   where question_version_id = '00000000-0000-4000-8000-000000002311'),
  4,
  'A question version stores 4 options via SQL'
);

-- 17-23. FK, CHECK, and UNIQUE constraints on core.question_versions.
select throws_ok(
  $$insert into core.question_versions (question_id, version_no, subject_id, content)
    select '00000000-0000-4000-8000-000000009999', 1, s.id, 'Orphan'
    from core.subjects as s where s.code = 'math'$$,
  '23503',
  null,
  'question_versions requires an existing question_id'
);

select throws_ok(
  $$insert into core.question_versions (question_id, version_no, version_status, subject_id, content)
    values ('00000000-0000-4000-8000-000000002301', 2, 'archived', '00000000-0000-4000-8000-000000009999', 'Bad subject')$$,
  '23503',
  null,
  'question_versions requires an existing subject_id'
);

select throws_ok(
  $$insert into core.question_versions (question_id, version_no, version_status, subject_id, content)
    select '00000000-0000-4000-8000-000000002301', 2, 'archived', s.id, '   '
    from core.subjects as s where s.code = 'math'$$,
  '23514',
  null,
  'question_versions rejects blank content'
);

select throws_ok(
  $$insert into core.question_versions (question_id, version_no, version_status, subject_id, content, difficulty)
    select '00000000-0000-4000-8000-000000002301', 2, 'archived', s.id, 'Q', 'extreme'
    from core.subjects as s where s.code = 'math'$$,
  '23514',
  null,
  'question_versions rejects invalid difficulty'
);

select throws_ok(
  $$insert into core.question_versions (question_id, version_no, version_status, subject_id, content)
    select '00000000-0000-4000-8000-000000002301', 0, 'archived', s.id, 'Q'
    from core.subjects as s where s.code = 'math'$$,
  '23514',
  null,
  'question_versions requires positive version_no'
);

select throws_ok(
  $$insert into core.question_versions (question_id, version_no, version_status, subject_id, content)
    select '00000000-0000-4000-8000-000000002301', 1, 'archived', s.id, 'Duplicate version'
    from core.subjects as s where s.code = 'math'$$,
  '23505',
  null,
  'question_versions enforces unique (question_id, version_no)'
);

select throws_ok(
  $$insert into core.question_versions (question_id, version_no, version_status, subject_id, content, estimated_seconds)
    select '00000000-0000-4000-8000-000000002301', 2, 'archived', s.id, 'Q', 0
    from core.subjects as s where s.code = 'math'$$,
  '23514',
  null,
  'question_versions requires positive estimated_seconds when set'
);

-- 24-27. FK, CHECK, and UNIQUE constraints on core.question_options.
select throws_ok(
  $$insert into core.question_options (question_version_id, content, sort_order)
    values ('00000000-0000-4000-8000-000000009999', 'Orphan option', 1)$$,
  '23503',
  null,
  'question_options requires an existing question_version_id'
);

select throws_ok(
  $$insert into core.question_options (question_version_id, content, sort_order)
    values ('00000000-0000-4000-8000-000000002311', '   ', 5)$$,
  '23514',
  null,
  'question_options rejects blank content'
);

select throws_ok(
  $$insert into core.question_options (question_version_id, content, sort_order)
    values ('00000000-0000-4000-8000-000000002311', 'Bad order', 0)$$,
  '23514',
  null,
  'question_options requires positive sort_order'
);

select throws_ok(
  $$insert into core.question_options (question_version_id, content, sort_order)
    values ('00000000-0000-4000-8000-000000002311', 'Duplicate order', 1)$$,
  '23505',
  null,
  'question_options enforces unique (question_version_id, sort_order)'
);

-- 28-29. Required composite unique constraint (for T023.2 FK) and §39 index exist.
select ok(
  exists (
    select 1
    from pg_catalog.pg_constraint
    where conrelid = 'core.question_options'::regclass
      and conname = 'uq_question_options_version_option'
      and contype = 'u'
  ),
  'Composite unique constraint uq_question_options_version_option exists for T023.2'
);

select ok(
  exists (
    select 1
    from pg_catalog.pg_indexes
    where schemaname = 'core'
      and tablename = 'question_versions'
      and indexname = 'idx_question_versions_subject_difficulty'
  ),
  'Index idx_question_versions_subject_difficulty exists per §39'
);

-- 30-31. Deleting referenced parents is blocked (no cascade).
select throws_ok(
  $$delete from core.questions where id = '00000000-0000-4000-8000-000000002301'$$,
  '23503',
  null,
  'Deleting a question with versions is blocked'
);

select throws_ok(
  $$delete from core.question_versions where id = '00000000-0000-4000-8000-000000002311'$$,
  '23503',
  null,
  'Deleting a question version with options is blocked'
);

select * from finish();
rollback;
