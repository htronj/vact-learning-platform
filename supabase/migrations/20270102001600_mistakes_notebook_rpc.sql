-- T053.1 / T053.3 (backend) / T053.4: Mistakes notebook RPCs backed by
-- least-privilege role `mistakes_manager` (nologin noinherit, SECURITY DEFINER,
-- fixed `search_path = ''`).
-- Zero direct Data API grants on any underlying table.
-- Strict release gating (T001.5 / T052.2 review note):
--   - `score_release_at`: wrong counts, timestamps, latest wrong attempt
--     question, resolved status, and row visibility are derived ONLY from
--     released finalized attempts (`ev.score_release_at is null or <= v_now`).
--     Schedule metadata (`next_review_at`, `interval_days`, `repetition_count`,
--     `is_due`) is hidden (`null`) whenever any unreleased finalized attempt
--     touches that `(user_id, question_id)`.
--   - `feedback_release_at`: `correct_option_id`, `explanation`, and `hint`
--     are physically omitted from the response AND blocked by RLS on
--     `private.question_answer_keys` until `feedback_release_at <= v_now`.
--   - Historical version preservation: `api.get_my_mistake_detail` ALWAYS
--     pins `question_version_id` from the released wrong `attempt_questions`
--     row even if newer versions (V2+) are published later.
--   - Similar question candidates (`T053.4`): strictly published questions in
--     the caller's visible published topic branch, excluding the original
--     `question_id`, with zero answer keys/explanations/hints.

create role mistakes_manager nologin noinherit;

grant usage on schema core, private, api to mistakes_manager;
grant execute on function private.current_user_id() to mistakes_manager;

grant select (id, name) on table core.roles to mistakes_manager;
grant select (user_id, role_id) on table core.user_roles to mistakes_manager;
grant select (id, code, name, sort_order) on table core.subjects to mistakes_manager;
grant select (id, subject_id, parent_id, name, sort_order, status)
  on table core.topics to mistakes_manager;
grant select (id, status) on table core.questions to mistakes_manager;
grant select (
  id,
  question_id,
  version_no,
  subject_id,
  group_version_id,
  content,
  difficulty,
  explanation,
  hint,
  version_status
) on table core.question_versions to mistakes_manager;
grant select (id, question_version_id, content, sort_order)
  on table core.question_options to mistakes_manager;
grant select (question_version_id, topic_id, is_primary)
  on table core.question_topics to mistakes_manager;
grant select (id, title, content, version_status)
  on table core.question_group_versions to mistakes_manager;
grant select (id, score_release_at, feedback_release_at)
  on table core.exam_versions to mistakes_manager;
grant select (id, user_id, exam_version_id, status, raw_score, finalized_at)
  on table core.attempts to mistakes_manager;
grant select (id, attempt_id, question_version_id, sort_order)
  on table core.attempt_questions to mistakes_manager;
grant select (attempt_question_id, selected_option_id, is_correct)
  on table core.attempt_answers to mistakes_manager;
grant select (user_id, question_id, mistake_reason)
  on table core.student_mistakes to mistakes_manager;
grant update (mistake_reason) on table core.student_mistakes to mistakes_manager;
grant select (user_id, question_id, next_review_at, interval_days, repetition_count)
  on table core.review_schedules to mistakes_manager;
grant select (user_id, topic_id, mastery_score)
  on table core.student_topic_stats to mistakes_manager;
grant select (question_version_id, correct_option_id)
  on table private.question_answer_keys to mistakes_manager;

-- RLS policies for mistakes_manager.
create policy mistakes_manager_roles_read on core.roles
  for select to mistakes_manager using (true);
create policy mistakes_manager_user_roles_read on core.user_roles
  for select to mistakes_manager using (user_id = (select private.current_user_id()));
create policy mistakes_manager_subjects_read on core.subjects
  for select to mistakes_manager using (true);
create policy mistakes_manager_topics_read on core.topics
  for select to mistakes_manager using (status = 'published');
create policy mistakes_manager_questions_read on core.questions
  for select to mistakes_manager using (status = 'published');
create policy mistakes_manager_question_versions_read on core.question_versions
  for select to mistakes_manager
  using (
    version_status = 'published'
    or exists (
      select 1
      from core.attempt_questions as aq
      join core.attempts as a on a.id = aq.attempt_id
      where aq.question_version_id = core.question_versions.id
        and a.user_id = (select private.current_user_id())
        and a.status in ('EXPIRED', 'GRADED')
        and a.raw_score is not null
    )
  );
create policy mistakes_manager_question_options_read on core.question_options
  for select to mistakes_manager
  using (
    exists (
      select 1
      from core.attempt_questions as aq
      join core.attempts as a on a.id = aq.attempt_id
      where aq.question_version_id = core.question_options.question_version_id
        and a.user_id = (select private.current_user_id())
        and a.status in ('EXPIRED', 'GRADED')
        and a.raw_score is not null
    )
  );
create policy mistakes_manager_question_topics_read on core.question_topics
  for select to mistakes_manager using (true);
create policy mistakes_manager_group_versions_read on core.question_group_versions
  for select to mistakes_manager
  using (
    exists (
      select 1
      from core.question_versions as qv
      join core.attempt_questions as aq on aq.question_version_id = qv.id
      join core.attempts as a on a.id = aq.attempt_id
      where qv.group_version_id = core.question_group_versions.id
        and a.user_id = (select private.current_user_id())
        and a.status in ('EXPIRED', 'GRADED')
        and a.raw_score is not null
    )
  );
create policy mistakes_manager_exam_versions_read on core.exam_versions
  for select to mistakes_manager using (true);
create policy mistakes_manager_attempts_read on core.attempts
  for select to mistakes_manager using (user_id = (select private.current_user_id()));
create policy mistakes_manager_attempt_questions_read on core.attempt_questions
  for select to mistakes_manager
  using (
    exists (
      select 1
      from core.attempts as a
      where a.id = core.attempt_questions.attempt_id
        and a.user_id = (select private.current_user_id())
    )
  );
create policy mistakes_manager_attempt_answers_read on core.attempt_answers
  for select to mistakes_manager
  using (
    exists (
      select 1
      from core.attempt_questions as aq
      join core.attempts as a on a.id = aq.attempt_id
      where aq.id = core.attempt_answers.attempt_question_id
        and a.user_id = (select private.current_user_id())
    )
  );
create policy mistakes_manager_student_mistakes_read on core.student_mistakes
  for select to mistakes_manager using (user_id = (select private.current_user_id()));
create policy mistakes_manager_student_mistakes_update on core.student_mistakes
  for update to mistakes_manager
  using (user_id = (select private.current_user_id()))
  with check (user_id = (select private.current_user_id()));
create policy mistakes_manager_review_schedules_read on core.review_schedules
  for select to mistakes_manager using (user_id = (select private.current_user_id()));
create policy mistakes_manager_student_topic_stats_read on core.student_topic_stats
  for select to mistakes_manager using (user_id = (select private.current_user_id()));

-- Defense-in-depth: block reading answer keys before `score_release_at` or `feedback_release_at`.
create policy mistakes_manager_answer_keys_read on private.question_answer_keys
  for select to mistakes_manager
  using (
    exists (
      select 1
      from core.attempt_questions as aq
      join core.attempts as a on a.id = aq.attempt_id
      left join core.exam_versions as ev on ev.id = a.exam_version_id
      where aq.question_version_id = private.question_answer_keys.question_version_id
        and a.user_id = (select private.current_user_id())
        and a.status in ('EXPIRED', 'GRADED')
        and a.raw_score is not null
        and (ev.score_release_at is null or ev.score_release_at <= now())
        and (ev.feedback_release_at is null or ev.feedback_release_at <= now())
    )
  );

-- 1. List caller's released mistakes with allowlisted filters, sorting, and pagination (cap <= 50).
create or replace function api.list_my_mistakes(
  p_topic_id uuid default null,
  p_subject_id uuid default null,
  p_status text default 'all',
  p_min_wrong_count integer default 1,
  p_sort text default 'last_wrong_desc',
  p_limit integer default 20,
  p_offset integer default 0
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select private.current_user_id());
  v_now timestamptz := now();
  v_total integer;
  v_items jsonb;
begin
  if v_uid is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;

  if not exists (
    select 1
    from core.user_roles as ur
    join core.roles as r on r.id = ur.role_id
    where ur.user_id = v_uid
      and r.name in ('Student', 'Teacher', 'Admin')
  ) then
    raise exception 'assigned role required' using errcode = '42501';
  end if;

  if p_status is null or p_status not in ('all', 'unresolved', 'resolved', 'due') then
    raise exception 'invalid status filter' using errcode = '22023';
  end if;

  if p_sort is null or p_sort not in ('last_wrong_desc', 'wrong_count_desc', 'next_review_asc') then
    raise exception 'invalid sort parameter' using errcode = '22023';
  end if;

  if p_min_wrong_count is null or p_min_wrong_count < 1 then
    raise exception 'min_wrong_count must be >= 1' using errcode = '22023';
  end if;

  if p_limit is null or p_limit < 1 or p_limit > 50 then
    raise exception 'limit must be between 1 and 50' using errcode = '22023';
  end if;

  if p_offset is null or p_offset < 0 then
    raise exception 'offset must be >= 0' using errcode = '22023';
  end if;

  with recursive visible_topics as (
    select t.id, t.subject_id, t.name
    from core.topics as t
    where t.parent_id is null
      and t.status = 'published'
    union all
    select c.id, c.subject_id, c.name
    from core.topics as c
    join visible_topics as vt on vt.id = c.parent_id
    where c.status = 'published'
  ),
  released_answers as (
    select
      a.id as attempt_id,
      qv.question_id,
      aq.id as aq_id,
      aq.question_version_id,
      aq.sort_order,
      a.finalized_at,
      aa.is_correct
    from core.attempts as a
    join core.attempt_questions as aq on aq.attempt_id = a.id
    join core.question_versions as qv on qv.id = aq.question_version_id
    join core.attempt_answers as aa on aa.attempt_question_id = aq.id
    left join core.exam_versions as ev on ev.id = a.exam_version_id
    where a.user_id = v_uid
      and a.status in ('EXPIRED', 'GRADED')
      and a.raw_score is not null
      and aa.selected_option_id is not null
      and aa.is_correct is not null
      and (ev.score_release_at is null or ev.score_release_at <= v_now)
  ),
  unreleased_touch as (
    select distinct qv.question_id
    from core.attempts as a
    join core.attempt_questions as aq on aq.attempt_id = a.id
    join core.question_versions as qv on qv.id = aq.question_version_id
    join core.attempt_answers as aa on aa.attempt_question_id = aq.id
    join core.exam_versions as ev on ev.id = a.exam_version_id
    where a.user_id = v_uid
      and a.status in ('EXPIRED', 'GRADED')
      and a.raw_score is not null
      and aa.selected_option_id is not null
      and ev.score_release_at is not null
      and ev.score_release_at > v_now
  ),
  released_wrong as (
    select
      ra.question_id,
      count(*)::integer as wrong_count,
      max(ra.finalized_at) as last_wrong_at,
      (array_agg(ra.aq_id order by ra.finalized_at desc, ra.sort_order desc, ra.aq_id desc))[1] as latest_wrong_aq_id
    from released_answers as ra
    where ra.is_correct is false
    group by ra.question_id
  ),
  released_resolved as (
    select
      rw.question_id,
      min(ra.finalized_at) as resolved_at
    from released_wrong as rw
    join released_answers as ra
      on ra.question_id = rw.question_id
     and ra.is_correct is true
     and ra.finalized_at >= rw.last_wrong_at
     and not exists (
       select 1
       from released_answers as ra_w
       where ra_w.attempt_id = ra.attempt_id
         and ra_w.question_id = ra.question_id
         and ra_w.is_correct is false
     )
    group by rw.question_id
  ),
  enriched as (
    select
      rw.question_id,
      qv.id as question_version_id,
      qv.version_no,
      left(qv.content, 240) as content_excerpt,
      qv.difficulty,
      s.id as subject_id,
      s.code as subject_code,
      s.name as subject_name,
      vt.id as topic_id,
      vt.name as topic_name,
      rw.wrong_count,
      rw.last_wrong_at,
      rr.resolved_at,
      sm.mistake_reason,
      (ut.question_id is not null) as has_unreleased,
      case when ut.question_id is not null then null else rs.next_review_at end as next_review_at,
      case when ut.question_id is not null then null else rs.interval_days end as interval_days,
      case when ut.question_id is not null then null else rs.repetition_count end as repetition_count,
      case
        when ut.question_id is not null then (rr.resolved_at is null)
        when rr.resolved_at is null then true
        when rs.next_review_at is not null and rs.next_review_at <= v_now then true
        else false
      end as is_due
    from released_wrong as rw
    join core.student_mistakes as sm
      on sm.user_id = v_uid
     and sm.question_id = rw.question_id
    join core.attempt_questions as aq on aq.id = rw.latest_wrong_aq_id
    join core.question_versions as qv on qv.id = aq.question_version_id
    join core.subjects as s on s.id = qv.subject_id
    left join lateral (
      select qt.topic_id
      from core.question_topics as qt
      where qt.question_version_id = qv.id
      order by qt.is_primary desc, qt.topic_id asc
      limit 1
    ) as pt on true
    left join visible_topics as vt on vt.id = pt.topic_id
    left join released_resolved as rr on rr.question_id = rw.question_id
    left join unreleased_touch as ut on ut.question_id = rw.question_id
    left join core.review_schedules as rs
      on rs.user_id = v_uid
     and rs.question_id = rw.question_id
    where rw.wrong_count >= p_min_wrong_count
      and (p_subject_id is null or s.id = p_subject_id)
      and (p_topic_id is null or vt.id = p_topic_id)
      and (
        p_status = 'all'
        or (p_status = 'unresolved' and rr.resolved_at is null)
        or (p_status = 'resolved' and rr.resolved_at is not null)
        or (
          p_status = 'due'
          and (
            rr.resolved_at is null
            or (ut.question_id is null and rs.next_review_at is not null and rs.next_review_at <= v_now)
          )
        )
      )
  ),
  counted as (
    select count(*)::integer as total from enriched
  ),
  paged as (
    select e.*
    from enriched as e
    order by
      case when p_sort = 'wrong_count_desc' then e.wrong_count end desc nulls last,
      case when p_sort = 'next_review_asc' then e.next_review_at end asc nulls last,
      e.last_wrong_at desc,
      e.question_id asc
    limit p_limit
    offset p_offset
  )
  select
    (select total from counted),
    coalesce(
      (
        select pg_catalog.jsonb_agg(
          pg_catalog.jsonb_build_object(
            'question_id', p.question_id,
            'question_version_id', p.question_version_id,
            'version_no', p.version_no,
            'content_excerpt', p.content_excerpt,
            'difficulty', p.difficulty,
            'subject_id', p.subject_id,
            'subject_code', p.subject_code,
            'subject_name', p.subject_name,
            'topic_id', p.topic_id,
            'topic_name', p.topic_name,
            'wrong_count', p.wrong_count,
            'last_wrong_at', p.last_wrong_at,
            'resolved_at', p.resolved_at,
            'mistake_reason', p.mistake_reason,
            'next_review_at', p.next_review_at,
            'interval_days', p.interval_days,
            'repetition_count', p.repetition_count,
            'is_due', p.is_due
          )
          order by
            case when p_sort = 'wrong_count_desc' then p.wrong_count end desc nulls last,
            case when p_sort = 'next_review_asc' then p.next_review_at end asc nulls last,
            p.last_wrong_at desc,
            p.question_id asc
        )
        from paged as p
      ),
      '[]'::jsonb
    )
  into v_total, v_items;

  return pg_catalog.jsonb_build_object(
    'items', v_items,
    'total', v_total,
    'limit', p_limit,
    'offset', p_offset,
    'server_now', v_now
  );
end;
$$;

grant mistakes_manager to current_user with set true;
grant create on schema api to mistakes_manager;
alter function api.list_my_mistakes(uuid, uuid, text, integer, text, integer, integer)
  owner to mistakes_manager;
revoke create on schema api from mistakes_manager;
revoke all on function api.list_my_mistakes(uuid, uuid, text, integer, text, integer, integer)
  from public, anon, service_role;
grant execute on function api.list_my_mistakes(uuid, uuid, text, integer, text, integer, integer)
  to authenticated;

-- 2. Get pinned mistake detail (exact version the student got wrong), enforcing
-- `score_release_at` and `feedback_release_at`, plus same-topic published
-- candidates for T048 similar question selection (excluding self).
create or replace function api.get_my_mistake_detail(
  p_question_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select private.current_user_id());
  v_now timestamptz := now();
  v_row record;
  v_has_unreleased boolean := false;
  v_feedback_released boolean := false;
  v_options jsonb;
  v_correct_option_id uuid;
  v_candidates jsonb;
  v_topic_mastery numeric(5, 2) := null;
  v_payload jsonb;
begin
  if v_uid is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;

  if not exists (
    select 1
    from core.user_roles as ur
    join core.roles as r on r.id = ur.role_id
    where ur.user_id = v_uid
      and r.name in ('Student', 'Teacher', 'Admin')
  ) then
    raise exception 'assigned role required' using errcode = '42501';
  end if;

  if p_question_id is null then
    raise exception 'question_id is required' using errcode = '22023';
  end if;

  with recursive visible_topics as (
    select t.id, t.name
    from core.topics as t
    where t.parent_id is null
      and t.status = 'published'
    union all
    select c.id, c.name
    from core.topics as c
    join visible_topics as vt on vt.id = c.parent_id
    where c.status = 'published'
  ),
  released_answers as (
    select
      aq.id as aq_id,
      aq.attempt_id,
      aq.question_version_id,
      aq.sort_order,
      a.finalized_at,
      ev.feedback_release_at,
      aa.selected_option_id,
      aa.is_correct
    from core.attempts as a
    join core.attempt_questions as aq on aq.attempt_id = a.id
    join core.question_versions as qv on qv.id = aq.question_version_id
    join core.attempt_answers as aa on aa.attempt_question_id = aq.id
    left join core.exam_versions as ev on ev.id = a.exam_version_id
    where a.user_id = v_uid
      and a.status in ('EXPIRED', 'GRADED')
      and a.raw_score is not null
      and qv.question_id = p_question_id
      and aa.selected_option_id is not null
      and aa.is_correct is not null
      and (ev.score_release_at is null or ev.score_release_at <= v_now)
  ),
  released_wrong as (
    select
      count(*)::integer as wrong_count,
      max(ra.finalized_at) as last_wrong_at,
      (array_agg(ra.aq_id order by ra.finalized_at desc, ra.sort_order desc, ra.aq_id desc))[1] as latest_wrong_aq_id
    from released_answers as ra
    where ra.is_correct is false
  ),
  latest as (
    select
      rw.wrong_count,
      rw.last_wrong_at,
      ra.aq_id,
      ra.attempt_id,
      ra.question_version_id,
      ra.selected_option_id,
      ra.feedback_release_at,
      (
        select min(ra2.finalized_at)
        from released_answers as ra2
        where ra2.is_correct is true
          and ra2.finalized_at >= rw.last_wrong_at
          and not exists (
            select 1
            from released_answers as ra_w
            where ra_w.attempt_id = ra2.attempt_id
              and ra_w.is_correct is false
          )
      ) as resolved_at
    from released_wrong as rw
    join released_answers as ra on ra.aq_id = rw.latest_wrong_aq_id
    where rw.wrong_count >= 1
  )
  select
    p_question_id as question_id,
    l.attempt_id,
    l.aq_id as attempt_question_id,
    qv.id as question_version_id,
    qv.version_no,
    qv.subject_id,
    s.code as subject_code,
    s.name as subject_name,
    vt.id as topic_id,
    vt.name as topic_name,
    qv.difficulty,
    qv.content,
    qv.explanation,
    qv.hint,
    qgv.title as group_title,
    qgv.content as group_content,
    l.selected_option_id,
    l.wrong_count,
    l.last_wrong_at,
    l.resolved_at,
    l.feedback_release_at,
    sm.mistake_reason,
    rs.next_review_at,
    rs.interval_days,
    rs.repetition_count
  into v_row
  from latest as l
  join core.student_mistakes as sm
    on sm.user_id = v_uid
   and sm.question_id = p_question_id
  join core.question_versions as qv on qv.id = l.question_version_id
  join core.subjects as s on s.id = qv.subject_id
  left join core.question_group_versions as qgv on qgv.id = qv.group_version_id
  left join lateral (
    select qt.topic_id
    from core.question_topics as qt
    where qt.question_version_id = qv.id
    order by qt.is_primary desc, qt.topic_id asc
    limit 1
  ) as pt on true
  left join visible_topics as vt on vt.id = pt.topic_id
  left join core.review_schedules as rs
    on rs.user_id = v_uid
   and rs.question_id = p_question_id;

  if not found then
    raise exception 'mistake not found' using errcode = 'P0002';
  end if;

  select exists (
    select 1
    from core.attempts as a
    join core.attempt_questions as aq on aq.attempt_id = a.id
    join core.question_versions as qv on qv.id = aq.question_version_id
    join core.attempt_answers as aa on aa.attempt_question_id = aq.id
    join core.exam_versions as ev on ev.id = a.exam_version_id
    where a.user_id = v_uid
      and a.status in ('EXPIRED', 'GRADED')
      and a.raw_score is not null
      and qv.question_id = p_question_id
      and aa.selected_option_id is not null
      and ev.score_release_at is not null
      and ev.score_release_at > v_now
  ) into v_has_unreleased;

  select coalesce(
    (
      select pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'id', qo.id,
          'content', qo.content,
          'sort_order', qo.sort_order
        ) order by qo.sort_order asc, qo.id asc
      )
      from core.question_options as qo
      where qo.question_version_id = v_row.question_version_id
    ),
    '[]'::jsonb
  ) into v_options;

  v_feedback_released := (v_row.feedback_release_at is null or v_row.feedback_release_at <= v_now);

  -- Topic mastery for T048 selector (null if any unreleased attempt touches this topic).
  if v_row.topic_id is not null then
    if not exists (
      select 1
      from core.attempts as a
      join core.attempt_questions as aq on aq.attempt_id = a.id
      join core.question_topics as qt on qt.question_version_id = aq.question_version_id
      join core.exam_versions as ev on ev.id = a.exam_version_id
      where a.user_id = v_uid
        and a.status in ('EXPIRED', 'GRADED')
        and a.raw_score is not null
        and qt.topic_id = v_row.topic_id
        and ev.score_release_at is not null
        and ev.score_release_at > v_now
    ) then
      select st.mastery_score
      into v_topic_mastery
      from core.student_topic_stats as st
      where st.user_id = v_uid
        and st.topic_id = v_row.topic_id;
    end if;
  end if;

  -- Published similar candidates matching the pinned question's topic in a
  -- visible published branch (exclude self). Strictly omits answer keys,
  -- explanations, and hints; caller history uses released attempts only.
  with recursive visible_topics as (
    select t.id, t.name
    from core.topics as t
    where t.parent_id is null
      and t.status = 'published'
    union all
    select c.id, c.name
    from core.topics as c
    join visible_topics as vt on vt.id = c.parent_id
    where c.status = 'published'
  ),
  latest_pub_qv as (
    select distinct on (qv.question_id)
      qv.id as question_version_id,
      qv.question_id,
      qv.subject_id,
      qv.content,
      qv.difficulty
    from core.question_versions as qv
    join core.questions as q on q.id = qv.question_id
    where qv.version_status = 'published'
      and q.status = 'published'
      and qv.question_id <> p_question_id
    order by qv.question_id, qv.version_no desc, qv.id desc
  ),
  caller_hist as (
    select
      qv.question_id,
      true as has_attempted,
      bool_or(aa.is_correct is false) as ever_wrong,
      count(*) filter (where a.finalized_at >= v_now - interval '30 days')::integer as recent_repeat_count
    from core.attempts as a
    join core.attempt_questions as aq on aq.attempt_id = a.id
    join core.question_versions as qv on qv.id = aq.question_version_id
    join core.attempt_answers as aa on aa.attempt_question_id = aq.id
    left join core.exam_versions as ev on ev.id = a.exam_version_id
    where a.user_id = v_uid
      and a.status in ('EXPIRED', 'GRADED')
      and a.raw_score is not null
      and aa.selected_option_id is not null
      and aa.is_correct is not null
      and (ev.score_release_at is null or ev.score_release_at <= v_now)
    group by qv.question_id
  )
  select coalesce(
    (
      select pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'question_id', c.question_id,
          'question_version_id', c.question_version_id,
          'content_excerpt', left(c.content, 240),
          'difficulty', c.difficulty,
          'subject_code', s.code,
          'topic_id', v_row.topic_id,
          'topic_name', vt.name,
          'has_attempted', coalesce(ch.has_attempted, false),
          'ever_wrong', coalesce(ch.ever_wrong, false),
          'recent_repeat_count', coalesce(ch.recent_repeat_count, 0)
        )
        order by c.question_id asc
      )
      from (
        select lpv.*
        from latest_pub_qv as lpv
        join core.question_topics as qt
          on qt.question_version_id = lpv.question_version_id
         and qt.topic_id = v_row.topic_id
        join visible_topics as vt_chk on vt_chk.id = qt.topic_id
        where v_row.topic_id is not null
        order by
          coalesce(lpv.difficulty = v_row.difficulty, false) desc,
          lpv.question_id asc
        limit 30
      ) as c
      join core.subjects as s on s.id = c.subject_id
      join visible_topics as vt on vt.id = v_row.topic_id
      left join caller_hist as ch on ch.question_id = c.question_id
    ),
    '[]'::jsonb
  ) into v_candidates;

  v_payload := pg_catalog.jsonb_build_object(
    'question_id', v_row.question_id,
    'question_version_id', v_row.question_version_id,
    'version_no', v_row.version_no,
    'attempt_id', v_row.attempt_id,
    'attempt_question_id', v_row.attempt_question_id,
    'subject_id', v_row.subject_id,
    'subject_code', v_row.subject_code,
    'subject_name', v_row.subject_name,
    'topic_id', v_row.topic_id,
    'topic_name', v_row.topic_name,
    'difficulty', v_row.difficulty,
    'content', v_row.content,
    'group_title', v_row.group_title,
    'group_content', v_row.group_content,
    'options', v_options,
    'selected_option_id', v_row.selected_option_id,
    'wrong_count', v_row.wrong_count,
    'last_wrong_at', v_row.last_wrong_at,
    'resolved_at', v_row.resolved_at,
    'mistake_reason', v_row.mistake_reason,
    'next_review_at', case when v_has_unreleased then null else v_row.next_review_at end,
    'interval_days', case when v_has_unreleased then null else v_row.interval_days end,
    'repetition_count', case when v_has_unreleased then null else v_row.repetition_count end,
    'feedback_released', v_feedback_released,
    'feedback_release_at', v_row.feedback_release_at,
    'topic_mastery_score', v_topic_mastery,
    'similar_candidates', v_candidates,
    'server_now', v_now
  );

  -- Physically omit answer key, explanation, and hint before `feedback_release_at`.
  if v_feedback_released then
    select k.correct_option_id
    into v_correct_option_id
    from private.question_answer_keys as k
    where k.question_version_id = v_row.question_version_id;

    v_payload := v_payload || pg_catalog.jsonb_build_object(
      'correct_option_id', v_correct_option_id,
      'explanation', v_row.explanation,
      'hint', v_row.hint
    );
  end if;

  return v_payload;
end;
$$;

grant create on schema api to mistakes_manager;
alter function api.get_my_mistake_detail(uuid) owner to mistakes_manager;
revoke create on schema api from mistakes_manager;
revoke all on function api.get_my_mistake_detail(uuid)
  from public, anon, service_role;
grant execute on function api.get_my_mistake_detail(uuid)
  to authenticated;

-- 3. Student-selected mistake reason (system never auto-fills).
create or replace function api.set_my_mistake_reason(
  p_question_id uuid,
  p_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select private.current_user_id());
  v_now timestamptz := now();
  v_clean text;
begin
  if v_uid is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;

  if not exists (
    select 1
    from core.user_roles as ur
    join core.roles as r on r.id = ur.role_id
    where ur.user_id = v_uid
      and r.name in ('Student', 'Teacher', 'Admin')
  ) then
    raise exception 'assigned role required' using errcode = '42501';
  end if;

  if p_question_id is null then
    raise exception 'question_id is required' using errcode = '22023';
  end if;

  if p_reason is not null then
    v_clean := btrim(p_reason);
    if v_clean = '' or char_length(v_clean) > 500 then
      raise exception 'mistake_reason must be 1..500 characters or null' using errcode = '22023';
    end if;
  else
    v_clean := null;
  end if;

  -- Require at least one released wrong attempt (zero existence oracle for unreleased exams).
  if not exists (
    select 1
    from core.attempts as a
    join core.attempt_questions as aq on aq.attempt_id = a.id
    join core.question_versions as qv on qv.id = aq.question_version_id
    join core.attempt_answers as aa on aa.attempt_question_id = aq.id
    left join core.exam_versions as ev on ev.id = a.exam_version_id
    where a.user_id = v_uid
      and a.status in ('EXPIRED', 'GRADED')
      and a.raw_score is not null
      and qv.question_id = p_question_id
      and aa.selected_option_id is not null
      and aa.is_correct is false
      and (ev.score_release_at is null or ev.score_release_at <= v_now)
  ) then
    raise exception 'mistake not found' using errcode = 'P0002';
  end if;

  update core.student_mistakes as sm
  set mistake_reason = v_clean
  where sm.user_id = v_uid
    and sm.question_id = p_question_id;

  if not found then
    raise exception 'mistake not found' using errcode = 'P0002';
  end if;

  return pg_catalog.jsonb_build_object(
    'question_id', p_question_id,
    'mistake_reason', v_clean
  );
end;
$$;

grant create on schema api to mistakes_manager;
alter function api.set_my_mistake_reason(uuid, text) owner to mistakes_manager;
revoke create on schema api from mistakes_manager;
revoke all on function api.set_my_mistake_reason(uuid, text)
  from public, anon, service_role;
grant execute on function api.set_my_mistake_reason(uuid, text)
  to authenticated;

revoke set option for mistakes_manager from current_user;
