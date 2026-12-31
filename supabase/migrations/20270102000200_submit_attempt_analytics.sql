-- T040.2 (🔒): Atomically record subject accuracy (`core.student_subject_stats`)
-- and daily learning stats (`core.daily_learning_stats`) inside the same
-- transaction as grading across BOTH finalization paths:
--   1. `api.submit_attempt(uuid, text, text)` (first-time grading only; never replays)
--   2. `private.finalize_expired_attempt(uuid)` (IN_PROGRESS -> EXPIRED transition only)
-- Blank answers remain tracked separately and are never counted as wrong.
-- `study_date` is derived in UTC (`(p_finalized_at at time zone 'UTC')::date`)
-- to stay deterministic across DB sessions until per-user timezone policy is approved.
-- Any SQL failure while recording analytics rolls back grading, attempt status,
-- mutation receipts, and stats atomically.

grant select (id, subject_id) on table core.question_versions to attempt_grader;
grant select (started_at) on table core.attempts to attempt_grader;
grant select (duration_minutes) on table core.exam_versions to attempt_grader;
grant select (time_spent_seconds) on table core.attempt_answers to attempt_grader;

drop policy if exists attempt_grader_question_versions_read on core.question_versions;
create policy attempt_grader_question_versions_read on core.question_versions
  for select to attempt_grader using (true);

grant select, insert, update on table core.student_subject_stats to attempt_grader;
drop policy if exists attempt_grader_student_subject_stats_read on core.student_subject_stats;
create policy attempt_grader_student_subject_stats_read on core.student_subject_stats
  for select to attempt_grader
  using (user_id = (select private.current_user_id()));
drop policy if exists attempt_grader_student_subject_stats_insert on core.student_subject_stats;
create policy attempt_grader_student_subject_stats_insert on core.student_subject_stats
  for insert to attempt_grader
  with check (user_id = (select private.current_user_id()));
drop policy if exists attempt_grader_student_subject_stats_update on core.student_subject_stats;
create policy attempt_grader_student_subject_stats_update on core.student_subject_stats
  for update to attempt_grader
  using (user_id = (select private.current_user_id()))
  with check (user_id = (select private.current_user_id()));

grant select, insert, update on table core.daily_learning_stats to attempt_grader;
drop policy if exists attempt_grader_daily_learning_stats_read on core.daily_learning_stats;
create policy attempt_grader_daily_learning_stats_read on core.daily_learning_stats
  for select to attempt_grader
  using (user_id = (select private.current_user_id()));
drop policy if exists attempt_grader_daily_learning_stats_insert on core.daily_learning_stats;
create policy attempt_grader_daily_learning_stats_insert on core.daily_learning_stats
  for insert to attempt_grader
  with check (user_id = (select private.current_user_id()));
drop policy if exists attempt_grader_daily_learning_stats_update on core.daily_learning_stats;
create policy attempt_grader_daily_learning_stats_update on core.daily_learning_stats
  for update to attempt_grader
  using (user_id = (select private.current_user_id()))
  with check (user_id = (select private.current_user_id()));

-- Invoker-rights helper executed inside `attempt_grader` DEFINER RPCs.
create function private.record_attempt_analytics(
  p_attempt_id uuid,
  p_finalized_at timestamptz
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_uid uuid := (select private.current_user_id());
  v_attempt record;
  v_study_date date;
  v_questions_answered integer;
  v_correct_count integer;
  v_wrong_count integer;
  v_blank_count integer;
  v_recorded_seconds integer;
  v_study_seconds integer;
begin
  if v_uid is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;

  if p_attempt_id is null or p_finalized_at is null then
    raise exception 'attempt_id and finalized_at are required' using errcode = '22023';
  end if;

  select
    a.id,
    a.user_id,
    a.status,
    a.raw_score,
    a.started_at,
    ev.duration_minutes
  into v_attempt
  from core.attempts as a
  left join core.exam_versions as ev on ev.id = a.exam_version_id
  where a.id = p_attempt_id
    and a.user_id = v_uid
    and a.status in ('EXPIRED', 'GRADED')
    and a.raw_score is not null;

  if not found then
    raise exception 'finalized attempt not found for analytics' using errcode = '55000';
  end if;

  -- Upsert subject aggregates in deterministic subject_id lock order.
  insert into core.student_subject_stats (
    user_id,
    subject_id,
    total_answered,
    total_correct,
    total_wrong,
    total_blank,
    accuracy,
    updated_at
  )
  select
    v_uid,
    s.subject_id,
    s.answered_count,
    s.correct_count,
    s.wrong_count,
    s.blank_count,
    case
      when s.answered_count = 0 then null
      else pg_catalog.round((s.correct_count::numeric * 100) / s.answered_count, 2)
    end,
    p_finalized_at
  from (
    select
      qv.subject_id,
      count(*) filter (where aa.selected_option_id is not null)::integer as answered_count,
      count(*) filter (where aa.selected_option_id is not null and aa.is_correct is true)::integer as correct_count,
      count(*) filter (where aa.selected_option_id is not null and aa.is_correct is false)::integer as wrong_count,
      count(*) filter (where aa.selected_option_id is null)::integer as blank_count
    from core.attempt_questions as aq
    join core.question_versions as qv
      on qv.id = aq.question_version_id
    left join core.attempt_answers as aa
      on aa.attempt_question_id = aq.id
    where aq.attempt_id = v_attempt.id
    group by qv.subject_id
  ) as s
  order by s.subject_id
  on conflict (user_id, subject_id) do update
    set
      total_answered = core.student_subject_stats.total_answered + excluded.total_answered,
      total_correct = core.student_subject_stats.total_correct + excluded.total_correct,
      total_wrong = core.student_subject_stats.total_wrong + excluded.total_wrong,
      total_blank = core.student_subject_stats.total_blank + excluded.total_blank,
      accuracy = case
        when (core.student_subject_stats.total_answered + excluded.total_answered) = 0 then null
        else pg_catalog.round(
          ((core.student_subject_stats.total_correct + excluded.total_correct)::numeric * 100)
          / (core.student_subject_stats.total_answered + excluded.total_answered),
          2
        )
      end,
      updated_at = p_finalized_at;

  -- Upsert daily aggregates keyed by UTC date of finalization.
  select
    count(*) filter (where aa.selected_option_id is not null)::integer,
    count(*) filter (where aa.selected_option_id is not null and aa.is_correct is true)::integer,
    count(*) filter (where aa.selected_option_id is not null and aa.is_correct is false)::integer,
    count(*) filter (where aa.selected_option_id is null)::integer,
    coalesce(sum(aa.time_spent_seconds), 0)::integer
  into
    v_questions_answered,
    v_correct_count,
    v_wrong_count,
    v_blank_count,
    v_recorded_seconds
  from core.attempt_questions as aq
  left join core.attempt_answers as aa
    on aa.attempt_question_id = aq.id
  where aq.attempt_id = v_attempt.id;

  v_study_seconds := case
    when v_recorded_seconds > 0 then v_recorded_seconds
    else greatest(
      0::numeric,
      least(
        coalesce(v_attempt.duration_minutes::numeric * 60, 86400::numeric),
        pg_catalog.floor(
          extract(epoch from (p_finalized_at - v_attempt.started_at))
        )
      )
    )::integer
  end;

  v_study_date := (p_finalized_at at time zone 'UTC')::date;

  insert into core.daily_learning_stats (
    user_id,
    study_date,
    questions_answered,
    correct_count,
    wrong_count,
    blank_count,
    study_seconds,
    updated_at
  )
  values (
    v_uid,
    v_study_date,
    v_questions_answered,
    v_correct_count,
    v_wrong_count,
    v_blank_count,
    v_study_seconds,
    p_finalized_at
  )
  on conflict (user_id, study_date) do update
    set
      questions_answered = core.daily_learning_stats.questions_answered + excluded.questions_answered,
      correct_count = core.daily_learning_stats.correct_count + excluded.correct_count,
      wrong_count = core.daily_learning_stats.wrong_count + excluded.wrong_count,
      blank_count = core.daily_learning_stats.blank_count + excluded.blank_count,
      study_seconds = core.daily_learning_stats.study_seconds + excluded.study_seconds,
      updated_at = p_finalized_at;
end;
$$;

revoke all on function private.record_attempt_analytics(uuid, timestamptz)
  from public, anon, authenticated, service_role;
grant execute on function private.record_attempt_analytics(uuid, timestamptz)
  to attempt_grader;

-- Wire atomic analytics update into private.finalize_expired_attempt(uuid).
create or replace function private.finalize_expired_attempt(
  p_attempt_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select private.current_user_id());
  v_attempt record;
  v_now timestamptz;
  v_finalized_at timestamptz;
  v_question_count integer;
  v_missing_keys integer;
  v_invalid_options integer;
  v_max_score numeric(8, 2);
  v_raw_score numeric(8, 2);
begin
  if v_uid is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;

  if p_attempt_id is null then
    return false;
  end if;

  select
    a.id,
    a.status,
    a.expires_at,
    a.finalized_at,
    a.revision
  into v_attempt
  from core.attempts as a
  where a.id = p_attempt_id
    and a.user_id = v_uid
  for update;

  if not found then
    return false;
  end if;

  v_now := pg_catalog.clock_timestamp();

  if v_attempt.status <> 'IN_PROGRESS'
     or v_attempt.expires_at is null
     or v_now < v_attempt.expires_at then
    return false;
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

  -- Grade ONLY already-saved valid answers; untouched questions materialize as blanks.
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

  select
    coalesce(sum(aq.points), 0)::numeric(8, 2),
    coalesce(sum(aa.awarded_points), 0)::numeric(8, 2)
  into v_max_score, v_raw_score
  from core.attempt_questions as aq
  join core.attempt_answers as aa
    on aa.attempt_question_id = aq.id
  where aq.attempt_id = v_attempt.id;

  v_finalized_at := coalesce(v_attempt.finalized_at, v_now);

  update core.attempts as a
  set
    status = 'EXPIRED',
    finalized_at = v_finalized_at,
    raw_score = v_raw_score,
    max_score = v_max_score,
    revision = v_attempt.revision + 1
  where a.id = v_attempt.id
    and a.status = 'IN_PROGRESS';

  perform private.record_attempt_analytics(v_attempt.id, v_finalized_at);

  return true;
end;
$$;

-- Wire atomic analytics update into api.submit_attempt(uuid, text, text)
-- preserving the 12-column signature, `for update of a`, and score_release_at masking.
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
  v_score_released boolean;
  v_question_count integer;
  v_missing_keys integer;
  v_invalid_options integer;
  v_max_score numeric(8, 2);
  v_raw_score numeric(8, 2);
  v_correct_count integer;
  v_wrong_count integer;
  v_blank_count integer;
  v_target_status text;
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

  select
    a.id,
    a.user_id,
    a.status,
    a.expires_at,
    a.submitted_at,
    a.finalized_at,
    a.raw_score,
    a.max_score,
    a.revision,
    ev.score_release_at
  into v_attempt
  from core.attempts as a
  left join core.exam_versions as ev on ev.id = a.exam_version_id
  where a.id = p_attempt_id
    and a.user_id = v_uid
  for update of a;

  if not found then
    raise exception 'attempt not found' using errcode = 'P0002';
  end if;

  v_now := pg_catalog.clock_timestamp();
  v_score_released := (
    v_attempt.score_release_at is null
    or v_now >= v_attempt.score_release_at
  );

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
      raw_score := case when v_score_released then (v_existing.result->>'raw_score')::numeric(8, 2) else null end;
      max_score := (v_existing.result->>'max_score')::numeric(8, 2);
      correct_count := case when v_score_released then (v_existing.result->>'correct_count')::integer else null end;
      wrong_count := case when v_score_released then (v_existing.result->>'wrong_count')::integer else null end;
      blank_count := case when v_score_released then (v_existing.result->>'blank_count')::integer else null end;
      submitted_at := (v_existing.result->>'submitted_at')::timestamptz;
      finalized_at := (v_existing.result->>'finalized_at')::timestamptz;
      server_now := v_now;
      revision := (v_existing.result->>'revision')::integer;
      is_replay := true;
      return next;
      return;
    end if;
  end if;

  -- Already-finalized (GRADED or already-scored EXPIRED) attempt: replay frozen result.
  if v_attempt.status = 'GRADED'
     or (v_attempt.status = 'EXPIRED' and v_attempt.raw_score is not null) then
    select m.result
    into v_prior_receipt
    from core.attempt_mutations as m
    where m.attempt_id = v_attempt.id
      and m.operation = 'SUBMIT'
    order by m.created_at asc, m.mutation_id asc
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

    v_submitted_at := coalesce(v_attempt.submitted_at, v_attempt.finalized_at);
    v_result := pg_catalog.jsonb_build_object(
      'status', v_attempt.status,
      'raw_score', v_attempt.raw_score,
      'max_score', v_attempt.max_score,
      'correct_count', v_correct_count,
      'wrong_count', v_wrong_count,
      'blank_count', v_blank_count,
      'submitted_at', v_submitted_at,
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
    status := v_attempt.status;
    raw_score := case when v_score_released then v_attempt.raw_score else null end;
    max_score := v_attempt.max_score;
    correct_count := case when v_score_released then v_correct_count else null end;
    wrong_count := case when v_score_released then v_wrong_count else null end;
    blank_count := case when v_score_released then v_blank_count else null end;
    submitted_at := v_submitted_at;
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

  v_target_status := case
    when v_attempt.status = 'EXPIRED'
      or (v_attempt.expires_at is not null and v_now >= v_attempt.expires_at)
      then 'EXPIRED'
    else 'GRADED'
  end;
  v_submitted_at := coalesce(v_attempt.submitted_at, v_now);
  v_finalized_at := coalesce(v_attempt.finalized_at, v_now);
  v_new_revision := v_attempt.revision + 1;

  update core.attempts as a
  set
    status = v_target_status,
    submitted_at = v_submitted_at,
    finalized_at = v_finalized_at,
    raw_score = v_raw_score,
    max_score = v_max_score,
    revision = v_new_revision
  where a.id = v_attempt.id
    and a.status in ('IN_PROGRESS', 'EXPIRED', 'SUBMITTED');

  perform private.record_attempt_analytics(v_attempt.id, v_finalized_at);

  if p_mutation_id is not null then
    v_result := pg_catalog.jsonb_build_object(
      'status', v_target_status,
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
  status := v_target_status;
  raw_score := case when v_score_released then v_raw_score else null end;
  max_score := v_max_score;
  correct_count := case when v_score_released then v_correct_count else null end;
  wrong_count := case when v_score_released then v_wrong_count else null end;
  blank_count := case when v_score_released then v_blank_count else null end;
  submitted_at := v_submitted_at;
  finalized_at := v_finalized_at;
  server_now := v_now;
  revision := v_new_revision;
  is_replay := false;
  return next;
end;
$$;
