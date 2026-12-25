-- T024.2: Block direct mutations against published and archived question
-- versions, their options, and their private answer keys.
-- Only a pure status transition from 'published' to 'archived' (with every
-- other column identical) is permitted on core.question_versions. Once archived,
-- the version cannot be reverted, edited, or deleted (prevents 2-step bypass).

create function private.prevent_published_version_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.version_status in ('published', 'archived') then
    if tg_op = 'DELETE' then
      raise exception 'published question version is immutable' using errcode = '55000';
    end if;

    -- Allow archiving a published version only when every other column is unchanged.
    if old.version_status = 'published'
       and new.version_status = 'archived'
       and (pg_catalog.to_jsonb(new) - 'version_status')
           is not distinct from (pg_catalog.to_jsonb(old) - 'version_status') then
      return new;
    end if;

    raise exception 'published question version is immutable' using errcode = '55000';
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

create function private.prevent_published_option_or_key_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if exists (
      select 1
      from core.question_versions as qv
      where qv.id = new.question_version_id
        and qv.version_status in ('published', 'archived')
    ) then
      raise exception 'published question version is immutable' using errcode = '55000';
    end if;
    return new;
  end if;

  if tg_op = 'DELETE' then
    if exists (
      select 1
      from core.question_versions as qv
      where qv.id = old.question_version_id
        and qv.version_status in ('published', 'archived')
    ) then
      raise exception 'published question version is immutable' using errcode = '55000';
    end if;
    return old;
  end if;

  if exists (
    select 1
    from core.question_versions as qv
    where qv.id in (old.question_version_id, new.question_version_id)
      and qv.version_status in ('published', 'archived')
  ) then
    raise exception 'published question version is immutable' using errcode = '55000';
  end if;
  return new;
end;
$$;

revoke all on function private.prevent_published_version_mutation()
  from public, anon, authenticated, service_role;
revoke all on function private.prevent_published_option_or_key_mutation()
  from public, anon, authenticated, service_role;

grant execute on function private.prevent_published_version_mutation()
  to question_draft_writer;
grant execute on function private.prevent_published_option_or_key_mutation()
  to question_draft_writer;

create trigger question_versions_immutable_published
  before update or delete on core.question_versions
  for each row execute function private.prevent_published_version_mutation();

create trigger question_options_immutable_published
  before insert or update or delete on core.question_options
  for each row execute function private.prevent_published_option_or_key_mutation();

create trigger question_answer_keys_immutable_published
  before insert or update or delete on private.question_answer_keys
  for each row execute function private.prevent_published_option_or_key_mutation();
