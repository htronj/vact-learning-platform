-- List only the caller's own role names through the existing role-reader owner.
create function private.current_role_names()
returns text[]
language sql
stable
security definer
set search_path = ''
return coalesce(
  (
    select array_agg(r.name order by r.name)
    from core.user_roles as ur
    join core.roles as r on r.id = ur.role_id
    where ur.user_id = (select auth.uid())
  ),
  '{}'::text[]
);

revoke all on function private.current_role_names() from public, anon, authenticated;
grant execute on function private.current_role_names() to authenticated;
grant identity_role_reader to current_user with set true;
grant create on schema private to identity_role_reader;
alter function private.current_role_names() owner to identity_role_reader;
revoke create on schema private from identity_role_reader;
revoke set option for identity_role_reader from current_user;

-- Return the caller's own profile and roles; the profile row stays behind core RLS.
create function api.get_current_profile()
returns table (user_id uuid, full_name text, roles text[])
language sql
stable
security invoker
set search_path = ''
begin atomic
  select p.user_id, p.full_name, private.current_role_names()
  from core.profiles as p
  where p.user_id = (select auth.uid());
end;

revoke all on function api.get_current_profile() from public, anon, authenticated, service_role;
grant execute on function api.get_current_profile() to authenticated;
