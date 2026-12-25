-- T023.2 (🔒): verify private.question_answer_keys isolation, deny-by-default
-- privileges, composite FK integrity (same question_version_id), and timestamps.
begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(21);

-- 1-2. Schema isolation: table lives only in `private` and answer columns never appear in `api`.
select ok(
  exists (
    select 1 from information_schema.tables
    where table_schema = 'private' and table_name = 'question_answer_keys'
  )
    and not exists (
      select 1 from information_schema.tables
      where table_schema in ('api', 'core') and table_name = 'question_answer_keys'
    ),
  'question_answer_keys exists strictly in schema private'
);

select ok(
  not exists (
    select 1 from information_schema.columns
    where table_schema in ('api', 'core')
      and column_name in ('correct_option_id', 'scoring_rule_version')
  ),
  'No answer key columns are exposed in schema api or core'
);

-- 3-6. RLS enabled, deny-by-default privileges on table/function, and no policies for client roles.
select ok(
  (select relrowsecurity from pg_catalog.pg_class where oid = 'private.question_answer_keys'::regclass),
  'private.question_answer_keys enables RLS'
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
  'private.question_answer_keys denies direct privileges to anon, authenticated, and service_role'
);

select ok(
  not exists (
    select 1 from pg_catalog.pg_policies
    where schemaname = 'private'
      and tablename = 'question_answer_keys'
      and (roles && array['anon', 'authenticated']::name[])
  ),
  'No policy on private.question_answer_keys applies to anon or authenticated'
);

select ok(
  not has_function_privilege('anon', 'private.touch_question_answer_key()', 'EXECUTE')
    and not has_function_privilege('authenticated', 'private.touch_question_answer_key()', 'EXECUTE')
    and not has_function_privilege('service_role', 'private.touch_question_answer_key()', 'EXECUTE'),
  'Trigger helper private.touch_question_answer_key() revokes EXECUTE from client and service roles'
);

-- Fixtures: two questions (Q1 with v1 & v2, Q2 with v1) and distinct options.
insert into core.questions (id, created_by)
values
  ('00000000-0000-4000-8000-000000002401', '00000000-0000-4000-8000-000000000003'),
  ('00000000-0000-4000-8000-000000002402', '00000000-0000-4000-8000-000000000003');

-- Insert Q1 v2 as draft first to seed its option before archiving it so
-- uq_question_versions_one_draft and the immutability trigger are both satisfied.
insert into core.question_versions (id, question_id, version_no, version_status, subject_id, content)
select '00000000-0000-4000-8000-000000002412'::uuid, '00000000-0000-4000-8000-000000002401'::uuid, 2, 'draft', s.id, 'Q1 v2'
from core.subjects as s
where s.code = 'math';

insert into core.question_options (id, question_version_id, content, sort_order)
values
  ('00000000-0000-4000-8000-000000002423', '00000000-0000-4000-8000-000000002412', 'Q1 v2 A', 1);

update core.question_versions
set version_status = 'archived'
where id = '00000000-0000-4000-8000-000000002412';

insert into core.question_versions (id, question_id, version_no, version_status, subject_id, content)
select v.id, v.question_id, v.version_no, v.version_status, s.id, v.content
from core.subjects as s
cross join (values
  ('00000000-0000-4000-8000-000000002411'::uuid, '00000000-0000-4000-8000-000000002401'::uuid, 1, 'draft', 'Q1 v1'),
  ('00000000-0000-4000-8000-000000002413'::uuid, '00000000-0000-4000-8000-000000002402'::uuid, 1, 'draft', 'Q2 v1')
) as v (id, question_id, version_no, version_status, content)
where s.code = 'math';

insert into core.question_options (id, question_version_id, content, sort_order)
values
  ('00000000-0000-4000-8000-000000002421', '00000000-0000-4000-8000-000000002411', 'Q1 v1 A', 1),
  ('00000000-0000-4000-8000-000000002422', '00000000-0000-4000-8000-000000002411', 'Q1 v1 B', 2),
  ('00000000-0000-4000-8000-000000002424', '00000000-0000-4000-8000-000000002413', 'Q2 v1 A', 1);

-- 7-8. Happy path insert with default scoring_rule_version and database timestamps.
select lives_ok(
  $$insert into private.question_answer_keys (question_version_id, correct_option_id, created_at)
    values (
      '00000000-0000-4000-8000-000000002411',
      '00000000-0000-4000-8000-000000002421',
      now() - interval '1 day'
    )$$,
  'Answer key accepts an option belonging to the same question_version_id'
);

select ok(
  (select scoring_rule_version = 'v1' and created_at = now() and updated_at = now()
   from private.question_answer_keys
   where question_version_id = '00000000-0000-4000-8000-000000002411'),
  'Answer key defaults scoring_rule_version to v1 and pins database timestamps'
);

-- 9-12. PK uniqueness, composite FK rejection across questions & versions, and CHECK.
select throws_ok(
  $$insert into private.question_answer_keys (question_version_id, correct_option_id)
    values ('00000000-0000-4000-8000-000000002411', '00000000-0000-4000-8000-000000002422')$$,
  '23505',
  null,
  'A question version can have at most one answer key row'
);

select throws_ok(
  $$insert into private.question_answer_keys (question_version_id, correct_option_id)
    values ('00000000-0000-4000-8000-000000002413', '00000000-0000-4000-8000-000000002421')$$,
  '23503',
  null,
  'Composite FK rejects attaching an option from another question'
);

select throws_ok(
  $$insert into private.question_answer_keys (question_version_id, correct_option_id)
    values ('00000000-0000-4000-8000-000000002413', '00000000-0000-4000-8000-000000002423')$$,
  '23503',
  null,
  'Composite FK rejects attaching an option from another version of another question'
);

select throws_ok(
  $$insert into private.question_answer_keys (question_version_id, correct_option_id, scoring_rule_version)
    values ('00000000-0000-4000-8000-000000002413', '00000000-0000-4000-8000-000000002424', '   ')$$,
  '23514',
  null,
  'Answer key rejects blank scoring_rule_version'
);

-- 13-15. Update checks: cross-version rejected, same-version allowed with timestamp pinning.
select throws_ok(
  $$update private.question_answer_keys
    set correct_option_id = '00000000-0000-4000-8000-000000002423'
    where question_version_id = '00000000-0000-4000-8000-000000002411'$$,
  '23503',
  null,
  'Updating correct_option_id to another version option is rejected'
);

alter table private.question_answer_keys disable trigger question_answer_keys_touch;
update private.question_answer_keys
set created_at = now() - interval '1 day', updated_at = now() - interval '1 day'
where question_version_id = '00000000-0000-4000-8000-000000002411';
alter table private.question_answer_keys enable trigger question_answer_keys_touch;

select lives_ok(
  $$update private.question_answer_keys
    set correct_option_id = '00000000-0000-4000-8000-000000002422', created_at = now()
    where question_version_id = '00000000-0000-4000-8000-000000002411'$$,
  'Updating correct_option_id to another option in the same version succeeds'
);

select ok(
  (select updated_at = now() and created_at = now() - interval '1 day'
   from private.question_answer_keys
   where question_version_id = '00000000-0000-4000-8000-000000002411'),
  'Update refreshes updated_at and preserves created_at'
);

-- 16-17. Deleting referenced question_version or option is blocked (no cascade).
select throws_ok(
  $$delete from core.question_versions where id = '00000000-0000-4000-8000-000000002411'$$,
  '23503',
  null,
  'Deleting a question_version referenced by an answer key is blocked'
);

select throws_ok(
  $$delete from core.question_options where id = '00000000-0000-4000-8000-000000002422'$$,
  '23503',
  null,
  'Deleting a question_option referenced as correct_option_id is blocked'
);

-- 18-21. Runtime role enforcement: Student JWT, anon, and service_role cannot query private schema or table.
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000001"}';

select throws_ok(
  $$select correct_option_id from private.question_answer_keys$$,
  '42501',
  null,
  'Authenticated Student cannot read private.question_answer_keys'
);

select throws_ok(
  $$insert into private.question_answer_keys (question_version_id, correct_option_id)
    values ('00000000-0000-4000-8000-000000002412', '00000000-0000-4000-8000-000000002423')$$,
  '42501',
  null,
  'Authenticated Student cannot write private.question_answer_keys'
);

reset role;
reset request.jwt.claims;
set local role anon;

select throws_ok(
  $$select correct_option_id from private.question_answer_keys$$,
  '42501',
  null,
  'Anon cannot read private.question_answer_keys'
);

reset role;
set local role service_role;

select throws_ok(
  $$select correct_option_id from private.question_answer_keys$$,
  '42501',
  null,
  'service_role cannot directly read private.question_answer_keys'
);

reset role;

select * from finish();
rollback;
