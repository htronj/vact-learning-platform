-- T029.1 (🔒): Verify atomic `api.publish_question` RPC guards, grants,
-- role/owner scoping, missing-answer-key rejection, option-count check,
-- immutability after publish, and multi-version publish preservation.
begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(18);

insert into auth.users (id, aud, role, email)
values
  ('00000000-0000-4000-8000-000000002901', 'authenticated', 'authenticated', 'vact-t29-teacher2@example.test'),
  ('00000000-0000-4000-8000-000000002902', 'authenticated', 'authenticated', 'vact-t29-admin@example.test')
on conflict (id) do nothing;

insert into core.profiles (user_id, full_name)
values
  ('00000000-0000-4000-8000-000000002901', 'T29 Teacher Two'),
  ('00000000-0000-4000-8000-000000002902', 'T29 Admin')
on conflict (user_id) do nothing;

delete from core.user_roles
where user_id in (
  '00000000-0000-4000-8000-000000002901',
  '00000000-0000-4000-8000-000000002902'
);
insert into core.user_roles (user_id, role_id)
select '00000000-0000-4000-8000-000000002901', id from core.roles where name = 'Teacher';
insert into core.user_roles (user_id, role_id)
select '00000000-0000-4000-8000-000000002902', id from core.roles where name = 'Admin';

-- 1. RPC grants: authenticated only, anon/service_role denied.
select ok(
  has_function_privilege('authenticated', 'api.publish_question(uuid)', 'EXECUTE')
    and not has_function_privilege('anon', 'api.publish_question(uuid)', 'EXECUTE')
    and not has_function_privilege('service_role', 'api.publish_question(uuid)', 'EXECUTE'),
  'Only authenticated may execute api.publish_question'
);

-- 2. RPC owner keeps least privilege (no DELETE on core.questions or core.question_versions).
select ok(
  not has_table_privilege('question_draft_writer', 'core.questions', 'DELETE')
    and not has_table_privilege('question_draft_writer', 'core.question_versions', 'DELETE')
    and has_column_privilege('question_draft_writer', 'core.questions', 'status', 'UPDATE'),
  'question_draft_writer has minimal UPDATE(status) and no DELETE privilege'
);

do $$
begin
  perform set_config(
    'test.math_subject_id',
    (select id::text from core.subjects where code = 'math'),
    true
  );
end;
$$;

-- 3. Unauthenticated caller is denied.
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated"}';
select throws_ok(
  $$select * from api.publish_question('00000000-0000-4000-8000-000000009999')$$,
  '42501',
  'authentication required',
  'Caller without JWT sub cannot publish questions'
);

-- Seed drafts as Teacher One (0003).
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000003"}';

do $$
declare
  v_row record;
begin
  select * into v_row
  from api.save_question_draft(
    current_setting('test.math_subject_id')::uuid,
    'T29.1 publishable question: $1 + 1 = ?$',
    array['$1$', '$2$', '$3$', '$4$'],
    2,
    null,
    'easy',
    'Explanation',
    'Hint',
    30,
    'v1'
  );
  perform set_config('test.q_valid', v_row.question_id::text, true);
  perform set_config('test.q_valid_v1', v_row.question_version_id::text, true);

  select * into v_row
  from api.save_question_draft(
    current_setting('test.math_subject_id')::uuid,
    'T29.1 missing answer key question',
    array['A', 'B', 'C', 'D'],
    1
  );
  perform set_config('test.q_no_key', v_row.question_id::text, true);
  perform set_config('test.q_no_key_v1', v_row.question_version_id::text, true);

  select * into v_row
  from api.save_question_draft(
    current_setting('test.math_subject_id')::uuid,
    'T29.1 single option question',
    array['Only', 'Temp'],
    1
  );
  perform set_config('test.q_one_opt', v_row.question_id::text, true);
  perform set_config('test.q_one_opt_v1', v_row.question_version_id::text, true);

  select * into v_row
  from api.save_question_draft(
    current_setting('test.math_subject_id')::uuid,
    'T29.1 admin publish question',
    array['X', 'Y'],
    2
  );
  perform set_config('test.q_admin', v_row.question_id::text, true);
  perform set_config('test.q_admin_v1', v_row.question_version_id::text, true);

  select * into v_row
  from api.save_question_draft(
    current_setting('test.math_subject_id')::uuid,
    'T29.1 archived question',
    array['A', 'B'],
    1
  );
  perform set_config('test.q_archived', v_row.question_id::text, true);
end;
$$;

-- Mutate test fixtures as postgres to simulate corrupt/archived drafts.
reset role;
reset request.jwt.claims;

insert into core.topics (id, subject_id, name, sort_order)
values (
  '00000000-0000-4000-8000-000000002909',
  current_setting('test.math_subject_id')::uuid,
  'T29.1 Math Topic',
  99
);

insert into core.question_topics (question_version_id, topic_id, weight, is_primary)
values
  (current_setting('test.q_valid_v1')::uuid, '00000000-0000-4000-8000-000000002909', 1.0000, true),
  (current_setting('test.q_admin_v1')::uuid, '00000000-0000-4000-8000-000000002909', 1.0000, true);

delete from private.question_answer_keys
where question_version_id = current_setting('test.q_no_key_v1')::uuid;

delete from core.question_options
where question_version_id = current_setting('test.q_one_opt_v1')::uuid
  and sort_order = 2;

update core.questions
set status = 'archived'
where id = current_setting('test.q_archived')::uuid;

-- 4. Null question_id is rejected.
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000003"}';
select throws_ok(
  $$select * from api.publish_question(null)$$,
  '22023',
  'question_id is required',
  'Null question_id is rejected'
);

-- 5. Unknown question_id raises P0002.
select throws_ok(
  $$select * from api.publish_question('00000000-0000-4000-8000-000000009999')$$,
  'P0002',
  'question not found',
  'Non-existent question raises P0002'
);

-- 6. Student cannot publish.
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000001"}';
select throws_ok(
  $$select * from api.publish_question(current_setting('test.q_valid')::uuid)$$,
  '42501',
  'teacher or admin role required',
  'Student cannot call api.publish_question'
);

-- 7. Other Teacher cannot publish another teacher's draft.
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000002901"}';
select throws_ok(
  $$select * from api.publish_question(current_setting('test.q_valid')::uuid)$$,
  '42501',
  'cannot publish another teacher question',
  'Teacher cannot publish another teacher question'
);

-- 8. Missing answer key is rejected.
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000003"}';
select throws_ok(
  $$select * from api.publish_question(current_setting('test.q_no_key')::uuid)$$,
  '55000',
  'question version is missing answer key',
  'Question missing answer key cannot be published'
);

-- 9. Draft missing answer key stays draft in both tables.
reset role;
reset request.jwt.claims;
select is(
  (
    select q.status || '/' || qv.version_status
    from core.questions as q
    join core.question_versions as qv on qv.question_id = q.id
    where q.id = current_setting('test.q_no_key')::uuid
  ),
  'draft/draft',
  'Rejected missing-key question remains draft in both tables'
);

-- 10. Fewer than 2 options is rejected and stays draft.
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000003"}';
select throws_ok(
  $$select * from api.publish_question(current_setting('test.q_one_opt')::uuid)$$,
  '55000',
  'question must have at least 2 options',
  'Question with fewer than 2 options cannot be published'
);

-- 11. Archived question cannot be published.
select throws_ok(
  $$select * from api.publish_question(current_setting('test.q_archived')::uuid)$$,
  '55000',
  'archived questions cannot be published',
  'Archived question cannot be published'
);

-- 12. Valid draft publishes cleanly and returns published status.
select results_eq(
  $$select version_no, version_status, question_status
    from api.publish_question(current_setting('test.q_valid')::uuid)$$,
  $$values (1, 'published'::text, 'published'::text)$$,
  'Valid V1 draft publishes atomically'
);

-- 13. Repeating publish with no open draft fails.
select throws_ok(
  $$select * from api.publish_question(current_setting('test.q_valid')::uuid)$$,
  '55000',
  'no draft version to publish',
  'Calling api.publish_question without an open draft version is rejected'
);

-- 14. Both core.questions and core.question_versions show published.
reset role;
reset request.jwt.claims;
select is(
  (
    select q.status || '/' || qv.version_status
    from core.questions as q
    join core.question_versions as qv on qv.id = current_setting('test.q_valid_v1')::uuid
    where q.id = current_setting('test.q_valid')::uuid
  ),
  'published/published',
  'Final database state is published in both questions and question_versions'
);

-- 15. Published version content is immutable after RPC publish.
select throws_ok(
  $$update core.question_versions set content = 'tampered'
    where id = current_setting('test.q_valid_v1')::uuid$$,
  '55000',
  'published question version is immutable',
  'Published version cannot be modified after api.publish_question'
);

-- 16. Publishing V2 draft keeps V1 published intact.
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000003"}';
do $$
declare
  v_v2 record;
begin
  select * into v_v2 from api.create_question_version(current_setting('test.q_valid')::uuid);
  perform set_config('test.q_valid_v2', v_v2.question_version_id::text, true);
end;
$$;

select results_eq(
  $$select version_no, version_status, question_status
    from api.publish_question(current_setting('test.q_valid')::uuid)$$,
  $$values (2, 'published'::text, 'published'::text)$$,
  'Publishing V2 draft returns version_no = 2 and published status'
);

-- 17. V1 stays published when V2 is published.
reset role;
reset request.jwt.claims;
select is(
  (
    select string_agg(version_no::text || ':' || version_status, ',' order by version_no)
    from core.question_versions
    where question_id = current_setting('test.q_valid')::uuid
  ),
  '1:published,2:published',
  'V1 stays published when V2 is published'
);

-- 18. Admin can publish another teacher's draft.
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000002902"}';
select results_eq(
  $$select version_no, version_status, question_status
    from api.publish_question(current_setting('test.q_admin')::uuid)$$,
  $$values (1, 'published'::text, 'published'::text)$$,
  'Admin can publish a draft owned by another teacher'
);

select * from finish();
rollback;
