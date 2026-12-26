-- T032.1: Core Assessment attempt, snapshot, answer, and idempotent mutation
-- tables (`core.attempts`, `core.attempt_questions`, `core.attempt_answers`,
-- `core.attempt_mutations`) per Word §32, §32.1, §39, T004.2, and T004.4.
-- All tables stay inside schema `core` (outside Data API exposure) with RLS
-- enabled and zero direct table grants to anon, authenticated, or service_role.

create table core.attempts (
  id uuid primary key default gen_random_uuid(),
  -- No cascade: deleting a profile must not silently remove attempt history.
  user_id uuid not null references core.profiles (user_id),
  -- Nullable for self-generated practice attempts; no cascade on exam versions.
  exam_version_id uuid references core.exam_versions (id),
  mode text not null check (
    mode in (
      'EXAM',
      'TOPIC_PRACTICE',
      'CUSTOM_PRACTICE',
      'WEAK_TOPIC',
      'MISTAKE_REVIEW',
      'DIAGNOSTIC'
    )
  ),
  status text not null default 'IN_PROGRESS' check (
    status in ('IN_PROGRESS', 'SUBMITTED', 'EXPIRED', 'GRADED')
  ),
  started_at timestamptz not null default now(),
  expires_at timestamptz,
  submitted_at timestamptz,
  finalized_at timestamptz,
  raw_score numeric(8, 2),
  max_score numeric(8, 2) not null default 0,
  revision integer not null default 0,
  start_key text,
  start_payload_hash text,
  constraint ck_attempts_expires_after_start check (
    expires_at is null or expires_at > started_at
  ),
  constraint ck_attempts_max_score check (max_score >= 0),
  constraint ck_attempts_raw_score check (
    raw_score is null or (raw_score >= 0 and raw_score <= max_score)
  ),
  constraint ck_attempts_revision check (revision >= 0),
  constraint ck_attempts_start_key_nonempty check (
    start_key is null or btrim(start_key) <> ''
  ),
  constraint ck_attempts_start_hash_nonempty check (
    start_payload_hash is null or btrim(start_payload_hash) <> ''
  ),
  constraint ck_attempts_start_key_hash_pair check (
    (start_key is null) = (start_payload_hash is null)
  ),
  constraint uq_attempts_user_start_key unique (user_id, start_key)
);

create index idx_attempts_user_date
  on core.attempts (user_id, started_at desc);

create index idx_attempts_exam_version
  on core.attempts (exam_version_id)
  where exam_version_id is not null;

alter table core.attempts enable row level security;
revoke all on table core.attempts from public, anon, authenticated, service_role;

create table core.attempt_questions (
  id uuid primary key default gen_random_uuid(),
  attempt_id uuid not null references core.attempts (id),
  -- Pins exact question_version_id so historical attempts survive later edits.
  question_version_id uuid not null references core.question_versions (id),
  -- Nullable for self-generated practice without an exam_question parent.
  exam_question_id uuid references core.exam_questions (id),
  sort_order integer not null check (sort_order > 0),
  points numeric(6, 2) not null check (points > 0),
  option_order uuid[] not null default '{}'::uuid[],
  constraint uq_attempt_questions_order unique (attempt_id, sort_order),
  constraint uq_attempt_questions_version unique (attempt_id, question_version_id)
);

create index idx_attempt_questions_attempt
  on core.attempt_questions (attempt_id);

create index idx_attempt_questions_question_version
  on core.attempt_questions (question_version_id);

alter table core.attempt_questions enable row level security;
revoke all on table core.attempt_questions from public, anon, authenticated, service_role;

create table core.attempt_answers (
  attempt_question_id uuid primary key references core.attempt_questions (id),
  -- Nullable represents a blank answer (distinct from wrong answer for analytics).
  selected_option_id uuid references core.question_options (id),
  is_correct boolean,
  awarded_points numeric(6, 2) check (awarded_points is null or awarded_points >= 0),
  time_spent_seconds integer not null default 0 check (time_spent_seconds >= 0),
  is_marked boolean not null default false,
  answered_at timestamptz
);

alter table core.attempt_answers enable row level security;
revoke all on table core.attempt_answers from public, anon, authenticated, service_role;

create table core.attempt_mutations (
  attempt_id uuid not null references core.attempts (id),
  operation text not null check (
    operation in ('START', 'SAVE_ANSWERS', 'SUBMIT', 'FINALIZE_EXPIRED')
  ),
  mutation_id text not null check (btrim(mutation_id) <> ''),
  payload_hash text not null check (btrim(payload_hash) <> ''),
  result jsonb not null,
  created_at timestamptz not null default now(),
  primary key (attempt_id, operation, mutation_id)
);

alter table core.attempt_mutations enable row level security;
revoke all on table core.attempt_mutations from public, anon, authenticated, service_role;
