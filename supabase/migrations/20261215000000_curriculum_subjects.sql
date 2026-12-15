create table core.subjects (
  id uuid primary key default gen_random_uuid(),
  name text not null check (btrim(name) <> ''),
  code text not null unique check (btrim(code) <> ''),
  sort_order integer not null check (sort_order > 0)
);

alter table core.subjects enable row level security;
revoke all on table core.subjects from public, anon, authenticated;

grant select (id, name, code, sort_order) on table core.subjects to authenticated;

create policy subjects_read_authenticated on core.subjects
  for select to authenticated
  using (
    (select auth.uid()) is not null and (
      (select private.has_role('Student'))
      or (select private.has_role('Teacher'))
      or (select private.has_role('Admin'))
    )
  );

create view api.subjects with (security_invoker = true) as
  select id, name, code, sort_order
  from core.subjects;

revoke all on table api.subjects from public, anon, authenticated, service_role;
grant select on table api.subjects to authenticated;
