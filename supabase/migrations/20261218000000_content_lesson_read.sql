-- T019.3: learners read only published lessons under topics they can see.
-- Drafts stay visible only to their author (Teacher) and to Admins through
-- the authoring view. Learner rows never carry status or author.

create policy lessons_read_published on core.lessons
  for select to authenticated
  using (
    status = 'published'
    -- api.topics already requires a role and a fully published branch.
    and exists (select 1 from api.topics as t where t.id = topic_id)
  );

-- The read policy above must not open the authoring view to learners or to
-- other teachers: keep it to the caller's own lessons, or every lesson for
-- an Admin, matching the write policies.
create or replace view api.authoring_lessons with (security_invoker = true) as
  select id, topic_id, title, content, lesson_type, sort_order, status,
    created_by, created_at, updated_at
  from core.lessons
  where (select private.has_role('Admin'))
    or ((select private.has_role('Teacher')) and created_by = (select auth.uid()));

create view api.lessons with (security_invoker = true) as
  select l.id, l.topic_id, l.title, l.content, l.lesson_type, l.sort_order
  from core.lessons as l
  where l.status = 'published'
    and exists (select 1 from api.topics as t where t.id = l.topic_id);

revoke all on table api.lessons from public, anon, authenticated, service_role;
grant select on table api.lessons to authenticated;
