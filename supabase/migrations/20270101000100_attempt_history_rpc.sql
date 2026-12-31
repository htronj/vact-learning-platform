-- T039.1: Dedicated least-privilege `attempt_history_reader` role and
-- `api.list_my_attempts` RPC returning paginated, owner-scoped attempt history
-- with score/counts suppressed for non-finalized attempts and ZERO access to
-- `private.question_answer_keys`, question content, explanations, or hints.

create role attempt_history_reader nologin noinherit;

grant usage on schema core, private to attempt_history_reader;
grant execute on function private.current_user_id() to attempt_history_reader;

grant select (id, name) on table core.roles to attempt_history_reader;
grant select (user_id, role_id) on table core.user_roles to attempt_history_reader;
grant select (
  id,
  user_id,
  exam_version_id,
  mode,
  status,
  started_at,
  expires_at,
  submitted_at,
  finalized_at,
  raw_score,
  max_score,
  revision
) on table core.attempts to attempt_history_reader;
grant select (id, exam_id) on table core.exam_versions to attempt_history_reader;
grant select (id, title) on table core.exams to attempt_history_reader;
grant select (id, attempt_id) on table core.attempt_questions to attempt_history_reader;
grant select (attempt_question_id, selected_option_id, is_correct)
  on table core.attempt_answers to attempt_history_reader;

create policy attempt_history_reader_roles_read on core.roles
  for select to attempt_history_reader using (true);
create policy attempt_history_reader_user_roles_read on core.user_roles
  for select to attempt_history_reader
  using (user_id = (select private.current_user_id()));
create policy attempt_history_reader_attempts_read on core.attempts
  for select to attempt_history_reader
  using (user_id = (select private.current_user_id()));
create policy attempt_history_reader_exam_versions_read on core.exam_versions
  for select to attempt_history_reader using (true);
create policy attempt_history_reader_exams_read on core.exams
  for select to attempt_history_reader using (true);
create policy attempt_history_reader_attempt_questions_read on core.attempt_questions
  for select to attempt_history_reader
  using (
    exists (
      select 1
      from core.attempts as a
      where a.id = attempt_id
        and a.user_id = (select private.current_user_id())
    )
  );
create policy attempt_history_reader_attempt_answers_read on core.attempt_answers
  for select to attempt_history_reader
  using (
    exists (
      select 1
      from core.attempt_questions as aq
      join core.attempts as a on a.id = aq.attempt_id
      where aq.id = attempt_question_id
        and a.user_id = (select private.current_user_id())
    )
  );

create function api.list_my_attempts(
  p_limit integer default 20,
  p_offset integer default 0,
  p_status text default null,
  p_mode text default null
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
  v_total bigint;
  v_items jsonb;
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

  if p_limit is null or p_limit < 1 or p_limit > 50 then
    raise exception 'limit must be between 1 and 50' using errcode = '22023';
  end if;

  if p_offset is null or p_offset < 0 then
    raise exception 'offset must be non-negative' using errcode = '22023';
  end if;

  if p_status is not null
     and p_status not in ('IN_PROGRESS', 'SUBMITTED', 'EXPIRED', 'GRADED') then
    raise exception 'invalid status filter' using errcode = '22023';
  end if;

  if p_mode is not null
     and p_mode not in (
       'EXAM',
       'TOPIC_PRACTICE',
       'CUSTOM_PRACTICE',
       'WEAK_TOPIC',
       'MISTAKE_REVIEW',
       'DIAGNOSTIC'
     ) then
    raise exception 'invalid mode filter' using errcode = '22023';
  end if;

  select count(*)
  into v_total
  from core.attempts as a
  where a.user_id = v_uid
    and (p_status is null or a.status = p_status)
    and (p_mode is null or a.mode = p_mode);

  select coalesce(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'attempt_id', paged.attempt_id,
        'exam_id', paged.exam_id,
        'exam_title', paged.exam_title,
        'exam_version_id', paged.exam_version_id,
        'mode', paged.mode,
        'status', paged.status,
        'started_at', paged.started_at,
        'expires_at', paged.expires_at,
        'submitted_at', paged.submitted_at,
        'finalized_at', paged.finalized_at,
        'question_count', paged.question_count,
        'raw_score', case when paged.is_scored then paged.raw_score else null end,
        'max_score', paged.max_score,
        'correct_count', case when paged.is_scored then paged.correct_count else null end,
        'wrong_count', case when paged.is_scored then paged.wrong_count else null end,
        'blank_count', case when paged.is_scored then paged.blank_count else null end,
        'revision', paged.revision
      )
      order by paged.sort_ts desc, paged.started_at desc, paged.attempt_id desc
    ),
    '[]'::jsonb
  )
  into v_items
  from (
    select
      a.id as attempt_id,
      ev.exam_id,
      e.title as exam_title,
      a.exam_version_id,
      a.mode,
      a.status,
      a.started_at,
      a.expires_at,
      a.submitted_at,
      a.finalized_at,
      a.raw_score,
      a.max_score,
      a.revision,
      (a.status in ('EXPIRED', 'GRADED') and a.raw_score is not null) as is_scored,
      coalesce(a.submitted_at, a.started_at) as sort_ts,
      coalesce(stats.question_count, 0)::integer as question_count,
      coalesce(stats.correct_count, 0)::integer as correct_count,
      coalesce(stats.wrong_count, 0)::integer as wrong_count,
      coalesce(stats.blank_count, 0)::integer as blank_count
    from core.attempts as a
    left join core.exam_versions as ev on ev.id = a.exam_version_id
    left join core.exams as e on e.id = ev.exam_id
    left join lateral (
      select
        count(*)::integer as question_count,
        count(*) filter (where aa.is_correct is true)::integer as correct_count,
        count(*) filter (where aa.selected_option_id is not null and aa.is_correct is false)::integer as wrong_count,
        count(*) filter (where aa.selected_option_id is null)::integer as blank_count
      from core.attempt_questions as aq
      left join core.attempt_answers as aa
        on aa.attempt_question_id = aq.id
      where aq.attempt_id = a.id
    ) as stats on true
    where a.user_id = v_uid
      and (p_status is null or a.status = p_status)
      and (p_mode is null or a.mode = p_mode)
    order by coalesce(a.submitted_at, a.started_at) desc, a.started_at desc, a.id desc
    limit p_limit
    offset p_offset
  ) as paged;

  return pg_catalog.jsonb_build_object(
    'items', v_items,
    'total', v_total::integer,
    'limit', p_limit,
    'offset', p_offset
  );
end;
$$;

revoke all on function api.list_my_attempts(integer, integer, text, text)
  from public, anon, authenticated, service_role;
grant execute on function api.list_my_attempts(integer, integer, text, text)
  to authenticated;

grant attempt_history_reader to current_user with set true;
grant create on schema api to attempt_history_reader;
alter function api.list_my_attempts(integer, integer, text, text) owner to attempt_history_reader;
revoke create on schema api from attempt_history_reader;
revoke set option for attempt_history_reader from current_user;
