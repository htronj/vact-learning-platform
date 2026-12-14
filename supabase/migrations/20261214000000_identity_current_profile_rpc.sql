-- Return the caller's own profile and roles; the profile row stays behind core RLS
-- and role checks reuse private.has_role, which only sees the caller's assignments.
create function api.get_current_profile()
returns table (user_id uuid, full_name text, roles text[])
language sql
stable
security invoker
set search_path = ''
begin atomic
  select
    p.user_id,
    p.full_name,
    array(
      select r.role_name
      from (values ('Student', 1), ('Teacher', 2), ('Admin', 3)) as r (role_name, position)
      where private.has_role(r.role_name)
      order by r.position
    )
  from core.profiles as p
  where p.user_id = (select auth.uid());
end;

revoke all on function api.get_current_profile() from public, anon, authenticated, service_role;
grant execute on function api.get_current_profile() to authenticated;
