-- T032.1: Core Assessment attempt, snapshot, answer, and mutation receipt
-- tables, constraints, unique keys, indexes, RLS, and no-cascade FKs.
-- Self-contained rolled-back pgTAP fixtures.
begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(36);

-- 1-5. Tables exist in core with RLS enabled and zero direct table grants.
select has_table('core', 'attempts', 'core.attempts exists');
select has_table('core', 'attempt_questions', 'core.attempt_questions exists');
select has_table('core', 'attempt_answers', 'core.attempt_answers exists');
select has_table('core', 'attempt_mutations', 'core.attempt_mutations exists');

select ok(
  (
    select count(*) = 4
    from pg_catalog.pg_class as c
    join pg_catalog.pg_namespace as n on n.oid = c.relnamespace
    where n.nspname = 'core'
      and c.relname in ('attempts', 'attempt_questions', 'attempt_answers', 'attempt_mutations')
      and c.relrowsecurity = true
  )
  and not exists (
    select 1
    from unnest(array['attempts', 'attempt_questions', 'attempt_answers', 'attempt_mutations']) as tbl(name)
    cross join unnest(array['anon', 'authenticated', 'service_role']) as r(rolname)
    cross join unnest(array['SELECT', 'INSERT', 'UPDATE', 'DELETE']) as p(priv)
    where has_table_privilege(r.rolname, 'core.' || tbl.name, p.priv)
  )
  and not exists (
    select 1
    from pg_catalog.pg_policies
    where schemaname = 'core'
      and tablename in ('attempts', 'attempt_questions', 'attempt_answers', 'attempt_mutations')
      and roles && array['anon', 'authenticated', 'service_role']::name[]
  ),
  'All 4 attempt tables enforce RLS with zero direct grants or policies for anon/authenticated/service_role'
);

-- 6-8. Required indexes (including started_at DESC ordering).
select has_index('core', 'attempts', 'idx_attempts_user_date', 'idx_attempts_user_date exists');
select ok(
  exists (
    select 1
    from pg_catalog.pg_indexes
    where schemaname = 'core'
      and tablename = 'attempts'
      and indexname = 'idx_attempts_user_date'
      and indexdef like '%started_at DESC%'
  ),
  'idx_attempts_user_date orders by started_at DESC'
);
select has_index(
  'core', 'attempt_questions', 'idx_attempt_questions_attempt',
  'idx_attempt_questions_attempt exists'
);

do $$
declare
  v_math uuid := (select id from core.subjects where code = 'math');
  v_owner uuid := '00000000-0000-4000-8000-000000000003';
begin
  insert into core.questions (id, created_by, status)
  values
    ('00000000-0000-4000-8000-000000321201', v_owner, 'draft'),
    ('00000000-0000-4000-8000-000000321202', v_owner, 'draft');

  insert into core.question_versions (id, question_id, version_no, version_status, subject_id, content)
  values
    ('00000000-0000-4000-8000-000000321301', '00000000-0000-4000-8000-000000321201', 1, 'draft', v_math, 'T32.1 Q1'),
    ('00000000-0000-4000-8000-000000321302', '00000000-0000-4000-8000-000000321202', 1, 'draft', v_math, 'T32.1 Q2');

  insert into core.question_options (id, question_version_id, content, sort_order)
  values
    ('00000000-0000-4000-8000-000000321311', '00000000-0000-4000-8000-000000321301', 'Opt A', 1),
    ('00000000-0000-4000-8000-000000321312', '00000000-0000-4000-8000-000000321301', 'Opt B', 2);

  insert into core.exams (id, title, created_by, status)
  values ('00000000-0000-4000-8000-000000321401', 'T32.1 Exam', v_owner, 'draft');

  insert into core.exam_versions (id, exam_id, version_no, version_status, duration_minutes)
  values ('00000000-0000-4000-8000-000000321501', '00000000-0000-4000-8000-000000321401', 1, 'draft', 45);

  insert into core.exam_sections (id, exam_version_id, subject_id, title, sort_order)
  values ('00000000-0000-4000-8000-000000321601', '00000000-0000-4000-8000-000000321501', v_math, 'Math', 1);

  insert into core.exam_questions (id, exam_section_id, question_version_id, points, sort_order)
  values ('00000000-0000-4000-8000-000000321701', '00000000-0000-4000-8000-000000321601', '00000000-0000-4000-8000-000000321301', 10, 1);
end;
$$;

-- 9-13. Valid inserts succeed.
select lives_ok(
  $$insert into core.attempts (
      id, user_id, exam_version_id, mode, status, started_at, expires_at, max_score, raw_score, revision, start_key, start_payload_hash
    ) values (
      '00000000-0000-4000-8000-000000321801',
      '00000000-0000-4000-8000-000000000001',
      '00000000-0000-4000-8000-000000321501',
      'EXAM', 'IN_PROGRESS', now(), now() + interval '45 minutes', 10, null, 0,
      'idem-key-1', 'sha256:abc123'
    )$$,
  'Valid timed exam attempt inserts cleanly'
);

select lives_ok(
  $$insert into core.attempts (id, user_id, exam_version_id, mode, expires_at, max_score)
    values (
      '00000000-0000-4000-8000-000000321802',
      '00000000-0000-4000-8000-000000000001',
      null, 'TOPIC_PRACTICE', null, 1
    )$$,
  'Valid untimed practice attempt with null exam_version_id/start_key inserts cleanly'
);

select lives_ok(
  $$insert into core.attempt_questions (id, attempt_id, question_version_id, exam_question_id, sort_order, points, option_order)
    values
      (
        '00000000-0000-4000-8000-000000321901',
        '00000000-0000-4000-8000-000000321801',
        '00000000-0000-4000-8000-000000321301',
        '00000000-0000-4000-8000-000000321701',
        1, 10,
        array['00000000-0000-4000-8000-000000321312'::uuid, '00000000-0000-4000-8000-000000321311'::uuid]
      ),
      (
        '00000000-0000-4000-8000-000000321902',
        '00000000-0000-4000-8000-000000321802',
        '00000000-0000-4000-8000-000000321302',
        null, 1, 1, '{}'::uuid[]
      )$$,
  'Valid exam and practice attempt_questions insert cleanly'
);

select lives_ok(
  $$insert into core.attempt_answers (attempt_question_id, selected_option_id, is_marked, time_spent_seconds)
    values
      ('00000000-0000-4000-8000-000000321901', '00000000-0000-4000-8000-000000321311', false, 12),
      ('00000000-0000-4000-8000-000000321902', null, true, 5)$$,
  'Valid selected (matching question version) and blank/marked attempt_answers insert cleanly'
);

select lives_ok(
  $$insert into core.attempt_mutations (attempt_id, operation, mutation_id, payload_hash, result)
    values (
      '00000000-0000-4000-8000-000000321801',
      'START', 'mut-1', 'sha256:abc123', '{"attemptId":"00000000-0000-4000-8000-000000321801"}'::jsonb
    )$$,
  'Valid attempt_mutations receipt inserts cleanly'
);

-- 14-23. core.attempts constraints.
select throws_ok(
  $$insert into core.attempts (user_id, mode) values ('00000000-0000-4000-8000-000000000001', 'INVALID')$$,
  '23514', null, 'Invalid mode is rejected'
);
select throws_ok(
  $$insert into core.attempts (user_id, mode, status) values ('00000000-0000-4000-8000-000000000001', 'EXAM', 'UNKNOWN')$$,
  '23514', null, 'Invalid status is rejected'
);
select throws_ok(
  $$insert into core.attempts (user_id, mode, started_at, expires_at)
    values ('00000000-0000-4000-8000-000000000001', 'EXAM', now(), now())$$,
  '23514', null, 'expires_at <= started_at is rejected'
);
select throws_ok(
  $$insert into core.attempts (user_id, mode, max_score) values ('00000000-0000-4000-8000-000000000001', 'EXAM', -1)$$,
  '23514', null, 'Negative max_score is rejected'
);
select throws_ok(
  $$insert into core.attempts (user_id, mode, max_score, raw_score) values ('00000000-0000-4000-8000-000000000001', 'EXAM', 10, -1)$$,
  '23514', null, 'Negative raw_score is rejected'
);
select throws_ok(
  $$insert into core.attempts (user_id, mode, max_score, raw_score) values ('00000000-0000-4000-8000-000000000001', 'EXAM', 10, 11)$$,
  '23514', null, 'raw_score > max_score is rejected'
);
select throws_ok(
  $$insert into core.attempts (user_id, mode, revision) values ('00000000-0000-4000-8000-000000000001', 'EXAM', -1)$$,
  '23514', null, 'Negative revision is rejected'
);
select throws_ok(
  $$insert into core.attempts (user_id, mode, start_key) values ('00000000-0000-4000-8000-000000000001', 'EXAM', 'only-key')$$,
  '23514', null, 'start_key without start_payload_hash is rejected'
);
select throws_ok(
  $$insert into core.attempts (user_id, mode, start_key, start_payload_hash)
    values ('00000000-0000-4000-8000-000000000001', 'EXAM', '   ', 'sha256:x')$$,
  '23514', null, 'Blank start_key is rejected'
);
select throws_ok(
  $$insert into core.attempts (user_id, mode, start_key, start_payload_hash)
    values ('00000000-0000-4000-8000-000000000001', 'EXAM', 'idem-key-1', 'sha256:other')$$,
  '23505', null, 'Duplicate (user_id, start_key) is rejected'
);

-- 24-27. core.attempt_questions constraints.
select throws_ok(
  $$insert into core.attempt_questions (attempt_id, question_version_id, sort_order, points)
    values ('00000000-0000-4000-8000-000000321801', '00000000-0000-4000-8000-000000321302', 0, 10)$$,
  '23514', null, 'sort_order <= 0 is rejected'
);
select throws_ok(
  $$insert into core.attempt_questions (attempt_id, question_version_id, sort_order, points)
    values ('00000000-0000-4000-8000-000000321801', '00000000-0000-4000-8000-000000321302', 2, 0)$$,
  '23514', null, 'points <= 0 is rejected'
);
select throws_ok(
  $$insert into core.attempt_questions (attempt_id, question_version_id, sort_order, points)
    values ('00000000-0000-4000-8000-000000321801', '00000000-0000-4000-8000-000000321302', 1, 10)$$,
  '23505', null, 'Duplicate (attempt_id, sort_order) is rejected'
);
select throws_ok(
  $$insert into core.attempt_questions (attempt_id, question_version_id, sort_order, points)
    values ('00000000-0000-4000-8000-000000321801', '00000000-0000-4000-8000-000000321301', 2, 10)$$,
  '23505', null, 'Duplicate (attempt_id, question_version_id) is rejected'
);

-- 28-29. core.attempt_answers constraints.
select throws_ok(
  $$update core.attempt_answers set awarded_points = -1
    where attempt_question_id = '00000000-0000-4000-8000-000000321901'$$,
  '23514', null, 'Negative awarded_points is rejected'
);
select throws_ok(
  $$update core.attempt_answers set time_spent_seconds = -5
    where attempt_question_id = '00000000-0000-4000-8000-000000321901'$$,
  '23514', null, 'Negative time_spent_seconds is rejected'
);

-- 30-32. core.attempt_mutations constraints.
select throws_ok(
  $$insert into core.attempt_mutations (attempt_id, operation, mutation_id, payload_hash, result)
    values ('00000000-0000-4000-8000-000000321801', 'DELETE_ALL', 'mut-2', 'sha256:x', '{}'::jsonb)$$,
  '23514', null, 'Invalid mutation operation is rejected'
);
select throws_ok(
  $$insert into core.attempt_mutations (attempt_id, operation, mutation_id, payload_hash, result)
    values ('00000000-0000-4000-8000-000000321801', 'SAVE_ANSWERS', '   ', 'sha256:x', '{}'::jsonb)$$,
  '23514', null, 'Blank mutation_id is rejected'
);
select throws_ok(
  $$insert into core.attempt_mutations (attempt_id, operation, mutation_id, payload_hash, result)
    values ('00000000-0000-4000-8000-000000321801', 'START', 'mut-1', 'sha256:other', '{}'::jsonb)$$,
  '23505', null, 'Duplicate (attempt_id, operation, mutation_id) is rejected'
);

-- 33. No-cascade FK blocks deleting referenced attempt.
select throws_ok(
  $$delete from core.attempts where id = '00000000-0000-4000-8000-000000321801'$$,
  '23503', null, 'Deleting referenced attempt is blocked by NO ACTION FK'
);

-- 34-36. Additional CHECK constraints on start_payload_hash and mutation payload_hash.
select throws_ok(
  $$insert into core.attempts (user_id, mode, start_payload_hash)
    values ('00000000-0000-4000-8000-000000000001', 'EXAM', 'sha256:only-hash')$$,
  '23514', null, 'start_payload_hash without start_key is rejected'
);
select throws_ok(
  $$insert into core.attempts (user_id, mode, start_key, start_payload_hash)
    values ('00000000-0000-4000-8000-000000000001', 'EXAM', 'key-blank-hash', '   ')$$,
  '23514', null, 'Blank start_payload_hash is rejected'
);
select throws_ok(
  $$insert into core.attempt_mutations (attempt_id, operation, mutation_id, payload_hash, result)
    values ('00000000-0000-4000-8000-000000321801', 'SAVE_ANSWERS', 'mut-blank-hash', '   ', '{}'::jsonb)$$,
  '23514', null, 'Blank attempt_mutations payload_hash is rejected'
);

select * from finish();
rollback;
