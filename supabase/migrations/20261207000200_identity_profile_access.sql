grant usage on schema core to authenticated;
grant select on core.profiles to authenticated;
grant update (full_name, avatar_path) on core.profiles to authenticated;

create policy profiles_read_own on core.profiles
  for select to authenticated
  using (user_id = (select auth.uid()));

create policy profiles_update_own on core.profiles
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
