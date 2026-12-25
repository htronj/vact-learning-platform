-- T029.2 (🔒): Validate topic weights (SUM(weight) = 1.0000, exactly one primary
-- topic, all topics match question subject) and scoring_rule_version inside
-- `api.publish_question` in a single atomic transaction. Also clone
-- `core.question_topics` inside `api.create_question_version` so spawned draft
-- versions preserve topic weight distribution.
-- Least-privilege: `question_draft_writer` receives only SELECT/INSERT on
-- `core.question_topics` and SELECT on `core.topics` (no UPDATE or DELETE).

grant select (question_version_id, topic_id, weight, is_primary),
  insert (question_version_id, topic_id, weight, is_primary)
  on table core.question_topics to question_draft_writer;

grant select (id, subject_id)
  on table core.topics to question_draft_writer;

create policy question_draft_writer_question_topics_read on core.question_topics
  for select to question_draft_writer using (true);
create policy question_draft_writer_question_topics_insert on core.question_topics
  for insert to question_draft_writer with check (true);
create policy question_draft_writer_topics_read on core.topics
  for select to question_draft_writer using (true);

-- Extend api.publish_question to enforce exact topic weight sums and valid scoring rules.
create or replace function api.publish_question(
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
  v_subject_id uuid;
  v_content text;
  v_option_count integer;
  v_key_count integer;
  v_scoring_rule_version text;
  v_topic_count integer;
  v_primary_count integer;
  v_weight_sum numeric;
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

  select qv.id, qv.version_no, qv.subject_id, qv.content
    into v_version_id, v_version_no, v_subject_id, v_content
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

  -- Parent question and draft version are already locked FOR UPDATE, serializing
  -- RPC mutations without granting UPDATE privilege on child tables.
  select count(*)::integer
    into v_option_count
  from core.question_options as qo
  where qo.question_version_id = v_version_id;

  if v_option_count < 2 then
    raise exception 'question must have at least 2 options' using errcode = '55000';
  end if;

  select count(*)::integer, min(ak.scoring_rule_version)
    into v_key_count, v_scoring_rule_version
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

  -- Extend this allowlist when additional rubric/scoring rule versions are approved.
  if v_scoring_rule_version is null or v_scoring_rule_version not in ('v1') then
    raise exception 'invalid scoring rule version' using errcode = '55000';
  end if;

  select
    count(*)::integer,
    count(*) filter (where qt.is_primary = true)::integer,
    coalesce(sum(qt.weight), 0::numeric)
    into v_topic_count, v_primary_count, v_weight_sum
  from core.question_topics as qt
  where qt.question_version_id = v_version_id;

  if v_topic_count = 0 then
    raise exception 'question version must have at least one topic' using errcode = '55000';
  end if;

  if v_primary_count <> 1 then
    raise exception 'question version must have exactly one primary topic' using errcode = '55000';
  end if;

  if v_weight_sum <> 1.0000::numeric then
    raise exception 'question topic weights must sum to 1' using errcode = '55000';
  end if;

  if exists (
    select 1
    from core.question_topics as qt
    join core.topics as t on t.id = qt.topic_id
    where qt.question_version_id = v_version_id
      and t.subject_id is distinct from v_subject_id
  ) then
    raise exception 'question topic must belong to question subject' using errcode = '55000';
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

-- Extend api.create_question_version to clone core.question_topics alongside
-- options and private answer key so new draft versions keep topic weights.
create or replace function api.create_question_version(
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

  insert into core.question_topics (
    question_version_id, topic_id, weight, is_primary
  )
  select
    v_new_version_id, qt.topic_id, qt.weight, qt.is_primary
  from core.question_topics as qt
  where qt.question_version_id = v_source.id;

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
