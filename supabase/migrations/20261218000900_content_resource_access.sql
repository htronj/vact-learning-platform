-- T020.7: authorize resource access with the caller's existing RLS policies.
-- T020.3 already granted SELECT on all columns used here to authenticated.
create function api.get_resource_access(p_resource_id uuid)
returns table (
  id uuid,
  title text,
  resource_type text,
  storage_path text,
  external_url text,
  file_type text
)
language sql
stable
security invoker
set search_path = ''
as $$
  select r.id, r.title, r.resource_type, r.storage_path, r.external_url, r.file_type
  from core.resources as r
  where r.id = p_resource_id
    and r.status in ('ready', 'published');
$$;

revoke all on function api.get_resource_access(uuid)
  from public, anon, authenticated, service_role;
grant execute on function api.get_resource_access(uuid) to authenticated;
