-- T018.2: let signed-in learners read published topics through api.topics.
-- The topic status domain is still pending (T004.4). Owner decision 2026-12-17:
-- topics are published by default and only a topic set to another status is
-- hidden. The column stays nullable, so null is also treated as published.

alter table core.topics alter column status set default 'published';
update core.topics set status = 'published' where status is null;

create policy topics_read_published on core.topics
  for select to authenticated
  using (
    (status is null or status = 'published') and (
      (select private.has_role('Student'))
      or (select private.has_role('Teacher'))
      or (select private.has_role('Admin'))
    )
  );

-- The new read policy must not open the admin view to non-admins.
create or replace view api.admin_topics with (security_invoker = true) as
  select id, subject_id, parent_id, name, description, sort_order, status
  from core.topics
  where (select private.has_role('Admin'));

create view api.topics with (security_invoker = true) as
  select t.id, t.subject_id, s.code as subject_code, t.parent_id, t.name,
    t.description, t.sort_order
  from core.topics as t
  join core.subjects as s on s.id = t.subject_id
  where t.status is null or t.status = 'published';

revoke all on table api.topics from public, anon, authenticated, service_role;
grant select on table api.topics to authenticated;
