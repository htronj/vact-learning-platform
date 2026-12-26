-- T031.3 (🔒): Safe exam listing and detail RPCs (`api.list_exams`,
-- `api.get_exam_detail`) enforcing role/ownership draft visibility and strict
-- omission of answer keys, explanations, hints, and scoring rules.
-- Keeps `private.question_answer_keys`, `explanation`, and `hint` completely
-- ungranted to `exam_author_writer`.

grant select (title, description, exam_type, created_at)
  on table core.exams to exam_author_writer;

grant select (id, code, name)
  on table core.subjects to exam_author_writer;
create policy exam_author_writer_subjects_read on core.subjects
  for select to exam_author_writer using (true);

-- Explicit column-level grant: NEVER grant explanation or hint.
grant select (content, difficulty, estimated_seconds)
  on table core.question_versions to exam_author_writer;

grant select (id, question_version_id, content, sort_order)
  on table core.question_options to exam_author_writer;
create policy exam_author_writer_question_options_read on core.question_options
  for select to exam_author_writer using (true);

grant select (title, content)
  on table core.question_group_versions to exam_author_writer;

create function api.list_exams(
  p_status text default null,
  p_limit integer default 20,
  p_offset integer default 0
)
returns table (
  exam_id uuid,
  title text,
  description text,
  exam_type text,
  status text,
  created_by uuid,
  created_at timestamptz,
  updated_at timestamptz,
  version_id uuid,
  version_no integer,
  version_status text,
  duration_minutes integer,
  scoring_method text,
  published_at timestamptz,
  section_count integer,
  question_count integer,
  total_points numeric,
  total_count bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select private.current_user_id());
  v_is_admin boolean;
  v_is_teacher boolean;
  v_is_student boolean;
begin
  if v_uid is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;

  if p_status is not null and p_status not in ('draft', 'published', 'archived') then
    raise exception 'invalid status filter' using errcode = '22023';
  end if;

  if p_limit is null or p_limit < 1 or p_limit > 50 then
    raise exception 'limit must be between 1 and 50' using errcode = '22023';
  end if;

  if p_offset is null or p_offset < 0 then
    raise exception 'offset must be non-negative' using errcode = '22023';
  end if;

  select exists (
    select 1
    from core.user_roles as ur
    join core.roles as r on r.id = ur.role_id
    where ur.user_id = v_uid and r.name = 'Admin'
  ) into v_is_admin;

  select exists (
    select 1
    from core.user_roles as ur
    join core.roles as r on r.id = ur.role_id
    where ur.user_id = v_uid and r.name = 'Teacher'
  ) into v_is_teacher;

  select exists (
    select 1
    from core.user_roles as ur
    join core.roles as r on r.id = ur.role_id
    where ur.user_id = v_uid and r.name = 'Student'
  ) into v_is_student;

  if not (v_is_admin or v_is_teacher or v_is_student) then
    raise exception 'assigned role required' using errcode = '42501';
  end if;

  return query
  with visible_exams as (
    select
      e.id as v_exam_id,
      e.title as v_title,
      e.description as v_description,
      e.exam_type as v_exam_type,
      e.status as v_status,
      e.created_by as v_created_by,
      e.created_at as v_created_at,
      e.updated_at as v_updated_at,
      ev.id as v_version_id,
      ev.version_no as v_version_no,
      ev.version_status as v_version_status,
      ev.duration_minutes as v_duration_minutes,
      ev.scoring_method as v_scoring_method,
      ev.published_at as v_published_at
    from core.exams as e
    left join lateral (
      select
        ev_inner.id,
        ev_inner.version_no,
        ev_inner.version_status,
        ev_inner.duration_minutes,
        ev_inner.scoring_method,
        ev_inner.published_at
      from core.exam_versions as ev_inner
      where ev_inner.exam_id = e.id
        and (
          v_is_admin
          or (v_is_teacher and e.created_by = v_uid)
          or ev_inner.version_status = 'published'
        )
      order by ev_inner.version_no desc
      limit 1
    ) as ev on true
    where (
      (
        v_is_admin
      )
      or (
        v_is_teacher
        and (
          e.created_by = v_uid
          or (e.status = 'published' and ev.id is not null)
        )
      )
      or (
        e.status = 'published'
        and ev.id is not null
      )
    )
      and (p_status is null or e.status = p_status)
  ),
  counted as (
    select
      ve.*,
      coalesce((
        select count(*)::integer
        from core.exam_sections as es
        where es.exam_version_id = ve.v_version_id
      ), 0) as v_section_count,
      coalesce((
        select count(*)::integer
        from core.exam_sections as es
        join core.exam_questions as eq on eq.exam_section_id = es.id
        where es.exam_version_id = ve.v_version_id
      ), 0) as v_question_count,
      coalesce((
        select sum(eq.points)
        from core.exam_sections as es
        join core.exam_questions as eq on eq.exam_section_id = es.id
        where es.exam_version_id = ve.v_version_id
      ), 0::numeric) as v_total_points,
      count(*) over() as v_total_count
    from visible_exams as ve
  )
  select
    c.v_exam_id,
    c.v_title,
    c.v_description,
    c.v_exam_type,
    c.v_status,
    c.v_created_by,
    c.v_created_at,
    c.v_updated_at,
    c.v_version_id,
    c.v_version_no,
    c.v_version_status,
    c.v_duration_minutes,
    c.v_scoring_method,
    c.v_published_at,
    c.v_section_count,
    c.v_question_count,
    c.v_total_points,
    c.v_total_count
  from counted as c
  order by c.v_published_at desc nulls last, c.v_created_at desc, c.v_exam_id asc
  limit p_limit
  offset p_offset;
end;
$$;

create function api.get_exam_detail(
  p_exam_id uuid,
  p_version_id uuid default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select private.current_user_id());
  v_is_admin boolean;
  v_is_teacher boolean;
  v_is_student boolean;
  v_is_owner boolean;
  v_exam record;
  v_version record;
  v_sections jsonb;
  v_section_count integer;
  v_question_count integer;
  v_total_points numeric;
begin
  if v_uid is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;

  if p_exam_id is null then
    raise exception 'exam_id is required' using errcode = '22023';
  end if;

  select exists (
    select 1
    from core.user_roles as ur
    join core.roles as r on r.id = ur.role_id
    where ur.user_id = v_uid and r.name = 'Admin'
  ) into v_is_admin;

  select exists (
    select 1
    from core.user_roles as ur
    join core.roles as r on r.id = ur.role_id
    where ur.user_id = v_uid and r.name = 'Teacher'
  ) into v_is_teacher;

  select exists (
    select 1
    from core.user_roles as ur
    join core.roles as r on r.id = ur.role_id
    where ur.user_id = v_uid and r.name = 'Student'
  ) into v_is_student;

  if not (v_is_admin or v_is_teacher or v_is_student) then
    raise exception 'assigned role required' using errcode = '42501';
  end if;

  select
    e.id,
    e.title,
    e.description,
    e.exam_type,
    e.status,
    e.created_by,
    e.created_at,
    e.updated_at
  into v_exam
  from core.exams as e
  where e.id = p_exam_id;

  if not found then
    raise exception 'exam not found' using errcode = 'P0002';
  end if;

  v_is_owner := v_is_teacher and (v_exam.created_by = v_uid);

  if not (v_is_admin or v_is_owner) and v_exam.status <> 'published' then
    if v_is_teacher then
      raise exception 'cannot view another teacher draft exam' using errcode = '42501';
    end if;
    -- Students receive 404 (not 403) so draft/archived exam existence cannot be enumerated.
    raise exception 'exam not found' using errcode = 'P0002';
  end if;

  if p_version_id is not null then
    select
      ev.id,
      ev.version_no,
      ev.version_status,
      ev.duration_minutes,
      ev.scoring_method,
      ev.published_at
    into v_version
    from core.exam_versions as ev
    where ev.id = p_version_id
      and ev.exam_id = p_exam_id;

    if not found then
      if not (v_is_admin or v_is_owner) then
        raise exception 'exam not found' using errcode = 'P0002';
      end if;
      raise exception 'exam version not found' using errcode = 'P0002';
    end if;

    if not (v_is_admin or v_is_owner) and v_version.version_status <> 'published' then
      if v_is_teacher then
        raise exception 'cannot view another teacher draft exam' using errcode = '42501';
      end if;
      raise exception 'exam not found' using errcode = 'P0002';
    end if;
  else
    select
      ev.id,
      ev.version_no,
      ev.version_status,
      ev.duration_minutes,
      ev.scoring_method,
      ev.published_at
    into v_version
    from core.exam_versions as ev
    where ev.exam_id = p_exam_id
      and (v_is_admin or v_is_owner or ev.version_status = 'published')
    order by ev.version_no desc
    limit 1;

    if not found then
      if not (v_is_admin or v_is_owner) then
        raise exception 'exam not found' using errcode = 'P0002';
      end if;
      raise exception 'exam version not found' using errcode = 'P0002';
    end if;
  end if;

  select
    count(*)::integer,
    coalesce(
      pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'id', es.id,
          'subject_id', es.subject_id,
          'subject_code', s.code,
          'subject_name', s.name,
          'title', es.title,
          'sort_order', es.sort_order,
          'questions', coalesce((
            select pg_catalog.jsonb_agg(
              pg_catalog.jsonb_build_object(
                'id', eq.id,
                'question_version_id', qv.id,
                'question_id', qv.question_id,
                'content', qv.content,
                'difficulty', qv.difficulty,
                'estimated_seconds', qv.estimated_seconds,
                'points', eq.points,
                'sort_order', eq.sort_order,
                'group_version_id', qv.group_version_id,
                'group_title', gv.title,
                'group_content', gv.content,
                'options', coalesce((
                  select pg_catalog.jsonb_agg(
                    pg_catalog.jsonb_build_object(
                      'id', qo.id,
                      'content', qo.content,
                      'sort_order', qo.sort_order
                    )
                    order by qo.sort_order asc
                  )
                  from core.question_options as qo
                  where qo.question_version_id = qv.id
                ), '[]'::jsonb)
              )
              order by eq.sort_order asc
            )
            from core.exam_questions as eq
            join core.question_versions as qv on qv.id = eq.question_version_id
            left join core.question_group_versions as gv on gv.id = qv.group_version_id
            where eq.exam_section_id = es.id
          ), '[]'::jsonb)
        )
        order by es.sort_order asc
      ),
      '[]'::jsonb
    )
  into v_section_count, v_sections
  from core.exam_sections as es
  join core.subjects as s on s.id = es.subject_id
  where es.exam_version_id = v_version.id;

  select count(*)::integer, coalesce(sum(eq.points), 0::numeric)
    into v_question_count, v_total_points
  from core.exam_sections as es
  join core.exam_questions as eq on eq.exam_section_id = es.id
  where es.exam_version_id = v_version.id;

  return pg_catalog.jsonb_build_object(
    'exam_id', v_exam.id,
    'title', v_exam.title,
    'description', v_exam.description,
    'exam_type', v_exam.exam_type,
    'status', v_exam.status,
    'created_by', v_exam.created_by,
    'created_at', v_exam.created_at,
    'updated_at', v_exam.updated_at,
    'version_id', v_version.id,
    'version_no', v_version.version_no,
    'version_status', v_version.version_status,
    'duration_minutes', v_version.duration_minutes,
    'scoring_method', v_version.scoring_method,
    'published_at', v_version.published_at,
    'section_count', v_section_count,
    'question_count', v_question_count,
    'total_points', v_total_points,
    'sections', v_sections
  );
end;
$$;

revoke all on function api.list_exams(text, integer, integer)
  from public, anon, authenticated, service_role;
revoke all on function api.get_exam_detail(uuid, uuid)
  from public, anon, authenticated, service_role;

grant execute on function api.list_exams(text, integer, integer) to authenticated;
grant execute on function api.get_exam_detail(uuid, uuid) to authenticated;

grant exam_author_writer to current_user with set true;
grant create on schema api to exam_author_writer;
alter function api.list_exams(text, integer, integer) owner to exam_author_writer;
alter function api.get_exam_detail(uuid, uuid) owner to exam_author_writer;
revoke create on schema api from exam_author_writer;
revoke set option for exam_author_writer from current_user;
