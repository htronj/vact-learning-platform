-- T078.3: let signed-in learners read prerequisite edges between visible topics.
grant select on table core.topic_prerequisites to authenticated;

create policy topic_prerequisites_read on core.topic_prerequisites
  for select to authenticated
  using (
    (
      (select private.has_role('Student'))
      or (select private.has_role('Teacher'))
      or (select private.has_role('Admin'))
    )
    and exists (
      select 1 from api.topics as t where t.id = topic_prerequisites.topic_id
    )
    and exists (
      select 1 from api.topics as p where p.id = topic_prerequisites.prerequisite_topic_id
    )
  );

-- Both endpoints must pass api.topics so hidden or draft topics never leak
-- through prerequisite edges.
create view api.topic_prerequisites with (security_invoker = true) as
  select
    tp.topic_id,
    tp.prerequisite_topic_id,
    t.subject_id,
    p.subject_id as prerequisite_subject_id
  from core.topic_prerequisites as tp
  join api.topics as t on t.id = tp.topic_id
  join api.topics as p on p.id = tp.prerequisite_topic_id;

revoke all on table api.topic_prerequisites from public, anon, authenticated, service_role;
grant select on table api.topic_prerequisites to authenticated;
