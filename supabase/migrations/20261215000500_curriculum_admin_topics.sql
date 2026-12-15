create policy topics_admin_access on core.topics
  for all to authenticated
  using ((select private.has_role('Admin')))
  with check ((select private.has_role('Admin')));

grant select (id, subject_id, parent_id, name, description, sort_order, status),
  insert (subject_id, parent_id, name, description, sort_order, status),
  update (subject_id, parent_id, name, description, sort_order, status),
  delete on core.topics to authenticated;

create view api.admin_topics with (security_invoker = true) as
  select id, subject_id, parent_id, name, description, sort_order, status
  from core.topics;

revoke all on table api.admin_topics from public, anon, authenticated, service_role;
grant select, insert (subject_id, parent_id, name, description, sort_order, status),
  update (subject_id, parent_id, name, description, sort_order, status),
  delete on api.admin_topics to authenticated;
