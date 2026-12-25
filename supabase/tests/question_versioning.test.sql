-- T024.1 (🔒): Verify atomic version cloning (version_no + 1), option & private
-- answer key isolation, draft-only edits, duplicate draft guard, and role scoping.
begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(17);

-- Ensure second Teacher and an Admin exist in this test transaction.
insert into auth.users (id, aud, role, email)
values
  ('00000000-0000-4000-8000-000000002401', 'authenticated', 'authenticated', 'vact-t24-teacher2@example.test'),
  ('00000000-0000-4000-8000-000000002402', 'authenticated', 'authenticated', 'vact-t24-admin@example.test')
on conflict (id) do nothing;

insert into core.profiles (user_id, full_name)
values
  ('00000000-0000-4000-8000-000000002401', 'T24 Teacher Two'),
  ('00000000-0000-4000-8000-000000002402', 'T24 Admin')
on conflict (user_id) do nothing;

delete from core.user_roles
where user_id in ('00000000-0000-4000-8000-000000002401', '00000000-0000-4000-8000-000000002402');
insert into core.user_roles (user_id, role_id)
select '00000000-0000-4000-8000-000000002401', id from core.roles where name = 'Teacher';
insert into core.user_roles (user_id, role_id)
select '00000000-0000-4000-8000-000000002402', id from core.roles where name = 'Admin';

-- 1-2. RPC grants: authenticated only, anon and service_role denied.
select ok(
  has_function_privilege('authenticated', 'api.create_question_version(uuid)', 'EXECUTE')
    and not has_function_privilege('anon', 'api.create_question_version(uuid)', 'EXECUTE')
    and not has_function_privilege('service_role', 'api.create_question_version(uuid)', 'EXECUTE')
    and has_function_privilege('authenticated', 'api.list_question_versions(uuid)', 'EXECUTE')
    and not has_function_privilege('anon', 'api.list_question_versions(uuid)', 'EXECUTE')
    and not has_function_privilege('service_role', 'api.list_question_versions(uuid)', 'EXECUTE'),
  'Only authenticated may execute question versioning RPCs'
);

-- Seed V1 draft via Teacher One RPC.
do $$
begin
  perform set_config(
    'test.math_subject_id',
    (select id::text from core.subjects where code = 'math'),
    true
  );
end;
$$;

set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000003"}';

do $$
declare
  v_created record;
begin
  select * into v_created
  from api.save_question_draft(
    current_setting('test.math_subject_id')::uuid,
    'V1 content: $2 + 2 = ?$',
    array['$2$', '$3$', '$4$', '$5$'],
    3,
    null,
    'easy',
    'V1 explanation',
    'V1 hint',
    45,
    'v1'
  );
  perform set_config('test.qid', v_created.question_id::text, true);
  perform set_config('test.v1_id', v_created.question_version_id::text, true);
end;
$$;

-- 2. Cannot spawn V2 while V1 is still draft.
select throws_ok(
  $$select * from api.create_question_version(current_setting('test.qid')::uuid)$$,
  '55000',
  'a draft version already exists for this question',
  'Cannot spawn a new version while a draft version already exists'
);

-- Publish V1 directly as postgres (sync trigger sets V1 version_status = published).
reset role;
reset request.jwt.claims;
update core.questions set status = 'published' where id = current_setting('test.qid')::uuid;

select is(
  (select version_status from core.question_versions where id = current_setting('test.v1_id')::uuid),
  'published',
  'Publishing core.questions synchronizes V1 version_status to published'
);

-- 4-5. Student and other Teacher are denied creating/listing versions.
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000001"}';

select throws_ok(
  $$select * from api.create_question_version(current_setting('test.qid')::uuid)$$,
  '42501',
  'teacher or admin role required',
  'Student cannot call api.create_question_version'
);

select throws_ok(
  $$select * from api.list_question_versions(current_setting('test.qid')::uuid)$$,
  '42501',
  'teacher or admin role required',
  'Student cannot call api.list_question_versions'
);

reset role;
reset request.jwt.claims;
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000002401"}';

select throws_ok(
  $$select * from api.create_question_version(current_setting('test.qid')::uuid)$$,
  '42501',
  'cannot version another teacher question',
  'Another teacher cannot spawn a version for Teacher One question'
);

select throws_ok(
  $$select * from api.list_question_versions(current_setting('test.qid')::uuid)$$,
  '42501',
  'cannot view another teacher question versions',
  'Another teacher cannot list Teacher One question versions'
);

-- 8-12. Owner Teacher spawns V2 atomically from published V1.
reset role;
reset request.jwt.claims;
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000003"}';

do $$
declare
  v_v2 record;
begin
  select * into v_v2
  from api.create_question_version(current_setting('test.qid')::uuid);
  perform set_config('test.v2_id', v_v2.question_version_id::text, true);
  perform set_config('test.v2_no', v_v2.version_no::text, true);
  perform set_config('test.v2_status', v_v2.version_status, true);
end;
$$;

select is(current_setting('test.v2_no')::integer, 2, 'New version increments version_no to 2');
select is(current_setting('test.v2_status'), 'draft', 'New version starts in draft status');

select throws_ok(
  $$select * from api.create_question_version(current_setting('test.qid')::uuid)$$,
  '55000',
  'a draft version already exists for this question',
  'Duplicate draft creation is rejected while V2 draft is open'
);

reset role;
reset request.jwt.claims;

select ok(
  (select count(*) from core.question_options where question_version_id = current_setting('test.v2_id')::uuid) = 4
    and not exists (
      select 1
      from core.question_options as v2
      join core.question_options as v1 on v1.id = v2.id
      where v2.question_version_id = current_setting('test.v2_id')::uuid
        and v1.question_version_id = current_setting('test.v1_id')::uuid
    ),
  'V2 clones all 4 options with brand-new option IDs'
);

select ok(
  exists (
    select 1
    from private.question_answer_keys as ak
    join core.question_options as qo
      on qo.id = ak.correct_option_id
     and qo.question_version_id = ak.question_version_id
    where ak.question_version_id = current_setting('test.v2_id')::uuid
      and qo.sort_order = 3
      and ak.scoring_rule_version = 'v1'
  ),
  'V2 private answer key points to the cloned V2 option with matching sort_order and scoring rule'
);

-- 13-15. Editing V2 via save_question_draft updates V2 only; V1 stays intact.
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000003"}';

select lives_ok(
  $$select * from api.save_question_draft(
    current_setting('test.math_subject_id')::uuid,
    'V2 edited content: $3 + 3 = ?$',
    array['$5$', '$6$', '$7$', '$8$'],
    2,
    current_setting('test.qid')::uuid,
    'medium',
    'V2 explanation',
    'V2 hint',
    60,
    'v2'
  )$$,
  'Owner teacher can edit the open V2 draft via api.save_question_draft'
);

select is(
  (select count(*)::integer from api.list_question_versions(current_setting('test.qid')::uuid)),
  2,
  'api.list_question_versions returns both V2 and V1'
);

select ok(
  (select content = 'V2 edited content: $3 + 3 = ?$' and correct_option_index = 2 and version_status = 'draft'
   from api.list_question_versions(current_setting('test.qid')::uuid)
   where version_no = 2)
    and (select content = 'V1 content: $2 + 2 = ?$' and correct_option_index = 3 and version_status = 'published'
         from api.list_question_versions(current_setting('test.qid')::uuid)
         where version_no = 1),
  'Editing V2 leaves published V1 content, options, and answer key completely unchanged'
);

-- 16-17. Admin can inspect versions; unique(question_id, version_no) enforced.
reset role;
reset request.jwt.claims;
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000002402"}';

select is(
  (select count(*)::integer from api.list_question_versions(current_setting('test.qid')::uuid)),
  2,
  'Admin can list all versions of a teacher question'
);

reset role;
reset request.jwt.claims;

select throws_ok(
  $$insert into core.question_versions (question_id, version_no, version_status, subject_id, content)
    values (current_setting('test.qid')::uuid, 2, 'archived', current_setting('test.math_subject_id')::uuid, 'Duplicate')$$,
  '23505',
  null,
  'UNIQUE(question_id, version_no) prevents duplicate version numbers'
);

select * from finish();
rollback;
