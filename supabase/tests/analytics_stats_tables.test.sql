-- T040.1: Schema, constraint, RLS, and least-privilege verification for
-- `core.attempt_topic_results`, `core.student_subject_stats`, and
-- `core.daily_learning_stats` (Word §33, §39, §40).
begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(13);

-- 1. Tables exist in schema core with RLS enabled.
select ok(
  (
    select count(*) = 3
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'core'
      and c.relname in ('attempt_topic_results', 'student_subject_stats', 'daily_learning_stats')
      and c.relrowsecurity = true
  ),
  'All 3 analytics tables exist in core with RLS enabled'
);

-- 2. Direct Data API privileges and policies revoked for anon, authenticated, service_role.
select ok(
  not has_any_column_privilege('anon', 'core.attempt_topic_results', 'SELECT')
    and not has_any_column_privilege('authenticated', 'core.attempt_topic_results', 'SELECT')
    and not has_any_column_privilege('service_role', 'core.attempt_topic_results', 'SELECT')
    and not has_any_column_privilege('anon', 'core.student_subject_stats', 'SELECT')
    and not has_any_column_privilege('authenticated', 'core.student_subject_stats', 'SELECT')
    and not has_any_column_privilege('service_role', 'core.student_subject_stats', 'SELECT')
    and not has_any_column_privilege('anon', 'core.daily_learning_stats', 'SELECT')
    and not has_any_column_privilege('authenticated', 'core.daily_learning_stats', 'SELECT')
    and not has_any_column_privilege('service_role', 'core.daily_learning_stats', 'SELECT')
    and not has_table_privilege('anon', 'core.attempt_topic_results', 'INSERT, UPDATE, DELETE')
    and not has_table_privilege('authenticated', 'core.attempt_topic_results', 'INSERT, UPDATE, DELETE')
    and not has_table_privilege('service_role', 'core.attempt_topic_results', 'INSERT, UPDATE, DELETE')
    and not has_table_privilege('anon', 'core.student_subject_stats', 'INSERT, UPDATE, DELETE')
    and not has_table_privilege('authenticated', 'core.student_subject_stats', 'INSERT, UPDATE, DELETE')
    and not has_table_privilege('service_role', 'core.student_subject_stats', 'INSERT, UPDATE, DELETE')
    and not has_table_privilege('anon', 'core.daily_learning_stats', 'INSERT, UPDATE, DELETE')
    and not has_table_privilege('authenticated', 'core.daily_learning_stats', 'INSERT, UPDATE, DELETE')
    and not has_table_privilege('service_role', 'core.daily_learning_stats', 'INSERT, UPDATE, DELETE')
    and not exists (
      select 1
      from pg_policies
      where schemaname = 'core'
        and tablename in ('attempt_topic_results', 'student_subject_stats', 'daily_learning_stats')
        and roles && array['public', 'anon', 'authenticated', 'service_role']::name[]
    ),
  'Direct Data API SELECT/INSERT/UPDATE/DELETE privileges and policies are absent on all 3 analytics tables'
);

-- Seed a sample student attempt and lookup one subject & topic.
do $$
declare
  v_s1 uuid := '00000000-0000-4000-8000-000000000001';
  v_subject uuid;
  v_topic uuid;
  v_attempt uuid := '00000000-0000-4000-8000-000000401001';
begin
  select id into v_subject from core.subjects where code = 'math';
  select id into v_topic from core.topics where subject_id = v_subject order by id limit 1;

  insert into core.attempts (id, user_id, mode, status, started_at, max_score)
  values (v_attempt, v_s1, 'TOPIC_PRACTICE', 'GRADED', now(), 10.00);

  perform set_config('test.s1', v_s1::text, true);
  perform set_config('test.subject', v_subject::text, true);
  perform set_config('test.topic', v_topic::text, true);
  perform set_config('test.attempt', v_attempt::text, true);
end;
$$;

-- 3. Insert and query valid sample row with partial weight & blank weight.
insert into core.attempt_topic_results (attempt_id, topic_id, correct_weight, total_weight, blank_weight, accuracy)
values (
  current_setting('test.attempt')::uuid,
  current_setting('test.topic')::uuid,
  0.7000,
  1.0000,
  0.3000,
  70.00
);

select results_eq(
  $$select correct_weight, total_weight, blank_weight, accuracy
    from core.attempt_topic_results
    where attempt_id = current_setting('test.attempt')::uuid
      and topic_id = current_setting('test.topic')::uuid$$,
  $$values (0.7000::numeric(12,4), 1.0000::numeric(12,4), 0.3000::numeric(12,4), 70.00::numeric(5,2))$$,
  'attempt_topic_results stores exact weighted accuracy and separate blank_weight'
);

-- 4. CHECK rejects correct_weight > total_weight (UPDATE avoids duplicate-PK shadowing).
select throws_ok(
  $$update core.attempt_topic_results
    set correct_weight = 1.5000, total_weight = 1.0000, accuracy = 100.00
    where attempt_id = current_setting('test.attempt')::uuid
      and topic_id = current_setting('test.topic')::uuid$$,
  '23514', null, 'attempt_topic_results rejects correct_weight > total_weight'
);

-- 5. Composite PK rejects duplicate (attempt_id, topic_id).
select throws_ok(
  $$insert into core.attempt_topic_results (attempt_id, topic_id, correct_weight, total_weight, blank_weight, accuracy)
    values (current_setting('test.attempt')::uuid, current_setting('test.topic')::uuid, 0.5000, 1.0000, 0.0000, 50.00)$$,
  '23505', null, 'attempt_topic_results rejects duplicate (attempt_id, topic_id)'
);

-- 6. CHECK rejects non-null accuracy when total_weight = 0.
select throws_ok(
  $$update core.attempt_topic_results
    set correct_weight = 0, total_weight = 0, blank_weight = 1.0000, accuracy = 0.00
    where attempt_id = current_setting('test.attempt')::uuid
      and topic_id = current_setting('test.topic')::uuid$$,
  '23514', null, 'attempt_topic_results rejects 0% accuracy when total_weight is 0'
);

-- 7. All-blank attempt_topic_results row allows accuracy = NULL.
select lives_ok(
  $$update core.attempt_topic_results
    set correct_weight = 0, total_weight = 0, blank_weight = 1.0000, accuracy = null
    where attempt_id = current_setting('test.attempt')::uuid
      and topic_id = current_setting('test.topic')::uuid$$,
  'attempt_topic_results allows NULL accuracy when total_weight is 0'
);

-- 8. student_subject_stats stores valid row with separate total_blank.
insert into core.student_subject_stats (user_id, subject_id, total_answered, total_correct, total_wrong, total_blank, accuracy)
values (current_setting('test.s1')::uuid, current_setting('test.subject')::uuid, 8, 6, 2, 4, 75.00);

select results_eq(
  $$select total_answered, total_correct, total_wrong, total_blank, accuracy
    from core.student_subject_stats
    where user_id = current_setting('test.s1')::uuid
      and subject_id = current_setting('test.subject')::uuid$$,
  $$values (8, 6, 2, 4, 75.00::numeric(5,2))$$,
  'student_subject_stats stores answered breakdown and separate total_blank'
);

-- 9. student_subject_stats rejects inconsistent total_correct + total_wrong <> total_answered.
select throws_ok(
  $$update core.student_subject_stats
    set total_wrong = 3
    where user_id = current_setting('test.s1')::uuid
      and subject_id = current_setting('test.subject')::uuid$$,
  '23514', null, 'student_subject_stats rejects mismatched answered breakdown'
);

-- 10. student_subject_stats rejects non-null accuracy when total_answered = 0.
select throws_ok(
  $$update core.student_subject_stats
    set total_answered = 0, total_correct = 0, total_wrong = 0, total_blank = 2, accuracy = 0.00
    where user_id = current_setting('test.s1')::uuid
      and subject_id = current_setting('test.subject')::uuid$$,
  '23514', null, 'student_subject_stats rejects non-null accuracy when total_answered is 0'
);

-- 11. daily_learning_stats stores valid row with separate blank_count & study_seconds.
insert into core.daily_learning_stats (user_id, study_date, questions_answered, correct_count, wrong_count, blank_count, study_seconds)
values (current_setting('test.s1')::uuid, date '2026-12-31', 10, 7, 3, 2, 900);

select results_eq(
  $$select questions_answered, correct_count, wrong_count, blank_count, study_seconds
    from core.daily_learning_stats
    where user_id = current_setting('test.s1')::uuid
      and study_date = date '2026-12-31'$$,
  $$values (10, 7, 3, 2, 900)$$,
  'daily_learning_stats stores answered breakdown, blank_count, and study_seconds'
);

-- 12. daily_learning_stats rejects mismatched correct_count + wrong_count <> questions_answered.
select throws_ok(
  $$update core.daily_learning_stats
    set wrong_count = 4
    where user_id = current_setting('test.s1')::uuid
      and study_date = date '2026-12-31'$$,
  '23514', null, 'daily_learning_stats rejects mismatched answered breakdown'
);

-- 13. daily_learning_stats rejects negative study_seconds.
select throws_ok(
  $$update core.daily_learning_stats
    set study_seconds = -1
    where user_id = current_setting('test.s1')::uuid
      and study_date = date '2026-12-31'$$,
  '23514', null, 'daily_learning_stats rejects negative study_seconds'
);

select * from finish();
rollback;
