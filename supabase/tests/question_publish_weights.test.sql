-- T029.2 (🔒): Verify exact topic weight validation (SUM(weight) = 1.0000),
-- single primary topic, subject consistency, scoring_rule_version allowlist,
-- cloning of question_topics on version creation, immutability after publish,
-- and least-privilege grants for question_draft_writer.
begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(16);

-- 1. Least-privilege column grants for question_draft_writer on topic tables.
select ok(
  has_column_privilege('question_draft_writer', 'core.question_topics', 'weight', 'SELECT')
    and has_column_privilege('question_draft_writer', 'core.question_topics', 'weight', 'INSERT')
    and not has_column_privilege('question_draft_writer', 'core.question_topics', 'weight', 'UPDATE')
    and not has_table_privilege('question_draft_writer', 'core.question_topics', 'DELETE')
    and has_column_privilege('question_draft_writer', 'core.topics', 'subject_id', 'SELECT')
    and not has_table_privilege('question_draft_writer', 'core.topics', 'INSERT')
    and not has_column_privilege('question_draft_writer', 'core.topics', 'subject_id', 'UPDATE')
    and not has_table_privilege('question_draft_writer', 'core.topics', 'DELETE'),
  'question_draft_writer has minimal SELECT/INSERT on question_topics and SELECT on topics'
);

do $$
begin
  perform set_config(
    'test.math_subject_id',
    (select id::text from core.subjects where code = 'math'),
    true
  );
  perform set_config(
    'test.vi_subject_id',
    (select id::text from core.subjects where code = 'vi'),
    true
  );
end;
$$;

insert into core.topics (id, subject_id, name, sort_order)
values
  ('00000000-0000-4000-8000-000000002921', current_setting('test.math_subject_id')::uuid, 'T29.2 Math A', 101),
  ('00000000-0000-4000-8000-000000002922', current_setting('test.math_subject_id')::uuid, 'T29.2 Math B', 102),
  ('00000000-0000-4000-8000-000000002923', current_setting('test.math_subject_id')::uuid, 'T29.2 Math C', 103),
  ('00000000-0000-4000-8000-000000002924', current_setting('test.vi_subject_id')::uuid, 'T29.2 Vietnamese', 101);

set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000003"}';

do $$
declare
  v_row record;
begin
  select * into v_row from api.save_question_draft(
    current_setting('test.math_subject_id')::uuid, 'No topics draft', array['A', 'B'], 1
  );
  perform set_config('test.q_no_topic', v_row.question_id::text, true);
  perform set_config('test.q_no_topic_v1', v_row.question_version_id::text, true);

  select * into v_row from api.save_question_draft(
    current_setting('test.math_subject_id')::uuid, 'Weight 0.9 single draft', array['A', 'B'], 1
  );
  perform set_config('test.q_w09_single', v_row.question_id::text, true);
  perform set_config('test.q_w09_single_v1', v_row.question_version_id::text, true);

  select * into v_row from api.save_question_draft(
    current_setting('test.math_subject_id')::uuid, 'Weight 0.9 split draft', array['A', 'B'], 1
  );
  perform set_config('test.q_w09_split', v_row.question_id::text, true);
  perform set_config('test.q_w09_split_v1', v_row.question_version_id::text, true);

  select * into v_row from api.save_question_draft(
    current_setting('test.math_subject_id')::uuid, 'Weight 1.1 draft', array['A', 'B'], 1
  );
  perform set_config('test.q_w11', v_row.question_id::text, true);
  perform set_config('test.q_w11_v1', v_row.question_version_id::text, true);

  select * into v_row from api.save_question_draft(
    current_setting('test.math_subject_id')::uuid, 'No primary topic draft', array['A', 'B'], 1
  );
  perform set_config('test.q_no_primary', v_row.question_id::text, true);
  perform set_config('test.q_no_primary_v1', v_row.question_version_id::text, true);

  select * into v_row from api.save_question_draft(
    current_setting('test.math_subject_id')::uuid, 'Cross-subject topic draft', array['A', 'B'], 1
  );
  perform set_config('test.q_cross_subj', v_row.question_id::text, true);
  perform set_config('test.q_cross_subj_v1', v_row.question_version_id::text, true);

  select * into v_row from api.save_question_draft(
    current_setting('test.math_subject_id')::uuid, 'Invalid scoring rule draft', array['A', 'B'], 1,
    null, null, null, null, null, 'v99'
  );
  perform set_config('test.q_bad_rule', v_row.question_id::text, true);
  perform set_config('test.q_bad_rule_v1', v_row.question_version_id::text, true);

  select * into v_row from api.save_question_draft(
    current_setting('test.math_subject_id')::uuid, 'Valid exact 3-topic draft', array['A', 'B', 'C', 'D'], 2
  );
  perform set_config('test.q_valid3', v_row.question_id::text, true);
  perform set_config('test.q_valid3_v1', v_row.question_version_id::text, true);
end;
$$;

reset role;
reset request.jwt.claims;

insert into core.question_topics (question_version_id, topic_id, weight, is_primary)
values
  -- 0.9 single
  (current_setting('test.q_w09_single_v1')::uuid, '00000000-0000-4000-8000-000000002921', 0.9000, true),
  -- 0.5 + 0.4 = 0.9
  (current_setting('test.q_w09_split_v1')::uuid, '00000000-0000-4000-8000-000000002921', 0.5000, true),
  (current_setting('test.q_w09_split_v1')::uuid, '00000000-0000-4000-8000-000000002922', 0.4000, false),
  -- 0.7 + 0.4 = 1.1
  (current_setting('test.q_w11_v1')::uuid, '00000000-0000-4000-8000-000000002921', 0.7000, true),
  (current_setting('test.q_w11_v1')::uuid, '00000000-0000-4000-8000-000000002922', 0.4000, false),
  -- sum = 1.0 but no primary
  (current_setting('test.q_no_primary_v1')::uuid, '00000000-0000-4000-8000-000000002921', 0.6000, false),
  (current_setting('test.q_no_primary_v1')::uuid, '00000000-0000-4000-8000-000000002922', 0.4000, false),
  -- cross-subject topic
  (current_setting('test.q_cross_subj_v1')::uuid, '00000000-0000-4000-8000-000000002924', 1.0000, true),
  -- bad scoring rule (valid weights)
  (current_setting('test.q_bad_rule_v1')::uuid, '00000000-0000-4000-8000-000000002921', 1.0000, true),
  -- valid exact sum 0.3333 + 0.3333 + 0.3334 = 1.0000
  (current_setting('test.q_valid3_v1')::uuid, '00000000-0000-4000-8000-000000002921', 0.3333, true),
  (current_setting('test.q_valid3_v1')::uuid, '00000000-0000-4000-8000-000000002922', 0.3333, false),
  (current_setting('test.q_valid3_v1')::uuid, '00000000-0000-4000-8000-000000002923', 0.3334, false);

set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000003"}';

-- 2. Missing topics rejected.
select throws_ok(
  $$select * from api.publish_question(current_setting('test.q_no_topic')::uuid)$$,
  '55000',
  'question version must have at least one topic',
  'Draft without any topic assignment cannot be published'
);

-- 3. Single topic weight 0.9 rejected.
select throws_ok(
  $$select * from api.publish_question(current_setting('test.q_w09_single')::uuid)$$,
  '55000',
  'question topic weights must sum to 1',
  'Single topic weight 0.9 is rejected'
);

-- 4. Split topics summing to 0.9 rejected.
select throws_ok(
  $$select * from api.publish_question(current_setting('test.q_w09_split')::uuid)$$,
  '55000',
  'question topic weights must sum to 1',
  'Topic weights 0.5 + 0.4 = 0.9 are rejected'
);

-- 5. Split topics summing to 1.1 rejected.
select throws_ok(
  $$select * from api.publish_question(current_setting('test.q_w11')::uuid)$$,
  '55000',
  'question topic weights must sum to 1',
  'Topic weights 0.7 + 0.4 = 1.1 are rejected'
);

-- 6. Missing primary topic rejected even when sum is 1.0.
select throws_ok(
  $$select * from api.publish_question(current_setting('test.q_no_primary')::uuid)$$,
  '55000',
  'question version must have exactly one primary topic',
  'Draft with zero primary topics cannot be published'
);

-- 7. Cross-subject topic rejected.
select throws_ok(
  $$select * from api.publish_question(current_setting('test.q_cross_subj')::uuid)$$,
  '55000',
  'question topic must belong to question subject',
  'Topic from another subject cannot be published with the question'
);

-- 8. Invalid scoring rule version rejected.
select throws_ok(
  $$select * from api.publish_question(current_setting('test.q_bad_rule')::uuid)$$,
  '55000',
  'invalid scoring rule version',
  'Unsupported scoring_rule_version is rejected'
);

-- 9. Valid exact numeric sum 0.3333 + 0.3333 + 0.3334 = 1.0000 publishes cleanly.
select results_eq(
  $$select version_no, version_status, question_status
    from api.publish_question(current_setting('test.q_valid3')::uuid)$$,
  $$values (1, 'published'::text, 'published'::text)$$,
  'Exact 3-topic weights summing to 1.0000 publish cleanly'
);

-- 10. Rejected 0.9 and bad-rule drafts stayed draft in both tables.
reset role;
reset request.jwt.claims;
select is(
  (
    select string_agg(q.status || '/' || qv.version_status, ',' order by q.id)
    from core.questions as q
    join core.question_versions as qv on qv.question_id = q.id
    where q.id in (
      current_setting('test.q_w09_single')::uuid,
      current_setting('test.q_bad_rule')::uuid
    )
  ),
  'draft/draft,draft/draft',
  'Rejected weight and scoring-rule drafts remain draft in both tables'
);

-- 11. Updating published topic weights is blocked.
select throws_ok(
  $$update core.question_topics set weight = 0.5000
    where question_version_id = current_setting('test.q_valid3_v1')::uuid
      and topic_id = '00000000-0000-4000-8000-000000002921'$$,
  '55000',
  'published question version is immutable',
  'Topic weights on published version are immutable (UPDATE)'
);

-- 12. Deleting published topic assignment is blocked.
select throws_ok(
  $$delete from core.question_topics
    where question_version_id = current_setting('test.q_valid3_v1')::uuid
      and topic_id = '00000000-0000-4000-8000-000000002923'$$,
  '55000',
  'published question version is immutable',
  'Topic weights on published version are immutable (DELETE)'
);

-- 13. Updating scoring_rule_version on published answer key is blocked.
select throws_ok(
  $$update private.question_answer_keys set scoring_rule_version = 'v2'
    where question_version_id = current_setting('test.q_valid3_v1')::uuid$$,
  '55000',
  'published question version is immutable',
  'scoring_rule_version on published answer key is immutable'
);

-- 14. Cloning V2 copies all 3 question_topics rows with exact weights and primary flag.
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000003"}';
do $$
declare
  v_v2 record;
begin
  select * into v_v2 from api.create_question_version(current_setting('test.q_valid3')::uuid);
  perform set_config('test.q_valid3_v2', v_v2.question_version_id::text, true);
end;
$$;

reset role;
reset request.jwt.claims;
select is(
  (
    select string_agg(topic_id::text || ':' || weight::text || ':' || is_primary::text, ',' order by topic_id)
    from core.question_topics
    where question_version_id = current_setting('test.q_valid3_v2')::uuid
  ),
  (
    select string_agg(topic_id::text || ':' || weight::text || ':' || is_primary::text, ',' order by topic_id)
    from core.question_topics
    where question_version_id = current_setting('test.q_valid3_v1')::uuid
  ),
  'create_question_version clones exact topic weights and primary flag to V2'
);

-- 15. Cloned V2 publishes cleanly using its cloned topic weights.
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000003"}';
select results_eq(
  $$select version_no, version_status, question_status
    from api.publish_question(current_setting('test.q_valid3')::uuid)$$,
  $$values (2, 'published'::text, 'published'::text)$$,
  'Cloned V2 draft publishes cleanly with preserved topic weights'
);

-- 16. API functions remain owned by question_draft_writer.
reset role;
reset request.jwt.claims;
select ok(
  (select pg_catalog.pg_get_userbyid(p.proowner)
   from pg_catalog.pg_proc as p
   join pg_catalog.pg_namespace as n on n.oid = p.pronamespace
   where n.nspname = 'api' and p.proname = 'publish_question') = 'question_draft_writer'
  and (select pg_catalog.pg_get_userbyid(p.proowner)
   from pg_catalog.pg_proc as p
   join pg_catalog.pg_namespace as n on n.oid = p.pronamespace
   where n.nspname = 'api' and p.proname = 'create_question_version') = 'question_draft_writer',
  'Both publish_question and create_question_version remain owned by question_draft_writer'
);

select * from finish();
rollback;
