-- T023.3: Atomic RPC for saving a question draft across `core` and `private`
-- schemas in a single transaction, plus Teacher/Admin authoring list RPC.
-- Keeps direct table privileges completely revoked from anon, authenticated,
-- and service_role via a minimal-privilege NOLOGIN owner role.

create role question_draft_writer nologin noinherit;

-- Minimal schema usage (no grants on `auth`; JWT subject is read via private.current_user_id()).
grant usage on schema core, private to question_draft_writer;

create function private.current_user_id()
returns uuid
language sql
stable
set search_path = ''
as $$
  select nullif(
    coalesce(
      nullif(pg_catalog.current_setting('request.jwt.claim.sub', true), ''),
      (nullif(pg_catalog.current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')
    ),
    ''
  )::uuid;
$$;

revoke all on function private.current_user_id() from public, anon, authenticated, service_role;
grant execute on function private.current_user_id() to question_draft_writer;

-- Keep trigger behavior identical while avoiding runtime auth schema lookup under question_draft_writer.
create or replace function private.touch_question()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.created_by := coalesce(private.current_user_id(), new.created_by);
    new.created_at := now();
    new.updated_at := now();
    return new;
  end if;
  if new.created_by is distinct from old.created_by then
    raise exception 'question author cannot change' using errcode = '42501';
  end if;
  new.created_at := old.created_at;
  new.updated_at := now();
  return new;
end;
$$;

revoke all on function private.touch_question() from public, anon, authenticated, service_role;
grant execute on function private.touch_question() to question_draft_writer;
grant execute on function private.touch_question_answer_key() to question_draft_writer;

grant select (id, name) on table core.roles to question_draft_writer;
grant select (user_id, role_id) on table core.user_roles to question_draft_writer;
grant select (id) on table core.subjects to question_draft_writer;
grant select (id, created_by, status, created_at, updated_at),
  insert (id, created_by, status),
  update (updated_at)
  on table core.questions to question_draft_writer;
grant select (id, question_id, version_no, subject_id, content, difficulty, explanation, hint, estimated_seconds, created_at),
  insert (id, question_id, version_no, subject_id, content, difficulty, explanation, hint, estimated_seconds),
  update (subject_id, content, difficulty, explanation, hint, estimated_seconds)
  on table core.question_versions to question_draft_writer;
grant select (id, question_version_id, content, sort_order),
  insert (id, question_version_id, content, sort_order),
  delete
  on table core.question_options to question_draft_writer;
grant select (question_version_id, correct_option_id, scoring_rule_version, created_at, updated_at),
  insert (question_version_id, correct_option_id, scoring_rule_version),
  update (correct_option_id, scoring_rule_version),
  delete
  on table private.question_answer_keys to question_draft_writer;

-- Scoped RLS policies for the RPC owner role only. Authorization (Admin vs
-- Teacher ownership and draft-only edits) is enforced inside the RPCs below.
create policy question_draft_writer_roles_read on core.roles
  for select to question_draft_writer using (true);
create policy question_draft_writer_own_user_roles_read on core.user_roles
  for select to question_draft_writer using (user_id = (select private.current_user_id()));
create policy question_draft_writer_subjects_read on core.subjects
  for select to question_draft_writer using (true);
create policy question_draft_writer_questions_all on core.questions
  for all to question_draft_writer using (true) with check (true);
create policy question_draft_writer_versions_all on core.question_versions
  for all to question_draft_writer using (true) with check (true);
create policy question_draft_writer_options_all on core.question_options
  for all to question_draft_writer using (true) with check (true);
create policy question_draft_writer_answer_keys_all on private.question_answer_keys
  for all to question_draft_writer using (true) with check (true);

create function api.save_question_draft(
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
      id, question_id, version_no, subject_id, content,
      difficulty, explanation, hint, estimated_seconds
    )
    values (
      v_version_id, v_question_id, v_version_no, p_subject_id, btrim(p_content),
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
    if v_status <> 'draft' then
      raise exception 'only draft questions can be edited directly' using errcode = '55000';
    end if;

    select qv.id, qv.version_no
      into v_version_id, v_version_no
    from core.question_versions as qv
    where qv.question_id = v_question_id
    order by qv.version_no desc
    limit 1
    for update;

    if not found then
      v_version_id := gen_random_uuid();
      v_version_no := 1;
      insert into core.question_versions (
        id, question_id, version_no, subject_id, content,
        difficulty, explanation, hint, estimated_seconds
      )
      values (
        v_version_id, v_question_id, v_version_no, p_subject_id, btrim(p_content),
        p_difficulty, nullif(btrim(p_explanation), ''), nullif(btrim(p_hint), ''), p_estimated_seconds
      );
    else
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
    end if;

    update core.questions as q
    set updated_at = now()
    where q.id = v_question_id;
  end if;

  -- Insert options one by one; any CHECK/NOT NULL violation (e.g. blank option)
  -- rolls back the entire transaction including core.questions/versions/answer key.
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

create function api.list_authoring_questions()
returns table (
  question_id uuid,
  question_version_id uuid,
  version_no integer,
  subject_id uuid,
  content text,
  difficulty text,
  explanation text,
  hint text,
  estimated_seconds integer,
  status text,
  created_by uuid,
  created_at timestamptz,
  updated_at timestamptz,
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

  return query
  with latest_versions as (
    select distinct on (qv.question_id)
      qv.id,
      qv.question_id,
      qv.version_no,
      qv.subject_id,
      qv.content,
      qv.difficulty,
      qv.explanation,
      qv.hint,
      qv.estimated_seconds
    from core.question_versions as qv
    order by qv.question_id, qv.version_no desc
  )
  select
    q.id,
    lv.id,
    lv.version_no,
    lv.subject_id,
    lv.content,
    lv.difficulty,
    lv.explanation,
    lv.hint,
    lv.estimated_seconds,
    q.status,
    q.created_by,
    q.created_at,
    q.updated_at,
    coalesce(opt.options, '[]'::jsonb),
    opt.correct_idx
  from core.questions as q
  join latest_versions as lv on lv.question_id = q.id
  left join private.question_answer_keys as ak on ak.question_version_id = lv.id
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
      where qo.question_version_id = lv.id
    ) as ranked
  ) as opt on true
  where v_is_admin or q.created_by = v_uid
  order by q.updated_at desc, q.id asc;
end;
$$;

revoke all on function api.save_question_draft(
  uuid, text, text[], integer, uuid, text, text, text, integer, text
) from public, anon, authenticated, service_role;
revoke all on function api.list_authoring_questions()
  from public, anon, authenticated, service_role;

grant execute on function api.save_question_draft(
  uuid, text, text[], integer, uuid, text, text, text, integer, text
) to authenticated;
grant execute on function api.list_authoring_questions()
  to authenticated;

-- Hand ownership to the minimal-privilege writer role.
grant question_draft_writer to current_user with set true;
grant create on schema api to question_draft_writer;
alter function api.save_question_draft(
  uuid, text, text[], integer, uuid, text, text, text, integer, text
) owner to question_draft_writer;
alter function api.list_authoring_questions() owner to question_draft_writer;
revoke create on schema api from question_draft_writer;
revoke set option for question_draft_writer from current_user;
