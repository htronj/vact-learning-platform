begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(6);

select results_eq(
  $$insert into core.topic_prerequisites (topic_id, prerequisite_topic_id)
    values ('00000000-0000-4000-8000-000000001702', '00000000-0000-4000-8000-000000001701')
    returning topic_id, prerequisite_topic_id$$,
  $$values ('00000000-0000-4000-8000-000000001702'::uuid, '00000000-0000-4000-8000-000000001701'::uuid)$$,
  'A valid edge goes from the foundation topic to the target topic'
);

select throws_ok(
  $$insert into core.topic_prerequisites (topic_id, prerequisite_topic_id)
    values ('00000000-0000-4000-8000-000000001702', '00000000-0000-4000-8000-000000001701')$$,
  '23505', null, 'An existing edge cannot be stored twice'
);

select throws_ok(
  $$insert into core.topic_prerequisites (topic_id, prerequisite_topic_id)
    values ('00000000-0000-4000-8000-000000001702', '00000000-0000-4000-8000-000000001702')$$,
  '23514', null, 'A topic cannot be its own prerequisite'
);

select throws_ok(
  $$insert into core.topic_prerequisites (topic_id, prerequisite_topic_id)
    values ('00000000-0000-4000-8000-000000009999', '00000000-0000-4000-8000-000000001701')$$,
  '23503', null, 'The target topic must exist'
);

select throws_ok(
  $$insert into core.topic_prerequisites (topic_id, prerequisite_topic_id)
    values ('00000000-0000-4000-8000-000000001702', '00000000-0000-4000-8000-000000009999')$$,
  '23503', null, 'The prerequisite topic must exist'
);

select ok(
  (select relrowsecurity from pg_catalog.pg_class where oid = 'core.topic_prerequisites'::regclass)
    and not exists (
      select 1 from (values ('anon'), ('service_role')) as r(role_name)
      where has_table_privilege(r.role_name, 'core.topic_prerequisites', 'SELECT, INSERT, UPDATE, DELETE')
    )
    and has_table_privilege('authenticated', 'core.topic_prerequisites', 'SELECT')
    and not has_table_privilege('authenticated', 'core.topic_prerequisites', 'INSERT')
    and not has_table_privilege('authenticated', 'core.topic_prerequisites', 'UPDATE')
    and not has_table_privilege('authenticated', 'core.topic_prerequisites', 'DELETE'),
  'RLS is enabled and authenticated callers only have read access to core.topic_prerequisites'
);

select * from finish();
rollback;
