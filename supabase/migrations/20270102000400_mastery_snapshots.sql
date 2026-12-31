-- T042.4: Create `core.mastery_snapshots` for daily topic mastery snapshots and
-- extend `private.record_attempt_analytics(uuid, timestamptz)` to compute and
-- persist `mastery_score = 0.6 * A + 0.4 * R` when a student has at least 10
-- distinct answered questions for a topic (Word v2.2 §33, §40).
-- Below 10 distinct questions, `mastery_score` remains NULL and no snapshot row
-- is written (never defaulting to weak or 0).
-- `snapshot_date` uses UTC date `(p_finalized_at at time zone 'UTC')::date`
-- consistently with `core.daily_learning_stats.study_date`.

create table core.mastery_snapshots (
  -- No cascade: deleting a profile or topic must not silently drop historical snapshots.
  user_id uuid not null references core.profiles (user_id),
  topic_id uuid not null references core.topics (id),
  snapshot_date date not null,
  mastery_score numeric(5, 2) not null check (
    mastery_score >= 0 and mastery_score <= 100
  ),
  distinct_questions_count integer not null check (
    distinct_questions_count >= 10
  ),
  updated_at timestamptz not null default now(),
  primary key (user_id, topic_id, snapshot_date)
);

alter table core.mastery_snapshots enable row level security;
revoke all on table core.mastery_snapshots from public, anon, authenticated, service_role;

-- Minimal additional grants & owner-scoped RLS for `attempt_grader`.
grant select (question_id) on table core.question_versions to attempt_grader;
grant update (mastery_score) on table core.student_topic_stats to attempt_grader;

grant select, insert on table core.mastery_snapshots to attempt_grader;
grant update (
  mastery_score,
  distinct_questions_count,
  updated_at
) on table core.mastery_snapshots to attempt_grader;

drop policy if exists attempt_grader_mastery_snapshots_read on core.mastery_snapshots;
create policy attempt_grader_mastery_snapshots_read on core.mastery_snapshots
  for select to attempt_grader
  using (user_id = (select private.current_user_id()));

drop policy if exists attempt_grader_mastery_snapshots_insert on core.mastery_snapshots;
create policy attempt_grader_mastery_snapshots_insert on core.mastery_snapshots
  for insert to attempt_grader
  with check (user_id = (select private.current_user_id()));

drop policy if exists attempt_grader_mastery_snapshots_update on core.mastery_snapshots;
create policy attempt_grader_mastery_snapshots_update on core.mastery_snapshots
  for update to attempt_grader
  using (user_id = (select private.current_user_id()))
  with check (user_id = (select private.current_user_id()));

-- Extend invoker-rights helper to compute and persist mastery_score & daily snapshots.
create or replace function private.record_attempt_analytics(
  p_attempt_id uuid,
  p_finalized_at timestamptz
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_uid uuid := (select private.current_user_id());
  v_attempt record;
  v_study_date date;
  v_questions_answered integer;
  v_correct_count integer;
  v_wrong_count integer;
  v_blank_count integer;
  v_recorded_seconds integer;
  v_study_seconds integer;
  v_topic record;
  v_distinct_count integer;
  v_cum_acc numeric(5, 2);
  v_rec_acc numeric(5, 2);
  v_mastery numeric(5, 2);
begin
  if v_uid is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;

  if p_attempt_id is null or p_finalized_at is null then
    raise exception 'attempt_id and finalized_at are required' using errcode = '22023';
  end if;

  select
    a.id,
    a.user_id,
    a.status,
    a.raw_score,
    a.started_at,
    ev.duration_minutes
  into v_attempt
  from core.attempts as a
  left join core.exam_versions as ev on ev.id = a.exam_version_id
  where a.id = p_attempt_id
    and a.user_id = v_uid
    and a.status in ('EXPIRED', 'GRADED')
    and a.raw_score is not null;

  if not found then
    raise exception 'finalized attempt not found for analytics' using errcode = '55000';
  end if;

  v_study_date := (p_finalized_at at time zone 'UTC')::date;

  -- Upsert subject aggregates in deterministic subject_id lock order.
  insert into core.student_subject_stats (
    user_id,
    subject_id,
    total_answered,
    total_correct,
    total_wrong,
    total_blank,
    accuracy,
    updated_at
  )
  select
    v_uid,
    s.subject_id,
    s.answered_count,
    s.correct_count,
    s.wrong_count,
    s.blank_count,
    case
      when s.answered_count = 0 then null
      else pg_catalog.round((s.correct_count::numeric * 100) / s.answered_count, 2)
    end,
    p_finalized_at
  from (
    select
      qv.subject_id,
      count(*) filter (where aa.selected_option_id is not null)::integer as answered_count,
      count(*) filter (where aa.selected_option_id is not null and aa.is_correct is true)::integer as correct_count,
      count(*) filter (where aa.selected_option_id is not null and aa.is_correct is false)::integer as wrong_count,
      count(*) filter (where aa.selected_option_id is null)::integer as blank_count
    from core.attempt_questions as aq
    join core.question_versions as qv
      on qv.id = aq.question_version_id
    left join core.attempt_answers as aa
      on aa.attempt_question_id = aq.id
    where aq.attempt_id = v_attempt.id
    group by qv.subject_id
  ) as s
  order by s.subject_id
  on conflict (user_id, subject_id) do update
    set
      total_answered = core.student_subject_stats.total_answered + excluded.total_answered,
      total_correct = core.student_subject_stats.total_correct + excluded.total_correct,
      total_wrong = core.student_subject_stats.total_wrong + excluded.total_wrong,
      total_blank = core.student_subject_stats.total_blank + excluded.total_blank,
      accuracy = case
        when (core.student_subject_stats.total_answered + excluded.total_answered) = 0 then null
        else pg_catalog.round(
          ((core.student_subject_stats.total_correct + excluded.total_correct)::numeric * 100)
          / (core.student_subject_stats.total_answered + excluded.total_answered),
          2
        )
      end,
      updated_at = p_finalized_at;

  -- Insert per-attempt topic results in deterministic topic_id order (blanks excluded from total_weight).
  insert into core.attempt_topic_results (
    attempt_id,
    topic_id,
    correct_weight,
    total_weight,
    blank_weight,
    accuracy
  )
  select
    v_attempt.id,
    t.topic_id,
    t.correct_weight,
    t.total_weight,
    t.blank_weight,
    case
      when t.total_weight = 0 then null
      else pg_catalog.round((t.correct_weight * 100) / t.total_weight, 2)
    end
  from (
    select
      qt.topic_id,
      coalesce(sum(qt.weight) filter (where aa.selected_option_id is not null and aa.is_correct is true), 0)::numeric(12, 4) as correct_weight,
      coalesce(sum(qt.weight) filter (where aa.selected_option_id is not null), 0)::numeric(12, 4) as total_weight,
      coalesce(sum(qt.weight) filter (where aa.selected_option_id is null), 0)::numeric(12, 4) as blank_weight
    from core.attempt_questions as aq
    join core.question_topics as qt
      on qt.question_version_id = aq.question_version_id
    left join core.attempt_answers as aa
      on aa.attempt_question_id = aq.id
    where aq.attempt_id = v_attempt.id
    group by qt.topic_id
  ) as t
  order by t.topic_id;

  -- Upsert cumulative student topic stats in deterministic topic_id lock order.
  insert into core.student_topic_stats (
    user_id,
    topic_id,
    total_weight,
    correct_weight,
    blank_weight,
    attempts_count,
    last_practiced_at,
    updated_at
  )
  select
    v_uid,
    atr.topic_id,
    atr.total_weight,
    atr.correct_weight,
    atr.blank_weight,
    1,
    p_finalized_at,
    p_finalized_at
  from core.attempt_topic_results as atr
  where atr.attempt_id = v_attempt.id
  order by atr.topic_id
  on conflict (user_id, topic_id) do update
    set
      total_weight = core.student_topic_stats.total_weight + excluded.total_weight,
      correct_weight = core.student_topic_stats.correct_weight + excluded.correct_weight,
      blank_weight = core.student_topic_stats.blank_weight + excluded.blank_weight,
      attempts_count = core.student_topic_stats.attempts_count + 1,
      last_practiced_at = greatest(core.student_topic_stats.last_practiced_at, p_finalized_at),
      updated_at = p_finalized_at;

  -- Compute mastery_score (M = 0.6A + 0.4R) & daily snapshots for topics with >= 10 distinct answered questions.
  for v_topic in
    select st.topic_id, st.correct_weight, st.total_weight
    from core.attempt_topic_results as atr
    join core.student_topic_stats as st
      on st.user_id = v_uid
     and st.topic_id = atr.topic_id
    where atr.attempt_id = v_attempt.id
    order by st.topic_id
  loop
    if v_topic.total_weight <= 0 then
      continue;
    end if;

    with latest_distinct as (
      select distinct on (qv.question_id)
        qv.question_id,
        aa.is_correct,
        qt.weight,
        coalesce(a.finalized_at, a.started_at) as sort_ts,
        aq.id as aq_id
      from core.attempt_questions as aq
      join core.attempts as a
        on a.id = aq.attempt_id
      join core.question_versions as qv
        on qv.id = aq.question_version_id
      join core.question_topics as qt
        on qt.question_version_id = aq.question_version_id
       and qt.topic_id = v_topic.topic_id
      join core.attempt_answers as aa
        on aa.attempt_question_id = aq.id
       and aa.selected_option_id is not null
      where a.user_id = v_uid
        and a.status in ('EXPIRED', 'GRADED')
        and a.raw_score is not null
      order by qv.question_id, coalesce(a.finalized_at, a.started_at) desc, aq.id desc
    ),
    recent_window as (
      select is_correct, weight
      from latest_distinct
      order by sort_ts desc, aq_id desc
      limit 20
    )
    select
      (select count(*)::integer from latest_distinct),
      (
        select case
          when coalesce(sum(rw.weight), 0) = 0 then null
          else pg_catalog.round(
            (coalesce(sum(rw.weight) filter (where rw.is_correct is true), 0) * 100)
            / sum(rw.weight),
            2
          )
        end
        from recent_window as rw
      )
    into v_distinct_count, v_rec_acc;

    if v_distinct_count >= 10 and v_rec_acc is not null then
      v_cum_acc := pg_catalog.round((v_topic.correct_weight * 100) / v_topic.total_weight, 2);
      v_mastery := pg_catalog.round(0.6 * v_cum_acc + 0.4 * v_rec_acc, 2);

      update core.student_topic_stats as st
      set
        mastery_score = v_mastery,
        updated_at = p_finalized_at
      where st.user_id = v_uid
        and st.topic_id = v_topic.topic_id;

      insert into core.mastery_snapshots (
        user_id,
        topic_id,
        snapshot_date,
        mastery_score,
        distinct_questions_count,
        updated_at
      )
      values (
        v_uid,
        v_topic.topic_id,
        v_study_date,
        v_mastery,
        v_distinct_count,
        p_finalized_at
      )
      on conflict (user_id, topic_id, snapshot_date) do update
        set
          mastery_score = excluded.mastery_score,
          distinct_questions_count = excluded.distinct_questions_count,
          updated_at = p_finalized_at;
    end if;
  end loop;

  -- Upsert daily aggregates keyed by UTC date of finalization.
  select
    count(*) filter (where aa.selected_option_id is not null)::integer,
    count(*) filter (where aa.selected_option_id is not null and aa.is_correct is true)::integer,
    count(*) filter (where aa.selected_option_id is not null and aa.is_correct is false)::integer,
    count(*) filter (where aa.selected_option_id is null)::integer,
    coalesce(sum(aa.time_spent_seconds), 0)::integer
  into
    v_questions_answered,
    v_correct_count,
    v_wrong_count,
    v_blank_count,
    v_recorded_seconds
  from core.attempt_questions as aq
  left join core.attempt_answers as aa
    on aa.attempt_question_id = aq.id
  where aq.attempt_id = v_attempt.id;

  v_study_seconds := case
    when v_recorded_seconds > 0 then v_recorded_seconds
    else greatest(
      0::numeric,
      least(
        coalesce(v_attempt.duration_minutes::numeric * 60, 86400::numeric),
        pg_catalog.floor(
          extract(epoch from (p_finalized_at - v_attempt.started_at))
        )
      )
    )::integer
  end;

  insert into core.daily_learning_stats (
    user_id,
    study_date,
    questions_answered,
    correct_count,
    wrong_count,
    blank_count,
    study_seconds,
    updated_at
  )
  values (
    v_uid,
    v_study_date,
    v_questions_answered,
    v_correct_count,
    v_wrong_count,
    v_blank_count,
    v_study_seconds,
    p_finalized_at
  )
  on conflict (user_id, study_date) do update
    set
      questions_answered = core.daily_learning_stats.questions_answered + excluded.questions_answered,
      correct_count = core.daily_learning_stats.correct_count + excluded.correct_count,
      wrong_count = core.daily_learning_stats.wrong_count + excluded.wrong_count,
      blank_count = core.daily_learning_stats.blank_count + excluded.blank_count,
      study_seconds = core.daily_learning_stats.study_seconds + excluded.study_seconds,
      updated_at = p_finalized_at;
end;
$$;
