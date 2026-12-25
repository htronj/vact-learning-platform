-- T025.2: Verify versioned question group RPCs, draft-only editing, cloning
-- published stimulus into version_no + 1, immutability guards, role scoping,
-- and that old questions keep pointing to the old group version.
begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(20);

-- Ensure second Teacher and an Admin exist in this test transaction.
insert into auth.users (id, aud, role, email)
values
  ('00000000-0000-4000-8000-000000002551', 'authenticated', 'authenticated', 'vact-t25-teacher2@example.test'),
  ('00000000-0000-4000-8000-000000002552', 'authenticated', 'authenticated', 'vact-t25-admin@example.test')
on conflict (id) do nothing;

insert into core.profiles (user_id, full_name)
values
  ('00000000-0000-4000-8000-000000002551', 'T25 Teacher Two'),
  ('00000000-0000-4000-8000-000000002552', 'T25 Admin')
on conflict (user_id) do nothing;

delete from core.user_roles
where user_id in ('00000000-0000-4000-8000-000000002551', '00000000-0000-4000-8000-000000002552');
insert into core.user_roles (user_id, role_id)
select '00000000-0000-4000-8000-000000002551', id from core.roles where name = 'Teacher';
insert into core.user_roles (user_id, role_id)
select '00000000-0000-4000-8000-000000002552', id from core.roles where name = 'Admin';

-- 1. RPC grants: authenticated only, anon and service_role denied.
select ok(
  has_function_privilege('authenticated', 'api.save_question_group_draft(text, text, uuid)', 'EXECUTE')
    and not has_function_privilege('anon', 'api.save_question_group_draft(text, text, uuid)', 'EXECUTE')
    and not has_function_privilege('service_role', 'api.save_question_group_draft(text, text, uuid)', 'EXECUTE')
    and has_function_privilege('authenticated', 'api.create_question_group_version(uuid)', 'EXECUTE')
    and not has_function_privilege('anon', 'api.create_question_group_version(uuid)', 'EXECUTE')
    and not has_function_privilege('service_role', 'api.create_question_group_version(uuid)', 'EXECUTE')
    and has_function_privilege('authenticated', 'api.list_question_groups()', 'EXECUTE')
    and not has_function_privilege('anon', 'api.list_question_groups()', 'EXECUTE')
    and not has_function_privilege('service_role', 'api.list_question_groups()', 'EXECUTE')
    and has_function_privilege('authenticated', 'api.list_question_group_versions(uuid)', 'EXECUTE')
    and not has_function_privilege('anon', 'api.list_question_group_versions(uuid)', 'EXECUTE')
    and not has_function_privilege('service_role', 'api.list_question_group_versions(uuid)', 'EXECUTE'),
  'Only authenticated may execute question group RPCs'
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

-- Teacher One creates stimulus group V1 draft via RPC.
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000003"}';

do $$
declare
  v_g record;
begin
  select * into v_g
  from api.save_question_group_draft(
    'Stimulus V1: bảng số liệu năm 2025.',
    'Bảng số liệu V1',
    null
  );
  perform set_config('test.gid', v_g.group_id::text, true);
  perform set_config('test.gv1_id', v_g.group_version_id::text, true);
end;
$$;

-- 2. Blank content is rejected by RPC validation.
select throws_ok(
  $$select * from api.save_question_group_draft('   ', 'Empty', null)$$,
  '22023',
  'group content is required',
  'Blank group content is rejected'
);

-- 3. Cannot spawn V2 while V1 is still draft.
select throws_ok(
  $$select * from api.create_question_group_version(current_setting('test.gid')::uuid)$$,
  '55000',
  'a draft version already exists for this question group',
  'Cannot spawn a new group version while a draft already exists'
);

-- Attach Q1 V1 to GV1 and publish group V1 as postgres.
reset role;
reset request.jwt.claims;

insert into core.questions (id, created_by, status)
values
  ('00000000-0000-4000-8000-000000002561', '00000000-0000-4000-8000-000000000003', 'draft'),
  ('00000000-0000-4000-8000-000000002562', '00000000-0000-4000-8000-000000000003', 'draft');

insert into core.question_versions (id, question_id, version_no, version_status, subject_id, group_version_id, content)
values (
  '00000000-0000-4000-8000-000000002571',
  '00000000-0000-4000-8000-000000002561',
  1,
  'draft',
  current_setting('test.math_subject_id')::uuid,
  current_setting('test.gv1_id')::uuid,
  'Q1 pinned to stimulus V1'
);

update core.question_groups set status = 'published' where id = current_setting('test.gid')::uuid;

-- 4. Sync trigger promotes GV1 to published.
select is(
  (select version_status from core.question_group_versions where id = current_setting('test.gv1_id')::uuid),
  'published',
  'Publishing core.question_groups promotes GV1 to published'
);

-- 5-7. Student and another Teacher are denied calling group RPCs.
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000001"}';

select throws_ok(
  $$select * from api.save_question_group_draft('Nope', null, null)$$,
  '42501',
  'teacher or admin role required',
  'Student cannot create a question group'
);

select throws_ok(
  $$select * from api.list_question_groups()$$,
  '42501',
  'teacher or admin role required',
  'Student cannot list authoring question groups'
);

reset role;
reset request.jwt.claims;
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000002551"}';

select throws_ok(
  $$select * from api.create_question_group_version(current_setting('test.gid')::uuid)$$,
  '42501',
  'cannot version another teacher question group',
  'Another teacher cannot spawn a version for Teacher One group'
);

-- 8. Teacher One cannot directly overwrite published GV1.
reset role;
reset request.jwt.claims;
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000003"}';

select throws_ok(
  $$select * from api.save_question_group_draft('Overwrite', 'Bad', current_setting('test.gid')::uuid)$$,
  '55000',
  'only draft question groups can be edited directly',
  'Cannot directly edit a published question group'
);

-- 9-11. Teacher One spawns GV2 from published GV1 and edits GV2 only.
do $$
declare
  v_g2 record;
begin
  select * into v_g2 from api.create_question_group_version(current_setting('test.gid')::uuid);
  perform set_config('test.gv2_id', v_g2.group_version_id::text, true);
  perform set_config('test.gv2_meta', v_g2.version_no::text || ':' || v_g2.version_status, true);
end;
$$;

select is(current_setting('test.gv2_meta'), '2:draft', 'New group version increments to 2 in draft status');

select throws_ok(
  $$select * from api.create_question_group_version(current_setting('test.gid')::uuid)$$,
  '55000',
  'a draft version already exists for this question group',
  'Duplicate draft group version creation is blocked'
);

select lives_ok(
  $$select * from api.save_question_group_draft(
    'Stimulus V2: bảng số liệu cập nhật năm 2026.',
    'Bảng số liệu V2',
    current_setting('test.gid')::uuid
  )$$,
  'Owner teacher can revise draft GV2 via api.save_question_group_draft'
);

-- 12-13. Critical invariant: Q1 V1 still points to untouched GV1 stimulus!
reset role;
reset request.jwt.claims;

select is(
  (select group_version_id::text
   from core.question_versions
   where id = '00000000-0000-4000-8000-000000002571'),
  current_setting('test.gv1_id'),
  'Old question Q1 V1 still points to old stimulus version GV1'
);

select is(
  (select title || '|' || content
   from core.question_group_versions
   where id = current_setting('test.gv1_id')::uuid),
  'Bảng số liệu V1|Stimulus V1: bảng số liệu năm 2025.',
  'Published GV1 title and content remain untouched after GV2 edit'
);

-- 14-17. Publish GV2, archive GV1, verify immutability and no 2-step bypass.
select lives_ok(
  $$update core.question_group_versions set version_status = 'published'
      where id = current_setting('test.gv2_id')::uuid;
    update core.question_group_versions set version_status = 'archived'
      where id = current_setting('test.gv1_id')::uuid;$$,
  'Pure GV2 publish and GV1 archive transitions succeed'
);

select throws_ok(
  $$update core.question_group_versions set content = 'Tampered GV2'
    where id = current_setting('test.gv2_id')::uuid$$,
  '55000',
  'published question group version is immutable',
  'Direct UPDATE on published GV2 is blocked'
);

select throws_ok(
  $$update core.question_group_versions set content = 'Bypass', version_status = 'published'
    where id = current_setting('test.gv1_id')::uuid$$,
  '55000',
  'published question group version is immutable',
  'Two-step bypass on archived GV1 is blocked'
);

select throws_ok(
  $$delete from core.question_group_versions where id = current_setting('test.gv1_id')::uuid$$,
  '55000',
  'published question group version is immutable',
  'Direct DELETE on archived GV1 is blocked'
);

-- Attach Q2 V1 to GV2 to verify per-version question_count.
insert into core.question_versions (id, question_id, version_no, version_status, subject_id, group_version_id, content)
values (
  '00000000-0000-4000-8000-000000002572',
  '00000000-0000-4000-8000-000000002562',
  1,
  'draft',
  current_setting('test.math_subject_id')::uuid,
  current_setting('test.gv2_id')::uuid,
  'Q2 attached to stimulus V2'
);

-- 18-20. Listing RPCs expose GV2 and GV1 independently; Admin sees Teacher One's group.
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000003"}';

select is(
  (select count(*)::integer from api.list_question_groups()),
  1,
  'Teacher One lists their own stimulus group'
);

select ok(
  exists (
    select 1
    from api.list_question_group_versions(current_setting('test.gid')::uuid)
    where version_no = 2
      and version_status = 'published'
      and title = 'Bảng số liệu V2'
      and question_count = 1
  )
    and exists (
      select 1
      from api.list_question_group_versions(current_setting('test.gid')::uuid)
      where version_no = 1
        and version_status = 'archived'
        and title = 'Bảng số liệu V1'
        and question_count = 1
    ),
  'Version history RPC preserves GV1 and GV2 contents, statuses, and per-version question counts'
);

reset role;
reset request.jwt.claims;
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000002552"}';

select is(
  (select count(*)::integer from api.list_question_group_versions(current_setting('test.gid')::uuid)),
  2,
  'Admin can inspect all versions of Teacher One stimulus group'
);

reset role;
reset request.jwt.claims;

select * from finish();
rollback;
