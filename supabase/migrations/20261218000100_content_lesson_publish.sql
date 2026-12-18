-- T019.5: publish and unpublish lessons.
-- Status becomes client-writable, but only for rows the caller may already
-- update: a Teacher their own lessons under visible topics, an Admin any.
-- A published lesson must have content, so learners never open an empty page.
-- Lessons are edited in place; there is no lesson versioning in the design
-- (versioning covers questions, exams and shared stimuli).

alter table core.lessons
  add constraint lessons_published_has_content
  check (status <> 'published' or coalesce(content, '') ~ '\S');

grant update (status) on core.lessons to authenticated;
grant update (status) on api.authoring_lessons to authenticated;
