create role identity_provisioner nologin noinherit;

grant usage on schema core to identity_provisioner;
grant select (id, name) on core.roles to identity_provisioner;
grant insert (user_id) on core.profiles, core.student_settings to identity_provisioner;
grant insert (user_id, role_id) on core.user_roles to identity_provisioner;

create policy identity_provisioner_student on core.roles
  for select to identity_provisioner using (name = 'Student');
create policy identity_provisioner_profile on core.profiles
  for insert to identity_provisioner with check (true);
create policy identity_provisioner_settings on core.student_settings
  for insert to identity_provisioner with check (true);
create policy identity_provisioner_membership on core.user_roles
  for insert to identity_provisioner with check (
    role_id = (select id from core.roles where name = 'Student')
  );

create function private.provision_identity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into core.profiles (user_id) values (new.id);
  insert into core.student_settings (user_id) values (new.id);
  insert into core.user_roles (user_id, role_id)
  values (new.id, (select id from core.roles where name = 'Student'));

  return new;
end;
$$;

revoke all on function private.provision_identity() from public, anon, authenticated;

create trigger provision_identity_after_signup
  after insert on auth.users
  for each row execute function private.provision_identity();

grant identity_provisioner to current_user with set true;
grant create on schema private to identity_provisioner;
alter function private.provision_identity() owner to identity_provisioner;
revoke create on schema private from identity_provisioner;
revoke set option for identity_provisioner from current_user;

-- Reconcile users created before this trigger while preserving explicit assignments.
insert into core.profiles (user_id)
select id from auth.users
on conflict (user_id) do nothing;

insert into core.student_settings (user_id)
select user_id from core.profiles
on conflict (user_id) do nothing;

insert into core.user_roles (user_id, role_id)
select p.user_id, r.id
from core.profiles as p
cross join core.roles as r
where r.name = 'Student'
  and not exists (
    select 1 from core.user_roles as ur where ur.user_id = p.user_id
  );
