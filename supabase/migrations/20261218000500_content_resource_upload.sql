-- T020.3: short-lived upload URLs for resource files (Word §45, §55).
-- A Teacher or Admin starts an upload through api.start_resource_upload,
-- which records a pending resource whose object key the database generates
-- (<uuid>.<ext>); callers never choose a path. Hono then asks Storage, with
-- the caller's own token, for a signed upload URL to exactly that key in the
-- private temporary-uploads bucket. The only storage policy lets the
-- uploader create that one object while the resource is still pending, so a
-- URL cannot be signed for any other key, bucket or user. Checking the file
-- and moving it to documents follows in T020.4.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'temporary-uploads',
  'temporary-uploads',
  false,
  52428800,
  array['application/pdf', 'image/png', 'image/jpeg', 'image/webp']
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Managers see their own resources (Teacher) or all (Admin) and may create
-- pending ones; status, uploader and timestamps stay out of client writes.
create policy resources_admin_read on core.resources
  for select to authenticated
  using ((select private.has_role('Admin')));

create policy resources_teacher_read on core.resources
  for select to authenticated
  using ((select private.has_role('Teacher')) and uploaded_by = (select auth.uid()));

create policy resources_manager_insert on core.resources
  for insert to authenticated
  with check (
    ((select private.has_role('Teacher')) or (select private.has_role('Admin')))
    and uploaded_by = (select auth.uid())
    and status = 'pending'
    -- The key is <id>.<ext>, as api.start_resource_upload generates it.
    and storage_path ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(pdf|png|jpg|webp)$'
    and split_part(storage_path, '.', 1) = id::text
    and split_part(storage_path, '.', 2) = case file_type
      when 'application/pdf' then 'pdf'
      when 'image/png' then 'png'
      when 'image/jpeg' then 'jpg'
      when 'image/webp' then 'webp'
    end
  );

grant select (id, title, description, resource_type, storage_path, external_url,
    file_type, file_size, uploaded_by, visibility, status, created_at, updated_at),
  insert (id, title, description, resource_type, storage_path, file_type, file_size)
  on core.resources to authenticated;

-- Starts an upload: validates the declared file and returns the new
-- resource id and its generated object key. Runs with the caller's rights.
create function api.start_resource_upload(
  p_title text,
  p_description text,
  p_resource_type text,
  p_file_type text,
  p_file_size bigint
)
returns table (resource_id uuid, object_key text)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_id uuid := gen_random_uuid();
  v_ext text := case p_file_type
    when 'application/pdf' then 'pdf'
    when 'image/png' then 'png'
    when 'image/jpeg' then 'jpg'
    when 'image/webp' then 'webp'
  end;
begin
  if v_ext is null then
    raise exception 'file type not allowed' using errcode = '22023';
  end if;
  -- At most 20 unfinished uploads per person: each holds a 50 MB upload
  -- URL, and the RPC is reachable through the Data API as well as Hono.
  if (select count(*) from core.resources as r
      where r.uploaded_by = (select auth.uid()) and r.status = 'pending') >= 20 then
    raise exception 'too many pending uploads' using errcode = '54000';
  end if;
  if (p_resource_type = 'document') <> (p_file_type = 'application/pdf')
     or p_resource_type not in ('document', 'image') then
    raise exception 'resource type does not match the file' using errcode = '22023';
  end if;

  insert into core.resources (id, title, description, resource_type, storage_path, file_type, file_size)
  values (v_id, p_title, nullif(btrim(p_description), ''), p_resource_type,
    v_id::text || '.' || v_ext, p_file_type, p_file_size);

  resource_id := v_id;
  object_key := v_id::text || '.' || v_ext;
  return next;
end;
$$;

revoke all on function api.start_resource_upload(text, text, text, text, bigint)
  from public, anon, authenticated, service_role;
grant execute on function api.start_resource_upload(text, text, text, text, bigint)
  to authenticated;

-- The uploader may create exactly the object of their own pending resource.
-- No select, update or delete: the object cannot be read back, replaced or
-- removed through Storage by clients.
create policy temporary_uploads_insert_pending on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'temporary-uploads'
    and exists (
      select 1 from core.resources as r
      where r.storage_path = objects.name
        and r.uploaded_by = (select auth.uid())
        and r.status = 'pending'
    )
  );
