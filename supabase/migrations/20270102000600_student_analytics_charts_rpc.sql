-- T044.1-T044.4: Owner-scoped student analytics charts RPC
-- (`api.get_student_analytics_charts(p_period)`) backed by existing
-- least-privilege read-only role `dashboard_reader`
-- (nologin noinherit, SECURITY DEFINER, fixed search_path = '').
--
-- Period windows (UTC, relative to server clock):
--   'day'   -> last 7 days, daily buckets
--   'week'  -> last 8 ISO weeks, weekly buckets
--   'month' -> last 30 days, daily buckets (default)
--   'all'   -> all time, weekly buckets
--
-- Enforces `score_release_at` on BOTH `score_series` and `question_series`:
-- when any finalized attempt is still pending release, falls back to pure
-- STABLE CTE aggregation over released attempts only so zero unreleased bits
-- leak into any chart point.

create function api.get_student_analytics_charts(p_period text default 'month')
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select private.current_user_id());
  v_has_role boolean;
  v_now timestamptz := pg_catalog.clock_timestamp();
  v_today date := (v_now at time zone 'UTC')::date;
  v_period text := coalesce(nullif(pg_catalog.btrim(p_period), ''), 'month');
  v_start_date date;
  v_bucket_unit text;
  v_has_unreleased boolean;
  v_score_series jsonb;
  v_question_series jsonb;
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

  if v_period not in ('day', 'week', 'month', 'all') then
    raise exception 'invalid analytics period' using errcode = '22023';
  end if;

  if v_period = 'day' then
    v_start_date := v_today - 6;
    v_bucket_unit := 'day';
  elsif v_period = 'week' then
    v_start_date := (pg_catalog.date_trunc('week', v_today::timestamp)::date) - 49;
    v_bucket_unit := 'week';
  elsif v_period = 'month' then
    v_start_date := v_today - 29;
    v_bucket_unit := 'day';
  else
    v_start_date := null;
    v_bucket_unit := 'week';
  end if;

  -- Detect any finalized attempt whose score is still held by `score_release_at`.
  select exists (
    select 1
    from core.attempts as a
    join core.exam_versions as ev on ev.id = a.exam_version_id
    where a.user_id = v_uid
      and a.status in ('EXPIRED', 'GRADED')
      and a.raw_score is not null
      and ev.score_release_at is not null
      and v_now < ev.score_release_at
  ) into v_has_unreleased;

  -- Released EXAM score series in chronological order (avoids mixing incompatible practice scales).
  select coalesce(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'attempt_id', s.id,
        'exam_id', s.exam_id,
        'exam_title', s.exam_title,
        'mode', s.mode,
        'raw_score', s.raw_score,
        'max_score', s.max_score,
        'recorded_at', s.recorded_at
      )
      order by s.recorded_at asc, s.id asc
    ),
    '[]'::jsonb
  )
  into v_score_series
  from (
    select
      a.id,
      ev.exam_id,
      e.title as exam_title,
      a.mode,
      a.raw_score,
      a.max_score,
      coalesce(a.finalized_at, a.submitted_at, a.started_at) as recorded_at
    from core.attempts as a
    left join core.exam_versions as ev on ev.id = a.exam_version_id
    left join core.exams as e on e.id = ev.exam_id
    where a.user_id = v_uid
      and a.mode = 'EXAM'
      and a.status in ('EXPIRED', 'GRADED')
      and a.raw_score is not null
      and (ev.score_release_at is null or v_now >= ev.score_release_at)
      and (
        v_start_date is null
        or (coalesce(a.finalized_at, a.submitted_at, a.started_at) at time zone 'UTC')::date >= v_start_date
      )
      and (coalesce(a.finalized_at, a.submitted_at, a.started_at) at time zone 'UTC')::date <= v_today
    order by coalesce(a.finalized_at, a.submitted_at, a.started_at) asc, a.id asc
  ) as s;

  if not v_has_unreleased then
    -- Fast path: pre-aggregated daily stats contain only released attempts.
    with bucketed as (
      select
        case
          when v_bucket_unit = 'week'
            then pg_catalog.date_trunc('week', d.study_date::timestamp)::date
          else d.study_date
        end as bucket_start,
        sum(d.questions_answered)::integer as answered_count,
        sum(d.correct_count)::integer as correct_count,
        sum(d.wrong_count)::integer as wrong_count,
        sum(d.blank_count)::integer as blank_count
      from core.daily_learning_stats as d
      where d.user_id = v_uid
        and (v_start_date is null or d.study_date >= v_start_date)
        and d.study_date <= v_today
      group by 1
    )
    select coalesce(
      pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'bucket_start', b.bucket_start,
          'answered_count', b.answered_count,
          'correct_count', b.correct_count,
          'wrong_count', b.wrong_count,
          'blank_count', b.blank_count
        )
        order by b.bucket_start asc
      ),
      '[]'::jsonb
    )
    into v_question_series
    from bucketed as b
    where b.answered_count > 0 or b.blank_count > 0;
  else
    -- Strict released-only fallback: exclude unreleased attempts from question counts.
    with released_answers as (
      select
        (coalesce(a.finalized_at, a.submitted_at, a.started_at) at time zone 'UTC')::date as study_date,
        aa.selected_option_id,
        aa.is_correct
      from core.attempts as a
      left join core.exam_versions as ev on ev.id = a.exam_version_id
      join core.attempt_questions as aq on aq.attempt_id = a.id
      left join core.attempt_answers as aa on aa.attempt_question_id = aq.id
      where a.user_id = v_uid
        and a.status in ('EXPIRED', 'GRADED')
        and a.raw_score is not null
        and (ev.score_release_at is null or v_now >= ev.score_release_at)
        and (
          v_start_date is null
          or (coalesce(a.finalized_at, a.submitted_at, a.started_at) at time zone 'UTC')::date >= v_start_date
        )
        and (coalesce(a.finalized_at, a.submitted_at, a.started_at) at time zone 'UTC')::date <= v_today
    ),
    bucketed as (
      select
        case
          when v_bucket_unit = 'week'
            then pg_catalog.date_trunc('week', ra.study_date::timestamp)::date
          else ra.study_date
        end as bucket_start,
        count(*) filter (where ra.selected_option_id is not null)::integer as answered_count,
        count(*) filter (where ra.selected_option_id is not null and ra.is_correct is true)::integer as correct_count,
        count(*) filter (where ra.selected_option_id is not null and ra.is_correct is false)::integer as wrong_count,
        count(*) filter (where ra.selected_option_id is null)::integer as blank_count
      from released_answers as ra
      group by 1
    )
    select coalesce(
      pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'bucket_start', b.bucket_start,
          'answered_count', b.answered_count,
          'correct_count', b.correct_count,
          'wrong_count', b.wrong_count,
          'blank_count', b.blank_count
        )
        order by b.bucket_start asc
      ),
      '[]'::jsonb
    )
    into v_question_series
    from bucketed as b
    where b.answered_count > 0 or b.blank_count > 0;
  end if;

  return pg_catalog.jsonb_build_object(
    'period', v_period,
    'bucket_unit', v_bucket_unit,
    'range_start', v_start_date,
    'range_end', v_today,
    'score_series', v_score_series,
    'question_series', v_question_series,
    'server_now', v_now
  );
end;
$$;

revoke all on function api.get_student_analytics_charts(text)
  from public, anon, authenticated, service_role;
grant execute on function api.get_student_analytics_charts(text)
  to authenticated;

grant dashboard_reader to current_user with set true;
grant create on schema api to dashboard_reader;
alter function api.get_student_analytics_charts(text) owner to dashboard_reader;
revoke create on schema api from dashboard_reader;
revoke set option for dashboard_reader from current_user;
