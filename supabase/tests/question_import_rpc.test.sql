-- T028.4 (🔒): Verify atomic `api.import_question_drafts` RPC, import job
-- tracking (`core.content_import_jobs`), normalized hash deduplication
-- (`core.question_import_fingerprints`), idempotency replay, rollback on bad
-- item, cross-teacher isolation, and least-privilege grants.
begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(21);

insert into auth.users (id, aud, role, email)
values
  ('00000000-0000-4000-8000-000000002841', 'authenticated', 'authenticated', 'vact-t284-teacher2@example.test')
on conflict (id) do nothing;

insert into core.profiles (user_id, full_name)
values
  ('00000000-0000-4000-8000-000000002841', 'T28.4 Teacher Two')
on conflict (user_id) do nothing;

delete from core.user_roles
where user_id = '00000000-0000-4000-8000-000000002841';
insert into core.user_roles (user_id, role_id)
select '00000000-0000-4000-8000-000000002841', id from core.roles where name = 'Teacher';

-- 1. Direct table privileges on import tables are revoked from anon/authenticated/service_role.
select ok(
  not has_table_privilege('anon', 'core.content_import_jobs', 'SELECT')
    and not has_table_privilege('authenticated', 'core.content_import_jobs', 'SELECT')
    and not has_table_privilege('service_role', 'core.content_import_jobs', 'SELECT')
    and not has_table_privilege('authenticated', 'core.content_import_jobs', 'INSERT')
    and not has_table_privilege('authenticated', 'core.content_import_jobs', 'UPDATE')
    and not has_table_privilege('authenticated', 'core.content_import_jobs', 'DELETE')
    and not has_table_privilege('anon', 'core.question_import_fingerprints', 'SELECT')
    and not has_table_privilege('authenticated', 'core.question_import_fingerprints', 'SELECT')
    and not has_table_privilege('service_role', 'core.question_import_fingerprints', 'SELECT')
    and not has_table_privilege('authenticated', 'core.question_import_fingerprints', 'INSERT')
    and not has_table_privilege('authenticated', 'core.question_import_fingerprints', 'UPDATE')
    and not has_table_privilege('authenticated', 'core.question_import_fingerprints', 'DELETE'),
  'Direct privileges on import tracking tables are revoked from API roles'
);

-- 2. RPC execute granted only to authenticated; denied to anon and service_role.
select ok(
  has_function_privilege('authenticated', 'api.import_question_drafts(text,text,text,jsonb)', 'EXECUTE')
    and not has_function_privilege('anon', 'api.import_question_drafts(text,text,text,jsonb)', 'EXECUTE')
    and not has_function_privilege('service_role', 'api.import_question_drafts(text,text,text,jsonb)', 'EXECUTE'),
  'Only authenticated may execute api.import_question_drafts'
);

-- 3. question_draft_writer has least privilege (column-level SELECT/INSERT, no UPDATE/DELETE).
select ok(
  has_column_privilege('question_draft_writer', 'core.content_import_jobs', 'id', 'INSERT')
    and has_column_privilege('question_draft_writer', 'core.content_import_jobs', 'result_summary', 'SELECT')
    and not has_table_privilege('question_draft_writer', 'core.content_import_jobs', 'UPDATE')
    and not has_table_privilege('question_draft_writer', 'core.content_import_jobs', 'DELETE')
    and has_column_privilege('question_draft_writer', 'core.question_import_fingerprints', 'content_hash', 'INSERT')
    and has_column_privilege('question_draft_writer', 'core.question_import_fingerprints', 'content_hash', 'SELECT')
    and not has_table_privilege('question_draft_writer', 'core.question_import_fingerprints', 'UPDATE')
    and not has_table_privilege('question_draft_writer', 'core.question_import_fingerprints', 'DELETE'),
  'question_draft_writer has column-level SELECT/INSERT and no UPDATE or DELETE on import tables'
);

-- 4. RPC owner is question_draft_writer and hash helper is revoked from authenticated.
select ok(
  (select pg_catalog.pg_get_userbyid(p.proowner)
   from pg_catalog.pg_proc as p
   join pg_catalog.pg_namespace as n on n.oid = p.pronamespace
   where n.nspname = 'api' and p.proname = 'import_question_drafts') = 'question_draft_writer'
  and not has_function_privilege('authenticated', 'private.normalize_question_import_hash(uuid,text)', 'EXECUTE'),
  'import_question_drafts is owned by question_draft_writer and hash helper stays private'
);

-- 5. Unauthenticated caller is denied.
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated"}';
select throws_ok(
  $$select * from api.import_question_drafts('k-unauth', 'a.csv', 'csv', '[]'::jsonb)$$,
  '42501',
  'authentication required',
  'Unauthenticated caller cannot import question drafts'
);

-- 6. Student caller is denied.
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000001"}';
select throws_ok(
  $$select * from api.import_question_drafts(
      'k-student',
      'a.csv',
      'csv',
      '[{"rowNumber":2,"subjectCode":"math","content":"Q","options":["A","B"],"correctOptionIndex":1}]'::jsonb
    )$$,
  '42501',
  'teacher or admin role required',
  'Student cannot import question drafts'
);

-- Seed a manual draft for Teacher One to test deduplication against existing questions.
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000003"}';
do $$
declare
  v_math_id uuid := (select id from core.subjects where code = 'math');
begin
  perform set_config('test.math_subject_id', v_math_id::text, true);
  perform api.save_question_draft(
    v_math_id,
    'T28.4 Existing Manual Question',
    array['1', '2'],
    1
  );
end;
$$;

-- 7. Import 2 new drafts as Teacher One.
do $$
declare
  v_res record;
begin
  select * into v_res
  from api.import_question_drafts(
    'idem-t284-batch-1',
    'batch1.csv',
    'csv',
    '[
      {"rowNumber":2,"externalCode":"M-1","subjectCode":"math","difficulty":"easy","content":"T28.4   Tinh   1 + 1?","options":["1","2","3"],"correctOptionIndex":2,"explanation":"1+1=2"},
      {"rowNumber":3,"externalCode":"V-1","subjectCode":"vi","difficulty":"medium","content":"T28.4 Cau Tieng Viet mau","options":["A","B"],"correctOptionIndex":1}
    ]'::jsonb
  );
  perform set_config('test.job1_id', v_res.job_id::text, true);
  perform set_config('test.job1_replayed', v_res.replayed::text, true);
  perform set_config('test.job1_created', v_res.created_count::text, true);
  perform set_config('test.job1_skipped', v_res.skipped_count::text, true);
  perform set_config('test.job1_ids', array_to_string(v_res.created_question_ids, ','), true);
end;
$$;

select is(
  current_setting('test.job1_replayed') || '/' || current_setting('test.job1_created') || '/' || current_setting('test.job1_skipped'),
  'false/2/0',
  'First import creates 2 drafts and skips 0'
);

-- 8. Verify DB persisted 2 drafts, 2 versions, 5 options, 2 private answer keys, 1 job, 2 fingerprints.
reset role;
reset request.jwt.claims;
select is(
  (
    select
      (select count(*)::integer from core.content_import_jobs where id = current_setting('test.job1_id')::uuid)
      || '/' || (select count(*)::integer from core.question_import_fingerprints where import_job_id = current_setting('test.job1_id')::uuid)
      || '/' || (select count(*)::integer from core.questions where id = any(string_to_array(current_setting('test.job1_ids'), ',')::uuid[]) and status = 'draft')
      || '/' || (select count(*)::integer from private.question_answer_keys ak join core.question_versions qv on qv.id = ak.question_version_id where qv.question_id = any(string_to_array(current_setting('test.job1_ids'), ',')::uuid[]) and ak.scoring_rule_version = 'v1')
  ),
  '1/2/2/2',
  'Import creates 1 job, 2 fingerprints, 2 draft questions, and 2 private v1 answer keys'
);

-- 9. Replaying the exact same idempotency key returns the original job with replayed = true.
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000003"}';
select results_eq(
  $$select job_id, replayed, total_rows, created_count, skipped_count, created_question_ids
    from api.import_question_drafts(
      'idem-t284-batch-1',
      'batch1.csv',
      'csv',
      '[{"rowNumber":2,"subjectCode":"math","content":"Ignored on replay","options":["X","Y"],"correctOptionIndex":1}]'::jsonb
    )$$,
  $$values (
    current_setting('test.job1_id')::uuid,
    true,
    2,
    2,
    0,
    string_to_array(current_setting('test.job1_ids'), ',')::uuid[]
  )$$,
  'Replaying the same idempotency key returns original job and created_question_ids'
);

-- 10. Different idempotency key with normalized duplicate content (case + whitespace) skips both rows.
select results_eq(
  $$select replayed, total_rows, created_count, skipped_count, skipped_row_numbers
    from api.import_question_drafts(
      'idem-t284-batch-dup',
      'batch1-copy.csv',
      'csv',
      '[
        {"rowNumber":2,"subjectCode":"math","content":"  t28.4 tinh 1 + 1?  ","options":["1","2"],"correctOptionIndex":2},
        {"rowNumber":3,"subjectCode":"vi","content":"T28.4   cau  tieng viet mau","options":["A","B"],"correctOptionIndex":1}
      ]'::jsonb
    )$$,
  $$values (false, 2, 0, 2, array[2, 3]::integer[])$$,
  'Re-importing normalized duplicate content with a new key skips both rows'
);

-- 11. Duplicate within the same batch creates only the first row and skips the second.
select results_eq(
  $$select replayed, total_rows, created_count, skipped_count, skipped_row_numbers
    from api.import_question_drafts(
      'idem-t284-in-batch-dup',
      'in-batch.csv',
      'xlsx',
      '[
        {"rowNumber":2,"subjectCode":"sci","content":"T28.4 In-batch unique","options":["A","B"],"correctOptionIndex":1},
        {"rowNumber":3,"subjectCode":"sci","content":"t28.4   in-batch unique","options":["C","D"],"correctOptionIndex":2}
      ]'::jsonb
    )$$,
  $$values (false, 2, 1, 1, array[3]::integer[])$$,
  'Duplicate content inside the same batch creates 1 draft and skips row 3'
);

-- 12. Duplicate against an existing manually authored draft is skipped automatically.
select results_eq(
  $$select replayed, total_rows, created_count, skipped_count, skipped_row_numbers
    from api.import_question_drafts(
      'idem-t284-manual-dup',
      'manual-dup.csv',
      'docx',
      '[
        {"rowNumber":4,"subjectCode":"math","content":"t28.4 existing manual question","options":["1","2"],"correctOptionIndex":1}
      ]'::jsonb
    )$$,
  $$values (false, 1, 0, 1, array[4]::integer[])$$,
  'Duplicate against an existing manual draft is skipped'
);

-- 13. Invalid item in batch raises 22023 and rolls back the entire batch atomically.
select throws_ok(
  $$select * from api.import_question_drafts(
      'idem-t284-rollback',
      'bad.csv',
      'csv',
      '[
        {"rowNumber":2,"subjectCode":"math","content":"T28.4 Should Rollback","options":["1","2"],"correctOptionIndex":1},
        {"rowNumber":3,"subjectCode":"math","content":"T28.4 Bad Answer","options":["1","2"],"correctOptionIndex":4}
      ]'::jsonb
    )$$,
  '22023',
  'correctOptionIndex must reference an existing option',
  'Out-of-range correctOptionIndex rejects and rolls back the whole batch'
);

-- 14. Confirm neither the valid row nor the failed job persisted after rollback.
reset role;
reset request.jwt.claims;
select is(
  (
    select
      (select count(*)::integer from core.content_import_jobs where idempotency_key = 'idem-t284-rollback')
      + (select count(*)::integer from core.question_versions where content = 'T28.4 Should Rollback')
  ),
  0,
  'Rolled-back batch leaves 0 jobs and 0 questions persisted'
);

-- 15. Job summary never stores answer keys.
select ok(
  (
    select result_summary::text not like '%correctOption%'
       and result_summary::text not like '%scoringRule%'
    from core.content_import_jobs
    where id = current_setting('test.job1_id')::uuid
  ),
  'content_import_jobs.result_summary never contains answer key fields'
);

-- 16. Teacher Two importing the exact same content is NOT blocked by Teacher One fingerprints.
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000002841"}';
select results_eq(
  $$select replayed, total_rows, created_count, skipped_count
    from api.import_question_drafts(
      'idem-t284-batch-1',
      'teacher2.csv',
      'csv',
      '[
        {"rowNumber":2,"subjectCode":"math","content":"T28.4 Tinh 1 + 1?","options":["1","2"],"correctOptionIndex":2}
      ]'::jsonb
    )$$,
  $$values (false, 1, 1, 0)$$,
  'Teacher Two can import the same idempotency key and content independently of Teacher One'
);

-- 17. Total job count for Teacher One is 4 (batch-1, batch-dup, in-batch-dup, manual-dup).
reset role;
reset request.jwt.claims;
select is(
  (
    select count(*)::integer
    from core.content_import_jobs
    where created_by = '00000000-0000-4000-8000-000000000003'
  ),
  4,
  'Teacher One has exactly 4 committed import jobs'
);

-- 18. Private answer key points to the exact option matching correctOptionIndex (sort_order = 2).
select is(
  (
    select qo.sort_order
    from core.question_versions as qv
    join private.question_answer_keys as ak on ak.question_version_id = qv.id
    join core.question_options as qo on qo.id = ak.correct_option_id
    where qv.content = 'T28.4   Tinh   1 + 1?'
  ),
  2,
  'Imported private answer key references the exact option sort_order'
);

-- 19. Same content in a different subject is NOT deduplicated.
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000003"}';
select results_eq(
  $$select replayed, created_count, skipped_count
    from api.import_question_drafts(
      'idem-t284-diff-subject',
      'diff-subj.csv',
      'csv',
      '[{"rowNumber":2,"subjectCode":"en","content":"T28.4 Tinh 1 + 1?","options":["1","2"],"correctOptionIndex":2}]'::jsonb
    )$$,
  $$values (false, 1, 0)$$,
  'Same normalized content in a different subject creates a new draft'
);

-- 20. Strict JSON type checks and int4 overflow guards raise 22023 instead of 22003.
select throws_ok(
  $$select * from api.import_question_drafts(
      'idem-t284-int4',
      'overflow.csv',
      'csv',
      '[{"rowNumber":3000000000,"subjectCode":"math","content":"Overflow row","options":["1","2"],"correctOptionIndex":1}]'::jsonb
    )$$,
  '22023',
  'rowNumber must be a positive integer',
  'rowNumber exceeding int4 raises 22023'
);

-- 21. Non-string content raises 22023.
select throws_ok(
  $$select * from api.import_question_drafts(
      'idem-t284-nonstring',
      'badtype.csv',
      'csv',
      '[{"rowNumber":2,"subjectCode":"math","content":123,"options":["1","2"],"correctOptionIndex":1}]'::jsonb
    )$$,
  '22023',
  'content must be a string',
  'Non-string content raises 22023'
);

select * from finish();
rollback;
