-- T026.3 (🔒): Verify core.question_topics numeric weight checks (0 < weight <= 1),
-- UNIQUE(question_version_id, topic_id), single primary topic index, no-cascade FKs,
-- immutability after publish, RLS, and least-privilege grants.
begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(18);

-- 1-2. RLS enabled and direct table privileges revoked from anon, authenticated, service_role.
select ok(
  (select c.relrowsecurity
   from pg_catalog.pg_class as c
   join pg_catalog.pg_namespace as n on n.oid = c.relnamespace
   where n.nspname = 'core' and c.relname = 'question_topics'),
  'core.question_topics has RLS enabled'
);

select ok(
  not has_table_privilege('anon', 'core.question_topics', 'SELECT')
    and not has_table_privilege('authenticated', 'core.question_topics', 'SELECT')
    and not has_table_privilege('service_role', 'core.question_topics', 'SELECT')
    and not has_table_privilege('authenticated', 'core.question_topics', 'INSERT')
    and not has_table_privilege('authenticated', 'core.question_topics', 'UPDATE')
    and not has_table_privilege('authenticated', 'core.question_topics', 'DELETE'),
  'Direct table access on core.question_topics is revoked'
);

-- 3. Weight column uses exact numeric type (never float).
select is(
  (select pg_catalog.format_type(a.atttypid, a.atttypmod)
   from pg_catalog.pg_attribute as a
   join pg_catalog.pg_class as c on c.oid = a.attrelid
   join pg_catalog.pg_namespace as n on n.oid = c.relnamespace
   where n.nspname = 'core'
     and c.relname = 'question_topics'
     and a.attname = 'weight'),
  'numeric(5,4)',
  'question_topics.weight uses exact numeric(5,4) type'
);

-- Seed two topics and one draft question version (Q001-V1).
do $$
begin
  perform set_config(
    'test.math_subject_id',
    (select id::text from core.subjects where code = 'math'),
    true
  );
end;
$$;

insert into core.topics (id, subject_id, name, sort_order)
values
  ('00000000-0000-4000-8000-000000002601', current_setting('test.math_subject_id')::uuid, 'Logarit', 1),
  ('00000000-0000-4000-8000-000000002602', current_setting('test.math_subject_id')::uuid, 'Hàm số', 2),
  ('00000000-0000-4000-8000-000000002603', current_setting('test.math_subject_id')::uuid, 'Tổ hợp', 3);

insert into core.questions (id, created_by, status)
values ('00000000-0000-4000-8000-000000002611', '00000000-0000-4000-8000-000000000003', 'draft');

insert into core.question_versions (id, question_id, version_no, version_status, subject_id, content)
values (
  '00000000-0000-4000-8000-000000002621',
  '00000000-0000-4000-8000-000000002611',
  1,
  'draft',
  current_setting('test.math_subject_id')::uuid,
  'Q001-V1: Logarit 0.7 chính, Hàm số 0.3 phụ'
);

-- 4-5. Happy path: 0.7 (primary) + 0.3 (secondary) sums exactly to 1.0000.
select lives_ok(
  $$insert into core.question_topics (question_version_id, topic_id, weight, is_primary)
    values
      ('00000000-0000-4000-8000-000000002621', '00000000-0000-4000-8000-000000002601', 0.7, true),
      ('00000000-0000-4000-8000-000000002621', '00000000-0000-4000-8000-000000002602', 0.3, false)$$,
  'Valid Q001-V1 topic weights (0.7 primary + 0.3 secondary) insert cleanly'
);

select is(
  (select sum(weight)
   from core.question_topics
   where question_version_id = '00000000-0000-4000-8000-000000002621'),
  1.0000::numeric,
  'Exact numeric sum of Q001-V1 weights equals 1.0000'
);

-- 6-8. CHECK constraints reject weight 1.2, 0, and negative values (23514).
select throws_ok(
  $$insert into core.question_topics (question_version_id, topic_id, weight, is_primary)
    values ('00000000-0000-4000-8000-000000002621', '00000000-0000-4000-8000-000000002603', 1.2, false)$$,
  '23514',
  null,
  'Weight 1.2 is rejected by CHECK (weight > 0 and weight <= 1)'
);

select throws_ok(
  $$insert into core.question_topics (question_version_id, topic_id, weight, is_primary)
    values ('00000000-0000-4000-8000-000000002621', '00000000-0000-4000-8000-000000002603', 0, false)$$,
  '23514',
  null,
  'Weight 0 is rejected by CHECK (weight > 0 and weight <= 1)'
);

select throws_ok(
  $$insert into core.question_topics (question_version_id, topic_id, weight, is_primary)
    values ('00000000-0000-4000-8000-000000002621', '00000000-0000-4000-8000-000000002603', -0.2, false)$$,
  '23514',
  null,
  'Negative weight -0.2 is rejected by CHECK (weight > 0 and weight <= 1)'
);

-- 9-10. UNIQUE(question_version_id, topic_id) and single primary topic unique index (23505).
select throws_ok(
  $$insert into core.question_topics (question_version_id, topic_id, weight, is_primary)
    values ('00000000-0000-4000-8000-000000002621', '00000000-0000-4000-8000-000000002601', 0.5, false)$$,
  '23505',
  null,
  'Duplicate (question_version_id, topic_id) is rejected by primary key'
);

select throws_ok(
  $$insert into core.question_topics (question_version_id, topic_id, weight, is_primary)
    values ('00000000-0000-4000-8000-000000002621', '00000000-0000-4000-8000-000000002603', 0.1, true)$$,
  '23505',
  null,
  'Second primary topic on the same question version is rejected'
);

-- 11-12. Foreign key checks and no-cascade delete protection (23503).
select throws_ok(
  $$insert into core.question_topics (question_version_id, topic_id, weight, is_primary)
    values ('00000000-0000-4000-8000-000000002621', '00000000-0000-4000-8000-000000009999', 0.1, false)$$,
  '23503',
  null,
  'Nonexistent topic_id is rejected by FK'
);

select throws_ok(
  $$delete from core.topics where id = '00000000-0000-4000-8000-000000002601'$$,
  '23503',
  null,
  'Deleting a topic referenced by question_topics is blocked (no cascade)'
);

-- 13. Boundary value weight = 1.0000 is allowed on a draft question version.
insert into core.question_versions (id, question_id, version_no, version_status, subject_id, content)
values (
  '00000000-0000-4000-8000-000000002622',
  '00000000-0000-4000-8000-000000002611',
  2,
  'published',
  current_setting('test.math_subject_id')::uuid,
  'Already published V2'
);

select lives_ok(
  $$update core.question_topics
    set weight = 1.0000
    where question_version_id = '00000000-0000-4000-8000-000000002621'
      and topic_id = '00000000-0000-4000-8000-000000002601'$$,
  'Boundary weight 1.0000 is allowed on a draft question version'
);

-- 14-17. Immutability guard blocks INSERT/UPDATE/DELETE on published and archived version topic mappings (55000).
select throws_ok(
  $$insert into core.question_topics (question_version_id, topic_id, weight, is_primary)
    values ('00000000-0000-4000-8000-000000002622', '00000000-0000-4000-8000-000000002601', 1.0, true)$$,
  '55000',
  'published question version is immutable',
  'INSERT into question_topics for a published version is blocked'
);

update core.question_versions
set version_status = 'archived'
where id = '00000000-0000-4000-8000-000000002622';

select throws_ok(
  $$insert into core.question_topics (question_version_id, topic_id, weight, is_primary)
    values ('00000000-0000-4000-8000-000000002622', '00000000-0000-4000-8000-000000002601', 1.0, true)$$,
  '55000',
  'published question version is immutable',
  'INSERT into question_topics for an archived version is blocked'
);

-- Promote draft V1 directly to published to verify UPDATE/DELETE guards.
update core.question_versions
set version_status = 'published'
where id = '00000000-0000-4000-8000-000000002621';

select throws_ok(
  $$update core.question_topics
    set weight = 0.5
    where question_version_id = '00000000-0000-4000-8000-000000002621'
      and topic_id = '00000000-0000-4000-8000-000000002601'$$,
  '55000',
  'published question version is immutable',
  'UPDATE on question_topics for a published version is blocked'
);

select throws_ok(
  $$delete from core.question_topics
    where question_version_id = '00000000-0000-4000-8000-000000002621'
      and topic_id = '00000000-0000-4000-8000-000000002602'$$,
  '55000',
  'published question version is immutable',
  'DELETE on question_topics for a published version is blocked'
);

-- 18. Existing reverse lookup index idx_question_topics_topic exists.
select ok(
  exists (
    select 1
    from pg_catalog.pg_indexes
    where schemaname = 'core'
      and tablename = 'question_topics'
      and indexname = 'idx_question_topics_topic'
  ),
  'Reverse lookup index idx_question_topics_topic exists'
);

select * from finish();
rollback;
