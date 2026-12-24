-- T023.3: Verify atomic draft save RPC across core & private schemas,
-- complete rollback on mid-transaction option failure, ownership/status
-- guards, and Teacher/Admin authoring list scoping.
begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(17);

-- Ensure second Teacher and an Admin exist in this test transaction.
insert into auth.users (id, aud, role, email)
values
  ('00000000-0000-4000-8000-000000002501', 'authenticated', 'authenticated', 'vact-teacher-two@example.test'),
  ('00000000-0000-4000-8000-000000002502', 'authenticated', 'authenticated', 'vact-admin-one@example.test')
on conflict (id) do nothing;

insert into core.profiles (user_id, full_name)
values
  ('00000000-0000-4000-8000-000000002501', 'Sample Teacher Two'),
  ('00000000-0000-4000-8000-000000002502', 'Sample Admin One')
on conflict (user_id) do nothing;

delete from core.user_roles
where user_id in ('00000000-0000-4000-8000-000000002501', '00000000-0000-4000-8000-000000002502');
insert into core.user_roles (user_id, role_id)
select '00000000-0000-4000-8000-000000002501', id from core.roles where name = 'Teacher';
insert into core.user_roles (user_id, role_id)
select '00000000-0000-4000-8000-000000002502', id from core.roles where name = 'Admin';

-- Capture baseline counts before RPC calls.
create temporary table counts_before on commit drop as
select
  (select count(*) from core.questions) as q_cnt,
  (select count(*) from core.question_versions) as v_cnt,
  (select count(*) from core.question_options) as o_cnt,
  (select count(*) from private.question_answer_keys) as a_cnt;

-- 1-2. Catalog checks: direct privileges remain revoked on core/private tables.
select ok(
  not has_table_privilege('authenticated', 'core.questions', 'SELECT')
    and not has_table_privilege('authenticated', 'core.question_versions', 'INSERT')
    and not has_table_privilege('authenticated', 'core.question_options', 'INSERT')
    and not has_table_privilege('authenticated', 'private.question_answer_keys', 'SELECT')
    and not has_table_privilege('service_role', 'private.question_answer_keys', 'SELECT'),
  'Direct table privileges remain revoked from authenticated and service_role'
);

select ok(
  has_function_privilege(
    'authenticated',
    'api.save_question_draft(uuid, text, text[], integer, uuid, text, text, text, integer, text)',
    'EXECUTE'
  )
    and not has_function_privilege(
      'anon',
      'api.save_question_draft(uuid, text, text[], integer, uuid, text, text, text, integer, text)',
      'EXECUTE'
    )
    and has_function_privilege('authenticated', 'api.list_authoring_questions()', 'EXECUTE')
    and not has_function_privilege('anon', 'api.list_authoring_questions()', 'EXECUTE'),
  'Only authenticated may execute authoring RPCs; anon is denied'
);

-- 3-4. Student and anon are rejected inside RPCs.
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000001"}';

select throws_ok(
  $$select * from api.save_question_draft(
    '00000000-0000-4000-8000-000000000000'::uuid,
    'Student attempt',
    array['A', 'B'],
    1
  )$$,
  '42501',
  'teacher or admin role required',
  'Student cannot call api.save_question_draft'
);

select throws_ok(
  $$select * from api.list_authoring_questions()$$,
  '42501',
  'teacher or admin role required',
  'Student cannot call api.list_authoring_questions'
);

-- 5-6. Teacher One creates a valid draft atomically across both schemas.
reset role;
reset request.jwt.claims;

set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000003"}';

select lives_ok(
  $$select * from api.save_question_draft(
    (select id from core.subjects where code = 'math'),
    'Giá trị của $3^2$ là?',
    array['$6$', '$9$', '$12$', '$15$'],
    2,
    null,
    'easy',
    'Ta có $3^2 = 9$.',
    'Nhân 3 với chính nó.',
    45,
    'v1'
  )$$,
  'Teacher can create a question draft atomically'
);

reset role;
reset request.jwt.claims;

select ok(
  (select count(*) from core.questions) = (select q_cnt + 1 from counts_before)
    and (select count(*) from core.question_versions) = (select v_cnt + 1 from counts_before)
    and (select count(*) from core.question_options) = (select o_cnt + 4 from counts_before)
    and (select count(*) from private.question_answer_keys) = (select a_cnt + 1 from counts_before),
  'Draft creation writes question, version, 4 options, and private answer key atomically'
);

-- 7-8. Mid-transaction failure (blank option #3) rolls back completely (no partial rows).
create temporary table counts_after_create on commit drop as
select
  (select count(*) from core.questions) as q_cnt,
  (select count(*) from core.question_versions) as v_cnt,
  (select count(*) from core.question_options) as o_cnt,
  (select count(*) from private.question_answer_keys) as a_cnt,
  (select id from core.questions order by created_at desc, id desc limit 1) as created_qid;

set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000003"}';

select throws_ok(
  $$select * from api.save_question_draft(
    (select id from core.subjects where code = 'math'),
    'Bad draft with blank option',
    array['Opt A', 'Opt B', '   ', 'Opt D'],
    1
  )$$,
  '23514',
  null,
  'Blank option fails CHECK constraint inside api.save_question_draft'
);

reset role;
reset request.jwt.claims;

select ok(
  (select count(*) from core.questions) = (select q_cnt from counts_after_create)
    and (select count(*) from core.question_versions) = (select v_cnt from counts_after_create)
    and (select count(*) from core.question_options) = (select o_cnt from counts_after_create)
    and (select count(*) from private.question_answer_keys) = (select a_cnt from counts_after_create),
  'Mid-transaction option failure leaves zero partial rows across core and private'
);

-- 9-10. Updating a draft with a failing option rolls back and keeps original options & answer intact.
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000003"}';

select throws_ok(
  $$select * from api.save_question_draft(
    (select id from core.subjects where code = 'math'),
    'Broken update',
    array['New A', '   '],
    1,
    (select question_id from api.list_authoring_questions() limit 1)
  )$$,
  '23514',
  null,
  'Updating a draft with a blank option fails cleanly'
);

select is(
  (select (correct_option_index)::integer from api.list_authoring_questions() limit 1),
  2,
  'Failed update rolls back and preserves previous options and correct answer index'
);

-- 11-12. Teacher One can update their own draft; Teacher Two is forbidden.
select lives_ok(
  $$select * from api.save_question_draft(
    (select id from core.subjects where code = 'math'),
    'Giá trị của $4^2$ là?',
    array['$8$', '$12$', '$16$'],
    3,
    (select question_id from api.list_authoring_questions() limit 1),
    'medium',
    'Ta có $4^2 = 16$.',
    'Nhân 4 với chính nó.',
    60,
    'v1'
  )$$,
  'Owner teacher can update their own draft'
);

reset role;
reset request.jwt.claims;

set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000002501"}';

select is_empty(
  $$select * from api.list_authoring_questions()$$,
  'Another teacher cannot see Teacher One questions'
);

-- 13. Another teacher cannot edit Teacher One draft (capture id cleanly via set_config).
reset role;
reset request.jwt.claims;
do $$
begin
  perform set_config(
    'test.q1_id',
    (select id::text from core.questions order by created_at desc, id desc limit 1),
    true
  );
end;
$$;

set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000002501"}';

select throws_ok(
  $$select * from api.save_question_draft(
    (select id from core.subjects where code = 'math'),
    'Hijack attempt',
    array['A', 'B'],
    1,
    current_setting('test.q1_id')::uuid
  )$$,
  '42501',
  'cannot edit another teacher question',
  'Another teacher cannot edit Teacher One draft'
);

-- 14-15. Admin can list and update Teacher One draft.
reset role;
reset request.jwt.claims;
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000002502"}';

select is(
  (select count(*)::integer from api.list_authoring_questions() where question_id = current_setting('test.q1_id')::uuid),
  1,
  'Admin can list authoring questions created by teachers'
);

select is(
  (select correct_option_index from api.list_authoring_questions() where question_id = current_setting('test.q1_id')::uuid),
  3,
  'Authoring list reflects updated correct_option_index from private.question_answer_keys'
);

-- 16-17. Published questions cannot be edited directly via save_question_draft.
reset role;
reset request.jwt.claims;
update core.questions set status = 'published' where id = current_setting('test.q1_id')::uuid;

set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000003"}';

select throws_ok(
  $$select * from api.save_question_draft(
    (select id from core.subjects where code = 'math'),
    'Edit published directly',
    array['A', 'B'],
    1,
    current_setting('test.q1_id')::uuid
  )$$,
  '55000',
  'only draft questions can be edited directly',
  'Published questions cannot be modified directly via save_question_draft'
);

select is(
  (select count(*)::integer from api.list_authoring_questions() where question_id = current_setting('test.q1_id')::uuid),
  1,
  'Owner teacher can still read their published question in authoring list'
);

reset role;
reset request.jwt.claims;

select * from finish();
rollback;
