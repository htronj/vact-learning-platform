-- T032.5: Read-only `api.get_attempt_shuffle_seed` RPC returning only the
-- published exam version's structural IDs (`exam_version_id`, sections,
-- `exam_question_id`, `group_version_id`, `option_ids`) for shuffling before
-- calling `api.start_attempt`.
-- Always resolves published exam + published version with uniform `P0002`
-- (`exam not found`) across all roles (Student, Teacher, Admin), preventing
-- draft enumeration and ensuring Admins/owners still receive shuffled order
-- when a newer draft version exists. Reuses existing `attempt_writer` grants.

create function api.get_attempt_shuffle_seed(
  p_exam_id uuid,
  p_exam_version_id uuid default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select private.current_user_id());
  v_has_role boolean;
  v_exam record;
  v_version record;
  v_sections jsonb;
begin
  if v_uid is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;

  select exists (
    select 1
    from core.user_roles as ur
    join core.roles as r on r.id = ur.role_id
    where ur.user_id = v_uid
      and r.name in ('Student', 'Teacher', 'Admin')
  ) into v_has_role;

  if not v_has_role then
    raise exception 'assigned role required' using errcode = '42501';
  end if;

  if p_exam_id is null then
    raise exception 'exam_id is required' using errcode = '22023';
  end if;

  select e.id
    into v_exam
  from core.exams as e
  where e.id = p_exam_id
    and e.status = 'published';

  if not found then
    raise exception 'exam not found' using errcode = 'P0002';
  end if;

  if p_exam_version_id is not null then
    select ev.id
      into v_version
    from core.exam_versions as ev
    where ev.id = p_exam_version_id
      and ev.exam_id = v_exam.id
      and ev.version_status = 'published';
  else
    select ev.id
      into v_version
    from core.exam_versions as ev
    where ev.exam_id = v_exam.id
      and ev.version_status = 'published'
    order by ev.version_no desc
    limit 1;
  end if;

  if not found then
    raise exception 'exam not found' using errcode = 'P0002';
  end if;

  select coalesce(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'sort_order', es.sort_order,
        'questions', coalesce((
          select pg_catalog.jsonb_agg(
            pg_catalog.jsonb_build_object(
              'exam_question_id', eq.id,
              'group_version_id', qv.group_version_id,
              'option_ids', coalesce((
                select pg_catalog.jsonb_agg(qo.id order by qo.sort_order asc)
                from core.question_options as qo
                where qo.question_version_id = eq.question_version_id
              ), '[]'::jsonb)
            )
            order by eq.sort_order asc
          )
          from core.exam_questions as eq
          join core.question_versions as qv on qv.id = eq.question_version_id
          where eq.exam_section_id = es.id
        ), '[]'::jsonb)
      )
      order by es.sort_order asc
    ),
    '[]'::jsonb
  )
    into v_sections
  from core.exam_sections as es
  where es.exam_version_id = v_version.id;

  return pg_catalog.jsonb_build_object(
    'exam_version_id', v_version.id,
    'sections', v_sections
  );
end;
$$;

revoke all on function api.get_attempt_shuffle_seed(uuid, uuid)
  from public, anon, authenticated, service_role;
grant execute on function api.get_attempt_shuffle_seed(uuid, uuid) to authenticated;

grant attempt_writer to current_user with set true;
grant create on schema api to attempt_writer;
alter function api.get_attempt_shuffle_seed(uuid, uuid) owner to attempt_writer;
revoke create on schema api from attempt_writer;
revoke set option for attempt_writer from current_user;
