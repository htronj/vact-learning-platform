-- T032.2 (🔒 🧠): Minimal-privilege `attempt_writer` role and atomic
-- `api.start_attempt` RPC creating `core.attempts` and `core.attempt_questions`
-- snapshots inside a single transaction.
-- Zero access to `auth` schema, `private.question_answer_keys`, `explanation`,
-- or `hint`. Group/option shuffling arrives in T032.3, Idempotency-Key in T032.4.

create role attempt_writer nologin noinherit;

grant usage on schema core, private to attempt_writer;
grant execute on function private.current_user_id() to attempt_writer;

-- Column-level least-privilege read grants (zero DELETE grants anywhere;
-- zero access to private.question_answer_keys, explanation, or hint).
grant select (id, name) on table core.roles to attempt_writer;
grant select (user_id, role_id) on table core.user_roles to attempt_writer;
grant select (id, title, exam_type, status, created_by)
  on table core.exams to attempt_writer;
grant select (id, exam_id, version_no, version_status, duration_minutes, scoring_method)
  on table core.exam_versions to attempt_writer;
grant select (id, exam_version_id, subject_id, title, sort_order)
  on table core.exam_sections to attempt_writer;
grant select (id, exam_section_id, question_version_id, points, sort_order)
  on table core.exam_questions to attempt_writer;
grant select (id, status)
  on table core.questions to attempt_writer;
grant select (id, question_id, subject_id, group_version_id, version_status)
  on table core.question_versions to attempt_writer;
grant select (id, status)
  on table core.question_groups to attempt_writer;
grant select (id, group_id, version_status)
  on table core.question_group_versions to attempt_writer;
grant select (id, question_version_id, sort_order)
  on table core.question_options to attempt_writer;

grant select (id, user_id, exam_version_id, mode, status, started_at, expires_at, max_score, revision),
  insert (user_id, exam_version_id, mode, status, started_at, expires_at, max_score, revision)
  on table core.attempts to attempt_writer;

grant select (id, attempt_id, question_version_id, exam_question_id, sort_order, points, option_order),
  insert (attempt_id, question_version_id, exam_question_id, sort_order, points, option_order)
  on table core.attempt_questions to attempt_writer;

-- RLS policies scoped strictly to attempt_writer.
create policy attempt_writer_roles_read on core.roles
  for select to attempt_writer using (true);
create policy attempt_writer_user_roles_read on core.user_roles
  for select to attempt_writer using (user_id = (select private.current_user_id()));
create policy attempt_writer_exams_read on core.exams
  for select to attempt_writer using (true);
create policy attempt_writer_exam_versions_read on core.exam_versions
  for select to attempt_writer using (true);
create policy attempt_writer_exam_sections_read on core.exam_sections
  for select to attempt_writer using (true);
create policy attempt_writer_exam_questions_read on core.exam_questions
  for select to attempt_writer using (true);
create policy attempt_writer_questions_read on core.questions
  for select to attempt_writer using (true);
create policy attempt_writer_question_versions_read on core.question_versions
  for select to attempt_writer using (true);
create policy attempt_writer_question_groups_read on core.question_groups
  for select to attempt_writer using (true);
create policy attempt_writer_question_group_versions_read on core.question_group_versions
  for select to attempt_writer using (true);
create policy attempt_writer_question_options_read on core.question_options
  for select to attempt_writer using (true);

create policy attempt_writer_attempts_read on core.attempts
  for select to attempt_writer using (user_id = (select private.current_user_id()));
create policy attempt_writer_attempts_insert on core.attempts
  for insert to attempt_writer
  with check (
    user_id = (select private.current_user_id())
    and status = 'IN_PROGRESS'
    and revision = 0
  );

create policy attempt_writer_attempt_questions_read on core.attempt_questions
  for select to attempt_writer
  using (
    exists (
      select 1
      from core.attempts as a
      where a.id = attempt_id
        and a.user_id = (select private.current_user_id())
    )
  );
create policy attempt_writer_attempt_questions_insert on core.attempt_questions
  for insert to attempt_writer
  with check (
    exists (
      select 1
      from core.attempts as a
      where a.id = attempt_id
        and a.user_id = (select private.current_user_id())
        and a.status = 'IN_PROGRESS'
    )
  );

create function api.start_attempt(
  p_exam_id uuid,
  p_mode text default 'EXAM',
  p_exam_version_id uuid default null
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
  question_count integer
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select private.current_user_id());
  v_has_role boolean;
  v_exam record;
  v_version record;
  v_question_count integer;
  v_max_score numeric;
  v_started_at timestamptz;
  v_expires_at timestamptz;
  v_attempt_id uuid;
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

  -- Only published exams can be started; return uniform P0002 to avoid draft enumeration.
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

  v_started_at := now();
  v_expires_at := case
    when v_version.duration_minutes is not null
      then v_started_at + pg_catalog.make_interval(mins => v_version.duration_minutes)
    else null
  end;

  insert into core.attempts (
    user_id, exam_version_id, mode, status, started_at, expires_at, max_score, revision
  )
  values (
    v_uid, v_version.id, p_mode, 'IN_PROGRESS', v_started_at, v_expires_at, v_max_score, 0
  )
  returning id into v_attempt_id;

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
  return next;
end;
$$;

revoke all on function api.start_attempt(uuid, text, uuid)
  from public, anon, authenticated, service_role;
grant execute on function api.start_attempt(uuid, text, uuid) to authenticated;

grant attempt_writer to current_user with set true;
grant create on schema api to attempt_writer;
alter function api.start_attempt(uuid, text, uuid) owner to attempt_writer;
revoke create on schema api from attempt_writer;
revoke set option for attempt_writer from current_user;
