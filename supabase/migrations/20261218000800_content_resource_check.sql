-- T020.4: the caller can look up their pending upload. Only the server can
-- promote checked bytes to documents and record the file check outcome.
create function api.get_pending_resource_upload(p_resource_id uuid)
returns table (object_key text, file_type text)
language sql
stable
security invoker
set search_path = ''
as $$
  select r.storage_path, r.file_type
  from core.resources as r
  where r.id = p_resource_id
    and r.uploaded_by = (select auth.uid())
    and r.status = 'pending'
    and r.storage_path is not null;
$$;

-- The invoker needs only the columns used by the transition. The core
-- schema remains outside the Data API.
grant usage on schema api, core to service_role;
-- Any update recomputes the stored search_document column (T020.5), which
-- calls private.search_text. The server's transition needs to run it.
grant usage on schema private to service_role;
grant execute on function private.search_text(text) to service_role;
grant select (id, uploaded_by, status, storage_path, file_type, file_size),
  update (status, file_type, file_size) on core.resources to service_role;

create function api.finish_resource_upload(
  p_resource_id uuid,
  p_uploaded_by uuid,
  p_accepted boolean,
  p_file_type text default null,
  p_file_size bigint default null
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_path text;
begin
  if p_accepted is null then
    raise exception 'acceptance decision required' using errcode = '22023';
  end if;

  update core.resources as r
  set status = case when p_accepted then 'ready' else 'rejected' end,
      file_type = case when p_accepted then p_file_type else r.file_type end,
      file_size = case when p_accepted then p_file_size else r.file_size end
  where r.id = p_resource_id
    and r.uploaded_by = p_uploaded_by
    and r.status = 'pending'
    and r.storage_path is not null
  returning r.storage_path into v_path;

  if not found then
    raise exception 'pending resource upload not found' using errcode = 'P0002';
  end if;

  -- The table constraints require a size of 1..52428800 for a stored file.
  -- A mismatch aborts the update in the same transaction.
  if p_accepted and (v_path like '%' || case p_file_type
    when 'application/pdf' then '.pdf'
    when 'image/png' then '.png'
    when 'image/jpeg' then '.jpg'
    when 'image/webp' then '.webp'
  end) is not true then
    raise exception 'checked file type does not match the object extension'
      using errcode = '22023';
  end if;
end;
$$;

revoke all on function api.get_pending_resource_upload(uuid),
  api.finish_resource_upload(uuid, uuid, boolean, text, bigint)
  from public, anon, authenticated, service_role;
grant execute on function api.get_pending_resource_upload(uuid) to authenticated;
grant execute on function api.finish_resource_upload(uuid, uuid, boolean, text, bigint)
  to service_role;
