-- T025.2: Versioned shared stimulus RPCs (`api.save_question_group_draft`,
-- `api.create_question_group_version`, `api.list_question_groups`,
-- `api.list_question_group_versions`), status sync trigger, and immutability
-- guard for published/archived group versions per Word §31, §39.
-- Reuses least-privilege role `question_draft_writer` (no `auth` schema grants).

create function private.prevent_published_group_version_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.version_status in ('published', 'archived') then
    if tg_op = 'DELETE' then
      raise exception 'published question group version is immutable' using errcode = '55000';
    end if;

    -- Allow pure published -> archived transition only when all other columns match.
    if old.version_status = 'published'
       and new.version_status = 'archived'
       and (pg_catalog.to_jsonb(new) - 'version_status')
           is not distinct from (pg_catalog.to_jsonb(old) - 'version_status') then
      return new;
    end if;

    raise exception 'published question group version is immutable' using errcode = '55000';
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

create function private.sync_question_group_version_status()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_target_version_id uuid;
begin
  if new.status is not distinct from old.status then
    return new;
  end if;

  if new.status = 'published' then
    select gv.id
      into v_target_version_id
    from core.question_group_versions as gv
    where gv.group_id = new.id
      and gv.version_status = 'draft'
    order by gv.version_no desc
    limit 1;

    if v_target_version_id is not null then
      update core.question_group_versions
      set version_status = 'published'
      where id = v_target_version_id;
    end if;
  elsif new.status = 'archived' then
    update core.question_group_versions
    set version_status = 'archived'
    where group_id = new.id
      and version_status in ('draft', 'published');
  end if;

  return new;
end;
$$;

revoke all on function private.prevent_published_group_version_mutation()
  from public, anon, authenticated, service_role;
revoke all on function private.sync_question_group_version_status()
  from public, anon, authenticated, service_role;

grant execute on function private.touch_question_group() to question_draft_writer;
grant execute on function private.prevent_published_group_version_mutation()
  to question_draft_writer;
grant execute on function private.sync_question_group_version_status()
  to question_draft_writer;

create trigger question_group_versions_immutable_published
  before update or delete on core.question_group_versions
  for each row execute function private.prevent_published_group_version_mutation();

create trigger question_groups_sync_version_status
  after update of status on core.question_groups
  for each row execute function private.sync_question_group_version_status();

-- Minimal column grants and scoped RLS policies for the RPC owner role only.
grant select (id, created_by, status, created_at, updated_at),
  insert (id, created_by, status),
  update (updated_at)
  on table core.question_groups to question_draft_writer;

grant select (id, group_id, version_no, version_status, title, content, created_at),
  insert (id, group_id, version_no, version_status, title, content),
  update (title, content, version_status)
  on table core.question_group_versions to question_draft_writer;

create policy question_draft_writer_groups_all on core.question_groups
  for all to question_draft_writer using (true) with check (true);
create policy question_draft_writer_group_versions_all on core.question_group_versions
  for all to question_draft_writer using (true) with check (true);

create function api.save_question_group_draft(
  p_content text,
  p_title text default null,
  p_group_id uuid default null
)
returns table (
  group_id uuid,
  group_version_id uuid,
  version_no integer,
  version_status text,
  status text
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select private.current_user_id());
  v_is_admin boolean;
  v_is_teacher boolean;
  v_group_id uuid;
  v_version_id uuid;
  v_version_no integer;
  v_status text;
  v_owner uuid;
  v_clean_title text;
  v_clean_content text;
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

  v_clean_content := nullif(btrim(p_content), '');
  if v_clean_content is null then
    raise exception 'group content is required' using errcode = '22023';
  end if;
  v_clean_title := nullif(btrim(p_title), '');

  if p_group_id is null then
    v_group_id := gen_random_uuid();
    v_version_id := gen_random_uuid();
    v_version_no := 1;
    v_status := 'draft';

    -- Pass created_by explicitly because question_draft_writer has no usage on schema auth.
    insert into core.question_groups (id, created_by, status)
    values (v_group_id, v_uid, 'draft');

    insert into core.question_group_versions (
      id, group_id, version_no, version_status, title, content
    )
    values (
      v_version_id, v_group_id, v_version_no, 'draft', v_clean_title, v_clean_content
    );
  else
    select g.id, g.created_by, g.status
      into v_group_id, v_owner, v_status
    from core.question_groups as g
    where g.id = p_group_id
    for update;

    if not found then
      raise exception 'question group not found' using errcode = 'P0002';
    end if;
    if not v_is_admin and v_owner is distinct from v_uid then
      raise exception 'cannot edit another teacher question group' using errcode = '42501';
    end if;
    if v_status = 'archived' then
      raise exception 'archived question groups cannot be edited' using errcode = '55000';
    end if;

    select gv.id, gv.version_no
      into v_version_id, v_version_no
    from core.question_group_versions as gv
    where gv.group_id = v_group_id
      and gv.version_status = 'draft'
    order by gv.version_no desc
    limit 1
    for update;

    if not found then
      raise exception 'only draft question groups can be edited directly' using errcode = '55000';
    end if;

    update core.question_group_versions as gv
    set title = v_clean_title,
        content = v_clean_content
    where gv.id = v_version_id;

    update core.question_groups as g
    set updated_at = now()
    where g.id = v_group_id;
  end if;

  group_id := v_group_id;
  group_version_id := v_version_id;
  version_no := v_version_no;
  version_status := 'draft';
  status := v_status;
  return next;
end;
$$;

create function api.create_question_group_version(p_group_id uuid)
returns table (
  group_id uuid,
  group_version_id uuid,
  version_no integer,
  version_status text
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
  v_status text;
  v_source record;
  v_new_version_id uuid;
  v_new_version_no integer;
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

  if p_group_id is null then
    raise exception 'group_id is required' using errcode = '22023';
  end if;

  select g.created_by, g.status
    into v_owner, v_status
  from core.question_groups as g
  where g.id = p_group_id
  for update;

  if not found then
    raise exception 'question group not found' using errcode = 'P0002';
  end if;
  if not v_is_admin and v_owner is distinct from v_uid then
    raise exception 'cannot version another teacher question group' using errcode = '42501';
  end if;
  if v_status = 'archived' then
    raise exception 'archived question groups cannot be versioned' using errcode = '55000';
  end if;

  if exists (
    select 1
    from core.question_group_versions as gv
    where gv.group_id = p_group_id
      and gv.version_status = 'draft'
  ) then
    raise exception 'a draft version already exists for this question group'
      using errcode = '55000';
  end if;

  select gv.*
    into v_source
  from core.question_group_versions as gv
  where gv.group_id = p_group_id
    and gv.version_status = 'published'
  order by gv.version_no desc
  limit 1;

  if not found then
    raise exception 'no published version found for this question group'
      using errcode = '55000';
  end if;

  select coalesce(max(gv.version_no), 0) + 1
    into v_new_version_no
  from core.question_group_versions as gv
  where gv.group_id = p_group_id;

  v_new_version_id := gen_random_uuid();

  -- Previous published version and all questions referencing its id remain untouched.
  insert into core.question_group_versions (
    id, group_id, version_no, version_status, title, content
  )
  values (
    v_new_version_id, p_group_id, v_new_version_no, 'draft', v_source.title, v_source.content
  );

  update core.question_groups as g
  set updated_at = now()
  where g.id = p_group_id;

  group_id := p_group_id;
  group_version_id := v_new_version_id;
  version_no := v_new_version_no;
  version_status := 'draft';
  return next;
end;
$$;

create function api.list_question_groups()
returns table (
  group_id uuid,
  group_version_id uuid,
  version_no integer,
  version_status text,
  title text,
  content text,
  status text,
  created_by uuid,
  created_at timestamptz,
  updated_at timestamptz,
  question_count integer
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

  return query
  select
    g.id as group_id,
    gv.id as group_version_id,
    gv.version_no,
    gv.version_status,
    gv.title,
    gv.content,
    g.status,
    g.created_by,
    g.created_at,
    g.updated_at,
    (
      select count(*)::integer
      from core.question_versions as qv
      where qv.group_version_id = gv.id
    ) as question_count
  from core.question_groups as g
  join lateral (
    select ver.*
    from core.question_group_versions as ver
    where ver.group_id = g.id
    order by ver.version_no desc
    limit 1
  ) as gv on true
  where v_is_admin or g.created_by = v_uid
  order by g.updated_at desc, g.id desc;
end;
$$;

create function api.list_question_group_versions(p_group_id uuid)
returns table (
  group_version_id uuid,
  version_no integer,
  version_status text,
  title text,
  content text,
  created_at timestamptz,
  question_count integer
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
  v_owner uuid;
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

  if p_group_id is null then
    raise exception 'group_id is required' using errcode = '22023';
  end if;

  select g.created_by
    into v_owner
  from core.question_groups as g
  where g.id = p_group_id;

  if not found then
    raise exception 'question group not found' using errcode = 'P0002';
  end if;
  if not v_is_admin and v_owner is distinct from v_uid then
    raise exception 'cannot view another teacher question group versions' using errcode = '42501';
  end if;

  return query
  select
    gv.id as group_version_id,
    gv.version_no,
    gv.version_status,
    gv.title,
    gv.content,
    gv.created_at,
    (
      select count(*)::integer
      from core.question_versions as qv
      where qv.group_version_id = gv.id
    ) as question_count
  from core.question_group_versions as gv
  where gv.group_id = p_group_id
  order by gv.version_no desc;
end;
$$;

revoke all on function api.save_question_group_draft(text, text, uuid)
  from public, anon, authenticated, service_role;
revoke all on function api.create_question_group_version(uuid)
  from public, anon, authenticated, service_role;
revoke all on function api.list_question_groups()
  from public, anon, authenticated, service_role;
revoke all on function api.list_question_group_versions(uuid)
  from public, anon, authenticated, service_role;

grant execute on function api.save_question_group_draft(text, text, uuid) to authenticated;
grant execute on function api.create_question_group_version(uuid) to authenticated;
grant execute on function api.list_question_groups() to authenticated;
grant execute on function api.list_question_group_versions(uuid) to authenticated;

grant question_draft_writer to current_user with set true;
grant create on schema api to question_draft_writer;
alter function api.save_question_group_draft(text, text, uuid) owner to question_draft_writer;
alter function api.create_question_group_version(uuid) owner to question_draft_writer;
alter function api.list_question_groups() owner to question_draft_writer;
alter function api.list_question_group_versions(uuid) owner to question_draft_writer;
revoke create on schema api from question_draft_writer;
revoke set option for question_draft_writer from current_user;
