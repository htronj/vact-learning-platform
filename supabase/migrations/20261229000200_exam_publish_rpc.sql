-- T031.2 (🔒): Minimal-privilege `exam_author_writer` role, post-publish
-- immutability triggers on `core.exam_versions`, `core.exam_sections`, and
-- `core.exam_questions`, plus atomic RPCs `api.publish_exam` and
-- `api.create_exam_version` per Word §32, §32.1, §39.
-- Zero access to `auth` schema or `private.question_answer_keys`.

create role exam_author_writer nologin noinherit;

grant usage on schema core, private to exam_author_writer;
grant execute on function private.current_user_id() to exam_author_writer;
grant execute on function private.touch_exam() to exam_author_writer;

-- Column-level least-privilege grants (read-only on Question Bank tables;
-- no DELETE grants anywhere; no access to private.question_answer_keys).
grant select (id, name) on table core.roles to exam_author_writer;
grant select (user_id, role_id) on table core.user_roles to exam_author_writer;
grant select (id, status) on table core.questions to exam_author_writer;
grant select (id, question_id, subject_id, group_version_id, version_status)
  on table core.question_versions to exam_author_writer;
grant select (id, status)
  on table core.question_groups to exam_author_writer;
grant select (id, group_id, version_status)
  on table core.question_group_versions to exam_author_writer;

grant select (id, created_by, status, updated_at),
  update (status, updated_at)
  on table core.exams to exam_author_writer;

grant select (id, exam_id, version_no, version_status, duration_minutes, scoring_method, published_at),
  insert (exam_id, version_no, version_status, duration_minutes, scoring_method, published_at),
  update (version_status, published_at)
  on table core.exam_versions to exam_author_writer;

grant select (id, exam_version_id, subject_id, title, sort_order),
  insert (exam_version_id, subject_id, title, sort_order)
  on table core.exam_sections to exam_author_writer;

grant select (id, exam_section_id, question_version_id, points, sort_order),
  insert (exam_section_id, question_version_id, points, sort_order)
  on table core.exam_questions to exam_author_writer;

-- RLS policies scoped strictly to exam_author_writer (RPCs enforce caller role/ownership).
create policy exam_author_writer_roles_read on core.roles
  for select to exam_author_writer using (true);
create policy exam_author_writer_user_roles_read on core.user_roles
  for select to exam_author_writer using (user_id = (select private.current_user_id()));
create policy exam_author_writer_questions_read on core.questions
  for select to exam_author_writer using (true);
create policy exam_author_writer_question_versions_read on core.question_versions
  for select to exam_author_writer using (true);
create policy exam_author_writer_groups_read on core.question_groups
  for select to exam_author_writer using (true);
create policy exam_author_writer_group_versions_read on core.question_group_versions
  for select to exam_author_writer using (true);

create policy exam_author_writer_exams_read on core.exams
  for select to exam_author_writer using (true);
create policy exam_author_writer_exams_update on core.exams
  for update to exam_author_writer using (true) with check (true);

create policy exam_author_writer_exam_versions_read on core.exam_versions
  for select to exam_author_writer using (true);
create policy exam_author_writer_exam_versions_insert on core.exam_versions
  for insert to exam_author_writer with check (version_status = 'draft' and published_at is null);
create policy exam_author_writer_exam_versions_update on core.exam_versions
  for update to exam_author_writer using (true) with check (true);

create policy exam_author_writer_exam_sections_read on core.exam_sections
  for select to exam_author_writer using (true);
create policy exam_author_writer_exam_sections_insert on core.exam_sections
  for insert to exam_author_writer with check (true);

create policy exam_author_writer_exam_questions_read on core.exam_questions
  for select to exam_author_writer using (true);
create policy exam_author_writer_exam_questions_insert on core.exam_questions
  for insert to exam_author_writer with check (true);

-- Immutability guards: once an exam version is published or archived, its own
-- fields, sections, and pinned questions cannot be mutated or deleted. Only a
-- pure published -> archived status flip is permitted on core.exam_versions.
create function private.prevent_published_exam_version_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.version_status in ('published', 'archived') then
    if tg_op = 'DELETE' then
      raise exception 'published exam version is immutable' using errcode = '55000';
    end if;

    if old.version_status = 'published'
       and new.version_status = 'archived'
       and (pg_catalog.to_jsonb(new) - 'version_status')
           is not distinct from (pg_catalog.to_jsonb(old) - 'version_status') then
      return new;
    end if;

    raise exception 'published exam version is immutable' using errcode = '55000';
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

create function private.prevent_published_exam_section_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op in ('INSERT', 'UPDATE') then
    if exists (
      select 1
      from core.exam_versions as ev
      where ev.id = new.exam_version_id
        and ev.version_status in ('published', 'archived')
    ) then
      raise exception 'published exam version is immutable' using errcode = '55000';
    end if;
  end if;

  if tg_op in ('UPDATE', 'DELETE') then
    if exists (
      select 1
      from core.exam_versions as ev
      where ev.id = old.exam_version_id
        and ev.version_status in ('published', 'archived')
    ) then
      raise exception 'published exam version is immutable' using errcode = '55000';
    end if;
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

create function private.prevent_published_exam_question_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op in ('INSERT', 'UPDATE') then
    if exists (
      select 1
      from core.exam_sections as es
      join core.exam_versions as ev on ev.id = es.exam_version_id
      where es.id = new.exam_section_id
        and ev.version_status in ('published', 'archived')
    ) then
      raise exception 'published exam version is immutable' using errcode = '55000';
    end if;
  end if;

  if tg_op in ('UPDATE', 'DELETE') then
    if exists (
      select 1
      from core.exam_sections as es
      join core.exam_versions as ev on ev.id = es.exam_version_id
      where es.id = old.exam_section_id
        and ev.version_status in ('published', 'archived')
    ) then
      raise exception 'published exam version is immutable' using errcode = '55000';
    end if;
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

revoke all on function private.prevent_published_exam_version_mutation()
  from public, anon, authenticated, service_role;
revoke all on function private.prevent_published_exam_section_mutation()
  from public, anon, authenticated, service_role;
revoke all on function private.prevent_published_exam_question_mutation()
  from public, anon, authenticated, service_role;

grant execute on function private.prevent_published_exam_version_mutation()
  to exam_author_writer;
grant execute on function private.prevent_published_exam_section_mutation()
  to exam_author_writer;
grant execute on function private.prevent_published_exam_question_mutation()
  to exam_author_writer;

create trigger exam_versions_immutable_published
  before update or delete on core.exam_versions
  for each row execute function private.prevent_published_exam_version_mutation();

create trigger exam_sections_immutable_published
  before insert or update or delete on core.exam_sections
  for each row execute function private.prevent_published_exam_section_mutation();

create trigger exam_questions_immutable_published
  before insert or update or delete on core.exam_questions
  for each row execute function private.prevent_published_exam_question_mutation();

-- Atomic exam publish RPC: verifies caller role/ownership, locks exam and draft
-- version, verifies sections/questions/stimulus/uniqueness/subject integrity
-- (keeping Question Bank strictly read-only under exam_author_writer), then
-- flips version_status='published', stamps published_at=now(), and flips exam
-- status='published'.
create function api.publish_exam(
  p_exam_id uuid
)
returns table (
  exam_id uuid,
  exam_version_id uuid,
  version_no integer,
  version_status text,
  exam_status text,
  published_at timestamptz,
  section_count integer,
  question_count integer,
  total_points numeric
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select private.current_user_id());
  v_is_admin boolean;
  v_is_teacher boolean;
  v_owner uuid;
  v_exam_status text;
  v_version_id uuid;
  v_version_no integer;
  v_section_count integer;
  v_question_count integer;
  v_total_points numeric;
  v_published_at timestamptz;
begin
  if v_uid is null then
    raise exception 'authentication required' using errcode = '42501';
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

  if not (v_is_admin or v_is_teacher) then
    raise exception 'teacher or admin role required' using errcode = '42501';
  end if;

  if p_exam_id is null then
    raise exception 'exam_id is required' using errcode = '22023';
  end if;

  select e.created_by, e.status
    into v_owner, v_exam_status
  from core.exams as e
  where e.id = p_exam_id
  for update;

  if not found then
    raise exception 'exam not found' using errcode = 'P0002';
  end if;

  if not v_is_admin and v_owner is distinct from v_uid then
    raise exception 'cannot publish another teacher exam' using errcode = '42501';
  end if;

  if v_exam_status = 'archived' then
    raise exception 'archived exams cannot be published' using errcode = '55000';
  end if;

  select ev.id, ev.version_no
    into v_version_id, v_version_no
  from core.exam_versions as ev
  where ev.exam_id = p_exam_id
    and ev.version_status = 'draft'
  order by ev.version_no desc
  limit 1
  for update;

  if not found then
    raise exception 'no draft exam version to publish' using errcode = '55000';
  end if;

  select count(*)::integer
    into v_section_count
  from core.exam_sections as es
  where es.exam_version_id = v_version_id;

  if v_section_count = 0 then
    raise exception 'exam version must have at least one section' using errcode = '55000';
  end if;

  if exists (
    select 1
    from core.exam_sections as es
    where es.exam_version_id = v_version_id
      and not exists (
        select 1
        from core.exam_questions as eq
        where eq.exam_section_id = es.id
      )
  ) then
    raise exception 'exam section must have at least one question' using errcode = '55000';
  end if;

  -- Every pinned question version and its parent question must be published.
  if exists (
    select 1
    from core.exam_sections as es
    join core.exam_questions as eq on eq.exam_section_id = es.id
    join core.question_versions as qv on qv.id = eq.question_version_id
    join core.questions as q on q.id = qv.question_id
    where es.exam_version_id = v_version_id
      and (qv.version_status <> 'published' or q.status <> 'published')
  ) then
    raise exception 'exam contains unpublished question version' using errcode = '55000';
  end if;

  -- Any referenced shared-stimulus group version and its parent group must also be published.
  if exists (
    select 1
    from core.exam_sections as es
    join core.exam_questions as eq on eq.exam_section_id = es.id
    join core.question_versions as qv on qv.id = eq.question_version_id
    join core.question_group_versions as gv on gv.id = qv.group_version_id
    join core.question_groups as qg on qg.id = gv.group_id
    where es.exam_version_id = v_version_id
      and qv.group_version_id is not null
      and (gv.version_status <> 'published' or qg.status <> 'published')
  ) then
    raise exception 'exam contains unpublished question group version' using errcode = '55000';
  end if;

  -- Reject duplicate question_id anywhere across the exam version (even across sections).
  if exists (
    select 1
    from core.exam_sections as es
    join core.exam_questions as eq on eq.exam_section_id = es.id
    join core.question_versions as qv on qv.id = eq.question_version_id
    where es.exam_version_id = v_version_id
    group by qv.question_id
    having count(*) > 1
  ) then
    raise exception 'exam version contains duplicate question' using errcode = '55000';
  end if;

  -- Each question must match the subject of its assigned section.
  if exists (
    select 1
    from core.exam_sections as es
    join core.exam_questions as eq on eq.exam_section_id = es.id
    join core.question_versions as qv on qv.id = eq.question_version_id
    where es.exam_version_id = v_version_id
      and qv.subject_id is distinct from es.subject_id
  ) then
    raise exception 'exam question subject does not match section subject' using errcode = '55000';
  end if;

  select count(*)::integer, coalesce(sum(eq.points), 0::numeric)
    into v_question_count, v_total_points
  from core.exam_sections as es
  join core.exam_questions as eq on eq.exam_section_id = es.id
  where es.exam_version_id = v_version_id;

  v_published_at := now();

  update core.exam_versions as ev
  set version_status = 'published',
      published_at = v_published_at
  where ev.id = v_version_id;

  update core.exams as e
  set status = 'published',
      updated_at = now()
  where e.id = p_exam_id;

  exam_id := p_exam_id;
  exam_version_id := v_version_id;
  version_no := v_version_no;
  version_status := 'published';
  exam_status := 'published';
  published_at := v_published_at;
  section_count := v_section_count;
  question_count := v_question_count;
  total_points := v_total_points;
  return next;
end;
$$;

-- Clones the latest published exam version (sections + pinned questions) into
-- a new draft version (version_no + 1) without mutating the published version.
create function api.create_exam_version(
  p_exam_id uuid
)
returns table (
  exam_id uuid,
  exam_version_id uuid,
  version_no integer,
  version_status text,
  source_version_id uuid
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select private.current_user_id());
  v_is_admin boolean;
  v_is_teacher boolean;
  v_owner uuid;
  v_exam_status text;
  v_source_id uuid;
  v_duration integer;
  v_scoring_method text;
  v_next_version_no integer;
  v_new_version_id uuid;
  v_sec record;
  v_new_section_id uuid;
begin
  if v_uid is null then
    raise exception 'authentication required' using errcode = '42501';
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

  if not (v_is_admin or v_is_teacher) then
    raise exception 'teacher or admin role required' using errcode = '42501';
  end if;

  if p_exam_id is null then
    raise exception 'exam_id is required' using errcode = '22023';
  end if;

  select e.created_by, e.status
    into v_owner, v_exam_status
  from core.exams as e
  where e.id = p_exam_id
  for update;

  if not found then
    raise exception 'exam not found' using errcode = 'P0002';
  end if;

  if not v_is_admin and v_owner is distinct from v_uid then
    raise exception 'cannot version another teacher exam' using errcode = '42501';
  end if;

  if v_exam_status = 'archived' then
    raise exception 'archived exams cannot be versioned' using errcode = '55000';
  end if;

  if exists (
    select 1
    from core.exam_versions as ev
    where ev.exam_id = p_exam_id
      and ev.version_status = 'draft'
  ) then
    raise exception 'exam already has an active draft version' using errcode = '55000';
  end if;

  select ev.id, ev.duration_minutes, ev.scoring_method
    into v_source_id, v_duration, v_scoring_method
  from core.exam_versions as ev
  where ev.exam_id = p_exam_id
    and ev.version_status = 'published'
  order by ev.version_no desc
  limit 1;

  if not found then
    raise exception 'no published exam version to clone' using errcode = '55000';
  end if;

  select coalesce(max(ev.version_no), 0) + 1
    into v_next_version_no
  from core.exam_versions as ev
  where ev.exam_id = p_exam_id;

  insert into core.exam_versions (
    exam_id, version_no, version_status, duration_minutes, scoring_method, published_at
  )
  values (
    p_exam_id, v_next_version_no, 'draft', v_duration, v_scoring_method, null
  )
  returning id into v_new_version_id;

  for v_sec in
    select es.id, es.subject_id, es.title, es.sort_order
    from core.exam_sections as es
    where es.exam_version_id = v_source_id
    order by es.sort_order
  loop
    insert into core.exam_sections (exam_version_id, subject_id, title, sort_order)
    values (v_new_version_id, v_sec.subject_id, v_sec.title, v_sec.sort_order)
    returning id into v_new_section_id;

    insert into core.exam_questions (exam_section_id, question_version_id, points, sort_order)
    select v_new_section_id, eq.question_version_id, eq.points, eq.sort_order
    from core.exam_questions as eq
    where eq.exam_section_id = v_sec.id
    order by eq.sort_order;
  end loop;

  update core.exams as e
  set updated_at = now()
  where e.id = p_exam_id;

  exam_id := p_exam_id;
  exam_version_id := v_new_version_id;
  version_no := v_next_version_no;
  version_status := 'draft';
  source_version_id := v_source_id;
  return next;
end;
$$;

revoke all on function api.publish_exam(uuid)
  from public, anon, authenticated, service_role;
revoke all on function api.create_exam_version(uuid)
  from public, anon, authenticated, service_role;

grant execute on function api.publish_exam(uuid) to authenticated;
grant execute on function api.create_exam_version(uuid) to authenticated;

grant exam_author_writer to current_user with set true;
grant create on schema api to exam_author_writer;
alter function api.publish_exam(uuid) owner to exam_author_writer;
alter function api.create_exam_version(uuid) owner to exam_author_writer;
revoke create on schema api from exam_author_writer;
revoke set option for exam_author_writer from current_user;
