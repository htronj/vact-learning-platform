-- T019.2: lesson authoring for Teacher and Admin (owner decision 2a).
-- A Teacher manages only the lessons they created; an Admin manages all.
-- Students and other callers get no rows. Publishing (status) is left to
-- T019.5, and learner reads to T019.3, so status is not client-writable here.
-- Only drafts can be deleted, so published content is never dropped by CRUD.
-- A Teacher may only place lessons under topics learners can see (api.topics
-- applies the published-branch rule); an Admin may use any topic.

create policy lessons_admin_access on core.lessons
  for all to authenticated
  using ((select private.has_role('Admin')))
  with check ((select private.has_role('Admin')));

create policy lessons_teacher_read on core.lessons
  for select to authenticated
  using ((select private.has_role('Teacher')) and created_by = (select auth.uid()));

create policy lessons_teacher_insert on core.lessons
  for insert to authenticated
  with check (
    (select private.has_role('Teacher'))
    and created_by = (select auth.uid())
    and exists (select 1 from api.topics as t where t.id = topic_id)
  );

create policy lessons_teacher_update on core.lessons
  for update to authenticated
  using ((select private.has_role('Teacher')) and created_by = (select auth.uid()))
  with check (
    (select private.has_role('Teacher'))
    and created_by = (select auth.uid())
    and exists (select 1 from api.topics as t where t.id = topic_id)
  );

create policy lessons_teacher_delete on core.lessons
  for delete to authenticated
  using ((select private.has_role('Teacher')) and created_by = (select auth.uid()));

-- Restrictive: whoever deletes, only drafts go.
create policy lessons_delete_drafts_only on core.lessons
  as restrictive for delete to authenticated
  using (status = 'draft');

-- Author and timestamps stay out of client writes; the trigger sets them.
grant select (id, topic_id, title, content, lesson_type, sort_order, status,
    created_by, created_at, updated_at),
  insert (topic_id, title, content, lesson_type, sort_order),
  update (topic_id, title, content, lesson_type, sort_order),
  delete on core.lessons to authenticated;

create view api.authoring_lessons with (security_invoker = true) as
  select id, topic_id, title, content, lesson_type, sort_order, status,
    created_by, created_at, updated_at
  from core.lessons;

revoke all on table api.authoring_lessons from public, anon, authenticated, service_role;
grant select,
  insert (topic_id, title, content, lesson_type, sort_order),
  update (topic_id, title, content, lesson_type, sort_order),
  delete on api.authoring_lessons to authenticated;
