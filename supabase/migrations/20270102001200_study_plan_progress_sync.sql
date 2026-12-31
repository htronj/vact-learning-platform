-- T051.1 / T051.3: Link finalized attempts to matching active study plan items
-- inside `core.study_plan_item_attempts` and advance item status
-- (`pending` -> `in_progress` -> `completed`) based on answered question count.
-- Uses least-privilege owner-scoped grants/RLS on `attempt_grader`, preserves
-- idempotency (`on conflict do nothing`), and never reads correctness or scores
-- (safe with `score_release_at`).

grant select (id, user_id, status, generated_at) on table core.study_plans to attempt_grader;
grant select (id, plan_id, topic_id, task_type, scheduled_date, target_questions, status)
  on table core.study_plan_items to attempt_grader;
grant update (status) on table core.study_plan_items to attempt_grader;
grant select, insert on table core.study_plan_item_attempts to attempt_grader;

create policy attempt_grader_study_plans_read on core.study_plans
  for select to attempt_grader
  using (user_id = (select private.current_user_id()));

create policy attempt_grader_study_plan_items_read on core.study_plan_items
  for select to attempt_grader
  using (
    exists (
      select 1
      from core.study_plans as p
      where p.id = plan_id
        and p.user_id = (select private.current_user_id())
    )
  );

create policy attempt_grader_study_plan_items_update on core.study_plan_items
  for update to attempt_grader
  using (
    status in ('pending', 'in_progress')
    and exists (
      select 1
      from core.study_plans as p
      where p.id = plan_id
        and p.user_id = (select private.current_user_id())
    )
  )
  with check (
    exists (
      select 1
      from core.study_plans as p
      where p.id = plan_id
        and p.user_id = (select private.current_user_id())
    )
  );

create policy attempt_grader_study_plan_item_attempts_read on core.study_plan_item_attempts
  for select to attempt_grader
  using (
    exists (
      select 1
      from core.study_plan_items as i
      join core.study_plans as p on p.id = i.plan_id
      where i.id = plan_item_id
        and p.user_id = (select private.current_user_id())
    )
  );

create policy attempt_grader_study_plan_item_attempts_insert on core.study_plan_item_attempts
  for insert to attempt_grader
  with check (
    exists (
      select 1
      from core.study_plan_items as i
      join core.study_plans as p on p.id = i.plan_id
      where i.id = plan_item_id
        and p.user_id = (select private.current_user_id())
    )
    and exists (
      select 1
      from core.attempts as a
      where a.id = attempt_id
        and a.user_id = (select private.current_user_id())
        and a.status in ('EXPIRED', 'GRADED')
    )
  );

create or replace function private.sync_study_plan_progress(
  p_attempt_id uuid
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_uid uuid := (select private.current_user_id());
  v_plan_id uuid;
  v_item record;
  v_answered_count integer;
begin
  if v_uid is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;

  if p_attempt_id is null then
    raise exception 'attempt_id is required' using errcode = '22023';
  end if;

  if not exists (
    select 1
    from core.attempts as a
    where a.id = p_attempt_id
      and a.user_id = v_uid
      and a.status in ('EXPIRED', 'GRADED')
  ) then
    return;
  end if;

  select p.id
  into v_plan_id
  from core.study_plans as p
  where p.user_id = v_uid
    and p.status = 'active'
  order by p.generated_at desc, p.id desc
  limit 1;

  if not found then
    return;
  end if;

  -- Idempotently link ONLY the single earliest open practice/review/retest item
  -- per topic when the attempt answered at least one weighted question (total_weight > 0).
  insert into core.study_plan_item_attempts (plan_item_id, attempt_id)
  select chosen.id, p_attempt_id
  from (
    select distinct on (i.topic_id)
      i.id
    from core.study_plan_items as i
    join core.attempt_topic_results as atr
      on atr.attempt_id = p_attempt_id
     and atr.topic_id = i.topic_id
     and atr.total_weight > 0
    where i.plan_id = v_plan_id
      and i.task_type in ('practice', 'review', 'retest')
      and i.status in ('pending', 'in_progress')
      and not exists (
        select 1
        from core.study_plan_item_attempts as existing_link
        join core.study_plan_items as existing_item
          on existing_item.id = existing_link.plan_item_id
        where existing_link.attempt_id = p_attempt_id
          and existing_item.plan_id = v_plan_id
          and existing_item.topic_id = i.topic_id
      )
    order by i.topic_id, i.scheduled_date asc, i.id asc
  ) as chosen
  on conflict (plan_item_id, attempt_id) do nothing;

  -- Advance status using answered question count only (no correctness/score inspection).
  for v_item in
    select i.id, i.topic_id, i.target_questions, i.status
    from core.study_plan_items as i
    join core.study_plan_item_attempts as spia
      on spia.plan_item_id = i.id
     and spia.attempt_id = p_attempt_id
    where i.plan_id = v_plan_id
      and i.task_type in ('practice', 'review', 'retest')
      and i.status in ('pending', 'in_progress')
    order by i.id asc
  loop
    select count(distinct aq.id)::integer
    into v_answered_count
    from core.study_plan_item_attempts as spia
    join core.attempt_questions as aq
      on aq.attempt_id = spia.attempt_id
    join core.question_topics as qt
      on qt.question_version_id = aq.question_version_id
     and qt.topic_id = v_item.topic_id
    join core.attempt_answers as aa
      on aa.attempt_question_id = aq.id
     and aa.selected_option_id is not null
    where spia.plan_item_id = v_item.id;

    if v_answered_count > 0 and v_answered_count >= v_item.target_questions then
      update core.study_plan_items
      set status = 'completed'
      where id = v_item.id;
    elsif v_answered_count > 0 and v_item.status = 'pending' then
      update core.study_plan_items
      set status = 'in_progress'
      where id = v_item.id;
    end if;
  end loop;
end;
$$;

revoke all on function private.sync_study_plan_progress(uuid)
  from public, anon, authenticated, service_role;
grant execute on function private.sync_study_plan_progress(uuid)
  to attempt_grader;

-- Wire `private.sync_study_plan_progress(v_attempt.id)` into `private.record_attempt_analytics`.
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

  perform private.sync_study_plan_progress(v_attempt.id);
end;
$$;
