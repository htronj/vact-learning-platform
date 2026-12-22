create view api.lesson_progress with (security_invoker = true) as
  select p.lesson_id, l.topic_id, p.status, p.progress_percent, p.completed_at, p.updated_at
  from core.lesson_progress as p
  join api.lessons as l on l.id = p.lesson_id
  where p.user_id = (select auth.uid());

revoke all on table api.lesson_progress from public, anon, authenticated, service_role;
grant select on table api.lesson_progress to authenticated;
