-- T032.6 (🔒): Dedicated read-only `attempt_payload_reader` role and
-- zero-leakage `api.get_attempt_payload` RPC returning only learner-safe
-- attempt metadata, shuffled question/option snapshots, and saved answer state.
-- Zero access to `auth`, `private.question_answer_keys`, `explanation`, `hint`,
-- `is_correct`, `awarded_points`, `raw_score`, or `core.attempt_mutations`.
-- Keeps `attempt_writer` untouched with zero content/answer read grants.

create role attempt_payload_reader nologin noinherit;

grant usage on schema core, private to attempt_payload_reader;
grant execute on function private.current_user_id() to attempt_payload_reader;

-- Column-level least-privilege SELECT grants only (zero INSERT/UPDATE/DELETE).
grant select (id, name) on table core.roles to attempt_payload_reader;
grant select (user_id, role_id) on table core.user_roles to attempt_payload_reader;
grant select (id, user_id, exam_version_id, mode, status, started_at, expires_at, max_score, revision)
  on table core.attempts to attempt_payload_reader;
grant select (id, exam_id) on table core.exam_versions to attempt_payload_reader;
grant select (id, title) on table core.exams to attempt_payload_reader;
grant select (id, attempt_id, question_version_id, exam_question_id, sort_order, points, option_order)
  on table core.attempt_questions to attempt_payload_reader;
grant select (attempt_question_id, selected_option_id, is_marked, time_spent_seconds, answered_at)
  on table core.attempt_answers to attempt_payload_reader;
grant select (id, subject_id, group_version_id, content, difficulty, estimated_seconds)
  on table core.question_versions to attempt_payload_reader;
grant select (id, question_version_id, content)
  on table core.question_options to attempt_payload_reader;
grant select (id, title, content)
  on table core.question_group_versions to attempt_payload_reader;
grant select (id, code, name)
  on table core.subjects to attempt_payload_reader;

-- RLS policies scoped strictly to attempt_payload_reader.
create policy attempt_payload_reader_roles_read on core.roles
  for select to attempt_payload_reader using (true);
create policy attempt_payload_reader_user_roles_read on core.user_roles
  for select to attempt_payload_reader using (user_id = (select private.current_user_id()));
create policy attempt_payload_reader_exams_read on core.exams
  for select to attempt_payload_reader using (true);
create policy attempt_payload_reader_exam_versions_read on core.exam_versions
  for select to attempt_payload_reader using (true);
create policy attempt_payload_reader_subjects_read on core.subjects
  for select to attempt_payload_reader using (true);
create policy attempt_payload_reader_question_versions_read on core.question_versions
  for select to attempt_payload_reader using (true);
create policy attempt_payload_reader_question_options_read on core.question_options
  for select to attempt_payload_reader using (true);
create policy attempt_payload_reader_question_group_versions_read on core.question_group_versions
  for select to attempt_payload_reader using (true);

create policy attempt_payload_reader_attempts_read on core.attempts
  for select to attempt_payload_reader
  using (user_id = (select private.current_user_id()));
create policy attempt_payload_reader_attempt_questions_read on core.attempt_questions
  for select to attempt_payload_reader
  using (
    exists (
      select 1
      from core.attempts as a
      where a.id = attempt_id
        and a.user_id = (select private.current_user_id())
    )
  );
create policy attempt_payload_reader_attempt_answers_read on core.attempt_answers
  for select to attempt_payload_reader
  using (
    exists (
      select 1
      from core.attempt_questions as aq
      join core.attempts as a on a.id = aq.attempt_id
      where aq.id = attempt_question_id
        and a.user_id = (select private.current_user_id())
    )
  );

create function api.get_attempt_payload(
  p_attempt_id uuid
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select private.current_user_id());
  v_has_role boolean;
  v_attempt record;
  v_questions jsonb;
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
    'server_now', now(),
    'max_score', v_attempt.max_score,
    'revision', v_attempt.revision,
    'question_count', pg_catalog.jsonb_array_length(v_questions),
    'questions', v_questions
  );
end;
$$;

revoke all on function api.get_attempt_payload(uuid)
  from public, anon, authenticated, service_role;
grant execute on function api.get_attempt_payload(uuid) to authenticated;

grant attempt_payload_reader to current_user with set true;
grant create on schema api to attempt_payload_reader;
alter function api.get_attempt_payload(uuid) owner to attempt_payload_reader;
revoke create on schema api from attempt_payload_reader;
revoke set option for attempt_payload_reader from current_user;
