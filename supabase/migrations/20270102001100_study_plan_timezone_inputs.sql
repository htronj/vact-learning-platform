-- T050.2: Expose `time_zone` in `core.student_settings` reads inside
-- `api.get_my_study_plan()` and `api.get_study_plan_inputs()` (defaulting to
-- `'Asia/Ho_Chi_Minh'`), preserving `study_plan_manager` ownership,
-- `SECURITY DEFINER`, `set search_path = ''`, recursive `visible` branch
-- visibility, and `score_release_at` released-only fallback.

grant select (time_zone) on table core.student_settings to study_plan_manager;

create or replace function api.get_my_study_plan()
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
  v_settings jsonb;
  v_plan_row record;
  v_items jsonb;
  v_recs jsonb;
  v_plan jsonb := null;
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

  select pg_catalog.jsonb_build_object(
    'target_score', ss.target_score,
    'exam_date', ss.exam_date,
    'daily_study_minutes', ss.daily_study_minutes,
    'time_zone', coalesce(nullif(pg_catalog.btrim(ss.time_zone), ''), 'Asia/Ho_Chi_Minh')
  )
  into v_settings
  from core.student_settings as ss
  where ss.user_id = v_uid;

  if v_settings is null then
    v_settings := pg_catalog.jsonb_build_object(
      'target_score', null,
      'exam_date', null,
      'daily_study_minutes', null,
      'time_zone', 'Asia/Ho_Chi_Minh'
    );
  end if;

  select p.id, p.title, p.start_date, p.end_date, p.status, p.algorithm_version, p.generated_at
  into v_plan_row
  from core.study_plans as p
  where p.user_id = v_uid
    and p.status = 'active'
  order by p.generated_at desc, p.id desc
  limit 1;

  if found then
    with recursive visible (id) as (
      select t.id
      from core.topics as t
      where t.parent_id is null and (t.status is null or t.status = 'published')
      union all
      select c.id
      from core.topics as c
      join visible as v on v.id = c.parent_id
      where c.status is null or c.status = 'published'
    )
    select coalesce(
      pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'id', i.id,
          'topic_id', i.topic_id,
          'topic_name', t.name,
          'subject_code', s.code,
          'lesson_id', case when l.id is not null then i.lesson_id else null end,
          'lesson_title', l.title,
          'task_type', i.task_type,
          'scheduled_date', i.scheduled_date,
          'target_questions', i.target_questions,
          'reason', i.reason,
          'status', i.status
        )
        order by i.scheduled_date asc, i.task_type asc, i.id asc
      ),
      '[]'::jsonb
    )
    into v_items
    from core.study_plan_items as i
    join visible as v on v.id = i.topic_id
    join core.topics as t on t.id = i.topic_id
    join core.subjects as s on s.id = t.subject_id
    left join core.lessons as l
      on l.id = i.lesson_id
     and l.topic_id = i.topic_id
     and l.status = 'published'
    where i.plan_id = v_plan_row.id;

    v_plan := pg_catalog.jsonb_build_object(
      'id', v_plan_row.id,
      'title', v_plan_row.title,
      'start_date', v_plan_row.start_date,
      'end_date', v_plan_row.end_date,
      'status', v_plan_row.status,
      'algorithm_version', v_plan_row.algorithm_version,
      'generated_at', v_plan_row.generated_at,
      'items', v_items
    );
  end if;

  with recursive visible (id) as (
    select t.id
    from core.topics as t
    where t.parent_id is null and (t.status is null or t.status = 'published')
    union all
    select c.id
    from core.topics as c
    join visible as v on v.id = c.parent_id
    where c.status is null or c.status = 'published'
  )
  select coalesce(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'id', r.id,
        'topic_id', r.topic_id,
        'topic_name', t.name,
        'subject_code', s.code,
        'recommendation_type', r.recommendation_type,
        'priority_score', r.priority_score,
        'reason', r.reason,
        'status', r.status,
        'algorithm_version', r.algorithm_version,
        'created_at', r.created_at
      )
      order by r.priority_score desc nulls last, r.created_at desc, r.id asc
    ),
    '[]'::jsonb
  )
  into v_recs
  from core.recommendations as r
  join visible as v on v.id = r.topic_id
  join core.topics as t on t.id = r.topic_id
  join core.subjects as s on s.id = t.subject_id
  where r.user_id = v_uid
    and r.status = 'active';

  return pg_catalog.jsonb_build_object(
    'plan', v_plan,
    'recommendations', v_recs,
    'settings', v_settings,
    'server_now', v_now
  );
end;
$$;

create or replace function api.get_study_plan_inputs()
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
  v_has_unreleased boolean;
  v_settings jsonb;
  v_topics jsonb;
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

  select pg_catalog.jsonb_build_object(
    'target_score', ss.target_score,
    'exam_date', ss.exam_date,
    'daily_study_minutes', ss.daily_study_minutes,
    'time_zone', coalesce(nullif(pg_catalog.btrim(ss.time_zone), ''), 'Asia/Ho_Chi_Minh')
  )
  into v_settings
  from core.student_settings as ss
  where ss.user_id = v_uid;

  if v_settings is null then
    v_settings := pg_catalog.jsonb_build_object(
      'target_score', null,
      'exam_date', null,
      'daily_study_minutes', null,
      'time_zone', 'Asia/Ho_Chi_Minh'
    );
  end if;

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

  if not v_has_unreleased then
    with recursive visible (id) as (
      select t.id
      from core.topics as t
      where t.parent_id is null and (t.status is null or t.status = 'published')
      union all
      select c.id
      from core.topics as c
      join visible as v on v.id = c.parent_id
      where c.status is null or c.status = 'published'
    )
    select coalesce(
      pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'topic_id', t.id,
          'topic_name', t.name,
          'subject_code', s.code,
          'sort_order', t.sort_order,
          'importance_score', t.importance_score,
          'mastery_score', st.mastery_score,
          'last_practiced_at', st.last_practiced_at
        )
        order by s.sort_order asc, t.sort_order asc, t.id asc
      ),
      '[]'::jsonb
    )
    into v_topics
    from core.topics as t
    join visible as v on v.id = t.id
    join core.subjects as s on s.id = t.subject_id
    left join core.student_topic_stats as st
      on st.user_id = v_uid
     and st.topic_id = t.id;
  else
    with recursive visible (id) as (
      select t.id
      from core.topics as t
      where t.parent_id is null and (t.status is null or t.status = 'published')
      union all
      select c.id
      from core.topics as c
      join visible as v on v.id = c.parent_id
      where c.status is null or c.status = 'published'
    ),
    rel_rows as (
      select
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
        max(sort_ts) as last_practiced_at,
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
    released_topic_stats as (
      select
        c.topic_id,
        c.last_practiced_at,
        case
          when c.total_weight > 0 and r.distinct_count >= 10 then
            pg_catalog.round(
              0.6 * pg_catalog.round((c.correct_weight * 100) / c.total_weight, 2) + 0.4 * r.rec_acc,
              2
            )
          else null
        end as mastery_score
      from cum as c
      left join rec as r on r.topic_id = c.topic_id
    )
    select coalesce(
      pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'topic_id', t.id,
          'topic_name', t.name,
          'subject_code', s.code,
          'sort_order', t.sort_order,
          'importance_score', t.importance_score,
          'mastery_score', rts.mastery_score,
          'last_practiced_at', rts.last_practiced_at
        )
        order by s.sort_order asc, t.sort_order asc, t.id asc
      ),
      '[]'::jsonb
    )
    into v_topics
    from core.topics as t
    join visible as v on v.id = t.id
    join core.subjects as s on s.id = t.subject_id
    left join released_topic_stats as rts on rts.topic_id = t.id;
  end if;

  return pg_catalog.jsonb_build_object(
    'settings', v_settings,
    'topics', v_topics,
    'server_now', v_now
  );
end;
$$;
