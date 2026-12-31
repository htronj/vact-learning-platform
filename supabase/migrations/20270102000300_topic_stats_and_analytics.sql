-- T041.2: Create `core.student_topic_stats` with CHECK `correct_weight <= total_weight`
-- and UNIQUE index `idx_student_topic` on `(user_id, topic_id)` (Word §33, §39, §40),
-- and extend `private.record_attempt_analytics(uuid, timestamptz)` to populate both
-- `core.attempt_topic_results` and `core.student_topic_stats` atomically within the
-- existing finalization transaction (zero changes to public API contracts).
-- Matches `calculateTopicAccuracy` (T041.1): blanks accumulate in `blank_weight` and
-- are excluded from `total_weight`/`correct_weight` and the accuracy denominator.

create table core.student_topic_stats (
  -- No cascade: deleting a profile or topic must not silently drop historical stats.
  user_id uuid not null references core.profiles (user_id),
  topic_id uuid not null references core.topics (id),
  total_weight numeric(12, 4) not null default 0 check (total_weight >= 0),
  correct_weight numeric(12, 4) not null default 0 check (correct_weight >= 0),
  blank_weight numeric(12, 4) not null default 0 check (blank_weight >= 0),
  attempts_count integer not null default 0 check (attempts_count >= 0),
  mastery_score numeric(5, 2) check (
    mastery_score is null or (mastery_score >= 0 and mastery_score <= 100)
  ),
  last_practiced_at timestamptz,
  updated_at timestamptz not null default now(),
  constraint ck_student_topic_stats_correct_le_total check (
    correct_weight <= total_weight
  )
);

-- §39 mandates UNIQUE index named `idx_student_topic`; promote it to PK to avoid duplication.
create unique index idx_student_topic
  on core.student_topic_stats (user_id, topic_id);
alter table core.student_topic_stats
  add primary key using index idx_student_topic;

alter table core.student_topic_stats enable row level security;
revoke all on table core.student_topic_stats from public, anon, authenticated, service_role;

-- Least-privilege grants & owner-scoped RLS for `attempt_grader`.
grant select (question_version_id, topic_id, weight) on table core.question_topics to attempt_grader;
drop policy if exists attempt_grader_question_topics_read on core.question_topics;
create policy attempt_grader_question_topics_read on core.question_topics
  for select to attempt_grader using (true);

grant select, insert on table core.attempt_topic_results to attempt_grader;
drop policy if exists attempt_grader_attempt_topic_results_read on core.attempt_topic_results;
create policy attempt_grader_attempt_topic_results_read on core.attempt_topic_results
  for select to attempt_grader
  using (
    exists (
      select 1
      from core.attempts as a
      where a.id = attempt_id
        and a.user_id = (select private.current_user_id())
    )
  );
drop policy if exists attempt_grader_attempt_topic_results_insert on core.attempt_topic_results;
create policy attempt_grader_attempt_topic_results_insert on core.attempt_topic_results
  for insert to attempt_grader
  with check (
    exists (
      select 1
      from core.attempts as a
      where a.id = attempt_id
        and a.user_id = (select private.current_user_id())
        and a.status in ('EXPIRED', 'GRADED')
    )
  );
drop policy if exists attempt_grader_attempt_topic_results_update on core.attempt_topic_results;

grant select, insert on table core.student_topic_stats to attempt_grader;
grant update (
  total_weight,
  correct_weight,
  blank_weight,
  attempts_count,
  last_practiced_at,
  updated_at
) on table core.student_topic_stats to attempt_grader;
drop policy if exists attempt_grader_student_topic_stats_read on core.student_topic_stats;
create policy attempt_grader_student_topic_stats_read on core.student_topic_stats
  for select to attempt_grader
  using (user_id = (select private.current_user_id()));
drop policy if exists attempt_grader_student_topic_stats_insert on core.student_topic_stats;
create policy attempt_grader_student_topic_stats_insert on core.student_topic_stats
  for insert to attempt_grader
  with check (user_id = (select private.current_user_id()));
drop policy if exists attempt_grader_student_topic_stats_update on core.student_topic_stats;
create policy attempt_grader_student_topic_stats_update on core.student_topic_stats
  for update to attempt_grader
  using (user_id = (select private.current_user_id()))
  with check (user_id = (select private.current_user_id()));

-- Extend invoker-rights helper to also write `attempt_topic_results` and `student_topic_stats`.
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

  v_study_date := (p_finalized_at at time zone 'UTC')::date;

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
