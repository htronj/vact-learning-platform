begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(11);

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

select lives_ok(
  $$insert into core.topic_prerequisites (topic_id, prerequisite_topic_id)
    values ('00000000-0000-4000-8000-000000001703', '00000000-0000-4000-8000-000000001702')$$,
  'A chain of three topics is accepted'
);

select throws_ok(
  $$insert into core.topic_prerequisites (topic_id, prerequisite_topic_id)
    values ('00000000-0000-4000-8000-000000001701', '00000000-0000-4000-8000-000000001703')$$,
  '23514', 'TOPIC_PREREQUISITE_CYCLE', 'Adding a back edge cannot close a three-topic cycle'
);

select throws_ok(
  $$update core.topic_prerequisites set prerequisite_topic_id = '00000000-0000-4000-8000-000000001703'
    where topic_id = '00000000-0000-4000-8000-000000001702'$$,
  '23514', 'TOPIC_PREREQUISITE_CYCLE', 'Updating an existing edge cannot create a cycle'
);

select throws_ok(
  $$insert into core.topic_prerequisites (topic_id, prerequisite_topic_id) values
    ('00000000-0000-4000-8000-000000001704', '00000000-0000-4000-8000-000000001705'),
    ('00000000-0000-4000-8000-000000001705', '00000000-0000-4000-8000-000000001704')$$,
  '23514', 'TOPIC_PREREQUISITE_CYCLE', 'A multi-row insert cannot create a two-topic cycle'
);

select ok(
  not has_function_privilege('authenticated', 'private.check_topic_prerequisite_cycle()', 'EXECUTE')
    and not has_table_privilege('authenticated', 'private.topic_prerequisite_graph_lock', 'UPDATE'),
  'Authenticated callers cannot invoke the checker or modify the lock directly'
);

select * from finish();
rollback;
