-- T039.2 (🔒): Release-policy columns on `core.exam_versions`,
-- score-release gating on `api.list_my_attempts`, dedicated read-only role
-- `attempt_reviewer`, and `api.get_attempt_review(uuid)` enforcing T001.5:
--   - Rejects non-finalized attempts (`55000 'attempt not finalized'`).
--   - Physically omits score fields before `score_release_at`.
--   - Physically omits answer key, correctness, awarded_points, explanation,
--     and hint fields from every question before `feedback_release_at`.
--   - Keeps `attempt_payload_reader`, `attempt_answer_writer`, and
--     `attempt_history_reader` completely isolated from keys/explanations/hints.

alter table core.exam_versions
  add column score_release_at timestamptz,
  add column feedback_release_at timestamptz,
  add constraint ck_exam_versions_release_order check (
    score_release_at is null
    or feedback_release_at is null
    or feedback_release_at >= score_release_at
  );

-- Update api.list_my_attempts so history also respects score_release_at.
grant select (score_release_at) on table core.exam_versions to attempt_history_reader;

create or replace function api.list_my_attempts(
  p_limit integer default 20,
  p_offset integer default 0,
  p_status text default null,
  p_mode text default null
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
  v_now timestamptz := pg_catalog.clock_timestamp();
  v_total bigint;
  v_items jsonb;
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

  if p_limit is null or p_limit < 1 or p_limit > 50 then
    raise exception 'limit must be between 1 and 50' using errcode = '22023';
  end if;

  if p_offset is null or p_offset < 0 then
    raise exception 'offset must be non-negative' using errcode = '22023';
  end if;

  if p_status is not null
     and p_status not in ('IN_PROGRESS', 'SUBMITTED', 'EXPIRED', 'GRADED') then
    raise exception 'invalid status filter' using errcode = '22023';
  end if;

  if p_mode is not null
     and p_mode not in (
       'EXAM',
       'TOPIC_PRACTICE',
       'CUSTOM_PRACTICE',
       'WEAK_TOPIC',
       'MISTAKE_REVIEW',
       'DIAGNOSTIC'
     ) then
    raise exception 'invalid mode filter' using errcode = '22023';
  end if;

  select count(*)
  into v_total
  from core.attempts as a
  where a.user_id = v_uid
    and (p_status is null or a.status = p_status)
    and (p_mode is null or a.mode = p_mode);

  select coalesce(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'attempt_id', paged.attempt_id,
        'exam_id', paged.exam_id,
        'exam_title', paged.exam_title,
        'exam_version_id', paged.exam_version_id,
        'mode', paged.mode,
        'status', paged.status,
        'started_at', paged.started_at,
        'expires_at', paged.expires_at,
        'submitted_at', paged.submitted_at,
        'finalized_at', paged.finalized_at,
        'question_count', paged.question_count,
        'raw_score', case when paged.is_scored then paged.raw_score else null end,
        'max_score', paged.max_score,
        'correct_count', case when paged.is_scored then paged.correct_count else null end,
        'wrong_count', case when paged.is_scored then paged.wrong_count else null end,
        'blank_count', case when paged.is_scored then paged.blank_count else null end,
        'revision', paged.revision
      )
      order by paged.sort_ts desc, paged.started_at desc, paged.attempt_id desc
    ),
    '[]'::jsonb
  )
  into v_items
  from (
    select
      a.id as attempt_id,
      ev.exam_id,
      e.title as exam_title,
      a.exam_version_id,
      a.mode,
      a.status,
      a.started_at,
      a.expires_at,
      a.submitted_at,
      a.finalized_at,
      a.raw_score,
      a.max_score,
      a.revision,
      (
        a.status in ('EXPIRED', 'GRADED')
        and a.raw_score is not null
        and (ev.score_release_at is null or v_now >= ev.score_release_at)
      ) as is_scored,
      coalesce(a.submitted_at, a.started_at) as sort_ts,
      coalesce(stats.question_count, 0)::integer as question_count,
      coalesce(stats.correct_count, 0)::integer as correct_count,
      coalesce(stats.wrong_count, 0)::integer as wrong_count,
      coalesce(stats.blank_count, 0)::integer as blank_count
    from core.attempts as a
    left join core.exam_versions as ev on ev.id = a.exam_version_id
    left join core.exams as e on e.id = ev.exam_id
    left join lateral (
      select
        count(*)::integer as question_count,
        count(*) filter (where aa.is_correct is true)::integer as correct_count,
        count(*) filter (where aa.selected_option_id is not null and aa.is_correct is false)::integer as wrong_count,
        count(*) filter (where aa.selected_option_id is null)::integer as blank_count
      from core.attempt_questions as aq
      left join core.attempt_answers as aa
        on aa.attempt_question_id = aq.id
      where aq.attempt_id = a.id
    ) as stats on true
    where a.user_id = v_uid
      and (p_status is null or a.status = p_status)
      and (p_mode is null or a.mode = p_mode)
    order by coalesce(a.submitted_at, a.started_at) desc, a.started_at desc, a.id desc
    limit p_limit
    offset p_offset
  ) as paged;

  return pg_catalog.jsonb_build_object(
    'items', v_items,
    'total', v_total::integer,
    'limit', p_limit,
    'offset', p_offset
  );
end;
$$;

-- Dedicated least-privilege read-only role for Review Mode.
create role attempt_reviewer nologin noinherit;

grant usage on schema core, private to attempt_reviewer;
grant execute on function private.current_user_id() to attempt_reviewer;

grant select (id, name) on table core.roles to attempt_reviewer;
grant select (user_id, role_id) on table core.user_roles to attempt_reviewer;
grant select (
  id,
  user_id,
  exam_version_id,
  mode,
  status,
  started_at,
  expires_at,
  submitted_at,
  finalized_at,
  raw_score,
  max_score,
  revision
) on table core.attempts to attempt_reviewer;
grant select (id, exam_id, score_release_at, feedback_release_at)
  on table core.exam_versions to attempt_reviewer;
grant select (id, title) on table core.exams to attempt_reviewer;
grant select (id, attempt_id, question_version_id, sort_order, points, option_order)
  on table core.attempt_questions to attempt_reviewer;
grant select (
  attempt_question_id,
  selected_option_id,
  is_correct,
  awarded_points,
  is_marked,
  time_spent_seconds,
  answered_at
) on table core.attempt_answers to attempt_reviewer;
grant select (
  id,
  subject_id,
  group_version_id,
  content,
  difficulty,
  estimated_seconds,
  explanation,
  hint
) on table core.question_versions to attempt_reviewer;
grant select (id, question_version_id, content)
  on table core.question_options to attempt_reviewer;
grant select (id, title, content)
  on table core.question_group_versions to attempt_reviewer;
grant select (id, code, name)
  on table core.subjects to attempt_reviewer;
grant select (question_version_id, correct_option_id)
  on table private.question_answer_keys to attempt_reviewer;

create policy attempt_reviewer_roles_read on core.roles
  for select to attempt_reviewer using (true);
create policy attempt_reviewer_user_roles_read on core.user_roles
  for select to attempt_reviewer
  using (user_id = (select private.current_user_id()));
create policy attempt_reviewer_attempts_read on core.attempts
  for select to attempt_reviewer
  using (user_id = (select private.current_user_id()));
create policy attempt_reviewer_exam_versions_read on core.exam_versions
  for select to attempt_reviewer using (true);
create policy attempt_reviewer_exams_read on core.exams
  for select to attempt_reviewer using (true);
create policy attempt_reviewer_subjects_read on core.subjects
  for select to attempt_reviewer using (true);
create policy attempt_reviewer_question_versions_read on core.question_versions
  for select to attempt_reviewer using (true);
create policy attempt_reviewer_question_options_read on core.question_options
  for select to attempt_reviewer using (true);
create policy attempt_reviewer_question_group_versions_read on core.question_group_versions
  for select to attempt_reviewer using (true);
create policy attempt_reviewer_question_answer_keys_read on private.question_answer_keys
  for select to attempt_reviewer using (true);
create policy attempt_reviewer_attempt_questions_read on core.attempt_questions
  for select to attempt_reviewer
  using (
    exists (
      select 1
      from core.attempts as a
      where a.id = attempt_id
        and a.user_id = (select private.current_user_id())
    )
  );
create policy attempt_reviewer_attempt_answers_read on core.attempt_answers
  for select to attempt_reviewer
  using (
    exists (
      select 1
      from core.attempt_questions as aq
      join core.attempts as a on a.id = aq.attempt_id
      where aq.id = attempt_question_id
        and a.user_id = (select private.current_user_id())
    )
  );

create function api.get_attempt_review(
  p_attempt_id uuid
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
  v_now timestamptz := pg_catalog.clock_timestamp();
  v_attempt record;
  v_score_released boolean;
  v_feedback_released boolean;
  v_correct_count integer;
  v_wrong_count integer;
  v_blank_count integer;
  v_questions jsonb;
  v_payload jsonb;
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

  if p_attempt_id is null then
    raise exception 'attempt_id is required' using errcode = '22023';
  end if;

  -- Owner-scoped lookup; uniform P0002 prevents cross-user enumeration.
  select
    a.id,
    ev.exam_id,
    e.title as exam_title,
    a.exam_version_id,
    a.mode,
    a.status,
    a.started_at,
    a.expires_at,
    a.submitted_at,
    a.finalized_at,
    a.raw_score,
    a.max_score,
    a.revision,
    ev.score_release_at,
    ev.feedback_release_at
  into v_attempt
  from core.attempts as a
  left join core.exam_versions as ev on ev.id = a.exam_version_id
  left join core.exams as e on e.id = ev.exam_id
  where a.id = p_attempt_id
    and a.user_id = v_uid;

  if not found then
    raise exception 'attempt not found' using errcode = 'P0002';
  end if;

  if v_attempt.status not in ('EXPIRED', 'GRADED')
     or v_attempt.raw_score is null then
    raise exception 'attempt not finalized' using errcode = '55000';
  end if;

  v_score_released := (
    v_attempt.score_release_at is null
    or v_now >= v_attempt.score_release_at
  );
  v_feedback_released := v_score_released and (
    v_attempt.feedback_release_at is null
    or v_now >= v_attempt.feedback_release_at
  );

  select
    coalesce(
      pg_catalog.jsonb_agg(
        (
          pg_catalog.jsonb_build_object(
            'attempt_question_id', aq.id,
            'sort_order', aq.sort_order,
            'points', aq.points,
            'subject_code', s.code,
            'subject_name', s.name,
            'content', qv.content,
            'difficulty', qv.difficulty,
            'estimated_seconds', qv.estimated_seconds,
            'group_version_id', qv.group_version_id,
            'group_title', gv.title,
            'group_content', gv.content,
            'options', coalesce((
              select pg_catalog.jsonb_agg(
                pg_catalog.jsonb_build_object(
                  'id', qo.id,
                  'content', qo.content
                )
                order by ord.pos asc
              )
              from pg_catalog.unnest(aq.option_order) with ordinality as ord(opt_id, pos)
              join core.question_options as qo
                on qo.id = ord.opt_id
               and qo.question_version_id = aq.question_version_id
            ), '[]'::jsonb),
            'selected_option_id', aa.selected_option_id,
            'is_marked', coalesce(aa.is_marked, false),
            'time_spent_seconds', coalesce(aa.time_spent_seconds, 0),
            'answered_at', aa.answered_at
          )
          || case
            when v_feedback_released then
              pg_catalog.jsonb_build_object(
                'correct_option_id', qak.correct_option_id,
                'is_correct', coalesce(aa.is_correct, false),
                'awarded_points', coalesce(aa.awarded_points, 0::numeric(6, 2)),
                'explanation', qv.explanation,
                'hint', qv.hint
              )
            else '{}'::jsonb
          end
        )
        order by aq.sort_order asc
      ),
      '[]'::jsonb
    )
  into v_questions
  from core.attempt_questions as aq
  join core.question_versions as qv on qv.id = aq.question_version_id
  join core.subjects as s on s.id = qv.subject_id
  left join core.question_group_versions as gv on gv.id = qv.group_version_id
  left join core.attempt_answers as aa on aa.attempt_question_id = aq.id
  left join private.question_answer_keys as qak
    on qak.question_version_id = aq.question_version_id
   and v_feedback_released
  where aq.attempt_id = v_attempt.id;

  v_payload := pg_catalog.jsonb_build_object(
    'attempt_id', v_attempt.id,
    'exam_id', v_attempt.exam_id,
    'exam_title', v_attempt.exam_title,
    'exam_version_id', v_attempt.exam_version_id,
    'mode', v_attempt.mode,
    'status', v_attempt.status,
    'started_at', v_attempt.started_at,
    'expires_at', v_attempt.expires_at,
    'submitted_at', v_attempt.submitted_at,
    'finalized_at', v_attempt.finalized_at,
    'server_now', v_now,
    'max_score', v_attempt.max_score,
    'question_count', pg_catalog.jsonb_array_length(v_questions),
    'score_released', v_score_released,
    'feedback_released', v_feedback_released,
    'score_release_at', v_attempt.score_release_at,
    'feedback_release_at', v_attempt.feedback_release_at,
    'revision', v_attempt.revision,
    'questions', v_questions
  );

  if v_score_released then
    select
      count(*) filter (where aa.is_correct is true)::integer,
      count(*) filter (where aa.selected_option_id is not null and aa.is_correct is false)::integer,
      count(*) filter (where aa.selected_option_id is null)::integer
    into v_correct_count, v_wrong_count, v_blank_count
    from core.attempt_questions as aq
    left join core.attempt_answers as aa
      on aa.attempt_question_id = aq.id
    where aq.attempt_id = v_attempt.id;

    v_payload := v_payload || pg_catalog.jsonb_build_object(
      'raw_score', v_attempt.raw_score,
      'correct_count', v_correct_count,
      'wrong_count', v_wrong_count,
      'blank_count', v_blank_count
    );
  end if;

  return v_payload;
end;
$$;

revoke all on function api.get_attempt_review(uuid)
  from public, anon, authenticated, service_role;
grant execute on function api.get_attempt_review(uuid)
  to authenticated;

grant attempt_reviewer to current_user with set true;
grant create on schema api to attempt_reviewer;
alter function api.get_attempt_review(uuid) owner to attempt_reviewer;
revoke create on schema api from attempt_reviewer;
revoke set option for attempt_reviewer from current_user;

-- Close score_release_at bypass on api.submit_attempt while preserving the
-- existing 12-column return signature and internal full-score persistence.
grant select (exam_version_id) on table core.attempts to attempt_grader;
grant select (id, score_release_at) on table core.exam_versions to attempt_grader;
create policy attempt_grader_exam_versions_read on core.exam_versions
  for select to attempt_grader using (true);

create or replace function api.submit_attempt(
  p_attempt_id uuid,
  p_mutation_id text default null,
  p_payload_hash text default null
)
returns table (
  attempt_id uuid,
  status text,
  raw_score numeric(8, 2),
  max_score numeric(8, 2),
  correct_count integer,
  wrong_count integer,
  blank_count integer,
  submitted_at timestamptz,
  finalized_at timestamptz,
  server_now timestamptz,
  revision integer,
  is_replay boolean
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select private.current_user_id());
  v_has_role boolean;
  v_attempt record;
  v_existing record;
  v_prior_receipt record;
  v_now timestamptz;
  v_score_released boolean;
  v_question_count integer;
  v_missing_keys integer;
  v_invalid_options integer;
  v_max_score numeric(8, 2);
  v_raw_score numeric(8, 2);
  v_correct_count integer;
  v_wrong_count integer;
  v_blank_count integer;
  v_target_status text;
  v_submitted_at timestamptz;
  v_finalized_at timestamptz;
  v_new_revision integer;
  v_result jsonb;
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

  if p_attempt_id is null then
    raise exception 'attempt_id is required' using errcode = '22023';
  end if;

  if (p_mutation_id is null) <> (p_payload_hash is null) then
    raise exception 'mutation_id and payload_hash must be paired' using errcode = '22023';
  end if;

  if p_mutation_id is not null then
    if btrim(p_mutation_id) = '' or length(p_mutation_id) > 128 then
      raise exception 'invalid mutation_id' using errcode = '22023';
    end if;
    if p_payload_hash !~ '^[0-9a-f]{64}$' then
      raise exception 'invalid payload_hash' using errcode = '22023';
    end if;
  end if;

  select
    a.id,
    a.user_id,
    a.status,
    a.expires_at,
    a.submitted_at,
    a.finalized_at,
    a.raw_score,
    a.max_score,
    a.revision,
    ev.score_release_at
  into v_attempt
  from core.attempts as a
  left join core.exam_versions as ev on ev.id = a.exam_version_id
  where a.id = p_attempt_id
    and a.user_id = v_uid
  for update of a;

  if not found then
    raise exception 'attempt not found' using errcode = 'P0002';
  end if;

  v_now := pg_catalog.clock_timestamp();
  v_score_released := (
    v_attempt.score_release_at is null
    or v_now >= v_attempt.score_release_at
  );

  -- Idempotent SUBMIT mutation replay check strictly after acquiring row lock.
  if p_mutation_id is not null then
    select m.payload_hash, m.result
    into v_existing
    from core.attempt_mutations as m
    where m.attempt_id = v_attempt.id
      and m.operation = 'SUBMIT'
      and m.mutation_id = p_mutation_id;

    if found then
      if v_existing.payload_hash is distinct from p_payload_hash then
        raise exception 'mutation payload conflict' using errcode = '55000';
      end if;

      attempt_id := v_attempt.id;
      status := v_existing.result->>'status';
      raw_score := case when v_score_released then (v_existing.result->>'raw_score')::numeric(8, 2) else null end;
      max_score := (v_existing.result->>'max_score')::numeric(8, 2);
      correct_count := case when v_score_released then (v_existing.result->>'correct_count')::integer else null end;
      wrong_count := case when v_score_released then (v_existing.result->>'wrong_count')::integer else null end;
      blank_count := case when v_score_released then (v_existing.result->>'blank_count')::integer else null end;
      submitted_at := (v_existing.result->>'submitted_at')::timestamptz;
      finalized_at := (v_existing.result->>'finalized_at')::timestamptz;
      server_now := v_now;
      revision := (v_existing.result->>'revision')::integer;
      is_replay := true;
      return next;
      return;
    end if;
  end if;

  -- Already-finalized (GRADED or already-scored EXPIRED) attempt: replay frozen result.
  if v_attempt.status = 'GRADED'
     or (v_attempt.status = 'EXPIRED' and v_attempt.raw_score is not null) then
    select m.result
    into v_prior_receipt
    from core.attempt_mutations as m
    where m.attempt_id = v_attempt.id
      and m.operation = 'SUBMIT'
    order by m.created_at asc, m.mutation_id asc
    limit 1;

    if found then
      v_correct_count := (v_prior_receipt.result->>'correct_count')::integer;
      v_wrong_count := (v_prior_receipt.result->>'wrong_count')::integer;
      v_blank_count := (v_prior_receipt.result->>'blank_count')::integer;
    else
      select
        count(*) filter (where aa.is_correct is true)::integer,
        count(*) filter (where aa.selected_option_id is not null and aa.is_correct is false)::integer,
        count(*) filter (where aa.selected_option_id is null)::integer
      into v_correct_count, v_wrong_count, v_blank_count
      from core.attempt_questions as aq
      left join core.attempt_answers as aa
        on aa.attempt_question_id = aq.id
      where aq.attempt_id = v_attempt.id;
    end if;

    v_submitted_at := coalesce(v_attempt.submitted_at, v_attempt.finalized_at);
    v_result := pg_catalog.jsonb_build_object(
      'status', v_attempt.status,
      'raw_score', v_attempt.raw_score,
      'max_score', v_attempt.max_score,
      'correct_count', v_correct_count,
      'wrong_count', v_wrong_count,
      'blank_count', v_blank_count,
      'submitted_at', v_submitted_at,
      'finalized_at', v_attempt.finalized_at,
      'revision', v_attempt.revision
    );

    if p_mutation_id is not null then
      insert into core.attempt_mutations (
        attempt_id,
        operation,
        mutation_id,
        payload_hash,
        result
      )
      values (
        v_attempt.id,
        'SUBMIT',
        p_mutation_id,
        p_payload_hash,
        v_result
      );
    end if;

    attempt_id := v_attempt.id;
    status := v_attempt.status;
    raw_score := case when v_score_released then v_attempt.raw_score else null end;
    max_score := v_attempt.max_score;
    correct_count := case when v_score_released then v_correct_count else null end;
    wrong_count := case when v_score_released then v_wrong_count else null end;
    blank_count := case when v_score_released then v_blank_count else null end;
    submitted_at := v_submitted_at;
    finalized_at := v_attempt.finalized_at;
    server_now := v_now;
    revision := v_attempt.revision;
    is_replay := true;
    return next;
    return;
  end if;

  -- Fail closed on empty snapshots, missing private keys, or corrupt options.
  select
    count(*)::integer,
    count(*) filter (where qak.question_version_id is null)::integer,
    count(*) filter (where aa.selected_option_id is not null and qo.id is null)::integer
  into
    v_question_count,
    v_missing_keys,
    v_invalid_options
  from core.attempt_questions as aq
  left join core.attempt_answers as aa
    on aa.attempt_question_id = aq.id
  left join core.question_options as qo
    on qo.id = aa.selected_option_id
   and qo.question_version_id = aq.question_version_id
  left join private.question_answer_keys as qak
    on qak.question_version_id = aq.question_version_id
  where aq.attempt_id = v_attempt.id;

  if v_question_count = 0 then
    raise exception 'attempt has no questions' using errcode = '55000';
  end if;

  if v_missing_keys > 0 then
    raise exception 'question answer key missing' using errcode = '55000';
  end if;

  if v_invalid_options > 0 then
    raise exception 'invalid selected option' using errcode = '55000';
  end if;

  -- Persist per-question grading results for every snapshot question (including
  -- untouched blanks) while keeping existing user fields immutable.
  insert into core.attempt_answers (
    attempt_question_id,
    selected_option_id,
    is_correct,
    awarded_points,
    time_spent_seconds,
    is_marked,
    answered_at
  )
  select
    aq.id,
    null,
    (qo.id is not null and qo.id = qak.correct_option_id),
    case
      when qo.id is not null and qo.id = qak.correct_option_id then aq.points
      else 0::numeric(6, 2)
    end,
    0,
    false,
    null
  from core.attempt_questions as aq
  left join core.attempt_answers as aa
    on aa.attempt_question_id = aq.id
  left join core.question_options as qo
    on qo.id = aa.selected_option_id
   and qo.question_version_id = aq.question_version_id
  join private.question_answer_keys as qak
    on qak.question_version_id = aq.question_version_id
  where aq.attempt_id = v_attempt.id
  on conflict (attempt_question_id) do update
    set is_correct = excluded.is_correct,
        awarded_points = excluded.awarded_points;

  select
    coalesce(sum(aq.points), 0)::numeric(8, 2),
    coalesce(sum(aa.awarded_points), 0)::numeric(8, 2),
    count(*) filter (where aa.is_correct is true)::integer,
    count(*) filter (where aa.selected_option_id is not null and aa.is_correct is false)::integer,
    count(*) filter (where aa.selected_option_id is null)::integer
  into
    v_max_score,
    v_raw_score,
    v_correct_count,
    v_wrong_count,
    v_blank_count
  from core.attempt_questions as aq
  join core.attempt_answers as aa
    on aa.attempt_question_id = aq.id
  where aq.attempt_id = v_attempt.id;

  v_target_status := case
    when v_attempt.status = 'EXPIRED'
      or (v_attempt.expires_at is not null and v_now >= v_attempt.expires_at)
      then 'EXPIRED'
    else 'GRADED'
  end;
  v_submitted_at := coalesce(v_attempt.submitted_at, v_now);
  v_finalized_at := coalesce(v_attempt.finalized_at, v_now);
  v_new_revision := v_attempt.revision + 1;

  update core.attempts as a
  set
    status = v_target_status,
    submitted_at = v_submitted_at,
    finalized_at = v_finalized_at,
    raw_score = v_raw_score,
    max_score = v_max_score,
    revision = v_new_revision
  where a.id = v_attempt.id
    and a.status in ('IN_PROGRESS', 'EXPIRED', 'SUBMITTED');

  if p_mutation_id is not null then
    v_result := pg_catalog.jsonb_build_object(
      'status', v_target_status,
      'raw_score', v_raw_score,
      'max_score', v_max_score,
      'correct_count', v_correct_count,
      'wrong_count', v_wrong_count,
      'blank_count', v_blank_count,
      'submitted_at', v_submitted_at,
      'finalized_at', v_finalized_at,
      'revision', v_new_revision
    );

    insert into core.attempt_mutations (
      attempt_id,
      operation,
      mutation_id,
      payload_hash,
      result
    )
    values (
      v_attempt.id,
      'SUBMIT',
      p_mutation_id,
      p_payload_hash,
      v_result
    );
  end if;

  attempt_id := v_attempt.id;
  status := v_target_status;
  raw_score := case when v_score_released then v_raw_score else null end;
  max_score := v_max_score;
  correct_count := case when v_score_released then v_correct_count else null end;
  wrong_count := case when v_score_released then v_wrong_count else null end;
  blank_count := case when v_score_released then v_blank_count else null end;
  submitted_at := v_submitted_at;
  finalized_at := v_finalized_at;
  server_now := v_now;
  revision := v_new_revision;
  is_replay := false;
  return next;
end;
$$;
