create role identity_role_reader nologin noinherit;

grant usage on schema core to identity_role_reader;
grant select (id, name) on core.roles to identity_role_reader;
grant select (user_id, role_id) on core.user_roles to identity_role_reader;

create policy identity_role_reader_roles on core.roles
  for select to identity_role_reader using (true);
create policy identity_role_reader_own_assignments on core.user_roles
  for select to identity_role_reader using (user_id = (select auth.uid()));

create function private.has_role(role_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
return exists (
    select 1
    from core.user_roles as ur
    join core.roles as r on r.id = ur.role_id
    where ur.user_id = (select auth.uid()) and r.name = role_name
);

revoke all on function private.has_role(text) from public, anon, authenticated;
grant execute on function private.has_role(text) to authenticated;
grant identity_role_reader to current_user with set true;
grant create on schema private to identity_role_reader;
alter function private.has_role(text) owner to identity_role_reader;
revoke create on schema private from identity_role_reader;
revoke set option for identity_role_reader from current_user;

alter policy profiles_update_own on core.profiles using (
  user_id = (select auth.uid()) and (
    (select private.has_role('Student'))
    or (select private.has_role('Teacher'))
    or (select private.has_role('Admin'))
  )
);
