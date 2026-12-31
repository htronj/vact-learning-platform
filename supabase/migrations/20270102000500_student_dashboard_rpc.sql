-- T043.1: Owner-scoped student dashboard RPC (`api.get_student_dashboard`)
-- backed by dedicated least-privilege read-only role `dashboard_reader`
-- (nologin noinherit, SECURITY DEFINER, fixed search_path = '').
-- Enforces `score_release_at` policy across EVERY metric (`latest_score`,
-- `highest_score`, `recent_activity`, AND aggregates `summary`, `subjects`,
-- `strong_topics`, `weak_topics`). When the caller has no pending unreleased
-- attempts, reads fast pre-aggregated stats tables; when any finalized attempt
-- is still before `score_release_at`, falls back to released-only computation
-- inside SQL so zero bits from unreleased attempts leak onto the dashboard.

create role dashboard_reader nologin noinherit;

grant usage on schema core, private to dashboard_reader;
grant execute on function private.current_user_id() to dashboard_reader;

grant select (id, name) on table core.roles to dashboard_reader;
grant select (user_id, role_id) on table core.user_roles to dashboard_reader;
grant select (user_id, target_score, exam_date, daily_study_minutes)
  on table core.student_settings to dashboard_reader;
grant select (id, code, name, sort_order) on table core.subjects to dashboard_reader;
grant select (id, subject_id, name) on table core.topics to dashboard_reader;
grant select (id, title) on table core.exams to dashboard_reader;
grant select (id, exam_id, duration_minutes, score_release_at) on table core.exam_versions to dashboard_reader;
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
  max_score
) on table core.attempts to dashboard_reader;
grant select (id, attempt_id, question_version_id) on table core.attempt_questions to dashboard_reader;
-- `is_correct` is read strictly inside the released-only SQL fallback (never exposed in DTO).
grant select (attempt_question_id, selected_option_id, is_correct, time_spent_seconds)
  on table core.attempt_answers to dashboard_reader;
grant select (id, subject_id, question_id) on table core.question_versions to dashboard_reader;
grant select (question_version_id, topic_id, weight) on table core.question_topics to dashboard_reader;
grant select (
  user_id,
  subject_id,
  total_answered,
  total_correct,
  total_wrong,
  total_blank,
  accuracy
) on table core.student_subject_stats to dashboard_reader;
grant select (user_id, topic_id, attempts_count, mastery_score)
  on table core.student_topic_stats to dashboard_reader;
grant select (
  user_id,
  study_date,
  questions_answered,
  correct_count,
  wrong_count,
  blank_count,
  study_seconds
) on table core.daily_learning_stats to dashboard_reader;

create policy dashboard_reader_roles_read on core.roles
  for select to dashboard_reader using (true);
create policy dashboard_reader_user_roles_read on core.user_roles
  for select to dashboard_reader
  using (user_id = (select private.current_user_id()));
create policy dashboard_reader_student_settings_read on core.student_settings
  for select to dashboard_reader
  using (user_id = (select private.current_user_id()));
create policy dashboard_reader_subjects_read on core.subjects
  for select to dashboard_reader using (true);
create policy dashboard_reader_topics_read on core.topics
  for select to dashboard_reader using (true);
create policy dashboard_reader_exams_read on core.exams
  for select to dashboard_reader using (true);
create policy dashboard_reader_exam_versions_read on core.exam_versions
  for select to dashboard_reader using (true);
create policy dashboard_reader_question_versions_read on core.question_versions
  for select to dashboard_reader using (true);
create policy dashboard_reader_question_topics_read on core.question_topics
  for select to dashboard_reader using (true);
create policy dashboard_reader_attempts_read on core.attempts
  for select to dashboard_reader
  using (user_id = (select private.current_user_id()));
create policy dashboard_reader_attempt_questions_read on core.attempt_questions
  for select to dashboard_reader
  using (
    exists (
      select 1
      from core.attempts as a
      where a.id = attempt_id
        and a.user_id = (select private.current_user_id())
    )
  );
create policy dashboard_reader_attempt_answers_read on core.attempt_answers
  for select to dashboard_reader
  using (
    exists (
      select 1
      from core.attempt_questions as aq
      join core.attempts as a on a.id = aq.attempt_id
      where aq.id = attempt_question_id
        and a.user_id = (select private.current_user_id())
    )
  );
create policy dashboard_reader_student_subject_stats_read on core.student_subject_stats
  for select to dashboard_reader
  using (user_id = (select private.current_user_id()));
create policy dashboard_reader_student_topic_stats_read on core.student_topic_stats
  for select to dashboard_reader
  using (user_id = (select private.current_user_id()));
create policy dashboard_reader_daily_learning_stats_read on core.daily_learning_stats
  for select to dashboard_reader
  using (user_id = (select private.current_user_id()));

create function api.get_student_dashboard()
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
  v_has_unreleased boolean;
  v_latest_score jsonb;
  v_highest_score jsonb;
  v_total_practiced integer;
  v_total_correct integer;
  v_total_wrong integer;
  v_total_blank integer;
  v_total_study_seconds integer;
  v_overall_accuracy numeric(5, 2);
  v_streak_days integer;
  v_settings jsonb;
  v_in_progress jsonb;
  v_subjects jsonb;
  v_strong_topics jsonb;
  v_weak_topics jsonb;
  v_recent_activity jsonb;
  v_has_data boolean;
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

  -- Latest score-released finalized attempt.
  select pg_catalog.jsonb_build_object(
    'attempt_id', s.id,
    'exam_id', s.exam_id,
    'exam_title', s.exam_title,
    'raw_score', s.raw_score,
    'max_score', s.max_score,
    'submitted_at', s.submitted_at,
    'finalized_at', s.finalized_at
  )
  into v_latest_score
  from (
    select
      a.id,
      ev.exam_id,
      e.title as exam_title,
      a.raw_score,
      a.max_score,
      a.submitted_at,
      a.finalized_at
    from core.attempts as a
    left join core.exam_versions as ev on ev.id = a.exam_version_id
    left join core.exams as e on e.id = ev.exam_id
    where a.user_id = v_uid
      and a.status in ('EXPIRED', 'GRADED')
      and a.raw_score is not null
      and (ev.score_release_at is null or v_now >= ev.score_release_at)
    order by coalesce(a.finalized_at, a.submitted_at, a.started_at) desc, a.id desc
    limit 1
  ) as s;

  -- Highest score-released finalized attempt.
  select pg_catalog.jsonb_build_object(
    'attempt_id', s.id,
    'exam_id', s.exam_id,
    'exam_title', s.exam_title,
    'raw_score', s.raw_score,
    'max_score', s.max_score,
    'submitted_at', s.submitted_at,
    'finalized_at', s.finalized_at
  )
  into v_highest_score
  from (
    select
      a.id,
      ev.exam_id,
      e.title as exam_title,
      a.raw_score,
      a.max_score,
      a.submitted_at,
      a.finalized_at
    from core.attempts as a
    left join core.exam_versions as ev on ev.id = a.exam_version_id
    left join core.exams as e on e.id = ev.exam_id
    where a.user_id = v_uid
      and a.status in ('EXPIRED', 'GRADED')
      and a.raw_score is not null
      and (ev.score_release_at is null or v_now >= ev.score_release_at)
    order by a.raw_score desc, coalesce(a.finalized_at, a.submitted_at, a.started_at) desc, a.id desc
    limit 1
  ) as s;

  if not v_has_unreleased then
    -- Fast path: pre-aggregated tables contain only released attempts.
    select
      coalesce(sum(d.questions_answered), 0)::integer,
      coalesce(sum(d.correct_count), 0)::integer,
      coalesce(sum(d.wrong_count), 0)::integer,
      coalesce(sum(d.blank_count), 0)::integer,
      coalesce(sum(d.study_seconds), 0)::integer
    into
      v_total_practiced,
      v_total_correct,
      v_total_wrong,
      v_total_blank,
      v_total_study_seconds
    from core.daily_learning_stats as d
    where d.user_id = v_uid;

    with active_days as (
      select distinct d.study_date
      from core.daily_learning_stats as d
      where d.user_id = v_uid
        and d.questions_answered > 0
        and d.study_date <= v_today
    ),
    anchor as (
      select case
        when exists (select 1 from active_days where study_date = v_today) then v_today
        when exists (select 1 from active_days where study_date = v_today - 1) then v_today - 1
        else null::date
      end as start_date
    ),
    numbered as (
      select
        ad.study_date,
        an.start_date,
        (an.start_date - ad.study_date) as diff_days,
        row_number() over (order by ad.study_date desc) - 1 as seq
      from active_days as ad
      cross join anchor as an
      where an.start_date is not null
        and ad.study_date <= an.start_date
    )
    select count(*)::integer
    into v_streak_days
    from numbered
    where diff_days = seq;

    select coalesce(
      pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'subject_id', s.id,
          'code', s.code,
          'name', s.name,
          'total_answered', coalesce(st.total_answered, 0),
          'total_correct', coalesce(st.total_correct, 0),
          'total_wrong', coalesce(st.total_wrong, 0),
          'total_blank', coalesce(st.total_blank, 0),
          'accuracy', st.accuracy
        )
        order by s.sort_order asc, s.code asc
      ),
      '[]'::jsonb
    )
    into v_subjects
    from core.subjects as s
    left join core.student_subject_stats as st
      on st.user_id = v_uid
     and st.subject_id = s.id;

    select coalesce(
      pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'topic_id', st.topic_id,
          'topic_name', st.topic_name,
          'subject_code', st.subject_code,
          'mastery_score', st.mastery_score,
          'attempts_count', st.attempts_count
        )
        order by st.mastery_score desc, st.topic_id asc
      ),
      '[]'::jsonb
    )
    into v_strong_topics
    from (
      select
        ts.topic_id,
        t.name as topic_name,
        sub.code as subject_code,
        ts.mastery_score,
        ts.attempts_count
      from core.student_topic_stats as ts
      join core.topics as t on t.id = ts.topic_id
      join core.subjects as sub on sub.id = t.subject_id
      where ts.user_id = v_uid
        and ts.mastery_score is not null
        and ts.mastery_score >= 60
      order by ts.mastery_score desc, ts.topic_id asc
      limit 3
    ) as st;

    select coalesce(
      pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'topic_id', wt.topic_id,
          'topic_name', wt.topic_name,
          'subject_code', wt.subject_code,
          'mastery_score', wt.mastery_score,
          'attempts_count', wt.attempts_count
        )
        order by wt.mastery_score asc, wt.topic_id asc
      ),
      '[]'::jsonb
    )
    into v_weak_topics
    from (
      select
        ts.topic_id,
        t.name as topic_name,
        sub.code as subject_code,
        ts.mastery_score,
        ts.attempts_count
      from core.student_topic_stats as ts
      join core.topics as t on t.id = ts.topic_id
      join core.subjects as sub on sub.id = t.subject_id
      where ts.user_id = v_uid
        and ts.mastery_score is not null
        and ts.mastery_score < 60
      order by ts.mastery_score asc, ts.topic_id asc
      limit 3
    ) as wt;
  else
    -- Strict released-only fallback: exclude every unreleased finalized attempt
    -- from summary, streak, subjects, and topic mastery aggregates.
    with released_attempts as (
      select
        a.id,
        a.started_at,
        coalesce(a.finalized_at, a.submitted_at, a.started_at) as sort_ts,
        (coalesce(a.finalized_at, a.submitted_at, a.started_at) at time zone 'UTC')::date as study_date,
        ev.duration_minutes
      from core.attempts as a
      left join core.exam_versions as ev on ev.id = a.exam_version_id
      where a.user_id = v_uid
        and a.status in ('EXPIRED', 'GRADED')
        and a.raw_score is not null
        and (ev.score_release_at is null or v_now >= ev.score_release_at)
    ),
    per_attempt as (
      select
        ra.id,
        ra.study_date,
        count(*) filter (where aa.selected_option_id is not null)::integer as answered_count,
        count(*) filter (where aa.selected_option_id is not null and aa.is_correct is true)::integer as correct_count,
        count(*) filter (where aa.selected_option_id is not null and aa.is_correct is false)::integer as wrong_count,
        count(*) filter (where aa.selected_option_id is null)::integer as blank_count,
        case
          when coalesce(sum(aa.time_spent_seconds), 0) > 0 then coalesce(sum(aa.time_spent_seconds), 0)::integer
          else greatest(
            0::numeric,
            least(
              coalesce(ra.duration_minutes::numeric * 60, 86400::numeric),
              pg_catalog.floor(extract(epoch from (ra.sort_ts - ra.started_at)))
            )
          )::integer
        end as study_seconds
      from released_attempts as ra
      join core.attempt_questions as aq on aq.attempt_id = ra.id
      left join core.attempt_answers as aa on aa.attempt_question_id = aq.id
      group by ra.id, ra.study_date, ra.duration_minutes, ra.sort_ts, ra.started_at
    )
    select
      coalesce(sum(pa.answered_count), 0)::integer,
      coalesce(sum(pa.correct_count), 0)::integer,
      coalesce(sum(pa.wrong_count), 0)::integer,
      coalesce(sum(pa.blank_count), 0)::integer,
      coalesce(sum(pa.study_seconds), 0)::integer
    into
      v_total_practiced,
      v_total_correct,
      v_total_wrong,
      v_total_blank,
      v_total_study_seconds
    from per_attempt as pa;

    with active_days as (
      select distinct (coalesce(a.finalized_at, a.submitted_at, a.started_at) at time zone 'UTC')::date as study_date
      from core.attempts as a
      left join core.exam_versions as ev on ev.id = a.exam_version_id
      join core.attempt_questions as aq on aq.attempt_id = a.id
      join core.attempt_answers as aa on aa.attempt_question_id = aq.id
      where a.user_id = v_uid
        and a.status in ('EXPIRED', 'GRADED')
        and a.raw_score is not null
        and (ev.score_release_at is null or v_now >= ev.score_release_at)
        and aa.selected_option_id is not null
        and (coalesce(a.finalized_at, a.submitted_at, a.started_at) at time zone 'UTC')::date <= v_today
    ),
    anchor as (
      select case
        when exists (select 1 from active_days where study_date = v_today) then v_today
        when exists (select 1 from active_days where study_date = v_today - 1) then v_today - 1
        else null::date
      end as start_date
    ),
    numbered as (
      select
        ad.study_date,
        an.start_date,
        (an.start_date - ad.study_date) as diff_days,
        row_number() over (order by ad.study_date desc) - 1 as seq
      from active_days as ad
      cross join anchor as an
      where an.start_date is not null
        and ad.study_date <= an.start_date
    )
    select count(*)::integer
    into v_streak_days
    from numbered
    where diff_days = seq;

    with rel_subjects as (
      select
        qv.subject_id,
        count(*) filter (where aa.selected_option_id is not null)::integer as total_answered,
        count(*) filter (where aa.selected_option_id is not null and aa.is_correct is true)::integer as total_correct,
        count(*) filter (where aa.selected_option_id is not null and aa.is_correct is false)::integer as total_wrong,
        count(*) filter (where aa.selected_option_id is null)::integer as total_blank
      from core.attempts as a
      left join core.exam_versions as ev on ev.id = a.exam_version_id
      join core.attempt_questions as aq on aq.attempt_id = a.id
      join core.question_versions as qv on qv.id = aq.question_version_id
      left join core.attempt_answers as aa on aa.attempt_question_id = aq.id
      where a.user_id = v_uid
        and a.status in ('EXPIRED', 'GRADED')
        and a.raw_score is not null
        and (ev.score_release_at is null or v_now >= ev.score_release_at)
      group by qv.subject_id
    )
    select coalesce(
      pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'subject_id', s.id,
          'code', s.code,
          'name', s.name,
          'total_answered', coalesce(rs.total_answered, 0),
          'total_correct', coalesce(rs.total_correct, 0),
          'total_wrong', coalesce(rs.total_wrong, 0),
          'total_blank', coalesce(rs.total_blank, 0),
          'accuracy', case
            when coalesce(rs.total_answered, 0) = 0 then null
            else pg_catalog.round((rs.total_correct::numeric * 100) / rs.total_answered, 2)
          end
        )
        order by s.sort_order asc, s.code asc
      ),
      '[]'::jsonb
    )
    into v_subjects
    from core.subjects as s
    left join rel_subjects as rs on rs.subject_id = s.id;

    -- Recompute topic mastery strictly from released finalized attempts (pure STABLE CTE).
    with rel_rows as (
      select
        a.id as attempt_id,
        coalesce(a.finalized_at, a.submitted_at, a.started_at) as sort_ts,
        aq.id as aq_id,
        qv.question_id,
        qt.topic_id,
        qt.weight,
        aa.selected_option_id,
        aa.is_correct
      from core.attempts as a
      left join core.exam_versions as ev on ev.id = a.exam_version_id
      join core.attempt_questions as aq on aq.attempt_id = a.id
      join core.question_versions as qv on qv.id = aq.question_version_id
      join core.question_topics as qt on qt.question_version_id = aq.question_version_id
      left join core.attempt_answers as aa on aa.attempt_question_id = aq.id
      where a.user_id = v_uid
        and a.status in ('EXPIRED', 'GRADED')
        and a.raw_score is not null
        and (ev.score_release_at is null or v_now >= ev.score_release_at)
    ),
    cum as (
      select
        topic_id,
        count(distinct attempt_id)::integer as attempts_count,
        coalesce(sum(weight) filter (where selected_option_id is not null and is_correct is true), 0) as correct_weight,
        coalesce(sum(weight) filter (where selected_option_id is not null), 0) as total_weight
      from rel_rows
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
      from rel_rows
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
    rec as (
      select
        topic_id,
        max(distinct_count)::integer as distinct_count,
        pg_catalog.round(
          (coalesce(sum(weight) filter (where is_correct is true), 0) * 100) / sum(weight),
          2
        ) as rec_acc
      from ranked_distinct
      where rn <= 20
      group by topic_id
    ),
    released_mastery as (
      select
        c.topic_id,
        t.name as topic_name,
        sub.code as subject_code,
        pg_catalog.round(
          0.6 * pg_catalog.round((c.correct_weight * 100) / c.total_weight, 2) + 0.4 * r.rec_acc,
          2
        ) as mastery_score,
        c.attempts_count
      from cum as c
      join rec as r on r.topic_id = c.topic_id
      join core.topics as t on t.id = c.topic_id
      join core.subjects as sub on sub.id = t.subject_id
      where c.total_weight > 0
        and r.distinct_count >= 10
    )
    select
      coalesce((
        select pg_catalog.jsonb_agg(
          pg_catalog.jsonb_build_object(
            'topic_id', st.topic_id,
            'topic_name', st.topic_name,
            'subject_code', st.subject_code,
            'mastery_score', st.mastery_score,
            'attempts_count', st.attempts_count
          )
          order by st.mastery_score desc, st.topic_id asc
        )
        from (
          select * from released_mastery
          where mastery_score >= 60
          order by mastery_score desc, topic_id asc
          limit 3
        ) as st
      ), '[]'::jsonb),
      coalesce((
        select pg_catalog.jsonb_agg(
          pg_catalog.jsonb_build_object(
            'topic_id', wt.topic_id,
            'topic_name', wt.topic_name,
            'subject_code', wt.subject_code,
            'mastery_score', wt.mastery_score,
            'attempts_count', wt.attempts_count
          )
          order by wt.mastery_score asc, wt.topic_id asc
        )
        from (
          select * from released_mastery
          where mastery_score < 60
          order by mastery_score asc, topic_id asc
          limit 3
        ) as wt
      ), '[]'::jsonb)
    into v_strong_topics, v_weak_topics;
  end if;

  v_overall_accuracy := case
    when v_total_practiced = 0 then null
    else pg_catalog.round((v_total_correct::numeric * 100) / v_total_practiced, 2)
  end;

  -- Student settings (nullable fields when not configured).
  select pg_catalog.jsonb_build_object(
    'target_score', ss.target_score,
    'exam_date', ss.exam_date,
    'daily_study_minutes', ss.daily_study_minutes
  )
  into v_settings
  from core.student_settings as ss
  where ss.user_id = v_uid;

  if v_settings is null then
    v_settings := pg_catalog.jsonb_build_object(
      'target_score', null,
      'exam_date', null,
      'daily_study_minutes', null
    );
  end if;

  -- Latest active (unexpired) IN_PROGRESS attempt.
  select pg_catalog.jsonb_build_object(
    'attempt_id', ip.id,
    'exam_id', ip.exam_id,
    'exam_title', ip.exam_title,
    'mode', ip.mode,
    'started_at', ip.started_at,
    'expires_at', ip.expires_at,
    'answered_count', ip.answered_count,
    'total_questions', ip.total_questions
  )
  into v_in_progress
  from (
    select
      a.id,
      ev.exam_id,
      e.title as exam_title,
      a.mode,
      a.started_at,
      a.expires_at,
      coalesce(cnt.answered_count, 0)::integer as answered_count,
      coalesce(cnt.total_questions, 0)::integer as total_questions
    from core.attempts as a
    left join core.exam_versions as ev on ev.id = a.exam_version_id
    left join core.exams as e on e.id = ev.exam_id
    left join lateral (
      select
        count(*)::integer as total_questions,
        count(*) filter (where aa.selected_option_id is not null)::integer as answered_count
      from core.attempt_questions as aq
      left join core.attempt_answers as aa on aa.attempt_question_id = aq.id
      where aq.attempt_id = a.id
    ) as cnt on true
    where a.user_id = v_uid
      and a.status = 'IN_PROGRESS'
      and (a.expires_at is null or a.expires_at > v_now)
    order by a.started_at desc, a.id desc
    limit 1
  ) as ip;

  -- Recent activity (up to 5 attempts; unreleased/in-progress scores masked to null).
  select coalesce(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'attempt_id', ra.id,
        'exam_id', ra.exam_id,
        'exam_title', ra.exam_title,
        'mode', ra.mode,
        'status', ra.status,
        'started_at', ra.started_at,
        'submitted_at', ra.submitted_at,
        'raw_score', case when ra.score_visible then ra.raw_score else null end,
        'max_score', ra.max_score
      )
      order by coalesce(ra.submitted_at, ra.started_at) desc, ra.started_at desc, ra.id desc
    ),
    '[]'::jsonb
  )
  into v_recent_activity
  from (
    select
      a.id,
      ev.exam_id,
      e.title as exam_title,
      a.mode,
      a.status,
      a.started_at,
      a.submitted_at,
      a.raw_score,
      a.max_score,
      (
        a.status in ('EXPIRED', 'GRADED')
        and a.raw_score is not null
        and (ev.score_release_at is null or v_now >= ev.score_release_at)
      ) as score_visible
    from core.attempts as a
    left join core.exam_versions as ev on ev.id = a.exam_version_id
    left join core.exams as e on e.id = ev.exam_id
    where a.user_id = v_uid
    order by coalesce(a.submitted_at, a.started_at) desc, a.started_at desc, a.id desc
    limit 5
  ) as ra;

  v_has_data := (
    v_total_practiced > 0
    or v_total_blank > 0
    or v_latest_score is not null
    or v_in_progress is not null
    or pg_catalog.jsonb_array_length(v_recent_activity) > 0
  );

  return pg_catalog.jsonb_build_object(
    'has_data', v_has_data,
    'latest_score', v_latest_score,
    'highest_score', v_highest_score,
    'summary', pg_catalog.jsonb_build_object(
      'total_practiced_questions', v_total_practiced,
      'total_correct', v_total_correct,
      'total_wrong', v_total_wrong,
      'total_blank', v_total_blank,
      'overall_accuracy', v_overall_accuracy,
      'streak_days', coalesce(v_streak_days, 0),
      'total_study_seconds', v_total_study_seconds
    ),
    'settings', v_settings,
    'in_progress_attempt', v_in_progress,
    'subjects', v_subjects,
    'strong_topics', v_strong_topics,
    'weak_topics', v_weak_topics,
    'recent_activity', v_recent_activity,
    'server_now', v_now
  );
end;
$$;

revoke all on function api.get_student_dashboard()
  from public, anon, authenticated, service_role;
grant execute on function api.get_student_dashboard()
  to authenticated;

grant dashboard_reader to current_user with set true;
grant create on schema api to dashboard_reader;
alter function api.get_student_dashboard() owner to dashboard_reader;
revoke create on schema api from dashboard_reader;
revoke set option for dashboard_reader from current_user;
