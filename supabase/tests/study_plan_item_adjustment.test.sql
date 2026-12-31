-- T049.5: Verify fail-closed authorization, zero existence oracle, Admin edit
-- persistence, dual Teacher+Admin role, Teacher pending-T060.2 denial, Student
-- cross-user & no-role denial, lesson masking, validation (`22023`), duplicate
-- slot (`23505`), missing item (`P0002`), and least-privilege role invariants.
begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(27);

-- 1. RPC execute restrictions & role attributes.
select ok(
  not has_function_privilege('anon', 'api.update_study_plan_item(uuid, date, integer, text, text, text)', 'EXECUTE')
    and not has_function_privilege('service_role', 'api.update_study_plan_item(uuid, date, integer, text, text, text)', 'EXECUTE')
    and has_function_privilege('authenticated', 'api.update_study_plan_item(uuid, date, integer, text, text, text)', 'EXECUTE')
    and exists (
      select 1
      from pg_roles
      where rolname = 'study_plan_item_editor'
        and rolcanlogin = false
        and rolinherit = false
    )
    and not has_any_column_privilege('anon', 'core.study_plan_items', 'UPDATE')
    and not has_any_column_privilege('authenticated', 'core.study_plan_items', 'UPDATE'),
  'update_study_plan_item is restricted to authenticated and owned by nologin noinherit role'
);

do $$
declare
  v_math uuid;
  v_role_student uuid;
  v_role_teacher uuid;
  v_role_admin uuid;
  v_s1 uuid := '00000000-0000-4000-8000-000000495001';
  v_s2 uuid := '00000000-0000-4000-8000-000000495002';
  v_teacher uuid := '00000000-0000-4000-8000-000000495003';
  v_admin uuid := '00000000-0000-4000-8000-000000495004';
  v_norole uuid := '00000000-0000-4000-8000-000000495005';
  v_dual uuid := '00000000-0000-4000-8000-000000495006';
  v_topic uuid := '00000000-0000-4000-8000-000000495101';
  v_topic2 uuid := '00000000-0000-4000-8000-000000495102';
  v_lesson_pub uuid := '00000000-0000-4000-8000-000000495151';
  v_lesson_draft uuid := '00000000-0000-4000-8000-000000495152';
  v_lesson_other uuid := '00000000-0000-4000-8000-000000495153';
  v_plan uuid := '00000000-0000-4000-8000-000000495201';
  v_item1 uuid := '00000000-0000-4000-8000-000000495301';
  v_item2 uuid := '00000000-0000-4000-8000-000000495302';
  v_item_draft_lesson uuid := '00000000-0000-4000-8000-000000495303';
  v_item_other_lesson uuid := '00000000-0000-4000-8000-000000495304';
  v_item_pub_lesson uuid := '00000000-0000-4000-8000-000000495305';
begin
  select id into v_math from core.subjects where code = 'math';
  select id into v_role_student from core.roles where name = 'Student';
  select id into v_role_teacher from core.roles where name = 'Teacher';
  select id into v_role_admin from core.roles where name = 'Admin';

  insert into auth.users (id, aud, role, email) values
    (v_s1, 'authenticated', 'authenticated', 't0495-s1@example.test'),
    (v_s2, 'authenticated', 'authenticated', 't0495-s2@example.test'),
    (v_teacher, 'authenticated', 'authenticated', 't0495-teacher@example.test'),
    (v_admin, 'authenticated', 'authenticated', 't0495-admin@example.test'),
    (v_norole, 'authenticated', 'authenticated', 't0495-norole@example.test'),
    (v_dual, 'authenticated', 'authenticated', 't0495-dual@example.test');
  insert into core.profiles (user_id, full_name) values
    (v_s1, 'T049.5 Student 1'),
    (v_s2, 'T049.5 Student 2'),
    (v_teacher, 'T049.5 Teacher'),
    (v_admin, 'T049.5 Admin'),
    (v_norole, 'T049.5 No Role'),
    (v_dual, 'T049.5 Dual Role')
  on conflict (user_id) do update set full_name = excluded.full_name;
  delete from core.user_roles where user_id in (v_s1, v_s2, v_teacher, v_admin, v_norole, v_dual);
  insert into core.user_roles (user_id, role_id) values
    (v_s1, v_role_student),
    (v_s2, v_role_student),
    (v_teacher, v_role_teacher),
    (v_admin, v_role_admin),
    (v_dual, v_role_teacher),
    (v_dual, v_role_admin);

  insert into core.topics (id, subject_id, name, sort_order, status, importance_score) values
    (v_topic, v_math, 'T049.5 Topic 1', 695, 'published', 80),
    (v_topic2, v_math, 'T049.5 Topic 2', 696, 'published', 70);

  insert into core.lessons (id, topic_id, title, content, status, created_by) values
    (v_lesson_pub, v_topic, 'T049.5 Pub Lesson', 'Published body', 'published', v_admin),
    (v_lesson_draft, v_topic, 'T049.5 Draft Lesson Secret', 'Draft body', 'draft', v_admin),
    (v_lesson_other, v_topic2, 'T049.5 Other Topic Lesson', 'Other body', 'published', v_admin);

  insert into core.study_plans (id, user_id, title, start_date, end_date, status, algorithm_version)
  values (v_plan, v_s1, 'T049.5 Plan', date '2026-12-31', date '2027-01-06', 'active', 'v1.0.0');

  insert into core.study_plan_items (id, plan_id, topic_id, lesson_id, task_type, scheduled_date, target_questions, reason, status) values
    (v_item1, v_plan, v_topic, null, 'practice', date '2026-12-31', 10, 'Initial reason 1', 'pending'),
    (v_item2, v_plan, v_topic, null, 'review', date '2027-01-01', 8, 'Initial reason 2', 'pending'),
    (v_item_draft_lesson, v_plan, v_topic, v_lesson_draft, 'theory', date '2027-01-02', 0, 'Draft lesson link', 'pending'),
    (v_item_other_lesson, v_plan, v_topic, v_lesson_other, 'theory', date '2027-01-03', 0, 'Other topic link', 'pending'),
    (v_item_pub_lesson, v_plan, v_topic, v_lesson_pub, 'theory', date '2027-01-04', 0, 'Published link', 'pending');
end $$;

-- 2. Unauthenticated & no-role callers denied with 42501.
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated"}';
select throws_ok(
  $$select api.update_study_plan_item('00000000-0000-4000-8000-000000495301', p_target_questions := 15)$$,
  '42501', 'authentication required',
  'Unauthenticated caller denied with 42501'
);

set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000495005"}';
select throws_ok(
  $$select api.update_study_plan_item('00000000-0000-4000-8000-000000495301', p_target_questions := 15)$$,
  '42501', 'authorized role required',
  'No-role authenticated caller denied with 42501'
);

-- 3. Student 2 cannot edit Student 1 item or probe non-existent UUID (zero oracle).
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000495002"}';
select throws_ok(
  $$select api.update_study_plan_item('00000000-0000-4000-8000-000000495301', p_target_questions := 15)$$,
  '42501', 'authorized role required',
  'Student 2 cannot edit Student 1 study plan item'
);
select throws_ok(
  $$select api.update_study_plan_item('00000000-0000-4000-8000-999999999999', p_target_questions := 15)$$,
  '42501', 'authorized role required',
  'Student 2 receives identical 42501 for non-existent UUID (zero oracle)'
);

-- 4. Student 1 cannot bypass adjustment endpoint either (42501).
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000495001"}';
select throws_ok(
  $$select api.update_study_plan_item('00000000-0000-4000-8000-000000495301', p_target_questions := 15)$$,
  '42501', 'authorized role required',
  'Student 1 cannot edit via admin/teacher adjustment RPC'
);

-- 5. Teacher without Admin is fail-closed pending T060.2 (42501), zero oracle.
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000495003"}';
select throws_ok(
  $$select api.update_study_plan_item('00000000-0000-4000-8000-000000495301', p_target_questions := 15)$$,
  '42501', 'teacher class scope verification pending T060.2',
  'Teacher is fail-closed pending T060.2 class verification'
);
select throws_ok(
  $$select api.update_study_plan_item('00000000-0000-4000-8000-999999999999', p_target_questions := 15)$$,
  '42501', 'teacher class scope verification pending T060.2',
  'Teacher receives identical 42501 for non-existent UUID (no existence oracle)'
);

-- 6. Verify rejected attempts left the record completely unchanged.
reset role;
select ok(
  (
    select target_questions = 10 and reason = 'Initial reason 1' and status = 'pending'
    from core.study_plan_items
    where id = '00000000-0000-4000-8000-000000495301'
  ),
  'Rejected Student/Teacher mutations leave item unchanged'
);

-- 7. Dual Teacher+Admin user is authorized.
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000495006"}';
select ok(
  (
    select (api.update_study_plan_item(
      '00000000-0000-4000-8000-000000495301',
      p_target_questions := 12
    )->'item'->>'target_questions')::integer = 12
  ),
  'Dual Teacher+Admin caller is authorized to adjust item'
);

-- 8. Admin edit, boundary target_questions (0 & 500), boundary dates, and valid reschedule.
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000495004"}';
select ok(
  (
    select (res->'item'->>'target_questions')::integer = 0
      and res->'item'->>'scheduled_date' = '2026-12-31'
      and res->'item'->>'reason' = 'Boundary zero'
    from (
      select api.update_study_plan_item(
        '00000000-0000-4000-8000-000000495301',
        p_scheduled_date := date '2026-12-31',
        p_target_questions := 0,
        p_reason := '  Boundary zero  '
      ) as res
    ) s
  ),
  'Admin can set boundary target_questions = 0 and start_date'
);
select ok(
  (
    select (res->'item'->>'target_questions')::integer = 500
      and res->'item'->>'scheduled_date' = '2027-01-06'
      and res->'item'->>'status' = 'in_progress'
    from (
      select api.update_study_plan_item(
        '00000000-0000-4000-8000-000000495301',
        p_scheduled_date := date '2027-01-06',
        p_target_questions := 500,
        p_status := 'in_progress'
      ) as res
    ) s
  ),
  'Admin can set boundary target_questions = 500 and end_date'
);

-- 9. Lesson visibility masking: draft & cross-topic masked to null; published matching preserved.
select ok(
  (
    select jsonb_typeof(res->'item'->'lesson_id') = 'null'
      and jsonb_typeof(res->'item'->'lesson_title') = 'null'
    from (
      select api.update_study_plan_item(
        '00000000-0000-4000-8000-000000495303',
        p_reason := 'Updated draft link'
      ) as res
    ) s
  ),
  'Draft lesson_id and lesson_title are masked to null'
);
select ok(
  (
    select jsonb_typeof(res->'item'->'lesson_id') = 'null'
      and jsonb_typeof(res->'item'->'lesson_title') = 'null'
    from (
      select api.update_study_plan_item(
        '00000000-0000-4000-8000-000000495304',
        p_reason := 'Updated cross-topic link'
      ) as res
    ) s
  ),
  'Cross-topic lesson_id and lesson_title are masked to null'
);
select ok(
  (
    select res->'item'->>'lesson_id' = '00000000-0000-4000-8000-000000495151'
      and res->'item'->>'lesson_title' = 'T049.5 Pub Lesson'
    from (
      select api.update_study_plan_item(
        '00000000-0000-4000-8000-000000495305',
        p_reason := 'Updated published link'
      ) as res
    ) s
  ),
  'Published matching lesson_id and lesson_title are returned'
);

-- 10. Validation errors raise 22023.
select throws_ok(
  $$select api.update_study_plan_item(null, p_target_questions := 10)$$,
  '22023', null, 'Null p_item_id raises 22023'
);
select throws_ok(
  $$select api.update_study_plan_item('00000000-0000-4000-8000-000000495301')$$,
  '22023', null, 'Empty patch raises 22023'
);
select throws_ok(
  $$select api.update_study_plan_item('00000000-0000-4000-8000-000000495301', p_scheduled_date := date '2026-12-30')$$,
  '22023', null, 'scheduled_date before start_date raises 22023'
);
select throws_ok(
  $$select api.update_study_plan_item('00000000-0000-4000-8000-000000495301', p_scheduled_date := date '2027-01-10')$$,
  '22023', null, 'scheduled_date after end_date raises 22023'
);
select throws_ok(
  $$select api.update_study_plan_item('00000000-0000-4000-8000-000000495301', p_target_questions := -1)$$,
  '22023', null, 'target_questions = -1 raises 22023'
);
select throws_ok(
  $$select api.update_study_plan_item('00000000-0000-4000-8000-000000495301', p_target_questions := 501)$$,
  '22023', null, 'target_questions > 500 raises 22023'
);
select throws_ok(
  $$select api.update_study_plan_item('00000000-0000-4000-8000-000000495301', p_task_type := 'invalid')$$,
  '22023', null, 'Invalid task_type raises 22023'
);
select throws_ok(
  $$select api.update_study_plan_item('00000000-0000-4000-8000-000000495301', p_status := 'invalid')$$,
  '22023', null, 'Invalid status raises 22023'
);
select throws_ok(
  $$select api.update_study_plan_item('00000000-0000-4000-8000-000000495301', p_reason := '   ')$$,
  '22023', null, 'Blank reason raises 22023'
);
select throws_ok(
  format($$select api.update_study_plan_item('00000000-0000-4000-8000-000000495301', p_reason := %L)$$, repeat('a', 1001)),
  '22023', null, 'reason > 1000 chars raises 22023'
);

-- 11. Slot collision raises 23505.
select throws_ok(
  $$select api.update_study_plan_item('00000000-0000-4000-8000-000000495301', p_scheduled_date := date '2027-01-01', p_task_type := 'review')$$,
  '23505', null, 'Slot collision raises 23505'
);

-- 12. Missing item raises P0002 for Admin.
select throws_ok(
  $$select api.update_study_plan_item('00000000-0000-4000-8000-999999999999', p_target_questions := 12)$$,
  'P0002', null, 'Missing item raises P0002 for Admin'
);

reset role;
reset request.jwt.claims;

select * from finish();
rollback;
