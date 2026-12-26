-- T037.2: Persist per-question `is_correct` and `awarded_points` into
-- `core.attempt_answers` atomically inside `api.submit_attempt` (distinguishing
-- wrong vs blank rows explicitly via `selected_option_id IS NULL`).
-- Keeps `attempt_grader` strictly column-scoped: INSERT for untouched blanks,
-- UPDATE ONLY on `(is_correct, awarded_points)` — never mutating
-- `selected_option_id`, `is_marked`, `time_spent_seconds`, or `answered_at`.

grant select (is_correct, awarded_points, is_marked, time_spent_seconds, answered_at),
  insert (
    attempt_question_id,
    selected_option_id,
    is_correct,
    awarded_points,
    time_spent_seconds,
    is_marked,
    answered_at
  ),
  update (is_correct, awarded_points)
  on table core.attempt_answers to attempt_grader;

create policy attempt_grader_attempt_answers_insert on core.attempt_answers
  for insert to attempt_grader
  with check (
    exists (
      select 1
      from core.attempt_questions as aq
      join core.attempts as a on a.id = aq.attempt_id
      where aq.id = attempt_question_id
        and a.user_id = (select private.current_user_id())
        and a.status in ('IN_PROGRESS', 'EXPIRED', 'SUBMITTED')
    )
  );

create policy attempt_grader_attempt_answers_update on core.attempt_answers
  for update to attempt_grader
  using (
    exists (
      select 1
      from core.attempt_questions as aq
      join core.attempts as a on a.id = aq.attempt_id
      where aq.id = attempt_question_id
        and a.user_id = (select private.current_user_id())
        and a.status in ('IN_PROGRESS', 'EXPIRED', 'SUBMITTED')
    )
  )
  with check (
    exists (
      select 1
      from core.attempt_questions as aq
      join core.attempts as a on a.id = aq.attempt_id
      where aq.id = attempt_question_id
        and a.user_id = (select private.current_user_id())
        and a.status in ('IN_PROGRESS', 'EXPIRED', 'SUBMITTED')
    )
  );

create or replace function api.submit_attempt(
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

  -- Already-GRADED attempt: return frozen result without re-grading or bumping revision.
  -- Reads counts from the earliest immutable SUBMIT receipt when present, or directly
  -- from the frozen graded rows in `core.attempt_answers` (zero dependency on live keys).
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
        count(*) filter (where aa.is_correct is true)::integer,
        count(*) filter (where aa.selected_option_id is not null and aa.is_correct is false)::integer,
        count(*) filter (where aa.selected_option_id is null)::integer
      into v_correct_count, v_wrong_count, v_blank_count
      from core.attempt_questions as aq
      left join core.attempt_answers as aa
        on aa.attempt_question_id = aq.id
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

  -- Persist per-question grading results for every snapshot question (including
  -- untouched blanks) while keeping existing user fields immutable.
  insert into core.attempt_answers (
    attempt_question_id,
    selected_option_id,
    is_correct,
    awarded_points,
    time_spent_seconds,
    is_marked,
    answered_at
  )
  select
    aq.id,
    null,
    (qo.id is not null and qo.id = qak.correct_option_id),
    case
      when qo.id is not null and qo.id = qak.correct_option_id then aq.points
      else 0::numeric(6, 2)
    end,
    0,
    false,
    null
  from core.attempt_questions as aq
  left join core.attempt_answers as aa
    on aa.attempt_question_id = aq.id
  left join core.question_options as qo
    on qo.id = aa.selected_option_id
   and qo.question_version_id = aq.question_version_id
  join private.question_answer_keys as qak
    on qak.question_version_id = aq.question_version_id
  where aq.attempt_id = v_attempt.id
  on conflict (attempt_question_id) do update
    set is_correct = excluded.is_correct,
        awarded_points = excluded.awarded_points;

  -- Aggregate exact counts and scores from the persisted graded rows.
  select
    coalesce(sum(aq.points), 0)::numeric(8, 2),
    coalesce(sum(aa.awarded_points), 0)::numeric(8, 2),
    count(*) filter (where aa.is_correct is true)::integer,
    count(*) filter (where aa.selected_option_id is not null and aa.is_correct is false)::integer,
    count(*) filter (where aa.selected_option_id is null)::integer
  into
    v_max_score,
    v_raw_score,
    v_correct_count,
    v_wrong_count,
    v_blank_count
  from core.attempt_questions as aq
  join core.attempt_answers as aa
    on aa.attempt_question_id = aq.id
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
