-- T052.1: Revision module core tables `core.student_mistakes` and
-- `core.review_schedules` per Word v2.2 §35 & §39, with `idx_review_schedule`.
-- RLS enabled with zero direct Data API grants (`public, anon, authenticated,
-- service_role` revoked). Recording logic on submit belongs to T052.2 (🔒).

create table core.student_mistakes (
  user_id uuid not null references core.profiles (user_id),
  question_id uuid not null references core.questions (id),
  latest_wrong_attempt_question_id uuid references core.attempt_questions (id),
  wrong_count integer not null default 1 check (wrong_count >= 1),
  last_wrong_at timestamptz not null,
  resolved_at timestamptz,
  mistake_reason text check (mistake_reason is null or btrim(mistake_reason) <> ''),
  primary key (user_id, question_id)
);

alter table core.student_mistakes enable row level security;
revoke all on table core.student_mistakes from public, anon, authenticated, service_role;

create table core.review_schedules (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references core.profiles (user_id),
  question_id uuid not null references core.questions (id),
  next_review_at timestamptz not null,
  interval_days integer not null default 1 check (interval_days >= 1),
  repetition_count integer not null default 0 check (repetition_count >= 0),
  constraint uq_review_schedules_user_question unique (user_id, question_id)
);

create index idx_review_schedule
  on core.review_schedules (user_id, next_review_at);

alter table core.review_schedules enable row level security;
revoke all on table core.review_schedules from public, anon, authenticated, service_role;
