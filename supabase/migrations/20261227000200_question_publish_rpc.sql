-- T029.1 (🔒): Atomic RPC `api.publish_question` per Word §32.1.
-- Locks the question, its latest draft version, options, and private answer key
-- before verifying integrity (exactly one valid answer key belonging to that
-- exact version and at least 2 options), then transitions the draft version and
-- parent question to `published` in a single transaction.
-- Preserves previously published versions intact (no silent archive).
-- Note: topic weight invariant (SUM(weight) = 1, single primary topic) and
-- scoring rule validation extend this RPC in T029.2.

-- Minimal column grant: allow RPC owner to flip question status to published.
grant update (status) on table core.questions to question_draft_writer;

create function api.publish_question(
  p_question_id uuid
)
returns table (
  question_id uuid,
  question_version_id uuid,
  version_no integer,
  version_status text,
  question_status text
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select private.current_user_id());
  v_is_admin boolean;
  v_is_teacher boolean;
  v_owner uuid;
  v_question_status text;
  v_version_id uuid;
  v_version_no integer;
  v_content text;
  v_option_count integer;
  v_key_count integer;
begin
  if v_uid is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;

  select exists (
    select 1
    from core.user_roles as ur
    join core.roles as r on r.id = ur.role_id
    where ur.user_id = v_uid and r.name = 'Admin'
  ) into v_is_admin;

  select exists (
    select 1
    from core.user_roles as ur
    join core.roles as r on r.id = ur.role_id
    where ur.user_id = v_uid and r.name = 'Teacher'
  ) into v_is_teacher;

  if not (v_is_admin or v_is_teacher) then
    raise exception 'teacher or admin role required' using errcode = '42501';
  end if;

  if p_question_id is null then
    raise exception 'question_id is required' using errcode = '22023';
  end if;

  select q.created_by, q.status
    into v_owner, v_question_status
  from core.questions as q
  where q.id = p_question_id
  for update;

  if not found then
    raise exception 'question not found' using errcode = 'P0002';
  end if;

  if not v_is_admin and v_owner is distinct from v_uid then
    raise exception 'cannot publish another teacher question' using errcode = '42501';
  end if;

  if v_question_status = 'archived' then
    raise exception 'archived questions cannot be published' using errcode = '55000';
  end if;

  select qv.id, qv.version_no, qv.content
    into v_version_id, v_version_no, v_content
  from core.question_versions as qv
  where qv.question_id = p_question_id
    and qv.version_status = 'draft'
  order by qv.version_no desc
  limit 1
  for update;

  if not found then
    raise exception 'no draft version to publish' using errcode = '55000';
  end if;

  if btrim(v_content) = '' then
    raise exception 'question content is required' using errcode = '55000';
  end if;

  -- Share-lock options belonging to this draft version in deterministic order
  -- (requires only SELECT privilege; parent question/version already FOR UPDATE).
  perform 1
  from core.question_options as qo
  where qo.question_version_id = v_version_id
  order by qo.id
  for share;

  select count(*)::integer
    into v_option_count
  from core.question_options as qo
  where qo.question_version_id = v_version_id;

  if v_option_count < 2 then
    raise exception 'question must have at least 2 options' using errcode = '55000';
  end if;

  -- Share-lock answer key rows for this version before verifying uniqueness and ownership.
  perform 1
  from private.question_answer_keys as ak
  where ak.question_version_id = v_version_id
  for share;

  select count(*)::integer
    into v_key_count
  from private.question_answer_keys as ak
  where ak.question_version_id = v_version_id;

  if v_key_count = 0 then
    raise exception 'question version is missing answer key' using errcode = '55000';
  end if;

  if v_key_count > 1 then
    raise exception 'question version must have exactly one answer key' using errcode = '55000';
  end if;

  -- Defense in depth alongside fk_question_answer_keys_version_option.
  perform 1
  from private.question_answer_keys as ak
  join core.question_options as qo
    on qo.question_version_id = ak.question_version_id
   and qo.id = ak.correct_option_id
  where ak.question_version_id = v_version_id;

  if not found then
    raise exception 'answer key option does not belong to this question version'
      using errcode = '55000';
  end if;

  -- Publish the locked draft version first so questions_sync_version_status is a no-op
  -- when transitioning core.questions from draft to published.
  update core.question_versions as qv
  set version_status = 'published'
  where qv.id = v_version_id;

  update core.questions as q
  set status = 'published',
      updated_at = now()
  where q.id = p_question_id;

  question_id := p_question_id;
  question_version_id := v_version_id;
  version_no := v_version_no;
  version_status := 'published';
  question_status := 'published';
  return next;
end;
$$;

revoke all on function api.publish_question(uuid)
  from public, anon, authenticated, service_role;
grant execute on function api.publish_question(uuid) to authenticated;

grant question_draft_writer to current_user with set true;
grant create on schema api to question_draft_writer;
alter function api.publish_question(uuid) owner to question_draft_writer;
revoke create on schema api from question_draft_writer;
revoke set option for question_draft_writer from current_user;
