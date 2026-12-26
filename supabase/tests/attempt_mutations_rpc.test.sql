-- T036.3 (🔒): Verify idempotent `core.attempt_mutations` receipts recorded
-- atomically inside `api.save_attempt_answers`.
begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(13);

-- 1. 5-arg replaces 3-arg with minimal SELECT/INSERT on attempt_mutations and zero UPDATE/DELETE.
select ok(
  to_regprocedure('api.save_attempt_answers(uuid, integer, jsonb)') is null
    and to_regprocedure('api.save_attempt_answers(uuid, integer, jsonb, text, text)') is not null
    and has_function_privilege('authenticated', 'api.save_attempt_answers(uuid, integer, jsonb, text, text)', 'EXECUTE')
    and not has_function_privilege('anon', 'api.save_attempt_answers(uuid, integer, jsonb, text, text)', 'EXECUTE')
    and not has_function_privilege('service_role', 'api.save_attempt_answers(uuid, integer, jsonb, text, text)', 'EXECUTE')
    and has_column_privilege('attempt_answer_writer', 'core.attempt_mutations', 'mutation_id', 'SELECT')
    and has_column_privilege('attempt_answer_writer', 'core.attempt_mutations', 'mutation_id', 'INSERT')
    and has_column_privilege('attempt_answer_writer', 'core.attempt_mutations', 'payload_hash', 'SELECT')
    and has_column_privilege('attempt_answer_writer', 'core.attempt_mutations', 'result', 'INSERT')
    and not has_any_column_privilege('attempt_answer_writer', 'core.attempt_mutations', 'UPDATE')
    and not has_table_privilege('attempt_answer_writer', 'core.attempt_mutations', 'DELETE')
    and not has_any_column_privilege('attempt_writer', 'core.attempt_mutations', 'SELECT')
    and not has_any_column_privilege('attempt_payload_reader', 'core.attempt_mutations', 'SELECT'),
  '5-arg save_attempt_answers replaces 3-arg with minimal SELECT/INSERT on attempt_mutations'
);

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

-- 2-5. Unpaired, blank, and oversized mutation_id/payload_hash rejected with 22023.
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000001"}';

select throws_ok(
  $$select * from api.save_attempt_answers(
      current_setting('test.attempt_id')::uuid, 0,
      pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
        'attempt_question_id', current_setting('test.aq1'),
        'selected_option_id', current_setting('test.opt1'),
        'is_marked', false
      )),
      'mut-only', null
    )$$,
  '22023', 'mutation_id and payload_hash must be paired', 'mutation_id without payload_hash is rejected'
);
select throws_ok(
  $$select * from api.save_attempt_answers(
      current_setting('test.attempt_id')::uuid, 0,
      pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
        'attempt_question_id', current_setting('test.aq1'),
        'selected_option_id', current_setting('test.opt1'),
        'is_marked', false
      )),
      null, 'hash-only'
    )$$,
  '22023', 'mutation_id and payload_hash must be paired', 'payload_hash without mutation_id is rejected'
);
select throws_ok(
  $$select * from api.save_attempt_answers(
      current_setting('test.attempt_id')::uuid, 0,
      pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
        'attempt_question_id', current_setting('test.aq1'),
        'selected_option_id', current_setting('test.opt1'),
        'is_marked', false
      )),
      '   ', 'sha256-a'
    )$$,
  '22023', 'invalid mutation_id', 'Blank mutation_id is rejected'
);
select throws_ok(
  $$select * from api.save_attempt_answers(
      current_setting('test.attempt_id')::uuid, 0,
      pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
        'attempt_question_id', current_setting('test.aq1'),
        'selected_option_id', current_setting('test.opt1'),
        'is_marked', false
      )),
      'mut-a', repeat('h', 129)
    )$$,
  '22023', 'invalid payload_hash', 'Oversized payload_hash is rejected'
);

-- 6. First save writes answer + mutation receipt atomically (is_replay = false, revision = 1).
select results_eq(
  $$select outcome, status, revision, saved_count, is_replay
    from api.save_attempt_answers(
      current_setting('test.attempt_id')::uuid, 0,
      pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
        'attempt_question_id', current_setting('test.aq1'),
        'selected_option_id', current_setting('test.opt1'),
        'is_marked', true,
        'time_spent_seconds', 12
      )),
      'mut-1', 'sha256:batch-1'
    )$$,
  $$values ('SAVED'::text, 'IN_PROGRESS'::text, 1, 1, false)$$,
  'First keyed save persists answer and receipt with is_replay=false and revision=1'
);

-- 7. Advance to revision 2 with a second mutation so we prove replay returns the ORIGINAL revision=1 receipt.
select results_eq(
  $$select outcome, revision, is_replay
    from api.save_attempt_answers(
      current_setting('test.attempt_id')::uuid, 1,
      pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
        'attempt_question_id', current_setting('test.aq2'),
        'selected_option_id', current_setting('test.opt2'),
        'is_marked', false
      )),
      'mut-2', 'sha256:batch-2'
    )$$,
  $$values ('SAVED'::text, 2, false)$$,
  'Second mutation advances revision to 2'
);

-- 8. Replay mut-1 with matching hash (even though revision is now 2) returns stored receipt (revision=1, is_replay=true).
select results_eq(
  $$select outcome, status, revision, saved_count, is_replay
    from api.save_attempt_answers(
      current_setting('test.attempt_id')::uuid, 0,
      pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
        'attempt_question_id', current_setting('test.aq1'),
        'selected_option_id', current_setting('test.opt1'),
        'is_marked', true,
        'time_spent_seconds', 12
      )),
      'mut-1', 'sha256:batch-1'
    )$$,
  $$values ('SAVED'::text, 'IN_PROGRESS'::text, 1, 1, true)$$,
  'Replaying mut-1 returns stored receipt with is_replay=true and original revision=1'
);

-- 9. Same mutation_id with different payload_hash raises 55000 mutation payload conflict.
select throws_ok(
  $$select * from api.save_attempt_answers(
      current_setting('test.attempt_id')::uuid, 2,
      pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
        'attempt_question_id', current_setting('test.aq1'),
        'selected_option_id', null,
        'is_marked', false
      )),
      'mut-1', 'sha256:different'
    )$$,
  '55000', 'mutation payload conflict', 'Same mutation_id with different payload_hash raises 55000'
);

-- 10. Rolled-back invalid batch (wrong option) records zero mutation receipts.
select throws_ok(
  $$select * from api.save_attempt_answers(
      current_setting('test.attempt_id')::uuid, 2,
      pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
        'attempt_question_id', current_setting('test.aq1'),
        'selected_option_id', current_setting('test.opt2'),
        'is_marked', false
      )),
      'mut-bad', 'sha256:bad'
    )$$,
  '22023', 'invalid answer item', 'Invalid option batch rejects before writing mutation receipt'
);

-- 11. Cross-user replay receives uniform P0002.
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000002"}';
select throws_ok(
  $$select * from api.save_attempt_answers(
      current_setting('test.attempt_id')::uuid, 0,
      pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
        'attempt_question_id', current_setting('test.aq1'),
        'selected_option_id', current_setting('test.opt1'),
        'is_marked', true
      )),
      'mut-1', 'sha256:batch-1'
    )$$,
  'P0002', 'attempt not found', 'Another user cannot replay mut-1 (uniform P0002)'
);

reset role;
reset request.jwt.claims;

-- 12. Replay still returns stored receipt even AFTER expires_at passes!
update core.attempts
set started_at = pg_catalog.clock_timestamp() - interval '50 minutes',
    expires_at = pg_catalog.clock_timestamp() - interval '1 second'
where id = current_setting('test.attempt_id')::uuid;

set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000001"}';

select results_eq(
  $$select outcome, status, revision, saved_count, is_replay
    from api.save_attempt_answers(
      current_setting('test.attempt_id')::uuid, 0,
      pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
        'attempt_question_id', current_setting('test.aq1'),
        'selected_option_id', current_setting('test.opt1'),
        'is_marked', true
      )),
      'mut-1', 'sha256:batch-1'
    )$$,
  $$values ('SAVED'::text, 'IN_PROGRESS'::text, 1, 1, true)$$,
  'Replaying previously committed mut-1 still returns stored receipt after deadline'
);

reset role;
reset request.jwt.claims;

-- 13. Exactly 2 mutation receipts exist (mut-1 and mut-2; no mut-bad or duplicates).
select is(
  (
    select count(*)::integer
    from core.attempt_mutations
    where attempt_id = current_setting('test.attempt_id')::uuid
      and operation = 'SAVE_ANSWERS'
  ),
  2,
  'Exactly 2 mutation receipts recorded (mut-1, mut-2)'
);

select * from finish();
rollback;
