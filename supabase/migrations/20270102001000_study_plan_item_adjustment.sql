-- T049.5 (Complex): Study plan item adjustment API backing
-- `PATCH /api/v1/study-plan/items/{id}`.
-- Least-privilege role `study_plan_item_editor` (`nologin noinherit`,
-- `SECURITY DEFINER`, `set search_path = ''`, zero direct Data API grants).
-- Authorization is fail-closed with zero existence oracle:
--   - Unauthenticated / no role / Student -> `42501` BEFORE reading item row.
--   - Teacher (without Admin) -> `42501` (`teacher class scope verification
--     pending T060.2`) because no verified class-membership table exists yet.
--   - Admin -> authorized to adjust any student's study plan item.

create role study_plan_item_editor nologin noinherit;

grant usage on schema core, private to study_plan_item_editor;
grant execute on function private.current_user_id() to study_plan_item_editor;

grant select (id, name) on table core.roles to study_plan_item_editor;
grant select (user_id, role_id) on table core.user_roles to study_plan_item_editor;
grant select (id, code, name) on table core.subjects to study_plan_item_editor;
grant select (id, subject_id, name) on table core.topics to study_plan_item_editor;
grant select (id, topic_id, title, status) on table core.lessons to study_plan_item_editor;
grant select (id, start_date, end_date) on table core.study_plans to study_plan_item_editor;
grant select (
  id,
  plan_id,
  topic_id,
  lesson_id,
  task_type,
  scheduled_date,
  target_questions,
  reason,
  status
) on table core.study_plan_items to study_plan_item_editor;
grant update (
  scheduled_date,
  target_questions,
  task_type,
  reason,
  status
) on table core.study_plan_items to study_plan_item_editor;

create policy study_plan_item_editor_roles_read on core.roles
  for select to study_plan_item_editor using (true);
create policy study_plan_item_editor_user_roles_read on core.user_roles
  for select to study_plan_item_editor
  using (user_id = (select private.current_user_id()));
create policy study_plan_item_editor_subjects_read on core.subjects
  for select to study_plan_item_editor using (true);
create policy study_plan_item_editor_topics_read on core.topics
  for select to study_plan_item_editor using (true);
create policy study_plan_item_editor_lessons_read on core.lessons
  for select to study_plan_item_editor using (true);
create policy study_plan_item_editor_plans_read on core.study_plans
  for select to study_plan_item_editor
  using (
    exists (
      select 1
      from core.user_roles as ur
      join core.roles as r on r.id = ur.role_id
      where ur.user_id = (select private.current_user_id())
        and r.name = 'Admin'
    )
  );
create policy study_plan_item_editor_items_read on core.study_plan_items
  for select to study_plan_item_editor
  using (
    exists (
      select 1
      from core.user_roles as ur
      join core.roles as r on r.id = ur.role_id
      where ur.user_id = (select private.current_user_id())
        and r.name = 'Admin'
    )
  );
create policy study_plan_item_editor_items_update on core.study_plan_items
  for update to study_plan_item_editor
  using (
    exists (
      select 1
      from core.user_roles as ur
      join core.roles as r on r.id = ur.role_id
      where ur.user_id = (select private.current_user_id())
        and r.name = 'Admin'
    )
  )
  with check (
    exists (
      select 1
      from core.user_roles as ur
      join core.roles as r on r.id = ur.role_id
      where ur.user_id = (select private.current_user_id())
        and r.name = 'Admin'
    )
  );

create function api.update_study_plan_item(
  p_item_id uuid,
  p_scheduled_date date default null,
  p_target_questions integer default null,
  p_task_type text default null,
  p_reason text default null,
  p_status text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select private.current_user_id());
  v_is_admin boolean;
  v_is_teacher boolean;
  v_item core.study_plan_items%rowtype;
  v_plan_start date;
  v_plan_end date;
  v_next_date date;
  v_next_questions integer;
  v_next_task_type text;
  v_next_reason text;
  v_next_status text;
  v_topic_name text;
  v_subject_code text;
  v_lesson_id uuid;
  v_lesson_title text;
begin
  if v_uid is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;

  select
    bool_or(r.name = 'Admin'),
    bool_or(r.name = 'Teacher')
  into v_is_admin, v_is_teacher
  from core.user_roles as ur
  join core.roles as r on r.id = ur.role_id
  where ur.user_id = v_uid;

  -- Fail closed BEFORE touching any study plan row (no existence oracle).
  if not coalesce(v_is_admin, false) then
    if coalesce(v_is_teacher, false) then
      raise exception 'teacher class scope verification pending T060.2' using errcode = '42501';
    end if;
    raise exception 'authorized role required' using errcode = '42501';
  end if;

  if p_item_id is null
     or (
       p_scheduled_date is null
       and p_target_questions is null
       and p_task_type is null
       and p_reason is null
       and p_status is null
     ) then
    raise exception 'at least one mutable field is required' using errcode = '22023';
  end if;

  -- Lock the target item and read its parent plan date bounds.
  select i.*
  into v_item
  from core.study_plan_items as i
  where i.id = p_item_id
  for update;

  if not found then
    raise exception 'study plan item not found' using errcode = 'P0002';
  end if;

  -- `start_date`/`end_date` are immutable by grant design (no role has UPDATE on them).
  select p.start_date, p.end_date
  into v_plan_start, v_plan_end
  from core.study_plans as p
  where p.id = v_item.plan_id;

  v_next_date := coalesce(p_scheduled_date, v_item.scheduled_date);
  v_next_questions := coalesce(p_target_questions, v_item.target_questions);
  v_next_task_type := coalesce(p_task_type, v_item.task_type);
  v_next_reason := case
    when p_reason is not null then pg_catalog.btrim(p_reason)
    else v_item.reason
  end;
  v_next_status := coalesce(p_status, v_item.status);

  if v_next_date < v_plan_start or v_next_date > v_plan_end then
    raise exception 'scheduled_date outside plan range' using errcode = '22023';
  end if;

  if v_next_questions < 0 or v_next_questions > 500 then
    raise exception 'target_questions out of bounds' using errcode = '22023';
  end if;

  if v_next_task_type not in ('theory', 'practice', 'review', 'retest') then
    raise exception 'invalid task_type' using errcode = '22023';
  end if;

  if pg_catalog.char_length(v_next_reason) < 1
     or pg_catalog.char_length(v_next_reason) > 1000 then
    raise exception 'invalid reason' using errcode = '22023';
  end if;

  if v_next_status not in ('pending', 'in_progress', 'completed', 'skipped') then
    raise exception 'invalid status' using errcode = '22023';
  end if;

  update core.study_plan_items
  set scheduled_date = v_next_date,
      target_questions = v_next_questions,
      task_type = v_next_task_type,
      reason = v_next_reason,
      status = v_next_status
  where id = p_item_id;

  select
    t.name,
    s.code,
    case when l.id is not null then v_item.lesson_id else null end,
    l.title
  into v_topic_name, v_subject_code, v_lesson_id, v_lesson_title
  from core.topics as t
  join core.subjects as s on s.id = t.subject_id
  left join core.lessons as l
    on l.id = v_item.lesson_id
   and l.topic_id = v_item.topic_id
   and l.status = 'published'
  where t.id = v_item.topic_id;

  return pg_catalog.jsonb_build_object(
    'item', pg_catalog.jsonb_build_object(
      'id', v_item.id,
      'topic_id', v_item.topic_id,
      'topic_name', v_topic_name,
      'subject_code', v_subject_code,
      'lesson_id', v_lesson_id,
      'lesson_title', v_lesson_title,
      'task_type', v_next_task_type,
      'scheduled_date', v_next_date,
      'target_questions', v_next_questions,
      'reason', v_next_reason,
      'status', v_next_status
    )
  );
end;
$$;

revoke all on function api.update_study_plan_item(uuid, date, integer, text, text, text)
  from public, anon, authenticated, service_role;
grant execute on function api.update_study_plan_item(uuid, date, integer, text, text, text)
  to authenticated;

grant study_plan_item_editor to current_user with set true;
grant create on schema api to study_plan_item_editor;
alter function api.update_study_plan_item(uuid, date, integer, text, text, text)
  owner to study_plan_item_editor;
revoke create on schema api from study_plan_item_editor;
revoke set option for study_plan_item_editor from current_user;
