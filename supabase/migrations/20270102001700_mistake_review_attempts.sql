-- T054.1 & T054.3: Create `MISTAKE_REVIEW` attempts with `exam_version_id = NULL`
-- pinning each selected mistake's exact released wrong `question_version_id`
-- (e.g., V1 stays V1 even after V2 is published).
-- Least-privilege role `mistake_review_writer` (nologin noinherit, SECURITY DEFINER,
-- fixed `search_path = ''`, `revoke set option` after ownership transfer).
-- Zero direct Data API grants. Reuses existing `get_attempt_payload`,
-- `save_attempt_answers`, `submit_attempt`, `list_my_attempts`, and
-- `get_attempt_review` (all already LEFT JOIN `core.exam_versions`).

create role mistake_review_writer nologin noinherit;

grant usage on schema core, private, api to mistake_review_writer;
grant execute on function private.current_user_id() to mistake_review_writer;

grant select (id, name) on table core.roles to mistake_review_writer;
grant select (user_id, role_id) on table core.user_roles to mistake_review_writer;
grant select (user_id, question_id) on table core.student_mistakes to mistake_review_writer;
grant select (id, score_release_at) on table core.exam_versions to mistake_review_writer;
grant select (id, question_id) on table core.question_versions to mistake_review_writer;
grant select (id, question_version_id, sort_order) on table core.question_options to mistake_review_writer;
grant select (attempt_question_id, selected_option_id, is_correct)
  on table core.attempt_answers to mistake_review_writer;
grant select (
  id,
  user_id,
  exam_version_id,
  mode,
  status,
  started_at,
  expires_at,
  finalized_at,
  raw_score,
  max_score,
  revision,
  start_key,
  start_payload_hash
) on table core.attempts to mistake_review_writer;
grant insert (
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
) on table core.attempts to mistake_review_writer;
grant select (id, attempt_id, question_version_id, sort_order, option_order)
  on table core.attempt_questions to mistake_review_writer;
grant insert (
  attempt_id,
  question_version_id,
  exam_question_id,
  sort_order,
  points,
  option_order
) on table core.attempt_questions to mistake_review_writer;

create policy mistake_review_writer_roles_read on core.roles
  for select to mistake_review_writer using (true);
create policy mistake_review_writer_user_roles_read on core.user_roles
  for select to mistake_review_writer using (user_id = (select private.current_user_id()));
create policy mistake_review_writer_student_mistakes_read on core.student_mistakes
  for select to mistake_review_writer using (user_id = (select private.current_user_id()));
create policy mistake_review_writer_exam_versions_read on core.exam_versions
  for select to mistake_review_writer using (true);
create policy mistake_review_writer_question_versions_read on core.question_versions
  for select to mistake_review_writer
  using (
    exists (
      select 1
      from core.attempt_questions as aq
      join core.attempts as a on a.id = aq.attempt_id
      where aq.question_version_id = core.question_versions.id
        and a.user_id = (select private.current_user_id())
        and a.status in ('EXPIRED', 'GRADED')
        and a.raw_score is not null
    )
  );
create policy mistake_review_writer_question_options_read on core.question_options
  for select to mistake_review_writer
  using (
    exists (
      select 1
      from core.attempt_questions as aq
      join core.attempts as a on a.id = aq.attempt_id
      where aq.question_version_id = core.question_options.question_version_id
        and a.user_id = (select private.current_user_id())
        and a.status in ('EXPIRED', 'GRADED')
        and a.raw_score is not null
    )
  );
create policy mistake_review_writer_attempts_read on core.attempts
  for select to mistake_review_writer using (user_id = (select private.current_user_id()));
create policy mistake_review_writer_attempts_insert on core.attempts
  for insert to mistake_review_writer
  with check (
    user_id = (select private.current_user_id())
    and mode = 'MISTAKE_REVIEW'
    and exam_version_id is null
    and status = 'IN_PROGRESS'
    and expires_at is null
  );
create policy mistake_review_writer_attempt_questions_read on core.attempt_questions
  for select to mistake_review_writer
  using (
    exists (
      select 1
      from core.attempts as a
      where a.id = core.attempt_questions.attempt_id
        and a.user_id = (select private.current_user_id())
    )
  );
create policy mistake_review_writer_attempt_questions_insert on core.attempt_questions
  for insert to mistake_review_writer
  with check (
    exam_question_id is null
    and points = 1
    and exists (
      select 1
      from core.attempts as a
      where a.id = core.attempt_questions.attempt_id
        and a.user_id = (select private.current_user_id())
        and a.mode = 'MISTAKE_REVIEW'
        and a.exam_version_id is null
        and a.status = 'IN_PROGRESS'
    )
  );
create policy mistake_review_writer_attempt_answers_read on core.attempt_answers
  for select to mistake_review_writer
  using (
    exists (
      select 1
      from core.attempt_questions as aq
      join core.attempts as a on a.id = aq.attempt_id
      where aq.id = core.attempt_answers.attempt_question_id
        and a.user_id = (select private.current_user_id())
    )
  );

create or replace function api.start_mistake_review_attempt(
  p_question_ids uuid[],
  p_start_key text default null,
  p_start_payload_hash text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select private.current_user_id());
  v_now timestamptz := pg_catalog.clock_timestamp();
  v_dedup uuid[];
  v_count integer;
  v_key text;
  v_hash text;
  v_existing record;
  v_attempt_id uuid;
  v_resolved_count integer;
begin
  if v_uid is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;

  if not exists (
    select 1
    from core.user_roles as ur
    join core.roles as r on r.id = ur.role_id
    where ur.user_id = v_uid
      and r.name in ('Student', 'Teacher', 'Admin')
  ) then
    raise exception 'assigned role required' using errcode = '42501';
  end if;

  if (
    p_question_ids is null
    or pg_catalog.cardinality(p_question_ids) = 0
    or pg_catalog.cardinality(p_question_ids) > 50
  ) then
    raise exception 'question_ids must contain 1..50 items' using errcode = '22023';
  end if;

  if exists (select 1 from pg_catalog.unnest(p_question_ids) as q where q is null) then
    raise exception 'question_ids must not contain null' using errcode = '22023';
  end if;

  select pg_catalog.array_agg(d.question_id order by d.first_pos asc)
  into v_dedup
  from (
    select u.question_id, min(u.ord) as first_pos
    from pg_catalog.unnest(p_question_ids) with ordinality as u(question_id, ord)
    group by u.question_id
  ) as d;

  v_count := coalesce(pg_catalog.cardinality(v_dedup), 0);
  if v_count < 1 or v_count > 50 then
    raise exception 'question_ids must contain 1..50 unique items' using errcode = '22023';
  end if;

  v_key := case when p_start_key is null then null else btrim(p_start_key) end;
  v_hash := case when p_start_payload_hash is null then null else lower(btrim(p_start_payload_hash)) end;

  if (v_key is null) <> (v_hash is null) then
    raise exception 'start_key and start_payload_hash must be paired' using errcode = '22023';
  end if;

  if v_key is not null then
    if v_key = '' or char_length(v_key) > 128 or v_hash !~ '^[0-9a-f]{64}$' then
      raise exception 'invalid idempotency key or payload hash' using errcode = '22023';
    end if;

    select a.id, a.mode, a.status, a.exam_version_id, a.max_score, a.start_payload_hash,
      (select count(*)::integer from core.attempt_questions as aq where aq.attempt_id = a.id) as question_count
    into v_existing
    from core.attempts as a
    where a.user_id = v_uid
      and a.start_key = v_key;

    if found then
      if v_existing.mode <> 'MISTAKE_REVIEW' or v_existing.start_payload_hash is distinct from v_hash then
        raise exception 'idempotency key conflict' using errcode = '23505';
      end if;
      return pg_catalog.jsonb_build_object(
        'attempt_id', v_existing.id,
        'mode', v_existing.mode,
        'status', v_existing.status,
        'exam_version_id', v_existing.exam_version_id,
        'question_count', v_existing.question_count,
        'max_score', v_existing.max_score,
        'server_now', v_now,
        'is_replay', true
      );
    end if;
  end if;

  -- Verify EVERY requested question_id is a released mistake owned by the caller
  -- and has >= 2 options on its pinned version (zero existence oracle for unreleased/other-user items).
  with requested as (
    select u.question_id, u.ord::integer as sort_order
    from pg_catalog.unnest(v_dedup) with ordinality as u(question_id, ord)
  ),
  released_wrong as (
    select distinct on (qv.question_id)
      qv.question_id,
      aq.question_version_id
    from requested as req
    join core.student_mistakes as sm
      on sm.user_id = v_uid
     and sm.question_id = req.question_id
    join core.question_versions as qv on qv.question_id = req.question_id
    join core.attempt_questions as aq on aq.question_version_id = qv.id
    join core.attempts as a on a.id = aq.attempt_id
    join core.attempt_answers as aa on aa.attempt_question_id = aq.id
    left join core.exam_versions as ev on ev.id = a.exam_version_id
    where a.user_id = v_uid
      and a.status in ('EXPIRED', 'GRADED')
      and a.raw_score is not null
      and aa.selected_option_id is not null
      and aa.is_correct is false
      and (ev.score_release_at is null or ev.score_release_at <= v_now)
    order by qv.question_id, a.finalized_at desc, aq.sort_order desc, aq.id desc
  ),
  with_opts as (
    select
      rw.question_id,
      rw.question_version_id,
      (
        select pg_catalog.array_agg(qo.id order by qo.sort_order asc, qo.id asc)
        from core.question_options as qo
        where qo.question_version_id = rw.question_version_id
      ) as option_order
    from released_wrong as rw
  )
  select count(*)::integer
  into v_resolved_count
  from with_opts as wo
  where coalesce(pg_catalog.cardinality(wo.option_order), 0) >= 2;

  if v_resolved_count <> v_count then
    raise exception 'mistake not found' using errcode = 'P0002';
  end if;

  if v_key is not null then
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
      null,
      'MISTAKE_REVIEW',
      'IN_PROGRESS',
      v_now,
      null,
      v_count::numeric(8, 2),
      0,
      v_key,
      v_hash
    )
    on conflict (user_id, start_key) do nothing
    returning id into v_attempt_id;

    if v_attempt_id is null then
      select a.id, a.mode, a.status, a.exam_version_id, a.max_score, a.start_payload_hash,
        (select count(*)::integer from core.attempt_questions as aq where aq.attempt_id = a.id) as question_count
      into v_existing
      from core.attempts as a
      where a.user_id = v_uid
        and a.start_key = v_key;

      if not found or v_existing.mode <> 'MISTAKE_REVIEW' or v_existing.start_payload_hash is distinct from v_hash then
        raise exception 'idempotency key conflict' using errcode = '23505';
      end if;

      return pg_catalog.jsonb_build_object(
        'attempt_id', v_existing.id,
        'mode', v_existing.mode,
        'status', v_existing.status,
        'exam_version_id', v_existing.exam_version_id,
        'question_count', v_existing.question_count,
        'max_score', v_existing.max_score,
        'server_now', v_now,
        'is_replay', true
      );
    end if;
  else
    insert into core.attempts (
      user_id,
      exam_version_id,
      mode,
      status,
      started_at,
      expires_at,
      max_score,
      revision
    )
    values (
      v_uid,
      null,
      'MISTAKE_REVIEW',
      'IN_PROGRESS',
      v_now,
      null,
      v_count::numeric(8, 2),
      0
    )
    returning id into v_attempt_id;
  end if;

  with requested as (
    select u.question_id, u.ord::integer as sort_order
    from pg_catalog.unnest(v_dedup) with ordinality as u(question_id, ord)
  ),
  released_wrong as (
    select distinct on (qv.question_id)
      qv.question_id,
      aq.question_version_id
    from requested as req
    join core.student_mistakes as sm
      on sm.user_id = v_uid
     and sm.question_id = req.question_id
    join core.question_versions as qv on qv.question_id = req.question_id
    join core.attempt_questions as aq on aq.question_version_id = qv.id
    join core.attempts as a on a.id = aq.attempt_id
    join core.attempt_answers as aa on aa.attempt_question_id = aq.id
    left join core.exam_versions as ev on ev.id = a.exam_version_id
    where a.user_id = v_uid
      and a.status in ('EXPIRED', 'GRADED')
      and a.raw_score is not null
      and aa.selected_option_id is not null
      and aa.is_correct is false
      and (ev.score_release_at is null or ev.score_release_at <= v_now)
    order by qv.question_id, a.finalized_at desc, aq.sort_order desc, aq.id desc
  )
  insert into core.attempt_questions (
    attempt_id,
    question_version_id,
    exam_question_id,
    sort_order,
    points,
    option_order
  )
  select
    v_attempt_id,
    rw.question_version_id,
    null,
    req.sort_order,
    1.00,
    (
      select pg_catalog.array_agg(qo.id order by qo.sort_order asc, qo.id asc)
      from core.question_options as qo
      where qo.question_version_id = rw.question_version_id
    )
  from requested as req
  join released_wrong as rw on rw.question_id = req.question_id
  order by req.sort_order asc;

  -- Re-verify inserted rows atomically under READ COMMITTED in case a concurrent
  -- finalization introduced a newer version between validation and insert.
  if (
    select count(*)::integer
    from core.attempt_questions as aq
    where aq.attempt_id = v_attempt_id
      and coalesce(pg_catalog.cardinality(aq.option_order), 0) >= 2
  ) <> v_count then
    raise exception 'mistake not found' using errcode = 'P0002';
  end if;

  return pg_catalog.jsonb_build_object(
    'attempt_id', v_attempt_id,
    'mode', 'MISTAKE_REVIEW',
    'status', 'IN_PROGRESS',
    'exam_version_id', null,
    'question_count', v_count,
    'max_score', v_count::numeric(8, 2),
    'server_now', v_now,
    'is_replay', false
  );
end;
$$;

grant mistake_review_writer to current_user with set true;
grant create on schema api to mistake_review_writer;
alter function api.start_mistake_review_attempt(uuid[], text, text)
  owner to mistake_review_writer;
revoke create on schema api from mistake_review_writer;
revoke all on function api.start_mistake_review_attempt(uuid[], text, text)
  from public, anon, service_role;
grant execute on function api.start_mistake_review_attempt(uuid[], text, text)
  to authenticated;
revoke set option for mistake_review_writer from current_user;
