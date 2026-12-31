-- T045.3: Deterministic rebuild helper for `core.student_topic_stats`.
-- Recomputes cumulative weights, attempt counts, last_practiced_at, and
-- `mastery_score = round(0.6 * A + 0.4 * R, 2)` (window: latest 20 distinct
-- answered questions, threshold: >= 10 distinct questions) strictly from
-- finalized graded attempts (`EXPIRED`/`GRADED` with non-null `raw_score`),
-- matching `private.record_attempt_analytics` (20270102000400_mastery_snapshots.sql).
-- Kept strictly inside schema `private` with zero execute grants to API roles.

create function private.rebuild_student_topic_stats(p_user_id uuid)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_now timestamptz := pg_catalog.clock_timestamp();
  v_rebuilt_count integer := 0;
begin
  if p_user_id is null then
    raise exception 'user_id is required' using errcode = '22023';
  end if;

  -- Serialize concurrent rebuild calls for the same student; maintenance rebuilds
  -- should run outside overlapping live finalization writes for that user.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('rebuild_student_topic_stats:' || p_user_id::text, 0)
  );

  delete from core.student_topic_stats
  where user_id = p_user_id;

  with attempt_topic_rows as (
    select
      a.id as attempt_id,
      coalesce(a.finalized_at, a.started_at) as sort_ts,
      aq.id as aq_id,
      qv.question_id,
      qt.topic_id,
      qt.weight,
      aa.selected_option_id,
      aa.is_correct
    from core.attempts as a
    join core.attempt_questions as aq on aq.attempt_id = a.id
    join core.question_versions as qv on qv.id = aq.question_version_id
    join core.question_topics as qt on qt.question_version_id = aq.question_version_id
    left join core.attempt_answers as aa on aa.attempt_question_id = aq.id
    where a.user_id = p_user_id
      and a.status in ('EXPIRED', 'GRADED')
      and a.raw_score is not null
  ),
  per_attempt_topic as (
    select
      attempt_id,
      topic_id,
      max(sort_ts) as attempt_ts,
      coalesce(sum(weight) filter (where selected_option_id is not null and is_correct is true), 0)::numeric(12, 4) as correct_weight,
      coalesce(sum(weight) filter (where selected_option_id is not null), 0)::numeric(12, 4) as total_weight,
      coalesce(sum(weight) filter (where selected_option_id is null), 0)::numeric(12, 4) as blank_weight
    from attempt_topic_rows
    group by attempt_id, topic_id
  ),
  cumulative_topic as (
    select
      topic_id,
      sum(correct_weight)::numeric(12, 4) as correct_weight,
      sum(total_weight)::numeric(12, 4) as total_weight,
      sum(blank_weight)::numeric(12, 4) as blank_weight,
      count(*)::integer as attempts_count,
      max(attempt_ts) as last_practiced_at
    from per_attempt_topic
    group by topic_id
  ),
  latest_distinct as (
    select distinct on (topic_id, question_id)
      topic_id,
      question_id,
      is_correct,
      weight,
      sort_ts,
      aq_id
    from attempt_topic_rows
    where selected_option_id is not null
    order by topic_id, question_id, sort_ts desc, aq_id desc
  ),
  ranked_distinct as (
    select
      topic_id,
      is_correct,
      weight,
      row_number() over (partition by topic_id order by sort_ts desc, aq_id desc) as rn,
      count(*) over (partition by topic_id) as distinct_count
    from latest_distinct
  ),
  recent_topic as (
    select
      topic_id,
      max(distinct_count)::integer as distinct_count,
      case
        when coalesce(sum(weight), 0) = 0 then null
        else pg_catalog.round(
          (coalesce(sum(weight) filter (where is_correct is true), 0) * 100) / sum(weight),
          2
        )
      end as rec_acc
    from ranked_distinct
    where rn <= 20
    group by topic_id
  )
  insert into core.student_topic_stats (
    user_id,
    topic_id,
    total_weight,
    correct_weight,
    blank_weight,
    attempts_count,
    mastery_score,
    last_practiced_at,
    updated_at
  )
  select
    p_user_id,
    ct.topic_id,
    ct.total_weight,
    ct.correct_weight,
    ct.blank_weight,
    ct.attempts_count,
    case
      when ct.total_weight > 0
        and rt.distinct_count >= 10
        and rt.rec_acc is not null
      then pg_catalog.round(
        0.6 * pg_catalog.round((ct.correct_weight * 100) / ct.total_weight, 2)
        + 0.4 * rt.rec_acc,
        2
      )
      else null
    end,
    ct.last_practiced_at,
    v_now
  from cumulative_topic as ct
  left join recent_topic as rt on rt.topic_id = ct.topic_id
  order by ct.topic_id;

  get diagnostics v_rebuilt_count = row_count;
  return v_rebuilt_count;
end;
$$;

revoke all on function private.rebuild_student_topic_stats(uuid)
  from public, anon, authenticated, service_role;
