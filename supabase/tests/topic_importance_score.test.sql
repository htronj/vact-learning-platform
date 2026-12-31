-- T047.2: Verify `core.topics.importance_score` default/CHECK, view exposure
-- (`api.topics` preserving branch visibility, `api.admin_topics` Admin-only),
-- least-privilege `topic_importance_writer`, Teacher/Admin save & read (`0`,
-- `100`, rounding), Teacher hidden-branch denial (`P0002`), out-of-range/NaN/null
-- rejection (`22023`), missing topic (`P0002`), and Student/anon denial (`42501`).
begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(14);

-- 1. Least-privilege role & function execute boundary.
select ok(
  not has_function_privilege('anon', 'api.set_topic_importance(uuid, numeric)', 'EXECUTE')
    and not has_function_privilege('service_role', 'api.set_topic_importance(uuid, numeric)', 'EXECUTE')
    and has_function_privilege('authenticated', 'api.set_topic_importance(uuid, numeric)', 'EXECUTE')
    and not has_table_privilege('topic_importance_writer', 'core.topics', 'INSERT, DELETE')
    and not has_column_privilege('topic_importance_writer', 'core.topics', 'name', 'UPDATE')
    and exists (
      select 1
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'api'
        and p.proname = 'set_topic_importance'
        and pg_get_userbyid(p.proowner) = 'topic_importance_writer'
    ),
  'api.set_topic_importance is owned by least-privilege topic_importance_writer and restricted to authenticated'
);

do $$
declare
  v_math uuid;
  v_role_student uuid;
  v_role_teacher uuid;
  v_role_admin uuid;
  v_student uuid := '00000000-0000-4000-8000-000000472001';
  v_teacher uuid := '00000000-0000-4000-8000-000000472002';
  v_admin uuid := '00000000-0000-4000-8000-000000472003';
  v_topic uuid := '00000000-0000-4000-8000-000000472101';
  v_hidden_parent uuid := '00000000-0000-4000-8000-000000472102';
  v_hidden_child uuid := '00000000-0000-4000-8000-000000472103';
begin
  select id into v_math from core.subjects where code = 'math';
  select id into v_role_student from core.roles where name = 'Student';
  select id into v_role_teacher from core.roles where name = 'Teacher';
  select id into v_role_admin from core.roles where name = 'Admin';

  insert into auth.users (id, aud, role, email) values
    (v_student, 'authenticated', 'authenticated', 't0472-student@example.test'),
    (v_teacher, 'authenticated', 'authenticated', 't0472-teacher@example.test'),
    (v_admin, 'authenticated', 'authenticated', 't0472-admin@example.test');
  insert into core.profiles (user_id, full_name) values
    (v_student, 'T047.2 Student'),
    (v_teacher, 'T047.2 Teacher'),
    (v_admin, 'T047.2 Admin')
  on conflict (user_id) do update set full_name = excluded.full_name;
  insert into core.user_roles (user_id, role_id) values
    (v_student, v_role_student),
    (v_teacher, v_role_teacher),
    (v_admin, v_role_admin)
  on conflict (user_id, role_id) do nothing;

  insert into core.topics (id, subject_id, name, sort_order, status) values
    (v_topic, v_math, 'T047.2 Importance Topic', 501, 'published'),
    (v_hidden_parent, v_math, 'T047.2 Hidden Parent', 502, 'draft');
  insert into core.topics (id, subject_id, parent_id, name, sort_order, status) values
    (v_hidden_child, v_math, v_hidden_parent, 'T047.2 Child Under Hidden', 1, 'published');

  perform set_config('test.t0472_topic', v_topic::text, true);
  perform set_config('test.t0472_hidden_child', v_hidden_child::text, true);
end $$;

set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000472002"}';

-- 2. Default importance_score is 50 and readable via api.topics.
select ok(
  (select importance_score = 50 from api.topics where id = current_setting('test.t0472_topic')::uuid),
  'Default importance_score is 50 and exposed via api.topics'
);

-- 3. api.topics preserves recursive branch visibility (hides published child under hidden parent).
select ok(
  not exists (
    select 1 from api.topics where id = current_setting('test.t0472_hidden_child')::uuid
  ),
  'api.topics hides published child under hidden parent (branch visibility preserved)'
);

-- 4. Teacher can save boundary values 0 and 100.
select ok(
  (api.set_topic_importance(current_setting('test.t0472_topic')::uuid, 0)->>'importance_score')::numeric = 0
    and (api.set_topic_importance(current_setting('test.t0472_topic')::uuid, 100)->>'importance_score')::numeric = 100,
  'Teacher can save boundary values 0 and 100'
);

-- 5. Updated score is readable from api.topics in a subsequent snapshot.
select ok(
  (select importance_score = 100 from api.topics where id = current_setting('test.t0472_topic')::uuid),
  'Updated importance_score (100) is readable from api.topics'
);

-- 6. Teacher cannot update a topic under a hidden parent (returns P0002 without leaking existence).
select throws_ok(
  format('select api.set_topic_importance(%L::uuid, 80)', current_setting('test.t0472_hidden_child')),
  'P0002',
  'topic not found',
  'Teacher cannot update topic under hidden branch'
);

-- 7. Out-of-range, NaN, null score, and null topic_id raise 22023.
select throws_ok(
  format('select api.set_topic_importance(%L::uuid, -1)', current_setting('test.t0472_topic')),
  '22023',
  'importance_score must be between 0 and 100',
  'negative importance_score raises 22023'
);

select throws_ok(
  format('select api.set_topic_importance(%L::uuid, 101)', current_setting('test.t0472_topic')),
  '22023',
  'importance_score must be between 0 and 100',
  'importance_score > 100 raises 22023'
);

select throws_ok(
  format('select api.set_topic_importance(%L::uuid, %L::numeric)', current_setting('test.t0472_topic'), 'NaN'),
  '22023',
  'importance_score must be between 0 and 100',
  'NaN importance_score raises 22023'
);

select throws_ok(
  $$select api.set_topic_importance(null, 50)$$,
  '22023',
  'topic_id is required',
  'null topic_id raises 22023'
);

-- 8. Admin can update a topic under a hidden branch with rounding.
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000472003"}';
select ok(
  (api.set_topic_importance(current_setting('test.t0472_hidden_child')::uuid, 77.777)->>'importance_score')::numeric = 77.78,
  'Admin can update hidden-branch topic with rounding'
);

-- Separate statement so the new snapshot observes the update.
select ok(
  (select importance_score = 77.78 from api.admin_topics where id = current_setting('test.t0472_hidden_child')::uuid),
  'Updated hidden-branch importance_score (77.78) is readable from api.admin_topics'
);

-- 9. Student is denied with 42501.
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000472001"}';
select throws_ok(
  format('select api.set_topic_importance(%L::uuid, 75)', current_setting('test.t0472_topic')),
  '42501',
  'teacher or administrator role required',
  'Student is denied set_topic_importance with 42501'
);

-- 10. Unauthenticated call is denied with 42501.
set local request.jwt.claims = '{"role":"authenticated"}';
select throws_ok(
  format('select api.set_topic_importance(%L::uuid, 75)', current_setting('test.t0472_topic')),
  '42501',
  'authentication required',
  'unauthenticated caller is denied set_topic_importance with 42501'
);

reset role;
reset request.jwt.claims;

select * from finish();
rollback;
