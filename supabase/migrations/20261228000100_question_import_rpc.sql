-- T028.4 (🔒): Idempotent bulk question draft import RPC and job tracking.
-- Stores import job metadata in `core.content_import_jobs` and per-author
-- normalized content hashes in `core.question_import_fingerprints`.
-- Keeps direct table privileges completely revoked from anon, authenticated,
-- and service_role via the minimal-privilege NOLOGIN role `question_draft_writer`.

create function private.normalize_question_import_hash(
  p_subject_id uuid,
  p_content text
)
returns text
language sql
immutable
set search_path = ''
as $$
  select pg_catalog.encode(
    pg_catalog.sha256(
      pg_catalog.convert_to(
        p_subject_id::text || E'\n' ||
          pg_catalog.lower(
            pg_catalog.btrim(
              pg_catalog.regexp_replace(
                pg_catalog.normalize(coalesce(p_content, ''), 'NFC'),
                '\s+',
                ' ',
                'g'
              )
            )
          ),
        'UTF8'
      )
    ),
    'hex'
  );
$$;

revoke all on function private.normalize_question_import_hash(uuid, text)
  from public, anon, authenticated, service_role;
grant execute on function private.normalize_question_import_hash(uuid, text)
  to question_draft_writer;

create index idx_question_versions_subject_import_hash
  on core.question_versions (
    subject_id,
    (private.normalize_question_import_hash(subject_id, content))
  )
  where version_status <> 'archived';

create table core.content_import_jobs (
  id uuid primary key default gen_random_uuid(),
  -- No cascade: deleting a profile must not silently erase import audit trails.
  created_by uuid not null references core.profiles (user_id),
  idempotency_key text not null check (
    pg_catalog.btrim(idempotency_key) <> ''
    and pg_catalog.char_length(idempotency_key) <= 128
  ),
  source_format text not null default 'csv' check (source_format in ('csv', 'xlsx', 'docx')),
  file_name text not null check (
    pg_catalog.btrim(file_name) <> ''
    and pg_catalog.char_length(file_name) <= 255
  ),
  status text not null default 'completed' check (status in ('completed', 'failed')),
  total_rows integer not null check (total_rows >= 0),
  created_count integer not null default 0 check (created_count >= 0),
  skipped_count integer not null default 0 check (skipped_count >= 0),
  -- Summary stores only createdQuestionIds and skippedRowNumbers (never answer keys).
  result_summary jsonb not null default '{}'::jsonb
    check (pg_catalog.jsonb_typeof(result_summary) = 'object'),
  created_at timestamptz not null default now(),
  constraint chk_content_import_jobs_counts check (created_count + skipped_count <= total_rows),
  constraint uq_content_import_jobs_actor_key unique (created_by, idempotency_key)
);

create index idx_content_import_jobs_actor_created
  on core.content_import_jobs (created_by, created_at desc);

alter table core.content_import_jobs enable row level security;
revoke all on table core.content_import_jobs from public, anon, authenticated, service_role;

create table core.question_import_fingerprints (
  question_id uuid primary key references core.questions (id),
  import_job_id uuid not null references core.content_import_jobs (id),
  created_by uuid not null references core.profiles (user_id),
  subject_id uuid not null references core.subjects (id),
  content_hash text not null check (pg_catalog.btrim(content_hash) <> ''),
  external_code text check (external_code is null or pg_catalog.char_length(external_code) <= 64),
  created_at timestamptz not null default now(),
  constraint uq_question_import_fingerprints_actor_hash unique (created_by, content_hash)
);

create index idx_question_import_fingerprints_job
  on core.question_import_fingerprints (import_job_id);

alter table core.question_import_fingerprints enable row level security;
revoke all on table core.question_import_fingerprints from public, anon, authenticated, service_role;

-- Least-privilege grants for `question_draft_writer` (no UPDATE or DELETE on import tables).
grant select (code) on table core.subjects to question_draft_writer;

grant select (
  id, created_by, idempotency_key, source_format, file_name,
  status, total_rows, created_count, skipped_count, result_summary, created_at
),
insert (
  id, created_by, idempotency_key, source_format, file_name,
  status, total_rows, created_count, skipped_count, result_summary
)
  on table core.content_import_jobs to question_draft_writer;

grant select (
  question_id, import_job_id, created_by, subject_id, content_hash, external_code, created_at
),
insert (
  question_id, import_job_id, created_by, subject_id, content_hash, external_code
)
  on table core.question_import_fingerprints to question_draft_writer;

create policy question_draft_writer_content_import_jobs_read
  on core.content_import_jobs for select to question_draft_writer
  using (created_by = (select private.current_user_id()));
create policy question_draft_writer_content_import_jobs_insert
  on core.content_import_jobs for insert to question_draft_writer
  with check (created_by = (select private.current_user_id()));
create policy question_draft_writer_import_fingerprints_read
  on core.question_import_fingerprints for select to question_draft_writer
  using (created_by = (select private.current_user_id()));
create policy question_draft_writer_import_fingerprints_insert
  on core.question_import_fingerprints for insert to question_draft_writer
  with check (created_by = (select private.current_user_id()));

create function api.import_question_drafts(
  p_idempotency_key text,
  p_file_name text,
  p_source_format text,
  p_items jsonb
)
returns table (
  job_id uuid,
  replayed boolean,
  total_rows integer,
  created_count integer,
  skipped_count integer,
  created_question_ids uuid[],
  skipped_row_numbers integer[]
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select private.current_user_id());
  v_is_admin boolean;
  v_is_teacher boolean;
  v_key text := pg_catalog.btrim(coalesce(p_idempotency_key, ''));
  v_file_name text := pg_catalog.btrim(coalesce(p_file_name, ''));
  v_source_format text := pg_catalog.lower(pg_catalog.btrim(coalesce(p_source_format, 'csv')));
  v_total_rows integer;
  v_existing core.content_import_jobs%rowtype;
  v_item jsonb;
  v_row_num_val numeric;
  v_row_number integer;
  v_subject_code text;
  v_subject_id uuid;
  v_external_code text;
  v_difficulty text;
  v_content text;
  v_explanation text;
  v_options jsonb;
  v_option_count integer;
  v_option_elem jsonb;
  v_option_text text;
  v_correct_num numeric;
  v_correct_index integer;
  v_hash text;
  v_seen_hashes text[] := array[]::text[];
  v_created_ids uuid[] := array[]::uuid[];
  v_skipped_rows integer[] := array[]::integer[];
  v_fp_entries jsonb := '[]'::jsonb;
  v_fp jsonb;
  v_question_id uuid;
  v_version_id uuid;
  v_option_id uuid;
  v_correct_option_id uuid;
  v_job_id uuid;
  v_created_count integer := 0;
  v_skipped_count integer := 0;
  v_idx integer;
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

  if v_key = '' or pg_catalog.char_length(v_key) > 128 then
    raise exception 'idempotency_key must be 1 to 128 characters' using errcode = '22023';
  end if;
  if v_file_name = '' or pg_catalog.char_length(v_file_name) > 255 then
    raise exception 'file_name must be 1 to 255 characters' using errcode = '22023';
  end if;
  if v_source_format not in ('csv', 'xlsx', 'docx') then
    raise exception 'invalid source_format' using errcode = '22023';
  end if;
  if p_items is null or pg_catalog.jsonb_typeof(p_items) <> 'array' then
    raise exception 'items must be a JSON array' using errcode = '22023';
  end if;

  v_total_rows := pg_catalog.jsonb_array_length(p_items);
  if v_total_rows < 1 or v_total_rows > 500 then
    raise exception 'items must contain between 1 and 500 rows' using errcode = '22023';
  end if;

  -- Serialize concurrent imports per actor so idempotency checks and content
  -- fingerprint deduplication stay atomic under simultaneous requests.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_uid::text || ':question_import', 0)
  );

  select j.*
    into v_existing
  from core.content_import_jobs as j
  where j.created_by = v_uid
    and j.idempotency_key = v_key;

  if found then
    job_id := v_existing.id;
    replayed := true;
    total_rows := v_existing.total_rows;
    created_count := v_existing.created_count;
    skipped_count := v_existing.skipped_count;
    created_question_ids := coalesce(
      array(
        select elem::uuid
        from pg_catalog.jsonb_array_elements_text(
          coalesce(v_existing.result_summary -> 'createdQuestionIds', '[]'::jsonb)
        ) as elem
      ),
      array[]::uuid[]
    );
    skipped_row_numbers := coalesce(
      array(
        select elem::integer
        from pg_catalog.jsonb_array_elements_text(
          coalesce(v_existing.result_summary -> 'skippedRowNumbers', '[]'::jsonb)
        ) as elem
      ),
      array[]::integer[]
    );
    return next;
    return;
  end if;

  for v_item in
    select elem
    from pg_catalog.jsonb_array_elements(p_items) as elem
  loop
    if pg_catalog.jsonb_typeof(v_item) <> 'object' then
      raise exception 'each import item must be a JSON object' using errcode = '22023';
    end if;

    -- Validate strict JSON types and int4 bounds on numeric before casting to integer.
    if pg_catalog.jsonb_typeof(v_item -> 'rowNumber') <> 'number' then
      raise exception 'rowNumber must be a positive integer' using errcode = '22023';
    end if;
    v_row_num_val := (v_item ->> 'rowNumber')::numeric;
    if pg_catalog.trunc(v_row_num_val) <> v_row_num_val
      or v_row_num_val < 1
      or v_row_num_val > 2147483647
    then
      raise exception 'rowNumber must be a positive integer' using errcode = '22023';
    end if;
    v_row_number := v_row_num_val::integer;

    if pg_catalog.jsonb_typeof(v_item -> 'subjectCode') <> 'string' then
      raise exception 'invalid subjectCode' using errcode = '22023';
    end if;
    v_subject_code := pg_catalog.lower(pg_catalog.btrim(v_item ->> 'subjectCode'));
    select s.id into v_subject_id
    from core.subjects as s
    where s.code = v_subject_code;
    if not found then
      raise exception 'invalid subjectCode' using errcode = '22023';
    end if;

    if pg_catalog.jsonb_typeof(v_item -> 'content') <> 'string' then
      raise exception 'content must be a string' using errcode = '22023';
    end if;
    v_content := pg_catalog.btrim(v_item ->> 'content');
    if v_content = '' or pg_catalog.char_length(v_content) > 20000 then
      raise exception 'content must be 1 to 20000 characters' using errcode = '22023';
    end if;

    if (v_item ? 'externalCode') and pg_catalog.jsonb_typeof(v_item -> 'externalCode') not in ('null', 'string') then
      raise exception 'externalCode must be a string or null' using errcode = '22023';
    end if;
    v_external_code := nullif(pg_catalog.btrim(coalesce(v_item ->> 'externalCode', '')), '');
    if v_external_code is not null and pg_catalog.char_length(v_external_code) > 64 then
      raise exception 'externalCode must be at most 64 characters' using errcode = '22023';
    end if;

    if (v_item ? 'difficulty') and pg_catalog.jsonb_typeof(v_item -> 'difficulty') not in ('null', 'string') then
      raise exception 'difficulty must be a string or null' using errcode = '22023';
    end if;
    v_difficulty := nullif(pg_catalog.lower(pg_catalog.btrim(coalesce(v_item ->> 'difficulty', ''))), '');
    if v_difficulty is not null and v_difficulty not in ('easy', 'medium', 'hard') then
      raise exception 'invalid difficulty' using errcode = '22023';
    end if;

    if (v_item ? 'explanation') and pg_catalog.jsonb_typeof(v_item -> 'explanation') not in ('null', 'string') then
      raise exception 'explanation must be a string or null' using errcode = '22023';
    end if;
    v_explanation := nullif(pg_catalog.btrim(coalesce(v_item ->> 'explanation', '')), '');
    if v_explanation is not null and pg_catalog.char_length(v_explanation) > 20000 then
      raise exception 'explanation must be at most 20000 characters' using errcode = '22023';
    end if;

    v_options := v_item -> 'options';
    if v_options is null or pg_catalog.jsonb_typeof(v_options) <> 'array' then
      raise exception 'options must be a JSON array' using errcode = '22023';
    end if;
    v_option_count := pg_catalog.jsonb_array_length(v_options);
    if v_option_count < 2 or v_option_count > 4 then
      raise exception 'options must contain between 2 and 4 items' using errcode = '22023';
    end if;

    if pg_catalog.jsonb_typeof(v_item -> 'correctOptionIndex') <> 'number' then
      raise exception 'correctOptionIndex must be an integer' using errcode = '22023';
    end if;
    v_correct_num := (v_item ->> 'correctOptionIndex')::numeric;
    if pg_catalog.trunc(v_correct_num) <> v_correct_num then
      raise exception 'correctOptionIndex must be an integer' using errcode = '22023';
    end if;
    if v_correct_num < 1 or v_correct_num > v_option_count then
      raise exception 'correctOptionIndex must reference an existing option' using errcode = '22023';
    end if;
    v_correct_index := v_correct_num::integer;

    for v_idx in 0..(v_option_count - 1) loop
      v_option_elem := v_options -> v_idx;
      if pg_catalog.jsonb_typeof(v_option_elem) <> 'string' then
        raise exception 'each option must be a string' using errcode = '22023';
      end if;
      v_option_text := pg_catalog.btrim(v_options ->> v_idx);
      if v_option_text = '' or pg_catalog.char_length(v_option_text) > 4000 then
        raise exception 'each option must be 1 to 4000 characters' using errcode = '22023';
      end if;
    end loop;

    v_hash := private.normalize_question_import_hash(v_subject_id, v_content);

    -- Skip duplicates within the same batch, previous import fingerprints for
    -- this actor, or existing non-archived questions authored by this actor.
    if v_hash = any(v_seen_hashes)
      or exists (
        select 1
        from core.question_import_fingerprints as fp
        where fp.created_by = v_uid
          and fp.content_hash = v_hash
      )
      or exists (
        select 1
        from core.question_versions as qv
        join core.questions as q on q.id = qv.question_id
        where qv.subject_id = v_subject_id
          and qv.version_status <> 'archived'
          and private.normalize_question_import_hash(qv.subject_id, qv.content) = v_hash
          and q.created_by = v_uid
          and q.status <> 'archived'
      )
    then
      v_skipped_rows := pg_catalog.array_append(v_skipped_rows, v_row_number);
      v_skipped_count := v_skipped_count + 1;
      continue;
    end if;

    v_seen_hashes := pg_catalog.array_append(v_seen_hashes, v_hash);

    v_question_id := pg_catalog.gen_random_uuid();
    insert into core.questions (id, created_by, status)
    values (v_question_id, v_uid, 'draft');

    v_version_id := pg_catalog.gen_random_uuid();
    insert into core.question_versions (
      id, question_id, version_no, version_status, subject_id,
      content, difficulty, explanation, hint, estimated_seconds
    )
    values (
      v_version_id, v_question_id, 1, 'draft', v_subject_id,
      v_content, v_difficulty, v_explanation, null, null
    );

    v_correct_option_id := null;
    for v_idx in 0..(v_option_count - 1) loop
      v_option_id := pg_catalog.gen_random_uuid();
      v_option_text := pg_catalog.btrim(v_options ->> v_idx);
      insert into core.question_options (id, question_version_id, content, sort_order)
      values (v_option_id, v_version_id, v_option_text, v_idx + 1);
      if (v_idx + 1) = v_correct_index then
        v_correct_option_id := v_option_id;
      end if;
    end loop;

    insert into private.question_answer_keys (
      question_version_id, correct_option_id, scoring_rule_version
    )
    values (v_version_id, v_correct_option_id, 'v1');

    v_created_ids := pg_catalog.array_append(v_created_ids, v_question_id);
    v_created_count := v_created_count + 1;
    v_fp_entries := v_fp_entries || pg_catalog.jsonb_build_array(
      pg_catalog.jsonb_build_object(
        'questionId', v_question_id,
        'subjectId', v_subject_id,
        'contentHash', v_hash,
        'externalCode', v_external_code
      )
    );
  end loop;

  v_job_id := pg_catalog.gen_random_uuid();
  insert into core.content_import_jobs (
    id, created_by, idempotency_key, source_format, file_name,
    status, total_rows, created_count, skipped_count, result_summary
  )
  values (
    v_job_id,
    v_uid,
    v_key,
    v_source_format,
    v_file_name,
    'completed',
    v_total_rows,
    v_created_count,
    v_skipped_count,
    pg_catalog.jsonb_build_object(
      'createdQuestionIds', pg_catalog.to_jsonb(v_created_ids),
      'skippedRowNumbers', pg_catalog.to_jsonb(v_skipped_rows)
    )
  );

  for v_fp in
    select elem
    from pg_catalog.jsonb_array_elements(v_fp_entries) as elem
  loop
    insert into core.question_import_fingerprints (
      question_id, import_job_id, created_by, subject_id, content_hash, external_code
    )
    values (
      (v_fp ->> 'questionId')::uuid,
      v_job_id,
      v_uid,
      (v_fp ->> 'subjectId')::uuid,
      v_fp ->> 'contentHash',
      nullif(v_fp ->> 'externalCode', '')
    );
  end loop;

  job_id := v_job_id;
  replayed := false;
  total_rows := v_total_rows;
  created_count := v_created_count;
  skipped_count := v_skipped_count;
  created_question_ids := v_created_ids;
  skipped_row_numbers := v_skipped_rows;
  return next;
end;
$$;

revoke all on function api.import_question_drafts(text, text, text, jsonb)
  from public, anon, authenticated, service_role;
grant execute on function api.import_question_drafts(text, text, text, jsonb)
  to authenticated;

grant question_draft_writer to current_user with set true;
grant create on schema api to question_draft_writer;
alter function api.import_question_drafts(text, text, text, jsonb)
  owner to question_draft_writer;
revoke create on schema api from question_draft_writer;
revoke set option for question_draft_writer from current_user;
