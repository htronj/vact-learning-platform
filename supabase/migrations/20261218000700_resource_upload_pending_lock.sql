-- T020.3 follow-up: serialize api.start_resource_upload per caller.
-- The 20-pending-upload cap counted and then inserted in separate
-- statements, so two concurrent calls by one person could both see 19 and
-- both insert. A transaction-scoped advisory lock keyed by the caller now
-- orders those calls; under READ COMMITTED the count after the lock sees
-- the rows the previous holder committed. Signature, rights and error codes
-- are unchanged.

create or replace function api.start_resource_upload(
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
  -- Prevent concurrent calls by the same uploader from passing the cap together.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('api.start_resource_upload:' || coalesce((select auth.uid())::text, ''), 0));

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
