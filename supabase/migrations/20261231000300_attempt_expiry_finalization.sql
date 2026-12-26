-- T037.4 (🔒): Atomically finalize and grade expired attempts in the same
-- transaction across read (`api.get_attempt_payload`), save
-- (`api.save_attempt_answers`), and submit (`api.submit_attempt`), including
-- offline expiry finalized on reconnect.
-- Delegates grading to `private.finalize_expired_attempt(uuid)` owned by
-- `attempt_grader` so `attempt_payload_reader` and `attempt_answer_writer`
-- retain ZERO direct privileges on `private.question_answer_keys`,
-- `core.attempts.raw_score`, or `core.attempt_answers.(is_correct, awarded_points)`.

grant select (expires_at) on table core.attempts to attempt_grader;

drop policy if exists attempt_grader_attempts_update on core.attempts;
create policy attempt_grader_attempts_update on core.attempts
  for update to attempt_grader
  using (user_id = (select private.current_user_id()))
  with check (
    user_id = (select private.current_user_id())
    and status in ('EXPIRED', 'GRADED')
  );

drop policy if exists attempt_grader_attempt_mutations_insert on core.attempt_mutations;
create policy attempt_grader_attempt_mutations_insert on core.attempt_mutations
  for insert to attempt_grader
  with check (
    operation = 'SUBMIT'
    and exists (
      select 1
      from core.attempts as a
      where a.id = attempt_id
        and a.user_id = (select private.current_user_id())
        and a.status in ('EXPIRED', 'GRADED')
    )
  );

create function private.finalize_expired_attempt(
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

  update core.attempts as a
  set
    status = 'EXPIRED',
    finalized_at = coalesce(v_attempt.finalized_at, v_now),
    raw_score = v_raw_score,
    max_score = v_max_score,
    revision = v_attempt.revision + 1
  where a.id = v_attempt.id
    and a.status = 'IN_PROGRESS';

  return true;
end;
$$;

revoke all on function private.finalize_expired_attempt(uuid)
  from public, anon, authenticated, service_role;
grant execute on function private.finalize_expired_attempt(uuid)
  to attempt_payload_reader, attempt_answer_writer;

grant attempt_grader to current_user with set true;
grant create on schema private to attempt_grader;
alter function private.finalize_expired_attempt(uuid) owner to attempt_grader;
revoke create on schema private from attempt_grader;
revoke set option for attempt_grader from current_user;

-- Upgrade api.get_attempt_payload to VOLATILE so expired reads finalize in the
-- same transaction while keeping zero score/key/grading leakage in the JSON DTO.
create or replace function api.get_attempt_payload(
  p_attempt_id uuid
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select private.current_user_id());
  v_has_role boolean;
  v_attempt record;
  v_questions jsonb;
  v_now timestamptz;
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

  -- Owner-scoped lookup; uniform P0002 prevents cross-user enumeration.
  select
    a.id,
    ev.exam_id,
    e.title as exam_title,
    a.exam_version_id,
    a.mode,
    a.status,
    a.started_at,
    a.expires_at,
    a.max_score,
    a.revision
  into v_attempt
  from core.attempts as a
  left join core.exam_versions as ev on ev.id = a.exam_version_id
  left join core.exams as e on e.id = ev.exam_id
  where a.id = p_attempt_id
    and a.user_id = v_uid;

  if not found then
    raise exception 'attempt not found' using errcode = 'P0002';
  end if;

  v_now := pg_catalog.clock_timestamp();

  if v_attempt.status = 'IN_PROGRESS'
     and v_attempt.expires_at is not null
     and v_now >= v_attempt.expires_at then
    perform private.finalize_expired_attempt(v_attempt.id);

    select a.status, a.revision
    into v_attempt.status, v_attempt.revision
    from core.attempts as a
    where a.id = v_attempt.id
      and a.user_id = v_uid;

    v_now := pg_catalog.clock_timestamp();
  end if;

  select coalesce(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'attempt_question_id', aq.id,
        'sort_order', aq.sort_order,
        'points', aq.points,
        'subject_code', s.code,
        'subject_name', s.name,
        'content', qv.content,
        'difficulty', qv.difficulty,
        'estimated_seconds', qv.estimated_seconds,
        'group_version_id', qv.group_version_id,
        'group_title', gv.title,
        'group_content', gv.content,
        'options', coalesce((
          select pg_catalog.jsonb_agg(
            pg_catalog.jsonb_build_object(
              'id', qo.id,
              'content', qo.content
            )
            order by ord.pos asc
          )
          from pg_catalog.unnest(aq.option_order) with ordinality as ord(opt_id, pos)
          join core.question_options as qo
            on qo.id = ord.opt_id
           and qo.question_version_id = aq.question_version_id
        ), '[]'::jsonb),
        'selected_option_id', aa.selected_option_id,
        'is_marked', coalesce(aa.is_marked, false),
        'time_spent_seconds', coalesce(aa.time_spent_seconds, 0),
        'answered_at', aa.answered_at
      )
      order by aq.sort_order asc
    ),
    '[]'::jsonb
  )
    into v_questions
  from core.attempt_questions as aq
  join core.question_versions as qv on qv.id = aq.question_version_id
  join core.subjects as s on s.id = qv.subject_id
  left join core.question_group_versions as gv on gv.id = qv.group_version_id
  left join core.attempt_answers as aa on aa.attempt_question_id = aq.id
  where aq.attempt_id = v_attempt.id;

  return pg_catalog.jsonb_build_object(
    'attempt_id', v_attempt.id,
    'exam_id', v_attempt.exam_id,
    'exam_title', v_attempt.exam_title,
    'exam_version_id', v_attempt.exam_version_id,
    'mode', v_attempt.mode,
    'status', v_attempt.status,
    'started_at', v_attempt.started_at,
    'expires_at', v_attempt.expires_at,
    'server_now', v_now,
    'max_score', v_attempt.max_score,
    'revision', v_attempt.revision,
    'question_count', pg_catalog.jsonb_array_length(v_questions),
    'questions', v_questions
  );
end;
$$;

-- Upgrade api.save_attempt_answers so expired saves finalize & grade prior
-- valid answers via private.finalize_expired_attempt (zero late answers written).
create or replace function api.save_attempt_answers(
  p_attempt_id uuid,
  p_expected_revision integer,
  p_items jsonb,
  p_mutation_id text default null,
  p_payload_hash text default null
)
returns table (
  outcome text,
  attempt_id uuid,
  status text,
  revision integer,
  server_now timestamptz,
  saved_count integer,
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
  v_now timestamptz;
  v_item_count integer;
  v_new_revision integer;
  v_bad_item boolean;
  v_uuid_regex constant text := '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$';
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

  if p_expected_revision is null or p_expected_revision < 0 then
    raise exception 'invalid expected_revision' using errcode = '22023';
  end if;

  if (p_mutation_id is null) <> (p_payload_hash is null) then
    raise exception 'mutation_id and payload_hash must be paired' using errcode = '22023';
  end if;

  if p_mutation_id is not null then
    if btrim(p_mutation_id) = '' or length(p_mutation_id) > 128 then
      raise exception 'invalid mutation_id' using errcode = '22023';
    end if;
    if btrim(p_payload_hash) = '' or length(p_payload_hash) > 128 then
      raise exception 'invalid payload_hash' using errcode = '22023';
    end if;
  end if;

  if p_items is null or pg_catalog.jsonb_typeof(p_items) is distinct from 'array' then
    raise exception 'invalid answer items' using errcode = '22023';
  end if;

  v_item_count := pg_catalog.jsonb_array_length(p_items);
  if v_item_count < 1 or v_item_count > 120 then
    raise exception 'invalid answer items' using errcode = '22023';
  end if;

  -- Structural check using NULL-safe comparisons and CASE-guarded casts.
  select exists (
    select 1
    from pg_catalog.jsonb_array_elements(p_items) as item(val)
    where pg_catalog.jsonb_typeof(item.val) is distinct from 'object'
       or pg_catalog.jsonb_typeof(item.val->'attempt_question_id') is distinct from 'string'
       or not coalesce((item.val->>'attempt_question_id') ~ v_uuid_regex, false)
       or not (item.val ? 'selected_option_id')
       or not (
         pg_catalog.jsonb_typeof(item.val->'selected_option_id') = 'null'
         or (
           pg_catalog.jsonb_typeof(item.val->'selected_option_id') = 'string'
           and coalesce((item.val->>'selected_option_id') ~ v_uuid_regex, false)
         )
       )
       or pg_catalog.jsonb_typeof(item.val->'is_marked') is distinct from 'boolean'
       or not (
         (item.val->'time_spent_seconds') is null
         or pg_catalog.jsonb_typeof(item.val->'time_spent_seconds') = 'null'
         or case
           when pg_catalog.jsonb_typeof(item.val->'time_spent_seconds') = 'number'
             and coalesce((item.val->>'time_spent_seconds') ~ '^[0-9]+$', false)
             then (item.val->>'time_spent_seconds')::numeric between 0 and 86400
           else false
         end
       )
  ) into v_bad_item;

  if v_bad_item then
    raise exception 'invalid answer items' using errcode = '22023';
  end if;

  if exists (
    select 1
    from (
      select (item.val->>'attempt_question_id')::uuid as aq_id
      from pg_catalog.jsonb_array_elements(p_items) as item(val)
    ) as supplied
    group by supplied.aq_id
    having count(*) > 1
  ) then
    raise exception 'invalid answer items' using errcode = '22023';
  end if;

  select
    a.id,
    a.user_id,
    a.status,
    a.expires_at,
    a.revision,
    a.finalized_at
  into v_attempt
  from core.attempts as a
  where a.id = p_attempt_id
    and a.user_id = v_uid
  for update;

  if not found then
    raise exception 'attempt not found' using errcode = 'P0002';
  end if;

  v_now := pg_catalog.clock_timestamp();

  -- Idempotent SAVE_ANSWERS replay check strictly after lock and before expiry/revision.
  if p_mutation_id is not null then
    select m.payload_hash, m.result
    into v_existing
    from core.attempt_mutations as m
    where m.attempt_id = v_attempt.id
      and m.operation = 'SAVE_ANSWERS'
      and m.mutation_id = p_mutation_id;

    if found then
      if v_existing.payload_hash is distinct from p_payload_hash then
        raise exception 'mutation payload conflict' using errcode = '55000';
      end if;

      outcome := v_existing.result->>'outcome';
      attempt_id := v_attempt.id;
      status := v_existing.result->>'status';
      revision := (v_existing.result->>'revision')::integer;
      server_now := v_now;
      saved_count := (v_existing.result->>'saved_count')::integer;
      is_replay := true;
      return next;
      return;
    end if;
  end if;

  if v_attempt.status = 'EXPIRED' then
    outcome := 'EXPIRED';
    attempt_id := v_attempt.id;
    status := 'EXPIRED';
    revision := v_attempt.revision;
    server_now := v_now;
    saved_count := 0;
    is_replay := false;
    return next;
    return;
  end if;

  if v_attempt.status <> 'IN_PROGRESS' then
    raise exception 'attempt already finalized' using errcode = '55000';
  end if;

  if v_attempt.expires_at is not null and v_now >= v_attempt.expires_at then
    perform private.finalize_expired_attempt(v_attempt.id);

    select a.status, a.revision
    into v_attempt.status, v_attempt.revision
    from core.attempts as a
    where a.id = v_attempt.id
      and a.user_id = v_uid;

    outcome := 'EXPIRED';
    attempt_id := v_attempt.id;
    status := v_attempt.status;
    revision := v_attempt.revision;
    server_now := v_now;
    saved_count := 0;
    is_replay := false;
    return next;
    return;
  end if;

  if v_attempt.revision <> p_expected_revision then
    raise exception 'revision conflict' using errcode = '55000';
  end if;

  if exists (
    select 1
    from pg_catalog.jsonb_array_elements(p_items) as item(val)
    left join core.attempt_questions as aq
      on aq.id = (item.val->>'attempt_question_id')::uuid
     and aq.attempt_id = v_attempt.id
    where aq.id is null
       or (
         pg_catalog.jsonb_typeof(item.val->'selected_option_id') = 'string'
         and not exists (
           select 1
           from core.question_options as qo
           where qo.id = (item.val->>'selected_option_id')::uuid
             and qo.question_version_id = aq.question_version_id
         )
       )
  ) then
    raise exception 'invalid answer item' using errcode = '22023';
  end if;

  insert into core.attempt_answers as aa (
    attempt_question_id,
    selected_option_id,
    is_marked,
    time_spent_seconds,
    answered_at
  )
  select
    (item.val->>'attempt_question_id')::uuid,
    case
      when pg_catalog.jsonb_typeof(item.val->'selected_option_id') = 'string'
        then (item.val->>'selected_option_id')::uuid
      else null
    end,
    (item.val->>'is_marked')::boolean,
    case
      when pg_catalog.jsonb_typeof(item.val->'time_spent_seconds') = 'number'
        then (item.val->>'time_spent_seconds')::integer
      else 0
    end,
    case
      when pg_catalog.jsonb_typeof(item.val->'selected_option_id') = 'string'
        then v_now
      else null
    end
  from pg_catalog.jsonb_array_elements(p_items) as item(val)
  on conflict (attempt_question_id) do update
    set selected_option_id = excluded.selected_option_id,
        is_marked = excluded.is_marked,
        time_spent_seconds = greatest(aa.time_spent_seconds, excluded.time_spent_seconds),
        answered_at = case
          when excluded.selected_option_id is null then null
          when aa.selected_option_id is not distinct from excluded.selected_option_id
            then coalesce(aa.answered_at, v_now)
          else v_now
        end;

  v_new_revision := v_attempt.revision + 1;

  update core.attempts as a
  set revision = v_new_revision
  where a.id = v_attempt.id;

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
      'SAVE_ANSWERS',
      p_mutation_id,
      p_payload_hash,
      pg_catalog.jsonb_build_object(
        'outcome', 'SAVED',
        'status', 'IN_PROGRESS',
        'revision', v_new_revision,
        'saved_count', v_item_count
      )
    );
  end if;

  outcome := 'SAVED';
  attempt_id := v_attempt.id;
  status := 'IN_PROGRESS';
  revision := v_new_revision;
  server_now := v_now;
  saved_count := v_item_count;
  is_replay := false;
  return next;
end;
$$;

-- Upgrade api.submit_attempt to preserve status='EXPIRED' on past-deadline
-- attempts (including direct submit after offline expiry) and replay already
-- finalized EXPIRED attempts without re-grading or bumping revision.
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
    raw_score := v_attempt.raw_score;
    max_score := v_attempt.max_score;
    correct_count := v_correct_count;
    wrong_count := v_wrong_count;
    blank_count := v_blank_count;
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
