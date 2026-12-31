-- T049.1 / T049.3: Study plans, items, attempt links, and persisted
-- recommendations per Word v2.2 §34, backed by least-privilege role
-- `study_plan_manager` (nologin noinherit, SECURITY DEFINER, search_path = '').
-- Zero direct Data API grants on any `core` table; callers access only their
-- own records through `api.get_my_study_plan()`, `api.save_my_study_plan(...)`,
-- and `api.get_study_plan_inputs()`.
-- Enforces `score_release_at` on mastery inputs (matching `api.get_student_dashboard`),
-- recursive published-branch visibility for topics and lessons on BOTH writes and reads,
-- and strict JSONB element validation/size caps.

create table core.study_plans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references core.profiles (user_id),
  title text not null check (btrim(title) <> ''),
  start_date date not null,
  end_date date not null,
  status text not null default 'active' check (
    status in ('active', 'completed', 'archived')
  ),
  algorithm_version text not null default 'v1.0.0' check (
    btrim(algorithm_version) <> ''
  ),
  generated_at timestamptz not null default now(),
  constraint ck_study_plans_date_range check (end_date >= start_date)
);

create index idx_study_plans_user_generated
  on core.study_plans (user_id, generated_at desc);

create unique index uq_study_plans_user_active
  on core.study_plans (user_id)
  where status = 'active';

alter table core.study_plans enable row level security;
revoke all on table core.study_plans from public, anon, authenticated, service_role;

create table core.study_plan_items (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references core.study_plans (id) on delete cascade,
  topic_id uuid not null references core.topics (id),
  lesson_id uuid references core.lessons (id),
  task_type text not null check (
    task_type in ('theory', 'practice', 'review', 'retest')
  ),
  scheduled_date date not null,
  target_questions integer not null default 0 check (target_questions >= 0),
  reason text not null check (btrim(reason) <> ''),
  status text not null default 'pending' check (
    status in ('pending', 'in_progress', 'completed', 'skipped')
  ),
  constraint uq_study_plan_items_slot unique (
    plan_id, topic_id, scheduled_date, task_type
  )
);

create index idx_study_plan_items_plan_date
  on core.study_plan_items (plan_id, scheduled_date);

alter table core.study_plan_items enable row level security;
revoke all on table core.study_plan_items from public, anon, authenticated, service_role;

create table core.study_plan_item_attempts (
  plan_item_id uuid not null references core.study_plan_items (id) on delete cascade,
  attempt_id uuid not null references core.attempts (id),
  primary key (plan_item_id, attempt_id)
);

alter table core.study_plan_item_attempts enable row level security;
revoke all on table core.study_plan_item_attempts from public, anon, authenticated, service_role;

create table core.recommendations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references core.profiles (user_id),
  topic_id uuid not null references core.topics (id),
  recommendation_type text not null check (
    recommendation_type in ('priority', 'normal', 'maintain', 'diagnostic')
  ),
  priority_score numeric(5, 2) check (
    priority_score is null or (priority_score >= 0 and priority_score <= 100)
  ),
  reason text not null check (btrim(reason) <> ''),
  status text not null default 'active' check (
    status in ('active', 'accepted', 'dismissed', 'completed')
  ),
  algorithm_version text not null default 'v1.0.0' check (
    btrim(algorithm_version) <> ''
  ),
  created_at timestamptz not null default now()
);

create index idx_recommendations_user_created
  on core.recommendations (user_id, created_at desc);

alter table core.recommendations enable row level security;
revoke all on table core.recommendations from public, anon, authenticated, service_role;

create role study_plan_manager nologin noinherit;

grant usage on schema core, private, api to study_plan_manager;
grant execute on function private.current_user_id() to study_plan_manager;

grant select (id, name) on table core.roles to study_plan_manager;
grant select (user_id, role_id) on table core.user_roles to study_plan_manager;
grant select (user_id, target_score, exam_date, daily_study_minutes)
  on table core.student_settings to study_plan_manager;
grant select (id, code, name, sort_order) on table core.subjects to study_plan_manager;
grant select (id, subject_id, parent_id, name, sort_order, status, importance_score)
  on table core.topics to study_plan_manager;
grant select (id, topic_id, title, status) on table core.lessons to study_plan_manager;
grant select (user_id, topic_id, mastery_score, last_practiced_at)
  on table core.student_topic_stats to study_plan_manager;

-- Minimal read-only grants for the released-only `score_release_at` fallback.
grant select (id, score_release_at) on table core.exam_versions to study_plan_manager;
grant select (id, user_id, exam_version_id, status, raw_score, started_at, submitted_at, finalized_at)
  on table core.attempts to study_plan_manager;
grant select (id, attempt_id, question_version_id) on table core.attempt_questions to study_plan_manager;
grant select (attempt_question_id, selected_option_id, is_correct)
  on table core.attempt_answers to study_plan_manager;
grant select (id, question_id) on table core.question_versions to study_plan_manager;
grant select (question_version_id, topic_id, weight) on table core.question_topics to study_plan_manager;

grant select, insert on table core.study_plans to study_plan_manager;
grant update (status) on table core.study_plans to study_plan_manager;
grant select, insert on table core.study_plan_items to study_plan_manager;
grant select, insert on table core.recommendations to study_plan_manager;
grant update (status) on table core.recommendations to study_plan_manager;

create policy study_plan_manager_roles_read on core.roles
  for select to study_plan_manager using (true);
create policy study_plan_manager_user_roles_read on core.user_roles
  for select to study_plan_manager
  using (user_id = (select private.current_user_id()));
create policy study_plan_manager_settings_read on core.student_settings
  for select to study_plan_manager
  using (user_id = (select private.current_user_id()));
create policy study_plan_manager_subjects_read on core.subjects
  for select to study_plan_manager using (true);
create policy study_plan_manager_topics_read on core.topics
  for select to study_plan_manager using (true);
create policy study_plan_manager_lessons_read on core.lessons
  for select to study_plan_manager using (true);
create policy study_plan_manager_topic_stats_read on core.student_topic_stats
  for select to study_plan_manager
  using (user_id = (select private.current_user_id()));

create policy study_plan_manager_exam_versions_read on core.exam_versions
  for select to study_plan_manager using (true);
create policy study_plan_manager_question_versions_read on core.question_versions
  for select to study_plan_manager using (true);
create policy study_plan_manager_question_topics_read on core.question_topics
  for select to study_plan_manager using (true);
create policy study_plan_manager_attempts_read on core.attempts
  for select to study_plan_manager
  using (user_id = (select private.current_user_id()));
create policy study_plan_manager_attempt_questions_read on core.attempt_questions
  for select to study_plan_manager
  using (
    exists (
      select 1
      from core.attempts as a
      where a.id = attempt_id
        and a.user_id = (select private.current_user_id())
    )
  );
create policy study_plan_manager_attempt_answers_read on core.attempt_answers
  for select to study_plan_manager
  using (
    exists (
      select 1
      from core.attempt_questions as aq
      join core.attempts as a on a.id = aq.attempt_id
      where aq.id = attempt_question_id
        and a.user_id = (select private.current_user_id())
    )
  );

create policy study_plan_manager_plans_read on core.study_plans
  for select to study_plan_manager
  using (user_id = (select private.current_user_id()));
create policy study_plan_manager_plans_insert on core.study_plans
  for insert to study_plan_manager
  with check (user_id = (select private.current_user_id()));
create policy study_plan_manager_plans_update on core.study_plans
  for update to study_plan_manager
  using (user_id = (select private.current_user_id()))
  with check (user_id = (select private.current_user_id()));

create policy study_plan_manager_items_read on core.study_plan_items
  for select to study_plan_manager
  using (
    exists (
      select 1
      from core.study_plans as p
      where p.id = plan_id
        and p.user_id = (select private.current_user_id())
    )
  );
create policy study_plan_manager_items_insert on core.study_plan_items
  for insert to study_plan_manager
  with check (
    exists (
      select 1
      from core.study_plans as p
      where p.id = plan_id
        and p.user_id = (select private.current_user_id())
    )
  );

create policy study_plan_manager_recs_read on core.recommendations
  for select to study_plan_manager
  using (user_id = (select private.current_user_id()));
create policy study_plan_manager_recs_insert on core.recommendations
  for insert to study_plan_manager
  with check (user_id = (select private.current_user_id()));
create policy study_plan_manager_recs_update on core.recommendations
  for update to study_plan_manager
  using (user_id = (select private.current_user_id()))
  with check (user_id = (select private.current_user_id()));

create function api.get_my_study_plan()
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

create function api.save_my_study_plan(
  p_title text,
  p_start_date date,
  p_end_date date,
  p_algorithm_version text,
  p_items jsonb,
  p_recommendations jsonb default '[]'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select private.current_user_id());
  v_has_role boolean;
  v_now timestamptz := pg_catalog.clock_timestamp();
  v_plan_id uuid;
  v_item jsonb;
  v_rec jsonb;
  v_topic_id_text text;
  v_topic_id uuid;
  v_lesson_id_text text;
  v_lesson_id uuid;
  v_task_type text;
  v_sched_date_text text;
  v_sched_date date;
  v_target_q_text text;
  v_target_q integer;
  v_reason text;
  v_rec_type text;
  v_priority_text text;
  v_priority_raw numeric;
  v_priority numeric(5, 2);
  v_topic_visible boolean;
  v_lesson_valid boolean;
  c_uuid_re constant text := '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$';
  c_date_re constant text := '^\d{4}-\d{2}-\d{2}$';
  c_num_re constant text := '^-?\d+(\.\d+)?$';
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

  if p_title is null
     or pg_catalog.char_length(pg_catalog.btrim(p_title)) < 1
     or pg_catalog.char_length(pg_catalog.btrim(p_title)) > 200
     or p_start_date is null or p_end_date is null
     or p_end_date < p_start_date
     or (p_end_date - p_start_date) > 90
     or p_algorithm_version is null
     or pg_catalog.char_length(pg_catalog.btrim(p_algorithm_version)) < 1
     or pg_catalog.char_length(pg_catalog.btrim(p_algorithm_version)) > 50
     or p_items is null or pg_catalog.jsonb_typeof(p_items) <> 'array'
     or pg_catalog.jsonb_array_length(p_items) > 100
     or p_recommendations is null or pg_catalog.jsonb_typeof(p_recommendations) <> 'array'
     or pg_catalog.jsonb_array_length(p_recommendations) > 200 then
    raise exception 'invalid study plan payload' using errcode = '22023';
  end if;

  -- Serialize concurrent plan regeneration per student.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('save_my_study_plan:' || v_uid::text, 0)
  );

  update core.study_plans
  set status = 'archived'
  where user_id = v_uid and status = 'active';

  -- Word §34 recommendations status enum has no 'archived'; superseding active
  -- recommendations on regeneration transitions them to 'dismissed'.
  update core.recommendations
  set status = 'dismissed'
  where user_id = v_uid and status = 'active';

  insert into core.study_plans (
    user_id,
    title,
    start_date,
    end_date,
    status,
    algorithm_version,
    generated_at
  )
  values (
    v_uid,
    pg_catalog.btrim(p_title),
    p_start_date,
    p_end_date,
    'active',
    pg_catalog.btrim(p_algorithm_version),
    v_now
  )
  returning id into v_plan_id;

  for v_item in select * from pg_catalog.jsonb_array_elements(p_items)
  loop
    if pg_catalog.jsonb_typeof(v_item) <> 'object' then
      raise exception 'invalid study plan item' using errcode = '22023';
    end if;

    v_topic_id_text := v_item->>'topic_id';
    if v_topic_id_text is null or v_topic_id_text !~ c_uuid_re then
      raise exception 'invalid item topic_id' using errcode = '22023';
    end if;
    v_topic_id := v_topic_id_text::uuid;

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
    select exists (select 1 from visible where id = v_topic_id)
    into v_topic_visible;

    if not v_topic_visible then
      raise exception 'topic not published or not visible' using errcode = '22023';
    end if;

    v_lesson_id_text := nullif(pg_catalog.btrim(coalesce(v_item->>'lesson_id', '')), '');
    v_lesson_id := null;
    if v_lesson_id_text is not null then
      if v_lesson_id_text !~ c_uuid_re then
        raise exception 'invalid item lesson_id' using errcode = '22023';
      end if;
      v_lesson_id := v_lesson_id_text::uuid;
      select exists (
        select 1
        from core.lessons as l
        where l.id = v_lesson_id
          and l.topic_id = v_topic_id
          and l.status = 'published'
      ) into v_lesson_valid;
      if not v_lesson_valid then
        raise exception 'lesson not published or does not belong to topic' using errcode = '22023';
      end if;
    end if;

    v_task_type := v_item->>'task_type';
    if v_task_type is null or v_task_type not in ('theory', 'practice', 'review', 'retest') then
      raise exception 'invalid item task_type' using errcode = '22023';
    end if;

    v_sched_date_text := v_item->>'scheduled_date';
    if v_sched_date_text is null or v_sched_date_text !~ c_date_re then
      raise exception 'invalid item scheduled_date' using errcode = '22023';
    end if;
    begin
      v_sched_date := v_sched_date_text::date;
    exception when others then
      raise exception 'invalid item scheduled_date' using errcode = '22023';
    end;
    if v_sched_date < p_start_date or v_sched_date > p_end_date then
      raise exception 'scheduled_date outside plan range' using errcode = '22023';
    end if;

    v_target_q_text := coalesce(v_item->>'target_questions', '0');
    if v_target_q_text !~ '^\d{1,3}$' then
      raise exception 'invalid item target_questions' using errcode = '22023';
    end if;
    v_target_q := v_target_q_text::integer;
    if v_target_q < 0 or v_target_q > 500 then
      raise exception 'target_questions out of bounds' using errcode = '22023';
    end if;

    v_reason := pg_catalog.btrim(coalesce(v_item->>'reason', ''));
    if pg_catalog.char_length(v_reason) < 1 or pg_catalog.char_length(v_reason) > 1000 then
      raise exception 'invalid item reason' using errcode = '22023';
    end if;

    insert into core.study_plan_items (
      plan_id,
      topic_id,
      lesson_id,
      task_type,
      scheduled_date,
      target_questions,
      reason,
      status
    )
    values (
      v_plan_id,
      v_topic_id,
      v_lesson_id,
      v_task_type,
      v_sched_date,
      v_target_q,
      v_reason,
      'pending'
    );
  end loop;

  for v_rec in select * from pg_catalog.jsonb_array_elements(p_recommendations)
  loop
    if pg_catalog.jsonb_typeof(v_rec) <> 'object' then
      raise exception 'invalid recommendation item' using errcode = '22023';
    end if;

    v_topic_id_text := v_rec->>'topic_id';
    if v_topic_id_text is null or v_topic_id_text !~ c_uuid_re then
      raise exception 'invalid recommendation topic_id' using errcode = '22023';
    end if;
    v_topic_id := v_topic_id_text::uuid;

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
    select exists (select 1 from visible where id = v_topic_id)
    into v_topic_visible;

    if not v_topic_visible then
      raise exception 'recommendation topic not published or not visible' using errcode = '22023';
    end if;

    v_rec_type := v_rec->>'recommendation_type';
    if v_rec_type is null or v_rec_type not in ('priority', 'normal', 'maintain', 'diagnostic') then
      raise exception 'invalid recommendation_type' using errcode = '22023';
    end if;

    v_priority_text := nullif(pg_catalog.btrim(coalesce(v_rec->>'priority_score', '')), '');
    v_priority := null;
    if v_priority_text is not null then
      if v_priority_text !~ c_num_re then
        raise exception 'invalid priority_score' using errcode = '22023';
      end if;
      begin
        v_priority_raw := v_priority_text::numeric;
      exception when others then
        raise exception 'invalid priority_score' using errcode = '22023';
      end;
      if v_priority_raw < 0 or v_priority_raw > 100 then
        raise exception 'priority_score out of range' using errcode = '22023';
      end if;
      v_priority := pg_catalog.round(v_priority_raw, 2);
    end if;

    v_reason := pg_catalog.btrim(coalesce(v_rec->>'reason', ''));
    if pg_catalog.char_length(v_reason) < 1 or pg_catalog.char_length(v_reason) > 1000 then
      raise exception 'invalid recommendation reason' using errcode = '22023';
    end if;

    insert into core.recommendations (
      user_id,
      topic_id,
      recommendation_type,
      priority_score,
      reason,
      status,
      algorithm_version,
      created_at
    )
    values (
      v_uid,
      v_topic_id,
      v_rec_type,
      v_priority,
      v_reason,
      'active',
      pg_catalog.btrim(p_algorithm_version),
      v_now
    );
  end loop;

  return api.get_my_study_plan();
end;
$$;

-- Helper returning caller-visible published topics plus caller mastery/last-practiced signals.
-- Enforces `score_release_at`: when any finalized attempt is unreleased, recomputes mastery
-- and last_practiced_at strictly from released attempts via a pure STABLE CTE.
create function api.get_study_plan_inputs()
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

revoke all on function api.get_my_study_plan()
  from public, anon, authenticated, service_role;
revoke all on function api.save_my_study_plan(text, date, date, text, jsonb, jsonb)
  from public, anon, authenticated, service_role;
revoke all on function api.get_study_plan_inputs()
  from public, anon, authenticated, service_role;

grant execute on function api.get_my_study_plan() to authenticated;
grant execute on function api.save_my_study_plan(text, date, date, text, jsonb, jsonb) to authenticated;
grant execute on function api.get_study_plan_inputs() to authenticated;

grant study_plan_manager to current_user with set true;
grant create on schema api to study_plan_manager;
alter function api.get_my_study_plan() owner to study_plan_manager;
alter function api.save_my_study_plan(text, date, date, text, jsonb, jsonb) owner to study_plan_manager;
alter function api.get_study_plan_inputs() owner to study_plan_manager;
revoke create on schema api from study_plan_manager;
revoke set option for study_plan_manager from current_user;
