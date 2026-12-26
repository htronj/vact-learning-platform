-- T032.4 (🔒): Enforce `start_key` + `start_payload_hash` idempotency in
-- `api.start_attempt`. Replaying the same `(user_id, start_key)` with the
-- same `start_payload_hash` returns the existing attempt with `is_replay = true`
-- without creating new rows; a mismatched hash raises `55000`
-- (`idempotency key conflict`). Keeps `attempt_writer` minimal-privilege,
-- `search_path = ''`, and `EXECUTE` restricted to `authenticated`.

grant select (start_key, start_payload_hash),
  insert (start_key, start_payload_hash)
  on table core.attempts to attempt_writer;

drop function api.start_attempt(uuid, text, uuid, jsonb);

create function api.start_attempt(
  p_exam_id uuid,
  p_mode text default 'EXAM',
  p_exam_version_id uuid default null,
  p_snapshot_order jsonb default null,
  p_start_key text default null,
  p_start_payload_hash text default null
)
returns table (
  attempt_id uuid,
  exam_id uuid,
  exam_version_id uuid,
  mode text,
  status text,
  started_at timestamptz,
  expires_at timestamptz,
  server_now timestamptz,
  max_score numeric,
  revision integer,
  question_count integer,
  is_replay boolean
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select private.current_user_id());
  v_has_role boolean;
  v_existing record;
  v_exam record;
  v_version record;
  v_question_count integer;
  v_max_score numeric;
  v_started_at timestamptz;
  v_expires_at timestamptz;
  v_attempt_id uuid;
  v_order_count integer;
  v_bad_item boolean;
  v_constraint text;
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

  if p_exam_id is null then
    raise exception 'exam_id is required' using errcode = '22023';
  end if;

  if p_mode is null or p_mode not in (
    'EXAM',
    'TOPIC_PRACTICE',
    'CUSTOM_PRACTICE',
    'WEAK_TOPIC',
    'MISTAKE_REVIEW',
    'DIAGNOSTIC'
  ) then
    raise exception 'invalid attempt mode' using errcode = '22023';
  end if;

  if (p_start_key is null) <> (p_start_payload_hash is null) then
    raise exception 'idempotency key and payload hash must be paired' using errcode = '22023';
  end if;

  if p_start_key is not null then
    if btrim(p_start_key) = '' or length(p_start_key) > 128 then
      raise exception 'invalid idempotency key' using errcode = '22023';
    end if;

    if btrim(p_start_payload_hash) = '' or length(p_start_payload_hash) > 128 then
      raise exception 'invalid start payload hash' using errcode = '22023';
    end if;

    -- Replay lookup runs before exam/version/snapshot checks so a valid retry
    -- still returns the original attempt if exam metadata later changes.
    select
      a.id,
      ev.exam_id,
      a.exam_version_id,
      a.mode,
      a.status,
      a.started_at,
      a.expires_at,
      a.max_score,
      a.revision,
      a.start_payload_hash
    into v_existing
    from core.attempts as a
    left join core.exam_versions as ev on ev.id = a.exam_version_id
    where a.user_id = v_uid
      and a.start_key = p_start_key;

    if found then
      if v_existing.start_payload_hash is distinct from p_start_payload_hash then
        raise exception 'idempotency key conflict' using errcode = '55000';
      end if;

      attempt_id := v_existing.id;
      exam_id := v_existing.exam_id;
      exam_version_id := v_existing.exam_version_id;
      mode := v_existing.mode;
      status := v_existing.status;
      started_at := v_existing.started_at;
      expires_at := v_existing.expires_at;
      server_now := now();
      max_score := v_existing.max_score;
      revision := v_existing.revision;
      question_count := (
        select count(*)::integer
        from core.attempt_questions as aq
        where aq.attempt_id = v_existing.id
      );
      is_replay := true;
      return next;
      return;
    end if;
  end if;

  -- Only published exams can be started; uniform P0002 prevents draft enumeration.
  select e.id, e.status
    into v_exam
  from core.exams as e
  where e.id = p_exam_id
    and e.status = 'published';

  if not found then
    raise exception 'exam not found' using errcode = 'P0002';
  end if;

  if p_exam_version_id is not null then
    select ev.id, ev.duration_minutes
      into v_version
    from core.exam_versions as ev
    where ev.id = p_exam_version_id
      and ev.exam_id = v_exam.id
      and ev.version_status = 'published';
  else
    select ev.id, ev.duration_minutes
      into v_version
    from core.exam_versions as ev
    where ev.exam_id = v_exam.id
      and ev.version_status = 'published'
    order by ev.version_no desc
    limit 1;
  end if;

  if not found then
    raise exception 'exam not found' using errcode = 'P0002';
  end if;

  select count(*)::integer, coalesce(sum(eq.points), 0::numeric)
    into v_question_count, v_max_score
  from core.exam_sections as es
  join core.exam_questions as eq on eq.exam_section_id = es.id
  where es.exam_version_id = v_version.id;

  if v_question_count = 0 then
    raise exception 'exam version has no questions' using errcode = '55000';
  end if;

  if exists (
    select 1
    from core.exam_sections as es
    join core.exam_questions as eq on eq.exam_section_id = es.id
    join core.question_versions as qv on qv.id = eq.question_version_id
    join core.questions as q on q.id = qv.question_id
    where es.exam_version_id = v_version.id
      and (qv.version_status <> 'published' or q.status <> 'published')
  ) then
    raise exception 'exam contains unpublished question version' using errcode = '55000';
  end if;

  if exists (
    select 1
    from core.exam_sections as es
    join core.exam_questions as eq on eq.exam_section_id = es.id
    join core.question_versions as qv on qv.id = eq.question_version_id
    join core.question_group_versions as gv on gv.id = qv.group_version_id
    join core.question_groups as qg on qg.id = gv.group_id
    where es.exam_version_id = v_version.id
      and qv.group_version_id is not null
      and (gv.version_status <> 'published' or qg.status <> 'published')
  ) then
    raise exception 'exam contains unpublished question group version' using errcode = '55000';
  end if;

  if p_snapshot_order is not null then
    if pg_catalog.jsonb_typeof(p_snapshot_order) <> 'array' then
      raise exception 'invalid snapshot order' using errcode = '22023';
    end if;

    v_order_count := pg_catalog.jsonb_array_length(p_snapshot_order);
    if v_order_count <> v_question_count then
      raise exception 'invalid snapshot order' using errcode = '22023';
    end if;

    -- Structural check: every entry has valid UUID exam_question_id and JSON array of UUID option_order.
    select exists (
      select 1
      from pg_catalog.jsonb_array_elements(p_snapshot_order) as item(val)
      where pg_catalog.jsonb_typeof(item.val) is distinct from 'object'
         or pg_catalog.jsonb_typeof(item.val->'exam_question_id') is distinct from 'string'
         or not coalesce((item.val->>'exam_question_id') ~ v_uuid_regex, false)
         or pg_catalog.jsonb_typeof(item.val->'option_order') is distinct from 'array'
         or exists (
           select 1
           from pg_catalog.jsonb_array_elements(item.val->'option_order') as opt(val)
           where pg_catalog.jsonb_typeof(opt.val) is distinct from 'string'
              or not coalesce((opt.val#>>'{}') ~ v_uuid_regex, false)
         )
    ) into v_bad_item;

    if v_bad_item then
      raise exception 'invalid snapshot order' using errcode = '22023';
    end if;

    -- Question bijection: no duplicates, missing, or foreign exam_question_ids.
    if exists (
      select 1
      from (
        select (item.val->>'exam_question_id')::uuid as eq_id
        from pg_catalog.jsonb_array_elements(p_snapshot_order) as item(val)
      ) as supplied
      group by supplied.eq_id
      having count(*) > 1
    ) then
      raise exception 'invalid snapshot order' using errcode = '22023';
    end if;

    if exists (
      select 1
      from (
        select eq.id as eq_id
        from core.exam_sections as es
        join core.exam_questions as eq on eq.exam_section_id = es.id
        where es.exam_version_id = v_version.id
      ) as expected
      full outer join (
        select (item.val->>'exam_question_id')::uuid as eq_id
        from pg_catalog.jsonb_array_elements(p_snapshot_order) as item(val)
      ) as supplied on supplied.eq_id = expected.eq_id
      where expected.eq_id is null or supplied.eq_id is null
    ) then
      raise exception 'invalid snapshot order' using errcode = '22023';
    end if;

    -- Option bijection per question: exact match (no duplicates, missing, or foreign options).
    if exists (
      select 1
      from pg_catalog.jsonb_array_elements(p_snapshot_order) as item(val)
      join core.exam_questions as eq on eq.id = (item.val->>'exam_question_id')::uuid
      where (
        select count(*)
        from pg_catalog.jsonb_array_elements_text(item.val->'option_order') as o(id_text)
      ) <> (
        select count(*)
        from core.question_options as qo
        where qo.question_version_id = eq.question_version_id
      )
      or (
        select count(distinct o.id_text::uuid)
        from pg_catalog.jsonb_array_elements_text(item.val->'option_order') as o(id_text)
      ) <> (
        select count(*)
        from core.question_options as qo
        where qo.question_version_id = eq.question_version_id
      )
      or exists (
        select 1
        from pg_catalog.jsonb_array_elements_text(item.val->'option_order') as o(id_text)
        where not exists (
          select 1
          from core.question_options as qo
          where qo.question_version_id = eq.question_version_id
            and qo.id = o.id_text::uuid
        )
      )
    ) then
      raise exception 'invalid snapshot order' using errcode = '22023';
    end if;

    -- Shared-stimulus contiguity: items sharing group_version_id must stay contiguous.
    if exists (
      select 1
      from pg_catalog.jsonb_array_elements(p_snapshot_order) with ordinality as item(val, pos)
      join core.exam_questions as eq on eq.id = (item.val->>'exam_question_id')::uuid
      join core.question_versions as qv on qv.id = eq.question_version_id
      where qv.group_version_id is not null
      group by qv.group_version_id
      having max(item.pos) - min(item.pos) + 1 <> count(*)
    ) then
      raise exception 'invalid snapshot order' using errcode = '22023';
    end if;
  end if;

  v_started_at := now();
  v_expires_at := case
    when v_version.duration_minutes is not null
      then v_started_at + pg_catalog.make_interval(mins => v_version.duration_minutes)
    else null
  end;

  begin
    insert into core.attempts (
      user_id,
      exam_version_id,
      mode,
      status,
      started_at,
      expires_at,
      max_score,
      revision,
      start_key,
      start_payload_hash
    )
    values (
      v_uid,
      v_version.id,
      p_mode,
      'IN_PROGRESS',
      v_started_at,
      v_expires_at,
      v_max_score,
      0,
      p_start_key,
      p_start_payload_hash
    )
    returning id into v_attempt_id;
  exception
    when unique_violation then
      get stacked diagnostics v_constraint = constraint_name;
      if p_start_key is null or v_constraint <> 'uq_attempts_user_start_key' then
        raise;
      end if;

      select
        a.id,
        ev.exam_id,
        a.exam_version_id,
        a.mode,
        a.status,
        a.started_at,
        a.expires_at,
        a.max_score,
        a.revision,
        a.start_payload_hash
      into v_existing
      from core.attempts as a
      left join core.exam_versions as ev on ev.id = a.exam_version_id
      where a.user_id = v_uid
        and a.start_key = p_start_key;

      if not found then
        raise;
      end if;

      if v_existing.start_payload_hash is distinct from p_start_payload_hash then
        raise exception 'idempotency key conflict' using errcode = '55000';
      end if;

      attempt_id := v_existing.id;
      exam_id := v_existing.exam_id;
      exam_version_id := v_existing.exam_version_id;
      mode := v_existing.mode;
      status := v_existing.status;
      started_at := v_existing.started_at;
      expires_at := v_existing.expires_at;
      server_now := now();
      max_score := v_existing.max_score;
      revision := v_existing.revision;
      question_count := (
        select count(*)::integer
        from core.attempt_questions as aq
        where aq.attempt_id = v_existing.id
      );
      is_replay := true;
      return next;
      return;
  end;

  if p_snapshot_order is not null then
    insert into core.attempt_questions (
      attempt_id, question_version_id, exam_question_id, sort_order, points, option_order
    )
    select
      v_attempt_id,
      eq.question_version_id,
      eq.id,
      item.pos::integer,
      eq.points,
      coalesce((
        select pg_catalog.array_agg(opt.id_text::uuid order by opt.ord asc)
        from pg_catalog.jsonb_array_elements_text(item.val->'option_order') with ordinality as opt(id_text, ord)
      ), '{}'::uuid[])
    from pg_catalog.jsonb_array_elements(p_snapshot_order) with ordinality as item(val, pos)
    join core.exam_questions as eq on eq.id = (item.val->>'exam_question_id')::uuid
    order by item.pos asc;
  else
    insert into core.attempt_questions (
      attempt_id, question_version_id, exam_question_id, sort_order, points, option_order
    )
    select
      v_attempt_id,
      eq.question_version_id,
      eq.id,
      row_number() over (order by es.sort_order asc, eq.sort_order asc)::integer,
      eq.points,
      coalesce((
        select pg_catalog.array_agg(qo.id order by qo.sort_order asc)
        from core.question_options as qo
        where qo.question_version_id = eq.question_version_id
      ), '{}'::uuid[])
    from core.exam_sections as es
    join core.exam_questions as eq on eq.exam_section_id = es.id
    where es.exam_version_id = v_version.id
    order by es.sort_order asc, eq.sort_order asc;
  end if;

  attempt_id := v_attempt_id;
  exam_id := v_exam.id;
  exam_version_id := v_version.id;
  mode := p_mode;
  status := 'IN_PROGRESS';
  started_at := v_started_at;
  expires_at := v_expires_at;
  server_now := v_started_at;
  max_score := v_max_score;
  revision := 0;
  question_count := v_question_count;
  is_replay := false;
  return next;
end;
$$;

revoke all on function api.start_attempt(uuid, text, uuid, jsonb, text, text)
  from public, anon, authenticated, service_role;
grant execute on function api.start_attempt(uuid, text, uuid, jsonb, text, text) to authenticated;

grant attempt_writer to current_user with set true;
grant create on schema api to attempt_writer;
alter function api.start_attempt(uuid, text, uuid, jsonb, text, text) owner to attempt_writer;
revoke create on schema api from attempt_writer;
revoke set option for attempt_writer from current_user;
