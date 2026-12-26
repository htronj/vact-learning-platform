-- T037.1 (🔒): Dedicated `attempt_grader` role and atomic `api.submit_attempt`
-- RPC that locks the attempt row (`FOR UPDATE`), verifies owner, validates
-- saved options against the snapshot's `question_version_id`, scores using
-- `private.question_answer_keys`, persists `raw_score`/`max_score` and
-- `status = 'GRADED'` on `core.attempts`, and records an optional idempotent
-- `core.attempt_mutations` (`operation = 'SUBMIT'`) receipt.
-- Per-question `is_correct` / `awarded_points` writes on `core.attempt_answers`
-- are intentionally deferred to T037.2; `attempt_grader` has SELECT-only access
-- to `core.attempt_answers` here.

create role attempt_grader nologin noinherit;

grant usage on schema core, private to attempt_grader;
grant execute on function private.current_user_id() to attempt_grader;

-- Column-level least-privilege grants (zero access to auth, answer-key writes,
-- question text/explanations/hints, DELETE, or attempt_answers writes).
grant select (id, name) on table core.roles to attempt_grader;
grant select (user_id, role_id) on table core.user_roles to attempt_grader;
grant select (
    id,
    user_id,
    status,
    submitted_at,
    finalized_at,
    raw_score,
    max_score,
    revision
  ),
  update (
    status,
    submitted_at,
    finalized_at,
    raw_score,
    max_score,
    revision
  )
  on table core.attempts to attempt_grader;
grant select (id, attempt_id, question_version_id, points)
  on table core.attempt_questions to attempt_grader;
grant select (attempt_question_id, selected_option_id)
  on table core.attempt_answers to attempt_grader;
grant select (id, question_version_id)
  on table core.question_options to attempt_grader;
grant select (question_version_id, correct_option_id)
  on table private.question_answer_keys to attempt_grader;
grant select (attempt_id, operation, mutation_id, payload_hash, result, created_at),
  insert (attempt_id, operation, mutation_id, payload_hash, result)
  on table core.attempt_mutations to attempt_grader;

-- RLS policies scoped strictly to attempt_grader.
create policy attempt_grader_roles_read on core.roles
  for select to attempt_grader using (true);
create policy attempt_grader_user_roles_read on core.user_roles
  for select to attempt_grader
  using (user_id = (select private.current_user_id()));
create policy attempt_grader_question_options_read on core.question_options
  for select to attempt_grader using (true);
create policy attempt_grader_question_answer_keys_read on private.question_answer_keys
  for select to attempt_grader using (true);

create policy attempt_grader_attempts_read on core.attempts
  for select to attempt_grader
  using (user_id = (select private.current_user_id()));
-- USING keeps ownership only so `SELECT ... FOR UPDATE` can lock an already-GRADED
-- row for idempotent replays; WITH CHECK and the UPDATE WHERE clause guard transitions.
create policy attempt_grader_attempts_update on core.attempts
  for update to attempt_grader
  using (user_id = (select private.current_user_id()))
  with check (
    user_id = (select private.current_user_id())
    and status = 'GRADED'
  );

create policy attempt_grader_attempt_questions_read on core.attempt_questions
  for select to attempt_grader
  using (
    exists (
      select 1
      from core.attempts as a
      where a.id = attempt_id
        and a.user_id = (select private.current_user_id())
    )
  );

create policy attempt_grader_attempt_answers_read on core.attempt_answers
  for select to attempt_grader
  using (
    exists (
      select 1
      from core.attempt_questions as aq
      join core.attempts as a on a.id = aq.attempt_id
      where aq.id = attempt_question_id
        and a.user_id = (select private.current_user_id())
    )
  );

create policy attempt_grader_attempt_mutations_read on core.attempt_mutations
  for select to attempt_grader
  using (
    exists (
      select 1
      from core.attempts as a
      where a.id = attempt_id
        and a.user_id = (select private.current_user_id())
    )
  );

create policy attempt_grader_attempt_mutations_insert on core.attempt_mutations
  for insert to attempt_grader
  with check (
    operation = 'SUBMIT'
    and exists (
      select 1
      from core.attempts as a
      where a.id = attempt_id
        and a.user_id = (select private.current_user_id())
        and a.status = 'GRADED'
    )
  );

create function api.submit_attempt(
  p_attempt_id uuid,
  p_mutation_id text default null,
  p_payload_hash text default null
)
returns table (
  attempt_id uuid,
  status text,
  raw_score numeric(8, 2),
  max_score numeric(8, 2),
  correct_count integer,
  wrong_count integer,
  blank_count integer,
  submitted_at timestamptz,
  finalized_at timestamptz,
  server_now timestamptz,
  revision integer,
  is_replay boolean
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select private.current_user_id());
  v_has_role boolean;
  v_attempt record;
  v_existing record;
  v_prior_receipt record;
  v_now timestamptz;
  v_question_count integer;
  v_missing_keys integer;
  v_invalid_options integer;
  v_max_score numeric(8, 2);
  v_raw_score numeric(8, 2);
  v_correct_count integer;
  v_wrong_count integer;
  v_blank_count integer;
  v_submitted_at timestamptz;
  v_finalized_at timestamptz;
  v_new_revision integer;
  v_result jsonb;
begin
  if v_uid is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;

  select exists (
    select 1
    from core.user_roles as ur
    join core.roles as r on r.id = ur.role_id
    where ur.user_id = v_uid
      and r.name in ('Student', 'Teacher', 'Admin')
  ) into v_has_role;

  if not v_has_role then
    raise exception 'assigned role required' using errcode = '42501';
  end if;

  if p_attempt_id is null then
    raise exception 'attempt_id is required' using errcode = '22023';
  end if;

  if (p_mutation_id is null) <> (p_payload_hash is null) then
    raise exception 'mutation_id and payload_hash must be paired' using errcode = '22023';
  end if;

  if p_mutation_id is not null then
    if btrim(p_mutation_id) = '' or length(p_mutation_id) > 128 then
      raise exception 'invalid mutation_id' using errcode = '22023';
    end if;
    if p_payload_hash !~ '^[0-9a-f]{64}$' then
      raise exception 'invalid payload_hash' using errcode = '22023';
    end if;
  end if;

  -- Lock the attempt row before reading DB clock, receipts, status, or answers.
  select
    a.id,
    a.user_id,
    a.status,
    a.submitted_at,
    a.finalized_at,
    a.raw_score,
    a.max_score,
    a.revision
  into v_attempt
  from core.attempts as a
  where a.id = p_attempt_id
    and a.user_id = v_uid
  for update;

  if not found then
    raise exception 'attempt not found' using errcode = 'P0002';
  end if;

  v_now := pg_catalog.clock_timestamp();

  -- Idempotent SUBMIT mutation replay check strictly after acquiring row lock.
  if p_mutation_id is not null then
    select m.payload_hash, m.result
    into v_existing
    from core.attempt_mutations as m
    where m.attempt_id = v_attempt.id
      and m.operation = 'SUBMIT'
      and m.mutation_id = p_mutation_id;

    if found then
      if v_existing.payload_hash is distinct from p_payload_hash then
        raise exception 'mutation payload conflict' using errcode = '55000';
      end if;

      attempt_id := v_attempt.id;
      status := v_existing.result->>'status';
      raw_score := (v_existing.result->>'raw_score')::numeric(8, 2);
      max_score := (v_existing.result->>'max_score')::numeric(8, 2);
      correct_count := (v_existing.result->>'correct_count')::integer;
      wrong_count := (v_existing.result->>'wrong_count')::integer;
      blank_count := (v_existing.result->>'blank_count')::integer;
      submitted_at := (v_existing.result->>'submitted_at')::timestamptz;
      finalized_at := (v_existing.result->>'finalized_at')::timestamptz;
      server_now := v_now;
      revision := (v_existing.result->>'revision')::integer;
      is_replay := true;
      return next;
      return;
    end if;
  end if;

  -- Already-GRADED attempt: return stored result without re-grading or bumping revision.
  -- Reads counts from the earliest immutable SUBMIT receipt when available so
  -- post-grading key maintenance cannot break replay or contradict stored scores.
  if v_attempt.status = 'GRADED' then
    select m.result
    into v_prior_receipt
    from core.attempt_mutations as m
    where m.attempt_id = v_attempt.id
      and m.operation = 'SUBMIT'
    order by m.created_at asc
    limit 1;

    if found then
      v_correct_count := (v_prior_receipt.result->>'correct_count')::integer;
      v_wrong_count := (v_prior_receipt.result->>'wrong_count')::integer;
      v_blank_count := (v_prior_receipt.result->>'blank_count')::integer;
    else
      select
        count(*) filter (where qo.id is not null and qo.id = qak.correct_option_id)::integer,
        count(*) filter (where qo.id is not null and qo.id <> qak.correct_option_id)::integer,
        count(*) filter (where qo.id is null)::integer
      into v_correct_count, v_wrong_count, v_blank_count
      from core.attempt_questions as aq
      left join core.attempt_answers as aa
        on aa.attempt_question_id = aq.id
      left join core.question_options as qo
        on qo.id = aa.selected_option_id
       and qo.question_version_id = aq.question_version_id
      left join private.question_answer_keys as qak
        on qak.question_version_id = aq.question_version_id
      where aq.attempt_id = v_attempt.id;
    end if;

    v_result := pg_catalog.jsonb_build_object(
      'status', 'GRADED',
      'raw_score', v_attempt.raw_score,
      'max_score', v_attempt.max_score,
      'correct_count', v_correct_count,
      'wrong_count', v_wrong_count,
      'blank_count', v_blank_count,
      'submitted_at', v_attempt.submitted_at,
      'finalized_at', v_attempt.finalized_at,
      'revision', v_attempt.revision
    );

    if p_mutation_id is not null then
      insert into core.attempt_mutations (
        attempt_id,
        operation,
        mutation_id,
        payload_hash,
        result
      )
      values (
        v_attempt.id,
        'SUBMIT',
        p_mutation_id,
        p_payload_hash,
        v_result
      );
    end if;

    attempt_id := v_attempt.id;
    status := 'GRADED';
    raw_score := v_attempt.raw_score;
    max_score := v_attempt.max_score;
    correct_count := v_correct_count;
    wrong_count := v_wrong_count;
    blank_count := v_blank_count;
    submitted_at := v_attempt.submitted_at;
    finalized_at := v_attempt.finalized_at;
    server_now := v_now;
    revision := v_attempt.revision;
    is_replay := true;
    return next;
    return;
  end if;

  -- Fail closed on empty snapshots, missing private keys, or corrupt options.
  select
    count(*)::integer,
    count(*) filter (where qak.question_version_id is null)::integer,
    count(*) filter (where aa.selected_option_id is not null and qo.id is null)::integer
  into
    v_question_count,
    v_missing_keys,
    v_invalid_options
  from core.attempt_questions as aq
  left join core.attempt_answers as aa
    on aa.attempt_question_id = aq.id
  left join core.question_options as qo
    on qo.id = aa.selected_option_id
   and qo.question_version_id = aq.question_version_id
  left join private.question_answer_keys as qak
    on qak.question_version_id = aq.question_version_id
  where aq.attempt_id = v_attempt.id;

  if v_question_count = 0 then
    raise exception 'attempt has no questions' using errcode = '55000';
  end if;

  if v_missing_keys > 0 then
    raise exception 'question answer key missing' using errcode = '55000';
  end if;

  if v_invalid_options > 0 then
    raise exception 'invalid selected option' using errcode = '55000';
  end if;

  -- Aggregate exact counts and scores using version-matched options & private keys.
  select
    coalesce(sum(aq.points), 0)::numeric(8, 2),
    coalesce(
      sum(
        case
          when qo.id is not null and qo.id = qak.correct_option_id then aq.points
          else 0
        end
      ),
      0
    )::numeric(8, 2),
    count(*) filter (where qo.id is not null and qo.id = qak.correct_option_id)::integer,
    count(*) filter (where qo.id is not null and qo.id <> qak.correct_option_id)::integer,
    count(*) filter (where qo.id is null)::integer
  into
    v_max_score,
    v_raw_score,
    v_correct_count,
    v_wrong_count,
    v_blank_count
  from core.attempt_questions as aq
  left join core.attempt_answers as aa
    on aa.attempt_question_id = aq.id
  left join core.question_options as qo
    on qo.id = aa.selected_option_id
   and qo.question_version_id = aq.question_version_id
  join private.question_answer_keys as qak
    on qak.question_version_id = aq.question_version_id
  where aq.attempt_id = v_attempt.id;

  v_submitted_at := coalesce(v_attempt.submitted_at, v_now);
  v_finalized_at := coalesce(v_attempt.finalized_at, v_now);
  v_new_revision := v_attempt.revision + 1;

  update core.attempts as a
  set
    status = 'GRADED',
    submitted_at = v_submitted_at,
    finalized_at = v_finalized_at,
    raw_score = v_raw_score,
    max_score = v_max_score,
    revision = v_new_revision
  where a.id = v_attempt.id
    and a.status in ('IN_PROGRESS', 'EXPIRED', 'SUBMITTED');

  if p_mutation_id is not null then
    v_result := pg_catalog.jsonb_build_object(
      'status', 'GRADED',
      'raw_score', v_raw_score,
      'max_score', v_max_score,
      'correct_count', v_correct_count,
      'wrong_count', v_wrong_count,
      'blank_count', v_blank_count,
      'submitted_at', v_submitted_at,
      'finalized_at', v_finalized_at,
      'revision', v_new_revision
    );

    insert into core.attempt_mutations (
      attempt_id,
      operation,
      mutation_id,
      payload_hash,
      result
    )
    values (
      v_attempt.id,
      'SUBMIT',
      p_mutation_id,
      p_payload_hash,
      v_result
    );
  end if;

  attempt_id := v_attempt.id;
  status := 'GRADED';
  raw_score := v_raw_score;
  max_score := v_max_score;
  correct_count := v_correct_count;
  wrong_count := v_wrong_count;
  blank_count := v_blank_count;
  submitted_at := v_submitted_at;
  finalized_at := v_finalized_at;
  server_now := v_now;
  revision := v_new_revision;
  is_replay := false;
  return next;
end;
$$;

revoke all on function api.submit_attempt(uuid, text, text)
  from public, anon, authenticated, service_role;
grant execute on function api.submit_attempt(uuid, text, text) to authenticated;

grant attempt_grader to current_user with set true;
grant create on schema api to attempt_grader;
alter function api.submit_attempt(uuid, text, text) owner to attempt_grader;
revoke create on schema api from attempt_grader;
revoke set option for attempt_grader from current_user;
