-- Expose only a boolean check for the caller, using the existing private role policy.
create function api.has_current_role(role_name text)
returns boolean
language sql
stable
security invoker
set search_path = ''
return private.has_role(role_name);

revoke all on function api.has_current_role(text) from public, anon, authenticated, service_role;
grant execute on function api.has_current_role(text) to authenticated;
