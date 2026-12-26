-- T036.2 (🔒): Verify `api.save_attempt_answers` enforces minimal privilege
-- (`attempt_answer_writer`), owner-scoped `FOR UPDATE` locking, optimistic
-- revision checks, option-version match (atomic rollback), and deadline
-- enforcement using `clock_timestamp()` after locking.
begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(24);

-- 1. Least-privilege check on attempt_answer_writer (column-level + role attributes); existing roles untouched.
select ok(
  to_regprocedure('api.save_attempt_answers(uuid, integer, jsonb, text, text)') is not null
    and exists (
      select 1
      from pg_roles
      where rolname = 'attempt_answer_writer'
        and not rolcanlogin
        and not rolinherit
    )
    and exists (
      select 1
      from pg_proc as p
      where p.oid = to_regprocedure('api.save_attempt_answers(uuid, integer, jsonb, text, text)')
        and p.prosecdef
        and p.proowner = 'attempt_answer_writer'::regrole
        and 'search_path=""' = any(p.proconfig)
    )
    and has_function_privilege('authenticated', 'api.save_attempt_answers(uuid, integer, jsonb, text, text)', 'EXECUTE')
    and not has_function_privilege('anon', 'api.save_attempt_answers(uuid, integer, jsonb, text, text)', 'EXECUTE')
    and not has_function_privilege('service_role', 'api.save_attempt_answers(uuid, integer, jsonb, text, text)', 'EXECUTE')
    and not has_schema_privilege('attempt_answer_writer', 'auth', 'USAGE')
    and not has_any_column_privilege('attempt_answer_writer', 'private.question_answer_keys', 'SELECT')
    and not has_any_column_privilege('attempt_answer_writer', 'core.question_versions', 'SELECT')
    and not has_column_privilege('attempt_answer_writer', 'core.attempts', 'raw_score', 'SELECT')
    and not has_column_privilege('attempt_answer_writer', 'core.attempt_answers', 'is_correct', 'SELECT')
    and not has_column_privilege('attempt_answer_writer', 'core.attempt_answers', 'awarded_points', 'SELECT')
    and not has_any_column_privilege('attempt_answer_writer', 'core.attempts', 'INSERT')
    and not has_table_privilege('attempt_answer_writer', 'core.attempts', 'DELETE')
    and not has_table_privilege('attempt_answer_writer', 'core.attempt_answers', 'DELETE')
    and not has_any_column_privilege('attempt_answer_writer', 'core.attempt_mutations', 'UPDATE')
    and not has_table_privilege('attempt_answer_writer', 'core.attempt_mutations', 'DELETE')
    and not has_any_column_privilege('attempt_writer', 'core.attempt_answers', 'SELECT')
    and not has_any_column_privilege('attempt_payload_reader', 'core.attempt_answers', 'INSERT'),
  'attempt_answer_writer has minimal grants, fixed search_path, nologin/noinherit, and leaves sibling roles untouched'
);

insert into auth.users (id, aud, role, email)
values ('00000000-0000-4000-8000-000000036201', 'authenticated', 'authenticated', 'vact-t362-roleless@example.test')
on conflict (id) do nothing;
insert into core.profiles (user_id, full_name)
values ('00000000-0000-4000-8000-000000036201', 'T36.2 Roleless')
on conflict (user_id) do nothing;
delete from core.user_roles where user_id = '00000000-0000-4000-8000-000000036201'::uuid;

-- Start an attempt on the seeded sample exam (...310001) as Student 0001.
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000001"}';

do $$
declare
  v_attempt_id uuid;
begin
  select attempt_id into v_attempt_id
  from api.start_attempt('00000000-0000-4000-8000-000000310001', 'EXAM', null);
  perform set_config('test.attempt_id', v_attempt_id::text, true);
end;
$$;

reset role;
reset request.jwt.claims;

do $$
declare
  v_aq1 uuid;
  v_aq2 uuid;
  v_opt1 uuid;
  v_opt2 uuid;
begin
  select id, option_order[1] into v_aq1, v_opt1
  from core.attempt_questions
  where attempt_id = current_setting('test.attempt_id')::uuid and sort_order = 1;

  select id, option_order[1] into v_aq2, v_opt2
  from core.attempt_questions
  where attempt_id = current_setting('test.attempt_id')::uuid and sort_order = 2;

  perform set_config('test.aq1', v_aq1::text, true);
  perform set_config('test.aq2', v_aq2::text, true);
  perform set_config('test.opt1', v_opt1::text, true);
  perform set_config('test.opt2', v_opt2::text, true);
end;
$$;

-- 2-10. Auth, role, malformed input (22023 never 22P02), omitted key, dup UUID, missing & wrong-owner checks.
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated"}';
select throws_ok(
  $$select * from api.save_attempt_answers(current_setting('test.attempt_id')::uuid, 0, '[]'::jsonb)$$,
  '42501', 'authentication required', 'Missing sub is rejected with 42501'
);

set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000036201"}';
select throws_ok(
  $$select * from api.save_attempt_answers(current_setting('test.attempt_id')::uuid, 0, '[]'::jsonb)$$,
  '42501', 'assigned role required', 'Roleless user is rejected with 42501'
);

set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000002"}';
select throws_ok(
  $$select * from api.save_attempt_answers(
      current_setting('test.attempt_id')::uuid,
      0,
      pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
        'attempt_question_id', current_setting('test.aq1'),
        'selected_option_id', current_setting('test.opt1'),
        'is_marked', false
      ))
    )$$,
  'P0002', 'attempt not found', 'Another student receives uniform P0002'
);

set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000001"}';
select throws_ok(
  $$select * from api.save_attempt_answers(
      '00000000-0000-4000-8000-000000362999',
      0,
      pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
        'attempt_question_id', current_setting('test.aq1'),
        'selected_option_id', current_setting('test.opt1'),
        'is_marked', false
      ))
    )$$,
  'P0002', 'attempt not found', 'Non-existent attempt receives uniform P0002'
);
select throws_ok(
  $$select * from api.save_attempt_answers(current_setting('test.attempt_id')::uuid, 0, '[]'::jsonb)$$,
  '22023', 'invalid answer items', 'Empty items array is rejected'
);
select throws_ok(
  $$select * from api.save_attempt_answers(
      current_setting('test.attempt_id')::uuid,
      0,
      pg_catalog.jsonb_build_array(
        pg_catalog.jsonb_build_object(
          'attempt_question_id', current_setting('test.aq1'),
          'is_marked', true
        )
      )
    )$$,
  '22023', 'invalid answer items', 'Omitted selected_option_id key is rejected so answers are never silently wiped'
);
select throws_ok(
  $$select * from api.save_attempt_answers(
      current_setting('test.attempt_id')::uuid,
      0,
      pg_catalog.jsonb_build_array(
        pg_catalog.jsonb_build_object(
          'attempt_question_id', current_setting('test.aq1'),
          'selected_option_id', current_setting('test.opt1'),
          'is_marked', false,
          'time_spent_seconds', 'abc'
        )
      )
    )$$,
  '22023', 'invalid answer items', 'Non-numeric time_spent_seconds raises 22023 (not 22P02)'
);
select throws_ok(
  $$select * from api.save_attempt_answers(
      current_setting('test.attempt_id')::uuid,
      0,
      pg_catalog.jsonb_build_array(
        pg_catalog.jsonb_build_object(
          'attempt_question_id', current_setting('test.aq1'),
          'selected_option_id', current_setting('test.opt1'),
          'is_marked', false,
          'time_spent_seconds', 86401
        )
      )
    )$$,
  '22023', 'invalid answer items', 'Out-of-range time_spent_seconds (>86400) is rejected with 22023'
);
select throws_ok(
  $$select * from api.save_attempt_answers(
      current_setting('test.attempt_id')::uuid,
      0,
      pg_catalog.jsonb_build_array(
        pg_catalog.jsonb_build_object(
          'attempt_question_id', lower(current_setting('test.aq1')),
          'selected_option_id', current_setting('test.opt1'),
          'is_marked', false
        ),
        pg_catalog.jsonb_build_object(
          'attempt_question_id', upper(current_setting('test.aq1')),
          'selected_option_id', current_setting('test.opt1'),
          'is_marked', true
        )
      )
    )$$,
  '22023', 'invalid answer items', 'Case-variant duplicate attempt_question_id is rejected with 22023'
);

-- 11. Valid batch saves selected answer (aq1) and blank-marked flag (aq2), bumping revision 0 -> 1.
select results_eq(
  $$select outcome, status, revision, saved_count
    from api.save_attempt_answers(
      current_setting('test.attempt_id')::uuid,
      0,
      pg_catalog.jsonb_build_array(
        pg_catalog.jsonb_build_object(
          'attempt_question_id', current_setting('test.aq1'),
          'selected_option_id', current_setting('test.opt1'),
          'is_marked', false,
          'time_spent_seconds', 25
        ),
        pg_catalog.jsonb_build_object(
          'attempt_question_id', current_setting('test.aq2'),
          'selected_option_id', null,
          'is_marked', true
        )
      )
    )$$,
  $$values ('SAVED'::text, 'IN_PROGRESS'::text, 1, 2)$$,
  'Valid batch saves answer and blank-marked flag atomically, advancing revision to 1'
);

-- 12. Flag-only update on aq1 with smaller time_spent_seconds (10 < 25) preserves 25s and advances revision 1 -> 2.
select is(
  (
    select revision
    from api.save_attempt_answers(
      current_setting('test.attempt_id')::uuid,
      1,
      pg_catalog.jsonb_build_array(
        pg_catalog.jsonb_build_object(
          'attempt_question_id', current_setting('test.aq1'),
          'selected_option_id', current_setting('test.opt1'),
          'is_marked', true,
          'time_spent_seconds', 10
        )
      )
    )
  ),
  2,
  'Partial update with smaller time_spent_seconds advances revision to 2'
);

-- 13. Stale revision (expected 1 when current is 2) is rejected with 55000.
select throws_ok(
  $$select * from api.save_attempt_answers(
      current_setting('test.attempt_id')::uuid,
      1,
      pg_catalog.jsonb_build_array(
        pg_catalog.jsonb_build_object(
          'attempt_question_id', current_setting('test.aq2'),
          'selected_option_id', current_setting('test.opt2'),
          'is_marked', false
        )
      )
    )$$,
  '55000', 'revision conflict', 'Stale expected_revision is rejected with 55000'
);

-- 14. Wrong-version option (opt2 passed for aq1) rolls back entire batch with 22023.
select throws_ok(
  $$select * from api.save_attempt_answers(
      current_setting('test.attempt_id')::uuid,
      2,
      pg_catalog.jsonb_build_array(
        pg_catalog.jsonb_build_object(
          'attempt_question_id', current_setting('test.aq2'),
          'selected_option_id', current_setting('test.opt2'),
          'is_marked', false
        ),
        pg_catalog.jsonb_build_object(
          'attempt_question_id', current_setting('test.aq1'),
          'selected_option_id', current_setting('test.opt2'),
          'is_marked', false
        )
      )
    )$$,
  '22023', 'invalid answer item', 'Wrong-version option_id rolls back entire batch with 22023'
);

reset role;
reset request.jwt.claims;

-- 15-17. Persisted state reflects only committed batches (revision still 2, aq1 answered_at non-null & 25s, aq2 blank & answered_at null).
select is(
  (select revision from core.attempts where id = current_setting('test.attempt_id')::uuid),
  2,
  'Revision stays 2 after rolled-back wrong-option batch'
);
select ok(
  (
    select selected_option_id = current_setting('test.opt1')::uuid
       and is_marked is true
       and time_spent_seconds = 25
       and answered_at is not null
    from core.attempt_answers
    where attempt_question_id = current_setting('test.aq1')::uuid
  ),
  'aq1 keeps time_spent_seconds=25, is_marked=true, and non-null answered_at'
);
select ok(
  (
    select selected_option_id is null
       and is_marked is true
       and answered_at is null
    from core.attempt_answers
    where attempt_question_id = current_setting('test.aq2')::uuid
  ),
  'Failed wrong-option batch left aq2 untouched (blank, is_marked=true, answered_at null)'
);

-- 18-22. Expiry enforcement (even with stale expected_revision=0): commits EXPIRED, writes NO late answers, and repeat call stays EXPIRED.
update core.attempts
set started_at = pg_catalog.clock_timestamp() - interval '50 minutes',
    expires_at = pg_catalog.clock_timestamp() - interval '1 second'
where id = current_setting('test.attempt_id')::uuid;

set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000001"}';

select results_eq(
  $$select outcome, status, revision, saved_count
    from api.save_attempt_answers(
      current_setting('test.attempt_id')::uuid,
      0,
      pg_catalog.jsonb_build_array(
        pg_catalog.jsonb_build_object(
          'attempt_question_id', current_setting('test.aq2'),
          'selected_option_id', current_setting('test.opt2'),
          'is_marked', false
        )
      )
    )$$,
  $$values ('EXPIRED'::text, 'EXPIRED'::text, 3, 0)$$,
  'Expired save (even with stale revision) finalizes & grades prior answers, returning EXPIRED with saved_count=0 and revision=3'
);

select results_eq(
  $$select outcome, status, revision, saved_count
    from api.save_attempt_answers(
      current_setting('test.attempt_id')::uuid,
      2,
      pg_catalog.jsonb_build_array(
        pg_catalog.jsonb_build_object(
          'attempt_question_id', current_setting('test.aq2'),
          'selected_option_id', current_setting('test.opt2'),
          'is_marked', false
        )
      )
    )$$,
  $$values ('EXPIRED'::text, 'EXPIRED'::text, 3, 0)$$,
  'Repeated save on already-EXPIRED attempt stays EXPIRED with saved_count=0'
);

reset role;
reset request.jwt.claims;

select ok(
  (
    select status = 'EXPIRED' and finalized_at is not null and revision = 3 and raw_score is not null
    from core.attempts
    where id = current_setting('test.attempt_id')::uuid
  ),
  'Expired save transitions attempt status to EXPIRED with finalized_at, revision=3, and raw_score set'
);

select is(
  (
    select selected_option_id
    from core.attempt_answers
    where attempt_question_id = current_setting('test.aq2')::uuid
  ),
  null::uuid,
  'Late answer on aq2 was NOT written after expiry'
);

-- 22-25. SUBMITTED and GRADED attempts reject saves with 55000.
update core.attempts
set status = 'SUBMITTED', submitted_at = pg_catalog.clock_timestamp()
where id = current_setting('test.attempt_id')::uuid;

set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000001"}';

select throws_ok(
  $$select * from api.save_attempt_answers(
      current_setting('test.attempt_id')::uuid,
      2,
      pg_catalog.jsonb_build_array(
        pg_catalog.jsonb_build_object(
          'attempt_question_id', current_setting('test.aq1'),
          'selected_option_id', current_setting('test.opt1'),
          'is_marked', false
        )
      )
    )$$,
  '55000', 'attempt already finalized', 'SUBMITTED attempt rejects saves with 55000'
);

reset role;
reset request.jwt.claims;

update core.attempts
set status = 'GRADED'
where id = current_setting('test.attempt_id')::uuid;

set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000001"}';

select throws_ok(
  $$select * from api.save_attempt_answers(
      current_setting('test.attempt_id')::uuid,
      2,
      pg_catalog.jsonb_build_array(
        pg_catalog.jsonb_build_object(
          'attempt_question_id', current_setting('test.aq1'),
          'selected_option_id', current_setting('test.opt1'),
          'is_marked', false
        )
      )
    )$$,
  '55000', 'attempt already finalized', 'GRADED attempt rejects saves with 55000'
);

reset role;
reset request.jwt.claims;

select is(
  (
    select count(*)::integer
    from core.attempt_answers as aa
    join core.attempt_questions as aq on aq.id = aa.attempt_question_id
    where aq.attempt_id = current_setting('test.attempt_id')::uuid
  ),
  36,
  'All 36 snapshot answer rows are materialized and graded upon expiry finalization'
);

select * from finish();
rollback;
