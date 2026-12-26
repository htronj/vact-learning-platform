-- T036.3 (🔒): Record idempotent `core.attempt_mutations` receipts inside
-- `api.save_attempt_answers` within the same transaction. Replaying the same
-- `(attempt_id, 'SAVE_ANSWERS', mutation_id)` with matching `payload_hash`
-- returns the stored receipt (`is_replay = true`) without writing twice or
-- incrementing revision; mismatched `payload_hash` raises `55000`
-- (`mutation payload conflict`). Zero UPDATE/DELETE grants on `attempt_mutations`.

grant select (attempt_id, operation, mutation_id, payload_hash, result),
  insert (attempt_id, operation, mutation_id, payload_hash, result)
  on table core.attempt_mutations to attempt_answer_writer;

create policy attempt_answer_writer_attempt_mutations_read on core.attempt_mutations
  for select to attempt_answer_writer
  using (
    exists (
      select 1
      from core.attempts as a
      where a.id = attempt_id
        and a.user_id = (select private.current_user_id())
    )
  );

create policy attempt_answer_writer_attempt_mutations_insert on core.attempt_mutations
  for insert to attempt_answer_writer
  with check (
    operation = 'SAVE_ANSWERS'
    and exists (
      select 1
      from core.attempts as a
      where a.id = attempt_id
        and a.user_id = (select private.current_user_id())
        and a.status = 'IN_PROGRESS'
    )
  );

drop function api.save_attempt_answers(uuid, integer, jsonb);

create function api.save_attempt_answers(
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

  -- Lock the attempt row before checking receipts, DB clock, status, and revision.
  select a.id, a.status, a.expires_at, a.revision, a.finalized_at
    into v_attempt
  from core.attempts as a
  where a.id = p_attempt_id
    and a.user_id = v_uid
  for update;

  if not found then
    raise exception 'attempt not found' using errcode = 'P0002';
  end if;

  v_now := pg_catalog.clock_timestamp();

  -- Check mutation receipt FIRST so a valid retry returns the committed result
  -- even if revision later advanced or the attempt subsequently expired/submitted.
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
    update core.attempts as a
    set status = 'EXPIRED',
        finalized_at = coalesce(a.finalized_at, v_now)
    where a.id = v_attempt.id;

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

revoke all on function api.save_attempt_answers(uuid, integer, jsonb, text, text)
  from public, anon, authenticated, service_role;
grant execute on function api.save_attempt_answers(uuid, integer, jsonb, text, text) to authenticated;

grant attempt_answer_writer to current_user with set true;
grant create on schema api to attempt_answer_writer;
alter function api.save_attempt_answers(uuid, integer, jsonb, text, text) owner to attempt_answer_writer;
revoke create on schema api from attempt_answer_writer;
revoke set option for attempt_answer_writer from current_user;
