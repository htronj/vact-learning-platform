-- T024.2: Verify published question versions, options, and private answer keys
-- are strictly immutable via triggers while draft edits and pure archive succeed.
begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(19);

do $$
begin
  perform set_config(
    'test.math_subject_id',
    (select id::text from core.subjects where code = 'math'),
    true
  );
end;
$$;

-- Create and publish V1, then spawn V2 draft via Teacher One RPCs.
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000003"}';

do $$
declare
  v_created record;
begin
  select * into v_created
  from api.save_question_draft(
    current_setting('test.math_subject_id')::uuid,
    'Immutable V1 prompt',
    array['Opt A', 'Opt B', 'Opt C', 'Opt D'],
    1,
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

reset role;
reset request.jwt.claims;

update core.questions set status = 'published' where id = current_setting('test.qid')::uuid;

do $$
begin
  perform set_config(
    'test.v1_opt1',
    (select id::text from core.question_options
     where question_version_id = current_setting('test.v1_id')::uuid and sort_order = 1),
    true
  );
  perform set_config(
    'test.v1_opt2',
    (select id::text from core.question_options
     where question_version_id = current_setting('test.v1_id')::uuid and sort_order = 2),
    true
  );
end;
$$;

set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000003"}';

do $$
declare
  v_v2 record;
begin
  select * into v_v2 from api.create_question_version(current_setting('test.qid')::uuid);
  perform set_config('test.v2_id', v_v2.question_version_id::text, true);
end;
$$;

reset role;
reset request.jwt.claims;

-- 1-4. Direct UPDATE/DELETE on published core.question_versions are rejected.
select throws_ok(
  $$update core.question_versions set content = 'Tampered V1'
    where id = current_setting('test.v1_id')::uuid$$,
  '55000',
  'published question version is immutable',
  'Direct content UPDATE on published V1 is blocked'
);

select throws_ok(
  $$update core.question_versions set version_status = 'draft'
    where id = current_setting('test.v1_id')::uuid$$,
  '55000',
  'published question version is immutable',
  'Reverting published V1 back to draft is blocked'
);

select throws_ok(
  $$update core.question_versions set version_status = 'archived', content = 'Sneaky edit'
    where id = current_setting('test.v1_id')::uuid$$,
  '55000',
  'published question version is immutable',
  'Archiving published V1 together with a content edit is blocked'
);

select throws_ok(
  $$delete from core.question_versions where id = current_setting('test.v1_id')::uuid$$,
  '55000',
  'published question version is immutable',
  'Direct DELETE on published V1 is blocked'
);

-- 5-7. Direct INSERT/UPDATE/DELETE on published core.question_options are rejected.
select throws_ok(
  $$insert into core.question_options (question_version_id, content, sort_order)
    values (current_setting('test.v1_id')::uuid, 'Injected opt', 5)$$,
  '55000',
  'published question version is immutable',
  'Direct INSERT of an option onto published V1 is blocked'
);

select throws_ok(
  $$update core.question_options set content = 'Tampered opt'
    where id = current_setting('test.v1_opt1')::uuid$$,
  '55000',
  'published question version is immutable',
  'Direct UPDATE of a published V1 option is blocked'
);

select throws_ok(
  $$delete from core.question_options where id = current_setting('test.v1_opt2')::uuid$$,
  '55000',
  'published question version is immutable',
  'Direct DELETE of a published V1 option is blocked'
);

-- 8-9. Direct UPDATE/DELETE on published private.question_answer_keys are rejected.
select throws_ok(
  $$update private.question_answer_keys
    set correct_option_id = current_setting('test.v1_opt2')::uuid
    where question_version_id = current_setting('test.v1_id')::uuid$$,
  '55000',
  'published question version is immutable',
  'Direct UPDATE of a published V1 answer key is blocked'
);

select throws_ok(
  $$delete from private.question_answer_keys
    where question_version_id = current_setting('test.v1_id')::uuid$$,
  '55000',
  'published question version is immutable',
  'Direct DELETE of a published V1 answer key is blocked'
);

-- 10-11. Direct INSERT onto published answer key and moving a draft option to published V1 are blocked.
select throws_ok(
  $$insert into private.question_answer_keys (question_version_id, correct_option_id)
    values (current_setting('test.v1_id')::uuid, current_setting('test.v1_opt2')::uuid)$$,
  '55000',
  'published question version is immutable',
  'Direct INSERT of an answer key onto published V1 is blocked'
);

select throws_ok(
  $$update core.question_options
    set question_version_id = current_setting('test.v1_id')::uuid
    where question_version_id = current_setting('test.v2_id')::uuid and sort_order = 1$$,
  '55000',
  'published question version is immutable',
  'Moving a draft option onto published V1 is blocked'
);

-- 12. V1 row, options, and answer key remain completely intact.
select ok(
  (select content = 'Immutable V1 prompt' and version_status = 'published'
   from core.question_versions where id = current_setting('test.v1_id')::uuid)
    and (select count(*) from core.question_options where question_version_id = current_setting('test.v1_id')::uuid) = 4
    and (select correct_option_id = current_setting('test.v1_opt1')::uuid
         from private.question_answer_keys where question_version_id = current_setting('test.v1_id')::uuid),
  'Published V1 content, 4 options, and answer key remain untouched after blocked mutations'
);

-- 13-14. Draft V2 remains freely editable.
select lives_ok(
  $$update core.question_versions set content = 'Updated draft V2'
    where id = current_setting('test.v2_id')::uuid$$,
  'Draft V2 content remains editable'
);

select lives_ok(
  $$update core.question_options set content = 'Draft opt A'
    where question_version_id = current_setting('test.v2_id')::uuid and sort_order = 1$$,
  'Draft V2 options remain editable'
);

-- 15-19. Pure status transition published -> archived succeeds, and archived stays immutable (no 2-step bypass).
select lives_ok(
  $$update core.question_versions set version_status = 'archived'
    where id = current_setting('test.v1_id')::uuid$$,
  'Pure published-to-archived transition without content changes is allowed'
);

select is(
  (select content from core.question_versions where id = current_setting('test.v1_id')::uuid),
  'Immutable V1 prompt',
  'Archived V1 preserves its exact original content'
);

select throws_ok(
  $$update core.question_versions set content = 'Two-step bypass', version_status = 'published'
    where id = current_setting('test.v1_id')::uuid$$,
  '55000',
  'published question version is immutable',
  'Two-step bypass (published -> archived -> edited/published) is blocked'
);

select throws_ok(
  $$delete from core.question_versions where id = current_setting('test.v1_id')::uuid$$,
  '55000',
  'published question version is immutable',
  'Deleting an archived V1 version is blocked'
);

select throws_ok(
  $$update core.question_options set content = 'Archived tamper'
    where id = current_setting('test.v1_opt1')::uuid$$,
  '55000',
  'published question version is immutable',
  'Editing an option on archived V1 is blocked'
);

select * from finish();
rollback;
