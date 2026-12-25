-- T024.1 (🔒): Question version lifecycle, atomic version clone RPC, and
-- version listing RPC across `core` and `private` schemas per Word §31, §39.
-- Preserves published versions intact by spawning version_no + 1 as a draft.
-- Note: question_topics, question_tags, and question_resources do not exist yet
-- (planned in T026); extend api.create_question_version to clone them once added.

alter table core.question_versions
  add column version_status text not null default 'draft'
  check (version_status in ('draft', 'published', 'archived'));

update core.question_versions as qv
set version_status = q.status
from core.questions as q
where q.id = qv.question_id;

-- At most one active draft version may be open per question at any time.
create unique index uq_question_versions_one_draft
  on core.question_versions (question_id)
  where version_status = 'draft';

-- Keep existing T023.3 tests that flip core.questions.status directly in sync
-- with the latest draft/published version status.
create function private.sync_question_version_status()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_target_version_id uuid;
begin
  if new.status is not distinct from old.status then
    return new;
  end if;

  if new.status = 'published' then
    select qv.id
      into v_target_version_id
    from core.question_versions as qv
    where qv.question_id = new.id
      and qv.version_status = 'draft'
    order by qv.version_no desc
    limit 1;

    if v_target_version_id is not null then
      update core.question_versions
      set version_status = 'published'
      where id = v_target_version_id;
    end if;
  elsif new.status = 'archived' then
    update core.question_versions
    set version_status = 'archived'
    where question_id = new.id
      and version_status in ('draft', 'published');
  end if;

  return new;
end;
$$;

revoke all on function private.sync_question_version_status()
  from public, anon, authenticated, service_role;
grant execute on function private.sync_question_version_status()
  to question_draft_writer;

create trigger questions_sync_version_status
  after update of status on core.questions
  for each row execute function private.sync_question_version_status();

-- Expand minimal column grants for question_draft_writer to clone group_version_id
-- and manage version_status safely inside RPCs.
grant select (group_version_id, version_status),
  insert (group_version_id, version_status),
  update (version_status)
  on table core.question_versions to question_draft_writer;

-- Update api.save_question_draft so edits target the open draft version
-- (supporting V2 draft edits while leaving published V1 untouched).
create or replace function api.save_question_draft(
  p_subject_id uuid,
  p_content text,
  p_options text[],
  p_correct_option_index integer,
  p_question_id uuid default null,
  p_difficulty text default null,
  p_explanation text default null,
  p_hint text default null,
  p_estimated_seconds integer default null,
  p_scoring_rule_version text default 'v1'
)
returns table (
  question_id uuid,
  question_version_id uuid,
  version_no integer,
  status text
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select private.current_user_id());
  v_is_admin boolean;
  v_is_teacher boolean;
  v_question_id uuid;
  v_version_id uuid;
  v_version_no integer;
  v_status text;
  v_owner uuid;
  v_option_count integer;
  v_option_id uuid;
  v_correct_option_id uuid;
  v_idx integer;
  v_option_text text;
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

  if p_subject_id is null then
    raise exception 'subject_id is required' using errcode = '22023';
  end if;
  if p_content is null or btrim(p_content) = '' then
    raise exception 'question content is required' using errcode = '22023';
  end if;
  if p_options is null or array_ndims(p_options) is distinct from 1 then
    raise exception 'options must be a 1-D array' using errcode = '22023';
  end if;

  v_option_count := cardinality(p_options);
  if v_option_count < 2 or v_option_count > 8 then
    raise exception 'options must contain between 2 and 8 items' using errcode = '22023';
  end if;
  if p_correct_option_index is null
     or p_correct_option_index < 1
     or p_correct_option_index > v_option_count then
    raise exception 'correct_option_index out of range' using errcode = '22023';
  end if;

  if p_question_id is null then
    v_question_id := gen_random_uuid();
    v_version_id := gen_random_uuid();
    v_version_no := 1;
    v_status := 'draft';

    insert into core.questions (id, created_by, status)
    values (v_question_id, v_uid, 'draft');

    insert into core.question_versions (
      id, question_id, version_no, version_status, subject_id, content,
      difficulty, explanation, hint, estimated_seconds
    )
    values (
      v_version_id, v_question_id, v_version_no, 'draft', p_subject_id, btrim(p_content),
      p_difficulty, nullif(btrim(p_explanation), ''), nullif(btrim(p_hint), ''), p_estimated_seconds
    );
  else
    select q.id, q.created_by, q.status
      into v_question_id, v_owner, v_status
    from core.questions as q
    where q.id = p_question_id
    for update;

    if not found then
      raise exception 'question not found' using errcode = 'P0002';
    end if;
    if not v_is_admin and v_owner is distinct from v_uid then
      raise exception 'cannot edit another teacher question' using errcode = '42501';
    end if;
    if v_status = 'archived' then
      raise exception 'archived questions cannot be edited' using errcode = '55000';
    end if;

    select qv.id, qv.version_no
      into v_version_id, v_version_no
    from core.question_versions as qv
    where qv.question_id = v_question_id
      and qv.version_status = 'draft'
    order by qv.version_no desc
    limit 1
    for update;

    if not found then
      raise exception 'only draft questions can be edited directly' using errcode = '55000';
    end if;

    update core.question_versions as qv
    set subject_id = p_subject_id,
        content = btrim(p_content),
        difficulty = p_difficulty,
        explanation = nullif(btrim(p_explanation), ''),
        hint = nullif(btrim(p_hint), ''),
        estimated_seconds = p_estimated_seconds
    where qv.id = v_version_id;

    -- Remove answer key before options so the composite FK remains satisfied mid-step.
    delete from private.question_answer_keys as ak
    where ak.question_version_id = v_version_id;

    delete from core.question_options as qo
    where qo.question_version_id = v_version_id;

    update core.questions as q
    set updated_at = now()
    where q.id = v_question_id;
  end if;

  for v_idx in 1..v_option_count loop
    v_option_id := gen_random_uuid();
    v_option_text := p_options[v_idx];

    insert into core.question_options (id, question_version_id, content, sort_order)
    values (v_option_id, v_version_id, btrim(v_option_text), v_idx);

    if v_idx = p_correct_option_index then
      v_correct_option_id := v_option_id;
    end if;
  end loop;

  insert into private.question_answer_keys (
    question_version_id, correct_option_id, scoring_rule_version
  )
  values (
    v_version_id, v_correct_option_id, coalesce(nullif(btrim(p_scoring_rule_version), ''), 'v1')
  );

  question_id := v_question_id;
  question_version_id := v_version_id;
  version_no := v_version_no;
  status := v_status;
  return next;
end;
$$;

-- Spawn version_no + 1 as an editable draft from the latest published version,
-- cloning options and private answer key to brand-new IDs in one transaction.
create function api.create_question_version(
  p_question_id uuid
)
returns table (
  question_id uuid,
  question_version_id uuid,
  version_no integer,
  version_status text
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
  v_source core.question_versions%rowtype;
  v_source_key private.question_answer_keys%rowtype;
  v_next_version_no integer;
  v_new_version_id uuid;
  v_new_option_id uuid;
  v_new_correct_option_id uuid;
  v_opt record;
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

  select q.created_by
    into v_owner
  from core.questions as q
  where q.id = p_question_id
  for update;

  if not found then
    raise exception 'question not found' using errcode = 'P0002';
  end if;

  if not v_is_admin and v_owner is distinct from v_uid then
    raise exception 'cannot version another teacher question' using errcode = '42501';
  end if;

  if exists (
    select 1
    from core.question_versions as qv
    where qv.question_id = p_question_id
      and qv.version_status = 'draft'
  ) then
    raise exception 'a draft version already exists for this question' using errcode = '55000';
  end if;

  select qv.*
    into v_source
  from core.question_versions as qv
  where qv.question_id = p_question_id
    and qv.version_status = 'published'
  order by qv.version_no desc
  limit 1;

  if not found then
    raise exception 'only published questions can spawn a new draft version' using errcode = '55000';
  end if;

  select ak.*
    into v_source_key
  from private.question_answer_keys as ak
  where ak.question_version_id = v_source.id;

  if not found then
    raise exception 'source version is missing answer key' using errcode = '55000';
  end if;

  select max(qv.version_no) + 1
    into v_next_version_no
  from core.question_versions as qv
  where qv.question_id = p_question_id;

  v_new_version_id := gen_random_uuid();

  insert into core.question_versions (
    id, question_id, version_no, version_status, subject_id, group_version_id,
    content, difficulty, explanation, hint, estimated_seconds
  )
  values (
    v_new_version_id,
    p_question_id,
    v_next_version_no,
    'draft',
    v_source.subject_id,
    v_source.group_version_id,
    v_source.content,
    v_source.difficulty,
    v_source.explanation,
    v_source.hint,
    v_source.estimated_seconds
  );

  for v_opt in
    select qo.id, qo.content, qo.sort_order
    from core.question_options as qo
    where qo.question_version_id = v_source.id
    order by qo.sort_order, qo.id
  loop
    v_new_option_id := gen_random_uuid();
    insert into core.question_options (id, question_version_id, content, sort_order)
    values (v_new_option_id, v_new_version_id, v_opt.content, v_opt.sort_order);

    if v_opt.id = v_source_key.correct_option_id then
      v_new_correct_option_id := v_new_option_id;
    end if;
  end loop;

  if v_new_correct_option_id is null then
    raise exception 'source answer key does not match any option' using errcode = '55000';
  end if;

  insert into private.question_answer_keys (
    question_version_id, correct_option_id, scoring_rule_version
  )
  values (
    v_new_version_id, v_new_correct_option_id, v_source_key.scoring_rule_version
  );

  update core.questions
  set updated_at = now()
  where id = p_question_id;

  question_id := p_question_id;
  question_version_id := v_new_version_id;
  version_no := v_next_version_no;
  version_status := 'draft';
  return next;
end;
$$;

-- List every version of one question (newest first) for Admin or owner Teacher.
create function api.list_question_versions(
  p_question_id uuid
)
returns table (
  question_version_id uuid,
  version_no integer,
  version_status text,
  subject_id uuid,
  content text,
  difficulty text,
  explanation text,
  hint text,
  estimated_seconds integer,
  created_at timestamptz,
  options jsonb,
  correct_option_index integer
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select private.current_user_id());
  v_is_admin boolean;
  v_is_teacher boolean;
  v_owner uuid;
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

  select q.created_by
    into v_owner
  from core.questions as q
  where q.id = p_question_id;

  if not found then
    raise exception 'question not found' using errcode = 'P0002';
  end if;

  if not v_is_admin and v_owner is distinct from v_uid then
    raise exception 'cannot view another teacher question versions' using errcode = '42501';
  end if;

  return query
  select
    qv.id,
    qv.version_no,
    qv.version_status,
    qv.subject_id,
    qv.content,
    qv.difficulty,
    qv.explanation,
    qv.hint,
    qv.estimated_seconds,
    qv.created_at,
    coalesce(opt.options, '[]'::jsonb),
    opt.correct_idx
  from core.question_versions as qv
  left join private.question_answer_keys as ak on ak.question_version_id = qv.id
  left join lateral (
    select
      jsonb_agg(
        jsonb_build_object(
          'id', ranked.id,
          'content', ranked.content,
          'sortOrder', ranked.sort_order
        )
        order by ranked.idx
      ) as options,
      max(ranked.idx) filter (where ranked.id = ak.correct_option_id)::integer as correct_idx
    from (
      select
        qo.id,
        qo.content,
        qo.sort_order,
        row_number() over (order by qo.sort_order, qo.id)::integer as idx
      from core.question_options as qo
      where qo.question_version_id = qv.id
    ) as ranked
  ) as opt on true
  where qv.question_id = p_question_id
  order by qv.version_no desc;
end;
$$;

revoke all on function api.create_question_version(uuid)
  from public, anon, authenticated, service_role;
revoke all on function api.list_question_versions(uuid)
  from public, anon, authenticated, service_role;

grant execute on function api.create_question_version(uuid) to authenticated;
grant execute on function api.list_question_versions(uuid) to authenticated;

grant question_draft_writer to current_user with set true;
grant create on schema api to question_draft_writer;
alter function api.create_question_version(uuid) owner to question_draft_writer;
alter function api.list_question_versions(uuid) owner to question_draft_writer;
revoke create on schema api from question_draft_writer;
revoke set option for question_draft_writer from current_user;
