-- T032.4 (🔒): Verify `start_key` and `start_payload_hash` idempotency in
-- `api.start_attempt`. Reuses the seeded 4-section 36-question sample exam (...310001).
begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(17);

-- 1. Function signature replaced cleanly: 6-arg exists with least privilege, 4-arg removed.
select ok(
  to_regprocedure('api.start_attempt(uuid, text, uuid, jsonb)') is null
    and to_regprocedure('api.start_attempt(uuid, text, uuid, jsonb, text, text)') is not null
    and has_function_privilege('authenticated', 'api.start_attempt(uuid, text, uuid, jsonb, text, text)', 'EXECUTE')
    and not has_function_privilege('anon', 'api.start_attempt(uuid, text, uuid, jsonb, text, text)', 'EXECUTE')
    and not has_function_privilege('service_role', 'api.start_attempt(uuid, text, uuid, jsonb, text, text)', 'EXECUTE')
    and has_column_privilege('attempt_writer', 'core.attempts', 'start_key', 'SELECT')
    and has_column_privilege('attempt_writer', 'core.attempts', 'start_key', 'INSERT')
    and has_column_privilege('attempt_writer', 'core.attempts', 'start_payload_hash', 'SELECT')
    and has_column_privilege('attempt_writer', 'core.attempts', 'start_payload_hash', 'INSERT')
    and not has_table_privilege('attempt_writer', 'core.attempts', 'UPDATE')
    and not has_table_privilege('attempt_writer', 'core.attempts', 'DELETE')
    and not has_table_privilege('attempt_writer', 'core.attempt_mutations', 'SELECT'),
  '6-arg api.start_attempt replaces 4-arg signature with minimal start_key/start_payload_hash grants'
);

-- 2-7. Validation: unpaired, blank, and oversized start_key / start_payload_hash are rejected.
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000001"}';

select throws_ok(
  $$select * from api.start_attempt('00000000-0000-4000-8000-000000310001', 'EXAM', null, null, 'key-only', null)$$,
  '22023', 'idempotency key and payload hash must be paired', 'start_key without start_payload_hash is rejected'
);
select throws_ok(
  $$select * from api.start_attempt('00000000-0000-4000-8000-000000310001', 'EXAM', null, null, null, 'hash-only')$$,
  '22023', 'idempotency key and payload hash must be paired', 'start_payload_hash without start_key is rejected'
);
select throws_ok(
  $$select * from api.start_attempt('00000000-0000-4000-8000-000000310001', 'EXAM', null, null, '   ', 'sha256-a')$$,
  '22023', 'invalid idempotency key', 'Blank start_key is rejected'
);
select throws_ok(
  $$select * from api.start_attempt('00000000-0000-4000-8000-000000310001', 'EXAM', null, null, repeat('k', 129), 'sha256-a')$$,
  '22023', 'invalid idempotency key', 'Oversized start_key (>128 chars) is rejected'
);
select throws_ok(
  $$select * from api.start_attempt('00000000-0000-4000-8000-000000310001', 'EXAM', null, null, 'key-a', '   ')$$,
  '22023', 'invalid start payload hash', 'Blank start_payload_hash is rejected'
);
select throws_ok(
  $$select * from api.start_attempt('00000000-0000-4000-8000-000000310001', 'EXAM', null, null, 'key-a', repeat('h', 129))$$,
  '22023', 'invalid start payload hash', 'Oversized start_payload_hash (>128 chars) is rejected'
);

-- 8. First start creates attempt with is_replay = false.
do $$
declare
  v_first record;
  v_second record;
begin
  select * into v_first
  from api.start_attempt(
    '00000000-0000-4000-8000-000000310001',
    'EXAM',
    null,
    null,
    't324-shared-key',
    'sha256:payload-v1'
  );

  perform set_config('test.first_attempt_id', v_first.attempt_id::text, true);
  perform set_config('test.first_started_at', v_first.started_at::text, true);
  perform set_config('test.first_expires_at', v_first.expires_at::text, true);
  perform set_config('test.first_is_replay', v_first.is_replay::text, true);
  perform set_config('test.first_qcount', v_first.question_count::text, true);

  -- 9. Repeat with same user, key, and payload hash returns the exact same attempt with is_replay = true.
  select * into v_second
  from api.start_attempt(
    '00000000-0000-4000-8000-000000310001',
    'EXAM',
    null,
    null,
    't324-shared-key',
    'sha256:payload-v1'
  );

  perform set_config('test.replay_ok', (
    v_second.attempt_id = v_first.attempt_id
    and v_second.exam_id = v_first.exam_id
    and v_second.exam_version_id = v_first.exam_version_id
    and v_second.mode = v_first.mode
    and v_second.status = v_first.status
    and v_second.started_at = v_first.started_at
    and v_second.expires_at = v_first.expires_at
    and v_second.max_score = v_first.max_score
    and v_second.revision = v_first.revision
    and v_second.question_count = 36
    and v_second.is_replay is true
  )::text, true);
end;
$$;

select ok(
  current_setting('test.first_is_replay') = 'false'
    and current_setting('test.first_qcount') = '36',
  'First start_attempt with new start_key creates attempt with is_replay=false and question_count=36'
);

select is(
  current_setting('test.replay_ok'),
  'true',
  'Repeating start_attempt with same key and payload hash returns original attempt with is_replay=true'
);

-- 10. Replay also succeeds cleanly when the original attempt is still valid even with a bogus/missing exam_id
-- (proving replay lookup resolves prior authorized attempt before re-checking exam catalog).
select is(
  (
    select (r.attempt_id = current_setting('test.first_attempt_id')::uuid and r.is_replay is true)
    from api.start_attempt(
      '00000000-0000-4000-8000-000000324999',
      'EXAM',
      null,
      null,
      't324-shared-key',
      'sha256:payload-v1'
    ) as r
  ),
  true,
  'Replay with same user, key, and hash returns original attempt before exam metadata re-check'
);

-- 11. Same user and key with a DIFFERENT payload hash raises 55000 idempotency key conflict.
select throws_ok(
  $$select * from api.start_attempt(
      '00000000-0000-4000-8000-000000310001',
      'TOPIC_PRACTICE',
      null,
      null,
      't324-shared-key',
      'sha256:payload-different'
    )$$,
  '55000', 'idempotency key conflict', 'Same key with different start_payload_hash raises 55000 conflict'
);

-- 12. Calling twice WITHOUT start_key still creates a distinct attempt each time.
do $$
declare
  v_nokey_id uuid;
begin
  select attempt_id into v_nokey_id
  from api.start_attempt('00000000-0000-4000-8000-000000310001', 'EXAM');
  perform set_config('test.nokey_attempt_id', v_nokey_id::text, true);
end;
$$;

select isnt(
  current_setting('test.nokey_attempt_id')::uuid,
  current_setting('test.first_attempt_id')::uuid,
  'start_attempt without start_key creates a new attempt row'
);

-- 13. Another user (0002) using the exact same start_key gets their own distinct attempt cleanly.
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000002"}';

do $$
declare
  v_other record;
begin
  select * into v_other
  from api.start_attempt(
    '00000000-0000-4000-8000-000000310001',
    'EXAM',
    null,
    null,
    't324-shared-key',
    'sha256:payload-other-user'
  );
  perform set_config('test.other_attempt_id', v_other.attempt_id::text, true);
  perform set_config('test.other_is_replay', v_other.is_replay::text, true);
end;
$$;

select ok(
  current_setting('test.other_attempt_id')::uuid <> current_setting('test.first_attempt_id')::uuid
    and current_setting('test.other_is_replay') = 'false',
  'Different user can reuse the same start_key and gets a distinct attempt with is_replay=false'
);

reset role;
reset request.jwt.claims;

-- 14-16. Row counts confirm zero duplicate attempts and exact 36-question snapshots per attempt.
select is(
  (
    select count(*)::integer
    from core.attempts
    where user_id = '00000000-0000-4000-8000-000000000001'::uuid
      and start_key = 't324-shared-key'
  ),
  1,
  'User 1 has exactly 1 attempt row for t324-shared-key after replay and conflict'
);

select is(
  (
    select count(*)::integer
    from core.attempt_questions
    where attempt_id = current_setting('test.first_attempt_id')::uuid
  ),
  36,
  'Replayed attempt still has exactly 36 snapshot questions'
);

select is(
  (
    select count(*)::integer
    from core.attempts
    where exam_version_id = '00000000-0000-4000-8000-000000310101'::uuid
  ),
  3,
  'Sample exam has exactly 3 attempt rows total (user1 keyed, user1 unkeyed, user2 keyed)'
);

-- 17. Stored start_key and start_payload_hash match exactly on user 1's keyed row.
select results_eq(
  $$select start_key, start_payload_hash
    from core.attempts
    where id = current_setting('test.first_attempt_id')::uuid$$,
  $$values ('t324-shared-key'::text, 'sha256:payload-v1'::text)$$,
  'Persisted start_key and start_payload_hash match the initial request'
);

select * from finish();
rollback;
