-- T026.4: Verify core.tags, core.question_tags, case-insensitive tag uniqueness,
-- difficulty + tag filtering, no-cascade FKs, immutability, RLS, and least privilege.
begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(14);

-- 1-2. RLS enabled and direct table privileges revoked from anon, authenticated, service_role.
select ok(
  (select c.relrowsecurity
   from pg_catalog.pg_class as c
   join pg_catalog.pg_namespace as n on n.oid = c.relnamespace
   where n.nspname = 'core' and c.relname = 'tags')
    and (select c.relrowsecurity
         from pg_catalog.pg_class as c
         join pg_catalog.pg_namespace as n on n.oid = c.relnamespace
         where n.nspname = 'core' and c.relname = 'question_tags'),
  'core.tags and core.question_tags have RLS enabled'
);

select ok(
  not has_table_privilege('anon', 'core.tags', 'SELECT')
    and not has_table_privilege('authenticated', 'core.tags', 'SELECT')
    and not has_table_privilege('authenticated', 'core.tags', 'INSERT')
    and not has_table_privilege('service_role', 'core.tags', 'SELECT')
    and not has_table_privilege('anon', 'core.question_tags', 'SELECT')
    and not has_table_privilege('authenticated', 'core.question_tags', 'SELECT')
    and not has_table_privilege('authenticated', 'core.question_tags', 'INSERT')
    and not has_table_privilege('authenticated', 'core.question_tags', 'UPDATE')
    and not has_table_privilege('authenticated', 'core.question_tags', 'DELETE')
    and not has_table_privilege('service_role', 'core.question_tags', 'SELECT'),
  'Direct table access on core.tags and core.question_tags is revoked'
);

-- Seed subject, questions across difficulties, and tags.
do $$
begin
  perform set_config(
    'test.math_subject_id',
    (select id::text from core.subjects where code = 'math'),
    true
  );
end;
$$;

insert into core.tags (id, name)
values
  ('00000000-0000-4000-8000-000000002641', 'Mẹo giải nhanh'),
  ('00000000-0000-4000-8000-000000002642', 'Bẫy đề');

-- 3-5. Reject blank tag names (23514), overlong (> 64 chars) names (23514), and case-insensitive duplicates (23505).
select throws_ok(
  $$insert into core.tags (name) values ('   ')$$,
  '23514',
  null,
  'core.tags rejects blank tag names'
);

select throws_ok(
  $$insert into core.tags (name) values (repeat('x', 65))$$,
  '23514',
  null,
  'core.tags rejects tag names longer than 64 characters'
);

select throws_ok(
  $$insert into core.tags (name) values ('  mẹo giải nhanh  ')$$,
  '23505',
  null,
  'core.tags rejects case-insensitive duplicate tag names'
);

insert into core.questions (id, created_by, status)
values
  ('00000000-0000-4000-8000-000000002651', '00000000-0000-4000-8000-000000000003', 'draft'),
  ('00000000-0000-4000-8000-000000002652', '00000000-0000-4000-8000-000000000003', 'draft');

insert into core.question_versions (id, question_id, version_no, version_status, subject_id, difficulty, content)
values
  ('00000000-0000-4000-8000-000000002661', '00000000-0000-4000-8000-000000002651', 1, 'draft', current_setting('test.math_subject_id')::uuid, 'easy', 'Câu dễ có mẹo giải nhanh'),
  ('00000000-0000-4000-8000-000000002662', '00000000-0000-4000-8000-000000002652', 1, 'draft', current_setting('test.math_subject_id')::uuid, 'hard', 'Câu khó có bẫy đề');

-- 5-6. Attach tags to draft versions and filter by difficulty + tag.
select lives_ok(
  $$insert into core.question_tags (question_version_id, tag_id)
    values
      ('00000000-0000-4000-8000-000000002661', '00000000-0000-4000-8000-000000002641'),
      ('00000000-0000-4000-8000-000000002662', '00000000-0000-4000-8000-000000002641'),
      ('00000000-0000-4000-8000-000000002662', '00000000-0000-4000-8000-000000002642')$$,
  'Valid tags attach cleanly to draft question versions'
);

select is(
  (select string_agg(qv.id::text, ',' order by qv.id)
   from core.question_versions as qv
   join core.question_tags as qt on qt.question_version_id = qv.id
   join core.tags as t on t.id = qt.tag_id
   where qv.difficulty = 'hard'
     and lower(t.name) = lower('Mẹo giải nhanh')),
  '00000000-0000-4000-8000-000000002662',
  'Filtering questions by difficulty and tag returns the exact matching version'
);

-- 7-9. Duplicate mapping, nonexistent tag FK, and no-cascade delete protection.
select throws_ok(
  $$insert into core.question_tags (question_version_id, tag_id)
    values ('00000000-0000-4000-8000-000000002661', '00000000-0000-4000-8000-000000002641')$$,
  '23505',
  null,
  'Duplicate (question_version_id, tag_id) is rejected'
);

select throws_ok(
  $$insert into core.question_tags (question_version_id, tag_id)
    values ('00000000-0000-4000-8000-000000002661', '00000000-0000-4000-8000-000000009999')$$,
  '23503',
  null,
  'Nonexistent tag_id is rejected by FK'
);

select throws_ok(
  $$delete from core.tags where id = '00000000-0000-4000-8000-000000002641'$$,
  '23503',
  null,
  'Deleting a tag referenced by question_tags is blocked (no cascade)'
);

-- 11-13. Immutability guard blocks INSERT/DELETE on published version tag mappings.
update core.question_versions
set version_status = 'published'
where id = '00000000-0000-4000-8000-000000002661';

select throws_ok(
  $$insert into core.question_tags (question_version_id, tag_id)
    values ('00000000-0000-4000-8000-000000002661', '00000000-0000-4000-8000-000000002642')$$,
  '55000',
  'published question version is immutable',
  'INSERT into question_tags for a published version is blocked'
);

select throws_ok(
  $$update core.question_tags
    set tag_id = '00000000-0000-4000-8000-000000002642'
    where question_version_id = '00000000-0000-4000-8000-000000002661'
      and tag_id = '00000000-0000-4000-8000-000000002641'$$,
  '55000',
  'published question version is immutable',
  'UPDATE on question_tags for a published version is blocked'
);

select throws_ok(
  $$delete from core.question_tags
    where question_version_id = '00000000-0000-4000-8000-000000002661'
      and tag_id = '00000000-0000-4000-8000-000000002641'$$,
  '55000',
  'published question version is immutable',
  'DELETE on question_tags for a published version is blocked'
);

-- 14. Reverse lookup index idx_question_tags_tag exists.
select ok(
  exists (
    select 1
    from pg_catalog.pg_indexes
    where schemaname = 'core'
      and tablename = 'question_tags'
      and indexname = 'idx_question_tags_tag'
  ),
  'Reverse lookup index idx_question_tags_tag exists'
);

select * from finish();
rollback;
