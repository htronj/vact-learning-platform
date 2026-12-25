-- T029.5 (parent T029 🔒): Acceptance matrix for question publishing — valid draft,
-- missing answer key, cross-version answer key FK guard, invalid topic weight
-- sums (0.9999, 1.0001, 0.8000, 1.2000), double publish on V1 and V2, and
-- unauthorized callers (Student and other Teacher).
begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(20);

insert into auth.users (id, aud, role, email)
values
  ('00000000-0000-4000-8000-000000002951', 'authenticated', 'authenticated', 'vact-t295-teacher2@example.test')
on conflict (id) do nothing;

insert into core.profiles (user_id, full_name)
values
  ('00000000-0000-4000-8000-000000002951', 'T29.5 Teacher Two')
on conflict (user_id) do nothing;

delete from core.user_roles
where user_id = '00000000-0000-4000-8000-000000002951';
insert into core.user_roles (user_id, role_id)
select '00000000-0000-4000-8000-000000002951', id from core.roles where name = 'Teacher';

do $$
begin
  perform set_config(
    'test.math_subject_id',
    (select id::text from core.subjects where code = 'math'),
    true
  );
end;
$$;

insert into core.topics (id, subject_id, name, sort_order)
values
  ('00000000-0000-4000-8000-000000002952', current_setting('test.math_subject_id')::uuid, 'T29.5 Math Primary', 120),
  ('00000000-0000-4000-8000-000000002953', current_setting('test.math_subject_id')::uuid, 'T29.5 Math Secondary', 121);

set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000003"}';

do $$
declare
  v_row record;
begin
  select * into v_row from api.save_question_draft(
    current_setting('test.math_subject_id')::uuid,
    'T29.5 valid question',
    array['A', 'B', 'C', 'D'],
    2,
    null,
    'medium',
    'Valid explanation',
    'Valid hint',
    60,
    'v1'
  );
  perform set_config('test.q_valid', v_row.question_id::text, true);
  perform set_config('test.q_valid_v1', v_row.question_version_id::text, true);

  select * into v_row from api.save_question_draft(
    current_setting('test.math_subject_id')::uuid,
    'T29.5 missing key question',
    array['A', 'B', 'C', 'D'],
    1
  );
  perform set_config('test.q_missing_key', v_row.question_id::text, true);
  perform set_config('test.q_missing_key_v1', v_row.question_version_id::text, true);

  select * into v_row from api.save_question_draft(
    current_setting('test.math_subject_id')::uuid,
    'T29.5 weight 0.9999 question',
    array['A', 'B'],
    1
  );
  perform set_config('test.q_w09999', v_row.question_id::text, true);
  perform set_config('test.q_w09999_v1', v_row.question_version_id::text, true);

  select * into v_row from api.save_question_draft(
    current_setting('test.math_subject_id')::uuid,
    'T29.5 weight 1.0001 question',
    array['A', 'B'],
    1
  );
  perform set_config('test.q_w10001', v_row.question_id::text, true);
  perform set_config('test.q_w10001_v1', v_row.question_version_id::text, true);

  select * into v_row from api.save_question_draft(
    current_setting('test.math_subject_id')::uuid,
    'T29.5 weight 0.8 question',
    array['A', 'B'],
    1
  );
  perform set_config('test.q_w08', v_row.question_id::text, true);
  perform set_config('test.q_w08_v1', v_row.question_version_id::text, true);

  select * into v_row from api.save_question_draft(
    current_setting('test.math_subject_id')::uuid,
    'T29.5 weight 1.2 question',
    array['A', 'B'],
    1
  );
  perform set_config('test.q_w12', v_row.question_id::text, true);
  perform set_config('test.q_w12_v1', v_row.question_version_id::text, true);
end;
$$;

reset role;
reset request.jwt.claims;

insert into core.question_topics (question_version_id, topic_id, weight, is_primary)
values
  -- Valid: 0.6000 + 0.4000 = 1.0000
  (current_setting('test.q_valid_v1')::uuid, '00000000-0000-4000-8000-000000002952', 0.6000, true),
  (current_setting('test.q_valid_v1')::uuid, '00000000-0000-4000-8000-000000002953', 0.4000, false),
  -- Missing key has valid weight 1.0000 so failure is isolated to missing key.
  (current_setting('test.q_missing_key_v1')::uuid, '00000000-0000-4000-8000-000000002952', 1.0000, true),
  -- 0.9999 (below 1 by 0.0001)
  (current_setting('test.q_w09999_v1')::uuid, '00000000-0000-4000-8000-000000002952', 0.9999, true),
  -- 1.0001 (above 1 by 0.0001)
  (current_setting('test.q_w10001_v1')::uuid, '00000000-0000-4000-8000-000000002952', 0.6001, true),
  (current_setting('test.q_w10001_v1')::uuid, '00000000-0000-4000-8000-000000002953', 0.4000, false),
  -- 0.5000 + 0.3000 = 0.8000
  (current_setting('test.q_w08_v1')::uuid, '00000000-0000-4000-8000-000000002952', 0.5000, true),
  (current_setting('test.q_w08_v1')::uuid, '00000000-0000-4000-8000-000000002953', 0.3000, false),
  -- 0.7000 + 0.5000 = 1.2000
  (current_setting('test.q_w12_v1')::uuid, '00000000-0000-4000-8000-000000002952', 0.7000, true),
  (current_setting('test.q_w12_v1')::uuid, '00000000-0000-4000-8000-000000002953', 0.5000, false);

delete from private.question_answer_keys
where question_version_id = current_setting('test.q_missing_key_v1')::uuid;

-- 1. Cross-version answer key is blocked by composite FK constraint.
select throws_ok(
  $$insert into private.question_answer_keys (question_version_id, correct_option_id, scoring_rule_version)
    values (
      current_setting('test.q_missing_key_v1')::uuid,
      (select id from core.question_options
       where question_version_id = current_setting('test.q_valid_v1')::uuid
         and sort_order = 1),
      'v1'
    )$$,
  '23503',
  null,
  'Composite FK blocks assigning an option from another question version as answer key'
);

-- 2. Student cannot publish valid draft.
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000001"}';
select throws_ok(
  $$select * from api.publish_question(current_setting('test.q_valid')::uuid)$$,
  '42501',
  'teacher or admin role required',
  'Student cannot publish a valid question draft'
);

-- 3. Other Teacher cannot publish owner draft.
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000002951"}';
select throws_ok(
  $$select * from api.publish_question(current_setting('test.q_valid')::uuid)$$,
  '42501',
  'cannot publish another teacher question',
  'Another Teacher cannot publish another teacher draft'
);

-- 4. Valid draft remains draft after unauthorized attempts.
reset role;
reset request.jwt.claims;
select is(
  (
    select q.status || '/' || qv.version_status
    from core.questions as q
    join core.question_versions as qv on qv.id = current_setting('test.q_valid_v1')::uuid
    where q.id = current_setting('test.q_valid')::uuid
  ),
  'draft/draft',
  'Valid draft stays draft/draft after unauthorized publish attempts'
);

set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000003"}';

-- 5. Missing answer key rejected.
select throws_ok(
  $$select * from api.publish_question(current_setting('test.q_missing_key')::uuid)$$,
  '55000',
  'question version is missing answer key',
  'Draft missing answer key is rejected even with valid topic weights'
);

-- 6. Weight sum 0.9999 rejected.
select throws_ok(
  $$select * from api.publish_question(current_setting('test.q_w09999')::uuid)$$,
  '55000',
  'question topic weights must sum to 1',
  'Topic weight sum 0.9999 is rejected'
);

-- 7. Weight sum 1.0001 rejected.
select throws_ok(
  $$select * from api.publish_question(current_setting('test.q_w10001')::uuid)$$,
  '55000',
  'question topic weights must sum to 1',
  'Topic weight sum 1.0001 is rejected'
);

-- 8. Weight sum 0.8000 rejected.
select throws_ok(
  $$select * from api.publish_question(current_setting('test.q_w08')::uuid)$$,
  '55000',
  'question topic weights must sum to 1',
  'Topic weight sum 0.5000 + 0.3000 = 0.8000 is rejected'
);

-- 9. Weight sum 1.2000 rejected.
select throws_ok(
  $$select * from api.publish_question(current_setting('test.q_w12')::uuid)$$,
  '55000',
  'question topic weights must sum to 1',
  'Topic weight sum 0.7000 + 0.5000 = 1.2000 is rejected'
);

-- 10-14. All rejected drafts remain draft/draft in both tables.
reset role;
reset request.jwt.claims;
select is(
  (
    select q.status || '/' || qv.version_status
    from core.questions as q
    join core.question_versions as qv on qv.id = current_setting('test.q_missing_key_v1')::uuid
    where q.id = current_setting('test.q_missing_key')::uuid
  ),
  'draft/draft',
  'Rejected missing-key question remains draft/draft'
);
select is(
  (
    select q.status || '/' || qv.version_status
    from core.questions as q
    join core.question_versions as qv on qv.id = current_setting('test.q_w09999_v1')::uuid
    where q.id = current_setting('test.q_w09999')::uuid
  ),
  'draft/draft',
  'Rejected weight-0.9999 question remains draft/draft'
);
select is(
  (
    select q.status || '/' || qv.version_status
    from core.questions as q
    join core.question_versions as qv on qv.id = current_setting('test.q_w10001_v1')::uuid
    where q.id = current_setting('test.q_w10001')::uuid
  ),
  'draft/draft',
  'Rejected weight-1.0001 question remains draft/draft'
);
select is(
  (
    select q.status || '/' || qv.version_status
    from core.questions as q
    join core.question_versions as qv on qv.id = current_setting('test.q_w08_v1')::uuid
    where q.id = current_setting('test.q_w08')::uuid
  ),
  'draft/draft',
  'Rejected weight-0.8000 question remains draft/draft'
);
select is(
  (
    select q.status || '/' || qv.version_status
    from core.questions as q
    join core.question_versions as qv on qv.id = current_setting('test.q_w12_v1')::uuid
    where q.id = current_setting('test.q_w12')::uuid
  ),
  'draft/draft',
  'Rejected weight-1.2000 question remains draft/draft'
);

-- 15. Valid V1 (0.6000 + 0.4000 = 1.0000) publishes cleanly.
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000003"}';
select results_eq(
  $$select question_id, question_version_id, version_no, version_status, question_status
    from api.publish_question(current_setting('test.q_valid')::uuid)$$,
  $$values (
    current_setting('test.q_valid')::uuid,
    current_setting('test.q_valid_v1')::uuid,
    1,
    'published'::text,
    'published'::text
  )$$,
  'Valid V1 draft with exact weights 0.6000 + 0.4000 publishes cleanly'
);

-- 16. Double publish immediately after V1 fails.
select throws_ok(
  $$select * from api.publish_question(current_setting('test.q_valid')::uuid)$$,
  '55000',
  'no draft version to publish',
  'Publishing V1 a second time is rejected'
);

-- 17. Version count stays 1 and both question and V1 remain published after rejected double publish.
reset role;
reset request.jwt.claims;
select is(
  (
    select q.status || '|' || count(*)::integer || ':' || string_agg(qv.version_no::text || ':' || qv.version_status, ',' order by qv.version_no)
    from core.questions as q
    join core.question_versions as qv on qv.question_id = q.id
    where q.id = current_setting('test.q_valid')::uuid
    group by q.status
  ),
  'published|1:1:published',
  'Rejected double publish keeps question published, version count at 1, and V1 published'
);

-- 18. Create V2 draft and publish it cleanly.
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
  $$select question_id, question_version_id, version_no, version_status, question_status
    from api.publish_question(current_setting('test.q_valid')::uuid)$$,
  $$values (
    current_setting('test.q_valid')::uuid,
    current_setting('test.q_valid_v2')::uuid,
    2,
    'published'::text,
    'published'::text
  )$$,
  'V2 draft created from V1 publishes cleanly'
);

-- 19. Double publish immediately after V2 fails.
select throws_ok(
  $$select * from api.publish_question(current_setting('test.q_valid')::uuid)$$,
  '55000',
  'no draft version to publish',
  'Publishing V2 a second time is rejected'
);

-- 20. Question, V1, and V2 all stay published with count 2.
reset role;
reset request.jwt.claims;
select is(
  (
    select q.status || '|' || count(*)::integer || ':' || string_agg(qv.version_no::text || ':' || qv.version_status, ',' order by qv.version_no)
    from core.questions as q
    join core.question_versions as qv on qv.question_id = q.id
    where q.id = current_setting('test.q_valid')::uuid
    group by q.status
  ),
  'published|2:1:published,2:published',
  'Question, V1, and V2 all remain published after double-publish rejection on V2'
);

select * from finish();
rollback;
