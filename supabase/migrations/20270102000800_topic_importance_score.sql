-- T047.2: Add `importance_score` (0..100, default 50) to `core.topics`,
-- expose it at the end of `api.admin_topics` and `api.topics` (preserving
-- security_invoker RLS), and add least-privilege RPC
-- `api.set_topic_importance(p_topic_id uuid, p_importance_score numeric)`
-- callable by authenticated Teachers and Admins only.

alter table core.topics
  add column importance_score numeric(5, 2) not null default 50
  check (importance_score >= 0 and importance_score <= 100);

grant select (importance_score) on table core.topics to authenticated;

create or replace view api.admin_topics with (security_invoker = true) as
  select id, subject_id, parent_id, name, description, sort_order, status,
    importance_score
  from core.topics
  where (select private.has_role('Admin'));

create or replace view api.topics with (security_invoker = true) as
  with recursive visible (id) as (
    select t.id
    from core.topics as t
    where t.parent_id is null and (t.status is null or t.status = 'published')
    union all
    select c.id
    from core.topics as c
    join visible as v on v.id = c.parent_id
    where c.status is null or c.status = 'published'
  )
  select t.id, t.subject_id, s.code as subject_code, t.parent_id, t.name,
    t.description, t.sort_order, t.importance_score
  from core.topics as t
  join visible as v on v.id = t.id
  join core.subjects as s on s.id = t.subject_id;

create role topic_importance_writer nologin noinherit;

grant usage on schema core, private to topic_importance_writer;
grant execute on function private.current_user_id() to topic_importance_writer;
grant select (id, name) on table core.roles to topic_importance_writer;
grant select (user_id, role_id) on table core.user_roles to topic_importance_writer;
grant select (id, parent_id, status) on table core.topics to topic_importance_writer;
grant update (importance_score) on table core.topics to topic_importance_writer;

create policy topic_importance_writer_roles_read on core.roles
  for select to topic_importance_writer using (true);
create policy topic_importance_writer_user_roles_read on core.user_roles
  for select to topic_importance_writer
  using (user_id = (select private.current_user_id()));
create policy topic_importance_writer_topics_read on core.topics
  for select to topic_importance_writer using (true);
create policy topic_importance_writer_topics_update on core.topics
  for update to topic_importance_writer
  using (true)
  with check (true);

create function api.set_topic_importance(
  p_topic_id uuid,
  p_importance_score numeric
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
  v_score numeric(5, 2);
  v_updated_id uuid;
begin
  if v_uid is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;

  select
    exists (
      select 1
      from core.user_roles as ur
      join core.roles as r on r.id = ur.role_id
      where ur.user_id = v_uid and r.name = 'Admin'
    ),
    exists (
      select 1
      from core.user_roles as ur
      join core.roles as r on r.id = ur.role_id
      where ur.user_id = v_uid and r.name = 'Teacher'
    )
  into v_is_admin, v_is_teacher;

  if not v_is_admin and not v_is_teacher then
    raise exception 'teacher or administrator role required' using errcode = '42501';
  end if;

  if p_topic_id is null then
    raise exception 'topic_id is required' using errcode = '22023';
  end if;

  if p_importance_score is null
     or p_importance_score = 'NaN'::numeric
     or p_importance_score < 0
     or p_importance_score > 100 then
    raise exception 'importance_score must be between 0 and 100' using errcode = '22023';
  end if;

  v_score := pg_catalog.round(p_importance_score, 2);

  if v_is_admin then
    update core.topics
    set importance_score = v_score
    where id = p_topic_id
    returning id into v_updated_id;
  else
    -- Teachers may only update importance_score on learner-visible branches.
    with recursive visible (id) as (
      select t.id
      from core.topics as t
      where t.parent_id is null and (t.status is null or t.status = 'published')
      union all
      select c.id
      from core.topics as c
      join visible as v on v.id = c.parent_id
      where c.status is null or c.status = 'published'
    )
    update core.topics as t
    set importance_score = v_score
    where t.id = p_topic_id
      and exists (select 1 from visible as v where v.id = t.id)
    returning t.id into v_updated_id;
  end if;

  if v_updated_id is null then
    raise exception 'topic not found' using errcode = 'P0002';
  end if;

  return pg_catalog.jsonb_build_object(
    'topic_id', v_updated_id,
    'importance_score', v_score
  );
end;
$$;

revoke all on function api.set_topic_importance(uuid, numeric)
  from public, anon, authenticated, service_role;
grant execute on function api.set_topic_importance(uuid, numeric)
  to authenticated;

grant topic_importance_writer to current_user with set true;
grant create on schema api to topic_importance_writer;
alter function api.set_topic_importance(uuid, numeric) owner to topic_importance_writer;
revoke create on schema api from topic_importance_writer;
revoke set option for topic_importance_writer from current_user;
