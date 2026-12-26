-- T036.2 (🔒): Dedicated `attempt_answer_writer` role and atomic
-- `api.save_attempt_answers` RPC that locks the attempt row (`FOR UPDATE`),
-- checks owner, revision, option-version match, and deadline using
-- `pg_catalog.clock_timestamp()` AFTER acquiring the lock.
-- When expired, commits `status = 'EXPIRED'` and `finalized_at` without
-- writing any late answers, returning `outcome = 'EXPIRED'` so Hono maps 409.
-- Leaves `attempt_writer` and `attempt_payload_reader` completely untouched.

create role attempt_answer_writer nologin noinherit;

grant usage on schema core, private to attempt_answer_writer;
grant execute on function private.current_user_id() to attempt_answer_writer;

-- Column-level least-privilege grants (zero access to auth, answer keys,
-- question text, explanation, hint, grading flags, or DELETE).
grant select (id, name) on table core.roles to attempt_answer_writer;
grant select (user_id, role_id) on table core.user_roles to attempt_answer_writer;
grant select (id, user_id, status, expires_at, revision, finalized_at),
  update (status, revision, finalized_at)
  on table core.attempts to attempt_answer_writer;
grant select (id, attempt_id, question_version_id)
  on table core.attempt_questions to attempt_answer_writer;
grant select (id, question_version_id)
  on table core.question_options to attempt_answer_writer;
grant select (attempt_question_id, selected_option_id, is_marked, time_spent_seconds, answered_at),
  insert (attempt_question_id, selected_option_id, is_marked, time_spent_seconds, answered_at),
  update (selected_option_id, is_marked, time_spent_seconds, answered_at)
  on table core.attempt_answers to attempt_answer_writer;

-- RLS policies scoped strictly to attempt_answer_writer.
create policy attempt_answer_writer_roles_read on core.roles
  for select to attempt_answer_writer using (true);
create policy attempt_answer_writer_user_roles_read on core.user_roles
  for select to attempt_answer_writer
  using (user_id = (select private.current_user_id()));
create policy attempt_answer_writer_question_options_read on core.question_options
  for select to attempt_answer_writer using (true);

create policy attempt_answer_writer_attempts_read on core.attempts
  for select to attempt_answer_writer
  using (user_id = (select private.current_user_id()));
create policy attempt_answer_writer_attempts_update on core.attempts
  for update to attempt_answer_writer
  using (user_id = (select private.current_user_id()))
  with check (
    user_id = (select private.current_user_id())
    and status in ('IN_PROGRESS', 'EXPIRED')
  );

create policy attempt_answer_writer_attempt_questions_read on core.attempt_questions
  for select to attempt_answer_writer
  using (
    exists (
      select 1
      from core.attempts as a
      where a.id = attempt_id
        and a.user_id = (select private.current_user_id())
    )
  );

create policy attempt_answer_writer_attempt_answers_read on core.attempt_answers
  for select to attempt_answer_writer
  using (
    exists (
      select 1
      from core.attempt_questions as aq
      join core.attempts as a on a.id = aq.attempt_id
      where aq.id = attempt_question_id
        and a.user_id = (select private.current_user_id())
    )
  );
create policy attempt_answer_writer_attempt_answers_insert on core.attempt_answers
  for insert to attempt_answer_writer
  with check (
    exists (
      select 1
      from core.attempt_questions as aq
      join core.attempts as a on a.id = aq.attempt_id
      where aq.id = attempt_question_id
        and a.user_id = (select private.current_user_id())
        and a.status = 'IN_PROGRESS'
    )
  );
create policy attempt_answer_writer_attempt_answers_update on core.attempt_answers
  for update to attempt_answer_writer
  using (
    exists (
      select 1
      from core.attempt_questions as aq
      join core.attempts as a on a.id = aq.attempt_id
      where aq.id = attempt_question_id
        and a.user_id = (select private.current_user_id())
        and a.status = 'IN_PROGRESS'
    )
  )
  with check (
    exists (
      select 1
      from core.attempt_questions as aq
      join core.attempts as a on a.id = aq.attempt_id
      where aq.id = attempt_question_id
        and a.user_id = (select private.current_user_id())
        and a.status = 'IN_PROGRESS'
    )
  );

create function api.save_attempt_answers(
  p_attempt_id uuid,
  p_expected_revision integer,
  p_items jsonb
)
returns table (
  outcome text,
  attempt_id uuid,
  status text,
  revision integer,
  server_now timestamptz,
  saved_count integer
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select private.current_user_id());
  v_has_role boolean;
  v_attempt record;
  v_now timestamptz;
  v_item_count integer;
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

  if p_items is null or pg_catalog.jsonb_typeof(p_items) is distinct from 'array' then
    raise exception 'invalid answer items' using errcode = '22023';
  end if;

  v_item_count := pg_catalog.jsonb_array_length(p_items);
  if v_item_count < 1 or v_item_count > 120 then
    raise exception 'invalid answer items' using errcode = '22023';
  end if;

  -- Structural check using NULL-safe comparisons and CASE-guarded casts so
  -- malformed inputs always raise 22023 (never 22P02).
  select exists (
    select 1
    from pg_catalog.jsonb_array_elements(p_items) as item(val)
    where pg_catalog.jsonb_typeof(item.val) is distinct from 'object'
       or pg_catalog.jsonb_typeof(item.val->'attempt_question_id') is distinct from 'string'
       or not coalesce((item.val->>'attempt_question_id') ~ v_uuid_regex, false)
       -- Require explicit selected_option_id key so omitted field never silently wipes an answer.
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

  -- Reject duplicate attempt_question_id within a single batch (case-insensitive UUID match).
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

  -- Lock the attempt row before checking DB clock, status, and revision.
  select a.id, a.status, a.expires_at, a.revision, a.finalized_at
    into v_attempt
  from core.attempts as a
  where a.id = p_attempt_id
    and a.user_id = v_uid
  for update;

  if not found then
    raise exception 'attempt not found' using errcode = 'P0002';
  end if;

  -- Capture wall-clock time strictly AFTER acquiring the FOR UPDATE lock.
  v_now := pg_catalog.clock_timestamp();

  if v_attempt.status = 'EXPIRED' then
    outcome := 'EXPIRED';
    attempt_id := v_attempt.id;
    status := 'EXPIRED';
    revision := v_attempt.revision;
    server_now := v_now;
    saved_count := 0;
    return next;
    return;
  end if;

  if v_attempt.status <> 'IN_PROGRESS' then
    raise exception 'attempt already finalized' using errcode = '55000';
  end if;

  if v_attempt.expires_at is not null and v_now >= v_attempt.expires_at then
    -- Commit expiry state cleanly without recording any late answer mutations.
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
    return next;
    return;
  end if;

  if v_attempt.revision <> p_expected_revision then
    raise exception 'revision conflict' using errcode = '55000';
  end if;

  -- Verify every attempt_question_id belongs to this attempt and every non-null
  -- selected_option_id belongs to that question's pinned question_version_id.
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

  update core.attempts as a
  set revision = v_attempt.revision + 1
  where a.id = v_attempt.id;

  outcome := 'SAVED';
  attempt_id := v_attempt.id;
  status := 'IN_PROGRESS';
  revision := v_attempt.revision + 1;
  server_now := v_now;
  saved_count := v_item_count;
  return next;
end;
$$;

revoke all on function api.save_attempt_answers(uuid, integer, jsonb)
  from public, anon, authenticated, service_role;
grant execute on function api.save_attempt_answers(uuid, integer, jsonb) to authenticated;

grant attempt_answer_writer to current_user with set true;
grant create on schema api to attempt_answer_writer;
alter function api.save_attempt_answers(uuid, integer, jsonb) owner to attempt_answer_writer;
revoke create on schema api from attempt_answer_writer;
revoke set option for attempt_answer_writer from current_user;
